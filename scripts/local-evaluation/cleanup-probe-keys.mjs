/**
 * 清理 D02/T03 探针创建的本地占位 LLM Key（仅 ai-hub-local 库）。
 *
 * - 不硬删除：调用日志按 key_id 外键引用 Key 行，置为终态 `revoked` 即可令凭据失效。
 * - 匹配范围仅限本脚本命名的探针对象，不触碰种子 Key 与其他项目数据。
 *
 * 复跑：`node scripts/local-evaluation/cleanup-probe-keys.mjs`
 */
import { dbQuery } from "./common.mjs";

const rows = await dbQuery(
  `select key_id, employee_id, name, status
   from llm_api_keys
   where name like $1 or name = $2`,
  ["d02-local-mock-%", "t03-should-not-exist"],
);

if (rows.length === 0) {
  console.log("no probe keys to revoke");
  process.exit(0);
}

const revoked = await dbQuery(
  `update llm_api_keys
   set status = 'revoked', disabled_at = coalesce(disabled_at, now()), updated_at = now()
   where name like $1 or name = $2
   returning key_id, employee_id, name, status`,
  ["d02-local-mock-%", "t03-should-not-exist"],
);

console.log(JSON.stringify({ before: rows, revoked }, null, 2));
