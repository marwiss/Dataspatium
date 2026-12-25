// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Vägmärke under Väg och spår (Väg 16, IFC 4.3): a sign with its post and foundation where one clicks beside a line, turned to the traffic
 * it is for, with the code the person gives as its class; or street lamps, one or evenly between two clicks (data/road-equipment). They
 * stand on the line's height or the terrain's and follow the line when it is changed. What `line-tools` lends it: its fields, lines and
 * the ground.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/sign-form', ['ui/base', 'data/alignment', 'data/road-equipment'], (base, alignment, equipment) => {
    const { t } = base;
    const STATE = () => ({ what: 'sign', line: '', code: '', title: '', system: t('model.edit.roadsign.system.value'), shape: 'circle', width: 0.6, height: 0.4, low: 2.2, post: 8, arm: 1.5, spacing: '', material: t('model.edit.road.material.steel'), board: t('model.edit.road.material.aluminium'), base: t('model.edit.road.material.concrete'), postwidth: 0.06, footing: 0.4, deep: 0.7, facing: 'auto', left: '', stand: 'line', up: 0 });

    /** @param {any} kit build-tools' @param {any} lent line-tools': st, lineNow, pickLine, ground, attr, label, num, free, choose, note, old, blocked, typed, nearest, curve, flat, world, tidy, fmt, materialGiven */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.roadsign; const { tidy, fmt, typed } = lent;
      let from = /** @type {{d: number, left: number}|null} */ (null);
      const light = () => o.what === 'light'; const row = () => light() && typed(o.spacing) !== null;
      /** Where a point stands along the line: the distance, and how far to its left, or the measure given on the side the point is on. @param {any} x @param {number[]} q */
      function placeOf(x, q) {
        const w = lent.world(q); const d = tidy(lent.nearest(x.line, w).at, 2); const p = x.line.at(d); const [c, n] = [Math.cos(p.heading), Math.sin(p.heading)];
        const left = tidy((w[1] - p.y) * c - (w[0] - p.x) * n, 2); const set = typed(o.left);
        return { d, left: set === null || Number.isNaN(set) ? left : left < 0 ? -Math.abs(set) : Math.abs(set) };
      }
      const pointOf = (/** @type {any} */ x, /** @type {number} */ d, /** @type {number} */ left, ahead = 0) => { const p = x.line.at(d); const [c, n] = [Math.cos(p.heading), Math.sin(p.heading)]; return Object.assign({}, p, { x: p.x - n * left + c * ahead, y: p.y + c * left + n * ahead }); };
      /** How high over the line it stands: the field's, over the line or over the terrain there; null when the terrain is not known there. @param {any} x @param {number} d @param {number} left */
      function upOf(x, d, left) {
        if (o.stand === 'line') return Number(o.up) || 0;
        const at = lent.ground(); const p = pointOf(x, d, left); const z = at ? at(p.x, p.y) : null;
        if (z === null) { s.error = t(at ? 'model.edit.roadsign.outside' : 'model.edit.spaceline.reading'); return null; }
        return z - (Number.isFinite(p.z) ? p.z : 0) + (Number(o.up) || 0);
      }
      /** What is wrong with the measures, in words. */
      function wrong() {
        if (!light() && o.code.trim() && !o.system.trim()) return t('model.edit.roadsign.wrong.system');
        const sizes = light() ? [o.post, o.postwidth] : [o.width, o.shape === 'rectangle' ? o.height : 1, o.postwidth, o.low];
        return sizes.every((v) => v > 0) ? '' : t('model.edit.roadsign.wrong.size');
      }
      /** @param {any} x @param {Array<{d: number, left: number}>} places */
      function put(x, places) {
        const steps = /** @type {any[]} */ ([]); const code = light() ? '' : o.code.trim(); const name = light() ? t('model.edit.roadsign.what.light') : [t('model.edit.roadsign.what.sign'), code].filter(Boolean).join(' ');
        s.error = wrong(); if (s.error) return false;
        for (const { d, left } of places) {
          const up = upOf(x, d, left); if (up === null) return false; const at = lent.flat(pointOf(x, d, left)).map((/** @type {number} */ v) => tidy(v));
          steps.push(...equipment.stepsOf({ what: o.what, name, names: { post: t('model.edit.roadsign.part.post'), footing: t('model.edit.roadsign.part.footing'), arm: t('model.edit.roadsign.part.arm') }, object: t('model.edit.roadsign.what.sign'), code, title: o.title.trim(), system: o.system.trim(), shape: o.shape, width: o.width, height: o.height, low: o.low,
            post: o.post, postWidth: o.postwidth, arm: light() ? o.arm : 0, footing: o.footing, deep: o.deep, storey: kit.storeyArg(), at, line: x.ref, distance: d, left, up, facing: o.facing }, steps.length));
        }
        // The materials last, once for all of them: the posts with their arms, the foundations and the board.
        const made = steps.slice(); const styled = new Set();
        for (const [part, given, kind] of /** @type {[string, string, 'steel'|'aluminium'|'concrete'][]} */ ([['post', o.material, 'steel'], ['footing', o.base, 'concrete'], ['board', o.board, 'aluminium']])) {
          const at = made.flatMap((step, i) => (step.part === part ? [i] : [])); if (at.length) steps.push(...lent.materialGiven(given, kind, (/** @type {any[]} */ refs) => at.map((i) => refs[i]), styled));
        }
        return kit.addAll(steps);
      }
      const spread = (/** @type {{d: number, left: number}} */ a, /** @type {{d: number, left: number}} */ b) => { const at = equipment.spread(a.d, b.d, Number(typed(o.spacing))); return at ? at.map((d) => ({ d, left: a.left })) : null; };
      /** A sign or a lamp in the plan: a line across as wide as the board, with an arrow to the traffic it is for. @param {any} x @param {{d: number, left: number}} at */
      function drawn(x, at) {
        const half = (light() ? 0.35 : o.width / 2) || 0.3; const p = (/** @type {number} */ a, /** @type {number} */ b) => lent.flat(pointOf(x, at.d, at.left + a, b)); const back = equipment.along(light() ? 'auto' : o.facing, at.left) ? -1 : 1;
        return [{ pts: [p(-half, 0), p(half, 0)], high: true }].concat(light() ? [] : [{ pts: [p(0, 0), p(0, back)], high: true }, { pts: [p(0.25, back * 0.7), p(0, back), p(-0.25, back * 0.7)], high: true }]);
      }
      return {
        place(/** @type {number[]} */ q) {
          if (lent.blocked()) return; const x = lent.lineNow(o); if (!x) { s.error = t('model.edit.alignment.none'); return; }
          const at = placeOf(x, q); if (!row()) { put(x, [at]); return; }
          if (!from) { from = at; return; }
          const all = spread(from, at); if (!all) { s.error = t('model.edit.roadsign.wrong.spacing', { n: equipment.MOST }); return; }
          if (put(x, all)) from = null;
        },
        sketch() {
          const x = lent.lineNow(o); if (!x) return []; const out = /** @type {any[]} */ ([{ pts: lent.curve(x.line), high: true }]); if (!s.hover) return out;
          const at = placeOf(x, s.hover); const all = row() && from ? spread(from, at) || [from] : [at]; for (const one of all) out.push(...drawn(x, one));
          const p = lent.flat(pointOf(x, at.d, at.left)); out.push({ pts: [lent.flat(x.line.at(at.d)), p], at: p, label: `${alignment.stationText(x.line.station(at.d), (/** @type {number} */ v) => fmt(v))}, ${fmt(Math.abs(at.left))} m ${t('road.place.' + (at.left < 0 ? 'right' : 'left'))}` });
          return out;
        },
        fields() {
          const old = lent.old(); if (old) return old; const { label, attr, choose, num, free } = lent; const text = (/** @type {string} */ key) => kit.textField(label(key), o, key, attr(key));
          const onGround = lent.ground(true); if (!onGround) o.stand = 'line';
          const what = choose('what', ['sign', 'light'], undefined, (/** @type {string} */ v) => { from = null; o.postwidth = v === 'light' ? 0.14 : 0.06; o.footing = v === 'light' ? 0.6 : 0.4; o.deep = v === 'light' ? 1.2 : 0.7; }); what.setAttribute('data-long', '');
          const system = light() ? null : text('system'); if (system) { system.setAttribute('data-long', ''); system.setAttribute('data-above', ''); } // an ordinance is called by a long name
          return [what, lent.pickLine(),
            ...(light() ? [num('post', { step: '0.5' }), num('arm', { step: '0.1' }, true), free('spacing')] : [text('code'), text('title'), system, choose('shape', equipment.SHAPES), num('width', { step: '0.1' }), o.shape === 'rectangle' ? num('height', { step: '0.1' }) : null, num('low', { step: '0.1' }), choose('facing', ['auto', 'along', 'against'])]),
            free('left'), onGround ? choose('stand', ['line', 'ground']) : null, num('up', { step: '0.1' }, 'signed'), num('postwidth', { step: '0.01' }), num('footing', { step: '0.1' }, true), num('deep', { step: '0.1' }, true)].filter(Boolean);
        },
        more: () => ['material', 'base'].concat(light() ? [] : ['board']).map((key) => kit.textField(lent.label(key), o, key, lent.attr(key))),
        step: () => 'model.edit.roadsign.' + (!row() ? 'pick' : from ? 'second' : 'first'),
        choices: () => [light() ? t('model.edit.roadsign.what.light') : [t('model.edit.roadsign.what.sign'), o.code.trim()].filter(Boolean).join(' ')],
        /** What it makes, when that is not what the tool is called by. */
        named: () => (light() ? t('model.edit.roadsign.what.light') : ''),
        leave() { from = null; },
      };
    }
    return { create, STATE };
  });
})();
