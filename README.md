# EICN Consultant — Madrid Code 2025 Compliance Auditor

> A Node.js + Supabase RAG system that audits botanical names against the **International Code of Nomenclature for algae, fungi, and plants (Madrid Code, Regnum Vegetabile 162, 2025)** — with hybrid retrieval, decision-tree reasoning, deterministic date logic, and a citation post-validator.

## Architecture

```
Browser (index.html)
   │  POST /api/analyze (SSE)
   ▼
Node.js / Hono server
   │
   ├── Stage A: INPUT GATE — JSON Schema validation (no LLM call)
   ├── Stage B: HYBRID RETRIEVAL — BM25 + LLM rerank + parent expansion
   ├── Stage C: DECISION-TREE AUDIT — DeepSeek V3.2, structured JSON
   ├── Stage D: CORROBORATION — IPNI (independent panel, post-verdict)
   └── Stage E: PERSIST — Supabase Postgres (audit logs, chat history)
```

All output is rendered on screen as HTML + JSON. No `.docx` generation.

---

## Quick start

### 1. Prerequisites

- **Node.js ≥ 20**
- **DeepSeek API key** — https://platform.deepseek.com ($5 top-up)
- **Supabase project** — https://supabase.com (free tier works)
- The three Madrid Code project files in `corpus/`:
  - `ICN_Madrid_Code_2025_Complete.md`
  - `ICN_Flowcharts_Master.md`
  - `ICN_Input_Checklists_Master.md`

### 2. Supabase setup

1. Create a project at https://supabase.com
2. Go to **SQL Editor** → paste and run:

```sql
create extension if not exists "uuid-ossp";

create table audit_sessions (
  id              uuid primary key default uuid_generate_v4(),
  case_id         text not null,
  inputs          jsonb not null,
  verdict         jsonb,
  corroboration   jsonb,
  retrieval       jsonb,
  prompt          text,
  model           text,
  retrieval_hash  text,
  prompt_hash     text,
  verdict_hash    text,
  status          text check (status in ('valid','invalid','uncertain','missing_inputs','pending','error')),
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  created_at      timestamptz not null default now()
);

create table chat_messages (
  id          uuid primary key default uuid_generate_v4(),
  session_id  uuid not null references audit_sessions(id) on delete cascade,
  role        text not null check (role in ('user','assistant')),
  content     text not null,
  model       text,
  created_at  timestamptz not null default now()
);

create index idx_sessions_status on audit_sessions(status);
create index idx_sessions_created on audit_sessions(created_at desc);
create index idx_chat_session on chat_messages(session_id, created_at);

alter table audit_sessions enable row level security;
alter table chat_messages enable row level security;

create policy "service_all_sessions" on audit_sessions for all using (true) with check (true);
create policy "service_all_chat" on chat_messages for all using (true) with check (true);
```

3. Copy your keys from **Settings → API**

### 3. Install and run

```bash
git clone https://github.com/YOUR_USERNAME/eicn-consultant.git
cd eicn-consultant
npm install

# Copy your three project .md files into corpus/
cp /path/to/ICN_Madrid_Code_2025_Complete.md  corpus/
cp /path/to/ICN_Flowcharts_Master.md           corpus/
cp /path/to/ICN_Input_Checklists_Master.md     corpus/

# Build the corpus (one-time, ~10s)
npm run build:all

# Configure
cp .env.example .env
# Edit .env — paste DEEPSEEK_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY

# Run
npm run dev
```

Open **http://localhost:8787** — pick a case type, fill the form, click Analyze.

### 4. Deploy

Works on any Node.js host: Railway, Render, Vercel (serverless), Fly.io, or a VPS.

**Railway (recommended):**
```bash
# Install Railway CLI
npm i -g @railway/cli
railway login
railway init
railway up
```

Set env vars in Railway dashboard: `DEEPSEEK_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`.

---

## Repository layout

```
eicn-consultant/
├── .env.example              Config template
├── package.json              Hono + Supabase + MiniSearch
├── tsconfig.json
│
├── corpus/                   Drop your three .md files here
│   └── generated/            Built artifacts (committed for reproducibility)
│       ├── articles.json     Hierarchical Code chunks
│       ├── article-index.json Valid Article IDs (citation validator)
│       ├── bm25-index.json   Serialized MiniSearch
│       ├── chunks.json       Chunk text map
│       └── schemas/          Per-case JSON Schemas (form + gate)
│
├── scripts/                  Offline corpus builders
│   ├── build-corpus.ts       .md → articles.json
│   ├── build-bm25.ts         articles.json → BM25 index
│   ├── build-schemas.ts      Checklist.md → JSON Schemas
│   └── build-all.ts          Run all three
│
├── src/
│   ├── index.ts              Hono server, routes, startup
│   ├── types.ts              Shared types
│   ├── supabase.ts           Supabase client
│   ├── frontend-inline.ts    HTML + JS as strings
│   ├── frontend/             Source HTML/JS (compiled into frontend-inline.ts)
│   ├── pipeline/
│   │   ├── gate.ts           Stage A — input validation
│   │   ├── retrieval.ts      Stage B — BM25 + LLM rerank
│   │   ├── audit.ts          Stage C — decision-tree reasoning
│   │   └── corroborate.ts    Stage D — IPNI corroboration
│   └── tools/
│       ├── llm.ts            DeepSeek client
│       ├── date-comparator.ts Deterministic date logic
│       ├── citation-validator.ts Post-validator (no hallucinated Articles)
│       ├── span-grounder.ts  Quote verification
│       ├── ipni-client.ts    IPNI beta API client
│       └── article-types.ts  Corpus type defs
│
└── tests/
    ├── eval-set.json         Starter eval cases
    └── run-eval.ts           Eval runner
```

---

## Caveats

- The Madrid Code `.md` is OCR-extracted. Article numbers are reliable; italics/examples may have noise. Always cite the published Regnum Vegetabile 162 (DOI 10.7208/chicago/9780226839479.001.0001).
- IPNI's API is an undocumented beta (per https://www.ipni.org/about). The pipeline degrades gracefully when IPNI is unreachable.
- LLMs are not byte-deterministic even at temperature 0. Reproducibility guarantee: same inputs → same retrieval set → same prompt → human-verifiable verdict.
- No tool replaces primary verification against the protologue.

## License

MIT for the code. ICN Madrid Code text © 2025 IAPT — redistribute via authorized channels only.
