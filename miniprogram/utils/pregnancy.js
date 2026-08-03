const { diffDays, addDays, formatDate } = require('./date')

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
  return addDays(dueDate, -280)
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

function getDefaultProfile() {
  const due = addDays(new Date(), 55)
  return {
    dueDate: formatDate(due),
    height: 165,
    preWeight: 55,
    province: '北京',
    createdAt: formatDate(new Date())
  }
}

module.exports = {
  BABY_SIZE_BY_WEEK,
  getLMP,
  getGestationalInfo,
  getBabySize,
  getDefaultProfile
}
