/**
 * scripts/build-corpus.ts
 *
 * Parses the Madrid Code 2025 .md (OCR-extracted) into:
 *   corpus/generated/articles.json       — hierarchical chunks (one per Article + sub-paragraph)
 *   corpus/generated/article-index.json  — flat list of valid Article IDs (used by citation_validator)
 *
 * Run: `npm run build:corpus`
 *
 * Parsing strategy (defensive against OCR noise):
 *   - The file contains the Table of Contents (lines ~49–450) before the body (lines ~700+).
 *     We detect the SECOND occurrence of "### Article 1" as the start of the body.
 *   - Articles are delimited by lines matching: ^### Article (\d+)(?:\. (.+))?$
 *   - Chapters delimit Article groups: ^## CHAPTER (.+)$
 *   - Recommendations: ^Recommendation (\d+[A-Z]+)$ (or as a paragraph starting with "Recommendation")
 *   - Examples are blockquoted lines starting with "> **Ex. N.**"
 *   - Notes are blockquoted lines starting with "> **Note N.**"
 *   - Date thresholds appear inline; we extract them into `applies_from` for each Article that
 *     contains a "on or after N January YYYY" or "before N January YYYY" pattern.
 *
 * Output Article record shape:
 *   {
 *     id: "Art. 41",
 *     number: 41,
 *     title: "Names of new combinations, names at new rank, and replacement names",
 *     chapter: "Chapter V — Effective and valid publication of names",
 *     body: "...full Article text including sub-paragraphs, joined with newlines...",
 *     paragraphs: [{ id: "Art. 41.5", text: "..." }, ...],
 *     examples: [{ id: "Ex. 1", text: "..." }, ...],
 *     notes: [{ id: "Note 1", text: "..." }, ...],
 *     date_thresholds: [{ direction: "on_or_after", date: "1953-01-01", clause: "..." }, ...],
 *     start_line: 2005
 *   }
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, "..");
const CORPUS_PATH = join(ROOT, "corpus", "ICN_Madrid_Code_2025_Complete.md");
const OUT_DIR = join(ROOT, "corpus", "generated");

// --- types ------------------------------------------------------------------

interface DateThreshold {
  direction: "on_or_after" | "before";
  date: string; // ISO YYYY-MM-DD
  clause: string;
}

interface Paragraph {
  id: string; // e.g. "Art. 41.5"
  text: string;
}

interface Example {
  id: string; // "Ex. 1"
  text: string;
}

interface Note {
  id: string; // "Note 1"
  text: string;
}

interface Article {
  id: string; // "Art. 41"
  number: number;
  title: string;
  chapter: string;
  body: string;
  paragraphs: Paragraph[];
  examples: Example[];
  notes: Note[];
  date_thresholds: DateThreshold[];
  start_line: number;
}

// --- helpers ----------------------------------------------------------------

const MONTHS: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04",
  may: "05", june: "06", july: "07", august: "08",
  september: "09", october: "10", november: "11", december: "12",
};

function extractDateThresholds(text: string): DateThreshold[] {
  const out: DateThreshold[] = [];
  // matches "on or after 1 January 1953", "before 1 January 2026", etc.
  const re = /\b(on or after|before)\s+(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const dir = m[1]!.toLowerCase() === "before" ? "before" : "on_or_after";
    const day = m[2]!.padStart(2, "0");
    const month = MONTHS[m[3]!.toLowerCase()]!;
    const year = m[4]!;
    out.push({
      direction: dir,
      date: `${year}-${month}-${day}`,
      clause: text.slice(Math.max(0, m.index - 80), m.index + m[0].length + 80).replace(/\s+/g, " ").trim(),
    });
  }
  return out;
}

// --- main parser ------------------------------------------------------------

function parseCorpus(): Article[] {
  const raw = readFileSync(CORPUS_PATH, "utf-8");
  const lines = raw.split("\n");

  // Find the second occurrence of "### Article 1" — that's where the body starts
  const articleOneIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^### Article 1\s*$/.test(lines[i]!.trim()) || /^### Article 1\.\s/.test(lines[i]!)) {
      articleOneIndices.push(i);
    }
  }
  if (articleOneIndices.length < 2) {
    throw new Error("Could not locate the body section of the Madrid Code (expected ≥2 'Article 1' headers; TOC + body).");
  }
  const bodyStart = articleOneIndices[1]!;
  console.log(`[corpus] Body section detected at line ${bodyStart + 1}`);

  const articles: Article[] = [];
  let currentChapter = "Unknown chapter";
  let i = bodyStart;

  while (i < lines.length) {
    const line = lines[i]!;

    // Chapter delimiter
    const chMatch = line.match(/^## CHAPTER\s+(.+?)\s*\.?\s*$/);
    if (chMatch) {
      currentChapter = `Chapter ${chMatch[1]!.replace(/\.+\s*$/, "").trim()}`;
      i++;
      continue;
    }

    // Article header — accept both "### Article 41" and "### Article 41. Title here"
    const artMatch = line.match(/^### Article\s+(\d+)(?:\.\s*(.+?))?\s*$/);
    if (!artMatch) {
      i++;
      continue;
    }

    const number = parseInt(artMatch[1]!, 10);
    const inlineTitle = (artMatch[2] ?? "").trim();
    const articleStartLine = i + 1;

    // Collect body lines until next ### Article, ## CHAPTER, or end of file
    let j = i + 1;
    while (j < lines.length) {
      const nxt = lines[j]!;
      if (/^### Article\s+\d+/.test(nxt)) break;
      if (/^## CHAPTER\b/.test(nxt)) break;
      // Stop at front-matter regression (some OCR artifacts loop back)
      if (/^####? Preface\b/.test(nxt) && j > i + 5) break;
      j++;
    }

    const bodyLines = lines.slice(i + 1, j);
    const body = bodyLines.join("\n").trim();

    // Title: if not on the header line, try to extract from the first non-blank line of body
    let title = inlineTitle;
    if (!title) {
      const firstReal = bodyLines.find(l => l.trim().length > 0);
      if (firstReal && firstReal.length < 120 && !/^>|^[•Ⅰ-Ⅻ]/.test(firstReal)) {
        // Heuristic: short uppercase-ish line is likely a title
        if (firstReal.trim() === firstReal.trim().toUpperCase() || /^[A-Z]/.test(firstReal.trim())) {
          title = firstReal.trim().replace(/^\.\s*/, "");
        }
      }
    }
    if (!title) title = `Article ${number}`;

    // Extract sub-paragraphs of the form "Art. N.M" or "N.M" at sentence starts
    // The OCR file uses idiosyncratic markers (Ill, ID, Bl, gJ, etc.) for paragraph numbers,
    // so we instead split on Art-internal references like "(see Art. 41.5)" pattern matching
    // the article's own number. This is imperfect but useful for retrieval citation.
    const paragraphs: Paragraph[] = [];
    const paraRe = new RegExp(`\\bArt\\.\\s*${number}\\.(\\d+)`, "g");
    const seen = new Set<string>();
    let pm: RegExpExecArray | null;
    while ((pm = paraRe.exec(body)) !== null) {
      const subNum = pm[1]!;
      const pid = `Art. ${number}.${subNum}`;
      if (seen.has(pid)) continue;
      seen.add(pid);
      // Grab the surrounding sentence as a rough paragraph slice
      const start = Math.max(0, body.lastIndexOf(".", pm.index) + 1);
      const end = body.indexOf(".", pm.index + pm[0].length);
      const slice = body.slice(start, end > 0 ? end + 1 : start + 200).trim();
      paragraphs.push({ id: pid, text: slice });
    }

    // Examples
    const examples: Example[] = [];
    const exRe = /^>\s*\*\*Ex\.\s+(\d+[a-z]?)\.\*\*\s+(.+?)$/gms;
    let em: RegExpExecArray | null;
    while ((em = exRe.exec(body)) !== null) {
      examples.push({ id: `Ex. ${em[1]}`, text: em[2]!.trim() });
    }

    // Notes
    const notes: Note[] = [];
    const noteRe = /^>\s*\*\*Note\s+(\d+[a-z]?)\.\*\*\s+(.+?)$/gms;
    let nm: RegExpExecArray | null;
    while ((nm = noteRe.exec(body)) !== null) {
      notes.push({ id: `Note ${nm[1]}`, text: nm[2]!.trim() });
    }

    const date_thresholds = extractDateThresholds(body);

    articles.push({
      id: `Art. ${number}`,
      number,
      title,
      chapter: currentChapter,
      body,
      paragraphs,
      examples,
      notes,
      date_thresholds,
      start_line: articleStartLine,
    });

    i = j;
  }

  return articles;
}

