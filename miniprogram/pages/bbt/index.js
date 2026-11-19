const { FEATURES } = require('../../utils/features')
const storage = require('../../utils/storage')
const { analyzeBbt, buildChartData } = require('../../utils/bbt')
const { formatDate } = require('../../utils/date')

Page({
  onLoad() {
    // 备孕入口暂不开放：即使通过历史记录/直接路径进入也引导回工具页
    if (!FEATURES.preconception) {
      wx.showToast({ title: '备孕功能暂未开放', icon: 'none' })
      setTimeout(() => wx.switchTab({ url: '/pages/tools/tools' }), 600)
    }
  },

  data: {
    today: '',
    temp: '',
    recordDate: '',
    records: [],
    analysis: {},
    chartData: [],
    chartLabels: [],
    isUpdate: false
  },

  onShow() {
    const today = formatDate(new Date())
    const records = storage.getBbt()
    const analysis = analyzeBbt(records)
    const chart = buildChartData(records, 30)
    const existing = records.find((r) => r.date === (this.data.recordDate || today))

    this.setData({
      today,
      recordDate: this.data.recordDate || today,
      records: records.slice(0, 60),
      analysis,
      chartData: chart.data,
      chartLabels: chart.labels,
      temp: existing ? String(existing.temp) : this.data.temp,
      isUpdate: !!existing
    })
  },

  onInput(e) {
    this.setData({ temp: e.detail.value })
  },

  onDateChange(e) {
    const recordDate = e.detail.value
    const existing = this.data.records.find((r) => r.date === recordDate)
    this.setData({
      recordDate,
      temp: existing ? String(existing.temp) : '',
      isUpdate: !!existing
    })
  },

  save() {
    const temp = Number(this.data.temp)
    if (!temp) {
      wx.showToast({ title: '请输入体温', icon: 'none' })
      return
    }
    if (temp < 35 || temp > 42) {
      wx.showToast({ title: '体温请填写 35~42 ℃', icon: 'none' })
      return
    }
    storage.saveBbt({
      id: storage.generateId(),
      date: this.data.recordDate || this.data.today,
      temp: Math.round(temp * 100) / 100
    })
    this.setData({ temp: '', recordDate: this.data.today })
    wx.showToast({ title: this.data.isUpdate ? '已更新' : '已保存' })
    this.onShow()
  },

  deleteRecord(e) {
    const { id, date } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${date} 的体温记录吗？`,
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteBbt(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.onShow()
      }
    })
  }
})
