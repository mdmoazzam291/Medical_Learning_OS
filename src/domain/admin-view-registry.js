// ADR-237: one registry for every Admin view. The side menu, the page header,
// the Tools sheet (SECTIONS.admin), routeIdentity() and the navigation browser
// check all read it, so the three lists that used to disagree cannot drift apart.
// Area ids keep the old group ids (overview, content, learners, research,
// operations) so saved menu pins and groups keep working; only the labels change.
export const ADMIN_PAGE = '/web/admin.html';
export const ADMIN_AREAS = Object.freeze([
  ['overview', 'Today', 'home'],
  ['content', 'Content', 'book'],
  ['learners', 'Learners', 'user'],
  ['research', 'Learning evidence', 'graph'],
  ['operations', 'System', 'settings']
].map(([id, label, icon]) => Object.freeze({ id, label, icon })));

function view(id, area, title, purpose, options = {}) {
  const { page = ADMIN_PAGE, hash = '', oldHashes = [], oldPattern = null, panels = [], modules = [], listed = true, menuAs = null, hiddenUnless = null, icon = 'book' } = options;
  return Object.freeze({ id, area, title, purpose, page, hash, oldHashes: Object.freeze(oldHashes), oldPattern, panels: Object.freeze(panels), modules: Object.freeze(modules), listed, menuAs, hiddenUnless, icon });
}

