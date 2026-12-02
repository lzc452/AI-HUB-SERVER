# T-P1-005 · 共享契约包字段、错误码与分页形状复核基线

| 项 | 内容 |
| --- | --- |
| 任务编号 | T-P1-005（record_id `reczz28dTVgHKhv5`） |
| 执行日期 | 2026-11-24 19:35（Asia/Shanghai） |
| 分支 / HEAD | `feature-doubao-work-develop` / `46d9eef7715a80d3bdfbc36c2f709cc05c592e4c` |
| 基线依据 | `artifacts/platform-baseline-report.md`（只读基线报告，未跟踪用户产物） |
| 归属范围 | `packages/contracts`；复核引用 `packages/server`、`apps/web` 既有投影 |

## 1. 本轮边界

**In scope**：复核 `packages/contracts` 既有字段、两套错误信封、两套分页形状、权限码族与已知缺口、metadata 出口约束；补一条最小可执行的静态契约校验；把观察到的形状与缺口登记入账。

**Out of scope（本轮不做）**：

- 不强行统一两套信封或两套分页；不把遗留 `ApiErrorResponse` 强制替换为 `ProblemDetails`。
- 不新增未观察到的字段、枚举或错误码字面量；`LOGIN_RATE_LIMITED` 等服务端既有字面量本轮只登记缺口，不折叠进契约集合。
- 不改生产代码、不改既有测试、不改配置与 lockfile；不连数据库、不跑 `test:api-data` / `verify`、不起真实写链路。
- PORTAL 仓（`D:\workspace\AI-HUB-PORTAL`）不在本轮改动范围。

## 2. 复核登记

### 2.1 两套错误信封（并存，不收敛）

| 信封 | 定义位置 | 字段（按源码顺序） | 本机使用事实 |
| --- | --- | --- | --- |
| `ProblemDetails` | `packages/contracts/src/problem-details.ts` | `type` `title` `status` `code` `message?` `detail?` `traceId` `details?` `fieldErrors?` `issues?` | 服务端全局异常过滤器 `packages/server/src/system/http/problem-details.filter.ts` 输出 `application/problem+json`；Zod 校验错误落 `fieldErrors` |
| `ApiErrorResponse` | `packages/contracts/src/errors.ts` | `code` `message` `traceId` `details?` `issues?` | 前端客户端 `apps/web/src/shared/api/client.ts` 以 `Partial<ApiErrorResponse>` 兼容既有错误体；服务端未全局改用该形状 |

`issues` 元素两套一致：`{ code: string; message: string; path?: string }`。过滤器对 detail 做 HTML 实体转义，错误码必须匹配 `^[A-Z][A-Z0-9_]{2,63}$` 安全域，否则回退通用码。

### 2.2 两套分页形状（并存，按既有 wire 保留）

| 形状 | 定义位置 | 字段 | 适用事实 |
| --- | --- | --- | --- |
| `PageResult<T>` | `packages/contracts/src/pagination.ts` | `items` `page` `pageSize` `total` | 新建列表接口的统一分页响应 |
| `PaginatedResult<T>` | `packages/contracts/src/interaction.ts` | `items` `total` | 互动域既有列表 wire；不带页码字段 |

既有数组响应（如分类、标签）继续保留原 wire shape，本轮不包成分页信封。

### 2.3 权限码族

权限码集中于 `packages/contracts/src/identity.ts` 的冻结对象 `PERMISSIONS`，共 **60** 条字面量，族分布：

| 族 | 条数 | 代表码 |
| --- | --- | --- |
| identity | 9 | `identity.employee.read` … `identity.sync.run` |
| security | 2 | `security.audit.export`、`security.read` |
| catalog | 1 | `catalog.read` |
| application | 6 | `application.create/read/update/review/publish/manage` |
| creator | 1 | `creator.read` |
| demand | 15 | `demand.create` … `demand.anonymous_audit` |
| interaction | 3 | `interaction.interact/moderate/anonymous_audit` |
| notification | 3 | `notification.read/create/deliver` |
| analytics | 14 | `analytics.platform.read` … `analytics.scope.all` |
| model_service | 6 | `model_service.key.read` … `model_service.gateway.config.manage` |

配套登记：

- `ASSIGNABLE_ROLE_CODES`：仅 `employee`、`super_admin` 可分发；其余预置角色保留定义但不分发。
- `PERMISSION_LABELS`：每条 `PERMISSIONS` 字面量都有中文标签；`*` 为全局权限通配。
- `PermissionCode`：冻结字面量联合 + `"*"` + `(string & {})` 宽兜底；`hasPermission` / `hasAnyPermission` / `hasAllPermissions` 支持通配判定。

