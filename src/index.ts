/**
 * src/index.ts
 *
 * Hono server entrypoint (replaces Cloudflare Worker).
 * Runs on Node.js via @hono/node-server. Deploy anywhere: Vercel, Railway, Render, VPS.
 *
 * Routes:
 *   GET  /                     → frontend (index.html)
 *   GET  /app.js               → frontend (app.js)
 *   GET  /api/health            → readiness probe
 *   GET  /api/cases             → list case types
 *   GET  /api/schema/:case_id   → JSON Schema for a case
 *   POST /api/analyze           → run pipeline (SSE response)
 *   POST /api/chat/:session_id  → follow-up question
 */

import "dotenv/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

import type { Env, CaseId, AnalyzeRequest, AnalyzeResponse } from "./types";
import { INDEX_HTML, APP_JS } from "./frontend-inline";
import { initSupabase, getSupabase } from "./supabase";
import { registerSchema, getSchema, listCases, runGate } from "./pipeline/gate";
import { initRetrieval, runRetrieval } from "./pipeline/retrieval";
import { initValidator } from "./tools/citation-validator";
import { runAudit } from "./pipeline/audit";
import { runCorroboration } from "./pipeline/corroborate";
import type { Article } from "./tools/article-types";

// ---- env loading -----------------------------------------------------------

function loadEnv(): Env {
  const required = [
    "DEEPSEEK_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_KEY",
  ];
  for (const k of required) {
    if (!process.env[k]) throw new Error(`Missing required env var: ${k}. Copy .env.example to .env and fill in your keys.`);
  }
  return {
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY!,
    DEEPSEEK_MODEL: process.env.DEEPSEEK_MODEL ?? "deepseek-chat",
    DEEPSEEK_REASONER_MODEL: process.env.DEEPSEEK_REASONER_MODEL ?? "deepseek-reasoner",
    DEEPSEEK_BASE_URL: process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com/v1",
    IPNI_BASE_URL: process.env.IPNI_BASE_URL ?? "https://beta.ipni.org/api/1",
    LOG_LEVEL: process.env.LOG_LEVEL ?? "info",
    SUPABASE_URL: process.env.SUPABASE_URL!,
    SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY!,
    PORT: process.env.PORT ?? "8787",
  };
}

// ---- corpus loading (from filesystem, once at startup) ---------------------

const CORPUS_DIR = join(import.meta.dirname ?? ".", "..", "corpus", "generated");

function readCorpusJSON<T>(filename: string): T {
  return JSON.parse(readFileSync(join(CORPUS_DIR, filename), "utf-8")) as T;
}

let articles: Article[] = [];

function initCorpus(env: Env) {
  // Schemas
  const caseIndex = readCorpusJSON<Record<string, { id: string; name: string }>>("schemas/case-index.json");
  for (const caseId of Object.keys(caseIndex)) {
    const schema = readCorpusJSON<object>(`schemas/case-${caseId}.json`);
    registerSchema(caseId as CaseId, schema);
  }
  const universal = readCorpusJSON<object>("schemas/universal.json");
  registerSchema("universal_only", universal);

  // BM25 + chunks + seed map
  const bm25Raw = readFileSync(join(CORPUS_DIR, "bm25-index.json"), "utf-8");
  const chunks = readCorpusJSON<Record<string, any>>("chunks.json");
  const seedMap: Record<string, string[]> = {};
  for (const cid of Object.keys(caseIndex)) {
    const fullSchema = readCorpusJSON<any>(`schemas/case-${cid}.json`);
    seedMap[cid] = fullSchema["x-eicn-primary-articles"] ?? [];
  }
  initRetrieval(bm25Raw, chunks, seedMap);

  // Citation validator
  const articleIndex = readCorpusJSON<any[]>("article-index.json");
  initValidator(articleIndex);

  // Articles (for date comparator)
  articles = readCorpusJSON<Article[]>("articles.json");

  console.log(`[init] Loaded ${Object.keys(caseIndex).length} case schemas, ${Object.keys(chunks).length} chunks, ${articles.length} articles`);
}

// ---- hash helper -----------------------------------------------------------

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

// ---- app -------------------------------------------------------------------

const app = new Hono();
app.use("/api/*", cors());

let env: Env;

// --- static frontend -------------------------------------------------------

app.get("/", (c) => c.html(INDEX_HTML));
app.get("/app.js", (c) => {
  c.header("Content-Type", "application/javascript; charset=utf-8");
  return c.body(APP_JS);
});

// --- API -------------------------------------------------------------------

app.get("/api/health", (c) => c.json({ status: "ok" }));

app.get("/api/cases", (c) => {
  const cases = listCases();
  const out: Record<string, { id: string; name: string }> = {};
  for (const cid of cases) {
    const s = getSchema(cid) as any;
    if (s) out[cid] = { id: cid, name: s.title ?? cid };
  }
  return c.json(out);
});

app.get("/api/schema/:case_id", (c) => {
  const caseId = c.req.param("case_id") as CaseId;
  const schema = getSchema(caseId);
  if (!schema) return c.json({ error: `Unknown case '${caseId}'` }, 404);
  return c.json(schema);
});

// --- POST /api/analyze (SSE) -----------------------------------------------

