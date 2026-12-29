/**
 * Génère le SQL de la base Supabase à partir de src/lib/schema.ts (même source de vérité qu'avant).
 * Usage : npx tsx scripts/supabase/gen-sql.ts > supabase/schema.sql
 *
 * - Chaque table : id (texte, mêmes identifiants qu'avant), created_at, updated_at + les colonnes du schéma (noms identiques).
 * - Accès : le serveur utilise la clé secrète (contourne RLS) et contrôle les droits lui-même, comme avant.
 *   RLS reproduit les règles de lecture pour le temps réel (navigateur) : église, module, journal = super admin.
 */
import { TABLES, type ColumnDef } from "../../src/lib/schema";
import { TABLE_MODULE, ENTITY_MODULE, roleView, roleEdit, MODULES } from "../../src/lib/access";

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const lit = (v: unknown) => (typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : String(v));

function colType(c: ColumnDef) {
  const base = c.type === "varchar" || c.type === "text" || c.type === "enum" ? "text" : c.type === "integer" ? "bigint" : c.type === "boolean" ? "boolean" : "timestamptz";
  return "array" in c && c.array ? `${base}[]` : base;
}
function colSql(c: ColumnDef) {
  let s = `${q(c.key)} ${colType(c)}`;
  const def = "default" in c ? c.default : undefined;
  if (def !== undefined) s += ` default ${lit(def)}`;
  else if ("array" in c && c.array) s += ` default '{}'`;
  if (c.required && def === undefined) s += " not null";
  return s;
}

const out: string[] = [];
out.push(`-- Généré par scripts/supabase/gen-sql.ts — ne pas modifier à la main.
create extension if not exists pgcrypto;

create or replace function app_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- Équipes (une par église + « eglise-mere ») et appartenances (rôles)
create table if not exists teams (id text primary key, name text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists memberships (
  id text primary key, "teamId" text not null references teams(id) on delete cascade, "userId" text not null,
  roles text[] not null default '{}', confirm boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique ("teamId", "userId"));
create index if not exists memberships_user on memberships ("userId");
-- Métadonnées des fichiers (le contenu est dans Supabase Storage, bucket « justificatifs »)
create table if not exists files (
  id text primary key, "bucketId" text not null, name text not null default '', "mimeType" text not null default 'application/octet-stream',
  "sizeOriginal" bigint not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
`);

for (const t of TABLES) {
  const cols = t.columns.map(colSql);
  out.push(`create table if not exists ${q(t.id)} (\n  id text primary key,\n  created_at timestamptz not null default now(),\n  updated_at timestamptz not null default now(),\n  ${cols.join(",\n  ")}\n);`);
  for (const i of t.indexes) {
    if (i.type === "fulltext") continue;
    const name = `${t.id}_${i.key}`.slice(0, 60);
    out.push(`create ${i.type === "unique" ? "unique " : ""}index if not exists ${q(name)} on ${q(t.id)} (${i.columns.map(q).join(", ")});`);
  }
}
for (const t of ["teams", "memberships", "files", ...TABLES.map((x) => x.id)]) {
  out.push(`drop trigger if exists touch_${t} on ${q(t)}; create trigger touch_${t} before update on ${q(t)} for each row execute function app_touch_updated_at();`);
}

// Incrément atomique (compteurs de références, totaux de séance, limitation de débit)
out.push(`
create or replace function app_increment(p_table text, p_id text, p_column text, p_value bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  execute format('update %I set %I = coalesce(%I, 0) + $1 where id = $2 returning to_jsonb(%I.*)', p_table, p_column, p_column, p_table)
    into r using p_value, p_id;
  return r;
end $$;
revoke all on function app_increment(text, text, text, bigint) from public, anon, authenticated;
`);

// ---------- Règles de lecture (RLS) ----------
const readRoles = (mod: string) => (mod === "base" ? null : ["admin", "treasurer", "pastor", "reader", roleView(mod as never), roleEdit(mod as never)]);
const entityCase = `case "entityType" ${Object.entries(ENTITY_MODULE).map(([k, v]) => `when ${lit(k)} then ${lit(v)}`).join(" ")} else 'base' end`;
out.push(`
create or replace function app_is_superadmin() returns boolean language sql stable as $$
  select coalesce((auth.jwt() -> 'app_metadata' -> 'labels') ? 'superadmin', false) $$;
create or replace function app_in_mother() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where "teamId" = 'eglise-mere' and "userId" = auth.uid()::text and confirm) $$;
-- Lecture d'une donnée d'église pour un module (même règle que les permissions Appwrite d'avant)
create or replace function app_can_read(p_church text, p_module text) returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then false
    when p_module = 'audit' then app_is_superadmin()
    when app_is_superadmin() or app_in_mother() then true
    when p_church = 'region' then true
    else exists (
      select 1 from churches c join memberships m on m."teamId" = c."teamId"
      where c.id = p_church and m."userId" = auth.uid()::text and m.confirm
        and (p_module = 'base' or m.roles && (case p_module ${MODULES.map((m) => `when ${lit(m.key)} then array[${readRoles(m.key)!.map(lit).join(",")}]`).join(" ")} else array['admin'] end)))
  end $$;
`);
for (const t of [...TABLES.map((x) => x.id), "teams", "memberships", "files"]) {
  out.push(`alter table ${q(t)} enable row level security; drop policy if exists app_read on ${q(t)};`);
}
for (const t of TABLES) {
  const hasChurch = t.columns.some((c) => c.key === "churchId");
  let using: string | null = null;
  if (t.id === "notifications") using = `"userId" = auth.uid()::text`;
  else if (["rate_limits", "counters", "user_profiles", "public_links"].includes(t.id)) using = null; // jamais lues depuis le navigateur
  else if (t.tablePermissions === "users" && !hasChurch) using = `auth.uid() is not null`;
  else if (hasChurch) {
    const mod = ["attachments", "status_history", "comments"].includes(t.id) ? entityCase : lit(TABLE_MODULE[t.id] ?? "base");
    using = `app_can_read("churchId", ${mod})`;
  }
  if (using) out.push(`create policy app_read on ${q(t.id)} for select to authenticated using (${using});`);
}
out.push(`create policy app_read on memberships for select to authenticated using ("userId" = auth.uid()::text);`);

// Temps réel : écrans rafraîchis quand une ligne change (filtré par les règles ci-dessus)
const rt = TABLES.map((t) => t.id).filter((t) => !["rate_limits", "counters", "user_profiles", "audit_logs"].includes(t));
out.push(`
do $$ declare t text; begin
  foreach t in array array[${rt.map(lit).join(",")}] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- Fichiers : bucket privé (lecture uniquement via le serveur)
insert into storage.buckets (id, name, public, file_size_limit) values ('justificatifs', 'justificatifs', false, 10485760)
  on conflict (id) do nothing;
`);
// Droits des rôles : le serveur (service_role) a tout ; les personnes connectées ne lisent que ce que RLS autorise
out.push(`
grant usage on schema public to service_role, authenticated;
grant all on all tables in schema public to service_role;
grant select on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
grant execute on function app_increment(text, text, text, bigint) to service_role;
alter default privileges in schema public grant all on tables to service_role;
`);
console.log(out.join("\n"));
