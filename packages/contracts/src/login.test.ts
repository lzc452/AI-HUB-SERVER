import { describe, expect, it } from "vitest";
import {
  DINGTALK_SSO_ERROR_CODES,
  LOGIN_ERROR_CODES,
  type ApiErrorResponse,
  type PageResult,
  type ProblemDetails,
} from "./index.js";

function codeValues(constant: Record<string, string>): string[] {
  return Object.values(constant);
}

describe("T-P8-052 登录错误码词表", () => {
  it("LOGIN_ERROR_CODES 固定 6 码，前缀统一且取值唯一", () => {
    const codes = codeValues(LOGIN_ERROR_CODES);
    expect(codes).toHaveLength(6);
    for (const code of codes) {
      expect(code.startsWith("LOGIN_")).toBe(true);
    }
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("DINGTALK_SSO_ERROR_CODES 固定 7 码，前缀统一且取值唯一", () => {
    const codes = codeValues(DINGTALK_SSO_ERROR_CODES);
    expect(codes).toHaveLength(7);
    for (const code of codes) {
      expect(code.startsWith("DINGTALK_SSO_")).toBe(true);
    }
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("两套词表取值不相交，避免错误码串用", () => {
    const login = codeValues(LOGIN_ERROR_CODES);
    const sso = codeValues(DINGTALK_SSO_ERROR_CODES);
    expect(login.some((code) => sso.includes(code))).toBe(false);
  });
});

describe("T-P8-052 错误信封与分页响应形状", () => {
  it("ApiErrorResponse 样本保留 code/message/traceId 与可选 issues", () => {
    const sample: ApiErrorResponse = {
      code: LOGIN_ERROR_CODES.REPLAY_DETECTED,
      message: "nonce already consumed",
      traceId: "trace-052-a",
      issues: [{ code: "REPLAY_DETECTED", message: "nonce reused" }],
    };

    expect(sample.code).toBe("LOGIN_REPLAY_DETECTED");
    expect(sample.message).toBe("nonce already consumed");
    expect(sample.traceId).toBe("trace-052-a");
    expect(sample.issues).toHaveLength(1);
    expect(sample.issues?.[0]?.code).toBe("REPLAY_DETECTED");
  });

  it("ProblemDetails 样本保留 status/code/traceId 与字段错误映射", () => {
    const sample: ProblemDetails = {
      type: "about:blank",
      title: "Bad Request",
      status: 400,
      code: "DRAFT_VALIDATION_FAILED",
      traceId: "trace-052-b",
      fieldErrors: { summary: ["长度不足"] },
    };

    expect(sample.status).toBe(400);
    expect(sample.code).toBe("DRAFT_VALIDATION_FAILED");
    expect(sample.traceId).toBe("trace-052-b");
    expect(sample.fieldErrors?.summary).toEqual(["长度不足"]);
  });

  it("PageResult 样本保留 items/page/pageSize/total 分页信封", () => {
    const sample: PageResult<{ id: string }> = {
      items: [{ id: "a" }],
      page: 1,
      pageSize: 20,
      total: 1,
    };

    expect(sample.items).toHaveLength(1);
    expect(sample.page).toBe(1);
    expect(sample.pageSize).toBe(20);
    expect(sample.total).toBe(1);
  });
});
