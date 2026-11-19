"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { Empty, Loading, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { relative } from "@/lib/format";
import type { Notification, Paged } from "@/lib/types";

export default function NotificationsPage() {
  return (
    <RequireAuth>
      <Notifications />
    </RequireAuth>
  );
}

function Notifications() {
  const [items, setItems] = useState<Notification[] | null>(null);

  useEffect(() => {
    api<Paged<Notification>>("/notifications/").then((r) => {
      setItems(r.results);
      if (r.results.some((n) => !n.is_read)) void api("/notifications/mark-read", { method: "POST", body: {} });
    }).catch(() => setItems([]));
  }, []);

  return (
    <div className="container-x max-w-3xl py-10 md:py-14">
      <PageHeader eyebrow="Updates" title="Notifications" />
      {!items ? <Loading /> : items.length === 0 ? <Empty title="You are all caught up">Updates about your bookings will appear here.</Empty> : (
        <ul className="divide-y divide-line border-y border-line">
          {items.map((n) => {
            const body = (
              <>
                <span className={`mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${n.is_read ? "bg-paper text-muted" : "bg-ink text-white"}`}><Bell className="h-4 w-4" strokeWidth={1.7} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{n.title}</span>
                  <span className="mt-0.5 block text-sm text-charcoal">{n.body}</span>
                </span>
                <span className="shrink-0 text-xs text-muted">{relative(n.created_at)}</span>
              </>
            );
            return <li key={n.id}>{n.link ? <Link href={n.link} className="flex gap-4 py-5 hover:bg-paper/60">{body}</Link> : <div className="flex gap-4 py-5">{body}</div>}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
