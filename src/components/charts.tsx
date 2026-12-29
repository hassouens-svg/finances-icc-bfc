"use client";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, AreaChart, Area } from "recharts";
import { formatEuro } from "@/lib/format";

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const mLabel = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] ?? m;
const tip = { contentStyle: { borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg)", fontSize: 13 }, formatter: (v: unknown) => formatEuro(Number(v)) };
const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false };

export function FlowChart({ data }: { data: { month: string; in: number; out: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data} barGap={2} margin={{ left: -8, right: 4, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickFormatter={mLabel} {...axis} />
          <YAxis tickFormatter={(v) => `${Math.round(v / 100000)}k`} {...axis} width={40} />
          <Tooltip {...tip} labelFormatter={(l) => mLabel(String(l))} cursor={{ fill: "var(--surface-2)" }} />
          <Bar dataKey="in" name="Argent entré" fill="#5B3CC4" radius={[2, 2, 0, 0]} maxBarSize={22} />
          <Bar dataKey="out" name="Argent sorti" fill="#CBD5E1" radius={[2, 2, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BalanceChart({ data }: { data: { month: string; total: number }[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ left: -8, right: 4, top: 8 }}>
          <defs><linearGradient id="bal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5B3CC4" stopOpacity={0.25} /><stop offset="1" stopColor="#5B3CC4" stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickFormatter={mLabel} {...axis} />
          <YAxis tickFormatter={(v) => `${Math.round(v / 100000)}k`} {...axis} width={40} />
          <Tooltip {...tip} labelFormatter={(l) => mLabel(String(l))} />
          <Area dataKey="total" name="Trésorerie" stroke="#5B3CC4" strokeWidth={2} fill="url(#bal)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

const PALETTE = ["#5B3CC4", "#334155", "#8B7BDB", "#64748B", "#B9AEEB", "#94A3B8", "#3F2A8C", "#CBD5E1", "#DCD6F5", "#E2E8F0"];

export function Donut({ data, empty = "Aucune donnée" }: { data: { label: string; cents: number }[]; empty?: string }) {
  const total = data.reduce((a, d) => a + d.cents, 0);
  if (!total) return <p className="py-10 text-center text-[13px] text-muted">{empty}</p>;
  const top = data.slice(0, 7);
  const rest = data.slice(7).reduce((a, d) => a + d.cents, 0);
  const rows = rest ? [...top, { label: "Autres", cents: rest }] : top;
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative size-36 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="cents" nameKey="label" innerRadius="64%" outerRadius="100%" paddingAngle={2} stroke="none">
              {rows.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
            </Pie>
            <Tooltip {...tip} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center"><div><p className="text-[11px] text-muted">Total</p><p className="num text-[14px] font-semibold">{formatEuro(total, { short: true })}</p></div></div>
      </div>
      <ul className="w-full divide-y divide-border text-[13px]">
        {rows.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2.5 py-1.5">
            <span className="size-2 shrink-0 rounded-[2px]" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="min-w-0 flex-1 truncate" title={d.label}>{d.label}</span>
            <span className="num w-12 shrink-0 whitespace-nowrap text-right text-muted">{Math.round((d.cents / total) * 100)} %</span>
            <span className="num shrink-0 text-right font-medium">{formatEuro(d.cents, { short: true })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
