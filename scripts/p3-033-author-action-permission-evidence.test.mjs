import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P4-033 作者侧动作入口与权限闸门静态校验。
 *
 * 只读后端源码：核对 PUT 更新草稿与 submit/approve/request-changes/publish/withdraw
 * 动作路由、owner 归属与 APPLICATION_* 权限闸门；未捕获的目标更新/下架端点不登记。
 * 不连数据库、不执行真实写库或审核流转。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const CONTRACTS = read("packages/contracts/src/identity.ts");
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
const CONTROLLER_TEST = read(
  "packages/server/src/portal/portal.controller.test.ts",
);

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

test("动作路由全部挂在类级 Authenticated 守卫下，公开读路由另行 OptionalAuth", () => {
  assert.ok(CONTROLLER.includes('@Controller("/internal/portal")'));
  assert.ok(CONTROLLER.includes("@Authenticated()"));
  for (const route of [
    '@Put("dashboard/publish/:resourceType/:resourceId")',
    '@Post("dashboard/publish/:resourceType/:resourceId/submit")',
    '@Post("dashboard/publish/:resourceType/:resourceId/approve")',
    '@Post("dashboard/publish/:resourceType/:resourceId/request-changes")',
    '@Post("dashboard/publish/:resourceType/:resourceId/publish")',
    '@Post("dashboard/publish/:resourceType/:resourceId/withdraw")',
  ]) {
    const block = methodBlock(CONTROLLER, route);
    assert.ok(!block.includes("@OptionalAuth()"), `${route} 不应匿名放行`);
  }
});

test("创建草稿受 APPLICATION_CREATE 闸门", () => {
  const block = methodBlock(SERVICE, "async createDraft(", /\n  async /);
  assert.ok(block.includes("PERMISSIONS.APPLICATION_CREATE"));
  assert.ok(block.includes("PORTAL_PUBLISH_FORBIDDEN"));
});

test("提交与更新草稿走 owner 归属闸门", () => {
  for (const method of ["submit", "updateDraft"]) {
    const block = methodBlock(SERVICE, `async ${method}(`, /\n  async /);
    assert.ok(block.includes("requireOwned"), `${method} 应校验归属`);
  }
  const ownerGate = methodBlock(
    SERVICE,
    "private async requireOwned(",
    /\n  private /,
  );
  assert.ok(ownerGate.includes("PORTAL_RESOURCE_OWNER_REQUIRED"));
});

test("批准与驳回走 APPLICATION_REVIEW 闸门并禁止自审", () => {
  for (const method of ["approve", "requestChanges"]) {
    const block = methodBlock(SERVICE, `async ${method}(`, /\n  async /);
    assert.ok(block.includes("PERMISSIONS.APPLICATION_REVIEW"));
    assert.ok(block.includes("PORTAL_REVIEW_FORBIDDEN"));
    assert.ok(block.includes("PORTAL_SELF_REVIEW_FORBIDDEN"));
  }
});

test("发布与下架区分 owner 与发布/管理权限通道", () => {
  const publish = methodBlock(SERVICE, "async publish(", /\n  async /);
  assert.ok(publish.includes("requireOwnedOrPermission"));
  assert.ok(publish.includes("PERMISSIONS.APPLICATION_PUBLISH"));
  assert.ok(publish.includes("PERMISSIONS.APPLICATION_MANAGE"));

  const withdraw = methodBlock(SERVICE, "async withdraw(", /\n  async /);
  assert.ok(withdraw.includes("PERMISSIONS.APPLICATION_MANAGE"));
});

test("权限码在 contracts 层登记为既有 APPLICATION_* 集合", () => {
  for (const code of [
    "APPLICATION_CREATE",
    "APPLICATION_REVIEW",
    "APPLICATION_PUBLISH",
    "APPLICATION_MANAGE",
  ]) {
    assert.ok(CONTRACTS.includes(`${code}:`), `contracts 应登记 ${code}`);
  }
});

test("未捕获的目标更新/下架端点不在 Portal 控制器登记", () => {
  assert.ok(!CONTROLLER.includes("/api/v1/"), "Portal 不登记 /api/v1 前缀路由");
  assert.ok(
    !CONTROLLER.includes("skill-create-or-submit"),
    "不补造未捕获创建端点",
  );
});

test("定向测试覆盖权限拒绝分支与动作委托透传", () => {
  assert.ok(SERVICE_TEST.includes("T-P4-033 作者侧动作入口权限闸门"));
  assert.ok(SERVICE_TEST.includes("PORTAL_PUBLISH_FORBIDDEN"));
  assert.ok(SERVICE_TEST.includes("PORTAL_RESOURCE_OWNER_REQUIRED"));
  assert.ok(
    CONTROLLER_TEST.includes("更新草稿把登录 actor/类型/id/请求体透传服务层"),
  );
  assert.ok(
    CONTROLLER_TEST.includes("批准动作把登录 actor/类型/id/意见透传服务层"),
  );
  assert.ok(
    CONTROLLER_TEST.includes("要求修改动作把登录 actor/类型/id/意见透传服务层"),
  );
  assert.ok(
    CONTROLLER_TEST.includes("发布动作把登录 actor/类型/id 透传服务层"),
  );
  assert.ok(
    CONTROLLER_TEST.includes("下架动作把登录 actor/类型/id/原因透传服务层"),
  );
});
