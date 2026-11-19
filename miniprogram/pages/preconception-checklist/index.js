const { FEATURES } = require('../../utils/features')
const storage = require('../../utils/storage')
const { PRECONCEPTION_CHECKLIST_TEMPLATE } = require('../../utils/constants')
const { formatDate, addDays, getWeekDates } = require('../../utils/date')

function cloneTemplate() {
  return JSON.parse(JSON.stringify(PRECONCEPTION_CHECKLIST_TEMPLATE))
}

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
    folateToday: false,
    folateStreak: 0,
    folateTotal: 0,
    folateDots: [],
    weekLabels: [],
    categories: [],
    totalCount: 0,
    checkedCount: 0,
    progress: 0
  },

  _dirty: false,
  _saveTimer: null,

  onShow() {
    this.loadData()
  },

  onHide() {
    this.flushSave()
  },

  onUnload() {
    this.flushSave()
  },

  getStore() {
    let data = storage.getPreconception()
    if (!data) {
      data = { folateDates: [], categories: cloneTemplate() }
      storage.savePreconception(data)
    }
    if (!data.folateDates) data.folateDates = []
    if (!data.categories) data.categories = cloneTemplate()
    return data
  },

  loadData() {
    const today = formatDate(new Date())
    const data = this.getStore()

    // 叶酸统计：连续天数从今天（未打卡则从昨天）往前数
    const dateSet = new Set(data.folateDates)
    let streak = 0
    let cursor = dateSet.has(today) ? new Date() : addDays(new Date(), -1)
    while (dateSet.has(formatDate(cursor))) {
      streak += 1
      cursor = addDays(cursor, -1)
    }

    const weekDates = getWeekDates(new Date())
    const folateDots = weekDates.map((d) => dateSet.has(d))
    const weekLabels = ['一', '二', '三', '四', '五', '六', '日']

    this.setData({
      today,
      folateToday: dateSet.has(today),
      folateStreak: streak,
      folateTotal: data.folateDates.length,
      folateDots,
      weekLabels
    })
    this.updateProgress(data.categories, false)
  },

  // ---------- 叶酸打卡 ----------

  toggleFolate() {
    const data = this.getStore()
    const today = this.data.today
    const idx = data.folateDates.indexOf(today)
    if (idx >= 0) {
      data.folateDates.splice(idx, 1)
    } else {
      data.folateDates.push(today)
      data.folateDates.sort()
    }
    storage.savePreconception(data)
    if (idx < 0) wx.showToast({ title: '今日叶酸已打卡 💊', icon: 'none' })
    this.loadData()
  },

  // ---------- 检查清单（沿用待产包勾选模式） ----------

  updateProgress(categories, save) {
    let totalCount = 0
    let checkedCount = 0
    categories.forEach((cat) => {
      cat.items.forEach((item) => {
        totalCount += 1
        if (item.checked) checkedCount += 1
      })
    })
    const progress = totalCount ? Math.round((checkedCount / totalCount) * 100) : 0
    this.setData({ categories, totalCount, checkedCount, progress })
    if (save) {
      this._dirty = true
      this.debounceSave()
    }
  },

  debounceSave() {
    if (this._saveTimer) clearTimeout(this._saveTimer)
    this._saveTimer = setTimeout(() => this.flushSave(), 500)
  },

  flushSave() {
    if (this._dirty) {
      const data = this.getStore()
      data.categories = this.data.categories
      storage.savePreconception(data)
      this._dirty = false
    }
    if (this._saveTimer) {
      clearTimeout(this._saveTimer)
      this._saveTimer = null
    }
  },

  toggleItem(e) {
    const { catIndex, itemIndex } = e.currentTarget.dataset
    const categories = this.data.categories.map((cat, ci) => {
      if (ci !== catIndex) return cat
      return {
        ...cat,
        items: cat.items.map((item, ii) => {
          if (ii !== itemIndex) return item
          return { ...item, checked: !item.checked }
        })
      }
    })
    this.updateProgress(categories, true)
  }
})
