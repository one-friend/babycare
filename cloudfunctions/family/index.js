// 宝宝共享空间 · 云函数
//
// 共享域 7 个集合都设为「仅管理端可读写」，小程序端不再直连；
// 每个请求都用 cloud.getWXContext().OPENID 校验成员身份，不信任客户端传来的 openid。
//
// 成员都能记；空间管理（邀请 / 移除 / 解散 / 改宝宝档案 / 换疫苗方案）归 owner。
// 记录写入时自动补 authorOpenid / authorName，删除只允许记录本人
// （owner 也不例外：谁能记谁能撤自己的，谁都不能替别人删）。

const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command

const FAMILIES = 'families'
const MEMBERS = 'family_members'
const FAMILY_DATA = 'family_data'
const USER_DATA = 'user_data'
const MAX_MEMBERS = 8
const PAGE_SIZE = 100 // 云函数端单次上限 100
const MAX_PAGES = 20

// 与 miniprogram/utils/family.js 的 SHARED_KEY_META 必须逐字一致
const SHARED_KEY_META = {
  bc_feedings: { coll: 'family_feedings', unique: 'id' },
  bc_diapers: { coll: 'family_diapers', unique: 'id' },
  bc_sleeps: { coll: 'family_sleeps', unique: 'id' },
  bc_growth: { coll: 'family_growth', unique: 'id' },
  bc_family_baby: { coll: FAMILY_DATA, unique: 'type', type: 'baby' },
  bc_family_settings: { coll: FAMILY_DATA, unique: 'type', type: 'family_settings' },
  bc_vaccines: { coll: FAMILY_DATA, unique: 'type', type: 'vaccines' },
  bc_milestones: { coll: FAMILY_DATA, unique: 'type', type: 'milestones' }
}
const SHARED_COLLS = ['family_feedings', 'family_diapers', 'family_sleeps', 'family_growth', FAMILY_DATA]
const OWNER_ONLY_TYPES = ['baby', 'vaccines']
const MIGRATE_LISTS = [
  { coll: 'feedings', target: 'family_feedings' },
  { coll: 'diapers', target: 'family_diapers' },
  { coll: 'sleeps', target: 'family_sleeps' },
  { coll: 'growth', target: 'family_growth' }
]

function ok(data) {
  return { ok: true, data: data || {} }
}

function fail(e) {
  return { ok: false, error: String((e && (e.message || e.errMsg)) || e || '未知错误') }
}

function boom(code) {
  throw new Error(code)
}

function familyDocId(familyId, coll, uniqueValue) {
  return familyId + '_' + coll + '_' + uniqueValue
}

function randomId(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9)
}

// 去掉云端元数据，保留业务字段（含 authorOpenid / authorName）
function sanitize(doc) {
  const clean = Object.assign({}, doc)
  delete clean._id
  delete clean._openid
  delete clean.familyId
  delete clean.updatedAt
  delete clean.updatedBy
  return clean
}

async function readAll(coll, where) {
  const out = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await db.collection(coll).where(where).skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    out.push.apply(out, res.data)
    if (res.data.length < PAGE_SIZE) break
  }
  return out
}

async function membership(openid) {
  const res = await db.collection(MEMBERS).where({ openid: openid }).limit(1).get()
  return res.data[0] || null
}

async function assertMember(openid, familyId) {
  if (!familyId) boom('NO_FAMILY')
  const res = await db.collection(MEMBERS).where({ openid: openid, familyId: familyId }).limit(1).get()
  if (!res.data.length) boom('NOT_MEMBER')
  return res.data[0]
}

async function assertOwner(openid, familyId) {
  const member = await assertMember(openid, familyId)
  if (!member.owner) boom('OWNER_ONLY')
  return member
}

async function removeWhere(coll, where) {
  const docs = await readAll(coll, where)
  for (let i = 0; i < docs.length; i++) {
    await db.collection(coll).doc(docs[i]._id).remove()
  }
  return docs.length
}

