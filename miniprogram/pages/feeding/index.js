const storage = require('../../utils/storage')
const prefs = require('../../utils/prefs')
const { getTodaySummary } = require('../../utils/baby')
const { formatDate, formatTime, formatDuration } = require('../../utils/date')

const MILK_TYPES = [
  { key: 'breastmilk', label: '母乳' },
  { key: 'formula', label: '奶粉' },
  { key: 'mixed', label: '混合' }
]

const REACTIONS = [
  { key: 'good', label: '😋 喜欢' },
  { key: 'ok', label: '😐 一般' },
  { key: 'bad', label: '😖 抗拒' }
]

Page({
  data: {
    today: '',
    tab: 'breast',
    // 母乳计时
    leftSec: 0,
    rightSec: 0,
    runningSide: '',
    leftText: '00:00',
    rightText: '00:00',
    firstStartTime: '',
    // 瓶喂
    amountMl: '',
    milkType: 'formula',
    milkTypes: MILK_TYPES,
    bottleTime: '',
    // 辅食
    food: '',
    reaction: 'good',
    reactions: REACTIONS,
    // 列表与摘要
    records: [],
    summary: {},
    todayStats: []
  },

  _timer: null,
  _runningSince: 0,
  _prefsLoaded: false,
  _timeTouched: false,

  onShow() {
    const now = new Date()
    const patch = { today: formatDate(now) }
    // 首次进入按上次用法预填；同一实例再次 onShow 时保留用户正在编辑的内容
    if (!this._prefsLoaded) {
      const feeding = prefs.getLastUsed().feeding
      patch.tab = feeding.tab
      patch.milkType = feeding.milkType
      patch.amountMl = feeding.amountMl ? String(feeding.amountMl) : ''
      this._prefsLoaded = true
    }
    // 时间永远取当前；用户手动改过则保留，直到这一笔保存完
    patch.bottleTime = this._timeTouched ? this.data.bottleTime : formatTime(now)
    this.setData(patch)
    this.loadRecords()
  },

  onHide() {
    this.pauseTimer()
  },

  onUnload() {
    this.pauseTimer()
  },

  loadRecords() {
    const feedings = storage.getFeedings()
    const todayRecords = feedings
      .filter((f) => f.date === this.data.today)
      .map((f) => Object.assign({}, f, { summary: this.buildSummary(f) }))
    const summary = getTodaySummary(feedings, [], [], this.data.today)

    // 摘要只列真正记过的项；上次喂奶若来自昨天则改显示日期，避免误读成今天
    const todayStats = []
    if (summary.feedCount > 0) todayStats.push({ label: '今日喂养', value: summary.feedCount + ' 次' })
    if (summary.breastMin > 0) todayStats.push({ label: '母乳', value: summary.breastMin + ' 分' })
    if (summary.bottleMl > 0) todayStats.push({ label: '瓶喂', value: summary.bottleMl + ' ml' })
    if (summary.lastFeedTime) {
      todayStats.push({
        label: summary.lastFeedIsToday ? '上次喂奶' : '上次喂奶（非今日）',
        value: summary.lastFeedIsToday ? summary.lastFeedTime : summary.lastFeedDate.slice(5)
      })
    }
    this.setData({ records: todayRecords, summary, todayStats })
  },

  buildSummary(f) {
    if (f.type === 'breast') {
      const parts = []
      if (f.leftMin) parts.push(`左 ${f.leftMin} 分`)
      if (f.rightMin) parts.push(`右 ${f.rightMin} 分`)
      return `母乳 ${parts.join(' / ') || '0 分'}`
    }
    if (f.type === 'bottle') {
      const label = (MILK_TYPES.find((m) => m.key === f.milkType) || {}).label || ''
      return `瓶喂 ${f.amountMl}ml${label ? ' · ' + label : ''}`
    }
    const reaction = (REACTIONS.find((r) => r.key === f.reaction) || {}).label || ''
    return `辅食 ${f.food || ''}${reaction ? ' · ' + reaction : ''}`
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ tab })
    prefs.updateLastUsed({ feeding: { tab } })
  },

  // ---------- 母乳双侧计时 ----------

  toggleSide(e) {
    const side = e.currentTarget.dataset.side
    if (this.data.runningSide === side) {
      this.pauseTimer()
      return
    }
    // 切换到另一侧：先结算当前侧
    this.accumulate()
    const now = Date.now()
    this._runningSince = now
    if (!this.data.firstStartTime) {
      this.setData({ firstStartTime: formatTime(new Date()) })
    }
    this.setData({ runningSide: side })
    this._timer = setInterval(() => this.tick(), 1000)
    this.tick()
  },

  tick() {
    const elapsed = Math.floor((Date.now() - this._runningSince) / 1000)
    const { runningSide, leftSec, rightSec } = this.data
    if (runningSide === 'left') {
      this.setData({ leftText: formatDuration(leftSec + elapsed) })
    } else if (runningSide === 'right') {
      this.setData({ rightText: formatDuration(rightSec + elapsed) })
    }
  },

  // 把正在计时的一侧结算进累计秒数
  accumulate() {
    if (!this.data.runningSide || !this._runningSince) return
    const elapsed = Math.floor((Date.now() - this._runningSince) / 1000)
    const patch = {}
    if (this.data.runningSide === 'left') {
      patch.leftSec = this.data.leftSec + elapsed
      patch.leftText = formatDuration(patch.leftSec)
    } else {
      patch.rightSec = this.data.rightSec + elapsed
      patch.rightText = formatDuration(patch.rightSec)
    }
    this.setData(patch)
    this._runningSince = 0
  },

  pauseTimer() {
    this.accumulate()
    if (this._timer) {
      clearInterval(this._timer)
      this._timer = null
    }
    this.setData({ runningSide: '' })
  },

  saveBreast() {
    this.pauseTimer()
    const { leftSec, rightSec, today, firstStartTime } = this.data
    if (leftSec < 30 && rightSec < 30) {
      wx.showToast({ title: '计时太短，尚未有效记录', icon: 'none' })
      return
    }
    storage.saveFeeding({
      id: storage.generateId(),
      type: 'breast',
      date: today,
      startTime: firstStartTime || formatTime(new Date()),
      leftMin: Math.round(leftSec / 60),
      rightMin: Math.round(rightSec / 60)
    })
    this.setData({ leftSec: 0, rightSec: 0, leftText: '00:00', rightText: '00:00', firstStartTime: '' })
    prefs.updateLastUsed({ feeding: { tab: 'breast' } })
    wx.showToast({ title: '已保存 🍼' })
    this.loadRecords()
  },

  // ---------- 瓶喂 / 辅食 ----------

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  onTimeChange(e) {
    this._timeTouched = true
    this.setData({ bottleTime: e.detail.value })
  },

  selectMilkType(e) {
    const milkType = e.currentTarget.dataset.key
    this.setData({ milkType })
    prefs.updateLastUsed({ feeding: { milkType } })
  },

  selectReaction(e) {
    this.setData({ reaction: e.currentTarget.dataset.key })
  },

  saveBottle() {
    const amount = Number(this.data.amountMl)
    if (!amount || amount < 5 || amount > 400) {
      wx.showToast({ title: '奶量请填写 5~400 ml', icon: 'none' })
      return
    }
    const milkType = this.data.milkType
    storage.saveFeeding({
      id: storage.generateId(),
      type: 'bottle',
      date: this.data.today,
      startTime: this.data.bottleTime || formatTime(new Date()),
      amountMl: amount,
      milkType
    })
    // 奶量保留为下一笔的预填值，连记两笔不必重填；时间回到当前
    prefs.updateLastUsed({ feeding: { tab: 'bottle', milkType, amountMl: amount } })
    this._timeTouched = false
    this.setData({ amountMl: String(amount), bottleTime: formatTime(new Date()) })
    wx.showToast({ title: '已保存 🍼' })
    this.loadRecords()
  },

  saveSolid() {
    if (!this.data.food.trim()) {
      wx.showToast({ title: '请填写吃了什么', icon: 'none' })
      return
    }
    storage.saveFeeding({
      id: storage.generateId(),
      type: 'solid',
      date: this.data.today,
      startTime: formatTime(new Date()),
      food: this.data.food.trim(),
      reaction: this.data.reaction
    })
    this.setData({ food: '' })
    prefs.updateLastUsed({ feeding: { tab: 'solid' } })
    wx.showToast({ title: '已保存 🥣' })
    this.loadRecords()
  },

  deleteRecord(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: '确定删除这条喂养记录吗？',
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteFeeding(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.loadRecords()
      }
    })
  }
})
