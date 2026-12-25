// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Slipers under Väg och spår (Väg 26, core 1.115.0's array_along, IFC 4.3): a row of sleepers between two clicks on a track's line or
 * all along it, one IfcTrackElement SLEEPER whose shape its type has and copies of it that share the shape, across the track and
 * leaning with its cant, spaced along the line or over the outer rail in the bends (P-2218, core 1.120.0). Under the rails, so far below the line, which is the top of the rail. What `line-tools` lends it: its
 * fields and lines.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/sleeper-tool', ['ui/base', 'ui/basic', 'data/alignment'], (base, basic, alignment) => {
    const { t, i18n } = base;
    /** What sleepers are made of: the material's category and look in 3D, and IFC's own word for such a sleeper (Pset_TrackElementTypeSleeper). */
    const MATERIALS = { concrete: { category: 'concrete', colour: '#A8A8A2', kind: 'CONCRETESLEEPER' }, wood: { category: 'wood', colour: '#7A5C3E', kind: 'WOODENSLEEPER' } };
    /** How stiff the pad under a sleeper is, IFC's own words (Pset_TrackElementOccurrenceSleeper); '' says nothing. */
    const PADS = ['', 'SOFT', 'MEDIUM', 'STIFF'];
    /** The core's most elements in one row (array_along). */
    const MOST = 2000;
    /** How far a rail lies from its track's line when the line's cant does not say it (m). */
    const RAIL = 0.75;
    const STATE = () => ({ line: '', spacing: 0.6, over: 'line', length: 2.5, width: 0.3, height: 0.2, under: 0.18, material: 'concrete', pad: '', name: '' });

    /** How many stand in a row between two distances. @param {number} a @param {number} b @param {number} spacing */
    const countOf = (a, b, spacing) => (spacing > 0 && b >= a ? Math.floor((b - a) / spacing + 1e-6) + 1 : 0);

    /**
     * Where they stand, as the core reckons it (array_along's outer_offset): so far apart along the line, and in a bend along what lies `outer` metres out from it.
     * @param {any} line data/alignment's @param {number} a @param {number} b @param {number} spacing @param {number} outer @returns {number[]}
     */
    function placesOf(line, a, b, spacing, outer) {
      const n = countOf(a, b, spacing); if (!outer || !n) return Array.from({ length: n }, (_x, k) => a + k * spacing);
      const out = [a]; let here = line.at(a).heading;
      for (;;) {
        const low = out[out.length - 1]; let d = low + spacing; let there = here;
        for (let i = 0; i < 20; i++) {
          there = line.at(Math.min(d, line.length)).heading; const way = d - low + outer * Math.abs(Math.atan2(Math.sin(there - here), Math.cos(there - here)));
          if (Math.abs(way - spacing) < 1e-9) break;
          d = low + (d - low) * spacing / way;
        }
        if (d > b + 1e-6) return out;
        out.push(d); here = there;
      }
    }

    /**
     * The steps that make one sleeper of each size, with what the first of them is its type (its shape and material lie there): the type
     * of that name that the change set or the file has already, else a new one made of the sleeper.
     * @param {any} kit @param {{width: number, height: number, material: string, pad?: string}} o @param {string} name @param {Array<{length: number, at: number[]}>} list each one's length and place in the storey's plane
     * @param {number} [base] the steps before these @returns {{steps: any[], at: number[], types: Array<number|{ref: any}>}} at: the place of each one's own step among all; types: that of the step that makes its type, or the type there was
     */
    function ones(kit, o, name, list, base = 0) {
      const { category, colour, kind } = MATERIALS[/** @type {'wood'} */ (o.material)]; const material = t('model.edit.sleepers.material.' + o.material); const ops = kit.options.ops ? kit.options.ops() || [] : [];
      const typeName = (/** @type {number} */ length) => { const f = i18n.formatNumber; return t('model.edit.sleepers.type', { name, length: f(length), width: f(o.width), height: f(o.height), material: material.toLowerCase() }); };
      const same = (/** @type {any} */ x, /** @type {string} */ v) => String(x.name || '').trim().toLowerCase() === v.toLowerCase();
      const typeOf = (/** @type {string} */ v) => {
        const mine = ops.find((/** @type {any} */ op) => op.tool === 'define_type_from_element' && op.ref && same(op, v)); if (mine) return mine.ref;
        const file = (kit.options.pieceTypes ? kit.options.pieceTypes() : []).find((/** @type {any} */ x) => x.cls === 'IfcTrackElement' && same(x, v)); return file ? file.ref : null;
      };
      const all = list.map((x) => ({ length: x.length, at: x.at, turn: x.turn || 0, type: typeOf(typeName(x.length)) })); const fresh = all.map((x, i) => (x.type ? -1 : base + i)).filter((i) => i >= 0);
      const steps = /** @type {any[]} */ (all.map((x) => ({ tool: 'create_element', args: { storey: kit.storeyArg(), ifc_class: 'IfcTrackElement', predefined_type: x.type ? null : 'SLEEPER', object_type: null, type: x.type, name, at: x.at, z: 0, rotation: x.turn,
        shape: x.type ? null : { profile: 'rectangle', x: o.width, y: x.length, radius: null, outline: null, depth: o.height, along: 'z' } } })));
      let made = 0;
      if (fresh.length) {
        const known = (kit.options.materials ? kit.options.materials() : []).includes(material) || ops.some((/** @type {any} */ op) => op.tool === 'set_material_style' && op.material === material);
        steps.push({ tool: 'assign', args: (/** @type {any[]} */ refs) => ({ ids: fresh.map((i) => refs[i]), storey: null, material, category }) });
        if (!known) steps.push({ tool: 'set_material_style', args: { material, surface: { colour } } });
        for (const i of fresh) steps.push({ tool: 'define_type_from_element', args: (/** @type {any[]} */ refs) => ({ id: refs[i], name: typeName(all[i - base].length) }) });
        const types = made = base + steps.length - fresh.length;
        steps.push({ tool: 'set_properties', args: (/** @type {any[]} */ refs) => ({ ids: fresh.map((_x, i) => refs[types + i]), pset: 'Pset_TrackElementTypeSleeper', properties: [{ name: 'SleeperType', value: kind }] }) });
      }
      if (o.pad) steps.push({ tool: 'set_properties', args: (/** @type {any[]} */ refs) => ({ ids: all.map((_x, i) => refs[base + i]), pset: 'Pset_TrackElementOccurrenceSleeper', properties: [{ name: 'UnderSleeperPadStiffness', value: o.pad }] }) });
      return { steps, at: all.map((_x, i) => base + i), types: all.map((x, i) => (x.type ? { ref: x.type } : made + fresh.indexOf(base + i))) };
    }
    /**
     * The sleepers a row's step lays, but the one it is made from, as they are seen from above before the core previews them. @param {any} op array_along's @param {any[]} ops the steps, where what is repeated has its measures @param {any} line
     * @returns {number[][][]} each one's four corners in the project's coordinates; none for something else than a rectangle, or when they are too many to be told apart
     */
    function rowOf(op, ops, line) {
      const own = (/** @type {any} */ id) => ops.find((x) => x.tool === 'create_element' && x.ref && String(x.ref) === String(id)); const one = own(op.id); const type = one && !one.shape ? ops.find((x) => x.tool === 'define_type_from_element' && x.ref && x.ref === one.type) : null;
      const shape = (one && one.shape) || (type && (own(type.id) || {}).shape); if (!shape || shape.profile !== 'rectangle' || op.count > 300 || op.distance === null || op.distance === undefined) return [];
      return placesOf(line, op.distance, line.length, op.spacing, op.outer_offset || 0).slice(1, op.count).map((d) => {
        const p = line.at(d); const [ux, uy] = [Math.cos(p.heading), Math.sin(p.heading)]; const left = op.offset_lateral || 0;
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const [x, y] = [a * shape.x / 2, left + b * shape.y / 2]; return [p.x + ux * x - uy * y, p.y + uy * x + ux * y]; });
      });
    }
    /** @param {any} kit build-tools' @param {any} lent line-tools': st, lineNow, pickLine, attr, label, num, choose, note, old, blocked, nearest, curve, flat, world, tidy, fmt */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.sleepers; const { tidy, fmt } = lent;
      let from = /** @type {number|null} */ (null);
      /** How far out the spacing is measured: over the outer rail, half the distance between the rails' middles. @param {any} x one of line-tools' lines */
      const outerOf = (x) => (o.over === 'rail' ? tidy(Number(x.draft.rail_head_distance) / 2 || RAIL) : 0);
      const spaced = (/** @type {any} */ x, /** @type {number} */ a, /** @type {number} */ b) => (o.spacing >= 0.1 ? placesOf(x.line, a, b, o.spacing, outerOf(x)) : []);
      /** The steps of a row: a sleeper, its material, its type and the copies. @param {any} x one of line-tools' lines @param {number} a @param {number} b */
      function lay(x, a, b) {
        const n = spaced(x, a, b).length; const name = o.name.trim() || t('model.edit.sleepers.one');
        if (!(o.spacing >= 0.1)) { s.error = t('model.edit.sleepers.close'); return false; }
        if (n > MOST) { s.error = t('model.edit.sleepers.many', { n: i18n.formatNumber(n), most: i18n.formatNumber(MOST) }); return false; }
        const place = { alignment: x.ref, distance: tidy(a), station: null, offset_lateral: null, offset_vertical: tidy(-o.under - o.height), rotation: null, follow: x.line.cants.length ? 'cant' : 'profile' };
        const at = x.line.at(a); const q = kit.fromModel([at.x, at.y, at.flat || 0]);
        const ahead = kit.fromModel([at.x + Math.cos(at.heading), at.y + Math.sin(at.heading), at.flat || 0]);
        // The core turns it with the line; until then it is drawn so.
        const { steps } = ones(kit, o, name, [{ length: o.length, at: [tidy(q[0]), tidy(q[1])], turn: tidy(Math.atan2(ahead[1] - q[1], ahead[0] - q[0]) * 180 / Math.PI) }]);
        steps.push(n > 1 ? { tool: 'array_along', args: (/** @type {any[]} */ refs) => Object.assign({ id: refs[0], count: n, spacing: o.spacing, outer_offset: outerOf(x) || null }, place) } : { tool: 'place_along', args: (/** @type {any[]} */ refs) => Object.assign({ ids: [refs[0]], spacing: null }, place) });
        return kit.addAll(steps);
      }
      /** @param {number|null} a @param {number|null} b */
      function between(a, b) {
        const x = lent.lineNow(o);
        if (lent.blocked()) return;
        if (!x) { s.error = t('model.edit.alignment.none'); return; }
        if (lay(x, a === null ? 0 : a, b === null ? x.line.length : b)) from = null;
      }
      const near = (/** @type {any} */ x, /** @type {number[]} */ q) => tidy(lent.nearest(x.line, lent.world(q)).at, 2);
      return {
        place(/** @type {number[]} */ q) {
          const x = lent.lineNow(o);
          if (lent.blocked()) return;
          if (!x) { s.error = t('model.edit.alignment.none'); return; }
          const d = near(x, q);
          if (from === null) { from = d; return; }
          if (Math.abs(d - from) >= 0.01) between(Math.min(d, from), Math.max(d, from));
        },
        sketch() {
          const x = lent.lineNow(o);
          if (!x) return [];
          const out = /** @type {any[]} */ ([{ pts: lent.curve(x.line), high: true }]);
          if (!s.hover) return out;
          const d = near(x, s.hover); const p = lent.flat(x.line.at(d));
          if (from !== null && Math.abs(d - from) > 0.01) {
            const [a, b] = [Math.min(d, from), Math.max(d, from)]; const row = spaced(x, a, b); const n = row.length;
            // Each sleeper as the line across that it is, as long as they are few enough to be told apart.
            for (let k = 0; k < Math.min(n, 300); k++) {
              const c = x.line.at(row[k]); const [sx, sy] = [-Math.sin(c.heading) * o.length / 2, Math.cos(c.heading) * o.length / 2];
              out.push({ pts: [lent.flat(Object.assign({}, c, { x: c.x + sx, y: c.y + sy })), lent.flat(Object.assign({}, c, { x: c.x - sx, y: c.y - sy }))] });
            }
            out.push({ pts: lent.curve(x.line, a, b), high: true, at: p, label: t('model.edit.sleepers.count', { n, length: fmt(b - a) }) });
          } else out.push({ pts: [p, s.hover], at: p, label: alignment.stationText(x.line.station(d), (/** @type {number} */ v) => fmt(v)) });
          return out;
        },
        fields() {
          const { label, attr, choose, num, note } = lent; const x = lent.lineNow(o); const n = x ? spaced(x, 0, x.line.length).length : 0;
          return lent.old() || [lent.pickLine(), num('spacing', { step: '0.05' }), choose('over', ['line', 'rail']), num('length', { step: '0.1' }), num('width', { step: '0.01' }), num('height', { step: '0.01' }), num('under', { step: '0.01' }, true),
            choose('material', Object.keys(MATERIALS)), choose('pad', PADS, (/** @type {string} */ v) => t('model.edit.sleepers.pad.' + (v || 'none'))), kit.textField(label('name'), o, 'name', attr('name')),
            x ? note('all', t('model.edit.sleepers.all', { n: i18n.formatNumber(n), length: fmt(x.line.length) })) : null,
            x ? basic.button({ label: label('whole'), icon: 'check', size: 'sm', title: t('model.edit.sleepers.whole.tip'), 'data-model-tools-build': 'sleepers.whole', onClick: () => { s.error = ''; between(null, null); kit.render(); } }) : null].filter(Boolean);
        },
        step: () => 'model.edit.sleepers.' + (from === null ? 'first' : 'second'),
        choices: () => [t('model.edit.sleepers.each', { d: fmt(o.spacing) })],
        leave() { from = null; },
      };
    }
    return { create, STATE, ones, rowOf, MATERIALS, countOf, placesOf, MOST };
  });
})();
