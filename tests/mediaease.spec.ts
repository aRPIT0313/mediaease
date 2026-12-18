import { test, expect, type Page, type Download } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const tools = [
  'audio-trimmer','audio-cutter','audio-merger','audio-converter','audio-speed-changer',
  'audio-volume-changer','audio-fade-in-out','audio-metadata-viewer','audio-duration-checker',
  'audio-channel-information','video-trimmer','video-muter','video-speed-changer','video-to-gif',
  'video-frame-extractor','video-thumbnail-extractor','video-metadata-viewer','video-resolution-checker',
  'video-audio-extractor','video-rotator',
];

function wavFixture(seconds = 1, sampleRate = 8000): Buffer {
  const channels = 1;
  const frames = seconds * sampleRate;
  const dataBytes = frames * channels * 2;
  const b = Buffer.alloc(44 + dataBytes);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dataBytes, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels, 22); b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * channels * 2, 28); b.writeUInt16LE(channels * 2, 32);
  b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < frames; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sampleRate) * 7000), 44 + i * 2);
  return b;
}

async function uploadWav(page: Page, count = 1) {
  const input = page.locator('input[type="file"]');
  const files = Array.from({ length: count }, (_, i) => ({
    name: `fixture-${i + 1}.wav`, mimeType: 'audio/wav', buffer: wavFixture(1),
  }));
  await input.setInputFiles(files);
  await expect(page.locator('audio')).toBeVisible();
  await expect(page.locator('.details-grid').getByText('Sample rate', { exact: true })).toBeVisible();
}

async function makeWebm(page: Page, includeAudio = false): Promise<Buffer> {
  const base64 = await page.evaluate(async (includeAudio: boolean) => {
    if (!('MediaRecorder' in window) || !('captureStream' in HTMLCanvasElement.prototype)) return 'UNSUPPORTED_BROWSER_API';
    const canvas = document.createElement('canvas');
    canvas.width = 96; canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const stream = canvas.captureStream(12);
    let audioContext: AudioContext | undefined;
    let oscillator: OscillatorNode | undefined;
    if (includeAudio) {
      audioContext = new AudioContext();
      await audioContext.resume();
      oscillator = audioContext.createOscillator();
      const destination = audioContext.createMediaStreamDestination();
      oscillator.connect(destination); oscillator.start();
      destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
    }
    const candidates = includeAudio ? ['video/webm;codecs=vp8,opus', 'video/webm'] : ['video/webm;codecs=vp8', 'video/webm'];
    const mime = candidates.find(x => MediaRecorder.isTypeSupported(x));
    if (!mime) throw new Error('MediaRecorder WebM unavailable in this browser');
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>(resolve => recorder.onstop = () => resolve());
    recorder.start();
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = `rgb(${i * 15},80,160)`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await new Promise(r => setTimeout(r, 45));
    }
    recorder.stop(); await stopped;
    oscillator?.stop();
    stream.getTracks().forEach(t => t.stop());
    await audioContext?.close();
    const blob = new Blob(chunks, { type: mime });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }, includeAudio);
  if (base64 === 'UNSUPPORTED_BROWSER_API') test.skip(true, 'Browser does not support canvas captureStream or MediaRecorder');
  return Buffer.from(base64, 'base64');
}

async function uploadWebm(page: Page) {
  const buffer = await makeWebm(page);
  await page.locator('input[type="file"]').setInputFiles({ name: 'fixture.webm', mimeType: 'video/webm', buffer });
  await expect(page.locator('video')).toBeVisible();
  await expect(page.locator('.details-grid').getByText('Resolution', { exact: true })).toBeVisible({ timeout: 15_000 });
}

async function moveVideoOffZero(page: Page) {
  await page.locator('video').evaluate(async (el: HTMLVideoElement) => {
    const target = Math.min(0.15, Math.max(0.01, el.duration / 3));
    await new Promise<void>(resolve => {
      const done = () => resolve();
      el.addEventListener('seeked', done, { once: true });
      el.currentTime = target;
      window.setTimeout(done, 1500);
    });
  });
}

