import "server-only";
import { ID, Permission, Role, AppwriteException } from "@/lib/sb/compat";
import { revalidatePath, revalidateTag } from "next/cache";
import { REF_TAG } from "./ref-cache";
import { adminClient, userClient, listAll, getRow, Query, DATABASE_ID } from "@/lib/appwrite/server";
import { REGION } from "@/lib/schema";
import { TABLE_MODULE, ENTITY_MODULE, type ModuleKey } from "@/lib/access";
import { getAllChurches, canRead, type AppContext, ForbiddenError } from "./context";
import { monthKey } from "@/lib/period";
import type { Church, Row } from "@/lib/types";

// ---------------- Permissions de ligne ----------------
import { churchPermissions, regionPermissions, auditPermissions } from "@/lib/perms";
export { churchPermissions, regionPermissions };
export function userOnlyPermissions(userId: string) {
  return [Permission.read(Role.user(userId)), Permission.update(Role.user(userId))];
}

export async function churchById(id: string) {
  const { churches } = await getAllChurches();
  const c = churches.find((x) => x.$id === id);
  if (!c) throw new ForbiddenError("Église introuvable.");
  return c;
}

export async function permsFor(churchId: string, module: ModuleKey | "base" | "audit" = "base") {
  if (module === "audit") return auditPermissions();
  if (churchId === REGION) return regionPermissions();
  return churchPermissions(await churchById(churchId), module);
}

/** Module d'une ligne : selon la table, ou selon l'élément auquel elle se rattache (pièces jointes, historique…). */
export function moduleOf(table: string, data: Record<string, unknown>): ModuleKey | "base" | "audit" {
  if (["attachments", "status_history", "comments"].includes(table)) return ENTITY_MODULE[String(data.entityType)] ?? "base";
  return TABLE_MODULE[table] ?? "base";
}

// ---------------- Lectures (permissions Appwrite appliquées) ----------------
export async function readDb() {
  return (await userClient()).db;
}

/** Liste les lignes des églises de la vue courante (ou d'églises précises), limitées aux modules autorisés. */
export async function listScoped<T extends Row>(ctx: AppContext, table: string, queries: string[] = [], churchIds?: string[]): Promise<T[]> {
  const mod = TABLE_MODULE[table];
  const ids = (churchIds ?? ctx.scopeIds).filter((id) => (mod && mod !== "base" && mod !== "audit" ? canRead(ctx, id, mod) : mod === "audit" ? canAudit(ctx, id) : canRead(ctx, id)));
  if (!ids.length) return [];
  const db = await readDb();
  return listAll<T>(db, table, [Query.equal("churchId", ids), ...queries]);
}

export async function getScoped<T extends Row & { churchId: string }>(ctx: AppContext, table: string, id: string): Promise<T | null> {
  const db = await readDb();
  const row = await getRow<T>(db, table, id);
  if (!row) return null;
  const mod = TABLE_MODULE[table];
  if (!canRead(ctx, row.churchId, mod && mod !== "base" && mod !== "audit" ? mod : undefined)) return null;
  return row;
}

/** Le journal d'audit n'est visible que du super administrateur (pas même de l'église mère). */
function canAudit(ctx: AppContext, _churchId: string) {
  return ctx.isSuperAdmin;
}

// ---------------- Écritures (après contrôle des droits) ----------------
type Data = Record<string, unknown>;

export async function insert<T extends Row>(table: string, churchId: string, data: Data, opts?: { id?: string; permissions?: string[]; transactionId?: string }) {
  const { db } = adminClient();
  const permissions = opts?.permissions ?? (await permsFor(churchId, moduleOf(table, data)));
  return (await db.createRow({
    databaseId: DATABASE_ID, tableId: table, rowId: opts?.id ?? ID.unique(), data: { churchId, ...data }, permissions,
    transactionId: opts?.transactionId,
  })) as unknown as T;
}

export async function patch<T extends Row>(table: string, id: string, data: Data, transactionId?: string) {
  const { db } = adminClient();
  return (await db.updateRow({ databaseId: DATABASE_ID, tableId: table, rowId: id, data, transactionId })) as unknown as T;
}

export async function remove(table: string, id: string) {
  const { db } = adminClient();
  await db.deleteRow({ databaseId: DATABASE_ID, tableId: table, rowId: id });
}

export async function adminGet<T extends Row>(table: string, id: string) {
  return getRow<T>(adminClient().db, table, id);
}
export async function adminList<T extends Row>(table: string, queries: string[] = []) {
  return listAll<T>(adminClient().db, table, queries);
}

