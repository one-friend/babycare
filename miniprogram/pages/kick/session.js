const storage = require('../../utils/storage')
const formulas = require('../../utils/formulas')
const kickPending = require('../../utils/kick-pending')
const { formatDate, formatTime, formatDuration } = require('../../utils/date')

const { countValidKicks, getKickIntervals } = formulas
// 12 小时制达标线由 formulas 提供；旧版 utils 尚未导出时回退到临床默认 30 次
const KICK_12H_GOAL = formulas.KICK_12H_GOAL || 30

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

  onLoad(options) {
    this.mode = options.mode || '1hour'
    this.durationMin = Number(options.duration) || 60
    this.durationSec = this.mode === '12hour' ? 12 * 60 * 60 : this.durationMin * 60
    this.setData({ mode: this.mode, durationMin: this.durationMin })
    // 用小程序官方返回拦截替代无效的 onBackPress（非生命周期）
    if (wx.enableAlertBeforeUnload) {
      wx.enableAlertBeforeUnload({ message: '本次胎动计数尚未保存，确定离开吗？' })
    }
    this.startTimer()
  },

  onUnload() {
    this.stopTimer()
    // 页面销毁时兜底关闭拦截，避免影响其它页面
    if (wx.disableAlertBeforeUnload) wx.disableAlertBeforeUnload()
  },

  // 计时基于 Date.now() 与 startTime 的绝对差值，切到后台再恢复会自动补齐流逝时间，
  // 因此无需 onShow/onHide 做后台时间补偿（原 _backgroundTime 死代码已移除）。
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

    if (this.mode === '12hour' && validCount >= KICK_12H_GOAL) {
      wx.showToast({ title: `已达标${KICK_12H_GOAL}次`, icon: 'success' })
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
    // 即将 redirectTo 离开，先关闭返回拦截，避免系统弹窗干扰跳转
    if (wx.disableAlertBeforeUnload) wx.disableAlertBeforeUnload()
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

    // 通过独立模块中转，避免 result 页 require(Page 模块) 读取模块级变量
    kickPending.set(record)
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
