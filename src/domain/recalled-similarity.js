// ADR-255: possibly the same recalled question twice (for example recalled from two years, or typed twice).
// Pure: compares question stems within one subject by the words they share (Jaccard similarity of word sets,
// common words left out), and adds the options as a second signal. Only candidates sharing an uncommon word are
// compared, so large subjects stay cheap. It only lists pairs; the owner decides.

const STOP = new Set('the a an of and or in on at to for with by from is are was were be been being which what who whom whose this that these those it its as into than then most least following not no all any each other such following true false regarding about after before during patient year old years presents presented history examination shows showed seen found case following best likely'.split(' '));
const words = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ')
  .filter((w) => w.length >= 3 && !STOP.has(w));
const jaccard = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };

// items: [{ id, subject, stem, options: [text…] }]. Returns pairs, highest similarity first.
export function similarQuestions(items, { threshold = 0.8, maxPairs = 200, rareLimit = 25 } = {}) {
  const bySubject = new Map();
  for (const it of items) {
    if (!bySubject.has(it.subject)) bySubject.set(it.subject, []);
    bySubject.get(it.subject).push({ ...it, stemWords: new Set(words(it.stem)), optionWords: new Set((it.options ?? []).flatMap(words)) });
  }
  const pairs = [];
  for (const list of bySubject.values()) {
    const index = new Map();
    for (let i = 0; i < list.length; i++) for (const w of list[i].stemWords) { if (!index.has(w)) index.set(w, []); index.get(w).push(i); }
    const seen = new Set();
    for (const ids of index.values()) {
      if (ids.length < 2 || ids.length > rareLimit) continue;
      for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
        const key = ids[x] * 100000 + ids[y];
        if (seen.has(key)) continue; seen.add(key);
        const a = list[ids[x]], b = list[ids[y]];
        if (a.stemWords.size < 3 || b.stemWords.size < 3) continue;
        const stem = jaccard(a.stemWords, b.stemWords);
        if (stem < threshold) continue;
        const options = a.optionWords.size && b.optionWords.size ? jaccard(a.optionWords, b.optionWords) : null;
        pairs.push({ a: a.id, b: b.id, subject: a.subject, stemSimilarity: Math.round(stem * 100) / 100, optionSimilarity: options === null ? null : Math.round(options * 100) / 100 });
      }
    }
  }
  return pairs.sort((p, q) => q.stemSimilarity - p.stemSimilarity || (q.optionSimilarity ?? 0) - (p.optionSimilarity ?? 0)).slice(0, maxPairs);
}

// ADR-255: difficulty from learners' first answers to a released question. Shown only with enough learners.
export const DIFFICULTY_MIN_LEARNERS = 20;
export function difficultyBand(right, total) {
  if (!Number.isInteger(total) || total < DIFFICULTY_MIN_LEARNERS) return 'not_enough';
  const p = right / total;
  return p >= 0.75 ? 'easy' : p >= 0.4 ? 'medium' : 'hard';
}
