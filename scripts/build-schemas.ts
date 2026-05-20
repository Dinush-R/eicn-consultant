/**
 * scripts/build-schemas.ts
 *
 * Parses the Checklist markdown into per-case JSON Schemas used by Stage A
 * (Input Gate). The schemas drive both the runtime Ajv validator AND the
 * dynamic frontend form renderer.
 *
 * The Checklist has the following structure:
 *
 *   ## A. UNIVERSAL INPUTS  → fields A1..A5  (REQUIRED for every case)
 *   # 1. INPUTS FOR DECIDING EFFECTIVE PUBLICATION
 *     ## 1.1 Minimum required inputs  → table of fields 1.1.1..1.1.6
 *   # 2. INPUTS FOR DECIDING VALID PUBLICATION
 *     ## 2.1 Minimum required inputs
 *       ### 2.1.1 Universal valid-publication inputs   → V1..V5
 *       ### 2.1.2 Inputs specific to names of new taxa → V6..V12
 *       ### 2.1.3 Inputs specific to new combinations  → V13..V16
 *       ### 2.1.4 Inputs specific to subordinate names → V17..V18
 *       ### 2.1.5 Group-specific inputs                → V19..V22
 *   # 7. INPUTS FOR CITING AUTHORS OF NAMES
 *   ...
 *
 * Each table row is of the form: | # | Input | ... |
 * The first cell is the field id, the second cell is the input description.
 *
 * We compile this into a `case-index.json` listing the available case types
 * and individual `case-<id>.json` files containing each case's full schema
 * (universal fields + case-specific fields).
 *
 * Run: `npm run build:schemas`
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, "..");
const CHECKLIST_PATH = join(ROOT, "corpus", "ICN_Input_Checklists_Master.md");
const OUT_DIR = join(ROOT, "corpus", "generated", "schemas");

interface FieldDef {
  id: string;            // e.g. "A1", "V3", "1.1.1"
  label: string;         // short label for the form
  description: string;   // full description from the checklist
  required: boolean;
  type: "string" | "boolean" | "date" | "enum";
  enum?: string[];
}

interface CaseDef {
  /** snake_case identifier */
  id: string;
  /** human-readable name */
  name: string;
  /** which Articles this case primarily traverses (for retrieval seeding) */
  primary_articles: string[];
  /** ordered list of fields */
  fields: FieldDef[];
}

/** Hard-coded case manifest. This is the authoritative source-of-truth for what
 *  case types EICN supports. It matches the Checklist sections.
 *  Adding a new case = add an entry here + corresponding parser rule below. */
const CASE_MANIFEST: { id: string; name: string; section_re: RegExp; primary_articles: string[] }[] = [
  {
    id: "effective_publication",
    name: "Effective Publication Check",
    section_re: /^# 1\. INPUTS FOR DECIDING EFFECTIVE PUBLICATION/m,
    primary_articles: ["Art. 29", "Art. 30", "Art. 31", "Art. 34"],
  },
  {
    id: "valid_publication",
    name: "Valid Publication Check (new taxon, genus or below)",
    section_re: /^### 2\.1\.2 Inputs specific to names of new taxa/m,
    primary_articles: ["Art. 32", "Art. 36", "Art. 37", "Art. 38", "Art. 39", "Art. 40"],
  },
  {
    id: "new_combination",
    name: "New Combination / Replacement Name (comb. nov.)",
    section_re: /^### 2\.1\.3 Inputs specific to new combinations/m,
    primary_articles: ["Art. 7", "Art. 41"],
  },
  {
    id: "subordinate_name",
    name: "Subordinate Name (below genus)",
    section_re: /^### 2\.1\.4 Inputs specific to subordinate names/m,
    primary_articles: ["Art. 35"],
  },
  {
    id: "fungal_name",
    name: "Fungal Name (post-2013 registration)",
    section_re: /^### 2\.1\.5 Group-specific inputs/m,
    primary_articles: ["Art. F.5", "Art. 40"],
  },
  {
    id: "author_citation",
    name: "Author Citation Check",
    section_re: /^# 7\. INPUTS FOR CITING AUTHORS OF NAMES/m,
    primary_articles: ["Art. 46", "Art. 50"],
  },
];

