"use client";
import * as React from "react";
import Link from "next/link";
import { HelpCircle, ArrowRight } from "lucide-react";
import { guideFor } from "@/lib/guide";
import { Dialog, DialogContent } from "@/components/ui/dialog";

/** Aide du module : un bouton « ? » discret à côté du titre, les étapes s'ouvrent à la demande. */
export function ModuleHelp({ id }: { id: string }) {
  const g = guideFor(id);
  const [open, setOpen] = React.useState(false);
  if (!g) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Comment ça marche ?" title="Comment ça marche ?"
        className="grid size-7 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-accent">
        <HelpCircle className="size-[18px]" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Comment ça marche ?">
          <ol className="space-y-4">
            {g.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] font-semibold text-accent">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-[14px] font-medium">{s.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{s.text}</p>
                  {s.href && s.cta && <Link href={s.href} onClick={() => setOpen(false)} className="mt-1 inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">{s.cta} <ArrowRight className="size-3.5" /></Link>}
                </div>
              </li>
            ))}
          </ol>
          <Link href={`/app/guide#${g.id}`} onClick={() => setOpen(false)} className="mt-5 inline-block text-[13px] font-medium text-accent hover:underline">Guide complet →</Link>
        </DialogContent>
      </Dialog>
    </>
  );
}
