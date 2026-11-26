const sync = require('./sync')
const vaccineUtil = require('./vaccine')
const family = require('./family')

const KEYS = {
  PROFILE: 'bc_profile',
  KICKS: 'bc_kicks',
  CONTRACTIONS: 'bc_contractions',
  MATERNAL_WEIGHTS: 'bc_maternal_weights',
  FETAL_WEIGHTS: 'bc_fetal_weights',
  HOSPITAL_BAG: 'bc_hospital_bag',
  SETTINGS: 'bc_settings',
  MATERNITY_LEAVE: 'bc_maternity_leave',
  // 备孕模块
  CYCLES: 'bc_cycles',
  BBT: 'bc_bbt',
  OVULATION_TESTS: 'bc_ovulation_tests',
  INTERCOURSE: 'bc_intercourse',
  PRECONCEPTION: 'bc_preconception',
  // 喂养模块
  FEEDINGS: 'bc_feedings',
  DIAPERS: 'bc_diapers',
  SLEEPS: 'bc_sleeps',
  GROWTH: 'bc_growth',
  VACCINES: 'bc_vaccines',
  MILESTONES: 'bc_milestones',
  // 共享域单例：本地仍用独立 key，读取时合并进 getProfile / getSettings，页面零改动
  FAMILY_BABY: 'bc_family_baby',
  FAMILY_SETTINGS: 'bc_family_settings'
}

const MAX_RECORDS = 200

function get(key, defaultValue) {
  try {
    const value = wx.getStorageSync(key)
    // wx.getStorageSync 在 key 不存在时返回空字符串 ''，需视为缺省
    if (value === undefined || value === null || value === '') return defaultValue
    return value
  } catch (e) {
    return defaultValue
  }
}

function set(key, value) {
  try {
    wx.setStorageSync(key, value)
  } catch (e) {
    console.error('storage set failed', key, e)
  }
}

// 传入 key 时，被本地上限裁掉的旧记录会同步从云端删除，
// 否则它们会在下次全量回流时「复活」。合并场景不传 key（由云端自行收敛）。
function trimList(list, max, key) {
  if (list.length <= max) return list
  const meta = key && sync.KEY_META[key]
  if (meta && !meta.type) {
    list.slice(max).forEach((record) => {
      const value = record[meta.unique]
      if (value !== undefined && value !== null && value !== '') {
        sync.enqueueRemove(key, value)
      }
    })
  }
  return list.slice(0, max)
}

function generateId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

// 共享空间里 baby 字段来自共享域，预产期 / 阶段 / 省份仍属私有。
// 合并成完整档案返回，所有页面继续用 getProfile()，无需感知双域。
function getProfile() {
  const profile = get(KEYS.PROFILE, null)
  // 旧版本档案没有 stage 字段，读取时自动迁移：有预产期视为孕期，否则视为备孕
  if (profile && !profile.stage) {
    profile.stage = profile.dueDate ? 'pregnant' : 'preconception'
    set(KEYS.PROFILE, profile)
  }
  // 共享档案只在空间激活时参与视图；退出空间后残留的本地 key 不应继续生效。
  const sharedBaby = family.isActive() ? get(KEYS.FAMILY_BABY, null) : null
  const hasSharedBaby = !!(sharedBaby && Object.keys(sharedBaby).length)
  if (!profile) {
    // 加入空间的家人通常从没设过自己的私有档案：共享宝宝档案就是他的档案。
    // 不落盘、不推私有云端——退出空间后自然回到「未设置档案」，也不能凭空
    // 在成员的私有域里造出一份不属于自己的产后档案。
    return hasSharedBaby
      ? { stage: 'postpartum', baby: Object.assign({}, sharedBaby) }
      : profile
  }
  if (hasSharedBaby) {
    // 返回副本，不改动 get() 取出的对象：空间内共享单元是宝宝，首页结构一律
    // 按产后走。成员私有的孕期 / 备孕档案仍完整保留在私有域，只是不决定首页
    // 展示（否则加入空间后记录全不见），退出空间后原档案原样生效。
    return Object.assign({}, profile, {
      stage: 'postpartum',
      baby: Object.assign({}, profile.baby || {}, sharedBaby)
    })
  }
  return profile
}

