# T-P5-036 通知列表/未读数轮廓核对（后端只读对齐 + 离线边界证据）

- **任务**：T-P5-036（record `reczz28dTVtqJwlo`）
- **状态**：本机通知列表/未读数/单条已读/全部已读链路已实现；本轮做字段与行为对齐、
  actor 隔离与匿名 401 边界取证，**无生产源码改动**。评论回复、收藏未接线通知只登记缺口；
  服务端 limit、通知详情 GET、通知设置页未验证不补。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA 只读快照，未回放）

- **S02a 通知面板**：面板标题「通知」；按钮「通知设置」「关闭通知面板」；正文「暂无通知」。
  - `GET /api/v1/notifications?limit=20` ok
  - `GET /api/v1/notifications/unread-count` ok
- **W05 通知已读**：面板为空、无未读条目；标记已读控件**只读不适用**，未打开通知详情、
  未改通知设置；未捕获任何通知列表响应体，**目标条目字段形状无证据**。
- 本机 FE 行为：铃铛下拉最近 5 条未读（前端 `slice(0, 5)`）；未读数 summary 常驻 30s 轮询，
  列表仅铃铛展开时按需拉取；通知页客户端分页（PAGE_SIZE=10）与全部/未读筛选。

## 2. 本机端点与字段对照

| 目标侧 | 本机 Portal（`/internal/portal/notifications`） | 本机 Web（`/internal/notifications`） | 对齐结论 |
| --- | --- | --- | --- |
| 列表 `GET ?limit=20` | `GET /` 返回当前员工通知数组，**无 limit/分页查询参数** | `GET /` 同样返回数组 | 链路对齐；服务端 limit/分页未实现，列表全量返回，前端切片 |
| 未读数 `GET /unread-count` | `GET /summary` → `{ unreadCount }` | `GET /summary` → `{ unreadCount }` | 响应字段本地证据；目标响应字段名未捕获 |
| 单条已读 | `POST /:notificationId/read` → 已读记录 DTO | `POST /:notificationId/read` → 已读记录 | 对齐；写链路仅离线替身测试 |
| 全部已读 | `POST /read-all` → `{ updated }` | `POST /read-all` → `{ updated }` | 对齐；幂等：再次调用更新 0 条（服务测试覆盖） |
| 通知详情 | **未登记** `GET /:id` | `GET /:notificationId` → `getDetail` | Portal 详情弹窗直接渲染列表记录；Portal 详情端点不补 |
| 通知设置 | 无设置端点/页面 | 无 | 目标「通知设置」按钮未走查，保留未验证 |

### 通知记录字段白名单（本机 DTO/契约，非目标快照）

`notificationId, recipientEmployeeId, eventType, aggregateId, idempotencyKey,
message, payload{title?, body?, detail?, deepLink?}, readAt, createdAt`。
目标空面板未捕获条目，上述字段以本机实现为准，不推断目标字段。

## 3. 权限与 actor 隔离证据

- 控制器类级 `@Authenticated()`，方法级 `@RequiresPermissions(PERMISSIONS.NOTIFICATION_READ)`；
  匿名/无效会话在守卫层抛 401，不触达服务与替身。
- 服务层全部按 `actor.employeeId` 收窄：
  - 列表 `listForRecipient(actor.employeeId)`；未读数 `countUnread(actor.employeeId)`；
    全读 `markAllRead(actor.employeeId)`；单条已读 `markRead(notificationId, actor.employeeId)`；
    详情 `findById?.(notificationId, actor.employeeId)`。
- 跨收件人操作：仓储抛 `NOTIFICATION_NOT_FOUND`，映射 404，不泄露通知存在性；
  无权限抛 `NOT_AUTHORIZED`，映射 403；其余服务端错误保持 400。
- 隔离既有单测：列表只含本员工、未读数不计他人、全读不影响他人、单条已读跨员工 404、
  全读幂等二次为 0；缺权限时未读数/全读拒绝。

