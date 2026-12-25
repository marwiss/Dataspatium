// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A comparison of two versions of a model (data/model-diff) told so that people can read it on (P-1830, P-1831): the change that nearly
 * all changed elements share gathered in one (`tally`), a table with a row per change for a spreadsheet (`rows`), and sentences for an
 * e-mail or minutes (`sentences`). Pure: it takes the comparison and gives columns, rows and text.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/diff-words', ['ui/i18n'], (i18n) => {
    const { t } = i18n;
    /** A change is common when at least this many elements have it, and at least this share of the changed. */
    const FEWEST = 5; const SHARE = 0.8;
    /** So many different values of one field are kept apart; a field with more has no value in common. */
    const VALUES = 200;
    /** The most elements told of in sentences. */
    const TOLD = 200;
    const empty = (v) => v === null || v === undefined || v === '';
    const text = (v) => (empty(v) ? '' : String(v));
    /** What makes a change one with another's: the move itself for a placement, else the values. @param {any} f a field of the comparison */
    const keyOf = (f) => (f.by !== undefined ? 'by ' + f.by : text(f.there) + '\u0000' + text(f.here));
    const sideOf = (f) => (empty(f.there) ? 'new' : empty(f.here) ? 'gone' : '');
    /** Fields whose values are the element's own, so that new ones on every element say one thing: properties and the GlobalId. */
    const own = (name) => name === 'GlobalId' || name.includes('.');

    /** Counts the changes of the elements added, and says at the end which are common. */
    function tally() {
      const names = new Map(); let elements = 0;
      /** @param {any[]} fields every field of one changed element */
      function add(fields) {
        elements++;
        for (const f of fields) {
          let x = names.get(f.name);
          if (!x) { x = { n: 0, new: 0, gone: 0, values: new Map() }; names.set(f.name, x); }
          x.n++; const side = sideOf(f); if (side) x[side]++;
          const key = keyOf(f); const had = x.values.get(key);
          if (had) had.n++; else if (x.values.size < VALUES) x.values.set(key, { n: 1, f });
        }
      }
      /**
       * @returns {Array<{name: string, kind: 'same'|'new'|'gone'|'each', n: number, here: any, there: any, by?: string}>} same: from one
       *   value to one other; new and gone: a property only here or only there, with its own value on each; each: its own change on each
       */
      function common() {
        const out = []; const least = Math.max(FEWEST, SHARE * elements);
        for (const [name, x] of names) {
          const top = Array.from(x.values.values()).sort((p, q) => q.n - p.n)[0];
          if (top.n >= least) out.push(Object.assign({ name, kind: 'same', n: top.n, here: top.f.here, there: top.f.there }, top.f.by === undefined ? {} : { by: top.f.by }));
          else if (own(name) && x.new >= least) out.push({ name, kind: 'new', n: x.new, here: null, there: null });
          else if (own(name) && x.gone >= least) out.push({ name, kind: 'gone', n: x.gone, here: null, there: null });
          else if (own(name) && x.n - x.new - x.gone >= least) out.push({ name, kind: 'each', n: x.n - x.new - x.gone, here: null, there: null });
        }
        return out.sort((p, q) => q.n - p.n);
      }
      return { add, common };
    }
    /** Whether an element's change is the common one. @param {any} c of `common` @param {any} f */
    const isOf = (/** @type {any} */ c, /** @type {any} */ f) => c.name === f.name && (c.kind === 'same' ? keyOf(c) === keyOf(f) : c.kind === 'each' ? !sideOf(f) : sideOf(f) === c.kind);

    /** Whether an element has only what nearly all share, and nothing of its own. @param {any[]} common @param {any} e */
    const onlyShared = (common, e) => common.length > 0 && e.fields.length > 0 && !e.moreFields && e.fields.every((/** @type {any} */ f) => common.some((c) => isOf(c, f)));

    /** A field in words: a property as it is called in the file, the table's columns and the place and the shape in the user's language. */
    function nameOf(name) {
      for (const key of ['compare.name.' + name, 'model.col.' + name]) if (i18n.has(key)) return t(key);
      return String(name);
    }
    const valueOf = (v) => (empty(v) ? '–' : String(v));
    /** A common change in one sentence. @param {any} c */
    function commonText(c) {
      const name = nameOf(c.name); const n = i18n.formatNumber(c.n);
      if (c.kind !== 'same') return t('compare.common.' + c.kind, { name, n });
      if (c.by !== undefined) return t('compare.common.by.' + c.name, { by: c.by, n });
      if (sideOf(c) === 'new') return t('compare.common.new.same', { name, here: valueOf(c.here), n });
      if (sideOf(c) === 'gone') return t('compare.common.gone.same', { name, there: valueOf(c.there), n });
      return t('compare.common.same', { name, there: valueOf(c.there), here: valueOf(c.here), n });
    }

    /** What is compared beside the elements, kind by kind: the groups (data/group-diff), and the templates, schedules and costs (data/plan-diff). @param {any} diff @returns {Array<[string, any]>} */
    const besides = (diff) => [.../** @type {Array<[string, any]>} */ (diff.groups ? [['groups', diff.groups]] : []), ...Object.entries(diff.plans || {})].filter(([, g]) => g.onlyHere.length + g.onlyThere.length + g.changed.length > 0);
    /** What the files hold of planning and is not compared (`apart` of data/model-diff), a sentence each. @param {any} diff @returns {string[]} */
    function apart(diff) {
      const has = diff.apart || []; const n = i18n.formatNumber; const kinds = has.filter((x) => x.kind !== 'baselines');
      return (kinds.length ? [t('compare.scope.apart', { what: kinds.map((x) => t('compare.scope.count', { what: t('compare.scope.' + x.kind), here: n(x.here), there: n(x.there) })).join(', ') })] : [])
        .concat(has.length > kinds.length ? [t('compare.scope.baselines')] : []);
    }
    /** The comparison with what differs beside the elements after them; the counts stay the elements'. @param {any} diff */
    const withGroups = (diff) => besides(diff).reduce((d, [, g]) => Object.assign({}, d, { onlyHere: d.onlyHere.concat(g.onlyHere), onlyThere: d.onlyThere.concat(g.onlyThere), changed: d.changed.concat(g.changed) }), diff);
    /**
     * The comparison as a table: a row per element added or removed, and per change of an element, with the value before and after.
     * @param {any} diff data/model-diff's @param {{from?: 'here'|'there'}} [options] from: the version the changes start from
     * @returns {{columns: Array<{name: string, type: string}>, rows: any[][]}}
     */
    function rows(diff, options = {}) {
      diff = withGroups(diff);
      const back = options.from === 'here'; const out = [];
      const who = (e) => [e.guid, e.typ, e.namn, e.vaning];
      const whole = (list, kind) => { for (const e of list) out.push([t('compare.kind.label.' + kind)].concat(who(e), ['', '', ''])); };
      whole(back ? diff.onlyHere : diff.onlyThere, 'removed');
      for (const e of diff.changed) {
        for (const f of e.fields) out.push([t('compare.kind.label.changed')].concat(who(e), [nameOf(f.name), text(back ? f.here : f.there), text(back ? f.there : f.here)]));
        if (!e.fields.length) out.push([t('compare.kind.label.changed')].concat(who(e), ['', '', '']));
      }
      whole(back ? diff.onlyThere : diff.onlyHere, 'added');
      for (const e of diff.renewed || []) out.push([t(e.sure ? 'compare.anew.sure' : 'compare.anew.unsure')].concat(who(e), [nameOf('GlobalId'), back ? e.guid : e.guidThere, back ? e.guidThere : e.guid]));
      return { columns: ['change', 'guid', 'class', 'name', 'storey', 'what', 'before', 'after'].map((k) => ({ name: t('compare.csv.' + k), type: 'text' })), rows: out };
    }

    /** One line of plain text: what a file says never breaks the line or hides a character. @param {any} v */
    const plain = (v) => text(v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ').replace(/ {2,}/g, ' ').trim();
    /** An element in words. */
    const elementOf = (e) => t(e.vaning ? 'compare.text.element.storey' : 'compare.text.element', { what: plain([e.typ, e.namn, e.within ? `(${e.within})` : ''].filter(Boolean).join(' ')) || plain(e.guid), storey: plain(e.vaning) });
    /**
     * The comparison as sentences, a line each. @param {any} diff @param {{name: string, from?: 'here'|'there', most?: number}} options name: this version's
     * @returns {string}
     */
    function sentences(diff, options) {
      const back = options.from === 'here'; const most = options.most || TOLD; const c = diff.counts; const lines = [];
      const n = (k) => i18n.formatNumber(back ? { added: c.onlyThere, removed: c.onlyHere, changed: c.changed }[k] : { added: c.onlyHere, removed: c.onlyThere, changed: c.changed }[k]);
      const names = back ? { from: options.name, to: diff.other.label } : { from: diff.other.label, to: options.name };
      lines.push(t('compare.text.head', { from: plain(names.from), to: plain(names.to), added: n('added'), removed: n('removed'), changed: n('changed') }));
      const common = diff.common || [];
      const turn = (x) => (back ? Object.assign({}, x, { here: x.there, there: x.here, kind: { new: 'gone', gone: 'new' }[x.kind] || x.kind }) : x);
      for (const x of common) lines.push(plain(commonText(turn(x))));
      const anew = diff.anew; if (anew && anew.sure + anew.unsure) lines.push(t('compare.anew.said', { sure: i18n.formatNumber(anew.sure), unsure: i18n.formatNumber(anew.unsure) }));
      let left = most; let more = 0; const all = withGroups(diff);
      const say = (line) => { if (left > 0) { left--; lines.push(line); } else more++; };
      for (const e of back ? all.onlyHere : all.onlyThere) say(t('compare.text.removed', { element: elementOf(e) }));
      for (const e of all.changed) {
        const fields = e.fields.filter((f) => !common.some((x) => isOf(x, f)));
        if (!fields.length && e.fields.length) continue;
        say(t(e.unsure ? 'compare.text.changed.unsure' : 'compare.text.changed', { element: elementOf(e), what: fields.map((f) => { const x = turn(f); return t('compare.text.field', { name: plain(nameOf(f.name)), there: plain(valueOf(x.there)), here: plain(valueOf(x.here)) }); }).join('; ') || t('compare.text.instances') }));
      }
      for (const e of back ? all.onlyThere : all.onlyHere) say(t('compare.text.added', { element: elementOf(e) }));
      more += Math.max(0, c.onlyHere - diff.onlyHere.length) + Math.max(0, c.onlyThere - diff.onlyThere.length) + Math.max(0, c.changed - diff.changed.length);
      if (more) lines.push(t('compare.text.more', { n: i18n.formatNumber(more) }));
      if (diff.server) lines.push(t('compare.shapes.server'));
      if (diff.renamed && diff.renamed.length) lines.push(t('compare.renamed.server', { n: diff.renamed.length }));
      if (diff.shapes && diff.shapes.unsure) lines.push(t('compare.shapes.unsure', { n: i18n.formatNumber(diff.shapes.unsure) }));
      lines.push(...apart(diff));
      return lines.join('\n');
    }
    return { FEWEST, SHARE, TOLD, tally, isOf, onlyShared, nameOf, valueOf, commonText, besides, apart, rows, sentences };
  });
})();
