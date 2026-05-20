/**
 * scripts/build-bm25.ts
 *
 * Reads corpus/generated/articles.json and builds a serialized MiniSearch
 * index containing one document per chunk:
 *   - one chunk = one Article with its body, examples, notes appended
 *   - plus one chunk per sub-paragraph (Art. N.M) for fine-grained retrieval
 *
 * MiniSearch uses BM25-equivalent scoring and serializes to JSON, so the
 * Worker can load it in <50ms and query without re-tokenizing the corpus.
 *
 * Run: `npm run build:bm25`
 */

import MiniSearch from "minisearch";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, "..");
const OUT_DIR = join(ROOT, "corpus", "generated");

interface Article {
  id: string;
  number: number;
  title: string;
  chapter: string;
  body: string;
  paragraphs: { id: string; text: string }[];
  examples: { id: string; text: string }[];
  notes: { id: string; text: string }[];
  date_thresholds: { direction: string; date: string; clause: string }[];
}

interface Chunk {
  /** Unique chunk identifier, e.g. "Art. 41" or "Art. 41.5" */
  id: string;
  /** Parent article id — used to expand context after retrieval */
  parent_id: string;
  /** Article number for stable sorting */
  article_number: number;
  /** Chapter for filtering */
  chapter: string;
  /** Title from the article (sub-paragraphs inherit) */
  title: string;
  /** Searchable text */
  text: string;
  /** Granularity */
  level: "article" | "paragraph";
}

function buildChunks(articles: Article[]): Chunk[] {
  const chunks: Chunk[] = [];
  const seenArticleIds = new Set<string>();
  const seenParaIds = new Set<string>();

  for (const a of articles) {
    // The OCR file occasionally has duplicate "### Article N" headers (e.g. Art. 11, Art. 46).
    // Merge bodies into the first occurrence rather than create duplicate chunk IDs.
    if (seenArticleIds.has(a.id)) {
      // Append body to existing chunk
      const existing = chunks.find(c => c.id === a.id && c.level === "article");
      if (existing) {
        existing.text += "\n\n" + a.body;
      }
      continue;
    }
    seenArticleIds.add(a.id);

    // Article-level chunk: title + chapter + body + concatenated examples/notes
    const exText = a.examples.map(e => `${e.id}: ${e.text}`).join(" ");
    const noteText = a.notes.map(n => `${n.id}: ${n.text}`).join(" ");
    const fullText = [
      `${a.id} — ${a.title}`,
      a.chapter,
      a.body,
      exText,
      noteText,
    ].filter(Boolean).join("\n\n");

    chunks.push({
      id: a.id,
      parent_id: a.id,
      article_number: a.number,
      chapter: a.chapter,
      title: a.title,
      text: fullText,
      level: "article",
    });

    // Paragraph-level chunks (only those with text > 60 chars to avoid stub noise)
    for (const p of a.paragraphs) {
      if (p.text.length < 60) continue;
      if (seenParaIds.has(p.id)) continue;
      seenParaIds.add(p.id);
      chunks.push({
        id: p.id,
        parent_id: a.id,
        article_number: a.number,
        chapter: a.chapter,
        title: a.title,
        text: `${p.id} (${a.title}): ${p.text}`,
        level: "paragraph",
      });
    }
  }
  return chunks;
}

function main() {
  const articles: Article[] = JSON.parse(
    readFileSync(join(OUT_DIR, "articles.json"), "utf-8"),
  );
  console.log(`[bm25] Loaded ${articles.length} articles`);

  const chunks = buildChunks(articles);
  console.log(`[bm25] Built ${chunks.length} chunks (article + paragraph level)`);

  const ms = new MiniSearch({
    fields: ["text", "title", "id"],
    storeFields: ["id", "parent_id", "article_number", "chapter", "title", "level"],
    searchOptions: {
      boost: { title: 3, id: 5 }, // Article-ID matches matter the most
      fuzzy: 0.15,
      prefix: true,
    },
  });
  ms.addAll(chunks);

  // Serialize: MiniSearch.toJSON() returns a JSON-able snapshot
  const serialized = JSON.stringify(ms);
  writeFileSync(join(OUT_DIR, "bm25-index.json"), serialized);

  // Also store the chunks themselves so the Worker can fetch full text by id
  const chunkMap: Record<string, Chunk> = {};
  for (const c of chunks) chunkMap[c.id] = c;
  writeFileSync(join(OUT_DIR, "chunks.json"), JSON.stringify(chunkMap, null, 2));

  console.log(`[bm25] Wrote bm25-index.json (${(serialized.length / 1024).toFixed(1)} KB)`);
  console.log(`[bm25] Wrote chunks.json (${chunks.length} chunks)`);

  // Sanity check — query for "new combination"
  const hits = ms.search("new combination basionym").slice(0, 3);
  console.log(`[bm25] Smoke test: "new combination basionym" → top hits:`);
  hits.forEach(h => console.log(`  ${h.id} (score ${h.score.toFixed(2)}) — ${h.title}`));
}

main();
