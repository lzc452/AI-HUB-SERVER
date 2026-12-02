import { BadRequestException, NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@ai-hub/contracts";
import { PortalController } from "./portal.controller.js";
import type { PortalService } from "./portal.service.js";
import type {
  PortalResourceItem,
  PortalSkillFilePreview,
} from "./portal.types.js";

const actor: ActorContext = {
  employeeId: "E100",
  roleCodes: ["employee"],
  departmentIds: ["dept-platform"],
  primaryDepartmentId: "dept-platform",
  sessionId: "session-E100",
};

function createController(service: Partial<PortalService>) {
  return new PortalController(service as never);
}

describe("PortalController 分类目录", () => {
  it("匿名（无 actor）以 null 调用 service.categories 并返回信封", async () => {
    const items = [
      { categoryId: "cat-productivity", name: "效率工具", isHot: true },
    ];
    const categories = vi.fn(async () => ({ count: 1, items }));
    const controller = createController({ categories });

    const result = await controller.categories(undefined);

    expect(categories).toHaveBeenCalledWith(null);
    expect(result).toEqual({ count: 1, items });
  });

  it("已登录 actor 原样透传给服务层", async () => {
    const categories = vi.fn(async () => ({ count: 0, items: [] }));
    const controller = createController({ categories });

    await controller.categories(actor);

    expect(categories).toHaveBeenCalledWith(actor);
  });

  it("仓储读取失败的错误码经控制器包装为 400（ProblemDetails 由全局过滤器输出）", async () => {
    const categories = vi.fn(async () => {
      throw new Error("CATALOG_CATEGORIES_READ_FAILED");
    });
    const controller = createController({ categories });

    await expect(controller.categories(undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe("PortalController 公开详情委托", () => {
  const published: PortalResourceItem = {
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
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  it("应用详情匿名以 null actor 调用 service.detail，参数原样透传", async () => {
    const detail = vi.fn(async () => published);
    const controller = createController({ detail });

    const result = await controller.app(undefined, "E-OWNER", "my-app");

    expect(detail).toHaveBeenCalledWith(null, "app", "E-OWNER", "my-app");
    expect(result).toEqual(published);
  });

  it("MCP 详情不带 owner，以 null 透传", async () => {
    const detail = vi.fn(async () => published);
    const controller = createController({ detail });

    await controller.mcp(undefined, "mcp-slug");

    expect(detail).toHaveBeenCalledWith(null, "mcp", null, "mcp-slug");
  });

  it("详情 NOT_FOUND 错误码包装为 404", async () => {
    const detail = vi.fn(async () => {
      throw new Error("PORTAL_RESOURCE_NOT_FOUND");
    });
    const controller = createController({ detail });

    await expect(
      controller.app(undefined, "E-OWNER", "missing-app"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("未知资源类型解析失败包装为 400", async () => {
    const listComments = vi.fn(async () => []);
    const controller = createController({ listComments });

    await expect(
      controller.comments(undefined, "bogus", "R-1", {}),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("T-P6-041 部门专区卡片只读委托", () => {
  it("匿名以 null actor 调用 service.departments 并原样返回卡片列表", async () => {
    const items = [
      {
        departmentId: "D-1",
        name: "平台研发部",
        description: "",
        memberCount: 3,
        applicationCount: 2,
      },
    ];
    const departments = vi.fn(async () => items);
    const controller = createController({ departments });

    const result = await controller.departments(undefined);

    expect(departments).toHaveBeenCalledWith(null);
    expect(result).toEqual(items);
  });

  it("部门详情把 null actor 与 id 透传 service.department", async () => {
    const detail = {
      departmentId: "D-1",
      name: "平台研发部",
      description: "",
      metadata: {},
      applications: [],
    };
    const department = vi.fn(async () => detail);
    const controller = createController({ department });

    const result = await controller.department(undefined, "D-1");

    expect(department).toHaveBeenCalledWith(null, "D-1");
    expect(result).toEqual(detail);
  });
});

describe("T-P6-043 应用评选周榜只读委托", () => {
  it("匿名以 null actor 调用 service.hunt 并原样回传条目数组", async () => {
    const items = [
      {
        periodId: "P-1",
        periodName: "本周评选",
        periodStatus: "active",
        entryId: "E-1",
        applicationId: "A-1",
        name: "示例应用",
        summary: "",
        voteCount: 3,
        hasVoted: false,
      },
    ];
    const hunt = vi.fn(async () => items);
    const controller = createController({ hunt });

    const result = await controller.hunt(undefined);

    expect(hunt).toHaveBeenCalledWith(null);
    expect(result).toEqual(items);
  });
});

describe("PortalController 插件列表/详情委托", () => {
  const plugin: PortalResourceItem = {
    resourceId: "00000000-0000-0000-0000-000000000002",
    resourceType: "plugin",
    ownerEmployeeId: "E-OWNER",
    ownerName: "负责人",
    slug: "doc-plugin",
    name: "文档插件",
    summary: "插件摘要",
    status: "published",
    metadata: {},
    favoriteCount: 0,
    isFavorited: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  it("插件列表匿名以 null actor 调用 service.list 并透传查询", async () => {
    const list = vi.fn(async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    }));
    const controller = createController({ list });

    await controller.plugins(undefined, { q: "日历" });

    expect(list).toHaveBeenCalledWith(
      null,
      "plugin",
      expect.objectContaining({ query: "日历" }),
    );
  });

  it("插件详情匿名以 null actor 透传 owner/slug", async () => {
    const detail = vi.fn(async () => plugin);
    const controller = createController({ detail });

    const result = await controller.plugin(undefined, "E-OWNER", "doc-plugin");

    expect(detail).toHaveBeenCalledWith(
      null,
      "plugin",
      "E-OWNER",
      "doc-plugin",
    );
    expect(result).toEqual(plugin);
  });

  it("插件详情 NOT_FOUND 包装为 404", async () => {
    const detail = vi.fn(async () => {
      throw new Error("PORTAL_RESOURCE_NOT_FOUND");
    });
    const controller = createController({ detail });

    await expect(
      controller.plugin(undefined, "E-OWNER", "missing"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("PortalController MCP 列表/详情委托", () => {
  it("MCP 列表匿名以 null actor 调用 service.list 并透传查询", async () => {
    const list = vi.fn(async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    }));
    const controller = createController({ list });

    await controller.mcps(undefined, { sortBy: "updated_at" });

    expect(list).toHaveBeenCalledWith(
      null,
      "mcp",
      expect.objectContaining({ sortBy: "updated_at" }),
    );
  });

  it("MCP 详情不带 owner 段，NOT_FOUND 包装为 404", async () => {
    const detail = vi.fn(async () => {
      throw new Error("PORTAL_RESOURCE_NOT_FOUND");
    });
    const controller = createController({ detail });

    await expect(
      controller.mcp(undefined, "missing-mcp"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("PortalController 评论列表委托", () => {
  it("匿名以 null actor 透传类型/资源与排序", async () => {
    const listComments = vi.fn(async () => []);
    const controller = createController({ listComments });

    await controller.comments(undefined, "skill", "S-1", { sort: "new" });

    expect(listComments).toHaveBeenCalledWith(null, "skill", "S-1", "new");
  });

  it("未传排序时以 null 透传", async () => {
    const listComments = vi.fn(async () => []);
    const controller = createController({ listComments });

    await controller.comments(undefined, "skill", "S-1", {});

    expect(listComments).toHaveBeenCalledWith(null, "skill", "S-1", null);
  });

  it("资源不存在包装为 404", async () => {
    const listComments = vi.fn(async () => {
      throw new Error("PORTAL_RESOURCE_NOT_FOUND");
    });
    const controller = createController({ listComments });

    await expect(
      controller.comments(undefined, "skill", "MISSING", {}),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("PortalController 版本历史委托", () => {
  it("匿名以 null actor 透传 native 类型与资源", async () => {
    const listVersions = vi.fn(async () => []);
    const controller = createController({ listVersions });

    await controller.versions(undefined, "skill", "S-1");

    expect(listVersions).toHaveBeenCalledWith(null, "skill", "S-1");
  });

  it("app 类型不属于 native 版本表，包装为 400", async () => {
    const listVersions = vi.fn(async () => []);
    const controller = createController({ listVersions });

    await expect(
      controller.versions(undefined, "app", "A-1"),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("资源不存在包装为 404", async () => {
    const listVersions = vi.fn(async () => {
      throw new Error("PORTAL_RESOURCE_NOT_FOUND");
    });
    const controller = createController({ listVersions });

    await expect(
      controller.versions(undefined, "skill", "MISSING"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("PortalController 技能文件树委托", () => {
  it("文件清单匿名以 null actor 透传 owner/slug/version", async () => {
    const skillFiles = vi.fn(async () => ({ items: [], total: 0 }));
    const controller = createController({ skillFiles });

    await controller.skillFiles(undefined, "E-OWNER", "doc-helper", {
      version: "1.0.0",
    });

    expect(skillFiles).toHaveBeenCalledWith(
      null,
      "E-OWNER",
      "doc-helper",
      "1.0.0",
    );
  });

  it("文件预览匿名透传 path 与 version", async () => {
    const preview: PortalSkillFilePreview = {
      fileId: "F-1",
      path: "SKILL.md",
      sizeBytes: 12,
      sha256: null,
      mimeType: "text/markdown",
      scanStatus: "passed",
      version: "1.0.0",
      language: "markdown",
      binary: false,
      truncated: false,
      content: "# 文档助手",
    };
    const skillFilePreview = vi.fn(async () => preview);
    const controller = createController({ skillFilePreview });

    await controller.skillFilePreview(undefined, "E-OWNER", "doc-helper", {
      path: "SKILL.md",
    });

    expect(skillFilePreview).toHaveBeenCalledWith(
      null,
      "E-OWNER",
      "doc-helper",
      "SKILL.md",
      null,
    );
  });

  it("文件 NOT_FOUND 包装为 404", async () => {
    const skillFilePreview = vi.fn(async () => {
      throw new Error("PORTAL_RESOURCE_NOT_FOUND");
    });
    const controller = createController({ skillFilePreview });

    await expect(
      controller.skillFilePreview(undefined, "E-OWNER", "doc-helper", {
        path: "MISSING.md",
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("非法文件路径包装为 400", async () => {
    const skillFilePreview = vi.fn(async () => {
      throw new Error("PORTAL_FILE_PATH_INVALID");
    });
    const controller = createController({ skillFilePreview });

    await expect(
      controller.skillFilePreview(undefined, "E-OWNER", "doc-helper", {
        path: "../SKILL.md",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe("PortalController 专家包列表/详情/批量只读", () => {
  const packageSummary = {
    packageId: "P-1",
    packageSlug: "tech-test-automation",
    name: "测试自动化专家包",
    summary: "覆盖测试自动化的技能集合",
    ownerEmployeeId: "E-OWNER",
    ownerName: "负责人",
    skillCount: 1,
  };

  it("列表查询归一化后透传给服务层分页读模型", async () => {
    const skillPackages = vi.fn(async () => ({
      items: [packageSummary],
      total: 1,
      page: 2,
      pageSize: 10,
    }));
    const controller = createController({ skillPackages });

    await controller.skillPackages({
      q: "测试",
      sortBy: "name",
      page: "2",
      pageSize: "10",
    });

    expect(skillPackages).toHaveBeenCalledWith({
      query: "测试",
      sortBy: "name",
      page: 2,
      pageSize: 10,
    });
  });

  it("包详情委托 slug；NOT_FOUND 包装为 404", async () => {
    const found = createController({
      skillPackage: vi.fn(async () => ({
        ...packageSummary,
        skills: [],
      })),
    });
    const result = await found.skillPackage("tech-test-automation");
    expect(result).toMatchObject({ packageSlug: "tech-test-automation" });

    const missing = createController({
      skillPackage: vi.fn(async () => {
        throw new Error("PORTAL_SKILL_PACKAGE_NOT_FOUND");
      }),
    });
    await expect(
      missing.skillPackage("missing-package"),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("批量只读匿名以 null actor 透传 ids，信封原样返回", async () => {
    const batchSkills = vi.fn(async () => ({
      count: 1,
      items: [],
      missing: ["missing"],
    }));
    const controller = createController({ batchSkills });

    const result = await controller.batchSkills(undefined, {
      ids: ["S-1", "missing"],
    });

    expect(batchSkills).toHaveBeenCalledWith(null, {
      ids: ["S-1", "missing"],
    });
    expect(result).toEqual({ count: 1, items: [], missing: ["missing"] });
  });
});

describe("PortalController 发布路由登录态委托（匿名 401 由 PermissionGuard 承担）", () => {
  const resourceItem: PortalResourceItem = {
    resourceId: "00000000-0000-0000-0000-000000000001",
    resourceType: "app",
    ownerEmployeeId: "E100",
    ownerName: "负责人",
    slug: "my-app",
    name: "我的应用",
    summary: "摘要",
    status: "draft",
    metadata: {},
    favoriteCount: 0,
    isFavorited: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  it("草稿读取把登录 actor 与 applicationId 原样透传服务层", async () => {
    const draft = vi.fn(async () => ({
      resource: resourceItem,
      applicationDraft: { version: "1.0.0", changelog: "初始" } as never,
      draftUpdatedAt: "2026-01-01T00:00:00.000Z",
    }));
    const controller = createController({ draft });

    await controller.draft(actor, "A-1");

    expect(draft).toHaveBeenCalledWith(actor, "A-1");
  });

  it("创建草稿把登录 actor 与请求体透传服务层", async () => {
    const createDraft = vi.fn(async () => resourceItem);
    const controller = createController({ createDraft });
    const body = {
      resourceType: "app" as const,
      slug: "x",
      name: "X",
      summary: "摘要",
    };

    await controller.createDraft(actor, body);

    expect(createDraft).toHaveBeenCalledWith(actor, body);
  });

  it("提交审核把登录 actor 与解析后的资源类型/id 透传服务层", async () => {
    const submit = vi.fn(async () => resourceItem);
    const controller = createController({ submit });

    await controller.submit(actor, "app", "A-1");

    expect(submit).toHaveBeenCalledWith(actor, "app", "A-1");
  });

  it("更新草稿把登录 actor/类型/id/请求体透传服务层", async () => {
    const updateDraft = vi.fn(async () => resourceItem);
    const controller = createController({ updateDraft });
    const body = { slug: "my-app", name: "我的应用", summary: "摘要" };

    await controller.updateDraft(actor, "skill", "S-1", body);

    expect(updateDraft).toHaveBeenCalledWith(actor, "skill", "S-1", body);
  });

  it("批准动作把登录 actor/类型/id/意见透传服务层", async () => {
    const approve = vi.fn(async () => resourceItem);
    const controller = createController({ approve });

    await controller.approve(actor, "skill", "S-1", { comment: "同意" });

    expect(approve).toHaveBeenCalledWith(actor, "skill", "S-1", "同意");
  });

  it("要求修改动作把登录 actor/类型/id/意见透传服务层", async () => {
    const requestChanges = vi.fn(async () => resourceItem);
    const controller = createController({ requestChanges });

    await controller.requestChanges(actor, "skill", "S-1", {
      comment: "请补充",
    });

    expect(requestChanges).toHaveBeenCalledWith(
      actor,
      "skill",
      "S-1",
      "请补充",
    );
  });

  it("发布动作把登录 actor/类型/id 透传服务层", async () => {
    const publish = vi.fn(async () => resourceItem);
    const controller = createController({ publish });

    await controller.publish(actor, "skill", "S-1");

    expect(publish).toHaveBeenCalledWith(actor, "skill", "S-1");
  });

  it("下架动作把登录 actor/类型/id/原因透传服务层", async () => {
    const withdraw = vi.fn(async () => resourceItem);
    const controller = createController({ withdraw });

    await controller.withdraw(actor, "skill", "S-1", { reason: "不再维护" });

    expect(withdraw).toHaveBeenCalledWith(actor, "skill", "S-1", "不再维护");
  });
});

describe("T-P5-034 收藏 toggle 与收藏列表委托", () => {
  it("收藏把登录 actor/类型/id/active 透传服务层", async () => {
    const favorite = vi.fn(async () => ({
      resourceId: "S-1",
      resourceType: "skill" as const,
      active: true,
    }));
    const controller = createController({ favorite });

    await controller.favorite(actor, "skill", "S-1", { active: true });

    expect(favorite).toHaveBeenCalledWith(actor, "skill", "S-1", true);
  });

  it("收藏列表把登录 actor 与归一化分页透传服务层", async () => {
    const stars = vi.fn(async () => ({
      items: [],
      total: 0,
      page: 2,
      pageSize: 12,
    }));
    const controller = createController({ stars });

    await controller.stars(actor, { page: "2", pageSize: "12" } as never);

    expect(stars).toHaveBeenCalledWith(actor, 2, 12);
  });
});

describe("T-P5-037 个人工作台概览委托", () => {
  it("登录 actor 原样透传 dashboard 服务，计数与最近发布原样返回", async () => {
    const summary = {
      counts: { apps: 1, skills: 2, plugins: 0, mcps: 0, favorites: 3 },
      recentResources: [],
    };
    const dashboard = vi.fn(async () => summary);
    const controller = createController({ dashboard });

    const result = await controller.dashboard(actor);

    expect(dashboard).toHaveBeenCalledWith(actor);
    expect(result).toEqual(summary);
  });

  it("仓储读取失败包装为 400", async () => {
    const dashboard = vi.fn(async () => {
      throw new Error("PORTAL_DASHBOARD_READ_FAILED");
    });
    const controller = createController({ dashboard });

    await expect(controller.dashboard(actor)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
