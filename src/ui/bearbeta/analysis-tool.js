// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Analysmodell (P-764), one of ui/bearbeta/build-tools' tools: a line member from point to point, a surface member by its corners, or a
 * node with its support where you click, at a height over the storey. Another height for the end gives a column (the same point twice) or
 * a brace. Av markerade makes members of the marked beams, columns, slabs and walls along their centre lines and middle planes, each
 * standing for its element; ends near each other meet in one node. The members go into the analysis model chosen, or a new one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/analysis-tool', ['ui/base', 'ui/basic', 'data/model-analysis'], (base, basic, analysis) => {
    const { t, i18n, h } = base;
    const WHAT = ['line', 'surface', 'node']; const SUPPORTS = ['fixed', 'pinned', 'height']; const HINGES = { hinge: ['ry', 'rz'], ball: ['rx', 'ry', 'rz'] };
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    /** How near a node a point is the node's own, as the core's NODE_NEAR (metres). */
    const NEAR = 1e-3;
    /** How far a point lies from the stretch a–b. @param {number[]} a @param {number[]} b @param {number[]} p */
    const off = (a, b, p) => { const d = b.map((v, i) => v - a[i]); const l2 = d.reduce((n, v) => n + v * v, 0); const k = l2 ? Math.max(0, Math.min(1, d.reduce((n, v, i) => n + v * (p[i] - a[i]), 0) / l2)) : 0; return Math.hypot(...d.map((v, i) => a[i] + k * v - p[i])); };
    const same = (a, b) => !!a && Math.hypot(...a.map((v, i) => v - b[i])) < 1e-6;

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { what: 'line', model: '', z: 0, z2: 0, support: 'pinned', type: '', thickness: '', start: '', end: '', gather: 0.3, said: '' };
      let facts = /** @type {any} */ (null); let known = ''; let busy = false;
      const words = () => (D.has('ai/write-analysis') ? D.require('ai/write-analysis') : { LINES: [], SURFACES: [] });
      const ops = () => { const got = kit.options.ops ? kit.options.ops() || [] : []; return D.has('ai/many-steps') ? D.require('ai/many-steps').each(got) : got; };
      /** Reads the file's analysis models once for each file. */
      function load() {
        const src = kit.options.analysis ? kit.options.analysis() : null; const key = src ? src.key : '-';
        if (key === known) return;
        known = key; facts = null;
        if (!src) return;
        void (async () => {
          try { const got = await src.read(); if (known !== key) return; facts = got; } catch (err) { if (known !== key) return; D.log('analysis-tool', err); if (s.tool === 'analysis') s.error = String((err && err.message) || err); }
          kit.render(); if (kit.options.redraft) kit.options.redraft();
        })();
      }
      const state = () => { load(); return facts ? analysis.stateOf(facts, ops()) : null; };
      const modelOf = (now) => now.models.find((m) => m.id === st.model) || now.models[0] || null;
      /** The building a new model serves: the only one, or that of the storey worked on, since a neighbour's house is a building too; null when neither tells. @param {any} now */
      function houseOf(now) {
        if (now.buildings.length < 2) return now.buildings[0] || null;
        const at = kit.storey ? kit.storey() : null; const name = String((at && at.building) || '').trim().toLowerCase();
        const mine = name ? now.buildings.filter((b) => String(b.name).trim().toLowerCase() === name) : [];
        return mine.length === 1 ? mine[0] : null;
      }
      /** The model's axes: the model's own, or the building's for a new one; null when they cannot be known yet. */
      function frameOf(now) {
        const model = modelOf(now);
        if (model) return model.frame;
        const house = houseOf(now);
        if (!house && now.buildings.length) { s.error = t('model.edit.analysis.which'); return null; }
        return (house || { frame: analysis.WORLD }).frame;
      }
      /** A point of the storey in the model's axes. */
      const local = (frame, p) => analysis.fromWorld(frame, kit.toModel(p)).map(tidy);
      /** The parts put in the model, which is made first when there is none; refused, nothing is made. @param {any} now @param {Array<{tool: string, args: any}>} parts */
      function give(now, parts) {
        const model = modelOf(now); const forms = D.require('ui/bearbeta/analysis-forms'); const taken = /** @type {string[]} */ ([]);
        // Those without a name of their own get one in the person's language; the core's own are Node, Member and Surface.
        parts = parts.map((p) => { if (p.args.name) return p; const name = analysis.freeName(now, model ? model.id : null, p.tool === 'create_structural_connection' ? 'node' : p.args.outline ? 'surface' : 'line', taken); taken.push(name); return { tool: p.tool, args: Object.assign({}, p.args, { name }) }; });
        const ends = analysis.endNames(now, model ? model.id : null, parts.map((p) => p.args)); parts = parts.map((p, i) => (ends[i] ? { tool: p.tool, args: Object.assign({}, p.args, { node_names: ends[i] }) } : p));
        const what = (p) => (p.tool === 'create_structural_connection' ? 'node' : 'line'); const full = (p, id) => forms.stepNew(what(p), Object.assign({ model: id }, p.args)).args;
        if (model) return kit.addAll(parts.map((p) => ({ tool: p.tool, args: full(p, model.id) })));
        const first = forms.stepNew('model', { name: t('model.edit.analysis.name'), predefined_type: 'LOADING_3D', building: (houseOf(now) || { id: null }).id });
        return kit.addAll([first].concat(parts.map((p) => ({ tool: p.tool, args: (/** @type {string[]} */ refs) => full(p, refs[0]) }))));
      }
      function ready() {
        const now = state();
        if (!now || !D.has('ui/bearbeta/analysis-forms') || !D.has('ai/write-analysis')) { s.error = t('model.edit.loading'); return null; }
        return now;
      }
      const lineArgs = () => ({ predefined_type: st.type || null, start_release: HINGES[st.start] || null, end_release: HINGES[st.end] || null });
      const done = (pts) => { s.drawn.push(...pts.map((p) => p.slice(0, 2))); s.chain = []; st.said = ''; };
      /** @param {number[]} q */
      function place(q) {
        const last = s.chain[s.chain.length - 1];
        if (st.what === 'surface') {
          const p = [q[0], q[1], st.z]; const first = s.chain[0];
          if (s.chain.length >= 3 && (same(first, p) || same(last, p))) { end(); return; }
          if (!same(last, p)) s.chain = s.chain.concat([p]);
          return;
        }
        if (st.what === 'line' && !last) { s.chain = [[q[0], q[1], st.z]]; return; }
        const now = ready(); const frame = now && frameOf(now);
        if (!frame) return;
        if (st.what === 'node') {
          const p = [q[0], q[1], st.z]; const at = local(frame, p); const held = st.support ? Object.assign({}, analysis.SUPPORTS[st.support]) : null;
          const model = modelOf(now); const mine = model ? analysis.under(now, model.id) : { nodes: [], members: [] };
          // Where a node lies already it is given the support; one that a member of the change set made has no name to go by yet.
          const there = mine.nodes.find((n) => n.at && Math.hypot(...n.at.map((v, i) => v - at[i])) <= NEAR);
          if (there && (!there.id || !held)) { s.error = t(there.id ? 'model.edit.analysis.node.there' : 'model.edit.analysis.node.made', { name: there.name || '' }); return; }
          if (there) { if (kit.addAll([{ tool: 'edit_structural_item', args: { id: there.id, support: held } }])) done([p]); return; }
          const on = mine.members.filter((m) => m.id && m.kind === 'line' && m.start && m.end && off(m.start, m.end, at) <= NEAR).map((m) => m.id);
          if (!give(now, [{ tool: 'create_structural_connection', args: { at, support: held, members: on.length ? on : null } }])) return;
          done([p]); if (!on.length) st.said = t('model.edit.analysis.node.loose');
          return;
        }
        const p = [q[0], q[1], st.z2];
        if (same(last, p)) { s.error = t('model.edit.analysis.upright'); return; }
        if (!give(now, [{ tool: 'create_structural_member', args: Object.assign({ start: local(frame, last), end: local(frame, p) }, lineArgs()) }])) return;
        done([last, p]);
        // The next line goes on from this one's end while both lie at one height.
        if (st.z2 === st.z) s.chain = [p];
      }
      /** The surface member made of its corners, or a line's chain let go; refused, it keeps them. */
      function end() {
        if (st.what !== 'surface') { s.chain = []; return; }
        if (s.chain.length < 3) return;
        const now = ready(); const frame = now && frameOf(now);
        if (!frame) return;
        const thickness = Number(String(st.thickness).replace(',', '.')) || null;
        if (give(now, [{ tool: 'create_structural_member', args: { outline: s.chain.map((p) => local(frame, p)), thickness, predefined_type: st.type || null } }])) done(s.chain);
      }
      /** Members of the marked elements, all or none, and a word on those left out. */
      async function fromMarked() {
        const ids = (kit.options.marked ? kit.options.marked() : []) || [];
        if (!ids.length) { s.error = t('model.edit.analysis.marked.none'); kit.render(); return false; }
        const now = ready(); const frame = now && frameOf(now);
        if (!frame || busy) { kit.render(); return false; }
        busy = true;
        try {
          const shapes = []; for (const id of ids) { const f = await kit.options.shapeOf(id); if (f) shapes.push(f); }
          const model = modelOf(now); const mine = model ? analysis.under(now, model.id) : { nodes: [], members: [] };
          const got = analysis.fromElements(shapes, { frame, nodes: mine.nodes.map((n) => n.at).filter(Boolean), gather: st.gather, taken: new Set(mine.members.map((m) => m.element).filter(Boolean)) });
          const ok = got.members.length && give(now, got.members.map((m) => ({ tool: 'create_structural_member', args: Object.assign({ name: m.name, element: m.element }, m.outline ? { outline: m.outline, thickness: m.thickness } : { start: m.start, end: m.end }) })));
          const left = got.left.map((x) => `${x.name} (${t('model.edit.analysis.left.' + x.why)})`);
          if (ok || !got.members.length) st.said = [t('model.edit.analysis.made', { n: ok ? got.members.length : 0 }), left.length ? t('model.edit.analysis.left', { list: left.slice(0, 10).join(', ') + (left.length > 10 ? ' …' : '') }) : ''].filter(Boolean).join(' ');
          return !!ok;
        } catch (err) { s.error = String((err && err.message) || err); return false; } finally { busy = false; kit.render(); }
      }
      function sketch() {
        const pts = s.chain.concat(s.hover && s.chain.length ? [[s.hover[0], s.hover[1], st.what === 'line' ? st.z2 : st.z]] : []);
        if (pts.length < 2) return [];
        const a = pts[pts.length - 2]; const b = pts[pts.length - 1];
        return [{ high: true, pts: st.what === 'surface' && pts.length > 2 ? pts.concat([pts[0]]) : pts, at: b, label: i18n.formatNumber(Math.hypot(...a.map((v, i) => v - b[i])), { maximumFractionDigits: 2 }) + ' m' }];
      }
      const attr = (key) => ({ title: t(`model.edit.analysis.${key}.tip`), 'data-model-tools-build': 'analysis.' + key });
      const num = (key, zero, then) => kit.num(t('model.edit.analysis.' + key), st[key], attr(key), (v) => { const was = st[key]; st[key] = v; if (then) then(was, v); kit.render(); }, zero);
      const choose = (key, list, say) => basic.select(t('model.edit.analysis.' + key), list.map((v) => ({ value: v, label: say(v) })), st[key], (v) => { st[key] = v; if (key === 'what') { s.chain = []; st.type = ''; } s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      /** The options used most. @returns {any[]} */
      function fields() {
        const now = state(); const line = st.what === 'line'; const model = now && modelOf(now); if (model) st.model = model.id;
        return [now && now.models.length > 1 ? choose('model', now.models.map((m) => m.id), (v) => now.models.find((m) => m.id === v).name || v) : null, choose('what', WHAT, (v) => t('model.edit.analysis.what.' + v)),
          num('z', 'signed', (was, v) => { if (st.z2 === was) st.z2 = v; }), line ? num('z2', 'signed') : null,
          st.what === 'node' ? choose('support', [''].concat(SUPPORTS), (v) => t('analysis.support.' + (v || 'none'))) : null,
          basic.button({ label: t('model.edit.analysis.marked'), icon: 'box', size: 'sm', title: t('model.edit.analysis.marked.tip'), disabled: busy ? '' : null, 'data-model-tools-build': 'analysis.marked', onClick: () => { void fromMarked(); } }),
          st.said ? h('span', { class: 'dm-help dm-xs', role: 'status', 'data-model-tools-build': 'analysis.said', text: st.said }) : null];
      }
      /** The options used seldom, under Fler alternativ. */
      function more() {
        const line = st.what === 'line'; const list = line ? words().LINES : words().SURFACES; const release = (v) => t('analysis.release.' + (v || 'none'));
        return [st.what !== 'node' && list.length ? choose('type', [''].concat(list), (v) => t('ai.change.analysis.member.' + (v || list[0]))) : null, ...(line ? [choose('start', ['', 'hinge', 'ball'], release), choose('end', ['', 'hinge', 'ball'], release)] : []),
          st.what === 'surface' ? kit.optionalNumber(t('model.edit.analysis.thickness'), st, 'thickness', attr('thickness')) : null, num('gather', true)].filter(Boolean);
      }
      /**
       * What the steps make or change, for the plan's draft (viz/ol-storey setDraft), while they wait in Ändringar; the file's own parts
       * are read first. @param {(p: number[]) => number[]} plane a point of the file in the plan @param {number} low @param {number} high the storey's heights
       */
      function draft(plane, low, high) {
        const now = ops().some((op) => /structural/.test(op.tool)) ? state() : null;
        return now ? analysis.marksOf(facts, now).filter((x) => x.z[0] <= high + 0.01 && x.z[1] >= low - 0.01).map((x) => ({ [x.closed ? 'outline' : 'line']: x.pts.map((p) => plane(p).slice(0, 2)), site: true, ref: x.ref })) : [];
      }
      const step = () => (st.what === 'node' ? 'model.edit.analysis.node' : st.what === 'line' ? (s.chain.length ? 'model.edit.analysis.line.next' : 'model.edit.analysis.line.first') : s.chain.length >= 3 ? 'model.edit.analysis.surface.end' : s.chain.length ? 'model.edit.slab.next' : 'model.edit.analysis.surface.first');
      /** @param {(key: string, value: any) => string} say */
      const choices = (say) => [t('model.edit.analysis.what.' + st.what), say('model.edit.analysis.z', st.z), st.what === 'line' && st.z2 !== st.z ? say('model.edit.analysis.z2', st.z2) : '', st.what === 'node' ? t('analysis.support.' + (st.support || 'none')) : ''];
      /** The model's own nodes on the storey, to snap to. */
      function points() {
        const now = facts ? state() : null; const model = now && modelOf(now);
        return model ? analysis.under(now, model.id).nodes.filter((n) => n.at).slice(0, 2000).map((n) => kit.fromModel(analysis.toWorld(model.frame, n.at)).slice(0, 2)) : [];
      }
      return { state: st, place, end, sketch, fields, more, step, choices, points, fromMarked, draft, proposed: () => false, leave: () => { st.said = ''; } };
    }
    return { WHAT, create };
  });
})();
