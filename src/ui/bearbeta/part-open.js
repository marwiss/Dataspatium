// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Öppna en del av modellen (P-975): of a large model only the storeys and classes chosen are given shapes in 3D, so that it opens
 * sooner and takes less memory. Only the drawing is a part: the file, the table and what is saved are the whole model, and what counts
 * on the shapes elsewhere reads them all. The choice is kept until the page is closed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/part-open', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets'], (base, basic, overlays, datasets) => {
    const { h, t, i18n } = base;
    /** From so many elements the choice is offered while the model is being read. */
    const LARGE = 5000;
    /** What each model's drawing leaves out: storeys and classes by name, '' for elements on no storey. @type {Map<string, {storeys: string[], classes: string[]}>} */
    const choices = new Map();
    /** The ids left out, as last read. */ let last = { key: '', ids: /** @type {number[]} */ ([]) };
    const sum = (/** @type {any[]} */ list) => list.reduce((n, x) => n + x.n, 0);
    const q = (/** @type {string} */ v) => `'${v.replace(/'/g, "''")}'`;

    /** The elements by storey and class. @param {string} id @returns {Promise<Array<{vaning: string, typ: string, n: number}>>} */
    async function countsOf(id) {
      const r = await (await datasets.ensureOpen(id)).engine.exec("select coalesce(vaning, ''), coalesce(typ, ''), count(*) from data where kategori = 'byggdel' group by 1, 2");
      return (r[0] ? r[0].values : []).map((/** @type {any[]} */ x) => ({ vaning: String(x[0]), typ: String(x[1]), n: Number(x[2]) }));
    }
    /** The counts summed by one of the two, in the order given and then the most first. @param {any[]} counts @param {'vaning'|'typ'} by @param {string[]} [order] */
    function sums(counts, by, order = []) {
      const out = new Map(); for (const x of counts) out.set(x[by], (out.get(x[by]) || 0) + x.n);
      const at = (/** @type {string} */ name) => { const i = order.indexOf(name); return i < 0 ? order.length : i; };
      return [...out].map(([name, n]) => ({ name, n })).sort((a, b) => at(a.name) - at(b.name) || b.n - a.n || a.name.localeCompare(b.name));
    }
    /** How many elements a choice leaves in. @param {any[]} counts @param {{storeys: string[], classes: string[]}} choice */
    const inOf = (counts, choice) => sum(counts.filter((x) => !choice.storeys.includes(x.vaning) && !choice.classes.includes(x.typ)));

    /**
     * What a model's drawing leaves out, or null when all of it is drawn. @param {any} ds
     * @returns {Promise<{key: string, ids: number[]}|null>} for viz/model-draw's `left`
     */
    async function leftOut(ds) {
      const c = choices.get(ds.id); if (!c) return null;
      const key = JSON.stringify([ds.id, ds.updatedAt, c.storeys, c.classes]);
      if (last.key !== key) {
        const parts = [c.storeys.length ? `coalesce(vaning, '') in (${c.storeys.map(q).join(', ')})` : '', c.classes.length ? `typ in (${c.classes.map(q).join(', ')})` : ''].filter(Boolean);
        const r = parts.length ? await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data where kategori = 'byggdel' and (${parts.join(' or ')})`) : [];
        last = { key, ids: (r[0] ? r[0].values : []).map((/** @type {any[]} */ x) => Number(x[0])) };
      }
      return last.ids.length ? last : null;
    }

    /**
     * Asks which storeys and classes to open. @param {any} ds @param {string[]} [storeys] their names in the building's order
     * @returns {Promise<boolean>} whether the choice was changed
     */
    async function ask(ds, storeys = []) {
      const counts = await countsOf(ds.id); const all = sum(counts); const had = choices.get(ds.id);
      const off = { storeys: new Set(had ? had.storeys : []), classes: new Set(had ? had.classes : []) };
      const now = () => ({ storeys: [...off.storeys], classes: [...off.classes] });
      const error = h('p', { class: 'dm-error', role: 'alert', hidden: true, text: t('partopen.empty') });
      const said = h('p', { class: 'dm-small', role: 'status', 'data-part-count': '' });
      const tell = () => { said.textContent = t('partopen.count', { n: i18n.formatNumber(inOf(counts, now())), all: i18n.formatNumber(all) }); error.hidden = true; };
      const list = (/** @type {'storeys'|'classes'} */ kind, /** @type {any[]} */ rows) => {
        const boxes = rows.map((r) => h('input', { type: 'checkbox', checked: off[kind].has(r.name) ? null : true, 'data-part-choice': r.name, onchange: (/** @type {any} */ ev) => { if (ev.target.checked) off[kind].delete(r.name); else off[kind].add(r.name); tell(); } }));
        const set = (/** @type {boolean} */ on) => { rows.forEach((r, i) => { /** @type {any} */ (boxes[i]).checked = on; if (on) off[kind].delete(r.name); else off[kind].add(r.name); }); tell(); };
        return h('fieldset', { class: 'dm-stack-xs', 'data-part-kind': kind }, h('legend', { text: t('partopen.' + kind) }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('partopen.all'), size: 'sm', variant: 'ghost', title: t('partopen.all.tip'), 'data-part-all': '', onClick: () => set(true) }), basic.button({ label: t('partopen.none'), size: 'sm', variant: 'ghost', title: t('partopen.none.tip'), 'data-part-none': '', onClick: () => set(false) })),
          h('div', { class: 'dm-check-list' }, rows.map((r, i) => h('label', { class: 'dm-check' }, boxes[i], h('span', { text: `${r.name || t(kind === 'storeys' ? 'partopen.nostorey' : 'heavy.unnamed')} (${i18n.formatNumber(r.n)})` })))));
      };
      tell();
      const body = h('div', { class: 'dm-stack-sm', 'data-part-open': '' }, list('storeys', sums(counts, 'vaning', storeys)), list('classes', sums(counts, 'typ')), said, error, h('p', { class: 'dm-help dm-xs', text: t('partopen.note') }));
      const ok = await overlays.dialog.open({ title: t('partopen.title'), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('partopen.open'), variant: 'primary', value: true, primary: true, check: () => { const some = inOf(counts, now()) > 0; error.hidden = some; return some; } }] });
      if (!ok) return false;
      if (off.storeys.size || off.classes.size) choices.set(ds.id, now()); else choices.delete(ds.id);
      return JSON.stringify(had || null) !== JSON.stringify(choices.get(ds.id) || null);
    }
    /** The line over the drawing that says it is a part, with the two ways on. @param {number} n elements left out @param {{change: () => void, whole: () => void}} on */
    const note = (n, on) => h('div', { class: 'dm-plan-3d-note', role: 'status', 'data-model-part': String(n) }, h('span', { text: t('partopen.shown', { n: i18n.formatNumber(n) }) + ' ' }),
      basic.button({ label: t('partopen.change'), size: 'sm', title: t('partopen.tip'), 'data-model-part-change': '', onClick: on.change }), basic.button({ label: t('partopen.whole'), size: 'sm', title: t('partopen.whole.tip'), 'data-model-part-whole': '', onClick: on.whole }));
    return { LARGE, sums, inOf, countsOf, leftOut, ask, note, has: (/** @type {string} */ id) => choices.has(id), whole: (/** @type {string} */ id) => choices.delete(id), set: (/** @type {string} */ id, /** @type {any} */ choice) => { choices.set(id, choice); } };
  });
})();
