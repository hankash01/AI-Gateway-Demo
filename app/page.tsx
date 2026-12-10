'use client';

import { useState } from 'react';
import { fmtCost, useSpend } from '@/lib/client';
import { Playground } from '@/components/Playground';
import { Race } from '@/components/Race';
import { SortShowdown } from '@/components/SortShowdown';

const TABS = [
  { id: 'playground', label: 'Playground', blurb: 'One request. Try a backup model, a sort order, or chaos mode.' },
  { id: 'race', label: 'Model race', blurb: 'One prompt, several models at once, streamed side by side.' },
  { id: 'showdown', label: 'Sort showdown', blurb: 'One model, three sort settings. See which provider each one picks.' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function Home() {
  const [tab, setTab] = useState<TabId>('playground');
  const [prompt, setPrompt] = useState('Explain what an AI gateway does in two sentences.');
  const { spend, record, reset } = useSpend();

  return (
    <main>
      <header className="top">
        <div>
          <h1>AI Gateway Routing Demo</h1>
          <p className="sub">
            One model string per request. AI Gateway picks the provider, applies your sort and fallback rules, and
            reports back exactly what happened.
          </p>
        </div>
        <div className="meter" title="Summed from providerMetadata.gateway.cost on every response in this browser">
          <div className="k">Gateway spend so far</div>
          <div className="v">{fmtCost(spend.cost)}</div>
          <div className="s">
            {spend.requests} request{spend.requests === 1 ? '' : 's'}, {spend.requests - spend.paidRequests} free
            {spend.requests > 0 && (
              <button type="button" className="link" onClick={reset}>reset</button>
            )}
          </div>
        </div>
      </header>

      <div className="card">
        <label htmlFor="prompt">Prompt</label>
        <textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={4000} />
        <div className="hint">Shared by every mode. Free models may log prompts, so don&apos;t send anything sensitive.</div>
      </div>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <p className="tab-blurb">{TABS.find((t) => t.id === tab)?.blurb}</p>

      {/* Keep every mode mounted so switching tabs doesn't throw away results. */}
      <div hidden={tab !== 'playground'}><Playground prompt={prompt} onResult={record} /></div>
      <div hidden={tab !== 'race'}><Race prompt={prompt} onResult={record} /></div>
      <div hidden={tab !== 'showdown'}><SortShowdown prompt={prompt} onResult={record} /></div>

      <footer>
        Built with Next.js, the AI SDK and{' '}
        <a href="https://vercel.com/docs/ai-gateway" target="_blank" rel="noreferrer">Vercel AI Gateway</a>.
        Authenticated with OIDC, no API key.
      </footer>
    </main>
  );
}
