import { useCallback, useEffect } from "react";
import { usePersistedState } from "../../DataTable/lib/persist";
import { filterParams, type FilterCondition } from "./filters";
import type { Schema } from "./schema";

/**
 * A list's applied filter conditions (`CrudFilterModal`'s output), kept in
 * step with a `useDataTable`'s `setFilters` as `?filter{...}=` params.
 * With `persistKey` the conditions are remembered in this browser under
 * `<persistKey>:conditions` (the chips need the conditions, not just the
 * params `useDataTable` remembers) and re-applied once restored - a no-op
 * when they already match what the table remembered, so its page stays.
 */
export function useSchemaFilters(
  schema: Schema,
  setFilters: (next: [string, string][]) => void,
  persistKey?: string,
): { conditions: FilterCondition[]; applyFilters: (next: FilterCondition[]) => void } {
  const [conditions, setConditions, restored] = usePersistedState<FilterCondition[]>(
    persistKey ? `${persistKey}:conditions` : undefined,
    [],
  );

  useEffect(() => {
    if (restored) setFilters(filterParams(schema, conditions));
  }, [restored, conditions, schema, setFilters]);

  const applyFilters = useCallback(
    (next: FilterCondition[]) => {
      setConditions(next);
      setFilters(filterParams(schema, next));
    },
    [schema, setConditions, setFilters],
  );

  return { conditions, applyFilters };
}
