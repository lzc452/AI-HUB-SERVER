# T-P6-045 我的参赛空态与赛果阶段证据草案（后端轮廓对齐）

- **任务**：T-P6-045（record `reczz28dTVzD7EGu`），阶段 P6 企业扩展与大赛；本切片只做
  PLATFORM 后端只读核对。
- **状态**：目标 `contest/my-entries` 本机**无端点、无表、无契约**；匿名 401 响应正文未留存，
  条目字段与空态信封形状不可反推。仅登记权限边界、空态上下文、赛果阶段禁用口径与参赛规则证据。
  **无生产源码改动**，不新增迁移/端点、不实现投稿/投票回写。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA / DOM 只读快照，未回放）

### 1.1 我的参赛端点

`GET /api/v1/contest/my-entries`

- 观察为 browser `http_get 401`（匿名未登录）；**响应正文未留存**，条目字段、空态信封、
  登录后响应形状均不可反推，不补造 DTO。
- 权限上下文：该端点属登录后视角；目标 401 与本机既有登录闸门口径一致（参照本机投票写链路
  `@CurrentActor()`）。

### 1.2 空态与阶段状态（S07a）

- 「我的参赛 Skills」当前空态文案：**暂无参赛作品**；样本账号当期无参赛作品。
- 赛果阶段（`status=result`）：「发布参赛 Skill」按钮 **disabled**，投稿通道关闭；页面未见
  投票/点赞控件。
- 参赛流程轮廓：创作 → 提交 → 完成（等待审核）；投稿/投票本轮未触发，未申请第二账号查看其他角色。

### 1.3 参赛规则与合规提示（页面文案轮廓）

- 数量限制：每期每账号最多上传 **5 个** Skill。
- 重复限制：不可重复提交相同作品。
- 两赛道：创意脑洞赛道 / 实用刚需赛道。
- 7 类禁止内容：价值观、公序良俗、恶意代码、隐私、不实信息、抄袭、造假。
- 外链入口：「去虾友会社区发帖拉票」为社区外链，未进入、不纳入后端证据。

## 2. 本机对照

### 2.1 既有 hunt 状态机（不同构，仅作参照）

- `portal_app_hunt_periods.status` 枚举：`scheduled | active | closed`。
- 周榜 `GET /internal/portal/apps-hunt` 匿名可读；投票 `POST /internal/portal/apps-hunt/votes`
  登录后调用（`@CurrentActor()`）。
- 大赛观察到的 `result` 状态**不在** hunt 枚举内；赛季阶段切换规则、`result` 与 hunt
  `closed` 的对应关系**未验证**，不做映射推断。

### 2.2 大赛我的参赛零现状

- 服务/控制器/契约：零 `contest`、`my-entries`、`myEntries` 路由与类型。
- 数据库 schema：无我的参赛条目表、无投稿关系表、无赛季参赛约束列。
- 迁移：0001–0058 无大赛域迁移。
- 既有周榜 `entries/votes` 是内部应用评选，不是大赛投稿作品；不冒充我的参赛列表。

## 3. 草案端点与口径（无数据面，不落地）

### 3.1 草案端点（待契约排期，本轮不创建）

- `GET /internal/portal/contest/my-entries`：登录后当前账号参赛条目；匿名 401。
- 投稿/撤回/重复校验/赛道选择等写链路不建路由；5 个上限与去重约束待后端契约明确后再落库。

### 3.2 口径登记

- 空态「暂无参赛作品」是页面文案观察，不等于接口已返回空数组信封；登录后响应结构留白。
- 赛果阶段投稿/投票禁用是页面控件状态；后端阶段闸门规则（哪些状态允许投稿/投票）未验证。
- 7 类禁止内容与两赛道为文案轮廓；对应的校验规则、枚举值与入库字段待证据。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| my-entries 401 响应正文 | 未留存 | 错误码/字段不反推 |
| 登录后参赛条目字段 | 未捕获 | 字段留白 |
| 空态信封形状 | 未捕获 | 不补造 `{items,total}` 等结构 |
| 大赛赛季状态机 | 仅见 `result` | 不与 hunt `closed` 映射 |
| 投稿/审核/撤回状态流转 | 未触发 | 不补写链路 |
| 每账号 5 个上限与去重实现 | 页面文案 | 约束待后端契约 |
| 赛道枚举与禁止内容校验 | 文案轮廓 | 枚举值待证据 |
| 其他角色/已参赛账号视角 | 未申请第二账号 | 不推断 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实投稿/投票/审核写链路与
  `.real.e2e-spec.ts` / 集成测试。
- 不新增我的参赛/投稿表路由；不把周榜条目冒充大赛参赛作品。
- 不投影无本机来源的参赛计数、票数、审核状态；不把外链社区内容纳入后端契约。
- 不推断赛季阶段切换规则；不把页面空态当接口正文已验证。

## 6. 变更文件

本切片**无生产源码改动、无 server 单测追加**（本机无大赛我的参赛面；hunt 委托与登录闸门已在
043 覆盖）：

- `scripts/p3-045-my-entries-empty-state-outline.test.mjs`：静态断言——my-entries/大赛域零
  路由/契约/表/迁移；本机登录闸门与周榜状态枚举参照；文档标记齐全。
- `docs/execution/T-P6-045-my-entries-empty-state-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-045-my-entries-empty-state-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 141 例通过（本切片未改） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 226 例全量通过（223 +3） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实投稿/投票写链路
与 `.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- 我的参赛页草案待后端 my-entries 读模型契约先行；空态文案可先呈现，但登录后条目字段与信封
  留白等待证据。
- 赛果阶段投稿/投票控件按页面状态禁用；阶段闸门规则以后端状态机证据为准，不与周榜周期混用。
- 每账号 5 个上限、去重、两赛道与 7 类禁止内容先作文案轮廓；校验规则待后端契约。
