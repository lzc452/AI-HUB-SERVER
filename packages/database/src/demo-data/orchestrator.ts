import { sql, type Kysely } from "kysely";
import type { DatabaseSchema } from "../schema.js";
export { cleanDemoData } from "./cleanup.js";
import { cleanDemoData } from "./cleanup.js";
import {
  buildIdentityFixture,
  buildApplicationFixture,
  buildCatalogFixture,
  buildApplicationInteractionFixture,
  buildDemandFixture,
  buildDemandInteractionFixture,
  buildNotificationFixture,
  buildAnalyticsFixture,
  buildPortalFixture,
} from "./fixtures/index.js";
import type {
  IdentityFixtureData,
  ApplicationFixtureData,
  CatalogFixtureData,
  AppInteractionFixtureData,
  DemandFixtureData,
  DemandInteractionFixtureData,
  NotificationFixtureData,
  AnalyticsFixtureData,
  PortalFixtureData,
} from "./fixtures/index.js";

// ── public types ──────────────────────────────────────────────────────────────

export type DemoDatasetDomain =
  | "identity"
  | "application"
  | "catalog"
  | "demand"
  | "notification"
  | "analytics"
  | "portal"
  | "modelKey";

export interface SeedDemoDatasetOptions {
  anchorDate: Date;
  mode?: "reset" | "upsert";
  domains?: readonly DemoDatasetDomain[];
}

export interface SeedDemoDatasetResult {
  anchorDate: string;
  counts: Readonly<Record<DemoDatasetDomain, number>>;
  durationMs: number;
}

export interface DemoDatasetCheckFailure {
  domain: DemoDatasetDomain;
  message: string;
}

export interface DemoDatasetCheckResult {
  passed: boolean;
  anchorDate: string;
  failures: DemoDatasetCheckFailure[];
  durationMs: number;
}

// ── helpers ───────────────────────────────────────────────────────────────────

interface AllFixtureData {
  identity: IdentityFixtureData;
  application: ApplicationFixtureData;
  catalog: CatalogFixtureData;
  appInteraction: AppInteractionFixtureData;
  demand: DemandFixtureData;
  demandInteraction: DemandInteractionFixtureData;
  notification: NotificationFixtureData;
  analytics: AnalyticsFixtureData;
  portal: PortalFixtureData;
}

function buildAllFixtures(anchor: Date): AllFixtureData {
  return {
    identity: buildIdentityFixture(anchor),
    application: buildApplicationFixture(anchor),
    catalog: buildCatalogFixture(anchor),
    appInteraction: buildApplicationInteractionFixture(anchor),
    demand: buildDemandFixture(anchor),
    demandInteraction: buildDemandInteractionFixture(anchor),
    notification: buildNotificationFixture(anchor),
    analytics: buildAnalyticsFixture(anchor),
    portal: buildPortalFixture(anchor),
  };
}

// ── upsert helpers ────────────────────────────────────────────────────────────

