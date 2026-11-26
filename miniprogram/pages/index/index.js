const storage = require('../../utils/storage')
const prefs = require('../../utils/prefs')
const { getGestationalInfo, getBabySize } = require('../../utils/pregnancy')
const { getBabyAge, getTodaySummary, getRecentRecords, getSleepKind, formatMinutes } = require('../../utils/baby')
const { parseDate, parseDateTime, getWeekDates, formatDate, formatTime, formatDateTime } = require('../../utils/date')
const { ENABLED_STAGES } = require('../../utils/features')
const { TOOL_LIST } = require('../../utils/constants')
const { NAME: BRAND_NAME, SLOGAN: BRAND_SLOGAN } = require('../../utils/brand')
const family = require('../../utils/family')
const sync = require('../../utils/sync')

const DUPLICATE_WINDOW_MIN = 5
// parseDateTime 会宽松地忽略尾部非法字符并回退到 00:00，睡眠时长必须先校验时间格式
const VALID_TIME = /^\d{1,2}:\d{2}$/

// 启动过渡：只在本机无档案且云同步开启时出现。
// 必须在 Page() 的 data 初值里算好——等 onLoad 再 setData，首屏已经把
// 引导页渲染出来了，用户就会看到「闪一下设置档案，再跳回首页」。
// 判定只依赖静态配置 + 本地存储，刻意不读 pullSettled：tabBar 页面 JS 会被
// 预加载，模块顶层执行时 sync.init() 未必跑过，闸门状态不可靠；一旦判定为
// false，首屏就直接渲染引导页，过渡层等于没加。
const BOOT_FRAME_MS = 50
// 快速通道可能一百多毫秒就回来，品牌屏「一闪而过」同样会被感知成闪：
// 至少稳定展示这么久，再开始淡出（上限由 5s 超时兜住）
const BOOT_MIN_VISIBLE_MS = 350
const BOOT_FADE_MS = 320
const BOOT_TIMEOUT_MS = 5000
function needBootMask() {
  try {
    const status = sync.getStatus()
    return !!status.enabled && !storage.getProfile()
  } catch (e) {
    return false
  }
}

// 共享空间里最近记录带作者，撤销只对自己记的那一笔开放
function decorateRecent(list) {
  return (list || []).map((item) => {
    const mine = !family.isActive() || !item.authorOpenid ||
      item.authorOpenid === family.getMyOpenid()
    return Object.assign({}, item, {
      canUndo: mine,
      authorLabel: family.isActive() && item.authorOpenid ? storage.authorLabel(item) : ''
    })
  })
}

