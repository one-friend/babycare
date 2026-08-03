const storage = require('../../utils/storage')
const { estimateFetalWeight, fetalWeightAnalogy } = require('../../utils/formulas')
const { formatDate, parseDate } = require('../../utils/date')
const { getGestationalInfo } = require('../../utils/pregnancy')

// B 超指标合理范围（mm），超出范围大概率是录入错误
const FIELD_RULES = {
  bpd: { label: '双顶径 BPD', min: 20, max: 110, required: true },
  ac: { label: '腹围 AC', min: 50, max: 420, required: true },
  fl: { label: '股骨长 FL', min: 10, max: 90, required: true },
  hc: { label: '头围 HC', min: 60, max: 400, required: false }
}

Page({
  data: {
    bpd: '',
    ac: '',
    fl: '',
    hc: '',
    result: null,
    history: [],
    chartData: [],
    chartLabels: []
  },

  onShow() {
    const history = storage.getFetalWeights()
    this.setData({
      history,
      chartData: history.slice(0, 8).reverse().map((h) => h.grams),
      chartLabels: history.slice(0, 8).reverse().map((h) => `W${h.week}`)
    })
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  validateInputs() {
    const fields = ['bpd', 'ac', 'fl', 'hc']
    for (let i = 0; i < fields.length; i += 1) {
      const key = fields[i]
      const rule = FIELD_RULES[key]
      const raw = this.data[key]
      if (raw === '' || raw === null || raw === undefined) {
        if (rule.required) return `${rule.label} 为必填项`
        continue
      }
      const value = Number(raw)
      if (!Number.isFinite(value) || value <= 0) return `${rule.label} 请输入有效数字`
      if (value < rule.min || value > rule.max) {
        return `${rule.label} 应在 ${rule.min}–${rule.max} mm 之间，请核对 B 超单`
      }
    }
    return null
  },

  calculate() {
    const { bpd, ac, fl, hc } = this.data
    const error = this.validateInputs()
    if (error) {
      wx.showToast({ title: error, icon: 'none' })
      return
    }
    const grams = estimateFetalWeight({ bpd, ac, fl, hc })
    if (!grams) {
      wx.showToast({ title: '请填写 BPD/AC/FL', icon: 'none' })
      return
    }

    const profile = storage.getProfile()
    let week = 0
    if (profile && profile.dueDate) {
      week = getGestationalInfo(parseDate(profile.dueDate)).weeks
    }

    const result = {
      grams,
      jin: (grams / 500).toFixed(1),
      analogy: fetalWeightAnalogy(grams),
      week
    }
    this.setData({ result })
  },

  save() {
    if (!this.data.result) return
    const { bpd, ac, fl, hc, result } = this.data
    storage.saveFetalWeight({
      id: storage.generateId(),
      date: formatDate(new Date()),
      bpd: Number(bpd),
      ac: Number(ac),
      fl: Number(fl),
      hc: hc ? Number(hc) : null,
      grams: result.grams,
      week: result.week
    })
    wx.showToast({ title: '已保存' })
    this.onShow()
  }
})
