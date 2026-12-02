// 只读 Docker Engine API 清单（经 dockerd npipe，不依赖被拦截的 docker.exe）。
// 用途：E03 清理前后记录容器/卷/网络/镜像清单，比对其他项目资源未被变更。
import net from "node:net";
import { writeFileSync } from "node:fs";

const PIPE = "\\\\.\\pipe\\docker_engine";
const API = "/v1.43";

function decodeChunked(body) {
  const chunks = [];
  let pos = 0;
  while (pos < body.length) {
    const lineEnd = body.indexOf("\r\n", pos);
    if (lineEnd < 0) break;
    const sizeLine = body.slice(pos, lineEnd);
    const size = Number.parseInt(sizeLine.split(";")[0].trim(), 16);
    if (!Number.isFinite(size) || size === 0) break;
    const start = lineEnd + 2;
    chunks.push(body.slice(start, start + size));
    pos = start + size + 2;
  }
  return chunks.join("");
}

function engineRequest(pathName) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ path: PIPE });
    let body = "";
    let settled = false;
    const done = (err, data) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      err ? reject(err) : resolve(data);
    };
    sock.once("error", (err) => done(err));
    sock.on("connect", () => {
      sock.write(
        `GET ${API}${pathName} HTTP/1.1\r\nHost: docker\r\nConnection: close\r\n\r\n`,
      );
    });
    sock.on("data", (chunk) => {
      body += chunk.toString();
    });
    sock.on("end", () => {
      const sep = body.indexOf("\r\n\r\n");
      const header = sep >= 0 ? body.slice(0, sep) : "";
      let raw = sep >= 0 ? body.slice(sep + 4) : body;
      if (/transfer-encoding:\s*chunked/i.test(header)) {
        raw = decodeChunked(raw);
      }
      try {
        done(null, JSON.parse(raw));
      } catch (err) {
        done(err, raw);
      }
    });
  });
}

async function main() {
  const [containers, volumes, networks, images] = await Promise.all([
    engineRequest("/containers/json?all=1"),
    engineRequest("/volumes"),
    engineRequest("/networks"),
    engineRequest("/images/json"),
  ]);
  for (const [name, value] of Object.entries({
    containers,
    networks,
    images,
  })) {
    if (!Array.isArray(value)) {
      throw new Error(`Docker ${name} API 返回异常：${JSON.stringify(value)}`);
    }
  }
  const inventory = {
    collectedAt: new Date().toISOString(),
    containers: (containers ?? []).map((c) => ({
      id: c.Id,
      names: c.Names,
      image: c.Image,
      state: c.State,
      status: c.Status,
      labels: c.Labels ?? {},
    })),
    volumes: (volumes?.Volumes ?? []).map((v) => ({
      name: v.Name,
      driver: v.Driver,
      labels: v.Labels ?? {},
      mountpoint: v.Mountpoint,
    })),
    networks: (networks ?? []).map((n) => ({
      id: n.Id,
      name: n.Name,
      driver: n.Driver,
      labels: n.Labels ?? {},
      scope: n.Scope,
    })),
    images: (images ?? []).map((i) => ({
      id: i.Id,
      repoTags: i.RepoTags ?? [],
      size: i.Size,
    })),
  };
  const out = process.argv[2];
  if (out)
    writeFileSync(out, `${JSON.stringify(inventory, null, 2)}\n`, "utf8");
  const summary = {
    containers: inventory.containers.length,
    volumes: inventory.volumes.length,
    networks: inventory.networks.length,
    images: inventory.images.length,
    containerNames: inventory.containers.map((c) => c.names.join(",")),
    volumeNames: inventory.volumes.map((v) => v.name),
    networkNames: inventory.networks.map((n) => n.name),
  };
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err?.message ?? String(err));
  process.exitCode = 1;
});
