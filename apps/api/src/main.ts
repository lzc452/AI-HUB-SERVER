import { existsSync } from "node:fs";
import "reflect-metadata";

// 本地开发时加载根目录 .env；生产环境由 Docker Compose 注入，.env 不存在则跳过
const envPath = "../../.env";
const processWithEnvLoader = process as typeof process & {
  loadEnvFile?: (path?: string) => void;
};
if (existsSync(envPath)) processWithEnvLoader.loadEnvFile?.(envPath);

import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import helmet from "helmet";
import { parseRuntimeConfig } from "@ai-hub/config";
import { createDatabase } from "@ai-hub/database";
import {
  createApplicationLogger,
  createHttpLogger,
  createOutboxCountCollector,
  ObservabilityMetrics,
  PinoNestLogger,
  KyselyReplayNonceRepository,
  createProductionSecurityMiddleware,
  createIdentityCookieBridge,
  createRateLimitMiddleware,
  ArtifactPipeline,
  ClamAvMalwareScanner,
  DiskObjectStorage,
  GarageObjectStorage,
  LlmGatewayMetrics,
  KyselyModelServiceKeyRepository,
  KyselyLlmUsageRepository,
  Ed25519ArtifactSigner,
  businessDayStart,
  type ReadableObjectStoragePort,
} from "@ai-hub/server";

import { ApiModule } from "./api.module.js";
import { configureApiBodyParsers } from "./body-parser.js";
import { configureSwagger, shouldEnableApiDocs } from "./swagger.js";

