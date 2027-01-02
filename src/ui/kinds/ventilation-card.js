// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Ventilationskontroll (OVK)* in Kontrollera for an IFC model (P-381): the person says what the building is, how it is
 * ventilated and when it was last controlled, and the card says whether a control is needed, how often, when the next is due and which
 * certificate the controller needs, with the sections (data/ventilation-control). The answers are kept with the model; a heat
 * recovery unit found in the model is told as a hint and chooses nothing. Nothing is fetched and the model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/ventilation-card', ['ui/base', 'ui/basic', 'data/ventilation-control'], (base, _basic, ovk) => {
    const { h, t, replace } = base;

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const facts = { building: '', system: '', last: '', due: '' };
      // One answer is written at a time; `kept` is settled when the last one is in the file.
      const el = /** @type {any} */ (h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'ventilation' }));
      el.kept = Promise.resolve();
      const answer = h('div', { class: 'dm-stack-xs', 'aria-live': 'polite' });
      const found = h('div', null);
      const select = (key, values) => {
        const el = /** @type {any} */ (h('dm-select', { label: t('ovk.' + key), 'data-ovk-field': key }));
        el.options = [{ value: '', label: '–' }].concat(values.map((v) => ({ value: v, label: t(`ovk.${key}.${v}`) })));
        return el;
      };
      const date = (key, help) => /** @type {any} */ (h('dm-input', { type: 'date', label: t('ovk.' + key), help: help || null, 'data-ovk-field': key }));
      /** @type {Record<string, any>} */
      const fields = { building: select('building', ovk.BUILDINGS), system: select('system', ovk.SYSTEMS), last: date('last'), due: date('due', t('ovk.due.hint')) };
      const fail = (err) => D.require('ui/overlays').failed(ctx.shell, err);
      for (const key of Object.keys(fields)) {
        fields[key].addEventListener('change', () => { facts[key] = fields[key].value || ''; draw(); const now = Object.assign({}, facts); el.kept = el.kept.then(() => ovk.keep(ds.id, now)).catch(fail); });
      }

      function draw() {
        const r = ovk.judge(facts);
        // What the choices leave without meaning is hidden: the days of a building without recurring controls.
        const recurring = !!r && r.needed === 'yes';
        fields.last.hidden = !recurring; fields.due.hidden = !recurring || !facts.last;
        if (!r) { replace(answer, h('p', { class: 'dm-help dm-small', 'data-ovk-waiting': '', text: t('ovk.waiting') })); return; }
        const kind = r.needed === 'no' ? null : r.overdue ? 'error' : 'ok';
        const badge = r.needed === 'no' ? 'ovk.is.no' : r.needed === 'first' ? 'ovk.is.first' : r.overdue ? 'ovk.is.overdue' : 'ovk.is.yes';
        replace(answer,
          h('div', { 'data-ovk-answer': r.needed, 'data-ovk-years': r.years === null ? null : String(r.years), 'data-ovk-next': r.next || null }, h('dm-badge', { kind, text: t(badge, { n: r.years || 0 }) })),
          h('p', { class: 'dm-small', text: t('ovk.why.' + r.why) }),
          r.needed === 'yes' ? h('p', { class: 'dm-small', text: r.next ? t('ovk.next.' + r.from, { date: r.next }) : t('ovk.next.none') }) : null,
          r.certificate ? h('p', { class: 'dm-small', text: t('ovk.certificate.' + r.certificate) }) : null,
          r.needed === 'no' ? null : h('p', { class: 'dm-help dm-xs', text: t('ovk.duties') }));
      }
      draw();
      ovk.read(ds.id).then((kept) => { Object.assign(facts, kept); for (const key of Object.keys(fields)) fields[key].value = facts[key]; draw(); return ovk.remind(ds.id, kept); }).catch(fail);
      ovk.hint(ds.id).then((n) => { if (n.recovery) replace(found, h('p', { class: 'dm-help dm-xs', 'data-ovk-hint': String(n.recovery), text: t('ovk.hint.recovery', { n: n.recovery }) })); }).catch(fail);
      el.append(
        h('h3', { text: t('ovk.title') }), h('p', { class: 'dm-help', text: t('ovk.help') }),
        h('div', { class: 'dm-row-wrap' }, fields.building, fields.system, fields.last, fields.due), found, answer);
      return el;
    }
    return { card };
  });
})();
