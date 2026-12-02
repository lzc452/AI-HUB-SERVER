import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * T-P3-029 验签公开文档签名轮廓与 about/updates 占位对齐静态校验。
 *
 * 只读后端源码：核对本机不存在文档签名表/列/密钥/公开读取模型。
 * 有证据才实现公开只读；本轮无后端签名来源，不生成真实签名、不伪造
 * content_hash/key_id/signature/signed_at 或公钥入口，不宣称签名可验。
 * about/updates 的 404 是占位语义，不断言为后端已删除页面。
 * 不连数据库、不执行 migrate/seed/verify。
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

function readDirSources(relativeDir, filter) {
  return readdirSync(join(repoRoot, relativeDir))
    .filter(filter)
    .map((name) => read(join(relativeDir, name)))
    .join("\n");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const TYPES = read("packages/server/src/portal/portal.types.ts");
const SCHEMA = read("packages/database/src/schema.ts");
const MIGRATIONS = readDirSources("packages/database/src/migrations", (name) =>
  name.endsWith(".ts"),
);
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
const E2E = read("apps/api/test/portal-anonymous.e2e-spec.ts");

/** 目标侧签名字段白名单（REA n14c 样本登记；本机无列证据，仅作轮廓对照）。 */
const SIGNATURE_SNAKE_KEYS = [
  "content_hash",
  "hash_version",
  "key_id",
  "payload",
  "signature",
  "signed",
  "signed_at",
];
const SIGNATURE_CAMEL_KEYS = [
  "contentHash",
  "hashVersion",
  "keyId",
  "payload",
  "signature",
  "signed",
  "signedAt",
];

function section(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  if (start < 0) return "";
  const end = source.indexOf(endMarker, start + startMarker.length);
  return end < 0 ? source.slice(start) : source.slice(start, end);
}

test("签名字段轮廓按白名单登记，脚本内不固化任何样本签名值", () => {
  assert.deepEqual(SIGNATURE_SNAKE_KEYS, [
    "content_hash",
    "hash_version",
    "key_id",
    "payload",
    "signature",
    "signed",
    "signed_at",
  ]);
  // 白名单之外的密钥材料键不得进入轮廓登记。
  for (const forbidden of [
    "publicKey",
    "public_key",
    "privateKey",
    "keyMaterial",
    "jwk",
  ]) {
    assert.ok(
      !SIGNATURE_CAMEL_KEYS.includes(forbidden),
      `签名轮廓不应登记密钥材料键 ${forbidden}`,
    );
  }
});

test("Portal 读链路无文档签名路由、服务方法或投影字段", () => {
  assert.ok(!/signature/i.test(CONTROLLER), "控制器不应登记文档签名路由");
  assert.ok(
    !/skillSignature|getSignature|verifySignature/i.test(SERVICE),
    "服务层不应出现签名读取/校验方法",
  );
  for (const key of SIGNATURE_CAMEL_KEYS) {
    if (key === "payload") continue; // 既有草稿快照/outbox payload 与签名信封无关
    assert.ok(!TYPES.includes(key), `Portal 类型不应投影签名字段 ${key}`);
  }
  const repositorySignature = REPOSITORY.slice(0);
  for (const key of [
    "artifactSignature",
    "contentHash",
    "signedAt",
    "publicKey",
  ]) {
    assert.ok(
      !repositorySignature.includes(key),
      `仓储层不应装配文档签名/密钥字段 ${key}`,
    );
  }
});

test("数据库层无文档签名表、签名列或公钥列", () => {
  for (const table of ["portal_doc_signature", "portal_skill_signature"]) {
    assert.ok(!SCHEMA.includes(table), `schema 不应声明签名表 ${table}`);
  }
  const versionBlock = section(
    MIGRATIONS,
    "create table portal_skill_versions",
    ");",
  );
  const pageBlock = section(
    MIGRATIONS,
    "create table portal_content_pages",
    ");",
  );
  for (const block of [versionBlock, pageBlock]) {
    assert.ok(block.length > 0, "应能定位 portal 内容/版本建表块");
    for (const column of [
      "signature",
      "content_hash",
      "hash_version",
      "key_id",
      "public_key",
      "signed_at",
    ]) {
      assert.ok(!block.includes(column), `建表块不应含签名列 ${column}`);
    }
  }
});

test("应用制品验签域独立，不被 Portal 文档签名链路复用", () => {
  const portalChain = CONTROLLER + SERVICE + REPOSITORY + TYPES;
  assert.ok(
    !portalChain.includes("artifactSignature"),
    "Portal 链路不应引用应用制品 artifactSignature",
  );
  assert.ok(
    !portalChain.includes("Ed25519"),
    "Portal 链路不应装配应用域 Ed25519 签名者/校验者",
  );
});

test("docs 路由白名单 tutorials/about/updates；未登记 pageKey 404 占位", () => {
  const docsBlock = section(
    CONTROLLER,
    '@Get("docs/:pageKey")',
    "private async call",
  );
  for (const pageKey of ["tutorials", "about", "updates"]) {
    assert.ok(docsBlock.includes(pageKey), `docs 白名单应保留 ${pageKey}`);
  }
  assert.ok(
    docsBlock.includes("PORTAL_CONTENT_PAGE_NOT_FOUND"),
    "未登记 pageKey 应抛内容页不存在错误码",
  );
  // 占位语义：about/updates 不因 404 被推断为已删除，不登记 removed/deleted 标记。
  for (const flag of ["removed", "deleted", "decommissioned"]) {
    assert.ok(!docsBlock.includes(flag), "docs 链路不应含页面下线/删除标记");
  }
  const contentQuery = section(
    REPOSITORY,
    "async getContentPage",
    "async dashboardSummary",
  );
  assert.ok(contentQuery.includes("status"), "内容页按发布状态过滤");
  assert.ok(!contentQuery.includes("deleted"), "内容页查询不含删除标记推断");
});

test("无公钥分发入口，Portal 源码不暴露密钥材料", () => {
  const portalChain = CONTROLLER + SERVICE + REPOSITORY + TYPES;
  for (const material of [
    "publicKey",
    "public_key",
    "keyMaterial",
    "jwk",
    "pem",
  ]) {
    assert.ok(
      !portalChain.includes(material),
      `Portal 链路不应出现 ${material}`,
    );
  }
});

test("定向测试覆盖签名端点未注册 404、docs 占位 404 与匿名边界", () => {
  assert.ok(E2E.includes("签名端点未注册"));
  assert.ok(E2E.includes("/skills/getnote/versions/1.5.7/signature"));
  assert.ok(E2E.includes("docs 未登记 pageKey 返回 404 占位"));
  assert.ok(E2E.includes("/internal/portal/docs/updates"));
  assert.ok(E2E.includes("expect(identityCalls).toHaveLength(0)"));
  assert.ok(SERVICE_TEST.includes("T-P3-029 静态文档占位与文档签名数据面边界"));
  assert.ok(SERVICE_TEST.includes("PORTAL_CONTENT_PAGE_NOT_FOUND"));
});
