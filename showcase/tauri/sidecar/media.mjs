// Making "play <thing>" actually play. The grammar already decided what he wants; this turns that into a page he can
// watch: search YouTube, read the results, click the first real video. No model in the path, so it cannot invent a
// video and it cannot take ten seconds to decide.
//
// The picking is pure so it can be tested against the shapes the hands helper really returns.

/** The YouTube search page for a phrase. Going straight to results needs no typing and no address bar. */
export const youtubeSearchUrl = (phrase) => `https://www.youtube.com/results?search_query=${encodeURIComponent(String(phrase ?? '').trim())}`;

/** "the latest video of IShowSpeed" searches better as "IShowSpeed latest video". */
export function searchPhrase(target) {
  const t = String(target ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  const m = t.match(/^(?:the\s+)?(?:latest|newest|new|recent)\s+(?:video|song|track|upload)\s+(?:of|by|from)\s+(.+)$/i);
  if (m) return `${m[1]} latest video`;
  const n = t.match(/^(?:some|any)?\s*(?:music|songs?)\s+(?:by|from)\s+(.+)$/i);
  if (n) return `${n[1]} songs`;
  return t.replace(/^(?:the\s+)?(?:video|song|track)\s+(?:of|by|from)\s+/i, '');
}

// Chrome around the results: tabs, the sidebar, the search bar, buttons. Clicking one of these would leave the page.
const CHROME = /^(home|shorts|subscriptions?|you|library|history|playlists?|your videos|watch later|liked videos|sign in|sign out|settings|search|search youtube|voice search|filters?|explore|trending|music|gaming|news|sport|movies|shopping|more from youtube|show more|show less|about|press|copyright|contact|creators|advertise|developers|terms|privacy|policy & safety|how youtube works|test new features|back|forward|refresh|reload|menu|account|notifications|create|upload|cast|youtube|youtube premium|youtube music|youtube kids)$/i;
const DURATION = /^\d{1,2}:\d{2}(?::\d{2})?$/;
const METADATA = /(views?|watching|ago|subscribers?|likes?|comments?)$/i;

/**
 * The first real video result in a window read.
 * @param {{id:number,label?:string,role?:string,value?:string}[]} controls what the hands helper returned
 * @returns {{id:number,label:string}|null}
 */
export function pickVideo(controls = []) {
  const rows = controls
    .filter((c) => c && typeof c.id === 'number')
    .map((c) => ({ id: c.id, label: String(c.label ?? c.value ?? '').trim(), role: String(c.role ?? '').toLowerCase() }))
    .filter((c) => c.label.length >= 8 && !CHROME.test(c.label) && !DURATION.test(c.label) && !METADATA.test(c.label));
  // A link that reads like a title is the video itself; a button with a long label is the next best thing.
  const link = rows.find((c) => /link|hyper|text/.test(c.role) || !c.role);
  return link ?? rows[0] ?? null;
}

// A first-visit cookie wall sits in front of the results. Reject is preferred: it is the one that keeps tracking off
// and still lets the page through.
const CONSENT_REJECT = /^(reject all|reject|decline( all)?|only necessary( cookies)?|necessary only|no thanks|do not consent)$/i;
const CONSENT_ACCEPT = /^(accept all|accept|i agree|agree|got it|allow all)$/i;
const SKIP = /^(skip|skip ad|skip ads|skip advertisement|skip ads \d+|skip \d+)$/i;
const PLAYING = /^(pause|pause video|pause playback|pause \(k\))$/i;

const labels = (controls = []) => controls
  .filter((c) => c && typeof c.id === 'number')
  .map((c) => ({ id: c.id, label: String(c.label ?? c.value ?? '').trim() }))
  .filter((c) => c.label);

/** The button to answer a cookie/consent wall with, or null when there is none. Reject wins over accept. */
export function consentChoice(controls = []) {
  const rows = labels(controls);
  return rows.find((c) => CONSENT_REJECT.test(c.label))?.label ?? rows.find((c) => CONSENT_ACCEPT.test(c.label))?.label ?? null;
}

/** The "Skip ad" button, once it is clickable, or null. */
export function skipAd(controls = []) {
  return labels(controls).find((c) => SKIP.test(c.label))?.label ?? null;
}

/** Whether the player is actually running: YouTube shows a Pause button only while something plays. */
export function playing(controls = []) {
  return labels(controls).some((c) => PLAYING.test(c.label));
}

/** What to say when there is nothing to play, so the failure is honest and specific and the fallback is reachable. */
export const nothingFound = (phrase) =>
  `I could not find "${phrase}" on YouTube, sir. The results are up; say "click the first one".`;

/** What to say when the click landed but playback could not be confirmed: never silence, never a claim. */
export const unconfirmed = (title) => `I clicked "${title}", sir, but I could not confirm it started playing.`;
