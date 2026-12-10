// The names he says, and the ways the recogniser has actually written them. Run: npm test
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixNames, names } from '../vocab.mjs';

// The two names from the real failure. "YouTube" was spelled out; "IShowSpeed" was split into ordinary words.
assert.equal(names('open Y T U B'), 'open YouTube');
assert.equal(names('open YTUB play latest video of I show speed'), 'open YouTube play latest video of IShowSpeed');
assert.equal(names('open ytb'), 'open YouTube');
assert.equal(names('open you tube'), 'open YouTube');
assert.equal(names('play the latest video of ishowspeed'), 'play the latest video of IShowSpeed');
assert.equal(names('open youtube and play i shows speed'), 'open YouTube and play IShowSpeed');

// A name the recogniser hesitates on comes out once, not twice.
assert.equal(names('open YTB YTUB'), 'open YouTube');
assert.equal(names('open YouTube youtube'), 'open YouTube');

// His own name, which the model drifts on: "Javis" three times in one voice note.
assert.equal(names('hey javis open youtube'), 'hey Jarvis open YouTube');

// Ordinary words are never rewritten. "speed" on its own is not a name, and neither is "hub".
assert.equal(names('run a speed test'), 'run a speed test');
assert.equal(names('open the hub'), 'open the hub');
assert.equal(names('i show you the file'), 'i show you the file');

// The report says what was repaired, so the caller can read the command back when a name was fixed.
const r = fixNames('open ytb and play i show speed');
assert.equal(r.text, 'open YouTube and play IShowSpeed');
assert.deepEqual(r.changed, [{ from: 'ytb', to: 'YouTube' }, { from: 'i show speed', to: 'IShowSpeed' }]);

// Running it twice changes nothing more, and a clean sentence reports no change.
assert.equal(names(names('open YTUB')), 'open YouTube');
assert.deepEqual(fixNames('open Chrome').changed, []);
assert.deepEqual(fixNames('').changed, []);

// Case and spacing in the middle of a sentence survive around the repair.
assert.equal(names('Open  Y T U B, then search for swigy offers.'), 'Open  YouTube, then search for Swiggy offers.');

// The table is his to edit: a names.json in his data folder is merged over the shipped one, no build needed.
{
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const os = await import('node:os');
  const { createCorrector, loadNames } = await import('../vocab.mjs');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'jarvis-names-'));

  // A name the app has never heard of, added by him.
  writeFileSync(path.join(dir, 'names.json'), JSON.stringify([{ name: 'Kimi', aliases: ['kimi', 'key me'] }]));
  const c = createCorrector(loadNames({ dir }));
  assert.equal(c.names('open key me and ask it'), 'open Kimi and ask it');
  assert.equal(c.names('open ytb'), 'open YouTube', 'the shipped names still work beside his');

  // His file replaces a shipped name's aliases rather than fighting them.
  writeFileSync(path.join(dir, 'names.json'), JSON.stringify([{ name: 'YouTube', aliases: ['ytb'] }]));
  const d = createCorrector(loadNames({ dir }));
  assert.equal(d.names('open ytb'), 'open YouTube');
  assert.equal(d.names('open y t u b'), 'open y t u b', 'his table wins for that name');

  // A broken file leaves the shipped names working instead of taking the app down.
  writeFileSync(path.join(dir, 'names.json'), '{ not json');
  assert.equal(createCorrector(loadNames({ dir })).names('open ytb'), 'open YouTube');
}

// The apps and sites he will actually say, including the spellings a recogniser writes for Indian English.
for (const [said, want] of [['flip cart', 'Flipkart'], ['net flix', 'Netflix'], ['g mail', 'Gmail'], ['crome', 'Chrome'], ['discored', 'Discord'], ['linkdin', 'LinkedIn'], ['tele gram', 'Telegram']]) {
  assert.equal(names(said), want, `${said} -> ${want}`);
}
// An ordinary word is still never rewritten into a name.
assert.equal(names('send the mail'), 'send the mail');
