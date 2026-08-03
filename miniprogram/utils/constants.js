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

const TOOL_LIST = [
  { id: 'kick', name: '数胎动', icon: '👣', path: '/pages/kick/index', color: '#FF8A80' },
  { id: 'contraction', name: '数宫缩', icon: '⏱', path: '/pages/contraction/index', color: '#80CBC4' },
  { id: 'fetal-weight', name: '胎儿体重', icon: '⚖️', path: '/pages/fetal-weight/index', color: '#FFB74D' },
  { id: 'maternal-weight', name: '孕妇体重', icon: '📊', path: '/pages/maternal-weight/index', color: '#9575CD' },
  { id: 'maternity-leave', name: '产假计算', icon: '📅', path: '/pages/maternity-leave/index', color: '#4FC3F7' },
  { id: 'allowance', name: '生育津贴', icon: '💰', path: '/pages/allowance/index', color: '#FFD54F' },
  { id: 'hospital-bag', name: '待产包', icon: '🎒', path: '/pages/hospital-bag/index', color: '#A1887F' },
  { id: 'nipt', name: '无创计算', icon: '🧬', path: '/pages/nipt/index', color: '#F06292', badge: '趣味猜测' }
]

module.exports = {
  PROVINCES,
  HOSPITAL_BAG_TEMPLATE,
  TOOL_LIST
}
