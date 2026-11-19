const { parseDate, diffDays, formatDate, parseDateTime } = require('./date')

// 出生后 6 个月内按「天」表达更贴合发育节奏，之后回到月龄 / 岁
const SMALL_AGE_DAYS = 183

// 宝宝年龄：{ days, months, restDays, label, dayLabel, monthLabel, stageHint, isSmallAge }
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
    label = `出生 ${days + 1} 天`
  } else if (months < 24) {
    label = `${months} 个月${restDays ? ` ${restDays} 天` : ''}`
  } else {
    label = `${Math.floor(months / 12)} 岁 ${months % 12} 个月`
  }
  const monthLabel = months < 24
    ? `${months} 个月${restDays ? ` ${restDays} 天` : ''}`
    : `${Math.floor(months / 12)} 岁 ${months % 12} 个月`

  let stageHint = '成长记录中'
  if (days < 28) stageHint = '新生儿期'
  else if (months < 3) stageHint = '按需喂养'
  else if (months < 6) stageHint = '快速成长期'
  else if (months < 12) stageHint = '辅食添加期'
  else if (months < 24) stageHint = '幼儿期'

  // label 保留原有语义，profile / milestone 等页面无需改动
  return {
    days,
    months,
    restDays,
    label,
    dayLabel: `出生 ${days + 1} 天`,
    dayCount: days + 1,
    monthLabel,
    stageHint,
    isSmallAge: days <= SMALL_AGE_DAYS
  }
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
  const allFeedings = feedings || []
  const dayFeedings = allFeedings.filter((f) => f.date === today)
  const dayDiapers = (diapers || []).filter((d) => d.date === today)
  const daySleeps = (sleeps || []).filter((s) => s.date === today && s.endTime)

  // 奶量与次数
  let breastMin = 0
  let bottleMl = 0
  let solidCount = 0
  let breastCount = 0
  let bottleCount = 0
  dayFeedings.forEach((f) => {
    if (f.type === 'breast') {
      breastMin += (f.leftMin || 0) + (f.rightMin || 0)
      breastCount += 1
    } else if (f.type === 'bottle') {
      bottleMl += f.amountMl || 0
      bottleCount += 1
    } else if (f.type === 'solid') {
      solidCount += 1
    }
  })

  // 喂养总量：母乳按分钟、瓶喂按 ml，两者不可相加，分开陈列
  const feedParts = []
  if (bottleMl > 0) feedParts.push(`${bottleMl} ml`)
  if (breastMin > 0) feedParts.push(formatMinutes(breastMin))
  if (solidCount > 0) feedParts.push(`辅食 ${solidCount} 次`)

  // 「上次喂奶」只认母乳 / 瓶喂，辅食不算；按日期 + 时间取全局最近一条
  const feedKey = (f) => `${f.date} ${f.startTime || '00:00'}`
  const lastFeed = allFeedings
    .filter((f) => f.type === 'breast' || f.type === 'bottle')
    .slice()
    .sort((a, b) => (feedKey(a) < feedKey(b) ? 1 : feedKey(a) > feedKey(b) ? -1 : 0))[0]
  let minutesSinceLastFeed = null
  if (lastFeed) {
    const last = parseDateTime(feedKey(lastFeed))
    if (last) minutesSinceLastFeed = Math.max(0, Math.round((Date.now() - last.getTime()) / 60000))
  }

  // 尿布
  const wetCount = dayDiapers.filter((d) => d.type === 'wet' || d.type === 'both').length
  const dirtyCount = dayDiapers.filter((d) => d.type === 'dirty' || d.type === 'both').length

  // 睡眠：总量 + 夜间 / 小睡拆分，统一口径供首页与睡眠页复用
  const sleepMin = daySleeps.reduce((sum, s) => sum + (s.durationMin || 0), 0)
  const nightMin = daySleeps
    .filter((s) => (s.kind || getSleepKind(s.startTime)) === 'night')
    .reduce((sum, s) => sum + (s.durationMin || 0), 0)
  const napMin = Math.max(0, sleepMin - nightMin)

  return {
    feedCount: dayFeedings.length,
    breastCount,
    bottleCount,
    breastMin,
    bottleMl,
    solidCount,
    feedTotalText: feedParts.join(' · '),
    todayHasFeed: dayFeedings.length > 0,
    lastFeedTime: lastFeed ? lastFeed.startTime : '',
    lastFeedDate: lastFeed ? lastFeed.date : '',
    lastFeedIsToday: !!lastFeed && lastFeed.date === today,
    minutesSinceLastFeed,
    diaperCount: dayDiapers.length,
    wetCount,
    dirtyCount,
    sleepCount: daySleeps.length,
    sleepMin,
    nightMin,
    napMin,
    sleepText: formatMinutes(sleepMin),
    nightText: formatMinutes(nightMin),
    napText: formatMinutes(napMin),
    breastText: formatMinutes(breastMin)
  }
}

