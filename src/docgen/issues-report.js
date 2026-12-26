// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An issues report as a page of its own (Publicera, for a dataset of BCF topics, data/facets `bcf`): how many issues are open, in
 * progress and done, which are overdue, and each issue with its type, priority, who it is assigned to, its due date, its description
 * and the building elements it points at, grouped by what its status means (data/issues rank). Read from the dataset it is given (in
 * Publicera a reviewed copy); the page holds what it shows, asks the network for nothing, and everything in it is escaped.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/issues-report', ['data/datasets', 'data/issues', 'viz/dashboards', 'platform/text', 'data/bcf-words'], (datasets, issues, dashboards, text, bcfWords) => {
    const esc = text.escapeHtml;
    /** At most this many issues on the page. */
    const MAX_ISSUES = 2000;
    const CSS = '<style>.dm-ir-sum{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0 24px}.dm-ir-sum div{padding:8px 12px;border:1px solid rgba(127,127,127,.35);border-radius:6px}.dm-ir-sum strong{display:block;font-size:22px}'
      + '.dm-ir-issue{border-top:1px solid rgba(127,127,127,.35);padding:12px 0}.dm-ir-issue h3{margin:0 0 4px;font-size:16px}.dm-ir-meta{font-size:13px;color:gray}.dm-ir-late{font-weight:700;text-decoration:underline}.dm-ir-el{font-size:13px;margin:6px 0 0 16px}</style>';

    /** Today as YYYY-MM-DD (a due date before it is overdue). */
    const today = () => new Date().toISOString().slice(0, 10);
    /**
     * The issues of a dataset, one per guid with its elements, and what each status means.
     * @param {string} id @returns {Promise<{issues: any[], counts: number[], overdue: number, total: number}>}
     */
    async function collect(id) {
      const cols = (await datasets.columns(id)).map((c) => c.name);
      const rows = await datasets.query(id, { limit: MAX_ISSUES * 20 });
      const at = (r, n) => { const i = cols.indexOf(n); return i >= 0 ? r[i] : null; };
      const byGuid = new Map();
      for (const r of rows) {
        const guid = String(at(r, 'guid') || '');
        if (!guid) continue;
        let it = byGuid.get(guid);
        if (!it) {
          if (byGuid.size >= MAX_ISSUES) continue;
          it = { guid, title: at(r, 'title'), status: at(r, 'topic_status'), type: at(r, 'topic_type'), priority: at(r, 'priority'), assigned: at(r, 'assigned_to'), due: at(r, 'due_date'), description: at(r, 'description'), labels: at(r, 'labels'), elements: [] };
          it.rank = issues.rank(it.status);
          it.late = !!it.due && it.rank !== 2 && String(it.due).slice(0, 10) < today();
          byGuid.set(guid, it);
        }
        const el = at(r, 'element_guid');
        if (el && !it.elements.some((e) => e.guid === el)) it.elements.push({ guid: String(el), typ: at(r, 'element_typ'), name: at(r, 'element_namn'), storey: at(r, 'element_vaning') });
      }
      const list = Array.from(byGuid.values());
      const counts = [0, 0, 0, 0];
      for (const it of list) counts[it.rank]++;
      return { issues: list, counts, overdue: list.filter((x) => x.late).length, total: list.length };
    }
    /** The report's body: the counts, then the issues by what their status means (open first, done last). */
    function body(data) {
      const t = (k, p) => D.t(k, p);
      const s = (v) => (v === null || v === undefined ? '' : String(v));
      const sum = [['issues.report.open', data.counts[0] + data.counts[3]], ['issues.report.progress', data.counts[1]], ['issues.report.done', data.counts[2]], ['issues.report.overdue', data.overdue]]
        .map(([k, n]) => `<div><strong>${esc(String(n))}</strong>${esc(t(k))}</div>`).join('');
      // The defaults of the lists in words, among the values the report has; the element keeps the status as the project writes it.
      const among = Object.fromEntries(['status', 'type', 'priority'].map((k) => [k, new Set(data.issues.map((x) => x[k]))]));
      const said = (field, k, it) => bcfWords.word(field, it[k], among[k]);
      const order = [0, 1, 3, 2];
      const groups = order.map((rank) => {
        const list = data.issues.filter((x) => x.rank === rank).sort((a, b) => Number(b.late) - Number(a.late) || s(a.due).localeCompare(s(b.due)) || s(a.title).localeCompare(s(b.title)));
        if (!list.length) return '';
        return `<h2>${esc(t('issues.report.rank.' + rank))} (${list.length})</h2>` + list.map((it) => {
          const meta = [said('topic_status', 'status', it), said('topic_type', 'type', it), it.priority ? t('issues.report.priority', { p: said('priority', 'priority', it) }) : '', it.assigned ? t('issues.report.assigned', { who: s(it.assigned) }) : ''].filter(Boolean).map((x) => esc(s(x))).join(' · ');
          const due = it.due ? `<span class="${it.late ? 'dm-ir-late' : ''}">${esc(t(it.late ? 'issues.report.due.late' : 'issues.report.due', { date: s(it.due).slice(0, 10) }))}</span>` : '';
          const els = it.elements.length ? `<div class="dm-ir-el">${esc(t('issues.report.elements'))}: ${it.elements.slice(0, 30).map((e) => esc([e.typ, e.name, e.storey].filter(Boolean).join(' ') || e.guid)).join(', ')}${it.elements.length > 30 ? ' …' : ''}</div>` : '';
          return `<div class="dm-ir-issue" data-status="${esc(s(it.status))}"><h3>${esc(s(it.title) || it.guid)}</h3><div class="dm-ir-meta">${meta}${meta && due ? ' · ' : ''}${due}</div>${it.description ? `<p>${esc(s(it.description))}</p>` : ''}${els}</div>`;
        }).join('');
      }).join('');
      return `${CSS}<div class="dm-ir-sum">${sum}</div>${groups || `<p>${esc(t('issues.report.none'))}</p>`}`;
    }
    /** The page: the dataset's name and description, the counts and the issues. @param {string} id @returns {Promise<Blob>} */
    async function pageFor(id) {
      const meta = await datasets.get(id);
      const data = await collect(id);
      const generatedText = D.t('dash.html.generated', { date: D.require('ui/i18n').formatDateTime(new Date()) });
      return dashboards.toHtml({ name: D.t('issues.report.title', { name: meta.name }), description: meta.description || '' }, { resolved: [], after: body(data), generatedText });
    }
    return { collect, body, pageFor, MAX_ISSUES };
  });
})();
