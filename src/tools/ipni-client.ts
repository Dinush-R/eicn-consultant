/**
 * src/tools/ipni-client.ts
 *
 * Wrapper around Kew's IPNI beta API (https://beta.ipni.org/api/1).
 *
 * Important: per https://www.ipni.org/about (May 2026 version): "Currently there
 * is no publicly available API. A beta version is being trialled right now and
 * we are working towards providing this in the next 12 months."  So this is an
 * unsupported endpoint — we handle 5xx, network errors, and rate-limits (HTTP 249
 * per pykew convention) gracefully and the pipeline degrades to verdict-only when
 * IPNI is unreachable.
 */

import type { IpniMatch, Env } from "../types";

const TIMEOUT_MS = 8000;

async function fetchWithTimeout(url: string, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const composed = signal
    ? AbortSignal.any([signal, controller.signal])
    : controller.signal;
  try {
    return await fetch(url, { signal: composed, headers: { "Accept": "application/json", "User-Agent": "EICN-Consultant/0.1 (Madrid-Code-Auditor)" } });
  } finally {
    clearTimeout(timeout);
  }
}

export interface IpniSearchOptions {
  taxon_name: string;
  /** Optional rank filter ("species", "genus", etc.) */
  rank?: string;
  /** Optional limit on matches */
  limit?: number;
  signal?: AbortSignal;
}

/**
 * Search IPNI for a taxon name. Returns up to `limit` matches.
 *
 * Returns null if IPNI is unreachable; caller treats this as "corroboration
 * unavailable" rather than a verdict failure.
 */
export async function searchIpni(env: Env, opts: IpniSearchOptions): Promise<IpniMatch[] | null> {
  const limit = opts.limit ?? 5;
  // IPNI beta `/search` endpoint — accepts ?q=&perPage=&page= (mirrors pykew).
  const params = new URLSearchParams({
    q: opts.taxon_name,
    perPage: String(limit),
  });
  const url = `${env.IPNI_BASE_URL}/search?${params}`;

  try {
    const res = await fetchWithTimeout(url, opts.signal);
    if (res.status === 249 || res.status === 429) {
      // Rate limit — pykew convention is to wait 5s; here we just give up
      return null;
    }
    if (!res.ok) {
      return null;
    }
    const data = await res.json() as { results?: any[]; totalResults?: number };
    if (!data.results) return [];

    return data.results.slice(0, limit).map(r => ({
      fqId: r.fqId ?? r.id ?? "",
      name: r.name ?? "",
      authors: r.authors ?? r.authorTeam ?? "",
      publishingAuthor: r.publishingAuthor,
      rank: r.rank,
      family: r.family,
      publication: r.publication,
      publicationYear: r.publicationYear,
      inPowo: r.inPowo,
      remarks: r.publicationYearNote,
    }));
  } catch (e) {
    // Network error, timeout, abort — degrade to null
    return null;
  }
}
