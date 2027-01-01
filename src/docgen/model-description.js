// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The description of an IFC model as a document (P-1092), as a client asks for one beside a model that is delivered: how the model is
 * divided (its storeys and the parts of its facilities, and the case numbers it names: docgen/model-parts), the parts' status, what stands
 * in the model and what on its drawings, a view of each part and the views kept with the model, and the objects revised since a version
 * the person chooses. The context of the built-in template Modellbeskrivning (docgen/documents). Everything is read from the
 * model and its drawings now; what the model does not say is listed as such, and nothing is guessed. Owners, editors and other people
 * the file names as such are left out, and what stands of people in names and notes is cleaned by docgen/generate (data/handover-texts);
 * a revised object is told with the names of what changed, not with the values. Every value is literal
 * text for the Markdown (docgen/markdown.literal). Nothing is sent, and the model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/model-description', ['docgen/markdown', 'docgen/model-parts', 'data/datasets', 'ui/i18n'], (markdown, modelParts, datasets, i18n) => {
    const t = (k, p) => i18n.t(k, p); const lit = markdown.literal; const n = (v) => i18n.formatNumber(Number(v) || 0);
    /** The most views of parts, classes, systems and revised objects of each kind the document names; the rest are counted. */
    const MOST_VIEWS = 12; const MOST_CLASSES = 60; const MOST_SYSTEMS = 40; const MOST_CHANGED = 300; const MOST_NOTES = 200; const MOST_CASES = 100;
    /** A view's size in the document, drawn twice as large. */
    const VIEW = { width: 640, height: 400 };
    const text = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim());
    const cell = (v) => lit(text(v));
    /** @param {any} engine @param {string} sql @param {any[]} [params] @returns {Promise<any[][]>} */
    const rowsOf = async (engine, sql, params) => { const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; };

    /** The words of some elements' statuses with how many have each, those without one last. @param {any[]} list @param {Map<number, string>} status */
    function statusWords(list, status) {
      const by = new Map();
      for (const e of list) { const s = status.get(e.id) || ''; by.set(s, (by.get(s) || 0) + 1); }
      return Array.from(by).sort((a, b) => Number(!a[0]) - Number(!b[0]) || b[1] - a[1]).map(([s, k]) => `${s ? (i18n.has('model.status.' + s) ? t('model.status.' + s) : s) : t('modeldesc.nostatus')}: ${n(k)}`).join(', ');
    }
    /** The project, sites, buildings, systems and groups the file names. @param {any} engine */
    async function placesOf(engine) {
      const { argsOf } = D.require('analysis/schedule'); const word = (v) => (typeof v === 'string' ? text(v) : '');
      const out = { project: '', sites: [], buildings: [], systems: /** @type {Array<{name: string, cls: string, count: number}>} */ ([]) };
      const groups = new Map();
      for (const [id, typ, args] of await rowsOf(engine, "select id, typ, attribut from _entities where upper(typ) in ('IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCSYSTEM', 'IFCBUILDINGSYSTEM', 'IFCBUILTSYSTEM', 'IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCZONE', 'IFCGROUP') order by id")) {
        const cls = String(typ).toUpperCase(); const a = argsOf(String(args || '')); const name = word(a[2]);
        if (cls === 'IFCPROJECT') out.project = name || word(a[5]);
        else if (cls === 'IFCSITE') out.sites.push(name || t('modeldesc.unnamed'));
        else if (cls === 'IFCBUILDING') out.buildings.push(name || t('modeldesc.unnamed'));
        else groups.set(Number(id), { name: name || t('modeldesc.unnamed'), cls: String(typ), members: new Set() });
      }
      if (groups.size) {
        for (const [args] of await rowsOf(engine, "select attribut from _entities where upper(typ) in ('IFCRELASSIGNSTOGROUP', 'IFCRELASSIGNSTOGROUPBYFACTOR')")) {
          const a = argsOf(String(args || '')); const g = a[6] && groups.get(Number(a[6].r));
          if (g && Array.isArray(a[4])) for (const x of a[4]) if (x) g.members.add(Number(x.r));
        }
        for (const g of groups.values()) out.systems.push({ name: g.name, cls: g.cls, count: g.members.size });
      }
      return out;
    }

    /** What takes time to make, kept for the model as it stands, with those that wait for it. @type {{key: string, got: Promise<any>, stop: AbortController, waiting: Set<any>, done: boolean}|null} */
    let memo = null;
    /**
     * The model's drawings as a list, and a picture of the whole, each part, each case and each view kept with the model. Two that ask at
     * the same time, as a preview that is typed in does, wait for the same work, which stops when nobody waits for it any more.
     * @param {any} meta @param {{parts: number[][], cases: number[][], kept: any[], linked: any}} of the elements, the kept views, and how the linked files they show stand
     * @param {{signal?: AbortSignal, onProgress?: (share: number) => void}} [options] what stops the waiting, and who is told the share that is done
     */
    async function drawnOf(meta, of, options = {}) {
      const key = JSON.stringify([meta.id, (meta.updatedAt || '') + D.require('data/datasets').waits(meta.id), meta.drawings || null, of.kept, of.linked, meta.caseProperty || null, i18n.locale()]);
      const { signal } = options; if (signal && signal.aborted) throw stopped();
      if (!memo || memo.key !== key) {
        const stop = new AbortController(); const waiting = new Set(); const own = { key, stop, waiting, done: false, got: /** @type {any} */ (null) };
        const tell = (share) => { for (const w of waiting) if (w.onProgress) w.onProgress(share); };
        // What could not be made, or was stopped, is tried again the next time.
        own.got = makeDrawn(meta, of, stop.signal, tell).then((got) => { own.done = true; if (got.failed && memo === own) memo = null; return got; }, (err) => { if (memo === own) memo = null; throw err; });
        own.got.catch(() => {}); memo = own;
      }
      const mine = memo; const me = { onProgress: options.onProgress }; mine.waiting.add(me); let leave = () => {};
      try { return await (signal ? Promise.race([mine.got, new Promise((_resolve, reject) => { leave = () => reject(stopped()); signal.addEventListener('abort', leave, { once: true }); })]) : mine.got); } finally {
        if (signal) signal.removeEventListener('abort', leave);
        mine.waiting.delete(me); if (!mine.waiting.size && !mine.done) { if (memo === mine) memo = null; mine.stop.abort(); }
      }
    }
    const stopped = () => D.require('data/hidden-lines').stopped();
    /** @param {any} meta @param {{parts: number[][], cases: number[][], kept: any[], linked: any}} of @param {AbortSignal} signal @param {(share: number) => void} tell */
    async function makeDrawn(meta, of, signal, tell) {
      const sheets = D.require('viz/model-sheets'); const drawings = D.require('data/model-drawings');
      const got = { rows: [], failed: '', whole: /** @type {any} */ (null), parts: /** @type {any[]} */ ([]), cases: /** @type {any[]} */ ([]), kept: /** @type {any[]} */ ([]) };
      const parts = of.parts.slice(0, MOST_VIEWS); const cases = of.cases.slice(0, MOST_VIEWS); const kept = of.kept.slice(0, MOST_VIEWS);
      // The model is read first and the list of the drawings made last, each reckoned as two pictures.
      const all = 5 + parts.length + cases.length + kept.length; let made = 0; const step = (k) => { if (signal.aborted) throw stopped(); made += k; tell(made / all); };
      try {
        const view = await sheets.partViewsOf(meta); step(2);
        const png = async (ids) => { const p = ids && !ids.length ? null : await view(ids, VIEW.width * 2, VIEW.height * 2); step(1); return p; };
        got.whole = await png(null);
        for (const ids of parts) got.parts.push(await png(ids));
        for (const ids of cases) got.cases.push(await png(ids));
        const seen = kept.length ? await sheets.keptViewsOf(meta, kept) : null;
        if (seen) for (const v of kept) { got.kept.push(await seen(v, VIEW.width * 2, VIEW.height * 2)); step(1); }
      } catch (err) { if (signal.aborted) throw err; D.log('model-description', err); got.failed = String((err && err.message) || err); }
      try { got.rows = (await sheets.listOf(meta, undefined, { nameOf: drawings.titleOf, signal, onProgress: (share) => tell((all - 2 + 2 * share) / all) })).rows; } catch (err) { if (signal.aborted) throw err; D.log('model-description', err); got.failed = String((err && err.message) || err); }
      return got;
    }
    /** The objects revised since another version. @param {string} id @param {any} against data/model-diff choices' @param {any[]} columns */
    async function revisedOf(id, against, columns) {
      const diff = await D.require('data/model-diff').diff(id, against);
      const labels = new Map(columns.map((c) => [c.name, c.label || c.name]));
      const word = (name) => (i18n.has('modeldesc.field.' + name) ? t('modeldesc.field.' + name) : labels.get(name) || name);
      const { classWord } = D.require('ui/thing-words');
      const row = (kind) => (e) => ({ slag: lit(t('modeldesc.change.' + kind)), klass: cell(classWord(e.typ)), namn: cell(e.namn), vaning: cell(e.vaning), guid: lit(e.guid),
        vad: cell(e.fields ? Array.from(new Set(e.fields.map((f) => word(f.name)))).join(', ') + (e.moreFields ? ` +${n(e.moreFields)}` : '') : '') });
      const lists = [['new', diff.onlyHere, diff.counts.onlyHere], ['changed', diff.changed, diff.counts.changed], ['removed', diff.onlyThere, diff.counts.onlyThere]];
      const rows = lists.flatMap(([kind, list]) => list.slice(0, MOST_CHANGED).map(row(kind)));
      const left = lists.reduce((s, [, list, all]) => s + all - Math.min(list.length, MOST_CHANGED), 0);
      // A part that only has another GlobalId is neither new, removed nor changed, but the document says how many there are (P-2141).
      const anew = diff.anew ? (diff.renewed || []).filter((e) => !e.differs).length : 0; const all = diff.anew ? diff.anew.sure + diff.anew.unsure : 0;
      const more = all > (diff.renewed || []).length;
      return { nyttid: anew ? lit(t(more ? 'modeldesc.anew.least' : 'modeldesc.anew', { n: n(anew) })) : '', mot: lit(against.label || (diff.other && diff.other.label) || ''), nya: n(diff.counts.onlyHere), andrade: n(diff.counts.changed), borttagna: n(diff.counts.onlyThere), finns: rows.length > 0, inga: !rows.length, rader: rows, fler: left ? lit(t('modeldesc.more', { n: n(left) })) : '' };
    }

    /**
     * The context of the template. @param {string} id the model's dataset
     * @param {{against?: {datasetId: string, snapshot?: number, label?: string}|null, signal?: AbortSignal, onProgress?: (share: number) => void}} [options] against: the version the revised objects are told against; signal stops it; onProgress is told the share of the pictures and the drawings that is done
     */
    async function context(id, options = {}) {
      let meta = await datasets.get(id);
      if (!meta) throw new Error(t('err.dataset.gone'));
      await D.ensure(['kontrollera']);
      const model = D.require('data/model'); const drawings = D.require('data/model-drawings');
      if (!model.isModel(meta) || model.isDxf(meta)) throw new Error(t('modeldesc.err.model'));
      const { engine, meta: open } = await datasets.ensureOpen(id); const { classWord } = D.require('ui/thing-words');
      // As it is now: a choice made just before is in the open model before it is in the catalogue.
      meta = Object.assign({}, meta, open);
      const all = (await rowsOf(engine, "select id, typ, vaning, material, klassificering, kategori from data where kategori in ('byggdel', 'rum')")).map((r) => ({ id: Number(r[0]), typ: String(r[1] || ''), storey: text(r[2]), material: text(r[3]), code: text(r[4]), room: r[5] === 'rum' }));
      const elements = all.filter((e) => !e.room);
      // A whole whose parts all have a material has its material in them (P-2637).
      const tree = await D.require('analysis/clash-wholes').read(id); const given = new Set(elements.filter((e) => e.material).map((e) => e.id));
      const inParts = (/** @type {number} */ x, seen = new Set()) => { const kids = tree.kids.get(x) || []; if (seen.has(x)) return false; seen.add(x); return kids.length > 0 && kids.every((/** @type {number} */ k) => given.has(k) || inParts(k, seen)); };
      const status = new Map(); for (const [el, x] of await drawings.elementsOf(id)) if (x.status) status.set(el, x.status);
      const withProperties = new Set((await rowsOf(engine, 'select distinct id from _properties')).map((r) => Number(r[0])));
      const places = await placesOf(engine);

      const facts = meta.model || {}; const { parts, cases, facilities } = await modelParts.read(engine, facts, all, meta.caseProperty || null); const idsOf = (p) => p.list.map((e) => e.id);
      const nameOf = (p) => p.name || t('modeldesc.nostorey'); const kept = Array.isArray(meta.savedViews) ? meta.savedViews : [];
      const linked = kept.length ? [meta.linkPlaces || null, D.require('viz/theme').tokens().dark].concat(await Promise.all((await D.require('data/model-links').read(id)).map(async (x) => [x, await datasets.version(x)]))) : null;
      const drawn = await drawnOf(meta, { parts: parts.map(idsOf), cases: cases.map(idsOf), kept, linked }, options);
      const { TOKEN } = D.require('docgen/template'); const images = [];
      const imageOf = (png, caption) => { if (!png) return ''; images.push(Object.assign({ png, caption }, VIEW)); return `\n${TOKEN}IMAGE:${images.length - 1}${TOKEN}\n`; };
      const whole = imageOf(drawn.whole, t('modeldesc.whole'));
      const caseName = (c) => t('modeldesc.case', { number: c.number });
      const views = parts.map((p, i) => ({ namn: cell(nameOf(p)), bild: imageOf(drawn.parts[i], nameOf(p)) })).concat(cases.map((c, i) => ({ namn: cell(caseName(c)), bild: imageOf(drawn.cases[i], caseName(c)) }))).filter((x) => x.bild);
      const coloursIn = (x) => (x && x.png ? lit([x.legend.length ? t('modeldesc.view.colours', { title: x.title, list: x.legend.map((l, i) => `${i + 1} ${text(l.word)} (${n(l.n)})`).join(', ') }) : '', x.missing.length ? t('modeldesc.view.missing', { names: x.missing.join(', ') }) : ''].filter(Boolean).join(' ')) : '');
      const saved = kept.map((v, i) => ({ namn: cell(v.name), dag: v.savedAt ? lit(String(v.savedAt).slice(0, 10)) : '', bild: imageOf((drawn.kept[i] || {}).png, text(v.name)), farger: coloursIn(drawn.kept[i]) }));
      const unpictured = saved.filter((x) => !x.bild).length;
      const unseen = Math.max(0, parts.length - MOST_VIEWS) + Math.max(0, cases.length - MOST_VIEWS);

      const classes = new Map(); for (const e of elements) { if (!classes.has(e.typ)) classes.set(e.typ, []); classes.get(e.typ).push(e); }
      const kinds = Array.from(classes).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
      const listed = (await drawings.read(id)).drawings;
      const documents = await drawings.documentsOf(id); const revisions = await drawings.revisionsOf(id);
      const only = drawings.flat(listed).flatMap((d) => (d.notes || []).map((x) => x.text).concat((d.signs || []).map((x) => x.text)).filter(Boolean).map((x) => ({ ritning: cell(drawings.titleOf(d)), text: cell(x) })));
      const used = new Set(listed.map((d) => d.document).filter(Boolean));
      const others = documents.filter((d) => !used.has(d.identification));
      const links = []; for (const x of await D.require('data/model-links').read(id)) { const m = await datasets.get(x); if (m) links.push({ namn: cell(m.name) }); }

      const without = (list, test) => list.filter((e) => !test(e)).length; const gaps = [];
      const gap = (key, k) => { if (k) gaps.push({ text: lit(t('modeldesc.gap.' + key, { n: n(k) })) }); };
      gap('storey', parts.filter((p) => !p.name).reduce((s, p) => s + p.list.filter((e) => !e.room).length, 0)); gap('status', without(elements, (e) => status.has(e.id))); gap('material', without(elements, (e) => e.material || inParts(e.id)));
      gap('code', without(elements, (e) => e.code)); gap('document', drawn.rows.filter((r) => !r[5]).length);
      if (!places.project) gap('project', 1);
      if (drawn.failed) gaps.push({ text: lit(t('modeldesc.gap.drawings', { message: drawn.failed })) });

      const now = new Date().toISOString().slice(0, 10); const file = await model.original(id);
      const revised = options.against ? await revisedOf(id, options.against, await datasets.columns(id)) : null;
      const list = (rows) => ({ finns: rows.length > 0, rader: rows });
      return {
        titel: lit(t('modeldesc.title', { model: meta.name })), modell: cell(meta.name), datamangd: cell(meta.name), app: 'Dataspatium ' + D.version, datum: now, beskrivning: cell(meta.description),
        fil: cell(file ? file.name : facts.file), schema: cell(facts.schema), projekt: cell(places.project || facts.project), tomter: cell(places.sites.join(', ')), byggnader: cell(places.buildings.join(', ')), anlaggningar: list(facilities.map((x) => ({ namn: cell(x) }))),
        antal_byggdelar: n(elements.length), antal_rum: n(all.length - elements.length), bild: whole, status: lit(statusWords(elements, status)),
        vyer: views, delar: parts.map((p) => ({ namn: cell(nameOf(p)), hojd: p.elevation === null ? '' : lit(i18n.formatNumber(p.elevation, { maximumFractionDigits: 3 })), antal: n(p.list.filter((e) => !e.room).length), rum: n(p.list.filter((e) => e.room).length),
          status: lit(statusWords(p.list.filter((e) => !e.room), status)) })),
        fler_vyer: unseen ? lit(t('modeldesc.moreviews', { n: n(unseen) })) : '',
        arenden: list(cases.slice(0, MOST_CASES).map((c) => ({ nr: cell(c.number), namn: cell(c.name), delar: cell(c.parts.join(', ')), antal: n(c.list.filter((e) => !e.room).length), rum: n(c.list.filter((e) => e.room).length), status: lit(statusWords(c.list.filter((e) => !e.room), status)) }))),
        fler_arenden: cases.length > MOST_CASES ? lit(t('modeldesc.more', { n: n(cases.length - MOST_CASES) })) : '', sparade_vyer: list(saved),
        sparade_utan: unpictured ? lit(t('modeldesc.savedwithout', { n: unpictured })) : '',
        klasser: kinds.slice(0, MOST_CLASSES).map(([cls, rows]) => ({ namn: cell(classWord(cls)), klass: cell(cls), antal: n(rows.length), egenskaper: n(rows.filter((e) => withProperties.has(e.id)).length), material: n(rows.filter((e) => e.material).length), klassning: n(rows.filter((e) => e.code).length) })),
        fler_klasser: kinds.length > MOST_CLASSES ? lit(t('modeldesc.moreclasses', { n: n(kinds.length - MOST_CLASSES) })) : '',
        system: list(places.systems.slice(0, MOST_SYSTEMS).map((x) => ({ namn: cell(x.name), slag: cell(classWord(x.cls)), antal: n(x.count) }))), lankade: list(links),
        ritningar: list(drawn.rows.map((r) => ({ nr: String(r[0]), namn: cell(r[1]), slag: cell(r[2]), skala: cell(r[3]), papper: cell(r[4]), handling: cell([r[5], r[6]].filter(Boolean).join(' ')), revidering: cell(r[7]), status: cell(r[8]), datum: cell(r[9]) }))),
        ritningar_fel: !!drawn.failed && !drawn.rows.length, har_vyer: views.length > 0, egna_ritningar: !!meta.drawings, bara_pa_ritning: list(only.slice(0, MOST_NOTES)),
        handlingar: list(others.map((d) => ({ nr: cell(d.identification), namn: cell(d.name), revidering: cell(d.revision), datum: cell(d.date) }))),
        revideringar: list(revisions.filter((d) => d.revision).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).map((d) => ({ handling: cell(d.identification), revidering: cell(d.revision), datum: cell(d.date), text: cell(d.text) }))),
        andrat: revised || { finns: false, inga: false, rader: [] }, jamfort: !!revised, luckor: list(gaps), _images: images, _datasetId: id,
      };
    }
    return { context, revisedOf, MOST_VIEWS, MOST_CHANGED };
  });
})();
