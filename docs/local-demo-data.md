# 本地演示数据（D01）说明

面向本地联调与后续 T01–T03 评测的**确定性、可重复、无真实敏感信息**测试数据。
仅服务 `ai-hub-local` 专用本地库；生产环境不执行本套种子。

## 1. 命令

| 命令 | 作用 | 失败行为 |
| --- | --- | --- |
| `pnpm reset:local` | 仅按 demo ID / 前缀 / `DEMO-%` 清理本库 demo 行；保留迁移记录、系统角色、指标定义 | 任一守卫不满足或清理异常 → 非零退出 |
| `pnpm seed:local` | 迁移到 latest → 写演示账号/角色 → 写全量演示数据集 → 自检 | 自检不通过或任一环节异常 → 非零退出 |
| `pnpm check:local` | 仅运行数据集自检（行数与域覆盖） | 行数不符 → 非零退出 |

前置环境变量：

- `DATABASE_URL`：只允许回环地址（`127.0.0.1`、`localhost`、`::1`、`host.docker.internal`）；远程/内网主机直接拒绝。
- `NODE_ENV`：禁止 `production`。
- `DEMO_DATA_ENABLED=true`：未显式置 true 拒绝执行。
- `DEMO_ANCHOR_DATE`（可选）：时间锚点；缺省取当天 UTC。
  - **交互联调（API/Worker 在跑）**：不要设置固定旧锚点，留空取当天即可。行为事件有 180 天保留期，锚点早于今天 180 天时，运行中的保留清扫会删掉过期 demo 行为事件，导致 `check:local` 的 analytics 域失败。
  - **停服离线确定性比对**：可设固定锚点（如 `2026-01-01T00:00:00.000Z`）固定时间派生字段；比对完成后若要起服务联调，应重新 `seed:local`（锚点回当天）。

守卫实现：`scripts/local-guard.mts` + `packages/database/src/demo-data/demo-config.ts`。
本套命令不读取真实 `.env`/密钥，不执行全局 prune，不触碰其他项目容器/卷。

## 2. 演示账号与预期权限

| 账号 ID | 显示名 | 主部门 | 角色 | 本地占位口令 | 预期权限 |
| --- | --- | --- | --- | --- | --- |
| `DEMO-EMPLOYEE` | 演示普通员工 | `demo-rnd`（研发中心） | `employee` | `Demo-Employee-2026!` | 目录/应用/需求只读与自助创建、互动、通知读写、本人模型 Key 管理与用量查看（见下） |
| `DEMO-SUPER-ADMIN` | 演示超级管理员 | `demo-admin`（平台管理部） | `employee` + `super_admin` | `Demo-SuperAdmin-2026!` | `super_admin` 通配权限 `*`，含全平台模型服务维度与组织/评审/运营管理 |

> 口令仅为本地占位；库内存 scrypt 哈希，不存明文。两个账号均为虚构演示身份，不对应任何真实员工。

### `employee` 角色权限码（`packages/database/src/authorization/system-roles.ts`）

`catalog:read`、`identity:department:read`、`notification:read`、`notification:create`、
`interaction:interact`、`application:create`、`application:publish`、`demand:create`、
`demand:read`、`demand:update`、`demand:submit`、`demand:claim`、`demand:interact`、
`application:read`、`application:update`、`creator:read`、`model_service:key:read`、
`model_service:key:manage`、`model_service:usage:read`。

其余预置角色（`application_admin`、`demand_operator`、`organization_admin` 等）保留在
`roles` 表定义中，本轮**不实施分发**；管理类演示操作由 `DEMO-SUPER-ADMIN` 承担。

## 3. 种子数据覆盖清单

| 域 | 主要表 | 本地演示内容 |
| --- | --- | --- |
| 身份 | `departments`、`employees`、`department_memberships`、`employee_roles`、`roles`、`dingtalk_sync_runs` | 4 部门、2 账号、角色与成员关系 |
| 应用 | `applications`、`application_versions`、`application_deliveries`、评审/评审队列 | 20 个应用及版本、交付渠道、评审记录 |
| 目录 | `catalog_categories`、`catalog_tags`、`application_catalog_metadata`、受众/标签/标签组 | 分类、标签、目录元数据 |
| 需求 | `ai_demands`、协作、评论、点赞、举报、进度、试点、应用关联 | 18 条需求及互动 |
| 通知 | `notifications` | 20 条演示通知（幂等键 `demo:notification:%`） |
| 分析 | `analytics_behavior_events`、`analytics_daily_aggregates`、导出任务、审计 | 行为事件、日聚合、导出作业 |
| Portal 资源 | `portal_skills`、`portal_skill_versions`、`portal_skill_files`、`portal_plugins`(+versions)、`portal_mcps`(+versions) | 2 技能 / 2 插件 / 2 MCP，各含版本；1 个技能文件 |
| Portal 互动 | `portal_favorites`、`portal_resource_comments` | 4 收藏（app/skill/plugin/mcp 各一）、4 条资源评论（含 1 条回复） |
| App Hunt | `portal_app_hunt_periods`、`portal_app_hunt_entries`、`portal_app_hunt_votes` | 1 个进行中周期、2 条提名、2 张有效票 |
| 模型 Key | `llm_api_keys` | 1 个 active、1 个 disabled；仅存摘要与展示前缀 |

## 4. 本地测试密钥口径（均非生产材料）

- **登录口令**：演示口令经 scrypt（`scrypt:v1:salt:derived`）哈希入库；每次种子哈希盐值不同，属预期，比对时排除 `password_hash` 列。
- **模型服务 Key**：明文为固定演示串 `sk-aihub-demo-…`，**不落库**；库内仅存
  HMAC-SHA256 十六进制摘要与 16 字符展示前缀。摘要用本地占位 HMAC 密钥计算
  （`portal.fixture.ts` 内 `DEMO_KEY_HMAC_SECRET`，注释标明生产须由
  `LLM_GATEWAY_HMAC_SECRET` 注入）。
- **登录加密 / 制品签名**：development 模式下缺省允许本地自生成；测试用 RSA 私钥样例见
  `packages/config/test-fixtures/encryption-key.pem`（仅测试夹具，不进生产部署）。
  种子库内不写入任何真实私钥、签名密钥或 DingTalk 凭据。

## 5. 敏感信息自查

- 无真实员工姓名、工号、邮箱或内网账号；账号均为 `DEMO-*` 虚构标识。
- 无生产密钥、私钥、token、真实 HMAC/签名/对象存储密钥落库。
- 资源描述与交付地址使用 `example.com` 类占位，不引用真实内网或生产 URL。
- 模型 Key 明文、口令明文不出现在文档与库表中。

## 6. 可重复性口径

- 所有实体主键为 `packages/database/src/demo-data/ids.ts` 内固定 UUID，重复种子按主键幂等 upsert。
- 两次初始化比对：关键表行数、固定 ID、角色权限、资源关联（版本/收藏/评论/提名/投票/Key 归属）应一致。
- 允许存在运行时差异：口令哈希盐值、`created_at`/`updated_at` 时间戳（随锚点日期浮动）、分析日聚合的当天归属。
- 保留期口径：行为事件按 180 天保留；固定旧锚点仅用于停服比对，服务运行后请按 §1 回当天锚点重新播种。
