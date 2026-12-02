import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P6-042 企业主页资料/发布者档案/成员技能轮廓静态校验。
 *
 * 核对本机部门详情匿名可读、资料 active 过滤与 404、应用列表 published + 受众可见性 + 排序限额；
 * 企业主页/publisher-profiles/成员技能本机无模型，断言无路由/契约/表/迁移落地。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const CONTRACTS = read("packages/contracts/src/index.ts");
const SCHEMA = read("packages/database/src/schema.ts");
const DOC = read("docs/execution/T-P6-042-enterprise-detail-outline.md");

const migrations = readdirSync(
  join(repoRoot, "packages/database/src/migrations"),
);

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

test("部门详情为匿名可读路由，以 null actor 与 id 透传服务层", () => {
  const detail = methodBlock(CONTROLLER, '@Get("departments/:departmentId")');
  assert.ok(detail.includes("@OptionalAuth()"));
  assert.ok(detail.includes("@CurrentActorOrNull()"));
  assert.ok(
    detail.includes("this.portal.department(actor ?? null, departmentId)"),
  );
});

test("部门资料仅取 active 行，未命中回退 null 供服务层抛 404", () => {
  const profile = methodBlock(REPOSITORY, "async getDepartment(", /\n  async /);
  assert.ok(profile.includes("d.status = 'active'"));
  assert.ok(profile.includes("result.rows[0] ?? null"));
  assert.ok(profile.includes('as "departmentId"'));
  assert.ok(profile.includes("metadata"));
});

test("部门应用列表只返回 published 可见项，固定排序与 48 条限额", () => {
  const apps = methodBlock(
    REPOSITORY,
    "async listDepartmentApplications(",
    /\n  async /,
  );
  assert.ok(apps.includes("a.department_id = ${departmentId}"));
  assert.ok(apps.includes("a.status = 'published'"));
  assert.ok(apps.includes("audienceVisibilityCondition"));
  assert.ok(apps.includes("favorite_count desc, a.updated_at desc"));
  assert.ok(apps.includes("limit 48"));
  assert.ok(!apps.includes(".offset("), "部门应用列表不做分页");
});

test("部门详情服务层并发委托资料与应用，null 资料抛部门 NOT_FOUND", () => {
  const block = methodBlock(
    SERVICE,
    "department(actor: ActorContext | null, departmentId: string)",
    /\n  [a-zA-Z]/,
  );
  assert.ok(block.includes("this.repository.getDepartment(departmentId)"));
  assert.ok(
    block.includes(
      "this.repository.listDepartmentApplications(actor, departmentId)",
    ),
  );
  assert.ok(block.includes("PORTAL_DEPARTMENT_NOT_FOUND"));
});

test("企业主页/档案/成员技能本机无数据面：无路由、无契约类型、无表、无迁移", () => {
  assert.ok(!CONTROLLER.includes("enterprises"), "控制器无企业路由");
  assert.ok(!SERVICE.includes("enterprise"), "服务层无企业方法");
  assert.ok(!REPOSITORY.includes("enterprise"), "仓储层无企业查询");
  assert.ok(!CONTRACTS.includes("Enterprise"), "契约层无企业类型");
  assert.ok(
    !SCHEMA.toLowerCase().includes("enterprise"),
    "schema 无企业实体表",
  );
  assert.ok(
    !migrations.some((file) => file.toLowerCase().includes("enterprise")),
    "无企业实体迁移",
  );
  assert.ok(!CONTROLLER.includes("publisher-profiles"), "无发布者档案路由");
  assert.ok(!SERVICE.includes("publisherProfile"), "无发布者档案方法");
});

test("执行文档登记三段端点、13 资料字段、档案/技能条目与未验证边界", () => {
  for (const marker of [
    "enterpriseFullName",
    "enterpriseShortName",
    "followed",
    "followersCount",
    "industryTags",
    "isFeatured",
    "logoUrl",
    "orgId",
    "publishedSkillCount",
    "totalDownloads",
    "totalStars",
    "publisher-profiles",
    "namespace",
    "sort=downloads",
    "leader",
    "members",
    "metadata",
    "applications",
    "PORTAL_DEPARTMENT_NOT_FOUND",
    "匿名",
    "404",
    "草案",
    "未验证",
    "第三方联系方式",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
