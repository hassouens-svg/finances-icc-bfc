import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { REF_CACHE } from "./ref-cache";
import { Query } from "@/lib/appwrite/server";
import { adminList } from "./data";
import { REGION } from "@/lib/schema";
import type { AppContext } from "./context";
import type { BankAccount, Department, ListItem, ListKind, ApprovalWorkflow } from "@/lib/types";

/** Listes de référence (régionales + locales) pour un ensemble d'églises. */
export const getLookups = cache((churchIdsKey: string) => lookupsCached(churchIdsKey));
const lookupsCached = unstable_cache(async (churchIdsKey: string) => {
  const churchIds = churchIdsKey ? churchIdsKey.split(",") : [];
  const [items, departments, bankAccounts] = await Promise.all([
    adminList<ListItem>("list_items", [Query.equal("churchId", [REGION, ...churchIds]), Query.equal("archived", false), Query.orderAsc("sortOrder")]),
    churchIds.length ? adminList<Department>("departments", [Query.equal("churchId", churchIds), Query.equal("archived", false), Query.orderAsc("name")]) : [],
    churchIds.length ? adminList<BankAccount>("bank_accounts", [Query.equal("churchId", churchIds), Query.equal("archived", false), Query.orderAsc("label")]) : [],
  ]);
  const byKind = (k: ListKind) => items.filter((i) => i.kind === k);
  return {
    items,
    categories: byKind("expense_category"),
    donationTypes: byKind("donation_type"),
    crTypes: byKind("cr_request_type"),
    services: byKind("service"),
    departments,
    bankAccounts,
  };
}, ["lookups"], REF_CACHE);

export type Lookups = Awaited<ReturnType<typeof getLookups>>;

export function lookupsFor(ctx: AppContext, churchIds?: string[]) {
  return getLookups((churchIds ?? ctx.scopeIds).join(","));
}

/** Filtre les listes pour une église donnée (régionales + propres à l'église). */
export function forChurch<T extends { churchId: string }>(rows: T[], churchId: string) {
  return rows.filter((r) => r.churchId === REGION || r.churchId === churchId);
}

export const getWorkflows = cache(unstable_cache(async () => adminList<ApprovalWorkflow>("approval_workflows", [Query.equal("archived", false)]), ["workflows"], REF_CACHE));

export type Settings = {
  crPendingDays: number;
  cashMaxCents: number;
  cashMaxDays: number;
  noOfferingDays: number;
  fiscalReceipts: boolean;
  donorRetentionYears: number;
  /** Jour du mois avant lequel le dépôt bancaire du mois précédent doit être fait. */
  depositDueDay: number;
  /** Justificatif obligatoire sur les demandes de remboursement. */
  reimbReceiptRequired: boolean;
  /** Rappel par mail aux responsables de département, en fin de mois. */
  needsReminder: boolean;
};
export const DEFAULT_SETTINGS: Settings = { crPendingDays: 14, cashMaxCents: 150000, cashMaxDays: 10, noOfferingDays: 14, fiscalReceipts: false, donorRetentionYears: 6, depositDueDay: 10, reimbReceiptRequired: true, needsReminder: true };

export const getSettings = cache(unstable_cache(async (): Promise<Settings> => {
  const rows = await adminList<{ $id: string; $createdAt: string; $updatedAt: string; scope: string; key: string; valueJson: string }>("settings", [Query.equal("scope", "global")]);
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try {
      (s as Record<string, unknown>)[r.key] = JSON.parse(r.valueJson);
    } catch {}
  }
  return s;
}, ["settings"], REF_CACHE));
