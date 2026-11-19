# 微信云开发配置指南（当前已切换）

本项目数据采用「本地持久化 + 云端同步」方案：写入先落本地（必然成功），云端同步异步进行，失败进入持久化重试队列。代码位于 `miniprogram/utils/cloud-config.js`（环境配置）、`miniprogram/utils/sync.js`（同步引擎）和 `miniprogram/utils/storage.js`（存储 + 合并）。

## 0. 当前环境

| 项 | 值 |
|---|---|
| 环境名称 | `cloud1` |
| 环境 ID | `cloud1-d9ggluiko5e58474b` |
| 小程序 AppID | `wx02ada824febb89ae`（`project.config.json` 已配置） |
| 代码状态 | `cloud-config.js` 中 `enabled: true`、`env` 已填，**代码侧已切换完成** |
| 控制台待办 | 创建 13 个集合 + 配置权限（**这两步不能由 SDK 代做**） |

> 腾讯云主账号 ID 属于账号信息，不写入代码仓库，也不需要写进小程序配置。
> `miniprogram/app.json` 已声明 `"cloud": true`（早期基础库 / 开发者工具要求，保留以兼容；新版只需 `wx.cloud.init()`）。私有域 13 个集合由小程序端直连；**宝宝共享空间另起 7 个集合并只走 `family` 云函数**，`project.config.json` 已配 `"cloudfunctionRoot": "cloudfunctions/"`，详见 `docs/family-sharing.md`。
> 想临时回到纯本地模式：把 `cloud-config.js` 的 `enabled` 改为 `false` 即可，业务页面零改动。

## 1. 必须在控制台完成的两步

### 1.1 创建集合

微信开发者工具 →「云开发」→「数据库」→「添加集合」，创建以下 **13 个集合**。SDK（小程序端与云函数端）都**不会自动创建集合**，缺集合时同步会失败并在「我的 → 数据管理 → 云同步」列出具体名字。

**记录类集合（每条记录一个文档）**

| 集合名 | 内容 | 唯一字段 |
|---|---|---|
| `kicks` | 胎动记录 | `id` |
| `contractions` | 宫缩记录 | `id` |
| `maternal_weights` | 孕妈体重 | `date` |
| `fetal_weights` | 胎儿估重 | `id` |
| `cycles` | 月经周期 | `id` |
| `bbt` | 基础体温 | `date` |
| `ovulation_tests` | 排卵试纸 | `id` |
| `intercourse` | 同房记录 | `date` |
| `feedings` | 喂养记录 | `id` |
| `diapers` | 换尿布记录 | `id` |
| `sleeps` | 睡眠记录 | `id` |
| `growth` | 生长记录 | `date` |

**单文档集合**

| 集合名 | type 值 | 内容 |
|---|---|---|
| `user_data` | `profile` | 用户档案 |
| | `settings` | 提醒设置与一键记录偏好 |
| | `hospital_bag` | 待产包清单 |
| | `maternity_leave` | 产假配置 |
| | `preconception` | 备孕清单 |
| | `vaccines` | 疫苗计划（v2 单例：所选方案 + 可编辑针次清单 + 打卡日期） |
| | `milestones` | 里程碑打卡 |

### 1.2 配置权限

**所有 13 个集合**统一设为「仅创建者可读写」，自定义安全规则：

```json
{
  "read": "doc._openid == auth.openid",
  "write": "doc._openid == auth.openid"
}
```

设置路径：云开发控制台 → 数据库 → 选中集合 → 权限设置 → 自定义安全规则。

小程序端 `add()` 会自动注入 `_openid`，所以**不需要手工写 openid 字段，也不需要额外建唯一索引**：写入时代码会带一个确定性 `_id`（`集合名_业务唯一值`），重复写入只会覆盖同一文档，不会产生重复数据。

## 2. 代码侧已完成的修复

| 问题 | 修法 |
|---|---|
| 存量数据靠 outbox 隐式堆积上云，纯本地期间队列无限增长、启用瞬间串行推几百条 | 首次启用时按 `bc_cloud_meta.firstUploadedFor` 做**一次显式全量首传**：云端为空则把本地 19 个 key 全量重建为队列再推送（跳过未初始化的默认单例）；云端已有数据则跳过首传、保留本地待同步队列正常补推，由并集合并兜底 |
| `limit(100)` 超过小程序端 20 条上限，回流只拿到第一页且错误被吞 | `limit(20)` + 循环翻页（单集合最多 25 页 / 500 条），失败时记录集合名并透出到状态文案 |
| 空设备惰性生成的「免费一类未初始化」疫苗清单抢在异步回流前推上云，覆盖别的设备已选的五联方案 | 加 `pullSettled` 回流闸门：回流完成前单例惰性写入只落本地、不入队；回流后 `mergeSingleton` 按 `updatedAt` 比较，云端较新才覆盖本地。无论成功失败都解除闸门 |
| `where → update / add` 非原子，并发留下重复文档 | `add` 时带确定性 `_id`；`_id` 已存在（并发 / 回包丢失）时退化为 `doc().update()`，天然幂等 |
| `trimList` 把本地列表裁到 200 条时没有通知云端，旧记录下次回流「复活」 | 保存场景的 `trimList(list, max, key)` 会把被裁掉的记录入队 `remove`；合并场景不传 key，避免多设备互相删 |
| 操作重试 20 次后被静默丢弃，云端永久缺数据；单条毒丸阻塞整个队列 | 永不删除操作，只按 `retries` 做 30s～5min 指数退避；一轮内每个操作只尝试一次，单条失败不影响其余操作；手动重试可强制忽略退避 |
| 排序键相等返回 `-1` 会把记录列表整体反转，满 200 条时刚写入的记录被裁掉、本地与云端不一致 | `sortByDateTimeDesc` / `dateTimeDesc` / `dateDesc` 相等时返回 `0`，并兼容 `startTime` / `time` 两类时间字段；合并用的 sorter 同步修正 |
| 环境 ID 硬编码在引擎里、错误无观测 | 抽到 `cloud-config.js`；新增 `sync.getStatus()` / `sync.diagnose()`，「我的」页展示真实状态、待同步条数、上次同步时间与缺少的集合名 |

