/**
 * src/tools/span-grounder.ts
 *
 * Verifies that every "quote" emitted by the LLM as supporting evidence is a
 * substring of one of the retrieved chunks. Loose-match tolerates minor OCR
 * whitespace and punctuation differences.
 *
 * This prevents the LLM from inventing wording that "feels Code-like" but does
 * not appear in the source. Companion to citation_validator.
 */

import type { RetrievalResult } from "../types";

export interface GroundingResult {
  text: string;
  chunk_id: string | null;
  grounded: boolean;
}

/** Normalise text for fuzzy matching: collapse whitespace, lowercase. */
function normalise(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').trim();
}

/**
 * Check if `quote` appears (loosely) inside `chunkText`. Tolerates whitespace
 * differences but rejects re-orderings or rewordings.
 */
function looseContains(chunkText: string, quote: string): boolean {
  const a = normalise(chunkText);
  const b = normalise(quote);
  if (b.length < 12) return false; // too short to be a meaningful quote
  return a.includes(b);
}

export function groundQuote(quote: string, retrieved: RetrievalResult[]): GroundingResult {
  for (const r of retrieved) {
    if (looseContains(r.chunk.text, quote)) {
      return { text: quote, chunk_id: r.chunk.id, grounded: true };
    }
  }
  return { text: quote, chunk_id: null, grounded: false };
}

export function groundAllQuotes(
  quotes: { text: string; chunk_id?: string }[],
  retrieved: RetrievalResult[],
): { grounded: GroundingResult[]; ungrounded: GroundingResult[] } {
  const grounded: GroundingResult[] = [];
  const ungrounded: GroundingResult[] = [];
  for (const q of quotes) {
    const result = groundQuote(q.text, retrieved);
    if (result.grounded) grounded.push(result);
    else ungrounded.push(result);
  }
  return { grounded, ungrounded };
}
