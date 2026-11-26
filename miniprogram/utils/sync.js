// 云同步引擎：本地数据 -> 微信云开发数据库
// 设计原则：本地持久化先行（必然成功），云端同步异步进行，失败进入持久化重试队列，
// 杀掉小程序也不丢，下次启动 / 回前台 / 网络恢复 / 下次写入时自动重试。
// 环境配置见 utils/cloud-config.js。

const cloudConfig = require('./cloud-config')
const family = require('./family')

const OUTBOX_KEY = 'bc_outbox'
const META_KEY = 'bc_cloud_meta'
const PAGE_SIZE = 20 // 小程序端单次 get 上限是 20 条（云函数端才是 100）
const MAX_PAGES = 25 // 单集合最多拉 500 条，大于本地 200 条上限
const MAX_RETRIES = 20 // 仅用于计算退避时长，达到上限也不会丢弃操作

// 存储 key -> 云端集合映射
// unique: 记录唯一字段（'id' 或 'date'）；singleton 类存放在 user_data 集合，以 type 区分
const KEY_META = {
  bc_kicks: { coll: 'kicks', unique: 'id' },
  bc_contractions: { coll: 'contractions', unique: 'id' },
  bc_maternal_weights: { coll: 'maternal_weights', unique: 'date' },
  bc_fetal_weights: { coll: 'fetal_weights', unique: 'id' },
  bc_cycles: { coll: 'cycles', unique: 'id' },
  bc_bbt: { coll: 'bbt', unique: 'date' },
  bc_ovulation_tests: { coll: 'ovulation_tests', unique: 'id' },
  bc_intercourse: { coll: 'intercourse', unique: 'date' },
  bc_feedings: { coll: 'feedings', unique: 'id' },
  bc_diapers: { coll: 'diapers', unique: 'id' },
  bc_sleeps: { coll: 'sleeps', unique: 'id' },
  bc_growth: { coll: 'growth', unique: 'date' },
  bc_profile: { coll: 'user_data', unique: 'type', type: 'profile' },
  bc_settings: { coll: 'user_data', unique: 'type', type: 'settings' },
  bc_hospital_bag: { coll: 'user_data', unique: 'type', type: 'hospital_bag' },
  bc_maternity_leave: { coll: 'user_data', unique: 'type', type: 'maternity_leave' },
  bc_preconception: { coll: 'user_data', unique: 'type', type: 'preconception' },
  bc_vaccines: { coll: 'user_data', unique: 'type', type: 'vaccines' },
  bc_milestones: { coll: 'user_data', unique: 'type', type: 'milestones' },
  // 共享域单例（只在空间激活时写入；coll 以 family_ 开头，不进私有集合自检与清库）
  bc_family_baby: { coll: 'family_data', unique: 'type', type: 'baby' },
  bc_family_settings: { coll: 'family_data', unique: 'type', type: 'family_settings' }
}

const SINGLETON_TYPES = Object.keys(KEY_META)
  .filter((key) => KEY_META[key].type)
  .map((key) => ({ key, type: KEY_META[key].type }))

// 私有域集合：共享域集合只走云函数，小程序端不直连（权限为「仅管理端可读写」）
const ALL_COLLECTIONS = Object.keys(KEY_META)
  .map((key) => KEY_META[key].coll)
  .filter((coll, idx, arr) => arr.indexOf(coll) === idx && coll.indexOf('family_') !== 0)

let db = null
let available = false
let flushing = false
let flushAgain = false
// 云端首次回流完成前不推送单例，避免空设备生成的默认清单覆盖云端已有方案
let pullSettled = !cloudConfig.enabled
let lastError = ''
let lastSyncAt = 0
let missingCollections = []

function isConfigured() {
  return cloudConfig.enabled && !!cloudConfig.env && cloudConfig.env !== 'YOUR_CLOUD_ENV_ID'
}

