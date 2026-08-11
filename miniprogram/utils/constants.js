const PROVINCES = [
  { name: '北京', extraDays: 30, paternityDays: 15 },
  { name: '上海', extraDays: 30, paternityDays: 10 },
  { name: '广东', extraDays: 80, paternityDays: 15 },
  { name: '浙江', extraDays: 30, paternityDays: 15 },
  { name: '江苏', extraDays: 30, paternityDays: 15 },
  { name: '四川', extraDays: 30, paternityDays: 20 },
  { name: '湖北', extraDays: 30, paternityDays: 15 },
  { name: '湖南', extraDays: 30, paternityDays: 20 },
  { name: '山东', extraDays: 60, paternityDays: 7 },
  { name: '河南', extraDays: 30, paternityDays: 30 },
  { name: '福建', extraDays: 30, paternityDays: 15 },
  { name: '其他', extraDays: 0, paternityDays: 15 }
]

const HOSPITAL_BAG_TEMPLATE = {
  full: [
    {
      id: 'docs',
      name: '证件类',
      items: [
        { id: 'id', name: '身份证及复印件', quantity: '2份', checked: false },
        { id: 'insurance', name: '医保卡', quantity: '1', checked: false },
        { id: 'book', name: '产检手册', quantity: '1', checked: false },
        { id: 'bank', name: '银行卡', quantity: '1', checked: false }
      ]
    },
    {
      id: 'mom',
      name: '妈妈用品',
      items: [
        { id: 'pad', name: '产褥垫', quantity: '10片', checked: false },
        { id: 'sanitary', name: '产妇卫生巾', quantity: '2包', checked: false },
        { id: 'bra', name: '哺乳文胸', quantity: '2件', checked: false },
        { id: 'cup', name: '吸管杯', quantity: '1', checked: false },
        { id: 'slippers', name: '防滑拖鞋', quantity: '1双', checked: false },
        { id: 'toothbrush', name: '牙刷牙膏', quantity: '1套', checked: false }
      ]
    },
    {
      id: 'baby',
      name: '宝宝用品',
      items: [
        { id: 'diaper', name: '新生儿纸尿裤', quantity: '30片', checked: false },
        { id: 'clothes', name: '和尚服', quantity: '3套', checked: false },
        { id: 'blanket', name: '包被', quantity: '1', checked: false },
        { id: 'wipes', name: '婴儿湿巾', quantity: '1包', checked: false },
        { id: 'hat', name: '婴儿帽', quantity: '1', checked: false }
      ]
    },
    {
      id: 'other',
      name: '其他',
      items: [
        { id: 'charger', name: '手机充电器', quantity: '1', checked: false },
        { id: 'snack', name: '补充能量零食', quantity: '若干', checked: false },
        { id: 'bag', name: '待产收纳袋', quantity: '2', checked: false }
      ]
    }
  ],
  natural: ['docs', 'mom', 'baby', 'other'],
  cesarean: ['docs', 'mom', 'baby', 'other']
}

