# AI Gateway Routing Demo

A one-page Next.js app that shows what [Vercel AI Gateway](https://vercel.com/docs/ai-gateway) does with a request: which model and provider actually served it, every routing attempt (including failures), latency, tokens and cost.

## What it demonstrates

| Feature | How it shows up |
| --- | --- |
| **One model string, many providers** | The AI SDK is called with plain `creator/model` strings such as `nvidia/nemotron-3.5-lightning-free`. No provider SDKs and no provider keys. |
| **Keyless auth (OIDC)** | There is no API key anywhere. On Vercel, the AI SDK sends the project's OIDC token to the gateway automatically. |
| **Provider sort** | A toggle sets `providerOptions.gateway.sort` to `cost` or `ttft` (fastest first response), or leaves it unset for the gateway's default uptime/latency routing. |
| **Model fallback** | The "Backup model" dropdown sets `providerOptions.gateway.models: [backup]`. If the primary model fails (for example a free-tier 429), the gateway retries on the backup. |
| **Observability** | After each answer, the app reads `providerMetadata.gateway` and shows `routing.finalProvider`, `routing.modelAttempts[].providerAttempts[]` (success, error, status, timing), `routing.sort`, `cost`, `marketCost` and `generationId`. |

The interesting code is in [`app/api/generate/route.ts`](app/api/generate/route.ts):

```ts
const result = await generateText({
  model,                                   // e.g. 'recursive/flint-v1.1'
  prompt,
  providerOptions: {
    gateway: {
      sort: 'ttft',                        // or 'cost'; omitted for default
      models: ['nvidia/nemotron-3.5-lightning-free'], // fallback chain
    },
  },
});

const gateway = result.providerMetadata?.gateway;
gateway.routing.finalProvider;   // provider that served it
gateway.routing.modelAttempts;   // every model and provider tried
gateway.cost;                    // what this request cost
```

## Models

Only zero-cost models are offered, one each from three companies. Their AI Gateway pages list them as free for both input and output, so they don't use up credits:

- `nvidia/nemotron-3.5-lightning-free` (NVIDIA)
- `recursive/flint-v1.1` (Recursive)
- `reflection/beam-contributor` (Reflection)

The API route rejects any other model ID, so a public deployment can't be used to call paid models.

Notes:
- **Free endpoints may log prompts** to improve the provider's models, so don't send anything sensitive.
- **These are reasoning models.** Their hidden "thinking" tokens count against the output limit, so the route sets `reasoning: 'low'` and `maxOutputTokens: 4096`. If a reply is still empty, the page shows the finish reason and how many tokens went to reasoning.
- **Free-tier requests are rate limited.** A `429` is a good chance to show the fallback working.
- **Each of these models is served by one provider**, so `sort` has nothing to reorder. The app still shows the `routing.sort` metadata, and says when there's only one provider. To see sorting change the provider, add a model served by several providers to `lib/models.ts`. Those models aren't free, so they use credits.
- Free model availability changes. Check the [model list](https://vercel.com/ai-gateway/models) and edit `lib/models.ts` if a model is retired.

## Deploy (no terminal needed)

1. In the Vercel dashboard, choose **Add New… → Project**.
2. Import the `ai-gateway-demo` GitHub repository. Vercel detects Next.js, so keep the default settings.
3. **Don't add any environment variables.** In particular, don't set `AI_GATEWAY_API_KEY`: when it's set, the SDK uses it instead of OIDC.
4. Click **Deploy** and open the URL.

The first request starts your team's free AI Gateway credits if they haven't started already. On a Hobby account with no purchased credits, there's no payment method for the gateway to charge.

## Run locally (optional)

OIDC tokens only exist on Vercel, so local runs need the Vercel CLI:

```bash
npm install
npx vercel link
npx vercel env pull   # writes a VERCEL_OIDC_TOKEN valid for 12 hours
npm run dev
```

## Stack

Next.js 16 (App Router) · AI SDK 7 · Vercel AI Gateway
