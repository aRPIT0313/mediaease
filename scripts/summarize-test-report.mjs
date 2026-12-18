import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const input = path.resolve('test-results/report.json');
const outputDir = path.resolve('test-results');
const output = path.join(outputDir, 'AUTOMATED_TEST_REPORT.md');
if (!fs.existsSync(input)) {
  console.error('Missing test-results/report.json. Run `npm run test:e2e` first.');
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(input, 'utf8'));
const counts = { passed: 0, failed: 0, skipped: 0, timedOut: 0, interrupted: 0 };
const failures = [];
const walk = (suite, parents = []) => {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const result = test.results?.at(-1);
      const status = result?.status ?? test.status ?? 'skipped';
      if (status === 'passed' || status === 'expected') counts.passed++;
      else if (status === 'skipped' || status === 'pending') counts.skipped++;
      else if (status === 'timedOut') { counts.timedOut++; failures.push({ title: [...parents, spec.title].join(' › '), error: result?.error?.message ?? 'Timed out' }); }
      else if (status === 'interrupted') counts.interrupted++;
      else { counts.failed++; failures.push({ title: [...parents, spec.title].join(' › '), error: result?.error?.message ?? status }); }
    }
  }
  for (const child of suite.suites ?? []) walk(child, [...parents, child.title]);
};
for (const suite of report.suites ?? []) walk(suite);
const total = counts.passed + counts.failed + counts.skipped + counts.timedOut + counts.interrupted;
const browserProjects = (report.config?.projects ?? []).map(p => p.name).join(', ') || 'Not recorded';
const lines = [
  '# MediaEase — Automated Test Report', '',
  `- Generated: ${new Date().toISOString()}`,
  `- Host: ${os.platform()} ${os.release()} (${os.arch()})`,
  `- Node: ${process.version}`,
  `- Browser project(s): ${browserProjects}`,
  `- Test cases: ${total}`,
  '', '## Results', '',
  '| Status | Count |', '|---|---:|',
  `| Passed | ${counts.passed} |`, `| Failed | ${counts.failed} |`,
  `| Timed out | ${counts.timedOut} |`, `| Skipped | ${counts.skipped} |`,
  `| Interrupted | ${counts.interrupted} |`, '',
  `**Overall:** ${counts.failed + counts.timedOut + counts.interrupted === 0 ? 'No test failures recorded' : 'Failures require investigation'}.`, '',
  '## Failed / timed-out tests', '',
  ...(failures.length ? failures.flatMap(f => [`### ${f.title}`, '', '```text', String(f.error).slice(0, 3000), '```', '']) : ['No failed or timed-out test cases.']),
  '## Report artifacts', '',
  '- `html/index.html` — interactive Playwright report',
  '- `report.json` — machine-readable test results',
  '- `junit.xml` — CI-compatible JUnit report',
  '- `artifacts/` — traces, screenshots and videos for failures', '',
  '## Scope and caveats', '',
  '- This report covers automated browser checks only; it is not a guarantee of support for every codec or physical device.',
  '- Run with `PW_BROWSERS=all` after installing Chromium, Firefox and WebKit to expand browser coverage.',
  '- Real mobile hardware, low-memory devices, iOS Safari and Android Chrome still require device testing.',
  '- GIF conversion test deliberately blocks the remote FFmpeg core and verifies graceful error handling; successful GIF encoding should be tested separately with network access.',
  '',
];
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(output, lines.join('\n'));
console.log(`Wrote ${output}`);
console.log(`Total ${total} | Passed ${counts.passed} | Failed ${counts.failed} | Skipped ${counts.skipped} | Timed out ${counts.timedOut}`);
if (counts.failed + counts.timedOut + counts.interrupted > 0) process.exitCode = 2;