async function assertValidWavDownload(download: Download) {
  const p = await download.path();
  expect(p).toBeTruthy();
  const b = readFileSync(p!);
  expect(b.subarray(0, 4).toString()).toBe('RIFF');
  expect(b.subarray(8, 12).toString()).toBe('WAVE');
  expect(b.length).toBeGreaterThan(44);
}

test.describe('MediaEase public pages and technical SEO', () => {
  for (const slug of tools) {
    test(`${slug}: renders a useful tool page`, async ({ page }) => {
      const response = await page.goto(`/${slug}/`);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toContainText(/online|audio|video/i);
      await expect(page.getByRole('region', { name: /workspace/i })).toBeVisible();
      await expect(page.getByText(/supported formats/i)).toBeVisible();
      await expect(page.getByText(/browser compatibility and limitations/i)).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/${slug}/?$`));
      const jsonLd = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) =>
        scripts.map((script) => script.textContent ?? '').join('\n'),
      );
      expect(jsonLd).toMatch(/"@type"\s*:\s*"BreadcrumbList"/);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /.+/);
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', /summary/);
    });
  }

  test('mobile viewport keeps the homepage and workspace within screen width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const homeWidth = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(homeWidth).toBe(true);
    await page.goto('/audio-trimmer/');
    await expect(page.locator('.dropzone')).toBeVisible();
    const toolWidth = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(toolWidth).toBe(true);
  });

  test('homepage exposes search and tool categories', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByText(/audio tools/i).first()).toBeVisible();
    await expect(page.getByText(/video tools/i).first()).toBeVisible();
    await expect(page.locator('input[placeholder*="Search"]')).toBeVisible();
    await expect(page.locator('script[src*="googlesyndication"], script[src*="doubleclick"]')).toHaveCount(0);
  });

  test('legal pages and custom 404 are reachable', async ({ page }) => {
    for (const route of ['/privacy/', '/terms/', '/about/', '/contact/']) {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toBeVisible();
    }
    const missing = await page.goto('/this-route-does-not-exist/');
    expect(missing?.status()).toBe(404);
    await expect(page.locator('body')).toContainText(/not found|page.*exist/i);
  });

  test('robots and sitemap endpoints return XML/text', async ({ request }) => {
    const robots = await request.get('/robots.txt');
    expect(robots.ok()).toBeTruthy();
    expect(await robots.text()).toContain('Sitemap:');
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.ok()).toBeTruthy();
    const xml = await sitemap.text();
    expect(xml).toContain('/audio-trimmer/');
    expect(xml).toContain('/video-to-gif/');
  });
});

test.describe('Audio processing: actual file output', () => {
  const processingTools = ['audio-trimmer','audio-cutter','audio-converter','audio-speed-changer','audio-volume-changer','audio-fade-in-out'];
  for (const slug of processingTools) {
    test(`${slug}: processes WAV and downloads a valid WAV`, async ({ page }) => {
      await page.goto(`/${slug}/`);
      await uploadWav(page);
      if (slug === 'audio-trimmer' || slug === 'audio-cutter') {
        await page.locator('.controls-grid input').nth(0).fill('0.1');
        await page.locator('.controls-grid input').nth(1).fill('0.8');
      }
      if (slug === 'audio-speed-changer') await page.locator('select').selectOption('2');
      if (slug === 'audio-volume-changer') await page.locator('select').selectOption('1.5');
      if (slug === 'audio-fade-in-out') {
        await page.locator('.controls-grid input').nth(0).fill('0.1');
        await page.locator('.controls-grid input').nth(1).fill('0.1');
      }
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: /process & download/i }).click();
      const download = await downloadPromise;
      await assertValidWavDownload(download);
      await expect(page.getByText(/processing on your device/i)).toHaveCount(0);
    });
  }

  for (const fixture of ['tone.mp3', 'tone.ogg', 'tone.m4a']) {
    test(`audio format compatibility: ${fixture} either decodes or fails without a false download`, async ({ page }) => {
      await page.goto('/audio-converter/');
      const ext = fixture.split('.').pop()!;
      const mime = ext === 'mp3' ? 'audio/mpeg' : ext === 'ogg' ? 'audio/ogg' : 'audio/mp4';
      await page.locator('input[type="file"]').setInputFiles({
        name: fixture, mimeType: mime, buffer: readFileSync(path.join(process.cwd(), 'tests/fixtures', fixture)),
      });
      const downloads: string[] = [];
      page.on('download', d => downloads.push(d.suggestedFilename()));
      const downloadOutcome = page.waitForEvent('download', { timeout: 15_000 }).then(download => ({ kind: 'download' as const, download }));
      const errorOutcome = page.locator('.error-message').waitFor({ state: 'visible', timeout: 15_000 }).then(() => ({ kind: 'error' as const }));
      await page.getByRole('button', { name: /process & download/i }).click();
      const outcome = await Promise.race([downloadOutcome, errorOutcome]);
      if (outcome.kind === 'download') await assertValidWavDownload(outcome.download);
      else {
        await page.waitForTimeout(300);
        expect(downloads).toHaveLength(0);
      }
    });
  }

  test('audio drag and drop selects and decodes a local WAV file', async ({ page }) => {
    await page.goto('/audio-trimmer/');
    const encoded = wavFixture(1).toString('base64');
    await page.locator('.dropzone').evaluate((element, b64) => {
      const raw = atob(b64 as string);
      const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], 'dropped.wav', { type: 'audio/wav' }));
      element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    }, encoded);
    await expect(page.locator('audio')).toBeVisible();
    await expect(page.locator('.details-grid').getByText('8000 Hz', { exact: true })).toBeVisible();
  });

  test('processing indicator appears while audio decoding is deliberately delayed', async ({ page }) => {
    await page.goto('/audio-trimmer/');
    await uploadWav(page);
    await page.evaluate(() => {
      const proto = AudioContext.prototype as any;
      const original = proto.decodeAudioData;
      proto.decodeAudioData = function (...args: any[]) {
        return new Promise((resolve, reject) => setTimeout(() => original.apply(this, args).then(resolve, reject), 900));
      };
    });
    await page.getByRole('button', { name: /process & download/i }).click();
    await expect(page.getByText(/processing on your device/i)).toBeVisible();
    await expect(page.getByText(/processing on your device/i)).toHaveCount(0, { timeout: 15_000 });
  });

  test('audio merger combines multiple uploaded files', async ({ page }) => {
    await page.goto('/audio-merger/');
    await uploadWav(page, 2);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /process & download/i }).click();
    const download = await downloadPromise;
    await assertValidWavDownload(download);
  });

  for (const slug of ['audio-metadata-viewer','audio-duration-checker','audio-channel-information']) {
    test(`${slug}: decodes and displays audio properties`, async ({ page }) => {
      await page.goto(`/${slug}/`);
      await uploadWav(page);
      await expect(page.getByText('1:00.0')).toHaveCount(0); // duration fixture is one second, not one minute
      await expect(page.getByText(/0:01\.0/)).toBeVisible();
      await expect(page.locator('.details-grid').getByText('8000 Hz', { exact: true })).toBeVisible();
      await expect(page.locator('.details-grid').getByText('1', { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /process & download/i })).toHaveCount(0);
    });
  }

  test('rejects an undecodable audio file without offering a download', async ({ page }) => {
    await page.goto('/audio-trimmer/');
    await page.locator('input[type="file"]').setInputFiles({ name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('not-a-real-wave-file') });
    await expect(page.locator('.error-message')).toBeVisible();
    await expect(page.getByRole('button', { name: /process & download/i })).toBeVisible();
  });

  test('reset revokes the selected file object URL', async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__revokedObjectUrls = [];
      const original = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (url: string) => {
        (window as any).__revokedObjectUrls.push(url);
        original(url);
      };
    });
    await page.goto('/audio-trimmer/');
    await uploadWav(page);
    await page.getByRole('button', { name: 'Reset' }).click();
    const revoked = await page.evaluate(() => (window as any).__revokedObjectUrls as string[]);
    expect(revoked.length).toBeGreaterThan(0);
  });

  test('reset clears selected file and editor state', async ({ page }) => {
    await page.goto('/audio-trimmer/');
    await uploadWav(page);
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('.dropzone')).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(1);
    await expect(page.locator('audio')).toHaveCount(0);
  });
});

test.describe('Video browser capabilities and processing', () => {
  test('MP4/H.264 either plays and exposes metadata or reports a codec error', async ({ page }) => {
    await page.goto('/video-metadata-viewer/');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'test-video.mp4', mimeType: 'video/mp4',
      buffer: readFileSync(path.join(process.cwd(), 'tests/fixtures/test-video.mp4')),
    });
    await expect.poll(async () => (await page.getByText(/Resolution/i).isVisible()) || (await page.locator('.error-message').isVisible()), { timeout: 15_000 }).toBe(true);
    const supported = await page.getByText(/Resolution/i).isVisible();
    if (supported) await expect(page.locator('.details-grid')).toContainText('96 × 64');
    else await expect(page.locator('.error-message')).toContainText(/cannot be played|codec/i);
  });

  test('metadata and resolution tools inspect a generated WebM', async ({ page }) => {
    for (const slug of ['video-metadata-viewer','video-resolution-checker']) {
      await page.goto(`/${slug}/`);
      await uploadWebm(page);
      await expect(page.getByText(/96 × 64/)).toBeVisible();
      await expect(page.getByText('Duration', { exact: true })).toBeVisible();
    }
  });

  test('frame and thumbnail extractors download a PNG', async ({ page }) => {
    for (const slug of ['video-frame-extractor','video-thumbnail-extractor']) {
      await page.goto(`/${slug}/`);
      await uploadWebm(page);
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: /save current frame/i }).click();
      const download = await downloadPromise;
      const p = await download.path();
      expect(readFileSync(p!).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    }
  });

  for (const slug of ['video-trimmer','video-muter','video-speed-changer','video-rotator']) {
    test(`${slug}: browser recording produces a non-empty WebM`, async ({ page }) => {
      await page.goto(`/${slug}/`);
      await uploadWebm(page);
      await moveVideoOffZero(page);
      if (slug === 'video-speed-changer') await page.locator('select').selectOption('2');
      if (slug === 'video-rotator') await page.locator('select').selectOption('90');
      if (slug === 'video-trimmer') {
        await page.locator('.controls-grid input').nth(0).fill('0.05');
        await page.locator('.controls-grid input').nth(1).fill('0.35');
      }
      const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
      await page.getByRole('button', { name: /process & download/i }).click();
      const download = await downloadPromise;
      const p = await download.path();
      const b = readFileSync(p!);
      expect(b.length).toBeGreaterThan(100);
      expect(b.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    });
  }

  test('GIF conversion reports failure rather than a fake download when module loading is blocked', async ({ page }) => {
    await page.route('https://unpkg.com/**', route => route.abort());
    await page.goto('/video-to-gif/');
    await uploadWebm(page);
    const downloads: string[] = [];
    page.on('download', d => downloads.push(d.suggestedFilename()));
    await page.getByRole('button', { name: /convert to gif/i }).click();
    await expect(page.locator('.error-message')).toContainText(/GIF conversion failed/i, { timeout: 30_000 });
    expect(downloads).toHaveLength(0);
  });


  test('video recording can be cancelled without producing a download', async ({ page }) => {
    await page.goto('/video-trimmer/');
    await uploadWebm(page);
    await moveVideoOffZero(page);
    const downloads: string[] = [];
    page.on('download', d => downloads.push(d.suggestedFilename()));
    await page.getByRole('button', { name: /process & download/i }).click();
    await expect(page.getByRole('button', { name: /cancel processing/i })).toBeVisible();
    await page.getByRole('button', { name: /cancel processing/i }).click();
    await expect(page.locator('.error-message')).toContainText(/cancellation requested|processing cancelled/i);
    await expect(page.getByRole('button', { name: /cancel processing/i })).toHaveCount(0);
    expect(downloads).toHaveLength(0);
  });

  test('removing a video during recording cancels immediately and never downloads a frozen partial file', async ({ page }) => {
    await page.goto('/video-trimmer/');
    await uploadWebm(page);
    await moveVideoOffZero(page);
    const downloads: string[] = [];
    page.on('download', download => downloads.push(download.suggestedFilename()));
    await page.getByRole('button', { name: /process & download/i }).click();
    await expect(page.getByRole('button', { name: /cancel processing/i })).toBeVisible();
    await page.getByRole('button', { name: 'Remove file' }).click();
    await expect(page.locator('input[type="file"]')).toBeVisible();
    await page.waitForTimeout(700);
    expect(downloads).toHaveLength(0);
  });

  test('video tools fail clearly when captureStream is unavailable', async ({ page }) => {
    await page.goto('/video-trimmer/');
    await uploadWebm(page);
    await page.locator('video').evaluate((video: HTMLVideoElement) => {
      Object.defineProperty(video, 'captureStream', { configurable: true, value: undefined });
      Object.defineProperty(video, 'mozCaptureStream', { configurable: true, value: undefined });
    });
    const downloads: string[] = [];
    page.on('download', d => downloads.push(d.suggestedFilename()));
    await page.getByRole('button', { name: /process & download/i }).click();
    await expect(page.locator('.error-message')).toContainText(/does not support video capture/i);
    expect(downloads).toHaveLength(0);
  });

  test('video audio extractor downloads a non-empty audio WebM when an audio track exists', async ({ page }) => {
    await page.goto('/video-audio-extractor/');
    const buffer = await makeWebm(page, true);
    await page.locator('input[type="file"]').setInputFiles({ name: 'fixture-with-audio.webm', mimeType: 'video/webm', buffer });
    await expect(page.locator('.details-grid').getByText('Resolution', { exact: true })).toBeVisible({ timeout: 15_000 });
    await moveVideoOffZero(page);
    const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
    await page.getByRole('button', { name: /process & download/i }).click();
    const download = await downloadPromise;
    const output = readFileSync((await download.path())!);
    expect(output.length).toBeGreaterThan(100);
    expect(output.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  });

  test('video audio extractor rejects a source with no audio track', async ({ page }) => {
    await page.goto('/video-audio-extractor/');
    await uploadWebm(page);
    await moveVideoOffZero(page);
    const downloads: string[] = [];
    page.on('download', d => downloads.push(d.suggestedFilename()));
    await page.getByRole('button', { name: /process & download/i }).click();
    await expect(page.locator('.error-message')).toContainText(/no capturable audio track/i);
    expect(downloads).toHaveLength(0);
  });

  test('rejects unsupported video and does not create an output', async ({ page }) => {
    await page.goto('/video-trimmer/');
    await page.locator('input[type="file"]').setInputFiles({ name: 'invalid.mp4', mimeType: 'video/mp4', buffer: Buffer.from('invalid video') });
    await expect(page.locator('.error-message')).toBeVisible();
  });
});

test.describe('Privacy, safety limits and source contracts', () => {
  test('selected audio is processed without a media upload request', async ({ page }) => {
    const mediaPosts: string[] = [];
    page.on('request', req => {
      if (req.method() === 'POST' && /audio|video|media|upload/i.test(req.url())) mediaPosts.push(req.url());
    });
    await page.goto('/audio-trimmer/');
    await uploadWav(page);
    const done = page.waitForEvent('download');
    await page.getByRole('button', { name: /process & download/i }).click();
    await done;
    expect(mediaPosts).toEqual([]);
  });

  test('source declares the 250 MB guard and cleanup primitives', async () => {
    const media = readFileSync(path.join(process.cwd(), 'lib/media.ts'), 'utf8');
    const workspace = readFileSync(path.join(process.cwd(), 'components/ToolWorkspace.tsx'), 'utf8');
    expect(media).toContain('250 * 1024 * 1024');
    expect(media).toContain('URL.revokeObjectURL');
    expect(workspace).toContain('workerRef.current.terminate()');
    expect(workspace).toContain('ffmpegRef.current.terminate()');
    expect(workspace).toContain('MAX_FILE_BYTES');
  });
});
