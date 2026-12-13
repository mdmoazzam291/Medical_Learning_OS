// ADR-219: publish the CI layout screenshots of a pull request to the private Cloudflare R2 bucket
// mlos-ci-screenshots and post 7-day links as one pull request comment, updated on later runs.
// GitHub artifact storage is account-wide and full (ADR-214), so reviewers could not see layouts.
//
// Never fails the build: missing secrets (Dependabot, forked pull requests), a missing screenshot
// folder, an upload error or a comment error all end with a notice or warning and exit code 0.
// Screenshots come from scripts/layout-browser-check.js, which uses only the synthetic learner.
//
// Inputs (environment): SCREENSHOT_ROOT (the layout check's SCREENSHOT_DIR), PR_NUMBER,
// GITHUB_RUN_ID, GITHUB_REPOSITORY, GITHUB_SERVER_URL, GITHUB_TOKEN, CLOUDFLARE_ACCOUNT_ID,
// AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY (the R2_SCREENSHOTS_* repository secrets).
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

export const BUCKET = 'mlos-ci-screenshots';
export const LINK_SECONDS = 604800; // 7 days, the longest a SigV4 presigned link may last
export const COMMENT_MARKER = '<!-- mlos-ci-screenshots (ADR-219) -->';
const SECRET_INPUTS = ['CLOUDFLARE_ACCOUNT_ID', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'];
const RUN_INPUTS = ['SCREENSHOT_ROOT', 'PR_NUMBER', 'GITHUB_RUN_ID', 'GITHUB_REPOSITORY', 'GITHUB_TOKEN'];

/** Names of required inputs that are empty, split into secrets and run context. */
export function missingInputs(env) {
  const empty = name => !(typeof env[name] === 'string' && env[name].trim());
  return { secrets: SECRET_INPUTS.filter(empty), run: RUN_INPUTS.filter(empty) };
}

/** The R2 S3 endpoint for an account, or null when the account ID is not 32 hex characters. */
export function r2Endpoint(accountId) {
  const id = String(accountId ?? '').trim().toLowerCase();
  return /^[0-9a-f]{32}$/.test(id) ? `https://${id}.r2.cloudflarestorage.com` : null;
}

/** Object key prefix: pr-<number>/<run-id>/. Both parts must be plain positive integers. */
export function keyPrefix(prNumber, runId) {
  const pr = String(prNumber ?? '').trim();
  const id = String(runId ?? '').trim();
  if (!/^[1-9]\d*$/.test(pr) || !/^[1-9]\d*$/.test(id)) throw new Error('pull request number and run ID must be positive integers');
  return `pr-${pr}/${id}/`;
}

/** Contact sheets written by the layout check (layout/sheet-<page>.png), sorted by name. */
export function contactSheets(names) {
  return names.filter(name => /^sheet-[a-z0-9-]+\.png$/.test(name)).sort();
}

/** The single comment this job keeps up to date, or undefined. Only the Actions bot's own comment counts. */
export function findOwnComment(comments) {
  return comments.find(c => c?.user?.login === 'github-actions[bot]' && typeof c.body === 'string' && c.body.startsWith(COMMENT_MARKER));
}

/** Markdown body of the pull request comment. */
export function commentBody({ links, zip, runUrl, sha, expiresAt }) {
  const lines = [
    COMMENT_MARKER,
    '### Layout screenshots',
    '',
    `Contact sheets from the layout check (synthetic test learner only), run [${runUrl.split('/').pop()}](${runUrl})${sha ? ` on \`${sha.slice(0, 7)}\`` : ''}. Links work until ${expiresAt.toISOString().slice(0, 16).replace('T', ' ')} UTC; the bucket deletes objects after 7 days.`,
    ''
  ];
  for (const { name, url } of links) lines.push(`- [${name.replace(/^sheet-|\.png$/g, '')}](${url})`);
  if (zip) lines.push('', `All screenshots: [layout-screenshots.zip](${zip})`);
  lines.push('', 'This comment is updated on each run. Older runs stay in R2 until the 7-day lifecycle rule removes them.');
  return lines.join('\n');
}

const notice = message => console.log(`::notice title=Layout screenshots::${message}`);
const warning = message => console.log(`::warning title=Layout screenshots::${message}`);

async function aws(args, endpoint) {
  // --only-show-errors belongs to `s3 cp` only; `s3 presign` rejects unknown options.
  const quiet = args[1] === 'cp' ? ['--only-show-errors'] : [];
  const { stdout } = await run('aws', [...args, ...quiet, '--endpoint-url', endpoint, '--region', 'auto'], { maxBuffer: 1 << 20 });
  return stdout.trim();
}

async function github(env, path, init = {}) {
  const api = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  const response = await fetch(`${api}/repos/${env.GITHUB_REPOSITORY}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json' }
  });
  if (!response.ok) throw new Error(`GitHub API ${init.method || 'GET'} ${path} returned ${response.status}`);
  return response.status === 204 ? null : response.json();
}