function init() {
  if (db) return available
  if (!isConfigured()) {
    pullSettled = true
    return false
  }
  try {
    if (!wx.cloud) {
      lastError = '基础库不支持 wx.cloud'
      pullSettled = true
      console.warn('[sync] 基础库不支持 wx.cloud，当前为纯本地模式')
      return false
    }
    wx.cloud.init({ env: cloudConfig.env, traceUser: true })
    db = wx.cloud.database()
    available = true
  } catch (e) {
    lastError = errorText(e)
    available = false
    pullSettled = true
    console.error('[sync] 云环境初始化失败，当前为纯本地模式', e)
  }
  return available
}

function isAvailable() {
  return available
}

function errorText(e) {
  if (!e) return ''
  // 保留 errCode：云数据库权限 / 集合不存在 / 环境错误只靠 errMsg 很难定位，
  // 用户需要能把具体错误码贴出来（例如 -502003 / -501001）。
  const code = e.errCode !== undefined && e.errCode !== null ? `[${e.errCode}] ` : ''
  return code + String(e.errMsg || e.message || e)
}

// ---------- 本地元信息（不参与云同步） ----------

function readMeta() {
  try {
    const value = wx.getStorageSync(META_KEY)
    return value && typeof value === 'object' ? value : {}
  } catch (e) {
    return {}
  }
}

function writeMeta(patch) {
  const next = Object.assign(readMeta(), patch)
  try {
    wx.setStorageSync(META_KEY, next)
  } catch (e) {
    console.error('[sync] 云同步元信息持久化失败', e)
  }
  return next
}

function readLocal(key) {
  try {
    const value = wx.getStorageSync(key)
    if (value === '' || value === undefined || value === null) return null
    return value
  } catch (e) {
    return null
  }
}

// ---------- 重试队列（持久化） ----------

function loadOutbox() {
  try {
    const value = wx.getStorageSync(OUTBOX_KEY)
    return Array.isArray(value) ? value : []
  } catch (e) {
    return []
  }
}

function saveOutbox(outbox) {
  try {
    wx.setStorageSync(OUTBOX_KEY, outbox)
  } catch (e) {
    console.error('[sync] outbox 持久化失败', e)
  }
}

function generateOpId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

// 去掉云端自动注入的字段，避免回写冲突
function sanitize(record) {
  if (!record || typeof record !== 'object') return record
  const { _id, _openid, ...rest } = record
  return rest
}

function makeUpsertOp(key, record) {
  const meta = KEY_META[key]
  if (!meta) return null
  // 共享域 growth 按 id 唯一（两人同日各记一次都要保留），私有域仍按 date
  const shared = family.isSharedOp(key)
  const uniqueField = shared && family.sharedMeta(key)
    ? family.sharedMeta(key).unique
    : meta.unique
  const uniqueValue = meta.type ? meta.type : record[uniqueField]
  if (uniqueValue === undefined || uniqueValue === null || uniqueValue === '') {
    console.error('[sync] 记录缺少唯一字段', key, uniqueField)
    return null
  }
  return {
    opId: generateOpId(),
    key,
    // 入队时固化归属：退出空间后残留的共享操作不能被误推到私有集合
    domain: shared ? 'family' : 'private',
    action: 'upsert',
    uniqueValue,
    record: sanitize(record),
    updatedAt: Date.now(),
    retries: 0
  }
}

function rememberSingletonStamp(type, stamp) {
  const stamps = Object.assign({}, readMeta().singletonUpdatedAt)
  stamps[type] = stamp
  writeMeta({ singletonUpdatedAt: stamps })
}

function getSingletonUpdatedAt(type) {
  const stamps = readMeta().singletonUpdatedAt || {}
  return stamps[type] || 0
}

function setSingletonUpdatedAt(type, stamp) {
  rememberSingletonStamp(type, stamp)
}

// 列表记录保存 / 更新
function enqueueUpsert(key, record) {
  const meta = KEY_META[key]
  if (!meta) return
  // 纯本地模式不堆积队列：老数据由启用后的「首次全量首传」显式搬运
  if (!isConfigured()) return
  const op = makeUpsertOp(key, record)
  if (!op) return
  const outbox = loadOutbox()
  const idx = outbox.findIndex(
    (item) => item.key === key && item.uniqueValue === op.uniqueValue
  )
  if (idx >= 0) outbox[idx] = op
  else outbox.push(op)
  saveOutbox(outbox)
  if (meta.type) rememberSingletonStamp(meta.type, op.updatedAt)
  flush()
}

