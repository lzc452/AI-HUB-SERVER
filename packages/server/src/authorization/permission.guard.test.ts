import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { Reflector } from "@nestjs/core";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { PERMISSIONS, type ActorContext } from "@ai-hub/contracts";
import {
  AUTHORIZATION_METADATA_KEY,
  type AuthorizedRequest,
} from "./authorization.decorator.js";
import { PermissionGuard } from "./permission.guard.js";

const actor: ActorContext = {
  employeeId: "E001",
  roleCodes: ["employee"],
  permissions: [PERMISSIONS.CATALOG_READ],
  departmentIds: ["dept-a"],
  primaryDepartmentId: "dept-a",
  sessionId: "session-1",
};

const context = (
  request: AuthorizedRequest & Record<string, unknown>,
  metadata: unknown,
) => {
  class Handler {}
  class Controller {}
  Reflect.defineMetadata(AUTHORIZATION_METADATA_KEY, metadata, Handler);
  return {
    request,
    getHandler: () => Handler,
    getClass: () => Controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as never;
};

function responseMessage(error: unknown): string {
  if (!(error instanceof UnauthorizedException)) {
    throw new Error(`期望 UnauthorizedException，实际 ${String(error)}`);
  }
  const response = error.getResponse();
  if (typeof response === "object" && response !== null) {
    const message = (response as { message?: unknown }).message;
    return typeof message === "string" ? message : "UNEXPECTED_SHAPE";
  }
  return typeof response === "string" ? response : "UNEXPECTED_SHAPE";
}

async function rejectCode(
  guard: PermissionGuard,
  request: AuthorizedRequest & Record<string, unknown>,
  metadata: unknown,
  code: string,
): Promise<void> {
  let error: unknown;
  try {
    await guard.canActivate(context(request, metadata));
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(UnauthorizedException);
  expect(responseMessage(error)).toBe(code);
}

describe("PermissionGuard", () => {
  const identity = {
    getActorContext: async () => actor,
  };

  it("rejects protected routes without identity headers", async () => {
    const guard = new PermissionGuard(new Reflector(), identity as never);
    await expect(
      guard.canActivate(context({}, { authenticated: true })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("hydrates the actor and enforces all required permissions", async () => {
    const guard = new PermissionGuard(new Reflector(), identity as never);
    const request: AuthorizedRequest & Record<string, unknown> = {
      headers: { "x-employee-id": "E001", "x-session-id": "session-1" },
    };
    const allowed = await guard.canActivate(
      context(request, { allOf: [PERMISSIONS.CATALOG_READ] }),
    );
    expect(allowed).toBe(true);
    expect(request.actor).toEqual(actor);

    await expect(
      guard.canActivate(
        context(request, { allOf: [PERMISSIONS.APPLICATION_READ] }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("allows explicitly public routes without identity", async () => {
    const guard = new PermissionGuard(new Reflector(), undefined);
    await expect(
      guard.canActivate(context({}, { public: true })),
    ).resolves.toBe(true);
  });

  it("allows optional-auth routes without identity and leaves actor unset", async () => {
    const guard = new PermissionGuard(new Reflector(), identity as never);
    const request: AuthorizedRequest & Record<string, unknown> = {};
    const allowed = await guard.canActivate(
      context(request, { optionalAuth: true }),
    );
    expect(allowed).toBe(true);
    expect(request.actor).toBeUndefined();
  });

  it("validates credentials on optional-auth routes when present", async () => {
    const guard = new PermissionGuard(new Reflector(), identity as never);
    const request: AuthorizedRequest & Record<string, unknown> = {
      headers: { "x-employee-id": "E001", "x-session-id": "session-1" },
    };
    const allowed = await guard.canActivate(
      context(request, { optionalAuth: true }),
    );
    expect(allowed).toBe(true);
    expect(request.actor).toEqual(actor);
  });

  it("rejects invalid credentials on optional-auth routes with 401", async () => {
    const failingIdentity = {
      getActorContext: async () => {
        throw new Error("SESSION_INVALID");
      },
    };
    const guard = new PermissionGuard(
      new Reflector(),
      failingIdentity as never,
    );
    await expect(
      guard.canActivate(
        context(
          { headers: { "x-employee-id": "E001", "x-session-id": "stale" } },
          { optionalAuth: true },
        ),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("denies endpoints without explicit authorization metadata", async () => {
    const guard = new PermissionGuard(new Reflector(), identity as never);
    await expect(
      guard.canActivate(context({}, undefined)),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("401 缺凭据分支：受保护路由未携带 employeeId/sessionId 抛 CREDENTIALS_REQUIRED", async () => {
    const guard = new PermissionGuard(new Reflector(), identity as never);
    await rejectCode(
      guard,
      {},
      { authenticated: true },
      "IDENTITY_CREDENTIALS_REQUIRED",
    );
  });

  it("401 身份服务未注入分支：凭据齐全但 identity 缺失抛 SERVICE_UNAVAILABLE", async () => {
    const guard = new PermissionGuard(new Reflector(), undefined);
    await rejectCode(
      guard,
      { headers: { "x-employee-id": "E001", "x-session-id": "session-1" } },
      { authenticated: true },
      "IDENTITY_SERVICE_UNAVAILABLE",
    );
  });

  it("401 会话校验失败分支：Error reason 原样透传为 SESSION_INVALID", async () => {
    const failingIdentity = {
      getActorContext: async () => {
        throw new Error("SESSION_INVALID");
      },
    };
    const guard = new PermissionGuard(
      new Reflector(),
      failingIdentity as never,
    );
    await rejectCode(
      guard,
      { headers: { "x-employee-id": "E001", "x-session-id": "stale" } },
      { authenticated: true },
      "SESSION_INVALID",
    );
  });

  it("401 非 Error 抛出回落兜底码 SESSION_INVALID，不泄露内部细节", async () => {
    const brokenIdentity = {
      getActorContext: async () => {
        throw "plain-throw";
      },
    };
    const guard = new PermissionGuard(new Reflector(), brokenIdentity as never);
    await rejectCode(
      guard,
      { headers: { "x-employee-id": "E001", "x-session-id": "stale" } },
      { authenticated: true },
      "SESSION_INVALID",
    );
  });
});