async function upsertComment(env, body) {
  const pr = env.PR_NUMBER;
  let own;
  for (let page = 1; page <= 10 && !own; page += 1) {
    const comments = await github(env, `/issues/${pr}/comments?per_page=100&page=${page}`);
    own = findOwnComment(comments);
    if (comments.length < 100) break;
  }
  if (own) await github(env, `/issues/comments/${own.id}`, { method: 'PATCH', body: JSON.stringify({ body }) });
  else await github(env, `/issues/${pr}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
  return own ? 'updated' : 'posted';
}

export async function main(env = process.env) {
  const missing = missingInputs(env);
  if (missing.secrets.length) return notice(`skipped: ${missing.secrets.join(', ')} not available to this run (Dependabot and forked pull requests get no secrets).`);
  if (missing.run.length) return notice(`skipped: ${missing.run.join(', ')} not set.`);
  const endpoint = r2Endpoint(env.CLOUDFLARE_ACCOUNT_ID);
  if (!endpoint) return notice('skipped: CLOUDFLARE_ACCOUNT_ID is not a 32-character account ID.');
  const dir = join(env.SCREENSHOT_ROOT, 'layout');
  if (!existsSync(dir)) return notice('skipped: the layout check wrote no screenshots.');
  const sheets = contactSheets(readdirSync(dir));
  if (!sheets.length) return notice('skipped: the layout check wrote no contact sheets.');
  const prefix = `s3://${BUCKET}/${keyPrefix(env.PR_NUMBER, env.GITHUB_RUN_ID)}`;
  const zipPath = join(env.RUNNER_TEMP || env.SCREENSHOT_ROOT, 'layout-screenshots.zip');
  let zipped = false;
  try {
    await run('zip', ['-q', '-r', zipPath, '.', '-i', '*.png'], { cwd: dir });
    zipped = true;
  } catch (error) {
    warning(`could not zip the screenshots (${error.message.split('\n')[0]}); uploading contact sheets only.`);
  }
  const links = [];
  for (const name of sheets) {
    await aws(['s3', 'cp', join(dir, name), prefix + name, '--content-type', 'image/png'], endpoint);
    links.push({ name, url: await aws(['s3', 'presign', prefix + name, '--expires-in', String(LINK_SECONDS)], endpoint) });
  }
  let zip = null;
  if (zipped) {
    await aws(['s3', 'cp', zipPath, prefix + 'layout-screenshots.zip', '--content-type', 'application/zip'], endpoint);
    zip = await aws(['s3', 'presign', prefix + 'layout-screenshots.zip', '--expires-in', String(LINK_SECONDS)], endpoint);
  }
  const runUrl = `${(env.GITHUB_SERVER_URL || 'https://github.com').replace(/\/$/, '')}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
  const body = commentBody({ links, zip, runUrl, sha: env.HEAD_SHA || env.GITHUB_SHA || '', expiresAt: new Date(Date.now() + LINK_SECONDS * 1000) });
  const result = await upsertComment(env, body);
  console.log(`Uploaded ${links.length} contact sheets${zip ? ' and the screenshot zip' : ''} to ${prefix}; pull request comment ${result}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    // Never fail the build over screenshots (ADR-219). AWS CLI and API errors carry no secret values.
    warning(`skipped after an error: ${String(error?.message || error).split('\n')[0]}`);
  }
}