// 列表记录删除（trimList 截断与用户删除共用）
function enqueueRemove(key, uniqueValue) {
  const meta = KEY_META[key]
  if (!meta || meta.type || !isConfigured()) return
  let value = uniqueValue
  // 删除接口传的是业务唯一值：共享域 growth 用 id，其余沿用调用方的取值
  if (family.isSharedOp(key) && key === 'bc_growth') {
    const list = readLocal(key) || []
    const target = list.find((item) => item.date === uniqueValue || item.id === uniqueValue)
    if (target && target.id) value = target.id
  }
  let outbox = loadOutbox()
  // 先删掉该记录待同步的 upsert，再追加 remove，保证最终状态正确
  outbox = outbox.filter((op) => !(op.key === key && op.uniqueValue === value))
  outbox.push({
    opId: generateOpId(),
    key,
    domain: family.isSharedOp(key) ? 'family' : 'private',
    action: 'remove',
    uniqueValue: value,
    retries: 0
  })
  saveOutbox(outbox)
  flush()
}

// ---------- 队列执行 ----------

function buildDocData(meta, record, updatedAt) {
  const stamp = updatedAt || Date.now()
  if (meta.type) return { type: meta.type, data: sanitize(record), updatedAt: stamp }
  return Object.assign(sanitize(record), { updatedAt: stamp })
}

// 用业务唯一值推导确定性 _id：重复 add 不会生成重复文档（比「唯一索引」更稳，
// 且 add 仍由小程序端自动注入 _openid，安全规则可继续使用）
function buildDocId(meta, uniqueValue) {
  return `${meta.coll}_${meta.type || uniqueValue}`
}

async function applyOp(op) {
  // 共享域操作走云函数（管理员读写 + 成员校验），不直连 family_* 集合。
  // 已退出空间时直接丢弃残留操作，避免把家庭记录写回私有集合。
  if (op.domain === 'family') {
    if (!family.isActive()) return
    return family.writeOp(op)
  }
  const meta = KEY_META[op.key]
  if (!meta) return
  const coll = db.collection(meta.coll)
  const match = meta.type ? { type: meta.type } : { [meta.unique]: op.uniqueValue }
  // 兼容已有自动 _id 的文档（含控制台手工插入的数据）
  const res = await coll.where(match).limit(1).get()
  if (op.action === 'remove') {
    if (res.data.length) await coll.doc(res.data[0]._id).remove()
    return
  }
  const data = buildDocData(meta, op.record, op.updatedAt)
  if (res.data.length) {
    await coll.doc(res.data[0]._id).update({ data })
    return
  }
  const docId = buildDocId(meta, op.uniqueValue)
  try {
    await coll.add({ data: Object.assign({}, data, { _id: docId }) })
  } catch (addErr) {
    // _id 已存在（并发 / 上次 add 成功但回包丢失）时退化为覆盖更新
    try {
      await coll.doc(docId).update({ data })
    } catch (e) {
      // 确定性 _id 被别的账号占用（同一云环境换过测试号）时，update 会因
      // 「仅创建者可读写」被拒，写入永远失败却看不出原因。改用自动 _id
      // 新建一份属于自己的文档：where 查重在权限下只看得见自己的文档。
      try {
        await coll.add({ data })
      } catch (e2) {
        throw addErr
      }
    }
  }
}

