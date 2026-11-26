# 项目长期笔记

## 品牌与视觉
- 对外名「慢慢记」，slogan「轻轻记一笔，慢慢长大」。唯一口径 `utils/brand.js`（`NAME`/`SLOGAN`，`LINE` = `NAME` 兼容别名）；`SAGE` 只是内部设计代号，**禁止出现在任何用户可见界面**。静态 JSON（`app.json`、`pages/index/index.json`、`sitemap.json`、`project.config.json`）需手工同步；真正改名在微信公众平台「设置 → 基本信息」（4~30 字符、1 汉字=2 字符、全平台唯一）。工程名 `babycare` 不改。
- Sage Dawn：颜色统一走 `app.wxss` CSS 变量，页面 wxss 禁止硬编码 hex。**WXSS 不支持 `*` 通配符**（报 `error at token '*'`），也不用 `>` / 属性选择器。规范预览 `docs/design-preview.html`：**预览里画过的装饰必须真的写进 WXML**；改首页结构需同步预览与 README。
- `app.wxss` 的 `.btn-primary`/`.btn-secondary` 固定 `height` + 同值 `line-height`；页面 wxss **禁止覆盖上下 padding**（文案会掉出按钮）。大点击区用全局 `.btn-tap`。
- 日期解析统一 `utils/date.js` 的 `parseDate`/`parseDateTime`，禁止 `new Date('YYYY-MM-DD HH:mm')`（iOS Invalid Date）。`parseDateTime` 会宽松忽略尾部非法字符回退 00:00，算睡眠时长前必须先用 `VALID_TIME` 校验 `HH:mm`。

## 首页（铁律，勿回退）
- 自定义沉浸式导航：`pages/index/index.json` 设 `navigationStyle: custom`，安全区由 `initNavLayout()` 实测胶囊算；其余页面原生浅色导航。WXML 的 `wx:if`/`wx:else` 之间不夹注释。
- 品牌区＝「导航行叶形徽记 + 名称 28rpx / 内容区 slogan 24rpx + 短线」两行，无英文阶段小标（`heroEyebrow` 已删）。头图纯色底 + CSS 几何装饰、`min-height` 300rpx、底部 30% 渐变淡出到 `--bg`。品牌区与内容区都不要英文装饰。
- 字阶：身份 28 / 强调数字 52 / 状态 22 / 三格主值 40 / 标签 21 rpx。**头图内不设区块标题**（写死的「今日」已删，`heroTitle`/`heroSub`/`heroTag`/`heroSectionTitle` 四字段已删）。日龄 / 孕周是慢变量，只做一行身份信息；最大数字让给今日总量或孕期倒计时，别退回 68rpx 大标题。
- 行高：全局 `page line-height: 1.65` 会被继承，头图品牌 / slogan / 身份 / 状态统一 `min-height` + `line-height` **40rpx**（孕期强调 60rpx，三格主值 / 标签 46 / 30rpx），间距 12 / 24 / 12rpx；flex item 文字用 `view` 不用 `text`。身份行前有 **4 × 28rpx 主色竖条** `.hero-identity-rule`（预览用 `.identity::before` 同步）。
- 小月龄（≤183 天）身份行「出生 N 天」开头，月龄 / 满月倒计时 / 阶段提示同一行，算法 `utils/baby.js getBabyAge()`；`label` 是兼容字段。
- 信息层次：同一份今日数据只渲染一次，最显眼位置放用户真正关心的总量；首屏＝状态 / 动作 / 反馈三段。三格只负责「看」，主值只给总量，次数与构成进 `note`，无记录显示「暂无记录」，**禁止 0 值空行**；点击 `goTool` 进记录页。不加任何快捷卡 / 今日明细卡 / 档案卡 /「查看全部工具」入口。孕期 `daysLeft=0` 显示「预产期就在今天」，进度卡只留进度环 + 宝宝大小。第四行是 `.hero-status-line`（22rpx 主色 + 8rpx 小点），孕期无。
- 一键记录：动作只归 `.quick-panel`（`QUICK LOG` /「一键记录」30rpx 区块标题，圆 120rpx / 图标 50rpx / 文字 28rpx）。按钮＝正圆图标 + 圆外一行文字，具体值写主行（副行重复解释已删），`highlight` 加暖杏小点；按下只压圆，成功就地 ✓ 1.1s + 轻震动，500ms 双击锁，5 分钟同类重复确认。**禁止 `wx.showToast` 黑框**，统一 `showQuickFeedback()` 浅色胶囊（3.2s / 错误 2.6s，含就地撤销）；撤销统一 `undoRecord()` 后静默。睡眠结束不叠 ✓、不给撤销。`onHide/onUnload` 必须 `dismissQuickToast()` 清定时器 + `justDoneId`。
- 偏好 `utils/prefs.js` 写进已有 `bc_settings.lastUsed`（**不新增 key / 集合**）；喂养 / 尿布页 `onShow` 预填，时间永远取当前（`_timeTouched` 保留手改）。一键喂奶只在有合法模板时可用，否则「去记第一笔」；一键便便固定 `dirty` + 💩，5 分钟重复确认只拦 `dirty/both`；尿布页默认仍 `wet`；母乳 / 胎动不做一键。

