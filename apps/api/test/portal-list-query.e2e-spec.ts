import {
  createIdentityCookieBridge,
  type IdentityService,
  type PortalService,
} from "@ai-hub/server";
import { ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ApiModule } from "../src/api.module.js";

interface ListInput {
  query?: string;
  category?: string;
  sortBy?: string;
  page: number;
  pageSize: number;
}

describe("T-P3-018 技能列表查询参数对齐", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  const listInputs: ListInput[] = [];

  beforeAll(async () => {
    app = await createApp(listInputs);
  });

  afterAll(async () => {
    await app.close();
  });

  it("q/category/sortBy/page/pageSize 透传到服务层", async () => {
    await request(app.getHttpServer())
      .get(
        "/internal/portal/skills?q=助手&category=productivity&sortBy=updated_at&page=2&pageSize=24",
      )
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ items: [], total: 0, page: 2, pageSize: 24 });
      });

    expect(listInputs.at(-1)).toMatchObject({
      query: "助手",
      category: "productivity",
      sortBy: "updated_at",
      page: 2,
      pageSize: 24,
    });
  });

  it("旧 query 别名继续被接受，q 优先", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills?query=旧词")
      .expect(200);
    expect(listInputs.at(-1)?.query).toBe("旧词");

    await request(app.getHttpServer())
      .get("/internal/portal/skills?q=新词&query=旧词")
      .expect(200);
    expect(listInputs.at(-1)?.query).toBe("新词");
  });

  it("合法目标排序值 score/stars/downloads/installs 均放行", async () => {
    for (const sortBy of ["score", "stars", "downloads", "installs"]) {
      await request(app.getHttpServer())
        .get(`/internal/portal/skills?sortBy=${sortBy}`)
        .expect(200);
      expect(listInputs.at(-1)?.sortBy).toBe(sortBy);
    }
  });

  it("非法分页参数回落默认 page=1、pageSize=20，不白屏", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills?page=abc&pageSize=xyz")
      .expect(200);
    expect(listInputs.at(-1)).toMatchObject({ page: 1, pageSize: 20 });
  });
});

async function createApp(listInputs: ListInput[]) {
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
    async list(_actor: unknown, _type: string, input: ListInput) {
      listInputs.push(input);
      return {
        items: [],
        total: 0,
        page: input.page,
        pageSize: input.pageSize,
      };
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
