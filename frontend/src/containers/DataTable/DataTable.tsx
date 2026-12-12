import type { ReactNode } from "react";
import FormControl from "../../components/atoms/FormControl";
import Spinner from "../../components/atoms/Spinner";
import Alert from "../../components/molecules/Alert";
import EmptyState from "../../components/organisms/EmptyState";
import Pagination from "../../components/organisms/Pagination";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "../../components/organisms/Table";
import { useT } from "../../i18n";
import ColumnPicker from "./ColumnPicker";
import messages from "./messages";
import { sortDirectionForColumn } from "./lib/query";
import type { DataTableColumn, DataTableConfig } from "./lib/types";
import { useDataTable, type DataTableState } from "./lib/useDataTable";

/** Every cell is capped at this many lines unless its column says otherwise (`clamp`). */
export const DEFAULT_CLAMP_LINES = 2;
/** A text cell longer than this gets its full value as a hover tooltip. */
const CLAMP_TITLE_MIN = 40;

function cellTitle(value: unknown): string | undefined {
  return typeof value === "string" && value.length > CLAMP_TITLE_MIN ? value : undefined;
}

/** A header's label; with a `hint`, dotted-underlined and explained on hover. */
function headerWithHint<T>(column: DataTableColumn<T>) {
  if (!column.hint) return column.header;
  return (
    <span title={column.hint} style={{ cursor: "help", textDecoration: "underline dotted", textUnderlineOffset: "3px" }}>
      {column.header}
    </span>
  );
}

/** What to render where the rows would be when the page is empty - a caller that knows what the rows are says so (`CrudListScreen`: the resource's name, its "New" link). @default an `EmptyState` reading "No results." (in the UI language) */
interface DataTableEmpty {
  empty?: ReactNode;
  /** The `<table>`'s caption, visually hidden - its accessible name (e.g. for `getByRole("table", { name })`). */
  caption?: string;
}

export type DataTableProps<T> =
  | ({ config: DataTableConfig<T>; table?: undefined } & DataTableEmpty)
  | ({
      /**
       * A `useDataTable(config)` instance the CALLER already owns -
       * lets a host render its own UI (e.g. `CrudListScreen` puts the
       * search box, `ColumnPicker` and `Pagination` in a `Card`'s
       * header/footer) against the SAME state this component reads,
       * instead of two independent `useDataTable` instances silently
       * drifting apart. Mutually exclusive with `config` - pass one or
       * the other, never both.
       *
       * Passing `table` also switches this component to BARE mode: no
       * toolbar (search/`ColumnPicker`), no `Pagination` - just the
       * `<Table>` itself (plus the loading/error/no-results messages,
       * which are data-dependent content, not chrome). The assumption
       * is that a caller lifting the hook this way is already taking
       * over that chrome, same as `CrudListScreen` does; `config` mode
       * stays fully self-contained for a simpler, no-`Card` consumer.
       */
      table: DataTableState<T>;
      config?: undefined;
    } & DataTableEmpty);

/**
 * The feature: `Table`'s presentational pieces (`components/organisms/
 * Table`) wired to `useDataTable`'s state - a real, fetched, paginated,
 * sortable, searchable list from one `DataTableConfig`. See that hook's
 * own docstring for the state; this file only renders it
 * (plus `ColumnPicker`/`Pagination`, this container's own two extracted
 * pieces). A thin dispatcher on `config` vs `table` - `useDataTable`
 * can't be called conditionally, so the two modes are two components,
 * not one `if` inside a single component's body.
 */
function DataTable<T>(props: DataTableProps<T>) {
  if (props.table) return <DataTableView table={props.table} bare empty={props.empty} caption={props.caption} />;
  return <DataTableWithOwnState config={props.config} empty={props.empty} caption={props.caption} />;
}

function DataTableWithOwnState<T>({ config, empty, caption }: { config: DataTableConfig<T> } & DataTableEmpty) {
  const table = useDataTable(config);
  return <DataTableView table={table} empty={empty} caption={caption} />;
}

function DataTableView<T>({ table, bare = false, empty, caption }: { table: DataTableState<T>; bare?: boolean } & DataTableEmpty) {
  const t = useT(messages);
  return (
    <div>
      {!bare && (
        <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
          {table.searchable && (
            <FormControl
              type="search"
              aria-label={t("search")}
              placeholder={t("searchPlaceholder")}
              value={table.search}
              onChange={(event) => table.setSearch(event.target.value)}
              style={{ maxWidth: 240 }}
            />
          )}

          <ColumnPicker
            columns={table.orderedColumns}
            hiddenColumns={table.hiddenColumns}
            onToggleColumn={table.toggleColumn}
            onMoveColumn={table.moveColumn}
            className="ms-auto"
          />
        </div>
      )}

      {table.visibleColumns.length > 0 && (
        <Table responsive vcenter caption={caption ? <span className="visually-hidden">{caption}</span> : undefined}>
          <TableHead>
            <TableRow>
              {table.visibleColumns.map((column) =>
                column.sortable ? (
                  <TableHeaderCell
                    key={column.key}
                    className={column.align === "end" ? "text-end" : undefined}
                    sort={sortDirectionForColumn(table.sort, column)}
                    onSort={() => table.toggleSort(column)}
                    sortKey={column.sortKey ?? column.key}
                  >
                    {headerWithHint(column)}
                  </TableHeaderCell>
                ) : (
                  <TableHeaderCell key={column.key} className={column.align === "end" ? "text-end" : undefined}>
                    {headerWithHint(column)}
                  </TableHeaderCell>
                ),
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {table.items.map((row) => (
              <TableRow key={table.rowKey(row)}>
                {table.visibleColumns.map((column) => {
                  const content = column.render ? column.render(row) : String((row as Record<string, unknown>)[column.key] ?? "");
                  const clamp = column.clamp === undefined ? DEFAULT_CLAMP_LINES : column.clamp || undefined;
                  return (
                    <TableCell
                      key={column.key}
                      truncate={column.truncate}
                      clamp={clamp}
                      title={cellTitle(column.title ? column.title(row) : content)}
                      className={[column.className, column.align === "end" && "text-end"].filter(Boolean).join(" ") || undefined}
                    >
                      {content}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {table.loading && <Spinner />}
      {table.error && <Alert variant="danger">{table.error.message}</Alert>}
      {/* Distinct from "No results." (a legitimately empty dataset) -
          this is every column toggled off via ColumnPicker, not a data
          state at all. Without this, the table renders as a totally
          bare, unexplained blank area: no header, no rows, no error -
          "schema loaded but nothing shows", indistinguishable from an
          actual bug. Shown in BOTH modes, not just non-`bare` - a lifted
          `table` caller (e.g. `CrudListScreen`) still renders its own
          `ColumnPicker` around this component, it just puts it in its
          own chrome instead of the toolbar above, so the same message
          still applies. */}
      {table.visibleColumns.length === 0 && (
        <p className="text-secondary">{t("allHidden")}</p>
      )}
      {!table.loading &&
        !table.error &&
        table.visibleColumns.length > 0 &&
        table.items.length === 0 && (empty ?? <EmptyState size="sm" title={t("noResults")} />)}

      {!bare && (
        <Pagination
          page={table.page}
          pageCount={table.pageCount}
          onPageChange={table.setPage}
          pageSize={table.pageSize}
          pageSizeOptions={table.pageSizeOptions}
          onPageSizeChange={table.setPageSize}
          className="mt-3"
        />
      )}
    </div>
  );
}

export default DataTable;
