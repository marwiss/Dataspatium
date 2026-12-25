// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Grundkartan före planarbetet (data/base-map-check) in Kontrollera, on map layers and on a table with geometry: what a base
 * map must hold before a Swedish detailed plan is drawn on it. The map is read on the person's press; which attributes tell the
 * uncertainty, the method and the date is guessed and can be changed, as can the two limits, and which layers or objects are important
 * for the provisions is the person's to say. The choices are kept per dataset. A finding lists its objects, each opening in Bearbeta.
 * The findings go on as a report in Word, or as issues to whoever made the map (docgen/base-map-report, P-1136). A DXF drawing is
 * checked as it is; what it cannot tell has no choices.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/base-map-card', ['ui/base', 'ui/basic', 'ui/collapsible', 'data/base-map-check', 'docgen/base-map-report', 'ui/share/defect-send', 'analysis/clash', 'platform/tier', 'platform/storage/idb', 'ui/consent-way'], (base, basic, _collapsible, checker, report, sending, clash, tier, idb, consentWay) => {
    const { h, t, i18n, replace } = base;
    const SETTING = 'basemapcheck';
    /** The datasets whose choices are kept, the latest last. */
    const KEPT = 40;
    const STATUS = { fail: 'error', warn: 'warn', info: 'accent', ok: 'ok' };
    /** The map read last: the card is drawn anew with the mode, and the map is there again. @type {{key: string, map: any, settings: any}|null} */
    let last = null;
    /** The reading under way: a card drawn anew meanwhile waits for the same one. @type {{key: string, done: Promise<void>}|null} */
    let going = null;

    /** @param {any} ctx shell context @param {any} ds the chosen dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}} */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'base-map', hidden: '' });
      const key = `${ds.id}|${ds.updatedAt}`;
      const s = { map: /** @type {any} */ (null), settings: /** @type {any} */ (null), found: /** @type {any[]} */ ([]), open: /** @type {Set<string>} */ (new Set()), busy: false, out: '', error: '' };
      const again = () => { s.found = checker.check(s.map, s.settings); draw(); };
      const keep = async () => {
        try {
          await idb.changeSetting(SETTING, {}, (was) => Object.fromEntries(Object.entries(was || {}).filter(([id]) => id !== ds.id).slice(1 - KEPT).concat([[ds.id, s.settings]])));
        } catch (err) { D.log('base-map', err); }
      };
      const change = (fn) => (v) => { fn(v); s.open.clear(); keep(); again(); };
      async function run() {
        if (s.busy) return; s.busy = true; s.error = ''; draw();
        const mine = !going || going.key !== key;
        if (mine) { const started = { key, done: read() }; going = started; const over = () => { if (going === started) going = null; }; started.done.then(over, over); }
        try {
          await /** @type {any} */ (going).done; const got = /** @type {any} */ (last); s.map = got.map; s.settings = got.settings; s.found = checker.check(s.map, s.settings);
          const bad = s.found.flatMap((x) => x.findings).filter((f) => f.status === 'fail' || f.status === 'warn').length;
          if (mine) shell.log(t('basemapcheck.done', { name: ds.name, n: bad }), bad ? 'warn' : 'ok');
        } catch (err) { s.error = String((err && err.message) || err); if (mine) shell.log(s.error, 'error'); }
        s.busy = false; draw();
      }
      /** The map read, with the choices kept for it. */
      async function read() {
        const map = await checker.read(ds); const own = (await idb.getSetting(SETTING, null) || {})[ds.id];
        const settings = checker.settings(map);
        // A choice about an attribute or a layer that the map no longer has is the guess again.
        // A unit kept before the app told how it got it was a guess, and is not taken over (J146).
        if (own) for (const [k, v] of Object.entries(own)) if (k === 'unit' && own.unitBy === undefined) continue; else if (!['uncertainty', 'heightUncertainty', 'method', 'date', 'flag'].includes(k) || !v || map.names.includes(v)) settings[k] = v;
        settings.important = settings.important.filter((x) => map.layers.some((l) => l.key === x));
        last = { key, map, settings };
      }
      const words = report.say;
      const show = (o) => { store.set(Object.assign({ selectedId: ds.id }, s.map.layered ? { openLayerObject: { datasetId: ds.id, lager: o.layer, objektid: o.id } } : { openRow: { datasetId: ds.id, rowid: Number(o.id) } })); shell.activate('bearbeta'); };
      /** What is taken along, one at a time, with what went wrong said in the card. @param {string} what @param {() => Promise<void>} fn */
      const take = async (what, fn) => { if (s.out) return; s.out = what; s.error = ''; draw(); try { await fn(); } catch (err) { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); } s.out = ''; draw(); };
      const saveReport = () => take('report', async () => {
        const blob = await report.toDocx({ name: ds.name, map: s.map, settings: s.settings, found: s.found }); const files = D.require('platform/files'); const name = files.safeName(t('basemapcheck.report.heading', { name: ds.name }), 'docx');
        files.download(blob, name); shell.log(t('basemapcheck.report.saved', { name }), 'ok');
      });
      /** The findings chosen as issues, through the review, to a file or to the map's project on its server. */
      const sendIssues = () => take('issues', async () => {
        const list = report.toSee(s.found); const to = await sending.projectOf(ds);
        const asked = await sending.ask(ctx, to, { title: t('basemapcheck.issues'), help: t('basemapcheck.issues.help'), mark: 'basemap', rows: list.map(({ f }) => ({ key: f.key, label: words(f), on: f.status === 'fail' })) });
        if (!asked) return;
        const chosen = list.filter((_x, i) => asked.taken[i]); if (!chosen.length) { ui.toast.show(t('defects.send.empty'), { kind: 'info' }); return; }
        const server = asked.how === 'server' && to;
        const review = await D.ensure(['share'], () => D.require('ui/share/review')); const issues = await report.issuesOf(ds, chosen, s.map);
        const said = (text) => { shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' }); };
        if (!server) {
          const saved = await review.saveBcf(ctx, { project: ds.name, file: t('basemapcheck.report.heading', { name: ds.name }), issues, build: (author, given) => clash.issuesFile(given, sending.fileOptions(ds, t('basemapcheck.label'), author)) });
          if (saved) said(t('basemapcheck.issues.saved', { n: saved.given.length, name: saved.name })); return;
        }
        const made = await review.issues(ctx, issues, sending.goal(to)); if (!made) return;
        const { sent, known } = await clash.sendIssues(to.opencde, to.connector, to.cde.projectId, made, async (x) => x, await sending.serverOptions(ctx, ds, to, asked));
        said(t('clash.send.done', { n: i18n.formatNumber(sent), project: to.name })); if (known) shell.log(t('defects.send.known', { n: known, project: to.name }), 'info');
      });
      function line(f) {
        const open = s.open.has(f.key); const where = report.layersOf(f, s.map);
        return h('li', { class: 'dm-stack-xs', 'data-basemap-finding': f.key, 'data-basemap-status': f.status, 'data-basemap-n': String(f.count) },
          h('div', { class: 'dm-row' }, h('dm-badge', { kind: STATUS[f.status], text: t('kindcheck.status.' + f.status) }), h('span', { class: 'dm-small dm-grow' }, words(f), where ? h('span', { class: 'dm-help dm-xs', 'data-basemap-layers': '', text: ' ' + where }) : null),
            f.count ? ui.button({ label: t(open ? 'basemapcheck.objects.hide' : 'basemapcheck.objects'), size: 'sm', variant: 'ghost', icon: open ? 'chevron-up' : 'chevron-down', title: t('basemapcheck.objects.tip'), 'aria-expanded': String(open), 'data-basemap-objects': f.key,
              onClick: () => { if (open) s.open.delete(f.key); else s.open.add(f.key); draw(); } }) : null),
          open ? h('ul', { class: 'dm-stack-xs' }, f.objects.map((o) => h('li', null, h('button', { type: 'button', class: 'dm-plan-provision', title: t('kindcheck.open.hint'), 'data-basemap-object': o.id, onclick: () => show(o) }, h('span', { class: 'dm-plan-provision-text', text: o.label })))),
            f.count > f.objects.length ? h('li', { class: 'dm-help dm-small', text: t('plan.select.more', { n: f.count - f.objects.length }) }) : null) : null);
      }
      function choices() {
        const c = s.settings; const attrs = [{ value: '', label: t('basemapcheck.attr.none') }].concat(s.map.names.map((n) => ({ value: n, label: n })));
        const attr = (k) => basic.select(t('basemapcheck.attr.' + k), attrs, c[k], change((v) => { c[k] = v; if (k === 'uncertainty' && c.unitBy !== 'person') Object.assign(c, checker.unitOf(s.map, v || c.heightUncertainty)); }), { title: t(`basemapcheck.attr.${k}.tip`), 'data-basemap-attr': k });
        const limit = (k) => { const i = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '0.01', label: t('basemapcheck.limit.' + k), title: t(`basemapcheck.limit.${k}.tip`), 'data-basemap-limit': k })); i.value = String(c[k]); i.addEventListener('change', () => { const v = Number(String(i.value).replace(',', '.')); if (v > 0) change(() => { c[k] = v; })(v); else i.value = String(c[k]); }); return i; };
        const layer = (l) => { const sw = /** @type {any} */ (h('dm-switch', { label: l.title, 'data-basemap-important': l.key })); sw.checked = c.important.includes(l.key); sw.addEventListener('change', () => change(() => { c.important = sw.checked ? c.important.concat(l.key) : c.important.filter((x) => x !== l.key); })(null)); return sw; };
        const heightSystem = basic.select(t('basemapcheck.height'), checker.HEIGHTS.map((v) => ({ value: v, label: v.startsWith('RH') ? v : t('basemapcheck.height.' + (v || 'unknown')) })), c.height, change((v) => { c.height = v; }), { title: t('basemapcheck.height.tip'), 'data-basemap-height': '' });
        // A drawing holds nothing of each object to choose among.
        if (s.map.drawing) return [h('div', { class: 'dm-field-grid' }, heightSystem)];
        const highest = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '0.01', label: t('basemapcheck.limit.highest'), placeholder: t('basemapcheck.limit.none'), title: t('basemapcheck.limit.highest.tip'), 'data-basemap-limit': 'highest' })); highest.value = c.highest ? String(c.highest) : '';
        highest.addEventListener('change', () => { const v = Number(String(highest.value).replace(',', '.')); change(() => { c.highest = v > 0 ? v : null; })(null); });
        return [h('div', { class: 'dm-field-grid' }, attr('uncertainty'), basic.select(t('basemapcheck.unit'), (c.unit ? [] : [{ value: '', label: t('basemapcheck.unit.unknown') }]).concat(Object.keys(checker.UNITS).map((u) => ({ value: u, label: u }))), c.unit, change((v) => { c.unit = v; c.unitBy = v ? 'person' : ''; }), { title: t('basemapcheck.unit.tip'), 'data-basemap-unit': '' }), attr('method'), attr('date'),
          heightSystem, limit('general'), limit('special'), attr('heightUncertainty'), highest),
        h('dm-collapsible', { heading: t('basemapcheck.important'), 'data-basemap-importants': String(c.important.length) }, h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('basemapcheck.important.help') }),
          s.map.layers.length > 1 ? h('div', { class: 'dm-field-grid' }, s.map.layers.map(layer)) : null, attr('flag')))];
      }
      function draw() {
        const unfolded = !!(el.querySelector('[data-basemap-importants]') && /** @type {any} */ (el.querySelector('[data-basemap-importants]')).open);
        replace(el, h('h3', { text: t('basemapcheck.title') }), h('p', { class: 'dm-help', text: t('basemapcheck.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('basemapcheck.run'), icon: 'map', size: 'sm', loading: s.busy, title: t('basemapcheck.run.tip'), 'data-basemap-run': '', onClick: run }),
            s.map && !s.busy ? ui.button({ label: t('basemapcheck.report'), icon: 'file-text', size: 'sm', loading: s.out === 'report', title: t('basemapcheck.report.tip'), 'data-basemap-report': '', onClick: saveReport }) : null,
            s.map && !s.busy && tier.shows('cde.bcf', { server: ds.source && ds.source.cde ? ds.source.cde.connectorId : '' }) && report.toSee(s.found).length ? ui.button({ label: t('basemapcheck.issues'), icon: 'message-square', size: 'sm', loading: s.out === 'issues', title: t('basemapcheck.issues.tip'), 'data-basemap-issues': '', onClick: sendIssues }) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-basemap-error': '', text: s.error }) : null, consentWay.button(s.error, run),
          s.map && s.settings ? [choices(), s.found.map((sec) => h('section', { class: 'dm-stack-xs', 'data-basemap-section': sec.id }, h('h4', { text: t('basemapcheck.section.' + sec.id) }), h('ul', { class: 'dm-stack-xs' }, sec.findings.map(line))))] : null);
        const fold = /** @type {any} */ (el.querySelector('[data-basemap-importants]')); if (fold && unfolded) fold.open = true;
      }
      if (last && last.key === key) { s.map = last.map; s.settings = last.settings; s.found = checker.check(s.map, s.settings); }
      checker.fits(ds).then((yes) => { if (!yes) return; el.removeAttribute('hidden'); draw(); if (going && going.key === key) void run(); }, (err) => D.log('base-map', err));
      return { el, state: s, run };
    }
    return { create, SETTING };
  });
})();
