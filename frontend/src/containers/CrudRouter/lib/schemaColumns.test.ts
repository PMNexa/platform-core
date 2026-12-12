import { describe, expect, it } from "vitest";
import type { Schema } from "./schema";
import { createSchemaColumns, withRelationIncludes } from "./schemaColumns";

const SCHEMA: Schema = {
  fields: [
    { name: "id", type: "string", required: false, read_only: true, label: "Id" },
    { name: "name", type: "string", required: true, read_only: false, label: "Name" },
    { name: "goal", type: "relation", required: true, read_only: true, label: "Goal", many: false, related_endpoint: "/api/v1/goals" },
    { name: "org", type: "relation", required: false, read_only: true, label: "Org", many: false, related_endpoint: null },
    { name: "check_ins", type: "relation", required: false, read_only: true, label: "Check-ins", many: true, related_endpoint: "/api/v1/check-ins" },
  ],
};

describe("withRelationIncludes", () => {
  it("sideloads to-one relations with a registered endpoint", () => {
    expect(withRelationIncludes("/api/v1/metrics", SCHEMA)).toBe("/api/v1/metrics?include[]=goal");
  });

  it("appends to an existing query and skips named relations", () => {
    expect(withRelationIncludes("/api/v1/metrics?filter{x}=1", SCHEMA)).toBe("/api/v1/metrics?filter{x}=1&include[]=goal");
    expect(withRelationIncludes("/api/v1/metrics", SCHEMA, ["goal"])).toBe("/api/v1/metrics");
  });
});

describe("createSchemaColumns", () => {
  it("labels a sideloaded relation with the related display field", () => {
    const goal = createSchemaColumns(SCHEMA, { "/api/v1/goals": "title" }).find((column) => column.key === "goal");
    expect(goal?.render?.({ goal: { id: "g1", title: "Run a marathon" } })).toBe("Run a marathon");
    expect(goal?.render?.({ goal: { id: "g1", title: "" } })).toBe("g1");
    expect(goal?.render?.({ goal: "g1" })).toBe("g1");
    expect(goal?.render?.({ goal: null })).toBe("—");
  });

  it("formats a sideloaded relation's datetime display field", () => {
    const startedAt = { name: "started_at", type: "datetime", required: false, read_only: true, label: "Started at" } as const;
    const iso = "2026-12-02T15:27:00.937218+07:00";
    const goal = createSchemaColumns(SCHEMA, { "/api/v1/goals": startedAt }).find((column) => column.key === "goal");
    expect(goal?.render?.({ goal: { id: 8836, started_at: iso } })).toBe(
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)),
    );
  });

  it("words a sideloaded relation's boolean display field in the given language", () => {
    const active = { name: "active", type: "boolean", required: false, read_only: true, label: "Active" } as const;
    const goal = createSchemaColumns(SCHEMA, { "/api/v1/goals": active }, {}, "vi").find((column) => column.key === "goal");
    expect(goal?.render?.({ goal: { id: "g1", active: true } })).toBe("Có");
    expect(goal?.render?.({ goal: { id: "g1", active: false } })).toBe("Không");
  });

  it("labels a bare cross-module id from the looked-up labels", () => {
    const owner = { name: "org_id", type: "relation", required: false, read_only: false, label: "Org", many: false, related_model: null, related_endpoint: "/api/v1/orgs" } as const;
    const column = createSchemaColumns({ fields: [owner] }, {}, { "/api/v1/orgs/o1": "Acme" })[0];
    expect(column.render?.({ org_id: "o1" })).toBe("Acme");
    expect(column.render?.({ org_id: "o2" })).toBe("o2");
  });

  it("leaves out id and to-many relations", () => {
    expect(createSchemaColumns(SCHEMA).map((column) => column.key)).toEqual(["name", "goal", "org"]);
  });

  it("hides a list column by default and shows its size", () => {
    const schema: Schema = {
      fields: [{ name: "segments", type: "list", required: false, read_only: false, label: "Segments", items: { type: "object", fields: [] } }],
    };
    const [column] = createSchemaColumns<Record<string, unknown>>(schema);
    expect(column.hidden).toBe(true);
    expect(column.render?.({ segments: [{}, {}, {}] })).toBe("3 items");
    expect(column.render?.({ segments: [{}] })).toBe("1 item");
  });
});
