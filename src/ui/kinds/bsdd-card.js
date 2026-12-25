// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card bSDD in Kontrollera for an IFC model: *Pröva mot bSDD* looks the model's classes up and tries what carries them
 * (data/bsdd-check, P-499), and *Gör en IDS av bSDD* searches bSDD's classes, takes the chosen ones with their properties and makes an
 * IDS file of them among the datasets (data/bsdd-ids, P-393). bSDD is asked only on a press, after the consent for its host.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /* loaded only: ui/collapsible */
  D.define('ui/kinds/bsdd-card', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/collapsible', 'ui/kinds/check-memory', 'ui/consent-way'], (base, basic, overlays, _collapsible, memory, consentWay) => {
    const { h, t, i18n, replace } = base;
    const SHOWN = 5;
    const STATE = { ok: 'ok', name: 'accent', inactive: 'warn', missing: 'error', noaddress: null };
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /** What the card needs is loaded on the first press. */
    const ready = (fn) => D.ensure(['ai-tools'], fn);
    const words = (err) => String((err && err.message) || err);

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui, shell, store } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'bsdd' });
      const s = { busy: '', error: '', progress: '', result: /** @type {any} */ (null), dicts: /** @type {any[]|null} */ (null), chosen: /** @type {Record<string, string>} */ ({}), stop: /** @type {AbortController|null} */ (null) };
      const doing = async (what, fn) => {
        if (s.busy) return;
        s.busy = what; s.error = ''; s.progress = ''; s.again = () => doing(what, fn); draw();
        try { await ready(fn); } catch (err) { if (!err || err.name !== 'AbortError') s.error = words(err); }
        s.busy = ''; s.stop = null; draw();
      };
      /** What was looked up and what was not: classes without an answer, dictionaries without an address and those past the most (G499). */
      const triedOf = (r) => ({ tried: r.classes.filter((c) => c.state !== 'noaddress').length, left: (r.untried || 0) + (r.unread || []).length + (r.more || 0) });
      const badOf = (r) => r.findings.length + r.classes.filter((c) => c.state === 'missing' || c.state === 'inactive').length;
      const run = () => doing('run', async () => {
        s.result = null; s.stop = new AbortController();
        s.result = await D.require('data/bsdd-check').run(ds.id, { dictionaries: s.chosen, signal: s.stop.signal, onProgress: (n, all) => { s.progress = t('bsddcheck.progress', { n: fmt(n + 1), all: fmt(all) }); draw(); } });
        const bad = badOf(s.result);
        shell.log(t('bsddcheck.done', { name: ds.name, n: bad }), bad ? 'warn' : 'ok');
        memo.keep();
      });
      const list = () => doing('list', async () => { s.dicts = (await D.require('api/bsdd').dictionaries()).sort((a, b) => a.name.localeCompare(b.name)); });
      const save = () => doing('save', async () => {
        const table = D.require('data/bsdd-check').tableOf(s.result);
        const meta = await D.require('data/datasets').create({ name: t('bsddcheck.table', { name: ds.name }), columns: table.columns, rows: table.rows, source: { kind: 'derived', from: [ds.id] } });
        ui.toast.show(t('bsddcheck.saved', { name: meta.name }), { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
      });
      const mark = (kind) => doing('mark', async () => {
        const guids = Array.from(new Set(s.result.findings.filter((f) => f.kind === kind && f.guid).map((f) => f.guid)));
        const made = await D.require('data/selection').setFromWhere(ds.id, 'guid in (select value from json_each(?))', [JSON.stringify(guids)], t('bsddcheck.kind.' + kind));
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        D.require('data/open-in').open({ store, shell }, ds.id);
      });

      function classLine(c) {
        return h('li', { class: 'dm-row-wrap', 'data-bsdd-class': c.code || c.name, 'data-bsdd-state': c.state },
          h('dm-badge', { text: t('bsddcheck.state.' + c.state), kind: STATE[c.state] || null }),
          h('span', { class: 'dm-small dm-grow', text: [[c.code, c.name].filter(Boolean).join(' '), c.system, c.state === 'name' ? t('bsddcheck.bsdd', { name: c.bsdd }) : ''].filter(Boolean).join(' · ') }));
      }
      function findings(kind) {
        const all = s.result.findings.filter((f) => f.kind === kind);
        if (!all.length) return null;
        return h('div', { class: 'dm-stack-xs', 'data-bsdd-findings': kind, 'data-bsdd-count': String(all.length) },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('bsddcheck.kind.' + kind) }), h('dm-badge', { text: fmt(all.length), kind: 'warn' })),
          h('ul', { class: 'dm-stack-xs' }, all.slice(0, SHOWN).map((f) => h('li', { class: 'dm-small', text: [f.typ, f.namn || f.guid, `${f.code}: ${f.asks}`, f.why].filter(Boolean).join(' · ') }))),
          all.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(all.length - SHOWN) }) }) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('modelhealth.mark'), icon: 'scan-line', size: 'sm', title: t('modelhealth.mark.hint'), 'data-bsdd-mark': kind, onClick: () => mark(kind) })));
      }
      /** The systems without an address, each with the dictionary the person says it is. */
      function unread(r) {
        const names = Array.from(new Set(r.unread.concat(Object.keys(s.chosen))));
        if (!names.length) return null;
        return h('div', { class: 'dm-stack-xs', 'data-bsdd-unread': String(r.unread.length) },
          h('p', { class: 'dm-help dm-small', text: t('bsddcheck.unread', { list: names.join(', ') }) }),
          s.dicts ? h('div', { class: 'dm-row-wrap' }, names.map((n) => basic.select(n, [{ value: '', label: t('bsddcheck.dictionary.none') }].concat(/** @type {any[]} */ (s.dicts).map((d) => ({ value: d.uri, label: [d.name, d.version].filter(Boolean).join(' ') }))), s.chosen[n] || '', (v) => { if (v) s.chosen[n] = v; else delete s.chosen[n]; })))
            : h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('profile.bsdd.list'), icon: 'book-open', size: 'sm', loading: s.busy === 'list', title: t('profile.bsdd.list.hint'), 'data-bsdd-list': '', onClick: list })));
      }
      function resultPart(r) {
        const odd = r.classes.filter((c) => c.state !== 'ok' && c.state !== 'noaddress');
        return h('div', { class: 'dm-stack-sm', 'data-bsdd-result': String(r.findings.length) },
          r.classes.length ? h('p', { class: 'dm-help dm-small', 'data-bsdd-summary': '', text: t('bsddcheck.summary', { classes: fmt(r.classes.filter((c) => c.state !== 'noaddress').length), elements: fmt(r.elements), tried: fmt(r.tried) }) })
            : h('p', { class: 'dm-help dm-small', 'data-bsdd-none': '', text: t('bsddcheck.none') }),
          odd.length ? h('ul', { class: 'dm-stack-xs' }, odd.slice(0, 20).map(classLine)) : null,
          ['entity', 'value', 'missing'].map(findings),
          r.classes.some((c) => c.state !== 'noaddress') && !odd.length && !r.findings.length ? h('p', null, h('dm-badge', { kind: 'ok', text: t('bsddcheck.fine') })) : null,
          r.untried ? h('p', { class: 'dm-help dm-xs', text: t('bsddcheck.untried', { n: r.untried }) }) : null,
          r.more ? h('p', { class: 'dm-help dm-xs', text: t('bsddcheck.more', { n: fmt(r.more) }) }) : null,
          unread(r),
          odd.length || r.findings.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('bsddcheck.save'), icon: 'table', size: 'sm', loading: s.busy === 'save', title: t('bsddcheck.save.hint'), 'data-bsdd-save': '', onClick: save })) : null);
      }
      function draw() {
        replace(el,
          h('h3', { text: t('bsddcheck.title') }),
          h('p', { class: 'dm-help', text: t('bsddcheck.help') }),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('bsddcheck.run'), icon: 'book-open', size: 'sm', loading: s.busy === 'run', title: t('bsddcheck.run.hint'), 'data-bsdd-run': '', onClick: run }),
            s.stop ? ui.button({ title: t('tip.stop'), label: t('common.cancel'), icon: 'octagon-x', size: 'sm', variant: 'ghost', onClick: () => { if (s.stop) s.stop.abort(); } }) : null,
            ui.button({ label: t('bsddids.open'), icon: 'list-checks', size: 'sm', variant: 'ghost', title: t('bsddids.open.hint'), 'data-bsdd-ids': '', onClick: () => idsDialog(ctx) })),
          s.busy === 'run' && s.progress ? h('p', { class: 'dm-help dm-small', role: 'status', text: s.progress }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-bsdd-error': '', text: s.error }) : null, consentWay.button(s.error, () => s.again()),
          s.result ? resultPart(s.result) : null);
      }
      draw();
      const memo = memory.of(el, ds, 'bsdd', { run, get: () => s.result, error: () => s.error, found: (r) => memory.counted(badOf(r), triedOf(r)), set: (r) => { if (!s.busy) { s.result = r; draw(); } } });
      return el;
    }

    /**
     * The dialog where classes of bSDD become an IDS file: a search, the classes taken with their properties ticked, the form and the
     * title. The file becomes a dataset of the kind IDS.
     * @param {any} ctx @param {{dictionaries?: Array<{uri: string, name: string}>}} [options] the dictionaries searched, all without
     * @returns {Promise<any>} the dataset made, or null
     */
    async function idsDialog(ctx, options = {}) {
      const s = { query: '', busy: '', error: '', found: /** @type {any[]|null} */ (null), taken: /** @type {Array<{cls: any, on: Set<number>}>} */ ([]), form: 'ifc', title: t('bsddids.title.default') };
      const body = h('div', { class: 'dm-stack-sm', 'data-bsdd-ids-dialog': '' });
      const doing = async (what, fn) => { if (s.busy) return; s.busy = what; s.error = ''; draw(); try { await ready(fn); } catch (err) { s.error = words(err); } s.busy = ''; draw(); };
      const search = () => doing('search', async () => { if (s.query.trim()) s.found = await D.require('api/bsdd').search(s.query, { dictionaries: (options.dictionaries || []).map((d) => d.uri), limit: 20 }); });
      const take = (c) => doing('take:' + c.uri, async () => {
        if (s.taken.some((x) => x.cls.uri === c.uri)) return;
        const cls = await D.require('api/bsdd').classOf(c.uri);
        if (!cls.dictionary) cls.dictionary = c.dictionary;
        // What the class asks for, else all of it when it is little.
        const asked = cls.properties.map((p, i) => (p.required ? i : -1)).filter((i) => i >= 0);
        s.taken.push({ cls, on: new Set(asked.length ? asked : cls.properties.length <= 12 ? cls.properties.keys() : []) });
      });
      const button = (o) => basic.button(Object.assign({ size: 'sm' }, o));
      function takenPart(x) {
        const count = t('bsddids.properties', { n: fmt(x.on.size), all: fmt(x.cls.properties.length) });
        const box = /** @type {any} */ (h('dm-collapsible', { heading: [x.cls.code, x.cls.name].filter((v, i, l) => v && l.indexOf(v) === i).join(' '), count, closed: '', 'data-bsdd-taken': x.cls.uri },
          h('div', { class: 'dm-stack-xs' },
            x.cls.ifc.length ? h('p', { class: 'dm-help dm-xs', text: t('bsddids.ifc', { list: x.cls.ifc.join(', ') }) }) : null,
            x.cls.properties.map((p, i) => {
              const sw = /** @type {any} */ (h('dm-switch', { label: [p.propertySet, p.name].filter(Boolean).join('.'), 'data-bsdd-property': p.name }));
              sw.checked = x.on.has(i);
              sw.addEventListener('change', () => { if (sw.checked) x.on.add(i); else x.on.delete(i); box.setAttribute('count', t('bsddids.properties', { n: fmt(x.on.size), all: fmt(x.cls.properties.length) })); });
              return sw;
            }),
            h('div', { class: 'dm-row-wrap' }, button({ label: t('bsddids.drop'), icon: 'x', variant: 'ghost', onClick: () => { s.taken = s.taken.filter((y) => y !== x); draw(); } })))));
        return box;
      }
      function draw() {
        const q = /** @type {any} */ (h('dm-input', { label: t('profile.bsdd.search'), placeholder: t('profile.bsdd.placeholder'), 'data-bsdd-query': '' }));
        q.value = s.query;
        q.addEventListener('input', () => { s.query = q.value; });
        q.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') { e.preventDefault(); search(); } });
        const title = /** @type {any} */ (h('dm-input', { label: t('bsddids.name'), 'data-bsdd-title': '' }));
        title.value = s.title;
        title.addEventListener('input', () => { s.title = title.value; });
        replace(body,
          h('p', { class: 'dm-help dm-small', text: t('bsddids.help') }),
          h('div', { class: 'dm-row-wrap' }, q, button({ label: t('profile.bsdd.go'), icon: 'search', loading: s.busy === 'search', title: t('profile.bsdd.go.hint', { host: 'bsdd.buildingsmart.org' }), 'data-bsdd-search': '', onClick: search })),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-bsdd-ids-error': '', text: s.error }) : null, consentWay.button(s.error, () => s.again()),
          s.found ? s.found.length ? h('ul', { class: 'dm-stack-xs dm-fill', 'data-bsdd-found': String(s.found.length) }, s.found.map((c) => h('li', { class: 'dm-row-wrap' },
            h('span', { class: 'dm-grow dm-small' }, h('strong', { text: c.name }), h('span', { class: 'dm-help', text: ' ' + [c.code, c.dictionary].filter(Boolean).join(' · ') })),
            button({ label: t('bsddids.take'), icon: 'plus', loading: s.busy === 'take:' + c.uri, disabled: s.taken.some((x) => x.cls.uri === c.uri), 'data-bsdd-take': c.uri, onClick: () => take(c) }))))
            : h('p', { class: 'dm-help dm-small', text: t('profile.bsdd.noresults') }) : null,
          s.taken.length ? h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('bsddids.taken', { n: s.taken.length }) }), s.taken.map(takenPart),
            basic.select(t('bsddids.form'), ['ifc', 'class'].map((f) => ({ value: f, label: t('bsddids.form.' + f) })), s.form, (v) => { s.form = v; }), title) : null);
      }
      draw();
      for (;;) {
        const ok = await overlays.dialog.open({ title: t('bsddids.title'), body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('bsddids.make'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return null;
        try {
          const made = await ready(async () => {
            const out = D.require('data/bsdd-ids').make({ title: s.title.trim() || t('bsddids.title.default'), form: s.form, classes: s.taken.map((x) => ({ cls: x.cls, properties: x.cls.properties.filter((_, i) => x.on.has(i)) })) }, await D.require('data/ids-lint').tables());
            if (!out.xml) throw new Error(t(s.taken.length ? 'bsddids.err.nothing' : 'bsddids.err.none'));
            const title = s.title.trim() || t('bsddids.title.default');
            const meta = await D.require('io/import').run(new File([out.xml], title.replace(/[\\/:*?"<>|]+/g, '-') + '.ids', { type: 'application/xml' }), { format: 'ids' }, null, title);
            return { meta, out };
          });
          for (const n of made.out.notes) ctx.shell.log(t('bsddids.note.' + n.note, { class: n.class, property: n.property || '' }), 'warn');
          const kinds = new Set(made.out.notes.map((n) => n.note));
          overlays.toast.show(t('bsddids.done', { name: made.meta.name, n: made.out.specifications }) + (kinds.size ? ' ' + t('bsddids.done.notes') : ''), { kind: kinds.size ? 'info' : 'ok', action: { label: t('kontrollera.ids.show'), onClick: () => { ctx.store.set({ selectedId: made.meta.id }); ctx.shell.activate('kontrollera'); } } });
          return made.meta;
        } catch (err) { s.error = words(err); draw(); }
      }
    }
    return { card, idsDialog };
  });
})();