async function bootstrap() {
  const config = parseRuntimeConfig(process.env);
  const logger = createApplicationLogger(config.logLevel);
  const database = createDatabase(config.databaseUrl);
  const replayDatabase = database;
  // M5：LLM 网关指标（PRD 11.1）。两个采集型 gauge（活跃 Key 数、当日配额临界 Key 数）
  // 由仓储直接查库，LlmGatewayMetrics 内部带 30s TTL 缓存，不会每次抓取都打库。
  const llmGatewayMetrics = new LlmGatewayMetrics({
    collectActiveKeyCount: () =>
      new KyselyModelServiceKeyRepository(database).countActiveKeys(),
    collectQuotaCriticalKeyCount: () =>
      new KyselyLlmUsageRepository(database).countKeysNearDailyLimit({
        since: businessDayStart(new Date()),
      }),
  });
  const metrics = new ObservabilityMetrics({
    collectOutboxCounts: createOutboxCountCollector(database),
    // 网关 registry 与平台 registry 一起输出到 /internal/metrics，保持单一抓取端点
    extraRegistries: [llmGatewayMetrics.registry],
  });
  const identityOptions: {
    loginEncryptionPrivateKey?: string;
    dingtalkSso?: {
      clientId: string;
      clientSecret: string;
      corpId: string;
      redirectUri: string;
    };
  } = {};
  if (config.loginEncryptionPrivateKey !== undefined) {
    identityOptions.loginEncryptionPrivateKey =
      config.loginEncryptionPrivateKey;
  }
  if (
    config.dingtalkSsoEnabled &&
    config.dingtalkClientId !== undefined &&
    config.dingtalkClientSecret !== undefined &&
    config.dingtalkCorpId !== undefined &&
    config.dingtalkRedirectUri !== undefined
  ) {
    identityOptions.dingtalkSso = {
      clientId: config.dingtalkClientId,
      clientSecret: config.dingtalkClientSecret,
      corpId: config.dingtalkCorpId,
      redirectUri: config.dingtalkRedirectUri,
    };
  }

  const artifactStorage: ReadableObjectStoragePort | undefined =
    config.artifactUploadEnabled
      ? config.objectStorageDriver === "garage"
        ? new GarageObjectStorage(config.objectStorageBucket, {
            endpoint: config.objectStorageEndpoint as string,
            region: config.objectStorageRegion,
            accessKeyId: config.objectStorageAccessKey as string,
            secretAccessKey: config.objectStorageSecretKey as string,
            forcePathStyle: config.objectStorageForcePathStyle,
          })
        : new DiskObjectStorage(config.storageDirectory)
      : undefined;

  // 安全：生产环境开启 artifact 上传时必须配置签名密钥对。runtime-config 已保证
  // 这种情况下 publicKey/privateKey 非空；开发环境保持 acceptInDevelopment 放行。
  if (config.nodeEnv === "production" && config.artifactUploadEnabled) {
    if (
      config.artifactSigningPublicKey === undefined ||
      config.artifactSigningPrivateKey === undefined
    ) {
      // 理论上 runtime-config 已在更早阶段抛错，这里双保险，避免静默失败。
      throw new Error(
        "ARTIFACT_UPLOAD_ENABLED=true in production but signing keys missing",
      );
    }
  }

  const app = await NestFactory.create<NestExpressApplication>(
    ApiModule.register(
      database,
      { logger, metrics },
      artifactStorage === undefined
        ? undefined
        : createArtifactVerification({
            storage: artifactStorage,
            acceptInDevelopment: config.nodeEnv !== "production",
            scanner: new ClamAvMalwareScanner(
              config.clamavHost,
              config.clamavPort,
              config.clamavTimeoutMs,
            ),
            publicKeyPem: config.artifactSigningPublicKey,
            privateKeyPem: config.artifactSigningPrivateKey,
          }),
      identityOptions,
      config.objectStorageDriver === "disk" && config.artifactUploadEnabled
        ? config.storageDirectory
        : undefined,
      config.artifactMaxSizeBytes,
      artifactStorage,
      // 内网 Web 交付 URL 白名单（规格 §11.3），由 WEB_TARGET_ALLOWLIST 配置。
      config.webTargetAllowlist,
      // 模型服务控制面（PRD 8.1）：Key 生命周期与配额上限；HMAC 密钥缺失时
      // 创建/轮换会返回明确的领域错误，其余操作仍可用（便于误配置时先禁用/清理）。
      // 模型服务（控制面 PRD 8.1 + 网关面 PRD 8.2）：Key 生命周期、配额上限与上游地址。
      // HMAC 密钥缺失时创建/轮换与 /v1 会返回明确错误，控制面其余操作仍可用；
      // 上游地址缺失时 /v1 返回 503 gateway_not_configured。
      {
        hmacSecret: config.llmGatewayHmacSecret,
        hmacSecretPrevious: config.llmGatewayHmacSecretPrevious,
        maxRpm: config.llmMaxRpm,
        maxTpm: config.llmMaxTpm,
        maxDailyTokens: config.llmMaxDailyTokens,
        maxKeysPerUser: config.llmMaxKeysPerUser,
        upstreamBaseUrl: config.llmGatewayUpstreamBaseUrl,
        upstreamTimeoutMs: config.llmUpstreamTimeoutMs,
        firstTokenTimeoutMs: config.llmUpstreamFirstTokenTimeoutMs,
        quotaDefaults: {
          rpm: config.llmDefaultRpm,
          tpm: config.llmDefaultTpm,
          dailyTokens: config.llmDefaultDailyTokens,
        },
        // 灰度/回滚总开关（PRD 649）：默认 true，运维置 false 即关停 /v1 与新建凭据
        enabled: config.llmGatewayEnabled,
        metrics: llmGatewayMetrics,
        // 台账写失败等旁路问题走平台统一 logger，避免静默丢账
        logger,
      },
    ),
    { logger: new PinoNestLogger(logger) },
  );

  // 安全头：helmet 在所有业务中间件之前挂载，确保响应总是带上 CSP/HSTS/
  // frameguard/noSniff/referrer-policy。CSP 允许 antd/tailwind 的 inline style，
  // 但禁止 object/frame 嵌入自身页面，防止点击劫持与 XSS 外带。
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      hsts: { maxAge: 31536000, includeSubDomains: true },
      frameguard: { action: "deny" },
      noSniff: true,
      referrerPolicy: { policy: "no-referrer" },
    }),
  );

  // 生产与开发 compose 均位于 nginx 之后，nginx 将最左 X-Forwarded-For 置为真实
  // 客户端 IP（infra/docker/nginx*.conf）。信任一跳，否则限流等中间件看到的
  // req.ip 恒为 nginx 容器地址，所有客户端共享同一限流桶。
  (
    app.getHttpAdapter().getInstance() as {
      set(key: string, value: number): unknown;
    }
  ).set("trust proxy", 1);

  // 安全地基：全局校验管道。whitelist 剔除请求体中任何未声明校验装饰器的字段，
  // 阻断 mass-assignment 与多余字段注入；transform 按 DTO 装饰器做类型转换。
  // 注意：所有请求 DTO 必须带 class-validator 装饰器，否则合法字段会被一并剔除。
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  // body parser 必须在限流中间件之前挂载：登录限流的 keySource=ip+account
  // 需要从 req.body.employeeNumber 取账号，若限流先于 body parser 执行，
  // req.body 为空，所有账号维度限流退化为纯 IP 维度（同一 NAT 出口共享桶）。
  configureApiBodyParsers(
    app,
    config.artifactMaxSizeBytes,
    config.llmJsonBodyLimitBytes,
  );

  app.use(createHttpLogger(logger));
  // 身份已由 HttpOnly Cookie 承载；桥接回请求头，使控制器 @Headers 读取
  // 与 PermissionGuard 的 Cookie 优先语义一致（无 Cookie 的客户端不受影响）。
  app.use(createIdentityCookieBridge());
  app.use(
    createRateLimitMiddleware({
      limits: [
        // 登录端点：固定频率限制（规格 §5.1 要求的最低限度）
        {
          matcher: (p) => p === "/internal/identity/login/password",
          windowMs: 60_000,
          max: 5,
          keySource: "ip",
        },
        {
          matcher: (p) => p === "/internal/identity/login/challenge",
          windowMs: 60_000,
          max: 10,
          keySource: "ip",
        },
        {
          matcher: (p) => p === "/internal/identity/login/challenge",
          windowMs: 60_000,
          max: 20,
          keySource: "ip+account",
        },
        // Portal 匿名只读端点：无身份可追责，按 IP 限流防爬（nginx 生产另有 20r/s 边缘限流）。
        {
          matcher: (p, m) => m === "GET" && p.startsWith("/internal/portal/"),
          windowMs: 60_000,
          max: 120,
          keySource: "ip",
        },
        // 上传类写端点：按 IP 维度限流，防止单 IP 批量刷占用存储/触发 ClamAV 扫描。
        // 路径里的 :id 段是 uuid，用正则段数匹配，避免误伤其他路由。
        {
          matcher: (p, m) =>
            m === "POST" &&
            /^\/internal\/applications\/[^/]+\/(?:uploads|artifact-uploads)(?:\/[^/]+)?(?:\/complete)?$/.test(
              p,
            ),
          windowMs: 60_000,
          max: 10,
          keySource: "ip",
        },
        {
          matcher: (p, m) => m === "POST" && p === "/internal/demands/uploads",
          windowMs: 60_000,
          max: 10,
          keySource: "ip",
        },
        {
          matcher: (p, m) =>
            m === "POST" &&
            /^\/internal\/applications\/[^/]+\/assets(?:\/[^/]+)?(?:\/scan)?$/.test(
              p,
            ),
          windowMs: 60_000,
          max: 10,
          keySource: "ip",
        },
      ],
    }),
  );
  // Bearer API Key 端点（/v1，模型网关）默认豁免 CSRF 与重放校验：其凭据是调用方显式
  // 设置的 Authorization 头，浏览器不会自动携带，CSRF 链路不成立；强制 nonce 头会与
  // 「完全兼容 OpenAI 格式」互斥。豁免清单见 security/production.middleware.ts 的
  // API_KEY_AUTH_PATH_PREFIXES；/internal/* 会话端点不受影响。
  app.use(
    createProductionSecurityMiddleware({
      // Origin/CSRF/Replay 校验在非 test 环境一律启用：staging/demo/pre-prod 与
      // 生产同走 nginx+HTTPS，浏览器 Cookie 会话威胁模型一致，不应只在 production 开。
      enabled: config.nodeEnv !== "test",
      expectedOrigin:
        process.env.PUBLIC_ORIGIN ??
        `https://${process.env.PUBLIC_HOSTNAME ?? "localhost"}`,
      replayStore: new KyselyReplayNonceRepository(replayDatabase),
    }),
  );
  configureSwagger(app, {
    enabled: shouldEnableApiDocs(config.nodeEnv, config.enableApiDocs),
    nodeEnv: config.nodeEnv,
  });
  app.enableShutdownHooks(["SIGTERM"]);

  await app.listen(config.apiPort);
}

