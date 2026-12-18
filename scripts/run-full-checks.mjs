import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const results = path.join(root, 'test-results');
const logs = path.join(results, 'logs');
fs.mkdirSync(logs, { recursive: true });
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const steps = [
  ['TypeScript check', ['run', 'lint']],
  ['Next.js production build', ['run', 'build']],
  ['Playwright browser suite', ['run', 'test:e2e']],
];
const outcomes = [];
for (const [label, args] of steps) {
  console.log(`\n===== ${label} =====`);
  const logName = args[1].replace(/[^a-z0-9_-]/gi, '-');
  const result = spawnSync(npm, args, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' }, maxBuffer: 20 * 1024 * 1024 });
  const combined = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  fs.writeFileSync(path.join(logs, `${logName}.log`), combined);
  process.stdout.write(combined);
  const status = result.error ? 'ERROR' : result.status === 0 ? 'PASS' : 'FAIL';
  outcomes.push({ label, status, exitCode: result.status, error: result.error?.message, details: status === 'PASS' ? '' : combined.split('\n').slice(-14).join('\n').trim() });
  console.log(`===== ${label}: ${status} =====`);
}

const jsonReport = path.join(results, 'report.json');
if (fs.existsSync(jsonReport)) {
  const summary = spawnSync(process.execPath, [path.join(root, 'scripts/summarize-test-report.mjs')], { cwd: root, encoding: 'utf8' });
  process.stdout.write(summary.stdout ?? '');
  process.stderr.write(summary.stderr ?? '');
  outcomes.push({ label: 'Playwright report generation', status: summary.status === 0 ? 'PASS' : 'FAIL', exitCode: summary.status });
} else {
  console.log('No Playwright JSON report was produced; browser report generation skipped.');
}

const allPass = outcomes.every(x => x.status === 'PASS');
const lines = [
  '# MediaEase — Full Release Verification Report', '',
  `- Generated: ${new Date().toISOString()}`,
  `- Platform: ${process.platform} ${process.arch}`,
  `- Node: ${process.version}`,
  `- Overall: **${allPass ? 'PASS' : 'NOT PASSED'}**`, '',
  '## Pipeline results', '',
  '| Stage | Result | Exit code |', '|---|---|---:|',
  ...outcomes.map(x => `| ${x.label} | ${x.status} | ${x.exitCode ?? '—'} |`), '',
  ...outcomes.filter(x => x.status !== 'PASS').flatMap(x => [`### ${x.label} — ${x.status}`, '', '```text', x.details || x.error || 'No additional diagnostic captured.', '```', '']),
  '## Logs and browser artifacts', '',
  '- `logs/lint.log`', '- `logs/build.log`', '- `logs/test-e2e.log`',
  '- `AUTOMATED_TEST_REPORT.md` (when Playwright JSON output exists)',
  '- `html/index.html`, `report.json`, `junit.xml`, `artifacts/` (Playwright outputs)', '',
  '## Release gate', '',
  allPass
    ? 'All configured automated stages completed successfully. Review the detailed browser report and perform physical mobile/device QA before public release.'
    : 'Do not treat this build as release-ready. Review each failed stage log, fix the issue, and rerun `npm run test:full`.', '',
];
fs.mkdirSync(results, { recursive: true });
fs.writeFileSync(path.join(results, 'FULL_RELEASE_REPORT.md'), lines.join('\n'));
console.log(`\nWrote ${path.join(results, 'FULL_RELEASE_REPORT.md')}`);
if (!allPass) process.exitCode = 1;
