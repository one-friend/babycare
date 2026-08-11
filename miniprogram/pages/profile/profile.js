const storage = require('../../utils/storage')
const { getGestationalInfo } = require('../../utils/pregnancy')
const { getBabyAge } = require('../../utils/baby')
const { parseDate } = require('../../utils/date')

Page({
  data: {
    profile: null,
    gestational: {},
    babyAge: {},
    settings: {},
    intervalOptions: ['2 小时', '2.5 小时', '3 小时', '3.5 小时', '4 小时'],
    intervalValues: [2, 2.5, 3, 3.5, 4]
  },

  onShow() {
    const profile = storage.getProfile()
    const settings = storage.getSettings()
    let gestational = {}
    let babyAge = {}
    if (profile && profile.stage === 'pregnant' && profile.dueDate) {
      gestational = getGestationalInfo(parseDate(profile.dueDate))
    }
    if (profile && profile.stage === 'postpartum' && profile.baby && profile.baby.birthDate) {
      babyAge = getBabyAge(profile.baby.birthDate) || {}
    }
    this.setData({ profile, settings, gestational, babyAge })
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
