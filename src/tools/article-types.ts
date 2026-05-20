/**
 * src/tools/article-types.ts
 *
 * Type definitions for the parsed corpus, shared by tools and pipeline.
 * Matches the output shape of scripts/build-corpus.ts.
 */

export interface DateThreshold {
  direction: "on_or_after" | "before";
  date: string;
  clause: string;
}

export interface Paragraph {
  id: string;
  text: string;
}

export interface Example {
  id: string;
  text: string;
}

export interface Note {
  id: string;
  text: string;
}

export interface Article {
  id: string;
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
