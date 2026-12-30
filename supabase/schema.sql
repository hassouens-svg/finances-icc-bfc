-- Généré par scripts/supabase/gen-sql.ts — ne pas modifier à la main.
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

create table if not exists "cities" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "name" text not null,
  "region" text,
  "archived" boolean default false
);
create index if not exists "cities_name" on "cities" ("name");
create table if not exists "churches" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "name" text not null,
  "slug" text not null,
  "cityId" text,
  "address" text,
  "isMother" boolean default false,
  "parentChurchId" text,
  "pastorName" text,
  "logoFileId" text,
  "teamId" text not null,
  "refPrefix" text not null,
  "active" boolean default true,
  "allowLocalLists" boolean default true,
  "depositsViaMother" boolean default false
);
create unique index if not exists "churches_slug" on "churches" ("slug");
create index if not exists "churches_cityId" on "churches" ("cityId");
create index if not exists "churches_isMother" on "churches" ("isMother");
create table if not exists "departments" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "name" text not null,
  "leaderName" text,
  "leaderEmail" text,
  "annualBudgetCents" bigint
);
create index if not exists "departments_churchId" on "departments" ("churchId");
create table if not exists "list_items" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "kind" text not null,
  "name" text not null,
  "code" text,
  "sortOrder" bigint default 0,
  "isTithe" boolean default false
);
create index if not exists "list_items_churchKind" on "list_items" ("churchId", "kind");
create table if not exists "bank_accounts" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "label" text not null,
  "bankName" text,
  "ibanMasked" text,
  "openingBalanceCents" bigint default 0,
  "openingDate" timestamptz
);
create index if not exists "bank_accounts_churchId" on "bank_accounts" ("churchId");
create table if not exists "settings" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "scope" text not null,
  "key" text not null,
  "valueJson" text
);
create unique index if not exists "settings_scopeKey" on "settings" ("scope", "key");
create table if not exists "counters" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "key" text not null,
  "value" bigint default 0
);
create unique index if not exists "counters_key" on "counters" ("key");
create table if not exists "user_profiles" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "userId" text not null,
  "displayName" text,
  "phone" text,
  "notifPrefsJson" text,
  "disabled" boolean default false
);
create unique index if not exists "user_profiles_userId" on "user_profiles" ("userId");
create table if not exists "public_links" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "kind" text not null,
  "departmentId" text,
  "token" text not null,
  "label" text,
  "active" boolean default true,
  "expiresAt" timestamptz,
  "submissionsCount" bigint default 0
);
create unique index if not exists "public_links_token" on "public_links" ("token");
create index if not exists "public_links_churchId" on "public_links" ("churchId");
create table if not exists "cr_requests" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "reference" text not null,
  "title" text not null,
  "typeId" text,
  "reason" text,
  "description" text,
  "quantity" bigint,
  "estimatedCents" bigint,
  "priority" text default 'normal',
  "wishedDate" timestamptz,
  "departmentId" text,
  "contactName" text,
  "sendChannel" text,
  "crReference" text,
  "status" text default 'draft',
  "viaMother" boolean default false,
  "receivedCents" bigint,
  "receivedQuantity" bigint,
  "receivedAt" timestamptz,
  "receiptFileId" text,
  "statusChangedAt" timestamptz,
  "sourceFundingId" text
);
create index if not exists "cr_requests_churchStatus" on "cr_requests" ("churchId", "status");
create index if not exists "cr_requests_statusChangedAt" on "cr_requests" ("statusChangedAt");
create table if not exists "funding_requests" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "reference" text not null,
  "publicLinkId" text,
  "requesterName" text not null,
  "requesterEmail" text,
  "requesterPhone" text,
  "departmentId" text,
  "title" text not null,
  "description" text,
  "estimatedCents" bigint not null,
  "approvedCents" bigint,
  "wishedDate" timestamptz,
  "priority" text default 'normal',
  "status" text default 'received',
  "trackingToken" text not null,
  "decisionComment" text,
  "convertedToType" text,
  "convertedToId" text
);
create index if not exists "funding_requests_churchStatus" on "funding_requests" ("churchId", "status");
create unique index if not exists "funding_requests_trackingToken" on "funding_requests" ("trackingToken");
create index if not exists "funding_requests_departmentId" on "funding_requests" ("departmentId");
create table if not exists "reimbursements" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "reference" text not null,
  "requesterName" text not null,
  "requesterEmail" text,
  "requesterPhone" text,
  "departmentId" text,
  "reason" text,
  "expenseDate" timestamptz,
  "amountCents" bigint not null,
  "wishedMethod" text,
  "status" text default 'submitted',
  "trackingToken" text not null,
  "rejectReason" text,
  "paidAt" timestamptz,
  "paidMethod" text,
  "paidProofFileId" text,
  "payeeBankInfo" text,
  "expenseId" text,
  "payoutAt" text,
  "payoutPlace" text,
  "signatureData" text,
  "signedAt" timestamptz,
  "signedName" text,
  "signedVia" text
);
create index if not exists "reimbursements_churchStatus" on "reimbursements" ("churchId", "status");
create unique index if not exists "reimbursements_trackingToken" on "reimbursements" ("trackingToken");
create table if not exists "offering_sessions" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "reference" text not null,
  "date" timestamptz not null,
  "serviceId" text,
  "serviceName" text,
  "counter1Name" text,
  "counter2Name" text,
  "countedCashCents" bigint default 0,
  "countedChequeCents" bigint default 0,
  "enteredTotalCents" bigint default 0,
  "gapCents" bigint default 0,
  "status" text default 'draft',
  "lockedAt" timestamptz,
  "lockedBy" text,
  "notes" text,
  "importBatchId" text,
  "counter1UserId" text,
  "counter1At" timestamptz,
  "counter2UserId" text,
  "counter2At" timestamptz
);
create index if not exists "offering_sessions_churchDate" on "offering_sessions" ("churchId", "date");
create index if not exists "offering_sessions_status" on "offering_sessions" ("status");
create index if not exists "offering_sessions_importBatch" on "offering_sessions" ("importBatchId");
create table if not exists "offering_lines" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "sessionId" text not null,
  "date" timestamptz not null,
  "donationTypeId" text,
  "donationTypeName" text,
  "donorId" text,
  "donorName" text,
  "anonymous" boolean default true,
  "amountCents" bigint not null,
  "method" text default 'cash',
  "chequeRef" text,
  "depositId" text,
  "bankAccountId" text
);
create index if not exists "offering_lines_session" on "offering_lines" ("sessionId");
create index if not exists "offering_lines_churchDate" on "offering_lines" ("churchId", "date");
create index if not exists "offering_lines_donor" on "offering_lines" ("donorId");
create table if not exists "donors" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "fullName" text not null,
  "email" text,
  "phone" text,
  "address" text,
  "consentAt" timestamptz,
  "anonymizedAt" timestamptz
);
create index if not exists "donors_churchId" on "donors" ("churchId");
create table if not exists "expenses" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "reference" text not null,
  "title" text not null,
  "categoryId" text,
  "categoryName" text,
  "supplier" text,
  "amountCents" bigint not null,
  "date" timestamptz not null,
  "paymentMethod" text default 'bank_transfer',
  "bankAccountId" text,
  "departmentId" text,
  "projectId" text,
  "status" text default 'draft',
  "currentStep" bigint default 0,
  "totalSteps" bigint default 0,
  "workflowId" text,
  "stepRoles" text[] default '{}',
  "isRegularization" boolean default false,
  "regularizationReason" text,
  "advancedBy" text,
  "paidAt" timestamptz,
  "stepStartedAt" timestamptz,
  "source" text,
  "sourceId" text,
  "notes" text,
  "importBatchId" text
);
create index if not exists "expenses_churchStatus" on "expenses" ("churchId", "status");
create index if not exists "expenses_churchDate" on "expenses" ("churchId", "date");
create index if not exists "expenses_project" on "expenses" ("projectId");
create index if not exists "expenses_importBatch" on "expenses" ("importBatchId");
create table if not exists "projects" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "name" text not null,
  "description" text,
  "budgetCents" bigint default 0,
  "startDate" timestamptz,
  "endDate" timestamptz,
  "ownerName" text,
  "status" text default 'active',
  "milestonesJson" text
);
create index if not exists "projects_churchId" on "projects" ("churchId");
create table if not exists "approval_workflows" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "name" text not null,
  "minCents" bigint default 0,
  "maxCents" bigint,
  "categoryIds" text[] default '{}',
  "stepRoles" text[] default '{}',
  "stepDelaysHours" bigint[] default '{}',
  "priority" bigint default 0,
  "active" boolean default true
);
create index if not exists "approval_workflows_churchId" on "approval_workflows" ("churchId");
create table if not exists "approvals" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "expenseId" text not null,
  "stepOrder" bigint not null,
  "role" text not null,
  "decision" text not null,
  "userId" text,
  "userName" text,
  "comment" text
);
create index if not exists "approvals_expense" on "approvals" ("expenseId");
create table if not exists "deposits" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "reference" text not null,
  "bankAccountId" text not null,
  "date" timestamptz not null,
  "depositorName" text,
  "cashCents" bigint default 0,
  "chequeCents" bigint default 0,
  "slipNumber" text,
  "slipFileId" text,
  "status" text default 'prepared',
  "confirmedAt" timestamptz,
  "confirmedCents" bigint,
  "valueDate" timestamptz,
  "gapCents" bigint default 0,
  "sessionIds" text[] default '{}'
);
create index if not exists "deposits_churchStatus" on "deposits" ("churchId", "status");
create index if not exists "deposits_churchDate" on "deposits" ("churchId", "date");
create table if not exists "local_remittances" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "reference" text not null,
  "date" timestamptz not null,
  "kind" text not null,
  "amountCents" bigint not null,
  "label" text,
  "broughtBy" text,
  "receivedByName" text,
  "receivedById" text,
  "note" text
);
create index if not exists "local_remittances_churchDate" on "local_remittances" ("churchId", "date");
create table if not exists "recurring_charges" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "name" text not null,
  "categoryId" text,
  "categoryName" text,
  "amountCents" bigint not null,
  "frequency" text default 'monthly',
  "dueDay" bigint default 5,
  "sortOrder" bigint default 0,
  "active" boolean default true,
  "paymentMethod" text default 'bank_transfer',
  "supplier" text
);
create index if not exists "recurring_charges_churchId" on "recurring_charges" ("churchId");
create table if not exists "cash_movements" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "date" timestamptz not null,
  "account" text not null,
  "direction" text not null,
  "amountCents" bigint not null,
  "sourceType" text not null,
  "sourceId" text,
  "label" text,
  "category" text
);
create index if not exists "cash_movements_churchAccountDate" on "cash_movements" ("churchId", "account", "date");
create index if not exists "cash_movements_source" on "cash_movements" ("sourceType", "sourceId");
create table if not exists "budgets" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "year" bigint not null,
  "scope" text not null,
  "scopeId" text not null,
  "scopeName" text,
  "plannedCents" bigint not null
);
create index if not exists "budgets_churchYear" on "budgets" ("churchId", "year");
create table if not exists "bank_statement_lines" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "bankAccountId" text not null,
  "importBatchId" text,
  "date" timestamptz not null,
  "label" text,
  "amountCents" bigint not null,
  "matchedType" text,
  "matchedId" text
);
create index if not exists "bank_statement_lines_churchAccount" on "bank_statement_lines" ("churchId", "bankAccountId", "date");
create table if not exists "period_locks" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "month" text not null,
  "lockedByName" text
);
create unique index if not exists "period_locks_churchMonth" on "period_locks" ("churchId", "month");
create table if not exists "attachments" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "entityType" text not null,
  "entityId" text not null,
  "fileId" text not null,
  "bucket" text not null,
  "name" text,
  "mime" text,
  "size" bigint,
  "uploadedBy" text
);
create index if not exists "attachments_entity" on "attachments" ("entityType", "entityId");
create table if not exists "comments" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "entityType" text not null,
  "entityId" text not null,
  "authorId" text,
  "authorName" text,
  "body" text,
  "internal" boolean default true
);
create index if not exists "comments_entity" on "comments" ("entityType", "entityId");
create table if not exists "status_history" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "entityType" text not null,
  "entityId" text not null,
  "fromStatus" text,
  "toStatus" text not null,
  "actorId" text,
  "actorName" text,
  "comment" text
);
create index if not exists "status_history_entity" on "status_history" ("entityType", "entityId");
create table if not exists "notifications" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "userId" text not null,
  "kind" text,
  "title" text not null,
  "body" text,
  "link" text,
  "readAt" timestamptz
);
create index if not exists "notifications_user" on "notifications" ("userId");
create table if not exists "audit_logs" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "churchId" text not null,
  "createdBy" text,
  "archived" boolean default false,
  "actorId" text,
  "actorName" text,
  "action" text not null,
  "entityType" text not null,
  "entityId" text,
  "beforeJson" text,
  "afterJson" text,
  "summary" text
);
create index if not exists "audit_logs_church" on "audit_logs" ("churchId");
create index if not exists "audit_logs_entity" on "audit_logs" ("entityType", "entityId");
create table if not exists "rate_limits" (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  "key" text not null,
  "windowStart" timestamptz not null,
  "count" bigint default 0
);
create unique index if not exists "rate_limits_key" on "rate_limits" ("key");
drop trigger if exists touch_teams on "teams"; create trigger touch_teams before update on "teams" for each row execute function app_touch_updated_at();
drop trigger if exists touch_memberships on "memberships"; create trigger touch_memberships before update on "memberships" for each row execute function app_touch_updated_at();
drop trigger if exists touch_files on "files"; create trigger touch_files before update on "files" for each row execute function app_touch_updated_at();
drop trigger if exists touch_cities on "cities"; create trigger touch_cities before update on "cities" for each row execute function app_touch_updated_at();
drop trigger if exists touch_churches on "churches"; create trigger touch_churches before update on "churches" for each row execute function app_touch_updated_at();
drop trigger if exists touch_departments on "departments"; create trigger touch_departments before update on "departments" for each row execute function app_touch_updated_at();
drop trigger if exists touch_list_items on "list_items"; create trigger touch_list_items before update on "list_items" for each row execute function app_touch_updated_at();
drop trigger if exists touch_bank_accounts on "bank_accounts"; create trigger touch_bank_accounts before update on "bank_accounts" for each row execute function app_touch_updated_at();
drop trigger if exists touch_settings on "settings"; create trigger touch_settings before update on "settings" for each row execute function app_touch_updated_at();
drop trigger if exists touch_counters on "counters"; create trigger touch_counters before update on "counters" for each row execute function app_touch_updated_at();
drop trigger if exists touch_user_profiles on "user_profiles"; create trigger touch_user_profiles before update on "user_profiles" for each row execute function app_touch_updated_at();
drop trigger if exists touch_public_links on "public_links"; create trigger touch_public_links before update on "public_links" for each row execute function app_touch_updated_at();
drop trigger if exists touch_cr_requests on "cr_requests"; create trigger touch_cr_requests before update on "cr_requests" for each row execute function app_touch_updated_at();
drop trigger if exists touch_funding_requests on "funding_requests"; create trigger touch_funding_requests before update on "funding_requests" for each row execute function app_touch_updated_at();
drop trigger if exists touch_reimbursements on "reimbursements"; create trigger touch_reimbursements before update on "reimbursements" for each row execute function app_touch_updated_at();
drop trigger if exists touch_offering_sessions on "offering_sessions"; create trigger touch_offering_sessions before update on "offering_sessions" for each row execute function app_touch_updated_at();
drop trigger if exists touch_offering_lines on "offering_lines"; create trigger touch_offering_lines before update on "offering_lines" for each row execute function app_touch_updated_at();
drop trigger if exists touch_donors on "donors"; create trigger touch_donors before update on "donors" for each row execute function app_touch_updated_at();
drop trigger if exists touch_expenses on "expenses"; create trigger touch_expenses before update on "expenses" for each row execute function app_touch_updated_at();
drop trigger if exists touch_projects on "projects"; create trigger touch_projects before update on "projects" for each row execute function app_touch_updated_at();
drop trigger if exists touch_approval_workflows on "approval_workflows"; create trigger touch_approval_workflows before update on "approval_workflows" for each row execute function app_touch_updated_at();
drop trigger if exists touch_approvals on "approvals"; create trigger touch_approvals before update on "approvals" for each row execute function app_touch_updated_at();
drop trigger if exists touch_deposits on "deposits"; create trigger touch_deposits before update on "deposits" for each row execute function app_touch_updated_at();
drop trigger if exists touch_local_remittances on "local_remittances"; create trigger touch_local_remittances before update on "local_remittances" for each row execute function app_touch_updated_at();
drop trigger if exists touch_recurring_charges on "recurring_charges"; create trigger touch_recurring_charges before update on "recurring_charges" for each row execute function app_touch_updated_at();
drop trigger if exists touch_cash_movements on "cash_movements"; create trigger touch_cash_movements before update on "cash_movements" for each row execute function app_touch_updated_at();
drop trigger if exists touch_budgets on "budgets"; create trigger touch_budgets before update on "budgets" for each row execute function app_touch_updated_at();
drop trigger if exists touch_bank_statement_lines on "bank_statement_lines"; create trigger touch_bank_statement_lines before update on "bank_statement_lines" for each row execute function app_touch_updated_at();
drop trigger if exists touch_period_locks on "period_locks"; create trigger touch_period_locks before update on "period_locks" for each row execute function app_touch_updated_at();
drop trigger if exists touch_attachments on "attachments"; create trigger touch_attachments before update on "attachments" for each row execute function app_touch_updated_at();
drop trigger if exists touch_comments on "comments"; create trigger touch_comments before update on "comments" for each row execute function app_touch_updated_at();
drop trigger if exists touch_status_history on "status_history"; create trigger touch_status_history before update on "status_history" for each row execute function app_touch_updated_at();
drop trigger if exists touch_notifications on "notifications"; create trigger touch_notifications before update on "notifications" for each row execute function app_touch_updated_at();
drop trigger if exists touch_audit_logs on "audit_logs"; create trigger touch_audit_logs before update on "audit_logs" for each row execute function app_touch_updated_at();
drop trigger if exists touch_rate_limits on "rate_limits"; create trigger touch_rate_limits before update on "rate_limits" for each row execute function app_touch_updated_at();

