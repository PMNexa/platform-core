import { describe, expect, it, vi } from "vitest";
import { displayFieldOf, fetchRelationOptions, rowLabel } from "./relationOptions";
import type { SchemaField } from "./schema";

const field = (overrides: Partial<SchemaField>): SchemaField => ({
  name: "x",
  type: "string",
  required: false,
  read_only: false,
  label: "X",
  ...overrides,
});

const VI = "vi" as const;

const STARTED_AT = "2026-12-02T15:27:00.937218+07:00";
const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

describe("rowLabel", () => {
  it("uses the schema's display field, else the id", () => {
    expect(rowLabel({ id: 1, name: "Acme" }, "name")).toBe("Acme");
    expect(rowLabel({ id: 1, value: 42 }, "value")).toBe("42");
    expect(rowLabel({ id: 1, name: "" }, "name")).toBe("1");
    expect(rowLabel({ id: 1, name: "Acme" })).toBe("1");
  });

  it("formats the value by its field's type when given the field", () => {
    const startedAt = field({ name: "started_at", type: "datetime" });
    expect(rowLabel({ id: 8836, started_at: STARTED_AT }, startedAt)).toBe(DATE_TIME.format(new Date(STARTED_AT)));
    expect(rowLabel({ id: 8836, started_at: STARTED_AT }, startedAt)).not.toContain("T15:27");
    const status = field({ name: "status", choices: [{ value: "in_progress", label: "In progress" }] });
    expect(rowLabel({ id: 1, status: "in_progress" }, status)).toBe("In progress");
    expect(rowLabel({ id: 1, name: "Acme" }, field({ name: "name" }))).toBe("Acme");
  });

  it("falls back to the id when the field's value is empty", () => {
    const startedAt = field({ name: "started_at", type: "datetime" });
    expect(rowLabel({ id: 8836, started_at: null }, startedAt)).toBe("8836");
    expect(rowLabel({ id: 8836, started_at: "" }, startedAt)).toBe("8836");
  });

  it("words a boolean display field in the given language, English without", () => {
    const active = field({ name: "active", type: "boolean" });
    expect(rowLabel({ id: 1, active: true }, active, VI)).toBe("Có");
    expect(rowLabel({ id: 1, active: false }, active, VI)).toBe("Không");
    expect(rowLabel({ id: 1, active: true }, active)).toBe("Yes");
    expect(rowLabel({ id: 1, active: false }, active)).toBe("No");
  });
});

describe("displayFieldOf", () => {
  it("finds the display field in the schema, else keeps its name", () => {
    const startedAt = field({ name: "started_at", type: "datetime" });
    expect(displayFieldOf({ display_field: "started_at", fields: [field({ name: "id" }), startedAt] })).toBe(startedAt);
    expect(displayFieldOf({ display_field: "title", fields: [] })).toBe("title");
    expect(displayFieldOf({ fields: [startedAt] })).toBeUndefined();
    expect(displayFieldOf(null)).toBeUndefined();
  });
});

describe("fetchRelationOptions", () => {
  it("labels options by the related schema's display field, fetching that schema once", async () => {
    const request = vi.fn().mockImplementation(async (path: string) =>
      path.endsWith("/schema") ? { display_field: "title", fields: [] } : { items: [{ id: "g1", title: "Ship v1" }] },
    );
    expect(await fetchRelationOptions("/api/v1/goals", request)).toEqual([{ value: "g1", label: "Ship v1" }]);
    await fetchRelationOptions("/api/v1/goals", request);
    expect(request.mock.calls.filter(([path]) => path === "/api/v1/goals/schema")).toHaveLength(1);
  });

  it("formats a datetime display field in the option labels", async () => {
    const request = vi.fn().mockImplementation(async (path: string) =>
      path.endsWith("/schema")
        ? { display_field: "started_at", fields: [field({ name: "started_at", type: "datetime" })] }
        : { items: [{ id: 8836, started_at: STARTED_AT }] },
    );
    expect(await fetchRelationOptions("/api/v1/fetch-runs", request)).toEqual([{ value: "8836", label: DATE_TIME.format(new Date(STARTED_AT)) }]);
  });

  it("words a boolean display field in the option labels in the given language", async () => {
    const request = vi.fn().mockImplementation(async (path: string) =>
      path.endsWith("/schema")
        ? { display_field: "active", fields: [field({ name: "active", type: "boolean" })] }
        : { items: [{ id: "b1", active: true }, { id: "b2", active: false }] },
    );
    expect(await fetchRelationOptions("/api/v1/flags", request, VI)).toEqual([
      { value: "b1", label: "Có" },
      { value: "b2", label: "Không" },
    ]);
  });
});
