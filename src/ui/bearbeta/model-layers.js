// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lager in the inspector's Visning och filter (core 1.61.0): the model's presentation layers (IfcPresentationLayerAssignment) with how
 * many elements lie on each, shown or hidden in 3D and in plan; and the steps that put the marked elements on a layer or off their
 * layers, rename a layer, make one of two and take one away. What is hidden is the view's and is not written in the file. The layers
 * are read (data/ifc-details) when the section is unfolded; those the program that wrote the file had switched off can be so here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-layers', ['ui/base', 'ui/basic', 'data/ifc-step'], (base, basic, ifcStep) => {
    const { h, t, i18n, replace } = base;
    /** The choice of a layer that is not in the model yet. */
    const NEW = '\u0000new';
    const said = (error) => (D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(error)) : String(error));

    /**
     * The layers by name, as the core has them: assignments of one name are one layer, off in the file when each of them is.
     * @param {Array<{name: string, description: string, identifier: string, elements: number[], on: boolean|null}>} list data/ifc-details' `layers`
     */
    function byName(list) {
      const named = new Map();
      for (const a of list) {
        const l = named.get(a.name) || { name: a.name, description: '', identifier: '', off: true, ids: new Set() }; named.set(a.name, l);
        l.description = l.description || a.description; l.identifier = l.identifier || a.identifier; l.off = l.off && a.on === false;
        for (const id of a.elements) l.ids.add(id);
      }
      return [...named.values()].map((l) => Object.assign(l, { ids: [...l.ids].sort((a, b) => a - b) })).sort((a, b) => a.name.localeCompare(b.name));
    }

    /** The elements hidden: on a layer that is, and on none that is shown. @param {Array<{name: string, ids: number[]}>} layers @param {Set<string>} off */
    function hiddenOf(layers, off) {
      const gone = new Set(); if (!off.size) return gone;
      for (const l of layers) if (off.has(l.name)) for (const id of l.ids) gone.add(id);
      for (const l of layers) if (!off.has(l.name)) for (const id of l.ids) gone.delete(id);
      return gone;
    }

    /**
     * @param {{source: () => {key: string, bytes: () => Promise<Uint8Array|null>}|null, datasetId: () => string, marked: () => number[],
     *   add: (tool: string, args: any) => Promise<any>|any, apply: () => void, look?: () => boolean}} view source: the file shown; marked: the model's own
     *   elements marked; add: a step into Ändringar, {error} when refused; apply: what is hidden has changed; look: only show and hide, nothing that changes the model
     */
    function create(view) {
      const el = h('div', { class: 'dm-stack-sm', 'data-model-layers-ifc': '' });
      const s = { layers: /** @type {Array<{name: string, description: string, identifier: string, off: boolean, ids: number[]}>|null} */ (null), off: /** @type {Set<string>} */ (new Set()), hidden: /** @type {Set<number>} */ (new Set()),
        id: '', readFor: '', editing: '', name: '', description: '', to: NEW, fresh: '', busy: false, error: '' };

      function hide() {
        const next = hiddenOf(s.layers || [], s.off);
        const same = next.size === s.hidden.size && [...next].every((x) => s.hidden.has(x));
        s.hidden = next;
        if (!same) view.apply();
      }
      /** Another model: what was hidden and typed belonged to the one before. */
      function settle() {
        const id = view.datasetId();
        if (s.id === id) return;
        Object.assign(s, { id, layers: null, readFor: '', editing: '', to: NEW, fresh: '', error: '', off: new Set(), hidden: new Set() });
      }
      const wanted = () => { const fold = /** @type {any} */ (el.closest('dm-collapsible')); return !fold || fold.open || s.off.size > 0; };
      /** Reads the layers when the section is open and the file is another than the one read, and draws them. */
      async function sync() {
        settle();
        const src = view.source();
        if (!src || !wanted()) return;
        if (s.readFor === src.key) { render(); return; }
        s.readFor = src.key; render();
        try {
          const got = byName((await ifcStep.details('layers', src.key, src.bytes)).layers);
          if (s.readFor !== src.key) return;
          s.layers = got; s.error = '';
          if (!got.some((l) => l.name === s.to)) s.to = NEW;
          if (!got.some((l) => l.name === s.editing)) s.editing = '';
          hide();
        } catch (err) { if (s.readFor !== src.key) return; s.layers = []; s.error = String((err && err.message) || err); D.log('model-layers', err); }
        render();
      }
      /** One step into Ändringar. @returns {Promise<boolean>} */
      async function step(tool, args) {
        if (s.busy) return false;
        s.busy = true; let error = '';
        try { const out = (await view.add(tool, args)) || {}; error = out.error ? said(out.error) : ''; } catch (err) { error = said((err && err.message) || err); }
        s.busy = false; s.error = error;
        if (!error) s.editing = '';
        render();
        return !error;
      }
      function put(name) {
        const ids = view.marked();
        if (!ids.length) { s.error = t('modellayers.nomarked'); render(); return; }
        if (name === '') { s.error = t('modellayers.noname'); render(); return; }
        void step('assign_layer', { ids, name, description: null, identifier: null }).then((ok) => { if (ok && name !== null) s.fresh = ''; });
      }
      function save(layer) {
        const name = s.name.trim(); const description = s.description.trim();
        if (!name) { s.error = t('modellayers.noname'); render(); return; }
        const args = { layer: layer.name, name: name === layer.name ? null : name, description: description === layer.description ? null : description, identifier: null, merge: taken(layer) ? true : null };
        if (args.name === null && args.description === null) { s.editing = ''; s.error = ''; render(); return; }
        void step('edit_layer', args);
      }
      const taken = (layer) => { const name = s.name.trim(); return name !== layer.name && (s.layers || []).some((l) => l.name === name); };

      const small = (key, icon, more) => basic.button(Object.assign({ label: t('modellayers.' + key), icon, size: 'sm', title: t(`modellayers.${key}.tip`), 'data-model-layer-act': key }, more));
      function text(key, value, onSet) {
        const input = /** @type {any} */ (h('dm-input', { label: t('modellayers.' + key), value, inline: '', title: t(`modellayers.${key}.tip`), 'data-model-layer-field': key }));
        input.addEventListener('change', () => { onSet(String(input.value || '')); });
        return input;
      }
      function row(l) {
        const sw = /** @type {any} */ (h('dm-switch', { class: 'dm-grow', label: `${l.name || t('modellayers.unnamed')} (${i18n.formatNumber(l.ids.length)})`, title: [l.description, l.identifier, l.off ? t('modellayers.wasoff') : ''].filter(Boolean).join(' · ') || t('modellayers.show.tip'), 'data-model-layer': l.name }));
        sw.checked = !s.off.has(l.name);
        sw.addEventListener('change', () => { if (sw.checked) s.off.delete(l.name); else s.off.add(l.name); hide(); });
        const open = s.editing === l.name && !!l.name && !(view.look && view.look());
        const head = h('div', { class: 'dm-row' }, sw, l.name && !(view.look && view.look()) ? basic.button({ icon: 'pencil', size: 'sm', variant: 'ghost', label: t('modellayers.edit', { name: l.name }), title: t('modellayers.edit', { name: l.name }), 'icon-only': '', pressed: String(open), 'data-model-layer-edit': l.name,
          onClick: () => { s.editing = open ? '' : l.name; s.name = l.name; s.description = l.description; s.error = ''; render(); } }) : null);
        if (!open) return head;
        const merge = taken(l);
        return h('div', { class: 'dm-stack-xs' }, head, text('name', s.name, (v) => { s.name = v; render(); }), text('description', s.description, (v) => { s.description = v; }),
          h('div', { class: 'dm-row-wrap' }, small(merge ? 'merge' : 'save', 'check', { onClick: () => save(l) }), small('remove', 'trash-2', { onClick: () => { void step('remove_layer', { layer: l.name }); } })));
      }
      /** The switches of all layers at once: on, off, or as the file has them. */
      const off = (names) => { s.off = new Set(names); hide(); render(); };
      const switches = () => h('div', { class: 'dm-row-wrap' }, small('all', 'eye', { variant: 'ghost', onClick: () => off([]) }), small('off', 'eye-off', { variant: 'ghost', onClick: () => off(s.layers.map((l) => l.name)) }),
        s.layers.some((l) => l.off) ? small('file', 'file', { variant: 'ghost', onClick: () => off(s.layers.filter((l) => l.off).map((l) => l.name)) }) : null);
      function render() {
        const named = (s.layers || []).filter((l) => l.name);
        const look = !!(view.look && view.look());
        const where = named.length && !look ? basic.select(t('modellayers.to'), named.map((l) => ({ value: l.name, label: l.name })).concat([{ value: NEW, label: t('modellayers.new') }]), s.to, (v) => { s.to = v; render(); }, { inline: '', title: t('modellayers.to.tip'), 'data-model-layer-field': 'to' }) : null;
        replace(el, h('h4', { text: t('modellayers.title') }),
          s.layers === null ? h('p', { class: 'dm-help dm-small', text: t('modellayers.reading') }) : s.layers.length ? null : h('p', { class: 'dm-help dm-small', text: t('modellayers.none') }),
          ...(s.layers || []).map(row), s.layers && s.layers.length > 1 ? switches() : null,
          s.layers === null ? null : where, s.layers !== null && !look && (!where || s.to === NEW) ? text('fresh', s.fresh, (v) => { s.fresh = v; }) : null,
          s.layers === null || look ? null : h('div', { class: 'dm-row-wrap' }, small('assign', 'plus', { onClick: () => put(where && s.to !== NEW ? s.to : s.fresh.trim()) }), named.length ? small('free', 'minus', { onClick: () => put(null) }) : null),
          s.error ? h('p', { class: 'dm-error dm-small', role: 'status', 'data-model-layers-error': '', text: s.error }) : null);
      }
      return { el, state: s, sync, hidden: () => { settle(); return s.hidden; },
        /** The layers hidden, by name, for the next view of the same model (P-994); set, they are hidden once the layers are read. */
        names: () => (s.id && s.id === view.datasetId() ? [...s.off] : []), hideNames: (names) => { settle(); s.off = new Set(names); },
        /** Every layer shown again: a saved view says itself what it hides (P-2550). */
        showAll: () => { settle(); if (!s.off.size) return; s.off = new Set(); hide(); if (el.firstChild) render(); } };
    }
    return { NEW, byName, hiddenOf, create };
  });
})();
