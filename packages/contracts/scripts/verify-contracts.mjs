/**
 * C01 只读一致性检查脚本。
 *
 * 用法：
 *   node packages/contracts/scripts/verify-contracts.mjs             # 两端 + 主副本漂移比对
 *   node packages/contracts/scripts/verify-contracts.mjs --portal   # 仅 PORTAL
 *   node packages/contracts/scripts/verify-contracts.mjs --platform # 仅 PLATFORM
 *   node packages/contracts/scripts/verify-contracts.mjs --no-master # 不回连主副本
 *
 * 检查项（全部只读，不写快照）：
 *   1. manifest 存在且 schemaVersion=1；
 *   2. manifest 登记的每个文件存在、SHA256 与大小一致；
 *   3. 快照目录无未登记的运行时 `.ts` 文件（保留类测试件除外）；
 *   4. 快照 `index.ts` 的值/类型导出集合与 manifest 一致；
 *   5. manifest 指纹自洽；开启主副本比对时，与当前 SERVER 主副本无漂移。
 *
 * 退出码：0 全部通过；1 存在不一致。
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  DESTINATIONS,
  MASTER_SRC_DIR,
  fingerprintFiles,
  isExcludedRuntimeFile,
  isRetainedNonRuntimeFile,
  parseIndexExports,
  sha256Bytes,
  toPosix,
  walkTsFiles,
} from "./contracts-snapshot-common.mjs";

const args = new Set(process.argv.slice(2));
const skipMaster = args.has("--no-master");
const asJson = args.has("--json");

const selected = DESTINATIONS.filter(
  (dest) =>
    (!args.has("--platform") && !args.has("--portal")) ||
    (args.has("--platform") && dest.key === "platform") ||
    (args.has("--portal") && dest.key === "portal"),
);

function setEqual(a, b) {
  return a.length === b.length && a.every((item) => b.includes(item));
}

async function collectMaster() {
  const rels = (await walkTsFiles(MASTER_SRC_DIR)).filter(
    (rel) => !isExcludedRuntimeFile(rel),
  );
  const map = new Map();
  for (const rel of rels) {
    const buffer = await readFile(path.join(MASTER_SRC_DIR, rel));
    map.set(toPosix(rel), {
      sha256: sha256Bytes(buffer),
      size: buffer.byteLength,
    });
  }
  return map;
}

async function verifyDestination(dest, masterMap) {
  const failures = [];
  const warnings = [];

  let manifest;
  try {
    manifest = JSON.parse(await readFile(dest.manifestPath, "utf8"));
  } catch (error) {
    failures.push(`manifest 无法读取：${error.message}`);
    return { dest, failures, warnings };
  }

  if (manifest.schemaVersion !== 1) {
    failures.push(`manifest.schemaVersion 异常：${manifest.schemaVersion}`);
  }
  if (manifest.kind !== "contracts-snapshot") {
    failures.push(`manifest.kind 异常：${manifest.kind}`);
  }

  const manifestFiles = new Map(
    manifest.files.map((file) => [file.path, file]),
  );

  for (const file of manifest.files) {
    const abs = path.join(dest.snapshotDir, file.path);
    let buffer;
    try {
      buffer = await readFile(abs);
    } catch {
      failures.push(`快照文件缺失：${file.path}`);
      continue;
    }
    const actual = {
      sha256: sha256Bytes(buffer),
      size: buffer.byteLength,
    };
    if (actual.sha256 !== file.sha256) {
      failures.push(`SHA256 不一致：${file.path}`);
    }
    if (actual.size !== file.size) {
      failures.push(
        `大小不一致：${file.path}（manifest=${file.size}，实际=${actual.size}）`,
      );
    }
  }

  const existingRels = (await walkTsFiles(dest.snapshotDir)).map(toPosix);
  for (const rel of existingRels) {
    if (isRetainedNonRuntimeFile(rel)) {
      warnings.push(`保留非运行时文件：${rel}`);
      continue;
    }
    if (!manifestFiles.has(rel)) {
      failures.push(`存在未登记的运行时快照文件：${rel}`);
    }
  }

  try {
    const indexSource = await readFile(
      path.join(dest.snapshotDir, "index.ts"),
      "utf8",
    );
    const snapshotExports = parseIndexExports(indexSource);
    if (!setEqual(snapshotExports.value, manifest.exports.value)) {
      failures.push(
        `值导出集合与 manifest 不一致：快照=[${snapshotExports.value.join(",")}]`,
      );
    }
    if (!setEqual(snapshotExports.type, manifest.exports.type)) {
      failures.push("类型导出集合与 manifest 不一致");
    }
  } catch (error) {
    failures.push(`index.ts 无法读取：${error.message}`);
  }

  const fingerprint = fingerprintFiles(manifest.files);
  if (fingerprint !== manifest.masterFingerprint) {
    failures.push("manifest masterFingerprint 自洽校验失败");
  }

  if (masterMap !== null) {
    for (const [rel, master] of masterMap) {
      const snapshot = manifestFiles.get(rel);
      if (!snapshot) {
        failures.push(`主副本新增文件未同步到快照：${rel}`);
        continue;
      }
      if (snapshot.sha256 !== master.sha256) {
        failures.push(`与主副本漂移：${rel}`);
      }
    }
    for (const file of manifest.files) {
      if (!masterMap.has(file.path)) {
        failures.push(`快照文件在主副本已不存在：${file.path}`);
      }
    }
  }

  return { dest, failures, warnings };
}

async function main() {
  const masterMap = skipMaster ? null : await collectMaster();
  const results = [];

  for (const dest of selected) {
    results.push(await verifyDestination(dest, masterMap));
  }

  const totalFailures = results.reduce(
    (sum, result) => sum + result.failures.length,
    0,
  );

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          pass: totalFailures === 0,
          masterDriftChecked: masterMap !== null,
          results: results.map((result) => ({
            key: result.dest.key,
            failures: result.failures,
            warnings: result.warnings,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    for (const result of results) {
      const status = result.failures.length === 0 ? "PASS" : "FAIL";
      console.log(`[verify] ${result.dest.key}: ${status}`);
      for (const warning of result.warnings) console.log(`  · ${warning}`);
      for (const failure of result.failures) console.error(`  ✗ ${failure}`);
    }
    console.log(
      `[verify] 汇总：${totalFailures === 0 ? "全部通过" : `${totalFailures} 项不一致`}` +
        `（主副本漂移比对：${masterMap !== null ? "已启用" : "已跳过"}）`,
    );
  }

  process.exit(totalFailures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("[verify] 失败：", error);
  process.exit(1);
});
