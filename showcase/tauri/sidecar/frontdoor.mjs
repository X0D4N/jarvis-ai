// The front door in front of the brain: what he said goes through the name corrector, then stop, then the verb
// grammar, and only what is left reaches the model. Pure logic with the speaking and the acting injected, so it can be
// tested without a microphone, a window or a model.
//
// Order is the whole point:
//   1. an answer to a read-back ("yes", "no") is resolved first, so a confirmation never gets re-parsed as a command.
//   2. stop and cancel are matched before anything runs.
//   3. the grammar acts on a safe verb and speaks its one line.
//   4. anything else is handed back with the corrected text, for the model, never a paraphrase.
import { fixNames } from './vocab.mjs';
import { parseCommand } from './verbs.mjs';

const YES = /^(yes|yeah|yep|yup|do it|go ahead|please do|confirm|confirmed|correct|that's right|sure)\b/i;
const NO = /^(no|nope|nah|cancel|stop|forget it|never ?mind|don't|do not)\b/i;

/**
 * @param {object} o
 * @param {(line: string) => void} o.say what to speak
 * @param {(step: object) => Promise<any>} o.act do one parsed step
 * @param {() => void} o.stop stop whatever is running
 * @param {() => string[]} [o.known] names the app knows, for "did you mean"
 * @param {() => boolean} [o.media] whether a media app is in front
 * @param {(text: string) => {text: string, changed: {from: string, to: string}[]}} [o.fix] the name corrector
 */
export function createFrontDoor({ say, act, stop, known = () => [], media = () => false, fix = fixNames }) {
  let pending = null;

  async function run(steps) {
    const out = [];
    for (const step of steps) out.push(await act(step));
    return out;
  }

  /**
   * @returns {Promise<{handled: boolean, kind?: string, text?: string, why?: string, ask?: string, results?: any[]}>}
   *   handled false means: not ours, hand `text` (corrected, never paraphrased) to the model.
   */
  async function handle(said) {
    const raw = String(said ?? '').trim();
    if (!raw) return { handled: false, why: 'nothing was said' };

    // 1. An answer to a read-back. Anything that is neither yes nor no drops it and is parsed fresh, so he can just
    //    say the right thing instead of being trapped in a question.
    if (pending) {
      const waiting = pending;
      if (YES.test(raw)) {
        pending = null;
        const results = await run(waiting.steps);
        const failed = results.find((r) => r && r.ok === false);
        if (failed) say(failed.say ?? (failed.why ? `I could not do that, sir: ${failed.why}` : 'I could not do that, sir.'));
        else if (results.find((r) => r && typeof r.say === 'string' && r.say)?.say) say(results.find((r) => r && r.say).say);
        else if (waiting.say) say(waiting.say);
        return { handled: true, kind: 'confirmed', results };
      }
      if (NO.test(raw)) {
        pending = null;
        say('Cancelled.');
        return { handled: true, kind: 'declined' };
      }
      pending = null;
    }

    const { text, changed } = fix(raw);
    const parsed = parseCommand(text, { changed, known: known(), media: media() });

    // 2. Stop, before any action can start.
    if (parsed.kind === 'stop') {
      stop();
      say(parsed.say ?? 'Stopped.');
      return { handled: true, kind: 'stop' };
    }

    // 4. Not a verb this layer knows: the model gets the corrected words as they were said.
    if (parsed.kind === 'none') return { handled: false, text, why: parsed.why };

    // A long chain is not run unattended: more than two clauses goes to the brain, which can plan it properly.
    if ((parsed.steps?.length ?? 0) > 2) return { handled: false, text, why: 'more than two steps in one breath' };

    // 3. A verb that has to ask waits here; nothing runs until he answers.
    if (parsed.readBack) {
      pending = parsed;
      const line = parsed.ask ?? parsed.say ?? 'Shall I?';
      say(line);
      return { handled: true, kind: 'ask', ask: line };
    }

    const results = await run(parsed.steps);
    // Never narrate success that did not happen: a step that reports failure is said out loud as a failure.
    const failed = results.find((r) => r && r.ok === false);
    if (failed) {
      say(failed.say ?? (failed.why ? `I could not do that, sir: ${failed.why}` : 'I could not do that, sir.'));
      return { handled: true, kind: 'failed', results };
    }
    // A step can speak for itself when it knows more than the grammar's one line does ("clicked it, but I could not
    // confirm it started playing"): its line wins over the generic "Playing …".
    const spoke = results.find((r) => r && typeof r.say === 'string' && r.say);
    if (spoke) say(spoke.say);
    else if (parsed.say) say(parsed.say);
    return { handled: true, kind: 'ran', results };
  }

  return { handle, get pending() { return pending; }, clear: () => { pending = null; } };
}
