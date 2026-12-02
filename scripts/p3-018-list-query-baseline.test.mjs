import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

function readText(relativePath) {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function region(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `未找到起始标记 ${startMarker}`);
  const end =
    endMarker === undefined
      ? source.length
      : source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `未找到结束标记 ${endMarker}`);
  return source.slice(start, end);
}

const dto = readText("packages/server/src/portal/portal.dto.ts");
const types = readText("packages/server/src/portal/portal.types.ts");
const repo = readText("packages/server/src/portal/portal.repository.ts");
const schema = readText("packages/database/src/schema.ts");
const serverTest = readText(
  "packages/server/src/portal/portal.list-query.test.ts",
);
const apiTest = readText("apps/api/test/portal-list-query.e2e-spec.ts");
const validationTest = readText(
  "apps/api/test/portal-list-validation.e2e-spec.ts",
);
const validationConfig = readText("apps/api/vitest.input-validation.config.ts");

const TARGET_SORT_BY = [
  "score",
  "updated_at",
  "stars",
  "downloads",
  "installs",
];

test("DTO 登记 q/category 参数与目标五值排序枚举，旧别名保留", () => {
  const listDto = region(
    dto,
    "export class PortalListQueryDto",
    "export class",
  );
  assert.match(listDto, /\bq\?:\s*string/);
  assert.match(listDto, /\bcategory\?:\s*string/);
  assert.match(listDto, /\bquery\?:\s*string/);
  for (const value of TARGET_SORT_BY) {
    assert.match(listDto, new RegExp(`"${value}"`));
  }
  // 旧契约别名 latest/name 继续兼容既有调用方。
  assert.match(listDto, /"latest"/);
  assert.match(listDto, /"name"/);
});

test("DTO 不新增 source / API Key 筛选参数", () => {
  const listDto = region(
    dto,
    "export class PortalListQueryDto",
    "export class",
  );
  for (const forbidden of [
    /\bsource\??:/,
    /\bapiKey\??:/,
    /\bapi_key\??:/,
    /\bkeyword\??:/,
  ]) {
    assert.equal(
      forbidden.test(listDto),
      false,
      `列表 DTO 不应含 ${forbidden.source}`,
    );
  }
});

test("PortalListInput 携带 category，排序类型覆盖目标五值", () => {
  const inputBlock = region(
    types,
    "export interface PortalListInput",
    "export interface",
  );
  assert.match(inputBlock, /\bcategory\?:\s*string/);
  for (const value of TARGET_SORT_BY) {
    assert.match(types, new RegExp(`"${value}"`));
  }
});

test("app 列表与计数查询按目录元数据 category_id 过滤", () => {
  const categoryExists =
    /application_catalog_metadata cm[\s\S]*?cm\.category_id = \$\{categoryFilter\}/;
  const listBlock = region(repo, "async listResources", "async findResource");
  const listHits = listBlock.match(categoryExists);
  assert.ok(listHits, "app 列表 SQL 缺少 category EXISTS 条件");
  const countHits = listBlock.match(categoryExists);
  assert.ok(countHits, "app 计数 SQL 缺少 category EXISTS 条件");
});

test("native 资源列表无 category/source/下载安装计数列引用", () => {
  const nativeBlock = region(
    repo,
    "private async listNativeRows",
    "private async findNative",
  );
  for (const column of [
    "category_id",
    "source",
    "install_count",
    "download_count",
    "star_count",
  ]) {
    assert.equal(
      new RegExp(`\\b${column}\\b`).test(nativeBlock),
      false,
      `native 列表 SQL 不应引用 ${column}（无列证据）`,
    );
  }
});

test("portal native 表 schema 无分类/来源/下载/安装/评分计数列", () => {
  for (const table of [
    "PortalSkillsTable",
    "PortalPluginsTable",
    "PortalMcpsTable",
  ]) {
    const block = region(schema, `export interface ${table}`, "}");
    for (const column of [
      "category_id",
      "source",
      "install_count",
      "download_count",
      "star_count",
    ]) {
      assert.equal(
        new RegExp(`\\b${column}\\b`).test(block),
        false,
        `${table} 不应声明 ${column}`,
      );
    }
  }
});

test("排序映射只落到读模型已有列：收藏分或更新时间，名称升序", () => {
  const orderBlock = region(repo, "const order =", "const viewerEmployeeId");
  assert.match(orderBlock, /name asc/);
  assert.match(orderBlock, /updated_at desc/);
  assert.match(orderBlock, /favorite_count desc/);
  for (const unsupported of ["install_count", "download_count", "stars desc"]) {
    assert.equal(orderBlock.includes(unsupported), false);
  }
});

test("不回填目标 13 个 kebab 分类 key 到后端目录", () => {
  const targetKeys = [
    "pay-skill",
    "office-efficiency",
    "content-creation",
    "dev-programming",
    "data-analysis",
    "design-media",
    "ai-agent",
    "knowledge-management",
    "business-ops",
    "education",
    "professional",
    "it-ops-security",
    "life-service",
  ];
  for (const key of targetKeys) {
    assert.equal(dto.includes(key), false);
    assert.equal(types.includes(key), false);
  }
});

test("定向测试覆盖关键词/分类透传、排序放行、非法 400 与分页回落", () => {
  assert.match(serverTest, /q 优先于旧 query 别名/);
  assert.match(serverTest, /category 去除空白/);
  assert.match(serverTest, /把关键词、分类与分页参数透传/);

  assert.match(apiTest, /sortBy=updated_at&page=2&pageSize=24/);
  assert.match(apiTest, /page=abc&pageSize=xyz/);
  for (const value of TARGET_SORT_BY) {
    assert.match(apiTest, new RegExp(`"${value}"`));
  }

  assert.match(validationTest, /trending/);
  assert.match(validationTest, /newest/);
  assert.match(validationConfig, /portal-list-validation\.e2e-spec\.ts/);
});

test("边界禁区：列表链路不新增写库、迁移或权限码", () => {
  for (const write of ["insert into portal_", "alter table", "create table"]) {
    assert.equal(repo.toLowerCase().includes(write), false);
  }
  assert.equal(/PORTAL_LIST/.test(dto), false);
});
