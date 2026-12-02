import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P3-027 专家包列表/详情/批量成员对齐静态校验。
 *
 * 只读后端源码：核对 packages 列表 q/排序/分页、详情 published 成员约束、
 * 公开批量只读 {count, items, missing} 契约。batch 不落请求体、不写库；
 * 无列证据的角色/安全/来源/行业/徽章/收藏下载评分字段不补。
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

function hasColumn(block, column) {
  return new RegExp(`\\b${column}\\b`).test(block);
}

test("专家包列表/详情/批量路由均匿名放行；批量为只读 200 而非写操作 201", () => {
  const listBlock = methodBlock(CONTROLLER, '@Get("skill-packages")');
  assert.ok(listBlock.includes("@OptionalAuth()"), "列表路由缺少匿名装饰器");
  assert.ok(listBlock.includes("this.portal.skillPackages("), "列表未委托服务");

  const detailBlock = methodBlock(
    CONTROLLER,
    '@Get("skill-packages/:packageSlug")',
  );
  assert.ok(detailBlock.includes("@OptionalAuth()"), "详情路由缺少匿名装饰器");
  assert.ok(
    detailBlock.includes("this.portal.skillPackage("),
    "详情未委托服务",
  );

  const batchBlock = methodBlock(CONTROLLER, '@Post("skills/batch")');
  assert.ok(batchBlock.includes("@OptionalAuth()"), "批量路由缺少匿名装饰器");
  assert.ok(
    batchBlock.includes("@HttpCode(200)"),
    "批量只读应固定 200 而非默认 201",
  );
  assert.ok(batchBlock.includes("this.portal.batchSkills("), "批量未委托服务");
  assert.ok(!batchBlock.includes("@Authenticated()"), "批量不应挂强制登录守卫");
});

test("包列表排序白名单只含名称/更新时间；不登记评分/下载/收藏/分类参数", () => {
  const dtoStart = DTO.indexOf("export class PortalSkillPackageQueryDto");
  const dtoEnd = DTO.indexOf("\n}", dtoStart);
  const dtoBlock = DTO.slice(dtoStart, dtoEnd);
  assert.ok(dtoBlock.includes('@IsIn(["latest", "updated_at", "name"])'));
  for (const param of [
    "score",
    "stars",
    "downloads",
    "installs",
    "category",
    "order",
  ]) {
    assert.ok(!dtoBlock.includes(`${param}?`), `包列表不应登记参数 ${param}`);
  }
});

test("批量请求 DTO 为字符串 id 数组、上限 100；不登记写操作字段", () => {
  const dtoStart = DTO.indexOf("export class PortalSkillBatchRequestDto");
  const dtoEnd = DTO.indexOf("\n}", dtoStart);
  const dtoBlock = DTO.slice(dtoStart, dtoEnd);
  assert.ok(dtoBlock.includes("@IsArray()"));
  assert.ok(dtoBlock.includes("@IsString({ each: true })"));
  assert.ok(dtoBlock.includes("@ArrayMaxSize(100)"));
  for (const writeField of ["favorite", "vote", "rating", "status"]) {
    assert.ok(
      !dtoBlock.includes(writeField),
      `批量 DTO 不应含写字段 ${writeField}`,
    );
  }
});

test("专家包表无收藏/下载/评分/分类/角色/安全/来源/行业/徽章列", () => {
  const packageTable = interfaceBlock(SCHEMA, "PortalSkillPackagesTable");
  for (const column of [
    "favorite_count",
    "downloads",
    "score",
    "stars",
    "category_id",
    "role",
    "security",
    "source",
    "industry",
    "badge",
  ]) {
    assert.ok(!hasColumn(packageTable, column), `包表不应含列 ${column}`);
  }
  const itemsTable = interfaceBlock(SCHEMA, "PortalSkillPackageItemsTable");
  for (const column of ["role", "security", "source", "industry", "badge"]) {
    assert.ok(!hasColumn(itemsTable, column), `成员表不应含列 ${column}`);
  }
});

test("列表仓储过滤 published、关键词匹配名称/摘要；成员仅装配 published 技能", () => {
  const listBlock = methodBlock(
    REPOSITORY,
    "async listSkillPackages(",
    METHOD_RE,
  );
  assert.ok(
    listBlock.includes("p.status = 'published'"),
    "列表应只取 published 包",
  );
  assert.ok(listBlock.includes("ilike"), "关键词应匹配名称/摘要");
  assert.ok(listBlock.includes("p.name ilike"), "关键词匹配名称");
  assert.ok(listBlock.includes("p.summary ilike"), "关键词匹配摘要");
  assert.ok(listBlock.includes("limit"), "列表应带分页 limit");
  assert.ok(listBlock.includes("offset"), "列表应带分页 offset");
  assert.ok(listBlock.includes("count(*)"), "列表应返回 total 计数");

  const detailBlock = methodBlock(
    REPOSITORY,
    "async getSkillPackage(",
    METHOD_RE,
  );
  assert.ok(
    detailBlock.includes("p.status = 'published'"),
    "包详情应只取 published 包",
  );
  assert.ok(
    detailBlock.includes("s.status = 'published'"),
    "成员应保留 published 约束",
  );
  assert.ok(detailBlock.includes("i.sort_order"), "成员应按 sort_order 排序");
});

test("批量只读复用 findResourceById 读链路；服务层无写库动作", () => {
  const batchBlock = methodBlock(SERVICE, "async batchSkills(", METHOD_RE);
  assert.ok(
    batchBlock.includes("findResourceById"),
    "批量应复用既有按 id 读端口",
  );
  assert.ok(batchBlock.includes('"skill"'), "批量只解析 skill 类型");
  for (const writeOp of [
    "insert into",
    "update ",
    "delete from",
    "recordOutbox",
  ]) {
    assert.ok(!batchBlock.includes(writeOp), `批量只读链路不应含 ${writeOp}`);
  }
  assert.ok(batchBlock.includes("missing"), "未命中/不可见键应进 missing");
});

test("批量响应信封为 count/items/missing；列表响应为 items/total/page/pageSize", () => {
  const batch = interfaceBlock(TYPES, "PortalSkillBatchResult");
  for (const field of ["count", "items", "missing"]) {
    assert.ok(batch.includes(field), `批量信封缺字段 ${field}`);
  }
  const list = interfaceBlock(TYPES, "PortalSkillPackageListResult");
  for (const field of ["items", "total", "page", "pageSize"]) {
    assert.ok(list.includes(field), "包列表分页信封缺字段 " + field);
  }
});

test("定向测试覆盖列表分页/详情 404/批量命中与 missing/匿名边界", () => {
  assert.ok(CONTROLLER_TEST.includes("专家包列表/详情/批量只读"));
  assert.ok(CONTROLLER_TEST.includes("批量只读匿名以 null actor"));
  assert.ok(SERVICE_TEST.includes("专家包列表/详情/批量只读"));
  assert.ok(SERVICE_TEST.includes("未命中/不可见进 missing"));
  assert.ok(SERVICE_TEST.includes("批量空请求返回空信封"));
  assert.ok(E2E.includes("无凭据 GET 专家包列表"));
  assert.ok(E2E.includes("专家包详情不存在返回 404"));
  assert.ok(E2E.includes("无凭据 POST 技能批量只读"));
});
