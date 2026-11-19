// 疫苗计划的唯一口径源：内置模板 → 用户实例清单 → 疫苗页状态 / 时间轴。
// 这里不读写 storage（读写只走 storage.getVaccines / saveVaccines），保持纯函数便于用例验证。
const { VACCINE_PLANS, VACCINE_PLAN_MAP } = require('./constants')
const { formatDate, parseDate, addMonths, addDays, diffDays } = require('./date')

const VAX_VERSION = 2
const RECOMMENDED_PLAN_ID = 'pentaxim'
const UPCOMING_DAYS = 30

function isoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : ''
}

function validBirth(birthDate) {
  const d = birthDate ? parseDate(birthDate) : null
  return d && !isNaN(d.getTime()) ? d : null
}

function estimateAgeMonths(dueDate, birthDate) {
  const b = validBirth(birthDate)
  const d = dueDate ? parseDate(dueDate) : null
  if (!b || !d || isNaN(d.getTime())) return null
  const months = (d.getFullYear() - b.getFullYear()) * 12 + (d.getMonth() - b.getMonth())
  return Math.max(0, months - (d.getDate() < b.getDate() ? 1 : 0))
}

// 模板项 / 实例项 / 自定义项统一走这里补齐字段，老数据缺字段也不会炸
function makeItem(v, birthDate) {
  const custom = !!v.custom || v.source === 'custom'
  const ageMonths = typeof v.ageMonths === 'number' && isFinite(v.ageMonths)
    ? v.ageMonths
    : (custom ? null : 0)
  const birth = validBirth(birthDate)
  const fallbackDue = (!custom && birth && ageMonths !== null)
    ? formatDate(addMonths(birth, ageMonths))
    : ''
  return {
    id: v.id,
    name: v.name || '自定义疫苗',
    dose: v.dose || '',
    ageMonths,
    dueDate: isoDate(v.dueDate) || fallbackDue,
    dateLocked: custom ? true : !!v.dateLocked,
    doneDate: isoDate(v.doneDate),
    doneName: v.doneName || '',
    note: v.note || '',
    enabled: v.enabled !== false,
    source: custom ? 'custom' : 'template'
  }
}

function createPlan(planId, birthDate, options) {
  const opt = options || {}
  const tpl = VACCINE_PLAN_MAP[planId] || VACCINE_PLAN_MAP.free
  return {
    id: opt.id || tpl.id,
    name: opt.name || tpl.name,
    baseTemplate: tpl.id,
    custom: !!opt.custom,
    items: tpl.items.map((v) => makeItem(v, birthDate))
  }
}

function normalizePlan(plan, birthDate) {
  const raw = plan && typeof plan === 'object' ? plan : {}
  const items = Array.isArray(raw.items) ? raw.items.map((v) => makeItem(v, birthDate)) : []
  return {
    id: raw.id || 'free',
    name: raw.name || '我的方案',
    baseTemplate: VACCINE_PLAN_MAP[raw.baseTemplate] ? raw.baseTemplate : 'free',
    custom: !!raw.custom,
    items
  }
}

// 惰性迁移：旧结构 { records: { scheduleId: 'YYYY-MM-DD' } } → v2 免费方案，打卡日期按 id 落位。
// 老数据带 records 字段 ⇒ initialized=true，不再弹首次方案选择，维持免费一类不变。
function normalize(raw, birthDate) {
  const src = raw && typeof raw === 'object' ? raw : {}
  if (src.version === VAX_VERSION && src.plans && typeof src.plans === 'object') {
    const plans = {}
    Object.keys(src.plans).forEach((id) => {
      plans[id] = normalizePlan(Object.assign({ id }, src.plans[id]), birthDate)
    })
    let activePlanId = plans[src.activePlanId] ? src.activePlanId : Object.keys(plans)[0]
    if (!activePlanId) {
      const fresh = createPlan('free', birthDate)
      plans[fresh.id] = fresh
      activePlanId = fresh.id
    }
    return {
      version: VAX_VERSION,
      initialized: src.initialized !== false,
      activePlanId,
      basedOnBirth: src.basedOnBirth || '',
      plans
    }
  }

  const records = src.records && typeof src.records === 'object' ? src.records : {}
  const plan = createPlan('free', birthDate)
  plan.items.forEach((it) => {
    const done = isoDate(records[it.id])
    if (done) {
      it.doneDate = done
      it.doneName = `${it.name} ${it.dose}`.trim()
    }
  })
  return {
    version: VAX_VERSION,
    initialized: !!src.records,
    activePlanId: 'free',
    basedOnBirth: src.basedOnBirth || '',
    plans: { free: plan }
  }
}

function getActivePlan(data) {
  return data.plans[data.activePlanId] || data.plans[Object.keys(data.plans)[0]] || createPlan('free', '')
}

function getPlanOptions(data) {
  return Object.keys(data.plans).map((id) => {
    const plan = data.plans[id]
    return {
      id,
      name: plan.name,
      count: plan.items.filter((it) => it.enabled).length,
      active: id === data.activePlanId,
      custom: plan.custom
    }
  })
}

function getTemplateOptions() {
  return VACCINE_PLANS.map((p) => ({
    id: p.id,
    name: p.name,
    tag: p.tag,
    desc: p.desc,
    count: p.items.length,
    recommended: !!p.recommended
  }))
}