// 一轮内每个操作最多尝试一次：单条失败不阻塞其余操作，失败操作退避后留到下一轮。
// 永不丢弃操作（旧实现在 20 次后静默删除，会造成云端永久缺数据）。
function flush(force) {
  if (!available || flushing || (!pullSettled && !force)) {
    // 正在跑的这一轮已经取过 outbox 快照，看不到此刻新入队的操作。
    // 标记后由该轮收尾补跑，否则「设完档案立刻切后台」会让操作一直躺在
    // 队列里，直到清缓存把它一起清掉（档案就再也没上过云）。
    if (flushing) flushAgain = true
    return Promise.resolve(false)
  }
  flushing = true
  flushAgain = false
  let outbox = loadOutbox()
  const now = Date.now()
  const attempted = new Set()
  let hadError = false
  const runNext = async () => {
    for (;;) {
      const op = outbox.find(
        (item) =>
          !attempted.has(item.opId) &&
          (force || !item.retryAfter || item.retryAfter <= now)
      )
      if (!op) return
      attempted.add(op.opId)
      try {
        await applyOp(op)
        // 不能用本轮开头的旧快照整体覆盖 storage：applyOp 是异步的，
        // 期间新入队的操作（例如用户刚保存的档案）不在旧快照里，
        // 一次 saveOutbox(outbox) 就把它们抹掉了 —— 云端因此永远是空的。
        // 改为从当前 storage 重新读，只移除本次已成功的 opId。
        const latest = loadOutbox().filter((item) => item.opId !== op.opId)
        saveOutbox(latest)
        outbox = latest
      } catch (e) {
        hadError = true
        lastError = errorText(e)
        op.retries = (op.retries || 0) + 1
        op.retryAfter = Date.now() + Math.min(30000 * Math.min(op.retries, MAX_RETRIES), 300000)
        const latest = loadOutbox().map((item) => (item.opId === op.opId ? op : item))
        saveOutbox(latest)
        outbox = latest
        console.warn('[sync] 同步失败，稍后重试', op.key, lastError)
      }
    }
  }
  return Promise.resolve()
    .then(runNext)
    .then(() => {
      const empty = loadOutbox().length === 0
      if (empty && !hadError) lastError = ''
      touchSync()
      return empty
    })
    .catch((e) => {
      lastError = errorText(e)
      return false
    })
    .finally(() => {
      flushing = false
      if (flushAgain) {
        flushAgain = false
        flush(force)
      }
    })
}

// ---------- 云端全量拉取（换设备 / 重装后恢复） ----------

async function fetchCollection(collName) {
  const all = []
  for (let page = 0; page < MAX_PAGES; page++) {
    let res
    try {
      res = await db.collection(collName).limit(PAGE_SIZE).skip(page * PAGE_SIZE).get()
    } catch (e) {
      lastError = `${collName}: ${errorText(e)}`
      if (missingCollections.indexOf(collName) < 0) missingCollections.push(collName)
      throw e
    }
    all.push(...res.data)
    if (res.data.length < PAGE_SIZE) break
  }
  return all
}

// 返回 { lists: { 存储key: [记录...] }, singles: { type: 数据 }, singlesUpdatedAt: { type: 时间戳 } }
async function fetchAll() {
  if (!available) return null
  missingCollections = []
  const lists = {}
  const listKeys = Object.keys(KEY_META).filter((key) => !KEY_META[key].type)
  // 单个集合读失败（未创建 / 权限不对 / 临时网络错误）不能拖垮整次拉取。
  // 早先 Promise.all 是「全或无」：13 个私有集合缺一个就整体 reject，
  // 连 user_data 里的档案也拉不回来，清缓存后永远停在引导页。
  // 失败集合按空处理，mergeAll 只在 cloudList.length > 0 时合并，不会误删本地数据；
  // 集合名仍由 fetchCollection 记进 missingCollections，供 diagnose / 「我的」页提示。
  await Promise.all(
    listKeys.map(async (key) => {
      lists[key] = []
      try {
        const docs = await fetchCollection(KEY_META[key].coll)
        lists[key] = docs.map((doc) => {
          const clean = sanitize(doc)
          delete clean.updatedAt // 同步元数据不污染业务记录
          return clean
        })
      } catch (e) {
        console.warn('[sync] 集合读取失败，本次跳过', KEY_META[key].coll, errorText(e))
      }
    })
  )
  const singles = {}
  const singlesUpdatedAt = {}
  // 档案 / 设置都在 user_data，单独兜底：记录集合全挂也要能把档案恢复回来
  try {
    const userDocs = await fetchCollection('user_data')
    userDocs.forEach((doc) => {
      if (doc.type && doc.data !== undefined) {
        singles[doc.type] = doc.data
        singlesUpdatedAt[doc.type] = doc.updatedAt || 0
      }
    })
  } catch (e) {
    console.warn('[sync] user_data 读取失败，本次跳过', errorText(e))
  }
  return { lists, singles, singlesUpdatedAt }
}

