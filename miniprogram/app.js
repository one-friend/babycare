const storage = require('./utils/storage')
const sync = require('./utils/sync')
const family = require('./utils/family')

// 回前台重复拉取的最短间隔：冷启动已经拉过一次，避免 onLaunch / onShow 与频繁切前后台
// 把 13 个集合反复全量扫一遍；真正的并发由 App 实例上的 _pulling 收口。
const PULL_INTERVAL = 10 * 1000

App({
  globalData: {
    profile: null,
    cloudStatus: null,
    cloudRefreshAt: 0
  },

  onLaunch() {
    sync.init()

    // 本地存储数据损坏时 getProfile 可能抛异常，此处降级为空档案避免启动崩溃
    try {
      this.globalData.profile = storage.getProfile()
    } catch (err) {
      console.error('读取孕期档案失败', err)
      this.globalData.profile = null
    }

    // 冷启动强制拉一次云端快照：清缓存 / 换设备后的档案与记录全靠这一步回来
    this.pullCloud(true)

    // 网络恢复时补推待同步队列，并重新拉一次云端
    wx.onNetworkStatusChange((res) => {
      if (!res.isConnected) return
      sync.flush()
      this.pullCloud()
    })
  },

  onShow() {
    // 回前台除了补推本地待同步队列，还要重新拉云端：
    // 只 flush 不 pull 时，另一台设备 / 家人刚记的一笔永远要杀掉小程序重进才看得到。
    sync.flush()
    this.pullCloud()
  },

  // 冷启动、回前台、网络恢复共用同一个入口。
  // storage.syncFromCloud() 内部编排：恢复空间 -> 拉快照 -> 首传 -> 补推 -> 合并回流。
  pullCloud(force) {
    if (!sync.isAvailable()) return
    const now = Date.now()
    if (this._pulling) return
    if (!force && now - (this._lastPullAt || 0) < PULL_INTERVAL) return
    this._pulling = true
    this._lastPullAt = now

    // 启动屏只等「决定页面结构」的档案，不等 13 个集合 + 首传 + 补推全部跑完。
    // 与全量同步并行发一次单文档查询，profile 一回来就广播收口；其余记录
    // 由全量同步结束后的第二次广播静默补齐（节点已存在，只更新数值，无入场动画）。
    // 广播可能早于首页进入页面栈（getCurrentPages 为空），首页 onShow 会复核本地档案兜底。
    if (force) {
      // 私有档案与共享宝宝档案两路并行：加入空间的成员没有自己的私有档案，
      // 只查 user_data 会让启动屏淡出时底下仍是引导页。两路都没定下页面结构
      // 时也要广播一次（全新用户的引导页就是最终页面），弱网由全量同步的
      // 第二次广播与首页 5s 兜底继续收口。
      Promise.all([
        sync.fetchProfileFast().catch(() => null),
        family.fetchBabyFast().catch(() => null)
      ])
        .then((res) => {
          let applied = false
          try {
            // 两路都要执行，不能用 || 短路：共享 baby 需要真正落进本地
            const own = storage.applyProfileFast(res[0])
            const shared = storage.applyFamilyProfileFast(res[1])
            applied = own || shared
          } catch (e) {
            console.warn('[app] 快速档案回流失败', e)
          }
          if (applied) this.refreshProfile()
          this.notifyCloudUpdate()
        })
        .catch(() => this.notifyCloudUpdate())
    }

    storage.syncFromCloud()
      .then((ok) => {
        this.globalData.cloudStatus = sync.getStatus()
        if (ok) this.refreshProfile()
        // 成功要重渲染数据；失败也要刷新引导页的状态提示，
        // 否则页面会一直停在「正在从云端恢复…」
        this.notifyCloudUpdate()
        if (!ok && sync.isConfigured()) {
          console.warn('[app] 云同步未完成：', this.globalData.cloudStatus.lastError || '云环境未就绪')
        }
      })
      .catch((e) => {
        console.error('[app] 云同步异常', e)
        // 异常路径也要广播：否则启动遮罩 / 引导页状态会一直停在「恢复中」，
        // 只能等 5 秒超时才放行
        this.globalData.cloudStatus = sync.getStatus()
        this.notifyCloudUpdate()
      })
      .then(() => {
        this._pulling = false
      })
  },

  // 云端合并一定发生在首页首屏渲染之后。只更新 globalData 不会让页面重读本地数据，
  // 于是清缓存后即使档案已恢复，首页仍停在「设置我的档案」引导页。
  // 广播给页面栈里所有实现了 onCloudUpdate 的页面；Tab 切换本来就走 onShow，不受影响。
  notifyCloudUpdate() {
    this.globalData.cloudRefreshAt = Date.now()
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
    pages.forEach((page) => {
      if (page && typeof page.onCloudUpdate === 'function') {
        try {
          page.onCloudUpdate()
        } catch (e) {
          console.error('[app] 云端数据回流后页面刷新失败', e)
        }
      }
    })
  },

  refreshProfile() {
    try {
      this.globalData.profile = storage.getProfile()
    } catch (err) {
      console.error('读取孕期档案失败', err)
      this.globalData.profile = null
    }
    return this.globalData.profile
  }
})
