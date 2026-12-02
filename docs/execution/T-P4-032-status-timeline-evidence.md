# T-P4-032 审核状态流转与版本时间线后端基线（状态机既有，只读投影对齐）

- **任务**：T-P4-032（record `reczz28dTVtqIfoM`）
- **状态**：本机 Portal 原生资源状态枚举、允许流转来源集合、版本历史只读端点与投影字段
  既有且可对照；本轮补齐缺失的原生流转边界与权限闸门单测。**无生产源码改动**，
  未捕获的目标上传/创建端点不登记，不补造状态事件历史或审核时长/结论。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 只读核对，未改动前端。

## 1. 对齐目标与本机裁决

台账目标：提交后展示「安全审核中 → 已发布」状态时间线；核对本机状态枚举与前端文案/色调
映射；上传/创建端点未捕获不编造方法路径与响应；审核时长、通过/驳回标准、审核端控制台
保持未验证。

本机审计结论：

- 状态机（原生资源，service + repository 守卫）：
  - `draft` / `withdrawn` → `in_review`（提交，owner）
  - `in_review` → `approved`（批准，审核权限，禁止自审）
  - `in_review` → `draft`（驳回修改，审核权限，禁止自审）
  - `approved` → `published`（发布，owner 或发布权限）
  - `published` / `in_review` / `approved` → `withdrawn`（下架，owner 或管理权限）
  - `archived` 为终态枚举，Portal 服务层不存在指向 archived 的流转方法。
- 应用（app）流转委托 `ApplicationService` 的 submitDraft / review / publish / withdraw，
  Portal 层不重写应用状态机；字段级草稿完整性由标准草稿校验兜底。
- 只读时间线：`GET /internal/portal/:resourceType/:resourceId/versions` 匿名只读
  （native 资源），版本条目投影 `versionId/version/changelog/createdAt/isCurrent/scanStatus`；
  dashboard 状态列表为登录态读模型。
- 未执行真实 submit/approve/request-changes/publish/withdraw 写链路；全部用隔离单测与
  离线替身，未连数据库。

## 2. 证据对照

### 2.1 已有证据，进入本轮对齐

| 证据（本机源码） | 规则结论 | 处理 |
| --- | --- | --- |
| `schema.ts` `PortalResourceStatus`：`draft/in_review/approved/published/withdrawn/archived` | 六态枚举，DB check 约束同集合 | 静态脚本逐态核对类型与查询 DTO 一致 |
| `CreatePortalDraftDto` 以外的列表查询 `status` IsIn 六态 | 查询状态枚举与状态机同集合 | 静态脚本核对 DTO 未收窄 |
| `submit` 原生：`requireOwned` 后 `transition(["draft","withdrawn"], "in_review")` | 草稿/下架后可重新提交 | 既有草稿提交用例保留；本轮补 withdrawn 重提边界 |
| `approve`：审核权限闸门 + 非自审 + `transition(["in_review"], "approved")` | 待审→已批准 | 既有自审禁止/批准用例保留 |
| `requestChanges`：审核权限闸门 + 非自审 + `transition(["in_review"], "draft")` | 待审→驳回回草稿 | 本轮补原生驳回边 |
| `publish` 原生：`requireOwnedOrPermission(PUBLISH)` + `transition(["approved"], "published")` | 已批准→已发布 | 本轮补原生发布边 |
| `withdraw` 原生：`requireOwned` + `transition(["published","in_review","approved"], "withdrawn")` | 三态可下架 | 本轮补原生下架边 |
| `repository.transition`：SQL `status in (allowed)`，0 行命中抛 `PORTAL_RESOURCE_STATE_CONFLICT` | 来源状态不匹配时不猜测流转 | 本轮补冲突原样透传用例 |
| `listVersions`：先 `findResourceById` 可见性校验，不可见抛 `PORTAL_RESOURCE_NOT_FOUND`；空树返回 `[]` | 时间线空态/404 边界 | 既有匿名 e2e 200/空列表/404/app 400 保留 |
| 版本条目类型 `PortalResourceVersionItem` 六字段 | 时间线投影白名单 | 静态脚本逐字段核对 |
| app `publishedAt`：取 `application_audit_events` 中 `application.published` 事件时间，无事件回退版本创建时间 | 发布时间只读投影 | 记为既有证据，不新增事件历史端点 |

### 2.2 无本机证据，不补的部分

