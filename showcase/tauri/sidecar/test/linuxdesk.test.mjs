// The Linux window list and a one-window capture: the parsers for each desktop, the target matching, and the
// capture's own fallbacks. Run: npm test
import assert from 'node:assert/strict';
import { captureLinuxWindow, grimArgs, grimScaledArgs, listLinuxWindows, parseHyprClients, parseSwayTree, parseWmctrl, pickWindow, pngSize } from '../linuxdesk.mjs';

const hypr = JSON.stringify([
  { address: '0x55a1', mapped: true, at: [100, 200], size: [1200, 800], class: 'firefox', title: 'Docs', focusHistoryID: 1 },
  { address: '0x55a2', mapped: true, at: [0, 0], size: [1920, 1080], class: 'Alacritty', title: 'bmax@cachyos', focusHistoryID: 0 },
  { address: '0x55a3', mapped: false, at: [0, 0], size: [800, 600], class: 'hidden', title: 'Hidden', focusHistoryID: 2 },
]);
const wins = parseHyprClients(hypr);
assert.equal(wins.length, 2, 'an unmapped client is not a window on screen');
assert.equal(wins[0].app, 'Alacritty', 'the front window comes first');
assert.equal(wins[0].front, true);
assert.deepEqual(wins[0].bounds, [0, 0, 1920, 1080]);
assert.equal(wins[1].id, '55a1', 'the 0x is dropped from the address');
assert.equal(wins[1].front, false);
assert.equal(parseHyprClients('not json'), null, 'not Hyprland: the next desktop gets a turn');
assert.equal(parseHyprClients('{}'), null, 'an object is not a clients list');
assert.deepEqual(parseHyprClients('[]'), [], 'Hyprland with nothing open is an empty list, not a failure');

const sway = parseSwayTree(JSON.stringify({
  type: 'root',
  nodes: [{ type: 'output', nodes: [
    { type: 'con', app_id: 'Alacritty', name: 'shell', focused: true, rect: { x: 0, y: 0, width: 1920, height: 1080 }, nodes: [] },
    { type: 'con', app_id: 'firefox', name: 'Docs', focused: false, rect: { x: 10, y: 20, width: 800, height: 600 }, nodes: [] },
  ] }],
}));
assert.equal(sway.length, 2);
assert.equal(sway[0].app, 'Alacritty', 'the focused window first');
assert.deepEqual(sway[1].bounds, [10, 20, 800, 600]);

const wm = parseWmctrl('0x03a00007  0 1234   0    0    1920 1080 host Firefox - Docs\nnot a window line at all here\n');
assert.equal(wm.length, 1);
assert.equal(wm[0].title, 'Firefox - Docs');
assert.equal(wm[0].app, '', 'wmctrl has no app name');
assert.deepEqual(wm[0].bounds, [0, 0, 1920, 1080]);

const list = [{ id: 'aa', app: 'firefox', title: 'Docs', bounds: [1, 2, 3, 4], front: false }, { id: 'bb', app: 'Alacritty', title: 'shell', bounds: [0, 0, 9, 9], front: true }];
assert.equal(pickWindow('front', list).id, 'bb');
assert.equal(pickWindow('app:fire', list).id, 'aa', 'part of an app name matches');
assert.equal(pickWindow('Firefox', list).id, 'aa', 'a bare app name works too');
assert.equal(pickWindow('window:0xBB', list).id, 'bb', 'an id from list_windows matches however it is written');
assert.equal(pickWindow('window:zz', list), null);
assert.equal(pickWindow('app:Spotify', list), null, 'no match is null, never a guess');
assert.equal(pickWindow('', list), null);

assert.deepEqual(grimArgs('/tmp/a.png', [100, 50, 800, 600]), ['-g', '100,50 800x600', '-t', 'png', '/tmp/a.png']);
assert.deepEqual(grimScaledArgs('/tmp/a.png', [0, 0, 10, 10], 0.5).slice(0, 2), ['-s', '0.5']);

const tiny = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
assert.deepEqual(pngSize(tiny), [1, 1]);
assert.equal(pngSize(Buffer.from('not a png at all, just text')), null);
const big = Buffer.from(tiny); big.writeUInt32BE(4000, 16); big.writeUInt32BE(3000, 20);

// A fake `run`: each command answers with what the test wants, and every call is kept.
const fake = (answers) => {
  const calls = [];
  const run = async (cmd, args) => { calls.push([cmd, ...args]); return answers[cmd] ? answers[cmd](args) : { err: new Error('not installed'), stdout: '', stderr: '' }; };
  run.calls = calls;
  return run;
};

// Hyprland answers: no Sway or wmctrl call is made.
{
  const run = fake({ hyprctl: () => ({ err: null, stdout: hypr, stderr: '' }) });
  const got = await listLinuxWindows({ run });
  assert.equal(got.length, 2);
  assert.deepEqual(run.calls, [['hyprctl', '-j', 'clients']], 'one command, not three');
}
// No Hyprland: Sway answers.
{
  const run = fake({ swaymsg: () => ({ err: null, stdout: JSON.stringify({ nodes: [{ type: 'con', app_id: 'a', name: 'b', focused: true, rect: { x: 0, y: 0, width: 5, height: 5 } }] }), stderr: '' }) });
  assert.equal((await listLinuxWindows({ run })).length, 1);
}
// Nothing answers: null, so the caller keeps its own whole-desktop path.
assert.equal(await listLinuxWindows({ run: fake({}) }), null);

// A capture: the window is found, grim writes it, the size comes from the file.
{
  const run = fake({ hyprctl: () => ({ err: null, stdout: hypr, stderr: '' }), grim: () => ({ err: null, stdout: '', stderr: '' }) });
  const got = await captureLinuxWindow({ file: '/tmp/a.png', spec: 'app:firefox', run, read: async () => tiny });
  assert.equal(got.win.id, '55a1');
  assert.deepEqual(got.size, [1, 1]);
  assert.deepEqual(run.calls[1], ['grim', '-g', '100,200 1200x800', '-t', 'png', '/tmp/a.png'], 'the window\'s own place on the desktop');
}
// Bigger than the cap: captured again at a scale that fits, so the model's coordinates stay true.
{
  let shot = 0;
  const run = fake({ hyprctl: () => ({ err: null, stdout: hypr, stderr: '' }), grim: () => { shot++; return { err: null, stdout: '', stderr: '' }; } });
  const got = await captureLinuxWindow({ file: '/tmp/a.png', spec: 'front', run, read: async () => (shot === 1 ? big : tiny) });
  assert.equal(shot, 2, 'one capture to measure, one at the right scale');
  assert.deepEqual(run.calls.at(-1).slice(0, 4), ['grim', '-s', String(1568 / 4000), '-g']);
  assert.deepEqual(got.size, [1, 1]);
}
// grim missing, or the window not there: null, so the whole desktop is used instead.
assert.equal(await captureLinuxWindow({ file: '/tmp/a.png', spec: 'front', run: fake({ hyprctl: () => ({ err: null, stdout: hypr, stderr: '' }) }), read: async () => tiny }), null);
assert.equal(await captureLinuxWindow({ file: '/tmp/a.png', spec: 'app:nothing', run: fake({ hyprctl: () => ({ err: null, stdout: hypr, stderr: '' }), grim: () => ({ err: null, stdout: '', stderr: '' }) }), read: async () => tiny }), null);

console.log('linuxdesk: ok');
