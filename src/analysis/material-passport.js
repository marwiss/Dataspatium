// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A material passport of the whole building out of its model (P-2443): the products, the materials with their quantities and masses, the
 * classification, the hazardous substances the model names, and whether each part is new, existing or to be demolished, with GlobalIds on
 * every row so that a receiver finds the part again. No Swedish rule asks for one (looked for 2026-12-25); what a receiver of models
 * asks for was read at Madaster's public pages the same day: elements with GlobalIds of their own, base quantities, a material, a
 * classification code and a status, and no IfcBuildingElementProxy or IfcBuildingElementPart
 * (docs.madaster.com/gb/en/knowledge-base/preparing-bim-ifc-source-files). Only IFC's own properties and quantities are read (B-134).
 * The quantities, masses, products and hazards are the material inventory's (analysis/inventory). What the model does not say is
 * counted in `missing` and never guessed. The sums of the building, its heaviest and unknown materials and its classification are of what will
 * stand: what is to be demolished or is temporary is told apart (`totals.gone`, P-2508), and is in every table that has a status. `gather` reads a model dataset; `build` and `tables` are pure, for the tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/material-passport', ['data/datasets', 'analysis/inventory', 'analysis/climate', 'analysis/climate-declaration', 'analysis/logbook', 'ui/i18n', 'data/element-standing', 'platform/turns'], (datasets, inventory, climate, declaration, logbook, i18n, standing, turns) => {
    const t = i18n.t; const round = climate.round;
    /** Among the model's elements, but nothing built. */
    const NONE = new Set(['IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE', 'IFCVIRTUALELEMENT', 'IFCANNOTATION', 'IFCGRID']);
    /** IFC's statuses in the order they are told, then any other, then none. */
    const STATUS = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY'];
    /** The most GlobalIds in one cell of the workbook, which holds 32 767 characters. */
    const IN_CELL = 1400;
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/;
    const isGuid = (v) => GUID.test(String(v || ''));
    const gtinOk = (v) => inventory.gtinCheck(v) === 'ok';
    const uniq = (list) => Array.from(new Set(list.filter(Boolean)));
    /** A sum that stays null until some value is a number, so that "none known" never reads as zero. */
    const add = (a, v) => (typeof v === 'number' && Number.isFinite(v) ? (a === null ? 0 : a) + v : a);
    const text = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim());
    const statusWord = (s) => (!s ? '' : i18n.has('model.status.' + s) ? t('model.status.' + s) : s);
    const orderOf = (s) => (s ? STATUS.indexOf(s) + 1 || 50 : 99);

    /** What the passport is made of, read from a model dataset. @param {string} id @param {{onProgress?: (share: number) => void}} [options] */
    async function gather(id, options = {}) {
      const data = await inventory.gather(id, { onProgress: options.onProgress });
      const { engine } = await datasets.ensureOpen(id); const settled = await climate.settled(id);
      const read = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const built = await turns.through(inventory.buildSteps(data, { settled }));
      const classes = new Map((await read("select id, klassificering from data where klassificering is not null and klassificering <> ''")).map((r) => /** @type {[number, string]} */ ([Number(r[0]), text(r[1])])));
      const status = new Map(); for (const g of (await D.require('data/model-status').of(id)).groups) for (const x of g.ids) status.set(x, g.status);
      // IFC's own statuses as every tool reads them: one of several values, and a part that says nothing has its whole's (data/element-standing).
      for (const e of built.elements) if (e.status) status.set(e.id, e.status);
      return { facts: await declaration.facts(id), version: await declaration.versionOf(id), elements: built.elements, rows: built.rows, products: data.products, hazards: inventory.hazardTable(built.elements, built.rows, data.hazards).rows, classes, status, types: await logbook.typesOf(id), hasFile: data.hasFile };
    }

    /** An element's quantities from its rows: its layers share the area, and one row without a mass leaves the mass unknown. @param {any[]} posts */
    function amounts(posts) {
      let volume = null; let mass = null; let area = null;
      for (const p of posts) { volume = add(volume, p.volume); mass = add(mass, p.mass); if (typeof p.area === 'number' && (area === null || p.area > area)) area = p.area; }
      return { volume, area, mass: posts.some((p) => p.mass === null) ? null : mass };
    }

    /**
     * The passport from what has been read. Pure, and plain data. `buildSteps` is the same as work for turns.through, and so is
     * `tableSteps` for `tables`: a facility model of 27 000 parts held the page for five seconds (P-2457).
     * @param {any} raw gather's
     * @returns {{facts: any, version: any, parts: any[], products: any[], materials: any[], classes: any[], statuses: any[], hazards: any[], unknown: any[], heaviest: any[], missing: Array<{id: string, n: number, all: number, guids: string[]}>, rows: any[], totals: any}}
     */
    const build = (raw) => turns.whole(buildSteps(raw));
    /** @param {any} raw @returns {Generator<any, any, any>} */
    function* buildSteps(raw) {
      const elements = raw.elements.filter((e) => !NONE.has(String(e.typ).toUpperCase())); const known = new Set(elements.map((e) => e.id));
      const rows = raw.rows.filter((r) => known.has(r.id)); const posts = new Map(); for (const r of rows) { const l = posts.get(r.id); if (l) l.push(r); else { posts.set(r.id, [r]); yield; } }
      const hazardous = new Set(raw.hazards.map((r) => r[0]));
      const parts = /** @type {any[]} */ ([]);
      for (const e of elements) {
        const p = raw.products.get(e.id) || {}; const mine = posts.get(e.id) || [];
        parts.push(Object.assign({ id: e.id, guid: text(e.guid), cls: e.typ, name: text(e.namn), storey: text(e.vaning), product: text(e.typnamn), type: raw.types.get(e.id) || '', maker: text(p.manufacturer), model: text(p.model), gtin: text(p.gtin), serial: text(p.serial),
          code: raw.classes.get(e.id) || '', status: raw.status.get(e.id) || '', materials: uniq(mine.filter((r) => r.hasMaterial).map((r) => text(r.label))), hazard: hazardous.has(e.id), whole: !!e.hasParts }, amounts(mine))); yield;
      }
      const partOf = new Map(parts.map((p) => [p.id, p])); const isGone = (/** @type {any} */ p) => standing.GONE.includes(p.status); const stays = parts.filter((p) => !isGone(p)); const gone = parts.filter(isGone);
      /** Parts together by a key: their number, GlobalIds and sums. @param {any[]} list @param {(p: any) => string} keyOf @param {(p: any) => any} head */
      const grouped = function* (list, keyOf, head) {
        const by = new Map();
        for (const p of list) {
          const key = keyOf(p); let g = by.get(key); if (!g) { g = Object.assign(head(p), { count: 0, guids: /** @type {string[]} */ ([]), volume: null, area: null, mass: null, noMass: 0 }); by.set(key, g); }
          g.count++; if (p.guid) g.guids.push(p.guid); for (const k of ['volume', 'area', 'mass']) g[k] = add(g[k], p[k]);
          if (p.mass === null && !p.whole) g.noMass++; yield;
        }
        return Array.from(by.values());
      };
      const words = (a, b) => a.localeCompare(b, i18n.locale());
      const products = (yield* grouped(parts, (p) => JSON.stringify([p.cls, p.type || p.product, p.maker, p.model, p.gtin, p.code, p.status]), (p) => ({ cls: p.cls, name: p.product, type: p.type, maker: p.maker, model: p.model, gtin: p.gtin, code: p.code, status: p.status })))
        .sort((a, b) => Number(!a.name) - Number(!b.name) || words(a.cls, b.cls) || words(a.name, b.name) || orderOf(a.status) - orderOf(b.status));
      const classes = (yield* grouped(stays, (p) => p.code, (p) => ({ code: p.code }))).sort((a, b) => Number(!a.code) - Number(!b.code) || words(a.code, b.code));
      const statuses = (yield* grouped(parts, (p) => p.status, (p) => ({ status: p.status }))).sort((a, b) => orderOf(a.status) - orderOf(b.status) || words(a.status, b.status));

      const by = new Map();
      for (const r of rows) {
        if (!r.hasMaterial) continue;
        const p = partOf.get(r.id); const key = JSON.stringify([r.key, p.status]);
        const g = by.get(key) || { name: text(r.label), category: text(r.materialCategory), status: p.status, ids: new Set(), volume: null, area: null, mass: null, noMass: 0, hazard: false };
        g.ids.add(r.id); for (const k of ['volume', 'area', 'mass']) g[k] = add(g[k], r[k]);
        if (r.mass === null) g.noMass++; if (r.hazards.some((h) => h.source === 'material')) g.hazard = true;
        by.set(key, g); yield;
      }
      const materials = Array.from(by.values(), (g) => ({ name: g.name, category: g.category, status: g.status, count: g.ids.size, guids: uniq(Array.from(g.ids, (x) => /** @type {any} */ (partOf.get(x)).guid)), volume: g.volume, area: g.area, mass: g.mass, noMass: g.noMass, hazard: g.hazard }))
        .sort((a, b) => words(a.name, b.name) || orderOf(a.status) - orderOf(b.status));
      // Each material whatever its status, the parts without any as one of their own: the heaviest, and those with something unknown.
      const whole = new Map();
      for (const p of stays) {
        if (p.whole) continue;
        const mine = posts.get(p.id) || []; const seen = new Set();
        for (const r of mine.length ? mine : [{ key: '', hasMaterial: false, label: '', volume: null, mass: null }]) {
          const key = r.hasMaterial ? r.key : ''; const g = whole.get(key) || { name: r.hasMaterial ? text(r.label) : '', count: 0, noMass: 0, noCode: 0, guids: new Set(), volume: null, mass: null }; whole.set(key, g);
          g.volume = add(g.volume, r.volume); g.mass = add(g.mass, r.mass);
          const first = !seen.has(key); seen.add(key); if (first) { g.count++; if (!p.code) g.noCode++; }
          if (r.mass === null && !seen.has(key + '\nmass')) { seen.add(key + '\nmass'); g.noMass++; }
          if (p.guid && (!p.code || r.mass === null || !r.hasMaterial)) g.guids.add(p.guid);
        }
        yield;
      }
      // By the mass that is known, then by volume where no mass is: what is most of the building comes first.
      const size = (v) => (v === null ? -1 : v); const heavy = (a, b) => size(b.mass) - size(a.mass) || size(b.volume) - size(a.volume) || Number(!a.name) - Number(!b.name) || words(a.name, b.name);
      const every = Array.from(whole.values(), (g) => Object.assign(g, { guids: Array.from(g.guids) })).sort(heavy); const heaviest = every.filter((g) => g.name && g.mass !== null); const unknown = every.filter((g) => !g.name || g.noMass || g.noCode);
      const hazards = raw.hazards.filter((r) => known.has(r[0])).map((r) => ({ guid: text(r[1]), cls: r[2], name: text(r[3]), storey: text(r[4]), from: r[5], what: text(r[7]), value: text(r[8]) }));

      const had = new Map(); for (const p of parts) if (p.guid) had.set(p.guid, (had.get(p.guid) || 0) + 1);
      // A whole that is counted in its parts has its quantities and materials there.
      const single = parts.filter((p) => !p.whole); const missing = /** @type {Array<{id: string, n: number, all: number, guids: string[]}>} */ ([]);
      const lacks = (id, list, test) => { const found = list.filter(test); if (found.length) missing.push({ id, n: found.length, all: list.length, guids: found.map((p) => p.guid).filter(Boolean) }); };
      const cls = (p) => String(p.cls).toUpperCase();
      yield; lacks('guid', parts, (p) => !isGuid(p.guid)); lacks('same', parts, (p) => (had.get(p.guid) || 0) > 1);
      yield; lacks('material', single, (p) => !p.materials.length); lacks('amount', single, (p) => p.volume === null && p.area === null && p.mass === null); lacks('mass', single, (p) => p.mass === null);
      yield; lacks('code', parts, (p) => !p.code); lacks('status', parts, (p) => !p.status); lacks('product', parts, (p) => !p.product); lacks('maker', parts, (p) => !p.maker && !p.gtin); lacks('gtin', parts, (p) => !!p.gtin && !gtinOk(p.gtin));
      yield; lacks('proxy', parts, (p) => cls(p) === 'IFCBUILDINGELEMENTPROXY'); lacks('part', parts, (p) => cls(p) === 'IFCBUILDINGELEMENTPART');
      const sum = (/** @type {any[]} */ list, k) => list.reduce((a, p) => add(a, p[k]), /** @type {number|null} */ (null)); const alone = stays.filter((p) => !p.whole); const ends = gone.filter((p) => !p.whole);
      // What the table of materials has and the mass of the building has not: the known masses of parts whose whole mass is not known.
      const partly = rows.reduce((a, r) => (r.hasMaterial && !isGone(partOf.get(r.id)) && /** @type {any} */ (partOf.get(r.id)).mass === null ? add(a, r.mass) : a), /** @type {number|null} */ (null));
      return { facts: raw.facts, version: raw.version, parts, products, materials, classes, statuses, hazards, unknown, heaviest, missing, rows, totals: { count: stays.length, single: alone.length, volume: sum(stays, 'volume'), mass: sum(stays, 'mass'), noMass: alone.filter((p) => p.mass === null).length, partly,
        gone: { count: gone.length, volume: sum(gone, 'volume'), mass: sum(gone, 'mass'), noMass: ends.filter((p) => p.mass === null).length } } };
    }

    /** What a count of what is missing says. @param {{id: string, n: number, all: number}} m */
    const missingWord = (m) => t('passport.missing.' + m.id, { n: i18n.formatNumber(m.n), all: i18n.formatNumber(m.all) });
    /** What is unknown of a material. @param {any} g one of `unknown` */
    const unknownWord = (g) => [g.name ? '' : t('passport.unknown.material'), g.noMass ? t('passport.unknown.mass', { n: i18n.formatNumber(g.noMass), all: i18n.formatNumber(g.count) }) : '', g.noCode ? t('passport.unknown.code', { n: i18n.formatNumber(g.noCode), all: i18n.formatNumber(g.count) }) : ''].filter(Boolean).join('; ');
    /**
     * The passport as tables for a workbook, every row with the GlobalIds it is about. `keep` tells the values that are no words: the
     * review of personal data leaves them (data/handover-texts). @param {ReturnType<typeof build>} P
     * @returns {Array<{name: string, columns: Array<{label: string, keep?: (v: any) => boolean}>, rows: any[][]}>}
     */
    const tables = (P) => turns.whole(tableSteps(P));
    /** @param {any} P @returns {Generator<any, any[], any>} */
    function* tableSteps(P) {
      const col = (name, keep) => (keep ? { label: t('passport.col.' + name), keep } : { label: t('passport.col.' + name) });
      const ids = (v) => String(v).split(' ').every((x) => isGuid(x) || /^\+\d+$/.test(x));
      const joined = (list) => (list.length > IN_CELL ? list.slice(0, IN_CELL).concat('+' + (list.length - IN_CELL)) : list).join(' ') || null;
      const nil = (v) => (v === '' || v === undefined ? null : v); const yes = (v) => (v ? t('common.yes') : null);
      const sums = (g) => [round(g.volume), round(g.area, 2), round(g.mass, 1)]; const SUMS = [col('volume'), col('area'), col('mass')];
      /** @param {string} name @param {any[]} columns @param {any[]} list @param {(x: any) => any[]} rowOf */
      const table = function* (name, columns, list, rowOf) { const rows = []; for (const x of list) { rows.push(rowOf(x).map(nil)); yield; } return { name: t('passport.sheet.' + name), columns, rows }; };
      return [
        yield* table('products', [col('product'), col('cls'), col('maker'), col('model'), col('gtin', gtinOk), col('code'), col('status'), col('count')].concat(SUMS, [col('nomass'), col('type', ids), col('guids', ids)]),
          P.products, (g) => [g.name, g.cls, g.maker, g.model, g.gtin, g.code, statusWord(g.status), g.count, ...sums(g), g.noMass, g.type, joined(g.guids)]),
        yield* table('materials', [col('material'), col('category'), col('status'), col('hazard'), col('count')].concat(SUMS, [col('nomass'), col('guids', ids)]),
          P.materials, (g) => [g.name, g.category, statusWord(g.status), yes(g.hazard), g.count, ...sums(g), g.noMass, joined(g.guids)]),
        yield* table('parts', [col('guid', ids), col('cls'), col('name'), col('storey'), col('product'), col('material'), col('code'), col('status')].concat(SUMS, [col('serial'), col('hazard'), col('whole')]),
          P.parts, (p) => [p.guid, p.cls, p.name, p.storey, p.product, p.materials.join(', '), p.code, statusWord(p.status), ...sums(p), p.serial, yes(p.hazard), yes(p.whole)]),
        yield* table('layers', [col('guid', ids), col('cls'), col('name'), col('material'), col('category'), col('thickness')].concat(SUMS, [col('massfrom')]),
          P.rows, (r) => [text(r.guid), r.typ, text(r.namn), r.hasMaterial ? text(r.label) : null, text(r.materialCategory), typeof r.thickness === 'number' ? round(r.thickness * 1000, 1) : null, ...sums(r), r.massFrom ? t('inventory.mass.' + r.massFrom) : null]),
        yield* table('hazards', [col('guid', ids), col('cls'), col('name'), col('storey'), col('from'), col('what'), col('value')], P.hazards.length ? P.hazards : [null], (h) => (h ? [h.guid, h.cls, h.name, h.storey, h.from, h.what, h.value] : [null, null, t('passport.hazards.none')])),
        yield* table('unknown', [col('material'), col('what'), col('count'), col('volume'), col('mass'), col('guids', ids)], P.unknown, (g) => [g.name || t('passport.nomaterial'), unknownWord(g), g.count, round(g.volume), round(g.mass, 1), joined(g.guids)]),
        yield* table('missing', [col('missing'), col('count'), col('guids', ids)], P.missing, (m) => [missingWord(m), m.n, joined(m.guids)]),
      ];
    }
    return { NONE, STATUS, isGuid, gtinOk, statusWord, gather, build, buildSteps, missingWord, unknownWord, tables, tableSteps };
  });
})();