// --- run --------------------------------------------------------------------

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const articles = parseCorpus();
  console.log(`[corpus] Parsed ${articles.length} articles.`);

  // Spot-check
  const art41 = articles.find(a => a.number === 41);
  if (!art41) console.warn("[corpus] WARNING: Article 41 (new combinations) not found — check parser.");
  else {
    console.log(`[corpus]   Art. 41 title: "${art41.title}"`);
    console.log(`[corpus]   Art. 41 body length: ${art41.body.length} chars`);
    console.log(`[corpus]   Art. 41 sub-paragraphs: ${art41.paragraphs.length}`);
    console.log(`[corpus]   Art. 41 examples: ${art41.examples.length}, notes: ${art41.notes.length}`);
    console.log(`[corpus]   Art. 41 date thresholds: ${art41.date_thresholds.length}`);
  }

  writeFileSync(join(OUT_DIR, "articles.json"), JSON.stringify(articles, null, 2));

  // Flat citation index — used by the citation validator
  const indexEntries: { id: string; number: number; sub_ids: string[] }[] = articles.map(a => ({
    id: a.id,
    number: a.number,
    sub_ids: a.paragraphs.map(p => p.id),
  }));
  writeFileSync(join(OUT_DIR, "article-index.json"), JSON.stringify(indexEntries, null, 2));

  console.log(`[corpus] Wrote ${OUT_DIR}/articles.json and article-index.json`);
}

main();
