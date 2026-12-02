# T-P7-050 技能包选择页筛选与组合卡片证据草案（后端轮廓对齐）

- **任务**：T-P7-050（record `reczz28dTVzD5xqR`），阶段 P7 SOUL/Hermes；本切片只做
  PLATFORM 后端只读核对。
- **状态**：目标 `/skillsets`、`/combinations` 本机**无端点、无表、无契约**；选择页卡片
  字段可复用本机既有 `skill-packages` 专家包只读契约；组合保存接口与已存组合视图未观察，
  安装到本机 Agent 属禁止边界。**无生产源码改动**，不新增迁移/端点、不实现组合保存/安装。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（S07e / W08 只读快照，未回放）

### 1.1 目标端点

- `GET /api/v1/skillsets?page=1&pageSize=200`：技能包选择页目录；**响应正文未留存**，
  信封与字段不可反推。本机对应只读面为 `/internal/portal/skill-packages`，但两者**不等同**：
  不把 `skillsets` 当本机已有端点，仅复用专家包读模型字段轮廓。
- `GET /api/v1/activity/20260415/combinations`：Hermes 组合推荐/已存组合视图；游客 401，
  登录后正文未留存（见 048 边界）；本机零命中。
- 成员技能详情走既有技能详情链接；组合保存请求体与保存端点未观察到。

### 1.2 筛选与搜索轮廓（S07e / W08）

- 行业筛选清单（页面文案轮廓）：**全部 / 金融 / 科技 / 设计 / 营销 / 法律 / 学术 / 教育 /
  人力 / 电商 / 玄学**。该清单为 Hermes 选择页专用，**不等同**本机技能目录 13 个通用分类；
  映射关系未验证。
- 搜索框占位：「搜索技能包名称、描述」。
- 筛选/搜索在目标站如何作用于 `skillsets` 目录，后端参数名与枚举值未留存。

### 1.3 组合卡片字段轮廓

- 卡片：**复选框** + 专家包名（链接 `/hermes/skill/<slug>`）、**简介**、成员技能链接
  （`/skills/<ns>/<slug>`）、溢出标记「**+ N**」。
- 成员卡片可点击跳转单个技能详情；成员技能可见性以本机既有 `published` 约束为参照。
- 复选框勾选状态、可勾选数量上限、成员与包的归属关系未取得后端证据。

### 1.4 W08 停止点

- 仅浏览选择页：行业筛选、搜索、按包复选框；未保存组合、未安装。
- 末步「确定并前往安装」指向本机 Agent 安装，属禁止边界，确认按钮未点击；安装链路不实现。

## 2. 本机对照（既有专家包只读契约，T-P3-027）

### 2.1 可复用读模型

- `GET /internal/portal/skill-packages`：`@OptionalAuth()` 匿名可读；查询 `q`/`query`、
  `sortBy`（`latest | updated_at | name`）、`page`、`pageSize`。
- 列表条目（`PortalSkillPackageSummary`）：`packageId`、`packageSlug`、`name`、`summary`、
  `ownerEmployeeId`、`ownerName`、`skillCount`。
- `GET /internal/portal/skill-packages/:packageSlug`：详情含 `skills` 成员数组；成员
  （`PortalSkillPackageMember`）：`skillId`、`skillSlug`、`name`、`summary`、
  `ownerEmployeeId`、`ownerName`；成员仅 `published` 可见。
- 批量技能只读：`POST /internal/portal/skills/batch`（`@OptionalAuth()`），按技能
  resourceId 批量读取，不落请求体、不写库。

### 2.2 复用边界与缺口

- 专家包表**只有** name/summary/owner/status/时间列；**无收藏/下载/评分/分类列**，目标页
  行业筛选不能映射到本机包查询参数。
- 包列表排序白名单仅名称与更新时间；目标页排序/筛选语义未验证。
- 组合域零现状：控制器/服务/仓储/契约/schema/迁移均无 `combinations`、`skillsets`、
  `hermes`、`matchedSoul`、`20260415`。
- 既有专家包目录不是 Hermes 推荐组合；不互相冒充。

## 3. 草案端点与口径（无数据面，不落地）

### 3.1 草案端点（待契约排期，本轮不创建）

- `GET /internal/portal/activity/20260415/combinations`：登录后推荐/已存组合；信封、勾选
  状态与归属字段留白。
- `GET /internal/portal/skillsets`：目标技能包目录；字段以本机 `skill-packages` 为参照草案，
  不声明端点已存在。
- 组合保存、删除、安装到本机 Agent 均不建路由；不写入活动/组合表。

### 3.2 口径登记

- 复选框、`+ N` 溢出、成员链接是页面控件轮廓；后端勾选集合、数量上限、成员溢出口径待证据。
- 11 项行业筛选为页面文案；本机包无分类列，筛选实现待后端契约，不擅自接通用目录分类。
- 「成员链接可跳详情」对应本机技能详情只读链路；组合卡片中的包链接 `/hermes/skill/<slug>`
  归属 Hermes 域，与专家包详情路由的对应关系未验证。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| skillsets 响应信封与字段 | 正文未留存 | 结构不补造 |
| combinations 推荐/已存组合正文 | 未取得 | 不投影推荐结果 |
| 组合保存接口与请求体 | 未观察 | 不建保存路由 |
| 已存组合视图 | 未观察 | 不补已勾选状态 |
| 11 项行业筛选枚举与参数 | 页面文案 | 枚举值待证据 |
| 搜索参数名与匹配范围 | 占位文案 | 参照本机 `q` 草案，不套用 |
| 复选数量上限与归属 | 未取得 | 规则待后端契约 |
| 成员溢出 `+ N` 口径 | 页面轮廓 | 数量计算不实现 |
| `/hermes/skill/<slug>` 与包详情对应 | 未验证 | 链接映射待证据 |
| 安装到本机 Agent | W08 禁止边界 | 不实现安装链路 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实组合保存/安装写链路与
  `.real.e2e-spec.ts` / 集成测试。
- 不新增组合/技能包域表或 combinations/skillsets 路由；不把专家包目录冒充 Hermes 推荐组合。
- 不投影无本机来源的行业清单枚举、勾选状态、推荐包或成员溢出数；不把 W08 未保存当已保存。
- 不触发宿主安装/Agent 写入动作；不把页面筛选文案当后端分类已落地。

## 6. 变更文件

本切片**无生产源码改动、无 server 单测追加**（活动组合域本机无数据面；专家包只读契约已在
T-P3-027 覆盖）：

- `scripts/p3-050-skill-package-selection-outline.test.mjs`：静态断言——组合/技能包选择域
  零路由/契约/表/迁移；专家包只读字段复用边界；文档标记齐全。
- `docs/execution/T-P7-050-skill-package-selection-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-050-skill-package-selection-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 141 例通过（本切片未改） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 235 例全量通过（232 +3） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实组合保存/
安装写链路与 `.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- 选择页草案可先渲染行业筛选条、搜索框与卡片轮廓；筛选项按页面文案保留，不接通用目录分类。
- 卡片复选框、包名链接、简介、成员技能链接与 `+ N` 溢出可先呈现；成员链接跳既有技能详情，
  包详情链接待 Hermes 域契约。
- 组合保存、已存组合回显与安装按钮待后端契约；本轮不实现保存/安装写链路。
