'use client';

import { MODELS, modelName, SORT_OPTIONS, type SortValue } from '@/lib/models';
import { fmtCost, fmtMs, fmtNum, isRunning, useElapsed, type RunState } from '@/lib/client';
import type { ModelAttempt, RunResult } from '@/lib/types';

export function ModelSelect({
  id,
  value,
  onChange,
  exclude,
  allowNone,
  noneLabel = 'None',
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  exclude?: string;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const group = (tier: 'free' | 'pro') =>
    MODELS.filter((m) => m.tier === tier && m.id !== exclude).map((m) => (
      <option key={m.id} value={m.id}>
        {m.company}: {m.label}
        {m.providers.length > 1 ? ` (${m.providers.length} providers)` : ''}
      </option>
    ));
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {allowNone && <option value="">{noneLabel}</option>}
      <optgroup label="Free: zero cost">{group('free')}</optgroup>
      <optgroup label="Pro: uses free credits">{group('pro')}</optgroup>
    </select>
  );
}

export function TierTag({ id }: { id: string }) {
  const m = MODELS.find((x) => x.id === id);
  if (!m) return null;
  return <span className={'tag ' + m.tier}>{m.tier === 'free' ? 'Free' : 'Pro'}</span>;
}

export function SortToggle({ value, onChange }: { value: SortValue; onChange: (v: SortValue) => void }) {
  return (
    <>
      <div className="segmented" role="group" aria-label="Provider sort">
        {SORT_OPTIONS.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} title={o.hint}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="hint">{SORT_OPTIONS.find((o) => o.value === value)?.hint}</div>
    </>
  );
}

/** Live status line: a running clock, then thinking, first token, and done times. */
export function LiveClock({ s }: { s: RunState }) {
  const running = isRunning(s);
  const elapsed = useElapsed(s.startedAt, running);
  if (s.status === 'idle') return null;
  const total = s.result?.latencyMs ?? s.errorLatencyMs ?? elapsed;
  const label =
    s.status === 'waiting' ? 'Routing…' : s.status === 'thinking' ? 'Thinking…' : s.status === 'streaming' ? 'Streaming…' : s.status === 'done' ? 'Done' : 'Failed';
  return (
    <div className="clock">
      <span className={'dot ' + s.status} />
      <span className="clock-label">{label}</span>
      <span className="clock-time">{fmtMs(total)}</span>
      {s.firstTokenMs != null && <span className="muted">first token {fmtMs(s.firstTokenMs)}</span>}
    </div>
  );
}

export function AnswerText({ s }: { s: RunState }) {
  if (s.status === 'error') return <div className="error-text">{s.error}</div>;
  if (s.text) {
    return (
      <>
        <div className="answer">{s.text}</div>
        {s.result?.finishReason === 'length' && <div className="hint">Cut off: the answer hit the output token limit.</div>}
      </>
    );
  }
  if (s.status === 'done' && s.result) {
    const r = s.result;
    return (
      <div className="muted">
        {r.finishReason === 'length'
          ? `No answer: the model used its whole ${fmtNum(r.requested.maxOutputTokens)}-token budget${
              r.usage.reasoningTokens ? ` (${fmtNum(r.usage.reasoningTokens)} on reasoning)` : ''
            } before it started answering. Try a simpler prompt or send it again.`
          : `Empty response (finish reason: ${r.finishReason ?? 'unknown'}).`}
      </div>
    );
  }
  if (s.status === 'thinking') return <div className="muted">The model is reasoning before it answers…</div>;
  return <div className="muted">Waiting for the gateway…</div>;
}

export function Stat({ k, v, s }: { k: string; v: string; s?: string }) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
      {s && <div className="s">{s}</div>}
    </div>
  );
}

