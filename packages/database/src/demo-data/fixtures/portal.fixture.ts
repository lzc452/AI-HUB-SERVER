import { createHmac } from "node:crypto";
import type { Insertable } from "kysely";
import type { DatabaseSchema } from "../../schema.js";
import { IDS } from "../ids.js";
import { daysAgo, daysFromNow } from "../time-utils.js";
import { DEMO_ACCOUNT_DEFINITIONS } from "../../demo-seed.js";

// ── helpers ──────────────────────────────────────────────────────────────────

const EMP = Object.freeze({
  employee: DEMO_ACCOUNT_DEFINITIONS[0]!.employeeId,
  superAdmin: DEMO_ACCOUNT_DEFINITIONS[1]!.employeeId,
});

/**
 * 仅用于本地演示 Key 摘要的固定 HMAC 密钥。
 *
 * 这不是生产密钥：库内只存 HMAC-SHA256 摘要，明文不出现在种子与文档中；
 * 生产环境由 `LLM_GATEWAY_HMAC_SECRET` 注入，校验逻辑见 api-key.hasher.ts。
 */
const DEMO_KEY_HMAC_SECRET =
  "ai-hub-local-demo-hmac-secret-replace-before-shared-use";

const demoKeyHash = (plaintext: string): string =>
  createHmac("sha256", DEMO_KEY_HMAC_SECRET)
    .update(plaintext, "utf8")
    .digest("hex");

type SkillRow = Insertable<DatabaseSchema["portal_skills"]>;
type SkillVersionRow = Insertable<DatabaseSchema["portal_skill_versions"]>;
type SkillFileRow = Insertable<DatabaseSchema["portal_skill_files"]>;
type PluginRow = Insertable<DatabaseSchema["portal_plugins"]>;
type PluginVersionRow = Insertable<DatabaseSchema["portal_plugin_versions"]>;
type McpRow = Insertable<DatabaseSchema["portal_mcps"]>;
type McpVersionRow = Insertable<DatabaseSchema["portal_mcp_versions"]>;
type FavoriteRow = Insertable<DatabaseSchema["portal_favorites"]>;
type ResourceCommentRow = Insertable<
  DatabaseSchema["portal_resource_comments"]
>;
type HuntPeriodRow = Insertable<DatabaseSchema["portal_app_hunt_periods"]>;
type HuntEntryRow = Insertable<DatabaseSchema["portal_app_hunt_entries"]>;
type HuntVoteRow = Insertable<DatabaseSchema["portal_app_hunt_votes"]>;
type ApiKeyRow = Insertable<DatabaseSchema["llm_api_keys"]>;

export interface PortalFixtureData {
  skills: SkillRow[];
  skillVersions: SkillVersionRow[];
  skillFiles: SkillFileRow[];
  plugins: PluginRow[];
  pluginVersions: PluginVersionRow[];
  mcps: McpRow[];
  mcpVersions: McpVersionRow[];
  favorites: FavoriteRow[];
  resourceComments: ResourceCommentRow[];
  huntPeriods: HuntPeriodRow[];
  huntEntries: HuntEntryRow[];
  huntVotes: HuntVoteRow[];
  llmApiKeys: ApiKeyRow[];
}

// ── resource definitions ──────────────────────────────────────────────────────

interface ResourceDef {
  slug: string;
  name: string;
  summary: string;
  status: SkillRow["status"];
  owner: string;
  metadata: Record<string, unknown>;
}

const SKILL_DEFS: readonly ResourceDef[] = Object.freeze([
  {
    slug: "code-review-helper",
    name: "代码审查助手",
    summary: "识别变更风险并给出评审建议的本地演示技能",
    status: "published",
    owner: EMP.employee,
    metadata: { category: "dev_tools", tags: ["ai", "security"] },
  },
  {
    slug: "meeting-notes-skill",
    name: "会议纪要技能",
    summary: "待评审的会议纪要整理演示技能",
    status: "draft",
    owner: EMP.superAdmin,
    metadata: { category: "collaboration", tags: ["meeting"] },
  },
]);

