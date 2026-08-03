// 中国法定节假日与调休数据
// 2026 年：国务院办公厅《关于2026年部分节假日安排的通知》（国办发明电〔2025〕7号，2025-11-04 发布）
// 2027 年：官方安排尚未公布，按农历/固定日期推算法定节假日，estimated 标记为预估，不含调休安排

function pad(n) {
  return n < 10 ? `0${n}` : `${n}`
}

function expand(startStr, endStr) {
  const dates = []
  const d = new Date(startStr.replace(/-/g, '/'))
  const end = new Date(endStr.replace(/-/g, '/'))
  while (d <= end) {
    dates.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)
    d.setDate(d.getDate() + 1)
  }
  return dates
}

const DAY_INFO = {}

function markHoliday(dates, name, estimated) {
  dates.forEach((dt) => {
    DAY_INFO[dt] = { type: 'holiday', name, estimated: !!estimated }
  })
}

function markAdjustedWorkday(dates) {
  dates.forEach((dt) => {
    DAY_INFO[dt] = { type: 'adjusted', name: '调休上班' }
  })
}

// ---- 2026 年（官方）----
markHoliday(expand('2026-01-01', '2026-01-03'), '元旦')
markHoliday(expand('2026-02-15', '2026-02-23'), '春节')
markHoliday(expand('2026-04-04', '2026-04-06'), '清明节')
markHoliday(expand('2026-05-01', '2026-05-05'), '劳动节')
markHoliday(expand('2026-06-19', '2026-06-21'), '端午节')
markHoliday(expand('2026-09-25', '2026-09-27'), '中秋节')
markHoliday(expand('2026-10-01', '2026-10-07'), '国庆节')

// 2026 年调休上班日（周末补班）
markAdjustedWorkday([
  '2026-01-04',
  '2026-02-14',
  '2026-02-28',
  '2026-05-09',
  '2026-09-20',
  '2026-10-10'
])

// ---- 2027 年（预估，以国务院正式通知为准）----
markHoliday(['2027-01-01'], '元旦', true)
markHoliday(expand('2027-02-05', '2027-02-08'), '春节', true)
markHoliday(['2027-04-05'], '清明节', true)
markHoliday(expand('2027-05-01', '2027-05-02'), '劳动节', true)
markHoliday(['2027-06-09'], '端午节', true)
markHoliday(['2027-09-15'], '中秋节', true)
markHoliday(expand('2027-10-01', '2027-10-03'), '国庆节', true)

/**
 * 判断某一天属于：holiday 法定假 / adjusted 调休上班 / weekend 周末 / workday 工作日
 * @param {string} dateStr 'YYYY-MM-DD'
 */
function getDayType(dateStr) {
  const info = DAY_INFO[dateStr]
  if (info) return info
  const day = new Date(dateStr.replace(/-/g, '/')).getDay()
  if (day === 0 || day === 6) return { type: 'weekend', name: '周末' }
  return { type: 'workday', name: '工作日' }
}

module.exports = {
  getDayType
}
