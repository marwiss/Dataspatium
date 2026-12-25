// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where each material's climate value comes from (P-2490, P-2510): a declaration in the model, one read from a file or entered for this model,
 * or the climate database. And the values and the choices of resource the browser had for every model before they were kept with each (analysis/climate-kept):
 * they do not count, and the person takes them over or throws them away.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/climate-sources', ['ui/base', 'analysis/climate-kept', 'analysis/climate-declaration'], (base, kept, declaration) => {
    const { h, t, i18n, replace } = base;
    /**
     * The sources of a material's rows, the most elements first. @param {any[]} rows climate.compute's of one material @param {string} basis '' for Boverket's database
     * @returns {Array<{kind: 'model'|'file'|'person'|'db'|'none', text: string, n: number}>}
     */
    function of(rows, basis) {
      const by = new Map();
      for (const r of rows) {
        const e = r.specific ? r.epd : null; const has = !!(r.gwp && typeof r.gwp.a1a3 === 'number');
        const kind = e ? (e.from === 'model' ? 'model' : e.file ? 'file' : 'person') : has ? 'db' : 'none';
        const text = e ? t('climate.from.' + kind, { name: declaration.epdName(e.number) }) : t('climate.from.' + kind + (kind === 'db' && basis ? '.' + basis : ''));
        const g = by.get(text) || { kind, text, ids: new Set() }; g.ids.add(r.id); by.set(text, g);
      }
      return Array.from(by.values()).map((g) => ({ kind: g.kind, text: g.text, n: g.ids.size })).sort((a, b) => b.n - a.n);
    }
    /** The line under a material's name; nothing without a database and without a declaration. @param {any[]} rows @param {any} db @param {string} basis */
    function line(rows, db, basis) {
      const list = of(rows, basis); if (!list.length || (!db && list.every((x) => x.kind === 'none'))) return null;
      return h('span', { class: 'dm-help dm-small', 'data-climate-from': list.map((x) => x.kind).join(' '), text: t('climate.from', { list: list.length === 1 ? list[0].text : list.map((x) => t('climate.from.n', { name: x.text, n: i18n.formatNumber(x.n) })).join('; ') }) });
    }
    /**
     * What is left in the browser. @param {any} ctx @param {any} ds the model @param {any} earlier climate-kept `earlier` @param {{materials: any[], db: any, basis: string, guids: string[]}} now the materials, {key, label}, the database counted with and the elements
     * @param {() => void} refresh @param {string} [about] what the figures are for, where the card stands among other things
     */
    function earlierCard(ctx, ds, earlier, now, refresh, about) {
      const { ui } = ctx; const label = new Map(now.materials.map((m) => [m.key, m.label]));
      const resource = (/** @type {string|undefined} */ id) => { const r = id && now.db ? now.db.resources.find((/** @type {any} */ x) => x.id === id) : null; return id === '' ? t('climate.resource.none') : r ? r.name : ''; };
      const names = earlier.keys.map((/** @type {string} */ k) => { const from = Array.from(new Set([earlier.epd[k] && earlier.epd[k].number, earlier.life[k] && earlier.life[k].source, resource(earlier.res[k])].filter(Boolean))).join(', '); return label.get(k) + (from ? ` (${from})` : ''); }).join('; ');
      const what = [names, earlier.elements ? t('climate.earlier.elements', { n: earlier.elements }) : ''].filter(Boolean).join('; ');
      return h('div', { class: 'dm-card dm-stack-sm', 'data-climate-earlier': String(earlier.keys.length), 'data-climate-earlier-settled': String(earlier.elements) }, about ? h('p', { class: 'dm-small', 'data-climate-earlier-about': '' }, h('strong', { text: about })) : null, earlier.keys.length ? h('p', { class: 'dm-small', text: t('climate.earlier', { n: earlier.keys.length, list: names }) }) : null,
        earlier.elements ? h('p', { class: 'dm-small', text: t('climate.earlier.settled', { n: earlier.elements }) }) : null,
        h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.earlier.adopt'), icon: 'check', size: 'sm', title: t('climate.earlier.adopt.tip'), 'data-climate-earlier-adopt': '', onClick: async () => { await kept.adopt(ds.id, earlier.keys, now.basis, now.guids); refresh(); } }),
          ui.button({ label: t('climate.earlier.forget'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('climate.earlier.forget.tip'), 'data-climate-earlier-forget': '', onClick: async () => { if (!(await ui.dialog.confirm(t('climate.earlier.forget.confirm', { list: what }), { okLabel: t('climate.earlier.forget'), danger: true }))) return; await kept.forget(earlier.keys, now.basis, now.guids); refresh(); } })));
    }
    /**
     * The same card where the figures are used without the climate tools: the material passport, the logbook and the reuse (P-2533). It fills
     * itself once it is known that something is left, and is hidden else; what goes wrong is no hinder for what it stands beside.
     * @param {any} ui `button` and `dialog` @param {string} id the model @param {{materials?: boolean, about?: string}} what `materials` where the values and the resources count too, not only the categories; `about` as in earlierCard
     * @param {() => void} done they are taken over or thrown away
     */
    function told(ui, id, what, done) {
      const el = h('div', { 'data-climate-told': '', hidden: '' });
      const look = async () => {
        const left = await kept.anyLeft(); const of = !!what.materials && left.materials; if (!left.settled && !of) return null;
        const r = (await (await D.require('data/datasets').ensureOpen(id)).engine.exec("select guid from data where guid is not null and guid <> ''"))[0]; const guids = r ? r.values.map((/** @type {any[]} */ x) => String(x[0])) : [];
        const { basis, db } = of ? await D.require('analysis/climate-source').current(id) : { basis: '', db: null };
        const materials = of ? Array.from(new Map((await D.require('analysis/climate').gather(id)).posts.map((/** @type {any} */ p) => [p.key, p])).values()) : [];
        const earlier = await kept.earlier(id, materials.map((/** @type {any} */ m) => m.key), basis, guids);
        return earlier.keys.length || earlier.elements ? earlierCard({ ui }, { id }, earlier, { materials, db, basis, guids }, () => { replace(el); el.hidden = true; done(); }, what.about) : null;
      };
      look().then((card) => { if (card) { replace(el, card); el.hidden = false; } }).catch((err) => D.log('climate-sources', 'earlier choices', err));
      return el;
    }
    return { of, line, earlierCard, told };
  });
})();
