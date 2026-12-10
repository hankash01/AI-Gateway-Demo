// Shape of providerMetadata.gateway, per the AI Gateway docs:
// https://vercel.com/docs/ai-gateway/models-and-providers/provider-filtering-and-ordering#provider-metadata-output
export type ProviderAttempt = {
  provider: string;
  credentialType?: string;
  success: boolean;
  error?: string;
  statusCode?: number;
  startTime?: number;
  endTime?: number;
};

export type ModelAttempt = {
  canonicalSlug: string;
  success: boolean;
  providerAttemptCount?: number;
  providerAttempts?: ProviderAttempt[];
};

export type GatewayMetadata = {
  routing?: {
    originalModelId?: string;
    resolvedProvider?: string;
    finalProvider?: string;
    fallbacksAvailable?: string[];
    canonicalSlug?: string;
    modelAttemptCount?: number;
    modelAttempts?: ModelAttempt[];
    totalProviderAttemptCount?: number;
    sort?: {
      option: string;
      executionOrder?: string[];
      metrics?: Record<string, number | null>;
      deprioritizedProviders?: string[];
    };
  };
  cost?: string;
  marketCost?: string;
  generationId?: string;
};

export type RunRequest = {
  prompt: string;
  model: string;
  sort?: 'default' | 'cost' | 'ttft';
  fallback?: string;
  chaos?: boolean;
};

export type RequestSummary = {
  model: string;
  reasoning: string;
  maxOutputTokens: number;
  providerOptions: { gateway: Record<string, unknown> };
};

export type RunResult = {
  text: string;
  requested: RequestSummary;
  servedModel: string | null;
  servedProvider: string | null;
  latencyMs: number;
  firstTokenMs: number | null;
  finishReason?: string;
  usage: {
    inputTokens?: number;
    outputTokens?: number;
    reasoningTokens?: number;
    totalTokens?: number;
  };
  gateway: GatewayMetadata | null;
};

// Events streamed from /api/generate as newline-delimited JSON.
export type StreamEvent =
  | { type: 'start'; requested: RequestSummary }
  | { type: 'thinking'; ms: number }
  | { type: 'first-token'; ms: number }
  | { type: 'text'; delta: string }
  | { type: 'done'; result: RunResult }
  | { type: 'error'; error: string; latencyMs?: number; requested?: RequestSummary };
