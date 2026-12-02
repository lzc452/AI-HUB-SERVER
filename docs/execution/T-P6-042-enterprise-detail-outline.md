# T-P6-042 企业主页资料/发布者档案/成员技能证据草案（后端轮廓对齐）

- **任务**：T-P6-042（record `reczz28dTVwQ4KHD`），阶段 P6 企业扩展与大赛，主维度为前端；
  本切片只做 PLATFORM 后端只读核对。
- **状态**：本机部门详情 `GET /internal/portal/departments/:departmentId` 的资料投影、负责人/成员
  metadata、应用列表可见性、匿名可读与 404 口径已核对；目标企业主页 / publisher-profiles /
  成员技能端点本机**无模型、无路由**，仅按 REA n5 快照登记字段与端点草案。**无生产源码改动**，
  不新增迁移、不虚构统计、不纳入第三方联系方式、不写库。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA n5 只读快照，未回放）

### 1.1 三段端点

| 段 | 请求 | 快照 | 信封 |
| --- | --- | --- | --- |
| 企业主页 | `GET /api/v1/enterprises/{org}` | 单条资料对象 | 对象直出，无列表信封 |
| 发布者档案 | `GET /api/v1/enterprises/{org}/publisher-profiles` | items 1，total 1 | `{items, total}` |
| 成员技能 | `GET /api/v1/enterprises/{org}/skills?sort=downloads&page=1&pageSize=12` | items 12，total 843 | `{items, page, pageSize, total}` |

### 1.2 企业主页 13 资料字段

`description`（可空，含第三方联系方式的样本文案**不入证据**）、`enterpriseFullName`、
`enterpriseShortName`、`followed`、`followersCount`、`industryTags`（tagKey 数组）、
`isFeatured`、`logoUrl`、`name`、`orgId`、`publishedSkillCount`、`totalDownloads`、
`totalStars`。

- `followed` / `followersCount` 属 035 关注域草案，本切片不落地写链路。
- `publishedSkillCount`、`totalDownloads`、`totalStars` 在本机无统计来源，**不投影、不造假数**。
- `isFeatured` 精选标记口径待后端证据。

### 1.3 发布者档案条目字段

`displayName`、`isDefault`、`logoUrl`（可为空串）、`publishedSkillCount`；信封 `{items, total}`。

### 1.4 成员技能条目字段

`createdAt`（epoch 毫秒时间戳）、`description`、`descriptionZh`、`displayName`、`downloads`、
`iconUrl`、`namespace{canonicalName, displayName, handle, publicSlug}`、`slug`、`stars`；
信封 `{items, page, pageSize, total}`；查询参数 `sort=downloads`、`page`、`pageSize`。

## 2. 本机部门详情对照（现有数据面）

### 2.1 端点与匿名可读

`GET /internal/portal/departments/:departmentId`：`@OptionalAuth()`，匿名以 `null` actor 进入；
不强制登录。服务层并发取部门资料与该部门可见应用，资料不存在抛
`PORTAL_DEPARTMENT_NOT_FOUND`（控制器按 `NOT_FOUND` 包装 404，不泄露存在性）。

### 2.2 资料投影（本机 DTO，非目标企业卡片）

`departmentId`、`name`、`description`、`metadata`；应用列表 `applications` 平铺在详情对象上。

metadata 内前端读取的可选字段：`leader`（负责人，字符串）、`members`（成员数组，条目
`{employeeId, displayName, role}`）、`memberCount`（数字）、`logoUrl`（字符串）。成员条目由前端
按 `employeeId / displayName / role` 三字段校验过滤；缺字段的成员被丢弃。

### 2.3 应用列表可见性与排序

- 仅 `a.status = 'published'`，受众判定复用 `audienceVisibilityCondition`（与全局列表同一口径）。
- 排序 `favorite_count desc, a.updated_at desc`，`limit 48`；**无分页信封**，返回数组。
- 空列表原样回传；前端渲染无应用空态文案。