## 4. 事件接线现状与缺口登记

### 4.1 已接线（审核结论/发布/撤回等经 `DingTalkNotificationMatrixService` → `createForEvent`）

矩阵场景：`application.review.requested / review.decided / review.claim_expired /
review.sla.reminder / review.sla.overdue / published / withdrawn / withdraw.requested`、
`demand.submitted / reviewed / claimed / collaborator_assigned / progress_updated /
pilot_started / closed / merged`、`artifact.verification.failed`、
`analytics.export.completed / failed`、`analytics.assistant.failed`、
`interaction.report.resolved`。

### 4.2 未接线（只登记，本轮不实现）

- **评论回复**：`interaction.replyComment` 只发 `interaction.comment.created` outbox 与
  埋点，**不向被回复作者产生站内通知**；端口 `InteractionNotificationPort` 仅用于
  `report.resolved`（举报处理完成）。
- **收藏**：`portal.favorite` 只写收藏行，不向资源 owner 产生通知。
- 评论点赞、批量下载等互动事件未验证，不登记通知场景。

## 5. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| 服务端 limit/分页 | 列表全量返回，前端切片；目标 `?limit=20` 参数未在本机 FE 发送 | 不补服务端分页；待列表体量或目标契约证据再定 |
| 目标条目字段 | 目标面板为空，无响应体快照 | 字段以本机 DTO 为准，不反推目标形状 |
| 通知详情 Portal 端点 | FE 弹窗用列表记录渲染；Portal 无 `GET /:id` | 不补；Web 详情端点已存在 |
| 通知设置页/端点 | 目标按钮未走查；本机无设置页 | 保留未验证 |
| 未读数实时通道 | 本机 30s 轮询，无推送通道 | 不引入 WebSocket/推送 |
| 目标未读数响应字段名 | 未捕获 | 本地 `unreadCount`，落地对齐前复核 |
| W05 已读写链路 | 目标站空态不适用 | 本轮不重复执行真实已读写 |

## 6. 边界与禁区

- 离线 e2e 与单测均用内存/替身仓储，不连 PostgreSQL、不执行真实已读/全读写库。
- 不为评论回复、收藏新增通知接线；不新增迁移、不新增设置端点。
- 未跑 `test:api-data`、`verify`、migrate/seed、Docker、真实写链路与 `.real.e2e-spec.ts`。

## 7. 变更文件

本切片**无生产源码改动**：

- `apps/api/test/portal-notification.e2e-spec.ts`：7 例离线边界测试——匿名 401 ×4
  （列表/未读数/单条已读/全读）、无效会话 401、登录委托列表与未读数、登录委托单条已读/全读；
  替身记录调用，断言 actor 原样委托。
- `scripts/p3-036-notification-list-outline.test.mjs`：静态断言——四路由权限与响应形状、
  员工隔离、DTO 白名单、无 limit/详情路由、评论/收藏接线缺口、矩阵已接线场景、e2e 覆盖。
- `docs/execution/T-P5-036-notification-list-outline.md`：本对照与缺口文档。

## 8. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-036-notification-list-outline.test.mjs` | 0 | 通过 |
| 新通知离线 e2e | `pnpm --filter @ai-hub/api exec vitest run test/portal-notification.e2e-spec.ts` | 0 | 1 文件 / 7 例通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 130 例通过（本切片未改） |
| api 离线 portal 套件 | 既有 5 文件 + 新通知 e2e | 0 | 通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 全量通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 9. PORTAL 待办（只读，另一仓库）

- 铃铛下拉与通知页保持按需拉取 + 未读数 30s 轮询；列表字段以后端 DTO 为准。
- 评论回复通知、收藏通知待后端事件接线缺口排期后再承接前端入口。
- 通知设置页、通知详情独立端点待目标证据补齐后再定；本轮不造设置控件。
