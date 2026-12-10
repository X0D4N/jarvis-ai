// The Linux desktop, for the tools that need to know what is on it when there is no hands helper (Linux has none
// yet): which windows are open, and a picture of one of them.
//
// Hyprland comes first because it is the session this app's Linux users run, with Sway and a bare X11 session
// behind it. Everything that can be pure is pure (the parsers and the command lines are tested without a desktop),
// and the runners take `run` (tools.mjs's execFile wrapper: { err, stdout, stderr }) so a test drives them with
// canned output instead of a real desktop.

const hex = (a) => String(a ?? '').replace(/^0x/i, '').toLowerCase();

/** Hyprland's `hyprctl -j clients` -> [{ id, app, title, bounds, front }], the front window first. Null when the
 *  output isn't a clients array, so the caller can try the next desktop. */
export function parseHyprClients(stdout) {
  let list;
  try { list = JSON.parse(String(stdout ?? '')); } catch { return null; }
  if (!Array.isArray(list)) return null;
  const wins = list
    .filter((c) => c && c.mapped !== false && Array.isArray(c.at) && Array.isArray(c.size) && Number(c.size[0]) > 0 && Number(c.size[1]) > 0)
    .map((c) => ({
      id: hex(c.address),
      app: String(c.class || c.initialClass || ''),
      title: String(c.title || ''),
      bounds: [c.at[0], c.at[1], c.size[0], c.size[1]].map(Number),
      front: c.focusHistoryID === 0,
    }));
  // The front window first, then a stable order, so two reads of the same desktop list the same way.
  return wins.sort((a, b) => (Number(b.front) - Number(a.front)) || a.id.localeCompare(b.id));
}

/** Sway's `swaymsg -t get_tree -r` -> the same shape (Sway's ids are numbers, so they are kept as strings). */
export function parseSwayTree(stdout) {
  let tree;
  try { tree = JSON.parse(String(stdout ?? '')); } catch { return null; }
  const wins = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    const r = n.rect ?? {};
    if ((n.type === 'con' || n.type === 'floating_con') && n.app_id && Number(r.width) > 0 && Number(r.height) > 0) {
      wins.push({
        id: hex(n.id),
        app: String(n.app_id),
        title: String(n.name ?? ''),
        bounds: [r.x, r.y, r.width, r.height].map(Number),
        front: !!n.focused,
      });
    }
    for (const c of n.nodes ?? []) walk(c);
    for (const c of n.floating_nodes ?? []) walk(c);
  };
  walk(tree);
  return wins.length ? wins.sort((a, b) => Number(b.front) - Number(a.front)) : null;
}

/** `wmctrl -lpG` on a bare X11 session -> the same shape. There is no app name in it, only the window's title. */
export function parseWmctrl(stdout) {
  const wins = [];
  for (const line of String(stdout ?? '').split('\n')) {
    const r = line.trim().split(/\s+/);
    // 0x03a00007  0 1234   0    0    1920 1080 host Title words...
    if (r.length < 9 || !/^0x[0-9a-f]+$/i.test(r[0])) continue;
    const [id, , , x, y, w, h, , ...title] = r;
    if (!(Number(w) > 0 && Number(h) > 0)) continue;
    wins.push({ id: hex(id), app: '', title: title.join(' '), bounds: [x, y, w, h].map(Number), front: false });
  }
  return wins.length ? wins : null;
}

/** The window a target names: 'front', 'app:<name>' (a word in the app or the title), 'window:<id>', or a bare app
 *  name. Null when nothing matches, so the caller can fall back to the whole desktop instead of guessing. */
export function pickWindow(spec, wins) {
  const s = String(spec ?? '').trim();
  if (!s || !Array.isArray(wins) || !wins.length) return null;
  if (s === 'front') return wins.find((w) => w.front) ?? wins[0];
  const byId = /^window:(.+)$/i.exec(s);
  if (byId) return wins.find((w) => w.id === hex(byId[1])) ?? null;
  const n = (/^app:(.+)$/i.exec(s)?.[1] ?? s).toLowerCase();
  return wins.find((w) => `${w.app} ${w.title}`.toLowerCase().includes(n)) ?? null;
}

/** grim's arguments for one window: its place on the desktop in the desktop's own layout coordinates. */
export const grimArgs = (file, bounds) => ['-g', `${bounds[0]},${bounds[1]} ${bounds[2]}x${bounds[3]}`, '-t', 'png', file];
/** The same capture at a scale, for a window bigger than the model's picture cap. */
export const grimScaledArgs = (file, bounds, scale) => ['-s', String(scale), ...grimArgs(file, bounds)];

/** A PNG's pixel size from its header (IHDR), so a capture is measured without an image tool on the machine. */
export function pngSize(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf ?? []);
  if (b.length < 24 || b.readUInt32BE(12) !== 0x49484452) return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

/** The open windows, from whichever desktop answers. Null when none does. */
export async function listLinuxWindows({ run }) {
  const hy = await run('hyprctl', ['-j', 'clients']);
  const hypr = hy && !hy.err ? parseHyprClients(hy.stdout) : null;
  if (hypr) return hypr;
  const sway = await run('swaymsg', ['-t', 'get_tree', '-r']);
  const tree = sway && !sway.err ? parseSwayTree(sway.stdout) : null;
  if (tree) return tree;
  const wm = await run('wmctrl', ['-lpG']);
  return wm && !wm.err ? parseWmctrl(wm.stdout) : null;
}

/** One window's picture, written to `file`. Null when the window can't be found or grim isn't there, so the caller
 *  can fall back to the whole desktop the app itself captures. */
export async function captureLinuxWindow({ file, spec, run, read = async () => null }) {
  const win = pickWindow(spec, await listLinuxWindows({ run }));
  if (!win) return null;
  if ((await run('grim', grimArgs(file, win.bounds))).err) return null;
  const size = pngSize(await read(file));
  // 1568 px is the model's own cap: a bigger picture gets shrunk again and its coordinates drift.
  const cap = 1568;
  if (size && Math.max(...size) > cap) {
    if ((await run('grim', grimScaledArgs(file, win.bounds, cap / Math.max(...size)))).err) return { win, size };
    return { win, size: pngSize(await read(file)) ?? size };
  }
  return { win, size };
}
