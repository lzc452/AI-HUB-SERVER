/**
 * D01 本地一次性初始化：迁移 → 演示账号 → 全量演示数据集 → 自检。
 *
 * 防误跑：仅允许回环地址本地库、非 production、DEMO_DATA_ENABLED=true；
 * 任一环节失败即非零退出，供后续评测捕获。不读取真实 .env / 密钥。
 */

import {
  createDatabase,
  runMigrations,
  seedDemoAccounts,
  DEMO_ACCOUNT_DEFINITIONS,
  seedDemoDataset,
  checkDemoDataset,
  assertDemoDataSafety,
  resolveAnchorDate,
} from "@ai-hub/database";
import { PasswordService } from "../packages/server/src/identity/password.service.js";
import { assertLocalDatabaseUrl, assertNotProduction } from "./local-guard.mjs";

const nodeEnv = process.env.NODE_ENV ?? "development";

assertDemoDataSafety({
  nodeEnv,
  demoDataEnabled: process.env.DEMO_DATA_ENABLED,
});
assertNotProduction(nodeEnv);

const databaseUrl = process.env.DATABASE_URL;
assertLocalDatabaseUrl(databaseUrl ?? "");

/** 本地演示口令（占位，非生产密钥）；与 seed-demo-accounts.mts 保持一致。 */
const DEMO_PASSWORDS: Readonly<Record<string, string>> = Object.freeze({
  "DEMO-EMPLOYEE": "Demo-Employee-2026!",
  "DEMO-SUPER-ADMIN": "Demo-SuperAdmin-2026!",
});

const anchorDate = resolveAnchorDate(process.env.DEMO_ANCHOR_DATE);
const db = createDatabase(databaseUrl!);

async function main(): Promise<void> {
  console.log("[seed:local] 1/4 迁移到 latest");
  await runMigrations(db);

  console.log("[seed:local] 2/4 写入演示账号与组织角色");
  const passwords = new PasswordService();
  const passwordHashes: Record<string, string> = {};
  for (const account of DEMO_ACCOUNT_DEFINITIONS) {
    const password = DEMO_PASSWORDS[account.employeeId];
    if (password === undefined) {
      throw new Error(`DEMO_PASSWORD_REQUIRED:${account.employeeId}`);
    }
    passwordHashes[account.employeeId] = await passwords.hashPassword(password);
  }
  const accounts = await seedDemoAccounts(db, passwordHashes);
  console.log(`[seed:local] 账号结果 ${JSON.stringify(accounts)}`);

  console.log("[seed:local] 3/4 写入演示数据集（全量域）");
  const seeded = await seedDemoDataset(db, {
    anchorDate,
    mode: "upsert",
  });
  console.log(`[seed:local] 种子结果 ${JSON.stringify(seeded, null, 2)}`);

  console.log("[seed:local] 4/4 数据集自检");
  const check = await checkDemoDataset(db, { anchorDate });
  console.log(JSON.stringify(check, null, 2));
  if (!check.passed) {
    throw new Error(
      `SEED_LOCAL_CHECK_FAILED: ${check.failures
        .map((f) => `${f.domain}: ${f.message}`)
        .join("; ")}`,
    );
  }
}

try {
  await main();
  console.log("seed:local OK");
} catch (err) {
  console.error("seed:local FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
} finally {
  await db.destroy();
}
