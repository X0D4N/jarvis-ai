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
  assert.match(p.ask, /Open "IShowSpeed", sir\?/);
  assert.equal(p.say, 'Opening IShowSpeed.');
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
for (const said of ['remind me at six', 'how many files are on my desktop', 'mute the speakers']) {
  assert.equal(parseCommand(said).kind, 'none', said);
}
assert.equal(parseCommand('').kind, 'none');

// The coverage list is what the report claims.
assert.deepEqual(covers(), ['volume', 'brightness', 'close', 'diagnose', 'open', 'search', 'click', 'type', 'switch', 'read', 'play', 'scroll'], 'diagnose is matched before open, which would read "run a diagnostic" as opening something');

// Compounds: his own failure sentence is two verbs and must not go to the model.
{
  const p = parseCommand('open YouTube and play the latest video of IShowSpeed');
  assert.equal(p.compound, true);
  assert.deepEqual(p.steps.map((s) => s.verb), ['open', 'play']);
  assert.equal(p.steps[0].target, 'YouTube');
  assert.match(p.steps[1].target, /latest video of IShowSpeed/);
}
assert.deepEqual(parseCommand('open youtube then search for swiggy').steps.map((s) => s.verb), ['open', 'search']);
assert.deepEqual(parseCommand('open chrome and then click the reply button').steps.map((s) => s.verb), ['open', 'click']);

// If one half is not a verb, the whole sentence goes to the model rather than half of it running.
assert.equal(parseCommand('open youtube and make me a sandwich').kind, 'none');
assert.equal(parseCommand('remind me at six and open chrome').kind, 'none');

// A destructive step holds the chain where it stands and asks before anything runs.
{
  const p = parseCommand('click delete and open chrome');
  assert.equal(p.readBack, true);
  assert.equal(p.holdAt, 0);
  assert.match(p.ask, /Click "delete"\?/);
}
// A safe chain runs without asking.
assert.equal(parseCommand('open youtube and search for swiggy').readBack, false);

// Media verbs: play with a target, pause, and "stop the music" pausing rather than stopping Jarvis.
{
  const p = parseCommand('play the latest video of IShowSpeed');
  assert.deepEqual([p.verb, p.target], ['play', 'the latest video of IShowSpeed']);
}
assert.equal(parseCommand('pause').verb, 'pause');
assert.equal(parseCommand('stop the music').verb, 'pause');
assert.equal(parseCommand('resume').verb, 'play');
{
  const p = parseCommand('play');
  assert.equal(p.readBack, true);
  assert.match(p.ask, /Play what, sir\?/);
  assert.equal(parseCommand('play', { media: true }).readBack, false, 'a media app in front is enough');
}

// What the recogniser writes when it hears a verb badly: a first word that is not a word is read as the verb it must be.
{
  const at = (t) => parseCommand(t, { changed: [], known: [], media: false });
  assert.deepEqual([at('playd IShowSpeed').verb, at('playd IShowSpeed').target], ['play', 'IShowSpeed']);
  assert.deepEqual([at('opne YouTube').verb, at('opne YouTube').target], ['open', 'YouTube']);
  assert.deepEqual([at('serch for cats').verb, at('serch for cats').target], ['search', 'cats']);
  assert.equal(at('swich to Notepad').verb, 'switch');
  assert.equal(at('pasue').verb, 'pause', 'a verb with no object needs no second word');
}

// Real words are never rewritten into a command: only forms that are not words at all are repaired.
{
  const at = (t) => parseCommand(t, { changed: [], known: [], media: false });
  assert.equal(at('opened the file earlier').kind, 'none', '"opened" is a word, so it is not a command');
  assert.equal(at('plays IShowSpeed').kind, 'none', '"plays" is a word, so it is not a command');
  assert.equal(at('the serch was slow').kind, 'none', 'a bad word in the middle is not a verb either');
}

// "diagnose" is a verb of its own: it must not need a model, and it must not be mistaken for an app to open.
{
  const at = (t) => parseCommand(t, { changed: [], known: [], media: false });
  for (const said of ['diagnose', 'diagnostics', 'run a diagnostic', 'run diagnostics', 'self test', 'self-test', 'check your setup', "what's wrong", 'write a diagnostics file', 'make a diagnostic report', 'save diagnostics', 'diagnose please']) {
    assert.equal(at(said).verb, 'diagnose', `${said} runs a diagnostic`);
    assert.equal(at(said).kind, 'action');
  }
  assert.match(at('diagnose').say, /Running a diagnostic/);
}

// The machine's own verbs: the volume, the screen's brightness, and closing what is in front. A direction or a level,
// never an app, so "turn it up" cannot become "open it up".
{
  const at = (said) => parseCommand(said, { changed: [], known: [], media: false });
  for (const [said, dir] of [['turn it up', 'up'], ['volume up', 'up'], ['louder', 'up'], ['turn the volume up', 'up'],
    ['volume down', 'down'], ['quieter', 'down'], ['softer', 'down'], ['turn it down', 'down'],
    ['mute', 'mute'], ['mute it', 'mute'], ['unmute', 'unmute']]) {
    assert.equal(at(said).verb, 'volume', `${said} is the volume`);
    assert.equal(at(said).direction, dir, `${said} goes ${dir}`);
  }
  for (const [said, dir] of [['brighter', 'up'], ['brightness up', 'up'], ['turn the screen up', 'up'],
    ['dimmer', 'down'], ['brightness down', 'down'], ['turn the brightness down', 'down']]) {
    assert.equal(at(said).verb, 'brightness', `${said} is the brightness`);
    assert.equal(at(said).direction, dir, `${said} goes ${dir}`);
  }
  assert.equal(at('set brightness to 40').level, 40, 'a level is read');
  assert.equal(at('set the screen to 40').level, 40, 'a level on the screen too');
  assert.equal(at('set brightness to 400').level, 100, 'and clamped to what a screen can do');
  assert.equal(at('close this').verb, 'close', 'closing what is in front');
  assert.equal(at('close it').verb, 'close');
  assert.equal(at('close the window').verb, 'close');
  assert.equal(at('close chrome').verb, 'close', 'a named app is closed by name');
  assert.equal(at('close chrome').target, 'chrome');
  assert.equal(at('open chrome').verb, 'open', 'and open still opens');
  assert.equal(at('stop').kind, 'stop', 'stop is still matched before any of this');
}

// Closing an app by name, and a level said in words.
{
  const at = (said) => parseCommand(said, { changed: [], known: [], media: false });
  assert.equal(at('close chrome').verb, 'close');
  assert.equal(at('close chrome').target, 'chrome');
  assert.equal(at('close the chrome').target, 'chrome', 'the article is not part of the name');
  assert.ok(at('close chrome').readBack, 'closing an app asks first');
  assert.equal(at('set brightness to forty').level, 40, 'a level said in words');
  assert.equal(at('set brightness to fifty five').level, 55);
  assert.equal(at('set brightness to one hundred').level, 100);
  assert.equal(at('set brightness to forty').verb, 'brightness');
}
