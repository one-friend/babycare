// WHO 儿童生长标准（0~24 月简化版，P3 / P50 / P97）
// 数据来源：WHO Child Growth Standards 2006，按整月龄取近似值，仅作参考
// 表结构：{ month: [P3, P50, P97] }

const WEIGHT_BOYS = {
  0: [2.5, 3.3, 4.4],
  1: [3.4, 4.5, 5.8],
  2: [4.3, 5.6, 7.1],
  3: [5.0, 6.4, 8.0],
  6: [6.4, 7.9, 9.8],
  9: [7.1, 8.9, 11.0],
  12: [7.7, 9.6, 12.0],
  18: [8.8, 10.9, 13.7],
  24: [9.7, 12.2, 15.3]
}

const WEIGHT_GIRLS = {
  0: [2.4, 3.2, 4.2],
  1: [3.2, 4.2, 5.5],
  2: [3.9, 5.1, 6.6],
  3: [4.5, 5.8, 7.5],
  6: [5.8, 7.3, 9.3],
  9: [6.6, 8.2, 10.5],
  12: [7.0, 8.9, 11.5],
  18: [8.1, 10.2, 13.2],
  24: [9.0, 11.5, 15.0]
}

const HEIGHT_BOYS = {
  0: [46.1, 49.9, 53.7],
  1: [50.8, 54.7, 58.6],
  2: [54.4, 58.4, 62.4],
  3: [57.3, 61.4, 65.5],
  6: [63.3, 67.6, 71.9],
  9: [67.7, 72.0, 76.5],
  12: [71.0, 75.7, 80.5],
  18: [76.9, 82.3, 87.7],
  24: [81.7, 87.1, 92.9]
}

const HEIGHT_GIRLS = {
  0: [45.4, 49.1, 52.9],
  1: [49.8, 53.7, 57.6],
  2: [53.0, 57.1, 61.1],
  3: [55.6, 59.8, 64.0],
  6: [61.2, 65.7, 70.3],
  9: [65.3, 70.1, 75.0],
  12: [68.9, 74.0, 79.2],
  18: [74.9, 80.7, 86.5],
  24: [80.0, 86.4, 92.9]
}

function getTable(metric, gender) {
  if (metric === 'height') return gender === 'girl' ? HEIGHT_GIRLS : HEIGHT_BOYS
  return gender === 'girl' ? WEIGHT_GIRLS : WEIGHT_BOYS
}

// 月龄插值取 [P3, P50, P97]
function interpolate(table, ageMonths) {
  const months = Object.keys(table).map(Number).sort((a, b) => a - b)
  const age = Math.max(months[0], Math.min(months[months.length - 1], ageMonths))
  let lower = months[0]
  let upper = months[months.length - 1]
  for (let i = 0; i < months.length - 1; i += 1) {
    if (age >= months[i] && age <= months[i + 1]) {
      lower = months[i]
      upper = months[i + 1]
      break
    }
  }
  if (lower === upper) return table[lower]
  const ratio = (age - lower) / (upper - lower)
  return table[lower].map((v, i) => {
    const val = v + (table[upper][i] - v) * ratio
    return Math.round(val * 10) / 10
  })
}

/**
 * 评估某次测量所处的百分位区间
 * @param metric 'weight' | 'height'
 * @param gender 'boy' | 'girl'（其他值默认按 boy）
 * @returns {{ p3, p50, p97, status: 'low'|'normal'|'high', label, text }}
 */
// 简化 WHO 表仅覆盖 0~24 月（9 个整月龄采样点），超出范围不给评估结论
function evaluateGrowth(metric, gender, ageMonths, value) {
  if (value == null || isNaN(value)) return null
  if (!Number.isFinite(Number(ageMonths)) || Number(ageMonths) > 24) return null
  const [p3, p50, p97] = interpolate(getTable(metric, gender), ageMonths)
  let status = 'normal'
  if (value < p3) status = 'low'
  else if (value > p97) status = 'high'

  const metricLabel = metric === 'height' ? '身高' : '体重'
  const labels = { low: '低于 P3，偏低', normal: '处于正常范围', high: '高于 P97，偏高' }
  return {
    p3,
    p50,
    p97,
    status,
    label: labels[status],
    text: `${metricLabel}参考范围（P3~P97）：${p3} ~ ${p97}${metric === 'height' ? 'cm' : 'kg'}，中位数 ${p50}`
  }
}

module.exports = {
  evaluateGrowth,
  WEIGHT_BOYS,
  WEIGHT_GIRLS,
  HEIGHT_BOYS,
  HEIGHT_GIRLS
}
