// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Element från annan fil (P-753, core 1.62.0's append_element), one of ui/bearbeta/build-tools' tools: an element of another IFC model
 * of the workspace, found by its name, class or GlobalId, is copied into this one with its body, its properties, its material and its
 * type, at each place clicked, or where it lies in its own file. What each storey of the file holds is said before the choice (P-989),
 * and a storey chosen narrows the elements to its own. Nothing is fetched: only files the person has read in are offered.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/copy-in-tool', ['ui/base', 'ui/basic'], (base, basic) => {
    const { t } = base;
    const MOST = 100;
    /** Every storey, and what lies on none, in the choice of storey; how many kinds of element a storey's line names. */
    const ALL = ''; const NONE = ' '; const KINDS = 3;
    /** What is no element that stands by itself. */
    const NOT = /^Ifc(Project|Site|Building|BuildingStorey|Space|SpatialZone|Opening\w*|Annotation|Grid|\w*Port|\w*Type|\w*Style|Virtual\w*|Zone|System|Group)$/;
    const typed = (v) => { const x = String(v || '').replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
    const quoted = (v) => "'%" + String(v).replace(/'/g, "''").replace(/[\\%_]/g, (c) => '\\' + c) + "%' escape '\\'";

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { library: '', storey: ALL, find: '', element: '', z: '', rotation: 0, name: '' };
      /** The models to take from, and the elements that match; null while they are read. */
      let files = /** @type {Array<{id: string, name: string}>|null} */ (null); let list = /** @type {any[]|null} */ (null); let asked = '';
      /** What the storeys of the file hold, and the file it was read of. @type {{of: string, list: Array<{storey: string, n: number, words: string}>, ready: Promise<void>}|null} */ let held = null;

      const source = () => D.require('data/type-library');
      async function load() {
        const mine = {}; reading = mine; held = null;
        try { const got = await D.ensure(['ai'], () => source().models(kit.options.datasetId ? kit.options.datasetId() || undefined : undefined)); if (reading !== mine) return; files = await got; } catch (_err) { files = []; }
        if (!files.some((x) => x.id === st.library)) st.library = files.length ? files[0].id : '';
        await search();
      }
      let reading = /** @type {any} */ (null); let known = -1;
      /** Counts what each storey of the file holds, once a file: the kinds most in number by name, and the rest as a number. */
      function count() {
        if (!held || held.of !== st.library) { const mine = { of: st.library, list: [], ready: Promise.resolve() }; held = mine; mine.ready = tally(mine); }
        return held.ready;
      }
      /** @param {{of: string, list: any[]}} into */
      async function tally(into) {
        let rows = [];
        try { rows = await D.require('data/model').rowsOf(into.of, 'select vaning, typ, count(*) as n from data where guid is not null group by vaning, typ'); } catch (err) { D.log('copy-in', 'storeys', err); }
        // From the lowest storey up, as they stand; one whose height the file does not say comes after, by name.
        const meta = await D.require('data/datasets').get(into.of).catch(() => null); const levels = new Map(((meta && meta.model && meta.model.storeys) || []).filter((x) => x.elevation !== null && Number.isFinite(Number(x.elevation))).map((x) => [String(x.name), Number(x.elevation)]));
        const level = (x) => (levels.has(x.storey) ? Number(levels.get(x.storey)) : Number.MAX_VALUE);
        const by = new Map(); const things = D.require('ui/thing-words');
        for (const r of rows) { if (NOT.test(String(r.typ))) continue; const word = things.classWord(String(r.typ)); const m = by.get(r.vaning || NONE) || new Map(); const had = m.get(word); by.set(r.vaning || NONE, m.set(word, { cls: had ? had.cls : String(r.typ), n: (had ? had.n : 0) + Number(r.n) })); }
        into.list = [...by].map(([storey, m]) => {
          const kinds = [...m].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])); const n = kinds.reduce((sum, x) => sum + x[1].n, 0); const rest = kinds.slice(KINDS).reduce((sum, x) => sum + x[1].n, 0);
          return { storey, n, words: kinds.slice(0, KINDS).map(([, x]) => things.countOf(x.n, x.cls)).concat(rest ? [t('model.edit.copyin.storey.rest', { n: base.i18n.formatNumber(rest) })] : []).join(', ') };
        }).sort((a, b) => Number(a.storey === NONE) - Number(b.storey === NONE) || level(a) - level(b) || a.storey.localeCompare(b.storey, undefined, { numeric: true }));
      }
      /** The elements of the file chosen that hold the text, on the storey chosen. */
      async function search() {
        const mark = `${st.library}/${st.storey}/${st.find.trim()}`; asked = mark; list = null; kit.render();
        if (!st.library) { list = []; kit.render(); return; }
        const like = quoted(st.find.trim()); const plain = (v) => `'${v.replace(/'/g, "''")}'`;
        const asks = [st.find.trim() ? `(namn like ${like} or typ like ${like} or typnamn like ${like} or guid = ${plain(st.find.trim())})` : '',
          st.storey === NONE ? "(vaning is null or vaning = '')" : st.storey ? `vaning = ${plain(st.storey)}` : ''].filter(Boolean);
        const where = asks.length ? ' where ' + asks.join(' and ') : '';
        await count(); if (asked !== mark) return;
        let got = []; let filled = new Set();
        try { filled = await fills(st.library); got = await D.require('data/model').rowsOf(st.library, `select id, guid, typ, namn, vaning from data${where} order by namn, typ limit 2000`); } catch (err) { if (asked === mark) s.error = String((err && err.message) || err); }
        if (asked !== mark) return;
        // A door or a window in a wall comes with the wall, and cannot be copied by itself (G323).
        const next = got.filter((r) => r.guid && !NOT.test(String(r.typ)) && !filled.has(Number(r.id))).slice(0, MOST);
        await tellApart(next); if (asked !== mark) return;
        list = next;
        if (!list.some((r) => r.guid === st.element)) st.element = list.length ? String(list[0].guid) : '';
        kit.render();
      }
      /** What fills an opening in a file, by STEP id. @param {string} id @returns {Promise<Set<number>>} */
      async function fills(id) {
        const out = new Set();
        for (const r of await D.require('data/model').rowsOf(id, "select attribut from _entities where upper(typ) = 'IFCRELFILLSELEMENT'")) { const m = /#(\d+)\s*$/.exec(String(r.attribut || '')); if (m) out.add(Number(m[1])); }
        return out;
      }
      /** Elements of the same name, class and storey get their length, else their area, and a number where these are the same too. @param {any[]} rows */
      async function tellApart(rows) {
        const by = new Map(); for (const r of rows) { const key = label(r); by.set(key, (by.get(key) || []).concat([r])); }
        const same = [...by.values()].filter((l) => l.length > 1); if (!same.length) return;
        const sizes = new Map(); const quantities = await D.require('data/model').quantitiesOf(st.library, same.flat().map((r) => Number(r.id))).catch(() => []);
        for (const [name, unit] of [['NetSideArea', 'm²'], ['NetArea', 'm²'], ['Height', 'm'], ['Length', 'm']]) for (const q of quantities) if (q.namn === name && Number(q.varde) > 0) sizes.set(Number(q.id), `${base.i18n.formatNumber(Number(q.varde), { maximumFractionDigits: 2 })} ${unit}`);
        for (const l of same) { const seen = new Map(); for (const r of l) { const size = sizes.get(Number(r.id)) || ''; const n = (seen.get(size) || 0) + 1; seen.set(size, n); r.apart = [size, size && l.filter((x) => sizes.get(Number(x.id)) === size).length === 1 ? '' : `(${n})`].filter(Boolean).join(' '); } }
      }
      /** Copies the element chosen. @param {number[]|null} q the place, null for the same as in its file */
      function copy(q) {
        if (!st.library || !st.element) { s.error = t('model.edit.copyin.needed'); return; }
        if (kit.add('append_element', { library: st.library, element: st.element, storey: kit.storeyArg(), at: q ? [q[0], q[1]] : null, z: typed(st.z), rotation: st.rotation || null, name: st.name.trim() || null }) && q) s.drawn.push(q);
      }
      const attr = (key, more) => Object.assign({ title: t(`model.edit.copyin.${key}.tip`), 'data-model-tools-build': 'copyin.' + key }, more || {});
      const label = (r) => [r.namn || r.guid, D.require('ui/thing-words').classWord(String(r.typ)), r.vaning, r.apart].filter(Boolean).join(' · ');
      /** @returns {any[]} */
      function fields() {
        const n = (kit.options.datasets ? kit.options.datasets() || [] : []).length;
        if (!reading || n !== known) { known = n; void load(); }
        if (files && !files.length) return [base.h('span', { class: 'dm-help dm-xs', 'data-model-tools-build': 'copyin.none', text: t('model.edit.copyin.none') })];
        const find = kit.textField(t('model.edit.copyin.find'), st, 'find', attr('find'));
        find.addEventListener('change', () => { void search(); });
        return [files ? basic.select(t('model.edit.copyin.library'), files.map((x) => ({ value: x.id, label: x.name })), st.library, (v) => { st.library = v; st.storey = ALL; st.element = ''; void search(); }, Object.assign({ inline: '' }, attr('library'))) : null, storeys(), find,
          list && list.length ? basic.select(t('model.edit.copyin.element'), list.map((r) => ({ value: String(r.guid), label: label(r) })), st.element, (v) => { st.element = v; }, Object.assign({ inline: '' }, attr('element')))
            : base.h('span', { class: 'dm-help dm-xs', 'data-model-tools-build': 'copyin.empty', text: t(list ? 'model.edit.copyin.empty' : 'model.edit.copyin.busy') }),
          kit.optionalNumber(t('model.edit.copyin.z'), st, 'z', attr('z')), kit.num(t('model.edit.copyin.rotation'), st.rotation, attr('rotation', { step: '15' }), (v) => { st.rotation = v; }, 'signed'),
          kit.textField(t('model.edit.part.name'), st, 'name', attr('name')),
          basic.button({ label: t('model.edit.copyin.same'), icon: 'copy', size: 'sm', title: t('model.edit.copyin.same.tip'), 'data-model-tools-build': 'copyin.same', onClick: () => { s.error = ''; copy(null); kit.render(); } })].filter(Boolean);
      }
      /** The file's storeys with what they hold, when it has more than one place to choose. */
      function storeys() {
        const all = held && held.of === st.library ? held.list : []; if (!all.length) return null;
        const line = (name, x) => `${name}: ${x.words}`;
        return basic.select(t('model.edit.copyin.storey'), [{ value: ALL, label: t('model.edit.copyin.storey.all', { n: base.i18n.formatNumber(all.reduce((sum, x) => sum + x.n, 0)) }) }]
          .concat(all.map((x) => ({ value: x.storey, label: line(x.storey === NONE ? t('model.edit.copyin.storey.none') : x.storey, x) }))), st.storey, (v) => { st.storey = v; st.element = ''; void search(); }, Object.assign({ inline: '' }, attr('storey')));
      }
      const chosen = () => (list || []).find((r) => String(r.guid) === st.element);
      return { state: st, place: copy, fields, search, step: () => 'model.edit.copyin.pick', choices: () => (chosen() ? [label(chosen())] : []) };
    }
    return { create };
  });
})();
