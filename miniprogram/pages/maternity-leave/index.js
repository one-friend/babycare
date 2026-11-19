const storage = require('../../utils/storage')
const { calcMaternityLeave, buildLeavePlans } = require('../../utils/formulas')
const { diffDays, formatDate, addDays, parseDate } = require('../../utils/date')
const { PROVINCES } = require('../../utils/constants')

Page({
  data: {
    dueDate: '',
    baseDays: 158,
    provinceName: '',
    policyHint: '',
    paternityDays: 15,
    deliveryType: 'natural',
    difficult: false,
    multipleCount: 1,
    result: null,
    bestPlan: null,
    bestReturnDate: '',
    daysLeft: 0,
    plans: [],
    bestGain: 0,
    hasEstimated: false
  },

  onLoad() {
    const profile = storage.getProfile()
    const saved = storage.getMaternityLeaveConfig()
    // 没有档案预产期时留空由用户选择，不再拿「今天 +55 天」伪造一个日期
    const dueDate = saved?.dueDate || profile?.dueDate || ''

    // 省份政策自动带入：国家基础 98 天 + 地方奖励假
    const provinceName = profile?.province || ''
    const policy = PROVINCES.find((p) => p.name === provinceName)
    const policyBaseDays = policy ? 98 + policy.extraDays : null
    const policyHint = policy
      ? `${policy.name}：国家基础 98 天 + 地方奖励假 ${policy.extraDays} 天 = ${policyBaseDays} 天，陪产假 ${policy.paternityDays} 天（可手动修改）`
      : '档案中未设置省份，已按常见 158 天预填，请按所在地政策核对'

    this.setData({
      dueDate,
      provinceName,
      policyHint,
      baseDays: saved?.baseDays || policyBaseDays || 158,
      paternityDays: saved?.paternityDays ?? (policy ? policy.paternityDays : 15),
      deliveryType: saved?.deliveryType || 'natural',
      difficult: saved?.difficult || false,
      multipleCount: saved?.multipleCount || 1
    })
    this.calculate()
  },

  onDueDateChange(e) {
    this.setData({ dueDate: e.detail.value })
    this.calculate()
  },

  onNumberInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: Number(e.detail.value) || 0 })
  },

  onNumberBlur() {
    if (!this.data.baseDays) this.setData({ baseDays: 98 })
    this.calculate()
  },

  setDeliveryType(e) {
    this.setData({ deliveryType: e.currentTarget.dataset.type })
    this.calculate()
  },

  toggleDifficult(e) {
    this.setData({ difficult: e.detail.value })
    this.calculate()
  },

  onMultipleChange(e) {
    this.setData({ multipleCount: Number(e.detail.value) + 1 })
    this.calculate()
  },

  calculate() {
    const { dueDate, baseDays, paternityDays, deliveryType, difficult, multipleCount } = this.data
    if (!dueDate || !baseDays) return

    const result = calcMaternityLeave({
      dueDate,
      baseDays,
      paternityDays,
      deliveryType,
      difficult,
      multipleCount
    })

    const plans = buildLeavePlans({ dueDate, leaveDays: result.leaveDays, range: 5 })
    const bestPlan = plans.find((p) => p.isBest)
    const minWork = Math.min.apply(null, plans.map((p) => p.totalWork))

    const bestReturnDate = formatDate(addDays(parseDate(bestPlan.endDate), 1))
    const daysLeft = Math.max(0, diffDays(new Date(), parseDate(bestPlan.endDate)))

    storage.saveMaternityLeaveConfig({
      dueDate,
      baseDays,
      paternityDays,
      deliveryType,
      difficult,
      multipleCount
    })

    this.setData({
      result,
      plans,
      bestPlan,
      bestReturnDate,
      daysLeft,
      bestGain: bestPlan.totalWork - minWork,
      hasEstimated: plans.some((p) => p.estimated)
    })
  }
})
