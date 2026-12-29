import Link from "next/link";
import { formatEuro } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Stat = { label: string; value: number; kind?: "money" | "count"; href?: string; tone?: "default" | "warning"; hint?: string };

/** Bandeau de compteurs : plusieurs indicateurs dans une seule carte, séparés par des filets. */
export function StatStrip({ items }: { items: Stat[] }) {
  if (!items.length) return null;
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-bg shadow-card sm:grid-cols-3 lg:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]" style={{ ["--n" as string]: items.length }}>
      {items.map((s, i) => {
        const body = (
          <>
            <p className="truncate text-[12.5px] font-medium text-muted">{s.label}</p>
            <p className={cn("num mt-1 text-[18px] font-semibold tracking-[-0.02em]", s.tone === "warning" && s.value > 0 ? "text-warning" : "text-fg", s.kind !== "money" && s.value === 0 && "text-muted")}>
              {s.kind === "money" ? formatEuro(s.value) : s.value.toLocaleString("fr-FR")}
              {s.hint && <span className="ml-1.5 text-[12px] font-normal text-muted">{s.hint}</span>}
            </p>
          </>
        );
        const cls = cn("block px-4 py-3.5 sm:px-5", "border-border [&:not(:first-child)]:border-l max-sm:[&:nth-child(2n+1)]:border-l-0 max-sm:[&:nth-child(n+3)]:border-t", s.href && "transition-colors hover:bg-surface");
        return s.href ? <Link key={i} href={s.href} className={cls}>{body}</Link> : <div key={i} className={cls}>{body}</div>;
      })}
    </div>
  );
}
