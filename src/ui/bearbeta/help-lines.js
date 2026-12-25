// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Hjälplinje (P-541), a tool of ui/bearbeta/model-tools: guide lines through two points, along a line at a distance or through a
 * point, at an angle, and halving the angle between two lines. They are drawn dashed in the plan and, while a tool is at work, in 3D;
 * every tool snaps to them; they are kept in the browser with the model (data/plan-guides) and never become steps of the change set.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/help-lines', ['ui/base', 'ui/basic', 'data/plan-guides'], (base, basic, guides) => {
    const { h, t, i18n } = base;
    const TOOLS = ['guideline']; const ICONS = { guideline: 'guide-line' };
    const WAYS = ['two', 'parallel', 'angle', 'bisector'];

    /**
     * @param {{s: any, datasetId: () => string|null, storey: () => string, num: Function, optionalNumber: Function, render: () => void,
     *   lineNear: (q: number[], x: number, y: number) => number[][]|null, planPoint: (view: any, x: number, y: number) => number[]|null, handle: () => any}} kit
     *   what the tool takes from model-tools; lineNear: the line of the plan under the pointer, in the storey's plane
     */
    function create(kit) {
      const { s } = kit;
      const st = { way: 'two', angle: 45, distance: '', shown: true, first: /** @type {{line: number[][], at: number[]}|null} */ (null) };
      /** @type {Record<string, any[]>} */ let all = {};
      let readFor = '';
      const is = (name) => TOOLS.includes(name);
      const mine = () => all[kit.storey()] || [];
      const picks = () => st.way === 'bisector' || (st.way === 'parallel' && !st.first);

      /** Reads the model's lines the first time they are asked for. */
      function recall() {
        const id = kit.datasetId();
        if (!id || readFor === id) return;
        readFor = id;
        guides.load(id).then((kept) => { if (readFor !== id) return; for (const [k, list] of Object.entries(kept)) all[k] = list.concat(all[k] || []); if (Object.keys(kept).length) { show(); kit.render(); } }).catch((err) => D.log('help-lines', err));
      }
      function changed() { const id = kit.datasetId(); if (id) void guides.keep(id, all); show(); }
      /** The lines on the storey as stretches, none while they are hidden. @returns {number[][][]} */
      const segments = () => (st.shown ? mine().map(guides.ends) : []);
      /** Gives the plan its lines; the 3D view gets them with the sketch. */
      function show() { const view = kit.handle(); if (view && view.setHelpLines) view.setHelpLines(segments()); }
      function put(line) {
        st.first = null; s.base = null;
        if (!line) { s.error = t('model.edit.guideline.none'); return; }
        if (mine().length >= guides.MOST) { s.error = t('model.edit.guideline.most', { n: guides.MOST }); return; }
        s.error = ''; st.shown = true;
        all[kit.storey()] = mine().concat([line]);
        changed();
      }
      function drop(i) { all[kit.storey()] = mine().filter((_g, k) => k !== i); changed(); kit.render(); }

      /** A click that takes a line of the plan: true when it was one of this tool's. @param {any} view @param {number} x @param {number} y */
      function click(view, x, y) {
        if (!picks()) return false;
        const q = kit.planPoint(view, x, y);
        const line = q && kit.lineNear(q, x, y);
        if (!line) { s.error = t('model.edit.guideline.noline'); return true; }
        s.error = '';
        const one = { line, at: q };
        if (st.way === 'bisector' && st.first) put(guides.bisector(st.first.line, line, st.first.at, q)); else st.first = one;
        return true;
      }
      /** The line the next point gives, or null while more is needed. @param {number[]} q */
      function lineAt(q) {
        if (st.way === 'two') return s.base ? guides.through(s.base, q) : null;
        if (st.way === 'angle') return guides.angled(q, st.angle);
        return st.way === 'parallel' && st.first ? guides.parallel(st.first.line, q, Number(String(st.distance).replace(',', '.')) || null) : null;
      }
      /** A point given. @param {number[]} q */
      function place(q) { if (st.way === 'two' && !s.base) { s.base = q; s.error = ''; } else put(lineAt(q)); }
      /** Lets go of what is half made. @returns {boolean} whether there was anything */
      function reset() { const had = !!(st.first || s.base); st.first = null; s.base = null; return had; }
      /** Ctrl+Z takes the last line back, Esc and Backspace what is half made; true when the key was this tool's. @param {KeyboardEvent} ev */
      function key(ev) {
        if (!is(s.tool)) return false;
        const back = (ev.ctrlKey || ev.metaKey) && !ev.shiftKey && String(ev.key).toLowerCase() === 'z';
        if (back && reset()) { /* what was half made */ } else if (back && mine().length) drop(mine().length - 1);
        else if ((ev.key === 'Escape' || ev.key === 'Backspace') && !s.typed && reset()) { /* likewise */ } else return false;
        ev.preventDefault(); kit.render();
        return true;
      }
      /** The dashed lines of the sketch: the one the pointer gives, the line taken and, in 3D while a tool is at work, those kept. @returns {number[][][]} */
      function sketch() {
        const view = kit.handle();
        const out = !s.tool || (view && view.setHelpLines) ? [] : segments();
        if (!is(s.tool)) return out;
        const next = s.hover && !picks() ? lineAt(s.hover) : null;
        if (next) out.push(guides.ends(next));
        if (st.first) out.push(st.first.line);
        return out;
      }
      const attr = (key) => ({ title: t(`model.edit.guideline.${key}.tip`), 'data-model-tools-guideline': key });
      /** @returns {any[]} */
      function fields() {
        const list = mine();
        const sw = /** @type {any} */ (list.length ? h('dm-switch', Object.assign({ label: t('model.edit.guideline.shown') }, attr('shown'))) : null);
        if (sw) { sw.checked = st.shown; sw.addEventListener('change', () => { st.shown = !!sw.checked; show(); kit.render(); }); }
        return [basic.select(t('model.edit.guideline.way'), WAYS.map((v) => ({ value: v, label: t('model.edit.guideline.way.' + v) })), st.way, (v) => { st.way = v; reset(); s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr('way'))),
          st.way === 'angle' ? kit.num(t('model.edit.guideline.angle'), st.angle, Object.assign({}, attr('angle'), { step: '1' }), (v) => { st.angle = v; }, 'signed') : null,
          st.way === 'parallel' ? kit.optionalNumber(t('model.edit.guideline.distance'), st, 'distance', attr('distance')) : null,
          sw,
          list.length ? h('ul', { class: 'dm-stack-xs', 'data-model-guidelines': String(list.length) }, ...list.map((g, i) => h('li', { class: 'dm-row' },
            h('span', { class: 'dm-small', text: t('model.edit.guideline.item', { n: i + 1, angle: i18n.formatNumber(guides.angleOf(g)) }) }),
            basic.button({ label: t('model.edit.guideline.remove', { n: i + 1 }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.guideline.remove', { n: i + 1 }), 'data-model-guideline-remove': String(i), onClick: () => drop(i) })))) : null,
          list.length > 1 ? basic.button({ label: t('model.edit.guideline.clear'), icon: 'trash-2', size: 'sm', title: t('model.edit.guideline.clear.tip'), 'data-model-guideline-clear': '', onClick: () => { all[kit.storey()] = []; changed(); kit.render(); } }) : null,
          h('p', { class: 'dm-help dm-xs', text: t('model.edit.guideline.note') })];
      }
      /** The key of what to click next. */
      const step = () => 'model.edit.guideline.step.' + (st.way === 'two' ? (s.base ? 'second' : 'first') : st.way === 'angle' ? 'angle' : st.way === 'parallel' ? (st.first ? (st.distance ? 'side' : 'point') : 'line') : st.first ? 'line2' : 'line');
      const choices = () => [t('model.edit.guideline.way.' + st.way)];
      return { state: st, is, recall, click, place, key, reset, sketch, segments, show, fields, step, choices, list: mine };
    }
    return { TOOLS, ICONS, WAYS, create };
  });
})();
