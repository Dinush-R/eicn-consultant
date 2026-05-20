/**
 * src/tools/date-comparator.ts
 *
 * Deterministic article-applicability checks against the ICN's date thresholds.
 * Used by Stage C (audit) BEFORE the LLM is allowed to make a date-based assertion.
 *
 * The Code has many cutoff dates:
 *   1887 (some starting points), 1908, 1935 (Latin diagnoses for plant names),
 *   1953 (Art. 41.5 full and direct reference for new combinations),
 *   1958, 1973, 1990, 2007, 2012 (electronic publication),
 *   2013 (fungal repository ID, Art. F.5.1), 2019, 2026 (fossil holotype-in-rock).
 *
 * LLMs are unreliable at date arithmetic and inequalities; tool-call this.
 */

import type { DateThreshold, Article } from "./article-types";

export interface ApplicabilityCheck {
  article_id: string;
  publication_date: string; // ISO YYYY-MM-DD
  applies: boolean;
  reason: string;
  matched_thresholds: DateThreshold[];
}

/** Returns true if dateA ≤ dateB (both ISO YYYY-MM-DD). */
function lte(dateA: string, dateB: string): boolean {
  return dateA <= dateB; // ISO format is lexicographically sortable
}

/** Returns true if dateA ≥ dateB. */
function gte(dateA: string, dateB: string): boolean {
  return dateA >= dateB;
}

/**
 * Check whether a specific Article applies to a name with given publication date.
 *
 *  - "on_or_after YYYY-MM-DD" thresholds: applies IF publication_date ≥ threshold
 *  - "before YYYY-MM-DD" thresholds:      applies IF publication_date < threshold
 *
 * If an Article has NO date thresholds, it applies universally (returns true).
 */
export function checkApplicability(
  article: Article,
  publication_date: string,
): ApplicabilityCheck {
  if (!article.date_thresholds || article.date_thresholds.length === 0) {
    return {
      article_id: article.id,
      publication_date,
      applies: true,
      reason: `${article.id} contains no date threshold; applies universally.`,
      matched_thresholds: [],
    };
  }

  const matched: DateThreshold[] = [];
  for (const t of article.date_thresholds) {
    if (t.direction === "on_or_after" && gte(publication_date, t.date)) matched.push(t);
    else if (t.direction === "before" && !gte(publication_date, t.date)) matched.push(t);
  }
  const applies = matched.length > 0;
  return {
    article_id: article.id,
    publication_date,
    applies,
    reason: applies
      ? `${article.id} applies to publications dated ${publication_date} because of: ${matched.map(t => `"${t.direction === "on_or_after" ? "on or after" : "before"} ${t.date}"`).join(", ")}`
      : `${article.id} contains date thresholds but none are satisfied by ${publication_date}.`,
    matched_thresholds: matched,
  };
}

/** Public function: takes an ISO date and a list of article IDs, returns which apply. */
export function filterApplicableArticles(
  articles: Article[],
  publication_date: string,
): { applicable: Article[]; non_applicable: Article[] } {
  const applicable: Article[] = [];
  const non_applicable: Article[] = [];
  for (const a of articles) {
    const check = checkApplicability(a, publication_date);
    if (check.applies) applicable.push(a);
    else non_applicable.push(a);
  }
  return { applicable, non_applicable };
}
