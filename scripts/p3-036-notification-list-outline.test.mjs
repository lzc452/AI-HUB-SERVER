import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P5-036 通知列表/未读数轮廓静态校验。
 *
 * 只读后端源码：核对 Portal 通知列表、未读数、单条已读/全部已读路由与 actor 隔离、
 * 匿名 401、响应形状；登记评论回复/收藏未接线通知、服务端 limit/详情/设置页缺口。
 * 不连数据库、不执行真实已读写库。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read(
  "packages/server/src/portal/portal-notification.controller.ts",
);
const SERVICE = read(
  "packages/server/src/notification/notification.service.ts",
);
const DTO = read("packages/server/src/notification/notification.dto.ts");
const TYPES = read("packages/server/src/notification/notification.types.ts");
const INTERACTION = read(
  "packages/server/src/interaction/interaction.service.ts",
);
const PORTAL_SERVICE = read("packages/server/src/portal/portal.service.ts");
const MATRIX = read(
  "packages/server/src/notification/dingtalk-matrix.service.ts",
);
const E2E = read("apps/api/test/portal-notification.e2e-spec.ts");
const DOC = read("docs/execution/T-P5-036-notification-list-outline.md");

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

test("Portal 通知四路由均为登录态并登记 NOTIFICATION_READ 权限", () => {
  assert.ok(
    CONTROLLER.includes('@Controller("/internal/portal/notifications")'),
  );
  assert.ok(CONTROLLER.includes("@Authenticated()"));

  const list = methodBlock(CONTROLLER, "@Get()");
  assert.ok(list.includes("PERMISSIONS.NOTIFICATION_READ"));
  assert.ok(list.includes("this.notifications.list(actor)"));

  const summary = methodBlock(CONTROLLER, '@Get("summary")');
  assert.ok(summary.includes("PERMISSIONS.NOTIFICATION_READ"));
  assert.ok(summary.includes("{ unreadCount }"));

  const markRead = methodBlock(CONTROLLER, '@Post(":notificationId/read")');
  assert.ok(markRead.includes("PERMISSIONS.NOTIFICATION_READ"));
  assert.ok(markRead.includes("this.notifications.markRead("));

  const readAll = methodBlock(CONTROLLER, '@Post("read-all")');
  assert.ok(readAll.includes("PERMISSIONS.NOTIFICATION_READ"));
  assert.ok(readAll.includes("{ updated }"));
});

test("服务层列表/未读数/已读/全读均按当前员工隔离，不跨收件人", () => {
  const list = methodBlock(SERVICE, "async list(", /\n  async /);
  assert.ok(list.includes("listForRecipient(actor.employeeId)"));

  const unread = methodBlock(SERVICE, "async getUnreadCount(", /\n  async /);
  assert.ok(unread.includes("countUnread(actor.employeeId)"));

  const markAll = methodBlock(SERVICE, "async markAllRead(", /\n  async /);
  assert.ok(markAll.includes("markAllRead(actor.employeeId)"));

  const markRead = methodBlock(SERVICE, "async markRead(", /\n  async /);
  assert.ok(markRead.includes("markRead(notificationId, actor.employeeId)"));

  const detail = methodBlock(SERVICE, "async getDetail(", /\n  async /);
  assert.ok(detail.includes("findById?."));
  assert.ok(detail.includes("actor.employeeId"));
});

test("通知记录 DTO 字段白名单与契约 payload 形状对齐", () => {
  for (const field of [
    "notificationId",
    "recipientEmployeeId",
    "eventType",
    "aggregateId",
    "idempotencyKey",
    "message",
    "readAt",
    "createdAt",
  ]) {
    assert.ok(DTO.includes(field), `DTO 缺字段 ${field}`);
  }
  assert.ok(DTO.includes("payload!"));
  const record = methodBlock(
    TYPES,
    "interface NotificationRecord",
    /\nexport interface /,
  );
  assert.ok(record.includes("payload?: NotificationPayload"));
});

test("Portal 通知列表未接服务端 limit/分页，也未登记通知详情 GET 路由", () => {
  assert.ok(!CONTROLLER.includes("@Query"), "Portal 通知控制器无查询参数");
  assert.ok(!CONTROLLER.includes("limit"), "列表未登记服务端 limit");
  assert.ok(
    !CONTROLLER.includes('@Get(":notificationId")'),
    "Portal 不登记通知详情 GET 路由",
  );
});

test("事件接线缺口：评论回复与收藏不产生站内通知；审核结论经矩阵接线", () => {
  const reply = methodBlock(INTERACTION, "async replyComment(", /\n  async /);
  assert.ok(!reply.includes("notifications"), "评论回复块不接通知端口");
  assert.ok(reply.includes("interaction.comment.created"));

  const favorite = methodBlock(PORTAL_SERVICE, "async favorite(", /\n  async /);
  assert.ok(!favorite.includes("notification"), "收藏块不接通知");

  assert.ok(
    MATRIX.includes('"application.review.decided"'),
    "审核结论场景经矩阵服务排队",
  );
  assert.ok(MATRIX.includes('"application.published"'));
  assert.ok(MATRIX.includes('"application.withdrawn"'));
});

test("离线 e2e 覆盖匿名 401 边界与登录委托，不触达真实写库", () => {
  for (const route of [
    "/internal/portal/notifications",
    "/internal/portal/notifications/summary",
    "/internal/portal/notifications/N-1/read",
    "/internal/portal/notifications/read-all",
  ]) {
    assert.ok(E2E.includes(route), `e2e 未覆盖 ${route}`);
  }
  assert.ok(E2E.includes("expect(401)"));
  assert.ok(E2E.includes("notificationCalls").toString().length > 0);
});

test("执行文档登记字段对照、接线缺口与未验证项", () => {
  for (const marker of [
    "unreadCount",
    "read-all",
    "401",
    "匿名",
    "隔离",
    "limit",
    "评论",
    "收藏",
    "审核",
    "通知设置",
    "详情",
    "事件接线",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
