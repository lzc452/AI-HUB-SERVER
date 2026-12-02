import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P5-035 企业关注域草案静态校验。
 *
 * 核对本机零 follow/follower 表与端点；草案只落在执行文档，不新增迁移、不落地路由、
 * 不执行真实写库。未验证变体（用户类型关注、DELETE vs POST toggle、关注列表字段）
 * 在文档中保留待确认，不在代码里补造。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const SCHEMA = read("packages/database/src/schema.ts");
const CONTRACTS_INDEX = read("packages/contracts/src/index.ts");
const PORTAL_TYPES = read("packages/server/src/portal/portal.types.ts");
const PORTAL_SERVICE = read("packages/server/src/portal/portal.service.ts");
const DOC = read("docs/execution/T-P5-035-enterprise-follow-domain-draft.md");

const migrations = readdirSync(
  join(repoRoot, "packages/database/src/migrations"),
);
const controllers = readdirSync(join(repoRoot, "packages/server/src"), {
  recursive: true,
}).filter((name) => name.endsWith(".controller.ts"));

test("本机数据库层无关注关系表与 followersCount 列", () => {
  for (const marker of [
    "EnterpriseFollow",
    "enterprise_follows",
    "portal_follows",
    "followers_count",
    "followersCount",
  ]) {
    assert.ok(!SCHEMA.includes(marker), `schema 不应出现 ${marker}`);
  }
  assert.ok(
    !migrations.some((file) => file.toLowerCase().includes("follow")),
    "迁移目录不应有关注表迁移文件",
  );
});

test("契约层无关注类型、关注列表或 followersCount 字段", () => {
  assert.ok(!CONTRACTS_INDEX.includes("Follow"), "contracts 不导出关注类型");
  assert.ok(!PORTAL_TYPES.includes("followersCount"));
  assert.ok(!PORTAL_TYPES.includes("followed"));
  assert.ok(!PORTAL_SERVICE.includes("followersCount"));
});

test("服务端控制器不登记 /follow 路由或关注动作方法", () => {
  for (const controller of controllers) {
    const source = read(join("packages/server/src", controller));
    assert.ok(!source.includes("/follow"), `${controller} 不应含 /follow 路由`);
    assert.ok(
      !/toggleFollow|followEnterprise|listFollowing/.test(source),
      `${controller} 不应有关注动作方法`,
    );
  }
});

test("草案文档登记 toggle 响应字段、关系表字段与唯一约束草案", () => {
  assert.ok(DOC.includes("followed"));
  assert.ok(DOC.includes("followersCount"));
  assert.ok(DOC.includes("唯一约束"));
  assert.ok(DOC.includes("employee_id"));
  assert.ok(DOC.includes("enterprise_id"));
});

test("草案登记匿名 401 边界与企业可见性口径", () => {
  assert.ok(DOC.includes("401"));
  assert.ok(DOC.includes("可见性"));
  assert.ok(DOC.includes("匿名"));
});

test("未验证变体保留待确认，不把 POST toggle 当唯一实现", () => {
  assert.ok(DOC.includes("用户类型关注"));
  assert.ok(DOC.includes("DELETE"));
  assert.ok(DOC.includes("关注列表"));
  assert.ok(DOC.includes("0059"));
});

test("草案未落地为真实迁移或路由：0059 迁移不存在、控制器无企业关注端点", () => {
  assert.ok(
    !migrations.some((file) => file.startsWith("0059")),
    "0059 迁移尚未创建",
  );
  const portalController = read(
    "packages/server/src/portal/portal.controller.ts",
  );
  assert.ok(!portalController.includes("enterprises"));
});
