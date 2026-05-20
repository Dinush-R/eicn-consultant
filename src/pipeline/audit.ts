/**
 * src/pipeline/audit.ts
 *
 * Stage C — DECISION-TREE AUDIT.
 *
 * Drives the LLM through the Flowchart's logical structure for the given case,
 * producing a typed JSON verdict whose every Article citation passes
 * citation_validator and whose every quote passes span_grounder.
 *
 * Design (per the feasibility audit):
 *   - Each case is a small state machine: a sequence of nodes the verdict must
 *     traverse. For the MVP we collapse the state machine into ONE structured
 *     LLM call per case (using a schema-shaped JSON response with `trace` field
 *     containing per-node verdicts). This is simpler than running N separate
 *     LLM calls and works well at this corpus scale. Upgrade path: split into
 *     N nodes for more granular control (see TODO: per-node).
 *
 *   - The LLM is told to emit a JSON object matching the Verdict schema. We
 *     validate every cited Article ID against the static index. If any are
 *     invalid, we re-prompt up to MAX_RETRIES times.
 *
 *   - Date-thresholded rules are pre-computed by date-comparator and injected
 *     as deterministic facts the LLM must follow.
 *
 *   - The checklist file is DELIBERATELY NOT included in the prompt at this
 *     stage. The gate already enforced input completeness — the audit sees
 *     only the resolved inputs + retrieved Code articles + flowchart.
 */

import type { Env, CaseId, Verdict, VerdictNode, RetrievalResult } from "../types";
import type { Article } from "../tools/article-types";
import { chatJSON } from "../tools/llm";
import { validateCitations } from "../tools/citation-validator";
import { groundAllQuotes } from "../tools/span-grounder";
import { checkApplicability } from "../tools/date-comparator";

const MAX_RETRIES = 2;

// ---- node sequences per case ---------------------------------------------

const NODE_SEQUENCES: Record<CaseId, string[]> = {
  effective_publication: [
    "medium_check",            // Art. 29-30: medium type (printed / online PDF / etc.)
    "online_isbn_check",       // Art. 29.1 online clause
    "online_pdf_check",        // Art. 29.1 PDF requirement
    "suppressed_works_check",  // Art. 34.1 + App. I
    "date_verification",       // Art. 31
    "final_effective_verdict",
  ],
  valid_publication: [
    "effective_precondition",  // Art. 32.1(a)
    "orthography_check",       // Art. 32.1(b)(c), Art. 60-61
    "rank_check",              // Art. 37
    "acceptance_check",        // Art. 36.1
    "description_diagnosis",   // Art. 38
    "language_check",          // Art. 39.1 / 39.2
    "type_indication",         // Art. 40
    "final_valid_verdict",
  ],
  new_combination: [
    "basionym_cited",          // Art. 41.1
    "full_and_direct",         // Art. 41.5 (post-1953)
    "basionym_validly_published", // Art. 41 recursion
    "final_combination_verdict",
  ],
  subordinate_name: [
    "parent_valid",            // Art. 35.1
    "epithet_association",     // Art. 35.2
    "final_subordinate_verdict",
  ],
  fungal_name: [
    "post_2013_check",         // Art. F.5.1
    "repository_id",           // MycoBank / IF / FN identifier
    "validating_description",  // standard Art. 38
    "final_fungal_verdict",
  ],
  author_citation: [
    "ascription_check",        // Art. 46.3
    "ex_citation_check",       // Art. 46.5, 46.10
    "parenthetical_authors",   // Art. 49
    "final_author_verdict",
  ],
  universal_only: ["final_universal_verdict"],
};

// ---- main entry point ----------------------------------------------------

export interface AuditOptions {
  env: Env;
  caseId: CaseId;
  inputs: Record<string, unknown>;
  retrieved: RetrievalResult[];
  articleIndex: Article[];
}

