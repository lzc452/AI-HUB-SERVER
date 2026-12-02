# T-P5-034 收藏 toggle 往返契约与投影后端基线（契约既有，往返边界对齐）

- **任务**：T-P5-034（record `reczz28dTVtqHGz0`）
- **状态**：本机收藏 toggle 请求体 `{active}`、响应 `{resourceId, resourceType, active}`、
  `favoriteCount/isFavorited` 投影与 `dashboard/stars` 收藏列表既有；本轮补齐往返、不存在/草稿
  边界、列表委托与匿名 401 的定向测试。**无生产源码改动**，评论点赞、批量下载、收藏分页附加
  字段等未验证项不补造。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 只读核对，未改动前端。

## 1. 对齐目标与本机裁决

台账目标：核对收藏按钮 toggle 往返（收藏/取消/状态读取）、详情/列表/首页三形态缓存补丁与
失败回滚；对齐收藏数/已收藏字段投影；匿名与不存在资源边界。

本机审计结论：

- 写端点 `POST /internal/portal/:resourceType/:resourceId/favorite`，类级 `@Authenticated()`，
  匿名由 PermissionGuard 返回 401，不触达服务层。
- 服务层 `favorite(actor, type, resourceId, active)`：先 `findResourceById`，资源不存在或状态
  非 `published` 抛 `PORTAL_RESOURCE_NOT_FOUND`；否则委托仓储 `setFavorite` 并返回
  `{resourceId, resourceType, active}`。
- 仓储 `setFavorite`：`active=true` 按 `(employee_id, resource_type, resource_id)` 插入，
  冲突 `doNothing` 保证幂等；`active=false` 按员工+类型+id 删除；返回传入的 `active`。
- 读端点 `GET /internal/portal/dashboard/stars`（登录态），`listFavorites` 按当前员工过滤、
  `created_at desc` 排序、分页 offset/limit，返回 `{items,total,page,pageSize}`，读取不到的条目过滤为 null。
- 列表与详情投影均含 `favorite_count`（→ `favoriteCount`）与 `is_favorited`（→ `isFavorited`）；
  无独立评分/下载计数字段，收藏数不冒充评分或下载量。

## 2. 证据对照

### 2.1 已有证据，进入本轮对齐

| 证据（本机源码） | 规则结论 | 处理 |
| --- | --- | --- |
| `FavoriteRequestDto`：`@IsBoolean() active!: boolean` | 请求体仅一个布尔动作位 | 静态脚本登记白名单 |
| 控制器 `favorite`：`body.active` 透传 `portal.favorite(actor, type, id, active)` | 响应三字段契约 | 控制器委托用例 |
| 服务层 `favorite`：null 或非 published → `PORTAL_RESOURCE_NOT_FOUND` | 不存在/草稿不可收藏 | 服务层两例边界 |
| 服务层返回 `{resourceId, resourceType, active}` | 往返响应形状 | true/false 两例往返 |
| 仓储 `setFavorite`：insert onConflict doNothing；delete；`return active` | 幂等收藏/取消 | 静态脚本核对写入分支 |
| 仓储 `listFavorites`：员工过滤、创建时间倒序、分页、total | 收藏列表读模型 | 服务层分页委托用例 |
| `schema.ts` `PortalFavoritesTable` + migration `portal_favorites_unique(employee_id, resource_type, resource_id)` | 表结构与唯一约束 | 静态脚本登记 |
| 投影 `favoriteCount: toNumber(favorite_count)` / `isFavorited: is_favorited` | 三形态同一字段名 | 静态脚本核对映射 |
| `dashboard/stars` 匿名 401；favorite POST 匿名 401 | 登录态边界 | 既有 stars 401 保留；本轮补 favorite 401 |

### 2.2 无本机证据，不补的部分

| 目标侧 | 结论 | 处理 |
| --- | --- | --- |
| 目标 `POST /api/v1/skills/<slug>/star`、`GET …/starred` | Portal 无 `/api/v1` 前缀、无 slug 级 star 路由 | 不登记未捕获端点 |
| 评论点赞计数 / voteCount | 属评论或 Hunt 投票独立链路，不在收藏投影 | 收藏响应与资源项不混入投票字段 |
| 批量下载计数 / downloadCount | 门户读模型无下载列 | 不补下载计数字段 |
| 收藏列表分页附加字段（收藏时间分组、来源标签等） | 本机信封仅 `items/total/page/pageSize` | 不扩展分页白名单 |
| 收藏数被当作评分（score/stars 评分） | `stars` 仅为前端排序别名，无评分列 | 投影保持收藏计数语义 |

### 2.3 前端只读核对（PORTAL，未改）

- `src/apis/common.ts` `favoriteResource`：POST `/internal/portal/{type}/{id}/favorite`，
  body `{active}`，返回 `{resourceType, resourceId, active}`，与后端契约一致。
- 资源映射：后端 `favoriteCount` → 前端 `stars`，`isFavorited` → 前端 `isStarred`；字段名差异为
  前端展示语义，不反向改动后端投影。
- `src/hooks/common.ts` `useFavoriteMutation`：onMutate 取消在途读取、快照资源/首页缓存并打补丁，
  onError 回滚快照，onSettled 失效相关查询；缓存补丁逻辑属前端，本轮不改。

## 3. 边界与禁区

- 不执行真实收藏插入/删除；仓储替身只记录委托入参并回显 `active`。
- 不触碰既有其他员工的收藏记录；离线环境无数据库。
- 不新增评分、下载、投票、评论点赞或收藏分组字段。
- 未连 PostgreSQL，未跑 `test:api-data`、migrate/seed、`verify`、Docker 与真实写链路。

## 4. 变更文件

本切片**无生产源码改动**，仅补定向测试、证据脚本与执行文档：

- `packages/server/src/portal/portal.service.test.ts`：新增「T-P5-034 收藏 toggle 往返与收藏列表
  读模型」5 例——true 往返三字段与仓储入参、false 往返同形状、不存在抛 NOT_FOUND 不触达写分支、
  草稿不可收藏、收藏列表 actor/分页委托。仓储桩补 `setFavorite`/`listFavorites` 默认替身。
- `packages/server/src/portal/portal.controller.test.ts`：新增 2 例委托——favorite actor/类型/id/active、
  stars actor/归一化分页。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：写端点 401 组补 favorite POST 匿名 401。
- `scripts/p3-034-favorite-toggle-contract.test.mjs`：9 例 node:test 静态断言——请求体白名单、
  登录态路由、响应三字段与 NOT_FOUND 闸门、幂等写入分支、列表过滤排序分页、表结构唯一约束、
  投影白名单、未捕获端点缺席、测试锚点存在。
- `docs/execution/T-P5-034-favorite-toggle-contract.md`：本基线文档。

## 5. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-034-favorite-toggle-contract.test.mjs` | 0 | 9/9 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 130 例通过（基线 123，+7） |
| api 离线 portal 套件 | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/portal-auth.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 5 文件 / 52 例通过 |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 178/178 通过（基线 169，+9） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 6. 未验证项与缺口登记

- 真实库唯一约束冲突下 `doNothing` 的行为未回放；离线替身未模拟重复行。
- 收藏列表与公开目录在并发 toggle 下的计数一致性未在真实库验证。
- 前端三形态（详情/列表/首页）缓存补丁与失败回滚快照已读代码核对，未在浏览器端实跑。
- PORTAL 待办（另一仓库，本轮未改）：收藏按钮状态以 `isStarred`/`favoriteCount` 为准；目标 slug 级
  star 端点待证据补齐再契约；评论点赞、批量下载计数若进入门户需另立读模型，不得复用收藏计数。
