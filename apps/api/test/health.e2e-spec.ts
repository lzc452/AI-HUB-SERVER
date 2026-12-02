import { Test } from "@nestjs/testing";
import request from "supertest";

import { IdentityService, type IdentityRepository } from "@ai-hub/server";

import { ApiModule } from "../src/api.module.js";

// 与 MetricsController 上 @RequiresPermissions 的权限码保持一致；
// apps/api 不直接依赖 @ai-hub/contracts，这里沿用字面量（包边界约束见 api 测试注释）。
const METRICS_READ_PERMISSION = "security.read";

const metricsAdminRepository = {
  async findEmployee(employeeId: string) {
    return {
      employeeId,
      displayName: "指标管理员",
      status: "active" as const,
      primaryDepartmentId: "dept-admin",
      passwordHash: null,
      passwordResetRequired: false,
    };
  },
  async findSession(sessionId: string) {
    return {
      sessionId,
      employeeId: sessionId.replace("session-", ""),
      deviceLabel: "metrics-api-test",
      expiresAt: new Date("2099-01-01"),
      revokedAt: null,
    };
  },
  async listEmployeeDepartmentIds() {
    return ["dept-admin"];
  },
  async listEmployeeRoles() {
    return [
      {
        roleCode: "security_admin",
        active: true,
        permissions: [METRICS_READ_PERMISSION],
      },
    ];
  },
} as unknown as IdentityRepository;

describe("health endpoints", () => {
  it("returns liveness without checking dependencies", async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ApiModule.forTest({ databaseCheck: async () => true })],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer())
      .get("/internal/health/live")
      .set("x-request-id", "01JZ3M8V9Z3V4F2V3K0R4Y8P6S")
      .expect(200)
      .expect("x-request-id", "01JZ3M8V9Z3V4F2V3K0R4Y8P6S")
      .expect(({ body }) => {
        expect(body.status).toBe("ok");
      });

    await app.close();
  });

  it("reports readiness as degraded when postgres is down", async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ApiModule.forTest({ databaseCheck: async () => false })],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer())
      .get("/internal/health/ready")
      .expect(503)
      .expect(({ body }) => {
        expect(body.status).toBe("degraded");
        expect(body.checks.postgres).toBe("down");
        expect(body.timestamp).toEqual(expect.any(String));
      });

    await app.close();
  });

  it("rejects anonymous access to the metrics endpoint", async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ApiModule.forTest({ databaseCheck: async () => true })],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer()).get("/internal/metrics").expect(401);

    await app.close();
  });

  it("exposes Prometheus metrics to an authorized reader", async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ApiModule.forTest({
          databaseCheck: async () => true,
          identity: new IdentityService(metricsAdminRepository),
        }),
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer())
      .get("/internal/metrics")
      .set({
        "x-employee-id": "E-METRICS",
        "x-session-id": "session-E-METRICS",
      })
      .expect(200)
      .expect("Content-Type", /text\/plain/)
      .expect(({ text }) => {
        expect(text).toContain("ai_hub_http_request_duration_seconds");
        expect(text).toContain("ai_hub_database_ready");
      });

    await app.close();
  });
});
