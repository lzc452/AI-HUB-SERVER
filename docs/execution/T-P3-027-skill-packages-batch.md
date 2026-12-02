# T-P3-027 专家包列表/详情/批量成员对齐后端基线（进行中，等待前端）

- **任务**：T-P3-027（record `reczz28dTVrBDhAJ`）
- **状态**：专家包列表补关键词/排序/分页与 total 信封；详情 published 成员约束复核保留；
  新增公开批量只读 `{count, items, missing}` 契约草案。无列证据字段不补。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/skillsets?page=1&pageSize=200`（列表，`skillSets + total`）
  - `GET /api/v1/skillsets/{slug}`（详情，成员列表）
  - `POST /api/v1/skills/batch`（批量取成员技能，`{count, items[], missing}`）
- 本机落点（公开只读，匿名可访问）：
  - `GET /internal/portal/skill-packages`（列表，分页信封）
  - `GET /internal/portal/skill-packages/:packageSlug`（详情）
  - `POST /internal/portal/skills/batch`（批量只读，固定 200）
- 链路：`PortalController.skillPackages/skillPackage/batchSkills` →
  `PortalService.skillPackages/skillPackage/batchSkills` →
  `KyselyPortalRepository.listSkillPackages/getSkillPackage/findResourceById`。

## 2. 字段证据对照

### 2.1 已有列证据，进入公开投影

| 目标侧语义 | 后端投影 | 说明 |
| --- | --- | --- |
| 包标识 | `packageId` / `packageSlug` | `portal_skill_packages.skill_package_id` / `package_slug` |
| 名称/摘要 | `name` / `summary` | 包表 `name` / `summary` |
| 作者 | `ownerEmployeeId` / `ownerName` | 关联 `employees.display_name` |
| 成员数 | `skillCount` | 列表为 items 计数子查询；详情为返回成员数组长度 |
| 成员标识 | `skillId` / `skillSlug` | 成员表 `skill_id` 关联 `portal_skills` |
| 成员作者 | `ownerEmployeeId` / `ownerName` | 成员详情 href 由前端按成员自身作者 + slug 自映射 |
| 成员排序 | `sort_order` | items 表 `sort_order`，详情 `order by i.sort_order` |

### 2.2 无列/无装配证据，不补字段

| 目标字段 | 证据结论 | 处理 |
| --- | --- | --- |
| 角色 role / 安全 security / 来源 source / 行业 industry / 徽章 badge | 包表与 items 表均无列 | 不投影、不造 SQL 聚合 |
| 收藏数 / 下载量 / 评分 score / 星级 stars | 包表无对应列；`favorite_count` 仅 native 资源表有 | 不投影、不拿收藏数冒充评分或下载量 |
| 分类 category | 包表无 `category_id` | 列表不按分类过滤；分类 Tab 属未验证范围，不补 |
| 步骤编排 | 无步骤表/编排列 | 不实现；其余 52 个包的详情结构台账标注未展开，不补 |
| 批量目标请求键 | REA 证据 `request_body: false`，未留存请求体 | 本机草案以 `ids`（技能 resourceId 列表）为键；待目标契约复核后可切换 slug/handle 组合 |

### 2.3 列表查询与排序分页

- 查询参数：`q`（`query` 为旧别名，`q` 优先）匹配 `name`/`summary` ilike；
  `page` / `pageSize`（pageSize 上限 100）；非法分页参数回落默认值，不抛错。
- 排序白名单：`latest` / `updated_at`（默认 `updated_at desc`）、`name`（`name asc`）；
  `score/stars/downloads/installs/category/order` 不登记到包列表 DTO。
- 列表响应信封：`{items, total, page, pageSize}`；包表 `status='published'` 约束保留。

### 2.4 批量只读契约

- 请求草案：`{ ids: string[] }`，字符串数组、上限 100；空数组允许（空态）。
- 响应信封：`{count, items[], missing[]}`；`count` 恒等于 `items.length`；
  未命中、未发布或不可见的键进 `missing`，原样返回请求键。
- 解析复用既有 `findResourceById(actor, "skill", id)` 读端口；匿名以 `null` actor 委托，
  可见性口径与详情一致。
- **只读语义**：不 insert/update/delete、不记 outbox、不落请求体、不写库；
  不扩展收藏/投票/评分等写动作。

## 3. 可见性与鉴权边界

- 列表/详情/批量均 `@OptionalAuth()` + `@CurrentActorOrNull()`，以 `actor ?? null`
  委托；未挂强制登录或权限守卫。
- 包不存在或未发布：仓储返回 `null` → 服务层抛 `PORTAL_SKILL_PACKAGE_NOT_FOUND`
  → 控制器包装 404 ProblemDetails（`code.includes("NOT_FOUND")`）。
- 成员可见性：详情 SQL `left join portal_skills s ... and s.status = 'published'`，
  未发布成员不进成员数组；迁移触发器 `portal_skill_package_items_published_guard`
  在写入侧兜底（本轮不触达写链路）。
- 批量不可见/未发布技能解析为 `null` → 进 `missing`，不抛 404。
- 本切片不触达下载、安装、收藏、评论、行为记录、发布/审核与编排写链路。

## 4. 边界与禁区

- 不新增角色/安全/来源/行业/徽章/收藏/下载/评分/分类列；不构造 app 专属
  版本/兼容/截图/安全状态装配到专家包。
- 批量端点不持久化请求体、不创建草稿、不记 outbox；不把批量读降级为写操作
  （固定 `@HttpCode(200)`，不走 POST 默认 201）。
- 不新增迁移、权限码；不接真实数据装配；分类 Tab、步骤编排、其余包详情结构保留缺口。
- 前端卡片/详情/批量调用属 `AI-HUB-PORTAL` 仓库范围，本轮只读核对、未改动。

## 5. 变更文件

生产源码（5 个）：

- `packages/server/src/portal/portal.types.ts`：包列表输入/摘要/成员/详情/分页结果、
  批量输入与 `{count, items, missing}` 结果类型；仓储接口补包列表/详情方法声明。
- `packages/server/src/portal/portal.dto.ts`：`PortalSkillPackageQueryDto`
  （q/query/sortBy/page/pageSize）、`PortalSkillBatchRequestDto`（ids 字符串数组，上限 100）、
  `toPortalSkillPackageInput` 归一化函数。
- `packages/server/src/portal/portal.repository.ts`：`listSkillPackages` 补关键词匹配、
  排序白名单、分页 limit/offset 与 total 计数；`getSkillPackage` 补 `skillCount`（成员数），
  published 包与 published 成员约束保留。
- `packages/server/src/portal/portal.service.ts`：首页包切片适配分页结果 `.items`；
  `skillPackages(input)` 透传；新增 `batchSkills(actor, input)` 只读解析 + missing 归集；
  请求键去空、去重保序。
- `packages/server/src/portal/portal.controller.ts`：列表挂查询 DTO；新增
  `POST skills/batch` 只读路由（`@HttpCode(200)` + 匿名放行）。

测试与证据（5 个）：

- `packages/server/src/portal/portal.controller.test.ts`：包列表归一化透传、
  详情 404 包装、批量匿名 null actor 透传与信封原样返回共 3 例。
- `packages/server/src/portal/portal.service.test.ts`：列表输入透传、详情命中/不存在 404、
  批量命中 + missing 归集 + 去重去空、批量空请求空信封共 4 例。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：包列表匿名分页空态、详情 404 信封、
  批量匿名 200 信封且不触发会话解析共 3 例；既有 `skillPackages` 桩适配分页信封。
- `apps/api/test/portal-list-validation.e2e-spec.ts`（swc 配置运行）：包列表
  score/downloads/stars 非法排序 400、name 合法放行、批量 ids 非数组/非字符串 400、
  合法 ids 200 共 4 例。
- `scripts/p3-027-skill-packages-batch.test.mjs`：路由匿名与只读 200、DTO 排序/批量白名单、
  表无缺口列、仓储 published 约束与分页/关键词、批量复用读端口且无写库动作、
  信封类型、测试锚点共 8 例静态断言。
- `docs/execution/T-P3-027-skill-packages-batch.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-027-skill-packages-batch.test.mjs` | 0 | 8/8 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 157 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 42 例通过（anonymous 32 例） |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 14 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 128/128 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配；无超 200 字符行 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 7. 未验证项与缺口登记

- 批量请求键：目标站请求体未在 REA 证据中留存（`request_body: false`），本机草案 `ids`
  为技能 resourceId 列表；若目标契约使用 slug/handle 组合，需在拿到真实请求样例后调整。
- 包详情角色/安全/来源/行业/徽章字段：无后端列与装配；卡片对应控件待后续契约或
  metadata 约定。
- 分类 Tab、步骤编排、其余 52 个包的详情结构：台账标注未展开，本轮不补。
- 收藏/下载/评分：包表无列；不拿 `favorite_count` 冒充评分或下载量。
- 列表 total 为 published 包计数；遗留 packages 端点归属（total=2 样本）未在真实库复核。
- 未对接真实 PostgreSQL；包与成员在真实库的装配情况未在离线环境验证。
- 目标 `/api/v1/skillsets/...`、`/skills/batch` 响应正文未在会话外读取；字段以本机
  既有投影证据为准。
- 前端 `listSkillPackages` 现有映射为数组，后端已改为分页信封 `{items,total,page,pageSize}`；
  前端适配器、详情成员 href 自映射、批量 missing 渲染属 `AI-HUB-PORTAL` 仓库范围，
  配套前端调整由主控另行排期。
