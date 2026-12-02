import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const DTO = read("packages/server/src/portal/portal.dto.ts");
const TYPES = read("packages/server/src/portal/portal.types.ts");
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

test("版本历史公开路由匿名放行并以 null actor 委托服务", () => {
  const route = ":resourceType/:resourceId/versions";
  const block = methodBlock(CONTROLLER, `@Get("${route}")`);
  assert.ok(block.includes("@OptionalAuth()"), "版本路由缺少匿名装饰器");
  assert.ok(
    block.includes("@CurrentActorOrNull()"),
    "版本路由缺少 null actor 装配",
  );
  assert.ok(block.includes("this.portal.listVersions("), "未委托服务");
  assert.ok(block.includes("actor ?? null"), "未以匿名 null actor 调用");
  assert.ok(
    block.includes("parseNativeResourceType"),
    "app 类型应在控制器层拒绝",
  );
  assert.ok(
    !block.includes("@Authenticated()") &&
      !block.includes("@RequiresPermissions"),
    "版本路由不应挂认证/权限守卫",
  );
});

test("仓储读取 native 三张版本表，按创建时间倒序并标记当前版本", () => {
  for (const table of [
    "portal_skill_versions",
    "portal_plugin_versions",
    "portal_mcp_versions",
  ]) {
    assert.ok(REPOSITORY.includes(table), `未引用 ${table}`);
  }
  assert.ok(REPOSITORY.includes("r.current_version_id"), "缺少当前版本比对");
  assert.ok(REPOSITORY.includes("order by v.created_at desc"));
  assert.ok(REPOSITORY.includes("v.changelog"));
  assert.ok(REPOSITORY.includes("v.scan_status"));
  assert.ok(REPOSITORY.includes("v.created_at"));
});

test("投影仅含版本表既有列，不登记 securityReports/namespace/metadata 外泄", () => {
  const itemStart = TYPES.indexOf("export interface PortalResourceVersionItem");
  assert.ok(itemStart >= 0, "缺少 PortalResourceVersionItem 接口");
  const itemEnd = TYPES.indexOf("\n}", itemStart);
  const itemBlock = TYPES.slice(itemStart, itemEnd);
  assert.ok(TYPES.includes("PortalResourceVersionItem"));
  for (const field of [
    "versionId",
    "version",
    "changelog",
    "createdAt",
    "isCurrent",
    "scanStatus",
  ]) {
    assert.ok(itemBlock.includes(field), `版本条目缺少投影字段 ${field}`);
  }
  assert.ok(
    !itemBlock.includes("securityReports"),
    "无安全报告表/列证据，不应投影 securityReports",
  );
  assert.ok(
    !DTO.includes("namespace?"),
    "无 namespace 列证据，不应登记该查询参数",
  );
  const versionsMethod = methodBlock(
    REPOSITORY,
    "async listVersions(",
    METHOD_RE,
  );
  assert.ok(
    !versionsMethod.includes("metadata"),
    "版本读方法不应回传 metadata",
  );
});

test("版本读链路不触达发布/回滚/审核/收藏/评论写端口", () => {
  const versionsMethod = methodBlock(SERVICE, "async listVersions(", METHOD_RE);
  for (const writeCall of [
    "createDraft",
    "updateDraft",
    "saveVersion",
    "transition",
    "setFavorite",
    "createComment",
    "submit",
    "approve",
    "publish",
    "withdraw",
    "voteHunt",
  ]) {
    assert.ok(
      !versionsMethod.includes(writeCall),
      `版本读方法不应调用 ${writeCall}`,
    );
  }
});

test("定向测试覆盖正常两层条目/空态/404/匿名透传/app 拒绝", () => {
  assert.ok(SERVICE_TEST.includes("读取版本前先校验资源可见"));
  assert.ok(SERVICE_TEST.includes("已发布资源返回当前与历史版本条目"));
  assert.ok(SERVICE_TEST.includes("无版本历史时返回空列表"));
  assert.ok(SERVICE_TEST.includes("匿名 null actor 不影响版本读链路"));
  assert.ok(
    CONTROLLER_TEST.includes("匿名以 null actor 透传 native 类型与资源"),
  );
  assert.ok(CONTROLLER_TEST.includes("app 类型不属于 native 版本表"));
  assert.ok(CONTROLLER_TEST.includes("资源不存在包装为 404"));
  assert.ok(E2E.includes("匿名读取版本历史"));
  assert.ok(E2E.includes("无版本历史的资源返回空列表"));
  assert.ok(E2E.includes("版本所属资源不存在返回 404"));
  assert.ok(E2E.includes("app 类型不接入 native 版本表"));
});
