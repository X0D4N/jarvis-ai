// A preload that makes the child think it runs on another platform, so the Windows and macOS paths can be exercised
// on a Linux runner. Only what the sidecar reads at startup (process.platform) changes.
const want = process.env.JARVIS_FAKE_PLATFORM;
if (want) Object.defineProperty(process, 'platform', { value: want });
