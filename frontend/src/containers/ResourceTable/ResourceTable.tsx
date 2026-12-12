import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Button from "../../components/atoms/Button";
import FormControl from "../../components/atoms/FormControl";
import Spinner from "../../components/atoms/Spinner";
import Alert from "../../components/molecules/Alert";
import { Card, CardFooter, CardHeader, CardTitle } from "../../components/organisms/Card";
import EmptyState from "../../components/organisms/EmptyState";
import Pagination from "../../components/organisms/Pagination";
import { DefaultLink, type LinkComponent } from "../../components";
import { useT } from "../../i18n";
import messages from "../CrudRouter/messages";
import type { BaseApiRequest } from "../CrudRouter/lib/baseApi";
import { filterableFields } from "../CrudRouter/lib/filters";
import { useBareRelationLabels, useRelatedDisplayFields } from "../CrudRouter/lib/relationOptions";
import { createRequest } from "../CrudRouter/lib/request";
import type { Schema } from "../CrudRouter/lib/schema";
import { loadSchema } from "../CrudRouter/lib/schemaCache";
import { createSchemaColumns, toOneRelationFields, withRelationIncludes } from "../CrudRouter/lib/schemaColumns";
import { useSchemaFilters } from "../CrudRouter/lib/useSchemaFilters";
import CrudFilterModal, { CrudFilterButton, CrudFilterChips } from "../CrudRouter/screens/CrudFilterModal";
import { ColumnPicker, DataTable, useDataTable } from "../DataTable";
import { resolveColumns, withFixedFilters, type FixedFilters, type ResourceTableColumn } from "./lib";
import type { DataTableColumn, DataTablePage } from "../DataTable";

export interface ResourceTableProps<T> {
  /**
   * The list endpoint, e.g. `"/api/v1/plant-events"` - a `BaseViewSet`
   * (`{items, total, page, page_size}`, `?page=`/`?sort=`/`?q=`/`?filter{...}=`)
   * whose schema is at `<url>/schema`. Query params already on it (e.g.
   * `?filter{stock}=42`) stay on every request - a fixed scope the user
   * can't remove; see also `filters`.
   */
  url: string;
  /** Bearer token for the requests (`createRequest`). Give this or `request`. */
  accessToken?: string;
  /** An already-built request function (the host's own `createRequest(...)`) - takes precedence over `accessToken`. */
  request?: BaseApiRequest;
  /**
   * The columns the table offers, in order (the "Columns" picker lists
   * exactly these). Omitted = every displayable field of the schema, in
   * schema order. See `ResourceTableColumn` for the three shapes.
   */
  columns?: ResourceTableColumn<T>[];
  /**
   * The columns shown at first (keys); the rest of `columns` start hidden
   * but stay in the picker. Omitted = the schema's own defaults (ids,
   * long text and lists hidden) - or every column, for custom ones.
   */
  defaultColumns?: string[];
  /** Fixed query params added to every request (`{"filter{stock}": "42"}`) - a scope, not shown as chips. */
  filters?: FixedFilters;
  /** Which fields the "Filter" dialog offers. @default the schema fields among `columns` (all of them when `columns` is omitted) */
  filterFields?: string[];
  /** Show the "Filter" button. @default true */
  filterable?: boolean;
  /** Show the search box (`?q=`). @default whether the schema says the resource is `searchable` */
  searchable?: boolean;
  /** @default "Search…", in the UI language */
  searchPlaceholder?: string;
  /** Initial `?sort=`, e.g. `"-created_at"`. */
  defaultSort?: string;
  /** @default 25 */
  pageSize?: number;
  /** @default [10, 25, 50, 100] */
  pageSizeOptions?: number[];
  /**
   * Remember sort, search, filters, page size and columns in this browser
   * under this key (see `useDataTable`'s `persistKey`). Unset = nothing
   * remembered. Use one key per table, e.g. `"plants:events"`.
   */
  persistKey?: string;
  /** Card title, left of the toolbar. */
  title?: ReactNode;
  /** Extra controls in the toolbar, before the search box (e.g. a "New" link). */
  actions?: ReactNode;
  /** What to show where the rows would be when nothing exists (not when a search or filter matches nothing - that has its own message). */
  empty?: ReactNode;
  /** Makes every data cell a link to this row's page. */
  rowHref?: (row: T) => string;
  /** Router link for `rowHref` (e.g. react-router's `Link`). @default a plain `<a>` */
  linkComponent?: LinkComponent;
  /** Change it to refetch the current page (e.g. after an action elsewhere on the screen changed rows). */
  refreshKey?: unknown;
  /** Called with each page of rows once loaded (and its `total`) - for a screen that also uses the rows on screen. */
  onRowsChange?: (rows: T[], total: number) => void;
  /** Wrap in a `Card` (toolbar in its header, pagination in its footer). @default true */
  card?: boolean;
  /** Caption of the `<table>` (visually hidden) - its accessible name. */
  caption?: string;
  className?: string;
}

