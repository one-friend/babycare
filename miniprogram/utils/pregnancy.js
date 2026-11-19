const { diffDays, addDays, formatDate, parseDate, parseDateTime } = require('./date')

// 人生阶段：备孕 → 孕期 → 产后
const STAGES = {
  preconception: '备孕中',
  pregnant: '怀孕中',
  postpartum: '已生产'
}

const DEFAULT_CYCLE_LENGTH = 28
const DEFAULT_PERIOD_LENGTH = 5

const BABY_SIZE_BY_WEEK = [
  { week: 4, emoji: '🌱', desc: '罂粟种子大小' },
  { week: 8, emoji: '🫐', desc: '蓝莓大小' },
  { week: 12, emoji: '🍋', desc: '李子大小' },
  { week: 16, emoji: '🥑', desc: '牛油果大小' },
  { week: 20, emoji: '🍌', desc: '香蕉大小' },
  { week: 24, emoji: '🌽', desc: '玉米大小' },
  { week: 28, emoji: '🍆', desc: '茄子大小' },
  { week: 32, emoji: '🍈', desc: '哈密瓜大小' },
  { week: 36, emoji: '🥬', desc: '大白菜大小' },
  { week: 40, emoji: '🎃', desc: '小南瓜大小' }
]

function getLMP(dueDate) {
  if (!dueDate) return null
  const base = dueDate instanceof Date ? dueDate : (parseDate(dueDate) || parseDateTime(dueDate))
  if (!base) return null
  return addDays(base, -280)
}

function getGestationalInfo(dueDate, today) {
  if (!dueDate) {
    return {
      weeks: 0,
      days: 0,
      totalDays: 0,
      progress: 0,
      daysLeft: 0,
      label: '请先设置预产期',
      trimester: 1
    }
  }

  const now = today || new Date()
  const lmp = getLMP(dueDate)
  const totalDays = Math.max(0, Math.min(280, diffDays(lmp, now)))
  const weeks = Math.floor(totalDays / 7)
  const days = totalDays % 7
  const daysLeft = Math.max(0, diffDays(now, dueDate))
  const progress = Math.min(100, Math.round((totalDays / 280) * 100))

  let trimester = 1
  if (weeks >= 28) trimester = 3
  else if (weeks >= 14) trimester = 2

  return {
    weeks,
    days,
    totalDays,
    progress,
    daysLeft,
    label: `孕 ${weeks} 周 + ${days} 天`,
    trimester
  }
}

function getBabySize(weeks) {
  let result = BABY_SIZE_BY_WEEK[0]
  BABY_SIZE_BY_WEEK.forEach((item) => {
    if (weeks >= item.week) result = item
  })
  return result
}

function getDefaultProfile(stage) {
  const base = {
    stage: stage || 'preconception',
    createdAt: formatDate(new Date())
  }
  if (base.stage === 'pregnant') {
    // 预产期必须由用户填写，不预置虚构日期（否则首页会凭空显示孕周）
    return {
      ...base,
      dueDate: '',
      height: 165,
      preWeight: 55,
      province: '北京'
    }
  }
  // 默认备孕档案：周期参数取常见值，末次月经留空由用户填写
  return {
    ...base,
    lastPeriodDate: '',
    cycleLength: DEFAULT_CYCLE_LENGTH,
    periodLength: DEFAULT_PERIOD_LENGTH
  }
}

module.exports = {
  STAGES,
  DEFAULT_CYCLE_LENGTH,
  DEFAULT_PERIOD_LENGTH,
  BABY_SIZE_BY_WEEK,
  getLMP,
  getGestationalInfo,
  getBabySize,
  getDefaultProfile
}
