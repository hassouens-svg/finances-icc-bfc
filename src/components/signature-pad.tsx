"use client";
import * as React from "react";
import { Eraser } from "lucide-react";

/** Zone de signature (doigt, stylet ou souris). La signature est transmise en image dans un champ caché. */
export function SignaturePad({ name = "signature", onChange }: { name?: string; onChange?: (dataUrl: string) => void }) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [value, setValue] = React.useState("");
  const drawing = React.useRef(false);
  const last = React.useRef<{ x: number; y: number } | null>(null);

  React.useEffect(() => {
    const c = canvas.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111827";
  }, []);

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = point(e);
    const ctx = canvas.current!.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const url = canvas.current!.toDataURL("image/png");
    setValue(url);
    onChange?.(url);
  };
  const clear = () => {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setValue("");
    onChange?.("");
  };

  return (
    <div>
      <div className="relative">
        <canvas ref={canvas} aria-label="Zone de signature" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="h-40 w-full touch-none rounded-lg border border-border bg-white" />
        {!value && <span className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-[12.5px] text-muted">Signez ici</span>}
        <span className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-border" />
      </div>
      <div className="mt-1.5 flex justify-end">
        <button type="button" onClick={clear} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-muted hover:text-fg"><Eraser className="size-3.5" /> Effacer</button>
      </div>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
