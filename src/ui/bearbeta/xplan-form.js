// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German plan changed in Bearbeta (P-2792): the sections of the plan view's inspector that change the plan's own XPlanGML through the
 * step `xplan_edit` (data/xplan-ops): the object chosen on the map (its use, figures, heights, words and shape), the plan's own data and
 * written provisions, a new area drawn on the map, and what has been changed since the plan was read in, with the app's own checks of
 * the file (data/xplan-check). The fields are those the plan's version of the standard has for the class, and their names stand in
 * German, as the law and the reader have them. In Rita (P-2829) the same tools stand in the view bar too, with undo and redo. Only with Germany's package (data/country `view:xplan-edit`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/xplan-form', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/collapsible', 'data/xplan-ops', 'data/xplan-edit', 'data/xplan-names', 'data/xplan-doc', 'data/xplan-check', 'data/xplan-words', 'data/geo', 'io/importers/gml', 'viz/ol', 'viz/theme', 'data/recipes'], (base, basic, overlays, collapsible, ops, edit, names, docs, checks, words, geo, gml, olMod, theme, recipes) => {
    const { h, t, i18n } = base; const { wordOf, classWord, findingAt, lineOf } = words;
    const comma = () => i18n.formatNumber(1.5).replace(/\d/g, '') || '.';
    /** The figures shown at once for an area; the others are chosen from a list when they are wanted. */
    const FIRST = ['allgArtDerBaulNutzung', 'besondereArtDerBaulNutzung', 'GRZ', 'GFZ', 'Z', 'bauweise', 'gliederung1', 'text', 'schluessel', 'gesetzlicheGrundlage', 'name', 'nummer', 'planArt', 'rechtsstand', 'inkrafttretensDatum', 'wirksamkeitsDatum'];
    /** The plan's own edge, the first thing drawn in a new plan. */
    const EDGE = 'edge'; const newWord = (/** @type {string} */ cls) => (cls === EDGE ? names.labelOf('raeumlicherGeltungsbereich') : classWord(cls));
    /** An object's id without the part a row is about ('f:GRZ' is of 'f'). @param {any} objektid @param {any} doc */
    function idIn(objektid, doc) { let id = String(objektid || ''); while (id && !doc.byId.has(id)) id = id.includes(':') ? id.slice(0, id.lastIndexOf(':')) : ''; return id; }

    /**
     * @param {any} ctx shell context
     * @param {{dataset: () => any, handle: () => any, marker: () => string, selected: () => any, picked?: () => any[], pick: (id: string) => void, changed: () => void, inspector: () => void, beforeTool: () => void, draw?: boolean, tool?: () => void}} api
     */
    function create(ctx, api) {
      const s = { key: '', doc: /** @type {any} */ (null), error: '', loading: false, busy: false, extra: /** @type {Set<string>} */ (new Set()), heights: 0, tried: /** @type {any} */ (null), list: /** @type {any[]|null} */ (null), newClass: '', part: '', covers: /** @type {boolean|null} */ (null), keep: /** @type {boolean|null} */ (null) };
      /** The tool on the map: a shape being changed or a new area being drawn. @type {any} */
      let tool = null; let gone = false;
      const say = (/** @type {any} */ err) => { overlays.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); D.log('xplan-form', err); };
      /** The plan's file, read again when the dataset has changed; the inspector is drawn again when it is there. */
      function load() {
        const ds = api.dataset(); const key = `${ds.id}|${api.marker()}`; if (s.key === key) return; s.key = key; s.doc = null; s.error = ''; s.loading = true; s.tried = null; s.list = null; s.heights = 0;
        ops.openPlan(ds.id).then((doc) => { if (s.key !== key || gone) return; s.doc = doc; s.loading = false; started(); }, (err) => { if (s.key !== key || gone) return; s.error = String((err && err.message) || err); s.loading = false; api.inspector(); });
      }
      /** Changes made as one step, with what is said of them. @param {any[]} changes @param {string} words */
      async function run(changes, words) {
        if (s.busy || !changes.length) return null; s.busy = true;
        try { const got = await ops.change(api.dataset().id, changes, words); overlays.toast.show(words, { kind: 'ok' }); s.extra.clear(); s.key = ''; api.changed(); return got; } catch (err) { say(err); return null; } finally { s.busy = false; }
      }

      // ---- fields ---------------------------------------------------------------------------------------------------------------
      const shownNumber = (/** @type {string} */ v) => String(v).replace('.', comma());
      /** One property's control, with what it says now. @param {any} p @param {string} name @param {string} label @param {string} value @returns {{el: any, value: () => string, was: string}} */
      function control(p, name, label, value) {
        const version = s.doc.version; const attrs = { 'data-xplan-field': name }; let el;
        if (p.sort === 'code') {
          el = /** @type {any} */ (h('dm-select', Object.assign({ label }, attrs))); const codes = names.codesOf(p.list, version); const list = codes.filter((c) => wordOf(p.list, c, version) || c === value).map((c) => ({ value: c, label: wordOf(p.list, c, version) || c }));
          if (value && !codes.includes(value)) list.unshift({ value, label: value }); if (!p.must || !value) list.unshift({ value: '', label: t('xplan.none') }); el.options = list; el.value = value; return { el, value: () => String(el.value || ''), was: value };
        }
        const long = p.sort === 'text' && /^(text|beschreibung)$/.test(name); el = /** @type {any} */ (h('dm-input', Object.assign({ label: p.uom ? `${label}, ${p.uom.replace('2', '²').replace('3', '³')}` : label, type: p.sort === 'date' ? 'date' : 'text' }, long ? { rows: '3' } : {}, p.sort === 'number' ? { inputmode: 'decimal' } : p.sort === 'whole' ? { inputmode: 'numeric' } : {}, attrs)));
        const was = p.sort === 'number' ? shownNumber(value) : p.sort === 'date' ? value.slice(0, 10) : value; el.value = was; return { el, value: () => String(el.value || '').trim(), was };
      }
      /** The form of an object: its properties, what it is for and its heights, and *Spara*. @param {any} node */
      function form(node) {
        const doc = s.doc; const id = docs.idOf(node); const { version } = doc; const cls = node.local; const now = (/** @type {string} */ name) => { const x = edit.props(doc, node, name)[0]; return x ? docs.textOf(doc.text, x) : ''; };
        const all = names.writable(cls, version); const some = all.filter((n) => edit.props(doc, node, n).length === 1 || (FIRST.includes(n) && !edit.props(doc, node, n).length) || s.extra.has(n)); const fields = some.map((name) => Object.assign({ name }, control(names.propOf(cls, name, version), name, names.labelOf(name), now(name))));
        const parts = [h('p', { class: 'dm-small', 'data-xplan-object': cls, text: names.isPlan(cls) ? wordOf(cls === 'BP_Plan' ? 'bpType' : 'fpType', now('planArt'), version) || cls : names.isText(cls) ? 'Textabschnitt' : classWord(cls) })]; const box = h('div', { class: 'dm-stack-sm' }, fields.map((f) => f.el)); parts.push(box);
        const pu = names.purposeOf(cls, version); let purposes = null;
        if (pu) {
          const had = edit.purposesOf(doc, node).map((/** @type {any} */ x) => x.code).filter(Boolean); const many = names.manyPurposes(cls, version); const count = many ? had.length + 1 : 1;
          const list = names.codesOf(pu.list, version).filter((c) => wordOf(pu.list, c, version) || had.includes(c)).map((c) => ({ value: c, label: wordOf(pu.list, c, version) || c }));
          const els = Array.from({ length: count }, (_v, i) => { const el = /** @type {any} */ (h('dm-select', { label: names.labelOf(pu.name) + (count > 1 ? ' ' + (i + 1) : ''), 'data-xplan-purpose': String(i) })); el.options = [{ value: '', label: t('xplan.none') }].concat(list); el.value = had[i] || ''; return el; }); box.append(...els);
          purposes = { had, value: () => Array.from(new Set(els.map((el) => String(el.value || '')).filter(Boolean))) };
        }
        // The heights, each with what it is measured to and from, and its bounds.
        const heights = []; if (names.isArea(cls) && all.length) {
          const had = edit.props(doc, node, 'hoehenangabe').map((/** @type {any} */ x) => x.children[0]); for (let i = 0; i < had.length + s.heights; i++) {
            const at = had[i]; const say1 = (/** @type {string} */ name) => { const x = at ? edit.props(doc, at, name)[0] : null; return x ? docs.textOf(doc.text, x) : ''; };
            const own = [['bezugspunkt', { sort: 'code', list: 'top' }], ['hoehenbezug', { sort: 'code', list: 'from' }], ['h', { sort: 'number', uom: 'm' }], ['hMin', { sort: 'number', uom: 'm' }], ['hMax', { sort: 'number', uom: 'm' }], ['hZwingend', { sort: 'number', uom: 'm' }]].map(([name, p]) => Object.assign({ name: String(name) }, control(p, String(name), names.labelOf(String(name)), say1(String(name)))));
            heights.push({ index: i, fields: own }); box.append(h('fieldset', { class: 'dm-stack-sm', 'data-xplan-height': String(i) }, h('legend', { text: 'Höhenangabe ' + (i + 1) }), own.map((f) => f.el), at ? basic.button({ label: t('xplan.height.remove'), icon: 'trash-2', size: 'sm', title: t('xplan.save.hint'), 'data-xplan-height-remove': String(i), onClick: () => run([{ do: 'height', id, index: i, values: null }], t('xplan.did.height.gone')) }) : null));
          }
        }
        const rest = all.filter((n) => !some.includes(n) && !edit.props(doc, node, n).length);
        const more = rest.length ? basic.select(t('xplan.more'), [{ value: '', label: t('xplan.more.choose') }].concat(rest.map((n) => ({ value: n, label: names.labelOf(n) }))), '', (/** @type {string} */ v) => { if (v) { s.extra.add(v); api.inspector(); } }, { 'data-xplan-more': '' }) : null;
        const save = () => {
          const out = []; for (const f of fields) if (f.value() !== f.was) out.push({ do: 'set', id, name: f.name, value: f.value() || null });
          if (purposes && purposes.value().join() !== purposes.had.join()) out.push({ do: 'purpose', id, codes: purposes.value() });
          for (const x of heights) { const values = {}; for (const f of x.fields) if (f.value() !== f.was) /** @type {any} */ (values)[f.name] = f.value() || null; if (Object.keys(values).length) out.push({ do: 'height', id, index: x.index, values }); }
          if (!out.length) { overlays.toast.show(t('xplan.err.same'), { kind: 'info' }); return; } void run(out, t('xplan.did.set', { name: nameOf(node) }));
        };
        parts.push(more, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('common.save'), icon: 'save', size: 'sm', title: t('xplan.save.hint'), 'data-xplan-save': '', onClick: save }),
          names.isArea(cls) && all.length ? basic.button({ label: t('xplan.height.add'), icon: 'plus', size: 'sm', title: t('xplan.height.add.tip'), 'data-xplan-height-add': '', onClick: () => { s.heights++; api.inspector(); } }) : null));
        return parts.filter(Boolean);
      }
      /** What an object is called in what is said of it. @param {any} node */
      function nameOf(node) { const doc = s.doc; const own = ['gliederung1', 'schluessel', 'name'].map((k) => { const x = edit.props(doc, node, k)[0]; return x ? docs.textOf(doc.text, x) : ''; }).find(Boolean); const word = names.isPlan(node.local) ? '' : names.isText(node.local) ? 'Textabschnitt' : classWord(node.local); return [word, own].filter(Boolean).join(' ') || node.local; }

      // ---- the map's tools --------------------------------------------------------------------------------------------------------
      /** A geometry of the map as GeoJSON in the file's system, its corners put on those the file has. @param {any} g an OpenLayers geometry */
      function inFile(g) {
        const handle = api.handle(); const doc = s.doc; const code = edit.crsOf(doc).code; const own = Number(String(handle.proj.getCode ? handle.proj.getCode() : handle.proj).replace(/^EPSG:/, '')) === code ? new handle.ol.format.GeoJSON().writeGeometryObject(g) : null;
        const walk = (/** @type {any} */ c) => (typeof c[0] === 'number' ? geo.fromWgs84(c[0], c[1], code) : c.map(walk)); let made = own;
        if (!made) { const w = new handle.ol.format.GeoJSON().writeGeometryObject(g, { featureProjection: handle.proj, dataProjection: 'EPSG:4326', decimals: 10 }); made = { type: w.type, coordinates: walk(/** @type {any} */ (w).coordinates) }; }
        if (JSON.stringify(made.coordinates).includes('null')) throw new Error(t('xplan.err.crs')); return edit.settle(doc, made);
      }
      function stopTool(redraw = true) {
        if (!tool) return; const x = tool; tool = null; const handle = x.handle; for (const i of x.interactions) handle.map.removeInteraction(i); for (const l of x.layers) handle.map.removeLayer(l); handle.setInteractive(true); handle.el.removeAttribute('data-xplan-tool'); if (api.tool) api.tool(); if (redraw) api.changed();
      }
      const accent = (/** @type {any} */ ol) => { const c = theme.tokens().accent; return new ol.style.Style({ stroke: new ol.style.Stroke({ color: c, width: 2 }), fill: new ol.style.Fill({ color: 'rgba(0,0,0,0)' }), image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: c }) }) }); };
      const rowId = (/** @type {any} */ f) => { const r = f.get('row'); return r ? idIn(r.objektid, s.doc) : ''; };
      /** Change an object's corners; one it shares with its neighbours moves in all of them. @param {string} id */
      function shape(id) {
        const handle = api.handle(); if (!handle) { say(new Error(t('xplan.err.map'))); return; } api.beforeTool(); stopTool(false); const ol = handle.ol;
        const feats = handle.areaSource.getFeatures().filter((/** @type {any} */ f) => rowId(f) === id); if (!feats.length) { say(new Error(t('xplan.err.noshape'))); return; }
        const mod = new ol.interaction.Modify({ source: handle.areaSource, deleteCondition: olMod.dropsCorner(ol) }); const changed = new Set(); mod.on('modifyend', (/** @type {any} */ e) => { for (const f of e.features.getArray()) if (rowId(f)) changed.add(rowId(f)); handle.syncAreas(); });
        const snap = new ol.interaction.Snap({ source: handle.areaSource }); const marks = olMod.cornerMarks(ol, feats, accent(ol)); marks.setZIndex(handle.nextZ()); handle.map.addLayer(marks); for (const i of [mod, snap]) handle.map.addInteraction(i); handle.setInteractive(false); handle.el.setAttribute('data-xplan-tool', 'shape');
        tool = { mode: 'shape', id, handle, interactions: [mod, snap], layers: [marks], changed }; started();
      }
      /** The shapes changed, as one step: each object once, though the reader has several rows of it. */
      async function saveShape() {
        const x = tool; if (!x || x.mode !== 'shape') return; if (!x.changed.size) { stopTool(); return; }
        try {
          // A text or a figure lies on the map where its area does, but has no shape in the file.
          const own = Array.from(x.changed).filter((id) => { const n = s.doc.byId.get(id); return n && edit.shapeNode(s.doc, n); }); const changes = own.map((id) => { const f = x.handle.areaSource.getFeatures().filter((/** @type {any} */ q) => rowId(q) === id); const row = f[0].get('row'); const shapes = f.filter((/** @type {any} */ q) => q.get('row') === row).map((/** @type {any} */ q) => q.getGeometry()); const list = shapes.map(inFile).flatMap((/** @type {any} */ g) => (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates])); return { do: 'shape', id, geometry: /Polygon/.test(shapes[0].getType()) ? { type: 'MultiPolygon', coordinates: list } : inFile(shapes[0]) }; });
          stopTool(false); if (!(await run(changes, t('xplan.did.shape', { n: changes.length })))) api.changed();
        } catch (err) { say(err); }
      }
      /** A line or an area drawn over the plan, for what is to be done with it. @param {string} mode @param {'Polygon'|'LineString'} type @param {string} id @param {(g: any) => Promise<any>} done */
      function sketch(mode, type, id, done) {
        const handle = api.handle(); if (!handle) { say(new Error(t('xplan.err.map'))); return; } api.beforeTool(); stopTool(false); const ol = handle.ol; const source = new ol.source.Vector(); const layer = new ol.layer.Vector({ source, style: accent(ol), zIndex: handle.nextZ() });
        const d = new ol.interaction.Draw({ source, type, style: accent(ol) }); const snap = new ol.interaction.Snap({ source: handle.areaSource }); handle.map.addLayer(layer); for (const i of [d, snap]) handle.map.addInteraction(i); handle.setInteractive(false); handle.el.setAttribute('data-xplan-tool', mode);
        d.on('drawend', (/** @type {any} */ e) => { const g = e.feature.getGeometry(); setTimeout(async () => { try { const shape1 = inFile(g); stopTool(false); if (!(await done(shape1))) api.changed(); } catch (err) { stopTool(); say(err); } }, 0); });
        tool = { mode, id, handle, interactions: [d, snap], layers: [layer], changed: new Set() }; started();
      }
      const split = (/** @type {string} */ id) => sketch('split', 'LineString', id, (line) => run([{ do: 'split', id, line }], t('xplan.did.split')));
      const cut = (/** @type {string} */ id) => sketch('cut', 'Polygon', id, (geometry) => run([{ do: 'cut', id, geometry, keep: s.keep === null ? covering(id) : s.keep }], t('xplan.did.cut')));
      const covering = (/** @type {string} */ id) => edit.props(s.doc, s.doc.byId.get(id), 'flaechenschluss').some((/** @type {any} */ x) => /^(true|1)$/.test(docs.textOf(s.doc.text, x)));
      /** The areas chosen that can be made one: two or more of one class. @returns {string[]} */
      function joinable() { const ids = Array.from(new Set((api.picked ? api.picked() : []).map((/** @type {any} */ r) => idIn(r.objektid, s.doc)).filter(Boolean))); const list = ids.map((id) => s.doc.byId.get(id)); return ids.length > 1 && list.every((n) => names.isArea(n.local) && n.local === list[0].local && edit.shapeNode(s.doc, n)) ? ids : []; }
      const joinAll = () => { const ids = joinable(); if (ids.length) void run([{ do: 'join', ids }], t('xplan.did.join', { n: ids.length })).then((got) => { if (got) api.pick(ids[0]); }); };
      /** Draw a new area of a class. @param {string} cls */
      function draw(cls) {
        const handle = api.handle(); if (!handle) { say(new Error(t('xplan.err.map'))); return; } api.beforeTool(); stopTool(false); const ol = handle.ol; const source = new ol.source.Vector(); const layer = new ol.layer.Vector({ source, style: accent(ol), zIndex: handle.nextZ() });
        const d = new ol.interaction.Draw({ source, type: 'Polygon', style: accent(ol), trace: true, traceSource: handle.areaSource }); const snap = new ol.interaction.Snap({ source: handle.areaSource }); handle.map.addLayer(layer); for (const i of [d, snap]) handle.map.addInteraction(i); handle.setInteractive(false); handle.el.setAttribute('data-xplan-tool', 'draw');
        d.on('drawend', (/** @type {any} */ e) => { const g = e.feature.getGeometry(); setTimeout(async () => { try { const geometry = inFile(g); stopTool(false); if (cls === EDGE) { const plan = s.doc.list.find((/** @type {any} */ n) => names.isPlan(n.local)); if (!(await run([{ do: 'shape', id: docs.idOf(plan), geometry }], t('xplan.did.add', { name: newWord(cls) })))) api.changed(); return; }
          const got = await run([Object.assign({ do: 'add', class: cls, geometry, covers: coversOf(cls) }, s.part ? { bereich: s.part } : {})], t('xplan.did.add', { name: classWord(cls) })); if (got && got.ids && got.ids[0]) api.pick(got.ids[0]); else api.changed(); } catch (err) { stopTool(); say(err); } }, 0); });
        tool = { mode: 'draw', handle, interactions: [d, snap], layers: [layer], changed: new Set() }; started();
      }
      const started = () => { api.inspector(); if (api.tool) api.tool(); };
      const coversOf = (/** @type {string} */ cls) => (s.covers === null ? cls !== 'BP_UeberbaubareGrundstuecksFlaeche' : s.covers);

      // ---- the sections -----------------------------------------------------------------------------------------------------------
      const quit = () => basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', title: t('xplan.cancel.tip'), 'data-xplan-tool-cancel': '', onClick: () => stopTool() });
      const failed = (/** @type {string} */ text) => [h('p', { class: 'dm-error dm-small', 'data-xplan-error': '', text })];
      /** The object chosen. @param {any} node */
      function objectPart(node) {
        const doc = s.doc; const id = docs.idOf(node); if (tool && tool.mode === 'shape') return [h('p', { class: 'dm-small', text: t('xplan.shape.hint') }), h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('xplan.shape.save'), icon: 'check', size: 'sm', title: t('xplan.save.hint'), variant: 'primary', 'data-xplan-shape-save': '', onClick: saveShape }), basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', title: t('xplan.cancel.tip'), 'data-xplan-shape-cancel': '', onClick: () => stopTool() }))];
        if (tool && tool.mode === 'split' && tool.id === id) return [h('p', { class: 'dm-small', text: t('xplan.split.hint') }), quit()];
        if (tool && tool.mode === 'cut' && tool.id === id) { const keep = /** @type {any} */ (h('dm-switch', { label: t('xplan.cut.keep'), help: t('xplan.cut.keep.help'), 'data-xplan-cut-keep': '' })); keep.checked = s.keep === null ? covering(id) : s.keep; keep.addEventListener('change', () => { s.keep = !!keep.checked; }); return [h('p', { class: 'dm-small', text: t('xplan.cut.hint') }), keep, quit()]; }
        const place = names.isText(node.local) ? null : edit.shapeNode(doc, node); const stiff = place && edit.curved(place); const parts = form(node); const area = !!place && names.isArea(node.local) && /Polygon|Surface/.test(place.local);
        const acts = [place && !names.isPlan(node.local) ? basic.button({ label: t('xplan.shape'), icon: 'spline', size: 'sm', title: t(stiff ? 'xplan.err.arc' : 'xplan.shape.tip'), disabled: stiff ? '' : null, 'data-xplan-shape': '', onClick: () => shape(id) }) : null,
          stiff ? basic.button({ label: t('xplan.straighten'), icon: 'spline', size: 'sm', title: t('xplan.straighten.tip'), 'data-xplan-straighten': '', onClick: () => run([{ do: 'straighten', id }], t('xplan.did.straighten')) }) : null,
          area && !stiff ? basic.button({ label: t('viewbar.split'), icon: 'scissors', size: 'sm', title: t('xplan.split.tip'), 'data-xplan-split': '', onClick: () => split(id) }) : null, area && !stiff ? basic.button({ label: t('xplan.cut'), icon: 'circle-dot', size: 'sm', title: t('xplan.cut.tip'), 'data-xplan-cut': '', onClick: () => cut(id) }) : null,
          names.isPlan(node.local) ? null : basic.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', title: t('xplan.remove.tip'), 'data-xplan-remove': '', onClick: () => run([{ do: 'remove', id }], t('xplan.did.remove', { name: nameOf(node) })) })];
        parts.push(h('div', { class: 'dm-row-wrap' }, acts));
        // The written provisions that go for this area.
        const texts = names.isArea(node.local) ? doc.list.filter((/** @type {any} */ n) => names.isText(n.local)) : []; if (texts.length) {
          const on = new Set(edit.props(doc, node, 'refTextInhalt').map(edit.target)); parts.push(h('fieldset', { class: 'dm-stack-sm', 'data-xplan-links': '' }, h('legend', { text: t('xplan.texts.for') }), texts.slice(0, 60).map((/** @type {any} */ x) => { const el = /** @type {any} */ (h('dm-switch', { label: textName(x) })); el.checked = on.has(docs.idOf(x)); el.addEventListener('change', () => run([{ do: 'link', id, text: docs.idOf(x), on: el.checked }], t(el.checked ? 'xplan.did.link' : 'xplan.did.unlink', { name: textName(x) }))); return el; })));
        }
        return parts;
      }
      function textName(/** @type {any} */ x) { const say1 = (/** @type {string} */ k) => { const p = edit.props(s.doc, x, k)[0]; return p ? docs.textOf(s.doc.text, p) : ''; }; const name = [say1('schluessel'), say1('text')].filter(Boolean).join(' ') || docs.idOf(x); return name.length > 70 ? name.slice(0, 69) + '…' : name; }
      /** The classes a new area of the plan can have. @returns {string[]} */
      function addable() { const plan = s.doc.list.find((/** @type {any} */ n) => names.isPlan(n.local)); if (plan && !edit.shapeNode(s.doc, plan)) return [EDGE]; const list = edit.ADDABLE.filter((c) => plan && c.slice(0, 2) === plan.local.slice(0, 2) && !names.absent(c, s.doc.version)); return list.filter((c, i) => list.findIndex((x) => classWord(x) === classWord(c)) === i); }
      /** A new area, and a new written provision. */
      function newPart() {
        const doc = s.doc; const list = addable(); if (!list.includes(s.newClass)) s.newClass = list[0] || '';
        if (tool && tool.mode === 'draw') return [h('p', { class: 'dm-small', text: t('xplan.draw.hint') }), basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', title: t('xplan.cancel.tip'), 'data-xplan-draw-cancel': '', onClick: () => stopTool() })];
        const areas = doc.list.filter((/** @type {any} */ n) => /^(BP|FP)_Bereich$/.test(n.local)); if (areas.length > 1 && !s.part) s.part = docs.idOf(areas[0]); if (areas.length < 2) s.part = '';
        const covers = /** @type {any} */ (h('dm-switch', { label: t('xplan.covers'), help: t('xplan.covers.help'), 'data-xplan-covers': '' })); covers.checked = coversOf(s.newClass); covers.addEventListener('change', () => { s.covers = !!covers.checked; });
        return [basic.select(t('xplan.new.class'), list.map((c) => ({ value: c, label: newWord(c) })), s.newClass, (/** @type {string} */ v) => { s.newClass = v; s.covers = null; api.inspector(); }, { 'data-xplan-new-class': '' }),
          s.newClass === EDGE ? h('p', { class: 'dm-help dm-small', 'data-xplan-edge-first': '', text: t('xplan.edge.first') }) : null, areas.length > 1 ? basic.select('Geltungsbereich', areas.map((/** @type {any} */ n) => ({ value: docs.idOf(n), label: [n, 'nummer', 'name'].slice(1).map((k) => { const x = edit.props(doc, n, /** @type {string} */ (k))[0]; return x ? docs.textOf(doc.text, x) : ''; }).filter(Boolean).join(' ') || docs.idOf(n) })), s.part, (/** @type {string} */ v) => { s.part = v; }, { 'data-xplan-new-part': '' }) : null,
          s.newClass === EDGE ? null : covers, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('xplan.draw'), icon: 'pen-tool', size: 'sm', title: t('xplan.draw.tip'), 'data-xplan-draw': '', onClick: () => draw(s.newClass) }), basic.button({ label: t('xplan.text.new'), icon: 'file-text', size: 'sm', title: t('xplan.text.new.tip'), 'data-xplan-text-new': '', onClick: newText }))].filter(Boolean);
      }
      async function newText() {
        const field = (/** @type {string} */ name, /** @type {any} */ attrs = {}) => /** @type {any} */ (h('dm-input', Object.assign({ label: names.labelOf(name), 'data-xplan-text': name }, attrs))); const [mark, words, law] = [field('schluessel'), field('text', { rows: '5' }), field('gesetzlicheGrundlage')];
        const ok = await overlays.dialog.open({ title: t('xplan.text.new'), body: h('div', { class: 'dm-stack' }, mark, words, law), actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', primary: true, value: true }] }); if (ok !== true) return;
        await run([{ do: 'text', values: { schluessel: String(mark.value || ''), text: String(words.value || ''), gesetzlicheGrundlage: String(law.value || '') } }], t('xplan.did.text'));
      }
      /** What has been changed since the plan was read in, and the app's checks of the file. */
      function statePart() {
        const ds = api.dataset(); const n = Number((ds.plan || {}).andrad) || 0; const parts = [h('p', { class: 'dm-small', 'data-xplan-changed': String(n), text: ((/** @type {string} */ own) => (n ? t('xplan.changed' + own, { n }) : t('xplan.unchanged' + own)))((ds.source || {}).kind === 'new' ? '.new' : '') })];
        if (n && !s.list) { const key = s.key; ops.changes(ds.id).then((list) => { if (s.key === key && !gone) { s.list = list; api.inspector(); } }, say); }
        if (D.require('data/xplan-whole').isAnswer(s.doc)) parts.push(h('p', { class: 'dm-small', text: t('xplan.whole.about') }), h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('xplan.whole'), icon: 'file-output', size: 'sm', title: t('xplan.whole.tip'), 'data-xplan-whole': '', onClick: () => void run([{ do: 'whole' }], t('xplan.did.whole')) })));
        if (s.list && s.list.length) parts.push(h('ul', { class: 'dm-small', 'data-xplan-changes': '' }, s.list.slice(0, 40).map((x) => h('li', { text: lineOf(x) }))), s.list.length > 40 ? h('p', { class: 'dm-help dm-xs', text: t('xplan.more.rows', { n: s.list.length - 40 }) }) : null);
        parts.push(h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('xplan.check'), icon: 'list-checks', size: 'sm', title: t('xplan.check.tip'), 'data-xplan-check': '', onClick: async () => { try { const text = s.doc.text; const got = await checks.check(text); if (gone || !s.doc || s.doc.text !== text) return; s.tried = got; api.inspector(); } catch (err) { say(err); } } })));
        if (s.tried) parts.push(checkBlock(s.tried)); return parts.filter(Boolean);
      }
      // ---- the view bar, in Rita ----------------------------------------------------------------------------------------------------
      /** The object chosen, and its shape when its corners can be moved. */
      function chosen() {
        const row = s.doc && api.selected(); const id = row ? idIn(row.objektid, s.doc) : ''; const node = id ? s.doc.byId.get(id) : null; if (!node || names.isPlan(node.local) || names.isText(node.local)) return null;
        const place = edit.shapeNode(s.doc, node); return { id, node, place, stiff: !place || edit.curved(place), area: !!place && /Polygon|Surface/.test(place.local) };
      }
      const stepBack = (/** @type {'undo'|'redo'} */ way) => async () => { try { stopTool(false); const label = await D.require('data/plan-edit')[way](api.dataset().id); ctx.shell.log(t(way === 'undo' ? 'bearbeta.undone' : 'plan.edit.redone', { label }), 'ok'); s.key = ''; api.changed(); } catch (err) { say(err); } };
      const toggle = (/** @type {string} */ mode, /** @type {() => void} */ on) => () => { if (tool && tool.mode === mode) { if (mode === 'shape') void saveShape(); else stopTool(); } else if (s.doc) on(); };
      /** The tools of the view bar (ui/components/view-bar) by their names there. @returns {Record<string, Function>} */
      const barActions = () => ({
        drawArea: toggle('draw', () => { const list = addable(); if (!list.includes(s.newClass)) s.newClass = list[0] || ''; if (s.newClass) draw(s.newClass); }), editVertices: toggle('shape', () => { const c = chosen(); if (c && !c.stiff) shape(c.id); }),
        split: toggle('split', () => { const c = chosen(); if (c && c.area && !c.stiff) split(c.id); }), hole: toggle('cut', () => { const c = chosen(); if (c && c.area && !c.stiff) cut(c.id); }), join: () => { if (!tool && s.doc) joinAll(); },
        remove: () => { const c = !tool && chosen(); if (c) void run([{ do: 'remove', id: c.id }], t('xplan.did.remove', { name: nameOf(c.node) })); }, undo: stepBack('undo'), redo: stepBack('redo'),
      });
      function barState() {
        const pressed = /** @type {string[]} */ ([]); const off = /** @type {string[]} */ ([]); const c = chosen(); const busy = !!tool || !s.doc; const id = api.dataset().id; const say1 = (/** @type {string} */ name, /** @type {boolean} */ on, /** @type {boolean} */ can) => { if (on) pressed.push(name); else if (!can) off.push(name); };
        say1('drawArea', !!tool && tool.mode === 'draw', !busy); say1('editVertices', !!tool && tool.mode === 'shape', !busy && !!c && !c.stiff); say1('split', !!tool && tool.mode === 'split', !busy && !!c && c.area && !c.stiff); say1('hole', !!tool && tool.mode === 'cut', !busy && !!c && c.area && !c.stiff); say1('join', false, !busy && joinable().length > 1); say1('remove', false, !busy && !!c); say1('undo', false, !busy && recipes.canUndo(id)); say1('redo', false, !busy && recipes.canRedo(id)); return { pressed, off };
      }
      const barAttrs = () => ({ drawArea: { title: t('xplan.draw.tip') }, editVertices: { title: t('xplan.shape.tip') }, split: { title: t('xplan.split.tip') }, hole: { title: t('xplan.cut.tip') }, join: { title: t('xplan.join.tip') }, remove: { title: t('xplan.remove.tip') } });
      const toolLabel = () => (!tool ? '' : tool.mode === 'draw' ? `${t('viewbar.drawArea')} · ${newWord(s.newClass)}` : t(tool.mode === 'shape' ? 'viewbar.editVertices' : tool.mode === 'split' ? 'viewbar.split' : 'xplan.cut'));
      return {
        barActions, barState, barAttrs, toolLabel, hint: () => (tool ? t(`xplan.${tool.mode}.hint`) : ''),
        /** The inspector's sections: [{id, heading, children, closed, attrs}]. */
        sections() {
          if (!ops.editable(api.dataset())) return []; load(); const doc = s.doc; const wrap = (/** @type {string} */ id, /** @type {string} */ heading, /** @type {any[]} */ children, closed = false) => ({ id: 'xplan-' + id, heading, children, closed, attrs: { ['data-xplan-section']: id } });
          if (!doc) return [wrap('state', t('xplan.title'), s.error ? failed(s.error) : [h('p', { class: 'dm-help dm-small', text: t('common.loading') })])];
          const row = api.selected(); const id = tool && tool.mode !== 'draw' ? tool.id : row ? idIn(row.objektid, doc) : ''; const node = id ? doc.byId.get(id) : null; const plan = doc.list.find((/** @type {any} */ n) => names.isPlan(n.local));
          const out = []; const many = joinable(); if (many.length) out.push(wrap('join', t('viewbar.join'), [h('p', { class: 'dm-small', text: t('xplan.join.about', { n: many.length, name: nameOf(doc.byId.get(many[0])) }) }), basic.button({ label: t('viewbar.join'), icon: 'combine', size: 'sm', title: t('xplan.join.tip'), 'data-xplan-join': '', onClick: joinAll })]));
          if (node && !names.isPlan(node.local)) out.push(wrap('object', t('xplan.object'), objectPart(node))); if (plan) out.push(wrap('plan', t('xplan.plan'), form(plan), !(node && names.isPlan(node.local)))); out.push(wrap('new', t('xplan.new'), newPart(), !(api.draw || (tool && tool.mode === 'draw'))), wrap('state', t('xplan.title'), statePart())); return out;
        },
        escape() { if (!tool) return false; stopTool(); return true; }, get busy() { return !!tool; }, get tool() { return tool; }, saveShape, shape, draw, split, cut,
        forget() { s.key = ''; }, destroy() { gone = true; if (tool) stopTool(false); },
      };
    }
    /** What the app's checks found, what they tried and what they did not. @param {any} r data/xplan-check */
    function checkBlock(r) {
      const wrong = r.findings.filter((/** @type {any} */ f) => f.level === 'wrong').length + r.more; const num = (/** @type {any} */ v) => (typeof v === 'number' ? i18n.formatNumber(Math.round(v * 100) / 100) : String(v === undefined ? '' : v));
      return h('div', { class: 'dm-stack-sm', role: 'status', 'data-xplan-tried': String(wrong) }, h('p', { class: wrong ? 'dm-error dm-small' : 'dm-small', text: wrong ? t('xplan.check.wrong', { n: wrong }) : t('xplan.check.none') }),
        r.findings.length ? h('ul', { class: 'dm-small' }, r.findings.slice(0, 60).map((/** @type {any} */ f) => h('li', { 'data-xplan-finding': f.what, text: (f.cls ? findingAt(f) + ': ' : '') + t('xplan.find.' + f.what, { name: f.name || '', value: num(f.value) }) }))) : null,
        r.findings.length + r.more > 60 ? h('p', { class: 'dm-help dm-xs', text: t('xplan.more.rows', { n: r.findings.length + r.more - 60 }) }) : null,
        h('p', { class: 'dm-help dm-xs', 'data-xplan-tried-what': '', text: t('xplan.check.tried', { what: r.tried.filter((/** @type {string} */ k) => k !== 'cover' || r.cover === 'tried').map((/** @type {string} */ k) => t('xplan.tried.' + k)).join(', ') }) }),
        r.cover !== 'tried' ? h('p', { class: 'dm-help dm-xs', text: t('xplan.cover.' + r.cover) }) : null,
        h('p', { class: 'dm-help dm-xs', 'data-xplan-untried': '', text: t('xplan.check.untried', { what: r.untried.map((/** @type {string} */ k) => t('xplan.untried.' + k)).join(', ') }) }),
        r.unknown.objects || r.unknown.props || r.seen.curved ? h('p', { class: 'dm-help dm-xs', text: /** @type {Array<[string, number]>} */ ([['objects', r.unknown.objects], ['props', r.unknown.props], ['curved', r.seen.curved]]).filter(([, n]) => n).map(([key, n]) => t('xplan.check.unknown.' + key, { n })).join(' ') }) : null);
    }
    return { create, wordOf, classWord, idIn, lineOf, checkBlock };
  });
})();
