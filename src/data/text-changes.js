// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What differs between two versions of a text with headings (P-1535): the sections by their headings, the paragraphs of each by the longest
 * common sequence, and in a changed paragraph the words that are others. A paragraph moved within its section is told as taken away and
 * put in. Pure logic: `compare(from, to)` takes sections {title, lines} and gives those that differ, in the later text's order.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/text-changes', [], () => {
    const key = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
    /** A heading as compared: without its number, so that a new chapter does not make every later one another. */
    const titleKey = (s) => key(s).replace(/^\d+(?:\.\d+)*\.?\s+/, '');
    /** Lists longer than this together are told whole, not matched item by item (the table grows with their product). */
    const MOST = 4e6;
    /**
     * Two lists matched by their longest common sequence. @template T @param {T[]} a @param {T[]} b @param {(x: T) => string} [of]
     * @returns {Array<{op: 'same'|'out'|'in', a: number, b: number}>} in order, what is out before what is in at the same place
     */
    function match(a, b, of = String) {
      const x = a.map(of); const y = b.map(of); const out = /** @type {any[]} */ ([]); let s = 0; let e = 0;
      while (s < x.length && s < y.length && x[s] === y[s]) s++;
      while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
      const n = x.length - s - e; const m = y.length - s - e; const w = m + 1; const same = (i, j) => out.push({ op: 'same', a: i, b: j });
      for (let i = 0; i < s; i++) same(i, i);
      if (n * m > MOST) { for (let i = 0; i < n; i++) out.push({ op: 'out', a: s + i, b: -1 }); for (let j = 0; j < m; j++) out.push({ op: 'in', a: -1, b: s + j }); } else {
        const t = new Uint32Array((n + 1) * w);
        for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = x[s + i] === y[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
        let i = 0; let j = 0;
        while (i < n || j < m) {
          if (i < n && j < m && x[s + i] === y[s + j]) same(s + i++, s + j++);
          else if (i < n && (j >= m || t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push({ op: 'out', a: s + i++, b: -1 }); else out.push({ op: 'in', a: -1, b: s + j++ });
        }
      }
      for (let i = 0; i < e; i++) same(x.length - e + i, y.length - e + i);
      return out;
    }
    /** A paragraph's words and signs, each with the space before it: a sign is its own, so that a word before a full stop is the same word. */
    const words = (s) => String(s).replace(/\s+/g, ' ').trim().match(/ ?(?:[\p{L}\p{N}]+(?:[.,:/-][\p{L}\p{N}]+)*|[^\s])/gu) || [];
    /** Two paragraphs word by word: each side as runs {text, other}, whose texts together are the paragraph. @param {string} from @param {string} to */
    function pair(from, to) {
      const a = words(from); const b = words(to); const left = []; const right = []; let same = 0; let kept = 0;
      const put = (list, word, other) => { const last = list[list.length - 1]; if (last && last.other === other) last.text += word; else list.push({ text: word, other }); };
      for (const s of match(a, b, (x) => x.trim())) { if (s.op !== 'in') put(left, a[s.a], s.op === 'out'); if (s.op !== 'out') put(right, b[s.b], s.op === 'in'); if (s.op === 'same') { same += a[s.a].trim().length; } }
      kept = Math.max(a.join('').replace(/ /g, '').length, b.join('').replace(/ /g, '').length); return { from: left, to: right, alike: kept ? same / kept : 1 };
    }
    /** From this share of common letters two paragraphs are one that was changed. */
    const ALIKE = 0.5;
    /** The changes of one section's lines: {op: 'out', text}, {op: 'in', text} or {op: 'changed', from, to} with runs. @param {string[]} from @param {string[]} to */
    function lines(from, to) {
      const out = /** @type {any[]} */ ([]); let gone = []; let come = [];
      const flush = () => {
        // Within a place, each new paragraph is set against the first old one it is like, both in order.
        let next = 0; let wait = []; const say = () => { for (const text of wait) out.push({ op: 'in', text }); wait = []; }; for (const b of come) {
          let hit = -1; let p = null; for (let i = next; i < gone.length; i++) { p = pair(gone[i], b); if (p.alike >= ALIKE) { hit = i; break; } }
          if (hit < 0) { wait.push(b); continue; }
          for (; next < hit; next++) out.push({ op: 'out', text: gone[next] }); next = hit + 1; say(); out.push({ op: 'changed', from: /** @type {any} */ (p).from, to: /** @type {any} */ (p).to });
        }
        for (; next < gone.length; next++) out.push({ op: 'out', text: gone[next] }); say(); gone = []; come = [];
      };
      for (const s of match(from, to, key)) { if (s.op === 'same') flush(); else if (s.op === 'out') gone.push(from[s.a]); else come.push(to[s.b]); }
      flush(); return out;
    }
    /**
     * @typedef {{title: string, lines: string[]}} Section
     * @param {Section[]} from @param {Section[]} to
     * @returns {Array<{op: 'changed'|'added'|'removed', title: string, at: number, changes: any[]}>} `at` the section's place in `to` (-1 for one that is gone)
     */
    function compare(from, to) {
      const out = [];
      for (const s of match(from, to, (x) => titleKey(x.title))) {
        if (s.op === 'same') { const changes = lines(from[s.a].lines, to[s.b].lines); if (changes.length) out.push({ op: /** @type {'changed'} */ ('changed'), title: to[s.b].title, at: s.b, changes }); }
        else if (s.op === 'in') out.push({ op: /** @type {'added'} */ ('added'), title: to[s.b].title, at: s.b, changes: to[s.b].lines.map((text) => ({ op: 'in', text })) });
        else out.push({ op: /** @type {'removed'} */ ('removed'), title: from[s.a].title, at: -1, changes: from[s.a].lines.map((text) => ({ op: 'out', text })) });
      }
      return out;
    }
    return { match, pair, lines, compare };
  });
})();
