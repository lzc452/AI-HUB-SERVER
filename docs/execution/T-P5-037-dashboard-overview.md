# T-P5-037 个人工作台只读证据核对（后端轮廓对齐 + 隔离/401 证据）

- **任务**：T-P5-037（record `reczz28dTVtqJhun`），主维度为前端；本切片只做 PLATFORM 后端只读核对。
- **状态**：工作台概览 `GET /internal/portal/dashboard` 已实现；本轮补 actor 委托与隔离证据，
  **无生产源码改动**。关注、实名、API Key、账号设置端点与目标「我的 Skills」分页列表缺口只登记，
  不补 PII 字段、不新增路由、不执行写库。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA 只读快照，未回放）

- **S02b 个人中心 `/dashboard`**：
  - `GET /api/v1/dashboard/skills?page=1&pageSize=10&sortBy=updated_at` ok；`GET /api/v1/categories` ok；
    `GET /api/v1/auth/me` ok；`GET /api/v1/auth/github/status` ok。
  - 主区「我的 Skills」：搜索框、排序「最近更新」、分类「所有场景分类」；空态「还没有发布任何
    Skill」「发布你的第一个 Skill」。
  - 侧栏入口：我的 Skills、发布 Skill、我的收藏、我的关注、实名认证、API 密钥、账号设置、退出登录。
- 未点击退出/解绑/保存；PII 不留存；目标工作台列表响应体未在网络摘要留存。

## 2. 本机工作台轮廓对照

### 2.1 概览响应（本机 DTO，非目标快照）

`GET /internal/portal/dashboard` →

```
{
  counts: { apps, skills, plugins, mcps, favorites },
  recentResources: [{ resourceType, resourceId, name, status, updatedAt }]
}
```

前端映射：`counts.favorites` → `favoriteCount`；`recentResources` → `recent` 列表行
（`href` 由前端拼 `/dashboard/publish?type=…&resourceId=…`）。

### 2.2 计数口径（仓储 SQL，全部按当前员工收窄）

| 计数 | 表 | 隔离条件 |
| --- | --- | --- |
| `apps` | `applications` | `owner_employee_id = actor.employeeId` |
| `skills` | `portal_skills` | `owner_employee_id = actor.employeeId` |
| `plugins` | `portal_plugins` | `owner_employee_id = actor.employeeId` |
| `mcps` | `portal_mcps` | `owner_employee_id = actor.employeeId` |
| `favorites` | `portal_favorites` | `employee_id = actor.employeeId` |

### 2.3 最近发布

四类资源 `union all` 后按 `updatedAt desc limit 12`；只按 owner 收窄，**不按发布状态过滤**
（草稿/审核中/已发布混合出现在最近列表，目标「我的 Skills」状态口径未捕获）。

### 2.4 空态

计数行缺失时兜底五个 `0`；`recentResources` 为空数组；前端列表区不渲染行、计数显示 0。

### 2.5 既有配套端点

- `GET /internal/portal/dashboard/stars`：我的收藏分页。
- `GET /internal/portal/dashboard/comments`：我的评论/回复分页。
- 发布草稿/版本/提交/审核/发布/下架链路见 `dashboard/publish/*`（P4 切片已核对）。

## 3. 权限与跨用户隔离证据

- 控制器类级 `@Authenticated()`；`dashboard` 方法**未**标 `@OptionalAuth()`，
  匿名/无效会话在守卫层抛 401，不触达服务与仓储。
- 控制器 `dashboard(actor)` → 服务 `dashboard(actor)` → 仓储 `dashboardSummary(actor)`，
  actor 原样透传（控制器/服务单测断言委托链）。
- 跨用户：五类计数与最近发布的 SQL 条件均绑定 `actor.employeeId`，其他员工的资源与收藏
  不会进入本机概览；匿名请求不返回任何他人工作台数据。
- 离线 e2e：`GET /internal/portal/dashboard` 匿名 401 已在 `portal-anonymous.e2e-spec.ts` 覆盖。

## 4. 字段边界（不扩 PII）

- 工作台概览只投影计数与最近发布行，**不**投影手机号、邮箱、实名、头像 URL、部门名等字段。
- `SessionActor`/`ActorContext` 现有字段：`employeeId, displayName, roleCodes, permissions,
  departmentIds, primaryDepartmentId, sessionId`；本机无简介、GitHub 绑定状态、命名空间字段。
- 本机 `llm_api_keys` 为 LLM 网关内部模型服务密钥，**不等同**目标用户侧 SkillHub API Token，
  不在工作台暴露给普通员工。

## 5. 缺口登记（本轮不补）

| 目标入口/能力 | 本机现状 | 处置 |
| --- | --- | --- |
| 我的关注 `/dashboard/following` | 无关注表/端点（见 035 草案） | 不新增路由 |
| 实名认证 `/dashboard/verify` | 无实名状态/证件端点 | 不扩 PII、不补端点 |
| API 密钥 `/dashboard/keys` | 无用户侧 Token 端点；内部网关密钥不外露 | 不补用户密钥链路 |
| 账号设置 `/dashboard/settings` | 无资料编辑/换绑/命名空间/注销端点 | 不补 |
| 「我的 Skills」分页列表 + 搜索/排序/分类筛选 | 工作台仅最近 12 条概览；我的发布走草稿/审核视图 | 无独立 `dashboard/skills` 分页端点，待目标契约证据 |
| 侧栏资料卡（简介/GitHub 绑定/头像） | actor 无对应字段 | 不投影无证据字段 |
| 最近发布状态口径 | 本机不按状态过滤 | 待目标列表状态筛选证据后复核 |

## 6. 边界与禁区

- 不执行真实工作台读库写库；所有委托/隔离断言使用内存替身。
- 不新增手机/邮箱/实名/头像等无证据 SessionActor 字段。
- 不新增关注、实名、API Key、设置端点；不引入 GitHub 绑定状态读取。
- 未跑 `test:api-data`、`verify`、migrate/seed、Docker、真实写链路与 `.real.e2e-spec.ts`。

## 7. 变更文件

本切片**无生产源码改动**：

- `packages/server/src/portal/portal.controller.test.ts`：+2 例——dashboard actor 委托与原样返回、
  仓储读取失败包装 400。
- `packages/server/src/portal/portal.service.test.ts`：+1 例——服务层把 actor 透传
  `dashboardSummary` 并原样返回概览。
- `scripts/p3-037-dashboard-overview.test.mjs`：静态断言——登录态路由、五类计数与最近发布隔离、
  空态兜底、无 PII 字段、无关注/实名/密钥/设置端点、匿名 401 e2e 覆盖、文档标记。
- `docs/execution/T-P5-037-dashboard-overview.md`：本对照与缺口文档。

## 8. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-037-dashboard-overview.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 133 例通过（130 +3） |
| api 离线 portal 套件 | 既有 6 文件 | 0 | 59 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 全量通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 9. PORTAL 待办（只读，另一仓库）

- 工作台计数卡/收藏卡/最近发布行按后端概览 DTO 渲染；空态走零计数与空列表。
- 「我的 Skills」分页列表、搜索/排序/分类筛选待后端独立 dashboard 列表契约后承接。
- 关注、实名、API Key、账号设置入口待对应后端域排期；本轮前端不造无数据面页面。
