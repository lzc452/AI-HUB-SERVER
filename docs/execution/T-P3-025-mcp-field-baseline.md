# T-P3-025 MCP 列表/详情字段对齐后端基线（进行中，等待前端）

- **任务**：T-P3-025（record `reczz28dTVoVbtAB`）
- **状态**：native mcps 公开读链路既有，本轮按字段证据核对白名单、补 MCP 定向测试；
  无证据字段不补，工具形状守卫归前端。前端卡片/详情控件属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/mcp/servers?page=1&pageSize=24&sortBy=updated_at&order=desc`
  - `GET /api/v1/mcp/categories`
  - `GET /api/v1/mcp/servers/{slug}`
  - `GET .../readme`
  - 列表字段：publisher/publisherType/repoUrl/stats/tags/status；
    详情字段：connectionType/healthStatus/tools[]/configTemplate/authentication。
- 本机落点（公开只读，匿名可访问）：
  - `GET /internal/portal/mcps`（列表）
  - `GET /internal/portal/mcps/:slug`（详情，**不带 owner 段**）
  - 分类复用全局 `GET /internal/portal/categories`，不设 MCP 独立分类端点。
- 链路：`PortalController.mcps/mcp` → `PortalService.list/detail` →
  `KyselyPortalRepository.listResources/findResource`；MCP 与 skill/plugin 共用
  native 读模型。

## 2. 字段证据对照

### 2.1 已有列证据，进入公开投影

| 目标侧语义 | 后端投影 | 说明 |
| --- | --- | --- |
| 名称 | `name` | `portal_mcps.name` |
| 摘要 | `summary` | `portal_mcps.summary` |
| 作者 | `ownerEmployeeId` / `ownerName` | 关联 `employees.display_name` |
| 标识 | `resourceId` / `slug` / `resourceType` | `mcp_id` / `mcp_slug` |
| 状态 | `status` | `draft/in_review/approved/published/withdrawn/archived` |
| 收藏 | `favoriteCount` / `isFavorited` | 收藏表计数；不是评分、不是下载量 |
| 时间 | `createdAt` / `updatedAt` | Date，序列化为 ISO |
| 行内元数据 | `metadata`（redact 后透传） | jsonb 原样回传；存储键/凭据递归剔除 |

### 2.2 无列/无装配证据，不补字段

| 目标字段 | 证据结论 | 处理 |
| --- | --- | --- |
| publisher / publisherType / repoUrl | 无列、无装配逻辑 | 不投影；行内 metadata 自由键例外 |
| stats（连接/调用计数等） | 无计数列 | 不投影、不造 SQL 聚合 |
| connectionType / healthStatus | 无列；属行内 metadata 自由键 | 行内有则透传，后端不构造、不校验枚举 |
| tools[] | 无工具表/列；后端不解析数组元素 | 工具形状（name/description 字符串）守卫归前端 |
| configTemplate / authentication | 无列；行内 metadata 自由键 | 后端不构造；认证缺省文案归前端回退 |
| tags | 无 tags 列 | 仅行内 `metadata.tags` 自由键可随行透传 |
| 头像 iconUrl | 头像资产 join 仅 app 链路构造 | MCP 不构造 |
| 分类 chips | native 三表无 `category_id` 列 | 列表不按分类过滤；目录走全局端点 |
| readme / readme 302 跟随 | 无 readme 子端点，无抓取轮廓 | 不实现；行内 `metadata.readme` 可随行透传 |
| `order=desc/asc` 方向参数 | DTO 无 order 参数 | 不登记；排序方向由既有排序键决定 |

### 2.3 路由差异与排序分页

- 详情路由：本机 `/mcps/:slug` 不带 owner 段，控制器传 `owner = null`；
  与 skill/plugin 的 `/:owner/:slug` 形态不同。
- 列表排序白名单：`score/updated_at/stars/downloads/installs/latest/name`；
  `score/stars/downloads/installs` 归一到
  `favorite_count desc, updated_at desc`，不新造聚合。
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

- 不把行内 metadata 整包当作已校验契约：tools/configTemplate/authentication 等
  自由键透传，后端不枚举校验、不补默认值。
- 不新增 publisher/publisherType/repoUrl/stats/分类列/工具表；不构造 app 专属
  metadata 装配（版本/兼容/截图/安全状态/概述）到 MCP。
- 不新增 `/mcp/categories`、`/mcps/:slug/readme` 端点；不实现 readme 跟随、
  客户端选择、安装命令复制等未展开交互。
- 不新增迁移、计数列、权限码；不接真实数据装配。

## 5. 变更文件

本切片**无生产源码改动**（控制器/服务/仓储/类型/契约/库表既有读模型），
仅补定向测试、证据脚本与执行文档：

- `packages/server/src/portal/portal.controller.test.ts`：MCP 列表匿名透传、
  MCP 详情无 owner 段 404 包装共 2 例（详情 null owner 透传为既有先例）。
- `packages/server/src/portal/portal.service.test.ts`：MCP 列表类型透传+空列表、
  MCP 详情 null owner 透传共 2 例。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：MCP 列表匿名 200 空态、
  MCP 详情无 owner 段 404 信封共 2 例；会话累计断言改为相对位置匹配。
- `scripts/p3-025-mcp-field-baseline.test.mjs`：路由匿名委托与无 owner 差异、
  DTO 无 order/scope/verified/连接参数、表无缺口列、条目投影白名单、native 不
  构造 MCP 专属字段且不做工具守卫、测试锚点共 6 例静态断言。
- `docs/execution/T-P3-025-mcp-field-baseline.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-025-mcp-field-baseline.test.mjs` | 0 | 6/6 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 150 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 39 例通过（anonymous 29 例） |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 120/120 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 7. 未验证项与缺口登记

- publisher/publisherType/repoUrl/stats：无后端列与聚合；卡片对应字段待后续
  契约或写链路 metadata 约定。
- tools[]：后端不解析、不守卫元素形状；前端 `isMcpToolInfo` 过滤 name/
  description 均为字符串，非法元素被前端剔除。
- configTemplate/authentication：行内 metadata 自由键；认证缺省文案为前端
  回退，后端不提供默认值。
- connectionType/healthStatus：枚举取值以后续契约为准；当前不校验。
- MCP 分类 chips：native 无分类列，前端分类控件不在 MCP 链路渲染；目录数据
  来自全局 `/categories`。
- readme 正文与 302 跟随：无后端端点与抓取逻辑，保留缺口。
- 安装命令复制、客户端选择、移动轮廓 27 个 MCP 的详情结构：台账标注未展开，
  本轮不补。
- 未对接真实 PostgreSQL；MCP 样本 metadata 在真实库的装配情况未在离线环境
  验证。
- 目标 `/api/v1/mcp/...` 响应正文未在会话外读取；字段以本机既有投影证据为准。
- 前端 MCP 卡片/详情渲染、分类 chips、客户端选择属 `AI-HUB-PORTAL` 仓库范围，
  本轮只读核对、未改动；配套前端调整由主控另行排期。
