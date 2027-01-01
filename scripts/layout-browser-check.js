// ADR-214: responsive layout check and screenshots for the learner pages.
// Every page is opened at the six sizes the owner checks (phone, tablet and desktop, in
// portrait and landscape) with a synthetic signed-in learner. For each page and size it checks:
//   - no sideways scrolling;
//   - no sideways scrolling at 200% zoom (the same CSS width as a desktop window zoomed to 200%);
//   - keyboard focus is visible on the first focused control;
//   - running text stays within 76 characters per line (the measure is 70ch);
//   - no inline style was blocked by the site's CSP (style-src 'self').
// With "reduce motion" on, transitions and animations must be off.
// Screenshots (one per page and size, plus one contact sheet per page) go to SCREENSHOT_DIR/layout.
// Runs against the local server (`npm start`, which sends the production CSP).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_URL || 'playwright');
const origin = process.env.APP_URL || 'http://127.0.0.1:3000';
const outDir = join(process.env.SCREENSHOT_DIR || 'layout-screenshots', 'layout');
await mkdir(outDir, { recursive: true });

export const SIZES = [
  ['phone-portrait', 390, 844],
  ['phone-landscape', 844, 390],
  ['tablet-portrait', 820, 1180],
  ['tablet-landscape', 1180, 820],
  ['laptop', 1366, 768],
  ['desktop', 1920, 1080]
];
// 200% zoom halves the CSS width and height of the window.
const ZOOM_SIZES = [['laptop-zoom-200', 683, 384], ['desktop-zoom-200', 960, 540]];

const conceptId = 'interface:layout';
const sessionId = 'layout-session';
const question = {
  questionVersionId: 'interface:layout@1', conceptId,
  stem: 'Synthetic layout fixture: a question stem long enough to wrap across more than one line on a phone.\nA second line stays its own line (ADR-227).',
  options: [
    { optionId: 'a', text: 'First synthetic option' },
    { optionId: 'b', text: 'Second synthetic option, written a little longer so it wraps on a narrow phone' },
    { optionId: 'c', text: 'Third synthetic option' },
    { optionId: 'd', text: 'Fourth synthetic option' }
  ],
  sources: [], media: []
};
const receipt = { event: { eventId: 'layout-attempt', correct: false, conceptId }, selectedOptionId: 'b', answerOptionId: 'a', explanation: 'This nonclinical fixture asks for the first option. The explanation is long enough to show how a paragraph of teaching text sits beside or below the question at each size, and that its lines stay at a comfortable reading length.'
    // ADR-227: a wide pipe table and an "Other options" run, as imported explanations have them.
    + '\n\n| Parameter | Baseline | Afterwards | Difference | Reference | Interpretation | Commentary |\n|---|---|---|---|---|---|---|\n| Fixture | 10 | 20 | 10 | 0 to 100 | Synthetic | Nonclinical |\n| Second | 30 | 40 | 10 | 0 to 100 | Synthetic | Nonclinical |'
    + '\n\nOther options: Option B: The second synthetic option is not first. Option C: The third synthetic option is not first. Option D: The fourth synthetic option is not first.', sources: [] };
// ADR-222: lab values whose zero must not look slashed (owner's three examples).
const digitsQuestion = {
  ...question, questionVersionId: 'interface:layout-digits@1',
  stem: 'Synthetic fixture: serum ferritin 10 ng/mL, a second value above >200 ng/mL, and SpO2 90% on room air. Which option is first?',
  options: [{ optionId: 'a', text: 'Ferritin 10 ng/mL' }, { optionId: 'b', text: 'Ferritin >200 ng/mL' }, { optionId: 'c', text: 'SpO2 90%' }, { optionId: 'd', text: 'None of 0, 10 or 100' }]
};
const digitsReceipt = { ...receipt, explanation: 'Nonclinical fixture. The zeros in 10 ng/mL, >200 ng/mL and SpO2 90% should read as plain zeros, not slashed ones.' };
const concepts = Array.from({ length: 9 }, (_, i) => ({ conceptId: i ? 'interface:layout-' + i : conceptId, label: i ? 'Synthetic layout concept ' + i : 'Layout fixture concept', aliases: [], subjectTags: ['Interface fixture'], annotationCount: 0, ...(i ? {} : { canonicalNote: { noteVersionId: '11111111-1111-4111-8111-111111111112' } }) }));
const facets = { subjects: ['medicine'], systems: ['synthetic-system'], organs: [], domains: [], tasks: ['diagnosis'] };
const library = {
  concepts: concepts.map(c => ({ conceptId: c.conceptId, label: c.label, aliases: [], classification: facets })),
  questions: concepts.map((c, i) => ({ questionId: 'q' + i, questionVersionId: 'q' + i + '@1', stem: 'Synthetic prompt ' + i, options: [{ optionId: 'a', text: 'Alpha' }, { optionId: 'b', text: 'Beta' }], conceptLinks: [{ conceptId: c.conceptId, role: 'primary' }], classification: facets, home: { kind: 'original', exams: [], platforms: [] }, origins: [], observed: { state: 'unattempted', attempts: 0, wrong: 0 }, sourceIds: [], intelligence: { presentation: [], qualifiers: [], responseFormat: 'single-best-answer' } })),
  notes: [{ noteVersionId: 'n@1', conceptId, title: 'Synthetic note', bodyMarkdown: '## Core\nEngineering fixture only. A paragraph long enough to wrap so the reading measure can be seen on wide screens, where it should stay near seventy characters per line rather than stretching across the whole window.\n\n| Finding | Value | Range |\n|---|---|---|\n| Fixture | 10 | 0 to 100 |', sourceIds: [] }],
  sources: [], links: [], masteryInference: false
};

// ADR-216: a small synthetic image for the Study image check (a grey 4×3 PNG; no clinical content).
const FIXTURE_IMAGE_URL = 'https://iyapppmeieqhflnzslao.supabase.co/storage/v1/object/public/layout/layout-fixture.png';
const FIXTURE_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAAAAACRn/EaAAAADklEQVR4nGNoAAIGOAEALQ8GAa0C414AAAAASUVORK5CYII=';

// ADR-218: an internal engineering mock in progress, for the active Exam layout (36 questions, one section).
function examRun() {
  const now = Date.now();
  const questions = Array.from({ length: 36 }, (_, i) => ({ questionVersionId: 'exam:layout:q' + (i + 1) + '@1', stem: 'Synthetic exam layout question ' + (i + 1) + ': a stem long enough to wrap on a phone so the reading width can be seen?', options: ['A', 'B', 'C', 'D'].map((l, j) => ({ optionId: 'abcd'[j], text: 'Synthetic option ' + l })), media: [] }));
  return {
    contractId: 'exam-run-view-v1', runId: '33333333-3333-4333-8333-333333333333', examId: 'neet-pg', ruleSetId: 'neet-pg:2026@1', engineId: 'locked-section-v1',
    revision: 0, status: 'in_progress', startedAt: new Date(now - 5000).toISOString(), scheduledEndAt: new Date(now + 3_600_000).toISOString(), completedAt: null,
    serverNow: new Date(now).toISOString(), caveats: ['layout fixture'], assembly: { testingOnly: true, productionEquivalent: false }, termination: null, resumedExisting: true,
    progress: { currentSectionIndex: 0, sectionCount: 5, completedSections: 0, currentSectionId: 'A' },
    currentSection: { sectionId: 'A', label: 'Section A', scheduledStartAt: new Date(now - 5000).toISOString(), scheduledEndAt: new Date(now + 2_520_000).toISOString(), closedAt: null, questions,
      responses: Object.fromEntries(questions.map(q => [q.questionVersionId, { optionId: null, markedForReview: false, answeredAt: null, updatedAt: null }])) },
    receipt: null
  };
}

// ADR-223: a learner past the 50-answer threshold; three levels have 10+ answers, Guess does not.
const calibrationLevel = (confidence, label, answers, correct, percent, likelyLow, likelyHigh) => ({ confidence, label, answers, correct, percent, likelyLow, likelyHigh, shown: answers >= 10 });
const calibration = { contractId: 'answer-calibration-v1', counted: 51, minTotal: 50, minPerLevel: 10, ready: true, moreNeeded: 0, captureEnabled: true,
  levels: [calibrationLevel('guess', 'Guess', 6, 1, 17, 3, 56), calibrationLevel('unsure', 'Unsure', 10, 5, 50, 24, 76),
    calibrationLevel('fairly_sure', 'Fairly sure', 15, 10, 67, 42, 85), calibrationLevel('certain', 'Certain', 20, 14, 70, 48, 85)],
  excluded: { keyNotConfirmed: 0, laterAttempts: 0 }, firstAttemptsOnly: true, confirmedKeyLevels: ['reviewed', 'verified'],
  scoringAuthority: false, schedulingAuthority: false, recommendationAuthority: false };

// ADR-236: reviews coming up (14 India days from today) and a 3-section completed exam.
function forecastFixture(withReviews) {
  const today = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
  const counts = withReviews ? [3, 1, 0, 2, 4, 0, 1, 0, 2, 1, 0, 0, 3, 1] : Array(14).fill(0);
  const days = counts.map((reviews, i) => ({ date: new Date(Date.parse(today + 'T00:00:00Z') + i * 86_400_000).toISOString().slice(0, 10), reviews }));
  return { contractId: 'revision-forecast-v1', timeZone: 'Asia/Kolkata', generatedAt: new Date().toISOString(), today, dayCount: 14,
    total: counts.reduce((a, b) => a + b, 0), overdueInToday: withReviews ? 1 : 0, laterThanWindow: 0, days, schedulingAuthority: false };
}
function examResult() {
  return { ...examRun(), revision: 1, status: 'completed', completedAt: new Date().toISOString(), currentSection: null,
    progress: { currentSectionIndex: null, sectionCount: 3, completedSections: 3, currentSectionId: null },
    receipt: { score: 101, correct: 34, incorrect: 35, unanswered: 39 } };
}
const examAutopsy = { contractId: 'gt-autopsy-v1', runId: '33333333-3333-4333-8333-333333333333', inferenceAuthority: false, masteryInferenceEnabled: false,
  result: { score: 101, correct: 34, incorrect: 35, unanswered: 39 },
  sections: [
    { sectionId: 'A', label: 'Anatomy and physiology', correct: 14, incorrect: 9, unanswered: 13, score: 47 },
    { sectionId: 'B', label: 'Pathology and pharmacology', correct: 8, incorrect: 17, unanswered: 11, score: 15 },
    { sectionId: 'C', label: 'Clinical subjects', correct: 12, incorrect: 9, unanswered: 15, score: 39 }
  ],
  visual: { questionCount: 0, correct: 0, incorrect: 0, unanswered: 0, modalities: [] },
  behavior: { answerChangeCount: 0, beneficialChangeCount: 0, harmfulChangeCount: 0, wrongToWrongChangeCount: 0, answerChangeScoreImpact: 0 },
  prescription: { candidates: [] } };

function routeApi(page, state) {
  return page.route(/^https:\/\/(iyapppmeieqhflnzslao\.supabase\.co|api\.medretica\.com)\//, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split('/functions/v1/study-api')[1];
    const fulfill = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/layout-fixture.png')) return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(FIXTURE_PNG, 'base64') });
    // ADR-232: the first-run fixture reads and saves the exam goal on the account (user metadata).
    if (state.firstRun && url.pathname.endsWith('/auth/v1/user')) {
      if (request.method() === 'PUT') state.savedProfile = request.postDataJSON()?.data?.mlos_preparation_profile;
      return fulfill({ id: '11111111-1111-4111-8111-111111111111', email: 'learner@example.com', user_metadata: state.savedProfile ? { mlos_preparation_profile: state.savedProfile } : {} });
    }
    if (url.pathname.includes('/auth/v1/')) return fulfill({ error: 'not_used' }, 404);
    if (url.pathname.endsWith('/review-api/me')) return fulfill({ isAdmin: false });
    if (url.pathname.endsWith('/content-library-api/library')) return fulfill(library);
    if (path === '/progress') return fulfill(state.firstRun ? { attempts: 0, correct: 0, accuracy: null, concepts: [] } : { attempts: 4, correct: 3, accuracy: 0.75, concepts: [] });
    if (path === '/answer-confidence/calibration') return fulfill(state.newLearner ? { ...calibration, counted: 12, ready: false, moreNeeded: 38 } : state.fortyAnswers ? { ...calibration, counted: 40, ready: false, moreNeeded: 10 } : calibration);
    if (path === '/questions') return fulfill({ questions: [question] });
    if (path === '/revision/forecast') return fulfill(forecastFixture(!(state.firstRun || state.newLearner)));
    if (state.examResult && path?.endsWith('/autopsy')) return fulfill(examAutopsy);
    if (state.examResult && path?.startsWith('/exam-simulator/runs/')) return fulfill(examResult());
    if (path === '/revision/due') return fulfill({ dueCount: 3, unseenCount: 12, items: [] });
    if (state.exam && path?.startsWith('/exam-simulator/runs/')) return fulfill(state.examRun ||= examRun());
    if (path?.startsWith('/exam-simulator/readiness')) return fulfill({ eligibleUniqueQuestions: 1, requiredUniqueQuestions: 180, shortage: 179, ready: false });
    const session = () => ({ sessionId, position: 0, total: 1, closed: false, question: state.media ? { ...question, media: [{ modality: 'radiograph', deliveryRef: FIXTURE_IMAGE_URL }] } : state.digits ? digitsQuestion : question, receipt: state.answered ? (state.digits ? digitsReceipt : receipt) : null, memoryJudgment: null, recommendationContext: { reason: 'due' } });
    if (path === '/study-now/start') return fulfill({ plan: { resumedExisting: false }, session: session() });
    if (path === '/sessions/' + sessionId) return fulfill(session());
    if (path === '/sessions/' + sessionId + '/answer') { if (state.hold) await state.hold; state.answered = true; return fulfill(state.digits ? digitsReceipt : receipt); }
    if (path === '/study-now/integrity') return fulfill({ latestRecommendation: null });
    if (path === '/vault/concepts') return fulfill({ catalogVersion: 1, concepts });
    if (path?.startsWith('/vault/concepts/')) {
      const id = decodeURIComponent(path.split('/').at(-1));
      return fulfill({ concept: concepts.find(c => c.conceptId === id) || concepts[0], canonicalNote: { noteVersionId: '11111111-1111-4111-8111-111111111112', version: 1, title: 'Synthetic concept reading surface', bodyMarkdown: library.notes[0].bodyMarkdown, contentSha256: 'e'.repeat(64), sourceIds: [] }, annotations: [] });
    }
    // ADR-251: Founding Reviewer page (answer stage, or the verdict stage after a mismatch).
    if (path === '/reviewer/me') return fulfill({ contractId: 'recalled-reviewer-me-v1', reviewer: true, displayName: 'Dr A', level: 'L1', agreed: true, consentName: false, consentCertificate: true });
    if (path === '/reviewer/queue') return fulfill(reviewerQueue(state.reviewer));
    if (path === '/reviewer/history') return fulfill({ contractId: 'recalled-reviewer-history-v1', items: [] });
    return fulfill({ error: 'not_found' }, 404);
  });
}

