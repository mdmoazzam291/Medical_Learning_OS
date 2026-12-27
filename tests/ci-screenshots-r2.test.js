import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BUCKET, COMMENT_MARKER, LINK_SECONDS, commentBody, contactSheets, findOwnComment, keyPrefix, main, missingInputs, r2Endpoint
} from '../scripts/publish-layout-screenshots.js';

// ADR-219: CI layout screenshots go to the private R2 bucket and one pull request comment.

test('bucket, link lifetime and object prefix follow the owner brief', () => {
  assert.equal(BUCKET, 'mlos-ci-screenshots');
  assert.equal(LINK_SECONDS, 604800);
  assert.equal(keyPrefix(615, '123456789'), 'pr-615/123456789/');
  for (const [pr, run] of [['', '1'], ['0', '1'], ['1/../x', '1'], ['12', 'abc'], [undefined, '1']]) assert.throws(() => keyPrefix(pr, run));
});

test('the R2 endpoint is built only from a 32-character account ID', () => {
  assert.equal(r2Endpoint('0123456789abcdef0123456789ABCDEF'), 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com');
  for (const id of ['', 'example.com/', '0123', 'g'.repeat(32), undefined]) assert.equal(r2Endpoint(id), null);
});

test('missing secrets are reported separately from missing run context', () => {
  const full = { SCREENSHOT_ROOT: '/tmp/x', PR_NUMBER: '1', GITHUB_RUN_ID: '2', GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a', AWS_ACCESS_KEY_ID: 'k', AWS_SECRET_ACCESS_KEY: 's' };
  assert.deepEqual(missingInputs(full), { secrets: [], run: [] });
  // Dependabot and forked pull requests receive empty strings for secrets.
  assert.deepEqual(missingInputs({ ...full, AWS_ACCESS_KEY_ID: '', AWS_SECRET_ACCESS_KEY: ' ' }).secrets, ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY']);
  assert.deepEqual(missingInputs({ ...full, PR_NUMBER: '' }).run, ['PR_NUMBER']);
});

test('only the layout check contact sheets are linked', () => {
  assert.deepEqual(contactSheets(['home-390x844.png', 'sheet-study.png', 'layout-report.json', 'sheet-home.png', 'failed-home-390x844.png', 'sheet-../x.png']), ['sheet-home.png', 'sheet-study.png']);
});

test('the comment is found again only when the Actions bot wrote it with the marker', () => {
  const own = { id: 3, user: { login: 'github-actions[bot]' }, body: COMMENT_MARKER + '\nold' };
  assert.equal(findOwnComment([{ id: 1, user: { login: 'someone' }, body: COMMENT_MARKER }, { id: 2, user: { login: 'github-actions[bot]' }, body: 'other' }, own]), own);
  assert.equal(findOwnComment([{ id: 1, user: { login: 'someone' }, body: COMMENT_MARKER }]), undefined);
});

test('the comment lists every contact sheet and the zip, says the learner is synthetic and when links expire', () => {
  const body = commentBody({
    links: [{ name: 'sheet-home.png', url: 'https://example.invalid/home' }, { name: 'sheet-study-answer.png', url: 'https://example.invalid/study' }],
    zip: 'https://example.invalid/zip',
    runUrl: 'https://github.com/o/r/actions/runs/42',
    sha: '0123456789abcdef',
    expiresAt: new Date('2026-12-20T10:00:00Z')
  });
  assert.ok(body.startsWith(COMMENT_MARKER));
  assert.match(body, /\[home\]\(https:\/\/example\.invalid\/home\)/);
  assert.match(body, /\[study-answer\]\(https:\/\/example\.invalid\/study\)/);
  assert.match(body, /layout-screenshots\.zip\]\(https:\/\/example\.invalid\/zip\)/);
  assert.match(body, /synthetic test learner/);
  assert.match(body, /2026-12-20 10:00 UTC/);
  assert.match(body, /`0123456`/);
  assert.doesNotMatch(commentBody({ links: [], zip: null, runUrl: 'https://github.com/o/r/actions/runs/42', sha: '', expiresAt: new Date(0) }), /``/);
});

test('without secrets or screenshots the step skips with a notice and never throws', async () => {
  const logs = [];
  const original = console.log;
  console.log = line => logs.push(String(line));
  try {
    await main({ SCREENSHOT_ROOT: '/nonexistent', PR_NUMBER: '1', GITHUB_RUN_ID: '2', GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: '', AWS_ACCESS_KEY_ID: '', AWS_SECRET_ACCESS_KEY: '' });
    const root = mkdtempSync(join(tmpdir(), 'mlos-shots-'));
    mkdirSync(join(root, 'layout'));
    writeFileSync(join(root, 'layout', 'home-390x844.png'), '');
    await main({ SCREENSHOT_ROOT: root, PR_NUMBER: '1', GITHUB_RUN_ID: '2', GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32), AWS_ACCESS_KEY_ID: 'k', AWS_SECRET_ACCESS_KEY: 's' });
    await main({ SCREENSHOT_ROOT: root, PR_NUMBER: '1', GITHUB_RUN_ID: '2', GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'not-an-id', AWS_ACCESS_KEY_ID: 'k', AWS_SECRET_ACCESS_KEY: 's' });
  } finally {
    console.log = original;
  }
  assert.match(logs[0], /^::notice .*AWS_ACCESS_KEY_ID/);
  assert.match(logs[1], /^::notice .*no contact sheets/);
  assert.match(logs[2], /^::notice .*32-character/);
});

test('CI publishes after the layout check without failing the build and keeps the artifact fallback', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const browser = ci.slice(ci.indexOf('\n  browser:'));
  assert.match(browser, /permissions:\n\s+contents: read\n\s+pull-requests: write/);
  assert.match(browser, /persist-credentials: false/);
  const layout = browser.indexOf('node scripts/layout-browser-check.js');
  const publish = browser.indexOf('node scripts/publish-layout-screenshots.js');
  const fallback = browser.indexOf('name: layout-screenshots');
  assert.ok(layout > 0 && publish > layout && fallback > publish, 'layout check, then R2 publish, then artifact fallback');
  const step = browser.slice(browser.lastIndexOf('- name:', publish), publish);
  assert.match(step, /^\s*if: always\(\) && github\.event_name == 'pull_request' && toJSON\(github\.event\.pull_request\.draft\) == 'false'\s*$/m);
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /secrets\.R2_SCREENSHOTS_ACCESS_KEY_ID/);
  assert.match(step, /secrets\.R2_SCREENSHOTS_SECRET_ACCESS_KEY/);
  assert.match(step, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  const artifact = browser.slice(publish, fallback);
  assert.match(artifact, /continue-on-error: true/);
  // Secrets reach only the publish step, never the steps that run the pages.
  assert.equal((browser.match(/secrets\./g) || []).length, 3);
});
