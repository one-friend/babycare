const storage = require('../../utils/storage')
const { VACCINE_SCHEDULE } = require('../../utils/constants')
const { formatDate, parseDate, addMonths, diffDays } = require('../../utils/date')

Page({
  data: {
    hasBaby: false,
    items: [],
    doneCount: 0,
    totalCount: 0,
    nextText: ''
  },

  onShow() {
    this.loadPlan()
  },

  loadPlan() {
    const profile = storage.getProfile() || {}
    const baby = profile.baby || {}
    if (!baby.birthDate) {
      this.setData({ hasBaby: false })
      return
    }

    const today = formatDate(new Date())
    const birth = parseDate(baby.birthDate)
    const records = storage.getVaccines().records || {}

    const items = VACCINE_SCHEDULE.map((v) => {
      const dueDate = formatDate(addMonths(birth, v.ageMonths))
      const doneDate = records[v.id]
      let status = 'future'
      let statusLabel = '未到期'
      if (doneDate) {
        status = 'done'
        statusLabel = '已接种'
      } else if (dueDate < today) {
        status = 'overdue'
        statusLabel = '可接种'
      } else if (diffDays(parseDate(today), parseDate(dueDate)) <= 30) {
        status = 'upcoming'
        statusLabel = '临近'
      }
      return Object.assign({}, v, { dueDate, doneDate: doneDate || '', status, statusLabel })
    })

    // 下一针：最早未接种的
    const next = items.find((i) => i.status !== 'done')
    const nextText = next
      ? `下一针：${next.name}（${next.dose}）· ${next.dueDate}${next.status === 'overdue' ? ' 可接种' : ''}`
      : '🎉 计划内疫苗已全部接种'

    this.setData({
      hasBaby: true,
      items,
      doneCount: items.filter((i) => i.status === 'done').length,
      totalCount: items.length,
      nextText
    })
  },

  toggleItem(e) {
    const { id, status, name, dose } = e.currentTarget.dataset
    const data = storage.getVaccines()
    if (!data.records) data.records = {}

    if (status === 'done') {
      wx.showModal({
        title: '取消接种记录',
        content: `确定取消「${name} ${dose}」的接种记录吗？`,
        confirmColor: '#EF5350',
        success: (res) => {
          if (!res.confirm) return
          delete data.records[id]
          storage.saveVaccines(data)
          this.loadPlan()
        }
      })
      return
    }

    wx.showModal({
      title: '确认接种',
      content: `「${name} ${dose}」今天接种了吗？`,
      confirmText: '已接种',
      confirmColor: '#26A69A',
      success: (res) => {
        if (!res.confirm) return
        data.records[id] = formatDate(new Date())
        storage.saveVaccines(data)
        wx.showToast({ title: '已打卡 💉', icon: 'none' })
        this.loadPlan()
      }
    })
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  }
})
