# T-P5-035 企业关注域草案（本机零数据面，契约/表/端点仅文档草案）

- **任务**：T-P5-035（record `reczz28dTVtqJF7x`）
- **状态**：本机**零** follow/follower 关系表、端点、类型与页面；本轮只登记目标证据、
  起草 toggle 契约/关系表/权限边界草案并落静态证据脚本。**未新增或执行迁移，未落地路由，
  未执行真实写库**；用户类型关注、DELETE vs POST 变体、关注列表完整字段保持待确认。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对，未改动前端。

## 1. 目标证据（REA 只读快照，未回放）

- **M15 企业详情**（`n5_enterprise_detail__api_v1_enterprises_org_2orcbd4z.json`）：资料字段
  `description, enterpriseFullName, enterpriseShortName, followed, followersCount, industryTags,
  isFeatured, logoUrl, name, orgId, publishedSkillCount, totalDownloads, totalStars`。
  其中关注域仅两个字段：
  - `followed: boolean` —— 当前登录查看者是否已关注该企业；匿名/未登录口径未捕获。
  - `followersCount: number` —— 企业被关注计数（公开展示值）。
- **W03 关注往返**（`write-test-results.json` / `write-scenarios.json` / `dom/S10-write-round.md`）：
  - 路径：`POST /api/v1/enterprises/org-<REDACTED>/follow`，ok 两次；第二次点击为取消关注。
  - 状态：按钮 `+ 关注` → `已关注` → 还原 `+ 关注`；`/dashboard/following` 还原空态
    `还没有关注任何人`；关注关系已清理。
  - 脱敏：企业 id 脱敏；请求体仅记为 boolean toggle，**具体 body 形状未捕获**。
- **S02d 我的关注**（`/dashboard/following`）：副标题「管理你关注的用户与企业」，空态引导；
  关注对象类型为**用户 + 企业**；未捕获独立列表请求，列表条目字段无证据。

## 2. 本机零命中审计

| 层 | 检索范围 | 结论 |
| --- | --- | --- |
| 数据库 schema | `packages/database/src/schema.ts` | 无企业关注关系表、无 `followers_count` 列；`external_org_id` 属 SSO 同步配置，非企业实体 |
| 迁移 | `packages/database/src/migrations/`（最新 0058） | 无 follow 表迁移；0059 编号预留给未来草案，本轮未创建 |
| 契约 | `packages/contracts/src` | 无 Follow/Following 类型、无 `followersCount` 字段 |
| 服务端 | `packages/server/src` 全部控制器/服务/类型 | 无 `/follow` 路由、无 `toggleFollow/followEnterprise/listFollowing` 动作方法、无 `followed`/`followersCount` 投影 |
| 离线测试 | `apps/api/test` | 无关注 e2e/替身 |
| 门户前端（只读） | `AI-HUB-PORTAL/src` | 无 follow/following 调用与页面封装 |

备注：代码库中 `nofollow` 仅为锚点 CSP `rel` 属性，与关注域无关；`followUp` 为助手追问话术字段，均不计入命中。

## 3. 契约草案（未实现，待数据面与目标证据补齐后落地）

### 3.1 只读字段草案

企业资料读模型草案保留目标侧两个关注字段：

| 字段 | 类型 | 口径草案 |
| --- | --- | --- |
| `followed` | `boolean` | 当前 viewer 是否已关注；仅登录 viewer 可解析，匿名视图口径待确认 |
| `followersCount` | `number` | 企业被关注计数，公开展示；计数计算位置与缓存口径待确认 |

不得把 `followersCount` 与技能收藏数 `favoriteCount`、下载数、评分混用。

### 3.2 toggle 端点草案（路径为草案映射，非已上线路由）

- 方法/路径草案：`POST /internal/portal/enterprises/:enterpriseId/follow`
- 请求体草案：`{ active: boolean }`（沿用门户收藏 toggle 的布尔往返形态；目标侧 body 形状未捕获，落地前需复核）
- 响应草案：`{ enterpriseId: string; followed: boolean; followersCount: number }`
- 往返语义：`active=true` 插入关系（冲突 doNothing 保幂等），`active=false` 删除关系；响应回显最新 `followed` 与计数。
- 权限：挂类级 `@Authenticated()`，匿名 401；仅登录 actor 可发起 toggle。
- 现状：本机**无**该路由、无服务方法、无仓储方法；本节为设计草案，不构成已实现契约。

