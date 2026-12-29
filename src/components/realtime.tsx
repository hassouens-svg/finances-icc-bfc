"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { realtimeJwtAction } from "@/server/actions/realtime";

const QUIET_MS = 4000;
// Au plus un rafraîchissement automatique par minute : une séance d'offrandes (des centaines d'enveloppes)
// ne doit pas recharger en boucle l'écran de chaque collègue connecté (lectures Appwrite).
const MIN_GAP_MS = 60_000;

/**
 * Rafraîchit l'écran quand une ligne change dans la base (ajout d'une dépense par un collègue, nouvelle demande publique…).
 * Supabase n'envoie que les événements des lignes que l'utilisateur a le droit de lire (RLS).
 * Le rafraîchissement attend que l'utilisateur n'interagisse plus (clic, saisie, navigation) pour ne jamais l'interrompre.
 */
export function RealtimeRefresher() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let lastInteraction = Date.now();
    let lastRefresh = 0;
    const mark = () => { lastInteraction = Date.now(); };
    const events = ["pointerdown", "keydown", "input", "focusin"] as const;
    events.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        const idle = Date.now() - lastInteraction;
        const editing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLSelectElement;
        const dialogOpen = !!document.querySelector("[role=dialog]");
        if (idle < QUIET_MS || editing || dialogOpen || document.hidden) return schedule(QUIET_MS - Math.min(idle, QUIET_MS) + 500);
        const wait = lastRefresh + MIN_GAP_MS - Date.now();
        if (wait > 0) return schedule(wait);
        lastRefresh = Date.now();
        router.refresh();
      }, delay);
    };
    (async () => {
      const jwt = await realtimeJwtAction().catch(() => null);
      if (!jwt || stopped) return;
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      await sb.realtime.setAuth(jwt);
      // Les règles de la base (RLS) ne transmettent que les lignes que la personne a le droit de lire
      const ch = sb.channel("icc-app").on("postgres_changes", { event: "*", schema: "public" }, () => { if (!timer) schedule(1500); }).subscribe();
      unsub = () => { void sb.removeChannel(ch); };
    })();
    return () => {
      stopped = true;
      unsub?.();
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
    };
  }, [router, pathname]);
  return null;
}
