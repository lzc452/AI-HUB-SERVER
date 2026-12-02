import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P5-038 收藏/关注列表读模型静态校验。
 *
 * 核对 dashboard/stars 的登录 actor、分页、字段信封、空态与悬空资源过滤；服务端不接收
 * 收藏搜索/排序/分类/类型筛选（前端当前页客户端过滤）。关注列表仍无数据面，不补迁移/端点。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const CONTRACTS = read("packages/contracts/src/index.ts");
const DOC = read("docs/execution/T-P5-038-stars-following-list-outline.md");

const migrations = readdirSync(
  join(repoRoot, "packages/database/src/migrations"),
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

test("收藏列表为登录态路由，只向服务层透传 actor 与分页", () => {
  assert.ok(CONTROLLER.includes("@Authenticated()"));

  const stars = methodBlock(CONTROLLER, '@Get("dashboard/stars")');
  assert.ok(stars.includes("@CurrentActor()"));
  assert.ok(!stars.includes("@OptionalAuth()"));
  assert.ok(
    stars.includes("this.portal.stars(actor, input.page, input.pageSize)"),
  );
  assert.ok(!stars.includes("input.query"), "收藏列表不透传关键词");
  assert.ok(!stars.includes("input.sortBy"), "收藏列表不透传排序");
  assert.ok(!stars.includes("input.category"), "收藏列表不透传分类");

  const serviceBlock = methodBlock(
    SERVICE,
    "stars(actor: ActorContext",
    /\n  [a-zA-Z]/,
  );
  assert.ok(
    serviceBlock.includes(
      "this.repository.listFavorites(actor, page, pageSize)",
    ),
  );
});

test("收藏仓储按当前员工隔离，分页/排序/计数绑定同一员工范围", () => {
  const list = methodBlock(REPOSITORY, "async listFavorites(", /\n  async /);

  assert.ok(list.includes('.selectFrom("portal_favorites")'));
  assert.ok(
    list.includes('.where("employee_id", "=", actor.employeeId)'),
    "收藏行按 employee_id 收窄",
  );
  assert.ok(list.includes('.orderBy("created_at", "desc")'));
  assert.ok(list.includes(".offset((page - 1) * pageSize)"));
  assert.ok(list.includes(".limit(pageSize)"));
  assert.ok(list.includes("findResourceById(actor,"));
  assert.ok(list.includes("item !== null"), "悬空/不可见收藏条目过滤出 items");
  assert.ok(list.includes("total: Number(count.total)"));
  assert.ok(list.includes("page, pageSize"));
});

test("收藏条目字段为资源卡片白名单，不暴露收藏关系内部键", () => {
  const types = read("packages/server/src/portal/portal.types.ts");
  const item = methodBlock(
    types,
    "interface PortalResourceItem",
    /\nexport interface /,
  );
  for (const field of [
    "resourceId",
    "resourceType",
    "ownerEmployeeId",
    "name",
    "status",
    "favoriteCount",
    "isFavorited",
    "updatedAt",
  ]) {
    assert.ok(item.includes(field), `条目白名单缺 ${field}`);
  }
  for (const internal of ["employee_id", "resource_id", "resource_type"]) {
    assert.ok(!item.includes(internal), `条目不应暴露内部列 ${internal}`);
  }
});

test("关注列表仍无数据面：无契约类型、无关注路由/方法、无迁移", () => {
  assert.ok(!CONTRACTS.includes("Follow"), "契约层无关注类型");
  assert.ok(
    !migrations.some((file) => file.toLowerCase().includes("follow")),
    "无关注关系迁移",
  );
  assert.ok(!CONTROLLER.includes("following"), "Portal 控制器无关注列表路由");
  assert.ok(!SERVICE.includes("listFollowing"), "服务层无关注列表方法");
});

test("执行文档登记收藏轮廓、客户端筛选边界、关注草案与未验证操作", () => {
  for (const marker of [
    "stars",
    "listFavorites",
    "employee_id",
    "分页",
    "空态",
    "不存在",
    "客户端筛选",
    "关注",
    "批量下载",
    "取消收藏",
    "未验证",
    "草案",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
