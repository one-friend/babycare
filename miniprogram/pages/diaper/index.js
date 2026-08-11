const storage = require('../../utils/storage')
const { formatDate, formatTime } = require('../../utils/date')

const DIAPER_TYPES = [
  { key: 'wet', label: '💧 尿了', color: '#4FC3F7' },
  { key: 'dirty', label: '💩 便便', color: '#A1887F' },
  { key: 'both', label: '💧💩 混合', color: '#FFB74D' }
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
    dirtyCount: 0,
    textureHint: ''
  },

  onShow() {
    this.loadRecords()
  },

  loadRecords() {
    const today = formatDate(new Date())
    const records = storage.getDiapers()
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
    this.setData({
      today,
      records,
      wetCount: records.filter((d) => d.type === 'wet' || d.type === 'both').length,
      dirtyCount: records.filter((d) => d.type === 'dirty' || d.type === 'both').length,
      recordTime: formatTime(new Date()),
      selectedType: ''
    })
  },

  selectType(e) {
    this.setData({ selectedType: e.currentTarget.dataset.key })
  },

  selectTexture(e) {
    this.setData({ selectedTexture: e.currentTarget.dataset.key })
  },

  onTimeChange(e) {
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
    this.loadRecords()
  },

  deleteRecord(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: '确定删除这条尿布记录吗？',
      confirmColor: '#EF5350',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteDiaper(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.loadRecords()
      }
    })
  }
})
