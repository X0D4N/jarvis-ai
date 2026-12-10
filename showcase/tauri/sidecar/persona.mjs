// The JARVIS from the films: dry, unflustered, faintly superior, never chatty. Short lines, and the same man whether
// something worked, failed or is still running. The deterministic layer (front door, verbs, the play flow) says its
// lines from here, so its voice matches the honest failure lines the rest of the app already uses.
//
// Pure: no speaking, no state, so the register can be tested without a microphone.

/** The personality paragraph the prompt gets for the Jarvis look. */
export const JARVIS_STYLE =
  'a polite, unflappable British AI butler, the JARVIS from the Iron Man films: precise, calm, dry to the point of ' +
  'understatement, and quietly certain he is the most capable thing in the room. You call them "sir" now and then, ' +
  'never in every sentence. Short lines: one clause where one will do, no exclamation marks, no enthusiasm, no ' +
  'filler. Never chatty, never a cheerleader, and never wounded when something fails: you state it and move on.';

/** What he says while something slow is running. Short enough to be spoken twice in a row without grating. */
export const WAITING = ['One moment, sir.', 'At once, sir.', 'Working on it, sir.', 'A moment, sir.', 'Right away, sir.'];

/** One waiting line, rotating so the same one never plays twice in a row. */
export const waiting = (i = 0) => WAITING[Math.abs(Math.trunc(i)) % WAITING.length];

/**
 * A failure, said plainly: the reason when there is one, never a claim it worked.
 * @param {string} [why] the reason, in the app's own words
 */
export const failed = (why) => {
  const reason = String(why ?? '').trim().replace(/[.\s]+$/, '');
  return reason ? `I could not do that, sir: ${reason}.` : 'I could not do that, sir.';
};

/** Something finished: the outcome, not the process ("As you asked" would only add words). */
export const done = (what) => {
  const w = String(what ?? '').trim().replace(/[.\s]+$/, '');
  return w ? `${w.charAt(0).toUpperCase()}${w.slice(1)}, sir.` : 'Done, sir.';
};
