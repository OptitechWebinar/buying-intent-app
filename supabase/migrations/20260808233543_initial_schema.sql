-- Buying-Intent Report App: initial schema
-- See buying-intent-app-spec.md section 4 for the source of truth.

-- Target accounts (replaces target-accounts.md)
create table accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  ticker text,                          -- null if private
  is_public boolean default false,
  vertical text,                        -- e.g. 'legal services', 'manufacturing', 'diagnostics'
  states text[],                        -- states with facilities, for FCC ECFS scoping
  us_partner_affiliate text,            -- e.g. Evans & Davis for Litco LSO — for indirect exposure checks
  status text default 'active',         -- 'active' | 'flagged_for_review' | 'removed'
  status_note text,                     -- why it was flagged (e.g. "went public", "no longer a fit")
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  constraint accounts_status_check check (status in ('active', 'flagged_for_review', 'removed'))
);

-- One row per report run
create table runs (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references auth.users(id),
  account_ids uuid[] not null,          -- which accounts were included
  triggers text[] not null,             -- subset of: 'sec_edgar', 'fcc_ecfs', 'general_news', 'vertical_trigger'
  status text default 'running',        -- 'running' | 'complete' | 'failed'
  started_at timestamptz default now(),
  completed_at timestamptz,
  error text,
  constraint runs_status_check check (status in ('running', 'complete', 'failed'))
);

-- One row per finding within a run
create table findings (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references runs(id) on delete cascade,
  account_id uuid references accounts(id),
  signal_category text not null,        -- 'account_hard_trigger' | 'vertical_trigger'
  signal_type text,                     -- e.g. 'leadership_change', 'ma_activity', 'copper_retirement', 'security_incident', 'ehr_platform', ...
  tier int not null,                    -- 1, 2, or 3
  finding_date date,
  source_url text,
  summary text not null,
  outreach_angle text,
  service_line text,                    -- 'carrier_aggregation' | 'pots_replacement' | 'vmware_exit' | 'ibm_fusion_openshift' | 'racktop_security'
  created_at timestamptz default now(),
  constraint findings_tier_check check (tier in (1, 2, 3))
);

-- Proof-point content is logged, never shown in the main report view
create table proof_points (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references runs(id) on delete cascade,
  account_id uuid references accounts(id),
  summary text not null,
  source_url text,
  created_at timestamptz default now()
);

create index findings_run_id_idx on findings(run_id);
create index findings_account_id_idx on findings(account_id);
create index proof_points_run_id_idx on proof_points(run_id);
create index proof_points_account_id_idx on proof_points(account_id);
create index runs_requested_by_idx on runs(requested_by);

-- Keep accounts.updated_at current on edit
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger accounts_set_updated_at
  before update on accounts
  for each row
  execute function set_updated_at();

-- Row Level Security: invite-only app, any authenticated user can read/write
-- everything for v1 (single role, per spec section 3). No public/anon access.
alter table accounts enable row level security;
alter table runs enable row level security;
alter table findings enable row level security;
alter table proof_points enable row level security;

create policy "authenticated users can read accounts"
  on accounts for select
  to authenticated
  using (true);

create policy "authenticated users can manage accounts"
  on accounts for insert
  to authenticated
  with check (true);

create policy "authenticated users can update accounts"
  on accounts for update
  to authenticated
  using (true)
  with check (true);

create policy "authenticated users can read runs"
  on runs for select
  to authenticated
  using (true);

create policy "authenticated users can create runs"
  on runs for insert
  to authenticated
  with check (true);

-- Runs are updated by the edge function using the service role key, which
-- bypasses RLS, so no authenticated-update policy is needed for runs.

create policy "authenticated users can read findings"
  on findings for select
  to authenticated
  using (true);

create policy "authenticated users can read proof points"
  on proof_points for select
  to authenticated
  using (true);

-- findings and proof_points are only ever written by the edge function via
-- the service role key (which bypasses RLS), so no authenticated-insert
-- policy is defined for them — the UI never writes these tables directly.
