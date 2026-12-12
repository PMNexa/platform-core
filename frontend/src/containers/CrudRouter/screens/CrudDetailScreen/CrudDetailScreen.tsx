import { useCallback, useEffect, useMemo, useState, type ReactNode, type SubmitEvent } from "react";
import Button from "../../../../components/atoms/Button";
import Alert from "../../../../components/molecules/Alert";
import Badge from "../../../../components/atoms/Badge";
import Spinner from "../../../../components/atoms/Spinner";
import Icon from "../../../../components/atoms/Icon";
import Breadcrumb from "../../../../components/organisms/Breadcrumb";
import { Card, CardBody, CardFooter, CardHeader } from "../../../../components/organisms/Card";
import { DefaultLink } from "../../../../components/types";
import type { LinkComponent } from "../../../../components/types";
import type { FormLayout } from "../../lib/types";
import type { DataTablePage } from "../../../DataTable";
import { createBaseApi } from "../../lib/baseApi";
import { useCrudCells } from "../../lib/crudCells";
import { pickFieldValues } from "../../lib/fields";
import type { BaseApi, BaseApiRequest } from "../../lib/baseApi";
import { formatFieldValue } from "../../lib/format";
import { layoutOrder, recordMatches } from "../../lib/formLayout";
import { createCrudPaths } from "../../lib/paths";
import { displayFieldOf, rowLabel, useRelationFields } from "../../lib/relationOptions";
import { createRequest } from "../../lib/request";
import { canDo, type Schema, type SchemaField } from "../../lib/schema";
import { loadSchema } from "../../lib/schemaCache";
import { createSchemaFields } from "../../lib/schemaFields";
import { useCrudForm } from "../../lib/useCrudForm";
import CrudFormFields from "../CrudFormFields";
import { useLocale, useT } from "../../../../i18n";
import CrudRelationSection from "../CrudRelationSection";
import messages from "../../messages";
import ListValue from "./ListValue";
import { errorMessage, fieldErrorsOf, formErrorMessage } from "../../lib/requestError";

type Row = Record<string, unknown>;

function lastSegment(url: string): string {
  return url.split("/").filter(Boolean).pop() ?? url;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface CrudDetailScreenProps {
  /** The resource's own base URL, e.g. `"/api/v1/goals"`. */
  baseUrl: string;
  accessToken: string;
  /** The record's id - a prop, not a router param (same rule as `CrudEditScreen`). */
  id: string | number;
  /** This resource's UI mount path when it isn't the bare resource name (e.g. `"platform-org/orgs"`) - same as `CrudListScreen`'s. Used for the breadcrumb. */
  basePath?: string;
  linkComponent?: LinkComponent;
  /**
   * Where ANOTHER resource's pages are mounted, from its API base URL -
   * for links to related rows' detail pages; `null` = it has no detail
   * page in this app (shown as a plain label). The generic route file
   * resolves this from the host's registered routes (`useResourcePath`);
   * the default is the URL's last segment (`"/api/v1/metrics"` ->
   * `"metrics"`).
   */
  resourcePath?: (endpoint: string) => string | null;
  /** Fires after a successful delete - the host owns navigating away. */
  onDeleted?: () => void;
  /** Overrides the schema's `form_layout` (sections, order, show-when rules) for this screen. */
  formLayout?: FormLayout;
}

/**
 * One record and its relationships. Same outer/inner split as the other
 * CRUD screens (schema first, then the record - see `CrudListScreen`'s
 * docstring). Layout: a Tabler page header, then ONE full-width card
 * whose tabs are "Details" (first, selected on load) and one per
 * relation - so a relation's table gets the page's whole width:
 * - page header: breadcrumb back to the list (`label_plural`), the
 *   resource `label` as pretitle, the row's `display_field` as title,
 *   Edit/Delete. Edit switches the "Details" tab to the schema-driven
 *   form in place (Save/Cancel) - no trip to the edit page, so it works
 *   the same inside a host's drawer; the relation tabs wait meanwhile;
 * - "Details" tab: every other scalar/to-one field in a responsive grid
 *   (`formatFieldValue`; a choice as a badge; `multiline` text as its own
 *   full-width block; a `list` field as a full-width `ListValue` - a
 *   compact table of its elements, cells clamped). A read-only `format: "uuid"` field that isn't a
 *   relation (an internal id like `owner_id`) is left out. A to-one
 *   relation shows the related row's `display_field` (related schema via
 *   `loadSchema`), linked to its detail page wherever `resourcePath` says
 *   it's mounted;
 * - one tab per to-many relation the schema marks with a `kind`, each
 *   with its row count (`?filter{back}=<id>&page_size=1`'s
 *   `total`), and the active one's `CrudRelationSection` (in-place CRUD
 *   for `one_to_many`, link/unlink for `many_to_many`).
 *
 * A host's `CrudCellsProvider` renderer for this resource and field (the
 * same one the list uses) draws that field's value in the "Details" tab;
 * `undefined` from it keeps the default below.
 */
function CrudDetailScreen({ baseUrl, accessToken, ...rest }: CrudDetailScreenProps) {
  const request = useMemo(() => createRequest(accessToken), [accessToken]);
  const baseApi = useMemo(() => createBaseApi<Row>(baseUrl, request), [baseUrl, request]);
  const [schema, setSchema] = useState<Schema | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    // A new client (new token or resource) retries from scratch - a
    // failed earlier attempt (e.g. a 401 on a just-expired token) must
    // not keep hiding a schema that now loads fine.
    // oxlint-disable-next-line react/set-state-in-effect
    setError(null);
    baseApi
      .schema()
      .then((result) => {
        if (!cancelled) setSchema(result);
      })
      .catch((thrown: unknown) => {
        if (!cancelled) setError(thrown instanceof Error ? thrown : new Error(String(thrown)));
      });
    return () => {
      cancelled = true;
    };
  }, [baseApi]);

  if (error) return <Message error={error} />;
  if (!schema) return <Message />;
  return <CrudDetailView {...rest} baseApi={baseApi} schema={schema} request={request} />;
}

