// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A new, empty digital comprehensive plan (B-78): a plan dataset (kind plan, slag oversiktsplan) with the columns of Boverket's
 * ÖP model as data/plan-delivery reads it (plan.OP_COLUMNS), the empty side tables `_sections` and `_section_links`, and
 * `_meta.plan` with a new objektidentitet, the name, the municipality, the coordinate system (SWEREF 99 TM or a local SWEREF 99
 * zone) and the description the AI builds from. With a Swedish municipality chosen the plan may get the municipality's boundary
 * as its plan geometry (tema plangeometri), from the boundaries that ship with the app (data/boundaries, SCB's under CC0), so
 * that the map has its extent; nothing is fetched. The plan view, its edit mode, the AI panel and the delivery export take it as
 * they take a delivered plan. A new detailed plan (createDetailed) is made here too, empty, to be drawn in the plan view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-new', ['data/plan', 'data/plan-edit', 'data/plan-delivery', 'data/dataset-files', 'data/geo', 'data/boundaries', 'data/plan-exchange'], (plan, planEdit, delivery, dsFiles, geo, boundaries, exchange) => {
    /** The coordinate systems offered: SWEREF 99 TM (the default, and the delivery's) and the twelve local zones. */
    const CRS = [3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018];
    const DEFAULT_CRS = 3006;
    /** The most characters of the description kept with the plan. */
    const MAX_DESCRIPTION = 8000;
    /**
     * The local zone each municipality uses, by Lantmäteriet's map of the zones in the municipalities (HMK-Geodetisk infrastruktur 2021,
     * figure 20, and the page on the projections of SWEREF 99, read 2026-12-23; P-1449). Every colour was compared with the borders the app ships.
     * The handbook says that local deviations occur, so what is made of it is a proposal. A county whole ('12'), or the last two figures of the
     * codes of its municipalities ('17:15,37').
     */
    const ZONE_AREAS = Object.freeze({
      3007: '13:82,83,84 14:01,02,07,15,19,21,27,30,35,38,39,40,41,60,61,62,63,80,81,82,84,85,86,87,88,89,92 17:30,65,84',
      3008: '06:17,42,43,62,65,80,83 07:65,67,81 12 13:15,80,81 14:42,43,44,45,46,47,52,65,66,70,71,72,73,90,91,93,94,95,96,97,98,99 17:15,37,60,61,62,63,64,66,80,81,82,83,85 20:21,23,39',
      3009: '05:09,12,13,60,80,83,84,86 06:04,82,84,85,86,87 07:60,61,63,64,80 08:62 10 18 20:26,29,31,34,61,62,85',
      3010: '03:19,31,81 04:28,61,80,81,82,83,84,86 05:61,62,63,81,82 08:21,34,40,60,61,80,81,82,83,84,85 19 20:84 21',
      3011: '01 03:05,30,60,80,82 04:88',
      3012: '23:09,21,26,61,80',
      3013: '20:80,81,82,83 22:60 23:03,05,13 24:21,25,62',
      3014: '22:62,80,81,82,83 24:22,63 25:06',
      3015: '09 22:84 24:03,17,18,81 25:05',
      3016: '24:01,04,09,60,80,82 25:10,23,84',
      3017: '25:60,80,81,82',
      3018: '25:13,14,18,21,83',
    });
    /** The zone proposed for a municipality, or null when its code is not one of Sweden's. @param {string} code @returns {number|null} */
    function zoneOf(code) {
      const s = String(code || ''); if (!/^\d{4}$/.test(s)) return null;
      for (const [zone, areas] of Object.entries(ZONE_AREAS)) for (const area of areas.split(' ')) { const [county, own] = area.split(':'); if (county === s.slice(0, 2) && (!own || own.split(',').includes(s.slice(2)))) return Number(zone); }
      return null;
    }
    const clean = (v, max = 255) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

    /**
     * Sweden's municipalities as the app ships them: name and code, by name.
     * @returns {Promise<Array<{name: string, code: string}>>}
     */
    async function municipalities() {
      const list = await boundaries.features('kommuner');
      return list.map((f) => ({ name: String(f.name), code: String(f.code) })).filter((m) => m.name && m.code).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    }

    /**
     * The settings of a new plan with the defaults filled in, or an error the person can act on.
     * @param {{name?: string, kommun?: string, kommunkod?: string, crs?: string|number, boundary?: boolean, description?: string}} input
     * @returns {{name: string, kommun: string, kommunkod: string, crs: string, boundary: boolean, description: string}}
     */
    function settings(input = {}) {
      const code = input.crs === undefined || input.crs === null || input.crs === '' ? DEFAULT_CRS : geo.crsCode(input.crs);
      if (!code || !CRS.includes(code)) throw new Error(D.t('newplan.err.crs', { crs: String(input.crs) }));
      const kommun = clean(input.kommun);
      const kommunkod = clean(input.kommunkod, 8);
      if (kommunkod && !/^\d{4}$/.test(kommunkod)) throw new Error(D.t('newplan.err.code', { code: kommunkod }));
      const description = String(input.description || '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_DESCRIPTION);
      return {
        name: clean(input.name) || (kommun ? D.t('newplan.default.name.kommun', { kommun }) : D.t('newplan.default.name')),
        kommun, kommunkod, crs: 'EPSG:' + code, boundary: input.boundary !== false && !!kommunkod, description,
      };
    }

    /** The municipality's boundary as the plan's plan geometry, or null when the app has none for the code. */
    async function boundaryRow(s) {
      const hit = (await boundaries.features('kommuner')).find((f) => String(f.code) === s.kommunkod);
      if (!hit || !hit.geometry) return null;
      const g = planEdit.checkGeometry(hit.geometry);
      return { objektid: planEdit.newId(), tema: 'plangeometri', innehallstyp: plan.OP_CATEGORIES.plangeometri, namn: s.kommun || String(hit.name || ''), geometrityp: g.type, geometri: JSON.stringify(g), egenskaper: planEdit.NEW_AREA_FACTS, lager: '', fil: '', ordning: 0 };
    }

    /**
     * Make a new, empty comprehensive plan as a dataset. Asks nothing and fetches nothing.
     * @param {Parameters<typeof settings>[0]} input
     * @returns {Promise<any>} the dataset's meta
     */
    async function create(input) {
      const s = settings(input);
      // The municipality's name from the code when only the code is given.
      if (s.kommunkod && !s.kommun) { const m = (await municipalities()).find((x) => x.code === s.kommunkod); if (m) { s.kommun = m.name; if (!clean(input.name)) s.name = D.t('newplan.default.name.kommun', { kommun: m.name }); } }
      const rows = [];
      if (s.boundary) { const row = await boundaryRow(s); if (row) rows.push(row); }
      const antal = {};
      for (const r of rows) antal[r.tema] = (antal[r.tema] || 0) + 1;
      const info = {
        slag: 'oversiktsplan', objektid: planEdit.newId(), namn: s.name, kommun: s.kommun, kommunkod: s.kommunkod, status: '', datumPaborjat: D.require('ui/i18n').formatDate(),
        digitaltUrsprung: true, format: 'oversiktsplan-ny', crs: s.crs, beskrivning: s.description, antal, lager: [],
      };
      return dsFiles.createDataset({
        name: s.name, kind: 'plan', columns: plan.OP_COLUMNS, rows: plan.toRows(rows, plan.OP_COLUMNS),
        source: { kind: 'new', format: 'oversiktsplan', crs: s.crs, createdAt: new Date().toISOString() },
        description: D.t('newplan.description', { crs: geo.crsText(s.crs) }),
        tables: [{ name: delivery.SECTIONS, columns: delivery.SECTION_COLUMNS, rows: [], index: ['avsnitt'] }, { name: delivery.LINKS, columns: delivery.LINK_COLUMNS, rows: [], index: ['avsnitt', 'objektid'] }],
        meta: { plan: info },
      });
    }

    /**
     * The settings of a new detailed plan with the defaults filled in, or an error the person can act on.
     * @param {{name?: string, beteckning?: string, kommun?: string, kommunkod?: string, crs?: string|number, syfte?: string, kind?: string, typ?: string, datumAntagande?: string, datumLagakraft?: string}} input `kind` 'older' for a plan in force that is digitised, with its type and its own days
     * @returns {any}
     */
    function detailedSettings(input = {}) {
      const code = input.crs === undefined || input.crs === null || input.crs === '' ? DEFAULT_CRS : geo.crsCode(input.crs);
      if (!code || !CRS.includes(code)) throw new Error(D.t('newplan.err.crs', { crs: String(input.crs) }));
      const kommunkod = clean(input.kommunkod, 8);
      if (kommunkod && !/^\d{4}$/.test(kommunkod)) throw new Error(D.t('newplan.err.code', { code: kommunkod }));
      const older = input.kind === 'older'; const days = {};
      if (older) for (const key of ['datumAntagande', 'datumLagakraft']) {
        const day = clean(input[key], 10); if (!day) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) throw new Error(D.t('newdetailplan.err.day', { day }));
        days[key] = day;
      }
      if (older && input.typ && !exchange.PLAN_TYPES.includes(String(input.typ))) throw new Error('newdetailplan: typ');
      return { older: older ? Object.assign({ typ: String(input.typ || 'detaljplan') }, days) : null, name: clean(input.name) || D.t('newdetailplan.default.name'), beteckning: clean(input.beteckning, 64), kommun: clean(input.kommun), kommunkod, crs: 'EPSG:' + code, syfte: String(input.syfte || '').replace(/\s+/g, ' ').trim().slice(0, 2000) };
    }
    /**
     * Make a new, empty detailed plan as a dataset (PLAN 12 e): kind plan, slag detaljplan, the columns a detailed plan is read
     * into (plan.DP_COLUMNS) and `_meta.plan` as data/plan's fromDetaljplan gives it (a new objektidentitet, designation, name,
     * purpose, municipality, type, the day it was begun and the coordinate system). The plan boundary, the uses and the property
     * areas are drawn in the plan view (ui/bearbeta/plan-edit) with provisions from Boverket's catalogue; the plan is exported as
     * the national specification's GeoJSON (io/exporters/detaljplan), which the app reads back the same. Asks nothing, fetches nothing.
     * `rows` the plan's first objects, when it is made from something (data/plan-proposal); else it starts empty.
     * @param {Parameters<typeof detailedSettings>[0]} input @param {any[]} [rows] row objects in plan.DP_COLUMNS
     * @returns {Promise<any>} the dataset's meta
     */
    async function createDetailed(input, rows = []) {
      const s = detailedSettings(input);
      if (s.kommunkod && !s.kommun) { const m = (await municipalities()).find((x) => x.code === s.kommunkod); if (m) s.kommun = m.name; }
      const today = D.require('ui/i18n').formatDate();
      /** @type {Record<string, any>} */
      const info = {
        slag: 'detaljplan', objektid: planEdit.newId(), beteckning: s.beteckning, namn: s.name, syfte: s.syfte, kommun: s.kommun, kommunkod: s.kommunkod, status: 'påbörjad', typ: 'detaljplan',
        datumPaborjat: today, datumStatusforandring: today, format: 'detaljplan-ny', crs: s.crs, hojdsystem: 'EPSG:5613', antal: {},
      };
      if (s.older) {
        // An older plan digitised (P-1056) has been in force since its own day, and nothing in it was begun today. The plans from
        // before 1987 have no genomförandetid: -1 from the day of legal force, as Lantmäteriet advises.
        const o = s.older; delete info.datumPaborjat; delete info.datumStatusforandring;
        Object.assign(info, { status: 'laga kraft', typ: o.typ, hojdsystem: '', lagesbestamning: { metod: 'skannad' } }, o.datumAntagande ? { datumAntagande: o.datumAntagande } : {},
          o.datumLagakraft ? { datumLagakraft: o.datumLagakraft, datumStatusforandring: o.datumLagakraft } : {}, o.typ !== 'detaljplan' ? { genomforandetid: '-1' } : {}, o.typ !== 'detaljplan' && o.datumLagakraft ? { genomforandetidStartar: o.datumLagakraft } : {});
      }
      return dsFiles.createDataset({
        name: s.name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows, plan.DP_COLUMNS),
        source: { kind: 'new', format: 'detaljplan', crs: s.crs, createdAt: new Date().toISOString() },
        description: D.t('newdetailplan.description', { crs: geo.crsText(s.crs) }),
        meta: { plan: info },
      });
    }

    return { CRS, DEFAULT_CRS, MAX_DESCRIPTION, zoneOf, municipalities, settings, create, detailedSettings, createDetailed };
  });
})();
