import { createContext, useContext, type ReactNode } from "react";

/**
 * One cell of the generic CRUD list (and the same field on the detail
 * page's "Details" tab), drawn by the host instead of the schema's default. Return `undefined` to keep the default for that row
 * (e.g. only a few rows need a different label). Set with `CrudCellsProvider`.
 */
export type CrudCellRender = (row: Record<string, unknown>) => ReactNode | undefined;

/** Resource (the API path's last segment, e.g. `"fetch-runs"`) -> field name -> renderer. */
export type CrudCells = Record<string, Record<string, CrudCellRender>>;

export const CrudCellsContext = createContext<CrudCells>({});
const NONE: Record<string, CrudCellRender> = {};

/** The host's renderers for one resource's list and detail page (empty without a `CrudCellsProvider`). */
export function useCrudCells(resource: string): Record<string, CrudCellRender> {
  return useContext(CrudCellsContext)[resource] ?? NONE;
}

export function mergeCrudCells(parent: CrudCells, cells: CrudCells): CrudCells {
  const merged: CrudCells = { ...parent };
  for (const [resource, fields] of Object.entries(cells)) merged[resource] = { ...parent[resource], ...fields };
  return merged;
}
