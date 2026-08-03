const storage = require('../../utils/storage')

const TYPE_MAP = {
  kick: { icon: '👣', title: '胎动记录', color: '#FF8A80' },
  contraction: { icon: '⏱', title: '宫缩记录', color: '#80CBC4' },
  maternal_weight: { icon: '⚖️', title: '体重记录', color: '#9575CD' },
  fetal_weight: { icon: '📊', title: '胎儿体重', color: '#FFB74D' }
}

Page({
  data: {
    items: [],
    filteredItems: [],
    filter: 'all',
    hasProfile: false,
    emptyHint: '',
    displayCount: 50,
    hasMore: false
  },

  onShow() {
    const profile = storage.getProfile()
    this.setData({ hasProfile: !!(profile && profile.dueDate) })
    this.loadTimeline()
  },

  loadTimeline() {
    const kicks = storage.getKicks().slice(0, 100).map((k) =>
      Object.assign({
        id: k.id,
        type: 'kick',
        datetime: `${k.date} ${k.startTime}`,
        date: k.date,
        summary: `有效胎动 ${k.count} 次 · ${k.mode === '12hour' ? '12小时制' : k.duration + '分钟'}`
      }, TYPE_MAP.kick)
    )

    const contractions = storage.getContractions().slice(0, 20).flatMap((session) =>
      session.records.map((r, idx) =>
        Object.assign({
          id: `${session.id}_${idx}`,
          type: 'contraction',
          datetime: r.startTime,
          date: r.startTime.slice(0, 10),
          summary:
            `持续 ${Math.round(r.durationSec / 60)}分${r.durationSec % 60}秒` +
            (r.intervalSec ? ` · 间隔 ${Math.round(r.intervalSec / 60)} 分钟` : '')
        }, TYPE_MAP.contraction)
      )
    )

    const weights = storage.getMaternalWeights().slice(0, 100).map((w) =>
      Object.assign({
        id: w.id,
        type: 'maternal_weight',
        datetime: w.date,
        date: w.date,
        summary: `${w.weight} kg${w.note ? ' · ' + w.note : ''}`
      }, TYPE_MAP.maternal_weight)
    )

    const fetal = storage.getFetalWeights().slice(0, 100).map((f) =>
      Object.assign({
        id: f.id,
        type: 'fetal_weight',
        datetime: f.date,
        date: f.date,
        summary: `预估 ${f.grams}g（${(f.grams / 500).toFixed(1)}斤）`
      }, TYPE_MAP.fetal_weight)
    )

    const items = [...kicks, ...contractions, ...weights, ...fetal].sort(
      (a, b) => (a.datetime < b.datetime ? 1 : -1)
    )

    const filteredItems = this.applyFilter(items, this.data.filter)
    const emptyHint = this.getEmptyHint(this.data.filter, items.length)
    const hasMore = filteredItems.length > this.data.displayCount

    this.setData({ items, filteredItems, emptyHint, hasMore })
  },

  loadMore() {
    const displayCount = this.data.displayCount + 30
    this.setData({
      displayCount,
      hasMore: this.data.filteredItems.length > displayCount
    })
  },

  getEmptyHint(filter, totalCount) {
    if (filter !== 'all' && totalCount > 0) {
      const labels = {
        kick: '胎动',
        contraction: '宫缩',
        maternal_weight: '体重',
        fetal_weight: '胎儿体重'
      }
      return `其他分类有记录，${labels[filter] || '当前分类'}暂无`
    }
    if (filter !== 'all') {
      const labels = {
        kick: '数胎动',
        contraction: '数宫缩',
        maternal_weight: '记体重',
        fetal_weight: '估胎儿体重'
      }
      return `还没有${labels[filter] || ''}记录，去试试吧`
    }
    return ''
  },

  applyFilter(items, filter) {
    if (filter === 'all') return items
    return items.filter((item) => item.type === filter)
  },

  setFilter(e) {
    const filter = e.currentTarget.dataset.filter
    this.updateFilter(filter)
  },

  updateFilter(filter) {
    const filteredItems = this.applyFilter(this.data.items, filter)
    const emptyHint = this.getEmptyHint(filter, this.data.items.length)
    this.setData({ filter, filteredItems, emptyHint })
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  },

  goKick() {
    wx.navigateTo({ url: '/pages/kick/index' })
  },

  goTools() {
    wx.switchTab({ url: '/pages/tools/tools' })
  },

  resetFilter() {
    this.updateFilter('all')
  }
})
