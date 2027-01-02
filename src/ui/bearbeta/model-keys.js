// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two letters for each of Modellera's tools (P-118), as in Revit, whose letters they are where Revit has the tool: WA a wall, DR a
 * door, AL align. They work while the 3D view or the plan has the focus and nothing else is typed there: not in a field, not with
 * Ctrl, Alt or the Windows key, and not while walking or flying, whose keys are letters. The two letters come within a second and a
 * half. None begins with F or O, which fit and turn the projection at once.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-keys', [], () => {
    /** The letters by tool and panel (ui/bearbeta/model-tools TOOLS and ACTIONS); the same in every language. */
    const KEYS = { wall: 'WA', door: 'DR', window: 'WN', recess: 'RC', slab: 'SB', slabhole: 'SH', roof: 'RF', stair: 'ST', railing: 'RA', grid: 'GR', guideline: 'GL', column: 'CL', beam: 'BM', portal: 'PF', analysis: 'SA', footing: 'WF', join: 'WJ', clip: 'CP', repair: 'RE', ground: 'TP', space: 'RM', separator: 'RS', grossarea: 'GA', covering: 'CV', trim: 'SK', fitout: 'KB', reseat: 'WO', turn: 'WT', refit: 'CF', symbols: 'PS', curtain_wall: 'CW', ramp: 'RP', dormer: 'DM', pipe: 'PI', fitting: 'PJ', insulate: 'IN', servicespace: 'SV', framing: 'WS', layerparts: 'BP', placetype: 'PT', rebar: 'RB', stirrups: 'SP', roomoutline: 'RD', copyin: 'IE', house: 'HM', flat: 'RL', flatin: 'LF', alignment: 'LN', sweep: 'LS', along: 'LP', swept: 'KS', sleepers: 'TS', turnout: 'VX', spaceline: 'LI', survey: 'SU', roadmark: 'VM', roadsign: 'VS', junction: 'VK', splitalong: 'DS', lineredraw: 'LR',
      terrain: 'TE', cutterrain: 'TC', building: 'BU', copybuilding: 'BC', existing: 'BE', volumeparts: 'BV', propertyline: 'PL', boreholes: 'BH',
      move: 'MV', copy: 'CO', rotate: 'RO', mirror: 'MM', array: 'AR', ends: 'TR', split: 'SL', merge: 'JN', flip: 'RV', align: 'AL', drawstatus: 'DT', extend: 'EX', totype: 'TY', assembly: 'AS', batch: 'BA', phases: 'PH', anyclass: 'NE', delete: 'DE', measure: 'ME', walldims: 'DW', devices: 'EL' };
    const TOOL = new Map(Object.entries(KEYS).map(([name, keys]) => [keys, name]));
    const FIRST = new Set(Object.values(KEYS).map((k) => k[0]));
    /** How long the second letter is waited for. */
    const WAIT = 1500;
    /** A tool's letters after its tip, "… (WA)"; the tip alone for a tool without. @param {string} name @param {string} tip */
    const withKeys = (name, tip) => (KEYS[name] ? `${tip} (${KEYS[name]})` : tip);
    const typing = (el) => !!(el && el.closest && el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], dm-input, dm-select, [role="menu"], [role="listbox"]'));

    /**
     * Listens on the views' elements. @param {Array<HTMLElement|null>} els @param {{run: (name: string) => void, busy?: () => boolean, remove?: () => boolean}} options
     *   busy: true while letters mean something else (walking and flying); remove: Delete, taking away what is chosen, false when nothing is
     *   @returns {() => void} takes the listeners away
     */
    function attach(els, options) {
      let first = ''; let at = 0;
      const onKey = (/** @type {KeyboardEvent} */ ev) => {
        const letter = /^[a-z]$/i.test(ev.key) ? ev.key.toUpperCase() : '';
        if (!letter || ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat || typing(ev.target) || (options.busy && options.busy())) { if (ev.key !== 'Shift') first = ''; return; }
        const name = first && ev.timeStamp - at <= WAIT ? TOOL.get(first + letter) : undefined;
        if (name) {
          first = '';
          // The view's own single letters (F, O) never see the second one.
          ev.preventDefault(); ev.stopImmediatePropagation();
          options.run(name);
          return;
        }
        first = FIRST.has(letter) ? letter : ''; at = ev.timeStamp;
      };
      // On the way up: a corner or a point being edited has had its Delete by then.
      const onDelete = (/** @type {KeyboardEvent} */ ev) => {
        if (ev.key !== 'Delete' || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || ev.repeat || typing(ev.target)) return;
        if (options.remove && options.remove()) ev.preventDefault();
      };
      const on = els.filter((el) => !!el);
      for (const el of on) { el.addEventListener('keydown', onKey, true); el.addEventListener('keydown', onDelete); }
      return () => { for (const el of on) { el.removeEventListener('keydown', onKey, true); el.removeEventListener('keydown', onDelete); } };
    }
    return { KEYS, attach, withKeys };
  });
})();
