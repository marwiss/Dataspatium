// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A new German plan made from nothing (P-2798): a Bebauungsplan or a Flächennutzungsplan written as XPlanGML with what the plan is
 * called, whose it is, its sort and one Bereich, read by the app's own reader and kept as a dataset with that file, so that it is drawn,
 * changed, checked and given out as a plan that was read in (data/xplan-ops). Its edge is given with it or drawn first; until then the
 * file says no coordinate system, and the dataset's facts do. The file is the app's own words round the names a file must have; no
 * schema, sample or text of the standard is here (B-405). Asks nothing and fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-new', ['data/xplan-edit', 'data/xplan-names', 'data/xplan-words', 'data/xplan-doc', 'data/geo'], (edit, names, words, docs, geo) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** The systems offered: UTM on ETRS89, with the zone before the easting too, and Gauß-Krüger, which older plans are in. */
    const CRS = [25832, 25833, 25831, 4647, 5650, 31466, 31467, 31468, 31469];
    const DEFAULTS = Object.freeze({ kind: 'BP', version: '6.0', crs: 'EPSG:25832' });
    /** The versions a new plan is made in: 4.0 and 4.1 are changed, never begun. */
    const VERSIONS = names.VERSIONS.filter((/** @type {string} */ v) => v >= '5');
    const KINDS = ['BP', 'FP'];
    const clean = (/** @type {any} */ v, max = 255) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
    const uuid = () => 'ID_' + crypto.randomUUID();
    /** The sorts a plan can be, in a version, with their words. @param {string} kind @param {string} version */
    const typesOf = (kind, version) => names.codesOf(kind === 'FP' ? 'fpType' : 'bpType', version).map((/** @type {string} */ value) => ({ value, label: words.wordOf(kind === 'FP' ? 'fpType' : 'bpType', value, version) || value }));

    /**
     * What a new plan is made of, with what was left out filled in, or an error the person can act on.
     * @param {{name?: string, kind?: string, version?: string, crs?: string|number, number?: string, municipality?: string, municipality_code?: string, type?: string, boundary_wkt?: string}} input
     */
    function settings(input = {}) {
      const kind = clean(input.kind).toUpperCase() || DEFAULTS.kind; const version = clean(input.version) || DEFAULTS.version; const code = geo.crsCode(input.crs || DEFAULTS.crs);
      if (!KINDS.includes(kind)) throw new Error(t('newgermanplan.err.kind', { list: KINDS.join(', ') })); if (!VERSIONS.includes(version)) throw new Error(t('newgermanplan.err.version', { version, versions: `${VERSIONS[0]}–${VERSIONS[VERSIONS.length - 1]}` }));
      if (!code || !CRS.includes(code)) throw new Error(t('newgermanplan.err.crs', { crs: String(input.crs), list: CRS.map((c) => 'EPSG:' + c).join(', ') }));
      const municipality = clean(input.municipality); const key = clean(input.municipality_code, 12).replace(/\s/g, ''); if (key && !/^\d{8}$/.test(key)) throw new Error(t('newgermanplan.err.code', { code: key })); if (!municipality && !key) throw new Error(t('newgermanplan.err.municipality'));
      const types = typesOf(kind, version); const type = clean(input.type) || types[0].value; if (!types.some((/** @type {any} */ x) => x.value === type)) throw new Error(t('newgermanplan.err.type', { list: types.map((/** @type {any} */ x) => `${x.value} (${x.label})`).join(', ') }));
      const wkt = clean(input.boundary_wkt, 1e6); const boundary = wkt ? geo.wktToGeoJson(wkt) : null; if (wkt && (!boundary || !/Polygon$/.test(boundary.type))) throw new Error(t('newgermanplan.err.boundary'));
      if (boundary) { let c = boundary.coordinates; while (Array.isArray(c[0])) c = c[0]; if (!D.require('io/importers/gml').plausible(c[0], c[1], code)) throw new Error(t('newgermanplan.err.where', { crs: geo.crsText(code) })); }
      return { name: clean(input.name) || t('newgermanplan.default.' + kind), kind, version, crs: 'EPSG:' + code, number: clean(input.number, 64), municipality, code: key, type, boundary };
    }
    /** The file's text. @param {ReturnType<typeof settings>} s */
    function text(s) {
      const plan = s.kind + '_Plan'; const part = s.kind + '_Bereich'; const [p, b] = [uuid(), uuid()]; const v = (/** @type {string} */ n, /** @type {string} */ x) => (x ? `<xplan:${n}>${x}</xplan:${n}>` : ''); const e = docs.escape;
      const facts = new Map([['name', v('name', e(s.name))], ['nummer', v('nummer', e(s.number))], ['gemeinde', v('gemeinde', v('XP_Gemeinde', v('ags', s.code) + v('gemeindeName', e(s.municipality))))], ['planArt', v('planArt', s.type)], ['bereich', `<xplan:bereich xlink:href="#${b}"/>`]]);
      const object = (/** @type {string} */ cls, /** @type {string} */ id, /** @type {string[]} */ list) => `  <gml:featureMember>\n    <xplan:${cls} gml:id="${id}">\n${list.filter(Boolean).map((x) => '      ' + x + '\n').join('')}    </xplan:${cls}>\n  </gml:featureMember>\n`;
      const base = `<?xml version="1.0" encoding="UTF-8"?>\n<xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/${s.version.replace('.', '/')}" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" gml:id="${uuid()}">\n`
        + object(plan, p, names.orderOf(plan, s.version).map((n) => facts.get(n) || '')) + object(part, b, [v('nummer', '0'), `<xplan:gehoertZuPlan xlink:href="#${p}"/>`]) + '</xplan:XPlanAuszug>\n';
      return s.boundary ? edit.change(base, [{ do: 'shape', id: p, geometry: s.boundary }], s.crs).text : base;
    }
    /** Make the plan as a dataset. @param {Parameters<typeof settings>[0]} input @returns {Promise<any>} the dataset's meta */
    async function create(input) {
      const s = settings(input); const importer = D.require('io/importers/detaljplan'); const bytes = docs.encode(text(s), 'utf-8'); const name = (s.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'plan') + '.gml'; const file = new File([/** @type {any} */ (bytes)], name, { type: 'application/gml+xml' });
      const r = await importer.read(file); r.plan.crs = s.crs; delete r.plan.anteckning; if (r.plan.slag === 'oversiktsplan') for (const row of r.rows) row.fil = name;
      return importer.createPlanDataset(r.plan, r.rows, s.name, { kind: 'new', fileName: name, format: 'xplan', planFormat: r.format, crs: s.crs, createdAt: new Date().toISOString() }, [{ name, kind: 'original', type: 'application/gml+xml', bytes }]);
    }
    return { VERSIONS, CRS, KINDS, DEFAULTS, typesOf, settings, text, create };
  });
})();
