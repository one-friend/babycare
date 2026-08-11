function pad(n) {
  return n < 10 ? `0${n}` : `${n}`
}

function formatDate(date) {
  const d = date instanceof Date ? date : new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function formatTime(date) {
  const d = date instanceof Date ? date : new Date(date)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatDateTime(date) {
  return `${formatDate(date)} ${formatTime(date)}`
}

function parseDate(str) {
  if (!str) return null
  const parts = str.split('-').map(Number)
  return new Date(parts[0], parts[1] - 1, parts[2])
}

function addDays(date, days) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

// 按月加（自动处理月末溢出，如 1月31日 + 1月 → 2月28日）
function addMonths(date, months) {
  const d = new Date(date)
  const day = d.getDate()
  d.setMonth(d.getMonth() + months)
  if (d.getDate() < day) d.setDate(0)
  return d
}

function diffDays(from, to) {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((b - a) / (24 * 60 * 60 * 1000))
}

function startOfWeek(date) {
  const d = new Date(date)
  const day = d.getDay() || 7
  d.setDate(d.getDate() - day + 1)
  d.setHours(0, 0, 0, 0)
  return d
}

function endOfWeek(date) {
  const start = startOfWeek(date)
  return addDays(start, 6)
}

function isSameDay(a, b) {
  return formatDate(a) === formatDate(b)
}

function getWeekDates(date) {
  const start = startOfWeek(date)
  const dates = []
  for (let i = 0; i < 7; i += 1) {
    dates.push(formatDate(addDays(start, i)))
  }
  return dates
}

function formatDuration(seconds) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${pad(m)}:${pad(s)}`
}

module.exports = {
  pad,
  formatDate,
  formatTime,
  formatDateTime,
  parseDate,
  addDays,
  addMonths,
  diffDays,
  startOfWeek,
  endOfWeek,
  isSameDay,
  getWeekDates,
  formatDuration
}
