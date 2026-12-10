'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RequestSummary, RunRequest, RunResult, StreamEvent } from './types';

export type RunState = {
  status: 'idle' | 'waiting' | 'thinking' | 'streaming' | 'done' | 'error';
  text: string;
  startedAt: number | null;
  thinkingMs: number | null;
  firstTokenMs: number | null;
  requested: RequestSummary | null;
  result: RunResult | null;
  error: string | null;
  errorLatencyMs: number | null;
};

export const IDLE: RunState = {
  status: 'idle',
  text: '',
  startedAt: null,
  thinkingMs: null,
  firstTokenMs: null,
  requested: null,
  result: null,
  error: null,
  errorLatencyMs: null,
};

export const isRunning = (s: RunState) => s.status === 'waiting' || s.status === 'thinking' || s.status === 'streaming';

/** Calls /api/generate and reports each streamed event as an updated RunState. */
export async function streamRun(req: RunRequest, onUpdate: (s: RunState) => void, signal?: AbortSignal): Promise<RunState> {
  let state: RunState = { ...IDLE, status: 'waiting', startedAt: Date.now() };
  const set = (patch: Partial<RunState>) => {
    state = { ...state, ...patch };
    onUpdate(state);
  };
  set({});

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      signal,
    });
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => null);
      set({ status: 'error', error: body?.error ?? `Request failed (HTTP ${res.status})` });
      return state;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line) apply(JSON.parse(line) as StreamEvent);
      }
    }
    if (isRunning(state)) set({ status: 'error', error: 'The stream ended without a result.' });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') set({ status: 'idle' });
    else set({ status: 'error', error: err instanceof Error ? err.message : 'Request failed' });
  }
  return state;

  function apply(e: StreamEvent) {
    switch (e.type) {
      case 'start':
        set({ requested: e.requested });
        break;
      case 'thinking':
        set({ status: 'thinking', thinkingMs: e.ms });
        break;
      case 'first-token':
        set({ status: 'streaming', firstTokenMs: e.ms });
        break;
      case 'text':
        set({ text: state.text + e.delta });
        break;
      case 'done':
        set({ status: 'done', result: e.result, text: e.result.text, firstTokenMs: e.result.firstTokenMs });
        break;
      case 'error':
        set({ status: 'error', error: e.error, errorLatencyMs: e.latencyMs ?? null, requested: e.requested ?? state.requested });
        break;
    }
  }
}

/** Elapsed milliseconds since `startedAt`, re-rendering about 20 times a second while `active`. */
export function useElapsed(startedAt: number | null, active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(id);
  }, [active]);
  return startedAt == null ? 0 : (active ? now : Date.now()) - startedAt;
}

/** Session spend meter, kept in this browser only. */
export type Spend = { cost: number; marketCost: number; requests: number; paidRequests: number };
const EMPTY_SPEND: Spend = { cost: 0, marketCost: 0, requests: 0, paidRequests: 0 };
const SPEND_KEY = 'ai-gateway-demo:spend';

export function useSpend() {
  const [spend, setSpend] = useState<Spend>(EMPTY_SPEND);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SPEND_KEY);
      if (raw) setSpend({ ...EMPTY_SPEND, ...JSON.parse(raw) });
    } catch {}
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(SPEND_KEY, JSON.stringify(spend));
    } catch {}
  }, [spend]);

  const record = useCallback((r: RunResult | null) => {
    if (!r) return;
    const cost = Number(r.gateway?.cost ?? 0) || 0;
    const market = Number(r.gateway?.marketCost ?? 0) || 0;
    setSpend((s) => ({
      cost: s.cost + cost,
      marketCost: s.marketCost + market,
      requests: s.requests + 1,
      paidRequests: s.paidRequests + (cost > 0 ? 1 : 0),
    }));
  }, []);

  const reset = useCallback(() => setSpend(EMPTY_SPEND), []);
  return { spend, record, reset };
}

export function fmtMs(ms: number | null | undefined) {
  if (ms == null) return '—';
  return ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms';
}
export function fmtNum(n?: number | null) {
  return n == null ? '—' : n.toLocaleString();
}
export function fmtCost(c?: string | number | null) {
  if (c == null || c === '') return '—';
  const n = Number(c);
  if (Number.isNaN(n)) return String(c);
  if (n === 0) return '$0.00';
  return n < 0.01 ? '$' + n.toFixed(6) : '$' + n.toFixed(4);
}
