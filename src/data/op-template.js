// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tables of a comprehensive plan's GIS database as Boverket's database model 1.0 (2026-12-16) has them: which there are, and their
 * columns with their types. Boverket's GIS projects expect every table to be there, the empty ones too, so a delivery has them all
 * (io/exporters/plan-delivery). It is told here in the app's own words (only Boverket's project for QGIS is a copy, data/op-qgis), and the
 * code lists are written from the ÖP-katalogen the app carries (data/op-catalog, CC0).
 *
 * What the model has that the app's rows do not say in the same way: an area is a MultiPolygon and a line a MultiLineString
 * (`several`/`single`), and a day is the first moment of it (`moment`/`dayIn`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-template', ['data/op-model', 'data/op-catalog'], (model, catalog) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const VERSION = '1.0';
    const ID = 'text(38)'; const TEXT = 'text(2147483647)'; const SHORT = 'text(255)'; const PLAIN = 'text'; const TIME = 'datetime'; const FLAG = 'smallint';
    /** The themes whose content has a table per kind of geometry; the area and the plan's boundary have one each. */
    const THEMES = Object.freeze(['avvikelsefranregionplan', 'bostadsforsorjning', 'klimatrelateradrisk', 'konsekvenser', 'lansstyrelsensinvandning', 'lis', 'malplanprogram', 'markochvattenanvandning', 'mellankommunalaochregionalaintressen', 'miljokvalitetsnormer',
      'ovrigaforhallandeavvasentligbetydelse', 'riksintressen', 'riksintressenop', 'sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden', 'utvecklingsinriktning']);
    const KINDS = Object.freeze([['line', 'MULTILINESTRING'], ['point', 'POINT'], ['polygon', 'MULTIPOLYGON']]);
    const USE = ['markochvattenanvandning', 'utvecklingsinriktning'];
    /** The columns of a content table, by its theme. @param {string} theme @returns {Array<{name: string, sql: string}>} */
    function contentColumns(theme) {
      const area = theme === 'omrade'; const edge = theme === 'plangeometri';
      return /** @type {any[]} */ ([
        ['objektidentitet', ID], !edge && ['vertikal_avgransning', TEXT], USE.includes(theme) && ['anvandningsstatus', TEXT], !area && !edge && ['kompletterandeInnehallstyp', TEXT], ['namn', TEXT], USE.includes(theme) && ['utbyggnadsordning', TEXT],
        ['innehallstyp_varde', TEXT], !area && ['precisering', TEXT], ['versiongiltigfran', TIME], ['beslut', ID], ['planhandelse_varde', TEXT], ['under_ersattning', FLAG], ['datum_paborjat', TIME], ['illustrativa_granser', FLAG],
        ['riksintressen', 'riksintressenop'].includes(theme) && ['objektidentitet_ri', ID], theme === 'riksintressen' && ['hamtatdatum', TIME], ['mellankommunalaochregionalaintressen', 'utvecklingsinriktning'].includes(theme) && ['sambandsniva_varde', TEXT],
        ['presentationsskala', 'float'], ['planhandelse_datum', TIME], ['oversiktsplan', ID],
      ].filter(Boolean)).map(([name, sql]) => ({ name, sql }));
    }
    /** Every content table, with its kind of geometry and columns. @returns {Array<{table: string, theme: string, geometryType: string, columns: Array<{name: string, sql: string}>}>} */
    const contentTables = () => THEMES.flatMap((theme) => KINDS.map(([kind, geometryType]) => ({ table: `innehall_op_${theme}_${kind}`, theme, geometryType, columns: contentColumns(theme) })))
      .concat(['omrade', 'plangeometri'].map((theme) => ({ table: 'innehall_op_' + theme, theme, geometryType: 'MULTIPOLYGON', columns: contentColumns(theme) })));

    const cols = (...list) => list.map(([name, sql]) => ({ name, sql }));
    /** The tables without geometry: the name of the key (none for the documents, which their own id tells apart) and the columns. */
    const ATTRIBUTES = Object.freeze({
      oversiktsplan: { key: 'OBJECTID', columns: cols(['objektidentitet', ID], ['versiongiltigfran', TIME], ['beslut', SHORT], ['kommunkod', SHORT], ['planhandelse_varde', SHORT], ['datum_paborjat', TIME], ['planens_titel', SHORT], ['digitalt_ursprung', SHORT], ['digitaliseringsbeskrivning', SHORT], ['kommunnamn', SHORT], ['planhandelse_datum', TIME]) },
      beslut_op: { key: 'OBJECTID', columns: cols(['objektidentitet', ID], ['versiongiltigfran', TIME], ['beslutande_organisation_namn', PLAIN], ['beslutande_organisation_nummer', PLAIN], ['beslutande_instans', PLAIN], ['diarienummer', PLAIN]) },
      beslut_op_handelse: { key: 'OBJECTID', columns: cols(['beslut_op_id', ID], ['handelsetyp', PLAIN], ['datum', 'date']) },
      beslut_op_dokumentreferens: { key: 'OBJECTID', columns: cols(['beslut_op_id', ID], ['dokumentreferens_id', ID]) },
      oversiktsplan_underlag: { key: 'fid', columns: cols(['underlag_id', ID], ['underlagstyp_varde', TEXT]) },
      oversiktsplan_underlag_underlag: { key: 'OBJECTID', columns: cols(['underlag_id', ID], ['dokumentreferens_id', ID]) },
      dokumentavsnitt: { key: 'fid', columns: cols(['avsnittstyp_varde', TEXT], ['avsnittsbokmarke_id', TEXT], ['dokumentreferens_id', TEXT], ['dokument_id', TEXT], ['objektidentitet', TEXT]) },
      'avsnittsbokmärke': { key: 'OBJECTID', columns: cols(['avsnittsbokmarke_id', TEXT], ['avsnittsbokmarke_text', TEXT]) },
      dokumentreferens_op: { key: null, columns: cols(['namn', PLAIN], ['kortnamn', PLAIN], ['datumangivelse', PLAIN], ['specifik_referens', PLAIN], ['dokumentreferens_id', ID], ['referens_id', ID], ['lank', PLAIN], ['identitet', PLAIN], ['namespace', PLAIN], ['producentens_identitet', ID], ['tidsstampel', TIME], ['avser', PLAIN]) },
      innehall_op_beror_annat_innehall: { key: 'fid', columns: cols(['objektidentitet', 'text(38) not null'], ['beror_objektidentitet', 'text(38) not null']) },
      innehall_op_extern_referens_ri: { key: 'fid', columns: cols(['extern_referens_ri_id', 'text(38) not null'], ['objektidentitet', 'text(38) not null'], ['dokumentreferens_id', 'text(38) not null']) },
    });

    /**
     * The code lists: [table, the catalogue's group, what it lists, the key, and the column of the value when it is not
     * `innehallstyp_varde`]. It lists the names under the group (false), the group's own name (true; 'self' says the group beside it too), or the
     * names under another group (its identity: the catalogue has the national interests under the municipality's view of them only).
     */
    const LOOKUPS = /** @type {Array<[string, string, boolean | string, string, string?]>} */ ([
      ['avsnittstyp_varde_lookup', 'a99d8853-1ad0-4406-be82-0d9975fb598e', false, 'OBJECTID'], ['planhandelse_lookup', '68ac20f6-636d-4670-a526-61099b91596d', false, 'fid', 'planhandelse_varde'],
      ['sambandsniva_lookup', 'eece0c7c-f216-414e-af3e-9dfb0c3991e5', false, 'fid', 'sambandsniva_varde'], ['underlagstyp_lookup', '52f1909b-4223-40bb-b974-9569ea6f0ad0', false, 'fid', 'underlagstyp_varde'],
      ['innehall_op_avvikelsefranregionplan_lookup', '497bbb17-922f-48a6-976e-f5f0a1e24cc8', true, 'fid'], ['innehall_op_bostadsforsorjning_lookup', '50555d77-4b72-43b2-bb0a-fee187385b60', true, 'fid'],
      ['innehall_op_klimatrelateradrisk_lookup', '2c944baa-28be-4a8b-80f8-99721744c0d9', false, 'fid'], ['innehall_op_kompletterandemarkochvattenanvandning_lookup', '41c782fd-69c7-43db-9822-fd367b695dd8', false, 'fid'],
      ['innehall_op_kompletterandeutvecklingsinriktning_lookup', '18a5af9e-9d90-486d-a621-655beef034d5', false, 'fid'], ['innehall_op_konsekvenser_lookup', 'd1f8ac99-dd45-4e65-a406-006bc8b04a17', false, 'fid'],
      ['innehall_op_lansstyrelsensinvandning_lookup', '91298fed-3299-4990-a266-5db7e5445fb2', false, 'fid'], ['innehall_op_lis_lookup', 'da6b4e5d-ff29-4536-8140-a7be447059e7', true, 'fid'],
      ['innehall_op_malplanprogram_lookup', 'fe828f02-26f7-44a7-ab00-a73c3c9c4ab0', false, 'fid'], ['innehall_op_markochvattenanvandning_lookup', '70f1021e-cf01-4537-b5b2-715986f16259', false, 'fid'],
      ['innehall_op_mellankommunalaochregionalaintressen_lookup', 'f69f9a70-19fd-4986-801b-f18591b918c5', true, 'fid'], ['innehall_op_miljokvalitetsnormer_lookup', 'c53e59bd-bca0-4c3e-9614-4b9d84af1478', false, 'OBJECTID'],
      ['innehall_op_omrade_lookup', '7006260b-64a1-467a-9a8b-5d2f660ac013', true, 'OBJECTID'], ['innehall_op_ovrigaforhallandeavvasentligbetydelse_lookup', '533188e8-0d2a-4153-a039-96c224772733', 'self', 'fid'],
      ['innehall_op_plangeometri_lookup', 'aa96e31c-3a39-40d7-9b9f-fb85521884ae', true, 'OBJECTID'], ['innehall_op_riksintressen_lookup', '35e24b7b-8c67-40ff-8986-80569e22e222', 'fb7c5fbd-93ae-421d-a744-30f1aacabfb1', 'fid'],
      ['innehall_op_riksintressenop_lookup', 'fb7c5fbd-93ae-421d-a744-30f1aacabfb1', false, 'fid'], ['innehall_op_sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden_lookup', '83aeb454-e3b9-402f-a037-66e662081e7c', true, 'OBJECTID'],
      ['innehall_op_utvecklingsinriktning_lookup', '18a5af9e-9d90-486d-a621-655beef034d5', true, 'fid'],
    ]);
    const braced = (id) => `{${str(id).toUpperCase()}}`;
    /** The code lists in the newest version of the catalogue, as the model's tables, each value with its identity. @returns {Promise<any[]>} */
    async function lookups() {
      const cat = await catalog.load(); const at = cat.versions.length - 1; const version = cat.versions[at].version;
      const nameOf = (r) => str(r.names[at]);
      return LOOKUPS.map(([table, group, lists, key, value]) => {
        const alone = lists === true; const self = alone || lists === 'self'; const under = lists === false || self ? group : lists;
        const own = cat.rows.find((r) => r.uuid === group); const list = (self ? [own] : cat.rows.filter((r) => r.parent === under)).filter((r) => r && nameOf(r));
        list.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'sv'));
        return { table, key, columns: cols([value || 'innehallstyp_varde', TEXT], ['vardereferens', ID], ['version_opkatalogen', SHORT]).concat(alone ? [] : cols(['grupp_varde', SHORT], ['gruppreferens', ID])),
          rows: list.map((r) => [nameOf(r), braced(r.uuid), version].concat(alone ? [] : [own ? nameOf(own) : '', braced(group)])) };
      });
    }

    // ---- values ---------------------------------------------------------------------------------------------------------------
    /** A geometry as the model's tables have it: a polygon or line as a Multi of one, all else as it is. @param {any} g */
    const several = (g) => (g && (g.type === 'Polygon' || g.type === 'LineString') ? { type: 'Multi' + g.type, coordinates: [g.coordinates] } : g);
    /** A Multi of one part as that part, which is what it was in the app. @param {any} g */
    const single = (g) => (g && /^Multi/.test(str(g.type)) && Array.isArray(g.coordinates) && g.coordinates.length === 1 ? { type: g.type.slice(5), coordinates: g.coordinates[0] } : g);
    /** A day or a time as a GeoPackage's DATETIME (UTC, with fractions of a second); what is neither stays as it is. @param {any} v */
    const moment = (v) => { const t = model.timeOf(v); return t ? new Date(t).toISOString() : str(v); };
    /** A DATETIME as the app keeps a time: without the empty fraction. @param {any} v */
    const timeIn = (v) => str(v).replace(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.0+(?=Z|[+-]\d|$)/, '$1');
    const SWEDISH = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' });
    /**
     * The day a DATETIME stands for: the day in Sweden when it says its zone, since a program may have written Swedish midnight in UTC (22 or
     * 23 o'clock the day before), else the day it begins with. What is no day stays as it is. @param {any} v
     */
    function dayIn(v) {
      const s = str(v); const day = model.dayOf(s);
      if (!day || !/T.*(Z|[+-]\d{2}:?\d{2})$/i.test(s)) return day || s;
      const t = new Date(s); return Number.isNaN(t.getTime()) ? day : SWEDISH.format(t);
    }

    return { VERSION, THEMES, ATTRIBUTES, contentTables, lookups, several, single, moment, timeIn, dayIn };
  });
})();