// 启动过渡的快速通道：只取 user_data 里的 profile 单例。
// 与 syncFromCloud() 的全量快照并行发出，一次网络往返就能定下页面结构，
// 不必等 13 个集合、首传和补推全部跑完。其余记录由全量同步完成后再广播补齐。
// 这里刻意不写 lastError / missingCollections：全量同步会完整诊断，
// 本函数失败只影响启动屏时长，不能把「启动屏探活」误报成同步故障。
async function fetchProfileFast() {
  if (!available) return null
  try {
    const res = await db.collection('user_data').where({ type: 'profile' }).limit(1).get()
    const doc = res && res.data && res.data[0]
    if (!doc || doc.data === undefined || doc.data === null) return null
    return { data: doc.data, updatedAt: doc.updatedAt || 0 }
  } catch (e) {
    return null
  }
}

// 首次启用云同步时显式搬运本地存量数据，不再依赖 outbox 隐式堆积。
// 云端已有数据时不覆盖，也不清空本地待同步队列（断网期间的写入还在里面），
// 交给 flush 补推 + mergeAll 并集合并。
async function initialUploadIfNeeded(cloud) {
  if (!available || !cloud) return false
  if (readMeta().firstUploadedFor === cloudConfig.env) return false
  // 有集合读不到时无法判断云端是不是真的为空，此时不做全量首传。
  // 不写 firstUploadedFor，等集合建好 / 权限修好后的下一次同步再正常补。
  if (missingCollections.length) return false
  const hasCloudData =
    Object.keys(cloud.lists).some((key) => (cloud.lists[key] || []).length > 0) ||
    Object.keys(cloud.singles || {}).length > 0
  if (hasCloudData) {
    // 云端已有数据时不能整体跳过：可能有「本地存在、云端缺失」的单例，最常见是
    // bc_profile —— 引导页建档早于云同步启用，或档案没走 saveProfile()，云端就永远
    // 没有 profile，云函数读不到产后阶段会误报 POSTPARTUM_ONLY。
    // 只补云端缺失的 type，绝不覆盖已有云端数据；也不清空 outbox
    // （断网期间本地写入的操作可能还没推过，清空会直接丢数据）。
    const ops = []
    const stamps = Object.assign({}, readMeta().singletonUpdatedAt || {})
    Object.keys(KEY_META).forEach((key) => {
      if (family.isSharedOp(key) || KEY_META[key].coll.indexOf('family_') === 0) return
      const meta = KEY_META[key]
      if (!meta.type) return
      if (cloud.singles && cloud.singles[meta.type] !== undefined) return
      const value = readLocal(key)
      if (value === null || skipDefaultSingleton(key, value)) return
      const op = makeUpsertOp(key, value)
      if (op) {
        ops.push(op)
        stamps[meta.type] = op.updatedAt
      }
    })
    if (ops.length) {
      saveOutbox(loadOutbox().concat(ops))
      writeMeta({ singletonUpdatedAt: stamps })
    }
  } else {
    const ops = []
    const stamps = {}
    Object.keys(KEY_META).forEach((key) => {
      // 共享域集合小程序端不可直连，且空间激活时共享 key 有自己的迁移 / 回流链路
      if (family.isSharedOp(key) || KEY_META[key].coll.indexOf('family_') === 0) return
      const meta = KEY_META[key]
      const value = readLocal(key)
      if (value === null) return
      if (meta.type) {
        if (skipDefaultSingleton(key, value)) return
        const op = makeUpsertOp(key, value)
        if (op) {
          ops.push(op)
          stamps[meta.type] = op.updatedAt
        }
      } else if (Array.isArray(value)) {
        value.forEach((record) => {
          const op = makeUpsertOp(key, record)
          if (op) ops.push(op)
        })
      }
    })
    saveOutbox(ops)
    writeMeta({ singletonUpdatedAt: stamps })
    await flush(true)
  }
  writeMeta({ firstUploadedFor: cloudConfig.env })
  return !hasCloudData
}

