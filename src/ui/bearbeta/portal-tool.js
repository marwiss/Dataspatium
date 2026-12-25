// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Portalram (P-430), a tool of Bygg that ui/bearbeta/build-tools shows with its own: two clicks give the feet of a frame's two columns,
 * the fields its height at the eaves, its pitch, its sections and how many frames stand in the row. The steps are the core's own: the
 * columns (IfcColumn) and the rafters (IfcMember RAFTER along a line with heights), an assembly RIGID_FRAME of them (IfcElementAssembly)
 * and a row of it (array_elements). The eaves' height is where the centre lines of the column and the rafter meet; the column ends
 * under the rafter and the rafter starts at the column's outer face. Haunches, end plates and the frame's strength are not reckoned.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/portal-tool', ['ui/base', 'ui/basic'], (base, basic) => {
    const { t, i18n } = base;
    const RAD = Math.PI / 180;
    const PROFILES = ['rectangle', 'i'];
    /** The sections each profile starts from when chosen (metres): glued timber, or a rolled section of the size of an IPE. */
    const START = {
      rectangle: { columnX: 0.19, columnY: 0.45, rafterX: 0.19, rafterY: 0.495 },
      i: { columnX: 0.2, columnY: 0.4, rafterX: 0.17, rafterY: 0.36 },
    };
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    const defaults = () => Object.assign({ eaves: 4.5, pitch: 6, frames: 5, spacing: 6, profile: 'rectangle', web: 0.009, flange: 0.013, name: '' }, START.rectangle);

    /** A section as create_element's shape has it, every key given: its depth across the frame stands along the frame. */
    function section(o, x, y, more) {
      return Object.assign({ profile: o.profile, x, y, radius: null, outline: null, wall: o.profile === 'i' ? o.web : null, flange: o.profile === 'i' ? o.flange : null, fillet: null, section: null, depth: null, along: null }, more);
    }
    /**
     * What keeps a frame from being made, as a text's key, or ''. @param {any} o @param {number} span
     */
    function refusal(o, span) {
      if (!(span > 2 * o.columnY)) return 'model.edit.portal.err.span';
      const { top, rise } = heights(o, span);
      return top <= 0.1 ? 'model.edit.portal.err.low' : rise < 0 ? 'model.edit.portal.err.span' : '';
    }
    /** The column's height, and the rise from the eaves to the ridge (metres). */
    function heights(o, span) {
      const tan = Math.tan(o.pitch * RAD); const cos = Math.cos(o.pitch * RAD);
      return { top: tidy(o.eaves - tan * o.columnY / 2 - o.rafterY / 2 / cos), rise: tidy(tan * span / 2) };
    }
    /**
     * The steps of a row of frames whose first stands from a to b, in the storey's plane; the others to the left seen from a, to the
     * right with a negative spacing. A step's args that name an earlier step are a function of the refs made so far.
     * @param {number[]} a @param {number[]} b @param {any} o @param {string|null} storey
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(a, b, o, storey) {
      const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const u = [(b[0] - a[0]) / span, (b[1] - a[1]) / span];
      const at = (d) => [tidy(a[0] + u[0] * d), tidy(a[1] + u[1] * d)];
      const { top, rise } = heights(o, span); const tan = Math.tan(o.pitch * RAD);
      const name = o.name.trim() || t('model.edit.tool.portal');
      const turn = tidy(Math.atan2(u[1], u[0]) / RAD);
      const element = (args) => ({ tool: 'create_element', args: Object.assign({ storey, predefined_type: null, object_type: null, type: null, stair: null, part_of: null, host: null }, args) });
      // The section's depth (its y) lies along the frame, so the column is turned a quarter from the frame's line.
      const column = (d) => element({ ifc_class: 'IfcColumn', predefined_type: 'COLUMN', name: t('model.edit.portal.column'), at: at(d), z: 0, rotation: tidy(((turn + 90) % 360 + 360) % 360), shape: section(o, o.columnX, o.columnY, { depth: top, along: 'z' }) });
      // The rafter runs from the column's outer face to where its underside meets the other's under the ridge.
      const out = o.columnY / 2; const short = o.rafterY / 2 * Math.sin(o.pitch * RAD);
      const rafter = (from, to, way) => element({ ifc_class: 'IfcMember', predefined_type: 'RAFTER', name: t('model.edit.portal.rafter'), at: null, z: null, rotation: null,
        shape: section(o, o.rafterX, o.rafterY, { path: [[...at(from), tidy(o.eaves - tan * out)], [...at(to - way * short), tidy(o.eaves + rise - tan * short)]] }) });
      const steps = [column(0), column(span), rafter(-out, span / 2, 1), rafter(span + out, span / 2, -1),
        { tool: 'create_assembly', args: (/** @type {string[]} */ refs) => ({ ids: refs.slice(0, 4), name, predefined_type: 'RIGID_FRAME', object_type: null, type_name: null }) }];
      if (o.frames > 1) steps.push({ tool: 'array_elements', args: (/** @type {string[]} */ refs) => ({ ids: [refs[4]], count: o.frames, dx: tidy(-u[1] * o.spacing), dy: tidy(u[0] * o.spacing), dz: null, assembly: null }) });
      return steps;
    }

    /**
     * @param {{s: any, addAll: (list: any[]) => boolean, storeyArg: () => string|null, num: Function, textField: Function, render: () => void}} kit what the
     *   tool takes from model-tools
     */
    function create(kit) {
      const o = defaults();
      const fmt = (v, digits = 2) => i18n.formatNumber(Math.round(v * 10 ** digits) / 10 ** digits);
      /** The frame's two feet: its steps, or the reason why not. @param {number[]} a @param {number[]} b @returns {boolean} */
      function place(a, b) {
        const no = refusal(o, Math.hypot(b[0] - a[0], b[1] - a[1]));
        if (no) { kit.s.error = t(no); return false; }
        return kit.addAll(stepsOf(a, b, o, kit.storeyArg()));
      }
      /** The frames in plan while the second foot is chosen, and the first one's ridge. */
      function sketch(a, b) {
        const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(span > 0)) return [];
        const u = [(b[0] - a[0]) / span, (b[1] - a[1]) / span];
        const lines = Array.from({ length: Math.min(o.frames, 100) }, (_, i) => ({ pts: [a, b].map((p) => [tidy(p[0] - u[1] * o.spacing * i), tidy(p[1] + u[0] * o.spacing * i)]) }));
        return [Object.assign(lines[0], { at: [tidy((a[0] + b[0]) / 2), tidy((a[1] + b[1]) / 2)], label: t('model.edit.portal.label', { span: fmt(span), ridge: fmt(o.eaves + heights(o, span).rise) }) })].concat(/** @type {any} */ (lines.slice(1)));
      }
      const attr = (key, more) => Object.assign({ title: t(`model.edit.portal.${key}.tip`), 'data-model-tools-build': `portal.${key}` }, more || {});
      const num = (key, more, zero) => kit.num(t(`model.edit.portal.${key}`), o[key], attr(key, more), (v) => { o[key] = v; kit.render(); }, zero);
      function fields() {
        return [num('eaves'), num('pitch', { step: '1' }, true), kit.num(t('model.edit.portal.frames'), o.frames, attr('frames', { step: '1', min: '1', max: '100' }), (v) => { o.frames = Math.min(100, Math.max(1, Math.round(v))); kit.render(); }), num('spacing', {}, 'signed'),
          basic.select(t('model.edit.portal.profile'), PROFILES.map((v) => ({ value: v, label: t('model.edit.portal.profile.' + v) })), o.profile, (v) => { o.profile = v; Object.assign(o, START[v]); kit.render(); }, Object.assign({ inline: '' }, attr('profile'))),
          num('columnX'), num('columnY'), num('rafterX'), num('rafterY')];
      }
      const more = () => [...(o.profile === 'i' ? [num('web', { step: '0.001' }), num('flange', { step: '0.001' })] : []),
        kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-build': 'portal.name' })];
      const choices = (say) => [say('model.edit.portal.eaves', o.eaves), `${fmt(o.pitch, 1)}°`, t('model.edit.portal.row', { n: o.frames, spacing: fmt(Math.abs(o.spacing)) })];
      return { state: o, place, sketch, fields, more, choices };
    }
    return { START, defaults, refusal, heights, stepsOf, create };
  });
})();