async function upsertIdentity(
  db: Kysely<DatabaseSchema>,
  data: IdentityFixtureData,
): Promise<void> {
  if (data.departments.length > 0) {
    await db
      .insertInto("departments")
      .values(data.departments as never)
      .onConflict((oc) =>
        oc.column("department_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          parent_department_id: eb.ref("excluded.parent_department_id"),
          source: eb.ref("excluded.source"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  for (const emp of data.employees) {
    await db
      .insertInto("employees")
      .values(emp as never)
      .onConflict((oc) =>
        oc.column("employee_id").doUpdateSet((eb) => ({
          display_name: eb.ref("excluded.display_name"),
          status: eb.ref("excluded.status"),
          primary_department_id: eb.ref("excluded.primary_department_id"),
          password_reset_required: eb.ref("excluded.password_reset_required"),
          employee_number: eb.ref("excluded.employee_number"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.departmentMemberships.length > 0) {
    await db
      .insertInto("department_memberships")
      .values(data.departmentMemberships as never)
      .onConflict((oc) =>
        oc.columns(["employee_id", "department_id"]).doUpdateSet((eb) => ({
          is_primary: eb.ref("excluded.is_primary"),
        })),
      )
      .execute();
  }
  if (data.employeeRoles.length > 0) {
    await db
      .insertInto("employee_roles")
      .values(data.employeeRoles as never)
      .onConflict((oc) => oc.columns(["employee_id", "role_code"]).doNothing())
      .execute();
  }
  if (data.identityAuditEvents.length > 0) {
    await db
      .insertInto("identity_audit_events")
      .values(data.identityAuditEvents as never)
      .onConflict((oc) => oc.column("audit_event_id").doNothing())
      .execute();
  }
}

async function upsertApplication(
  db: Kysely<DatabaseSchema>,
  data: ApplicationFixtureData,
): Promise<void> {
  if (data.applications.length > 0) {
    await db
      .insertInto("applications")
      .values(data.applications as never)
      .onConflict((oc) =>
        oc.column("application_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          summary: eb.ref("excluded.summary"),
          status: eb.ref("excluded.status"),
          current_version_id: eb.ref("excluded.current_version_id"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.applicationVersions.length > 0) {
    await db
      .insertInto("application_versions")
      .values(data.applicationVersions as never)
      .onConflict((oc) =>
        oc.column("application_version_id").doUpdateSet((eb) => ({
          version: eb.ref("excluded.version"),
          changelog: eb.ref("excluded.changelog"),
          scan_status: eb.ref("excluded.scan_status"),
        })),
      )
      .execute();
  }
  for (const current of data.publishedCurrentVersions) {
    await db
      .updateTable("applications")
      .set({ current_version_id: current.current_version_id })
      .where("application_id", "=", current.application_id)
      .where("status", "=", "published")
      .execute();
  }
  if (data.applicationDeliveries.length > 0) {
    await db
      .insertInto("application_deliveries")
      .values(data.applicationDeliveries as never)
      .onConflict((oc) =>
        oc.column("delivery_id").doUpdateSet((eb) => ({
          channel: eb.ref("excluded.channel"),
          entry_url: eb.ref("excluded.entry_url"),
          enabled: eb.ref("excluded.enabled"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.applicationReviews.length > 0) {
    await db
      .insertInto("application_reviews")
      .values(data.applicationReviews as never)
      .onConflict((oc) => oc.column("review_id").doNothing())
      .execute();
  }
  if (data.applicationReviewQueue.length > 0) {
    await db
      .insertInto("application_review_queue")
      .values(data.applicationReviewQueue as never)
      .onConflict((oc) => oc.column("review_queue_id").doNothing())
      .execute();
  }
  if (data.applicationAuditEvents.length > 0) {
    await db
      .insertInto("application_audit_events")
      .values(data.applicationAuditEvents as never)
      .onConflict((oc) => oc.column("audit_event_id").doNothing())
      .execute();
  }
}

async function upsertCatalog(
  db: Kysely<DatabaseSchema>,
  data: CatalogFixtureData,
): Promise<void> {
  if (data.categories.length > 0) {
    await db
      .insertInto("catalog_categories")
      .values(data.categories as never)
      .onConflict((oc) =>
        oc.column("category_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          sort_order: eb.ref("excluded.sort_order"),
        })),
      )
      .execute();
  }
  if (data.tags.length > 0) {
    await db
      .insertInto("catalog_tags")
      .values(data.tags as never)
      .onConflict((oc) =>
        oc.column("tag_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
        })),
      )
      .execute();
  }
  if (data.metadata.length > 0) {
    await db
      .insertInto("application_catalog_metadata")
      .values(data.metadata as never)
      .onConflict((oc) =>
        oc.column("application_id").doUpdateSet((eb) => ({
          category_id: eb.ref("excluded.category_id"),
          health_status: eb.ref("excluded.health_status"),
          replacement_application_id: eb.ref(
            "excluded.replacement_application_id",
          ),
        })),
      )
      .execute();
  }
  if (data.audiences.length > 0) {
    await db
      .insertInto("application_audiences")
      .values(data.audiences as never)
      .onConflict((oc) => oc.column("audience_id").doNothing())
      .execute();
  }
  if (data.tagLinks.length > 0) {
    await db
      .insertInto("application_tag_links")
      .values(data.tagLinks as never)
      .onConflict((oc) => oc.columns(["application_id", "tag_id"]).doNothing())
      .execute();
  }
  if (data.labels.length > 0) {
    await db
      .insertInto("application_catalog_labels")
      .values(data.labels as never)
      .onConflict((oc) => oc.columns(["application_id", "label"]).doNothing())
      .execute();
  }
  if (data.deliveryActions.length > 0) {
    await db
      .insertInto("catalog_delivery_actions")
      .values(data.deliveryActions as never)
      .onConflict((oc) => oc.column("action_id").doNothing())
      .execute();
  }
}

async function upsertAppInteraction(
  db: Kysely<DatabaseSchema>,
  data: AppInteractionFixtureData,
): Promise<void> {
  if (data.applicationLikes.length > 0) {
    await db
      .insertInto("application_likes")
      .values(data.applicationLikes as never)
      .onConflict((oc) =>
        oc.columns(["application_id", "employee_id"]).doNothing(),
      )
      .execute();
  }
  if (data.applicationRatings.length > 0) {
    await db
      .insertInto("application_ratings")
      .values(data.applicationRatings as never)
      .onConflict((oc) =>
        oc.column("rating_id").doUpdateSet((eb) => ({
          stars: eb.ref("excluded.stars"),
          body: eb.ref("excluded.body"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.applicationComments.length > 0) {
    await db
      .insertInto("application_comments")
      .values(data.applicationComments as never)
      .onConflict((oc) => oc.column("comment_id").doNothing())
      .execute();
  }
  if (data.applicationReports.length > 0) {
    await db
      .insertInto("application_reports")
      .values(data.applicationReports as never)
      .onConflict((oc) => oc.column("report_id").doNothing())
      .execute();
  }
}

async function upsertDemand(
  db: Kysely<DatabaseSchema>,
  data: DemandFixtureData,
): Promise<void> {
  if (data.demands.length > 0) {
    for (const d of data.demands) {
      await db
        .insertInto("ai_demands")
        .values(d as never)
        .onConflict((oc) =>
          oc.column("demand_id").doUpdateSet((eb) => ({
            title: eb.ref("excluded.title"),
            problem_statement: eb.ref("excluded.problem_statement"),
            desired_outcome: eb.ref("excluded.desired_outcome"),
            status: eb.ref("excluded.status"),
            priority_score: eb.ref("excluded.priority_score"),
            version: eb.ref("excluded.version"),
            updated_at: eb.ref("excluded.updated_at"),
          })),
        )
        .execute();
    }
  }
  if (data.demandCollaborators.length > 0) {
    await db
      .insertInto("ai_demand_collaborators")
      .values(data.demandCollaborators as never)
      .onConflict((oc) => oc.columns(["demand_id", "employee_id"]).doNothing())
      .execute();
  }
  if (data.demandAuditEvents.length > 0) {
    await db
      .insertInto("ai_demand_audit_events")
      .values(data.demandAuditEvents as never)
      .onConflict((oc) => oc.column("audit_event_id").doNothing())
      .execute();
  }
}

async function upsertDemandInteraction(
  db: Kysely<DatabaseSchema>,
  data: DemandInteractionFixtureData,
): Promise<void> {
  if (data.demandComments.length > 0) {
    await db
      .insertInto("ai_demand_comments")
      .values(data.demandComments as never)
      .onConflict((oc) => oc.column("comment_id").doNothing())
      .execute();
  }
  if (data.demandLikes.length > 0) {
    await db
      .insertInto("ai_demand_likes")
      .values(data.demandLikes as never)
      .onConflict((oc) => oc.columns(["demand_id", "employee_id"]).doNothing())
      .execute();
  }
  if (data.demandCommentLikes.length > 0) {
    await db
      .insertInto("ai_demand_comment_likes")
      .values(data.demandCommentLikes as never)
      .onConflict((oc) => oc.columns(["comment_id", "employee_id"]).doNothing())
      .execute();
  }
  if (data.demandReports.length > 0) {
    await db
      .insertInto("ai_demand_reports")
      .values(data.demandReports as never)
      .onConflict((oc) => oc.column("report_id").doNothing())
      .execute();
  }
  if (data.demandProgressUpdates.length > 0) {
    await db
      .insertInto("ai_demand_progress_updates")
      .values(data.demandProgressUpdates as never)
      .onConflict((oc) => oc.column("progress_id").doNothing())
      .execute();
  }
  if (data.demandPilots.length > 0) {
    await db
      .insertInto("ai_demand_pilots")
      .values(data.demandPilots as never)
      .onConflict((oc) => oc.column("pilot_id").doNothing())
      .execute();
  }
  if (data.demandApplications.length > 0) {
    await db
      .insertInto("ai_demand_applications")
      .values(data.demandApplications as never)
      .onConflict((oc) =>
        oc.columns(["demand_id", "application_id"]).doNothing(),
      )
      .execute();
  }
}

/**
 * Upsert demo notifications.
 *
 * 种子通知的 eventType 与 DINGTALK_NOTIFICATION_MATRIX 权威命名对齐
 * （docs/specs/notification-system.md §1）；system.* 与互动/安全类为非矩阵
 * 场景，仅存在于 demo 种子。幂等键保持 demo:notification: 前缀，与真实
 * 事件（eventType:aggregateId:recipientEmployeeId）隔离；重复 seed 时同步
 * 更新 message / payload / read_at / delivery_status。
 */
async function upsertNotification(
  db: Kysely<DatabaseSchema>,
  data: NotificationFixtureData,
): Promise<void> {
  if (data.notifications.length > 0) {
    await db
      .insertInto("notifications")
      .values(data.notifications as never)
      .onConflict((oc) =>
        oc.column("notification_id").doUpdateSet((eb) => ({
          message: eb.ref("excluded.message"),
          payload: eb.ref("excluded.payload"),
          read_at: eb.ref("excluded.read_at"),
          delivery_status: eb.ref("excluded.delivery_status"),
        })),
      )
      .execute();
  }
}

async function upsertAnalytics(
  db: Kysely<DatabaseSchema>,
  data: AnalyticsFixtureData,
): Promise<void> {
  if (data.behaviorEvents.length > 0) {
    await db
      .insertInto("analytics_behavior_events")
      .values(data.behaviorEvents as never)
      .onConflict((oc) =>
        oc.column("event_id").doUpdateSet((eb) => ({
          event_name: eb.ref("excluded.event_name"),
          metadata: eb.ref("excluded.metadata"),
        })),
      )
      .execute();
  }
  if (data.dailyAggregates.length > 0) {
    await db
      .insertInto("analytics_daily_aggregates")
      .values(data.dailyAggregates as never)
      .onConflict((oc) =>
        oc
          .columns(["metric_key", "day", "audience_scope_key"])
          .doUpdateSet((eb) => ({
            value: eb.ref("excluded.value"),
            source_event_count: eb.ref("excluded.source_event_count"),
            computed_at: eb.ref("excluded.computed_at"),
          })),
      )
      .execute();
  }
  if (data.exportJobs.length > 0) {
    await db
      .insertInto("analytics_export_jobs")
      .values(data.exportJobs as never)
      .onConflict((oc) =>
        oc.column("export_id").doUpdateSet((eb) => ({
          status: eb.ref("excluded.status"),
          failure_code: eb.ref("excluded.failure_code"),
          completed_at: eb.ref("excluded.completed_at"),
        })),
      )
      .execute();
  }
  if (data.auditEvents.length > 0) {
    await db
      .insertInto("analytics_audit_events")
      .values(data.auditEvents as never)
      .onConflict((oc) => oc.column("audit_event_id").doNothing())
      .execute();
  }
  if (data.outboxEvents.length > 0) {
    await db
      .insertInto("outbox_events")
      .values(data.outboxEvents as never)
      .onConflict((oc) => oc.column("idempotency_key").doNothing())
      .execute();
  }
}

/** 插入根资源前先把版本指针置空，待版本行落库后再回填，规避循环外键。 */
function rootRowsWithoutVersionPointer<T extends object>(rows: T[]): unknown[] {
  return rows.map((row) => {
    const { current_version_id: _ignored, ...rest } = row as Record<
      string,
      unknown
    >;
    return { ...rest, current_version_id: null };
  });
}

async function upsertPortal(
  db: Kysely<DatabaseSchema>,
  data: PortalFixtureData,
): Promise<void> {
  if (data.skills.length > 0) {
    await db
      .insertInto("portal_skills")
      .values(rootRowsWithoutVersionPointer(data.skills) as never)
      .onConflict((oc) =>
        oc.column("skill_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          summary: eb.ref("excluded.summary"),
          metadata: eb.ref("excluded.metadata"),
          status: eb.ref("excluded.status"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.skillVersions.length > 0) {
    await db
      .insertInto("portal_skill_versions")
      .values(data.skillVersions as never)
      .onConflict((oc) =>
        oc.column("skill_version_id").doUpdateSet((eb) => ({
          version: eb.ref("excluded.version"),
          changelog: eb.ref("excluded.changelog"),
          scan_status: eb.ref("excluded.scan_status"),
        })),
      )
      .execute();
    for (const skill of data.skills) {
      if (skill.current_version_id) {
        await db
          .updateTable("portal_skills")
          .set({ current_version_id: skill.current_version_id })
          .where("skill_id", "=", String(skill.skill_id))
          .execute();
      }
    }
  }
  if (data.skillFiles.length > 0) {
    await db
      .insertInto("portal_skill_files")
      .values(data.skillFiles as never)
      .onConflict((oc) => oc.column("skill_file_id").doNothing())
      .execute();
  }
  if (data.plugins.length > 0) {
    await db
      .insertInto("portal_plugins")
      .values(rootRowsWithoutVersionPointer(data.plugins) as never)
      .onConflict((oc) =>
        oc.column("plugin_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          summary: eb.ref("excluded.summary"),
          metadata: eb.ref("excluded.metadata"),
          status: eb.ref("excluded.status"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.pluginVersions.length > 0) {
    await db
      .insertInto("portal_plugin_versions")
      .values(data.pluginVersions as never)
      .onConflict((oc) =>
        oc.column("plugin_version_id").doUpdateSet((eb) => ({
          version: eb.ref("excluded.version"),
          changelog: eb.ref("excluded.changelog"),
          scan_status: eb.ref("excluded.scan_status"),
        })),
      )
      .execute();
    for (const plugin of data.plugins) {
      if (plugin.current_version_id) {
        await db
          .updateTable("portal_plugins")
          .set({ current_version_id: plugin.current_version_id })
          .where("plugin_id", "=", String(plugin.plugin_id))
          .execute();
      }
    }
  }
  if (data.mcps.length > 0) {
    await db
      .insertInto("portal_mcps")
      .values(rootRowsWithoutVersionPointer(data.mcps) as never)
      .onConflict((oc) =>
        oc.column("mcp_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          summary: eb.ref("excluded.summary"),
          metadata: eb.ref("excluded.metadata"),
          status: eb.ref("excluded.status"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.mcpVersions.length > 0) {
    await db
      .insertInto("portal_mcp_versions")
      .values(data.mcpVersions as never)
      .onConflict((oc) =>
        oc.column("mcp_version_id").doUpdateSet((eb) => ({
          version: eb.ref("excluded.version"),
          changelog: eb.ref("excluded.changelog"),
          scan_status: eb.ref("excluded.scan_status"),
        })),
      )
      .execute();
    for (const mcp of data.mcps) {
      if (mcp.current_version_id) {
        await db
          .updateTable("portal_mcps")
          .set({ current_version_id: mcp.current_version_id })
          .where("mcp_id", "=", String(mcp.mcp_id))
          .execute();
      }
    }
  }
  if (data.favorites.length > 0) {
    await db
      .insertInto("portal_favorites")
      .values(data.favorites as never)
      .onConflict((oc) => oc.column("favorite_id").doNothing())
      .execute();
  }
  if (data.resourceComments.length > 0) {
    await db
      .insertInto("portal_resource_comments")
      .values(data.resourceComments as never)
      .onConflict((oc) =>
        oc.column("comment_id").doUpdateSet((eb) => ({
          body: eb.ref("excluded.body"),
          hidden_at: eb.ref("excluded.hidden_at"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
  if (data.huntPeriods.length > 0) {
    await db
      .insertInto("portal_app_hunt_periods")
      .values(data.huntPeriods as never)
      .onConflict((oc) =>
        oc.column("period_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          starts_at: eb.ref("excluded.starts_at"),
          ends_at: eb.ref("excluded.ends_at"),
          status: eb.ref("excluded.status"),
        })),
      )
      .execute();
  }
  if (data.huntEntries.length > 0) {
    await db
      .insertInto("portal_app_hunt_entries")
      .values(data.huntEntries as never)
      .onConflict((oc) => oc.column("entry_id").doNothing())
      .execute();
  }
  if (data.huntVotes.length > 0) {
    await db
      .insertInto("portal_app_hunt_votes")
      .values(data.huntVotes as never)
      .onConflict((oc) =>
        oc.column("vote_id").doUpdateSet((eb) => ({
          active: eb.ref("excluded.active"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
}

async function upsertModelKey(
  db: Kysely<DatabaseSchema>,
  data: PortalFixtureData,
): Promise<void> {
  if (data.llmApiKeys.length > 0) {
    await db
      .insertInto("llm_api_keys")
      .values(data.llmApiKeys as never)
      .onConflict((oc) =>
        oc.column("key_id").doUpdateSet((eb) => ({
          name: eb.ref("excluded.name"),
          key_prefix: eb.ref("excluded.key_prefix"),
          key_hash: eb.ref("excluded.key_hash"),
          status: eb.ref("excluded.status"),
          rpm_limit: eb.ref("excluded.rpm_limit"),
          tpm_limit: eb.ref("excluded.tpm_limit"),
          daily_token_limit: eb.ref("excluded.daily_token_limit"),
          disabled_at: eb.ref("excluded.disabled_at"),
          updated_at: eb.ref("excluded.updated_at"),
        })),
      )
      .execute();
  }
}

// ── main entry points ─────────────────────────────────────────────────────────

const ALL_DOMAINS: readonly DemoDatasetDomain[] = [
  "identity",
  "application",
  "catalog",
  "demand",
  "notification",
  "analytics",
  "portal",
  "modelKey",
];

export async function seedDemoDataset(
  db: Kysely<DatabaseSchema>,
  options: SeedDemoDatasetOptions,
): Promise<SeedDemoDatasetResult> {
  const startedAt = Date.now();
  const domains = options.domains ?? ALL_DOMAINS;
  const fixtures = buildAllFixtures(options.anchorDate);

  await db.transaction().execute(async (trx) => {
    if (options.mode === "reset") await cleanDemoData(trx);

    if (domains.includes("identity"))
      await upsertIdentity(trx, fixtures.identity);
    if (domains.includes("application"))
      await upsertApplication(trx, fixtures.application);
    if (domains.includes("catalog")) {
      await upsertCatalog(trx, fixtures.catalog);
      await upsertAppInteraction(trx, fixtures.appInteraction);
    }
    if (domains.includes("demand")) {
      await upsertDemand(trx, fixtures.demand);
      await upsertDemandInteraction(trx, fixtures.demandInteraction);
    }
    if (domains.includes("notification"))
      await upsertNotification(trx, fixtures.notification);
    if (domains.includes("analytics"))
      await upsertAnalytics(trx, fixtures.analytics);
    if (domains.includes("portal")) await upsertPortal(trx, fixtures.portal);
    if (domains.includes("modelKey"))
      await upsertModelKey(trx, fixtures.portal);
  });

  const counts: Record<DemoDatasetDomain, number> = {
    identity:
      fixtures.identity.departments.length + fixtures.identity.employees.length,
    application:
      fixtures.application.applications.length +
      fixtures.application.applicationVersions.length +
      fixtures.application.applicationDeliveries.length,
    catalog:
      fixtures.catalog.categories.length +
      fixtures.catalog.tags.length +
      fixtures.catalog.metadata.length,
    demand:
      fixtures.demand.demands.length +
      fixtures.demand.demandCollaborators.length,
    notification: fixtures.notification.notifications.length,
    analytics:
      fixtures.analytics.behaviorEvents.length +
      fixtures.analytics.dailyAggregates.length,
    portal:
      fixtures.portal.skills.length +
      fixtures.portal.plugins.length +
      fixtures.portal.mcps.length,
    modelKey: fixtures.portal.llmApiKeys.length,
  };

  return {
    anchorDate: options.anchorDate.toISOString(),
    counts: Object.freeze(counts) as Readonly<
      Record<DemoDatasetDomain, number>
    >,
    durationMs: Date.now() - startedAt,
  };
}

export async function checkDemoDataset(
  db: Kysely<DatabaseSchema>,
  options: { anchorDate: Date; domains?: readonly DemoDatasetDomain[] },
): Promise<DemoDatasetCheckResult> {
  const startedAt = Date.now();
  const failures: DemoDatasetCheckFailure[] = [];
  const domains = options.domains ?? ALL_DOMAINS;

  const expectedCounts: Record<DemoDatasetDomain, number> = {
    identity: 2,
    application: 20,
    catalog: 10,
    demand: 18,
    notification: 20,
    analytics: 40,
    portal: 6,
    modelKey: 2,
  };

  for (const domain of domains) {
    try {
      let count = 0;
      switch (domain) {
        case "identity":
          count = (
            await db
              .selectFrom("employees")
              .select(db.fn.countAll<number>().as("c"))
              .where("employee_id", "like", "DEMO-%")
              .executeTakeFirstOrThrow()
          ).c as unknown as number;
          break;
        case "application":
          count = (
            await db
              .selectFrom("applications")
              .select(db.fn.countAll<number>().as("c"))
              .executeTakeFirstOrThrow()
          ).c as unknown as number;
          break;
        case "catalog":
          count = (
            await db
              .selectFrom("application_catalog_metadata")
              .select(db.fn.countAll<number>().as("c"))
              .executeTakeFirstOrThrow()
          ).c as unknown as number;
          break;
        case "demand":
          count = (
            await db
              .selectFrom("ai_demands")
              .select(db.fn.countAll<number>().as("c"))
              .executeTakeFirstOrThrow()
          ).c as unknown as number;
          break;
        case "notification":
          count = (
            await db
              .selectFrom("notifications")
              .select(db.fn.countAll<number>().as("c"))
              .where("idempotency_key", "like", "demo:%")
              .executeTakeFirstOrThrow()
          ).c as unknown as number;
          break;
        case "analytics":
          count = (
            await db
              .selectFrom("analytics_behavior_events")
              .select(db.fn.countAll<number>().as("c"))
              .where("idempotency_key", "like", "demo:%")
              .executeTakeFirstOrThrow()
          ).c as unknown as number;
          break;
        case "portal": {
          const portalCount = await sql<{ c: number | string }>`
            select
              (select count(*) from portal_skills)
            + (select count(*) from portal_plugins)
            + (select count(*) from portal_mcps) as c
          `.execute(db);
          count = Number(portalCount.rows[0]?.c ?? 0);
          break;
        }
        case "modelKey":
          count = (
            await db
              .selectFrom("llm_api_keys")
              .select(db.fn.countAll<number>().as("c"))
              .executeTakeFirstOrThrow()
          ).c as unknown as number;
          break;
      }
      if (Number(count) !== expectedCounts[domain]) {
        failures.push({
          domain,
          message: `Expected ${expectedCounts[domain]}, found ${count}`,
        });
      }
    } catch (err) {
      failures.push({ domain, message: `Query failed: ${String(err)}` });
    }
  }

  return {
    passed: failures.length === 0,
    anchorDate: options.anchorDate.toISOString(),
    failures,
    durationMs: Date.now() - startedAt,
  };
}
