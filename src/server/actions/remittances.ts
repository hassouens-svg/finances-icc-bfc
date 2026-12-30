"use server";
import { z } from "zod";
import { Query } from "@/lib/sb/compat";
import { requireContext, ForbiddenError, canHoldRemittances } from "../context";
import { run, UserError, formToObject } from "../action";
import { insert, audit, churchReference, assertNotLocked, adminGet, adminList, revalidateApp } from "../data";
import { writeMovements } from "../deposits";
import { adminClient } from "@/lib/appwrite/server";
import { DATABASE_ID } from "@/lib/schema";
import { zCents, zDate, zOptText } from "@/lib/zod";
import { formatEuro } from "@/lib/format";
import { remittanceBalance, REMITTANCE_LABELS } from "@/lib/remittances";
import type { ActionResult } from "@/lib/action-types";
import type { LocalRemittance } from "@/lib/types";

/**
 * Mouvement d'enveloppe d'une église annexe, gardée par l'église mère.
 *  - remise : l'annexe apporte son argent → sa caisse diminue, l'enveloppe augmente
 *  - dépense : payée avec l'argent de l'enveloppe
 *  - versement : ajouté au dépôt bancaire de l'église mère → la caisse de l'église mère augmente
 *  - rendu : l'argent repart vers l'annexe → sa caisse augmente
 */
export async function saveRemittanceAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    if (!canHoldRemittances(ctx)) throw new ForbiddenError("Réservé aux trésoriers généraux et à l'église mère.");
    const d = z.object({
      churchId: z.string().min(1, "Choisissez l'église."),
      kind: z.enum(["remise", "depense", "versement", "rendu"]),
      date: zDate("La date"),
      amount: zCents("Le montant"),
      label: zOptText(200),
      broughtBy: zOptText(160),
      note: zOptText(2000),
    }).parse(formToObject(fd));
    const church = ctx.allChurches.find((c) => c.$id === d.churchId);
    const mother = ctx.motherChurch;
    if (!church || church.isMother) throw new UserError("Choisissez une église annexe.");
    if (!mother) throw new UserError("Aucune église mère n'est définie.");
    if (d.kind === "depense" && !d.label) throw new UserError("Indiquez le motif de la dépense.");
    await assertNotLocked(ctx, church.$id, d.date);
    if (d.kind !== "remise") {
      const rows = await adminList<LocalRemittance>("local_remittances", [Query.equal("churchId", church.$id), Query.equal("archived", false)]);
      const bal = remittanceBalance(rows);
      if (d.amount > bal) throw new UserError(`L'enveloppe de ${church.name} ne contient que ${formatEuro(bal)}.`);
    }
    const reference = await churchReference(church.$id, "REM", new Date(d.date));
    const row = await insert<LocalRemittance>("local_remittances", church.$id, {
      reference, date: d.date, kind: d.kind, amountCents: d.amount, label: d.label, broughtBy: d.broughtBy, note: d.note,
      receivedByName: ctx.user.name, receivedById: ctx.user.id, createdBy: ctx.user.id,
    });
    const label = `${REMITTANCE_LABELS[d.kind]} ${reference}${d.label ? ` — ${d.label}` : ""}`;
    if (d.kind === "remise") await writeMovements(church.$id, [{ date: d.date, account: "cash", direction: "out", amountCents: d.amount, sourceType: "remittance", sourceId: row.$id, label: `Remis à ${mother.name} (${reference})` }], ctx.user.id);
    if (d.kind === "rendu") await writeMovements(church.$id, [{ date: d.date, account: "cash", direction: "in", amountCents: d.amount, sourceType: "remittance", sourceId: row.$id, label: `Rendu par ${mother.name} (${reference})` }], ctx.user.id);
    if (d.kind === "versement") await writeMovements(mother.$id, [{ date: d.date, account: "cash", direction: "in", amountCents: d.amount, sourceType: "remittance", sourceId: row.$id, label: `Fonds de ${church.name} pour le dépôt (${reference})` }], ctx.user.id);
    await audit(ctx, church.$id, "create", "local_remittance", row.$id, `${label} : ${formatEuro(d.amount)}${d.broughtBy ? ` (remis par ${d.broughtBy})` : ""}`);
    revalidateApp();
    return { ok: true, message: `${REMITTANCE_LABELS[d.kind]} enregistrée : ${formatEuro(d.amount)}.` };
  });
}

/** Annulation d'un mouvement d'enveloppe (erreur de saisie), avec ses écritures de caisse. */
export async function deleteRemittanceAction(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    if (!canHoldRemittances(ctx)) throw new ForbiddenError();
    const id = String(fd.get("id"));
    const r = await adminGet<LocalRemittance>("local_remittances", id);
    if (!r || r.archived) throw new UserError("Mouvement introuvable.");
    await assertNotLocked(ctx, r.churchId, r.date);
    const { db } = adminClient();
    for (const m of await adminList("cash_movements", [Query.equal("sourceType", "remittance"), Query.equal("sourceId", r.$id)])) {
      await db.deleteRow({ databaseId: DATABASE_ID, tableId: "cash_movements", rowId: m.$id });
    }
    await db.updateRow({ databaseId: DATABASE_ID, tableId: "local_remittances", rowId: r.$id, data: { archived: true } });
    await audit(ctx, r.churchId, "delete", "local_remittance", r.$id, `Mouvement d'enveloppe annulé : ${r.reference} (${formatEuro(r.amountCents)})`);
    revalidateApp();
    return { ok: true, message: "Mouvement annulé." };
  });
}
