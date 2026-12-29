/**
 * Couche de compatibilité : mêmes fonctions que le SDK Appwrite (node-appwrite) utilisées par l'application,
 * implémentées sur Supabase (PostgREST, Auth, Storage). Côté serveur uniquement, avec la clé secrète du projet :
 * l'application contrôle les droits avant chaque lecture/écriture (comme avant).
 *
 * Correspondances : ligne → table Postgres (id, created_at, updated_at ↔ $id, $createdAt, $updatedAt) ;
 * utilisateur → Supabase Auth (nom et préférences dans user_metadata, étiquettes dans app_metadata.labels) ;
 * équipe / appartenance → tables teams / memberships ; fichier → Storage + table files.
 */

// ---------------- Configuration ----------------
const base = () => (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const key = () => process.env.SUPABASE_SECRET_KEY || "";

export class AppwriteException extends Error {
  code: number;
  type: string;
  response: string;
  constructor(message: string, code = 500, type = "", response = "") {
    super(message);
    this.name = "AppwriteException";
    this.code = code;
    this.type = type;
    this.response = response;
  }
}

async function call(path: string, init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> } = {}, bearer?: string) {
  const headers: Record<string, string> = { apikey: key(), ...(init.headers ?? {}) };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (init.body && typeof init.body === "string" && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  let res: Response | undefined;
  const method = (init.method ?? "GET").toUpperCase();
  const idempotent = method === "GET" || method === "HEAD";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // Jamais d'attente sans fin : 20 s par requête
      res = await fetch(`${base()}${path}`, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      const timeout = (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError";
      if (idempotent && attempt < 2) { await new Promise((r) => setTimeout(r, 300 * (attempt + 1))); continue; }
      throw new AppwriteException(timeout ? "Le serveur de données ne répond pas. Réessayez." : `Connexion impossible : ${(e as Error)?.message ?? e}`, 503, timeout ? "timeout" : "network");
    }
    if (res.status !== 502 && res.status !== 503 && res.status !== 504) break;
    if (!idempotent && attempt >= 1) break;
    await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
  }
  if (!res!.ok) {
    const text = await res!.text();
    let msg = text;
    let type = "";
    try {
      const j = JSON.parse(text);
      msg = j.message || j.msg || j.error_description || j.error || text;
      type = j.code || j.error_code || "";
    } catch {}
    let code = res!.status;
    if (code === 406) code = 404; // PostgREST : aucune ligne pour un objet unique
    if (type === "23505") code = 409; // violation d'unicité
    if (type === "email_exists" || type === "user_already_exists") code = 409;
    throw new AppwriteException(String(msg), code, String(type), text);
  }
  return res!;
}
const json = async (r: Response) => {
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

// ---------------- Identifiants, permissions, requêtes ----------------
export const ID = {
  unique(): string {
    const t = Date.now().toString(16);
    let r = "";
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    for (const b of bytes) r += b.toString(16).padStart(2, "0");
    return (t + r).slice(0, 20);
  },
  custom: (id: string) => id,
};
export const Role = {
  any: () => "any", users: () => "users", guests: () => "guests",
  user: (id: string) => `user:${id}`, team: (id: string, role?: string) => (role ? `team:${id}/${role}` : `team:${id}`),
  label: (l: string) => `label:${l}`, member: (id: string) => `member:${id}`,
};
export const Permission = {
  read: (r: string) => `read("${r}")`, update: (r: string) => `update("${r}")`, delete: (r: string) => `delete("${r}")`,
  create: (r: string) => `create("${r}")`, write: (r: string) => `write("${r}")`,
};

type Q = { method: string; attribute?: string; values?: unknown[] };
const qs = (o: Q) => JSON.stringify(o);
const arr = (v: unknown) => (Array.isArray(v) ? v : [v]);
export const Query = {
  equal: (attribute: string, value: unknown) => qs({ method: "equal", attribute, values: arr(value) }),
  notEqual: (attribute: string, value: unknown) => qs({ method: "notEqual", attribute, values: arr(value) }),
  lessThan: (attribute: string, value: unknown) => qs({ method: "lessThan", attribute, values: [value] }),
  lessThanEqual: (attribute: string, value: unknown) => qs({ method: "lessThanEqual", attribute, values: [value] }),
  greaterThan: (attribute: string, value: unknown) => qs({ method: "greaterThan", attribute, values: [value] }),
  greaterThanEqual: (attribute: string, value: unknown) => qs({ method: "greaterThanEqual", attribute, values: [value] }),
  isNull: (attribute: string) => qs({ method: "isNull", attribute }),
  isNotNull: (attribute: string) => qs({ method: "isNotNull", attribute }),
  startsWith: (attribute: string, value: string) => qs({ method: "startsWith", attribute, values: [value] }),
  endsWith: (attribute: string, value: string) => qs({ method: "endsWith", attribute, values: [value] }),
  contains: (attribute: string, value: unknown) => qs({ method: "contains", attribute, values: arr(value) }),
  select: (attributes: string[]) => qs({ method: "select", values: attributes }),
  orderAsc: (attribute: string) => qs({ method: "orderAsc", attribute }),
  orderDesc: (attribute: string) => qs({ method: "orderDesc", attribute }),
  limit: (n: number) => qs({ method: "limit", values: [n] }),
  offset: (n: number) => qs({ method: "offset", values: [n] }),
  cursorAfter: (id: string) => qs({ method: "cursorAfter", values: [id] }),
};

const SYS: Record<string, string> = { $id: "id", $createdAt: "created_at", $updatedAt: "updated_at" };
const col = (a: string) => SYS[a] ?? a;
/** Valeur simple PostgREST (eq, lt, like…) : telle quelle, sans guillemets. */
function pv(v: unknown) {
  if (v === null || v === undefined) return "null";
  return String(v);
}
/** Valeur dans une liste in.(…) : entre guillemets si besoin. */
function lv(v: unknown) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  const s = String(v);
  return /[,()":\s]/.test(s) ? `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : s;
}
const like = (s: string) => s.replace(/[%_*]/g, (c) => `\\${c}`);

/** Traduit les requêtes Appwrite en paramètres PostgREST. */
function toParams(queries: string[] = [], defaults: { limit?: number } = {}) {
  const p = new URLSearchParams();
  const order: string[] = [];
  let select = "*";
  let limit = defaults.limit;
  let offset: number | undefined;
  let cursor: string | undefined;
  for (const raw of queries) {
    const q = JSON.parse(raw) as Q;
    const a = q.attribute ? col(q.attribute) : "";
    const v = q.values ?? [];
    switch (q.method) {
      case "equal":
        if (v.length === 1) p.append(a, v[0] === null ? "is.null" : `eq.${pv(v[0])}`);
        else if (v.length === 0) p.append(a, "in.()");
        else p.append(a, `in.(${v.map(lv).join(",")})`);
        break;
      case "notEqual": p.append(a, v.length === 1 ? `neq.${pv(v[0])}` : `not.in.(${v.map(lv).join(",")})`); break;
      case "lessThan": p.append(a, `lt.${pv(v[0])}`); break;
      case "lessThanEqual": p.append(a, `lte.${pv(v[0])}`); break;
      case "greaterThan": p.append(a, `gt.${pv(v[0])}`); break;
      case "greaterThanEqual": p.append(a, `gte.${pv(v[0])}`); break;
      case "isNull": p.append(a, "is.null"); break;
      case "isNotNull": p.append(a, "not.is.null"); break;
      case "startsWith": p.append(a, `like.${like(String(v[0]))}*`); break;
      case "endsWith": p.append(a, `like.*${like(String(v[0]))}`); break;
      case "contains": p.append(a, `cs.{${v.map((x) => lv(x)).join(",")}}`); break;
      case "select": select = (v as string[]).map((x) => (SYS[x] ? `${x}:${SYS[x]}` : x)).join(","); break;
      case "orderAsc": order.push(`${a}.asc`); break;
      case "orderDesc": order.push(`${a}.desc`); break;
      case "limit": limit = Number(v[0]); break;
      case "offset": offset = Number(v[0]); break;
      case "cursorAfter": cursor = String(v[0]); break;
    }
  }
  if (cursor) {
    // Pagination par curseur : par identifiant croissant (seul usage de l'application)
    p.append("id", `gt.${pv(cursor)}`);
    if (!order.length) order.push("id.asc");
  }
  if (!order.length) order.push("created_at.asc", "id.asc");
  else order.push(order[order.length - 1]!.endsWith(".desc") ? "id.desc" : "id.asc"); // départage dans le même sens
  p.set("select", select === "*" ? "*" : select);
  p.set("order", order.join(","));
  if (limit !== undefined) p.set("limit", String(limit));
  if (offset !== undefined) p.set("offset", String(offset));
  return p;
}

type Rec = Record<string, unknown>;
export type CompatRow = Rec & { $id: string; $createdAt: string; $updatedAt: string; $permissions: string[] };
/** Ligne Postgres → forme Appwrite ($id, $createdAt…). */
function out(r: Rec | null, tableId?: string): CompatRow {
  if (!r) return r as unknown as CompatRow;
  const o: Rec = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === "id") o.$id = v;
    else if (k === "created_at") o.$createdAt = v;
    else if (k === "updated_at") o.$updatedAt = v;
    else o[k] = v;
  }
  if (!("$permissions" in o)) o.$permissions = [];
  if (tableId) o.$tableId = tableId;
  return o as CompatRow;
}
/** Données Appwrite → colonnes Postgres (on retire les champs système). */
function inp(d: Rec = {}): Rec {
  const o: Rec = {};
  for (const [k, v] of Object.entries(d)) {
    if (k === "$id") o.id = v;
    else if (k.startsWith("$")) continue;
    else o[k] = v;
  }
  return o;
}

