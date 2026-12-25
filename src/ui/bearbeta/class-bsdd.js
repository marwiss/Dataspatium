// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * bSDD in Ändra (P-926, P-927, P-928), for one element and for the marked ones: two parts that the editor puts where its classes and its
 * properties stand. The rules are data/bsdd-class's, the service api/bsdd's, and every request is a press of the person's.
 *
 * - The class part, bSDD as one more library of Klassificering: the dictionary (or all those used in the model), a search that keeps to
 *   the classes for the thing's IFC class until the person says otherwise, and the classes found, a page at a time. A class taken shows its
 *   name and definition in the app's language where the dictionary has it, its dictionary's edition, status and licence, and, on a press,
 *   the corresponding classes of the model's other dictionaries, which are taken beside it.
 * - Ordböcker lists bSDD's dictionaries, to choose which are used in this model, and puts one into the model with nothing classified yet.
 * - The property part: the properties of a class the thing has or gets, of its IFC class, of a group of properties for it, or found by a
 *   word. The ticked ones get a value in the form bSDD gives it, and a value the thing has is kept unless the person says otherwise.
 *
 * steps() gives it all as steps of the change set, tried first.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/class-bsdd', ['ui/base', 'ui/basic', 'ui/overlays', 'api/bsdd', 'data/bsdd-class', 'data/class-library', 'data/datasets', 'data/model', 'data/ifc-step', 'ai/write-tools', 'ai/model-ops', 'ui/bearbeta/class-sources'], (base, basic, overlays, bsdd, rules, library, datasets, model, step, writeTools, catalogue, sources) => {
    const { h, t, i18n, replace } = base;
    const PAGE = 50;
    /** Dictionaries drawn at once in Ordböcker; a word narrows them. */
    const SHOWN = 100;
    const IFC = /\/uri\/buildingsmart\/ifc\//i;
    const words = (...list) => list.filter(Boolean).join(' · ');
    const titled = (c) => [c.code, c.name].filter((x, i, l) => x && l.indexOf(x) === i).join(' ');
    /** A language by its name in the app's language. */
    const languageName = (tag) => { try { return new Intl.DisplayNames([i18n.locale()], { type: 'language' }).of(String(tag).split('-')[0]) || tag; } catch (_e) { return tag; } };
    const link = (uri, label) => { const a = sources.link(uri, label); a.setAttribute('data-tip', t('bsddclass.open.tip')); return a; };

    /**
     * @typedef {{cls: string, predefined?: string, target: any, templates: any[], blocked?: (set: string, name: string) => boolean, templated?: boolean,
     *   file?: string, current: (set: string, name: string) => Array<{id: number|null, value: string}>}} Group elements of one class, a type, a material or
     *   a profile: target is the step's {ids}, {materials} or {profiles}; file: the dataset they lie in, when the marked lie in several
     * @param {{datasetId: string, targets: () => Array<{value: string, label: string, groups: Group[], classes?: Array<{system: string|null, code: string|null, name: string|null}>}>,
     *   classTarget?: () => string, several?: string[], prepare?: () => Promise<any>}} options classTarget: which of the targets a class goes on;
     *   several: the files the marked lie in, when they are more than one: a step without elements goes in each of them; prepare: what current needs, read when first opened
     */
    function create(options) {
      const s = {
        ready: false, loading: null, error: '', bridge: false, busy: '', dictionaries: /** @type {any[]} */ ([]), own: /** @type {any[]} */ ([]), held: /** @type {string[]} */ ([]), tree: /** @type {any} */ (null), old: false, units: /** @type {any} */ (undefined),
        dictionary: '', query: '', byIfc: true, found: /** @type {any} */ (null), picks: /** @type {Map<string, any>} */ (new Map()), systems: /** @type {Map<string, any>} */ (new Map()),
        open: false, target: '', source: '', word: '', list: /** @type {any} */ (null), props: /** @type {any} */ (null), ifcOnly: false, overwrite: false, marks: /** @type {Map<string, any>} */ (new Map()), boxes: /** @type {Map<string, boolean>} */ (new Map()), at: 'class',
      };
      const classEl = h('div', { class: 'dm-stack-xs', 'data-bsdd-class': '' });
      const propsEl = /** @type {any} */ (h('details', { class: 'dm-more', 'data-bsdd-props': '' }));
      const targets = () => options.targets();
      const targetOf = (value) => targets().find((x) => x.value === value) || targets()[0] || null;
      const classTarget = () => targetOf(options.classTarget ? options.classTarget() : '');
      const canAdd = () => writeTools.has('add_classification');
      const searched = () => s.dictionaries.filter((d) => !IFC.test(d.uri));
      const nameOf = (uri) => { const d = s.dictionaries.find((x) => x.uri === uri); return d ? words(d.name, d.version) : uri; };

      /** What the model has, read when a part is first opened; nothing is fetched. */
      function start() {
        if (s.ready || s.loading) return s.loading || Promise.resolve();
        s.loading = (async () => {
          const ds = await datasets.get(options.datasetId);
          const basis = D.require('data/model-basis'); const units = []; const trees = [];
          s.held = []; s.old = false;
          for (const id of options.several || [options.datasetId]) {
            const one = id === options.datasetId ? ds : await datasets.get(id);
            s.old = s.old || /^IFC2X3/i.test(String((one && one.model && one.model.schema) || ''));
            trees.push(await library.classesOf(id).catch(() => ({ systems: [], classes: [] })));
            const file = await model.original(id).catch(() => null);
            if (!file || !file.bytes) { units.push(null); continue; }
            s.held.push(...(await step.templates(file.bytes).catch(() => ({ templates: [] }))).templates.map((x) => String(x.name)));
            units.push(await basis.load(file.bytes).then((x) => x.units, () => null));
          }
          // A kind of unit in the file asked for; null in all when one of them cannot say, so that a set gets the same measure everywhere.
          const files = options.several || [options.datasetId]; const each = units.map((x) => rules.unitsIn([x || []]));
          s.units = units.every(Boolean) ? (kind, file) => (each.every((of) => of(kind)) ? each[Math.max(0, files.indexOf(file))](kind) : null) : undefined;
          s.tree = { systems: trees.flatMap((x) => x.systems), classes: trees.flatMap((x, i) => { const before = trees.slice(0, i).reduce((n, y) => n + y.systems.length, 0); return x.classes.map((c) => (before ? Object.assign({}, c, { system: c.system + before }) : c)); }) };
          // In the model as it stands only where every file has it.
          s.own = trees.map(rules.modelDictionaries).reduce((all, one) => all.filter((d) => one.some((x) => x.uri === d.uri)));
          s.dictionaries = await rules.chosen({ id: options.datasetId, ds, tree: s.tree });
          if (options.prepare) await options.prepare();
          s.ready = true;
        })().catch((err) => { s.error = String((err && err.message) || err); }).finally(() => { s.loading = null; draw(); });
        draw();
        return s.loading;
      }
      /** A press that asks bSDD: one at a time, what it was marked while it runs, and an error where the person pressed. */
      async function ask(name, at, fn) {
        if (s.busy) return;
        s.busy = name; s.error = ''; s.bridge = false; s.at = at; draw();
        try { await fn(); } catch (err) { s.bridge = !!err && err.code === 'cors'; s.error = String((err && err.message) || err); }
        s.busy = ''; draw();
      }
      /** What went wrong, in one line where the person pressed; for a browser bSDD does not answer, the way through the bridge. */
      function trouble(at) {
        if (!s.error || s.at !== at) return null;
        if (!s.bridge) return h('p', { class: 'dm-error dm-small', 'data-bsdd-error': '', text: s.error });
        return h('div', { class: 'dm-row-wrap', 'data-bsdd-bridge': '' }, h('span', { class: 'dm-error dm-small', text: t('bsddclass.bridge') }),
          basic.button({ label: t('bsddclass.bridge.help'), icon: 'circle-help', size: 'sm', variant: 'ghost', title: s.error, 'data-bsdd-bridge-help': '',
            onClick: () => D.ensure(['help'], () => { const help = D.require('ui/help'); return help.open(help.parseRef('kallor#hämta-via-bryggan')); }).catch((err) => D.require('ui/overlays').failed(null, err)) }));
      }
      const factsOf = async (uri) => { const d = (await bsdd.dictionaries({ uri }))[0]; if (!d) throw new Error(t('bsddclass.err.dictionary')); return d; };

      // -- the class
      /** The IFC classes a search keeps to: those of what the class goes on. */
      function ifcOf(target) {
        const out = new Set();
        for (const g of target ? target.groups : []) for (const n of rules.ifcNames(g.cls, g.predefined)) out.add(n);
        return Array.from(out);
      }
      function search(more) {
        const from = s.dictionary ? [s.dictionary] : searched().map((d) => d.uri);
        if (!from.length) { s.error = t('bsddclass.err.nodictionary'); s.at = 'class'; draw(); return undefined; }
        if (!s.query.trim() && from.length > 1) { s.error = t('bsddclass.err.query'); s.at = 'class'; draw(); return undefined; }
        if (!more) s.found = null;  // what was found for other words is not left under a search that fails
        return ask(more ? 'more' : 'search', 'class', async () => {
          const target = classTarget(); const app = i18n.language();
          const got = await bsdd.classes({ dictionaries: from, query: s.query, ifc: s.byIfc ? ifcOf(target) : [], offset: more ? s.found.offset : 0, limit: PAGE, language: from.length === 1 ? rules.languageOf(await factsOf(from[0]), app).code : '' });
          s.found = { classes: (more ? s.found.classes : []).concat(got.classes), total: got.total, offset: (more ? s.found.offset : 0) + PAGE };
        });
      }
      /** A class taken: read in the app's language and, for the file, in the dictionary's own. */
      function take(uri, dictionaryUri) {
        return ask('take:' + uri, 'class', async () => {
          if (bsdd.lockedBy(uri)) throw new Error(t('bsddclass.locked'));
          const facts = await factsOf(dictionaryUri); const lang = rules.languageOf(facts, i18n.language());
          const shown = await bsdd.classOf(uri, { properties: false, language: lang.code });
          const own = lang.code ? await bsdd.classOf(uri, { properties: false }) : shown;
          s.picks.set(facts.uri, { uri, facts, lang, shown, own, parents: false, relations: null });
        });
      }
      const relate = (pick) => ask('relate:' + pick.uri, 'class', async () => { pick.relations = rules.corresponding(await bsdd.relationsOf(pick.uri), pick.facts.uri, searched()); });
      const statusText = (status) => (status === 'preview' || status === 'inactive' ? t('bsddclass.status.' + status) : '');
      const licence = (d) => (d.licenseUrl || d.license ? [t('bsddclass.licence') + ' ', d.licenseUrl ? link(d.licenseUrl, d.license || d.licenseUrl) : h('span', { text: d.license })] : [t('bsddclass.licence.none')]);

      function pickCard(pick) {
        const { facts, shown, own, lang } = pick;
        const target = classTarget();
        const app = i18n.language(); const same = lang.tag && rules.languageOf({ languages: [lang.tag] }, app).code;
        const parents = own.parents.length && facts.uri ? /** @type {any} */ (h('dm-switch', { label: t('element.edit.class.lib.parents', { path: own.parents.map((p) => p.code || p.name).join(' › ') }), title: t('element.edit.class.lib.parents.tip'), 'data-bsdd-parents': '' })) : null;
        if (parents) { parents.checked = pick.parents; parents.addEventListener('change', () => { pick.parents = !!parents.checked; }); }
        return h('div', { class: 'dm-card dm-stack-xs', 'data-bsdd-pick': pick.uri },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small' }, link(pick.uri, titled(shown))),
            basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('bsddclass.drop'), 'aria-label': t('bsddclass.drop'), 'data-bsdd-drop': pick.uri, onClick: () => { s.picks.delete(facts.uri); draw(); } })),
          shown.definition ? h('p', { class: 'dm-small', 'data-bsdd-definition': '', text: shown.definition }) : null,
          h('p', { class: 'dm-help dm-xs', 'data-bsdd-language': lang.tag }, !lang.tag ? '' : t(same ? 'bsddclass.language' : 'bsddclass.language.other', { language: languageName(lang.tag), app: languageName(app) }),
            own.name !== shown.name ? ' ' + t('bsddclass.written', { name: titled(own) }) : ''),
          h('p', { class: 'dm-help dm-xs', 'data-bsdd-facts': facts.uri }, words(facts.name, facts.version, facts.organization, statusText(facts.status)) + '. ', ...licence(facts)),
          target ? h('p', { class: 'dm-help dm-xs', 'data-bsdd-goes': target.value, text: t('bsddclass.goes', { where: target.label }) }) : null,
          parents,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('bsddclass.props.of'), icon: 'list-checks', size: 'sm', title: t('bsddclass.props.of.tip'), 'data-bsdd-props-of': pick.uri, onClick: () => { s.open = true; s.target = target ? target.value : ''; s.source = 'c:' + pick.uri; propsEl.open = true; propsEl.scrollIntoView({ block: 'nearest' }); fetchProps(); } }),
            pick.relations ? null : basic.button({ label: t('bsddclass.relations'), icon: 'link', size: 'sm', variant: 'ghost', loading: s.busy === 'relate:' + pick.uri, title: t('bsddclass.relations.tip'), 'data-bsdd-relate': pick.uri, onClick: () => relate(pick) })),
          pick.relations ? relationsOf(pick) : null);
      }
      function relationsOf(pick) {
        if (!pick.relations.length) return h('p', { class: 'dm-help dm-xs', 'data-bsdd-related': '0', text: t('bsddclass.relations.none') });
        return h('div', { class: 'dm-stack-xs', 'data-bsdd-related': String(pick.relations.length) }, h('span', { class: 'dm-help dm-xs', text: t('bsddclass.relations') }),
          classList(pick.relations.map((r) => ({ uri: r.uri, code: '', name: r.name, dictionary: r.dictionary.name, dictionaryUri: r.dictionary.uri })), 'data-bsdd-corresponding'));
      }
      /** Classes as a list of buttons, gone through with the arrow keys. */
      function classList(classes, marker) {
        return basic.listKeys(h('div', { class: 'dm-list dm-list-scroll' }, classes.map((c) => h('button', { type: 'button', class: 'dm-list-item', title: c.description || t('bsddclass.take.tip'), [marker]: c.uri,
          'aria-current': s.picks.has(c.dictionaryUri) && s.picks.get(c.dictionaryUri).uri === c.uri ? 'true' : null, onclick: () => take(c.uri, c.dictionaryUri) },
        h('span', { class: 'dm-list-main' }, h('span', { text: titled(c) }), h('span', { class: 'dm-list-sub', text: c.dictionary || nameOf(c.dictionaryUri) }))))));
      }
      const sourceSelect = (all) => basic.select(t('bsddclass.dictionary'), (all ? [{ value: '', label: t('bsddclass.dictionary.all', { n: i18n.formatNumber(searched().length) }) }] : [{ value: '', label: '–' }]).concat(searched().map((d) => ({ value: d.uri, label: words(d.name, d.version) }))),
        s.dictionary, (v) => { s.dictionary = v; s.found = null; s.list = null; draw(); }, { inline: '', title: t('bsddclass.dictionary.tip'), [all ? 'data-bsdd-dictionary' : 'data-bsdd-props-dictionary']: '' });
      const wordField = (key, label, marker, go) => {
        const input = /** @type {any} */ (h('dm-input', { label, type: 'search', value: s[key], inline: '', [marker]: '' }));
        input.addEventListener('input', () => { s[key] = String(input.value || ''); });
        input.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') { e.preventDefault(); go(); } });
        return input;
      };

      function drawClass() {
        if (!s.ready) { replace(classEl, h('p', { class: 'dm-help dm-xs', text: s.error || t('element.edit.class.lib.loading') })); return; }
        const ifc = ifcOf(classTarget());
        const only = /** @type {any} */ (h('dm-switch', { label: t('bsddclass.byifc', { list: ifc.slice(0, 3).join(', ') + (ifc.length > 3 ? ' …' : '') }), title: t('bsddclass.byifc.tip'), 'data-bsdd-byifc': '' }));
        only.checked = s.byIfc; only.addEventListener('change', () => { s.byIfc = !!only.checked; });
        const found = s.found; const left = found ? found.total - found.offset : 0;
        replace(classEl,
          h('div', { class: 'dm-row-wrap' }, sourceSelect(true),
            basic.button({ label: t('bsddclass.dictionaries'), icon: 'book-open', size: 'sm', variant: 'ghost', title: t('bsddclass.dictionaries.tip'), 'data-bsdd-dictionaries': '', onClick: () => { dictionariesDialog().catch((err) => D.require('ui/overlays').failed(null, err)); } })),
          h('div', { class: 'dm-row-wrap' }, wordField('query', t('bsddclass.search'), 'data-bsdd-query', () => search(false)),
            basic.button({ label: t('bsddclass.go'), icon: 'search', size: 'sm', loading: s.busy === 'search', title: t('profile.bsdd.go.hint', { host: bsdd.HOST }), 'data-bsdd-search': '', onClick: () => search(false) })),
          ifc.length ? only : null,
          trouble('class'),
          s.busy.startsWith('take:') ? h('p', { class: 'dm-help dm-xs', role: 'status', text: t('bsddclass.taking') }) : null,
          found ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-bsdd-count': String(found.total), text: found.total ? t('bsddclass.count', { n: i18n.formatNumber(found.classes.length), total: i18n.formatNumber(found.total) }) : t(s.byIfc && ifc.length ? 'bsddclass.none.ifc' : 'bsddclass.none') }) : null,
          found && found.classes.length ? classList(found.classes, 'data-bsdd-hit') : null,
          left > 0 ? basic.button({ label: t('bsddclass.more', { n: i18n.formatNumber(Math.min(PAGE, left)) }), icon: 'chevron-down', size: 'sm', variant: 'ghost', loading: s.busy === 'more', title: t('bsddclass.more.tip'), 'data-bsdd-more': '', onClick: () => search(true) }) : null,
          ...Array.from(s.picks.values()).map(pickCard),
          ...Array.from(s.systems.values()).map((d) => h('div', { class: 'dm-row', 'data-bsdd-system': d.uri }, h('span', { class: 'dm-grow dm-small', text: t('bsddclass.system.going', { name: words(d.name, d.version) }) }),
            basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('bsddclass.system.keep'), 'aria-label': t('bsddclass.system.keep'), 'data-bsdd-system-drop': d.uri, onClick: () => { s.systems.delete(d.uri); draw(); } }))));
      }

      // -- the dictionaries
      /** Ordböcker: bSDD's list, those used in the model ticked; the choice is kept for the model. */
      async function dictionariesDialog() {
        const st = { list: /** @type {any[]} */ ([]), busy: true, error: '', bridge: false, word: '', all: false, chosen: new Map(s.dictionaries.map((d) => [d.uri, d])), systems: new Map(s.systems) };
        const body = h('div', { class: 'dm-stack-sm', 'data-bsdd-dictionaries-dialog': '' }); const rows = h('ul', { class: 'dm-stack-xs' }); const count = h('p', { class: 'dm-help dm-xs', role: 'status' });
        const inModel = new Set(s.own.map((d) => d.uri));
        const drawRows = () => {
          const q = st.word.trim().toLocaleLowerCase();
          const hits = st.list.filter((d) => (st.all || d.status === 'active' || st.chosen.has(d.uri) || bsdd.lockedBy(d.uri)) && (!q || words(d.name, d.organization, d.version).toLocaleLowerCase().includes(q)))
            .sort((a, b) => Number(st.chosen.has(b.uri)) - Number(st.chosen.has(a.uri)) || a.name.localeCompare(b.name) || b.version.localeCompare(a.version, undefined, { numeric: true }));
          count.textContent = st.busy ? t('bsddclass.dictionaries.loading') : st.error ? '' : t('bsddclass.dictionaries.count', { n: i18n.formatNumber(Math.min(SHOWN, hits.length)), total: i18n.formatNumber(hits.length) });
          replace(rows, hits.slice(0, SHOWN).map(dictionaryRow));
        };
        const dictionaryRow = (d) => {
          const locked = bsdd.lockedBy(d.uri); const own = inModel.has(d.uri);
          const use = /** @type {any} */ (h('dm-switch', { label: words(d.name, d.version), title: t(own ? 'bsddclass.use.own' : 'bsddclass.use.tip'), 'data-bsdd-use': d.uri }));
          use.checked = !locked && st.chosen.has(d.uri); use.disabled = !!locked || own;
          use.addEventListener('change', () => { if (use.checked) st.chosen.set(d.uri, { uri: d.uri, name: d.name, version: d.version, own: false }); else st.chosen.delete(d.uri); });
          const going = st.systems.has(d.uri);
          return h('li', { class: 'dm-stack-xs', 'data-bsdd-row': d.uri }, use,
            h('div', { class: 'dm-row-wrap dm-help dm-xs' }, h('span', { text: words(d.organization, d.languages.map((l) => l.split('-')[0].toLowerCase()).filter((x, i, l) => l.indexOf(x) === i).join(', '), t('bsddclass.status.' + (d.status || 'active')), d.latest ? '' : t('bsddclass.older')) }),
              h('span', {}, ...licence(d)), link(d.uri, t('bsddclass.open'))),
            locked ? h('p', { class: 'dm-help dm-xs', 'data-bsdd-locked': '', text: t('bsddclass.locked') })
              : own ? h('p', { class: 'dm-help dm-xs', 'data-bsdd-inmodel': '', text: t('bsddclass.inmodel') })
                : canAdd() && !IFC.test(d.uri) ? h('div', {}, basic.button({ label: t(going ? 'bsddclass.system.undo' : 'bsddclass.system.add'), icon: going ? 'undo-2' : 'plus', size: 'sm', variant: 'ghost', title: t(options.several ? 'bsddclass.system.add.tip.files' : 'bsddclass.system.add.tip', { n: options.several ? options.several.length : 1 }), 'data-bsdd-system-add': d.uri, onClick: () => { if (going) st.systems.delete(d.uri); else st.systems.set(d.uri, d); drawRows(); } })) : null);
        };
        const word = /** @type {any} */ (h('dm-input', { label: t('bsddclass.dictionaries.filter'), type: 'search', value: '', 'data-bsdd-dictionaries-filter': '' }));
        word.addEventListener('input', () => { st.word = String(word.value || ''); drawRows(); });
        const all = /** @type {any} */ (h('dm-switch', { label: t('bsddclass.dictionaries.all'), title: t('bsddclass.dictionaries.all.tip'), 'data-bsdd-dictionaries-all': '' }));
        all.addEventListener('change', () => { st.all = !!all.checked; drawRows(); });
        const wrong = h('p', { class: 'dm-error dm-small', 'data-bsdd-dictionaries-error': '' }); wrong.hidden = true;
        body.append(h('p', { class: 'dm-help dm-small', text: options.several && options.several.length > 1 ? t('bsddclass.dictionaries.help.files', { n: options.several.length }) : t('bsddclass.dictionaries.help') }), word, all, wrong, count, rows);
        drawRows();
        bsdd.dictionaries().then((got) => { st.list = got; }, (err) => { st.error = String((err && err.message) || err); wrong.textContent = st.error; wrong.hidden = false; }).finally(() => { st.busy = false; drawRows(); });
        const ok = await overlays.dialog.open({ title: t('bsddclass.dictionaries.title'), help: 'kallor#hämta-via-bryggan', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('bsddclass.dictionaries.use'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true || st.error) return;
        for (const id of options.several || [options.datasetId]) await rules.choose(id, Array.from(st.chosen.values()).filter((d) => !d.own));
        s.dictionaries = await rules.chosen({ id: options.datasetId, tree: s.tree }); s.systems = st.systems;
        if (s.dictionary && !s.dictionaries.some((d) => d.uri === s.dictionary)) s.dictionary = '';
        s.found = null; draw();
      }

      // -- the properties
      const propsTarget = () => targetOf(s.target || (options.classTarget ? options.classTarget() : ''));
      /** Where properties are taken from, for what they go on: the classes it gets and has, its IFC class, the groups for it, or a word. */
      function sourcesFor(target) {
        const out = []; const seen = new Set();
        const put = (uri, label) => { if (uri && !seen.has(uri) && !bsdd.lockedBy(uri)) { seen.add(uri); out.push({ value: 'c:' + uri, label }); } };
        for (const p of s.picks.values()) put(p.uri, t('bsddclass.source.class', { name: titled(p.shown) }));
        for (const c of (target && target.classes) || []) {
          const hit = s.tree.classes.find((x) => (x.code || '') === (c.code || '') && (c.code || x.name === c.name) && s.tree.systems[x.system].name === c.system);
          const sys = hit ? s.tree.systems[hit.system] : null;
          const uri = !hit ? '' : rules.ADDRESS.test(hit.uri || '') && /\/class\//.test(hit.uri) ? hit.uri : sys && rules.ADDRESS.test(sys.uri || '') && hit.code ? `${sys.uri.replace(/\/+$/, '')}/class/${encodeURIComponent(hit.code)}` : '';
          put(uri, t('bsddclass.source.class', { name: titled(c) }));
        }
        for (const g of target ? target.groups : []) if (/^Ifc/.test(g.cls) && !g.target.profiles) { const cls = rules.ifcNames(g.cls)[0]; put(`${bsdd.IFC_DICTIONARY}/class/${cls}`, t('bsddclass.source.ifc', { cls })); }
        return out.concat([{ value: 'groups', label: t('bsddclass.source.groups') }, { value: 'text', label: t('bsddclass.source.text') }]);
      }
      const sourceNow = () => { const list = sourcesFor(propsTarget()); return list.some((x) => x.value === s.source) ? s.source : list[0].value; };
      function loadProps(uri, label, more) {
        return ask('props:' + uri, 'props', async () => {
          const got = await bsdd.propertiesOf(uri, { offset: more ? s.props.list.length : 0 });
          if (!more) s.boxes.clear();
          s.props = { uri, label, list: (more ? s.props.list : []).concat(got.properties), total: got.total };
        });
      }
      function fetchProps() {
        const source = sourceNow();
        if (source.startsWith('c:')) { s.list = null; const x = sourcesFor(propsTarget()).find((o) => o.value === source); return loadProps(source.slice(2), x ? x.label : ''); }
        const from = s.dictionary ? [s.dictionary] : source === 'text' ? s.dictionaries.map((d) => d.uri) : [];
        if (!from.length || (source === 'text' && !s.word.trim())) { s.error = t(source === 'text' ? 'bsddclass.err.word' : 'bsddclass.err.pick'); s.at = 'props'; draw(); return undefined; }
        return ask('list', 'props', async () => {
          s.props = null;
          if (source === 'groups') { const got = await bsdd.classes({ dictionaries: from, type: 'GroupOfProperties', ifc: ifcOf(propsTarget()), limit: 200 }); s.list = { kind: source, items: got.classes, total: got.total }; } else { const items = await bsdd.properties({ dictionaries: from, query: s.word }); s.list = { kind: source, items, total: items.length }; }
        });
      }
      const loadOne = (item) => ask('props:' + item.uri, 'props', async () => { const list = await bsdd.propertyIn(item.uri); s.props = { uri: item.uri, label: titled(item), list, total: list.length }; });
      /** How a property is written on each of the target's groups. */
      const plansOf = (target, p) => target.groups.map((g) => ({ g, plan: rules.planOf(p, { templates: g.templates, held: s.held, blocked: g.blocked, several: !!options.several, units: s.units && ((kind) => s.units(kind, g.file)), templated: g.templated !== false && !s.old && !!g.target.ids && writeTools.has('define_pset_template') }) }));
      const keyOf = (target, plan) => [target.value, plan.pset, plan.name].join('\u0000');
      const countOf = (target) => target.groups.reduce((n, g) => n + (g.target.ids ? g.target.ids.length : 1), 0);

      function propertyRow(target, p, plans) {
        const good = plans.filter((x) => !x.plan.why); const { plan } = good[0]; const f = plan.field;
        const key = keyOf(target, plan); const mark = s.marks.get(key);
        const has = good.flatMap((x) => x.g.current(plan.pset, plan.name)); const total = countOf(target);
        const reach = good.reduce((n, x) => n + (x.g.target.ids ? x.g.target.ids.length : 1), 0);
        const kept = has.length >= reach && !s.overwrite;
        const limits = rules.limitsOf(p, f); const span = [limits.min !== null ? '≥ ' + i18n.formatNumber(limits.min) : limits.above !== null ? '> ' + i18n.formatNumber(limits.above) : '', limits.max !== null ? '≤ ' + i18n.formatNumber(limits.max) : limits.below !== null ? '< ' + i18n.formatNumber(limits.below) : ''].filter(Boolean).join(', ');
        const sw = /** @type {any} */ (h('dm-switch', { label: [plan.name, p.name].filter((x, i, l) => x && l.indexOf(x) === i).join(' '), title: f.description || null, 'data-bsdd-prop': `${plan.pset}.${plan.name}` }));
        sw.checked = !!mark && !kept; sw.disabled = kept;
        sw.addEventListener('change', () => { if (sw.checked) s.marks.set(key, { target: target.value, p, value: rules.givenValue(p, f) }); else s.marks.delete(key); draw(); });
        const note = words(p.required ? t('bsddclass.required') : '', span, limits.pattern ? t('bsddclass.pattern', { pattern: limits.pattern }) : '', !has.length ? '' : total === 1 ? t('bsddclass.has', { value: has[0].value }) : t('bsddclass.has.n', { n: has.length, total }), reach < total ? t('bsddclass.reach', { n: reach, total }) : '');
        return h('div', { class: 'dm-stack-xs', 'data-bsdd-prop-row': plan.name }, h('div', { class: 'dm-row-wrap' }, sw, mark && !kept ? valueField(p, f, mark) : null), note ? h('span', { class: 'dm-help dm-xs', 'data-bsdd-prop-note': '', text: note }) : null);
      }
      function valueField(p, f, mark) {
        const label = f.unit ? t('element.edit.value.unit', { unit: f.unit }) : t('element.edit.value'); const attrs = { inline: '', title: f.description || null, 'data-bsdd-value': f.kind };
        if (f.kind === 'boolean' || f.kind === 'enum') return basic.select(label, [{ value: '', label: '–' }].concat(f.kind === 'boolean' ? [{ value: 'true', label: t('common.yes') }, { value: 'false', label: t('common.no') }] : f.values.map((v) => ({ value: v, label: v }))), mark.value, (v) => { mark.value = v; }, attrs);
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: mark.value, inputmode: f.kind === 'number' ? 'decimal' : null }, attrs)));
        input.addEventListener('input', () => { mark.value = String(input.value || ''); });
        input.addEventListener('change', () => { const got = mark.value.trim() ? rules.valueOf(p, f, mark.value) : {}; s.error = got.error ? errorOf(p, got.error) : ''; s.at = 'props'; s.bridge = false; const line = propsEl.querySelector('[data-bsdd-error]'); if (line) line.remove(); if (s.error) input.closest('[data-bsdd-prop-row]').append(/** @type {any} */ (trouble('props'))); });
        return input;
      }
      const errorOf = (p, code) => t('bsddclass.err.' + code, { name: D.require('data/bsdd-ids').nameOf(p), pattern: p.pattern });

      /** Whether the choice of IFC's own properties only leaves the property out of the list. */
      const hidden = (p) => s.ifcOnly && !/^Pset_/i.test(p.propertySet);
      function propsList(target) {
        const bySet = new Map(); const out = new Map(); let any = false;
        for (const p of s.props.list) {
          if (hidden(p)) continue;
          const plans = plansOf(target, p); const good = plans.find((x) => !x.plan.why);
          if (!good) { const why = plans.length ? plans[0].plan.why : 'notclass'; if (!out.has(why)) out.set(why, []); out.get(why).push(plans.length && plans[0].plan.pset && why !== 'noset' && why !== 'attribute' ? `${plans[0].plan.pset}.${plans[0].plan.name}` : D.require('data/bsdd-ids').nameOf(p)); continue; }
          if (plans.some((x) => !x.plan.why && x.g.current(x.plan.pset, x.plan.name).length)) any = true;
          if (!bySet.has(good.plan.pset)) bySet.set(good.plan.pset, []);
          bySet.get(good.plan.pset).push(propertyRow(target, p, plans));
        }
        const over = any ? /** @type {any} */ (h('dm-switch', { label: t('bsddclass.overwrite'), title: t('bsddclass.overwrite.tip'), 'data-bsdd-overwrite': '' })) : null;
        if (over) { over.checked = s.overwrite; over.addEventListener('change', () => { s.overwrite = !!over.checked; draw(); }); }
        const boxes = Array.from(bySet, ([name, rows]) => {
          const box = /** @type {any} */ (h('details', { class: 'dm-more', 'data-bsdd-set': name, open: (s.boxes.has(name) ? s.boxes.get(name) : bySet.size <= 3) ? true : null }, h('summary', { text: `${name} (${i18n.formatNumber(rows.length)})` }), h('div', { class: 'dm-stack-sm' }, ...rows)));
          box.addEventListener('toggle', () => { s.boxes.set(name, !!box.open); });
          return box;
        });
        return [h('p', { class: 'dm-help dm-xs', role: 'status', 'data-bsdd-props-count': String(s.props.list.length), text: s.props.list.length ? s.props.label : t('bsddclass.props.none', { name: s.props.label }) }), over, ...boxes,
          out.size ? h('details', { class: 'dm-more', 'data-bsdd-left': '' }, h('summary', { text: t('bsddclass.left', { n: Array.from(out.values()).reduce((n, l) => n + l.length, 0) }) }),
            h('div', { class: 'dm-stack-xs' }, ...Array.from(out, ([why, names]) => h('p', { class: 'dm-help dm-xs', 'data-bsdd-why': why, text: t('bsddclass.why.' + why, { list: names.join(', ') }) })))) : null,
          s.props.total > s.props.list.length ? basic.button({ label: t('bsddclass.more', { n: i18n.formatNumber(s.props.total - s.props.list.length) }), icon: 'chevron-down', size: 'sm', variant: 'ghost', title: t('bsddclass.more.tip'), 'data-bsdd-props-more': '', onClick: () => loadProps(s.props.uri, s.props.label, true) }) : null];
      }

      function drawProps() {
        const head = h('summary', { text: t('bsddclass.props') + (s.marks.size ? ` (${i18n.formatNumber(s.marks.size)})` : ''), 'data-tip': t('bsddclass.props.tip') });
        if (!s.open) { replace(propsEl, head); return; }
        if (!s.ready) { replace(propsEl, head, h('p', { class: 'dm-help dm-xs', text: s.error || t('element.edit.class.lib.loading') })); return; }
        const all = targets(); const target = propsTarget(); const source = sourceNow();
        const ifcOnly = /** @type {any} */ (h('dm-switch', { label: t('bsddclass.ifconly'), title: t('bsddclass.ifconly.tip'), 'data-bsdd-ifconly': '' }));
        ifcOnly.checked = s.ifcOnly; ifcOnly.addEventListener('change', () => { s.ifcOnly = !!ifcOnly.checked; draw(); });
        const go = source === 'text' ? 'bsddclass.go' : 'bsddclass.fetch';
        // The chosen that the list shown has not: of another class, on something else, or left out of it.
        const shown = new Set(s.props && target ? s.props.list.filter((p) => !hidden(p)).flatMap((p) => plansOf(target, p).filter((x) => !x.plan.why).map((x) => keyOf(target, x.plan))) : []);
        const others = Array.from(s.marks).filter(([key]) => !shown.has(key));
        replace(propsEl, head, h('div', { class: 'dm-stack-sm' },
          h('div', { class: 'dm-row-wrap' },
            all.length > 1 ? basic.select(t('element.edit.hazard.on'), all.map((x) => ({ value: x.value, label: x.label })), target ? target.value : '', (v) => { s.target = v; draw(); }, { inline: '', title: t('bsddclass.props.on.tip'), 'data-bsdd-props-on': '' }) : null,
            basic.select(t('bsddclass.source'), sourcesFor(target), source, (v) => { s.source = v; s.list = null; s.props = null; draw(); }, { inline: '', title: t('bsddclass.source.tip'), 'data-bsdd-source': '' }),
            source === 'groups' ? sourceSelect(false) : null,
            source === 'text' ? wordField('word', t('bsddclass.word'), 'data-bsdd-word', () => fetchProps()) : null,
            basic.button({ label: t(go), icon: source === 'text' ? 'search' : 'download', size: 'sm', loading: s.busy === 'list' || s.busy.startsWith('props:'), title: t('profile.bsdd.go.hint', { host: bsdd.HOST }), 'data-bsdd-props-go': '', onClick: () => fetchProps() })),
          ifcOnly, trouble('props'),
          s.list && !s.props ? (s.list.items.length ? basic.listKeys(h('div', { class: 'dm-list dm-list-scroll', 'data-bsdd-list': String(s.list.total) }, s.list.items.map((x) => h('button', { type: 'button', class: 'dm-list-item', title: x.description || titled(x), 'data-bsdd-item': x.uri, onclick: () => (s.list.kind === 'groups' ? loadProps(x.uri, titled(x)) : loadOne(x)) },
            h('span', { class: 'dm-list-main' }, h('span', { text: titled(x) }), h('span', { class: 'dm-list-sub', text: x.dictionary || nameOf(x.dictionaryUri) })))))) : h('p', { class: 'dm-help dm-xs', 'data-bsdd-list': '0', text: t(s.list.kind === 'groups' ? 'bsddclass.groups.none' : 'bsddclass.none') })) : null,
          ...(s.props && target ? propsList(target) : []),
          ...others.map(([key, m]) => h('div', { class: 'dm-row', 'data-bsdd-chosen': key.split('\u0000').slice(1).join('.') }, h('span', { class: 'dm-grow dm-small', text: `${key.split('\u0000').slice(1).join('.')} = ${m.value || '–'} (${(targetOf(m.target) || { label: '' }).label})` }),
            basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('element.edit.prop.remove'), 'aria-label': t('element.edit.prop.remove'), 'data-bsdd-chosen-remove': '', onClick: () => { s.marks.delete(key); draw(); } })))));
      }
      function draw() { drawClass(); drawProps(); }
      propsEl.addEventListener('toggle', () => { if (propsEl.open && !s.open) { s.open = true; start(); draw(); } });

      // -- the steps
      const given = () => !!(s.picks.size || s.systems.size || s.marks.size);
      /** The steps of what was chosen, or what is wrong with a value. @returns {{steps: Array<{tool: string, args: any}>, error?: string}} */
      function steps() {
        const out = []; const rows = [];
        const taken = new Set(Array.from(s.picks.values()).map((p) => p.facts.uri));
        for (const d of s.systems.values()) if (!taken.has(d.uri)) out.push({ tool: 'add_classification', args: rules.systemArgs(d) });
        const target = classTarget();
        for (const pick of s.picks.values()) {
          const args = rules.classArgs(pick.own, pick.facts, pick.parents); const ids = [];
          for (const g of target ? target.groups : []) { if (g.target.ids) ids.push(...g.target.ids); else out.push({ tool: 'set_classification', args: Object.assign({}, g.target, args) }); }
          for (let i = 0; i < ids.length; i += catalogue.LIMITS.max_ids) out.push({ tool: 'set_classification', args: Object.assign({ ids: ids.slice(i, i + catalogue.LIMITS.max_ids) }, args) });
        }
        for (const m of s.marks.values()) {
          const on = targets().find((x) => x.value === m.target);
          const plans = on ? plansOf(on, m.p).filter((x) => !x.plan.why) : [];
          for (const { g, plan } of plans) {
            const has = s.overwrite ? [] : g.current(plan.pset, plan.name);
            if (has.length && (!g.target.ids || g.target.ids.length === 1)) continue;
            if (!m.value.trim()) return { steps: [], error: t('bsddclass.err.value', { name: plan.name }) };
            const got = rules.valueOf(m.p, plan.field, m.value, plans[0].plan.field);
            if (got.error) return { steps: [], error: errorOf(m.p, got.error) };
            const free = g.target.ids ? { ids: g.target.ids.filter((id) => !has.some((x) => x.id === id)) } : g.target;
            if (!free.ids || free.ids.length) rows.push({ target: free, plan, value: got.value });
          }
        }
        return { steps: out.concat(rules.propertySteps(rows, catalogue.LIMITS.max_ids)) };
      }
      draw();
      return { classEl, propsEl, state: s, start, draw, given, steps, search, take, fetchProps };
    }
    return { create };
  });
})();
