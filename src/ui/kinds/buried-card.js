// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Ledningar i mark in Kontrollera (Väg 21), right after Installationernas nät and shown when the model has pipes or cables: their cover, how
 * near they lie each other and how they turn in chambers (analysis/buried-pipes) as a list of checks (ui/kinds/check-list). The limits
 * and where they come from are the person's own; without them nothing is judged, and the depths are there all the same as tables:
 * every pipe with its least cover, and the profiles. Only looks: nothing is changed in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/buried-card', ['ui/base', 'ui/basic', 'ui/kinds/check-list', 'analysis/buried-pipes', 'analysis/tin-checks', 'data/datasets', 'data/alignment'], (base, basic, checkList, buried, tin, datasets, alignment) => {
    const { h, t, i18n } = base;
    const fmt = (v, d = 0) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: d });
    const MOST = 1000;
    /** What a check found, in words, with its place. @param {any} c @param {any} x @returns {string} */
    function detail(c, x) {
      const than = { limit: fmt(x.limit, 3), source: x.source }; const a = x.along;
      const what = c.id === 'L05' ? t('buried.found.turn', Object.assign({ turn: fmt(x.turn, 1), a: x.a, b: x.b }, than))
        : c.id === 'L03' || c.id === 'L04' ? t(x.d < 0 ? 'buried.found.into' : 'buried.found.near', Object.assign({ d: fmt(Math.abs(x.d), 3), to: x.to }, than))
          : t(x.cover < 0 ? 'buried.found.over' : 'buried.found.cover', Object.assign({ d: fmt(Math.abs(x.cover), 2), at: fmt(x.distance, 1) }, than));
      return [what, a ? t(a.name ? 'buried.along' : 'buried.along.unnamed', { station: alignment.stationText(Math.round(a.station * 10) / 10, (v) => i18n.formatNumber(v)), d: fmt(Math.abs(a.offset), 1), side: t(a.offset < 0 ? 'buried.side.right' : 'buried.side.left'), name: a.name }) : '',
        x.at ? t('tincheck.at', { x: fmt(x.at[0], 1), y: fmt(x.at[1], 1), z: fmt(x.at[2], 2) }) : ''].filter(Boolean).join(' · ');
    }

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null without pipes and cables in the model */
    function create(ctx, ds) {
      if (!buried.offered(ds)) return null;
      const { ui, store, shell } = ctx; const s = { limits: /** @type {Record<string, number>} */ ({}), source: '', ground: '' };
      const fields = Object.values(buried.LIMITS).map((key) => {
        const most = key === 'turn' ? 180 : MOST; const el = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', max: String(most), step: key === 'turn' ? '1' : '0.05', label: t('buried.limit.' + key), title: t(`buried.limit.${key}.tip`), 'data-buried-limit': key }));
        const show = () => { el.value = s.limits[key] ? String(s.limits[key]) : ''; };
        el.addEventListener('change', () => { const v = Number(el.value); if (v > 0) s.limits[key] = Math.min(most, v); else delete s.limits[key]; show(); });
        return { el, show };
      });
      const source = /** @type {any} */ (h('dm-input', { label: t('buried.source'), help: t('buried.source.help'), 'data-buried-source': '' }));
      source.addEventListener('change', () => { s.source = String(source.value).trim().slice(0, 200); source.value = s.source; });
      const grounds = () => (tin.offered(ds) ? [{ value: '', label: t('buried.ground.own') }] : [{ value: '', label: t('buried.ground.none') }])
        .concat(store.get().datasets.filter((x) => x.id !== ds.id && !x.trashed && tin.offered(x)).map((x) => ({ value: String(x.id), label: String(x.name || x.id) })));
      const chosen = () => { const list = grounds(); if (!list.some((x) => x.value === s.ground)) s.ground = ''; return basic.select(t('buried.ground'), list, s.ground, (v) => { s.ground = v; }, { title: t('buried.ground.tip'), 'data-buried-ground': '' }); };
      const shown = () => { for (const f of fields) f.show(); source.value = s.source; };

      async function table(made, what) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t(what)}` });
        if (!name) return;
        try {
          const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: t('buried.table.about') });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      const word = (id) => `${t('buried.' + id)} (${id})`;
      const help = (text, at = {}) => h('p', { class: 'dm-help dm-xs', ...at, text });
      /** What stands under the list: the ground counted from, what was not tried and why, and the tables. */
      function note(r) {
        const known = r.pipes.filter((x) => x.least); const least = known.reduce((a, b) => (!a || b.least.cover < a.least.cover ? b : a), null);
        return h('div', { class: 'dm-stack-xs' },
          least ? h('p', { class: 'dm-small', 'data-buried-least': String(least.id), text: t(least.least.cover < 0 ? 'buried.least.over' : 'buried.least', { d: fmt(Math.abs(least.least.cover), 2), name: least.namn || '#' + least.id, at: fmt(least.least.distance, 1) }) }) : null,
          r.terrains ? help(r.ground ? t(r.local ? 'buried.from.local' : r.level === false ? 'buried.from.level' : 'buried.from.mapped', { name: r.groundName }) : t('buried.from.own')) : null,
          r.terrains && r.heights ? h('p', { class: 'dm-warn dm-small', 'data-buried-heights': r.heights.state, text: t('buried.heights.' + r.heights.state, { name: r.groundName, own: r.heights.own, other: r.heights.other }) }) : null,
          r.terrains > 1 ? help(t('buried.grounds.many', { n: fmt(r.terrains) })) : null,
          r.unread.length ? h('div', { class: 'dm-stack-xs', 'data-buried-unread': r.unread.map((u) => `${u.check}:${u.why}`).join(',') }, r.unread.map((u) => h('p', { class: 'dm-small', text: `${word(u.check)}: ${t('buried.unread.' + u.why, { n: u.n || 0, m: fmt(u.m, 1), names: u.names || '' })}` }))) : null,
          r.together ? help(t('buried.together', { n: fmt(r.together) }), { 'data-buried-together': String(r.together) }) : null,
          r.pipes.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('buried.table'), icon: 'table', size: 'sm', title: t('buried.table.tip'), 'data-buried-table': '', onClick: () => table(buried.tableOf(r), 'buried.title') }),
            known.length ? ui.button({ label: t('buried.profile'), icon: 'table', size: 'sm', title: t('buried.profile.tip'), 'data-buried-profile': '', onClick: () => table(buried.profileOf(r), 'buried.profile.name') }) : null,
            r.pipes.some((x) => x.profile && x.profile.length > 1) ? ui.button({ label: t('longprofile.show'), icon: 'chart-line', size: 'sm', title: t('longprofile.show.tip'), 'data-buried-view': '', onClick: () => D.require('ui/kinds/profile-view').open(ds, r, shell).catch((err) => D.require('ui/overlays').failed(shell, err)) }) : null) : null,
          help(t('buried.judge')));
      }
      return checkList.create(ctx, ds, { name: 'buried', key: 'buried', icon: 'chart-area', run: (id) => buried.run(id, { limits: Object.assign({}, s.limits), source: s.source, ground: s.ground }), detail,
        // What the model has none of is not counted up.
        summary: (r) => t('buried.summary', { list: i18n.listOf([t('buried.summary.parts', { n: r.parts }) + (r.fittings ? ` (${t('buried.summary.fittings', { n: r.fittings })})` : '')].concat([['chambers', r.chambers], ['terrains', r.terrains]].filter(([, n]) => n).map(([k, n]) => t('buried.summary.' + k, { n }))), 9), s: fmt(r.seconds, 1) }),
        restored: (r) => { s.limits = Object.assign({}, r.limits); s.source = r.source || ''; s.ground = r.ground || ''; shown(); },
        options: () => h('div', { class: 'dm-stack-sm', 'data-buried-options': '' }, chosen(), h('div', { class: 'dm-field-grid' }, fields.map((f) => f.el)), source), note });
    }
    return { create, detail };
  });
})();
