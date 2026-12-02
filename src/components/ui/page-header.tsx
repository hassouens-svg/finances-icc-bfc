import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { MODULES } from "@/lib/guide";
import { ModuleHelp } from "@/components/module-help";

// `description` est accepté mais n'est plus affiché : interface épurée, l'aide est derrière le bouton « ? ».
export function PageHeader({ title, description: _description, meta, actions, back, eyebrow, module, help }: { title: React.ReactNode; description?: React.ReactNode; meta?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string }; eyebrow?: React.ReactNode; module?: number; help?: string }) {
  const mod = module ? MODULES.find((m) => m.num === module) : undefined;
  if (mod && !eyebrow) eyebrow = <ModuleTag num={mod.num!} title={mod.title.split(" — ")[0]!} />;
  return (
    <div className="mb-6 animate-fade-up">
      {back && (
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg">
          <ChevronLeft className="size-4" /> {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
          <div className="flex items-center gap-2">
            <h1 className="text-[24px] font-semibold tracking-[-0.02em] sm:text-[28px]">{title}</h1>
            {help && <ModuleHelp id={help} />}
          </div>
          {meta && <p className="mt-1 text-[14px] text-muted">{meta}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function ModuleTag({ num, title }: { num: number; title: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
      <span className="num text-accent">{String(num).padStart(2, "0")}</span>
      {title}
    </span>
  );
}
