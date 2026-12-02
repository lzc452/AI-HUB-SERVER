# T-P1-007 · 双 wire 风格接口适配层对齐复核基线

| 项 | 内容 |
| --- | --- |
| 任务编号 | T-P1-007（record_id `reczz28dTVjCOvvu`） |
| 执行日期 | 2026-11-24 19:51（Asia/Shanghai） |
| 分支 | `feature-doubao-work-develop` |
| 基线基点 | `46d9eef7715a80d3bdfbc36c2f709cc05c592e4c`；本轮开始于 006 提交 `aa2a25d8637184cc5eb520a34b72537f84bfe406` |
| 基线依据 | `artifacts/platform-baseline-report.md`（只读基线报告，未跟踪用户产物） |
| 归属范围 | `packages/server`（Portal 适配层、鉴权守卫、HTTP 异常过滤器） |

## 1. 本轮边界

**In scope**：登记目标侧两种 wire 风格作为历史参考；核对本机 Portal 适配层是否委托标准 ApplicationService、审核/目录/审计/Outbox 不变量是否被绕过；核对 401 对匿名与失效会话的区分边界；补最小可执行静态校验。

**Out of scope（本轮不做）**：

- 不把目标历史 wire 风格（`{code,data,message}` 包装、直返业务对象、`{error:unauthorized}`）写成本机必须照搬的实现约束。
- 不改生产代码、不改既有测试、不改配置与 lockfile；不连数据库、不起真实服务、不跑真实写链路。
- PORTAL 仓（`D:\workspace\AI-HUB-PORTAL`）与前端客户端适配不在本轮改动范围。

## 2. 目标侧 wire 观察（仅作参考，非本机约束）

| 目标风格 | 观察到的轮廓 | 处置 |
| --- | --- | --- |
| `/api/skills` 包装 | 响应 `{ code, data, message }` | 仅登记；新接口字段以契约投影为准，不强制套用该包装 |
| `/api/v1/*` 直返 | 响应体直接为业务对象 | 仅登记；本机既有 `/internal/*` 形状保持不变 |
| 401 形状 | `{ error: "unauthorized" }` | 仅登记；本机 401 以 ProblemDetails 为准（见 2.4） |

> 两种 wire 复刻时不需要照搬历史风格；前后端字段以契约投影为准。

## 3. 本机路由与适配层核对（源码证据）

### 3.1 本机控制器前缀

扫描 `packages/server/src` 全部 `@Controller(...)`：业务控制器均挂在 `/internal/*` 下（`/internal/portal`、`/internal/applications`、`/internal/demands`、`/internal/catalog`、`/internal/identity`、`/internal/analytics`、`/internal/notifications`、`/internal/security`、`/internal/model-service`、`/internal/creator/applications`、`/internal/portal/notifications`、`/internal/health`、`/internal/metrics` 等）。

- 不存在 `/api/skills` 控制器；
- 不存在 `/api/v1/*` 业务控制器；
- 唯一非 `/internal` 前缀是 `llm-gateway` 的 `@Controller("/v1")`：OpenAI 兼容模型网关表面，由独立 `ApiKeyGuard` 与 `LlmGatewayExceptionFilter` 处理，与目标 `/api/v1/*` 业务 wire 不是同一套边界。

### 3.2 Portal 控制器委托结构

`packages/server/src/portal/portal.controller.ts`：

- `@Controller("/internal/portal")`，类级 `@Authenticated()`；
- 只读端点（home/apps/skills/plugins/mcps/departments/comments/skill-packages/apps-hunt/docs 等）标 `@OptionalAuth()`，参数取 `@CurrentActorOrNull()`；
- 写端点（草稿、版本、提交审核、批准、要求修改、发布、下架、收藏、评论、投票、仪表盘）取 `@CurrentActor()`；
- 控制器私有 `call(...)` 只做错误归类：草稿校验错误包成 `DRAFT_VALIDATION_FAILED` + `issues`；`NOT_FOUND` → 404；`FORBIDDEN` / `OWNER_REQUIRED` / `SELF_REVIEW` → 403；其余 → 400。控制器不直接读写仓储。

### 3.3 app 写入委托标准 ApplicationService（不绕过不变量）

`packages/server/src/portal/portal.service.ts`：`PortalService` 注入 `KyselyPortalRepository`（Portal 原生资源）与可选 `ApplicationLifecycleService`（`Pick<ApplicationService, ...>`）。注释明确：app 的所有写入均委托标准 ApplicationService，避免绕过审核、目录、审计与 Outbox 不变量。

Pick 出的标准生命周期方法：`claimReview`、`createApplication`、`getApplication`、`getDraft`、`getReviewQueue`、`listVersions`、`publish`、`review`、`saveDraft`、`submitDraft`、`withdraw`。

| Portal 写操作 | app 分支委托 | 非 app 原生资源 |
| --- | --- | --- |
| `createDraft` | `createApplication` + 完整草稿时 `saveDraft`；不完整 metadata 只建应用壳 | repository `createDraft` |
| `updateDraft` | `saveDraft`（缺完整草稿抛 `PORTAL_APP_DRAFT_REQUIRED`） | repository `updateDraft` |
| `draft` | `getDraft`（权限/归属先守卫） | — |
| `saveVersion` | `getDraft` + `saveDraft`（版本/变更记录写回草稿） | repository `saveVersion` |
| `submit` | `getDraft` + 完整草稿守卫 + `submitDraft` | repository `transition` |
| `approve` | `reviewApplication` → `claimReview`（available 时）+ `review` | repository `transition`（含自审拦截） |
| `requestChanges` | `reviewApplication` → `review` | repository `transition`（含自审拦截） |
| `publish` | `getApplication` → 状态/版本守卫 + `publish` | repository `transition` |
| `withdraw` | `withdraw` | repository `transition` |

