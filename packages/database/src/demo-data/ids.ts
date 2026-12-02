/**
 * Fixed demo-data identifier scheme.
 *
 * Every entity inserted by the expanded demo data seed MUST use an ID from this
 * object.  Deterministic IDs guarantee that multi-run seeds are idempotent
 * (ON CONFLICT … DO UPDATE / DO NOTHING keyed on these primary keys).
 *
 * ## UUID layout
 *
 *   {8-char prefix}-0000-4000-8000-{12-char suffix}
 *
 * The prefix ranges are assigned per domain so IDs stay visually scannable:
 *
 *   Prefix      Domain
 *   ──────────  ──────────────────────────
 *   00000001    applications             (20)
 *   00000002    application_versions     (20)
 *   00000003    application_deliveries   (44)
 *   00000004    application_reviews      (5)
 *   00000005    application_review_queue (5)
 *   00000006    application_audiences    (15)
 *   00000007    application_ratings      (10)
 *   00000008    application_comments     (20)
 *   00000009    application_reports      (5)
 *   0000000a    catalog_delivery_actions (32)
 *   00000010    ai_demands               (18)
 *   00000011    ai_demand_comments       (15)
 *   00000012    ai_demand_reports        (5)
 *   00000013    ai_demand_progress_updates(15)
 *   00000014    ai_demand_pilots         (5)
 *   00000020    application_audit_events (10)
 *   00000021    ai_demand_audit_events   (10)
 *   00000030    notifications            (20)
 *   00000040    analytics_behavior_events(30)
 *   00000041    analytics_audit_events     (6)
 *   00000042    analytics_export_jobs      (3)
 *   00000050    portal_skills              (2)
 *   00000051    portal_skill_versions      (2)
 *   00000052    portal_skill_files          (1)
 *   00000053    portal_plugins             (2)
 *   00000054    portal_plugin_versions     (2)
 *   00000055    portal_mcps                 (2)
 *   00000056    portal_mcp_versions         (2)
 *   00000057    portal_favorites           (4)
 *   00000058    portal_resource_comments    (4)
 *   00000059    portal_app_hunt_periods     (1)
 *   0000005a    portal_app_hunt_entries     (2)
 *   0000005b    portal_app_hunt_votes       (2)
 *   0000005c    llm_api_keys                (2)
 *
 * ## Department / employee IDs
 *
 * These are plain strings (not UUIDs) reused from the existing account seed
 * (`demo-seed.ts`).  Do NOT redefine them; import `DEMO_DEPARTMENT_DEFINITIONS`
 * and `DEMO_ACCOUNT_DEFINITIONS` if you need the full definition objects.
 */

// ── helpers ──────────────────────────────────────────────────────────────────

/** Pad a number to 12 hex characters (zero-padded, lowercase). */
const hex12 = (n: number): string => n.toString(16).padStart(12, "0");

/** Build a UUID v4-compatible string for the given prefix hex and sequence. */
const uuid = (prefix: string, seq: number): string =>
  `${prefix}-0000-4000-8000-${hex12(seq)}`;

// ── domain UUID blocks ───────────────────────────────────────────────────────

/**
 * Applications — 20 total, grouped by status.
 * Sequential IDs 1..20 with zero gaps across statuses.
 */
const appDraft = Object.freeze([
  uuid("00000001", 1),
  uuid("00000001", 2),
  uuid("00000001", 3),
]);
const appInReview = Object.freeze([
  uuid("00000001", 4),
  uuid("00000001", 5),
  uuid("00000001", 6),
]);
const appApproved = Object.freeze([uuid("00000001", 7)]);
const appPublished = Object.freeze([
  uuid("00000001", 8),
  uuid("00000001", 9),
  uuid("00000001", 10),
  uuid("00000001", 11),
  uuid("00000001", 12),
  uuid("00000001", 13),
  uuid("00000001", 14),
  uuid("00000001", 15),
  uuid("00000001", 16),
  uuid("00000001", 17),
]);
const appWithdrawn = Object.freeze([
  uuid("00000001", 18),
  uuid("00000001", 19),
]);
const appArchived = Object.freeze([uuid("00000001", 20)]);