// 改出生日期 / 换方案后只重算「未手动改过、未接种、模板来源」的应种日；
// 已接种的 doneDate 永不覆盖，顺延产生的人工排期也不再被自动覆盖。
function recomputeDueDates(plan, birthDate) {
  const birth = validBirth(birthDate)
  if (!birth) return plan
  plan.items.forEach((it) => {
    if (it.dateLocked || it.doneDate || it.source === 'custom' || typeof it.ageMonths !== 'number') return
    it.dueDate = formatDate(addMonths(birth, it.ageMonths))
  })
  return plan
}

// 改某一针应种日时，按整体平移量顺延之后「未接种、未停用、未锁定」的针次。
// 被顺延的针置 dateLocked，表示这是人工排期结果，不随出生日期变化被冲掉。
function shiftFollowing(plan, itemId, oldDueDate, newDueDate) {
  const from = isoDate(oldDueDate)
  const to = isoDate(newDueDate)
  if (!from || !to || from === to) return 0
  const delta = diffDays(from, to)
  let count = 0
  plan.items.forEach((it) => {
    if (it.id === itemId || it.doneDate || !it.enabled || it.dateLocked || !it.dueDate) return
    if (it.dueDate <= from) return
    const d = parseDate(it.dueDate)
    if (!d || isNaN(d.getTime())) return
    it.dueDate = formatDate(addDays(d, delta))
    it.dateLocked = true
    count += 1
  })
  return count
}

function buildView(plan, today, birthDate) {
  const todayStr = isoDate(today) || formatDate(new Date())
  const items = (plan.items || []).map((it) => {
    let status = 'future'
    let statusLabel = '未到期'
    if (it.doneDate) {
      status = 'done'
      statusLabel = '已接种'
    } else if (!it.enabled) {
      status = 'disabled'
      statusLabel = '已停用'
    } else if (!it.dueDate) {
      statusLabel = '待排期'
    } else if (it.dueDate < todayStr) {
      status = 'overdue'
      statusLabel = '可接种'
    } else if (diffDays(todayStr, it.dueDate) <= UPCOMING_DAYS) {
      status = 'upcoming'
      statusLabel = '临近'
    }
    const ageMonths = typeof it.ageMonths === 'number'
      ? it.ageMonths
      : estimateAgeMonths(it.dueDate, birthDate)
    return Object.assign({}, it, {
      status,
      statusLabel,
      ageText: ageMonths === null ? '' : `${ageMonths} 月龄`,
      dueText: it.dueDate || '待排期'
    })
  })

  items.sort((a, b) => {
    if (!a.dueDate) return b.dueDate ? 1 : 0
    if (!b.dueDate) return -1
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
    return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)
  })

  const groups = []
  const groupMap = {}
  items.forEach((it) => {
    const key = it.dueDate ? it.dueDate.slice(0, 7) : 'pending'
    if (!groupMap[key]) {
      groupMap[key] = { key, label: it.dueDate ? `${Number(it.dueDate.slice(0, 4))} 年 ${Number(it.dueDate.slice(5, 7))} 月` : '待排期', items: [] }
      groups.push(groupMap[key])
    }
    groupMap[key].items.push(it)
  })

  const enabled = items.filter((it) => it.enabled)
  const next = enabled.find((it) => !it.doneDate)
  let nextText = '🎉 计划内疫苗已全部接种'
  if (next) {
    const tail = next.dueDate
      ? `${next.dueDate}${next.status === 'overdue' ? ' 可接种' : ''}`
      : '待排期'
    nextText = `下一针：${next.name}（${next.dose}）· ${tail}`
  } else if (!enabled.length) {
    nextText = '还没有启用任何针次，点「＋ 添加一针」开始'
  }

  return {
    groups,
    doneCount: enabled.filter((it) => it.doneDate).length,
    totalCount: enabled.length,
    nextText
  }
}

// 时间轴：遍历所有方案实例的已打卡项，名称用 doneName 快照，
// 这样针次被停用 / 删除 / 换方案之后，历史记录仍显示得出正确名字。
function getTimelineRecords(data) {
  const out = []
  Object.keys(data.plans || {}).forEach((planId) => {
    const plan = data.plans[planId]
    ;(plan.items || []).forEach((it) => {
      if (!isoDate(it.doneDate)) return
      out.push({
        id: `vac_${planId}_${it.id}`,
        date: it.doneDate,
        summary: it.doneName || `${it.name} ${it.dose}`.trim(),
        planName: plan.name
      })
    })
  })
  return out
}

function duplicatePlan(source, id, name) {
  return {
    id,
    name,
    baseTemplate: source.baseTemplate,
    custom: true,
    items: source.items.map((it) => Object.assign({}, it))
  }
}

// 恢复本方案默认：重建模板结构，但按 id 保留已打卡记录，避免一键清空历史
function resetPlan(existing, birthDate) {
  const fresh = createPlan(existing.baseTemplate, birthDate, {
    id: existing.id,
    name: existing.name,
    custom: existing.custom
  })
  const doneMap = {}
  ;(existing.items || []).forEach((it) => {
    if (it.doneDate) doneMap[it.id] = it
  })
  fresh.items.forEach((it) => {
    const old = doneMap[it.id]
    if (old) {
      it.doneDate = old.doneDate
      it.doneName = old.doneName
    }
  })
  return fresh
}

function makeCustomItem(patch) {
  return makeItem(Object.assign({ custom: true }, patch), '')
}

module.exports = {
  VAX_VERSION,
  RECOMMENDED_PLAN_ID,
  isoDate,
  normalize,
  createPlan,
  getActivePlan,
  getPlanOptions,
  getTemplateOptions,
  recomputeDueDates,
  shiftFollowing,
  buildView,
  getTimelineRecords,
  duplicatePlan,
  resetPlan,
  makeCustomItem
}
