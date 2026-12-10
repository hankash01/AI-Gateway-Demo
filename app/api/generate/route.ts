import { generateText } from 'ai';
import { MODEL_IDS } from '@/lib/models';
import type { GatewayMetadata, GenerateResponse } from '@/lib/types';

// Free-tier models can be slow; give the function room.
export const maxDuration = 60;

type Body = {
  prompt?: string;
  model?: string;
  sort?: 'default' | 'cost' | 'ttft';
  fallback?: string;
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const prompt = (body.prompt ?? '').trim();
  const model = body.model ?? '';

  if (!prompt) return json({ ok: false, error: 'Enter a prompt.' }, 400);
  if (prompt.length > 4000) return json({ ok: false, error: 'Prompt is too long (4,000 characters max).' }, 400);
  // Only the allow-listed free models can be called, so nobody can use this
  // deployment to run up costs on a paid model.
  if (!MODEL_IDS.includes(model)) return json({ ok: false, error: 'Unknown model.' }, 400);

  // Everything AI Gateway-specific lives under providerOptions.gateway.
  const gatewayOptions: Record<string, unknown> = {};
  if (body.sort === 'cost' || body.sort === 'ttft') gatewayOptions.sort = body.sort;
  if (body.fallback && body.fallback !== model && MODEL_IDS.includes(body.fallback)) {
    gatewayOptions.models = [body.fallback];
  }
  const providerOptions = { gateway: gatewayOptions };
  // These free models are reasoning models: they "think" before answering, and
  // those hidden tokens count against maxOutputTokens. Low effort keeps answers
  // fast, and the higher cap leaves room for the visible answer.
  const settings = { reasoning: 'low' as const, maxOutputTokens: 4096 };
  const requested = { model, ...settings, providerOptions };

  const started = Date.now();
  try {
    // A plain "creator/model" string routes through AI Gateway. No API key:
    // on Vercel the AI SDK authenticates with the project's OIDC token.
    const result = await generateText({
      model,
      prompt,
      ...settings,
      maxRetries: 0, // let the gateway's own routing/fallback do the retrying
      providerOptions: providerOptions as never,
    });
    const latencyMs = Date.now() - started;

    const gateway = (result.providerMetadata?.gateway ?? null) as GatewayMetadata | null;
    const attempts = gateway?.routing?.modelAttempts ?? [];
    const winner = [...attempts].reverse().find((a) => a.success);

    return json({
      ok: true,
      text: result.text,
      requested,
      servedModel: winner?.canonicalSlug ?? gateway?.routing?.canonicalSlug ?? result.response?.modelId ?? null,
      servedProvider: gateway?.routing?.finalProvider ?? null,
      latencyMs,
      finishReason: result.finishReason,
      usage: {
        inputTokens: result.usage?.inputTokens,
        outputTokens: result.usage?.outputTokens,
        reasoningTokens: result.usage?.outputTokenDetails?.reasoningTokens,
        totalTokens: result.usage?.totalTokens,
      },
      gateway,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const hint = /auth|oidc|api key/i.test(message)
      ? ' (Running locally? OIDC only works on a Vercel deployment, or after `vercel env pull`.)'
      : /429|rate/i.test(message)
        ? ' (Free-tier models are rate limited; wait a moment and retry, or add a backup model.)'
        : '';
    return json({ ok: false, error: message + hint, latencyMs: Date.now() - started, requested }, 502);
  }
}

function json(data: GenerateResponse, status = 200) {
  return Response.json(data, { status });
}
