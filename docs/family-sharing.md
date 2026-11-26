# 宝宝共享空间 · 设计契约与部署指南

> 2026-11-19 定版。代码侧已实现；**云侧 7 个集合与云函数必须人工在微信开发者工具里创建 / 部署**，SDK 不会自动建。

## 1. 产品边界（用户确认）

| 决策 | 内容 |
|---|---|
| 目标 | 多人一起记，不是只读分享 |
| 共享单元 | 宝宝档案，先不考虑多宝宝（一个微信号最多一个空间，不做空间切换 UI） |
| 写权限 | 成员都能记；空间管理（邀请 / 移除 / 解散 / 改宝宝档案 / 换疫苗方案）归 owner |
| 共享范围 | **只共享宝宝部分**；孕期 / 备孕数据永远私有 |

由此推出两条硬规则：

- **孕期不建空间**，也不出现邀请入口。共享单元是宝宝档案，孕期还没有它。
- **共享域另起集合**，私有域 13 个集合与现有同步链路完全不动。这让「只共享宝宝部分」成为可验证的物理隔离，也让未建空间的用户行为与改造前逐字一致。

未创建空间 = 功能关闭，这是天然的灰度开关，不需要把 `FEATURES.familySharing` 设成 `false`。彻底隐藏入口时才关它。

## 2. 数据域划分

| | 私有域（按 `_openid`） | 共享域（按 `familyId`） |
|---|---|---|
| 记录 | 胎动、宫缩、孕妈体重、胎儿估重、周期、基础体温、排卵试纸、同房 | 喂养、尿布、睡眠、生长 |
| 单例 | 档案里的 `dueDate / stage / 省份`、待产包、产假配置、备孕清单、提醒开关、`lastUsed` | `baby`（出生日期等）、`family_settings`（喂奶间隔）、疫苗方案、里程碑 |
| 通道 | 小程序端直连，安全规则 `doc._openid == auth.openid` | 只走 `family` 云函数（管理员读写 + 成员校验） |
| 集合 | 原有 13 个 | 新增 7 个 |

**两处必须拆、但页面零改动**：

- `bc_profile`：`saveProfile()` 把 `baby` 字段写到共享域 `bc_family_baby`，其余留私有；`getProfile()` 合并成完整档案返回。首页 `getBabyAge(profile.baby.birthDate)` 等所有调用方不用改。
- `bc_settings`：`feedingIntervalHours` 归共享（首页「该喂奶了」全家要同口径），`lastUsed` 一键奶量模板归私有——爸爸 120ml 不该冲掉妈妈的 90ml。

## 3. 云侧清单（人工步骤）

### 3.1 新建 7 个集合

微信开发者工具 →「云开发」→「数据库」→「添加集合」：

| 集合 | 内容 |
|---|---|
| `families` | 空间主档（owner、宝宝名、出生日期、当前邀请码与过期时间、`migratedAt`） |
| `family_members` | 成员表（openid / familyId / 昵称 / owner / 加入时间） |
| `family_feedings` | 喂养记录 |
| `family_diapers` | 尿布记录 |
| `family_sleeps` | 睡眠记录 |
| `family_growth` | 生长记录（**按 id 唯一**，不按 date） |
| `family_data` | 共享单例，按 `type` 区分 `baby / family_settings / vaccines / milestones` |

**权限：7 个集合统一设为「仅管理端可读写」。** 小程序端不再直连，`diagnose()` 也通过云函数自检。若设成「仅创建者可读写」，成员会读不到别人的记录。

### 3.2 部署云函数

`project.config.json` 已加 `"cloudfunctionRoot": "cloudfunctions/"`。在开发者工具里右键 `cloudfunctions/family` →「上传并部署：云端安装依赖」。云函数用 `cloud.getWXContext().OPENID` 校验身份，不信任客户端传来的 openid。

### 3.3 云函数 action

| action | 校验 | 作用 |
|---|---|---|
| `info` | 无需空间 | 按 openid 查成员表，换设备 / 重装后恢复 `familyId`；返回成员列表与有效邀请码 |
| `create` | 产后 + 未加入其他空间 | 建空间、写 owner；**阶段以客户端本地档案为准**（页面入口已把过关），云端 `user_data/profile` 仅作兜底 |
| `invite` / `join` | owner / 有效邀请码 | 6 位邀请码，**24 小时内可邀请多位家人**（一次分享到家庭群即可）；最多 8 人；生成新码会覆盖旧码 |
| `revokeInvite` | owner | 立即作废当前邀请码，之前分享出去的旧码随之失效 |
| `leave` / `removeMember` / `dissolve` | 成员 / owner | 退出、移除、解散（解散会清共享集合与成员表） |
| `read` | 成员 | 返回共享域快照，结构与 `sync.fetchAll()` 一致，直接交给 `storage.mergeAll()` |
| `write` | 成员 | upsert / remove，含作者注入、单例乐观锁、进行中睡眠唯一 |
| `migrate` | owner | 首次建空间时把私有域 6 类数据搬到共享域，幂等可重跑 |
| `diagnose` | 成员 | 自检 7 个集合是否可读 |

