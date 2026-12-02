import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";

/**
 * T-P1-007 Portal 适配层与双 wire/401 边界静态校验。
 *
 * 只读 packages/server/src 源码：核对本机路由前缀、Portal app 写入委托
 * ApplicationService、401/403 守卫边界与全局 ProblemDetails 过滤。
 * 不连数据库、不起真实服务、不验证运行时联调。
 */

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const serverSrc = path.join(repoRoot, "packages/server/src");

async function listTsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listTsFiles(full)));
    } else if (entry.name.endsWith(".ts")) {
      files.push(full);
    }
  }
  return files;
}

async function readAllTs(dir) {
  const files = await listTsFiles(dir);
  return Promise.all(
    files.map(async (file) => ({
      file,
      source: await readFile(file, "utf8"),
    })),
  );
}

function controllerPaths(source) {
  return [
    ...source.matchAll(/@Controller\(\s*(?:\{[^}]*\}|"([^"]+)")\s*\)/g),
  ].map((match) => match[1]);
}

function methodBody(source, method) {
  const start = source.match(new RegExp(`async ${method}\\s*\\(`));
  if (!start) return "";
  const after = source.slice(start.index + start[0].length);
  const nextMethod = after.search(/\n\s{2}(?:async |private )?\w+[<(]/);
  const segment = nextMethod < 0 ? after : after.slice(0, nextMethod);
  const open = segment.indexOf("{");
  const close = segment.lastIndexOf("}");
  if (open < 0 || close < 0) return "";
  return segment.slice(open + 1, close);
}

test("本机控制器均为 /internal 前缀；不存在 /api/skills 与 /api/v1 业务控制器", async () => {
  const all = await readAllTs(serverSrc);
  const controllers = [];
  for (const { file, source } of all) {
    for (const route of controllerPaths(source)) {
      controllers.push({ file: path.basename(file), route });
    }
  }

  assert.ok(controllers.length > 0, "未扫描到任何 @Controller");
  const routes = controllers.map((item) => item.route);
  assert.ok(!routes.includes("/api/skills"), "存在目标风格 /api/skills 控制器");
  assert.ok(
    !routes.some((route) => route?.startsWith("/api/v1")),
    "存在目标风格 /api/v1 业务控制器",
  );

  const portal = controllers.find((item) => item.route === "/internal/portal");
  assert.ok(portal, "缺少 /internal/portal 控制器");
});

test("Portal app 写入委托标准 ApplicationService；非 app 原生资源走 repository", async () => {
  const service = await readFile(
    path.join(serverSrc, "portal/portal.service.ts"),
    "utf8",
  );

  const pickBlock = service.match(
    /type ApplicationLifecycleService = Pick<[\s\S]*?\n>;/,
  );
  assert.ok(pickBlock, "未找到 ApplicationLifecycleService Pick 类型");
  const picked = [...pickBlock[0].matchAll(/\|\s*"([a-zA-Z]+)"/g)].map(
    (match) => match[1],
  );
  const expected = [
    "claimReview",
    "createApplication",
    "getApplication",
    "getDraft",
    "getReviewQueue",
    "listVersions",
    "publish",
    "review",
    "saveDraft",
    "submitDraft",
    "withdraw",
  ];
  for (const method of expected) {
    assert.ok(picked.includes(method), `Pick 缺少 ${method}`);
  }

  const directDelegation = [
    "createDraft",
    "updateDraft",
    "draft",
    "saveVersion",
    "submit",
    "publish",
    "withdraw",
  ];
  for (const method of directDelegation) {
    const body = methodBody(service, method);
    assert.ok(body.length > 0, `未解析到 ${method} 方法体`);
    assert.ok(
      body.includes("requireApplications()"),
      `${method} 的 app 分支未委托 ApplicationService`,
    );
  }
  // approve / requestChanges 经私有 reviewApplication 包装再委托标准审核链路。
  for (const method of ["approve", "requestChanges"]) {
    const body = methodBody(service, method);
    assert.ok(body.length > 0, `未解析到 ${method} 方法体`);
    assert.ok(
      body.includes("reviewApplication("),
      `${method} 未经 reviewApplication 委托标准审核链路`,
    );
  }

  // 非 app 分支保留 repository 路径，属于 Portal 原生资源，不走应用审核链路。
  assert.ok(service.includes("KyselyPortalRepository"), "缺少 repository 适配");
});

test("401 边界区分匿名放行、缺凭据、身份服务不可用与会话失效；403 为权限不足", async () => {
  const guard = await readFile(
    path.join(serverSrc, "authorization/permission.guard.ts"),
    "utf8",
  );

  // 可选认证：无凭据时匿名放行，不抛 401。
  assert.ok(
    guard.includes("metadata.optionalAuth === true"),
    "缺少 optionalAuth 匿名分支",
  );
  assert.ok(guard.includes("return true"), "匿名分支未放行");

  assert.ok(
    guard.includes('"IDENTITY_CREDENTIALS_REQUIRED"'),
    "缺少缺凭据 401 码",
  );
  assert.ok(
    guard.includes('"IDENTITY_SERVICE_UNAVAILABLE"'),
    "缺少身份服务不可用 401 码",
  );
  assert.ok(guard.includes('"SESSION_INVALID"'), "缺少会话失效兜底 reason");
  assert.ok(guard.includes("reason"), "会话校验失败未透传原始 reason");

  assert.ok(guard.includes('"NOT_AUTHORIZED"'), "缺少权限不足 403 码");
  assert.ok(
    guard.includes('"AUTHORIZATION_METADATA_REQUIRED"'),
    "缺少守卫元数据缺失 403 码",
  );
});

test("全局异常过滤器输出 application/problem+json 的 ProblemDetails", async () => {
  const filter = await readFile(
    path.join(serverSrc, "system/http/problem-details.filter.ts"),
    "utf8",
  );

  assert.ok(
    filter.includes("application/problem+json"),
    "过滤响应未声明 problem+json",
  );
  assert.ok(
    filter.includes("ProblemDetails"),
    "过滤响应体不是 ProblemDetails 类型",
  );
  assert.ok(
    filter.includes("UNAUTHORIZED"),
    "401 状态未登记 ProblemDetails 标题/码",
  );
});

test("草稿守卫：不完整 metadata 不落 application_drafts；草稿校验错误经控制器包装为 DRAFT_VALIDATION_FAILED", async () => {
  const service = await readFile(
    path.join(serverSrc, "portal/portal.service.ts"),
    "utf8",
  );
  const controller = await readFile(
    path.join(serverSrc, "portal/portal.controller.ts"),
    "utf8",
  );

  assert.ok(
    service.includes("isCompleteApplicationDraft"),
    "service 未按完整草稿守卫 metadata",
  );
  assert.ok(
    service.includes("extractApplicationDraft"),
    "缺少应用草稿提取/兼容壳路径",
  );
  assert.ok(
    controller.includes('"DRAFT_VALIDATION_FAILED"'),
    "控制器未包装草稿校验错误码",
  );
  assert.ok(controller.includes("issues"), "草稿校验 issues 未回显");
});
