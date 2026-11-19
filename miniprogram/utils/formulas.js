const { addDays, formatDate, parseDateTime } = require('./date')
const { getDayType } = require('./holidays')

function calcBMI(weightKg, heightCm) {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null
  const h = heightCm / 100
  return weightKg / (h * h)
}

// 中国成人 BMI 标准（WS/T 428-2013）：偏瘦 <18.5 / 正常 18.5~23.9 / 超重 24~27.9 / 肥胖 ≥28
// 孕期增重范围参考 IOM 指南，按中国 BMI 分组调整
function getWeightGainRange(bmi) {
  const v = Number(bmi)
  if (!Number.isFinite(v) || v <= 0) return null
  if (v < 18.5) return { min: 12.5, max: 18, label: '偏瘦' }
  if (bmi < 24) return { min: 11.5, max: 16, label: '正常' }
  if (bmi < 28) return { min: 7, max: 11.5, label: '超重' }
  return { min: 5, max: 9, label: '肥胖' }
}

/**
 * 胎儿体重估算（Hadlock 公式）
 *
 * 输入单位均为毫米（mm），内部自动转换为厘米（cm）后计算。
 * 输出单位为克（g），最小值钳制为 100g。
 *
 * 公式来源：Hadlock FP, et al. Am J Obstet Gynecol 1985;151:333-7.
 *
 * 四参数公式（BPD + HC + AC + FL）：
 *   log₁₀(EFW) = 1.3596
 *     - 0.00386 × AC × FL
 *     + 0.0064 × HC
 *     + 0.00061 × BPD × AC
 *     + 0.0424 × AC
 *     + 0.174 × FL
 *
 * 三参数公式（BPD + AC + FL，无 HC 时降级使用）：
 *   log₁₀(EFW) = 1.335
 *     - 0.0034 × AC × FL
 *     + 0.0316 × BPD
 *     + 0.0457 × AC
 *     + 0.1623 × FL
 */
function estimateFetalWeight({ bpd, ac, fl, hc }) {
  // Hadlock 公式使用厘米，输入为毫米，需除以 10
  const BPD = Number(bpd) / 10
  const AC = Number(ac) / 10
  const FL = Number(fl) / 10
  const HC = hc ? Number(hc) / 10 : null

  if (!BPD || !AC || !FL) return null

  let log10bw
  if (HC) {
    // Hadlock 四参数公式（BPD + HC + AC + FL）
    log10bw =
      1.3596 -
      0.00386 * AC * FL +
      0.0064 * HC +
      0.00061 * BPD * AC +
      0.0424 * AC +
      0.174 * FL
  } else {
    // Hadlock 三参数公式（BPD + AC + FL）
    log10bw =
      1.335 -
      0.0034 * AC * FL +
      0.0316 * BPD +
      0.0457 * AC +
      0.1623 * FL
  }

  const grams = Math.round(Math.pow(10, log10bw))
  return Math.max(100, grams)
}

function fetalWeightAnalogy(grams) {
  const jin = grams / 500
  if (jin < 2) return '像一颗苹果'
  if (jin < 4) return '像一个大木瓜'
  if (jin < 6) return '像一个哈密瓜'
  if (jin < 8) return '像一个小南瓜'
  return '像一个中等西瓜'
}

function countValidKicks(clicks) {
  if (!clicks.length) return 0
  let count = 1
  for (let i = 1; i < clicks.length; i += 1) {
    const prev = new Date(clicks[i - 1]).getTime()
    const curr = new Date(clicks[i]).getTime()
    if (curr - prev >= 2 * 60 * 1000) count += 1
  }
  return count
}

function getKickIntervals(clicks) {
  const intervals = []
  for (let i = 1; i < clicks.length; i += 1) {
    const prev = new Date(clicks[i - 1]).getTime()
    const curr = new Date(clicks[i]).getTime()
    intervals.push(Math.round((curr - prev) / 1000))
  }
  return intervals
}

const KICK_12H_GOAL = 30
const KICK_12H_CONTINUE = 10
const KICK_1H_NORMAL_RATE = 3
const KICK_1H_LOW_RATE = 2

function getKickStatus(count, mode, durationMinutes) {
  if (mode === '12hour') {
    // 临床标准：2 小时 ≥10 次为正常，12 小时按比例 ≥30 次为达标
    if (count >= KICK_12H_GOAL) return { level: 'success', text: '已达标' }
    if (count >= KICK_12H_CONTINUE) return { level: 'warning', text: '继续计数' }
    return { level: 'danger', text: '偏少，请留意' }
  }
  const hours = durationMinutes / 60
  const rate = count / (hours || 1)
  if (rate >= KICK_1H_NORMAL_RATE) return { level: 'success', text: '正常范围' }
  if (rate >= KICK_1H_LOW_RATE) return { level: 'warning', text: '略少，建议继续观察' }
  return { level: 'danger', text: '偏少，建议联系医生' }
}

