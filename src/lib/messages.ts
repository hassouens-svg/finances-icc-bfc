import { formatEuro, formatPayout } from "./format";

type R = { reference: string; requesterName: string; amountCents: number; status: string; rejectReason?: string | null; payoutAt?: string | null; payoutPlace?: string | null };
type F = { reference: string; requesterName: string; title: string; status: string; approvedCents?: number | null; decisionComment?: string | null; plannedAt?: string | null };

const hello = (name: string) => `Bonjour ${name.split(" ")[0]},`;

/** Message prêt à envoyer (WhatsApp, SMS) au demandeur d'un remboursement, selon l'étape. */
export function reimbursementMessage(r: R, church: string, trackingUrl: string) {
  const end = `\n\nSuivi de votre demande : ${trackingUrl}\n— Trésorerie ${church}`;
  const when = r.payoutAt ? `${formatPayout(r.payoutAt)}${r.payoutPlace ? `, ${r.payoutPlace}` : ""}` : "";
  switch (r.status) {
    case "approved":
      return `${hello(r.requesterName)}\nVotre demande de remboursement ${r.reference} (${formatEuro(r.amountCents)}) est acceptée.${when ? `\nRemise en espèces : ${when}.` : ""}\nLe jour de la remise, vous signerez pour confirmer la réception.${end}`;
    case "paid":
      return `${hello(r.requesterName)}\nVotre remboursement ${r.reference} de ${formatEuro(r.amountCents)} a été effectué. Merci pour votre service.${end}`;
    case "rejected":
      return `${hello(r.requesterName)}\nVotre demande de remboursement ${r.reference} n'a pas pu être acceptée${r.rejectReason ? ` : ${r.rejectReason}` : "."}${end}`;
    default:
      return `${hello(r.requesterName)}\nNous avons bien reçu votre demande de remboursement ${r.reference} (${formatEuro(r.amountCents)}). Elle est en cours d'examen.${end}`;
  }
}

/** Message prêt à envoyer au responsable d'un besoin de département. */
export function fundingMessage(f: F, church: string, trackingUrl: string) {
  const end = `\n\nSuivi : ${trackingUrl}\n— Trésorerie ${church}`;
  switch (f.status) {
    case "approved":
    case "partially_approved":
    case "funded":
      return `${hello(f.requesterName)}\nVotre besoin « ${f.title} » (${f.reference}) est approuvé${f.approvedCents != null ? ` pour ${formatEuro(f.approvedCents)}` : ""}.${f.decisionComment ? `\n${f.decisionComment}` : ""}${end}`;
    case "rejected":
      return `${hello(f.requesterName)}\nVotre besoin « ${f.title} » (${f.reference}) n'a pas pu être retenu ce mois-ci${f.decisionComment ? ` : ${f.decisionComment}` : "."}${end}`;
    default:
      return `${hello(f.requesterName)}\nNous avons bien reçu votre besoin « ${f.title} » (${f.reference}). Il est à l'étude.${end}`;
  }
}
