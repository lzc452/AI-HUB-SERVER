# AI Hub Server

AI Hub Server 是一个 pnpm monorepo 后端工程，包含 NestJS API、NestJS outbox worker 两个可部署应用，以及 config、contracts、database、server、testing 共享包，以模块化单体架构组织。前端 Console/Portal 应用由独立仓库部署，不在本仓范围内。支持的运行环境为 Node.js >18；Node.js 24.15.0 是仓库、CI 与容器镜像的基础版本。

## 开发

```powershell
corepack pnpm@10.34.5 install --frozen-lockfile
corepack pnpm@10.34.5 verify
docker pull node:24.15.0-bookworm-slim
docker compose -f compose.yaml -f compose.dev.yaml up -d --build --wait --wait-timeout 600
```

开发环境通过网关访问后端：`/internal/` 转发到 API，`/v1/` 为 OpenAI 兼容模型网关；前端页面路由不在本服务内。**本机 8080 被既有 `deploy/sso-keycloak` 占用（禁止触碰），本地统一栈实际验收入口为 `http://127.0.0.1:18080`，不得写成 8080 已通过**；完整的三仓安装、初始化、启动、登录、评测与停止步骤见 [本地统一栈运行手册](docs/runbooks/local-stack-runbook.md)。开发环境的 Compose API 会自动执行 `pnpm init:dev`（数据库迁移 + 演示账号 + 业务演示数据）。可初始化数据包括：系统角色与分析指标定义（随迁移自动写入）、演示组织与账号（4 个部门、2 个账号）、业务演示数据（示例应用、需求、评论、通知与分析行为事件，仅用于本地联调）。如需为已迁移的数据库手动补充种子数据，请运行：

```powershell
corepack pnpm@10.34.5 init:dev
```

生产环境初始化：部署时在容器外针对生产 `DATABASE_URL` 一次性执行 `corepack pnpm@10.34.5 init:production`（仅数据库迁移，不写入任何演示或业务数据）。

以下凭据仅用于本地开发与测试，严禁在生产环境使用。V1 仅分发 `employee` 与 `super_admin` 两种角色；其余预置角色（如 `application_admin`、`demand_operator`、`organization_admin`）保留定义但不实施分发：

| 员工 ID            | 角色          | 密码                    |
| ------------------ | ------------- | ----------------------- |
| `DEMO-EMPLOYEE`    | `employee`    | `Demo-Employee-2026!`   |
| `DEMO-SUPER-ADMIN` | `super_admin` | `Demo-SuperAdmin-2026!` |

使用 Windows VPN HTTP 代理时，请在首次拉取前将 Rancher Desktop 的容器代理配置为 `http://host.rancher-desktop.internal:7897`（而不是 `127.0.0.1:7897`）。原因与完整启动检查请参见 [Windows Docker Compose 指南](docs/development/windows-docker-compose.md)。
同一套 Compose 工作流在 Windows、macOS 与 Linux 上均可通过 Rancher Desktop、Docker Desktop 或其他基于 Linux 容器的引擎运行；完整的初始化与 Codex 配置检查请参见[跨设备开发指南](docs/development/cross-device-development.md)。

## 本地验证

```powershell
# 静态门禁 + 工作区测试 + 构建；compose 配置与真实库套件在运行时不可用时标 BLOCKED，不计为成功
corepack pnpm@10.34.5 verify:local

# 真实 PostgreSQL 回归套件：需注入 TEST_DATABASE_URL，或本机 Docker daemon 可用
corepack pnpm@10.34.5 test:api-data

# SWC/装饰器元数据输入校验套件（与默认 esbuild 配置分离）
corepack pnpm@10.34.5 test:input-validation
```

`.env.example` 仅含示例值；本地复制为 `.env` 后按需调整。默认 vitest 配置覆盖离线单测与 testcontainers 用例，另有 `vitest.api-data.config.ts`（真库回归）与 `vitest.input-validation.config.ts`（SWC 装饰器元数据）两套专项配置。

## GitHub 交付工作流

开发工作通过 `development` 分支集成，通过 `main` 分支发布。请使用阶段级 `feature/phase-XX-*` 分支，每个任务保持一个 Conventional Commit，并在阶段推进过程中持续更新一个草稿 PR。功能 PR 通过 squash 合并进入 `development`；发布分支通过 release PR 进入 `main`。必要的门禁、评审证据、回滚流程与命名规则请参见[分支与交付指南](docs/development/git-branching.md)和[PR 模板](.github/pull_request_template.md)。

GitHub Actions 是权威的 CI/CD 平台。PR 必须通过 `verify` 与 `container-smoke` 检查。语义化版本标签会将不可变的 SHA 镜像发布到 GHCR，并附带包含镜像摘要、SBOM 与供应链证明的发布清单。生产发布审批由 `production` GitHub Environment 保护。

## 项目文档

- [文档总索引](docs/README.md)
- [当前完整需求基线与业务链路](docs/requirements/README.md)
- [需求—实现—测试追踪矩阵](docs/requirements/traceability.md)
- [统一验收手册与发布门禁](docs/requirements/acceptance.md)
- [开发指南](docs/development/README.md)
- [历史设计与阶段计划](docs/superpowers/README.md)
- [阶段 1 基础计划](docs/superpowers/plans/2026-07-31-ai-hub-phase-01-foundation.md)
- [Windows Docker Compose 指南](docs/development/windows-docker-compose.md)
- [本地统一栈运行手册（安装/初始化/启动/登录/评测/停止）](docs/runbooks/local-stack-runbook.md)
- [跨设备开发指南](docs/development/cross-device-development.md)
- [分支、交付与历史迁移](docs/development/git-branching.md)
- [ADR 0001：React SPA 与 NestJS 模块化单体](docs/adr/0001-modular-monolith.md)
- [ADR 0002：PostgreSQL 事务性 outbox](docs/adr/0002-postgres-outbox.md)
- [ADR 0003：Garage 对象存储](docs/adr/0003-garage-object-storage.md)
