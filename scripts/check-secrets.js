// Credential-pattern check for tracked files (ADR-192). A private repository on the free plan has no
// hosted secret scanning or push protection, so `npm run check` (and the CI `check` job) runs this
// instead. Patterns are high-confidence token formats only, to keep false positives near zero.
// Known, reviewed exceptions live in ops/security/secret-scan-allowlist.json with a reason each.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Some prefixes are assembled from parts so this file does not match vendor markers itself.
export const SECRET_PATTERNS = Object.freeze([
  { id: 'private-key-block', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY( BLOCK)?-----/ },
  { id: 'age-secret-key', re: /AGE-SECRET-KEY-1[0-9A-Z]{58}/ },
  { id: 'access-key-id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: 'code-host-token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { id: 'code-host-fine-grained-token', re: new RegExp('\\b' + ['git', 'hub_pat_'].join('') + '[A-Za-z0-9_]{50,}\\b') },
  { id: 'chat-token', re: /\bxox[abeprs]-[A-Za-z0-9-]{10,}/ },
  { id: 'cloud-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'payment-live-key', re: /\b[rs]k_live_[0-9A-Za-z]{24,}\b/ },
  { id: 'email-api-key', re: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}\b/ },
  { id: 'database-secret-key', re: new RegExp('\\b' + ['sb', 'secret_'].join('_') + '[A-Za-z0-9_-]{20,}') },
  // A signed token whose payload carries the service role, at any of the three base64 alignments.
  { id: 'service-role-jwt', re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*(?:c2VydmljZV9yb2xl|NlcnZpY2Vfcm9sZ|zZXJ2aWNlX3JvbG)[A-Za-z0-9_-]*\.[A-Za-z0-9_-]{20,}/ },
]);

const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf|zip|gz|apk|aab|jar|keystore|jks|mp4|webm|mp3|wav)$/i;
const MAX_BYTES = 8 * 1024 * 1024;

export function scanText(text, path) {
  const findings = [];
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (const { id, re } of SECRET_PATTERNS) {
      if (re.test(line)) findings.push({ path, line: index + 1, pattern: id });
    }
  });
  return findings;
}

export function loadAllowlist(path = 'ops/security/secret-scan-allowlist.json') {
  if (!existsSync(path)) return [];
  const entries = JSON.parse(readFileSync(path, 'utf8'));
  for (const entry of entries) {
    if (!entry.path || !entry.pattern || !entry.reason || entry.reason.trim().length < 10) {
      throw new Error('Each secret-scan allowlist entry needs path, pattern and a reason of at least 10 characters');
    }
  }
  return entries;
}

export function checkSecrets({ files, read, allowlist = loadAllowlist() } = {}) {
  const fromDisk = !read;
  const readText = read ?? (path => readFileSync(path, 'utf8'));
  const tracked = files ?? execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const findings = [], skippedLarge = [];
  for (const path of tracked) {
    if (BINARY.test(path)) continue;
    if (fromDisk) {
      if (!existsSync(path) || !statSync(path).isFile()) continue;
      if (statSync(path).size > MAX_BYTES) { skippedLarge.push(path); continue; }
    }
    const text = readText(path);
    if (text.includes('\0')) continue;
    for (const finding of scanText(text, path)) {
      if (!allowlist.some(entry => entry.path === finding.path && entry.pattern === finding.pattern)) findings.push(finding);
    }
  }
  return { scanned: tracked.length, findings, skippedLarge };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { scanned, findings, skippedLarge } = checkSecrets();
  for (const path of skippedLarge) console.warn(`Not scanned (over 8 MB): ${path}`);
  if (findings.length) {
    for (const f of findings) console.error(`Possible credential (${f.pattern}) at ${f.path}:${f.line}`);
    console.error('Remove the value, rotate it if it was ever pushed, or add a reviewed allowlist entry.');
    process.exit(1);
  }
  console.log(`Credential-pattern check passed (${scanned} tracked files)`);
}
