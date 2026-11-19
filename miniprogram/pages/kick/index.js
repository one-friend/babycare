const storage = require('../../utils/storage')
const { formatDate } = require('../../utils/date')

const MODES = [
  { id: '1hour', name: '固定1小时', desc: '1小时内记录有效胎动', duration: 60 },
  { id: '12hour', name: '12小时制', desc: '早8点-晚8点 · 12 小时 ≥30 次达标', duration: 720 },
  { id: 'custom', name: '自定义', desc: '自定义计时时长', duration: 30 }
]

Page({
  data: {
    modes: MODES,
    recentRecords: [],
    chartData: [],
    chartLabels: []
  },

  onShow() {
    this.loadRecent()
  },

  loadRecent() {
    const records = storage.getKicks().slice(0, 7).reverse()
    this.setData({
      recentRecords: storage.getKicks().slice(0, 5),
      chartData: records.map((r) => r.count),
      chartLabels: records.map((r) => r.date.slice(5))
    })
  },

  startMode(e) {
    const id = e.currentTarget.dataset.id
    const mode = MODES.find((m) => m.id === id)
    if (!mode) return
    if (mode.id === 'custom') {
      wx.showModal({
        title: '自定义时长',
        editable: true,
        placeholderText: '请输入分钟数',
        success: (res) => {
          if (res.confirm && res.content) {
            const duration = Number(res.content)
            if (duration > 0) this.goSession('custom', duration)
          }
        }
      })
      return
    }
    this.goSession(mode.id, mode.duration)
  },

  goSession(mode, duration) {
    wx.navigateTo({
      url: `/pages/kick/session?mode=${mode}&duration=${duration}`
    })
  }
})
