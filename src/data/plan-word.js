// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a municipality's ordinary Word file is to a plan, as proposals for a person to go through (pure; the file is read and the copy
 * written by docgen/word-tags).
 *
 * `sections` (P-1266): the headings of a comprehensive plan's text, each with a bookmark's name, whether it is a ställningstagande, and
 * the areas it seems to be about: those it names, and those whose content type in Boverket's catalogue the heading has in words.
 * `tags` (P-1267): the headings of a detailed plan's description, each with its place among the themes and groups of the annex to BFS
 * 2020:8, and under the motives a piece for each provision: a heading, a table's row or a paragraph that begins with its designation.
 * What is matched by words alone is said to be unsure (`sure: false`) where the words fit more than one place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-word', ['data/plan', 'data/plan-links', 'data/plan-edit'], (plan, planLinks, planEdit) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const fold = (v) => str(v).toLowerCase().replace(/[\s\u00a0]+/g, ' ').replace(/^\s*[\d.]+\s+/, '').replace(/[.:]+$/, '').trim();
    /** Words that say nothing of what a heading is about. */
    const SMALL = new Set(['och', 'med', 'för', 'av', 'till', 'i', 'på', 'om', 'samt', 'eller', 'enligt', 'den', 'det', 'de', 'annan', 'annat', 'övrig', 'övriga', 'kap', 'område', 'områden']);
    /** A word without its Swedish ending, so that Verksamheter and Verksamhetsområden begin alike. */
    const stem = (w) => { const s = w.replace(/(sområdena|sområden|sområdet|sområde|områdena|områden|området|område)$/, ''); const v = s.length >= 4 ? s : w; const u = v.replace(/(arna|erna|orna|ande|ena|ens|ets|ers|ar|er|or|en|et|an|na|s|e|a|n|t)$/, ''); return u.length >= 4 ? u : v; };
    const words = (s) => fold(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !SMALL.has(w));
    const alike = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));
    /** Whether the words of `name` all stand in the words of `line`. @param {string} name @param {string[]} line stems */
    const holds = (name, line) => { const own = words(name).map(stem); return own.length > 0 && own.every((w) => line.some((x) => alike(w, x))); };

    // ---- the comprehensive plan's text -----------------------------------------------------------------------------
    /**
     * @param {any[]} parts from docgen/word-tags read @param {any[]} rows the plan's rows @param {string[]} taken bookmark names in use
     * @returns {Array<{key: string, title: string, level: number, from: number, to: number, had: string, on: boolean, name: string, typ: string, links: Array<{why: 'name'|'type', label: string, ids: string[], on: boolean}>}>}
     *   had: the bookmark the heading has already
     */
    function sections(parts, rows, taken) {
      const used = new Set(Array.from(taken, (n) => n.toLowerCase())); const areas = rows.filter((r) => r.objektid && r.tema !== 'plangeometri'); const types = new Map(); const byId = new Map();
      for (const r of areas) { byId.set(str(r.objektid), r); const k = str(r.innehallstyp).trim(); if (k) types.set(k, (types.get(k) || []).concat(str(r.objektid))); }
      const records = areas.map((r) => ({ objektid: str(r.objektid), lager: str(r.lager), namn: str(r.namn), kod: '' }));
      const said = planLinks.mentions(parts.map((p, i) => ({ name: String(i), dokument: '', rubrik: p.title, text: p.text, typ: '' })), records, new Set()); const named = new Map();
      for (const [i, id] of said) named.set(Number(i), (named.get(Number(i)) || []).concat(id));
      return parts.map((p, i) => {
        const had = p.names[0] || ''; const name = had || planEdit.bookmarkName(p.title, used); used.add(name.toLowerCase()); const line = words(p.title).map(stem); const links = /** @type {any[]} */ ([]);
        const byName = new Map(); for (const id of named.get(i) || []) { const l = str((byId.get(id) || {}).namn); byName.set(l, (byName.get(l) || []).concat(id)); }
        for (const [label, ids] of byName) links.push({ why: 'name', label, ids, on: true });
        const inTitle = new Set((named.get(i) || []).filter((id) => fold(p.title).includes(fold((byId.get(id) || {}).namn))));
        // A heading about one named area is not about all areas of its kind.
        if (!inTitle.size) for (const [label, ids] of types) if (holds(label, line)) links.push({ why: 'type', label, ids, on: true });
        return { key: 's' + i, title: p.title, level: p.level, from: p.from, to: p.to, had, on: !had && p.body, name, typ: /ställningstagande/i.test(p.title) ? planLinks.STATEMENT : '', links };
      });
    }

    // ---- the detailed plan's description ----------------------------------------------------------------------------
    /** What a heading or the ones above it say of which theme it belongs under. */
    const THEMES = [[/motiv/i, 'Motiv till detaljplanens regleringar'], [/konsekvens|påverkan/i, 'Konsekvenser'], [/genomförande(?!tid)/i, 'Genomförandefrågor'], [/förutsättning|nuläge/i, 'Planeringsförutsättningar'], [/planeringsunderlag|^underlag|utredningar/i, 'Planeringsunderlag'], [/syfte/i, 'Detaljplanens syfte'], [/planförslag|beskrivning av|plandata|plankarta/i, 'Beskrivning av detaljplanen']];
    /** Words municipalities use for a group the annex names otherwise. */
    const SAME = [[/^(planens |detaljplanens )?syfte/, 'Detaljplanens syfte', 'Syfte', ''], [/^genomförandetid/, 'Beskrivning av detaljplanen', 'Genomförandetid', ''], [/^huvudman/, 'Beskrivning av detaljplanen', 'Allmän plats', 'Huvudmannaskap'],
      [/^(plandata|läge|areal|planområdet)\b/, 'Beskrivning av detaljplanen', 'Hela detaljplanen', ''], [/^(tidplan|tidsplan)/, 'Genomförandefrågor', 'Organisatoriska frågor', 'Tidplan'],
      [/buller/, 'Planeringsförutsättningar', 'Hälsa och säkerhet', 'Omgivningsbuller'], [/buller/, 'Konsekvenser', 'Hälsa och säkerhet', 'Beräkning av omgivningsbuller'], [/^motiv/, 'Motiv till detaljplanens regleringar', 'Motiv till reglering', '']];
    const themeIn = (title) => { const hit = THEMES.find((x) => /** @type {RegExp} */ (x[0]).test(title)); return hit ? String(hit[1]) : ''; };
    /** Where in the annex a heading belongs. @param {any} part @param {any[]} themes @param {{tema: string, grupp: string, undergrupp: string}|null} above the place of the heading above */
    function placeOf(part, themes, above) {
      const title = fold(part.title); const line = words(title).map(stem); const context = themeIn(title) || part.path.map(themeIn).filter(Boolean).pop() || '';
      const own = SAME.find((x) => /** @type {RegExp} */ (x[0]).test(title) && (!context || context === x[1])); if (own) return { tema: String(own[1]), grupp: String(own[2]), undergrupp: String(own[3]), sure: !!context || !/buller/.test(title) };
      const hits = [];
      for (const tema of themes) for (const g of tema.grupper) for (const u of [null].concat(g.undergrupper || [])) {
        const name = u ? u.namn : g.namn; if (name === 'Annat' || !holds(name, line)) continue;
        hits.push({ tema: tema.namn, grupp: g.namn, undergrupp: u ? u.namn : '', score: (tema.namn === context ? 4 : 0) + (fold(name) === title ? 2 : 0) + (above && above.tema === tema.namn && above.grupp === g.namn ? 1 : 0) - (u ? 0.5 : 0) });
      }
      hits.sort((a, b) => b.score - a.score); const [a, b] = hits;
      if (a) return { tema: a.tema, grupp: a.grupp, undergrupp: a.undergrupp, sure: a.score >= 4 || !b || (a.score > b.score && a.score >= 2 && hits.filter((x) => x.score === a.score).length === 1 && !hits.some((x) => x.tema !== a.tema)) };
      const tema = context ? themes.find((x) => x.namn === context) : null; if (tema && tema.grupper.length === 1) return { tema: tema.namn, grupp: tema.grupper[0].namn, undergrupp: '', sure: true };
      // A heading of its own words under one that has its place belongs there too.
      if (above && above.grupp) return Object.assign({}, above, { sure: false });
      return { tema: '', grupp: '', undergrupp: '', sure: false };
    }
    /** The provisions of a plan, those with one designation and wording together. @param {any[]} rows @returns {Array<{key: string, mark: string, text: string, ids: string[], label: string}>} */
    function provisions(rows) {
      const by = new Map();
      for (const r of rows) {
        if (!['anvandning', 'egenskap', 'administrativ', 'overgang'].includes(r.objekttyp) || !(str(r.beteckning) || str(r.formulering))) continue; const mark = str(r.beteckning).trim(); const text = str(r.formulering).trim(); const key = mark + '\u0000' + text; const id = plan.normId(r.objektid);
        const x = by.get(key) || { key, mark, text, ids: [], label: [mark, plan.shownTemplate(text)].filter(Boolean).join(' ') }; if (id && !x.ids.includes(id)) x.ids.push(id); by.set(key, x);
      }
      return Array.from(by.values());
    }
    const digits = (s) => str(s).normalize('NFKC').replace(/[\s\u00a0]+/g, ' ').trim();
    /** The provision a line begins with or tells of: the longest wording in it, else the designation it begins with. @param {string} line @param {ReturnType<typeof provisions>} list */
    function provisionIn(line, list) {
      const s = digits(line); const low = fold(s); const begins = (p) => { const m = digits(p.mark); return !!m && s.startsWith(m) && !/[\p{L}\p{N}]/u.test(s.slice(m.length, m.length + 1)); };
      const marked = list.filter(begins); const worded = (from) => from.filter((p) => fold(p.text).length >= 4 && low.includes(fold(digits(p.text)))).sort((a, b) => b.text.length - a.text.length || b.mark.length - a.mark.length);
      const hit = worded(marked)[0] || (marked.length ? marked.sort((a, b) => b.mark.length - a.mark.length)[0] : worded(list)[0]); if (!hit) return null;
      const same = marked.filter((p) => p.mark === hit.mark); return { provision: hit, sure: !!worded([hit]).length || same.length === 1 };
    }
    /** A name both Word's bookmarks and the specification's IdentitetType take. @param {string} from @param {Set<string>} used */
    function nameOf(from, used) {
      const base = str(from).normalize('NFKC').replace(/[^A-Za-zÅÄÖåäö0-9]+/g, '_').replace(/^[^A-Za-zÅÄÖåäö]+|_+$/g, '').slice(0, 34) || 'Omfattning'; let name = base; for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}_${n}`; used.add(name.toLowerCase()); return name;
    }
    /**
     * @param {any[]} parts from docgen/word-tags read @param {any[]} rows the plan's rows @param {any[]} themes data/plan-themes load() @param {string[]} taken bookmark names in use
     * @returns {Array<{key: string, kind: 'heading'|'motive', title: string, level: number, from: number, to: number, on: boolean, sure: boolean, name: string, tema: string, grupp: string, undergrupp: string, provision: string}>}
     *   provision: the key among `provisions`, '' for none
     */
    function tags(parts, rows, themes, taken) {
      const used = new Set(Array.from(taken, (n) => n.toLowerCase())); const list = provisions(rows); const out = /** @type {any[]} */ ([]); const above = /** @type {any[]} */ ([]);
      parts.forEach((p, i) => {
        while (above.length && above[above.length - 1].level >= p.level) above.pop(); const place = placeOf(p, themes, above.length ? above[above.length - 1].place : null); above.push({ level: p.level, place });
        const motive = place.grupp === 'Motiv till reglering'; const mine = /** @type {any[]} */ ([]);
        const one = (title, from, to, hit, k) => ({ key: `t${i}.${k}`, kind: 'motive', title, level: p.level + 1, from, to, on: true, sure: hit.sure, name: nameOf('Motiv_' + (hit.provision.mark || hit.provision.text), used), tema: place.tema, grupp: place.grupp, undergrupp: '', provision: hit.provision.key });
        const whole = motive ? provisionIn(p.title, list) : null;
        if (motive && !whole) {
          let open = /** @type {any} */ (null); let k = 0;
          for (const b of p.blocks) {
            if (b.kind === 'tbl') {
              open = null; const head = (b.rows[0] || { cells: [] }).cells.findIndex((c) => /motiv|syfte/i.test(c.text));
              b.rows.forEach((r, n) => { const cells = r.cells.filter((c) => c.from); if (r.header || (!n && head >= 0) || !cells.length) return; const hit = provisionIn(cells.map((c) => c.text).join(' '), list); if (!hit) return; const at = (head >= 0 && r.cells[head] && r.cells[head].from ? r.cells[head] : cells[cells.length - 1]); mine.push(one(cells.map((c) => c.text).join(' ').slice(0, 120), at.from, at.to, hit, k++)); });
              continue;
            }
            const s = digits(b.text); const hit = s && list.some((x) => x.mark && s.startsWith(digits(x.mark)) && !/[\p{L}\p{N}]/u.test(s.slice(digits(x.mark).length, digits(x.mark).length + 1))) ? provisionIn(b.text, list) : null;
            if (hit) { open = one(b.text.slice(0, 120), b.from, b.to, hit, k++); mine.push(open); } else if (open && b.text) open.to = b.to;
          }
        }
        if (whole) out.push(Object.assign(one(p.title, p.from, p.to, whole, 0), { level: p.level }));
        else out.push({ key: 't' + i, kind: 'heading', title: p.title, level: p.level, from: p.from, to: p.to, on: p.body && !!place.grupp && !mine.length, sure: place.sure, name: nameOf(p.title, used), tema: place.tema, grupp: place.grupp, undergrupp: place.undergrupp, provision: '' });
        out.push(...mine);
      });
      return out;
    }
    /** The provisions no chosen piece gives a motive for. @param {any[]} list from tags, as the person left them @param {any[]} rows */
    const without = (list, rows) => { const has = new Set(list.filter((x) => x.on && x.provision).map((x) => x.provision)); return provisions(rows).filter((p) => !has.has(p.key)); };
    /** The chosen pieces as extents of a planbeskrivning (docgen/plan-description toXml). @param {any[]} list @param {any[]} rows */
    function extents(list, rows) { const by = new Map(provisions(rows).map((p) => [p.key, p.ids])); return list.filter((x) => x.on && x.tema && x.grupp).map((x) => ({ name: x.name, tema: x.tema, grupp: x.grupp, undergrupp: x.undergrupp, refs: x.provision ? by.get(x.provision) || [] : [] })); }

    return { sections, tags, provisions, provisionIn, without, extents };
  });
})();
