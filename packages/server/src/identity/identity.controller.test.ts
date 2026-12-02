import { describe, expect, it } from "vitest";

import type { ActorContext } from "@ai-hub/contracts";
import { IdentityController } from "./identity.controller.js";
import type { IdentityService } from "./identity.service.js";

function createController() {
  return new IdentityController({} as unknown as IdentityService);
}

describe("IdentityController /actor 会话轮廓投影", () => {
  const extraInternal = {
    passwordHash: "secret-hash",
    status: "active",
    email: "hidden@example.com",
    employeeNumber: "EMP-001",
  };

  it("只回传白名单七字段，剥离内部附加字段", () => {
    const actor = {
      employeeId: "E001",
      displayName: "Ada",
      roleCodes: ["employee"],
      permissions: ["catalog.read"],
      departmentIds: ["dept-a"],
      primaryDepartmentId: "dept-a",
      sessionId: "session-1",
      ...extraInternal,
    } as unknown as ActorContext;

    const result = createController().getActor(actor);

    expect(result).toEqual({
      employeeId: "E001",
      displayName: "Ada",
      roleCodes: ["employee"],
      permissions: ["catalog.read"],
      departmentIds: ["dept-a"],
      primaryDepartmentId: "dept-a",
      sessionId: "session-1",
    });
    for (const field of Object.keys(extraInternal)) {
      expect(result).not.toHaveProperty(field);
    }
  });

  it("拷贝角色/权限/部门数组，不把内部 actor 引用直接暴露到响应边界", () => {
    const actor = {
      employeeId: "E001",
      roleCodes: ["employee"],
      permissions: [],
      departmentIds: ["dept-a"],
      primaryDepartmentId: "dept-a",
      sessionId: "session-1",
    } as unknown as ActorContext;

    const result = createController().getActor(actor);

    expect(result.roleCodes).not.toBe(actor.roleCodes);
    expect(result.permissions).not.toBe(actor.permissions);
    expect(result.departmentIds).not.toBe(actor.departmentIds);
  });

  it("permissions 缺省时不额外补字段，保持契约可选", () => {
    const actor = {
      employeeId: "E001",
      displayName: "Ada",
      roleCodes: ["employee"],
      departmentIds: ["dept-a"],
      primaryDepartmentId: "dept-a",
      sessionId: "session-1",
    } as unknown as ActorContext;

    const result = createController().getActor(actor);

    expect(result).not.toHaveProperty("permissions");
    expect(result).toEqual({
      employeeId: "E001",
      displayName: "Ada",
      roleCodes: ["employee"],
      departmentIds: ["dept-a"],
      primaryDepartmentId: "dept-a",
      sessionId: "session-1",
    });
  });
});
