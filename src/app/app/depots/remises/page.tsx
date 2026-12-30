import Link from "next/link";
import { HandCoins, Trash2 } from "lucide-react";
import { Query } from "@/lib/sb/compat";
import { NoAccess } from "@/components/no-access";
import { requireContext, canSeeModule, churchName, canHoldRemittances } from "@/server/context";
import { listScoped } from "@/server/data";
import { deleteRemittanceAction } from "@/server/actions/remittances";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/action-form";
import { remittanceBalance, REMITTANCE_LABELS } from "@/lib/remittances";
import { formatEuro, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RemitDialog, OutflowDialog } from "./dialogs";
import type { LocalRemittance } from "@/lib/types";

export const metadata = { title: "Remises des églises" };

export default async function RemittancesPage({ searchParams }: { searchParams: Promise<{ eglise?: string }> }) {
  const { eglise } = await searchParams;
  const ctx = await requireContext();
  if (!canSeeModule(ctx, "depots")) return <NoAccess />;
  const holder = canHoldRemittances(ctx);
  // Les trésoriers généraux voient toutes les enveloppes ; une église annexe ne voit que la sienne
  const annexes = ctx.churches.filter((c) => !c.isMother && (holder || ctx.scopeIds.includes(c.$id)));
  const rows = await listScoped<LocalRemittance>(ctx, "local_remittances", [Query.equal("archived", false), Query.orderDesc("date"), Query.orderDesc("$createdAt")], annexes.map((c) => c.$id));
  const selected = annexes.find((c) => c.$id === eglise) ?? (annexes.length === 1 ? annexes[0] : undefined);
  const shown = selected ? rows.filter((r) => r.churchId === selected.$id) : rows;
  const opts = annexes.map((c) => ({ id: c.$id, name: c.name }));
  const total = remittanceBalance(rows);

  // Solde après chaque mouvement (du plus ancien au plus récent), par église
  const after = new Map<string, number>();
  const running = new Map<string, number>();
  for (const r of [...shown].reverse()) {
    const v = (running.get(r.churchId) ?? 0) + (r.kind === "remise" ? r.amountCents : -r.amountCents);
    running.set(r.churchId, v);
    after.set(r.$id, v);
  }

  return (
    <>
      <PageHeader module={6} help="depots" back={{ href: "/app/depots", label: "Dépôts bancaires" }} title="Remises des églises"
        meta={`${annexes.length} église${annexes.length > 1 ? "s" : ""} · ${formatEuro(total)} en enveloppes`}
        actions={holder && annexes.length ? <><OutflowDialog churches={opts} churchId={selected?.$id} /><RemitDialog churches={opts} churchId={selected?.$id} /></> : undefined} />

      {annexes.length === 0 ? (
        <EmptyState icon={<HandCoins />} title="Aucune église annexe" description="Les remises concernent les églises qui apportent leur argent à l'église mère." />
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {annexes.map((c) => {
              const mine = rows.filter((r) => r.churchId === c.$id);
              const bal = remittanceBalance(mine);
              const last = mine.find((r) => r.kind === "remise");
              return (
                <Link key={c.$id} href={selected?.$id === c.$id && annexes.length > 1 ? "/app/depots/remises" : `/app/depots/remises?eglise=${c.$id}`}
                  className={cn("rounded-lg border bg-bg p-4 transition-colors hover:border-accent/50", selected?.$id === c.$id ? "border-accent ring-1 ring-accent/30" : "border-border")}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[14px] font-medium">{c.name}</p>
                    {c.depositsViaMother && <Badge tone="neutral" dot={false}>Famille connectée</Badge>}
                  </div>
                  <p className="num mt-2 text-[22px] font-semibold tracking-tight">{formatEuro(bal)}</p>
                  <p className="mt-0.5 text-[12.5px] text-muted">{last ? `Dernière remise le ${formatDate(last.date)}` : "Aucune remise"}</p>
                </Link>
              );
            })}
          </div>

          <Card>
            <CardHeader title={selected ? `Historique — ${selected.name}` : "Historique"} />
            {shown.length === 0 ? <p className="px-5 pb-5 text-[14px] text-muted">Aucun mouvement</p> : (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-[14px]">
                  <thead className="bg-surface text-left text-[12px] uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Date</th>
                      {!selected && <th className="px-4 py-2.5 font-medium">Église</th>}
                      <th className="px-4 py-2.5 font-medium">Mouvement</th>
                      <th className="hidden px-4 py-2.5 font-medium md:table-cell">Détail</th>
                      <th className="px-4 py-2.5 text-right font-medium">Montant</th>
                      <th className="px-4 py-2.5 text-right font-medium">Solde</th>
                      {holder && <th className="w-10" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {shown.map((r) => (
                      <tr key={r.$id}>
                        <td className="num whitespace-nowrap px-4 py-3">{formatDate(r.date)}</td>
                        {!selected && <td className="whitespace-nowrap px-4 py-3">{churchName(ctx, r.churchId)}</td>}
                        <td className="px-4 py-3"><span className="font-medium">{REMITTANCE_LABELS[r.kind]}</span><span className="block text-[12.5px] text-muted md:hidden">{r.label}</span></td>
                        <td className="hidden px-4 py-3 text-muted md:table-cell">
                          {[r.label, r.broughtBy && (r.kind === "remise" ? `remis par ${r.broughtBy}` : `à ${r.broughtBy}`), r.receivedByName && `saisi par ${r.receivedByName}`].filter(Boolean).join(" · ")}
                        </td>
                        <td className={cn("num whitespace-nowrap px-4 py-3 text-right font-medium", r.kind === "remise" ? "text-success" : "")}>{r.kind === "remise" ? "+" : "−"}{formatEuro(r.amountCents)}</td>
                        <td className="num whitespace-nowrap px-4 py-3 text-right text-muted">{selected ? formatEuro(after.get(r.$id) ?? 0) : ""}</td>
                        {holder && (
                          <td className="px-2 py-3">
                            <ActionButton size="icon-sm" variant="ghost" aria-label="Annuler ce mouvement" action={deleteRemittanceAction} payload={{ id: r.$id }} confirm={`Annuler ${r.reference} (${formatEuro(r.amountCents)}) ?`}><Trash2 /></ActionButton>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}