// ---------- 空间信息 / 恢复（换设备后靠云端成员表找回 familyId） ----------

async function info(openid) {
  const member = await membership(openid)
  if (!member) return { familyId: '', myOpenid: openid, isOwner: false, members: [] }
  let family = null
  try {
    const res = await db.collection(FAMILIES).doc(member.familyId).get()
    family = res.data
  } catch (e) {
    family = null
  }
  const list = await db.collection(MEMBERS).where({ familyId: member.familyId }).limit(MAX_MEMBERS).get()
  const inviteValid = !!(family && family.inviteExpireAt && family.inviteExpireAt > Date.now())
  return {
    familyId: member.familyId,
    myOpenid: openid,
    isOwner: !!member.owner,
    babyName: (family && family.babyName) || '',
    createdAt: (family && family.createdAt) || 0,
    inviteCode: member.owner && inviteValid ? family.inviteCode : '',
    inviteExpireAt: inviteValid ? family.inviteExpireAt : 0,
    members: list.data.map(function (m) {
      return { openid: m.openid, nickname: m.nickname || '家人', owner: !!m.owner, joinedAt: m.joinedAt || 0 }
    })
  }
}

// ---------- 创建 / 邀请 / 加入 ----------

async function create(openid, payload) {
  if (await membership(openid)) boom('ALREADY_IN_FAMILY')
  // 阶段判定以客户端本地档案为准：页面入口已按 profile.stage === 'postpartum' 把过关。
  // 云端 user_data 里的 profile 只作兜底——它可能因为首次同步跳过、断网未推、换设备残留
  // 而缺失或停留在 pregnant，拿它当唯一判据会误拒产后用户（症状：本地明明是产后，
  // create 却返回 POSTPARTUM_ONLY）。云端档案读不到时也不该因此拦住建空间。
  let cloudProfile = null
  try {
    const profiles = await db.collection(USER_DATA)
      .where({ type: 'profile', _openid: openid }).limit(1).get()
    cloudProfile = profiles.data[0] && profiles.data[0].data
  } catch (e) {
    cloudProfile = null
  }
  const clientStage = String((payload && payload.stage) || '')
  const stage = clientStage || (cloudProfile && cloudProfile.stage) || ''
  // 孕期不共享、也没有宝宝档案作为共享单元；这是产品层校验，不是安全边界
  if (stage !== 'postpartum') boom('POSTPARTUM_ONLY')

  const familyId = randomId('fam')
  const nickname = String((payload && payload.nickname) || '我').slice(0, 12)
  // 宝宝名 / 出生日期同样优先用本地档案，云端可能压根没有这份快照
  const clientBaby = (payload && payload.baby) || {}
  const cloudBaby = (cloudProfile && cloudProfile.baby) || {}
  const baby = {
    name: clientBaby.name || cloudBaby.name || '',
    birthDate: clientBaby.birthDate || cloudBaby.birthDate || ''
  }
  await db.collection(FAMILIES).add({
    data: {
      _id: familyId,
      ownerOpenid: openid,
      babyName: String(baby.name || ''),
      babyBirthDate: String(baby.birthDate || ''),
      createdAt: Date.now(),
      inviteCode: '',
      inviteExpireAt: 0,
      migratedAt: 0
    }
  })
  await db.collection(MEMBERS).add({
    data: {
      _id: familyId + '_' + openid,
      familyId: familyId,
      openid: openid,
      nickname: nickname,
      owner: true,
      joinedAt: Date.now()
    }
  })
  return { familyId: familyId, myOpenid: openid }
}

async function invite(openid, payload) {
  await assertOwner(openid, payload.familyId)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length))
  const ttl = Number(payload.ttl) > 0 ? Number(payload.ttl) : 86400000
  await db.collection(FAMILIES).doc(payload.familyId).update({
    data: { inviteCode: code, inviteExpireAt: Date.now() + ttl }
  })
  return { code: code, expireAt: Date.now() + ttl }
}

