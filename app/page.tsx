'use client';

import { useState } from 'react';
import { MODELS, SORT_OPTIONS, type SortValue } from '@/lib/models';
import type { GenerateResponse, ModelAttempt } from '@/lib/types';

const NO_FALLBACK = '';

export default function Home() {
  const [prompt, setPrompt] = useState('Explain what an AI gateway does in two sentences.');
  const [model, setModel] = useState<string>(MODELS[0].id);
  const [fallback, setFallback] = useState<string>(NO_FALLBACK);
  const [sort, setSort] = useState<SortValue>('default');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GenerateResponse | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, model, sort, fallback: fallback || undefined }),
      });
      setResult((await res.json()) as GenerateResponse);
    } catch (err) {
      setResult({ ok: false, error: err instanceof Error ? err.message : 'Request failed' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <h1>AI Gateway Routing Demo</h1>
      <p className="sub">
        One prompt, one model string. AI Gateway chooses the provider, applies your sort and fallback
        rules, and reports back exactly what happened.
      </p>

      <form className="card" onSubmit={run}>
        <label htmlFor="prompt">Prompt</label>
        <textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={4000} />

        <div className="grid">
          <div>
            <label htmlFor="model">Model</label>
            <select id="model" value={model} onChange={(e) => setModel(e.target.value)}>
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.company}: {m.label}
                </option>
              ))}
            </select>
            <div className="hint"><code>{model}</code></div>
          </div>

          <div>
            <label htmlFor="fallback">Backup model (optional)</label>
            <select id="fallback" value={fallback} onChange={(e) => setFallback(e.target.value)}>
              <option value={NO_FALLBACK}>None</option>
              {MODELS.filter((m) => m.id !== model).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.company}: {m.label}
                </option>
              ))}
            </select>
            <div className="hint">Sets <code>providerOptions.gateway.models</code></div>
          </div>
        </div>

        <div style={{ marginTop: 16 }}>
          <label id="sort-label">Provider sort</label>
          <div className="segmented" role="group" aria-labelledby="sort-label">
            {SORT_OPTIONS.map((o) => (
              <button key={o.value} type="button" aria-pressed={sort === o.value} onClick={() => setSort(o.value)} title={o.hint}>
                {o.label}
              </button>
            ))}
          </div>
          <div className="hint">{SORT_OPTIONS.find((o) => o.value === sort)?.hint}</div>
        </div>

        <div className="row">
          <span className="hint">Free models only. Don&apos;t send anything sensitive: free endpoints may log prompts.</span>
          <button className="primary" type="submit" disabled={loading || !prompt.trim()}>
            {loading ? 'Routing…' : 'Send'}
          </button>
        </div>
      </form>

      {result && !result.ok && (
        <div className="card error">
          <strong>Request failed.</strong> {result.error}
          {result.latencyMs != null && <div className="hint">after {fmtMs(result.latencyMs)}</div>}
        </div>
      )}

      {result && result.ok && <Result r={result} />}

      <footer>
        Built with Next.js, the AI SDK and{' '}
        <a href="https://vercel.com/docs/ai-gateway" target="_blank" rel="noreferrer">Vercel AI Gateway</a>.
        Authenticated with OIDC, no API key.
      </footer>
    </main>
  );
}

