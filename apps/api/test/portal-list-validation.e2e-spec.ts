import {
  createIdentityCookieBridge,
  type IdentityService,
  type PortalService,
} from "@ai-hub/server";
import { ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, it } from "vitest";

import { ApiModule } from "../src/api.module.js";

// 本文件必须在 swc 专用配置下运行（见 vitest.input-validation.config.ts）：
// esbuild 会剥离 decoratorMetadata，ValidationPipe 在默认配置下跳过 DTO 校验，
// 非法排序值的 400 边界只有在元数据保留的转译下才能实证。
describe("T-P3-018 技能列表排序枚举边界", () => {
  let app: Awaited<ReturnType<typeof createApp>>;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("trending/newest 等未登记排序值返回 400", async () => {
    for (const sortBy of ["trending", "newest"]) {
      await request(app.getHttpServer())
        .get(`/internal/portal/skills?sortBy=${sortBy}`)
        .expect(400);
    }
  });

  it("合法 score 排序值在同一管道下放行（对照）", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills?sortBy=score")
      .expect(200);
  });
});

describe("T-P3-027 专家包列表排序枚举与批量只读输入边界", () => {
  let app: Awaited<ReturnType<typeof createApp>>;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("包列表 score/downloads 等未登记排序值返回 400", async () => {
    for (const sortBy of ["score", "downloads", "stars"]) {
      await request(app.getHttpServer())
        .get(`/internal/portal/skill-packages?sortBy=${sortBy}`)
        .expect(400);
    }
  });

  it("包列表合法 name 排序值在同一管道下放行（对照）", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill-packages?sortBy=name")
      .expect(200);
  });

  it("批量只读 ids 非数组或元素非字符串返回 400", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/skills/batch")
      .send({ ids: "S-1" })
      .expect(400);
    await request(app.getHttpServer())
      .post("/internal/portal/skills/batch")
      .send({ ids: [1] })
      .expect(400);
  });

  it("批量只读合法 ids 数组返回 200 空信封（对照）", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/skills/batch")
      .send({ ids: ["S-1"] })
      .expect(200);
  });
});

describe("T-P4-031 发布草稿/版本 DTO 输入边界", () => {
  let app: Awaited<ReturnType<typeof createApp>>;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = { "x-employee-id": "E-header", "x-session-id": "session-1" };

  it("未登记 resourceType 返回 400", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish")
      .set(auth)
      .send({
        resourceType: "tool",
        slug: "demo",
        name: "演示应用",
        summary: "发布输入边界对照",
      })
      .expect(400);
  });

  it("slug 空串返回 400", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish")
      .set(auth)
      .send({
        resourceType: "skill",
        slug: "",
        name: "演示应用",
        summary: "发布输入边界对照",
      })
      .expect(400);
  });

  it("名称短于 2 个字符返回 400", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish")
      .set(auth)
      .send({
        resourceType: "skill",
        slug: "demo",
        name: "A",
        summary: "发布输入边界对照",
      })
      .expect(400);
  });

  it("概述短于 2 个字符返回 400", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish")
      .set(auth)
      .send({
        resourceType: "skill",
        slug: "demo",
        name: "演示应用",
        summary: "A",
      })
      .expect(400);
  });

  it("版本号空串返回 400", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish/skill/S-1/versions")
      .set(auth)
      .send({ version: "", changelog: "初始版本" })
      .expect(400);
  });

  it("变更说明超过 8000 字符返回 400", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish/skill/S-1/versions")
      .set(auth)
      .send({ version: "1.0.0", changelog: "x".repeat(8001) })
      .expect(400);
  });

  it("合法草稿与版本输入在同一管道下放行（对照）", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish")
      .set(auth)
      .send({
        resourceType: "skill",
        slug: "demo",
        name: "演示应用",
        summary: "发布输入边界对照",
      })
      .expect(201);
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish/skill/S-1/versions")
      .set(auth)
      .send({ version: "1.0.0", changelog: "初始版本" })
      .expect(201);
  });
});

async function createApp() {
  const identity = {
    async getActorContext(employeeId: string, sessionId: string) {
      return {
        employeeId,
        displayName: employeeId,
        roleCodes: ["employee"],
        permissions: [],
        departmentIds: ["dept-portal"],
        primaryDepartmentId: "dept-portal",
        sessionId,
      };
    },
  } as unknown as IdentityService;

  const portal = {
    async list() {
      return { items: [], total: 0, page: 1, pageSize: 20 };
    },
    async skillPackages() {
      return { items: [], total: 0, page: 1, pageSize: 20 };
    },
    async batchSkills() {
      return { count: 0, items: [], missing: [] };
    },
    async createDraft() {
      return { resourceId: "app-E-1", resourceType: "app" };
    },
    async saveVersion() {
      return { resourceId: "R-1", resourceType: "skill", version: "1.0.0" };
    },
  } as unknown as PortalService;

  const moduleRef = await Test.createTestingModule({
    imports: [
      ApiModule.forTest({ databaseCheck: async () => true, identity, portal }),
    ],
  }).compile();
  const built = moduleRef.createNestApplication();
  built.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  built.use(createIdentityCookieBridge());
  await built.init();
  return built;
}
