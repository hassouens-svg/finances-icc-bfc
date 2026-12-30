type Mov = { account: string; direction: "in" | "out"; amountCents: number; date: string; sourceType: string };

/**
 * Dépôt bancaire du mois écoulé : l'argent en caisse à la fin du mois précédent doit être déposé
 * avant le jour `dueDay` du mois en cours. Renvoie le montant restant à déposer et s'il est en retard.
 */
export function depositDue(movs: Mov[], dueDay: number, now = new Date()) {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const cash = movs.filter((m) => m.account === "cash");
  const atMonthStart = cash.filter((m) => m.date < monthStart).reduce((s, m) => s + (m.direction === "in" ? m.amountCents : -m.amountCents), 0);
  const depositedSince = cash.filter((m) => m.date >= monthStart && (m.sourceType === "deposit" || m.sourceType === "remittance") && m.direction === "out").reduce((s, m) => s + m.amountCents, 0);
  const remaining = Math.max(0, atMonthStart - depositedSince);
  const late = remaining > 0 && now.getUTCDate() >= dueDay;
  const monthLabel = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  return { remaining, late, monthLabel };
}
