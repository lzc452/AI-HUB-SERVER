# T-P3-019 Portal 详情读链路后端证据对齐（进行中，等待前端）

- **任务**：T-P3-019（record `reczz28dTVlnDXRc`）
- **状态**：后端证据锁定完成，保持进行中；前端渲染/推荐区/URL 状态属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM` 后端测试/静态基线/文档；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/skills/<slug>/recommendations?pageSize=3&namespace=`
  - `GET /api/v1/skills/<slug>/token-usage?namespace=`
  - `GET /api/v1/skills/<slug>/starred?namespace=`
- 本机落点（既有读链路，本切片只做证据对齐与回归锁定，不新增端点）：
  - `GET /internal/portal/apps/:ownerEmployeeId/:slug`
  - `GET /internal/portal/skills/:ownerEmployeeId/:slug`
  - `GET /internal/portal/plugins/:ownerEmployeeId/:slug`
  - `GET /internal/portal/mcps/:slug`
- 链路：`PortalController.<type>` → `PortalService.detail` →
  `KyselyPortalRepository.findResource`；评论先经 `findResourceById`
  可见性校验再 `listComments`。
- 前端只读核对：`AI-HUB-PORTAL` `getSkill` 请求
  `/internal/portal/skills/:owner/:slug`，`allowAnonymousRetry: true`；本轮未改前端。

## 2. 详情字段投影证据（本机读模型）

### 头部字段

| 目标字段 | 本机证据 | 落点 |
| --- | --- | --- |
| 图标 | `metadata.iconUrl` | app 链路经已通过扫描的图标资产拼 `/internal/.../assets/:id/content` |
| 标题 | `name` | 资源主列 |
| 坐标/归属 | `ownerEmployeeId`、`ownerName`、`metadata.departmentName` | 列表/详情投影 |
| 安全标识 | `metadata.securityStatus` | `passed / pending / failed / unknown`，版本与附件扫描汇总 |
| 标签 | `metadata.tags`（回退 `customTagNames`） | 目录标签名解析 |
| 版本号 | `metadata.version`、`currentVersionId` | 版本列；native 资源不返回 `currentVersionId` |
| 更新时间 | `updatedAt` | 数据库时间列，序列化为 ISO 字符串 |
| 评分 | 无独立评分列 | 见第 8 节缺口，不新造评分字段 |

### 概述与安装入口

- 概述：`metadata.overview`，回退 `readme` / `summaryHtml` / `summary`。
- 兼容与投递：`metadata.compatibility`、`metadata.deliveryTypes`。
- 文件入口：`metadata.files`（附件资产 `id/name/path/type/size/language/downloadUrl`）。
- 截图：`metadata.screenshots`。
- 发布时间：`metadata.publishedAt`，版本发布审计事件取最新一条，ISO 字符串。

### 侧栏指标

| 指标 | 本机证据 | 口径限制 |
| --- | --- | --- |
| 收藏 | `favoriteCount: number`、`isFavorited: boolean` | 收藏语义，**不是点赞数、不是下载量** |
| 更新时间 | `updatedAt` | ISO |
| 版本 | `metadata.version` | 见上 |
| tokens 预估 | 无 | 目标 `available/found/estimated/model/requestId/queryType/usage/referenceNote` 无后端来源，缺口登记 |
| 下载量 | 无独立计数列 | 缺口登记 |
| 独立评分 | 无独立评分列 | 缺口登记 |

## 3. 读取口径与可见性

- `PortalService.detail`：`findResource` 返回 `null` 即抛
  `PORTAL_RESOURCE_NOT_FOUND`；命中则原样返回投影后的 `PortalResourceItem`。
- 应用可见性：`status = 'published'`，或归属者/维护者/审核员/应用管理员可见；
  受众隔离条件同样生效，且不因管理权限豁免。不可见返回 `null` → 上层 404。
- native 可见性：`r.status = 'published' or 归属当前查看者 or 可审核`。
- `listComments`：先 `findResourceById` 校验可见性，`null` → NOT_FOUND，
  再 `listComments`；不绕过详情可见性。
- more（同 owner 推荐）：复用列表链路，`ownerEmployeeId` 经 DTO 透传到仓储
  列表条件（app 与 native 各有对应 owner 过滤）。

