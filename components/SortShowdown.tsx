'use client';

import { useRef, useState } from 'react';
import { MULTI_PROVIDER_MODELS, SORT_OPTIONS, type SortValue } from '@/lib/models';
import { fmtCost, IDLE, isRunning, streamRun, type RunState } from '@/lib/client';
import type { RunResult } from '@/lib/types';
import { LiveClock, SortInfo } from './shared';

const CONTESTANTS: SortValue[] = ['default', 'cost', 'ttft'];

export function SortShowdown({ prompt, onResult }: { prompt: string; onResult: (r: RunResult | null) => void }) {
  const [model, setModel] = useState(MULTI_PROVIDER_MODELS[0]?.id ?? '');
  const [runs, setRuns] = useState<Partial<Record<SortValue, RunState>>>({});
  const abort = useRef<AbortController | null>(null);
  const running = Object.values(runs).some((s) => s && isRunning(s));
  const m = MULTI_PROVIDER_MODELS.find((x) => x.id === model);

  async function go() {
    abort.current?.abort();
    abort.current = new AbortController();
    const signal = abort.current.signal;
    setRuns(Object.fromEntries(CONTESTANTS.map((k) => [k, { ...IDLE, status: 'waiting', startedAt: Date.now() }])));
    await Promise.all(
      CONTESTANTS.map(async (sort) => {
        const final = await streamRun({ prompt, model, sort }, (s) => setRuns((r) => ({ ...r, [sort]: s })), signal);
        onResult(final.result);
      }),
    );
  }

  if (!m) return <div className="card muted">No model with several providers is configured in lib/models.ts.</div>;

  return (
    <>
      <div className="card">
        <label htmlFor="sd-model">Model served by several providers</label>
        <select id="sd-model" value={model} onChange={(e) => setModel(e.target.value)}>
          {MULTI_PROVIDER_MODELS.map((x) => (
            <option key={x.id} value={x.id}>{x.company}: {x.label} ({x.providers.length} providers)</option>
          ))}
        </select>
        <div className="hint">
          Served by <code>{m.providers.join(', ')}</code>. Uses free credits.
        </div>
        <div className="row">
          <span className="hint">One model, three requests: no sort, cheapest first, and fastest first response. Which provider does each pick?</span>
          <button className="primary" type="button" onClick={go} disabled={running || !prompt.trim()}>
            {running ? 'Running…' : 'Run showdown'}
          </button>
        </div>
      </div>

      {Object.keys(runs).length > 0 && (
        <div className="lanes three">
          {CONTESTANTS.map((sort) => {
            const s = runs[sort];
            if (!s) return null;
            const r = s.result;
            const label = SORT_OPTIONS.find((o) => o.value === sort)!;
            return (
              <div key={sort} className={'card lane ' + (s.status === 'error' ? 'error' : '')}>
                <div className="lane-head">
                  <strong>{label.label}</strong>
                  <code className="muted">{sort === 'default' ? 'no sort' : `sort: '${sort}'`}</code>
                </div>
                <LiveClock s={s} />
                {s.status === 'error' && <div className="error-text">{s.error}</div>}
                {r && (
                  <>
                    <div className="big-provider">{r.servedProvider ?? '?'}</div>
                    <div className="lane-meta">
                      <span>cost {fmtCost(r.gateway?.cost)}</span>
                      <span>market {fmtCost(r.gateway?.marketCost)}</span>
                    </div>
                    {sort === 'default' ? (
                      <div className="hint">The gateway's own pick, by recent uptime and latency.</div>
                    ) : (
                      <SortInfo r={r} />
                    )}
                    {s.text && <details><summary>Answer</summary><div className="answer small">{s.text}</div></details>}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
