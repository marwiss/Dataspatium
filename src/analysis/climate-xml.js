// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The climate declaration as the XML file that Boverket's e-service reads in instead of having up to 46 fields filled in by hand (P-2544).
 * The names, their types and their order are those of Boverket's schema climatedeclaration-260602.xml (read 2026-12-25 at boverket.se,
 * Registrera en klimatdeklaration). Neither the schema nor its example is in the app: Boverket's server lets no page fetch them (no CORS) and
 * the page says nothing of terms, so only the field names are here, and `check` holds a file against them.
 * Every field is voluntary in the schema. What is not known is left out and told in `left`, never written as a zero; what is written but does
 * not have all of its rows is told in `notes`. The property, the municipality, the place, the builder and the free text have no fields.
 * The uplift (`upprakningAvBeraknadKlimatpaverkan`) is written as the products' impact divided by the coverage, before the energy of the building
 * site: Boverket's page on the coverage has that sum and an example of it under the heading that is the field's name. No page says it of the field
 * outright, and the example file has only made-up figures, so `uplift` gives both the sum and the increase alone, for the dialog to show. No DOM but for `check`, no network: nothing is sent to Boverket.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-xml', ['analysis/climate', 'analysis/climate-form', 'platform/text', 'ui/i18n'], (climate, form, text, i18n) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const VERSION = '260602';
    const PAGE = 'https://www.boverket.se/sv/klimatdeklaration/registrera/registrera/';
    /** The two groups of the schema, each with its fields in order; those of TEXT are strings, the rest whole numbers. */
    const FIELDS = {
      byggnad: form.USES.map((/** @type {string} */ u) => u + 'BTA').concat(['vaningsplanOvanMark', 'antalKallarPlan', 'garageArea', 'solcellerArea', 'balkongBTA', 'balkongOPA', 'loftgangarBTA', 'loftgangarOPA',
        'barandekonstruktionGrundlaggningBetong', 'barandekonstruktionGrundlaggningStal', 'barandekonstruktionGrundlaggningTra', 'barandekonstruktionGrundlaggningOvrigt1Procent', 'barandekonstruktionGrundlaggningOvrigt2Procent',
        'barandekonstruktionGrundlaggningOvrigt1Konstruktionsdel', 'barandekonstruktionGrundlaggningOvrigt2Konstruktionsdel', 'barandekonstruktionOvrigaBetong', 'barandekonstruktionOvrigaStal', 'barandekonstruktionOvrigaTra',
        'barandekonstruktionOvrigaOvrigt1Procent', 'barandekonstruktionOvrigaOvrigt1Konstruktionsdel', 'barandekonstruktionOvrigaOvrigt2Procent', 'barandekonstruktionOvrigaOvrigt2Konstruktionsdel']),
      klimat: ['barandekonstruktionsdelarGrundlaggningGK', 'barandekonstruktionsdelarGrundlaggningSK', 'barandekonstruktionsdelarOvrigaGK', 'barandekonstruktionsdelarOvrigaSK', 'klimatskarmGK', 'klimatskarmSK', 'innervaggarGK', 'innervaggarSK',
        'a4TransportGK', 'a4TransportSK', 'a5ByggspillGK', 'a5ByggspillSK', 'energiPaverkan', 'upprakningAvBeraknadKlimatpaverkan', 'tackningsgrad'],
    };
    const COUNT = FIELDS.byggnad.length + FIELDS.klimat.length;
    const isText = (/** @type {string} */ name) => name.endsWith('Konstruktionsdel');
    /** The form's numbers that have a field, the compulsory first. */
    const NUMBERS = /** @type {Array<[string, string, boolean]>} */ ([['storeys', 'vaningsplanOvanMark', true], ['basements', 'antalKallarPlan', false], ['garage', 'garageArea', false], ['solar', 'solcellerArea', false],
      ['balconyGlazed', 'balkongBTA', false], ['balconyOpen', 'balkongOPA', false], ['galleryGlazed', 'loftgangarBTA', false], ['galleryOpen', 'loftgangarOPA', false]]);
    const PARTS = /** @type {Array<[string, string, string]>} */ ([['grund', 'barandekonstruktionsdelarGrundlaggning', 'barandekonstruktionGrundlaggning'], ['barande', 'barandekonstruktionsdelarOvriga', 'barandekonstruktionOvriga'], ['skarm', 'klimatskarm', ''], ['inner', 'innervaggar', '']]);
    const finite = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v);

    /** Shares in whole per cent that are 100 together: rounded down, and the largest remainders up. @param {number[]} parts @returns {number[]} */
    function percents(parts) {
      const all = parts.reduce((a, v) => a + v, 0); const exact = parts.map((v) => v / all * 100); const out = exact.map(Math.floor);
      const order = exact.map((v, i) => ({ i, rest: v - out[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
      for (let k = 0, left = 100 - out.reduce((a, v) => a + v, 0); k < left; k++) out[order[k].i]++;
      return out;
    }
    /** Which of the form's materials a counted row is: Betong, Stal or Tra by the climate database's own group, else its name for Övrigt. @param {any} r */
    function materialOf(r) {
      const x = r.resource; if (!x) return { kind: '', name: String(r.label || '').trim() };
      const group = String(x.group || ''); if (group === '6') return { kind: 'Betong', name: '' }; if (group === '12') return { kind: 'Tra', name: '' };
      // The group is steel and other metals: what its name says is another metal is no steel.
      if (group === '8') return /alumin|koppar|zink|mässing|brons|bly(?!\p{L})/iu.test(x.name) ? { kind: '', name: String(x.name) } : { kind: 'Stal', name: '' };
      return { kind: '', name: String(x.category || x.name || '').trim() };
    }
    /** The weights of one part's materials as the form's five: three given and two of the person's words, the largest first and all the rest in the second. @param {any[]} rows */
    function weightsOf(rows) {
      const given = new Map([['Betong', 0], ['Stal', 0], ['Tra', 0]]); const others = new Map(); let mass = 0;
      for (const r of rows) {
        if (!finite(r.mass) || r.mass <= 0) continue;
        const m = materialOf(r); mass += r.mass;
        if (m.kind) given.set(m.kind, /** @type {number} */ (given.get(m.kind)) + r.mass); else others.set(m.name, (others.get(m.name) || 0) + r.mass);
      }
      if (!mass) return null;
      const list = Array.from(others.entries()).sort((a, b) => b[1] - a[1]); const rest = list.slice(1);
      const all = Array.from(given.entries()).map(([kind, v]) => ({ kind, name: '', mass: v }));
      if (list.length) all.push({ kind: 'Ovrigt1', name: list[0][0], mass: list[0][1] });
      if (rest.length) all.push({ kind: 'Ovrigt2', name: rest.map((x) => x[0]).join(', '), mass: rest.reduce((a, x) => a + x[1], 0) });
      return percents(all.map((x) => x.mass)).map((percent, i) => ({ kind: all[i].kind, name: all[i].name, percent }));
    }

    /**
     * What goes in the file and what does not.
     * @param {{rows: any[], entered: any, area: number|null, figures: any, energy?: {rows: any[], counted: number}|null}} o `rows` climate.compute, `entered` climate-form clean, `figures` climate-form figures of the same rows
     * @returns {{values: Record<string, number|string>, written: number, left: Array<{id: string, label: string, why: string}>, empty: string[], notes: string[], uplift: {total: number, products: number, more: number, coverage: number}|null}}
     *   `left` what a declaration asks for and the file lacks, `empty` the voluntary items nobody has given
     */
    function build(o) {
      const e = o.entered; const values = /** @type {Record<string, number|string>} */ ({}); const left = /** @type {any[]} */ ([]); const empty = /** @type {string[]} */ ([]); const notes = /** @type {string[]} */ ([]);
      const n = (/** @type {number} */ v) => i18n.formatNumber(v);
      const lacks = (/** @type {string} */ id, /** @type {string} */ label, /** @type {string} */ why) => left.push({ id, label, why: t('climate.xml.why.' + why) });
      const put = (/** @type {string} */ name, /** @type {number} */ v) => { values[name] = Math.round(v) + 0; };

      const bta = finite(o.area) && /** @type {number} */ (o.area) > 0 ? Math.round(/** @type {number} */ (o.area)) : null;
      if (!e.uses.length) lacks('uses', t('climate.form.uses'), 'entered');
      else if (e.uses.length === 1) { if (bta === null) lacks('area', t('climate.area'), 'area'); else put(e.uses[0] + 'BTA', bta); } else {
        let sum = 0; let whole = true;
        for (const u of e.uses) { const v = (e.areas || {})[u]; if (finite(v)) { put(u + 'BTA', v); sum += v; } else { whole = false; lacks('usearea.' + u, t('climate.form.usearea', { use: t('climate.use.' + u) }), 'entered'); } }
        if (whole && bta !== null && sum !== bta) notes.push(t('climate.form.usearea.sum', { sum: n(sum), area: n(bta) }));
      }
      for (const [id, name, must] of NUMBERS) if (finite(e[id])) put(name, e[id]); else if (must) lacks(id, t('climate.form.' + id), 'entered'); else empty.push(t('climate.form.' + id));

      const rows = o.rows.filter((r) => climate.DECLARED.includes(r.category));
      for (const [category, impact, weight] of PARTS) {
        const mine = rows.filter((r) => r.category === category); const label = t('climate.cat.' + category); const why = mine.length ? 'uncounted' : 'none';
        const counted = mine.filter((r) => r.gwp && finite(r.gwp.a1a3));
        if (!counted.length) lacks('a13.' + category, `${label}: ${t('climate.stage.a1a3')}`, why);
        else {
          const sum = (/** @type {boolean} */ specific) => counted.filter((r) => !!r.specific === specific).reduce((a, r) => a + r.gwp.a1a3, 0);
          put(impact + 'GK', sum(false)); put(impact + 'SK', sum(true));
          if (counted.length < mine.length) notes.push(t('climate.xml.note.rows', { name: label, n: n(mine.length - counted.length), of: n(mine.length) }));
        }
        if (!weight) continue;
        const shares = weightsOf(mine); const unweighed = mine.filter((r) => !finite(r.mass)).length;
        if (!shares) { lacks('weight.' + category, `${label}: ${t('climate.xml.weights')}`, mine.length ? 'weight' : 'none'); continue; }
        for (const x of shares) if (x.name) { put(weight + x.kind + 'Procent', x.percent); values[weight + x.kind + 'Konstruktionsdel'] = x.name; } else put(weight + x.kind, x.percent);
        if (unweighed) notes.push(t('climate.xml.note.weight', { name: label, n: n(unweighed) }));
      }
      const some = rows.filter((r) => r.gwp); const has = (/** @type {'a4'|'a5'} */ k) => some.filter((r) => finite(r.gwp[k]));
      for (const [k, name, specific] of /** @type {Array<['a4'|'a5', string, (r: any) => boolean]>} */ ([['a4', 'a4Transport', (r) => !!r.transport], ['a5', 'a5Byggspill', (r) => !!(r.specific && r.specific.a5)]])) {
        const list = has(k); const label = t(k === 'a4' ? 'climate.xml.a4' : 'climate.xml.a5');
        if (!list.length) { lacks(k, label, some.length ? 'lacking' : 'uncounted'); continue; }
        put(name + 'GK', list.filter((r) => !specific(r)).reduce((a, r) => a + r.gwp[k], 0)); put(name + 'SK', list.filter(specific).reduce((a, r) => a + r.gwp[k], 0));
        if (list.length < some.length) notes.push(t('climate.xml.note.stage', { name: label, n: n(some.length - list.length) }));
      }
      const f = o.figures;
      if (finite(f.energy)) put('energiPaverkan', f.energy); else lacks('energy', t('climate.form.energy'), 'entered');
      if (finite(f.energy) && o.energy && o.energy.rows.length > o.energy.counted) notes.push(t('climate.xml.note.energy', { n: n(o.energy.rows.length - o.energy.counted) }));
      if (finite(f.coverage)) put('tackningsgrad', f.coverage); else lacks('coverage', t('climate.form.coverage'), 'entered');
      let uplift = null;
      if (finite(f.uplifted) && some.length) { put('upprakningAvBeraknadKlimatpaverkan', f.uplifted); const total = Math.round(f.uplifted); const products = Math.round(f.products); uplift = { total, products, more: total - products, coverage: f.coverage }; } else lacks('uplifted', t('climate.form.uplifted'), some.length ? 'coverage' : 'uncounted');
      return { values, written: Object.keys(values).length, left, empty, notes, uplift };
    }

    /** The texts of a file, for the review before it leaves the app. @param {Record<string, any>} values @returns {Record<string, string>} */
    const textsOf = (values) => Object.fromEntries(Object.entries(values).filter(([k]) => isText(k)).map(([k, v]) => [k, String(v)]));
    /** A character no XML may hold is left out. */
    const esc = (/** @type {any} */ v) => text.escapeHtml(String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, ''));
    /** The file. @param {Record<string, number|string>} values build's @returns {string} */
    function write(values) {
      const group = (/** @type {'byggnad'|'klimat'} */ g) => { const lines = FIELDS[g].filter((k) => values[k] !== undefined).map((k) => `    <${k}>${esc(values[k])}</${k}>`); return [`  <${g}>`, ...lines, `  </${g}>`]; };
      return ['<?xml version="1.0" encoding="UTF-8"?>', '<klimatdeklaration>', ...group('byggnad'), ...group('klimat'), '</klimatdeklaration>'].join('\n') + '\n';
    }
    /**
     * What in a file is not as the schema has it, by the element's name; empty when it is. @param {string} xml @returns {string[]}
     */
    function check(xml) {
      const doc = new DOMParser().parseFromString(xml, 'application/xml'); if (doc.querySelector('parsererror')) return ['xml'];
      const root = doc.documentElement; const groups = Array.from(root.children); const wrong = /** @type {string[]} */ ([]);
      if (root.namespaceURI || root.localName !== 'klimatdeklaration') wrong.push(root.localName);
      if (groups.map((g) => g.localName).join() !== 'byggnad,klimat') wrong.push(groups.map((g) => g.localName).join() || 'byggnad');
      for (const g of groups) for (const el of Array.from(g.children)) {
        const known = /** @type {any} */ (FIELDS)[g.localName] || [];
        if (!known.includes(el.localName) || el.children.length || (!isText(el.localName) && !/^\s*[+-]?\d+\s*$/.test(String(el.textContent)))) wrong.push(el.localName);
      }
      return wrong;
    }
    return { VERSION, PAGE, FIELDS, COUNT, percents, materialOf, weightsOf, build, textsOf, write, check };
  });
})();
