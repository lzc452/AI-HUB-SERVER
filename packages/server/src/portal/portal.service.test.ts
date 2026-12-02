import { describe, expect, it, vi } from "vitest";
import type { ActorContext, ApplicationDraft } from "@ai-hub/contracts";
import {
  assertPortalReplyParent,
  KyselyPortalRepository,
  redactPortalMetadata,
} from "./portal.repository.js";
import { PortalService } from "./portal.service.js";
import type {
  PortalCommentItem,
  PortalResourceItem,
  PortalResourceVersionItem,
  PortalSkillFileItem,
} from "./portal.types.js";

const owner: ActorContext = {
  employeeId: "E-OWNER",
  displayName: "资源所有者",
  primaryDepartmentId: "D-1",
  departmentIds: ["D-1"],
  roleCodes: ["employee"],
  permissions: [
    "application.create",
    "application.publish",
    "interaction.interact",
  ],
  sessionId: "S-1",
};

const reviewer: ActorContext = {
  ...owner,
  employeeId: "E-REVIEWER",
  displayName: "审核人",
  permissions: ["application.review", "application.publish"],
};
const applicationAdmin: ActorContext = {
  ...owner,
  employeeId: "E-APPLICATION-ADMIN",
  displayName: "应用管理员",
  roleCodes: ["application_admin"],
  permissions: ["application.manage", "application.publish"],
};

const resource = (
  status: PortalResourceItem["status"],
): PortalResourceItem => ({
  resourceId: "00000000-0000-0000-0000-000000000001",
  resourceType: "skill",
  ownerEmployeeId: owner.employeeId,
  ownerName: owner.displayName ?? "",
  slug: "document-helper",
  name: "文档助手",
  summary: "帮助员工整理文档",
  status,
  metadata: {},
  favoriteCount: 0,
  isFavorited: false,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
});

const applicationResource = (
  status: PortalResourceItem["status"],
): PortalResourceItem => ({
  ...resource(status),
  resourceId: "00000000-0000-0000-0000-000000000101",
  resourceType: "app",
  slug: "00000000-0000-0000-0000-000000000101",
});

const comment = (): PortalCommentItem => ({
  commentId: "C-1",
  resourceType: "skill",
  resourceId: resource("published").resourceId,
  resourceName: "文档助手",
  resourceHref: "/skills/E-OWNER/document-helper",
  body: "好",
  kind: "comment",
  author: { employeeId: "E-1", displayName: "同事" },
  parentComment: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
});

const reply = (): PortalCommentItem => ({
  ...comment(),
  commentId: "C-2",
  kind: "reply",
  body: "回复楼中楼",
  parentComment: {
    commentId: "C-1",
    body: "好",
    author: { employeeId: "E-1", displayName: "同事" },
  },
});

const versionItem = (
  over: Partial<PortalResourceVersionItem> = {},
): PortalResourceVersionItem => ({
  versionId: "V-101",
  version: "1.1.0",
  changelog: "修复发布流程",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
  isCurrent: true,
  scanStatus: "passed",
  ...over,
});

const applicationDraft: ApplicationDraft = {
  name: "文档助手",
  departmentId: "D-1",
  maintainerEmployeeIds: [owner.employeeId],
  categoryId: "productivity",
  applicationType: "web_app",
  tagIds: [],
  icon: { mode: "auto", backgroundColor: "#FFFFFF", text: "文", assetId: null },
  screenshotAssetIds: [],
  summaryHtml: "<p>帮助员工整理文档</p>",
  manualHtml: null,
  manualAssetId: null,
  examplesHtml: null,
  examplesAssetId: null,
  faq: [],
  audience: [
    {
      audienceType: "all",
      departmentId: null,
      employeeId: null,
      includeChildren: false,
    },
  ],
  risk: {
    handlesSensitiveData: false,
    sendsDataExternally: false,
    retainsConversations: false,
    retentionPeriod: null,
    modelProviders: ["local"],
    providerNote: null,
    affectsHighRiskDecisions: false,
    inputRestrictionDisclaimer: "不处理受限输入。",
  },
  deliveries: [],
  version: "1.0.0",
  changelog: "初始版本",
};

function createRepository(
  overrides: Partial<KyselyPortalRepository> = {},
): KyselyPortalRepository {
  return {
    createDraft: vi.fn(async (_actor, input) => ({
      ...resource("draft"),
      slug: input.slug,
    })),
    findResource: vi.fn(async () => null),
    findResourceById: vi.fn(async () => resource("draft")),
    listResources: vi.fn(async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    })),
    listComments: vi.fn(async () => []),
    listVersions: vi.fn(async () => []),
    listSkillFiles: vi.fn(async () => []),
    findSkillFile: vi.fn(async () => null),
    listSkillPackages: vi.fn(async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    })),
    getSkillPackage: vi.fn(async () => null),
    saveVersion: vi.fn(async () => undefined),
    transition: vi.fn(async (_actor, _type, _id, _from, to) => resource(to)),
    setFavorite: vi.fn(async (_actor, _type, _id, active) => active),
    listFavorites: vi.fn(async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    })),
    ...overrides,
  } as unknown as KyselyPortalRepository;
}

type ApplicationServiceMock = {
  claimReview: ReturnType<typeof vi.fn>;
  createApplication: ReturnType<typeof vi.fn>;
  getApplication: ReturnType<typeof vi.fn>;
  getDraft: ReturnType<typeof vi.fn>;
  getReviewQueue: ReturnType<typeof vi.fn>;
  listVersions: ReturnType<typeof vi.fn>;
  publish: ReturnType<typeof vi.fn>;
  review: ReturnType<typeof vi.fn>;
  saveDraft: ReturnType<typeof vi.fn>;
  submitDraft: ReturnType<typeof vi.fn>;
  withdraw: ReturnType<typeof vi.fn>;
};

function createApplicationService(
  overrides: Partial<ApplicationServiceMock> = {},
): ApplicationServiceMock {
  return {
    createApplication: vi.fn(async () => ({
      applicationId: applicationResource("draft").resourceId,
    })),
    saveDraft: vi.fn(async () => ({})),
    getDraft: vi.fn(async () => ({ draft: applicationDraft })),
    submitDraft: vi.fn(async () => ({})),
    listVersions: vi.fn(async () => [
      {
        applicationVersionId: "00000000-0000-0000-0000-000000000201",
        createdAt: new Date("2026-08-25T00:00:00.000Z"),
      },
    ]),
    getReviewQueue: vi.fn(async () => ({
      status: "available",
      claimedByEmployeeId: null,
    })),
    claimReview: vi.fn(async () => ({})),
    review: vi.fn(async () => ({})),
    getApplication: vi.fn(async () => ({
      status: "approved",
      currentVersionId: "00000000-0000-0000-0000-000000000201",
    })),
    publish: vi.fn(async () => ({})),
    withdraw: vi.fn(async () => ({})),
    ...overrides,
  };
}

