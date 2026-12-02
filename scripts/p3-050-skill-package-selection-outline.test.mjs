import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P7-050 技能包选择页筛选与组合卡片轮廓静态校验。
 *
 * combinations/skillsets/hermes 域本机无模型，断言无路由/契约/表/迁移落地；本机
 * skill-packages 专家包只读契约仅作字段复用参照，不把 skillsets 当本机已有，不实现
 * 组合保存/安装链路，不补全行业清单/成员/+N 证据。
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
const TYPES = read("packages/server/src/portal/portal.types.ts");
const DOC = read("docs/execution/T-P7-050-skill-package-selection-outline.md");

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

test("组合/技能包选择域本机无数据面：无 combinations/skillsets 路由、契约、表、迁移", () => {
  const needle = [
    "combinations",
    "skillsets",
    "hermes",
    "matchedsoul",
    "20260415",
  ];
  for (const source of [CONTROLLER, SERVICE, REPOSITORY]) {
    const lower = source.toLowerCase();
    for (const term of needle) {
      assert.ok(!lower.includes(term), `源码命中活动域标记 ${term}`);
    }
  }
  assert.ok(
    !CONTRACTS.toLowerCase().includes("hermes"),
    "契约层无 Hermes 类型",
  );
  assert.ok(!SCHEMA.toLowerCase().includes("hermes"), "schema 无 Hermes 表");
  assert.ok(
    !migrations.some((file) =>
      /hermes|combination|skillset/.test(file.toLowerCase()),
    ),
    "无活动域迁移",
  );
});

test("本机专家包只读契约可复用字段；包查询无分类列，无组合保存写链路", () => {
  const list = methodBlock(CONTROLLER, '@Get("skill-packages")');
  assert.ok(list.includes("@OptionalAuth()"), "专家包列表匿名可读");

  const detail = methodBlock(CONTROLLER, '@Get("skill-packages/:packageSlug")');
  assert.ok(detail.includes("@OptionalAuth()"), "专家包详情匿名可读");

  for (const field of [
    "packageSlug",
    "summary",
    "skillCount",
    "skillSlug",
    "ownerName",
  ]) {
    assert.ok(TYPES.includes(field), `专家包契约字段 ${field} 存在`);
  }

  const packageInput = methodBlock(
    TYPES,
    "export interface PortalSkillPackageInput",
  );
  assert.ok(!packageInput.includes("category"), "专家包输入无行业分类列");
  assert.ok(
    !CONTROLLER.toLowerCase().includes("combinations"),
    "控制器无组合保存/读取路由",
  );
});

test("执行文档登记行业筛选/搜索/卡片字段/复用边界与未验证条目", () => {
  for (const marker of [
    "金融",
    "科技",
    "设计",
    "营销",
    "法律",
    "学术",
    "教育",
    "人力",
    "电商",
    "玄学",
    "复选框",
    "简介",
    "成员",
    "+ N",
    "skill-packages",
    "skillsets",
    "combinations",
    "搜索",
    "保存",
    "安装",
    "matchedSoul",
    "/hermes/skill",
    "/skills/",
    "未验证",
    "草案",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