`bc_cloud_meta` 是**纯本地**元信息 key（首传标记、单例时间戳、上次同步时间），不参与云同步；`bc_outbox` 同理。

## 3. 启动与写入链路

```
onLaunch
  ├─ sync.init()                 wx.cloud.init(env) + database()
  ├─ storage.getProfile()        本地优先，页面可立即渲染
  └─ storage.syncFromCloud()     后台往返
       ├─ fetchAll()             13 个集合分页拉取云端快照
       ├─ initialUploadIfNeeded  首次启用且云端为空 → 全量首传
       ├─ flush(true)            补推待同步队列
       ├─ mergeAll()             记录并集合并 + 单例按时间戳合并
       └─ markPullSettled()      解除闸门（成功失败都执行）

onShow / 网络恢复 / 每次写入 → flush()（带退避，不丢操作）
```

## 4. 怎么确认切换成功

打开小程序 →「我的」→「数据管理」→「云同步」：

| 状态 | 含义 | 处理 |
|---|---|---|
| `已同步` / `待同步 N 条` + 环境名 + 上次同步时间 | 正常 | 无需处理 |
| `待处理` +「集合未创建或不可读：xxx」 | 集合没建或权限没配 | 按第 1 节补建，回来点「重试」 |
| `未连接` | 环境 ID 错误、基础库 < 2.2.3、AppID 不匹配 | 检查配置与开发者工具登录账号 |
| `同步中` | 首次回流尚未完成 | 稍候或点「重试」 |
| `未启用` | `cloud-config.js` 中 `enabled: false` | 按需改回 `true` |

点「重试」会先对 13 个集合做一次自检，再完整跑一次云端往返；状态只来自实际结果，不做假文案。

建议的验证顺序：

1. 打开一次小程序 → 控制台看到首次全量首传 → 云端对应集合出现文档，`user_data` 出现 `profile` / `settings` 等 type 文档
2. 记一笔奶 → `feedings` 新增一条；改档案 → `user_data` 里 `profile` 文档的 `updatedAt` 更新
3. 清本地缓存（不要删云端）再打开 → 数据回流；疫苗方案应保留为云端所选
4. 断网记两笔 → 状态显示「待同步 2 条」→ 恢复网络回前台 → 自动补推，队列清空

## 5. 已知限制

- 单例（档案 / 设置 / 疫苗 / 里程碑）仍是**整对象最后写入者胜出**：`updatedAt` 只用于回流比较，不阻止并发写。两台设备同时改同一类配置仍可能互相覆盖。
- 记录类靠确定性 `_id` 保证不重复，但同一条记录被两台设备同时编辑仍是后写覆盖，无字段级合并。
- 云数据按 `_openid` 隔离；**宝宝共享空间是独立的第二数据源**（`familyId` + 云函数校验），私有域不受影响，部署见 `docs/family-sharing.md`。
- 本地列表上限 200 条，超出后本地与云端会同步删除最旧的记录。
- `storage.clearAllData()` 在非共享模式下会清空本地数据、`bc_outbox` 与 `bc_cloud_meta`，并尽力清空 13 个云端集合（失败只记日志）；**共享空间里只清本机**，不删云端家庭数据。
- 上述逻辑全部在 `utils/sync.js` / `utils/storage.js`，若将来换自建后端或别家 BaaS，只需重写 `init / applyOp / fetchCollection` 三个函数与 `cloud-config.js`，页面零改动。共享域的读写收口在 `utils/family.js` 的 `fetchShared()` / `writeOp()`，同一套抽象。

## 6. 宝宝共享空间（可选，需额外部署）

私有域 13 个集合是云同步的必要条件；共享空间是**可选的第二数据源**，不建空间时完全不参与同步。

1. 另建 7 个集合：`families`、`family_members`、`family_feedings`、`family_diapers`、`family_sleeps`、`family_growth`、`family_data`
2. 7 个集合权限统一设为「**仅管理端可读写**」（小程序端不直连，由云函数校验成员）
3. 右键 `cloudfunctions/family` →「上传并部署：云端安装依赖」
4. 「我的」页云同步自检会一并检查这 7 个集合（通过 `family` 云函数的 `diagnose` action）

集合内容、数据域划分、迁移与冲突治理详见 `docs/family-sharing.md`。
