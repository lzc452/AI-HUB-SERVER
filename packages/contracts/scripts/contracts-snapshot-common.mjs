/**
 * C01 契约快照机制公共模块。
 *
 * 主副本唯一事实源：本仓库 `packages/contracts/src`（运行时 `.ts` 文件）。
 * 前端仓库内落只读快照：
 *   - PLATFORM：`src/contracts-snapshot`（W01 后统一到与 PORTAL 相同的快照目录）
 *   - PORTAL：`src/contracts-snapshot`（新增目录，不接入既有 API client / View Model / Query key）
 *
 * 前端快照不得通过 `../AI-HUB-SERVER` 相对路径回引主副本；本模块只在 SERVER 侧
 * 同步/校验脚本中解析主副本与两端快照位置。
 */

import { readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

/** SERVER 仓库根目录（可用环境变量覆盖，默认由脚本位置上溯三级）。 */
export const SERVER_ROOT = process.env.AIHUB_SERVER_ROOT
  ? path.resolve(process.env.AIHUB_SERVER_ROOT)
  : path.resolve(scriptDir, "..", "..", "..");

export const MASTER_SRC_DIR = path.join(
  SERVER_ROOT,
  "packages",
  "contracts",
  "src",
);

function siblingRoot(envName, fallbackDirName) {
  const envValue = process.env[envName];
  if (envValue) return path.resolve(envValue);
  return path.resolve(SERVER_ROOT, "..", fallbackDirName);
}

/** 两端快照目的地；路径全部落在各自前端仓库内部。 */
export const DESTINATIONS = Object.freeze([
  {
    key: "platform",
    label: "PLATFORM（Console Web 仓库）",
    root: siblingRoot("AIHUB_PLATFORM_ROOT", "AI-HUB-PLATFORM"),
    snapshotDir: path.join(
      siblingRoot("AIHUB_PLATFORM_ROOT", "AI-HUB-PLATFORM"),
      "src",
      "contracts-snapshot",
    ),
    manifestPath: path.join(
      siblingRoot("AIHUB_PLATFORM_ROOT", "AI-HUB-PLATFORM"),
      "src",
      "contracts-snapshot",
      "manifest.json",
    ),
  },
  {
    key: "portal",
    label: "PORTAL（门户仓库）",
    root: siblingRoot("AIHUB_PORTAL_ROOT", "AI-HUB-PORTAL"),
    snapshotDir: path.join(
      siblingRoot("AIHUB_PORTAL_ROOT", "AI-HUB-PORTAL"),
      "src",
      "contracts-snapshot",
    ),
    manifestPath: path.join(
      siblingRoot("AIHUB_PORTAL_ROOT", "AI-HUB-PORTAL"),
      "src",
      "contracts-snapshot",
      "manifest.json",
    ),
  },
]);

/** 不进入快照运行时集合的文件规则。 */
const EXCLUDED_PATTERNS = Object.freeze([/\.test\.ts$/, /\.d\.ts$/]);

/** 快照目录中允许保留、但不计入运行时集合的文件（如历史遗留测试件）。 */
const RETAINED_PATTERNS = Object.freeze([/\.test\.ts$/, /\.d\.ts$/]);

export function isExcludedRuntimeFile(relPath) {
  const normalized = relPath.replaceAll("\\", "/");
  return EXCLUDED_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isRetainedNonRuntimeFile(relPath) {
  const normalized = relPath.replaceAll("\\", "/");
  return RETAINED_PATTERNS.some((pattern) => pattern.test(normalized));
}

/** 递归收集目录下全部 `.ts` 文件，返回 POSIX 相对路径（已排序）。 */
export async function walkTsFiles(dir) {
  const results = [];
  async function walk(current, relBase) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (["node_modules", "dist", ".turbo"].includes(entry.name)) continue;
        await walk(
          path.join(current, entry.name),
          path.join(relBase, entry.name),
        );
        continue;
      }
      if (entry.isFile() && entry.name.endsWith(".ts")) {
        results.push(path.join(relBase, entry.name));
      }
    }
  }
  await walk(dir, "");
  return results.sort();
}

export function sha256Bytes(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function toPosix(relPath) {
  return relPath.replaceAll("\\", "/");
}

/** 解析入口 `index.ts` 的再导出成员：值导出与类型导出分别登记。 */
export function parseIndexExports(source) {
  const collect = (keyword) => {
    const members = [];
    const regex = new RegExp(
      `export\\s+${keyword}\\s*\\{([\\s\\S]*?)\\}\\s*from\\s*"[^"]+";`,
      "g",
    );
    let match;
    while ((match = regex.exec(source)) !== null) {
      for (const raw of match[1].split(",")) {
        const name = raw.trim();
        if (name) members.push(name);
      }
    }
    return members;
  };
  return { value: collect(""), type: collect("type") };
}

/** 由文件清单生成主副本指纹（排序后的规范 JSON 摘要）。 */
export function fingerprintFiles(files) {
  const canonical = JSON.stringify(
    files
      .map((file) => ({ p: file.path, h: file.sha256, s: file.size }))
      .sort((a, b) => a.p.localeCompare(b.p)),
  );
  return sha256Bytes(Buffer.from(canonical, "utf8"));
}

/** 读取 SERVER 仓库 git 元信息；无初始提交或非 git 环境时返回 null。 */
export function readGitMeta() {
  const meta = { branch: null, headCommit: null };
  try {
    meta.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: SERVER_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    meta.branch = null;
  }
  try {
    meta.headCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: SERVER_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    meta.headCommit = null;
  }
  return meta;
}

/** 校验相对路径未越出基准目录（防快照目录内出现 `..` 逃逸）。 */
export function assertWithin(baseDir, targetPath) {
  const resolved = path.resolve(baseDir, targetPath);
  const base = path.resolve(baseDir);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error(`路径越界：${targetPath}`);
  }
  return resolved;
}