create or replace function app_increment(p_table text, p_id text, p_column text, p_value bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  execute format('update %I set %I = coalesce(%I, 0) + $1 where id = $2 returning to_jsonb(%I.*)', p_table, p_column, p_column, p_table)
    into r using p_value, p_id;
  return r;
end $$;
revoke all on function app_increment(text, text, text, bigint) from public, anon, authenticated;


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
        and (p_module = 'base' or m.roles && (case p_module when 'citeroyale' then array['admin','treasurer','pastor','reader','m_citeroyale_view','m_citeroyale_edit'] when 'besoins' then array['admin','treasurer','pastor','reader','m_besoins_view','m_besoins_edit'] when 'remboursements' then array['admin','treasurer','pastor','reader','m_remboursements_view','m_remboursements_edit'] when 'offrandes' then array['admin','treasurer','pastor','reader','m_offrandes_view','m_offrandes_edit'] when 'depenses' then array['admin','treasurer','pastor','reader','m_depenses_view','m_depenses_edit'] when 'depots' then array['admin','treasurer','pastor','reader','m_depots_view','m_depots_edit'] when 'tresorerie' then array['admin','treasurer','pastor','reader','m_tresorerie_view','m_tresorerie_edit'] when 'parametres' then array['admin','treasurer','pastor','reader','m_parametres_view','m_parametres_edit'] else array['admin'] end)))
  end $$;

