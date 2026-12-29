import "server-only";
import { adminClient, Query } from "@/lib/appwrite/server";
import { insert } from "./data";

const APP = () => process.env.APP_URL ?? "http://localhost:3000";

/** Modèle des e-mails transactionnels : sobre, lisible sur téléphone, aux couleurs de l'application. */
export function emailLayout(title: string, bodyHtml: string, cta?: { label: string; url: string }, badge?: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F7F8FA;font-family:Inter,-apple-system,'Segoe UI',Arial,sans-serif;color:#111827;-webkit-font-smoothing:antialiased">
<table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr><td align="center" style="padding:32px 16px">
<table width="560" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #E5E7EB;border-radius:10px">
<tr><td style="padding:22px 28px;border-bottom:1px solid #E5E7EB">
  <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#5B3CC4;vertical-align:middle"></span>
  <span style="font-size:14px;font-weight:600;letter-spacing:-0.01em;vertical-align:middle;margin-left:8px">ICC BFC Finance</span>
</td></tr>
<tr><td style="padding:26px 28px 6px">
  <h1 style="font-size:20px;line-height:1.3;font-weight:650;letter-spacing:-0.02em;margin:0 0 10px">${title}</h1>
  ${badge ? `<span style="display:inline-block;background:#F1EEFB;color:#3F2A8C;border-radius:5px;padding:3px 8px;font-size:12px;font-weight:600;margin-bottom:12px">${badge}</span>` : ""}
  <div style="font-size:15px;line-height:1.6;color:#1F2937">${bodyHtml}</div>
</td></tr>
${cta ? `<tr><td style="padding:14px 28px 28px"><a href="${cta.url}" style="display:inline-block;background:#5B3CC4;color:#ffffff;text-decoration:none;border-radius:6px;padding:11px 18px;font-weight:600;font-size:14px">${cta.label}</a>
<p style="font-size:12px;color:#6B7280;margin:14px 0 0;line-height:1.5">Si le bouton ne fonctionne pas, copiez ce lien :<br><span style="color:#3F2A8C;word-break:break-all">${cta.url}</span></p></td></tr>` : `<tr><td style="padding:0 28px 22px"></td></tr>`}
<tr><td style="padding:16px 28px;border-top:1px solid #E5E7EB;color:#6B7280;font-size:12px;line-height:1.5">Impact Centre Chrétien — Bourgogne-Franche-Comté<br>Message automatique, merci de ne pas y répondre.</td></tr>
</table></td></tr></table></body></html>`;
}

/**
 * Envoi d'email via Resend (RESEND_API_KEY et EMAIL_FROM). Sans clé, l'email est seulement journalisé.
 */
export async function sendEmail({ to, subject, html }: { to: string; subject: string; html: string }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "ICC BFC Finance <onboarding@resend.dev>";
  if (!key) {
    console.info(`[email non envoyé — aucun fournisseur] → ${to} : ${subject}`);
    return false;
  }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (!r.ok) console.error(`[email refusé] ${r.status} → ${subject} :`, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) {
    console.error("email", e);
    return false;
  }
}

/** Notification dans l'app pour une liste d'utilisateurs. */
export async function notifyUsers(userIds: string[], churchId: string, n: { kind: string; title: string; body?: string; link?: string }) {
  const unique = [...new Set(userIds)];
  await Promise.all(
    unique.map((userId) =>
      insert("notifications", churchId, { userId, ...n, link: n.link ?? null, body: n.body ?? null }, {
        permissions: [`read("user:${userId}")`, `update("user:${userId}")`],
      }).catch((e) => console.error("notif", e)),
    ),
  );
}

/** Utilisateurs ayant un des rôles donnés dans l'église (+ admins de l'église mère si demandé). */
export async function usersWithRoles(teamId: string, roles: string[], includeMother = false) {
  const { teams } = adminClient();
  const ids: string[] = [];
  try {
    const m = await teams.listMemberships({ teamId, queries: [Query.limit(100)] });
    for (const x of m.memberships) if (x.confirm && x.roles.some((r) => roles.includes(r))) ids.push(x.userId);
  } catch {}
  if (includeMother) {
    try {
      const m = await teams.listMemberships({ teamId: "eglise-mere", queries: [Query.limit(100)] });
      for (const x of m.memberships) if (x.confirm) ids.push(x.userId);
    } catch {}
  }
  return [...new Set(ids)];
}

export async function emailUsers(userIds: string[], subject: string, html: string) {
  const { users } = adminClient();
  for (const id of userIds) {
    try {
      const u = await users.get({ userId: id });
      if (u.email) await sendEmail({ to: u.email, subject, html });
    } catch {}
  }
}

export function trackingUrl(token: string) {
  return `${APP()}/suivi/${token}`;
}
export function appUrl(path: string) {
  return `${APP()}${path}`;
}

/** Notifie un demandeur public (email si fourni). */
export async function notifyRequester(email: string | null | undefined, subject: string, statusLabel: string, message: string, token: string) {
  if (!email) return;
  await sendEmail({ to: email, subject, html: emailLayout(subject, `<p>${message}</p>`, { label: "Voir le suivi", url: trackingUrl(token) }, statusLabel) });
}

/** Personnes qui valident une étape du circuit pour une église. */
export async function approversFor(role: string, churchTeamId: string) {
  if (role === "mother_admin") return usersWithRoles("eglise-mere", ["admin"]);
  if (role === "general_treasurer") {
    const tg = await usersWithRoles("eglise-mere", ["general_treasurer"]);
    // Aucun trésorier général désigné : les administrateurs de l'église mère (qui peuvent valider) sont prévenus
    return tg.length ? tg : usersWithRoles("eglise-mere", ["admin"]);
  }
  return usersWithRoles(churchTeamId, [role]);
}
