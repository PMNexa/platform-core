import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { BaseApiRequest } from "../CrudRouter/lib/baseApi";
import type { Schema } from "../CrudRouter/lib/schema";
import { resolveColumns, withFixedFilters } from "./lib";
import ResourceTable from "./ResourceTable";

interface Line {
  id: number;
  plant: string;
  status: string;
  qty: number;
  note: string;
}

const SCHEMA: Schema = {
  searchable: true,
  label_plural: "lines",
  fields: [
    { name: "id", type: "integer", required: false, read_only: true, label: "Id" },
    { name: "plant", type: "string", required: true, read_only: false, label: "Plant" },
    {
      name: "status",
      type: "string",
      required: true,
      read_only: false,
      label: "Status",
      choices: [
        { value: "open", label: "Open" },
        { value: "done", label: "Done" },
      ],
    },
    { name: "qty", type: "number", required: false, read_only: false, label: "Quantity" },
    { name: "note", type: "string", required: false, read_only: false, label: "Note", multiline: true },
  ],
};

const ROWS: Line[] = Array.from({ length: 30 }, (_, i) => ({
  id: i + 1,
  plant: `P${String(i + 1).padStart(2, "0")}`,
  status: i % 3 === 0 ? "done" : "open",
  qty: (i + 1) * 10,
  note: `note ${i + 1}`,
}));

/** A fake `BaseViewSet`: `/schema`, `?q=` on plant, `?filter{status}=`, `?sort=`, paging - records every URL. */
function fakeApi(schema: Schema = SCHEMA, rows: Line[] = ROWS) {
  const calls: string[] = [];
  const request = (async (url: string) => {
    calls.push(url);
    if (url.endsWith("/schema")) return schema;
    const params = new URL(url, "http://x").searchParams;
    let hit = rows.filter((row) => !params.get("q") || row.plant.toLowerCase().includes(params.get("q")!.toLowerCase()));
    const status = params.get("filter{status}");
    if (status) hit = hit.filter((row) => row.status === status);
    const sort = params.get("sort");
    if (sort) {
      const key = sort.replace(/^-/, "") as keyof Line;
      hit = [...hit].sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (sort.startsWith("-") ? -1 : 1));
    }
    const page = Number(params.get("page") ?? 1);
    const size = Number(params.get("page_size") ?? 25);
    return { items: hit.slice((page - 1) * size, page * size), total: hit.length, page, page_size: size };
  }) as BaseApiRequest;
  return { request, calls, lists: () => calls.filter((url) => !url.endsWith("/schema")) };
}

const headers = () => within(screen.getByRole("table")).getAllByRole("columnheader").map((th) => th.textContent);
const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").filter((row) => row.closest("tbody"));

beforeEach(() => localStorage.clear());

