// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Reparera, a tool of ui/bearbeta/form-tools (P-672) for models other programs wrote: the elements clicked or marked get the repair
 * chosen, one step in Ändringar. A door or window without an opening is put in its wall (attach_fill), a shape of facets becomes an
 * extrusion (rebuild_as_extrusion), elements split by storey one (merge_stacked), faults in the shapes' data go (repair_geometry), a
 * whole's own shape beside its parts' goes (remove_representation), and GlobalIds are made new or taken from an earlier version
 * (renew_guids, adopt_guids). Those that can take the whole model do when nothing is chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/repair-tool', ['ui/base', 'ui/basic', 'ai/write-tools', 'ai/model-ops'], (base, basic, writeTools, catalogue) => {
    const { h, t } = base;
    /** The repairs and their operations. */
    const REPAIRS = { fill: 'attach_fill', prism: 'rebuild_as_extrusion', stacked: 'merge_stacked', geometry: 'repair_geometry', shape: 'remove_representation', guids: 'renew_guids', earlier: 'adopt_guids' };
    /** The repairs that go over the whole model when no element is chosen. */
    const WHOLE = ['geometry', 'guids', 'earlier'];
    const SHAPES = ['Body', 'Axis', 'FootPrint', 'Box'];

    /** The step of a repair, or an error to show. @param {any} st the choices @param {any[]} ids @returns {{tool?: string, args?: any, error?: string}} */
    function stepFor(st, ids) {
      const whole = ids.length ? ids : null; const tool = REPAIRS[st.repair];
      if (!whole && !WHOLE.includes(st.repair)) return { error: t('model.edit.repair.pick') };
      if (st.repair === 'stacked' && ids.length < 2) return { error: t('model.edit.repair.two') };
      if (st.repair === 'earlier' && !st.library) return { error: t('model.edit.repair.library.choose') };
      const args = { fill: { ids, host: null }, prism: { ids, tolerance: null, openings: st.openings ? true : null, first_layer: st.first || null }, stacked: { ids, confirm: true },
        geometry: { ids: whole, tolerance: null }, shape: { ids, identifier: st.shape, empty: null, confirm: true }, guids: { ids: whole, confirm: true },
        earlier: { library: st.library, by: st.by, distance: null, ids: whole, pairs: null, confirm: true } }[st.repair];
      return { tool, args };
    }

    /** @param {{s: any, add: (name: string, args: any) => boolean, render: () => void, marked: () => any[], letGo: (view: any) => void, datasetId?: () => string|null}} kit form-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { repair: 'fill', openings: false, first: '', shape: 'Body', by: 'tag', library: '', libraries: /** @type {any[]|null} */ (null) };
      const ids = () => (s.group && s.group.length ? s.group.slice() : kit.marked().slice());
      /** The other models of the workspace, one of which is the earlier version. */
      function libraries() {
        if (st.libraries) return st.libraries;
        st.libraries = [];
        D.ensure(['ai']).then(() => D.require('data/type-library').libraries((kit.datasetId && kit.datasetId()) || undefined))
          .then((list) => { st.libraries = list; if (s.tool === 'repair') kit.render(); }, (err) => D.log('repair-tool', err));
        return st.libraries;
      }
      /** A click takes an element (all marked, when it is among them) or lets it go; for a door, the wall clicked next is its host. @param {any} view @param {any} id */
      function click(view, id) {
        const group = s.group || [];
        if (!group.length) { const marked = kit.marked(); s.group = marked.some((m) => String(m) === String(id)) ? marked.slice() : [id]; }
        else if (group.some((g) => String(g) === String(id))) s.group = group.filter((g) => String(g) !== String(id));
        else if (st.repair === 'fill') { if (kit.add('attach_fill', { ids: group.slice(), host: id })) kit.letGo(view); return; }
        else s.group = group.concat([id]);
        s.picked = s.group.length ? s.group[0] : null;
        if (view.select) view.select(s.group.slice());
      }
      function run(view) {
        const got = stepFor(st, ids());
        s.error = got.error || '';
        if (!got.error && kit.add(String(got.tool), got.args)) kit.letGo(view);
        kit.render();
      }
      const key = (k) => 'model.edit.repair.' + k;
      /** @param {string} k @param {string} name @param {Array<{value: string, label: string}>} items */
      const choose = (k, name, items, wide = false) => basic.select(t(key(k)), items, String(/** @type {any} */ (st)[name] || ''), (v) => { /** @type {any} */ (st)[name] = v; s.error = ''; kit.render(); },
        Object.assign(wide ? {} : { inline: '' }, { title: t(key(k) + '.tip'), 'data-model-tools-form': 'repair.' + k }));
      /** The tool's options. @param {any} view @returns {any[]} */
      function fields(view) {
        const out = [choose('kind', 'repair', Object.keys(REPAIRS).filter((x) => writeTools.has(REPAIRS[x])).map((x) => ({ value: x, label: t(key('kind.' + x)) })), true)];
        if (st.repair === 'prism') {
          const sw = /** @type {any} */ (h('dm-switch', { label: t(key('openings')), title: t(key('openings.tip')), 'data-model-tools-form': 'repair.openings' }));
          sw.checked = st.openings;
          sw.addEventListener('change', () => { st.openings = !!sw.checked; });
          out.push(sw, choose('first', 'first', [{ value: '', label: t(key('first.unknown')) }].concat(catalogue.ENUMS.first_layers.map((x) => ({ value: x, label: t(key('first.' + x)) })))));
        }
        if (st.repair === 'shape') out.push(choose('shape', 'shape', SHAPES.map((x) => ({ value: x, label: t(key('shape.' + x)) }))));
        if (st.repair === 'earlier') {
          out.push(choose('library', 'library', [{ value: '', label: t(key('library.choose')) }].concat(libraries().map((x) => ({ value: String(x.id), label: x.name })))),
            choose('by', 'by', catalogue.ENUMS.guid_matches.map((x) => ({ value: x, label: t(key('by.' + x)) }))));
        }
        const n = ids().length;
        out.push(basic.button({ label: n || !WHOLE.includes(st.repair) ? t(key('run'), { n }) : t(key('run.all')), icon: 'check', size: 'sm', title: t(key('kind.' + st.repair) + '.tip'), 'data-model-tools-form': 'repair.run', onClick: () => run(view) }));
        return out;
      }
      const step = () => (st.repair === 'fill' && s.group && s.group.length ? key('host') : WHOLE.includes(st.repair) ? key('any') : key('pick'));
      return { state: st, click, fields, step, choices: () => [t(key('kind.' + st.repair))] };
    }
    return { REPAIRS, stepFor, create };
  });
})();
