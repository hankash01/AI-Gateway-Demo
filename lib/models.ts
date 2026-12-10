// Models offered in the demo, checked against the AI Gateway catalog in December 2026.
//
// "free" models are listed as Free for input and output, so they cost nothing.
// "pro" models are paid, but your team's monthly free credits cover them
// (the "Free Credit" filter on vercel.com/ai-gateway/models).
// On a Hobby team with no purchased credits there's no card on file to charge.
//
// `providers` lists the provider slugs that serve each model. The chaos button
// uses it, and it marks which models have something for `sort` to reorder.
export type Tier = 'free' | 'pro';

export type ModelInfo = {
  id: string;
  label: string;
  company: string;
  tier: Tier;
  providers: string[];
  note?: string;
};

export const MODELS: ModelInfo[] = [
  {
    id: 'nvidia/nemotron-3.5-lightning-free',
    label: 'Nemotron 3.5 Lightning',
    company: 'NVIDIA',
    tier: 'free',
    providers: ['nvidia'],
  },
  {
    id: 'recursive/flint-v1.1',
    label: 'Flint v1.1',
    company: 'Recursive',
    tier: 'free',
    providers: ['recursive'],
  },
  {
    id: 'reflection/beam-contributor',
    label: 'Beam Contributor',
    company: 'Reflection',
    tier: 'free',
    providers: ['reflection'],
  },
  {
    id: 'amazon/ergo-1.0',
    label: 'Ergo 1.0',
    company: 'Amazon',
    tier: 'pro',
    providers: ['bedrock', 'boundless', 'inference-net', 'morph', 'pareto', 'relace', 'wafer'],
    note: '7 providers at different prices and speeds',
  },
  {
    id: 'alibaba/qwen4-35b-a3b',
    label: 'Qwen4 35B',
    company: 'Alibaba',
    tier: 'pro',
    providers: ['alibaba'],
  },
  {
    id: 'meituan/longcat-2.5',
    label: 'LongCat 2.5',
    company: 'Meituan',
    tier: 'pro',
    providers: ['meituan'],
  },
];

export const MODEL_BY_ID = new Map(MODELS.map((m) => [m.id, m]));

export const MULTI_PROVIDER_MODELS = MODELS.filter((m) => m.providers.length > 1);

// Output caps. These are reasoning models and hidden "thinking" tokens count
// toward the cap, so it can't be too small. Pro models get a lower cap to stretch credits.
export const MAX_OUTPUT_TOKENS: Record<Tier, number> = { free: 4096, pro: 2048 };

// "default" sends no sort, so the gateway uses its own uptime/latency ordering.
export const SORT_OPTIONS = [
  { value: 'default', label: 'Default', hint: 'Gateway picks by uptime and latency' },
  { value: 'cost', label: 'Cost', hint: 'Cheapest provider first' },
  { value: 'ttft', label: 'Fastest first response', hint: 'Lowest time to first token' },
] as const;

export type SortValue = (typeof SORT_OPTIONS)[number]['value'];

export function modelName(id: string) {
  const m = MODEL_BY_ID.get(id);
  return m ? `${m.company} ${m.label}` : id;
}
