# Optitech Advisors — Buying-Intent Report App

Hosted internal tool for running the weekly buying-intent research workflow
on demand, with persistent, browsable results. See `buying-intent-app-spec.md`
for the full build spec.

## Status

- [x] Supabase schema (`supabase/migrations/`) + seed data from
      `target-accounts.md` (`supabase/seed.sql`)
- [x] React (Vite) frontend scaffold with Supabase Auth login gate and page
      routing (`frontend/`)
- [x] `run-report` Supabase Edge Function (calls the Anthropic API with
      `web_search`) — untested against a live Anthropic key; see Testing below
- [ ] Deploy

## Repo layout

```
supabase/
  config.toml           supabase CLI project config
  migrations/            schema migrations (accounts, runs, findings, proof_points)
  seed.sql               seeds the 10 accounts from target-accounts.md
  functions/
    _shared/cors.ts       CORS headers shared by edge functions
    run-report/index.ts   calls Anthropic (claude-sonnet-4-6 + web_search) per
                           account, writes findings/proof_points, runs in the
                           background after responding with { run_id }
frontend/
  src/
    lib/                  supabase client + shared types
    context/               auth context
    components/            layout/nav
    pages/                  RunReport, ReportResults, RunHistory, ManageAccounts, Login
```

## Setting up Supabase

1. Create a project at https://supabase.com (or use an existing one).
2. Install the Supabase CLI if you don't have it (`npx supabase` works
   without a global install).
3. Link this repo to your project:
   ```
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   ```
4. Push the schema (creates `accounts`, `runs`, `findings`, `proof_points`
   with RLS policies restricting all access to authenticated users):
   ```
   npx supabase db push
   ```
5. Seed the 10 target accounts (names only — fill in ticker/vertical/
   states/partner via the Manage Accounts page, or run this manually):
   ```
   npx supabase db execute -f supabase/seed.sql
   ```
   (Seeding also runs automatically on `npx supabase db reset` against a
   local dev database, if you're running Supabase locally with Docker.)
6. In Supabase Auth settings, disable public signups (invite-only) and
   invite your users by email.
7. Set the Anthropic API key as an edge function secret, then deploy:
   ```
   npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   npx supabase functions deploy run-report
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are
   injected automatically into edge functions by the platform — only
   `ANTHROPIC_API_KEY` needs to be set manually.

## Testing the edge function against one account

Per the spec's suggested build order, test `run-report` against a single
account before running it from the UI:

```
curl -i --location --request POST \
  'https://<project-ref>.supabase.co/functions/v1/run-report' \
  --header "Authorization: Bearer <a signed-in user's access token>" \
  --header 'Content-Type: application/json' \
  --data '{"account_ids":["<one account id from the accounts table>"],"triggers":["general_news"]}'
```

It responds immediately with `{ "run_id": "..." }` — the account research
runs in the background (1-2 minutes, live web search). Check progress with:

```
select status, error from runs where id = '<run_id>';
select * from findings where run_id = '<run_id>';
```

Model notes: the function is pinned to `claude-sonnet-4-6` per the spec.
That model doesn't support the Anthropic API's structured-output parameter,
so the function asks for JSON via the prompt and parses the model's final
text block — if the model wraps the JSON in prose or breaks the shape, the
run still completes but that account's error is appended to `runs.error`
rather than failing the whole run.

## Running the frontend

```
cd frontend
cp .env.example .env   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
                        # from Settings > API in your Supabase project
npm install
npm run dev
```

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are safe to expose to the
browser (per spec section 7). The Anthropic API key and Supabase service
role key must never appear in frontend code — they belong only to the
`run-report` edge function as Supabase secrets.

## Next steps

Deploy the frontend (Vercel or GitHub Pages), connect `VITE_SUPABASE_URL`
and `VITE_SUPABASE_ANON_KEY` as env vars there, and invite users. Once
there's real data, consider tightening the `findings`/`proof_points` RLS
policies if a non-admin "viewer" role (spec section 3) becomes necessary.