// --- markdown table extraction ----------------------------------------------

/** Extract { id, description } rows from the next markdown table after `start`. */
function extractTable(md: string, start: number, end: number): { id: string; description: string }[] {
  const slice = md.slice(start, end);
  const lines = slice.split("\n");
  const rows: { id: string; description: string }[] = [];
  let inTable = false;
  for (const line of lines) {
    if (/^\|[\s\-:]+\|/.test(line)) { inTable = true; continue; }
    if (!inTable) continue;
    if (!line.trim().startsWith("|")) {
      if (rows.length > 0) break;   // table ended
      continue;
    }
    const cells = line.split("|").map(s => s.trim()).filter((_, i, arr) => i > 0 && i < arr.length - 1);
    if (cells.length < 2) continue;
    const id = cells[0]!.replace(/\*\*/g, "").trim();
    const desc = cells[1]!.replace(/\*\*/g, "").trim();
    // skip header row
    if (/^#$/.test(id) || /^input$/i.test(desc)) continue;
    if (!id || !desc) continue;
    rows.push({ id, description: desc });
  }
  return rows;
}

function fieldDescToLabel(desc: string): string {
  // Take the first clause before the first em-dash or comma
  const trimmed = desc.replace(/\*\*/g, "").trim();
  const cutAt = Math.min(
    trimmed.indexOf(" — ") > 0 ? trimmed.indexOf(" — ") : Infinity,
    trimmed.indexOf(",") > 0 ? trimmed.indexOf(",") : Infinity,
    trimmed.indexOf(":") > 0 ? trimmed.indexOf(":") : Infinity,
    60,
  );
  return trimmed.slice(0, cutAt).trim();
}

function inferType(desc: string): { type: FieldDef["type"]; enum?: string[] } {
  const d = desc.toLowerCase();
  // Boolean check FIRST — "Whether..." descriptions sometimes contain the word
  // "date" later in the text (e.g. "...page, date") which would otherwise
  // trigger the date check and mis-type the field (e.g. V14).
  if (/^whether\b/i.test(desc.trim())) return { type: "boolean" };
  if (/\bdate\b|^date\b|day-month-year|when published/.test(d)) return { type: "date" };
  if (/medium of distribution/.test(d)) {
    return { type: "enum", enum: ["printed paper", "online pdf", "online html", "microfilm", "cd_dvd", "handwritten", "exsiccatum_label", "other"] };
  }
  if (/recipient class/.test(d)) {
    return { type: "enum", enum: ["public", "scientific_institutions_with_libraries", "private", "unknown"] };
  }
  if (/rank of the taxon/.test(d)) {
    return { type: "enum", enum: ["explicit", "termination_implied", "ambiguous"] };
  }
  if (/language of/.test(d)) {
    return { type: "enum", enum: ["latin", "english", "other"] };
  }
  return { type: "string" };
}

// --- universal field hard-coding (always required) -------------------------

const UNIVERSAL_FIELDS: FieldDef[] = [
  { id: "A1", label: "Exact name in question", description: "Full name including author string and any infraspecific rank.", required: true, type: "string" },
  { id: "A2", label: "Taxonomic group", description: "alga / fungus / vascular plant / bryophyte / fossil / hybrid / cultivated organism", required: true, type: "enum",
    enum: ["alga", "fungus", "vascular_plant", "bryophyte", "fossil", "hybrid", "cultivated_organism"] },
  { id: "A3", label: "Protologue text", description: "Full bibliographic citation AND the actual text/image of the publication where the name first appeared.", required: true, type: "string" },
  { id: "A4", label: "Effective publication date", description: "Day-month-year if available; YYYY-MM-DD format.", required: true, type: "date" },
  { id: "A5", label: "Specific question", description: "What is being asked: valid? legitimate? correct name? typification?", required: true, type: "string" },
];

// --- main -------------------------------------------------------------------

function buildSchemaForCase(caseDef: CaseDef): object {
  const properties: Record<string, object> = {};
  const required: string[] = [];
  for (const f of caseDef.fields) {
    let prop: Record<string, unknown>;
    switch (f.type) {
      case "boolean": prop = { type: "boolean", description: f.description }; break;
      case "date":    prop = { type: "string", format: "date", description: f.description }; break;
      case "enum":    prop = { type: "string", enum: f.enum, description: f.description }; break;
      default:        prop = { type: "string", minLength: 1, description: f.description };
    }
    (prop as any).title = f.label;
    properties[f.id] = prop;
    if (f.required) required.push(f.id);
  }
  return {
    // NOTE: $schema and $id deliberately omitted — they trigger Ajv JIT compilation
    // inside the CF Workers V8 isolate. Our hand-rolled validator does not need them.
    title: caseDef.name,
    type: "object",
    additionalProperties: false,
    properties,
    required,
    "x-eicn-case-id": caseDef.id,
    "x-eicn-primary-articles": caseDef.primary_articles,
  };
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const md = readFileSync(CHECKLIST_PATH, "utf-8");

  const cases: CaseDef[] = [];

  for (const cm of CASE_MANIFEST) {
    const m = cm.section_re.exec(md);
    if (!m) {
      console.warn(`[schemas] Section not found for ${cm.id} (regex: ${cm.section_re}). Skipping.`);
      continue;
    }
    // Find the next TOP-LEVEL section header (# ...) to bound the table extraction.
    // We deliberately do NOT bound on ## or ### so the section's table can live in
    // a deeper subsection (e.g. "## 1.1 Minimum required inputs" under "# 1.").
    const startIdx = m.index + m[0].length;
    const nextHeaderMatch = /^# [^#]/m.exec(md.slice(startIdx + 1));
    const endIdx = nextHeaderMatch ? startIdx + 1 + nextHeaderMatch.index : md.length;

    const rows = extractTable(md, startIdx, endIdx);
    const fields: FieldDef[] = rows.map(r => {
      const { type, enum: en } = inferType(r.description);
      return {
        id: r.id.replace(/[\s|]/g, ""),
        label: fieldDescToLabel(r.description),
        description: r.description,
        required: true,        // these tables list MINIMUM required inputs
        type,
        ...(en ? { enum: en } : {}),
      };
    });

    const caseDef: CaseDef = {
      id: cm.id,
      name: cm.name,
      primary_articles: cm.primary_articles,
      fields: [...UNIVERSAL_FIELDS, ...fields],
    };
    cases.push(caseDef);

    const schema = buildSchemaForCase(caseDef);
    writeFileSync(join(OUT_DIR, `case-${cm.id}.json`), JSON.stringify(schema, null, 2));
    console.log(`[schemas] ${cm.id}: ${fields.length} case-specific + ${UNIVERSAL_FIELDS.length} universal = ${caseDef.fields.length} fields`);
  }

  // Universal-only schema (used when user is just exploring)
  writeFileSync(
    join(OUT_DIR, "universal.json"),
    JSON.stringify(buildSchemaForCase({
      id: "universal_only",
      name: "Universal Inputs Only",
      primary_articles: [],
      fields: UNIVERSAL_FIELDS,
    }), null, 2),
  );

  // Case index for the API
  const caseIndex: Record<string, { id: string; name: string; primary_articles: string[]; field_count: number }> = {};
  for (const c of cases) {
    caseIndex[c.id] = { id: c.id, name: c.name, primary_articles: c.primary_articles, field_count: c.fields.length };
  }
  writeFileSync(join(OUT_DIR, "case-index.json"), JSON.stringify(caseIndex, null, 2));
  console.log(`[schemas] Wrote ${cases.length} case schemas + universal + case-index to ${OUT_DIR}`);
}

main();
