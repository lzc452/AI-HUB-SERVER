/**
 * D02 本地依赖与网关联调探针（只读 + 本地占位写入，不触碰其他项目；纯 ESM JS）。
 *
 * 覆盖：
 * 1. 同一本地 Garage bucket：虚构文件上传 → Head 元数据 → 下载哈希比对 → 复制 → 清理。
 * 2. ClamAV：clean 样本 OK，EICAR 样本 FOUND（经 compose cp 进 ai-hub-local-clamav-1 扫描）。
 * 3. 本地 mock vLLM：/v1 无 Bearer / 错误 Bearer 401；真实 Key 200；上游未收到 Authorization。
 * 4. Dify/外部助手不可用：/internal/analytics/assistant 返回可判定 degraded 降级结果。
 *
 * 复跑：
 *   $env:BASE_URL="http://127.0.0.1:18080"
 *   node scripts/local-evaluation/d02-mock-vllm.mjs   # 另起一个终端保持运行
 *   node scripts/local-evaluation/d02-run.mjs
 *
 * 证据：artifacts/local-evaluation/D02/results.json、probe.log、mock-vllm-capture.json。
 */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
  CopyObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import {
  BASE_URL,
  GARAGE_ENDPOINT,
  GARAGE_BUCKET,
  GARAGE_ACCESS_KEY,
  GARAGE_SECRET_KEY,
  evidenceDir,
  writeJsonEvidence,
  httpJson,
  login,
  mutatingHeaders,
  runCompose,
  runId,
} from "./common.mjs";

const STAGE = "D02";
const RUN_ID = runId();
const PREFIX = `d02t03/${RUN_ID}/`;
const cases = [];
const logLines = [];

function log(line) {
  const stamped = `[${new Date().toISOString()}] ${line}`;
  logLines.push(stamped);
  process.stdout.write(`${stamped}\n`);
}

function check(id, title, ok, details) {
  cases.push({ id, title, status: ok ? "pass" : "fail", details });
  log(`${id} ${ok ? "PASS" : "FAIL"} ${title}`);
}

