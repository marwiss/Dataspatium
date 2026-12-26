// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Catalogue 1.52.0 (core 1.61.0) for ai/write-tools: spiral stairs (stair.spiral) and stairs that wind through their turn
 * (stair.winders) in create_element and edit_element, the outer corners of a tube and the ends of an angle's legs (outer_fillet and
 * edge_radius), and the operations assign_layer, edit_layer, remove_layer and set_face_style. A call is checked as far as it can be
 * without the model; the rest is the core's to check. `describe` says a step in the person's language.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-turns', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    const { LIMITS } = catalogue;
    const SPIRAL = ['inner_radius', 'outer_radius', 'angle', 'column'];
    /** The PredefinedType a stair of each form may have, the one it gets first. */
    const FORMS = { spiral: ['SPIRAL_STAIR', 'CURVED_RUN_STAIR'], quarter: ['QUARTER_WINDING_STAIR'], half: ['HALF_WINDING_STAIR'], 1: ['TWO_QUARTER_WINDING_STAIR'], 2: ['THREE_QUARTER_WINDING_STAIR'] };
    /** The longest text of IfcLabel and IfcIdentifier. */
    const LABEL = 255;
    const COLOUR = /^#[0-9A-Fa-f]{6}$/;

    /** @param {any} h ai/write-tools' helpers: given, finite, number, idOrRef, idList, idsText, fmt */
    function create(h) {
      const { given, finite, number, fmt, idsText } = h;
      const t = (k, p) => D.t(k, p);
      const within = (v, name) => (key, options) => { try { return number(v, key, options); } catch (e) { throw new Error(`${name}.` + String((e && e.message) || e)); } };
      const yes = (a, key) => { if (!given(a[key]) || a[key] === false) return false; if (a[key] !== true) throw new Error(`${key} must be true, false or null`); return true; };

      /** stair.spiral's measures, only those given. @param {any} v @param {boolean} edited edit_element's: what is not given stays */
      function spiral(v, edited) {
        if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !SPIRAL.includes(k))) throw new Error(`stair.spiral must be {${SPIRAL.join(', ')}}, or null`);
        const num = within(v, 'stair.spiral'); const out = /** @type {any} */ ({});
        for (const [key, options] of /** @type {Array<[string, any]>} */ ([['inner_radius', { required: !edited, positive: true }], ['outer_radius', { positive: true }], ['angle', { positive: true, unit: 'degrees' }]])) { const x = num(key, options); if (x !== null) out[key] = x; }
        if (out.inner_radius !== undefined && (out.inner_radius < 0.01 || out.inner_radius > 50)) throw new Error('stair.spiral.inner_radius is from 0.01 to 50 m');
        if (out.angle > LIMITS.max_spiral) throw new Error(`stair.spiral.angle is at most ${LIMITS.max_spiral} degrees`);
        if (out.inner_radius !== undefined && out.outer_radius !== undefined && out.outer_radius - out.inner_radius < 0.1 - 1e-9) throw new Error('stair.spiral.outer_radius must be at least 0.1 m more than inner_radius');
        const column = num('column');
        if (column !== null) {
          if (column < 0) throw new Error("stair.spiral.column is the column's radius in metres, 0 or null for none");
          if (out.inner_radius !== undefined && column > out.inner_radius + 1e-9) throw new Error(`stair.spiral.column ${fmt(column)} m, the column's radius, must be at most the inner radius, ${fmt(out.inner_radius)} m`);
          out.column = column;
        }
        return out;
      }
      /**
       * stair.more_turns (catalogue 1.128.0): one or two quarter turns that wind after the first one; an edit takes them away with []. @param {any} v as sent
       * @param {boolean} editing @returns {any[]}
       */
      function furtherTurns(v, editing) {
        if (!Array.isArray(v) || v.length > 2 || (!v.length && !editing)) throw new Error(`stair.more_turns must be one or two turns after the first, {turn, first, winders}${editing ? ', [] for none' : ''}, or null`);
        return v.map((x, i) => {
          const m = x && typeof x === 'object' ? x : {}; const way = String(m.turn || '').trim().toLowerCase(); const of = `stair.more_turns: turn ${i + 2}`;
          if (way !== 'left' && way !== 'right') throw new Error(of + ' must be left or right');
          if (!Number.isInteger(m.winders) || m.winders < 2 || m.winders > LIMITS.max_winders) throw new Error(`${of} needs winders, a whole number from 2 to ${LIMITS.max_winders}; a stair with a landing is made of flights with part_of`);
          if (given(m.first) && (!Number.isInteger(m.first) || m.first < 1)) throw new Error(`stair.more_turns: first of turn ${i + 2} is a whole number from 1, or null`);
          return { turn: way, first: given(m.first) ? m.first : null, winders: m.winders };
        });
      }
      /** What a turning stair cannot have. @param {any} s */
      function plain(s) {
        if (s.riser_thickness || (s.stringers && s.stringers.sides !== 'none')) throw new Error('a spiral or winding stair is solid or of boards, without risers between them and stringers: leave stair.riser_thickness and stair.stringers null');
      }
      /**
       * create_element's stair.spiral or stair.winders, onto the fields every stair has. @param {any} s the stair as sent
       * @param {any} out its checked fields @param {string|null} turn left, right or null @returns {any}
       */
      function stair(s, out, turn) {
        plain(out);
        if (out.end) throw new Error('stair.end is for a straight stair; a spiral or winding stair takes at and rotation');
        const n = out.risers;
        if (given(s.spiral)) {
          for (const [key, why] of [['first', 'a spiral has no flight before a turn'], ['angle', "a spiral's angle is stair.spiral.angle"], ['winders', 'every step of a spiral winds'], ['more_turns', 'every step of a spiral winds']]) if (given(s[key]) && s[key] !== 0) throw new Error(`stair.${key} must be null with stair.spiral: ${why}`);
          const v = spiral(s.spiral, false); const between = v.outer_radius !== undefined ? v.outer_radius - v.inner_radius : null;
          if (between !== null && given(s.width) && Math.abs(between - out.width) > 0.001) throw new Error(`stair.width ${fmt(out.width)} m is not outer_radius - inner_radius, ${fmt(Math.round(between * 1000) / 1000)} m; give one of width and outer_radius`);
          const width = between !== null ? between : out.width;
          if (width < 0.1 || width > 20) throw new Error('a spiral stair is from 0.1 to 20 m wide');
          if (v.angle !== undefined && out.tread_length !== null) throw new Error('give one of stair.spiral.angle and stair.tread_length (along the walking line, in the middle of the width); the other follows');
          if (n !== null) {
            const angle = v.angle !== undefined ? v.angle : out.tread_length !== null ? (n - 1) * out.tread_length / (v.inner_radius + width / 2) * 180 / Math.PI : null;
            if (n < 3) throw new Error('a spiral stair has at least 3 risers');
            if (angle !== null && (angle > LIMITS.max_spiral + 1e-6 || angle / (n - 1) > 60 + 1e-6)) throw new Error(`a spiral stair of ${n} risers cannot turn ${fmt(Math.round(angle * 10) / 10)} degrees: it turns at most ${LIMITS.max_spiral} degrees, and each step at most 60`);
          }
          if (between !== null && !given(s.width)) out.width = null;
          return Object.assign(out, turn ? { turn } : {}, { spiral: v });
        }
        if (turn === null) throw new Error('stair.winders wind through a turn: give stair.turn left or right');
        if (given(s.angle) && s.angle !== 90 && s.angle !== 180) throw new Error('stair.angle must be 90 (a quarter turn), 180 (a half turn) or null');
        const least = s.angle === 180 ? 4 : 2; const most = Math.min(LIMITS.max_winders, (n !== null ? n : LIMITS.max_risers) - 1);
        if (!Number.isInteger(s.winders) || s.winders < least || s.winders > most) throw new Error(`stair.winders must be a whole number from ${least} to ${most}, or null for a landing in the turn`);
        const first = given(s.first) ? s.first : null; const last = n !== null ? n - s.winders : LIMITS.max_risers;
        if (first !== null && (!Number.isInteger(first) || first < 1 || first > last)) throw new Error(`stair.first must be a whole number from 1 to ${last}, the risers before the winding steps, or null`);
        const more = given(s.more_turns) && !(Array.isArray(s.more_turns) && !s.more_turns.length) ? furtherTurns(s.more_turns, false) : null;
        if (more && s.angle === 180) throw new Error('stair.more_turns follow a quarter turn: stair.angle 90 or null');
        const least2 = more ? s.winders + (first || 1) + more.reduce((sum, m) => sum + m.winders + (m.first || 1) - 1, 0) : 0;
        if (n !== null && least2 > n) throw new Error(`the turns of the stair take ${least2} risers, and it has ${n}: fewer winding steps, or fewer before each turn`);
        return Object.assign(out, { turn, first }, given(s.angle) ? { angle: s.angle } : {}, { winders: s.winders }, more ? { more_turns: more } : {});
      }
      /** edit_element's stair.spiral and stair.winders, onto its other fields. @param {any} v as sent @param {any} out */
      function edited(v, out) {
        if (given(v.spiral)) out.spiral = spiral(v.spiral, true);
        if (given(v.winders)) {
          if (!Number.isInteger(v.winders) || v.winders < 0 || v.winders === 1 || v.winders > LIMITS.max_winders) throw new Error(`stair.winders must be a whole number from 2 to ${LIMITS.max_winders}, 0 to give the turn its landing back, or null`);
          out.winders = v.winders;
        }
        if (given(v.more_turns)) {
          out.more_turns = furtherTurns(v.more_turns, true);
          if (out.more_turns.length && (out.winders === 0 || out.angle === 180 || out.spiral || out.turn === 'straight')) throw new Error('stair.more_turns are quarter turns after one that winds: leave stair.winders, angle, spiral and turn as they are, or null');
        }
        if (out.spiral && !Object.keys(out.spiral).length) throw new Error('stair.spiral gives nothing to change: give inner_radius, outer_radius, angle or column');
        if (out.turn === 'straight' && (out.spiral || out.winders)) throw new Error('a straight stair neither winds nor is a spiral: leave stair.spiral and stair.winders null');
        if (out.spiral && (out.winders || out.first !== undefined || out.angle !== undefined)) throw new Error("a spiral has no winders, first or angle of the stair's; its angle is stair.spiral.angle");
        if (out.spiral && out.spiral.angle !== undefined && out.tread_length !== undefined) throw new Error('give one of stair.spiral.angle and stair.tread_length; the other follows');
        if (out.spiral || out.winders) plain(out);
      }
      /** The PredefinedTypes of a turning stair, or null for another. @param {any} s create_element's stair as checked */
      const formsOf = (s) => (s.spiral ? FORMS.spiral : s.winders ? FORMS[s.more_turns ? s.more_turns.length : s.angle === 180 ? 'half' : 'quarter'] : null);
      /** The width of a stair as checked: a spiral's may be the distance between its radii. @param {any} s */
      const widthOf = (s) => (s.width === null && s.spiral ? s.spiral.outer_radius - s.spiral.inner_radius : s.width);

      /**
       * outer_fillet of rectangle_hollow and edge_radius of l, only what is given (the core's element_section).
       * @param {any} s @param {string} profile @param {(key: string, options: object) => any} num
       * @param {{wall: number, fillet: number|null, x?: number, y?: number, room?: number}} z the section's other sizes
       */
      function corners(s, profile, num, z) {
        const out = /** @type {any} */ ({});
        for (const [key, only, what] of [['outer_fillet', 'rectangle_hollow', 'the outer corners of a rectangular tube'], ['edge_radius', 'l', "the ends of an angle's legs"]]) {
          if (!given(s[key])) continue;
          if (profile !== only) throw new Error(`shape.${key} rounds ${what}; leave it null for the profile ${profile}`);
          const v = num(key, { positive: true }); const root = z.fillet || 0;
          // Beyond this the round corner would cut into the hollow, or into the other face of the leg.
          const most = key === 'outer_fillet' ? Math.min(Math.min(z.x || 0, z.y || 0) / 2, root + z.wall * Math.SQRT2 / (Math.SQRT2 - 1) * 0.99) : Math.min(z.wall, (z.room || 0) - root);
          if (v > most + 1e-9) throw new Error(`shape.${key} ${fmt(v)} m does not fit; at most ${fmt(Math.floor(most * 1e5) / 1e5)} m`);
          out[key] = v;
        }
        return out;
      }

      /** A text of a layer, '' for an empty one, null when not given. @param {any} a @param {string} key */
      function label(a, key) {
        if (a[key] === null || a[key] === undefined) return null;
        if (typeof a[key] !== 'string' || a[key].trim().length > LABEL) throw new Error(`${key} is a text of at most ${LABEL} characters, or null`);
        return a[key].trim();
      }
      /** The layer an operation changes, by its name. */
      function layerOf(a) { const name = label(a, 'layer'); if (!name) throw new Error("layer is required: the presentation layer's name"); return name; }
      const BUILD = {
        assign_layer(cs, a) {
          const op = /** @type {any} */ ({ tool: 'assign_layer', ids: h.idList(cs, a.ids) });
          const name = label(a, 'name'); if (name) op.name = name;
          for (const key of ['description', 'identifier']) { const v = label(a, key); if (v !== null) { if (!name) throw new Error("description and identifier are the layer's: give its name"); op[key] = v; } }
          return op;
        },
        edit_layer(cs, a) {
          const op = /** @type {any} */ ({ tool: 'edit_layer', layer: layerOf(a) });
          const name = label(a, 'name');
          if (name === '') throw new Error('a layer has a name; remove_layer takes the layer away');
          if (name !== null) op.name = name;
          for (const key of ['description', 'identifier']) { const v = label(a, key); if (v !== null) op[key] = v; }
          if (Object.keys(op).length === 2) throw new Error("nothing to change: give the layer's new name, description or identifier");
          if (yes(a, 'merge')) { if (!op.name) throw new Error('merge puts the layer together with the one of the new name: give name'); op.merge = true; }
          return op;
        },
        remove_layer: (cs, a) => ({ tool: 'remove_layer', layer: layerOf(a) }),
        set_face_style(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the element or the type whose faces are coloured');
          const op = /** @type {any} */ ({ tool: 'set_face_style', id: h.idOrRef(cs, a.id, 'id') });
          if (a.faces !== null && a.faces !== undefined) {
            if (!Array.isArray(a.faces) || !a.faces.length || a.faces.length > LIMITS.max_faces || a.faces.some((x) => !Number.isInteger(x) || x < 1)) throw new Error(`faces are 1 to ${LIMITS.max_faces} face numbers from 1, or null for every face`);
            op.faces = a.faces.slice();
          }
          if (yes(a, 'remove')) {
            if (given(a.colour) || given(a.transparency)) throw new Error("remove takes the faces' colour off: leave colour and transparency null");
            return Object.assign(op, { remove: true });
          }
          if (typeof a.colour !== 'string' || !COLOUR.test(a.colour)) throw new Error('colour must be a colour #rrggbb');
          op.colour = a.colour;
          if (given(a.transparency)) {
            if (!finite(a.transparency) || a.transparency < 0 || a.transparency > 1) throw new Error('transparency is from 0 (opaque) to 1, or null');
            op.transparency = a.transparency;
          }
          return op;
        },
      };

      const facts = (parts) => { const s = parts.filter(Boolean).join(', '); return s ? ': ' + s : ''; };
      const said = (op, key) => (op[key] === undefined ? null : op[key] ? t('ai.change.layer.' + key, { value: op[key] }) : t(`ai.change.layer.${key}.none`));
      const DESCRIBE = {
        assign_layer: (op) => (op.name ? t('ai.change.assign_layer', { ids: idsText(op.ids), name: op.name }) : t('ai.change.assign_layer.none', { ids: idsText(op.ids) })) + facts([said(op, 'description'), said(op, 'identifier')]),
        edit_layer: (op) => t(op.merge ? 'ai.change.edit_layer.merge' : op.name ? 'ai.change.edit_layer.name' : 'ai.change.edit_layer', { layer: op.layer, name: op.name || '' }) + facts([said(op, 'description'), said(op, 'identifier')]),
        remove_layer: (op) => t('ai.change.remove_layer', { layer: op.layer }),
        set_face_style: (op) => t(op.remove ? 'ai.change.set_face_style.remove' : 'ai.change.set_face_style', { id: typeof op.id === 'number' ? '#' + op.id : fmt(op.id), colour: op.colour || '', faces: op.faces ? t('ai.change.set_face_style.faces', { n: op.faces.length }) : t('ai.change.set_face_style.all') })
          + (op.transparency ? ', ' + t('ai.change.set_face_style.transparency', { share: fmt(Math.round(op.transparency * 1000) / 10) }) : ''),
      };
      const turnsText = (/** @type {any[]} */ list) => list.map((m) => t('ai.change.stair.winding.more', { n: m.winders, way: t('ai.change.stair.way.' + m.turn) }) + (m.first ? t('ai.change.stair.winding.first', { n: m.first }) : '')).join('');
      /** A spiral or winding stair in words. @param {any} op @param {{rise: string, risers: string, tread: string}} said its parts, as another stair's */
      function stairText(op, { rise, risers, tread }) {
        const s = op.stair; const v = s.spiral; const way = t('ai.change.stair.way.' + (s.turn || 'left')); const width = fmt(Math.round(widthOf(s) * 1000) / 1000);
        const body = v ? t('ai.change.stair.spiral', { width, inner: fmt(v.inner_radius), rise, risers, tread, way }) + (v.angle ? t('ai.change.stair.spiral.angle', { angle: fmt(v.angle) }) : '') + (v.column ? t('ai.change.stair.spiral.column', { radius: fmt(v.column) }) : '')
          : t('ai.change.stair.winding', { width, rise, risers, tread, way, angle: s.angle || 90, n: s.winders }) + (s.first ? t('ai.change.stair.winding.first', { n: s.first }) : '') + (s.more_turns ? turnsText(s.more_turns) : '');
        return body + (s.landing ? t('ai.change.stair.landing', { landing: fmt(s.landing) }) : '');
      }
      /** edit_element's spiral, winders and more_turns, one text each. @param {'spiral'|'winders'|'more_turns'} key @param {any} v @returns {string[]} */
      const editText = (key, v) => (key === 'more_turns' ? [v.length ? t('ai.change.edit.stair.more_turns') + turnsText(v) : t('ai.change.edit.stair.more_turns.none')] : key === 'winders' ? [t(v ? 'ai.change.edit.stair.winders' : 'ai.change.edit.stair.winders.none', { n: v })]
        : [t('ai.change.edit.stair.spiral')].concat(Object.entries(v).map(([k, x]) => t('ai.change.edit.stair.spiral.' + k, { value: fmt(x) }))));
      return {
        has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool),
        build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a),
        describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op),
        stair, edited, formsOf, widthOf, corners, stairText, editText,
      };
    }
    return { create };
  });
})();
