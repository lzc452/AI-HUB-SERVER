import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P3-028 活动精选专区批量读取对齐静态校验。
 *
 * 本机无专区/活动数据模型与入口；精选成员复用 027 已落地的
 * POST skills/batch 只读契约 {count, items, missing}。三专区 618/gaokao/
 * miniprogram 仅为 CSR 壳（200 空 app 挂载），不造字段、不造下线/换期规则。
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

test("本机无专区/活动/促销入口路由与表，featured 仅为首页精选排序查询", () => {
  for (const route of ["areas/", "campaign", "promotion", "zone"]) {
    assert.ok(
      !CONTROLLER.includes(route),
      `控制器不应登记专区入口路由 ${route}`,
    );
  }
  for (const table of [
    "portal_featured",
    "portal_area",
    "portal_campaign",
    "portal_zone",
  ]) {
    assert.ok(!SCHEMA.includes(table), `库表不应存在 ${table}`);
  }
  const featuredQuery = methodBlock(SERVICE, "private featuredQuery(");
  assert.ok(
    featuredQuery.includes("favorite_count") || featuredQuery.includes("score"),
    "featuredQuery 应只是首页精选排序查询",
  );
  // 活动下线/换期规则未验证：专区链路不登记 status/offline/end/expires 字段。
  const areaChain = CONTROLLER + SERVICE + REPOSITORY;
  for (const rule of ["campaignStatus", "offlineAt", "areaStatus", "endAt"]) {
    assert.ok(
      !areaChain.includes(rule),
      `专区链路不应含下线/换期规则字段 ${rule}`,
    );
  }
});

test("批量只读契约复用 027 端点：200 + 匿名放行 + count/items/missing 信封", () => {
  const batchBlock = methodBlock(CONTROLLER, '@Post("skills/batch")');
  assert.ok(batchBlock.includes("@HttpCode(200)"), "批量只读固定 200");
  assert.ok(batchBlock.includes("@OptionalAuth()"), "批量匿名放行");
  assert.ok(!batchBlock.includes("@Authenticated()"), "批量不应挂强制登录守卫");
  assert.ok(batchBlock.includes("this.portal.batchSkills("));

  const batchService = methodBlock(SERVICE, "async batchSkills(", METHOD_RE);
  assert.ok(batchService.includes("findResourceById"), "复用按 id 读端口");
  for (const writeOp of [
    "insert into",
    "update ",
    "delete from",
    "recordOutbox",
  ]) {
    assert.ok(!batchService.includes(writeOp), `批量不应含 ${writeOp}`);
  }

  const result = TYPES.slice(
    TYPES.indexOf("export interface PortalSkillBatchResult"),
    TYPES.indexOf(
      "\n}",
      TYPES.indexOf("export interface PortalSkillBatchResult"),
    ),
  );
  for (const field of ["count", "items", "missing"]) {
    assert.ok(result.includes(field), `批量信封缺字段 ${field}`);
  }
});

test("批量成员投影保留详情链接字段；不构造目标嵌套 owner/skill/版本/安全报告", () => {
  const item = TYPES.slice(
    TYPES.indexOf("export interface PortalResourceItem"),
    TYPES.indexOf("\n}", TYPES.indexOf("export interface PortalResourceItem")),
  );
  for (const field of ["resourceId", "ownerEmployeeId", "slug"]) {
    assert.ok(item.includes(field), `条目投影应保留链接字段 ${field}`);
  }
  for (const targetNested of [
    "handle",
    "latestVersion",
    "securityReports",
    "owner:",
  ]) {
    assert.ok(
      !item.includes(targetNested),
      `条目不应构造目标嵌套字段 ${targetNested}`,
    );
  }
  assert.ok(!REPOSITORY.includes("securityReports"), "仓储不装配安全报告嵌套");
});

test("定向测试覆盖专区批量成员链接字段、missing 与匿名边界", () => {
  assert.ok(SERVICE_TEST.includes("T-P3-028 精选专区批量成员链接字段"));
  assert.ok(SERVICE_TEST.includes("ownerEmployeeId: visible.ownerEmployeeId"));
  assert.ok(E2E.includes("批量命中成员保留 owner/slug/resourceId"));
  assert.ok(E2E.includes("expect(identityCalls).toHaveLength(0)"));
});
