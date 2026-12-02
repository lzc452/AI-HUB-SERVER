# T-P6-041 企业专区四段与行业标签证据/草案（后端轮廓对齐）

- **任务**：T-P6-041（record `reczz28dTVwQ2xZg`），阶段 P6 企业扩展与大赛，主维度为前端；
  本切片只做 PLATFORM 后端只读核对。
- **状态**：本机「部门中心」`/internal/portal/departments` 匿名可读、空态与可见性口径已核对；
  目标「企业专区」四段（featured / latest / hot-skills / industry-tags）本机**无模型、无端点**，
  仅按 REA 快照登记端点/字段/标签草案。**无生产源码改动**，不新增迁移、不虚构企业数据、
  不投影下载统计、不写库。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 与 REA 证据只读核对。

## 1. 目标证据（REA 只读快照，未回放）

### 1.1 四段端点与信封

| 段 | 请求 | 快照 | 信封 |
| --- | --- | --- | --- |
| 精选企业 featured | `GET /api/v1/enterprises/featured?pageSize=5` | items 5，total 7 | `{items, page, pageSize, total}` |
| 最新入驻 latest | `GET /api/v1/enterprises/latest?pageSize=6` | `ok` 但**响应正文未留存**（partial） | 形状不可反推，字段留白 |
| 热门技能 hot-skills | `GET /api/v1/enterprises/hot-skills?pageSize=6` | items，total 89002 | 条目行见 1.3 |
| 行业标签 industry-tags | `GET /api/v1/enterprises/industry-tags` | items 12 | **无分页信封**，仅 `{items}` |
| 企业列表 | `GET /api/v1/enterprises?sort=downloads&page=1&pageSize=18` | items 18，total 2205 | `{items, page, pageSize, total}` |

### 1.2 企业卡片字段（featured / 列表 / 详情同源）

`description`（可空）、`enterpriseFullName`、`enterpriseShortName`、
`industryTags`（tagKey 字符串数组，可为空数组）、`logoUrl`、`name`、`orgId`、
`publishedSkillCount`、`totalDownloads`。

企业详情另含 `followed`、`followersCount`、`isFeatured`、`totalStars`：关注态属 035 草案域，
不在本切片落地；`totalStars` 收藏统计口径待后端证据。

### 1.3 hot-skills 条目字段

`displayName`、`downloads`、`enterpriseFullName`、`enterpriseShortName`、`iconUrl`、
`namespace{canonicalName, displayName, handle, publicSlug}`、`orgId`、`orgLogoUrl`、
`orgName`、`slug`。

### 1.4 12 个行业标签（静态字典草案）

| sortOrder | tagKey | displayNameZh | displayNameEn |
| --- | --- | --- | --- |
| 1 | `internet_tech` | 互联网/科技 | Internet & Tech |
| 2 | `finance` | 金融 | Finance |
| 3 | `healthcare` | 医疗健康 | Healthcare |
| 4 | `retail_ecommerce` | 零售/电商 | Retail & E-commerce |
| 5 | `education` | 教育 | Education |
| 6 | `enterprise_service` | 企业服务 | Enterprise Service |
| 7 | `industry` | 工业制造 | Industry |
| 8 | `government` | 政府/公共 | Government |
| 9 | `media_telecom` | 媒体/通信 | Media & Telecom |
| 10 | `professional_service` | 专业服务 | Professional Service |
| 11 | `open_source` | 开源社区 | Open Source |
| 12 | `other` | 其他 | Other |

标签字段：`tagKey`、`displayNameZh`、`displayNameEn`、`sortOrder`。

## 2. 本机部门中心对照（现有数据面）

### 2.1 端点与匿名可读

- `GET /internal/portal/departments`：`@OptionalAuth()`，匿名以 `null` actor 进入服务层；
  不强制登录。
- `GET /internal/portal/departments/:departmentId`：同为 `@OptionalAuth()` 匿名可读，
  返回部门资料 + 该部门可见已发布应用。
- 类级 `@Authenticated()` 由方法级 `@OptionalAuth()` 覆盖。

### 2.2 列表条目白名单（本机 DTO）

`departmentId`、`name`、`description`、`memberCount`、`applicationCount`。

- `memberCount` 来自 `department_memberships` 子查询计数。
- `applicationCount` 走 `audienceVisibilityCondition(...)` 受众判定，与全局列表同一口径，
  避免受限应用数量泄露给匿名/越权观众。
- 仅 `d.status = 'active'`，`order by d.name asc`。

### 2.3 空态与边界

仓储返回空数组时服务层原样回传；前端 `EmptyState` 由空列表触发。部门资料不存在时抛
`PORTAL_DEPARTMENT_NOT_FOUND`。列表**无分页、无服务端搜索/排序/分类**；前端关键词为
当前页客户端 `.filter`（`name + description`），不冒充服务端查询。

