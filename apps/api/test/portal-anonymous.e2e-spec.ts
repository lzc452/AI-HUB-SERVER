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
  permissions: [],
  departmentIds: ["dept-portal"],
  primaryDepartmentId: "dept-portal",
  sessionId,
});

describe("Portal 公开读端点匿名访问", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  const identityCalls: Array<{ employeeId: string; sessionId: string }> = [];
  const listActors: Array<TestActor | null> = [];
  const listInputs: Array<{ ownerEmployeeId?: string }> = [];
  const draftActors: Array<TestActor | null> = [];

  beforeAll(async () => {
    app = await createApp(identityCalls, listActors, listInputs, draftActors);
  });

  afterAll(async () => {
    await app.close();
  });

  it("无凭据 GET 列表返回 200 且以匿名身份调用服务", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        });
      });

    // 匿名请求不得触发会话解析
    expect(identityCalls).toHaveLength(0);
    expect(listActors).toEqual([null]);
  });

  it("无凭据 GET 首页与详情均可访问", async () => {
    await request(app.getHttpServer()).get("/internal/portal/home").expect(200);
    await request(app.getHttpServer())
      .get("/internal/portal/apps/E-OWNER/my-app")
      .expect(200);
    await request(app.getHttpServer())
      .get("/internal/portal/skill-packages")
      .expect(200);
    await request(app.getHttpServer())
      .get("/internal/portal/docs/about")
      .expect(200);
    expect(identityCalls).toHaveLength(0);
  });

  it("正常详情返回 ISO 时间字符串，匿名收藏布尔恒为 false", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps/E-OWNER/my-app")
      .expect(200)
      .expect(({ body }) => {
        expect(typeof body.createdAt).toBe("string");
        expect(body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(typeof body.updatedAt).toBe("string");
        expect(body.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(body.isFavorited).toBe(false);
      });
  });

  it("不存在或未发布的公开详情返回 404 ProblemDetails 信封", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps/E-OWNER/missing")
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("PORTAL_RESOURCE_NOT_FOUND");
        expect(body.status).toBe(404);
      });
  });

  it("无凭据 GET 插件列表返回 200 空列表", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/plugins")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        });
      });
  });

  it("插件详情不存在返回 404 ProblemDetails 信封", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/plugins/E-OWNER/missing")
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("PORTAL_RESOURCE_NOT_FOUND");
        expect(body.status).toBe(404);
      });
  });

  it("无凭据 GET MCP 列表返回 200 空列表", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/mcps")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        });
      });
  });

  it("MCP 详情不带 owner 段，不存在返回 404 ProblemDetails 信封", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/mcps/missing")
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("PORTAL_RESOURCE_NOT_FOUND");
        expect(body.status).toBe(404);
      });
  });

  it("无凭据 GET 专家包列表返回 200 分页空态", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill-packages")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
      });
    expect(identityCalls).toHaveLength(0);
  });

  it("专家包详情不存在返回 404 ProblemDetails 信封", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill-packages/missing")
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("PORTAL_SKILL_PACKAGE_NOT_FOUND");
        expect(body.status).toBe(404);
      });
  });

  it("无凭据 POST 技能批量只读返回 count/items/missing 信封，不触发会话解析", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/skills/batch")
      .send({ ids: ["S-1", "missing"] })
      .expect(200)
      .expect(({ body }) => {
        expect(body.count).toBe(1);
        expect(body.missing).toEqual(["missing"]);
        expect(Array.isArray(body.items)).toBe(true);
      });
    expect(identityCalls).toHaveLength(0);
  });

  it("批量命中成员保留 owner/slug/resourceId 供专区卡片链接技能详情", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/skills/batch")
      .send({ ids: ["S-1", "missing"] })
      .expect(200)
      .expect(({ body }) => {
        expect(body.items[0]).toMatchObject({
          resourceId: "00000000-0000-0000-0000-000000000001",
          ownerEmployeeId: "E-OWNER",
          slug: "doc-helper",
        });
      });
    expect(identityCalls).toHaveLength(0);
  });

  it("详情下不存在独立的推荐邻居子端点（边界 404）", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps/E-OWNER/my-app/recommendations")
      .expect(404);
  });

  it("评测端点未注册：TRACE 五维评测无后端来源，返回 404", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill/S-1/evaluation")
      .expect(404);
  });

  it("签名端点未注册：文档签名无后端数据面，返回 404", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills/getnote/versions/1.5.7/signature")
      .expect(404);
    expect(identityCalls).toHaveLength(0);
  });

  it("docs 未登记 pageKey 返回 404 占位，不推断页面已删除", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/docs/not-a-real-page")
      .expect(404);
  });

  it("about/updates 为已登记文档占位，匿名可读取", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/docs/updates")
      .expect(200);
    expect(identityCalls).toHaveLength(0);
  });

  it("携带有效会话时解析 actor 并返回个性化数据", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps")
      .set("x-employee-id", "E-logged-in")
      .set("x-session-id", "session-ok")
      .expect(200);

    expect(identityCalls).toEqual([
      { employeeId: "E-logged-in", sessionId: "session-ok" },
    ]);
    // 会话用户列表调用带 actor；此前匿名调用均为 null
    expect(listActors.at(-1)).toEqual(createActor("E-logged-in", "session-ok"));
    expect(listActors.slice(0, -1).every((actor) => actor === null)).toBe(true);
  });

  it("携带无效会话返回 401，不降级为匿名", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps")
      .set("x-employee-id", "E-stale")
      .set("x-session-id", "session-stale")
      .expect(401);
    expect(listActors).toHaveLength(4);
  });

  it("匿名响应带 public 缓存头与 Vary: Cookie", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps")
      .expect(200)
      .expect("Cache-Control", "public, max-age=300")
      .expect("Vary", "Cookie");
  });

  it("docs 内容页匿名响应不缓存", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/docs/about")
      .expect(200)
      .expect("Cache-Control", "no-cache");
  });

  it("已登录响应为 private no-cache", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps")
      .set("x-employee-id", "E-logged-in")
      .set("x-session-id", "session-ok")
      .expect(200)
      .expect("Cache-Control", "private, no-cache");
  });

  it("写端点与个人中心仍要求认证", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish")
      .send({ resourceType: "app", slug: "x", name: "X", summary: "摘要" })
      .expect(401);
    await request(app.getHttpServer())
      .get("/internal/portal/dashboard")
      .expect(401);
    await request(app.getHttpServer())
      .get("/internal/portal/dashboard/stars")
      .expect(401);
    await request(app.getHttpServer())
      .post("/internal/portal/skill/S-1/favorite")
      .send({ active: true })
      .expect(401);
  });

  it("发布草稿读取/续编/版本/提交路由匿名访问均 401，不触达服务层", async () => {
    const identityBefore = identityCalls.length;
    await request(app.getHttpServer())
      .get("/internal/portal/dashboard/publish/app/A-1")
      .expect(401);
    await request(app.getHttpServer())
      .put("/internal/portal/dashboard/publish/app/A-1")
      .send({ name: "X" })
      .expect(401);
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish/app/A-1/versions")
      .send({ version: "1.0.0", changelog: "x" })
      .expect(401);
    await request(app.getHttpServer())
      .post("/internal/portal/dashboard/publish/app/A-1/submit")
      .expect(401);
    expect(identityCalls.length).toBe(identityBefore);
    expect(draftActors).toHaveLength(0);
  });

  it("登录会话可进入受保护草稿读取，actor 原样委托到服务替身", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/dashboard/publish/app/A-1")
      .set("x-employee-id", "E-logged-in")
      .set("x-session-id", "session-ok")
      .expect(200);
    expect(identityCalls.at(-1)).toEqual({
      employeeId: "E-logged-in",
      sessionId: "session-ok",
    });
    expect(draftActors.at(-1)).toEqual(
      createActor("E-logged-in", "session-ok"),
    );
  });

  it("more 按 owner 筛选把 ownerEmployeeId 透传到列表服务", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/apps?ownerEmployeeId=E-OWNER")
      .expect(200);

    const lastInput = listInputs[listInputs.length - 1];
    expect(lastInput?.ownerEmployeeId).toBe("E-OWNER");
  });

  it("匿名读取技能文件树清单，返回 path/size/sha256 条目", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills/E-OWNER/doc-helper/files")
      .expect(200)
      .expect(({ body }) => {
        expect(body.total).toBe(1);
        expect(body.items[0]).toMatchObject({
          path: "SKILL.md",
          sizeBytes: 1024,
          sha256: "digest",
          version: "1.0.0",
        });
      });
  });

  it("匿名读取单文件 Markdown 预览，返回内容与文件树上下文", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills/E-OWNER/doc-helper/file?path=SKILL.md")
      .expect(200)
      .expect(({ body }) => {
        expect(body.path).toBe("SKILL.md");
        expect(body.binary).toBe(false);
        expect(body.truncated).toBe(false);
        expect(body.content).toBe("# 文档助手");
      });
  });

  it("文件不存在返回 404 ProblemDetails 信封", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills/E-OWNER/doc-helper/file?path=missing.md")
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("PORTAL_RESOURCE_NOT_FOUND");
        expect(body.status).toBe(404);
      });
  });

  it("路径穿越非法路径返回 400", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skills/E-OWNER/doc-helper/file?path=../SKILL.md")
      .expect(400);
  });

  it("匿名读取评论列表，根评论与楼中楼两层结构可见", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill/S-1/comments?sort=new")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toHaveLength(2);
        expect(body[0]).toMatchObject({
          commentId: "C-1",
          kind: "comment",
          parentComment: null,
        });
        expect(body[1]).toMatchObject({
          commentId: "C-2",
          kind: "reply",
          parentComment: { commentId: "C-1" },
        });
      });
  });

  it("无评论资源返回空列表", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill/empty/comments")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual([]);
      });
  });

  it("评论所属资源不存在返回 404 ProblemDetails 信封", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill/missing/comments")
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("PORTAL_RESOURCE_NOT_FOUND");
        expect(body.status).toBe(404);
      });
  });

  it("匿名发表评论仍被拦截 401，写链路不降级", async () => {
    await request(app.getHttpServer())
      .post("/internal/portal/skill/S-1/comments")
      .send({ body: "你好", parentCommentId: null })
      .expect(401);
  });

  it("匿名读取版本历史，当前/历史条目与 ISO 日期、最新标记可见", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill/S-1/versions")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toHaveLength(2);
        expect(body[0]).toMatchObject({
          versionId: "V-101",
          version: "1.1.0",
          changelog: "修复发布流程",
          isCurrent: true,
          scanStatus: "passed",
        });
        expect(body[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(body[1]).toMatchObject({
          versionId: "V-100",
          version: "1.0.0",
          changelog: "首次发布",
          isCurrent: false,
        });
        expect(typeof body[1].isCurrent).toBe("boolean");
      });
  });

  it("无版本历史的资源返回空列表", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill/empty/versions")
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual([]);
      });
  });

  it("版本所属资源不存在返回 404 ProblemDetails 信封", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/skill/missing/versions")
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("PORTAL_RESOURCE_NOT_FOUND");
        expect(body.status).toBe(404);
      });
  });

  it("app 类型不接入 native 版本表，返回 400", async () => {
    await request(app.getHttpServer())
      .get("/internal/portal/app/A-1/versions")
      .expect(400);
  });
});