const ALL_APPS = Object.freeze([
  ...appDraft,
  ...appInReview,
  ...appApproved,
  ...appPublished,
  ...appWithdrawn,
  ...appArchived,
]);

/* Versions (20) */
const VERSIONS = Object.freeze(
  Array.from({ length: 20 }, (_, i) => uuid("00000002", i + 1)),
);

/* Deliveries (44) */
const DELIVERIES = Object.freeze(
  Array.from({ length: 44 }, (_, i) => uuid("00000003", i + 1)),
);

/* Reviews (5) */
const REVIEWS = Object.freeze(
  Array.from({ length: 5 }, (_, i) => uuid("00000004", i + 1)),
);

/* Review queue (5) */
const REVIEW_QUEUES = Object.freeze(
  Array.from({ length: 5 }, (_, i) => uuid("00000005", i + 1)),
);

/* Audiences (15) */
const AUDIENCES = Object.freeze(
  Array.from({ length: 15 }, (_, i) => uuid("00000006", i + 1)),
);

/* Ratings (10) */
const RATINGS = Object.freeze(
  Array.from({ length: 10 }, (_, i) => uuid("00000007", i + 1)),
);

/* Application comments (20) */
const APP_COMMENTS = Object.freeze(
  Array.from({ length: 20 }, (_, i) => uuid("00000008", i + 1)),
);

/* Application reports (5) */
const APP_REPORTS = Object.freeze(
  Array.from({ length: 5 }, (_, i) => uuid("00000009", i + 1)),
);

/* Delivery actions (32) */
const DELIVERY_ACTIONS = Object.freeze(
  Array.from({ length: 32 }, (_, i) => uuid("0000000a", i + 1)),
);

/**
 * Demands — 18 total across 9 statuses.
 * Sequential IDs 1..18 with zero gaps across statuses.
 *
 *   draft×3, pending_review×2, rejected×2, published×2,
 *   in_progress×3, pilot×1, completed×2, closed×1, merged×2
 */
const demandDraft = Object.freeze([
  uuid("00000010", 1),
  uuid("00000010", 2),
  uuid("00000010", 3),
]);
const demandPendingReview = Object.freeze([
  uuid("00000010", 4),
  uuid("00000010", 5),
]);
const demandRejected = Object.freeze([
  uuid("00000010", 6),
  uuid("00000010", 7),
]);
const demandPublished = Object.freeze([
  uuid("00000010", 8),
  uuid("00000010", 9),
]);
const demandInProgress = Object.freeze([
  uuid("00000010", 10),
  uuid("00000010", 11),
  uuid("00000010", 12),
]);
const demandPilot = Object.freeze([uuid("00000010", 13)]);
const demandCompleted = Object.freeze([
  uuid("00000010", 14),
  uuid("00000010", 15),
]);
const demandClosed = Object.freeze([uuid("00000010", 16)]);
const demandMerged = Object.freeze([
  uuid("00000010", 17),
  uuid("00000010", 18),
]);

const DEMAND_ALL = Object.freeze([
  ...demandDraft,
  ...demandPendingReview,
  ...demandRejected,
  ...demandPublished,
  ...demandInProgress,
  ...demandPilot,
  ...demandCompleted,
  ...demandClosed,
  ...demandMerged,
]);

/* Demand comments (15) */
const DEMAND_COMMENTS = Object.freeze(
  Array.from({ length: 15 }, (_, i) => uuid("00000011", i + 1)),
);

/* Demand reports (5) */
const DEMAND_REPORTS = Object.freeze(
  Array.from({ length: 5 }, (_, i) => uuid("00000012", i + 1)),
);

/* Demand progress updates (15) */
const DEMAND_PROGRESS = Object.freeze(
  Array.from({ length: 15 }, (_, i) => uuid("00000013", i + 1)),
);

/* Demand pilots (5) */
const DEMAND_PILOTS = Object.freeze(
  Array.from({ length: 5 }, (_, i) => uuid("00000014", i + 1)),
);

