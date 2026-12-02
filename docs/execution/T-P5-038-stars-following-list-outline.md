# T-P5-038 收藏/关注列表读模型证据（后端轮廓对齐 + 隔离/空态边界）

- **任务**：T-P5-038（record `reczz28dTVwQ53Pl`），主维度为前端；本切片只做 PLATFORM 后端只读核对。
- **状态**：收藏列表 `GET /internal/portal/dashboard/stars` 已实现；本轮补分页/隔离/空态/悬空条目
  证据。关注列表仍**无数据面**，仅引用 035 草案并登记未验证字段；**无生产源码改动**，
  不新增迁移/端点、不写库。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA 只读快照，未回放）

- **S02c 我的收藏 `/dashboard/stars`**：副标题「管理你收藏的 Skills，支持批量下载」；
  搜索「搜索 Skill 名称或描述」、排序「最近收藏」、分类「所有场景分类」、「全选」复选框、
  「下载」按钮；条目操作「取消收藏」。收藏列表 1 条；取消收藏/批量下载**未触发**。
  目标列表请求路径与响应体未在网络摘要留存。
- **S02d 我的关注 `/dashboard/following`**：副标题「管理你关注的用户与企业」；空态
  「还没有关注任何人」；引导「浏览 Skills 列表或企业专区，关注你感兴趣的作者与企业」；
  CTA「浏览 Skills」→ `/skills`；关注对象为用户 + 企业两类。**未捕获独立列表请求**。

## 2. 本机收藏列表对照

### 2.1 端点与信封

`GET /internal/portal/dashboard/stars?page=&pageSize=` →

```
{ items: PortalResourceItem[], total, page, pageSize }
```

控制器解析通用列表 DTO，但**只**把 `page`、`pageSize` 传给服务层；关键词/分类/排序/类型
筛选均不进入收藏仓储。

### 2.2 条目白名单（本机 DTO，非目标快照）

`resourceId, resourceType, ownerEmployeeId, ownerName, slug, name, summary, status,
currentVersionId?, metadata, favoriteCount, isFavorited, createdAt, updatedAt`。
收藏关系内部列 `employee_id / resource_type / resource_id` 不投影到条目。

### 2.3 隔离、排序与分页（仓储 SQL）

- 收藏行 `where employee_id = actor.employeeId`；计数 `total` 同样按该员工收窄。
- 排序 `created_at desc`；`offset((page - 1) * pageSize)`、`limit(pageSize)`。
- 条目经 `findResourceById(actor, type, id)` 解析；**不存在**或当前视图不可见的资源解析为
  `null`，从 `items` 过滤掉。
- 口径差异登记：`total` 按收藏关系行计数，可见条目数可能小于 `total`（悬空收藏行不计入
  items 但计入 total）；本机未做 total 与可见条数对齐，待目标列表证据复核。

### 2.4 空态

仓储返回 `items: []`、`total: 0` 时服务层原样回传空信封；前端渲染空状态与分页隐藏条件
`total > pageSize`。

### 2.5 取消收藏

无独立「取消收藏」列表端点；走收藏 toggle `POST /:resourceType/:resourceId/favorite`
`{active: false}`（034 已核对往返与响应形状）。条目取消动作在前端调用同一 toggle。

## 3. 筛选边界（客户端筛选，不冒充服务端查询）

- 本机后端收藏列表**不提供**关键词搜索、排序、分类、资源类型服务端参数；`q / category /
  sortBy / resourceType` 不进入 `listFavorites`。
- 前端 `StarsPage` 的类型切换是**当前页客户端 `.filter`**：只过滤已拉回的当前页条目，
  不触发新的服务端查询；搜索/排序/分类控件目标侧存在，本机页面未接对应服务端查询。
- 批量下载、全选操作：本机无下载端点、无多选状态证据，不补造批量下载契约。

## 4. 关注列表草案（无数据面，不落地）

- 本机零关注表/端点/契约类型/迁移（035 已审计）；`/dashboard/following` 无后端路由。
- 草案条目字段未捕获，**不编造**；关系表、toggle 契约、匿名 401、可见性口径见
  `T-P5-035` 草案文档。
- 保留未验证：用户类型关注、DELETE vs POST toggle 变体、关注列表条目字段、两类对象是否同表、
  `followersCount` 计算口径。

## 5. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| 目标收藏列表响应体 | 网络摘要未留存 | 条目字段以本机 DTO 为准 |
| 收藏搜索/排序/分类/类型服务端筛选 | 本机未实现 | 待目标查询参数证据后补 |
| 批量下载 / 全选取消收藏 | 未触发、无端点 | 不补 |
| 关注列表请求与条目字段 | 未捕获独立请求 | 字段留白，不造投影 |
| 悬空收藏 total/items 口径 | total 按行、items 按可见解析 | 登记差异，复核前不改 |
| 关注/取关回写 | 035 草案，未执行 | 不重复真实往返 |

## 6. 边界与禁区

- 不执行真实收藏/取消收藏/关注写库；测试均为内存替身。
- 不为收藏列表补搜索/排序/分类/类型服务端参数；不补批量下载端点。
- 不新增关注关系表、关注列表/toggle 路由；不新增迁移、不引入无数据面页面契约。
- 未跑 `test:api-data`、`verify`、migrate/seed、Docker、真实写链路与 `.real.e2e-spec.ts`。

## 7. 变更文件

本切片**无生产源码改动**：

- `packages/server/src/portal/portal.service.test.ts`：+1 例——空收藏列表空信封原样回传。
- `scripts/p3-038-stars-following-list-outline.test.mjs`：静态断言——登录态路由仅透传分页、
  仓储隔离/排序/分页/计数/悬空过滤、条目白名单无内部列、关注零数据面、文档标记。
- `docs/execution/T-P5-038-stars-following-list-outline.md`：本对照与草案登记。

## 8. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-038-stars-following-list-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 134 例通过（133 +1） |
| api 离线 portal 套件 | 既有 6 文件 | 0 | 59 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 全量通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 9. PORTAL 待办（只读，另一仓库）

- 收藏页类型筛选维持当前页客户端过滤；服务端搜索/排序/分类待后端列表参数契约后再上提。
- 批量下载、全选取消收藏待后端能力排期，本轮不造按钮行为。
- 关注列表页（用户 + 企业、空态与 CTA）待 035 关注域数据面先行；条目字段以后端读模型为准。
