/**
 * tests/run-eval.ts
 *
 * Posts each case in tests/eval-set.json against the locally running Worker
 * (default http://localhost:8787) and scores verdict status + citation
 * accuracy. Run with the Worker running in another terminal:
 *
 *   Terminal 1:  npm run dev
 *   Terminal 2:  npm run eval
 *
 * For institutional reporting, this should be extended to compute precision/
 * recall per case category against a larger held-out set (~50 cases from
 * Taxon proposals).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, "..");

const WORKER_URL = process.env.WORKER_URL ?? "http://localhost:8787";

interface EvalCase {
  id: string;
  description: string;
  case_id: string;
  inputs: Record<string, unknown>;
  expected_status: string;
  expected_citations_include: string[];
  must_not_hallucinate_citations_outside: string[];
}

interface EvalResult {
  id: string;
  status_match: boolean;
  actual_status: string;
  expected_status: string;
  citations_found: string[];
  expected_citations_missing: string[];
  hallucinations: string[];
  pass: boolean;
}

async function consumeSSEUntilVerdict(res: Response): Promise<any> {
  if (!res.body) throw new Error("No response body");
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let lastVerdict: any = null;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const evMatch = block.match(/^event: (.+)$/m);
      const dataMatch = block.match(/^data: (.+)$/m);
      if (!evMatch || !dataMatch) continue;
      const event = evMatch[1]!;
      const data = JSON.parse(dataMatch[1]!);
      if (event === "verdict") lastVerdict = data;
      if (event === "error") throw new Error(data.message);
    }
  }
  if (!lastVerdict) throw new Error("No verdict event received");
  return lastVerdict;
}

function uniqueCitations(text: string): string[] {
  const re = /\bArt(?:icle)?\.?\s+([A-Z]?\.?\d+(?:\.\d+)*)/g;
  const set = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    set.add(`Art. ${m[1]}`);
  }
  return [...set];
}

async function runCase(c: EvalCase): Promise<EvalResult> {
  const res = await fetch(`${WORKER_URL}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ case_id: c.case_id, inputs: c.inputs }),
  });
  const resp = await consumeSSEUntilVerdict(res);
  const v = resp.verdict;

  // Collect all citations referenced anywhere in the verdict
  const allText = JSON.stringify(v);
  const cits = uniqueCitations(allText);

  const missingExpected = c.expected_citations_include.filter(e => !cits.some(found => found.startsWith(e)));
  const allowed = new Set(c.must_not_hallucinate_citations_outside.length > 0
    ? c.must_not_hallucinate_citations_outside
    : []);
  // Strip sub-paragraph for the hallucination check (Art. 41.5 → Art. 41)
  const hallucinated = cits.filter(found => {
    const base = found.replace(/\.\d+(?:\(\w\))?$/, "");
    return allowed.size > 0 && !allowed.has(base) && !allowed.has(found);
  });

  const status_match = v.status === c.expected_status;
  const pass = status_match && missingExpected.length === 0 && hallucinated.length === 0;

  return {
    id: c.id,
    status_match,
    actual_status: v.status,
    expected_status: c.expected_status,
    citations_found: cits,
    expected_citations_missing: missingExpected,
    hallucinations: hallucinated,
    pass,
  };
}

async function main() {
  const evalSet = JSON.parse(readFileSync(join(ROOT, "tests", "eval-set.json"), "utf-8")) as { cases: EvalCase[] };
  console.log(`\nEICN Consultant — eval set v${(evalSet as any).version}`);
  console.log(`Worker URL: ${WORKER_URL}`);
  console.log(`Running ${evalSet.cases.length} cases...\n`);

  const results: EvalResult[] = [];
  for (const c of evalSet.cases) {
    process.stdout.write(`  • ${c.id} ... `);
    try {
      const r = await runCase(c);
      results.push(r);
      console.log(r.pass ? "✓ PASS" : "✗ FAIL");
      if (!r.pass) {
        if (!r.status_match) console.log(`      status: expected '${r.expected_status}', got '${r.actual_status}'`);
        if (r.expected_citations_missing.length) console.log(`      missing citations: ${r.expected_citations_missing.join(", ")}`);
        if (r.hallucinations.length) console.log(`      HALLUCINATED: ${r.hallucinations.join(", ")}`);
      }
    } catch (e) {
      console.log(`✗ ERROR — ${e instanceof Error ? e.message : e}`);
    }
  }

  const passed = results.filter(r => r.pass).length;
  const hallucinationFree = results.every(r => r.hallucinations.length === 0);
  console.log(`\n--- Summary ---`);
  console.log(`Passed: ${passed}/${results.length}`);
  console.log(`Status accuracy: ${results.filter(r => r.status_match).length}/${results.length}`);
  console.log(`Citation hallucinations: ${hallucinationFree ? "NONE ✓" : "DETECTED ✗ — CRITICAL BUG"}`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch(e => { console.error(e); process.exit(2); });
