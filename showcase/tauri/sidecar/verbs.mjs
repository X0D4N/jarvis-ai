// The front door: turn what he said into an action without a model in the way.
//
// Order matters and is not negotiable:
//   1. stop and cancel are matched first, so they work mid-action and never wait on a model.
//   2. the common verbs are matched on the corrected transcript.
//   3. only what is left goes to the model, as the raw corrected text, never a paraphrase.
//
// Two rules come from his own failures:
//   - a verb whose object came through the name corrector as a near miss always reads back before acting.
//   - a verb that matches but whose object is ambiguous or half-heard says "did you mean" in one line and waits.
//
// Pure: no I/O, no provider, no platform. The caller does the acting.
import { wordNumber } from './platform.mjs';

/** Words that end whatever is running. Matched before any other verb, on the first word said. */
const STOP_FIRST = new Set(['stop', 'cancel', 'abort', 'enough', 'stahp', 'hush']);
const STOP_PHRASES = [/^never ?mind\b/i, /^forget it\b/i, /^stop (it|that)\b/i, /^shut up\b/i, /^be quiet\b/i, /^silence\b/i];

/** Verbs that must ask before acting, whatever the object. */
const DESTRUCTIVE = /\b(delete|remove|uninstall|send|submit|post|pay|buy|purchase|order|close|quit|erase|format|shutdown|restart|sign out|log out)\b/i;

/** The verbs that reach the machine itself rather than a window: the volume, the screen's brightness, and closing
 *  what is in front. Kept apart from VERBS because they are a direction or a level, not an object, and they are
 *  matched before "open", which would otherwise read "turn it up" as opening something called "it up". Pure. */
export function systemVerb(text) {
  const t = String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  const lvl = (n) => Math.max(0, Math.min(100, Number(n)));
  // Volume. "Turn it up" is the volume: the brightness has to say so.
  if (/^(?:volume|sound) up$|^(?:turn|put|make) (?:it|the (?:volume|sound)) up$|^louder$|^(?:turn )?it up$/.test(t)) return { verb: 'volume', direction: 'up', say: 'Louder.' };
  if (/^(?:volume|sound) down$|^(?:turn|put|make) (?:it|the (?:volume|sound)) down$|^(?:quieter|softer)$|^(?:turn )?it down$/.test(t)) return { verb: 'volume', direction: 'down', say: 'Quieter.' };
  if (/^(?:mute|silence)(?: (?:it|the (?:volume|sound)))?$/.test(t)) return { verb: 'volume', direction: 'mute', say: 'Muted.' };
  if (/^unmute(?: (?:it|the (?:volume|sound)))?$/.test(t)) return { verb: 'volume', direction: 'unmute', say: 'Sound on.' };
  // Brightness: it has to name the screen, so "turn it up" is never ambiguous.
  if (/^(?:brightness|screen|display) (?:up|brighter)$|^(?:turn|put|make) (?:it|the (?:screen|brightness)) (?:up|brighter)$|^brighter$/.test(t)) return { verb: 'brightness', direction: 'up', say: 'Brighter.' };
  if (/^(?:brightness|screen|display) (?:down|dimmer)$|^(?:turn|put|make) (?:it|the (?:screen|brightness)) (?:down|dimmer)$|^dimmer$/.test(t)) return { verb: 'brightness', direction: 'down', say: 'Dimmer.' };
  const b = t.match(/^set (?:the )?(?:brightness|screen) to ([\w ]{1,20}?)(?: ?(?:percent|%))?$/);
  if (b) { const n = wordNumber(b[1]); if (n != null) { const v = lvl(n); return { verb: 'brightness', level: v, say: `Brightness ${v}.` }; } }
  // Closing what is in front. Not the assistant: "stop" is matched before any of this.
  // Closing loses work, so it always asks first: the door holds it until he answers, like any other destructive verb.
  if (/^(?:close|shut|dismiss) (?:this|that|it|the (?:window|app)|this (?:window|app)|that (?:window|app))$/.test(t)) {
    return { verb: 'close', readBack: true, ask: 'Close the window in front?', why: 'closing loses anything unsaved', say: 'Closing it.' };
  }
  // "close Chrome": only an app that is already open, never opened in order to be closed (the caller checks).
  const c = t.match(/^(?:close|shut|dismiss) (?:the )?([\w .+-]{2,40})$/);
  if (c) { const target = c[1].trim(); return { verb: 'close', target, readBack: true, ask: `Close ${target}?`, why: 'closing loses anything unsaved', say: `Closing ${target}.` }; }
  return null;
}