function createPortalService(
  repository: KyselyPortalRepository,
  applications: ApplicationServiceMock,
) {
  return new PortalService(repository, applications as never);
}

describe("PortalService", () => {
  it("读取应用完整草稿与更新时间，并先校验 owner", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("draft")),
    });
    const applications = createApplicationService({
      getDraft: vi.fn(async () => ({
        draft: applicationDraft,
        updatedAt: "2026-08-28T01:02:03.000Z",
      })),
    });
    const result = await createPortalService(repository, applications).draft(
      owner,
      applicationResource("draft").resourceId,
    );
    expect(result.applicationDraft).toEqual(applicationDraft);
    expect(result.draftUpdatedAt).toBe("2026-08-28T01:02:03.000Z");
    expect(applications.getDraft).toHaveBeenCalledWith(
      owner,
      applicationResource("draft").resourceId,
    );
  });

  it("空壳应用草稿读取返回明确的 NOT_FOUND 错误", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("draft")),
    });
    const applications = createApplicationService({
      getDraft: vi.fn(async () => {
        throw new Error("DRAFT_NOT_FOUND");
      }),
    });
    await expect(
      createPortalService(repository, applications).draft(
        owner,
        applicationResource("draft").resourceId,
      ),
    ).rejects.toThrow("PORTAL_APP_DRAFT_NOT_FOUND");
  });

  it("规范化 slug 并创建独立 Skill 草稿", async () => {
    const repository = createRepository();
    const service = new PortalService(repository);

    const result = await service.createDraft(owner, {
      resourceType: "skill",
      slug: "Document-Helper",
      name: "文档助手",
      summary: "帮助员工整理文档",
    });

    expect(result.slug).toBe("document-helper");
    expect(repository.createDraft).toHaveBeenCalledWith(
      owner,
      expect.objectContaining({
        slug: "document-helper",
        resourceType: "skill",
      }),
    );
  });

  it("拒绝包含路径字符的 slug", async () => {
    const service = new PortalService(createRepository());
    await expect(
      service.createDraft(owner, {
        resourceType: "plugin",
        slug: "../plugin",
        name: "安全插件",
        summary: "用于验证发布输入",
      }),
    ).rejects.toThrow("PORTAL_SLUG_INVALID");
  });

  describe("T-P4-031 发布表单字段约束证据", () => {
    it("名称短于 2 个字符抛 PORTAL_NAME_INVALID", async () => {
      const service = new PortalService(createRepository());
      await expect(
        service.createDraft(owner, {
          resourceType: "skill",
          slug: "short-name",
          name: "A",
          summary: "用于验证名称长度边界",
        }),
      ).rejects.toThrow("PORTAL_NAME_INVALID");
    });

    it("概述短于 2 个字符抛 PORTAL_SUMMARY_INVALID", async () => {
      const service = new PortalService(createRepository());
      await expect(
        service.createDraft(owner, {
          resourceType: "skill",
          slug: "short-summary",
          name: "摘要边界校验",
          summary: "A",
        }),
      ).rejects.toThrow("PORTAL_SUMMARY_INVALID");
    });

    it("版本号含非法分隔符抛 PORTAL_VERSION_INVALID", async () => {
      const service = new PortalService(createRepository());
      await expect(
        service.saveVersion(owner, "skill", resource("draft").resourceId, {
          version: "1.0/0",
          changelog: "初始版本",
        }),
      ).rejects.toThrow("PORTAL_VERSION_INVALID");
    });

    it("版本号先归一化去空白再匹配版本正则", async () => {
      const repository = createRepository();
      const service = new PortalService(repository);

      await service.saveVersion(owner, "skill", resource("draft").resourceId, {
        version: " 1.1.0 ",
        changelog: "修复发布流程",
      });

      expect(repository.saveVersion).toHaveBeenCalledWith(
        owner,
        "skill",
        resource("draft").resourceId,
        expect.objectContaining({ version: "1.1.0" }),
      );
    });
  });

  it("所有者可提交草稿进入审核", async () => {
    const repository = createRepository();
    const service = new PortalService(repository);

    const result = await service.submit(
      owner,
      "skill",
      resource("draft").resourceId,
    );

    expect(result.status).toBe("in_review");
    expect(repository.transition).toHaveBeenCalledWith(
      owner,
      "skill",
      resource("draft").resourceId,
      ["draft", "withdrawn"],
      "in_review",
    );
  });

  it("禁止资源所有者自审", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("in_review")),
    });
    const service = new PortalService(repository);
    const ownerReviewer = { ...reviewer, employeeId: owner.employeeId };

    await expect(
      service.approve(ownerReviewer, "skill", resource("in_review").resourceId),
    ).rejects.toThrow("PORTAL_SELF_REVIEW_FORBIDDEN");
  });

  it("审核人可批准他人的待审资源", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("in_review")),
    });
    const service = new PortalService(repository);

    const result = await service.approve(
      reviewer,
      "skill",
      resource("in_review").resourceId,
    );

    expect(result.status).toBe("approved");
  });
});

