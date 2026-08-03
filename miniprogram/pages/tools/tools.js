const { TOOL_LIST } = require('../../utils/constants')

Page({
  data: {
    tools: TOOL_LIST
  },

  goTool(e) {
    wx.navigateTo({ url: e.currentTarget.dataset.path })
  }
})
