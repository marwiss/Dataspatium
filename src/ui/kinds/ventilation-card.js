// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Ventilationskontroll (OVK)* in Kontrollera for an IFC model (P-381): the person says what the building is, how it is
 * ventilated and when it was last controlled, and the card says whether a control is needed, how often, when the next is due and which
 * certificate the controller needs, with the sections (data/ventilation-control). A model with ventilation systems has a row for each (P-3348).
 * The answers are kept with the model; a heat recovery unit found in the model is told as a hint and chooses nothing. Nothing is fetched and the model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/ventilation-card', ['ui/base', 'ui/basic', 'data/ventilation-control'], (base, _basic, ovk) => {
    const { h, t, replace } = base;

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      /** What is kept of the model, its ventilation systems and its heat recovery units. */
      let kept = /** @type {any} */ ({ building: '', system: '', last: '', due: '', later: '', systems: {} }); let systems = /** @type {any[]} */ ([]); let units = /** @type {number[]} */ ([]);
      // One answer is written at a time; `kept` is settled when the last one is in the file, `ready` when the model has been read.
      const el = /** @type {any} */ (h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'ventilation' }));
      el.kept = Promise.resolve();
      const rowsEl = h('div', { class: 'dm-stack-sm' }); const duties = h('p', { class: 'dm-help dm-xs', text: t('ovk.duties') });
      const fail = (err) => D.require('ui/overlays').failed(ctx.shell, err);
      const save = () => { const now = JSON.parse(JSON.stringify(kept)); const guids = systems.map((x) => x.guid); el.kept = el.kept.then(() => ovk.keep(ds.id, now, guids)).catch(fail); };
      const select = (key, values) => {
        const box = /** @type {any} */ (h('dm-select', { label: t('ovk.' + key), 'data-ovk-field': key }));
        box.options = [{ value: '', label: '–' }].concat(values.map((v) => ({ value: v, label: t(`ovk.${key}.${v}`) })));
        return box;
      };
      const date = (key, help) => /** @type {any} */ (h('dm-input', { type: 'date', label: t('ovk.' + key), help: help || null, 'data-ovk-field': key }));
      const building = select('building', ovk.BUILDINGS); building.addEventListener('change', () => { kept.building = building.value || ''; draw(); save(); });
      const examples = h('details', { class: 'dm-more', 'data-ovk-examples': '' }, h('summary', { class: 'dm-small', text: t('ovk.examples') }),
        h('ul', { class: 'dm-list dm-small' }, ['small', 'care', 'other', 'industry'].map((k) => h('li', null, h('strong', { text: t('ovk.building.' + k) + ': ' }), t('ovk.examples.' + k)))), h('p', { class: 'dm-help dm-xs', text: t('ovk.examples.source') }));
      /** @type {Array<{guid: string, draw: () => any}>} */ let rows = [];

      /** One system with its answers and what they lead to; the building's own when the model has none. @param {any} [system] */
      function row(system) {
        const guid = system ? system.guid : ''; const many = systems.length > 1; const own = system ? system.parts.filter((id) => units.includes(id)).length : units.length;
        const answer = h('div', { class: 'dm-stack-xs', 'aria-live': 'polite' }); const mark = h('span', null);
        /** @type {Record<string, any>} */
        const fields = { system: select('system', ovk.SYSTEMS), last: date('last'), due: date('due', t('ovk.due.hint')), later: date('later', t('ovk.later.hint')) };
        for (const key of Object.keys(fields)) {
          fields[key].value = ovk.factsOf(kept, guid)[key];
          fields[key].addEventListener('change', () => { const { building: _b, ...now } = ovk.factsOf(kept, guid); now[key] = fields[key].value || ''; if (guid) kept.systems[guid] = now; else Object.assign(kept, now); draw(); save(); });
        }
        const body = [h('div', { class: 'dm-row-wrap' }, fields.system, fields.last, fields.due, fields.later),
          own ? h('p', { class: 'dm-help dm-xs', 'data-ovk-hint': String(own), text: t(system ? 'ovk.hint.system' : 'ovk.hint.recovery', { n: own }) }) : null, answer];
        const box = /** @type {any} */ (many ? h('details', { class: 'dm-more', 'data-ovk-system': guid }, h('summary', null, system.name, ' ', mark), h('div', { class: 'dm-stack-sm' }, body))
          : h('div', { class: 'dm-stack-sm', 'data-ovk-system': guid || null }, system ? h('strong', { text: system.name }) : null, body));
        function drawRow() {
          const facts = ovk.factsOf(kept, guid); const r = ovk.judge(facts);
          // What the choices leave without meaning is hidden: the days of a building without recurring controls.
          const recurring = !!r && r.needed === 'yes';
          fields.last.hidden = !recurring; fields.due.hidden = !recurring || !facts.last; fields.later.hidden = !recurring || !facts.last;
          const badge = () => (r ? h('dm-badge', { kind: r.needed === 'no' ? null : r.overdue ? 'error' : 'ok', text: t(r.needed === 'no' ? 'ovk.is.no' : r.needed === 'first' ? 'ovk.is.first' : r.overdue ? 'ovk.is.overdue' : 'ovk.is.yes', { n: r.years || 0 }) }) : null);
          if (many) replace(mark, badge(), r && r.next ? ' ' + r.next : null);
          if (!r) { replace(answer, h('p', { class: 'dm-help dm-small', 'data-ovk-waiting': '', text: t('ovk.waiting') })); return r; }
          replace(answer,
            h('div', { 'data-ovk-answer': r.needed, 'data-ovk-years': r.years === null ? null : String(r.years), 'data-ovk-next': r.next || null }, many ? null : badge()),
            h('p', { class: 'dm-small', text: t('ovk.why.' + r.why) }),
            r.needed === 'yes' ? h('p', { class: 'dm-small', text: r.next ? t('ovk.next.' + r.from, { date: r.next }) : t('ovk.next.none') }) : null,
            r.certificate ? h('p', { class: 'dm-small', text: t('ovk.certificate.' + r.certificate) }) : null);
          return r;
        }
        return { guid, el: box, draw: drawRow };
      }
      function draw() { duties.hidden = !rows.map((x) => x.draw()).filter((r) => r && r.needed !== 'no').length; }
      function build() {
        building.value = kept.building; const made = systems.length ? systems.map(row) : [row()]; rows = made;
        replace(rowsEl, systems.length > 1 ? h('p', { class: 'dm-help dm-small', text: t('ovk.systems', { n: systems.length }) }) : null, made.map((x) => x.el)); draw();
        // The one to look at first is unfolded: the one that is late, else one without an answer, else the first.
        const states = made.map((x) => ovk.judge(ovk.factsOf(kept, x.guid))); const first = [states.findIndex((r) => !!r && r.overdue), states.findIndex((r) => !r), 0].find((i) => i >= 0);
        if (systems.length > 1) made[first || 0].el.open = true;
      }
      // Nothing is asked before what was said earlier has been read: an answer given too early would take its place.
      building.hidden = true; duties.hidden = true; replace(rowsEl, h('dm-progress', { indeterminate: true, label: t('logbook.reading') }));
      el.ready = (async () => {
        const [now, found, n] = await Promise.all([ovk.read(ds.id), ovk.systems(ds.id).catch((err) => { D.log('ventilation-card', 'the systems were not read', err); return []; }), ovk.hint(ds.id)]);
        kept = now; building.hidden = false; systems = found; units = n.units; build(); await ovk.remind(ds.id, kept, systems.map((x) => x.guid));
      })().catch(fail);
      el.append(h('h3', { text: t('ovk.title') }), h('p', { class: 'dm-help', text: t('ovk.help') }), building, examples, rowsEl, duties);
      return el;
    }
    return { card };
  });
})();
