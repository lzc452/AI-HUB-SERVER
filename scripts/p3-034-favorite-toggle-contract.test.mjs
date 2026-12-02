import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P5-034 收藏 toggle 往返契约与投影静态校验。
 *
 * 只读后端源码：核对 favorite {active} 幂等往返、响应 {resourceId,resourceType,active}、
 * favoriteCount/isFavorited 投影、dashboard/stars 列表与匿名 401 边界；未验证的评论点赞、
 * 批量下载、收藏分页附加字段不补造。不连数据库、不执行真实收藏写库。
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
const MIGRATION = read(
  "packages/database/src/migrations/0053_portal_foundation.ts",
);
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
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

test("收藏请求体仅登记 active 布尔字段", () => {
  const block = methodBlock(
    DTO,
    "class FavoriteRequestDto",
    /\n\nexport class /,
  );
  assert.ok(block.includes("@IsBoolean()"));
  assert.ok(block.includes("active!: boolean"));
});

test("收藏 toggle 与收藏列表均为登录态路由，不挂匿名放行", () => {
  const favorite = methodBlock(
    CONTROLLER,
    '@Post(":resourceType/:resourceId/favorite")',
  );
  assert.ok(!favorite.includes("@OptionalAuth()"));
  assert.ok(favorite.includes("body.active"));

  const stars = methodBlock(CONTROLLER, '@Get("dashboard/stars")');
  assert.ok(!stars.includes("@OptionalAuth()"));
  assert.ok(stars.includes("this.portal.stars("));
});

test("服务层 toggle 返回三字段响应，非存在且已发布资源抛 NOT_FOUND", () => {
  const block = methodBlock(SERVICE, "async favorite(", /\n  async /);
  assert.ok(block.includes("resourceId"));
  assert.ok(block.includes("resourceType: type"));
  assert.ok(block.includes("active: await this.repository.setFavorite("));
  assert.ok(block.includes('resource.status !== "published"'));
  assert.ok(block.includes("PORTAL_RESOURCE_NOT_FOUND"));
});

test("仓储收藏写入幂等：重复收藏 onConflict doNothing，取消按员工+类型+id 删除", () => {
  const block = methodBlock(REPOSITORY, "async setFavorite(", /\n  async /);
  assert.ok(block.includes('insertInto("portal_favorites")'));
  assert.ok(block.includes("onConflict"));
  assert.ok(block.includes("doNothing()"));
  assert.ok(block.includes('deleteFrom("portal_favorites")'));
  assert.ok(block.includes("return active;"));
});

test("收藏列表按当前员工过滤、按创建时间倒序并返回分页信封", () => {
  const block = methodBlock(REPOSITORY, "async listFavorites(", /\n  async /);
  assert.ok(block.includes("employee_id"));
  assert.ok(block.includes("created_at"));
  assert.ok(block.includes("offset"));
  assert.ok(block.includes("limit"));
  assert.ok(block.includes("total"));
});

test("收藏表结构与唯一约束在 schema/migration 登记", () => {
  assert.ok(SCHEMA.includes("PortalFavoritesTable"));
  assert.ok(SCHEMA.includes("employee_id: string"));
  assert.ok(SCHEMA.includes("resource_type"));
  assert.ok(SCHEMA.includes("resource_id: string"));
  assert.ok(
    MIGRATION.includes(
      "portal_favorites_unique unique(employee_id, resource_type, resource_id)",
    ),
  );
});

test("投影白名单仅 favoriteCount/isFavorited，不冒充评分或下载量", () => {
  const item = methodBlock(
    TYPES,
    "interface PortalResourceItem",
    /\ninterface /,
  );
  assert.ok(item.includes("favoriteCount: number"));
  assert.ok(item.includes("isFavorited: boolean"));
  assert.ok(!item.includes("downloadCount"), "资源项不登记下载计数字段");
  assert.ok(!item.includes("voteCount"), "资源项不登记投票计数字段");
  assert.ok(REPOSITORY.includes("favoriteCount: toNumber(row.favorite_count)"));
  assert.ok(REPOSITORY.includes("isFavorited: row.is_favorited"));
});

test("未捕获的目标 star 端点不在收藏链路，收藏响应不混入评论投票字段", () => {
  assert.ok(!CONTROLLER.includes("/api/v1/"), "Portal 不登记 /api/v1 前缀路由");
  const favorite = methodBlock(
    CONTROLLER,
    '@Post(":resourceType/:resourceId/favorite")',
  );
  assert.ok(!favorite.includes("vote"), "收藏动作不混入投票字段");
  assert.ok(!favorite.includes("download"), "收藏动作不混入批量下载字段");
});

test("定向测试覆盖 toggle 往返、不存在/草稿边界、列表委托与匿名 401", () => {
  assert.ok(SERVICE_TEST.includes("T-P5-034 收藏 toggle 往返与收藏列表读模型"));
  assert.ok(SERVICE_TEST.includes("收藏（active=true）返回三字段"));
  assert.ok(SERVICE_TEST.includes("取消收藏（active=false）往返同一响应形状"));
  assert.ok(SERVICE_TEST.includes("资源不存在抛 NOT_FOUND"));
  assert.ok(SERVICE_TEST.includes("非 published 草稿不可被收藏"));
  assert.ok(CONTROLLER_TEST.includes("T-P5-034 收藏 toggle 与收藏列表委托"));
  assert.ok(E2E.includes("/internal/portal/skill/S-1/favorite"));
});
