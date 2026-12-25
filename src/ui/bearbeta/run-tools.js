// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Three tools of ui/bearbeta/form-tools that take elements by clicks (P-753, core 1.62.0):
 *
 * - Rördelar (create_fitting, split_segment): two pipes, ducts or cable carriers clicked meet in a bend or a transition, a run and
 *   then its branch in a tee, or its two branches in a cross, a cap closes the end nearest the click, and one clicked is cut in two there, or
 *   so many metres from its start. Sätt in (insert_in_segment, P-1598) puts a valve, a damper or a meter in the pipe where it is clicked, and
 *   Fall (set_run_fall, P-1599) lets the pipes rise from the outlet clicked, which stays where it is.
 *   Ändra mått (resize_run, P-1600) gives the pipe clicked, its whole run or its whole system another size, with the fittings made anew.
 *   Flödesriktning (edit_port along, P-1871) sends the flow of the run towards the end clicked, up to the next branch.
 *   Portar (P-1782, ui/bearbeta/port-tool) gives what is clicked, of any class, the ports it lacks.
 * - Regelstomme (create_wall_framing): the wall clicked gets its studs, plates and headers. They do not follow the wall.
 * - Byglar (create_stirrups): the beam or the column clicked gets its stirrups (ui/bearbeta/bar-fields has the bar's own fields).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/run-tools', ['ui/base', 'ui/basic', 'data/run-line', 'ui/bearbeta/bar-fields', 'ai/model-ops', 'data/port-uses', 'ui/bearbeta/fitout-tool', 'data/insulation', 'ui/bearbeta/port-tool'], (base, basic, runLine, barFields, catalogue, portUses, fitout, insulation, portTool) => {
    const { t, i18n } = base;
    /** Each tool's operation, and its icon. */
    const NEWER = { fitting: 'create_fitting', framing: 'create_wall_framing', stirrups: 'create_stirrups' };
    const ICONS = { fitting: 'link', framing: 'chart-bar-big', stirrups: 'braces' };
    const KINDS = ['bend', 'transition', 'tee', 'cross', 'cap', 'insert', 'fall', 'flow', 'resize', 'split', 'port']; const LATER = /** @type {Record<string, string>} */ ({ insert: 'insert_in_segment', fall: 'set_run_fall', resize: 'resize_run' });
    /** How far from the outlet a fall reaches: all that flows to it, or the run clicked to its next branch. */
    const EXTENTS = ['all', 'run']; const REACH = ['given', 'run', 'system']; const SECTIONS = ['round', 'square'];
    /** What Sätt in puts in a pipe or a duct, by its PredefinedType: its class, in what, its length and its width as so many times the pipe's. @type {Record<string, {cls: string, kind: string, least: number, long: number, wide: number}>} */
    const PARTS = Object.fromEntries([['IfcValve', 'PIPE', ['ISOLATING', 'REGULATING', 'CHECK', 'PRESSUREREDUCING'], 0.06, 2, 1.5], ['IfcDamper', 'DUCT', ['CONTROLDAMPER', 'BALANCINGDAMPER', 'FIREDAMPER', 'BACKDRAFTDAMPER'], 0.12, 0.5, 1.1], ['IfcFlowMeter', 'PIPE', ['WATERMETER', 'GASMETER'], 0.11, 3, 1.8]]
      .flatMap(([cls, kind, types, least, long, wide]) => /** @type {string[]} */ (types).map((type) => [type, { cls, kind, least, long, wide }])));
    /** What a click takes one of, and the core's least length of a segment. */
    const PLACED = ['split', 'insert', 'cap', 'fall', 'flow', 'resize', 'port']; const LEAST = 0.011; const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const SEGMENT = /^Ifc(Pipe|Duct|CableCarrier|Cable|Flow)Segment/; const WALL = /^IfcWall/; const STRAIGHT = /^Ifc(Beam|Column|Member|Pile|Footing|BuildingElementProxy)/;
    const CATEGORIES = (catalogue.ENUMS && catalogue.ENUMS.material_categories) || ['wood', 'steel'];
    const typed = (v) => { const x = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
    const is = (name) => Object.prototype.hasOwnProperty.call(NEWER, name);

    /** @param {any} kit form-tools', with `shapeOf(id)` (data/ifc-shape's facts) */
    function create(kit) {
      const { s } = kit;
      const st = { fitting: { kind: 'bend', radius: '', length: '', at: '', gap: 0, name: '', part: 'ISOLATING', reverse: false, fall: 1, extent: 'all', reach: 'run', section: 'round', diameter: 0.05, width: 0.4, height: 0.2, wall: '' },
        framing: { spacing: 0.6, thickness: 0.045, layer: '', plates: '1', header: '', name: '', material: '', category: 'wood' },
        stirrups: Object.assign(barFields.start(8), { spacing: 0.2, cover: 30, hook: '', start: '', end: '' }) };
      const ports = portTool.create(kit, st.fitting);
      /** The shape of the element clicked first, for where a click cuts it. @type {Promise<any>} */ let shape = Promise.resolve(null);
      const fits = (view, id, re) => !view.typeOf || re.test(String(view.typeOf(id) || ''));
      const name = (o) => String(o.name || '').trim() || null;

      /** @param {any} view @param {any} id the element clicked @param {number} x @param {number} y */
      function click(view, id, x, y) {
        if (s.tool === 'framing' || s.tool === 'stirrups') {
          // What waits in Ändringar lies over something else that is in the model: it is said to wait, not to be the wrong thing (G593).
          if (!fits(view, id, s.tool === 'framing' ? WALL : STRAIGHT) && view.draftOn && view.draftOn(x, y)) { s.error = t('model.edit.miss.draft'); return; }
          if (s.tool === 'framing') frame(view, id); else stirrups(view, id); return;
        }
        const o = st.fitting; const type = view.typeOf ? String(view.typeOf(id) || '') : 'IfcPipeSegment';
        if (o.kind === 'port') { if (view.typeOf && !D.require('analysis/network-checks').isPart(type)) s.error = t('model.edit.fitting.port.unread'); else void ports.click(view, id, x, y); return; }
        // The outlet may be what the run ends in: a floor drain, a pump, a chamber.
        if (o.kind === 'fall' ? !runLine.isFlow(type) || /Fitting$/i.test(type) : !fits(view, id, SEGMENT)) { s.error = t(['fall', 'flow'].includes(o.kind) ? `model.edit.fitting.${o.kind}.click` : 'model.edit.fitting.pick'); return; }
        if (o.kind === 'fall' && !SEGMENT.test(type)) { if (kit.add('set_run_fall', { outlet: id, per_mille: o.fall * 10, ids: null })) kit.letGo(view); return; }
        if (o.kind === 'resize') { void resize(view, id); return; }
        if (PLACED.includes(o.kind)) { void placed(view, id, x, y); return; }
        if (s.picked === null) { s.picked = id; s.group = [id]; if (view.select) view.select([id]); return; }
        if (String(id) === String(s.picked)) return;
        const kindOf = (/** @type {any} */ x) => (SEGMENT.exec(String((view.typeOf && view.typeOf(x)) || '')) || [])[1]; const [first, second] = [o.kind === 'cross' && s.group.length ? s.group[0] : s.picked, id].map(kindOf);
        if (first && second && first !== second && first !== 'Flow' && second !== 'Flow') { s.error = t('model.edit.fitting.mixed'); return; }
        if (o.kind === 'cross' && s.group.length < 3) {
          if (s.group.some((/** @type {any} */ g) => String(g) === String(id))) return;
          s.group = s.group.concat([id]); if (view.select) view.select(s.group.slice()); if (s.group.length < 3) return;
        }
        if (kit.add('create_fitting', { kind: o.kind, segments: o.kind === 'cross' ? s.group.slice() : [s.picked, id], radius: o.kind === 'bend' ? typed(o.radius) : null, length: o.kind === 'bend' ? null : typed(o.length), name: name(o), type: null, predefined_type: null })) kit.letGo(view);
      }
      /** Dela, Lock and Sätt in: at the distance typed, else where the click lies along the element. */
      async function placed(view, id, x, y) {
        const o = st.fitting; const { kind } = o; let at = ['cap', 'fall', 'flow'].includes(kind) ? null : typed(o.at); let facts = /** @type {any} */ (null); let line = /** @type {any} */ (null);
        if (at === null || kind === 'insert') {
          const ray = view.rayIfc ? view.rayIfc(x, y) : null;
          shape = Promise.resolve(kit.shapeOf ? kit.shapeOf(id) : null).catch(() => null);
          const mine = shape; facts = await mine; line = runLine.lineOf(facts);
          if (s.tool !== 'fitting' || shape !== mine || o.kind !== kind) return;
          if (at === null) at = line && ray ? runLine.along(line, ray, s.grid > 0 ? s.grid : 0) : null;
        }
        if (kind === 'fall') { await fall(view, id, line && at !== null ? at > line.length / 2 : null); kit.render(); return; }
        if (kind === 'flow') { if (!line || at === null) s.error = t('model.edit.fitting.cap.where'); else if (flowTo(id, at > line.length / 2)) kit.letGo(view); kit.render(); return; }
        if (kind === 'cap') {
          if (!line || at === null) s.error = t('model.edit.fitting.cap.where');
          else if (kit.add('create_fitting', { kind, segments: [id], radius: null, length: typed(o.length), end: at < line.length / 2 ? 'start' : 'end', name: name(o), type: null, predefined_type: null })) kit.letGo(view);
        } else if (at === null || !(at > 0 || (at === 0 && kind === 'insert'))) s.error = t('model.edit.fitting.at.needed');
        else if (kind === 'insert') { if (insert(id, at, facts, line, String(view.typeOf ? view.typeOf(id) || '' : ''))) kit.letGo(view); }
        else if (kit.add('split_segment', { id, at, gap: o.gap > 0 ? o.gap : null })) kit.letGo(view);
        kit.render();
      }
      /** Ändra mått: the pipes marked when the one clicked is among them, else it alone; a wall that is not given stays as thick as it is. @param {any} view @param {any} id */
      async function resize(view, id) {
        const o = Object.assign({}, st.fitting); const marked = kit.marked ? kit.marked() : []; const ids = marked.some((/** @type {any} */ m) => String(m) === String(id)) ? marked.filter((/** @type {any} */ m) => fits(view, m, SEGMENT)) : [id]; let wall = typed(o.wall);
        if (wall === null) {
          shape = Promise.resolve(kit.shapeOf ? kit.shapeOf(id) : null).catch(() => null); const mine = shape; const facts = await mine; if (s.tool !== 'fitting' || st.fitting.kind !== 'resize' || shape !== mine) return;
          const p = facts && Array.isArray(facts.items) && facts.items[0] ? facts.items[0].profile : null; wall = (p && ((p.sizes && p.sizes.wall) || (p.round && p.round.wall))) || 0;
        }
        const round = o.section === 'round'; const least = round ? o.diameter / 2 : Math.min(o.width, o.height) / 2;
        if (!(least > 0)) s.error = t('model.edit.fitting.resize.needed'); else if (/** @type {number} */ (wall) >= least) s.error = t('model.edit.fitting.resize.wall');
        else if (kit.add('resize_run', { ids, shape: { profile: (round ? 'circle' : 'rectangle') + (wall ? '_hollow' : ''), x: round ? null : o.width, y: round ? null : o.height, radius: round ? tidy(o.diameter / 2) : null, wall: wall || null }, extent: o.reach, radius: null, length: null })) kit.letGo(view);
        kit.render();
      }
      /** Fall from the end of a pipe nearest the click (`last`), by its port where the file read has it, else by the pipe, whose flow the core reads. @param {any} view @param {any} id @param {boolean|null} last */
      async function fall(view, id, last) {
        const o = Object.assign({}, st.fitting); const runs = kit.runs ? kit.runs() : null; const mine = runs && last !== null ? runs.segs.find((/** @type {any} */ x) => x.ids.includes(String(id))) : null; let ids = /** @type {any[]|null} */ (null);
        if (o.extent === 'run') {
          try { const got = await insulation.read(kit.datasetId()); ids = insulation.partsOf(got, [id], 'run').filter((/** @type {any} */ x) => SEGMENT.test(got.net.nodes.get(x).typ) || /SEGMENT$/i.test(got.net.nodes.get(x).typ)); } catch (err) { D.log('run-tools', 'the run was not read', err); }
          if (s.tool !== 'fitting' || st.fitting.kind !== 'fall') return; if (!ids || !ids.length) ids = [id];
        }
        if (kit.add('set_run_fall', { outlet: (mine && mine.ends && mine.ends[last ? 1 : 0]) || id, per_mille: tidy(o.fall * 10), ids })) kit.letGo(view);
      }
      /** Flödesriktning: the flow of the whole run goes towards the end of the pipe nearest the click (`last`), out through its port there, or in through the one at its other end. @param {any} id @param {boolean} last */
      function flowTo(id, last) {
        const runs = kit.runs ? kit.runs() : null; const mine = runs ? runs.segs.find((/** @type {any} */ x) => x.ids.includes(String(id))) : null; const ends = (mine && mine.ends) || [];
        const out = ends[last ? 1 : 0]; const port = out || ends[last ? 0 : 1]; if (!port) { s.error = t('model.edit.fitting.flow.none'); return false; }
        return kit.add('edit_port', { port, name: null, flow_direction: out ? 'SOURCE' : 'SINK', predefined_type: null, system_type: null, object_type: null, at: null, connected: null, along: true });
      }
      /**
       * Sätt in: the part made at its place in the pipe, with its ports when the pipe's flow is known (else the core gives it two), a type of its size,
       * and put in the pipe, all one Ångra. @param {any} id @param {number} at metres along the pipe @param {any} facts @param {any} line @param {string} cls the pipe's class
       */
      function insert(id, at, facts, line, cls) {
        const o = st.fitting; const p = PARTS[o.part]; const first = facts && Array.isArray(facts.items) ? facts.items[0] : null; const profile = first && first.profile; const old = /^IFC2X3/i.test(kit.schema ? kit.schema() || '' : '');
        const round = profile && (profile.round || (profile.kind === 'circle' && profile.sizes.radius ? { radius: profile.sizes.radius } : null)); const ring = (profile && profile.ring) || [];
        const size = (/** @type {number} */ k) => (ring.length ? Math.max(...ring.map((/** @type {number[]} */ q) => q[k])) - Math.min(...ring.map((/** @type {number[]} */ q) => q[k])) : 0); const [w, d] = round ? [2 * round.radius, 2 * round.radius] : [size(0), size(1)];
        if (!line || !(w > 0) || !(d > 0)) { s.error = t('model.edit.fitting.insert.unread'); return false; }
        const says = /Duct/i.test(cls) ? 'DUCT' : /Pipe/i.test(cls) ? 'PIPE' : /Cable/i.test(cls) ? 'CABLE' : ''; if (says && says !== p.kind) { s.error = t('model.edit.fitting.insert.wrong.' + p.kind); return false; }
        const long = typed(o.length) || tidy(Math.max(p.least, Math.round(p.long * Math.max(w, d) * 100) / 100));
        // Beside a bend or an end it is moved along to where there is room for it.
        const on = line.stretches.find((/** @type {any} */ x) => at <= x.to + 1e-6) || line.stretches[line.stretches.length - 1]; const low = on.from + long / 2 + LEAST; const high = on.to - long / 2 - LEAST;
        if (low > high) { s.error = t('model.edit.fitting.insert.room', { long: i18n.formatNumber(long), has: i18n.formatNumber(on.to - on.from, { maximumFractionDigits: 3 }) }); return false; }
        const where = tidy(Math.min(high, Math.max(low, at))); const k = (where - on.from) / (on.to - on.from); const at3 = [0, 1, 2].map((i) => on.a[i] + (on.b[i] - on.a[i]) * k); const [q, r] = [at3, [0, 1, 2].map((i) => at3[i] + on.b[i] - on.a[i])].map(kit.fromModel);
        const word = t('model.edit.fitting.part.' + o.part); const turn = Math.hypot(r[0] - q[0], r[1] - q[1]) > 0.01 ? Math.atan2(r[1] - q[1], r[0] - q[0]) * 180 / Math.PI : 0; const wide = (/** @type {number} */ v) => tidy(Math.round(v * p.wide * 1000) / 1000);
        const shape = Object.assign({ profile: round ? 'circle' : 'rectangle', x: round ? null : wide(w), y: round ? null : wide(d), radius: round ? tidy(wide(w) / 2) : null, outline: null, wall: null, flange: null, fillet: null, section: null, path: null }, { depth: long, along: 'x' });
        const make = { tool: 'create_element', word, args: { storey: kit.storeyArg(), ifc_class: old ? 'IfcFlowController' : p.cls, predefined_type: old ? null : o.part, object_type: old ? word : null, type: null, name: name(o) || word, at: [tidy(q[0]), tidy(q[1])], z: tidy(q[2]), rotation: tidy(turn), shape } };
        const runs = kit.runs ? kit.runs() : null; const mine = runs && runs.segs.find((/** @type {any} */ x) => x.ids.includes(String(id))); const flow = mine ? mine.flow : ''; const uses = old || !['along', 'against'].includes(flow) ? [] : portUses.usesOf(p.cls, o.part);
        const ports = uses.map((u, i) => ({ tool: 'create_port', args: (/** @type {any[]} */ refs) => ({ element: refs[0], name: u.name, flow_direction: u.flow, predefined_type: p.kind, system_type: mine.system || null, object_type: null, at: [i ? long : 0, 0, 0] }) }));
        const into = { tool: 'insert_in_segment', args: (/** @type {any[]} */ refs) => ({ id, at: where, element: refs[0], reverse: o.reverse || null }) };
        const own = kit.pieceTypes ? kit.pieceTypes() : [];
        return kit.addAll(old ? [make, ...ports, into] : fitout.typed([make, ...ports, into], kit.ops ? kit.ops() : [], own));
      }
      function frame(view, id) {
        if (!fits(view, id, WALL)) { s.error = t('model.edit.framing.pick'); return; }
        const o = st.framing; const material = o.material.trim() || null;
        kit.add('create_wall_framing', { id, spacing: o.spacing, thickness: o.thickness, layer: typed(o.layer), top_plates: Number(o.plates), header: typed(o.header), name: name(o), material, material_category: material && o.category ? o.category : null });
      }
      function stirrups(view, id) {
        if (!fits(view, id, STRAIGHT)) { s.error = t('model.edit.stirrups.pick'); return; }
        const o = st.stirrups; const bar = barFields.argsOf(o);
        if (bar.error) { s.error = bar.error; return; }
        kit.add('create_stirrups', Object.assign({ id, spacing: o.spacing, cover: o.cover / 1000, hook: typed(o.hook), start: typed(o.start), end: typed(o.end), part_of: null }, bar.args, { name: bar.args.name || t('model.edit.tool.stirrups') }));
      }

      const attr = (key, more) => Object.assign({ title: t(`model.edit.${s.tool}.${key}.tip`), 'data-model-tools-form': `${s.tool}.${key}` }, more || {});
      const label = (key) => t(`model.edit.${s.tool}.${key}`);
      const choose = (o, key, values, say) => basic.select(label(key), values.map((v) => ({ value: v, label: say(v) })), o[key], (v) => { o[key] = v; s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const num = (o, key, more, zero) => kit.num(label(key), o[key], attr(key, more), (v) => { o[key] = v; }, zero);
      const free = (o, key) => kit.optionalNumber(label(key), o, key, attr(key));
      /** The tool's options. @returns {any[]} */
      function fields() {
        const o = st[s.tool];
        if (s.tool === 'fitting') {
          const turned = /** @type {any} */ (o.kind === 'insert' ? base.h('dm-switch', Object.assign({ label: label('reverse') }, attr('reverse'))) : null);
          if (turned) { turned.checked = o.reverse; turned.addEventListener('change', () => { o.reverse = !!turned.checked; kit.render(); }); }
          const kind = choose(o, 'kind', KINDS.filter((k) => !LATER[k] || catalogue.OPERATIONS[LATER[k]]), (v) => t('model.edit.fitting.kind.' + v)); if (o.kind === 'port') return [kind, ...ports.fields()];
          return [kind, turned ? choose(o, 'part', Object.keys(PARTS), (v) => t('model.edit.fitting.part.' + v)) : null, turned ? free(o, 'at') : null, turned, ...(o.kind === 'resize' ? [choose(o, 'reach', REACH, (v) => t('model.edit.fitting.reach.' + v)), choose(o, 'section', SECTIONS, (v) => t('model.edit.pipe.section.' + v)), ...(o.section === 'round' ? [num(o, 'diameter', { step: '0.005' })] : [num(o, 'width', {}), num(o, 'height', {})]), free(o, 'wall')] : o.kind === 'fall' ? [num(o, 'fall', { step: '0.5' }, true), choose(o, 'extent', EXTENTS, (v) => t('model.edit.fitting.extent.' + v))] : o.kind === 'flow' ? [] : o.kind === 'split' ? [free(o, 'at'), num(o, 'gap', { step: '0.01' }, true)] : [free(o, o.kind === 'bend' ? 'radius' : 'length'), kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-form': 'fitting.name' })])];
        }
        if (s.tool === 'framing') {
          return [num(o, 'spacing'), num(o, 'thickness', { step: '0.005' }), free(o, 'layer'), choose(o, 'plates', ['1', '2'], (v) => v), free(o, 'header'), kit.textField(label('material'), o, 'material', attr('material')), choose(o, 'category', CATEGORIES, (v) => t('element.edit.category.' + v)),
            kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-form': 'framing.name' })];
        }
        return [bars().diameter, num(o, 'spacing'), num(o, 'cover', { step: '5' }, true), free(o, 'start'), free(o, 'end'), free(o, 'hook')];
      }
      const bars = () => barFields.fields(kit, st.stirrups, 'data-model-tools-form', 'stirrups');
      /** The bar's options used seldom, under Fler alternativ as Armeringsjärn has them. */
      const more = () => (s.tool === 'stirrups' ? bars().rest : []);
      /** The key of what to click next. */
      const step = () => (s.tool !== 'fitting' ? `model.edit.${s.tool}.pick` : st.fitting.kind === 'split' ? 'model.edit.fitting.cut' : st.fitting.kind === 'port' ? ports.step() : ['cap', 'insert', 'fall', 'flow', 'resize'].includes(st.fitting.kind) ? `model.edit.fitting.${st.fitting.kind}.click` : ['tee', 'cross'].includes(st.fitting.kind) ? (s.picked === null ? 'model.edit.fitting.run' : s.group.length > 1 ? 'model.edit.fitting.branch2' : 'model.edit.fitting.branch') : s.picked === null ? 'model.edit.fitting.pick' : 'model.edit.fitting.second');
      /** The choices made, for the line at the bottom of the view. */
      const choices = () => (s.tool === 'fitting' ? [t('model.edit.fitting.kind.' + st.fitting.kind)].concat(st.fitting.kind === 'insert' ? [t('model.edit.fitting.part.' + st.fitting.part)] : []) : s.tool === 'framing' ? [`${label('spacing')} ${i18n.formatNumber(st.framing.spacing)}`] : [`Ø${i18n.formatNumber(st.stirrups.diameter)} mm`, `${label('spacing')} ${i18n.formatNumber(st.stirrups.spacing)}`]);
      return { state: st, click, fields, more, step, choices };
    }
    return { NEWER, ICONS, KINDS, PLACED, PARTS, is, create };
  });
})();
