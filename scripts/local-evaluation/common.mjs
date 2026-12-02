/**
 * D02 / T03 本地联调探针共享模块（纯 ESM JS，无 TS 语法）。
 *
 * 只操作 ai-hub-local 专用本地资源：回环 PG、本地 Garage、本地 mock vLLM。
 * 不读取真实 .env / 生产密钥；所有凭据均为本地占位值，可被环境变量覆盖。
 *
 * 入口约定：
 * - BASE_URL 默认 http://127.0.0.1:8080（兼容旧文档口径）；本地实际入口由
 *   运行时通过环境变量覆盖为 http://127.0.0.1:18080（gateway 容器映射）。
 *   证据报告以实测覆盖后的地址为准，不宣称 8080 通过。
 */
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { Client } from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(__dirname, "..", "..");

export const BASE_URL = (
  process.env.BASE_URL ?? "http://127.0.0.1:8080"
).replace(/\/+$/u, "");
export const DB_URL =
  process.env.DATABASE_URL ??
  "postgres://ai_hub:ai_hub_local_only@127.0.0.1:15432/ai_hub";

export const GARAGE_ENDPOINT =
  process.env.GARAGE_ENDPOINT ?? "http://127.0.0.1:3900";
export const GARAGE_BUCKET = process.env.GARAGE_BUCKET ?? "ai-hub";
export const GARAGE_ACCESS_KEY =
  process.env.GARAGE_ACCESS_KEY ?? "GKAIHUBLOCALDEVELOPMENT000000";
export const GARAGE_SECRET_KEY =
  process.env.GARAGE_SECRET_KEY ??
  "ai-hub-local-secret-key-replace-before-shared-use";

export const WORKER_METRICS_URL =
  process.env.WORKER_METRICS_URL ?? "http://127.0.0.1:9464";

/** 本地演示账号（仅本地，虚构；口令为占位演示值）。 */
export const DEMO_ACCOUNTS = {
  "DEMO-SUPER-ADMIN":
    process.env.DEMO_ADMIN_PASSWORD ?? "Demo-SuperAdmin-2026!",
  "DEMO-EMPLOYEE": process.env.DEMO_EMPLOYEE_PASSWORD ?? "Demo-Employee-2026!",
};

export const COMPOSE_PLUGIN =
  process.env.COMPOSE_PLUGIN ??
  "C:\\Program Files\\Rancher Desktop\\resources\\resources\\win32\\docker-cli-plugins\\docker-compose.exe";
export const COMPOSE_PROJECT = "ai-hub-local";
export const COMPOSE_FILES = [
  "compose.yaml",
  "compose.dev.yaml",
  "compose.local-gateway.yaml",
];

export function composeArgs(...extra) {
  return [
    "-H",
    "npipe:////./pipe/docker_engine",
    "-p",
    COMPOSE_PROJECT,
    ...COMPOSE_FILES.flatMap((file) => ["-f", file]),
    ...extra,
  ];
}

export function runCompose(args, options = {}) {
  const result = spawnSync(COMPOSE_PLUGIN, composeArgs(...args), {
    cwd: options.cwd ?? REPO_ROOT,
    encoding: options.encoding ?? "utf8",
  });
  return {
    status: result.status ?? 1,
    stdout: typeof result.stdout === "string" ? result.stdout : "",
    stderr: typeof result.stderr === "string" ? result.stderr : "",
  };
}

