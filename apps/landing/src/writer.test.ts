import { describe, expect, it, vi } from 'vitest';
import { findPun, quoteFrom, toJoke } from './writer';
import type { Env } from './env';
import { ENDING_PROMPT, LIVE_PROMPT } from './prompt';
import worker from './worker';

const latest = ["A: We can't sign the lease until the leak is fixed.", 'B: Fine, I will ring them.'];

describe('toJoke', () => {
  const raw = { said: "sign the lease until the leak's fixed", pun: 'Hope it is watertight.', funny: 4, thing: 'woman' };

  it('keeps a funny pun with a real quote', () => {
    expect(toJoke({ ...raw, said: 'sign the lease until the leak is fixed' }, latest)).toEqual({
      said: 'sign the lease until the leak is fixed',
      pun: 'Hope it is watertight.',
      thing: 'woman',
    });
  });

  it('never puts words in anybody’s mouth', () => {
    expect(toJoke(raw, latest)).toBeNull();
    expect(quoteFrom('', latest)).toBeNull();
    expect(quoteFrom('B: Fine, I will ring them.', latest)).toBe('Fine, I will ring them.');
  });

  it('settles for less once it has been quiet for a while', () => {
    const said = 'I will ring them';
    expect(toJoke({ ...raw, said, funny: 2 }, latest, 20)).toBeNull();
    expect(toJoke({ ...raw, said, funny: 2 }, latest, 60)).not.toBeNull();
    expect(toJoke({ ...raw, said, funny: 1 }, latest, 600)).toBeNull();
  });

  it('keeps the box shut for weak or missing puns', () => {
    const said = 'I will ring them';
    expect(toJoke({ ...raw, said, funny: 2 }, latest)).toBeNull();
    expect(toJoke({ ...raw, said, pun: '' }, latest)).toBeNull();
    expect(toJoke({ ...raw, said, funny: undefined }, latest)).toBeNull();
  });
});

describe('the prompts', () => {
  // Both of these got the live prompt refused, or risked it.
  it.each([['live', LIVE_PROMPT], ['ending', ENDING_PROMPT]])('%s never asks for working to be written out', (_, prompt) => {
    expect(prompt).not.toMatch(/`drafts`|on the page|scratchpad|before anything else|backwards|mark each one/i);
    expect(prompt).not.toMatch(/makes you come|sexual meaning/);
    expect(prompt).toContain('**1, dad joke.**');
    expect(prompt).toContain('## Never');
  });
});

describe('the Worker', () => {
  const allow = { limit: async () => ({ success: true }) } as unknown as RateLimit;
  const deny = { limit: async () => ({ success: false }) } as unknown as RateLimit;
  const call = (path: string, body?: unknown, env: Partial<Env> = {}) =>
    worker.fetch(
      new Request(`https://example.com/api/${path}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) as never,
      { SESSION_LIMITER: allow, PUN_LIMITER: allow, ...env },
    );
  const said = { earlier: [], latest: ['A: hello'], told: [] };

  it('turns away bad requests', async () => {
    expect((await call('nope', {})).status).toBe(404);
    expect((await call('pun')).status).toBe(405);
    expect((await call('pun', { latest: 'hello' })).status).toBe(400);
    expect((await call('pun', { ...said, latest: ['  '] })).status).toBe(400);
    expect((await call('ending', { transcript: [], told: [] })).status).toBe(400);
  });

  it('says so when a key is missing', async () => {
    expect((await call('session', {})).status).toBe(503);
    expect((await call('pun', said)).status).toBe(503);
  });

  it('limits each visitor', async () => {
    expect((await call('pun', said, { OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'x', PUNS: 'true', PUN_LIMITER: deny })).status).toBe(429);
  });

  it('never calls anybody while the puns are off', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('called'));
    for (const PUNS of [undefined, 'false']) {
      expect((await call('pun', said, { OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'x', PUNS })).status).toBe(503);
      expect((await call('ending', { transcript: ['A: hello'], told: [] }, { OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'x', PUNS })).status).toBe(503);
    }
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
});

describe('when Claude refuses', () => {
  it('has OpenAI answer, and rests Claude after three', async () => {
    const asked: string[] = [];
    const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (url: string | URL | Request) => {
      const { hostname, pathname } = new URL(url instanceof Request ? url.url : url);
      if (pathname.endsWith('/moderations')) return reply({ results: [{ flagged: false }, { flagged: false }] });
      asked.push(hostname);
      if (hostname === 'api.anthropic.com') return reply({ stop_reason: 'refusal', stop_details: { category: 'general_harms' }, content: [] });
      const text = JSON.stringify({ said: 'the lease is leaking', pun: 'Hardly watertight.', funny: 4, thing: 'man' });
      return reply({ object: 'response', output: [{ type: 'message', content: [{ type: 'output_text', text, annotations: [] }] }] });
    });
    const request = { earlier: [], latest: ['A: the lease is leaking'], told: [] };
    for (let i = 0; i < 4; i++) {
      expect((await findPun(request, { openaiKey: 'x', anthropicKey: 'x', visitor: 'x' }))?.pun).toBe('Hardly watertight.');
    }
    expect(asked.filter((host) => host === 'api.anthropic.com')).toHaveLength(3);
    expect(asked.filter((host) => host === 'api.openai.com')).toHaveLength(4);
    vi.unstubAllGlobals();
  });
});
