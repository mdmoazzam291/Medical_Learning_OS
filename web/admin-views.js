// ADR-237: Admin view modules load with import() when a view that needs them opens.
// Each module mounts itself into #admin-app (MutationObserver), so loading it is all
// a view has to do. Modules are loaded once per page and kept.
export const ADMIN_VIEW_MODULES = Object.freeze({
  // Feature gates and infrastructure alerts; Today also needs the open-alert count.
  operations: () => import('/web/owner-v3-console.js'),
  // Admin audit log, payments, access signals and the learner journey.
  records: () => import('/web/owner-records-console.js'),
  // Pair-validation preflight for the research checks.
  preflight: () => import('/web/admin-pair-preflight.js'),
  // Content editors: questions, NMC foundation, concept drafts, inventory, exam syllabus.
  editors: () => import('/web/content-coverage-boot.js')
});
const loaded = new Map();
export function loadAdminViewModules(keys = [], modules = ADMIN_VIEW_MODULES) {
  return Promise.all(keys.filter(key => typeof modules[key] === 'function').map(key => {
    if (!loaded.has(key)) loaded.set(key, Promise.resolve().then(modules[key]).catch(error => { loaded.delete(key); throw error; }));
    return loaded.get(key);
  }));
}
