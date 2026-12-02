# T-P3-029 验签文档签名轮廓与 about/updates 404 占位后端基线（无签名数据面，进行中，等待前端）

- **任务**：T-P3-029（record `reczz28dTVrBDXOP`）
- **状态**：本机无文档签名表/列/密钥/公开读取模型与公钥分发入口；裁决**不实现**签名读取端点，
  不生成真实签名、不伪造 `content_hash/key_id/signature/signed_at` 或公钥路径。
  about/updates 为已登记文档占位，404 属占位语义，不断言页面已删除。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机裁决

- 目标参考（台账登记）：
  - `GET /api/v1/open/skills/getnote/versions/1.5.7/signature`（示例固定技能
    `getnote@1.5.7`，方法为 GET，REA n14c 已捕获响应体）。
  - 验签文档页 `https://www.skillhub.cn/docs/verify-signature`；关于/更新页
    `/about`、`/updates`。
- 目标签名字段白名单（n14c 响应体逐项登记）：`content_hash`、`hash_version`、
  `key_id`、`payload`（JSON 字符串信封）、`signature`、`signed`（布尔）、
  `signed_at`（epoch 毫秒）。
- 本机裁决：审计数据库 schema/迁移、契约层、Portal 控制器/服务/仓储/投影类型，
  **未发现**文档签名表、签名字段列、签名读取端点或公钥入口。按"有证据才实现"
  纪律，本轮不新增生产源码；签名端点仅在文档中登记为未注册草案，404 边界由既有
  未注册路由行为承接，不宣称签名可验。

## 2. 证据对照

### 2.1 已有证据，进入本轮对齐

| 证据 | 结论 | 处理 |
| --- | --- | --- |
| n14c 签名响应体 7 字段 | 字段轮廓登记为契约草案白名单；样本值不落入本机代码 | 仅字段名登记，不固化示例哈希/签名/时间戳 |
| `GET /internal/portal/docs/:pageKey` | 既有公开只读文档路由，`@OptionalAuth()` 匿名放行 | 复用；本轮补未登记 pageKey 404 与 about/updates 占位边界测试 |
| `portal_content_pages` | 内容页读模型：`page_key/title/body_markdown/summary/status/published_at/updated_at` | 文档正文按 `status=published` 过滤；缺失/未发布返回 404 |
| about/updates 路由登记 | 控制器白名单含 `tutorials/about/updates`；前端薄封装同名页面 | 占位语义保留标题；不把 404 解释为后端已删除 |

### 2.2 无本机证据，不补字段与入口

| 目标侧/台账轮廓 | 证据结论 | 处理 |
| --- | --- | --- |
| 文档签名数据面 | Portal 版本表 `portal_skill_versions` 列：`version_id/skill_id/version/changelog/metadata/scan_status/created_by...`；文件表仅 `sha256` 完整性摘要；无签名/哈希/密钥列 | 不新增签名列、签名表或签名字段投影 |
| 公钥分发入口 | n14c 网络捕获仅有签名接口、auth_me、categories；无 `jwks`/`public key`/`pem` 地址；Portal 源码无 `publicKey/keyMaterial/jwk/pem` | 不推断公钥路径，不登记公钥读取端点 |
| 应用制品验签域 | `application/` 下 Ed25519 签名者/校验者、`artifact_signature`、上传 `signature/signed` 属应用交付制品验签；契约 `application.ts` 的 `artifactSignature`、`login.ts` 的 `JwkPublicKey/keyId` 分属制品与登录挑战 | 不被 Portal 文档签名链路复用，不交叉投影 |
| about/updates 正文 | n14a/n14b 捕获仅通用技能列表、auth_me、categories，无独立文档正文接口；craft 三场景停在 `about:blank` | 只核验占位/标题语义，不补正文段落、下线状态或 SEO 推断 |
| 签名命令可执行性 | 台账备注"签名命令可执行性待受控环境验证" | 不在离线环境执行验签命令，不登记校验结果 |

