import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P3-025 MCP 列表/详情字段对齐静态校验。
 *
 * 只读后端源码：核对 native mcps 公开读投影与字段白名单。
 * connectionType/healthStatus/tools/configTemplate/authentication 等只能随行内
 * metadata jsonb 透传，后端不构造、不做工具形状守卫；无证据字段不补。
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

test("MCP 列表/详情路由匿名放行；详情不带 owner 段委托 mcp 读链路", () => {
  const listBlock = methodBlock(CONTROLLER, '@Get("mcps")');
  assert.ok(listBlock.includes("@OptionalAuth()"), "列表路由缺少匿名装饰器");
  assert.ok(listBlock.includes("this.portal.list("), "列表未委托服务");
  assert.ok(listBlock.includes('"mcp"'), "列表类型应为 mcp");
  assert.ok(listBlock.includes("actor ?? null"), "未以匿名 null actor 调用");

  const detailBlock = methodBlock(CONTROLLER, '@Get("mcps/:slug")');
  assert.ok(detailBlock.includes("@OptionalAuth()"), "详情路由缺少匿名装饰器");
  assert.ok(detailBlock.includes("this.portal.detail("), "详情未委托服务");
  assert.ok(detailBlock.includes('"mcp"'), "详情类型应为 mcp");
  assert.ok(
    detailBlock.includes("null, slug"),
    "MCP 详情不应带 owner 段，owner 应传 null",
  );

  assert.ok(
    !CONTROLLER.includes("mcp/categories"),
    "不应注册独立 MCP 分类端点（复用全局 /categories）",
  );
  assert.ok(
    !/mcps?[^\n]*readme/i.test(CONTROLLER),
    "不应注册 MCP readme 子端点",
  );
});

test("列表查询 DTO 不登记 order 方向/scope/verified/工具明细参数", () => {
  const dtoStart = DTO.indexOf("export class PortalListQueryDto");
  const dtoEnd = DTO.indexOf("\n}", dtoStart);
  const dtoBlock = DTO.slice(dtoStart, dtoEnd);
  for (const param of [
    "order",
    "scope",
    "verified",
    "connectionType",
    "healthStatus",
  ]) {
    assert.ok(!dtoBlock.includes(`${param}?`), `不应登记查询参数 ${param}`);
  }
});

test("MCP 表无 publisher/repoUrl/stats/tools/连接类型/健康状态列", () => {
  const mcpTable = interfaceBlock(SCHEMA, "PortalMcpsTable");
  for (const column of [
    "publisher",
    "publisher_type",
    "repo_url",
    "stats",
    "tools",
    "config_template",
    "authentication",
    "connection_type",
    "health_status",
  ]) {
    assert.ok(!mcpTable.includes(column), `MCP 表不应含列 ${column}`);
  }
});

test("Portal 条目投影白名单不含 MCP 专属字段", () => {
  const item = interfaceBlock(TYPES, "PortalResourceItem");
  for (const field of [
    "connectionType",
    "healthStatus",
    "tools",
    "configTemplate",
    "authentication",
    "publisher",
    "publisherType",
    "repoUrl",
    "stats",
  ]) {
    assert.ok(!item.includes(field), `条目投影不应含字段 ${field}`);
  }
  assert.ok(item.includes("favoriteCount"), "收藏计数应在投影白名单内");
  assert.ok(item.includes("metadata"), "行内 metadata 应进入投影");
});

test("native 读模型只透传行内 metadata，不构造 MCP 专属字段与工具守卫", () => {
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
      "connectionType",
      "healthStatus",
      "configTemplate",
      "authentication",
      "publisher",
      "repoUrl",
    ]) {
      assert.ok(!block.includes(field), `native 查询不应装配 ${field}`);
    }
    assert.ok(block.includes("r.metadata"), "native 行内 metadata 应进入投影");
  }
  assert.ok(
    !findNative.includes("buildApplicationMetadata"),
    "MCP 详情不应调用 app metadata 装配",
  );
  // 工具数组形状守卫属前端职责；后端读链路不解析/校验 tools 元素。
  for (const portalFile of [REPOSITORY, SERVICE, CONTROLLER]) {
    assert.ok(
      !portalFile.includes("isMcpToolInfo"),
      "后端不应复用前端工具守卫",
    );
  }
});

test("定向测试覆盖 MCP 列表空态/详情无 owner 透传/404/匿名边界", () => {
  assert.ok(CONTROLLER_TEST.includes("MCP 列表匿名"));
  assert.ok(CONTROLLER_TEST.includes("MCP 详情不带 owner"));
  assert.ok(SERVICE_TEST.includes("MCP 列表匿名"));
  assert.ok(SERVICE_TEST.includes("MCP 详情不带 owner"));
  assert.ok(E2E.includes("无凭据 GET MCP 列表"));
  assert.ok(E2E.includes("MCP 详情不带 owner 段"));
});
