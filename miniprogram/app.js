const storage = require('./utils/storage')

App({
  globalData: {
    profile: null
  },

  onLaunch() {
    // 本地存储数据损坏时 getProfile 可能抛异常，此处降级为空档案避免启动崩溃
    try {
      this.globalData.profile = storage.getProfile()
    } catch (err) {
      console.error('读取孕期档案失败', err)
      this.globalData.profile = null
    }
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
