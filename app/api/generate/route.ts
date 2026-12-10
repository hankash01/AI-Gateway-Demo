import { streamText } from 'ai';
import { MAX_OUTPUT_TOKENS, MODEL_BY_ID } from '@/lib/models';
import type { GatewayMetadata, RequestSummary, RunRequest, StreamEvent } from '@/lib/types';

// Free-tier models can be slow; give the function room.
export const maxDuration = 60;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Partial<RunRequest>;
  const prompt = (body.prompt ?? '').trim();
  const model = MODEL_BY_ID.get(body.model ?? '');

  if (!prompt) return Response.json({ error: 'Enter a prompt.' }, { status: 400 });
  if (prompt.length > 4000) return Response.json({ error: 'Prompt is too long (4,000 characters max).' }, { status: 400 });
  // Only allow-listed models can be called, so nobody can use this deployment
  // to run up costs on an expensive model.
  if (!model) return Response.json({ error: 'Unknown model.' }, { status: 400 });

  const backup = body.fallback && body.fallback !== model.id ? MODEL_BY_ID.get(body.fallback) : undefined;

  // Everything AI Gateway-specific lives under providerOptions.gateway.
  const gateway: Record<string, unknown> = {};
  if (body.sort === 'cost' || body.sort === 'ttft') gateway.sort = body.sort;
  if (backup) gateway.models = [backup.id];

  if (body.chaos) {
    // Chaos mode: restrict routing to the backup model's providers. None of them
    // serve the primary model, so the primary has nowhere to run and the
    // gateway has to fall back to the backup.
    if (!backup) return Response.json({ error: 'Chaos mode needs a backup model.' }, { status: 400 });
    const only = backup.providers.filter((p) => !model.providers.includes(p));
    if (only.length === 0) {
      return Response.json({ error: 'Pick a backup model served by different providers than the primary.' }, { status: 400 });
    }
    gateway.only = only;
  }

  // These are reasoning models: hidden "thinking" tokens count against the
  // output cap. Low effort keeps answers quick and leaves room for the answer.
  const requested: RequestSummary = {
    model: model.id,
    reasoning: 'low',
    maxOutputTokens: Math.max(MAX_OUTPUT_TOKENS[model.tier], backup ? MAX_OUTPUT_TOKENS[backup.tier] : 0),
    providerOptions: { gateway },
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      const started = Date.now();
      let firstTokenMs: number | null = null;
      let sentThinking = false;
      let text = '';

      send({ type: 'start', requested });
      try {
        // A plain "creator/model" string routes through AI Gateway. There's no API
        // key: on Vercel the AI SDK authenticates with the project's OIDC token.
        const result = streamText({
          model: model.id,
          prompt,
          reasoning: 'low',
          maxOutputTokens: requested.maxOutputTokens,
          maxRetries: 0, // let the gateway's own routing and fallback do the retrying
          providerOptions: requested.providerOptions as never,
          abortSignal: req.signal,
        });

        for await (const part of result.fullStream) {
          if (part.type === 'reasoning-delta' && !sentThinking) {
            sentThinking = true;
            send({ type: 'thinking', ms: Date.now() - started });
          } else if (part.type === 'text-delta') {
            if (firstTokenMs === null) {
              firstTokenMs = Date.now() - started;
              send({ type: 'first-token', ms: firstTokenMs });
            }
            text += part.text;
            send({ type: 'text', delta: part.text });
          } else if (part.type === 'error') {
            throw part.error;
          }
        }

        const [metadata, usage, finishReason] = await Promise.all([
          result.providerMetadata,
          result.usage,
          result.finishReason,
        ]);
        const gw = (metadata?.gateway ?? null) as GatewayMetadata | null;
        const winner = [...(gw?.routing?.modelAttempts ?? [])].reverse().find((a) => a.success);

        send({
          type: 'done',
          result: {
            text,
            requested,
            servedModel: winner?.canonicalSlug ?? gw?.routing?.canonicalSlug ?? null,
            servedProvider: gw?.routing?.finalProvider ?? null,
            latencyMs: Date.now() - started,
            firstTokenMs,
            finishReason,
            usage: {
              inputTokens: usage?.inputTokens,
              outputTokens: usage?.outputTokens,
              reasoningTokens: usage?.outputTokenDetails?.reasoningTokens,
              totalTokens: usage?.totalTokens,
            },
            gateway: gw,
          },
        });
      } catch (err) {
        send({ type: 'error', error: describeError(err), latencyMs: Date.now() - started, requested });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function describeError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (/unauthenticated|oidc|api key/i.test(message)) {
    return message + ' (Running locally? OIDC only works on a Vercel deployment, or after `vercel env pull`.)';
  }
  if (/429|rate limit/i.test(message)) {
    return message + ' (Free-tier models are rate limited. Wait a moment, or add a backup model.)';
  }
  if (/credit|balance|insufficient|402/i.test(message)) {
    return message + ' (Your free AI Gateway credits may be used up for this period. Free models still work.)';
  }
  return message;
}
