/**
 * src/pipeline/gate.ts  (CF Workers-safe — no Ajv, no new Function())
 *
 * Stage A — INPUT GATE.
 *
 * Cloudflare Workers blocks new Function() / eval(), so Ajv v8's JIT compiler
 * cannot run inside a Worker. This module is a minimal JSON-Schema-draft-07
 * validator implemented with plain object iteration only.
 *
 * Supported keywords (sufficient for all schemas from build-schemas.ts):
 *   required, properties, type (string|boolean), enum, format:"date", minLength
 */

import type { CaseId, GateResult } from "../types";

interface PropSchema {
  type?: string;
  enum?: string[];
  format?: string;
  minLength?: number;
  title?: string;
  description?: string;
}

interface CaseSchema {
  title?: string;
  properties?: Record<string, PropSchema>;
  required?: string[];
  "x-eicn-primary-articles"?: string[];
}

const schemaRegistry = new Map<string, CaseSchema>();

export function registerSchema(caseId: CaseId, schema: object): void {
  schemaRegistry.set(caseId, schema as CaseSchema);
}

export function getSchema(caseId: CaseId): object | null {
  return schemaRegistry.get(caseId) ?? null;
}

export function listCases(): CaseId[] {
  return Array.from(schemaRegistry.keys()) as CaseId[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateProp(
  value: unknown,
  prop: PropSchema,
  id: string,
): { field: string; message: string } | null {
  const label = prop.title ? `${id} (${prop.title})` : id;

  if (prop.type === "boolean") {
    if (typeof value !== "boolean")
      return { field: id, message: `${label} must be true or false` };
    return null;
  }

  if (typeof value !== "string") {
    return { field: id, message: `${label} must be a string` };
  }
  if (prop.minLength !== undefined && value.length < prop.minLength)
    return { field: id, message: `${label} must not be empty` };

  if (prop.format === "date") {
    if (!ISO_DATE_RE.test(value) || isNaN(new Date(value).getTime()))
      return { field: id, message: `${label} must be YYYY-MM-DD` };
  }

  if (prop.enum && !prop.enum.includes(value))
    return { field: id, message: `${label} must be one of: ${prop.enum.join(", ")}` };

  return null;
}

function normalise(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw))
    if (!(typeof v === "string" && v.trim() === "")) out[k] = v;
  return out;
}

export function runGate(caseId: CaseId, rawInputs: Record<string, unknown>): GateResult {
  const schema = schemaRegistry.get(caseId);
  if (!schema)
    return { ok: false, errors: [{ field: "case_id", message: `Unknown case "${caseId}". Available: ${listCases().join(", ")}` }] };

  const inputs = normalise(rawInputs);
  const errors: { field: string; message: string }[] = [];
  const props = schema.properties ?? {};
  const required = new Set(schema.required ?? []);

  for (const id of required) {
    if (!(id in inputs) || inputs[id] == null)
      errors.push({ field: id, message: `Required: ${(props[id] as PropSchema | undefined)?.title ?? id}` });
  }

  for (const [id, value] of Object.entries(inputs)) {
    const prop = props[id] as PropSchema | undefined;
    if (!prop) continue;
    const err = validateProp(value, prop, id);
    if (err) errors.push(err);
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, inputs };
}
