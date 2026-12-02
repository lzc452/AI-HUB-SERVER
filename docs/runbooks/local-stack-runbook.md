# 本地统一栈运行手册（ai-hub-local）

> 适用范围：三仓（`AI-HUB-SERVER` / `AI-HUB-PLATFORM` / `AI-HUB-PORTAL`）在本机的本地联调与评测。
> 本手册只描述 `ai-hub-local` 专用资源；不执行生产迁移、不读取真实 `.env`/密钥、不触碰其他项目的容器与卷。
> 状态：R01 文档草案。E03（干净环境复核与清理范围核对）尚未执行，**本手册不代表本地栈已最终验收**。

## 1. 端口与入口口径

| 用途 | 地址 / 端口 | 说明 |
| --- | --- | --- |
| 统一网关入口（本地验收） | `http://127.0.0.1:18080` | 本机实际验收入口。`/` Portal，`/console/` Console，`/internal/*` API，`/v1/*` 模型网关 |
| 目标端口 8080 | **被既有 `deploy/sso-keycloak` 占用，禁止触碰** | 不得写成“8080 已通过”；待 8080 释放后用 `GATEWAY_HOST_PORT=8080` 覆盖，无需改配置 |
| API（宿主进程） | `127.0.0.1:3001` | 网关经 `host.docker.internal:3001` 反代 |
| Worker metrics（宿主进程） | `127.0.0.1:9464` | |
| PostgreSQL（容器） | `127.0.0.1:15432` | 宿主 5432 被其他项目占用，本栈固定 15432 |
| Garage S3 / admin（容器） | `127.0.0.1:3900` / `3903` | 单节点开发服务，无冗余，非生产拓扑 |
| ClamAV（容器） | 容器内 3310 | 首次启动加载病毒库较慢 |
| mock vLLM（本地占位） | `127.0.0.1:13900` | 仅 D02/T03 联调使用，不连真实推理服务 |

Compose 专用项目名固定为 `ai-hub-local`；Compose 文件：`compose.yaml` + `compose.dev.yaml` + `compose.local-gateway.yaml`。`compose.dev.yaml` 必须带上，缺它会重建容器并丢失 15432/3900/3903 宿主端口映射。

## 2. 前置条件

- Node.js ≥ 18.18（推荐 24.15.0）；SERVER / PLATFORM 经 corepack 使用 `pnpm@10.34.5`，PORTAL 沿用 npm 与 `package-lock.json`。
- Rancher Desktop（dockerd/moby 引擎，Kubernetes 关闭）运行中，npipe `\\.\pipe\docker_engine` 可达。
  - 已知环境问题：本机安全策略可能拦截 `docker.exe` 进程创建（拒绝访问）；官方独立 Compose 插件经 npipe 仍可用，本地脚本与探针均走插件，不依赖被拦截的 `docker.exe`。
- Windows VPN HTTP 代理：Rancher Desktop 代理地址用 `http://host.rancher-desktop.internal:7897`，不要写 `127.0.0.1:7897`。
- 三仓检出位置（脚本默认路径，可用环境变量覆盖）：
  - `D:\workspace\AI-HUB-SERVER`
  - `D:\workspace\AI-HUB-PLATFORM`
  - `D:\workspace\AI-HUB-PORTAL`

## 3. 安装依赖

```powershell
# SERVER（后端 API / Worker + 共享包）
cd D:\workspace\AI-HUB-SERVER
corepack pnpm@10.34.5 install --frozen-lockfile

# PLATFORM（Console 前端）
cd ..\AI-HUB-PLATFORM
corepack pnpm@10.34.5 install --frozen-lockfile

# PORTAL（门户前端，npm 锁定）
cd ..\AI-HUB-PORTAL
npm install
```

## 4. 初始化与启动

一键分阶段启动（deps → db → services → frontend → gateway → health）：

```powershell
cd D:\workspace\AI-HUB-SERVER
pwsh scripts\local-stack.ps1
```

阶段说明：

