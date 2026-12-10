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

/** Words that end whatever is running. Matched before any other verb, on the first word said. */
const STOP_FIRST = new Set(['stop', 'cancel', 'abort', 'enough', 'stahp', 'hush']);
const STOP_PHRASES = [/^never ?mind\b/i, /^forget it\b/i, /^stop (it|that)\b/i, /^shut up\b/i, /^be quiet\b/i, /^silence\b/i];

/** Verbs that must ask before acting, whatever the object. */
const DESTRUCTIVE = /\b(delete|remove|uninstall|send|submit|post|pay|buy|purchase|order|close|quit|erase|format|shutdown|restart|sign out|log out)\b/i;

/** Spoken lead-ins that carry no meaning, dropped before the grammar runs. */
const LEAD = /^(?:(?:hey|ok|okay|jarvis|please|can you|could you|would you|i want you to|i need you to|go ahead and|just)[ ,]+)+/i;

const VERBS = [
  { verb: 'open', re: /^(?:open|launch|start|run|bring up)\s+(.+)$/i },
  { verb: 'search', re: /^(?:search|google|look up|find)\s+(?:for\s+)?(.+)$/i },
  { verb: 'click', re: /^(?:click|press|tap|hit)\s+(?:on\s+)?(.+)$/i },
  { verb: 'type', re: /^(?:type|write|type out|enter)\s+(.+)$/i },
  { verb: 'switch', re: /^(?:switch to|go to|focus|jump to|show me)\s+(.+)$/i },
  { verb: 'read', re: /^(?:read(?: the screen| this| that| it)?|what(?:'s| is) on (?:the )?screen|read (?:me )?(?:the )?screen)$/i },
  { verb: 'scroll', re: /^scroll(?:\s+(up|down|left|right))?(?:\s+(?:by\s+)?(\d+))?(?:\s+(?:to the end|to the bottom|to the top))?$/i },
];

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
export function parseCommand(said, { changed = [], known = [] } = {}) {
  const text = clean(said);
  if (!text) return { kind: 'none', why: 'nothing was said' };

  // 1. Stop first, anywhere in the line: "stop stop", "okay stop", "no never mind".
  const words = text.toLowerCase().replace(LEAD, '');
  const first = words.split(' ')[0];
  if (STOP_FIRST.has(first) || STOP_PHRASES.some((re) => re.test(words))) return { kind: 'stop', verb: 'stop', say: 'Stopped.' };

  const bare = clean(text.replace(LEAD, ''));
  for (const { verb, re } of VERBS) {
    const m = bare.match(re);
    if (!m) continue;
    if (verb === 'read') return { kind: 'action', verb, say: 'Reading the screen.' };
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
      return { kind: 'action', verb, target, readBack: true, ask: `Which one, sir: ${near.slice(0, 3).join(', ')}?`, why: 'ambiguous object' };
    }
    const resolved = near.length === 1 ? near[0] : target;
    const destructive = DESTRUCTIVE.test(`${verb} ${resolved}`);
    const readBack = destructive || !!repaired || resolved !== target;
    return {
      kind: 'action',
      verb,
      target: resolved,
      readBack,
      ...(readBack ? { say: readBackLine(verb, resolved) } : {}),
      ...(repaired ? { why: `name repaired from "${repaired.from}"` } : resolved !== target ? { why: 'object completed from a half-heard name' } : destructive ? { why: 'destructive' } : {}),
    };
  }
  return { kind: 'none', why: 'not a verb this layer knows' };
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
