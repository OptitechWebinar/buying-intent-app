# Optitech Advisors — Buying-Intent Report App
### Build spec for Claude Code

## 1. Purpose

A hosted internal tool that lets a sales manager (or any invited Optitech user) select
target accounts and trigger types, then run the weekly buying-intent research workflow
on demand — instead of running it manually through a Claude chat project. Results are
stored and browsable over time, not just returned once and lost.

This replaces the manual process of: upload target-accounts.md to a Claude project →
ask Claude to run the report → copy results out. The new app should reproduce that
same research logic, but through a proper UI with persistent storage and multi-user
access.

## 2. Tech stack

- **Frontend:** React (Vite), deployed to Vercel or GitHub Pages
- **Backend logic:** Supabase Edge Function (Deno/TypeScript) — this is what calls the
  Anthropic API. The Anthropic API key lives only here as a server-side secret, never
  shipped to the browser.
- **Database + Auth:** Supabase Postgres + Supabase Auth
- **AI:** Anthropic Messages API, model `claude-sonnet-4-6`, with the `web_search`
  server tool enabled for the research steps

## 3. Auth

- Supabase Auth, email/password or magic link — invite-only (not public signup)
- Single role is fine for v1: any authenticated user can run reports and view history
- If needed later: add a `role` column (`admin` vs `viewer`) to restrict who can edit
  the account list vs. who can only view results

## 4. Database schema (Supabase Postgres)

```sql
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
  updated_at timestamptz default now()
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
  error text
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
  created_at timestamptz default now()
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
```

## 5. Frontend requirements

### Page: Run a report
- Multi-select list of accounts (pulled from `accounts` table, `status = 'active'` only)
- Checkbox group for trigger types: SEC EDGAR filings, FCC ECFS copper retirement,
  general news, vertical triggers
- "Run Report" button → calls the edge function, shows a running/progress state
  (this can take a minute or two per account since it's live web research)

### Page: Report results
- Grouped by signal category, then by tier (Tier 1 / 2 / 3), matching the existing
  output format: Account | Signal type | Date | Source (link) | Summary | Outreach
  angle | Service line
- Proof-point content is NOT shown here — it's logged to `proof_points` for later
  copywriting use, kept out of the buying-intent view entirely
- If an account's status changed (went public, no longer private, etc.), surface a
  banner: "Litco LSO status may need review — flagged during this run" rather than
  silently changing the account record

### Page: Run history
- List of past runs with date, accounts covered, triggers run, link to that run's results

### Page: Manage accounts
- Add / edit / mark-inactive accounts (id, ticker, vertical, states, US partner/affiliate)
- This is the GUI replacement for manually editing target-accounts.md

## 6. Edge function logic (the core workflow)

The edge function receives `{ account_ids, triggers }`, loads those account rows,
then calls the Anthropic API with `web_search` enabled, one call per account (or
batched thoughtfully to manage token/tool-call budget), using this system prompt:

```
You are running a buying-intent research check for Optitech Advisors, a vendor-
agnostic technology advisory firm. Services: carrier connectivity, POTS/analog
replacement, VMware/Broadcom migration, IBM Fusion/OpenShift, RackTop cybersecurity
storage. Never name the underlying technology vendor/partner in outreach-facing
copy — internal notes may reference it plainly.

For the account "{account.name}" (ticker: {account.ticker or "private"}, vertical:
{account.vertical}, states: {account.states}, US partner/affiliate: {account.us_partner_affiliate}):

Run only the following checks: {selected triggers}

1. SEC EDGAR — only if account.is_public. Full-text search (efts.sec.gov) for 8-K
   Item 5.02 leadership filings and M&A activity ($10M+ deal, 51+ employees, US
   presence; exclude single-entity SaaS tuck-ins).
2. FCC ECFS — search fcc.gov/ecfs for copper retirement filings, WC Docket 20-190
   and related dockets, scoped to account.states. If the account itself has no
   direct US FCC exposure, check its US partner/affiliate's states instead and
   report as indirect exposure.
3. General web search — funding, expansion, security incidents, leadership news.
   Scope query with the account name in quotes + current year. Exclude stale
   signals (events not from the current cycle) and explicitly note them as
   excluded rather than silently dropping them.
4. Vertical trigger — only if it maps to a defined vertical (diagnostics/
   healthcare, manufacturing, medical device, insurance). If the account's
   vertical has no defined trigger category (e.g. legal services), do not force
   a result — report "no applicable vertical trigger category" instead.

Rules:
- Never report a vertical trigger without tying it to this named account with
  explicit reasoning.
- Classify any competitor/peer success-story material as a proof point, not a
  buying-intent signal — return it separately.
- Assign a tier: 1 (immediate — active urgency or direct access), 2 (30–60 days),
  3 (60–90 days).
- If SEC EDGAR shows this account's public/private status differs from what's on
  record, flag it — do not assume the stored status is correct.

Return findings as structured JSON matching this shape:
{
  "status_flag": string | null,
  "findings": [ { "signal_category", "signal_type", "tier", "date", "source_url",
                   "summary", "outreach_angle", "service_line" } ],
  "proof_points": [ { "summary", "source_url" } ]
}
```

Parse the JSON response, insert into `findings` and `proof_points`, update the
`runs` row to `status = 'complete'`.

## 7. Secrets / env vars

- `ANTHROPIC_API_KEY` — Supabase Edge Function secret only, never in frontend code
- Supabase URL + anon key — frontend, safe to expose
- Supabase service role key — edge function only, never frontend

## 8. Suggested build order in Claude Code

1. `supabase init`, create the schema above via migration
2. Scaffold React app with Supabase Auth login gate
3. Build "Manage accounts" page first — get target-accounts.md data into the DB
4. Build the edge function, test it against one account manually
5. Build "Run a report" + "Report results" pages
6. Build "Run history"
7. Deploy frontend to Vercel, connect env vars, invite users
