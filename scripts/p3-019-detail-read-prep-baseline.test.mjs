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
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
const CONTROLLER_TEST = read(
  "packages/server/src/portal/portal.controller.test.ts",
);
const E2E = read("apps/api/test/portal-anonymous.e2e-spec.ts");

const DETAIL_ROUTES = [
  { route: "apps/:ownerEmployeeId/:slug", type: '"app"' },
  { route: "skills/:ownerEmployeeId/:slug", type: '"skill"' },
  { route: "plugins/:ownerEmployeeId/:slug", type: '"plugin"' },
  { route: "mcps/:slug", type: '"mcp"' },
];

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

test("公开详情路由均匿名放行并把 null actor 委托到 service.detail", () => {
  for (const { route, type } of DETAIL_ROUTES) {
    const routeMarker = `@Get("${route}")`;
    const block = methodBlock(CONTROLLER, routeMarker);
    assert.ok(
      block.includes("@OptionalAuth()"),
      `${route} 缺少 @OptionalAuth()`,
    );
    assert.ok(
      block.includes("@CurrentActorOrNull()"),
      `${route} 缺少 @CurrentActorOrNull()`,
    );
    assert.ok(
      block.includes(`this.portal.detail(actor ?? null, ${type}`),
      `${route} 未以匿名 null actor 委托 detail`,
    );
    assert.ok(
      !block.includes("@Authenticated()") &&
        !block.includes("@RequiresPermissions"),
      `${route} 公开详情不应挂认证/权限守卫`,
    );
  }
});

test("more（按 owner 筛选）参数从 DTO 透传到仓储列表条件", () => {
  assert.ok(
    DTO.includes("ownerEmployeeId: query.ownerEmployeeId"),
    "DTO 未透传 ownerEmployeeId",
  );
  assert.ok(
    REPOSITORY.includes("a.owner_employee_id = ${ownerFilter}"),
    "应用列表缺少 owner 筛选条件",
  );
  assert.ok(
    REPOSITORY.includes("r.owner_employee_id = ${owner}"),
    "原生资源列表缺少 owner 筛选条件",
  );
  assert.ok(
    SERVICE_TEST.includes('ownerEmployeeId: "E-OWNER"'),
    "service 测试未覆盖 owner 筛选透传",
  );
});

test("不存在/未发布不可见统一落到 404，错误码由控制器归类", () => {
  assert.ok(
    SERVICE.includes(
      'if (resource === null) throw new Error("PORTAL_RESOURCE_NOT_FOUND")',
    ),
    "service.detail 未把 null 资源映射为 NOT_FOUND",
  );
  assert.ok(
    SERVICE.includes('throw new Error("PORTAL_RESOURCE_LIST_FORBIDDEN")'),
    "匿名非 published 列表缺少 FORBIDDEN 守卫",
  );
  assert.ok(
    REPOSITORY.includes(
      "a.status = 'published' or a.owner_employee_id = ${viewerEmployeeId}",
    ),
    "应用详情可见性未把未发布限制为归属/审核可见",
  );
  assert.ok(
    REPOSITORY.includes(
      "r.status = 'published' or r.owner_employee_id = ${viewerEmployeeId}",
    ),
    "原生详情可见性未把未发布限制为归属/审核可见",
  );
  assert.ok(
    CONTROLLER.includes('code.includes("NOT_FOUND")'),
    "控制器未把 NOT_FOUND 归为 404",
  );
  assert.ok(SERVICE_TEST.includes("PORTAL_RESOURCE_NOT_FOUND"));
  assert.ok(CONTROLLER_TEST.includes("NotFoundException"));
  assert.ok(E2E.includes('body.code).toBe("PORTAL_RESOURCE_NOT_FOUND")'));
});

test("时间按 ISO 序列化、收藏/投票为布尔，计数为数字", () => {
  assert.ok(REPOSITORY.includes("createdAt: row.created_at"));
  assert.ok(REPOSITORY.includes("updatedAt: row.updated_at"));
  assert.ok(REPOSITORY.includes("favoriteCount: toNumber(row.favorite_count)"));
  assert.ok(REPOSITORY.includes("isFavorited: row.is_favorited"));
  assert.ok(REPOSITORY.includes('as "hasVoted"'));
  assert.ok(REPOSITORY.includes("publishedAt.toISOString()"));
  assert.ok(E2E.includes("body.createdAt").toString());
  assert.ok(E2E.includes("isFavorited").toString());
  assert.ok(E2E.includes("/^\\d{4}-\\d{2}-\\d{2}T/"));
  assert.ok(SERVICE_TEST.includes("result.isFavorited).toBe(false)"));
});

test("门户详情不内置推荐邻居/用量/收藏独立端点，边界 404 有断言", () => {
  for (const gapRoute of ["recommendations", "token-usage", "starred"]) {
    assert.ok(
      !CONTROLLER.includes(`"${gapRoute}"`),
      `控制器不应声明 ${gapRoute} 独立端点`,
    );
  }
  assert.ok(
    E2E.includes("/recommendations"),
    "缺少推荐邻居子端点不存在的 404 边界用例",
  );
});

test("公开读链路不触达用户资料/收藏/行为/下载等写链路", () => {
  const detailMethod = methodBlock(SERVICE, "async detail(", METHOD_RE);
  const listMethod = methodBlock(SERVICE, "list(", METHOD_RE);
  for (const writeCall of [
    "createFavorite",
    "removeFavorite",
    "recordBehavior",
    "recordDownload",
    "voteHunt",
  ]) {
    assert.ok(
      !detailMethod.includes(writeCall) && !listMethod.includes(writeCall),
      `公开读方法不应调用 ${writeCall}`,
    );
  }
  const favoriteBlock = methodBlock(
    CONTROLLER,
    ":resourceType/:resourceId/favorite",
  );
  assert.ok(favoriteBlock.includes("@CurrentActor()"), "收藏写端点仍需登录");
});

test("定向测试覆盖正常详情、404、未发布不可见、more 与推荐边界", () => {
  assert.ok(SERVICE_TEST.includes("匿名读取已发布详情"));
  assert.ok(SERVICE_TEST.includes("不存在或未发布不可见"));
  assert.ok(SERVICE_TEST.includes("非 published 列表被拒绝"));
  assert.ok(SERVICE_TEST.includes("ownerEmployeeId 透传"));
  assert.ok(CONTROLLER_TEST.includes("应用详情匿名"));
  assert.ok(CONTROLLER_TEST.includes("MCP 详情不带 owner"));
  assert.ok(CONTROLLER_TEST.includes("未知资源类型解析失败"));
  assert.ok(E2E.includes("正常详情返回 ISO 时间"));
  assert.ok(E2E.includes("不存在或未发布的公开详情"));
  assert.ok(E2E.includes("owner 筛选把 ownerEmployeeId"));
  assert.ok(E2E.includes("推荐邻居子端点"));
});
