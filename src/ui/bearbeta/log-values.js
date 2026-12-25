// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Beräknade värden (P-2010), a section of Loggbok in Bearbeta: the U-values, the energy performance number, the climate impact by stage and the share that is kept
 * (analysis/logbook-values), counted when the person asks, with their methods and what they could not count. *Spara värdena* enters them in the diary with the
 * numbers in a file, and two occasions are compared, value by value, where method and unit agree.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-values', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'data/log-files'], (base, basic, overlays, opForm, logFiles) => {
    const { h, t, i18n, replace } = base; const NOW = 'now';
    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[]}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), saved: /** @type {any[]|null} */ (null), now: /** @type {any} */ (null), was: '', to: '', busy: '', error: '' }; const el = h('div', { class: 'dm-stack-sm', 'data-log-values': '' }); let turn = 0;
      const part = () => D.require('analysis/logbook-values'); const id = () => (options.datasetId ? options.datasetId() : ''); const can = () => !!options.addAll && !!s.read && !s.read.old; const message = (/** @type {any} */ err) => String((err && err.message) || err);
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.saved = null; s.now = null; s.error = ''; s.busy = ''; render();
        try { const list = await D.ensure(['analysera'], () => part().saved(read, id())); if (my !== turn || s.gone) return; s.saved = list; choose(); } catch (err) { if (my !== turn) return; s.saved = []; s.error = message(err); }
        render();
      }
      /** The occasions with their numbers, that of now first. */
      const occasions = () => (s.now ? [{ key: NOW, label: t('logbook.values.now'), x: s.now }] : []).concat((s.saved || []).filter((x) => x.occasion).map((x) => ({ key: x.guid, label: [x.day, x.occasion.model.version].filter(Boolean).join(', '), x: x.occasion })));
      /** The two latest are held against each other until the person chooses others. */
      function choose() { const list = occasions(); const has = (/** @type {string} */ k) => list.some((x) => x.key === k); if (!has(s.to)) s.to = list[0] ? list[0].key : ''; if (!has(s.was) || s.was === s.to) { const other = list.find((x) => x.key !== s.to); s.was = other ? other.key : ''; } }
      async function count() {
        if (s.busy) return; const my = turn; s.busy = 'count'; s.error = ''; render();
        try { const got = await D.ensure(['analysera'], () => part().compute(id())); if (my !== turn || s.gone) return; s.now = got; s.to = NOW; choose(); if (got.failed.length) s.error = t('logbook.values.failed', { what: i18n.listOf(got.failed, 4) }); } catch (err) { if (my !== turn) return; s.error = message(err); }
        s.busy = ''; render();
      }
      /** @returns {Promise<boolean>} */
      async function save() {
        if (s.busy || !s.now) return false; s.busy = 'save'; s.error = ''; render();
        try {
          const { steps, bytesOf, buildingOf } = part(); const building = await buildingOf(id()); const ops = options.ops ? options.ops() : []; steps(s.read, ops, s.now, building, null); const name = `${t('logbook.values.title')} ${s.now.day}.json`;
          s.error = await logFiles.within(id(), [{ name, type: 'application/json', bytes: bytesOf(s.now) }], async ([kept]) => { const out = options.addAll ? await options.addAll(steps(s.read, ops, s.now, building, { name, sum: kept.sum })) : null; return !out || out.refused ? (out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps')) : ''; });
        } catch (err) { s.error = message(err); }
        s.busy = ''; if (!s.gone) render(); if (!s.error) overlays.toast.show(t('logbook.values.saved'), { kind: 'ok' }); return !s.error;
      }
      const table = (/** @type {string} */ key, /** @type {string[]} */ heads, /** @type {any[]} */ rows) => h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', ['data-log-values-' + key]: String(rows.length) }, h('thead', null, h('tr', null, heads.map((k) => h('th', { scope: 'col', text: t('logbook.values.col.' + k) })))), h('tbody', null, rows)));
      const cell = (/** @type {any} */ v) => h('td', { 'data-tip': v ? [v.basis, part().lackText(v)].filter(Boolean).join(' ') : null }, part().valueText(v), v && v.unknown && v.value !== null ? h('span', { class: 'dm-muted', text: ' *' }) : null);
      function shown() {
        const list = occasions(); const at = list.find((x) => x.key === s.to); if (!at) return [h('p', { class: 'dm-help dm-small', 'data-log-values-none': '', text: t('logbook.values.none') })]; const was = list.find((x) => x.key === s.was); const { nameOf, valueText, lackText, compare } = part();
        const pick = (/** @type {'was'|'to'} */ k) => basic.select(t('logbook.values.' + k), (k === 'was' ? [{ value: '', label: t('logbook.values.was.none') }] : []).concat(list.map((x) => ({ value: x.key, label: x.label }))), s[k], (/** @type {string} */ v) => { s[k] = v; render(); }, { inline: '', title: t(`logbook.values.${k}.tip`), ['data-log-values-pick-' + k]: '' });
        const head = list.length > 1 ? h('div', { class: 'dm-row-wrap' }, pick('to'), pick('was')) : h('p', { class: 'dm-small', text: at.label });
        if (!at.x.values.length) return [head, h('p', { class: 'dm-help dm-small', 'data-log-values-empty': '', text: t('logbook.values.empty') })];
        if (!was || was === at) return [head, table('rows', ['name', 'value', 'lacks', 'basis'], at.x.values.map((/** @type {any} */ v) => h('tr', { 'data-log-values-row': v.id }, h('td', { text: nameOf(v.id) }), h('td', { text: valueText(v) }), h('td', { text: lackText(v) }), h('td', { text: v.basis }))))];
        const rows = compare(was.x, at.x); const change = (/** @type {any} */ r) => (r.why ? t('logbook.values.why.' + r.why) : `${r.change > 0 ? '+' : ''}${i18n.formatNumber(r.change, { maximumFractionDigits: 3 })} ${r.now.unit}`);
        return [head, table('compare', ['name', 'then', 'now', 'change'], rows.map((r) => h('tr', { 'data-log-values-row': r.id, 'data-why': r.why }, h('td', { text: nameOf(r.id) }), cell(r.was), cell(r.now), h('td', { text: change(r) })))), rows.some((r) => [r.was, r.now].some((v) => v && v.unknown && v.value !== null)) ? h('p', { class: 'dm-help dm-small', text: t('logbook.values.star') }) : null];
      }
      function render() {
        if (s.gone) return; if (!s.read) { replace(el); return; } if (!s.saved) { replace(el, h('dm-progress', { indeterminate: true, label: t('logbook.values.loading') })); return; }
        const lost = s.saved.filter((x) => !x.occasion).length; const waits = (options.ops ? options.ops() : []).some((op) => op.tool === 'create_task' && op.identification === part().IDENT);
        replace(el, shown(), lost ? h('p', { class: 'dm-help dm-small', 'data-log-values-lost': String(lost), text: t('logbook.values.lost', { n: lost }) }) : null, waits ? h('p', { class: 'dm-help dm-small', 'data-log-values-waiting': '', text: t('logbook.values.waiting') }) : null, s.busy === 'count' ? h('dm-progress', { indeterminate: true, label: t('logbook.values.counting') }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-values-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('logbook.values.count'), icon: 'play', size: 'sm', loading: s.busy === 'count', title: t('logbook.values.count.tip'), 'data-log-values-count': '', onClick: () => { void count(); } }),
            can() && !waits && s.now && s.now.values.length ? basic.button({ label: t('logbook.values.save'), icon: 'plus', size: 'sm', loading: s.busy === 'save', title: t('logbook.values.save.tip'), 'data-log-values-save': '', onClick: () => { void save(); } }) : null));
      }
      return { el, state: s, show, render, count, save, destroy: () => { s.gone = true; turn++; } };
    }
    return { id: 'values', title: 'logbook.values.title', create };
  });
})();
