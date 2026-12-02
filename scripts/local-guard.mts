/**
 * 本地 reset/seed 命令的防误跑守卫。
 *
 * 约束（D01）：
 * - 只允许连接本机回环地址的本地数据库；拒绝任何远程/内网主机，避免误清生产。
 * - 拒绝 production 环境（与 assertDemoDataSafety 双重防护）。
 * - 守卫只做判断与抛错，不执行任何删除/清理动作。
 */

const LOCAL_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "::1",
  "[::1]",
  "host.docker.internal",
]);

const LOCAL_PROTOCOLS = new Set(["postgres:", "postgresql:"]);

export function assertLocalDatabaseUrl(databaseUrl: string): void {
  if (!databaseUrl || databaseUrl.trim() === "") {
    throw new Error("DATABASE_URL is required");
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL_INVALID: 无法解析连接串");
  }

  if (!LOCAL_PROTOCOLS.has(parsed.protocol)) {
    throw new Error(
      `LOCAL_GUARD:REFUSED_PROTOCOL — 协议 ${parsed.protocol} 不在本地白名单`,
    );
  }

  const host = parsed.hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `LOCAL_GUARD:REFUSED_REMOTE_HOST — 主机 ${host} 非回环地址，reset/seed:local 仅允许连接本地专用库`,
    );
  }
}

export function assertNotProduction(nodeEnv: string | undefined): void {
  if (nodeEnv === "production") {
    throw new Error(
      "LOCAL_GUARD:REFUSED_PRODUCTION — reset/seed:local 禁止在 production 执行",
    );
  }
}