- 审核队列候选解析走 `listVersions` + `getReviewQueue`；多有效队列不猜测版本，抛 `PORTAL_REVIEW_QUEUE_CONFLICT`；被他人认领抛 `PORTAL_REVIEW_CLAIMED_BY_OTHER`。
- 应用错误经 `applicationErrorMap`（17 条）映射为 `PORTAL_*` 码；未映射前缀兜底 `PORTAL_APPLICATION_<CODE>`；`DraftValidationError` 原样上抛，由控制器包装回显 `issues`；`PORTAL_*` 码不再二次包装。
- 草稿守卫：`extractApplicationDraft` / `requireCompleteApplicationDraft` 经 `isCompleteApplicationDraft` 逐项校验；不完整 Portal 私有 metadata 不落入 `application_drafts`。

### 3.4 401 / 403 边界（permission.guard.ts）

| 场景 | 守卫行为 | 错误码 |
| --- | --- | --- |
| `@OptionalAuth()` 且无凭据 | 匿名放行，不设置 actor | — |
| 必填端点缺凭据 | 401 | `IDENTITY_CREDENTIALS_REQUIRED` |
| IdentityService 不可用 | 401 | `IDENTITY_SERVICE_UNAVAILABLE` |
| 会话校验抛错 | 401，透传原始 reason（兜底 `SESSION_INVALID`） | 如 `SESSION_INVALID` |
| 权限不满足 `allOf` / `anyOf` | 403 | `NOT_AUTHORIZED` |
| 端点未声明授权元数据 | 403 | `AUTHORIZATION_METADATA_REQUIRED` |

凭据读取优先 HttpOnly Cookie（`aihub_eid` / `aihub_sid`），保留 `x-employee-id` / `x-session-id` 请求头作为非浏览器/测试客户端兼容通道。

### 3.5 全局错误信封

`packages/server/src/system/http/problem-details.filter.ts`：全局 `@Catch()` 过滤器输出 `application/problem+json` 的 `ProblemDetails`；401 登记标题 `Unauthorized` / 码 `UNAUTHORIZED`；Zod 错误落 `VALIDATION_ERROR` + `fieldErrors`；`issues` 元素按安全域过滤；detail 做 HTML 实体转义。未处理异常记 error 日志并回 `INTERNAL_ERROR`。

## 4. 专属校验

脚本：`scripts/p1-007-portal-adapter-baseline.test.mjs`（`node:test` + `node:assert/strict`，只读源码文本，无数据库、无运行时联调）。

覆盖用例：

1. 本机控制器前缀核对：存在 `/internal/portal`，不存在 `/api/skills` 与 `/api/v1` 业务控制器；
2. `ApplicationLifecycleService` Pick 含 11 个标准生命周期方法；app 写操作直接委托或经 `reviewApplication` 委托；非 app 分支保留 repository；
3. 守卫 401/403 边界：匿名放行、三类 401 码、reason 透传、`NOT_AUTHORIZED`、元数据缺失 403；
4. 全局过滤器输出 `application/problem+json` 的 `ProblemDetails`，401 标题/码已登记；
5. 草稿守卫存在，控制器包装 `DRAFT_VALIDATION_FAILED` + `issues`。

### 4.1 实际命令与结果

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node --test scripts/p1-007-portal-adapter-baseline.test.mjs` | 0 | 5 通过 / 0 失败 |
| `pnpm --filter @ai-hub/server exec vitest run src/portal src/authorization src/system/http`（corepack 10.34.5 缓存副本，未联网装依赖） | 0 | 8 个测试文件 / 71 个用例通过 |

定向覆盖：`portal.service.test.ts`、`portal-notification.controller.test.ts`、`permission.guard.test.ts`、`controller-metadata.test.ts`、`problem-details.filter.test.ts`、`problem-details.filter.spec.ts`、`domain-error.spec.ts`、`input-validation.spec.ts`。其余 server 单元段与真实 PG 背靠背文件本轮未收集；停用清单见基线报告。

## 5. 未验证项与限制

- 未启动 Nest 应用；401/403 的真实 HTTP 状态码、响应头与前端实际解析路径未做运行时联调。
- 未验证 Portal 适配层在真实会话、真实审核队列下的委托链路（无数据库、无真实写链路）。
- 目标 `/api/skills`、`/api/v1/*`、`{error:unauthorized}` 仅依据计划轮廓登记，未在本机抓包复核；目标 wire 字段全集未观察，不入契约。
- 前端 `apiFetch` 对两种错误形状的兼容处理属 PORTAL 仓，本轮未核对。
- `llm-gateway` `/v1` 表面的 OpenAI 兼容响应形状未在本轮展开登记。

## 6. 后续开发必须复跑的最小门禁

1. `node --test scripts/p1-007-portal-adapter-baseline.test.mjs`
2. server 包定向单元：`pnpm --filter @ai-hub/server exec vitest run src/portal src/authorization src/system/http`
3. 根门禁：`pnpm typecheck`、`pnpm boundaries`、`pnpm lint`、`node --test scripts/*.test.mjs`
4. 禁跑：真实 PG 背靠背、`test:api-data`、`verify`、Docker、真实写链路；新接口字段先入契约草案再做适配层投影。
