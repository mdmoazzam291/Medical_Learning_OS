import test from 'node:test';
import assert from 'node:assert/strict';
import { pageMarkup, historyMarkup, mountReviewer } from '../web/reviewer-view.js';

const fictional = { assignmentId: 1, questionVersionId: 'synthetic@1', stage: 'answer', stem: 'Synthetic item', options: [{ optionId: 'a', text: 'Option A' }] };

test('queue and historical excerpt filters label bounded reads', () => {
  const html = pageMarkup({ phase: 'work', tab: 'work', queue: { open: 200, done: 1, items: [fictional] } });
  assert.match(html, /At least 200 open/);
  assert.doesNotMatch(html, /of 201|<progress/);
  const history = historyMarkup({ items: Array(100).fill({ ...fictional, questionVersionId: '<old>' }) });
  assert.match(history, /latest 100 answers only/);
  assert.match(history, /Answered version · &lt;old&gt;/);
  assert.doesNotMatch(history, /<old>/);
});

async function portal(current, cloud) {
  const handlers = {};
  const root = {
    addEventListener(name, fn) { handlers[name] = fn; },
    querySelector() { return null; }, querySelectorAll() { return []; }
  };
  mountReviewer({ root, doc: null, storage: null, getSession: async () => ({ id: 'fictional' }),
    cloud: { reviewerMe: async () => ({ reviewer: true, agreed: true }),
      reviewerQueue: async () => ({ open: 1, done: 0, items: [{ ...current }] }), ...cloud } });
  await new Promise((resolve) => setImmediate(resolve));
  const click = (key) => handlers.click({ target: { closest: (s) => s === '[' + key + ']' ? {} : null } });
  const change = (name, value) => handlers.change({ target: { name, value } });
  return { root, click, change, handlers };
}

test('missing prompt prevents keyboard and button submissions in both stages, leaving reports available', async () => {
  for (const stage of ['answer', 'verdict']) {
    let writes = 0;
    const write = async () => { writes++; };
    const { root, click, change, handlers } = await portal({ ...fictional, stage, images: 1 }, { reviewerAnswer: write, reviewerVerdict: write });
    if (stage === 'answer') { change('rv-option', 'a'); change('rv-sure', '2'); }
    else change('rv-verdict', 'reviewer_wrong');
    await click('data-' + stage);
    await handlers.keydown({ key: 'Enter', target: { closest: () => null }, preventDefault() {} });
    assert.equal(writes, 0);
    assert.match(root.innerHTML, /data-report-send/);
  }
});

test('lost acknowledgment can be reconciled without resending or transferring an answer to a new version', async () => {
  let writes = 0;
  const current = { ...fictional };
  const { root, click, change } = await portal(current, { reviewerAnswer: async () => { writes++; throw new Error('network'); } });
  change('rv-option', 'a'); change('rv-sure', '2');
  await click('data-answer');
  assert.match(root.innerHTML, /Save unconfirmed.*Check saved progress/);
  assert.doesNotMatch(root.innerHTML, /The key says/);
  await click('data-retry');
  assert.match(root.innerHTML, /value="a" checked/);
  await click('data-answer');
  current.questionVersionId = 'synthetic@2';
  await click('data-retry');
  assert.doesNotMatch(root.innerHTML, /value="a" checked/);
  assert.equal(writes, 2);
});

test('assigned work takes priority over empty previews and keeps equal IDs in separate scopes',()=>{
 const row={pending:457,subject:'Medicine',assignmentId:5};
 const view=work=>pageMarkup({phase:'work',tab:'work',queue:{items:[],open:0,done:0,work}});
 const html=view({held:row,original:{...row,pending:1,subject:'<demo>',resume:true}});
 assert.match(html,/Medicine.*457 pending/);
 assert.match(html,/reviewer=1&amp;work=1/);
 assert.match(html,/original=1&amp;work=1/);
 assert.match(html,/&lt;demo&gt;.*Resume/);
 assert.doesNotMatch(html,/No pending previews|All done|assignmentId/);
 assert.match(view({held:null,original:{pending:0}}),/Count unavailable/);
});
