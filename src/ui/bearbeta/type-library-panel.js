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
  D.define('ui/bearbeta/type-library-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'data/type-library', 'ui/bearbeta/type-gallery', 'ui/thing-words', 'data/element-names', 'data/model', 'data/datasets'], (base, basic, overlays, typeLibrary, typeGallery, thingWords, elementNames, model, datasets) => {
    const { h, t, i18n, replace } = base;
    /** A type's label: its name and what it is a type of, in the person's language. @param {any} x */
    const labelOf = (x) => `${x.name || t('model.types.unnamed')} · ${thingWords.classWord(String(x.ifcClass || '').replace(/(Type|Style)$/, ''))}${x.parts ? ' · ' + t('model.types.parts', { n: x.parts }) : ''}`;
    /** Whether an element of a class takes a type: `of` is the type's kind (data/type-library kindOf) or its class. What IFC2X3 calls by a general name takes any but a building part's. @param {string} cls @param {string} of */
    function fits(cls, of) {
      const base = cls.replace(/(StandardCase|ElementedCase)$/, ''); const kind = typeLibrary.kindOf({ ifcClass: base + 'Type' });
      if (!of || /^Ifc(Flow|EnergyConversion|Distribution|Furnishing|BuildingElementComponent|ElementAssembly)/.test(base)) return !['wall', 'slab', 'roof', 'column', 'beam', 'footing', 'door', 'window'].includes(of);
      if (/^Ifc/.test(of)) return of.replace(/(Type|Style)$/, '') === base;
      return kind === of || (base === 'IfcSlab' && of === 'roof') || (base === 'IfcRoof' && (of === 'roof' || of === 'slab'));
    }
    /** A version that is a time, which the origin has in UTC, in the person's own time; another as it is. @param {string} v */
    const versionText = (v) => { const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)$/.exec(String(v)); return m ? i18n.formatDateTime(new Date(`${m[1]}T${m[2]}:00Z`)) : String(v); };
    /** The elements of a model that have a type, by its GlobalId. @param {string} id the dataset @param {string} guid @returns {Promise<Set<number>>} */
    async function typedBy(id, guid) {
      const type = (await elementNames.read(id, [guid])).get(guid); const out = new Set(); if (!type) return out;
      const { argsOf } = D.require('analysis/schedule'); const ref = (/** @type {any} */ v) => (v && typeof v === 'object' && !Array.isArray(v) ? Number(v.ref !== undefined ? v.ref : v.r) : NaN);
      for (const r of await model.rowsOf(id, "select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE'")) { const a = argsOf(String(r.attribut || '')); if (ref(a[5]) === type.id) for (const x of [a[4]].flat()) out.add(ref(x)); }
      return out;
    }
    /** Libraries of types on the net: their own pages, opened by the person; the app fetches nothing from them. */
    /** The levels of the server's libraries (Dataregium's list, nearest first). */
    const LEVELS = new Set(['file', 'user', 'team', 'project', 'asset', 'organisation', 'server']);
    const ONLINE = [{ name: 'BIMobject', url: 'https://www.bimobject.com/' }, { name: 'BIM&CO', url: 'https://www.bimandco.com/' }, { name: 'NBS Source', url: 'https://source.thenbs.com/' }];

    /**
     * The panel. `datasetId` gives the model's dataset, `marked` the elements marked in the view (their ids), `add(tool, args)` puts
     * a step in the change set and returns whether it was taken, `ask` tells what an update does and resolves with whether it is to be done, `types` the change set's own types ({ref, name}), `onFetch`
     * goes to Inhämta to read a library in, `onFacts(library)` asks for what a library says of itself and writes it (P-3059), and `onNewer(library, panel)` asks the address in its file for a newer version (P-3048), and `onShare(library)` puts one on the model's server (P-532) and resolves with what was done.
     * @param {{datasetId: () => string|null, marked: () => Array<number|string>, add: (tool: string, args: any) => boolean, ask?: (type: any, library: string) => Promise<boolean>, types?: () => any[], onFetch?: () => void, onShare?: (library: string) => Promise<string|null>, onFacts?: (library: string) => Promise<string|null>, onNewer?: (library: string, panel: object) => Promise<{said: string, taken: boolean}|null>}} options
     */
    function create(options) {
      const el = h('div', { class: 'dm-stack-sm', 'data-type-library': '' });
      const s = { libs: /** @type {any[]} */ ([]), server: /** @type {any[]} */ ([]), onServer: false, serverBusy: false, sharing: false, noting: false, looking: false, address: '', shared: '', lib: '', libTypes: /** @type {any[]} */ ([]), type: '', own: /** @type {any[]} */ ([]), stale: /** @type {any[]} */ ([]), update: '', target: '', loading: true, error: '', at: '' };
      /** The classes of the elements marked, by STEP id, as they are read. @type {Map<number, string>} */ const classes = new Map(); let classesOf = '';
      const gallery = typeGallery.create({ onSelect: (guid) => { s.type = guid; render(); } });

      let reading = 0;
      async function load() {
        const mine = ++reading; s.loading = true; render();
        try {
          const id = options.datasetId();
          s.libs = (await typeLibrary.libraries(id || undefined)).concat(s.server);
          s.onServer = id ? !!(await typeLibrary.serverOf(id)) : false;
          if (!s.libs.some((x) => x.id === s.lib)) s.lib = s.libs.length ? s.libs[0].id : '';
          s.libTypes = s.lib ? await typeLibrary.typesOf(s.lib) : [];
          s.address = options.onNewer && s.lib ? (await D.require('data/library-version').addressOf(s.lib)) || '' : '';
          if (!s.libTypes.some((x) => x.guid === s.type)) s.type = s.libTypes.length ? s.libTypes[0].guid : '';
          s.own = id ? await typeLibrary.typesOf(id) : [];
          s.stale = id ? await typeLibrary.stale(id) : [];
          s.error = '';
          void gallery.show(s.lib, s.libTypes, s.type);
        } catch (err) {
          s.error = String((err && err.message) || err);
        }
        if (mine !== reading) return;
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
      /** The library chosen, one of the workspace's, put on the server the model came from; the server's list is then read again. */
      async function share() {
        if (s.sharing || !s.lib) return;
        s.sharing = true; s.error = ''; s.shared = ''; render();
        try { s.shared = (await options.onShare(s.lib)) || ''; if (s.shared && s.server.length) { s.sharing = false; await loadServer(); return; } } catch (err) { s.error = String((err && err.message) || err); }
        s.sharing = false; render();
      }
      /** What the library chosen says of itself, asked for and written in its file; the open model's own is a step of the change set. */
      async function note() {
        if (s.noting || !s.lib) return;
        s.noting = true; s.error = ''; s.shared = ''; render();
        try { const said = await options.onFacts(s.lib); if (said) { s.noting = false; await load(); s.shared = said; render(); return; } } catch (err) { s.error = String((err && err.message) || err); }
        s.noting = false; render();
      }
      /** The address in the library's file asked for a newer version, on the press; what was taken in may have changed the types of the model. */
      async function newer() {
        if (s.looking || !s.lib) return;
        s.looking = true; s.error = ''; s.shared = ''; render();
        try { const got = await options.onNewer(s.lib, el); if (got) { if (got.taken) { s.looking = false; await load(); } s.shared = got.said; } } catch (err) { s.error = String((err && err.message) || err); }
        s.looking = false; render();
      }
      async function noteOwn() {
        const id = options.datasetId(); if (!id) return; s.error = '';
        try {
          const facts = D.require('ui/bearbeta/library-facts'); const meta = await datasets.get(id); const got = await facts.ask(Object.assign({ name: String(meta.name || '') }, await facts.read(id)));
          if (got && options.datasetId() === id) for (const [tool, args] of facts.stepsOf(got)) step(tool, args);
        } catch (err) { s.error = String((err && err.message) || err); render(); }
      }
      /** The library an update is taken from: of several of the same name that hold the type the person says which. @param {any} x a row of stale @returns {Promise<string|null>} */
      async function fromWhich(x) {
        const all = [x].concat(x.others); let at = x.library;
        const body = h('div', { class: 'dm-stack-sm', 'data-type-library-which': '' }, h('p', { text: t('model.types.which.hint', { name: x.name || t('model.types.unnamed'), library: x.libraryName }) }),
          basic.select(t('model.types.library'), all.map((r) => ({ value: r.library, label: `${r.libraryName} (${versionText(r.now)})` })), at, (v) => { at = v; }, { 'data-type-library-which-lib': '' }));
        const ok = await overlays.dialog.open({ title: t('model.types.which'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('model.types.stale.update'), variant: 'primary', value: true, primary: true, attrs: { 'data-type-library-which-go': '' } }] });
        return ok === true ? at : null;
      }
      /** A library's label: its name and count, and for a library of the server's, its level. @param {any} x */
      const libLabel = (x) => (x.server ? `${x.name} (${LEVELS.has(x.level) ? t('model.types.server.level.' + x.level) : x.level}${x.count == null ? '' : ', ' + x.count})` : `${x.name} (${x.count})`);
      /** The model's types that the library chosen holds too (the same GlobalId): those *Uppdatera från biblioteket* can take. */
      const updatable = () => { const guids = new Set(s.libTypes.map((x) => x.guid)); return s.own.filter((x) => guids.has(x.guid)); };
      /** The types an element can get: the model's own and the change set's (define_type, append_type), by GlobalId or ref. */
      const targets = () => s.own.map((x) => ({ value: x.guid, label: labelOf(x), of: x.kind || x.ifcClass }))
        .concat((options.types ? options.types() : []).filter((x) => !x.model && !s.own.some((y) => y.guid === x.ref)).map((x) => ({ value: x.ref, label: `${x.name || x.ref} (${x.ref})`, of: x.kind || '' })));
      /** The classes of those marked, read once; what is not in the table (a step's element) has none. @param {Array<number|string>} marked @returns {string[]} */
      function classesNow(marked) {
        const id = options.datasetId(); if (!id) return [];
        if (classesOf !== id) { classesOf = id; classes.clear(); }
        const ask = marked.map(Number).filter((x) => Number.isInteger(x) && !classes.has(x));
        if (ask.length) {
          for (const x of ask) classes.set(x, '');
          model.rowsOf(id, `select id, typ from data where id in (${ask.join(',')})`).then((rows) => { if (classesOf !== id) return; for (const r of rows) classes.set(Number(r.id), String(r.typ || '')); if (!s.loading) render(); }).catch((err) => D.log('type-library', err));
        }
        return [...new Set(marked.map((x) => classes.get(Number(x)) || ''))].filter(Boolean);
      }
      function step(tool, args) { if (options.add(tool, args)) { s.error = ''; render(); } }
      /** A type made as its library's is, once what that does is told and wanted. @param {any} type @param {string} library */
      async function update(type, library) { const id = options.datasetId(); if (options.ask && !(await options.ask(type, library)) || options.datasetId() !== id) return; step('update_type', { id: type.guid, library }); }
      /** Byt typ på markerade: those that have the type already are left out, and said (G310). */
      async function change() {
        const id = options.datasetId(); const marked = options.marked(); const guid = s.target; s.error = ''; s.at = '';
        const has = id && s.own.some((x) => x.guid === guid) ? await typedBy(id, guid).catch((err) => { D.log('type-library', err); return new Set(); }) : new Set();
        const rest = marked.filter((x) => !has.has(Number(x))); const n = marked.length - rest.length;
        if (rest.length) step('change_type', { ids: rest, type: guid });
        if (n && !s.error) { s.error = t('model.types.change.has', { n }); s.at = 'change'; render(); }
      }

      function render() {
        if (s.loading) { replace(el, h('p', { class: 'dm-help dm-small', 'data-type-library-loading': '', text: t('model.types.loading') })); return; }
        const up = updatable();
        if (!up.some((x) => x.guid === s.update)) s.update = up.length ? up[0].guid : '';
        const marked = options.marked(); const cls = classesNow(marked); const every = targets(); const to = every.filter((x) => cls.every((c) => fits(c, x.of)));
        if (!to.some((x) => x.value === s.target)) s.target = to.length ? to[0].value : '';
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
              h('span', { class: 'dm-small', text: t('model.types.stale.item', { name: labelOf(x), library: x.libraryName, was: versionText(x.was), now: versionText(x.now) }) }),
              basic.button({ label: t('model.types.stale.update'), icon: 'refresh-cw', size: 'sm', title: t('model.types.stale.tip'), 'data-type-library-stale-update': x.guid, onClick: async () => { const from = (x.others || []).length ? await fromWhich(x) : x.library; if (from) void update(x, from); } })))) : null,
          up.length ? h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.types.update.type'), up.map((x) => ({ value: x.guid, label: labelOf(x) })), s.update, (v) => { s.update = v; }, { inline: '', 'data-type-library-update-type': '' }),
            basic.button({ label: t('model.types.update'), icon: 'refresh-cw', size: 'sm', title: t('model.types.update.tip'), 'data-type-library-update': '', onClick: () => { void update(up.find((x) => x.guid === s.update), s.lib); } })) : null,
          to.length ? h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.types.change.type'), to, s.target, (v) => { s.target = v; }, { inline: '', 'data-type-library-target': '' }),
            basic.button({ label: t('model.types.change', { n: marked.length }), icon: 'repeat', size: 'sm', title: t('model.types.change.tip'), disabled: marked.length && s.target ? null : true, 'data-type-library-change': '',
              onClick: () => { void change(); } })) : every.length && marked.length ? h('p', { class: 'dm-help dm-small', 'data-type-library-nofit': '', text: t('model.types.change.nofit') }) : null,
          s.error && s.at === 'change' ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-type-library-error': '', text: s.error }) : null,
          s.onServer && !s.server.length ? h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.types.server'), icon: 'database', size: 'sm', title: t('model.types.server.tip'), loading: s.serverBusy, 'data-type-library-server': '', onClick: () => { void loadServer(); } })) : null,
          s.onServer && options.onShare && s.lib && !typeLibrary.isRemote(s.lib) ? h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('library.send'), icon: 'upload', size: 'sm', variant: 'ghost', title: t('library.send.tip'), loading: s.sharing, 'data-type-library-share': '', onClick: () => { void share(); } })) : null,
          (options.onFacts || options.onNewer) && (s.lib && !typeLibrary.isRemote(s.lib) || options.datasetId()) ? h('div', { class: 'dm-row-wrap' },
            options.onFacts && s.lib && !typeLibrary.isRemote(s.lib) ? basic.button({ label: t('library.facts'), icon: 'info', size: 'sm', variant: 'ghost', title: t('library.facts.tip'), loading: s.noting, 'data-type-library-facts': '', onClick: () => { void note(); } }) : null,
            options.onNewer && s.lib && !typeLibrary.isRemote(s.lib) ? basic.button({ label: t('library.version'), icon: 'refresh-cw', size: 'sm', variant: 'ghost', title: s.address ? t('library.version.tip', { address: s.address }) : t('library.version.tip.none'), loading: s.looking, disabled: s.address ? null : true, 'data-type-library-newer': '', onClick: () => { void newer(); } }) : null,
            options.onFacts && options.datasetId() ? basic.button({ label: t('library.facts.own'), icon: 'file-text', size: 'sm', variant: 'ghost', title: t('library.facts.own.tip'), 'data-type-library-facts-own': '', onClick: () => { void noteOwn(); } }) : null) : null,
          s.shared ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-type-library-shared': '', text: s.shared }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.types.purge'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('model.types.purge.tip'), 'data-type-library-purge': '', onClick: async () => {
              if (await overlays.dialog.confirm(t('model.types.purge.confirm'), { okLabel: t('model.types.purge'), danger: true })) step('purge_unused', { confirm: true });
            } }),
            basic.button({ label: t('model.types.reload'), icon: 'rotate-cw', size: 'sm', variant: 'ghost', title: t('model.types.reload.tip'), 'data-type-library-reload': '', onClick: () => { void load(); } })),
          h('p', { class: 'dm-help dm-xs', text: t('model.types.hint') }),
          online(),
          s.error && s.at !== 'change' ? h('p', { class: 'dm-error dm-small', 'data-type-library-error': '', text: s.error }) : null);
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

    return { create, versionText, fits };
  });
})();
