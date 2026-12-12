import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBasicEntities } from '../src/domain/html-entities.js';
import { decodeRecalledText } from '../src/domain/recalled-question.js';

test('decodeBasicEntities decodes named and numeric entities once', () => {
  assert.equal(decodeBasicEntities('(&gt;200 ng/mL) &amp; &lt;10 &quot;x&quot; &#39;y&#39; 11&#946; &#x3b2;'), '(>200 ng/mL) & <10 "x" \'y\' 11β β');
  assert.equal(decodeBasicEntities('&amp;gt;'), '&gt;'); // one level only
  assert.equal(decodeBasicEntities('no entities'), 'no entities');
  assert.equal(decodeBasicEntities('&#0; &#xD800; &unknown;'), '&#0; &#xD800; &unknown;');
  assert.equal(decodeBasicEntities(null), null);
});

test('decodeRecalledText decodes learner-visible text and leaves ids alone', () => {
  const doc = decodeRecalledText({ id: 'UPYQ-abcdef', stem: 'SpO2 &lt; 90%', options: [{ id: 'A', text: 'A &amp; B' }], explanation: '&gt;200', enrichment: { keyPoint: 'k &gt; 1', whyCorrect: null, distractors: [{ option: 'A', whyWrong: '&quot;no&quot;' }] } });
  assert.equal(doc.stem, 'SpO2 < 90%');
  assert.equal(doc.options[0].text, 'A & B');
  assert.equal(doc.explanation, '>200');
  assert.equal(doc.enrichment.keyPoint, 'k > 1');
  assert.equal(doc.enrichment.distractors[0].whyWrong, '"no"');
  assert.equal(doc.id, 'UPYQ-abcdef');
});