describe("T-P4-032 原生资源状态机与只读时间线边界", () => {
  it("下架后重新提交仍从 withdrawn 进入审核", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("withdrawn")),
    });
    const service = new PortalService(repository);

    const result = await service.submit(
      owner,
      "skill",
      resource("withdrawn").resourceId,
    );

    expect(result.status).toBe("in_review");
    expect(repository.transition).toHaveBeenCalledWith(
      owner,
      "skill",
      resource("withdrawn").resourceId,
      ["draft", "withdrawn"],
      "in_review",
    );
  });

  it("审核人驳回待审资源回到草稿状态", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("in_review")),
    });
    const service = new PortalService(repository);

    const result = await service.requestChanges(
      reviewer,
      "skill",
      resource("in_review").resourceId,
    );

    expect(result.status).toBe("draft");
    expect(repository.transition).toHaveBeenCalledWith(
      reviewer,
      "skill",
      resource("in_review").resourceId,
      ["in_review"],
      "draft",
    );
  });

  it("所有者可把已批准资源发布上线", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("approved")),
    });
    const service = new PortalService(repository);

    const result = await service.publish(
      owner,
      "skill",
      resource("approved").resourceId,
    );

    expect(result.status).toBe("published");
    expect(repository.transition).toHaveBeenCalledWith(
      owner,
      "skill",
      resource("approved").resourceId,
      ["approved"],
      "published",
    );
  });

  it("所有者可下架已发布资源", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
    });
    const service = new PortalService(repository);

    const result = await service.withdraw(
      owner,
      "skill",
      resource("published").resourceId,
    );

    expect(result.status).toBe("withdrawn");
    expect(repository.transition).toHaveBeenCalledWith(
      owner,
      "skill",
      resource("published").resourceId,
      ["published", "in_review", "approved"],
      "withdrawn",
    );
  });

  it("非所有者不能提交他人草稿", async () => {
    const repository = createRepository();
    const service = new PortalService(repository);
    const other = { ...owner, employeeId: "E-OTHER", permissions: [] };

    await expect(
      service.submit(other, "skill", resource("draft").resourceId),
    ).rejects.toThrow("PORTAL_RESOURCE_OWNER_REQUIRED");
    expect(repository.transition).not.toHaveBeenCalled();
  });

  it("无审核权限不能批准或驳回", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("in_review")),
    });
    const service = new PortalService(repository);
    const plain = { ...reviewer, permissions: [] };

    await expect(
      service.approve(plain, "skill", resource("in_review").resourceId),
    ).rejects.toThrow("PORTAL_REVIEW_FORBIDDEN");
    await expect(
      service.requestChanges(plain, "skill", resource("in_review").resourceId),
    ).rejects.toThrow("PORTAL_REVIEW_FORBIDDEN");
  });

  it("状态不在允许来源集合时冲突错误原样透传，不猜测流转", async () => {
    const repository = createRepository({
      transition: vi.fn(async () => {
        throw new Error("PORTAL_RESOURCE_STATE_CONFLICT");
      }),
    });
    const service = new PortalService(repository);

    await expect(
      service.submit(owner, "skill", resource("archived").resourceId),
    ).rejects.toThrow("PORTAL_RESOURCE_STATE_CONFLICT");
  });
});

describe("T-P4-033 作者侧动作入口权限闸门", () => {
  it("无创建权限不能建立发布草稿", async () => {
    const repository = createRepository();
    const service = new PortalService(repository);
    const plain = { ...owner, permissions: [] };

    await expect(
      service.createDraft(plain, {
        resourceType: "skill",
        slug: "plain-draft",
        name: "普通用户草稿",
        summary: "用于验证创建权限闸门",
      }),
    ).rejects.toThrow("PORTAL_PUBLISH_FORBIDDEN");
    expect(repository.createDraft).not.toHaveBeenCalled();
  });

  it("非所有者不能更新他人草稿", async () => {
    const updateDraft = vi.fn(async () => resource("draft"));
    const repository = createRepository({ updateDraft });
    const service = new PortalService(repository);
    const other = { ...owner, employeeId: "E-OTHER", permissions: [] };

    await expect(
      service.updateDraft(other, "skill", resource("draft").resourceId, {
        slug: "foreign-draft",
        name: "他人草稿",
        summary: "用于验证续编归属闸门",
      }),
    ).rejects.toThrow("PORTAL_RESOURCE_OWNER_REQUIRED");
    expect(updateDraft).not.toHaveBeenCalled();
  });

  it("非所有者且无发布权限不能发布他人资源", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("approved")),
    });
    const service = new PortalService(repository);
    const other = { ...owner, employeeId: "E-OTHER", permissions: [] };

    await expect(
      service.publish(other, "skill", resource("approved").resourceId),
    ).rejects.toThrow("PORTAL_RESOURCE_OWNER_REQUIRED");
    expect(repository.transition).not.toHaveBeenCalled();
  });

  it("非所有者不能下架他人原生资源", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
    });
    const service = new PortalService(repository);
    const other = { ...owner, employeeId: "E-OTHER", permissions: [] };

    await expect(
      service.withdraw(other, "skill", resource("published").resourceId),
    ).rejects.toThrow("PORTAL_RESOURCE_OWNER_REQUIRED");
    expect(repository.transition).not.toHaveBeenCalled();
  });
});

describe("T-P5-034 收藏 toggle 往返与收藏列表读模型", () => {
  it("收藏（active=true）返回三字段并把 actor/类型/id/动作传给仓储", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
    });
    const service = new PortalService(repository);

    const result = await service.favorite(
      owner,
      "skill",
      resource("published").resourceId,
      true,
    );

    expect(result).toEqual({
      resourceId: resource("published").resourceId,
      resourceType: "skill",
      active: true,
    });
    expect(repository.setFavorite).toHaveBeenCalledWith(
      owner,
      "skill",
      resource("published").resourceId,
      true,
    );
  });

  it("取消收藏（active=false）往返同一响应形状", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
    });
    const service = new PortalService(repository);

    const result = await service.favorite(
      owner,
      "plugin",
      resource("published").resourceId,
      false,
    );

    expect(result).toEqual({
      resourceId: resource("published").resourceId,
      resourceType: "plugin",
      active: false,
    });
    expect(repository.setFavorite).toHaveBeenCalledWith(
      owner,
      "plugin",
      resource("published").resourceId,
      false,
    );
  });

  it("资源不存在抛 NOT_FOUND，不触达收藏写分支", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => null),
    });
    const service = new PortalService(repository);

    await expect(
      service.favorite(owner, "skill", "missing-resource", true),
    ).rejects.toThrow("PORTAL_RESOURCE_NOT_FOUND");
    expect(repository.setFavorite).not.toHaveBeenCalled();
  });

  it("非 published 草稿不可被收藏，抛 NOT_FOUND", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("draft")),
    });
    const service = new PortalService(repository);

    await expect(
      service.favorite(owner, "skill", resource("draft").resourceId, true),
    ).rejects.toThrow("PORTAL_RESOURCE_NOT_FOUND");
    expect(repository.setFavorite).not.toHaveBeenCalled();
  });

  it("收藏列表把登录 actor 与分页透传给仓储", async () => {
    const repository = createRepository({
      listFavorites: vi.fn(async () => ({
        items: [],
        total: 1,
        page: 2,
        pageSize: 12,
      })),
    });
    const service = new PortalService(repository);

    const result = await service.stars(owner, 2, 12);

    expect(repository.listFavorites).toHaveBeenCalledWith(owner, 2, 12);
    expect(result).toEqual({ items: [], total: 1, page: 2, pageSize: 12 });
  });

  it("空收藏列表原样回传空 items 与 total 0 信封", async () => {
    const repository = createRepository({
      listFavorites: vi.fn(async () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })),
    });
    const service = new PortalService(repository);

    const result = await service.stars(owner, 1, 20);

    expect(repository.listFavorites).toHaveBeenCalledWith(owner, 1, 20);
    expect(result).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
  });
});

