const storage = require('../../utils/storage')
const { MILESTONE_LIST } = require('../../utils/constants')
const { getBabyAge } = require('../../utils/baby')
const { formatDate } = require('../../utils/date')

Page({
  data: {
    items: [],
    doneCount: 0,
    ageLabel: ''
  },

  onShow() {
    this.loadItems()
  },

  loadItems() {
    const profile = storage.getProfile() || {}
    const baby = profile.baby || {}
    const records = storage.getMilestones().records || {}
    const age = baby.birthDate ? getBabyAge(baby.birthDate) : null

    const items = MILESTONE_LIST.map((m) =>
      Object.assign({}, m, {
        doneDate: records[m.id] || ''
      })
    )

    this.setData({
      items,
      doneCount: items.filter((i) => i.doneDate).length,
      ageLabel: age ? age.label : ''
    })
  },

  toggleItem(e) {
    const { id, name, done } = e.currentTarget.dataset
    const data = storage.getMilestones()
    if (!data.records) data.records = {}

    if (done) {
      wx.showModal({
        title: '取消打卡',
        content: `确定取消「${name}」的里程碑记录吗？`,
        confirmColor: '#C45B53',
        success: (res) => {
          if (!res.confirm) return
          delete data.records[id]
          storage.saveMilestones(data)
          this.loadItems()
        }
      })
      return
    }

    wx.showModal({
      title: `🎉 ${name}`,
      content: '宝宝达成这个里程碑了吗？将记录为今天。',
      confirmText: '达成了',
      confirmColor: '#D3905E',
      success: (res) => {
        if (!res.confirm) return
        data.records[id] = formatDate(new Date())
        storage.saveMilestones(data)
        wx.showToast({ title: '已记录这个瞬间 🌟', icon: 'none' })
        this.loadItems()
      }
    })
  }
})
