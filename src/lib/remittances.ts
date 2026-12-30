import type { LocalRemittance } from "./types";

export const REMITTANCE_LABELS: Record<LocalRemittance["kind"], string> = {
  remise: "Remise", depense: "Dépense", versement: "Versement au dépôt", rendu: "Rendu à l'église",
};

/** Solde de l'enveloppe : remises moins sorties (dépenses, versements au dépôt, argent rendu). */
export function remittanceBalance(rows: Pick<LocalRemittance, "kind" | "amountCents" | "archived">[]) {
  return rows.filter((r) => !r.archived).reduce((s, r) => s + (r.kind === "remise" ? r.amountCents : -r.amountCents), 0);
}
