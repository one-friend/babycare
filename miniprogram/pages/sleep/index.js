const storage = require('../../utils/storage')
const { getSleepKind, formatMinutes } = require('../../utils/baby')
const { formatDate, formatTime, formatDateTime } = require('../../utils/date')

Page({
  data: {
    today: '',
    ongoing: null,
    ongoingText: '',
    ongoingKind: '',
    // 手动补录
    manualDate: '',
    startTime: '',
    endTime: '',
    // 统计与历史
    todayTotalText: '',
    nightMin: 0,
    napMin: 0,
    records: []
  },

  _timer: null,

  onShow() {
    const now = new Date()
    this.setData({
      today: formatDate(now),
      manualDate: this.data.manualDate || formatDate(now),
      startTime: this.data.startTime || '21:00',
      endTime: this.data.endTime || formatTime(now)
    })
    this.loadRecords()
    this.startTicker()
  },

  onHide() {
    this.stopTicker()
  },

  onUnload() {
    this.stopTicker()
  },

  loadRecords() {
    const today = this.data.today || formatDate(new Date())
    const sleeps = storage.getSleeps()
    const ongoing = sleeps.find((s) => !s.endTime) || null

    const KIND_LABELS = { night: '夜间', nap: '小睡' }
    const records = sleeps
      .filter((s) => s.endTime)
      .slice(0, 20)
      .map((s) =>
        Object.assign({}, s, {
          durationText: formatMinutes(s.durationMin),
          kindLabel: KIND_LABELS[s.kind] || ''
        })
      )

    const todaySleeps = sleeps.filter((s) => s.date === today && s.endTime)
    const totalMin = todaySleeps.reduce((sum, s) => sum + (s.durationMin || 0), 0)
    const nightMin = todaySleeps.filter((s) => s.kind === 'night').reduce((sum, s) => sum + s.durationMin, 0)
    const napMin = todaySleeps.filter((s) => s.kind === 'nap').reduce((sum, s) => sum + s.durationMin, 0)

    this.setData({
      today,
      ongoing,
      ongoingKind: ongoing ? KIND_LABELS[getSleepKind(ongoing.startTime)] : '',
      records,
      todayTotalText: formatMinutes(totalMin) || '0 分钟',
      nightText: formatMinutes(nightMin) || '0 分钟',
      napText: formatMinutes(napMin) || '0 分钟'
    })
    this.updateOngoingText()
  },

  startTicker() {
    this.stopTicker()
    this._timer = setInterval(() => this.updateOngoingText(), 1000)
  },

  stopTicker() {
    if (this._timer) {
      clearInterval(this._timer)
      this._timer = null
    }
  },

  updateOngoingText() {
    const { ongoing } = this.data
    if (!ongoing) return
    const start = new Date(`${ongoing.date}T${ongoing.startTime}`)
    const min = Math.max(0, Math.floor((Date.now() - start.getTime()) / 60000))
    this.setData({ ongoingText: formatMinutes(min) })
  },

  // 宝宝睡着了
  startSleep() {
    const now = new Date()
    storage.saveSleep({
      id: storage.generateId(),
      date: formatDate(now),
      startTime: formatTime(now),
      endTime: '',
      durationMin: 0,
      kind: getSleepKind(formatTime(now))
    })
    wx.showToast({ title: '好梦 😴', icon: 'none' })
    this.loadRecords()
  },

  // 醒了
  endSleep() {
    const { ongoing } = this.data
    if (!ongoing) return
    const now = new Date()
    const start = new Date(`${ongoing.date}T${ongoing.startTime}`)
    const durationMin = Math.max(1, Math.round((now.getTime() - start.getTime()) / 60000))
    storage.saveSleep(
      Object.assign({}, ongoing, {
        endTime: formatDateTime(now).slice(11),
        endDate: formatDate(now),
        durationMin
      })
    )
    wx.showToast({ title: `睡了 ${formatMinutes(durationMin)}`, icon: 'none' })
    this.loadRecords()
  },

  onDateChange(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  // 手动补录（支持跨天：结束早于开始视为次日）
  saveManual() {
    const { manualDate, startTime, endTime } = this.data
    if (!manualDate || !startTime || !endTime) {
      wx.showToast({ title: '请完整选择时间', icon: 'none' })
      return
    }
    const start = new Date(`${manualDate}T${startTime}`)
    let end = new Date(`${manualDate}T${endTime}`)
    if (end <= start) end = new Date(end.getTime() + 24 * 60 * 60 * 1000)
    const durationMin = Math.round((end - start) / 60000)
    if (durationMin > 20 * 60) {
      wx.showToast({ title: '时长超过 20 小时，请确认', icon: 'none' })
      return
    }
    storage.saveSleep({
      id: storage.generateId(),
      date: manualDate,
      startTime,
      endTime,
      durationMin,
      kind: getSleepKind(startTime)
    })
    wx.showToast({ title: '已保存' })
    this.loadRecords()
  },

  deleteRecord(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: '确定删除这条睡眠记录吗？',
      confirmColor: '#EF5350',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteSleep(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.loadRecords()
      }
    })
  }
})
