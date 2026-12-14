import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { publicFileSet } from '../scripts/public-surface.js';

const [app, account, admin, serve, medical] = await Promise.all([
  readFile(new URL('../web/app.js', import.meta.url), 'utf8'),
  readFile(new URL('../web/account.js', import.meta.url), 'utf8'),
  // ADR-242: admin.js plus the research-gate and two-factor modules it imports.
  Promise.all(['admin', 'admin-research-view', 'admin-mfa-view'].map(name => readFile(new URL('../web/' + name + '.js', import.meta.url), 'utf8'))).then(parts => parts.join('\n')),
  readFile(new URL('../scripts/serve.js', import.meta.url), 'utf8'),
  readFile(new URL('../web/medical.js', import.meta.url), 'utf8')
]);

test('root is the authenticated beta product, not the local demo', () => {
  assert.doesNotMatch(app, /demo-study|local-store|Demo QBank|LOCAL PREVIEW|Start demo/);
  assert.match(app, /YOUR LEARNING WORKSPACE/);
  assert.match(app, /study-next-title/);
  assert.match(app, /\/web\/medical\.html/);
  assert.match(app, /\/web\/exam\.html/);
  assert.match(app, /\/web\/vault\.html/);
  assert.match(app, /\/web\/account\.html/);
});

test('admin navigation is conditional and learner account has no review controls', () => {
  assert.match(app, /mlosNavigationAdmin = state\.user && state\.isAdmin === true/);
  assert.match(account, /state\.isAdmin/);
  assert.match(account, /Open Admin Console/);
  assert.doesNotMatch(account, /Open review workspace/);
  assert.match(admin, /me\?\.isAdmin !== true/);
  assert.match(admin, /Admin access only/);
});

test('admin console owns content and M11c pair validation UI', () => {
  assert.match(admin, /admin-page-header/);
  assert.match(admin, /validateTransferPair/);
  assert.match(admin, /transfer-pair-human-validation-v1|human research validation/);
  assert.match(admin, /Validation does not activate probes/);
});

test('legacy demo runtime is not publicly served', () => {
  assert.equal(publicFileSet.has('web/admin.html'), true);
  assert.equal(publicFileSet.has('web/admin.js'), true);
  assert.equal(publicFileSet.has('src/domain/demo-study.js'), false);
  assert.equal(publicFileSet.has('src/adapters/local-store.js'), false);
  assert.match(serve, /publicFileSet\.has\(path\)/);
});

test('Study Now deep links are consumed once and scrubbed from the URL', () => {
  assert.match(medical, /requestedStudyNowMinutes/);
  assert.match(medical, /searchParams\.delete\('studyNow'\)/);
  assert.match(medical, /await startStudyNow\(minutes\)/);
});


test('learner account exposes explicit optional retention opt-in without activation authority', () => {
  assert.match(account, /<section class="panel" id="research">/);
  assert.match(account, /Optional memory check/);
  assert.match(account, /retention-optin-form/);
  assert.match(account, /Opt in to memory check study/);
  assert.match(account, /Leave the memory check study/);
  assert.match(account, /Opting in does not activate a question by itself/);
  assert.match(account, /cloud\.setRetentionProbeConsent/);
  assert.match(account, /decision: 'opt_in'/);
  assert.match(account, /decision: 'withdraw'/);
  assert.doesNotMatch(account, /learnerId\s*:/);
});


test('account treats Google and password as methods on one verified-email learner identity', () => {
  assert.match(account, /ONE EMAIL · ONE LEARNER ACCOUNT/);
  assert.match(account, /same verified email/);
  assert.match(account, /One learner account, two ways in/);
  assert.match(account, /Add password sign-in to this Google account/);
  assert.match(account, /auth\.setPassword/);
  assert.match(account, /it connects to this same learner account\. Your learning history stays together/);
  assert.doesNotMatch(account, /merge learner accounts|copy learner history/i);
});


test('password recovery returns to the same learner identity instead of creating an account', () => {
  assert.match(account, /recovery-request-form/);
  assert.match(account, /Send password reset link/);
  assert.match(account, /RECOVERY SESSION/);
  assert.match(account, /recovery-password-form/);
  assert.match(account, /callback\.type === 'recovery'/);
  assert.match(account, /auth\.setPassword/);
  assert.match(account, /Your account and all Medretica history stay unchanged/);
  assert.doesNotMatch(account, /create.*recovery.*account/i);
});


test('admin research gate prioritizes human M11c review and keeps scheduling separate', () => {
  // ADR-243: the research gate states its status with tokens after the headings, not eyebrows.
  assert.match(admin, /statusToken\('critical', 'Action required · blocking'\)/);
  assert.doesNotMatch(admin, /class="card-label"|M11C pair|M11C human pair review/);
  assert.match(admin, /Human pair validation is the next research gate/);
  assert.match(admin, /Review the blocking pair/);
  assert.match(admin, /At least one learner must currently opt in before authorization/);
  assert.match(admin, /Issue a bounded feasibility authorization/);
  assert.match(admin, /Scheduler kernel ready · automation off/);
  assert.match(admin, /There is no cron trigger, no Admin “run scheduler” button and no learner delivery surface yet/);
  assert.doesNotMatch(admin, />Activate probes</i);
});


test('admin feasibility analytics stay descriptive and separate from learner UX', () => {
  assert.match(admin, /Feasibility evidence · descriptive only/);
  assert.match(admin, /No causal inference/);
  assert.match(admin, /No hypothesis testing/);
  assert.match(admin, /No mastery\/forgetting fitting/);
  assert.doesNotMatch(account, /Feasibility evidence · descriptive only/);
  assert.doesNotMatch(app, /Feasibility evidence · descriptive only/);
});