app.post("/api/analyze", async (c) => {
  let body: AnalyzeRequest;
  try { body = await c.req.json<AnalyzeRequest>(); }
  catch { return c.json({ error: "Invalid JSON body" }, 400); }

  const { case_id, inputs = {} } = body;
  if (!case_id) return c.json({ error: "Missing case_id" }, 400);
  const startedAt = new Date().toISOString();

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const emit = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));

      try {
        emit("telemetry", { stage: "init", message: `Analysing case: ${case_id}` });

        // Stage A — gate
        const gate = runGate(case_id as CaseId, inputs);
        if (!gate.ok) {
          emit("telemetry", { stage: "gate", status: "failed", errors: gate.errors });
          const sessionId = crypto.randomUUID();
          const resp: AnalyzeResponse = {
            session_id: sessionId,
            verdict: {
              summary: "Required inputs missing. No audit performed.",
              status: "missing_inputs", confidence: 0, trace: [],
              required_corrections: gate.errors!.map(e => `Provide ${e.field}: ${e.message}`),
              citations: [],
            },
            corroboration: { ipni: null, flags: [] },
            retrieval: [],
            audit: { case_id: case_id as CaseId, inputs, model: "n/a",
              started_at: startedAt, finished_at: new Date().toISOString(),
              retrieval_set_hash: "", prompt_hash: "", verdict_hash: "" },
          };
          emit("verdict", resp);
          controller.close();
          return;
        }
        emit("telemetry", { stage: "gate", status: "ok" });
        const cleanInputs = gate.inputs!;

        // Stage B — retrieval
        emit("telemetry", { stage: "retrieval", status: "running" });
        const retrieved = await runRetrieval(env, case_id as CaseId, cleanInputs);
        emit("telemetry", { stage: "retrieval", status: "ok", count: retrieved.length });
        emit("retrieval", retrieved.map(r => ({
          id: r.chunk.id, title: r.chunk.title,
          score: r.score, source: r.source,
          snippet: r.chunk.text.slice(0, 240),
        })));

        // Stage D — corroboration (start in parallel)
        emit("telemetry", { stage: "audit", status: "running" });
        const corrobP = runCorroboration(env, cleanInputs, {
          status: "uncertain", summary: "", confidence: 0,
          trace: [], required_corrections: [], citations: [],
        });

        // Stage C — audit
        const { verdict, model, fingerprint, prompt } = await runAudit({
          env, caseId: case_id as CaseId,
          inputs: cleanInputs, retrieved, articleIndex: articles,
        });
        emit("telemetry", { stage: "audit", status: "ok", model, fingerprint });

        const corroboration = await corrobP;
        emit("corroboration", corroboration);

        // Hashes
        const retrievalSetHash = sha256(retrieved.map(r => r.chunk.id).join(","));
        const promptHash = sha256(prompt);
        const verdictHash = sha256(JSON.stringify(verdict));
        const sessionId = crypto.randomUUID();
        const finishedAt = new Date().toISOString();

        const response: AnalyzeResponse = {
          session_id: sessionId, verdict, corroboration, retrieval: retrieved,
          audit: { case_id: case_id as CaseId, inputs: cleanInputs, model,
            started_at: startedAt, finished_at: finishedAt,
            retrieval_set_hash: retrievalSetHash, prompt_hash: promptHash,
            verdict_hash: verdictHash },
        };

        // Persist to Supabase (non-blocking)
        const sb = getSupabase();
        sb.from("audit_sessions").insert({
          id: sessionId, case_id, inputs: cleanInputs,
          verdict, corroboration, retrieval: retrieved,
          prompt, model, status: verdict.status,
          retrieval_hash: retrievalSetHash,
          prompt_hash: promptHash,
          verdict_hash: verdictHash,
          started_at: startedAt, finished_at: finishedAt,
        }).then(({ error }) => {
          if (error) console.error("[supabase] insert error:", error.message);
        });

        emit("verdict", response);
        controller.close();

      } catch (err) {
        emit("error", { message: err instanceof Error ? err.message : String(err) });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
    },
  });
});

// --- POST /api/chat/:session_id --------------------------------------------

app.post("/api/chat/:session_id", async (c) => {
  const sessionId = c.req.param("session_id");
  const { question } = await c.req.json<{ question?: string }>();
  if (!question?.trim()) return c.json({ error: "Missing 'question'" }, 400);

  const sb = getSupabase();
  const { data: session, error } = await sb
    .from("audit_sessions")
    .select("verdict, retrieval, prompt")
    .eq("id", sessionId)
    .single();

  if (error || !session) return c.json({ error: "Session not found." }, 404);

  const { chatText } = await import("./tools/llm");
  const retrieved = (session.retrieval ?? []) as any[];
  const retrievedBlock = retrieved
    .map((r: any, i: number) => `[${i + 1}] ${r.chunk.id} — ${r.chunk.title}\n${r.chunk.text.slice(0, 1800)}`)
    .join("\n\n———\n\n");

  const sys = `You are answering a follow-up about a Madrid Code verdict.
Use ONLY evidence from the retrieved Articles below. Do NOT introduce new Article numbers.
Cite as "Art. N". Keep under 250 words.`;

  const user = `ORIGINAL VERDICT:\n${JSON.stringify(session.verdict, null, 2)}\n\nRETRIEVED ARTICLES:\n${retrievedBlock}\n\nQUESTION: ${question}`;

  const { text, model } = await chatText(env, {
    system: sys,
    messages: [{ role: "user", content: user }],
    max_tokens: 500,
  });

  // Persist chat message
  await sb.from("chat_messages").insert([
    { session_id: sessionId, role: "user", content: question },
    { session_id: sessionId, role: "assistant", content: text, model },
  ]);

  return c.json({ answer: text, model });
});

// ---- startup ---------------------------------------------------------------

try {
  env = loadEnv();
  initSupabase(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
  initCorpus(env);

  const port = parseInt(env.PORT, 10) || 8787;
  serve({ fetch: app.fetch, port }, () => {
    console.log(`\n  EICN Consultant v0.2.0`);
    console.log(`  → http://localhost:${port}\n`);
  });
} catch (e) {
  console.error("Startup failed:", e);
  process.exit(1);
}
