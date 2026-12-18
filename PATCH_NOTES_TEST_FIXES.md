# Patch notes — MediaEase test-failure fixes

This patch addresses concrete issues found in the supplied Playwright report and source:

1. **WebM fixture generation:** `includeAudio` is now passed into `page.evaluate` as a serializable argument. Previously the browser callback referenced a Node-side variable that is not available in the page context, causing the WebM-dependent tests to fail before exercising the app.
2. **Fade controls:** the fade tool now shows only Fade in / Fade out controls. The previous UI also showed trim Start / End controls, so the test's first two inputs changed the trim range to 0.1–0.1 seconds and caused processing to fail with an invalid range.
3. **Sample-rate display:** audio sample rates are displayed without locale grouping (for example, `8000 Hz`), consistently in the upload metadata and metadata tools.
4. **Stable test selectors:** audio/video error assertions now target `.error-message` rather than the broad ARIA `alert` role, which could also match Next.js's route announcer.
5. **Metadata assertions:** sample-rate labels are scoped to `.details-grid` and matched exactly to avoid strict-mode collisions with explanatory copy.
6. **Reset assertion:** the test now checks that the visible dropzone returns and the file input remains available. The file input is intentionally hidden inside the styled dropzone, so requiring it to be visible was incorrect.

No unrelated product features, routes, design, processing algorithms, or build configuration were intentionally changed.

## Follow-up fixes from the 50/57 Playwright run

- Audio metadata now reads the original WAV `fmt ` chunk for sample rate and channel count. Web Audio's `decodeAudioData()` may resample to the browser AudioContext rate, which is not the source file's metadata.
- The WebM fixture helper resumes its AudioContext before recording an audio track.
- Video metadata assertions use the exact `Duration` field rather than a broad text match that also matched explanatory copy.
- The captureStream-unavailable test now shadows capture methods on the actual video element, matching where browsers expose the method through their prototype chain.
- The static-export dynamic tool route explicitly sets `dynamicParams = false`.

Validation note: this follow-up patch has not been run through the full Playwright suite in this environment because dependency installation timed out. Run `npm install` and `npm run test:full` locally before deployment.
