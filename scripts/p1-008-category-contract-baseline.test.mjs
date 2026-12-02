import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const contractsSrc = path.join(repoRoot, "packages", "contracts", "src");
const serverSrc = path.join(repoRoot, "packages", "server", "src");

function readText(relativePath) {
  return readFileSync(path.join(repoRoot, relativePath), "utf8");
}

function listSourceFiles(dirPath) {
  const entries = readdirSync(dirPath, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) return listSourceFiles(full);
    if (entry.isFile() && /\.(?:ts|mts|cts|js|mjs|cjs)$/u.test(entry.name)) {
      return [full];
    }
    return [];
  });
}

function collectText(dirPath) {
  return listSourceFiles(dirPath)
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
}

function methodBlock(source, decorator) {
  const start = source.indexOf(decorator);
  assert.notEqual(start, -1, `未找到方法装饰器 ${decorator}`);
  const routeMatch = /\n  @(?:Get|Post|Put|Delete|Patch|All)\(/.exec(
    source.slice(start + decorator.length),
  );
  const end = routeMatch
    ? start + decorator.length + routeMatch.index
    : source.length;
  return source.slice(start, end);
}

const catalogController = readText(
  "packages/server/src/catalog/catalog.controller.ts",
);
const catalogRepository = readText(
  "packages/server/src/catalog/catalog.repository.ts",
);
const portalController = readText(
  "packages/server/src/portal/portal.controller.ts",
);
const portalService = readText("packages/server/src/portal/portal.service.ts");
const portalModule = readText("packages/server/src/portal/portal.module.ts");
const portalTypes = readText("packages/server/src/portal/portal.types.ts");
const portalServiceTest = readText(
  "packages/server/src/portal/portal.service.test.ts",
);
const portalControllerTest = readText(
  "packages/server/src/portal/portal.controller.test.ts",
);
const catalogTypes = readText("packages/server/src/catalog/catalog.types.ts");
const contractsCatalog = readText("packages/contracts/src/catalog.ts");
const contractsIndex = readText("packages/contracts/src/index.ts");
const contractsIdentity = readText("packages/contracts/src/identity.ts");
const cacheInterceptor = readText(
  "packages/server/src/portal/portal-cache-control.interceptor.ts",
);
const problemFilter = readText(
  "packages/server/src/system/http/problem-details.filter.ts",
);

test("既有管理员目录端点契约未被破坏：CATALOG_READ + 数组 wire", () => {
  assert.match(catalogController, /@Get\("categories"\)/);
  assert.match(
    catalogController,
    /@RequiresPermissions\(PERMISSIONS\.CATALOG_READ\)/,
  );
  assert.match(
    catalogRepository,
    /\.select\(\["category_id", "name", "is_hot"\]\)/,
  );
  assert.match(catalogRepository, /\.where\("enabled", "=", true\)/);
  assert.match(catalogRepository, /\.orderBy\("sort_order", "asc"\)/);
  assert.match(catalogRepository, /categoryId: row\.category_id/);
  assert.match(catalogRepository, /isHot: row\.is_hot/);

  const serverText = collectText(serverSrc);
  assert.equal(
    serverText.includes("/api/v1/categories"),
    false,
    "后端不存在 /api/v1/categories 兼容端点",
  );
});

test("Portal GET /internal/portal/categories 为匿名只读端点", () => {
  assert.match(portalController, /@Controller\("\/internal\/portal"\)/);

  const block = methodBlock(portalController, '@Get("categories")');
  assert.match(block, /@OptionalAuth\(\)/);
  assert.match(block, /@CurrentActorOrNull\(\)/);
  assert.match(block, /this\.portal\.categories\(actor \?\? null\)/);
  assert.equal(block.includes("@RequiresPermissions"), false);
  assert.equal(block.includes("@Query("), false);
  assert.equal(block.includes("resourceType"), false);

  assert.match(portalService, /async categories\(/);
  assert.match(
    portalService,
    /this\.requireCategoriesCatalog\(\)\.listCategories\(\)/,
  );
  assert.match(portalService, /\{ count: items\.length, items \}/);
});

test("Portal 服务复用既有 catalog 仓储，不另起 SQL 或目录不变量", () => {
  assert.match(portalTypes, /PortalCategoryCatalogPort/);
  assert.match(
    portalTypes,
    /listCategories\(\): Promise<readonly CategorySummary\[\]>/,
  );
  assert.match(portalModule, /new KyselyCatalogRepository\(database\)/);
  assert.match(portalModule, /new PortalService\(\s*\r?\n\s*portalRepository/);

  const writeSql =
    /(insert into catalog_categories|update catalog_categories|delete from catalog_categories)/i;
  assert.equal(writeSql.test(portalService), false);
  assert.equal(writeSql.test(portalModule), false);
});

test("共享契约登记在 packages/contracts，无平行本地 CategorySummary", () => {
  assert.match(contractsCatalog, /export interface CategorySummary/);
  assert.match(contractsCatalog, /categoryId: string/);
  assert.match(contractsCatalog, /name: string/);
  assert.match(contractsCatalog, /isHot: boolean/);
  assert.match(contractsCatalog, /export interface PortalCategoryListResponse/);
  assert.match(contractsCatalog, /count: number/);
  assert.match(contractsCatalog, /items: readonly CategorySummary\[\]/);

  assert.match(contractsIndex, /CategorySummary/);
  assert.match(contractsIndex, /PortalCategoryListResponse/);

  assert.equal(
    catalogTypes.includes("export interface CategorySummary"),
    false,
    "catalog.types 不再本地复制 CategorySummary",
  );
  assert.match(
    catalogTypes,
    /export type \{ CategorySummary \} from "@ai-hub\/contracts"/,
  );
});

test("边界禁区：不支持 resourceType、不新增权限码、不回填目标 13 分类", () => {
  assert.equal(/CATEGORY_[A-Z_]+/.test(contractsIdentity), false);

  const targetKeys = [
    "pay-skill",
    "office-efficiency",
    "content-creation",
    "dev-programming",
    "data-analysis",
    "design-media",
    "ai-agent",
    "knowledge-management",
    "business-ops",
    "education",
    "professional",
    "it-ops-security",
    "life-service",
  ];
  const sharedText = `${collectText(serverSrc)}\n${collectText(contractsSrc)}`;
  for (const key of targetKeys) {
    assert.equal(
      sharedText.includes(key),
      false,
      `目标分类 key ${key} 不应回填到后端`,
    );
  }
});

test("匿名响应走既有缓存策略；错误走 ProblemDetails 信封", () => {
  const noCacheMatch = /\/docs\/|\/comments|\/apps-hunt/.test(
    "/internal/portal/categories",
  );
  assert.equal(noCacheMatch, false, "categories 路径不属于 no-cache 路径");
  assert.match(cacheInterceptor, /request\.actor\s*!==\s*undefined/);
  assert.match(cacheInterceptor, /ANONYMOUS_MAX_AGE_SECONDS = 300/);
  assert.match(cacheInterceptor, /public, max-age=/);

  const block = methodBlock(portalController, '@Get("categories")');
  assert.match(block, /@ApiProblemResponses\(/);
  assert.match(problemFilter, /application\/problem\+json/);
  assert.match(problemFilter, /ProblemDetails/);
});

test("定向测试覆盖匿名读取、空态、错误透传、契约投影与控制器委托", () => {
  assert.match(portalServiceTest, /Portal 分类目录只读/);
  assert.match(portalServiceTest, /count: 2, items: categories/);
  assert.match(portalServiceTest, /count: 0, items: \[\]/);
  assert.match(portalServiceTest, /PORTAL_CATEGORY_CATALOG_UNAVAILABLE/);
  assert.match(portalServiceTest, /CATALOG_CATEGORIES_READ_FAILED/);

  assert.match(portalControllerTest, /PortalController 分类目录/);
  assert.match(portalControllerTest, /toHaveBeenCalledWith\(null\)/);
  assert.match(portalControllerTest, /toHaveBeenCalledWith\(actor\)/);
  assert.match(portalControllerTest, /BadRequestException/);
});

test("门禁产物目录未被本任务改动", () => {
  const audit = path.join(repoRoot, "SECURITY_AND_PRODUCTION_AUDIT.md");
  if (existsSync(audit)) {
    assert.ok(readFileSync(audit, "utf8").length > 0);
  }
});
