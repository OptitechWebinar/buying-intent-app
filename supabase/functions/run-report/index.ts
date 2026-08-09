// Buying-Intent Report App: run-report edge function
// Receives { account_ids, triggers }, creates a `runs` row, and — in the
// background, after responding — calls the Anthropic Messages API (with
// web_search) once per account to produce findings + proof points.
//
// Model is pinned to claude-sonnet-4-6 per the build spec. That model does
// NOT support output_config.format (structured outputs), so JSON is
// requested via the prompt and parsed from the final text block instead.

import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk";
import { corsHeaders } from "../_shared/cors.ts";

const MODEL = "claude-sonnet-4-6";
const MAX_TOOL_RESUMES = 3;

type TriggerType =
  | "sec_edgar"
  | "fcc_ecfs"
  | "general_news"
  | "vertical_trigger";

const TRIGGER_DESCRIPTIONS: Record<TriggerType, string> = {
  sec_edgar:
    "1. SEC EDGAR — only if account.is_public. Full-text search (efts.sec.gov) for 8-K " +
    "Item 5.02 leadership filings and M&A activity ($10M+ deal, 51+ employees, US " +
    "presence; exclude single-entity SaaS tuck-ins).",
  fcc_ecfs:
    "2. FCC ECFS — search fcc.gov/ecfs for copper retirement filings, WC Docket 20-190 " +
    "and related dockets, scoped to account.states. If the account itself has no " +
    "direct US FCC exposure, check its US partner/affiliate's states instead and " +
    "report as indirect exposure.",
  general_news:
    "3. General web search — funding, expansion, security incidents, leadership news. " +
    "Scope query with the account name in quotes + current year. Exclude stale " +
    "signals (events not from the current cycle) and explicitly note them as " +
    "excluded rather than silently dropping them.",
  vertical_trigger:
    "4. Vertical trigger — only if it maps to a defined vertical (diagnostics/" +
    "healthcare, manufacturing, medical device, insurance). If the account's " +
    "vertical has no defined trigger category (e.g. legal services), do not force " +
    "a result — report \"no applicable vertical trigger category\" instead.",
};

interface Account {
  id: string;
  name: string;
  ticker: string | null;
  is_public: boolean;
  vertical: string | null;
  states: string[] | null;
  us_partner_affiliate: string | null;
}

interface ModelFinding {
  signal_category?: string;
  signal_type?: string;
  tier?: number;
  date?: string;
  source_url?: string;
  summary?: string;
  outreach_angle?: string;
  service_line?: string;
}

interface ModelProofPoint {
  summary?: string;
  source_url?: string;
}

interface ModelResult {
  status_flag: string | null;
  findings: ModelFinding[];
  proof_points: ModelProofPoint[];
}

function buildSystemPrompt(account: Account, triggers: TriggerType[]): string {
  const checks = triggers.map((t) => TRIGGER_DESCRIPTIONS[t]).join("\n\n");

  return `You are running a buying-intent research check for Optitech Advisors, a vendor-
agnostic technology advisory firm. Services: carrier connectivity, POTS/analog
replacement, VMware/Broadcom migration, IBM Fusion/OpenShift, RackTop cybersecurity
storage. Never name the underlying technology vendor/partner in outreach-facing
copy — internal notes may reference it plainly.

For the account "${account.name}" (ticker: ${account.ticker ?? "private"}, vertical:
${account.vertical ?? "unknown"}, states: ${(account.states ?? []).join(", ") || "unknown"}, US partner/affiliate: ${account.us_partner_affiliate ?? "none"}):

Run only the following checks:

${checks}

Rules:
- Never report a vertical trigger without tying it to this named account with
  explicit reasoning.
- Classify any competitor/peer success-story material as a proof point, not a
  buying-intent signal — return it separately.
- Assign a tier: 1 (immediate — active urgency or direct access), 2 (30–60 days),
  3 (60–90 days).
- If SEC EDGAR shows this account's public/private status differs from what's on
  record, flag it — do not assume the stored status is correct.

Return your final answer as ONLY a single JSON object (no markdown fences, no
commentary before or after) matching this shape:
{
  "status_flag": string | null,
  "findings": [ { "signal_category", "signal_type", "tier", "date", "source_url",
                   "summary", "outreach_angle", "service_line" } ],
  "proof_points": [ { "summary", "source_url" } ]
}`;
}

function extractJson(text: string): ModelResult {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error("No JSON object found in model response");
  }
  const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  return {
    status_flag: parsed.status_flag ?? null,
    findings: Array.isArray(parsed.findings) ? parsed.findings : [],
    proof_points: Array.isArray(parsed.proof_points) ? parsed.proof_points : [],
  };
}

