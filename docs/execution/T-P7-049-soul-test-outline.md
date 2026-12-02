# T-P7-049 SOUL 性格测试题目结构证据草案（后端轮廓对齐）

- **任务**：T-P7-049（record `reczz28dTVzD9ib5`），阶段 P7 SOUL/Hermes；本切片只做
  PLATFORM 后端只读核对。
- **状态**：目标 `activity/20260415/souls` 本机**无端点、无表、无契约**；W06 提交请求
  返回 ok，但**服务端持久化未验证**。仅登记题量/进度/选项/结果页轮廓与登录边界证据。
  **无生产源码改动**，不新增迁移/端点、不实现 pick 写链路、不补全题库题面/选项/结果映射。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA / DOM / W06 只读快照，未回放）

### 1.1 目标端点

- `POST /api/v1/activity/20260415/souls/pick`：W06 提交最后一题后调用，请求状态 **ok**；
  提交答案体字段、响应信封与结果 persona 映射**未留存**。
- `GET /api/v1/activity/20260415/souls`：W06 状态 **ok**；SOUL 人格库列表正文未在本切片
  留存（16 张人设卡轮廓归 T-P7-046/047）。
- 进入测试页时另观察到 `GET /activity/20260415/combinations`、`/draw-state`；属装配/
  盲盒上下文拉取，不是答题提交接口。

### 1.2 题目结构轮廓（S07d + W06 pre_state）

- 进度：**1/15**，共 **15** 道题；首题为情境选择题。
- 「上一题」按钮初始 **disabled**；答题流程为单选推进。
- 每题 **3** 个选项（**A/B/C**）；末题选项为 **A–D**。
- 题面、选项文案、答案值**未留存**；W06 走 A 选项路径答完全部 15 题，答案值不落盘、不
  反推。

### 1.3 结果页轮廓（W06 post_state）

- 结果 persona：**YYDS・神人**；结果页含「SOUL 设定解读」「推荐原因」两段。
- 页面含「**查看 Soul** 信息」入口（跳转人格卡详情的入口轮廓；目标详情字段归 046/047）。
- 刷新后测试重置回 **1/15**；该观察仅说明页面状态回到首题，**不能**据此判定服务端持久化
  成功或失败。

### 1.4 登录边界（n7b 快照）

- 匿名访问 `/hermes/soul-test` 被登录闸门拦截：页面提示「请先登录后再进行 Soul 性格测试」
  + 登录按钮；测试页属登录后视角。匿名 401 响应正文未留存。

## 2. 本机对照

### 2.1 既有登录闸门（不同业务，仅作参照）

- 周榜读链路 `GET /internal/portal/apps-hunt` 匿名 `@OptionalAuth()`；投票写链路
  `POST /internal/portal/apps-hunt/votes` `@CurrentActor()` 登录闸门。
- 该闸门只证明本机既有「匿名可读 / 登录后写」口径；**不**等同 souls/pick 的鉴权与频次规则。

### 2.2 SOUL 测试零现状

- 控制器/服务/仓储：零 `soul`、`activity`、`souls/pick`、`draw-state`、`combinations`、
  `persona` 路由与方法。
- 契约层：无 SOUL/活动域 DTO 或类型。
- 数据库 schema：无答题结果表、无答案关系表、无 persona 映射列。
- 迁移：0001–0058 无活动域迁移。
- 既有周榜 `entries/votes` 是内部应用评选，不是 SOUL 答题结果；不冒充答题记录。

## 3. 草案端点与口径（无数据面，不落地）

### 3.1 草案端点（待契约排期，本轮不创建）

- `POST /internal/portal/activity/20260415/souls/pick`：登录后提交当次答题；请求体字段、
  响应信封、结果映射规则留白待证据。
- `GET /internal/portal/activity/20260415/souls`：人格库列表（字段轮廓归 046/047）。
- 答题结果持久化、重置/删除控件均不建路由；题库与 persona 映射不录入本机。

### 3.2 口径登记

- 15 题、3 选项、末题 A–D、上一题初始 disabled 是页面控件轮廓；后端题单结构、选项编码、
  上一题回退规则未验证。
- 「刷新重置 1/15」是前端观察；是否服务端已存结果、能否续答、是否跨设备保留，均未验证。
- YYDS・神人 是 W06 单次样本结果；16 种 persona 与答案→结果的映射规则未留存，不补全。
- 活动日期段 `20260415` 是路径内标识，不登记为永久环境配置。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| pick 请求体字段与答案编码 | 未留存 | DTO 不反推 |
| pick / souls 响应信封 | 未留存 | 结构留白 |
| 15 题题面与选项文案 | 未留存 | 题库不补全 |
| 答案 → persona 映射规则 | 未留存 | 映射表不录入 |
| 服务端答题结果持久化 | W06 未确认 | 不宣告已存/未存 |
| 刷新后服务端结果是否可读 | 未验证 | 不推断续答能力 |
| 结果重置/删除控件 | 页面未见 | 不建清理路由 |
| 匿名 401 响应正文 | 未留存 | 错误码不反推 |
| 答题频次/限流/重复提交约束 | 未观察 | 规则待后端契约 |
| 其他账号/设备视角 | 未申请第二账号 | 不推断 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实答题提交/抽取/保存写链路与
  `.real.e2e-spec.ts` / 集成测试。
- 不新增答题结果表或 souls/pick 路由；不把周榜条目冒充 SOUL 答题记录。
- 不投影无本机来源的题库内容、 persona 分布、答题计数；不把 W06 单次结果当通用映射。
- 不把刷新重置解读为持久化失败结论；不把页面控件状态当后端闸门已验证。

## 6. 变更文件

本切片**无生产源码改动、无 server 单测追加**（本机无活动域数据面）：

- `scripts/p3-049-soul-test-outline.test.mjs`：静态断言——SOUL/活动域零路由/契约/表/迁移；
  本机登录闸门仅作参照；文档标记齐全。
- `docs/execution/T-P7-049-soul-test-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-049-soul-test-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 141 例通过（本切片未改） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 229 例全量通过（226 +3） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实答题提交/
抽取/保存写链路与 `.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- SOUL 测试页草案可先呈现进度 1/15、单选推进、上一题初始 disabled、末题 A–D 的控件轮廓；
  题面/选项等待后端题库契约，不虚构 15 题内容。
- 结果页可先渲染「YYDS・神人」样本轮廓与「查看 Soul 信息」入口；设定解读/推荐原因正文与
  跳转详情字段待证据。
- 登录闸门按既有全局登录弹窗口径接入；pick 提交、结果持久化与重置/删除控件待后端契约，
  本轮不实现写链路。
