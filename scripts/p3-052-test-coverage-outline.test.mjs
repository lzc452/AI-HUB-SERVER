import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P8-052 测试补齐切片静态核对。
 *
 * 只核对契约词表/信封形状、守卫 401 三分支、portal DTO 归一化回落的测试落点；
 * 不连真实 PostgreSQL/测试容器，不触发写链路，不为 contest/soul/hermes 等未实现域
 * 新增生产 API。未覆盖的集成域在执行文档中登记缺口。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const GUARD_SRC = read("packages/server/src/authorization/permission.guard.ts");
const GUARD_TEST = read(
  "packages/server/src/authorization/permission.guard.test.ts",
);
const LOGIN_SRC = read("packages/contracts/src/login.ts");
const INDEX_SRC = read("packages/contracts/src/index.ts");
const CONTRACT_TEST = read("packages/contracts/src/login.test.ts");
const DTO_SRC = read("packages/server/src/portal/portal.dto.ts");
const DTO_TEST = read("packages/server/src/portal/portal.list-query.test.ts");
const DOC = read("docs/execution/T-P8-052-test-coverage-outline.md");

test("守卫 401 三分支错误码在源码与测试中对齐", () => {
  for (const code of [
    "IDENTITY_CREDENTIALS_REQUIRED",
    "IDENTITY_SERVICE_UNAVAILABLE",
    "SESSION_INVALID",
  ]) {
    assert.ok(GUARD_SRC.includes(code), `守卫源码缺错误码 ${code}`);
    assert.ok(GUARD_TEST.includes(code), `守卫测试未断言 ${code}`);
  }
  assert.ok(GUARD_SRC.includes("getActorContext"), "守卫调用身份上下文校验");
});

test("登录/Sso 错误码词表固定前缀、数量并由契约入口 re-export", () => {
  const quoted = LOGIN_SRC.match(/"(LOGIN_[A-Z_]+)"/g) ?? [];
  const loginValues = quoted.map((value) => value.replace(/"/g, ""));
  const ssoQuoted = LOGIN_SRC.match(/"(DINGTALK_SSO_[A-Z_]+)"/g) ?? [];
  const ssoValues = ssoQuoted.map((value) => value.replace(/"/g, ""));
  assert.equal(new Set(loginValues).size, 6, "LOGIN 错误码固定 6 个");
  assert.equal(new Set(ssoValues).size, 7, "DINGTALK_SSO 错误码固定 7 个");
  assert.ok(
    INDEX_SRC.includes("LOGIN_ERROR_CODES"),
    "契约入口导出 LOGIN_ERROR_CODES",
  );
  assert.ok(
    INDEX_SRC.includes("DINGTALK_SSO_ERROR_CODES"),
    "契约入口导出 DINGTALK_SSO_ERROR_CODES",
  );
  for (const constant of ["LOGIN_ERROR_CODES", "DINGTALK_SSO_ERROR_CODES"]) {
    assert.ok(CONTRACT_TEST.includes(constant), `契约测试未覆盖 ${constant}`);
  }
});

test("portal DTO 归一化 helper 均有对应回落分支测试", () => {
  for (const helper of [
    "toPortalSkillPackageInput",
    "toDashboardCommentQuery",
    "toPortalCommentSort",
    "toPortalVersionLabel",
    "parseResourceType",
    "parseNativeResourceType",
  ]) {
    assert.ok(DTO_SRC.includes(`function ${helper}`), `DTO 缺 ${helper}`);
    assert.ok(DTO_TEST.includes(helper), `DTO 测试未覆盖 ${helper}`);
  }
  for (const code of [
    "PORTAL_RESOURCE_TYPE_INVALID",
    "PORTAL_NATIVE_RESOURCE_TYPE_REQUIRED",
  ]) {
    assert.ok(DTO_SRC.includes(code), `DTO 源码缺错误码 ${code}`);
    assert.ok(DTO_TEST.includes(code), `DTO 测试未断言 ${code}`);
  }
});

test("新增测试为离线单测：不引用测试容器/数据库环境变量", () => {
  for (const file of [GUARD_TEST, CONTRACT_TEST, DTO_TEST]) {
    assert.ok(!file.includes("startPostgresTestContainer"), "未连 PG 测试容器");
    assert.ok(!file.includes("TEST_DATABASE_URL"), "未读取数据库连接串");
    assert.ok(!file.includes("startClamAvTestContainer"), "未连 ClamAV 容器");
  }
});

test("执行文档登记覆盖矩阵、基线/净增用例与未验证缺口", () => {
  for (const marker of [
    "覆盖矩阵",
    "基线",
    "净增",
    "401",
    "分页",
    "错误码",
    "归一化",
    "离线",
    "未验证",
    "缺口",
    "contest",
    "soul",
    "hermes",
  ]) {
    assert.ok(DOC.includes(marker), `文档缺标记 ${marker}`);
  }
});
