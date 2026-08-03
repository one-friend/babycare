const storage = require('../../utils/storage')
const { getGestationalInfo } = require('../../utils/pregnancy')
const { parseDate } = require('../../utils/date')

Page({
  data: {
    profile: null,
    gestational: {},
    settings: {}
  },

  onShow() {
    const profile = storage.getProfile()
    const settings = storage.getSettings()
    let gestational = {}
    if (profile && profile.dueDate) {
      gestational = getGestationalInfo(parseDate(profile.dueDate))
    }
    this.setData({ profile, settings, gestational })
  },

  goEdit() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  },

  toggleReminder(e) {
    const settings = { ...this.data.settings, kickReminderEnabled: e.detail.value }
    storage.saveSettings(settings)
    this.setData({ settings })
    if (e.detail.value) {
      wx.showToast({ title: '请在设置中开启订阅消息', icon: 'none' })
    }
  },

  clearData() {
    wx.showModal({
      title: '清除所有数据',
      content: '此操作不可恢复，确定继续吗？',
      confirmColor: '#EF5350',
      success: (res) => {
        if (res.confirm) {
          storage.clearAllData()
          getApp().refreshProfile()
          wx.showToast({ title: '已清除' })
          this.onShow()
        }
      }
    })
  }
})