// ---------------- Client (gardé pour la compatibilité des appels) ----------------
export class Client {
  setEndpoint(_e: string) { return this; }
  setProject(_p: string) { return this; }
  setKey(_k: string) { return this; }
  setSession(_s: string) { return this; }
  setJWT(_j: string) { return this; }
  setSelfSigned(_b?: boolean) { return this; }
}

// ---------------- Lignes (TablesDB) ----------------
type TArgs = { databaseId?: string; tableId: string };
export class TablesDB {
  constructor(_c?: Client) {}
  async listRows({ tableId, queries = [], total = true }: TArgs & { queries?: string[]; total?: boolean }) {
    const p = toParams(queries, { limit: 25 });
    const headers: Record<string, string> = total ? { Prefer: "count=exact" } : {};
    const r = await call(`/rest/v1/${encodeURIComponent(tableId)}?${p}`, { headers });
    const rows = ((await json(r)) as Rec[]).map((x) => out(x, tableId));
    const range = r.headers.get("content-range");
    const t = range && range.includes("/") ? Number(range.split("/")[1]) : rows.length;
    return { total: Number.isFinite(t) ? t : rows.length, rows };
  }
  async getRow({ tableId, rowId, queries = [] }: TArgs & { rowId: string; queries?: string[] }) {
    const p = toParams(queries);
    p.delete("order");
    p.append("id", `eq.${pv(rowId)}`);
    const r = await call(`/rest/v1/${encodeURIComponent(tableId)}?${p}`, { headers: { Accept: "application/vnd.pgrst.object+json" } });
    return out(await json(r), tableId);
  }
  async createRow({ tableId, rowId, data }: TArgs & { rowId: string; data: Rec; permissions?: string[]; transactionId?: string }) {
    const r = await call(`/rest/v1/${encodeURIComponent(tableId)}`, { method: "POST", headers: { Prefer: "return=representation,missing=default" }, body: JSON.stringify({ ...inp(data), id: rowId }) });
    return out(((await json(r)) as Rec[])[0]!, tableId);
  }
  async createRows({ tableId, rows }: TArgs & { rows: Rec[]; transactionId?: string }) {
    if (!rows.length) return { total: 0, rows: [] };
    // Comme avant : chaque ligne d'un lot a sa propre date de création (ordre de saisie conservé)
    const t0 = Date.now();
    const body = rows.map((x, i) => ({ created_at: new Date(t0 + i).toISOString(), ...inp(x), id: (x.$id as string) ?? ID.unique() }));
    // Lignes aux colonnes différentes : on annonce toutes les colonnes, les absentes prennent leur valeur par défaut
    const cols = [...new Set(body.flatMap((b) => Object.keys(b)))].map((c) => `"${c}"`).join(",");
    const r = await call(`/rest/v1/${encodeURIComponent(tableId)}?columns=${encodeURIComponent(cols)}`, { method: "POST", headers: { Prefer: "return=representation,missing=default" }, body: JSON.stringify(body) });
    const res = ((await json(r)) as Rec[]).map((x) => out(x, tableId));
    return { total: res.length, rows: res };
  }
  async updateRow({ tableId, rowId, data = {} }: TArgs & { rowId: string; data?: Rec; permissions?: string[]; transactionId?: string }) {
    const body = inp(data);
    delete body.id;
    if (!Object.keys(body).length) return this.getRow({ tableId, rowId });
    const r = await call(`/rest/v1/${encodeURIComponent(tableId)}?id=eq.${encodeURIComponent(pv(rowId))}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(body) });
    const rows = (await json(r)) as Rec[];
    if (!rows.length) throw new AppwriteException("Row with the requested ID could not be found.", 404, "row_not_found");
    return out(rows[0]!, tableId);
  }
  async upsertRow({ tableId, rowId, data = {} }: TArgs & { rowId: string; data?: Rec; permissions?: string[]; transactionId?: string }) {
    const r = await call(`/rest/v1/${encodeURIComponent(tableId)}?on_conflict=id`, { method: "POST", headers: { Prefer: "return=representation,resolution=merge-duplicates,missing=default" }, body: JSON.stringify({ ...inp(data), id: rowId }) });
    return out(((await json(r)) as Rec[])[0]!, tableId);
  }
  async deleteRow({ tableId, rowId }: TArgs & { rowId: string; transactionId?: string }) {
    const r = await call(`/rest/v1/${encodeURIComponent(tableId)}?id=eq.${encodeURIComponent(pv(rowId))}`, { method: "DELETE", headers: { Prefer: "return=representation" } });
    const rows = (await json(r)) as Rec[];
    if (!rows.length) throw new AppwriteException("Row with the requested ID could not be found.", 404, "row_not_found");
    return {};
  }
  async incrementRowColumn({ tableId, rowId, column, value = 1 }: TArgs & { rowId: string; column: string; value?: number; max?: number; transactionId?: string }) {
    const r = await call(`/rest/v1/rpc/app_increment`, { method: "POST", body: JSON.stringify({ p_table: tableId, p_id: rowId, p_column: column, p_value: value }) });
    const row = (await json(r)) as Rec | null;
    if (!row) throw new AppwriteException("Row with the requested ID could not be found.", 404, "row_not_found");
    return out(row, tableId);
  }
  async decrementRowColumn(a: TArgs & { rowId: string; column: string; value?: number; min?: number; transactionId?: string }) {
    return this.incrementRowColumn({ ...a, value: -(a.value ?? 1) });
  }
}

// ---------------- Utilisateurs (Supabase Auth) ----------------
type GUser = { id: string; email?: string; created_at: string; updated_at?: string; email_confirmed_at?: string | null; banned_until?: string | null; user_metadata?: Rec; app_metadata?: Rec; last_sign_in_at?: string | null };
export type CompatUser = {
  $id: string; $createdAt: string; $updatedAt: string; name: string; email: string; labels: string[]; status: boolean;
  emailVerification: boolean; prefs: Rec; registration: string; accessedAt: string;
};
export function mapUser(u: GUser): CompatUser {
  const banned = !!u.banned_until && new Date(u.banned_until).getTime() > Date.now();
  return {
    $id: u.id, $createdAt: u.created_at, $updatedAt: u.updated_at ?? u.created_at, name: String(u.user_metadata?.name ?? ""), email: u.email ?? "",
    labels: (u.app_metadata?.labels as string[]) ?? [], status: !banned, emailVerification: !!u.email_confirmed_at,
    prefs: (u.user_metadata?.prefs as Rec) ?? {}, registration: u.created_at, accessedAt: u.last_sign_in_at ?? "",
  };
}
let usersCache: { at: number; list: Promise<GUser[]> } | null = null;
async function allUsers(fresh = false): Promise<GUser[]> {
  if (!fresh && usersCache && Date.now() - usersCache.at < 3000) return usersCache.list;
  const list = (async () => {
    const outU: GUser[] = [];
    for (let page = 1; page < 50; page++) {
      const r = (await json(await call(`/auth/v1/admin/users?page=${page}&per_page=1000`))) as { users: GUser[] };
      outU.push(...r.users);
      if (r.users.length < 1000) break;
    }
    return outU;
  })();
  usersCache = { at: Date.now(), list };
  list.catch(() => (usersCache = null));
  return list;
}
const invalidateUsers = () => { usersCache = null; };

export class Users {
  constructor(_c?: Client) {}
  async list({ queries = [] }: { queries?: string[]; search?: string } = {}) {
    let us = (await allUsers()).map(mapUser);
    let limit: number | undefined;
    for (const raw of queries) {
      const q = JSON.parse(raw) as Q;
      const a = q.attribute === "$id" ? "$id" : q.attribute ?? "";
      const v = q.values ?? [];
      const val = (u: CompatUser) => String((u as unknown as Rec)[a] ?? "");
      const norm = (x: string) => (a === "email" ? x.toLowerCase() : x);
      if (q.method === "equal") us = us.filter((u) => v.map((x) => norm(String(x))).includes(norm(val(u))));
      else if (q.method === "endsWith") us = us.filter((u) => val(u).endsWith(String(v[0])));
      else if (q.method === "startsWith") us = us.filter((u) => val(u).startsWith(String(v[0])));
      else if (q.method === "limit") limit = Number(v[0]);
      else if (q.method === "orderDesc") us.sort((x, y) => String((y as unknown as Rec)[a]).localeCompare(String((x as unknown as Rec)[a])));
      else if (q.method === "orderAsc") us.sort((x, y) => String((x as unknown as Rec)[a]).localeCompare(String((y as unknown as Rec)[a])));
    }
    const total = us.length;
    return { total, users: limit !== undefined ? us.slice(0, limit) : us };
  }
  async get({ userId }: { userId: string }) {
    try {
      return mapUser((await json(await call(`/auth/v1/admin/users/${encodeURIComponent(userId)}`))) as GUser);
    } catch (e) {
      if (e instanceof AppwriteException && (e.code === 404 || e.code === 400 || e.code === 422)) throw new AppwriteException("User with the requested ID could not be found.", 404, "user_not_found");
      throw e;
    }
  }
  async create({ email, password, name }: { userId?: string; email?: string; phone?: string; password?: string; name?: string }) {
    const body: Rec = { email, email_confirm: false, user_metadata: { name: name ?? "" }, app_metadata: { labels: [] } };
    if (password) body.password = password;
    const u = (await json(await call(`/auth/v1/admin/users`, { method: "POST", body: JSON.stringify(body) }))) as GUser;
    invalidateUsers();
    return mapUser(u);
  }
  private async put(userId: string, body: Rec) {
    const u = (await json(await call(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, { method: "PUT", body: JSON.stringify(body) }))) as GUser;
    invalidateUsers();
    return mapUser(u);
  }
  async delete({ userId }: { userId: string }) {
    await call(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, { method: "DELETE" });
    await call(`/rest/v1/memberships?userId=eq.${encodeURIComponent(pv(userId))}`, { method: "DELETE" }).catch(() => {});
    invalidateUsers();
    return {};
  }
  async updateLabels({ userId, labels }: { userId: string; labels: string[] }) { return this.put(userId, { app_metadata: { labels } }); }
  async updateStatus({ userId, status }: { userId: string; status: boolean }) { return this.put(userId, { ban_duration: status ? "none" : "876000h" }); }
  async updateEmailVerification({ userId, emailVerification }: { userId: string; emailVerification: boolean }) {
    return emailVerification ? this.put(userId, { email_confirm: true }) : this.get({ userId });
  }
  async updatePassword({ userId, password }: { userId: string; password: string }) { return this.put(userId, { password }); }
  async updateName({ userId, name }: { userId: string; name: string }) {
    const u = await this.get({ userId });
    return this.put(userId, { user_metadata: { name, prefs: u.prefs } });
  }
  async getPrefs({ userId }: { userId: string }) { return (await this.get({ userId })).prefs; }
  async updatePrefs({ userId, prefs }: { userId: string; prefs: Rec }) {
    const u = await this.get({ userId });
    await this.put(userId, { user_metadata: { name: u.name, prefs } });
    return prefs;
  }
  async listMemberships({ userId }: { userId: string; queries?: string[] }) {
    const ms = await memberships({ userId });
    return { total: ms.length, memberships: ms };
  }
  /** Déconnecte la personne partout : suspendre/réactiver suffit (les jetons ne se renouvellent plus). */
  async deleteSessions(_a: { userId: string }) { return {}; }
  async deleteSession(_a: { userId: string; sessionId: string }) { return {}; }
}

// ---------------- Équipes et appartenances ----------------
type MRow = { id: string; teamId: string; userId: string; roles: string[]; confirm: boolean; created_at: string; updated_at: string };
async function memberships(f: { teamId?: string; userId?: string; id?: string }) {
  const p = new URLSearchParams({ select: "*", order: "created_at.asc" });
  if (f.teamId) p.append("teamId", `eq.${pv(f.teamId)}`);
  if (f.userId) p.append("userId", `eq.${pv(f.userId)}`);
  if (f.id) p.append("id", `eq.${pv(f.id)}`);
  const rows = (await json(await call(`/rest/v1/memberships?${p}`))) as MRow[];
  if (!rows.length) return [];
  const [us, teams] = await Promise.all([
    allUsers(),
    json(await call(`/rest/v1/teams?select=id,name&id=in.(${[...new Set(rows.map((r) => r.teamId))].map(lv).join(",")})`)) as Promise<{ id: string; name: string }[]>,
  ]);
  const byId = new Map(us.map((u) => [u.id, u]));
  const tName = new Map(teams.map((t) => [t.id, t.name]));
  return rows.map((m) => {
    const u = byId.get(m.userId);
    return {
      $id: m.id, $createdAt: m.created_at, $updatedAt: m.updated_at, teamId: m.teamId, teamName: tName.get(m.teamId) ?? "", userId: m.userId,
      userName: String(u?.user_metadata?.name ?? ""), userEmail: u?.email ?? "", roles: m.roles ?? [], confirm: m.confirm, joined: m.created_at, invited: m.created_at, mfa: false,
    };
  });
}

export class Teams {
  constructor(_c?: Client) {}
  async create({ teamId, name }: { teamId: string; name: string; roles?: string[] }) {
    const r = await call(`/rest/v1/teams`, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ id: teamId, name }) });
    const t = ((await json(r)) as Rec[])[0]!;
    return { $id: t.id, name: t.name, total: 0 };
  }
  async get({ teamId }: { teamId: string }) {
    const rows = (await json(await call(`/rest/v1/teams?id=eq.${encodeURIComponent(pv(teamId))}&select=*`))) as Rec[];
    if (!rows.length) throw new AppwriteException("Team with the requested ID could not be found.", 404, "team_not_found");
    return { $id: rows[0]!.id, name: rows[0]!.name };
  }
  async list({ queries = [] }: { queries?: string[] } = {}) {
    const p = toParams(queries.filter((q) => !q.includes('"cursorAfter"')), { limit: 100 });
    p.set("select", "*");
    const rows = (await json(await call(`/rest/v1/teams?${p}`))) as { id: string; name: string; created_at: string }[];
    return { total: rows.length, teams: rows.map((t) => ({ $id: t.id, name: t.name, $createdAt: t.created_at })) };
  }
  async updateName({ teamId, name }: { teamId: string; name: string }) {
    await call(`/rest/v1/teams?id=eq.${encodeURIComponent(pv(teamId))}`, { method: "PATCH", body: JSON.stringify({ name }) });
    return { $id: teamId, name };
  }
  async delete({ teamId }: { teamId: string }) {
    await call(`/rest/v1/teams?id=eq.${encodeURIComponent(pv(teamId))}`, { method: "DELETE" });
    return {};
  }
  async listMemberships({ teamId, queries = [] }: { teamId: string; queries?: string[]; search?: string }) {
    let userId: string | undefined;
    let limit: number | undefined;
    for (const raw of queries) {
      const q = JSON.parse(raw) as Q;
      if (q.method === "equal" && q.attribute === "userId") userId = String(q.values?.[0]);
      if (q.method === "limit") limit = Number(q.values?.[0]);
    }
    const ms = await memberships({ teamId, userId });
    return { total: ms.length, memberships: limit !== undefined ? ms.slice(0, limit) : ms };
  }
  async createMembership({ teamId, roles, userId }: { teamId: string; roles: string[]; userId?: string; email?: string; name?: string; url?: string }) {
    if (!userId) throw new AppwriteException("userId requis", 400);
    const id = ID.unique();
    await call(`/rest/v1/memberships?on_conflict=teamId,userId`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ id, teamId, userId, roles, confirm: true }) });
    return (await memberships({ teamId, userId }))[0]!;
  }
  async updateMembership({ teamId, membershipId, roles }: { teamId: string; membershipId: string; roles: string[] }) {
    await call(`/rest/v1/memberships?id=eq.${encodeURIComponent(pv(membershipId))}`, { method: "PATCH", body: JSON.stringify({ roles }) });
    return (await memberships({ teamId, id: membershipId }))[0]!;
  }
  async deleteMembership({ membershipId }: { teamId: string; membershipId: string }) {
    await call(`/rest/v1/memberships?id=eq.${encodeURIComponent(pv(membershipId))}`, { method: "DELETE" });
    return {};
  }
}

// ---------------- Fichiers (Supabase Storage) ----------------
type FileRow = { id: string; bucketId: string; name: string; mimeType: string; sizeOriginal: number; created_at: string; updated_at: string };
const fileOut = (f: FileRow) => ({ $id: f.id, bucketId: f.bucketId, name: f.name, mimeType: f.mimeType, sizeOriginal: Number(f.sizeOriginal), $createdAt: f.created_at, $updatedAt: f.updated_at, $permissions: [] as string[] });

export class Storage {
  constructor(_c?: Client) {}
  async createFile({ bucketId, fileId, file }: { bucketId: string; fileId: string; file: File | Blob; permissions?: string[] }) {
    const name = (file as File).name || "fichier";
    const type = file.type || "application/octet-stream";
    const buf = new Uint8Array(await file.arrayBuffer());
    await call(`/storage/v1/object/${encodeURIComponent(bucketId)}/${encodeURIComponent(fileId)}`, { method: "POST", headers: { "Content-Type": type, "x-upsert": "true" }, body: buf as unknown as BodyInit });
    const r = await call(`/rest/v1/files?on_conflict=id`, { method: "POST", headers: { Prefer: "return=representation,resolution=merge-duplicates" }, body: JSON.stringify({ id: fileId, bucketId, name, mimeType: type, sizeOriginal: buf.byteLength }) });
    return fileOut(((await json(r)) as FileRow[])[0]!);
  }
  async getFile({ bucketId, fileId }: { bucketId: string; fileId: string }) {
    const rows = (await json(await call(`/rest/v1/files?id=eq.${encodeURIComponent(pv(fileId))}&bucketId=eq.${encodeURIComponent(pv(bucketId))}&select=*`))) as FileRow[];
    if (!rows.length) throw new AppwriteException("File with the requested ID could not be found.", 404, "storage_file_not_found");
    return fileOut(rows[0]!);
  }
  async getFileView({ bucketId, fileId }: { bucketId: string; fileId: string }) {
    try {
      const r = await call(`/storage/v1/object/${encodeURIComponent(bucketId)}/${encodeURIComponent(fileId)}`);
      return await r.arrayBuffer();
    } catch (e) {
      if (e instanceof AppwriteException && (e.code === 400 || e.code === 404)) throw new AppwriteException("File with the requested ID could not be found.", 404, "storage_file_not_found");
      throw e;
    }
  }
  async getFileDownload(a: { bucketId: string; fileId: string }) { return this.getFileView(a); }
  async deleteFile({ bucketId, fileId }: { bucketId: string; fileId: string }) {
    await call(`/storage/v1/object/${encodeURIComponent(bucketId)}`, { method: "DELETE", body: JSON.stringify({ prefixes: [fileId] }) });
    await call(`/rest/v1/files?id=eq.${encodeURIComponent(pv(fileId))}`, { method: "DELETE" });
    return {};
  }
  async listFiles({ bucketId, queries = [] }: { bucketId: string; queries?: string[] }) {
    const p = toParams(queries.filter((q) => !q.includes('"cursorAfter"')), { limit: 100 });
    p.set("select", "*");
    p.append("bucketId", `eq.${pv(bucketId)}`);
    const rows = (await json(await call(`/rest/v1/files?${p}`))) as FileRow[];
    return { total: rows.length, files: rows.map(fileOut) };
  }
  async updateFile({ bucketId, fileId }: { bucketId: string; fileId: string; name?: string; permissions?: string[] }) { return this.getFile({ bucketId, fileId }); }
  async getBucket({ bucketId }: { bucketId: string }) { return { $id: bucketId, name: bucketId }; }
  async createBucket({ bucketId, name }: { bucketId: string; name: string }) { return { $id: bucketId, name }; }
}

// ---------------- Vérification locale des jetons (clés publiques du projet) ----------------
type Jwk = JsonWebKey & { kid?: string; alg?: string };
let jwks: { at: number; keys: Jwk[] } | null = null;
async function publicKeys(force = false) {
  if (!force && jwks && Date.now() - jwks.at < 10 * 60_000) return jwks.keys;
  const r = await fetch(`${base()}/auth/v1/.well-known/jwks.json`, { cache: "no-store" });
  const keys = ((await r.json()) as { keys: Jwk[] }).keys ?? [];
  jwks = { at: Date.now(), keys };
  return keys;
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(s.length + ((4 - (s.length % 4)) % 4), "=")), (c) => c.charCodeAt(0));
/** Vérifie un jeton d'accès Supabase (signature ES256/RS256, expiration, audience). Renvoie son contenu ou null. */
export async function verifyAccessToken(token: string): Promise<{ sub: string; session_id?: string; exp: number } | null> {
  try {
    const [h, p, sig] = token.split(".");
    if (!h || !p || !sig) return null;
    const header = JSON.parse(new TextDecoder().decode(b64u(h))) as { alg: string; kid?: string };
    const payload = JSON.parse(new TextDecoder().decode(b64u(p))) as { sub?: string; exp?: number; aud?: string | string[]; session_id?: string; role?: string };
    let keys = await publicKeys();
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) { keys = await publicKeys(true); jwk = keys.find((k) => k.kid === header.kid); }
    if (!jwk) return null;
    const algo = header.alg === "ES256" ? { name: "ECDSA", namedCurve: "P-256" } : header.alg === "RS256" ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } : null;
    if (!algo) return null;
    const k = await crypto.subtle.importKey("jwk", jwk, algo, false, ["verify"]);
    const ok = await crypto.subtle.verify(header.alg === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : algo, k, b64u(sig), new TextEncoder().encode(`${h}.${p}`));
    if (!ok || !payload.sub || !payload.exp || payload.exp * 1000 < Date.now()) return null;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes("authenticated")) return null;
    return { sub: payload.sub, session_id: payload.session_id, exp: payload.exp };
  } catch {
    return null;
  }
}

// ---------------- Sessions (Supabase Auth) ----------------
export type AuthSession = { access_token: string; refresh_token: string; expires_at: number; user: GUser };
export const Auth = {
  /** Connexion email + mot de passe. */
  async signIn(email: string, password: string): Promise<AuthSession> {
    return (await json(await call(`/auth/v1/token?grant_type=password`, { method: "POST", body: JSON.stringify({ email, password }) }))) as AuthSession;
  },
  async refresh(refresh_token: string): Promise<AuthSession> {
    return (await json(await call(`/auth/v1/token?grant_type=refresh_token`, { method: "POST", body: JSON.stringify({ refresh_token }) }))) as AuthSession;
  },
  async user(accessToken: string): Promise<GUser> {
    return (await json(await call(`/auth/v1/user`, {}, accessToken))) as GUser;
  },
  async signOut(accessToken: string) {
    await call(`/auth/v1/logout?scope=local`, { method: "POST" }, accessToken).catch(() => {});
  },
};

/** Compatibilité de type avec l'ancien SDK. */
// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace Models {
  export type Preferences = Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  export type User<_P = Preferences> = CompatUser;
}
// Ancien nom d'accès aux comptes (non utilisé : la connexion passe par Auth)
export class Account {
  constructor(_c?: Client) {}
}
