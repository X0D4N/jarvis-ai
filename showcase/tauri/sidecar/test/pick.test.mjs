// Which model may run a step, and what happens when it fails. Run: npm test
import assert from 'node:assert/strict';
import { TASKS, fallback, isLocal, needFor, pickModel, whyNot } from '../pick.mjs';

const local = (id, extra = {}) => ({ id, provider: 'ollama', supportsImages: true, contextWindow: 32_768, costTier: 'free', ...extra });
const cloud = (id, extra = {}) => ({ id, provider: 'openai', supportsImages: true, contextWindow: 200_000, costTier: 'high', ...extra });

// The reason the picker exists: a text-only model never gets a step that reads the screen.
assert.equal(whyNot(local('text-only', { supportsImages: false }), TASKS.screen), 'cannot see a screenshot');
assert.equal(whyNot(local('blind', { supportsImages: false }), TASKS.chat), null, 'a chat step does not need eyes');
{
  const { model, why } = pickModel([local('blind', { supportsImages: false })], TASKS.screen);
  assert.equal(model, null);
  assert.match(why, /can see the screen/);
}

// Context size is a hard gate, and a model that does not say its window is not rejected for it.
assert.equal(whyNot(local('small', { contextWindow: 4_096 }), TASKS.deep), 'context too small (4096)');
assert.equal(whyNot({ id: 'unknown', provider: 'ollama', supportsImages: true }, TASKS.deep), null);

// Local first, and the cheapest of them, without needing cloud permission.
{
  const { model } = pickModel([cloud('gpt-high'), local('small-local', { contextWindow: 40_000 }), local('big-local')], TASKS.chat);
  assert.equal(model.id, 'big-local');
}

// Cloud is the fallback for a step local cannot do, not a preference.
assert.equal(pickModel([cloud('gpt-high')], TASKS.chat).model.id, 'gpt-high', 'no local model at all');
{
  const { model } = pickModel([local('blind', { supportsImages: false }), cloud('gpt-high')], TASKS.screen);
  assert.equal(model.id, 'gpt-high', 'nothing local can see the screen, so cloud is the only way');
}
{
  const { model } = pickModel([local('a'), cloud('gpt-high')], TASKS.chat);
  assert.equal(model.id, 'a', 'a local model that fits keeps the step off the cloud');
}

// A model he named comes first when it can do the step.
{
  const { model } = pickModel([local('a'), local('b')], TASKS.chat, { prefer: ['b'] });
  assert.equal(model.id, 'b');
  // A cloud model he picked comes first even though a local one could do the step.
  const { model: picked } = pickModel([local('a'), cloud('gpt-high')], TASKS.chat, { prefer: ['gpt-high'] });
  assert.equal(picked.id, 'gpt-high');
}

// A failure moves to the next model and never back to one that already failed.
{
  const models = [local('a'), local('b')];
  const first = pickModel(models, TASKS.chat).model;
  const next = fallback(models, TASKS.chat, { failed: [first.id] });
  assert.equal(next.model.id, 'b');
  const none = fallback(models, TASKS.chat, { failed: ['a', 'b'] });
  assert.equal(none.model, null);
  assert.match(none.why, /already failed/);
}

// Nothing usable says what was missing instead of failing silently.
assert.match(pickModel([], TASKS.screen).why, /nothing here can do this step/);
assert.equal(needFor('chat', { images: true }).images, true);
assert.throws(() => needFor('nonsense'), /unknown task/);
assert.equal(isLocal({ provider: 'LMStudio' }), true);
assert.equal(isLocal({ provider: 'anthropic' }), false);
