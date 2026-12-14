// ADR-237: the one Admin entry script. It routes between views from the registry,
// marks the page header (purpose, Updated, Refresh) and loads each view's modules
// with import() when the view opens. The console scripts themselves (admin.js and
// owner-console.js) load with import() too; splitting them per view is PR 4.
import { applyAdminWorkspace } from '/web/admin-workspace-view.js';
import { loadAdminViewModules } from '/web/admin-views.js';
import '/web/admin-menu.js';

const app = document.querySelector('#admin-app');
let moduleRun = 0;
const updatedText = value => {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? '' : 'Updated ' + time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};
function sync(event) {
  if (!app) return;
  const authorized = globalThis.mlosNavigationAdmin === true;
  const view = applyAdminWorkspace(app, location.hash, authorized, { focus: event?.detail?.explicit === true });
  const updated = app.querySelector('#admin-updated');
  if (updated) {
    const text = app.dataset.ownerState === 'loaded' ? updatedText(app.dataset.ownerGeneratedAt) : '';
    updated.hidden = !text;
    if (updated.textContent !== text) updated.textContent = text;
  }
  if (!authorized) return;
  // Browser checks wait on these two marks; the view shows its own loading or error state.
  const run = ++moduleRun;
  app.dataset.adminViewModules = view.modules.join(' ');
  app.dataset.adminModules = 'loading';
  loadAdminViewModules(view.modules).then(() => 'ready', () => 'failed').then(state => { if (run === moduleRun) app.dataset.adminModules = state; });
}
app?.addEventListener('click', event => {
  if (!event.target.closest('[data-admin-refresh]') || app.dataset.ownerState === 'loading') return;
  // owner-console.js sees its console go and reads the dashboard again; view modules re-mount.
  app.querySelector('#owner-console')?.remove();
});
for (const name of ['mlos:access', 'mlos:admin-ready', 'mlos:route', 'popstate', 'hashchange']) window.addEventListener(name, sync);
sync();
import('/web/admin.js');
import('/web/owner-console.js');
