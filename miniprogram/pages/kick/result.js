const storage = require('../../utils/storage')
const { getKickStatus } = require('../../utils/formulas')
const { getGestationalInfo } = require('../../utils/pregnancy')
const { parseDate } = require('../../utils/date')
const kickPending = require('../../utils/kick-pending')

Page({
  data: {
    record: null,
    status: {},
    chartData: [],
    chartLabels: [],
    notFound: false
  },

  onLoad() {
    // 从独立中转模块取一次（取出即清空），二次进入不会拿到旧数据
    const record = kickPending.take()
    if (!record) {
      this.setData({ notFound: true })
      wx.showModal({
        title: '记录已失效',
        content: '本次胎动记录已失效，请返回首页重新开始计数。',
        confirmText: '返回首页',
        showCancel: false,
        success: () => this.goHome()
      })
      return
    }

    try {
      const status = getKickStatus(record.count, record.mode, record.duration)
      const history = storage.getKicks().slice(0, 6).reverse()
      const chartData = [...history.map((h) => h.count), record.count]
      const chartLabels = [...history.map((h) => h.date.slice(5)), '本次']

      this.setData({ record, status, chartData, chartLabels })
    } catch (e) {
      console.error('kick result load error', e)
      wx.showModal({
        title: '暂时无法展示',
        content: '本次记录读取出错，请返回首页重试。',
        confirmText: '返回首页',
        showCancel: false,
        success: () => this.goHome()
      })
    }
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  save() {
    // 空态下不渲染结果，这里做兜底，避免对 null 展开
    if (!this.data.record) {
      this.goHome()
      return
    }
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
