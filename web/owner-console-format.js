// ADR-242: number, date and status formatting for the owner console (moved from owner-console.js, unchanged).
import { stat, statusToken, providerLevel, providerWord, NOT_AVAILABLE } from './admin-today-view.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function number(value) {
  const n = Number(value);
  return value !== null && value !== undefined && value !== '' && Number.isFinite(n) ? new Intl.NumberFormat().format(n) : NOT_AVAILABLE;
}

export function dateTime(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export function bytes(value) {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n) || n < 0) return NOT_AVAILABLE;
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

// ADR-238: compact stats; a missing value reads "Not available" with the reason.
export function metric(label, value, detail = '') {
  return stat(label, value, detail);
}

export function statusPills(map) {
  const entries = Object.entries(map || {});
  if (!entries.length) return '<span class="badge">No data yet</span>';
  return entries.map(([key, value]) => `<span class="badge">${escape(key.replaceAll('_', ' '))}: ${number(value)}</span>`).join(' ');
}

export function recentUsers(users) {
  if (!Array.isArray(users) || !users.length) return '<p class="muted">No learner identities yet.</p>';
  return `<div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>Learner</th><th>Created</th><th>Last sign-in</th><th>Providers</th></tr></thead><tbody>${users.map(user => `<tr><td><strong>${escape(user.email || 'No email')}</strong><small>${escape(user.id || '')}</small></td><td>${escape(dateTime(user.createdAt))}</td><td>${escape(dateTime(user.lastSignInAt))}</td><td>${escape(Array.isArray(user.providers) ? user.providers.join(', ') : 'Not available')}</td></tr>`).join('')}</tbody></table></div>`;
}

export function reviewGrantRows(reviewAuthority) {
  const grants = Array.isArray(reviewAuthority?.grants) ? reviewAuthority.grants : [];
  if (!grants.length) return '<p class="muted">No human-review grants are currently recorded for the owner account.</p>';
  return `<div class="owner-grants">${grants.map(grant => `<div class="owner-grant"><div><strong>${escape(grant.reviewKind)}</strong><span class="badge">${grant.active === true ? 'Active, temporary' : 'Expired'}</span></div><p>Granted ${escape(dateTime(grant.grantedAt))}<br>Expires ${escape(dateTime(grant.expiresAt))}</p></div>`).join('')}</div>`;
}

// ADR-238: each provider shows a status token (icon and word), not a coloured dot.
export function infraCard(name, provider, detail) {
  const status = provider?.status || null;
  return `<article><div><strong>${escape(name)}</strong>${statusToken(providerLevel(status), providerWord(status))}${detail ? `<small>${escape(detail)}</small>` : ''}</div></article>`;
}

export function infrastructureRows(infra) {
  const storage = infra?.supabaseStorage || {};
  const edge = infra?.cloudflare || {};
  const r2 = infra?.r2 || {};
  const resend = infra?.resend || {};
  const sentry = infra?.sentry || {};
  const resendMetrics = resend.metrics || {};
  const r2Detail = r2.backup?.updatedAt ? `backup ${dateTime(r2.backup.updatedAt)}` : 'backup workflow unavailable';
  const resendDetail = resend.observedAt ? `${number(resendMetrics.monthlyUsed)} / ${number(resendMetrics.monthlyLimit)} monthly · observed ${dateTime(resend.observedAt)}` : 'no recent connector snapshot';
  const sentryDetail = sentry.metrics?.readTelemetryConnected === true ? 'read telemetry connected' : sentry.metrics?.clientSdkConfigured === true ? 'SDK configured · read token not connected' : 'not connected';
  return `<div class="owner-health-grid">
    ${infraCard('Database', { status: infra?.database === 'healthy' ? 'healthy' : infra?.database ? 'degraded' : null }, `${bytes(infra?.databaseBytes)} stored`)}
    ${infraCard('Admin API', infra?.ownerApi || {}, infra?.ownerApi?.version ? `Version ${infra.ownerApi.version}` : '')}
    ${infraCard('Supabase Storage', storage, `${number(storage.bucketCount)} buckets`)}
    ${infraCard('Cloudflare edge', edge, edge.latencyMs != null ? `${number(edge.latencyMs)} ms probe` : 'live health probe')}
    ${infraCard('R2 backup system', r2, r2Detail)}
    ${infraCard('Resend', resend, resendDetail)}
    ${infraCard('Sentry', sentry, sentryDetail)}
  </div>`;
}
