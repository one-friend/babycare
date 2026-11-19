const storage = require('../../utils/storage')
const { evaluateGrowth } = require('../../utils/who')
const { getBabyAge } = require('../../utils/baby')
const { formatDate, parseDate } = require('../../utils/date')

Page({
  data: {
    today: '',
    recordDate: '',
    weight: '',
    height: '',
    head: '',
    records: [],
    evaluations: [],
    chartData: [],
    chartLabels: [],
    chartMetric: 'weight',
    hasBaby: false,
    isUpdate: false
  },

  onShow() {
    const today = formatDate(new Date())
    const profile = storage.getProfile() || {}
    const baby = profile.baby || {}
    const records = storage.getGrowth()

    // 最新一条的 WHO 评估（体重 + 身高）
    const evaluations = []
    const latest = records[0]
    if (latest && baby.birthDate) {
      // 用日历月口径（与首页日龄一致），而非按 30.44 天硬除
      const age = getBabyAge(baby.birthDate, parseDate(latest.date))
      const ageMonths = age ? age.months + Math.min(0.99, age.restDays / 30.44) : 0
      const gender = baby.gender === 'girl' ? 'girl' : 'boy'
      ;[
        { metric: 'weight', value: latest.weight, name: '体重', unit: 'kg' },
        { metric: 'height', value: latest.height, name: '身高', unit: 'cm' }
      ].forEach(({ metric, value, name, unit }) => {
        const result = evaluateGrowth(metric, gender, ageMonths, value)
        if (result) {
          evaluations.push(
            Object.assign({ name, value, unit, date: latest.date }, result)
          )
        }
      })
    }

    const existing = records.find((r) => r.date === (this.data.recordDate || today))
    this.setData({
      today,
      recordDate: this.data.recordDate || today,
      records: records.slice(0, 30),
      evaluations,
      hasBaby: !!baby.birthDate,
      weight: existing && existing.weight ? String(existing.weight) : '',
      height: existing && existing.height ? String(existing.height) : '',
      head: existing && existing.head ? String(existing.head) : '',
      isUpdate: !!existing
    })
    this.buildChart()
  },

  buildChart() {
    const metric = this.data.chartMetric
    const sorted = storage
      .getGrowth()
      .filter((r) => r[metric] != null)
      .slice(0, 20)
      .reverse()
    this.setData({
      chartData: sorted.map((r) => r[metric]),
      chartLabels: sorted.map((r) => r.date.slice(5))
    })
  },

  switchMetric(e) {
    this.setData({ chartMetric: e.currentTarget.dataset.metric }, () => this.buildChart())
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  onDateChange(e) {
    const recordDate = e.detail.value
    const existing = this.data.records.find((r) => r.date === recordDate)
    this.setData({
      recordDate,
      weight: existing && existing.weight ? String(existing.weight) : '',
      height: existing && existing.height ? String(existing.height) : '',
      head: existing && existing.head ? String(existing.head) : '',
      isUpdate: !!existing
    })
  },

  save() {
    const weight = this.data.weight === '' ? null : Number(this.data.weight)
    const height = this.data.height === '' ? null : Number(this.data.height)
    const head = this.data.head === '' ? null : Number(this.data.head)
    if (weight === null && height === null && head === null) {
      wx.showToast({ title: '至少填写一项', icon: 'none' })
      return
    }
    if (weight !== null && (isNaN(weight) || weight < 1 || weight > 40)) {
      wx.showToast({ title: '体重请填写 1~40 kg', icon: 'none' })
      return
    }
    if (height !== null && (isNaN(height) || height < 30 || height > 150)) {
      wx.showToast({ title: '身高请填写 30~150 cm', icon: 'none' })
      return
    }
    if (head !== null && (isNaN(head) || head < 25 || head > 65)) {
      wx.showToast({ title: '头围请填写 25~65 cm', icon: 'none' })
      return
    }
    storage.saveGrowth({
      id: storage.generateId(),
      date: this.data.recordDate || this.data.today,
      weight,
      height,
      head
    })
    wx.showToast({ title: this.data.isUpdate ? '已更新' : '已保存' })
    this.onShow()
  },

  deleteRecord(e) {
    const { id, date } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${date} 的生长记录吗？`,
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteGrowth(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.onShow()
      }
    })
  }
})
