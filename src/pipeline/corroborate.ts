/**
 * src/pipeline/corroborate.ts
 *
 * Stage D — EXTERNAL CORROBORATION (post-verdict).
 *
 * Calls IPNI in parallel with — or AFTER — the audit, and returns an
 * independent panel that the UI displays alongside the verdict. The audit
 * verdict itself is produced from Code+Flowchart only; IPNI data does NOT
 * bias the LLM's reasoning. This follows the legal-AI consensus (CoCounsel,
 * Lexis+ RAG 2.0) that case-law / registry results should be shown to the
 * user, not silently injected into the model.
 *
 * If IPNI is unreachable (which is likely since it's an undocumented beta),
 * we return null and the UI shows "corroboration unavailable".
 */

import type { Env, CorroborationPanel, Verdict } from "../types";
import { searchIpni } from "../tools/ipni-client";

/** Parse a binomial out of the user's "exact name" field (A1). */
function extractTaxonName(raw: string): string {
  // Strip author strings: "Litchi chinensis subsp. javensis Leenh." → "Litchi chinensis subsp. javensis"
  // Heuristic: take everything up to (and including) the first epithet that doesn't end in "."
  const words = raw.trim().split(/\s+/);
  const taxonParts: string[] = [];
  for (const w of words) {
    // Author tokens usually start uppercase and contain "." (e.g. "Leenh.", "L.", "Sm.")
    if (taxonParts.length >= 2 && /^[A-Z]/.test(w) && w.endsWith(".")) break;
    // Rank markers ("subsp.", "var.", "f.", "subg.") are part of the taxon name
    if (/^(subsp|var|f|subg|sect|ser|subgen)\.$/i.test(w)) { taxonParts.push(w); continue; }
    taxonParts.push(w);
    if (taxonParts.length >= 5) break; // safety cap
  }
  return taxonParts.join(" ");
}

/** Flag mismatches between the verdict and IPNI evidence. */
function detectFlags(verdict: Verdict, matches: { name: string; publicationYear?: number }[], pubDate?: string): string[] {
  const flags: string[] = [];
  if (matches.length === 0) {
    flags.push("IPNI returned no matches for this name — the name may not be indexed yet, or it may be misspelled.");
    return flags;
  }
  if (pubDate) {
    const year = parseInt(pubDate.slice(0, 4), 10);
    const yearMatches = matches.filter(m => m.publicationYear === year);
    if (yearMatches.length === 0 && matches.some(m => m.publicationYear)) {
      const indexed = matches.map(m => m.publicationYear).filter(Boolean).join(", ");
      flags.push(`User-supplied publication year ${year} does not match any IPNI record (IPNI shows: ${indexed}).`);
    }
  }
  if (verdict.status === "valid" && matches.length > 0 && matches.every(m => m.name && !m.publicationYear)) {
    flags.push("Audit verdict is 'valid' but IPNI records lack publication-year metadata; recommend manual cross-check.");
  }
  return flags;
}

export async function runCorroboration(
  env: Env,
  inputs: Record<string, unknown>,
  verdict: Verdict,
  signal?: AbortSignal,
): Promise<CorroborationPanel> {
  const rawName = (inputs["A1"] as string | undefined) ?? "";
  if (!rawName) {
    return { ipni: null, ipni_error: "no taxon name provided", flags: [] };
  }
  const taxon = extractTaxonName(rawName);
  const matches = await searchIpni(env, { taxon_name: taxon, limit: 5, signal });
  if (matches === null) {
    return {
      ipni: null,
      ipni_error: "IPNI beta API unreachable. Verdict is not affected — IPNI is corroboration only.",
      flags: ["External corroboration unavailable (IPNI offline or rate-limited)."],
    };
  }
  const flags = detectFlags(verdict, matches, inputs["A4"] as string | undefined);
  return { ipni: matches, flags };
}
