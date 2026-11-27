// ADR-178: API calls go to apiUrl (defaults to projectUrl); sign-in stays on the Supabase project.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudStudy } from '../src/adapters/cloud-study.js';
import { createCloudReview } from '../src/adapters/cloud-review.js';
import { createCloudOwner } from '../src/adapters/cloud-owner.js';
import { createCloudRetentionProbe } from '../src/adapters/cloud-retention-probe.js';
import { cloudConfig } from '../web/cloud-config.js';

const auth = { getSession: async () => ({ accessToken: 't' }) };
const base = { projectUrl: 'https://abc.supabase.co', publishableKey: 'sb_publishable_x', auth };
for (const [name, make, call] of [['study', createCloudStudy, (c) => c.features?.() ?? c.questions?.()], ['review', createCloudReview, (c) => c.me?.() ?? c.pipelineStatus?.()],
  ['owner', createCloudOwner, (c) => c.dashboard()], ['retention probe', createCloudRetentionProbe, (c) => c.inbox?.()]]) {
  test(`${name}: requests use apiUrl, default projectUrl`, async () => {
    for (const [extra, origin] of [[{}, 'https://abc.supabase.co'], [{ apiUrl: 'https://api.medretica.com/' }, 'https://api.medretica.com']]) {
      const urls = [];
      const fetchFn = async (url) => { urls.push(url); return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }); };
      const client = make({ ...base, ...extra, fetchFn });
      try { await call(client); } catch { /* shape errors are irrelevant here */ }
      assert.ok(urls.length > 0 && urls.every((u) => u.startsWith(`${origin}/functions/v1/`)), `${name}: ${urls.join(', ')}`);
    }
    assert.throws(() => make({ ...base, apiUrl: 'http://insecure.example' }), /invalid_api_url/);
  });
}
test('web config: API calls go to the content Worker after cutover (ADR-180); sign-in stays on Supabase', () => { assert.equal(cloudConfig.apiUrl, 'https://api.medretica.com'); assert.match(cloudConfig.projectUrl, /supabase\.co$/); });