async function runAccountResearch(
  anthropic: Anthropic,
  account: Account,
  triggers: TriggerType[]
): Promise<ModelResult> {
  const system = buildSystemPrompt(account, triggers);
  const userPrompt = `Run the buying-intent research checks for ${account.name} now.`;

  let messages: Anthropic.MessageParam[] = [
    { role: "user", content: userPrompt },
  ];
  let response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 8000,
    thinking: { type: "adaptive" },
    output_config: { effort: "high" },
    system,
    tools: [{ type: "web_search_20260209", name: "web_search" }],
    messages,
  });

  let resumes = 0;
  while (response.stop_reason === "pause_turn" && resumes < MAX_TOOL_RESUMES) {
    messages = [
      { role: "user", content: userPrompt },
      { role: "assistant", content: response.content },
    ];
    response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
      system,
      tools: [{ type: "web_search_20260209", name: "web_search" }],
      messages,
    });
    resumes++;
  }

  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error(
      `No text content in model response (stop_reason: ${response.stop_reason})`
    );
  }

  return extractJson(textBlock.text);
}

async function processRun(
  runId: string,
  accounts: Account[],
  triggers: TriggerType[],
  adminClient: ReturnType<typeof createClient>,
  anthropic: Anthropic
) {
  const errors: string[] = [];

  for (const account of accounts) {
    try {
      const result = await runAccountResearch(anthropic, account, triggers);

      if (result.status_flag) {
        await adminClient
          .from("accounts")
          .update({
            status: "flagged_for_review",
            status_note: result.status_flag,
          })
          .eq("id", account.id);
      }

      const findingRows = result.findings
        .filter((f) => f.summary && f.tier && [1, 2, 3].includes(f.tier))
        .map((f) => ({
          run_id: runId,
          account_id: account.id,
          signal_category: f.signal_category ?? "account_hard_trigger",
          signal_type: f.signal_type ?? null,
          tier: f.tier,
          finding_date: f.date ?? null,
          source_url: f.source_url ?? null,
          summary: f.summary,
          outreach_angle: f.outreach_angle ?? null,
          service_line: f.service_line ?? null,
        }));

      if (findingRows.length > 0) {
        const { error } = await adminClient.from("findings").insert(findingRows);
        if (error) errors.push(`${account.name}: findings insert — ${error.message}`);
      }

      const proofPointRows = result.proof_points
        .filter((p) => p.summary)
        .map((p) => ({
          run_id: runId,
          account_id: account.id,
          summary: p.summary,
          source_url: p.source_url ?? null,
        }));

      if (proofPointRows.length > 0) {
        const { error } = await adminClient
          .from("proof_points")
          .insert(proofPointRows);
        if (error) errors.push(`${account.name}: proof_points insert — ${error.message}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`${account.name}: ${message}`);
    }
  }

  await adminClient
    .from("runs")
    .update({
      status: "complete",
      completed_at: new Date().toISOString(),
      error: errors.length > 0 ? errors.join("\n") : null,
    })
    .eq("id", runId);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anthropicApiKey = Deno.env.get("ANTHROPIC_API_KEY");

  if (!anthropicApiKey) {
    return new Response(
      JSON.stringify({ error: "ANTHROPIC_API_KEY secret is not set" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
    } = await userClient.auth.getUser();

    if (!user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const accountIds: string[] = body.account_ids ?? [];
    const triggers: TriggerType[] = body.triggers ?? [];

    if (accountIds.length === 0 || triggers.length === 0) {
      return new Response(
        JSON.stringify({ error: "account_ids and triggers are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: accounts, error: accountsError } = await adminClient
      .from("accounts")
      .select("id, name, ticker, is_public, vertical, states, us_partner_affiliate")
      .in("id", accountIds);

    if (accountsError || !accounts || accounts.length === 0) {
      return new Response(
        JSON.stringify({ error: accountsError?.message ?? "No matching accounts" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: run, error: runError } = await adminClient
      .from("runs")
      .insert({
        requested_by: user.id,
        account_ids: accountIds,
        triggers,
        status: "running",
      })
      .select("id")
      .single();

    if (runError || !run) {
      return new Response(
        JSON.stringify({ error: runError?.message ?? "Failed to create run" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const anthropic = new Anthropic({ apiKey: anthropicApiKey });

    // Kick off processing now — the promise starts running immediately
    // regardless of whether EdgeRuntime.waitUntil is available to keep the
    // isolate alive for it (it is, on Supabase's hosted edge runtime).
    const backgroundTask = processRun(
      run.id,
      accounts as Account[],
      triggers,
      adminClient,
      anthropic
    ).catch(async (err) => {
      await adminClient
        .from("runs")
        .update({
          status: "failed",
          completed_at: new Date().toISOString(),
          error: err instanceof Error ? err.message : String(err),
        })
        .eq("id", run.id);
    });
    // deno-lint-ignore no-explicit-any
    (globalThis as any).EdgeRuntime?.waitUntil(backgroundTask);

    return new Response(JSON.stringify({ run_id: run.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
