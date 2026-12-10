# AI Gateway Routing Demo

A Next.js app that makes [Vercel AI Gateway](https://vercel.com/docs/ai-gateway)'s routing visible. Every answer streams live and comes with what the gateway actually did: the model and provider that served it, every routing attempt including failures, time to first token, tokens and cost.

## Three modes

| Mode | What it shows |
| --- | --- |
| **Playground** | One request, with a backup model (`models` fallback), a provider sort toggle, and a **chaos mode** switch that makes the primary model fail on purpose so you can watch the fallback take over. |
| **Model race** | The same prompt sent to up to 4 models at once, streamed side by side with live timers. Badges mark the first to answer, the first to finish, and the cheapest. |
| **Sort showdown** | One model served by 7 providers (Amazon Ergo 1.0), requested three ways at once: no sort, `sort: 'cost'` and `sort: 'ttft'`. Each card shows which provider won, and the ranking the gateway used to pick it. |

A **spend meter** in the header adds up `providerMetadata.gateway.cost` from every response, which shows the gateway's per-request cost reporting. It's stored in your browser only.

## How it works

Everything runs through one route, [`app/api/generate/route.ts`](app/api/generate/route.ts), which calls `streamText` with a plain model string and streams events back as newline-delimited JSON:

```ts
const result = streamText({
  model: 'amazon/ergo-1.0',
  prompt,
  reasoning: 'low',
  providerOptions: {
    gateway: {
      sort: 'ttft',                       // or 'cost'; left out for default routing
      models: ['recursive/flint-v1.1'],   // fallback chain
      only: ['recursive'],                // chaos mode only (see below)
    },
  },
});

// After the stream ends:
const gateway = (await result.providerMetadata)?.gateway;
gateway.routing.finalProvider;   // provider that served it
gateway.routing.modelAttempts;   // every model and provider tried, with errors
gateway.routing.sort;            // ranking used when sort is set
gateway.cost;                    // what this request cost
```

**No API key.** On Vercel, the AI SDK sends the project's OIDC token to the gateway automatically.

**Chaos mode.** The gateway's per-provider timeouts only apply to your own provider keys (BYOK), so they can't force a failure here. Instead, chaos mode sets `only` to the backup model's providers. None of them serve the primary model, so the primary has nowhere to run and the gateway moves on to the backup. **Try it once before you demo it:** if the gateway rejects the whole request instead of falling back, the page shows its error.

## Models

| Group | Models | Cost |
| --- | --- | --- |
| **Free** | NVIDIA Nemotron 3.5 Lightning, Recursive Flint v1.1, Reflection Beam Contributor | Listed as free for input and output. They never use credits. |
| **Pro** | Amazon Ergo 1.0 (7 providers), Alibaba Qwen4 35B, Meituan LongCat 2.5 | Paid, but covered by your team's monthly free AI Gateway credits. |

- The API route only accepts these model IDs, so a public deployment can't be used to call expensive models.
- On a Hobby team with no purchased credits, there's no card on file for the gateway to charge. When the free credits run out, Pro requests fail and Free models keep working.
- Pro models are capped at 2,048 output tokens and Free models at 4,096, to stretch credits.
- **These are reasoning models.** Hidden "thinking" tokens count against the output cap, so every request sets `reasoning: 'low'`. If an answer is still empty, the page says why.
- **Free models may log prompts** to improve the provider's models, so don't send anything sensitive.
- **Free models are rate limited.** A `429` in the race or playground is a natural chance to show a fallback.
- The model list lives in [`lib/models.ts`](lib/models.ts). Catalogs change, so check the [model list](https://vercel.com/ai-gateway/models) (filter by **Free Credit**) if a model is retired.

## Deploy (no terminal needed)

1. In the Vercel dashboard, choose **Add New… → Project** and import this repository. Keep the default Next.js settings.
2. **Don't add any environment variables.** In particular, don't set `AI_GATEWAY_API_KEY`: when it's set, the SDK uses it instead of OIDC.
3. Click **Deploy**. After that, every push to `main` redeploys automatically.

## Run locally (optional)

OIDC tokens only exist on Vercel, so local runs need the Vercel CLI:

```bash
npm install
npx vercel link
npx vercel env pull   # writes a VERCEL_OIDC_TOKEN valid for 12 hours
npm run dev
```

## Stack

Next.js 16 (App Router) · AI SDK 7 (`streamText`) · Vercel AI Gateway
