# T-P3-020 技能文件树清单与单文件预览后端基线（进行中，等待前端）

- **任务**：T-P3-020（record `reczz28dTVoVbvl5`）
- **状态**：后端只读链路落地并锁定证据；前端文件树渲染/目录展开/下载按钮属另一仓库，未改。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；未改 `AI-HUB-PORTAL`，未写飞书文档。

## 1. 对齐目标与本机落点

- 目标参考（台账登记，响应体未在会话外读取）：
  - `GET /api/v1/skills/<slug>/files?version=&namespace=`
  - `GET /api/v1/skills/<slug>/file?path=&version=&namespace=`（302 跟随）
- 本机落点（公开只读，匿名可访问）：
  - `GET /internal/portal/skills/:ownerEmployeeId/:slug/files`
  - `GET /internal/portal/skills/:ownerEmployeeId/:slug/file`
- 链路：`PortalController.skillFiles / skillFilePreview` →
  `PortalService.skillFiles / skillFilePreview` →
  `KyselyPortalRepository.listSkillFiles / findSkillFile`；
  预览字节经既有 `ReadableObjectStoragePort.get` 内存读取，不生成签名跳转。
- 前端只读核对：`AI-HUB-PORTAL` 当前文件树节点为 fixture 驱动，本轮未接后端。

## 2. 表结构证据与字段投影

### `portal_skill_files`（迁移 0053）

| 列 | 投影 | 说明 |
| --- | --- | --- |
| `skill_file_id` | `fileId` | 条目标识 |
| `name` | `path` | 表内只有扁平文件名列，**无目录层级列** |
| `size_bytes` | `sizeBytes` | 数字 |
| `sha256` | `sha256` | 字符串或 `null`；只回传值，不做完整性校验 |
| `mime_type` | `mimeType` | 文本/二进制判断依据之一 |
| `scan_status` | `scanStatus` | `pending / passed / failed` |
| `storage_key` | 内部 `storageKey` | 不进响应体，仅用于读取预览字节 |

版本经 `portal_skill_versions` 关联：`skill_version_id → skill_id`，回传 `version` 标签。

### 响应形状

- 清单：`{ items: PortalSkillFileItem[], total: number }`；空树为 `{ items: [], total: 0 }`。
- 预览：在条目基础上追加 `language`、`binary`、`truncated`、`content`；
  `content` 为文本解码字符串，二进制/未通过扫描/超限外均可能为 `null`。

## 3. 查询参数与版本口径

- `version`：可选版本标签；缺省取技能 `current_version_id` 对应版本。
- `path`：仅单文件预览使用，精确匹配文件 `name`；不传或非法归 400。
- `namespace`：表内无命名空间列证据，**未登记该参数**；白名单管道会剥离未知参数。
- 版本标签与文件归属：显式 `version` 匹配版本行；缺省仅取当前版本文件。

## 4. 可见性、路径与预览边界

- 匿名可见性复用技能详情条件：`status = 'published'`，或归属当前查看者、
  或具备审核/管理员权限；不可见时清单为空、单文件 404。
