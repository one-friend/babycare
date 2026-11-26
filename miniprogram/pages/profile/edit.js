const storage = require('../../utils/storage')
const { getDefaultProfile, STAGES } = require('../../utils/pregnancy')
const { formatDate, parseDate, addDays } = require('../../utils/date')
const { PROVINCES } = require('../../utils/constants')
const { isStageEnabled, isToolEnabled } = require('../../utils/features')

Page({
  data: {
    profile: {},
    stageOptions: [
      { key: 'pregnant', label: STAGES.pregnant, icon: '🤰' },
      { key: 'postpartum', label: STAGES.postpartum, icon: '👶' }
    ],
    genderOptions: [
      { key: 'boy', label: '男宝' },
      { key: 'girl', label: '女宝' },
      { key: 'secret', label: '保密' }
    ],
    provinces: PROVINCES.map((p) => p.name),
    today: '',
    saving: false,
    // 产假计算入口隐藏时，省份字段不再指向一个不存在的工具
    showLeaveHint: isToolEnabled('maternity-leave')
  },

  onLoad() {
    const raw = storage.getProfile() || getDefaultProfile()
    const profile = Object.assign({}, raw)
    // 备孕入口暂不开放：历史备孕档案自动引导用户补全孕期档案
    if (!isStageEnabled(profile.stage)) {
      profile.stage = 'pregnant'
      if (!profile.height) profile.height = 165
      if (!profile.preWeight) profile.preWeight = 55
      if (!profile.province) profile.province = '北京'
    }
    const provinceIndex = PROVINCES.findIndex((p) => p.name === profile.province)
    this.setData({
      profile,
      provinceIndex: provinceIndex >= 0 ? provinceIndex : 0,
      today: formatDate(new Date())
    })
  },

  // 切换阶段：备孕 → 孕期时按末次月经预填预产期
  onStageChange(e) {
    const stage = e.currentTarget.dataset.stage
    if (!isStageEnabled(stage)) return
    const profile = Object.assign({}, this.data.profile, { stage })
    if (stage === 'pregnant') {
      if (!profile.dueDate && profile.lastPeriodDate) {
        profile.dueDate = formatDate(addDays(parseDate(profile.lastPeriodDate), 280))
      }
      if (!profile.height) profile.height = 165
      if (!profile.preWeight) profile.preWeight = 55
      if (!profile.province) profile.province = '北京'
    }
    if (stage === 'postpartum' && !profile.baby) {
      profile.baby = { birthDate: '', gender: 'secret', birthWeight: '', birthHeight: '' }
    }
    this.setData({ profile })
  },

  onGenderChange(e) {
    this.setData({ 'profile.baby.gender': e.currentTarget.dataset.key })
  },

  onBabyDateChange(e) {
    this.setData({ 'profile.baby.birthDate': e.detail.value })
  },

  onBabyInput(e) {
    this.setData({ [`profile.baby.${e.currentTarget.dataset.field}`]: e.detail.value })
  },

  onDueDateChange(e) {
    this.setData({ 'profile.dueDate': e.detail.value })
  },

  onDateChange(e) {
    this.setData({ [`profile.${e.currentTarget.dataset.field}`]: e.detail.value })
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
    if (profile.stage === 'pregnant') {
      if (!this.validatePregnant(profile)) return
    } else if (!this.validatePostpartum(profile)) {
      return
    }

    if (this.data.saving) return
    this.setData({ saving: true })
    wx.showLoading({ title: '正在保存', mask: true })

    // 等云端给出真实结果再回复：以前「保存成功」只代表写进本机，
    // 写入被权限拒绝 / 集合不存在时用户毫无察觉，清缓存才发现云端是空的。
    Promise.resolve()
      .then(() => storage.saveProfile(profile))
      .then((res) => {
        wx.hideLoading()
        this.setData({ saving: false })
        getApp().refreshProfile()
        if (res && res.ok) {
          wx.showToast({ title: '已保存并同步' })
          setTimeout(() => wx.navigateBack(), 500)
          return
        }
        const reason = (res && res.error) || '云端未确认，原因未知'
        wx.showModal({
          title: '档案只保存在本机',
          content: `${reason}\n\n云端还没有这份档案，清缓存后仍会要求重新设置。点「查看详情」看是集合、权限还是环境问题。`,
          confirmText: '查看详情',
          cancelText: '先返回',
          success: (m) => {
            if (m.confirm) {
              getApp().globalData.autoCloudInspect = true
              wx.switchTab({ url: '/pages/profile/profile' })
            } else {
              wx.navigateBack()
            }
          }
        })
      })
      .catch((e) => {
        wx.hideLoading()
        this.setData({ saving: false })
        getApp().refreshProfile()
        console.error('[profile/edit] 保存档案异常', e)
        wx.showToast({ title: '已存到本机，云端校验失败', icon: 'none' })
        setTimeout(() => wx.navigateBack(), 900)
      })
  },

  validatePregnant(profile) {
    if (!profile.dueDate) {
      wx.showToast({ title: '请填写预产期', icon: 'none' })
      return false
    }
    const height = Number(profile.height)
    const preWeight = Number(profile.preWeight)
    if (!height || height < 100 || height > 250) {
      wx.showToast({ title: '身高请填写 100~250 cm', icon: 'none' })
      return false
    }
    if (!preWeight || preWeight < 30 || preWeight > 200) {
      wx.showToast({ title: '体重请填写 30~200 kg', icon: 'none' })
      return false
    }
    profile.height = height
    profile.preWeight = preWeight
    return true
  },

  validatePreconception(profile) {
    if (!profile.lastPeriodDate) {
      wx.showToast({ title: '请选择末次月经开始日', icon: 'none' })
      return false
    }
    const cycleLength = Number(profile.cycleLength)
    const periodLength = Number(profile.periodLength)
    if (!cycleLength || cycleLength < 20 || cycleLength > 45) {
      wx.showToast({ title: '周期长度请填写 20~45 天', icon: 'none' })
      return false
    }
    if (!periodLength || periodLength < 2 || periodLength > 10) {
      wx.showToast({ title: '经期长度请填写 2~10 天', icon: 'none' })
      return false
    }
    profile.cycleLength = cycleLength
    profile.periodLength = periodLength
    return true
  },

  validatePostpartum(profile) {
    const baby = profile.baby || {}
    if (!baby.birthDate) {
      wx.showToast({ title: '请选择宝宝出生日期', icon: 'none' })
      return false
    }
    const weight = baby.birthWeight === '' || baby.birthWeight == null ? null : Number(baby.birthWeight)
    const height = baby.birthHeight === '' || baby.birthHeight == null ? null : Number(baby.birthHeight)
    if (weight !== null && (isNaN(weight) || weight < 1 || weight > 8)) {
      wx.showToast({ title: '出生体重请填写 1~8 kg', icon: 'none' })
      return false
    }
    if (height !== null && (isNaN(height) || height < 30 || height > 70)) {
      wx.showToast({ title: '出生身高请填写 30~70 cm', icon: 'none' })
      return false
    }
    profile.baby = Object.assign({}, baby, { birthWeight: weight, birthHeight: height })
    return true
  }
})