## 数据与口径
- 唯一口径源：`utils/baby.js getTodaySummary()`（今日统计，含 `lastFeedIsToday` 跨天）、`getRecentRecords()`（按 `generateId()` 写入时间倒序，**禁止业务时间排序**）、`utils/vaccine.js`（疫苗）、`utils/formulas.js calcAllowance()`（`company` ÷30 / `personal` ÷21.75）。
- `utils/storage.js` 排序比较器键相等**必须返回 0**（返回 -1 会反转整表、满 200 条时新记录被裁掉）；时间排序用 `item[field] || item.time || item.startTime || '00:00'`。
- 开关 `utils/features.js`：备孕（`preconception` + `ENABLED_STAGES`/`ENABLED_GROUP_IDS`）、隐藏工具（`HIDDEN_TOOL_IDS` + `isToolEnabled()`）**只关入口**，页面 / 公式 / `app.json` 注册 / 历史数据全保留。当前 11 个工具，全量 14 个。
- 疫苗：`VACCINE_PLANS` 是只读起点（一类 22 / 五联 19 / 空白 0），选定后复制成 `bc_vaccines` v2 实例清单，**模板此后不参与计算**；旧 `{records}` 惰性迁移，老数据 `initialized=true` 不弹方案选择。`dueDate`/`doneDate` 分离、改出生日期只重算未锁定 / 未接种 / 模板来源、已接种日期永不覆盖、历史名靠 `doneName` 快照。免责声明必须写「以接种门诊预约单为准，不构成医疗建议」。
- `docs/PRD.md` 是 v1.0 历史草案，功能范围以根目录 `README.md` 为准。

## 云同步（私有域）
- 配置只在 `utils/cloud-config.js`（`enabled` / `env: cloud1-d9ggluiko5e58474b` / `envName: cloud1`），AppID 在 `project.config.json`。**13 个私有集合必须人工在控制台建齐、权限统一「仅创建者可读写」**（`doc._openid == auth.openid`），SDK 不自动建；误设「仅管理端可读写」会写入全拒（那是共享域 7 集合的权限）。部署 / 排障见 `docs/cloud-setup.md`。
- `sync.js` 铁律：小程序端 `limit(20)` 循环翻页（云函数端才 100）；`bc_cloud_meta.firstUploadedFor` 控首传；`pullSettled` 回流闸门；单例按 `updatedAt` 比较（双 0 需兜底）；确定性 `_id = 集合名_唯一值` 幂等，被别的 openid 占用时回落不带 `_id` 的 `add`；`trimList` 裁掉的记录入队 `remove`；失败只退避不丢操作。
- **`flush()` 禁止用循环开始时的 outbox 旧快照整体 `saveOutbox()`**：`applyOp()` 是异步的，会静默抹掉执行期间新入队的操作（这正是「重新建档 `user_data` 仍空」的真凶）。现在每次操作后重读 storage、只移除本次 `opId`，并 `outbox = latest`；`flushAgain` 让执行期间新 op 收尾补跑。
- 用户显式保存档案走 `sync.saveProfileNow()`：入队留退路 → 直接 `applyOp()` 写一次 → `where({type:'profile'}).get()` 回读确认 → `{ok, error}`，**不依赖闸门 / 竞态 / 补跑**。`storage.saveProfile()` 返回 Promise，`edit.js` 等真实结果；**禁止「保存成功」这类只代表本地写入的假文案**，失败提示「档案只保存在本机」+ 带 `errCode` 的原因 + 「查看详情」自动展开自检。
- `getStatus()` / `inspect()` 是唯一状态口径。**「检测通过」不等于「能写入」**：只读 `limit(1).get()` 分不清空集合和权限错误，`diagnose()` 原来无条件清 `lastError` 会把写入失败伪装成正常。`inspect()` = 本机 `bc_profile` / `bc_outbox` / 云端 `user_data` / `probeWrite()` 端到端写入回读 → `summarizeInspect()` 六种 verdict；「我的 → 云同步」展开详情 + 「上传本机档案」「从云端恢复」，**刻意不自动重跑同步**以免覆盖诊断结果。
- 启动链路：`app.js pullCloud(force)` 是冷启动 / 回前台 / 网络恢复的统一入口（10s 节流 + `_pulling` 防并发），合并完成 `notifyCloudUpdate()` 用 `getCurrentPages()` 广播，4 个 Tab 都实现 `onCloudUpdate()`，**成功失败都广播**。`fetchAll()` 禁止单个 `Promise.all` 全或无：单集合失败降级空数组、`user_data` 单独兜底、`missingCollections` 仍记录；有集合读不到时跳过首传且不写 `firstUploadedFor`；`initialUploadIfNeeded()` 的 `hasCloudData` 分支要补齐云端缺失单例（最常见 `bc_profile`）。排障 `docs/cloud-setup.md` 第 7 / 7.1 / 7.2 节，断言 `/tmp/bc_check_cloud_inspect.js`。
- 首屏过渡：`bootVisible`/`skipEnter` 只在「云同步启用 + 本机无档案」时于**模块顶层**算好写进 `data` 初值（不能在 onLoad 里 setData，首屏会先渲染引导页）。**判定禁止读 `pullSettled`**：tabBar 页面 JS 会被预加载，模块顶层执行时 `sync.init()` 未必跑过，闸门状态不可靠，误判后遮罩等于没加。冷启动并行 `sync.fetchProfileFast()`（只查 `user_data` 的 profile 单文档）+ `storage.applyProfileFast()`（复用 `mergeSingleton` 保护），profile 一落地就广播收口，**不等 13 集合 + 首传 + flush + merge**；全量同步结束再广播一次静默补齐。快速通道失败不写 `lastError`/`missingCollections`。收口三段顺序：`loadData()` 换好底层 → **至少稳定 350ms 且留一帧**（`BOOT_MIN_VISIBLE_MS` / `BOOT_FRAME_MS` 取较大值，防止品牌屏自己一闪而过）→ `is-leaving` 淡出 320ms → 移除节点；`skipEnter` 常驻，`.no-enter .rise-in { animation: none }` 禁掉首页 10 处入场动画，**同一帧里两个 opacity 动画叠加就是「闪」**。遮罩品牌行/slogan 与头图同 `navTop`/内距/字阶，淡出时上半屏不位移。`onShow` 兜底复核 `pullSettled || storage.getProfile()`（快速通道广播可能早于页面入栈）；5s 超时 + 异常路径广播。正常有档案的启动不遮罩。

