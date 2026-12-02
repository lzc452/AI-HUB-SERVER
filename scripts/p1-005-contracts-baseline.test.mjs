import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * T-P1-005 共享契约包基线静态校验。
 *
 * 范围：只读取 packages/contracts/src 与 packages/server/src 中与契约投影
 * 直接相关的源码文本，不连数据库、不启动服务、不执行运行时联调。
 * 本脚本登记既有形状，不强行统一两套信封/分页；未观察字段不新增入契约。
 */

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function readSource(relativePath) {
  return readFile(path.join(repoRoot, relativePath), "utf8");
}

function extractInterfaceBody(source, interfaceName) {
  const match = source.match(
    new RegExp(
      `export interface ${interfaceName}(?:<[^>]*>)?\\s*\\{([\\s\\S]*?)\\n\\}`,
    ),
  );
  assert.ok(match, `未找到 interface ${interfaceName}`);
  return match[1];
}

function interfaceFields(body) {
  return [...body.matchAll(/^\s{2}(\w+)\??:/gm)].map((match) => match[1]);
}

function constBlock(source, declaration) {
  const match = source.match(
    new RegExp(`export const ${declaration}[\\s\\S]*?\\{([\\s\\S]*?)\\}[^;]*;`),
  );
  assert.ok(match, `未找到 ${declaration} 块`);
  return match[1];
}

test("契约入口导出两套错误信封与两套分页形状", async () => {
  const index = await readSource("packages/contracts/src/index.ts");
  for (const exportName of [
    "ProblemDetails",
    "ApiErrorResponse",
    "PageResult",
    "PaginatedResult",
    "PERMISSIONS",
    "LOGIN_ERROR_CODES",
    "DINGTALK_SSO_ERROR_CODES",
  ]) {
    assert.ok(index.includes(exportName), `index.ts 未再导出 ${exportName}`);
  }
});

test("ProblemDetails 字段集合与既有形状一致（不强行收敛）", async () => {
  const source = await readSource("packages/contracts/src/problem-details.ts");
  const fields = interfaceFields(
    extractInterfaceBody(source, "ProblemDetails"),
  );
  assert.deepEqual(fields, [
    "type",
    "title",
    "status",
    "code",
    "message",
    "detail",
    "traceId",
    "details",
    "fieldErrors",
    "issues",
  ]);
});

test("ApiErrorResponse 字段集合与既有形状一致", async () => {
  const source = await readSource("packages/contracts/src/errors.ts");
  const fields = interfaceFields(
    extractInterfaceBody(source, "ApiErrorResponse"),
  );
  assert.deepEqual(fields, ["code", "message", "traceId", "details", "issues"]);
});

test("两套分页形状并存：PageResult 含页码与总数，PaginatedResult 仅 items/total", async () => {
  const pagination = await readSource("packages/contracts/src/pagination.ts");
  assert.deepEqual(
    interfaceFields(extractInterfaceBody(pagination, "PageResult")),
    ["items", "page", "pageSize", "total"],
  );

  const interaction = await readSource("packages/contracts/src/interaction.ts");
  assert.deepEqual(
    interfaceFields(extractInterfaceBody(interaction, "PaginatedResult")),
    ["items", "total"],
  );
});

test("每个 PERMISSIONS 字面量都在 PERMISSION_LABELS 中有标签登记", async () => {
  const identity = await readSource("packages/contracts/src/identity.ts");
  const permissionBlock = constBlock(identity, "PERMISSIONS");
  const labelMatch = identity.match(
    /PERMISSION_LABELS[\s\S]*?Object\.freeze\(\{([\s\S]*?)\}\)/,
  );
  assert.ok(labelMatch, "未找到 PERMISSION_LABELS Object.freeze 块");
  const labelBlock = labelMatch[1];
  const keys = [...permissionBlock.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*:/gm)].map(
    (match) => match[1],
  );
  assert.ok(keys.length > 40, "权限码数量异常偏少");
  for (const key of keys) {
    assert.ok(
      labelBlock.includes(`[PERMISSIONS.${key}]`),
      `权限 ${key} 缺少 PERMISSION_LABELS 标签`,
    );
  }
});

test("已知缺口登记：LOGIN_RATE_LIMITED 由服务端抛出但尚未入契约登录错误码集合", async () => {
  const service = await readSource(
    "packages/server/src/identity/identity.service.ts",
  );
  assert.match(service, /throw new Error\("LOGIN_RATE_LIMITED"\)/);

  const login = await readSource("packages/contracts/src/login.ts");
  const loginCodes = constBlock(login, "LOGIN_ERROR_CODES");
  assert.ok(
    !loginCodes.includes("LOGIN_RATE_LIMITED"),
    "LOGIN_RATE_LIMITED 已入契约码集合，需回写 005 基线记录并撤销本缺口断言",
  );

  const ssoCodes = constBlock(login, "DINGTALK_SSO_ERROR_CODES");
  assert.ok(!ssoCodes.includes("LOGIN_RATE_LIMITED"));
});

test("analytics metadata 为有界键值记录且字符串值有 512 长度上限", async () => {
  const analytics = await readSource("packages/contracts/src/analytics.ts");
  assert.match(
    analytics,
    /metadata: Readonly<Record<string, string \| number \| boolean>>/,
  );
  assert.match(analytics, /METADATA_VALUE_TOO_LONG/);
  assert.match(analytics, /value\.length > 512/);
});

test("应用草稿与目录条目保持类型化字段，不整包暴露未知 jsonb 体", async () => {
  const application = await readSource("packages/contracts/src/application.ts");
  const draftBody = extractInterfaceBody(application, "ApplicationDraft");
  assert.match(draftBody, /summaryHtml: string/);
  assert.match(draftBody, /audience: AudienceRule\[\]/);
  assert.match(draftBody, /deliveries: DeliveryDraftItem\[\]/);

  const catalog = await readSource("packages/contracts/src/catalog.ts");
  const entryBody = extractInterfaceBody(catalog, "CatalogEntry");
  assert.ok(!/Record<string, unknown>/.test(entryBody));
});
