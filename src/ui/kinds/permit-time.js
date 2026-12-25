// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Tid för beslutet* in the card Granska lovmodellen: the last day for the committee's decision from the days the person gives
 * (data/permit-time, 9 kap. 99 and 99 a §§ PBL, and PBF 6 kap. 5 § for an anmälan), and how far it may be extended. The days are kept with the dataset
 * (`source.permit.time`); nothing is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/permit-time', ['ui/base', 'data/permit-time'], (base, time) => {
    const { h, t, replace } = base;
    const DAYS = ['received', 'changed', 'defence', 'order', 'completed', 'extended'];
    /** The days kept with a package, the day it was taken in standing for the application's until another is given. @param {any} permit */
    const daysOf = (permit) => Object.assign({ received: String((permit && permit.received) || '').slice(0, 10) }, (permit && permit.time) || {});

    /**
     * What the days mean, in lines. @param {any} days @param {string} today the day of the decision, or today's
     * @returns {Array<{key: string, warn?: boolean, text: string}>}
     */
    function lines(days, today) {
      const r = time.limit(days);
      if (r.state !== 'counts') return [{ key: r.state, text: t('permittime.' + r.state) }];
      const told = r.kind === 'notification' ? '.notification' : '';
      const out = [{ key: 'due', text: t('permittime.due' + told, { due: r.due, weeks: r.weeks, from: r.from, basis: t('permittime.basis.' + r.basis + (r.basis === 'received' ? told : '')) }) }];
      const say = (/** @type {string} */ key, /** @type {any} */ params, warn = false) => out.push({ key, warn, text: t('permittime.' + key, params) });
      if (r.asked !== r.kind) say('ordinary', {});
      if (r.order === 'late') say('order.late', { day: r.orderLast }, true);
      if (r.order === 'in') say('order.in', { due: r.last });
      if (r.kind === 'heat') say('heat', {}, r.extended === 'never');
      else if (r.extended === 'yes') say('longer', { day: r.last, date: days.extended, weeks: r.more });
      else if (r.extended === 'late') say('longer.late', { due: r.due, date: days.extended }, true);
      else if (r.due >= today) say('extend', { weeks: r.more, day: r.longest, due: r.due });
      if (r.last < today) say('passed', { due: r.last }, true);
      return out;
    }

    /**
     * @param {any} permit the package's facts @param {(time: any) => Promise<any>} keep
     * @param {() => string} until the day to hold the last day against: the decision's, or today's
     * @returns {{el: HTMLElement, draw: () => void, days: () => any, set: (days: any) => Promise<any>}}
     */
    function section(permit, keep, until) {
      const had = daysOf(permit);
      const kind = /** @type {any} */ (h('dm-select', { label: t('permittime.kind'), help: t('permittime.kind.help'), 'data-permit-time': 'kind' }));
      kind.options = Object.keys(time.KINDS).map((k) => ({ value: k, label: t('permittime.kind.' + k) }));
      const fields = Object.fromEntries(DAYS.map((k) => [k, /** @type {any} */ (h('dm-input', { type: 'date', label: t('permittime.' + k), help: k === 'changed' || k === 'defence' || k === 'extended' ? t('permittime.' + k + '.help') : null, 'data-permit-time': k }))]));
      const show = (/** @type {any} */ days) => { kind.value = days.kind || 'usual'; for (const k of DAYS) fields[k].value = days[k] || ''; };
      const said = h('div', { class: 'dm-stack-xs', role: 'status', 'data-permit-time-said': '' });
      const days = () => Object.assign({ kind: kind.value }, Object.fromEntries(DAYS.map((k) => [k, String(fields[k].value || '')])));
      const draw = () => replace(said, ...lines(days(), until()).map((x) => h('p', { class: 'dm-small ' + (x.warn ? 'dm-warn' : x.key === 'due' ? '' : 'dm-help'), 'data-permit-time-line': x.key, text: x.text })));
      const changed = () => {
        draw();
        // Days that were not kept look kept in their fields: said under them, until the next change, which keeps them all.
        return keep(days()).catch((err) => { D.log('permit-time', err); said.append(h('p', { class: 'dm-error dm-small', role: 'alert', 'data-permit-time-line': 'unkept', text: t('permittime.unkept', { message: String((err && err.message) || err) }) })); });
      };
      show(had); draw();
      for (const el of [kind, ...Object.values(fields)]) el.addEventListener('change', changed);
      const row = (/** @type {any[]} */ ...els) => h('div', { class: 'dm-form-grid' }, ...els);
      return { draw, days, set: (more) => { show(Object.assign(days(), more)); return changed(); },
        el: h('div', { class: 'dm-stack-xs', 'data-permit-time-section': '' }, h('strong', { class: 'dm-small', text: t('permittime.title') }), said,
          h('details', { class: 'dm-more' }, h('summary', { text: t('permittime.days') }), h('div', { class: 'dm-stack-xs' }, kind, row(fields.received, fields.changed), row(fields.order, fields.completed), row(fields.defence, fields.extended)))) };
    }
    return { DAYS, daysOf, lines, section };
  });
})();
