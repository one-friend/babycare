const storage = require('./utils/storage')
const sync = require('./utils/sync')

App({
  globalData: {
    profile: null,
    cloudStatus: null
  },

  onLaunch() {
    sync.init()

    // 本地存储数据损坏时 getProfile 可能抛异常,此处降级为空档案避免启动崩溃
    try {
      this.globalData.profile = storage.getProfile()
    } catch (err) {
      console.error('读取孕期档案失败', err)
      this.globalData.profile = null
    }

    // 后台与云端同步：首次启用的全量首传、补推队列与回流合并都在 storage.syncFromCloud() 内编排
    storage.syncFromCloud().then((ok) => {
      this.globalData.cloudStatus = sync.getStatus()
      if (ok) {
        this.refreshProfile()
      } else if (sync.isConfigured()) {
        console.warn('[app] 云同步未完成：', this.globalData.cloudStatus.lastError || '云环境未就绪')
      }
    })

    // 网络恢复时重试待同步队列
    wx.onNetworkStatusChange((res) => {
      if (res.isConnected) sync.flush()
    })
  },

  onShow() {
    // 每次回到前台都尝试清空待同步队列
    sync.flush()
  },

  refreshProfile() {
    try {
      this.globalData.profile = storage.getProfile()
    } catch (err) {
      console.error('读取孕期档案失败', err)
      this.globalData.profile = null
    }
    return this.globalData.profile
  }
})
