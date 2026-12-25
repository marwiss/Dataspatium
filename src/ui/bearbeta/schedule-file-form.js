// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Läs in tidplan in Tidplan (P-690): a file from a planning program (io/schedule-files), what it changes in the model's schedule
 * (data/schedule-import) said before anything is done, and its steps into Ändringar, as many as a change set has room for. The project
 * of the file, the schedule it goes into and the name the tasks are known by can be chosen. Nothing leaves the computer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/schedule-file-form', ['ui/base', 'ui/basic', 'ui/overlays', 'platform/files', 'io/schedule-files', 'data/schedule-import'], (base, basic, overlays, files, formats, importer) => {
    const { h, t, i18n, replace } = base;
    /** What a file has that is told, in the order it is told. */
    const NOTES = ['dates', 'rounded', 'percent', 'external', 'outside', 'inside', 'circle', 'unnamed'];
    /** The most names listed of the tasks the file lacks. */
    const NAMES = 20;
    /**
     * @param {{model: () => any, schedule: () => number, room: () => number, waiting: () => boolean, addAll: (steps: Array<{tool: string, args: any}>) => Promise<{added: number, refused: any}>, onDone: (more: number) => void}} o
     *   room: the steps the change set has left; waiting: whether steps for a schedule wait there already
     */
    function create(o) {
      const s = { gone: false, busy: false, error: '', fileName: '', file: /** @type {any} */ (null), project: 0, target: /** @type {number|null} */ (null), by: /** @type {'uid'|'code'} */ ('uid'), diff: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-schedule-file': '' });
      const n = (v) => i18n.formatNumber(v);
      const project = () => (s.file ? s.file.projects[s.project] : null);
      /** The file held against the model again: after a choice, or when the model shown is another. */
      function compare() {
        s.diff = null; const p = project();
        if (p && o.model()) { if (s.target !== null && !o.model().schedules.some((x) => x.id === s.target)) s.target = null; s.diff = importer.diff(p, o.model(), { target: s.target, by: s.by, room: o.room() }); }
        render();
      }
      /** The schedule and the name the file's project is likeliest to go by. */
      function guess() { const p = project(); if (!p || !o.model()) return; s.target = importer.targetOf(o.model(), p); s.by = importer.byOf(p, o.model(), s.target); compare(); }
      /** @param {File} file */
      async function read(file) {
        s.busy = true; s.error = ''; s.fileName = file.name; s.file = null; s.diff = null; render();
        try { const got = await formats.read(file); if (s.gone) return false; s.file = got; s.project = Math.max(0, got.projects.findIndex((p) => p.tasks.length)); } catch (err) { if (s.gone) return false; s.error = String((err && err.message) || err); }
        s.busy = false;
        if (s.file) guess(); else render();
        return !s.error;
      }
      async function add() {
        if (s.busy || !s.diff || !s.diff.steps.length) return false;
        if (o.waiting()) { s.error = t('schedulefile.waiting'); render(); return false; }
        s.busy = true; const { steps, total } = s.diff; render();
        try {
          const out = await o.addAll(steps, 'file');
          s.busy = false;
          if (out.refused) { s.error = D.require('ui/bearbeta/op-form').said(out.refused.error); render(); return false; }
          overlays.toast.show(t(total > steps.length ? 'schedulefile.added.part' : 'schedulefile.added', { n: n(steps.length), total: n(total) }), { kind: 'ok' });
          o.onDone(total - steps.length);
          return true;
        } catch (err) { s.busy = false; s.error = String((err && err.message) || err); if (!s.gone) render(); return false; }
      }
      function told() {
        const d = s.diff; const p = project();
        if (!d) return null;
        const parts = [['made', d.made], ['changed', d.changed], ['moved', d.moved], ['links', d.links], ['unlinked', d.unlinked], ['same', d.same]].filter(([, v]) => v).map(([k, v]) => t('schedulefile.diff.' + k, { n: Number(v) }));
        const notes = NOTES.filter((k) => p.notes[k]).map((k) => t('schedulefile.note.' + k, { n: p.notes[k] }));
        if (d.twice) notes.push(t('schedulefile.note.twice', { n: d.twice }));
        if (d.total > d.steps.length) notes.unshift(t('schedulefile.note.room', { n: n(d.steps.length), total: n(d.total) }));
        const gone = d.gone.slice(0, NAMES).map((k) => [k.identification, k.name].filter(Boolean).join(' ') || '#' + k.id);
        return [h('p', { class: 'dm-small', 'data-schedule-file-diff': String(d.total), 'aria-live': 'polite', text: parts.length ? parts.join(', ') : t('schedulefile.diff.none') }),
          notes.length ? h('ul', { class: 'dm-help dm-small', 'data-schedule-file-notes': String(notes.length) }, notes.map((x) => h('li', { text: x }))) : null,
          d.gone.length ? h('p', { class: 'dm-help dm-small', 'data-schedule-file-gone': String(d.gone.length), text: t('schedulefile.gone', { n: d.gone.length, names: gone.join(', ') + (d.gone.length > NAMES ? ' …' : '') }) }) : null];
      }
      function render() {
        if (s.gone) return;
        const p = project(); const model = o.model();
        const both = p && p.tasks.some((k) => k.code && k.uid && k.code !== k.uid);
        const own = model ? model.schedules.filter((x) => x.id) : [];
        replace(el, h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('schedulefile.pick'), icon: 'upload', size: 'sm', loading: s.busy, title: t('schedulefile.pick.tip'), 'data-schedule-file-pick': '', onClick: async () => { const [file] = await files.pick({ accept: formats.ACCEPT }); if (file) void read(file); } }),
          s.fileName ? h('span', { class: 'dm-small', text: s.fileName }) : null,
          p && s.file.projects.length > 1 ? basic.select(t('schedulefile.project'), s.file.projects.map((x, i) => ({ value: String(i), label: [x.id, x.name].filter(Boolean).join(' ') })), String(s.project), (v) => { s.project = Number(v); guess(); }, { inline: '', title: t('schedulefile.project.tip'), 'data-schedule-file-project': '' }) : null,
          p ? basic.select(t('schedulefile.target'), [{ value: '', label: t('schedulefile.target.new', { name: p.name || t('schedule4d.title') }) }].concat(own.map((x) => ({ value: String(x.id), label: x.name || t('schedule4d.unnamed') }))), s.target === null ? '' : String(s.target), (v) => { s.target = v ? Number(v) : null; s.by = importer.byOf(p, model, s.target); compare(); }, { inline: '', title: t('schedulefile.target.tip'), 'data-schedule-file-target': '' }) : null,
          both ? basic.select(t('schedulefile.by'), ['uid', 'code'].map((v) => ({ value: v, label: t('schedulefile.by.' + v) })), s.by, (v) => { s.by = v === 'code' ? 'code' : 'uid'; compare(); }, { inline: '', title: t('schedulefile.by.tip'), 'data-schedule-file-by': '' }) : null,
          s.diff && s.diff.steps.length ? basic.button({ label: t('schedulefile.add'), icon: 'list-checks', size: 'sm', loading: s.busy, title: t('schedulefile.add.tip'), 'data-schedule-file-add': '', onClick: () => { void add(); } }) : null),
        told(), h('p', { class: 'dm-error dm-small', role: 'alert', 'data-schedule-file-error': '', hidden: s.error ? null : true, text: s.error }));
      }
      render();
      return { el, state: s, read, add, compare, render, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create };
  });
})();
