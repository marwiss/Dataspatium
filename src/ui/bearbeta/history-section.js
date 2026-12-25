// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Historik in the inspector (P-844): what became of the chosen element from version to version, when and by whom. Saved versions are
 * opened when the person asks for it, since each is a whole file; a model from a server that keeps its versions can ask it too, on a
 * button of its own: all versions in one answer where the server keeps the elements' histories, else a page of versions at a time.
 * The facts are data/element-history's. A row says what changed since the version before, who the file (its
 * IfcOwnerHistory) or the server names, and the time; nobody is named where neither does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/history-section', ['ui/base', 'ui/basic', 'data/element-history', 'data/guid-moves', 'ui/sign-in'], (base, basic, history, guidMoves, signIn) => {
    const { h, t, i18n, replace } = base;
    const FIELDS = 8;
    const value = (v) => (v === null || v === undefined || v === '' ? '–' : String(v).length > 60 ? String(v).slice(0, 57) + '…' : String(v));
    /**
     * A field as the person reads it elsewhere: a quantity or a property by the app's word for it, a number rounded and with its unit
     * where the name tells which it is (G720). @param {{name: string, there: any, here: any}} f
     */
    function said(f) {
      const m = /^(?:Qto|Pset)_\w+\.(\w+)$/.exec(String(f.name)); const quantity = /^Qto_/.test(String(f.name));
      const word = m && i18n.has('ifcvalue.' + m[1]) ? t('ifcvalue.' + m[1]) : '';
      const unit = !quantity || !m ? '' : /Area$/.test(m[1]) ? 'm²' : /Volume$/.test(m[1]) ? 'm³' : /Weight$/.test(m[1]) ? 'kg' : '';
      const of = (/** @type {any} */ v) => (v !== null && v !== '' && typeof v !== 'boolean' && /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(String(v)) && (quantity || /\./.test(String(v))) ? `${i18n.formatNumber(Number(v), { maximumFractionDigits: 3 })}${unit ? ' ' + unit : ''}` : value(v));
      return { name: word || D.require('data/diff-words').nameOf(f.name), there: of(f.there), here: of(f.here) };
    }
    const date = (ts) => (ts ? i18n.formatDateTime(ts) : '');

    /** @param {{dataset: () => any, element: () => {id: number, guid: string}|null}} o the model shown and the element chosen alone */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-history-section': '' });
      /** What is shown, for one element of one version of the model. */
      let s = fresh('');
      function fresh(key) { return { key, busy: '', error: '', /** @type {any} */ here: null, /** @type {any} */ server: null, none: false }; }
      const keyOf = (ds, x) => `${ds.id}:${ds.updatedAt || ''}:${x.guid}`;
      const cdeOf = (ds) => { const cde = ds && ds.source && ds.source.cde; return cde && cde.connectorId && cde.documentId ? cde : null; };

      /** Drawn for the element chosen; another element starts afresh, and what was being read for the former stops. */
      function sync() {
        const ds = o.dataset(); const x = o.element();
        const key = ds && x && x.guid ? keyOf(ds, x) : '';
        if (key !== s.key || !el.childNodes.length) { if (key !== s.key) s = fresh(key); draw(); }
      }
      function progress(text) { s.busy = text; const bar = el.querySelector('[data-history-progress]'); if (bar) bar.setAttribute('label', text); else draw(); }
      /** Runs a reading; its answer is thrown away when another element is chosen meanwhile. @param {(mine: any) => Promise<void>} job */
      async function during(job) {
        if (s.busy) return;
        const mine = s; mine.error = ''; progress(t('elhistory.reading'));
        try { await job(mine); } catch (err) { mine.error = String((err && err.message) || err); D.log('element-history', err); }
        mine.busy = '';
        if (mine === s) draw();
      }
      const readHere = () => during(async (mine) => {
        const ds = o.dataset(); const x = o.element();
        if (!ds || !x) return;
        mine.here = await history.read(ds.id, x.guid, { stopped: () => mine !== s, onProgress: (done, total) => { if (mine === s) progress(t('elhistory.reading.n', { done: i18n.formatNumber(done + 1), total: i18n.formatNumber(total) })); } });
      });
      const readServer = () => during(async (mine) => {
        const ds = o.dataset(); const x = o.element(); const cde = cdeOf(ds);
        if (!cde || !x) return;
        const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
        const connector = await signIn.ensure(cde.connectorId, { host: cde.host, opencde });
        const names = history.namesOf(x.guid, await guidMoves.of(ds.id));
        const unit = ((ds.model && ds.model.units) || {}).LENGTHUNIT;
        const whole = mine.server && !mine.server.whole ? null : await history.readWhole(opencde, connector, cde.documentId, names, { unit, stopped: () => mine !== s });
        if (whole) { mine.server = whole; return; }
        const had = mine.server && !mine.server.whole ? mine.server : null;
        const got = await history.readServer(opencde, connector, cde.documentId, names, { unit, skip: had ? had.read : 0, stopped: () => mine !== s, onProgress: (done, total) => { if (mine === s) progress(t('elhistory.reading.n', { done: i18n.formatNumber(done + 1), total: i18n.formatNumber(total) })); } });
        if (!got) { mine.none = true; return; }
        mine.server = had ? Object.assign(got, { rows: had.rows.concat(got.rows), same: had.same + got.same }) : got;
      });

      const fieldList = (fields) => (fields.length ? h('ul', { class: 'dm-list dm-xs' }, fields.slice(0, FIELDS).map((f) => h('li', { 'data-tip': String(f.name), text: t('compare.field', said(f)) })),
        fields.length > FIELDS ? h('li', { class: 'dm-help', text: t('compare.more', { n: i18n.formatNumber(fields.length - FIELDS) }) }) : null) : null);
      /** Who the file names: the person, else the program, with the time it gives. */
      function ownerText(w) {
        if (!w) return '';
        const at = date(w.at);
        return w.who ? t(at ? 'elhistory.by.at' : 'elhistory.by', { who: w.who, app: w.app || '–', date: at }) : w.app ? t(at ? 'elhistory.app.at' : 'elhistory.app', { app: w.app, date: at }) : at ? t('elhistory.at', { date: at }) : '';
      }
      const nameOf = (r) => (r.n === null ? t('elhistory.now') : r.label || t('datasets.version.n', { n: String(r.n) }));
      const hereRow = (r) => h('li', { class: 'dm-stack-xs', 'data-history-row': r.kind, 'data-history-version': r.n === null ? 'now' : String(r.n) },
        h('strong', { class: 'dm-small', text: t('elhistory.kind.' + r.kind) }),
        h('span', { class: 'dm-small', text: [nameOf(r), r.server ? t('elhistory.server.version', { n: String(r.server) }) : '', r.since ? t('elhistory.between', { from: date(r.since), to: date(r.ts) }) : date(r.ts)].filter(Boolean).join(' · ') }),
        ownerText(r.owner) ? h('span', { class: 'dm-help dm-small', 'data-history-owner': '', text: ownerText(r.owner) }) : null, fieldList(r.fields));
      const serverRow = (r) => h('li', { class: 'dm-stack-xs', 'data-history-server-row': r.kind },
        h('strong', { class: 'dm-small', text: t('elhistory.kind.' + r.kind) }),
        h('span', { class: 'dm-small', text: [t('elhistory.server.version', { n: String(r.version) }), r.approved && r.approved !== r.author ? t('elhistory.server.proposed', { who: r.author, by: r.approved }) : r.author, date(r.ts), r.subject].filter(Boolean).join(' · ') }), fieldList(r.fields),
        !r.fields.length && r.approved !== undefined && (r.kind === 'changed' || r.kind === 'returned') ? h('span', { class: 'dm-help dm-small', text: t('elhistory.server.' + r.kind) }) : null);
      const numbers = (/** @type {number[]} */ list) => ({ n: list.length, list: i18n.listOf(history.rangesOf(list)) });
      /** What stands under the rows of the server's own history: that none has the element, and the versions that say nothing (yet). */
      const wholeWords = (/** @type {any} */ g) => [
        !g.rows.length && !g.waiting.length ? h('p', { class: 'dm-help dm-small', 'data-history-server-nothing': '', text: t('elhistory.server.nothing') }) : null,
        g.waiting.length ? h('p', { class: 'dm-help dm-small', 'data-history-server-waiting': String(g.waiting.length), text: t('elhistory.server.waiting', numbers(g.waiting)) }) : null,
        g.untold.length ? h('p', { class: 'dm-help dm-small', 'data-history-server-untold': String(g.untold.length), text: t('elhistory.server.untold', numbers(g.untold)) }) : null];

      function draw() {
        const ds = o.dataset(); const x = o.element();
        if (!ds || !x || !x.guid) { replace(el, h('p', { class: 'dm-help dm-small', text: t('elhistory.noguid') })); return; }
        const parts = []; const cde = cdeOf(ds); const g = s.here;
        if (s.busy) parts.push(h('dm-progress', { indeterminate: true, label: s.busy, 'data-history-progress': '' }));
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }));
        if (!g) parts.push(h('p', { class: 'dm-help dm-small', text: t('elhistory.hint') }));
        else {
          parts.push(g.rows.length ? h('ol', { class: 'dm-list dm-stack-sm', 'aria-label': t('elhistory.title'), 'data-history-rows': String(g.rows.length) }, g.rows.map(hereRow)) : null,
            g.versions < 2 ? h('p', { class: 'dm-help dm-small', 'data-history-alone': '', text: t('elhistory.alone') }) : g.same ? h('p', { class: 'dm-help dm-small', text: t('elhistory.same', { n: g.same }) }) : null,
            g.older ? h('p', { class: 'dm-help dm-small', text: t('elhistory.older', { n: g.older }) }) : null);
          if (g.steps.length) parts.push(h('h4', { text: t('elhistory.steps') }), h('ul', { class: 'dm-list dm-xs', 'data-history-steps': String(g.steps.length) }, g.steps.map((x2) => h('li', { text: [date(x2.ts), x2.by, x2.text].filter(Boolean).join(' · ') }))));
        }
        if (s.server) parts.push(h('h4', { text: t('elhistory.server.title', { host: cde ? cde.host || '' : '' }) }),
          s.server.rows.length ? h('ol', { class: 'dm-list dm-stack-sm', 'data-history-server': String(s.server.rows.length) }, s.server.rows.map(serverRow)) : null,
          ...(s.server.whole ? wholeWords(s.server) : [h('p', { class: 'dm-help dm-small', text: t('elhistory.server.read', { read: i18n.formatNumber(s.server.read), total: i18n.formatNumber(s.server.total), same: i18n.formatNumber(s.server.same) }) }),
          s.server.unchanged.length ? h('p', { class: 'dm-help dm-small', 'data-history-server-unchanged': String(s.server.unchanged.length), text: t('elhistory.server.unchanged', { n: s.server.unchanged.length, list: i18n.listOf(history.rangesOf(s.server.unchanged)) }) }) : null]));
        if (s.none) parts.push(h('p', { class: 'dm-help dm-small', 'data-history-server-none': '', text: t('elhistory.server.none') }));
        const again = s.server && s.server.whole && s.server.waiting.length > 0; const more = s.server && !s.server.whole && s.server.read < s.server.total;
        parts.push(h('div', { class: 'dm-row-wrap' },
          g ? null : basic.button({ label: t('elhistory.read'), icon: 'history', size: 'sm', title: t('elhistory.read.hint'), disabled: !!s.busy, 'data-history-read': '', onClick: readHere }),
          cde && !s.none && (!s.server || more || again) ? basic.button({ label: t(more ? 'elhistory.server.more' : again ? 'elhistory.server.again' : 'elhistory.server'), icon: again ? 'refresh-cw' : 'download', size: 'sm', title: t('elhistory.server.hint', { host: cde.host || '' }), disabled: !!s.busy, 'data-history-server-read': '', onClick: signIn.onPress(cde.connectorId, readServer) }) : null));
        if (g || (s.server && !s.server.whole)) parts.push(h('p', { class: 'dm-help dm-xs', text: t('elhistory.note') }));
        replace(el, ...parts);
      }
      return { el, sync, readHere, readServer };
    }
    return { create };
  });
})();
