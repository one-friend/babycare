const storage = require('../../utils/storage')
const { MILESTONE_LIST } = require('../../utils/constants')
const { isToolEnabled } = require('../../utils/features')
const vaccineUtil = require('../../utils/vaccine')

const INITIAL_DISPLAY_COUNT = 50
const LOAD_MORE_STEP = 30

// 备孕阶段由 utils/features.js 屏蔽：历史备孕记录既不提供筛选项，也不混入时间轴
const BLOCKED_TYPES = ['period', 'bbt', 'ovulation_test', 'intercourse']
// 胎儿体重入口隐藏后不再提供专属筛选；历史估重记录仍留在「全部」里可见
const SHOW_FETAL_WEIGHT_FILTER = isToolEnabled('fetal-weight')

const TYPE_MAP = {
  kick: { icon: '👣', title: '胎动记录', color: '#3C7A66' },
  contraction: { icon: '⏱', title: '宫缩记录', color: '#6E9E8B' },
  maternal_weight: { icon: '⚖️', title: '体重记录', color: '#7C93B8' },
  fetal_weight: { icon: '📊', title: '胎儿体重', color: '#D3905E' },
  period: { icon: '🩸', title: '月经记录', color: '#C48B7F' },
  bbt: { icon: '🌡', title: '基础体温', color: '#D3905E' },
  ovulation_test: { icon: '🧪', title: '排卵试纸', color: '#7C93B8' },
  intercourse: { icon: '💑', title: '同房记录', color: '#C48B7F' },
  feeding: { icon: '🍼', title: '喂养记录', color: '#3C7A66' },
  diaper: { icon: '🧷', title: '尿布记录', color: '#7C93B8' },
  sleep: { icon: '😴', title: '睡眠记录', color: '#7C93B8' },
  growth: { icon: '📈', title: '生长记录', color: '#7FA27C' },
  vaccine: { icon: '💉', title: '疫苗接种', color: '#3C7A66' },
  milestone: { icon: '🌟', title: '里程碑', color: '#D3905E' }
}

const OVULATION_LABELS = {
  negative: '阴性',
  weak: '弱阳',
  strong: '强阳',
  fading: '转弱'
}

const FEEDING_SUMMARY = {
  breast: (f) => `母乳 左${f.leftMin || 0}分 右${f.rightMin || 0}分`,
  bottle: (f) => {
    const labels = { breastmilk: '母乳', formula: '奶粉', mixed: '混合' }
    return `瓶喂 ${f.amountMl}ml · ${labels[f.milkType] || ''}`
  },
  solid: (f) => `辅食 ${f.food || ''}`
}

const DIAPER_SUMMARY = {
  wet: '尿了',
  dirty: '便便',
  both: '尿 + 便'
}