describe("Portal app 生命周期委托", () => {
  it("创建 app 时通过 ApplicationService 保存完整草稿，不写 Portal 仓储", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("draft")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    const result = await service.createDraft(owner, {
      resourceType: "app",
      slug: "document-helper",
      name: "文档助手",
      summary: "帮助员工整理文档",
      applicationDraft,
    });

    expect(applications.createApplication).toHaveBeenCalledWith(owner, {
      name: "文档助手",
      summary: "帮助员工整理文档",
    });
    expect(applications.saveDraft).toHaveBeenCalledWith(
      owner,
      applicationResource("draft").resourceId,
      applicationDraft,
    );
    expect(repository.createDraft).not.toHaveBeenCalledWith(
      owner,
      expect.objectContaining({ resourceType: "app" }),
    );
    expect(result.resourceType).toBe("app");
  });

  it("创建 app 时兼容完整旧 metadata 草稿", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("draft")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    await service.createDraft(owner, {
      resourceType: "app",
      slug: "document-helper",
      name: "文档助手",
      summary: "帮助员工整理文档",
      metadata: applicationDraft,
    });

    expect(applications.saveDraft).toHaveBeenCalledWith(
      owner,
      applicationResource("draft").resourceId,
      applicationDraft,
    );
  });

  it("app 更新缺少完整草稿时拒绝任意 metadata", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("draft")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    await expect(
      service.updateDraft(
        owner,
        "app",
        applicationResource("draft").resourceId,
        {
          slug: "document-helper",
          name: "文档助手",
          summary: "帮助员工整理文档",
          metadata: { legacy: true },
        },
      ),
    ).rejects.toThrow("PORTAL_APP_DRAFT_REQUIRED");
    expect(applications.saveDraft).not.toHaveBeenCalled();
  });

  it("app 保存版本只合并回标准草稿，不提前创建版本", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("draft")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    await service.saveVersion(
      owner,
      "app",
      applicationResource("draft").resourceId,
      {
        version: "1.1.0",
        changelog: "修复发布流程",
      },
    );

    expect(applications.saveDraft).toHaveBeenCalledWith(
      owner,
      applicationResource("draft").resourceId,
      expect.objectContaining({ version: "1.1.0", changelog: "修复发布流程" }),
    );
    expect(repository.saveVersion).not.toHaveBeenCalled();
  });

  it("app 提交委托标准 submitDraft，版本与审核队列由其原子创建", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("in_review")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    const result = await service.submit(
      owner,
      "app",
      applicationResource("draft").resourceId,
    );

    expect(applications.submitDraft).toHaveBeenCalledWith(
      owner,
      applicationResource("draft").resourceId,
    );
    expect(repository.transition).not.toHaveBeenCalledWith(
      owner,
      "app",
      expect.any(String),
      expect.any(Array),
      expect.any(String),
    );
    expect(result.status).toBe("in_review");
  });

  it("app 审核自动认领可用队列，并调用标准 review", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("published")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    await service.approve(
      reviewer,
      "app",
      applicationResource("draft").resourceId,
    );

    expect(applications.claimReview).toHaveBeenCalledWith(
      reviewer,
      "00000000-0000-0000-0000-000000000201",
    );
    expect(applications.review).toHaveBeenCalledWith(
      reviewer,
      "00000000-0000-0000-0000-000000000201",
      "approve",
      "由 AI Hub Portal 审核通过",
    );
  });

  it("app 审核队列已被他人认领时拒绝，不覆盖认领", async () => {
    const repository = createRepository();
    const applications = createApplicationService({
      getReviewQueue: vi.fn(async () => ({
        status: "claimed",
        claimedByEmployeeId: "E-OTHER",
      })),
    });
    const service = createPortalService(repository, applications);

    await expect(
      service.requestChanges(
        reviewer,
        "app",
        applicationResource("draft").resourceId,
      ),
    ).rejects.toThrow("PORTAL_REVIEW_CLAIMED_BY_OTHER");
    expect(applications.claimReview).not.toHaveBeenCalled();
    expect(applications.review).not.toHaveBeenCalled();
  });

  it("app 存在多个有效审核队列时拒绝猜测审核版本", async () => {
    const repository = createRepository();
    const applications = createApplicationService({
      listVersions: vi.fn(async () => [
        {
          applicationVersionId: "00000000-0000-0000-0000-000000000201",
          createdAt: new Date("2026-08-25T00:00:00.000Z"),
        },
        {
          applicationVersionId: "00000000-0000-0000-0000-000000000202",
          createdAt: new Date("2026-08-26T00:00:00.000Z"),
        },
      ]),
    });
    const service = createPortalService(repository, applications);

    await expect(
      service.approve(reviewer, "app", applicationResource("draft").resourceId),
    ).rejects.toThrow("PORTAL_REVIEW_QUEUE_CONFLICT");
    expect(applications.claimReview).not.toHaveBeenCalled();
    expect(applications.review).not.toHaveBeenCalled();
  });

  it("已发布 app 的 Portal publish 以幂等成功返回", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("published")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    const result = await service.publish(
      owner,
      "app",
      applicationResource("published").resourceId,
    );

    expect(applications.publish).not.toHaveBeenCalled();
    expect(result.status).toBe("published");
  });

  it("app 下架使用标准 withdraw 和 Portal 默认原因", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => applicationResource("withdrawn")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    await service.withdraw(
      owner,
      "app",
      applicationResource("published").resourceId,
    );

    expect(applications.withdraw).toHaveBeenCalledWith(
      owner,
      applicationResource("published").resourceId,
      "由 AI Hub Portal 发起下架",
    );
  });

  it("应用管理员可通过 Portal 调用标准 app 发布与下架", async () => {
    const repository = createRepository({
      findResourceById: vi
        .fn()
        .mockResolvedValueOnce(applicationResource("approved"))
        .mockResolvedValueOnce(applicationResource("approved"))
        .mockResolvedValueOnce(applicationResource("published")),
    });
    const applications = createApplicationService();
    const service = createPortalService(repository, applications);

    await service.publish(
      applicationAdmin,
      "app",
      applicationResource("approved").resourceId,
    );
    await service.withdraw(
      applicationAdmin,
      "app",
      applicationResource("published").resourceId,
    );

    expect(applications.publish).toHaveBeenCalledWith(
      applicationAdmin,
      expect.any(String),
    );
    expect(applications.withdraw).toHaveBeenCalledWith(
      applicationAdmin,
      applicationResource("published").resourceId,
      "由 AI Hub Portal 发起下架",
    );
  });
});

