"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { cn, focusRing, transition } from "../lib/cn";
import { Checkbox } from "./selection";
import { ScrollRegion, Skeleton } from "./misc";

export interface Column<T> {
  id: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** Value used for sorting; omit to make the column unsortable. */
  sortValue?: (row: T) => string | number;
  align?: "left" | "right" | "center";
  width?: string;
  /** Hide below this breakpoint to keep tables usable on small screens. */
  hideBelow?: "sm" | "md" | "lg" | "xl" | "wide";
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowId: (row: T) => string;
  loading?: boolean;
  selectable?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (s: Set<string>) => void;
  onRowClick?: (row: T) => void;
  empty?: React.ReactNode;
  /** Rendered above the table when rows are selected. */
  bulkActions?: (count: number) => React.ReactNode;
  caption?: string;
  density?: "compact" | "comfortable";
}

const hide = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell", wide: "hidden min-[1400px]:table-cell" } as const;

export function DataTable<T>({
  columns,
  rows,
  rowId,
  loading,
  selectable,
  selected = new Set(),
  onSelectedChange,
  onRowClick,
  empty,
  bulkActions,
  caption,
  density = "comfortable",
}: DataTableProps<T>) {
  const [sort, setSort] = React.useState<{ id: string; dir: "asc" | "desc" } | null>(null);

  const sorted = React.useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.id);
    if (!col?.sortValue) return rows;
    const get = col.sortValue;
    return [...rows].sort((a, b) => {
      const av = get(a);
      const bv = get(b);
      const r = av < bv ? -1 : av > bv ? 1 : 0;
      return sort.dir === "asc" ? r : -r;
    });
  }, [rows, sort, columns]);

  const allIds = rows.map(rowId);
  const allChecked = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someChecked = allIds.some((id) => selected.has(id));
  const cellPad = density === "compact" ? "px-3 py-2" : "px-4 py-3";

  const toggleSort = (id: string) =>
    setSort((s) => (s?.id !== id ? { id, dir: "asc" } : s.dir === "asc" ? { id, dir: "desc" } : null));

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-xs">
      {selectable && selected.size > 0 && bulkActions && (
        <div className="flex animate-fade-in items-center gap-3 border-b border-accent-border bg-accent-soft px-4 py-2">
          <span className="tabular text-sm font-medium text-accent-fg">{selected.size} selected</span>
          <div className="flex items-center gap-2">{bulkActions(selected.size)}</div>
        </div>
      )}
      <ScrollRegion label={caption ?? "Table"} className="relative">
        <table className="w-full border-collapse text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="sticky top-0 z-[1] bg-subtle">
            <tr className="border-b border-line">
              {selectable && (
                <th className="w-10 pl-4" scope="col">
                  <Checkbox
                    aria-label="Select all rows"
                    checked={allChecked ? true : someChecked ? "indeterminate" : false}
                    onCheckedChange={(v) => onSelectedChange?.(v ? new Set(allIds) : new Set())}
                  />
                </th>
              )}
              {columns.map((c) => {
                const active = sort?.id === c.id;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    style={{ width: c.width }}
                    aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "h-9 whitespace-nowrap px-4 text-left text-xs font-medium text-fg-subtle",
                      c.align === "right" && "text-right",
                      c.align === "center" && "text-center",
                      c.hideBelow && hide[c.hideBelow],
                    )}
                  >
                    {c.sortValue ? (
                      <button
                        onClick={() => toggleSort(c.id)}
                        className={cn(
                          "-mx-1 inline-flex items-center gap-1 rounded-xs px-1",
                          transition,
                          focusRing,
                          "is-hover:text-fg",
                          active && "text-fg",
                          c.align === "right" && "flex-row-reverse",
                        )}
                      >
                        {c.header}
                        {active ? (
                          sort!.dir === "asc" ? (
                            <ArrowUp className="size-3" />
                          ) : (
                            <ArrowDown className="size-3" />
                          )
                        ) : (
                          <ChevronsUpDown className="size-3 opacity-50" />
                        )}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-line-subtle last:border-0">
                    {selectable && (
                      <td className="pl-4">
                        <Skeleton className="size-4" rounded="sm" />
                      </td>
                    )}
                    {columns.map((c, j) => (
                      <td key={c.id} className={cn(cellPad, c.hideBelow && hide[c.hideBelow])}>
                        <Skeleton className={cn("h-3.5", j === 0 ? "w-40" : "w-16", c.align === "right" && "ml-auto")} />
                      </td>
                    ))}
                  </tr>
                ))
              : sorted.map((row) => {
                  const id = rowId(row);
                  const isSel = selected.has(id);
                  return (
                    <tr
                      key={id}
                      onClick={
                        onRowClick
                          ? (e) => {
                              // Ignore clicks on controls, and clicks that bubble through React portals (menus, dialogs opened from the row).
                              if (!e.currentTarget.contains(e.target as Node)) return;
                              if ((e.target as HTMLElement).closest("a,button,input,[role=checkbox],[role=combobox]")) return;
                              onRowClick(row);
                            }
                          : undefined
                      }
                      aria-selected={selectable ? isSel : undefined}
                      className={cn(
                        "border-b border-line-subtle last:border-0",
                        transition,
                        onRowClick && "cursor-pointer",
                        isSel ? "bg-selected" : "hover:bg-hover",
                      )}
                    >
                      {selectable && (
                        <td className="pl-4" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            aria-label="Select row"
                            checked={isSel}
                            onCheckedChange={(v) => {
                              const next = new Set(selected);
                              if (v) next.add(id);
                              else next.delete(id);
                              onSelectedChange?.(next);
                            }}
                          />
                        </td>
                      )}
                      {columns.map((c) => (
                        <td
                          key={c.id}
                          className={cn(
                            cellPad,
                            "text-fg",
                            c.align === "right" && "tabular text-right",
                            c.align === "center" && "text-center",
                            c.hideBelow && hide[c.hideBelow],
                          )}
                        >
                          {c.cell(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </ScrollRegion>
      {!loading && rows.length === 0 && empty}
    </div>
  );
}
