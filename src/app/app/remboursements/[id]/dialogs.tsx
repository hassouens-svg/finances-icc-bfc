"use client";
import { Check, Banknote } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { FileCapture } from "@/components/detail/client";
import { approveReimbursementAction, payReimbursementAction, schedulePayoutAction, signReimbursementAction } from "@/server/actions/expenses";
import { SignaturePad } from "@/components/signature-pad";
import { CalendarClock, PenLine } from "lucide-react";

export function ApproveReimbursementDialog({ id, categories }: { id: string; categories: { id: string; name: string }[] }) {
  return (
    <FormDialog trigger={<><Check /> Valider</>} triggerProps={{ variant: "success" }} title="Valider le remboursement" description="Une dépense liée est créée avec le justificatif et passe par le circuit de validation." action={approveReimbursementAction} submitLabel="Valider">
      <input type="hidden" name="id" value={id} />
      <Field label="Catégorie de la dépense"><Select name="categoryId" required defaultValue={categories.find((c) => c.name === "Achats")?.id ?? ""}><option value="" disabled>Choisir…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <PayoutFields />
      <Field label="Commentaire" optional><Textarea name="comment" /></Field>
    </FormDialog>
  );
}

export function PayReimbursementDialog({ id, wished, requester }: { id: string; wished: string; requester: string }) {
  return (
    <FormDialog trigger={<><Banknote /> Rembourser</>} triggerProps={{ variant: "success" }} title="Effectuer le remboursement" description="La dépense liée est marquée payée et le demandeur est prévenu." action={payReimbursementAction} submitLabel="Confirmer">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date"><Input name="paidAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></Field>
        <Field label="Mode"><Select name="paidMethod" defaultValue={wished === "transfer" ? "transfer" : "cash"}><option value="cash">Espèces</option><option value="transfer">Virement</option><option value="cheque">Chèque</option></Select></Field>
      </div>
      <Field label="Coordonnées bancaires du bénéficiaire" optional hint="Champ protégé : chiffré, jamais affiché en clair."><Input name="payeeBankInfo" autoComplete="off" /></Field>
      <FileCapture label="Preuve du paiement (facultatif)" />
      <div className="space-y-2 rounded-xl border border-border p-3.5">
        <p className="text-[14px] font-medium">Signature du bénéficiaire <span className="font-normal text-muted">(à la remise en espèces)</span></p>
        <Field label="Nom de la personne qui signe" optional><Input name="signedName" defaultValue={requester} /></Field>
        <SignaturePad />
      </div>
    </FormDialog>
  );
}

/** Date, heure et lieu de la remise (repris dans le mail au demandeur). */
function PayoutFields({ at, place }: { at?: string | null; place?: string | null }) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_1.2fr]">
      <Field label="Remise prévue le" optional><Input name="payoutAt" type="datetime-local" defaultValue={at ?? ""} /></Field>
      <Field label="Lieu" optional><Input name="payoutPlace" defaultValue={place ?? "à la comptabilité, après le culte"} /></Field>
    </div>
  );
}

export function SchedulePayoutDialog({ id, at, place }: { id: string; at?: string | null; place?: string | null }) {
  return (
    <FormDialog trigger={<><CalendarClock /> {at ? "Modifier la remise" : "Planifier la remise"}</>} triggerProps={{ variant: "secondary" }} title="Remise du remboursement" description="Le demandeur reçoit la date, l'heure et le lieu par mail." action={schedulePayoutAction} submitLabel="Enregistrer">
      <input type="hidden" name="id" value={id} />
      <PayoutFields at={at} place={place} />
    </FormDialog>
  );
}

export function SignReceiptDialog({ id, requester }: { id: string; requester: string }) {
  return (
    <FormDialog trigger={<><PenLine /> Faire signer</>} triggerProps={{ variant: "secondary" }} title="Signature de réception" description="Le bénéficiaire signe pour attester qu'il a reçu son remboursement." action={signReimbursementAction} submitLabel="Enregistrer la signature">
      <input type="hidden" name="id" value={id} />
      <Field label="Nom de la personne qui signe"><Input name="signedName" defaultValue={requester} required /></Field>
      <SignaturePad />
    </FormDialog>
  );
}
