# T-P4-033 作者侧动作入口与权限闸门后端基线（闸门既有，委托与拒绝分支对齐）

- **任务**：T-P4-033（record `reczz28dTVtqHOzX`）
- **状态**：本机 `PUT /dashboard/publish/:type/:id` 与 submit/approve/request-changes/publish/withdraw
  动作路由、owner 归属与 `APPLICATION_*` 权限闸门既有；本轮补齐缺失的权限拒绝分支单测与
  控制器动作委托透传用例。**无生产源码改动**，未捕获的目标更新/下架端点不登记。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 只读核对，未改动前端。

## 1. 对齐目标与本机裁决

台账目标：登记作者侧卡片动作入口轮廓（版本历史/评测报告/更新/下架）；核对本机 API 层封装与
无 UI 调用方现状；动作回写路径未验证，不实现为已验证闭环；权限依赖 `APPLICATION_*` 码有登记。

本机审计结论：

- 动作路由全部挂在控制器类级 `@Authenticated()` 守卫下，匿名由 PermissionGuard 返回 401；
  公开目录/详情/版本历史另挂 `@OptionalAuth()`，与动作入口不混用。
- 服务层闸门：
  - 建草稿：`APPLICATION_CREATE`，无权限抛 `PORTAL_PUBLISH_FORBIDDEN`。
  - 提交 / 更新草稿：`requireOwned` 归属闸门，非 owner 抛 `PORTAL_RESOURCE_OWNER_REQUIRED`。
  - 批准 / 驳回修改：`APPLICATION_REVIEW`，无权限抛 `PORTAL_REVIEW_FORBIDDEN`；owner 自审抛
    `PORTAL_SELF_REVIEW_FORBIDDEN`。
  - 发布：原生资源 owner 或 `APPLICATION_PUBLISH`；应用遗留发布走 owner 或 `APPLICATION_MANAGE`。
  - 下架：原生资源 owner；应用走 owner 或 `APPLICATION_MANAGE`。
- 全部用隔离单测与离线替身验证；未执行真实写库、审核流转或下架。

## 2. 证据对照

### 2.1 已有证据，进入本轮对齐

| 证据（本机源码） | 规则结论 | 处理 |
| --- | --- | --- |
| 控制器 `@Controller("/internal/portal")` + 类级 `@Authenticated()` | 动作入口默认登录态 | 静态脚本逐路由断言未被 `@OptionalAuth()` 覆盖 |
| `@Put("dashboard/publish/:resourceType/:resourceId")` → `updateDraft` | 更新草稿委托 actor/类型/id/body | 控制器委托用例 + 非 owner 拒绝用例 |
| `@Post(".../submit")` → `submit` | 提交审核 owner 闸门 | 032 已覆盖状态边；本轮归属闸门补齐对照 |
| `@Post(".../approve")` → `approve(actor, type, id, comment?)` | 审核权限 + 非自审；意见可选透传 | 控制器意见透传用例；权限拒绝既有 |
| `@Post(".../request-changes")` → `requestChanges(actor, type, id, comment?)` | 审核权限 + 非自审；意见可选透传 | 控制器意见透传用例；权限拒绝既有 |
| `@Post(".../publish")` → `publish(actor, type, id)` | owner / 发布权限通道 | 控制器委托用例；非 owner 无权限拒绝用例 |
| `@Post(".../withdraw")` → `withdraw(actor, type, id, reason?)` | owner / 管理权限通道；原因可选透传 | 控制器原因透传用例；非 owner 拒绝用例 |
| `contracts/src/identity.ts`：`APPLICATION_CREATE/REVIEW/PUBLISH/MANAGE` | 权限码集合既有 | 静态脚本逐码核对 |
| `requireOwned`：ownerEmployeeId 不一致抛 `PORTAL_RESOURCE_OWNER_REQUIRED` | 归属闸门集中实现 | 服务层拒绝分支用例 |

### 2.2 无本机证据，不补的部分

| 目标侧 | 结论 | 处理 |
| --- | --- | --- |
| 目标侧更新/下架端点（未捕获路径与响应） | Portal 控制器无 `/api/v1` 前缀、无 `skill-create-or-submit` | 不登记未捕获端点的方法/路径/响应 |
| 作者侧单方撤回能力 | 本机下架需 owner 或管理权限，且走平台状态机；不假设作者可单方撤回 | 不放宽归属或权限闸门 |
| 审核端控制台动作页面 | 审核队列认领/驳回/详情属审核端契约，不在门户作者侧入口 | 不把审核端能力标记为已实现 |
| 卡片动作可见性规则（按状态/权限显示按钮） | 前端入口草案待 UI 切片承接；后端仅提供闸门与状态投影 | 不在后端补按钮可见性配置 |
| 评测报告/版本历史卡片动作 | 只读时间线已在 032 对齐；报告入口另列待办 | 不重复登记写动作 |

