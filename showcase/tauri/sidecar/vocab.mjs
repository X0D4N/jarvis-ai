// The names he actually says, spelled the way the recogniser writes them. A speech model has never seen "IShowSpeed",
// so it writes "I show speed"; no model swap fixes a word it has never met. This repairs the transcript between the
// recogniser and the verb layer, before any model reads it, and only ever touches names that are listed.
//
// The table is data, not code: `names.json` beside this file is what ships, and a `names.json` in his own data folder
// is merged over it. He can add a name without a build, which is the point.
//
// Rules that keep it safe:
// - Only curated aliases. No edit distance, no guessing: an ordinary word is never rewritten into a name.
// - One pass, longest alias first, so "i show speed" wins over "i show".
// - A name written twice in a row ("YTB YTUB") collapses to one.
// - `changed` says what was repaired, so the caller can read the command back when a name needed fixing.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jarvisDir } from './datadir.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Read one table file. A missing or broken file is not fatal: the defaults still work. */
function readTable(file) {
  try {
    const rows = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

/**
 * The table in force: the shipped names, with his own file merged over them by name.
 * A name in his file replaces that name's aliases; a name that is not shipped is added.
 */
export function loadNames({ dir = jarvisDir() } = {}) {
  const shipped = readTable(path.join(here, 'names.json'));
  const mine = readTable(path.join(dir, 'names.json'));
  const out = shipped.map((n) => ({ name: String(n.name), aliases: [...(n.aliases ?? [])].map(String) }));
  for (const n of mine) {
    if (!n?.name || !Array.isArray(n.aliases) || !n.aliases.length) continue;
    const row = { name: String(n.name), aliases: n.aliases.map(String) };
    const at = out.findIndex((s) => s.name.toLowerCase() === row.name.toLowerCase());
    if (at >= 0) out[at] = row;
    else out.push(row);
  }
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A spoken alias may come back with any run of spaces between its words.
const spaced = (alias) => alias.trim().split(/\s+/).map(esc).join('\\s+');

/** Build a corrector over one table. */
export function createCorrector(table = loadNames()) {
  const pairs = table
    .flatMap((n) => n.aliases.map((alias) => ({ alias: alias.toLowerCase().replace(/\s+/g, ' '), name: n.name })))
    .filter((p) => p.alias)
    .sort((a, b) => b.alias.length - a.alias.length);
  const lookup = new Map(pairs.map((p) => [p.alias, p.name]));
  const pattern = pairs.length ? new RegExp(`\\b(?:${pairs.map((p) => spaced(p.alias)).join('|')})\\b`, 'gi') : null;

  /**
   * Repair the names in a raw transcript.
   * @returns {{ text: string, changed: { from: string, to: string }[] }} the repaired text, and what was repaired.
   */
  function fixNames(raw) {
    const changed = [];
    let text = String(raw ?? '');
    if (!pattern) return { text, changed };
    // A name can arrive twice in a row when the recogniser hesitates ("YTB YTUB").
    text = text.replace(pattern, (m) => {
      const name = lookup.get(m.toLowerCase().replace(/\s+/g, ' '));
      if (!name) return m;
      if (m !== name) changed.push({ from: m, to: name });
      return name;
    });
    // Collapse a name written twice: "YouTube YouTube" and "YouTube YTUB" both become one.
    for (const { name } of table) {
      text = text.replace(new RegExp(`\\b${esc(name)}(?:\\s+${esc(name)})+\\b`, 'g'), name);
    }
    return { text, changed };
  }

  /** Just the text. Use fixNames when the caller wants to know a name was repaired. */
  const names = (raw) => fixNames(raw).text;
  return { fixNames, names, table };
}

const shared = createCorrector();
export const fixNames = shared.fixNames;
export const names = shared.names;
