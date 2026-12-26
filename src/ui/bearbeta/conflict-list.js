// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The conflicts between a model edited here and the server's latest version (P-166, data/work-copies), object by object: what each
 * side did with it, in words, with a choice for each thing and one for the whole object, and the object shown in 3D. A thing several
 * objects share (a material, a shape) stands by itself with their names. What no choice can settle (a file written anew, one GlobalId
 * on two objects) is said with the way on. The list only shows and collects: `on.pick` is told each choice, `on.apply` merges.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/conflict-list', ['ui/base', 'ui/basic', 'data/datasets', 'ui/thing-words'], (base, basic, datasets, thingWords) => {
    const { h, t, i18n } = base;
    /** The objects shown at first, and by each press of Visa fler. */
    const STEP = 30;
    const sided = (v) => v === 'ours' || v === 'theirs';
    /** The side that holds for a conflict: its own choice, else the one for all; 'none' leaves it out. @param {Record<string, string>} picks @param {string} key */
    const sideOf = (picks, key) => (sided(picks[key]) ? picks[key] : picks[key] === 'none' ? '' : sided(picks['*']) ? picks['*'] : '');
    /** A value of a STEP file as a person reads it: without the type and the quotes. @param {any} v */
    function plain(v) {
      if (v === null || v === undefined || v === '$' || v === '') return '–';
      let s = String(v).trim();
      const typed = /^IFC[A-Z0-9]+\(([^]*)\)$/i.exec(s);
      if (typed) s = typed[1];
      const text = /^'((?:[^']|'')*)'$/.exec(s);
      if (text) return text[1].replace(/''/g, "'") || '–';
      const word = /^\.([A-Z0-9_]+)\.$/i.exec(s);
      s = word ? word[1] : s;
      return s.length > 80 ? s.slice(0, 79) + '…' : s;
    }
    /** A value of a table's cell, as it is. @param {any} v */
    const cell = (v) => { const s = v === null || v === undefined ? '' : String(v); return s === '' ? '–' : s.length > 80 ? s.slice(0, 79) + '…' : s; };
    /** What a side did, in words: the value it gave, or that it changed, took away or made the thing. @param {any} x @param {'ours'|'theirs'} side */
    function did(x, side) {
      const op = (x.ops || {})[side];
      if (x.table) return x.kind === 'attribute' ? cell(x[side]) : t('work.clash.' + op) + (op === 'set' && x[side] ? ` (${cell(x[side])})` : '');
      if (x.kind === 'reference-to-deleted') return t('work.clash.' + (x.deletedBy === side ? 'delete' : 'uses'));
      if (x.kind === 'attribute') return plain(x[side]);
      if (x.kind === 'same-tie') return String(x[side] || '–').slice(0, 80);
      return t('work.clash.' + (op === 'delete' || op === 'add' || op === 'keep' ? op : 'set'));
    }
    /**
     * The conflicts by the objects they lie in, what one side took away first, the rest in their order. @param {any[]} list data/ifc-merge details
     * @returns {{key: string, elements: any[], total: number, conflicts: any[]}[]}
     */
    function groups(list) {
      const out = new Map();
      for (const x of list || []) {
        const elements = Array.isArray(x.elements) ? x.elements : [];
        const total = Number(x.elementsTotal) || elements.length;
        const key = total === 1 ? elements[0].guid : total > 1 ? '#' + x.step_id : x.kind === 'file' ? '*' : x.section === 'header' ? 'header' : String(x.guid || '#' + x.step_id);
        const g = out.get(key) || { key, elements, total, conflicts: [] };
        g.conflicts.push(x); out.set(key, g);
      }
      // What one side took away is read first.
      const all = Array.from(out.values()); const gone = (/** @type {any} */ g) => g.conflicts.some((/** @type {any} */ x) => x.kind === 'delete-modify');
      return all.filter(gone).concat(all.filter((g) => !gone(g)));
    }

    /**
     * @param {{id: string}} ds the model @param {{select?: (ids: number[]) => void}} view
     * @param {{pick: () => void, apply: () => void, redraw: () => void, table?: boolean}} on table: the
     *   conflicts are a table's (data/table-merge), whose objects are rows named by the key
     */
    function create(ds, view, on) {
      let shown = STEP;
      /** The model's own rows of the objects, by GlobalId: the class as IFC writes it, the name, the storey and the row's id. */
      const known = new Map();
      let asked = '';
      async function look(list) {
        if (on.table) return;
        const guids = Array.from(new Set(groups(list).slice(0, 500).flatMap((g) => g.elements.map((e) => e.guid)))).filter((g) => !known.has(g));
        const key = guids.join();
        if (!guids.length || key === asked) return;
        asked = key;
        const cols = await datasets.columns(ds.id);
        const at = (n) => cols.findIndex((c) => c.name === n);
        if (at('guid') < 0) return;
        const rows = await datasets.query(ds.id, { where: { sql: `"guid" in (${guids.map(() => '?').join(', ')})`, params: guids }, limit: guids.length });
        const cell = (r, n) => (at(n) >= 0 && r[at(n)] !== null && r[at(n)] !== undefined ? String(r[at(n)]) : '');
        for (const r of rows) known.set(cell(r, 'guid'), { id: Number(cell(r, 'id')) || 0, type: cell(r, 'typ'), name: cell(r, 'namn'), storey: cell(r, 'vaning') });
        if (rows.length) on.redraw();
      }
      function label(e) {
        const own = known.get(e.guid);
        const words = `${own && own.type ? own.type : e.type}${(own && own.name) || e.name ? ' ' + ((own && own.name) || e.name) : ''}`;
        return own && own.storey ? `${words} · ${own.storey}` : words;
      }
      function title(g) {
        if (g.key === '*') return t('work.clash.file');
        if (g.key === 'header') return t('work.clash.header');
        if (g.total > 1) return t('work.clash.shared', { n: i18n.formatNumber(g.total), names: g.elements.slice(0, 3).map(label).join(', ') + (g.total > 3 ? ' …' : '') });
        return g.elements.length ? label(g.elements[0]) : `${g.conflicts[0].entity || ''} ${g.key}`.trim();
      }
      /** The thing in conflict: the attribute, or the property by its name, or the object itself. @param {any} x */
      function thing(x) {
        const name = x.attribute === null || x.attribute === undefined ? '' : String(x.attribute);
        const own = (x.elements || []).some((e) => e.guid === x.guid);
        if (x.kind === 'same-tie') return String(x.tie || '');
        if (x.table && x.kind !== 'attribute') return t('tablejoin.whole.' + x.kind);
        if (own) return name || t('work.clash.whole');
        if (x.record && thingWords.valuesOf(x)) return thingWords.conflictName(x, `${x.entity} ${x.record}`);
        const of = x.record ? String(x.record) : String(x.entity || '');
        return name && !(x.record && /^(NominalValue|\w+Value)$/.test(name)) ? `${of}.${name}` : of || name;
      }
      /** @param {any[]} list @param {{picks: Record<string, string>, can: (x: any) => boolean, joining: boolean}} o */
      function draw(list, o) {
        look(list).catch((err) => D.log('conflicts', err));
        const { picks, can } = o;
        const all = groups(list);
        const open = list.filter(can); const settled = open.filter((x) => sideOf(picks, String(x.key))).length;
        const set = (xs, side) => { for (const x of xs) picks[String(x.key)] = side || 'none'; on.pick(); on.redraw(); };
        const row = (x) => {
          const key = String(x.key); const said = thingWords.valuesOf(x);
          const text = said ? t('work.clash.row', Object.assign({ what: thing(x) }, said)) : t(x.kind === 'attribute' ? 'work.clash.row' : 'work.clash.row.whole', { what: thing(x), base: x.table ? cell(x.base) : plain(x.base), ours: did(x, 'ours'), theirs: did(x, 'theirs') });
          return h('li', { class: 'dm-row-wrap', 'data-compare-clash': String(x.step_id || '') }, h('span', { class: 'dm-small dm-grow', text }),
            can(x) ? basic.select(t('cde.merge.choice'), [{ value: '', label: t('cde.merge.choice.none') }, { value: 'ours', label: t('cde.merge.choice.ours') }, { value: 'theirs', label: t('cde.merge.choice.theirs') }],
              sideOf(picks, key), (v) => set([x], v), { 'data-compare-clash-pick': key }) : h('span', { class: 'dm-warn dm-small', 'data-conflict-stuck': x.kind, text: t(x.kind === 'duplicate-globalid' ? 'work.clash.stuck.guid' : 'work.clash.stuck') }));
        };
        const group = (g) => {
          const mine = g.conflicts.filter(can);
          const ids = g.elements.map((e) => (known.get(e.guid) || {}).id).filter(Boolean);
          const whole = mine.length > 1 ? ['ours', 'theirs'].map((side) => basic.button({ label: t('cde.merge.choice.' + side), size: 'sm', variant: 'ghost', title: t('work.clash.object.' + side), pressed: String(mine.every((x) => sideOf(picks, String(x.key)) === side)),
            'data-conflict-object': side, onClick: () => set(mine, side) })) : [];
          return h('li', { class: 'dm-stack-xs', 'data-conflict-group': g.key },
            h('div', { class: 'dm-row-wrap' }, h('strong', { class: 'dm-small dm-grow', text: title(g) }),
              view.select && ids.length ? basic.button({ icon: 'eye', size: 'sm', variant: 'ghost', title: t('compare.clash.show'), 'aria-label': t('compare.clash.show'), 'data-compare-clash-show': g.key, onClick: () => view.select && view.select(ids) }) : null, whole),
            h('ul', { class: 'dm-list dm-xs' }, g.conflicts.map(row)));
        };
        const every = (side) => { for (const k of Object.keys(picks)) delete picks[k]; picks['*'] = side; shown = Infinity; on.pick(); on.redraw(); };
        return h('div', { class: 'dm-stack-sm', 'data-compare-clashes': String(list.length) },
          h('h4', { text: t('compare.clashes', { n: i18n.formatNumber(list.length) }) }),
          h('p', { class: 'dm-help dm-xs', text: t('work.settle.hint') }),
          open.length ? h('p', { class: 'dm-small', role: 'status', 'data-conflict-settled': String(settled), text: t('work.clash.settled', { n: i18n.formatNumber(settled), of: i18n.formatNumber(open.length) }) }) : null,
          h('ul', { class: 'dm-stack-sm' }, all.slice(0, shown).map(group)),
          all.length > shown ? basic.button({ label: t('work.clash.more', { n: i18n.formatNumber(all.length - shown) }), size: 'sm', variant: 'ghost', title: t('work.clash.more.tip'), 'data-conflict-more': '', onClick: () => { shown += STEP; on.redraw(); } }) : null,
          open.length ? h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('cde.merge.choice.all.ours'), size: 'sm', title: t('cde.merge.choice.all.ours.hint'), 'data-compare-clash-all': 'ours', onClick: () => every('ours') }),
            basic.button({ label: t('cde.merge.choice.all.theirs'), size: 'sm', title: t('cde.merge.choice.all.theirs.hint'), 'data-compare-clash-all': 'theirs', onClick: () => every('theirs') }),
            basic.button({ label: t('cde.merge.choice.apply'), icon: 'combine', size: 'sm', variant: 'primary', loading: o.joining, disabled: !settled, title: t('work.settle.tip'), 'data-compare-clash-apply': '', onClick: () => on.apply() })) : null);
      }
      return { draw };
    }
    return { create, groups, plain, did, sideOf };
  });
})();
