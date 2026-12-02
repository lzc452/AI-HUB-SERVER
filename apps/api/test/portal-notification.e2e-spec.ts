import {
  createIdentityCookieBridge,
  type IdentityService,
  type NotificationService,
  type PortalService,
} from "@ai-hub/server";
import { ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ApiModule } from "../src/api.module.js";

interface TestActor {
  employeeId: string;
  displayName: string;
  roleCodes: readonly string[];
  permissions: readonly string[];
  departmentIds: readonly string[];
  primaryDepartmentId: string;
  sessionId: string;
}

const createActor = (employeeId: string, sessionId: string): TestActor => ({
  employeeId,
  displayName: employeeId,
  roleCodes: ["employee"],
  permissions: ["notification.read"],
  departmentIds: ["dept-portal"],
  primaryDepartmentId: "dept-portal",
  sessionId,
});

const record = {
  notificationId: "N-1",
  recipientEmployeeId: "E100",
  eventType: "application.review.decided",
  aggregateId: "app-1",
  idempotencyKey: "application.review.decided:app-1:E100",
  message: "应用 app-1 的评审结论：approve。",
  payload: {
    title: "评审结论已出",
    body: "应用 app-1 已通过评审。",
    deepLink: "/marketplace/app-1",
  },
  readAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

type NotificationCall = {
  method: "list" | "getUnreadCount" | "markRead" | "markAllRead";
  actor: TestActor | null;
};

describe("Portal 通知端点认证与委托边界（离线替身）", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  const identityCalls: Array<{ employeeId: string; sessionId: string }> = [];
  const notificationCalls: NotificationCall[] = [];

  beforeAll(async () => {
    app = await createApp(identityCalls, notificationCalls);
  });

  afterAll(async () => {
    await app.close();
  });

  it("无凭据 GET 列表返回 401，不触达通知替身", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/notifications")
      .expect(401);
    expect(notificationCalls).toHaveLength(0);
  });

  it("无凭据 GET 未读数返回 401，不触达通知替身", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/notifications/summary")
      .expect(401);
    expect(notificationCalls).toHaveLength(0);
  });

  it("无凭据 POST 单条已读返回 401，不触达通知替身", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/notifications/N-1/read")
      .expect(401);
    expect(notificationCalls).toHaveLength(0);
  });

  it("无凭据 POST 全部已读返回 401，不触达通知替身", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/notifications/read-all")
      .expect(401);
    expect(notificationCalls).toHaveLength(0);
  });

  it("无效会话返回 401，不降级为匿名、不触达替身", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/notifications")
      .set("x-employee-id", "E-stale")
      .set("x-session-id", "session-stale")
      .expect(401);
    expect(notificationCalls).toHaveLength(0);
  });

  it("登录会话解析 actor 后委托列表与未读数，响应形状与替身一致", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/notifications")
      .set("x-employee-id", "E100")
      .set("x-session-id", "session-ok")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual([record]);
      });

    await request(app.getHttpServer())
      .get("/internal/portal/notifications/summary")
      .set("x-employee-id", "E100")
      .set("x-session-id", "session-ok")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ unreadCount: 2 });
      });

    const listCall = notificationCalls.find((call) => call.method === "list");
    const summaryCall = notificationCalls.find(
      (call) => call.method === "getUnreadCount",
    );
    expect(listCall?.actor).toEqual(createActor("E100", "session-ok"));
    expect(summaryCall?.actor).toEqual(createActor("E100", "session-ok"));
  });

  it("登录会话委托单条已读与全部已读，回显记录与更新条数", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/notifications/N-1/read")
      .set("x-employee-id", "E100")
      .set("x-session-id", "session-ok")
      .expect(200)
      .expect(({ body }) => {
        expect(body.notificationId).toBe("N-1");
        expect(body.readAt).toBe("2026-01-01T10:00:00.000Z");
      });

    await request(app.getHttpServer())
      .post("/internal/portal/notifications/read-all")
      .set("x-employee-id", "E100")
      .set("x-session-id", "session-ok")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ updated: 2 });
      });

    const readCall = notificationCalls.find(
      (call) => call.method === "markRead",
    );
    const allCall = notificationCalls.find(
      (call) => call.method === "markAllRead",
    );
    expect(readCall?.actor).toEqual(createActor("E100", "session-ok"));
    expect(allCall?.actor).toEqual(createActor("E100", "session-ok"));
  });
});

async function createApp(
  identityCalls: Array<{ employeeId: string; sessionId: string }>,
  notificationCalls: NotificationCall[],
) {
  const identity = {
    async getActorContext(employeeId: string, sessionId: string) {
      if (sessionId === "session-stale") {
        throw new Error("SESSION_INVALID");
      }
      identityCalls.push({ employeeId, sessionId });
      return createActor(employeeId, sessionId);
    },
  } as IdentityService;

  const notifications = {
    async list(actor: TestActor) {
      notificationCalls.push({ method: "list", actor });
      return [record];
    },
    async getUnreadCount(actor: TestActor) {
      notificationCalls.push({ method: "getUnreadCount", actor });
      return 2;
    },
    async markRead(actor: TestActor, notificationId: string) {
      notificationCalls.push({ method: "markRead", actor });
      return { ...record, notificationId, readAt: "2026-01-01T10:00:00.000Z" };
    },
    async markAllRead(actor: TestActor) {
      notificationCalls.push({ method: "markAllRead", actor });
      return 2;
    },
  } as unknown as NotificationService;

  const moduleRef = await Test.createTestingModule({
    imports: [
      ApiModule.forTest({
        databaseCheck: async () => true,
        identity,
        portal: {} as unknown as PortalService,
        notification: notifications,
      }),
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.use(createIdentityCookieBridge());
  await app.init();
  return app;
}
