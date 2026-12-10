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

// Chrome around the results: tabs, the sidebar, the search bar, buttons, shelves. Clicking one of these would leave
// the page. Checked against a real accessibility tree from today's YouTube: the nav links (Home, Shorts, You,
// "YouTube Home", "Skip navigation") and the page's buttons all come before the first result.
const CHROME = /^(home|shorts|subscriptions?|you|library|history|playlists?|your videos|watch later|liked videos|sign in|sign out|settings|search|search youtube|search with your voice|search filters|filters?|guide|skip navigation|clear search query|youtube home|show more|show less|explore|trending|music|gaming|news|sport|movies|shopping|more from youtube|about|press|copyright|contact|creators|advertise|developers|terms|privacy|policy & safety|how youtube works|test new features|back|forward|refresh|reload|menu|account|notifications|create|upload|cast|youtube|youtube premium|youtube music|youtube kids|autoplay|share|save|like|dislike|subscribe|subscribed|joined|thanks|clipboard|report|transcript|show transcript|up next|next|previous|mute|unmute|full screen|theater mode|miniplayer|more actions|now playing|mix)$/i;
const DURATION = /^\d{1,2}:\d{2}(?::\d{2})?$/;
const METADATA = /(views?|watching|ago|subscribers?|likes?|comments?)$/i;
// A channel row, not a video: "IShowSpeed Verified @IShowSpeed•63.7M subscribers …", "Go to channel IShowSpeed".
const CHANNEL = /(subscribers?|^go to channel\b|\bverified\b)/i;
// The player appends the length to a video's accessible name: "HUGE ANNOUNCEMENT. 26 minutes".
const LENGTH_TAIL = /[,\s]+(?:\d{1,2}:\d{2}(?::\d{2})?|\d+\s+(?:seconds?|minutes?|hours?))$/i;
// Everything that is not something you can click: text runs, headings, tooltips, page structure.
const NOT_A_TARGET = /^(text|staticttext|inlinetextbox|heading|paragraph|tooltip|image|list|listitem|group|generic|none|rootwebarea|navigation|main|banner|form|tablist|combobox|search|region|article|complementary|contentinfo|figure|separator|progressbar|slider|status|document|dialog|table|row|cell|columnheader|rowheader)$/i;
const CLICKABLE = /^(link|hyperlink|button|menuitem|tab)$/i;

/** What to type into click_text: the title without the length the player hangs off the end of it. */
const clickText = (label) => {
  let t = label.replace(/\s+/g, ' ').trim();
  // "… 6 hours, 10 minutes" and "… 1:12" both come off; a length can be two parts.
  for (let i = 0; i < 3 && LENGTH_TAIL.test(t); i++) t = t.replace(LENGTH_TAIL, '').trim();
  return t.length >= 8 ? t : label;
};

// A link's address, when the read gives one: a helper may report it as its own field, or as the control's value.
const URLISH = /^(https?:\/\/|www\.|\/)/i;
const hrefOf = (c) => {
  const own = typeof c.href === 'string' ? c.href : '';
  const value = typeof c.value === 'string' ? c.value : '';
  return URLISH.test(own) ? own : URLISH.test(value) ? value : '';
};

// A control's width, from whichever shape the helper reports it in ([x, y, w, h] or {x, y, width, height}).
const widthOf = (b) => (Array.isArray(b) ? Number(b[2]) : Number(b?.width ?? b?.w ?? 0)) || 0;

/**
 * The first real video result in a window read.
 *
 * Measured against a live accessibility tree from today's YouTube search page (December 2026), the page reads, in
 * order: the nav and search chrome, then a channel shelf, then a "Shorts" rail of short videos, then the results.
 * So a naive "first long link" picks "YouTube Home" or a Short. Three signals separate the top result, in order of
 * how much they can be trusted:
 *   1. the link's address, when the read gives one: a result is /watch?v=…, a Short is /shorts/…, a channel is /@…;
 *   2. the length on the end of the name ("… 26 minutes"): every result row carries one and Shorts-rail items do not,
 *      but the Windows helper cuts names at 80 characters, so this only helps when the title is short enough;
 *   3. the width of the row: a result spans the column, a Shorts-rail item is a narrow tile. Used when neither of the
 *      first two can decide, which is the normal case on Windows with a long title.
 * @param {{id:number,label?:string,role?:string,value?:string,href?:string,bounds?:any}[]} controls
 * @returns {{id:number,label:string,role:string,click:string}|null}
 */
export function pickVideo(controls = []) {
  const rows = controls
    .filter((c) => c && typeof c.id === 'number')
    .map((c) => ({
      id: c.id,
      label: String(c.label ?? (URLISH.test(String(c.value ?? '')) ? '' : c.value) ?? '').trim(),
      role: String(c.role ?? '').toLowerCase(),
      href: hrefOf(c),
      width: widthOf(c.bounds),
    }))
    .filter((c) => c.label.length >= 8)
    .filter((c) => !NOT_A_TARGET.test(c.role))
    .filter((c) => CLICKABLE.test(c.role) || !c.role)
    .filter((c) => !CHROME.test(c.label) && !DURATION.test(c.label) && !METADATA.test(c.label))
    .filter((c) => !CHANNEL.test(c.label));
  const links = rows.filter((c) => /link|hyper/.test(c.role) || !c.role);
  const pool = links.length ? links : rows;
  // 1. Addresses, when there are any: only a video page counts.
  const addressed = pool.filter((c) => c.href);
  let videos = addressed.length ? addressed.filter((c) => /\/watch\?/i.test(c.href)) : pool;
  // 2. The length on the end of the name.
  const withLength = videos.filter((c) => LENGTH_TAIL.test(c.label));
  if (withLength.length) videos = withLength;
  // 3. Row width: a result spans the column, a Shorts tile does not.
  const widest = Math.max(0, ...videos.map((c) => c.width));
  if (widest > 0) {
    const fullWidth = videos.filter((c) => c.width >= widest * 0.75);
    if (fullWidth.length) videos = fullWidth;
  }
  const pick = videos[0] ?? null;
  return pick ? { id: pick.id, label: pick.label, role: pick.role, click: clickText(pick.label) } : null;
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

/** Whether the window title says a video page loaded: the search page is named after the search, a video after itself. */
export function onVideoPage(searchTitle, title) {
  const t = String(title ?? '').trim(), was = String(searchTitle ?? '').trim();
  if (!t || t === was || /^https?:/i.test(t)) return false;
  return /youtube/i.test(t);
}

/** What to say when there is nothing to play, so the failure is honest and specific and the fallback is reachable. */
export const nothingFound = (phrase) =>
  `I could not find "${phrase}" on YouTube, sir. The results are up; say "click the first one".`;

/** What to say when the click landed but playback could not be confirmed: never silence, never a claim. */
export const unconfirmed = (title) => `I clicked "${title}", sir, but I could not confirm it started playing.`;