## 4. 冲突治理（多人一起记）

| 风险 | 处理 |
|---|---|
| **重复记奶双计** | `getTodaySummary()` 把当日记录全累加，爸妈各记一笔 120ml 会显示 240ml。共享后本地列表本就包含全员记录，重复确认窗口天然跨成员；提示语带作者（`utils/baby.js` 的 `getRecentRecords()` 与首页文案） |
| **进行中睡眠唯一** | `storage.saveSleep()` 复用已有未结束睡眠的 id；云函数 `write` 并发兜底：已有 `endTime: 不存在` 的文档时不新建、直接更新那条；`getSleeps()` 读取时再收敛一次 |
| **撤销归属** | 云函数 `remove` 只允许**记录本人**删（owner 也不例外）；首页「最近记录」的撤销也只对自己记的开放 |
| **单例并发** | `baby` / `vaccines` 限 owner 写，按 `updatedAt` 乐观锁，旧写入不覆盖新方案；`family_settings` 与 `milestones` 全员可写 |
| **生长记录覆盖** | 共享域按 `id` 唯一（`sync.makeUpsertOp` 与 `mergeAll` 动态切换），私有域仍按 `date` |
| **`_id` 碰撞** | `generateId()` 已带 7 位随机串；共享域 `_id = ${familyId}_${集合}_${唯一值}`，跨空间不撞 |
| **一键清除** | 共享空间里 `clearAllData()` 只清本机（`sync.clearLocalOnly()`），不删云端家庭数据 |
| **邀请码被转发到群外** | 码在 24h 内可复用，扩散风险高于一次性码：靠 8 人上限、成员列表可见、owner 可 `revokeInvite` / 换新码 / 移除成员共同收口；不额外加「每人一码」的交互负担 |

## 5. 迁移策略（无感升级）

1. 现有用户启动 → `family.restore()` 查云端成员表；没建过空间则 `familyId` 为空，所有读写继续走私有链路，**行为与改造前完全一致**
2. 产后用户主动创建空间 → 客户端调 `migrate`，云函数把私有 `feedings / diapers / sleeps / growth` 及 `user_data` 里的 `vaccines / milestones` 复制到共享域，`author` 记为 owner，然后删私有副本；用 `families.migratedAt` 防重复，幂等 `_id` 保证重跑不产生重复数据
3. 孕期用户不建空间；将来切到产后再走第 2 步
4. 孕期私有记录、个人偏好、档案里的预产期**永不迁移**

## 6. 落地顺序与验收

1. 定契约（本文档）
2. 建 7 个集合 + 部署云函数，先在**单成员空间**跑通读写，验收标准＝行为与现在完全一致
3. 存储层双域合并视图 + 迁移脚本，验收点＝**页面零改动**
4. 邀请 / 加入 / 退出 +「我的」页空间管理
5. 冲突治理
6. 两个微信号真机验收：同时记、断网补推、一人退出、孕期账号不出现邀请入口、非 owner 改宝宝档案被拒

**明确不动**：首页结构与一键记录交互、`getTodaySummary()` 口径、私有域 13 个集合与现有同步链路、`docs/design-preview.html`。低焦虑调性守住——不做「谁记了几笔」的统计。

## 7. 隐私与合规

婴幼儿健康记录属敏感个人信息。加入空间时的告知文案需写明可见范围：「一起记录喂养、尿布、睡眠、生长、疫苗与里程碑；孕期记录仅自己可见」，并提供随时退出。成员退出 / 被移除后，本机共享数据清除，但**历史记录保留且继续显示作者**，避免数据断档。共享集合设为「仅管理端可读写」，成员身份只能由云函数校验。

## 8. 回退

- 只关入口：`utils/features.js` 的 `FEATURES.familySharing = false`
- 完全回到单用户：不建空间即可；已建空间的用户在空间管理页点「退出 / 解散」，本地共享数据清除，私有域数据不受影响
- 云端清理：解散空间会删除 7 个共享集合里的该空间文档与成员表记录，不触碰私有 13 个集合

## 9. 排障：`create` 返回 `POSTPARTUM_ONLY`

