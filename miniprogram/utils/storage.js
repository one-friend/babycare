const sync = require('./sync')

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
  MILESTONES: 'bc_milestones'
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

function trimList(list, max) {
  return list.length > max ? list.slice(0, max) : list
}

function generateId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

function getProfile() {
  const profile = get(KEYS.PROFILE, null)
  // 旧版本档案没有 stage 字段，读取时自动迁移：有预产期视为孕期，否则视为备孕
  if (profile && !profile.stage) {
    profile.stage = profile.dueDate ? 'pregnant' : 'preconception'
    set(KEYS.PROFILE, profile)
  }
  return profile
}

function saveProfile(profile) {
  set(KEYS.PROFILE, profile)
  sync.enqueueUpsert(KEYS.PROFILE, profile)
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
  set(KEYS.KICKS, trimList(list, MAX_RECORDS))
  sync.enqueueUpsert(KEYS.KICKS, record)
  return record
}

function getContractions() {
  return getList(KEYS.CONTRACTIONS)
}

function saveContractionSession(session) {
  const list = getContractions()
  list.unshift(session)
  set(KEYS.CONTRACTIONS, trimList(list, MAX_RECORDS))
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
  set(KEYS.MATERNAL_WEIGHTS, trimList(list, MAX_RECORDS))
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
  set(KEYS.FETAL_WEIGHTS, trimList(list, MAX_RECORDS))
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

function getSettings() {
  return get(KEYS.SETTINGS, {
    kickReminderTime: '09:00',
    kickReminderEnabled: false,
    feedingIntervalHours: 3
  })
}

function saveSettings(settings) {
  set(KEYS.SETTINGS, settings)
  sync.enqueueUpsert(KEYS.SETTINGS, settings)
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
  set(KEYS.CYCLES, trimList(list, MAX_RECORDS))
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
  set(KEYS.BBT, trimList(list, MAX_RECORDS))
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
  set(KEYS.OVULATION_TESTS, trimList(list, MAX_RECORDS))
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
  set(KEYS.INTERCOURSE, trimList(list, MAX_RECORDS))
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

// 记录按 日期+时间 倒序
function sortByDateTimeDesc(list, timeField) {
  return list.sort((a, b) => {
    const ka = `${a.date} ${a[timeField] || '00:00'}`
    const kb = `${b.date} ${b[timeField] || '00:00'}`
    return ka < kb ? 1 : -1
  })
}

function getFeedings() {
  return getList(KEYS.FEEDINGS)
}

function saveFeeding(record) {
  const list = getFeedings()
  const idx = list.findIndex((item) => item.id === record.id)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  set(KEYS.FEEDINGS, trimList(sortByDateTimeDesc(list, 'startTime'), MAX_RECORDS))
  sync.enqueueUpsert(KEYS.FEEDINGS, record)
  return record
}

function deleteFeeding(id) {
  set(KEYS.FEEDINGS, getFeedings().filter((item) => item.id !== id))
  sync.enqueueRemove(KEYS.FEEDINGS, id)
}

function getDiapers() {
  return getList(KEYS.DIAPERS)
}

function saveDiaper(record) {
  const list = getDiapers()
  const idx = list.findIndex((item) => item.id === record.id)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  set(KEYS.DIAPERS, trimList(sortByDateTimeDesc(list, 'time'), MAX_RECORDS))
  sync.enqueueUpsert(KEYS.DIAPERS, record)
  return record
}

function deleteDiaper(id) {
  set(KEYS.DIAPERS, getDiapers().filter((item) => item.id !== id))
  sync.enqueueRemove(KEYS.DIAPERS, id)
}

function getSleeps() {
  return getList(KEYS.SLEEPS)
}

function saveSleep(record) {
  const list = getSleeps()
  const idx = list.findIndex((item) => item.id === record.id)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  set(KEYS.SLEEPS, trimList(sortByDateTimeDesc(list, 'startTime'), MAX_RECORDS))
  sync.enqueueUpsert(KEYS.SLEEPS, record)
  return record
}

function deleteSleep(id) {
  set(KEYS.SLEEPS, getSleeps().filter((item) => item.id !== id))
  sync.enqueueRemove(KEYS.SLEEPS, id)
}

// ---------- 生长记录 ----------

function getGrowth() {
  return getList(KEYS.GROWTH)
}

// 同一天一条，按日期 upsert 并倒序
function saveGrowth(record) {
  const list = getGrowth()
  const idx = list.findIndex((item) => item.date === record.date)
  if (idx >= 0) {
    list[idx] = record
  } else {
    list.unshift(record)
  }
  list.sort((a, b) => (a.date < b.date ? 1 : -1))
  set(KEYS.GROWTH, trimList(list, MAX_RECORDS))
  sync.enqueueUpsert(KEYS.GROWTH, record)
  return record
}

function deleteGrowth(id) {
  const list = getGrowth()
  const target = list.find((item) => item.id === id)
  set(KEYS.GROWTH, list.filter((item) => item.id !== id))
  if (target) sync.enqueueRemove(KEYS.GROWTH, target.date)
}

// ---------- 疫苗接种打卡（{ records: { scheduleId: 'YYYY-MM-DD' } }） ----------

function getVaccines() {
  return get(KEYS.VACCINES, { records: {} })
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
  sync.clearAll()
}

// ---------- 云端数据合并(换设备/重装后恢复) ----------
// 合并原则:本地有待同步修改的记录以本地为准,其余取并集

function dateDesc(a, b) {
  return a.date < b.date ? 1 : -1
}

function dateTimeDesc(timeField) {
  return (a, b) => {
    const ka = `${a.date} ${a[timeField] || '00:00'}`
    const kb = `${b.date} ${b[timeField] || '00:00'}`
    return ka < kb ? 1 : -1
  }
}

const LIST_MERGE_META = {
  [KEYS.KICKS]: { unique: 'id', sorter: dateTimeDesc('startTime') },
  [KEYS.CONTRACTIONS]: { unique: 'id', sorter: dateDesc },
  [KEYS.MATERNAL_WEIGHTS]: { unique: 'date', sorter: dateDesc },
  [KEYS.FETAL_WEIGHTS]: { unique: 'id', sorter: dateDesc },
  [KEYS.CYCLES]: { unique: 'id', sorter: (a, b) => (a.startDate < b.startDate ? 1 : -1) },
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

function mergeSingleton(key, cloudData) {
  // 本地有待同步修改时以本地为准
  if (sync.getPendingValues(key).size) return
  const local = get(key, null)
  if (local === null && cloudData !== undefined && cloudData !== null) {
    set(key, cloudData)
  }
}

function mergeAll(cloud) {
  Object.keys(LIST_MERGE_META).forEach((key) => {
    const cloudList = cloud.lists[key]
    if (Array.isArray(cloudList) && cloudList.length) {
      const { unique, sorter } = LIST_MERGE_META[key]
      mergeList(key, unique, sorter, cloudList)
    }
  })
  sync.SINGLETON_TYPES.forEach(({ key, type }) => {
    mergeSingleton(key, cloud.singles[type])
  })
}

// 先把本地待同步的修改推送到云端,再拉取云端全量数据合并到本地
// 返回 Promise<boolean>:是否成功完成一次云端往返
function syncFromCloud() {
  if (!sync.isAvailable()) return Promise.resolve(false)
  return sync
    .flush()
    .then(() => sync.fetchAll())
    .then((cloud) => {
      if (!cloud) return false
      mergeAll(cloud)
      return true
    })
    .catch((e) => {
      console.error('云端同步失败', e)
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
  syncFromCloud
}