Page({
  data: {
    items: [],
    filteredItems: [],
    filter: 'all',
    hasProfile: false,
    emptyHint: '',
    displayCount: INITIAL_DISPLAY_COUNT,
    hasMore: false,
    showFetalWeightFilter: SHOW_FETAL_WEIGHT_FILTER
  },

  onShow() {
    const profile = storage.getProfile()
    // 入口隐藏后若用户仍停在「胎儿」筛选，回到「全部」以免出现空列表
    const filter = !SHOW_FETAL_WEIGHT_FILTER && this.data.filter === 'fetal_weight'
      ? 'all'
      : this.data.filter
    this.setData({ hasProfile: !!profile, filter, showFetalWeightFilter: SHOW_FETAL_WEIGHT_FILTER })
    this.loadTimeline()
  },

  // 云端回流完成后由 app.js 广播，重读本地记录
  onCloudUpdate() {
    this.onShow()
  },

  loadTimeline() {
    const kicks = storage.getKicks().slice(0, 100).map((k) =>
      Object.assign({
        id: k.id,
        type: 'kick',
        datetime: `${k.date} ${k.startTime}`,
        date: k.date,
        summary: `有效胎动 ${k.count} 次 · ${k.mode === '12hour' ? '12小时制' : k.duration + '分钟'}`
      }, TYPE_MAP.kick)
    )

    const contractions = storage.getContractions().slice(0, 20).flatMap((session) =>
      session.records.map((r, idx) =>
        Object.assign({
          id: `${session.id}_${idx}`,
          type: 'contraction',
          datetime: r.startTime,
          date: r.startTime.slice(0, 10),
          summary:
            `持续 ${Math.round(r.durationSec / 60)}分${r.durationSec % 60}秒` +
            (r.intervalSec ? ` · 间隔 ${Math.round(r.intervalSec / 60)} 分钟` : '')
        }, TYPE_MAP.contraction)
      )
    )

    const weights = storage.getMaternalWeights().slice(0, 100).map((w) =>
      Object.assign({
        id: w.id,
        type: 'maternal_weight',
        datetime: w.date,
        date: w.date,
        summary: `${w.weight} kg${w.note ? ' · ' + w.note : ''}`
      }, TYPE_MAP.maternal_weight)
    )

    const fetal = storage.getFetalWeights().slice(0, 100).map((f) =>
      Object.assign({
        id: f.id,
        type: 'fetal_weight',
        datetime: f.date,
        date: f.date,
        summary: `预估 ${f.grams}g（${(f.grams / 500).toFixed(1)}斤）`
      }, TYPE_MAP.fetal_weight)
    )

    const periods = storage.getCycles().slice(0, 100).map((c) => {
      const days = c.endDate
        ? ` · ${Math.round((new Date(c.endDate) - new Date(c.startDate)) / 86400000) + 1} 天`
        : ' · 进行中'
      return Object.assign({
        id: c.id,
        type: 'period',
        datetime: c.startDate,
        date: c.startDate,
        summary: `${c.startDate} ~ ${c.endDate || '进行中'}${days}`
      }, TYPE_MAP.period)
    })

    const bbtRecords = storage.getBbt().slice(0, 100).map((r) =>
      Object.assign({
        id: r.id,
        type: 'bbt',
        datetime: r.date,
        date: r.date,
        summary: `${r.temp} ℃`
      }, TYPE_MAP.bbt)
    )

    const tests = storage.getOvulationTests().slice(0, 100).map((r) =>
      Object.assign({
        id: r.id,
        type: 'ovulation_test',
        datetime: `${r.date} ${r.time || ''}`,
        date: r.date,
        summary: OVULATION_LABELS[r.result] || r.result
      }, TYPE_MAP.ovulation_test)
    )

    const intercourse = storage.getIntercourse().slice(0, 100).map((r) =>
      Object.assign({
        id: r.id,
        type: 'intercourse',
        datetime: r.date,
        date: r.date,
        summary: '已记录'
      }, TYPE_MAP.intercourse)
    )

    const feedings = storage.getFeedings().slice(0, 100).map((f) =>
      Object.assign({
        id: f.id,
        type: 'feeding',
        datetime: `${f.date} ${f.startTime || ''}`,
        date: f.date,
        summary: (FEEDING_SUMMARY[f.type] || (() => ''))(f)
      }, TYPE_MAP.feeding)
    )

    const diapers = storage.getDiapers().slice(0, 100).map((d) =>
      Object.assign({
        id: d.id,
        type: 'diaper',
        datetime: `${d.date} ${d.time || ''}`,
        date: d.date,
        summary: DIAPER_SUMMARY[d.type] || ''
      }, TYPE_MAP.diaper)
    )

    const sleeps = storage.getSleeps().slice(0, 100).map((s) =>
      Object.assign({
        id: s.id,
        type: 'sleep',
        datetime: `${s.date} ${s.startTime || ''}`,
        date: s.date,
        summary: s.endTime
          ? `${s.startTime} ~ ${s.endTime} · ${Math.floor(s.durationMin / 60)}小时${s.durationMin % 60}分`
          : '进行中'
      }, TYPE_MAP.sleep)
    )

    const growth = storage.getGrowth().slice(0, 100).map((g) => {
      const parts = []
      if (g.weight) parts.push(`${g.weight}kg`)
      if (g.height) parts.push(`${g.height}cm`)
      if (g.head) parts.push(`头围${g.head}cm`)
      return Object.assign({
        id: g.id,
        type: 'growth',
        datetime: g.date,
        date: g.date,
        summary: parts.join(' · ')
      }, TYPE_MAP.growth)
    })

    // 疫苗改读 v2 实例清单：名称用打卡时留下的 doneName 快照，
    // 换方案、停用或删掉某一针之后，历史记录仍显示得出正确名字
    const vaccineRecords = vaccineUtil.getTimelineRecords(storage.getVaccines())
    const vaccines = vaccineRecords.map((v) => {
      return Object.assign({
        id: v.id,
        type: 'vaccine',
        datetime: v.date,
        date: v.date,
        summary: v.summary
      }, TYPE_MAP.vaccine)
    })

    const milestoneRecords = storage.getMilestones().records || {}
    const milestones = Object.keys(milestoneRecords).map((mid) => {
      const meta = MILESTONE_LIST.find((m) => m.id === mid) || {}
      return Object.assign({
        id: `mil_${mid}`,
        type: 'milestone',
        datetime: milestoneRecords[mid],
        date: milestoneRecords[mid],
        summary: `宝宝会${meta.name || mid}了`
      }, TYPE_MAP.milestone)
    })

    const items = [
      ...kicks,
      ...contractions,
      ...weights,
      ...fetal,
      ...periods,
      ...bbtRecords,
      ...tests,
      ...intercourse,
      ...feedings,
      ...diapers,
      ...sleeps,
      ...growth,
      ...vaccines,
      ...milestones
    ]
      .filter((item) => BLOCKED_TYPES.indexOf(item.type) === -1)
      .sort((a, b) => (a.datetime < b.datetime ? 1 : -1))

    const filteredItems = this.applyFilter(items, this.data.filter)
    const emptyHint = this.getEmptyHint(this.data.filter, items.length)
    const hasMore = filteredItems.length > this.data.displayCount

    this.setData({ items, filteredItems, emptyHint, hasMore })
  },

  loadMore() {
    const displayCount = this.data.displayCount + LOAD_MORE_STEP
    // 基于当前筛选结果集重算 hasMore，避免筛选切换后按钮状态滞后
    const filteredItems = this.applyFilter(this.data.items, this.data.filter)
    this.setData({
      displayCount,
      hasMore: filteredItems.length > displayCount
    })
  },

  getEmptyHint(filter, totalCount) {
    if (filter !== 'all' && totalCount > 0) {
      const labels = {
        kick: '胎动',
        contraction: '宫缩',
        maternal_weight: '体重',
        fetal_weight: '胎儿体重',
        period: '月经',
        bbt: '体温',
        ovulation_test: '试纸',
        intercourse: '同房',
        feeding: '喂养',
        diaper: '尿布',
        sleep: '睡眠',
        growth: '生长',
        vaccine: '疫苗',
        milestone: '里程碑'
      }
      return `其他分类有记录，${labels[filter] || '当前分类'}暂无`
    }
    if (filter !== 'all') {
      const labels = {
        kick: '数胎动',
        contraction: '数宫缩',
        maternal_weight: '记体重',
        fetal_weight: '估胎儿体重',
        period: '记月经',
        bbt: '记体温',
        ovulation_test: '测试纸',
        intercourse: '记同房',
        feeding: '记喂养',
        diaper: '记尿布',
        sleep: '记睡眠',
        growth: '记生长',
        vaccine: '疫苗打卡',
        milestone: '里程碑打卡'
      }
      return `还没有${labels[filter] || ''}记录，去试试吧`
    }
    return ''
  },

  applyFilter(items, filter) {
    if (filter === 'all') return items
    return items.filter((item) => item.type === filter)
  },

  setFilter(e) {
    const filter = e.currentTarget.dataset.filter
    this.updateFilter(filter)
  },

  updateFilter(filter) {
    const filteredItems = this.applyFilter(this.data.items, filter)
    const emptyHint = this.getEmptyHint(filter, this.data.items.length)
    // 切换筛选后回到初始展示条数并重新计算 hasMore
    this.setData({
      filter,
      filteredItems,
      emptyHint,
      displayCount: INITIAL_DISPLAY_COUNT,
      hasMore: filteredItems.length > INITIAL_DISPLAY_COUNT
    })
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  },

  goKick() {
    wx.navigateTo({ url: '/pages/kick/index' })
  },

  goTools() {
    wx.switchTab({ url: '/pages/tools/tools' })
  },

  resetFilter() {
    this.updateFilter('all')
  }
})