// 空设备惰性生成的默认单例不值得推上云（尤其未初始化的疫苗清单）
function skipDefaultSingleton(key, value) {
  if (!value || typeof value !== 'object') return true
  if (key === 'bc_vaccines' && value.initialized === false) return true
  if (key === 'bc_milestones' && (!value.records || !Object.keys(value.records).length)) return true
  return Object.keys(value).length === 0
}

// 环境自检：集合未创建时明确列出缺少哪些，避免「看起来连上了但同步全失败」
async function diagnose() {
  if (!available) {
    return { ok: false, missing: ALL_COLLECTIONS.slice(), error: lastError || '云环境未就绪' }
  }
  const missing = []
  await Promise.all(
    ALL_COLLECTIONS.map(async (collName) => {
      try {
        await db.collection(collName).limit(1).get()
      } catch (e) {
        missing.push(collName)
      }
    })
  )
  // 空间激活时共享集合由云函数自检（小程序端无权限直连）
  if (family.isActive()) {
    try {
      const shared = await family.diagnose()
      const missingShared = shared.missing || []
      missingShared.forEach((name) => {
        if (missing.indexOf(name) < 0) missing.push(name)
      })
    } catch (e) {
      if (!lastError) lastError = '共享空间自检失败：' + errorText(e)
    }
  }
  missingCollections = missing
  if (missing.length) lastError = `缺少云集合：${missing.join('、')}`
  else if (/缺少云集合|集合未创建或不可读/.test(lastError)) lastError = ''
  // 其余情况（写入被权限拒绝、网络错误等）保留真实错误：
  // 早先无条件清空会把「档案根本没存上」伪装成「检测一切正常」。
  return { ok: missing.length === 0, missing, error: lastError }
}

// 当前队列中某 key 待同步的唯一值集合（合并时这些记录以本地为准）
function getPendingValues(key) {
  const values = new Set()
  loadOutbox().forEach((op) => {
    if (op.key === key) values.add(op.uniqueValue)
  })
  return values
}

function markPullSettled() {
  pullSettled = true
}

function isPullSettled() {
  return pullSettled
}

function touchSync() {
  lastSyncAt = Date.now()
  writeMeta({ lastSyncAt })
}

function setLastError(e) {
  const raw = errorText(e)
  lastError = missingCollections.length
    ? `集合未创建或不可读：${missingCollections.join('、')}（${raw}）`
    : raw
}

function getStatus() {
  const meta = readMeta()
  return {
    enabled: isConfigured(),
    available,
    env: cloudConfig.env,
    envName: cloudConfig.envName,
    pullSettled,
    pending: loadOutbox().length,
    lastSyncAt: meta.lastSyncAt || lastSyncAt,
    lastError,
    missingCollections: missingCollections.slice(),
    firstUploaded: meta.firstUploadedFor === cloudConfig.env,
    family: family.getStatus()
  }
}

// ---------- 四段链路自检：把「没存上 / 没拉取 / 没渲染」变成可判定的事实 ----------

