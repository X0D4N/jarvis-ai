// Every model the app can offer resolves to a tool answer, and the router obeys it. Run: npm test
import assert from 'node:assert/strict';
import * as core from '@kenkaiiii/gg-core';
import { toolSupport, toolTable } from '../toolcap.mjs';
import { TASKS, whyNot } from '../pick.mjs';

// What the model says about itself wins over the table.
assert.equal(toolSupport({ id: 'x', provider: 'ollama', supportsTools: true }), true);
assert.equal(toolSupport({ id: 'x', provider: 'ollama', supportsTools: false }), false);

// Then the exact model, then the provider, then the default.
const table = { fallback: true, providers: { anthropic: true, ollama: false }, models: { 'ollama/llama-chat': true, 'anthropic/claude-text': false } };
assert.equal(toolSupport({ id: 'claude-text', provider: 'anthropic' }, table), false);
assert.equal(toolSupport({ id: 'llama-chat', provider: 'ollama' }, table), true);
assert.equal(toolSupport({ id: 'llama', provider: 'ollama' }, table), false);
assert.equal(toolSupport({ id: 'whatever', provider: 'unknown-provider' }, table), true);
assert.equal(toolSupport({}, { fallback: undefined, providers: {}, models: {} }), undefined, 'nothing known');

// A broken table does not take the app down.
assert.equal(typeof toolTable().fallback, 'boolean');

// The router refuses a step that needs tools when the table says the model cannot call them.
assert.equal(whyNot({ id: 'x', provider: 'ollama', supportsImages: true, contextWindow: 99_999, supportsTools: false }, TASKS.chat), 'cannot call tools');

// Every built-in catalog model answers the question, so no entry slips through as unknown.
{
  const providers = core.AUTH_PROVIDERS.map((p) => p.id ?? p.value ?? p).filter((p) => typeof p === 'string');
  const missing = [];
  let seen = 0;
  for (const provider of providers) {
    let models = [];
    try { models = core.getModelsForProvider(provider) ?? []; } catch { continue; }
    for (const m of models) {
      seen++;
      if (toolSupport({ ...m, provider: m.provider ?? provider }) === undefined) missing.push(`${provider}/${m.id}`);
    }
  }
  assert.ok(seen > 20, `the catalog was readable (${seen} models)`);
  assert.deepEqual(missing, [], `catalog models with no tool answer: ${missing.join(', ')}`);
}
