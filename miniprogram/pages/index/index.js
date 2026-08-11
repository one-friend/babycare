const storage = require('../../utils/storage')
const { getGestationalInfo, getBabySize } = require('../../utils/pregnancy')
const { getCycleInfo } = require('../../utils/cycle')
const { getBabyAge, getTodaySummary, formatMinutes } = require('../../utils/baby')
const { parseDate, getWeekDates, formatDate } = require('../../utils/date')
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
    stage: '',
    gestational: {},
    babySize: {},
    cycleInfo: {},
    babyAge: {},
    baby: {},
    summary: {},
    feedHint: '',
    feedOverdue: false,
    folateHint: false,
    onboardingSteps: ONBOARDING_STEPS,
    featurePreviews: FEATURE_PREVIEWS,
    popularTools: TOOL_LIST.slice(0, 4),
    toolCount: TOOL_LIST.length,
    quickActions: [],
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
      if (!profile || (profile.stage === 'pregnant' && !profile.dueDate)) {
        const hasRecords =
          storage.getKicks().length > 0 ||
          storage.getMaternalWeights().length > 0 ||
          storage.getCycles().length > 0 ||
          !!storage.getHospitalBag()
        const steps = ONBOARDING_STEPS.map((s) => {
          if (s.step === 1) return Object.assign({}, s, { done: false })
          if (s.step === 2) return Object.assign({}, s, { done: hasRecords })
          return Object.assign({}, s, { done: false })
        })
        this.setData({ hasProfile: false, onboardingSteps: steps })
        return
      }

      if (profile.stage === 'preconception') {
        this.loadPreconception(profile)
        return
      }

      if (profile.stage === 'postpartum') {
        this.loadPostpartum(profile)
        return
      }

      const dueDate = parseDate(profile.dueDate)
      const gestational = getGestationalInfo(dueDate)
      const babySize = getBabySize(gestational.weeks)
      const hour = new Date().getHours()

      const quickActions = [
        { id: 'kick', name: '数胎动', icon: '👣', path: '/pages/kick/index', highlight: hour >= 9 && hour <= 11 },
        { id: 'contraction', name: '数宫缩', icon: '⏱', path: '/pages/contraction/index', highlight: gestational.weeks >= 37 },
        { id: 'weight', name: '记体重', icon: '⚖️', path: '/pages/maternal-weight/index', highlight: false },
        { id: 'more', name: '全部工具', icon: '🧰', path: '/pages/tools/tools', tab: true, highlight: false }
      ]

      const weekSummary = this.buildWeekSummary(profile)

      this.setData({
        hasProfile: true,
        stage: 'pregnant',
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

  // 备孕模式首页
  loadPreconception(profile) {
    const cycles = storage.getCycles()
    const cycleInfo = getCycleInfo(cycles, profile)

    const quickActions = [
      {
        id: 'cycle',
        name: '周期日历',
        icon: '🗓',
        path: '/pages/cycle/index',
        highlight: cycleInfo.isFertileToday || cycleInfo.isOvulationToday
      },
      { id: 'bbt', name: '记体温', icon: '🌡', path: '/pages/bbt/index', highlight: false },
      {
        id: 'checklist',
        name: '备孕清单',
        icon: '✅',
        path: '/pages/preconception-checklist/index',
        highlight: false
      },
      { id: 'more', name: '全部工具', icon: '🧰', path: '/pages/tools/tools', tab: true, highlight: false }
    ]

    // 已开始叶酸打卡但今天还没打 → 首页提醒
    const preconception = storage.getPreconception()
    const todayStr = formatDate(new Date())
    const folateHint =
      preconception &&
      preconception.folateDates &&
      preconception.folateDates.length > 0 &&
      !preconception.folateDates.includes(todayStr)

    this.setData({
      hasProfile: true,
      stage: 'preconception',
      cycleInfo,
      quickActions,
      folateHint: !!folateHint
    })
  },

  // 产后（喂养）模式首页
  loadPostpartum(profile) {
    const baby = profile.baby || {}
    const babyAge = getBabyAge(baby.birthDate) || {}
    const feedings = storage.getFeedings()
    const summary = getTodaySummary(feedings, storage.getDiapers(), storage.getSleeps())

    // 超过设置的喂奶间隔 → 高亮喂奶入口并提示
    const intervalHours = Number(storage.getSettings().feedingIntervalHours) || 3
    const feedOverdue =
      summary.minutesSinceLastFeed !== null && summary.minutesSinceLastFeed >= intervalHours * 60
    const feedHint =
      summary.minutesSinceLastFeed === null
        ? '今天还没有喂奶记录'
        : `距上次喂奶 ${formatMinutes(summary.minutesSinceLastFeed)}`

    const quickActions = [
      { id: 'feeding', name: '记喂养', icon: '🍼', path: '/pages/feeding/index', highlight: feedOverdue },
      { id: 'diaper', name: '记尿布', icon: '🧷', path: '/pages/diaper/index', highlight: false },
      {
        id: 'sleep',
        name: '记睡眠',
        icon: '😴',
        path: '/pages/sleep/index',
        highlight: !!storage.getSleeps().find((s) => !s.endTime)
      },
      { id: 'more', name: '全部工具', icon: '🧰', path: '/pages/tools/tools', tab: true, highlight: false }
    ]

    this.setData({
      hasProfile: true,
      stage: 'postpartum',
      babyAge,
      baby,
      summary,
      feedHint,
      feedOverdue,
      quickActions
    })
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

  goCycle() {
    wx.navigateTo({ url: '/pages/cycle/index' })
  },

  goChecklist() {
    wx.navigateTo({ url: '/pages/preconception-checklist/index' })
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
