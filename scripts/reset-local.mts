/**
 * D01 本地演示数据重置：仅删除 ai-hub-local 专用库内的 demo 行。
 *
 * 防误跑：
 * - 仅允许回环地址本地库、非 production、DEMO_DATA_ENABLED=true；
 * - 只调用 cleanDemoData（按 demo ID/前缀/DEMO-% 定位），不 DROP 库、不清理
 *   其他项目容器/卷，不执行任何全局 prune；
 * - 迁移记录表与系统预置角色/指标定义保留。
 */

import {
  createDatabase,
  cleanDemoData,
  assertDemoDataSafety,
} from "@ai-hub/database";
import { assertLocalDatabaseUrl, assertNotProduction } from "./local-guard.mjs";

const nodeEnv = process.env.NODE_ENV ?? "development";

assertDemoDataSafety({
  nodeEnv,
  demoDataEnabled: process.env.DEMO_DATA_ENABLED,
});
assertNotProduction(nodeEnv);

const databaseUrl = process.env.DATABASE_URL;
assertLocalDatabaseUrl(databaseUrl ?? "");

const db = createDatabase(databaseUrl!);

async function main(): Promise<void> {
  console.log("[reset:local] 清理 demo 行（保留迁移记录与系统预置数据）");
  await cleanDemoData(db);
  console.log("[reset:local] 完成：仅影响本库 demo 数据，未触碰其他项目资源");
}

try {
  await main();
} catch (err) {
  console.error(
    "reset:local FAILED:",
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
} finally {
  await db.destroy();
}
