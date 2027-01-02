// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Ventilationskontroll (OVK)* in Kontrollera for an IFC model (P-381): the person says what the building is, how it is
 * ventilated and when it was last controlled, and the card says whether a control is needed, how often, when the next is due and which
 * certificate the controller needs, with the sections (data/ventilation-control). A model with ventilation systems has a row for each (P-3348).
 * *För in besiktning* enters one that has been made in the logbook (ui/bearbeta/ovk-form, P-3351), and the last and
 * the next day are read there when it has one as late as what was said here.
 * *Underlag till kontrollanten* lists the papers the controller needs and makes a PDF of what the model has (ui/kinds/ventilation-basis-list, P-3352).
 * The answers are kept with the model; a heat recovery unit found in the model is told as a hint and chooses nothing. Nothing is fetched, and the model is changed only when the steps in Ändringar are approved.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/ventilation-card', ['ui/base', 'ui/basic', 'data/ventilation-control', 'ui/kinds/ventilation-basis-list'], (base, basic, ovk, basis) => {
    const { h, t, replace } = base;

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      /** What is kept of the model, its ventilation systems and its heat recovery units. */
      let kept = /** @type {any} */ ({ building: '', system: '', last: '', due: '', later: '', systems: {} }); let systems = /** @type {any[]} */ ([]); let made = /** @type {Map<string, any[]>} */ (new Map()); const factsOf = (/** @type {string} */ guid) => ovk.factsOf(kept, guid, made); let units = /** @type {number[]} */ ([]);
      // One answer is written at a time; `kept` is settled when the last one is in the file, `ready` when the model has been read.
      const el = /** @type {any} */ (h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'ventilation' }));
      el.kept = Promise.resolve();
      const rowsEl = h('div', { class: 'dm-stack-sm' }); const duties = h('p', { class: 'dm-help dm-xs', text: t('ovk.duties') }); const papers = basis.list(ctx, ds);
      const fail = (err) => D.require('ui/overlays').failed(ctx.shell, err);
      const save = () => { const now = JSON.parse(JSON.stringify(kept)); el.kept = el.kept.then(() => ovk.keep(ds.id, now, made)).catch(fail); };
      const select = (key, values) => {
        const box = /** @type {any} */ (h('dm-select', { label: t('ovk.' + key), 'data-ovk-field': key }));
        box.options = [{ value: '', label: '–' }].concat(values.map((v) => ({ value: v, label: t(`ovk.${key}.${v}`) })));
        return box;
      };
      const date = (key, help) => /** @type {any} */ (h('dm-input', { type: 'date', label: t('ovk.' + key), help: help || null, 'data-ovk-field': key }));
      const building = select('building', ovk.BUILDINGS); building.addEventListener('change', () => { kept.building = building.value || ''; draw(); save(); });
      const examples = h('details', { class: 'dm-more', 'data-ovk-examples': '' }, h('summary', { class: 'dm-small', text: t('ovk.examples') }),
        h('ul', { class: 'dm-list dm-small' }, ['small', 'care', 'other', 'industry'].map((k) => h('li', null, h('strong', { text: t('ovk.building.' + k) + ': ' }), t('ovk.examples.' + k)))), h('p', { class: 'dm-help dm-xs', text: t('ovk.examples.source') }));
      /** @type {Array<{guid: string, draw: () => any, stop: () => void}>} */ let rows = [];

      /** *För in besiktning* with its form, of a system or of the building. @param {HTMLElement} box @param {any} system */
      function entryOf(box, system) {
        let form = /** @type {any} */ (null); let turn = 0; let busy = false;
        const button = () => basic.button({ label: t(form || busy ? 'common.cancel' : 'ovk.record'), icon: form || busy ? 'x' : 'plus', size: 'sm', title: t(form || busy ? 'ovk.record.cancel' : 'ovk.record.tip'), 'data-ovk-enter': system ? system.guid : '', onClick: () => { if (form || busy) stop(); else open().catch((err) => { stop(); fail(err); }); } });
        const show = (/** @type {any} */ what = null) => replace(box, what, h('div', { class: 'dm-row-wrap' }, button()));
        function stop() { turn++; busy = false; if (form) form.destroy(); form = null; show(); }
        async function open() {
          const my = ++turn; busy = true; show(h('dm-progress', { indeterminate: true, label: t('logbook.reading') }));
          await D.ensure(['bearbeta'], () => null); const file = await D.require('data/model').original(ds.id); if (!file) throw new Error(t('model.structure.nofile')); const read = await D.require('data/log-events').load(file.bytes);
          const building = system ? null : (await D.require('analysis/logbook-place').read(ds.id)).buildings[0]; const waits = (await D.require('data/model-drafts').open(ds.id).catch(() => ({ current: null }))).current; if (my !== turn) return; busy = false;
          if (read.old || (!system && !building)) { show(h('p', { class: 'dm-help dm-small', 'data-ovk-enter-not': '', text: t(read.old ? 'ovk.record.old' : 'logbook.form.err.building') })); return; }
          form = D.require('ui/bearbeta/ovk-form').create({ read, ctx, ops: () => (waits ? waits.ops : []), datasetId: ds.id, file: () => ds.name, on: { guid: system ? system.guid : building.guid, name: system ? system.name : '', row: D.require('data/ventilation-record').planned(read, system, systems.length) },
            put: async (/** @type {any[]} */ steps) => { D.require('data/open-in').open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } }); return ''; }, done: stop }); show(form.el);
        }
        show(); return { stop, hide: (/** @type {boolean} */ off) => { if (off && (form || busy)) stop(); box.hidden = off; } };
      }


      /** One system with its answers and what they lead to; the building's own when the model has none. @param {any} [system] */
      function row(system) {
        const guid = system ? system.guid : ''; const many = systems.length > 1; const own = system ? system.parts.filter((id) => units.includes(id)).length : units.length;
        const answer = h('div', { class: 'dm-stack-xs', 'aria-live': 'polite' }); const mark = h('span', null);
        const enterEl = h('div', { class: 'dm-stack-sm' }); const entry = entryOf(enterEl, system);
        /** @type {Record<string, any>} */
        const fields = { system: select('system', ovk.SYSTEMS), last: date('last'), due: date('due', t('ovk.due.hint')), later: date('later', t('ovk.later.hint')) };
        for (const key of Object.keys(fields)) {
          fields[key].value = factsOf(guid)[key];
          fields[key].addEventListener('change', () => { const { building: _b, made: _m, ...now } = /** @type {any} */ (factsOf(guid)); now[key] = fields[key].value || ''; if (guid) kept.systems[guid] = now; else Object.assign(kept, now); draw(); save(); });
        }
        const body = [h('div', { class: 'dm-row-wrap' }, fields.system, fields.last, fields.due, fields.later),
          own ? h('p', { class: 'dm-help dm-xs', 'data-ovk-hint': String(own), text: t(system ? 'ovk.hint.system' : 'ovk.hint.recovery', { n: own }) }) : null, answer, enterEl];
        const box = /** @type {any} */ (many ? h('details', { class: 'dm-more', 'data-ovk-system': guid }, h('summary', null, system.name, ' ', mark), h('div', { class: 'dm-stack-sm' }, body))
          : h('div', { class: 'dm-stack-sm', 'data-ovk-system': guid || null }, system ? h('strong', { text: system.name }) : null, body));
        function drawRow() {
          const facts = factsOf(guid); const r = ovk.judge(facts); entry.hide(!!r && r.needed === 'no');
          // What the choices leave without meaning is hidden: the days of a building without recurring controls.
          const recurring = !!r && r.needed === 'yes';
          // A control in the logbook as late as the one said here is the one that counts, and is changed there. One counted as too late by what was said here leaves that to be put right.
          const told = recurring && !!r && r.made; const settled = told && !(facts.last && r.from === 'due');
          fields.last.hidden = !recurring || settled; fields.due.hidden = !recurring || settled || !facts.last; fields.later.hidden = !recurring || !(told || facts.last);
          const badge = () => (r ? h('dm-badge', { kind: r.needed === 'no' ? null : r.overdue ? 'error' : 'ok', text: t(r.needed === 'no' ? 'ovk.is.no' : r.needed === 'first' ? 'ovk.is.first' : r.overdue ? 'ovk.is.overdue' : 'ovk.is.yes', { n: r.years || 0 }) }) : null);
          if (many) replace(mark, badge(), r && r.next ? ' ' + r.next : null);
          if (!r) { replace(answer, h('p', { class: 'dm-help dm-small', 'data-ovk-waiting': '', text: t('ovk.waiting') })); return r; }
          replace(answer,
            h('div', { 'data-ovk-answer': r.needed, 'data-ovk-years': r.years === null ? null : String(r.years), 'data-ovk-next': r.next || null }, many ? null : badge()),
            h('p', { class: 'dm-small', text: t('ovk.why.' + r.why) }),
            told ? h('p', { class: 'dm-small', 'data-ovk-made': r.last, text: `${t('ovk.made', { day: r.last })} ${t('ovk.made.post')}` }) : null,
            r.needed === 'yes' ? h('p', { class: 'dm-small', text: r.next ? t('ovk.next.' + r.from, { date: r.next }) : t('ovk.next.none') }) : null,
            r.until > r.next ? h('p', { class: 'dm-help dm-small', 'data-ovk-until': r.until, text: t('ovk.made.until', { date: r.until, next: r.next }) }) : null,
            r.certificate ? h('p', { class: 'dm-small', text: t('ovk.certificate.' + r.certificate) }) : null);
          return r;
        }
        return { guid, el: box, draw: drawRow, stop: entry.stop };
      }
      function draw() { duties.hidden = papers.hidden = !rows.map((x) => x.draw()).filter((r) => r && r.needed !== 'no').length; }
      function build() {
        building.value = kept.building; const all = systems.length ? systems.map(row) : [row()]; rows = all;
        replace(rowsEl, systems.length > 1 ? h('p', { class: 'dm-help dm-small', text: t('ovk.systems', { n: systems.length }) }) : null, all.map((x) => x.el)); draw();
        // The one to look at first is unfolded: the one that is late, else one without an answer, else the first.
        const states = all.map((x) => ovk.judge(factsOf(x.guid))); const first = [states.findIndex((r) => !!r && r.overdue), states.findIndex((r) => !r), 0].find((i) => i >= 0);
        if (systems.length > 1) all[first || 0].el.open = true;
      }
      // Nothing is asked before what was said earlier has been read: an answer given too early would take its place.
      building.hidden = true; duties.hidden = papers.hidden = true; replace(rowsEl, h('dm-progress', { indeterminate: true, label: t('logbook.reading') }));
      el.ready = (async () => {
        const [x, n] = await Promise.all([ovk.whole(ds.id).catch(async (err) => { D.log('ventilation-card', 'the model was not read', err); return { kept: await ovk.read(ds.id), systems: [], made: new Map() }; }), ovk.hint(ds.id)]);
        kept = x.kept; building.hidden = false; systems = x.systems; made = x.made; units = n.units; build(); await ovk.remind(ds.id, kept, made);
      })().catch(fail);
      el.append(h('h3', { text: t('ovk.title') }), h('p', { class: 'dm-help', text: t('ovk.help') }), building, examples, rowsEl, papers, duties);
      return el;
    }
    return { card };
  });
})();
