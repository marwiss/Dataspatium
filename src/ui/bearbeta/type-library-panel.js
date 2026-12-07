// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Typer under Modellera (fas 4, F509 a): the types of the libraries (data/type-library) as steps of the change set the AI and
 * the mouse fill (ai/write-tools): *Hämta typ* takes a library's type into the model with its origin (append_type), *Uppdatera från
 * biblioteket* makes a type the model holds as its library's is now (update_type), *Byt typ* gives the elements marked in the view
 * another type (change_type), *Lyft hit* copies a type of another model into this one as into a library, keeping its GlobalId
 * (lift_type), *Ändrade i biblioteket* lists the model's types whose library has changed since they were taken, each with *Uppdatera*
 * (data/type-library stale), and *Rensa oanvänt* removes the types, materials, profiles and styles nothing uses (purge_unused),
 * after a question. The library's types are shown as pictures too, the chosen one in 3D (ui/bearbeta/type-gallery, F521 a). The
 * panel reads the libraries and the model's own types from their files; nothing is fetched. *Typbibliotek på nätet* links to
 * libraries of manufacturers' types (F522 a), opened in a tab of their own by the person; a type downloaded there is read in
 * through Inhämta (`onFetch`) and is a library here, whose address becomes the origin of the types taken from it. A model fetched
 * from a Dataregium server gets *Serverns bibliotek* (SA-346): the libraries the file reaches there, listed on the click and
 * taken by their server's id, which the server resolves when the change set is proposed; their types come from the server's list,
 * and the file of the one chosen is fetched for its pictures and the preview.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-library-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'data/type-library', 'ui/bearbeta/type-gallery'], (base, basic, overlays, typeLibrary, typeGallery) => {
    const { h, t, replace } = base;
    /** A type's label: its name and class, without the Ifc prefix. @param {any} x */
    const labelOf = (x) => `${x.name || t('model.types.unnamed')} · ${String(x.ifcClass || '').replace(/^Ifc/, '')}`;
    /** Libraries of types on the net: their own pages, opened by the person; the app fetches nothing from them. */
    /** The levels of the server's libraries (Dataregium's list, nearest first). */
    const LEVELS = new Set(['file', 'user', 'team', 'project', 'asset', 'organisation', 'server']);
    const ONLINE = [{ name: 'BIMobject', url: 'https://www.bimobject.com/' }, { name: 'BIM&CO', url: 'https://www.bimandco.com/' }, { name: 'NBS Source', url: 'https://source.thenbs.com/' }];

    /**
     * The panel. `datasetId` gives the model's dataset, `marked` the elements marked in the view (their ids), `add(tool, args)` puts
     * a step in the change set and returns whether it was taken, `types` the change set's own types ({ref, name}), and `onFetch`
     * goes to Inhämta to read a library in.
     * @param {{datasetId: () => string|null, marked: () => Array<number|string>, add: (tool: string, args: any) => boolean, types?: () => any[], onFetch?: () => void}} options
     */
    function create(options) {
      const el = h('div', { class: 'dm-stack-sm', 'data-type-library': '' });
      const s = { libs: /** @type {any[]} */ ([]), server: /** @type {any[]} */ ([]), onServer: false, serverBusy: false, lib: '', libTypes: /** @type {any[]} */ ([]), type: '', own: /** @type {any[]} */ ([]), stale: /** @type {any[]} */ ([]), update: '', target: '', loading: true, error: '' };
      const gallery = typeGallery.create({ onSelect: (guid) => { s.type = guid; render(); } });

      async function load() {
        s.loading = true; render();
        try {
          const id = options.datasetId();
          s.libs = (await typeLibrary.libraries(id || undefined)).concat(s.server);
          s.onServer = id ? !!(await typeLibrary.serverOf(id)) : false;
          if (!s.libs.some((x) => x.id === s.lib)) s.lib = s.libs.length ? s.libs[0].id : '';
          s.libTypes = s.lib ? await typeLibrary.typesOf(s.lib) : [];
          if (!s.libTypes.some((x) => x.guid === s.type)) s.type = s.libTypes.length ? s.libTypes[0].guid : '';
          s.own = id ? await typeLibrary.typesOf(id) : [];
          s.stale = id ? await typeLibrary.stale(id) : [];
          s.error = '';
          void gallery.show(s.lib, s.libTypes, s.type);
        } catch (err) {
          s.error = String((err && err.message) || err);
        }
        s.loading = false; render();
      }
      /** The libraries on the server the model came from, asked for on the click (SA-346). */
      async function loadServer() {
        if (s.serverBusy) return;
        s.serverBusy = true; s.error = ''; render();
        try {
          const id = options.datasetId();
          const got = id ? await typeLibrary.serverLibraries(id) : null;
          if (!got) s.error = t('model.types.server.signin');
          else if (!got.length) s.error = t('model.types.server.empty');
          else { s.server = got; s.serverBusy = false; await load(); return; }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.serverBusy = false; render();
      }
      /** A library's label: its name and count, and for a library of the server's, its level. @param {any} x */
      const libLabel = (x) => (x.server ? `${x.name} (${LEVELS.has(x.level) ? t('model.types.server.level.' + x.level) : x.level}${x.count == null ? '' : ', ' + x.count})` : `${x.name} (${x.count})`);
      /** The model's types that the library chosen holds too (the same GlobalId): those *Uppdatera från biblioteket* can take. */
      const updatable = () => { const guids = new Set(s.libTypes.map((x) => x.guid)); return s.own.filter((x) => guids.has(x.guid)); };
      /** The types an element can get: the model's own and the change set's (define_type, append_type), by GlobalId or ref. */
      const targets = () => s.own.map((x) => ({ value: x.guid, label: labelOf(x) }))
        .concat((options.types ? options.types() : []).map((x) => ({ value: x.ref, label: `${x.name || x.ref} (${x.ref})` })));
      function step(tool, args) { if (options.add(tool, args)) { s.error = ''; render(); } }

      function render() {
        if (s.loading) { replace(el, h('p', { class: 'dm-help dm-small', 'data-type-library-loading': '', text: t('model.types.loading') })); return; }
        const up = updatable();
        if (!up.some((x) => x.guid === s.update)) s.update = up.length ? up[0].guid : '';
        const to = targets();
        if (!to.some((x) => x.value === s.target)) s.target = to.length ? to[0].value : '';
        const marked = options.marked();
        const held = Boolean(s.type) && s.own.some((x) => x.guid === s.type);
        replace(el,
          h('h4', { text: t('model.types.title') }),
          s.libs.length ? h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.types.library'), s.libs.map((x) => ({ value: x.id, label: libLabel(x) })), s.lib, (v) => { s.lib = v; void load(); }, { inline: '', 'data-type-library-lib': '' }),
            basic.select(t('model.types.type'), s.libTypes.map((x) => ({ value: x.guid, label: labelOf(x) })), s.type, (v) => { s.type = v; void gallery.show(s.lib, s.libTypes, s.type); render(); }, { inline: '', 'data-type-library-type': '' }),
            basic.button({ label: t('model.types.append'), icon: 'download', size: 'sm', title: t('model.types.append.tip'), disabled: s.type ? null : true, 'data-type-library-append': '', onClick: () => step('append_type', { library: s.lib, type: s.type }) }),
            basic.button({ label: t('model.types.lift'), icon: 'upload', size: 'sm', variant: 'ghost', title: held ? t('model.types.lift.held') : t('model.types.lift.tip'), disabled: s.type && !held && !typeLibrary.isRemote(s.lib) ? null : true, 'data-type-library-lift': '', onClick: () => step('lift_type', { library: s.lib, type: s.type }) }))
            : h('p', { class: 'dm-help dm-small', 'data-type-library-none': '', text: t('model.types.none') }),
          s.libs.length ? gallery.el : null,
          s.stale.length ? h('div', { class: 'dm-stack-sm', 'data-type-library-stale': String(s.stale.length) },
            h('h5', { text: t('model.types.stale') }),
            ...s.stale.map((x) => h('div', { class: 'dm-row-wrap', 'data-type-library-stale-type': x.guid },
              h('span', { class: 'dm-small', text: t('model.types.stale.item', { name: labelOf(x), library: x.libraryName, was: x.was, now: x.now }) }),
              basic.button({ label: t('model.types.stale.update'), icon: 'refresh-cw', size: 'sm', title: t('model.types.stale.tip'), 'data-type-library-stale-update': x.guid, onClick: () => step('update_type', { id: x.guid, library: x.library }) })))) : null,
          up.length ? h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.types.update.type'), up.map((x) => ({ value: x.guid, label: labelOf(x) })), s.update, (v) => { s.update = v; }, { inline: '', 'data-type-library-update-type': '' }),
            basic.button({ label: t('model.types.update'), icon: 'refresh-cw', size: 'sm', title: t('model.types.update.tip'), 'data-type-library-update': '', onClick: () => step('update_type', { id: s.update, library: s.lib }) })) : null,
          to.length ? h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.types.change.type'), to, s.target, (v) => { s.target = v; }, { inline: '', 'data-type-library-target': '' }),
            basic.button({ label: t('model.types.change', { n: marked.length }), icon: 'repeat', size: 'sm', title: t('model.types.change.tip'), disabled: marked.length && s.target ? null : true, 'data-type-library-change': '',
              onClick: () => step('change_type', { ids: options.marked(), type: s.target }) })) : null,
          s.onServer && !s.server.length ? h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.types.server'), icon: 'database', size: 'sm', title: t('model.types.server.tip'), loading: s.serverBusy, 'data-type-library-server': '', onClick: () => { void loadServer(); } })) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.types.purge'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('model.types.purge.tip'), 'data-type-library-purge': '', onClick: async () => {
              if (await overlays.dialog.confirm(t('model.types.purge.confirm'), { okLabel: t('model.types.purge'), danger: true })) step('purge_unused', { confirm: true });
            } }),
            basic.button({ label: t('model.types.reload'), icon: 'rotate-cw', size: 'sm', variant: 'ghost', title: t('model.types.reload.tip'), 'data-type-library-reload': '', onClick: () => { void load(); } })),
          h('p', { class: 'dm-help dm-xs', text: t('model.types.hint') }),
          online(),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-type-library-error': '', text: s.error }) : null);
      }
      /** The libraries on the net, each opened in a tab of its own, and the way to read a downloaded type in. */
      function online() {
        return h('div', { class: 'dm-stack-sm', 'data-type-library-online': '' },
          h('h5', { text: t('model.types.online') }),
          h('p', { class: 'dm-help dm-xs', text: t('model.types.online.hint') }),
          h('div', { class: 'dm-row-wrap' },
            ...ONLINE.map((x) => basic.button({ label: x.name, icon: 'external-link', size: 'sm', variant: 'ghost', title: t('model.types.online.tip', { name: x.name }), 'data-type-library-online-site': x.url,
              onClick: () => { window.open(x.url, '_blank', 'noopener'); } })),
            options.onFetch ? basic.button({ label: t('model.types.fetch'), icon: 'download', size: 'sm', title: t('model.types.fetch.tip'), 'data-type-library-fetch': '', onClick: () => options.onFetch() }) : null));
      }
      void load();
      return { el, load, loadServer, render, state: s, gallery };
    }

    return { create };
  });
})();