/* Application audit events (10) */
const APP_AUDIT_EVENTS = Object.freeze(
  Array.from({ length: 10 }, (_, i) => uuid("00000020", i + 1)),
);

/* Demand audit events (10) */
const DEMAND_AUDIT_EVENTS = Object.freeze(
  Array.from({ length: 10 }, (_, i) => uuid("00000021", i + 1)),
);

/* Notifications (20) */
const NOTIFICATIONS = Object.freeze(
  Array.from({ length: 20 }, (_, i) => uuid("00000030", i + 1)),
);

/* Behavior events (40) */
const BEHAVIOR_EVENTS = Object.freeze(
  Array.from({ length: 40 }, (_, i) => uuid("00000040", i + 1)),
);

/* Analytics audit events (6) */
const ANALYTICS_AUDIT_EVENTS = Object.freeze(
  Array.from({ length: 6 }, (_, i) => uuid("00000041", i + 1)),
);

/* Analytics export jobs (3) */
const ANALYTICS_EXPORT_JOBS = Object.freeze(
  Array.from({ length: 3 }, (_, i) => uuid("00000042", i + 1)),
);

/* Portal Skills (2: published, draft) */
const PORTAL_SKILLS = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("00000050", i + 1)),
);

/* Portal Skill versions (2) */
const PORTAL_SKILL_VERSIONS = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("00000051", i + 1)),
);

/* Portal Skill files (1) */
const PORTAL_SKILL_FILES = Object.freeze(
  Array.from({ length: 1 }, (_, i) => uuid("00000052", i + 1)),
);

/* Portal Plugins (2: published, draft) */
const PORTAL_PLUGINS = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("00000053", i + 1)),
);

/* Portal Plugin versions (2) */
const PORTAL_PLUGIN_VERSIONS = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("00000054", i + 1)),
);

/* Portal MCP servers (2: published, draft) */
const PORTAL_MCPS = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("00000055", i + 1)),
);

/* Portal MCP versions (2) */
const PORTAL_MCP_VERSIONS = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("00000056", i + 1)),
);

/* Portal favorites (4: app/skill/plugin/mcp each one) */
const PORTAL_FAVORITES = Object.freeze(
  Array.from({ length: 4 }, (_, i) => uuid("00000057", i + 1)),
);

/* Portal resource comments (4: skill root, skill reply, plugin root, mcp root) */
const PORTAL_RESOURCE_COMMENTS = Object.freeze(
  Array.from({ length: 4 }, (_, i) => uuid("00000058", i + 1)),
);

/* App Hunt period (1 active) */
const PORTAL_HUNT_PERIODS = Object.freeze(
  Array.from({ length: 1 }, (_, i) => uuid("00000059", i + 1)),
);

/* App Hunt entries (2) */
const PORTAL_HUNT_ENTRIES = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("0000005a", i + 1)),
);

/* App Hunt votes (2, one per entry) */
const PORTAL_HUNT_VOTES = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("0000005b", i + 1)),
);

/* LLM API keys (2: active, disabled) */
const LLM_API_KEYS = Object.freeze(
  Array.from({ length: 2 }, (_, i) => uuid("0000005c", i + 1)),
);

/** Analytics 事件型 metric keys（20，快照型由看板服务实时计算）。 */
const ANALYTICS_METRIC_KEYS = Object.freeze([
  "platform.application_views",
  "market.application_deliveries",
  "application.downloads",
  "innovation.demand_views",
  "review.decisions",
  "review.sla_breaches",
  "department.demand_views",
  "risk.reported_interactions",
  "runtime.notification_retries",
  "runtime.notification_queued",
  "integration.assistant_requests",
  "integration.assistant_failures",
  "platform.active_employee_count",
  "platform.active_application_count",
  "platform.delivery_action_count",
  "application.likes",
  "application.comments",
  "application.ratings",
  "risk.feedback_submissions",
  "risk.feedback_resolutions",
] as const);

/** Analytics audience scope keys (3). */
const ANALYTICS_SCOPE_KEYS = Object.freeze([
  "global",
  "department",
  "employee",
] as const);

