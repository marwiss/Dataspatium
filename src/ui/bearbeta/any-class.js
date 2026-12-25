// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Element av valfri klass (P-615), a panel in the model view's inspector opened from Bygg: a new element of any concrete class of
 * IfcElement the model's schema has (a solar device, a pump, a sign, a tree, a kerb …), with its predefined type, its storey and
 * place, and a body of its own, a box, a cylinder or an outline drawn corner by corner (a course of a road, a slab of any shape, P-82),
 * or none. It may belong to a facility or a part of one instead of the storey: one more step (assign). The first is one create_element step, whose rules (core 1.58.0) the list of classes
 * follows. The classes are the schema's own (data/ids-lint and data/step-attr), read without the network. The place is written, or
 * pointed out in the view (P-679, ui/bearbeta/point-out).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/any-class', ['ui/base', 'ui/basic', 'data/step-attr', 'ai/write-tools', 'ui/bearbeta/point-out', 'data/measure-text', 'ui/bearbeta/measure-input', 'ui/thing-words', 'data/port-uses'], (base, basic, stepAttr, writeTools, pointOut, measureText, measureInput, thingWords, portUses) => {
    const { h, t, i18n, replace } = base;
    /** Not listed: the wall's and slab's cases are the plain class's, and a stair, a ramp and a curtain wall have tools of their own, with their own forms. */
    const NEVER = /(StandardCase|ElementedCase)$|^Ifc(Stair|Ramp|CurtainWall)$/;
    /** Classes the core refuses in a release: IFC2X3's reinforcement requires sizes that only the person knows. */
    const REFUSED = { IFC2X3: ['IfcReinforcingBar', 'IfcReinforcingMesh', 'IfcTendon'] };

    /**
     * The concrete classes of IfcElement in a schema that a new element can have, by name.
     * @param {string} release IFC2X3, IFC4 or IFC4X3 @param {{tables?: () => Promise<any>, session?: any}} [o]
     * @returns {Promise<Array<{name: string, types: string[]}>>}
     */
    async function classesOf(release, o = {}) {
      const left = o.every ? /(StandardCase|ElementedCase)$/ : NEVER;
      const all = await (o.tables ? o.tables() : D.require('data/ids-lint').tables());
      const entities = (all[release] || { entities: {} }).entities;
      const session = o.session || stepAttr.session();
      try {
        const names = Object.values(entities).map((e) => e.n).filter((n) => !left.test(n) && !(REFUSED[release] || []).includes(n) && !writeTools.NOT_ELEMENTS.test(n));
        const up = await session.ancestors(release, names);
        return names.filter((n) => { const x = up[n.toUpperCase()]; return x && !x.abstract && x.up.includes('IFCELEMENT') && !x.up.some((c) => /^IFCFEATUREELEMENT/.test(c)) && !/^IfcFeatureElement/.test(n); })
          .sort((a, b) => (a < b ? -1 : 1)).map((n) => ({ name: n, types: (entities[n.toUpperCase()].p || []).slice() }));
      } finally { if (!o.session) session.close(); }
    }

    /** The classes an element may have, by release, once read. @type {Map<string, Promise<string[]>>} */ const known = new Map();
    /**
     * The classes that a text names, in the person's language or as IFC writes them, the closest first: those whose word it is, whose
     * word begins with it or has it, whose IFC name has it, and those named after the first class found (IfcCurtainWall for a wall).
     * @param {string} schema @param {string} text @returns {Promise<string[]>}
     */
    async function named(schema, text) {
      const release = stepAttr.releaseOf(schema); const q = text.trim().toLowerCase().replace(/^ifc/, ''); if (!release || !q) return [];
      if (!known.has(release)) { const reading = classesOf(release, { every: true }).then((list) => list.map((c) => c.name)); known.set(release, reading); reading.catch(() => known.delete(release)); }
      const names = await /** @type {Promise<string[]>} */ (known.get(release));
      const rank = (/** @type {string} */ n) => { const w = thingWords.classWord(n).toLowerCase(); const ifc = n.slice(3).toLowerCase(); return w === q || ifc === q ? 0 : w.startsWith(q) ? 1 : w.includes(q) ? 2 : ifc.includes(q) ? 3 : 9; };
      const hits = names.map((n) => ({ n, r: rank(n) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || (a.n < b.n ? -1 : 1)).map((x) => x.n);
      const stem = hits.length && rank(hits[0]) === 0 ? hits[0].slice(3) : '';
      return hits.concat(stem ? names.filter((n) => n.endsWith(stem) && !hits.includes(n)) : []);
    }

    /**
     * The step that makes the element, checked. @param {Record<string, any>} v cls, predefined, object_type, name, storey, profile (box,
     * cylinder, outline or none), width, depth, height, x, y, z, rotation (metres and degrees, as typed), corners (the outline's, in the
     * storey's plane), container (a facility's or its part's GlobalId, or nothing)
     * @returns {{step: {tool: string, args: any}, then?: (ref: string) => {tool: string, args: any}}|{error: string}}
     */
    function stepFor(v) {
      if (!v.cls) return { error: t('anyclass.err.class') };
      if (!v.storey) return { error: t('anyclass.err.storey') };
      const round = v.profile === 'cylinder'; const bare = v.profile === 'none'; const drawn = v.profile === 'outline';
      if (drawn && !((v.corners || []).length >= 3)) return { error: t('anyclass.err.outline') };
      const [w, d, height, x, y, z, rotation] = ['width', 'depth', 'height', 'x', 'y', 'z', 'rotation'].map((k) => measureText.valueOf(v[k], k !== 'rotation'));
      if (!(drawn ? [z, height] : [x, y, z, rotation].concat(bare ? [] : [w, height], bare || round ? [] : [d])).every(Number.isFinite) || (!bare && (height <= 0 || (!drawn && (w <= 0 || (!round && d <= 0)))))) return { error: t('model.structure.new.number') };
      const predefined = String(v.predefined || '').trim() || null;
      const objectType = predefined === 'USERDEFINED' ? String(v.object_type || '').trim() || null : null;
      if (predefined === 'USERDEFINED' && !objectType) return { error: t('model.structure.new.objecttype') };
      const then = v.container ? { then: (/** @type {string} */ ref) => ({ tool: 'assign', args: { ids: [ref], storey: null, material: null, category: null, container: v.container } }) } : {};
      return Object.assign({ step: { tool: 'create_element', args: { storey: v.storey, ifc_class: v.cls, predefined_type: predefined, object_type: objectType, type: null, name: String(v.name || '').trim() || null,
        at: drawn ? null : [x, y], z, rotation: drawn ? 0 : rotation, shape: bare ? null : drawn ? { profile: 'polygon', x: null, y: null, radius: null, outline: v.corners.map((/** @type {number[]} */ p) => p.slice(0, 2)), depth: height, along: 'z' } : round ? { profile: 'circle', x: null, y: null, radius: w / 2, outline: null, depth: height, along: 'z' } : { profile: 'rectangle', x: w, y: d, radius: null, outline: null, depth: height, along: 'z' },
        stair: null, part_of: null, host: null } } }, then);
    }
    /** A ring's area in square metres. @param {number[][]} ring */
    const areaOf = (ring) => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

    /**
     * @param {{schema: string|null, storeys: () => Array<{key: string, name: string}>, storey?: string, view?: () => any, frame?: (key: string) => {origin: number[], angle: number}, add: (tool: string, args: any) => any, onDone?: () => void, containers?: () => Promise<Array<{key: string, name: string}>>, undo?: () => void,
     *   classes?: (release: string) => Promise<Array<{name: string, types: string[]}>>}} options add: a step into Ändringar: {ref}, or {error}; view: the
     *   3D view or the plan shown, to point out the place in; frame: a storey's place in the model; containers: the
     *   facilities and their parts; undo: takes the element back, with all the steps added since it
     */
    function create(options) {
      const s = { gone: false, error: '', /** The place has been pointed out for an element not made yet. */ placed: false, classes: /** @type {Array<{name: string, types: string[]}>|null} */ (null), search: '',
        values: /** @type {Record<string, any>} */ ({ cls: '', predefined: '', object_type: '', name: '', storey: options.storey || '', profile: 'box', width: '0.5', depth: '0.5', height: '1', x: '0', y: '0', z: '0', rotation: '0', corners: /** @type {number[][]} */ ([]), container: '', ports: true }),
        /** The outline's corners clicked so far, while it is drawn. */ drawing: /** @type {number[][]|null} */ (null), containers: /** @type {Array<{key: string, name: string}>} */ ([]) };
      const el = h('div', { class: 'dm-card dm-model-tool-fields', 'data-any-class': '' });
      const pickBox = h('div', { class: 'dm-model-tool-fields' });
      const release = stepAttr.releaseOf(options.schema || '');
      const list = options.storeys();
      if (!list.some((x) => x.key === s.values.storey)) s.values.storey = list.length ? list[0].key : '';
      const found = () => { const q = s.search.trim().toLowerCase(); return (s.classes || []).filter((c) => !q || c.name.toLowerCase().includes(q) || thingWords.classWord(c.name).toLowerCase().includes(q)); };

      async function load() {
        try {
          if (!release) throw new Error(t('step.edit.noschema', { schema: options.schema || '–' }));
          s.classes = await (options.classes ? options.classes(release) : classesOf(release));
        } catch (err) { s.error = String((err && err.message) || err); }
        if (!s.gone) render();
        try { s.containers = options.containers ? await options.containers() : []; } catch (err) { D.log('any-class', err); }
        if (!s.gone && s.containers.length) render();
      }
      /** The ports the element gets on its body (data/port-uses): none when it has no body of a known box, or IFC 2x3, which has none of the classes. @param {any} args */
      const portsOf = (args) => (s.values.ports ? portUses.forElement(args) : []);
      /** The step into Ändringar, or why not. */
      function make() {
        const got = stepFor(s.values);
        if ('error' in got) { s.error = got.error; render(); return false; }
        let out = options.add(got.step.tool, got.step.args) || {};
        const more = !out.error && out.ref ? (got.then ? [got.then(out.ref)] : []).concat(portsOf(got.step.args).map((port) => ({ tool: 'create_port', args: Object.assign({ element: out.ref }, port) }))) : [];
        for (const step of more) {
          out = options.add(step.tool, step.args) || {};
          if (out.error) { if (options.undo) options.undo(); break; }
        }
        if (!out.error) { s.placed = false; s.values.corners = []; }
        s.error = !out.error ? '' : D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(out.error)) : String(out.error);
        render(); mark();
        if (s.error) return false;
        if (options.onDone) options.onDone();
        return true;
      }
      // ---- the place in the view (P-679) ----
      const num = (key) => measureText.valueOf(s.values[key], key !== 'rotation') || 0;
      /** What the element covers from above at a place, in the storey's plane. @param {number[]} at */
      function outline(at) {
        if (s.values.profile === 'none') return [];
        if (s.values.profile === 'outline') return s.drawing ? s.drawing.concat([at]) : s.values.corners;
        const w = num('width') / 2; const d = num('depth') / 2; const turn = num('rotation') * Math.PI / 180; const round = s.values.profile === 'cylinder';
        const ring = round ? Array.from({ length: 24 }, (_x, i) => [w * Math.cos(i * Math.PI / 12), w * Math.sin(i * Math.PI / 12)]) : [[-w, -d], [w, -d], [w, d], [-w, d]];
        return ring.map(([a, b]) => [at[0] + a * Math.cos(turn) - b * Math.sin(turn), at[1] + a * Math.sin(turn) + b * Math.cos(turn)]);
      }
      const pointer = options.view && options.frame ? pointOut.create({ view: options.view, frame: () => /** @type {any} */ (options.frame)(s.values.storey), outline, z: () => num('z'), enter: () => close(),
        done: (place) => {
          if (s.drawing) { corner(place); return; }
          if (place) { s.values.x = String(place.at[0]); s.values.y = String(place.at[1]); if (place.z !== null) s.values.z = String(place.z); s.placed = true; }
          render(); mark();
        } }) : null;
      /** A corner of the outline: kept, or the first again, which closes it; null, Esc, leaves the outline as it was. */
      function corner(/** @type {{at: number[], z: number|null}|null} */ place) {
        const ring = /** @type {number[][]} */ (s.drawing); const first = ring[0]; const last = ring[ring.length - 1];
        const on = (/** @type {number[]} */ p) => !!place && Math.hypot(place.at[0] - p[0], place.at[1] - p[1]) < 0.02;
        const closed = ring.length >= 3 && on(first);
        if (place && !closed) {
          if (!last || !on(last)) ring.push(place.at.slice(0, 2));
          if (!first && place.z !== null) s.values.z = String(place.z);
          if (pointer) pointer.start();
        } else {
          s.drawing = null;
          if (closed) { s.error = ''; s.values.corners = ring; s.values.x = String(first[0]); s.values.y = String(first[1]); s.placed = true; }
        }
        render(); mark();
      }
      /** Enter: the outline closed by a side back to its first corner, as in the other tools with an outline. @returns {boolean} */
      function close() {
        if (!s.drawing || s.drawing.length < 3) return false;
        if (pointer) pointer.stop();
        corner({ at: s.drawing[0], z: null }); return true;
      }
      /** The place given drawn in the view until the element is made. */
      let marked = false;
      const mark = () => { if (!pointer || pointer.picking() || !(s.placed || marked)) return; marked = s.placed; pointer.show(s.placed ? { at: [num('x'), num('y')], z: num('z') } : null); };
      /** Takes the view's pointer for the place, or lets go of it. */
      function pick() {
        if (!pointer) return;
        const view = /** @type {any} */ (options.view)();
        s.error = '';
        if (pointer.picking()) { pointer.stop(); s.drawing = null; }
        else {
          // In plan the place is on the storey shown.
          if (view && view.name && list.some((x) => x.key === view.name)) s.values.storey = view.name;
          if (!pointer.start()) s.error = t('anyclass.pick.noview'); else s.drawing = s.values.profile === 'outline' ? [] : null;
        }
        render(); mark();
      }
      /** A refusal is of the values as they were: it goes when one of them is changed. */
      const change = (key, v) => { if (s.values[key] === v) return; s.values[key] = v; s.error = ''; const x = el.querySelector('[data-any-class-error]'); if (x) { x.textContent = ''; x.toggleAttribute('hidden', true); } };
      const field = (key, label, attrs, measure = /** @type {any} */ (null)) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, inline: '', 'data-any-class-field': key }, attrs || {})));
        input.value = String(s.values[key]);
        if (measure) measureInput.wire(input, measure);
        const keep = () => { change(key, String(input.value === undefined || input.value === null ? '' : input.value)); if (s.placed) mark(); };
        input.addEventListener('input', keep); input.addEventListener('change', keep);
        return input;
      };
      const metres = (key, label, tip) => field(key, label, { inputmode: 'decimal', title: tip }, { step: 0.1 });
      const choose = (key, label, tip, opts, then) => basic.select(label, opts, s.values[key], (x) => { change(key, x); if (then) then(); }, { inline: '', title: tip, 'data-any-class-field': key });
      /** Whether the element gets its ports, named as IFC names them. */
      function portsField() {
        const el2 = /** @type {any} */ (h('dm-switch', { label: t('anyclass.ports'), title: t('anyclass.ports.tip', { names: portUses.usesOf(s.values.cls, s.values.predefined).map((x) => x.name).join(', ') }), 'data-any-class-field': 'ports' }));
        el2.checked = s.values.ports; el2.addEventListener('change', () => { s.values.ports = !!el2.checked; });
        return el2;
      }
      /** The class among those the search leaves, and its own types; drawn alone, so that the search keeps the keys. */
      function drawPick() {
        const hits = found();
        if (!hits.some((c) => c.name === s.values.cls)) { s.values.cls = hits.length === 1 || (s.search && hits.length) ? hits[0].name : ''; s.values.predefined = ''; }
        const own = hits.find((c) => c.name === s.values.cls);
        replace(pickBox,
          choose('cls', t('anyclass.class', { n: i18n.formatNumber(hits.length) }), t('anyclass.class.tip'), [{ value: '', label: '–' }].concat(hits.map((c) => { const word = thingWords.classWord(c.name); return { value: c.name, label: word === c.name ? word : `${c.name} (${word})` }; })), () => { s.values.predefined = ''; if (s.error) { s.error = ''; render(); } else drawPick(); }),
          own && own.types.length ? choose('predefined', t('model.structure.new.predefined'), t('model.structure.new.predefined.tip', { cls: own.name }), [{ value: '', label: t('model.edit.part.predefined.none') }].concat(own.types.map((x) => ({ value: x, label: x }))), drawPick) : null,
          s.search.trim() && !hits.length ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-any-class-none': '', text: t('element.edit.ifcclass.none') }) : null,
          ['box', 'cylinder'].includes(s.values.profile) && portUses.usesOf(s.values.cls, s.values.predefined).length ? portsField() : null,
          s.values.predefined === 'USERDEFINED' ? field('object_type', t('model.structure.new.objecttype.label'), { title: t('model.structure.new.objecttype.tip') }) : null);
      }
      function render() {
        if (s.gone) return;
        const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-any-class-error': '', hidden: s.error ? null : true, text: s.error });
        if (!s.classes) { replace(el, s.error ? errorEl : h('dm-progress', { indeterminate: true, label: t('anyclass.loading') })); return; }
        const search = /** @type {any} */ (h('dm-input', { type: 'search', label: t('anyclass.search'), inline: '', title: t('anyclass.search.tip'), 'data-any-class-search': '' }));
        search.value = s.search;
        search.addEventListener('input', () => { s.search = String(search.value || ''); drawPick(); });
        drawPick();
        const round = s.values.profile === 'cylinder'; const bare = s.values.profile === 'none'; const drawn = s.values.profile === 'outline'; const key = drawn ? 'draw' : 'pick';
        const now = !drawn ? 'anyclass.pick.now' : s.drawing && s.drawing.length ? 'anyclass.draw.now' : 'anyclass.draw.first';
        replace(el, search, pickBox, field('name', t('model.structure.new.name'), { title: t('model.structure.new.part.name.tip') }),
          choose('storey', t('anyclass.storey'), t('anyclass.storey.tip'), list.map((x) => ({ value: x.key, label: x.name })), mark),
          choose('profile', t('anyclass.shape'), t('anyclass.shape.tip'), ['box', 'cylinder', 'outline', 'none'].map((x) => ({ value: x, label: t('anyclass.shape.' + x) })), () => { if (pointer) pointer.stop(); s.drawing = null; s.placed = s.values.profile === 'outline' ? s.values.corners.length > 0 : s.placed; render(); mark(); }),
          ...(bare ? [] : drawn ? [metres('height', t('anyclass.height'), t('anyclass.height.tip'))] : [metres('width', t(round ? 'anyclass.diameter' : 'anyclass.width'), t(round ? 'anyclass.diameter.tip' : 'anyclass.width.tip')), round ? null : metres('depth', t('anyclass.depth'), t('anyclass.depth.tip')), metres('height', t('anyclass.height'), t('anyclass.height.tip'))]),
          pointer ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('anyclass.' + key), icon: 'mouse-pointer-2', size: 'sm', pressed: String(pointer.picking()), title: t(`anyclass.${key}.tip`), 'data-any-class-pick': '', onClick: pick })) : null,
          pointer && pointer.picking() ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-any-class-picking': '', text: t(now, { n: (s.drawing || []).length }) }) : null,
          drawn && !s.drawing && s.values.corners.length ? h('p', { class: 'dm-help dm-xs', 'data-any-class-drawn': '', text: t('anyclass.drawn', { n: s.values.corners.length, area: i18n.formatNumber(areaOf(s.values.corners), { maximumFractionDigits: 1 }) }) }) : null,
          ...(drawn ? [] : [metres('x', t('model.structure.new.x'), t('anyclass.at.tip')), metres('y', t('model.structure.new.y'), t('anyclass.at.tip'))]), metres('z', t('model.structure.new.z'), t('anyclass.z.tip')),
            drawn ? null : field('rotation', t('model.structure.new.rotation'), { inputmode: 'decimal', title: t('anyclass.rotation.tip') }, { step: 1, length: false }),
          s.containers.length ? choose('container', t('anyclass.container'), t('anyclass.container.tip'), [{ value: '', label: t('anyclass.container.storey') }].concat(s.containers.map((x) => ({ value: x.key, label: x.name })))) : null,
          errorEl, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('anyclass.make'), icon: 'plus', size: 'sm', title: t('anyclass.make.tip'), 'data-any-class-make': '', onClick: () => { make(); } })));
      }
      render();
      const loading = load();
      return { el, state: s, loading, make, render, pick,
        /** Another view is shown, or the same drawn anew. */
        attach: () => { if (!pointer || s.gone) return; pointer.attach(); mark(); },
        destroy: () => { if (pointer) { pointer.stop(); if (s.placed) pointer.show(null); } s.gone = true; el.remove(); } };
    }
    return { classesOf, named, stepFor, create };
  });
})();
