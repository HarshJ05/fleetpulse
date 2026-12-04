import { describe, expect, it } from 'vitest';
import { callGemini } from '../server/ai/ask.js';

const reply = (status, body) => async () => ({ ok: status === 200, status, json: async () => body });
const answer = { candidates: [{ content: { parts: [{ text: '{"sql":"SELECT 1 FROM readings","chart":{"type":"table"},"summary":"x"}' }] } }] };

describe('callGemini', () => {
  it('falls back to the next model when one is busy', async () => {
    const seen = [];
    const fetchImpl = async (url) => { seen.push(url); return url.includes('main-model') ? reply(503)() : reply(200, answer)(); };
    const out = await callGemini('q', { GEMINI_API_KEY: 'k', GEMINI_MODEL: 'main-model', GEMINI_FALLBACK_MODELS: 'backup-model' }, fetchImpl);
    expect(out.model).toBe('backup-model');
    expect(out.sql).toBe('SELECT 1 FROM readings');
    expect(seen.filter((u) => u.includes('main-model')).length).toBe(2);
  });
  it('moves to the next model when one times out', async () => {
    const fetchImpl = async (url) => {
      if (url.includes('slow-model')) { const e = new Error('t'); e.name = 'TimeoutError'; throw e; }
      return reply(200, answer)();
    };
    const out = await callGemini('q', { GEMINI_API_KEY: 'k', GEMINI_MODEL: 'slow-model', GEMINI_FALLBACK_MODELS: 'fast-model' }, fetchImpl);
    expect(out.model).toBe('fast-model');
  });
  it('gives up within its time budget', async () => {
    let t = 0;
    const fetchImpl = async () => { t += 19_000; return reply(503)(); };
    await expect(callGemini('q', { GEMINI_API_KEY: 'k' }, fetchImpl, () => t)).rejects.toThrow(/busy/);
  });
  it('retries without the thinking setting if a model rejects it', async () => {
    const bodies = [];
    const fetchImpl = async (_url, opts) => { bodies.push(JSON.parse(opts.body)); return bodies.length === 1 ? reply(400)() : reply(200, answer)(); };
    const out = await callGemini('q', { GEMINI_API_KEY: 'k', GEMINI_MODEL: 'm', GEMINI_FALLBACK_MODELS: '' }, fetchImpl);
    expect(out.model).toBe('m');
    expect(bodies[0].generationConfig.thinkingConfig).toBeDefined();
    expect(bodies[1].generationConfig.thinkingConfig).toBeUndefined();
  });
  it('stops on an invalid key', async () => {
    await expect(callGemini('q', { GEMINI_API_KEY: 'bad' }, reply(403))).rejects.toThrow(/rejected/);
  });
});
