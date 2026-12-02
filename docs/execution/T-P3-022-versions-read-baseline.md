# T-P3-022 技能版本历史时间线后端基线（进行中，等待前端）

- **任务**：T-P3-022（record `reczz28dTVoVbVs7`）
- **状态**：native 资源版本历史只读链路落地并锁定证据；前端时间线渲染、历史版本联动与旧版本下载属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/skills/<slug>/versions?namespace=`
  - 目标条目：`{ version, changelog, createdAt, versionId, securityReports }`
- 本机落点（公开只读，匿名可访问）：
  - `GET /internal/portal/:resourceType/:resourceId/versions`
- 链路：`PortalController.versions` → `PortalService.listVersions` →
  `KyselyPortalRepository.listVersions`；读取前先 `findResourceById` 校验可见性。
- 适用资源：`skill` / `plugin` / `mcp` 三张 native 版本表；`app` 不接入本端点，
  控制器层经 `parseNativeResourceType` 归 400。

## 2. 表结构证据与字段投影

版本表（迁移 0053）：`portal_skill_versions`、`portal_plugin_versions`、
`portal_mcp_versions`，列结构一致：

| 列 | 投影 | 说明 |
| --- | --- | --- |
| `<*_version_id>` | `versionId` | 版本主键 |
| `version` | `version` | 版本号 |
| `changelog` | `changelog` | 变更说明，缺省空串 |
| `created_at` | `createdAt` | Date，响应序列化为 ISO |
| `scan_status` | `scanStatus` | `pending / passed / failed` |
| 与 `current_version_id` 比对 | `isCurrent` | 当前版本标记布尔 |
| `metadata` | 不回传 | 版本元数据不进公开响应体 |
| `created_by_employee_id` | 不投影 | 作者信息未在目标字段内 |

### 响应形状

- 条目数组 `PortalResourceVersionItem[]`；无版本历史返回 `[]`。
- 排序：`created_at desc`（最新在前，当前版本位于时间线顶部）；
  无排序参数证据，不登记 `sort` 查询。
- `securityReports`：无安全报告表/列证据，**不投影**；现有最近邻证据仅为
  `scan_status` 扫描状态，不拼装报告列表。

## 3. 可见性与鉴权边界

- 可见性：`findResourceById` 返回 `null`（不存在、未发布、不可见）抛
  `PORTAL_RESOURCE_NOT_FOUND` → 404 ProblemDetails；版本读取不绕过资源可见性。
- 匿名读：GET 路由 `@OptionalAuth()` + `@CurrentActorOrNull()`，
  以 `actor ?? null` 委托；未挂认证/权限守卫。
- `app`：版本历史走标准 Application 草稿/审核域，本端点不委托；
  请求 `app` 归 400 `PORTAL_NATIVE_RESOURCE_TYPE_REQUIRED`。
- `namespace`：表内无命名空间列证据，**未登记该参数**。

## 4. 边界与禁区

- 不新增发布、回滚、审核、版本切换写链路；读方法不调用
  `createDraft/updateDraft/saveVersion/transition/setFavorite/createComment/
  submit/approve/publish/withdraw/voteHunt` 等写端口。
- 不虚构 changelog 正文：版本行无变更说明时投影空串，不回填模板文案。
- 不实现点选历史版本联动文件树、旧版本下载包行为；台账明确该联动未验证，保留缺口。
- 不回填 `securityReports` 列表、报告详情或命名空间；不新增迁移、写库 SQL、权限码。
- 不触达下载计数、安装、收藏、评论、行为记录等链路。

## 5. 变更文件

- `packages/server/src/portal/portal.types.ts`：`PortalResourceVersionItem`
  投影类型；仓储端口 `listVersions`。
- `packages/server/src/portal/portal.repository.ts`：nativeConfig 三版本表
  关联查询、`current_version_id` 比对、`created_at desc` 排序、条目映射。
- `packages/server/src/portal/portal.service.ts`：`listVersions` 可见性校验
  后透传仓储；不挂写端口。
- `packages/server/src/portal/portal.controller.ts`：公开只读 versions 路由，
  `parseNativeResourceType` 收窄资源类型。
- `packages/server/src/portal/portal.service.test.ts`：可见性 404、当前/历史
  条目投影、空历史、匿名透传共 4 例。
- `packages/server/src/portal/portal.controller.test.ts`：匿名透传、app 400、
  404 共 3 例。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：匿名版本历史、空历史、
  404 信封、app 400 共 4 例离线替身用例。
- `scripts/p3-022-versions-read-baseline.test.mjs`：路由匿名委托、三版本表
  与当前版本标记、投影字段与无证据字段排除、读方法不触达写端口、定向
  测试锚点静态断言 5 例。
- `docs/execution/T-P3-022-versions-read-baseline.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-022-versions-read-baseline.test.mjs` | 0 | 5/5 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 141 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 34 例通过 |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 101/101 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 7. 未验证项与缺口登记

- `securityReports`：无报告表/列；`scanStatus` 仅为扫描状态，报告明细与
  历史报告列表待后续契约，不拼装。
- 历史版本联动：点选旧版本加载其文件树/预览的行为未验证；020 文件端点
  已支持 `version` 标签查询，但版本 → 文件树联动本轮未接通。
- 旧版本下载包：未实现下载端点，artifact 密钥不进公开响应体。
- `namespace`：无列证据，未登记参数。
- app 版本历史：仍由标准 Application 域草稿/审核链路承载，本端点不暴露。
- 未对接真实 PostgreSQL；版本表样本数据、当前版本标记在真实库的归属
  未在离线环境装配验证。
- 目标 `/api/v1/...` 响应正文未在会话外读取；字段以本机既有投影证据为准。
- 前端版本时间线渲染、当前/历史标记展示、历史版本联动入口属
  `AI-HUB-PORTAL` 仓库范围，本轮只读核对、未改动；配套前端调整由主控
  另行排期。
