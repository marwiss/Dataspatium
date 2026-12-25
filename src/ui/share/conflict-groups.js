// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The conflicts of a merge as the person meets them in Dela (Till CDE and GitHub): one row per building element, with what each side
 * did to it in a few words and one choice for the whole of it, and the element's own conflicts under it for who wants to choose one by
 * one. A wall moved by both gives a conflict for every point, quantity and relationship it touches, and nobody can choose among those;
 * half of one side's move and half of the other's would not be a wall either.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/conflict-groups', ['ui/base', 'ui/basic', 'ui/thing-words'], (base, basic, thingWords) => {
    const { h, t, i18n, replace } = base;
    /** How many elements are listed, and how many conflicts under each; a choice for an element or for all reaches the rest. */
    const GROUPS = 20; const ROWS = 10;

    /**
     * The conflicts by the element they lie in: the one object the merge found for it, else the GlobalId the server gives; a record
     * that several objects share, or that no object was found for, is a group of its own kind. In the order they came.
     * @param {any[]} list @returns {{key: string, element: any|null, list: any[]}[]}
     */
    function groupsOf(list) {
      const out = new Map();
      list.forEach((x, i) => {
        const objects = Array.isArray(x.elements) ? x.elements : []; const one = objects.length === 1 && Number(x.elementsTotal) < 2 ? objects[0] : null;
        const key = one ? one.guid : objects.length ? objects.map((/** @type {any} */ e) => e.guid).join(' ') : x.guid && x.key !== '*' ? String(x.guid) : 'row ' + i;
        const got = out.get(key) || { key, element: null, list: [] };
        if (one && !got.element) got.element = one;
        got.list.push(x); out.set(key, got);
      });
      return Array.from(out.values());
    }
    /** What a conflict is about, as a word for the element's row. @param {any} x */
    function partOf(x) {
      const cls = String(x.entity || '').toUpperCase();
      if (x.kind === 'delete-modify') return t('cde.merge.group.deleted');
      if (/^IFCREL/.test(cls) || x.kind === 'same-tie') return t('cde.merge.group.relations');
      if (/^IFC(QUANTITY|ELEMENTQUANTITY)/.test(cls)) return t('cde.merge.group.quantities');
      if (/^IFC(PROPERTY|COMPLEXPROPERTY)/.test(cls)) return x.record ? thingWords.propertyWord(x.record) || String(x.record) : t('cde.merge.group.properties');
      const attribute = String(x.attribute || '').split('/').pop() || '';
      if (x.guid && x.attribute && !/^(ObjectPlacement|Representation)$/.test(attribute)) return thingWords.attributeWord(attribute).toLowerCase();
      return cls || /^(ObjectPlacement|Representation)/.test(String(x.path || x.attribute || '')) ? t('cde.merge.group.form') : attribute ? thingWords.attributeWord(attribute).toLowerCase() : t('cde.merge.group.other');
    }
    /**
     * An element's row: its name, how far each side moved it, and what the conflicts are about.
     * @param {{element: any|null, list: any[]}} group @param {{theirs: string, nameOf?: (guid: string) => string}} o
     */
    function headOf(group, o) {
      const e = group.element; const first = group.list[0]; const guid = e ? e.guid : first.guid;
      const label = !e && o.nameOf && guid ? o.nameOf(guid) : ''; const m = /^(IFC\w+)\s*(.*)$/i.exec(label);
      const shared = !e && Array.isArray(first.elements) && first.elements.length;
      const name = e ? thingWords.wordsOf({ cls: e.type, name: thingWords.plain(e.name || '') }) : m ? thingWords.wordsOf({ cls: m[1], name: m[2] })
        : shared ? t('cde.merge.group.shared', { n: Number(first.elementsTotal) || first.elements.length }) : guid ? `GlobalId ${guid}` : thingWords.mergeName(first);
      const far = (/** @type {number} */ n) => i18n.formatNumber(n, { maximumFractionDigits: n < 0.1 ? 3 : 2 }) + ' m';
      const moved = e && e.moved ? [e.moved.ours > 0.0005 ? t('cde.merge.group.moved', { far: far(e.moved.ours), side: t('cde.merge.side.ours') }) : '',
        e.moved.theirs > 0.0005 ? t('cde.merge.group.moved', { far: far(e.moved.theirs), side: o.theirs }) : ''].filter(Boolean) : [];
      const parts = Array.from(new Set(group.list.map(partOf)));
      return `${name.charAt(0).toUpperCase()}${name.slice(1)}: ${moved.length ? moved.join(', ') + '. ' : ''}${t('cde.merge.group.about', { n: group.list.length, list: parts.slice(0, 6).join(', ') + (parts.length > 6 ? ' …' : '') })}`;
    }

    /**
     * Conflicts as rows with a choice each (F603 a): keep mine, take the latest or not chosen, and the same for all of them; `picks`
     * holds the choices by conflict key ('*' for all, 'none' for a row left out of it) and `apply` merges again with them. An element
     * with several conflicts is one row, whose choice is that of all of them, with its conflicts under it. A row that `can` does not
     * take is plain text.
     * @param {any[]} list @param {Record<string, string>} picks @param {(x: any) => string} lineOf @param {((x: any) => boolean)|null} can null: nothing can be chosen here
     * @param {{row: string, theirs: string, apply?: () => void, busy?: boolean, tips?: boolean, nameOf?: (guid: string) => string}} o the rows' data
     *   attribute, the other side's name, the action, whether a row's tip gives its key, and an element's label by its GlobalId
     * @returns {{rows: HTMLElement[], controls: HTMLElement|null, more: number}} more: how many elements are not listed
     */
    function choiceList(list, picks, lineOf, can, o) {
      const groups = groupsOf(list); const shown = groups.slice(0, GROUPS);
      /** @type {{pick: any, keys: string[]}[]} */ const pickers = []; let row = 0;
      const own = (/** @type {string} */ key) => (picks[key] === 'ours' || picks[key] === 'theirs' ? picks[key] : picks[key] === 'none' ? '' : picks['*'] || '');
      const valueOf = (/** @type {string[]} */ keys) => { const first = own(keys[0]); return keys.every((k) => own(k) === first) ? first : ''; };
      const draw = () => { for (const p of pickers) p.pick.value = valueOf(p.keys); };
      /** The choice for some conflicts at once. @param {string[]} keys @param {Record<string, string>} more */
      function picker(keys, more) {
        const pick = /** @type {any} */ (h('dm-select', Object.assign({ 'aria-label': t('cde.merge.choice') }, more)));
        pick.options = [{ value: '', label: t('cde.merge.choice.none') }, { value: 'ours', label: t('cde.merge.choice.ours') }, { value: 'theirs', label: t('cde.merge.choice.theirs') }];
        pick.value = valueOf(keys);
        pick.addEventListener('change', () => { for (const k of keys) picks[k] = pick.value === 'ours' || pick.value === 'theirs' ? pick.value : 'none'; replace(said); draw(); });
        pickers.push({ pick, keys });
        return pick;
      }
      const said = h('p', { class: 'dm-warn dm-xs', role: 'status', 'data-cde-merge-unchosen': '' });
      const rowOf = (/** @type {any} */ x, /** @type {string} */ tag) => {
        const tip = o.tips && x.key && x.key !== '*' ? String(x.key) : null; const pickable = !!(can && can(x)); const text = h('span', { class: 'dm-small dm-grow', 'data-tip': pickable ? tip : null, text: lineOf(x) });
        return h(tag, { class: 'dm-choice-row', [o.row]: String(row++), 'data-kind': x.kind || '', 'data-tip': pickable ? null : tip }, text, pickable ? picker([String(x.key)], { 'data-cde-merge-pick': String(x.key) }) : null);
      };
      const rows = shown.map((g) => {
        if (g.list.length === 1) return rowOf(g.list[0], 'li');
        const keys = can ? g.list.filter(can).map((x) => String(x.key)) : [];
        return h('li', { class: 'dm-stack-xs', 'data-cde-merge-element': g.element ? g.element.guid : g.key },
          h('div', { class: 'dm-choice-row' }, h('span', { class: 'dm-small dm-grow', text: headOf(g, o) }), keys.length ? picker(keys, { 'data-cde-merge-pick-element': g.element ? g.element.guid : g.key }) : null),
          h('details', { class: 'dm-more' }, h('summary', { text: t('cde.merge.group.rows', { n: g.list.length }) }),
            h('ul', { class: 'dm-list dm-xs' }, g.list.slice(0, ROWS).map((x) => rowOf(x, 'li'))),
            g.list.length > ROWS ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(g.list.length - ROWS) }) }) : null));
      });
      const more = groups.length - shown.length;
      if (!pickers.length) return { rows, controls: null, more };
      const all = (/** @type {string} */ side) => { for (const k of Object.keys(picks)) delete picks[k]; picks['*'] = side; replace(said); draw(); };
      const controls = h('div', { class: 'dm-stack-sm', 'data-cde-merge-choices': String(list.filter((x) => can && can(x)).length) },
        h('p', { class: 'dm-help dm-xs', text: t('cde.merge.choice.hint') }),
        h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('cde.merge.choice.all.ours'), size: 'sm', title: t('cde.merge.choice.all.ours.hint'), 'data-cde-merge-all': 'ours', onClick: () => all('ours') }),
          basic.button({ label: t('cde.merge.choice.all.theirs'), size: 'sm', title: t('cde.merge.choice.all.theirs.hint'), 'data-cde-merge-all': 'theirs', onClick: () => all('theirs') }),
          basic.button({ label: t('cde.merge.choice.apply'), icon: 'combine', size: 'sm', loading: !!o.busy, title: t('cde.merge.choice.apply.hint'), 'data-cde-merge-apply': '',
            onClick: () => { if (Object.values(picks).some((v) => v === 'ours' || v === 'theirs')) { if (o.apply) o.apply(); } else said.textContent = t('cde.merge.choice.empty'); } })),
        // Beside the button, since a message at the edge of the window is easily missed (G717).
        said);
      return { rows, controls, more };
    }
    return { groupsOf, headOf, choiceList };
  });
})();