const signedIn = () => localStorage.setItem('mlos-supabase-auth-v1', JSON.stringify({ accessToken: 'jwt-test', refreshToken: 'refresh-test', expiresAt: 2100000000, user: { id: '11111111-1111-4111-8111-111111111111', email: 'learner@example.com', app_metadata: { provider: 'email', providers: ['email'] } } }));

// Each page: where to go, whether signed in, and what to do before the screenshot.
// ADR-251: a synthetic reviewer queue item (no real question text).
const reviewerQueue = (stage) => {
  const base = { assignmentId: 1, questionVersionId: 'UPYQ-1111111111aaaaaaaaaa@1', label: 'Synthetic topic', stem: 'A synthetic patient presents with a synthetic finding. Which synthetic option is preferred?',
    options: [{ optionId: 'a', text: 'Synthetic option A' }, { optionId: 'b', text: 'Synthetic option B' }, { optionId: 'c', text: 'Synthetic option C' }, { optionId: 'd', text: 'Synthetic option D' }],
    dueAt: '2026-12-20T00:00:00.000Z', images: 0, overdue: false, recheck: false };
  const item = stage === 'verdict' ? { ...base, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'c', explanation: 'Synthetic explanation of the key.' } : { ...base, stage: 'answer' };
  return { contractId: 'recalled-reviewer-queue-v2', done: 12, open: 33, doneThisWeek: 5, nextDueAt: base.dueAt, sources: ['Synthetic textbook 9e, p 410'], items: [item] };
};

const PAGES = [
  { id: 'public-home', url: '/', signedIn: false, ready: p => p.getByRole('heading', { name: 'Your Medical Learning Operating System.' }).waitFor() },
  { id: 'home', url: '/', ready: p => p.getByRole('link', { name: /^(Start \d+ min|Open Study)/ }).first().waitFor() },
  // ADR-225: before 50 answers Home has no Confidence card, so the row below the snapshot has two cards.
  { id: 'home-new-learner', url: '/', state: { newLearner: true }, ready: p => p.getByRole('link', { name: /^(Start \d+ min|Open Study)/ }).first().waitFor() },
  // ADR-232: a brand-new learner's Home opens on the first screen of setup.
  { id: 'home-first-run', url: '/', state: { firstRun: true }, ready: p => p.getByRole('heading', { name: 'Set your exam and date', exact: true }).waitFor() },
  { id: 'study-question', url: '/web/medical.html?studyNow=10', ready: p => p.getByText('Question 1 of 1', { exact: false }).waitFor() },
  { id: 'study-answer', url: '/web/medical.html?studyNow=10', ready: async p => {
    await p.getByText('Question 1 of 1', { exact: false }).waitFor();
    await p.locator('input[name="answer"][value="b"]').check();
    await p.getByRole('button', { name: 'Check answer' }).click();
    await p.getByRole('heading', { name: 'Incorrect. Review the reasoning.' }).waitFor();
  } },
  { id: 'library', url: '/web/library.html' },
  { id: 'vault', url: '/web/vault.html?concept=' + encodeURIComponent(conceptId), ready: p => p.getByRole('heading', { name: concepts[0].label, exact: true }).waitFor() },
  { id: 'nmc-topics', url: '/web/nmc-catalogue.html', ready: p => p.locator('#nmc-results>.nmc-topic').first().waitFor() },
  { id: 'account', url: '/web/account.html' },
  { id: 'exam', url: '/web/exam.html' },
  { id: 'exam-active', url: '/web/exam.html', state: { exam: true }, ready: p => p.getByText('Question 1 of 36', { exact: true }).waitFor() },
  // ADR-236: Study's workspace with reviews coming up, and a completed exam with its section chart.
  { id: 'study-workspace', url: '/web/medical.html', ready: p => p.locator('[data-forecast="study"] figure.chart').waitFor() },
  { id: 'exam-result', url: '/web/exam.html', state: { examResult: true }, ready: p => p.locator('[data-learner-chart="exam-sections"] figure.chart').waitFor() },
  // ADR-251: the Founding Reviewer page, answering blind and after a mismatch.
  { id: 'reviewer-answer', url: '/web/reviewer.html', state: { reviewer: 'answer' }, ready: p => p.getByRole('button', { name: 'Save and show the key' }).waitFor() },
  { id: 'reviewer-verdict', url: '/web/reviewer.html', state: { reviewer: 'verdict' }, ready: p => p.getByRole('heading', { name: 'Your answer differs from the key' }).waitFor() }
];

// ADR-218: phones (narrower than 600px, or short in landscape) open the Exam navigator as a bottom sheet.
const usesSheet = (width, height) => width < 600 || height <= 500;

const failures = [];
const report = [];
const fail = (where, message) => { failures.push(where + ': ' + message); };

// ADR-234 field audit, run in the page. ADR-238 brings the Admin console in, so nothing is skipped.
const auditFields = () => {
    const shown = el => el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
    const skip = 'checkbox,radio,range,file,color,hidden,submit,button,reset,image'.split(',');
    const all = [...document.querySelectorAll('main input, main select, main textarea, #mlos-navigation input')]
      .filter(el => shown(el) && !skip.includes(el.type));
    const muted = getComputedStyle(document.body).getPropertyValue('--muted').trim();
    const probe = document.createElement('span'); probe.style.color = muted; document.body.append(probe);
    const mutedRgb = getComputedStyle(probe).color; probe.remove();
    const ctx = document.createElement('canvas').getContext('2d');
    const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.name ? '[name=' + el.name + ']' : '');
    const bad = [];
    for (const el of all) {
      const cs = getComputedStyle(el), box = el.getBoundingClientRect();
      const search = el.id === 'mlos-global-search';
      if (parseFloat(cs.fontSize) < 16) bad.push(name(el) + ' text ' + cs.fontSize);
      if (box.height < (el.tagName === 'TEXTAREA' ? 119.5 : 43.5)) bad.push(name(el) + ' ' + Math.round(box.height) + 'px tall');
      if (cs.borderTopWidth !== '1px' || cs.borderTopStyle !== 'solid' || cs.borderTopColor !== mutedRgb) bad.push(name(el) + ' border ' + cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor + ' (want ' + mutedRgb + ')');
      if (!search && cs.borderTopLeftRadius !== '8px') bad.push(name(el) + ' corners ' + cs.borderTopLeftRadius);
      const labelText = label => { const c = label.cloneNode(true); c.querySelectorAll('input,select,textarea,option').forEach(n => n.remove()); return c.textContent.trim(); };
      const labelled = [...(el.labels || [])].some(l => shown(l) && labelText(l)) || (el.getAttribute('aria-labelledby') || '').split(/\s+/).some(id => { const t = id && document.getElementById(id); return t && shown(t) && t.textContent.trim(); });
      if (!labelled && !search) bad.push(name(el) + ' has no visible label');
      if (el.placeholder && el.tagName !== 'TEXTAREA') {
        ctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (ctx.measureText(el.placeholder).width > room + 1) bad.push(name(el) + ' hint "' + el.placeholder + '" is cut off (' + Math.round(ctx.measureText(el.placeholder).width) + ' > ' + Math.round(room) + 'px)');
      }
    }
    return { count: all.length, bad };
  };

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  const dismiss = page.getByRole('button', { name: 'Dismiss message' });
  if (await dismiss.count()) await dismiss.first().click().catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
}

async function measure(page) {
  return page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - innerWidth;
    let widest = 0; let widestText = '';
    for (const p of document.querySelectorAll('main p, main li')) {
      const r = p.getBoundingClientRect();
      if (!r.width || p.closest('[hidden],nav,.mlos-tabbar,.public-policy-footer') || p.textContent.trim().length < 80) continue;
      const probe = document.createElement('span');
      probe.textContent = '0'.repeat(20);
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
      p.appendChild(probe);
      const ch = probe.getBoundingClientRect().width / 20;
      probe.remove();
      const cs = getComputedStyle(p);
      const content = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const chars = content / ch;
      if (chars > widest) { widest = chars; widestText = p.textContent.trim().slice(0, 60); }
    }
    return { overflow, widestCh: Math.round(widest), widestText };
  });
}

// Phone landscape (short height): type stays capped, so body ≤16px, h1 ≤24px, h2 ≤20px and the
// question stem ≤18px whatever the width-based tokens would give an 844px-wide screen.
async function shortHeightType(page) {
  return page.evaluate(() => {
    const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[hidden]'); };
    const largest = selector => Math.max(0, ...[...document.querySelectorAll(selector)].filter(shown).map(el => parseFloat(getComputedStyle(el).fontSize)));
    return { body: parseFloat(getComputedStyle(document.body).fontSize), h1: largest('main h1'), h2: largest('main h2'), stem: largest('.study legend, .exam-question legend') };
  });
}

// At 844×390 the question stem and its options sit between the fixed top bar and any fixed bottom bar:
// Study needs the stem and two options (ADR-214), Exam the stem and three (ADR-226).
async function aboveFold(page, scope = '.study') {
  return page.evaluate(scope => {
    let top = 0; let bottom = innerHeight;
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < innerWidth / 2 || !r.height) continue;
      if (r.top <= 1 && r.bottom < innerHeight / 2) top = Math.max(top, r.bottom);
      else if (r.bottom >= innerHeight - 1 && r.top > innerHeight / 2) bottom = Math.min(bottom, r.top);
    }
    const inView = el => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= top - 1 && r.bottom <= bottom + 1; };
    const stem = document.querySelector(scope + ' legend');
    const options = [...document.querySelectorAll(scope + ' .option')].filter(inView).length;
    return { stem: !!stem && inView(stem), options, top: Math.round(top), bottom: Math.round(bottom) };
  }, scope);
}

// ADR-216: Study's shape at each size. Options are at least 48px tall; on a phone the Check answer
// button is sticky and visible above the tab bar; from 900px wide, after answering, the question
// column is on the left and the explanation on the right, each no wider than 70ch.
async function studyShape(page) {
  return page.evaluate(() => {
    const box = el => el ? el.getBoundingClientRect() : null;
    const form = document.querySelector('#medical-answer-form');
    const probe = document.createElement('span');
    probe.textContent = '0'.repeat(20);
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    form?.appendChild(probe);
    const ch = probe.getBoundingClientRect().width / 20;
    probe.remove();
    const question = box(document.querySelector('.study-question'));
    const feedback = box(document.querySelector('#medical-answer-form .answer-feedback'));
    const bar = document.querySelector('.study-check-bar');
    const button = box(bar?.querySelector('button'));
    const tabbar = document.querySelector('.mlos-tabbar');
    const tabTop = tabbar && getComputedStyle(tabbar).display !== 'none' ? tabbar.getBoundingClientRect().top : innerHeight;
    return {
      shortestOption: Math.round(Math.min(...[...document.querySelectorAll('.study .option')].map(o => o.getBoundingClientRect().height))),
      sticky: bar ? getComputedStyle(bar).position === 'sticky' : null,
      buttonVisible: button ? button.top >= 0 && button.bottom <= tabTop + 1 : null,
      sideBySide: Boolean(question && feedback && feedback.left >= question.right - 1 && feedback.top < question.bottom),
      stacked: Boolean(question && feedback && feedback.top >= question.bottom - 1),
      questionCh: question ? Math.round(question.width / ch) : 0,
      feedbackCh: feedback ? Math.round(feedback.width / ch) : 0,
      // ADR-225: column widths in px, whether the one-line first option stays on one line, the stem size,
      // whether the result label sits under the option text in a narrow column, and the progress row's box.
      questionPx: question ? Math.round(question.width) : 0,
      feedbackPx: feedback ? Math.round(feedback.width) : 0,
      optionsPx: Math.round(box(document.querySelector('#medical-answer-form .options'))?.width || 0),
      firstOptionLines: (() => { const text = document.querySelector('.study .option .option-letter')?.nextElementSibling; return text ? text.getClientRects().length : 0; })(),
      stemPx: parseFloat(getComputedStyle(document.querySelector('.study-question legend') || document.body).fontSize),
      labelsBelow: [...document.querySelectorAll('.study .option')].filter(o => o.querySelector('b')).map(o => {
        const label = box(o.querySelector('b')), text = box(o.querySelector('.option-letter')?.nextElementSibling);
        return Boolean(text) && label.top >= text.bottom - 1;
      }),
      progressEdges: (() => { const row = box(document.querySelector('.study-progress-bar')), card = box(document.querySelector('.panel.study')); return row && card ? [Math.round(row.left - card.left), Math.round(card.right - row.right)] : null; })()
    };
  });
}

