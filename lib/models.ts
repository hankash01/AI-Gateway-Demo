// Zero-cost models on Vercel AI Gateway, each from a different company.
// All three list "Free" for input and output on the AI Gateway model pages
// (checked December 2026), so they never use up AI Gateway credits.
// Free endpoints may log prompts for model improvement: don't send anything sensitive.
export const MODELS = [
  {
    id: 'nvidia/nemotron-3.5-lightning-free',
    label: 'Nemotron 3.5 Lightning',
    company: 'NVIDIA',
  },
  {
    id: 'recursive/flint-v1.1',
    label: 'Flint v1.1',
    company: 'Recursive',
  },
  {
    id: 'reflection/beam-contributor',
    label: 'Beam Contributor',
    company: 'Reflection',
  },
] as const;

export type ModelId = (typeof MODELS)[number]['id'];

export const MODEL_IDS: readonly string[] = MODELS.map((m) => m.id);

// "default" means no sort option is sent, so the gateway uses its own
// uptime/latency-based ordering.
export const SORT_OPTIONS = [
  { value: 'default', label: 'Default', hint: 'Gateway picks by uptime and latency' },
  { value: 'cost', label: 'Cost', hint: 'Cheapest provider first' },
  { value: 'ttft', label: 'Fastest first response', hint: 'Lowest time to first token' },
] as const;

export type SortValue = (typeof SORT_OPTIONS)[number]['value'];