// 备孕清单模板：孕前检查 + 健康准备（叶酸打卡单独管理）
const PRECONCEPTION_CHECKLIST_TEMPLATE = [
  {
    id: 'mom-exam',
    name: '女方检查',
    items: [
      { id: 'blood', name: '血常规 + 血型', checked: false },
      { id: 'urine', name: '尿常规', checked: false },
      { id: 'liver', name: '肝功能 + 乙肝五项', checked: false },
      { id: 'torch', name: 'TORCH 四项（弓形虫/风疹等）', checked: false },
      { id: 'thyroid', name: '甲状腺功能', checked: false },
      { id: 'gyn', name: '妇科检查 + B 超', checked: false },
      { id: 'leukorrhea', name: '白带常规', checked: false },
      { id: 'dental', name: '口腔检查（孕期不宜拔牙）', checked: false }
    ]
  },
  {
    id: 'dad-exam',
    name: '男方检查',
    items: [
      { id: 'semen', name: '精液常规', checked: false },
      { id: 'dad-blood', name: '血常规 + 肝功能', checked: false }
    ]
  },
  {
    id: 'vaccine',
    name: '疫苗与健康',
    items: [
      { id: 'rubella', name: '风疹疫苗（接种后避孕 3 个月）', checked: false },
      { id: 'hepb', name: '乙肝疫苗（如抗体阴性）', checked: false },
      { id: 'dental-fix', name: '完成口腔治疗', checked: false },
      { id: 'no-smoke', name: '戒烟戒酒 ≥ 3 个月', checked: false }
    ]
  },
  {
    id: 'lifestyle',
    name: '生活方式',
    items: [
      { id: 'folate-habit', name: '每日叶酸 400μg（孕前 3 个月起）', checked: false },
      { id: 'sleep', name: '规律作息，避免熬夜', checked: false },
      { id: 'weight', name: 'BMI 调整至 18.5~24', checked: false },
      { id: 'exercise', name: '每周中等强度运动 ≥ 150 分钟', checked: false }
    ]
  }
]

// 国家免疫规划疫苗（一类疫苗）时间表，ageMonths 为应种月龄
const VACCINE_SCHEDULE = [
  { id: 'bcg', name: '卡介苗', dose: '1 针', ageMonths: 0 },
  { id: 'hepb1', name: '乙肝疫苗', dose: '第 1 针', ageMonths: 0 },
  { id: 'hepb2', name: '乙肝疫苗', dose: '第 2 针', ageMonths: 1 },
  { id: 'ipv1', name: '脊灰灭活疫苗', dose: '第 1 针', ageMonths: 2 },
  { id: 'ipv2', name: '脊灰疫苗', dose: '第 2 针', ageMonths: 3 },
  { id: 'dtap1', name: '百白破疫苗', dose: '第 1 针', ageMonths: 3 },
  { id: 'ipv3', name: '脊灰疫苗', dose: '第 3 针', ageMonths: 4 },
  { id: 'dtap2', name: '百白破疫苗', dose: '第 2 针', ageMonths: 4 },
  { id: 'dtap3', name: '百白破疫苗', dose: '第 3 针', ageMonths: 5 },
  { id: 'hepb3', name: '乙肝疫苗', dose: '第 3 针', ageMonths: 6 },
  { id: 'mpsva1', name: 'A 群流脑疫苗', dose: '第 1 针', ageMonths: 6 },
  { id: 'mmr1', name: '麻腮风疫苗', dose: '第 1 针', ageMonths: 8 },
  { id: 'je1', name: '乙脑减毒疫苗', dose: '第 1 针', ageMonths: 8 },
  { id: 'mpsva2', name: 'A 群流脑疫苗', dose: '第 2 针', ageMonths: 9 },
  { id: 'dtap4', name: '百白破疫苗', dose: '第 4 针', ageMonths: 18 },
  { id: 'mmr2', name: '麻腮风疫苗', dose: '第 2 针', ageMonths: 18 },
  { id: 'hepa1', name: '甲肝疫苗', dose: '第 1 针', ageMonths: 18 },
  { id: 'je2', name: '乙脑疫苗', dose: '第 2 针', ageMonths: 24 },
  { id: 'mpsvac1', name: 'A+C 群流脑疫苗', dose: '第 1 针', ageMonths: 36 },
  { id: 'ipv4', name: '脊灰疫苗', dose: '第 4 针', ageMonths: 48 },
  { id: 'dt', name: '白破疫苗', dose: '1 针', ageMonths: 72 },
  { id: 'mpsvac2', name: 'A+C 群流脑疫苗', dose: '第 2 针', ageMonths: 72 }
]

