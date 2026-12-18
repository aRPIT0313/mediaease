# MediaEase — Vercel Deployment

## 1. Prepare the project

1. Install Node.js 22 LTS.
2. Run `npm ci` in the project root (or `npm install` if no lockfile is present).
3. Copy `.env.example` to `.env.local` for local development.
4. Set `NEXT_PUBLIC_SITE_URL` to the final HTTPS domain before the production build.
5. Run `npm run build` and confirm the `out/` folder is generated.

## 2. Deploy to Vercel

1. Push the project to a Git repository you control.
2. In Vercel, import that repository.
3. Select the Next.js framework preset.
4. Set the production environment variable `NEXT_PUBLIC_SITE_URL=https://your-domain.example`.
5. Keep `NEXT_PUBLIC_ADS_ENABLED=false` unless an approved ad provider is integrated and its privacy disclosures are added.
6. Deploy. The project uses Next.js static export and produces static assets in `out/`.
7. Attach the production domain and verify HTTPS.

If Vercel's preset does not automatically publish the static export, set the output directory to `out` while retaining `npm run build` as the build command.

## 3. Post-deployment checks

- Open `/`, all 20 tool URLs, `/privacy/`, `/terms/`, `/about/`, `/contact/` and a random invalid URL.
- Verify `/sitemap.xml` and `/robots.txt` use the production hostname.
- Inspect canonical tags and Open Graph metadata on at least three tool pages.
- Test representative files on current Chrome, Edge, Firefox and Safari, desktop and mobile.
- Verify the network panel contains no media file upload requests. The GIF tool may fetch FFmpeg JavaScript/WASM assets from unpkg when the user starts conversion.
- Test a file near the configured limit and a file larger than 250 MB.
- Confirm that download output opens correctly in a separate media player.

## 4. Static hosting headers

The current implementation uses single-threaded FFmpeg.wasm and does not require cross-origin isolation. If you later switch to a multithreaded FFmpeg core, configure the required COOP/COEP headers and verify all third-party resources remain compatible.

## 5. Before public launch

- Replace the example canonical domain.
- Replace the Contact page placeholder with a monitored support address.
- Complete cross-browser/device QA and review the test report.
- Pin and preferably self-host the FFmpeg core/WASM assets for supply-chain stability.
- Review the Privacy Policy and Terms with the actual operator details and hosting configuration.


## 6. Run automated release checks

```bash
npm install
npx playwright install --with-deps chromium
npm run test:full
```

Review `test-results/FULL_RELEASE_REPORT.md` and the interactive `test-results/html/index.html`. A non-zero exit means the release gate failed. For the browser matrix, install Chromium, Firefox and WebKit, then run `npm run test:full:all`; this also includes Pixel 7 mobile emulation. Physical iOS/Android and constrained-memory testing remain required.
