"use server";
import { z } from "zod";
import { Query } from "@/lib/sb/compat";
import { run, UserError, formToObject } from "../action";
import { insert, patch, audit, recordStatus, churchReference, adminList, adminGet, churchById } from "../data";
import { saveFiles } from "../files";
import { getSettings } from "../lookups";
import { rateLimit } from "../ratelimit";
import { randomToken } from "../tokens";
import { notifyUsers, usersWithRoles, notifyRequester, trackingUrl } from "../notify";
import { zText, zCents, zOptText, zOptEmail, zOptDate, zId } from "@/lib/zod";
import { PRIORITIES } from "@/lib/schema";
import { formatEuro } from "@/lib/format";
import type { ActionResult } from "@/lib/action-types";
import type { PublicLink, Department, Reimbursement } from "@/lib/types";

async function checkLink(token: string, kind: PublicLink["kind"]) {
  const link = (await adminList<PublicLink>("public_links", [Query.equal("token", token), Query.limit(1)]))[0];
  if (!link || !link.active || link.kind !== kind || (link.expiresAt && new Date(link.expiresAt) < new Date())) throw new UserError("Ce lien n'est plus actif. Demandez un nouveau lien à votre trésorier.");
  const church = await churchById(link.churchId);
  if (!church.active) throw new UserError("Ce lien n'est plus actif.");
  return { link, church };
}

function antiBot(raw: Record<string, unknown>) {
  if (raw.website) throw new UserError("Envoi refusé.");
  const started = Number(raw.startedAt);
  if (!started || Date.now() - started < 3000) throw new UserError("Envoi trop rapide : vérifiez le formulaire puis réessayez.");
}

const requester = {
  requesterName: zText("Votre nom", 160),
  requesterEmail: zOptEmail(),
  requesterPhone: z.string({ error: "Indiquez votre téléphone." }).trim().min(6, "Indiquez votre téléphone (WhatsApp de préférence).").max(40),
  consent: z.literal("on", { error: "Merci d'accepter l'utilisation de vos données pour traiter la demande." }),
};

export async function submitFundingAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const raw = formToObject(fd);
    antiBot(raw);
    const token = String(raw.token ?? "");
    if (!(await rateLimit(`pub:${token}`))) throw new UserError("Trop d'envois depuis cet appareil. Réessayez dans quelques minutes.");
    const { link, church } = await checkLink(token, "funding");
    const d = z.object({
      ...requester, departmentId: zId(), title: zText("Le titre du besoin", 200), description: zOptText(4000), estimated: zCents("Le montant estimé"),
      wishedDate: zOptDate(), priority: z.enum(PRIORITIES).default("normal"),
    }).parse(raw);
    const depId = link.departmentId ?? d.departmentId;
    if (depId) {
      const dep = await adminGet<Department>("departments", depId);
      if (!dep || dep.churchId !== church.$id) throw new UserError("Département inconnu.");
    }
    const trackingToken = randomToken(24);
    const reference = await churchReference(church.$id, "BES");
    const row = await insert("funding_requests", church.$id, {
      reference, publicLinkId: link.$id, requesterName: d.requesterName, requesterEmail: d.requesterEmail, requesterPhone: d.requesterPhone, departmentId: depId,
      title: d.title, description: d.description, estimatedCents: d.estimated, wishedDate: d.wishedDate, priority: d.priority, status: "received", trackingToken,
    });
    const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length) await saveFiles(files.slice(0, 6), church.$id, "funding_request", row.$id, d.requesterName);
    await recordStatus({ name: d.requesterName }, church.$id, "funding_request", row.$id, null, "received");
    await patch("public_links", link.$id, { submissionsCount: link.submissionsCount + 1 });
    await audit(null, church.$id, "public_submit", "funding_request", row.$id, `Besoin ${reference} reçu de ${d.requesterName} (${formatEuro(d.estimated)})`);
    const treasurers = await usersWithRoles(church.teamId, ["treasurer"]);
    await notifyUsers(treasurers, church.$id, { kind: "funding", title: `Nouveau besoin : ${d.title}`, body: `${d.requesterName} · ${formatEuro(d.estimated)}`, link: `/app/besoins/${row.$id}` });
    await notifyRequester(d.requesterEmail, `Besoin ${reference} bien reçu`, "Reçu", `Bonjour ${d.requesterName}, votre besoin « ${d.title} » a bien été transmis à ${church.name}. Vous serez prévenu à chaque étape.`, trackingToken);
    return { ok: true, redirect: `${trackingUrl(trackingToken).replace(/^https?:\/\/[^/]+/, "")}?nouveau=1` };
  });
}