function saveProfile(profile) {
  const next = Object.assign({}, profile)
  if (family.isActive()) {
    const baby = next.baby || {}
    delete next.baby
    // 只有 owner 能改宝宝档案（改出生日期会重算整份疫苗针次）
    if (family.isOwner()) {
      set(KEYS.FAMILY_BABY, baby)
      sync.enqueueUpsert(KEYS.FAMILY_BABY, baby)
    } else {
      console.warn('[storage] 非创建者不修改共享宝宝档案')
    }
  }
  set(KEYS.PROFILE, next)
  // 返回 Promise<{ok, error}>：用户显式保存必须等到云端给出明确结果，
  // 页面不能再只凭「本地写成功」就弹「保存成功」。
  // 失败时 sync 会把 op 留在 outbox 继续补推，不丢档案。
  return sync.saveProfileNow(next)
}

// 共享记录落本地时先补作者，回流前也能在最近记录里显示「谁记的」
function stampAuthor(record) {
  if (!family.isActive() || (record && record.authorOpenid)) return record
  return Object.assign({}, record, {
    authorOpenid: family.getMyOpenid(),
    authorName: family.getMyName()
  })
}

function authorLabel(record) {
  if (!record || !record.authorOpenid) return ''
  if (family.isActive() && record.authorOpenid === family.getMyOpenid()) return '我'
  return record.authorName || '家人'
}

function getList(key) {
  const value = get(key, [])
  return Array.isArray(value) ? value : []
}

function getKicks() {
  return getList(KEYS.KICKS)
}

function saveKick(record) {
  const list = getKicks()
  list.unshift(record)
  set(KEYS.KICKS, trimList(list, MAX_RECORDS, KEYS.KICKS))
  sync.enqueueUpsert(KEYS.KICKS, record)
  return record
}

function getContractions() {
  return getList(KEYS.CONTRACTIONS)
}

function saveContractionSession(session) {
  const list = getContractions()
  list.unshift(session)
  set(KEYS.CONTRACTIONS, trimList(list, MAX_RECORDS, KEYS.CONTRACTIONS))
  sync.enqueueUpsert(KEYS.CONTRACTIONS, session)
  return session
}

function getMaternalWeights() {
  return getList(KEYS.MATERNAL_WEIGHTS)
}

function saveMaternalWeight(record) {
  const list = getMaternalWeights()
  const idx = list.findIndex((item) => item.date === record.date)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  list.sort((a, b) => (a.date < b.date ? 1 : -1))
  set(KEYS.MATERNAL_WEIGHTS, trimList(list, MAX_RECORDS, KEYS.MATERNAL_WEIGHTS))
  sync.enqueueUpsert(KEYS.MATERNAL_WEIGHTS, record)
  return record
}

function deleteMaternalWeight(id) {
  const list = getMaternalWeights()
  const target = list.find((item) => item.id === id)
  set(KEYS.MATERNAL_WEIGHTS, list.filter((item) => item.id !== id))
  // 云端按 date 唯一,删除需传日期
  if (target) sync.enqueueRemove(KEYS.MATERNAL_WEIGHTS, target.date)
}

function getFetalWeights() {
  return getList(KEYS.FETAL_WEIGHTS)
}

function saveFetalWeight(record) {
  const list = getFetalWeights()
  list.unshift(record)
  set(KEYS.FETAL_WEIGHTS, trimList(list, MAX_RECORDS, KEYS.FETAL_WEIGHTS))
  sync.enqueueUpsert(KEYS.FETAL_WEIGHTS, record)
  return record
}

function getHospitalBag() {
  return get(KEYS.HOSPITAL_BAG, null)
}

function saveHospitalBag(data) {
  set(KEYS.HOSPITAL_BAG, data)
  sync.enqueueUpsert(KEYS.HOSPITAL_BAG, data)
}

// 喂奶间隔是家庭级口径（首页「该喂奶了」全家要一致）；
// lastUsed（一键奶量模板）与提醒开关仍是个人偏好，绝不共享。
function getSettings() {
  const base = get(KEYS.SETTINGS, {
    kickReminderTime: '09:00',
    kickReminderEnabled: false,
    feedingIntervalHours: 3
  })
  const shared = family.isActive() ? get(KEYS.FAMILY_SETTINGS, null) : null
  if (shared && shared.feedingIntervalHours) {
    return Object.assign({}, base, { feedingIntervalHours: shared.feedingIntervalHours })
  }
  return base
}

