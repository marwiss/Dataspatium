// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What Balk's height is counted to (P-972): the profile's top, middle or underside. create_element lays the profile's middle at the
 * height it is given, or the edge shape.line names (core 1.77.0; also for a beam that slopes or follows points since core 1.81.0, P-1353),
 * which it writes in the model, so that the edge stays when the beam gets another profile.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/beam-level', ['ui/base', 'ui/basic'], (base, basic) => {
    const { t } = base;
    const LEVELS = ['top', 'middle', 'bottom'];
    /**
     * How far a lying profile reaches above and below the line it is drawn along, in metres; null when its sizes are not known.
     * @param {any} shape create_element's shape, or a type's profile and sizes @returns {{up: number, down: number}|null}
     */
    function reachOf(shape) {
      const o = shape || {};
      if (Array.isArray(o.outline) && o.outline.length > 2) { const y = o.outline.map((/** @type {number[]} */ p) => Number(p[1])); return y.every(Number.isFinite) ? { up: Math.max(...y), down: -Math.min(...y) } : null; }
      const half = Number(o.radius) > 0 ? Number(o.radius) : Number(o.y) / 2;
      return half > 0 ? { up: half, down: half } : null;
    }
    /** shape.line for a beam, or null: the middle, or a profile whose height is not known. @param {string} [level] @param {any} [shape] */
    const heldBy = (level, shape) => (level && level !== 'middle' && LEVELS.includes(level) && reachOf(shape) ? level : null);
    /**
     * The choice beside Balk's height. A type whose profile the app does not know the size of leaves only the middle, and it says so.
     * @param {{level?: string}} o the tool's own values @param {any} shape @param {() => void} render
     */
    function field(o, shape, render) {
      const known = !!reachOf(shape); const level = known ? o.level || 'middle' : 'middle';
      return basic.select(t('model.edit.beam.level'), LEVELS.map((v) => ({ value: v, label: t('model.edit.beam.level.' + v) })), level, (/** @type {string} */ v) => { o.level = v; render(); },
        { inline: '', disabled: known ? null : '', title: t(known ? 'model.edit.beam.level.tip' : 'model.edit.beam.level.unknown'), 'data-model-tools-beam': 'level' });
    }
    return { LEVELS, reachOf, heldBy, field };
  });
})();
