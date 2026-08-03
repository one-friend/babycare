const storage = require('../../utils/storage')
const { calcMaternityLeave, buildLeavePlans } = require('../../utils/formulas')
const { diffDays, formatDate, addDays, parseDate } = require('../../utils/date')

Page({
  data: {
    dueDate: '',
    baseDays: 158,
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
    const dueDate = saved?.dueDate || profile?.dueDate || formatDate(addDays(new Date(), 55))

    this.setData({
      dueDate,
      baseDays: saved?.baseDays || 158,
      paternityDays: saved?.paternityDays ?? 15,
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