function saveSettings(settings) {
  const next = Object.assign({}, settings)
  if (family.isActive()) {
    const shared = { feedingIntervalHours: Number(next.feedingIntervalHours) || 3 }
    set(KEYS.FAMILY_SETTINGS, shared)
    sync.enqueueUpsert(KEYS.FAMILY_SETTINGS, shared)
    delete next.feedingIntervalHours
  }
  set(KEYS.SETTINGS, next)
  sync.enqueueUpsert(KEYS.SETTINGS, next)
}

function getMaternityLeaveConfig() {
  return get(KEYS.MATERNITY_LEAVE, null)
}

function saveMaternityLeaveConfig(config) {
  set(KEYS.MATERNITY_LEAVE, config)
  sync.enqueueUpsert(KEYS.MATERNITY_LEAVE, config)
}

// ---------- 备孕：月经周期 ----------

function getCycles() {
  return getList(KEYS.CYCLES)
}

function saveCycle(record) {
  const list = getCycles()
  const idx = list.findIndex((item) => item.id === record.id)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  list.sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
  set(KEYS.CYCLES, trimList(list, MAX_RECORDS, KEYS.CYCLES))
  sync.enqueueUpsert(KEYS.CYCLES, record)
  return record
}

function deleteCycle(id) {
  const list = getCycles().filter((item) => item.id !== id)
  set(KEYS.CYCLES, list)
  sync.enqueueRemove(KEYS.CYCLES, id)
}

// ---------- 备孕：基础体温 ----------

function getBbt() {
  return getList(KEYS.BBT)
}

// 同一天只有一条体温，按日期 upsert 并按日期倒序
function saveBbt(record) {
  const list = getBbt()
  const idx = list.findIndex((item) => item.date === record.date)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  list.sort((a, b) => (a.date < b.date ? 1 : -1))
  set(KEYS.BBT, trimList(list, MAX_RECORDS, KEYS.BBT))
  sync.enqueueUpsert(KEYS.BBT, record)
  return record
}

function deleteBbt(id) {
  const list = getBbt()
  const target = list.find((item) => item.id === id)
  set(KEYS.BBT, list.filter((item) => item.id !== id))
  if (target) sync.enqueueRemove(KEYS.BBT, target.date)
}

// ---------- 备孕：排卵试纸 ----------

function getOvulationTests() {
  return getList(KEYS.OVULATION_TESTS)
}

function saveOvulationTest(record) {
  const list = getOvulationTests()
  list.unshift(record)
  list.sort((a, b) => (`${a.date} ${a.time}` < `${b.date} ${b.time}` ? 1 : -1))
  set(KEYS.OVULATION_TESTS, trimList(list, MAX_RECORDS, KEYS.OVULATION_TESTS))
  sync.enqueueUpsert(KEYS.OVULATION_TESTS, record)
  return record
}

function deleteOvulationTest(id) {
  const list = getOvulationTests().filter((item) => item.id !== id)
  set(KEYS.OVULATION_TESTS, list)
  sync.enqueueRemove(KEYS.OVULATION_TESTS, id)
}

// ---------- 备孕：同房记录 ----------

function getIntercourse() {
  return getList(KEYS.INTERCOURSE)
}

// 同一天一条，按日期 upsert 并倒序
function saveIntercourse(record) {
  const list = getIntercourse()
  const idx = list.findIndex((item) => item.date === record.date)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  list.sort((a, b) => (a.date < b.date ? 1 : -1))
  set(KEYS.INTERCOURSE, trimList(list, MAX_RECORDS, KEYS.INTERCOURSE))
  sync.enqueueUpsert(KEYS.INTERCOURSE, record)
  return record
}

function deleteIntercourse(id) {
  const list = getIntercourse()
  const target = list.find((item) => item.id === id)
  set(KEYS.INTERCOURSE, list.filter((item) => item.id !== id))
  if (target) sync.enqueueRemove(KEYS.INTERCOURSE, target.date)
}

// ---------- 备孕：清单（叶酸打卡 + 孕前检查） ----------

