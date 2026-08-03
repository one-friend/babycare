const storage = require('../../utils/storage')
const { getGestationalInfo, getBabySize } = require('../../utils/pregnancy')
const { parseDate, getWeekDates } = require('../../utils/date')
const { TOOL_LIST } = require('../../utils/constants')

const ONBOARDING_STEPS = [
  { step: 1, title: '设置档案', desc: '填写预产期、身高、体重', icon: '📋', done: false },
  { step: 2, title: '开始记录', desc: '数胎动、记体重、备待产包', icon: '✏️', done: false },
  { step: 3, title: '查看趋势', desc: '图表追踪，一目了然', icon: '📈', done: false }
]

const FEATURE_PREVIEWS = [
  { icon: '👣', title: '数胎动', desc: '实时计数 + 7日趋势' },
  { icon: '⚖️', title: '体重曲线', desc: '增重是否在合理范围' },
  { icon: '📅', title: '孕周倒计时', desc: '进度环 + 宝宝大小类比' }
]

Page({
  data: {
    hasProfile: false,
    gestational: {},
    babySize: {},
    onboardingSteps: ONBOARDING_STEPS,
    featurePreviews: FEATURE_PREVIEWS,
    popularTools: TOOL_LIST.slice(0, 4),
    toolCount: TOOL_LIST.length,
    quickActions: [
      { id: 'kick', name: '数胎动', icon: '👣', path: '/pages/kick/index', highlight: false },
      { id: 'contraction', name: '数宫缩', icon: '⏱', path: '/pages/contraction/index', highlight: false },
      { id: 'weight', name: '记体重', icon: '⚖️', path: '/pages/maternal-weight/index', highlight: false },
      { id: 'more', name: '全部工具', icon: '🧰', path: '/pages/tools/tools', tab: true, highlight: false }
    ],
    weekSummary: {
      kickDays: 0,
      kickDots: [],
      weightTrend: [],
      weightLabels: [],
      contractionCount24h: 0
    }
  },

  onShow() {
    this.loadData()
  },

  loadData() {
    try {
      const profile = storage.getProfile()
      if (!profile || !profile.dueDate) {
        const hasRecords =
          storage.getKicks().length > 0 ||
          storage.getMaternalWeights().length > 0 ||
          !!storage.getHospitalBag()
        const steps = ONBOARDING_STEPS.map((s) => {
          if (s.step === 1) return Object.assign({}, s, { done: false })
          if (s.step === 2) return Object.assign({}, s, { done: hasRecords })
          return Object.assign({}, s, { done: false })
        })
        this.setData({ hasProfile: false, onboardingSteps: steps })
        return
      }

      const dueDate = parseDate(profile.dueDate)
      const gestational = getGestationalInfo(dueDate)
      const babySize = getBabySize(gestational.weeks)
      const hour = new Date().getHours()

      const quickActions = this.data.quickActions.map((item) => {
        let highlight = false
        if (item.id === 'kick' && hour >= 9 && hour <= 11) highlight = true
        if (item.id === 'contraction' && gestational.weeks >= 37) highlight = true
        return Object.assign({}, item, { highlight })
      })

      const weekSummary = this.buildWeekSummary(profile)

      this.setData({
        hasProfile: true,
        gestational,
        babySize,
        quickActions,
        weekSummary,
        dueDate: profile.dueDate
      })
    } catch (err) {
      console.error('loadData error', err)
      this.setData({ hasProfile: false, onboardingSteps: ONBOARDING_STEPS })
    }
  },

  buildWeekSummary(profile) {
    const weekDates = getWeekDates(new Date())
    const kicks = storage.getKicks().slice(0, 30)
    const weights = storage.getMaternalWeights().slice(0, 30)
    const contractions = storage.getContractions().slice(0, 10)

    const kickDates = new Set(kicks.map((k) => k.date))
    const kickDots = weekDates.map((d) => kickDates.has(d))
    const kickDays = kickDots.filter(Boolean).length

    const weekWeights = weekDates
      .map((d) => weights.find((w) => w.date === d))
      .filter(Boolean)
      .reverse()

    const weightTrend = weekWeights.length
      ? weekWeights.map((w) => w.weight)
      : weights.slice(0, 7).reverse().map((w) => w.weight)

    const weightLabels = weekWeights.length
      ? weekWeights.map((w) => w.date.slice(5))
      : weights.slice(0, 7).reverse().map((w) => w.date.slice(5))

    const now = Date.now()
    const dayAgo = now - 24 * 60 * 60 * 1000
    let contractionCount24h = 0
    contractions.forEach((session) => {
      session.records.forEach((r) => {
        if (new Date(r.startTime).getTime() >= dayAgo) contractionCount24h += 1
      })
    })

    return { kickDays, kickDots, weightTrend, weightLabels, contractionCount24h }
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  },

  goToolsTab() {
    wx.switchTab({ url: '/pages/tools/tools' })
  },

  goTool(e) {
    const { path, tab } = e.currentTarget.dataset
    if (tab) {
      wx.switchTab({ url: path })
    } else {
      wx.navigateTo({ url: path })
    }
  }
})
