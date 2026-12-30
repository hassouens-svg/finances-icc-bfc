"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { confirmCountAction } from "@/server/actions/offerings";

/** Le second compteur confirme depuis son propre compte, sans avoir accès à la saisie. */
export function ConfirmCountButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <Button type="button" className="mt-3 w-full" disabled={pending} onClick={() => start(async () => {
      const r = await confirmCountAction(sessionId);
      if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
    })}>{pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Je confirme ce comptage</Button>
  );
}
