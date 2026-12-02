# T-P4-031 发布表单字段与约束后端基线（规则既有，测试对齐）

- **任务**：T-P4-031（record `reczz28dTVrBCWo6`）
- **状态**：本机发布草稿/续编/版本链路的 DTO 长度枚举约束与服务层正则、字段错误码
  既有且可对照；本轮补齐缺失的非法分支单测与 DTO 400 输入边界 e2e。**无生产源码改动**，
  文件数量/大小/类型、GitHub 导入、重复 slug 唯一性等未在发布链路观察到的规则不补造。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 只读核对，未改动前端。

## 1. 对齐目标与本机裁决

台账目标：对齐普通 Skill 发布表单的上传方式页签、文件约束（须含 SKILL.md、最多 200 文件、
总大小 ≤10.00 MB）、slug 规则、名称/图标/概述/分类/描述/版本号/变更说明字段与约束；
分类 1 主 ≤3 副；版本号默认 1.0.0；字段级 issues 回填；GitHub 导入分支保留限制。

本机审计结论：

- 后端发布链路为 `POST /dashboard/publish`、`PUT /dashboard/publish/:resourceType/:resourceId`、
  `POST /dashboard/publish/:resourceType/:resourceId/versions`，对应 DTO 与 PortalService
  `createDraft/updateDraft/saveVersion`。
- DTO 层 class-validator 约束与服务层正则/错误码已有证据；缺的是部分非法分支的定向测试覆盖。
- 台账配置备注明确：文件大小/数量约束为前端校验规则，服务端校验结果不可见；本轮后端不登记
  文件数/体积/类型闸门，不连库、不执行真实写库/上传/提交。
- 应用草稿字段级完整性由 `ApplicationService` 的 `DraftValidationError` 透传 issues，
  Portal 层只做结构兜底，不重写业务字段规则。

## 2. 证据对照

### 2.1 已有证据，进入本轮对齐

| 证据（本机源码） | 规则结论 | 处理 |
| --- | --- | --- |
| `CreatePortalDraftDto`：`resourceType` IsIn `app/skill/plugin/mcp`；slug `Length(1,120)`；name `Length(2,160)`；summary `Length(2,2000)`；metadata/applicationDraft 可选对象 | 创建草稿枚举与长度白名单 | swc e2e 复核 400 边界 |
| `UpdatePortalDraftDto`：slug/name/summary 同长度约束；无 resourceType 字段 | 续编不改资源类型 | 静态脚本断言不回传 resourceType |
| `CreatePortalVersionDto`：version `Length(1,64)`；changelog `MaxLength(8000)`；metadata 可选 | 版本号与变更说明上限 | swc e2e 复核空版本/超长变更说明 400 |
| `PortalReviewRequestDto.comment` / `PortalWithdrawRequestDto.reason`：可选字符串 `MaxLength(4000)` | 审核评论/下架理由上限 | 静态脚本登记，不新增测试桩 |
| `slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/`；`normalizeDraft` trim+lowercase，不匹配或 >120 抛 `PORTAL_SLUG_INVALID` | slug 小写字母/数字/连字符归一化 | 既有归一化/路径字符拒绝用例保留；本轮补名称/概述/版本相邻分支 |
| name trim 后 2–160 抛 `PORTAL_NAME_INVALID`；summary trim 后 2–2000 抛 `PORTAL_SUMMARY_INVALID` | 名称/概述长度错误码 | 服务层单测补非法分支 |
| `versionPattern = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/`；`saveVersion` trim 后匹配，不匹配抛 `PORTAL_VERSION_INVALID` | 版本号字符集与长度 | 服务层单测补非法分隔符与去空白对照 |
| `extractApplicationDraft` / `requireCompleteApplicationDraft`：结构不完整抛 `PORTAL_APP_DRAFT_REQUIRED`；`DraftValidationError` 原样透传 | 应用草稿完整性兜底 | 既有 e2e 字段级 issues 透传用例保留 |
| `normalizeReviewComment`：trim 后 >4000 抛 `PORTAL_REVIEW_COMMENT_INVALID` | 评论长度服务层闸门 | 静态脚本登记 |

### 2.2 无本机证据，不补的部分

| 目标侧 | 结论 | 处理 |
| --- | --- | --- |
| 文件最多 200 个、总大小 ≤10.00 MB、须含 SKILL.md、文件类型/MIME 强制 | 发布链路控制器/服务/仓储/DTO 均未见文件数量/体积/类型闸门；`sizeBytes` 仅为只读投影字段 | 后端不补文件闸门与错误码，记 PORTAL 待办 |
| 从 GitHub 导入页签、导入分支限制 | 控制器无 github 导入路由，服务层无导入分支入参 | 不补导入契约 |
| 重复 slug 唯一性拦截 | 服务层未见 `DUPLICATE_SLUG`/`SLUG_TAKEN` 或按 slug 查重分支；DB 唯一约束行为未在离线环境回放 | 不登记唯一性错误码，记未验证项 |
| 分类 1 主 ≤3 副、图标预设/自定义、概述非必须、版本号默认 1.0.0、上传方式页签 | 属前端向导与本地草稿 store 编排，后端草稿壳 DTO 无对应字段 | 不进后端契约 |
| `_meta.json` / `_skillhub_meta.json` 接受或剥离口径 | 未在本机源码观察到对应剥离/接受逻辑 | 记未验证项，不推断 |
| 密文扫描、重复资产、上传后安全扫描结果 | 属资产上传/扫描链路，不在本轮发布草稿 DTO 范围 | 不补造扫描结论 |