function getPreconception() {
  return get(KEYS.PRECONCEPTION, null)
}

function savePreconception(data) {
  set(KEYS.PRECONCEPTION, data)
  sync.enqueueUpsert(KEYS.PRECONCEPTION, data)
}

// ---------- 喂养模块 ----------

// 记录按 日期+时间 倒序。
// 母乳 / 睡眠用 startTime，瓶喂 / 尿布用 time；两个都没有时按 00:00 处理。
// 排序键相等必须返回 0（旧实现返回 -1 会反转整个列表，导致满 200 条时
// 刚写入的新记录被裁掉，本地与云端出现不一致）。
function sortByDateTimeDesc(list, timeField) {
  const keyOf = (item) => `${item.date} ${item[timeField] || item.time || item.startTime || '00:00'}`
  return list.sort((a, b) => {
    const ka = keyOf(a)
    const kb = keyOf(b)
    if (ka === kb) return 0
    return ka < kb ? 1 : -1
  })
}

function getFeedings() {
  return getList(KEYS.FEEDINGS)
}

function saveFeeding(record) {
  const stamped = stampAuthor(record)
  const list = getFeedings()
  const idx = list.findIndex((item) => item.id === stamped.id)
  if (idx >= 0) {
    list[idx] = stamped
  } else {
    list.unshift(stamped)
  }
  set(KEYS.FEEDINGS, trimList(sortByDateTimeDesc(list, 'startTime'), MAX_RECORDS, KEYS.FEEDINGS))
  sync.enqueueUpsert(KEYS.FEEDINGS, stamped)
  return stamped
}

function deleteFeeding(id) {
  set(KEYS.FEEDINGS, getFeedings().filter((item) => item.id !== id))
  sync.enqueueRemove(KEYS.FEEDINGS, id)
}

function getDiapers() {
  return getList(KEYS.DIAPERS)
}

function saveDiaper(record) {
  const stamped = stampAuthor(record)
  const list = getDiapers()
  const idx = list.findIndex((item) => item.id === stamped.id)
  if (idx >= 0) {
    list[idx] = stamped
  } else {
    list.unshift(stamped)
  }
  set(KEYS.DIAPERS, trimList(sortByDateTimeDesc(list, 'time'), MAX_RECORDS, KEYS.DIAPERS))
  sync.enqueueUpsert(KEYS.DIAPERS, stamped)
  return stamped
}

function deleteDiaper(id) {
  set(KEYS.DIAPERS, getDiapers().filter((item) => item.id !== id))
  sync.enqueueRemove(KEYS.DIAPERS, id)
}

function getSleeps() {
  const list = getList(KEYS.SLEEPS)
  // 共享空间里「进行中」最多一条：两人同时点「睡着了」时以最新一条为准
  const ongoing = list.filter((item) => !item.endTime)
  if (ongoing.length <= 1) return list
  const keepId = ongoing[0].id
  return list.filter((item) => item.endTime || item.id === keepId)
}

function saveSleep(record) {
  const stamped = stampAuthor(record)
  const list = getSleeps()
  let target = stamped
  if (!stamped.endTime) {
    // 已有未结束的睡眠：复用它的 id，不新建第二条（云函数还有并发兜底）
    const ongoing = list.find((item) => !item.endTime && item.id !== stamped.id)
    if (ongoing) {
      target = Object.assign({}, stamped, {
        id: ongoing.id,
        authorOpenid: ongoing.authorOpenid,
        authorName: ongoing.authorName
      })
    }
  }
  const idx = list.findIndex((item) => item.id === target.id)
  if (idx >= 0) {
    list[idx] = target
  } else {
    list.unshift(target)
  }
  set(KEYS.SLEEPS, trimList(sortByDateTimeDesc(list, 'startTime'), MAX_RECORDS, KEYS.SLEEPS))
  sync.enqueueUpsert(KEYS.SLEEPS, target)
  return target
}

function deleteSleep(id) {
  set(KEYS.SLEEPS, getSleeps().filter((item) => item.id !== id))
  sync.enqueueRemove(KEYS.SLEEPS, id)
}

// ---------- 生长记录 ----------

function getGrowth() {
  return getList(KEYS.GROWTH)
}

