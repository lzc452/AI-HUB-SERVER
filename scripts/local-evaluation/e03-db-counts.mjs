/**
 * E03 数据库关键表计数快照（只读）。
 * 用法：node scripts/local-evaluation/e03-db-counts.mjs <out.json>
 * 仅连接 ai-hub-local 回环库；不写数据。
 */
import { writeFileSync } from "node:fs";
import { dbQuery, DB_URL } from "./common.mjs";

const TABLES = {
  departments: "departments",
  employees: "employees",
  employeeRoles: "employee_roles",
  roles: "roles",
  applications: "applications",
  applicationVersions: "application_versions",
  categories: "catalog_categories",
  tags: "catalog_tags",
  demands: "ai_demands",
  notifications: "notifications",
  portalSkills: "portal_skills",
  portalSkillVersions: "portal_skill_versions",
  plugins: "portal_plugins",
  pluginVersions: "portal_plugin_versions",
  mcps: "portal_mcps",
  mcpVersions: "portal_mcp_versions",
  favorites: "portal_favorites",
  comments: "portal_resource_comments",
  huntPeriods: "portal_app_hunt_periods",
  huntEntries: "portal_app_hunt_entries",
  huntVotes: "portal_app_hunt_votes",
  llmApiKeys: "llm_api_keys",
  behaviorEvents: "analytics_behavior_events",
  outboxEvents: "outbox_events",
  migrations: "kysely_migration",
};

async function main() {
  const counts = {};
  for (const [label, table] of Object.entries(TABLES)) {
    const rows = await dbQuery(`SELECT COUNT(*)::int AS n FROM ${table}`);
    counts[label] = rows[0]?.n ?? 0;
  }
  const out = {
    capturedAt: new Date().toISOString(),
    databaseUrl: DB_URL.replace(/:[^:@/]+@/, ":***@"),
    counts,
  };
  const target = process.argv[2];
  if (target)
    writeFileSync(target, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(counts, null, 2));
}

main().catch((err) => {
  console.error(err?.message ?? String(err));
  process.exitCode = 1;
});
