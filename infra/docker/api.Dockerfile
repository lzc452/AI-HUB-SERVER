ARG NODE_IMAGE=node:24.15.0-bookworm-slim
ARG DOCKER_CLI_IMAGE=docker:29.4.1-cli
# 可选 npm registry 覆盖；仅本地/离线镜像构建传入，生产留空保持默认源。
ARG NPM_CONFIG_REGISTRY=

FROM ${DOCKER_CLI_IMAGE} AS docker-cli

FROM ${NODE_IMAGE} AS workspace
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /workspace
ARG NPM_CONFIG_REGISTRY
RUN corepack enable \
  && if [ -n "${NPM_CONFIG_REGISTRY}" ]; then export COREPACK_NPM_REGISTRY="${NPM_CONFIG_REGISTRY}"; fi \
  && corepack prepare pnpm@10.34.5 --activate
RUN if [ -n "${NPM_CONFIG_REGISTRY}" ]; then pnpm config set registry "${NPM_CONFIG_REGISTRY}"; fi
COPY . .
RUN pnpm install --frozen-lockfile

FROM workspace AS development
CMD ["pnpm", "--filter", "@ai-hub/api", "dev"]

FROM workspace AS test
COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker-cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
CMD ["pnpm", "verify"]

FROM workspace AS production
ENV NODE_ENV=production
RUN pnpm --filter @ai-hub/api build \
  && pnpm prune --prod \
  && useradd -m -u 1001 appuser
# 生产镜像以非 root 用户运行；/workspace 由 root 创建，chown 给 appuser 保证可写
# （迁移与日志临时输出需要）。
RUN chown -R appuser:appuser /workspace
USER appuser
# prune --prod 后 tsx（root devDep）被移除；migrate 脚本通过 api 自带的
# @swc-node/register（在 dependencies 中）以 ESM loader 方式执行 TS。
# 切到 apps/api 目录运行以保证 swc-node 可被 Node 解析。
CMD ["sh", "-c", "cd apps/api && node --import @swc-node/register/esm-register ../../scripts/migrate.mts && exec pnpm --filter @ai-hub/api start"]