// 私有域同一天一条；共享域按 id（两人同日各量一次都必须保留）
function saveGrowth(record) {
  const stamped = stampAuthor(record)
  const matchField = family.isActive() ? 'id' : 'date'
  const list = getGrowth()
  const idx = list.findIndex((item) => item[matchField] === stamped[matchField])
  if (idx >= 0) {
    list[idx] = stamped
  } else {
    list.unshift(stamped)
  }
  list.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1))
  set(KEYS.GROWTH, trimList(list, MAX_RECORDS, KEYS.GROWTH))
  sync.enqueueUpsert(KEYS.GROWTH, stamped)
  return stamped
}

function deleteGrowth(id) {
  const list = getGrowth()
  const target = list.find((item) => item.id === id)
  set(KEYS.GROWTH, list.filter((item) => item.id !== id))
  if (target) sync.enqueueRemove(KEYS.GROWTH, target.date)
}

// ---------- 疫苗计划（v2：方案实例清单；读取时惰性迁移旧打卡结构） ----------
// 旧结构 { records: { scheduleId: 'YYYY-MM-DD' } } 会按 id 迁移成「免费一类」方案的 doneDate，
// 不新增 storage key / 云集合；迁移结果只回写一次，避免每次读取都触发同步。

function getVaccines() {
  const raw = get(KEYS.VACCINES, {})
  const profile = getProfile() || {}
  const birthDate = (profile.baby || {}).birthDate || ''
  const data = vaccineUtil.normalize(raw, birthDate)
  if (!raw || raw.version !== vaccineUtil.VAX_VERSION || JSON.stringify(raw) !== JSON.stringify(data)) {
    set(KEYS.VACCINES, data)
    // 云端首次回流完成前只写本地：空设备惰性生成的「免费一类未初始化」清单
    // 不能抢在回流之前推上云，否则会覆盖别的设备已选好的五联方案
    if (sync.isPullSettled()) sync.enqueueUpsert(KEYS.VACCINES, data)
  }
  return data
}

function saveVaccines(data) {
  set(KEYS.VACCINES, data)
  sync.enqueueUpsert(KEYS.VACCINES, data)
}

// ---------- 里程碑打卡（{ records: { milestoneId: 'YYYY-MM-DD' } }） ----------

function getMilestones() {
  return get(KEYS.MILESTONES, { records: {} })
}

function saveMilestones(data) {
  set(KEYS.MILESTONES, data)
  sync.enqueueUpsert(KEYS.MILESTONES, data)
}

function clearAllData() {
  Object.values(KEYS).forEach((key) => wx.removeStorageSync(key))
  if (family.isActive()) {
    // 共享空间里「一键清除所有数据」只清本机：一人清缓存不能删掉全家人的记录
    sync.clearLocalOnly()
    family.forgetSpace()
  } else {
    sync.clearAll()
  }
}

// 退出 / 解散空间后清掉本机的共同记录，私有域数据一个都不动
function clearSharedLocal() {
  family.clearLocalShared([
    KEYS.FEEDINGS, KEYS.DIAPERS, KEYS.SLEEPS, KEYS.GROWTH,
    KEYS.VACCINES, KEYS.MILESTONES, KEYS.FAMILY_BABY, KEYS.FAMILY_SETTINGS
  ])
  sync.discardFamilyOps()
}

// ---------- 云端数据合并(换设备/重装后恢复) ----------
// 合并原则:本地有待同步修改的记录以本地为准,其余取并集

function dateDesc(a, b) {
  if (a.date === b.date) return 0
  return a.date < b.date ? 1 : -1
}

function dateTimeDesc(timeField) {
  return (a, b) => {
    const ka = `${a.date} ${a[timeField] || a.time || a.startTime || '00:00'}`
    const kb = `${b.date} ${b[timeField] || b.time || b.startTime || '00:00'}`
    if (ka === kb) return 0
    return ka < kb ? 1 : -1
  }
}

