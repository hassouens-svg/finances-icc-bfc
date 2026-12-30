"use client";
import * as React from "react";
import { HandCoins, ArrowUpRight } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { AmountInput } from "@/components/ui/amount-input";
import { saveRemittanceAction } from "@/server/actions/remittances";

type Opt = { id: string; name: string };
const today = () => new Date().toISOString().slice(0, 10);

/** Remise du dimanche : l'église annexe apporte son argent à l'église mère. */
export function RemitDialog({ churches, churchId }: { churches: Opt[]; churchId?: string }) {
  return (
    <FormDialog trigger={<><HandCoins /> Nouvelle remise</>} title="Remise d'une église annexe" description="L'argent apporté à l'église mère est ajouté à l'enveloppe de l'église." action={saveRemittanceAction}>
      <input type="hidden" name="kind" value="remise" />
      <Field label="Église"><Select name="churchId" defaultValue={churchId ?? ""} required><option value="" disabled>Choisir…</option>{churches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date"><Input name="date" type="date" defaultValue={today()} required /></Field>
        <Field label="Montant"><AmountInput name="amount" required /></Field>
      </div>
      <Field label="Remis par" optional><Input name="broughtBy" placeholder="Nom de la personne qui apporte l'argent" /></Field>
      <Field label="Note" optional><Input name="label" placeholder="Ex. offrandes du culte" /></Field>
    </FormDialog>
  );
}

/** Sortie de l'enveloppe : dépense, ajout au dépôt bancaire de l'église mère, ou argent rendu. */
export function OutflowDialog({ churches, churchId }: { churches: Opt[]; churchId?: string }) {
  const [kind, setKind] = React.useState("depense");
  return (
    <FormDialog trigger={<><ArrowUpRight /> Sortie</>} triggerProps={{ variant: "secondary" }} title="Sortie de l'enveloppe" description="Le solde de l'enveloppe est mis à jour aussitôt." action={saveRemittanceAction}>
      <Field label="Église"><Select name="churchId" defaultValue={churchId ?? ""} required><option value="" disabled>Choisir…</option>{churches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <Field label="Type de sortie">
        <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="depense">Dépense payée avec cet argent</option>
          <option value="versement">Ajouté au dépôt bancaire de l&apos;église mère</option>
          <option value="rendu">Rendu à l&apos;église</option>
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date"><Input name="date" type="date" defaultValue={today()} required /></Field>
        <Field label="Montant"><AmountInput name="amount" required /></Field>
      </div>
      <Field label={kind === "depense" ? "Motif" : "Note"} optional={kind !== "depense"}><Input name="label" placeholder={kind === "depense" ? "Ex. sono du département louange" : ""} required={kind === "depense"} /></Field>
      {kind !== "versement" && <Field label={kind === "depense" ? "Remis à" : "Rendu à"} optional><Input name="broughtBy" placeholder="Nom de la personne" /></Field>}
      <Field label="Commentaire" optional><Textarea name="note" rows={2} /></Field>
    </FormDialog>
  );
}
