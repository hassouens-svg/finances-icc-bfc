"use client";
import * as React from "react";
import { MessageCircle } from "lucide-react";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/copy-button";

/** Message prêt à envoyer au demandeur : à copier, ou à ouvrir directement dans WhatsApp sur son numéro. */
export function RequesterMessage({ message, whatsapp, phone }: { message: string; whatsapp: string | null; phone?: string | null }) {
  const [text, setText] = React.useState(message);
  React.useEffect(() => setText(message), [message]);
  return (
    <Card>
      <CardHeader title="Message au demandeur" action={phone ? <span className="num text-[13px] text-muted">{phone}</span> : undefined} />
      <CardBody className="space-y-3">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label="Message au demandeur"
          className="w-full resize-y rounded-lg border border-border bg-surface p-3 text-[14px] leading-relaxed outline-none focus:border-accent" />
        <div className="flex flex-wrap gap-2">
          <CopyButton value={text} label="Copier le message" variant="primary" done="Message copié : collez-le dans WhatsApp ou un SMS." />
          {whatsapp && (
            <Button asChild size="sm" variant="secondary">
              <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><MessageCircle /> Envoyer sur WhatsApp</a>
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