/**
 * 构造 artifact 安全流水线。
 *
 * 开发环境（acceptInDevelopment=true）：verify 恒返回 true，便于本地无密钥调试。
 * 生产环境：必须传入 publicKeyPem（私钥仅 worker 签名时使用，api 只验签），
 * 否则启动阶段抛错，避免出现「上传看似成功但 verify 永远抛错」的静默失败。
 */
function createArtifactVerification(input: {
  storage: import("@ai-hub/server").ObjectStoragePort;
  acceptInDevelopment: boolean;
  scanner: ClamAvMalwareScanner;
  publicKeyPem: string | undefined;
  privateKeyPem: string | undefined;
}): ArtifactPipeline {
  const { storage, acceptInDevelopment, scanner, publicKeyPem, privateKeyPem } =
    input;

  if (acceptInDevelopment) {
    return new ArtifactPipeline(storage, {
      scan: (content) => scanner.scan(content),
      async verify() {
        return true;
      },
    });
  }

  if (publicKeyPem === undefined) {
    // 生产环境开启上传却没配置公钥：启动即失败，而不是让上传在运行时 500。
    throw new Error(
      "ARTIFACT_SIGNING_PUBLIC_KEY is required in production when upload is enabled",
    );
  }

  const verifier = new Ed25519ArtifactSigner({
    publicKeyPem,
    ...(privateKeyPem === undefined ? {} : { privateKeyPem }),
  });
  return new ArtifactPipeline(storage, {
    scan: (content) => scanner.scan(content),
    verify: (content, signature) => verifier.verify(content, signature),
  });
}

await bootstrap();
