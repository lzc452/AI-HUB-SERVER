import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P5-037 个人工作台只读轮廓静态校验。
 *
 * 核对 GET /internal/portal/dashboard 的登录 actor 委托、四类资源计数/收藏数/最近发布、
 * 跨用户隔离与匿名 401；不扩 SessionActor 手机/邮箱/实名字段，不新增关注/实名/API Key 端点。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const ANON_E2E = read("apps/api/test/portal-anonymous.e2e-spec.ts");
const DOC = read("docs/execution/T-P5-037-dashboard-overview.md");

const ROUTE_RE = /\n  @(?:Get|Post|Put|Patch|Delete)\(/;

function methodBlock(source, marker, nextRe = ROUTE_RE) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `未找到方法块 ${marker}`);
  const rest = source.slice(start + marker.length);
  const m = nextRe.exec(rest);
  return m
    ? source.slice(start, start + marker.length + m.index)
    : source.slice(start);
}

test("工作台概览为登录态路由，actor 原样透传服务层", () => {
  assert.ok(CONTROLLER.includes("@Authenticated()"));

  const dashboard = methodBlock(CONTROLLER, '@Get("dashboard")');
  assert.ok(dashboard.includes("this.portal.dashboard(actor)"));
  assert.ok(!dashboard.includes("@OptionalAuth()"), "工作台不允许匿名读取");
  assert.ok(dashboard.includes("@CurrentActor()"));

  const serviceBlock = methodBlock(
    SERVICE,
    "dashboard(actor: ActorContext)",
    /\n  [a-zA-Z]/,
  );
  assert.ok(serviceBlock.includes("this.repository.dashboardSummary(actor)"));
});

test("计数与最近发布全部按当前员工收窄，跨用户不可见", () => {
  const summary = methodBlock(
    REPOSITORY,
    "async dashboardSummary(",
    /\n  (private|async) /,
  );

  for (const table of [
    "applications where owner_employee_id = ${actor.employeeId}",
    "portal_skills where owner_employee_id = ${actor.employeeId}",
    "portal_plugins where owner_employee_id = ${actor.employeeId}",
    "portal_mcps where owner_employee_id = ${actor.employeeId}",
    "portal_favorites where employee_id = ${actor.employeeId}",
  ]) {
    assert.ok(summary.includes(table), `计数未按员工隔离：${table}`);
  }

  assert.ok(summary.includes('order by "updatedAt" desc limit 12'));
  for (const fallback of [
    "apps: 0",
    "skills: 0",
    "plugins: 0",
    "mcps: 0",
    "favorites: 0",
  ]) {
    assert.ok(summary.includes(fallback), `空态兜底缺 ${fallback}`);
  }
  assert.ok(summary.includes("counts"));
  assert.ok(summary.includes("recentResources"));
});

test("工作台概览不投影手机/邮箱/实名等 PII 字段", () => {
  const summary = methodBlock(
    REPOSITORY,
    "async dashboardSummary(",
    /\n  (private|async) /,
  );
  for (const pii of [
    "phone",
    "email",
    "realname",
    "realName",
    "mobile",
    "avatarUrl",
  ]) {
    assert.ok(!summary.includes(pii), `概览块不应出现 ${pii}`);
  }
});

test("Portal 控制器不登记关注/实名/API Key/账号设置端点", () => {
  const routeStrings = [
    ...CONTROLLER.matchAll(/@(?:Get|Post|Put|Patch|Delete)\("([^"]+)"/g),
  ];
  const routes = routeStrings.map((match) => match[1]);
  for (const forbidden of ["following", "verify", "keys", "settings"]) {
    assert.ok(
      !routes.some((route) => route.includes(forbidden)),
      `不应存在 ${forbidden} 端点`,
    );
  }
});

test("离线 e2e 已覆盖工作台匿名 401，不触达服务层", () => {
  assert.ok(ANON_E2E.includes('get("/internal/portal/dashboard")'));
  assert.ok(ANON_E2E.includes("expect(401)"));
});

test("执行文档登记字段对照、隔离口径、目标缺口与未验证项", () => {
  for (const marker of [
    "counts",
    "recentResources",
    "隔离",
    "401",
    "匿名",
    "空态",
    "limit 12",
    "关注",
    "实名",
    "API Key",
    "手机号",
    "我的 Skills",
    "跨用户",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
