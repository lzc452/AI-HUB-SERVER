/**
 * C01 受控同步脚本：SERVER 主副本 → 两端前端只读快照。
 *
 * 用法：
 *   node packages/contracts/scripts/sync-contracts.mjs            # 同步两端
 *   node packages/contracts/scripts/sync-contracts.mjs --portal   # 仅 PORTAL
 *   node packages/contracts/scripts/sync-contracts.mjs --platform # 仅 PLATFORM
 *   node packages/contracts/scripts/sync-contracts.mjs --dry-run  # 只报告不写入
 *
 * 约束：
 *   - 只覆盖快照运行时 `.ts` 文件与 manifest；不删除保留类文件（*.test.ts 等）。
 *   - 不读取任何 `.env` / 密钥文件；不改动两端既有 API client / View Model / Query key。
 *   - 快照内不生成指向 SERVER 的相对路径引用。
 */

import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DESTINATIONS,
  MASTER_SRC_DIR,
  SERVER_ROOT,
  assertWithin,
  fingerprintFiles,
  isExcludedRuntimeFile,
  isRetainedNonRuntimeFile,
  parseIndexExports,
  sha256Bytes,
  toPosix,
  walkTsFiles,
  readGitMeta,
} from "./contracts-snapshot-common.mjs";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const selected = DESTINATIONS.filter(
  (dest) =>
    (!args.has("--platform") && !args.has("--portal")) ||
    (args.has("--platform") && dest.key === "platform") ||
    (args.has("--portal") && dest.key === "portal"),
);

async function collectMaster() {
  const rels = (await walkTsFiles(MASTER_SRC_DIR)).filter(
    (rel) => !isExcludedRuntimeFile(rel),
  );
  const files = [];
  const buffers = new Map();
  for (const rel of rels) {
    const abs = path.join(MASTER_SRC_DIR, rel);
    const buffer = await readFile(abs);
    const posix = toPosix(rel);
    files.push({
      path: posix,
      sha256: sha256Bytes(buffer),
      size: buffer.byteLength,
    });
    buffers.set(posix, buffer);
  }
  const indexSource = await readFile(
    path.join(MASTER_SRC_DIR, "index.ts"),
    "utf8",
  );
  const exports = parseIndexExports(indexSource);
  return { files, buffers, exports };
}

function buildManifest({ files, exports, destinations }) {
  const git = readGitMeta();
  return {
    schemaVersion: 1,
    kind: "contracts-snapshot",
    generatedAt: new Date().toISOString(),
    source: {
      repo: "AI-HUB-SERVER",
      sourcePath: "packages/contracts/src",
      branch: git.branch,
      headCommit: git.headCommit,
      note:
        git.headCommit === null
          ? "工作树尚无初始提交，版本指纹以逐文件 SHA256 与 masterFingerprint 为准"
          : null,
    },
    exports,
    files,
    masterFingerprint: fingerprintFiles(files),
    excluded: ["**/*.test.ts", "**/*.d.ts"],
    destinations: destinations.map((dest) => ({
      key: dest.key,
      label: dest.label,
      repoRelativeDir: path
        .relative(dest.root, dest.snapshotDir)
        .replaceAll("\\", "/"),
      manifestRelativePath: path
        .relative(dest.root, dest.manifestPath)
        .replaceAll("\\", "/"),
    })),
  };
}

async function syncDestination(dest, master, manifest) {
  const report = { copied: 0, removed: 0, retained: 0, manifest: true };
  const existingRels = (await walkTsFiles(dest.snapshotDir)).map(toPosix);
  const masterRels = new Set(master.files.map((file) => file.path));

  for (const rel of existingRels) {
    if (isRetainedNonRuntimeFile(rel)) {
      report.retained += 1;
      continue;
    }
    if (!masterRels.has(rel)) {
      const abs = assertWithin(dest.snapshotDir, rel);
      if (!dryRun) await unlink(abs);
      report.removed += 1;
    }
  }

  for (const file of master.files) {
    const abs = assertWithin(dest.snapshotDir, file.path);
    const buffer = master.buffers.get(file.path);
    if (!dryRun) {
      await mkdir(path.dirname(abs), { recursive: true });
      await writeFile(abs, buffer);
    }
    report.copied += 1;
  }

  if (!dryRun) {
    await mkdir(path.dirname(dest.manifestPath), { recursive: true });
    await writeFile(
      dest.manifestPath,
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8",
    );
  }
  return report;
}

async function main() {
  const master = await collectMaster();
  const manifest = buildManifest({
    files: master.files,
    exports: master.exports,
    destinations: selected,
  });

  console.log(
    `[sync] 主副本 ${master.files.length} 个运行时文件，` +
      `值导出 ${master.exports.value.length} 个，类型导出 ${master.exports.type.length} 个`,
  );
  console.log(`[sync] masterFingerprint=${manifest.masterFingerprint}`);
  console.log(`[sync] SERVER_ROOT=${SERVER_ROOT}`);

  for (const dest of selected) {
    const report = await syncDestination(dest, master, manifest);
    console.log(
      `[sync] ${dest.key} (${dest.label}): 写入 ${report.copied}，` +
        `清理过期 ${report.removed}，保留非运行时 ${report.retained}，` +
        `manifest=${report.manifest}`,
    );
    console.log(`[sync]   快照目录 ${dest.snapshotDir}`);
    console.log(`[sync]   清单文件 ${dest.manifestPath}`);
  }

  if (dryRun) console.log("[sync] --dry-run：未写入任何文件");
}

main().catch((error) => {
  console.error("[sync] 失败：", error);
  process.exit(1);
});
