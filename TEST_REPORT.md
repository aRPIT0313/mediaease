# MediaEase test report

## Latest user-run baseline (before follow-up patch)

- Playwright: 57 tests total; 50 passed; 7 failed.
- The prior failures for audio fade, MP3/OGG/M4A handling, reset behavior, and WebM recording were passing in this run.
- Remaining failures in that run: four audio sample-rate assertions (the UI showed the AudioContext's decoded/resampled rate instead of the WAV source rate), one broad video Duration locator, one captureStream-unavailable test that deleted the wrong prototype property, and one audio+video WebM fixture that did not reliably activate its audio context.

## Follow-up patch

Changes have been made for the remaining failures and the static-export dynamic-route warning. They are not marked as passing because the full test suite could not be rerun in this environment; `npm install` timed out.

Run locally:

```bash
npm install
npm run test:full
```
