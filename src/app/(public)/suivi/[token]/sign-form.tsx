"use client";
import { ActionForm, SubmitButton, useFieldError } from "@/components/action-form";
import { Field, Input } from "@/components/ui/input";
import { SignaturePad } from "@/components/signature-pad";
import { publicSignReceiptAction } from "@/server/actions/public";

function Name({ name }: { name: string }) {
  return <Field label="Votre nom" htmlFor="signedName" error={useFieldError("signedName")}><Input id="signedName" name="signedName" defaultValue={name} required /></Field>;
}

/** Le bénéficiaire signe pour attester qu'il a reçu son remboursement. */
export function SignReceiptForm({ token, name }: { token: string; name: string }) {
  return (
    <ActionForm action={publicSignReceiptAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Name name={name} />
      <SignaturePad />
      <SubmitButton size="lg" className="w-full">Je confirme avoir reçu mon remboursement</SubmitButton>
    </ActionForm>
  );
}