// ADR-217: card grids, list + detail and sticky offsets on Home, Library, NeuralVault and NMC Topics.
async function pageShape(page) {
  return page.evaluate(() => {
    const visible = el => Boolean(el) && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
    const box = el => el.getBoundingClientRect();
    const columns = el => visible(el) ? getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
    const filters = document.querySelector(".nmc-filters");
    const index = document.querySelector(".vault-index"), detail = document.querySelector(".vault-detail");
    const explorer = document.querySelector(".cw-explorer"), main = document.querySelector(".cw-main");
    const snapshot = document.querySelector(".home-cards>.learning-snapshot");
    const topics = [...document.querySelectorAll("#nmc-results>.nmc-topic")].slice(0, 3).map(t => Math.round(box(t).top));
    const calibrationCard = document.querySelector('.home-cards>[data-calibration="home"]');
    const fullRow = el => visible(el) ? getComputedStyle(el).gridColumnStart === "1" && getComputedStyle(el).gridColumnEnd === "-1" : null;
    const metrics = visible(snapshot) ? [...snapshot.querySelectorAll('.metrics>div')] : [];
    const belowSnapshot = [...document.querySelectorAll('.home-cards>*')].filter(el => el !== snapshot && visible(el));
    return {
      // ADR-225: the snapshot's three numbers sit side by side with readable labels; the cards below share rows.
      snapshotMetricTops: [...new Set(metrics.map(el => Math.round(box(el).top)))].length,
      snapshotMetrics: metrics.length,
      snapshotLabelPx: Math.min(...metrics.map(el => parseFloat(getComputedStyle(el.querySelector('span') || el).fontSize))),
      homeCardsBelow: belowSnapshot.length,
      homeCardRowTops: [...new Set(belowSnapshot.map(el => Math.round(box(el).top)))].length,
      calibrationFullRow: fullRow(calibrationCard),
      // The navigation pads the page by the top bar's height; sticky panels should start there.
      pageTop: parseFloat(getComputedStyle(document.querySelector(".mlos-app") || document.body).paddingTop) || 0,
      homeColumns: columns(document.querySelector(".home-cards")),
      snapshotFullRow: fullRow(snapshot),
      nmcColumns: columns(document.querySelector("#nmc-results")),
      nmcTopics: topics.length,
      nmcFirstRowTops: [...new Set(topics)].length,
      nmcFilterTop: filters ? parseFloat(getComputedStyle(filters).top) : null,
      vault: visible(index) && visible(detail) ? (box(index).right <= box(detail).left + 1 && box(index).top < box(detail).bottom ? "side-by-side" : box(index).bottom <= box(detail).top + 1 ? "stacked" : "overlap") : null,
      library: visible(explorer) && visible(main) ? (box(explorer).right <= box(main).left + 1 ? "side-by-side" : "other") : null
    };
  });
}

// ADR-235: a chart is drawn at its box's measured width (one SVG unit = one CSS pixel), so its text is
// never smaller than 12px and nothing in it reaches past the plot. Returns the shape of the first chart
// under `selector`.
async function chartShape(page, selector) {
  return page.evaluate((sel) => {
    const figure = document.querySelector(sel + ' figure.chart');
    const plot = figure?.querySelector('.chart-plot');
    const svg = plot?.querySelector('svg.chart-svg');
    if (!svg) return null;
    const box = plot.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('text')];
    const outside = texts.filter((t) => { const r = t.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).map((t) => t.textContent);
    return {
      rows: svg.querySelectorAll('.chart-row').length,
      viewBoxWidth: Number(svg.getAttribute('viewBox').split(' ')[2]),
      drawnWidth: Math.round(svg.getBoundingClientRect().width),
      plotWidth: Math.round(plot.clientWidth),
      smallestText: Math.min(...texts.map((t) => parseFloat(getComputedStyle(t).fontSize))),
      outside,
      tabStops: figure.querySelectorAll('[tabindex="0"]').length,
      numbersClosed: !figure.querySelector('details.chart-numbers')?.open
    };
  }, selector);
}

function checkChart(where, shape, rows, name = 'calibration') {
  if (!shape) return fail(where, 'the ' + name + ' chart is missing (ADR-235)');
  if (shape.rows !== rows) fail(where, 'the ' + name + ' chart draws ' + shape.rows + ' rows; expected ' + rows);
  if (Math.abs(shape.viewBoxWidth - shape.plotWidth) > 1 || Math.abs(shape.drawnWidth - shape.plotWidth) > 1) fail(where, 'the chart is not drawn at its box width (' + JSON.stringify(shape) + ')');
  if (shape.smallestText < 12) fail(where, 'chart text is ' + shape.smallestText + 'px (need at least 12px)');
  if (shape.outside.length) fail(where, 'chart text reaches past the plot: ' + shape.outside.slice(0, 3).join(', '));
  if (shape.tabStops !== 1) fail(where, 'a chart should be one tab stop (got ' + shape.tabStops + ')');
  if (!shape.numbersClosed) fail(where, 'the chart\'s numbers should start closed');
}

// ADR-218: Account's section menu (side column from 900px, chips above the sections below that) and
// the active Exam: after scrolling to the end, the timer and the navigator (on a phone, its
// "Questions" button) are still in view below the top bar.
async function accountExamShape(page) {
  return page.evaluate(async () => {
    const header = document.querySelector('.mlos-header');
    const top = header && getComputedStyle(header).display !== 'none' ? header.getBoundingClientRect().bottom : 0;
    const nav = document.querySelector('.account-jump-nav'), sections = document.querySelector('.account-sections');
    let account = null;
    if (nav && sections) {
      const n = nav.getBoundingClientRect(), s = sections.getBoundingClientRect();
      account = { side: n.right <= s.left + 1 && n.top < s.bottom, above: n.bottom <= s.top + 1, sticky: getComputedStyle(nav).position === 'sticky', stickyTop: parseFloat(getComputedStyle(nav).top) || 0 };
    }
    let exam = null;
    if (document.querySelector('main.exam-active')) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const inView = el => { if (!el || getComputedStyle(el).display === 'none') return false; const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= top - 1 && r.bottom <= innerHeight + 1; };
      const grid = document.querySelector('.exam-palette .exam-palette-grid');
      const gridTop = grid && getComputedStyle(document.querySelector('.exam-palette')).display !== 'none' ? grid.getBoundingClientRect().top : -1;
      const fieldset = document.querySelector('.exam-question fieldset');
      const probe = document.createElement('span');
      probe.textContent = '0'.repeat(20);
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
      fieldset.appendChild(probe);
      const ch = probe.getBoundingClientRect().width / 20;
      probe.remove();
      exam = { scrolled: Math.round(scrollY), timer: inView(document.querySelector('#exam-countdown')), jump: inView(document.querySelector('.exam-palette-jump')), navigator: gridTop >= top - 1 && gridTop < innerHeight - 44, questionCh: ch ? Math.round(fieldset.getBoundingClientRect().width / ch) : 0 };
      window.scrollTo(0, 0);
    }
    return { account, exam, pageTop: Math.round(top) };
  });
}

// ADR-215: which navigation each size gets. Phone portrait: bottom tab bar. Phone landscape: one
// slim top bar (≤48px) with icon-only workspace links. Tablet and desktop: top bar, no tab bar.
async function navigationShape(page) {
  return page.evaluate(() => {
    const header = document.querySelector('.mlos-header');
    const tabbar = document.querySelector('.mlos-tabbar');
    const links = [...document.querySelectorAll('.mlos-header [data-master]')];
    return {
      layout: document.body.dataset.navigationLayout || '',
      headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
      tabbar: Boolean(tabbar) && getComputedStyle(tabbar).display !== 'none',
      iconOnly: links.length > 0 && links.every(a => getComputedStyle(a.querySelector('span')).display === 'none' && Boolean(a.getAttribute('aria-label')))
    };
  });
}

async function focusCheck(page) {
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { ok: false, what: 'nothing focused' };
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2;
    const ring = cs.boxShadow && cs.boxShadow !== 'none';
    return { ok: outline || ring, what: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '') };
  });
}

