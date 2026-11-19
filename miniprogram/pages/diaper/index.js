const storage = require('../../utils/storage')
const prefs = require('../../utils/prefs')
const { getTodaySummary } = require('../../utils/baby')
const { formatDate, formatTime } = require('../../utils/date')

const DIAPER_TYPES = [
  { key: 'wet', label: '💧 尿了', color: '#7C93B8' },
  { key: 'dirty', label: '💩 便便', color: '#B79B6E' },
  { key: 'both', label: '💧💩 混合', color: '#D3905E' }
]

const TEXTURES = [
  { key: 'normal', label: '正常' },
  { key: 'loose', label: '偏稀' },
  { key: 'dry', label: '偏干' },
  { key: 'curdled', label: '奶瓣' }
]

Page({
  data: {
    today: '',
    types: DIAPER_TYPES,
    textures: TEXTURES,
    selectedType: '',
    selectedTexture: 'normal',
    recordTime: '',
    records: [],
    wetCount: 0,
    dirtyCount: 0
  },

  _prefsLoaded: false,
  _timeTouched: false,

  onShow() {
    // 首次进入按上次用法预填，连记两笔不必重选；同一实例再次 onShow 保留当前选择
    if (!this._prefsLoaded) {
      const diaper = prefs.getLastUsed().diaper
      this.setData({ selectedType: diaper.type, selectedTexture: diaper.texture })
      this._prefsLoaded = true
    }
    this.loadRecords()
  },

  loadRecords() {
    const today = formatDate(new Date())
    const all = storage.getDiapers()
    const records = all
      .filter((d) => d.date === today)
      .map((d) => {
        const type = DIAPER_TYPES.find((t) => t.key === d.type) || DIAPER_TYPES[0]
        const texture = TEXTURES.find((t) => t.key === d.texture)
        return Object.assign({}, d, {
          typeLabel: type.label,
          typeColor: type.color,
          textureLabel: d.type !== 'wet' && texture ? texture.label : ''
        })
      })
    // 湿 / 便口径与首页、今日明细共用同一处统计
    const stats = getTodaySummary([], all, [], today)
    this.setData({
      today,
      records,
      wetCount: stats.wetCount,
      dirtyCount: stats.dirtyCount,
      recordTime: this._timeTouched ? this.data.recordTime : formatTime(new Date())
    })
  },

  selectType(e) {
    const type = e.currentTarget.dataset.key
    this.setData({ selectedType: type })
    prefs.updateLastUsed({ diaper: { type } })
  },

  selectTexture(e) {
    const texture = e.currentTarget.dataset.key
    this.setData({ selectedTexture: texture })
    prefs.updateLastUsed({ diaper: { texture } })
  },

  onTimeChange(e) {
    this._timeTouched = true
    this.setData({ recordTime: e.detail.value })
  },

  save() {
    const { selectedType, selectedTexture, today, recordTime } = this.data
    if (!selectedType) {
      wx.showToast({ title: '请选择尿布类型', icon: 'none' })
      return
    }
    storage.saveDiaper({
      id: storage.generateId(),
      date: today,
      time: recordTime || formatTime(new Date()),
      type: selectedType,
      texture: selectedType === 'wet' ? '' : selectedTexture
    })
    // 性状异常提示
    if (selectedType !== 'wet' && (selectedTexture === 'loose' || selectedTexture === 'dry')) {
      wx.showToast({
        title: selectedTexture === 'loose' ? '便便偏稀，注意补水观察' : '便便偏干，注意膳食纤维',
        icon: 'none',
        duration: 2500
      })
    } else {
      wx.showToast({ title: '已记录' })
    }
    prefs.updateLastUsed({ diaper: { type: selectedType, texture: selectedTexture } })
    this._timeTouched = false
    this.loadRecords()
  },

  deleteRecord(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: '确定删除这条尿布记录吗？',
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteDiaper(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.loadRecords()
      }
    })
  }
})
