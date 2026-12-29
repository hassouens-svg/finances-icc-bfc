// Point d'entrée du Worker Cloudflare : l'application Next.js (OpenNext) + la tâche quotidienne des alertes.
// @ts-expect-error -- fichier généré par `opennextjs-cloudflare build`
import { default as handler } from "../.open-next/worker.js";

type Env = { APP_URL?: string; CRON_SECRET?: string };

export default {
  fetch: handler.fetch,
  // Remplace le « cron » Vercel : appelle /api/cron chaque jour (voir triggers.crons dans wrangler.jsonc)
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    if (!env.APP_URL || !env.CRON_SECRET) return;
    const req = new Request(new URL("/api/cron", env.APP_URL), { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
    ctx.waitUntil(handler.fetch(req, env, ctx));
  },
};
