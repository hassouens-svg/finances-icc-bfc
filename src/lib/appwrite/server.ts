import "server-only";
// Accès aux données : désormais Supabase, via la couche de compatibilité (mêmes fonctions qu'avant).
import { Client, TablesDB, Users, Teams, Storage, Account, Query, type Models } from "@/lib/sb/compat";
import { DATABASE_ID } from "@/lib/schema";
import type { Row } from "@/lib/types";

export const SESSION_COOKIE = "icc_s";
export const REFRESH_COOKIE = "icc_r";
export const IDENTITY_COOKIE = "icc_u";

/** Client « administrateur » (clé secrète serveur). À n'utiliser qu'après contrôle des droits. */
export function adminClient() {
  const client = new Client();
  return {
    client,
    db: new TablesDB(client),
    users: new Users(client),
    teams: new Teams(client),
    storage: new Storage(client),
    account: new Account(client),
  };
}

/**
 * Client de lecture des données d'église. Les droits sont vérifiés par l'application avant chaque lecture
 * (listScoped / getScoped filtrent par église et par module) ; la base applique aussi ses règles (RLS) côté navigateur.
 */
export async function userClient() {
  const client = new Client();
  return { client, db: new TablesDB(client), storage: new Storage(client) };
}

type AnyRow = Row & Record<string, unknown>;

/** Liste toutes les lignes correspondant aux requêtes (pages de 500). */
export async function listAll<T extends Row = AnyRow>(db: TablesDB, tableId: string, queries: string[] = [], max = 5000): Promise<T[]> {
  const out: T[] = [];
  const hasLimit = queries.some((q) => q.includes('"limit"'));
  for (let offset = 0; out.length < max; offset += 500) {
    const q = [...queries];
    if (!hasLimit) q.push(Query.limit(500), Query.offset(offset));
    const res = await db.listRows({ databaseId: DATABASE_ID, tableId, queries: q, total: false });
    const rows = res.rows as unknown as T[];
    out.push(...rows);
    if (hasLimit || rows.length < 500) break;
  }
  return out;
}

export async function listPage<T extends Row = AnyRow>(db: TablesDB, tableId: string, queries: string[]): Promise<{ rows: T[]; total: number }> {
  const res = await db.listRows({ databaseId: DATABASE_ID, tableId, queries });
  return { rows: res.rows as unknown as T[], total: res.total };
}

export async function getRow<T extends Row = AnyRow>(db: TablesDB, tableId: string, rowId: string): Promise<T | null> {
  try {
    return (await db.getRow({ databaseId: DATABASE_ID, tableId, rowId })) as unknown as T;
  } catch (e) {
    if ((e as { code?: number }).code === 404) return null;
    throw e;
  }
}

export type AppwriteUser = Models.User<Models.Preferences>;
export { Query, DATABASE_ID };
