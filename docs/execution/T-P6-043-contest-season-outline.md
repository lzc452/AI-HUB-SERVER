# T-P6-043 大赛赛季信息与统计证据草案（后端轮廓对齐）

- **任务**：T-P6-043（record `reczz28dTVwQ4WjN`），阶段 P6 企业扩展与大赛，主维度为前端；
  本切片只做 PLATFORM 后端只读核对。
- **状态**：本机 `apps-hunt` 周榜/条目/投票模型已核对；目标大赛 info/seasons/school-heat/joined
  等端点本机**无模型、无路由、无表**，仅按 REA n8/n9/n10/n13 快照登记字段与端点草案。
  **无生产源码改动**，不新增迁移/端点/报名/投稿/投票写链路，不写成本机实时统计数据。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA 只读快照，未回放）

### 1.1 端点与信封

| 段 | 请求 | 快照 | 信封 |
| --- | --- | --- | --- |
| 大赛信息 | `GET /api/v1/contest/info` | 单条信息对象 | `{code, message, data: {...}}` |
| 往期赛季 | `GET /api/v1/contest/seasons` | items 3，均 `result` | `{code, message, data: {items}}`，无分页信封 |
| 校园热度 | `GET /api/v1/contest/school/heat?limit=1` | items 1，total 495 | `{code, message, data: {items, total}}` |
| 参赛技能报名态 | `GET /api/v1/skills/<slug>/joined` | `joined: false` | `{code, message, data: {joined, slug}}` |
| 参赛技能列表 | `GET /api/v1/contest/skills?sort=&page=1&pageSize=9` | items 9，total 1432 | `{code, message, data: {items, page, pageSize, total}}` |
| 获奖名单（次级观察） | `GET /api/v1/contest/<contestId>/final-awards?season=3` | 金/银/铜各 5，sparkle 0 | `{code, message, data: {awardCounts, awards}}` |

### 1.2 info 资料字段（样本 `2026-s3`，status=`result`）

- 赛程标识：`contestId`、`name`、`seasonNumber`、`status`、`startDate`、`endDate`、
  `submissionEndDate`、`resultDate`、`nextSeasonStart`（epoch 毫秒时间戳；无下期时为 `0`）。
- 主办方：`sponsors`（字符串数组）。
- 统计：`stats {entryCount, totalAuthors}`；样本 `entryCount=1432`、`totalAuthors=1052`。
- 奖项：`awards {top10: {count, description}, top30: {count, description}}`。

### 1.3 seasons 条目字段

`contestId`、`endDate`、`seasonNumber`、`startDate`、`status`；历史赛季均为 `result`。

### 1.4 school/heat 条目字段

`count`、`rank`、`schoolName`；信封 `items + total`。

### 1.5 joined 与参赛技能条目

- joined：`joined`（布尔）、`slug`。
- 参赛技能条目：`category`、`downloads`、`iconUrl`、`joinedAt`、`name`、
  `namespace{canonicalName, displayName, handle, publicSlug}`、`ownerName`、`ownerNickname`、
  `priority`、`slug`、`stars`、`summary`、`summaryZh`、`trasceScore`。

### 1.6 页面观察（S07a，未投稿/未投票）

- 赛果阶段：「发布参赛 Skill」按钮 disabled；荣誉榜页签金/银/铜分区；作品列表排序
  综合/下载/收藏/最新；我的参赛 Skills 为空态；每账号每期最多 5 个、不可重复提交相同作品。
- `my-entries`、`final-awards` 端点有页面观察但本切片不展开契约；报名/投稿/投票写链路未触发。

## 2. 本机 apps-hunt 对照（不同构模型，仅登记对照）

### 2.1 端点与认证

- `GET /internal/portal/apps-hunt`：`@OptionalAuth()`，匿名以 `null` actor 读取周榜条目数组。
- `POST /internal/portal/apps-hunt/votes`：`@CurrentActor()` 登录后投票；属既有写链路，本切片
  不执行真实投票、不新增写分支。

### 2.2 表模型（迁移 0054 投票汇总）

- `portal_app_hunt_periods`：`period_id, name, starts_at, ends_at,
  status:"scheduled"|"active"|"closed", created_at`。
- `portal_app_hunt_entries`：`entry_id, period_id, application_id,
  nominated_by_employee_id, created_at`。
- `portal_app_hunt_votes`：`vote_id, period_id, entry_id, employee_id, active, created_at,
  updated_at`；0054 按 `(period_id, employee_id)` 保留一条有效投票并建部分唯一索引。

### 2.3 列表投影与口径

