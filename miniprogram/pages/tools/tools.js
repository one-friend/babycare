const { TOOL_GROUPS } = require('../../utils/constants')
const storage = require('../../utils/storage')

// 档案阶段 → 工具分组
const STAGE_GROUP = {
  preconception: 'preconception',
  pregnant: 'pregnancy',
  postpartum: 'postpartum'
}

Page({
  data: {
    groups: []
  },

  onShow() {
    const profile = storage.getProfile()
    const currentGroup = (profile && STAGE_GROUP[profile.stage]) || 'pregnancy'
    // 当前阶段分组置顶并展开，其余折叠；空分组不展示
    const groups = TOOL_GROUPS.filter((g) => g.tools.length)
      .map((g) =>
        Object.assign({}, g, {
          isCurrent: g.id === currentGroup,
          expanded: g.id === currentGroup
        })
      )
      .sort((a, b) => (a.isCurrent === b.isCurrent ? 0 : a.isCurrent ? -1 : 1))
    this.setData({ groups })
  },

  toggleGroup(e) {
    const id = e.currentTarget.dataset.id
    const groups = this.data.groups.map((g) =>
      g.id === id ? Object.assign({}, g, { expanded: !g.expanded }) : g
    )
    this.setData({ groups })
  },

  goTool(e) {
    wx.navigateTo({ url: e.currentTarget.dataset.path })
  }
})
