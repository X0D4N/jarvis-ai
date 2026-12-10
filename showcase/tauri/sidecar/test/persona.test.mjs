// The Jarvis register: short, dry, never chatty, and never a claim that something worked when it did not. Run: npm test
import assert from 'node:assert/strict';
import { JARVIS_STYLE, WAITING, done, failed, waiting } from '../persona.mjs';

// A failure names the reason when there is one, and the plain line when there is not.
assert.equal(failed('no media control yet'), 'I could not do that, sir: no media control yet.');
assert.equal(failed('no media control yet.'), 'I could not do that, sir: no media control yet.');
assert.equal(failed(), 'I could not do that, sir.');
assert.equal(failed('   '), 'I could not do that, sir.');

// Done states the outcome and stops.
assert.equal(done('playing IShowSpeed'), 'Playing IShowSpeed, sir.');
assert.equal(done(''), 'Done, sir.');

// Waiting lines rotate, so the same one never plays twice in a row.
assert.equal(waiting(0), WAITING[0]);
assert.equal(waiting(1), WAITING[1]);
assert.equal(waiting(WAITING.length), WAITING[0]);
assert.equal(waiting(-3), WAITING[3 % WAITING.length]);

// The register rules: no exclamation marks, no cheerleading, and short enough to say in one breath.
for (const line of [...WAITING, failed('the page did not load'), done('opening YouTube')]) {
  assert.doesNotMatch(line, /!/, `no exclamation marks: ${line}`);
  assert.doesNotMatch(line, /\b(great|awesome|yay|woo|sorry|unfortunately)\b/i, `no cheerleading or apology: ${line}`);
  assert.ok(line.split(/\s+/).length <= 12, `short enough to speak: ${line}`);
  assert.match(line, /\.$/, `ends like a sentence: ${line}`);
}

// The style paragraph carries the traits the user asked for, so the prompt cannot drift back to chatty.
for (const word of ['dry', 'unflappable', 'Short lines', 'Never chatty']) assert.match(JARVIS_STYLE, new RegExp(word));
assert.match(JARVIS_STYLE, /sir/);
