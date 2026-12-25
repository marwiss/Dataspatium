// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Hus ur mått (P-905), one of ui/bearbeta/build-tools' tools: a simple house from its sizes. The form gives the shape (a rectangle or
 * an L), the sizes, the storeys, the roof and the types of the walls, the slabs and the roof, those of the model or simple new ones; a
 * click puts the house's south-west corner, or the button puts it at the storey's zero point. data/house-steps makes the steps, which
 * lie in Ändringar as one change that Ångra takes back whole.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/house-tool', ['ui/base', 'ui/basic', 'data/house-steps', 'data/step-variants'], (base, basic, house, stepVariants) => {
    const { h, t, i18n } = base;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6;
    const fmt = (/** @type {number} */ v) => i18n.formatNumber(Math.round(v * 1000) / 1000);
    const mm = (/** @type {number} */ v) => String(Math.round(v * 1000));
    /** The parts with a type, by the kind of type each takes. */
    const PARTS = { wall: 'wall', ground: 'slab', floor: 'slab', roof: 'roof' };
    const RISES = /** @type {Record<string, number>} */ ({ gable: 30, hip: 30, shed: 10 });

    /** The new simple type of a part, as define_type takes it. @param {string} part @param {number} d its thickness in metres
     * @param {boolean} [old] in IFC2X3, whose wall types have no SOLIDWALL */
    function typeOf(part, d, old = false) {
      const layer = (/** @type {string} */ key, /** @type {number} */ thickness, /** @type {string} */ category, /** @type {string} */ role) => ({ material: t('house.material.' + key), thickness: tidy(thickness), category, role });
      const whole = part === 'ground' ? [layer('concrete', d, 'concrete', 'load_bearing')] : [layer(part === 'wall' ? 'studs' : part === 'floor' ? 'joists' : 'rafters', d, 'wood', 'load_bearing')];
      // A wall's layers from the outside in: boarding, studs with insulation, plasterboard.
      const layers = part === 'wall' && d >= 0.1 ? [layer('boarding', 0.022, 'wood', 'outer_finish'), layer('studs', d - 0.035, 'wood', 'load_bearing'), layer('plasterboard', 0.013, 'gypsum', 'inner_finish')] : whole;
      return { kind: PARTS[part], name: t('house.type.' + part, { mm: mm(d) }), predefined_type: part === 'wall' ? (old ? null : 'SOLIDWALL') : part === 'ground' ? 'BASESLAB' : part === 'floor' ? 'FLOOR' : null, layers };
    }

    const why = (/** @type {{key: string, values?: any}} */ no) => t('house.err.' + no.key, Object.fromEntries(Object.entries(no.values || {}).map(([k, v]) => [k, fmt(v)])));
    /**
     * The house's steps where it stands. @param {any} data plain values: it (the spec, its rooms' names as a list), at, count (storeys), here
     * and others (storeys, {name, elevation}), storey (a new storey's name with {n}), all (every storey's name and building) and building when the model has several, home (the name of the building to make) when it has none
     * @returns {{steps?: any[], data?: any, error?: string}}
     */
    function make(data) {
      const { at, count, here, others, all } = data; const one = Object.assign({}, data.it, { names: Object.assign({}, data.it.names, { room: (/** @type {number} */ n) => data.it.names.room[n - 1] }) });
      const bad = house.wrong(one); if (bad) return { error: why(bad) };
      const got = house.storeysOf(here, others, count, one.height, (n) => (data.storey ? data.storey.replace('{n}', String(n)) : t('house.name.storey', { n })));
      if (got.blocked) return { error: t('house.err.blocked', { name: got.blocked.name, z: fmt(got.blocked.elevation - here.elevation) }) };
      const key = (/** @type {string} */ name) => D.require('ui/bearbeta/model-tools').storeyKey({ name, building: here.building }, all);
      return { data, steps: house.stepsOf(Object.assign(one, { at, on: got.list.map((x) => key(x.name)), fresh: got.list.filter((x) => x.made), building: data.building, home: data.home || null })) };
    }
    /** The house as data/step-variants compares it (P-999): its sizes, and its steps with one of them another. @param {any} data make's */
    function groupOf(data) {
      const values = [['width', 'm'], ['depth', 'm'], ['height', 'm'], ...(data.it.shapeOfRoof === 'flat' ? [] : [['pitch', '°'], ['overhang', 'm']])].map(([key, unit]) => ({ key, unit, value: data.it[key], label: t('house.' + key) }));
      return { title: t('variants.house'), values, make: (/** @type {string} */ key, /** @type {any} */ v) => make(key ? Object.assign({}, data, { it: Object.assign({}, data.it, { [key]: v }) }) : data) };
    }

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const o = { shape: 'rect', corner: 'ne', width: 10, depth: 8, wingWidth: 6, wingDepth: 5, storeys: 1, height: 2.8, roof: 'gable', pitch: 30, overhang: 0.5, attic: true, rooms: true, footings: true,
        types: /** @type {Record<string, string>} */ ({ wall: '', ground: '', floor: '', roof: '' }), thickness: /** @type {Record<string, number>} */ ({ wall: 0.3, ground: 0.25, floor: 0.25, roof: 0.3 }), footing: { width: 0.6, depth: 0.4 } };
      /** The types a part may take: those with a known thickness, for the walls' lines and the rooms' height follow it. */
      const typesOf = (/** @type {string} */ part) => (kit.options.types ? kit.options.types() || [] : []).filter((/** @type {any} */ x) => x && x.ref && widthOf(x) > 0
        && (part === 'wall' ? x.kind === 'wall' : part === 'roof' ? x.kind === 'roof' || (x.kind === 'slab' && x.predefined === 'ROOF') : x.kind === 'slab' && x.predefined !== 'ROOF'));
      const widthOf = (/** @type {any} */ x) => tidy(Number(x.width) || layersOf(x.ref));
      /** The thickness of a type the change set defines, whose step has its layers. @param {string} ref */
      function layersOf(ref) { const op = (kit.options.ops ? kit.options.ops() || [] : []).find((/** @type {any} */ x) => x.tool === 'define_type' && x.ref === ref); return op && op.layers ? op.layers.reduce((/** @type {number} */ sum, /** @type {any} */ l) => sum + l.thickness, 0) : 0; }
      const chosen = (/** @type {string} */ part) => typesOf(part).find((/** @type {any} */ x) => x.ref === o.types[part]) || null;
      /** A part's type: the one chosen, one of the model or the change set with the new type's name and thickness, or a new one. @param {string} part */
      function partOf(part) {
        const one = chosen(part); const d = one ? widthOf(one) : o.thickness[part];
        if (one) return { type: one.ref, thickness: d, make: null };
        const make = typeOf(part, d, /^IFC2X3/i.test(kit.options.schema ? kit.options.schema() || '' : '')); const same = typesOf(part).find((/** @type {any} */ x) => String(x.name || '').replace(/ \(\d+\)$/, '') === make.name && Math.abs(widthOf(x) - d) < 1e-6);
        // The same name with another thickness, or one not known: the core makes no two types of one class and name (P-1246).
        if (!same) {
          const all = new Set((kit.options.types ? kit.options.types() || [] : []).filter((/** @type {any} */ x) => x && (part === 'wall') === (x.kind === 'wall')).map((/** @type {any} */ x) => String(x.name || '').trim().toLowerCase())); const plain = make.name;
          for (let n = 2; all.has(make.name.trim().toLowerCase()); n++) make.name = `${plain} (${n})`;
        }
        return { type: same ? same.ref : null, thickness: d, make };
      }
      /** The house as data/house-steps takes it, but for its place and storeys. */
      const spec = () => ({ shape: o.shape, corner: o.corner, width: o.width, depth: o.depth, wingWidth: o.wingWidth, wingDepth: o.wingDepth, storeys: o.storeys, height: o.height, shapeOfRoof: o.roof, pitch: o.pitch, overhang: o.overhang, attic: o.attic, rooms: o.rooms, footings: o.footings, footing: o.footing,
        wall: partOf('wall'), ground: partOf('ground'), floor: partOf('floor'), roof: partOf('roof'),
        names: { wall: t('house.name.wall'), ground: t('house.name.ground'), floor: t('house.name.floor'), attic: t('house.name.attic'), roof: t('house.name.roof'), footing: t('house.name.footing'), room: roomName() } });
      /**
       * The rooms' names, numbered on past those of the model and of the steps, for a storey holds a room's name once and a second
       * house stands on the same storey (P-1246). @returns {(n: number) => string}
       */
      function roomName() {
        const ops = kit.options.ops ? kit.options.ops() || [] : [];
        const taken = new Set((kit.options.roomNames ? kit.options.roomNames() || [] : []).concat(ops.flatMap((/** @type {any} */ x) => (x.tool === 'create_spaces' ? (x.rooms || []).flatMap((/** @type {any} */ r) => [r.name, r.number]) : x.tool === 'create_spatial' ? [x.name] : []))).map((/** @type {any} */ x) => String(x || '').trim().toLowerCase()));
        let last = 0; const names = /** @type {string[]} */ ([]);
        return (n) => { while (names.length < n) { let name; do { last += 1; name = t('house.name.room', { n: last }); } while (taken.has(name.trim().toLowerCase())); names.push(name); } return names[n - 1]; };
      }

      /** The click that waits for the model to be read; a later one takes its place. @type {{q: number[]}|null} */
      let waiting = null;
      /**
       * The house with its south-west corner at a point of the storey's plane: laid at once, or when the model's types and rooms have been read,
       * for a new type with the name of one of them would stop the house in the core. @param {number[]} q
       */
      function place(q) {
        const reading = kit.options.modelRead ? kit.options.modelRead() : null;
        if (!reading) { waiting = null; lay(q); return; }
        const mine = waiting = { q }; const key = () => { const here = kit.storey(); return here ? JSON.stringify(kit.keyOf(here)) : ''; }; const on = key();
        // Not when something else was begun while it was read.
        const then = () => { if (waiting !== mine) return; waiting = null; if (s.tool === 'house' && key() === on) lay(q); kit.render(); };
        Promise.resolve(reading).then(then, then);
      }
      /** @param {number[]} q */
      function lay(q) {
        const it = spec(); const no = house.wrong(it); const here = kit.storey();
        if (no) { s.error = why(no); return; }
        if (!here) { s.error = t('house.err.nostorey'); return; }
        const at = [tidy(q[0]), tidy(q[1])]; const ops = kit.options.ops ? kit.options.ops() || [] : []; const key = kit.keyOf(here);
        const corner = house.outlineOf(it).pts.map((p) => [tidy(p[0] + at[0]), tidy(p[1] + at[1])]);
        // A double click, or the button twice, is one house.
        if (ops.some((/** @type {any} */ x) => x.tool === 'create_slab' && x.storey === key && x.name === it.names.ground && JSON.stringify(x.outline) === JSON.stringify(corner))) { s.error = t('house.err.same'); return; }
        // Over a house of the steps or a room of the model the core would make no room: said here, before the preview (P-1246).
        const plan = kit.options.planOf ? kit.options.planOf(key) : null;
        const there = ops.filter((/** @type {any} */ x) => x.tool === 'create_slab' && x.storey === key && x.name === it.names.ground).map((/** @type {any} */ x) => x.outline)
          .concat(((plan && plan.outlines) || []).filter((/** @type {any} */ x) => /^IfcSpace$/i.test(String(x.type || '')) && x.rings && x.rings.length).map((/** @type {any} */ x) => x.rings[0]));
        if (there.some((/** @type {number[][]} */ ring) => house.overlaps(corner, ring))) { s.error = t('house.err.over'); return; }
        const all = kit.storeys(); const mine = (/** @type {any} */ x) => String(x.building || '') === String(here.building || '');
        const others = all.filter((/** @type {any} */ x) => x !== here && mine(x)).map((/** @type {any} */ x) => ({ name: x.name, elevation: Number(x.elevation) || 0 })); const count = o.storeys;
        const several = new Set(all.map((/** @type {any} */ x) => String(x.building || ''))).size > 1;
        const made = several && here.building ? ops.find((/** @type {any} */ x) => (x.tool === 'create_building' || x.tool === 'copy_building') && x.name === here.building) : null;
        const named = (/** @type {any} */ x) => ({ name: String(x.name || ''), building: x.building || null });
        const data = { it: Object.assign({}, it, { names: Object.assign({}, it.names, { room: Array.from({ length: count }, (_, i) => it.names.room(i + 1)) }) }), at, count, others,
          // A new storey's name in the language the house was laid in, by which its steps are known after a change of language (P-1401).
          storey: t('house.name.storey', { n: '{n}' }),
          here: Object.assign(named(here), { elevation: Number(here.elevation) || 0 }), all: all.map(named), building: several && here.building ? (made && made.ref) || here.building : null };
        if (kit.options.unbuilt && kit.options.unbuilt() && D.require('ui/bearbeta/model-tools').homeless(ops)) data.home = t('newmodel.building');
        const { steps, error } = make(data); const before = ops.length;
        if (!steps) { s.error = error || ''; return; }
        // The first step says what they were made from, before the last one comes and the draft is written with it (P-1378).
        const end = steps.length - 1; const last = steps[end].args; const now = () => (kit.options.ops ? kit.options.ops() || [] : []);
        steps[end] = { tool: steps[end].tool, args: (/** @type {any} */ refs, /** @type {any} */ prior) => { const first = now()[before]; if (first) stepVariants.mark(first, 'house', steps.length, data); return typeof last === 'function' ? last(refs, prior) : last; } };
        if (kit.addAll(steps)) { laid = JSON.stringify(q); s.drawn.push(...corner); D.require('ui/overlays').toast.show(t('house.added', { n: steps.length }), { kind: 'ok' }); }
      }
      /** Where the last house was put: the pointer still there draws no other one over it. */
      let laid = '';
      /** The house from above where the pointer is, with its sizes and its area. */
      function sketch() {
        const q = s.hover; const it = spec();
        if (!q || house.wrong(it) || JSON.stringify(q) === laid) return [];
        const pts = house.outlineOf(it).pts.map((p) => [tidy(p[0] + q[0]), tidy(p[1] + q[1])]);
        return [{ pts: pts.concat([pts[0]]), at: [tidy(q[0] + o.width / 2), tidy(q[1] + Math.min(o.depth, o.shape === 'l' ? o.wingDepth : o.depth) / 2)], label: size() }];
      }
      const size = () => `${fmt(o.width)} × ${fmt(o.depth)} m, ${fmt(Math.round(house.areaOf(house.outlineOf(o).pts) * 10) / 10)} m²`;

      const attr = (/** @type {string} */ key, /** @type {any} */ more) => Object.assign({ title: t(`house.${key}.tip`), 'data-model-tools-build': 'house.' + key }, more || {});
      const num = (/** @type {string} */ key, /** @type {any} */ own, /** @type {string} */ field, /** @type {any} */ more, /** @type {any} */ zero) => kit.num(t('house.' + key), own[field], attr(key, more), (/** @type {number} */ v) => { own[field] = v; kit.render(); }, zero);
      const choose = (/** @type {string} */ key, /** @type {string[]} */ list) => basic.select(t('house.' + key), list.map((v) => ({ value: v, label: t(`house.${key}.${v}`) })), o[key], (/** @type {string} */ v) => { o[key] = v; if (key === 'roof' && RISES[v]) o.pitch = RISES[v]; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const yes = (/** @type {string} */ key) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label: t('house.' + key) }, attr(key)))); el.checked = o[key]; el.addEventListener('change', () => { o[key] = !!el.checked; kit.render(); }); return el; };
      /** A part's type, and its thickness when it is a new simple one. @param {string} part */
      function typed(part) {
        const list = typesOf(part); const one = chosen(part);
        if (!one) o.types[part] = '';
        return [basic.select(t('house.type.' + part + '.label'), [{ value: '', label: t('house.type.new') }].concat(list.map((/** @type {any} */ x) => ({ value: x.ref, label: `${x.name || x.ref} (${mm(widthOf(x))} mm)` }))), o.types[part], (/** @type {string} */ v) => { o.types[part] = v; kit.render(); }, { inline: '', title: t('house.type.tip'), 'data-model-tools-build': 'house.type.' + part }),
          one ? null : kit.num(t('house.thickness.' + part), o.thickness[part], { title: t('house.thickness.tip'), 'data-model-tools-build': 'house.thickness.' + part }, (/** @type {number} */ v) => { o.thickness[part] = v; kit.render(); })];
      }
      function fields() {
        const no = house.wrong(spec()); const pitched = o.roof !== 'flat';
        return [choose('shape', house.SHAPES), num('width', o, 'width', { step: '0.5' }), num('depth', o, 'depth', { step: '0.5' }),
          ...(o.shape === 'l' ? [num('wingDepth', o, 'wingDepth', { step: '0.5' }), num('wingWidth', o, 'wingWidth', { step: '0.5' }), choose('corner', house.CORNERS)] : []),
          kit.num(t('house.storeys'), o.storeys, attr('storeys', { step: '1', min: '1', max: String(house.MAX_STOREYS) }), (/** @type {number} */ v) => { o.storeys = Math.min(house.MAX_STOREYS, Math.max(1, Math.round(v))); kit.render(); }), num('height', o, 'height', { step: '0.1' }),
          choose('roof', house.ROOFS), pitched ? num('pitch', o, 'pitch', { step: '1', max: '75' }) : null, ...typed('wall'),
          no ? h('p', { class: 'dm-error dm-small', 'data-model-tools-build': 'house.wrong', text: why(no) }) : null,
          basic.button({ label: t('house.origin'), icon: 'plus', size: 'sm', disabled: no ? '' : null, title: t('house.origin.tip'), 'data-long': '', 'data-model-tools-build': 'house.origin', onClick: () => { s.error = ''; place([0, 0]); kit.render(); } })].filter(Boolean);
      }
      function more() {
        const pitched = o.roof !== 'flat'; const floors = o.storeys > 1 || (pitched && o.attic);
        return [...typed('ground'), ...(floors ? typed('floor') : []), ...typed('roof'), pitched ? num('overhang', o, 'overhang', { step: '0.1' }, true) : null, pitched ? yes('attic') : null, yes('rooms'), yes('footings'),
          ...(o.footings ? [num('footingWidth', o.footing, 'width', { step: '0.05' }), num('footingDepth', o.footing, 'depth', { step: '0.05' })] : [])].filter(Boolean);
      }
      return { state: o, place, sketch, fields, more, step: () => (waiting ? 'model.edit.house.reading' : 'model.edit.house.pick'), choices: () => [t('house.shape.' + o.shape), size(), t('house.roof.' + o.roof)] };
    }
    return { typeOf, groupOf, create };
  });
})();
