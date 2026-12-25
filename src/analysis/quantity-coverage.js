// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a quantity list or a schedule covers (P-420), counted with the list and kept in its source (analysis/quantity-list), so that
 * whoever reads the list, a bidder for example, sees what its quantities are of: how many of the model's elements and of which
 * classes, what is left out, how many were measured on the geometry or have no quantity, how many are parts of another element in the
 * list (a sum has the whole or its parts, data/counted-once), how many are duplicates (the same class, place and form as another element, model
 * health's H05; P-644), where a gross value stands for a net one or a net volume does not agree with the openings (P-1516), and how many stand already or are to be demolished (Pset_*Common.Status). What is
 * not modelled the model cannot tell; the last line says so. The lines are shown in Analysera and on the list's card, stand in the
 * PDF and on the drawing's sheet, and are a sheet of their own in the list's spreadsheet.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/quantity-coverage', ['data/datasets', 'analysis/schedule', 'data/model', 'data/ifc-step', 'analysis/element-quantities'], (datasets, schedule, model, ifcStep, quantities) => {
    const t = (k, p) => D.t(k, p);
    /** The most classes named in a line; the rest are counted together. */
    const MOST = 12;

    /** @typedef {{elements: number, total: number, classes: Array<[string, number]>, other: Array<[string, number]>, calculated: number, without: number, parts: number, doubles?: number, provisions?: number, demolish: number, existing: number, tool: string, bare?: {n: number, names: string[]}, gross?: {used: number, only: number, cut: number, same: {n: number, names: string[]}, differs: {n: number, names: string[]}}}} Coverage */
    /**
     * @param {string} modelId
     * @param {{ids?: Iterable<number>, category?: string, calculated?: number, without?: number, provisions?: number, tool?: string, bare?: string[], gross?: {used: number, only: number, cut?: number, same?: string[], differs?: string[]}}} taken the elements taken,
     *   by STEP id or by the element table's category ('' for all of it); bare the rooms a room description says nothing of;
     *   gross what analysis/element-quantities found of gross values and openings
     * @returns {Promise<Coverage>}
     */
    async function of(modelId, taken) {
      const { engine } = await datasets.ensureOpen(modelId);
      const all = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_err) { return []; } };
      const want = taken.ids ? new Set(taken.ids) : null;
      const has = (id, category) => (want ? want.has(id) : !taken.category || category === taken.category);
      const classes = new Map(); const other = new Map(); const ids = new Set(); const structure = new Set();
      // Proposals of holes are nothing built: a take-off leaves them out, and says how many they are (P-2379). A schedule tells its own number, and has those it asks for.
      const asked = await quantities.provisionsOf(engine); let provisions = taken.provisions || 0;
      for (const [id, typ, category] of await all('select id, typ, kategori from data')) {
        const mine = has(Number(id), category); if (asked.has(Number(id)) && !(want && mine)) { if (mine) provisions++; continue; }
        if (category === 'struktur') structure.add(Number(id));
        // The site, the building and the storeys are no elements to miss in a list.
        if (!mine && category === 'struktur') continue;
        if (mine) ids.add(Number(id));
        const map = mine ? classes : other;
        map.set(String(typ), (map.get(String(typ)) || 0) + 1);
      }
      const ref = (v) => (v && typeof v === 'object' && v.r !== undefined ? v.r : null);
      let parts = 0;
      for (const [text] of await all("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) {
        const a = schedule.argsOf(String(text || ''));
        // A storey's rooms and a building's storeys are no parts whose quantities the whole has too.
        if (ids.has(ref(a[4])) && !structure.has(ref(a[4]))) for (const x of Array.isArray(a[5]) ? a[5] : []) if (ids.has(ref(x))) parts++;
      }
      let doubles = 0;
      try {
        // The copies among the elements taken; the first of them is no copy. A file that cannot be read this way says nothing of them.
        const file = ids.size > 1 ? await model.original(modelId) : null;
        const found = file ? (await ifcStep.health(file.bytes)).checks.H05 : null;
        if (found) for (const id of new Set(found.ids)) if (ids.has(Number(id))) doubles++;
      } catch (err) { console.warn('quantity-coverage: duplicates not counted', err); }
      const status = new Map(Array.from(await D.require('data/element-standing').read(all)).filter(([id]) => ids.has(id)));
      const counted = (word) => Array.from(status.values()).filter((v) => v === word).length;
      const list = (map) => Array.from(map).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const sum = (map) => Array.from(map.values()).reduce((s, n) => s + n, 0);
      return { elements: ids.size, total: ids.size + sum(other), classes: list(classes), other: list(other), calculated: taken.calculated || 0, without: taken.without || 0,
        parts, doubles, provisions, demolish: counted('DEMOLISH'), existing: counted('EXISTING'), tool: taken.tool || '',
        ...(taken.gross ? { gross: { used: taken.gross.used, only: taken.gross.only, cut: taken.gross.cut || 0, same: named(taken.gross.same), differs: named(taken.gross.differs) } } : {}),
        ...(taken.bare && taken.bare.length ? { bare: { n: taken.bare.length, names: taken.bare.slice(0, MOST) } } : {}) };
    }

    /** So many names of those told, and how many they are. @param {string[]} [list] */
    const named = (list) => ({ n: (list || []).length, names: (list || []).slice(0, MOST) });
    /** The names in words. @param {{n: number, names: string[]}} x */
    const namesOf = (x) => x.names.join(', ') + (x.n > x.names.length ? ' ' + t('coverage.bare.more', { n: D.require('ui/i18n').formatNumber(x.n - x.names.length) }) : '');
    /** The net volumes of the file that do not agree with the elements' openings: a line each. @param {Coverage} c @returns {string[]} */
    const openingsOf = (c) => (c.gross ? /** @type {Array<'same'|'differs'>} */ (['same', 'differs']).filter((k) => c.gross && c.gross[k].n).map((k) => t('coverage.net.' + k, { n: D.require('ui/i18n').formatNumber(/** @type {any} */ (c.gross)[k].n), names: namesOf(/** @type {any} */ (c.gross)[k]) })) : []);
    /** The rooms without any covering, by name (P-816). @param {Coverage} c */
    const bareOf = (c) => { const { n, names } = /** @type {any} */ (c.bare); const f = D.require('ui/i18n').formatNumber; return t('coverage.bare', { n: f(n), rooms: names.join(', ') + (n > names.length ? ' ' + t('coverage.bare.more', { n: f(n - names.length) }) : '') }); };
    /** The coverage in words, a line each. @param {Coverage|null|undefined} c @returns {string[]} */
    function lines(c) {
      if (!c || !Array.isArray(c.classes)) return [];
      const n = (v) => D.require('ui/i18n').formatNumber(Number(v) || 0);
      const named = (list) => list.slice(0, MOST).map(([name, k]) => `${name} ${n(k)}`).concat(list.length > MOST ? [t('coverage.more', { n: n(list.length - MOST) })] : []).join(', ');
      const out = [t('coverage.elements', { n: n(c.elements), total: n(c.total), classes: named(c.classes) || '–' })];
      if (c.bare) out.push(bareOf(c));
      if (c.other && c.other.length) out.push(t('coverage.other', { classes: named(c.other) }));
      if (c.calculated) out.push(t('coverage.calculated', { n: n(c.calculated) }));
      if (c.without) out.push(t(c.tool === schedule.TOOL ? 'coverage.without.schedule' : 'coverage.without', { n: n(c.without) }));
      if (c.gross) {
        out.push(...openingsOf(c));
        for (const k of /** @type {Array<'only'|'used'|'cut'>} */ (['only', 'used', 'cut'])) if (c.gross[k]) out.push(t('coverage.gross.' + k, { n: n(c.gross[k]) }));
      }
      if (c.parts) out.push(t('coverage.parts', { n: n(c.parts) }));
      if (c.doubles) out.push(t('coverage.doubles', { n: n(c.doubles) }));
      if (c.provisions) out.push(t('coverage.provisions', { n: n(c.provisions) }));
      if (c.demolish) out.push(t('coverage.demolish', { n: n(c.demolish) }));
      if (c.existing) out.push(t('coverage.existing', { n: n(c.existing) }));
      out.push(t('coverage.scope'));
      return out;
    }
    /** The warning that stands outside the folded lines: the rooms without coverings, the duplicates and what the openings make wrong, else ''. @param {Coverage|null|undefined} c @returns {string} */
    const warning = (c) => (c ? [c.bare ? bareOf(c) : '', c.doubles ? t('coverage.doubles', { n: D.require('ui/i18n').formatNumber(c.doubles) }) : '', ...openingsOf(c), c.gross && c.gross.only ? t('coverage.gross.only', { n: D.require('ui/i18n').formatNumber(c.gross.only) }) : ''].filter(Boolean).join(' ') : '');
    return { of, lines, warning };
  });
})();
