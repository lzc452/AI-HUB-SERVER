# T-P1-006 · 数据库 schema/迁移基线与新域迁移约定登记

| 项 | 内容 |
| --- | --- |
| 任务编号 | T-P1-006（record_id `reczz28dTVgHNCYR`，关联 G-25） |
| 执行日期 | 2026-11-24 19:44（Asia/Shanghai） |
| 分支 | `feature-doubao-work-develop` |
| 基线基点 | `46d9eef7715a80d3bdfbc36c2f709cc05c592e4c`；本轮开始于 005 提交 `037b079b4de9fc400485127af3e3b8996bfa1b54` |
| 基线依据 | `artifacts/platform-baseline-report.md`（只读基线报告，未跟踪用户产物） |
| 归属范围 | `packages/database`；复核 `schema.ts`、`migrate.ts`、`migrations/` 静态源码 |

## 1. 本轮边界

**In scope**：只读核对表接口清单与迁移注册表、编号缺口、域段命名；登记近期迁移决策与 forward-fix 回退纪律；补一条最小可执行的静态迁移基线校验。

**Out of scope（本轮不做）**：

- 不连接数据库，不执行 `migrate` / `seed` / `verify`，不起真实写链路，不跑 `test:api-data`。
- 不新增、不修改任何 schema 接口、迁移文件或域表；本轮不写新域迁移。
- 不改生产代码、不改既有测试、不改配置与 lockfile；不升级/安装依赖。
- PORTAL 仓（`D:\workspace\AI-HUB-PORTAL`）不在本轮改动范围。
- G-25 解除前仅只读对照与草案登记，不补未验证字段。

## 2. 基线登记

### 2.1 表清单：83 张类型化表

`packages/database/src/schema.ts` 中：

- 导出 `XxxTable` 接口 **83** 个；
- `DatabaseSchema` 映射条目 **83** 条，无重复表名；
- 接口集合与映射集合由专属脚本双向守护。

域段分布（按表名前缀，以 `schema.ts` 映射为准）：

| 域段 | 表数 | 说明 |
| --- | --- | --- |
| `portal_*` | 17 | Portal 一期独立资源、互动、内容与策展数据 |
| `ai_demand_*` | 12 | AI 需求域 |
| `application*` | 21 | 应用、版本、投递、制品、审核、互动、草稿等 |
| `applications` | 1 | 应用主表 |
| `catalog*` | 4 | 分类、标签、待入条目、目录投递动作 |
| `analytics_*` | 5 | 分析事件/聚合/导出等 |
| `llm_*` | 3 | 模型服务网关 Key / 调用记录 / 用量聚合 |
| `security_*` | 2 | 安全审计与导出任务 |
| `notifications` | 1 | 通知 |
| `outbox_events` | 1 | Outbox 发件箱 |
| `delivery_targets` | 1 | 投递目标 |
| 身份/组织/角色/会话/挑战/SSO 同步 | 其余 | `departments` `employees` `department_memberships` `roles` `employee_roles` `user_sessions` `password_reset_challenges` `request_replay_nonces` `login_challenges` `dingtalk_*` `identity_*` 等基础表 |

17 张 `portal_*` 表：`portal_skills`、`portal_skill_versions`、`portal_skill_files`、`portal_plugins`、`portal_plugin_versions`、`portal_mcps`、`portal_mcp_versions`、`portal_skill_packages`、`portal_skill_package_items`、`portal_app_hunt_periods`、`portal_app_hunt_entries`、`portal_app_hunt_votes`、`portal_department_profiles`、`portal_favorites`、`portal_resource_comments`、`portal_content_pages`、`portal_curations`。

### 2.2 迁移清单：56 个已注册迁移

- `packages/database/src/migrations/` 目录共 **56** 个 `.ts` 文件；
- `packages/database/src/migrate.ts` 注册表共 **56** 个键，与目录文件一一对应（无漏注册、无幽灵注册）；
- 编号区间：`0001`–`0045`、`0048`–`0058`；
- **缺号 `0046` / `0047` 保留，不复用**；
- **下一迁移编号为 `0059`**；当前不存在 `0059` 文件，本轮也不创建。

### 2.3 近期迁移决策登记（0053–0058）

| 迁移 | 主题 | 既有决策要点（源码注释登记） |
| --- | --- | --- |
| `0053_portal_foundation` | Portal 一期基础 | 独立资源、版本、文件、插件、MCP、技能包、互动、内容页、策展等表；`portal_*` 外键引用 `employees(employee_id)`（varchar(64)） |
| `0054_portal_hunt_vote_summary` | Portal 悬赏投票汇总 | 为 `portal_content_pages` 补 `summary` 文本列；按 `period_id + employee_id` 去重汇总投票 |
| `0055_review_integrity_and_indexes` | 审核完整性约束与索引 | 只建 6 个索引；同名迁移在事故前开发库已被 Kysely 按名去重跳过，缺失索引不自动补跑；含前向一次性数据清理（`DELETE`，见 2.4） |
| `0056_llm_gateway_foundation` | 模型服务网关基础 | 三张表：Key 只存 HMAC-SHA256 哈希（`key_hash` 唯一索引点查，`key_prefix` 仅供辨识）、调用记录、每日用量聚合；员工外键沿用 varchar(64)；同步对齐 employee 权限 |
| `0057_session_token_hash` | Session token 改哈希存储 | 应用层生成 ≥32 字节 CSPRNG token（base64url），库内只存 `sha256(token)`；旧行 `session_token_hash` 为 NULL，按 hash 查询自然返回 null，**等价于旧 session 全部失效、需重新登录，不做兼容迁移**；DDL 全部 `if not exists` 幂等 |
| `0058_outbox_error_text` | Outbox 错误信息扩长 | `outbox_events.last_error` 由 varchar(128) 改为 text；`down()` 回退到 varchar(512)（而非原 128），先 `left(last_error, 512)` 截断防御再改类型 |

