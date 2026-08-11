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
  return record
}

function getContractions() {
  return getList(KEYS.CONTRACTIONS)
}

function saveContractionSession(session) {
  const list = getContractions()
  list.unshift(session)
  set(KEYS.CONTRACTIONS, trimList(list, MAX_RECORDS))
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
  return record
}

function deleteMaternalWeight(id) {
  const list = getMaternalWeights().filter((item) => item.id !== id)
  set(KEYS.MATERNAL_WEIGHTS, list)
}

function getFetalWeights() {
  return getList(KEYS.FETAL_WEIGHTS)
}

function saveFetalWeight(record) {
  const list = getFetalWeights()
  list.unshift(record)
  set(KEYS.FETAL_WEIGHTS, trimList(list, MAX_RECORDS))
  return record
}

function getHospitalBag() {
  return get(KEYS.HOSPITAL_BAG, null)
}

function saveHospitalBag(data) {
  set(KEYS.HOSPITAL_BAG, data)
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
}

function getMaternityLeaveConfig() {
  return get(KEYS.MATERNITY_LEAVE, null)
}

function saveMaternityLeaveConfig(config) {
  set(KEYS.MATERNITY_LEAVE, config)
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
  return record
}

function deleteCycle(id) {
  const list = getCycles().filter((item) => item.id !== id)
  set(KEYS.CYCLES, list)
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
  return record
}

function deleteBbt(id) {
  const list = getBbt().filter((item) => item.id !== id)
  set(KEYS.BBT, list)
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
  return record
}

function deleteOvulationTest(id) {
  const list = getOvulationTests().filter((item) => item.id !== id)
  set(KEYS.OVULATION_TESTS, list)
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
  return record
}

function deleteIntercourse(id) {
  const list = getIntercourse().filter((item) => item.id !== id)
  set(KEYS.INTERCOURSE, list)
}

// ---------- 备孕：清单（叶酸打卡 + 孕前检查） ----------

function getPreconception() {
  return get(KEYS.PRECONCEPTION, null)
}

function savePreconception(data) {
  set(KEYS.PRECONCEPTION, data)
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
  return record
}

function deleteFeeding(id) {
  set(KEYS.FEEDINGS, getFeedings().filter((item) => item.id !== id))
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
  return record
}

function deleteDiaper(id) {
  set(KEYS.DIAPERS, getDiapers().filter((item) => item.id !== id))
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
  return record
}

function deleteSleep(id) {
  set(KEYS.SLEEPS, getSleeps().filter((item) => item.id !== id))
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
  return record
}

function deleteGrowth(id) {
  set(KEYS.GROWTH, getGrowth().filter((item) => item.id !== id))
}

// ---------- 疫苗接种打卡（{ records: { scheduleId: 'YYYY-MM-DD' } }） ----------

function getVaccines() {
  return get(KEYS.VACCINES, { records: {} })
}

function saveVaccines(data) {
  set(KEYS.VACCINES, data)
}

// ---------- 里程碑打卡（{ records: { milestoneId: 'YYYY-MM-DD' } }） ----------

function getMilestones() {
  return get(KEYS.MILESTONES, { records: {} })
}

function saveMilestones(data) {
  set(KEYS.MILESTONES, data)
}

function clearAllData() {
  Object.values(KEYS).forEach((key) => wx.removeStorageSync(key))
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
  clearAllData
}
