import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
/**
 * 本地独立验证链（verify:local）。
 *
 * 与 CI 用的 `pnpm verify` 区别：Docker/真实数据库相关检查在本地不可用时
 * 明确标记为 BLOCKED，而不是静默跳过或记为成功；退出码区分：
 *  - 0：所有可执行检查通过，且无 Docker 阻塞项；
 *  - 1：任一静态检查或 Docker 检查失败；
 *  - 2：静态检查通过，但存在因 Docker/数据库不可用而 BLOCKED 的检查。
 *
 * 真实库套件（test:api-data）只在 TEST_DATABASE_URL 已注入或容器运行时
 * 可探测到时执行；否则登记为 BLOCKED。
 *
 * Docker 探测口径：`docker` CLI 可能被本机安全策略拦截（拒绝访问），
 * 但 daemon 的 npipe 与官方独立 compose 插件仍然可达。因此探测顺序为：
 *  1. `docker version` CLI 成功；
 *  2. Windows 下官方 compose 插件经 npipe 执行 `compose ps` 成功。
 *  仅当两者都不可用时才判 daemon 不可用。路径可被环境变量覆盖：
 *  `DOCKER_COMPOSE_PLUGIN`、`DOCKER_HOST`。
 */

const DEFAULT_COMPOSE_PLUGIN =
  "C:\\Program Files\\Rancher Desktop\\resources\\resources\\win32\\docker-cli-plugins\\docker-compose.exe";
const DEFAULT_DOCKER_HOST = "npipe:////./pipe/docker_engine";

const staticCommands = Object.freeze([
  "pnpm contracts:verify",
  "pnpm format:check",
  "pnpm lint",
  "pnpm typecheck",
  "pnpm boundaries",
  "pnpm test",
  "pnpm test:input-validation",
  "pnpm build",
  "node scripts/verify-doc-links.mjs",
  "node scripts/repository-governance.mjs",
]);

function composePluginPath() {
  return process.env.DOCKER_COMPOSE_PLUGIN || DEFAULT_COMPOSE_PLUGIN;
}

function dockerHost() {
  return process.env.DOCKER_HOST || DEFAULT_DOCKER_HOST;
}

function composeCommand(args) {
  const plugin = composePluginPath();
  return `"${plugin}" -H ${dockerHost()} ${args}`;
}

function probeDockerCli() {
  const cli = spawnSync("docker version --format {{.Server.Version}}", {
    shell: true,
    stdio: "ignore",
  });
  return cli.status === 0;
}

function probeComposeDaemon() {
  const plugin = composePluginPath();
  if (!existsSync(plugin)) return false;
  // 经官方独立插件直连 npipe 探测 daemon：`ps` 会与守护进程通信，
  // 守护不可达时非零退出；不依赖被拦截的 docker.exe。
  const ps = spawnSync(
    `"${plugin}" -H ${dockerHost()} -f compose.yaml ps --quiet`,
    { shell: true, stdio: "ignore" },
  );
  return ps.status === 0;
}

function probeDocker() {
  if (probeDockerCli()) {
    return { available: true, reason: "docker CLI 与 daemon 可达" };
  }
  if (process.platform === "win32" && probeComposeDaemon()) {
    return {
      available: true,
      reason: "docker.exe 被拦截，官方 compose 插件经 npipe 可达 daemon",
    };
  }
  return { available: false, reason: "容器运行时不可用" };
}

function probeRuntime() {
  const docker = probeDocker();
  return {
    databaseUrl: Boolean(process.env.TEST_DATABASE_URL),
    docker: docker.available,
    dockerReason: docker.reason,
  };
}

function dockerCommands(probe) {
  return [
    {
      label: "compose-config",
      command: composeCommand(
        "-f compose.yaml -f compose.test.yaml config --quiet",
      ),
      needsDocker: true,
    },
    {
      label: "api-data",
      command: "pnpm test:api-data",
      needsDocker: false,
      // test:api-data 可由 TEST_DATABASE_URL 驱动，不强制 docker daemon。
      availableWhen: (p) => p.databaseUrl || p.docker,
    },
  ];
}

function run(command) {
  return spawnSync(command, { shell: true, stdio: "inherit" });
}

export function verifyLocal(probe = probeRuntime(), runner = run) {
  const results = [];

  for (const command of staticCommands) {
    const result = runner(command);
    results.push({
      label: command,
      status: result.status === 0 ? "PASS" : "FAIL",
      exitCode: result.status ?? 1,
    });
    if (result.status !== 0) {
      return finalize(results, 1);
    }
  }

  for (const item of dockerCommands(probe)) {
    const available = item.needsDocker
      ? probe.docker
      : item.availableWhen(probe);
    if (!available) {
      results.push({ label: item.label, status: "BLOCKED", exitCode: null });
      continue;
    }
    const result = runner(item.command);
    results.push({
      label: item.label,
      status: result.status === 0 ? "PASS" : "FAIL",
      exitCode: result.status ?? 1,
    });
    if (result.status !== 0) {
      return finalize(results, 1);
    }
  }

  const blocked = results.some((item) => item.status === "BLOCKED");
  return finalize(results, blocked ? 2 : 0, probe);
}

function finalize(results, exitCode, probe) {
  for (const item of results) {
    let detail = `exit=${item.exitCode}`;
    if (item.status === "BLOCKED") {
      const reason =
        probe && probe.dockerReason && !probe.docker
          ? probe.dockerReason
          : "运行时不可用";
      detail = `BLOCKED: ${reason}，未执行（不计为成功）`;
    }
    console.log(`[${item.status}] ${item.label} (${detail})`);
  }
  return { exitCode, results };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { exitCode } = verifyLocal();
  process.exitCode = exitCode;
}
