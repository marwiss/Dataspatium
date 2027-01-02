// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The form that adds a source of a family: an external database (api/families/databases: PostgREST, OData, ...), an OpenCDE
 * server, a Neo4j database or a geodata service of the user's own (api/families/geodata, Egen geodatakälla). Enter the address
 * and the key, and get a connector with one endpoint per discovered table or layer plus a generic one. The CORS requirement and
 * the documentation link of the family are shown; keys stay in the session (api/secrets). With `ready` the geodata form is the
 * list of ready-made open geodata services instead (`readyList`, also a part of ui/api/geodata-page; presets/geodata/services.json, all verified to allow requests
 * from the browser): a preset opens, any other is added with one click.
 *
 * The form is built once and shown in one of two places (F126 a): in Inhämta's workspace (`form`), or as a dialog (`open`) when
 * it is opened from somewhere else, such as a card in a source's view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/family-dialog', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/icons', 'api/families/databases', 'api/families/geodata', 'api/connectors', 'api/families/opencde', 'api/families/neo4j', 'ui/api/cde-addresses', 'api/families/opencde-local', 'api/families/opencde-answers', 'platform/consent'], (base, basic, overlays, icons, families, geodata, connectors, _opencde, _neo4j, cdeAddresses, local, answers, consent) => {
    // OpenCDE and Neo4j add themselves to the database families when they are first required; the forms need them there.
    const { h, t, i18n, replace } = base;
    const SERVICES_ASSET = 'presets/geodata/services.json';
    /** Families whose form has no choice of family, and that the form with the choice leaves out. */
    const OWN = ['opencde', 'neo4j']; /** The families of the page Databas, Neo4j last. */ const databases = () => families.FAMILIES.filter((f) => f.id !== 'opencde');
    /** Both groups of families share the form: databases (tables) and geodata services (layers with geometry). */
    const ALL = () => families.FAMILIES.concat(geodata.FAMILIES);
    const byId = (id) => families.byId(id) || geodata.byId(id);
    /**
     * @param {string} id @param {any} values
     * @param {{perHost?: boolean, discover?: boolean, keep?: boolean}} [options] perHost: the address came from content (a catalogue
     *   post); discover and keep as in the families' createConnector
     */
    const createFor = (id, values, options = {}) => (geodata.byId(id) ? geodata : families).createConnector(id, values, options);
    /** @type {Promise<any[]>|null} */ let servicesLoading = null;
    let servicesOverride = null;
    /** The ready-made geodata services (tests may replace the list with setServices). */
    function services() {
      if (servicesOverride) return Promise.resolve(servicesOverride);
      if (!servicesLoading) servicesLoading = D.assets.loadText(SERVICES_ASSET).then((text) => JSON.parse(text).services || []).catch((err) => { servicesLoading = null; D.log('geodata', 'services list unavailable', err); return []; });
      return servicesLoading;
    }
    function setServices(list) { servicesOverride = Array.isArray(list) ? list : null; }
    const aboutOf = (svc) => { const a = svc.about || {}; return a[i18n.language()] || a.en || a.sv || ''; };
    /** @param {{family?: string, group?: string}} options */
    const groupOf = (options) => options.group || (geodata.byId(options.family || '') ? 'geodata' : 'databases');
    /** @param {{family?: string, group?: string, ready?: boolean}} options the list of ready-made geodata services */
    const readyOf = (options) => groupOf(options) === 'geodata' && !!options.ready;
    /**
     * The form's title: Lägg till geodatakälla (the ready-made services), Lägg till egen geodatakälla, the name of a family with
     * an entry of its own, or Lägg till extern databas.
     */
    function titleOf(options) {
      if (groupOf(options) === 'geodata') return t(readyOf(options) ? 'geodata.add.title' : 'geodata.own.add');
      return OWN.includes(options.family || '') ? t('families.' + options.family + '.add') : t('families.title');
    }

    /** Says that a source was added, and what could not be read of it. @param {any} ctx @param {any} res */
    function announce(ctx, res) {
      const msg = res.entities.length ? t('families.created', { name: res.connector.name, n: res.entities.length }) : t('families.created.plain', { name: res.connector.name });
      if (ctx && ctx.shell) ctx.shell.log(msg, 'ok');
      overlays.toast.show(msg, { kind: 'ok' });
      if (res.discoveryError) {
        // Families that discover something other than tables say so in their own words.
        const type = res.connector.family && res.connector.family.type;
        const geo = type === 'geodata' || !!geodata.byId(type);
        const key = `families.${geo ? 'geodata' : type}.discover.failed`;
        const problem = res.connector.family && res.connector.family.problem;
        const warn = problem ? res.discoveryError : t(D.require('ui/i18n').has(key) ? key : 'families.discover.failed', { message: res.discoveryError });
        if (ctx && ctx.shell) ctx.shell.log(geo && !problem ? `${warn} ${res.discoveryError}` : warn, 'warn');
        overlays.toast.show(warn, { kind: 'warn', timeout: 10000 });
      }
    }

    /**
     * The verified open geodata services, the own country's first and the others' folded; one word lists what has it. A preset opens,
     * another service is added with one click.
     * @param {any} ctx @param {(connector: any) => any} finish as in `build`
     * @returns {{el: HTMLElement, show: (word: string, fold?: boolean) => void}} fold: the own country's are folded too
     */
    function readyList(ctx, finish) {
      const state = { word: '', fold: false, services: /** @type {any[]|null} */ (null), adding: '', error: '' };
      const el = h('div', { class: 'dm-stack-sm dm-geodata-ready' });
      const own = D.require('data/country').current();
      /** The countries folded and unfolded by hand. @type {Map<string, boolean>} */ const byHand = new Map();
      const listOf = (/** @type {any[]} */ list) => h('div', { class: 'dm-list dm-geodata-ready-list' }, list.map(item));
      function draw() {
        const word = state.word.toLowerCase(); const all = state.services || [];
        const sorted = all.filter((s) => s.country === own).concat(all.filter((s) => s.country !== own));
        const shown = word ? sorted.filter((s) => `${s.name} ${s.written} ${s.publisher} ${aboutOf(s)} ${t('country.' + s.country)} ${s.kind}`.toLowerCase().includes(word)) : sorted;
        const error = state.error ? h('p', { class: 'dm-error', text: state.error }) : null;
        if (!shown.length) { replace(el, h('p', { class: 'dm-help dm-small', text: state.services ? t('geodata.ready.none') : t('common.loading') }), error); return; }
        if (word) { replace(el, listOf(shown), error); return; }
        replace(el, Array.from(new Set(shown.map((s) => s.country))).map((code) => {
          const list = shown.filter((s) => s.country === code); const open = byHand.has(code) ? byHand.get(code) : code === own && !state.fold;
          const fold = /** @type {any} */ (h('dm-collapsible', { heading: t('country.' + code), count: i18n.formatNumber(list.length), closed: open ? null : '', 'data-ready-country': code }, listOf(list)));
          fold.addEventListener('click', (/** @type {any} */ e) => { if (e.target.closest('summary')) byHand.set(code, !fold.open); });
          return fold;
        }), error);
      }
      function item(/** @type {any} */ svc) {
        const reach = D.require('api/reach');
        const why = reach.blocked(svc);
        const sub = [state.word ? t('country.' + svc.country) : null, svc.publisher, t('geodata.badge.' + svc.kind) || svc.kind, svc.key ? t('api.level2') : null, why ? reach.label(why) : null].filter(Boolean).join(' · ');
        return h('div', { class: 'dm-list-item dm-list-item-static dm-geodata-ready-item' },
          icons.icon(svc.kind === 'geoportal' ? 'search' : svc.kind === 'arcgis' ? 'layers' : 'map', 16),
          h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: svc.name }), h('span', { class: 'dm-list-sub dm-truncate', text: sub }), aboutOf(svc) ? h('span', { class: 'dm-list-sub', text: aboutOf(svc) }) : null),
          basic.button({ label: t(svc.preset ? 'geodata.ready.open' : 'geodata.ready.add'), icon: svc.preset ? 'chevron-right' : 'plus', size: 'sm', variant: svc.preset ? 'ghost' : 'default', loading: state.adding === svc.id, title: svc.url, onClick: () => consent.during(() => use(svc)) }));
      }
      /** A preset opens as it is; another service becomes a connector of its family with the address filled in. @param {any} svc */
      async function use(svc) {
        if (state.adding) return;
        if (svc.preset) {
          const existing = await connectors.get(svc.preset);
          if (existing) { await finish(existing); return; }
        }
        if (!geodata.byId(svc.kind)) { state.error = t('geodata.ready.unsupported'); draw(); return; }
        state.adding = svc.id; state.error = ''; draw();
        try {
          // A service that logs in like a preset (`authFrom`, NGP's other datasets) becomes its own source with that login.
          const authFrom = svc.authFrom ? await connectors.get(svc.authFrom) : null;
          const res = authFrom ? await geodata.createConnector(svc.kind, { baseUrl: svc.url, name: svc.name }, { authFrom }) : await createFor(svc.kind, { baseUrl: svc.url, name: svc.name });
          announce(ctx, res);
          state.adding = ''; draw();
          await finish(res.connector);
        } catch (err) { state.adding = ''; state.error = (err && err.message) || String(err); draw(); }
      }
      draw();
      // The names in the page's language, as the presets have them (`i18n`); the word is looked for in the name as written too.
      services().then((list) => { state.services = list.map((s) => Object.assign({}, connectors.localize(s), { written: s.name })); draw(); });
      return { el, show: (word, fold = false) => { state.word = word.trim(); state.fold = fold; draw(); } };
    }

    /** The list with a field of its own, as the dialog has it. @param {any} ctx @param {(connector: any) => any} finish */
    function readyForm(ctx, finish) {
      const list = readyList(ctx, finish);
      const filter = /** @type {any} */ (h('dm-input', { type: 'search', label: t('geodata.search'), placeholder: t('geodata.ready.filter.placeholder'), inline: true }));
      filter.addEventListener('input', () => list.show(filter.value));
      return h('div', { class: 'dm-stack', 'data-family-form': 'geodata-ready' }, filter, list.el);
    }

    /**
     * The form's element; `finish(connector)` is called with the saved connector.
     * @param {any} ctx the mode context (shell for the log)
     * @param {{family?: string, values?: Record<string, string>, group?: 'databases'|'geodata', ready?: boolean, perHost?: boolean, fixed?: boolean}} options
     *   `ready`: the list of ready-made geodata services (Geodatakälla) in place of the fields for an address of one's own;
     *   `fixed`: the family is chosen outside the form, as on the page Databas;
     *   `perHost`: the address was filled in from content (a post in Geodataportalen), so the source asks consent for its host
     *   (F102 a, F103 a)
     * @param {(connector: any) => any} finish what it answers is waited for: the errand of the press lasts until the source is open
     */
    function build(ctx, options, finish) {
      if (readyOf(options)) return readyForm(ctx, finish);
      const group = groupOf(options);
      const own = OWN.includes(options.family || '') ? options.family : '';
      const list = () => (group === 'geodata' ? geodata.FAMILIES : own ? [byId(own)] : families.FAMILIES.filter((f) => !OWN.includes(f.id)));
      const state = { family: options.family || list()[0].id, values: Object.assign({}, options.values || {}), busy: false, error: '', unanswered: '', local: false, localError: '', port: '', other: false, more: false };
      // The link the server's start file opens names this computer: then the one press is the card's own.
      const here = own === 'opencde' && local.fits(state.values.baseUrl);
      if (here) state.port = String(local.portIn(state.values.baseUrl));
      const body = h('div', { class: 'dm-stack', 'data-family-form': own || group });

      function render() {
        const fam = list().find((f) => f.id === state.family) || list()[0];
        state.family = fam.id;
        const sel = /** @type {any} */ (h('dm-select', { label: t('families.family') }));
        sel.options = list().map((f) => ({ value: f.id, label: f.name }));
        sel.value = fam.id;
        sel.addEventListener('change', () => { state.family = sel.value; state.values = {}; state.error = ''; state.unanswered = ''; render(); });
        const fieldEl = (f) => {
          if (f.type === 'select') {
            const choice = /** @type {any} */ (h('dm-select', { label: t('families.field.' + f.name), 'data-family-field': f.name }));
            choice.options = f.options.map((o) => ({ value: o.value, label: o.labelKey ? t(o.labelKey) : o.label }));
            choice.value = state.values[f.name] || f.options[0].value;
            choice.addEventListener('change', () => { state.values[f.name] = choice.value; });
            return choice;
          }
          const inp = /** @type {any} */ (h('dm-input', { label: t('families.field.' + f.name), type: f.type === 'secret' ? 'password' : 'text', placeholder: f.placeholder || '', 'data-family-field': f.name }));
          inp.value = state.values[f.name] || '';
          inp.addEventListener('input', () => {
            state.values[f.name] = inp.value;
            // Another address is asked anew before anything is added.
            if (state.unanswered) { state.unanswered = ''; const said = body.querySelector('[data-family-unanswered]'); if (said) said.remove(); }
          });
          inp.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') create(); });
          return inp;
        };
        // A service of one's own has a name that can be told apart in the list; a catalogue post's title is already written here (G546).
        const fields = fam.fields.filter((f) => !f.advanced).concat(group === 'geodata' ? [{ name: 'name', type: 'text' }] : []).map(fieldEl);
        const advanced = fam.fields.filter((f) => f.advanced).map(fieldEl);
        const form = fam.id === 'opencde' ? cdeForm(fields, advanced) : [
          list().length > 1 && !options.fixed ? sel : null,
          h('p', { class: 'dm-help', text: t('families.' + fam.id + '.desc') }),
          h('div', { class: 'dm-form-grid' }, fields),
          advanced.length ? h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-form-grid' }, advanced)) : null,
          h('p', { class: 'dm-help' }, h('strong', { text: t('families.cors.title') + ' ' }), t('families.' + fam.id + '.cors'), fam.docs ? [' ', h('a', { href: fam.docs, target: '_blank', rel: 'noopener', text: t('families.docs') })] : null),
          h('p', { class: 'dm-help', text: t('families.secrets.hint') }),
          state.error ? h('p', { class: 'dm-error', text: state.error }) : null,
          state.unanswered ? h('div', { class: 'dm-stack-sm', 'data-family-unanswered': '' }, h('p', { class: 'dm-error', text: t(group === 'geodata' ? 'geodata.unanswered' : 'families.unanswered', { message: state.unanswered }) }),
            h('div', { class: 'dm-row' }, basic.button({ label: t('families.add.anyway'), title: t('families.add.anyway.hint'), icon: 'plus', onClick: () => create(true) }))) : null,
          h('div', { class: 'dm-row' }, basic.button({ title: t('tip.source.add'), label: t('families.add'), icon: 'plus', variant: here ? null : 'primary', loading: state.busy, onClick: () => create() }))];
        // Come by the link of this computer's server, the card is the page; the address of another one waits under it (P-2814).
        const other = here ? h('details', { class: 'dm-more', open: state.other || state.error || state.unanswered ? '' : null, 'data-local-other': '' }, h('summary', { text: t('opencde.local.other') }), h('div', { class: 'dm-stack' }, form)) : null;
        if (other) other.addEventListener('toggle', () => { state.other = /** @type {any} */ (other).open; });
        replace(body, here ? localCard() : null, other || form);
      }
      /**
       * OpenCDE: an address and a button, and the server on this computer as another one (I2). What a server that registers the app
       * itself does not need is folded: it opens when the server did not.
       * @param {any[]} fields the address, the client id and its secret @param {any[]} advanced
       */
      function cdeForm(fields, advanced) {
        const [address, ...client] = fields; address.classList.add('dm-grow'); const lacking = !!state.error && !String(state.values.clientId || '').trim();
        const more = h('details', { class: 'dm-more', open: state.more || lacking || state.values.clientId ? '' : null, 'data-cde-more': '' }, h('summary', { text: t('common.more') }),
          h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help' }, t('families.opencde.desc') + ' ', h('a', { href: byId('opencde').docs, target: '_blank', rel: 'noopener', text: t('families.docs') })), h('div', { class: 'dm-form-grid' }, client, advanced, here ? null : portField()),
            h('p', { class: 'dm-help', text: t('families.secrets.hint') }),
            // A server that does not register the app itself: what to ask its vendor for, open once that has failed.
            cdeAddresses.vendorBox({ open: lacking })));
        more.addEventListener('toggle', () => { state.more = /** @type {any} */ (more).open; });
        return [
          h('div', { class: 'dm-row-end' }, address, basic.button({ title: t('tip.source.add'), label: t('opencde.local.connect'), icon: 'link', variant: here ? null : 'primary', loading: state.busy, 'data-cde-connect': '', onClick: () => create() })),
          state.error ? h('p', { class: 'dm-error', text: state.error }) : null,
          state.error ? h('p', { class: 'dm-help' }, h('strong', { text: t('families.cors.title') + ' ' }), t('families.opencde.cors')) : null,
          here ? null : h('div', { class: 'dm-stack-sm', 'data-local-server': '' },
            h('div', { class: 'dm-row-wrap' }, localButton(t('opencde.local.name'))),
            localProblem(), installing(true)),
          more];
      }
      const localProblem = () => (state.localError ? h('p', { class: 'dm-error', role: 'alert', text: state.localError }) : null);
      const localButton = (/** @type {string} */ label) => basic.button({ label, title: t('opencde.local.connect.tip'), icon: 'hard-drive', variant: here ? 'primary' : null, loading: state.local, 'data-local-connect': '', onClick: connectLocal });
      function portField() {
        const port = /** @type {any} */ (h('dm-input', { label: t('opencde.local.port'), placeholder: String(local.PORT), 'data-local-port': '' }));
        port.value = state.port;
        port.addEventListener('input', () => { state.port = port.value; });
        return port;
      }
      /** Come by the link of the Dataregium on this computer: one press finds it, adds it and goes on to the sign-in (P-2110). */
      function localCard() {
        return h('div', { class: 'dm-card dm-stack-sm', 'data-local-server': '' },
          h('strong', { text: t('opencde.local.name') }),
          h('p', { class: 'dm-help dm-small', text: t('opencde.local.hint') }),
          localProblem(),
          h('div', { class: 'dm-row-wrap' }, localButton(t('opencde.local.connect'))),
          portField(),
          installing());
      }
      /** How the server gets onto this computer: its start files once they are released, and the guide. @param {boolean} [hint] with how the first sign-in goes, where no card says it */
      function installing(hint = false) {
        const files = local.filesFor(); const link = (/** @type {string} */ href, /** @type {string} */ text, /** @type {any} */ attrs = {}) => h('a', Object.assign({ href, target: '_blank', rel: 'noopener', text }, attrs));
        const ready = local.FILES.released && files.length;
        return h('details', { class: 'dm-more', open: state.localError ? '' : null, 'data-local-install': ready ? 'files' : 'guide' }, h('summary', { text: t('opencde.local.install') }),
          h('div', { class: 'dm-stack-sm' }, hint ? h('p', { class: 'dm-help dm-small', text: t('opencde.local.hint') }) : null,
            h('p', { class: 'dm-help dm-small', text: files.length ? t(ready ? 'opencde.local.install.files' : 'opencde.local.install.soon', { version: local.FILES.since }) : t('opencde.local.install.phone') }),
            ready ? h('ul', { class: 'dm-stack-xs' }, files.map((f) => h('li', { class: 'dm-small' }, link(f.url, f.name, { 'data-local-file': f.id }), ' ' + t('opencde.local.install.' + f.id)))) : null,
            ready && files[0].name.endsWith('.sh') ? h('p', { class: 'dm-help dm-small', text: t('opencde.local.install.intel') }) : null,
            h('p', { class: 'dm-small' }, link(local.guideFor(i18n.language()), t('opencde.local.install.guide'), { 'data-local-guide': '' }))));
      }
      /** The search, the source and its sign-in are one errand: one yes covers them. */
      const connectLocal = () => consent.during(async () => {
        if (state.local || state.busy) return;
        state.local = true; state.localError = ''; render();
        try {
          const res = await local.connect({ port: state.port });
          const said = t(res.added ? 'opencde.local.added' : 'opencde.local.found', { name: res.connector.name, version: res.version });
          if (ctx && ctx.shell) ctx.shell.log(said, 'ok');
          overlays.toast.show(said, { kind: 'ok' });
          state.local = false; render();
          const begun = _opencde.signedIn(res.connector) ? null : local.offerSignIn(res.connector.id);
          finish(res.connector);
          await begun;
        } catch (err) { state.local = false; state.localError = (err && err.message) || String(err); render(); }
      });
      /**
       * Adds the source. A service that does not answer, or answers without a table or a layer, is not added: the form says why and
       * asks whether to add it anyway. OpenCDE and Neo4j, which ask for a sign-in first, are added as before.
       * One press, one errand: a yes to the internet question holds for all its calls to the server, also the reading that opens it (J171).
       * @param {boolean} [anyway]
       */
      const create = (anyway = false) => D.require('platform/consent').during(() => createNow(anyway));
      async function createNow(anyway = false) {
        if (state.busy) return;
        const said = state.unanswered;
        state.busy = true; state.error = ''; state.unanswered = ''; render();
        try {
          // An OpenCDE server that allows it registers the app itself, so no administrator has to hand out a client id.
          if (state.family === 'opencde' && !String(state.values.clientId || '').trim()) {
            const opencde = D.require('api/families/opencde');
            if (!String(state.values.baseUrl || '').trim()) throw new Error(t('families.err.required', { field: t('families.field.baseUrl') }));
            if (!opencde.redirectUri() && !local.isLocal(state.values.baseUrl)) throw new Error(t('families.err.register.file'));
            // With every address the app comes back to at once, so that no client is left behind unused (P-2983).
            const reg = await opencde.registerHere(state.values.baseUrl, { bcfVersion: state.values.bcfVersion });
            state.values = Object.assign({}, state.values, { clientId: reg.clientId, clientSecret: reg.clientSecret || '', fileReturn: reg.fileReturn });
          }
          const res = await createFor(state.family, state.values, Object.assign(options.perHost ? { perHost: true } : {}, own ? {} : anyway ? { discover: false } : { keep: false }));
          if (!res.connector) { state.busy = false; state.unanswered = String(res.discoveryError); render(); return; }
          if (anyway) res.discoveryError = said || null;
          announce(ctx, res);
          state.busy = false; state.values = {}; render();
          await finish(res.connector);
        } catch (err) { state.busy = false; state.error = (err && err.message) || String(err); render(); }
      }
      render();
      return body;
    }

    /**
     * The form in a workspace (Inhämta's centre): `done` resolves with the first connector it saves.
     * @param {any} ctx @param {{family?: string, values?: Record<string, string>, group?: 'databases'|'geodata', ready?: boolean, perHost?: boolean, fixed?: boolean, opened?: (connector: any) => Promise<any>}} [options]
     *   opened: opens the saved source; the press that added it lasts until then
     * @returns {{el: HTMLElement, done: Promise<any>, title: string}}
     */
    function form(ctx, options = {}) {
      /** @type {(c: any) => void} */ let settle = () => {};
      const done = new Promise((resolve) => { settle = resolve; });
      return { el: build(ctx, options, (c) => { settle(c); return options.opened ? options.opened(c) : undefined; }), done, title: titleOf(options) };
    }

    /**
     * The same form as a dialog, for another mode or a card.
     * @param {any} ctx the mode context (shell for the log)
     * @param {{family?: string, values?: Record<string, string>, group?: 'databases'|'geodata', ready?: boolean, perHost?: boolean}} [options]
     * @returns {Promise<any|null>} the saved connector, or null when cancelled
     */
    function open(ctx, options = {}) {
      const help = groupOf(options) !== 'geodata' ? 'kallor' : readyOf(options) ? 'kallor' : 'kallor';
      return overlays.dialog.open({ title: titleOf(options), help, size: 'lg', body: (done) => build(ctx, options, done), actions: [{ label: t('common.cancel'), value: null }] })
        .then((result) => (result && typeof result === 'object' ? result : null));
    }
    return { open, form, readyList, ALL, OWN, databases, byId, services, setServices, SERVICES_ASSET };
  });
})();
