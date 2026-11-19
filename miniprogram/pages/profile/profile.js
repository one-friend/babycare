const storage = require('../../utils/storage')
const sync = require('../../utils/sync')
const family = require('../../utils/family')

function pad(n) {
  return n < 10 ? `0${n}` : String(n)
}

function formatSyncTime(ts) {
  if (!ts) return '尚未同步'
  const d = new Date(ts)
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 只展示真实的同步状态，不写「已开启 / 已同步」这类兜不住的假文案
function buildCloudView(status) {
  const s = status || {}
  if (!s.enabled) {
    return {
      ok: false,
      stateText: '未启用',
      detail: '当前为纯本地模式，数据仅保存在本机',
      actionText: '查看'
    }
  }
  if (!s.available) {
    return {
      ok: false,
      stateText: '未连接',
      detail: s.lastError || '云环境未就绪，请检查环境 ID 与基础库版本',
      actionText: '重试'
    }
  }
  if (s.lastError) {
    return {
      ok: false,
      stateText: '待处理',
      detail: s.lastError,
      actionText: '重试'
    }
  }
  if (!s.pullSettled) {
    return {
      ok: false,
      stateText: '同步中',
      detail: `正在与 ${s.envName || s.env} 建立首次同步`,
      actionText: '稍候'
    }
  }
  return {
    ok: true,
    stateText: s.pending ? `待同步 ${s.pending} 条` : '已同步',
    detail: `${s.envName || s.env} · 上次同步 ${formatSyncTime(s.lastSyncAt)}`,
    actionText: '重试'
  }
}

Page({
  data: {
    profile: null,
    settings: {},
    cloud: buildCloudView(null),
    cloudChecking: false,
    familyEnabled: false,
    familyActive: false,
    familyReadOnly: false,
    intervalOptions: ['2 小时', '2.5 小时', '3 小时', '3.5 小时', '4 小时'],
    intervalValues: [2, 2.5, 3, 3.5, 4]
  },

  onShow() {
    // 动态孕周 / 月龄由首页唯一呈现，我的页只做档案与偏好设置
    const profile = storage.getProfile()
    const baby = (profile && profile.baby) || {}
    this.setData({
      profile,
      settings: storage.getSettings(),
      cloud: buildCloudView(sync.getStatus()),
      familyEnabled: family.isEnabled(),
      familyActive: family.isActive(),
      familyReadOnly: family.isActive() && !family.isOwner(),
      genderText: baby.gender === 'male' ? '男宝' : baby.gender === 'female' ? '女宝' : '—'
    })
  },

  goEdit() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  },

  goFamily() {
    wx.navigateTo({ url: '/pages/family/index' })
  },

  onIntervalChange(e) {
    const idx = Number(e.detail.value)
    const settings = {
      ...this.data.settings,
      feedingIntervalHours: this.data.intervalValues[idx]
    }
    storage.saveSettings(settings)
    this.setData({ settings })
    wx.showToast({ title: '已更新喂奶间隔', icon: 'none' })
  },

  // 手动检测环境并重跑一次云端往返；集合未建时直接给出缺少的集合名
  onCloudTap() {
    if (this.data.cloudChecking) return
    const status = sync.getStatus()
    if (!status.enabled) {
      wx.showToast({ title: '云同步未启用', icon: 'none' })
      return
    }
    this.setData({ cloudChecking: true })
    let diag = null
    sync
      .diagnose()
      .then((res) => {
        diag = res
        if (!res.ok) {
          sync.setLastError(new Error(res.error))
          return false
        }
        return storage.syncFromCloud()
      })
      .then((ok) => {
        this.setData({
          cloud: buildCloudView(sync.getStatus()),
          cloudChecking: false
        })
        wx.showToast({
          title: ok ? '云同步完成' : diag && !diag.ok ? '请先在控制台创建集合' : '同步未完成，查看详情',
          icon: 'none'
        })
      })
      .catch((e) => {
        sync.setLastError(e)
        this.setData({
          cloud: buildCloudView(sync.getStatus()),
          cloudChecking: false
        })
        wx.showToast({ title: '检测失败，查看详情', icon: 'none' })
      })
  },

  clearData() {
    const shared = family.isActive()
    wx.showModal({
      title: shared ? '清除本机数据' : '清除所有数据',
      content: shared
        ? '只清空这台设备上的记录，云端家庭共享数据仍为家人保留，并退出本机空间。确定吗？'
        : '此操作不可恢复，确定继续吗？',
      confirmColor: '#C45B53',
      success: (res) => {
        if (res.confirm) {
          storage.clearAllData()
          getApp().refreshProfile()
          wx.showToast({ title: shared ? '已清除本机数据' : '已清除' })
          this.onShow()
        }
      }
    })
  }
})
