'use client';

import { useRef, useState } from 'react';
import { MODEL_BY_ID, MODELS, type SortValue } from '@/lib/models';
import { IDLE, isRunning, streamRun, type RunState } from '@/lib/client';
import type { RunResult } from '@/lib/types';
import { AnswerText, Attempts, LiveClock, ModelSelect, RawDetails, ResultStats, SortInfo, SortToggle, TierTag } from './shared';

export function Playground({ prompt, onResult }: { prompt: string; onResult: (r: RunResult | null) => void }) {
  const [model, setModel] = useState(MODELS[0].id);
  const [fallback, setFallback] = useState('');
  const [sort, setSort] = useState<SortValue>('default');
  const [chaos, setChaos] = useState(false);
  const [state, setState] = useState<RunState>(IDLE);
  const abort = useRef<AbortController | null>(null);

  // Chaos needs a backup that runs on different providers than the primary.
  const primary = MODEL_BY_ID.get(model);
  const backup = MODEL_BY_ID.get(fallback);
  const chaosReady = !!primary && !!backup && backup.providers.some((p) => !primary.providers.includes(p));

  function changeModel(v: string) {
    setModel(v);
    if (v === fallback) setFallback('');
  }

  function toggleChaos() {
    if (!chaos && !fallback) {
      // Pick a backup automatically so the button always has something to fall back to.
      const pick = MODELS.find((m) => m.id !== model && m.tier === 'free') ?? MODELS.find((m) => m.id !== model);
      if (pick) setFallback(pick.id);
    }
    setChaos(!chaos);
  }

  async function run(e: React.FormEvent) {
    e.preventDefault();
    abort.current?.abort();
    abort.current = new AbortController();
    const final = await streamRun(
      { prompt, model, sort, fallback: fallback || undefined, chaos: chaos && chaosReady },
      setState,
      abort.current.signal,
    );
    onResult(final.result);
  }

  const r = state.result;
  return (
    <>
      <form className="card" onSubmit={run}>
        <div className="grid">
          <div>
            <label htmlFor="pg-model">Model</label>
            <ModelSelect id="pg-model" value={model} onChange={changeModel} />
            <div className="hint"><code>{model}</code> <TierTag id={model} /></div>
          </div>
          <div>
            <label htmlFor="pg-fallback">Backup model</label>
            <ModelSelect id="pg-fallback" value={fallback} onChange={setFallback} exclude={model} allowNone />
            <div className="hint">Sets <code>providerOptions.gateway.models</code></div>
          </div>
        </div>

        <div style={{ marginTop: 16 }}>
          <label>Provider sort</label>
          <SortToggle value={sort} onChange={setSort} />
        </div>

        <div className={'chaos ' + (chaos ? 'on' : '')}>
          <button type="button" className="switch" role="switch" aria-checked={chaos} onClick={toggleChaos}>
            <span />
          </button>
          <div>
            <strong>Chaos mode</strong>
            <div className="hint" style={{ marginTop: 2 }}>
              {chaos && chaosReady && backup && primary
                ? <>Sends <code>only: [{backup.providers.filter((p) => !primary.providers.includes(p)).map((p) => `'${p}'`).join(', ')}]</code>, so {primary.label} has no provider allowed to run it. Watch the gateway fall back to {backup.label}.</>
                : chaos
                  ? 'Pick a backup model that runs on different providers than the primary.'
                  : 'Make the primary model fail on purpose and watch the fallback take over.'}
            </div>
          </div>
        </div>

        <div className="row">
          <LiveClock s={state} />
          <button className="primary" type="submit" disabled={isRunning(state) || !prompt.trim() || (chaos && !chaosReady)}>
            {isRunning(state) ? 'Running…' : chaos ? 'Break it' : 'Send'}
          </button>
        </div>
      </form>

      {state.status !== 'idle' && (
        <div className={'card ' + (state.status === 'error' ? 'error' : '')}>
          <h2>Answer</h2>
          <AnswerText s={state} />
        </div>
      )}

      {r && (
        <div className="card">
          <h2>What the gateway did</h2>
          <ResultStats r={r} />
          <h3>Routing attempts</h3>
          <Attempts r={r} />
          <SortInfo r={r} />
          {r.gateway?.generationId && <div className="hint">Generation ID: <code>{r.gateway.generationId}</code></div>}
          <RawDetails r={r} />
        </div>
      )}
    </>
  );
}
