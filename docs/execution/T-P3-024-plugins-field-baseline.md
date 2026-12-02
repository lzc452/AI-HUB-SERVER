# T-P3-024 DSH 插件列表/详情字段对齐后端基线（进行中，等待前端）

- **任务**：T-P3-024（record `reczz28dTVoVezJv`）
- **状态**：native plugins 公开读链路既有，本轮按字段证据核对白名单、补插件定向测试；
  无证据字段不补，收藏计数不冒充评分或下载量。前端卡片/详情控件属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/plugins?page=1&page_size=24&sort=stars&scope=verified`
  - `GET /api/v1/plugins/categories`
  - `GET /api/v1/plugins/{owner}/{slug}`
  - `GET .../readme`
  - 卡片字段：头像、分类、manifest、stars、topics；详情：repositoryUrl、
    syncStatus、readme、installCommand、兼容、安全、版本、作者。
- 本机落点（公开只读，匿名可访问）：
  - `GET /internal/portal/plugins`（列表）
  - `GET /internal/portal/plugins/:ownerEmployeeId/:slug`（详情）
  - 分类复用全局 `GET /internal/portal/categories`，不设插件独立分类端点。
- 链路：`PortalController.plugins/plugin` → `PortalService.list/detail` →
  `KyselyPortalRepository.listResources/findResource`；插件与 skill/mcp 共用
  native 读模型。

## 2. 字段证据对照

### 2.1 已有列证据，进入公开投影

| 目标侧语义 | 后端投影 | 说明 |
| --- | --- | --- |
| 名称 | `name` | `portal_plugins.name` |
| 摘要 | `summary` | `portal_plugins.summary` |
| 作者 | `ownerEmployeeId` / `ownerName` | 关联 `employees.display_name` |
| 标识 | `resourceId` / `slug` / `resourceType` | `plugin_id` / `plugin_slug` |
| 状态 | `status` | `draft/in_review/approved/published/withdrawn/archived` |
| 收藏 | `favoriteCount` / `isFavorited` | 收藏表计数；**是收藏数，不是评分、不是下载量** |
| 时间 | `createdAt` / `updatedAt` | Date，序列化为 ISO |
| 行内元数据 | `metadata`（redact 后透传） | jsonb 原样回传；存储键/凭据递归剔除 |

### 2.2 无列/无装配证据，不补字段

| 目标字段 | 证据结论 | 处理 |
| --- | --- | --- |
| stars / 评分 / ratingAverage | 插件无评分表与分数列；`application_ratings` 仅 app 域 | 不投影；`favoriteCount` 不充当评分 |
| downloads / installs | 无下载、安装计数列 | 不投影、不造 SQL 聚合 |
| verified / `scope=verified` | 无 verified 标记列与查询参数；`TrustLabel` 属 app catalog 域 | 不登记 scope 参数与标记 |
| 头像 iconUrl | 头像资产 join 仅 app 链路构造；插件无资产关联 | 不构造 |
| 分类 category | native 三表无 `category_id` 列 | 列表不按分类过滤；分类目录走全局端点 |
| topics | 无 topics 列 | 不投影；仅行内 `metadata.tags` 自由键可随行透传 |
| manifest | 无 manifest 列与装配 | 不投影 |
| repositoryUrl / syncStatus | 无独立列；属行内 metadata 自由键 | 行内有则透传，后端不构造、不把 syncStatus 当已同步 |
| readme / readme 302 跟随 | 无 readme 子端点，无 HTTP 跟随轮廓 | 不实现；行内 `metadata.readme` 可随行透传 |
| installCommand | 无独立列；行内 metadata 自由键 | 同上 |
| compatibility / version / screenshots / securityStatus / overview | 该组聚合只在 app 专属 `buildApplicationMetadata` 内完成 | native 详情不调用该装配 |

### 2.3 排序与分页

- 列表排序白名单：`score/updated_at/stars/downloads/installs/latest/name`；
  `score/stars/downloads/installs` 在读模型内归一到
  `favorite_count desc, updated_at desc`，不新造评分/下载/安装聚合。
- 分页 `page/pageSize`；`q/query` 关键词匹配 name/summary；
  `ownerEmployeeId` 筛选作者。非法分页参数回落默认值，不抛错。

## 3. 可见性与鉴权边界

- 列表/详情均 `@OptionalAuth()` + `@CurrentActorOrNull()`，以 `actor ?? null`
  委托；未挂认证/权限守卫。
- 详情不可见（不存在、未发布、owner/审核员例外之外）由仓储返回 `null`，
  服务层抛 `PORTAL_RESOURCE_NOT_FOUND` → 404 ProblemDetails。
- 列表非 published 状态且匿名/非本人/无审核权限 →
  `PORTAL_RESOURCE_LIST_FORBIDDEN`（403），不落到仓储。
- 本切片不触达下载、安装、收藏写操作、评论、行为记录与发布/审核链路。

## 4. 边界与禁区

- 不把 `favoriteCount` 渲染为 stars 评分或下载量；不回填 ratingAverage、
  downloads、installs、verified、topics、manifest、头像。
- 不为插件新增 app 专属 metadata 装配（版本/兼容/截图/安全状态/概述）。
- 不新增 `/plugins/categories`、`/plugins/:owner/:slug/readme` 端点；
  不实现 readme 302 跟随、上游同步状态回写。
- 不新增迁移、评分表、计数列、权限码；不接真实数据装配。
- 分类交互、安装/下载按钮、上游同步字段台账标注未测，本轮保留缺口。

## 5. 变更文件

本切片**无生产源码改动**（控制器/服务/仓储/类型/契约/库表既有读模型），
仅补定向测试、证据脚本与执行文档：

- `packages/server/src/portal/portal.controller.test.ts`：插件列表匿名透传、
  插件详情匿名透传、详情 404 包装共 3 例。
- `packages/server/src/portal/portal.service.test.ts`：插件列表类型透传与空列表、
  插件详情 owner/slug 透传共 2 例。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：插件列表匿名 200 空态、
  插件详情 404 信封共 2 例；会话累计断言改为相对位置匹配。
- `scripts/p3-024-plugins-field-baseline.test.mjs`：路由匿名委托、DTO 无
  scope/verified/评分/下载参数、表无缺口列、条目投影白名单、native 不装配
  app 专属字段、排序归一收藏分、测试锚点共 7 例静态断言。
- `docs/execution/T-P3-024-plugins-field-baseline.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-024-plugins-field-baseline.test.mjs` | 0 | 7/7 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 146 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 37 例通过（anonymous 27 例） |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 114/114 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 7. 未验证项与缺口登记

- 评分/下载/安装计数：无插件域表与列；目标侧 stars/downloads 排序值后端放行
  但归一到收藏分，真实计数口径待后续契约。
- verified 范围筛选：无标记列；app catalog 的 `TrustLabel` 不复用到插件。
- 插件头像、topics、manifest：无资产关联与列证据；前端回退空态/占位。
- 详情 repositoryUrl/syncStatus/readme/installCommand/compatibility/version/
  screenshots/securityStatus：native 不构造，需后续写链路 metadata 约定或
  独立读模型后再对齐。
- readme 正文 302 跟随：无后端端点与抓取逻辑，保留缺口。
- 插件分类筛选：native 无分类列，前端分类控件不在插件链路渲染；目录数据来自
  全局 `/categories`。
- 未对接真实 PostgreSQL；插件样本 metadata 在真实库的装配情况未在离线环境验证。
- 目标 `/api/v1/...` 响应正文未在会话外读取；字段以本机既有投影证据为准。
- 前端插件卡片/详情渲染、分类交互、安装/下载按钮属 `AI-HUB-PORTAL` 仓库范围，
  本轮只读核对、未改动；配套前端调整由主控另行排期。