function analyzeContractions(records) {
  if (!records.length) {
    // 空记录也必须带齐图表字段，否则调用方 .slice() 会崩
    return {
      level: 'normal', message: '暂无宫缩记录', rule511: false,
      intervals: [], durations: [], avgDuration: 0
    }
  }

  const recent = records.slice(-10)
  const intervals = []
  const durations = recent.map((r) => r.durationSec)

  for (let i = 1; i < recent.length; i += 1) {
    const pd = parseDateTime(recent[i - 1].endTime)
    const cd = parseDateTime(recent[i].startTime)
    if (!pd || !cd) continue
    intervals.push(Math.round((cd.getTime() - pd.getTime()) / 1000))
  }

  const lastInterval = intervals.length ? intervals[intervals.length - 1] : null
  const avgDuration = durations.reduce((a, b) => a + b, 0) / durations.length

  let level = 'normal'
  let message = '可能是假性宫缩，注意休息'
  if (lastInterval !== null && lastInterval <= 600 && lastInterval > 300) {
    level = 'warning'
    message = '请继续观察，记录规律'
  }

  // 5-1-1 法则：从最近 1 小时内的记录重新计算间隔，避免索引错位
  const oneHourAgo = Date.now() - 60 * 60 * 1000
  const lastHour = recent.filter((r) => { const d = parseDateTime(r.startTime); return d && d.getTime() >= oneHourAgo })
  let rule511 = false
  if (lastHour.length >= 3) {
    const allDurationsOk = lastHour.every((r) => r.durationSec >= 60)
    let allIntervalsOk = true
    for (let i = 1; i < lastHour.length; i += 1) {
      const pd = parseDateTime(lastHour[i - 1].endTime)
      const cd = parseDateTime(lastHour[i].startTime)
      if (!pd || !cd) { allIntervalsOk = false; break }
      if (Math.round((cd.getTime() - pd.getTime()) / 1000) > 300) {
        allIntervalsOk = false
        break
      }
    }
    rule511 = allDurationsOk && allIntervalsOk
  }

  if (rule511) {
    level = 'danger'
    message = '符合 5-1-1 法则，建议准备入院联系医生'
  }

  return {
    level,
    message,
    rule511,
    intervals,
    durations,
    avgDuration: Math.round(avgDuration)
  }
}

function calcMaternityLeave({
  dueDate,
  baseDays,
  paternityDays = 15,
  deliveryType,
  difficult,
  multipleCount
}) {
  let leaveDays = Number(baseDays) || 98
  if (deliveryType === 'cesarean') leaveDays += 15
  if (difficult) leaveDays += 15
  if (multipleCount > 1) leaveDays += (multipleCount - 1) * 15

  const start = new Date(String(dueDate).replace(/-/g, '/'))
  const startDate = formatDate(start)
  const endDate = formatDate(addDays(start, leaveDays - 1))
  const paternityEnd = formatDate(addDays(start, (Number(paternityDays) || 15) - 1))

  return {
    leaveDays,
    paternityDays: Number(paternityDays) || 15,
    startDate,
    endDate,
    paternityEnd,
    returnDate: formatDate(addDays(start, leaveDays))
  }
}

const WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/**
 * 以预产期为中心前后各 range 天，枚举所有休假开始日期方案。
 * 产假按连续自然日计算（周末、法定假不顺延），
 * 假期覆盖的工作日（含调休上班日）越多，假期利用率越高。
 */
function buildLeavePlans({ dueDate, leaveDays, range = 5 }) {
  const base = new Date(String(dueDate).replace(/-/g, '/'))
  const plans = []

  for (let offset = -range; offset <= range; offset += 1) {
    const start = addDays(base, offset)
    const end = addDays(start, leaveDays - 1)

    let workdays = 0
    let weekends = 0
    let holidays = 0
    let adjusted = 0
    let estimated = false
    const holidayNames = []

    let d = new Date(start)
    while (d <= end) {
      const t = getDayType(formatDate(d))
      if (t.type === 'holiday') {
        holidays += 1
        if (holidayNames.indexOf(t.name) < 0) holidayNames.push(t.name)
        if (t.estimated) estimated = true
      } else if (t.type === 'adjusted') {
        adjusted += 1
      } else if (t.type === 'weekend') {
        weekends += 1
      } else {
        workdays += 1
      }
      d = addDays(d, 1)
    }

    const startDate = formatDate(start)
    const endDate = formatDate(end)
    plans.push({
      offset,
      startDate,
      endDate,
      startShort: startDate.slice(5),
      endShort: endDate.slice(5),
      startWeek: WEEK_NAMES[start.getDay()],
      workdays,
      weekends,
      holidays,
      adjusted,
      totalWork: workdays + adjusted,
      holidayText: holidayNames.join('、'),
      estimated
    })
  }

  const maxWork = Math.max.apply(null, plans.map((p) => p.totalWork))
  plans.forEach((p) => {
    p.isBest = p.totalWork === maxWork
  })
  return plans
}

function calcAllowance({ monthlySalary, leaveDays, mode = 'company', divisor }) {
  const salary = Number(monthlySalary)
  const days = Number(leaveDays)
  if (!salary || !days) return null

  // 单位月平均工资按 30 天折算；本人社保基数部分地区按 21.75 天折算
  const denom = Number(divisor) || (mode === 'personal' ? 21.75 : 30)
  const daily = salary / denom
  const total = Math.round(daily * days)
  const basis = mode === 'personal' ? '本人社保基数' : '单位月平均工资'
  return {
    total,
    daily: Math.round(daily * 100) / 100,
    months: Math.round((total / salary) * 10) / 10,
    divisor: denom,
    formulaText: `${basis} ${salary} ÷ ${denom} × ${days} = ${total} 元`
  }
}

module.exports = {
  calcBMI,
  getWeightGainRange,
  estimateFetalWeight,
  fetalWeightAnalogy,
  countValidKicks,
  getKickIntervals,
  getKickStatus,
  analyzeContractions,
  calcMaternityLeave,
  buildLeavePlans,
  calcAllowance,
  KICK_12H_GOAL,
  KICK_12H_CONTINUE,
  KICK_1H_NORMAL_RATE,
  KICK_1H_LOW_RATE
}
