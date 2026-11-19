const storage = require('../../utils/storage')
const vaccineUtil = require('../../utils/vaccine')
const { formatDate } = require('../../utils/date')

const DATE_START = '2000-01-01'
const DATE_END = '2045-12-31'

Page({
  data: {
    hasBaby: false,
    birthDate: '',
    today: '',
    dateStart: DATE_START,
    dateEnd: DATE_END,

    planOptions: [],
    activePlanId: '',
    activePlanName: '',
    groups: [],
    doneCount: 0,
    totalCount: 0,
    nextText: '',

    chooseVisible: false,
    templateOptions: [],
    chosenTemplate: vaccineUtil.RECOMMENDED_PLAN_ID,

    checkVisible: false,
    checkItem: {},
    checkDate: '',

    editVisible: false,
    editMode: 'edit',
    editId: '',
    editName: '',
    editDose: '',
    editDueDate: '',
    editDoneDate: '',
    editNote: '',
    editShift: false,
    editEnabled: true,

    manageVisible: false
  },

  onShow() {
    this.loadPlan()
  },

  onHide() {
    this.setData({
      chooseVisible: false,
      checkVisible: false,
      editVisible: false,
      manageVisible: false
    })
  },

  loadPlan() {
    const profile = storage.getProfile() || {}
    const baby = profile.baby || {}
    if (!baby.birthDate) {
      this.setData({ hasBaby: false })
      return
    }

    const data = storage.getVaccines()
    // 出生日期改了才重算应种日：只重算未手动锁定、未接种的模板针次，不动已接种日期
    if (data.basedOnBirth !== baby.birthDate) {
      Object.keys(data.plans).forEach((id) => vaccineUtil.recomputeDueDates(data.plans[id], baby.birthDate))
      data.basedOnBirth = baby.birthDate
      storage.saveVaccines(data)
    }

    const plan = vaccineUtil.getActivePlan(data)
    const today = formatDate(new Date())
    const view = vaccineUtil.buildView(plan, today, baby.birthDate)
    const options = vaccineUtil.getPlanOptions(data)

    this.setData({
      hasBaby: true,
      birthDate: baby.birthDate,
      today,
      planOptions: options,
      activePlanId: data.activePlanId,
      activePlanName: plan.name,
      groups: view.groups,
      doneCount: view.doneCount,
      totalCount: view.totalCount,
      nextText: view.nextText,
      chooseVisible: !data.initialized,
      templateOptions: vaccineUtil.getTemplateOptions(),
      chosenTemplate: vaccineUtil.RECOMMENDED_PLAN_ID
    })
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/edit' })
  },

  noop() {},

  closeSheets() {
    this.setData({ checkVisible: false, editVisible: false, manageVisible: false })
  },

  // ---------- 方案：首次选择 / 切换 / 管理 ----------

  onChooseTemplate(e) {
    this.setData({ chosenTemplate: e.currentTarget.dataset.id })
  },

  confirmChoose() {
    const planId = this.data.chosenTemplate
    const plan = vaccineUtil.createPlan(planId, this.data.birthDate)
    const plans = {}
    plans[planId] = plan
    storage.saveVaccines({
      version: vaccineUtil.VAX_VERSION,
      initialized: true,
      activePlanId: planId,
      basedOnBirth: this.data.birthDate,
      plans
    })
    this.setData({ chooseVisible: false })
    this.loadPlan()
  },

  onSwitchPlan(e) {
    const data = storage.getVaccines()
    const id = e.currentTarget.dataset.id
    if (!data.plans[id] || id === data.activePlanId) return
    data.activePlanId = id
    storage.saveVaccines(data)
    this.loadPlan()
  },

  onOpenManage() {
    const data = storage.getVaccines()
    const templates = vaccineUtil.getTemplateOptions().map((t) =>
      Object.assign({}, t, { exists: !!data.plans[t.id] })
    )
    this.setData({ manageVisible: true, templateOptions: templates })
  },

  onAddPlan(e) {
    const id = e.currentTarget.dataset.id
    const data = storage.getVaccines()
    if (!data.plans[id]) {
      data.plans[id] = vaccineUtil.createPlan(id, this.data.birthDate)
    }
    data.activePlanId = id
    storage.saveVaccines(data)
    this.setData({ manageVisible: false })
    this.loadPlan()
  },

  onDuplicatePlan() {
    const data = storage.getVaccines()
    const source = vaccineUtil.getActivePlan(data)
    const id = `custom_${storage.generateId()}`
    const copy = vaccineUtil.duplicatePlan(source, id, `${source.name} 副本`)
    data.plans[id] = copy
    data.activePlanId = id
    storage.saveVaccines(data)
    this.setData({ manageVisible: false })
    this.loadPlan()
  },

  onResetPlan() {
    wx.showModal({
      title: '恢复本方案默认',
      content: '会按内置模板重建针次与应种日，已打卡的记录会保留。手动改过的名称、日期、备注会被重置。',
      confirmText: '恢复默认',
      success: (res) => {
        if (!res.confirm) return
        const data = storage.getVaccines()
        const plan = vaccineUtil.getActivePlan(data)
        data.plans[plan.id] = vaccineUtil.resetPlan(plan, this.data.birthDate)
        storage.saveVaccines(data)
        this.setData({ manageVisible: false })
        this.loadPlan()
      }
    })
  },

  onDeletePlan() {
    const data = storage.getVaccines()
    const ids = Object.keys(data.plans)
    if (ids.length < 2) {
      wx.showToast({ title: '至少保留一套方案', icon: 'none' })
      return
    }
    wx.showModal({
      title: '删除当前方案',
      content: `确定删除「${this.data.activePlanName}」及其打卡记录吗？`,
      confirmText: '删除',
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        delete data.plans[data.activePlanId]
        data.activePlanId = Object.keys(data.plans)[0]
        storage.saveVaccines(data)
        this.setData({ manageVisible: false })
        this.loadPlan()
      }
    })
  },

  // ---------- 打卡（可补录日期） ----------

  onToggleCheck(e) {
    const { id, done, name, dose } = e.currentTarget.dataset
    if (done) {
      wx.showModal({
        title: '取消接种记录',
        content: `确定取消「${name} ${dose}」的接种记录吗？`,
        confirmText: '取消记录',
        confirmColor: '#C45B53',
        success: (res) => {
          if (!res.confirm) return
          this.updateItem(id, (item) => {
            item.doneDate = ''
            item.doneName = ''
          })
        }
      })
      return
    }
    this.setData({
      checkVisible: true,
      checkItem: { id, name, dose },
      checkDate: this.data.today
    })
  },

  onCheckDateChange(e) {
    this.setData({ checkDate: e.detail.value })
  },

  confirmCheck() {
    const date = vaccineUtil.isoDate(this.data.checkDate)
    if (!date) {
      wx.showToast({ title: '请选择接种日期', icon: 'none' })
      return
    }
    this.updateItem(this.data.checkItem.id, (item) => {
      item.doneDate = date
      item.doneName = `${item.name} ${item.dose}`.trim()
    })
    this.setData({ checkVisible: false })
  },

  // ---------- 编辑 / 添加单针 ----------

  onAddItem() {
    this.setData({
      editVisible: true,
      editMode: 'add',
      editId: '',
      editName: '',
      editDose: '',
      editDueDate: this.data.today,
      editDoneDate: '',
      editNote: '',
      editShift: false,
      editEnabled: true
    })
  },

  onEditItem(e) {
    const data = storage.getVaccines()
    const plan = vaccineUtil.getActivePlan(data)
    const item = plan.items.find((v) => v.id === e.currentTarget.dataset.id)
    if (!item) return
    this.setData({
      editVisible: true,
      editMode: 'edit',
      editId: item.id,
      editName: item.name,
      editDose: item.dose,
      editDueDate: item.dueDate || this.data.today,
      editDoneDate: item.doneDate || '',
      editNote: item.note || '',
      editShift: false,
      editEnabled: item.enabled
    })
  },

  onEditInput(e) {
    const field = e.currentTarget.dataset.field
    const patch = {}
    patch[field] = e.detail.value
    this.setData(patch)
  },

  onEditDateChange(e) {
    const field = e.currentTarget.dataset.field
    const patch = {}
    patch[field] = e.detail.value
    this.setData(patch)
  },

  onToggleShift() {
    this.setData({ editShift: !this.data.editShift })
  },

  onClearDoneDate() {
    this.setData({ editDoneDate: '' })
  },

  saveEdit() {
    const name = String(this.data.editName || '').trim()
    if (!name) {
      wx.showToast({ title: '请填写疫苗名称', icon: 'none' })
      return
    }
    const dose = String(this.data.editDose || '').trim()
    const dueDate = vaccineUtil.isoDate(this.data.editDueDate)
    const doneDate = vaccineUtil.isoDate(this.data.editDoneDate)
    const note = String(this.data.editNote || '').trim()
    const data = storage.getVaccines()
    const plan = vaccineUtil.getActivePlan(data)
    let shifted = 0

    if (this.data.editMode === 'add') {
      const item = vaccineUtil.makeCustomItem({
        id: storage.generateId(),
        name,
        dose,
        dueDate,
        note
      })
      if (doneDate) {
        item.doneDate = doneDate
        item.doneName = `${name} ${dose}`.trim()
      }
      plan.items.push(item)
    } else {
      const item = plan.items.find((v) => v.id === this.data.editId)
      if (!item) return
      const oldDue = item.dueDate
      const dueChanged = dueDate !== oldDue
      item.name = name
      item.dose = dose
      item.dueDate = dueDate
      item.doneDate = doneDate
      item.doneName = doneDate ? `${name} ${dose}`.trim() : ''
      item.note = note
      item.enabled = this.data.editEnabled
      if (dueChanged) item.dateLocked = true
      if (dueChanged && this.data.editShift) {
        shifted = vaccineUtil.shiftFollowing(plan, item.id, oldDue, dueDate)
      }
    }

    storage.saveVaccines(data)
    this.setData({ editVisible: false })
    this.loadPlan()
    if (shifted) wx.showToast({ title: `已顺延 ${shifted} 针`, icon: 'none' })
  },

  onToggleEnabled() {
    const data = storage.getVaccines()
    const plan = vaccineUtil.getActivePlan(data)
    const item = plan.items.find((v) => v.id === this.data.editId)
    if (!item) return
    item.enabled = !item.enabled
    storage.saveVaccines(data)
    this.setData({ editVisible: false, editEnabled: item.enabled })
    this.loadPlan()
  },

  onDeleteItem() {
    wx.showModal({
      title: '删除这一针',
      content: '确定从当前方案里删掉这一针吗？已打卡的历史记录也会一起移除。',
      confirmText: '删除',
      confirmColor: '#C45B53',
      success: (res) => {
        if (!res.confirm) return
        const data = storage.getVaccines()
        const plan = vaccineUtil.getActivePlan(data)
        plan.items = plan.items.filter((v) => v.id !== this.data.editId)
        storage.saveVaccines(data)
        this.setData({ editVisible: false })
        this.loadPlan()
      }
    })
  },

  // 统一落库：所有单针改动都走这里，保存后重算页面视图
  updateItem(id, mutate) {
    const data = storage.getVaccines()
    const plan = vaccineUtil.getActivePlan(data)
    const item = plan.items.find((v) => v.id === id)
    if (!item) return
    mutate(item)
    storage.saveVaccines(data)
    this.loadPlan()
  }
})
