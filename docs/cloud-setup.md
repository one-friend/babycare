# 云开发环境配置指南

本项目数据采用「本地持久化 + 云端同步」方案:写入先落本地(必然成功),云端同步异步进行,失败自动进入持久化重试队列。代码位于 `miniprogram/utils/sync.js`(同步引擎)和 `miniprogram/utils/storage.js`(存储+合并)。

## 1. 开通云开发并配置环境 ID

1. 微信开发者工具 → 工具栏「云开发」→ 开通,创建环境(如 `babycare-prod`),记下**环境 ID**
2. 打开 `miniprogram/utils/sync.js`,将顶部的 `CLOUD_ENV` 替换为环境 ID:

```js
const CLOUD_ENV = 'babycare-prod-xxxxxx' // 你的环境 ID
```

> 未配置时应用自动降级为纯本地模式,功能不受影响,仅不同步云端。

## 2. 创建数据库集合

在云开发控制台「数据库」中创建以下 **14 个集合**:

### 记录类集合(每条记录一个文档)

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

### 单文档集合(每类数据一个文档,以 `type` 字段区分)

| 集合名 | type 值 | 内容 |
|---|---|---|
| `user_data` | `profile` | 用户档案 |
| | `settings` | 提醒设置 |
| | `hospital_bag` | 待产包清单 |
| | `maternity_leave` | 产假配置 |
| | `preconception` | 备孕清单 |
| | `vaccines` | 疫苗打卡 |
| | `milestones` | 里程碑打卡 |

## 3. 配置安全规则

**所有 14 个集合**的权限规则统一设置为「仅创建者可读写」,自定义规则如下:

```json
{
  "read": "doc._openid == auth.openid",
  "write": "doc._openid == auth.openid"
}
```

设置路径:云开发控制台 → 数据库 → 选中集合 → 权限设置 → 自定义安全规则。

## 4. 同步机制说明

- **写入**:`storage.saveXxx()` 先写本地 storage,随后异步同步云端;失败进入本地持久化队列(`bc_outbox`),在下次启动 / 回到前台 / 网络恢复 / 下次写入时自动重试,单操作重试上限 20 次
- **读取**:页面仍走同步本地 API,零改动;App 启动时后台拉取云端全量数据合并到本地(换设备/重装后自动恢复)
- **合并冲突**:同一记录本地有待同步修改时以本地为准,其余取并集
- **清空数据**:`storage.clearAllData()` 会同时尽力清空云端所有集合