- 路径穿越拦截：拒绝空路径、`/`、`\`、NUL、`.`、`..` 段与前导 `..`；
  非法路径抛 `PORTAL_FILE_PATH_INVALID`，控制器归 400，不触达仓储。
- 文本判断：MIME 属 `text/*`、json/xml/yaml，或扩展名
  `md/markdown/txt/json/js/ts/tsx/jsx/yaml/yml/xml/csv/log/sh/py/sql` 视为文本；
  其余按二进制处理，不读存储、`content = null`、`binary = true`。
- 扫描门禁：仅 `scanStatus = 'passed'` 的文本文件读取存储解码；
  `pending / failed` 不读存储，`content = null`。
- 大小限制：文本预览内存上限 `256 KiB`；超出截断为上限内字节，
  `truncated = true`，不落盘、不回外流、不触发下载链路。
- 存储未装配或字节缺失：文本预览抛 `PORTAL_FILE_CONTENT_UNAVAILABLE`；
  存储键读取返回空按 `PORTAL_RESOURCE_NOT_FOUND`（404）。
- 不存在/未发布/不可见文件：`findSkillFile` 返回 `null` → 404 ProblemDetails。

## 5. 边界与禁区

- 不实现目录树分组/层级展开：表无目录列证据，`path` 即文件名。
- 不实现 302 签名 URL/下载跳转；预览经后端内存读取，签名与跟随链路未验证。
- 不做 sha256 完整性校验展示；校验结果仅原样回传。
- 不触达上传、下载计数、安装、收藏、评论、投票等写链路；文件读方法不调用
  收藏/行为/下载/投票/评论写端口。
- 不回填目标目录/分类，不新增迁移、写库 SQL、权限码或存储桶约定。
- 旧版本下载行为未验证，不补对应下载端点。

## 6. 变更文件

- `packages/server/src/portal/portal.types.ts`：`PortalSkillFileItem`、
  `PortalSkillFilePreview` 类型；仓储端口 `listSkillFiles`、`findSkillFile`。
- `packages/server/src/portal/portal.dto.ts`：`PortalSkillFilesQueryDto`、
  `PortalSkillFileQueryDto` 与 `toPortalVersionLabel` 归一化。
- `packages/server/src/portal/portal.repository.ts`：技能版本/文件表关联查询、
  可见性条件、当前版本兜底、清单投影与单文件定位（含内部 `storageKey`）。
- `packages/server/src/portal/portal.service.ts`：清单/预览方法、路径守卫、
  文本/二进制判断、语言标识、截断与扫描门禁；可选注入存储端口。
- `packages/server/src/portal/portal.controller.ts`：两条公开只读路由。
- `packages/server/src/portal/portal.module.ts`：可选装配存储端口到服务。
- `apps/api/src/api.module.ts`：生产装配把 `artifactStorage` 传入 `PortalModule`。
- `packages/server/src/portal/portal.service.test.ts`：清单透传/空树/投影、
  Markdown 解码、二进制不读存储、超限截断、非法路径、NOT_FOUND、
  存储未装配、未通过扫描共 9 例。
- `packages/server/src/portal/portal.controller.test.ts`：清单/预览匿名委托、
  404、400 共 4 例。
- `apps/api/test/portal-anonymous.e2e-spec.ts`：匿名清单、匿名 Markdown 预览、
  404 信封、非法路径 400 共 4 例离线替身用例。
- `scripts/p3-020-skill-files-baseline.test.mjs`：路由匿名委托、路径守卫、
  仓储关联与可见性、文本/二进制/截断/扫描门禁、读方法不触达写端口、
  定向测试锚点静态断言 5 例。
- `docs/execution/T-P3-020-skill-files-baseline.md`：本基线文档。

## 7. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-020-skill-files-baseline.test.mjs` | 0 | 5/5 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal+identity 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/identity` | 0 | 12 文件 / 128 例通过 |
| api 离线套件（默认配置） | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 4 文件 / 26 例通过 |
| api 枚举边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 10 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 90/90 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、
真实写链路与 `.real.e2e-spec.ts`。

## 8. 未验证项与缺口登记

- 目录层级/分组展开：表无目录列，前端文件树暂按扁平文件名渲染。
- 302 签名 URL、存储跟随链路、下载按钮行为未验证，后端只提供内存预览。
- sha256 仅回传，未做文件完整性校验；展示校验状态属前端/后续契约。
- 二进制文件不出内容；其余文件类型支持范围未观察，不预声明。
- 未对接真实 PostgreSQL；文件表是否有样本数据、`storage_key` 可读取性
  未在离线环境验证。
- 目标 `/api/v1/...` 响应正文未在会话外读取；字段以本机既有投影证据为准。
- 前端文件树渲染、目录折叠、下载入口与 URL 状态属 `AI-HUB-PORTAL` 仓库范围，
  本轮只读核对、未改动；配套前端调整由主控另行排期。
