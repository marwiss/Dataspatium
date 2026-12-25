// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The quiet word after a step that leaves something almost done (P-998): a line for each, with a button that puts it right and one that
 * lets it be, never a dialog. Under the steps in Ändringar for a model's walls (data/near-walls), and in the inspector for the shape
 * chosen while a map layer or a comprehensive plan is drawn in (data/near-shapes). Nothing is changed without a press.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/near-notes', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    /** The most lines shown; the rest are counted. */
    const MOST = 3;
    /** What the person let be while the page is open. @type {Set<string>} */
    const left = new Set();
    /** The roof or the slab with its name, which says nothing more when it is the word itself ("taket Tak"). @param {any} x */
    const called = (x) => { const word = t(x.roof ? 'near.refit.roof' : 'near.refit.slab'); const name = String(x.name || '').trim(); return !name || word.toLowerCase().includes(name.toLowerCase()) ? word : word + ' ' + name; };
    /** Adds a step; what refuses it is told, never swallowed (G470). @param {any} options walls' @param {string} name @param {any} args @returns {any} */
    const put = (options, name, args) => { const got = options.add(name, args) || {}; if (got.error) D.require('ui/overlays').toast.show(D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(got.error)) : String(got.error), { kind: 'error' }); return got; };
    /** A distance in metres, never as nothing. @param {number} v */
    const metres = (v) => i18n.formatNumber(Math.max(0.01, Math.round(v * 100) / 100), { maximumFractionDigits: 2 });
    /**
     * @param {Array<{key: string, kind: string, text: string, label: string, tip: string, fix: (() => any)|null}>} list @param {string} scope what the keys are unique in
     * @param {() => void} again draws the holder anew @returns {HTMLElement|null}
     */
    function rows(list, scope, again) {
      const shown = list.filter((x) => !left.has(scope + x.key)); if (!shown.length) return null;
      return h('div', { class: 'dm-stack-xs', role: 'status', 'data-near-notes': String(shown.length) }, ...shown.slice(0, MOST).map((x) => h('div', { class: 'dm-row-wrap', 'data-near-note': x.kind },
        h('span', { class: 'dm-small dm-grow', text: x.text }),
        x.fix ? basic.button({ label: x.label, icon: 'check', size: 'sm', title: x.tip, 'data-near-fix': '', onClick: x.fix }) : null,
        basic.button({ label: t('near.leave'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('near.leave'), 'data-near-leave': '', onClick: () => { left.add(scope + x.key); again(); } }))),
      shown.length > MOST ? h('p', { class: 'dm-help dm-xs', text: t('near.more', { n: shown.length - MOST }) }) : null);
    }

    /** What data/near-shapes finds as lines. @param {any[]} found @param {{scope: string, again: () => void, save: (geometry: any) => any}} o */
    const shapes = (found, o) => rows(found.map((x) => ({ key: x.key, kind: x.kind, label: t(x.kind === 'area' ? 'near.area.do' : x.kind === 'closed' ? 'near.closed.do' : 'near.meet'), tip: t(x.kind === 'area' ? 'near.area.tip' : x.kind === 'closed' ? 'near.closed.tip' : 'near.line.tip'),
      text: t('near.' + x.kind, { m: metres(x.gap), name: x.name || t(x.kind === 'area' ? 'near.neighbour' : 'near.other') }), fix: x.geometry ? () => o.save(x.geometry) : null })), o.scope, o.again);

    /**
     * The walls' lines for Ändringar, as ui/bearbeta/room-offers' part.
     * @param {{scope: string, plans: () => {of: (storey: any) => any, all: any[]}|null, taken: () => {steps: number, report: any}, add: (name: string, args: any) => any, again: () => void}} options
     *   taken: how many of the steps the plans read have already, and the report of the preview that did them
     * @returns {(ops: any[]) => HTMLElement|null}
     */
    function walls(options) {
      const follow = D.require('data/wall-follow'); const near = D.require('data/near-walls'); let last = /** @type {any} */ ({});
      function find(ops) {
        const plans = options.plans(); if (!plans) return [];
        const { steps, report } = options.taken(); const waiting = ops.slice(steps);
        if (last.all === plans.all && last.steps === steps && last.ops.length === ops.length && last.ops.every((/** @type {any} */ op, /** @type {number} */ i) => op === ops[i])) return last.found;
        const made = new Map(((report && report.created) || []).map((/** @type {any} */ x) => [String(x.id), x.ref])); const mine = new Set([...made.keys(), ...((report && report.changed) || []).map((/** @type {any} */ x) => String(x.id))]);
        const found = plans.all.flatMap((plan) => {
          const list = follow.wallsOf(plan, waiting, (/** @type {any} */ op) => plans.of(op.storey) === plan).filter((/** @type {any} */ w) => !String(w.id).includes('/')); const names = new Map((plan.axes || []).map((/** @type {any} */ a) => [String(a.id), a.name]));
          for (const op of ops) if (op.ref && op.name) names.set(String(op.ref), op.name);
          const moved = (/** @type {any} */ w) => !w.from || w.pts.some((/** @type {number[]} */ p, /** @type {number} */ i) => Math.hypot(p[0] - w.from[i][0], p[1] - w.from[i][1]) > 1e-6);
          // A wall the preview made has an id of the candidate's: a step names it by its ref.
          const own = (/** @type {any} */ id) => made.get(String(id)) || id;
          // A wall that the core has given the class's word for a name has none that tells it from another (G472).
          const word = D.require('ui/thing-words').classWord('IfcWall').toLowerCase(); const named = (/** @type {any} */ w) => { const name = String(names.get(String(w.id)) || '').trim(); return name.toLowerCase() === word ? '' : name; };
          return near.find(list, (/** @type {any} */ w) => mine.has(String(w.id)) || moved(w)).map((/** @type {any} */ x) => Object.assign(x, { plan, names: [x.a, x.b].map(named),
            steps: x.steps && x.steps.map((/** @type {any} */ s) => ({ tool: s.tool, args: Object.assign({}, s.args, { id: own(s.args.id) }) })) }));
        });
        last = { all: plans.all, ops: ops.slice(), steps, found };
        return found;
      }
      return (ops) => {
        if (!(ops || []).length) return null;
        /** The wall that closes the row, as the last one drawn. */
        const closing = (/** @type {any} */ x) => { const like = ops.filter((op) => op.tool === 'create_wall').pop(); if (!like) return null; const { tool: _tool, ref: _ref, refs: _refs, name: _name, through: _through, app: _app, ...args } = like; return () => put(options, 'create_wall', Object.assign(args, { storey: /** @type {any} */ (options.plans()).of(like.storey) === x.plan ? like.storey : x.plan.name, start: x.line[0], end: x.line[1], name: null })); };
        return rows(find(ops).map((/** @type {any} */ x) => ({ key: x.key, kind: x.kind, text: t((x.kind === 'near' ? 'near.wall' : 'near.open') + (x.names[0] || x.names[1] ? '' : '.both'), { a: x.names[0] || t('near.wall.one'), b: x.names[1] || t('near.wall.one'), m: metres(x.gap) }), label: t(x.kind === 'near' ? 'near.meet' : 'near.open.do'), tip: t(x.kind === 'near' ? 'near.wall.tip' : 'near.open.tip'),
          fix: x.kind === 'open' ? closing(x) : x.steps ? () => { for (const s of x.steps) { if (put(options, s.tool, s.args).error) break; } } : null })), options.scope, options.again);
      };
    }
    /**
     * The walls that a roof or a slab the steps change was fitted to (P-964, data/wall-fits), for Ändringar as `walls`. @param {any} options walls'
     * @returns {(ops: any[]) => HTMLElement|null}
     */
    function fits(options) {
      const find = D.require('data/wall-fits');
      return (ops) => {
        const plans = (ops || []).length ? options.plans() : null; if (!plans) return null;
        const { report } = options.taken(); const made = new Map(((report && report.created) || []).map((/** @type {any} */ x) => [String(x.id), x.ref]));
        return rows(find.loose(ops, plans.all, (/** @type {string} */ id) => made.get(id), plans.of).map((/** @type {any} */ x) => ({ key: `refit:${x.to}:${x.times}`, kind: 'refit',
          text: t('near.refit', { n: x.walls.length, name: called(x) }), label: t('near.refit.do'), tip: t('model.refit.tip'),
          fix: () => put(options, 'extend_walls', { ids: x.walls, to: x.to }) })), options.scope, options.again);
      };
    }
    /** What the plan before the steps says, by the kit it was read for: the walls' lines and data/left-behind's stood. @type {WeakMap<any, {all: any, lines: Map<string, number[][]>, was: any}>} */
    const befores = new WeakMap();
    /** The storeys beside as data/left-behind takes them. @param {any} plan @param {any} at */
    const beside = (plan, at) => D.require('data/left-behind').beyond(plan, at.all).map((/** @type {any} */ x) => Object.assign(x, { on: (/** @type {any} */ op) => at.of(op.storey) === x.plan }));
    /** The plans, how many of the steps they have, and the refs of what the preview made, as data/left-behind takes them; null before they are read. @param {any} options walls' */
    function planned(options) {
      const plans = options.plans(); if (!plans) return null; const behind = D.require('data/left-behind');
      const { steps, report } = options.taken();
      // A preview's plan no longer tells where a wall lay whose end the steps moved or that they turned: remembered from the plan before them.
      // A draft opened with its preview has none of it: read from the file itself, once.
      const first = !steps ? plans.all : befores.has(options) || !options.before ? null : options.before();
      if (first && (befores.get(options) || {}).all !== first) befores.set(options, { all: first, was: first.reduce((/** @type {any} */ into, /** @type {any} */ plan) => behind.stood(plan, into), behind.stood(null)), lines: new Map(first.flatMap((/** @type {any} */ plan) => (plan.axes || []).filter((/** @type {any} */ a) => /^IfcWall/i.test(String(a.type || '')) && a.pts && a.pts.length === 2).map((/** @type {any} */ a) => [String(a.id), a.pts.map((/** @type {number[]} */ p) => p.slice(0, 2))]))) });
      const { lines: before, was } = befores.get(options) || {}; const made = new Map(((report && report.created) || []).map((/** @type {any} */ x) => [String(x.id), x.ref]));
      return { all: plans.all, of: plans.of, how: (/** @type {any} */ plan) => ({ taken: steps, before, was, own: (/** @type {string} */ id) => made.get(id), on: (/** @type {any} */ op) => plans.of(op.storey) === plan }) };
    }
    /**
     * A roof whose walls the steps have moved (P-1243, data/left-behind), for Ändringar as `walls`: the button gives it an outline that follows
     * them, and cuts the walls by it again. @param {any} options walls', and parameters: (id) => the element's measures as edit_element reads them
     * @returns {(ops: any[]) => HTMLElement|null}
     */
    function roofs(options) {
      const behind = D.require('data/left-behind'); let busy = false;
      return (ops) => {
        const at = (ops || []).length ? planned(options) : null; if (!at) return null;
        // A roof over the walls of the storey below is found from both: the one that shows it knows most.
        const by = new Map(); for (const x of at.all.flatMap((/** @type {any} */ plan) => behind.roofs(ops, plan, Object.assign({ near: beside(plan, at) }, at.how(plan))))) if (!by.has(String(x.to)) || (x.seen && !by.get(String(x.to)).seen)) by.set(String(x.to), x);
        const found = [...by.values()];
        const say = (/** @type {string} */ text) => D.require('ui/overlays').toast.show(text, { kind: 'error' });
        const take = async (/** @type {any} */ x) => {
          if (busy) return; busy = true;
          try {
            // The outline without its overhang, and the pitch of each side, as the steps gave them or as the core reads them from the file.
            const p = x.ring ? { outline: x.ring, pitches: x.pitches } : (await options.parameters(x.to)) || {};
            const lies = Array.isArray(p.outline) ? (x.ring ? { ring: p.outline, pitches: null } : behind.lain(p.outline, x.at, Array.isArray(p.pitches) ? p.pitches : null)) : null;
            const outline = lies ? behind.follows(lies.ring, x.moves) : null; const read = lies && lies.pitches;
            if (!outline) { say(t('near.roof.not')); return; }
            const list = x.pitches || (read && x.pitch !== null ? read.map((/** @type {any} */ v) => (v === null ? null : x.pitch)) : read);
            const pitches = Array.isArray(list) && list.length === outline.length ? { pitches: list } : {};
            const got = options.add('edit_element', Object.assign({ id: x.to, outline }, pitches)) || {};
            if (got.error) { say(String(got.error)); return; }
            if (x.fitted.length) put(options, 'extend_walls', { ids: x.fitted, to: x.to });
          } catch (err) { say(String((err && /** @type {any} */ (err).message) || err)); } finally { busy = false; }
        };
        return rows(found.map((/** @type {any} */ x) => { const able = !x.ring || !!x.outline; const name = called({ roof: true, name: x.name });
          return { key: `roof:${x.to}:${x.times}`, kind: 'roof', text: t(able ? 'near.roof' : 'near.roof.bare', { name }), label: t('near.roof.do'), tip: t('near.roof.tip'), fix: able ? () => take(x) : null }; }), options.scope, options.again);
      };
    }
    /** The rooms whose floorings, ceilings and wall finishes lie as before their walls were moved (P-1249), for Ändringar as `walls`. @param {any} options walls' @returns {(ops: any[]) => HTMLElement|null} */
    function covers(options) {
      const behind = D.require('data/left-behind');
      return (ops) => {
        const at = (ops || []).length ? planned(options) : null; if (!at) return null;
        const found = at.all.map((/** @type {any} */ plan) => behind.rooms(ops, plan, at.how(plan))).filter(Boolean);
        return rows(found.map((/** @type {any} */ x) => ({ key: `cover:${x.ids.join()}:${x.times}`, kind: 'cover', text: t('near.cover', { n: x.ids.length, name: x.names[0] || t('near.cover.room') }), label: t('near.cover.do'), tip: t('near.cover.tip'),
          fix: () => put(options, 'update_coverings', { ids: x.ids, height: null, under_slab: null }) })), options.scope, options.again);
      };
    }
    /** The walls whose cladding has its ends, holes or top as before the steps, for Ändringar as `walls`: the button fits it again. @param {any} options walls' @returns {(ops: any[]) => HTMLElement|null} */
    function clads(options) {
      const behind = D.require('data/left-behind');
      const width = (/** @type {any} */ ref) => { const type = (options.types ? options.types() : []).find((/** @type {any} */ x) => String(x.ref) === String(ref) || (x.guid && x.guid === ref)); return (type && Number(type.width)) || null; };
      return (ops) => {
        const at = (ops || []).length ? planned(options) : null; if (!at) return null;
        const found = at.all.map((/** @type {any} */ plan) => behind.clads(ops, plan, Object.assign({ width }, at.how(plan)))).filter(Boolean);
        // One that began above the wall's foot stays there; that foot may have been lowered in an earlier change set, so it can go down to it (core 1.90.0).
        const low = found.filter((/** @type {any} */ x) => x.low.length).map((/** @type {any} */ x) => ({ key: `cladfoot:${x.low.join()}:${x.gap}`, kind: 'cladfoot', text: t('near.clad.foot', { n: x.low.length, m: metres(x.gap) }), label: t('near.clad.foot.do'), tip: t('near.clad.foot.tip'),
          fix: () => put(options, 'update_coverings', { ids: x.low, height: null, under_slab: null, from_foot: true }) }));
        return rows(found.filter((/** @type {any} */ x) => x.walls).map((/** @type {any} */ x) => ({ key: `clad:${x.ids.concat(x.tall).join()}:${x.times}`, kind: 'clad', text: t('near.clad', { n: x.walls }), label: t('near.clad.do'), tip: t('near.clad.tip'),
          fix: () => { const got = x.ids.length ? put(options, 'update_coverings', { ids: x.ids, height: null, under_slab: null }) : {}; if (x.tall.length && !got.error) put(options, 'update_coverings', { ids: x.tall, height: null, under_slab: true }); } })).concat(low), options.scope, options.again);
      };
    }
    /** The slabs along the walls the steps have moved and the footings under them (data/left-behind), for Ändringar as `walls`: the button lays them where the walls are. @param {any} options roofs', and types: () => the types the steps may take @returns {(ops: any[]) => HTMLElement|null} */
    function bases(options) {
      const behind = D.require('data/left-behind'); let busy = false;
      const named = (/** @type {any} */ x) => { const word = t(x.footing ? 'near.base.footing' : 'near.refit.slab'); const name = String(x.name || '').trim(); return !name || word.toLowerCase().includes(name.toLowerCase()) ? word : word + ' ' + name; };
      /** The width a footing type gives by its profile. @param {any} ref */
      const width = (ref) => { const type = (options.types ? options.types() : []).find((/** @type {any} */ x) => String(x.ref) === String(ref)); return (type && type.sizes && type.sizes.profile === 'rectangle' && type.sizes.x) || null; };
      return (ops) => {
        const at = (ops || []).length ? planned(options) : null; if (!at) return null;
        const found = at.all.flatMap((/** @type {any} */ plan) => behind.bases(ops, plan, Object.assign({ near: beside(plan, at), width }, at.how(plan)))); const able = found.filter((/** @type {any} */ x) => x.next); const not = found.filter((/** @type {any} */ x) => !x.next);
        const say = (/** @type {string} */ text) => D.require('ui/overlays').toast.show(text, { kind: 'error' });
        const take = async () => {
          if (busy) return; busy = true;
          try {
            // Read first, then laid in one go: the steps change what is found.
            const steps = []; for (const x of able) steps.push(...behind.laid(x, x.footing && !x.made ? await options.parameters(x.to) : null));
            // What is moved as far as another goes with it in one step.
            const list = steps.reduce((/** @type {any[]} */ all, /** @type {any} */ s) => { const like = s.tool === 'transform_elements' && all.find((y) => y.tool === s.tool && y.args.dx === s.args.dx && y.args.dy === s.args.dy); if (like) like.args.ids.push(...s.args.ids); else all.push(s); return all; }, []);
            for (const s of list) { const got = options.add(s.tool, s.args) || {}; if (got.error) { say(String(got.error)); break; } }
          } catch (err) { say(String((err && /** @type {any} */ (err).message) || err)); } finally { busy = false; }
        };
        const line = (/** @type {any[]} */ list, /** @type {string} */ key, /** @type {any} */ fix) => ({ key: `${key}:${list.map((x) => x.to).join()}:${list[0].times}`, kind: 'base', text: t(key, { n: list.length, name: named(list[0]) }), label: t('near.base.do', { n: list.length }), tip: t('near.base.tip'), fix });
        return rows([able.length ? line(able, 'near.base', take) : null, not.length ? line(not, 'near.base.bare', null) : null].filter(Boolean), options.scope, options.again);
      };
    }
    /** The slabs that nearly meet and the rooms left open where a wall stood (P-1108, data/near-floors), for Ändringar as `walls`. @param {any} options walls' @returns {(ops: any[]) => HTMLElement|null} */
    function floors(options) {
      const near = D.require('data/near-floors'); const follow = D.require('data/wall-follow');
      // The plan of a preview has lost the wall that went: what was found before it stands as long as its steps do.
      let kept = /** @type {any[]} */ ([]);
      return (ops) => {
        const at = (ops || []).length ? planned(options) : null; if (!at) { if (!(ops || []).length) kept = []; return null; }
        const { steps, report } = options.taken(); const touched = new Set(((report && report.created) || []).concat((report && report.changed) || []).map((/** @type {any} */ x) => String(x.id)));
        const slabs = at.all.flatMap((/** @type {any} */ plan) => near.slabs(ops, plan, Object.assign({ touched }, at.how(plan))));
        kept = steps ? kept.filter((x) => x.ops.every((/** @type {any} */ op) => ops.includes(op)) && !near.closed(x.line, ops))
          : at.all.flatMap((/** @type {any} */ plan) => near.rooms(ops, plan, follow.wallsOf(plan, ops, (/** @type {any} */ op) => at.of(op.storey) === plan)).map((/** @type {any} */ x) => Object.assign(x, { storey: plan.building && at.all.some((/** @type {any} */ y) => y !== plan && y.name === plan.name) ? `${plan.building}/${plan.name}` : plan.name })));
        return rows(slabs.map((/** @type {any} */ x) => ({ key: x.key, kind: 'slab', text: t('near.slab', { a: x.name || t('near.slab.one'), b: x.other || t('near.slab.other'), m: metres(x.gap) }), label: t('near.meet'), tip: t('near.slab.tip'),
          fix: x.outline ? () => put(options, 'edit_element', { id: x.to, outline: x.outline }) : null })).concat(kept.map((x) => ({ key: x.key, kind: 'room', text: t('near.room', { name: x.name || t('near.cover.room'), m: metres(x.length) }), label: t('near.room.do'), tip: t('near.room.tip'),
          fix: () => put(options, 'create_separation_line', { storey: x.storey, start: x.line[0], end: x.line[1], name: null }) }))), options.scope, options.again);
      };
    }
    return { rows, shapes, walls, fits, roofs, covers, clads, bases, floors };
  });
})();
