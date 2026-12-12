import { env } from '../config/env.js';

export interface ProviderResult {
  configured: boolean;
  model: string | null;
  text: string | null;
  error: 'UNAVAILABLE' | 'FAILED' | null;
}

/** OpenAI-compatible chat completions. Absent credentials are a normal state, not an error page. */
export async function completeJson(instructions: string, payload: unknown): Promise<ProviderResult> {
  if (!env.aiConfigured || !env.AI_BASE_URL || !env.AI_API_KEY) {
    return { configured: false, model: null, text: null, error: 'UNAVAILABLE' };
  }
  const url = `${env.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(env.AI_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: JSON.stringify(payload) },
        ],
      }),
    });
    if (!response.ok) return { configured: true, model: env.AI_MODEL, text: null, error: 'FAILED' };
    const body = await response.json() as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content ?? null;
    if (!text) return { configured: true, model: env.AI_MODEL, text: null, error: 'FAILED' };
    return { configured: true, model: env.AI_MODEL, text, error: null };
  } catch {
    return { configured: true, model: env.AI_MODEL, text: null, error: 'FAILED' };
  }
}
