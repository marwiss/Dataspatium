// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What Trappa and Ramp of Bygg took over from core 1.60.0 (P-64, P-65, P-412, P-497, P-625), for ui/bearbeta/model-tools:
 * - a stair of boards, open or closed between them, in place of solid flights, and stringers on one or both sides;
 * - a stair or a ramp made flight by flight: each pair of clicks is one flight of the whole, which starts at the height the one before
 *   ended at, with a landing after it when one is given. The whole is a new one of the form chosen, or one the model or the change set has;
 * - a spiral stair, clicked at its centre and then where its first step lies, and steps that wind through a turn instead of a landing
 *   (core 1.61.0); both are solid or of boards, without boards between the treads and without stringers;
 * - Bjälklagshål over a stair, as large as the headroom above it asks for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/stair-parts', ['ui/base', 'ui/basic', 'ui/bearbeta/form-tools'], (base, basic, { moreTurns, moreOptions }) => {
    const { t, i18n } = base;
    /** How the steps are built, and where the stringers stand as the stair rises. */
    const BUILDS = ['solid', 'open', 'closed']; const SIDES = ['none', 'left', 'right', 'both'];
    /** The class of a whole and of its flights, and the forms a whole made here may have, the one offered first first. */
    const WHOLES = {
      stair: { cls: 'IfcStair', flight: 'IfcStairFlight', forms: ['TWO_STRAIGHT_RUN_STAIR', 'QUARTER_TURN_STAIR', 'HALF_TURN_STAIR', 'TWO_QUARTER_TURN_STAIR', 'STRAIGHT_RUN_STAIR'] },
      ramp: { cls: 'IfcRamp', flight: 'IfcRampFlight', forms: ['TWO_STRAIGHT_RUN_RAMP', 'QUARTER_TURN_RAMP', 'HALF_TURN_RAMP', 'STRAIGHT_RUN_RAMP'] },
    };
    /** The thickness of a landing under a stair, which has none of its own (metres). */
    const LANDING = 0.2;
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.'); return /^[-+]?\d*\.?\d+$/.test(x) ? Number(x) : null; };
    const idOf = (v) => (/^\d+$/.test(v) ? Number(v) : v);

    /**
     * @param {{s: any, addAll: (list: Array<{tool: string, args: any}>) => boolean, add: (name: string, args: any) => boolean, ops: () => any[], stairs: () => Array<{id: number|string, name: string|null, typ: string}>,
     *   storey: () => any, storeys: () => any[], storeyArg: () => string|null, num: Function, optionalNumber: Function, render: () => void}} kit stairs: the model's stairs and ramps
     */
    function create(kit) {
      const { s } = kit;
      const st = /** @type {any} */ ({
        build: 'solid', tread: 0.04, riser: 0.02, nosing: 0, sides: 'none', thickness: 0.05, depth: '',
        // whole: '' for a stair in one step, 'new', or the ref or id of the stair the flights belong to.
        stair: { whole: '', form: WHOLES.stair.forms[0], z: 0 }, ramp: { whole: '', form: WHOLES.ramp.forms[0], z: 0 },
        hole: { by: 'draw', stair: '', clear: '', margin: 0 },
        spiral: { inner: 0.15, angle: '', tread: '', risers: '', column: 0 }, winding: { winders: '', first: '', more: '' },
      });
      /** What the tool stood at before each flight, for Ångra steg: the steps there were, the whole and the height. */
      const before = /** @type {Array<{n: number, tool: string, whole: string, z: number}>} */ ([]);

      /** The stairs or the ramps there are: the model's, then the change set's. @param {string} tool */
      function wholes(tool) {
        const cls = WHOLES[tool].cls;
        return kit.stairs().filter((x) => x.typ === cls).map((x) => ({ value: String(x.id), label: x.name ? `${x.name} (#${x.id})` : '#' + x.id }))
          .concat(kit.ops().filter((op) => op && op.tool === 'create_element' && op.ifc_class === cls && op.ref).map((op) => ({ value: String(op.ref), label: op.name ? `${op.name} (${op.ref})` : String(op.ref) })));
      }
      /** Steps taken back give the height and the whole there was before them; a whole that is gone is a new one again. @param {string} tool */
      function settle(tool) {
        for (let was = before[before.length - 1]; was && kit.ops().length <= was.n; was = before[before.length - 1]) { before.pop(); st[was.tool].whole = was.whole; st[was.tool].z = was.z; }
        const o = st[tool];
        if (o.whole && o.whole !== 'new' && !wholes(tool).some((x) => x.value === o.whole)) { o.whole = 'new'; o.z = 0; }
        return o;
      }
      /** Whether the tool makes flights. @param {string} tool */
      const on = (tool) => (tool === 'stair' || tool === 'ramp') && settle(tool).whole !== '';
      /** The height a flight starts at above the storey; 0 for a stair or ramp in one step. @param {string} tool */
      const foot = (tool) => (on(tool) ? st[tool].z : 0);
      /** The height from the storey up to the next one of the same building, or null when there is none. */
      function up() {
        const here = kit.storey();
        // A road or a bridge has no storey above.
        if (!here || (kit.facility && kit.facility())) return null;
        const level = Number(here.elevation) || 0;
        const above = kit.storeys().filter((x) => String(x.building || '') === String(here.building || '')).map((x) => Number(x.elevation)).filter((z) => Number.isFinite(z) && z > level + 0.01);
        return above.length ? tidy(Math.min(...above) - level) : null;
      }

      /** Whether the stair in one step is a spiral, and whether its steps wind through the turn. */
      const spiral = () => !on('stair') && /^spiral/.test(s.stair.turn);
      const winding = () => !on('stair') && !spiral() && s.stair.turn !== 'straight' && (numberOf(st.winding.winders) || 0) > 0;
      const turning = () => spiral() || winding();
      /** A field that may be empty: its number, null when it is. @param {any} v */
      const some = (v) => { const x = numberOf(v); return x !== null && x > 0 ? x : null; };
      /**
       * A spiral's or a winding turn's fields, onto create_element's. A spiral is placed by its centre and the way it rises at its foot,
       * which lies at right angles to the line from the centre to the first step. @param {any} args @param {number[]} a @param {number[]} b
       * @returns {boolean} false when the fields do not go together
       */
      function turn(args, a, b) {
        const own = args.stair;
        if (winding()) { own.winders = numberOf(st.winding.winders); own.first = some(st.winding.first); if (st.winding.more) own.more_turns = moreTurns(st.winding.more, own.winders); return true; }
        if (!spiral()) return true;
        const o = st.spiral; const angle = some(o.angle); const tread = some(o.tread); const risers = some(o.risers);
        if (angle !== null && tread !== null) { s.error = t('model.edit.stair.spiral.either'); return false; }
        args.rotation = tidy(((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + (own.turn === 'left' ? 90 : -90)) % 360 + 360) % 360);
        own.spiral = Object.assign({ inner_radius: o.inner }, angle !== null ? { angle } : {}, o.column > 0 ? { column: o.column } : {});
        own.tread_length = tread;
        if (risers !== null) { own.risers = risers; own.max_riser = null; }
        return true;
      }

      /** The boards and stringers chosen, onto a stair's fields; a solid stair without stringers stays as it was. @param {any} stair */
      function build(stair) {
        if (st.nosing > 0) stair.nosing = st.nosing;
        if (turning()) { if (st.build !== 'solid') stair.tread_thickness = st.tread; return stair; }
        if (st.build !== 'solid') stair.tread_thickness = st.tread;
        if (st.build === 'closed') stair.riser_thickness = st.riser;
        const depth = numberOf(st.depth);
        if (st.sides !== 'none') stair.stringers = { thickness: st.thickness, depth: depth !== null && depth > 0 ? depth : null, sides: st.sides };
        return stair;
      }
      /**
       * One flight from a to b of the whole chosen, with the whole itself when it is new and a landing after the flight.
       * @param {string} tool @param {number[]} a @param {number[]} b @param {any} args create_element's, as for a stair or ramp in one step @returns {boolean}
       */
      function flight(tool, a, b, args) {
        const o = settle(tool); const w = WHOLES[tool]; const own = args[tool]; const top = up();
        const rise = own.rise > 0 ? own.rise : top !== null ? tidy(top - o.z) : null;
        if (rise === null || !(rise > 0)) { s.error = t('model.edit.flight.norise'); return false; }
        // A flight is drawn in the plane its whole lies in: one in a road or a bridge, or on a storey, goes on there.
        const old = o.whole === 'new' ? null : kit.ops().find((op) => op && String(op.ref) === o.whole) || {}; const off = kit.facility && kit.facility();
        if (old && (off ? old.storey !== off.guid : kit.isFacility && kit.isFacility(old.storey))) { s.error = t('model.edit.flight.elsewhere'); return false; }
        const fresh = o.whole === 'new'; const was = { n: kit.ops().length, tool, whole: o.whole, z: o.z };
        const part = (refs) => (fresh ? refs[0] : idOf(o.whole));
        const none = { type: null, shape: null, host: null };
        const steps = /** @type {any[]} */ ([]);
        if (fresh) steps.push({ tool: 'create_element', args: Object.assign({ storey: kit.storeyArg(), ifc_class: w.cls, predefined_type: o.form, name: args.name, at: null, z: null, rotation: null, part_of: null }, none) });
        steps.push({ tool: 'create_element', args: (refs) => Object.assign({}, args, { storey: null, ifc_class: w.flight, name: null, z: o.z, part_of: part(refs), [tool]: Object.assign({}, own, { rise, landing: null }) }) });
        if (own.landing > 0) {
          const l = own.landing; const run = tool === 'ramp' ? own.length : Math.hypot(b[0] - a[0], b[1] - a[1]); const way = Math.atan2(b[1] - a[1], b[0] - a[0]);
          const thick = own.thickness || LANDING;
          steps.push({ tool: 'create_element', args: (refs) => Object.assign({}, none, { storey: null, ifc_class: 'IfcSlab', predefined_type: 'LANDING', name: null, at: [tidy(a[0] + Math.cos(way) * (run + l / 2)), tidy(a[1] + Math.sin(way) * (run + l / 2))],
            z: tidy(o.z + rise - thick), rotation: tidy(way * 180 / Math.PI), shape: { profile: 'rectangle', x: l, y: own.width, radius: null, outline: null, depth: thick, along: 'z' }, part_of: part(refs) }) });
        }
        if (!kit.addAll(steps)) return false;
        before.push(was);
        if (fresh) { const made = kit.ops().slice(was.n).find((op) => op.ifc_class === w.cls); if (made) o.whole = String(made.ref); }
        o.z = tidy(o.z + rise);
        // The storey above is reached: the next flight begins another stair.
        if (top !== null && o.z > top - 1e-6) { o.whole = 'new'; o.z = 0; }
        return true;
      }
      /** Bjälklagshål's click on a slab when the hole is a stair's. @param {number|string} slab @returns {boolean} */
      function hole(slab) {
        const o = st.hole; const list = wholes('stair'); const chosen = list.find((x) => x.value === o.stair) || (list.length === 1 ? list[0] : null); const clear = numberOf(o.clear);
        if (!chosen) { s.error = t(list.length ? 'model.edit.slabhole.stair.choose' : 'model.edit.slabhole.stair.none'); return false; }
        if (clear === null || !(clear > 0)) { s.error = t('model.edit.slabhole.clear.needed'); return false; }
        return kit.add('create_slab_opening', { slab_id: slab, stair: idOf(chosen.value), clear_height: clear, margin: o.margin || null, name: null });
      }

      const attr = (key, more) => Object.assign({ title: t(`model.edit.${key}.tip`), 'data-model-tools-flight': key }, more || {});
      const choose = (key, own, field, values, say) => basic.select(t('model.edit.' + key), values.map((v) => ({ value: v, label: t(`${say || 'model.edit.' + key}.${v}`) })), own[field], (v) => { own[field] = v; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const size = (key, own, field, zero) => kit.num(t('model.edit.' + key), own[field], attr(key, { step: '0.01' }), (v) => { own[field] = v; }, zero);
      /** Whether the tool makes a whole or flights, of which stair and from what height. @param {string} tool @returns {any[]} */
      function partFields(tool) {
        const o = settle(tool);
        return [
          basic.select(t('model.edit.flight.whole'), [{ value: '', label: t(`model.edit.flight.whole.${tool}`) }, { value: 'new', label: t(`model.edit.flight.new.${tool}`) }].concat(wholes(tool).map((x) => ({ value: x.value, label: t('model.edit.flight.of', { name: x.label }) }))),
            o.whole, (v) => { o.whole = v; o.z = 0; if (v && tool === 'stair') s.stair.turn = 'straight'; kit.render(); }, Object.assign({ inline: '' }, attr('flight.whole'))),
          o.whole === 'new' ? choose('flight.form', o, 'form', WHOLES[tool].forms) : null,
          o.whole ? kit.num(t('model.edit.flight.z'), o.z, attr('flight.z'), (v) => { o.z = v; }, 'signed') : null,
        ].filter(Boolean);
      }
      /** The boards and stringers. @returns {any[]} */
      function buildFields() {
        return [
          turning() ? basic.select(t('model.edit.stair.build'), ['solid', 'open'].map((v) => ({ value: v, label: t('model.edit.stair.build.' + v) })), st.build === 'solid' ? 'solid' : 'open', (v) => { st.build = v; kit.render(); }, Object.assign({ inline: '' }, attr('stair.build')))
            : choose('stair.build', st, 'build', BUILDS),
          st.build !== 'solid' ? size('stair.board', st, 'tread') : null,
          st.build === 'closed' && !turning() ? size('stair.closing', st, 'riser') : null,
          size('stair.nosing', st, 'nosing', true),
          turning() ? null : choose('stair.strings', st, 'sides', SIDES),
          st.sides !== 'none' && !turning() ? size('stair.string.thickness', st, 'thickness') : null,
          st.sides !== 'none' && !turning() ? kit.optionalNumber(t('model.edit.stair.string.depth'), st, 'depth', attr('stair.string.depth')) : null,
        ].filter(Boolean);
      }
      /** A spiral's measures, or a turn's winding steps. @returns {any[]} */
      function turnFields() {
        const maybe = (key, own, field) => kit.optionalNumber(t('model.edit.' + key), own, field, attr(key));
        if (on('stair') || s.stair.turn === 'straight') return [];
        if (!spiral()) {
          const steps = maybe('stair.winders', st.winding, 'winders'); steps.addEventListener('change', () => kit.render());
          return [steps, winding() ? maybe('stair.before', st.winding, 'first') : null,
            winding() ? basic.select(t('model.edit.stair.more'), moreOptions(), st.winding.more, (v) => { st.winding.more = v; kit.render(); }, Object.assign({ inline: '' }, attr('stair.more'))) : null].filter(Boolean);
        }
        return [size('stair.inner', st.spiral, 'inner'), maybe('stair.angle', st.spiral, 'angle'), maybe('stair.tread', st.spiral, 'tread'), maybe('stair.risers', st.spiral, 'risers'), size('stair.column', st.spiral, 'column', true)];
      }
      /** Bjälklagshål's: drawn, or over a stair. @returns {any[]} */
      function holeFields() {
        const o = st.hole; const list = wholes('stair');
        const by = choose('slabhole.by', o, 'by', ['draw', 'round', 'stair']);
        if (o.by === 'draw') return [by];
        return [by, basic.select(t('model.edit.slabhole.stair'), (list.length === 1 ? [] : [{ value: '', label: t(list.length ? 'model.edit.slabhole.stair.choose' : 'model.edit.slabhole.stair.none') }]).concat(list), list.some((x) => x.value === o.stair) ? o.stair : list.length === 1 ? list[0].value : '', (v) => { o.stair = v; }, Object.assign({ inline: '' }, attr('slabhole.stair'))),
          kit.optionalNumber(t('model.edit.slabhole.clear'), o, 'clear', attr('slabhole.clear')), size('slabhole.margin', o, 'margin', true)];
      }
      /** The choices that shape what the tool makes, for the line at the bottom of the view. @param {string} tool @returns {string[]} */
      function choices(tool) {
        const out = [];
        if (tool === 'stair' && st.build !== 'solid') out.push(t('model.edit.stair.build.' + (turning() ? 'open' : st.build)));
        if (tool === 'stair' && winding()) out.push(t('model.edit.stair.winding', { n: numberOf(st.winding.winders) }));
        if (on(tool)) out.push(t('model.edit.flight.from', { z: i18n.formatNumber(st[tool].z) }));
        return out;
      }
      return { state: st, on, foot, up, build, turn, spiral, turnFields, flight, hole, overStair: () => st.hole.by === 'stair', roundHole: () => st.hole.by === 'round', partFields, buildFields, holeFields, choices };
    }
    return { BUILDS, SIDES, WHOLES, create };
  });
})();
