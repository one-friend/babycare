const { FEATURES } = require('../../utils/features')
const storage = require('../../utils/storage')
const { getCycleInfo } = require('../../utils/cycle')
const { formatDate, formatTime } = require('../../utils/date')

const RESULTS = [
  { key: 'negative', label: '阴性', desc: '未到排卵期', color: '#93A39A' },
  { key: 'weak', label: '弱阳', desc: 'LH 上升中', color: '#D3905E' },
  { key: 'strong', label: '强阳', desc: '24~48h 内排卵', color: '#C45B53' },
  { key: 'fading', label: '转弱', desc: '可能已排卵', color: '#6E9E8B' }
]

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
    results: RESULTS,
    selected: '',
    records: [],
    hint: '',
    predictedOvulation: ''
  },

  onShow() {
    const today = formatDate(new Date())
    const profile = storage.getProfile() || {}
    const info = getCycleInfo(storage.getCycles(), profile)
    const records = storage.getOvulationTests().slice(0, 60).map((r) => {
      const meta = RESULTS.find((x) => x.key === r.result) || RESULTS[0]
      return Object.assign({}, r, { label: meta.label, color: meta.color })
    })

    // 最新一条结果的智能提示
    let hint = ''
    const latest = records[0]
    if (latest) {
      if (latest.result === 'strong') {
        hint = '💡 强阳出现：未来 24~48 小时可能排卵，建议今明两天安排同房'
      } else if (latest.result === 'fading') {
        hint = '💡 强阳转弱：排卵很可能已发生，可补一次同房提高命中率'
      } else if (latest.result === 'weak') {
        hint = '💡 弱阳：LH 正在上升，建议每天固定时间继续测'
      }
    }

    this.setData({
      today,
      records,
      hint,
      predictedOvulation: info.hasData ? info.ovulationDate : '',
      selected: ''
    })
  },

  selectResult(e) {
    this.setData({ selected: e.currentTarget.dataset.key })
  },

  save() {
    if (!this.data.selected) {
      wx.showToast({ title: '请选择试纸结果', icon: 'none' })
      return
    }
    const now = new Date()
    storage.saveOvulationTest({
      id: storage.generateId(),
      date: formatDate(now),
      time: formatTime(now),
      result: this.data.selected
    })
    wx.showToast({ title: '已记录' })
    this.onShow()
  },

  deleteRecord(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: '确定删除这条试纸记录吗？',
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteOvulationTest(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.onShow()
      }
    })
  }
})
