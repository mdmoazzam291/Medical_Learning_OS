import { checkServicePortability } from './lib/service-portability.js';
import { checkSecrets } from './check-secrets.js';
import { checkPrivateData } from './check-private-data.js';
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { validateCatalog, selectPublishedQuestions } from '../src/domain/content.js';
for (const directory of ['src', 'tests', 'examples', 'scripts', 'web']) {
  for (const path of readdirSync(directory, { recursive: true })) {
    if (!path.endsWith('.js')) continue;
    const check = spawnSync(process.execPath, ['--check', `${directory}/${path}`], { stdio: 'inherit' });
    if (check.error || check.status !== 0) process.exit(1);
  }
}
const catalog = validateCatalog(JSON.parse(readFileSync('data/content-draft.json', 'utf8')));
if (selectPublishedQuestions(catalog).length) throw new Error('Demonstration fixture must remain unpublished');

const medicalSeed = validateCatalog(JSON.parse(readFileSync('data/medical-seed-anaphylaxis-review.json', 'utf8')));
if (selectPublishedQuestions(medicalSeed).length) throw new Error('Medical review seed must remain unpublished');
if (medicalSeed.questions.length !== 1 || medicalSeed.questions[0].status !== 'in_review') throw new Error('Medical review seed must contain one in-review question');
if (medicalSeed.questions[0].provenance.kind !== 'ai_generated') throw new Error('Medical review seed provenance must remain AI-generated');

const decisionText = readFileSync('docs/DECISIONS.md', 'utf8');
const adrIds = [...decisionText.matchAll(/^## ADR-(\d+)\s+—/gm)].map(match => match[1]);
const adrCounts = new Map();
for (const id of adrIds) adrCounts.set(id, (adrCounts.get(id) ?? 0) + 1);
const legacyDuplicateAdrIds = new Set(['028', '052', '058']);
const unexpectedDuplicateAdrIds = [...adrCounts.entries()]
  .filter(([id, count]) => count > 1 && !legacyDuplicateAdrIds.has(id))
  .map(([id]) => id);
if (unexpectedDuplicateAdrIds.length) {
  throw new Error('Duplicate ADR IDs are not allowed: ' + unexpectedDuplicateAdrIds.join(', '));
}
for (const id of legacyDuplicateAdrIds) {
  if ((adrCounts.get(id) ?? 0) !== 2) {
    throw new Error('Legacy ADR duplicate exception changed unexpectedly: ' + id);
  }
}

const secrets = checkSecrets();
if (secrets.findings.length) {
  for (const f of secrets.findings) console.error(`Possible credential (${f.pattern}) at ${f.path}:${f.line}`);
  throw new Error('Credential-pattern check failed: remove and rotate the value, or add a reviewed allowlist entry (ADR-192)');
}

const privateDrafts = checkPrivateData();
if (privateDrafts.length) {
  for (const p of privateDrafts) console.error(`Private NMC draft in the repository (${p.reason}): ${p.path}`);
  throw new Error('Private-data check failed: NMC foundation drafts live in the private R2 bucket and private-data/, never in git (ADR-244)');
}

const portability = checkServicePortability();
console.log(`Syntax, draft catalog, decision-ledger, credential-pattern (${secrets.scanned} files), private-data and service-portability checks passed (${portability.services} services; ${portability.locations} coupling locations)`);

