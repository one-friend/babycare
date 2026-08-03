const KEYS = {
  PROFILE: 'bc_profile',
  KICKS: 'bc_kicks',
  CONTRACTIONS: 'bc_contractions',
  MATERNAL_WEIGHTS: 'bc_maternal_weights',
  FETAL_WEIGHTS: 'bc_fetal_weights',
  HOSPITAL_BAG: 'bc_hospital_bag',
  SETTINGS: 'bc_settings',
  MATERNITY_LEAVE: 'bc_maternity_leave'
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
  return get(KEYS.PROFILE, null)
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
    kickReminderEnabled: false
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
  clearAllData
}
