// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's logbook (P-1093, B-260): what the owner is handed of what the building is made of. What it holds follows three
 * sources. Boverket's guidance on logbooks (2026-11-16): the building products and materials, above all where there are hazardous
 * substances, and what tells which of them can be reused and how they are taken down. Boverket's proposal for a rule (rapport
 * 2018:22, 6–7 §§; never made law): per product its code, name, description, manufacturer, day of entry, quantity and place, with
 * safety data sheets and declarations of performance. The Energy Performance of Buildings Directive (EU) 2024/1275, Article 2(41): a
 * common repository for the building's data, with its energy performance certificate, renovation passport, smart readiness indicator
 * and life-cycle GWP. The directive only defines the logbook: it requires none and lists no contents (P-1861). Everything is read from the model (analysis/inventory, analysis/climate-declaration, analysis/service-life), its
 * control plan and the datasets chosen; what is not there is said (`missing`) and never guessed.
 * `gather` reads a model dataset; `build`, `texts` and `tables` are pure, for the tests.
 * Two days are told apart (P-1163). The day of entry is when the product was first put in the logbook (rapport 2018:22, 5.4): an event
 * of the model's own diary, LOGBOOKENTRY, assigned to the product's elements (P-1999; `entries` makes those not written yet). A day the model
 * lacks comes from the earlier logbook (`dataOf`, a JSON file in the container), else from the browser, where days were kept before, and is marked.
 * What else the logbook is made of are its parts (analysis/logbook-parts). The day of installation is the model's: InstallationDate in
 * IFC 4.3's Pset_InstallationOccurrence or Pset_ConstructionOccurence. `compare` says what differs from the earlier logbook (P-1164).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook', ['data/datasets', 'analysis/inventory', 'analysis/climate', 'analysis/climate-declaration', 'analysis/service-life', 'analysis/schedule', 'platform/storage/idb', 'ui/i18n', 'data/model', 'data/log-events', 'analysis/logbook-parts'], (datasets, inventory, climate, declaration, serviceLife, schedule, idb, i18n, models, logEvents, logParts) => {
    const t = i18n.t;
    /** Not building products, though they stand among the model's elements. */
    const NONE = new Set(['IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE', 'IFCVIRTUALELEMENT', 'IFCANNOTATION', 'IFCGRID']);
    const MAKER = 'Pset_ManufacturerTypeInformation';
    /** IFC 4.3's own references from a product to its documents, and the kind each is. */
    const REFERENCES = { SafetyDocument: 'safety', PerformanceCertificate: 'performance', OperationalDocument: 'operation' };
    const word = (w) => new RegExp(`(?:^|[^\\p{L}])(?:${w})(?![\\p{L}])`, 'iu');
    /** What a document is, by its name, number or description in Swedish or English; the first that fits. @type {Array<[string, RegExp]>} */
    const KINDS = [
      ['safety', word('säkerhetsdatablad|safety data ?sheets?|sds|msds')], ['performance', word('prestandadeklaration(?:er)?|declarations? of performance|dop')],
      ['content', word('byggvarudeklaration(?:er)?|innehållsdeklaration(?:er)?|e?bvd|building product declarations?')], ['epd', word('miljö(?:varu|produkt)?deklaration(?:er)?|environmental product declarations?|epd')],
      ['energy', word('energideklaration(?:er)?|energicertifikat|energy performance certificates?|epc')], ['passport', word('(?:byggnads)?renoveringspass(?:et)?|energirenoveringsplan(?:er|en)?|renovation passports?')],
      ['readiness', word('smarthetsindikator|indikator(?:er)? för smarthetsberedskap|smart readiness indicators?')], ['climate', word('klimatdeklaration(?:er)?|climate declarations?')],
      // GWP alone does not say over which part of the life cycle.
      ['lifecycle', word('livscykel-?gwp|life-?cycle (?:gwp|global warming potential)|whole life carbon|(?:gwp|klimatpåverkan|global uppvärmningspotential) (?:över|under) hela livscykeln')],
      ['operation', word('\\p{L}*(?:skötsel|underhåll)\\p{L}*|driftinstruktion(?:er)?|bruksanvisning(?:ar)?|operation|maintenance|manuals?')],
    ];
    /** IFC 4.3's two sets with the day an element was installed; the second is spelt as the standard spells it. */
    const INSTALLED = ['Pset_InstallationOccurrence', 'Pset_ConstructionOccurence'];
    const FORMAT = 'dataspatium-logbook/2'; const FORMATS = [FORMAT, 'dataspatium-logbook/1'];
    /** The diary's event that says that products were entered in the logbook, and the most elements entered at once. */ const ENTRY = 'LOGBOOKENTRY'; const MOST_ENTERED = 50000;
    /** What the directive's definition names, which a model does not hold: a document has to. */
    const DIRECTIVE = ['energy', 'passport', 'readiness', 'climate', 'lifecycle'];
    /** Words in a set's or a property's name that say something of reuse or of how a product is taken down. */
    const REUSE = ['reus', 're-use', 'återbruk', 'Återbruk', 'demont', 'disassembl', 'dismantl', 'gjenbruk', 'genbrug', 'ombruk'];
    const KEY = 'logbook.';
    /** So much of a document's text says what it is. */
    const BEGINS = 200;
    const MOST_BYTES = 200 * 1024 * 1024;

    /** @param {string} text */
    const documentKind = (text) => (KINDS.find(([, re]) => re.test(String(text || '').replace(/_/g, ' '))) || ['other'])[0];
    /** Both, for a document named after a climate declaration and a life-cycle GWP; the one must not hide that the other is missing (P-1929). @param {string} name */
    const bothIn = (name) => { const k = KINDS.filter(([c, re]) => (c === 'climate' || c === 'lifecycle') && re.test(String(name || '').replace(/_/g, ' '))).map(([c]) => c); return k.length > 1 ? k : null; };
    /** A document's kind by its name, else by how its text begins; not *operation* there, as any text may speak of upkeep. @param {string} name @param {string} [text] */
    const kindBy = (name, text) => { const k = documentKind(name); if (k !== 'other') return k; const s = documentKind(String(text || '').trim().slice(0, BEGINS)); return s === 'operation' ? 'other' : s; };
    /** A document's kind by what is surest first: its name and number, then what it is said to be for, then its file's name (P-1165). @param {string[]} parts */
    const kindOf = (parts) => { for (const x of parts) { const k = documentKind(x); if (k !== 'other') return k; } return 'other'; };
    /** The name of the file an address ends in. @param {string} link */
    const fileOf = (link) => { const last = String(link || '').split(/[?#]/)[0].split(/[\\/]/).pop() || ''; try { return decodeURIComponent(last); } catch (_e) { return last; } };
    const day = (v) => { const m = /^\d{4}-\d{2}-\d{2}/.exec(String(v || '')); return m ? m[0] : ''; };
    const uniq = (xs) => Array.from(new Set(xs.filter((x) => x !== null && x !== undefined && x !== '')));
    const add = (a, v) => (typeof v === 'number' && Number.isFinite(v) ? (a === null ? 0 : a) + v : a);

    // ---- reading a model dataset ------------------------------------------------------------------------------------------------
    /** @param {string} id @param {string} sql */
    async function exec(id, sql) { const r = await (await datasets.ensureOpen(id)).engine.exec(sql); return r[0] ? r[0].values : []; }
    const refOf = (v) => (v && typeof v === 'object' && typeof v.r === 'number' ? v.r : null);
    const refsOf = (v) => (Array.isArray(v) ? v.map(refOf).filter((x) => x !== null) : []);
    const textOf = (v) => { const x = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof x === 'string' ? x.trim() : ''; };

    /**
     * The documents the model refers to, with the elements each is about: by IfcRelAssociatesDocument on an element, its type or a
     * material, and by a reference in the manufacturer's set (IFC 4.3).
     * @param {string} id @returns {Promise<Array<{name: string, number: string, description: string, link: string, kind: string, ids: number[]}>>}
     */
    async function documentsOf(id) {
      const read = async (where) => (await exec(id, `select id, upper(typ), attribut from _entities where ${where}`)).map((r) => ({ id: Number(r[0]), typ: String(r[1]), args: schedule.argsOf(String(r[2] || '')) }));
      const named = (list) => `upper(typ) in (${list.map((x) => `'${x}'`).join(', ')})`;
      const rels = await read(named(['IFCRELASSOCIATESDOCUMENT', 'IFCPROPERTYREFERENCEVALUE']));
      if (!rels.length) return [];
      const by = new Map((await read(named(['IFCDOCUMENTREFERENCE', 'IFCDOCUMENTINFORMATION']))).map((x) => [x.id, x]));
      /** What a type has, by the type's id. */ const members = new Map();
      for (const x of await read(named(['IFCRELDEFINESBYTYPE']))) members.set(refOf(x.args[5]), (members.get(refOf(x.args[5])) || []).concat(refsOf(x.args[4])));
      for (const x of await read(named(['IFCRELASSOCIATESMATERIAL']))) members.set(refOf(x.args[5]), (members.get(refOf(x.args[5])) || []).concat(refsOf(x.args[4])));
      const whole = (list, depth = 0) => list.flatMap((x) => (members.has(x) && depth < 3 ? whole(members.get(x), depth + 1) : [x]));
      // What a document is classified as: an IfcExternalReferenceRelationship from a classification reference to it.
      const sorts = new Map(); const refs = new Map((await read(named(['IFCCLASSIFICATIONREFERENCE']))).map((x) => [x.id, x]));
      if (refs.size) for (const x of await read(named(['IFCEXTERNALREFERENCERELATIONSHIP']))) { const c = refs.get(refOf(x.args[2])); if (c) for (const d of refsOf(x.args[3])) sorts.set(d, (sorts.get(d) || []).concat(textOf(c.args[2]), textOf(c.args[4]))); }
      const out = new Map();
      const put = (doc, ids, kind) => {
        if (!doc) return;
        // IfcDocumentReference: Location, Identification, Name, Description, ReferencedDocument; IfcDocumentInformation: Identification, Name, Description, Location, Purpose, IntendedUse, Scope.
        const reference = doc.typ === 'IFCDOCUMENTREFERENCE'; const info = reference ? by.get(refOf(doc.args[4])) : doc;
        const of = (x, at) => (x ? textOf(x.args[at]) : '');
        const got = { name: (reference ? of(doc, 2) : '') || of(info, 1), number: (reference ? of(doc, 1) : '') || of(info, 0), description: (reference ? of(doc, 3) : '') || of(info, 2), link: (reference ? of(doc, 0) : '') || of(info, 3) };
        // The app's own guard of the file's numbering is no document (data/ifc-step guardsOf).
        if (got.name === 'StepIdGuard') return;
        const key = JSON.stringify([got.name, got.number, got.link]);
        const have = out.get(key) || Object.assign(got, { kind: kind || kindOf([[got.name, got.number, got.description].join(' '), [of(info, 4), of(info, 5), of(info, 6)].concat(sorts.get(doc.id) || [], (info && sorts.get(info.id)) || []).join(' '), fileOf(got.link)]), ids: [] });
        have.ids = uniq(have.ids.concat(ids)); out.set(key, have);
      };
      for (const r of rels) if (r.typ === 'IFCRELASSOCIATESDOCUMENT') put(by.get(refOf(r.args[5])), whole(refsOf(r.args[4])), '');
      const values = rels.filter((r) => r.typ === 'IFCPROPERTYREFERENCEVALUE' && REFERENCES[textOf(r.args[0])] && by.has(refOf(r.args[3])));
      if (values.length) {
        // The set that holds the reference, and what it is on: a type (HasPropertySets) or elements (IfcRelDefinesByProperties).
        const sets = (await read(`upper(typ) = 'IFCPROPERTYSET' and attribut like '%${MAKER}%'`)).map((x) => ({ id: x.id, has: new Set(refsOf(x.args[4])) }));
        const types = await read("upper(typ) like 'IFC%TYPE' or upper(typ) like 'IFC%STYLE'"); const defines = await read(named(['IFCRELDEFINESBYPROPERTIES']));
        for (const v of values) for (const s of sets.filter((x) => x.has.has(v.id))) {
          put(by.get(refOf(v.args[3])), whole(types.filter((x) => refsOf(x.args[5]).includes(s.id)).map((x) => x.id)).concat(defines.filter((x) => refOf(x.args[5]) === s.id).flatMap((x) => refsOf(x.args[4]))), REFERENCES[textOf(v.args[0])]);
        }
      }
      return Array.from(out.values());
    }

    /**
     * The kinds of what a dataset holds that its own name does not tell: by its documents' file names, and by how each one's text begins,
     * where a document says what it is. @param {any} ds the dataset @returns {Promise<string[]>}
     */
    async function kindsIn(ds) {
      const own = documentKind(ds.name); const docs = ds.kind === 'document' && Array.isArray(ds.documents) ? ds.documents : [];
      const out = own === 'other' ? [] : bothIn(ds.name) || [own];
      const starts = new Map();
      if (docs.length) {
        try { for (const [name, text] of await exec(ds.id, 'select dokument, text from data where sida = 1 or sida is null order by rowid limit 2000')) { const had = starts.get(name) || ''; if (had.length < BEGINS) starts.set(name, `${had} ${text || ''}`.slice(0, BEGINS)); } } catch (err) { D.log('logbook', 'the documents were not read', err); }
      }
      for (const d of docs) { const name = String(d.name || ''); const said = kindBy(name, starts.get(name)); if (said !== 'other') out.push(...(bothIn(name) || [said])); }
      return uniq(out);
    }
    /** What an attachment's text said it is, by its bytes, which the review's copies share. @type {WeakMap<object, string>} */
    const said = new WeakMap();
    /** The attachments, by their bytes, that are PDF files without text on their first page, most often scanned (P-1430). @type {WeakSet<object>} */
    const blank = new WeakSet();
    /**
     * The kinds of the control plan's attachments, by their guid: by the name, else by how the text begins (P-1368). One that cannot be
     * read keeps what its name says. @param {any[]|null|undefined} points @returns {Promise<Record<string, string>>}
     */
    async function attached(points) {
      const out = {};
      for (const p of points || []) for (const v of p.verifications) for (const f of v.files || []) {
        out[f.guid] = documentKind(f.name);
        if (out[f.guid] !== 'other' || !f.bytes) continue;
        if (!said.has(f.bytes)) {
          let text = '';
          try { text = await D.ensure(['import'], () => D.require('io/importers/documents').beginningOf(f)); if (!text.trim() && (/\.pdf$/i.test(f.name) || f.type === 'application/pdf')) blank.add(f.bytes); } catch (err) { D.log('logbook', 'an attachment was not read', err); }
          said.set(f.bytes, kindBy(f.name, text));
        }
        out[f.guid] = said.get(f.bytes);
      }
      return out;
    }

    /** The points' attachments that `attached` found no text in and that nobody has had read. @param {any[]|null|undefined} points @returns {any[]} */
    const scanned = (points) => (points || []).filter((p) => p.status !== 'void').flatMap((p) => p.verifications.flatMap((v) => v.files || [])).filter((f, i, all) => f.bytes && blank.has(f.bytes) && all.findIndex((x) => x.bytes === f.bytes) === i);
    /**
     * Scanned attachments read by machine, their first page, on the person's press and never else: what each is said to be is known from
     * then on while the app is open. Those read before a stop stay read. @param {any[]} files of `scanned`
     * @param {{language?: string, onProgress?: (done: number, total: number) => void, signal?: {stop?: boolean}}} [o] @returns {Promise<{read: number, known: number}>}
     */
    async function readScanned(files, o = {}) {
      const ocr = await D.ensure(['import', 'ocr'], () => D.require('data/ocr')); const out = { read: 0, known: 0 };
      for (const f of files) {
        if (o.signal && o.signal.stop) break;
        if (o.onProgress) o.onProgress(out.read, files.length);
        const { text } = await ocr.readPage(f.bytes, 1, { language: o.language }); const kind = kindBy(f.name, text);
        said.set(f.bytes, kind); blank.delete(f.bytes); out.read++; if (kind !== 'other') out.known++;
      }
      if (o.onProgress) o.onProgress(out.read, files.length);
      return out;
    }

    /** Everything the logbook reads of a model dataset. @param {string} id @returns {Promise<any>} */
    async function gather(id) {
      const [data, settled, facts, version, area, life, documents] = await Promise.all([inventory.gather(id), climate.settled(id), declaration.facts(id), declaration.versionOf(id),
        declaration.modelArea(id).catch(() => ({ value: null })), serviceLife.read(id), documentsOf(id)]);
      const more = new Map(); const reuse = new Map();
      for (const [eid, name, value] of await exec(id, `select id, namn, varde from _properties where uppsattning = '${MAKER}' and namn in ('ArticleNumber', 'ProductionYear') order by kalla`)) {
        const m = more.get(eid) || {}; const v = String(value === null || value === undefined ? '' : value).trim();
        if (v && m[name] === undefined) m[name] = v;
        more.set(eid, m);
      }
      for (const [eid, value] of await exec(id, `select id, varde from _properties where namn = 'InstallationDate' and uppsattning in (${INSTALLED.map((x) => `'${x}'`).join(', ')}) order by uppsattning desc`)) if (day(value)) more.set(eid, Object.assign(more.get(eid) || {}, { installed: day(value) }));
      const like = REUSE.map((w) => `uppsattning like '%${w}%' or namn like '%${w}%'`).join(' or ');
      for (const [eid, name, value] of await exec(id, `select id, namn, varde from _properties where (${like}) and varde is not null and varde <> '' order by id`)) reuse.set(eid, uniq((reuse.get(eid) || []).concat(`${name}: ${value}`)));
      const built = inventory.build(data, { settled }); const types = await typesOf(id);
      let read = null; let unread = ''; try { const file = data.hasFile ? await models.original(id) : null; if (file) read = await logEvents.load(file.bytes); } catch (err) { D.log('logbook', 'the diary was not read', err); unread = String((err && err.message) || err); }
      /** The first day each element was entered. @type {Map<string, string>} */ const entered = new Map();
      for (const e of read ? logEvents.done(read) : []) if (e.kind === ENTRY && e.day) for (const x of e.elements) if (!(entered.get(x.guid) <= e.day)) entered.set(x.guid, e.day);
      return { facts, version, area: area.value, elements: built.elements.filter((e) => !NONE.has(String(e.typ).toUpperCase())), rows: built.rows, products: data.products, hazards: inventory.hazardTable(built.elements, built.rows, data.hazards).rows, more, reuse, life, documents, hasFile: data.hasFile, types, read, unread, entered, parts: await logParts.gather(id, read) };
    }
    /** The GlobalId of each element's type. @param {string} id @returns {Promise<Map<number, string>>} */
    async function typesOf(id) {
      const read = async (where) => (await exec(id, `select id, attribut from _entities where ${where}`)).map((r) => ({ id: Number(r[0]), args: schedule.argsOf(String(r[1] || '')) }));
      const rels = await read("upper(typ) = 'IFCRELDEFINESBYTYPE'"); if (!rels.length) return new Map();
      const guids = new Map((await read("upper(typ) like 'IFC%TYPE' or upper(typ) like 'IFC%STYLE'")).map((x) => [x.id, textOf(x.args[0])]));
      return new Map(rels.flatMap((x) => { const g = guids.get(refOf(x.args[5])); return g ? refsOf(x.args[4]).map((e) => /** @type {[number, string]} */ ([e, g])) : []; }));
    }

    // ---- the logbook ------------------------------------------------------------------------------------------------------------
    /** An element's quantities from its rows: its layers share the area; one row without a mass leaves the mass unknown. */
    function amounts(posts) {
      let volume = null; let mass = null; let area = null;
      for (const p of posts) { volume = add(volume, p.volume); mass = add(mass, p.mass); if (typeof p.area === 'number' && (area === null || p.area > area)) area = p.area; }
      return { volume, area, mass: posts.some((p) => p.mass === null) ? null : mass };
    }
    /**
     * The logbook from what has been read. Pure, and plain data.
     * @param {any} raw gather
     * @param {{name: string, date: string, points?: any[]|null, datasets?: Array<{id: string, name: string, about: string, kinds?: string[]}>, seen?: Record<string, string>, attached?: Record<string, string>, source?: any}} o
     *   `points` the control plan's as the review let them go, null when it is not to be in; `datasets` those handed over with it;
     *   `seen` the day each product was first entered; `attached` the kinds of the points' attachments; `source` which model it is made of (io/exporters/logbook sourceOf)
     */
    function build(raw, o) {
      const posts = new Map(); for (const r of raw.rows) { const l = posts.get(r.id) || []; l.push(r); posts.set(r.id, l); }
      const parts = new Set(raw.elements.map((e) => e.parent).filter((x) => x !== null && x !== undefined));
      const hazardous = new Set(raw.hazards.map((r) => r[0]));
      const lives = new Map(); for (const g of raw.life || []) for (const id of g.ids) lives.set(id, g.lives);
      const safety = { safety: new Set(), performance: new Set() }; for (const d of raw.documents) if (safety[d.kind]) for (const id of d.ids) safety[d.kind].add(id);
      const groups = new Map();
      const elements = raw.elements.map((e) => {
        const p = raw.products.get(e.id) || {}; const m = raw.more.get(e.id) || {}; const mine = posts.get(e.id) || [];
        const one = Object.assign({ id: e.id, guid: e.guid, cls: e.typ, name: e.namn || '', product: e.typnamn || '', storey: e.vaning || '', maker: p.manufacturer || '', model: p.model || '', article: m.ArticleNumber || '', gtin: p.gtin || '', serial: p.serial || '', installed: m.installed || '', entered: (raw.entered && raw.entered.get(e.guid)) || '',
          materials: uniq(mine.filter((r) => r.hasMaterial).map((r) => r.label)), hazard: hazardous.has(e.id), whole: parts.has(e.id) }, amounts(mine));
        const key = JSON.stringify([one.cls, one.product, one.maker, one.model, one.article, one.gtin]); one.key = key;
        const g = groups.get(key) || { key, cls: one.cls, name: one.product, maker: one.maker, model: one.model, article: one.article, gtin: one.gtin, gtinWrong: !!one.gtin && inventory.gtinCheck(one.gtin) !== 'ok', year: m.ProductionYear || '', entered: (o.seen || {})[key] || o.date, inModel: '', written: true, types: [], installed: [],
          count: 0, volume: null, area: null, mass: null, noMass: 0, storeys: [], materials: [], hazards: 0, reuse: [], life: [], safety: false, performance: false };
        if (!one.entered) g.written = false; else if (!g.inModel || one.entered < g.inModel) g.inModel = g.entered = one.entered;
        g.types = uniq(g.types.concat((raw.types && raw.types.get(e.id)) || []));
        g.count++; g.volume = add(g.volume, one.volume); g.area = add(g.area, one.area); g.mass = add(g.mass, one.mass); if (one.mass === null && !one.whole) g.noMass++;
        g.storeys = uniq(g.storeys.concat(one.storey)); g.materials = uniq(g.materials.concat(one.materials)); if (one.hazard) g.hazards++;
        g.reuse = uniq(g.reuse.concat(raw.reuse.get(e.id) || [])); g.life = uniq(g.life.concat(lives.get(e.id) || []));
        if (one.installed) g.installed = [g.installed[0] && g.installed[0] < one.installed ? g.installed[0] : one.installed, g.installed[1] && g.installed[1] > one.installed ? g.installed[1] : one.installed];
        for (const k of ['safety', 'performance']) if (safety[k].has(e.id)) g[k] = true;
        groups.set(key, g);
        return one;
      });
      const products = Array.from(groups.values()).sort((a, b) => Number(!a.name) - Number(!b.name) || a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name, i18n.locale()));
      const guidOf = new Map(raw.elements.map((e) => [e.id, e.guid])); const by = new Map();
      for (const r of raw.rows) {
        if (!r.hasMaterial) continue;
        const g = by.get(r.key) || { name: r.label, category: r.materialCategory || '', ids: new Set(), volume: null, area: null, mass: null, noMass: 0, hazard: false };
        g.ids.add(r.id); g.volume = add(g.volume, r.volume); g.area = add(g.area, r.area); g.mass = add(g.mass, r.mass); if (r.mass === null) g.noMass++;
        if (r.hazards.some((h) => h.source === 'material')) g.hazard = true;
        by.set(r.key, g);
      }
      const materials = Array.from(by.values()).map((g) => Object.assign({}, g, { ids: undefined, guids: uniq(Array.from(g.ids, (x) => guidOf.get(x))), count: g.ids.size })).sort((a, b) => (b.mass || 0) - (a.mass || 0) || (b.volume || 0) - (a.volume || 0) || a.name.localeCompare(b.name, i18n.locale()));
      const hazards = raw.hazards.map((r) => ({ guid: r[1], cls: r[2], name: r[3] || '', storey: r[4] || '', from: r[5], what: r[7], value: r[8] }));
      const points = o.points ? o.points.filter((p) => p.status !== 'void') : null;
      const attachments = (points || []).flatMap((p) => p.verifications.flatMap((v) => (v.files || []).map((f) => ({ name: f.name, about: p.title, kind: (o.attached || {})[f.guid] || documentKind(f.name), scanned: !!f.bytes && blank.has(f.bytes), remote: false }))
        // Known by the model and not fetched from the server: named, and said not to be here.
        .concat((v.remote || []).map((f) => ({ name: f.name, about: p.title, kind: documentKind(f.name), scanned: false, remote: true })))));
      const documents = raw.documents.map((d) => ({ d, on: uniq(d.ids.map((x) => guidOf.get(x))) })).map(({ d, on }) => ({ name: d.name || d.number || d.link, number: d.number, link: d.link, kind: d.kind, from: 'model', guids: on, about: on.length ? t('logbook.elements', { n: i18n.formatNumber(on.length) }) : '' }))
        .concat((o.datasets || []).map((d) => ({ name: d.name, number: '', link: '', kind: (d.kinds && d.kinds[0]) || documentKind(d.name), kinds: d.kinds && d.kinds.length > 1 ? d.kinds : undefined, from: 'dataset', about: d.about })))
        .concat(attachments.map((a) => ({ name: a.name, number: '', link: '', kind: a.kind, from: 'control', about: [a.about, a.scanned ? t('logbook.scanned') : '', a.remote ? t('logbook.remote') : ''].filter(Boolean).join(' · ') })));
      for (const d of documents) { const both = !d.kinds && (d.kind === 'climate' || d.kind === 'lifecycle') && bothIn(`${d.name} ${d.number}`); if (both) d.kinds = both; }
      const controls = points ? points.map((p) => { const v = p.verifications[p.verifications.length - 1]; return { title: p.title, requirement: p.requirement, status: p.status, date: v ? v.date : '', who: v ? v.who : '', value: v && v.value ? [v.value, v.unit].filter(Boolean).join(' ') : '', files: p.verifications.reduce((n, x) => n + (x.files || []).length, 0) }; }) : null;
      const place = ((raw.parts || []).find((x) => x.id === 'place' && x.x) || {}).x;
      const facts = raw.facts.address || !place ? raw.facts : Object.assign({}, raw.facts, { address: (place.buildings.find((b) => b.address) || {}).address || '' });
      const L = { name: o.name, date: o.date, source: o.source || null, facts, version: raw.version, area: raw.area, products, materials, hazards, documents, controls, elements, parts: raw.parts || [] };
      return Object.assign(L, { missing: missingOf(L, raw, attachments) });
    }

    /** What an owner would look for and the logbook does not have: a code of `logbook.missing.` and its numbers. */
    function missingOf(L, raw, attachments) {
      const out = []; const say = (code, n = 1, more = {}) => { if (n) out.push(Object.assign({ code, n }, more)); };
      const examples = (list) => ({ examples: uniq(list.map((x) => x.name || x.product || x.cls)).slice(0, 5) });
      if (!raw.hasFile) say('file');
      if (!L.facts.property) say('property');
      if (!L.facts.address) say('address');
      if (typeof L.area !== 'number') say('area');
      if (raw.unread) say('part', 1, { examples: [raw.unread] });
      const unentered = L.products.filter((p) => !p.written); say('entered', unentered.length, { of: L.products.length });
      const loose = L.elements.filter((e) => !e.product); say('type', loose.length, examples(loose));
      const typed = L.products.filter((p) => p.name); const maker = typed.filter((p) => !p.maker); say('maker', maker.length, Object.assign({ of: typed.length }, examples(maker)));
      const code = typed.filter((p) => !p.gtin && !p.article); say('code', code.length, Object.assign({ of: typed.length }, examples(code)));
      const undated = typed.filter((p) => !p.installed.length); say('installed', undated.length, Object.assign({ of: typed.length }, examples(undated)));
      const wrong = typed.filter((p) => p.gtinWrong); say('gtin', wrong.length, examples(wrong));
      const own = L.elements.filter((e) => !e.whole);
      const bare = own.filter((e) => !e.materials.length); say('material', bare.length, examples(bare));
      const none = own.filter((e) => e.volume === null && e.area === null && e.mass === null); say('quantity', none.length, examples(none));
      const light = L.materials.filter((m) => m.noMass); say('mass', light.length, examples(light));
      if (!L.hazards.length) say('hazards');
      const quiet = typed.filter((p) => !p.reuse.length); say('reuse', quiet.length, Object.assign({ of: typed.length }, examples(quiet)));
      const ageless = typed.filter((p) => !p.life.length); say('life', ageless.length, Object.assign({ of: typed.length }, examples(ageless)));
      for (const k of ['safety', 'performance'].concat(DIRECTIVE)) if (!L.documents.some((d) => d.kind === k || (d.kinds || []).includes(k))) say(k);
      for (const code of ['remote', 'scanned']) { const own = attachments.filter((a) => a[code]); say(code, own.length, examples(own)); }
      if (L.controls === null) say('control'); else { const open = L.controls.filter((c) => c.status === 'open' || c.status === 'deviation'); say('open', open.length, Object.assign({ of: L.controls.length }, { examples: open.slice(0, 5).map((c) => c.title) })); }
      return out.concat(logParts.say(L.parts, 'missing'));
    }
    /** What is missing in words. @param {{code: string, n: number, of?: number, examples?: string[]}} m */
    function words(m) {
      return t('logbook.missing.' + m.code, { n: i18n.formatNumber(m.n), of: i18n.formatNumber(m.of || 0) }) + (m.examples && m.examples.length ? ` ${t('logbook.missing.as', { names: m.examples.join(', ') })}` : '');
    }

    // ---- the earlier logbook (P-1163, P-1164) --------------------------------------------------------------------------------------
    /** The logbook as plain data, for the container and the next logbook: without the browser's own keys, and without the control plan's people. @param {any} L */
    const dataOf = (L) => Object.assign({ format: FORMAT, name: L.name, date: L.date, source: L.source || null }, logParts.data(L.parts), { products: L.products.map((p) => Object.assign({}, p, { key: undefined, inModel: undefined })), materials: L.materials, hazards: L.hazards, documents: L.documents, elements: L.elements.map((e) => Object.assign({}, e, { id: undefined, key: undefined })) });
    /**
     * An earlier logbook from its container or its data file; every field is read as what it has to be, as the file can come from anyone.
     * @param {Blob & {name?: string}} file
     */
    async function readEarlier(file) {
      const head = new Uint8Array(await file.slice(0, 2).arrayBuffer()); let texts = [];
      if (head[0] === 0x50 && head[1] === 0x4B) {
        const files = await D.require('platform/storage/zip').readZip(new Uint8Array(await file.arrayBuffer()), { filter: (e) => /\.json$/i.test(e.name) && e.originalSize < MOST_BYTES });
        texts = Object.values(files).map((b) => new TextDecoder().decode(b));
      } else if (file.size < MOST_BYTES) texts = [await file.text()];
      for (const x of texts) {
        let got = null; try { got = JSON.parse(x.replace(/^\uFEFF/, '')); } catch (_e) { continue; }
        if (!got || !FORMATS.includes(got.format)) continue;
        const list = (v) => (Array.isArray(v) ? v.filter((y) => y && typeof y === 'object') : []); const s = (v) => (typeof v === 'string' ? v : ''); const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
        const product = (p) => ({ cls: s(p.cls), name: s(p.name), maker: s(p.maker), model: s(p.model), article: s(p.article), gtin: s(p.gtin), entered: day(p.entered), count: n(p.count) || 0, volume: n(p.volume), area: n(p.area) });
        return { name: s(got.name), date: day(got.date), products: list(got.products).map(product), hazards: list(got.hazards).map((h) => ({ guid: s(h.guid), cls: s(h.cls), name: s(h.name), what: s(h.what), value: s(h.value) })),
          documents: list(got.documents).map((d) => ({ name: s(d.name), number: s(d.number), kind: s(d.kind) })), events: Array.isArray(got.events) ? got.events : [], elements: list(got.elements).map((e) => ({ guid: s(e.guid), cls: s(e.cls), name: s(e.name), storey: s(e.storey), product: s(e.product), maker: s(e.maker), model: s(e.model), article: s(e.article), gtin: s(e.gtin) })) };
      }
      throw new Error(t('logbook.earlier.not'));
    }
    /** What a product is known by from one logbook to the next: its code where it has one, else its names. */
    const same = (p) => JSON.stringify([p.cls].concat(p.gtin || p.article ? [p.gtin || p.article] : [p.product === undefined ? p.name : p.product, p.maker, p.model]));
    /** The day each product was entered, from the earlier logbook where it stands there and the model has none. Changes `L`. @param {any} L @param {any} earlier readEarlier's */
    function follow(L, earlier) {
      const had = new Map(); for (const p of earlier.products) if (p.entered && !(had.get(same(p)) < p.entered)) had.set(same(p), p.entered);
      for (const p of L.products) { if (p.inModel) continue; const d = had.get(same(p)); if (d && !(day(p.entered) && day(p.entered) < d)) p.entered = d; }
      return L;
    }
    /**
     * What differs from the earlier logbook: products, hazards and documents that are new, gone or of another amount, and the elements
     * by GlobalId. `shared` is how many elements both have: none means that it is another building's, or that the model was made anew.
     * @param {any} earlier readEarlier's @param {any} L @returns {{date: string, name: string, shared: number, elements: {added: number, removed: number, swapped: number}, rows: Array<{type: string, change: string, name: string, before: string, now: string}>}}
     */
    function compare(earlier, L) {
      const rows = []; const num = (v, d = 1) => i18n.formatNumber(v, { maximumFractionDigits: d });
      const label = (p) => (p.name ? `${p.name} (${p.cls})` : `${t('logbook.untyped')} (${p.cls})`);
      const total = (list) => { const m = new Map(); for (const p of list) { const g = m.get(same(p)) || { name: label(p), count: 0, volume: null }; g.count += p.count; g.volume = add(g.volume, p.volume); m.set(same(p), g); } return m; };
      const amount = (g) => t('logbook.changes.count', { n: num(g.count, 0) }) + (g.volume === null ? '' : `, ${num(g.volume, 2)} m³`);
      const was = total(earlier.products); const now = total(L.products);
      for (const [k, g] of now) { const w = was.get(k); if (!w) rows.push({ type: 'product', change: 'added', name: g.name, before: '', now: amount(g) }); else if (amount(w) !== amount(g)) rows.push({ type: 'product', change: 'changed', name: g.name, before: amount(w), now: amount(g) }); }
      for (const [k, w] of was) if (!now.has(k)) rows.push({ type: 'product', change: 'removed', name: w.name, before: amount(w), now: '' });
      const lists = (type, key, name, a, b) => {
        const from = new Map(a.map((x) => [key(x), x])); const to = new Map(b.map((x) => [key(x), x]));
        for (const [k, x] of to) if (!from.has(k)) rows.push({ type, change: 'added', name: name(x), before: '', now: x.value || '' });
        for (const [k, x] of from) if (!to.has(k)) rows.push({ type, change: 'removed', name: name(x), before: x.value || '', now: '' });
      };
      lists('hazard', (h) => `${h.guid}|${h.what}|${h.value}`, (h) => `${h.what}: ${h.name || h.cls}`, earlier.hazards, L.hazards);
      lists('document', (d) => d.number || d.name, (d) => [d.name, d.number].filter(Boolean).join(' '), earlier.documents, L.documents);
      const before = new Map(earlier.elements.filter((e) => e.guid).map((e) => [e.guid, same(e)])); const after = new Map(L.elements.filter((e) => e.guid).map((e) => [e.guid, same(e)]));
      let shared = 0; let swapped = 0; for (const [g, k] of after) if (before.has(g)) { shared++; if (before.get(g) !== k) swapped++; }
      return { date: earlier.date, name: earlier.name, shared, elements: { added: after.size - shared, removed: before.size - shared, swapped }, rows };
    }
    /** The changes of the elements in words. @param {any} c compare's */
    const elementWords = (c) => (c.shared ? t('logbook.changes.elements', { added: i18n.formatNumber(c.elements.added), removed: i18n.formatNumber(c.elements.removed), swapped: i18n.formatNumber(c.elements.swapped) }) : t('logbook.changes.other'));

    /** Fields that name nobody, which a masking must leave as they are: a GTIN reads as a telephone number. */
    const AS_IS = new Set(['key', 'guid', 'gtin', 'article', 'serial', 'cls', 'kind', 'from', 'code', 'status', 'date', 'entered', 'installed', 'kinds', 'saved', 'year', 'types', 'guids', 'inModel', 'schema', 'sum', 'sent', 'day', 'until', 'due', 'plan', 'parent', 'unit', 'uri', 'ident', 'built', 'refurbished', 'id']);
    /** How a file of the diary is named by its sum, which reads as anything. */ const SUM = /^sha256:[0-9a-f]{64}$/i;
    /**
     * The logbook with its free texts put through `next`, which gets them all at once and answers with as many. @param {any} L
     * @param {(texts: string[]) => Promise<string[]>} next
     */
    async function texts(L, next) {
      const had = new Set();
      const walk = (v, visit) => (typeof v === 'string' ? (SUM.test(v) ? v : visit(v)) : Array.isArray(v) ? v.map((x) => walk(x, visit)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, AS_IS.has(k) ? x : walk(x, visit)])) : v);
      walk(L, (s) => { if (s) had.add(s); return s; });
      const list = Array.from(had); const got = await next(list); const map = new Map(list.map((s, i) => [s, got[i]]));
      return walk(L, (s) => (s ? map.get(s) : s));
    }

    // ---- tables, for the container -------------------------------------------------------------------------------------------------
    const round = climate.round;
    /** The day or the days between which a product was installed. @param {any} p */
    const installedOf = (p) => uniq(p.installed || []).join(' – ');
    /** What a document is, in words; a dataset may hold several kinds. @param {any} d */
    const kindWords = (d) => (d.kinds || [d.kind]).map((k) => t('logbook.kind.' + k)).join(', ');
    /** The most GlobalIds in one cell: Excel takes 32 767 characters. */ const MOST_GUIDS = 500;
    /** Which logbook it is and which model it was made of, in words: with every copy. @param {any} L @returns {Array<[string, string|null]>} */
    function aboutOf(L) {
      const s = L.source || { file: (L.version || {}).file, version: (L.version || {}).version };
      const list = /** @type {Array<[string, any]>} */ ([['name', L.name], ['date', L.date], ['file', s.file], ['version', s.version], ['saved', s.saved], ['schema', s.schema], ['guid', s.guid], ['sum', s.sum], ['sent', s.sent]]);
      return list.filter(([k, v]) => v || k === 'file' || k === 'version').map(([k, v]) => [t('logbook.fact.' + k), v || null]);
    }
    /** @param {any} L @returns {Array<{id: string, columns: any[], rows: any[][]}>} the tables that have a row */
    function tables(L) {
      const col = (name, type = 'text') => ({ name: t('logbook.col.' + name), type }); const guid = { name: 'guid', type: 'text' }; const num = (x) => col(x, 'number'); const join = (v) => v.join('; ') || null;
      const typed = { name: t('logbook.col.typeguid'), type: 'text' }; const guids = { name: t('logbook.col.guids'), type: 'text' };
      const many = (/** @type {string[]|undefined} */ v) => (v && v.length ? v.slice(0, MOST_GUIDS).join(' ') + (v.length > MOST_GUIDS ? ` +${v.length - MOST_GUIDS}` : '') : null); const yes = (v) => t(v ? 'common.yes' : 'common.no');
      return [
        { id: 'about', columns: [col('fact'), col('value')], rows: aboutOf(L) },
        { id: 'products', columns: [typed, col('class'), col('product'), col('maker'), col('model'), col('article'), col('gtin'), col('entered'), col('written'), col('installed'), num('count'), num('volume'), num('area'), num('mass'), col('place'), col('materials'), num('hazardous'), col('reuse'), col('life')],
          rows: L.products.map((p) => [many(p.types), p.cls, p.name || null, p.maker || null, p.model || null, p.article || null, p.gtin || null, p.entered, yes(p.written), installedOf(p) || null, p.count, round(p.volume), round(p.area, 2), p.noMass ? null : round(p.mass, 1), join(p.storeys), join(p.materials), p.hazards, join(p.reuse), join(p.life.map(String))]) },
        { id: 'elements', columns: [guid, col('class'), col('name'), col('product'), col('place'), col('maker'), col('model'), col('article'), col('gtin'), col('serial'), col('entered'), col('installed'), num('volume'), num('area'), num('mass'), col('materials'), col('hazardous')],
          rows: L.elements.map((e) => [e.guid, e.cls, e.name || null, e.product || null, e.storey || null, e.maker || null, e.model || null, e.article || null, e.gtin || null, e.serial || null, e.entered || null, e.installed || null, round(e.volume), round(e.area, 2), round(e.mass, 1), join(e.materials), t(e.hazard ? 'common.yes' : 'logbook.unsaid')]) },
        { id: 'materials', columns: [col('material'), col('category'), num('count'), num('volume'), num('area'), num('mass'), col('hazardous'), guids], rows: L.materials.map((m) => [m.name, m.category || null, m.count, round(m.volume), round(m.area, 2), m.noMass ? null : round(m.mass, 1), t(m.hazard ? 'common.yes' : 'logbook.unsaid'), many(m.guids)]) },
        { id: 'hazards', columns: [guid, col('class'), col('name'), col('place'), col('what'), col('value'), col('from')], rows: L.hazards.map((h) => [h.guid, h.cls, h.name || null, h.storey || null, h.what, h.value, h.from]) },
        { id: 'documents', columns: [col('name'), col('kind'), col('number'), col('link'), col('from'), col('about'), guids], rows: L.documents.map((d) => [d.name, kindWords(d), d.number || null, d.link || null, t('logbook.from.' + d.from), d.about || null, many(d.guids)]) },
        { id: 'changes', columns: [col('kind'), col('change'), col('name'), col('before'), col('now')], rows: (L.changes ? L.changes.rows : []).map((r) => [t('logbook.changes.type.' + r.type), t('logbook.changes.' + r.change), r.name, r.before || null, r.now || null]) },
        { id: 'missing', columns: [col('missing')], rows: L.missing.map((m) => [words(m)]) },
      ].concat(/** @type {any[]} */ (logParts.say(L.parts, 'tables'))).filter((x) => x.rows.length);
    }

    // ---- the day a product was entered ----------------------------------------------------------------------------------------------
    /** The days the browser has kept, from before they were written in the model. @param {string} id @returns {Promise<Record<string, string>>} */
    async function seen(id) { return (await idb.getSetting(KEY + id, null)) || {}; }
    /** The browser's days taken away, once the model has them all. @param {string} id @param {any} L @returns {Promise<boolean>} */
    async function settle(id, L) {
      if (!L.products.length || L.products.some((p) => !p.written) || !Object.keys(await seen(id)).length) return false;
      await idb.deleteSetting(KEY + id); return true;
    }
    /**
     * The days the model lacks, as events for data/log-steps `all`: one per day. An element added to a product the model has a day for is entered today.
     * @param {any} L build, and followed @param {string} today @returns {Array<{name: string, kind: string, day: string, elements: string[]}>}
     */
    function entries(L, today) {
      const products = new Map(L.products.map((p) => [p.key, p])); const by = new Map(); let n = 0;
      for (const e of L.elements) {
        if (e.entered || !e.guid || n >= MOST_ENTERED) continue;
        const p = products.get(e.key); const at = (p && !p.inModel && day(p.entered)) || today; n++;
        if (!by.has(at)) by.set(at, []); by.get(at).push(e.guid);
      }
      return Array.from(by).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, elements]) => ({ name: t('logbook.event.kind.' + ENTRY), kind: ENTRY, day: d, elements }));
    }

    return { DIRECTIVE, FORMAT, typesOf, documentKind, documentsOf, kindsIn, attached, scanned, readScanned, gather, build, words, dataOf, readEarlier, follow, compare, elementWords, texts, aboutOf, tables, installedOf, kindWords, seen, settle, entries };
  });
})();
