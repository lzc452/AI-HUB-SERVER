import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P6-041 企业专区四段与行业标签轮廓静态校验。
 *
 * 核对本机部门中心匿名可读、条目白名单、受众计数与 active 过滤；企业专区四段本机无模型，
 * 断言无企业路由/契约/迁移落地；列表分页/排序/标签筛选不冒充服务端能力。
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
const DOC = read("docs/execution/T-P6-041-enterprise-zone-outline.md");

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

test("部门列表/详情为匿名可读路由，以 null actor 透传服务层", () => {
  const list = methodBlock(CONTROLLER, '@Get("departments")');
  assert.ok(list.includes("@OptionalAuth()"));
  assert.ok(list.includes("@CurrentActorOrNull()"));
  assert.ok(list.includes("this.portal.departments(actor ?? null)"));

  const detail = methodBlock(CONTROLLER, '@Get("departments/:departmentId")');
  assert.ok(detail.includes("@OptionalAuth()"));
  assert.ok(
    detail.includes("this.portal.department(actor ?? null, departmentId)"),
  );
});

test("部门列表条目为组织部门白名单，受众计数不泄露受限应用", () => {
  const list = methodBlock(REPOSITORY, "async listDepartments(", /\n  async /);
  for (const field of [
    'as "departmentId"',
    "d.name",
    "description",
    '"memberCount"',
    '"applicationCount"',
  ]) {
    assert.ok(list.includes(field), `部门条目缺 ${field}`);
  }
  assert.ok(list.includes("audienceVisibilityCondition"));
  assert.ok(list.includes("d.status = 'active'"));
  assert.ok(list.includes("order by d.name asc"));
  assert.ok(!list.includes(".offset("), "部门列表不做服务端分页");
  assert.ok(!list.includes(".limit("), "部门列表不做服务端条数截断");
});

test("部门服务层把 actor 原样透传仓储，无搜索/排序参数入口", () => {
  const list = methodBlock(
    SERVICE,
    "departments(actor: ActorContext | null)",
    /\n  [a-zA-Z]/,
  );
  assert.ok(list.includes("this.repository.listDepartments(actor)"));
  assert.ok(!list.includes("query"), "部门列表不透传关键词");
  assert.ok(!list.includes("sortBy"), "部门列表不透传排序");
  assert.ok(!list.includes("industryTags"), "部门条目不含企业行业标签");
});

test("企业专区四段本机无数据面：无路由、无契约类型、无表、无迁移", () => {
  assert.ok(!CONTROLLER.includes("enterprises"), "控制器无企业专区路由");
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
  assert.ok(
    !migrations.some((file) => file.toLowerCase().includes("industry")),
    "无行业标签迁移",
  );
});

test("执行文档登记四段端点、企业卡片/标签字段、边界与未验证条目", () => {
  for (const marker of [
    "featured",
    "latest",
    "hot-skills",
    "industry-tags",
    "industryTags",
    "tagKey",
    "displayNameEn",
    "displayNameZh",
    "sortOrder",
    "orgId",
    "publishedSkillCount",
    "totalDownloads",
    "departments",
    "匿名",
    "空态",
    "分页",
    "排序",
    "标签筛选",
    "草案",
    "下载量",
    "未验证",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
