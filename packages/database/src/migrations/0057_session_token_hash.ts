import { sql, type Kysely } from "kysely";
import type { DatabaseSchema } from "../schema.js";

/**
 * 0057：session token 改哈希存储。
 *
 * 之前 user_sessions.session_id 是数据库生成的 UUID，直接作为 Bearer/Cookie
 * 值下发。一旦库被拖库（备份泄露、只读账号误配、慢查询日志外泄），所有未过期
 * session 可被直接重放。改为：
 *
 * - 应用层生成 ≥32 字节 CSPRNG token（base64url），仅在创建时返回一次；
 * - 库内只存 sha256(token) 到 session_token_hash；
 * - 校验时对传入 cookie 做 sha256 再查库。
 *
 * 旧 session_id UUID 列保留作为主键，但不再作为 Bearer 值。
 * 旧数据行的 session_token_hash 为 NULL，findSession 按 hash 查询自然返回 null，
 * 等价于「旧 session 全部失效，用户需要重新登录」——这是本次安全决策，
 * 不做兼容迁移。
 *
 * 幂等：所有 DDL 用 if not exists。
 */
export async function up(db: Kysely<DatabaseSchema>): Promise<void> {
  await sql`
    alter table user_sessions
      add column if not exists session_token_hash varchar(64)
  `.execute(db);

  await sql`
    create unique index if not exists user_sessions_token_hash_unique
      on user_sessions (session_token_hash)
      where session_token_hash is not null
  `.execute(db);

  // 校验/撤销路径都按 token_hash 查；部分过期查询可走该索引。
  await sql`
    create index if not exists user_sessions_token_hash_idx
      on user_sessions (session_token_hash)
      where session_token_hash is not null
  `.execute(db);
}

export async function down(db: Kysely<DatabaseSchema>): Promise<void> {
  await sql`drop index if exists user_sessions_token_hash_idx`.execute(db);
  await sql`drop index if exists user_sessions_token_hash_unique`.execute(db);
  await sql`alter table user_sessions drop column if exists session_token_hash`.execute(
    db,
  );
}
