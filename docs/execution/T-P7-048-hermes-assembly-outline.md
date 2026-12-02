# T-P7-048 Hermes 两步装配落地页与 Soul 轮播证据草案（后端轮廓对齐）

- **任务**：T-P7-048（record `reczz28dTVzD8ngy`），阶段 P7 SOUL/Hermes；本切片只做
  PLATFORM 后端只读核对。
- **状态**：目标 `activity/20260415` 本机**无端点、无表、无契约**；组合推荐游客 401，
  登录后正文未留存。仅登记落地页公开口径、两步流程、轮播字段轮廓与登录边界证据。
  **无生产源码改动**，不新增迁移/端点、不实现 combinations/draw-state、不触发安装/保存/
  盲盒写链路。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA / DOM / W06-W07 只读快照，未回放）

### 1.1 目标端点

- `GET /api/v1/activity/20260415/combinations?page=1&pageSize=1`：游客观察 **401**，
  响应体 `{"error":"unauthorized"}`；登录浏览器路径状态 ok，但**响应正文未留存**，推荐
  组合信封与字段不可反推。
- `GET /api/v1/activity/20260415/draw-state`：观察 ok；**响应正文未留存**，剩余抽取次数、
  计数周期与归属字段不可反推。
- 技能包选择页另见 `GET /api/v1/skillsets?page=1&pageSize=200`；属专家包目录，不在本切片
  装配落地页范围内。

### 1.2 落地页公开口径与两步流程（n11 / S07e）

- Hero 标题：「组装你的」+ Hermes Agent 标识；副标题「以灵魂塑造独特个性，用技能解锁多元
  能力，打造只属于你的 AI 搭子（可无缝适配 Hermes、OpenClaw 等多款智能体平台）」。
- 两步流程：**1 选择 Soul → 2 选择技能包**；落地页停在第 1 步，底部主按钮「**下一步：
  选择技能包**」。
- 提示条文案：「**16 种 Soul 人设**，定义 AI 的说话方式与思考逻辑。**每日 3 次盲盒抽取**，
  解锁你专属 AI 搭子的独特灵魂。」；按钮「速查！你的 AI 搭子「人格出厂设定」」跳转测试页。
- 落地页本身公开可浏览；组合推荐（combinations）按登录后视角调用，游客 401。

### 1.3 Soul 轮播字段轮廓（n11 DOM）

- 轮播控件：**上一页 / 下一页**；首屏左侧「上一页」为 disabled。
- 卡片可见字段：**代号・名称**（样本 `YYDS・神人`、`MIAO・喵之人`、`MUM・妈妈`）、
  **人格短评**（如「狂拽自信天花板，主打一个"局势越乱，我越神"！」）、封面图、
  「**人设解读**」入口；后排卡片为灰色占位，文案未加载。
- 抽取控件：「**抽取Soul卡（0/3）**」，次数状态来自 draw-state；W07 抽取被宿主确认等待
  超时阻断，未发抽取请求，盲盒归属与剩余计数**未验证**。

### 1.4 16 种 Soul 说明文案

- 数量口径：16 种 Soul 人设；完整代号/名称/短评清单与详情字段归 T-P7-046/047，本切片不
  重复登记卡片正文，不补全未加载占位卡。

## 2. 本机对照

### 2.1 既有闸门（不同业务，仅作参照）

- 周榜读链路 `GET /internal/portal/apps-hunt` 匿名 `@OptionalAuth()`；投票写链路
  `POST /internal/portal/apps-hunt/votes` `@CurrentActor()` 登录闸门。
- 该口径只证明本机既有「匿名可读 / 登录后写」模式；combinations 是**登录后读**边界，与
  既有匿名列表不同构，不直接套用装饰器结论。

### 2.2 Hermes 装配零现状

- 控制器/服务/仓储：零 `hermes`、`activity`、`soul`、`combinations`、`draw-state`、
  `persona` 路由与方法。
- 契约层：无 Hermes/活动域 DTO 或类型。
- 数据库 schema：无组合推荐表、无盲盒抽取记录表、无活动期次列。
- 迁移：0001–0058 无活动域迁移。
- 既有专家包（skillset）目录与 Hermes 组合推荐不是同一数据面；不互相冒充。

## 3. 草案端点与口径（无数据面，不落地）

### 3.1 草案端点（待契约排期，本轮不创建）

- `GET /internal/portal/activity/20260415/combinations`：登录后推荐组合；匿名 401；信封、
  分页参数与推荐字段留白待证据。
- `GET /internal/portal/activity/20260415/draw-state`：抽取次数状态；字段与计数周期留白。
- 抽取、保存组合、安装专家包等写链路不建路由；活动日期段 `20260415` 是路径标识，不登记
  为永久配置。

### 3.2 口径登记

- 两步流程与轮播字段是页面控件轮廓；后端 Soul 卡片目录、详情解读、组合推荐排序规则未
  验证。
- 「每日 3 次」是页面说明文案；计数周期（自然日/活动期）、清零规则、跨设备归属未验证。
- 轮播占位卡未加载出正文，不据可见 3 张反推其余 13 张短评；16 种清单以 Soul 广场证据为准。
- 游客 401 仅证明 combinations 需要登录；落地页其余公开区块的匿名可访问性未逐项回放。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| combinations 登录后响应信封 | 正文未留存 | 结构不补造 |
| 推荐组合字段与排序规则 | 未取得 | 不投影推荐结果 |
| draw-state 响应字段 | 正文未留存 | 剩余次数/周期字段留白 |
| 16 Soul 完整清单与详情 | 部分可见 | 归 046/047，不补占位卡 |
| 人设解读抽屉/详情正文 | 未展开 | 字段待证据 |
| 抽取次数归属与清零规则 | W07 阻断 | 不建抽取/计数路由 |
| 技能包勾选/保存/安装闭环 | 未触发 | 不补写链路 |
| 落地页公开 vs 推荐登录切分 | 仅 combinations 见 401 | 不推断其他接口权限 |
| 活动日期段有效期 | 路径内标识 | 不当永久配置 |
| 其他账号/设备抽取视角 | 未申请第二账号 | 不推断 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实抽取/保存/安装写链路与
  `.real.e2e-spec.ts` / 集成测试。
- 不新增组合/盲盒/活动表或 combinations/draw-state 路由；不把专家包目录冒充推荐组合。
- 不投影无本机来源的 Soul 短评、推荐包、抽取次数或人格解读；不把 W07 阻断当抽取已消耗。
- 不把页面文案「每日 3 次」当后端计数规则已验证；不触发宿主安装/保存动作。

## 6. 变更文件

本切片**无生产源码改动、无 server 单测追加**（本机无活动域数据面）：

- `scripts/p3-048-hermes-assembly-outline.test.mjs`：静态断言——Hermes/活动域零路由/契约/
  表/迁移；本机既有闸门仅作参照；文档标记齐全。
- `docs/execution/T-P7-048-hermes-assembly-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-048-hermes-assembly-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 141 例通过（本切片未改） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 232 例全量通过（229 +3） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实抽取/保存/
安装写链路与 `.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- Hermes 落地页草案可先呈现 Hero 文案、两步步骤条与「下一步：选择技能包」控件；第 2 步
  技能包选择页待专家包目录与推荐契约。
- Soul 轮播可先渲染代号・名称/短评/人设解读入口与翻页控件；占位卡不虚构短评，完整 16 卡
  清单待 Soul 广场证据（046/047）。
- combinations 推荐与 draw-state 次数状态待后端登录后契约；抽取/保存/安装本轮不实现写链路。
