const storage = require('../../utils/storage')
const { getKickStatus } = require('../../utils/formulas')
const { getGestationalInfo } = require('../../utils/pregnancy')
const { parseDate } = require('../../utils/date')
const { getPendingRecord } = require('../kick/session')

Page({
  data: {
    record: null,
    status: {},
    chartData: [],
    chartLabels: []
  },

  onLoad() {
    try {
      // 从全局变量获取数据（不再通过 URL 传递）
      const record = getPendingRecord()
      if (!record) {
        wx.showToast({ title: '数据异常', icon: 'none' })
        setTimeout(() => wx.navigateBack(), 1000)
        return
      }

      const status = getKickStatus(record.count, record.mode, record.duration)
      const history = storage.getKicks().slice(0, 6).reverse()
      const chartData = [...history.map((h) => h.count), record.count]
      const chartLabels = [...history.map((h) => h.date.slice(5)), '本次']

      this.setData({ record, status, chartData, chartLabels })
    } catch (e) {
      console.error('kick result load error', e)
      wx.showToast({ title: '数据加载失败', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1000)
    }
  },

  save() {
    const profile = storage.getProfile()
    let gestationalWeek = 0
    if (profile && profile.dueDate) {
      gestationalWeek = getGestationalInfo(parseDate(profile.dueDate)).weeks
    }
    storage.saveKick({ ...this.data.record, gestationalWeek })

    if (this.data.status.level === 'danger') {
      wx.showModal({
        title: '温馨提示',
        content: '本次胎动偏少，建议联系医生进一步检查。',
        showCancel: false
      })
    } else {
      wx.showToast({ title: '已保存' })
    }

    setTimeout(() => wx.navigateBack({ delta: 2 }), 800)
  }
})