function sha256(bytes) {
  return createHash("sha256").update(Buffer.from(bytes)).digest("hex");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const RETRYABLE_S3_CODES =
  /ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|TimeoutError|NetworkError|InternalError/i;

/** 有界 S3 请求重试：仅覆盖冷启动期瞬态网络错误，业务响应仍原样返回。 */
async function s3Send(s3, command, attempts = 3) {
  let lastError;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return await s3.send(command);
    } catch (error) {
      lastError = error;
      const code = `${error?.name ?? ""} ${error?.code ?? ""}`;
      if (i < attempts && RETRYABLE_S3_CODES.test(code)) {
        await sleep(500 * i);
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

/** Garage readiness：在预算内轮询 S3 列对象，冷启动未就绪不直接判业务失败。 */
async function waitForGarage(s3, budgetMs = 30_000, intervalMs = 1_000) {
  const deadline = Date.now() + budgetMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      await s3Send(
        s3,
        new ListObjectsV2Command({ Bucket: GARAGE_BUCKET, Prefix: PREFIX }),
      );
      return;
    } catch (error) {
      lastError = error;
      await sleep(intervalMs);
    }
  }
  throw new Error(
    `GARAGE_NOT_READY after ${budgetMs}ms: ${lastError?.message ?? String(lastError)}`,
  );
}

/** API readiness：在预算内轮询 ready 探针，覆盖网关/API 冷启动窗口。 */
async function waitForApi(budgetMs = 30_000, intervalMs = 1_000) {
  const deadline = Date.now() + budgetMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const ready = await httpJson("/internal/health/ready");
      if (ready.status === 200) return;
      lastError = new Error(`API ready status ${ready.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(intervalMs);
  }
  throw new Error(
    `API_NOT_READY after ${budgetMs}ms: ${lastError?.message ?? String(lastError)}`,
  );
}

async function garageRoundTrip() {
  const s3 = new S3Client({
    region: "garage",
    endpoint: GARAGE_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: GARAGE_ACCESS_KEY,
      secretAccessKey: GARAGE_SECRET_KEY,
    },
  });
  await waitForGarage(s3);
  const before = await s3Send(
    s3,
    new ListObjectsV2Command({ Bucket: GARAGE_BUCKET, Prefix: PREFIX }),
  );
  const key = `${PREFIX}clean-sample.txt`;
  const copyKey = `${key}.copy`;
  const bodyText = [
    `D02/T03 local round-trip sample`,
    `runId=${RUN_ID}`,
    "line=1 虚构应用安装包占位内容，不含真实工件",
    "line=2 用于验证 Garage 上传/下载/复制/元数据引用",
  ].join("\n");
  const body = Buffer.from(bodyText, "utf8");

  await s3Send(
    s3,
    new PutObjectCommand({
      Bucket: GARAGE_BUCKET,
      Key: key,
      Body: body,
      ContentType: "text/plain; charset=utf-8",
      Metadata: { runid: RUN_ID, purpose: "d02-roundtrip" },
    }),
  );

  const head = await s3Send(
    s3,
    new HeadObjectCommand({ Bucket: GARAGE_BUCKET, Key: key }),
  );
  const downloaded = await s3Send(
    s3,
    new GetObjectCommand({ Bucket: GARAGE_BUCKET, Key: key }),
  );
  const downloadedBytes = await downloaded.Body.transformToByteArray();
  const downloadHash = sha256(downloadedBytes);
  const localHash = sha256(body);

  await s3Send(
    s3,
    new CopyObjectCommand({
      Bucket: GARAGE_BUCKET,
      CopySource: `${GARAGE_BUCKET}/${key}`,
      Key: copyKey,
      MetadataDirective: "COPY",
    }),
  );
  const copyHead = await s3Send(
    s3,
    new HeadObjectCommand({ Bucket: GARAGE_BUCKET, Key: copyKey }),
  );

  await s3Send(
    s3,
    new DeleteObjectCommand({ Bucket: GARAGE_BUCKET, Key: key }),
  );
  await s3Send(
    s3,
    new DeleteObjectCommand({ Bucket: GARAGE_BUCKET, Key: copyKey }),
  );
  const after = await s3Send(
    s3,
    new ListObjectsV2Command({ Bucket: GARAGE_BUCKET, Prefix: PREFIX }),
  );

  check(
    "D02-S3-01",
    "Garage 上传并可 Head 到大小/ETag/元数据",
    head.ContentLength === body.length && head.ETag !== undefined,
    {
      bucket: GARAGE_BUCKET,
      key,
      contentLength: head.ContentLength,
      etag: head.ETag,
      metadata: head.Metadata,
    },
  );
  check(
    "D02-S3-02",
    "下载字节与本地源文件 SHA256 一致",
    downloadHash === localHash,
    { localHash, downloadHash, bytes: downloadedBytes.length },
  );
  check(
    "D02-S3-03",
    "复制对象可 Head 到元数据引用（大小一致）",
    copyHead.ContentLength === body.length,
    {
      copyKey,
      copyContentLength: copyHead.ContentLength,
      copyEtag: copyHead.ETag,
    },
  );
  check(
    "D02-S3-04",
    "探针对象已清理，前缀下无残留",
    (after.Contents ?? []).length === 0,
    {
      beforeKeys: (before.Contents ?? []).map((item) => item.Key),
      afterKeys: (after.Contents ?? []).map((item) => item.Key),
    },
  );
}

async function scanSample(label, localFile, expectedFound) {
  const containerPath = `/tmp/d02-${label}`;
  const cp = runCompose(["cp", localFile, `clamav:${containerPath}`]);
  if (cp.status !== 0) {
    check(`D02-AV-${label}`, `ClamAV 送入 ${label}`, false, {
      stdout: cp.stdout,
      stderr: cp.stderr,
    });
    return;
  }
  const scan = runCompose([
    "exec",
    "-T",
    "clamav",
    "clamdscan",
    "--stream",
    "--no-summary",
    containerPath,
  ]);
  const text = `${scan.stdout}${scan.stderr}`;
  const found = /FOUND/u.test(text);
  check(
    `D02-AV-${label}`,
    expectedFound ? "EICAR 样本被识别为感染" : "clean 样本判定 OK",
    found === expectedFound,
    { expectedFound, found, exitCode: scan.status, raw: text.trim() },
  );
  runCompose(["exec", "-T", "clamav", "rm", "-f", containerPath]);
}

async function clamavRoundTrip() {
  const dir = evidenceDir(STAGE);
  const cleanPath = join(dir, "scan-samples", "clean.txt");
  const eicarPath = join(dir, "scan-samples", "eicar.txt");
  writeFileSync(
    cleanPath,
    "ai-hub local d02 clean sample 本地虚构内容\n",
    "utf8",
  );
  const eicar =
    "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
  writeFileSync(eicarPath, eicar, "ascii");
  await scanSample("clean", cleanPath, false);
  await scanSample("eicar", eicarPath, true);
}

async function gatewayProbe() {
  await waitForApi();
  const ready = await httpJson("/internal/health/ready");
  check("D02-GW-00", "API ready 探活通过", ready.status === 200, {
    status: ready.status,
    body: ready.body,
  });

  const session = await login("DEMO-SUPER-ADMIN");
  log(`admin session ${session.employeeId} established`);

  const createResult = await httpJson("/internal/model-service/keys", {
    method: "POST",
    headers: mutatingHeaders(session),
    body: JSON.stringify({
      name: `d02-local-mock-${RUN_ID}`,
      rpmLimit: 600,
      tpmLimit: 20_000,
      dailyTokenLimit: 200_000,
    }),
  });

  let apiKey;
  let keyId;
  if (createResult.status === 201) {
    const created = createResult.body;
    apiKey = created.apiKey;
    keyId = created.keyId;
  }
  check(
    "D02-GW-01",
    "控制面创建本地 mock 用途 Key（HMAC 已配置）",
    createResult.status === 201 && apiKey !== undefined,
    { status: createResult.status, body: createResult.body },
  );

  const noAuth = await httpJson("/v1/models");
  check(
    "D02-GW-02",
    "/v1/models 无 Bearer 返回 401 OpenAI 信封",
    noAuth.status === 401 && noAuth.body?.error?.code === "invalid_api_key",
    { status: noAuth.status, body: noAuth.body },
  );

  const bogus = await httpJson("/v1/models", {
    headers: { authorization: "Bearer sk-aihub-bogus0000000000000000000000" },
  });
  check(
    "D02-GW-03",
    "/v1/models 错误 Bearer 返回 401 invalid_api_key",
    bogus.status === 401 && bogus.body?.error?.code === "invalid_api_key",
    { status: bogus.status, body: bogus.body },
  );

  if (apiKey !== undefined) {
    const withKey = await httpJson("/v1/models", {
      headers: { authorization: `Bearer ${apiKey}` },
    });
    const models = withKey.body?.data ?? [];
    check(
      "D02-GW-04",
      "真实 Key 调通 mock 模型列表",
      withKey.status === 200 &&
        models.some((item) => item.id === "mock-local-model"),
      { status: withKey.status, modelIds: models.map((item) => item.id) },
    );

    const chat = await httpJson("/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "mock-local-model",
        messages: [{ role: "user", content: "d02 探针问候" }],
      }),
    });
    const chatBody = chat.body;
    check(
      "D02-GW-05",
      "真实 Key 非流式对话补全 200 并回传 mock 内容",
      chat.status === 200 &&
        (chatBody?.choices?.[0]?.message?.content ?? "").includes("mock vLLM"),
      { status: chat.status, body: chatBody },
    );

    const embeddings = await httpJson("/v1/embeddings", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ model: "mock-local-model", input: ["d02"] }),
    });
    const embeddingBody = embeddings.body;
    check(
      "D02-GW-06",
      "真实 Key 向量化 200 并返回嵌入向量",
      embeddings.status === 200 &&
        (embeddingBody?.data?.[0]?.embedding?.length ?? 0) === 3,
      { status: embeddings.status, body: embeddingBody },
    );
    const capturePath = join(evidenceDir(STAGE), "mock-vllm-capture.json");
    const captured = JSON.parse(readFileSync(capturePath, "utf8"));
    const upstreamCalls = captured.filter(
      (item) =>
        item.path === "/v1/models" ||
        item.path === "/v1/chat/completions" ||
        item.path === "/v1/embeddings",
    );
    check(
      "D02-GW-08",
      "平台 Key 不转发给上游：上游请求均无 Authorization 头",
      upstreamCalls.length >= 3 &&
        upstreamCalls.every(
          (item) => item.authorizationHeaderPresent === false,
        ),
      { upstreamCalls },
    );
  } else {
    for (const id of ["D02-GW-04", "D02-GW-05", "D02-GW-06"]) {
      check(id, "真实 Key 路径（创建未成功，跳过）", false, { skipped: true });
    }
  }

  if (keyId !== undefined) {
    const revoke = await httpJson(`/internal/model-service/keys/${keyId}`, {
      method: "DELETE",
      headers: mutatingHeaders(session),
    });
    check(
      "D02-GW-07",
      "探针 Key 已撤销，不保留可用凭据",
      revoke.status === 200 || revoke.status === 204,
      { status: revoke.status, body: revoke.body },
    );
  }
}

async function assistantDegraded() {
  const session = await login("DEMO-SUPER-ADMIN");
  const result = await httpJson("/internal/analytics/assistant", {
    method: "POST",
    headers: mutatingHeaders(session),
    body: JSON.stringify({
      question: "d02 探针：当前平台应用浏览量如何？",
      context: { metricKey: "platform.application_views" },
    }),
  });
  const body = result.body;
  check(
    "D02-AI-01",
    "Dify/外部助手不可用时返回可判定 degraded 降级结果",
    (result.status === 200 || result.status === 201) &&
      body.status === "degraded" &&
      typeof body.answer === "string",
    { status: result.status, body },
  );
}

async function main() {
  log(`BASE_URL=${BASE_URL} RUN_ID=${RUN_ID}`);
  log(`Garage endpoint=${GARAGE_ENDPOINT} bucket=${GARAGE_BUCKET}`);
  await garageRoundTrip();
  await clamavRoundTrip();
  await gatewayProbe();
  await assistantDegraded();

  const failed = cases.filter((item) => item.status === "fail");
  const exitCode = failed.length === 0 ? 0 : 1;
  const summary = {
    stage: STAGE,
    runId: RUN_ID,
    baseUrl: BASE_URL,
    finishedAt: new Date().toISOString(),
    total: cases.length,
    passed: cases.filter((item) => item.status === "pass").length,
    failed: failed.length,
    exitCode,
    cases,
  };
  writeJsonEvidence(STAGE, "results.json", summary);
  writeFileSync(
    join(evidenceDir(STAGE), "probe.log"),
    `${logLines.join("\n")}\n`,
    "utf8",
  );
  log(`SUMMARY passed=${summary.passed} failed=${summary.failed}`);
  process.exitCode = exitCode;
}

await main().catch((error) => {
  log(`FATAL ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
