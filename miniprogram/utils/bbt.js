// 经典双相体温规则：覆盖线 = 前 6 天最高温 + 0.05°C，连续 3 天高于覆盖线 → 已排卵升温
const COVERLINE_OFFSET = 0.05
const HIGH_DAYS_REQUIRED = 3
const BASE_DAYS = 6

/**
 * 分析基础体温是否出现双相（排卵后升温）
 * @param {Array} records BBT 记录（任意顺序，{date, temp}）
 * @returns {{ hasShift: boolean, shiftDate?: string, coverline?: number, message: string, currentHigh?: number }}
 */
function analyzeBbt(records) {
  const sorted = (records || [])
    .filter((r) => r.date && typeof r.temp === 'number' && !isNaN(r.temp))
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : 1))

  if (sorted.length < BASE_DAYS + HIGH_DAYS_REQUIRED) {
    return {
      hasShift: false,
      message: `还需至少 ${BASE_DAYS + HIGH_DAYS_REQUIRED - sorted.length} 天数据才能判断双相体温`
    }
  }

  // 从最近往回找最近一次升温
  for (let i = sorted.length - HIGH_DAYS_REQUIRED; i >= BASE_DAYS; i -= 1) {
    const base = sorted.slice(i - BASE_DAYS, i).map((r) => r.temp)
    const coverline = Math.round((Math.max(...base) + COVERLINE_OFFSET) * 100) / 100
    const high = sorted.slice(i, i + HIGH_DAYS_REQUIRED)
    if (high.every((r) => r.temp >= coverline)) {
      return {
        hasShift: true,
        shiftDate: high[0].date,
        coverline,
        currentHigh: high[high.length - 1].temp,
        message: `已检测到双相体温（${high[0].date} 起连续 ${HIGH_DAYS_REQUIRED} 天高温），排卵很可能已发生`
      }
    }
  }

  return {
    hasShift: false,
    message: '暂未检测到双相升温，请继续每日晨起测量'
  }
}

/**
 * 生成图表数据：最近 N 天体温（升序）
 */
function buildChartData(records, limit) {
  const sorted = (records || [])
    .filter((r) => r.date && typeof r.temp === 'number')
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(-(limit || 30))
  return {
    data: sorted.map((r) => r.temp),
    labels: sorted.map((r) => r.date.slice(5))
  }
}

module.exports = {
  analyzeBbt,
  buildChartData,
  COVERLINE_OFFSET,
  HIGH_DAYS_REQUIRED,
  BASE_DAYS
}
