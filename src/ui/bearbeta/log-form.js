// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lägg till händelse (P-2001): a form for one event of the building's diary, about what is chosen in the model, or the building when nothing
 * is. It becomes steps in Ändringar (data/log-steps), all or none. A replacement is two events, the taking down and the installation after it
 * (IfcRelSequence). What is taken down can be marked DEMOLISH in the same go, so that it stays in the model as history. Files lie beside the
 * model (data/log-files) and are named in it by their sum; they are kept when the steps are made and not before.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-form', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'data/log-events', 'data/log-steps', 'data/log-files', 'analysis/logbook-place', 'platform/files'], (base, basic, overlays, opForm, logEvents, logSteps, logFiles, place, files) => {
    const { h, t, i18n, replace } = base;
    /** Both events of a replacement, which IFC has no single type for. */ const REPLACEMENT = 'REPLACEMENT';
    const KINDS = ['MAINTENANCE', 'INSPECTION', 'INSTALLATION', REPLACEMENT, 'RENOVATION', 'DISMANTLE', 'REMOVAL', 'DEMOLITION', 'DAMAGE', 'CHANGEOFUSE'];
    /** After these the element no longer stands there. */ const TAKEN_DOWN = ['DISMANTLE', 'REMOVAL', 'DEMOLITION'];
    /** What an inspection came to: the words that are written. */ const RESULTS = ['ok', 'remarks', 'no'];
    const clean = (v) => String(v === undefined || v === null ? '' : v).trim();
    const kindName = (kind) => (kind === REPLACEMENT ? t('logbook.form.kind.replacement') : logEvents.kindText(kind));

    /**
     * The steps of what was filled in. Pure. @param {any} read data/log-events' @param {any[]} ops the steps in Ändringar @param {any} v the form's values
     * @param {Array<string|number>} ids what it was done to @param {boolean} own whether these are elements, not the building
     * @param {Array<{name: string, sum: string}>} attached @returns {Array<{tool: string, args: any}>}
     */
    function stepsFor(read, ops, v, ids, own, attached) {
      const documents = attached.map((f) => ({ name: f.name, sum: f.sum })).concat(clean(v.link) || clean(v.document) ? [/** @type {any} */ ({ name: clean(v.document), location: clean(v.link) })] : []);
      if (clean(v.link) && !/^https?:\/\/\S+$/i.test(clean(v.link))) throw new Error(t('logbook.form.err.link'));
      const one = (kind, name) => ({ name, kind, day: v.day, from: v.from || '', about: v.about, elements: ids, documents, actors: clean(v.organisation) ? [{ name: clean(v.organisation), userRole: clean(v.role) }] : [],
        approval: kind === 'INSPECTION' && v.result ? { status: t('logbook.form.result.' + v.result) } : null });
      const name = clean(v.name) || kindName(v.kind);
      if (v.kind === REPLACEMENT) {
        const steps = logSteps.all(read, ops, [one('DISMANTLE', `${name}: ${kindName('DISMANTLE')}`), one('INSTALLATION', `${name}: ${kindName('INSTALLATION')}`)]);
        const refs = steps.flatMap((x, i) => (x.tool === 'create_task' ? ['new-' + logSteps.refsIn(steps.slice(0, i + 1))] : []));
        return steps.concat([{ tool: 'link_tasks', args: { from: refs[0], to: refs[1], type: 'FINISH_START' } }]);
      }
      return logSteps.all(read, ops, [one(v.kind, name)]).concat(own && v.demolished && TAKEN_DOWN.includes(v.kind) ? [{ tool: 'set_status', args: { ids, status: 'DEMOLISH' } }] : []);
    }

    /**
     * @param {{read: () => any, ops: () => any[], picked: () => number[], datasetId: () => string, addAll: (steps: any[]) => Promise<any>, onDone: () => void}} o
     *   read: data/log-events' of the file shown; picked: the elements chosen now
     */
    function create(o) {
      const s = { gone: false, files: /** @type {Array<{name: string, type: string, bytes: Uint8Array}>} */ ([]), buildings: /** @type {any[]} */ ([]), building: '', error: '' };
      const values = { kind: 'MAINTENANCE', name: '', day: i18n.formatDate(), from: '', about: '', organisation: '', role: '', result: '', demolished: true, document: '', link: '' };
      const el = h('div', { class: 'dm-stack-sm', 'data-log-form': '' }); const onEl = h('div', { 'aria-live': 'polite' }); const filesEl = h('div', { class: 'dm-stack-xs' });
      const picked = () => Array.from(new Set(o.picked().map(Number)));
      /** What the event will be about, as it is now. */
      function follow() {
        if (s.gone) return; const n = picked().length;
        replace(onEl, n ? h('p', { class: 'dm-small', 'data-log-form-on': String(n), text: t('logbook.form.on', { n }) }) : [h('p', { class: 'dm-help dm-small', 'data-log-form-on': '0', text: t('logbook.form.on.building') }),
          s.buildings.length > 1 ? basic.select(t('logbook.fact.building'), s.buildings.map((b, i) => ({ value: b.guid, label: b.name || `${t('logbook.fact.building')} ${i + 1}` })), s.building, (v) => { s.building = v; }, { inline: '', title: t('logbook.form.building.tip'), 'data-log-form-building': '' }) : null]);
      }
      function drawFiles() {
        replace(filesEl, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('logbook.form.attach'), icon: 'upload', size: 'sm', title: t('logbook.form.attach.tip'), 'data-log-form-attach': '', onClick: async () => { attach(await files.pick({ accept: 'image/*,.pdf,.docx,.xlsx,.txt', multiple: true })); } })),
          s.files.length ? h('ul', { class: 'dm-list dm-small', 'data-log-form-files': String(s.files.length) }, s.files.map((f, i) => h('li', { class: 'dm-row-wrap' }, h('span', { text: f.name }), basic.button({ label: t('logbook.form.detach', { name: f.name }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('logbook.form.detach', { name: f.name }), 'data-log-form-detach': '', onClick: () => { s.files.splice(i, 1); drawFiles(); } })))) : null,
          s.files.length ? h('p', { class: 'dm-help dm-small', text: t('logbook.form.files.help') }) : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-form-file-error': '', text: s.error }) : null);
      }
      /** @param {File[]} list */
      async function attach(list) {
        s.error = '';
        for (const f of list) {
          if (f.size > logFiles.MOST) { s.error = t('logbook.files.err.large', { name: f.name, n: logFiles.MOST / (1024 * 1024) }); continue; }
          s.files.push({ name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
        }
        if (!s.gone) drawFiles();
      }
      const field = (key, more = {}) => Object.assign({ key, label: t('logbook.form.' + key), tip: t(`logbook.form.${key}.tip`) }, more);
      const form = opForm.create({ name: 'log-event', grid: true, values, label: t('logbook.form.add'), tip: t('logbook.form.add.tip'), icon: 'plus', fields: [
        field('kind', { type: 'select', options: () => KINDS.map((k) => ({ value: k, label: kindName(k) })), redraw: true }), field('day', { type: 'date' }), field('name'), field('about'), field('organisation'), field('role'),
        field('result', { type: 'select', options: () => opForm.choices(RESULTS, (v) => t('logbook.form.result.' + v), t('logbook.form.result.none')), shown: (v) => v.kind === 'INSPECTION' }), field('from', { type: 'date' }), field('document'), field('link'),
        field('demolished', { type: 'switch', shown: (v) => TAKEN_DOWN.includes(v.kind) && picked().length > 0 })],
        go: async (v) => {
          const read = o.read(); if (!read) return t('logbook.diary.loading');
          const own = picked(); const ids = own.length ? own : s.building ? [s.building] : []; if (!ids.length) return t('logbook.form.err.building');
          const id = o.datasetId(); const attached = []; const before = new Set(s.files.length ? (await logFiles.list(id)).map((f) => f.sum) : []);
          const undo = async () => { for (const f of attached) if (!before.has(f.sum)) await logFiles.remove(id, f.sum).catch((err) => D.log('log-form', 'a file was left', err)); };
          try {
            // Tried without the files first, so that a day that does not exist leaves nothing behind.
            stepsFor(read, o.ops(), v, ids, own.length > 0, []);
            for (const f of s.files) { const kept = await logFiles.put(id, f); attached.push({ name: f.name, sum: kept.sum }); }
            const out = await o.addAll(stepsFor(read, o.ops(), v, ids, own.length > 0, attached));
            if (out && out.refused) { await undo(); return out.refused.error; }
          } catch (err) { await undo(); throw err; }
          overlays.toast.show(t('logbook.form.done', { name: clean(v.name) || kindName(v.kind) }), { kind: 'ok' });
          s.files = []; for (const k of ['name', 'about', 'document', 'link', 'from', 'result']) values[k] = '';
          if (!s.gone) { drawFiles(); o.onDone(); }
          return '';
        } });
      el.append(onEl, filesEl, form.el); follow(); drawFiles();
      place.read(o.datasetId()).then((x) => { s.buildings = x.buildings; s.building = x.buildings[0] ? x.buildings[0].guid : ''; follow(); }).catch((err) => D.log('log-form', err));
      let had = picked().length > 0;
      return { el, state: s, values, form, attach, follow: () => { follow(); const has = picked().length > 0; if (has !== had && TAKEN_DOWN.includes(values.kind)) form.render(); had = has; }, destroy: () => { s.gone = true; form.destroy(); el.remove(); } };
    }
    return { KINDS, TAKEN_DOWN, stepsFor, create };
  });
})();
