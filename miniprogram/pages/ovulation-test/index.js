const storage = require('../../utils/storage')
const { getCycleInfo } = require('../../utils/cycle')
const { formatDate, formatTime } = require('../../utils/date')

const RESULTS = [
  { key: 'negative', label: '阴性', desc: '未到排卵期', color: '#9E9E9E' },
  { key: 'weak', label: '弱阳', desc: 'LH 上升中', color: '#FFB74D' },
  { key: 'strong', label: '强阳', desc: '24~48h 内排卵', color: '#EF5350' },
  { key: 'fading', label: '转弱', desc: '可能已排卵', color: '#80CBC4' }
]

Page({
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
      confirmColor: '#EF5350',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteOvulationTest(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.onShow()
      }
    })
  }
})
