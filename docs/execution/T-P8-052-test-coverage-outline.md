# T-P8-052 PLATFORM 测试补齐切片（证据草案 + 离线测试）

- **任务**：T-P8-052（record `reczz28dTW1rg0sY`），阶段 P8 测试补齐；本切片只在
  PLATFORM 仓库补真实测试缺口，PORTAL 前端测试由前端伙伴并行，本轮只读不碰。
- **状态**：所有新增用例为离线单测/静态脚本，使用隔离桩与 fake；不连真实 PostgreSQL、
  对象存储、ClamAV、LLM 网关，不触发安装/保存/投票/盲盒等写链路。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 只读。

## 1. 盘点口径

依据 FE 审计 §7、BE 审计 §8、契约审计 §10 既有测试布局盘点：

- `packages/contracts` 基线：2 文件 / 4 例（`analytics.test.ts`、`permission.test.ts`）。
- `packages/server/src/authorization`：守卫 7 例，仅断言 `UnauthorizedException` 实例，
  未断言具体错误码，`IDENTITY_SERVICE_UNAVAILABLE` 分支零覆盖，reason 透传未断言。
- `packages/server/src/portal/portal.list-query.test.ts`：基线 6 例，仅覆盖
  `toPortalListInput`；专家包/工作台评论/评论排序/版本标签/资源类型解析的归一化 helper
  无直接用例。
- `application.service.test.ts` 单文件 111 例，状态机/CAS/自审/下架/归档/恢复/通知失败
  回滚已重度覆盖，**本轮不重复计数**；仓储 SQL 投影在真实库下的行为不在离线范围内。

## 2. 覆盖矩阵

| 测试层 | 基线 | 本轮净增 | 补齐缺口 |
| --- | --- | --- | --- |
| contracts 词表/信封形状 | 2 文件 / 4 例 | +1 文件 / +6 例 | LOGIN 6 码、DINGTALK_SSO 7 码前缀与唯一性；两套词表不相交；`ApiErrorResponse` / `ProblemDetails` / `PageResult` 样本字段形状 |
| server 守卫 401 分支 | 7 例（实例断言） | +4 例 | 缺凭据 `IDENTITY_CREDENTIALS_REQUIRED`；identity 未注入 `IDENTITY_SERVICE_UNAVAILABLE`；会话失败 `SESSION_INVALID` reason 透传；非 Error 抛出回落兜底码 |
| portal DTO 归一化回落 | 6 例 | +9 例 | 专家包输入 q 优先/默认/钳制；工作台评论 view/sort/resourceType 默认与回落；评论排序仅 `new`；版本标签空白回落；资源类型与 native 解析非法分支 |
| api 离线 portal e2e | 4 文件 / 53 例 | 0 | 本轮未改 api 层，复跑确认无回归 |
| swc 输入边界 | 2 文件 / 21 例 | 0 | 本轮未改 DTO 类装饰器，复跑确认无回归 |
| scripts 静态门禁 | 241 例 | +6 例 | 052 落点、错误码对齐、离线边界、变更文件收敛核对 |

## 3. 本轮测试落点

### 3.1 契约层 `packages/contracts/src/login.test.ts`（新增）

- `LOGIN_ERROR_CODES` 固定 6 个值，统一 `LOGIN_` 前缀，取值唯一。
- `DINGTALK_SSO_ERROR_CODES` 固定 7 个值，统一 `DINGTALK_SSO_` 前缀，取值唯一。
- 两套词表取值不相交，避免错误码串用。
- `ApiErrorResponse` 样本：`code/message/traceId` 与可选 `issues` 字段形状。
- `ProblemDetails` 样本：`status/code/traceId` 与 `fieldErrors` 映射形状。
- `PageResult<T>` 样本：`items/page/pageSize/total` 分页信封形状。

### 3.2 守卫 401 三分支 `permission.guard.test.ts`（追加）

| 分支 | 触发条件 | 断言错误码 |
| --- | --- | --- |
| 缺凭据 | 受保护路由未携带 employeeId/sessionId | `IDENTITY_CREDENTIALS_REQUIRED` |
| 身份服务未注入 | 凭据齐全但 `identity` 为 `undefined` | `IDENTITY_SERVICE_UNAVAILABLE` |
| 会话校验失败 | `getActorContext` 抛 `Error("SESSION_INVALID")` | reason 原样透传 `SESSION_INVALID` |
| 非 Error 抛出 | 身份服务抛出非 `Error` 值 | 回落兜底 `SESSION_INVALID`，不泄露内部细节 |