async function createApp(
  identityCalls: Array<{ employeeId: string; sessionId: string }>,
  listActors: Array<TestActor | null>,
  listInputs: Array<{ ownerEmployeeId?: string }>,
  draftActors: Array<TestActor | null>,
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
  const portal = {
    async list(
      actor: TestActor | null,
      _type: string,
      input: { ownerEmployeeId?: string },
    ) {
      listActors.push(actor);
      listInputs.push(input);
      return { items: [], total: 0, page: 1, pageSize: 20 };
    },
    async home() {
      return {
        apps: [],
        skills: [],
        plugins: [],
        mcps: [],
        departments: [],
        skillPackages: [],
        updates: {
          pageKey: "updates",
          title: "更新",
          summary: "暂无更新",
        },
      };
    },
    async detail(
      _actor: TestActor | null,
      _type: string,
      _owner: string,
      slug: string,
    ) {
      if (slug === "missing") throw new Error("PORTAL_RESOURCE_NOT_FOUND");
      return {
        resourceId: "00000000-0000-0000-0000-000000000001",
        resourceType: "app",
        ownerEmployeeId: "E-OWNER",
        ownerName: "负责人",
        slug: "my-app",
        name: "我的应用",
        summary: "摘要",
        status: "published",
        metadata: {},
        favoriteCount: 0,
        isFavorited: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      };
    },
    async skillPackages() {
      return { items: [], total: 0, page: 1, pageSize: 20 };
    },
    async skillFiles() {
      return {
        items: [
          {
            fileId: "F-1",
            path: "SKILL.md",
            sizeBytes: 1024,
            sha256: "digest",
            mimeType: "text/markdown",
            scanStatus: "passed",
            version: "1.0.0",
          },
        ],
        total: 1,
      };
    },
    async skillFilePreview(
      _actor: TestActor | null,
      _owner: string,
      _slug: string,
      path: string,
    ) {
      if (path === "missing.md") throw new Error("PORTAL_RESOURCE_NOT_FOUND");
      if (path.includes("..")) throw new Error("PORTAL_FILE_PATH_INVALID");
      return {
        fileId: "F-1",
        path: "SKILL.md",
        sizeBytes: 1024,
        sha256: "digest",
        mimeType: "text/markdown",
        scanStatus: "passed",
        version: "1.0.0",
        language: "markdown",
        binary: false,
        truncated: false,
        content: "# 文档助手",
      };
    },
    async doc() {
      return {
        pageKey: "about",
        title: "关于",
        summary: "介绍",
        bodyMarkdown: "",
      };
    },
    async draft(actor: TestActor | null, _applicationId: string) {
      draftActors.push(actor);
      return {
        resource: { resourceId: "00000000-0000-0000-0000-000000000001" },
        applicationDraft: { version: "1.0.0", changelog: "初始" },
        draftUpdatedAt: "2026-01-01T00:00:00.000Z",
      };
    },
    async listComments(
      _actor: TestActor | null,
      _type: string,
      resourceId: string,
    ) {
      if (resourceId === "missing")
        throw new Error("PORTAL_RESOURCE_NOT_FOUND");
      if (resourceId === "empty") return [];
      return [
        {
          commentId: "C-1",
          resourceType: "skill",
          resourceId: "S-1",
          resourceName: "文档助手",
          resourceHref: "/skills/E-OWNER/doc-helper",
          body: "好",
          kind: "comment",
          author: { employeeId: "E-1", displayName: "同事" },
          parentComment: null,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        {
          commentId: "C-2",
          resourceType: "skill",
          resourceId: "S-1",
          resourceName: "文档助手",
          resourceHref: "/skills/E-OWNER/doc-helper",
          body: "回复楼中楼",
          kind: "reply",
          author: { employeeId: "E-2", displayName: "同事二" },
          parentComment: {
            commentId: "C-1",
            body: "好",
            author: { employeeId: "E-1", displayName: "同事" },
          },
          createdAt: "2026-01-02T00:00:00.000Z",
        },
      ];
    },
    async listVersions(
      _actor: TestActor | null,
      _type: string,
      resourceId: string,
    ) {
      if (resourceId === "missing")
        throw new Error("PORTAL_RESOURCE_NOT_FOUND");
      if (resourceId === "empty") return [];
      return [
        {
          versionId: "V-101",
          version: "1.1.0",
          changelog: "修复发布流程",
          createdAt: "2026-01-02T00:00:00.000Z",
          isCurrent: true,
          scanStatus: "passed",
        },
        {
          versionId: "V-100",
          version: "1.0.0",
          changelog: "首次发布",
          createdAt: "2026-01-01T00:00:00.000Z",
          isCurrent: false,
          scanStatus: "pending",
        },
      ];
    },
    async departments() {
      return [];
    },
    async skillPackage(packageSlug: string) {
      if (packageSlug === "missing")
        throw new Error("PORTAL_SKILL_PACKAGE_NOT_FOUND");
      return {
        packageId: "P-1",
        packageSlug,
        name: "测试自动化专家包",
        summary: "覆盖测试自动化的技能集合",
        ownerEmployeeId: "E-OWNER",
        ownerName: "负责人",
        skillCount: 1,
        skills: [],
      };
    },
    async batchSkills(_actor: TestActor | null, input: { ids: string[] }) {
      const items = input.ids
        .filter((id) => id === "S-1")
        .map(() => ({
          resourceId: "00000000-0000-0000-0000-000000000001",
          resourceType: "skill",
          ownerEmployeeId: "E-OWNER",
          ownerName: "负责人",
          slug: "doc-helper",
          name: "文档助手",
          summary: "帮助员工整理文档",
          status: "published",
          metadata: {},
          favoriteCount: 0,
          isFavorited: false,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }));
      const missing = input.ids.filter((id) => id !== "S-1");
      return { count: items.length, items, missing };
    },
    async hunt() {
      return [];
    },
  } as unknown as PortalService;
  const moduleRef = await Test.createTestingModule({
    imports: [
      ApiModule.forTest({
        databaseCheck: async () => true,
        identity,
        portal,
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