/**
 * The one table for a list of rows from the API: give it a `url`, the
 * `columns` it offers and the `defaultColumns` it shows, and it fetches,
 * sorts (header click), filters ("Filter" - conditions typed per field,
 * shown as removable chips), searches, shows / hides / reorders columns
 * ("Columns") and paginates - server-side, through `BaseViewSet`'s list
 * conventions.
 *
 * Loads `<url>/schema` first (cached per token - `loadSchema`), then
 * mounts the table once with its final columns (same reason as
 * `CrudListScreen`: `useDataTable`'s column state is set once at mount).
 * Built from the same pieces as `CrudListScreen` (`createSchemaColumns`,
 * `CrudFilterModal`, `ColumnPicker`, `DataTable`), without its create /
 * edit / delete - for a table inside a screen, a tab or a detail page.
 */
function ResourceTable<T>(props: ResourceTableProps<T>) {
  const { url, accessToken, request: givenRequest } = props;
  const request = useMemo(() => givenRequest ?? createRequest(accessToken ?? ""), [givenRequest, accessToken]);
  const base = useMemo(() => url.split("?")[0], [url]);
  const [loaded, setLoaded] = useState<{ base: string; schema: Schema } | null>(null);
  const [error, setError] = useState<{ base: string; error: Error } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSchema(base, request)
      .then((schema) => {
        if (!cancelled) setLoaded({ base, schema });
      })
      .catch((thrown: unknown) => {
        if (!cancelled) setError({ base, error: thrown instanceof Error ? thrown : new Error(String(thrown)) });
      });
    return () => {
      cancelled = true;
    };
  }, [base, request]);

  if (error?.base === base && loaded?.base !== base) return <Alert variant="danger">{error.error.message}</Alert>;
  if (loaded?.base !== base) return <Spinner />;
  // A new resource is a new table (its columns and remembered state are different).
  return <ResourceTableView key={base} {...props} request={request} schema={loaded.schema} />;
}

