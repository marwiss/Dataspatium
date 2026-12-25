// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Korsning under Väg och spår (Väg 30, P-1964, IFC 4.3): the road that runs through and the one that comes in are chosen, or clicked where
 * they meet, and ui/bearbeta/junction-form asks for the rest. The geometry and the dialog are loaded when they are first asked for.
 * What `line-tools` lends it: its lines, the ground and the steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/junction-tool', ['ui/base', 'ui/basic'], (base, basic) => {
    const { t } = base;
    const STATE = () => ({ line: '', side: '', form: /** @type {any} */ (null) });
    /** @param {any} kit build-tools' @param {any} lent line-tools': st, lines, lineNow, pickLine, ops, land, attr, label, choose, note, old, blocked, nearest, curve, flat, world */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.junction; let busy = false;
      const usable = () => lent.lines().filter((/** @type {any} */ x) => x.line && !x.edge);
      const pair = () => { const all = usable(); const main = all.find((/** @type {any} */ x) => String(x.ref) === o.line) || all[0] || null; const rest = all.filter((/** @type {any} */ x) => x !== main); const side = rest.find((/** @type {any} */ x) => String(x.ref) === o.side) || rest[0] || null; o.line = main ? String(main.ref) : ''; o.side = side ? String(side.ref) : ''; return { main, side, all, rest }; };
      /** What reads the sides of the layers along each line, in the file and of the steps (P-2220). @param {any[]} list @param {any[]} ops */
      async function bodies(list, ops) {
        const redraw = D.require('data/road-redraw'); const src = kit.options.alongLine ? kit.options.alongLine() : null; const file = src ? await src.lines() : []; const got = new Map();
        for (const x of list) { const own = file.find((/** @type {any} */ a) => x.names.includes(a.guid) || x.names.includes(String(a.id))); got.set(x, redraw.layersAlong(ops, x.names, own ? (await src.things(own.id)).swept : [])); }
        return (/** @type {any} */ x, /** @type {number} */ d) => redraw.sidesAt(got.get(x) || [], d);
      }
      /** The markings painted on what lies along the lines, in the file and of the steps. @param {any[]} list */
      async function marks(list) {
        const writing = D.require('data/junction-steps'); const src = kit.options.alongLine ? kit.options.alongLine() : null; const file = src ? await src.lines() : []; const things = [];
        for (const a of file) if (list.some((x) => x.names.includes(a.guid) || x.names.includes(String(a.id)))) things.push(await src.things(a.id));
        return writing.marksOf(lent.ops(), things);
      }
      /** The dialog for the two lines, at the crossing nearest a point. @param {number[]|null} near */
      async function ask(near) {
        s.error = ''; if (lent.blocked() || busy) { kit.render(); return; } const { main, side } = pair(); if (!side) { s.error = t('model.edit.junction.two'); kit.render(); return; }
        busy = true;
        try {
          const [form, writing] = await D.ensure(['junction'], () => [D.require('ui/bearbeta/junction-form'), D.require('data/junction-steps')]); o.form = o.form || form.STATE();
          const ops = lent.ops(); const src = kit.options.alignments ? kit.options.alignments() : null; const places = kit.options.facilities ? kit.options.facilities() || [] : []; const spatial = ops.filter((/** @type {any} */ op) => op.tool === 'create_spatial');
          await form.open({ state: o.form, main, side, near, pavement: lent.st.sweep.pavement, names: places.concat(spatial).map((/** @type {any} */ x) => String(x.name || '')),
            roads: places.filter((/** @type {any} */ x) => /^IfcRoad$/i.test(x.type || '')).map((/** @type {any} */ x) => ({ ref: x.guid, name: x.name || 'IfcRoad' })).concat(spatial.filter((/** @type {any} */ op) => op.ifc_class === 'IfcRoad' && op.ref && !places.some((/** @type {any} */ x) => x.name === op.name)).map((/** @type {any} */ op) => ({ ref: op.ref, name: op.name }))),
            materials: (kit.options.materials ? kit.options.materials() : []).concat(ops.filter((/** @type {any} */ op) => op.tool === 'set_material_style').map((/** @type {any} */ op) => op.material)),
            ground: lent.land, body: () => bodies([main, side], ops), runs: async () => writing.runsOf(lent.ops(), src && src.sweptAll ? await src.sweptAll() : []), marks: () => marks([main, side]),
            save: (/** @type {any[]} */ steps) => { s.error = ''; const ok = kit.addAll(steps); const error = ok ? '' : s.error; s.error = ''; return error; } });
        } catch (err) { D.log('junction', err); s.error = String((err && /** @type {any} */ (err).message) || err); } finally { busy = false; kit.render(); }
      }
      return {
        /** A click chooses the line nearest it as the one that comes in, when that is not the road that runs through, and opens the dialog there. @param {number[]} q */
        place(q) {
          if (lent.blocked()) return; const { main, rest } = pair(); if (!rest.length) { s.error = t('model.edit.junction.two'); return; } const w = lent.world(q);
          const near = rest.map((/** @type {any} */ x) => ({ x, d: Math.abs(lent.nearest(x.line, w).left) })).sort((/** @type {any} */ a, /** @type {any} */ b) => a.d - b.d)[0]; if (main) o.side = String(near.x.ref); void ask(w);
        },
        sketch() { const { main, side } = pair(); return [main, side].filter(Boolean).map((/** @type {any} */ x) => ({ pts: lent.curve(x.line), high: true })); },
        fields() {
          const old = lent.old(); if (old) return old; const { all, rest } = pair(); const { attr, label, choose, note } = lent; if (all.length < 2) return [note('two', t('model.edit.junction.two'))];
          const by = (/** @type {string} */ v) => (all.find((/** @type {any} */ x) => String(x.ref) === v) || { name: v }).name;
          return [choose('line', all.map((/** @type {any} */ x) => String(x.ref)), by), choose('side', rest.map((/** @type {any} */ x) => String(x.ref)), by), basic.button({ label: label('go'), icon: 'check', size: 'sm', ...attr('go'), onClick: () => { void ask(null); } })];
        },
        step: () => 'model.edit.junction.pick', choices: () => [t('model.edit.new.junction')],
      };
    }
    return { create, STATE };
  });
})();