### 2.4 回退纪律（forward-fix）

**约定**：

- 生产环境禁止自动 DROP / TRUNCATE / DELETE 降级迁移；
- `down()` 仅限受控演练环境回退；生产问题以前向兼容的 forward-fix 修复替代降级迁移；
- 新域迁移先写 schema 草案，待契约确认后再落库；迁移 DSN 仅在发布窗口临时注入。

**静态门禁（专属脚本断言）**：

1. 全部迁移中不得出现 `TRUNCATE`；
2. 前向迁移 `up()` 不得出现 `dropTable` / `dropColumn`；
3. `DELETE` / `UPDATE` / `dropTable` / `dropColumn` 的清单仅作信息性登记，不在本轮阻断既有基线行为。

**既有受控回退清单（信息性，未修复、未隐瞒）**：

- `down()` 含 `dropTable` / `dropColumn` / `UPDATE` 的迁移共 **32** 个（0001、0002、0003、0004、0005、0006、0008、0009、0011、0012、0013、0014、0015、0017、0018、0019、0023、0024、0025、0028、0031、0035、0036、0037、0038、0039、0044、0048、0049、0054、0056、0058），均属受控演练回退范畴；
- `down()` 中 `DELETE FROM` 共 **4** 处：`0010_analytics_roles`、`0013_unified_authorization`、`0032_analytics_interaction_feedback_events`、`0050_catalog_zh_hot_seed`；
- `up()` 中一次性数据清理 `DELETE FROM` 共 **3** 处：`0008_analytics_events`、`0028_directory_sync_integrity`、`0055_review_integrity_and_indexes`，属前向数据修正，不是降级语句。

### 2.5 新域命名与编号约定

- 下一迁移编号：**`0059`**；`0046` / `0047` 永久缺号保留；
- 新表延续既有域段前缀（`portal_*`、`application*`、`catalog*`、`analytics_*`、`llm_*`、`security_*`、`ai_demand_*` 等）；
- 新表主键、外键类型遵循既有先例（员工外键 varchar(64)，新表自身主键 uuid + `gen_random_uuid()`）；
- 敏感凭据只存哈希/摘要，明文仅在创建或轮换响应体出现一次；
- DDL 尽量幂等（`if not exists`）。

## 3. 专属校验

脚本：`scripts/p1-006-migration-baseline.test.mjs`（`node:test` + `node:assert/strict`，只读源码文本，无数据库、无运行时联调）。

覆盖用例：

1. 迁移注册表与 `migrations/` 目录文件一一对应，数量 56；
2. 编号缺口 `0046` / `0047` 未复用，末号 `0058`，下一编号 `0059`，无 `0059` 文件；
3. `schema.ts` 登记 83 张类型化表，`DatabaseSchema` 映射 83 条且无重复；
4. 全库无 `TRUNCATE`；`up()` 无 `dropTable` / `dropColumn`；受控回退清单可被采集。

### 3.1 实际命令与结果

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `node --test scripts/p1-006-migration-baseline.test.mjs` | 0 | 4 通过 / 0 失败 |
| `pnpm --filter @ai-hub/database exec vitest run <纯单元文件清单>`（corepack 10.34.5 缓存副本，未联网装依赖） | 0 | 15 个测试文件 / 361 个用例通过 |

本轮排除的 DB 背靠背文件（受 G-27 门禁，未运行）：`analytics-schema.integration`、`catalog-schema.integration`、`demand-schema.integration`、`demo-business-seed.integration`、`demo-seed.integration`、`identity-authorization-integrity.integration`、`portal-app-reconciliation.integration`、`outbox-store.clock-semantics.spec`、`outbox-store.integration` 及 `database.test.ts`（真实 PG 连接）。完整停用清单见基线报告。

纯单元覆盖的文件段：`authorization/system-roles.test.ts`、`demo-data/fixtures/*.fixture.test.ts`、`demo-data/demo-config.test.ts`、`demo-data/ids.test.ts`、`demo-seed.test.ts`、`portal-app-reconciliation.test.ts`、`portal-schema.test.ts`、`runtime.test.ts`。

## 4. 未验证项与限制

- 未连接 PostgreSQL；迁移在 PG 18.4 上的应用结果 runtime 未验证。
- 未执行 `migrate` / `seed` / `verify`；`down()` 回退路径未在本环境实际演练。
- `0057` 旧 session 全部失效的线上影响范围未在本环境验证；该迁移不做兼容迁移，上线需低峰窗口公告。
- `0055` 同名迁移被 Kysely 去重跳过后缺失索引的补齐策略，本轮只登记既有事实，未提出修复。
- 表间外键与索引的运行时完整性未做库内核对；结论以静态源码读取为准。

## 5. 后续开发必须复跑的最小门禁

1. `node --test scripts/p1-006-migration-baseline.test.mjs`
2. database 包纯单元 vitest（按 3.1 文件清单定向运行，不收集集成/种子背靠背文件）
3. 根门禁：`pnpm typecheck`、`pnpm boundaries`、`pnpm lint`、`node --test scripts/*.test.mjs`
4. 禁跑：`test:api-data`、`test:input-validation`、`verify`、数据库与 Docker、真实写链路、`seed`；新域迁移在契约确认前不落库。
