import { NextResponse, type NextRequest } from "next/server";
import { Query } from "@/lib/sb/compat";
import { adminList, churchById } from "@/server/data";
import { notifyUsers, usersWithRoles, emailUsers, emailLayout, appUrl, approversFor, sendEmail } from "@/server/notify";
import { getSettings } from "@/server/lookups";
import { computeBalances } from "@/lib/finance";
import { currentRole } from "@/lib/workflow";
import { formatEuro } from "@/lib/format";
import { depositDue } from "@/lib/deposit-due";
import type { BankAccount, CashMovement, Church, Department, Expense, PublicLink } from "@/lib/types";

export const runtime = "nodejs";

/**
 * Tâches planifiées (Vercel Cron, voir vercel.json) — protégées par CRON_SECRET.
 *  - rappels des validations en retard
 *  - alerte « caisse à déposer » et dépôt du mois en retard (à partir du jour limite, tous les 3 jours)
 *  - le 25 du mois : rappel aux responsables de département pour leurs besoins du mois suivant
 *  - lundi : résumé hebdomadaire régional à l'église mère
 */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const settings = await getSettings();
  const out = { reminders: 0, cash: 0, depositsLate: 0, needsReminders: 0, summary: false };
  const late = await adminList<Expense>("expenses", [Query.equal("status", "in_approval"), Query.equal("archived", false)]);
  for (const e of late) {
    const role = currentRole(e);
    if (!role || !e.stepStartedAt) continue;
    const delay = 72 * 3600_000;
    if (Date.now() - new Date(e.stepStartedAt).getTime() < delay) continue;
    const church = await churchById(e.churchId);
    const ids = await approversFor(role, church.teamId);
    await notifyUsers(ids, e.churchId, { kind: "reminder", title: `Rappel : dépense à valider (${formatEuro(e.amountCents)})`, body: `${e.title} — ${church.name}`, link: `/app/depenses/${e.$id}` });
    await emailUsers(ids, `Rappel : une dépense attend votre validation`, emailLayout("Validation en retard", `<p><b>${e.title}</b> — ${formatEuro(e.amountCents)} (${church.name})</p>`, { label: "Valider", url: appUrl(`/app/depenses/${e.$id}`) }));
    out.reminders++;
  }
  const churches = await adminList<Church>("churches", [Query.equal("active", true)]);
  const [movs, accounts] = await Promise.all([adminList<CashMovement>("cash_movements", [Query.select(["churchId", "account", "direction", "amountCents", "date", "sourceType"])], ), adminList<BankAccount>("bank_accounts", [])]);
  const today = new Date();
  const lines: string[] = [];
  for (const c of churches) {
    const b = computeBalances(movs.filter((m) => m.churchId === c.$id), accounts.filter((a) => a.churchId === c.$id));
    lines.push(`<tr><td>${c.name}</td><td align="right">${formatEuro(b.cash)}</td><td align="right">${formatEuro(b.total)}</td></tr>`);
    if (b.cash > settings.cashMaxCents) {
      const ids = await usersWithRoles(c.teamId, ["treasurer"]);
      await notifyUsers(ids, c.$id, { kind: "cash", title: `Caisse à déposer : ${formatEuro(b.cash)}`, body: "Le plafond de caisse est dépassé.", link: "/app/depots/nouveau" });
      out.cash++;
    }
    // Dépôt du mois écoulé : rappel au jour limite puis tous les 3 jours tant qu'il manque
    const dd = depositDue(movs.filter((m) => m.churchId === c.$id), settings.depositDueDay, today);
    if (dd.late && (today.getUTCDate() - settings.depositDueDay) % 3 === 0) {
      const ids = [...new Set([...(await usersWithRoles(c.teamId, ["treasurer", "admin"])), ...(await approversFor("general_treasurer", c.teamId))])];
      const title = `Dépôt bancaire de ${dd.monthLabel} à faire : ${formatEuro(dd.remaining)}`;
      await notifyUsers(ids, c.$id, { kind: "cash", title, body: c.name, link: "/app/depots/nouveau" });
      await emailUsers(ids, `${title} — ${c.name}`, emailLayout("Dépôt bancaire en retard", `<p>L'argent de <b>${dd.monthLabel}</b> n'est pas encore déposé en banque pour <b>${c.name}</b> : <b>${formatEuro(dd.remaining)}</b>.</p><p>Le dépôt devait être fait avant le ${settings.depositDueDay} du mois.</p>`, { label: "Enregistrer le dépôt", url: appUrl("/app/depots/nouveau") }));
      out.depositsLate++;
    }
  }

  // Rappel mensuel aux responsables de département (le 25) : exprimer les besoins du mois suivant
  if (settings.needsReminder && today.getUTCDate() === 25) {
    const [deps, links] = await Promise.all([adminList<Department>("departments", [Query.equal("archived", false)]), adminList<PublicLink>("public_links", [Query.equal("kind", "funding"), Query.equal("active", true)])]);
    const next = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1)).toLocaleDateString("fr-FR", { month: "long", timeZone: "UTC" });
    for (const d of deps) {
      if (!d.leaderEmail) continue;
      const link = links.find((l) => l.churchId === d.churchId && l.departmentId === d.$id) ?? links.find((l) => l.churchId === d.churchId && !l.departmentId);
      if (!link) continue;
      const church = churches.find((c) => c.$id === d.churchId);
      await sendEmail({
        to: d.leaderEmail,
        subject: `Besoins de ${d.name} pour ${next}`,
        html: emailLayout(`Vos besoins pour ${next}`, `<p>Bonjour ${d.leaderName ?? ""},</p><p>Merci d'indiquer les besoins du département <b>${d.name}</b>${church ? ` (${church.name})` : ""} pour le mois de ${next}. Ils seront étudiés selon la trésorerie disponible, et vous recevrez la réponse par mail.</p>`, { label: "Exprimer mes besoins", url: appUrl(`/p/${link.token}`) }),
      });
      out.needsReminders++;
    }
  }
  if (new Date().getUTCDay() === 1) {
    const admins = await usersWithRoles("eglise-mere", ["admin"]);
    await emailUsers(admins, "Résumé hebdomadaire de la région", emailLayout("Résumé de la semaine", `<table width="100%" style="font-size:14px"><tr><th align="left">Église</th><th align="right">En caisse</th><th align="right">Trésorerie</th></tr>${lines.join("")}</table>`, { label: "Ouvrir le tableau de bord", url: appUrl("/app") }));
    out.summary = true;
  }
  return NextResponse.json(out);
}
