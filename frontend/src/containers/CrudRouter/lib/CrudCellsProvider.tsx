import { useContext, useMemo, type ReactNode } from "react";
import { type CrudCells, CrudCellsContext, mergeCrudCells } from "./crudCells";

export interface CrudCellsProviderProps {
  cells: CrudCells;
  children: ReactNode;
}

/**
 * Lets a host change how a few cells of `CrudListScreen` (and the same
 * fields in `CrudDetailScreen`'s Details tab) look without its own page - e.g. a status column whose stored value alone is
 * misleading for some rows. Opt-in: without a provider every cell is the
 * schema's default. Nested providers stack per resource and field. Keep
 * `cells` stable (a module constant).
 */
function CrudCellsProvider({ cells, children }: CrudCellsProviderProps) {
  const parent = useContext(CrudCellsContext);
  const value = useMemo(() => mergeCrudCells(parent, cells), [parent, cells]);
  return <CrudCellsContext.Provider value={value}>{children}</CrudCellsContext.Provider>;
}

export default CrudCellsProvider;
