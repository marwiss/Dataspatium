// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A document's history on a server as rows with its branches (P-3094, P-3060): each version with who, when, what it was made on, how it
 * came in (straight, merged by the server, after a settled conflict) and what its sender wrote; beside the rows the line of the versions
 * and the branches of the uploads that came on an older one (data/version-history). A row that is chosen shows the whole message. A
 * server that does not give a version's message in the history (Dataregium 0.5.0) is asked for it when the row comes into view, a few at
 * a time. The lines are drawn with the row itself, so they hold at any width and text size.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/history-list', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    const AT_ONCE = 3;
    const COLOURS = 7;
    /** What a point is and how it came in, in sentences. @param {{entry: any, builtOn: number|null, into: number|null, met: number|null}} x @param {(at: string|null) => boolean} expired */
    function how(x, expired) {
      const e = x.entry; const out = [];
      if (x.builtOn) out.push(t('compare.history.how.on', { n: String(x.builtOn) }));
      else if (e.kind === 'version' && e.versionIndex === 1) out.push(t('compare.history.how.first'));
      if (e.kind === 'version' && e.resolves) out.push(t('compare.history.how.settles', { n: String(x.met || '–') }));
      else if (e.kind === 'version' && e.mergedWith) out.push(t('compare.history.how.merged', { n: String(e.mergedWith), settled: e.settled ? t('compare.history.version.merged.owner', { n: e.settled }) : '' }));
      if (e.kind === 'conflict') {
        const date = e.expiresAt ? i18n.formatDateTime(e.expiresAt) : '';
        out.push(x.into ? t('compare.history.how.settled', { n: String(x.into) }) : !date ? t('compare.history.how.settled.later') : t(expired(e.expiresAt) ? 'compare.history.how.gone' : 'compare.history.how.kept', { date }));
      }
      return out.join(' ');
    }
    /** A row's heading. @param {any} e */
    const title = (e) => t(e.kind === 'upload' && !e.versionIndex ? 'compare.history.row.upload.alone' : 'compare.history.row.' + e.kind, { n: String(e.versionIndex || e.mergedWith || '–') });

    /**
     * @param {{history: any, entries: any[], whole?: boolean, here: number, chosen: string, busy: boolean, keyOf: (e: any) => string, choose: (key: string) => void, expired: (at: string|null) => boolean, message: (versionIndex: number) => Promise<string>}} o
     *   history: data/version-history, which comes with the server's part (group cde); whole: nothing older is left on the server; here: the version the model is; message: a version's commit message, asked for when the entry has not `messaged`
     * @returns {{el: HTMLElement, destroy: () => void}}
     */
    function create(o) {
      const { history } = o; const { lanes, rows } = history.graph(o.entries, o.whole); const told = history.told(o.entries);
      const people = Array.from(new Set(o.entries.slice().reverse().map((e) => e.author)));
      const colour = (/** @type {string} */ who) => (who ? `var(--dm-cat-${(Math.max(0, people.indexOf(who)) % COLOURS) + 1})` : 'var(--dm-text-muted)');
      const piece = (/** @type {string} */ part, /** @type {number} */ lane, /** @type {string} */ who) => { const el = h('span', { class: 'dm-history-' + part }); el.style.setProperty('--lane', String(lane)); el.style.setProperty('--dm-history-c', colour(who)); return el; };
      const waiting = /** @type {Map<Element, any>} */ (new Map()); const queue = /** @type {any[]} */ ([]); let running = 0; let gone = false;
      const fill = (/** @type {HTMLElement} */ el, /** @type {any} */ e) => { const text = history.words(e); el.textContent = text; el.hidden = !text; };
      async function next() {
        if (gone || running >= AT_ONCE || !queue.length) return;
        const { el, entry } = queue.shift(); running++;
        try { entry.message = await o.message(entry.versionIndex); entry.messaged = true; if (!gone) fill(el, entry); } catch (err) { entry.messaged = true; D.log('history', 'the message of a version', err); }
        running--; next();
      }
      const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((list) => {
        for (const x of list) if (x.isIntersecting && waiting.has(x.target)) { queue.push(waiting.get(x.target)); waiting.delete(x.target); if (seen) seen.unobserve(x.target); next(); }
      }) : null;
      const el = h('div', { class: 'dm-list dm-list-scroll dm-history', role: 'list', 'data-compare-history-list': String(o.entries.length) }, o.entries.map((e, i) => {
        const r = rows[i]; const key = o.keyOf(e); const here = e.kind === 'version' && e.versionIndex === o.here;
        const rail = h('span', { class: 'dm-history-rail', 'aria-hidden': 'true' },
          r.above.map((k) => (r.from.includes(k) ? null : piece('up', k, r.who[k]))), r.below.map((k) => (r.to.includes(k) ? null : piece('down', k, r.then[k]))),
          r.from.map((k) => piece('from', k, r.who[k])), r.to.map((k) => piece('to', k, r.then[k])),
          Object.assign(piece('dot', r.lane, e.author), { textContent: e.kind === 'version' ? String(e.versionIndex) : '' }));
        rail.lastElementChild.setAttribute('data-kind', e.kind);
        const message = h('span', { class: 'dm-history-said', 'data-compare-history-said': '' }); fill(message, e);
        const meta = [e.date ? i18n.formatDateTime(e.date) : '', e.author, here ? t('compare.history.row.here') : ''].filter(Boolean).join(' · ');
        const inner = [h('span', { class: 'dm-history-title', text: title(e) }), h('span', { class: 'dm-list-sub', text: meta }), h('span', { class: 'dm-list-sub', 'data-compare-history-how': '', text: how(told[i], o.expired) }), message];
        const body = here ? h('div', { class: 'dm-list-item dm-list-item-static', 'data-compare-history-here': '' }, h('span', { class: 'dm-list-main' }, inner))
          : h('button', { type: 'button', class: 'dm-list-item', 'aria-current': key === o.chosen ? 'true' : null, disabled: o.busy || null, title: t('compare.history.item.tip'), 'data-compare-history-item': key, onclick: () => o.choose(key) }, h('span', { class: 'dm-list-main' }, inner));
        const row = h('div', { class: 'dm-history-row', role: 'listitem', 'data-compare-history-kind': e.kind }, rail, body);
        if (e.kind === 'version' && !e.messaged && e.versionIndex) { waiting.set(row, { el: message, entry: e }); if (seen) seen.observe(row); }
        return row;
      }));
      el.style.setProperty('--dm-history-lanes', String(lanes));
      return { el, destroy: () => { gone = true; if (seen) seen.disconnect(); waiting.clear(); queue.length = 0; } };
    }
    return { create, how, title };
  });
})();
