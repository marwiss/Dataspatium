// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan as a website (P-1258, and a detailed plan P-1478): a folder of plain files that shows the plan's map and its text beside each other, to put on
 * the municipality's own web server or open as it is. It is made from a reviewed copy of the plan (ui/share/plan-web):
 *
 * - `gather(id)`: the plan as its delivery holds it (io/exporters/plan-delivery: the map as a GeoPackage, the Word files with the sections
 *   as they are now), the text read out of the Word files with its pictures, tables, lists and links (docgen/word-html), the areas with
 *   their symbols (viz/op-symbols) and which sections concern them (data/plan-delivery).
 * - `build(model, settings)`: index.html with the whole text, the list of areas and the legend, which can be read without script, stil.css,
 *   sida.js and karta.js (docgen/plan-web-page), OpenLayers, the pictures, the plan's data to download, a draft of the accessibility
 *   statement and paket.json (docgen/web-package).
 *
 * A detailed plan goes the same way with its own map, lists and papers from docgen/plan-web-detail. Every section and area has a lasting
 * address: #avsnitt/<bookmark> and #omrade/<object identity> (a detailed plan's #bestammelse, #yta and #plats), which the next version keeps. The page is
 * in Swedish, as the plan. It has no form and no key; the only host it names is that of the background map the person chose.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web', ['data/plan', 'data/geo', 'data/datasets', 'data/plan-delivery', 'data/plan-stages', 'data/plan-links', 'viz/op-symbols', 'viz/leaflet', 'viz/contrast', 'viz/svg-clean', 'data/exif', 'platform/text', 'platform/turns', 'ui/i18n', 'docgen/word-html', 'docgen/word-clean', 'docgen/plan-web-page', 'docgen/plan-web-names', 'docgen/web-package', 'docgen/plan-web-detail', 'docgen/plan-web-detail-page', 'docgen/plan-web-many'],
    (plan, geo, datasets, delivery, stages, planLinks, op, leaflet, contrast, svgClean, exif, text, turns, i18n, word, wordClean, pageFiles, names, webPackage, detailed, detailPage, many) => {
      const esc = text.escapeHtml; const str = (v) => (v === null || v === undefined ? '' : String(v)); const encode = (s) => new TextEncoder().encode(s);
      const LANG = 'sv';
      /** The page's words, in the plan's language whatever the app's is. @param {string} key @param {any} [params] @returns {string} */
      const w = (key, params) => i18n.tIn(LANG, 'planweb.page.' + key, params);
      const isDetail = (model) => model.kind === 'detaljplan' || model.kind === 'detaljplaner';
      /** What a detailed plan's page is made with, or that of all the municipality's (P-1485). @param {any} model @returns {any} */
      const partOf = (model) => (model.kind === 'detaljplaner' ? many : detailed);
      /** The words of a kind of plan: a detailed plan has some of its own. @param {any} model @returns {typeof w} */
      const wordsOf = (model) => (isDetail(model) ? (key, params) => w(partOf(model).WORDS[key] || key, params) : w);
      /** The stages a visitor meets; a draft is one the municipality has not decided to show. */
      const STAGES = ['arbete', 'samrad', 'granskning', 'antagen', 'lagakraft'];
      const DAY = /^\d{4}-\d{2}-\d{2}$/;
      const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
      /** A day in words, with its year always there. @param {string} v */
      const dayWords = (v) => { const m = DAY.test(str(v)) ? str(v).split('-').map(Number) : null; return m ? `${m[2]} ${MONTHS[m[1] - 1]} ${m[0]}` : ''; };
      /** The themes that are lit when the page opens, when the plan has more than a reader can take in at once. */
      const LIT = new Set(['markochvattenanvandning', 'utvecklingsinriktning', 'omrade', 'plangeometri']);
      const FEW = 4;
      const hashOf = (kind, id) => `#${kind}/${encodeURIComponent(id)}`;

      /**
       * The section a bookmark in a document is, since two Word files may have the same bookmark (G669): the document's own, else the one
       * that has the bookmark and whose document is none of the files, or the only one that has it. @param {any[]} sections @param {string[]} files the documents there are
       */
      function sectionIn(sections, files) {
        const own = new Map(sections.map((s) => [planLinks.placeOf(s.dokument, s.avsnitt), s])); const homeless = new Map();
        for (const s of sections) if ((!files.includes(str(s.dokument)) || sections.filter((x) => x.avsnitt === s.avsnitt).length === 1) && !homeless.has(s.avsnitt)) homeless.set(s.avsnitt, s);
        return (/** @type {string} */ file, /** @type {string} */ name) => own.get(planLinks.placeOf(file, name)) || homeless.get(name) || null;
      }
      /** `sectionIn` for a gathered plan: by a part of one of its documents. @param {any} model */
      function sectionsOfParts(model) {
        const at = sectionIn(model.sections, model.docs.map((/** @type {any} */ d) => str(d.name)).filter(Boolean));
        return (/** @type {any} */ d, /** @type {any} */ p, /** @type {string} */ name) => at(p.dokument === undefined ? str(d.name) : str(p.dokument), name);
      }
      /** Each section's own address: its bookmark, with a number for the ones after the first that has it. @param {any[]} sections @returns {Map<any, string>} */
      function addressesOf(sections) {
        const names = new Set(sections.map((s) => s.avsnitt)); const used = new Set(); const out = new Map();
        for (const s of sections) { let name = s.avsnitt; for (let n = 2; used.has(name) || (name !== s.avsnitt && names.has(name)); n++) name = `${s.avsnitt}-${n}`; used.add(name); out.set(s, name); }
        return out;
      }

      // ---- what the plan holds --------------------------------------------------------------------------------------------------
      /**
       * @param {string} id the plan (a reviewed copy)
       * @returns {Promise<any>} {title, info, docs: [{name, doc}], sections, rows, files, note, missing}
       */
      async function gather(id) {
        const meta = await datasets.get(id); if (meta && meta.plan && meta.plan.slag === 'detaljplan') return detailed.gather(id);
        if (!meta || !meta.plan || meta.plan.slag !== 'oversiktsplan') throw new Error(D.t('planweb.err.kind'));
        const made = await (await D.ensure(['export'], () => D.require('io/exporters/plan-delivery'))).build(id);
        const sections = await delivery.sectionsOf(id); const words = made.files.filter((x) => /\.docx$/i.test(x.name)); const at = sectionIn(sections, words.map((x) => x.name)); const found = new Set(); const docs = [];
        for (const f of words) {
          const doc = await word.read(await wordClean.readable(f.bytes)); const own = doc.parts.flatMap((p) => p.names).map((n) => at(f.name, n)).filter(Boolean);
          // An appendix without a section of the plan is a file to download, not a part of the text.
          if (f.role !== 'textdokument' && !own.length) continue;
          own.forEach((s) => found.add(s)); docs.push({ name: f.name, role: f.role, doc });
        }
        docs.sort((a, b) => Number(b.role === 'textdokument') - Number(a.role === 'textdokument'));
        const loose = sections.filter((s) => !found.has(s) && s.text);
        if (loose.length) docs.push({ name: '', role: '', doc: { parts: loose.map((s) => Object.assign(word.plain(s), { dokument: s.dokument })), notes: new Map(), pictures: new Map(), skipped: 0 } });
        const rows = (await stages.rowsOf(id)).filter((r) => str(r.tema) !== 'underlag');
        return { title: str(meta.plan.namn) || meta.name, info: meta.plan, docs, sections, rows, files: made.files, note: made.note, beyond: made.beyond, crs: geo.crsOfMeta(meta), missing: sections.filter((s) => !found.has(s) && !s.text).map((s) => s.rubrik || s.avsnitt) };
      }
      /** The texts of a gathered plan as they would leave, for the search for personal data beside the review. @param {any} model @returns {string[]} */
      const textsOf = (model) => Array.from(new Set(model.docs.flatMap((d) => word.textsOf(d.doc)).concat(isDetail(model) ? partOf(model).textsOf(model) : [])));
      /** @param {any} model @param {Map<string, string>} instead */
      const change = (model, instead) => { for (const d of model.docs) word.change(d.doc, instead); if (isDetail(model)) partOf(model).change(model, instead); };
      /** What the person ought to mend before the plan goes out. @param {any} model @returns {{bare: number, skipped: number, pictures: number, unlinked: number, areas: number, missing: string[], provisions?: number, reasonless?: number}} */
      function report(model) {
        const pictures = model.docs.flatMap((d) => Array.from(d.doc.pictures.values())); const linked = new Set(model.sections.flatMap((s) => s.objekt.map(planLinks.key)));
        const areas = isDetail(model) ? [] : model.rows.filter((r) => op.groupOf(r) !== 'plangeometri');
        return Object.assign({ bare: pictures.reduce((n, p) => n + p.bare, 0), skipped: model.docs.reduce((n, d) => n + d.doc.skipped, 0), pictures: pictures.length, areas: areas.length, unlinked: areas.filter((r) => !linked.has(planLinks.key(r.objektid))).length, missing: model.missing }, isDetail(model) ? partOf(model).report(model) : {});
      }

      // ---- the settings -------------------------------------------------------------------------------------------------------------
      /** Parts in chapters, by the highest headings. @param {any[]} parts @param {(x: any) => any} of the part as docgen/word-html has it @returns {any[][]} */
      function chaptersIn(parts, of) { const least = Math.min(...parts.map((x) => of(x).level).filter(Boolean), 6); const out = /** @type {any[][]} */ ([]); for (const x of parts) { if (!out.length || of(x).level === least) out.push([]); out[out.length - 1].push(x); } return out; }
      const chapterKey = (p) => str(p.title).replace(/\s+/g, ' ').trim();
      /**
       * A comprehensive plan's chapters and the map's themes, to choose what the map shows while each is read (P-1741). `themes` of a chapter are those of the
       * areas its sections concern, or without such links the ones it is named as. @param {any} model @returns {{chapters: Array<{key: string, themes: string[]}>, themes: Array<{id: string, label: string}>}}
       */
      function chaptersOf(model) {
        if (model.kind || !model.docs.length) return { chapters: [], themes: [] };
        const themes = op.legend(model.rows).map((g) => ({ id: g.id, label: i18n.has('plan.theme.' + g.id) ? D.t('plan.theme.' + g.id) : g.label })); const theme = new Map(model.rows.map((r) => [planLinks.key(r.objektid), op.symbolOf(r).group])); const at = sectionsOfParts(model);
        // Without links the chapter's own name decides, when it is called as a subject is (P-2075).
        const plain = (/** @type {string} */ s) => ' ' + s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '; const named = (/** @type {string} */ title) => themes.filter((g) => plain(g.label).trim() && plain(title).includes(plain(g.label))).map((g) => g.id);
        const chapters = chaptersIn(model.docs.flatMap((d) => d.doc.parts.map((p) => ({ d, p }))), (x) => x.p).map((all) => { const list = all.map((x) => x.p); const hit = new Set(all.flatMap((x) => x.p.names.flatMap((/** @type {string} */ name) => (at(x.d, x.p, name) || { objekt: [] }).objekt)).map((o) => theme.get(planLinks.key(o)))); return { key: chapterKey(list[0]), themes: hit.size ? themes.map((g) => g.id).filter((id) => hit.has(id)) : named(str(list[0].title)) }; });
        return { chapters: chapters.filter((c, i) => c.key && chapters.findIndex((x) => x.key === c.key) === i), themes };
      }
      /** The settings to start from: the stage by the plan's own facts. @param {any} info the plan's facts */
      function defaults(info) {
        const found = stages.stageOf(info); const stage = STAGES.includes(found) ? found : 'arbete';
        return { heading: str(info.namn), publisher: str(info.kommun), colour: '#1f4e79', logo: null, stage, day: stages.dayOf(info, stage), from: '', till: '', comments: '', versions: [], contact: '', basemap: { kind: 'none', url: '', layers: '', attribution: '' }, wordFiles: false, letters: false, nameLinks: true, chapters: {} };
      }
      /** A site's name written without https:// (exempel.se/hus), which would be read as a folder beside the page; a page's file name is none. */
      const bareSite = (s) => /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/|$)/i.test(s) && !/^[^/]*\.(?:x?html?|php|aspx?|pdf)$/i.test(s);
      /** An address of another version: http(s), or one beside this folder. @param {any} v @returns {string} */
      function versionAddress(v) {
        const s = str(v).trim(); if (bareSite(s)) return '';
        if (/^(?:\.\.?\/|[a-z0-9])[A-Za-z0-9._~\/-]*$/i.test(s) && !/^[a-z][a-z0-9+.-]*:/i.test(s) && !s.includes('//')) return s;
        const a = word.address(s); return /^https?:/i.test(a) ? a : '';
      }
      /** The tile source of the background map, or null for none. @param {any} b @returns {any} */
      function tilesOf(b) {
        const kind = b && b.kind;
        const src = kind === 'osm' ? leaflet.tileSource({ basemap: 'osm' }) : kind === 'xyz' ? leaflet.tileSource({ basemap: 'custom', custom: { url: b.url, attribution: b.attribution } }) : kind === 'wms' ? leaflet.wmsSource({ url: b.url, layers: b.layers, attribution: b.attribution }) : null;
        return src ? { url: src.url, opts: Object.assign({ attribution: src.attribution, maxZoom: src.maxZoom || 19 }, src.wms || {}) } : null;
      }
      /**
       * The contrast of the municipality's colour: `text` the words on it (black or white, the better one) and `link` the colour for links
       * on white, the same when it can be read there (WCAG 2.2, 1.4.3: 4.5 to 1). @param {string} colour
       */
      function look(colour) {
        const c = /^#[0-9a-f]{6}$/i.test(str(colour)) ? colour : '#1f4e79'; const onWhite = contrast.ratio(c, '#ffffff'); const onColour = contrast.ratio(c, '#ffffff') >= contrast.ratio(c, '#000000') ? '#ffffff' : '#000000';
        return { colour: c, onColour, text: contrast.ratio(c, onColour), onWhite, link: contrast.readable(c, '#ffffff', 4.5), enough: onWhite >= 4.5 };
      }
      /** What stops the settings, each as a text key's end. @param {any} s @returns {string[]} */
      function faults(s) {
        const out = [];
        if (!str(s.heading).trim()) out.push('heading');
        for (const k of ['from', 'till']) if (s[k] && !DAY.test(s[k])) out.push(k);
        if (s.from && s.till && s.from > s.till) out.push('order');
        if (s.comments && !word.address(s.comments)) out.push('comments');
        if (['samrad', 'granskning'].includes(s.stage) && !s.till) out.push('notill');
        if ((s.versions || []).some((v) => !str(v.label).trim() || !versionAddress(v.url))) out.push('versions');
        if (s.basemap && s.basemap.kind !== 'none' && !tilesOf(s.basemap)) out.push('basemap');
        if (s.basemap && ['xyz', 'wms'].includes(s.basemap.kind) && !str(s.basemap.attribution).trim()) out.push('attribution');
        return out;
      }

      // ---- the areas -----------------------------------------------------------------------------------------------------------------
      const round = (c) => (Array.isArray(c[0]) ? c.map(round) : [Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6]);
      /** The plan's areas with their themes, symbols, facts and sections. @param {any} model @param {boolean} [letters] the land uses' designations with them (P-1635) */
      function areasOf(model, letters = false) {
        const concern = new Map(); const address = addressesOf(model.sections);
        for (const s of model.sections) s.objekt.forEach((o, i) => { const k = planLinks.key(o); if (!concern.has(k)) concern.set(k, []); concern.get(k).push([s, s.kallor[i] === 'text']); });
        const groups = op.legend(model.rows).map((g) => ({ id: g.id, label: i18n.has('plan.theme.' + g.id) ? i18n.tIn(LANG, 'plan.theme.' + g.id) : g.label, entries: g.entries }));
        const groupAt = new Map(groups.map((g, i) => [g.id, i])); const symbols = []; const symbolAt = new Map();
        const areas = []; const features = []; const seen = new Map(); const named = new Set(); const common = Object.keys(op.CODES).concat(groups.map((g) => g.label));
        const rows = model.rows.map((r, i) => ({ r, i, rank: op.rankOf(r) })).sort((a, b) => a.rank - b.rank || a.i - b.i).map((x) => x.r); let unplaced = 0;
        for (const r of rows) {
          const sym = op.symbolOf(r); let at = symbolAt.get(sym.key);
          if (at === undefined) { at = symbols.length; symbolAt.set(sym.key, at); symbols.push({ mark: sym.mark, fill: sym.fill, stroke: sym.stroke, width: sym.width, dash: sym.dash, hatch: sym.hatch, hatchColor: sym.hatchColor, shape: sym.shape, edgeOnly: sym.edgeOnly, code: letters && sym.code ? sym.code : undefined }); }
          const g = groupAt.get(sym.group) || 0; const id = plan.normId(r.objektid);
          // Rows of one identity are one area on several places. An area without identity can be seen but has no address.
          const i = id && seen.has(id) ? seen.get(id) : areas.length; if (id && i === areas.length) seen.set(id, i);
          const facts = [['fact.type', sym.label], ['fact.use', r.anvandningsstatus], ['fact.precision', r.precisering], ['fact.more', r.kompletterande], ['fact.order', r.utbyggnadsordning]].filter(([, v]) => str(v).trim()).map(([k, v]) => [w(/** @type {string} */ (k)), str(v).trim()]);
          const sections = (concern.get(planLinks.key(id)) || []).map(([s, inferred]) => [address.get(s), s.rubrik || s.avsnitt, inferred]);
          if (i === areas.length) { areas.push({ id, name: str(r.namn).trim() || sym.label, group: g, facts, sections }); if (str(r.namn).trim()) named.add(i); if (!common.includes(sym.label)) common.push(sym.label); }
          let geometry = null; try { geometry = r.geometri ? geo.parseGeometry(r.geometri) : null; if (geometry && geo.isProjected([geometry])) geometry = geo.toWgs84(geometry, model.crs || undefined); } catch (_e) { geometry = null; }
          if (geometry && geometry.coordinates) features.push({ type: 'Feature', geometry: { type: geometry.type, coordinates: round(geometry.coordinates) }, properties: { i, g, s: at } }); else unplaced++;
        }
        return { areas, groups, symbols, features, unplaced, named, common };
      }

      // ---- the page -------------------------------------------------------------------------------------------------------------------------
      const PICTURE_TYPES = [['png', [0x89, 0x50, 0x4e, 0x47]], ['jpg', [0xff, 0xd8, 0xff]], ['gif', [0x47, 0x49, 0x46, 0x38]], ['webp', [0x52, 0x49, 0x46, 0x46]]];
      /** A logotype as the site takes it: a picture by its first bytes without what the camera wrote, or a cleaned SVG; null for anything else. @param {Uint8Array} bytes */
      function logoOf(bytes) {
        const hit = PICTURE_TYPES.find(([, magic]) => /** @type {number[]} */ (magic).every((b, i) => bytes[i] === b));
        if (hit) return { ending: String(hit[0]), bytes: exif.strip(bytes) };
        const svg = svgClean.inline(new TextDecoder().decode(bytes)); return svg ? { ending: 'svg', bytes: encode(svg) } : null;
      }
      /** The plan's Word files as they would go along: a cleaned copy of each (docgen/word-clean), or why it stays behind. @param {any} model @returns {Promise<Array<{name: string, got: any}>>} */
      async function wordFiles(model) {
        const out = []; for (const d of model.docs.filter((x) => x.name)) { const f = model.files.find((x) => x.name === d.name); if (f) out.push({ name: d.name, got: await wordClean.clean(f.bytes) }); }
        return out;
      }
      /** What the plan map as a file holds that the page does not show, in words (P-1705). @param {any} b how many of each, from io/exporters/plan-delivery @param {any} w */
      const beyondWords = (b, w) => { const list = ['decisions', 'underlag', 'documents'].filter((k) => b && b[k]).map((k) => w('download.gpkg.' + k, { n: b[k] })); return w(list.length ? 'download.gpkg.more' : 'download.gpkg.facts', { what: list.join(', ') }); };
      /**
       * The website. @param {any} model what `gather` gave @param {any} settings @param {{before?: any, today?: string}} [options] `before`: the sections and
       *   areas of earlier versions, {avsnitt: {name: [title, version, address, trace]}, omrade: {…}}; a detailed plan has bestammelse and yta
       * @returns {Promise<{blob: Blob, list: any, entries: Record<string, Uint8Array>, name: string, links: any}>}
       */
      async function build(model, settings, options = {}) {
        if (i18n.loadLanguage && !i18n.loaded().includes(LANG)) await i18n.loadLanguage(LANG);
        const s = Object.assign(defaults(model.info), settings); const wrong = faults(s);
        if (wrong.length) throw new Error(D.t('planweb.fault.' + wrong[0]));
        const dp = isDetail(model); const detail = partOf(model); const all = model.kind === 'detaljplaner'; const w = wordsOf(model); const entries = /** @type {Record<string, Uint8Array>} */ ({}); await turns.next(); const a = dp ? await detail.areasOf(model, w) : areasOf(model, !!s.letters); const AREA = dp ? 'bestammelse' : 'omrade'; const idsOf = (x) => x.ids || [x.id]; const colours = look(s.colour); const tiles = tilesOf(s.basemap); const hosts = tiles ? webPackage.hostsOf([tiles.url]) : [];
        const made = options.today || i18n.formatDate(new Date()); const draft = s.stage === 'arbete';
        const stageWords = w('stage.' + s.stage); const label = stageWords + (s.till || s.day || made ? ' ' + str(s.till || s.day || made).slice(0, 4) : '');

        // The pictures get names of their own, so that nothing of the Word file's inside is told.
        const pictureNames = new Map(); let n = 0;
        model.docs.forEach((d, i) => { for (const [target, p] of d.doc.pictures) { if (!p.used) continue; const name = `bilder/bild-${++n}.${p.ending}`; pictureNames.set(i + '\u0000' + target, name); entries[name] = p.bytes; } });
        const logo = s.logo ? logoOf(s.logo) : null;
        if (logo) entries[`bilder/logotyp.${logo.ending}`] = logo.bytes;

        // Where each bookmark and Word's own marks are, over all the documents.
        const address = addressesOf(model.sections); const at = sectionsOfParts(model); const byName = new Map(Array.from(address, ([x, name]) => [name, x])); const addressOf = (d, p, name) => address.get(at(d, p, name)) || name; const places = model.docs.map(() => new Map()); const taken = new Set();
        const parts = model.docs.flatMap((d, di) => d.doc.parts.map((p) => {
          const names = p.names.map((x) => addressOf(d, p, x)).filter((x) => !taken.has(x)); names.forEach((x) => taken.add(x));
          const part = { di, p, names, id: '', under: '' }; return part;
        }));
        let anchor = 0; let under = '';
        for (const x of parts) {
          // What has no heading of its own stands under the last one.
          under = x.p.title || under; x.under = under;
          x.id = x.names.length ? 'avsnitt/' + x.names[0] : 'del-' + ++anchor;
          for (const m of x.p.names.concat(x.p.marks)) if (!places[x.di].has(m)) places[x.di].set(m, x.names.length && x.p.names.includes(m) ? hashOf('avsnitt', addressOf(model.docs[x.di], x.p, m)) : '#' + encodeURI(x.id));
        }
        const areaOf = new Map(); a.areas.forEach((x, i) => { for (const id of idsOf(x)) { const k = planLinks.key(id); if (k && !areaOf.has(k)) areaOf.set(k, i); } });
        const least = Math.min(...parts.map((x) => x.p.level).filter(Boolean), 6); const top = 2 - least;
        const notes = model.docs.map(() => new Map()); let noteCount = 0;
        const placesFor = (di) => ({
          picture: (target) => pictureNames.get(di + '\u0000' + target) || '', link: (name) => places[di].get(name) || '', missing: w('lost'), bare: w('bare'), table: w('table'), top,
          note: (id) => { if (!model.docs[di].doc.notes.has(id)) return null; let x = notes[di].get(id); if (!x) { x = ++noteCount; notes[di].set(id, x); } return { n: x, href: `#not-${x}`, id: `nothanvisning-${x}` }; },
        });
        const areaLink = (i) => `<a href="${esc(hashOf(AREA, a.areas[i].id))}">${esc(a.areas[i].name)}</a>`;
        // The areas' names in the text lead to the map (P-1731): in a section that concerns them, as whole words.
        const linked = dp || !s.nameLinks ? null : names.linker(a.areas.map((x, i) => ({ name: x.name, id: x.id, named: a.named.has(i) })), a.common);
        const NAMED = 6;
        const article = (x) => {
          const to = placesFor(x.di); const own = x.names.map((name) => byName.get(name)).filter(Boolean); const links = new Map(); let wholePlan = false;
          for (const sec of own) { wholePlan = wholePlan || sec.helaPlanen; sec.objekt.forEach((o, i) => { const at = areaOf.get(planLinks.key(o)); if (at !== undefined) links.set(at, (links.get(at) === undefined ? true : links.get(at)) && sec.kallor[i] === 'text'); }); }
          const blocks = x.p.blocks.slice(); const headed = blocks[0] && blocks[0].kind === 'heading' ? blocks.shift() : null;
          const title = x.p.title || (own[0] && own[0].rubrik) || x.under || x.names[0] || ''; const statement = own.some((sec) => planLinks.isStatement(sec.typ));
          const top = headed ? word.blocksHtml([headed], to) : ''; const plainBody = word.blocksHtml(blocks, to); const body = linked ? linked(plainBody, new Set(links.keys()), (i) => hashOf(AREA, a.areas[i].id)) : plainBody; const ids = word.notesIn(x.p).filter((id) => notes[x.di].has(id));
          const footnotes = ids.map((id) => { const nr = notes[x.di].get(id); return `<li id="not-${nr}" value="${nr}">${word.blocksHtml(model.docs[x.di].doc.notes.get(id), to)} <a href="#nothanvisning-${nr}">${esc(w('note.back'))}</a></li>`; }).join('');
          const list = Array.from(links.keys()); const named = list.map((i) => areaLink(i) + (links.get(i) ? ` <span class="liten">(${esc(w('inferred'))})</span>` : ''));
          const concerns = list.length ? `<p class="liten">${esc(w('concerns'))} ${named.slice(0, NAMED).join(', ')}${named.length > NAMED ? '' : '.'}</p>${named.length > NAMED ? `<details><summary>${esc(w('concerns.all', { n: named.length }))}</summary><ul>${named.map((h) => `<li>${h}</li>`).join('')}</ul></details>` : ''}` : wholePlan ? `<p class="liten">${esc(w('concerns.whole'))}</p>` : '';
          // What a listener is told of a section under the same heading as others: what it is about too.
          const called = headed || !list.length ? title : `${title}, ${list.slice(0, 2).map((i) => a.areas[i].name).join(', ')}`;
          const tools = x.names.length ? `<p class="verktyg">${statement ? `<span class="liten"><strong>${esc(w('statement'))}</strong></span>` : ''}${list.length ? `<button type="button" class="knapp" data-visa="" aria-label="${esc(w('showmap') + ': ' + called)}">${esc(w('showmap'))}</button>` : ''}<button type="button" class="knapp" data-lank="${esc(hashOf('avsnitt', x.names[0]))}" data-titel="${esc(title)}" aria-label="${esc(w('copy') + ': ' + called)}">${esc(w('copy'))}</button></p>` : '';
          return `<article id="${esc(x.id)}" data-titel="${esc(title)}" data-adress="${esc(x.names.length ? hashOf('avsnitt', x.names[0]) : '#' + encodeURI(x.id))}" data-omraden="${list.join(' ')}"${wholePlan && !list.length ? ' data-hela=""' : ''}${headed || !called ? '' : ` aria-label="${esc(called)}"`}>`
            + x.names.slice(1).map((name) => `<span id="${esc('avsnitt/' + name)}"></span>`).join('') + top + tools
            + `<div class="brod">${body}${footnotes ? `<ol class="noter">${footnotes}</ol>` : ''}</div>${concerns}</article>`;
        };
        // Chapters by the highest headings, for the contents and for printing one of them.
        const chapters = chaptersIn(parts, (x) => x.p); const themesOf = (list) => (dp ? [] : (s.chapters || {})[chapterKey(list[0].p)] || []).map((id) => a.groups.findIndex((g) => g.id === id)).filter((i) => i >= 0);
        const textHtml = chapters.map((list) => { const on = themesOf(list); return `<section class="kapitel"${on.length ? ` data-amnen="${on.join(' ')}"` : ''}>${list.map(article).join('\n')}</section>`; }).join('\n');
        // The chapters are numbered, and what is under one is a list of its own, so that the numbers go 1, 2, 3.
        const entry = (x) => `<a href="${esc(x.names.length ? hashOf('avsnitt', x.names[0]) : '#' + encodeURI(x.id))}">${esc(x.p.title)}</a>`;
        const contents = all ? many.contentsHtml(a) : chapters.map((list) => list.filter((x) => x.p.level && x.p.level <= least + 2)).filter((list) => list.length)
          .map(([top, ...under]) => `<li>${entry(top)}${under.length ? `<ul>${under.map((x) => `<li>${entry(x)}</li>`).join('')}</ul>` : ''}</li>`).join('');
        const listed = dp ? detail.listedHtml(a, w, taken, all ? model : undefined) : a.groups.map((g, gi) => { const own = a.areas.filter((x) => x.group === gi); return `<details><summary>${esc(g.label)} (${own.length})</summary><ul>${own.map((x) => `<li${x.id ? ` id="${esc('omrade/' + x.id)}"` : ''}>${x.id ? `<a href="${esc(hashOf('omrade', x.id))}">${esc(x.name)}</a>` : esc(x.name)}${x.facts.length ? `<span class="liten"> – ${x.facts.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join('; ')}</span>` : ''}${x.sections.length ? `<br><span class="liten">${esc(w('sections'))}: ${x.sections.map(([name, title, inferred]) => (taken.has(name) ? `<a href="${esc(hashOf('avsnitt', name))}">${esc(title)}</a>` : esc(title)) + (inferred ? ` (${esc(w('inferred'))})` : '')).join(', ')}</span>` : ''}</li>`).join('')}</ul></details>`; }).join('');
        const lit = dp || a.groups.length <= FEW || !a.groups.some((g) => LIT.has(g.id)); let sw = 0;
        const swatch = (sym) => { const defs = []; const inner = leaflet.opSwatchSvg(op, sym, 1, 1, defs, `monster-${++sw}-`); return `<svg width="24" height="14" viewBox="0 0 24 14" aria-hidden="true">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${inner}${s.letters && sym.code ? leaflet.codeSvg(sym.code, [12, 7]) : ''}</svg>`; };
        // The page gets a turn between the large pieces: with 200 plans each takes a while (P-1563).
        await turns.next(); const legend = dp ? detail.legendHtml(a) : a.groups.map((g, i) => `<label><input type="checkbox" checked data-lager="${i}">${esc(g.label)}</label><ul>${g.entries.map((e) => `<li>${swatch(e.sym)}${esc(e.label)}</li>`).join('')}</ul>`).join('');

        // The plan's data: the map as the delivery has it, the areas as GeoJSON, and the Word files when the person says so.
        const downloads = []; const put = (path, bytes, words, more = '') => { entries[path] = bytes; downloads.push({ path, words, more, size: bytes.byteLength }); };
        const base = webPackage.slug(model.title, dp ? 'detaljplan' : 'oversiktsplan'); const free = (path) => { let p = path; for (let k = 2; entries[p]; k++) p = path.replace(/(\.[a-z0-9]+)$/, `-${k}$1`); return p; };
        for (const f of model.files.filter((x) => x.role === 'plankarta')) put(free(`data/${base}.gpkg`), f.bytes, w('download.gpkg'), beyondWords(model.beyond, w));
        if (dp) { for (const d of await detail.downloads(model)) put(free(`data/${base}${d.ending}`), d.bytes, w(d.key), d.more ? w(d.more) : ''); put('bilder/plankarta.svg', detail.still(model, a), w('dp.download.svg')); }
        await turns.next(); put(`data/${base}.geojson`, encode('{"type":"FeatureCollection","features":[' + (await turns.texts(a.features.filter((f) => a.areas[f.properties.i]), (f, nr) => { const x = a.areas[f.properties.i]; return (nr ? ',' : '') + JSON.stringify({ type: 'Feature', id: x.id || undefined, geometry: f.geometry, properties: Object.assign({ objektidentitet: x.id, namn: x.name, tema: a.groups[x.group].label }, Object.fromEntries(x.facts), dp ? { motiv: x.motives } : {}, { avsnitt: x.sections.map((q) => q[0]) }) }); })).join('') + ']}'), w('download.geojson'));
        const left = /** @type {string[]} */ ([]);
        if (s.wordFiles) for (const { name, got } of await wordFiles(model)) { if (!got.bytes) { left.push(name); continue; } put(free(`data/${webPackage.slug(name.replace(/\.docx$/i, ''), 'text')}.docx`), got.bytes, w('download.docx', { name })); }
        // A paper in Word goes along as a cleaned copy too; one that cannot be cleaned was refused when it was chosen, and never goes as it is.
        if (dp && model.papers) model.papers = await Promise.all(model.papers.map(async (p) => { if ((p.ending !== 'docx' && p.ending !== 'odt') || !p.bytes) return p; const got = await wordClean.clean(p.bytes); if (!got.bytes) throw new Error(wordClean.stopWords(got.stop, p.name)); return Object.assign({}, p, { bytes: got.bytes }); }));
        await turns.next(); const bytesWords = (size) => (size > 1e6 ? (size / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(size / 1000)) + ' kB');

        const extras = dp ? detail.extras(model, a, w, { bytesWords, href: (i) => { const x = parts[i]; return x.names.length ? hashOf('avsnitt', x.names[0]) : '#' + encodeURI(x.id); }, put: (p) => { const path = free(`handlingar/${webPackage.slug(p.name.replace(/\.[a-z0-9]+$/i, ''), p.sort)}.${p.ending}`); entries[path] = p.bytes; p.path = path; return path; } }) : [];
        const room = dp && model.room ? await model.room.part(a, w) : null; if (room) { extras.unshift(room); Object.assign(entries, room.files); }
        const link = s.comments ? word.address(s.comments) : ''; const timed = ['samrad', 'granskning'].includes(s.stage); const period = timed && s.till;
        const times = period ? `<p data-nar="nu"><strong>${esc(stageWords)}</strong> ${esc(w('till', { day: dayWords(s.till) }))}</p>${s.from ? `<p data-nar="snart" hidden><strong>${esc(stageWords)}</strong> ${esc(w('from', { from: dayWords(s.from), till: dayWords(s.till) }))}</p>` : ''}<p data-nar="slut" hidden><strong>${esc(w('over'))}</strong> ${esc(w('over.day', { stage: stageWords, day: dayWords(s.till) }))}</p>`
          : `<p><strong>${esc(stageWords)}</strong>${s.day ? ' ' + esc(dayWords(s.day)) : ''}</p>`;
        const comments = link && timed ? `<p data-nar="nu"><a class="knapplank huvud" href="${esc(link)}" rel="noopener">${esc(w('comment'))}</a> <span class="liten">${esc(w('comment.how'))}</span></p>` : '';
        const notice = dp && s.stage === 'granskning' && period ? `<p class="liten" data-nar="nu snart">${esc(w('dp.notice'))}</p>` : '';
        const versions = (s.versions || []).map((v) => `<li><a href="${esc(versionAddress(v.url))}">${esc(v.label)}</a></li>`).join('');
        const title = str(s.heading).trim(); const host = hosts.length ? new URL(hosts[0]).host : '';
        const head = (name, more) => `<!doctype html>\n<html lang="${LANG}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${webPackage.policy(hosts, true)}"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin">${draft ? '<meta name="robots" content="noindex">' : ''}<title>${esc(name)}</title><link rel="stylesheet" href="stil.css">${more}</head>\n`;
        const page = head([title, s.publisher].filter(Boolean).join(' – '), '<script defer src="ol.js"></script><script defer src="karta.js"></script><script defer src="sida.js"></script>' + (room ? room.scripts.map((x) => `<script defer src="${x}"></script>`).join('') : ''))
          + `<body><a class="hoppa" href="#text">${esc(w('skip.text'))}</a><a class="hoppa" href="#omraden">${esc(w('skip.areas'))}</a><a class="hoppa" href="#innehall">${esc(w('skip.contents'))}</a>\n<header class="sidhuvud">${logo ? `<img src="bilder/logotyp.${logo.ending}" alt="${esc(s.publisher || w('logo'))}">` : ''}<div>${s.publisher ? `<p>${esc(s.publisher)}</p>` : ''}<h1>${esc(title)}</h1></div></header>\n`
          + `<div class="skede" id="skede" role="region" aria-label="${esc(w('stage'))}"${period ? ` data-till="${s.till}"` : ''}${period && s.from ? ` data-fran="${s.from}"` : ''}>${times}${comments}${notice}</div>\n`
          + (versions ? `<nav class="andra" aria-label="${esc(w('versions'))}"><strong>${esc(w('versions'))}:</strong> <ul>${versions}</ul></nav>\n` : '')
          + `<div class="besked" id="meddelande" role="alert" tabindex="-1" hidden></div>\n<progress class="last" id="last" max="100" value="0" aria-label="${esc(w('read'))}"></progress><div class="delar tre">\n`
          + `<section class="spalt" id="innehall" aria-label="${esc(w('contents.open'))}"><button type="button" class="knapp" id="stanginnehall">${esc(w('close'))}</button><div class="sok" role="search"><h2><label for="sokord">${esc(w('search'))}</label></h2><input type="search" id="sokord" autocomplete="off"><div class="soktal"><p class="liten" id="traffantal" role="status"></p><button type="button" class="lank" id="rensa" hidden>${esc(w('search.clear'))}</button></div><div id="traffar"></div></div>`
          + (contents || extras.length || !all ? `<nav aria-label="${esc(w('contents'))}"><h2>${esc(w('contents'))}</h2><p class="liten" id="lastdel"></p>${contents ? `<ol>${contents}</ol>` : ''}<ul>${extras.map((x) => [x.id, x.title]).concat([['omraden', w('areas')], ['data', w('data')]]).map(([id, words]) => `<li><a href="#${id}">${esc(words)}</a></li>`).join('')}</ul></nav>` : '')
          + `</section>\n<section class="kartdel" id="karta" aria-label="${esc(w('map'))}"><p class="kartrubrik" id="kartrubrik" hidden></p><span class="dold" id="kartsvar" role="status"></span><div class="kartram"><div id="kartyta" tabindex="0" role="application" aria-label="${esc(w('map.label'))}" aria-describedby="kartrubrik"><noscript><p>${esc(w('noscript'))}</p>${dp ? `<img class="stillkarta" src="bilder/plankarta.svg" alt="${esc(w('dp.still'))}">` : ''}</noscript></div><div id="valt" role="region" aria-label="${esc(w('chosen'))}" hidden></div></div><div class="hojd" id="hojd" role="separator" tabindex="0" aria-orientation="horizontal" aria-controls="kartyta" aria-label="${esc(w('height'))}" title="${esc(w('height.tip'))}" hidden></div>`
          + `<div class="kartknappar"><button type="button" class="knapp" id="oppnainnehall" aria-expanded="false" aria-controls="innehall">${esc(w('contents.open'))}</button><button type="button" class="knapp" id="dolj" aria-expanded="true">${esc(w('hidemap'))}</button><button type="button" class="knapp kartval" id="hitta">${esc(w('where'))}</button>${dp ? `<button type="button" class="knapp kartval" id="mitt">${esc(w('dp.middle'))}</button>` : ''}<label class="kartval"><input type="checkbox" id="folj" checked> ${esc(w('follow'))}</label>${dp ? '' : `<button type="button" class="knapp kartval" id="amnenigen" title="${esc(w('themes.again.tip'))}" hidden>${esc(w('themes.again'))}</button>`}<span class="liten" id="platssvar" role="status"></span></div>`
          + (host ? `<p class="liten kartknappar" id="bakgrundsfel" hidden role="status">${esc(w('nobackground'))}</p>` : '')
          + `<details class="lager kartval${dp ? ' teckenforklaring' : ''}"><summary>${esc(w('legend'))}</summary><div>${/<h3/.test(legend) ? `<h2 class="dold">${esc(w('legend'))}</h2>` : ''}${legend}</div></details></section>\n<div class="grans" id="grans" role="separator" tabindex="0" aria-orientation="vertical" aria-controls="karta" aria-label="${esc(w('border'))}" title="${esc(w('border.tip'))}" hidden></div><main class="text" id="text" tabindex="-1">` + (dp ? `<p>${esc(w('dp.reading.' + s.stage))}</p>` : '')
          + extras.map((x) => `<section class="tillagg bilagt" id="${x.id}"><h2>${esc(x.title)}</h2>${x.html}</section>\n`).join('')
          + `<div class="skriv"><button type="button" class="knapp" data-skriv="allt">${esc(w('print'))}</button>${all ? '' : ` <button type="button" class="knapp" data-skriv="kapitel">${esc(w('print.chapter'))}</button>`}<span class="storlek" role="group" aria-label="${esc(w('size'))}"><button type="button" class="knapp" data-storlek="-1">${esc(w('size.less'))}</button><button type="button" class="knapp" data-storlek="1">${esc(w('size.more'))}</button></span><span class="dold" id="storleken" role="status"></span></div>\n${textHtml ? `${(/<h[2-6]/.exec(textHtml) || [''])[0] === '<h3' ? `<h2 class="dold">${esc(w('texthead'))}</h2>\n` : ''}${textHtml}` : (all ? '' : `<p>${esc(w('notext'))}</p>`)}\n`
          + `<section class="omraden bilagt" id="omraden"><h2>${esc(w('areas'))}</h2><p>${esc(w('areas.how'))}</p>${listed}</section>\n<section class="bilagt" id="data"><h2>${esc(w('data'))}</h2><ul>${downloads.map((d) => `<li><a href="${esc(d.path)}" download>${esc(d.words)}</a> <span class="liten">${bytesWords(d.size)}</span>${d.more ? `<br><span class="liten">${esc(d.more)}</span>` : ''}</li>`).join('')}</ul></section></main>\n`
          + `<footer class="liten"><p>${esc(w('made', { day: dayWords(made) }))} <a href="tillganglighet.html">${esc(w('statement.link'))}</a> · <a href="licenser.txt">${esc(w('licences'))}</a></p>${host ? `<p>${esc(w('background', { host }))}</p>` : ''}</footer>\n</div></body></html>\n`;
        entries['index.html'] = encode(page); await turns.next();

        const before = options.before || {}; const known = dp ? Object.assign({ avsnitt: {}, bestammelse: {}, yta: {} }, all ? { plan: {} } : {}) : { avsnitt: {}, omrade: {} }; const yta = new Set(dp ? a.places.flatMap((p) => p.ids) : []); const plans = new Set(all ? a.plans.map((p) => p.id) : []);
        for (const kind of Object.keys(known)) for (const [k, v] of Object.entries(before[kind] || {})) if (!(kind === 'avsnitt' ? taken.has(k) : kind === 'yta' ? yta.has(k) : kind === 'plan' ? plans.has(k) : areaOf.has(planLinks.key(k)))) known[kind][k] = [str(v[0]), str(v[1]), versionAddress(v[2])];
        const texts = {}; for (const k of ['zoomin', 'zoomout', 'nomap', 'close', 'sections', 'nosections', 'inferred', 'copy', 'copied', 'notcopied', 'several', 'nosection', 'noarea', 'gonesection', 'gonearea', 'older', 'showmap.again', 'hidemap', 'placing', 'placed', 'outside', 'noplace', 'hits', 'nohits', 'whole', 'sectionsin', 'andmore', 'aboutwhole', 'aboutnone', 'nochoice', 'shown', 'readpart', 'sizenow', 'nothinghere', 'themesback', 'hint.wheel', 'hint.touch', 'hits.one', 'hits.titles', 'hits.text', 'hits.areas', 'hits.first'].concat(a.symbols.some((x) => x.code) ? ['zoomletters'] : [])) texts[k === 'showmap.again' ? 'showmap' : k] = w(k);
        if (dp) for (const k of detail.TEXTS) texts[k] = w('dp.' + k);
        await turns.next(); entries['karta.js'] = encode('window.dmPlan = ' + JSON.stringify(Object.assign({ texts, mark: contrast.readable(colours.colour, '#ffffff', 4.5), groups: a.groups.map((g) => ({ label: g.label, on: lit || LIT.has(g.id) })), symbols: a.symbols, areas: a.areas.map((x, i) => Object.assign({}, x, { trace: undefined, own: a.named && a.named.has(i) ? 1 : undefined, sections: x.sections.filter((q) => taken.has(q[0])) })), tiles: tiles ? [tiles] : [], before: known, geo: { type: 'FeatureCollection', features: a.features } }, dp ? Object.assign({ alias: detail.lead(a, before) }, a.data) : {})) + ';\n');
        if (all) Object.assign(entries, await many.files(a, model, w, (name) => head([name, s.publisher].filter(Boolean).join(' – '), '')));
        await turns.next(); entries['sida.js'] = encode(pageFiles.code(op.drawTile, op.TILE, dp ? detailPage.source() : '')); entries['stil.css'] = encode(pageFiles.css(colours) + (room ? room.css : '')); entries['ol.js'] = encode((await leaflet.source()).js); entries['licenser.txt'] = encode(LICENCES + (room ? room.licence : ''));
        await turns.next(); entries['tillganglighet.html'] = encode(statementOf(head, w, { title, settings: s, address: versionAddress(options.address), report: report(model), made }));

        const links = { avsnitt: Object.fromEntries(parts.flatMap((x) => x.names.map((name) => [name, x.p.title || (byName.get(name) || {}).rubrik || name]))), ...(dp ? detail.links(a) : { omrade: Object.fromEntries(a.areas.filter((x) => x.id).map((x) => [x.id, x.name])) }) };
        const version = { slug: webPackage.slug(label, 'version'), label, stage: s.stage, from: s.from || undefined, till: s.till || undefined, day: s.day || undefined, made };
        const { blob, list } = await webPackage.pack(entries, { kind: model.kind || 'oversiktsplan', id: plan.normId(model.info.objektid) || base, title, language: LANG, publisher: str(s.publisher), version, index: !draft, hosts, links: Object.fromEntries(Object.entries(links).map(([k, v]) => [k, Object.keys(v)])) });
        return { blob, list, entries, name: `${base}-${version.slug}`, links, unplaced: a.unplaced, left };
      }
      /** A draft of the statement on accessibility (the act 2018:1937 and MDFFS 2019:2), with what the app knows filled in and the rest marked. */
      /** The day the supervision goes from Digg to Digitaliseringsmyndigheten (förordning 2018:1938, as changed by 2026:2079). */
      const NEW_AUTHORITY = '2027-01-01';
      /**
       * The statement of accessibility, a draft for the municipality to finish. What it must hold is MDFFS 2019:2, 6 §: who and which
       * website, whether 4 § is met wholly, partly or not, the parts that are not accessible with why and what there is instead, when and how
       * it was assessed and last changed, the way to report and to ask under 13 and 15 §§ of lagen (2018:1937), and the authority to
       * report to. The map is outside the law (9 §: maps not meant for navigation), which is told with the list that has the same areas.
       */
      function statementOf(head, w, o) {
        const r = o.report; const p = (key, params) => `<p>${esc(w('access.' + key, params))}</p>`; const contact = str(o.settings.contact).trim();
        const known = [r.bare ? w('access.bare', { n: r.bare }) : '', r.skipped ? w('access.skipped', { n: r.skipped }) : ''].filter(Boolean);
        const mail = /[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+/.exec(contact); const web = /https:\/\/[^\s<>"]*[^\s<>".,;)]/.exec(contact); const href = mail ? 'mailto:' + mail[0] : web ? web[0] : '';
        const said = contact ? (href ? esc(contact).replace(esc(mail ? mail[0] : web ? web[0] : ''), (x) => `<a href="${esc(href)}">${x}</a>`) : esc(contact)) : esc(w('access.fill'));
        const later = o.made >= NEW_AUTHORITY; const authority = later ? 'https://digitaliseringsmyndigheten.se/' : 'https://www.digg.se/tdosanmalan';
        return head(w('access.title', { name: o.title }), '') + `<body><main class="text" id="text"><p class="besked">${esc(w('access.draft'))}</p><h1>${esc(w('access.title', { name: o.title }))}</h1>`
          + p('who', { name: o.settings.publisher || w('access.fill'), title: o.title, address: o.address || w('access.fill') })
          + `<h2>${esc(w('access.how'))}</h2>${p(known.length ? 'level.partly' : 'level')}<h2>${esc(w('access.known'))}</h2><ul>${known.map((x) => `<li>${esc(x)}</li>`).join('')}<li>${esc(w('access.more'))}</li></ul>`
          + `<h2>${esc(w('access.outside'))}</h2>${p('map')}<h2>${esc(w('access.report'))}</h2>${p('contact')}<p>${esc(w('access.contact.to'))} ${said}</p>${p('request')}`
          + `<h2>${esc(w('access.authority'))}</h2>${p(later ? 'law.later' : 'law')}<p><a href="${authority}">${esc(w(later ? 'access.law.later.link' : 'access.law.link'))}</a></p>`
          + `<h2>${esc(w('access.tested'))}</h2>${p('method', { day: dayWords(o.made) })}${p('updated', { day: dayWords(o.made) })}<p><a href="index.html">${esc(w('access.back'))}</a></p></main></body></html>\n`;
      }
      const LICENCES = `Webbplatsen är skapad med Dataspatium (https://marwiss.github.io/Dataspatium/).\n
Filerna sida.js och stil.css och sidornas uppbyggnad kommer från Dataspatium och har licensen Creative Commons Erkännande 4.0 Internationell (CC BY 4.0). De får användas, ändras och spridas, också kommersiellt, om Dataspatium anges som källa, licensen länkas och ändringar anges: https://creativecommons.org/licenses/by/4.0/deed.sv. Raden om Dataspatium i sidfoten räcker som källa.\n
Planens text, karta och bilder omfattas inte av den licensen. De tillhör den som har gjort planen.\n\nKartan ritas med OpenLayers (https://openlayers.org/), filen ol.js, som är oförändrad och har den här licensen:\n
BSD 2-Clause License

Copyright 2005-present, OpenLayers Contributors
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
`;
      /** Whether any of a comprehensive plan's areas is a land use with a designation of its own. @param {any} model */
      const lettered = (model) => !isDetail(model) && model.kind !== 'detaljplaner' && (model.rows || []).some((r) => !!op.symbolOf(r).code);
      /** Whether any area of a comprehensive plan has a name of its own, which its text may be linked by. @param {any} model */
      const nameable = (model) => !isDetail(model) && (model.rows || []).some((r) => !!str(r.namn).trim());
      return { lettered, nameable, chaptersOf, wordFiles, STAGES, gather, textsOf, change, report, defaults, faults, look, tilesOf, versionAddress, logoOf, build };
    });
})();
