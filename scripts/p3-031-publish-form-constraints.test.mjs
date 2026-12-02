import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P4-031 发布表单字段与约束后端基线静态校验。
 *
 * 只读后端源码：核对 dashboard/publish 草稿/版本 DTO 与服务层已登记的字段
 * 约束、正则与错误码；仅断言本机有证据的规则。文件数量/大小/类型、GitHub
 * 导入、重复 slug 唯一性等未在发布链路观察到的规则不补造。
 * 不连数据库、不执行真实写库/上传/提交。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const DTO = read("packages/server/src/portal/portal.dto.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
const E2E = read("apps/api/test/portal-list-validation.e2e-spec.ts");

function classBlock(source, className) {
  const start = source.indexOf(`class ${className}`);
  assert.ok(start >= 0, `未找到 DTO 类 ${className}`);
  const next = source.indexOf("\nexport class", start + 1);
  return next >= 0 ? source.slice(start, next) : source.slice(start);
}

test("草稿创建 DTO 登记 resourceType 枚举与 slug/name/summary 长度白名单", () => {
  const block = classBlock(DTO, "CreatePortalDraftDto");
  assert.ok(block.includes('@IsIn(["app", "skill", "plugin", "mcp"])'));
  assert.ok(block.includes("@Length(1, 120)"));
  assert.ok(block.includes("@Length(2, 160)"));
  assert.ok(block.includes("@Length(2, 2000)"));
  assert.ok(block.includes("@IsOptional()"));
  assert.ok(block.includes("metadata"));
  assert.ok(block.includes("applicationDraft"));
});

test("草稿续编 DTO 复用同长度约束，且不回传 resourceType 字段", () => {
  const block = classBlock(DTO, "UpdatePortalDraftDto");
  assert.ok(block.includes("@Length(1, 120)"));
  assert.ok(block.includes("@Length(2, 160)"));
  assert.ok(block.includes("@Length(2, 2000)"));
  assert.ok(!block.includes("resourceType"), "续编 DTO 不允许改资源类型");
});

test("版本 DTO 登记版本号长度与变更说明上限", () => {
  const block = classBlock(DTO, "CreatePortalVersionDto");
  assert.ok(block.includes("@Length(1, 64)"));
  assert.ok(block.includes("@MaxLength(8000)"));
});

test("审核评论与下架理由复用 4000 字符上限", () => {
  assert.ok(
    classBlock(DTO, "PortalReviewRequestDto").includes("@MaxLength(4000)"),
  );
  assert.ok(
    classBlock(DTO, "PortalWithdrawRequestDto").includes("@MaxLength(4000)"),
  );
});

test("服务层登记 slug/版本正则与字段错误码", () => {
  assert.ok(
    SERVICE.includes("const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;"),
  );
  assert.ok(
    SERVICE.includes(
      "const versionPattern = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;",
    ),
  );
  for (const code of [
    "PORTAL_SLUG_INVALID",
    "PORTAL_NAME_INVALID",
    "PORTAL_SUMMARY_INVALID",
    "PORTAL_VERSION_INVALID",
    "PORTAL_APP_DRAFT_REQUIRED",
    "PORTAL_REVIEW_COMMENT_INVALID",
  ]) {
    assert.ok(SERVICE.includes(code), `服务层应登记错误码 ${code}`);
  }
});

test("草稿归一化：slug 去空白转小写，名称/概述去空白后按长度判定", () => {
  const start = SERVICE.indexOf("private normalizeDraft(");
  const block = SERVICE.slice(start, start + 360);
  assert.ok(block.includes("input.slug.trim().toLowerCase()"));
  assert.ok(block.includes("input.name.trim()"));
  assert.ok(block.includes("input.summary.trim()"));
});

test("发布链路未观察到文件数量/大小/类型强制、GitHub 导入或重复 slug 唯一性规则", () => {
  const chain = [CONTROLLER, SERVICE, DTO, REPOSITORY].join("\n");
  for (const marker of [
    "maxFiles",
    "fileCount",
    "maxSize",
    "github",
    "importBranch",
    "DUPLICATE_SLUG",
    "SLUG_TAKEN",
  ]) {
    assert.ok(!chain.includes(marker), `发布链路不应出现未观察规则 ${marker}`);
  }
  // SKILL.md 仅出现在只读文件预览路径，不是上传必填校验。
  assert.ok(!CONTROLLER.includes("SKILL.md"));
  assert.ok(!SERVICE.includes("SKILL.md"));
});

test("定向测试覆盖名称/概述/版本非法分支与 DTO 400 边界", () => {
  assert.ok(SERVICE_TEST.includes("T-P4-031 发布表单字段约束证据"));
  assert.ok(SERVICE_TEST.includes("PORTAL_NAME_INVALID"));
  assert.ok(SERVICE_TEST.includes("PORTAL_SUMMARY_INVALID"));
  assert.ok(SERVICE_TEST.includes("PORTAL_VERSION_INVALID"));
  assert.ok(E2E.includes("T-P4-031 发布草稿/版本 DTO 输入边界"));
  assert.ok(E2E.includes("未登记 resourceType 返回 400"));
  assert.ok(E2E.includes("变更说明超过 8000 字符返回 400"));
  assert.ok(E2E.includes("合法草稿与版本输入在同一管道下放行"));
});