describe("Portal 评论回复约束", () => {
  it("允许回复同一资源的根评论", () => {
    expect(() =>
      assertPortalReplyParent(
        { resourceType: "skill", resourceId: "S-1", parentCommentId: null },
        "skill",
        "S-1",
      ),
    ).not.toThrow();
  });

  it("禁止回复二级评论", () => {
    expect(() =>
      assertPortalReplyParent(
        { resourceType: "skill", resourceId: "S-1", parentCommentId: "C-ROOT" },
        "skill",
        "S-1",
      ),
    ).toThrow("PORTAL_REPLY_DEPTH_EXCEEDED");
  });

  it("禁止跨资源回复", () => {
    expect(() =>
      assertPortalReplyParent(
        { resourceType: "plugin", resourceId: "P-1", parentCommentId: null },
        "skill",
        "S-1",
      ),
    ).toThrow("PORTAL_PARENT_COMMENT_NOT_FOUND");
  });
});

describe("Portal 元数据输出保护", () => {
  it("递归移除存储键与凭据", () => {
    expect(
      redactPortalMetadata({
        repositoryUrl: "https://git.example/repo",
        storageKey: "private/object.zip",
        auth: { accessToken: "sensitive", mode: "oauth" },
      }),
    ).toEqual({
      repositoryUrl: "https://git.example/repo",
      auth: { mode: "oauth" },
    });
  });
});

describe("Portal 分类目录只读", () => {
  const categories = [
    { categoryId: "cat-productivity", name: "效率工具", isHot: true },
    { categoryId: "cat-creation", name: "内容创作", isHot: false },
  ];

  function createCategoryCatalog(
    overrides: Partial<{ listCategories: ReturnType<typeof vi.fn> }> = {},
  ) {
    return { listCategories: vi.fn(async () => categories), ...overrides };
  }

  it("复用 catalog 仓储投影，count 恒等于 items.length", async () => {
    const catalog = createCategoryCatalog();
    const service = new PortalService(
      createRepository(),
      undefined,
      catalog as never,
    );

    const result = await service.categories(owner);

    expect(catalog.listCategories).toHaveBeenCalledWith();
    expect(result).toEqual({ count: 2, items: categories });
  });

  it("空目录返回 { count: 0, items: [] }", async () => {
    const catalog = createCategoryCatalog({
      listCategories: vi.fn(async () => []),
    });
    const service = new PortalService(
      createRepository(),
      undefined,
      catalog as never,
    );

    await expect(service.categories(null)).resolves.toEqual({
      count: 0,
      items: [],
    });
  });

  it("未装配分类目录端口时抛出明确不可用错误码", async () => {
    const service = new PortalService(createRepository());

    await expect(service.categories(null)).rejects.toThrow(
      "PORTAL_CATEGORY_CATALOG_UNAVAILABLE",
    );
  });

  it("仓储读取失败时错误码原样透传，由控制器包装为错误信封", async () => {
    const catalog = createCategoryCatalog({
      listCategories: vi.fn(async () => {
        throw new Error("CATALOG_CATEGORIES_READ_FAILED");
      }),
    });
    const service = new PortalService(
      createRepository(),
      undefined,
      catalog as never,
    );

    await expect(service.categories(owner)).rejects.toThrow(
      "CATALOG_CATEGORIES_READ_FAILED",
    );
  });
});