export function ResultStats({ r }: { r: RunResult }) {
  const routing = r.gateway?.routing;
  const attempts = routing?.modelAttempts ?? [];
  const fellBack = r.servedModel != null && r.servedModel !== r.requested.model;
  const failed = attempts.flatMap((a) => a.providerAttempts ?? []).filter((p) => !p.success).length;
  return (
    <div className="stats">
      <Stat k="Served by model" v={r.servedModel ? modelName(r.servedModel) : 'unknown'} s={fellBack ? 'Fell back from ' + modelName(r.requested.model) : 'The model you asked for'} />
      <Stat
        k="Provider"
        v={r.servedProvider ?? 'unknown'}
        s={routing?.resolvedProvider && routing.resolvedProvider !== r.servedProvider ? 'First choice: ' + routing.resolvedProvider : 'routing.finalProvider'}
      />
      <Stat k="Latency" v={fmtMs(r.latencyMs)} s={'First token ' + fmtMs(r.firstTokenMs)} />
      <Stat
        k="Tokens"
        v={fmtNum(r.usage.totalTokens)}
        s={`${fmtNum(r.usage.inputTokens)} in / ${fmtNum(r.usage.outputTokens)} out${r.usage.reasoningTokens ? ` (${fmtNum(r.usage.reasoningTokens)} reasoning)` : ''}`}
      />
      <Stat k="Cost" v={fmtCost(r.gateway?.cost)} s={'Market: ' + fmtCost(r.gateway?.marketCost)} />
      <Stat
        k="Attempts"
        v={`${routing?.modelAttemptCount ?? attempts.length} model / ${routing?.totalProviderAttemptCount ?? '—'} provider`}
        s={failed ? `${failed} failed` : 'No failures'}
      />
    </div>
  );
}

export function Attempts({ r }: { r: RunResult }) {
  const attempts = r.gateway?.routing?.modelAttempts ?? [];
  if (attempts.length === 0) return <div className="muted">No attempt data in the response metadata.</div>;
  return (
    <>
      {attempts.map((a, i) => (
        <AttemptCard key={i} a={a} index={i} />
      ))}
    </>
  );
}

function AttemptCard({ a, index }: { a: ModelAttempt; index: number }) {
  return (
    <div className={'attempt ' + (a.success ? '' : 'failed')}>
      <div className="attempt-head">
        <span className="muted">#{index + 1}</span>
        <span>{a.canonicalSlug}</span>
        <span className={'pill ' + (a.success ? 'ok' : 'fail')}>{a.success ? 'served' : 'failed'}</span>
      </div>
      {(a.providerAttempts?.length ?? 0) > 0 ? (
        <ul className="provider-attempts">
          {a.providerAttempts!.map((p, j) => (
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
      ) : (
        !a.success && <div className="hint">No provider was tried: none of the allowed providers serve this model.</div>
      )}
    </div>
  );
}

export function SortInfo({ r }: { r: RunResult }) {
  const sort = r.gateway?.routing?.sort;
  if (!sort) return null;
  const order = sort.executionOrder ?? [];
  return (
    <div className="sortinfo">
      <div>
        <span className="muted">Sorted by </span>
        <code>{sort.option}</code>
        <span className="muted">: </span>
        {order.length ? order.map((p, i) => (
          <span key={p}>
            <code className={p === r.servedProvider ? 'served' : ''}>{p}</code>
            {sort.metrics && sort.metrics[p] != null && <span className="muted"> ({fmtMetric(sort.option, sort.metrics[p])})</span>}
            {i < order.length - 1 && <span className="muted"> → </span>}
          </span>
        )) : '—'}
      </div>
      {order.length <= 1 && <div className="hint">Only one provider serves this model, so sorting has nothing to reorder.</div>}
      {(sort.deprioritizedProviders?.length ?? 0) > 0 && (
        <div className="hint">Pushed down for poor health: {sort.deprioritizedProviders!.join(', ')}</div>
      )}
    </div>
  );
}

function fmtMetric(option: string, v: number | null) {
  if (v == null) return 'n/a';
  if (option === 'ttft') return fmtMs(v);
  if (option === 'tps') return Math.round(v) + ' tps';
  return String(v);
}

export function RawDetails({ r }: { r: RunResult }) {
  return (
    <>
      <details>
        <summary>Request sent</summary>
        <pre>{JSON.stringify(r.requested, null, 2)}</pre>
      </details>
      <details>
        <summary>Raw providerMetadata.gateway</summary>
        <pre>{JSON.stringify(r.gateway, null, 2)}</pre>
      </details>
    </>
  );
}
