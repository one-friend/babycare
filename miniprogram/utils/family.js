// 宝宝共享空间 · 客户端
//
// 边界（2026-11-19 定）：
//   - 共享单元是「宝宝档案」，一个微信号最多一个空间，不做空间切换 UI
//   - 只有产后可创建空间；加入者不限自身阶段（家人可能正处于孕期），孕期数据（胎动 / 宫缩 / 体重 / 待产包等）永远私有
//   - 成员都能记；空间管理（邀请 / 移除 / 改宝宝档案 / 换疫苗方案）归 owner
//   - 共享域另起集合，只走云函数校验；私有域 13 个集合与现有同步链路完全不动
//
// 本模块不 require sync.js（sync 会 require 本模块，避免循环依赖）。
// 空间状态写在 bc_cloud_meta 里，与 sync 的元信息合并式写入，互不覆盖。

const cloudConfig = require('./cloud-config')
const { FEATURES } = require('./features')

const META_KEY = 'bc_cloud_meta'
const CLOUD_FUNCTION = 'family'
const MAX_MEMBERS = 8
const INVITE_TTL = 24 * 60 * 60 * 1000

// 共享域的 key -> 云端集合。客户端与云函数各持一份，字段必须一致。
// growth 在共享域按 id 唯一（两人同日各记一次都必须保留），私有域仍按 date。
const SHARED_KEY_META = {
  bc_feedings: { coll: 'family_feedings', unique: 'id' },
  bc_diapers: { coll: 'family_diapers', unique: 'id' },
  bc_sleeps: { coll: 'family_sleeps', unique: 'id' },
  bc_growth: { coll: 'family_growth', unique: 'id' },
  bc_family_baby: { coll: 'family_data', unique: 'type', type: 'baby' },
  bc_family_settings: { coll: 'family_data', unique: 'type', type: 'family_settings' },
  bc_vaccines: { coll: 'family_data', unique: 'type', type: 'vaccines' },
  bc_milestones: { coll: 'family_data', unique: 'type', type: 'milestones' }
}

const SHARED_LIST_KEYS = ['bc_feedings', 'bc_diapers', 'bc_sleeps', 'bc_growth']
const SHARED_SINGLETON_KEYS = ['bc_family_baby', 'bc_family_settings', 'bc_vaccines', 'bc_milestones']
// 本地共享宝宝档案的 key，从 SHARED_KEY_META 反查，避免两处硬编码不一致
const FAMILY_BABY_KEY = SHARED_SINGLETON_KEYS
  .filter((key) => SHARED_KEY_META[key].type === 'baby')[0]
// 共享域单例里只有 owner 能改的：改宝宝出生日期会重算针次，换疫苗方案会重建整份清单。
// 提醒间隔 family_settings 不在此列——成员都能调，误改影响很小。
const OWNER_ONLY_TYPES = ['baby', 'vaccines']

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
    console.error('[family] 元信息持久化失败', e)
  }
  return next
}

function isEnabled() {
  return FEATURES.familySharing === true && cloudConfig.enabled && !!wx.cloud
}

function getFamilyId() {
  return readMeta().familyId || ''
}

function getMyOpenid() {
  return readMeta().myOpenid || ''
}

function getMyName() {
  return readMeta().myNickname || '我'
}

function isOwner() {
  return readMeta().familyOwner === true
}

function isActive() {
  return isEnabled() && !!getFamilyId()
}

function isSharedKey(key) {
  return Object.prototype.hasOwnProperty.call(SHARED_KEY_META, key)
}

// 空间激活时，共享 key 的操作走云函数；未激活时全部回落到原有私有链路。
// 这样「没建空间」的用户行为与改造前完全一致，是天然的灰度开关。
function isSharedOp(key) {
  return isActive() && isSharedKey(key)
}

function sharedMeta(key) {
  return SHARED_KEY_META[key] || null
}

function call(action, payload) {
  if (!isEnabled()) return Promise.reject(new Error('共享功能未启用或云环境未就绪'))
  return wx.cloud
    .callFunction({
      name: CLOUD_FUNCTION,
      // 外层 action 必须最后合并：op 自带 action(upsert/remove)，不能被主指令覆盖
      data: Object.assign({}, payload || {}, { action })
    })
    .then((res) => {
      const result = res && res.result
      if (!result) throw new Error('云函数无返回')
      if (!result.ok) throw new Error(result.error || '云函数执行失败')
      return result.data
    })
}

// 启动时用云端成员表恢复空间（换设备 / 重装后本地 familyId 会丢）。
// 返回是否处于空间内，失败不阻塞启动。
function restore() {
  if (!isEnabled()) return Promise.resolve(false)
  return call('info', {})
    .then((info) => {
      if (info && info.familyId) {
        const mine = (info.members || []).find((m) => m.openid === info.myOpenid)
        writeMeta({
          familyId: info.familyId,
          myOpenid: info.myOpenid || '',
          myNickname: (mine && mine.nickname) || '我',
          familyOwner: !!info.isOwner
        })
        return true
      }
      writeMeta({ familyId: '', familyOwner: false, myNickname: '' })
      return false
    })
    .catch((e) => {
      // 云函数未部署时不改变本地状态，避免误判为「已退出空间」而清掉本地数据
      console.warn('[family] 恢复空间失败，保持本地状态', e && e.message)
      return !!getFamilyId()
    })
}

function getInfo() {
  return call('info', {})
}

