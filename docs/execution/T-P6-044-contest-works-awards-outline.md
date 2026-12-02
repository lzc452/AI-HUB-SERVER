# T-P6-044 参赛作品与荣誉榜证据草案（后端轮廓对齐）

- **任务**：T-P6-044（record `reczz28dTVzD6XgT`），阶段 P6 企业扩展与大赛，主维度为前端；
  本切片只做 PLATFORM 后端只读核对。
- **状态**：目标大赛作品列表与荣誉榜本机**无模型、无路由、无表**，仅按 REA n8/n9/n10 快照
  登记作品条目、奖项分组与卡片字段草案。**无生产源码改动**，不新增迁移/端点/投票投稿写链路，
  不写成本机实时统计；实测拼写 `trasce`（排序参数）与 `trasceScore`（字段）原样保留，不改为
  `trace`。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA 只读快照，未回放）

### 1.1 参赛作品列表

`GET /api/v1/contest/skills?sort=trasce&page=1&pageSize=9`

- 信封 `{code, message, data: {items, page, pageSize, total}}`；样本 `page=1`、`pageSize=9`、
  `total=1432`（n9 同构样本 `pageSize=5`、`total=1432`）。
- 条目字段：`category`、`downloads`、`iconUrl`、`joinedAt`、`name`、
  `namespace{canonicalName, displayName, handle, publicSlug}`、`ownerName`、`ownerNickname`、
  `priority`（样本均为 `null`）、`slug`、`stars`、`summary`、`summaryZh`、`trasceScore`。
- 页签轮廓（S07a，未翻页/未切换排序）：综合 / 下载 / 收藏 / 最新；仅实测到 `sort=trasce`
  一例，其余排序参数字面量与口径未验证。
- 两赛道轮廓：创意脑洞赛道 / 实用刚需赛道；赛道与 `category`/`priority` 的对应规则未验证。

### 1.2 荣誉榜（final-awards）

`GET /api/v1/contest/<contestId>/final-awards?season=3`

- 信封 `{code, message, data: {awardCounts, awards}}`；样本 `contestId=2026-s3`、`season=3`。
- `awardCounts`：`gold=5`、`silver=5`、`bronze=5`、`sparkle=0`（sparkle 为样本值，
  非恒零规则）。
- `awards` 共 15 条，等级映射：
  - `gold`：校园创意大师，5 条
  - `silver`：校园实用大师，5 条
  - `bronze`：校园人气大师，5 条
- 奖项卡片字段：`awardName`、`awardTier`、`awardedAt`、`category`、`contestId`、
  `displayName`、`downloads`、`iconUrl`、`namespace{canonicalName, displayName, handle,
  publicSlug}`、`ownerHandle`、`ownerNickname`、`seasonNumber`、`skillSlug`、`stars`、
  `summary`、`summaryZh`。
- 赛果阶段页面未见投票/点赞控件；获奖卡片链接到技能详情。

### 1.3 拼写保留约定

- 排序参数字面量 `sort=trasce`（非 `trace`）。
- 评分字段 `trasceScore`（非 `traceScore`）。
- 以上拼写来自实测快照，落地契约时原样沿用，不得擅自规范化；字段语义/评分口径待后端证据。

## 2. 本机对照（既有 hunt 模型，不同构）

### 2.1 既有周榜（043 已核对，仅作对照）

`portal_app_hunt_periods / entries / votes` 支撑内部应用周榜与员工投票；列表投影
`periodId, periodName, periodStatus, entryId, applicationId, name, summary, voteCount,
hasVoted`。该模型是「周榜 + 投票」，不是「大赛作品 + 获奖名单」。

### 2.2 大赛作品/奖项零现状

- 服务/控制器/契约：零 `contest`、`final-awards`、`award`、`trasce` 路由与类型。
- 数据库 schema：无参赛作品表、无奖项表、无赛季表；无 `trasceScore` 投影列。
- 迁移：0001–0058 无大赛域迁移。
- 既有 `voteCount/hasVoted` 属周榜投票，**不等同**大赛作品票数、获奖状态或评分。

## 3. 草案端点与字段（无数据面，不落地）

### 3.1 草案端点（待契约排期，本轮不创建）

- `GET /internal/portal/contest/skills?sort=&page=&pageSize=`：参赛作品分页信封。
- `GET /internal/portal/contest/:contestId/final-awards?season=`：奖项计数与获奖条目。
- 路径形态对齐目标快照；本机前缀以既有 `/internal/portal` 为准。

### 3.2 口径登记

- 作品条目、奖项卡片字段见 1.1/1.2；时间字段落地时按本机 ISO 字符串规范换算（样本为 epoch
  毫秒）。
- `downloads / stars / trasceScore / awardCounts` 在本机无聚合来源，**不投影、不造假数**。
- `priority`、赛道归属、作品投票状态、历史赛季榜单样本未覆盖，保留留白。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| 作品分页翻页与默认 pageSize | 仅 page=1 样本 | 翻页参数待证据 |
| 排序枚举（下载/收藏/最新） | 仅 `trasce` 一例 | 其余排序字面量留白 |
| `priority` 取值语义 | 样本均 null | 不推断非空取值 |
| 赛道与 category/priority 映射 | 页面观察两赛道 | 映射规则待证据 |
| 奖项 `sparkle` 触发条件 | 样本 0 | 不写恒零规则 |
| 历史赛季获奖名单 | 仅 2026-s3 样本 | 不补全其他赛季 |
| 作品票数/审核状态字段 | 未捕获 | 不反推字段 |
| 作品表/奖项表迁移编号与 DDL | 无证据 | 只登记草案，不建迁移 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实投票/投稿/获奖写链路与
  `.real.e2e-spec.ts` / 集成测试。
- 不新增参赛作品/奖项表路由；不把周榜投票计数冒充大赛票数或评分。
- 不投影无本机来源的下载量、收藏数、评分、奖项计数；不把样本简介/联系方式纳入证据。
- 不规范化 `trasce / trasceScore` 拼写；不跨样本补全历史赛季榜单。

## 6. 变更文件

本切片**无生产源码改动、无 server 单测追加**（本机无大赛作品/奖项面，043 已覆盖周榜委托）：

- `scripts/p3-044-contest-works-awards-outline.test.mjs`：静态断言——作品/奖项域零路由/零契约/
  零表/零迁移；实测拼写保留；文档标记齐全。
- `docs/execution/T-P6-044-contest-works-awards-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-044-contest-works-awards-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 141 例通过（本切片未改） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 223 例全量通过（219 +4） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实投票/投稿写链路
与 `.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- 参赛作品列表与荣誉榜页面草案待后端大赛域读模型契约先行；作品条目/奖项卡片字段以后端投影
  为准，未验证排序、赛道映射与历史赛季留白。
- 周榜页与大赛榜单保持分离；周榜投票数不展示为大赛票数或评分。
- 下载量、收藏数、评分、奖项计数控件在后端聚合口径明确前不展示假数；`trasce/trasceScore`
  拼写在前端字段映射时原样沿用。
