const storage = require('../../utils/storage')
const { analyzeContractions } = require('../../utils/formulas')

Page({
  data: {
    sessions: [],
    analysis: {},
    intervalData: [],
    durationData: []
  },

  onShow() {
    const sessions = storage.getContractions()
    const allRecords = sessions.flatMap((s) => s.records)
    const analysis = analyzeContractions(allRecords)
    const displaySessions = sessions.slice(0, 5).map((s) => ({
      ...s,
      records: s.records.map((r) => ({
        ...r,
        timeShort: r.startTime.slice(11, 16),
        intervalMin: r.intervalSec ? Math.round(r.intervalSec / 60) : null
      }))
    }))

    this.setData({
      sessions: displaySessions,
      analysis,
      intervalData: (analysis.intervals || []).slice(-8),
      durationData: (analysis.durations || []).slice(-8)
    })
  },

  startSession() {
    wx.navigateTo({ url: '/pages/contraction/session' })
  }
})
