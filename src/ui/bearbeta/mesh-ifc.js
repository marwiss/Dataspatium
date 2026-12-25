// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny IFC-modell av nätet (P-494): a mesh model's parts (OBJ, STL, glTF) in groups, each with the class suggested and what the
 * suggestion rests on (data/mesh-classes). The person sees and changes the classes, the unit and which axis is up; nothing is written
 * before the dialog is approved. The model becomes a dataset of its own (data/mesh-ifc).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/mesh-ifc', ['ui/base', 'ui/basic', 'ui/overlays', 'data/mesh-ifc', 'data/mesh-classes'], (base, basic, overlays, meshIfc, classes) => {
    const { h, t, i18n } = base;
    const UNITS = [['m', 1], ['cm', 0.01], ['mm', 0.001], ['ft', 0.3048], ['in', 0.0254]];
    /** Rows in the list; with more groups, the parts are put together by their suggestion alone. */
    const MOST = 200;
    let busy = false;
    const label = (cls) => t('meshifc.class', { name: t('meshifc.class.' + cls), cls });
    const sizeOf = (e) => (e ? t('meshifc.size', { l: i18n.formatNumber(e.length, 2), w: i18n.formatNumber(e.width, 2), h: i18n.formatNumber(e.height, 2) }) : '');

    /** @param {any} got data/mesh-ifc partsOf @returns {{node: HTMLElement, state: {up: 'y'|'z', scale: number}, classesOf: () => Array<{cls: string, predefined: string}|null>}} */
    function form(got) {
      /** @type {{up: 'y'|'z', scale: number}} */
      const state = { up: got.up, scale: meshIfc.scaleOf(got) };
      /** The person's own choices by part: a class, or '' for a part left out. @type {Map<number, string>} */
      const chosen = new Map();
      let groups = /** @type {any[]} */ ([]);
      const list = h('div', { class: 'dm-stack-sm' });
      const options = classes.CLASSES.map((c) => ({ value: c, label: label(c) })).concat([{ value: '', label: t('meshifc.leave') }]);
      function rowOf(g) {
        const own = chosen.has(g.parts[0]);
        const pick = basic.select('', options, own ? chosen.get(g.parts[0]) : g.suggestion.cls, (v) => { for (const i of g.parts) chosen.set(i, v); }, { 'aria-label': t('meshifc.class.for', { name: g.name || t('meshifc.unnamed') }), 'data-meshifc-class': g.name });
        return h('tr', { 'data-meshifc-group': g.name },
          h('td', null, h('div', { text: g.name || t('meshifc.unnamed') }), h('div', { class: 'dm-help dm-xs', text: [t('meshifc.parts', { n: g.parts.length }), sizeOf(g.extent)].filter(Boolean).join(', ') })),
          h('td', null, pick), h('td', { class: 'dm-small', 'data-meshifc-by': g.suggestion.by, text: t('meshifc.by.' + g.suggestion.by, { word: g.suggestion.word }) }));
      }
      function draw() {
        const o = { up: state.up, scale: state.scale, chosen };
        groups = meshIfc.groups(got, o);
        if (groups.length > MOST) groups = meshIfc.groups(got, Object.assign({ coarse: true }, o));
        list.replaceChildren(h('table', { class: 'dm-columns-table' },
          h('thead', null, h('tr', null, ['part', 'class', 'why'].map((c) => h('th', { scope: 'col', text: t('meshifc.col.' + c) })))), h('tbody', null, groups.map(rowOf))));
      }
      draw();
      const node = h('div', { class: 'dm-stack-sm', 'data-meshifc': '' },
        h('p', { class: 'dm-small', text: t('meshifc.intro') }),
        h('div', { class: 'dm-row-wrap' },
          basic.select(t('meshifc.unit'), UNITS.map(([u, s]) => ({ value: String(s), label: String(u) })), String(state.scale), (v) => { state.scale = Number(v); draw(); }, { 'data-meshifc-unit': '' }),
          basic.select(t('meshifc.up'), ['y', 'z'].map((a) => ({ value: a, label: a.toUpperCase() })), state.up, (v) => { state.up = v === 'z' ? 'z' : 'y'; draw(); }, { 'data-meshifc-up': '' })),
        list, h('p', { class: 'dm-help dm-xs', text: t('meshifc.note') }));
      const classesOf = () => {
        const out = got.parts.map(() => null);
        for (const g of groups) for (const i of g.parts) {
          const own = chosen.get(i);
          if (own === '') continue;
          out[i] = own && own !== g.suggestion.cls ? { cls: own, predefined: '' } : { cls: g.suggestion.cls, predefined: g.suggestion.predefined };
        }
        return out;
      };
      return { node, state, classesOf };
    }

    /**
     * Asks, and makes the model when it is approved. @param {{ui: any, shell: any, store: any}} ctx @param {any} ds the mesh model
     * @returns {Promise<string|null>} the new dataset's id, null when cancelled or refused
     */
    async function open(ctx, ds) {
      if (busy) return null;
      busy = true;
      const { shell, store } = ctx;
      const say = (text, kind) => { shell.log(text, kind); overlays.toast.show(text, { kind }); };
      try {
        const got = await meshIfc.partsOf(ds);
        if (!got.parts.length) throw new Error(t('mesh.err.empty'));
        const f = form(got);
        const ok = await overlays.dialog.open({ title: t('meshifc.title'), size: 'lg', body: f.node, actions: [{ label: t('common.cancel'), value: false }, { label: t('meshifc.run'), variant: 'primary', value: true, primary: true }] });
        if (!ok) return null;
        overlays.toast.show(t('meshifc.making'), { kind: 'info' });
        const name = t('dxf.model.name', { name: ds.name });
        const made = await meshIfc.create(ds, got, { up: f.state.up, scale: f.state.scale, classes: f.classesOf(), name });
        say(t('meshifc.done', { name: made.name }), 'ok');
        await D.require('data/open-in').open({ store, shell }, made.id);
        return made.id;
      } catch (err) {
        say(t('meshifc.error', { error: String((err && err.message) || err) }), 'error');
        return null;
      } finally { busy = false; }
    }
    return { form, open };
  });
})();