const LIST_MERGE_META = {
  [KEYS.KICKS]: { unique: 'id', sorter: dateTimeDesc('startTime') },
  [KEYS.CONTRACTIONS]: { unique: 'id', sorter: dateDesc },
  [KEYS.MATERNAL_WEIGHTS]: { unique: 'date', sorter: dateDesc },
  [KEYS.FETAL_WEIGHTS]: { unique: 'id', sorter: dateDesc },
  [KEYS.CYCLES]: { unique: 'id', sorter: (a, b) => (a.startDate === b.startDate ? 0 : a.startDate < b.startDate ? 1 : -1) },
  [KEYS.BBT]: { unique: 'date', sorter: dateDesc },
  [KEYS.OVULATION_TESTS]: { unique: 'id', sorter: dateTimeDesc('time') },
  [KEYS.INTERCOURSE]: { unique: 'date', sorter: dateDesc },
  [KEYS.FEEDINGS]: { unique: 'id', sorter: dateTimeDesc('startTime') },
  [KEYS.DIAPERS]: { unique: 'id', sorter: dateTimeDesc('time') },
  [KEYS.SLEEPS]: { unique: 'id', sorter: dateTimeDesc('startTime') },
  [KEYS.GROWTH]: { unique: 'date', sorter: dateDesc }
}

function mergeList(key, unique, sorter, cloudList) {
  const local = getList(key)
  const pending = sync.getPendingValues(key)
  const map = new Map()
  cloudList.forEach((record) => {
    const value = record[unique]
    // 待同步的记录以本地为准,跳过云端版本
    if (value !== undefined && !pending.has(value)) map.set(value, record)
  })
  local.forEach((record) => {
    map.set(record[unique], record)
  })
  const merged = sorter ? [...map.values()].sort(sorter) : [...map.values()]
  set(key, trimList(merged, MAX_RECORDS))
}

function mergeSingleton(key, cloudData, cloudUpdatedAt) {
  // 本地有待同步修改时以本地为准
  if (sync.getPendingValues(key).size) return
  if (cloudData === undefined || cloudData === null) return
  const local = get(key, null)
  const meta = sync.KEY_META[key]
  // 整对象单例按时间戳比较：云端比本地新才覆盖，避免旧快照把新方案合回来
  const cloudStamp = cloudUpdatedAt || 0
  const localStamp = meta ? sync.getSingletonUpdatedAt(meta.type) : 0
  // 两边都没有时间戳时（旧版云端文档 / 清缓存后本地生成的默认档案）以云端为准：
  // 否则 0 > 0 不成立，换设备恢复会永远拉不回档案
  const cloudWins = local === null || cloudStamp > localStamp ||
    (cloudStamp === 0 && localStamp === 0)
  if (cloudWins) {
    set(key, cloudData)
    if (meta) sync.setSingletonUpdatedAt(meta.type, cloudStamp)
  }
}

function mergeAll(cloud) {
  Object.keys(LIST_MERGE_META).forEach((key) => {
    const cloudList = cloud.lists[key]
    if (Array.isArray(cloudList) && cloudList.length) {
      const { sorter } = LIST_MERGE_META[key]
      // 共享域 growth 按 id 合并，私有域仍按 date
      const unique = key === KEYS.GROWTH && family.isActive()
        ? 'id'
        : LIST_MERGE_META[key].unique
      mergeList(key, unique, sorter, cloudList)
    }
  })
  const stamps = cloud.singlesUpdatedAt || {}
  sync.SINGLETON_TYPES.forEach(({ key, type }) => {
    mergeSingleton(key, cloud.singles[type], stamps[type])
  })
}

// 启动过渡快速通道：只把云端档案合回本地，让首页结构能立刻定下来。
// 复用 mergeSingleton 的时间戳比较与待推队列保护：本地有未推送的修改时
// 绝不被云端旧快照覆盖。其余单例与记录仍由随后的 syncFromCloud() 全量合并。
function applyProfileFast(snapshot) {
  if (!snapshot || snapshot.data === undefined || snapshot.data === null) return false
  mergeSingleton(KEYS.PROFILE, snapshot.data, snapshot.updatedAt)
  return !!getProfile()
}

// 共享空间成员没有私有 profile，启动屏等的是空间里的宝宝档案而不是 user_data。
// 与 applyProfileFast 同样复用 mergeSingleton 的时间戳 / 待推队列保护。
function applyFamilyProfileFast(snapshot) {
  if (!snapshot || !snapshot.data || !family.isActive()) return false
  mergeSingleton(KEYS.FAMILY_BABY, snapshot.data, snapshot.updatedAt)
  return !!getProfile()
}

