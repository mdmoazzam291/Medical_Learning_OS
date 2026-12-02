import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const uiFoundationCss = readFileSync(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');
const navigationCss = readFileSync(new URL('../web/navigation.css', import.meta.url), 'utf8');
const navigationViewJs = readFileSync(new URL('../web/navigation-view.js', import.meta.url), 'utf8');
const examJs = readFileSync(new URL('../web/exam.js', import.meta.url), 'utf8');

test('#7 hides legacy Exam Mode Medical study back link when global navigation (body.mlos-app) is mounted', () => {
  assert.match(examJs, /<a class="text-button" href="\/web\/medical\.html">← Medical study<\/a>/);
  assert.match(
    uiFoundationCss,
    /body\.mlos-app \.exam-page>a\.text-button\[href="\/web\/medical\.html"\]\{display:none\}/
  );
});

test('#8 turns closed phone area-nav search icon into a tinted Search pill and raises crumb button to 44px', () => {
  assert.match(navigationViewJs, /<button type="submit" aria-label="Search all published content">/);
  assert.match(
    navigationCss,
    /body\[data-phone-area-nav=true\] #mlos-navigation:not\(\.mlos-search-open\) \.mlos-header \.mlos-search\{[^}]*flex:1 1 auto;max-width:210px/
  );
  assert.match(
    navigationCss,
    /body\[data-phone-area-nav=true\] #mlos-navigation:not\(\.mlos-search-open\) \.mlos-header \.mlos-search button\{[^}]*min-height:44px[^}]*border-radius:22px[^}]*background:var\(--bg\)/
  );
  assert.match(
    navigationCss,
    /body\[data-phone-area-nav=true\] #mlos-navigation:not\(\.mlos-search-open\) \.mlos-header \.mlos-search button::after\{content:"Search\\2026"/
  );
  assert.match(
    navigationCss,
    /\.mlos-crumb button\{[^}]*min-height:44px[^}]*border-radius:22px/
  );
});