// panels: the data-admin-panel values the view shows, in page order.
// modules: the Admin scripts the view needs, loaded with import() when it opens
// (keys of ADMIN_VIEW_MODULES in web/admin-views.js).
// hiddenUnless: the signal that must be true before the view is listed in the
// menu (D9). An old link still opens a hidden view.
export const ADMIN_VIEW_REGISTRY = Object.freeze([
  view('overview', 'overview', 'Overview', 'What needs you now, and the platform at a glance.', { oldHashes: ['#owner-home', '#admin-actions', '#owner-overview'], panels: ['overview'], modules: ['operations'], icon: 'home' }),
  view('questions', 'content', 'Question Bank', 'Browse questions, manage reviewer assignments and imports, inspect release readiness.', { hash: '#admin-questions', oldHashes: ['#admin-question-imports', '#admin-question-release'], panels: ['questions'], modules: ['editors'], icon: 'questions' }),
  view('reviewers', 'content', 'Question Bank · Review', 'Assign exact private drafts, manage the reviewer team and track review progress.', { hash: '#admin-reviewers', panels: ['reviewers'], modules: ['editors'], listed: false, menuAs: 'questions', icon: 'user' }),
  view('import', 'content', 'Other content imports', 'Stage notes, NMC and other content for review using the established intake tools.', { page: '/web/content-import.html', listed: false, menuAs: 'questions', icon: 'book' }),
  view('pipeline', 'content', 'Content pipeline', 'Where content is waiting, stream by stream.', { hash: '#admin-content-pipeline', panels: ['pipeline'], icon: 'graph' }),
  view('foundation', 'content', 'Concept foundation', 'NMC objectives, concept batches, prerequisite drafts and the learner preview.', { hash: '#owner-foundation', panels: ['foundation'], modules: ['editors'], icon: 'path' }),
  view('concept-drafts', 'content', 'Concept drafts', 'Draft concepts to edit and accept.', { hash: '#owner-concept-drafts', panels: ['concept-drafts'], modules: ['editors'], icon: 'edit' }),
  view('inventory', 'content', 'Content inventory', 'What content exists, by subject, and the catalogue checks.', { hash: '#owner-coverage', oldHashes: ['#owner-content', '#owner-integrity'], panels: ['content', 'coverage', 'integrity'], modules: ['editors'], icon: 'reference' }),
  view('reviews', 'content', 'Reviews and reports', 'Medical, reference and rights reviews, learner reports and source changes.', { page: '/web/review.html', icon: 'repair' }),
  view('source-watch', 'content', 'Source watch', 'Changes in medical sources, linked to the questions and notes they affect.', { hash: '#owner-source-watch', panels: ['source-watch'], listed: false, menuAs: 'reviews', icon: 'reference' }),
  view('learners', 'learners', 'Learner accounts', 'Find a learner, change their access, and see access signals.', { hash: '#owner-users', oldHashes: ['#owner-access-signals'], panels: ['users', 'signals'], modules: ['records'], icon: 'user' }),
  view('audit', 'learners', 'Admin audit log', 'Who changed learner access or feature gates, when, and why.', { hash: '#owner-audit', panels: ['audit'], modules: ['records'], icon: 'cases' }),
  view('learning', 'research', 'Observed learning', 'What learners did, and whether the research checks are ready.', { hash: '#owner-learning', oldHashes: ['#research-gate'], oldPattern: /^#m11c-pair-[1-9]\d*$/, panels: ['learning', 'research'], modules: ['records', 'preflight'], icon: 'graph' }),
  view('health', 'operations', 'System health', 'Providers, open alerts, backups, free-tier use and deploys.', { hash: '#owner-infrastructure', oldHashes: ['#owner-infrastructure-alerts'], panels: ['health', 'alerts', 'health-more'], modules: ['operations'], icon: 'repair' }),
  view('features', 'operations', 'Feature gates', 'Turn learner features on or off.', { hash: '#owner-features', panels: ['features'], modules: ['operations'], icon: 'settings' }),
  view('security', 'operations', 'Admin security', 'Two-factor sign-in and who can review content.', { hash: '#admin-security', oldHashes: ['#owner-review-authority'], panels: ['security', 'authority'], icon: 'shield' }),
  view('payments', 'operations', 'Payments', 'Subscriptions, payments, refunds and price offers.', { hash: '#owner-payments', panels: ['payments'], modules: ['records'], hiddenUnless: 'payments', icon: 'card' }),
  view('exam-syllabus', 'content', 'Exam syllabus', 'Draft syllabus baselines for each exam.', { hash: '#owner-exam-syllabus', panels: ['exam-syllabus'], modules: ['editors'], hiddenUnless: 'syllabusDrafts', icon: 'exam' }),
  view('relationships', 'content', 'Medical relationships', 'Links between concepts, drugs and findings.', { page: '/web/content-import.html', hash: '#medical-relationships', hiddenUnless: 'relationshipsCreatable', icon: 'graph' }),
  view('ai', 'operations', 'AI usage', 'Runs and cost of AI features.', { hash: '#owner-ai', panels: ['ai'], hiddenUnless: 'aiLedgers', icon: 'graph' })
]);

const byId = new Map(ADMIN_VIEW_REGISTRY.map(entry => [entry.id, entry]));
export const adminView = id => byId.get(id) || null;
export const adminArea = id => ADMIN_AREAS.find(area => area.id === id) || null;
export function adminViewHref(entry) { return entry.page + (entry.page === ADMIN_PAGE && entry.id === 'overview' ? '' : entry.hash); }

// The view a page address opens. Unknown hashes on admin.html open Overview, as before.
export function adminViewFor(pathname = ADMIN_PAGE, hash = '') {
  const page = String(pathname).replace(/\/$/, '').replace(/^(\/web\/[a-z-]+)$/, '$1.html');
  if (page.endsWith('/review.html')) return byId.get('reviews');
  if (page.endsWith('/content-import.html')) return hash === '#medical-relationships' ? byId.get('relationships') : byId.get('import');
  if (!hash || hash === '#') return byId.get('overview');
  return ADMIN_VIEW_REGISTRY.find(entry => entry.page === ADMIN_PAGE && (entry.hash === hash || entry.oldHashes.includes(hash) || entry.oldPattern?.test(hash))) || byId.get('overview');
}
// True when an Admin address is one the registry knows (its own or an old link).
export function isAdminRouteHref(href) {
  const [path, hash = ''] = String(href).split('#');
  const tag = hash ? '#' + hash : '';
  if (path === ADMIN_PAGE) return !tag || ADMIN_VIEW_REGISTRY.some(entry => entry.page === ADMIN_PAGE && (entry.hash === tag || entry.oldHashes.includes(tag) || entry.oldPattern?.test(tag)));
  return ADMIN_VIEW_REGISTRY.some(entry => entry.page === path && entry.hash === tag);
}
// The menu address that stands for any Admin address: an old link marks its view's item,
// and a view kept off the menu marks the item it lives under (menuAs).
export function adminMenuHref(href) {
  if (!href) return href;
  const url = new URL(href, 'https://navigation.invalid');
  const path = url.pathname.replace(/\/(admin|content-import|review)$/, '/$1.html');
  if (![ADMIN_PAGE, '/web/content-import.html', '/web/review.html'].includes(path)) return href;
  const entry = adminViewFor(path, url.hash);
  return adminViewHref(byId.get(entry.menuAs) || entry);
}
export function isAdminViewVisible(entry, signals = {}, showHidden = false) {
  if (!entry || entry.listed === false) return false;
  return !entry.hiddenUnless || showHidden === true || signals?.[entry.hiddenUnless] === true;
}
// The menu: five areas, each with its visible views, the current one marked.
// ADR-240: counts holds open items per view id (Overview: what needs you now; System health: open
// alerts). A count shows only when it is a whole number above zero.
const openCount = value => (Number.isSafeInteger(value) && value > 0 ? value : null);
export function adminMenuModel({ current = 'overview', signals = {}, showHidden = false, counts = {} } = {}) {
  const active = byId.get(current) || byId.get('overview');
  const marked = active.menuAs || active.id;
  return ADMIN_AREAS.map(area => ({
    ...area,
    current: area.id === active.area,
    views: ADMIN_VIEW_REGISTRY.filter(entry => entry.area === area.id && isAdminViewVisible(entry, signals, showHidden))
      .map(entry => ({ id: entry.id, title: entry.title, href: adminViewHref(entry), icon: entry.icon, hidden: Boolean(entry.hiddenUnless) && signals?.[entry.hiddenUnless] !== true, current: entry.id === marked, count: openCount(counts?.[entry.id]) }))
  }));
}
export const listedAdminViews = () => ADMIN_VIEW_REGISTRY.filter(entry => entry.listed !== false && !entry.hiddenUnless);
// D9: Payments shows once any payment, subscription or price offer exists.
export function billingHasRecords(payload) {
  if (!payload || payload.contractId !== 'owner-billing-summary-v1') return false;
  const positive = value => typeof value === 'number' && value > 0;
  const envHas = env => Boolean(env) && Object.values(env).some(value => positive(value) || (value && typeof value === 'object' && Object.values(value).some(positive)));
  return positive(payload.offers?.total) || (Array.isArray(payload.recentPayments) && payload.recentPayments.length > 0) || envHas(payload.production) || envHas(payload.sandbox);
}
