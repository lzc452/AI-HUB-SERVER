import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

function readText(relativePath) {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function methodBlock(source, decorator, nextDecorator) {
  const start = source.indexOf(decorator);
  assert.notEqual(start, -1, `未找到方法装饰器 ${decorator}`);
  const end =
    nextDecorator === undefined
      ? source.length
      : source.indexOf(nextDecorator, start + decorator.length);
  return source.slice(start, end);
}

const contractsIdentity = readText("packages/contracts/src/identity.ts");
const controller = readText(
  "packages/server/src/identity/identity.controller.ts",
);
const service = readText("packages/server/src/identity/identity.service.ts");
const guard = readText("packages/server/src/authorization/permission.guard.ts");
const controllerTest = readText(
  "packages/server/src/identity/identity.controller.test.ts",
);
const serviceTest = readText(
  "packages/server/src/identity/identity.service.test.ts",
);
const apiE2E = readText("apps/api/test/identity.e2e-spec.ts");

const ACTOR_FIELDS = [
  "employeeId",
  "displayName",
  "roleCodes",
  "permissions",
  "departmentIds",
  "primaryDepartmentId",
  "sessionId",
];

test("契约 ActorContext 仅登记七个会话轮廓字段，不含 PII", () => {
  const actorBlock = methodBlock(
    contractsIdentity,
    "export interface ActorContext",
    "export interface AuthorizationRequest",
  );
  for (const field of ACTOR_FIELDS) {
    assert.match(actorBlock, new RegExp(`\\b${field}\\b`));
  }
  for (const pii of ["email", "phone", "passwordHash", "employeeNumber"]) {
    assert.equal(actorBlock.includes(pii), false, `ActorContext 不应含 ${pii}`);
  }
});

test("GET /internal/identity/actor 为已登录轮廓端点，无凭据走 401", () => {
  const block = methodBlock(controller, '@Get("/actor")', '@Post("/logout")');
  assert.match(block, /@Authenticated\(\)/);
  assert.equal(block.includes("@RequiresPermissions"), false);
  assert.equal(block.includes("@OptionalAuth"), false);

  assert.match(
    guard,
    /throw new UnauthorizedException\("IDENTITY_CREDENTIALS_REQUIRED"\)/,
  );
});

test("控制器对 actor 做白名单投影并拷贝数组，不原样回传内部对象", () => {
  const block = methodBlock(controller, '@Get("/actor")', '@Post("/logout")');
  for (const field of ACTOR_FIELDS) {
    assert.match(block, new RegExp(`\\b${field}\\b`));
  }
  assert.equal(block.includes("return actor;"), false);
  assert.match(block, /\[\.\.\.actor\.roleCodes\]/);
  assert.match(block, /\[\.\.\.actor\.permissions\]/);
  assert.match(block, /\[\.\.\.actor\.departmentIds\]/);
  assert.match(block, /actor\.permissions === undefined/);
});

function returnLiteral(source, anchor) {
  const anchorIndex = source.indexOf(anchor);
  assert.notEqual(anchorIndex, -1, `未找到 ${anchor}`);
  const returnIndex = source.indexOf("return {", anchorIndex);
  const endIndex = source.indexOf("};", returnIndex);
  return source.slice(returnIndex, endIndex);
}

test("服务装配的 actor 字面量只含七字段，不回传密码哈希/状态/邮箱", () => {
  const actorLiteral = returnLiteral(
    service,
    "private async getActorContextFromRepository",
  );
  for (const field of ACTOR_FIELDS) {
    assert.match(actorLiteral, new RegExp(`\\b${field}\\b`));
  }
  for (const internal of ["passwordHash", "status", "email"]) {
    assert.equal(actorLiteral.includes(internal), false);
  }
});

test("定向测试覆盖白名单剥离、数组拷贝、permissions 可选与无 PII", () => {
  assert.match(controllerTest, /白名单七字段/);
  assert.match(controllerTest, /passwordHash/);
  assert.match(controllerTest, /not\.toBe\(actor\.roleCodes\)/);
  assert.match(controllerTest, /permissions 缺省时不额外补字段/);

  assert.match(serviceTest, /只含会话轮廓白名单字段/);
  assert.match(serviceTest, /passwordHash[\s\S]*?\.toBeUndefined\(\)/);
});

test("api 离线 e2e 覆盖匿名 401 与已登录白名单轮廓", () => {
  assert.match(apiE2E, /IDENTITY_CREDENTIALS_REQUIRED/);
  assert.match(apiE2E, /Object\.keys\(body\)\.sort\(\)/);
  assert.match(apiE2E, /not\.toHaveProperty\("passwordHash"\)/);
  assert.match(apiE2E, /not\.toHaveProperty\("status"\)/);
});

test("边界禁区：不新增权限码、不写库、不回填 PII 持久化", () => {
  assert.equal(/IDENTITY_ACTOR/.test(contractsIdentity), false);

  const actorBlock = methodBlock(
    controller,
    '@Get("/actor")',
    '@Post("/logout")',
  );
  for (const write of ["insert ", "update ", "delete ", "createRepository"]) {
    assert.equal(actorBlock.toLowerCase().includes(write), false);
  }
});
