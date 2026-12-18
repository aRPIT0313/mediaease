# MediaEase

A static Next.js 15 + TypeScript + Tailwind v4 application for browser-based audio/video utilities. The deployment target is Vercel static hosting (`output: export`). No application backend, database, authentication or media upload endpoint is included.

## Requirements

- Node.js 20.9+ (Node 22 LTS recommended)
- npm 10+
- A modern browser. Chrome/Edge generally provide the broadest MediaRecorder support; Safari and Firefox support varies by codec and API.

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000.

## Production build

```bash
npm ci
npm run build
```

The static export is written to `out/`. Deploy the `out` directory to Vercel or another static host. In Vercel, use the Next.js framework preset and the normal `npm run build` command; the exported static assets are generated in `out/`.

## Environment variables

| Variable | Required | Description |
|---|---:|---|
| `NEXT_PUBLIC_SITE_URL` | Yes for production SEO | Public canonical origin, e.g. `https://mediaease.example`. Used by metadata, sitemap and robots. |
| `NEXT_PUBLIC_ADS_ENABLED` | No | Reserved for a future approved ad integration. Ads are not implemented or loaded. Keep `false`. |
| `NEXT_PUBLIC_AD_CLIENT` | No | Reserved; currently unused. |

No secrets are required. Do not add private API keys: this project has no backend.

## Architecture

- `app/`: App Router pages, static metadata, sitemap, robots, legal pages and 404.
- `components/ToolWorkspace.tsx`: client-side file selection, preview, processing UI and cleanup.
- `lib/media.ts`: Web Audio decode, PCM WAV writer, audio operations, blob download helper.
- `lib/tools.ts`: tool catalogue, instructions, formats and limitations.
- FFmpeg.wasm is dynamically imported only on the Video to GIF tool. Its core/WASM files are fetched only after conversion is requested.

Media files are processed in the browser. There is no server upload route. The application applies a 250 MB per-file safety limit, revokes object URLs and stops MediaRecorder tracks after capture. Audio operations decode into memory, so practical file limits may be lower on phones or memory-constrained devices.

## Implemented operation matrix

| Tool | Current behavior | Export |
|---|---|---|
| Audio Trimmer / Cutter | Web Audio decode + time-range slice | PCM WAV |
| Audio Merger | Concatenates selected decoded audio files | PCM WAV |
| Audio Converter | Browser decode and PCM export | PCM WAV (not MP3/AAC) |
| Audio Speed Changer | Resamples decoded samples; pitch changes with speed | PCM WAV |
| Audio Volume Changer | Applies gain | PCM WAV |
| Audio Fade In/Out | Applies linear fades | PCM WAV |
| Audio Metadata / Duration / Channels | Browser decode and technical properties | No output file |
| Video Trimmer | Canvas + MediaRecorder real-time capture | WebM; browser support required |
| Video Muter | Canvas recording without audio track | WebM |
| Video Speed Changer | Real-time playback-rate capture | WebM |
| Video to GIF | Lazy FFmpeg.wasm conversion, max 8-second segment, 480px width | GIF |
| Video Frame / Thumbnail Extractor | Canvas snapshot at current playback position | PNG |
| Video Metadata / Resolution | HTMLVideoElement metadata | No output file |
| Video Audio Extractor | Captures the playable audio track with MediaRecorder | WebM audio; browser support required |
| Video Rotator | Canvas rotation + MediaRecorder | WebM |

## Important known limitations before public launch

1. Video speed selection is applied through the media element playback rate, but real-time capture may be inaccurate for some browsers and audio tracks.
3. Video operations depend on `HTMLVideoElement.captureStream`, canvas capture and `MediaRecorder`. Unsupported browsers show a clear error.
4. The Video Muter/Rotator/Trimmer/Speed tools re-encode in real time to WebM; they do not preserve the source codec or all metadata.
5. Audio Merger accepts up to 10 files with a combined input size no greater than 250 MB in the file picker; drag/drop currently selects only the first dropped file.
6. Audio tag metadata such as artist/album is not parsed. The metadata viewer reports decoded technical properties.
7. GIF conversion loads FFmpeg core from unpkg on demand. For stronger supply-chain control, self-host pinned FFmpeg core assets in `public/` and update `runGif` URLs.
8. Reserved ad placeholders may render, but no ad provider or ad script is loaded until configured.
9. Contact page contains a launch placeholder. Add a monitored support address before publication.
10. Add browser automation and real-device testing before treating this as production-certified. This environment can validate compilation but cannot certify codecs, memory behavior or mobile Safari capture.

## Dependency list

Runtime: `next`, `react`, `react-dom`, `lucide-react`, `@ffmpeg/ffmpeg`, `@ffmpeg/util`.
Development: `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `tailwindcss`, `@tailwindcss/postcss`, `@playwright/test`, `cross-env`.

## SEO

Each tool page has unique title/description, canonical URL, Open Graph metadata, H1, instructions, supported-format notes, browser limitations, FAQs, related links and BreadcrumbList JSON-LD. `app/sitemap.ts` and `app/robots.ts` generate sitemap.xml and robots.txt. Set `NEXT_PUBLIC_SITE_URL` to the actual production domain; replace the example domain before launch.


## Automated browser testing

The Playwright suite defines 57 scenarios covering all 20 tool routes, technical SEO, legal pages, responsive layout, WAV processing and output integrity, MP3/OGG/M4A compatibility outcomes, generated WebM and MP4/H.264 video checks, frame/thumbnail downloads, recording-based video tools, GIF failure handling, unsupported media, drag/drop, progress, cancellation, reset, object URL cleanup, privacy network monitoring and file-size/cleanup source guards.

Install dependencies and Chromium: 

```bash
npm install
npx playwright install --with-deps chromium
```

Run the full release gate:

```bash
npm run test:full
```

This runs `npm run lint`, `npm run build` and the Playwright suite, then generates `test-results/FULL_RELEASE_REPORT.md`. Browser test outputs include `test-results/html/index.html`, `test-results/report.json`, `test-results/junit.xml` and failure artifacts. A non-zero exit means at least one stage failed.

Optional Chromium + Firefox + WebKit + Pixel 7 mobile-emulation run:

```bash
npx playwright install chromium firefox webkit
npm run test:full:all
```

The suite has not passed in the authoring environment because dependencies were not installed there. Run it locally and review the generated report. Physical iOS Safari, Android Chrome, low-memory devices and long-duration media still need device testing. A green automated run is not universal codec certification.