### 3.3 关系表草案（迁移编号 0059 起约定，本轮不创建）

草案表 `portal_enterprise_follows`：

| 列 | 草案类型 | 说明 |
| --- | --- | --- |
| `follow_id` | 主键 string | 关系 id |
| `employee_id` | string | 关注者，关联员工 |
| `enterprise_id` | string | 被关注企业，本地企业/发布者标识映射待定 |
| `created_at` | 时间戳 | 关注时间，写入不可变 |

- **唯一约束**：`unique(employee_id, enterprise_id)`，防重复关注；插入冲突 doNothing。
- 索引草案：`index(enterprise_id, created_at desc)`，支撑企业粉丝计数与关注列表倒序。
- 本地前置缺口：本机尚无企业/组织实体表，`enterprise_id` 指向的本地键（企业表 id、发布者 id 或
  `external_org_id`）未定义；关系表落地前必须先确定企业标识来源。

### 3.4 可见性草案

- 企业资料若对匿名公开：匿名可读 `followersCount`；`followed` 对匿名不解析（草案口径，目标未捕获匿名企业详情）。
- 关注 toggle 与 `/dashboard/following` 列表必须登录；匿名 401。
- 关系仅属当前登录员工，不向其他用户暴露他人关注列表。

### 3.5 关注列表草案

- 路径草案：`GET /internal/portal/dashboard/following`，分页信封沿用门户列表 `{items,total,page,pageSize}`。
- 对象类型：用户 + 企业两类（目标 S02d 观察）；两类关系是否同表待定。
- 条目字段：目标未捕获独立请求，**不登记**列表条目字段；待目标列表证据补齐后再定白名单。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| 用户类型关注 | W03 仅测企业；用户关注关系与端点未走查 | 不并入企业关注表；另立草案 |
| DELETE vs POST toggle | 目标仅观察到 `POST .../follow` 两次往返；是否存在独立 DELETE 取消端点未区分 | 草案先记 POST 布尔 toggle，变体待证据 |
| toggle 请求体形状 | 仅记 boolean toggle，body 字段名未捕获 | 落地前复核，不假设 `{active}` 为目标实况 |
| 关注列表条目字段 | 仅空态观察，无列表请求 | 不补造条目字段 |
| 企业标识映射 | 本机无企业实体表 | 关系表前先定本地 enterprise_id 来源 |
| followersCount 口径 | 计数计算位置/缓存/并发一致性未验证 | 不预设汇总表或缓存方案 |
| W03 真实往返 | 已在目标站执行并还原 | 本轮不重复执行写操作 |

## 5. 边界与禁区

- 不新增、不执行任何迁移；0059 仅为编号约定草案。
- 不在无数据面时上线关注路由/服务方法/仓储方法。
- 不执行真实关注/取消关注写库；不触碰既有收藏、投票、评论链路。
- 未连 PostgreSQL，未跑 `test:api-data`、migrate/seed、`verify`、Docker 与真实写链路。

## 6. 变更文件

本切片**无生产源码改动**：

- `scripts/p3-035-enterprise-follow-domain-draft.test.mjs`：7 例 node:test 静态断言——
  schema/迁移/契约/服务端/测试零命中、草案字段与表约束登记、401 与可见性口径、未验证变体保留、
  0059 迁移与企业关注路由未落地。
- `docs/execution/T-P5-035-enterprise-follow-domain-draft.md`：本草案文档。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-035-enterprise-follow-domain-draft.test.mjs` | 0 | 7/7 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 130 例通过（本切片未改） |
| api 离线 portal 套件 | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/portal-auth.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 5 文件 / 52 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 全量通过（本切片 +7） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- 企业主页「+ 关注 / 已关注」按钮与 `followersCount` 展示待后端企业域与关注契约落地后承接。
- `/dashboard/following` 关注列表（用户 + 企业）页面草案；条目字段待目标列表证据。
- 用户类型关注需与企业关注分列设计；DELETE/POST 变体、body 形状待后端复核目标接口后再定前端封装。