### 2.3 前端只读核对（PORTAL，未改）

- `src/apis/dashboard.ts`：`updatePublishDraft`（PUT）、`submitPublishDraft`（POST submit）、
  `approvePublish`、`requestChangesPublish`、`publishLegacy`、`withdrawPublish` 与后端路由一一对应。
- 审核四个封装（approve/request-changes/publish/withdraw）在 `src/` 内零 UI 调用方，
  `API-INTEGRATION-REPORT.md` 登记为「契约已实现（无 UI 消费）」；建草稿/更新/提交经
  `src/hooks/dashboard.ts` 由发布页向导调用。
- 本轮未改前端封装与调用方。

## 3. 权限边界明细

| 动作 | 归属 | 权限码 | 拒绝错误码 |
| --- | --- | --- | --- |
| 建草稿 | — | `application.create` | `PORTAL_PUBLISH_FORBIDDEN` |
| 提交审核 | owner | — | `PORTAL_RESOURCE_OWNER_REQUIRED` |
| 更新草稿 | owner | — | `PORTAL_RESOURCE_OWNER_REQUIRED` |
| 批准 | 非自审 | `application.review` | `PORTAL_REVIEW_FORBIDDEN` / `PORTAL_SELF_REVIEW_FORBIDDEN` |
| 驳回修改 | 非自审 | `application.review` | `PORTAL_REVIEW_FORBIDDEN` / `PORTAL_SELF_REVIEW_FORBIDDEN` |
| 发布（原生） | owner 或有权限 | `application.publish` | `PORTAL_RESOURCE_OWNER_REQUIRED` |
| 发布（应用遗留） | owner 或有权限 | `application.manage` | `PORTAL_RESOURCE_OWNER_REQUIRED` |
| 下架（原生） | owner | — | `PORTAL_RESOURCE_OWNER_REQUIRED` |
| 下架（应用） | owner 或有权限 | `application.manage` | `PORTAL_RESOURCE_OWNER_REQUIRED` |

## 4. 边界与禁区

- 不执行真实 `createDraft/updateDraft/submit/approve/requestChanges/publish/withdraw` 持久化；
  离线替身只记录委托入参与拒绝分支。
- 不新增未捕获端点、不补按钮可见性配置、不把审核端页面能力纳入门户作者侧。
- 未连 PostgreSQL，未跑 `test:api-data`、migrate/seed、`verify`、Docker 与真实写链路。

## 5. 变更文件

本切片**无生产源码改动**，仅补定向测试、证据脚本与执行文档：

- `packages/server/src/portal/portal.service.test.ts`：新增「T-P4-033 作者侧动作入口权限闸门」
  4 例——无创建权限拒绝建草稿、非 owner 拒绝更新草稿、非 owner 无发布权限拒绝发布、
  非 owner 拒绝下架；拒绝后仓储写方法未被调用。
- `packages/server/src/portal/portal.controller.test.ts`：新增 5 例动作委托透传——更新草稿
  actor/类型/id/body、批准与驳回意见、发布 actor/类型/id、下架原因。
- `scripts/p3-033-author-action-permission-evidence.test.mjs`：8 例 node:test 静态断言——
  动作路由登录态、创建权限闸门、owner 归属闸门、审核权限与自审禁令、发布/下架权限通道、
  权限码登记、未捕获端点缺席、测试锚点存在。
- `docs/execution/T-P4-033-author-action-permission-evidence.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-033-author-action-permission-evidence.test.mjs` | 0 | 8/8 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 123 例通过（基线 114，+9） |
| api 离线 portal 套件 | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/portal-auth.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 5 文件 / 52 例通过 |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 169/169 通过（基线 161，+8） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 7. 未验证项与缺口登记

- 动作按钮在各状态下的可见性/置灰规则未在后端登记，属前端入口草案；状态投影见 032 基线。
- 应用遗留发布（approved → published）的历史兼容路径仅经离线替身对照，真实审批队列链路未回放。
- 审核端控制台的认领、驳回理由、队列详情契约不在本轮范围；待审核后端契约先行。
- PORTAL 待办（另一仓库，本轮未改）：发布卡片动作区草案按状态/权限承接；approve/request-changes/
  publish/withdraw 封装待审核后台开工后接入；更新/下架/撤回回写路径待目标证据补齐再定契约。
