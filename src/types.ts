/**
 * src/types.ts
 *
 * Shared types — now environment-agnostic (no Cloudflare bindings).
 */

// ---- Environment config (loaded from .env) --------------------------------

export interface Env {
  DEEPSEEK_API_KEY: string;
  DEEPSEEK_MODEL: string;
  DEEPSEEK_REASONER_MODEL: string;
  DEEPSEEK_BASE_URL: string;
  IPNI_BASE_URL: string;
  LOG_LEVEL: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_KEY: string;
  PORT: string;
}

// ---- Corpus / retrieval ---------------------------------------------------

export interface Chunk {
  id: string;
  parent_id: string;
  article_number: number;
  chapter: string;
  title: string;
  text: string;
  level: "article" | "paragraph";
}

export interface RetrievalResult {
  chunk: Chunk;
  score: number;
  source: string;
}

// ---- Pipeline I/O ---------------------------------------------------------

export type CaseId =
  | "effective_publication"
  | "valid_publication"
  | "new_combination"
  | "subordinate_name"
  | "fungal_name"
  | "author_citation"
  | "universal_only";

export interface AnalyzeRequest {
  case_id: CaseId;
  inputs: Record<string, unknown>;
}

export interface GateResult {
  ok: boolean;
  errors?: { field: string; message: string }[];
  inputs?: Record<string, unknown>;
}

export interface VerdictNode {
  node_id: string;
  status: "passed" | "failed" | "abstained" | "skipped";
  reason: string;
  citations: string[];
  quotes: { text: string; chunk_id: string }[];
}

export interface Verdict {
  summary: string;
  status: "valid" | "invalid" | "uncertain" | "missing_inputs";
  trace: VerdictNode[];
  required_corrections: string[];
  citations: string[];
  confidence: number;
}

export interface CorroborationPanel {
  ipni: IpniMatch[] | null;
  ipni_error?: string;
  flags: string[];
}

export interface IpniMatch {
  fqId: string;
  name: string;
  authors: string;
  publishingAuthor?: string;
  rank?: string;
  family?: string;
  publication?: string;
  publicationYear?: number;
  inPowo?: boolean;
  remarks?: string;
}

export interface AnalyzeResponse {
  session_id: string;
  verdict: Verdict;
  corroboration: CorroborationPanel;
  retrieval: RetrievalResult[];
  audit: {
    case_id: CaseId;
    inputs: Record<string, unknown>;
    model: string;
    started_at: string;
    finished_at: string;
    retrieval_set_hash: string;
    prompt_hash: string;
    verdict_hash: string;
  };
}
