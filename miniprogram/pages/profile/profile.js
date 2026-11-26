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

// 把四段链路摊开：本机存储 / 待推队列 / 云端文档 / 真实写入权限。
// 只显示「已同步 / 待同步」无法回答「清缓存后档案到底去哪了」。
function buildInspectView(r) {
  const localText = r.local.hasProfile
    ? `有 · ${r.local.stage || '未写阶段'}` +
      (r.local.dueDate ? ` · 预产期 ${r.local.dueDate}` : '') +
      (r.local.birthDate ? ` · 出生 ${r.local.birthDate}` : '')
    : '无（首页因此显示「设置我的档案」）'
  let cloudText
  if (!r.cloud.reachable) {
    cloudText = '读不到：' + (r.cloud.error || '集合未创建或权限不对')
  } else if (r.cloud.profileFound) {
    cloudText = `有 profile · ${r.cloud.profileStage || '无阶段'} · 更新于 ${formatSyncTime(r.cloud.profileUpdatedAt)}`
  } else {
    cloudText = `可读（${r.cloud.docCount} 条文档），但没有 profile`
  }
  const probeText = r.probe && r.probe.write === 'ok' && r.probe.read === 'ok'
    ? '正常（写入并读回成功）'
    : '异常：' + ((r.probe && r.probe.error) || '未知原因')

  const lines = [
    { label: '本机档案', value: localText },
    { label: '待同步队列', value: r.queue.profilePending
      ? `档案待推 ${r.queue.profilePending} 条 · 共 ${r.queue.pending} 条`
      : `无档案待推 · 共 ${r.queue.pending} 条` },
    { label: '云端档案', value: cloudText },
    { label: '写入权限', value: probeText },
    { label: '云环境', value: `${r.envName || r.env} · 首次上传${r.firstUploaded ? '已完成' : '未完成'}` }
  ]
  if (r.lastError) lines.push({ label: '最近错误', value: r.lastError })
  if (r.missingCollections.length) {
    lines.push({ label: '缺少集合', value: r.missingCollections.join('、') })
  }
  return {
    verdictText: r.verdictText,
    verdictOk: r.verdict === 'READ_OK',
    lines,
    canUpload: r.local.hasProfile,
    canRestore: r.cloud.profileFound
  }
}

Page({
  data: {
    profile: null,
    settings: {},
    cloud: buildCloudView(null),
    cloudChecking: false,
    cloudDetail: null,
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
    // 从档案编辑页的「档案只保存在本机」弹窗点「查看详情」过来时，直接展开自检，
    // 不让用户再找一次入口、再点一次检测
    const app = getApp()
    if (app && app.globalData && app.globalData.autoCloudInspect) {
      app.globalData.autoCloudInspect = false
      this.onCloudTap()
    }
  },

  // 云端回流完成后刷新档案与真实云同步状态，避免停在旧状态
  onCloudUpdate() {
    this.onShow()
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

  // 点一下给出四段链路的真实结论，不再用「已同步 / 待同步」糊过去。
  // 刻意不在这里自动重跑同步：诊断结果会被随后的合并覆盖，反而看不出断点。
  onCloudTap() {
    if (this.data.cloudChecking) return
    const status = sync.getStatus()
    if (!status.enabled) {
      wx.showToast({ title: '云同步未启用', icon: 'none' })
      return
    }
    this.setData({ cloudChecking: true })
    sync
      .inspect()
      .then((r) => {
        this.setData({
          cloud: buildCloudView(sync.getStatus()),
          cloudDetail: buildInspectView(r),
          cloudChecking: false
        })
      })
      .catch((e) => {
        sync.setLastError(e)
        this.setData({
          cloud: buildCloudView(sync.getStatus()),
          cloudDetail: null,
          cloudChecking: false
        })
        wx.showToast({ title: '检测失败，查看详情', icon: 'none' })
      })
  },

  // 云端有档案、本机没有时：强制重拉一次并广播给所有页面重渲染
  onCloudRestore() {
    if (this.data.cloudChecking) return
    this.setData({ cloudChecking: true })
    const app = getApp()
    storage
      .syncFromCloud()
      .then((ok) => {
        app.refreshProfile()
        app.notifyCloudUpdate()
        this.setData({
          cloud: buildCloudView(sync.getStatus()),
          cloudChecking: false
        })
        this.onShow()
        wx.showToast({ title: ok ? '已从云端恢复' : '恢复未完成，看详情', icon: 'none' })
      })
      .catch((e) => {
        sync.setLastError(e)
        this.setData({ cloud: buildCloudView(sync.getStatus()), cloudChecking: false })
        wx.showToast({ title: '恢复失败，看详情', icon: 'none' })
      })
  },

  // 本机有档案、云端没有时：立刻写一次，成功才清掉待推队列里的档案操作
  onCloudUpload() {
    if (this.data.cloudChecking) return
    this.setData({ cloudChecking: true })
    sync
      .uploadLocalProfile()
      .then((ok) => {
        this.setData({
          cloud: buildCloudView(sync.getStatus()),
          cloudChecking: false
        })
        wx.showToast({ title: ok ? '档案已上传' : '上传失败，看详情', icon: 'none' })
        this.onCloudTap()
      })
      .catch((e) => {
        sync.setLastError(e)
        this.setData({ cloud: buildCloudView(sync.getStatus()), cloudChecking: false })
        wx.showToast({ title: '上传失败，看详情', icon: 'none' })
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
