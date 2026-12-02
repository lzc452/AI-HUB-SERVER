# T-P3-023 TRACE 五维评测轮廓与空态后端基线（无后端来源，进行中，等待前端）

- **任务**：T-P3-023（record `reczz28dTVoVd2I6`）
- **状态**：本机无评测读模型/表/契约/端点，裁决**不实现**公开只读评测接口；五维分数、评语、综合评级与雷达图均无后端来源，本轮只落证据脚本与 404 边界用例。前端评测 Tab 与空态渲染属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机裁决

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/skills/<slug>/evaluation?namespace=`
  - 目标条目：五维 T 可信任度 / R 可靠性 / A 适用性 / C 规范性 / E 有效性
    分数（含小数）、`reason` / `userReason`、`summary` / `userSummary`、
    综合 4.7/5.0 样本；数据为"新评测表草案（迁移编号从 0059 起约定）"。
- 验收口径：五维分数与综合评级按 evaluation 字段渲染；维度命名以接口为准；
  无数据留空态；**不伪造评分通过**。
- 本机裁决：审计后端全部数据层、契约层、Portal 读链路与投影类型，**未发现**
  评测表、迁移、DTO、端点或五维字段。按"有证据才实现"纪律，本轮不新增生产
  代码，不编造五维分数、评语、综合评级或评测报告。

## 2. 本机证据审计（只读核对）

### 2.1 表与迁移

- `packages/database/src/migrations`：56 个迁移文件（编号 0001–0058，存在跳号），
  无 `evaluation` 表，无五维分数列（`trust_score` / `reliability_score` /
  `applicability_score` / `compliance_score` / `effectiveness_score` / `radar`）。
- `packages/database/src/schema.ts`：无 Evaluation 接口；唯一分数语义列为需求域
  `priority_score` 与 `data_compliance_risk`（需求优先级/合规风险），**不是**资源
  评测分数，Portal 读模型未复用。

### 2.2 契约层

- `packages/contracts/src`（排除 `.test.ts`）：analytics/application/catalog/demand/
  errors/identity/index/interaction/login/notification/outbox/pagination/permission/
  problem-details 各模块无 Evaluation DTO/类型；`TrustLabel` 是目录信任标签、
  `traceId` 是可观测追踪 ID，均非 TRACE 评测。

### 2.3 端点与读链路

- `portal.controller.ts`：34 条既有路由（home/apps/skills/plugins/mcps/skills/
  files/skills/file/categories/dashboard 系列/favorite/comments/versions/departments/
  skill-packages/apps-hunt/docs），无 evaluation 路由。
- `portal.service.ts` / `portal.repository.ts`：无 `listEvaluation` /
  `getEvaluation` 方法，无评测表查询。
- `portal.types.ts`：无五维分数、评语、雷达或综合评级投影字段。

### 2.4 安全状态边界（不冒充评测）

- 仓储 1501–1544 行 `securityStatus` 仅由版本/资产 `scanStatus` 聚合为
  `unknown / passed / pending / failed`，写入 `metadata.securityStatus`。
- 该状态是扫描结果，**不等同** TRACE 五维评测；不得把扫描报告、
  validation-checks、ClamAV 或 latestSecurityReport 当五维分数或综合评级。

### 2.5 前端只读核对（AI-HUB-PORTAL）

- `src` 目录对 `evaluation / radar / 五维 / 评测 / trust / reliability /
  applicability / compliance / effectiveness` 关键词 0 命中；
  `src/apis/API-INTEGRATION-REPORT.md` 无评测端点行（仅 118 行 files
  scanStatus 条目）。前端当前无评测 Tab 消费，本轮未改动。

## 3. 可见性与边界

- 未注册的 `/evaluation` 子路径由 Nest 直接回 404 ProblemDetails，不触达
  service/仓储；匿名访问行为与其他未注册子端点一致。
- 本轮不新增任何鉴权/权限码、不接真实数据装配、不绕过资源可见性。
- `namespace`：无列证据，未登记参数。

## 4. 禁区

- 不编造五维分数、小数评分、`reason/userReason`、`summary/userSummary`、
  综合评级、雷达图坐标或评测报告列表。
- 不把 `securityStatus` / 扫描状态 / 需求域 `priority_score` /
  `dataComplianceRisk` 冒充为评测分数。
- 不新增发布、评分生成、审核、回滚等写链路；评分模型与生成机制属目标未验证，
  不纳入本轮。
- 不触达下载/安装/收藏/评论/行为记录等链路；不回填未观察目录语义。

## 5. 变更文件

本切片**无生产源码改动**，仅测试、证据脚本与执行文档：

- `apps/api/test/portal-anonymous.e2e-spec.ts`：新增 1 例边界用例——
  `GET /internal/portal/skill/S-1/evaluation` 未注册，返回 404；Portal 替身桩
  未加 evaluation 方法（未注册路由不触达 service）。
- `scripts/p3-023-evaluation-evidence-baseline.test.mjs`：6 例 node:test 静态
  断言——控制器/服务/仓储无评测端点与方法；契约无评测 DTO 与五维字段；数据库
  无评测表/迁移/分数列；Portal 投影不含评测字段；安全扫描状态聚合块不混入
  评测字段；e2e 含未注册评测端点 404 锚点。
- `docs/execution/T-P3-023-evaluation-evidence-baseline.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-023-evaluation-evidence-baseline.test.mjs` | 0 | 6/6 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 141 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 35 例通过（anonymous 25 例） |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 107/107 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 7. 未验证项与缺口登记

- 评测表/契约：台账标注为"新评测表草案（迁移编号从 0059 起约定）"，本机尚未
  落地；五维定义、维度命名、小数精度、综合评级口径以后续接口契约为准。
- `userReason` 展示逻辑、评分更新时间口径、雷达图坐标解析：目标未验证，本轮
  不登记字段与渲染规则。
- 评分模型与生成机制：属目标未验证范围，不纳入本轮后端实现。
- 目标 `/api/v1/.../evaluation` 响应正文未在会话外读取；空态文案与字段名待
  契约就绪后对齐。
- 未对接真实 PostgreSQL；评测样本数据、评分归属在真实库的装配未在离线环境
  验证。
- 前端评测 Tab、五维雷达图、综合评级与空态渲染属 `AI-HUB-PORTAL` 仓库范围，
  本轮只读核对、未改动；配套前端调整由主控另行排期。
