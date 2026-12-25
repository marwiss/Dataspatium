// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Samordningsmodell (P-273), a panel of the model view's inspector for a model with linked ones: the federation saved as an object of
 * the workspace (data/coordination), with each file's version and who answers for it. The panel shows each file against what was
 * saved (the same, changed since, not linked, gone, or new), takes who answers for it, saves, and links the files saved again. A file
 * changed since is drawn in the version saved when that one is kept; files with other ids are recognised (P-636). Below stand the views
 * saved with the model, each shown with a press, and the issues as they stood.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/coordination-panel', ['ui/base', 'ui/basic', 'data/coordination', 'data/datasets', 'ui/overlays'], (base, basic, coordination, datasets, overlays) => {
    const { h, t, i18n, replace } = base;
    const WARN = new Set(['changed', 'gone', 'trashed', 'unlinked', 'added']);
    /** Whether a file saved is not to be had: it has no version now, and may be found again. */
    const away = (f) => f.state === 'gone' || f.state === 'trashed';
    const NEW = 'new';
    /**
     * @param {{host: {id: string, name: string, folder?: string}, set?: string, said: (text: string) => void, linked: () => void, onDone: () => void,
     *   show?: (id: string, bytes: Uint8Array|null) => any, view?: () => ({view: any, hidden: string[], colorBy: string}|null), seen?: () => Promise<any>, showView?: (v: any) => any}} options
     *   host: the model in the view; set: the coordination model to open with, else the one changed last; said: a message of success; linked: the links are written anew and the model is to be drawn again;
     *   show: a file drawn from these bytes, null for as it is; view: the 3D view as it stands; showView: a view saved shown
     */
    function create(options) {
      const s = { loading: true, sets: /** @type {any[]} */ ([]), id: NEW, name: '', files: /** @type {any[]} */ ([]), now: /** @type {any[]} */ ([]), saved: /** @type {any[]} */ ([]), who: /** @type {Record<string, string>} */ ({}), busy: false, error: '', gone: false,
        views: /** @type {any[]} */ ([]), issues: /** @type {any[]} */ ([]), keep: false, kept: /** @type {Record<string, number>} */ ({}), shown: '', viewName: '' };
      const el = h('div', { class: 'dm-stack-sm', 'data-coordination': '' });
      let turn = 0;
      /** The set chosen (NEW: none saved yet) read and set against the files now. @param {string} [id] the latest when not given */
      async function load(id) {
        const my = ++turn;
        s.loading = true; render();
        try {
          const sets = await coordination.listOf(options.host.id);
          const now = await coordination.filesOf(options.host.id);
          const [all, trash] = await Promise.all([datasets.list(), datasets.list('trash')]).then((x) => x.map((l) => new Set(l.map((d) => d.id))));
          const chosen = id === NEW ? null : sets.find((x) => x.id === id) || sets[0] || null;
          const held = chosen ? await coordination.readAll(chosen.id) : { files: [], views: [], issues: [] };
          const saved = held.files;
          if (my !== turn || s.gone) return;
          Object.assign(s, { sets, now, saved, views: held.views, issues: held.issues, kept: {}, id: chosen ? chosen.id : NEW, name: chosen ? chosen.name : t('coord.name.default', { name: options.host.name }) });
          s.files = chosen ? coordination.compare(saved, now, (x) => all.has(x), (x) => trash.has(x)) : now.map((f) => Object.assign({ state: '', responsible: '' }, f));
          s.who = Object.fromEntries(s.files.map((f) => [f.dataset, f.responsible || '']));
          s.error = '';
        } catch (err) { if (my === turn) { s.error = String((err && err.message) || err); D.log('coordination', err); } }
        if (my === turn) { s.loading = false; render(); await findKept(my); }
      }
      /** The changed files whose saved version is still kept, looked for once the list shows. @param {number} my */
      async function findKept(my) {
        for (const f of s.files.filter((x) => x.state === 'changed' && options.show)) {
          const n = await coordination.kept(f.dataset, f.sha256).catch((err) => { D.log('coordination', err); return 0; });
          if (my !== turn || s.gone) return;
          if (n) { s.kept[f.dataset] = n; render(); }
        }
      }
      /** A file drawn in the version saved, and back; one at a time. @param {string} id */
      const showSaved = (id) => act(async () => {
        const was = s.shown; s.shown = '';
        if (was && options.show) await options.show(was, null);
        if (was === id) return;
        const bytes = await coordination.versionBytes(id, s.kept[id]);
        if (bytes && options.show) { s.shown = id; await options.show(id, bytes); }
      });
      const find = () => act(async () => {
        const got = await coordination.adopt(s.id);
        await load(s.id);
        if (got.missing.length) s.error = t('coord.find.missing', { names: i18n.listOf(got.missing) });
      });
      const addView = () => act(async () => {
        const got = options.view ? options.view() : null;
        if (!got) throw new Error(t('coord.view.none'));
        const seen = options.seen ? await options.seen() : {};
        const name = s.viewName.trim() || t('coord.view.default', { n: s.views.length + 1 });
        const view = Object.assign({ name, savedAt: new Date().toISOString(), viewpoint: coordination.viewpointOf(got.view), hidden: got.hidden, colorBy: got.colorBy }, seen);
        const views = s.views.filter((v) => v.name !== name).concat([view]);
        await coordination.setViews(s.id, views);
        s.views = views; s.viewName = '';
      });
      const dropView = async (v) => {
        if (!(await overlays.dialog.confirm(t('coord.view.remove.confirm', { name: v.name }), { title: t('coord.views'), okLabel: t('common.delete'), danger: true }))) return;
        await act(async () => { const views = s.views.filter((x) => x !== v); await coordination.setViews(s.id, views); s.views = views; });
      };
      async function act(work) {
        if (s.busy) return;
        s.busy = true; s.error = ''; render();
        try { await work(); } catch (err) { s.error = String((err && err.message) || err); D.log('coordination', err); }
        s.busy = false; render();
      }
      const save = () => act(async () => {
        const name = s.name.trim() || t('coord.name.default', { name: options.host.name });
        const meta = await coordination.save(options.host.id, { id: s.id === NEW ? undefined : s.id, name, responsible: s.who, folder: options.host.folder, keep: s.keep });
        options.said(t('coord.saved', { name }));
        await load(meta.id);
      });
      const again = () => act(async () => { await coordination.apply(options.host.id, s.saved); options.linked(); });

      function row(f) {
        const who = /** @type {any} */ (h('dm-input', { label: t('coord.column.responsible'), value: s.who[f.dataset] || '', inline: '', title: t('coord.responsible.tip', { name: f.file }), 'data-coordination-who': f.dataset }));
        who.addEventListener('change', () => { s.who[f.dataset] = String(who.value || ''); });
        const shown = f.now || f;
        const day = shown.changed ? i18n.formatDateTime(shown.changed) : '';
        return h('li', { class: 'dm-stack-xs', 'data-coordination-file': f.dataset, 'data-coordination-state': f.state }, h('strong', { class: 'dm-small', text: f.file }),
          h('p', { class: 'dm-help dm-xs', text: [shown.version, day ? t('coord.changed', { day }) : '', shown.placement].filter(Boolean).join(' · ') }),
          f.state ? h('p', { class: (WARN.has(f.state) ? 'dm-warn' : 'dm-help') + ' dm-xs', text: t('coord.state.' + f.state) }) : null,
          s.kept[f.dataset] ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(s.shown === f.dataset ? 'coord.show.now' : 'coord.show.saved'), icon: 'history', size: 'sm', variant: 'ghost', disabled: s.busy ? '' : null, title: t('coord.show.tip'), 'data-coordination-show': f.dataset, onClick: () => { void showSaved(f.dataset); } })) : null,
          away(f) || f.state === 'unlinked' ? null : who);
      }
      /** The views saved with the model, and the one in the 3D view added. */
      function viewsPart() {
        const name = /** @type {any} */ (h('dm-input', { label: t('coord.view.name'), value: s.viewName, inline: '', title: t('coord.view.name.tip'), 'data-coordination-view-name': '' }));
        name.addEventListener('input', () => { s.viewName = String(name.value || ''); });
        return h('div', { class: 'dm-stack-xs', 'data-coordination-views': String(s.views.length) }, h('h4', { text: t('coord.views') }),
          s.views.length ? h('ul', { class: 'dm-stack-xs' }, ...s.views.map((v) => h('li', { class: 'dm-row' },
            basic.button({ label: v.name, icon: 'eye', size: 'sm', variant: 'ghost', title: t('coord.view.show.tip', { day: v.savedAt ? i18n.formatDateTime(v.savedAt) : '' }), 'data-coordination-view': v.name, onClick: () => { if (options.showView) options.showView(v); } }),
            basic.button({ icon: 'x', size: 'sm', variant: 'ghost', label: t('coord.view.remove', { name: v.name }), 'icon-only': '', title: t('coord.view.remove', { name: v.name }), disabled: s.busy ? '' : null, 'data-coordination-view-remove': v.name, onClick: () => { void dropView(v); } })))) : null,
          name, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('coord.view.add'), icon: 'plus', size: 'sm', variant: 'ghost', disabled: s.busy ? '' : null, title: t('coord.view.add.tip'), 'data-coordination-view-add': '', onClick: () => { void addView(); } })));
      }
      /** The issues saved with the model, as they stood. */
      const issuesPart = () => h('details', { class: 'dm-more', 'data-coordination-issues': String(s.issues.length) }, h('summary', { title: t('coord.issues.tip'), text: t('coord.issues', { n: s.issues.length }) }),
        h('ul', { class: 'dm-stack-xs' }, ...s.issues.map((i) => h('li', { class: 'dm-small', text: [i.number, i.name, i.status].filter(Boolean).join(' · ') }))));
      function render() {
        if (s.gone) return;
        if (s.loading) { replace(el, h('p', { class: 'dm-help dm-small', text: t('element.edit.loading') })); return; }
        const name = /** @type {any} */ (h('dm-input', { label: t('coord.name'), value: s.name, 'data-coordination-name': '' }));
        name.addEventListener('input', () => { s.name = String(name.value || ''); });
        const keep = /** @type {any} */ (h('dm-switch', { label: t('coord.keep'), title: t('coord.keep.tip'), 'data-coordination-keep': '' }));
        keep.checked = s.keep;
        keep.addEventListener('change', () => { s.keep = !!keep.checked; });
        const lost = s.files.some((f) => f.state === 'unlinked' || f.state === 'added');
        replace(el, h('p', { class: 'dm-help dm-small', text: t('coord.lead') }),
          s.sets.length ? basic.select(t('coord.set'), s.sets.map((x) => ({ value: x.id, label: x.name })).concat([{ value: NEW, label: t('coord.set.new') }]), s.id, (v) => { void load(v); }, { 'data-coordination-set': '' }) : null,
          name, h('ul', { class: 'dm-stack-sm' }, ...s.files.map(row)),
          s.id !== NEW && options.view ? viewsPart() : null, s.issues.length ? issuesPart() : null, keep,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-coordination-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t(s.id === NEW ? 'coord.save' : 'coord.update'), icon: 'save', size: 'sm', loading: s.busy, disabled: s.busy ? '' : null, title: t('coord.save.tip'), 'data-coordination-save': '', onClick: () => { void save(); } }),
            lost ? basic.button({ label: t('coord.apply'), icon: 'link', size: 'sm', variant: 'ghost', disabled: s.busy ? '' : null, title: t('coord.apply.tip'), 'data-coordination-apply': '', onClick: () => { void again(); } }) : null,
            s.files.some(away) ? basic.button({ label: t('coord.find'), icon: 'search', size: 'sm', variant: 'ghost', disabled: s.busy ? '' : null, title: t('coord.find.tip'), 'data-coordination-find': '', onClick: () => { void find(); } }) : null,
            basic.button({ label: t('common.close'), size: 'sm', variant: 'ghost', title: t('coord.close.tip'), 'data-coordination-close': '', onClick: options.onDone })));
      }
      void load(options.set);
      return { el, state: s, load, destroy: () => { s.gone = true; turn++; if (s.shown && options.show) options.show(s.shown, null); s.shown = ''; } };
    }
    return { create };
  });
})();
