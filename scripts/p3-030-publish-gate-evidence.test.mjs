import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P3-030 发布页游客认证边界静态校验。
 *
 * 只读后端源码：核对 dashboard/publish 的草稿/版本/提交等路由由类级
 * @Authenticated() 保护，匿名 401；公开目录路由仍 @OptionalAuth() 匿名可读。
 * 不执行真实发布/提交/审核/下架写链路，不连数据库。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const GUARD = read("packages/server/src/authorization/permission.guard.ts");
const CONTROLLER_TEST = read(
  "packages/server/src/portal/portal.controller.test.ts",
);
const E2E = read("apps/api/test/portal-anonymous.e2e-spec.ts");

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

/** 030 范围：发布草稿/续编/读取/版本/提交及其审核流转路由。 */
const PUBLISH_ROUTES = [
  '@Post("dashboard/publish")',
  '@Put("dashboard/publish/:resourceType/:resourceId")',
  '@Get("dashboard/publish/app/:applicationId")',
  '@Post("dashboard/publish/:resourceType/:resourceId/versions")',
  '@Post("dashboard/publish/:resourceType/:resourceId/submit")',
  '@Post("dashboard/publish/:resourceType/:resourceId/approve")',
  '@Post("dashboard/publish/:resourceType/:resourceId/request-changes")',
  '@Post("dashboard/publish/:resourceType/:resourceId/publish")',
  '@Post("dashboard/publish/:resourceType/:resourceId/withdraw")',
];

/** 公开目录只读路由：必须保留匿名放行。 */
const PUBLIC_ROUTES = [
  '@Get("home")',
  '@Get("apps")',
  '@Get("skills")',
  '@Get("plugins")',
  '@Get("mcps")',
  '@Get("categories")',
  '@Get(":resourceType/:resourceId/comments")',
  '@Get(":resourceType/:resourceId/versions")',
  '@Get("departments")',
  '@Get("skill-packages")',
  '@Post("skills/batch")',
  '@Get("apps-hunt")',
  '@Get("docs/:pageKey")',
];

test("控制器类级 Authenticated 守卫，公开路由才用 OptionalAuth 覆盖", () => {
  assert.ok(CONTROLLER.includes('@Controller("/internal/portal")'));
  assert.ok(CONTROLLER.includes("@Authenticated()"));
  assert.ok(!CONTROLLER.includes("@Public()"), "Portal 不登记完全公开类");
});

test("发布草稿/版本/提交/审核流转路由均未被 OptionalAuth 降级为匿名", () => {
  for (const route of PUBLISH_ROUTES) {
    const block = methodBlock(CONTROLLER, route);
    assert.ok(
      !block.includes("@OptionalAuth()"),
      `发布路由 ${route} 不应挂匿名放行`,
    );
    assert.ok(
      block.includes("@CurrentActor()"),
      `发布路由 ${route} 应取已解析 actor`,
    );
  }
});

test("公开目录只读路由仍保持 OptionalAuth 匿名可读", () => {
  for (const route of PUBLIC_ROUTES) {
    const block = methodBlock(CONTROLLER, route);
    assert.ok(
      block.includes("@OptionalAuth()"),
      `公开路由 ${route} 应保留匿名放行`,
    );
  }
});

test("守卫：受保护路由无凭据抛 401；可选认证无凭据放行且不落 actor", () => {
  assert.ok(GUARD.includes("IDENTITY_CREDENTIALS_REQUIRED"));
  assert.ok(GUARD.includes("metadata.optionalAuth === true"));
  assert.ok(GUARD.includes("request.actor = actor"));
  // 匿名可选路由不写入 actor
  const optionalBranch = GUARD.slice(
    GUARD.indexOf("metadata.optionalAuth === true"),
    GUARD.indexOf("if (employeeId === undefined"),
  );
  assert.ok(!optionalBranch.includes("request.actor = actor"));
});

test("服务层发布方法以非空 actor 入参，并挂创建/审核权限闸门", () => {
  for (const method of [
    "createDraft",
    "updateDraft",
    "draft",
    "saveVersion",
    "submit",
  ]) {
    const block = methodBlock(SERVICE, `async ${method}(`, /\n  async /);
    assert.ok(
      block.includes("actor: ActorContext"),
      `服务方法 ${method} 应以 ActorContext 入参`,
    );
  }
  assert.ok(SERVICE.includes("PERMISSIONS.APPLICATION_CREATE"));
  assert.ok(SERVICE.includes("PERMISSIONS.APPLICATION_REVIEW"));
  assert.ok(SERVICE.includes("PORTAL_PUBLISH_FORBIDDEN"));
});

test("定向测试覆盖匿名 401 组、登录 actor 委托与控制器透传锚点", () => {
  assert.ok(E2E.includes("发布草稿读取/续编/版本/提交路由匿名访问均 401"));
  assert.ok(E2E.includes("/dashboard/publish/app/A-1/submit"));
  assert.ok(E2E.includes("登录会话可进入受保护草稿读取"));
  assert.ok(E2E.includes("draftActors"));
  assert.ok(CONTROLLER_TEST.includes("PortalController 发布路由登录态委托"));
  assert.ok(
    CONTROLLER_TEST.includes(
      'expect(draft).toHaveBeenCalledWith(actor, "A-1")',
    ),
  );
});
