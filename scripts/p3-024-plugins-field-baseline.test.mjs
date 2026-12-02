import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P3-024 DSH 插件列表/详情字段对齐静态校验。
 *
 * 只读后端源码：核对 native plugins 公开读投影与字段白名单。
 * 读模型无证据的评分/下载/收藏冒充、verified、topics、manifest、头像、
 * 详情装配字段均不补；metadata 自由键只能随行内 jsonb 透传，后端不构造。
 * 不连数据库、不执行 migrate/seed/verify。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const DTO = read("packages/server/src/portal/portal.dto.ts");
const TYPES = read("packages/server/src/portal/portal.types.ts");
const SCHEMA = read("packages/database/src/schema.ts");
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
const CONTROLLER_TEST = read(
  "packages/server/src/portal/portal.controller.test.ts",
);
const E2E = read("apps/api/test/portal-anonymous.e2e-spec.ts");

const ROUTE_RE = /\n  @(?:Get|Post|Put|Patch|Delete)\(/;
const METHOD_RE = /\n  (?:async )?[a-zA-Z_]+\(/;

function methodBlock(source, marker, nextRe = ROUTE_RE) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `未找到方法块 ${marker}`);
  const rest = source.slice(start + marker.length);
  const m = nextRe.exec(rest);
  return m
    ? source.slice(start, start + marker.length + m.index)
    : source.slice(start);
}

function interfaceBlock(source, name) {
  const start = source.indexOf(`export interface ${name}`);
  assert.ok(start >= 0, `未找到接口 ${name}`);
  const end = source.indexOf("\n}", start);
  return source.slice(start, end);
}

test("插件列表/详情路由匿名放行并委托 plugin 读链路", () => {
  const listBlock = methodBlock(CONTROLLER, '@Get("plugins")');
  assert.ok(listBlock.includes("@OptionalAuth()"), "列表路由缺少匿名装饰器");
  assert.ok(listBlock.includes("this.portal.list("), "列表未委托服务");
  assert.ok(listBlock.includes('"plugin"'), "列表类型应为 plugin");
  assert.ok(listBlock.includes("actor ?? null"), "未以匿名 null actor 调用");

  const detailBlock = methodBlock(
    CONTROLLER,
    '@Get("plugins/:ownerEmployeeId/:slug")',
  );
  assert.ok(detailBlock.includes("@OptionalAuth()"), "详情路由缺少匿名装饰器");
  assert.ok(detailBlock.includes("this.portal.detail("), "详情未委托服务");
  assert.ok(detailBlock.includes('"plugin"'), "详情类型应为 plugin");

  assert.ok(
    !CONTROLLER.includes("plugins/categories"),
    "不应注册独立插件分类端点（复用全局 /categories）",
  );
  assert.ok(
    !/plugins[^\n]*readme/i.test(CONTROLLER),
    "不应注册插件 readme 子端点",
  );
});

test("列表查询 DTO 不登记 verified scope/评分/下载/安装参数", () => {
  const dtoStart = DTO.indexOf("export class PortalListQueryDto");
  const dtoEnd = DTO.indexOf("\n}", dtoStart);
  const dtoBlock = DTO.slice(dtoStart, dtoEnd);
  for (const param of [
    "scope",
    "verified",
    "downloads",
    "installs",
    "rating",
  ]) {
    assert.ok(!dtoBlock.includes(`${param}?`), `不应登记查询参数 ${param}`);
  }
});

test("插件表无评分/下载/安装/verified/topics/manifest/头像列", () => {
  const pluginTable = interfaceBlock(SCHEMA, "PortalPluginsTable");
  for (const column of [
    "rating_average",
    "rating_count",
    "downloads",
    "installs",
    "verified",
    "topics",
    "manifest",
    "avatar_url",
    "icon_url",
  ]) {
    assert.ok(!pluginTable.includes(column), `插件表不应含列 ${column}`);
  }
});

test("Portal 条目投影白名单不含评分/下载/verified/topics/manifest/头像字段", () => {
  const item = interfaceBlock(TYPES, "PortalResourceItem");
  for (const field of [
    "stars",
    "downloads",
    "installs",
    "ratingAverage",
    "ratingCount",
    "verified",
    "topics",
    "manifest",
    "iconUrl",
    "avatarUrl",
    "repositoryUrl",
    "syncStatus",
    "readme",
    "installCommand",
    "compatibility",
  ]) {
    assert.ok(!item.includes(field), `条目投影不应含字段 ${field}`);
  }
  assert.ok(item.includes("favoriteCount"), "收藏计数应在投影白名单内");
  assert.ok(item.includes("isFavorited"), "收藏布尔应在投影白名单内");
});

test("native 读模型只透传行内 metadata，不装配 app 专属详情字段", () => {
  const listNative = methodBlock(
    REPOSITORY,
    "private async listNativeRows(",
    METHOD_RE,
  );
  const findNative = methodBlock(
    REPOSITORY,
    "private async findNative(",
    METHOD_RE,
  );
  for (const block of [listNative, findNative]) {
    for (const field of [
      "iconUrl",
      "screenshots",
      "compatibility",
      "securityStatus",
      "overview",
      "readme",
    ]) {
      assert.ok(!block.includes(field), `native 查询不应装配 ${field}`);
    }
    assert.ok(block.includes("r.metadata"), "native 行内 metadata 应进入投影");
  }
  // app 专属聚合只在 buildApplicationMetadata 链路内，不被 native 复用。
  assert.ok(REPOSITORY.includes("buildApplicationMetadata"));
  assert.ok(
    !findNative.includes("buildApplicationMetadata"),
    "插件详情不应调用 app metadata 装配",
  );
});

test("stars/downloads/installs 排序归一到收藏分，不新造评分或下载聚合", () => {
  assert.ok(
    REPOSITORY.includes("favorite_count desc, updated_at desc"),
    "无计数列时应归一到收藏分排序",
  );
  const listNative = methodBlock(
    REPOSITORY,
    "private async listNativeRows(",
    METHOD_RE,
  );
  for (const aggregate of ["rating", "download_count", "install_count"]) {
    assert.ok(
      !listNative.includes(aggregate),
      `native 列表不应聚合 ${aggregate}`,
    );
  }
});

test("定向测试覆盖插件列表空态/详情透传/404/匿名边界", () => {
  assert.ok(CONTROLLER_TEST.includes("插件列表匿名"));
  assert.ok(CONTROLLER_TEST.includes("插件详情匿名"));
  assert.ok(CONTROLLER_TEST.includes("插件详情 NOT_FOUND"));
  assert.ok(SERVICE_TEST.includes("插件列表匿名"));
  assert.ok(SERVICE_TEST.includes("插件详情匿名"));
  assert.ok(E2E.includes("无凭据 GET 插件列表"));
  assert.ok(E2E.includes("插件详情不存在"));
});