function Result({ r }: { r: Extract<GenerateResponse, { ok: true }> }) {
  const routing = r.gateway?.routing;
  const attempts = routing?.modelAttempts ?? [];
  const fellBack = r.servedModel != null && r.servedModel !== r.requested.model;
  const failedProviderAttempts = attempts.flatMap((a) => a.providerAttempts ?? []).filter((p) => !p.success).length;

  return (
    <>
      <div className="card">
        <h2>Answer</h2>
        {r.text ? (
          <div className="answer">{r.text}</div>
        ) : (
          <div className="muted">
            {r.finishReason === 'length'
              ? `No answer: the model used its whole ${fmtNum(r.requested.maxOutputTokens)}-token output budget${r.usage.reasoningTokens ? ` (${fmtNum(r.usage.reasoningTokens)} on reasoning)` : ''} before it started answering. Try a simpler prompt or send it again.`
              : `Empty response (finish reason: ${r.finishReason ?? 'unknown'}).`}
          </div>
        )}
        {r.text && r.finishReason === 'length' && (
          <div className="hint">Cut off: the answer hit the output token limit.</div>
        )}
      </div>

      <div className="card">
        <h2>What the gateway did</h2>
        <div className="stats">
          <Stat k="Served by model" v={r.servedModel ?? 'unknown'} s={fellBack ? 'Fell back from ' + r.requested.model : 'Requested model'} />
          <Stat k="Provider" v={r.servedProvider ?? 'unknown'} s={routing?.resolvedProvider && routing.resolvedProvider !== r.servedProvider ? 'First choice: ' + routing.resolvedProvider : 'routing.finalProvider'} />
          <Stat k="Latency" v={fmtMs(r.latencyMs)} s="Round trip, measured on the server" />
          <Stat
            k="Tokens"
            v={fmtNum(r.usage.totalTokens)}
            s={`${fmtNum(r.usage.inputTokens)} in / ${fmtNum(r.usage.outputTokens)} out` +
              (r.usage.reasoningTokens ? ` (${fmtNum(r.usage.reasoningTokens)} reasoning)` : '')}
          />
          <Stat k="Cost" v={fmtCost(r.gateway?.cost)} s={'Market: ' + fmtCost(r.gateway?.marketCost)} />
          <Stat
            k="Attempts"
            v={`${routing?.modelAttemptCount ?? attempts.length} model / ${routing?.totalProviderAttemptCount ?? '—'} provider`}
            s={failedProviderAttempts ? `${failedProviderAttempts} failed` : 'No failures'}
          />
        </div>

        <h3>Routing attempts</h3>
        {attempts.length === 0 && <div className="muted">No attempt data in the response metadata.</div>}
        {attempts.map((a, i) => (
          <AttemptCard key={i} a={a} index={i} />
        ))}

        {routing?.sort && (
          <>
            <h3>Sort: {routing.sort.option}</h3>
            <div className="hint" style={{ marginTop: 0 }}>
              Execution order: <code>{(routing.sort.executionOrder ?? []).join(' → ') || '—'}</code>
            </div>
            {routing.sort.metrics && (
              <div className="hint">
                Metrics:{' '}
                {Object.entries(routing.sort.metrics).map(([p, m]) => (
                  <code key={p} style={{ marginRight: 10 }}>{p}: {m ?? 'n/a'}</code>
                ))}
              </div>
            )}
            {(routing.sort.executionOrder?.length ?? 0) <= 1 && (
              <div className="hint">Only one provider serves this model, so sorting has nothing to reorder.</div>
            )}
          </>
        )}

        {routing?.fallbacksAvailable && routing.fallbacksAvailable.length > 0 && (
          <div className="hint">Other providers available: <code>{routing.fallbacksAvailable.join(', ')}</code></div>
        )}
        {r.gateway?.generationId && <div className="hint">Generation ID: <code>{r.gateway.generationId}</code></div>}

        <details>
          <summary>Request sent</summary>
          <pre>{JSON.stringify(r.requested, null, 2)}</pre>
        </details>
        <details>
          <summary>Raw providerMetadata.gateway</summary>
          <pre>{JSON.stringify(r.gateway, null, 2)}</pre>
        </details>
      </div>
    </>
  );
}

function AttemptCard({ a, index }: { a: ModelAttempt; index: number }) {
  return (
    <div className="attempt">
      <div className="attempt-head">
        <span className="muted">#{index + 1}</span>
        <span>{a.canonicalSlug}</span>
        <span className={'pill ' + (a.success ? 'ok' : 'fail')}>{a.success ? 'served' : 'failed'}</span>
      </div>
      <ul className="provider-attempts">
        {(a.providerAttempts ?? []).map((p, j) => (
          <li key={j}>
            <span className={'pill ' + (p.success ? 'ok' : 'fail')}>{p.success ? 'ok' : 'error'}</span>
            <code>{p.provider}</code>
            {p.credentialType && <span className="muted">{p.credentialType} key</span>}
            {p.startTime != null && p.endTime != null && <span className="muted">{fmtMs(p.endTime - p.startTime)}</span>}
            {p.statusCode != null && <span className="muted">HTTP {p.statusCode}</span>}
            {p.error && <span className="err">{p.error}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stat({ k, v, s }: { k: string; v: string; s?: string }) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {s && <div className="s">{s}</div>}
    </div>
  );
}

function fmtMs(ms: number) {
  return ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms';
}
function fmtNum(n?: number) {
  return n == null ? '—' : n.toLocaleString();
}
function fmtCost(c?: string) {
  if (c == null) return '—';
  const n = Number(c);
  if (Number.isNaN(n)) return c;
  return n === 0 ? '$0.00' : '$' + n.toFixed(6);
}