### 2.3 壳扫描与 craft 证据

- n14a `about` / n14b `updates`：网络响应体无文档正文接口；页面由前端 CSR 挂载。
- craft `about-page`、`updates-page`、`docs-verify-signature`、
  `static-pages-about-updates-docs` 结果均为
  `Ran N of N scripted step(s) on about:blank`。
- 前端（`AI-HUB-PORTAL`，只读核对）：`AboutPage`/`UpdatesPage` 薄封装
  `ContentPageView`；错误态走 `ErrorState` 重试，空正文走 `EmptyState`；
  路由白名单 `tutorials/about/updates`，与后端一致。

## 3. 可见性与鉴权边界

- 文档路由沿用既有匿名只读：`@OptionalAuth()`，不触发会话解析；签名端点未注册，
  匿名访问由 Nest 直接回 404，不触达 service/仓储。
- 本轮不新增发布/回滚/审核签名链路，不持久化签名请求体，不接入密钥材料。
- 不补下载/收藏/评分/评测等其他动作链路。

## 4. 边界与禁区

- 不生成真实签名；不伪造 `content_hash/hash_version/key_id/payload/signature/signed/signed_at`
  任一值，不把应用制品 `artifactSignature` 当文档签名。
- 不推断公钥分发路径，不登记 `jwks`/公钥读取端点；不宣称当前签名可验。
- 不把 about/updates 的 404 占位断言为后端已删除页面；不补下线/移除状态字段。
- 不新增迁移、权限码、环境变量；不接真实数据装配。
- 前端验签展示、占位页标题与公钥交互属 `AI-HUB-PORTAL` 仓库范围，本轮只读核对、未改动。

## 5. 变更文件

本切片**无生产源码改动**（文档路由为既有链路），仅补定向测试、证据脚本与执行文档：

- `apps/api/test/portal-anonymous.e2e-spec.ts`：新增 3 例——签名端点未注册返回
  404 且匿名不触发会话解析；docs 未登记 pageKey 返回 404 占位；`/docs/updates`
  已登记占位匿名可读。
- `packages/server/src/portal/portal.service.test.ts`：新增 1 个 describe——
  `about` 内容页透传仓储结果，`updates` 缺失/未发布抛
  `PORTAL_CONTENT_PAGE_NOT_FOUND`；服务层不提供签名读取方法。
- `scripts/p3-029-doc-signature-placeholder-baseline.test.mjs`：7 例 node:test
  静态断言——字段白名单登记；Portal 链路无签名路由/方法/投影；DB 无签名表与列；
  应用制品验签域独立；docs 白名单与占位语义；无公钥材料；测试锚点。
- `docs/execution/T-P3-029-doc-signature-placeholder.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-029-doc-signature-placeholder-baseline.test.mjs` | 0 | 7/7 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 160 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 46 例通过（anonymous 36 例） |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 14 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 139/139 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 7. 未验证项与缺口登记

- 签名表/契约：目标侧签名数据模型、`payload` 信封结构版本口径、`hash_version`
  语义在本机均无落地；待后端契约或受控环境证据就绪后再实现公开只读。
- 公钥入口：未捕获公钥分发地址；验签命令可执行性、签名算法与密钥轮换口径未核验，
  本轮不登记校验交互。
- about/updates 后端配置：页面是否下线以后端 `portal_content_pages` 装配与配置
  确认为准；当前仅确认路由已登记、占位组件保留标题。
- 目标签名响应体样本值属外部站点演示数据，未写入本机任何 fixture 或测试断言。
- 未对接真实 PostgreSQL；文档内容页与签名归属在真实库的装配未在离线环境验证。
- PORTAL 待办（另一仓库，本轮未改）：验签文档字段轮廓展示位、about/updates 占位
  组件保留 SEO title；公钥入口与签名校验交互待后端契约或受控环境证据。
