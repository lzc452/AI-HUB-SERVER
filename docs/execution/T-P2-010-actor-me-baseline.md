# T-P2-010 会话 me 状态与匿名/已登录轮廓对齐（已实现）

- **任务**：T-P2-010（record_id `reczz28dTVjCNkYh`）
- **状态**：已实现（后端 actor 白名单投影 + 定向测试）
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM` 的 identity/contracts 与测试；未改 `AI-HUB-PORTAL`，未写飞书。

## 1. 对齐目标与本机落点

- 目标参考：`GET /api/v1/auth/me` —— 游客返回 401 `{ error: "unauthorized" }`；
  登录态 ok，但响应体会话外未读取，未观察到的字段不补。
- 本机落点：`GET /internal/identity/actor`，由 `@Authenticated()` 守卫装配
  `ActorContext`；控制器把会话轮廓以白名单投影后回传。
- 前端只读核对：`AI-HUB-PORTAL` `getCurrentActor()` 请求该端点，
  `announceUnauthorized: false`，匿名 401 不触发“会话失效”弹窗；本轮未改前端。

## 2. 契约轮廓（既有 `ActorContext`，未新增平行类型）

```ts
interface ActorContext {
  employeeId: string;
  displayName?: string;
  roleCodes: readonly string[];
  permissions?: readonly PermissionCode[];
  departmentIds: readonly string[];
  primaryDepartmentId: string;
  sessionId: string;
}
```

- 七个证据字段：`employeeId / displayName / roleCodes / permissions /
  departmentIds / primaryDepartmentId / sessionId`。
- `displayName`、`permissions` 保持契约可选；缺省时不补键。
- 契约 `packages/contracts/src/identity.ts` 本轮未改动字段结构。

## 3. 控制器投影口径

`IdentityController.getActor` 不原样回传内部 actor 对象，改为显式白名单投影：

- 只取上述七个字段；`passwordHash / status / email / employeeNumber` 等
  内部或 PII 字段不进入响应边界。
- `roleCodes / permissions / departmentIds` 数组拷贝，不把内部引用直接暴露。
- 可选字段缺省时以条件展开省略键，满足 `exactOptionalPropertyTypes`。
- 服务装配层 `getActorContextFromRepository` 的 actor 字面量同样只有七字段；
  停用角色只保留在 `roleCodes`，其权限不计入 `permissions`（既有不变量）。

## 4. 匿名 / 异常口径

- 无凭据：守卫抛 `UnauthorizedException("IDENTITY_CREDENTIALS_REQUIRED")`，
  全局 `ProblemDetailsFilter` 输出 `application/problem+json` 信封。
- 会话失效 / 员工停用：`SESSION_INVALID`、`ACTOR_NOT_ACTIVE` 等 reason 透传；
  `IdentityService` 不可用抛 `IDENTITY_SERVICE_UNAVAILABLE`。
- 匿名 401 是合法浏览状态，前端不弹窗；已登录返回只读轮廓，可直接渲染。

## 5. 边界与禁区

- 不新增权限码、不新增迁移、不写库、不触达用户资料/收藏/行为/下载/点赞/评论。
- 不回填未观察到的已登录响应字段；PII（密码哈希、邮箱、工号等）不落盘到 actor 响应。
- 未绕过 `ApplicationService` 与会话/目录既有不变量；本轮无新增写链路。

## 6. 变更文件

- `packages/server/src/identity/identity.controller.ts`：`getActor` 白名单投影、
  数组拷贝、可选字段条件展开。
- `packages/server/src/identity/identity.controller.test.ts`：新建，白名单剥离、
  数组引用隔离、`permissions` 可选三例。
- `packages/server/src/identity/identity.service.test.ts`：追加 actor 七键且无
  `passwordHash / status / email` 用例。
- `apps/api/test/identity.e2e-spec.ts`：追加匿名 401 错误码 + 已登录 200 白名单轮廓
  离线用例（内存替身，不连真实 PG）。
- `scripts/p2-010-actor-me-baseline.test.mjs`：契约/投影/边界/测试静态断言。
- `docs/execution/T-P2-010-actor-me-baseline.md`：本基线文档。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p2-010-actor-me-baseline.test.mjs` | 0 | 7/7 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 用例通过 |
| server identity+portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/identity src/portal` | 0 | 11 文件 / 109 用例通过 |
| api 离线定向 e2e | `pnpm --filter @ai-hub/api exec vitest run test/identity.e2e-spec.ts test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts` | 0 | 3 文件 / 18 用例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 747 模块 / 2050 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 75/75 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 通过（9 Codex 文件检查） |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路。

## 8. 未验证项

- 未对接真实 PostgreSQL；actor 会话/角色/部门装配复用既有 service 测试与离线替身覆盖。
- 未跑 `apps/api` 真实 e2e（`.real.e2e-spec.ts`）与数据装配测试。
- 目标 `/api/v1/auth/me` 登录态响应正文未在会话外读取；字段以既有 `ActorContext`
  证据为准，未观察字段不补。
- `AI-HUB-PORTAL` 前端轮廓消费（`useCurrentActor` 字段渲染）属另一仓库范围，
  本轮只读核对、未改动；如需配套前端调整，由主控另行排期。