### 2.3 前端只读核对（PORTAL，未改）

- `src/schemas/dashboard.ts` `publishDraftSchema`：name min2/max160、slug 同一正则 + max120、
  version 同一正则、changelog max8000，与后端对齐。
- 已知口径差异（后端不向前端规则靠拢，也不回改前端）：
  - 前端描述 `description` min10；后端 `summary` min2。
  - 前端 changelog min4；后端仅 MaxLength 8000，无最小长度。
  - 前端 `tagsText` 必填；后端草稿壳 DTO 无 tags 字段，标签属应用草稿/目录元数据范围。
- `PublishPage.tsx` 当前实现未保留 200 文件/10MB/SKILL.md 校验与 GitHub 导入页签，
  与 REA 目标轮廓的差异一并记 PORTAL 待办。

## 3. 字段级 issues 边界

- 应用提交/续编时，字段级 issues（交付方式必填等）由 `ApplicationService` 的
  `DraftValidationError` 抛出，Portal 控制器映射为 `DRAFT_VALIDATION_FAILED` + `issues[]`；
  既有 `portal-auth.e2e-spec.ts` 已透传一例 `DELIVERY_REQUIRED`。
- Portal 服务层不生成应用草稿内部字段的 issues，也不补造交付方式/部门/分类/手册等必填明细。
- 草稿壳（skill/plugin/mcp）的字段问题以服务层 slug/name/summary/version 错误码为准，
  不返回 issues 数组。

## 4. 边界与禁区

- 不执行真实 `createDraft/updateDraft/saveVersion/submit/approve/withdraw` 持久化；
  离线替身只记录委托入参，不触达真实仓储或 ApplicationService 写方法。
- 不新增文件数量/大小/类型/密文扫描闸门，不新增 GitHub 导入路由或重复 slug 唯一性分支。
- 不把前端 min10 描述、min4 变更说明、tags 必填等规则反向写进后端 DTO。
- 未连 PostgreSQL，未跑 `test:api-data`、migrate/seed、`verify`、Docker 与真实写链路。

## 5. 变更文件

本切片**无生产源码改动**，仅补定向测试、证据脚本与执行文档：

- `packages/server/src/portal/portal.service.test.ts`：新增「T-P4-031 发布表单字段约束证据」
  4 例——名称过短抛 `PORTAL_NAME_INVALID`、概述过短抛 `PORTAL_SUMMARY_INVALID`、
  版本号非法分隔符抛 `PORTAL_VERSION_INVALID`、版本号去空白后匹配正则并存版本号对照。
- `apps/api/test/portal-list-validation.e2e-spec.ts`：新增「T-P4-031 发布草稿/版本 DTO
  输入边界」7 例（swc 专用配置下运行）——未登记 resourceType、slug 空串、名称单字符、
  概述单字符、版本号空串、变更说明 8001 字符均 400；合法草稿与版本输入 201 对照。
  替身桩补 `createDraft` / `saveVersion`。
- `scripts/p3-031-publish-form-constraints.test.mjs`：8 例 node:test 静态断言——
  三类草稿/版本 DTO 白名单、评论/理由 4000 上限、服务层正则与错误码、草稿归一化分支、
  未观察规则缺席断言、测试锚点存在。
- `docs/execution/T-P4-031-publish-form-constraints.md`：本基线文档。

## 6. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-031-publish-form-constraints.test.mjs` | 0 | 8/8 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 107 例通过（基线 103，+4） |
| api 离线 portal 套件 | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts test/portal-auth.e2e-spec.ts test/api-module-wiring.test.ts test/identity.e2e-spec.ts test/portal-list-query.e2e-spec.ts` | 0 | 5 文件 / 52 例通过 |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（基线 14，+7） |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 750 模块 / 2063 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 153/153 通过（基线 145，+8） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路与
`.real.e2e-spec.ts` / 集成测试。

## 7. 未验证项与缺口登记

- 文件数量 ≤200、总大小 ≤10.00 MB、SKILL.md 必备、文件类型/MIME、密文扫描、重复 slug 的
  服务端行为未观察；离线环境无法回放真实上传链路。
- GitHub 导入分支与导入产物校验未走查；`_meta.json`/`_skillhub_meta.json` 接受或剥离未验证。
- DB 层是否存在 slug 唯一约束及其冲突错误映射，未在真实 PG 上验证；服务层未见前置查重分支。
- 前端描述 min10、变更说明 min4、tags 必填与后端草稿壳口径差异，需 PORTAL 切片核对是否对齐。
- PORTAL 待办（另一仓库，本轮未改）：publishDraftSchema 六步向导字段与约束回填；非法 slug/
  超量文件前端字段级提示；上传方式页签；分类 1 主 ≤3 副；版本号默认 1.0.0；图标预设/自定义；
  GitHub 导入分支限制标注；三处显示名称拼写与图标裁剪回退（台账 W01）待用户确认。
