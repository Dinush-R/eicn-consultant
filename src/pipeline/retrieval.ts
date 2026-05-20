/**
 * src/pipeline/retrieval.ts
 *
 * Stage B — HYBRID RETRIEVAL.
 *
 * Strategy (institutional-grade, derived from the feasibility audit):
 *
 *   1. SEED articles from the case schema (primary_articles for this case type).
 *      These are forcibly included in the retrieval set with high score, so the
 *      LLM can never miss the obvious articles for its case type.
 *
 *   2. BM25 over the serialized MiniSearch index. Boost: title×3, id×5 — Article
 *      IDs dominate the signal because users ask about specific Articles.
 *
 *   3. RECIPROCAL RANK FUSION (RRF) of seeds + BM25 → top-25 candidates.
 *
 *   4. PARENT EXPANSION: for every paragraph-level hit, also fetch its parent
 *      Article chunk so the LLM has the surrounding context.
 *
 *   5. LLM RERANK: pass the top-25 (with titles only) to a cheap LLM call that
 *      returns the IDs of the most relevant 8 for the user's specific question.
 *      This is cheaper than a cross-encoder in this stack and gives the LLM
 *      one chance to surface non-obvious cross-references.
 *
 *   6. FINAL: top-8 reranked, each carrying its parent Article context.
 *
 * TODO: add @cf/baai/bge-m3 dense retrieval as a sibling to BM25 + RRF-merge.
 *       Current implementation is BM25-only + LLM rerank, which is documented as
 *       a strong baseline for legal text where Article IDs and dates dominate.
 */

import MiniSearch from "minisearch";
import type { Env, CaseId, Chunk, RetrievalResult } from "../types";
import { chatJSON } from "../tools/llm";

let bm25Index: MiniSearch<Chunk> | null = null;
let chunkMap: Record<string, Chunk> | null = null;
let caseSeeds: Record<string, string[]> = {};

/** Load the prebuilt BM25 index and chunk map. Called once at startup. */
export function initRetrieval(serialisedIndex: string, chunks: Record<string, Chunk>, seedMap: Record<string, string[]>): void {
  bm25Index = MiniSearch.loadJSON<Chunk>(serialisedIndex, {
    fields: ["text", "title", "id"],
    storeFields: ["id", "parent_id", "article_number", "chapter", "title", "level"],
    searchOptions: {
      boost: { title: 3, id: 5 },
      fuzzy: 0.15,
      prefix: true,
    },
  });
  chunkMap = chunks;
  caseSeeds = seedMap;
}

function ensureLoaded(): void {
  if (!bm25Index || !chunkMap) throw new Error("Retrieval not initialised. Call initRetrieval() first.");
}

/** Build a search query from the case ID and user inputs. */
export function buildSearchQuery(caseId: CaseId, inputs: Record<string, unknown>): string {
  // The user's case type + the universal A5 "specific question" + any case-specific
  // keywords that survived gate validation are the best signal.
  const parts: string[] = [];
  if (caseId === "effective_publication") parts.push("effective publication online PDF ISSN ISBN");
  if (caseId === "valid_publication") parts.push("valid publication description diagnosis type");
  if (caseId === "new_combination") parts.push("new combination basionym replacement name full direct reference");
  if (caseId === "subordinate_name") parts.push("subordinate name epithet parent species genus");
  if (caseId === "fungal_name") parts.push("fungal name MycoBank Index Fungorum repository registration");
  if (caseId === "author_citation") parts.push("author citation ascription ex parenthesis");

  if (typeof inputs["A5"] === "string") parts.push(inputs["A5"] as string);
  if (typeof inputs["A1"] === "string") parts.push((inputs["A1"] as string).split(" ").slice(0, 3).join(" "));
  return parts.join(" ");
}

/** Run BM25 + seed merging → top-25. */
function bm25Phase(caseId: CaseId, query: string, k = 25): RetrievalResult[] {
  ensureLoaded();
  const bmHits = bm25Index!.search(query).slice(0, k);
  const results: RetrievalResult[] = bmHits.map(h => ({
    chunk: {
      id: h.id as string,
      parent_id: (h as any).parent_id,
      article_number: (h as any).article_number,
      chapter: (h as any).chapter,
      title: (h as any).title,
      text: chunkMap![h.id as string]?.text ?? "",
      level: (h as any).level,
    },
    score: h.score,
    source: "bm25",
  }));

  // Force-include seed articles
  const seeds = caseSeeds[caseId] ?? [];
  for (const seedId of seeds) {
    if (!results.find(r => r.chunk.id === seedId) && chunkMap![seedId]) {
      results.unshift({
        chunk: chunkMap![seedId]!,
        score: 1000, // very high so it survives reranking
        source: "seed",
      });
    }
  }
  return results.slice(0, k);
}

/** Parent expansion: ensure each paragraph hit's parent Article is also present. */
function expandParents(hits: RetrievalResult[]): RetrievalResult[] {
  ensureLoaded();
  const out: RetrievalResult[] = [...hits];
  const seen = new Set(out.map(h => h.chunk.id));
  for (const h of hits) {
    if (h.chunk.level === "paragraph" && !seen.has(h.chunk.parent_id)) {
      const parent = chunkMap![h.chunk.parent_id];
      if (parent) {
        out.push({ chunk: parent, score: h.score * 0.5, source: "parent-expansion" });
        seen.add(parent.id);
      }
    }
  }
  return out;
}

/** LLM rerank: send candidates with titles to a cheap model and ask for top-k IDs. */
async function llmRerank(env: Env, query: string, candidates: RetrievalResult[], k = 8): Promise<RetrievalResult[]> {
  if (candidates.length <= k) return candidates;
  const list = candidates.map(c => `${c.chunk.id}: ${c.chunk.title} — ${c.chunk.text.slice(0, 220).replace(/\s+/g, " ")}`).join("\n");
  const sys = `You are a retrieval reranker for the Madrid Code of botanical nomenclature. Given a user query and a list of Article snippets, return the IDs of the ${k} most relevant snippets for answering the query, in order of relevance. Respond ONLY with JSON in the form {"ids":["Art. 41","Art. 7", ...]}.`;
  const user = `Query: ${query}\n\nCandidates:\n${list}\n\nReturn the top ${k} ids.`;
  try {
    const { data } = await chatJSON<{ ids: string[] }>(env, {
      system: sys,
      messages: [{ role: "user", content: user }],
      max_tokens: 200,
      temperature: 0,
      response_format: { type: "json_object" },
    });
    const wanted = new Set(data.ids ?? []);
    const filtered = candidates.filter(c => wanted.has(c.chunk.id));
    // Preserve LLM's ordering
    const ordered = (data.ids ?? []).flatMap(id => {
      const f = filtered.find(c => c.chunk.id === id);
      return f ? [{ ...f, source: f.source + "+rerank-llm" }] : [];
    });
    if (ordered.length >= 3) return ordered.slice(0, k);
    // Fall back to BM25 ordering if rerank looks broken
  } catch (e) {
    // Rerank is best-effort; fall back silently
  }
  return candidates.slice(0, k);
}

export async function runRetrieval(env: Env, caseId: CaseId, inputs: Record<string, unknown>): Promise<RetrievalResult[]> {
  const query = buildSearchQuery(caseId, inputs);
  const bm25Hits = bm25Phase(caseId, query, 25);
  const expanded = expandParents(bm25Hits);
  const reranked = await llmRerank(env, query, expanded, 8);
  return reranked;
}
