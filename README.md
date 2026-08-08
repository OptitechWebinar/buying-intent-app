# Optitech Advisors — Buying-Intent Report App

Hosted internal tool for running the weekly buying-intent research workflow
on demand, with persistent, browsable results. See `buying-intent-app-spec.md`
for the full build spec.

## Status

- [x] Supabase schema (`supabase/migrations/`) + seed data from
      `target-accounts.md` (`supabase/seed.sql`)
- [x] React (Vite) frontend scaffold with Supabase Auth login gate and page
      routing (`frontend/`)
- [ ] `run-report` Supabase Edge Function (calls the Anthropic API with
      `web_search`)
- [ ] Deploy

## Repo layout

```
supabase/
  config.toml           supabase CLI project config
  migrations/            schema migrations (accounts, runs, findings, proof_points)
  seed.sql               seeds the 10 accounts from target-accounts.md
  functions/              edge functions (run-report goes here — not yet built)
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
7. Set the edge function secret once the `run-report` function exists:
   ```
   npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   ```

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

Continue with the spec's suggested build order (section 8): build and test
the `run-report` edge function against one account, wire it into the "Run a
report" page (already calls `supabase.functions.invoke('run-report', ...)`
and expects `{ run_id }` back), then deploy the frontend (Vercel or GitHub
Pages) and connect env vars.