// ---------------- Numéros de référence ----------------
/** Ex. nextReference("DIJ", "DEP") → "DIJ-DEP-2026-0012" (compteur atomique Appwrite). */
export async function nextReference(prefix: string, kind: string, date = new Date()) {
  const { db } = adminClient();
  const year = date.getUTCFullYear();
  const key = `${prefix}-${kind}-${year}`.toUpperCase();
  const rowId = key.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 36);
  try {
    await db.createRow({ databaseId: DATABASE_ID, tableId: "counters", rowId, data: { key, value: 0 }, permissions: [] });
  } catch (e) {
    if (!(e instanceof AppwriteException) || e.code !== 409) throw e;
  }
  const row = (await db.incrementRowColumn({ databaseId: DATABASE_ID, tableId: "counters", rowId, column: "value", value: 1 })) as unknown as { value: number };
  return `${kind}-${prefix}-${year}-${String(row.value).padStart(4, "0")}`.toUpperCase();
}

/** Réserve d'un coup n numéros de référence (imports en masse) et renvoie un générateur. */
export async function reserveReferences(churchId: string, kind: string, year: number, n: number) {
  const church = await churchById(churchId);
  const { db } = adminClient();
  const key = `${church.refPrefix}-${kind}-${year}`.toUpperCase();
  const rowId = key.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 36);
  try {
    await db.createRow({ databaseId: DATABASE_ID, tableId: "counters", rowId, data: { key, value: 0 }, permissions: [] });
  } catch (e) {
    if (!(e instanceof AppwriteException) || e.code !== 409) throw e;
  }
  const row = (await db.incrementRowColumn({ databaseId: DATABASE_ID, tableId: "counters", rowId, column: "value", value: n })) as unknown as { value: number };
  let next = row.value - n + 1;
  return () => `${kind}-${church.refPrefix}-${year}-${String(next++).padStart(4, "0")}`.toUpperCase();
}

export async function churchReference(churchId: string, kind: string, date?: Date) {
  const church = await churchById(churchId);
  return nextReference(church.refPrefix, kind, date);
}

// ---------------- Audit & historique ----------------
export async function audit(
  ctx: Pick<AppContext, "user"> | null,
  churchId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string,
  before?: unknown,
  after?: unknown,
) {
  const strip = (v: unknown) => (v == null ? null : JSON.stringify(v, (k, x) => (k.startsWith("$") && k !== "$id" ? undefined : x)).slice(0, 60000));
  try {
    await insert("audit_logs", churchId, {
      actorId: ctx?.user.id ?? null, actorName: ctx?.user.name ?? "Public", action, entityType, entityId, summary: summary.slice(0, 300),
      beforeJson: strip(before), afterJson: strip(after),
    });
  } catch (e) {
    console.error("audit failed", e);
  }
}

export async function recordStatus(
  actor: { id?: string | null; name: string },
  churchId: string,
  entityType: string,
  entityId: string,
  fromStatus: string | null,
  toStatus: string,
  comment?: string | null,
) {
  await insert("status_history", churchId, {
    entityType, entityId, fromStatus, toStatus, actorId: actor.id ?? null, actorName: actor.name, comment: comment ?? null,
  });
}

// ---------------- Clôtures ----------------
export async function isMonthLocked(churchId: string, date: string | Date) {
  const rows = await adminList("period_locks", [Query.equal("churchId", churchId), Query.equal("month", monthKey(date)), Query.limit(1)]);
  return rows.length > 0;
}
export async function assertNotLocked(ctx: AppContext, churchId: string, date: string | Date) {
  if (ctx.isRegional) return; // admin : autorisé, mais tracé par l'audit
  if (await isMonthLocked(churchId, date)) throw new ForbiddenError(`Le mois ${monthKey(date)} est clôturé. Seul un administrateur peut le modifier.`);
}

// ---------------- Ledger ----------------
export const CASH = "cash";
export const bankAccountKey = (id: string) => `bank:${id}`;

export async function addMovement(
  churchId: string,
  m: { date: string; account: string; direction: "in" | "out"; amountCents: number; sourceType: string; sourceId?: string | null; label?: string; category?: string | null },
  createdBy?: string,
) {
  if (!m.amountCents) return null;
  return insert("cash_movements", churchId, { ...m, createdBy: createdBy ?? null });
}

export async function removeMovementsFor(sourceType: string, sourceId: string) {
  const rows = await adminList("cash_movements", [Query.equal("sourceType", sourceType), Query.equal("sourceId", sourceId)]);
  for (const r of rows) await remove("cash_movements", r.$id);
}

export function revalidateApp(opts?: { ref?: boolean }) {
  if (opts?.ref) revalidateTag(REF_TAG);
  revalidatePath("/app", "layout");
}
