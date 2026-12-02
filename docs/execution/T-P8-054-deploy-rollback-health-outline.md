# T-P8-054 部署、回滚门禁与健康检查核对（只读证据草案）

- **任务**：T-P8-054（record `reczz28dTW1ri3gw`），阶段 P8 测试部署回归；本切片只做
  PLATFORM 仓库只读核对，登记拓扑/探针/门禁/前置条件缺口。
- **状态**：本机为工作树只读快照；runtime 未验证，真实 `.env`/`.secrets`/凭据不纳入读取。
  **无生产源码改动**，不连接/修改生产，不执行部署、回滚、迁移、Docker 写操作或凭据操作，
  不伪造健康检查成功结论。
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM`；`AI-HUB-PORTAL` 只读。

## 1. 服务拓扑核对

### 1.1 本机 Compose 服务

- `compose.yaml`（开发/测试基线）：`postgres`、`garage`、`clamav`、`api`、`worker`、
  `prometheus`、`web`、`proxy`。
- `compose.production.yaml`：上述基础服务外另含 `postgres-exporter`、`alertmanager`、
  `grafana`、`loki`、`promtail`；全部镜像通过 `${*_IMAGE:?}` 变量强制摘要钉住。
- 生产网络 `application` 为 internal 网络；应用容器 `read_only: true`、
  `no-new-privileges`、`cap_drop: [ALL]`。

### 1.2 反向代理路由（`infra/docker/nginx.production.conf`）

| 路由 | 上游 | 备注 |
| --- | --- | --- |
| `location = /healthz` | 静态 204 | 不计入后端依赖检查 |
| `location /internal/` | `api:3001` | `limit_req zone=api_rate burst=40` |
| `location /v1/` | `api:3001` | 模型网关；300s 超时；不套 nginx 限流，配额按 Key 维度 |
| `location = /console` | 308 → `/console/` | 旧控制台路径 308 到 `/console` |
| `location /console/` | `web:80` | Web 控制台 |
| `location /` | `web:80` | 门户前端 |
| `location = /internal/metrics` | 公网 403 | Prometheus 内网直抓 `api:3001` / `worker:9464`，不走公网入口 |

### 1.3 后端既有端点（只读核对）

- `GET /internal/health/live`：存活探针；`@Public()`。
- `GET /internal/health/ready`：就绪探针；降级返回 503。
- `GET /internal/metrics`：运行时指标文本。
- LLM 兼容端点挂在 `/v1/` 下，Bearer API Key 鉴权。

## 2. 健康探针核对与缺口

### 2.1 实测结构（本机代码）

- **live**（`health.reader.ts`）：返回 `status: ok`、`checks: {}`、时间戳；不探测任何依赖。
- **ready**（`health.reader.ts`）：仅执行 `databaseCheck()`（postgres `up/down`）；未覆盖
  Garage/对象存储、ClamAV、LLM 网关。
- **api 生产 healthcheck**：`compose.production.yaml` 仅访问 `/internal/health/live`，未接
  `/internal/health/ready`。
- **Worker**：开发 compose 存活检查为 `process.kill(1, 0)`；**生产 compose 的 worker 块
  无 healthcheck，也无 ready 探针**。
- **web/proxy**：`/healthz` wget 探测；生产 proxy 依赖 `api service_healthy`、
  `web service_started`。

### 2.2 缺口登记（不宣告已达标）

| 缺口 | 现状 | 处置 |
| --- | --- | --- |
| Worker ready 探针 | 生产无 healthcheck/ready | 登记缺口，待部署契约排期 |
| ready 依赖覆盖不全 | 仅 PG；对象存储/ClamAV/网关未检查 | 不扩充检查项，待证据 |
| api 生产检查未接 ready | healthcheck 用 live | 登记为配置差距 |
| 指标抓取身份方案 | 公网 403 后内网抓取身份未复核 | R7/R10 风险保留，不推断已安全 |
| 容器实际健康状态 | runtime 未启动验证 | 不谎报探针成功 |

## 3. 发布/回滚门禁与不可变清单

### 3.1 发布门禁（`scripts/production/release-gate.mjs`）

- 必备 `commitSha`（40–64 位十六进制）。
- `imageDigests` 非空且全部匹配 `@sha256:<64 位摘要>`；拒绝 `:latest` 可变标签。
- 必备 `sbomPath`、`provenancePath`、`releaseMarker`、`rollbackMarker`。
- 迁移计划：`forwardCompatible === true`；名称含 `drop/truncate/delete` 的破坏性迁移需
  单独评审。
- 供应链报告：`signed === true`、`source === "registry"`、`critical === 0`、`high === 0`。
- 源契约：生产 compose 必须要求 `API_IMAGE:?` / `WORKER_IMAGE:?` / `WEB_IMAGE:?`；CI 必须
  运行 release-gate、请求 `--sbom` 与 `--provenance`。

### 3.2 回滚门禁（`scripts/production/rollback-gate.mjs`）

- `previousImageDigests` 非空且全部为不可变摘要。
- `databaseRollbackMode` 必须为 `forward-fix`；**禁止自动 down 迁移**
  （`NO_AUTOMATIC_DOWN_MIGRATION`）。
- 必备 `backupId`、`restoreVerificationPath`、`approvalMarker`。
- `dryRun === true`（先演练）；`fencingRequired === true`（写隔离）。

### 3.3 发布清单（`scripts/production/release-manifest.mjs`）

- 服务固定 `api` / `worker` / `web`；逐条校验摘要、`vX.Y.Z` 不可变标签、registry 非
  latest、ISO 时间戳；产物随 GitHub Release 上传。

### 3.4 迁移回退口径

- `0057_session_token_hash`、`0058_outbox_error_text` 的 `down()` 存在，但仅作受控回退；
  生产回滚以**前向兼容修复（forward-fix）**为准，不执行自动 down 迁移。

## 4. CI 契约核对

- `.github/workflows/verify.yml`：gitleaks 密钥扫描、PR 依赖评审、release-gate `--contract`、
  rollback-gate `--contract --dry-run --mode=forward-fix`、`pnpm verify`；container-smoke
  用 buildx 出三镜像，携带 `--provenance=mode=max --sbom=true`。
- `.github/workflows/release.yml`：标签/手动触发推送 api/worker/web 三镜像，`sbom: true`、
  `provenance: mode=max`；生成不可变清单并上传 Release 产物；`production-approval` 为人工
  审批检查点，仓库内**不配置主机凭据或部署目标**。

## 5. 生产前置条件缺口登记（外部证据，未连通）

以下为 ADR 0008 与 secrets README 登记的前置条件；仓库内只有示例/占位，真实状态未验证：

| 前置条件 | 仓库现状 | 缺口 |
| --- | --- | --- |
| 主机/部署目标 | release.yml 明确无主机凭据/目标 | 主机清单与部署位置未提供 |
| DNS | `PUBLIC_HOSTNAME`/`PUBLIC_ORIGIN` 占位示例 | 真实域名与解析未登记 |
| TLS 证书 | `tls_certificate`/`tls_private_key` secret 文件引用 | 证书链/有效期未验证 |
| 镜像签名/出处 | SBOM/provenance 构建请求已落码 | 签名校验与仓库策略未复核 |
| 告警接收人 | Alertmanager webhook 由 `ALERTMANAGER_WEBHOOK_URL` 注入，仓库占位 | 接收通道/值班人未配置验证 |
| 备份介质/对象存储端点 | Garage 本地配置；`OBJECT_STORAGE_*` 变量约定 | 独立备份介质与远端复制未确认 |
| 演练证据 | 仓库仅 `drill-evidence.example.json` 样例与 runbook | 无真实演练 metadata/恢复验证记录 |
| 密钥文件 | `*_FILE` 约定与 secrets README 清单 | 真实 secret 不读取、不入仓 |

**SLO 口径（目标值，非已达成结论）**：可用性 ≥ 99.5%、RPO ≤ 15 分钟（900s）、
RTO ≤ 120 分钟（7200s）来自 ADR 0008 与故障演练 runbook；必须由真实演练证据证明，不能
从配置推断；证据不足时保持降级状态并升级，不宣告目标达成。

## 6. P6/P7 新模块部署挂钩核对

- 041–050 提交（`93a412e..HEAD`）变更文件仅限：`docs/execution/` 文档、
  `scripts/*.test.mjs` 静态脚本、`packages/server/src/portal/*.test.ts` 既有测试追加。
- **未触碰** `compose*.yaml`、`infra/docker/*`、`infra/monitoring/*`、`.github/workflows/*`、
  Dockerfile；无新增镜像、无新增 compose 服务、无部署挂钩。
- 大赛/SOUL/Hermes/企业专区等隔离草案域在后端零数据面，不产生生产部署依赖。

## 7. 未验证 / 边界禁区

- 未连接真实 PostgreSQL、对象存储、ClamAV、LLM 网关、Prometheus/Alertmanager/Grafana。
- 未执行 `test:api-data`、`verify`、迁移/种子、Docker 构建/推送、部署、回滚、演练注入。
- 未读取真实 `.env`、`.secrets`、凭据、令牌或内部主机名；示例占位值不视为已配置。
- 未补充 Worker ready 探针、ready 依赖覆盖或生产部署脚本；本切片只登记缺口与契约现状。
- 不把开发 compose 的本地默认值当生产配置；不把 webhook 占位当告警已连通。

## 8. 变更文件

本切片**无生产源码改动**：

- `scripts/p3-054-deploy-rollback-health-outline.test.mjs`：静态核对——拓扑路由、探针
  现状、发布/回滚门禁、CI 契约、P6/P7 隔离边界、文档标记。
- `docs/execution/T-P8-054-deploy-rollback-health-outline.md`：本核对表与缺口登记。

## 9. 验证结果

pnpm 走 corepack 缓存
`C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p3-054-deploy-rollback-health-outline.test.mjs` | 0 | 通过 |
| server portal 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal` | 0 | 4 文件 / 141 例通过（本切片未改） |
| api 离线 portal 套件 | `portal-auth / list-query / anonymous / notification` | 0 | 4 文件 / 53 例通过（本切片未改） |
| api 枚举/输入边界（swc 配置） | `pnpm --filter @ai-hub/api exec vitest run --config vitest.input-validation.config.ts` | 0 | 2 文件 / 21 例通过（本切片未改） |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 751 模块 / 2068 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 241 例全量通过（235 +6） |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 9 Codex 文件检查通过 |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker 构建/推送、生产
部署/回滚/演练、`.real.e2e-spec.ts` / 集成测试。

## 10. PORTAL 待办（只读，另一仓库）

- 门户前端不感知后端部署拓扑；控制台路径 `/console/` 与门户 `/` 分流以 nginx 契约为准，
  前端不自行假设上游。
- 健康/告警页面如后续需要，只读呈现仓库既有契约字段；不展示未验证的连通状态或 SLO 达成
  结论。
