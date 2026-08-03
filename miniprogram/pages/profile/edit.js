const storage = require('../../utils/storage')
const { getDefaultProfile } = require('../../utils/pregnancy')
const { PROVINCES } = require('../../utils/constants')

Page({
  data: {
    profile: {},
    provinces: PROVINCES.map((p) => p.name)
  },

  onLoad() {
    const profile = storage.getProfile() || getDefaultProfile()
    const provinceIndex = PROVINCES.findIndex((p) => p.name === profile.province)
    this.setData({ profile, provinceIndex: provinceIndex >= 0 ? provinceIndex : 0 })
  },

  onDueDateChange(e) {
    this.setData({ 'profile.dueDate': e.detail.value })
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`profile.${field}`]: e.detail.value })
  },

  onProvinceChange(e) {
    const idx = Number(e.detail.value)
    this.setData({
      'profile.province': this.data.provinces[idx],
      provinceIndex: idx
    })
  },

  save() {
    const { profile } = this.data
    if (!profile.dueDate) {
      wx.showToast({ title: '请填写预产期', icon: 'none' })
      return
    }
    const height = Number(profile.height)
    const preWeight = Number(profile.preWeight)
    if (!height || height < 100 || height > 250) {
      wx.showToast({ title: '身高请填写 100~250 cm', icon: 'none' })
      return
    }
    if (!preWeight || preWeight < 30 || preWeight > 200) {
      wx.showToast({ title: '体重请填写 30~200 kg', icon: 'none' })
      return
    }
    storage.saveProfile({
      ...profile,
      height,
      preWeight
    })
    getApp().refreshProfile()
    wx.showToast({ title: '保存成功' })
    setTimeout(() => wx.navigateBack(), 500)
  }
})
