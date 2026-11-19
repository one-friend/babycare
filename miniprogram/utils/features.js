/**
 * 功能开关 · 集中管理阶段性开放能力
 *
 * 备孕相关页面仍在 app.json 中注册，数据模型与工具实现也完整保留，
 * 但通过此开关从所有入口隐藏，便于后续一键恢复。
 * 恢复方式：把 preconception 改为 true，并把 'preconception' 加回 ENABLED_STAGES / ENABLED_GROUP_IDS。
 *
 * 胎儿体重 / 产假计算 / 生育津贴三页同理：页面、公式与本地历史数据全部保留，
 * 只按 HIDDEN_TOOL_IDS 从工具分组与首页移除入口；恢复时清空该数组即可。
 *
 * 宝宝共享空间（2026-11-19）：familySharing 打开后入口可见，但空间必须由用户主动创建，
 * 没建空间时所有读写仍走原有私有链路，行为与改造前完全一致——这是天然的灰度开关，
 * 不需要再把开关设成 false。彻底隐藏入口时才把它关掉。
 */
const FEATURES = {
  preconception: false,
  cloudSync: true,
  familySharing: true
}

const ENABLED_STAGES = ['pregnant', 'postpartum']
const ENABLED_GROUP_IDS = ['pregnancy', 'postpartum']

// 阶段性隐藏的工具 id：只关入口，不删页面 / 公式 / 历史数据
const HIDDEN_TOOL_IDS = ['fetal-weight', 'maternity-leave', 'allowance']

function isStageEnabled(stage) {
  return ENABLED_STAGES.indexOf(stage) !== -1
}

function isGroupEnabled(groupId) {
  return ENABLED_GROUP_IDS.indexOf(groupId) !== -1
}

function isToolEnabled(toolId) {
  return HIDDEN_TOOL_IDS.indexOf(toolId) === -1
}

module.exports = {
  FEATURES,
  ENABLED_STAGES,
  ENABLED_GROUP_IDS,
  HIDDEN_TOOL_IDS,
  isStageEnabled,
  isGroupEnabled,
  isToolEnabled
}
