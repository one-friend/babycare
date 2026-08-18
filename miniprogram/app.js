const storage = require('./utils/storage')
const sync = require('./utils/sync')

App({
  globalData: {
    profile: null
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

    // 后台与云端同步:先推送本地待同步修改,再拉取云端数据合并
    storage.syncFromCloud().then((ok) => {
      if (ok) this.refreshProfile()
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