## 4. 匿名只读与异常边界

- 四条详情路由均为 `@OptionalAuth()` + `@CurrentActorOrNull()`，
  以 `actor ?? null` 委托服务；未挂 `@Authenticated()` 或权限守卫。
- 匿名可读取已发布详情；不存在、未发布且不可见、mcp 无 owner 段均按
  不可见 → `PORTAL_RESOURCE_NOT_FOUND`。
- 控制器 `call` 包装：错误码含 `NOT_FOUND` → `NotFoundException`（404）；
  含 `FORBIDDEN / OWNER_REQUIRED / SELF_REVIEW` → 403；其余 → 400。
  未知资源类型解析失败归入 400。
- 写链路仍需登录：收藏 `POST :resourceType/:resourceId/favorite` 使用
  `@CurrentActor()`；公开读方法不调用收藏/行为/下载/投票等写端口。
- 错误信封由全局 `ProblemDetailsFilter` 输出 `application/problem+json`。

## 5. 边界与禁区

- 不新增 `recommendations / token-usage / starred` 独立端点；目标三端点在
  本机读模型无契约证据，登记为缺口，不猜测响应体。
- 不触达用户资料、行为记录、下载计数、收藏/评论/投票写链路；本轮无写库 SQL、
  无迁移、无种子、无新增权限码。
- 未回填目标目录/分类 key；native 三表无 `category_id` 列证据。
- tokens 预估、下载量、独立评分、推荐邻居均无列证据，不虚构字段或聚合。
- 唤起协议（安装提示词/复制、Zip、本地 Agent 入口）、分享海报、目录/折叠
  未验证，保留前端限制，后端不补协议端点。

## 6. 变更文件

- `packages/server/src/portal/portal.service.test.ts`：追加公开详情与
  more/推荐读取链路用例——匿名透传、null → NOT_FOUND、匿名非 published
  列表 FORBIDDEN 不落仓储、more owner 透传、收藏布尔/Date 原样且不触发
  `createDraft`、评论先校验可见性、已发布资源返回评论列表。
- `packages/server/src/portal/portal.controller.test.ts`：追加控制器委托
  用例——app 详情匿名 null 透传、mcp 不带 owner、NOT_FOUND 包 404、
  未知资源类型包 400。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：追加离线内存替身用例——
  正常详情 ISO 时间字符串且匿名 `isFavorited=false`、不存在/未发布 404
  ProblemDetails、`/recommendations` 子端点不存在边界 404、more 按 owner
  透传 `ownerEmployeeId`。
- `scripts/p3-019-detail-read-prep-baseline.test.mjs`：四条详情路由匿名
  委托、owner 透传 DTO/仓储 SQL/测试、404 归类与可见性条件、ISO/布尔/计数
  投影、无推荐/用量/收藏独立端点、公开读不触达写端口、定向测试覆盖锚点
  静态断言。
- `docs/execution/T-P3-019-detail-read-baseline.md`：本基线文档。

本切片未修改生产源码；详情读链路为既有实现，测试与静态基线锁定证据口径。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-019-detail-read-prep-baseline.test.mjs` | 0 | 7/7 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 用例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 115 用例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 22 用例通过 |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 用例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 85/85 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路。

## 8. 未验证项与缺口登记

- `recommendations`（推荐邻居/换一换）、`token-usage`（tokens 预估）、
  `starred` 三端点在本机后端无实现与契约；前端相关区块待后端契约落地后再接。
- tokens 预估字段 `available/found/estimated/model/requestId/queryType/usage/
  referenceNote` 无后端来源，未登记到响应类型。
- 下载量、安装量、独立评分无读模型计数列；列表/侧栏不补对应聚合。
- `favoriteCount` 为收藏语义，前端不得解释为点赞数或下载量。
- 未对接真实 PostgreSQL；SQL 投影口径以源码静态断言与离线替身测试为准。
- 未跑 `apps/api` 真实 e2e（`.real.e2e-spec.ts`）与数据装配测试。
- 目标 `/api/v1/...` 响应正文未在会话外读取；字段以本机既有投影证据为准。
- 唤起协议、分享海报、目录折叠、前端渲染与 URL 状态属 `AI-HUB-PORTAL`
  仓库范围，本轮只读核对、未改动；配套前端调整由主控另行排期。
