// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What Ändringar shows of its steps beside their words (P-419, P-113): who made each (by hand, by code or by the AI), whether the
 * AI's class was tried against a table of the person's, and the form that sends the change set back to the AI with a comment. The AI
 * then mends its own steps (ai/step-writer); those the person made stay. `namer` says the steps with their elements' names, the ids in the tips.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/change-steps', ['ui/base', 'ui/basic', 'ui/i18n', 'ai/write-tools', 'ai/step-names', 'data/element-names', 'ui/thing-words'], (base, basic, i18n, writeTools, stepNames, elementNames, thingWords) => {
    const { h, t } = base; const { classWord, wordsOf } = thingWords;
    const ICONS = { hand: 'pencil', code: 'code', ai: 'cpu' };
    /** What the steps that no code made were read from, in the badge's words. */
    const FROM = { sheet: 'sheet', drawing: 'drawing', schedule: 'file', costs: 'file', pictures: 'pictures', photos: 'pictures' };
    /** The marks of a step: none for one of an older draft, which does not say who made it. @param {any} op @returns {HTMLElement[]} */
    function marks(op) {
      const app = op && op.app; const out = [];
      if (!app || !ICONS[app.by]) return out;
      const from = app.by === 'code' && Object.prototype.hasOwnProperty.call(FROM, app.from) ? FROM[app.from] : app.by;
      out.push(h('dm-badge', { kind: app.by === 'ai' ? 'accent' : null, 'data-step-by': app.by, 'data-step-from': from === app.by ? null : from, 'data-tip': t('changes.by.' + from + '.tip'), text: t('changes.by.' + from) }));
      if (typeof app.table === 'string') out.push(h('dm-badge', { kind: app.table ? 'ok' : 'warn', 'data-step-table': app.table, 'data-tip': t(app.table ? 'changes.table.tip' : 'changes.table.none.tip'), text: app.table ? t('changes.table', { table: app.table }) : t('changes.table.none') }));
      return out;
    }
    const CHECKED = { waiting: 'loader-circle', done: 'check', failed: 'circle-alert', rests: 'link', untried: 'triangle-alert' };
    /** Where a step is in the queue of checks (ui/bearbeta/step-checks): a sign for one that waits or is checked, words for the others. @param {any} mark @param {boolean} [brief] what was found is said elsewhere @returns {HTMLElement|null} */
    function checked(mark, brief = false) {
      if (!mark) return null;
      const words = mark.state === 'rests' ? t('changes.check.step.rests', { step: i18n.formatNumber(mark.on + 1) }) : mark.state === 'failed' ? t(mark.why && !brief ? 'changes.check.step.failed' : 'changes.check.step.failed.plain', { why: mark.why }) : t(mark.state === 'untried' ? 'changes.check.failed' : 'changes.check.' + mark.state);
      const sign = D.require('ui/icons').icon(CHECKED[mark.state]); const quiet = mark.state === 'waiting' || mark.state === 'done';
      return h('span', { class: quiet ? 'dm-help' : mark.state === 'untried' ? 'dm-warn' : 'dm-error', 'data-step-check': mark.state, role: quiet ? 'img' : null, 'aria-label': quiet ? words : null, 'data-tip': quiet ? words : null }, sign, quiet ? null : ' ' + words);
    }
    /** All that a step holds, folded in, when its line in words has shortened a text or a list of it (P-2795). @param {any} op @returns {HTMLElement|null} */
    function whole(op) {
      const long = (/** @type {any} */ v) => (typeof v === 'string' ? v.length > 79 : Array.isArray(v) ? v.length > 8 || v.some(long) : !!v && typeof v === 'object' && (Object.keys(v).length > 8 || Object.values(v).some(long)));
      const { app, tool, ...rest } = op || {}; return Object.values(rest).some(long) ? D.require('ui/whole').folded(rest) : null;
    }
    /**
     * Who made the steps of a proposal under review, as its server gives it (`made_by`, one word for each step in their order): steps in
     * a row by the same maker as one line with the maker's mark. Null when the list is not one of known words.
     * @param {any} list @returns {HTMLElement|null}
     */
    function makers(list) {
      if (!Array.isArray(list) || !list.length || !list.every((by) => typeof by === 'string' && Object.prototype.hasOwnProperty.call(ICONS, by))) return null;
      const runs = [];
      list.forEach((by, i) => { const last = runs[runs.length - 1]; if (last && last.by === by) last.to = i + 1; else runs.push({ by, from: i + 1, to: i + 1 }); });
      const n = D.require('ui/i18n').formatNumber;
      return h('div', { class: 'dm-stack-xs', 'data-step-makers': list.join(',') },
        h('p', { class: 'dm-help dm-xs', text: t('changes.makers') }),
        h('ul', { class: 'dm-list dm-xs' }, runs.map((r) => h('li', { class: 'dm-small' }, h('span', { text: r.from === r.to ? t('changes.makers.step', { step: n(r.from) }) : t('changes.makers.steps', { from: n(r.from), to: n(r.to) }) }), ' ', ...marks({ app: { by: r.by } })))));
    }
    /**
     * What a proposal on the server does, step by step (P-699): the app's own words first when it holds the change set, then the
     * server's own lines, which are English, at most 200 and last how many more there are. All is text, never markup.
     * The server's lines are never read for what they say (P-2479).
     * @param {any} steps the trial's `steps` @param {string[]|null} own the app's words for the change set
     * @returns {HTMLElement|null}
     */
    function lines(steps, own) {
      const n = D.require('ui/i18n').formatNumber;
      const said = (Array.isArray(steps) ? steps : []).filter((x) => typeof x === 'string' && x.trim());
      const more = said.length && /^(…|\.\.\.) and \d+ more\b/.test(said[said.length - 1]) ? said.pop() : '';
      const mine = own || [];
      const part = (key, list, last, open, attrs, lang) => h('details', Object.assign({ class: 'dm-more', open: open || null }, attrs), h('summary', { class: 'dm-small', text: t(key, { n: n(list.length) }) }),
        h('ol', { class: 'dm-list dm-xs', lang }, list.map((x) => h('li', { text: x }))), last ? h('p', { class: 'dm-help dm-xs', lang, text: last }) : null);
      if (!mine.length && !said.length) return null;
      return h('div', { class: 'dm-stack-xs' },
        mine.length ? part('proposals.steps', mine, '', true, { 'data-proposal-steps': 'own' }) : null,
        said.length ? part('proposals.steps.server', said, more, !mine.length, { 'data-proposal-steps': 'server' }, 'en') : null);
    }
    /**
     * Skicka tillbaka till AI:n: a button that opens the comment, and the comment with its send button.
     * @param {any} s the panel's state: `back` {open, text} is kept there @param {{ready: boolean, send: () => void, render: () => void}} options
     *   ready: a provider is chosen and nothing runs
     */
    function backPart(s, options) {
      if (!s.changeset.ops.length) return null;
      const back = s.back;
      // Without an AI there is nobody to send them to: no grey button on every change made by hand.
      if (!options.ready && !s.busy && !back.open) return null;
      if (!back.open) return h('div', null, basic.button({ label: t('changes.back'), icon: 'undo-2', size: 'sm', variant: 'ghost', disabled: !options.ready, title: t('changes.back.tip'), 'data-changes-back': '', onClick: () => { back.open = true; options.render(); } }));
      const field = /** @type {any} */ (h('dm-input', { label: t('changes.back.comment'), rows: '3', placeholder: t('changes.back.placeholder'), 'data-changes-back-comment': '' }));
      field.value = back.text;
      const sendBtn = basic.button({ label: t('changes.back.send'), icon: 'cpu', size: 'sm', loading: s.busy, disabled: !options.ready || !back.text.trim(), title: t('changes.back.send.tip'), 'data-changes-back-send': '', onClick: options.send });
      field.addEventListener('input', () => { back.text = String(field.value || ''); sendBtn.disabled = !options.ready || !back.text.trim(); });
      field.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && options.ready && back.text.trim()) { ev.preventDefault(); options.send(); } });
      return h('div', { class: 'dm-stack-sm', 'data-changes-back-form': '' }, field,
        h('div', { class: 'dm-row-wrap' }, sendBtn, basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), size: 'sm', variant: 'ghost', disabled: s.busy, onClick: () => { back.open = false; options.render(); } })));
    }
    /**
     * Where an element lies on its storey, in words, by the storeys' plans as they are read: the middle of its line or its outline in the
     * storey's plane; '' when no plan has it. @param {any[]|null|undefined} storeys @param {number} id @returns {string}
     */
    function placeIn(storeys, id) {
      for (const st of storeys || []) {
        const x = (st.axes || []).find((/** @type {any} */ y) => y.id === id) || (st.outlines || []).find((/** @type {any} */ y) => y.id === id) || (st.fills || []).find((/** @type {any} */ y) => y.id === id);
        const pts = !x ? [] : Array.isArray(x.pts) ? x.pts : (x.rings || []).flat(); if (!pts.length) continue;
        const middle = (/** @type {number} */ k) => { const v = pts.map((/** @type {number[]} */ p) => p[k]); return i18n.formatNumber((Math.min(...v) + Math.max(...v)) / 2, { minimumFractionDigits: 1, maximumFractionDigits: 1 }); };
        return t('ai.change.thing.place', { x: middle(0), y: middle(1) });
      }
      return '';
    }
    /**
     * The words of a change set's steps with names for ids (ai/write-tools' describeParts). A name is read from the model once, and a line
     * drawn before it has come is filled in then.
     * What a step takes from another model (its `library`) is named from there. Two things the steps name alike are told apart by their storeys, or by
     * where they lie on the one they share (`placeOf`, P-1855).
     * @param {{datasetId: string, placeOf?: (id: number) => string|null, readPlaces?: () => Promise<any>, typeOf?: (guid: string) => any, along?: (op: any) => number|null, read?: (datasetId: string, keys: Array<number|string>) => Promise<Map<any, any>>, currency?: (datasetId: string) => Promise<string>, speed?: (datasetId: string) => Promise<{unit: number|null, own: Map<number|string, number|null>}>}} o
     */
    function namer(o) {
      /** @type {Map<number|string, any>} */ const known = new Map(); const waiting = new Set(); /** The lines drawn, which are said anew when another thing of the same words comes. */ const drawn = new Set(); /** @type {Promise<void>|null} */ let asking = null;
      const read = o.read || elementNames.read;
      /** The words of the things that several of the change set's steps name alike, by key; made anew when the steps or the names are others. */
      let alike = { ops: /** @type {any} */ (null), n: -1, known: -1, more: new Map(), placeless: false }; let placesAsked = false;
      function apart(ops) {
        if (alike.ops === ops && alike.n === ops.length && alike.known === known.size) return alike.more;
        const by = new Map(); const more = new Map(); let placeless = false;
        for (const op of ops) for (const key of stepNames.keysOf(op)) { const x = known.get(key); const text = x && x.id && !x.library ? wordsOf(x) : ''; if (text) by.set(text, (by.get(text) || new Map()).set(x.id, x)); }
        for (const same of by.values()) {
          if (same.size < 2) continue;
          const storeys = new Set([...same.values()].map((x) => x.storey)); const places = new Map([...same.keys()].map((id) => [id, (o.placeOf && o.placeOf(id)) || '']));
          for (const x of same.values()) more.set(x.id, [storeys.size > 1 && x.storey && (x.name || x.type) ? x.storey : '', [...same.values()].some((y) => y !== x && y.storey === x.storey) ? places.get(x.id) : ''].filter(Boolean).join(', '));
          placeless = placeless || [...places.values()].some((v) => !v);
        }
        alike = { ops, n: ops.length, known: known.size, more, placeless };
        return more;
      }
      const nameOf = (ops) => (key) => {
        if (stepNames.REF.test(String(key))) {
          const made = writeTools.madeAs(ops, String(key));
          const said = (/** @type {string} */ what) => t('ai.change.thing.step', { what, n: made.step });
          return made && { text: said(wordsOf(made) || t('ai.change.thing.new')), many: wordsOf(made) ? null : (/** @type {number} */ n) => said(t('ai.change.thing.news', { n: i18n.formatNumber(n) })), name: made.name ? said(made.name) : '', word: made.cls ? classWord(made.cls) : '', tip: String(key) };
        }
        const x = known.get(key); const place = x ? apart(ops).get(x.id) : ''; const text = x ? wordsOf(x) + (place ? ` (${place})` : '') : '';
        // A type of a library stands after the word type in its step.
        const word = !x || !x.cls ? '' : x.library && /(Type|Style)$/i.test(x.cls) ? D.inline(t('model.types.type')) : thingWords.kindOf(x.cls, x.kind);
        return text ? { text, name: (x.name || x.type) && (x.name || x.type) + (place ? ` (${place})` : ''), word, tip: [x.cls, '#' + x.id, x.guid ? 'GlobalId ' + x.guid : '', x.storey].filter(Boolean).join(' · ') } : null;
      };
      // A door or window that slides in its wall says how far, not by x and y (P-1489).
      const said = (op) => { const d = o.along ? o.along(op) : null; return d === null ? op : Object.assign({}, op, { along: d }); };
      // A price is said in the currency an earlier step gives, else in the model's own, read when the first price is.
      let money = /** @type {string|null} */ (null);
      const priced = (op) => (op.costs || op.values || []).some((/** @type {any} */ v) => v && typeof v.amount === 'number');
      const asks = (op) => money === null && priced(op);
      const inMoney = (op, ops) => {
        if (!priced(op) || op.currency) return op;
        const at = ops.indexOf(op); const given = (at < 0 ? ops : ops.slice(0, at)).filter((x) => x.currency).pop(); const currency = given ? given.currency : money;
        return currency ? Object.assign({}, op, { currency }) : op;
      };
      // A road's speed is said in km/h too where the file says which unit it is in, read when the first one is.
      let speed = /** @type {any} */ (null);
      const speeds = (op) => op.tool === 'set_properties' && !!op.properties && typeof op.properties.DesignSpeed === 'number';
      const inSpeed = (op) => {
        if (!speed || !speeds(op)) return op;
        // Things in different units have none in common to say.
        const units = new Set((op.ids || []).map((/** @type {any} */ id) => (speed.own.has(id) ? speed.own.get(id) : speed.unit))); const [one] = units;
        return units.size === 1 && one ? Object.assign({}, op, { speedUnit: one }) : op;
      };
      /** What a load is on, for its unit: of the step that made the part, else by the part's class in the model (G421). @param {any} key @param {any[]} ops @returns {''|'point'|'line'|'area'} */
      const liesOn = (key, ops) => {
        const made = stepNames.REF.test(String(key)) ? ops.find((x) => x.ref === key) : null;
        if (made) return made.tool === 'create_structural_load' ? (typeof made.distance === 'number' ? 'point' : liesOn(made.on, ops)) : made.outline ? 'area' : made.start ? 'line' : made.at ? 'point' : '';
        const cls = String((known.get(key) || {}).cls || ''); return /^IfcStructural(Surface|Planar)/i.test(cls) ? 'area' : /^IfcStructural(Curve|Linear)(Member|Action)/i.test(cls) ? 'line' : /^IfcStructuralPoint/i.test(cls) ? 'point' : '';
      };
      const onWhat = (op, ops) => { const lies = op.tool === 'create_structural_load' ? liesOn(op.on, ops) : op.tool === 'edit_structural_item' && (op.force || op.moment || op.coordinates || op.projected !== undefined) ? liesOn(op.id, ops) : ''; return lies ? Object.assign({}, op, { lies }) : op; };
      /** Things of the same words after each other said once, with how many they are. @param {any[]} list */
      const folded = (list) => {
        const out = /** @type {any[]} */ ([]);
        for (const x of list) {
          const was = out[out.length - 2];
          if (typeof x !== 'string' && x.many && out[out.length - 1] === ', ' && was && was.many && was.of === x.text) { out.pop(); out[out.length - 1] = Object.assign({}, was, { n: was.n + 1, text: was.many(was.n + 1), tip: was.tip + ', ' + x.tip }); }
          else out.push(typeof x === 'string' || !x.many ? x : Object.assign({}, x, { n: 1, of: x.text }));
        }
        return out;
      };
      /** In German a step begins with what it is about, so an article may come first: it takes a capital there. @param {any[]} parts */
      const begun = (parts) => {
        const x = parts[0]; const text = typeof x === 'string' ? x : (x && x.text) || '';
        if (!/^(die|der|das|den|dem|eine?|einen) /.test(text)) return parts;
        const big = text.charAt(0).toUpperCase() + text.slice(1); return [typeof x === 'string' ? big : Object.assign({}, x, { text: big }), ...parts.slice(1)];
      };
      const partsOf = (op, ops) => begun(folded(writeTools.describeParts(onWhat(said(inSpeed(inMoney(op, ops))), ops), o.typeOf, nameOf(ops))));
      /** Asks for the names not read yet; those not found are not asked for again until the change set is another. @param {any[]} ops */
      async function ready(ops) {
        while (asking) await asking;
        if (ops.some(asks)) money = await Promise.resolve().then(() => (o.currency || elementNames.currency)(o.datasetId)).catch(() => '');
        if (speed === null && ops.some(speeds)) speed = await Promise.resolve().then(() => (o.speed || elementNames.speed)(o.datasetId)).catch(() => ({ unit: null, own: new Map() }));
        const keys = Array.from(new Set(ops.flatMap((op) => stepNames.keysOf(op)))).filter((k) => !stepNames.REF.test(String(k)) && !known.has(k));
        if (!keys.length) { await placed(ops); return; }
        asking = Promise.resolve().then(() => read(o.datasetId, keys)).catch(() => new Map()).then((found) => beyond(ops, keys, found)).then((found) => { for (const k of keys) known.set(k, found.get(k) || null); asking = null; });
        await asking; await placed(ops);
      }
      /** The storeys' plans read, once, when two things of the steps are to be told apart by their places. @param {any[]} ops */
      async function placed(ops) {
        if (!o.readPlaces || placesAsked) return;
        apart(ops); if (!alike.placeless) return;
        placesAsked = true; await Promise.resolve().then(() => o.readPlaces && o.readPlaces()).catch(() => {}); alike.n = -1;
      }
      /** The names of what the steps take from other models, for the keys the model itself does not have. @param {any[]} ops @param {any[]} keys @param {Map<any, any>} found */
      async function beyond(ops, keys, found) {
        for (const library of new Set(ops.map((op) => op && op.library).filter(Boolean).map(String))) {
          const left = keys.filter((k) => !found.get(k) && ops.some((op) => String(op.library || '') === library && stepNames.keysOf(op).includes(k))); if (!left.length) continue;
          const got = await Promise.resolve().then(() => read(library, left)).catch(() => new Map());
          for (const k of left) {
            const type = !got.get(k) && D.has('data/type-library') ? D.require('data/type-library').typeIn(library, String(k)) : null;
            const x = got.get(k) || (type ? { id: 0, guid: type.guid, cls: type.ifcClass, name: type.name || '', type: '', storey: '' } : null); if (x) found.set(k, Object.assign({}, x, { library }));
          }
        }
        return found;
      }
      const fill = (el, op, ops) => { base.replace(el, partsOf(op, ops).map((x) => (typeof x === 'string' ? document.createTextNode(x) : h('span', { 'data-tip': x.tip, 'data-step-thing': '', text: x.text })))); };
      return {
        ready,
        /** The step's words as one text, by what has been read. @param {any} op @param {any[]} ops */
        text: (op, ops) => partsOf(op, ops).map((x) => (typeof x === 'string' ? x : x.text)).join(''),
        /** Every thing the step names, also those its words shorten away, with its ids: what is approved is seen whole (P-3051). @param {any} op @param {any[]} ops @returns {Array<{text: string, id: string}>} */
        things: (op, ops) => stepNames.keysOf(op).filter((k) => !stepNames.REF.test(String(k))).map((k) => { const x = nameOf(ops)(k); return { text: x ? x.text : t('approve.things.unknown'), id: x ? x.tip : typeof k === 'number' ? '#' + k : 'GlobalId ' + k }; }),
        /** The step's words as an element. @param {any} op @param {any[]} ops */
        line(op, ops) {
          const el = h('span', { 'data-step-words': '' }); const own = [el, op, ops]; fill(el, op, ops); drawn.add(own);
          if (asks(op) || stepNames.keysOf(op).some((k) => !stepNames.REF.test(String(k)) && !known.has(k))) {
            waiting.add(own);
            if (waiting.size === 1) setTimeout(async () => { const now = Array.from(waiting); waiting.clear(); await ready(now.flatMap((w) => [w[1]])); await placed(now[now.length - 1][2]); for (const w of now) fill(w[0], w[1], w[2]);
              for (const w of drawn) if (!w[0].isConnected) drawn.delete(w); else if (!now.includes(w) && apart(w[2]).size) fill(w[0], w[1], w[2]); }, 0);
          }
          return el;
        },
        /** After the model has changed: its ids may name others. */
        forget() { known.clear(); money = null; alike.n = -1; placesAsked = false; },
      };
    }
    return { marks, checked, whole, makers, lines, backPart, namer, placeIn, wordsOf };
  });
})();
