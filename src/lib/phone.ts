/** Numéro au format WhatsApp (chiffres, indicatif pays) : 06 12 34 56 78 → 33612345678. */
export function toWhatsApp(phone?: string | null): string | null {
  if (!phone) return null;
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.length === 10 && d.startsWith("0")) d = `33${d.slice(1)}`;
  d = d.replace(/\D/g, "");
  return d.length >= 8 ? d : null;
}
