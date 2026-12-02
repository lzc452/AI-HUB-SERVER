# T-P3-028 活动精选专区批量读取对齐后端基线（进行中，等待前端）

- **任务**：T-P3-028（record `reczz28dTVrBEdwC`）
- **状态**：本机无专区/活动数据模型与入口；精选成员复用 027 已落地的
  `POST skills/batch` 只读契约。三专区仅 CSR 壳证据，不造字段、不造下线规则。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/skillsets` 类目录在精选页的成员装载（REA n15 实际捕获
    `GET /api/skills?page=1&pageSize=24`）。
  - `POST /api/v1/skills/batch`（featured 样本 `count=10, missing=[]`）。
  - 专区路径：`/areas/featured`、`/areas/618`、`/areas/gaokao`、`/areas/miniprogram`。
- 本机落点（公开只读，匿名可访问）：
  - `POST /internal/portal/skills/batch`（027 落地，本轮复用，不改契约）。
  - 本机**无**专区列表/详情端点，无专区成员 id 来源表；专区榜单的成员 id 集合
    在本机读模型中无对应装配入口。
- 链路：`PortalController.batchSkills` → `PortalService.batchSkills` →
  `KyselyPortalRepository.findResourceById(actor, "skill", id)`。

## 2. 证据对照

### 2.1 已有证据，进入本轮对齐

| 证据 | 结论 | 处理 |
| --- | --- | --- |
| batch 响应信封 `{count, items[], missing[]}` | 027 已落地本机只读契约 | 复用；本轮补专区成员链接字段与匿名边界定向测试 |
| 成员详情链接 | 本机条目投影 `resourceId` / `ownerEmployeeId` / `slug` | 前端按 `ownerEmployeeId + slug` 自映射技能详情 href |
| 未命中/不可见 | 解析为 `null` 进 `missing`，不抛 404 | 边界沿用 027 契约 |
| 匿名访问 | `@OptionalAuth()`，`actor ?? null` | 专区成员读取不要求登录 |

### 2.2 无本机证据，不补字段与规则

| 目标侧/台账轮廓 | 证据结论 | 处理 |
| --- | --- | --- |
| 专区成员 id 来源（专区→成员集合） | REA n15 仅捕获通用技能列表与 batch；无专区成员表/接口 | 本机不新增专区读模型；成员 id 集合来源待后续契约 |
| 嵌套 `owner.handle` / `skill.slug` / `latestVersion` / `securityReports` | 目标 batch 条目为嵌套结构；本机条目为扁平 `PortalResourceItem` | 不构造嵌套 owner/skill/版本/安全报告；`handle` 对应本机 `ownerEmployeeId`，差异登记前端适配 |
| 618 / gaokao / miniprogram 三专区正文 | p0_shells HTML 约 7.4KB、`#app` 空挂载；craft 结果停在 `about:blank`、503 控制台 | 仅登记推断轮廓，不实现专区卡片字段、横幅、期次文案 |
| 活动下线/换期规则 | 台账备注「活动期结束后是否下线未验证」；专区链路无 status/offline/end/expire 字段 | 不编造下线规则、有效期列或排期字段 |
| 专区收藏/下载/评分 | 无专区表与计数列 | 不补；沿用 native 条目既有投影 |

### 2.3 壳扫描证据

- `p0_shells/sweep_index.tsv`：四个 `/areas/*` 路径均返回 `200`，正文标题为通用
  SkillHub 壳页，专区内容由前端 CSR 挂载，服务端无专区正文。
- craft `areas-618` / `areas-gaokao` / `areas-miniprogram` 结果：
  `Ran N of N scripted step(s) on about:blank`，网络无正文接口；
  `areas-featured` 控制台两条 `503 Service Unavailable`。

## 3. 可见性与鉴权边界

- 批量只读端点沿用 027：匿名 `null` actor 委托；未命中/未发布/不可见技能进
  `missing`；不触发会话解析。
- 本切片不新增专区写链路、发布/审核、收藏/投票、行为记录；不持久化 batch 请求体。
- 专区卡片的登录态动作（收藏/下载/投票）不在本轮范围。

## 4. 边界与禁区

- 不新增专区/活动/促销表与端点；不构造嵌套 `owner/skill/latestVersion/securityReports`。
- 不补 618/gaokao/miniprogram 正文字段、横幅、期次、下线时间；不把 inferred 轮廓
  当已观察正文。
- 不新增迁移、权限码、环境变量；不接真实数据装配。
- 前端专区区块组件属 `AI-HUB-PORTAL` 仓库范围，本轮只读核对、未改动。

## 5. 变更文件

本切片**无生产源码改动**（批量只读契约由 027 提交 `6d1124f` 落地），仅补定向测试、
证据脚本与执行文档：

- `packages/server/src/portal/portal.service.test.ts`：新增 1 例——批量成员保留
  `resourceId/ownerEmployeeId/slug` 链接字段，未命中进 `missing`。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：新增 1 例——匿名批量命中成员保留
  owner/slug/resourceId 供专区卡片链接；batch 桩补充可见成员投影；会话解析保持 0。
- `scripts/p3-028-featured-area-batch-baseline.test.mjs`：无专区路由/表与下线规则字段、
  批量只读契约复用、条目链接字段白名单、测试锚点共 4 例静态断言。
- `docs/execution/T-P3-028-featured-area-batch.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-028-featured-area-batch-baseline.test.mjs` | 0 | 4/4 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 158 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 43 例通过（anonymous 33 例） |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 14 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 132/132 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 7. 未验证项与缺口登记

- 专区成员 id 集合的后端来源无证据；当前 batch 只解决「给定 id 集合批量解析可见技能」，
  不解决「专区如何圈定成员」。
- 目标 batch 条目嵌套结构（`owner.handle`、`skill.slug`、`latestVersion`、
  `securityReports`）与本机扁平投影的字段映射，待目标契约复核后在前端适配层处理。
- 618/gaokao/miniprogram 三专区正文、横幅、期次与下线规则：壳证据之外无观察，保留缺口。
- 活动期结束后是否下线、换期文案、专区排序：台账标注未验证，本轮不实现。
- 未对接真实 PostgreSQL；专区与成员在真实库的装配情况未在离线环境验证。
- 目标 `/api/v1/skills/batch` 请求体未留存（REA `request_body: false`）；
  本机 `ids` 草案沿用 027 结论，待真实请求样例复核。
- 前端专区区块组件、卡片链接、空态/下线态渲染属 `AI-HUB-PORTAL` 仓库范围，
  配套前端调整由主控另行排期。
