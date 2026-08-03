const storage = require('../../utils/storage')
const { HOSPITAL_BAG_TEMPLATE } = require('../../utils/constants')

function cloneTemplate() {
  return JSON.parse(JSON.stringify(HOSPITAL_BAG_TEMPLATE.full))
}

Page({
  data: {
    categories: [],
    totalCount: 0,
    checkedCount: 0,
    progress: 0
  },

  _dirty: false,
  _saveTimer: null,

  onShow() {
    this.loadBag()
  },

  onHide() {
    this.flushSave()
  },

  onUnload() {
    this.flushSave()
  },

  loadBag() {
    let categories = storage.getHospitalBag()
    if (!categories) {
      categories = cloneTemplate()
      storage.saveHospitalBag(categories)
    }
    this.updateProgress(categories, false)
  },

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

  // 防抖写入：快速连续勾选时只写一次
  debounceSave() {
    if (this._saveTimer) clearTimeout(this._saveTimer)
    this._saveTimer = setTimeout(() => this.flushSave(), 500)
  },

  flushSave() {
    if (this._dirty) {
      storage.saveHospitalBag(this.data.categories)
      this._dirty = false
    }
    if (this._saveTimer) {
      clearTimeout(this._saveTimer)
      this._saveTimer = null
    }
  },

  toggleItem(e) {
    const { catIndex, itemIndex } = e.currentTarget.dataset
    // 创建新对象，避免直接修改 this.data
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
  },

  addItem(e) {
    const catIndex = e.currentTarget.dataset.catIndex
    wx.showModal({
      title: '添加物品',
      editable: true,
      placeholderText: '物品名称',
      success: (res) => {
        if (res.confirm && res.content) {
          const categories = this.data.categories.map((cat, ci) => {
            if (ci !== catIndex) return cat
            return {
              ...cat,
              items: [...cat.items, {
                id: storage.generateId(),
                name: res.content.trim(),
                quantity: '1',
                checked: false
              }]
            }
          })
          this.updateProgress(categories, true)
        }
      }
    })
  },

  resetTemplate() {
    wx.showModal({
      title: '重置清单',
      content: '将恢复为默认待产包模板，确定吗？',
      success: (res) => {
        if (res.confirm) {
          const categories = cloneTemplate()
          this.updateProgress(categories, true)
        }
      }
    })
  },

  onShareAppMessage() {
    return {
      title: '我的待产包清单',
      path: '/pages/hospital-bag/index'
    }
  }
})