## 宝宝共享空间
- 边界：多人可写 / 共享单元＝宝宝档案（单宝宝、不做空间切换）/ 都能记 / **只共享宝宝部分**（孕期备孕数据、`lastUsed` 永远私有）/ 孕期不建空间。**双域物理隔离**：私有 13 集合与链路一行不动（按 `_openid` 直连），共享域另起 7 集合（`families` / `family_members` / `family_*` 记录 / `family_data`，权限「仅管理端可读写」），只走 `cloudfunctions/family` 云函数校验成员。
- 页面零改动靠两处收敛：`storage.js getProfile()`/`getSettings()` 双域合并视图；`sync.js` 在 **op 入队时固化 `domain`**（退出空间后残留 family op 直接丢弃，绝不回推私有集合）。`utils/family.js` 管空间状态 / 云函数 / 邀请码，标记写在 `bc_cloud_meta`。**未创建空间＝功能关闭**（`FEATURES.familySharing` 只控入口可见性）。
- 踩坑：`family.call()` 外层 `action` 必须**最后**合并（`Object.assign({}, payload, { action })`），否则 op 自带 `action:'upsert'` 覆盖主指令；op 的 upsert/remove 改叫 `opAction`。**页面按本地 `getProfile()` 判定、云函数按云端 `user_data` 判定必然分叉误拒**（`POSTPARTUM_ONLY`）：阶段 / 宝宝档案以客户端本地快照为唯一权威，`createSpace(nickname, profile)` 由页面传入，只转发 `stage` + `baby.{name,birthDate}`。改云函数后**必须重新上传部署**。
- 邀请码：**24h 内同一码可邀请多位家人**（非一次性），有效性＝24h 过期 + `MAX_MEMBERS = 8` + owner 主动收口；`revokeInvite` 仅 owner，换码复用 `invite` 覆盖旧码。删除只允许记录本人（owner 也不例外）；单例按 `updatedAt` 乐观锁；growth 按 `id` 唯一；共享空间「一键清除」只清本机。设计契约与人工部署 `docs/family-sharing.md`，云侧清单 `docs/cloud-setup.md` 第 6 节。
- **成员档案视图（2026-11-24 铁律）**：早期 `create`/`migrate` 没写 `family_data` 的 `type=baby`，owner 靠私有档案正常、成员拿不到共享 baby；`getProfile()` 又在 `!profile` 时提前 return 不合并共享 baby，于是成员首页只有引导页、**记录其实已回流但没渲染**。现在空间激活且有共享 baby 时合成 `{stage:'postpartum', baby}`，**不落盘、不推私有域**（退出即失效），已有私有档案则合并 baby 并锁定产后。`syncFromCloud()` 由 **owner 自愈**补推一次 `bc_family_baby`（云端缺 `singles.baby` 时，走已有 `write` action，**不用改云函数**）；存量空间必须 owner 先上线一次成员才生效。冷启动快通道＝私有 `fetchProfileFast()` + 共享 `fetchBabyFast()` **两路并行且都不能短路**，配合 `applyFamilyProfileFast()`，清缓存的成员也不闪引导页。排障 `docs/family-sharing.md` 第 10 节。
