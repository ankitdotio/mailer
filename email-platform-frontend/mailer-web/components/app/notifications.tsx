"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, AlertTriangle, BellOff, CheckCircle2, Info } from "lucide-react";
import { Button, Drawer, EmptyState, ErrorState, Skeleton, cn } from "@mailer/ui";
import { api, type NotificationItem } from "@/lib/api";
import { useOrg } from "@/lib/session";
import type { Loaded } from "@/lib/use-load";

/** Fired after read state changes elsewhere (e.g. the notifications page) so the bell refreshes. */
export const NOTIFICATIONS_CHANGED = "mailer:notifications-changed";

const icons = {
  info: { I: Info, cls: "bg-info-soft text-info" },
  success: { I: CheckCircle2, cls: "bg-success-soft text-success" },
  warning: { I: AlertTriangle, cls: "bg-warning-soft text-warning" },
  danger: { I: AlertCircle, cls: "bg-danger-soft text-danger" },
} as const;

export function NotificationCenter({ open, onOpenChange, items }: { open: boolean; onOpenChange: (o: boolean) => void; items: Loaded<NotificationItem[]> }) {
  const { summary } = useOrg();
  const router = useRouter();
  const [filter, setFilter] = React.useState<"all" | "unread">("all");
  const list = (items.data ?? []).filter((n) => filter === "all" || !n.read);
  const unreadIds = (items.data ?? []).filter((n) => !n.read).map((n) => n.id);

  const markRead = async (ids: string[]) => {
    if (!ids.length) return;
    await api.workspace.markNotificationsRead(summary.id, ids);
    items.reload();
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      width={420}
      title="Notifications"
      description={`For ${summary.name}`}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button variant="secondary" size="sm" disabled={!unreadIds.length} onClick={() => void markRead(unreadIds)}>
            Mark all as read
          </Button>
          <Button variant="ghost" size="sm" onClick={() => { onOpenChange(false); router.push(`/app/${summary.slug}/notifications`); }}>
            View all
          </Button>
        </div>
      }
    >
      <div role="tablist" aria-label="Filter notifications" className="mb-4 inline-flex gap-0.5 rounded-lg bg-muted p-0.5">
        {(["all", "unread"] as const).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn("h-7 rounded-md px-3 text-sm font-medium capitalize", filter === f ? "bg-surface text-fg shadow-sm" : "text-fg-subtle hover:text-fg")}
          >
            {f}
            {f === "unread" && unreadIds.length > 0 && ` (${unreadIds.length})`}
          </button>
        ))}
      </div>
      {items.loading && !items.data ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : items.error && !items.data ? (
        <ErrorState title="Couldn't load notifications" description={items.error.message} onRetry={items.reload} />
      ) : list.length === 0 ? (
        <EmptyState compact icon={<BellOff />} title={filter === "unread" ? "You're all caught up" : "No notifications yet"} description="We'll let you know about connection problems, verification results and finished campaigns." />
      ) : (
        <ul className="-mx-2 space-y-1">
          {list.map((n) => {
            const { I, cls } = icons[n.kind];
            return (
              <li key={n.id}>
                <button
                  onClick={async () => {
                    await markRead(n.read ? [] : [n.id]);
                    if (n.href) {
                      onOpenChange(false);
                      router.push(n.href);
                    }
                  }}
                  className="flex w-full gap-3 rounded-lg p-2.5 text-left outline-none transition-colors hover:bg-hover focus-visible:shadow-[var(--ring-focus)]"
                >
                  <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", cls)}>
                    <I className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className={cn("text-sm", n.read ? "font-medium text-fg-muted" : "font-semibold text-fg")}>{n.title}</span>
                      {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" role="img" aria-label="Unread" />}
                    </span>
                    <span className="mt-0.5 block text-sm text-fg-muted">{n.body}</span>
                    <span className="mt-1 block text-xs text-fg-subtle">{n.at}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Drawer>
  );
}