`periodId, periodName, periodStatus, entryId, applicationId, name, summary, voteCount,
hasVoted`；仅 `period.status in ('active','closed')`，条目 join `applications` 限定
`published`，复用 `audienceVisibilityCondition` 受众过滤；排序
`p.starts_at desc, voteCount desc, e.created_at asc`；`voteCount` 统计有效投票，`hasVoted`
按当前 viewer 计算。返回**数组**，无分页信封、无赛季/奖项/赞助/校园统计字段。

### 2.4 同构性边界

- apps-hunt 是「内部应用周榜 + 员工投票」；目标大赛是「赛季信息 + 投稿作品 + 创作者/校园统计 +
  奖项」。两者期次状态枚举、计数口径、条目字段均不同构，**不把周榜当大赛已实现**。
- 前端周榜名次由当前页数组下标生成；历史周期取每周期首条作 history 摘要；`description /
  closesAt` 在既有 DTO 中未映射，空字段保留留白。

## 3. 大赛域草案（无数据面，不落地）

### 3.1 零现状核对

- 数据库 schema：无赛季/参赛作品/奖项/校园热度/报名关系表。
- 服务/控制器/契约：零 `contest`、`season`、`award`、`school` 路由与类型。
- 迁移：0001–0058 无大赛域迁移。

### 3.2 草案端点（待数据面排期，本轮不创建）

- `GET /internal/portal/contest/info`：赛季信息对象直出。
- `GET /internal/portal/contest/seasons`：历史赛季 `items`。
- `GET /internal/portal/contest/school/heat?limit=`：校园热度 `items + total`。
- `GET /internal/portal/skills/:slug/joined`：报名态 `{joined, slug}`。
- 参赛技能列表、我的参赛、获奖名单端点字段见 1.5/1.6，仅登记不补路由。

### 3.3 草案口径

- 时间字段落地时按本机 ISO 字符串规范换算；目标快照为 epoch 毫秒。
- `entryCount / totalAuthors / downloads / stars / trasceScore` 在本机无聚合来源，**不投影、
  不造假数**；排名/奖项/赞助文案以后端读模型证据为准。
- 报名/投稿/审核/投票写链路属未触发边界，不在本切片落地。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| 大赛赛季表与参赛作品表迁移 | 无证据 | 只登记草案，不建迁移 |
| 参赛投稿/报名/审核状态机 | 未触发 | 不补写链路 |
| 作品排序枚举（综合/下载/收藏/最新） | 仅观察页签 | 排序口径留白 |
| `my-entries` 报名条目字段 | 未留存响应体 | 字段留白，不反推 |
| 获奖名单条目与奖项等级枚举 | 次级观察样本 | 登记轮廓，不展开契约 |
| 校园热度口径与 `limit` 校验 | 仅 `limit=1` 样本 | 分页/默认值待证据 |
| 大赛统计与周榜计数是否共用来源 | 不同构 | 不混用口径 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实投票/投稿/报名写链路与
  `.real.e2e-spec.ts` / 集成测试。
- 不新增赛季/参赛/奖项/校园表路由；不把 apps-hunt 改名为大赛落地页。
- 不投影无本机来源的投稿数、创作者数、下载量、收藏数、评分、奖项与赞助统计。
- 样本简介/联系方式、第三方外链内容不纳入证据。

## 6. 变更文件

本切片**无生产源码改动**：

- `packages/server/src/portal/portal.controller.test.ts`：+1 例——周榜匿名 `null` actor 委托
  `hunt`，条目数组原样回传。
- `packages/server/src/portal/portal.service.test.ts`：+1 例——`hunt` 把 actor 透传
  `listHunt`，空列表原样回传。
- `scripts/p3-043-contest-season-outline.test.mjs`：静态断言——周榜匿名委托、表/条目投影、
  受众可见性与排序、投票登录闸门、大赛域零数据面、文档标记。
- `docs/execution/T-P6-043-contest-season-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-043-contest-season-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 141 例通过（139 +2） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 219 例全量通过（214 +5） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实投票/投稿写链路
与 `.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- 大赛落地页赛季信息/统计/赛程/奖项/校园热度区块待后端大赛域读模型契约先行；字段以后端投影
  为准，未验证排序与我的参赛条目留白。
- apps-hunt 周榜页维持现状（周榜 + 员工投票），不与大赛落地页混用；名次与历史周期保持前端派生。
- 投稿数、创作者数、下载/收藏/评分、奖项与赞助统计控件在后端聚合口径明确前不展示假数；
  投稿/报名/投票按钮在写链路证据补齐前不接真实动作。