### 3.3 portal DTO 归一化 `portal.list-query.test.ts`（追加）

- `toPortalSkillPackageInput`：q 优先于 query 别名；缺省 `latest` / page 1 / pageSize 20；
  非法分页回落，pageSize 超 100 钳到 100。
- `toDashboardCommentQuery`：缺省 `replies` / `latest` / page 1 / pageSize 20；
  `resourceType` 与合法 view/sort 透传；非法分页回落并钳制 pageSize。
- `toPortalCommentSort`：仅 `new` 合法，其余与缺失回落 `null`。
- `toPortalVersionLabel`：undefined/空串/纯空白回落 `null`；去空白后透传版本号。
- `parseResourceType`：`app/skill/plugin/mcp` 透传；非法抛 `PORTAL_RESOURCE_TYPE_INVALID`。
- `parseNativeResourceType`：拒绝 `app`（`PORTAL_NATIVE_RESOURCE_TYPE_REQUIRED`）；
  skill/plugin/mcp 透传；非法类型抛资源类型错误码。

## 4. 隔离与边界纪律

- 新增测试仅使用 vitest 桩与本地 fake，不实例化 Kysely 仓储，不引用
  `startPostgresTestContainer` / `startClamAvTestContainer`，不读取 `TEST_DATABASE_URL`。
- 未为 contest / soul / hermes 等 P6/P7 未实现域新增任何生产端点、DTO 或仓储方法；
  这些域只在下文登记为未验证缺口。
- 未改动任何生产源码（controller/service/repository/module/配置/迁移）；本次提交仅含
  测试文件、静态脚本与本执行文档。
- 未执行安装、收藏、投票、评论、盲盒抽取等写链路；测试内不装配写仓储。

## 5. 未验证 / 缺口登记（不宣告已覆盖）

| 缺口 | 现状 | 处置 |
| --- | --- | --- |
| 真实 PG 仓储/状态机集成 | `test:api-data`、`.real.e2e-spec.ts` 需真实库与种子账号，本轮未跑 | 保留既有集成测试占位，待真实环境执行 |
| 仓储 SQL 投影断言 | 离线 fake 只验证调用入参与返回形状，未校验 SQL 列/ JOIN/可见性条件 | 登记缺口，由 DB 集成阶段覆盖 |
| contest/soul/hermes 端点 | 后端零数据面，无契约可读 | 不为凑覆盖新增 API；待目标站证据留存后补 |
| 覆盖率量化 | 仓库无强制覆盖率门槛，本轮不产出语句/分支覆盖率百分比 | 以用例落点与缺口登记为准 |
| api 层契约回归 | 离线 portal 套件 53 例、swc 输入边界 21 例复跑通过，未改 api 源码 | 后续 api 改动时随套件回归 |

## 6. 变更文件

- `packages/contracts/src/login.test.ts`（新增）：契约词表与信封形状测试。
- `packages/server/src/authorization/permission.guard.test.ts`（追加）：401 三分支错误码断言。
- `packages/server/src/portal/portal.list-query.test.ts`（追加）：DTO 归一化回落分支测试。
- `scripts/p3-052-test-coverage-outline.test.mjs`（新增）：边界落点静态核对。
- `docs/execution/T-P8-052-test-coverage-outline.md`（本文件）。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 3 文件 / 10 例通过（基线 2/4，净增 1 文件 / 6 例） |
| server 守卫 + portal 定向 | `vitest run src/authorization src/portal` | 0 | 6 文件 / 162 例通过；guard 11 例（+4），portal 150 例（+9） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（未改） |
| api 输入边界（swc 配置） | `vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（未改） |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 全量通过（基线 241，净增 6 例） |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 752 模块 / 2069 依赖，无违规（基线 751/2068，+1 测试模块） |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 5 个文件全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker 构建/推送、
`.real.e2e-spec.ts` 与 DB 集成测试、生产写链路。

## 8. PORTAL 待办（只读，另一仓库）

- 前端 `tests/portal.test.tsx`、`tests/notifications.test.tsx`、
  `tests/e2e/portal.spec.ts` 由前端伙伴并行处理；本切片不修改前端文件。
- 前端不自行假设后端错误码与分页形状，错误信封/分页字段以 `packages/contracts`
  既有类型为准。
