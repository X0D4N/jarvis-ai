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

/** What to say when there is nothing to play, so the failure is honest and specific. */
export const nothingFound = (phrase) => `I could not find "${phrase}" on YouTube, sir.`;