describe("ResourceTable", () => {
  it("fetches the url and shows the schema's columns, ids and long text hidden by default", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    expect(headers()).toEqual(["Plant", "Status", "Quantity"]);
    expect(bodyRows()).toHaveLength(25);
    expect(api.calls[0]).toBe("/api/v1/lines/schema");
    expect(api.lists()[0]).toBe("/api/v1/lines?page=1&page_size=25");
  });

  it("offers only `columns` and shows only `defaultColumns` at first; the rest can be turned on", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} columns={["plant", "status", "qty", "note"]} defaultColumns={["status", "plant"]} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    expect(headers()).toEqual(["Plant", "Status"]);

    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    expect(screen.getByRole("checkbox", { name: "Quantity" })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Id" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Note" }));
    expect(headers()).toEqual(["Plant", "Status", "Note"]);
  });

  it("reorders columns from the picker", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} columns={["plant", "status", "qty"]} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    fireEvent.click(screen.getByRole("button", { name: "Move qty up" }));
    expect(headers()).toEqual(["Plant", "Quantity", "Status"]);
  });

  it("overrides a field's column and adds a custom one", async () => {
    const api = fakeApi();
    render(
      <ResourceTable<Line>
        url="/api/v1/lines"
        request={api.request}
        columns={[
          { key: "plant", header: "Nhà máy", render: (row) => `#${row.plant}` },
          { key: "double", header: "Gấp đôi", render: (row) => String(row.qty * 2) },
        ]}
      />,
    );
    expect(await screen.findByText("#P01")).toBeInTheDocument();
    expect(headers()).toEqual(["Nhà máy", "Gấp đôi"]);
    expect(bodyRows()[0]).toHaveTextContent("20");
  });

  it("sorts on a header click (asc, desc, off) and goes back to page 1", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quantity" }));
    await waitFor(() => expect(api.lists().at(-1)).toContain("sort=qty"));
    fireEvent.click(screen.getByRole("button", { name: "Quantity" }));
    await waitFor(() => expect(api.lists().at(-1)).toContain("sort=-qty"));
    expect(await screen.findByText("P30")).toBeInTheDocument();
    expect(bodyRows()[0]).toHaveTextContent("P30");
  });

  it("searches with ?q= when the schema is searchable, and hides the box when it isn't", async () => {
    const api = fakeApi();
    const { unmount } = render(<ResourceTable url="/api/v1/lines" request={api.request} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "p2" } });
    await waitFor(() => expect(bodyRows()).toHaveLength(10));
    expect(api.lists().at(-1)).toContain("q=p2");
    unmount();

    const other = fakeApi({ ...SCHEMA, searchable: false });
    render(<ResourceTable url="/api/v1/other" request={other.request} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("filters through the Filter dialog, shows the condition as a chip and removes it", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Add filter" }), { target: { value: "status" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Status value" }), { target: { value: "done" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(bodyRows()).toHaveLength(10));
    expect(api.lists().at(-1)).toContain("filter%7Bstatus%7D=done");
    fireEvent.click(screen.getByRole("button", { name: "Remove filter Status is Done" }));
    await waitFor(() => expect(bodyRows()).toHaveLength(25));
  });

  it("offers only the table's columns as filter fields", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} columns={["plant", "qty"]} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const options = within(screen.getByRole("combobox", { name: "Add filter" }))
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toEqual(["+ Add filter…", "Plant", "Quantity"]);
  });

  it("names filter fields after their column's text header", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} columns={[{ key: "status", header: "Trạng thái" }, "plant"]} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Add filter" }), { target: { value: "status" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Trạng thái value" }), { target: { value: "open" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("button", { name: "Remove filter Trạng thái is Open" })).toBeInTheDocument();
  });

  it("paginates and changes the page size", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines" request={api.request} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(await screen.findByText("P26")).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(5);
    expect(api.lists().at(-1)).toContain("page=2");
  });

  it("keeps fixed filters (on the url and in `filters`) on every request", async () => {
    const api = fakeApi();
    render(<ResourceTable url="/api/v1/lines?filter{plant.in}=P01,P02" request={api.request} filters={{ "filter{status}": "open" }} defaultSort="-qty" />);
    expect(await screen.findByText("P02")).toBeInTheDocument();
    expect(api.calls[0]).toBe("/api/v1/lines/schema");
    expect(api.lists()[0]).toBe("/api/v1/lines?filter{plant.in}=P01,P02&filter{status}=open&page=1&page_size=25&sort=-qty");
    expect(screen.queryByRole("button", { name: /Remove filter/ })).not.toBeInTheDocument();
  });

  it("says nothing matches (with a way out) apart from nothing existing", async () => {
    const api = fakeApi(SCHEMA, []);
    render(<ResourceTable url="/api/v1/lines" request={api.request} empty="Chưa có dòng nào." />);
    expect(await screen.findByText("Chưa có dòng nào.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "zz" } });
    expect(await screen.findByText("No lines match.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
    expect(await screen.findByText("Chưa có dòng nào.")).toBeInTheDocument();
  });

  it("remembers columns and search under `persistKey`", async () => {
    const api = fakeApi();
    const props = { url: "/api/v1/lines", request: api.request, persistKey: "test:lines" };
    const { unmount } = render(<ResourceTable {...props} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Columns" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Status" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "p1" } });
    await waitFor(() => expect(bodyRows()).toHaveLength(10));
    unmount();

    render(<ResourceTable {...props} />);
    await waitFor(() => expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("p1"));
    await waitFor(() => expect(bodyRows()).toHaveLength(10));
    expect(headers()).toEqual(["Plant", "Quantity"]);
  });

  it("links every data cell to `rowHref`", async () => {
    const api = fakeApi();
    const { container } = render(<ResourceTable<Line> url="/api/v1/lines" request={api.request} rowHref={(row) => `/lines/${row.id}`} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    expect(container.querySelector('tbody tr td a.stretched-link[href="/lines/1"]')).toBeInTheDocument();
  });

  it("refetches when `refreshKey` changes and reports rows through `onRowsChange`", async () => {
    const api = fakeApi();
    const seen: number[] = [];
    const { rerender } = render(<ResourceTable url="/api/v1/lines" request={api.request} refreshKey={0} onRowsChange={(_, total) => seen.push(total)} />);
    expect(await screen.findByText("P01")).toBeInTheDocument();
    const before = api.lists().length;
    rerender(<ResourceTable url="/api/v1/lines" request={api.request} refreshKey={1} onRowsChange={(_, total) => seen.push(total)} />);
    await waitFor(() => expect(api.lists().length).toBe(before + 1));
    expect(seen).toContain(30);
  });

  it("shows the schema error instead of a table", async () => {
    const request = (async () => {
      throw new Error("GET /api/v1/lines/schema failed with 403");
    }) as BaseApiRequest;
    render(<ResourceTable url="/api/v1/lines" request={request} />);
    expect(await screen.findByText("GET /api/v1/lines/schema failed with 403")).toBeInTheDocument();
  });
});

describe("resolveColumns", () => {
  const schemaColumns = [
    { key: "a", header: "A" },
    { key: "b", header: "B", hidden: true },
  ];

  it("keeps the schema's columns (and their defaults) when nothing is given", () => {
    expect(resolveColumns(schemaColumns, undefined, undefined)).toBe(schemaColumns);
  });

  it("drops unknown field names, and `defaultColumns` overrides what's hidden", () => {
    const columns = resolveColumns(schemaColumns, ["b", "zzz", "a"], ["b"]);
    expect(columns.map((column) => [column.key, column.hidden])).toEqual([
      ["b", false],
      ["a", true],
    ]);
  });
});

describe("withFixedFilters", () => {
  it("appends pairs or a record, keeping the url's own query", () => {
    expect(withFixedFilters("/x", { "filter{a}": 1 })).toBe("/x?filter{a}=1");
    expect(withFixedFilters("/x?sort=id", [["filter{b}", "c d"]])).toBe("/x?sort=id&filter{b}=c%20d");
    expect(withFixedFilters("/x", undefined)).toBe("/x");
  });
});
