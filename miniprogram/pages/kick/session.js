const storage = require('../../utils/storage')
const { countValidKicks, getKickIntervals } = require('../../utils/formulas')
const { formatDate, formatTime, formatDuration } = require('../../utils/date')

// 临时存储，避免通过 URL 传递大量数据
let _pendingRecord = null

Page({
  data: {
    mode: '1hour',
    durationMin: 60,
    elapsedSec: 0,
    clicks: [],
    validCount: 0,
    running: true,
    intervalBars: [],
    timerText: '00:00',
    ripple: false
  },

  timer: null,
  _backgroundTime: 0,

  onLoad(options) {
    this.mode = options.mode || '1hour'
    this.durationMin = Number(options.duration) || 60
    this.durationSec = this.mode === '12hour' ? 12 * 60 * 60 : this.durationMin * 60
    this.setData({ mode: this.mode, durationMin: this.durationMin })
    this.startTimer()
  },

  onShow() {
    // 从后台恢复时修正计时
    if (this._backgroundTime && this.startTime) {
      this._backgroundTime = 0
    }
  },

  onHide() {
    // 记录切后台时间，暂停计时器避免无效 setData
    this._backgroundTime = Date.now()
  },

  onUnload() {
    this.stopTimer()
  },

  // 拦截返回键，有数据时弹确认
  onBackPress() {
    if (this.data.clicks.length > 0) {
      this.confirmEnd()
      return true
    }
    return false
  },

  startTimer() {
    this.startTime = Date.now()
    this.timer = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - this.startTime) / 1000)
      const remaining = this.durationSec - elapsedSec
      if (this.mode !== '12hour' && remaining <= 0) {
        this.finish()
        return
      }
      this.setData({
        elapsedSec,
        timerText: this.mode === '12hour'
          ? formatDuration(elapsedSec)
          : formatDuration(Math.max(0, remaining))
      })
    }, 1000)
  },

  stopTimer() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  onKick() {
    const now = new Date()
    const clicks = [...this.data.clicks, now.toISOString()]
    const validCount = countValidKicks(clicks)
    const intervals = getKickIntervals(clicks).slice(-5)
    const maxInterval = Math.max(...intervals, 1)
    const intervalBars = intervals.map((v) => Math.round((v / maxInterval) * 100))

    this.setData({ clicks, validCount, intervalBars, ripple: true })
    setTimeout(() => this.setData({ ripple: false }), 300)

    if (this.mode === '12hour' && validCount >= 30) {
      wx.showToast({ title: '已达标30次', icon: 'success' })
      setTimeout(() => this.finish(), 800)
    }

    wx.vibrateShort({ type: 'light' })
  },

  undoKick() {
    const clicks = this.data.clicks.slice(0, -1)
    const validCount = countValidKicks(clicks)
    const intervals = getKickIntervals(clicks).slice(-5)
    const maxInterval = Math.max(...intervals, 1)
    const intervalBars = intervals.map((v) => Math.round((v / maxInterval) * 100))

    this.setData({ clicks, validCount, intervalBars })
  },

  finish() {
    this.stopTimer()
    const { clicks, validCount, elapsedSec } = this.data
    const record = {
      id: storage.generateId(),
      date: formatDate(new Date()),
      startTime: formatTime(this.startTime),
      duration: this.durationMin,
      mode: this.mode,
      count: validCount,
      rawClicks: clicks.length,
      clicks,
      elapsedSec
    }

    // 使用全局变量传递数据，避免 URL 长度限制
    _pendingRecord = record
    wx.redirectTo({ url: '/pages/kick/result' })
  },

  confirmEnd() {
    wx.showModal({
      title: '结束计数',
      content: '确定结束本次胎动计数吗？',
      success: (res) => {
        if (res.confirm) this.finish()
      }
    })
  }
})

// 导出临时数据获取方法
module.exports.getPendingRecord = function () {
  const r = _pendingRecord
  _pendingRecord = null
  return r
}