// 发育里程碑（typical 为典型出现月龄区间）
const MILESTONE_LIST = [
  { id: 'head', name: '抬头', icon: '🙆', typical: '2~3 个月' },
  { id: 'roll', name: '翻身', icon: '🔄', typical: '4~6 个月' },
  { id: 'sit', name: '独坐', icon: '🪑', typical: '6~7 个月' },
  { id: 'tooth', name: '长第一颗牙', icon: '🦷', typical: '6~8 个月' },
  { id: 'crawl', name: '爬行', icon: '🐾', typical: '8~9 个月' },
  { id: 'stand', name: '扶站', icon: '🧍', typical: '9~10 个月' },
  { id: 'talk', name: '叫爸爸/妈妈', icon: '🗣', typical: '10~14 个月' },
  { id: 'walk', name: '独立行走', icon: '🚶', typical: '12~15 个月' }
]

// 工具按人生阶段分组：备孕 / 孕期 / 产后喂养
const TOOL_GROUPS = [
  {
    id: 'preconception',
    title: '备孕',
    tools: [
      { id: 'cycle', name: '周期日历', icon: '🗓', path: '/pages/cycle/index', color: '#F48FB1' },
      { id: 'bbt', name: '基础体温', icon: '🌡', path: '/pages/bbt/index', color: '#FF8A65' },
      { id: 'ovulation-test', name: '排卵试纸', icon: '🧪', path: '/pages/ovulation-test/index', color: '#BA68C8' },
      { id: 'intercourse', name: '同房记录', icon: '💑', path: '/pages/intercourse/index', color: '#E57373' },
      { id: 'preconception-checklist', name: '备孕清单', icon: '✅', path: '/pages/preconception-checklist/index', color: '#81C784' }
    ]
  },
  {
    id: 'pregnancy',
    title: '孕期',
    tools: [
      { id: 'kick', name: '数胎动', icon: '👣', path: '/pages/kick/index', color: '#FF8A80' },
      { id: 'contraction', name: '数宫缩', icon: '⏱', path: '/pages/contraction/index', color: '#80CBC4' },
      { id: 'fetal-weight', name: '胎儿体重', icon: '⚖️', path: '/pages/fetal-weight/index', color: '#FFB74D' },
      { id: 'maternal-weight', name: '孕妇体重', icon: '📊', path: '/pages/maternal-weight/index', color: '#9575CD' },
      { id: 'maternity-leave', name: '产假计算', icon: '📅', path: '/pages/maternity-leave/index', color: '#4FC3F7' },
      { id: 'allowance', name: '生育津贴', icon: '💰', path: '/pages/allowance/index', color: '#FFD54F' },
      { id: 'hospital-bag', name: '待产包', icon: '🎒', path: '/pages/hospital-bag/index', color: '#A1887F' },
      { id: 'nipt', name: '无创计算', icon: '🧬', path: '/pages/nipt/index', color: '#F06292', badge: '趣味猜测' }
    ]
  },
  {
    id: 'postpartum',
    title: '产后喂养',
    tools: [
      { id: 'feeding', name: '喂养记录', icon: '🍼', path: '/pages/feeding/index', color: '#FF8A80' },
      { id: 'diaper', name: '尿布记录', icon: '🧷', path: '/pages/diaper/index', color: '#4FC3F7' },
      { id: 'sleep', name: '睡眠记录', icon: '😴', path: '/pages/sleep/index', color: '#9575CD' },
      { id: 'growth', name: '生长曲线', icon: '📈', path: '/pages/growth/index', color: '#66BB6A' },
      { id: 'vaccine', name: '疫苗计划', icon: '💉', path: '/pages/vaccine/index', color: '#26A69A' },
      { id: 'milestone', name: '里程碑', icon: '🌟', path: '/pages/milestone/index', color: '#FFA726' }
    ]
  }
]

const TOOL_LIST = TOOL_GROUPS.reduce((list, group) => list.concat(group.tools), [])

module.exports = {
  PROVINCES,
  HOSPITAL_BAG_TEMPLATE,
  PRECONCEPTION_CHECKLIST_TEMPLATE,
  VACCINE_SCHEDULE,
  MILESTONE_LIST,
  TOOL_GROUPS,
  TOOL_LIST
}