describe("Portal 公开详情与 more/推荐读取链路", () => {
  const published = resource("published");

  it("匿名读取已发布详情，类型/owner/slug 原样透传到仓储", async () => {
    const repository = createRepository({
      findResource: vi.fn(async () => published),
    });
    const service = new PortalService(repository);

    const result = await service.detail(
      null,
      "skill",
      owner.employeeId,
      "document-helper",
    );

    expect(result).toEqual(published);
    expect(repository.findResource).toHaveBeenCalledWith(
      null,
      "skill",
      owner.employeeId,
      "document-helper",
    );
  });

  it("详情仓储返回 null（不存在或未发布不可见）时抛 NOT_FOUND", async () => {
    const repository = createRepository({
      findResource: vi.fn(async () => null),
    });
    const service = new PortalService(repository);

    await expect(
      service.detail(null, "app", "E-1", "missing-resource"),
    ).rejects.toThrow("PORTAL_RESOURCE_NOT_FOUND");
  });

  it("匿名请求非 published 列表被拒绝，不落到仓储", () => {
    const repository = createRepository();
    const service = new PortalService(repository);

    expect(() =>
      service.list(null, "skill", {
        status: "draft",
        sortBy: "score",
        page: 1,
        pageSize: 20,
      }),
    ).toThrow("PORTAL_RESOURCE_LIST_FORBIDDEN");
    expect(repository.listResources).not.toHaveBeenCalled();
  });

  it("more（按 owner 筛选）把 ownerEmployeeId 透传到仓储列表", async () => {
    const repository = createRepository({
      listResources: vi.fn(async () => ({
        items: [published],
        total: 1,
        page: 1,
        pageSize: 20,
      })),
    });
    const service = new PortalService(repository);

    const result = await service.list(null, "app", {
      ownerEmployeeId: "E-OWNER",
      sortBy: "score",
      page: 1,
      pageSize: 20,
    });

    expect(repository.listResources).toHaveBeenCalledWith(
      null,
      "app",
      expect.objectContaining({ ownerEmployeeId: "E-OWNER" }),
    );
    expect(result.total).toBe(1);
  });

  it("收藏布尔与时间字段在服务层保持原样，公开读链路不触发写库", async () => {
    const repository = createRepository({
      findResource: vi.fn(async () => published),
    });
    const service = new PortalService(repository);

    const result = await service.detail(
      null,
      "skill",
      owner.employeeId,
      "document-helper",
    );

    expect(result.isFavorited).toBe(false);
    expect(result.createdAt).toBeInstanceOf(Date);
    expect(result.updatedAt).toBeInstanceOf(Date);
    expect(repository.createDraft).not.toHaveBeenCalled();
  });

  it("插件列表匿名透传 plugin 类型到仓储，空列表原样返回", async () => {
    const repository = createRepository({
      listResources: vi.fn(async () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })),
    });
    const service = new PortalService(repository);

    const result = await service.list(null, "plugin", {
      sortBy: "score",
      page: 1,
      pageSize: 20,
    });

    expect(repository.listResources).toHaveBeenCalledWith(
      null,
      "plugin",
      expect.objectContaining({ sortBy: "score" }),
    );
    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });

  it("插件详情匿名透传 owner/slug，投影类型标注为 plugin", async () => {
    const pluginResource: PortalResourceItem = {
      ...published,
      resourceType: "plugin",
    };
    const repository = createRepository({
      findResource: vi.fn(async () => pluginResource),
    });
    const service = new PortalService(repository);

    const result = await service.detail(
      null,
      "plugin",
      owner.employeeId,
      "doc-plugin",
    );

    expect(repository.findResource).toHaveBeenCalledWith(
      null,
      "plugin",
      owner.employeeId,
      "doc-plugin",
    );
    expect(result.resourceType).toBe("plugin");
  });

  it("MCP 列表匿名透传 mcp 类型到仓储，空列表原样返回", async () => {
    const repository = createRepository({
      listResources: vi.fn(async () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })),
    });
    const service = new PortalService(repository);

    const result = await service.list(null, "mcp", {
      sortBy: "updated_at",
      page: 1,
      pageSize: 20,
    });

    expect(repository.listResources).toHaveBeenCalledWith(
      null,
      "mcp",
      expect.objectContaining({ sortBy: "updated_at" }),
    );
    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });

  it("MCP 详情不带 owner，匿名透传 slug 且投影类型标注为 mcp", async () => {
    const mcpResource: PortalResourceItem = {
      ...published,
      resourceType: "mcp",
    };
    const repository = createRepository({
      findResource: vi.fn(async () => mcpResource),
    });
    const service = new PortalService(repository);

    const result = await service.detail(null, "mcp", null, "mcp-slug");

    expect(repository.findResource).toHaveBeenCalledWith(
      null,
      "mcp",
      null,
      "mcp-slug",
    );
    expect(result.resourceType).toBe("mcp");
  });

  it("读取评论前先校验资源可见；不可见抛 NOT_FOUND", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => null),
    });
    const service = new PortalService(repository);

    await expect(service.listComments(null, "skill", "S-1")).rejects.toThrow(
      "PORTAL_RESOURCE_NOT_FOUND",
    );
  });

  it("已发布资源返回其评论列表", async () => {
    const comments = [comment()];
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
      listComments: vi.fn(async () => comments),
    });
    const service = new PortalService(repository);

    const result = await service.listComments(null, "skill", "S-1");

    expect(result).toEqual(comments);
  });

  it("根评论与楼中楼条目两层投影原样保留", async () => {
    const comments = [comment(), reply()];
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
      listComments: vi.fn(async () => comments),
    });
    const service = new PortalService(repository);

    const result = await service.listComments(null, "skill", "S-1");

    expect(result[0]?.kind).toBe("comment");
    expect(result[1]?.kind).toBe("reply");
    expect(result[1]?.parentComment?.commentId).toBe("C-1");
  });

  it("无评论时返回空列表", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
      listComments: vi.fn(async () => []),
    });
    const service = new PortalService(repository);

    const result = await service.listComments(null, "skill", "S-1");

    expect(result).toEqual([]);
  });

  it("sort=new 透传到仓储，匿名 null actor 不影响读链路", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
      listComments: vi.fn(async () => []),
    });
    const service = new PortalService(repository);

    await service.listComments(null, "skill", "S-1", "new");

    expect(repository.listComments).toHaveBeenCalledWith("skill", "S-1", "new");
  });
});

describe("PortalService 资源版本历史时间线", () => {
  it("读取版本前先校验资源可见；不可见抛 NOT_FOUND", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => null),
    });
    const service = new PortalService(repository);

    await expect(service.listVersions(null, "skill", "S-1")).rejects.toThrow(
      "PORTAL_RESOURCE_NOT_FOUND",
    );
  });

  it("已发布资源返回当前与历史版本条目，投影原样保留", async () => {
    const versions = [
      versionItem(),
      versionItem({
        versionId: "V-100",
        version: "1.0.0",
        changelog: "首次发布",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        isCurrent: false,
      }),
    ];
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
      listVersions: vi.fn(async () => versions),
    });
    const service = new PortalService(repository);

    const result = await service.listVersions(null, "skill", "S-1");

    expect(result).toEqual(versions);
    expect(repository.listVersions).toHaveBeenCalledWith("skill", "S-1");
  });

  it("无版本历史时返回空列表", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
      listVersions: vi.fn(async () => []),
    });
    const service = new PortalService(repository);

    const result = await service.listVersions(null, "skill", "S-1");

    expect(result).toEqual([]);
  });

  it("匿名 null actor 不影响版本读链路", async () => {
    const repository = createRepository({
      findResourceById: vi.fn(async () => resource("published")),
    });
    const service = new PortalService(repository);

    await service.listVersions(null, "plugin", "P-1");

    expect(repository.listVersions).toHaveBeenCalledWith("plugin", "P-1");
  });
});

