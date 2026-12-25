// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Plansymboler, a tool of ui/bearbeta/form-tools (P-552, core 1.60.0's create_plan_symbols): the doors and windows clicked or marked,
 * or all of the model when none is, get their plan symbols in the file, so that other programs draw them in a plan. The app's own
 * plans read the shape and need none. Symbols another program drew stay unless they are to be drawn anew.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/symbol-tool', ['ui/base', 'ui/basic'], (base, basic) => {
    const { t } = base;
    const WAYS = ['make', 'replace', 'remove']; const FILL = /^Ifc(Door|Window)/;

    /** @param {{s: any, add: (name: string, args: any) => boolean, render: () => void, marked: () => any[], typeOf?: (id: any) => string, letGo: (view: any) => void}} kit form-tools' */
    function create(kit) {
      const { s } = kit; const st = { way: 'make' };
      /** Those that are doors and windows; the 3D view does not say what an element is, and then the model does (G445). */
      const fills = (view, ids) => ids.filter((id) => { const type = view && view.typeOf ? String(view.typeOf(id) || '-') : (kit.typeOf && kit.typeOf(id)) || ''; return !type || FILL.test(type); });
      const ids = (view) => (s.group && s.group.length ? s.group.slice() : fills(view, kit.marked()));
      /** A click takes a door or a window, or lets it go. @param {any} view @param {any} id */
      function click(view, id) {
        if (!fills(view, [id]).length) { s.error = t('model.edit.turn.pick'); return; }
        const group = s.group || [];
        s.group = group.some((g) => String(g) === String(id)) ? group.filter((g) => String(g) !== String(id)) : group.concat([id]);
        s.picked = s.group.length ? s.group[0] : null;
        if (view.select) view.select(s.group.slice());
      }
      function run(view) {
        const list = ids(view); s.error = '';
        if (kit.add('create_plan_symbols', { ids: list.length ? list : null, replace: st.way === 'replace' ? true : null, remove: st.way === 'remove' ? true : null })) kit.letGo(view);
        kit.render();
      }
      /** The tool's options. @param {any} view @returns {any[]} */
      function fields(view) {
        const n = ids(view).length;
        return [basic.select(t('model.edit.symbols.way'), WAYS.map((v) => ({ value: v, label: t('model.edit.symbols.way.' + v) })), st.way, (v) => { st.way = v; kit.render(); }, { inline: '', title: t('model.edit.symbols.way.tip'), 'data-model-tools-form': 'symbols.way' }),
          basic.button({ label: n ? t('model.edit.symbols.run', { n }) : t('model.edit.symbols.run.all'), icon: 'check', size: 'sm', title: t('model.edit.symbols.run.tip'), 'data-model-tools-form': 'symbols.run', onClick: () => run(view) })];
      }
      return { state: st, click, fields, step: () => 'model.edit.symbols.pick', choices: () => [t('model.edit.symbols.way.' + st.way)] };
    }
    return { WAYS, create };
  });
})();
