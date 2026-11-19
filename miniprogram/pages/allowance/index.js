const storage = require('../../utils/storage')
const { calcAllowance, calcMaternityLeave } = require('../../utils/formulas')

// 月薪/社保基数合理上限（元），超出大概率是录入错误（各地社保缴费基数上限一般不超过 5 万）
const SALARY_MAX = 500000
const LEAVE_DAYS_MIN = 1
const LEAVE_DAYS_MAX = 365

Page({
  data: {
    monthlySalary: '',
    leaveDays: 128,
    mode: 'company',
    modeIndex: 0,
    divisor: 30,
    modes: ['按单位平均工资', '按本人社保基数'],
    result: null,
    formulaText: ''
  },

  onLoad() {
    const saved = storage.getMaternityLeaveConfig()
    if (saved && saved.dueDate) {
      const leave = calcMaternityLeave({
        dueDate: saved.dueDate,
        baseDays: saved.baseDays || 158,
        paternityDays: saved.paternityDays || 15,
        deliveryType: saved.deliveryType || 'natural',
        difficult: saved.difficult || false,
        multipleCount: saved.multipleCount || 1
      })
      this.setData({ leaveDays: leave.leaveDays })
    }
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  onLeaveDaysInput(e) {
    this.setData({ leaveDays: Number(e.detail.value) || 0 })
  },

  onModeChange(e) {
    const modeIndex = Number(e.detail.value)
    const mode = modeIndex === 0 ? 'company' : 'personal'
    this.setData({
      modeIndex,
      mode,
      divisor: mode === 'personal' ? 21.75 : 30,
      result: null,
      formulaText: ''
    })
  },

  validateInputs() {
    const { monthlySalary, leaveDays } = this.data
    if (monthlySalary === '' || monthlySalary === null || monthlySalary === undefined) {
      return '请填写月平均工资或社保基数'
    }
    const salary = Number(monthlySalary)
    if (!Number.isFinite(salary) || salary <= 0) return '工资金额需为大于 0 的数字'
    if (salary > SALARY_MAX) return `金额超出合理范围（≤ ${SALARY_MAX} 元），请核对是否多输了位数`
    const days = Number(leaveDays)
    if (!Number.isFinite(days) || !Number.isInteger(days) || days < LEAVE_DAYS_MIN || days > LEAVE_DAYS_MAX) {
      return `产假天数应为 ${LEAVE_DAYS_MIN}–${LEAVE_DAYS_MAX} 之间的整数`
    }
    return null
  },

  calculate() {
    const { monthlySalary, leaveDays, mode, divisor } = this.data
    const error = this.validateInputs()
    if (error) {
      wx.showToast({ title: error, icon: 'none' })
      return
    }
    const result = calcAllowance({ monthlySalary, leaveDays, mode, divisor })
    if (!result) {
      wx.showToast({ title: '请填写工资和产假天数', icon: 'none' })
      return
    }
    this.setData({ result, formulaText: result.formulaText })
  }
})
