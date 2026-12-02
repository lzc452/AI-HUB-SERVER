import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * T-P1-006 数据库 schema/迁移基线静态校验。
 *
 * 只读 packages/database/src 源码：核对表接口数量、迁移注册表与文件一一对应、
 * 编号连续缺口与下一编号。不连数据库、不执行 migrate/seed/verify。
 */

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const migrationsDir = path.join(repoRoot, "packages/database/src/migrations");

async function listMigrationFiles() {
  const entries = await readdir(migrationsDir);
  return entries
    .filter((name) => name.endsWith(".ts"))
    .map((name) => name.replace(/\.ts$/, ""))
    .sort();
}

function registryKeys(migrateSource) {
  return [...migrateSource.matchAll(/^\s*"(\d{4}_[a-z0-9_]+)":/gm)].map(
    (match) => match[1],
  );
}

function functionBody(source, name) {
  const start = source.match(
    new RegExp(`export async function ${name}\\s*\\(`),
  );
  if (!start) return "";
  const after = source.slice(start.index + start[0].length);
  const nextExport = after.search(/\nexport async function /);
  const segment = nextExport < 0 ? after : after.slice(0, nextExport);
  const open = segment.indexOf("{");
  const close = segment.lastIndexOf("}");
  if (open < 0 || close < 0) return "";
  return segment.slice(open + 1, close);
}

test("迁移注册表与 migrations 目录文件一一对应", async () => {
  const files = await listMigrationFiles();
  const migrateSource = await readFile(
    path.join(repoRoot, "packages/database/src/migrate.ts"),
    "utf8",
  );
  const registered = registryKeys(migrateSource);

  assert.deepEqual([...files].sort(), [...registered].sort());
  assert.equal(files.length, 56, "已注册迁移数量应为 56");
});

test("迁移编号：0046/0047 缺号保留，下一编号为 0059，且尚无 0059 文件", async () => {
  const files = await listMigrationFiles();
  const prefixes = files.map((name) => name.slice(0, 4)).sort();

  assert.ok(!prefixes.includes("0046"), "0046 缺号被复用");
  assert.ok(!prefixes.includes("0047"), "0047 缺号被复用");
  assert.equal(prefixes[prefixes.length - 1], "0058");
  assert.ok(
    !files.some((name) => name.startsWith("0059")),
    "不应存在 0059 迁移（本轮不写新域迁移）",
  );

  const expectedNext = "0059";
  assert.equal(
    String(Number(prefixes[prefixes.length - 1]) + 1).padStart(4, "0"),
    expectedNext,
  );
});

test("schema.ts 登记 83 张类型化表，DatabaseSchema 映射条目与之一致", async () => {
  const schema = await readFile(
    path.join(repoRoot, "packages/database/src/schema.ts"),
    "utf8",
  );
  const interfaces = [...schema.matchAll(/export interface (\w+Table)/g)].map(
    (match) => match[1],
  );
  assert.equal(interfaces.length, 83, "类型化表接口数量应为 83");

  const schemaBlock = schema.match(
    /export interface DatabaseSchema\s*\{([\s\S]*?)\n\}/,
  );
  assert.ok(schemaBlock, "未找到 DatabaseSchema");
  const mappings = [...schemaBlock[1].matchAll(/^\s{2}([a-z_]+):/gm)].map(
    (match) => match[1],
  );
  assert.equal(mappings.length, 83, "DatabaseSchema 映射条目应为 83");
  assert.equal(new Set(mappings).size, mappings.length, "表名重复");
});

test("前向迁移 up() 不得 dropTable/dropColumn，全库不得 TRUNCATE；DELETE/UPDATE 清单仅作受控回退登记", async () => {
  const files = await listMigrationFiles();
  const truncate = [];
  const dropInUp = [];
  const controlledDowngrades = [];

  for (const stem of files) {
    const source = await readFile(
      path.join(migrationsDir, `${stem}.ts`),
      "utf8",
    );
    const upBody = functionBody(source, "up");
    const downBody = functionBody(source, "down");

    if (/TRUNCATE/i.test(source)) truncate.push(stem);
    if (/dropTable|dropColumn/i.test(upBody)) dropInUp.push(stem);
    if (/dropTable|dropColumn|DELETE\s+FROM|\bupdate\s/i.test(downBody)) {
      controlledDowngrades.push(stem);
    }
  }

  assert.deepEqual(truncate, [], "迁移中不得出现 TRUNCATE");
  assert.deepEqual(dropInUp, [], "前向迁移 up() 不得包含 dropTable/dropColumn");
  // 信息性登记：这些 down() 仅允许在受控演练环境执行，生产走 forward-fix；
  // up() 内一次性数据清理（DELETE）不在本门禁阻断，登记到执行记录复核。
  assert.ok(controlledDowngrades.length > 0, "未采集到受控回退清单");
});
