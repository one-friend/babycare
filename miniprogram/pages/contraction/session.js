const storage = require('../../utils/storage')
const { formatDate, formatDateTime, formatDuration } = require('../../utils/date')
const { analyzeContractions } = require('../../utils/formulas')

Page({
  data: {
    active: false,
    currentDuration: 0,
    currentDurationText: '00:00',
    records: [],
    analysis: { message: '点击开始记录本次宫缩' },
    intensity: 3
  },

  timer: null,
  currentStart: null,
  lastEnd: null,

  onShow() {
    // 从后台恢复
  },

  onHide() {
    // 切后台时不做额外处理，计时器自然暂停
  },

  onUnload() {
    this.clearTimer()
  },

  // 拦截返回键，有记录时弹确认
  onBackPress() {
    if (this.data.records.length > 0) {
      this.confirmEnd()
      return true
    }
    return false
  },

  clearTimer() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  toggleContraction() {
    if (!this.data.active) {
      this.startContraction()
    } else {
      this.endContraction()
    }
  },

  startContraction() {
    this.currentStart = new Date()
    this.setData({ active: true, currentDuration: 0, currentDurationText: '00:00' })
    this.timer = setInterval(() => {
      const sec = Math.floor((Date.now() - this.currentStart.getTime()) / 1000)
      this.setData({
        currentDuration: sec,
        currentDurationText: formatDuration(sec)
      })
    }, 1000)
    wx.vibrateShort({ type: 'medium' })
  },

  endContraction() {
    this.clearTimer()
    const end = new Date()
    const durationSec = Math.floor((end - this.currentStart) / 1000)
    let intervalSec = null
    if (this.lastEnd) {
      intervalSec = Math.floor((this.currentStart - this.lastEnd) / 1000)
    }
    this.lastEnd = end

    const record = {
      startTime: formatDateTime(this.currentStart),
      endTime: formatDateTime(end),
      durationSec,
      intervalSec,
      intensity: this.data.intensity
    }

    const records = [...this.data.records, record].map((r) => ({
      ...r,
      intervalMin: r.intervalSec ? Math.round(r.intervalSec / 60) : null
    }))
    const analysis = analyzeContractions(records)
    this.setData({
      active: false,
      records,
      analysis,
      currentDurationText: '00:00'
    })
    wx.vibrateShort({ type: 'light' })
  },

  onIntensityChange(e) {
    this.setData({ intensity: Number(e.detail.value) + 1 })
  },

  saveSession() {
    if (!this.data.records.length) {
      wx.showToast({ title: '暂无记录', icon: 'none' })
      return
    }
    storage.saveContractionSession({
      id: storage.generateId(),
      date: formatDate(new Date()),
      records: this.data.records
    })
    wx.showToast({ title: '已保存' })
    setTimeout(() => wx.navigateBack(), 600)
  },

  confirmEnd() {
    wx.showModal({
      title: '结束记录',
      content: '确定结束本次宫缩记录吗？未保存的数据将丢失。',
      success: (res) => {
        if (res.confirm) {
          if (this.data.records.length) {
            this.saveSession()
          } else {
            wx.navigateBack()
          }
        }
      }
    })
  }
})