// profile 由页面从 storage.getProfile() 传入：本模块不 require storage（storage 已
// require 本模块，避免循环依赖）。本地档案是阶段的唯一权威口径，云端私有档案可能
// 还没同步上来，只靠云端判 stage 会误拒产后用户。
function createSpace(nickname, profile) {
  const p = profile || {}
  const baby = p.baby || {}
  return call('create', {
    nickname: nickname || '',
    stage: p.stage || '',
    // 只传空间主档需要的两个字段，不把整份档案（含预产期 / 省份）带进共享域
    baby: { name: baby.name || '', birthDate: baby.birthDate || '' }
  }).then((data) => {
    writeMeta({
      familyId: data.familyId,
      myOpenid: data.myOpenid || '',
      myNickname: nickname || '我',
      familyOwner: true
    })
    return data
  })
}

function invite() {
  return call('invite', { familyId: getFamilyId(), ttl: INVITE_TTL })
}

// 作废旧码：分享到群后担心扩散，或家人都已加入时主动关门。
// 再点「生成邀请码」会生成新码并覆盖旧码，效果等同于「换一个码」。
function revokeInvite() {
  return call('revokeInvite', { familyId: getFamilyId() })
}

function joinSpace(code, nickname) {
  return call('join', {
    code: String(code || '').trim().toUpperCase(),
    nickname: nickname || ''
  }).then((data) => {
    writeMeta({
      familyId: data.familyId,
      myOpenid: data.myOpenid || '',
      myNickname: nickname || '家人',
      familyOwner: false
    })
    return data
  })
}

function removeMember(openid) {
  return call('removeMember', { familyId: getFamilyId(), openid })
}

function leaveSpace() {
  return call('leave', { familyId: getFamilyId() })
}

function dissolveSpace() {
  return call('dissolve', { familyId: getFamilyId() })
}

// 退出 / 解散后只清本地共享域数据与空间标记，云端家庭数据由云函数处理。
// 私有域数据（孕期记录、个人偏好、档案里的预产期）一个都不动。
function clearLocalShared(storageKeys) {
  const keys = storageKeys || []
  keys.forEach((key) => {
    try {
      wx.removeStorageSync(key)
    } catch (e) {
      console.warn('[family] 清理本地共享数据失败', key, e)
    }
  })
  writeMeta({ familyId: '', familyOwner: false, myOpenid: '', myNickname: '', familyMigratedFor: '' })
}

function forgetSpace() {
  clearLocalShared([])
}

// 云函数读共享域快照，返回与 sync.fetchAll() 一致的结构，供 storage.mergeAll 直接消费。
function fetchShared() {
  if (!isActive()) return Promise.resolve({ lists: {}, singles: {}, singlesUpdatedAt: {} })
  return call('read', { familyId: getFamilyId() })
}

// 启动屏只等「决定页面结构」的档案。共享空间成员没有私有 profile，
// 空间里的宝宝档案同样能定下产后首页：本机已有就直接读，没有才走一次
// info（恢复空间归属）+ read（读共享域），复用现有 action，不改云函数。
function fetchBabyFast() {
  if (!isEnabled()) return Promise.resolve(null)
  if (isActive()) {
    try {
      const local = wx.getStorageSync(FAMILY_BABY_KEY)
      if (local && typeof local === 'object' && Object.keys(local).length) {
        return Promise.resolve({ data: local, updatedAt: 0 })
      }
    } catch (e) {
      // 读本地失败继续走云端恢复
    }
  }
  return restore()
    .then((active) => (active ? call('read', { familyId: getFamilyId() }) : null))
    .then((shared) => {
      const baby = shared && shared.singles && shared.singles.baby
      if (!baby || !Object.keys(baby).length) return null
      return { data: baby, updatedAt: (shared.singlesUpdatedAt || {}).baby || 0 }
    })
    .catch(() => null)
}

function writeOp(op) {
  return call('write', {
    familyId: getFamilyId(),
    key: op.key,
    opAction: op.action,
    uniqueValue: op.uniqueValue,
    record: op.record,
    updatedAt: op.updatedAt
  })
}

function migrate() {
  return call('migrate', { familyId: getFamilyId() })
}

function diagnose() {
  if (!isActive()) return Promise.resolve({ ok: true, missing: [] })
  return call('diagnose', { familyId: getFamilyId() })
}

function getStatus() {
  return {
    enabled: isEnabled(),
    active: isActive(),
    familyId: getFamilyId(),
    myOpenid: getMyOpenid(),
    isOwner: isOwner()
  }
}

module.exports = {
  CLOUD_FUNCTION,
  MAX_MEMBERS,
  INVITE_TTL,
  SHARED_KEY_META,
  SHARED_LIST_KEYS,
  SHARED_SINGLETON_KEYS,
  OWNER_ONLY_TYPES,
  isEnabled,
  isActive,
  isSharedKey,
  isSharedOp,
  sharedMeta,
  getFamilyId,
  getMyOpenid,
  getMyName,
  isOwner,
  readMeta,
  writeMeta,
  call,
  restore,
  getInfo,
  createSpace,
  invite,
  revokeInvite,
  joinSpace,
  removeMember,
  leaveSpace,
  dissolveSpace,
  clearLocalShared,
  forgetSpace,
  fetchShared,
  fetchBabyFast,
  writeOp,
  migrate,
  diagnose,
  getStatus
}
