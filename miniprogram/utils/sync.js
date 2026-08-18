// 云同步引擎:本地数据 -> 微信云开发数据库
// 设计原则:本地持久化先行(必然成功),云端同步异步进行,失败进入持久化重试队列,
// 杀掉小程序也不丢,下次启动/网络恢复/下次写入时自动重试。

// TODO: 替换为你的云开发环境 ID(微信开发者工具 -> 云开发 -> 环境 ID)
const CLOUD_ENV = 'YOUR_CLOUD_ENV_ID'

const OUTBOX_KEY = 'bc_outbox'
const MAX_RETRIES = 20

// 存储 key -> 云端集合映射
// unique: 记录唯一字段('id' 或 'date');singleton 类存放在 user_data 集合,以 type 区分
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
  bc_milestones: { coll: 'user_data', unique: 'type', type: 'milestones' }
}

const SINGLETON_TYPES = Object.keys(KEY_META)
  .filter((key) => KEY_META[key].type)
  .map((key) => ({ key, type: KEY_META[key].type }))

let db = null
let available = false
let flushing = false

function isConfigured() {
  return CLOUD_ENV && CLOUD_ENV !== 'YOUR_CLOUD_ENV_ID'
}

function init() {
  if (db) return available
  if (!isConfigured()) {
    console.warn('[sync] 未配置云环境 ID,当前为纯本地模式')
    return false
  }
  try {
    if (!wx.cloud) {
      console.warn('[sync] 基础库不支持 wx.cloud,当前为纯本地模式')
      return false
    }
    wx.cloud.init({ env: CLOUD_ENV, traceUser: true })
    db = wx.cloud.database()
    available = true
  } catch (e) {
    console.error('[sync] 云环境初始化失败,当前为纯本地模式', e)
    available = false
  }
  return available
}

function isAvailable() {
  return available
}

// ---------- 重试队列(持久化) ----------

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

// 去掉云端自动注入的字段,避免回写冲突
function sanitize(record) {
  if (!record || typeof record !== 'object') return record
  const { _id, _openid, ...rest } = record
  return rest
}

// 列表记录保存/更新
function enqueueUpsert(key, record) {
  const meta = KEY_META[key]
  if (!meta) return
  const outbox = loadOutbox()
  const uniqueValue = meta.type ? meta.type : record[meta.unique]
  // 同一记录的连续修改合并为最后一次,减少队列体积
  const idx = outbox.findIndex(
    (op) => op.key === key && op.uniqueValue === uniqueValue && op.action !== 'remove'
  )
  const op = { opId: generateOpId(), key, action: 'upsert', uniqueValue, record: sanitize(record), retries: 0 }
  if (idx >= 0) {
    outbox[idx] = op
  } else {
    outbox.push(op)
  }
  saveOutbox(outbox)
  flush()
}

// 列表记录删除
function enqueueRemove(key, uniqueValue) {
  const meta = KEY_META[key]
  if (!meta || meta.type) return
  let outbox = loadOutbox()
  // 先删掉该记录待同步的 upsert,再追加 remove,保证最终状态正确
  outbox = outbox.filter((op) => !(op.key === key && op.uniqueValue === uniqueValue))
  outbox.push({ opId: generateOpId(), key, action: 'remove', uniqueValue, retries: 0 })
  saveOutbox(outbox)
  flush()
}

// ---------- 队列执行 ----------

function buildDocData(meta, record) {
  if (meta.type) return { type: meta.type, data: sanitize(record) }
  return sanitize(record)
}

async function applyOp(op) {
  const meta = KEY_META[op.key]
  const coll = db.collection(meta.coll)
  const match = meta.type ? { type: meta.type } : { [meta.unique]: op.uniqueValue }
  const res = await coll.where(match).limit(1).get()
  if (op.action === 'remove') {
    if (res.data.length) await coll.doc(res.data[0]._id).remove()
    return
  }
  const data = buildDocData(meta, op.record)
  if (res.data.length) {
    await coll.doc(res.data[0]._id).update({ data })
  } else {
    await coll.add({ data })
  }
}

// 顺序执行队列;任一操作失败即停止(通常是断网),剩余操作留待下次重试
function flush() {
  if (!available || flushing) return Promise.resolve()
  flushing = true
  const outbox = loadOutbox()
  let chain = Promise.resolve()
  const runNext = () => {
    if (!outbox.length) return Promise.resolve()
    const op = outbox[0]
    return applyOp(op)
      .then(() => {
        outbox.shift()
        saveOutbox(outbox)
        return runNext()
      })
      .catch((e) => {
        op.retries = (op.retries || 0) + 1
        if (op.retries > MAX_RETRIES) {
          // 超过重试上限(通常是数据非法等永久性错误),丢弃该操作避免阻塞整个队列
          // 注意:本地数据仍在,仅该次云端同步放弃
          console.error('[sync] 操作超过重试上限被丢弃', op, e)
          outbox.shift()
          saveOutbox(outbox)
          return runNext()
        }
        saveOutbox(outbox)
        console.warn('[sync] 同步暂停,待下次重试', e)
      })
  }
  return chain
    .then(runNext)
    .finally(() => {
      flushing = false
    })
}

// ---------- 云端全量拉取(用于换设备/重装后恢复) ----------

async function fetchCollection(collName) {
  const all = []
  let skip = 0
  // 客户端 SDK 单次最多返回 100 条,循环翻页
  while (true) {
    const res = await db.collection(collName).limit(100).skip(skip).get()
    all.push(...res.data)
    if (res.data.length < 100) break
    skip += 100
  }
  return all
}

// 返回 { lists: { 存储key: [记录...] }, singles: { type: 数据 } }
async function fetchAll() {
  if (!available) return null
  const lists = {}
  const listKeys = Object.keys(KEY_META).filter((key) => !KEY_META[key].type)
  await Promise.all(
    listKeys.map(async (key) => {
      const docs = await fetchCollection(KEY_META[key].coll)
      lists[key] = docs.map(sanitize)
    })
  )
  const singles = {}
  const userDocs = await fetchCollection('user_data')
  userDocs.forEach((doc) => {
    if (doc.type && doc.data !== undefined) singles[doc.type] = doc.data
  })
  return { lists, singles }
}

// 当前队列中某 key 待同步的唯一值集合(合并时这些记录以本地为准)
function getPendingValues(key) {
  const values = new Set()
  loadOutbox().forEach((op) => {
    if (op.key === key) values.add(op.uniqueValue)
  })
  return values
}

// 清空所有云端数据(配合 storage.clearAllData 使用,尽力而为)
function clearAll() {
  saveOutbox([])
  if (!available) return
  const colls = [...new Set(Object.values(KEY_META).map((m) => m.coll))]
  colls.forEach((collName) => {
    fetchCollection(collName)
      .then((docs) => Promise.all(docs.map((doc) => db.collection(collName).doc(doc._id).remove())))
      .catch((e) => console.error('[sync] 清空云端集合失败', collName, e))
  })
}

module.exports = {
  KEY_META,
  SINGLETON_TYPES,
  init,
  isAvailable,
  enqueueUpsert,
  enqueueRemove,
  flush,
  fetchAll,
  getPendingValues,
  clearAll
}