function Message({ error }: { error?: Error }) {
  return (
    <Card>
      <CardBody>
        {error ? (
          <Alert variant="danger" className="mb-0">
            {error.message}
          </Alert>
        ) : (
          <Spinner />
        )}
      </CardBody>
    </Card>
  );
}

interface CrudDetailViewProps extends Omit<CrudDetailScreenProps, "baseUrl" | "accessToken"> {
  baseApi: BaseApi<Row>;
  schema: Schema;
  request: BaseApiRequest;
}

/**
 * A `file` field's value: its name and a Download button. The file is
 * fetched with the caller's token (`BaseApi.file` - files aren't static
 * media, the row's own scoping applies) and handed to the browser.
 */
function FileValue({ name, download }: { name: string; download: () => Promise<Blob> }) {
  const t = useT(messages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      const blob = await download();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (thrown) {
      setError(errorMessage(thrown, t.locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="d-inline-flex align-items-center gap-2">
      {name}
      <Button type="button" variant="secondary" outline onClick={save} disabled={busy}>
        {busy ? t("downloading") : t("download")}
      </Button>
      {error && <span className="text-danger small">{error}</span>}
    </span>
  );
}

/** The fields tab's key - not a valid field name, so it can't collide with a relation's. */
const DETAILS_TAB = "__details";

function isShownDetail(field: SchemaField, displayField: string | undefined): boolean {
  if (field.name === "id" || field.name === displayField || field.many) return false;
  // An opaque internal id (e.g. `owner_id`, set server-side) says nothing to a reader.
  if (field.format === "uuid" && field.read_only && field.type !== "relation") return false;
  return true;
}

function CrudDetailView({ baseApi, schema, request, id, basePath, linkComponent, resourcePath = lastSegment, onDeleted, formLayout }: CrudDetailViewProps) {
  const t = useT(messages);
  const locale = useLocale();
  const Link = linkComponent ?? DefaultLink;
  const paths = createCrudPaths(basePath ?? lastSegment(baseApi.endpoint));
  const cells = useCrudCells(lastSegment(baseApi.endpoint));
  const [record, setRecord] = useState<Row | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);

  const detailFields = useMemo(() => schema.fields.filter((field) => isShownDetail(field, schema.display_field)), [schema]);
  const relations = useMemo(
    () => schema.fields.filter((field) => field.many && field.kind && field.related_endpoint && field.back_filter),
    [schema],
  );
  const [activeTab, setActiveTab] = useState(DETAILS_TAB);

  const load = useCallback(() => {
    let cancelled = false;
    baseApi
      .read(id)
      .then((row) => {
        if (!cancelled) setRecord(row);
      })
      .catch((thrown: unknown) => {
        if (!cancelled) setLoadError(thrown instanceof Error ? thrown : new Error(String(thrown)));
      });
    return () => {
      cancelled = true;
    };
  }, [baseApi, id]);

  useEffect(() => load(), [load]);

  const relationLabels = useRelationLabels(detailFields, record, request);
  const [counts, refreshCounts] = useRelationCounts(relations, id, request);

  async function handleDelete() {
    if (!window.confirm(schema.label ? t("confirmDeleteLabel", { label: schema.label }) : t("confirmDeleteItem"))) return;
    setDeleting(true);
    try {
      await baseApi.remove(id);
      onDeleted?.();
    } catch (thrown) {
      window.alert(errorMessage(thrown, t.locale));
    } finally {
      setDeleting(false);
    }
  }

  if (loadError) return <Message error={new Error(errorMessage(loadError, t.locale))} />;
  if (!record) return <Message />;

  const title = rowLabel(record, displayFieldOf(schema), locale);

  // The form layout's order and show-when rules apply here too: what the
  // form wouldn't show for this record (e.g. a setting's unused parts) isn't
  // shown; fields the layout doesn't name follow in schema order.
  const layout = formLayout ?? schema.form_layout;
  const shownFields = layout?.length
    ? (() => {
        const order = layoutOrder(layout);
        const rank = new Map(order.map(({ name }, index) => [name, index]));
        const hidden = new Set(order.filter(({ showIf }) => !recordMatches(showIf, record)).map(({ name }) => name));
        return detailFields
          .filter((field) => !hidden.has(field.name))
          .map((field, index) => ({ field, key: rank.get(field.name) ?? order.length + index }))
          .sort((a, b) => a.key - b.key)
          .map(({ field }) => field);
      })()
    : detailFields;

  function renderValue(field: SchemaField): ReactNode {
    const own = record ? cells[field.name]?.(record) : undefined;
    return own === undefined ? renderDefault(field) : own;
  }

  function renderDefault(field: SchemaField): ReactNode {
    const value = record?.[field.name];
    if (value == null || value === "") return <span className="text-secondary">—</span>;
    if (field.choices?.length)
      return (
        <Badge color="blue" wrap>
          {formatFieldValue(field, value, locale)}
        </Badge>
      );
    if (field.type === "boolean") return <Badge color={value ? "green" : "secondary"}>{formatFieldValue(field, value, locale)}</Badge>;
    if (field.type === "list" && Array.isArray(value)) return <ListValue field={field} value={value} />;
    if (field.type === "file")
      return <FileValue name={formatFieldValue(field, value, locale)} download={() => baseApi.file(id, field.name)} />;
    if (field.type !== "relation") return formatFieldValue(field, value, locale);
    const label = relationLabels[`${field.related_endpoint}/${value}`] ?? String(value);
    const mount = field.related_endpoint ? resourcePath(field.related_endpoint) : null;
    return mount == null ? label : <Link to={`${mount}/${value}`}>{label}</Link>;
  }

  const active = relations.find((relation) => relation.name === activeTab);
  const activeMount = active?.related_endpoint ? resourcePath(active.related_endpoint) : null;

  function handleRelationChanged() {
    load();
    refreshCounts();
  }

  return (
    <>
      <div className="page-header d-print-none mt-0 mb-3">
        <Breadcrumb
          items={[{ label: capitalize(schema.label_plural ?? lastSegment(baseApi.endpoint)), to: paths.listPath }, { label: title }]}
          linkComponent={linkComponent}
        />
        <div className="row g-2 align-items-center mt-1">
          <div className="col">
            {schema.label && <div className="page-pretitle">{schema.label}</div>}
            <h2 className="page-title text-break">{title}</h2>
          </div>
          <div className="col-auto ms-auto d-flex gap-2">
            {canDo(schema, "update") && !editing && (
              <Button
                variant="primary"
                onClick={() => {
                  setActiveTab(DETAILS_TAB);
                  setEditing(true);
                }}
              >
                <Icon name="pencil" />
                {t("edit")}
              </Button>
            )}
            {canDo(schema, "delete") && (
              <Button variant="danger" outline disabled={deleting} onClick={handleDelete}>
                <Icon name="trash" />
                {t("delete")}
              </Button>
            )}
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <ul className="nav nav-pills card-header-pills gap-1" role="tablist">
            <li className="nav-item" role="presentation">
              <button
                type="button"
                role="tab"
                aria-selected={!active}
                className={`nav-link${active ? "" : " active"}`}
                onClick={() => setActiveTab(DETAILS_TAB)}
              >
                {t("details")}
              </button>
            </li>
            {relations.map((relation) => {
              const selected = relation.name === active?.name;
              const count = counts[relation.name];
              return (
                <li key={relation.name} className="nav-item" role="presentation">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`nav-link${selected ? " active" : ""}`}
                    disabled={editing}
                    onClick={() => setActiveTab(relation.name)}
                  >
                    {relation.label}
                    {count !== undefined && (
                      <Badge pill color={selected ? "primary" : "secondary"} light={!selected} className="ms-2">
                        {count}
                      </Badge>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </CardHeader>
        {active ? (
          // Keyed so switching tabs mounts a fresh section (its own schema + table state).
          <CrudRelationSection
            key={active.name}
            relation={active}
            parentApi={baseApi as BaseApi<unknown>}
            parentId={id}
            request={request}
            linkComponent={linkComponent}
            relatedDetailPath={activeMount == null ? undefined : (rowId) => `${activeMount}/${rowId}`}
            onChanged={handleRelationChanged}
            parentCanUpdate={canDo(schema, "update")}
          />
        ) : editing ? (
          <DetailEditForm
            id={id}
            schema={schema}
            layout={formLayout ?? schema.form_layout}
            record={record}
            baseApi={baseApi}
            request={request}
            onSaved={(row) => {
              setRecord(row);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <CardBody>
            {shownFields.length === 0 ? (
              <p className="text-secondary mb-0">{t("nothingElse")}</p>
            ) : (
              <dl className="row g-3 mb-0">
                {shownFields.map((field) => (
                  <div key={field.name} className={field.multiline || field.type === "list" ? "col-12" : "col-12 col-sm-6 col-lg-4 col-xl-3"}>
                    <dt className="text-secondary fw-normal small mb-1">{field.label}</dt>
                    <dd className="mb-0 text-break" style={field.multiline ? { whiteSpace: "pre-wrap" } : undefined}>
                      {renderValue(field)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </CardBody>
        )}
      </Card>
    </>
  );
}

/**
 * The "Details" tab in edit mode: the same fields and form state as
 * `CrudEditScreen` (`createSchemaFields` + `useRelationFields`,
 * `pickFieldValues` on save), prefilled from the record already on screen.
 */
function DetailEditForm({
  id,
  schema,
  layout,
  record,
  baseApi,
  request,
  onSaved,
  onCancel,
}: {
  id: string | number;
  schema: Schema;
  layout?: FormLayout;
  record: Row;
  baseApi: BaseApi<Row>;
  request: BaseApiRequest;
  onSaved: (row: Row) => void;
  onCancel: () => void;
}) {
  const t = useT(messages);
  const baseFields = useMemo(() => createSchemaFields<Row>(schema), [schema]);
  const fields = useRelationFields(baseFields, request);
  const form = useCrudForm<Row>(record);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const row = await form.submit((values) => baseApi.update(id, pickFieldValues(values, fields)));
    if (row) onSaved(row);
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <CardBody>
        <CrudFormFields fields={fields} values={form.values} onChange={form.setValue} errors={fieldErrorsOf(form.error)} layout={layout} />
        {form.error && (
          <Alert variant="danger" className="mb-0">
            {formErrorMessage(form.error, fields, t.locale)}
          </Alert>
        )}
      </CardBody>
      <CardFooter className="d-flex gap-2">
        <Button type="submit" variant="primary" disabled={form.submitting}>
          {form.submitting ? t("saving") : t("save")}
        </Button>
        <Button type="button" onClick={onCancel} disabled={form.submitting}>
          {t("cancel")}
        </Button>
      </CardFooter>
    </form>
  );
}

/**
 * Display labels for the record's to-one relation values, keyed
 * `"<related_endpoint>/<id>"` - the related schema's `display_field`
 * (cached) of one `GET` per distinct value, fetched in parallel after the
 * record loads. A failed lookup just leaves the bare id showing.
 */
function useRelationLabels(fields: SchemaField[], record: Row | null, request: BaseApiRequest): Record<string, string> {
  const locale = useLocale();
  const [labels, setLabels] = useState<Record<string, string>>({});
  const keys = useMemo(() => {
    if (!record) return [];
    const found = new Map<string, string>();
    for (const field of fields) {
      const value = record[field.name];
      if (field.type === "relation" && field.related_endpoint && value != null && value !== "")
        found.set(`${field.related_endpoint}/${value}`, field.related_endpoint);
    }
    return [...found];
  }, [fields, record]);

  useEffect(() => {
    let cancelled = false;
    for (const [key, endpoint] of keys) {
      Promise.all([loadSchema(endpoint, request), request<Row>(key)])
        .then(([schema, row]) => {
          if (!cancelled) setLabels((prev) => ({ ...prev, [key]: rowLabel(row, displayFieldOf(schema), locale) }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [keys, request, locale]);

  return labels;
}

/** Each relation's row count for the tab badges - one `page_size=1` list call per relation; `refresh` re-counts after a change. A failed count just shows no badge. */
function useRelationCounts(relations: SchemaField[], id: string | number, request: BaseApiRequest): [Record<string, number>, () => void] {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    for (const relation of relations) {
      const url = `${relation.related_endpoint}?filter{${relation.back_filter}}=${encodeURIComponent(String(id))}&page_size=1`;
      request<DataTablePage<Row>>(url)
        .then((page) => {
          if (!cancelled && typeof page?.total === "number") setCounts((prev) => ({ ...prev, [relation.name]: page.total }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [relations, id, request, nonce]);

  return [counts, useCallback(() => setNonce((value) => value + 1), [])];
}

export default CrudDetailScreen;
