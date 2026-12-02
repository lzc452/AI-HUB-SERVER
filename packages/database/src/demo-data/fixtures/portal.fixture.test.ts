import { describe, expect, it } from "vitest";
import { buildPortalFixture } from "./portal.fixture.js";

const ANCHOR = new Date("2025-06-15T12:00:00.000Z");

describe("buildPortalFixture", () => {
  const fixture = buildPortalFixture(ANCHOR);

  // ── counts ────────────────────────────────────────────────────────────────

  it("produces 2 skills, 2 skill versions, 1 skill file", () => {
    expect(fixture.skills).toHaveLength(2);
    expect(fixture.skillVersions).toHaveLength(2);
    expect(fixture.skillFiles).toHaveLength(1);
  });

  it("produces 2 plugins and 2 plugin versions", () => {
    expect(fixture.plugins).toHaveLength(2);
    expect(fixture.pluginVersions).toHaveLength(2);
  });

  it("produces 2 mcps and 2 mcp versions", () => {
    expect(fixture.mcps).toHaveLength(2);
    expect(fixture.mcpVersions).toHaveLength(2);
  });

  it("produces 4 favorites covering app/skill/plugin/mcp", () => {
    expect(fixture.favorites).toHaveLength(4);
    const types = new Set(fixture.favorites.map((f) => f.resource_type));
    expect(types).toEqual(new Set(["app", "skill", "plugin", "mcp"]));
  });

  it("produces 4 portal resource comments", () => {
    expect(fixture.resourceComments).toHaveLength(4);
  });

  it("produces 1 hunt period, 2 entries, 2 active votes", () => {
    expect(fixture.huntPeriods).toHaveLength(1);
    expect(fixture.huntEntries).toHaveLength(2);
    expect(fixture.huntVotes).toHaveLength(2);
    expect(fixture.huntVotes.every((v) => v.active)).toBe(true);
  });

  it("produces 2 llm api keys (active + disabled)", () => {
    expect(fixture.llmApiKeys).toHaveLength(2);
    const statuses = new Set(fixture.llmApiKeys.map((k) => k.status));
    expect(statuses).toEqual(new Set(["active", "disabled"]));
  });

  // ── uniqueness ─────────────────────────────────────────────────────────────

  it("all root resource ids are unique", () => {
    const ids = [
      ...fixture.skills.map((s) => s.skill_id),
      ...fixture.plugins.map((p) => p.plugin_id),
      ...fixture.mcps.map((m) => m.mcp_id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("favorite (resource_type, resource_id) pairs are unique", () => {
    const pairs = fixture.favorites.map(
      (f) => `${f.resource_type}:${f.resource_id}`,
    );
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  // ── FK resolution ──────────────────────────────────────────────────────────

  it("skill versions reference existing skills", () => {
    const skillIds = new Set(fixture.skills.map((s) => s.skill_id));
    for (const v of fixture.skillVersions) {
      expect(skillIds.has(v.skill_id)).toBe(true);
    }
  });

  it("skill file references the published skill version", () => {
    const versionIds = new Set(
      fixture.skillVersions.map((v) => v.skill_version_id),
    );
    for (const f of fixture.skillFiles) {
      expect(versionIds.has(f.skill_version_id)).toBe(true);
    }
  });

  it("plugin/mcp versions reference their parent resources", () => {
    const pluginIds = new Set(fixture.plugins.map((p) => p.plugin_id));
    const mcpIds = new Set(fixture.mcps.map((m) => m.mcp_id));
    for (const v of fixture.pluginVersions) {
      expect(pluginIds.has(v.plugin_id)).toBe(true);
    }
    for (const v of fixture.mcpVersions) {
      expect(mcpIds.has(v.mcp_id)).toBe(true);
    }
  });

  it("comment reply shares the parent skill resource", () => {
    const byId = new Map(
      fixture.resourceComments.map((c) => [c.comment_id, c]),
    );
    const replies = fixture.resourceComments.filter(
      (c) => c.parent_comment_id !== null,
    );
    expect(replies.length).toBe(1);
    for (const reply of replies) {
      const parent = byId.get(reply.parent_comment_id!);
      expect(parent).toBeDefined();
      expect(reply.resource_type).toBe(parent!.resource_type);
      expect(reply.resource_id).toBe(parent!.resource_id);
    }
  });

  it("hunt entries and votes reference the active period", () => {
    const periodIds = new Set(fixture.huntPeriods.map((p) => p.period_id));
    const entryIds = new Set(fixture.huntEntries.map((e) => e.entry_id));
    for (const e of fixture.huntEntries) {
      expect(periodIds.has(e.period_id)).toBe(true);
    }
    for (const v of fixture.huntVotes) {
      expect(periodIds.has(v.period_id)).toBe(true);
      expect(entryIds.has(v.entry_id)).toBe(true);
    }
  });

  // ── key shape ───────────────────────────────────────────────────────────────

  it("api key prefix is 16 chars and hash is 64-hex", () => {
    for (const key of fixture.llmApiKeys) {
      expect(key.key_prefix).toHaveLength(16);
      expect(key.key_prefix.startsWith("sk-aihub-")).toBe(true);
      expect(/^[0-9a-f]{64}$/.test(key.key_hash)).toBe(true);
    }
  });

  it("disabled key has disabled_at set and null limits", () => {
    const disabled = fixture.llmApiKeys.find((k) => k.status === "disabled");
    expect(disabled).toBeDefined();
    expect(disabled!.disabled_at).not.toBeNull();
    expect(disabled!.rpm_limit).toBeNull();
    expect(disabled!.daily_token_limit).toBeNull();
  });

  // ── employees ──────────────────────────────────────────────────────────────

  it("all owner/author/nominator employees are the two demo accounts", () => {
    const valid = new Set(["DEMO-EMPLOYEE", "DEMO-SUPER-ADMIN"]);
    for (const s of fixture.skills)
      expect(valid.has(s.owner_employee_id)).toBe(true);
    for (const p of fixture.plugins)
      expect(valid.has(p.owner_employee_id)).toBe(true);
    for (const m of fixture.mcps)
      expect(valid.has(m.owner_employee_id)).toBe(true);
    for (const c of fixture.resourceComments) {
      expect(valid.has(c.author_employee_id)).toBe(true);
    }
    for (const e of fixture.huntEntries) {
      expect(valid.has(e.nominated_by_employee_id)).toBe(true);
    }
    for (const k of fixture.llmApiKeys)
      expect(valid.has(k.employee_id)).toBe(true);
  });

  // ── immutability ───────────────────────────────────────────────────────────

  it("returns distinct arrays on each call", () => {
    const second = buildPortalFixture(ANCHOR);
    expect(fixture.skills).not.toBe(second.skills);
    expect(fixture.favorites).not.toBe(second.favorites);
    expect(fixture.llmApiKeys).not.toBe(second.llmApiKeys);
  });
});