// 云端往返顺序：拉取快照 -> 首次启用时显式全量首传 -> 补推队列 -> 合并回流。
// 无论成功失败都会解除「回流闸门」，否则单例惰性写入会被永久抑制。
// 返回 Promise<boolean>：是否成功完成一次云端往返。
function syncFromCloud() {
  if (!sync.isAvailable()) {
    sync.markPullSettled()
    return Promise.resolve(false)
  }
  let snapshot = null
  // 先恢复空间归属：换设备 / 重装后本地 familyId 会丢，必须在拉快照前
  // 确定哪些 key 走共享域，否则旧设备会把家庭记录当成私有数据推上去
  return family.restore()
    .then(() => sync.fetchAll())
    .then((cloud) => {
      if (!cloud) return null
      snapshot = cloud
      return family.fetchShared().catch((e) => {
        // 云函数未部署 / 网络失败不阻塞私有域同步
        console.warn('[storage] 共享域快照拉取失败，先按私有域同步', e && e.message)
        return null
      })
    })
    .then((shared) => {
      if (!snapshot) {
        sync.markPullSettled()
        return false
      }
      // 共享域快照覆盖同名 key：私有集合里可能还留着迁移前的空壳
      if (shared) {
        Object.keys(shared.lists || {}).forEach((key) => {
          snapshot.lists[key] = shared.lists[key]
        })
        Object.keys(shared.singles || {}).forEach((type) => {
          snapshot.singles[type] = shared.singles[type]
          snapshot.singlesUpdatedAt[type] = (shared.singlesUpdatedAt || {})[type] || 0
        })
      }
      // 存量空间自愈：早期 create 只写了 families 主档，没把宝宝档案写进
      // family_data。owner 本机有私有档案所以一直正常，但没有私有档案的成员
      // 读不到共享 baby，首页只会停在「设置我的档案」。owner 每次同步发现云端
      // 缺 baby 就补推一次，历史空间无需重建，也不用改云函数重新部署。
      const cloudBaby = snapshot.singles.baby
      if (family.isOwner() && (!cloudBaby || !Object.keys(cloudBaby).length)) {
        const privateBaby = (get(KEYS.PROFILE, null) || {}).baby || {}
        if (Object.keys(privateBaby).length) {
          set(KEYS.FAMILY_BABY, Object.assign({}, privateBaby))
          sync.enqueueUpsert(KEYS.FAMILY_BABY, Object.assign({}, privateBaby))
        }
      }
      return sync.initialUploadIfNeeded(snapshot)
        .then(() => sync.flush(true))
        .then(() => {
          mergeAll(snapshot)
          sync.markPullSettled()
          sync.touchSync()
          return true
        })
    })
    .catch((e) => {
      sync.setLastError(e)
      sync.markPullSettled()
      console.error('[storage] 云端同步失败', e)
      return false
    })
}

module.exports = {
  KEYS,
  generateId,
  getProfile,
  saveProfile,
  getKicks,
  saveKick,
  getContractions,
  saveContractionSession,
  getMaternalWeights,
  saveMaternalWeight,
  deleteMaternalWeight,
  getFetalWeights,
  saveFetalWeight,
  getHospitalBag,
  saveHospitalBag,
  getSettings,
  saveSettings,
  getMaternityLeaveConfig,
  saveMaternityLeaveConfig,
  getCycles,
  saveCycle,
  deleteCycle,
  getBbt,
  saveBbt,
  deleteBbt,
  getOvulationTests,
  saveOvulationTest,
  deleteOvulationTest,
  getIntercourse,
  saveIntercourse,
  deleteIntercourse,
  getPreconception,
  savePreconception,
  getFeedings,
  saveFeeding,
  deleteFeeding,
  getDiapers,
  saveDiaper,
  deleteDiaper,
  getSleeps,
  saveSleep,
  deleteSleep,
  getGrowth,
  saveGrowth,
  deleteGrowth,
  getVaccines,
  saveVaccines,
  getMilestones,
  saveMilestones,
  clearAllData,
  clearSharedLocal,
  authorLabel,
  applyProfileFast,
  applyFamilyProfileFast,
  syncFromCloud
}
