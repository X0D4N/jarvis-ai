// "play <thing>" makes a page play, deterministically. Run: npm test
import assert from 'node:assert/strict';
import { consentChoice, nothingFound, pickVideo, playing, searchPhrase, skipAd, unconfirmed, youtubeSearchUrl } from '../media.mjs';

// The search page, with the phrase encoded so spaces and punctuation survive.
assert.equal(youtubeSearchUrl('IShowSpeed latest video'), 'https://www.youtube.com/results?search_query=IShowSpeed%20latest%20video');
assert.match(youtubeSearchUrl('a&b'), /a%26b/);

// What he says is not always what searches best.
assert.equal(searchPhrase('the latest video of IShowSpeed'), 'IShowSpeed latest video');
assert.equal(searchPhrase('newest upload by Coldplay'), 'Coldplay latest video');
assert.equal(searchPhrase('music by Arijit Singh'), 'Arijit Singh songs');
assert.equal(searchPhrase('video of lo-fi beats'), 'lo-fi beats');
assert.equal(searchPhrase('IShowSpeed'), 'IShowSpeed');
assert.equal(searchPhrase('   '), '');

// The first real video result, not the sidebar.
{
  const controls = [
    { id: 1, label: 'Home', role: 'link' },
    { id: 2, label: 'Shorts', role: 'link' },
    { id: 3, label: 'Search', role: 'button' },
    { id: 4, label: 'IShowSpeed - Ronaldo meets Speed', role: 'link' },
    { id: 5, label: 'IShowSpeed - another video', role: 'link' },
    { id: 6, label: '12:04', role: 'text' },
  ];
  assert.deepEqual(pickVideo(controls), { id: 4, label: 'IShowSpeed - Ronaldo meets Speed', role: 'link' });
}

// Metadata lines and durations are not videos.
{
  const controls = [
    { id: 1, label: '12:04', role: 'text' },
    { id: 2, label: '1.2M views', role: 'text' },
    { id: 3, label: '2 days ago', role: 'text' },
    { id: 4, label: 'The actual video title here', role: 'link' },
  ];
  assert.equal(pickVideo(controls).id, 4);
}

// A page with no results gives nothing, so the caller can say so instead of clicking something else.
assert.equal(pickVideo([]), null);
assert.equal(pickVideo([{ id: 1, label: 'Home', role: 'link' }, { id: 2, label: 'Settings', role: 'link' }]), null);
assert.equal(pickVideo([{ id: 1, label: 'short', role: 'link' }]), null);

// A long label with no role is still better than nothing.
assert.equal(pickVideo([{ id: 9, label: 'A video with a long enough title' }]).id, 9);

// The failure line names the phrase, so he knows what was searched, and keeps the manual fallback reachable.
assert.equal(nothingFound('IShowSpeed latest video'), 'I could not find "IShowSpeed latest video" on YouTube, sir. The results are up; say "click the first one".');

// A first-visit cookie wall: answer it, and prefer the answer that leaves tracking off.
{
  const wall = [
    { id: 1, label: 'Before you continue to YouTube', role: 'text' },
    { id: 2, label: 'Accept all', role: 'button' },
    { id: 3, label: 'Reject all', role: 'button' },
  ];
  assert.equal(consentChoice(wall), 'Reject all');
  assert.equal(consentChoice([{ id: 1, label: 'Accept all', role: 'button' }]), 'Accept all');
  assert.equal(consentChoice([{ id: 1, label: 'IShowSpeed - Ronaldo meets Speed', role: 'link' }]), null);
  assert.equal(consentChoice([]), null);
}

// A pre-roll ad has a Skip button only once it is clickable; "Skip to main content" is page chrome, not the ad.
{
  assert.equal(skipAd([{ id: 9, label: 'Skip', role: 'button' }]), 'Skip');
  assert.equal(skipAd([{ id: 9, label: 'Skip ads', role: 'button' }]), 'Skip ads');
  assert.equal(skipAd([{ id: 9, label: 'Skip to main content', role: 'link' }]), null);
  assert.equal(skipAd([]), null);
}

// Playback is only confirmed by the player's own Pause button.
{
  assert.equal(playing([{ id: 3, label: 'Pause', role: 'button' }]), true);
  assert.equal(playing([{ id: 3, label: 'Pause (k)', role: 'button' }]), true);
  assert.equal(playing([{ id: 3, label: 'Play', role: 'button' }]), false);
  assert.equal(playing([{ id: 3, label: 'IShowSpeed - Ronaldo meets Speed', role: 'link' }]), false);
}

// Both honest lines name the fallback or the doubt, so neither is silence and neither claims a success.
assert.match(nothingFound('IShowSpeed'), /click the first one/);
assert.match(nothingFound('IShowSpeed'), /could not find/);
assert.match(unconfirmed('Some Video'), /could not confirm/);
assert.match(unconfirmed('Some Video'), /Some Video/);
