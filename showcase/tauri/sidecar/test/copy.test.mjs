// The setup guide's copy is one register: dry, short, no exclamation marks, no cheerleading. Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../../onboarding/onboarding.js', import.meta.url), 'utf8');
const loud = /\b(got it|nice|perfect|ooh|yay|woo|yippee|hooray|awesome|amazing|exciting|so good)\b/i;

// Every line the guide says out loud.
const said = [...src.matchAll(/quip\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2]).filter((t) => !t.includes('${'));
assert.ok(said.length > 30, `found the guide's spoken lines (${said.length})`);
for (const line of said) {
  assert.doesNotMatch(line, /!/, `no exclamation marks: ${line}`);
  assert.doesNotMatch(line, loud, `no cheerleading: ${line}`);
}
// The button that moves you on, and the size/look lines, in the same register.
for (const line of ['Begin', 'Continue', 'Done']) assert.ok(src.includes(`'${line}'`), `a plain step button: ${line}`);
const quips = src.slice(src.indexOf('const LOOK_QUIPS'), src.indexOf('const look = {'));
assert.doesNotMatch(quips, /!/, 'the look and size lines carry no exclamation marks');