function ResourceTableView<T>({
  url,
  request,
  schema,
  columns,
  defaultColumns,
  filters,
  filterFields,
  filterable = true,
  searchable,
  searchPlaceholder,
  defaultSort,
  pageSize,
  pageSizeOptions,
  persistKey,
  title,
  actions,
  empty,
  rowHref,
  linkComponent,
  refreshKey,
  onRowsChange,
  card = true,
  caption,
  className,
}: ResourceTableProps<T> & { request: BaseApiRequest; schema: Schema }) {
  const Link = linkComponent ?? DefaultLink;
  const t = useT(messages);
  const [filtering, setFiltering] = useState(false);

  const relationFields = useMemo(() => toOneRelationFields(schema), [schema]);
  const displayFields = useRelatedDisplayFields(relationFields, request);
  const [bareLabels, setLabelledRows] = useBareRelationLabels(relationFields, request);
  const schemaColumns = useMemo(() => createSchemaColumns<T>(schema, displayFields, bareLabels, t.locale), [schema, displayFields, bareLabels, t.locale]);
  const resolved = useMemo(() => resolveColumns(schemaColumns, columns, defaultColumns), [schemaColumns, columns, defaultColumns]);

  const tableColumns = useMemo(() => {
    if (!rowHref) return resolved;
    // Each data cell gets its own invisible stretched link (see `CrudListScreen` for why per cell, not per row).
    return resolved.map(
      (column): DataTableColumn<T> => ({
        ...column,
        className: ["position-relative", column.className].filter(Boolean).join(" "),
        render: (row: T) => (
          <>
            <Link to={rowHref(row)} tabIndex={-1} aria-hidden="true" className="stretched-link" />
            {column.render ? column.render(row) : String((row as Record<string, unknown>)[column.key] ?? "")}
          </>
        ),
      }),
    );
  }, [resolved, rowHref, Link]);

  // Sideload only the to-one relations that have a column here.
  const columnKeys = useMemo(() => new Set(resolved.map((column) => column.key)), [resolved]);
  const endpoint = useMemo(() => {
    const skip = relationFields.map((field) => field.name).filter((name) => !columnKeys.has(name));
    return withRelationIncludes(withFixedFilters(url, filters), schema, skip);
  }, [url, filters, schema, relationFields, columnKeys]);

  // The filter dialog and chips name a field the way its column does (a text `header` given in `columns`).
  const filterSchema = useMemo((): Schema => {
    const allowed = filterFields ? new Set(filterFields) : columns ? columnKeys : null;
    const headers = new Map(resolved.flatMap((column) => (typeof column.header === "string" ? [[column.key, column.header] as const] : [])));
    const fields = schema.fields
      .filter((field) => !allowed || allowed.has(field.name))
      .map((field) => (headers.has(field.name) ? { ...field, label: headers.get(field.name)! } : field));
    return { ...schema, fields };
  }, [schema, filterFields, columns, columnKeys, resolved]);
  const showFilter = filterable && filterableFields(filterSchema).length > 0;
  const showSearch = searchable ?? Boolean(schema.searchable);

  const fetcher = useCallback((pageUrl: string) => request<DataTablePage<T>>(pageUrl), [request]);
  const table = useDataTable<T>({
    endpoint,
    columns: tableColumns,
    rowKey: (row) => (row as { id: string | number }).id,
    fetcher,
    searchable: showSearch,
    defaultSort: defaultSort ?? null,
    persistKey,
    ...(pageSize ? { defaultPageSize: pageSize } : {}),
    ...(pageSizeOptions ? { pageSizeOptions } : {}),
  });
  useEffect(() => setLabelledRows(table.items), [table.items, setLabelledRows]);
  const { conditions, applyFilters } = useSchemaFilters(filterSchema, table.setFilters, persistKey);

  const { refetch } = table;
  const firstRefresh = useRef(true);
  useEffect(() => {
    if (firstRefresh.current) {
      firstRefresh.current = false;
      return;
    }
    refetch();
  }, [refreshKey, refetch]);
  const onRows = useRef(onRowsChange);
  useEffect(() => {
    onRows.current = onRowsChange;
  });
  useEffect(() => {
    if (!table.loading) onRows.current?.(table.items, table.total);
  }, [table.items, table.total, table.loading]);

  const narrowed = table.search.trim() !== "" || conditions.length > 0;
  const plural = schema.label_plural ?? t("rows");
  const emptyState = narrowed ? (
    <EmptyState
      size="sm"
      title={t("noneMatch", { plural })}
      description={t("noneMatchHint")}
      action={
        <Button
          type="button"
          variant="secondary"
          outline
          onClick={() => {
            table.setSearch("");
            applyFilters([]);
          }}
        >
          {t("clearSearchAndFilters")}
        </Button>
      }
    />
  ) : (
    (empty ?? <EmptyState size="sm" title={t("noneYet", { plural })} />)
  );

  const toolbar = (
    <>
      {title && <CardTitle className="mb-0 me-auto">{title}</CardTitle>}
      <div className="d-flex align-items-center gap-2 ms-auto">
        {actions}
        {showSearch && (
          <FormControl
            type="search"
            aria-label={t("search")}
            placeholder={searchPlaceholder ?? t("searchPlaceholder")}
            value={table.search}
            onChange={(event) => table.setSearch(event.target.value)}
            style={{ width: 240, maxWidth: "100%" }}
          />
        )}
        {showFilter && <CrudFilterButton count={conditions.length} onClick={() => setFiltering(true)} />}
        <ColumnPicker
          columns={table.orderedColumns}
          hiddenColumns={table.hiddenColumns}
          onToggleColumn={table.toggleColumn}
          onMoveColumn={table.moveColumn}
        />
      </div>
    </>
  );

  const body = (
    <>
      <CrudFilterChips schema={filterSchema} conditions={conditions} onChange={applyFilters} />
      {filtering && (
        <CrudFilterModal
          schema={filterSchema}
          request={request}
          conditions={conditions}
          onClose={() => setFiltering(false)}
          onApply={(next) => {
            applyFilters(next);
            setFiltering(false);
          }}
        />
      )}
      <DataTable table={table} empty={emptyState} caption={caption} />
    </>
  );

  const pagination = (
    <Pagination
      page={table.page}
      pageCount={table.pageCount}
      onPageChange={table.setPage}
      pageSize={table.pageSize}
      pageSizeOptions={table.pageSizeOptions}
      onPageSizeChange={table.setPageSize}
    />
  );

  if (!card)
    return (
      <div className={className}>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">{toolbar}</div>
        {body}
        <div className="mt-2">{pagination}</div>
      </div>
    );

  return (
    <Card className={className}>
      <CardHeader className="d-flex flex-wrap align-items-center gap-2">{toolbar}</CardHeader>
      {body}
      <CardFooter>{pagination}</CardFooter>
    </Card>
  );
}

export default ResourceTable;