function duplicateWho(record) {
  if (!family.isActive() || !record || !record.authorOpenid) return ''
  const label = storage.authorLabel(record)
  return label ? label + ' ' : ''
}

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
    brandName: BRAND_NAME,
    brandSlogan: BRAND_SLOGAN,
    bootVisible: needBootMask(),
    bootLeaving: false,
    // 需要启动过渡的这一次，整页禁用 rise-in：底层内容一创建就是最终静止状态。
    // 生命周期内保持不变，移除 class 时动画也不会重新播放。
    skipEnter: needBootMask(),
    hasProfile: false,
    stage: '',
    heroIdentity: '',
    heroHighlight: {},
    heroStatus: '',
    heroMetrics: [],
    quickBar: [],
    justDoneId: '',
    quickToast: { visible: false, text: '', time: '', kind: '', id: '', error: false },
    recentRecords: [],
    stageNotice: '',
    cloudHint: '',
    cloudHintError: false,
    statusBarHeight: 20,
    navTop: 64,
    capsuleRight: 100,
    gestational: {},
    babySize: {},
    babyAge: {},
    feedHint: '',
    onboardingSteps: ONBOARDING_STEPS,
    featurePreviews: FEATURE_PREVIEWS,
    popularTools: TOOL_LIST.slice(0, 4),
    quickActions: [],
    weekSummary: {
      kickDays: 0,
      kickDots: [],
      weightTrend: [],
      weightLabels: [],
      contractionCount24h: 0
    }
  },

  onLoad() {
    this.initNavLayout()
    this._bootStartedAt = Date.now()
    if (this.data.bootVisible) {
      // 兜底：云同步异常（syncFromCloud 直接 reject、广播丢失）时也要放行，
      // 不能让用户永远停在一张启动屏上
      this._bootTimer = setTimeout(() => this.finishBoot(), BOOT_TIMEOUT_MS)
    }
  },

  // 自定义导航：按状态栏高度与系统胶囊实测位置算出头图顶部安全区
  initNavLayout() {
    let statusBarHeight = 20
    let navTop = 64
    let capsuleRight = 100
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      statusBarHeight = win.statusBarHeight || 20
      const menu = wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect()
      if (menu && menu.height && menu.top >= statusBarHeight) {
        const gap = Math.max(0, menu.top - statusBarHeight)
        navTop = Math.round(menu.top + menu.height + gap)
        capsuleRight = Math.max(80, Math.round((win.windowWidth || 375) - menu.left + 12))
      } else {
        navTop = statusBarHeight + 44
      }
    } catch (err) {
      console.warn('读取胶囊布局失败，使用默认安全区', err)
    }
    this.setData({ statusBarHeight, navTop, capsuleRight })
  },

  onShow() {
    // 快速通道可能早于首页进入页面栈就广播完了（getCurrentPages 为空）。
    // 本地档案已落地、或全量回流已结束，都直接收口，不必等 5 秒兜底。
    if (this.data.bootVisible && !this.data.bootLeaving) {
      const status = sync.getStatus()
      if (status.pullSettled || storage.getProfile()) {
        this.finishBoot()
        return
      }
    }
    this.loadData()
  },

  // 云端回流晚于首屏渲染：app.js 合并完成后广播，
  // 先按最终数据重渲染遮罩下的内容，再淡出遮罩；用户只会看到
  // 「品牌启动屏 → 首页」，不会先闪一下「设置档案」。
  onCloudUpdate() {
    if (this.data.bootVisible && !this.data.bootLeaving) {
      this.finishBoot()
    } else {
      this.loadData()
    }
  },

  // 启动遮罩收口。三段顺序不能改：
  // 1) loadData 在遮罩仍不透明时把底层换成最终页面（skipEnter 已禁掉 10 处 rise-in，
  //    节点一创建就是完全不透明的静止状态）；
  // 2) 至少稳定展示 350ms、并留一帧让视图层完成这次重建，再开始淡出——
  //    否则遮罩 opacity 1→0 与内容 0→1 的入场动画会叠在一起，中间出现
  //    半透明糊状画面，就是「闪」；品牌屏一闪而过同样会被感知成闪；
  // 3) 淡出结束才移除遮罩节点。
  finishBoot() {
    if (!this.data.bootVisible || this.data.bootLeaving) return
    if (this._bootTimer) clearTimeout(this._bootTimer)
    if (this._bootFrameTimer) clearTimeout(this._bootFrameTimer)
    this._bootTimer = null
    this.loadData()
    // 「正在从云端恢复…」是遮罩期间的状态，收口后留着会在最终页面上再变一次文字。
    // 全量同步结束会广播重算，届时按真实结果显示。
    this.setData({ cloudHint: '', cloudHintError: false })
    // 至少稳定展示 350ms，且与 loadData 的视图重建之间至少隔一帧。
    // 两个条件取较大值：数据再快也不让品牌屏一闪而过，弱网则由 5s 超时兜底。
    const startedAt = this._bootStartedAt || Date.now()
    const lead = Math.max(BOOT_FRAME_MS, BOOT_MIN_VISIBLE_MS - (Date.now() - startedAt))
    this._bootFrameTimer = setTimeout(() => {
      this.setData({ bootLeaving: true })
      this._bootFadeTimer = setTimeout(() => {
        this.setData({ bootVisible: false, bootLeaving: false })
      }, BOOT_FADE_MS)
    }, lead)
  },

  // 遮罩期间吃掉点击 / 滑动，避免云端数据回来前误点「设置我的档案」
  onBootTap() {},

  onHide() {
    this.dismissQuickToast()
  },

  onUnload() {
    this.dismissQuickToast()
    if (this._bootTimer) clearTimeout(this._bootTimer)
    if (this._bootFrameTimer) clearTimeout(this._bootFrameTimer)
    if (this._bootFadeTimer) clearTimeout(this._bootFadeTimer)
  },

  loadData() {
    try {
      const profile = storage.getProfile()
      const blockedStage = profile && ENABLED_STAGES.indexOf(profile.stage) === -1
      if (!profile || blockedStage || (profile.stage === 'pregnant' && !profile.dueDate)) {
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
        // 清缓存 / 换设备后云端回流晚于首屏渲染，别让用户误以为数据丢了就重设档案
        const cloudStatus = sync.getStatus()
        let cloudHint = ''
        let cloudHintError = false
        if (cloudStatus.enabled) {
          if (!cloudStatus.pullSettled) {
            cloudHint = '正在从云端恢复你的档案与记录，请稍等…'
          } else if (cloudStatus.lastError) {
            cloudHint = '云端数据暂未恢复：到「我的 → 云同步」点一下，能看到是没存上还是没拉取'
            cloudHintError = true
          } else if (cloudStatus.lastSyncAt) {
            // 只给「曾经同步过、这次却没档案」的老用户指路；全新用户不打扰
            cloudHint = '如果之前设过档案，可到「我的 → 云同步」查看云端是否保存'
          }
        }
        this.setData({
          hasProfile: false,
          onboardingSteps: steps,
          cloudHint,
          cloudHintError,
          stageNotice: blockedStage
            ? '检测到旧的备孕档案：备孕功能暂未开放，请重新设置孕期或产后档案。'
            : ''
        })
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
        { id: 'weight', name: '记体重', icon: '⚖️', path: '/pages/maternal-weight/index', highlight: false }
      ]

      const weekSummary = this.buildWeekSummary(profile)
      // 孕期头图：周数降为身份行，把最大字号留给倒计时天数；宝宝大小由下方进度卡唯一呈现
      const daysLeft = gestational.daysLeft
      const heroHighlight = daysLeft > 0
        ? { value: String(daysLeft), unit: '天', desc: '后是预产期' }
        : { value: '预产期', unit: '', desc: '就在今天' }

      this.setData({
        hasProfile: true,
        stage: 'pregnant',
        gestational,
        babySize,
        quickActions,
        weekSummary,
        heroIdentity: gestational.label,
        heroHighlight,
        heroStatus: '',
        heroMetrics: [],
        stageNotice: ''
      })
    } catch (err) {
      console.error('loadData error', err)
      this.setData({ hasProfile: false, onboardingSteps: ONBOARDING_STEPS })
    }
  },

  // 产后（喂养）模式首页（备孕分支由 utils/features.js 屏蔽，恢复时需补回）
  loadPostpartum(profile) {
    const baby = profile.baby || {}
    const babyAge = getBabyAge(baby.birthDate) || {}
    const feedings = storage.getFeedings()
    const diapers = storage.getDiapers()
    const sleeps = storage.getSleeps()
    const summary = getTodaySummary(feedings, diapers, sleeps)
    const sleepOngoing = sleeps.find((s) => !s.endTime) || null

    // 超过设置的喂奶间隔 → 高亮喂奶按钮并提示
    const intervalHours = Number(storage.getSettings().feedingIntervalHours) || 3
    const feedOverdue =
      summary.minutesSinceLastFeed !== null && summary.minutesSinceLastFeed >= intervalHours * 60
    // 上次喂奶可能来自昨天：文案区分「距上次」与「上次在何时」，不再谎称是今天的
    const feedHint =
      summary.minutesSinceLastFeed === null
        ? '还没有喂奶记录'
        : summary.lastFeedIsToday
          ? `距上次喂奶 ${formatMinutes(summary.minutesSinceLastFeed)}`
          : `上次喂奶 ${summary.lastFeedDate} ${summary.lastFeedTime}`

    // 日龄 / 月龄是慢变量（每天只 +1），不再占 68rpx 主标题位：
    // 与月龄、阶段提示合成一行轻量身份信息，把最大字号让给今日总量
    const isSmallAge = !!babyAge.isSmallAge
    const ageMain = isSmallAge ? babyAge.dayLabel : (babyAge.label || '宝宝已出生')
    const ageRef = isSmallAge
      ? (babyAge.months === 0
          ? `距满月还有 ${Math.max(1, 28 - babyAge.days)} 天`
          : babyAge.monthLabel)
      : ''
    const heroIdentity = [ageMain, ageRef, babyAge.stageHint || '记录宝宝每一天的成长']
      .filter(Boolean).join(' · ')

    // 三格只负责「看」：主值只放总量并放大，次数与其余构成收进标签行的小字
    const feedPieces = []
    if (summary.bottleMl > 0) feedPieces.push(summary.bottleMl + ' ml')
    if (summary.breastMin > 0) feedPieces.push(formatMinutes(summary.breastMin))
    if (summary.solidCount > 0) feedPieces.push('辅食 ' + summary.solidCount + ' 次')
    const feedMain = feedPieces.length ? feedPieces[0] : '暂无记录'
    // 只有辅食时主值已写「N 次」，标签行不再重复一遍次数
    const showFeedCount = summary.feedCount > 0 && feedMain.indexOf('次') === -1
    const feedNote = [
      showFeedCount ? summary.feedCount + ' 次' : '',
      feedPieces.length > 1 ? feedPieces.slice(1).join(' · ') : ''
    ].filter(Boolean).join(' · ')
    const diaperNote = [
      summary.wetCount > 0 ? '尿 ' + summary.wetCount : '',
      summary.dirtyCount > 0 ? '便 ' + summary.dirtyCount : ''
    ].filter(Boolean).join(' · ')
    const heroMetrics = [
      {
        icon: '🍼', label: '喂养',
        value: feedMain,
        note: feedNote,
        path: '/pages/feeding/index', highlight: feedOverdue,
        empty: feedPieces.length === 0
      },
      {
        icon: '🧷', label: '尿布',
        value: summary.diaperCount > 0 ? `${summary.diaperCount} 次` : '暂无记录',
        note: diaperNote,
        path: '/pages/diaper/index', highlight: false,
        empty: summary.diaperCount === 0
      },
      {
        icon: '😴', label: '睡眠',
        value: summary.sleepMin > 0
          ? formatMinutes(summary.sleepMin)
          : (sleepOngoing ? '进行中' : '暂无记录'),
        note: summary.sleepMin > 0
          ? `${summary.sleepCount} 段 · 夜间 ${summary.nightText}`
          : (sleepOngoing ? '宝宝正在睡' : ''),
        path: '/pages/sleep/index', highlight: !!sleepOngoing,
        empty: summary.sleepMin === 0 && !sleepOngoing
      }
    ]

    // 一键操作条：圆外只留一行文案——具体值放主行，状态交给图标 / 右上角小点 / 操作后的轻提示
    const template = prefs.getFeedTemplate()
    const quickBar = [
      {
        id: 'feeding', icon: '🍼',
        label: template ? `记 ${template.amountMl} ml` : '去记第一笔',
        highlight: feedOverdue
      },
      { id: 'diaper', icon: '💩', label: '记便便', highlight: false },
      {
        id: 'sleep', icon: sleepOngoing ? '☀️' : '😴',
        label: sleepOngoing ? '宝宝醒了' : '宝宝睡着了',
        highlight: !!sleepOngoing
      }
    ]

    this.setData({
      hasProfile: true,
      stage: 'postpartum',
      babyAge,
      heroIdentity,
      heroHighlight: {},
      heroStatus: feedHint,
      heroMetrics,
      quickBar,
      recentRecords: decorateRecent(getRecentRecords(feedings, diapers, sleeps, 3)),
      stageNotice: ''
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
        const t = parseDateTime(r.startTime)
        if (t && t.getTime() >= dayAgo) contractionCount24h += 1
      })
    })

    return { kickDays, kickDots, weightTrend, weightLabels, contractionCount24h }
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  },

  goTool(e) {
    const { path, tab } = e.currentTarget.dataset
    if (tab) {
      wx.switchTab({ url: path })
    } else {
      wx.navigateTo({ url: path })
    }
  },

  // ---------- 首页一键记录 ----------

  onQuickAction(e) {
    // 极快双击在第一次 setData 前就会连来两次，先用短锁拦住；
    // 更长时间跨度的重复由 confirmDuplicate 的 5 分钟窗口兜底
    if (Date.now() < (this._quickLockUntil || 0)) return
    this._quickLockUntil = Date.now() + 500
    const id = e.currentTarget.dataset.id
    if (id === 'feeding') this.quickFeed()
    else if (id === 'diaper') this.quickDiaper()
    else if (id === 'sleep') this.quickSleep()
  },

  // 5 分钟内出现过同类记录 → 二次确认，防连点 / 误触产生重复
  isWithinMinutes(date, time, minutes, now) {
    const target = parseDateTime(`${date} ${time || '00:00'}`)
    if (!target) return false
    const delta = now.getTime() - target.getTime()
    return delta >= 0 && delta <= minutes * 60 * 1000
  },

  confirmDuplicate(content, commit) {
    wx.showModal({
      title: '可能记重了',
      content,
      confirmText: '再记一笔',
      cancelText: '不用了',
      success: (res) => { if (res.confirm) commit() }
    })
  },

  /* 一键操作的即时反馈：不用系统黑框 toast，改成操作条下方的浅色胶囊。
     写出「记了什么 + 几点」，并就地给一个撤销；3 秒后自动收起。
     最近记录里那条常驻撤销仍在，负责更久之后的纠错。 */
  showQuickFeedback({ actionId, text, undo, error }) {
    const quickToast = {
      visible: true,
      text,
      time: formatTime(new Date()),
      kind: undo ? undo.kind : '',
      id: undo ? undo.id : '',
      error: !!error
    }
    this.setData({ quickToast, justDoneId: error ? '' : (actionId || '') })

    if (this._toastTimer) clearTimeout(this._toastTimer)
    if (this._doneTimer) clearTimeout(this._doneTimer)
    if (!error) {
      if (wx.vibrateShort) wx.vibrateShort({ type: 'light', fail: () => {} })
      if (actionId) {
        this._doneTimer = setTimeout(() => this.setData({ justDoneId: '' }), 1100)
      }
    }
    this._toastTimer = setTimeout(() => {
      this.dismissQuickToast()
    }, error ? 2600 : 3200)
  },

  dismissQuickToast() {
    if (this._toastTimer) clearTimeout(this._toastTimer)
    if (this._doneTimer) clearTimeout(this._doneTimer)
    this._toastTimer = null
    this._doneTimer = null
    // 撤销 / 切页时一并收掉按钮上的 ✓，否则定时器被清后成功态会一直挂着
    const patch = {}
    if (this.data.quickToast.visible) {
      patch.quickToast = Object.assign({}, this.data.quickToast, { visible: false })
    }
    if (this.data.justDoneId) patch.justDoneId = ''
    if (Object.keys(patch).length) this.setData(patch)
  },

  quickFeed() {
    const template = prefs.getFeedTemplate()
    if (!template) {
      wx.navigateTo({ url: '/pages/feeding/index' })
      return
    }
    const now = new Date()
    const duplicate = storage.getFeedings().find((f) =>
      f.type === 'bottle' &&
      Number(f.amountMl) === template.amountMl &&
      this.isWithinMinutes(f.date, f.startTime, DUPLICATE_WINDOW_MIN, now)
    )
    const commit = () => this.commitQuickFeed(template, now)
    if (duplicate) {
      this.confirmDuplicate(`${duplicateWho(duplicate)}${duplicate.startTime} 刚记过 ${template.amountMl} ml，确定再记一笔吗？`, commit)
    } else {
      commit()
    }
  },

  commitQuickFeed(template, now) {
    const id = storage.generateId()
    storage.saveFeeding({
      id,
      type: 'bottle',
      date: formatDate(now),
      startTime: formatTime(now),
      amountMl: template.amountMl,
      milkType: template.milkType,
      source: 'quick'
    })
    this.loadData()
    this.showQuickFeedback({
      actionId: 'feeding',
      text: `已记 ${template.amountMl} ml`,
      undo: { kind: 'feeding', id }
    })
  },

  // 一键「记便便」写的是便便（dirty）：按钮写什么就落什么，不替用户猜性状
  quickDiaper() {
    const now = new Date()
    // 「尿 + 便」也算刚记过便便，避免连点堆出多条便便记录
    const duplicate = storage.getDiapers().find((d) =>
      (d.type === 'dirty' || d.type === 'both') && this.isWithinMinutes(d.date, d.time, DUPLICATE_WINDOW_MIN, now)
    )
    const commit = () => {
      const id = storage.generateId()
      storage.saveDiaper({
        id,
        date: formatDate(now),
        time: formatTime(now),
        type: 'dirty',
        texture: '',
        source: 'quick'
      })
      this.loadData()
      this.showQuickFeedback({
        actionId: 'diaper',
        text: '已记便便',
        undo: { kind: 'diaper', id }
      })
    }
    if (duplicate) {
      this.confirmDuplicate(`${duplicateWho(duplicate)}${duplicate.time} 刚记过一次便便，确定再记一笔吗？`, commit)
    } else {
      commit()
    }
  },

  quickSleep() {
    const ongoing = storage.getSleeps().find((s) => !s.endTime)
    const now = new Date()
    if (ongoing) {
      const start = VALID_TIME.test(String(ongoing.startTime || ''))
        ? parseDateTime(`${ongoing.date} ${ongoing.startTime}`)
        : null
      if (!start || isNaN(start.getTime())) {
        this.showQuickFeedback({ text: '入睡时间无效，请到睡眠页处理', error: true })
        return
      }
      const durationMin = Math.max(1, Math.round((now.getTime() - start.getTime()) / 60000))
      storage.saveSleep(Object.assign({}, ongoing, {
        endTime: formatDateTime(now).slice(11),
        endDate: formatDate(now),
        durationMin
      }))
      this.loadData()
      // 结束是状态切换，按钮自身已变化；不再叠 ✓，也不给撤销（避免撤销把整段睡眠删掉）
      this.showQuickFeedback({ text: `睡了 ${formatMinutes(durationMin)}` })
    } else {
      const id = storage.generateId()
      storage.saveSleep({
        id,
        date: formatDate(now),
        startTime: formatTime(now),
        endTime: '',
        durationMin: 0,
        kind: getSleepKind(formatTime(now))
      })
      this.loadData()
      this.showQuickFeedback({
        text: '开始计时 · 再按一次结束',
        undo: { kind: 'sleep', id }
      })
    }
  },

  // 轻提示条上的撤销：与最近记录共用同一套删除逻辑
  onToastUndo() {
    const { kind, id } = this.data.quickToast
    if (!id) return
    this.undoRecord(kind, id)
    this.dismissQuickToast()
  },

  undoRecord(kind, id) {
    if (!id) return
    // 撤销归属：别人的记录不显示撤销按钮，这里再挡一次伪造的 dataset
    if (family.isActive()) {
      const list = kind === 'feeding' ? storage.getFeedings()
        : kind === 'diaper' ? storage.getDiapers()
          : kind === 'sleep' ? storage.getSleeps() : []
      const target = list.find((item) => item.id === id)
      if (target && target.authorOpenid && target.authorOpenid !== family.getMyOpenid()) {
        wx.showToast({ title: '只能撤销自己记的那一笔', icon: 'none' })
        return
      }
    }
    if (kind === 'feeding') storage.deleteFeeding(id)
    else if (kind === 'diaper') storage.deleteDiaper(id)
    else if (kind === 'sleep') storage.deleteSleep(id)
    this.loadData()
  },

  // 最近记录里的撤销：一键记录的持久纠错兜底
  onUndo(e) {
    const { kind, id } = e.currentTarget.dataset
    if (!id) return
    this.undoRecord(kind, id)
    this.dismissQuickToast()
  }
})
