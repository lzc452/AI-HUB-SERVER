# T-P3-018 Portal 列表查询参数对齐后端切片（进行中，等待前端）

- **任务**：T-P3-018（record `reczz28dTVlnAcuq`）
- **状态**：后端证据对齐完成，保持进行中；前端渲染/URL 状态属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM` 后端；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 实现端点

```
GET /internal/portal/skills
GET /internal/portal/apps
GET /internal/portal/plugins
GET /internal/portal/mcps
```

- 链路未变：`PortalController.<type>s` → `PortalService.list` →
  `KyselyPortalRepository.listResources`。匿名可选认证、权限口径与既有列表一致。
- 本切片只对齐查询参数与排序/分类/分页的后端证据，不新增写链路、不新增迁移。

## 2. 查询参数契约（本机后端）

| 参数 | 来源 | 后端处置 |
| --- | --- | --- |
| `q` | 目标关键词 | 关键词搜索，匹配名称/摘要（既有 ilike 条件） |
| `query` | 旧调用方别名 | 等价于 `q`；同时携带时 `q` 优先，兼容既有前端 |
| `category` | 目标分类 | 按既有 `categoryId` 目录过滤；仅 app 有目录元数据列证据 |
| `sortBy` | 目标排序 | 见下表枚举与排序归一 |
| `page` | 分页 | 非法/非正整数回落默认 `1`，不抛错 |
| `pageSize` | 分页 | 非法回落默认 `20`，上限 `100`；目标 24 条/页由前端显式传参 |

### sortBy 枚举与读模型归一

| 入参 | 排序落点（本机读模型可支撑列） | 证据 |
| --- | --- | --- |
| `score` | `favorite_count desc, updated_at desc` | 既有收藏计数列 |
| `stars` | 同上 | 无独立评分列；收藏数是列表唯一近似计数，缺口见第 8 节 |
| `downloads` | 同上（收藏分兜底） | 列表读模型无下载计数列；下载量仅存在于 analytics 日聚合，未 join |
| `installs` | 同上（收藏分兜底） | 无安装计数列/读模型 |
| `updated_at` | `updated_at desc` | 既有更新时间列 |
| `latest` | `updated_at desc` | 旧契约别名，兼容保留 |
| `name` | `name asc` | 既有名称列 |

- 白名单外取值（目标观察到的 `trending`、`newest` 等）经 `ValidationPipe` 返回 400。
- 分页非法值按项目约定静默回落默认值，不白屏、不抛 `ZodError`。

## 3. 分类过滤证据口径

- 仅 app 链路在 `application_catalog_metadata` 上按 `category_id = ${categoryFilter}`
  做 `EXISTS` 过滤（列表与计数 SQL 同一条件）。
- `portal_skills / portal_plugins / portal_mcps` 三张 native 表没有 `category_id`
  列，metadata 为自由 jsonb，无既定分类键证据；native 链路本切片不生成分类条件。
- 分类目录沿用既有 `categoryId`（`catalog_categories`）；目标草案 13 个 kebab key
  （`pay-skill`、`office-efficiency`、`content-creation`、`dev-programming`、
  `data-analysis`、`design-media`、`ai-agent`、`knowledge-management`、
  `business-ops`、`education`、`professional`、`it-ops-security`、`life-service`）
  **未回填**到后端源码、迁移或种子。

## 4. 边界与禁区

- `source` 筛选：portal 列表表无来源列证据，**未实现**，DTO 未登记该参数。
- API Key 筛选：台账标注请求未实测，**未新增**对应参数与条件。
- 未扩展未观察到的深组合（来源 × 分类 × 多排序）、未做深翻页或游标分页改造。
- 未新增权限码、未新增迁移/种子、未新增写库 SQL；列表链路保持只读。
- 未回填目标 13 个分类 key；未改动既有匿名/鉴权列表权限规则。

## 5. 缓存与错误信封

- 缓存：复用既有 `PortalCacheControlInterceptor`，本切片未调整缓存策略。
- 错误：非法 `sortBy` 由全局 `ValidationPipe` 抛 400；列表非 published 且匿名/无权限
  仍抛 `PORTAL_RESOURCE_LIST_FORBIDDEN`；全局 `ProblemDetailsFilter` 输出
  `application/problem+json`。

## 6. 变更文件

- `packages/server/src/portal/portal.dto.ts`：登记 `q/query/category` 参数与扩展后的
  `sortBy` 枚举；`toPortalListInput` 归一关键词别名、分类去空白、分页回落。
- `packages/server/src/portal/portal.types.ts`：`PortalListInput` 增加 `category`；
  新增 `PortalListSortBy` 联合类型。
- `packages/server/src/portal/portal.repository.ts`：app 列表/计数接入分类 `EXISTS`
  条件；排序映射扩展到目标五值并保留旧别名。
- `packages/server/src/portal/portal.list-query.test.ts`：DTO 归一与服务层透传/拒绝
  定向无 DB 用例。
- `apps/api/test/portal-list-query.e2e-spec.ts`：离线内存替身，关键词/分类/分页/合法
  排序/旧别名/分页回落 200 路径用例。
- `apps/api/test/portal-list-validation.e2e-spec.ts`：swc 配置下的枚举 400 边界实证
  （esbuild 剥离 decoratorMetadata，默认配置下管道会跳过校验，故单独入专用配置）。
- `apps/api/vitest.input-validation.config.ts`：专用配置 include 追加上述规格文件。
- `scripts/p3-018-list-query-baseline.test.mjs`：参数/枚举/分类 SQL/native 无列证据/
  排序落点/不回填分类键/测试覆盖静态断言。

## 7. 验证结果

pnpm 走 corepack 缓存 `C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-018-list-query-baseline.test.mjs` | 0 | 10/10 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 用例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 115 用例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-list-query.e2e-spec.ts test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts` | 0 | 4 文件 / 22 用例通过 |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 用例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 85/85 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路。

## 8. 未验证项与缺口登记

- `downloads/installs` 排序无计数列证据，当前落到收藏分排序，未新造 SQL 聚合；
  待列表读模型补充下载/安装计数后再切真实排序。
- `stars` 无独立评分列，当前以收藏数近似；`application_ratings` 评分未接入列表排序。
- `source` 筛选无列表列证据，未实现；待目标来源字段落库后补。
- API Key 筛选请求未实测，未实现。
- native 资源（skill/plugin/mcp）分类无列证据，`category` 条件当前只对 app 生效。
- 列表/卡片视图切换、滚动加载 page=2 的前端交互、`order=desc` 方向参数属目标观察项，
  本机后端未实现；offset 分页既有，方向参数未登记。
- 前端 URL 状态、页签/筛选控件渲染属 `AI-HUB-PORTAL` 仓库，未在本切片验证或修改。