alter table "cities" enable row level security; drop policy if exists app_read on "cities";
alter table "churches" enable row level security; drop policy if exists app_read on "churches";
alter table "departments" enable row level security; drop policy if exists app_read on "departments";
alter table "list_items" enable row level security; drop policy if exists app_read on "list_items";
alter table "bank_accounts" enable row level security; drop policy if exists app_read on "bank_accounts";
alter table "settings" enable row level security; drop policy if exists app_read on "settings";
alter table "counters" enable row level security; drop policy if exists app_read on "counters";
alter table "user_profiles" enable row level security; drop policy if exists app_read on "user_profiles";
alter table "public_links" enable row level security; drop policy if exists app_read on "public_links";
alter table "cr_requests" enable row level security; drop policy if exists app_read on "cr_requests";
alter table "funding_requests" enable row level security; drop policy if exists app_read on "funding_requests";
alter table "reimbursements" enable row level security; drop policy if exists app_read on "reimbursements";
alter table "offering_sessions" enable row level security; drop policy if exists app_read on "offering_sessions";
alter table "offering_lines" enable row level security; drop policy if exists app_read on "offering_lines";
alter table "donors" enable row level security; drop policy if exists app_read on "donors";
alter table "expenses" enable row level security; drop policy if exists app_read on "expenses";
alter table "projects" enable row level security; drop policy if exists app_read on "projects";
alter table "approval_workflows" enable row level security; drop policy if exists app_read on "approval_workflows";
alter table "approvals" enable row level security; drop policy if exists app_read on "approvals";
alter table "deposits" enable row level security; drop policy if exists app_read on "deposits";
alter table "local_remittances" enable row level security; drop policy if exists app_read on "local_remittances";
alter table "recurring_charges" enable row level security; drop policy if exists app_read on "recurring_charges";
alter table "cash_movements" enable row level security; drop policy if exists app_read on "cash_movements";
alter table "budgets" enable row level security; drop policy if exists app_read on "budgets";
alter table "bank_statement_lines" enable row level security; drop policy if exists app_read on "bank_statement_lines";
alter table "period_locks" enable row level security; drop policy if exists app_read on "period_locks";
alter table "attachments" enable row level security; drop policy if exists app_read on "attachments";
alter table "comments" enable row level security; drop policy if exists app_read on "comments";
alter table "status_history" enable row level security; drop policy if exists app_read on "status_history";
alter table "notifications" enable row level security; drop policy if exists app_read on "notifications";
alter table "audit_logs" enable row level security; drop policy if exists app_read on "audit_logs";
alter table "rate_limits" enable row level security; drop policy if exists app_read on "rate_limits";
alter table "teams" enable row level security; drop policy if exists app_read on "teams";
alter table "memberships" enable row level security; drop policy if exists app_read on "memberships";
alter table "files" enable row level security; drop policy if exists app_read on "files";
create policy app_read on "cities" for select to authenticated using (auth.uid() is not null);
create policy app_read on "churches" for select to authenticated using (auth.uid() is not null);
create policy app_read on "departments" for select to authenticated using (app_can_read("churchId", 'base'));
create policy app_read on "list_items" for select to authenticated using (app_can_read("churchId", 'base'));
create policy app_read on "bank_accounts" for select to authenticated using (app_can_read("churchId", 'base'));
create policy app_read on "settings" for select to authenticated using (auth.uid() is not null);
create policy app_read on "cr_requests" for select to authenticated using (app_can_read("churchId", 'citeroyale'));
create policy app_read on "funding_requests" for select to authenticated using (app_can_read("churchId", 'besoins'));
create policy app_read on "reimbursements" for select to authenticated using (app_can_read("churchId", 'remboursements'));
create policy app_read on "offering_sessions" for select to authenticated using (app_can_read("churchId", 'offrandes'));
create policy app_read on "offering_lines" for select to authenticated using (app_can_read("churchId", 'offrandes'));
create policy app_read on "donors" for select to authenticated using (app_can_read("churchId", 'offrandes'));
create policy app_read on "expenses" for select to authenticated using (app_can_read("churchId", 'depenses'));
create policy app_read on "projects" for select to authenticated using (app_can_read("churchId", 'depenses'));
create policy app_read on "approval_workflows" for select to authenticated using (app_can_read("churchId", 'base'));
create policy app_read on "approvals" for select to authenticated using (app_can_read("churchId", 'depenses'));
create policy app_read on "deposits" for select to authenticated using (app_can_read("churchId", 'depots'));
create policy app_read on "local_remittances" for select to authenticated using (app_can_read("churchId", 'depots'));
create policy app_read on "recurring_charges" for select to authenticated using (app_can_read("churchId", 'depenses'));
create policy app_read on "cash_movements" for select to authenticated using (app_can_read("churchId", 'tresorerie'));
create policy app_read on "budgets" for select to authenticated using (app_can_read("churchId", 'tresorerie'));
create policy app_read on "bank_statement_lines" for select to authenticated using (app_can_read("churchId", 'tresorerie'));
create policy app_read on "period_locks" for select to authenticated using (app_can_read("churchId", 'tresorerie'));
create policy app_read on "attachments" for select to authenticated using (app_can_read("churchId", case "entityType" when 'cr_request' then 'citeroyale' when 'funding_request' then 'besoins' when 'reimbursement' then 'remboursements' when 'offering_session' then 'offrandes' when 'donor' then 'offrandes' when 'expense' then 'depenses' when 'project' then 'depenses' when 'deposit' then 'depots' else 'base' end));
create policy app_read on "comments" for select to authenticated using (app_can_read("churchId", case "entityType" when 'cr_request' then 'citeroyale' when 'funding_request' then 'besoins' when 'reimbursement' then 'remboursements' when 'offering_session' then 'offrandes' when 'donor' then 'offrandes' when 'expense' then 'depenses' when 'project' then 'depenses' when 'deposit' then 'depots' else 'base' end));
create policy app_read on "status_history" for select to authenticated using (app_can_read("churchId", case "entityType" when 'cr_request' then 'citeroyale' when 'funding_request' then 'besoins' when 'reimbursement' then 'remboursements' when 'offering_session' then 'offrandes' when 'donor' then 'offrandes' when 'expense' then 'depenses' when 'project' then 'depenses' when 'deposit' then 'depots' else 'base' end));
create policy app_read on "notifications" for select to authenticated using ("userId" = auth.uid()::text);
create policy app_read on "audit_logs" for select to authenticated using (app_can_read("churchId", 'audit'));
create policy app_read on memberships for select to authenticated using ("userId" = auth.uid()::text);

do $$ declare t text; begin
  foreach t in array array['cities','churches','departments','list_items','bank_accounts','settings','public_links','cr_requests','funding_requests','reimbursements','offering_sessions','offering_lines','donors','expenses','projects','approval_workflows','approvals','deposits','local_remittances','recurring_charges','cash_movements','budgets','bank_statement_lines','period_locks','attachments','comments','status_history','notifications'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- Fichiers : bucket privé (lecture uniquement via le serveur)
insert into storage.buckets (id, name, public, file_size_limit) values ('justificatifs', 'justificatifs', false, 10485760)
  on conflict (id) do nothing;


grant usage on schema public to service_role, authenticated;
grant all on all tables in schema public to service_role;
grant select on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
grant execute on function app_increment(text, text, text, bigint) to service_role;
alter default privileges in schema public grant all on tables to service_role;