async function join(openid, payload) {
  const code = String(payload.code || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(code)) boom('INVALID_CODE')
  if (await membership(openid)) boom('ALREADY_IN_FAMILY')
  const found = await db.collection(FAMILIES)
    .where({ inviteCode: code, inviteExpireAt: _.gt(Date.now()) }).limit(1).get()
  if (!found.data.length) boom('CODE_EXPIRED')
  const family = found.data[0]
  const count = await db.collection(MEMBERS).where({ familyId: family._id }).count()
  if (count.total >= MAX_MEMBERS) boom('FAMILY_FULL')

  await db.collection(MEMBERS).add({
    data: {
      _id: family._id + '_' + openid,
      familyId: family._id,
      openid: openid,
      nickname: String(payload.nickname || '家人').slice(0, 12),
      owner: false,
      joinedAt: Date.now()
    }
  })
  // 邀请码在有效期内可重复使用：一次分享到家庭群，爸爸 / 爷爷奶奶 / 月嫂
  // 都能凭同一个码加入，不用 owner 每加一个人就重新生成一次。
  // 收口靠三件事：24 小时过期、MAX_MEMBERS 人数上限、owner 手动作废 / 换新码。
  return { familyId: family._id, myOpenid: openid }
}

// owner 随时作废旧码（分享到群后担心扩散，或家人都已加入时主动关门）。
// 生成新码也会覆盖旧码，所以「换一个码」不需要单独 action。
async function revokeInvite(openid, payload) {
  await assertOwner(openid, payload.familyId)
  await db.collection(FAMILIES).doc(payload.familyId).update({
    data: { inviteCode: '', inviteExpireAt: 0 }
  })
  return { revoked: true }
}

// ---------- 退出 / 移除 / 解散 ----------

async function leave(openid, payload) {
  const member = await assertMember(openid, payload.familyId)
  if (member.owner) boom('OWNER_MUST_DISSOLVE')
  await db.collection(MEMBERS).doc(member._id).remove()
  return { left: true }
}

async function removeMember(openid, payload) {
  await assertOwner(openid, payload.familyId)
  if (!payload.openid || payload.openid === openid) boom('CANNOT_REMOVE_SELF')
  await removeWhere(MEMBERS, { familyId: payload.familyId, openid: payload.openid })
  return { removed: true }
}

async function dissolve(openid, payload) {
  await assertOwner(openid, payload.familyId)
  for (let i = 0; i < SHARED_COLLS.length; i++) {
    await removeWhere(SHARED_COLLS[i], { familyId: payload.familyId })
  }
  await removeWhere(MEMBERS, { familyId: payload.familyId })
  await db.collection(FAMILIES).doc(payload.familyId).remove()
  return { dissolved: true }
}

// ---------- 读快照（结构与 sync.fetchAll 一致，供 storage.mergeAll 直接消费） ----------

async function read(openid, payload) {
  await assertMember(openid, payload.familyId)
  const familyId = payload.familyId
  const lists = {}
  const keys = Object.keys(SHARED_KEY_META)
  for (let i = 0; i < keys.length; i++) {
    const meta = SHARED_KEY_META[keys[i]]
    if (meta.type) continue
    const docs = await readAll(meta.coll, { familyId: familyId })
    lists[keys[i]] = docs.map(sanitize)
  }
  const singles = {}
  const stamps = {}
  const singleDocs = await readAll(FAMILY_DATA, { familyId: familyId })
  singleDocs.forEach(function (doc) {
    if (doc.type && doc.data !== undefined) {
      singles[doc.type] = doc.data
      stamps[doc.type] = doc.updatedAt || 0
    }
  })
  return { lists: lists, singles: singles, singlesUpdatedAt: stamps }
}

// ---------- 写（含作者 / 冲突 / 进行中睡眠唯一 / 单例乐观锁） ----------

