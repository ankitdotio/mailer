"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import { useRouter } from "next/navigation";
import { CornerDownLeft, FileText, Globe, Search, Send, UserRound } from "lucide-react";
import { Kbd, Modal, Spinner, cn } from "@mailer/ui";
import { api, type SearchResult } from "@/lib/api";
import { useOrg } from "@/lib/session";
import { navGroups } from "./shell";

const kindIcon = { campaign: Send, domain: Globe, sender: UserRound, page: FileText } as const;

/** Global search: jump to any page, or find campaigns and domains in the current organization. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { summary } = useOrg();
  const router = useRouter();
  const [q, setQ] = React.useState("");
  // The last search that finished, tagged with the query it answered; "loading" is whatever differs from the current query.
  const [found, setFound] = React.useState<{ sig: string; items: SearchResult[]; failed: boolean } | null>(null);
  const [index, setIndex] = React.useState(0);
  const base = `/app/${summary.slug}`;

  useOnChange([open], () => {
    if (!open) {
      setQ("");
      setFound(null);
      setIndex(0);
    }
  });

  const searching = q.trim() !== "";
  const sig = `${summary.id}|${q}`;
  const remote = searching && found ? found.items : [];
  const failed = searching && !!found?.failed;
  const loading = searching && found?.sig !== sig;

  // Debounced, org-scoped search; stale responses are dropped.
  React.useEffect(() => {
    if (!searching) return;
    let live = true;
    const t = setTimeout(() => {
      api.workspace.search(summary.id, q).then(
        (items) => live && setFound({ sig, items, failed: false }),
        () => live && setFound((f) => ({ sig, items: f?.items ?? [], failed: true })),
      );
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [searching, q, summary.id, sig]);

  const pages: SearchResult[] = [
    ...navGroups.flatMap((g) => g.items.map((n) => ({ kind: "page" as const, title: n.label, subtitle: g.title ?? "Workspace", href: base + n.path }))),
    { kind: "page" as const, title: "Help and support", subtitle: "Help", href: `${base}/help` },
  ].filter((p) => !q.trim() || p.title.toLowerCase().includes(q.trim().toLowerCase()));

  const results = [...remote, ...pages];
  const go = (r: SearchResult) => {
    onOpenChange(false);
    router.push(r.href);
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="md" title="Search">
      {/* Combobox pattern: arrow keys from the search input move the active option. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIndex((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && results[index]) {
            e.preventDefault();
            go(results[index]!);
          }
        }}
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input
            // eslint-disable-next-line jsx-a11y/no-autofocus -- first field of the search dialog
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIndex(0);
            }}
            placeholder="Search campaigns, domains, pages…"
            aria-label="Search"
            aria-controls="search-results"
            aria-activedescendant={results[index] ? `sr-${index}` : undefined}
            role="combobox"
            aria-expanded
            className="h-11 w-full rounded-lg border border-line bg-surface pl-9 pr-10 text-md text-fg outline-none placeholder:text-fg-placeholder focus:border-focus focus:shadow-[var(--ring-accent)]"
          />
          {loading && <Spinner size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle" />}
        </div>
        <ul id="search-results" role="listbox" aria-label="Results" className="mt-3 max-h-[50vh] overflow-y-auto">
          {failed && <li className="px-3 py-2 text-sm text-danger-fg">Search is unavailable right now. Pages are still listed below.</li>}
          {q.trim() && !loading && !failed && remote.length === 0 && <li className="px-3 py-2 text-sm text-fg-subtle">No campaigns or domains match “{q}”.</li>}
          {results.map((r, i) => {
            const I = kindIcon[r.kind];
            return (
              // Options are chosen with the keyboard through the input (aria-activedescendant); click is for pointers.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={r.href + r.title}
                id={`sr-${i}`}
                role="option"
                aria-selected={i === index}
                onMouseEnter={() => setIndex(i)}
                onClick={() => go(r)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-md px-3 py-2", i === index && "bg-hover")}
              >
                <I className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-fg">{r.title}</span>
                  <span className="block truncate text-xs capitalize text-fg-subtle">{r.subtitle}</span>
                </span>
                {i === index && <CornerDownLeft className="size-3.5 text-fg-subtle" aria-hidden />}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 flex items-center gap-3 border-t border-line-subtle pt-3 text-xs text-fg-subtle">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>Enter</Kbd> to open
          </span>
          <span className="ml-auto">Searches {summary.name} only</span>
        </p>
      </div>
    </Modal>
  );
}