**症状**：本地「我的」页明明是产后、也能看到「宝宝共享空间」入口，点创建却返回 `{ok: false, error: "POSTPARTUM_ONLY"}`。

**原因**：早期版本云函数只从云端私有集合 `user_data` 读 `type: 'profile'` 的文档判断阶段，而云端那份可能缺失或仍是 `pregnant`：

- 引导页建档早于云同步启用，且首次同步因「云端已有其它数据」整体跳过首传，`bc_profile` 从未推上云；
- 用户后来把阶段改成产后，但 `saveProfile()` 的写入因断网 / 同步闸门未开还没推上去；
- 换设备后云端残留的是旧设备同步的孕期档案。

页面入口用的是**本地** `getProfile().stage`，云函数用的是**云端**档案，两边分叉就会误拒。

**已修**（2026-11-19）：`pages/family/index.js` 把本地档案快照（`stage` + 宝宝名 / 出生日期）随 `create` 一起传给 `utils/family.js`，云函数以客户端档案为准、云端只作兜底；同时 `sync.js` 的首次同步在「云端已有数据」分支补齐云端缺失的单例，避免以后再产生分叉。

**升级后必须重新部署云函数**：右键 `cloudfunctions/family` →「上传并部署：云端安装依赖」。只改小程序代码不生效，云端仍在跑旧逻辑。若重部署后仍报错，检查「我的 → 档案」里阶段是否真的选了「产后」并重新保存一次。

## 10. 排障：成员加入后首页停在「设置我的档案」

**症状**：第二个微信号用邀请码加入空间后，成员列表里能看到他，但切回首页没有今日记录、没有最近记录，只有引导页「设置我的档案」。

**两个叠加的根因**（2026-11-24 修）：

1. **共享宝宝档案从来没写进云端**。`create` 只写了 `families` 主档的 `babyName` / `babyBirthDate` 和 `family_members`，`migrate` 也只搬 `vaccines` / `milestones` 单例，没有生成 `family_data` 里 `type = 'baby'` 的文档。owner 本机有私有 `bc_profile` 所以一切正常，**没有私有档案的成员读不到共享 baby**。
2. **`getProfile()` 提前 return**。`storage.js` 原来是 `if (!profile) return profile`，只有私有档案存在时才合并 `bc_family_baby`。成员账号从未设过自己的档案，于是首页按 `hasProfile: false` 渲染引导页并 `return`，压根不会去读已经回流到本地的 `bc_feedings` / `bc_diapers` / `bc_sleeps` —— 记录其实早就拉回来了，只是没被渲染。

**已修（全在小程序端，不用重新部署云函数）**：

- `storage.getProfile()`：空间激活且 `bc_family_baby` 存在时，无私有档案就**合成**一份 `{ stage: 'postpartum', baby }`。合成结果**不落盘、不推私有域**，退出空间后自然回到「未设置档案」，不会在成员私有域里凭空造一份不属于他的产后档案。已有私有档案的成员合并共享 baby 并把首页阶段锁定为产后（私有的孕期 / 备孕数据完整保留，只是不决定首页结构）。
- `storage.syncFromCloud()`：**存量空间自愈**。owner 每次同步发现云端 `singles.baby` 缺失，就用本地私有档案里的 baby 补推一次 `bc_family_baby`（走已有 `family.writeOp` → `write` action，owner 通过 `OWNER_ONLY_TYPES` 校验），历史空间无需重建、无需解散重来。新建空间也由这条路径在创建后的首次同步里补上。
- `family.fetchBabyFast()` + `storage.applyFamilyProfileFast()` + `app.js`：冷启动快速通道改为**私有 profile 与共享 baby 两路并行**。清缓存 / 换设备的成员先靠 `info` 恢复空间归属、再靠 `read` 取回共享 baby，启动屏收口时底下已经是产后首页，不会先闪一次引导页。本地已有共享档案时零网络往返。
- `pages/family/index.js`：加入成功后立刻 `notifyCloudUpdate()`，已在页面栈里的 Tab 不用等手动切换才刷新。

**存量空间处理顺序（重要）**：自愈由 **owner** 触发，所以请先用**创建者账号**重新编译并打开一次小程序（确认云同步已完成），再用成员账号打开；owner 上线前成员仍会看到引导页。成员侧只需重新编译，不需要再退出 / 重新加入空间。

**验收口径**：`getProfile()` 合成档案不写 `bc_profile`、不产生私有域 op；退出空间立即失效；owner 自愈只推一次、成员不推、云端已有 baby 不重复推；共享记录确实落到 `bc_feedings` 等本地 key；快速通道本地命中不发起云函数、清缓存后能恢复归属并取回 baby。
