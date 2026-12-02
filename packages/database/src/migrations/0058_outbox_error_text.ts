import { sql, type Kysely } from "kysely";
import type { DatabaseSchema } from "../schema.js";

/**
 * 0058：outbox_events.last_error 扩长为 text。
 *
 * 初始建表时 last_error 是 varchar(128)，实际失败原因（外部 webhook 返回体、
 * DingTalk API 错误堆栈、PG 错误消息）经常超过 128 字节，导致写入被截断或
 * 直接报错，排查时只能看到半截。改为 text，无长度限制，不影响查询性能
 * （text 与 varchar 在 PG 中存储一致）。
 *
 * 幂等：重复执行不报错。
 */
export async function up(db: Kysely<DatabaseSchema>): Promise<void> {
  await sql`
    alter table outbox_events
      alter column last_error type text
  `.execute(db);
}

export async function down(db: Kysely<DatabaseSchema>): Promise<void> {
  // 回滚到 varchar(512)（而非原来的 128），避免已有长错误信息被截断。
  // PG 在截断时若存在超长值会报错，这里用 left 防御。
  await sql`
    update outbox_events
      set last_error = left(last_error, 512)
      where last_error is not null and length(last_error) > 512
  `.execute(db);
  await sql`
    alter table outbox_events
      alter column last_error type varchar(512)
  `.execute(db);
}
