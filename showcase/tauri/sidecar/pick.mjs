// Which model may run a step, and what to try when one fails. The catalog already carries the facts (supportsImages,
// contextWindow, costTier); this is the decision, kept pure so it can be tested without a provider, a key or a screen.
//
// The rule the picker exists for: a model that cannot see a screenshot is never chosen for a step that reads the
// screen. Cheap and local first, cloud only when he asked for it or nothing local can do the step, and a named
// fallback instead of a retry loop.

/** What a kind of step needs from a model. */
export const TASKS = {
  chat: { images: false, tools: true, minContext: 8_192 },
  screen: { images: true, tools: true, minContext: 16_384 },
  deep: { images: false, tools: true, minContext: 32_768 },
};

import { toolSupport } from './toolcap.mjs';

const TIER = { free: 0, low: 1, medium: 2, high: 3 };

const LOCAL = new Set(['ollama', 'lmstudio', 'llama.cpp', 'local']);

export const isLocal = (model) => LOCAL.has(String(model?.provider ?? '').toLowerCase());

/** The need for a task, optionally tightened (e.g. `needFor('chat', { images: true })`). */
export function needFor(task, extra = {}) {
  const base = TASKS[task];
  if (!base) throw new Error(`unknown task: ${task}`);
  return { ...base, ...extra };
}

/**
 * Why this model cannot run this step, or null when it can.
 * Tool support comes from toolcap.mjs: the catalog leaves `supportsTools` unset, so that table is what makes the tool
 * rule real for built-in entries as well as for local servers that report it themselves.
 */
export function whyNot(model, need) {
  if (!model) return 'no model';
  if (need.images && !model.supportsImages) return 'cannot see a screenshot';
  if (need.tools && toolSupport(model) === false) return 'cannot call tools';
  const ctx = Number(model.contextWindow ?? 0);
  if (need.minContext && ctx && ctx < need.minContext) return `context too small (${ctx})`;
  return null;
}

/**
 * The model to use for one step.
 * Local and cheap first. A cloud model is used when he picked it (`prefer`) or when nothing local can do the step,
 * and never just because it is there.
 * @returns {{ model: object|null, why: string }} the choice, and a line saying why when there is none.
 */
export function pickModel(models = [], need = TASKS.chat, { prefer = [] } = {}) {
  const usable = models.filter((m) => !whyNot(m, need));
  if (!usable.length) {
    const wanted = [
      need.images ? 'a model that can see the screen' : '',
      need.minContext ? `a ${need.minContext}-token window` : '',
    ].filter(Boolean).join(' and ');
    return { model: null, why: `nothing here can do this step${wanted ? `: it needs ${wanted}` : ''}` };
  }
  // A model he named wins when it can do the step, local or cloud.
  const picked = prefer.map((id) => usable.find((m) => m.id === id)).find(Boolean);
  if (picked) return { model: picked, why: '' };
  const local = usable.filter(isLocal);
  // Cloud is the fallback for a step local cannot do, not a preference: it is in the pool only when nothing local fits.
  const pool = local.length ? local : usable;
  const rank = (m) => {
    const at = prefer.indexOf(m.id);
    return [at >= 0 ? 0 : 1, at >= 0 ? at : 0, TIER[String(m.costTier ?? 'low')] ?? 1];
  };
  const sorted = [...pool].sort((a, b) => {
    const [pa, ia, ta] = rank(a), [pb, ib, tb] = rank(b);
    return pa - pb || ia - ib || ta - tb || String(a.id).localeCompare(String(b.id));
  });
  return { model: sorted[0], why: '' };
}

/**
 * The next model to try after one failed (error, rate limit, a wedged response). Never returns a model that already
 * failed, so a failure cannot become a loop.
 * @returns {{ model: object|null, why: string }}
 */
export function fallback(models = [], need = TASKS.chat, { failed = [], prefer = [] } = {}) {
  const tried = new Set(failed);
  const rest = models.filter((m) => !tried.has(m.id));
  if (!rest.length) return { model: null, why: 'every model that could do this step has already failed' };
  const { model, why } = pickModel(rest, need, { prefer });
  if (model) return { model, why: '' };
  return { model: null, why: why || 'every model that could do this step has already failed' };
}
