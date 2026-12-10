// The front door: stop first, then the common verbs, then the model. Run: npm test
import assert from 'node:assert/strict';
import { covers, parseCommand } from '../verbs.mjs';

// Stop and cancel are matched before anything else, including mid-sentence and with lead-ins.
for (const said of ['stop', 'Stop.', 'okay stop', 'stop stop', 'cancel', 'never mind', 'nevermind', 'forget it', 'jarvis stop']) {
  assert.equal(parseCommand(said).kind, 'stop', said);
}
assert.equal(parseCommand('stop and open youtube').kind, 'stop', 'stop wins over a following verb');

// The verbs, with the lead-ins people actually speak.
assert.deepEqual(parseCommand('open YouTube').target, 'YouTube');
assert.equal(parseCommand('hey jarvis, open youtube').verb, 'open');
assert.equal(parseCommand('could you open Swiggy please').target, 'Swiggy');
assert.equal(parseCommand('search for swiggy offers').verb, 'search');
assert.equal(parseCommand('google ishowspeed').target, 'ishowspeed');
assert.equal(parseCommand('click the reply button').target, 'the reply button');
assert.equal(parseCommand('type the meeting notes').target, 'the meeting notes');
assert.equal(parseCommand('switch to vs code').verb, 'switch');
assert.equal(parseCommand('read the screen').verb, 'read');
assert.equal(parseCommand("what's on screen").verb, 'read');
{
  const s = parseCommand('scroll down 3');
  assert.deepEqual([s.verb, s.direction, s.amount], ['scroll', 'down', 3]);
  assert.deepEqual([parseCommand('scroll').direction, parseCommand('scroll up').direction], ['down', 'up']);
}

// A safe verb with a clean object acts without asking.
assert.equal(parseCommand('open Chrome').readBack, false);

// A name the corrector repaired always reads back before acting.
{
  const changed = [{ from: 'i show speed', to: 'IShowSpeed' }];
  const p = parseCommand('open IShowSpeed', { changed });
  assert.equal(p.readBack, true);
  assert.match(p.say, /Open "IShowSpeed", sir\?/);
  assert.match(p.why, /name repaired/);
}

// Destructive verbs always ask, whatever the object.
for (const said of ['click delete', 'click send', 'open the pay page', 'search for buy bitcoin']) {
  assert.equal(parseCommand(said).readBack, true, said);
}

// A half-heard object is completed from what the app knows, and read back.
{
  const p = parseCommand('open yout', { known: ['YouTube', 'Swiggy'] });
  assert.equal(p.target, 'YouTube');
  assert.equal(p.readBack, true);
}

// An ambiguous object asks which one, in one line, instead of guessing.
{
  const p = parseCommand('open chro', { known: ['Chrome', 'Chromium', 'Slack'] });
  assert.equal(p.readBack, true);
  assert.match(p.ask, /Which one, sir: Chrome, Chromium\?/);
}

// What the grammar does not know falls through, so the model gets it.
for (const said of ['play the latest video of IShowSpeed', 'remind me at six', 'how many files are on my desktop']) {
  assert.equal(parseCommand(said).kind, 'none', said);
}
assert.equal(parseCommand('').kind, 'none');

// The coverage list is what the report claims.
assert.deepEqual(covers(), ['open', 'search', 'click', 'type', 'switch', 'read', 'scroll']);