const MILK_LABELS = { breastmilk: '母乳', formula: '奶粉', mixed: '混合' }
const DIAPER_LABELS = { wet: '尿了', dirty: '便便', both: '尿 + 便' }
const TEXTURE_LABELS = { normal: '正常', loose: '偏稀', dry: '偏干', curdled: '奶瓣' }

/**
 * 最近记录（跨喂养 / 尿布 / 睡眠）按写入顺序倒序，供首页「最近记录 + 撤销」使用
 * 每条带 kind 与 id，撤销时可直接调用对应的 storage.delete*
 */
function getRecentRecords(feedings, diapers, sleeps, limit) {
  const max = limit || 3
  const today = formatDate(new Date())
  const items = []
  const push = (kind, record, time, icon, title, detail) => {
    if (!record || !record.date) return
    const timeText = time || '00:00'
    // 「最近」= 最近写入，而不是业务时间：generateId 的前缀是毫秒时间戳。
    // 否则补录一条未来时间的记录（如夜间 22:00 入睡）会把刚一键记的那条挤出列表，撤销就找不到了。
    const idTs = Number(String(record.id || '').split('_')[0])
    const parsed = parseDateTime(`${record.date} ${timeText}`)
    const sortValue = idTs > 0 ? idTs : (parsed ? parsed.getTime() : 0)
    items.push({
      key: `${kind}_${record.id || items.length}`,
      kind,
      id: record.id,
      icon,
      title,
      detail: detail || '',
      when: record.date === today ? timeText : `${record.date.slice(5)} ${timeText}`,
      authorOpenid: record.authorOpenid || '',
      authorName: record.authorName || '',
      sortValue
    })
  }

  const feedingList = feedings || []
  feedingList.forEach((f) => {
    if (f.type === 'bottle') {
      push('feeding', f, f.startTime, '🍼', `瓶喂 ${f.amountMl || 0} ml`, MILK_LABELS[f.milkType] || '')
    } else if (f.type === 'breast') {
      push('feeding', f, f.startTime, '🤱', `母乳 ${formatMinutes((f.leftMin || 0) + (f.rightMin || 0))}`, '双侧计时')
    } else {
      push('feeding', f, f.startTime, '🥣', `辅食 ${f.food || ''}`, '')
    }
  })

  const diaperList = diapers || []
  diaperList.forEach((d) => {
    const detail = d.type === 'wet' ? '' : TEXTURE_LABELS[d.texture] || ''
    // 便便 / 尿+便 用 💩，纯尿片仍用 🧷，跟一键按钮的图标保持同一套语义
    const icon = d.type === 'wet' ? '🧷' : '💩'
    push('diaper', d, d.time, icon, DIAPER_LABELS[d.type] || '换片', detail)
  })

  const sleepList = sleeps || []
  sleepList.forEach((s) => {
    if (!s.endTime) {
      push('sleep', s, s.startTime, '😴', '正在睡', '点首页按钮可结束')
    } else {
      const kindText = (s.kind || getSleepKind(s.startTime)) === 'night' ? '夜间' : '小睡'
      push('sleep', s, s.startTime, '😴', `${kindText} ${formatMinutes(s.durationMin || 0)}`, `${s.startTime} ~ ${s.endTime}`)
    }
  })

  items.sort((a, b) => b.sortValue - a.sortValue)
  return items.slice(0, max)
}

module.exports = {
  getBabyAge,
  getTodaySummary,
  getRecentRecords,
  getSleepKind,
  formatMinutes
}