const browser = await chromium.launch({ headless: true });
try {
  const typeCounts = [];
  const iconCounts = [];
  const fieldCounts = [];
  for (const def of PAGES) {
    const shots = [];
    for (const [name, width, height] of [...SIZES, ...ZOOM_SIZES]) {
      const zoom = name.includes('zoom');
      const where = def.id + ' @ ' + name + ' (' + width + '×' + height + ')';
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: zoom ? 2 : 1, hasTouch: width <= 1280 });
      if (def.signedIn !== false) await context.addInitScript(signedIn);
      const page = await context.newPage();
      const cspBlocked = [];
      page.on('console', m => { if (/Refused to apply inline style|style-src/.test(m.text())) cspBlocked.push(m.text().slice(0, 160)); });
      const state = { answered: false, ...def.state };
      await routeApi(page, state);
      try {
        await page.goto(origin + def.url);
        if (def.ready) await def.ready(page); else await page.locator('main').first().waitFor();
        await settle(page);
        const m = await measure(page);
        const row = { page: def.id, size: name, width, height, ...m };
        if (m.overflow > 1) fail(where, 'scrolls sideways by ' + m.overflow + 'px');
        if (m.widestCh > 76) fail(where, 'text line is ' + m.widestCh + ' characters wide ("' + m.widestText + '…")');
        if (cspBlocked.length) fail(where, 'CSP blocked an inline style: ' + cspBlocked[0]);
        // ADR-226 (visual brief 0b): learners never see internal terms or IDs.
        const internal = await page.evaluate(() => { const t = [...document.querySelectorAll('main')].map(m => m.innerText).join('\n'); const hit = t.match(/\bcanonical\b|projection|Server authoritative|exam:layout:q\d+@|dossier|content API|Refresh session/i); return hit ? hit[0] + ' in "' + t.slice(Math.max(0, hit.index - 40), hit.index + 60).replace(/\s+/g, ' ') + '"' : ''; });
        if (internal) fail(where, 'shows an internal term to learners: ' + internal);
        // ADR-230 (visual brief 4): one h1, headings in order, small capitals only in the page header,
        // fixed-width digits where numbers change, and the shared page header on learner pages.
        const type = await page.evaluate(() => {
          const shown = el => el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
          const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => shown(h) && !h.closest('[aria-hidden="true"],dialog:not([open])'));
          const levels = heads.map(h => Number(h.tagName[1]));
          const skips = [];
          for (let i = 1; i < levels.length; i++) if (levels[i] > levels[i - 1] + 1) skips.push('h' + levels[i - 1] + ' "' + heads[i - 1].textContent.trim().slice(0, 30) + '" → h' + levels[i] + ' "' + heads[i].textContent.trim().slice(0, 30) + '"');
          const eyebrows = [...document.querySelectorAll('.eyebrow')].filter(shown);
          const strayEyebrows = eyebrows.filter(e => e.nextElementSibling?.tagName !== 'H1').map(e => e.textContent.trim().slice(0, 40));
          const numeric = [...document.querySelectorAll('[role=timer],#exam-countdown,.study-progress-count,#exam-question-position,.metrics strong,.badge,.exam-palette-grid button')].filter(shown)
            .filter(el => /\d/.test(el.textContent) && !getComputedStyle(el).fontVariantNumeric.includes('tabular-nums')).map(el => el.className + ' "' + el.textContent.trim().slice(0, 20) + '"');
          const header = document.querySelector('main .page-heading');
          return { h1: levels.filter(l => l === 1).length, first: levels[0] || 0, skips, strayEyebrows, numeric, eyebrowCount: eyebrows.length,
            header: header ? { eyebrow: !!header.querySelector('.eyebrow'), h1: !!header.querySelector('h1'), p: !!header.querySelector('h1 ~ p') } : null };
        });
        if (type.h1 !== 1) fail(where, 'has ' + type.h1 + ' visible h1 headings (ADR-230 wants exactly one)');
        if (type.first !== 1) fail(where, 'first heading is h' + type.first + ', not the page h1 (ADR-230)');
        if (type.skips.length) fail(where, 'heading levels skip: ' + type.skips.slice(0, 3).join('; '));
        if (type.strayEyebrows.length) fail(where, 'small-capital label outside the page header: ' + type.strayEyebrows.slice(0, 3).join(', '));
        if (type.numeric.length) fail(where, 'changing numbers use proportional digits: ' + type.numeric.slice(0, 3).join(', '));
        if (['home', 'home-new-learner', 'library', 'vault', 'exam', 'account'].includes(def.id) && !(type.header && type.header.h1 && type.header.p && (type.header.eyebrow)))
          fail(where, 'learner page header is not eyebrow + h1 + one-line description: ' + JSON.stringify(type.header));
        typeCounts.push(type.eyebrowCount);
        // ADR-231 (visual brief 5): one icon set at 16, 20 or 24px with one stroke width, and every
        // control that shows only an icon has an accessible name.
        const icons = await page.evaluate(() => {
          const shown = el => el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
          const all = [...document.querySelectorAll('svg.mlos-icon')].filter(shown);
          const sizes = [], unnamed = [], strokes = [];
          for (const svg of all) {
            const box = svg.getBoundingClientRect();
            if (![16, 20, 24].some(n => Math.abs(box.width - n) < 0.6 && Math.abs(box.height - n) < 0.6)) sizes.push((svg.closest('[class]')?.className || 'svg') + ' ' + Math.round(box.width) + '×' + Math.round(box.height));
            if (svg.getAttribute('stroke-width') !== '2') strokes.push(svg.getAttribute('stroke-width'));
            const control = svg.closest('button,a,summary');
            if (control && !(control.getAttribute('aria-label') || '').trim() && !(control.getAttribute('aria-labelledby') || '').trim() && !control.innerText.trim())
              unnamed.push(control.tagName.toLowerCase() + '.' + (control.className || '') + ' ' + (control.getAttribute('href') || ''));
          }
          return { count: all.length, sizes, unnamed, strokes };
        });
        if (!zoom && icons.sizes.length) fail(where, 'icon not at 16, 20 or 24px: ' + icons.sizes.slice(0, 3).join(', '));
        if (icons.strokes.length) fail(where, 'icon stroke width is not 2: ' + icons.strokes.slice(0, 3).join(', '));
        if (icons.unnamed.length) fail(where, 'icon-only control has no accessible name: ' + icons.unnamed.slice(0, 3).join(', '));
        iconCounts.push(icons.count);
        // ADR-234 (visual brief 8): one style for text fields, selects, text areas and search: 16px text
        // (no iPhone zoom), at least 44px tall, 1px border in the muted colour, 8px corners (the header
        // search keeps its rounded shape), a visible label, and a hint that is not cut off.
        if (def.signedIn !== false && !zoom) {
          const fields = await page.evaluate(auditFields);
          if (fields.bad.length) fail(where, 'form field style (ADR-234): ' + fields.bad.slice(0, 4).join('; '));
          fieldCounts.push(fields.count);
        }
        if (def.signedIn !== false && !zoom) {
          const nav = await navigationShape(page);
          row.nav = nav;
          // An exam in progress hides the tab bar so a tap cannot leave the timed section by accident.
          if (def.id === 'exam-active' && nav.tabbar) fail(where, 'the tab bar should stay hidden during an exam');
          if (name === 'phone-portrait' && def.id !== 'exam-active' && (nav.layout !== 'phone' || !nav.tabbar)) fail(where, 'phone portrait should keep the bottom tab bar (layout ' + nav.layout + ', tab bar ' + nav.tabbar + ')');
          if (name === 'phone-landscape' && (nav.layout !== 'top' || nav.tabbar || nav.headerHeight > 48 || !nav.iconOnly)) fail(where, 'phone landscape should have one slim top bar ≤48px with icon-only links (layout ' + nav.layout + ', header ' + nav.headerHeight + 'px, tab bar ' + nav.tabbar + ', icon-only ' + nav.iconOnly + ')');
          if (!name.startsWith('phone') && (nav.layout !== 'top' || nav.tabbar)) fail(where, 'tablet and desktop should use top navigation with no bottom bar (layout ' + nav.layout + ', tab bar ' + nav.tabbar + ')');
        }
        if ((def.id === 'study-question' || def.id === 'study-answer') && !zoom) {
          const study = await studyShape(page);
          row.study = study;
          if (study.shortestOption < 48) fail(where, 'an answer option is ' + study.shortestOption + 'px tall (need at least 48px)');
          if (def.id === 'study-question' && name === 'phone-portrait' && (!study.sticky || !study.buttonVisible)) fail(where, 'Check answer should be sticky and visible above the tab bar (sticky ' + study.sticky + ', visible ' + study.buttonVisible + ')');
          if (def.id === 'study-answer') {
            // ADR-227: the explanation keeps its structure. "Other options" is a list, and the pipe table is a real
            // table that scrolls sideways inside its own box and never widens the page. The stem keeps its line break.
            const fmt = await page.evaluate(() => {
              const box = document.querySelector('.study .fmt-table');
              const r = box?.getBoundingClientRect();
              return { rows: box?.querySelector('table')?.rows.length || 0, options: document.querySelectorAll('.study .fmt-options li').length,
                inside: !!r && r.left >= -1 && r.right <= document.documentElement.clientWidth + 1, scrolls: !!box && getComputedStyle(box).overflowX === 'auto',
                wide: !!box && box.scrollWidth > box.clientWidth + 1, pageOverflow: document.documentElement.scrollWidth - innerWidth,
                stemBreaks: document.querySelectorAll('.study-question legend br').length };
            });
            row.format = fmt;
            if (fmt.rows !== 3) fail(where, 'the pipe table in the explanation should render as a table with 3 rows (got ' + fmt.rows + ')');
            if (fmt.options !== 3) fail(where, '"Other options" should be a list of 3 options (got ' + fmt.options + ')');
            if (!fmt.inside || !fmt.scrolls) fail(where, 'the table box should stay inside the screen and scroll sideways itself');
            if (fmt.pageOverflow > 1) fail(where, 'the explanation table widens the page by ' + fmt.pageOverflow + 'px');
            if (name === 'phone-portrait' && !fmt.wide) fail(where, 'on a phone the wide fixture table should scroll inside its own box');
            if (fmt.stemBreaks < 1) fail(where, 'the question stem lost its line break');
            if (width >= 900 && !study.sideBySide) fail(where, 'from 900px the explanation should sit to the right of the question after answering');
            if (width < 900 && !study.stacked) fail(where, 'below 900px the explanation should sit below the question');
            if (width >= 900 && (study.questionCh > 71 || study.feedbackCh > 71)) fail(where, 'Study columns are ' + study.questionCh + 'ch and ' + study.feedbackCh + 'ch wide (limit 70ch)');
            // ADR-225: on laptop and desktop each column is at least 480px and a one-line option does not wrap.
            if (width >= 1366 && (study.questionPx < 480 || study.feedbackPx < 480)) fail(where, 'Study columns are ' + study.questionPx + 'px and ' + study.feedbackPx + 'px wide (need at least 480px each)');
            if (width >= 1366 && study.firstOptionLines !== 1) fail(where, 'the one-line option "First synthetic option" wraps onto ' + study.firstOptionLines + ' lines');
            if (width >= 600 && study.optionsPx < 560 && !study.labelsBelow.every(Boolean)) fail(where, 'in a ' + study.optionsPx + 'px options column the result label should sit on its own line under the option text');
          }
          // ADR-225: the stem is no larger than the in-card heading (22px) from 600px; short screens keep 18px.
          if (width >= 600 && height > 500 && study.stemPx > 22.5) fail(where, 'the question stem is ' + study.stemPx + 'px (cap 22px)');
          if (study.progressEdges && study.progressEdges.some(edge => Math.abs(edge) > 1)) fail(where, 'the progress row is not aligned with the Study card (left/right offsets ' + study.progressEdges.join('px, ') + 'px)');
        }
        if (['home', 'home-new-learner', 'library', 'vault', 'nmc-topics'].includes(def.id) && !zoom) {
          const shape = await pageShape(page);
          row.shape = shape;
          const cols = width < 600 ? 1 : width < 1280 ? 2 : 3;
          if (def.id.startsWith('home')) {
            // ADR-225 (amends ADR-217): the snapshot is a full-width strip of three numbers side by side at every
            // width; below it, Confidence, NeuralVault and Exams share one row from 1280px (two cards: a row of two).
            const withConfidence = def.id === 'home';
            const expected = width < 600 ? 1 : width < 1280 ? 2 : withConfidence ? 3 : 2;
            if (shape.homeColumns !== expected) fail(where, 'Home cards are in ' + shape.homeColumns + ' column(s); expected ' + expected);
            if (!shape.snapshotFullRow) fail(where, 'the learning snapshot should take the full row');
            if (shape.snapshotMetrics !== 3 || shape.snapshotMetricTops !== 1) fail(where, 'the snapshot\'s three numbers should sit side by side (' + shape.snapshotMetrics + ' numbers on ' + shape.snapshotMetricTops + ' row(s))');
            if (shape.snapshotLabelPx < 13.5) fail(where, 'snapshot labels are ' + shape.snapshotLabelPx + 'px (need at least 14px)');
            if (shape.homeCardsBelow !== (withConfidence ? 3 : 2)) fail(where, 'Home shows ' + shape.homeCardsBelow + ' card(s) below the snapshot; expected ' + (withConfidence ? 3 : 2));
            if (width >= 1280 && shape.homeCardRowTops !== 1) fail(where, 'from 1280px the cards below the snapshot should share one row (' + shape.homeCardRowTops + ' rows)');
            if (withConfidence && expected === 2 && !shape.calibrationFullRow) fail(where, 'with two columns the Confidence card should take its own row');
            if (withConfidence) {
              const lines = await page.locator('[data-calibration="home"] li').count();
              if (lines !== 3) fail(where, 'the confidence card should show 3 levels (got ' + lines + ')');
              checkChart(where, await chartShape(page, '[data-calibration="home"]'), 3);
              if (lines === 3) await page.locator('[data-calibration="home"]').screenshot({ path: join(outDir, 'calibration-home-' + name + '.png'), animations: 'disabled' });
            } else if (await page.locator('[data-calibration="home"]').count()) fail(where, 'the Confidence card should not show before 50 answers');
            // ADR-236: reviews coming up sits inside the snapshot only when a review is coming up.
            if (withConfidence) checkChart(where, await chartShape(page, '[data-forecast="home"]'), 14, 'reviews coming up');
            else if (await page.locator('[data-forecast="home"]').count()) fail(where, 'Home should not show reviews coming up when none are scheduled');
            if (await page.locator('.learning-snapshot').innerText().then(t => /Saved attempts/.test(t))) fail(where, 'Home should no longer show saved attempts (ADR-236)');
          }
          if (def.id === 'nmc-topics') {
            if (shape.nmcColumns !== cols) fail(where, 'NMC topic cards are in ' + shape.nmcColumns + ' column(s); expected ' + cols);
            if (cols === 3 && shape.nmcTopics >= 3 && shape.nmcFirstRowTops !== 1) fail(where, 'the first three NMC topic cards should share one row at 3 columns');
            if (shape.nmcFilterTop !== null && Math.abs(shape.nmcFilterTop - shape.pageTop) > 1) fail(where, 'NMC search sticks at ' + shape.nmcFilterTop + 'px; the top bar ends at ' + shape.pageTop + 'px');
          }
          if (def.id === 'vault') {
            const expected = width >= 1280 ? 'side-by-side' : 'stacked';
            if (shape.vault !== expected) fail(where, 'NeuralVault concept list and note are ' + shape.vault + '; expected ' + expected);
            // ADR-227: a pipe table in a reviewed note is a real table inside its own box.
            const noteTable = await page.evaluate(() => { const box = document.querySelector('.canonical-note-table'); const r = box?.getBoundingClientRect(); return { rows: box?.querySelector('table')?.rows.length || 0, inside: !!r && r.left >= -1 && r.right <= document.documentElement.clientWidth + 1 }; });
            if (noteTable.rows !== 2 || !noteTable.inside) fail(where, 'the reviewed note table should render as a 2-row table inside the screen (' + JSON.stringify(noteTable) + ')');
          }
          if (def.id === 'library' && width >= 1280 && shape.library !== 'side-by-side') fail(where, 'Library explorer and concept should sit side by side from 1280px (got ' + shape.library + ')');
        }
        if (def.id === 'account' && !zoom) {
          const { account, pageTop } = await accountExamShape(page);
          row.account = account;
          const lines = await page.locator('[data-calibration="record"] li').count();
          if (lines !== 3) fail(where, 'the Learning record should show 3 confidence levels (got ' + lines + ')');
          checkChart(where, await chartShape(page, '[data-calibration="record"]'), 3);
          if (!account) fail(where, 'Account section menu not found');
          else if (width >= 900 && (!account.side || !account.sticky || Math.abs(account.stickyTop - pageTop - 16) > 1)) fail(where, 'from 900px the Account section menu should be a sticky column at the side, 16px below the top bar (' + JSON.stringify(account) + ', top bar ends at ' + pageTop + 'px)');
          else if (width < 900 && !account.above) fail(where, 'below 900px the Account section menu should sit above the sections (' + JSON.stringify(account) + ')');
        }
        if (def.id === 'study-workspace' && !zoom) {
          checkChart(where, await chartShape(page, '[data-forecast="study"]'), 14, 'reviews coming up');
          await page.locator('[data-forecast="study"]').screenshot({ path: join(outDir, 'forecast-study-' + name + '.png'), animations: 'disabled' });
        }
        if (def.id === 'exam-result' && !zoom) {
          checkChart(where, await chartShape(page, '[data-learner-chart="exam-sections"]'), 3, 'exam by section');
          const above = await page.evaluate(() => { const c = document.querySelector('[data-learner-chart="exam-sections"]'); const t = document.querySelector('.exam-page .table-wrap'); return Boolean(c && t && (c.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); });
          if (!above) fail(where, 'the exam-by-section chart should sit above the section table');
          await page.locator('[data-learner-chart="exam-sections"]').screenshot({ path: join(outDir, 'exam-sections-' + name + '.png'), animations: 'disabled' });
        }
        if (def.id === 'exam-active') {
          const { exam } = await accountExamShape(page);
          row.exam = exam;
          const sheet = usesSheet(width, height);
          if (!exam?.timer) fail(where, 'the Exam timer is not in view after scrolling (' + JSON.stringify(exam) + ')');
          if (sheet && !exam?.jump) fail(where, 'on a phone the Exam "Questions" button should stay in view (' + JSON.stringify(exam) + ')');
          if (!sheet && !exam?.navigator) fail(where, 'on tablet and desktop the Exam question navigator should stay in view (' + JSON.stringify(exam) + ')');
          if (exam && exam.questionCh > 71) fail(where, 'the Exam question is ' + exam.questionCh + 'ch wide (limit 70ch)');
        }
        // ADR-225: plain zeros everywhere. Body text, the Study Now time chips and the calibration lines on Home
        // and Account use "MLOS Digits"; the Exam timer keeps fixed-width digits.
        if (['home', 'account', 'exam-active'].includes(def.id) && (name === 'phone-portrait' || name === 'desktop')) {
          const digits = await page.evaluate(() => {
            const family = el => el ? getComputedStyle(el).fontFamily : null;
            const timer = document.querySelector('.exam-timer strong');
            let timerSame = null;
            if (timer) {
              const width = text => { const copy = timer.cloneNode(false); copy.textContent = text; timer.after(copy); const w = copy.getBoundingClientRect().width; copy.remove(); return w; };
              timerSame = Math.abs(width('00:00') - width('11:11')) < 0.5;
            }
            return { body: family(document.body), chip: family(document.querySelector('.duration-options button')), calibration: family(document.querySelector('[data-calibration] li')),
              timer: family(timer), timerNumeric: timer ? getComputedStyle(timer).fontVariantNumeric : null, timerSame };
          });
          row.digits = digits;
          const required = def.id === 'home' ? ['body', 'chip', 'calibration'] : def.id === 'account' ? ['body', 'calibration'] : ['body', 'timer'];
          for (const key of required) if (!/^"?MLOS Digits"?,/.test(digits[key] || '')) fail(where, key + ' does not use MLOS Digits (' + digits[key] + ')');
          if (def.id === 'exam-active' && (!/tabular-nums/.test(digits.timerNumeric || '') || !digits.timerSame)) fail(where, 'the Exam timer should keep fixed-width digits (' + digits.timerNumeric + ', same width ' + digits.timerSame + ')');
        }
        if (name === 'phone-landscape') {
          const type = await shortHeightType(page);
          row.type = type;
          const caps = { body: 16, h1: 24, h2: 20, stem: 18 };
          for (const [key, cap] of Object.entries(caps)) if (type[key] > cap + 0.5) fail(where, key + ' text is ' + type[key] + 'px; short-height cap is ' + cap + 'px');
          if (def.id === 'study-question') {
            const fold = await aboveFold(page);
            row.fold = fold;
            if (!fold.stem || fold.options < 2) fail(where, 'question stem ' + (fold.stem ? 'and ' : 'not visible; ') + fold.options + ' option(s) visible without scrolling between ' + fold.top + 'px and ' + fold.bottom + 'px (need the stem and 2)');
          }
          if (def.id === 'exam-active') {
            await page.evaluate(() => window.scrollTo(0, 0));
            const fold = await aboveFold(page, '.exam-question');
            row.fold = fold;
            if (!fold.stem || fold.options < 3) fail(where, 'Exam question stem ' + (fold.stem ? 'and ' : 'not visible; ') + fold.options + ' option(s) visible without scrolling between ' + fold.top + 'px and ' + fold.bottom + 'px (need the stem and 3)');
          }
        }
        if (!zoom) {
          const file = join(outDir, def.id + '-' + name + '.png');
          await page.screenshot({ path: file, fullPage: false, animations: 'disabled' });
          shots.push({ name, width, height, file });
          const focus = await focusCheck(page);
          row.focus = focus.what;
          if (!focus.ok) fail(where, 'keyboard focus not visible on ' + focus.what);
        }
        report.push(row);
      } catch (error) {
        fail(where, 'did not load: ' + error.message.split('\n')[0]);
        await page.screenshot({ path: join(outDir, 'failed-' + def.id + '-' + name + '.png') }).catch(() => {});
      }
      await context.close();
    }
    // Contact sheet: the six sizes side by side, scaled to the same height.
    if (shots.length) {
      const sheet = await browser.newPage({ viewport: { width: 1800, height: 600 } });
      const tiles = await Promise.all(shots.map(async s => '<figure><img src="data:image/png;base64,' + (await readFile(s.file)).toString('base64') + '"><figcaption>' + s.name + ' ' + s.width + '×' + s.height + '</figcaption></figure>'));
      await sheet.setContent('<!doctype html><style>body{margin:0;padding:12px;font:14px system-ui;background:#e9ece8}h1{font-size:16px;margin:0 0 8px}main{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}figure{margin:0;background:#fff;padding:6px;border-radius:6px}img{display:block;height:380px;width:auto;border:1px solid #ccc}figcaption{margin-top:4px}</style><h1>' + def.id + '</h1><main>' + tiles.join('') + '</main>');
      await sheet.screenshot({ path: join(outDir, 'sheet-' + def.id + '.png'), fullPage: true });
      await sheet.close();
    }
  }
  if (!typeCounts.length) fail('ADR-230 type audit', 'ran on no page');
  console.log('ADR-230 type audit: ' + typeCounts.length + ' page loads, at most ' + Math.max(...typeCounts) + ' small-capital labels on one page');
  if (!iconCounts.length || Math.max(...iconCounts) === 0) fail('ADR-231 icon audit', 'saw no icons');
  if (!fieldCounts.length || Math.max(...fieldCounts) === 0) fail('ADR-234 field audit', 'saw no form fields');
  console.log('ADR-234 field audit: ' + fieldCounts.length + ' page loads, up to ' + Math.max(...fieldCounts) + ' fields on one page');
  console.log('ADR-231 icon audit: ' + iconCounts.length + ' page loads, up to ' + Math.max(...iconCounts) + ' icons on one page');

  // ADR-235: the calibration chart. Keyboard: one tab stop; ArrowRight shows the readout in the tooltip
  // and the polite live line; Escape hides it. Tap on a phone shows the same readout. Below 50 answers
  // (a 40-answer learner) Account shows ADR-223's progress sentence with no chart and Home has no card.
  for (const [name, width, height] of [['phone', 390, 844], ['laptop', 1366, 768]]) {
    const where = 'calibration chart (ADR-235) @ ' + name;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900 });
    await context.addInitScript(signedIn);
    const page = await context.newPage();
    await routeApi(page, { answered: false });
    try {
      await page.goto(origin + '/');
      const plot = page.locator('[data-calibration="home"] .chart-plot');
      await plot.waitFor();
      await plot.focus();
      await page.keyboard.press('ArrowRight');
      const shown = await page.evaluate(() => {
        const fig = document.querySelector('[data-calibration="home"] figure.chart');
        const tip = fig.querySelector('.chart-tooltip');
        const r = tip.getBoundingClientRect(), p = fig.querySelector('.chart-plot').getBoundingClientRect();
        return { tip: tip.hidden ? '' : tip.textContent, live: fig.querySelector('.chart-readout').textContent, active: fig.querySelectorAll('.chart-row.is-active').length, inside: r.left >= 0 && r.right <= document.documentElement.clientWidth + 1 && r.top >= p.top - 80, focusRing: getComputedStyle(fig.querySelector('.chart-plot')).outlineStyle };
      });
      if (!/% right \(likely \d+–\d+%\), Unsure, 10 answers/.test(shown.tip)) fail(where, 'ArrowRight should show the first level in the tooltip (got "' + shown.tip + '")');
      if (shown.live !== shown.tip) fail(where, 'the live readout should match the tooltip (got "' + shown.live + '")');
      if (shown.active !== 1) fail(where, 'one mark should be highlighted (got ' + shown.active + ')');
      if (!shown.inside) fail(where, 'the tooltip should stay on screen');
      if (shown.focusRing === 'none') fail(where, 'the focused chart should show a focus ring');
      await page.keyboard.press('End');
      const last = await page.locator('[data-calibration="home"] .chart-tooltip').textContent();
      if (!/Certain, 20 answers/.test(last || '')) fail(where, 'End should move to the last level (got "' + last + '")');
      await page.locator('[data-calibration="home"]').screenshot({ path: join(outDir, 'calibration-keyboard-' + name + '.png'), animations: 'disabled' });
      await page.keyboard.press('Escape');
      if (await page.locator('[data-calibration="home"] .chart-tooltip').isVisible()) fail(where, 'Escape should hide the tooltip');
      const numbers = page.locator('[data-calibration="home"] details.chart-numbers');
      await numbers.locator('summary').click();
      const tableRows = await numbers.locator('tbody tr').count();
      if (tableRows !== 3) fail(where, 'Show numbers should list 3 levels (got ' + tableRows + ')');
      if (width < 900) {
        await numbers.locator('summary').click();
        await page.locator('[data-calibration="home"] .chart-row[data-index="1"] .chart-hit').tap();
        const tapped = await page.locator('[data-calibration="home"] .chart-tooltip').textContent();
        if (!/Fairly sure, 15 answers/.test(tapped || '')) fail(where, 'a tap should show that level\'s readout (got "' + tapped + '")');
      }
    } catch (error) {
      fail(where, 'did not run: ' + error.message.split('\n')[0]);
    }
    await context.close();
    const fewer = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900 });
    await fewer.addInitScript(signedIn);
    const early = await fewer.newPage();
    await routeApi(early, { answered: false, fortyAnswers: true });
    const whereEarly = 'calibration at 40 answers (ADR-235) @ ' + name;
    try {
      await early.goto(origin + '/web/account.html');
      await early.getByText('Answer 10 more questions with a confidence choice', { exact: false }).first().waitFor();
      if (await early.locator('[data-calibration] figure.chart, [data-calibration] svg').count()) fail(whereEarly, 'no chart should show before 50 answers');
      await early.locator('[data-calibration="record"]').screenshot({ path: join(outDir, 'calibration-40-answers-' + name + '.png'), animations: 'disabled' });
      await early.goto(origin + '/');
      await early.getByRole('link', { name: /^(Start \d+ min|Open Study)/ }).first().waitFor();
      await settle(early);
      if (await early.locator('[data-calibration="home"]').count()) fail(whereEarly, 'Home should show no Confidence card before 50 answers');
    } catch (error) {
      fail(whereEarly, 'did not run: ' + error.message.split('\n')[0]);
    }
    await fewer.close();
  }
  console.log('ADR-235 chart audit: calibration at its box width with 12px text at every size, one tab stop, arrow keys, End, Escape, tap on a phone, Show numbers, and no chart at 40 answers');

  // ADR-232: the first run on Home. Three screens, skippable, never shown again once done or skipped;
  // the exam goal is saved to the account and the chosen time starts the first session; the Home card
  // row (with its calibration slot) stays under it. Phone and desktop.
  for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) {
    for (const outcome of ['done', 'skipped']) {
      const where = 'first run ' + outcome + ' @ ' + name;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900 });
      await context.addInitScript(signedIn);
      const page = await context.newPage();
      const state = { answered: false, firstRun: true };
      await routeApi(page, state);
      try {
        await page.goto(origin + '/');
        const run = page.locator('#first-run');
        await run.getByRole('heading', { name: 'Set your exam and date', exact: true }).waitFor();
        if (!(await page.locator('.home-cards').count())) fail(where, 'the Home card row should stay under the first run');
        if (outcome === 'skipped') {
          await run.getByRole('button', { name: 'Skip setup', exact: true }).click();
        } else {
          await run.getByLabel('Exam', { exact: true }).selectOption('ini-cet');
          await run.getByRole('button', { name: 'Save and continue', exact: true }).click();
          await run.getByRole('heading', { name: 'How much time can you study on most days?', exact: true }).waitFor();
          if (!(await page.evaluate(() => document.activeElement?.id === 'first-run-title'))) fail(where, 'focus should move to the new screen heading');
          if (JSON.stringify(state.savedProfile) !== JSON.stringify({ schemaVersion: 1, pathwayIds: ['ini-cet'], primaryPathwayId: 'ini-cet' })) fail(where, 'the exam goal was not saved to the account (' + JSON.stringify(state.savedProfile) + ')');
          await run.getByRole('button', { name: '30 min', exact: true }).click();
          await run.getByRole('button', { name: 'Continue', exact: true }).click();
          await run.getByRole('heading', { name: 'Start your first session', exact: true }).waitFor();
          const start = await run.getByRole('link', { name: 'Start 30 min →', exact: true }).getAttribute('href');
          if (start !== '/web/medical.html?studyNow=30') fail(where, 'the first session should start with the chosen time (' + start + ')');
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          if (overflow > 1) fail(where, 'horizontal overflow ' + overflow + 'px on the last screen');
          await page.screenshot({ path: join(outDir, 'first-run-step-3-' + name + '.png'), fullPage: true });
        }
        const flag = await page.evaluate(() => localStorage.getItem('mlos-first-run-v1'));
        if (flag !== outcome) fail(where, 'expected the first-run flag "' + outcome + '", got ' + flag);
        await page.reload();
        await page.locator('#study-next').waitFor();
        if (await page.locator('#first-run').count()) fail(where, 'the first run came back after it was ' + outcome);
      } catch (error) {
        fail(where, error.message.split('\n')[0]);
        await page.screenshot({ path: join(outDir, 'failed-first-run-' + outcome + '-' + name + '.png') }).catch(() => {});
      }
      await context.close();
    }
  }
  console.log('ADR-232 first-run audit: phone and desktop, done and skipped, goal saved, chosen time, never shown again');

  // ADR-233: installed-app polish. The manifest's shortcut icons and install screenshots load at the sizes it
  // states, its shortcuts open real pages, and app pages carry the iOS status bar tag.
  {
    const where = 'installed app (ADR-233)';
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(signedIn);
    const page = await context.newPage();
    await routeApi(page, { answered: false });
    try {
      await page.goto(origin + '/');
      const style = await page.locator('meta[name="apple-mobile-web-app-status-bar-style"]').getAttribute('content');
      if (style !== 'default') fail(where, 'iOS status bar style should be default, got ' + style);
      const manifest = await page.evaluate(async () => (await fetch('/web/manifest.webmanifest')).json());
      const images = [...manifest.shortcuts.flatMap(s => s.icons), ...manifest.screenshots];
      for (const image of images) {
        const size = await page.evaluate(src => new Promise(done => { const img = new Image(); img.onload = () => done(img.naturalWidth + 'x' + img.naturalHeight); img.onerror = () => done('missing'); img.src = src; }), image.src);
        if (size !== image.sizes) fail(where, image.src + ' is ' + size + ', the manifest says ' + image.sizes);
      }
      for (const shortcut of manifest.shortcuts) {
        const status = await page.evaluate(async url => (await fetch(url)).status, shortcut.url);
        if (status !== 200) fail(where, shortcut.name + ' opens ' + shortcut.url + ' with ' + status);
      }
      console.log('ADR-233 installed-app audit: ' + manifest.shortcuts.length + ' shortcuts, ' + images.length + ' manifest images at their stated sizes, iOS status bar tag');
    } catch (error) {
      fail(where, error.message.split('\n')[0]);
    }
    await context.close();
  }

  // ADR-234: error text under the field. In NeuralVault, saving an empty note and searching with one
  // letter show the message under the field (not the browser bubble), mark the field invalid, link the
  // message to it and put focus on it; typing a valid value clears the message. Phone and desktop.
  for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) {
    const where = 'field errors (ADR-234) @ ' + name;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900 });
    await context.addInitScript(signedIn);
    const page = await context.newPage();
    await routeApi(page, { answered: false });
    try {
      await page.goto(origin + '/web/vault.html?concept=' + encodeURIComponent(conceptId));
      await page.getByRole('heading', { name: concepts[0].label, exact: true }).waitFor();
      const errorFor = selector => page.evaluate(sel => {
        const field = document.querySelector(sel);
        const id = (field.getAttribute('aria-describedby') || '').split(/\s+/).find(x => x.startsWith('field-error-'));
        const note = id && document.getElementById(id);
        const fb = field.getBoundingClientRect(), nb = note?.getBoundingClientRect();
        return { invalid: field.getAttribute('aria-invalid'), text: note?.textContent || '', below: !!nb && nb.top >= fb.bottom - 1, focused: document.activeElement === field, color: note ? getComputedStyle(note).color : '' };
      }, selector);
      const note = '#create-note-form textarea[name=bodyMarkdown]';
      await page.locator('#create-note-form').getByRole('button', { name: 'Save note', exact: true }).click();
      let state = await errorFor(note);
      if (state.invalid !== 'true' || state.text !== 'This can’t be empty.' || !state.below || !state.focused) fail(where, 'empty note: ' + JSON.stringify(state));
      await page.screenshot({ path: join(outDir, 'field-error-' + name + '.png') });
      await page.locator(note).fill('Synthetic cue.');
      state = await errorFor(note);
      if (state.invalid !== null || state.text) fail(where, 'the note message should clear once the field has text: ' + JSON.stringify(state));
      const browse = page.locator('#vault-concept-browser');
      if (!(await browse.evaluate(d => d.open))) await browse.locator('summary').click();
      const search = '#vault-search-form input[name=q]';
      await page.locator(search).fill('a');
      await page.locator('#vault-search-form').getByRole('button', { name: 'Search', exact: true }).click();
      state = await errorFor(search);
      if (state.invalid !== 'true' || state.text !== 'Use at least 2 characters.' || !state.below || !state.focused) fail(where, 'one-letter search: ' + JSON.stringify(state));
      await page.locator(search).fill('ab');
      state = await errorFor(search);
      if (state.invalid !== null) fail(where, 'the search message should clear at two letters');
    } catch (error) {
      fail(where, error.message.split('\n')[0]);
      await page.screenshot({ path: join(outDir, 'failed-field-error-' + name + '.png') }).catch(() => {});
    }
    await context.close();
  }
  console.log('ADR-234 field error audit: NeuralVault note and search, phone and desktop, message under the field, focus, cleared on edit');

  // ADR-216: a Study image fits the question column on a phone and opens larger, from the image
  // itself and from its "Open image larger" button, and closes with Close and with Escape.
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await context.addInitScript(signedIn);
    const page = await context.newPage();
    await routeApi(page, { answered: false, media: true });
    await page.goto(origin + '/web/medical.html?studyNow=10');
    await page.getByText('Question 1 of 1', { exact: false }).waitFor();
    const image = page.locator('.study-question .question-media img');
    await image.waitFor();
    await page.waitForFunction(() => { const img = document.querySelector('.study-question .question-media img'); return img?.complete && img.naturalWidth > 0; });
    const fit = await page.evaluate(() => {
      const img = document.querySelector('.study-question .question-media img').getBoundingClientRect();
      const column = document.querySelector('.study-question').getBoundingClientRect();
      return { fits: img.left >= column.left - 1 && img.right <= column.right + 1, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    if (!fit.fits || fit.overflow > 1) fail('study image @ 390×844', 'image does not fit the question column (overflow ' + fit.overflow + 'px)');
    const viewer = page.locator('dialog.media-viewer');
    await page.getByRole('button', { name: 'Open image larger' }).click();
    await viewer.waitFor({ state: 'visible' });
    const big = await page.evaluate(() => { const r = document.querySelector('dialog.media-viewer img').getBoundingClientRect(); return { width: Math.round(r.width), inView: r.top >= 0 && r.bottom <= innerHeight + 1, src: document.querySelector('dialog.media-viewer img').src }; });
    if (!big.inView || big.width < 300 || !big.src.endsWith('/layout-fixture.png')) fail('study image @ 390×844', 'the larger image did not open full width inside the screen (' + JSON.stringify(big) + ')');
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'hidden' });
    await image.click();
    await viewer.waitFor({ state: 'visible' });
    await viewer.getByRole('button', { name: 'Close' }).click();
    await viewer.waitFor({ state: 'hidden' });
    await context.close();
  }

  // ADR-222, widened by ADR-225: every digit is drawn from a system font ("MLOS Digits" is first in --font),
  // question text, progress line and answer outcome included.
  // Screenshots of the owner's three examples in Study, phone and desktop, light and dark (sheet-study-digits).
  {
    const shots = [];
    for (const theme of ['light', 'dark']) {
      for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1920, 1080]]) {
        const where = 'study digits @ ' + name + ' ' + theme;
        const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, colorScheme: theme });
        await context.addInitScript(signedIn);
        await context.addInitScript((t) => localStorage.setItem('mlos-navigation-v1', JSON.stringify({ version: 1, theme: t })), theme);
        const page = await context.newPage();
        await routeApi(page, { answered: false, digits: true });
        try {
          await page.goto(origin + '/web/medical.html?studyNow=10');
          await page.getByText('Question 1 of 1', { exact: false }).waitFor();
          await page.locator('input[name="answer"][value="b"]').check();
          await page.getByRole('button', { name: 'Check answer' }).click();
          await page.getByRole('heading', { name: 'Incorrect. Review the reasoning.' }).waitFor();
          await page.evaluate(() => document.fonts.ready);
          await settle(page);
          const fonts = await page.evaluate(() => {
            const family = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).fontFamily : null; };
            return {
              stem: family('.study-question legend'), option: family('.study-question .option'), explanation: family('.study .explanation p'),
              progress: family('.study-progress-count'), outcome: family('.answer-outcome h2'),
              appearance: document.documentElement.dataset.appearance,
              digitFaces: [...document.fonts].filter(f => f.family.replace(/"/g, '') === 'MLOS Digits').map(f => f.weight + ':' + f.status)
            };
          });
          if (fonts.appearance !== theme) fail(where, 'page is in ' + fonts.appearance + ' appearance, not ' + theme);
          for (const key of ['stem', 'option', 'explanation', 'progress', 'outcome']) if (!/^"?MLOS Digits"?,/.test(fonts[key] || '')) fail(where, key + ' does not use MLOS Digits (' + fonts[key] + ')');
          if (!fonts.digitFaces.some(f => f.endsWith(':loaded'))) fail(where, 'no system font was found for MLOS Digits (' + fonts.digitFaces.join(', ') + '); zeros stay slashed');
          report.push({ page: 'study-digits', size: name, theme, width, height, digitFaces: fonts.digitFaces });
          const file = join(outDir, 'study-digits-' + name + '-' + theme + '.png');
          await page.screenshot({ path: file, fullPage: false, animations: 'disabled' });
          shots.push({ name: name + ' ' + theme, width, height, file });
        } catch (error) {
          fail(where, 'did not load: ' + error.message.split('\n')[0]);
        }
        await context.close();
      }
    }
    if (shots.length) {
      const sheet = await browser.newPage({ viewport: { width: 1800, height: 600 } });
      const tiles = await Promise.all(shots.map(async s => '<figure><img src="data:image/png;base64,' + (await readFile(s.file)).toString('base64') + '"><figcaption>' + s.name + ' ' + s.width + '×' + s.height + '</figcaption></figure>'));
      await sheet.setContent('<!doctype html><style>body{margin:0;padding:12px;font:14px system-ui;background:#e9ece8}h1{font-size:16px;margin:0 0 8px}main{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}figure{margin:0;background:#fff;padding:6px;border-radius:6px}img{display:block;height:520px;width:auto;border:1px solid #ccc}figcaption{margin-top:4px}</style><h1>study-digits: 10 ng/mL, &gt;200 ng/mL, SpO2 90% (ADR-222, ADR-225)</h1><main>' + tiles.join('') + '</main>');
      await sheet.screenshot({ path: join(outDir, 'sheet-study-digits.png'), fullPage: true });
      await sheet.close();
    }
  }

  // ADR-229 (visual brief 3): every palette in light and dark keeps text readable. For each text node on
  // the page the check works out the colour behind it (solid fills, see-through fills blended down,
  // and every stop of a gradient) and fails below 4.5:1 (3:1 for large text). Disabled controls are
  // exempt, as in WCAG 1.4.3. The signed-out landing page is frozen by its own test and is not audited.
  // Dark pages are photographed for review (sheet-dark-sage, sheet-dark-lavender).
  {
    const AUDITED = PAGES.filter(def => def.signedIn !== false);
    const VIEWS = [['phone', 390, 844], ['laptop', 1366, 768]];
    const auditText = () => {
      const parse = (value) => {
        let m = /^rgba?\(([^)]+)\)$/.exec(value);
        if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
        m = /^color\(srgb ([^)]+)\)$/.exec(value);
        if (m) { const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
        return null;
      };
      const over = (top, base) => ({ r: top.r * top.a + base.r * (1 - top.a), g: top.g * top.a + base.g * (1 - top.a), b: top.b * top.a + base.b * (1 - top.a), a: 1 });
      const lum = (c) => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
      const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
      const canvas = dark ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
      // Possible colours behind an element: blend see-through fills down to the first solid fill or gradient.
      const backdrops = (el) => {
        const layers = [];
        for (let node = el; node; node = node.parentElement) {
          const cs = getComputedStyle(node);
          const stops = cs.backgroundImage.includes('gradient') ? [...cs.backgroundImage.matchAll(/(?:rgba?|color)\([^)]*\)/g)].map(m => parse(m[0])).filter(Boolean) : [];
          const fill = parse(cs.backgroundColor);
          if (stops.length) { let bases = stops.map(s => over(s, fill && fill.a ? over(fill, canvas) : canvas)); for (const l of layers.reverse()) bases = bases.map(b => over(l, b)); return bases; }
          if (fill && fill.a > 0) { if (fill.a >= 1) { let base = fill; for (const l of layers.reverse()) base = over(l, base); return [base]; } layers.push(fill); }
        }
        let base = canvas; for (const l of layers.reverse()) base = over(l, base); return [base];
      };
      const found = new Map();
      let checked = 0;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        if (!el || el.closest('script,style,noscript,template,[hidden],:disabled,[aria-disabled="true"],fieldset:disabled')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility !== 'visible' || cs.display === 'none') continue;
        let opacity = 1; for (let n = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
        if (opacity === 0) continue;
        const fg = parse(cs.color);
        if (!fg) continue;
        checked += 1;
        const size = parseFloat(cs.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
        const need = large ? 3 : 4.5;
        const worst = Math.min(...backdrops(el).map(bg => ratio(over({ ...fg, a: fg.a * opacity }, bg), bg)));
        if (worst < need) {
          const key = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '') + ' "' + node.nodeValue.trim().slice(0, 28) + '"';
          if (!found.has(key)) found.set(key, key + ' ' + worst.toFixed(2) + ':1 (needs ' + need + ', colour ' + cs.color + ')');
        }
      }
      return { checked, problems: [...found.values()] };
    };
    // The audit must catch faint text and pass plain text, or a pass means nothing.
    {
      const control = await browser.newPage();
      await control.setContent('<!doctype html><style>body{background:#fff;color:#111;font:16px system-ui}.faint{color:#aaa}.big{color:#888;font-size:28px}.mixed{background:color-mix(in srgb,#000 2%,#fff);color:#959595}</style><p>Plain text</p><p class="faint">Faint text</p><p class="big">Large grey</p><p class="mixed">Mixed fill</p><button disabled class="faint">Disabled</button>');
      const result = await control.evaluate(auditText);
      const flagged = result.problems.join(' | ');
      if (result.checked < 4 || !/Faint text/.test(flagged) || !/Mixed fill/.test(flagged) || /Plain text|Large grey|Disabled/.test(flagged)) fail('colour audit self-test', 'the contrast audit does not tell faint from plain text (' + result.checked + ' checked: ' + flagged + ')');
      await control.close();
    }
    const auditCounts = [];
    for (const palette of ['sage_precision', 'lavender_precision']) {
      const shots = [];
      for (const theme of ['light', 'dark']) {
        for (const [size, width, height] of VIEWS) {
          for (const def of AUDITED) {
            const where = 'colour ' + palette.split('_')[0] + ' ' + theme + ' ' + def.id + ' @ ' + size;
            const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, colorScheme: theme, reducedMotion: 'reduce' });
            await context.addInitScript(signedIn);
            await context.addInitScript(([t, p]) => localStorage.setItem('mlos-navigation-v1', JSON.stringify({ version: 1, theme: t, palette: p })), [theme, palette]);
            const page = await context.newPage();
            await routeApi(page, { answered: false, ...def.state });
            try {
              await page.goto(origin + def.url);
              if (def.ready) await def.ready(page); else await page.locator('main').first().waitFor();
              await settle(page);
              const shown = await page.evaluate(() => ({ appearance: document.documentElement.dataset.appearance, palette: document.documentElement.dataset.palette, themeColor: [...document.querySelectorAll('meta[name="theme-color"]')].map(m => m.content) }));
              if (shown.appearance !== theme || shown.palette !== palette) fail(where, 'page shows ' + shown.palette + ' ' + shown.appearance);
              const surface = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--surface').trim().toUpperCase());
              if (!shown.themeColor.length || shown.themeColor.some(c => c.toUpperCase() !== surface)) fail(where, 'theme-color ' + shown.themeColor.join(', ') + ' does not match the header surface ' + surface);
              const audit = await page.evaluate(auditText);
              if (audit.checked < 10) fail(where, 'the contrast audit read only ' + audit.checked + ' pieces of text');
              auditCounts.push(audit.checked);
              for (const problem of audit.problems.slice(0, 12)) fail(where, 'hard to read: ' + problem);
              if (def.id === 'home' && size === 'phone' && await page.locator('[data-calibration="home"] figure.chart').count()) {
                await page.locator('[data-calibration="home"]').screenshot({ path: join(outDir, 'calibration-' + palette.split('_')[0] + '-' + theme + '.png'), animations: 'disabled' });
              } else if (def.id === 'home' && size === 'phone') fail(where, 'the calibration chart is missing (ADR-235)');
              // ADR-236: the two learner charts in both palettes, light and dark.
              for (const [id, sel, file] of [['study-workspace', '[data-forecast="study"]', 'forecast'], ['exam-result', '[data-learner-chart="exam-sections"]', 'exam-sections']]) {
                if (def.id !== id || size !== 'phone') continue;
                if (await page.locator(sel + ' figure.chart').count()) await page.locator(sel).screenshot({ path: join(outDir, file + '-' + palette.split('_')[0] + '-' + theme + '.png'), animations: 'disabled' });
                else fail(where, 'the ' + file + ' chart is missing (ADR-236)');
              }
              if (theme === 'dark' && size === 'phone') {
                const file = join(outDir, 'dark-' + palette.split('_')[0] + '-' + def.id + '.png');
                await page.screenshot({ path: file, fullPage: false, animations: 'disabled' });
                shots.push({ name: def.id, width, height, file });
              }
            } catch (error) {
              fail(where, 'did not load: ' + error.message.split('\n')[0]);
            }
            await context.close();
          }
        }
      }
      if (shots.length) {
        const sheet = await browser.newPage({ viewport: { width: 1800, height: 600 } });
        const tiles = await Promise.all(shots.map(async s => '<figure><img src="data:image/png;base64,' + (await readFile(s.file)).toString('base64') + '"><figcaption>' + s.name + ' ' + s.width + '×' + s.height + '</figcaption></figure>'));
        await sheet.setContent('<!doctype html><style>body{margin:0;padding:12px;font:14px system-ui;background:#e9ece8}h1{font-size:16px;margin:0 0 8px}main{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}figure{margin:0;background:#fff;padding:6px;border-radius:6px}img{display:block;height:520px;width:auto;border:1px solid #ccc}figcaption{margin-top:4px}</style><h1>dark ' + palette.split('_')[0] + ' (ADR-229)</h1><main>' + tiles.join('') + '</main>');
        await sheet.screenshot({ path: join(outDir, 'sheet-dark-' + palette.split('_')[0] + '.png'), fullPage: true });
        await sheet.close();
      }
    }
    console.log('ADR-229 contrast audit: ' + auditCounts.length + ' page loads, ' + auditCounts.reduce((a, b) => a + b, 0) + ' pieces of text checked (fewest on one page: ' + Math.min(...auditCounts) + ')');
  }

  // ADR-228 (visual brief 2): pressed, focus, disabled and busy states on Home and Study, the
  // one-time answer reveal, and the selected item in the Vault list.
  {
    const where = 'interaction states @ 390×844';
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await context.addInitScript(signedIn);
    const page = await context.newPage();
    let release;
    const state = { answered: false, hold: new Promise(r => { release = r; }) };
    await routeApi(page, state);
    const scaleOf = sel => page.evaluate(s => { const t = getComputedStyle(document.querySelector(s)).transform; return t === 'none' ? 1 : new DOMMatrix(t).a; }, sel);
    const pressCheck = async (sel, label, expectPress = true) => {
      // The Next button sits under the revealed explanation, below the fold at 390×844; a press outside the viewport hits nothing.
      await page.locator(sel).first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      const box = await page.locator(sel).first().boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(220);
      const scale = await scaleOf(sel);
      await page.mouse.move(1, 1);
      await page.mouse.up();
      if (expectPress && !(scale < 0.995)) fail(where, label + ' shows no pressed state (scale ' + scale + ')');
      if (!expectPress && scale !== 1) fail(where, label + ' presses in although it is disabled (scale ' + scale + ')');
    };
    const tabTo = async (sel, label) => {
      await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        const hit = await page.evaluate(s => document.activeElement?.matches(s), sel);
        if (hit) {
          const ok = await page.evaluate(() => { const el = document.activeElement; const cs = getComputedStyle(el); return el.matches(':focus-visible') && ((cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || cs.boxShadow !== 'none'); });
          if (!ok) fail(where, label + ' has no visible keyboard focus');
          return;
        }
      }
      fail(where, label + ' could not be reached with Tab');
    };
    try {
      // Home: the main Study button presses in and shows keyboard focus.
      await page.goto(origin + '/');
      await page.getByRole('link', { name: /^(Start \d+ min|Open Study)/ }).first().waitFor();
      await settle(page);
      await pressCheck('a.study-start', 'Home Study button');
      await tabTo('a.study-start', 'Home Study button');
      // Study: options and Check answer.
      await page.goto(origin + '/web/medical.html?studyNow=10');
      await page.getByText('Question 1 of 1', { exact: false }).waitFor();
      await settle(page);
      const check = '.study-check-bar button[type="submit"]';
      const idle = await page.evaluate(s => { const b = document.querySelector(s); const cs = getComputedStyle(b); return { disabled: b.disabled, opacity: Number(cs.opacity), cursor: cs.cursor }; }, check);
      if (!idle.disabled || !(idle.opacity < 1) || idle.cursor !== 'not-allowed') fail(where, 'Check answer before a choice does not look disabled (' + JSON.stringify(idle) + ')');
      await pressCheck(check, 'disabled Check answer', false);
      await pressCheck('.study-question label.option', 'answer option');
      await page.locator('input[name="answer"][value="b"]').check();
      await tabTo(check, 'Check answer');
      await pressCheck(check, 'Check answer');
      await page.locator(check).click();
      await page.waitForFunction(s => document.querySelector(s)?.getAttribute('aria-busy') === 'true', check);
      const busy = await page.evaluate(s => { const b = document.querySelector(s); const cs = getComputedStyle(b); return { text: b.textContent.trim(), disabled: b.disabled, opacity: Number(cs.opacity), cursor: cs.cursor, dot: getComputedStyle(b, '::after').animationName }; }, check);
      if (busy.text !== 'Checking…' || !busy.disabled || busy.cursor !== 'progress' || busy.opacity < 0.8 || busy.dot !== 'mlos-busy-pulse') fail(where, 'Check answer busy state is wrong (' + JSON.stringify(busy) + ')');
      const optionsLocked = await page.evaluate(() => [...document.querySelectorAll('input[name="answer"]')].every(i => i.disabled));
      if (!optionsLocked) fail(where, 'answer options stay tappable while the answer is being checked');
      release();
      await page.getByRole('heading', { name: 'Incorrect. Review the reasoning.' }).waitFor();
      const reveal = await page.evaluate(() => { const f = document.querySelector('.answer-feedback'); const cs = getComputedStyle(f); return { reveal: f.classList.contains('reveal'), name: cs.animationName, seconds: parseFloat(cs.animationDuration) }; });
      if (!reveal.reveal || reveal.name !== 'mlos-enter' || reveal.seconds < 0.15 || reveal.seconds > 0.2) fail(where, 'the answer reveal does not ease in over 150–200ms (' + JSON.stringify(reveal) + ')');
      await pressCheck('button[data-action="next"]', 'Next / Finish button');
      // Vault: the selected concept has a solid leading bar, not only a pale fill.
      await page.goto(origin + '/web/vault.html?concept=' + encodeURIComponent(conceptId));
      await page.getByRole('heading', { name: concepts[0].label, exact: true }).waitFor();
      const selected = await page.evaluate(() => { const b = document.querySelector('.vault-concept-button.selected'); return b ? getComputedStyle(b).boxShadow : null; });
      if (!selected || !/inset/.test(selected)) fail(where, 'the selected Vault concept has no clear selected bar (' + selected + ')');
      report.push({ page: 'interaction-states', size: 'phone', idle, busy, reveal, selected });
    } catch (error) {
      fail(where, 'did not finish: ' + error.message.split('\n')[0]);
    }
    await context.close();
  }

  // ADR-237: the Admin console shell (side menu and page header) at phone, tablet and desktop, in sage
  // and in lavender with glass, light and dark. The learner checks above (internal terms, line length)
  // do not apply to Admin; this block checks the shell: no sideways scroll, no blocked inline style, and
  // the side menu as a column (≥1280px), a rail (900–1279px) or off with the Tools sheet (<900px).
  {
    const adminUser = { id: '22222222-2222-4222-8222-222222222222', email: 'fixture@example.invalid', user_metadata: {} };
    const adminRoutes = page => page.route(/^https:\/\/(iyapppmeieqhflnzslao\.supabase\.co|api\.medretica\.com)\//, route => {
      const path = new URL(route.request().url()).pathname;
      const fulfill = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path.endsWith('/auth/v1/user')) return fulfill(adminUser);
      if (path.includes('/auth/v1/')) return fulfill({});
      if (path.endsWith('/review-api/me')) return fulfill({ isAdmin: true, reviewKinds: ['medical', 'references', 'rights'] });
      if (path.endsWith('/owner-api/dashboard')) return fulfill({
        contractId: 'owner-admin-dashboard-v1', owner: { singleton: true, email: adminUser.email },
        generatedAt: '2026-12-14T00:00:00Z', users: { total: 0, recent: [] }, learning: {},
        content: { catalogVersion: 407, questions: 0, sources: 0, concepts: 0, openLearnerReports: 2, closedLearnerReports: 5, unresolvedRights: 1, pendingReview: { medical: 1 } },
        learnerAdministration: { auditEvents: 0 }, reviewAuthority: { temporary: true, grants: [] },
        ai: { telemetryAvailable: false }, infrastructure: { database: 'healthy', publicTableCount: 0 }
      });
      if (path.endsWith('/owner-api/infrastructure-alerts')) return fulfill({ alerts: [] });
      if (path.endsWith('/owner-api/feature-flags')) return fulfill({ flags: [] });
      // ADR-238: synthetic pipeline sources (no real data).
      if (path.endsWith('/owner-api/nmc-preview/staged-batches')) return fulfill({ contractId: 'nmc-concept-staged-batches-v1', batches: [{ batchId: 'fixture-a', stagedAt: '2026-12-13T00:00:00Z', acceptedAt: null, items: 3 }, { batchId: 'fixture-b', stagedAt: '2026-12-12T00:00:00Z', acceptedAt: '2026-12-12T06:00:00Z', items: 4 }] });
      if (path.endsWith('/owner-api/nmc-preview/recalled-questions/release-queue')) return fulfill({ contractId: 'recalled-release-queue-v1', releasedTotal: 12, ready: [{ id: 'fixture-r1' }, { id: 'fixture-r2' }], notChecked: [{ id: 'fixture-n1' }, { id: 'fixture-n2' }, { id: 'fixture-n3' }], imageNeedsReplacing: [{ id: 'fixture-i1' }], undoable: [] });
      if (path.endsWith('/owner-api/nmc-preview/recalled-questions')) return fulfill({ contractId: 'recalled-question-drafts-v1', subjects: [{ subject: 'Fixture subject', total: 18, eligible: 16 }] });
      // ADR-239: synthetic learner evidence (3 made-up learners, no real data).
      if (path.endsWith('/owner-api/learner-calibration')) return fulfill({"contractId":"learner-calibration-pooled-v1","learners":3,"minLearners":3,"enoughLearners":true,"learnersStillBuilding":0,"answers":180,"largestLearnerShare":33,"minAnswersPerLearner":50,"minPerLevel":10,"levels":[{"confidence":"guess","label":"Guess","answers":45,"correct":18,"percent":40,"likelyLow":27,"likelyHigh":55,"shown":true},{"confidence":"unsure","label":"Unsure","answers":45,"correct":27,"percent":60,"likelyLow":45,"likelyHigh":73,"shown":true},{"confidence":"fairly_sure","label":"Fairly sure","answers":45,"correct":33,"percent":73,"likelyLow":59,"likelyHigh":84,"shown":true},{"confidence":"certain","label":"Certain","answers":45,"correct":42,"percent":93,"likelyLow":82,"likelyHigh":98,"shown":true}],"firstAttemptsOnly":true,"confirmedKeyLevels":["reviewed","verified"],"perLearnerRows":false,"scoringAuthority":false,"schedulingAuthority":false,"recommendationAuthority":false});
      if (path.endsWith('/owner-api/learner-funnel')) return fulfill({ contractId: 'owner-learner-funnel-v1', generatedAt: '2026-12-14T06:00:00Z', accounts: 48, emailConfirmed: 41, signups7d: 3, signups30d: 14, studiedOnce: 36, studiedOnTwoOrMoreDays: 22, studiedAgain7DaysAfterFirst: 9, eligibleFor7DayReturn: 30, activeLearners7d: 12, activeLearners30d: 27, twoFactorEnabled: 4, weeklySignups: [{ weekStart: '2026-10-26', signups: 2 }, { weekStart: '2026-11-09', signups: 5 }, { weekStart: '2026-11-16', signups: 4 }, { weekStart: '2026-11-30', signups: 6 }, { weekStart: '2026-12-07', signups: 5 }, { weekStart: '2026-12-14', signups: 1 }] });
      if (path.includes('/owner-api/')) return fulfill({});
      if (path.endsWith('/review-api/transfer-pairs')) return fulfill({ pairs: [] });
      if (path.includes('/review-api/')) return fulfill({ items: [], questions: [], notes: [], queue: [], sources: [], reviews: [], pending: [], reviewKinds: ['medical', 'references', 'rights'] });
      return fulfill({ error: 'not_found' }, 404);
    });
    const adminFieldCounts = [];
    const adminSizes = [[390, 844, 'off'], [820, 1180, 'off'], [1024, 768, 'rail'], [1440, 900, 'column']];
    const tiles = [];
    for (const [palette, surfaceStyle] of [['sage_precision', 'standard'], ['lavender_precision', 'glass']]) for (const theme of ['light', 'dark']) for (const [width, height, menu] of adminSizes) {
      const name = palette.split('_')[0] + '-' + surfaceStyle + '-' + theme + '-' + width + 'x' + height;
      const where = 'admin ' + name;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, colorScheme: theme });
      await context.addInitScript(([user, t, p, s]) => {
        localStorage.setItem('mlos-supabase-auth-v1', JSON.stringify({ accessToken: 'fixture', refreshToken: 'fixture', expiresAt: 2100000000, user }));
        localStorage.setItem('mlos-navigation-v1', JSON.stringify({ version: 1, theme: t, palette: p, surfaceStyle: s }));
      }, [adminUser, theme, palette, surfaceStyle]);
      const page = await context.newPage();
      const cspBlocked = [];
      page.on('console', m => { if (/Refused to apply inline style|style-src/.test(m.text())) cspBlocked.push(m.text().slice(0, 160)); });
      await adminRoutes(page);
      try {
        await page.goto(origin + '/web/admin.html');
        await page.waitForFunction(() => document.getElementById('admin-app')?.dataset.adminModules === 'ready', null, { timeout: 15000 });
        await page.locator('#admin-view-purpose').waitFor();
        const shape = await page.evaluate(() => {
          const nav = document.querySelector('#admin-side-menu');
          const navBox = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect() : null;
          return {
            menu: document.body.dataset.adminMenu || '',
            navWidth: navBox ? Math.round(navBox.width) : 0,
            sideways: document.documentElement.scrollWidth - innerWidth,
            appearance: document.documentElement.dataset.appearance,
            palette: document.documentElement.dataset.palette,
            surface: document.documentElement.dataset.surfaceStyle,
            h1: document.querySelectorAll('h1').length
          };
        });
        if (shape.menu !== menu) fail(where, 'side menu is "' + shape.menu + '", expected "' + menu + '"');
        if (menu === 'column' && shape.navWidth !== 248) fail(where, 'side menu column is ' + shape.navWidth + 'px wide, expected 248');
        if (menu === 'rail' && shape.navWidth !== 56) fail(where, 'side menu rail is ' + shape.navWidth + 'px wide, expected 56');
        if (menu === 'off' && shape.navWidth) fail(where, 'side menu shows below 900px');
        if (shape.sideways > 1) fail(where, 'page scrolls sideways by ' + shape.sideways + 'px');
        if (shape.appearance !== theme || shape.palette !== palette || shape.surface !== surfaceStyle) fail(where, 'page shows ' + shape.palette + ' ' + shape.surface + ' ' + shape.appearance);
        if (shape.h1 !== 1) fail(where, 'page has ' + shape.h1 + ' h1 headings');
        if (cspBlocked.length) fail(where, 'CSP blocked an inline style: ' + cspBlocked[0]);
        const file = join(outDir, 'admin-' + name + '.png');
        await page.screenshot({ path: file, animations: 'disabled' });
        tiles.push({ file, name });
        report.push({ page: 'admin-overview', size: width + 'x' + height, palette, surfaceStyle, theme, ...shape });
        // ADR-238: the Content pipeline board fits every size with its three streams and the bottleneck marked.
        await page.evaluate(() => { location.hash = '#admin-content-pipeline'; });
        await page.locator('#admin-content-pipeline-board .admin-pipeline-stream').nth(2).waitFor({ timeout: 10000 });
        const board = await page.evaluate(() => ({
          streams: document.querySelectorAll('#admin-content-pipeline-board .admin-pipeline-stream').length,
          bottlenecks: document.querySelectorAll('#admin-content-pipeline-board [data-bottleneck]').length,
          dashes: /—/.test(document.querySelector('#admin-content-pipeline-board').textContent),
          sideways: document.documentElement.scrollWidth - innerWidth
        }));
        if (board.streams !== 3) fail(where + ' pipeline', 'shows ' + board.streams + ' streams, expected 3');
        if (board.bottlenecks < 1) fail(where + ' pipeline', 'marks no stage as the bottleneck');
        if (board.dashes) fail(where + ' pipeline', 'shows a dash for a number');
        if (board.sideways > 1) fail(where + ' pipeline', 'page scrolls sideways by ' + board.sideways + 'px');
        const pipelineFile = join(outDir, 'admin-pipeline-' + name + '.png');
        await page.screenshot({ path: pipelineFile, animations: 'disabled' });
        tiles.push({ file: pipelineFile, name: 'pipeline ' + name });
        // ADR-239: Observed learning draws the pooled calibration, journey and sign-up charts and names
        // the three outcomes not measured yet; System health shows the sections that are not connected.
        await page.evaluate(() => { location.hash = '#owner-learning'; });
        await page.locator('#owner-learning figure.chart[data-chart="weekly-signups"]').waitFor({ timeout: 10000 });
        const evidence = await page.evaluate(() => {
          const root = document.querySelector('#owner-learning');
          return {
            charts: [...root.querySelectorAll('figure.chart')].map(f => f.dataset.chart),
            notMeasured: root.querySelectorAll('[data-not-measured]').length,
            forbidden: /mastery|readiness|percentile|streak/i.test(root.textContent),
            sideways: document.documentElement.scrollWidth - innerWidth
          };
        });
        for (const id of ['pooled-calibration', 'learner-journey', 'weekly-signups']) if (!evidence.charts.includes(id)) fail(where + ' observed learning', 'has no ' + id + ' chart');
        if (evidence.notMeasured !== 3) fail(where + ' observed learning', 'names ' + evidence.notMeasured + ' outcomes as not measured, expected 3');
        if (evidence.forbidden) fail(where + ' observed learning', 'uses a forbidden measure word');
        if (evidence.sideways > 1) fail(where + ' observed learning', 'page scrolls sideways by ' + evidence.sideways + 'px');
        if (width === 390 || width === 1440) {
          const learningFile = join(outDir, 'admin-learning-' + name + '.png');
          await page.screenshot({ path: learningFile, animations: 'disabled', fullPage: true });
          tiles.push({ file: learningFile, name: 'observed learning ' + name });
        }
        await page.evaluate(() => { location.hash = '#owner-infrastructure'; });
        await page.locator('#owner-health-more [data-health-section="deploys"]').waitFor({ state: 'visible', timeout: 10000 });
        const health = await page.evaluate(() => ({
          sections: [...document.querySelectorAll('#owner-health-more [data-health-section]')].map(s => s.dataset.healthSection),
          notConnected: (document.querySelector('#owner-health-more').textContent.match(/Not connected/g) || []).length,
          order: [...document.querySelectorAll('[data-admin-panel]')].filter(p => !p.hidden).map(p => p.dataset.adminPanel),
          sideways: document.documentElement.scrollWidth - innerWidth
        }));
        if (health.sections.join() !== 'backups,usage,deploys') fail(where + ' system health', 'sections are ' + health.sections.join());
        if (health.notConnected !== 3) fail(where + ' system health', health.notConnected + ' sections say Not connected, expected 3');
        if (health.order.join() !== 'health,alerts,health-more') fail(where + ' system health', 'panel order is ' + health.order.join());
        if (health.sideways > 1) fail(where + ' system health', 'page scrolls sideways by ' + health.sideways + 'px');
        if (width === 390 || width === 1440) {
          const healthFile = join(outDir, 'admin-health-' + name + '.png');
          await page.screenshot({ path: healthFile, animations: 'disabled', fullPage: true });
          tiles.push({ file: healthFile, name: 'system health ' + name });
        }
        report.push({ page: 'admin-evidence', size: width + 'x' + height, palette, surfaceStyle, theme, evidence, health });
        // ADR-238: the field audit covers Admin (Learner accounts has the learner search field).
        await page.evaluate(() => { location.hash = '#owner-users'; });
        await page.locator('#owner-learner-query').waitFor({ timeout: 10000 });
        await page.waitForFunction(() => document.getElementById('admin-app')?.dataset.adminModules === 'ready', null, { timeout: 15000 });
        const fields = await page.evaluate(auditFields);
        if (fields.bad.length) fail(where + ' learner accounts', 'form field style (ADR-234): ' + fields.bad.slice(0, 4).join('; '));
        adminFieldCounts.push(fields.count);
      } catch (error) {
        fail(where, 'did not finish: ' + error.message.split('\n')[0]);
      }
      await context.close();
    }
    if (!adminFieldCounts.length || Math.max(...adminFieldCounts) === 0) fail('ADR-238 Admin field audit', 'saw no Admin form fields');
    else console.log('ADR-238 Admin field audit: ' + adminFieldCounts.length + ' page loads, up to ' + Math.max(...adminFieldCounts) + ' fields');
    if (tiles.length) {
      const sheet = await browser.newPage({ viewport: { width: 1800, height: 600 } });
      const figures = await Promise.all(tiles.map(async t => '<figure><img src="data:image/png;base64,' + (await readFile(t.file)).toString('base64') + '"><figcaption>' + t.name + '</figcaption></figure>'));
      await sheet.setContent('<!doctype html><style>body{margin:0;padding:12px;font:14px system-ui;background:#e9ece8}h1{font-size:16px;margin:0 0 8px}main{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}figure{margin:0;background:#fff;padding:6px;border-radius:6px}img{display:block;height:380px;width:auto;border:1px solid #ccc}figcaption{margin-top:4px}</style><h1>Admin console: Today, Content pipeline, Observed learning and System health (ADR-237, ADR-238, ADR-239)</h1><main>' + figures.join('') + '</main>');
      await sheet.screenshot({ path: join(outDir, 'sheet-admin.png'), fullPage: true });
      await sheet.close();
    }
  }

  // "Reduce motion": transitions and animations are off.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await context.addInitScript(signedIn);
  const page = await context.newPage();
  await routeApi(page, { answered: false });
  await page.goto(origin + '/');
  await page.locator('main').first().waitFor();
  const motion = await page.evaluate(() => [...document.querySelectorAll('button, a, .skeleton-line')].slice(0, 40).map(el => {
    const cs = getComputedStyle(el);
    const longest = v => Math.max(0, ...v.split(',').map(t => parseFloat(t) * (t.trim().endsWith('ms') ? 0.001 : 1)));
    return Math.max(longest(cs.transitionDuration), longest(cs.animationDuration));
  }));
  if (motion.some(seconds => seconds > 0.001)) fail('reduce motion', 'a transition or animation still runs (' + Math.max(...motion) + 's)');
  // ADR-228: with "Reduce motion" the busy dot does not pulse and the answer reveal does not ease in.
  {
    let release;
    const held = { answered: false, hold: new Promise(r => { release = r; }) };
    const study = await context.newPage();
    await routeApi(study, held);
    await study.goto(origin + '/web/medical.html?studyNow=10');
    await study.getByText('Question 1 of 1', { exact: false }).waitFor();
    await study.locator('input[name="answer"][value="b"]').check();
    await study.getByRole('button', { name: 'Check answer' }).click();
    await study.waitForFunction(() => document.querySelector('.study-check-bar button')?.getAttribute('aria-busy') === 'true');
    const dot = await study.evaluate(() => { const cs = getComputedStyle(document.querySelector('.study-check-bar button'), '::after'); return cs.animationName === 'none' ? 0 : parseFloat(cs.animationDuration) * (cs.animationDuration.endsWith('ms') ? 0.001 : 1); });
    if (dot > 0.001) fail('reduce motion', 'the busy dot still pulses');
    release();
    await study.getByRole('heading', { name: 'Incorrect. Review the reasoning.' }).waitFor();
    const reveal = await study.evaluate(() => { const cs = getComputedStyle(document.querySelector('.answer-feedback')); return cs.animationName === 'none' ? 0 : parseFloat(cs.animationDuration) * (cs.animationDuration.endsWith('ms') ? 0.001 : 1); });
    if (reveal > 0.001) fail('reduce motion', 'the answer reveal still animates');
    const press = await study.evaluate(() => [...document.querySelectorAll('button, label.option')].map(el => parseFloat(getComputedStyle(el).transitionDuration) || 0));
    if (press.some(seconds => seconds > 0.001)) fail('reduce motion', 'a pressed-state transition still runs');
  }
  await context.close();
} finally {
  await browser.close();
}

