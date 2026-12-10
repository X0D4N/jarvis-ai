// Nothing the project already does may disappear by accident. Run: npm test
// The user's rule: changes are additive, every existing feature stays. This turns that rule into a failing test, so a
// renamed tool or a deleted subagent is caught here instead of on his laptop. Adding is allowed (and reported, so the
// fixture gets updated in the same commit); removing is a decision for him, not a side effect of a refactor.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTools } from '../tools.mjs';
import { createMcpTools } from '../mcp.mjs';
import { isYes } from '../safety.mjs';
import { SUBAGENTS, DELEGATE_MODES } from '../subagents.mjs';
import { VOICE_MODES, DEFAULT_VOICE_MODE } from '../voicemode.mjs';
import { PROVIDERS } from '../speaker.mjs';

const inv = JSON.parse(readFileSync(new URL('./fixtures/feature-inventory.json', import.meta.url), 'utf8'));
const noop = async () => {};

// Every tool the chat can hand the model: the sidecar's own, plus the connections' four.
const { tools } = createTools({
  allowActions: false, ui: () => {}, ask: async () => false, openUrl: noop, onCommitments: noop, showList: noop,
  fmtWhen: String, commitmentsText: () => '', userName: 'Test',
  focus: { start: () => 'ok', stop: () => 'ok' },
  jobs: { changed: () => {}, run: async () => ({ id: 'a1' }) },
  skills: { changed: () => {} },
});
const connectionTools = createMcpTools({ mcp: {}, ask: async () => null, isYes, checkCall: () => ({ level: 'safe' }) });
const live = [...tools, ...connectionTools].map((t) => t.name);

// Three tools come from the hands helper, which is built with the app and is not in a bare checkout: on Windows
// without the helper none of them register, and the inventory records what ships, not what a bare runner can build.
// Everything else is checked everywhere, so a renamed or deleted tool still fails on every platform.
const helperOnly = process.platform === 'win32' && !process.env.JARVIS_HANDS
  ? ['list_windows', 'read_window', 'act_in_app']
  : [];
// A name that leaves the registry is a feature the user loses.
const gone = inv.tools.filter((n) => !live.includes(n) && !helperOnly.includes(n));
assert.deepEqual(gone, [], `tools gone from the registry: ${gone.join(', ')}. Keep them: the project only adds. If one is genuinely broken or unsafe, report it to the user instead of deleting it.`);
// Two tools with one name would silently shadow each other.
assert.equal(new Set(live).size, live.length, 'no tool name is used twice');

// Subagents, how they are reached, voice modes, and speech providers are all part of what ships.
const ids = SUBAGENTS.map((s) => s.id);
const goneAgents = inv.subagents.filter((n) => !ids.includes(n));
assert.deepEqual(goneAgents, [], `subagents gone: ${goneAgents.join(', ')}`);
assert.deepEqual(DELEGATE_MODES, inv.delegateModes, 'delegate modes');
assert.deepEqual(VOICE_MODES, inv.voiceModes, 'voice modes');
assert.deepEqual(Object.keys(PROVIDERS), inv.speechProviders, 'speech providers');
// The default voice mode is a promise about what runs out of the box (local, not cloud).
assert.equal(DEFAULT_VOICE_MODE, inv.defaults.voiceMode, 'default voice mode');

// New things are welcome; they just have to be written down, so the inventory stays the whole truth.
const added = live.filter((n) => !inv.tools.includes(n));
const addedAgents = ids.filter((n) => !inv.subagents.includes(n));
if (added.length || addedAgents.length) {
  console.log(`new since the inventory: ${[...added, ...addedAgents].join(', ')}. Add them to test/fixtures/feature-inventory.json and docs/feature-inventory.md.`);
}