describe("Portal 技能文件树清单与单文件预览", () => {
  const skillFile = (
    over: Partial<PortalSkillFileItem & { storageKey: string }> = {},
  ): PortalSkillFileItem & { storageKey: string } => ({
    fileId: "F-1",
    path: "SKILL.md",
    sizeBytes: 12,
    sha256: null,
    mimeType: "text/markdown",
    scanStatus: "passed",
    version: "1.0.0",
    storageKey: "skills/E-OWNER/document-helper/SKILL.md",
    ...over,
  });

  it("匿名清单按 owner/slug/version 透传仓储，空树返回空集合", async () => {
    const repository = createRepository({
      listSkillFiles: vi.fn(async () => []),
    });
    const service = new PortalService(repository);

    const result = await service.skillFiles(
      null,
      "E-OWNER",
      "doc-helper",
      null,
    );

    expect(repository.listSkillFiles).toHaveBeenCalledWith(
      null,
      "E-OWNER",
      "doc-helper",
      null,
    );
    expect(result).toEqual({ items: [], total: 0 });
  });

  it("清单条目原样投影 path/size/sha256/mime/version", async () => {
    const item = skillFile({ sha256: "abc", sizeBytes: 2048 });
    const repository = createRepository({
      listSkillFiles: vi.fn(async () => [item]),
    });
    const service = new PortalService(repository);

    const result = await service.skillFiles(
      null,
      "E-OWNER",
      "doc-helper",
      "2.0",
    );

    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      path: "SKILL.md",
      sizeBytes: 2048,
      sha256: "abc",
      version: "1.0.0",
    });
  });

  it("已通过扫描的 Markdown 文本读取并解码为预览内容", async () => {
    const storage = { get: vi.fn(async () => Buffer.from("# 文档助手")) };
    const repository = createRepository({
      findSkillFile: vi.fn(async () => skillFile()),
    });
    const service = new PortalService(
      repository,
      undefined,
      undefined,
      storage as never,
    );

    const result = await service.skillFilePreview(
      null,
      "E-OWNER",
      "doc-helper",
      "SKILL.md",
      null,
    );

    expect(result.binary).toBe(false);
    expect(result.truncated).toBe(false);
    expect(result.language).toBe("markdown");
    expect(result.content).toBe("# 文档助手");
    expect(storage.get).toHaveBeenCalledWith(
      "skills/E-OWNER/document-helper/SKILL.md",
    );
  });

  it("二进制文件不读存储、content 为 null", async () => {
    const storage = { get: vi.fn(async () => new Uint8Array([1, 2, 3])) };
    const repository = createRepository({
      findSkillFile: vi.fn(async () =>
        skillFile({ mimeType: "image/png", path: "logo.png" }),
      ),
    });
    const service = new PortalService(
      repository,
      undefined,
      undefined,
      storage as never,
    );

    const result = await service.skillFilePreview(
      null,
      "E-OWNER",
      "doc-helper",
      "logo.png",
      null,
    );

    expect(result.binary).toBe(true);
    expect(result.content).toBeNull();
    expect(storage.get).not.toHaveBeenCalled();
  });

  it("超上限文本截断并标记 truncated，不抛错", async () => {
    const big = new Uint8Array(256 * 1024 + 8);
    big.fill(97);
    const storage = { get: vi.fn(async () => big) };
    const repository = createRepository({
      findSkillFile: vi.fn(async () =>
        skillFile({ sizeBytes: big.byteLength }),
      ),
    });
    const service = new PortalService(
      repository,
      undefined,
      undefined,
      storage as never,
    );

    const result = await service.skillFilePreview(
      null,
      "E-OWNER",
      "doc-helper",
      "SKILL.md",
      null,
    );

    expect(result.truncated).toBe(true);
    expect(result.content?.length).toBe(256 * 1024);
  });

  it("路径穿越/分隔符/空路径拒绝并抛非法路径错误", async () => {
    const repository = createRepository();
    const service = new PortalService(repository);

    for (const path of ["../SKILL.md", "/etc/passwd", "a\\b.md", "..", ""]) {
      await expect(
        service.skillFilePreview(null, "E-OWNER", "doc-helper", path, null),
      ).rejects.toThrow("PORTAL_FILE_PATH_INVALID");
    }
    expect(repository.findSkillFile).not.toHaveBeenCalled();
  });

  it("文件不存在或不可见抛 NOT_FOUND", async () => {
    const repository = createRepository({
      findSkillFile: vi.fn(async () => null),
    });
    const service = new PortalService(repository);

    await expect(
      service.skillFilePreview(
        null,
        "E-OWNER",
        "doc-helper",
        "MISSING.md",
        null,
      ),
    ).rejects.toThrow("PORTAL_RESOURCE_NOT_FOUND");
  });

  it("存储未装配时文本预览抛内容不可用，不外流", async () => {
    const repository = createRepository({
      findSkillFile: vi.fn(async () => skillFile()),
    });
    const service = new PortalService(repository);

    await expect(
      service.skillFilePreview(null, "E-OWNER", "doc-helper", "SKILL.md", null),
    ).rejects.toThrow("PORTAL_FILE_CONTENT_UNAVAILABLE");
  });

  it("扫描未通过的文件不读存储，content 为 null", async () => {
    const storage = { get: vi.fn(async () => Buffer.from("x")) };
    const repository = createRepository({
      findSkillFile: vi.fn(async () => skillFile({ scanStatus: "pending" })),
    });
    const service = new PortalService(
      repository,
      undefined,
      undefined,
      storage as never,
    );

    const result = await service.skillFilePreview(
      null,
      "E-OWNER",
      "doc-helper",
      "SKILL.md",
      null,
    );

    expect(result.content).toBeNull();
    expect(storage.get).not.toHaveBeenCalled();
  });
});