| 阶段 | 动作 |
| --- | --- |
| `deps` | 拉起 postgres / garage / clamav 容器（`ai-hub-local` 项目） |
| `db` | `migrate` → `seed:local` → `check:local` 自检；`-SkipDbSeed` 仅迁移 |
| `services` | 复用或启动本项目宿主 API（3001）与 Worker（9464）；不重启已有进程 |
| `frontend` | 构建 Portal（`dist/client`）与 Console（`dist`）静态产物；产物存在即跳过，`-RebuildFrontend` 强制重建 |
| `gateway` | 拉起 nginx 网关容器，只读挂载两份前端产物 |
| `health` | 探针：`/healthz`、`/internal/health/live`、`/internal/health/ready`、`/internal/portal/home` |

常用变体：

```powershell
# 仅重启网关并跑健康验收
pwsh scripts\local-stack.ps1 -PhaseCsv gateway,health

# 8080 释放后切回目标端口（当前不要执行）
$env:GATEWAY_HOST_PORT = "8080"
pwsh scripts\local-stack.ps1 -PhaseCsv gateway,health
```

脚本注入的本地环境（均为占位值，不读真实 `.env`）：`DATABASE_URL` 回环 15432、`NODE_ENV=development`、`DEMO_DATA_ENABLED=true`、`OBJECT_STORAGE_DRIVER=disk`、`ARTIFACT_UPLOAD_ENABLED=false`、`PUBLIC_ORIGIN=http://127.0.0.1:18080`、`API_PORT=3001`、`MOCK_VLLM_PORT=13900`、本地占位 HMAC 与 mock vLLM 上游地址。

### 4.1 手工分步等价命令

```powershell
$plugin = "C:\Program Files\Rancher Desktop\resources\resources\win32\docker-cli-plugins\docker-compose.exe"

# 依赖容器
& $plugin -H npipe:////./pipe/docker_engine -p ai-hub-local `
  -f compose.yaml -f compose.dev.yaml -f compose.local-gateway.yaml `
  up -d --wait postgres garage clamav

# 迁移与演示数据（在 SERVER 根目录）
corepack pnpm@10.34.5 migrate
corepack pnpm@10.34.5 seed:local
corepack pnpm@10.34.5 check:local

# 宿主进程（分别驻留终端）
corepack pnpm@10.34.5 --filter @ai-hub/api start      # 3001
corepack pnpm@10.34.5 --filter @ai-hub/worker start   # 9464

# 前端产物
cd ..\AI-HUB-PORTAL ; npm run build
cd ..\AI-HUB-PLATFORM ; node node_modules\vite\bin\vite.js build

# 网关
& $plugin -H npipe:////./pipe/docker_engine -p ai-hub-local `
  -f compose.yaml -f compose.dev.yaml -f compose.local-gateway.yaml up -d --wait gateway
```

## 5. 登录

测试账号见 `docs/local-demo-data.md`，仅本地虚构身份，口令为占位演示值，严禁用于生产：

| 员工 ID | 角色 | 本地占位口令 |
| --- | --- | --- |
| `DEMO-EMPLOYEE` | `employee` | `Demo-Employee-2026!` |
| `DEMO-SUPER-ADMIN` | `super_admin`（含 employee 基础权限） | `Demo-SuperAdmin-2026!` |

浏览器打开 `http://127.0.0.1:18080`；Console 深链入口 `http://127.0.0.1:18080/console/`。

## 6. 本地验证与评测

### 6.1 三仓独立门禁（verify:local）

| 仓库 | 命令 | 覆盖内容 |
| --- | --- | --- |
| SERVER | `corepack pnpm@10.34.5 verify:local`（等价 `node scripts/verify-local.mjs`） | 契约、格式、lint、类型、边界、单测、输入校验、构建、文档链接、治理；Docker/真库项不可用时记 BLOCKED，不计成功 |
| PLATFORM | `corepack pnpm@10.34.5 verify:local` | 契约快照、类型、lint、测试、构建、产物校验 |
| PORTAL | `npm run verify:local` | 契约快照、lint、样式架构、类型、测试、构建、产物校验、Sites worker 测试 |