/** Spoken lead-ins that carry no meaning, dropped before the grammar runs. */
const LEAD = /^(?:(?:hey|ok|okay|jarvis|please|can you|could you|would you|i want you to|i need you to|go ahead and|just)[ ,]+)+/i;

/** Media verbs: "stop the music" pauses the music, it does not stop the assistant. */
const MEDIA_PAUSE = /^(?:pause|pause (?:the )?(?:music|video|playback|song|track)|stop (?:the )?(?:music|video|playback|song|track))$/i;

const VERBS = [
  // Before "open", which would otherwise read "run a diagnostic" as opening something called "a diagnostic".
  { verb: 'volume', re: /^(?!)never$/ }, // matched by systemVerb, listed so the report says the grammar covers it
  { verb: 'brightness', re: /^(?!)never$/ },
  { verb: 'close', re: /^(?!)never$/ },
  { verb: 'diagnose', re: /^(?:diagnose|diagnostics?|(?:run|do|perform) (?:a |the )?(?:diagnostics?|self[- ]?test)|self[- ]?test|check (?:your|the) setup|(?:write|make|save|create) (?:me )?(?:a |the )?diagnostics?(?: file| report| log)?|save (?:the )?diagnostics?|what(?:'s| is) wrong)(?:\s+(?:please|now|jarvis))?$/i },
  { verb: 'open', re: /^(?:open|launch|start|run|bring up)\s+(.+)$/i },
  { verb: 'search', re: /^(?:search|google|look up|find)\s+(?:for\s+)?(.+)$/i },
  { verb: 'click', re: /^(?:click|press|tap|hit)\s+(?:on\s+)?(.+)$/i },
  { verb: 'type', re: /^(?:type|write|type out|enter)\s+(.+)$/i },
  { verb: 'switch', re: /^(?:switch to|go to|focus|jump to|show me)\s+(.+)$/i },
  { verb: 'read', re: /^(?:read(?: the screen| this| that| it)?|what(?:'s| is) on (?:the )?screen|read (?:me )?(?:the )?screen)$/i },
  { verb: 'play', re: /^(?:play|resume|unpause)(?:\s+(.+))?$/i },
  { verb: 'scroll', re: /^scroll(?:\s+(up|down|left|right))?(?:\s+(?:by\s+)?(\d+))?(?:\s+(?:to the end|to the bottom|to the top))?$/i },
];

// What the recogniser writes when it hears a verb it has no strong model of. Only forms that are not real English words
// are repaired, and only as the first word, so an ordinary sentence is never rewritten into a command ("opened" and
// "plays" are left alone on purpose: they are real words).
const HEARD = new Map([
  ['playd', 'play'], ['palay', 'play'], ['plai', 'play'], ['playe', 'play'],
  ['opne', 'open'], ['openn', 'open'], ['opem', 'open'],
  ['serch', 'search'], ['seach', 'search'], ['sarch', 'search'],
  ['swich', 'switch'], ['swtich', 'switch'], ['swtch', 'switch'],
  ['pasue', 'pause'], ['paues', 'pause'], ['paus', 'pause'],
  ['clik', 'click'], ['clcik', 'click'],
  ['typ', 'type'], ['scrol', 'scroll'], ['scrool', 'scroll'],
]);

/** The verb the recogniser most likely meant, when it wrote something that is not a word. */
function heardVerb(text) {
  const [first, ...rest] = text.split(' ');
  const fixed = HEARD.get(first.toLowerCase());
  if (!fixed) return text;
  // "pasue" on its own is still pause: a verb with no object needs no second word.
  if (!rest.length) return fixed === 'pause' ? fixed : text;
  return `${fixed} ${rest.join(' ')}`;
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/[.?!,]+$/, '');
// "open Swiggy please" is still "Swiggy". Not applied to what is typed: there the words are the point.
const TRAIL = /[ ,]*(?:please|now|thanks|thank you|for me|right now|sir)$/i;
const stripTrail = (s) => clean(clean(s).replace(TRAIL, ''));

/**
 * @param {string} said the corrected transcript
 * @param {object} [opts]
 * @param {{from: string, to: string}[]} [opts.changed] what the name corrector repaired
 * @param {string[]} [opts.known] the names the app knows (apps, sites, his own list)
 * @returns {{kind:'stop'|'action'|'none', verb?:string, target?:string, direction?:string, amount?:number,
 *            readBack?:boolean, ask?:string, say?:string, why?:string}}
 */
export function parseCommand(said, { changed = [], known = [], media = false } = {}) {
  const text = clean(said);
  if (!text) return { kind: 'none', why: 'nothing was said' };

  // 1. Stop first, anywhere in the line: "stop stop", "okay stop", "no never mind". "Stop the music" is media.
  // A misheard verb is repaired before anything is matched, so "pasue" pauses and "opne" opens.
  const words = heardVerb(text.toLowerCase().replace(LEAD, ''));
  const first = words.split(' ')[0];
  if (MEDIA_PAUSE.test(words)) return { kind: 'action', verb: 'pause', say: 'Paused.' };
  if (STOP_FIRST.has(first) || STOP_PHRASES.some((re) => re.test(words))) return { kind: 'stop', verb: 'stop', say: 'Stopped.' };

  // Compound: "open YouTube and play the latest video" is two verbs. Only when both halves are verbs this layer knows;
  // otherwise the whole sentence goes to the model rather than half of it running.
  const parts = clean(text).split(/\s*(?:,?\s+and then|,?\s+then|,?\s+and)\s+/i).filter(Boolean);
  if (parts.length > 1) {
    const steps = parts.map((part) => parseCommand(part, { changed, known, media }));
    if (steps.some((st) => st.kind === 'none')) return { kind: 'none', why: 'one half of a compound is not a verb this layer knows' };
    if (steps.some((st) => st.kind === 'stop')) return { kind: 'stop', verb: 'stop', say: 'Stopped.' };
    const flat = steps.flatMap((st) => st.steps ?? [st]);
    const holdAt = flat.findIndex((st) => st.readBack);
    return {
      kind: 'action',
      compound: true,
      steps: flat,
      verb: flat[0].verb,
      target: flat[0].target,
      readBack: holdAt >= 0,
      holdAt,
      ...(holdAt >= 0 ? { ask: flat[holdAt].ask ?? flat[holdAt].say, why: flat[holdAt].why } : { say: flat.map((st) => st.say ?? st.verb).join(' Then ') }),
    };
  }

  const bare = heardVerb(clean(text.replace(LEAD, '')));
  // The machine's own verbs come before the window ones, so "turn it up" is never an app called "it up".
  const sys = systemVerb(bare);
  if (sys) {
    const step = { ...sys, readBack: !!sys.readBack };
    return { kind: 'action', ...step, ...(sys.ask ? { ask: sys.ask } : {}), ...(sys.why ? { why: sys.why } : {}), steps: [step] };
  }
  for (const { verb, re } of VERBS) {
    const m = bare.match(re);
    if (!m) continue;
    if (verb === 'read') return { kind: 'action', verb, say: 'Reading the screen.', steps: [{ verb }] };
    if (verb === 'diagnose') return { kind: 'action', verb, say: 'Running a diagnostic, sir.', steps: [{ verb }] };
    if (verb === 'play') {
      const target = stripTrail(m[1] ?? '');
      // With a target, or with a media app in front, it can act. With neither, it says what it needs instead of guessing.
      if (!target && !media) return { kind: 'action', verb, target: '', readBack: true, ask: 'Play what, sir?', why: 'no target and no media app in front' };
      const say = target ? `Playing ${target}.` : 'Playing.';
      return { kind: 'action', verb, target, readBack: false, say, steps: [{ verb, target, readBack: false, say }] };
    }
    if (verb === 'scroll') {
      const direction = (m[1] ?? 'down').toLowerCase();
      const amount = m[2] ? Number(m[2]) : undefined;
      return { kind: 'action', verb, direction, amount, say: `Scrolling ${direction}.` };
    }
    const target = verb === 'type' ? clean(m[1] ?? '') : stripTrail(m[1] ?? '');
    if (!target) continue;

    // The object came through the corrector as a near miss: say it back before acting.
    const repaired = changed.find((c) => target.toLowerCase().includes(String(c.to).toLowerCase()) || target.toLowerCase().includes(String(c.from).toLowerCase()));

    // Half-heard or ambiguous object: say what it might be, in one line, and wait.
    const near = known.filter((k) => k.toLowerCase() !== target.toLowerCase() && (k.toLowerCase().startsWith(target.toLowerCase()) || target.toLowerCase().startsWith(k.toLowerCase())));
    if (near.length > 1) {
      const ask = `Which one, sir: ${near.slice(0, 3).join(', ')}?`;
      return { kind: 'action', verb, target, readBack: true, ask, why: 'ambiguous object', steps: [{ verb, target, readBack: true, ask, why: 'ambiguous object' }] };
    }
    const resolved = near.length === 1 ? near[0] : target;
    const destructive = DESTRUCTIVE.test(`${verb} ${resolved}`);
    const readBack = destructive || !!repaired || resolved !== target;
    const say = announce(verb, resolved);
    const ask = readBack ? readBackLine(verb, resolved) : undefined;
    const why = repaired ? `name repaired from "${repaired.from}"` : resolved !== target ? 'object completed from a half-heard name' : destructive ? 'destructive' : undefined;
    return {
      kind: 'action',
      verb,
      target: resolved,
      readBack,
      steps: [{ verb, target: resolved, readBack, say, ask, why }],
      say,
      ...(ask ? { ask } : {}),
      ...(why ? { why } : {}),
    };
  }
  return { kind: 'none', why: 'not a verb this layer knows' };
}

function announce(verb, target) {
  switch (verb) {
    case 'open': return `Opening ${target}.`;
    case 'search': return `Searching for ${target}.`;
    case 'click': return `Clicking ${target}.`;
    case 'type': return 'Typing it in.';
    case 'switch': return `Switching to ${target}.`;
    case 'read': return 'Reading the screen.';
    default: return `${verb} ${target}.`;
  }
}

function readBackLine(verb, target) {
  const t = `"${target}"`;
  switch (verb) {
    case 'open': return `Open ${t}, sir?`;
    case 'search': return `Search for ${t}?`;
    case 'click': return `Click ${t}?`;
    case 'type': return `Type ${t}?`;
    case 'switch': return `Switch to ${t}?`;
    default: return `${verb} ${t}?`;
  }
}

/** The verbs this layer handles, for the report and for the picker's help text. */
export const covers = () => VERBS.map((v) => v.verb);

/**
 * What this grammar is and does, for the diagnostics report: the version, the verbs it knows, and a few phrases
 * parsed right now. A report that shows the parse of "play IShowSpeed" proves which grammar is loaded, rather than
 * which one was built.
 */
export const GRAMMAR_VERSION = '2026-12-10';
export function grammarReport() {
  const lines = [`version ${GRAMMAR_VERSION}`, `verbs: ${covers().join(', ')}`];
  for (const p of ['play IShowSpeed', 'open YouTube', 'stop', 'diagnose']) {
    const r = parseCommand(p, { changed: [], known: [], media: false });
    lines.push(`  ${JSON.stringify(p)} -> ${r.kind}${r.verb ? ` / ${r.verb}` : ''}${r.target ? ` / ${r.target}` : ''}`);
  }
  return lines.join('\n');
}
