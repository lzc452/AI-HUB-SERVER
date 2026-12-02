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
const MIGRATION = read(
  "packages/database/src/migrations/0053_portal_foundation.ts",
);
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

test("评论列表路由匿名放行并以 null actor 委托；发表仍是登录写端点", () => {
  const getBlock = methodBlock(
    CONTROLLER,
    '@Get(":resourceType/:resourceId/comments")',
  );
  assert.ok(getBlock.includes("@OptionalAuth()"), "GET 评论缺少匿名装饰器");
  assert.ok(
    getBlock.includes("@CurrentActorOrNull()"),
    "GET 未装配 null actor",
  );
  assert.ok(
    getBlock.includes("this.portal.listComments("),
    "GET 未委托评论读服务",
  );
  assert.ok(getBlock.includes("actor ?? null"), "GET 未以匿名 null actor 调用");

  const postBlock = methodBlock(
    CONTROLLER,
    '@Post(":resourceType/:resourceId/comments")',
  );
  assert.ok(
    postBlock.includes("@CurrentActor()"),
    "发表评论仍应要求登录 actor",
  );
  assert.ok(!postBlock.includes("@OptionalAuth()"), "发表评论不应匿名放行");
});

test("读链路先校验资源可见性，隐藏评论不落投影", () => {
  const listMethod = methodBlock(SERVICE, "async listComments(", METHOD_RE);
  assert.ok(
    listMethod.includes("findResourceById"),
    "评论读取前未做资源可见性校验",
  );
  assert.ok(listMethod.includes("PORTAL_RESOURCE_NOT_FOUND"));
  assert.ok(REPOSITORY.includes("c.hidden_at is null"), "未过滤隐藏评论");
  assert.ok(
    REPOSITORY.includes("p.comment_id = c.parent_comment_id"),
    "未关联父评论预览",
  );
});

test("两层深度由数据库父级触发器约束，投影保留 comment/reply 与父级预览", () => {
  assert.ok(
    MIGRATION.includes("portal_resource_comments_parent_guard"),
    "缺少楼中楼一层深度触发器",
  );
  assert.ok(TYPES.includes('kind: "comment" | "reply"'));
  assert.ok(TYPES.includes("parentComment"));
  assert.ok(REPOSITORY.includes("row.parent_comment_id === null"));
});

test("排序仅 new（最新）有 created_at 证据；hot 无评分/点赞列不实现", () => {
  assert.ok(DTO.includes("PortalCommentsQueryDto"));
  assert.ok(DTO.includes('@IsIn(["new"])'));
  assert.ok(DTO.includes("toPortalCommentSort"));
  assert.ok(REPOSITORY.includes("c.created_at ${direction}"));
  assert.ok(REPOSITORY.includes('sort === "new" ? sql`desc` : sql`asc`'));
  const commentMethod = methodBlock(SERVICE, "async listComments(", METHOD_RE);
  assert.ok(!commentMethod.includes("hot"), "评论读方法不应出现 hot 排序分支");
});

test("评论投影不含点赞/审核/回复计数/游标/namespace 等无证据字段", () => {
  const itemBlock = TYPES.slice(
    TYPES.indexOf("interface PortalCommentItem"),
    TYPES.indexOf("interface DashboardCommentQuery"),
  );
  for (const gap of [
    "likeCount",
    "liked",
    "auditStatus",
    "replyCount",
    "rootId",
    "nextCursor",
    "namespace",
  ]) {
    assert.ok(!itemBlock.includes(gap), `评论投影不应编造 ${gap}`);
  }
  const readMethod = methodBlock(SERVICE, "async listComments(", METHOD_RE);
  for (const writeCall of [
    "createComment",
    "recordBehavior",
    "recordDownload",
    "voteHunt",
  ]) {
    assert.ok(!readMethod.includes(writeCall), "评论读方法不应调用写端口");
  }
});

test("定向测试覆盖两层/空态/排序/不可见/匿名/写 401", () => {
  assert.ok(SERVICE_TEST.includes("根评论与楼中楼条目两层投影原样保留"));
  assert.ok(SERVICE_TEST.includes("无评论时返回空列表"));
  assert.ok(SERVICE_TEST.includes("sort=new 透传到仓储"));
  assert.ok(SERVICE_TEST.includes("读取评论前先校验资源可见"));
  assert.ok(CONTROLLER_TEST.includes("匿名以 null actor 透传类型/资源与排序"));
  assert.ok(CONTROLLER_TEST.includes("资源不存在包装为 404"));
  assert.ok(E2E.includes("根评论与楼中楼两层结构可见"));
  assert.ok(E2E.includes("无评论资源返回空列表"));
  assert.ok(E2E.includes("评论所属资源不存在返回 404"));
  assert.ok(E2E.includes("匿名发表评论仍被拦截 401"));
});
