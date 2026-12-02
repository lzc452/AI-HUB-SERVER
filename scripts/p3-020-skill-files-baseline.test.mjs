import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const CONTROLLER = read("packages/server/src/portal/portal.controller.ts");
const SERVICE = read("packages/server/src/portal/portal.service.ts");
const REPOSITORY = read("packages/server/src/portal/portal.repository.ts");
const DTO = read("packages/server/src/portal/portal.dto.ts");
const SERVICE_TEST = read("packages/server/src/portal/portal.service.test.ts");
const CONTROLLER_TEST = read(
  "packages/server/src/portal/portal.controller.test.ts",
);
const E2E = read("apps/api/test/portal-anonymous.e2e-spec.ts");

const ROUTE_RE = /\n  @(?:Get|Post|Put|Patch|Delete)\(/;
const METHOD_RE = /\n  (?:async )?[a-zA-Z_]+\(/;

function methodBlock(source, marker, nextRe = ROUTE_RE) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `未找到方法块 ${marker}`);
  const rest = source.slice(start + marker.length);
  const m = nextRe.exec(rest);
  return m
    ? source.slice(start, start + marker.length + m.index)
    : source.slice(start);
}

test("文件树两个公开路由均匿名放行并以 null actor 委托服务", () => {
  const routes = [
    {
      route: "skills/:ownerEmployeeId/:slug/files",
      service: "skillFiles",
    },
    {
      route: "skills/:ownerEmployeeId/:slug/file",
      service: "skillFilePreview",
    },
  ];
  for (const { route, service } of routes) {
    const block = methodBlock(CONTROLLER, `@Get("${route}")`);
    assert.ok(block.includes("@OptionalAuth()"), `${route} 缺少匿名装饰器`);
    assert.ok(
      block.includes("@CurrentActorOrNull()"),
      `${route} 缺少 null actor 装配`,
    );
    assert.ok(block.includes(`this.portal.${service}(`), `${route} 未委托服务`);
    assert.ok(
      block.includes("actor ?? null"),
      `${route} 未以匿名 null actor 调用`,
    );
    assert.ok(
      !block.includes("@Authenticated()") &&
        !block.includes("@RequiresPermissions"),
      `${route} 不应挂认证/权限守卫`,
    );
  }
});

test("路径穿越/空路径在服务层拦截，非法路径归 400", () => {
  assert.ok(SERVICE.includes("PORTAL_FILE_PATH_INVALID"));
  assert.ok(SERVICE.includes("/[\\\\/\\0]/"));
  assert.ok(SERVICE.includes('path === ".."'));
  assert.ok(SERVICE.includes('path === "."'));
  assert.ok(SERVICE.includes('path.startsWith("..")'));
  assert.ok(DTO.includes("PortalSkillFilesQueryDto"));
  assert.ok(DTO.includes("PortalSkillFileQueryDto"));
  assert.ok(!DTO.includes("namespace?"), "无 namespace 列证据，不应登记该参数");
});

test("清单与预览仓储读取版本/文件表，沿用可见性与当前版本兜底", () => {
  assert.ok(REPOSITORY.includes("portal_skill_versions"));
  assert.ok(REPOSITORY.includes("portal_skill_files"));
  assert.ok(REPOSITORY.includes("v.skill_version_id = s.current_version_id"));
  assert.ok(REPOSITORY.includes("v.version = ${versionLabel}"));
  assert.ok(REPOSITORY.includes("f.name = ${path}"));
  assert.ok(REPOSITORY.includes('storage_key as "storageKey"'));
  assert.ok(REPOSITORY.includes("f.sha256"));
  assert.ok(REPOSITORY.includes("f.size_bytes"));
  assert.ok(
    REPOSITORY.includes("s.status = 'published' or s.owner_employee_id"),
    "清单/预览未复用资源可见性条件",
  );
});

test("预览文本/二进制回退、大小上限与扫描门禁，不触达写链路", () => {
  assert.ok(SERVICE.includes("PREVIEW_TEXT_MAX_BYTES"));
  assert.ok(SERVICE.includes("isSkillFileText"));
  assert.ok(SERVICE.includes('scanStatus !== "passed"'));
  assert.ok(SERVICE.includes("this.objectStorage.get(file.storageKey)"));
  assert.ok(SERVICE.includes("PORTAL_FILE_CONTENT_UNAVAILABLE"));
  const filesMethod = methodBlock(SERVICE, "async skillFiles(", METHOD_RE);
  const previewMethod = methodBlock(
    SERVICE,
    "async skillFilePreview(",
    METHOD_RE,
  );
  for (const writeCall of [
    "createFavorite",
    "removeFavorite",
    "recordBehavior",
    "recordDownload",
    "voteHunt",
    "createComment",
  ]) {
    assert.ok(
      !filesMethod.includes(writeCall) && !previewMethod.includes(writeCall),
      `文件读方法不应调用 ${writeCall}`,
    );
  }
});

test("定向测试覆盖清单/预览/空态/404/非法路径/二进制/超限/未通过扫描", () => {
  assert.ok(SERVICE_TEST.includes("匿名清单按 owner/slug/version 透传"));
  assert.ok(SERVICE_TEST.includes("空树返回空集合"));
  assert.ok(SERVICE_TEST.includes("二进制文件不读存储"));
  assert.ok(SERVICE_TEST.includes("超上限文本截断"));
  assert.ok(SERVICE_TEST.includes("路径穿越/分隔符/空路径拒绝"));
  assert.ok(SERVICE_TEST.includes("文件不存在或不可见抛 NOT_FOUND"));
  assert.ok(SERVICE_TEST.includes("扫描未通过的文件不读存储"));
  assert.ok(CONTROLLER_TEST.includes("文件清单匿名以 null actor 透传"));
  assert.ok(CONTROLLER_TEST.includes("文件预览匿名透传 path"));
  assert.ok(CONTROLLER_TEST.includes("文件 NOT_FOUND 包装为 404"));
  assert.ok(CONTROLLER_TEST.includes("非法文件路径包装为 400"));
  assert.ok(E2E.includes("匿名读取技能文件树清单"));
  assert.ok(E2E.includes("匿名读取单文件 Markdown 预览"));
  assert.ok(E2E.includes("文件不存在返回 404"));
  assert.ok(E2E.includes("路径穿越非法路径返回 400"));
});
