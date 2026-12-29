import Link from "next/link";
import { Building2, MapPin, Crown, ChevronRight } from "lucide-react";
import { requireContext, assertChurchCreator } from "@/server/context";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader, Section } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ChurchDialog, CityDialog } from "@/components/admin/forms";
import { logoUrl } from "@/lib/logo";
import { churchSetup } from "@/server/setup";

export const metadata = { title: "Villes & églises" };

export default async function ChurchesPage() {
  const ctx = await requireContext();
  assertChurchCreator(ctx);
  const cities = ctx.cities.map((c) => ({ value: c.$id, label: c.name }));
  const setups = await churchSetup(ctx.allChurches);
  return (
    <>
      <PageHeader
        back={{ href: "/app/admin", label: "Administration" }}
        title="Villes & églises"
        description="L'église mère pilote les églises filles. Chaque église ne voit que ses propres données."
        actions={<><CityDialog /><ChurchDialog cities={cities} isSuperAdmin={ctx.isSuperAdmin} defaultMother={!ctx.motherChurch} /></>}
      />
      {ctx.cities.length === 0 ? (
        <EmptyState icon={<MapPin />} title="Créez votre première église" description="Commencez par l'église mère (ex. ICC Dijon) avec son logo : la ville se crée en même temps." action={<ChurchDialog cities={cities} isSuperAdmin={ctx.isSuperAdmin} defaultMother={!ctx.motherChurch} />} />
      ) : (
        <div className="space-y-6">
          {ctx.cities.map((city) => {
            const churches = ctx.allChurches.filter((c) => c.cityId === city.$id);
            return (
              <Section key={city.$id} title={city.name} meta={city.region ?? undefined} action={<CityDialog city={{ id: city.$id, name: city.name, region: city.region }} />}>
                {churches.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-[14px] text-muted">Aucune église dans cette ville.</p>
                ) : (
                  <Card className="divide-y divide-border">
                    {churches.map((c) => (
                      <Link key={c.$id} href={`/app/admin/eglises/${c.$id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface">
                        {logoUrl(c) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={logoUrl(c)!} alt={`Logo ${c.name}`} className="size-10 rounded-xl border border-border object-cover" />
                        ) : (
                          <span className={`grid size-10 place-items-center rounded-xl ${c.isMother ? "bg-accent text-white" : "bg-surface-2 text-muted"}`}>
                            {c.isMother ? <Crown className="size-5" /> : <Building2 className="size-5" />}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2 text-[15px] font-medium">{c.name}{c.isMother && <Badge tone="progress" dot={false}>Église mère</Badge>}{!c.active && <Badge tone="neutral" dot={false}>Archivée</Badge>}</span>
                          <span className="block text-[13px] text-muted">Préfixe {c.refPrefix}{c.pastorName ? ` · ${c.pastorName}` : ""}</span>
                          {(() => { const st = setups.find((x) => x.church.$id === c.$id); return st && st.done < st.total ? <span className="mt-1 inline-block rounded-full bg-warning-soft px-2 py-0.5 text-[12px] font-medium text-warning">Mise en place {st.done}/{st.total}</span> : <span className="mt-1 inline-block rounded-full bg-success-soft px-2 py-0.5 text-[12px] font-medium text-success">Prête</span>; })()}
                        </span>
                        <ChevronRight className="size-4 text-muted" />
                      </Link>
                    ))}
                  </Card>
                )}
              </Section>
            );
          })}
          {ctx.allChurches.some((c) => !c.cityId) && (
            <Card><CardHeader title="Églises sans ville" /></Card>
          )}
        </div>
      )}
    </>
  );
}
