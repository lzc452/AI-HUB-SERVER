# T-P1-008 Portal 分类目录只读契约基线（已实现）

- **任务**：T-P1-008
- **状态**：已实现（后端只读端点 + 共享契约 + 定向测试）
- **日期**：2026-11-25
- **分支**：`feature-doubao-work-develop`
- **范围**：仅 `AI-HUB-PLATFORM` 后端；未改 `AI-HUB-PORTAL`，未写飞书。

## 1. 实现端点

```
GET /internal/portal/categories
```

- 匿名只读：`@OptionalAuth()` + `@CurrentActorOrNull()`，无权限码、无鉴权角色。
- 链路：`PortalController.categories` → `PortalService.categories` →
  `PortalCategoryCatalogPort.listCategories()` → 既有 `KyselyCatalogRepository.listCategories()`。
- 仓储只读口径（既有目录不变量，未在 Portal 侧重写）：`enabled = true`，
  `orderBy("sort_order", "asc")`；列 `category_id / name / is_hot` 经仓储 JS map
  投影为 `categoryId / name / isHot`。

## 2. 响应契约

```ts
interface CategorySummary {
  categoryId: string;
  name: string;
  isHot: boolean;
}

interface PortalCategoryListResponse {
  count: number;
  items: readonly CategorySummary[];
}
```

- `count` 恒等于 `items.length`，由服务层计算。
- 空目录：`{ count: 0, items: [] }`。
- 契约类型登记在 `packages/contracts/src/catalog.ts`，并由
  `packages/contracts/src/index.ts` 导出；`packages/server/src/catalog/catalog.types.ts`
  复用同一 `CategorySummary`，不再本地复制平行类型。

## 3. 字段适配记录

- 目标 Portal 草案条目使用 `key`（kebab-case，如 `office-efficiency`）；
  本机后端条目使用既有 `categoryId`（snake_case，如 `document_office`）。
- 本端点直接暴露本机 `categoryId`；`key ↔ categoryId` 的对照属于前端/适配层职责，
  **不在本任务回填**。
- 目标草案列出的 13 个 kebab key（`pay-skill`、`office-efficiency`、
  `content-creation`、`dev-programming`、`data-analysis`、`design-media`、
  `ai-agent`、`knowledge-management`、`business-ops`、`education`、
  `professional`、`it-ops-security`、`life-service`）均未写入后端源码、迁移或种子。

## 4. 边界与禁区

- 不支持 `resourceType` 查询参数；端点无 `@Query` DTO，不按资源类型过滤。
- 不新增权限码；`PERMISSIONS` 未追加分类相关 code。
- 不新增迁移、不写库、不回填目标 13 分类；Portal 服务/模块内无 catalog_categories 写 SQL。
- 既有管理员目录端点 `GET /internal/catalog/categories`（`CATALOG_READ`、数组 wire）
  保持不变；后端不存在 `/api/v1/categories` 兼容端点。
- 未绕过 `ApplicationService` 与目录不变量：分类读取复用既有 catalog 仓储端口，
  Portal 侧只做公开投影与信封组装。

## 5. 缓存与错误信封

- 缓存：复用既有 `PortalCacheControlInterceptor`。`/internal/portal/categories`
  不属于 no-cache 路径（`/docs/`、`/comments`、`/apps-hunt`），匿名响应
  `public, max-age=300`，统一 `Vary: Cookie`；已登录响应仍 `private, no-cache`。
- 错误：控制器 `call` 包装错误码；全局 `ProblemDetailsFilter` 输出
  `application/problem+json`（ProblemDetails 信封）。端点标注
  `@ApiProblemResponses([400, 401, 403])`。

## 6. 变更文件

- `packages/contracts/src/catalog.ts`：新增 `CategorySummary`、`PortalCategoryListResponse`。
- `packages/contracts/src/index.ts`：导出上述类型。
- `packages/server/src/catalog/catalog.types.ts`：复用 contracts `CategorySummary`，移除本地副本。
- `packages/server/src/portal/portal.types.ts`：新增 `PortalCategoryCatalogPort` 只读端口。
- `packages/server/src/portal/portal.service.ts`：新增 `categories` 服务方法与端口装配。
- `packages/server/src/portal/portal.dto.ts`：新增 Swagger 投影 DTO。
- `packages/server/src/portal/portal.controller.ts`：新增匿名只读 `categories` 路由。
- `packages/server/src/portal/portal.module.ts`：注入既有 `KyselyCatalogRepository`。
- `packages/server/src/portal/portal.service.test.ts`：投影/空态/端口未装配/失败透传用例。
- `packages/server/src/portal/portal.controller.test.ts`：匿名委托/actor 透传/400 包装用例。
- `scripts/p1-008-category-contract-baseline.test.mjs`：契约与边界定向静态断言。

## 7. 验证结果

pnpm 走 corepack 缓存 `C:\Users\lizhicai\AppData\Local\node\corepack\v1\pnpm\10.34.5\bin\pnpm.cjs`。

| 门禁 | 命令 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 专属基线脚本 | `node --test scripts/p1-008-category-contract-baseline.test.mjs` | 0 | 8/8 通过 |
| contracts 定向测试 | `pnpm --filter @ai-hub/contracts test` | 0 | 2 文件 / 4 用例通过 |
| server portal+catalog 定向测试 | `pnpm --filter @ai-hub/server exec vitest run src/portal src/catalog` | 0 | 5 文件 / 69 用例通过 |
| api 模块装配离线测试 | `pnpm --filter @ai-hub/api exec vitest run test/api-module-wiring.test.ts` | 0 | 3 用例通过 |
| api 匿名访问离线 e2e | `pnpm --filter @ai-hub/api exec vitest run test/portal-anonymous.e2e-spec.ts` | 0 | 8 用例通过 |
| 全量 typecheck | `pnpm typecheck` | 0 | 9/9 包通过 |
| 依赖边界 | `pnpm boundaries` | 0 | 746 模块 / 2049 依赖，无违规 |
| 全量 lint | `pnpm lint` | 0 | 9/9 包通过 |
| 离线 scripts 门禁 | `node --test scripts/*.test.mjs` | 0 | 61/61 通过 |
| 仓库治理 | `node scripts/repository-governance.mjs` | 0 | 通过（9 Codex 文件检查） |
| 格式 | `prettier --check`（本任务文件） | 0 | 全部匹配 |

未跑：真实 PostgreSQL、`test:api-data`、`verify`、migrate/seed、Docker、真实写链路。

## 8. 未验证项

- 未对接真实 PostgreSQL；仓储层 SQL 行为复用既有 catalog 测试与只读断言覆盖。
- 未跑 `apps/api` 真实 e2e（`.real.e2e-spec.ts`）与数据装配测试。
- 目标 Portal 前端消费契约（`key` 对照、渲染）属于另一仓库范围，未在本任务验证。