const PLUGIN_DEFS: readonly ResourceDef[] = Object.freeze([
  {
    slug: "jira-bridge",
    name: "Jira 桥接插件",
    summary: "演示用外部系统桥接插件，无真实内网地址",
    status: "published",
    owner: EMP.employee,
    metadata: { vendor: "internal", configSchema: { host: "string" } },
  },
  {
    slug: "mail-digest",
    name: "邮件摘要插件",
    summary: "草稿状态的邮件摘要演示插件",
    status: "draft",
    owner: EMP.superAdmin,
    metadata: { vendor: "internal" },
  },
]);

const MCP_DEFS: readonly ResourceDef[] = Object.freeze([
  {
    slug: "knowledge-base-mcp",
    name: "知识库 MCP",
    summary: "演示用知识库检索 MCP 服务",
    status: "published",
    owner: EMP.employee,
    metadata: { transport: "stdio", tools: ["search"] },
  },
  {
    slug: "crm-mcp",
    name: "CRM MCP",
    summary: "草稿状态的 CRM 集成演示 MCP",
    status: "draft",
    owner: EMP.superAdmin,
    metadata: { transport: "http" },
  },
]);

const VERSION_SCANS = Object.freeze(["passed", "pending"] as const);

// ── fixture builder ──────────────────────────────────────────────────────────