### 2.4 域边界：部门详情 ≠ 企业主页

本机部门是内部组织（`local` / `dingtalk` 同步），资料存于 `portal_department_profiles`；
目标 `orgId`（`org-<ID>`）企业实体在本机无表、无映射证据，不臆造关联键。

## 3. 企业域草案（无数据面，不落地）

### 3.1 零现状核对

- 数据库 schema：无企业实体表、无发布者档案表、无企业技能关联投影表；`external_org_id` 属
  SSO 同步配置，不是企业实体。
- 服务/控制器/契约：零 `enterprises`、`publisher-profiles`、企业技能路由与类型。
- 迁移：0001–0058 无企业/档案/企业技能迁移。

### 3.2 草案端点（待数据面排期，本轮不创建）

- `GET /internal/portal/enterprises/:orgId`：企业资料直出对象。
- `GET /internal/portal/enterprises/:orgId/publisher-profiles`：`{items, total}`。
- `GET /internal/portal/enterprises/:orgId/skills?sort=&page=&pageSize=`：成员技能分页信封。
- 路径形态对齐目标快照；本机前缀以既有 `/internal/portal` 为准。

### 3.3 草案字段口径

- 企业资料键见 1.2；关注态引用 035 关注关系表；统计计数待聚合口径证据后再实现。
- 档案条目键见 1.3；`isDefault` 默认档案标记口径待证据。
- 成员技能条目键见 1.4；`createdAt` 为 epoch 毫秒，与本机资源时间戳（ISO 字符串）类型不同，
  落地时需显式换算。
- 排序枚举（`downloads` / 收藏量 / 最近上新）本机未验证，草案不补排序分支。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| `orgId` 本机映射实体 | 本机无企业表 | 关联键待后端证据 |
| 企业表 / 档案表 / 企业技能表迁移 | 无证据 | 只登记草案，不建迁移 |
| 统计 Skills 数 / 粉丝数 / 下载量 / 收藏数 | 本机无聚合来源 | 不投影、不造假数 |
| 成员技能排序枚举与口径 | 仅见 `sort=downloads` 一例 | 其余排序留白 |
| 发布者档案与企业主体关系 | 样本仅 1 条默认档案 | 多档案/非默认档案未覆盖 |
| 企业简介第三方联系方式 | 样本含微信号 | 不入证据、不投影 |
| 企业关注往返 | 035 草案域 | 不重复真实往返 |
| 其余企业样本字段 | 未覆盖 | 保留，不跨样本推断 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实写链路与 `.real.e2e-spec.ts` / 集成测试。
- 不新增企业/档案/企业技能表路由；不把部门详情改成企业主页契约。
- 不投影无本机来源的下载/技能/收藏/粉丝计数；不把样本简介中的联系方式纳入字段或文案。
- 匿名可读企业公开资料为目标口径；关注态、精选标记可见性待后续切片复核。

## 6. 变更文件

本切片**无生产源码改动**：

- `packages/server/src/portal/portal.service.test.ts`：+2 例——部门详情并发委托资料与可见应用、
  metadata 原样回传；资料不存在抛 `PORTAL_DEPARTMENT_NOT_FOUND`。
- `scripts/p3-042-enterprise-detail-outline.test.mjs`：静态断言——详情路由匿名委托、资料 active
  过滤与 null 回退、应用 published + 受众可见性 + 排序限额、企业主页/档案/技能零数据面、文档标记。
- `docs/execution/T-P6-042-enterprise-detail-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-042-enterprise-detail-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 139 例通过（137 +2） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 214 例全量通过（208 +6） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- 企业主页三段（资料 / 发布者档案 / 成员技能）页面草案待后端读模型契约先行；字段以后端投影为准，
  未验证排序与多档案样本留白。
- 部门详情页维持现状：负责人/成员/资料来自 metadata，应用列表不接分页；不与企业主页混用。
- 下载量、技能数、收藏数、粉丝数统计控件在后端聚合口径明确前不展示假数；企业简介联系方式不回显。
