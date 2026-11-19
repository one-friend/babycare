const { FEATURES } = require('../../utils/features')
const storage = require('../../utils/storage')
const { getCycleInfo, getDayType } = require('../../utils/cycle')
const { formatDate, parseDate, addDays, diffDays } = require('../../utils/date')

Page({
  onLoad() {
    // 备孕入口暂不开放：即使通过历史记录/直接路径进入也引导回工具页
    if (!FEATURES.preconception) {
      wx.showToast({ title: '备孕功能暂未开放', icon: 'none' })
      setTimeout(() => wx.switchTab({ url: '/pages/tools/tools' }), 600)
    }
  },

  data: {
    today: '',
    info: {},
    cycles: [],
    // 日历
    calYear: 0,
    calMonth: 0,
    calTitle: '',
    calendarDays: [],
    weekHeaders: ['一', '二', '三', '四', '五', '六', '日'],
    // 记录表单
    startDate: '',
    endDate: '',
    periodOngoing: false,
    history: []
  },

  onShow() {
    this.loadAll()
  },

  loadAll() {
    const today = formatDate(new Date())
    const profile = storage.getProfile() || {}
    const cycles = storage.getCycles()
    const info = getCycleInfo(cycles, profile)

    const latest = cycles[0]
    const periodOngoing = !!(latest && !latest.endDate && latest.startDate <= today)

    const history = cycles.slice(0, 12).map((c, idx) => {
      const days = c.endDate
        ? diffDays(parseDate(c.startDate), parseDate(c.endDate)) + 1
        : null
      // 与上一次月经开始的间隔 = 周期长度
      const prev = cycles[idx + 1]
      const gap = prev
        ? diffDays(parseDate(prev.startDate), parseDate(c.startDate))
        : null
      return Object.assign({}, c, {
        periodDays: days,
        cycleGap: gap && gap >= 15 && gap <= 60 ? gap : null
      })
    })

    const now = new Date()
    this.setData(
      {
        today,
        info,
        cycles,
        history,
        periodOngoing,
        startDate: this.data.startDate || today,
        calYear: this.data.calYear || now.getFullYear(),
        calMonth: this.data.calMonth || now.getMonth() + 1
      },
      () => this.buildCalendar()
    )
  },

  // ---------- 日历 ----------

  buildCalendar() {
    const { calYear, calMonth, cycles, info, today } = this.data
    const first = new Date(calYear, calMonth - 1, 1)
    // 周一为一周起始
    const lead = (first.getDay() + 6) % 7
    const days = []
    for (let i = 0; i < 42; i += 1) {
      const d = addDays(first, i - lead)
      const dateStr = formatDate(d)
      const inMonth = d.getMonth() === calMonth - 1
      const type = inMonth ? getDayType(dateStr, cycles, info) : null
      days.push({
        date: dateStr,
        day: d.getDate(),
        inMonth,
        type,
        isToday: dateStr === today
      })
    }
    this.setData({
      calendarDays: days,
      calTitle: `${calYear} 年 ${calMonth} 月`
    })
  },

  prevMonth() {
    let { calYear, calMonth } = this.data
    calMonth -= 1
    if (calMonth < 1) {
      calMonth = 12
      calYear -= 1
    }
    this.setData({ calYear, calMonth }, () => this.buildCalendar())
  },

  nextMonth() {
    let { calYear, calMonth } = this.data
    calMonth += 1
    if (calMonth > 12) {
      calMonth = 1
      calYear += 1
    }
    this.setData({ calYear, calMonth }, () => this.buildCalendar())
  },

  // ---------- 记录月经 ----------

  onDateChange(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  // 快捷：今天月经来了
  markPeriodStart() {
    const { cycles, today, info } = this.data
    const latest = cycles[0]
    if (latest && !latest.endDate) {
      wx.showToast({ title: '上一次经期还未结束', icon: 'none' })
      return
    }
    if (latest && latest.startDate === today) {
      wx.showToast({ title: '今天已记录过', icon: 'none' })
      return
    }
    storage.saveCycle({
      id: storage.generateId(),
      startDate: today,
      endDate: ''
    })
    // 同步档案末次月经，保证预测基准一致
    this.syncLastPeriod(today)
    wx.showToast({ title: '已记录，注意保暖 ❤️', icon: 'none' })
    this.loadAll()
  },

  // 快捷：今天月经结束
  markPeriodEnd() {
    const latest = this.data.cycles[0]
    if (!latest || latest.endDate) return
    storage.saveCycle(Object.assign({}, latest, { endDate: this.data.today }))
    wx.showToast({ title: '已记录' })
    this.loadAll()
  },

  // 手动补录/修改一条经期
  savePeriod() {
    const { startDate, endDate } = this.data
    if (!startDate) {
      wx.showToast({ title: '请选择开始日期', icon: 'none' })
      return
    }
    if (endDate && endDate < startDate) {
      wx.showToast({ title: '结束日期不能早于开始日期', icon: 'none' })
      return
    }
    if (endDate && diffDays(parseDate(startDate), parseDate(endDate)) > 15) {
      wx.showToast({ title: '经期超过 15 天，请确认日期', icon: 'none' })
      return
    }
    storage.saveCycle({
      id: storage.generateId(),
      startDate,
      endDate: endDate || ''
    })
    this.syncLastPeriod(startDate)
    this.setData({ endDate: '' })
    wx.showToast({ title: '已保存' })
    this.loadAll()
  },

  deleteCycle(e) {
    const { id, date } = e.currentTarget.dataset
    wx.showModal({
      title: '删除记录',
      content: `确定删除 ${date} 开始的经期记录吗？`,
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        storage.deleteCycle(id)
        wx.showToast({ title: '已删除', icon: 'none' })
        this.loadAll()
      }
    })
  },

  syncLastPeriod(startDate) {
    const profile = storage.getProfile()
    if (!profile) return
    const current = this.data.info.lastPeriodStart
    if (!current || startDate >= current) {
      storage.saveProfile(Object.assign({}, profile, { lastPeriodDate: startDate }))
    }
  },

  // ---------- 一键转孕期 ----------

  confirmPregnant() {
    const { info } = this.data
    const lmpText = info.lastPeriodStart || '未记录'
    wx.showModal({
      title: '确认怀孕 🎉',
      content: `将按末次月经 ${lmpText} 推算预产期并切换到孕期模式，历史经期记录会保留。`,
      confirmText: '进入孕期',
      confirmColor: '#3C7A66',
      success: (res) => {
        if (!res.confirm) return
        if (!info.lastPeriodStart) {
          wx.showToast({ title: '请先记录末次月经', icon: 'none' })
          return
        }
        const dueDate = formatDate(addDays(parseDate(info.lastPeriodStart), 280))
        const old = storage.getProfile() || {}
        storage.saveProfile(
          Object.assign(
            {
              stage: 'pregnant',
              height: 165,
              preWeight: 55,
              province: '北京',
              createdAt: formatDate(new Date())
            },
            old,
            { stage: 'pregnant', dueDate }
          )
        )
        getApp().refreshProfile()
        wx.showToast({ title: '恭喜！已切换孕期模式' })
        setTimeout(() => wx.switchTab({ url: '/pages/index/index' }), 800)
      }
    })
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  }
})