export function buildPortalFixture(anchor: Date): PortalFixtureData {
  const skills: SkillRow[] = SKILL_DEFS.map((def, i) => ({
    skill_id: IDS.portalSkill[i]!,
    owner_employee_id: def.owner,
    skill_slug: def.slug,
    name: def.name,
    summary: def.summary,
    metadata: def.metadata,
    status: def.status,
    current_version_id:
      def.status === "published" ? IDS.portalSkillVersion[0]! : null,
    created_at: daysAgo(anchor, 20 - i * 3),
    updated_at: daysAgo(anchor, 20 - i * 3),
  }));

  const skillVersions: SkillVersionRow[] = SKILL_DEFS.map((def, i) => ({
    skill_version_id: IDS.portalSkillVersion[i]!,
    skill_id: IDS.portalSkill[i]!,
    version: i === 0 ? "1.0.0" : "0.1.0",
    changelog: i === 0 ? "首次发布" : "草稿提交",
    metadata: { entrypoint: "index.ts", runtime: "node" },
    scan_status: VERSION_SCANS[i]!,
    created_by_employee_id: def.owner,
    created_at: daysAgo(anchor, 18 - i * 3),
  }));

  const skillFiles: SkillFileRow[] = [
    {
      skill_file_id: IDS.portalSkillFile[0]!,
      skill_version_id: IDS.portalSkillVersion[0]!,
      name: "index.ts",
      storage_key: `skills/${IDS.portalSkill[0]}/1.0.0/index.ts`,
      mime_type: "text/typescript",
      size_bytes: 4096,
      sha256: "a".repeat(64),
      scan_status: "passed",
      created_at: daysAgo(anchor, 18),
    },
  ];

  const plugins: PluginRow[] = PLUGIN_DEFS.map((def, i) => ({
    plugin_id: IDS.portalPlugin[i]!,
    owner_employee_id: def.owner,
    plugin_slug: def.slug,
    name: def.name,
    summary: def.summary,
    metadata: def.metadata,
    status: def.status,
    current_version_id:
      def.status === "published" ? IDS.portalPluginVersion[0]! : null,
    created_at: daysAgo(anchor, 16 - i * 3),
    updated_at: daysAgo(anchor, 16 - i * 3),
  }));

  const pluginVersions: PluginVersionRow[] = PLUGIN_DEFS.map((def, i) => ({
    plugin_version_id: IDS.portalPluginVersion[i]!,
    plugin_id: IDS.portalPlugin[i]!,
    version: i === 0 ? "1.0.0" : "0.1.0",
    changelog: i === 0 ? "首次发布" : "草稿提交",
    metadata: {},
    scan_status: VERSION_SCANS[i]!,
    created_by_employee_id: def.owner,
    created_at: daysAgo(anchor, 15 - i * 3),
  }));

  const mcps: McpRow[] = MCP_DEFS.map((def, i) => ({
    mcp_id: IDS.portalMcp[i]!,
    owner_employee_id: def.owner,
    mcp_slug: def.slug,
    name: def.name,
    summary: def.summary,
    metadata: def.metadata,
    status: def.status,
    current_version_id:
      def.status === "published" ? IDS.portalMcpVersion[0]! : null,
    created_at: daysAgo(anchor, 14 - i * 3),
    updated_at: daysAgo(anchor, 14 - i * 3),
  }));

  const mcpVersions: McpVersionRow[] = MCP_DEFS.map((def, i) => ({
    mcp_version_id: IDS.portalMcpVersion[i]!,
    mcp_id: IDS.portalMcp[i]!,
    version: i === 0 ? "1.0.0" : "0.1.0",
    changelog: i === 0 ? "首次发布" : "草稿提交",
    metadata: {},
    scan_status: VERSION_SCANS[i]!,
    created_by_employee_id: def.owner,
    created_at: daysAgo(anchor, 13 - i * 3),
  }));

  // ── favorites: app / skill / plugin / mcp 各一 ─────────────────────────────

  const favorites: FavoriteRow[] = [
    {
      favorite_id: IDS.portalFavorite[0]!,
      employee_id: EMP.employee,
      resource_type: "app",
      // 挂到第二个已发布应用：T01 Portal e2e 的 D1 收藏开关以首页首个已发布应用
      // （published[0]）为未收藏基线，种子若预先收藏 published[0] 会令新鲜种子下
      // 首次点击变成取消收藏，D1 判定未生效。fixture 与 e2e 基线解耦到 index 1。
      resource_id: IDS.application.published[1]!,
      created_at: daysAgo(anchor, 3),
    },
    {
      favorite_id: IDS.portalFavorite[1]!,
      employee_id: EMP.employee,
      resource_type: "skill",
      resource_id: IDS.portalSkill[0]!,
      created_at: daysAgo(anchor, 3),
    },
    {
      favorite_id: IDS.portalFavorite[2]!,
      employee_id: EMP.employee,
      resource_type: "plugin",
      resource_id: IDS.portalPlugin[0]!,
      created_at: daysAgo(anchor, 2),
    },
    {
      favorite_id: IDS.portalFavorite[3]!,
      employee_id: EMP.superAdmin,
      resource_type: "mcp",
      resource_id: IDS.portalMcp[0]!,
      created_at: daysAgo(anchor, 2),
    },
  ];

  // ── portal comments: skill root + reply, plugin root, mcp root ────────────

  const resourceComments: ResourceCommentRow[] = [
    {
      comment_id: IDS.portalResourceComment[0]!,
      resource_type: "skill",
      resource_id: IDS.portalSkill[0]!,
      parent_comment_id: null,
      author_employee_id: EMP.employee,
      body: "检索结果准确，建议补充更多示例。",
      hidden_at: null,
      created_at: daysAgo(anchor, 4),
      updated_at: daysAgo(anchor, 4),
    },
    {
      comment_id: IDS.portalResourceComment[1]!,
      resource_type: "skill",
      resource_id: IDS.portalSkill[0]!,
      parent_comment_id: IDS.portalResourceComment[0]!,
      author_employee_id: EMP.superAdmin,
      body: "感谢反馈，下一版本会扩充示例集。",
      hidden_at: null,
      created_at: daysAgo(anchor, 3),
      updated_at: daysAgo(anchor, 3),
    },
    {
      comment_id: IDS.portalResourceComment[2]!,
      resource_type: "plugin",
      resource_id: IDS.portalPlugin[0]!,
      parent_comment_id: null,
      author_employee_id: EMP.employee,
      body: "桥接配置流程清晰，演示可用。",
      hidden_at: null,
      created_at: daysAgo(anchor, 2),
      updated_at: daysAgo(anchor, 2),
    },
    {
      comment_id: IDS.portalResourceComment[3]!,
      resource_type: "mcp",
      resource_id: IDS.portalMcp[0]!,
      parent_comment_id: null,
      author_employee_id: EMP.superAdmin,
      body: "知识库检索延迟符合预期。",
      hidden_at: null,
      created_at: daysAgo(anchor, 1),
      updated_at: daysAgo(anchor, 1),
    },
  ];

  // ── App Hunt: 1 active period, 2 entries, 2 active votes ───────────────────

  const huntPeriods: HuntPeriodRow[] = [
    {
      period_id: IDS.portalHuntPeriod[0]!,
      name: "本地演示应用海选",
      starts_at: daysAgo(anchor, 30),
      ends_at: daysFromNow(anchor, 30),
      status: "active",
      created_at: daysAgo(anchor, 30),
    },
  ];

  const huntEntries: HuntEntryRow[] = [
    {
      entry_id: IDS.portalHuntEntry[0]!,
      period_id: IDS.portalHuntPeriod[0]!,
      application_id: IDS.application.published[0]!,
      nominated_by_employee_id: EMP.employee,
      created_at: daysAgo(anchor, 12),
    },
    {
      entry_id: IDS.portalHuntEntry[1]!,
      period_id: IDS.portalHuntPeriod[0]!,
      application_id: IDS.application.published[1]!,
      nominated_by_employee_id: EMP.superAdmin,
      created_at: daysAgo(anchor, 11),
    },
  ];

  const huntVotes: HuntVoteRow[] = [
    {
      vote_id: IDS.portalHuntVote[0]!,
      period_id: IDS.portalHuntPeriod[0]!,
      entry_id: IDS.portalHuntEntry[0]!,
      employee_id: EMP.employee,
      active: true,
      created_at: daysAgo(anchor, 10),
      updated_at: daysAgo(anchor, 10),
    },
    {
      vote_id: IDS.portalHuntVote[1]!,
      period_id: IDS.portalHuntPeriod[0]!,
      entry_id: IDS.portalHuntEntry[1]!,
      employee_id: EMP.superAdmin,
      active: true,
      created_at: daysAgo(anchor, 9),
      updated_at: daysAgo(anchor, 9),
    },
  ];

  // ── model-service API keys: 1 active, 1 disabled ────────────────────────────

  const plaintexts = [
    "sk-aihub-demo-00000000000000000001",
    "sk-aihub-demo-00000000000000000002",
  ] as const;

  const llmApiKeys: ApiKeyRow[] = [
    {
      key_id: IDS.llmApiKey[0]!,
      employee_id: EMP.employee,
      name: "本地开发 Key",
      key_prefix: plaintexts[0]!.slice(0, 16),
      key_hash: demoKeyHash(plaintexts[0]!),
      status: "active",
      rpm_limit: 60,
      tpm_limit: 1_000_000,
      daily_token_limit: "2000000",
      expires_at: null,
      last_used_at: null,
      rotated_from_key_id: null,
      created_at: daysAgo(anchor, 6),
      updated_at: daysAgo(anchor, 6),
      disabled_at: null,
    },
    {
      key_id: IDS.llmApiKey[1]!,
      employee_id: EMP.superAdmin,
      name: "停用示例 Key",
      key_prefix: plaintexts[1]!.slice(0, 16),
      key_hash: demoKeyHash(plaintexts[1]!),
      status: "disabled",
      rpm_limit: null,
      tpm_limit: null,
      daily_token_limit: null,
      expires_at: null,
      last_used_at: null,
      rotated_from_key_id: null,
      created_at: daysAgo(anchor, 8),
      updated_at: daysAgo(anchor, 5),
      disabled_at: daysAgo(anchor, 5),
    },
  ];

  return {
    skills,
    skillVersions,
    skillFiles,
    plugins,
    pluginVersions,
    mcps,
    mcpVersions,
    favorites,
    resourceComments,
    huntPeriods,
    huntEntries,
    huntVotes,
    llmApiKeys,
  };
}
