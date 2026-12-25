// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Grundplan in Tidplan (P-958): keeps the schedule shown as a baseline in the model, as steps in Ändringar, and holds the schedule
 * against a baseline or another schedule: how many tasks have moved, which are new or gone, and how far the end has moved. While a plan
 * is compared with, the chart shows its days under the bars (data/schedule-baseline).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/schedule-baseline-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-schedule', 'data/schedule-baseline'], (base, basic, overlays, schedule, baseline) => {
    const { h, t, i18n, replace } = base;
    /** The most tasks listed, and the most names of those new or gone. */
    const MOST = 200; const NAMES = 20;
    /**
     * @param {{model: () => any, schedule: () => number, room: () => number, waiting: () => boolean, today: () => number, draw: (was: Map<number, any>|null) => void, pick: (id: number) => void,
     *   addAll: (steps: Array<{tool: string, args: any}>) => Promise<{added: number, refused: any}>}} o draw: the chart shows these tasks' days under its own; waiting: whether steps for a schedule wait in Ändringar
     */
    function create(o) {
      const s = { gone: false, busy: false, error: '', name: '', base: 0, off: false, got: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-schedule-baseline': '' });
      const n = (v) => i18n.formatNumber(v); const model = () => o.model(); const own = () => model().schedules.find((x) => x.id === o.schedule());
      const others = () => model().schedules.filter((x) => x.id && x.id !== o.schedule());
      const label = (x) => x.name || t('schedule4d.unnamed');
      /** The plan chosen held against the one shown again, when the file shown or the schedule is another. */
      function compare() {
        const list = others(); const kept = list.find((x) => x.id === s.base); const last = baseline.baselines(model()).filter((x) => list.includes(x)).pop();
        s.base = kept ? kept.id : last && !s.off ? last.id : 0;
        s.name = baseline.nameFor(model(), t('baseline.name', { name: own() ? label(own()) : t('schedule4d.title'), day: schedule.textOf(o.today()) }));
        s.got = s.base ? baseline.compare(model(), o.schedule(), s.base) : null;
        o.draw(s.got ? new Map(s.got.rows.map((r) => [r.task.id, r.was])) : null);
        render();
      }
      /** @param {number|null} into */
      async function keep(into) {
        if (s.busy) return false;
        const got = o.waiting() ? null : baseline.steps(model(), o.schedule(), { name: baseline.nameFor(model(), s.name) || s.name, into, room: o.room() });
        if (!got || !got.steps.length) { s.error = t(got ? 'baseline.full' : 'schedulefile.waiting'); render(); return false; }
        s.busy = true; render();
        try { const out = await o.addAll(got.steps); s.error = out.refused ? D.require('ui/bearbeta/op-form').said(out.refused.error) : ''; } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; if (!s.gone) render();
        if (!s.error) overlays.toast.show(t(got.left ? 'baseline.kept.part' : 'baseline.kept', { n: got.tasks, left: n(got.left) }), { kind: 'ok' });
        return !s.error;
      }
      const days = (v) => (v === null ? '' : v === 0 ? '0' : (v > 0 ? '+' : '−') + n(Math.abs(v)));
      const names = (list) => list.slice(0, NAMES).map((k) => [k.identification, k.name].filter(Boolean).join(' ') || '#' + k.id).join(', ') + (list.length > NAMES ? ' …' : '');
      function told() {
        const got = s.got; if (!got) return null;
        const moved = got.rows.filter((r) => r.start || r.finish); const later = moved.filter((r) => (r.finish || r.start) > 0).length; const same = got.rows.length - moved.length;
        const parts = [['later', later], ['earlier', moved.length - later], ['same', same], ['added', got.added.length], ['gone', got.gone.length]].filter(([, v]) => v).map(([k, v]) => t('baseline.diff.' + k, { n: Number(v) }));
        const end = got.end === null ? '' : got.end === 0 ? t('baseline.end.same') : t(got.end > 0 ? 'baseline.end.later' : 'baseline.end.earlier', { n: Math.abs(got.end) });
        const num = { class: 'dm-num' }; const base = others().find((x) => x.id === s.base);
        return [h('p', { class: 'dm-small', 'data-baseline-diff': String(moved.length), 'aria-live': 'polite', text: [parts.join(', ') + '.', end].filter(Boolean).join(' ') }),
          base && base.type === 'BASELINE' && got.added.length ? h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small', text: t('baseline.lacks', { n: got.added.length, names: names(got.added) }) }),
            basic.button({ label: t('baseline.fill'), icon: 'plus', size: 'sm', variant: 'ghost', loading: s.busy, title: t('baseline.fill.tip'), 'data-baseline-fill': '', onClick: () => { void keep(s.base); } })) : null,
          got.gone.length ? h('p', { class: 'dm-help dm-small', text: t('baseline.gone', { n: got.gone.length, names: names(got.gone) }) }) : null,
          moved.length ? h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('schedule4d.col.namn') }), ['was', 'now'].map((k) => h('th', { scope: 'col', text: t('baseline.' + k) })), ['start', 'finish'].map((k) => h('th', Object.assign({ scope: 'col', title: t('baseline.days.tip'), text: t('baseline.' + k) }, num))))),
            h('tbody', null, moved.slice(0, MOST).map((r) => h('tr', { 'data-baseline-task': String(r.task.id), 'data-days': `${r.start},${r.finish}` },
              h('td', null, h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('schedulepath.pick.tip'), onClick: () => o.pick(r.task.id), text: [r.task.identification, r.task.name || '#' + r.task.id].filter(Boolean).join(' ') })),
              [r.was, r.task].map((k) => h('td', { text: k.start === null || k.finish === null ? '' : `${schedule.textOf(k.start)} – ${schedule.textOf(k.finish)}` })), h('td', Object.assign({ text: days(r.start) }, num)), h('td', Object.assign({ text: days(r.finish) }, num)))))) : null,
          moved.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: n(moved.length - MOST) }) }) : null];
      }
      function render() {
        if (s.gone) return;
        const list = others(); const name = /** @type {any} */ (h('dm-input', { label: t('baseline.as'), inline: '', type: 'text', value: s.name, title: t('baseline.as.tip'), 'data-baseline-name': '' }));
        name.addEventListener('change', () => { s.name = String(name.value || '').trim() || s.name; });
        replace(el, h('div', { class: 'dm-row-wrap' },
          list.length ? basic.select(t('baseline.against'), [{ value: '0', label: '–' }].concat(list.map((x) => ({ value: String(x.id), label: label(x) }))), String(s.base), (v) => { s.base = Number(v); s.off = !s.base; if (!s.base) { s.got = null; o.draw(null); render(); } else compare(); }, { inline: '', title: t('baseline.against.tip'), 'data-baseline-against': '' }) : h('span', { class: 'dm-help dm-small', text: t('baseline.none') }),
          name, basic.button({ label: t('baseline.keep'), icon: 'plus', size: 'sm', loading: s.busy, title: t('baseline.keep.tip'), 'data-baseline-keep': '', onClick: () => { void keep(null); } })),
        told(), h('p', { class: 'dm-error dm-small', role: 'alert', 'data-baseline-error': '', hidden: s.error ? null : true, text: s.error }));
      }
      queueMicrotask(() => { if (!s.gone) compare(); }); render();
      return { el, state: s, compare, keep, render, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create };
  });
})();
