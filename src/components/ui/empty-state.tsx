import * as React from "react";
import { cn } from "@/lib/utils";

export function EmptyState({ icon, title, description: _d, action, className }: { icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center", className)}>
      <div className="relative mb-4">
        <div className="absolute inset-0 -m-3 rounded-full bg-accent-soft blur-xl" />
        <div className="relative grid size-12 place-items-center rounded-2xl border border-border bg-bg text-accent shadow-card [&_svg]:size-5">{icon}</div>
      </div>
      <p className="text-[15px] font-semibold tracking-tight">{title}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
