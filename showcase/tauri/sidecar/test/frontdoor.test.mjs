// The front door: confirm first, stop second, verbs third, the model last. Run: npm test
import assert from 'node:assert/strict';
import { createFrontDoor } from '../frontdoor.mjs';

const setup = (opts = {}) => {
  const said = [];
  const acted = [];
  let stopped = 0;
  const door = createFrontDoor({
    say: (line) => said.push(line),
    act: async (step) => { acted.push(step); return { ok: true, verb: step.verb }; },
    stop: () => { stopped++; },
    known: () => opts.known ?? [],
    media: () => opts.media ?? false,
    fix: opts.fix ?? ((t) => ({ text: t, changed: [] })),
  });
  return { door, said, acted, stopped: () => stopped };
};

// A safe verb runs, and says its line.
{
  const { door, said, acted } = setup();
  const r = await door.handle('open YouTube');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(acted.map((s) => [s.verb, s.target]), [['open', 'YouTube']]);
  assert.deepEqual(said, ['Opening YouTube.']);
}

// "read the screen" reaches the read step. It used to reach the door with no step to run and throw.
{
  const { door, said, acted } = setup();
  const r = await door.handle('read the screen');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(acted.map((s) => s.verb), ['read']);
  assert.deepEqual(said, ['Reading the screen.']);
}

// The machine's own verbs reach the door: the volume runs, and closing asks first because it loses work.
{
  const { door, said, acted } = setup();
  const r = await door.handle('turn it up');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(acted.map((s) => [s.verb, s.direction]), [['volume', 'up']]);
  assert.deepEqual(said, ['Louder.']);
}
{
  const { door, said, acted } = setup();
  const r = await door.handle('close this');
  assert.equal(r.kind, 'ask', 'closing asks before it closes anything');
  assert.deepEqual(acted, [], 'and nothing ran');
  assert.equal(said.length, 1);
}

// "diagnose" is a verb of its own, said before it starts, and it never reaches the model.
{
  const { door, said, acted } = setup();
  const r = await door.handle('run a diagnostic');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(acted.map((s) => s.verb), ['diagnose']);
  assert.deepEqual(said, ['Running a diagnostic, sir.']);
}

// "write a diagnostic" is the report, not typing the words into the window in front.
{
  const { door, acted } = setup();
  await door.handle('write a diagnostics file');
  assert.deepEqual(acted.map((s) => s.verb), ['diagnose']);
}

// Stop is handled before any verb, and nothing acts.
{
  const { door, said, acted, stopped } = setup();
  const r = await door.handle('stop and open youtube');
  assert.equal(r.kind, 'stop');
  assert.equal(stopped(), 1);
  assert.deepEqual(acted, []);
  assert.deepEqual(said, ['Stopped.']);
}

// A destructive verb asks, and nothing runs until he answers.
{
  const { door, said, acted } = setup();
  const r = await door.handle('click delete');
  assert.equal(r.kind, 'ask');
  assert.deepEqual(acted, []);
  assert.match(said[0], /Click "delete"\?/);
  const yes = await door.handle('yes');
  assert.equal(yes.kind, 'confirmed');
  assert.deepEqual(acted.map((s) => s.verb), ['click']);
}

// "No" cancels and nothing runs.
{
  const { door, said, acted } = setup();
  await door.handle('click delete');
  const no = await door.handle('no');
  assert.equal(no.kind, 'declined');
  assert.deepEqual(acted, []);
  assert.equal(said.at(-1), 'Cancelled.');
}

// Neither yes nor no drops the question and the new words are parsed on their own.
{
  const { door, acted } = setup();
  await door.handle('click delete');
  const r = await door.handle('open chrome');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(acted.map((s) => s.verb), ['open']);
  assert.equal(door.pending, null);
}

// The corrector runs before the grammar, so a repaired name is what gets acted on.
{
  const { door, acted } = setup({ fix: (t) => ({ text: t.replace('ytb', 'YouTube'), changed: [{ from: 'ytb', to: 'YouTube' }] }) });
  const r = await door.handle('open ytb');
  assert.equal(r.kind, 'ask', 'a repaired name reads back before acting');
  assert.deepEqual(acted, []);
  await door.handle('yes');
  assert.deepEqual(acted.map((s) => s.target), ['YouTube']);
}

// A chain runs in order.
{
  const { door, acted } = setup();
  const r = await door.handle('open YouTube and play the latest video of IShowSpeed');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(acted.map((s) => s.verb), ['open', 'play']);
}

// What the grammar does not know comes back with the corrected words, never a paraphrase.
{
  const { door, acted } = setup();
  const r = await door.handle('how many files are on my desktop');
  assert.equal(r.handled, false);
  assert.equal(r.text, 'how many files are on my desktop');
  assert.deepEqual(acted, []);
}

// Nothing said is not handled, and a broken fixer cannot crash the door.
{
  const { door } = setup();
  assert.equal((await door.handle('   ')).handled, false);
}

// A step that fails is said out loud as a failure, never as success.
{
  const said = [];
  const door = createFrontDoor({
    say: (l) => said.push(l),
    act: async () => ({ ok: false, why: 'no media control yet' }),
    stop: () => {},
    fix: (t) => ({ text: t, changed: [] }),
  });
  const r = await door.handle('open YouTube');
  assert.equal(r.kind, 'failed');
  assert.deepEqual(said, ['I could not do that, sir: no media control yet.']);
}

// More than two clauses is not run unattended: it goes to the brain instead.
{
  const { door, acted } = setup();
  const r = await door.handle('open youtube and search for swiggy and click the first result');
  assert.equal(r.handled, false);
  assert.match(r.why, /more than two steps/);
  assert.deepEqual(acted, []);
}

// A step that knows more than the grammar does gets to say it: "clicked it, but I could not confirm it started".
{
  const said = [];
  const door = createFrontDoor({
    say: (l) => said.push(l),
    act: async () => ({ ok: true, say: 'I clicked "Some Video", sir, but I could not confirm it started playing.' }),
    stop: () => {},
    fix: (t) => ({ text: t, changed: [] }),
  });
  const r = await door.handle('play IShowSpeed');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(said, ['I clicked "Some Video", sir, but I could not confirm it started playing.']);
}

// A play that found nothing says its own honest line, fallback and all, instead of the generic failure.
{
  const said = [];
  const door = createFrontDoor({
    say: (l) => said.push(l),
    act: async () => ({ ok: false, say: 'I could not find "IShowSpeed" on YouTube, sir. The results are up; say "click the first one".' }),
    stop: () => {},
    fix: (t) => ({ text: t, changed: [] }),
  });
  const r = await door.handle('play IShowSpeed');
  assert.equal(r.kind, 'failed');
  assert.match(said[0], /click the first one/);
  assert.doesNotMatch(said[0], /I could not do that, sir/);
}

// The manual fallback is a real command, not a line in a sentence: it reaches the click step.
{
  const { door, acted } = setup();
  const r = await door.handle('click the first one');
  assert.equal(r.kind, 'ran');
  assert.deepEqual(acted.map((s) => [s.verb, s.target]), [['click', 'the first one']]);
}