export function evidenceDir(stage) {
  const dir = join(REPO_ROOT, "artifacts", "local-evaluation", stage);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeEvidence(stage, name, content) {
  const dir = evidenceDir(stage);
  const path = join(dir, name);
  writeFileSync(path, content, "utf8");
  return path;
}

export function writeJsonEvidence(stage, name, value) {
  return writeEvidence(stage, name, `${JSON.stringify(value, null, 2)}\n`);
}

function parseSetCookie(headers) {
  const cookies = {};
  for (const line of headers.getSetCookie()) {
    const pair = line.split(";", 1)[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq > 0) {
      cookies[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
    }
  }
  return cookies;
}

function cookieHeader(cookies) {
  return Object.entries(cookies)
    .map(([key, value]) => `${key}=${value}`)
    .join("; ");
}

/**
 * @typedef {Object} ProbeResponse
 * @property {number} status
 * @property {Headers} headers
 * @property {unknown} body
 * @property {string} rawText
 * @property {Record<string,string>} setCookies
 */

const RETRYABLE_STATUS = new Set([502, 503, 504]);
const RETRYABLE_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "ETIMEDOUT",
  "EAI_AGAIN",
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 通用 fetch 包装：不抛 HTTP 错误，返回状态码与解析后 JSON / 原始文本。
 * 仅对网关冷启动期的瞬态网络错误与 502/503/504 做有界重试（默认 3 次、
 * 退避 500ms/次）；业务状态码与断言口径不变，调用方仍按实际 status 判定。
 */
export async function httpJson(path, init = {}, options = {}) {
  const attempts = options.attempts ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const url = path.startsWith("http") ? path : `${BASE_URL}${path}`;
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { ...init, redirect: "manual" });
      if (RETRYABLE_STATUS.has(response.status) && attempt < attempts) {
        await sleep(retryDelayMs * attempt);
        continue;
      }
      const rawText = await response.text();
      let body = null;
      if (rawText.length > 0) {
        try {
          body = JSON.parse(rawText);
        } catch {
          body = rawText;
        }
      }
      return {
        status: response.status,
        headers: response.headers,
        body,
        rawText,
        setCookies: parseSetCookie(response.headers),
      };
    } catch (error) {
      lastError = error;
      const code = error?.cause?.code ?? error?.code;
      const retryable = RETRYABLE_NETWORK_CODES.has(code);
      if (retryable && attempt < attempts) {
        await sleep(retryDelayMs * attempt);
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

/**
 * @typedef {Object} Session
 * @property {string} employeeId
 * @property {string} sessionId
 * @property {Record<string,string>} cookies
 * @property {string|undefined} csrfToken
 */

const encodeBase64Url = (value) =>
  Buffer.from(
    value instanceof Uint8Array ? value : new Uint8Array(value),
  ).toString("base64url");

/**
 * 挑战 → AES-GCM 信封 → 口令登录。复用 v1-runtime-smoke.mts 的既有协议，
 * 会话凭据通过 x-employee-id / x-session-id 头携带（Cookie 桥接为辅）。
 * @returns {Promise<Session>}
 */
export async function login(employeeId) {
  const challenge = await httpJson("/internal/identity/login/challenge");
  if (challenge.status !== 200) {
    throw new Error(
      `LOGIN_CHALLENGE_${challenge.status}: ${challenge.rawText}`,
    );
  }
  const challengeBody = challenge.body;
  const cookies = { ...challenge.setCookies };

  const aesKey = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "wrapKey"],
  );
  const rsaKey = await crypto.subtle.importKey(
    "jwk",
    challengeBody.jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["wrapKey"],
  );
  const aad = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(challengeBody.keyId + challengeBody.nonce),
    ),
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedPayload = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    aesKey,
    new TextEncoder().encode(
      JSON.stringify({
        employeeId,
        password: DEMO_ACCOUNTS[employeeId],
        deviceLabel: "d02-t03-probe",
      }),
    ),
  );
  const wrappedKey = await crypto.subtle.wrapKey("raw", aesKey, rsaKey, {
    name: "RSA-OAEP",
  });

  const passwordResult = await httpJson("/internal/identity/login/password", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: cookieHeader(cookies),
      origin: BASE_URL,
      "x-csrf-token": cookies["csrf_token"] ?? "",
      "x-request-nonce": newNonce(),
      "x-request-timestamp": new Date().toISOString(),
    },
    body: JSON.stringify({
      employeeId,
      envelope: {
        encryptedPayload: encodeBase64Url(encryptedPayload),
        wrappedKey: encodeBase64Url(wrappedKey),
        iv: encodeBase64Url(iv),
        aad: encodeBase64Url(aad),
        keyId: challengeBody.keyId,
        nonce: challengeBody.nonce,
      },
    }),
  });
  if (passwordResult.status !== 201) {
    throw new Error(
      `LOGIN_${employeeId}_${passwordResult.status}: ${passwordResult.rawText}`,
    );
  }
  Object.assign(cookies, passwordResult.setCookies);
  const actor = passwordResult.body.actor;
  return {
    employeeId,
    sessionId: actor.sessionId,
    cookies,
    csrfToken: cookies["csrf_token"],
  };
}

export function newNonce() {
  return randomBytes(18).toString("base64url");
}

/** 会话写操作所需的 Origin / CSRF / 重放头；可单独覆盖任一头部做负向断言。 */
export function mutatingHeaders(session, overrides = {}) {
  const headers = {
    "content-type": "application/json",
    origin: BASE_URL,
    cookie: cookieHeader(session.cookies),
    "x-employee-id": session.employeeId,
    "x-session-id": session.sessionId,
  };
  if (session.csrfToken !== undefined) {
    headers["x-csrf-token"] = session.csrfToken;
  }
  headers["x-request-nonce"] = newNonce();
  headers["x-request-timestamp"] = new Date().toISOString();
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete headers[key];
    else headers[key] = value;
  }
  return headers;
}

export async function dbQuery(sql, params = []) {
  const client = new Client({ connectionString: DB_URL });
  try {
    await client.connect();
    const result = await client.query(sql, params);
    return result.rows;
  } finally {
    await client.end().catch(() => undefined);
  }
}

export function runId() {
  return `d02t03-${randomUUID().slice(0, 8)}`;
}