// 只读 limit(1).get() 分不清「集合为空」和「权限不对读不到」；后者会让档案
// 一直只存在本机、清缓存就永久丢失。写入探针写一条临时文档再读回、删除。
async function probeWrite() {
  const result = { write: 'skip', read: 'skip', error: '' }
  if (!available) {
    result.error = lastError || '云环境未就绪'
    return result
  }
  const coll = db.collection('user_data')
  const probeId = `probe_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  try {
    await coll.add({ data: { _id: probeId, type: '__probe__', createdAt: Date.now() } })
    result.write = 'ok'
  } catch (e) {
    result.write = 'fail'
    result.error = errorText(e)
    return result
  }
  try {
    await coll.doc(probeId).get()
    result.read = 'ok'
  } catch (e) {
    result.read = 'fail'
    result.error = errorText(e)
  }
  try {
    await coll.doc(probeId).remove()
  } catch (e) {
    // 探针残留无害：type 为 __probe__ 且没有 data 字段，不会进单例合并
    console.warn('[sync] 探针文档清理失败', errorText(e))
  }
  return result
}

function summarizeInspect(r) {
  if (!r.available) {
    return { code: 'NO_CLOUD', text: '没存上：云环境未连接，当前是纯本地模式，清缓存必然丢数据。' }
  }
  if (!r.cloud.reachable) {
    return { code: 'WRITE_BLOCKED', text: '没存上：读不到 user_data 集合（未创建或权限不对），档案只在本机。' }
  }
  if (r.probe && r.probe.write !== 'ok') {
    return { code: 'WRITE_BLOCKED', text: '没存上：小程序端对 user_data 没有写入权限，档案一直只在本机，清缓存就丢了。' }
  }
  if (r.probe && r.probe.read !== 'ok') {
    return { code: 'PULL_BLOCKED', text: '没拉取：能写但读不回刚写的文档，安全规则配置不对。' }
  }
  if (!r.local.hasProfile && r.cloud.profileFound) {
    return { code: 'PULL_BLOCKED', text: '没拉取 / 没合并：云端有档案，本机却没有，回流没写进本地存储。' }
  }
  if (r.local.hasProfile && !r.cloud.profileFound) {
    return { code: 'UPLOAD_PENDING', text: '没存上：本机有档案，云端还没有，同步尚未完成。' }
  }
  if (!r.local.hasProfile && !r.cloud.profileFound) {
    if (r.queue.profilePending) {
      return { code: 'UPLOAD_PENDING', text: '没存上：档案还排在本机待同步队列里，一直没推到云端。' }
    }
    return { code: 'NOT_UPLOADED', text: '没存上：云端和本机队列都没有档案（通常是清缓存把待推队列一起清掉了）。' }
  }
  return {
    code: 'READ_OK',
    text: '本机与云端都有档案，读写权限正常；若首页仍停在引导页，那属于没渲染（字段校验或页面刷新）。'
  }
}

// 一次调用拿全四段状态：本机存储 / 待推队列 / 云端文档 / 读写权限，外加明确结论。
async function inspect() {
  const status = getStatus()
  const localProfile = readLocal('bc_profile')
  const outbox = loadOutbox()
  const profileOps = outbox.filter((op) => op.key === 'bc_profile')
  const result = {
    env: status.env,
    envName: status.envName,
    available,
    pullSettled,
    lastError,
    missingCollections: missingCollections.slice(),
    firstUploaded: status.firstUploaded,
    local: {
      hasProfile: !!localProfile,
      stage: (localProfile && localProfile.stage) || '',
      dueDate: (localProfile && localProfile.dueDate) || '',
      birthDate: (localProfile && localProfile.baby && localProfile.baby.birthDate) || ''
    },
    queue: {
      pending: outbox.length,
      profilePending: profileOps.length,
      retryAfter: profileOps.length ? profileOps[0].retryAfter || 0 : 0
    },
    cloud: {
      reachable: false,
      docCount: 0,
      profileFound: false,
      profileStage: '',
      profileUpdatedAt: 0,
      profileId: '',
      error: ''
    },
    probe: null
  }
  if (available) {
    try {
      const docs = await db.collection('user_data').limit(PAGE_SIZE).get()
      result.cloud.reachable = true
      result.cloud.docCount = docs.data.length
      const p = docs.data.find((doc) => doc.type === 'profile')
      if (p) {
        result.cloud.profileFound = true
        result.cloud.profileStage = (p.data && p.data.stage) || ''
        result.cloud.profileUpdatedAt = p.updatedAt || 0
        result.cloud.profileId = p._id || ''
      }
    } catch (e) {
      result.cloud.error = errorText(e)
    }
  }
  result.probe = await probeWrite()
  const verdict = summarizeInspect(result)
  result.verdict = verdict.code
  result.verdictText = verdict.text
  return result
}

// 用户主动点「上传本机档案」：直接执行一次写入，不等队列、不等闸门，
// 成功才清理同 key 的待推操作，失败把真实错误留在 lastError 供页面展示。
function uploadLocalProfile() {
  const profile = readLocal('bc_profile')
  if (!profile || !available) return Promise.resolve(false)
  const op = makeUpsertOp('bc_profile', profile)
  if (!op) return Promise.resolve(false)
  return applyOp(op)
    .then(() => {
      rememberSingletonStamp('profile', op.updatedAt)
      saveOutbox(loadOutbox().filter((item) => item.key !== 'bc_profile'))
      touchSync()
      lastError = ''
      return true
    })
    .catch((e) => {
      lastError = errorText(e)
      return false
    })
}

// 用户显式保存档案：本地先落地，然后**等到云端给出明确结果**再回复页面。
// 之前 saveProfile() 是 fire-and-forget，页面弹「保存成功」只代表写进本机，
// 写入被权限拒绝 / 集合不存在 / 云环境未就绪时用户完全看不到，
// 直到清缓存才发现云端一直是空的。
// 返回 { ok, error }；失败时 op 留在 outbox，后续 flush 会继续补推。
async function saveProfileNow(record) {
  if (!available) {
    enqueueUpsert('bc_profile', record)
    return { ok: false, error: lastError || '云环境未连接：wx.cloud 未就绪' }
  }
  const op = makeUpsertOp('bc_profile', record)
  if (!op) return { ok: false, error: '档案数据不完整，无法生成同步操作' }
  // 先入队再推：任何一步失败都留一条可重试的操作，不会因为异常丢档案
  const outbox = loadOutbox().filter((item) => item.key !== 'bc_profile')
  saveOutbox(outbox.concat([op]))
  rememberSingletonStamp('profile', op.updatedAt)

  // 直接写一次，不走 flush 的闸门 / 竞态 / 补跑：保存档案是用户显式动作，
  // 必须立刻拿到确定结果。与正在跑的 flush 并发时 applyOp 自带 where 查重与
  // 冲突回落，重复写同一文档是幂等的。
  try {
    await applyOp(op)
    saveOutbox(loadOutbox().filter((item) => item.opId !== op.opId))
    // 回读确认：写成功不等于当前环境 / 权限下真的读得到
    const docs = await db.collection('user_data').where({ type: 'profile' }).limit(1).get()
    if (!docs.data.length) {
      lastError = '写入成功但读不到 profile，检查 user_data 集合权限'
      return { ok: false, error: lastError }
    }
    touchSync()
    lastError = ''
    return { ok: true, error: '' }
  } catch (e) {
    lastError = errorText(e)
    return { ok: false, error: lastError }
  }
}

// 退出 / 解散空间时清掉残留的共享操作，避免重建空间后旧操作回流
function discardFamilyOps() {
  saveOutbox(loadOutbox().filter((op) => op.domain !== 'family'))
}

// 只清本机队列与元信息，不动任何云端数据。
// 共享空间里「一键清除所有数据」走这条路：一人清缓存不能删掉全家人的记录。
function clearLocalOnly() {
  saveOutbox([])
  try {
    wx.removeStorageSync(META_KEY)
  } catch (e) {
    console.error('[sync] 清除云同步元信息失败', e)
  }
}

// 清空所有云端数据（配合 storage.clearAllData 使用，尽力而为）
function clearAll() {
  saveOutbox([])
  try {
    wx.removeStorageSync(META_KEY)
  } catch (e) {
    console.error('[sync] 清除云同步元信息失败', e)
  }
  if (!available) return
  ALL_COLLECTIONS.forEach((collName) => {
    fetchCollection(collName)
      .then((docs) =>
        Promise.all(docs.map((doc) => db.collection(collName).doc(doc._id).remove()))
      )
      .catch((e) => console.error('[sync] 清空云端集合失败', collName, e))
  })
}

module.exports = {
  KEY_META,
  SINGLETON_TYPES,
  ALL_COLLECTIONS,
  init,
  isAvailable,
  isConfigured,
  enqueueUpsert,
  enqueueRemove,
  flush,
  fetchAll,
  fetchProfileFast,
  initialUploadIfNeeded,
  diagnose,
  getPendingValues,
  getSingletonUpdatedAt,
  setSingletonUpdatedAt,
  markPullSettled,
  isPullSettled,
  touchSync,
  setLastError,
  getStatus,
  inspect,
  probeWrite,
  uploadLocalProfile,
  saveProfileNow,
  clearAll,
  clearLocalOnly,
  discardFamilyOps
}