// ── catalog string IDs (non-UUID primary keys) ───────────────────────────────

/** Catalog categories (15).  String PK — not UUIDs. */
const CATEGORIES = Object.freeze({
  productivity: "productivity",
  ai: "ai",
  reporting: "reporting",
  collaboration: "collaboration",
  automation: "automation",
  smartAssistant: "smart_assistant",
  documentOffice: "document_office",
  dataAnalysis: "data_analysis",
  imageRecognition: "image_recognition",
  financeTax: "finance_tax",
  customerService: "customer_service",
  devTools: "dev_tools",
  educationTraining: "education_training",
  hrManagement: "hr_management",
  securityCompliance: "security_compliance",
} as const);

/** Catalog tags (18).  String PK — not UUIDs. */
const TAGS = Object.freeze({
  ai: "ai",
  attendance: "attendance",
  productivity: "productivity",
  reporting: "reporting",
  collaboration: "collaboration",
  automation: "automation",
  security: "security",
  mobile: "mobile",
  smartAssistant: "smart_assistant",
  documentProcessing: "document_processing",
  ocr: "ocr",
  dataAnalytics: "data_analytics",
  processAutomation: "process_automation",
  mobileOffice: "mobile_office",
  securityCompliance: "security_compliance",
  reportAnalysis: "report_analysis",
  approvalFlow: "approval_flow",
  knowledgeBase: "knowledge_base",
} as const);

// ── department / employee string IDs (reuse existing demo-seed.ts values) ────

const DEPARTMENTS = Object.freeze({
  company: "demo-company",
  rnd: "demo-rnd",
  innovation: "demo-innovation",
  admin: "demo-admin",
} as const);

/** V1 分发账号仅两个：普通员工与超级管理员。 */
const EMPLOYEES = Object.freeze({
  employee: "DEMO-EMPLOYEE",
  superAdmin: "DEMO-SUPER-ADMIN",
} as const);

// ── exported IDS object ─────────────────────────────────────────────────────

/**
 * Frozen ID registry for every demo-data entity.
 *
 * ## Access patterns
 *
 * ```ts
 * // Applications by status
 * IDS.application.draft          // readonly string[]  (3 UUIDs)
 * IDS.application.published[0]   // first published app UUID
 *
 * // Versions & deliveries
 * IDS.version[4]                 // 5th version UUID
 * IDS.delivery[10]               // 11th delivery UUID
 *
 * // Demands by status
 * IDS.demand.draft               // readonly string[]  (2 UUIDs)
 * IDS.demand.merged[0]           // first merged demand UUID
 *
 * // Interaction IDs
 * IDS.rating[0]                  // first rating UUID
 * IDS.appComment[3]              // 4th application comment UUID
 * IDS.demandPilot[0]             // first demand pilot UUID
 *
 * // Catalog string IDs
 * IDS.catalog.category.ai        // "ai"
 * IDS.catalog.tag.mobile         // "mobile"
 *
 * // Departments & employees (reused from demo-seed.ts)
 * IDS.department.rnd             // "demo-rnd"
 * IDS.employee.superAdmin        // "DEMO-SUPER-ADMIN"
 * ```
 */