### 6.2 统一评测编排（evaluate:local）

```powershell
cd D:\workspace\AI-HUB-SERVER

# 仅静态门禁（三仓 verify:local 串行）
corepack pnpm@10.34.5 evaluate:local -- --mode static --base-url http://127.0.0.1:18080

# 集成探测（守护进程探测、网关/后端健康、L02、T01、T02）
corepack pnpm@10.34.5 evaluate:local -- --mode integration --base-url http://127.0.0.1:18080

# 全量（static + integration）
corepack pnpm@10.34.5 evaluate:local -- --mode full --base-url http://127.0.0.1:18080
```

- 判定：PASS 为真实执行通过；FAIL 为执行但不通过；BLOCKED 为前置不满足/缺失/超时/服务不可达/待接入占位。必需项 FAIL 或 BLOCKED 时退出码非零，不得以跳过记成功。
- 报告落盘：`artifacts/local-evaluation/<run-id>/evaluation.json`、`evaluation.md`、`logs/`，另维护 `latest/` 与 `index.json`。
- 注意：执行器目录中 D02/T03 仍为 pending 占位（脚本路径待接入编排）；下列探针当前以独立脚本方式运行。

### 6.3 探针清单

| 探针 | 仓库 | 命令（入口均为 18080） |
| --- | --- | --- |
| L02 路由矩阵 | SERVER | `node artifacts/local-evaluation/L02/probe-gateway.mjs`；环境变量 `GATEWAY_BASE`（默认 18080）、`API_BASE=http://127.0.0.1:3001`、`WORKER_BASE=http://127.0.0.1:9464` |
| T01 Portal E2E | PORTAL | `BASE_URL=http://127.0.0.1:18080 node scripts/integration/portal-e2e.mjs` |
| T02 Console E2E | PLATFORM | `BASE_URL=http://127.0.0.1:18080 node scripts/integration/console-e2e.mjs` |
| D02 依赖与模型网关 | SERVER | 终端 1：`node scripts/local-evaluation/d02-mock-vllm.mjs`（保持运行）；终端 2：`node scripts/local-evaluation/d02-run.mjs`。需 mock 环境启动 API 时：`pwsh scripts/local-evaluation/start-api-mock.ps1`（3001 被占用时先停本项目旧 API） |
| T03 安全矩阵 + Outbox | SERVER | `BASE_URL=http://127.0.0.1:18080 node scripts/local-evaluation/t03-run.mjs` |

探针证据写入 `artifacts/local-evaluation/<阶段>/`；写动作仅限当前演示账号本人范围，结束回到基线。

## 7. 本地与真实外部服务的差异

| 维度 | 本地栈 | 生产 / 真实外部 |
| --- | --- | --- |
| API / Worker | 宿主进程运行（3001 / 9464），未容器化 | 容器化部署；本地缓存镜像为 development CMD，源码可能落后 |
| 对象存储 | `disk` 驱动，`.storage/artifacts`；制品上传关闭 | Garage / S3 兼容对象存储，制品上传与签名启用 |
| 模型上游 | mock vLLM（13900）回显固定结构，记录上游是否收到 Authorization | 真实 OpenAI 兼容网关；不通内网时 `/v1` 返回 503 `gateway_not_configured` |
| HMAC / 密钥 | 本地占位值（≥32 字符），不读真实 `.env` | 由密钥管理注入；轮换带 `_PREVIOUS` 过渡 |
| 演示数据 | `DEMO_DATA_ENABLED=true`，`seed:local` 写入 `DEMO-*` 虚构账号与演示数据 | 不写演示/业务种子；`init:production` 仅执行迁移 |
| 钉钉 SSO | 默认关闭 | 按 `DINGTALK_*` 配置启用 OAuth 回调 |
| 外部助手（Dify 等） | 不可用时返回可判定 `degraded` 降级结果 | 接真实助手服务 |
| 网络 | 仅回环与私有 Compose 网络；白名单按本地 CIDR 放行 | 内网主机名白名单 fail-closed 策略 |

