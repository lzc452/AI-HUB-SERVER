# T-P4-030 发布页游客认证边界后端基线（守卫既有，证据对齐）

- **任务**：T-P4-030（record `reczz28dTVrBF3XY`）
- **状态**：后端发布草稿/续编/读取/版本/提交及审核流转路由均挂在类级 `@Authenticated()`
  守卫下，匿名访问 401、不触达服务层；公开目录只读路由仍 `@OptionalAuth()` 匿名可读。
  本机守卫与权限分支既有且对齐，**无生产源码改动**，本轮只补定向测试、证据脚本与执行记录。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 只读核对，未改动前端。

## 1. 对齐目标与本机裁决

台账目标：游客进入 `/dashboard/publish` 先见拦截块与登录/注册按钮，未登录不加载发布表单；
后端 `GET/POST /internal/portal/dashboard/publish` 及其草稿/版本/提交路由受 Authenticated
守卫保护。备注：目标 `/login` 独立路由为推断，实际登录走全局弹窗，后端不提供独立登录页。

本机审计结论：

- `PortalController` 类级 `@Authenticated()`；仅公开目录只读方法标注 `@OptionalAuth()` 覆盖。
- 发布与审核流转 9 条路由均无 `@OptionalAuth()` 降级，`@CurrentActor()` 取已解析 actor。
- 服务层发布方法以 `ActorContext` 非空入参承接，创建挂 `APPLICATION_CREATE`，审核挂
  `APPLICATION_REVIEW`，续编/版本/提交先走 owner 校验。
- 未执行真实发布/提交/approve/withdraw 等写链路，未连数据库；全部用隔离单测与离线替身。

## 2. 证据对照

### 2.1 已有证据，进入本轮对齐

| 证据 | 结论 | 处理 |
| --- | --- | --- |
| 控制器类级 `@Authenticated()`（`portal.controller.ts`） | 受保护路由默认要凭据 | 复用既有守卫，不新增权限码/环境变量 |
| 发布 9 条路由（创建/续编/草稿读取/版本/提交/approve/request-changes/publish/withdraw） | 无匿名覆盖，无 `@OptionalAuth()` | 静态脚本逐块断言未降级；匿名 e2e 401 组实证 |
| `PermissionGuard`：无凭据抛 `IDENTITY_CREDENTIALS_REQUIRED`（401）；可选认证无凭据放行且不落 actor | 守卫边界与错误码明确 | 复用既有守卫单测，e2e 复核会话未被解析 |
| 公开目录只读路由（home/apps/skills/plugins/mcps/categories/comments GET/versions GET/departments/skill-packages/batch/apps-hunt/docs） | `@OptionalAuth()` 匿名可读 | 静态脚本逐块断言保留匿名放行，公开目录不受登录态影响 |
| 既有 `portal-auth.e2e-spec.ts` | 登录会话创建草稿 201，actor 原样委托服务替身 | 本轮不重复；控制器单测补草稿读取/创建/提交透传锚点 |

### 2.2 无本机证据，不补的部分

| 目标侧 | 结论 | 处理 |
| --- | --- | --- |
| 拦截块两句文案与登录/注册按钮触发点 | 属前端 `guards.tsx`/`PublishPage`/`LoginDialog` 范围 | 记 PORTAL 待办，后端不补文案/按钮 |
| 登录后回跳原目标的会话回跳参数 | 前端弹窗与回跳链路 | 后端不登记回跳查询契约 |
| 真实发布/审核/下架写链路 | 离线环境不连库、不写库 | 服务替身仅承接委托断言，不触发 repository/application 写方法 |

### 2.3 前端只读核对（PORTAL，未改）

- `src/router/guards.tsx`：`AuthGuard` 在 `!actor` 时渲染 `LoginDialog`，不挂载受保护子路由。
- `src/router/index.tsx`：`dashboardRoutes`（含 `publish`）挂在 `AuthGuard` 子树下。
- `src/pages/dashboard/PublishPage.tsx`：登录后页面，假定 actor 已就绪；拦截块由守卫层承担。
- 未发现前端把发布表单对游客提前加载。

## 3. 可见性与鉴权边界

- 匿名访问发布/草稿/版本/提交/审核流转路由：守卫在服务调用前抛 401 `IDENTITY_CREDENTIALS_REQUIRED`，
  不解析入库 actor，不触达 PortalService。
- 带有效会话：守卫解析 actor 写入 `request.actor`，控制器原样透传给服务层；权限分支与既有守卫一致。
- 公开目录：匿名 `null` actor 委托；带会话返回个性化字段，缓存头按匿名/登录分流。
- 本轮不新增发布/回滚/审核/下架写链路，不新增迁移、权限码或 secret。

## 4. 边界与禁区

- 不执行真实 `createDraft/updateDraft/saveVersion/submit/approve/requestChanges/publish/withdraw`
  持久化；离线替身只记录 actor 与入参。
- 不把可选认证路由改成匿名，也不把公开目录路由强制登录。
- 不实现独立 `/login` 路由；登录交互沿用全局弹窗。
- 前端拦截文案、按钮、回跳参数不在本轮后端提交内。

## 5. 变更文件

本切片**无生产源码改动**，仅补定向测试、证据脚本与执行文档：

- `apps/api/test/portal-anonymous.e2e-spec.ts`：
  - 新增匿名 401 组：草稿读取 GET、续编 PUT、版本 POST、提交 POST 均 401，会话解析次数不变、
    草稿替身未被调用。
  - 新增登录委托：有效会话进入受保护草稿读取 200，actor 原样进入服务替身。
  - 替身桩补 `draft` 方法与 `draftActors` 捕获数组，`createApp` 增加对应入参。
- `packages/server/src/portal/portal.controller.test.ts`：新增发布路由委托 describe 3 例——
  草稿读取、创建草稿、提交审核把登录 actor 与路径/入参透传服务层。
- `scripts/p3-030-publish-gate-evidence.test.mjs`：6 例 node:test 静态断言——
  类级 Authenticated 与公开类不存在；发布 9 路由未被 OptionalAuth 降级且取 actor；
  公开只读路由保留匿名放行；守卫 401/可选认证边界；服务层非空 actor 与创建/审核权限闸门；
  测试锚点存在。
- `docs/execution/T-P4-030-publish-gate-evidence.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-030-publish-gate-evidence.test.mjs` | 0 | 6/6 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 103 例通过 |
| api 离线 portal 套件 | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/portal-auth.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 5 文件 / 52 例通过（anonymous 38、auth 4） |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 14 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 145/145 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 7. 未验证项与缺口登记

- 前端拦截块文案、登录/注册按钮文案与目标基线 M14 页面结构的逐字对齐，属 PORTAL 切片，
  本轮只读核对，未比对文案。
- 登录后回跳原发布页/发布类型选择的回跳参数与会话保持，未在离线环境端到端验证。
- 发布表单字段级权限（创建/审核/下架）的真实数据装配未对接真实库；服务层 owner 校验与
  权限闸门由既有单测覆盖，未在真实 PG 上回放。
- 目标站点游客拦截观察来自基线快照；当前环境前端 `about:blank` 壳场景未重跑。
- PORTAL 待办（另一仓库，本轮未改）：`AuthGuard` 拦截块与登录/注册按钮文案对齐；未登录不
  加载发布表单；登录回跳保留原目标；发布类型选择入口在登录后可达。
