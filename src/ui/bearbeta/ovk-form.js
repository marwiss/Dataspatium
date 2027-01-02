// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *För in OVK* (P-3351): one form for a ventilation control that has been made, used by its card in Kontrollera, by System and by the upkeep in Loggbok. It asks for the
 * day, whether it was the first, a recurring or a new one after defects, what the protocol concludes, the protocol, the certificate with the next day it names, the remarks
 * one to a line, and the company. It becomes steps in Ändringar (data/ventilation-record), all or none. The remarks are looked through for personal data, the files are kept beside the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ovk-form', ['ui/base', 'ui/basic', 'ui/bearbeta/op-form', 'data/ventilation-record', 'data/log-files', 'platform/files'], (base, basic, opForm, record, logFiles, files) => {
    const { h, t, i18n, replace } = base;
    /**
     * @param {{read: any, ops: () => any[], datasetId: string, on: {guid: string, name?: string, row?: any}, put: (steps: any[], said: string) => Promise<string>, file?: () => string, ctx?: any, done?: () => void}} o
     *   on: as data/ventilation-record takes it; put: adds the steps, and answers with the error, or nothing
     */
    function create(o) {
      const s = { gone: false, files: /** @type {Record<string, any>} */ ({ protocol: null, certificate: null }), error: '' }; const filesEl = h('div', { class: 'dm-row-wrap' });
      const values = { kind: record.KINDS[0], day: i18n.formatDate(), result: '', until: '', organisation: (o.on.row && o.on.row.actors[0]) || '', remarks: '' };
      async function attach(/** @type {string} */ key) {
        s.error = ''; for (const f of await files.pick({ accept: '.pdf,.docx,image/*', multiple: false })) { if (f.size > logFiles.MOST) s.error = t('logbook.files.err.large', { name: f.name, n: logFiles.MOST / (1024 * 1024) }); else s.files[key] = { name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }; }
        if (!s.gone) drawFiles();
      }
      function drawFiles() {
        replace(filesEl, ['protocol', 'certificate'].map((key) => { const f = s.files[key]; const name = t('ovk.record.paper.' + key);
          return basic.button({ label: f ? `${name}: ${f.name}` : t('ovk.record.attach', { name }), icon: f ? 'x' : 'upload', size: 'sm', variant: f ? 'ghost' : null, title: f ? t('logbook.form.detach', { name: f.name }) : t('ovk.record.attach.tip', { name }), ['data-ovk-record-' + key]: '', onClick: () => { if (f) { s.files[key] = null; drawFiles(); } else attach(key); } }); }),
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null);
      }
      /** The remarks as they may be written: personal data masked unless the person keeps it, null when the person says no. @param {string[]} texts */
      async function reviewed(texts) {
        if (!texts.length) return []; await D.ensure(['share'], () => null);
        const ok = await D.require('ui/share/issue-review').issue(o.ctx || null, { texts: Object.fromEntries(texts.map((x, i) => ['t' + i, x])), names: [], reporter: true, help: t('ovk.record.review'), file: o.file ? o.file() : '' });
        return ok ? texts.map((_x, i) => ok.texts['t' + i]) : null;
      }
      const field = (key, more = {}) => Object.assign({ key, label: t('ovk.record.' + key), tip: t(`ovk.record.${key}.tip`) }, more);
      const form = opForm.create({ name: 'ovk-record', grid: true, values, label: t('ovk.record.go'), tip: t('ovk.record.go.tip'), icon: 'plus',
        fields: [field('kind', { type: 'select', options: () => opForm.choices(record.KINDS, (x) => t('ovk.record.kind.' + x)) }), field('day', { type: 'date' }), field('result', { type: 'select', options: () => opForm.choices(record.RESULTS, (x) => t('ovk.record.result.' + x), t('logbook.form.result.none')) }), field('until', { type: 'date' }), field('organisation'), field('remarks', { type: 'textarea' })],
        go: async (v) => {
          // Tried without the files first, so that a day that does not exist leaves nothing behind and asks nothing.
          const given = record.pointsOf(v.remarks); record.stepsOf(o.read, o.ops(), Object.assign({}, v, { remarks: given }), o.on); const remarks = await reviewed(given); if (!remarks) return '';
          const own = ['protocol', 'certificate'].filter((key) => s.files[key]);
          const error = await logFiles.within(o.datasetId, own.map((key) => s.files[key]), (kept) => o.put(record.stepsOf(o.read, o.ops(), Object.assign({}, v, { remarks }), o.on, Object.fromEntries(own.map((key, i) => [key, { name: s.files[key].name, sum: kept[i].sum }]))), t('ovk.record.done')));
          if (!error && o.done) o.done(); return error;
        } });
      const el = h('div', { class: 'dm-stack-sm', 'data-ovk-record': '' }, h('p', { class: 'dm-help dm-small', text: t('ovk.record.help') }), o.on.row ? h('p', { class: 'dm-help dm-small', 'data-ovk-record-row': o.on.row.guid, text: t('ovk.record.row', { name: o.on.row.name }) }) : null, filesEl, form.el); drawFiles();
      return { el, state: s, values, form, destroy: () => { s.gone = true; form.destroy(); el.remove(); } };
    }
    return { create };
  });
})();
