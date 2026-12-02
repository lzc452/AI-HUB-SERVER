import { describe, expect, it, vi } from "vitest";
import {
  parseNativeResourceType,
  parseResourceType,
  toDashboardCommentQuery,
  toPortalCommentSort,
  toPortalListInput,
  toPortalSkillPackageInput,
  toPortalVersionLabel,
} from "./portal.dto.js";
import { KyselyPortalRepository } from "./portal.repository.js";
import { PortalService } from "./portal.service.js";

describe("T-P3-018 列表查询参数归一", () => {
  it("q 优先于旧 query 别名，关键词透传为 query", () => {
    const input = toPortalListInput({ q: "助手", query: "旧词" });
    expect(input.query).toBe("助手");
  });

  it("仅携带旧 query 时回落到别名", () => {
    const input = toPortalListInput({ query: "插件" });
    expect(input.query).toBe("插件");
  });

  it("category 去除空白；纯空白省略键", () => {
    const withCategory = toPortalListInput({ category: " productivity " });
    expect(withCategory.category).toBe("productivity");

    const blank = toPortalListInput({ category: "   " });
    expect(blank.category).toBeUndefined();
  });

  it("sortBy 缺省 score；非法分页回落默认，pageSize 上限 100", () => {
    const base = toPortalListInput({});
    expect(base.sortBy).toBe("score");
    expect(base.page).toBe(1);
    expect(base.pageSize).toBe(20);

    const paged = toPortalListInput({
      page: "2",
      pageSize: "24",
      sortBy: "updated_at",
    });
    expect(paged.page).toBe(2);
    expect(paged.pageSize).toBe(24);
    expect(paged.sortBy).toBe("updated_at");

    const clamped = toPortalListInput({ page: "abc", pageSize: "99999" });
    expect(clamped.page).toBe(1);
    expect(clamped.pageSize).toBe(100);
  });
});

describe("T-P3-018 服务层列表透传", () => {
  it("把关键词、分类与分页参数透传到仓储列表", async () => {
    const listResources = vi.fn(async () => ({
      items: [],
      total: 0,
      page: 2,
      pageSize: 24,
    }));
    const repository = {
      listResources,
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    await service.list(null, "skill", {
      query: "助手",
      category: "productivity",
      sortBy: "updated_at",
      page: 2,
      pageSize: 24,
    });

    expect(listResources).toHaveBeenCalledWith(
      null,
      "skill",
      expect.objectContaining({
        query: "助手",
        category: "productivity",
        page: 2,
        pageSize: 24,
      }),
    );
  });

  it("匿名非 published 列表仍被拒绝，不落仓储", () => {
    const listResources = vi.fn(async () => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    }));
    const repository = {
      listResources,
    } as unknown as KyselyPortalRepository;
    const service = new PortalService(repository);

    expect(() =>
      service.list(null, "skill", {
        status: "draft",
        sortBy: "score",
        page: 1,
        pageSize: 20,
      }),
    ).toThrow("PORTAL_RESOURCE_LIST_FORBIDDEN");
    expect(listResources).not.toHaveBeenCalled();
  });
});

describe("T-P8-052 专家包列表查询归一", () => {
  it("q 优先于旧 query 别名；缺省 latest/page 1/pageSize 20", () => {
    const base = toPortalSkillPackageInput({});
    expect(base.query).toBeUndefined();
    expect(base.sortBy).toBe("latest");
    expect(base.page).toBe(1);
    expect(base.pageSize).toBe(20);

    const priority = toPortalSkillPackageInput({ q: "助手", query: "旧词" });
    expect(priority.query).toBe("助手");
  });

  it("非法分页回落默认；pageSize 超过 100 被钳到上限", () => {
    const clamped = toPortalSkillPackageInput({
      page: "abc",
      pageSize: "99999",
      sortBy: "name",
    });
    expect(clamped.page).toBe(1);
    expect(clamped.pageSize).toBe(100);
    expect(clamped.sortBy).toBe("name");
  });
});

describe("T-P8-052 工作台评论查询归一", () => {
  it("缺省 view=replies、sort=latest、page 1/pageSize 20", () => {
    const base = toDashboardCommentQuery({});
    expect(base.view).toBe("replies");
    expect(base.sort).toBe("latest");
    expect(base.page).toBe(1);
    expect(base.pageSize).toBe(20);
    expect(base.resourceType).toBeUndefined();
  });

  it("resourceType 与合法 view/sort 透传；非法分页回落并钳制 pageSize", () => {
    const query = toDashboardCommentQuery({
      view: "mine",
      resourceType: "skill",
      sort: "oldest",
      page: "3",
      pageSize: "0",
    });
    expect(query.view).toBe("mine");
    expect(query.resourceType).toBe("skill");
    expect(query.sort).toBe("oldest");
    expect(query.page).toBe(3);
    expect(query.pageSize).toBe(20);
  });
});

describe("T-P8-052 评论排序与版本标签归一", () => {
  it("toPortalCommentSort 仅 new 合法，其余与缺失回落 null", () => {
    expect(toPortalCommentSort({ sort: "new" })).toBe("new");
    expect(toPortalCommentSort({})).toBeNull();
    expect(toPortalCommentSort({ sort: "hot" })).toBeNull();
  });

  it("toPortalVersionLabel 空白/缺失回落 null；去空白后透传版本号", () => {
    expect(toPortalVersionLabel({})).toBeNull();
    expect(toPortalVersionLabel({ version: "" })).toBeNull();
    expect(toPortalVersionLabel({ version: "   " })).toBeNull();
    expect(toPortalVersionLabel({ version: "  v1.2.0 " })).toBe("v1.2.0");
  });
});

describe("T-P8-052 资源类型解析边界", () => {
  it("parseResourceType 四种合法类型原样透传", () => {
    for (const type of ["app", "skill", "plugin", "mcp"]) {
      expect(parseResourceType(type)).toBe(type);
    }
  });

  it("parseResourceType 非法类型抛 PORTAL_RESOURCE_TYPE_INVALID", () => {
    expect(() => parseResourceType("bot")).toThrow(
      "PORTAL_RESOURCE_TYPE_INVALID",
    );
  });

  it("parseNativeResourceType 拒绝 app；其余原生类型透传", () => {
    expect(() => parseNativeResourceType("app")).toThrow(
      "PORTAL_NATIVE_RESOURCE_TYPE_REQUIRED",
    );
    expect(parseNativeResourceType("skill")).toBe("skill");
    expect(parseNativeResourceType("plugin")).toBe("plugin");
    expect(parseNativeResourceType("mcp")).toBe("mcp");
    expect(() => parseNativeResourceType("bot")).toThrow(
      "PORTAL_RESOURCE_TYPE_INVALID",
    );
  });
});
