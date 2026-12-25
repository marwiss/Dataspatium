// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The areas' names in a comprehensive plan's text as links to the map, for the website that docgen/plan-web builds (P-1731). A name becomes a
 * link only in a section that already concerns the area, as whole words, and once in each paragraph:
 *
 * - a name of one word is told by its capital letter and is no word for a use of land, so that ordinary words stay words;
 * - a name of several words may be bent (Norra hamn, Norra hamnens) and be written with small letters, but not all of it;
 * - the longest name wins, also when it is that of an area the section does not concern: "Norra hamnen" is never a link to Hamnen, and
 *   neither is "Södra Hamnen" or "Hamnen 2" when the plan has no such area.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-names', ['platform/text'], ({ escapeHtml }) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v)); const clean = (v) => str(v).replace(/\s+/g, ' ').trim(); const low = (v) => clean(v).toLowerCase();
    const PLAIN = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' }; const plain = (s) => s.replace(/&(?:amp|lt|gt|quot);/g, (x) => PLAIN[x]);
    /** Words that make another place of the name after them. */
    const OTHER = /(?:^|[^\p{L}])(?:norra|södra|östra|västra|nordöstra|nordvästra|sydöstra|sydvästra|mellersta|centrala|inre|yttre|övre|nedre|stora|lilla|nya|gamla)\s+$/iu;
    const LEAST = 3;
    /** A name as an expression, with the endings it may have. @param {string} name */
    function pattern(name) {
      const words = name.split(' '); const safe = (x) => x.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
      if (words.length === 1) return safe(name) + '(?:s)?';
      return words.map((x, i) => safe(x) + (/^\p{L}{3,}$/u.test(x) ? (i === words.length - 1 ? '(?:e?n|e?t)?s?' : '(?:e?n|e?t|s)?') : '')).join('\\s+');
    }
    /**
     * @param {Array<{name: string, id: string, named?: boolean}>} areas the plan's areas in their order; `named` when the name is the area's own @param {string[]} [common] words that are no names
     * @returns {(html: string, own: Set<number>, href: (i: number) => string) => string} the section's HTML with links to those of its own areas that it names
     */
    function linker(areas, common = []) {
      const not = new Set(common.map(low)); const by = new Map();
      areas.forEach((a, i) => { const name = clean(a.name); const key = low(name); if (!a.id || !a.named || name.length < LEAST || !/\p{L}/u.test(name)) return; if (!by.has(key)) by.set(key, { name, list: [], one: !name.includes(' ') }); by.get(key).list.push(i); });
      const names = Array.from(by.values()).sort((a, b) => b.name.length - a.name.length).map((x) => Object.assign(x, { re: new RegExp('^' + pattern(x.name) + '$', 'iu') }));
      if (!names.length) return (html) => html;
      const any = new RegExp('(?<![\\p{L}\\p{N}-])(?:' + names.map((x) => pattern(x.name)).join('|') + ')(?![\\p{L}\\p{N}]|-\\p{L})', 'giu');
      return (html, own, href) => {
        if (!own.size) return html;
        let shut = 0; let used = new Set(); let said = '';
        return html.split(/(<[^>]*>)/).map((part) => {
          if (part.startsWith('<')) {
            const m = /^<(\/?)([a-z0-9]+)/i.exec(part); const tag = m ? m[2].toLowerCase() : '';
            if (/^(?:a|h[1-6]|sup)$/.test(tag)) shut += m && m[1] ? -1 : 1; if (/^(?:p|li|td|th|div|ul|ol|br|table|tr|figure)$/.test(tag)) { said = ''; if (tag !== 'br') used = new Set(); }
            return part;
          }
          const text = plain(part); const before = said; said += text; if (shut > 0 || !text.trim()) return part;
          let out = ''; let from = 0;
          for (const hit of text.matchAll(any)) {
            const at = /** @type {number} */ (hit.index); const words = hit[0]; const x = names.find((n) => n.re.test(words)); if (!x) continue; const list = x.list.filter((i) => own.has(i));
            // One word is a name by its capital letter; of several words one must have it.
            const name = x.one ? words[0] === x.name[0] && /\p{Lu}/u.test(words[0]) && !not.has(low(x.name)) : /\p{Lu}|\p{N}/u.test(words);
            if (!list.length || !name || used.has(x) || OTHER.test(before + text.slice(0, at)) || /^\s\d{1,2}(?![\d\p{L}])/u.test(text.slice(at + words.length)) || (at === 0 && /[\p{L}\p{N}-]$/u.test(before))) continue;
            used.add(x); out += escapeHtml(text.slice(from, at)) + `<a class="omradeslank" href="${escapeHtml(href(list[0]))}" data-platser="${list.join(' ')}">${escapeHtml(words)}</a>`; from = at + words.length;
          }
          return from ? out + escapeHtml(text.slice(from)) : part;
        }).join('');
      };
    }
    return { linker };
  });
})();