async function write(openid, payload) {
  const member = await assertMember(openid, payload.familyId)
  const familyId = payload.familyId
  const key = payload.key
  const meta = SHARED_KEY_META[key]
  if (!meta) boom('UNKNOWN_KEY')
  if (meta.type && OWNER_ONLY_TYPES.indexOf(meta.type) >= 0 && !member.owner) boom('OWNER_ONLY')
  const stamp = Number(payload.updatedAt) || Date.now()

  // 单例：整对象按 updatedAt 乐观锁，旧写入不覆盖新方案
  if (meta.type) {
    const exist = await db.collection(FAMILY_DATA)
      .where({ familyId: familyId, type: meta.type }).limit(1).get()
    if (exist.data.length && Number(exist.data[0].updatedAt || 0) > stamp) {
      return { conflict: true, updatedAt: exist.data[0].updatedAt }
    }
    const data = {
      familyId: familyId,
      type: meta.type,
      data: sanitize(payload.record),
      updatedAt: stamp,
      updatedBy: openid
    }
    if (exist.data.length) {
      await db.collection(FAMILY_DATA).doc(exist.data[0]._id).update({ data: data })
    } else {
      const docId = familyDocId(familyId, FAMILY_DATA, meta.type)
      try {
        await db.collection(FAMILY_DATA).add({ data: Object.assign({}, data, { _id: docId }) })
      } catch (e) {
        await db.collection(FAMILY_DATA).doc(docId).update({ data: data })
      }
    }
    return { written: true }
  }

  const coll = meta.coll
  const uniqueValue = payload.uniqueValue
  const whereUnique = { familyId: familyId }
  whereUnique[meta.unique] = uniqueValue

  if (payload.opAction === 'remove') {
    const target = await db.collection(coll).where(whereUnique).limit(1).get()
    if (!target.data.length) return { removed: true }
    const doc = target.data[0]
    // 撤销归属：别人的记录谁都不能删，owner 也不例外
    if (doc.authorOpenid && doc.authorOpenid !== openid) boom('NOT_AUTHOR')
    await db.collection(coll).doc(doc._id).remove()
    return { removed: true }
  }

  let exist = await db.collection(coll).where(whereUnique).limit(1).get()

  // 进行中睡眠唯一：已有未结束的睡眠时不新建第二条，把 id 回给客户端让其复用
  if (!exist.data.length && key === 'bc_sleeps' && payload.record && !payload.record.endTime) {
    const ongoing = await db.collection(coll)
      .where({ familyId: familyId, endTime: _.exists(false) }).limit(1).get()
    if (ongoing.data.length) {
      // 并发同点「睡着了」：不新建第二条，把状态并进已有那条，保留原作者
      const previous = ongoing.data[0]
      const merged = Object.assign({}, sanitize(payload.record), {
        familyId: familyId,
        updatedAt: stamp,
        authorOpenid: previous.authorOpenid || openid,
        authorName: previous.authorName || member.nickname || '家人'
      })
      await db.collection(coll).doc(previous._id).update({ data: merged })
      return { mergedInto: previous[meta.unique] }
    }
  }

  const record = sanitize(payload.record)
  if (!record.authorOpenid) {
    record.authorOpenid = (exist.data[0] && exist.data[0].authorOpenid) || openid
    record.authorName = (exist.data[0] && exist.data[0].authorName) || member.nickname || '家人'
  }
  const data = Object.assign({}, record, { familyId: familyId, updatedAt: stamp })
  if (exist.data.length) {
    await db.collection(coll).doc(exist.data[0]._id).update({ data: data })
    return { written: true }
  }
  const docId = familyDocId(familyId, coll, uniqueValue)
  try {
    await db.collection(coll).add({ data: Object.assign({}, data, { _id: docId }) })
  } catch (e) {
    // _id 已存在（并发 / 上次 add 成功但回包丢失）退化为覆盖更新
    await db.collection(coll).doc(docId).update({ data: data })
  }
  return { written: true }
}

