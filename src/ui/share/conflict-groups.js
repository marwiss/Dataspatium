// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The conflicts of a merge as the person meets them in Dela (Till CDE and GitHub): one question per cause (P-3056), as data/ifc-merge
 * finds it, "Vägg 1: 5,6 m (din) eller 6,4 m (version 2)? Följer med: …", else one row per building element, with what each side
 * did to it in a few words; one choice for the whole of it, and its conflicts under it for who wants to choose one by one. A wall moved by both gives a conflict for every point, quantity and relationship it touches, and nobody can choose among those;
 * half of one side's move and half of the other's would not be a wall either.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/conflict-groups', ['ui/base', 'ui/basic', 'ui/thing-words'], (base, basic, thingWords) => {
    const { h, t, i18n, replace } = base;
    /** How many elements are listed, and how many conflicts under each; a choice for an element or for all reaches the rest. */
    const GROUPS = 20; const ROWS = 10;
    /** How many values of one element are said each on a line of its own, in the message and unfolded in the list. */ const VALUES = 5;

    /** What a thing is called: its name alone, which the person gave it, else its class. @param {any} e */
    const nameOf = (e) => { const own = thingWords.plain(e.name || ''); return own || thingWords.wordsOf({ cls: e.type, name: '' }); };
    const capital = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
    const far = (/** @type {number} */ n) => i18n.formatNumber(n, { maximumFractionDigits: Math.abs(n) < 0.1 ? 3 : 2 }) + ' m';
    /** What each side did to one of a cause's objects, in a few words. @param {any} cause @param {any} e @returns {{ours: string, theirs: string}} */
    function sidesOf(cause, e) {
      if (cause.kind === 'deleted') { const gone = t('cde.merge.ask.gone'); const kept = t('cde.merge.ask.kept'); return cause.by === 'ours' ? { ours: gone, theirs: kept } : { ours: kept, theirs: gone }; }
      if (e.moved && e.moved.ours > 0.0005 && e.moved.theirs > 0.0005) {
        // Moved along one of the axes only, the place says more than the distance, which is often the same both ways.
        const axes = e.at ? [0, 1, 2].filter((i) => [e.at.ours, e.at.theirs].some((/** @type {number[]} */ p) => Math.abs((p[i] || 0) - (e.at.base[i] || 0)) > 0.0005)) : [];
        if (axes.length === 1) return { ours: far(e.at.ours[axes[0]]), theirs: far(e.at.theirs[axes[0]]) };
        const by = (/** @type {number} */ n) => t('cde.merge.ask.moved', { far: far(n) }); return { ours: by(e.moved.ours), theirs: by(e.moved.theirs) };
      }
      return { ours: t('cde.merge.ask.changed'), theirs: t('cde.merge.ask.changed.other') };
    }
    /** The names of what follows a cause. @param {any} cause */
    function followers(cause) { const names = Array.from(new Set(cause.follows.concat(cause.also || []).map(nameOf))); return names.slice(0, 8).join(', ') + (names.length > 8 ? ' …' : ''); }
    /** A cause as a question, with what follows the answer. @param {any} cause @param {string} theirs the other side's name */
    function askOf(cause, theirs) {
      const asks = cause.roots.map((/** @type {any} */ e) => { const x = sidesOf(cause, e); return t('cde.merge.ask', { name: capital(nameOf(e)), ours: x.ours, theirs: x.theirs, side: theirs }); });
      return thingWords.sentences(asks.join(' '), [cause.follows.length || (cause.also || []).length ? t('cde.merge.ask.follows', { list: followers(cause) }) : '', cause.rooms || (cause.also || []).some((/** @type {any} */ e) => /^IFCSPACE$/i.test(e.type)) ? t('cde.merge.ask.rooms') : '']);
    }
    /**
     * The choices made, one line for each question, for the message of the version they are sent as (P-3060).
     * @param {any[]} list the conflicts @param {Record<string, string>} picks @param {string} theirs the other side's name @param {(guid: string) => string} [labelOf] @returns {string[]}
     */
    function choiceWords(list, picks, theirs, labelOf) {
      const own = (/** @type {any} */ x) => { const v = Object.prototype.hasOwnProperty.call(picks, String(x.key)) ? picks[String(x.key)] : picks['*']; return v === 'ours' || v === 'theirs' ? v : ''; };
      return groupsOf(list).flatMap((g) => {
        const said = Array.from(new Set(g.list.map(own))); if (said.length === 1 && !said[0]) return [];
        const side = said.length > 1 ? 'both' : said[0]; const c = g.cause;
        // A value or a few are said as they were and as they are, one line each.
        const held = c || g.list.length > VALUES ? [] : g.list.map((/** @type {any} */ x) => (x.entity ? thingWords.valuesOf(x) : null));
        if (held.length && held.every(Boolean)) return g.list.flatMap((/** @type {any} */ x, /** @type {number} */ i) => { const s = own(x); return s ? [t('cde.merge.said.cause.' + s, { name: capital(thingWords.mergeName(x)), ours: /** @type {any} */ (held[i]).ours, theirs: /** @type {any} */ (held[i]).theirs, side: theirs })] : []; });
        if (!c || side === 'both') return [t('cde.merge.said.' + side, { name: nameOfGroup(g, labelOf), side: theirs })];
        return c.roots.map((/** @type {any} */ e) => { const x = sidesOf(c, e); return t('cde.merge.said.cause.' + side, { name: capital(nameOf(e)), ours: x.ours, theirs: x.theirs, side: theirs }); });
      });
    }
    /**
     * The choices as they stand in a message: a heading and a line for each; a table's are counted, since its cells may hold anything.
     * @param {any[]} list @param {Record<string, string>} picks @param {string} theirs @param {(guid: string) => string} [labelOf] @returns {string} '' when nothing is chosen
     */
    function noteOf(list, picks, theirs, labelOf) {
      const cells = list.filter((x) => x.table); const sideOf = (/** @type {any} */ x) => picks[String(x.key)] || picks['*'];
      const lines = cells.length ? ['ours', 'theirs'].map((s) => ({ s, n: cells.filter((x) => sideOf(x) === s).length })).filter((x) => x.n).map((x) => t('cde.merge.said.table.' + x.s, { n: x.n, side: theirs })) : choiceWords(list, picks, theirs, labelOf);
      return lines.length ? [t('cde.merge.said', { side: theirs }), ...lines].join('\n') : '';
    }
    /**
     * The conflicts by what they come from, else by the element they lie in: the one object the merge found for it, else the GlobalId the server gives; a record
     * that several objects share, or that no object was found for, is a group of its own kind. What one side took away comes first, the rest in the order they came.
     * @param {any[]} list @returns {{key: string, element: any|null, cause: any|null, list: any[]}[]}
     */
    function groupsOf(list) {
      const out = new Map(); /** @type {Map<string, any[]>} */ const of = new Map(); const named = (/** @type {any} */ c) => `cause ${c.kind} ${c.roots.map((/** @type {any} */ e) => e.guid).join(' ')}`;
      for (const x of list) if (x.cause) of.set(named(x.cause), (of.get(named(x.cause)) || []).concat(x));
      const values = new Set(Array.from(of).filter(([, held]) => onlyValues(held[0].cause, held)).map(([k]) => k));
      list.forEach((x, i) => {
        const cause = x.cause && !values.has(named(x.cause)) ? x.cause : null;
        const objects = Array.isArray(x.elements) ? x.elements : []; const one = objects.length === 1 && Number(x.elementsTotal) < 2 ? objects[0] : null;
        const key = cause ? named(cause) : one ? one.guid : objects.length ? objects.map((/** @type {any} */ e) => e.guid).join(' ') : x.guid && x.key !== '*' ? String(x.guid) : 'row ' + i;
        const got = out.get(key) || { key, element: null, cause, list: [] };
        if (one && !got.element) got.element = one;
        got.list.push(x); out.set(key, got);
      });
      const all = Array.from(out.values()); return all.filter(takenAway).concat(all.filter((g) => !takenAway(g)));
    }
    /**
     * Whether a cause is no more than a few values of one object's own, a door's width say: the values are the question then, not a place and a form (P-3141).
     * @param {any} c @param {any[]} list its conflicts
     */
    const onlyValues = (c, list) => c.kind === 'changed' && c.roots.length === 1 && !c.follows.length && !(c.also || []).length && !c.rooms && list.length <= VALUES
      && list.every((x) => x.entity && x.guid === c.roots[0].guid && thingWords.valuesOf(x));
    /** Whether a group is about something one side has taken away and the other has changed. @param {any} g */
    const takenAway = (g) => (g.cause ? g.cause.kind === 'deleted' : g.list.some((/** @type {any} */ x) => x.kind === 'delete-modify'));
    /** What a conflict is about, as a word for the element's row. @param {any} x */
    function partOf(x) {
      const cls = String(x.entity || '').toUpperCase();
      if (x.kind === 'delete-modify') return t('cde.merge.group.deleted');
      if (/^IFCREL/.test(cls) || x.kind === 'same-tie') return t('cde.merge.group.relations');
      if (/^IFC(QUANTITY|ELEMENTQUANTITY)/.test(cls)) return t('cde.merge.group.quantities');
      if (/^IFC(PROPERTY|COMPLEXPROPERTY)/.test(cls)) return x.record ? thingWords.propertyWord(x.record) || String(x.record) : t('cde.merge.group.properties');
      const attribute = String(x.attribute || '').split('/').pop() || '';
      if (x.guid && x.attribute && !/^(ObjectPlacement|Representation)$/.test(attribute)) return D.inline(thingWords.attributeWord(attribute));
      return cls || /^(ObjectPlacement|Representation)/.test(String(x.path || x.attribute || '')) ? t('cde.merge.group.form') : attribute ? D.inline(thingWords.attributeWord(attribute)) : t('cde.merge.group.other');
    }
    /** What a group of conflicts is called. @param {{element: any|null, cause?: any, list: any[]}} group @param {(guid: string) => string} [labelOf] an element's label by its GlobalId */
    function nameOfGroup(group, labelOf) {
      if (group.cause) return capital(group.cause.roots.map(nameOf).join(', '));
      const e = group.element; const first = group.list[0]; const guid = e ? e.guid : first.guid;
      const label = !e && labelOf && guid ? labelOf(guid) : ''; const m = /^(IFC\w+)\s*(.*)$/i.exec(label);
      const shared = !e && Array.isArray(first.elements) && first.elements.length ? first.elements : null;
      return capital(e ? thingWords.wordsOf({ cls: e.type, name: thingWords.plain(e.name || '') }) : m ? thingWords.wordsOf({ cls: m[1], name: m[2] })
        : shared && shared.length < 4 && shared.length === Number(first.elementsTotal) ? shared.map(nameOf).join(', ')
          : shared ? t('cde.merge.group.shared', { n: Number(first.elementsTotal) || shared.length }) : guid ? `GlobalId ${guid}` : thingWords.mergeName(first));
    }
    /**
     * An element's row: its name, how far each side moved it, and what the conflicts are about.
     * @param {{element: any|null, list: any[]}} group @param {{theirs: string, nameOf?: (guid: string) => string}} o
     */
    function headOf(group, o) {
      if (group.cause) return askOf(group.cause, o.theirs);
      const e = group.element; const name = nameOfGroup(group, o.nameOf);
      const moved = e && e.moved ? [e.moved.ours > 0.0005 ? t('cde.merge.group.moved', { far: far(e.moved.ours), side: t('cde.merge.side.ours') }) : '',
        e.moved.theirs > 0.0005 ? t('cde.merge.group.moved', { far: far(e.moved.theirs), side: o.theirs }) : ''].filter(Boolean) : [];
      const parts = Array.from(new Set(group.list.map(partOf)));
      return `${name}: ${moved.length ? moved.join(', ') + '. ' : ''}${t('cde.merge.group.about', { n: group.list.length, list: parts.slice(0, 6).join(', ') + (parts.length > 6 ? ' …' : '') })}`;
    }

    /**
     * Conflicts as rows with a choice each (F603 a): keep mine, take the latest or not chosen, and the same for all of them; `picks`
     * holds the choices by conflict key ('*' for all, 'none' for a row left out of it) and `apply` merges again with them. An element
     * with several conflicts is one row, whose choice is that of all of them, with its conflicts under it. A row that `can` does not
     * take is plain text.
     * @param {any[]} list @param {Record<string, string>} picks @param {(x: any) => string} lineOf @param {((x: any) => boolean)|null} can null: nothing can be chosen here
     * @param {{row: string, theirs: string, apply?: () => void, busy?: boolean, tips?: boolean, nameOf?: (guid: string) => string, note?: {max: number, state: {text?: string, own?: boolean}, before?: string}}} o the rows' data
     *   attribute, the other side's name, the action, whether a row's tip gives its key, an element's label by its GlobalId, and the message of the version the choices are sent as (P-3060): the
     *   choices in words, which the person may write otherwise (`state.own`), after what was written `before`
     * @returns {{rows: HTMLElement[], controls: HTMLElement|null, asked: number}} asked: how many questions there are; what is not listed at once is opened under the list
     */
    function choiceList(list, picks, lineOf, can, o) {
      const groups = groupsOf(list); const shown = groups.slice(0, GROUPS); /** @type {(() => void)|null} */ let note = null;
      /** @type {{pick: any, keys: string[]}[]} */ const pickers = []; let row = 0;
      const own = (/** @type {string} */ key) => (picks[key] === 'ours' || picks[key] === 'theirs' ? picks[key] : picks[key] === 'none' ? '' : picks['*'] || '');
      const valueOf = (/** @type {string[]} */ keys) => { const first = own(keys[0]); return keys.every((k) => own(k) === first) ? first : ''; };
      const draw = () => { for (const p of pickers) p.pick.value = valueOf(p.keys); if (note) note(); };
      /** The rest of a long list, made when it is opened. @param {any[]} rest @param {(x: any) => any} make */
      const opened = (rest, make) => {
        const ul = h('ul', { class: 'dm-list dm-xs' }); const el = h('details', { class: 'dm-more', 'data-cde-merge-rest': String(rest.length) }, h('summary', { text: t('cde.merge.rest', { n: i18n.formatNumber(rest.length) }) }), ul);
        el.addEventListener('toggle', () => { if (/** @type {any} */ (el).open && !ul.firstChild) ul.append(...rest.map(make)); }); return el;
      };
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
      const groupRow = (/** @type {any} */ g) => {
        if (g.list.length === 1 && !g.cause) return rowOf(g.list[0], 'li');
        const keys = can ? g.list.filter(can).map((x) => String(x.key)) : [];
        return h('li', { class: 'dm-stack-xs', 'data-cde-merge-element': g.element ? g.element.guid : g.key, 'data-cde-merge-cause': g.cause ? g.cause.kind : null },
          h('div', { class: 'dm-choice-row' }, h('span', { class: 'dm-small dm-grow', text: headOf(g, o) }), keys.length ? picker(keys, { 'data-cde-merge-pick-element': g.element ? g.element.guid : g.key }) : null),
          h('details', { class: 'dm-more', open: g.list.length <= VALUES && g.list.every((/** @type {any} */ x) => thingWords.valuesOf(x)) ? '' : null }, h('summary', { text: t('cde.merge.group.rows', { n: g.list.length }) }),
            h('ul', { class: 'dm-list dm-xs' }, g.list.slice(0, ROWS).map((x) => rowOf(x, 'li'))),
            g.list.length > ROWS ? opened(g.list.slice(ROWS), (x) => rowOf(x, 'li')) : null));
      };
      const rows = shown.map(groupRow); const rest = groups.slice(GROUPS);
      if (rest.length) rows.push(h('li', {}, opened(rest, groupRow)));
      if (!pickers.length) return { rows, controls: null, asked: groups.length };
      /** The message of the version to come, with the choices in it, written again at each choice until the person writes in it. @param {any} of */
      function noteField(of) {
        const field = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('cde.send.message'), help: t('cde.merge.message.help', { n: i18n.formatNumber(of.max) }), 'data-cde-merge-message': '' }));
        const write = () => { if (!of.state.own) { of.state.text = [of.before || '', noteOf(list, picks, o.theirs, o.nameOf)].filter(Boolean).join('\n').slice(0, of.max); } field.value = of.state.text || ''; };
        field.addEventListener('input', () => { of.state.own = true; of.state.text = String(field.value || '').slice(0, of.max); });
        note = write; write(); return field;
      }
      const all = (/** @type {string} */ side) => {
        for (const k of Object.keys(picks)) delete picks[k]; picks['*'] = side; replace(said);
        // Nothing is settled unseen: the rest of the list is opened, and what stood there is named.
        const folded = rest.length ? /** @type {any} */ (rows[rows.length - 1].querySelector('details')) : null;
        if (folded && !folded.open) { folded.open = true; if (!folded.querySelector('li')) folded.dispatchEvent(new Event('toggle')); said.textContent = t('cde.merge.choice.all.said', { n: i18n.formatNumber(groups.length), m: i18n.formatNumber(rest.length), list: rest.map((g) => nameOfGroup(g, o.nameOf)).join(', ') }); }
        draw();
      };
      const controls = h('div', { class: 'dm-stack-sm', 'data-cde-merge-choices': String(list.filter((x) => can && can(x)).length) },
        h('p', { class: 'dm-help dm-xs', text: t(groups.some((g) => g.list.length > 1 || g.cause) ? 'cde.merge.choice.hint' : 'cde.merge.choice.hint.each') }),
        o.note ? noteField(o.note) : null,
        h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('cde.merge.choice.all.ours'), size: 'sm', title: t('cde.merge.choice.all.ours.hint'), 'data-cde-merge-all': 'ours', onClick: () => all('ours') }),
          basic.button({ label: t('cde.merge.choice.all.theirs'), size: 'sm', title: t('cde.merge.choice.all.theirs.hint'), 'data-cde-merge-all': 'theirs', onClick: () => all('theirs') }),
          basic.button({ label: t('cde.merge.choice.apply'), icon: 'combine', size: 'sm', loading: !!o.busy, title: t('cde.merge.choice.apply.hint'), 'data-cde-merge-apply': '',
            onClick: () => { if (Object.values(picks).some((v) => v === 'ours' || v === 'theirs')) { if (o.apply) o.apply(); } else said.textContent = t('cde.merge.choice.empty'); } })),
        // Beside the button, since a message at the edge of the window is easily missed (G717).
        said);
      return { rows, controls, asked: groups.length };
    }
    return { groupsOf, headOf, askOf, choiceWords, noteOf, choiceList };
  });
})();
