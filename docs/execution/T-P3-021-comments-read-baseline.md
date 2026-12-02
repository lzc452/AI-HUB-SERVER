# T-P3-021 评论列表两层结构、排序与只读鉴权边界基线（进行中，等待前端）

- **任务**：T-P3-021（record `reczz28dTVoVb5uy`）
- **状态**：后端只读链路与鉴权边界对齐完成；输入区控件、写闭环与前端树渲染属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/skills/<slug>/comments?sort=hot&offset=0&limit=20&namespace=`
  - `GET /api/v1/skills/<slug>/comments?sort=new&limit=20&namespace=`
- 本机落点：
  - `GET /internal/portal/:resourceType/:resourceId/comments`（匿名只读）
  - `POST /internal/portal/:resourceType/:resourceId/comments`（登录写端点，本轮不改）
- 链路：`PortalController.comments` → `PortalService.listComments` →
  `KyselyPortalRepository.listComments`；读前先 `findResourceById` 校验可见性。

## 2. 表结构证据

评论表：`application_comments`（应用）与 `portal_resource_comments`（技能/插件/MCP）。
既有列：`comment_id`、`parent_comment_id`、`author_employee_id`、`body`、
`hidden_at`、`created_at`、`updated_at`、`comment_kind`。

- 两层深度：`parent_comment_id` 自引用；0053 触发器
  `portal_resource_comments_parent_guard` 拒绝把回复挂到另一条回复下，
  库内只保证一层楼中楼。
- 隐藏过滤：读 SQL 固定 `hidden_at is null`；作者自删/隐藏不进公开列表。
- 无下列列证据，后端不投影：`likeCount`、`liked`、`auditStatus`、
  `replyCount`、`rootId`、`nextCursor`、`namespace`、评分/热度分。

## 3. 响应投影（既有读模型）

`PortalCommentItem`：

| 字段 | 证据 | 说明 |
| --- | --- | --- |
| `commentId` | `comment_id` | 楼层/楼中楼标识 |
| `resourceType` / `resourceId` | 资源关联 | 应用或 native 资源 |
| `resourceName` / `resourceHref` | 资源名与锚点链接 | `#comment-<id>` |
| `body` | `body` | 评论正文 |
| `kind` | `parent_comment_id` 是否为空 | `comment` 楼层 / `reply` 楼中楼 |
| `author` | 作者员工与姓名 | 匿名化字段不在本轮投影 |
| `parentComment` | 父级联表 | 仅回父级 `commentId/body/author` 预览 |
| `createdAt` | `created_at` | Date，响应序列化为 ISO |

列表为扁平数组；两层树由前端按 `parentComment.commentId` 组装（既有前端
`mapResourceCommentTree` 行为）。后端不额外返回 `replies{total,preview}` 包裹结构。

## 4. 排序、可见性与鉴权边界

- 排序：可选 `sort=new`（最新优先，`created_at desc`）；未传排序沿用既有
  `created_at asc`。`hot` 无点赞/评分列证据，**不实现**；非法排序值由
  ValidationPipe 归 400。
- 可见性：`findResourceById` 返回 `null`（不存在、未发布、不可见）抛
  `PORTAL_RESOURCE_NOT_FOUND` → 404 ProblemDetails；评论读取不绕过资源可见性。
- 匿名读：GET 路由 `@OptionalAuth()` + `@CurrentActorOrNull()`，
  以 `actor ?? null` 委托；未挂认证/权限守卫。
- 写边界：POST 路由仍 `@CurrentActor()`，匿名触发 401，不降级为匿名发表；
  发表/回复/点赞/图片上传保持 W04 未验证，本轮不补写接口。
- 分页：目标 `offset/limit/nextCursor` 本机读模型无游标与分页列证据，
  本轮不实现分页参数；缺口登记在第 8 节。

## 5. 边界与禁区

- 不新增评论点赞表、审核状态列、回复计数列或游标列；不写迁移/种子/权限码。
- 不在读链路调用发表、回复、点赞、行为记录、下载、投票等写端口。
- 不把审核通过状态投影为 `auditStatus`；可见口径仅为 `hidden_at is null`。
- 不实现作者自删入口的公开页能力；该入口仅属管理控制台范围。
- 不回填 `namespace`；评论表无命名空间列。

## 6. 变更文件

- `packages/server/src/portal/portal.dto.ts`：`PortalCommentsQueryDto`
  （`sort` 白名单 `new`）与 `toPortalCommentSort` 归一化。
- `packages/server/src/portal/portal.types.ts`：仓储端口 `listComments`
  追加可选排序参数；评论投影类型不变。
- `packages/server/src/portal/portal.repository.ts`：应用/native 评论查询
  接收排序，`new` 按 `created_at desc`，缺省 `asc`；其余可见性/隐藏过滤/
  父级联表口径不变。
- `packages/server/src/portal/portal.service.ts`：`listComments` 接收并透传
  排序；可见性 404 链路不变。
- `packages/server/src/portal/portal.controller.ts`：GET 评论路由接收排序
  查询并透传；POST 写路由鉴权不变。
- `packages/server/src/portal/portal.service.test.ts`：两层投影、空态、
  `sort=new` 透传共 3 例（既有不可见 404、已发布列表用例保留）。
- `packages/server/src/portal/portal.controller.test.ts`：匿名排序透传、
  缺省排序 null 透传、404 共 3 例。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：匿名两层列表、空列表、
  404 信封、POST 匿名 401 共 4 例离线替身用例。
- `scripts/p3-021-comments-read-baseline.test.mjs`：匿名 GET/登录 POST 边界、
  可见性与隐藏过滤、两层触发器、排序白名单、无证据字段排除、读方法不触达
  写端口、定向测试锚点静态断言 6 例。
- `docs/execution/T-P3-021-comments-read-baseline.md`：本基线文档。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-021-comments-read-baseline.test.mjs` | 0 | 6/6 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 134 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 30 例通过 |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 96/96 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 8. 未验证项与缺口登记

- `sort=hot`：无点赞/评分/热度分列，未实现；前端热门排序待后端评分契约。
- 分页 `offset/limit/nextCursor`：本机评论读模型未实现游标/分页，待契约。
- `likeCount/liked`：无门户评论点赞表（需求侧点赞表属 demand 模块，不复用）。
- `auditStatus=passed`：评论无审核状态列；可见口径仅 `hidden_at is null`。
- `replies{total,preview}`、`replyCount`、`rootId`：后端仍返回扁平列表，
  回复计数与根标识由前端树组装派生。
- `namespace`：无列证据，未登记参数。
- 输入区轮廓（500 字上限、表情、图片 0/9）与发表/回复/点赞/图片上传：
  属前端与写链路，W04 停止点保留，不当已验证。
- 未对接真实 PostgreSQL；评论样本数据与隐藏/回复关系未在离线环境装配验证。
- 目标 `/api/v1/...` 响应正文未在会话外读取；字段以本机既有投影证据为准。
- 前端评论树渲染、输入区控件与登录弹窗触发属 `AI-HUB-PORTAL` 仓库范围，
  本轮只读核对、未改动。
