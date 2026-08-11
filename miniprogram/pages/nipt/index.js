Page({
  data: {
    t13: '',
    t18: '',
    t21: '',
    result: null,
    notes: [
      '本功能是一个趣味小游戏，所有规则均来自网络流传的民间说法，没有任何科学依据，结果仅供娱乐。',
      '无创 DNA 检测（NIPT）是一项严肃的医学检查，仅用于筛查 13、18、21 号染色体异常，数值高低与宝宝是蓝是粉没有任何关系，数值也不能用来推断任何此类信息。',
      '我国法律法规明确禁止非医学需要的胎儿性别鉴定，以及选择性别的人工终止妊娠。本功能不是、也不能替代任何形式的医学鉴定，请勿将结果当作真实信息。',
      '从科学角度讲，每次猜测都约等于抛硬币，蓝粉各 50%，猜中纯属巧合，猜错才是常态。',
      '报告上的数值如果超出参考范围，代表需要进一步医学检查，请第一时间咨询产检医生，而不是用它来玩游戏。',
      '无论蓝色还是粉色，都是独一无二的宝贝。健康平安，才是全家最大的幸福。💗'
    ]
  },

  onInput(e) {
    // type=digit 键盘无负号；用 text 后只保留可选前导负号、数字和一位小数点
    let value = String(e.detail.value || '')
    value = value.replace(/[^\d.\-]/g, '')
    const hasMinus = value.indexOf('-') === 0
    value = value.replace(/-/g, '')
    if (hasMinus) value = '-' + value
    const parts = value.split('.')
    if (parts.length > 2) {
      value = parts[0] + '.' + parts.slice(1).join('')
    }
    this.setData({ [e.currentTarget.dataset.field]: value })
  },

  guess() {
    const t13 = parseFloat(this.data.t13)
    const t18 = parseFloat(this.data.t18)
    const t21 = parseFloat(this.data.t21)

    if ([t13, t18, t21].some((v) => isNaN(v))) {
      wx.showToast({ title: '请填写三项数值', icon: 'none' })
      return
    }

    // 以下规则均来自网络流传的民间说法，仅作娱乐，无任何科学依据
    const votes = []
    let blue = 0
    let pink = 0
    const vote = (name, side, sideText) => {
      votes.push({ name, side, sideText })
      if (side === 'blue') blue += 1
      if (side === 'pink') pink += 1
    }

    // 说法一：18 号数值是三者中最小为蓝，最大为粉
    if (t18 < t13 && t18 < t21) {
      vote('说法一：18 号数值最小', 'blue', '投蓝 🔵')
    } else if (t18 > t13 && t18 > t21) {
      vote('说法一：18 号数值最大', 'pink', '投粉 🌸')
    } else {
      vote('说法一：18 号数值居中', 'none', '弃权 🤷')
    }

    // 说法二：13、21 都大于 18 为蓝，都小于 18 为粉
    if (t13 > t18 && t21 > t18) {
      vote('说法二：13、21 均大于 18', 'blue', '投蓝 🔵')
    } else if (t13 < t18 && t21 < t18) {
      vote('说法二：13、21 均小于 18', 'pink', '投粉 🌸')
    } else {
      vote('说法二：13、21 一大一小', 'none', '弃权 🤷')
    }

    // 说法三：负数个数为奇数为蓝，偶数为粉
    const negatives = [t13, t18, t21].filter((v) => v < 0).length
    if (negatives % 2 === 1) {
      vote(`说法三：负数共 ${negatives} 个（奇数）`, 'blue', '投蓝 🔵')
    } else {
      vote(`说法三：负数共 ${negatives} 个（偶数）`, 'pink', '投粉 🌸')
    }

    let result
    if (blue > pink) {
      result = {
        emoji: '🔵',
        text: '趣味猜测：偏蓝',
        color: '#64B5F6',
        sub: `${blue} 票对 ${pink} 票 · 纯属娱乐，请勿当真`,
        votes
      }
    } else if (pink > blue) {
      result = {
        emoji: '🌸',
        text: '趣味猜测：偏粉',
        color: '#F06292',
        sub: `${pink} 票对 ${blue} 票 · 纯属娱乐，请勿当真`,
        votes
      }
    } else {
      result = {
        emoji: '🤷',
        text: '民间说法打架了',
        color: '#FFB74D',
        sub: `${blue} 票对 ${pink} 票 · 蓝粉各半，正好说明这只是个游戏`,
        votes
      }
    }

    this.setData({ result })
  },

  reset() {
    this.setData({ t13: '', t18: '', t21: '', result: null })
  }
})
