/**
 * src/tools/llm.ts
 *
 * DeepSeek client. Two functions:
 *   chatJSON()    — typed JSON output via response_format
 *   chatText()    — plain text output (used for the search-query rewriter)
 *
 * Both use temperature 0 by default for institutional reproducibility (best-effort;
 * see README "Caveats" — LLMs are not byte-deterministic).
 *
 * DeepSeek API is OpenAI-compatible:
 *   - base URL: https://api.deepseek.com/v1
 *   - models:   "deepseek-chat" (general; current V3.2),
 *               "deepseek-reasoner" (reasoning; current V4-Pro)
 */

import type { Env } from "../types";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatJSONOptions {
  /** which model: defaults to env.DEEPSEEK_MODEL ("deepseek-chat") */
  model?: string;
  /** system prompt */
  system?: string;
  /** ordered conversation turns */
  messages: ChatMessage[];
  /** for reproducibility */
  temperature?: number;
  /** maximum output tokens */
  max_tokens?: number;
  /** json_object response format */
  response_format?: { type: "json_object" };
}

interface DeepSeekResponse {
  id: string;
  model: string;
  system_fingerprint?: string;
  choices: { message: { content: string }; finish_reason: string }[];
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
}

async function deepseekCall(env: Env, body: object): Promise<DeepSeekResponse> {
  const res = await fetch(`${env.DEEPSEEK_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`DeepSeek ${res.status}: ${errText.slice(0, 500)}`);
  }
  return (await res.json()) as DeepSeekResponse;
}

/** Plain text completion. */
export async function chatText(env: Env, opts: ChatJSONOptions): Promise<{ text: string; model: string; fingerprint?: string }> {
  const model = opts.model ?? env.DEEPSEEK_MODEL;
  const messages: ChatMessage[] = [
    ...(opts.system ? [{ role: "system" as const, content: opts.system }] : []),
    ...opts.messages,
  ];
  const body = {
    model,
    messages,
    temperature: opts.temperature ?? 0,
    max_tokens: opts.max_tokens ?? 800,
  };
  const r = await deepseekCall(env, body);
  return {
    text: r.choices[0]?.message?.content ?? "",
    model: r.model,
    fingerprint: r.system_fingerprint,
  };
}

/** JSON-mode completion. Caller is responsible for prompting "respond only with JSON". */
export async function chatJSON<T>(env: Env, opts: ChatJSONOptions): Promise<{ data: T; model: string; fingerprint?: string }> {
  const model = opts.model ?? env.DEEPSEEK_MODEL;
  const messages: ChatMessage[] = [
    ...(opts.system ? [{ role: "system" as const, content: opts.system }] : []),
    ...opts.messages,
  ];
  const body = {
    model,
    messages,
    temperature: opts.temperature ?? 0,
    max_tokens: opts.max_tokens ?? 1200,
    response_format: { type: "json_object" },
  };
  const r = await deepseekCall(env, body);
  const raw = r.choices[0]?.message?.content ?? "{}";
  let parsed: T;
  try {
    parsed = JSON.parse(raw) as T;
  } catch (e) {
    // Defensive: try to extract JSON block from a fenced response
    const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (m) parsed = JSON.parse(m[1]!) as T;
    else throw new Error(`LLM returned non-JSON: ${raw.slice(0, 200)}`);
  }
  return { data: parsed, model: r.model, fingerprint: r.system_fingerprint };
}
