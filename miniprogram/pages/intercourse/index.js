const storage = require('../../utils/storage')
const { getCycleInfo } = require('../../utils/cycle')
const { formatDate, parseDate, diffDays } = require('../../utils/date')

Page({
  data: {
    today: '',
    recordDate: '',
    records: [],
    info: {},
    fertileText: '',
    isFertileSelected: false,
    hasToday: false
  },

  onShow() {
    const today = formatDate(new Date())
    const profile = storage.getProfile() || {}
    const info = getCycleInfo(storage.getCycles(), profile)
    const recordDate = this.data.recordDate || today

    const fertileStart = info.hasData ? parseDate(info.fertileStart) : null
    const fertileEnd = info.hasData ? parseDate(info.fertileEnd) : null
    const inFertile = (dateStr) =>
      fertileStart &&
      diffDays(fertileStart, parseDate(dateStr)) >= 0 &&
      diffDays(parseDate(dateStr), fertileEnd) >= 0

    const records = storage.getIntercourse().slice(0, 60).map((r) =>
      Object.assign({}, r, {
        inFertile: inFertile(r.date),
        isOvulationDay: info.hasData && r.date === info.ovulationDate
      })
    )

    this.setData({
      today,
      recordDate,
      records,
      info,
      fertileText: info.hasData ? `${info.fertileStart} ~ ${info.fertileEnd}` : '',
      isFertileSelected: inFertile(recordDate),
      hasToday: records.some((r) => r.date === today)
    })
  },

  onDateChange(e) {
    this.setData({ recordDate: e.detail.value }, () => this.onShow())
  },

  save() {
    const { recordDate, records } = this.data
    if (!recordDate) {
      wx.showToast({ title: '请选择日期', icon: 'none' })
      return
    }
    const isUpdate = records.some((r) => r.date === recordDate)
    storage.saveIntercourse({
      id: storage.generateId(),
      date: recordDate
    })
    wx.showToast({ title: isUpdate ? '已更新' : '已记录 ❤️', icon: 'none' })
    this.onShow()
  },

  deleteRecord(e) {
    const { id, date } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${date} 的记录吗？`,
      confirmColor: '#EF5350',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteIntercourse(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.onShow()
      }
    })
  }
})
