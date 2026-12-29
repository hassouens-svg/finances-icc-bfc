import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";

export type ActivityItem = { id: string; at: string; actor: string; text: string; church?: string; href?: string };

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Qui a fait quoi, et quand : les dernières actions financières (pas la gestion des comptes, réservée au journal). */
export function ActivityFeed({ items, showChurch }: { items: ActivityItem[]; showChurch: boolean }) {
  return (
    <Card>
      <CardHeader title="Activité récente" />
      {items.length === 0 ? <p className="px-5 pb-5 text-[14px] text-muted">Aucune activité pour l&apos;instant</p> : (
        <ul className="divide-y divide-border border-t border-border">
          {items.map((a) => {
            const body = (
              <>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[11.5px] font-semibold text-slate-600">{initials(a.actor)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px]"><span className="font-medium">{a.actor}</span> <span className="text-muted">·</span> {a.text}</span>
                  <span className="num block text-[12.5px] text-muted">{formatDateTime(a.at)}{showChurch && a.church ? ` · ${a.church}` : ""}</span>
                </span>
              </>
            );
            return <li key={a.id}>{a.href ? <Link href={a.href} className="flex items-center gap-3 px-5 py-3 hover:bg-surface">{body}</Link> : <div className="flex items-center gap-3 px-5 py-3">{body}</div>}</li>;
          })}
        </ul>
      )}
    </Card>
  );
}