export const IDS = Object.freeze({
  application: Object.freeze({
    draft: appDraft,
    inReview: appInReview,
    approved: appApproved,
    published: appPublished,
    withdrawn: appWithdrawn,
    archived: appArchived,
    /** All 20 application UUIDs in sequential status-group order. */
    all: ALL_APPS,
  }),

  /** 20 version UUIDs (index 0..19). */
  version: VERSIONS,

  /** 44 delivery UUIDs (index 0..43). */
  delivery: DELIVERIES,

  /** 5 review UUIDs (index 0..4). */
  review: REVIEWS,

  /** 5 review-queue UUIDs (index 0..4). */
  reviewQueue: REVIEW_QUEUES,

  /** 15 audience UUIDs (index 0..14). */
  audience: AUDIENCES,

  /** 10 rating UUIDs (index 0..9). */
  rating: RATINGS,

  /** 20 application comment UUIDs (index 0..19). */
  appComment: APP_COMMENTS,

  /** 5 application report UUIDs (index 0..4). */
  appReport: APP_REPORTS,

  /** 32 delivery-action UUIDs (index 0..31). */
  deliveryAction: DELIVERY_ACTIONS,

  demand: Object.freeze({
    draft: demandDraft,
    pendingReview: demandPendingReview,
    rejected: demandRejected,
    published: demandPublished,
    inProgress: demandInProgress,
    pilot: demandPilot,
    completed: demandCompleted,
    closed: demandClosed,
    merged: demandMerged,
    /** All 18 demand UUIDs in sequential status-group order. */
    all: DEMAND_ALL,
  }),

  /** 15 demand comment UUIDs (index 0..14). */
  demandComment: DEMAND_COMMENTS,

  /** 5 demand report UUIDs (index 0..4). */
  demandReport: DEMAND_REPORTS,

  /** 15 demand progress-update UUIDs (index 0..14). */
  demandProgress: DEMAND_PROGRESS,

  /** 5 demand pilot UUIDs (index 0..4). */
  demandPilot: DEMAND_PILOTS,

  /** 10 application audit-event UUIDs (index 0..9). */
  appAuditEvent: APP_AUDIT_EVENTS,

  /** 10 demand audit-event UUIDs (index 0..9). */
  demandAuditEvent: DEMAND_AUDIT_EVENTS,

  /** 20 notification UUIDs (index 0..19). */
  notification: NOTIFICATIONS,

  /** 40 behavior-event UUIDs (index 0..39). */
  behaviorEvent: BEHAVIOR_EVENTS,

  /** 6 analytics audit-event UUIDs (index 0..5). */
  analyticsAuditEvent: ANALYTICS_AUDIT_EVENTS,

  /** 3 analytics export-job UUIDs (index 0..2). */
  analyticsExportJob: ANALYTICS_EXPORT_JOBS,

  /** 2 Portal Skill UUIDs (0 published, 1 draft). */
  portalSkill: PORTAL_SKILLS,

  /** 2 Portal Skill version UUIDs (index 0..1). */
  portalSkillVersion: PORTAL_SKILL_VERSIONS,

  /** 1 Portal Skill file UUID. */
  portalSkillFile: PORTAL_SKILL_FILES,

  /** 2 Portal Plugin UUIDs (0 published, 1 draft). */
  portalPlugin: PORTAL_PLUGINS,

  /** 2 Portal Plugin version UUIDs (index 0..1). */
  portalPluginVersion: PORTAL_PLUGIN_VERSIONS,

  /** 2 Portal MCP UUIDs (0 published, 1 draft). */
  portalMcp: PORTAL_MCPS,

  /** 2 Portal MCP version UUIDs (index 0..1). */
  portalMcpVersion: PORTAL_MCP_VERSIONS,

  /** 4 Portal favorite UUIDs (app/skill/plugin/mcp). */
  portalFavorite: PORTAL_FAVORITES,

  /** 4 Portal resource comment UUIDs (skill root, skill reply, plugin, mcp). */
  portalResourceComment: PORTAL_RESOURCE_COMMENTS,

  /** 1 active App Hunt period UUID. */
  portalHuntPeriod: PORTAL_HUNT_PERIODS,

  /** 2 App Hunt entry UUIDs (index 0..1). */
  portalHuntEntry: PORTAL_HUNT_ENTRIES,

  /** 2 App Hunt vote UUIDs (index 0..1). */
  portalHuntVote: PORTAL_HUNT_VOTES,

  /** 2 LLM API key UUIDs (0 active, 1 disabled). */
  llmApiKey: LLM_API_KEYS,

  /** 20 analytics 事件型 metric keys。 */
  analyticsMetric: ANALYTICS_METRIC_KEYS,

  /** 3 analytics audience scope keys. */
  analyticsScope: ANALYTICS_SCOPE_KEYS,

  catalog: Object.freeze({
    category: CATEGORIES,
    tag: TAGS,
  }),

  department: DEPARTMENTS,
  employee: EMPLOYEES,
});