describe("PortalService 专家包列表/详情/批量只读", () => {
  const packageSummary = {
    packageId: "P-1",
    packageSlug: "tech-test-automation",
    name: "测试自动化专家包",
    summary: "覆盖测试自动化的技能集合",
    ownerEmployeeId: "E-OWNER",
    ownerName: "负责人",
    skillCount: 1,
  };

  const packageDetail = {
    ...packageSummary,
    skills: [
      {
        skillId: resource("published").resourceId,
        skillSlug: "doc-helper",
        name: "文档助手",
        summary: "帮助员工整理文档",
        ownerEmployeeId: "E-OWNER",
        ownerName: "负责人",
      },
    ],
  };

  it("列表查询输入原样透传给仓储分页读模型", async () => {
    const repository = createRepository({
      listSkillPackages: vi.fn(async () => ({
        items: [packageSummary],
        total: 1,
        page: 1,
        pageSize: 20,
      })),
    });
    const service = new PortalService(repository);

    const result = await service.skillPackages({
      query: "测试",
      sortBy: "name",
      page: 2,
      pageSize: 10,
    });

    expect(repository.listSkillPackages).toHaveBeenCalledWith({
      query: "测试",
      sortBy: "name",
      page: 2,
      pageSize: 10,
    });
    expect(result.total).toBe(1);
    expect(result.items[0]?.packageSlug).toBe("tech-test-automation");
  });

  it("详情委托仓储；包不存在或未发布抛 NOT_FOUND", async () => {
    const found = createRepository({
      getSkillPackage: vi.fn(async () => packageDetail),
    });
    const foundService = new PortalService(found);
    await expect(
      foundService.skillPackage("tech-test-automation"),
    ).resolves.toMatchObject({
      packageSlug: "tech-test-automation",
      skillCount: 1,
    });

    const missing = createRepository({
      getSkillPackage: vi.fn(async () => null),
    });
    const missingService = new PortalService(missing);
    await expect(
      missingService.skillPackage("missing-package"),
    ).rejects.toThrow("PORTAL_SKILL_PACKAGE_NOT_FOUND");
  });

  it("批量只读：命中项进 items，未命中/不可见进 missing，匿名 null actor 不降级", async () => {
    const visible = resource("published");
    const repository = createRepository({
      findResourceById: vi.fn(async (_actor, _type, id) =>
        id === "S-1" ? visible : null,
      ),
    });
    const service = new PortalService(repository);

    const result = await service.batchSkills(null, {
      ids: ["S-1", "missing", "S-1", "  "],
    });

    expect(result.count).toBe(1);
    expect(result.items).toEqual([visible]);
    expect(result.missing).toEqual(["missing"]);
    expect(repository.findResourceById).toHaveBeenCalledWith(
      null,
      "skill",
      "S-1",
    );
    expect(repository.findResourceById).toHaveBeenCalledWith(
      null,
      "skill",
      "missing",
    );
  });

  it("批量空请求返回空信封，不触发仓储查询", async () => {
    const repository = createRepository();
    const service = new PortalService(repository);

    const result = await service.batchSkills(null, { ids: [] });

    expect(result).toEqual({ count: 0, items: [], missing: [] });
    expect(repository.findResourceById).not.toHaveBeenCalled();
  });
});

describe("T-P3-028 精选专区批量成员链接字段", () => {
  it("批量成员保留详情链接所需 ownerEmployeeId/slug/resourceId，未命中进 missing", async () => {
    const visible = resource("published");
    const repository = createRepository({
      findResourceById: vi.fn(async (_actor, _type, id) =>
        id === "S-1" ? visible : null,
      ),
    });
    const service = new PortalService(repository);

    const result = await service.batchSkills(null, { ids: ["S-1", "missing"] });

    expect(result.items[0]).toMatchObject({
      resourceId: visible.resourceId,
      ownerEmployeeId: visible.ownerEmployeeId,
      slug: visible.slug,
    });
    expect(result.missing).toEqual(["missing"]);
  });
});

describe("T-P3-029 静态文档占位与文档签名数据面边界", () => {
  it("已登记 about/updates 内容页透传仓储结果；缺失/未发布抛 CONTENT_PAGE_NOT_FOUND", async () => {
    const aboutPage = {
      pageKey: "about",
      title: "关于",
      bodyMarkdown: "",
      summary: "介绍",
      publishedAt: null,
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    const repository = createRepository({
      getContentPage: vi.fn(async (pageKey) =>
        pageKey === "about" ? aboutPage : null,
      ),
    });
    const service = new PortalService(repository);

    await expect(service.doc("about")).resolves.toEqual(aboutPage);
    await expect(service.doc("updates")).rejects.toThrow(
      "PORTAL_CONTENT_PAGE_NOT_FOUND",
    );
    expect(repository.getContentPage).toHaveBeenCalledWith("about");
    expect(repository.getContentPage).toHaveBeenCalledWith("updates");
  });

  it("服务层不提供文档签名读取方法，不投影签名/密钥/哈希字段", () => {
    const repository = createRepository();
    const service = new PortalService(repository);
    const methodNames = service as unknown as Record<string, unknown>;
    for (const methodName of [
      "skillSignature",
      "getSignature",
      "verifySignature",
    ]) {
      expect(methodNames).not.toHaveProperty(methodName);
    }
  });
});

describe("T-P5-037 工作台概览 actor 隔离委托", () => {
  it("dashboard 把登录 actor 透传仓储 dashboardSummary，原样返回计数与最近发布", async () => {
    const summary = {
      counts: { apps: 1, skills: 2, plugins: 0, mcps: 0, favorites: 3 },
      recentResources: [],
    };
    const repository = {
      dashboardSummary: vi.fn(async () => summary),
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    const result = await service.dashboard(owner);

    expect(repository.dashboardSummary).toHaveBeenCalledWith(owner);
    expect(result).toEqual(summary);
  });
});

describe("T-P6-041 部门列表 actor 委托与空态", () => {
  it("departments 把 actor 透传仓储 listDepartments，空列表原样回传", async () => {
    const repository = {
      listDepartments: vi.fn(async () => []),
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    const result = await service.departments(owner);

    expect(repository.listDepartments).toHaveBeenCalledWith(owner);
    expect(result).toEqual([]);
  });
});

describe("T-P6-042 部门详情资料/应用列表委托与 404", () => {
  it("department 并发取资料与可见应用，actor 透传并原样回传 metadata", async () => {
    const profile = {
      departmentId: "D-1",
      name: "平台研发部",
      description: "",
      metadata: { leader: "负责人", members: [] },
    };
    const applications = [resource("published")];
    const repository = {
      getDepartment: vi.fn(async () => profile),
      listDepartmentApplications: vi.fn(async () => applications),
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    const result = await service.department(owner, "D-1");

    expect(repository.getDepartment).toHaveBeenCalledWith("D-1");
    expect(repository.listDepartmentApplications).toHaveBeenCalledWith(
      owner,
      "D-1",
    );
    expect(result).toEqual({ ...profile, applications });
  });

  it("资料不存在抛 PORTAL_DEPARTMENT_NOT_FOUND，不泄露未发布部门", async () => {
    const repository = {
      getDepartment: vi.fn(async () => null),
      listDepartmentApplications: vi.fn(async () => []),
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    await expect(service.department(owner, "missing")).rejects.toThrow(
      "PORTAL_DEPARTMENT_NOT_FOUND",
    );
  });
});

describe("T-P6-043 周榜列表 actor 委托与空态", () => {
  it("hunt 把 actor 透传仓储 listHunt，空列表原样回传", async () => {
    const repository = {
      listHunt: vi.fn(async () => []),
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    const result = await service.hunt(owner);

    expect(repository.listHunt).toHaveBeenCalledWith(owner);
    expect(result).toEqual([]);
  });
});
