// The setup guide's copy is one register: dry, short, no exclamation marks, no cheerleading. Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../../onboarding/onboarding.js', import.meta.url), 'utf8');
// The files that draw the guide. A label moving from one to another must not fail a rule about its wording.
const drawers = ['../../../onboarding/onboarding.js', '../../../panel/panel.js']
  .map((p) => readFileSync(new URL(p, import.meta.url), 'utf8'));
const loud = /\b(got it|nice|perfect|ooh|yay|woo|yippee|hooray|awesome|amazing|exciting|so good)\b/i;

// Every line the guide says out loud.
const said = [...src.matchAll(/quip\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2]).filter((t) => !t.includes('${'));
assert.ok(said.length > 30, `found the guide's spoken lines (${said.length})`);
for (const line of said) {
  assert.doesNotMatch(line, /!/, `no exclamation marks: ${line}`);
  assert.doesNotMatch(line, loud, `no cheerleading: ${line}`);
}

// The buttons that move you on, wherever the guide keeps them: every step's own label, checked for its wording rather
// than for particular words, so moving one to another file or renaming it does not fail a copy rule.
const labels = new Set();
for (const s of drawers) for (const m of s.matchAll(/\bnext:\s*(['"])([^'"\\]+)\1/g)) labels.add(m[2]);
// A date or a countdown in another page's `next` field is not a button; a button word never carries a digit or a comma.
const buttons = [...labels].filter((l) => !/[\d,]/.test(l) && l.length < 40);
assert.ok(buttons.length >= 3, `found the guide's step buttons (${buttons.length} of ${labels.size} next fields)`);
for (const label of buttons) {
  assert.doesNotMatch(label, /!/, `no exclamation marks on a step button: ${label}`);
  assert.doesNotMatch(label, loud, `no cheerleading on a step button: ${label}`);
}

// The look and size lines. This slices to the end of their own statement, never to a neighbouring declaration: if the
// next line is renamed or moved, that must not turn this into a scan of the whole file, where ! is the not operator.
const from = src.indexOf('const LOOK_QUIPS');
assert.ok(from >= 0, 'the look and size lines are where this test expects them');
const to = src.indexOf('};', from);
assert.ok(to > from, 'the look and size lines end with a closing };');
const quips = src.slice(from, to + 2);
assert.ok((quips.match(/['"]/g) ?? []).length >= 8, `the slice is the quoted copy, not code: ${quips.slice(0, 80)}`);
assert.doesNotMatch(quips, /!/, 'the look and size lines carry no exclamation marks');

// The first line Jarvis says after setup, and the preview's canned chat, are the same register: nothing shouted.
const finish = src.slice(src.indexOf('const wake = state?.wakeWord'), src.indexOf("invoke('onboarding_finish'"));
assert.ok(finish.includes('Here I am.'), 'the line said once setup ends is found');
assert.doesNotMatch(finish, /(?<![!=])!(?!=)/, 'the first line after setup carries no exclamation mark (code like !== is not one)');
const demoStart = src.indexOf('const turns = [');
const demo = src.slice(demoStart, src.indexOf('const n = (st.chatN'));
assert.ok(demo.length > 100, 'found the preview chat turns');
assert.doesNotMatch(demo, /!/, 'the preview chat carries no exclamation marks');
const doneAt = src.indexOf("kind: 'chat_done'");
const doneText = src.slice(doneAt, doneAt + 400);
assert.doesNotMatch(doneText, /!/, 'the preview chat summary carries no exclamation marks');
assert.doesNotMatch(src.match(/text: m\.mode === 'voice' \? ([^:]+):/)?.[1] ?? '', /!/, 'the voice-on line carries no exclamation mark');