### 2.4 已知缺口（只登记，本轮不补）

| 缺口 | 观察证据 | 处置 |
| --- | --- | --- |
| `LOGIN_RATE_LIMITED` 未入契约登录错误码集合 | 服务端 `packages/server/src/identity/identity.service.ts` 抛出 `Error("LOGIN_RATE_LIMITED")`（限流分支）；`packages/contracts/src/login.ts` 的 `LOGIN_ERROR_CODES`、`DINGTALK_SSO_ERROR_CODES` 均未收录 | 保持现状；待目标 wire 明确该错误的信封归属后，再先入契约草案、前后端同步投影。专属脚本对该缺口做双向守护：服务端抛出仍存在且契约集合未收录 |
| 服务端局部错误码未收敛到契约 | 如 `DRAFT_VALIDATION_FAILED`、`PORTAL_*`、制品扫描/上传原因码等，目前散落在 server 侧 | 本轮不枚举改写；后续新接口统一走契约登记码族时再收敛 |

### 2.5 metadata 出口白名单约束

- `analytics`：`BehaviorEventInput.metadata` 为有界记录 `Record<string, string | number | boolean>`；`validateBehaviorEventInput` 拒绝字符串值长度 > 512（`METADATA_VALUE_TOO_LONG`），事件名走固定词表。
- `application`：`ApplicationDraft` 全部字段类型化（`summaryHtml`、`audience`、`deliveries`、`risk` 等），未暴露整包未知 jsonb 体。
- `catalog`：`CatalogEntry` 字段类型化，不含 `Record<string, unknown>` 整包出口。
- 服务端投影守卫：`packages/server/src/portal/portal.service.ts` 的 `isCompleteApplicationDraft` 按草稿必填字段逐项校验；不完整的 Portal 私有 metadata 不落入 `application_drafts`，只允许创建应用壳以兼容旧请求。
- 既有不透明字段（登记保留，不本轮改造）：`NotificationPayload.detail?: Record<string, unknown>`；Outbox `payload` 泛型 `unknown`。

**约定**：目标新字段必须先进入契约草案，再做前后端投影；未观察到的字段不入契约；响应不得整包透传未投影的 jsonb。

## 3. 专属校验

脚本：`scripts/p1-005-contracts-baseline.test.mjs`（`node:test`，只读源码文本，无数据库、无运行时联调）。

覆盖用例：

1. `index.ts` 再导出两套信封、两套分页、`PERMISSIONS`、两组登录/SSO 错误码；
2. `ProblemDetails`、`ApiErrorResponse` 字段集合与源码一致；
3. `PageResult` / `PaginatedResult` 字段集合与源码一致；
4. 每条 `PERMISSIONS` 键都在 `PERMISSION_LABELS` 登记标签；
5. `LOGIN_RATE_LIMITED` 缺口双向守护（服务端抛出存在、契约两集合未收录）；
6. analytics metadata 有界类型 + 512 长度上限；
7. 草稿/目录条目保持类型化字段，无整包未知 jsonb 出口。

### 3.1 实际命令与结果

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node --test scripts/p1-005-contracts-baseline.test.mjs` | 0 | 8 通过 / 0 失败 |
| `pnpm --filter @ai-hub/contracts test`（经 corepack 10.34.5 缓存副本调用，未联网装依赖） | 0 | 2 个测试文件 / 4 个用例通过（`analytics.test.ts` 2、`permission.test.ts` 2） |

基线脚本段（改动前快照）：`node --test scripts/*.test.mjs` → 36 通过 / 0 失败，退出码 0。全量 turbo `test`（含数据库背靠背文件）本轮按门禁停用，结果见基线报告。

## 4. 未验证项与限制

- 未运行前后端类型对齐的联调核对；契约与 server DTO 的逐字段映射未在本轮全量比对。
- 未验证运行时行为、真实登录限流返回的 HTTP 状态码与信封形状（无会话、不连库）。
- `ApiErrorResponse` 在新接口的实际使用范围未做全仓调用图扫描；登记结论以本轮读取到的消费点为准。
- 错误码收敛清单（2.4 第二行）未穷举，后续按域补登。

## 5. 后续开发必须复跑的最小门禁

1. `node --test scripts/p1-005-contracts-baseline.test.mjs`
2. `pnpm --filter @ai-hub/contracts test`
3. 根门禁：`pnpm typecheck`、`pnpm boundaries`、`pnpm lint`、`node --test scripts/*.test.mjs`
4. 禁跑：`pnpm test` 的 turbo 段、`test:api-data`、`test:input-validation`（涉真实 PG）、`verify`、数据库与 Docker、真实写链路。
