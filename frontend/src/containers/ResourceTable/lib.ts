import type { DataTableColumn } from "../DataTable";

/**
 * One column of a `ResourceTable`:
 * - a field name (`"plant_code"`) - the column the schema describes (header = the field's label, its type's formatting, sortable);
 * - an object whose `key` is a field name - that column with some of it replaced (`header`, `render`, `align`...);
 * - an object whose `key` is NOT a field - a column of your own (give it a `header` and a `render`); it can't be filtered on, and is sortable only with a `sortKey`/`sortable`.
 */
export type ResourceTableColumn<T> = string | (Partial<DataTableColumn<T>> & { key: string });

/** Fixed query params of a `ResourceTable` - a record or `[key, value]` pairs. */
export type FixedFilters = Record<string, string | number | boolean> | [string, string][];

/** `url` plus `filters` (a record or pairs), keeping any query already on `url`. */
export function withFixedFilters(url: string, filters?: FixedFilters): string {
  const pairs = !filters ? [] : Array.isArray(filters) ? filters : Object.entries(filters).map(([key, value]) => [key, String(value)] as [string, string]);
  if (pairs.length === 0) return url;
  const query = pairs.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
  return `${url}${url.includes("?") ? "&" : "?"}${query}`;
}

/**
 * `columns` resolved against the schema's own (`createSchemaColumns`):
 * field names and overrides take the field's column, custom keys stand
 * alone; `defaultColumns` (when given) decides what starts hidden.
 */
export function resolveColumns<T>(
  schemaColumns: DataTableColumn<T>[],
  columns: ResourceTableColumn<T>[] | undefined,
  defaultColumns: string[] | undefined,
): DataTableColumn<T>[] {
  const byKey = new Map(schemaColumns.map((column) => [column.key, column]));
  const resolved: DataTableColumn<T>[] = !columns
    ? schemaColumns
    : columns.flatMap((entry): DataTableColumn<T>[] => {
        if (typeof entry === "string") {
          const column = byKey.get(entry);
          return column ? [column] : [];
        }
        const field = byKey.get(entry.key);
        if (field) return [{ ...field, ...entry }];
        return [{ header: entry.key, sortable: Boolean(entry.sortKey), ...entry }];
      });
  if (!defaultColumns) return resolved;
  const shown = new Set(defaultColumns);
  return resolved.map((column) => ({ ...column, hidden: !shown.has(column.key) }));
}
