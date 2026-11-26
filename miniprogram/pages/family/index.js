const storage = require('../../utils/storage')
const family = require('../../utils/family')

// 云函数错误码 -> 用户能看懂的文案；不写「已开启 / 已成功」这类兜不住的假状态
function mapError(e) {
  const msg = String((e && e.message) || e || '')
  const map = {
    POSTPARTUM_ONLY: '请先在「我的 → 档案」把阶段设为产后，再创建宝宝空间',
    ALREADY_IN_FAMILY: '你已在一个宝宝空间里',
    INVALID_CODE: '邀请码是 6 位字母或数字',
    CODE_EXPIRED: '邀请码已失效，请让家人重新生成',
    FAMILY_FULL: '空间人数已满',
    NOT_MEMBER: '你已不在这个空间',
    OWNER_ONLY: '只有创建者能执行此操作',
    OWNER_MUST_DISSOLVE: '创建者请先解散空间',
    NOT_AUTHOR: '只能撤销自己记的那一笔',
    NO_FAMILY: '还没有加入宝宝空间'
  }
  for (const key in map) {
    if (msg.indexOf(key) >= 0) return map[key]
  }
  return msg || '操作失败，请稍后重试'
}

Page({
  data: {
    enabled: false,
    active: false,
    isOwner: false,
    canCreate: false,
    loading: true,
    busy: false,
    nickname: '',
    joinCode: '',
    inviteCode: '',
    info: null,
    members: [],
    notice: ''
  },

  onLoad(options) {
    const code = options && options.code ? String(options.code).toUpperCase() : ''
    if (code) this.setData({ joinCode: code })
  },

  onShow() {
    this.refresh()
  },

  refresh() {
    const profile = storage.getProfile() || {}
    const status = family.getStatus()
    this.setData({
      enabled: status.enabled,
      active: status.active,
      isOwner: status.isOwner,
      canCreate: profile.stage === 'postpartum'
    })
    if (!status.active) {
      this.setData({ loading: false, info: null, members: [], inviteCode: '' })
      return
    }
    this.setData({ loading: true, notice: '' })
    family.getInfo()
      .then((info) => {
        this.setData({
          loading: false,
          info,
          isOwner: !!info.isOwner,
          inviteCode: info.inviteCode || '',
          members: (info.members || []).map((m) => Object.assign({}, m, {
            isMe: m.openid === info.myOpenid
          }))
        })
      })
      .catch((e) => {
        this.setData({ loading: false, notice: mapError(e) })
      })
  },

  onNickname(e) {
    this.setData({ nickname: e.detail.value })
  },

  onCode(e) {
    this.setData({ joinCode: e.detail.value.toUpperCase() })
  },

  createSpace() {
    if (!this.data.canCreate) {
      wx.showToast({ title: '产后档案设置后即可创建', icon: 'none' })
      return
    }
    if (this.data.busy) return
    this.setData({ busy: true, notice: '' })
    // 带上本地档案快照：云端私有档案可能还没同步，只让云函数自己读会误报 POSTPARTUM_ONLY
    family.createSpace(this.data.nickname.trim() || '我', storage.getProfile() || {})
      .then(() => family.migrate().catch((e) => {
        // 迁移失败不阻塞建空间：幂等，下次同步前可重试
        console.warn('[family] 首次迁移未完成', e)
      }))
      .then(() => storage.syncFromCloud())
      .then(() => {
        this.setData({ busy: false })
        wx.showToast({ title: '空间已创建', icon: 'none' })
        this.refresh()
      })
      .catch((e) => {
        this.setData({ busy: false, notice: mapError(e) })
      })
  },

  joinSpace() {
    const code = this.data.joinCode.trim().toUpperCase()
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      wx.showToast({ title: '请输入 6 位邀请码', icon: 'none' })
      return
    }
    if (this.data.busy) return
    this.setData({ busy: true, notice: '' })
    family.joinSpace(code, this.data.nickname.trim() || '家人')
      .then(() => storage.syncFromCloud())
      .then(() => {
        this.setData({ busy: false })
        // 首页可能已在页面栈里（分享卡片进来时也会预加载），立刻广播一次，
        // 不等用户手动切 Tab 才由 onShow 重读档案
        const app = getApp()
        if (app && typeof app.notifyCloudUpdate === 'function') app.notifyCloudUpdate()
        wx.showToast({ title: '已加入空间', icon: 'none' })
        this.refresh()
      })
      .catch((e) => {
        this.setData({ busy: false, notice: mapError(e) })
      })
  },

  makeInvite() {
    if (this.data.busy) return
    const hadCode = !!this.data.inviteCode
    this.setData({ busy: true, notice: '' })
    family.invite()
      .then((res) => {
        this.setData({ busy: false, inviteCode: res.code })
        wx.showToast({ title: hadCode ? '已换新码，旧码失效' : '邀请码已生成', icon: 'none' })
      })
      .catch((e) => {
        this.setData({ busy: false, notice: mapError(e) })
      })
  },

  revokeInvite() {
    if (!this.data.inviteCode || this.data.busy) return
    this.setData({ busy: true, notice: '' })
    family.revokeInvite()
      .then(() => {
        this.setData({ busy: false, inviteCode: '' })
        wx.showToast({ title: '邀请码已作废', icon: 'none' })
      })
      .catch((e) => {
        this.setData({ busy: false, notice: mapError(e) })
      })
  },

  copyCode() {
    if (!this.data.inviteCode) return
    wx.setClipboardData({ data: this.data.inviteCode })
  },

  onShareAppMessage() {
    return {
      title: '来「慢慢记」一起记录宝宝的成长',
      path: '/pages/family/index?code=' + (this.data.inviteCode || '')
    }
  },

  removeMember(e) {
    const openid = e.currentTarget.dataset.openid
    wx.showModal({
      title: '移除成员',
      content: '移除后对方不再看到共同记录，确定吗？',
      success: (res) => {
        if (!res.confirm) return
        family.removeMember(openid)
          .then(() => this.refresh())
          .catch((err) => this.setData({ notice: mapError(err) }))
      }
    })
  },

  onExitTap() {
    const owner = this.data.isOwner
    wx.showModal({
      title: owner ? '解散空间' : '退出空间',
      content: owner
        ? '解散后云端共同记录会被删除，且不可恢复。确定吗？'
        : '退出后本机不再显示共同记录，云端记录仍为家人保留。',
      confirmText: owner ? '解散' : '退出',
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        const task = owner ? family.dissolveSpace() : family.leaveSpace()
        task
          .then(() => {
            storage.clearSharedLocal()
            this.setData({ inviteCode: '', joinCode: '', notice: '' })
            wx.showToast({ title: owner ? '已解散' : '已退出', icon: 'none' })
            this.refresh()
          })
          .catch((e) => this.setData({ notice: mapError(e) }))
      }
    })
  }
})
