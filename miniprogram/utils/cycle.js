const { parseDate, formatDate, addDays, diffDays } = require('./date')
const { DEFAULT_CYCLE_LENGTH, DEFAULT_PERIOD_LENGTH } = require('./pregnancy')

// 阶段标识与文案
const PHASES = {
  period: { key: 'period', label: '经期', color: '#C45B53' },
  follicular: { key: 'follicular', label: '卵泡期', color: '#6E9E8B' },
  fertile: { key: 'fertile', label: '易孕期', color: '#C48B7F' },
  luteal: { key: 'luteal', label: '黄体期', color: '#D3905E' }
}

// 由历史周期记录推算平均周期长度（相邻两次月经开始的间隔），样本不足时用档案/默认值
function getAvgCycleLength(cycles, profile) {
  const starts = (cycles || [])
    .map((c) => c.startDate)
    .filter(Boolean)
    .sort()
  const gaps = []
  for (let i = 1; i < starts.length; i += 1) {
    const gap = diffDays(parseDate(starts[i - 1]), parseDate(starts[i]))
    // 过滤异常间隔（漏记等情况），只取 15~60 天的合理周期
    if (gap >= 15 && gap <= 60) gaps.push(gap)
  }
  if (!gaps.length) {
    const configured = profile && Number(profile.cycleLength)
    return configured >= 20 && configured <= 45 ? configured : DEFAULT_CYCLE_LENGTH
  }
  // 最多取最近 6 个周期求平均
  const recent = gaps.slice(-6)
  const avg = recent.reduce((sum, g) => sum + g, 0) / recent.length
  return Math.round(avg)
}

function getAvgPeriodLength(cycles, profile) {
  const lengths = (cycles || [])
    .filter((c) => c.startDate && c.endDate)
    .map((c) => diffDays(parseDate(c.startDate), parseDate(c.endDate)) + 1)
    .filter((d) => d >= 1 && d <= 15)
  if (!lengths.length) {
    const configured = profile && Number(profile.periodLength)
    return configured >= 2 && configured <= 10 ? configured : DEFAULT_PERIOD_LENGTH
  }
  const recent = lengths.slice(-6)
  return Math.round(recent.reduce((sum, d) => sum + d, 0) / recent.length)
}

// 最近一次月经开始日：优先取周期记录，其次档案里的末次月经
function getLastPeriodStart(cycles, profile) {
  if (cycles && cycles.length && cycles[0].startDate) return cycles[0].startDate
  if (profile && profile.lastPeriodDate) return profile.lastPeriodDate
  return null
}

/**
 * 计算备孕周期全貌
 * @param {Array} cycles 月经记录（按 startDate 倒序）
 * @param {Object} profile 档案（cycleLength / periodLength / lastPeriodDate）
 * @param {Date} today 可选，默认今天
 */
function getCycleInfo(cycles, profile, today) {
  const now = today || new Date()
  const todayStr = formatDate(now)
  const lastStart = getLastPeriodStart(cycles, profile)
  const cycleLength = getAvgCycleLength(cycles, profile)
  const periodLength = getAvgPeriodLength(cycles, profile)

  if (!lastStart) {
    return {
      hasData: false,
      cycleLength,
      periodLength,
      phase: null,
      phaseLabel: '记录末次月经后开始预测',
      today: todayStr
    }
  }

  const lastStartDate = parseDate(lastStart)
  const cycleDay = diffDays(lastStartDate, now) + 1

  // 预测：排卵日 ≈ 下次月经前 14 天；易孕期 = 排卵前 5 天 ~ 排卵后 1 天
  const nextPeriodDate = addDays(lastStartDate, cycleLength)
  const ovulationDate = addDays(nextPeriodDate, -14)
  const fertileStart = addDays(ovulationDate, -5)
  const fertileEnd = addDays(ovulationDate, 1)
  const nextPeriodEnd = addDays(nextPeriodDate, periodLength - 1)

  // 当前所处阶段
  let phase = PHASES.luteal
  if (isPeriodDay(cycles, todayStr, periodLength)) {
    phase = PHASES.period
  } else if (formatDate(ovulationDate) === todayStr ||
    (diffDays(fertileStart, now) >= 0 && diffDays(now, fertileEnd) >= 0)) {
    phase = PHASES.fertile
  } else if (diffDays(now, ovulationDate) > 0) {
    phase = PHASES.follicular
  }

  return {
    hasData: true,
    today: todayStr,
    cycleDay,
    cycleLength,
    periodLength,
    phase: phase.key,
    phaseLabel: phase.label,
    phaseColor: phase.color,
    lastPeriodStart: lastStart,
    ovulationDate: formatDate(ovulationDate),
    fertileStart: formatDate(fertileStart),
    fertileEnd: formatDate(fertileEnd),
    nextPeriodDate: formatDate(nextPeriodDate),
    nextPeriodEnd: formatDate(nextPeriodEnd),
    isOvulationToday: formatDate(ovulationDate) === todayStr,
    isFertileToday: diffDays(fertileStart, now) >= 0 && diffDays(now, fertileEnd) >= 0,
    daysToOvulation: diffDays(now, ovulationDate),
    daysToNextPeriod: diffDays(now, nextPeriodDate)
  }
}

// 某天是否处于已记录（或按经期长度推算的）经期中
function isPeriodDay(cycles, dateStr, periodLength) {
  const target = parseDate(dateStr)
  return (cycles || []).some((c) => {
    if (!c.startDate) return false
    const start = parseDate(c.startDate)
    // 未填结束日期时按平均经期长度推算
    const end = c.endDate
      ? parseDate(c.endDate)
      : addDays(start, (periodLength || DEFAULT_PERIOD_LENGTH) - 1)
    return diffDays(start, target) >= 0 && diffDays(target, end) >= 0
  })
}

/**
 * 日历着色：返回某天类型
 * 'period' 已记录经期 | 'period-predicted' 预测经期 | 'ovulation' 排卵日
 * | 'fertile' 易孕期 | null 普通日
 */
function getDayType(dateStr, cycles, info) {
  if (!info || !info.hasData) return null
  if (isPeriodDay(cycles, dateStr, info.periodLength)) return 'period'
  const target = parseDate(dateStr)
  if (dateStr === info.ovulationDate) return 'ovulation'
  if (
    diffDays(parseDate(info.fertileStart), target) >= 0 &&
    diffDays(target, parseDate(info.fertileEnd)) >= 0
  ) {
    return 'fertile'
  }
  if (
    diffDays(parseDate(info.nextPeriodDate), target) >= 0 &&
    diffDays(target, parseDate(info.nextPeriodEnd)) >= 0
  ) {
    return 'period-predicted'
  }
  return null
}

module.exports = {
  PHASES,
  getCycleInfo,
  getDayType,
  isPeriodDay,
  getAvgCycleLength,
  getLastPeriodStart
}
