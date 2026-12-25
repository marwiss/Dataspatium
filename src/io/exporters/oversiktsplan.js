// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Swedish comprehensive plan as a GeoJSON FeatureCollection in Lantmäteriet's exchange model Översiktsplan 2.0
 * (`application/vnd.lm.oversiktsplan.v2+json`, of the national specification 1.0), the form data/plan's fromOversiktsplanGeoJson
 * reads: one feature `oversiktsplan` with the plan's facts, its underlag and the sections of the text about the whole plan, one
 * `beslutOP` per decision (data/op-model decisionsTaken), and one `innehallOP` per content object with its type, planning event, its
 * sections, its external references and its geometry in SWEREF 99 (the plan's zone, else TM). A catalogue value has its identity in
 * Boverket's ÖP-katalogen and its group's (data/op-catalog writer).
 *
 * What the specification asks the uploading system to change is changed on the way out, never in the dataset, and said
 * (OP-JSON-032, -036, -060, -061 and -062); so is what the file lacks although the schema demands it. An area with neither day nor event of
 * its own has the plan's; one that does not say whether it is to be replaced is written as not. The documents' identity is the
 * producer's until the file is uploaded: Geodataplattformen gives them theirs then.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/oversiktsplan', ['data/datasets', 'data/plan', 'data/geo', 'data/op-model', 'io/exporters/detaljplan'], (datasets, plan, geo, model, dp) => {
    const MEDIA_TYPE = 'application/vnd.lm.oversiktsplan.v2+json';
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** True for a plan this exporter writes: a Swedish comprehensive one. @param {any} meta */
    const handles = (meta) => !!(meta && meta.kind === 'plan' && meta.plan && meta.plan.slag === 'oversiktsplan' && (!meta.plan.land || meta.plan.land === 'SE'));
    const factsOf = (r) => { try { const e = r.egenskaper ? JSON.parse(r.egenskaper) : {}; return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; } catch (_e) { return {}; } };
    const listOf = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);

    /** The plan's rows, sections and links. @param {string} id */
    async function read(id) {
      const { engine, columns } = await datasets.ensureOpen(id);
      const names = columns.map((c) => c.name);
      const rowsOf = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const rows = plan.fromRows(names, await rowsOf(`select ${names.map((n) => datasets.quoteIdent(n)).join(', ')} from data order by ${plan.orderOf(names)}`));
      const side = (await rowsOf("select name from sqlite_master where type = 'table' and name in ('_sections', '_section_links')")).length === 2;
      const types = new Map();
      if (side) for (const [a, d, typ] of await rowsOf('select avsnitt, dokument, typ from _sections')) { types.set(str(d) + '\u0000' + str(a), str(typ)); if (!types.has(str(a))) types.set(str(a), str(typ)); }
      const links = side ? (await rowsOf('select avsnitt, objektid, dokument, typ from _section_links order by rowid')).map(([a, o, d, typ]) => ({ avsnitt: str(a), objektid: plan.normId(o), dokument: str(d), typ: plan.sectionType(str(typ) || types.get(str(d) + '\u0000' + str(a)) || types.get(str(a)) || '') })) : [];
      return { rows, links };
    }

    /**
     * What a plan that was not digital from the start has in the file: its plan geometry as one object, and nothing else (OP-JSON-032).
     * What was drawn from the old map stays in the app and in the GeoPackage. @param {any[]} rows @param {Function} say @param {Function} lacks
     */
    function outlineOf(rows, say, lacks) {
      const whole = rows.filter((r) => str(r.tema) === 'plangeometri'); const rest = rows.filter((r) => str(r.tema) !== 'underlag').length - whole.length;
      if (rest) say('op.export.analogue.areas', { n: rest });
      const shapes = whole.map((r) => geo.parseGeometry(r.geometri)).filter((g) => g && /Polygon$/.test(g.type));
      if (!shapes.length) { lacks('plangeometri'); return []; }
      const facts = factsOf(whole[0]); delete facts.berorAnnatInnehall;
      const parts = shapes.flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates));
      return [Object.assign({}, whole[0], { egenskaper: JSON.stringify(facts), geometri: JSON.stringify(parts.length > 1 ? { type: 'MultiPolygon', coordinates: parts } : { type: 'Polygon', coordinates: parts[0] }) })];
    }

    /**
     * The plan in the exchange model, with what is to be said beside the file.
     * @param {string} id @returns {Promise<{data: any, missing: Array<{field: string, n: number}>, said: Array<{key: string, params: Record<string, any>}>}>}
     *   missing: the mandatory fields the plan cannot fill (n areas, 0 for the plan itself); said: what was changed on the way out
     */
    async function make(id) {
      const meta = await datasets.get(id);
      if (!handles(meta)) throw new Error(D.t('plan.op.export.err.kind'));
      const info = meta.plan || {};
      await D.ensure(['plan']);
      const opCatalog = D.require('data/op-catalog');
      const written = opCatalog.writer(await opCatalog.load(), opCatalog.startOf(info));
      const { rows, links } = await read(id);
      const now = new Date().toISOString();
      const planId = model.uuidOf(info.objektid) || model.stableId(id, info.objektid);
      const code = dp.systemOf(info);
      const missing = new Map(); const lacks = (field, area) => { const n = missing.get(field) || 0; missing.set(field, area ? n + 1 : n); };
      const said = []; const say = (key, params = {}) => said.push({ key, params });
      const unknown = new Set();
      const catalogued = (value, group) => { const v = written(value, group); if (!v.vardereferens) unknown.add(str(value)); return v; };

      // ---- documents ----
      let producers = false;
      const external = (e, avser) => {
        const own = str(e.producentensIdentitet) || str(e.identitet) || str(e.lank) || str(e.namn);
        if (own && !str(e.identitet)) producers = true;
        const time = model.timeOf(e.tidsstampel); if (!time) lacks('tidsstampel');
        return model.compact({ identitet: str(e.identitet) || own, producentensIdentitet: own, tidsstampel: time, avser: str(e.avser) || avser, namnrymd: model.uriOf(e.namnrymd), lank: model.uriOf(e.lank) });
      };
      const reference = (d, avser) => model.compact({ namn: model.labelOf(d), kortnamn: str(d.kortnamn), specifikReferens: str(d.specifikReferens), externReferens: external(d, avser) });
      const documents = new Map();
      const documentOf = (name) => {
        // A document only the app knows (its Word file) is named by its file and dated by the plan's last change.
        if (!documents.has(name)) documents.set(name, reference(Object.assign({ tidsstampel: str(meta.updatedAt) || now }, model.referenceTo(info, name) || { namn: name || str(info.namn) || meta.name, producentensIdentitet: name || planId }), 'Översiktsplan'));
        return documents.get(name);
      };
      const digital = info.digitaltUrsprung === true;
      let untyped = 0;
      /** The sections about an object ('' the whole plan), one dokumentavsnitt per document and type. @param {string} objektid */
      const sectionsOf = (objektid) => {
        const out = new Map();
        for (const l of links) {
          if (l.objektid !== objektid || !l.avsnitt) continue;
          if (!l.typ) { untyped++; continue; }
          const key = l.dokument + '\u0000' + l.typ;
          if (!out.has(key)) out.set(key, { avsnittstyp: catalogued(l.typ, 'Avsnittstyp'), avsnittsbokmarke: [], dokument: documentOf(l.dokument) });
          if (!out.get(key).avsnittsbokmarke.includes(l.avsnitt)) out.get(key).avsnittsbokmarke.push(l.avsnitt);
        }
        return Array.from(out.values());
      };
      const textless = info.digitaltUrsprung === false;

      // ---- the plan ----
      const status = str(info.status); const statusDay = model.dayOf(info.datumPlanhandelse);
      const p = { 'feature:typ': 'oversiktsplan', objektidentitet: planId, versionGiltigFran: now, kommunkod: str(info.kommunkod), kommunnamn: str(info.kommun), planhandelse: status ? catalogued(status, 'Planhändelse') : '', datumPlanhandelse: statusDay, datumPaborjat: model.dayOf(info.datumPaborjat), planensTitel: str(info.namn) || meta.name, digitaltUrsprung: info.digitaltUrsprung, digitaliseringsbeskrivning: str(info.digitaliseringsbeskrivning) };
      for (const k of ['kommunkod', 'kommunnamn', 'planhandelse', 'datumPlanhandelse', 'datumPaborjat', 'digitaltUrsprung']) if (p[k] === '' || p[k] === undefined || p[k] === null) lacks(k);
      const underlag = model.underlagOf(info);
      const kept = underlag.filter((u) => model.sentUnderlag(u.typ) && u.dokument.length);
      const dropped = Array.from(new Set(underlag.filter((u) => !model.sentUnderlag(u.typ)).map((u) => u.typ).filter(Boolean)));
      if (dropped.length) say('op.export.underlag', { types: dropped.join(', ') });
      if (!kept.length) lacks('underlag');
      const opProps = Object.assign(model.compact(p), model.compact({ underlag: kept.map((u) => ({ underlagstyp: catalogued(u.typ, 'Underlag'), underlag: u.dokument.map((d) => reference(d, u.typ)) })), dokument: textless ? [] : sectionsOf('') }));
      const planSections = links.some((l) => l.typ);
      const features = [{ type: 'Feature', geometry: null, properties: opProps }];

      // ---- the decisions, and the content ----
      const decisions = textless ? [] : model.decisionsTaken(info, planId); if (!textless && decisions.length < model.decisionsOf(info, planId).length) say('op.export.casenumber');
      if (textless && (planSections || model.decisionsOf(info, planId).length)) say('op.export.analogue');
      const decisionIds = new Map(decisions.map((d) => [str(d.id).toLowerCase(), model.idFor(planId, d.id)]));
      const areaDecisions = new Map();
      const content = []; const counted = { energy: 0, bare: 0, replaced: 0, exact: 0 };
      const sent = textless ? outlineOf(rows, say, lacks) : rows;
      sent.forEach((row, i) => {
        if (str(row.tema) === 'underlag') return;
        const facts = factsOf(row);
        const oid = model.idFor(planId, plan.normId(row.objektid)) || model.stableId(planId, 'rad', i);
        const grupp = plan.OP_CATEGORIES[row.tema] || str(row.tema);
        let typ = str(row.innehallstyp) || grupp;
        if (model.fold(typ) === model.fold(model.ENERGY)) { typ = model.TECHNICAL; counted.energy++; }
        const bare = model.bareType(typ);
        if (bare && (str(row.precisering) || str(row.kompletterande))) counted.bare++;
        const event = str(row.planhandelse) || status; const day = model.dayOf(row.planhandelse_datum) || statusDay;
        if (!event) lacks('planhandelse', true);
        if (!day) lacks('datumPlanhandelse', true);
        if (typeof facts.underErsattning !== 'boolean') counted.replaced++;
        if (facts.illustrativaGranser === false) counted.exact++;
        const complement = !bare && str(row.kompletterande) ? [written(row.kompletterande, 'Kompletterande mark- och vattenanvändning'), written(row.kompletterande)].find((v) => v.vardereferens) || catalogued(row.kompletterande) : '';
        const scale = Math.round(Number(str(facts.presentationsskala).replace(/^1\s*:/, '').replace(/\s/g, '')));
        const limit = str(facts.vertikalAvgransning).toLowerCase();
        const decision = decisionIds.get(plan.normId(row.beslut).toLowerCase()) || '';
        if (decision) areaDecisions.set(decision, (areaDecisions.get(decision) || []).concat(oid));
        const externs = listOf(facts.externReferens).map((e) => (e && typeof e === 'object' ? e : { namn: str(e) }));
        const ri = externs.length ? externs : str(facts.riksintresse) ? [{ identitet: str(facts.riksintresse) }] : [];
        // A riksintresse is one surface, line or point (OP-056): a collection of one, as the GeoPackage's layers have it, is that one.
        let g = geo.parseGeometry(row.geometri);
        if (g && /^riksintressen/.test(str(row.tema)) && /^Multi/.test(g.type) && g.coordinates.length === 1) g = { type: g.type.slice(5), coordinates: g.coordinates[0] };
        content.push({ type: 'Feature', geometry: null, properties: Object.assign(model.compact({
          'feature:typ': 'innehallOP', objektidentitet: oid, versionGiltigFran: model.timeOf(facts.versionGiltigFran) || now, oversiktsplan: planId, beslut: decision,
          innehallstyp: catalogued(typ, grupp), kompletterandeInnehallstyp: complement, planhandelse: event ? catalogued(event, 'Planhändelse') : '', datumPlanhandelse: day, datumPaborjat: model.dayOf(facts.datumPaborjat),
          anvandningsstatus: str(row.anvandningsstatus), namn: str(row.namn), precisering: bare ? '' : str(row.precisering), utbyggnadsordning: str(row.utbyggnadsordning),
          sambandsniva: listOf(facts.sambandsniva).filter((v) => str(v)).map((v) => catalogued(v, 'Sambandsnivå')), presentationsskala: scale > 0 ? scale : '', vertikalAvgransning: ['nedåt', 'uppåt'].includes(limit) ? limit : '',
          berorAnnatInnehall: listOf(facts.berorAnnatInnehall).map((v) => model.idFor(planId, plan.normId(v))).filter(Boolean), externReferens: ri.map((e) => external(e, 'Riksintresse')), dokument: textless ? [] : sectionsOf(plan.normId(row.objektid)),
          geometri: g && dp.GEOMETRY_TYPES[g.type] ? { typ: dp.GEOMETRY_TYPES[g.type], position: dp.projected(g, code), koordinatsystemPlan: 'EPSG:' + code, dimension: 2 } : '',
        }), { underErsattning: facts.underErsattning === true, illustrativaGranser: true }) });
      });
      const known = new Set(content.map((f) => f.properties.objektidentitet));
      for (const d of decisions) {
        const did = decisionIds.get(str(d.id).toLowerCase());
        const areas = (areaDecisions.get(did) || []).length ? areaDecisions.get(did) : (d.paverkar || []).map((x) => model.idFor(planId, plan.normId(x.identitet))).filter((x) => known.has(x));
        const affects = d.own || !areas.length ? [{ identitet: planId, objekttyp: 'oversiktsplan' }] : areas.map((identitet) => ({ identitet, objekttyp: 'innehallOP' }));
        if (d.own) opProps.beslut = did;
        const events = (d.handelse || []).map((e) => ({ handelsetyp: model.eventOf(e.handelsetyp), datum: model.dayOf(e.datum) })).filter((e) => e.handelsetyp && e.datum);
        const body = model.compact({ organisationsnamn: str(d.organisation), organisationsnummer: str(d.orgnr) });
        if (!Object.keys(body).length) lacks('beslutandeOrganisation');
        if (!str(d.diarienummer)) lacks('diarienummer');
        if (!events.length) lacks('handelse');
        features.push({ type: 'Feature', geometry: null, properties: Object.assign(model.compact({
          'feature:typ': 'beslutOP', objektidentitet: did, versionGiltigFran: model.timeOf(d.versionGiltigFran) || now, beslutandeInstans: model.fold(d.instans) === model.COUNCIL ? model.COUNCIL : '', diarienummer: str(d.diarienummer), handelse: events, paverkar: affects,
          rubrik: str(d.rubrik), innehall: str(d.innehall), beslutsdokument: (d.dokument || []).map((x) => reference(x, 'Beslut')), underlagsmaterial: (d.underlagsmaterial || []).map((x) => reference(x, 'Underlag')), arkividentitet: str(d.arkividentitet),
        }), Object.keys(body).length ? { beslutandeOrganisation: body } : {}) });
      }
      if (counted.energy) say('op.export.energy', { n: counted.energy });
      if (counted.bare) say('op.export.bare', { n: counted.bare });
      if (counted.exact) say('op.export.exact', { n: counted.exact });
      if (counted.replaced) say('op.export.replaced', { n: counted.replaced });
      if (untyped && !textless) say('op.export.untyped', { n: untyped });
      if (unknown.size) say('op.export.unknown', { values: Array.from(unknown).slice(0, 5).join(', ') });
      if (producers || documents.size) say('op.export.identity');
      return { data: { type: 'FeatureCollection', 'feature:mediatyp': MEDIA_TYPE, features: features.concat(content) }, missing: Array.from(missing, ([field, n]) => ({ field, n })), said };
    }
    /** The plan in the exchange model. @param {string} id @returns {Promise<any>} */
    const build = async (id) => (await make(id)).data;
    /** What a file says beside itself: what it lacks first, then what was changed on the way out. @param {{missing: any[], said: any[]}} made @returns {string} */
    function noteOf(made) {
      const lacking = made.missing.map((m) => (m.n ? D.t('op.export.missing.areas', { field: D.t('op.export.field.' + m.field), n: m.n }) : D.t('op.export.field.' + m.field)));
      return (lacking.length ? [D.t('op.export.missing', { fields: lacking.join(', ') })] : []).concat(made.said.map((s) => D.t(s.key, s.params))).join(' ');
    }
    /** The plan as a .geojson file with what is to be said beside it. @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function toFile(id) {
      const made = await make(id);
      return { blob: new Blob([JSON.stringify(made.data, null, 1)], { type: 'application/geo+json' }), note: noteOf(made) };
    }
    return { MEDIA_TYPE, handles, make, build, noteOf, toFile };
  });
})();
