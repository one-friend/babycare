const { parseDate, diffDays, formatDate } = require('./date')

// 宝宝年龄：{ days, months, label }
function getBabyAge(birthDate, today) {
  if (!birthDate) return null
  const birth = parseDate(birthDate)
  const now = today || new Date()
  const days = diffDays(birth, now)
  if (days < 0) return null

  // 月龄按日历月计算，不足一月用天数
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth())
  let restDays = now.getDate() - birth.getDate()
  if (restDays < 0) {
    months -= 1
    restDays += new Date(now.getFullYear(), now.getMonth(), 0).getDate()
  }
  months = Math.max(0, months)

  let label
  if (days < 28) {
    label = days === 0 ? '出生第 1 天' : `出生 ${days + 1} 天`
  } else if (months < 24) {
    label = `${months} 个月${restDays ? ` ${restDays} 天` : ''}`
  } else {
    label = `${Math.floor(months / 12)} 岁 ${months % 12} 个月`
  }
  return { days, months, label }
}

// 分钟数 → "X小时Y分" / "Y分钟"
function formatMinutes(min) {
  if (min == null || min < 0) return ''
  if (min < 60) return `${min} 分钟`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`
}

// 睡眠时段分类：19:00~07:00 入睡算夜间，其余算小睡
function getSleepKind(timeStr) {
  const hour = Number((timeStr || '12:00').split(':')[0])
  return hour >= 19 || hour < 7 ? 'night' : 'nap'
}

/**
 * 今日摘要聚合
 * @param todayStr 'YYYY-MM-DD'
 */
function getTodaySummary(feedings, diapers, sleeps, todayStr) {
  const today = todayStr || formatDate(new Date())
  const dayFeedings = (feedings || []).filter((f) => f.date === today)
  const dayDiapers = (diapers || []).filter((d) => d.date === today)
  const daySleeps = (sleeps || []).filter((s) => s.date === today && s.endTime)

  // 奶量与次数
  let breastMin = 0
  let bottleMl = 0
  let solidCount = 0
  dayFeedings.forEach((f) => {
    if (f.type === 'breast') breastMin += (f.leftMin || 0) + (f.rightMin || 0)
    else if (f.type === 'bottle') bottleMl += f.amountMl || 0
    else if (f.type === 'solid') solidCount += 1
  })

  // 距上次喂奶
  const lastFeed = (feedings || [])[0] // 存储已按日期时间倒序
  let minutesSinceLastFeed = null
  if (lastFeed) {
    const last = new Date(`${lastFeed.date}T${lastFeed.startTime || '00:00'}`)
    minutesSinceLastFeed = Math.max(0, Math.round((Date.now() - last.getTime()) / 60000))
  }

  // 尿布
  const wetCount = dayDiapers.filter((d) => d.type === 'wet' || d.type === 'both').length
  const dirtyCount = dayDiapers.filter((d) => d.type === 'dirty' || d.type === 'both').length

  // 睡眠总时长（分钟）
  const sleepMin = daySleeps.reduce((sum, s) => sum + (s.durationMin || 0), 0)

  return {
    feedCount: dayFeedings.length,
    breastMin,
    bottleMl,
    solidCount,
    lastFeedTime: lastFeed ? lastFeed.startTime : '',
    minutesSinceLastFeed,
    diaperCount: dayDiapers.length,
    wetCount,
    dirtyCount,
    sleepMin,
    sleepText: formatMinutes(sleepMin),
    breastText: formatMinutes(breastMin)
  }
}

module.exports = {
  getBabyAge,
  getTodaySummary,
  getSleepKind,
  formatMinutes
}