// ---------- 首次建空间时把私有域 6 类数据搬到共享域（幂等，可重跑） ----------

async function migrate(openid, payload) {
  const member = await assertOwner(openid, payload.familyId)
  const familyId = payload.familyId
  let family = null
  try {
    family = (await db.collection(FAMILIES).doc(familyId).get()).data
  } catch (e) {
    family = null
  }
  if (family && family.migratedAt) return { migrated: true, count: 0 }

  let count = 0
  for (let i = 0; i < MIGRATE_LISTS.length; i++) {
    const item = MIGRATE_LISTS[i]
    const docs = await readAll(item.coll, { _openid: openid })
    for (let j = 0; j < docs.length; j++) {
      const record = sanitize(docs[j])
      if (!record.id) record.id = randomId('mig')
      record.authorOpenid = openid
      record.authorName = member.nickname || '我'
      const docId = familyDocId(familyId, item.target, record.id)
      const data = Object.assign({}, record, { familyId: familyId, updatedAt: Date.now() })
      try {
        await db.collection(item.target).add({ data: Object.assign({}, data, { _id: docId }) })
      } catch (e) {
        await db.collection(item.target).doc(docId).update({ data: data })
      }
      count++
    }
  }
  // 疫苗方案与里程碑：从私有 user_data 复制到共享 family_data
  const singles = await db.collection(USER_DATA)
    .where({ _openid: openid, type: _.in(['vaccines', 'milestones']) }).limit(10).get()
  for (let i = 0; i < singles.data.length; i++) {
    const doc = singles.data[i]
    const docId = familyDocId(familyId, FAMILY_DATA, doc.type)
    const data = {
      familyId: familyId, type: doc.type, data: doc.data,
      updatedAt: doc.updatedAt || Date.now(), updatedBy: openid
    }
    try {
      await db.collection(FAMILY_DATA).add({ data: Object.assign({}, data, { _id: docId }) })
    } catch (e) {
      await db.collection(FAMILY_DATA).doc(docId).update({ data: data })
    }
    count++
  }
  // 私有侧副本删掉，避免下次回流时又合回来（共享域已有幂等副本，重跑安全）
  for (let i = 0; i < MIGRATE_LISTS.length; i++) {
    await removeWhere(MIGRATE_LISTS[i].coll, { _openid: openid })
  }
  await db.collection(FAMILIES).doc(familyId).update({ data: { migratedAt: Date.now() } })
  return { migrated: true, count: count }
}

async function diagnose(openid, payload) {
  await assertMember(openid, payload.familyId)
  const missing = []
  const colls = [FAMILIES, MEMBERS].concat(SHARED_COLLS)
  for (let i = 0; i < colls.length; i++) {
    try {
      await db.collection(colls[i]).limit(1).get()
    } catch (e) {
      missing.push(colls[i])
    }
  }
  return { missing: missing }
}

exports.main = async function (event) {
  const ctx = cloud.getWXContext()
  const openid = ctx.OPENID
  if (!openid) return fail('NO_OPENID')
  const action = event && event.action
  try {
    switch (action) {
      case 'info': return ok(await info(openid))
      case 'create': return ok(await create(openid, event))
      case 'invite': return ok(await invite(openid, event))
      case 'revokeInvite': return ok(await revokeInvite(openid, event))
      case 'join': return ok(await join(openid, event))
      case 'leave': return ok(await leave(openid, event))
      case 'removeMember': return ok(await removeMember(openid, event))
      case 'dissolve': return ok(await dissolve(openid, event))
      case 'read': return ok(await read(openid, event))
      case 'write': return ok(await write(openid, event))
      case 'migrate': return ok(await migrate(openid, event))
      case 'diagnose': return ok(await diagnose(openid, event))
      default: return fail('UNKNOWN_ACTION')
    }
  } catch (e) {
    console.error('[family] ' + action + ' failed', e)
    return fail(e)
  }
}
