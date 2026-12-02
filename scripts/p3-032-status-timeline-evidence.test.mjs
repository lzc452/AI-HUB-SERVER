import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P4-032 审核状态流转与版本时间线只读投影静态校验。
 *
 * 只读后端源码：核对 Portal 原生资源状态枚举、允许的流转来源集合、版本历史
 * 只读端点与投影字段；未捕获的目标上传/创建端点不登记，不补造状态事件历史。
 * 不连数据库、不执行真实 submit/approve/request-changes/publish/withdraw。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const TYPES = read("packages/server/src/portal/portal.types.ts");
const DTO = read("packages/server/src/portal/portal.dto.ts");
const SCHEMA = read("packages/database/src/schema.ts");
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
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

const STATUSES = [
  "draft",
  "in_review",
  "approved",
  "published",
  "withdrawn",
  "archived",
];

test("状态枚举在数据库类型、列表查询 DTO 与前端可见投影中一致", () => {
  for (const status of STATUSES) {
    assert.ok(SCHEMA.includes(`"${status}"`), `schema 缺少状态 ${status}`);
    assert.ok(DTO.includes(`"${status}"`), `查询 DTO 缺少状态 ${status}`);
    assert.ok(
      TYPES.includes("status: PortalResourceStatus"),
      "资源项投影状态字段",
    );
  }
});

test("原生资源流转来源集合与目标状态逐边登记", () => {
  const edges = [
    ["submit", '["draft", "withdrawn"]', '"in_review"'],
    ["approve", '["in_review"]', '"approved"'],
    ["requestChanges", '["in_review"]', '"draft"'],
    ["publish", '["approved"]', '"published"'],
    ["withdraw", '["published", "in_review", "approved"]', '"withdrawn"'],
  ];
  for (const [method, from, to] of edges) {
    const block = methodBlock(SERVICE, `async ${method}(`, /\n  async /);
    assert.ok(block.includes(from), `${method} 允许来源集合 ${from} 未登记`);
    assert.ok(block.includes(to), `${method} 目标状态 ${to} 未登记`);
  }
});

test("archived 为终态：Portal 服务层不存在指向 archived 的流转", () => {
  assert.ok(
    !SERVICE.includes("archived"),
    "portal service 不产生 archived 流转",
  );
  assert.ok(
    !SERVICE.includes('"archived"'),
    "portal service 不把 archived 作为目标状态",
  );
});

test("版本历史时间线为匿名只读端点，投影字段限于既有版本条目", () => {
  const block = methodBlock(
    CONTROLLER,
    '@Get(":resourceType/:resourceId/versions")',
  );
  assert.ok(block.includes("@OptionalAuth()"));
  assert.ok(block.includes("listVersions"));
  for (const field of [
    "versionId",
    "version",
    "changelog",
    "createdAt",
    "isCurrent",
    "scanStatus",
  ]) {
    assert.ok(TYPES.includes(field), `版本条目投影字段 ${field} 应保留`);
  }
});

test("dashboard 状态列表为登录态读模型，不挂匿名放行", () => {
  const block = methodBlock(CONTROLLER, '@Get("dashboard")');
  assert.ok(!block.includes("@OptionalAuth()"));
  assert.ok(block.includes("dashboard(actor"));
});

test("仓储 transition 用来源状态守卫，0 行命中抛状态冲突，不猜测流转", () => {
  const block = methodBlock(REPOSITORY, "async transition(", /\n  async /);
  assert.ok(block.includes("status in"));
  assert.ok(block.includes("PORTAL_RESOURCE_STATE_CONFLICT"));
});

test("未捕获的目标上传/创建端点不在 Portal 控制器登记", () => {
  assert.ok(!CONTROLLER.includes("/api/v1/"), "Portal 不登记 /api/v1 前缀路由");
  assert.ok(
    !CONTROLLER.includes("skill-create-or-submit"),
    "不补造未捕获创建端点",
  );
  assert.ok(
    !/Upload|\/upload/.test(CONTROLLER),
    "Portal 控制器不登记通用上传路由",
  );
});

test("定向测试覆盖原生流转边界、权限闸门、时间线空态与 404", () => {
  assert.ok(SERVICE_TEST.includes("T-P4-032 原生资源状态机与只读时间线边界"));
  assert.ok(SERVICE_TEST.includes("PORTAL_RESOURCE_OWNER_REQUIRED"));
  assert.ok(SERVICE_TEST.includes("PORTAL_REVIEW_FORBIDDEN"));
  assert.ok(SERVICE_TEST.includes("PORTAL_RESOURCE_STATE_CONFLICT"));
  assert.ok(E2E.includes("匿名读取版本历史"));
  assert.ok(E2E.includes("无版本历史的资源返回空列表"));
  assert.ok(E2E.includes("版本所属资源不存在返回 404"));
});
