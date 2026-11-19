// 记录页「上次用法」偏好：复用 bc_settings，不新增 storage key / 云集合
// 只记可复用的选择，不记时间（时间必须取当前，避免把这一笔记到几小时前）
const storage = require('./storage')

const DEFAULTS = {
  feeding: { tab: 'breast', milkType: 'formula', amountMl: '' },
  diaper: { type: 'wet', texture: 'normal' }
}

function normalize(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  return {
    feeding: Object.assign({}, DEFAULTS.feeding, value.feeding || {}),
    diaper: Object.assign({}, DEFAULTS.diaper, value.diaper || {})
  }
}

function getLastUsed() {
  return normalize((storage.getSettings() || {}).lastUsed)
}

function updateLastUsed(patch) {
  const settings = storage.getSettings() || {}
  const current = normalize(settings.lastUsed)
  const next = {
    feeding: Object.assign({}, current.feeding, patch.feeding || {}),
    diaper: Object.assign({}, current.diaper, patch.diaper || {})
  }
  // 合并写回，保留 feedingIntervalHours 等既有设置
  storage.saveSettings(Object.assign({}, settings, { lastUsed: next }))
  return next
}

// 首页一键喂奶的模板：只有真实保存过合法奶量才可用，绝不凭空编一个默认值
function getFeedTemplate() {
  const feeding = getLastUsed().feeding
  const amountMl = Number(feeding.amountMl)
  if (!amountMl || amountMl < 5 || amountMl > 400) return null
  return { amountMl, milkType: feeding.milkType || 'formula' }
}

module.exports = { DEFAULTS, getLastUsed, updateLastUsed, getFeedTemplate }