| 目标侧 | 结论 | 处理 |
| --- | --- | --- |
| `POST /api/v1/.../upload`、`.../skill-create-or-submit` | Portal 控制器无 `/api/v1` 前缀、无 skill-create-or-submit、无通用上传路由 | 不登记未捕获端点的方法/路径/响应，记 PORTAL 待办 |
| 逐状态事件时间线（草稿→待审→已批准→已发布各节点时间/操作人） | 本机无状态流转历史读端点；outbox/审计事件为写侧记录，未对 Portal 公开投影 | 不补造事件流、操作人或节点时间 |
| 审核时长、通过/驳回标准、审核队列排队规则 | 服务层仅委托标准审核队列；时长与标准无读模型证据 | 不计算、不展示审核 SLA |
| 审核端控制台视角 | 本轮为门户侧状态展示对齐；审核队列认领/驳回详情不在公开读模型 | 不把审核端能力标记为已实现 |
| 上传会话与资产扫描产物明细 | 属 app 资产上传链路（`/internal/portal/dashboard/publish/app/:applicationId/uploads/*`），独立于 skill 提交 | 不在 032 状态机范围内展开 |

### 2.3 前端只读核对（PORTAL，未改）

- `src/types/common.ts` `PublishStatus` 六态与后端枚举一致。
- `src/apis/static-data.ts`：`publishStatusLabels` 六态文案（草稿/审核中/已批准/已发布/已下架/
  已归档）与 `statusTone` 六态色调映射齐全，未出现后端枚举外的状态键。
- 详情/版本时间线读取既有版本历史与资源 `status/createdAt/updatedAt` 字段；后端投影未缺字段。

## 3. 权限边界

- 提交：资源 owner；非 owner 抛 `PORTAL_RESOURCE_OWNER_REQUIRED`，不触达 transition。
- 批准/驳回：需 `APPLICATION_REVIEW` 权限，无权限抛 `PORTAL_REVIEW_FORBIDDEN`；owner 自审抛
  `PORTAL_SELF_REVIEW_FORBIDDEN`。
- 发布：owner 或 `APPLICATION_PUBLISH`（app 为 `APPLICATION_MANAGE`）。
- 下架：owner（app 为 owner 或 `APPLICATION_MANAGE`）。
- 版本时间线与公开目录为匿名只读；dashboard 状态列表必须登录。
- 状态不允许流转时仓储抛 `PORTAL_RESOURCE_STATE_CONFLICT`，服务层原样透传，不升级为成功。

## 4. 边界与禁区

- 不执行真实 `submit/approve/requestChanges/publish/withdraw` 持久化；离线替身只记录委托入参。
- 不新增状态事件历史端点、审核时长字段、操作人字段或审核端控制台视图。
- 不补造未捕获上传/创建端点；不把 app 资产上传会话并入 skill 提交契约。
- 未连 PostgreSQL，未跑 `test:api-data`、migrate/seed、`verify`、Docker 与真实写链路。

## 5. 变更文件

本切片**无生产源码改动**，仅补定向测试、证据脚本与执行文档：

- `packages/server/src/portal/portal.service.test.ts`：新增「T-P4-032 原生资源状态机与只读
  时间线边界」7 例——withdrawn 重提进入审核、驳回回草稿、批准后发布、发布后下架、
  非 owner 拒绝提交、无审核权限拒绝批准/驳回、状态冲突原样透传不猜测流转。
- `scripts/p3-032-status-timeline-evidence.test.mjs`：8 例 node:test 静态断言——六态枚举一致、
  五条原生流转边来源/目标、archived 无服务层流转、版本只读端点与投影白名单、dashboard 登录态、
  仓储来源状态守卫、未捕获端点缺席、测试锚点存在。
- `docs/execution/T-P4-032-status-timeline-evidence.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-032-status-timeline-evidence.test.mjs` | 0 | 8/8 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 114 例通过（基线 107，+7） |
| api 离线 portal 套件 | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/portal-auth.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 5 文件 / 52 例通过 |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 161/161 通过（基线 153，+8） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 7. 未验证项与缺口登记

- 状态事件历史（各节点时间/操作人）在真实库 outbox 与审计事件中的可投影性未回放；本机无公开读端点。
- 审核时长、队列排队顺序、通过/驳回标准与通知触达未在离线环境验证。
- 原生资源与 app 在 `archived` 终态上的进入路径（归档动作）不在 Portal 服务层，未走查。
- 目标站点「安全审核中 → 已发布」时间线为基线观察；当前前端壳场景未重跑。
- PORTAL 待办（另一仓库，本轮未改）：提交后状态时间线节点对齐版本历史与 `status` 字段；
  未捕获上传/创建端点待目标证据补齐后再契约；审核端视角与队列详情不在门户页内承接。
