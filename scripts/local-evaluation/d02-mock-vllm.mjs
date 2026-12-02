/**
 * 本地 mock vLLM（OpenAI 兼容）上游，仅用于 D02 联调（纯 ESM JS）。
 *
 * - 监听 127.0.0.1:MOCK_VLLM_PORT（默认 13900），不连任何真实推理服务。
 * - 记录每次入站请求：是否携带 Authorization（验证网关不把平台 Key 转发给上游）、
 *   content-type、x-request-id、请求体摘要。
 * - 响应标准 OpenAI 结构：GET /v1/models、POST /v1/chat/completions、POST /v1/embeddings。
 *
 * 复跑：`node scripts/local-evaluation/d02-mock-vllm.mjs`
 * 环境覆盖：MOCK_VLLM_PORT、MOCK_VLLM_CAPTURE（证据 JSON 路径）。
 */
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { evidenceDir } from "./common.mjs";

const PORT = Number(process.env.MOCK_VLLM_PORT ?? 13900);
const CAPTURE_PATH =
  process.env.MOCK_VLLM_CAPTURE ??
  `${evidenceDir("D02")}/mock-vllm-capture.json`;

const records = existsSync(CAPTURE_PATH)
  ? JSON.parse(readFileSync(CAPTURE_PATH, "utf8"))
  : [];

function persist() {
  writeFileSync(CAPTURE_PATH, `${JSON.stringify(records, null, 2)}\n`, "utf8");
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function bodySummary(raw) {
  if (raw.length === 0) return {};
  try {
    const body = JSON.parse(raw);
    return {
      model: body.model,
      stream: body.stream,
      messageCount: Array.isArray(body.messages)
        ? body.messages.length
        : undefined,
      inputType: Array.isArray(body.input) ? "array" : typeof body.input,
    };
  } catch {
    return { rawLength: raw.length };
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(payload));
}

const server = createServer(async (request, response) => {
  const method = request.method ?? "GET";
  const path = (request.url ?? "/").split("?", 1)[0] ?? "/";
  const raw = ["POST", "PUT", "PATCH"].includes(method)
    ? await readBody(request)
    : "";
  const auth = request.headers.authorization;
  records.push({
    t: new Date().toISOString(),
    method,
    path,
    authorizationHeaderPresent: auth !== undefined && auth !== "",
    authorizationScheme:
      typeof auth === "string" && /^\s*Bearer\s+/iu.test(auth)
        ? "Bearer"
        : auth === undefined || auth === ""
          ? null
          : "other",
    contentType:
      typeof request.headers["content-type"] === "string"
        ? request.headers["content-type"]
        : null,
    xRequestId:
      typeof request.headers["x-request-id"] === "string"
        ? request.headers["x-request-id"]
        : null,
    bodySummary: bodySummary(raw),
  });
  persist();

  if (path === "/v1/models" && method === "GET") {
    sendJson(response, 200, {
      object: "list",
      data: [
        {
          id: "mock-local-model",
          object: "model",
          created: 1735689600,
          owned_by: "ai-hub-local-mock",
        },
      ],
    });
    return;
  }

  if (path === "/v1/chat/completions" && method === "POST") {
    let messages = [];
    try {
      messages = JSON.parse(raw).messages ?? [];
    } catch {
      messages = [];
    }
    const last = messages[messages.length - 1]?.content;
    sendJson(response, 200, {
      id: `chatcmpl-${randomUUID()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: "mock-local-model",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: `[mock vLLM] echo: ${typeof last === "string" ? last : "(no content)"}`,
          },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 3, completion_tokens: 7, total_tokens: 10 },
    });
    return;
  }

  if (path === "/v1/embeddings" && method === "POST") {
    sendJson(response, 200, {
      object: "list",
      data: [{ index: 0, object: "embedding", embedding: [0.1, 0.2, 0.3] }],
      model: "mock-local-model",
      usage: { prompt_tokens: 1, total_tokens: 1 },
    });
    return;
  }

  sendJson(response, 404, {
    error: { message: `mock 未实现 ${method} ${path}` },
  });
});

server.listen(PORT, "127.0.0.1", () => {
  process.stdout.write(
    `[mock-vllm] listening on http://127.0.0.1:${PORT} capture=${CAPTURE_PATH}\n`,
  );
});

process.on("SIGTERM", () => server.close(() => process.exit(0)));
process.on("SIGINT", () => server.close(() => process.exit(0)));