export async function runAudit(opts: AuditOptions): Promise<{ verdict: Verdict; model: string; fingerprint?: string; prompt: string }> {
  const { env, caseId, inputs, retrieved, articleIndex } = opts;

  // Pre-compute applicability for each retrieved Article using the deterministic
  // date comparator. The LLM sees these as facts it must respect.
  const pubDate = inputs["A4"] as string | undefined;
  const applicability: { id: string; applies: boolean; reason: string }[] = [];
  if (pubDate) {
    const retrievedArticles = retrieved
      .map(r => articleIndex.find(a => a.id === r.chunk.parent_id || a.id === r.chunk.id))
      .filter((a): a is Article => !!a);
    const seen = new Set<string>();
    for (const a of retrievedArticles) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      const check = checkApplicability(a, pubDate);
      applicability.push({ id: check.article_id, applies: check.applies, reason: check.reason });
    }
  }

  const nodeSeq = NODE_SEQUENCES[caseId] ?? ["final_verdict"];

  // ---- build the prompt --------------------------------------------------
  const retrievedBlock = retrieved
    .map((r, i) => `[${i + 1}] ${r.chunk.id} — ${r.chunk.title}\n${r.chunk.text.slice(0, 2200)}`)
    .join("\n\n———\n\n");

  const applicabilityBlock = applicability.length > 0
    ? "DETERMINISTIC DATE-APPLICABILITY (computed by the date_comparator tool; you MUST respect these):\n" +
      applicability.map(a => `  • ${a.id}: ${a.applies ? "APPLIES" : "does NOT apply"} — ${a.reason}`).join("\n")
    : "";

  const inputsBlock = Object.entries(inputs)
    .map(([k, v]) => `  • ${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join("\n");

  const sys = `You are a Madrid Code 2025 compliance auditor. You evaluate botanical, algal, and fungal nomenclatural cases against the International Code of Nomenclature.

STRICT RULES:
1. Cite ONLY Article numbers that appear verbatim in the retrieved Articles below. Do NOT fabricate Article numbers.
2. Quote ONLY text that appears verbatim in the retrieved Articles. Do NOT paraphrase as if it were a quote.
3. If the retrieved Articles do not contain enough information to decide a node, set status="abstained" for that node.
4. If a deterministic date-applicability check says an Article does NOT apply, you MUST NOT cite it as the basis for a "failed" verdict (you may still cite it for context).
5. Respond with a single JSON object. No prose outside the JSON.

OUTPUT JSON SCHEMA:
{
  "summary": "string — one-sentence overall verdict",
  "status": "valid" | "invalid" | "uncertain" | "missing_inputs",
  "confidence": number 0..1,
  "trace": [
    {
      "node_id": "string — one of the audit nodes",
      "status": "passed" | "failed" | "abstained" | "skipped",
      "reason": "string — one sentence",
      "citations": ["Art. 41", "Art. 41.5", ...],
      "quotes": [{"text": "verbatim text from a retrieved Article", "chunk_id": "Art. 41"}]
    }
  ],
  "required_corrections": ["string", ...],
  "citations": ["Art. 41", ...]
}`;

  const user = `CASE TYPE: ${caseId}
AUDIT NODES (traverse in order, emit one trace entry per node):
${nodeSeq.map((n, i) => `  ${i + 1}. ${n}`).join("\n")}

USER INPUTS:
${inputsBlock}

${applicabilityBlock}

RETRIEVED ARTICLES OF THE MADRID CODE 2025:
${retrievedBlock}

Produce the JSON verdict now.`;

  // ---- LLM call with retry on hallucinated citations --------------------
  let lastError: string | null = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const userPrompt = attempt === 0
      ? user
      : `${user}\n\nPREVIOUS ATTEMPT FAILED VALIDATION: ${lastError}\nPlease rewrite, citing ONLY the Articles that appear in the retrieved set above.`;

    const { data, model, fingerprint } = await chatJSON<Verdict>(env, {
      model: env.DEEPSEEK_MODEL,
      system: sys,
      messages: [{ role: "user", content: userPrompt }],
      max_tokens: 2500,
      temperature: 0,
      response_format: { type: "json_object" },
    });

    // Validate citations
    const allCitedText = [
      data.summary ?? "",
      ...(data.citations ?? []),
      ...(data.trace ?? []).flatMap(t => [t.reason, ...(t.citations ?? [])]),
    ].join(" ");
    const cv = validateCitations(allCitedText);

    // Ground quotes
    const allQuotes = (data.trace ?? []).flatMap(t => (t.quotes ?? []));
    const grounding = groundAllQuotes(allQuotes, retrieved);

    if (cv.invalid.length === 0 && grounding.ungrounded.length === 0) {
      // Final clean verdict
      return { verdict: normaliseVerdict(data, nodeSeq), model, fingerprint, prompt: userPrompt };
    }

    lastError = [
      cv.invalid.length > 0 ? `invalid citations: ${cv.invalid.join(", ")}` : "",
      grounding.ungrounded.length > 0 ? `quotes not found in retrieved text: ${grounding.ungrounded.map(g => `"${g.text.slice(0, 60)}..."`).join(", ")}` : "",
    ].filter(Boolean).join("; ");
  }

  // All retries exhausted: return an abstaining verdict
  return {
    verdict: {
      summary: "Audit could not produce a verdict that passed citation/quote validation.",
      status: "uncertain",
      confidence: 0,
      trace: nodeSeq.map(n => ({
        node_id: n,
        status: "abstained" as const,
        reason: `Audit aborted after ${MAX_RETRIES} retries (${lastError}).`,
        citations: [],
        quotes: [],
      })),
      required_corrections: ["Human review required — automated audit could not ground its verdict against the retrieved Code text."],
      citations: [],
    },
    model: env.DEEPSEEK_MODEL,
    fingerprint: undefined,
    prompt: user,
  };
}

/** Ensure all trace nodes exist; fill in missing ones with "skipped". */
function normaliseVerdict(v: Verdict, nodeSeq: string[]): Verdict {
  const traceMap = new Map((v.trace ?? []).map(t => [t.node_id, t]));
  const trace: VerdictNode[] = nodeSeq.map(nid =>
    traceMap.get(nid) ?? {
      node_id: nid,
      status: "skipped",
      reason: "LLM did not produce a trace entry for this node.",
      citations: [],
      quotes: [],
    },
  );
  return {
    summary: v.summary ?? "(no summary)",
    status: v.status ?? "uncertain",
    confidence: typeof v.confidence === "number" ? v.confidence : 0.5,
    trace,
    required_corrections: Array.isArray(v.required_corrections) ? v.required_corrections : [],
    citations: Array.isArray(v.citations) ? v.citations : [],
  };
}