export async function submitReimbursementAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const raw = formToObject(fd);
    antiBot(raw);
    const token = String(raw.token ?? "");
    if (!(await rateLimit(`pub:${token}`))) throw new UserError("Trop d'envois depuis cet appareil. Réessayez dans quelques minutes.");
    const { link, church } = await checkLink(token, "reimbursement");
    const d = z.object({
      ...requester, departmentId: zId(), reason: zText("Le motif", 2000), expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date de la dépense invalide."),
      amount: zCents(), wishedMethod: z.enum(["transfer", "cash", "other"]),
    }).parse(raw);
    const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length && (await getSettings()).reimbReceiptRequired) throw new UserError("La photo du justificatif (ticket, facture, reçu) est obligatoire.");
    if (d.departmentId) {
      const dep = await adminGet<Department>("departments", d.departmentId);
      if (!dep || dep.churchId !== church.$id) throw new UserError("Département inconnu.");
    }
    const trackingToken = randomToken(24);
    const reference = await churchReference(church.$id, "RMB");
    const row = await insert("reimbursements", church.$id, {
      reference, requesterName: d.requesterName, requesterEmail: d.requesterEmail, requesterPhone: d.requesterPhone, departmentId: d.departmentId, reason: d.reason,
      expenseDate: new Date(`${d.expenseDate}T12:00:00Z`).toISOString(), amountCents: d.amount, wishedMethod: d.wishedMethod, status: "submitted", trackingToken,
    });
    await saveFiles(files.slice(0, 8), church.$id, "reimbursement", row.$id, d.requesterName);
    await recordStatus({ name: d.requesterName }, church.$id, "reimbursement", row.$id, null, "submitted");
    await patch("public_links", link.$id, { submissionsCount: link.submissionsCount + 1 });
    await audit(null, church.$id, "public_submit", "reimbursement", row.$id, `Remboursement ${reference} demandé par ${d.requesterName} (${formatEuro(d.amount)})`);
    const treasurers = await usersWithRoles(church.teamId, ["treasurer"]);
    await notifyUsers(treasurers, church.$id, { kind: "reimbursement", title: `Nouvelle demande de remboursement`, body: `${d.requesterName} · ${formatEuro(d.amount)}`, link: `/app/remboursements/${row.$id}` });
    await notifyRequester(d.requesterEmail, `Demande ${reference} bien reçue`, "Soumise", `Bonjour ${d.requesterName}, votre demande de remboursement de ${formatEuro(d.amount)} a bien été transmise à ${church.name}.`, trackingToken);
    return { ok: true, redirect: `/suivi/${trackingToken}?nouveau=1` };
  });
}

/** Signature de réception par le bénéficiaire, depuis son lien de suivi (sans compte). */
export async function publicSignReceiptAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const d = z.object({
      token: z.string().regex(/^[\w-]{20,64}$/),
      signedName: z.string().trim().min(2, "Indiquez votre nom.").max(160),
      signature: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Signez dans le cadre.").max(400_000),
    }).parse(Object.fromEntries(fd));
    await rateLimit("sign", 5, 60 * 60_000);
    const [r] = await adminList<Reimbursement>("reimbursements", [Query.equal("trackingToken", d.token), Query.limit(1)]);
    if (!r) throw new UserError("Demande introuvable.");
    if (!["approved", "paid"].includes(r.status)) throw new UserError("La signature est possible une fois le remboursement validé.");
    if (r.signedAt) throw new UserError("La réception est déjà signée.");
    await patch("reimbursements", r.$id, { signatureData: d.signature, signedAt: new Date().toISOString(), signedName: d.signedName, signedVia: "lien" });
    await recordStatus({ name: d.signedName }, r.churchId, "reimbursement", r.$id, r.status, r.status, "Réception signée par le bénéficiaire");
    await audit(null, r.churchId, "update", "reimbursement", r.$id, `Réception signée par ${d.signedName} depuis son lien (${r.reference})`);
    const treasurers = await usersWithRoles((await churchById(r.churchId)).teamId, ["treasurer", "admin"]);
    await notifyUsers(treasurers, r.churchId, { kind: "reimbursement", title: `Réception signée : ${r.reference}`, body: `${d.signedName} · ${formatEuro(r.amountCents)}`, link: `/app/remboursements/${r.$id}` });
    return { ok: true, message: "Merci : votre signature est enregistrée." };
  });
}
