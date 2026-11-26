const { TOOL_GROUPS } = require('../../utils/constants')
const { ENABLED_STAGES } = require('../../utils/features')
const storage = require('../../utils/storage')

// 档案阶段 → 工具分组（备孕入口由 features.js 统一关闭）
const STAGE_GROUP = {
  pregnant: 'pregnancy',
  postpartum: 'postpartum'
}

const TOOL_COUNT = TOOL_GROUPS.reduce((n, g) => n + g.tools.length, 0)

Page({
  data: {
    groups: [],
    toolCount: TOOL_COUNT,
    currentTitle: ''
  },

  onShow() {
    const profile = storage.getProfile()
    const stage =
      profile && ENABLED_STAGES.indexOf(profile.stage) !== -1 ? profile.stage : 'pregnant'
    const currentGroup = STAGE_GROUP[stage]
    // 当前阶段分组置顶并展开，其余折叠；空分组不展示
    const groups = TOOL_GROUPS.filter((g) => g.tools.length)
      .map((g) =>
        Object.assign({}, g, {
          isCurrent: g.id === currentGroup,
          expanded: g.id === currentGroup
        })
      )
      .sort((a, b) => (a.isCurrent === b.isCurrent ? 0 : a.isCurrent ? -1 : 1))
    const current = groups.find((g) => g.isCurrent)
    this.setData({
      groups,
      toolCount: TOOL_COUNT,
      currentTitle: current ? current.title : ''
    })
  },

  // 云端档案恢复后阶段可能变化（如孕期 -> 产后），重新算当前分组
  onCloudUpdate() {
    this.onShow()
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
