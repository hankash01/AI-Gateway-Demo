'use client';

import { useRef, useState } from 'react';
import { MODELS, modelName } from '@/lib/models';
import { fmtCost, fmtMs, fmtNum, IDLE, isRunning, streamRun, type RunState } from '@/lib/client';
import type { RunResult } from '@/lib/types';
import { AnswerText, LiveClock, TierTag } from './shared';

const MAX_LANES = 4;

export function Race({ prompt, onResult }: { prompt: string; onResult: (r: RunResult | null) => void }) {
  const [picked, setPicked] = useState<string[]>(() => [
    ...MODELS.filter((m) => m.tier === 'free').map((m) => m.id),
    ...MODELS.filter((m) => m.tier === 'pro').slice(0, 1).map((m) => m.id),
  ]);
  const [lanes, setLanes] = useState<Record<string, RunState>>({});
  const abort = useRef<AbortController | null>(null);

  const running = Object.values(lanes).some(isRunning);
  const finished = picked.map((id) => lanes[id]).filter((s): s is RunState => !!s && s.status === 'done' && !!s.result);
  const allDone = !running && finished.length > 0;

  // Winners, chosen only once every lane has finished.
  const best = (score: (s: RunState) => number | null) => {
    if (!allDone) return null;
    let win: string | null = null;
    let top = Infinity;
    for (const id of picked) {
      const s = lanes[id];
      const v = s?.status === 'done' ? score(s) : null;
      if (v != null && v < top) {
        top = v;
        win = id;
      }
    }
    return win;
  };
  const fastestFirst = best((s) => s.firstTokenMs);
  const fastestDone = best((s) => s.result?.latencyMs ?? null);
  const cheapest = best((s) => (s.result?.gateway?.cost != null ? Number(s.result.gateway.cost) : null));

  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_LANES ? p : [...p, id]));
  }

  async function go() {
    abort.current?.abort();
    abort.current = new AbortController();
    const signal = abort.current.signal;
    setLanes(Object.fromEntries(picked.map((id) => [id, { ...IDLE, status: 'waiting', startedAt: Date.now() }])));
    await Promise.all(
      picked.map(async (id) => {
        const final = await streamRun({ prompt, model: id }, (s) => setLanes((l) => ({ ...l, [id]: s })), signal);
        onResult(final.result);
      }),
    );
  }

  return (
    <>
      <div className="card">
        <label>Pick up to {MAX_LANES} models</label>
        <div className="chips">
          {MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="chip"
              aria-pressed={picked.includes(m.id)}
              disabled={running || (!picked.includes(m.id) && picked.length >= MAX_LANES)}
              onClick={() => toggle(m.id)}
            >
              {m.company} {m.label} <span className={'tag ' + m.tier}>{m.tier === 'free' ? 'Free' : 'Pro'}</span>
            </button>
          ))}
        </div>
        <div className="row">
          <span className="hint">Same prompt, sent to every model at once. Each lane streams live through the gateway.</span>
          <button className="primary" type="button" onClick={go} disabled={running || picked.length < 2 || !prompt.trim()}>
            {running ? 'Racing…' : 'Start race'}
          </button>
        </div>
      </div>

      {Object.keys(lanes).length > 0 && (
        <div className="lanes">
          {picked.filter((id) => lanes[id]).map((id) => {
            const s = lanes[id];
            const r = s.result;
            return (
              <div key={id} className={'card lane ' + (s.status === 'error' ? 'error' : '')}>
                <div className="lane-head">
                  <strong>{modelName(id)}</strong> <TierTag id={id} />
                </div>
                <div className="badges">
                  {fastestFirst === id && <span className="badge">⚡ First to answer</span>}
                  {fastestDone === id && <span className="badge">🏁 First to finish</span>}
                  {cheapest === id && <span className="badge">💸 Cheapest</span>}
                </div>
                <LiveClock s={s} />
                <div className="lane-body"><AnswerText s={s} /></div>
                {r && (
                  <div className="lane-meta">
                    <span>via <code>{r.servedProvider ?? '?'}</code></span>
                    <span>{fmtNum(r.usage.outputTokens)} tokens out</span>
                    <span>{fmtCost(r.gateway?.cost)}</span>
                    <span>total {fmtMs(r.latencyMs)}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
