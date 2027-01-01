// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bygg upp i delar, one of ui/bearbeta/form-tools' tools (P-2643, core 1.134.0; floors and roof faces since 1.138.0, walls that lean or curve since 1.151.0, with studs too and under a roof since 1.155.0; in a slab that falls toward drains over a level underside one layer takes up the fall, since 1.156.0, with joists under it since 1.177.0): the walls marked get studs, insulation, sheets and what else
 * their layers are, by one rule per layer that data/layer-parts proposes and the person changes, with the number of objects told before, of slabs as the core makes them (1.178.0, P-3313); and
 * Tillbaka till skikt, which makes one body of a wall built up so again. Walls marked together have the same layers. What the way back would
 * lose the core says by name, and the person says that it may. What one of the changes not yet saved took back can be built up again as it
 * was, by the rules the core read from its parts (core 1.175.0, P-3293).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/layer-parts-tool', ['ui/base', 'ui/basic', 'data/layer-parts', 'ai/model-ops'], (base, basic, layerParts, catalogue) => {
    const { t, h, i18n } = base;
    const NEWER = { layerparts: 'layers_to_parts' };
    const ICONS = { layerparts: 'stud-wall' };
    const WALL = /^Ifc(Wall|Slab)/; const SLAB = /^IfcSlab/; /** Walls read at a time. */ const READ = 200; /** Slabs counted without being asked. */ const AHEAD = 5;
    const CATEGORIES = (catalogue.ENUMS && catalogue.ENUMS.material_categories) || ['wood', 'steel'];
    const is = (/** @type {string} */ name) => Object.prototype.hasOwnProperty.call(NEWER, name);
    const typed = (/** @type {any} */ v) => { const x = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
    /** About how long a curved wall is: its axis, else half the way round its outline, less its thickness. @param {any} f @param {any} item @param {any[]} layers */
    function alongOf(f, item, layers) {
      if (f.axis.long > 0) return f.axis.long;
      const ring = (item.profile && item.profile.ring) || []; const round = ring.reduce((/** @type {number} */ n, /** @type {number[]} */ p, /** @type {number} */ i) => { const q = ring[(i + 1) % ring.length]; return n + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
      return Math.max(0, round / 2 - layers.reduce((n, l) => n + (l.thickness || 0), 0));
    }
    /** What data/layer-parts takes of a wall, from its shape's facts (data/ifc-shape). @param {any} id @param {any} f */
    function wallOf(id, f) {
      const pts = (f && f.axis && f.axis.pts) || []; const length = pts.length > 1 ? Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) : 0;
      const wall = !SLAB.test(String((f && f.type) || '')); const own = (f && f.items && f.items[0]) || {}; /** What a cut body was before the cut, by which its parts are laid out and then cut (core 1.176.0). */ const item = own.kind === 'boolean' && own.first ? own.first : own; const curved = wall && !!(f && f.axis && !f.axis.ids);
      const body = f && SLAB.test(String(f.type || '')) ? item.profile || {} : null; /** Falls toward drains: no joist is proposed in what follows the fall. */ const bent = !!body && !body.ring && !(f && f.keptForm);
      const long = curved ? alongOf(f, item, (f && f.layerRows) || []) : length; const openings = ((f && f.wallOpenings) || []).map((/** @type {any} */ o) => (o.chord > 0 && curved ? Object.assign({}, o, { from: (o.from + o.width / 2) * long / o.chord - o.width / 2 }) : o));
      return Object.assign({ id, layers: (f && f.layerRows) || null, length: long, bent, openings, ...(bent && f && f.levelUnder ? { uneven: true } : {}), built: !!(f && f.keptForm), parts: ((f && f.parts) || []).length }, body ? { slab: true } : {});
    }

    /** @param {any} kit form-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { layerparts: { rules: /** @type {any[]} */ ([]), lose: false, taper: '' } };
      let got = /** @type {{key: string, busy: boolean, walls: any[], set: string, bent: boolean}} */ ({ key: '', busy: false, walls: [], set: '', bent: false });
      const walls = () => kit.marked().filter((/** @type {any} */ id) => !kit.typeOf || WALL.test(String(kit.typeOf(id) || '')));
      /** Reads the marked walls once for each choice; the rules proposed are kept while the layers are the same. */
      function load() {
        const ids = walls(); const key = `${kit.datasetId ? kit.datasetId() : ''}|${kit.ops ? kit.ops().length : 0}|${ids.join()}`; if (key === got.key) return;
        const mine = got = { key, busy: !!ids.length, walls: [], set: got.set, bent: got.bent }; if (!mine.busy) return;
        void (async () => {
          const list = [];
          for (const id of ids.slice(0, READ)) { try { list.push(wallOf(id, await kit.shapeOf(id))); } catch (err) { D.log('layer-parts-tool', 'a wall was not read', err); list.push(wallOf(id, null)); } if (got !== mine) return; }
          mine.busy = false; mine.walls = list;
          const first = list.find((w) => w.layers); const set = first ? JSON.stringify(first.layers) : '';
          const bent = list.some((w) => w.bent); // no joists in what follows the fall, so a layer that would have had them is one part
          if (set !== mine.set || bent !== mine.bent) { mine.set = set; mine.bent = bent; st.layerparts.taper = first ? String(layerParts.taperOf(first.layers) || '') : ''; const under = (/** @type {any} */ r) => !!first && first.uneven && r.layer > Number(st.layerparts.taper || Infinity); st.layerparts.rules = first ? layerParts.propose(first.layers).map((r) => Object.assign({}, r, bent && r.as === 'frame' && !under(r) ? { as: r.fill ? 'insulation' : 'solid' } : {}, { width: r.width || '', material: r.material || '', direction: '', category: 'wood', plates: String(r.top_plates || 1) })) : []; }
          if (got === mine && s.tool === 'layerparts') kit.render();
        })();
      }
      /** Why the marked walls cannot be built up together, as a key, or ''. */
      function hindered() {
        const list = got.walls;
        if (!walls().length) return 'pick'; if (got.busy) return 'reading';
        if (list.some((w) => w.slab) && list.some((w) => !w.slab)) return 'kinds';
        if (list.some((w) => w.built) && list.some((w) => !w.built)) return 'mixed';
        if (list.every((w) => w.built)) return '';
        if (list.some((w) => !w.layers)) return 'nolayers';
        if (list.some((w) => w.uneven) && list.some((w) => !w.uneven)) return 'falls';
        return list.some((w) => JSON.stringify(w.layers) !== got.set) ? 'differ' : '';
      }
      const slab = () => got.walls.length > 0 && got.walls.every((w) => w.slab);
      /** Whether the slabs fall over a level underside, so that one layer is thinner toward the drains. */
      const uneven = () => slab() && got.walls.every((w) => w.uneven);
      const back = () => got.walls.length > 0 && got.walls.every((w) => w.built);
      /** Whether each of the marked was taken back to layers by a change not yet saved and not built up since. */
      const taken = () => {
        const ids = walls(); const all = (kit.allOps || kit.ops || (() => []))();
        return ids.length > 0 && ids.every((/** @type {any} */ id) => (all.filter((/** @type {any} */ op) => /^(layers_to_parts|parts_to_layers)$/.test(op.tool) && (op.ids || []).some((/** @type {any} */ x) => String(x) === String(id))).pop() || {}).tool === 'parts_to_layers');
      };
      /** Whether a layer may be sheets of a width: not the one that takes up the fall. @param {any} r */
      const wideOf = (r) => (r.as === 'sheet' || r.as === 'cladding') && !(uneven() && String(r.layer) === st.layerparts.taper);
      /** The rules as the step has them. @returns {any[]} */
      const rules = () => st.layerparts.rules.map((r) => {
        if (r.as === 'frame') { const material = r.material.trim() || null; return { layer: r.layer, as: 'frame', spacing: r.spacing || layerParts.FRAME.spacing, thickness: r.thickness || layerParts.FRAME.thickness, top_plates: slab() ? null : Number(r.plates), header: null, fill: !!r.fill, width: null, material, material_category: material && r.category ? r.category : null, ...(slab() ? { direction: typed(r.direction) } : {}) }; }
        const wide = wideOf(r) ? typed(r.width) : null;
        return { layer: r.layer, as: r.as, spacing: null, thickness: null, top_plates: null, header: null, fill: null, width: wide, material: null, material_category: null, ...(uneven() && String(r.layer) === st.layerparts.taper ? { taper: true } : {}) };
      });
      function build() {
        s.error = ''; const why = hindered(); if (why) { s.error = label(why); return; }
        const list = rules(); if (list.some((r) => r.fill && !r.material)) { s.error = label('material.needed'); return; }
        if (list.every((r) => r.as === 'none')) { s.error = t('model.edit.layerparts.nothing'); return; }
        if (uneven() && !list.some((r) => r.taper && r.as !== 'none')) { s.error = label('taper.needed'); return; }
        const step = { ids: got.walls.map((w) => w.id), layers: list }; const sum = slab() ? known(asked()) : { all: layerParts.total(got.walls, list.map((r) => Object.assign({}, r, { width: r.width > 0 ? r.width : null }))).all };
        if (sum && sum.refused) { s.error = sum.refused; return; }
        if (sum && sum.all) layerParts.remember(step, sum.all);
        if (kit.add('layers_to_parts', step)) kit.letGo(kit.view ? kit.view() : {});
      }
      function again() { s.error = ''; if (taken() && kit.add('layers_to_parts', { ids: walls(), layers: null })) kit.letGo(kit.view ? kit.view() : {}); }
      function restore() {
        s.error = ''; if (hindered() || !back()) return;
        if (kit.add('parts_to_layers', { ids: got.walls.map((w) => w.id), lose: st.layerparts.lose || null })) { st.layerparts.lose = false; kit.letGo(kit.view ? kit.view() : {}); }
      }
      /** A click on a wall marks it, for the form to show. @param {any} view @param {any} id */
      function click(view, id) {
        if (view.typeOf && !WALL.test(String(view.typeOf(id) || ''))) { s.error = t('model.edit.layerparts.pick'); return; }
        s.error = ''; if (view.select) view.select([id]); kit.render();
      }
      /** The marked are shown in the form; nothing is made before its button. */
      const take = () => { load(); return true; };

      /** The words for a slab, where it has its own. @param {string} key @param {any} [p] */
      const said = (key, p) => { const own = `model.edit.layerparts.${key}`; return t(slab() && i18n.has(own + '.slab') ? own + '.slab' : own, p); };
      const attr = (/** @type {string} */ key, /** @type {any} */ more) => Object.assign({ title: said(key + '.tip'), 'data-model-tools-form': `layerparts.${key}` }, more || {});
      const label = (/** @type {string} */ key, /** @type {any} */ p) => said(key, p);
      const note = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { class: 'dm-help dm-xs', role: 'status', 'data-model-tools-form': 'layerparts.' + key, text });
      const mm = (/** @type {number} */ v) => i18n.formatNumber(Math.round(v * 10000) / 10);
      /** One layer: what it becomes, and what a frame or a sheet needs besides. @param {any} r @param {any} layer */
      function row(r, layer) {
        const name = layer.name || t('object.layer', { n: r.layer }); const at = String(r.layer);
        const out = [basic.select(label('layer', { n: r.layer, name, mm: mm(layer.thickness) }), layerParts.KINDS.map((/** @type {string} */ v) => ({ value: v, label: label('as.' + v) })), r.as,
          (/** @type {string} */ v) => { r.as = v; if (v === 'frame') Object.assign(r, { spacing: r.spacing || layerParts.FRAME.spacing, thickness: r.thickness || layerParts.FRAME.thickness }); s.error = ''; kit.render(); }, attr('layer', { 'data-layer-part': at }))];
        if (r.as === 'frame') {
          const fill = /** @type {any} */ (h('dm-switch', Object.assign({ label: label('fill', { name }) }, attr('fill')))); fill.checked = !!r.fill; fill.addEventListener('change', () => { r.fill = !!fill.checked; kit.render(); });
          out.push(kit.num(label('spacing'), r.spacing, attr('spacing', { step: '0.05' }), (/** @type {number} */ v) => { r.spacing = v; kit.render(); }), kit.num(label('thickness'), r.thickness, attr('thickness', { step: '0.005' }), (/** @type {number} */ v) => { r.thickness = v; kit.render(); }),
            slab() ? kit.optionalNumber(label('direction'), r, 'direction', attr('direction')) : basic.select(label('plates'), ['1', '2'].map((v) => ({ value: v, label: v })), r.plates, (/** @type {string} */ v) => { r.plates = v; kit.render(); }, attr('plates', { inline: '' })), fill,
            kit.textField(label('material'), r, 'material', attr('material')), basic.select(label('category'), CATEGORIES.map((/** @type {string} */ v) => ({ value: v, label: t('element.edit.category.' + v) })), r.category, (/** @type {string} */ v) => { r.category = v; }, attr('category', { inline: '' })));
        }
        if (wideOf(r)) {
          const width = kit.optionalNumber(label('width', { n: r.layer }), r, 'width', attr('width', { placeholder: label('width.none') }));
          // The count follows what is typed; the rule takes it when the field is left.
          width.addEventListener('input', () => { const was = r.width; r.width = String(width.value || ''); recount(); r.width = was; });
          width.addEventListener('change', recount);
          out.push(width);
        }
        return out;
      }
      /** The count written again in its place, without drawing the form anew. */
      let shown = /** @type {(HTMLElement|null)[]} */ ([]);
      function recount() { place(told()); }
      /** @param {(HTMLElement|null)[]} now */
      function place(now) { const old = shown[0]; if (!old || !old.isConnected) return; shown.slice(1).forEach((x) => { if (x) x.remove(); }); old.replaceWith(.../** @type {HTMLElement[]} */ (now.filter(Boolean))); shown = now; }
      /** What the core said that slabs become, by what was asked: the last answer is kept while the rules are the same. */
      let count = /** @type {{key: string, busy: boolean, sum: any}} */ ({ key: '', busy: false, sum: null }); let timer = /** @type {any} */ (0);
      /** The question to the core: the slabs, their rules and the steps before, which change them. */
      const asked = () => { const ids = got.walls.map((w) => w.id); const layers = rules().map((r) => Object.assign({}, r, { width: r.width > 0 ? r.width : null }, r.fill && !r.material ? { material: '-' } : {})); return { ids, layers, key: JSON.stringify([got.key, layers, (kit.allOps || kit.ops || (() => []))().length]) }; };
      const known = (/** @type {{key: string}} */ q) => (count.key === q.key && !count.busy ? count.sum : null);
      /** Asks the core and writes the answer in the count's place. @param {ReturnType<typeof asked>} q @param {number} after milliseconds */
      function ask(q, after) {
        clearTimeout(timer); const mine = count = { key: q.key, busy: true, sum: null };
        timer = setTimeout(async () => {
          let sum = /** @type {any} */ ({ failed: true });
          try {
            const out = await kit.partsOf(q.ids, q.layers); const { refusalOf } = await D.ensure(['ai'], () => D.require('ai/core-words')); const no = out && (out.refused || (out.slabs.find((/** @type {any} */ x) => x.refused) || {}).refused);
            if (no) sum = { refused: refusalOf(no) };
            else if (out) { sum = { all: 0, by: {} }; for (const x of out.slabs) { sum.all += x.parts; for (const [k, v] of Object.entries(x.made)) sum.by[k] = (sum.by[k] || 0) + v; } sum.many = sum.all >= layerParts.MANY; }
          } catch (err) { D.log('layer-parts-tool', 'the parts were not counted', err); }
          if (count !== mine) return; mine.busy = false; mine.sum = sum; place(lines(sum));
        }, after);
      }
      /** A count in words, or why the slabs cannot be built up so. @param {any} sum @returns {(HTMLElement|null)[]} */
      function lines(sum) {
        if (sum.failed) return [note('count', label('count.failed'))]; if (sum.refused) return [note('count', sum.refused)];
        const kinds = Object.entries(sum.by).map(([k, n]) => label('count.' + k, { n: i18n.formatNumber(/** @type {number} */ (n)) })).join(', ');
        return [note('count', label('count', { n: i18n.formatNumber(sum.all), walls: i18n.formatNumber(got.walls.length), kinds })), sum.many ? note('many', label('many')) : null];
      }
      /** About how many objects are made, by kind, and a warning for very many. */
      function told() {
        if (!slab()) return lines(layerParts.total(got.walls, rules().map((r) => Object.assign({}, r, { width: r.width > 0 ? r.width : null }))));
        const q = asked(); const sum = known(q); if (sum) return lines(sum); if (!kit.partsOf || q.layers.every((r) => r.as === 'none')) { clearTimeout(timer); count = { key: '', busy: false, sum: null }; return [note('count', '')]; }
        // Python is never started by a form that is drawn: then the person asks for the count.
        if (count.key !== q.key && got.walls.length <= AHEAD && kit.partsAtHand && kit.partsAtHand()) ask(q, 500);
        if (count.key === q.key) return [note('count', label('counting'))];
        return [basic.button({ label: label('countnow'), icon: 'list-ordered', size: 'sm', variant: 'ghost', title: label('countnow.tip'), 'data-model-tools-form': 'layerparts.countnow', onClick: () => { ask(asked(), 0); place([note('count', label('counting'))]); } })];
      }
      /** The tool's options. @returns {any[]} */
      function fields() {
        load(); const why = hindered(); const asItWas = !got.busy && taken() ? basic.button({ label: label('again'), icon: 'redo-2', size: 'sm', title: label('again.tip'), 'data-model-tools-form': 'layerparts.again', onClick: () => { again(); kit.render(); } }) : null;
        if (why) return [note(why, label(why)), asItWas].filter(Boolean);
        if (back()) {
          const lose = /** @type {any} */ (h('dm-switch', Object.assign({ label: label('lose') }, attr('lose')))); lose.checked = st.layerparts.lose; lose.addEventListener('change', () => { st.layerparts.lose = !!lose.checked; });
          return [note('built', label('built', { walls: i18n.formatNumber(got.walls.length), n: i18n.formatNumber(got.walls.reduce((a, w) => a + w.parts, 0)) })), lose,
            basic.button({ label: label('back'), icon: 'undo-2', size: 'sm', title: label('back.tip'), 'data-model-tools-form': 'layerparts.back', onClick: () => { restore(); kit.render(); } }), asItWas].filter(Boolean);
        }
        const layers = got.walls[0].layers;
        return [...st.layerparts.rules.flatMap((r, i) => row(r, layers[i])), uneven() ? basic.select(label('taper'), st.layerparts.rules.filter((r) => r.as !== 'none').map((r) => ({ value: String(r.layer), label: label('layer', { n: r.layer, name: layers[r.layer - 1].name || t('object.layer', { n: r.layer }), mm: mm(layers[r.layer - 1].thickness) }) })), st.layerparts.taper, (/** @type {string} */ v) => { st.layerparts.taper = v; s.error = ''; kit.render(); }, attr('taper')) : null,
          ...(shown = told()),
          basic.button({ label: label('go'), icon: 'check', size: 'sm', title: label('go.tip'), 'data-model-tools-form': 'layerparts.go', onClick: () => { build(); kit.render(); } }), asItWas].filter(Boolean);
      }
      const step = () => { const why = hindered(); const key = `model.edit.layerparts.${why || (back() ? 'step.back' : 'step')}`; return slab() && i18n.has(key + '.slab') ? key + '.slab' : key; };
      const choices = () => (back() || !got.walls.length ? [] : st.layerparts.rules.filter((r) => r.as !== 'none').map((r) => label('as.' + r.as)));
      return { state: st, click, take, fields, step, choices };
    }
    return { NEWER, ICONS, is, wallOf, create };
  });
})();