await writeFile(join(outDir, 'layout-report.json'), JSON.stringify({ sizes: SIZES, zoom: ZOOM_SIZES, rows: report, failures }, null, 2));
if (failures.length) {
  console.error('Layout check failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Layout check passed: ' + PAGES.length + ' pages × ' + SIZES.length + ' sizes, 200% zoom, focus, reading measure, CSP, reduce motion, short-height type caps, Study (2 options) and Exam (3 options) above the fold at 844×390, formatted explanations with a sideways-scrolling table and an Other options list (ADR-227), pressed/focus/disabled/busy states, answer reveal and Vault selected bar (ADR-228), text contrast in sage and lavender, light and dark, with theme-color following the header (ADR-229), one h1 and ordered headings, page-header-only small capitals, fixed-width changing numbers and the learner page header (ADR-230), icons at 16/20/24px with names on icon-only controls (ADR-231), shared empty states, the Library start state and the first run on Home (ADR-232), manifest shortcuts, install screenshots and the iOS status bar tag (ADR-233), one form field style with error text under the field (ADR-234), Study columns ≥480px and stem/label/progress row (ADR-225), plain digits everywhere (ADR-222, ADR-225), Home snapshot strip, confidence calibration on Home and Account (ADR-223) with its chart at every size, both palettes, light and dark (ADR-235), exam by section, reviews coming up on Study and Home and the Home strip without saved attempts (ADR-236), sticky Check answer, option height, image viewer, Home/NMC card columns, Vault and Library list + detail, sticky offsets, Account section menu, Exam timer and navigator in view and navigation shape per size, and the Admin console shell (side menu column, rail or off; page header) in sage and lavender with glass, light and dark (ADR-237). Screenshots in ' + outDir);
