const storage = require('../../utils/storage')
const { calcBMI, getWeightGainRange } = require('../../utils/formulas')
const { formatDate, parseDate, diffDays } = require('../../utils/date')

Page({
  data: {
    weight: '',
    note: '',
    recordDate: '',
    today: '',
    records: [],
    profile: null,
    bmi: 0,
    gainRange: {},
    hasRange: false,
    currentGain: 0,
    progressPercent: 0,
    chartData: [],
    chartLabels: [],
    weekGain: 0,
    gainStatus: 'normal',
    latestWeight: 0
  },

  onShow() {
    const today = formatDate(new Date())
    const profile = storage.getProfile()
    if (!profile) {
      this.setData({ profile: null, today })
      return
    }

    const records = this.decorateRecords(storage.getMaternalWeights(), profile)
    const preWeight = Number(profile.preWeight)
    const height = Number(profile.height)
    const bmi = calcBMI(preWeight, height)
    const gainRange = getWeightGainRange(bmi)
    const hasRange = !!gainRange && !!bmi
    const latest = records[0]
    const currentGain = latest ? latest.weight - (preWeight || 0) : 0
    const progressPercent = hasRange
      ? Math.max(0, Math.min(100, Math.round((currentGain / gainRange.max) * 100)))
      : 0

    const chartRecords = records.slice(0, 30).reverse()
    const chartData = chartRecords.map((r) => r.weight)
    const chartLabels = chartRecords.map((r) => r.date.slice(5))

    let weekGain = 0
    if (records.length >= 2) {
      weekGain = Math.round((records[0].weight - records[1].weight) * 10) / 10
    }

    let gainStatus = 'normal'
    if (hasRange && currentGain > gainRange.max) gainStatus = 'warning'
    if (currentGain < 0) gainStatus = 'danger'

    this.setData({
      today,
      recordDate: this.data.recordDate || today,
      profile,
      records,
      bmi: bmi ? Math.round(bmi * 10) / 10 : null,
      gainRange: gainRange || {},
      hasRange,
      currentGain: Math.round(currentGain * 10) / 10,
      progressPercent,
      chartData,
      chartLabels,
      weekGain,
      gainStatus,
      latestWeight: latest ? latest.weight : profile.preWeight,
      latestDateText: latest ? latest.date.slice(5) : ''
    })
  },

  // 补充孕周、相对孕前增重等展示信息
  decorateRecords(records, profile) {
    const due = profile.dueDate ? parseDate(profile.dueDate) : null
    return records.map((r) => {
      let weekText = ''
      if (due) {
        const week = Math.floor((280 - diffDays(parseDate(r.date), due)) / 7)
        if (week >= 0 && week <= 42) weekText = `孕${week}周`
      }
      const gain = Math.round((r.weight - profile.preWeight) * 10) / 10
      return Object.assign({}, r, {
        weekText,
        gainText: `${gain > 0 ? '+' : ''}${gain}`
      })
    })
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  onDateChange(e) {
    this.setData({ recordDate: e.detail.value })
  },

  save() {
    const weight = Number(this.data.weight)
    if (!weight) {
      wx.showToast({ title: '请输入体重', icon: 'none' })
      return
    }
    if (weight < 30 || weight > 150) {
      wx.showToast({ title: '体重数值似乎不合理', icon: 'none' })
      return
    }
    const isUpdate = this.data.records.some((r) => r.date === this.data.recordDate)
    storage.saveMaternalWeight({
      id: storage.generateId(),
      date: this.data.recordDate || formatDate(new Date()),
      weight,
      note: this.data.note
    })
    this.setData({ weight: '', note: '', recordDate: this.data.today })
    wx.showToast({ title: isUpdate ? '已更新' : '已保存' })
    this.onShow()
  },

  deleteRecord(e) {
    const { id, date } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${date} 的体重记录吗？`,
      confirmColor: '#3C7A66',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteMaternalWeight(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.onShow()
      }
    })
  }
})