### 2.4 域边界：部门中心 ≠ 企业专区

本机 `departments` 是内部组织部门（`local` / `dingtalk` 同步），
`portal_department_profiles` 是部门资料投影；`external_org_id` 属 SSO 同步配置，**不是**
外部企业实体。目标企业卡片的 `orgId`（`org-<ID>`）在本机映射何实体/何字段，**无证据**，
不臆造关联键。

## 3. 企业域草案（无数据面，不落地）

### 3.1 零现状核对

- 数据库 schema：无企业/组织实体表、无行业标签表、无 featured/latest/hot-skills 投影表；
  仅 SSO 配置含 `external_org_id`。
- 服务/控制器/契约：零 `enterprises` 路由、零企业类型、零 hot-skills/industryTags 投影。
- 迁移：0001–0058 无企业/标签迁移。

### 3.2 草案端点（待数据面排期，本轮不创建）

- `GET /internal/portal/enterprises/featured`、`/latest`、`/hot-skills`、`/industry-tags`
  路径形态对齐目标快照；本机路径前缀为 `/internal/portal`，目标快照为 `/api/v1`，上线时以
  本机既有前缀为准。
- 企业列表分页/排序/标签筛选参数（`sort`、`page`、`pageSize`、标签 key）**未在本机验证**，
  草案登记、不补路由。

### 3.3 草案表与字段（只作文档登记，不写迁移）

- 企业实体草案键：`orgId`、`name`、`enterpriseFullName`、`enterpriseShortName`、
  `description`、`logoUrl`、`industryTags`（tagKey 数组外键关联标签字典）、
  `publishedSkillCount`、`totalDownloads`、`isFeatured`；关注态引用 035 关注关系表。
- 行业标签字典草案键：`tagKey`、`displayNameZh`、`displayNameEn`、`sortOrder`。
- 计数口径：`publishedSkillCount`、`totalDownloads`、`downloads`、`totalStars` 在本机无
  统计来源，**不投影、不造假数**；待后端读模型证据明确聚合口径后再实现。
- `followed` / `followersCount` 属 035 关注域草案，本切片不重复落地。

## 4. 未验证 / 待确认条目

| 条目 | 现状 | 处置 |
| --- | --- | --- |
| latest 段响应体 | 快照未留存 | 字段留白，不反推 |
| `orgId` 本机映射实体 | 本机无企业表 | 关联键待后端证据 |
| 企业表 / 标签表迁移编号与 DDL | 无证据 | 只登记草案，不建迁移 |
| 列表 `sort=downloads` 排序口径 | 本机未实现 | 待目标参数证据后补 |
| 标签筛选参数、翻页控件 | 未验证 | 不补服务端查询 |
| hot-skills 与企业卡片关联键 | 无证据 | 草案留白 |
| 下载量 / 技能数 / 收藏数聚合 | 本机无统计来源 | 不投影、不造假数 |
| 企业入驻/关注写链路 | 未触发 | 不执行真实写库 |

## 5. 边界与禁区

- 不执行真实 PostgreSQL、迁移、种子、Docker、真实写链路与 `.real.e2e-spec.ts` / 集成测试。
- 不新增企业/标签表路由、不把部门中心改名为企业专区；不引入无数据面的页面契约。
- 不投影 `totalDownloads` / `publishedSkillCount` / `totalStars` 等无本机统计来源的计数。
- 匿名可读企业公开资料为目标口径；可见性、关注态边界待 035/后续切片复核。

## 6. 变更文件

本切片**无生产源码改动**：

- `packages/server/src/portal/portal.controller.test.ts`：+2 例——匿名 `null` actor 委托
  `departments` / `department`，卡片与详情原样回传。
- `packages/server/src/portal/portal.service.test.ts`：+1 例——`departments` 把 actor 透传
  仓储 `listDepartments`，空列表原样回传。
- `scripts/p3-041-enterprise-zone-outline.test.mjs`：静态断言——部门端点匿名委托、条目白名单、
  可见性计数、active 过滤、无分页/搜索参数；企业域零路由/零契约/零迁移；文档标记齐全。
- `docs/execution/T-P6-041-enterprise-zone-outline.md`：本对照与草案登记。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-041-enterprise-zone-outline.test.mjs` | 0 | 5 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 137 例通过（134 +3） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 208 例全量通过（203 +5） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 8. PORTAL 待办（只读，另一仓库）

- 企业专区四段（精选企业 / 最新入驻 / 热门技能 / 行业标签）页面草案待后端读模型契约先行；
  企业卡片字段以后端投影为准，latest 段字段留白等待证据。
- 部门中心页面保持现状，不与企业专区混用；列表分页/排序/标签筛选待后端契约证据补齐。
- 下载量、技能数、收藏数等计数控件在后端聚合口径明确前不展示假数。