## 8. 生产排除项（本地栈不得执行）

- 不执行生产迁移；不针对生产 `DATABASE_URL` 跑 seed。
- 不读取、不修改真实密钥/凭据/Token；不写入真实私钥或钉钉凭据。
- 不执行 `docker system prune`，不删除其他项目容器、卷或镜像；`reset:local` 仅按 demo ID/前缀清理本地库 demo 行，保留迁移记录与系统预置角色/指标。
- 不重启、不清理 `abacus-web`、`deploy`（sso-keycloak / sso-portal-web / sso-portal-api）、`pentagi`、`pgvector`、`pgexporter` 等其他项目栈。
- 本地守卫：`DATABASE_URL` 只允许回环地址；`NODE_ENV` 禁止 `production`；缺 `DEMO_DATA_ENABLED=true` 时种子拒绝执行。

## 9. 故障排查

| 现象 | 处理 |
| --- | --- |
| 8080 被占 / 起不来网关 | 属预期：本栈走 18080；不要停 `deploy/sso-keycloak`。端口仍冲突时检查 18080/3001/9464/15432/3900/13900 占用 |
| `docker.exe` 拒绝访问 | 本机安全策略拦截；改用官方 Compose 插件经 npipe（脚本已内置该路径），不要尝试卸载安全软件或装其他容器平台 |
| WSL2 冷启动失败、hvsock 拨号超时 | 先 `wsl -d rancher-desktop -- echo ok` 预热发行版，再 `rdctl start`；helper 重试约 1 分钟后连通属正常 |
| API 未在 3001 监听 | 宿主进程记录见 `artifacts/local-evaluation/L01/08-host-processes.log`；mock 启动日志在 `artifacts/local-evaluation/D02/api-host-mock.log`（及 `.err`）；确认 `DATABASE_URL` 指向 15432、`NODE_ENV=development` |
| 写操作 403 `CSRF_ORIGIN_REQUIRED` | `PUBLIC_ORIGIN` 必须对齐网关入口（`http://127.0.0.1:18080`）；改端口后需重启本项目 API 进程 |
| ClamAV 长时间不健康 | 首次加载病毒库较慢；超时后重跑 `deps` 阶段 |
| 拉镜像 / 构建依赖失败（EOF、TLS） | Docker Hub 直连不通；基础镜像需预先缓存，容器内 npm 走 npmmirror；经代理时保持 VPN 且代理允许局域网连接 |
| `/v1` 503 | 未配置真实上游的预期降级；联调 mock 链路见 D02 |
| Worker 无 metrics | 确认 9464 进程存活；`/internal/metrics` 由 T03 探针检查 |

## 10. 停止

```powershell
# 1. 停止本项目宿主 API / Worker（3001 / 9464）；其他项目进程不要动
#    在对应终端 Ctrl+C，或按端口找到本项目进程结束。

# 2. 停止 ai-hub-local 容器（保留数据卷）
$plugin = "C:\Program Files\Rancher Desktop\resources\resources\win32\docker-cli-plugins\docker-compose.exe"
& $plugin -H npipe:////./pipe/docker_engine -p ai-hub-local `
  -f compose.yaml -f compose.dev.yaml -f compose.local-gateway.yaml down
```

- 不要用 `down -v` 删除本地卷做常规停止；仅在明确需要清空本地库/对象/病毒库时，按 D01 重置口径处理。
- 本地 demo 数据清理：`corepack pnpm@10.34.5 reset:local`（守卫同上，只清 demo 行）。

## 11. 待复核项（R01 未关闭）

- **E03 未执行**：清理范围核对与连续两次干净环境评测（RSK-06）尚未做；本手册命令与阶段结论需在 E03 干净环境复核后才能作为最终验收依据。
- E01 编排目录中 D02/T03 仍为 pending 占位，待接入编排后 `full` 模式才覆盖这两条链路。
- 本机 `docker.exe` 文件名拦截、Docker Hub 不可达为环境侧阻塞；相关缓解口径见 `artifacts/local-evaluation/baseline/docker-runtime-recovery-report.md`。
