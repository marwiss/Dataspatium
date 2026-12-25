// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Inhämta's choices for an IFC file (data/model-intake; P-92, P-93): whose model it is, the safe repairs and IFC4 instead of IFC2X3,
 * both on for the person's own; and the import's result: what was repaired, what the upgrade changed and lost, and why a step was
 * not made or waits for the person (P-986), with the button that makes it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/model-intake-form', ['ui/base', 'ui/basic', 'data/model-intake', 'platform/tier', 'ui/consent-way', 'data/upgrade-cost'], (base, basic, intake, tier, consentWay, cost) => {
    const { h, t, i18n, replace } = base;
    /** The repairs are model steps, which a lower tier hides. */
    const canRepair = () => tier.shows('op:ifc_changeset');

    /** What the upgrade costs, before it is begun. @param {number|undefined} instances @param {number} [bytes] @returns {HTMLElement[]} */
    const costOf = (instances, bytes) => cost.words(instances, bytes, 'IFC2X3').map((w) => h('p', { class: (w.kind === 'warn' ? 'dm-warn' : 'dm-help') + ' dm-small', text: w.text }));
    /** The upgrade under way, with the button that stops it. @param {() => void} [stop] @param {string} [tip] what is left when it is stopped @param {any} [along] data/upgrade-cost follow: how far it has come */
    const upgrading = (stop, tip = 'intake.stop.tip', along = cost.follow()) => h('div', { class: 'dm-stack-sm', 'data-intake-upgrading': '' }, along.bar(t('intake.progress.upgrade')),
      stop ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t(tip), 'data-intake-stop': '', onClick: (/** @type {any} */ e) => { e.currentTarget.disabled = true; stop(); } })) : null);
    /**
     * The choices. `choice` is changed in place; `redraw` draws the form anew.
     * @param {{choice: {other: boolean, repair: boolean, upgrade: boolean}, schema?: string|null, redraw: () => void, part?: HTMLElement|null, instances?: number, bytes?: number}} o `part`: ui/import/model-part's choice; `schema` null: files of several schemas;
     *   `instances`, `bytes`: the file's, for how long the upgrade takes (data/upgrade-cost)
     */
    function create(o) {
      const c = o.choice;
      const toggle = (key) => {
        const sw = /** @type {any} */ (h('dm-switch', { label: t('intake.' + key), 'data-tip': t('intake.' + key + '.tip'), 'data-intake': key }));
        sw.checked = !!c[key];
        sw.addEventListener('change', () => { c[key] = !!sw.checked; if (key === 'upgrade') said(); });
        return sw;
      };
      const old = o.schema == null || /^IFC2X3/i.test(o.schema);
      const before = h('div', { class: 'dm-stack-xs', 'data-intake-cost': '' });
      const said = () => { replace(before, ...(c.upgrade ? costOf(o.instances, o.bytes) : [])); before.hidden = !before.firstChild; }; said();
      return h('div', { class: 'dm-card dm-stack-sm', 'data-model-intake': c.other ? 'other' : 'own' },
        basic.select(t('intake.owner'), [{ value: 'own', label: t('intake.owner.own') }, { value: 'other', label: t('intake.owner.other') }], c.other ? 'other' : 'own', (v) => { c.other = v === 'other'; o.redraw(); }),
        c.other ? h('p', { class: 'dm-help dm-small', text: t('intake.other.help') }) : [canRepair() ? toggle('repair') : null, old ? [toggle('upgrade'), before] : null], o.part || null);
    }
    /** What the result of an outcome is doing, whichever drawing of it is on the page. @type {WeakMap<object, {busy: string, draw: () => void, stop?: () => void}>} */
    const live = new WeakMap();
    /** The choice as the import takes it. @param {{other: boolean, repair: boolean, upgrade: boolean}} choice */
    const chosen = (choice) => ({ other: !!choice.other, repair: !!choice.repair && canRepair(), upgrade: !!choice.upgrade });

    /** The outcome's lines, for the log and the result. @param {any} outcome @returns {Array<{text: string, kind: 'ok'|'warn'}>} */
    function lines(outcome) {
      if (!outcome) return [];
      const n = (x) => i18n.formatNumber(x);
      return [
        outcome.upgraded ? { kind: 'ok', text: t('intake.done.upgraded', { n: n((outcome.upgraded.guids || {}).after || 0) }) } : null,
        outcome.upgraded && (outcome.upgraded.guids || {}).missing && outcome.upgraded.guids.missing.length
          ? { kind: 'warn', text: t('intake.done.missing', { n: outcome.upgraded.guids.before - outcome.upgraded.guids.after, list: outcome.upgraded.guids.missing.slice(0, 8).join(', ') }) } : null,
        outcome.made ? { kind: 'ok', text: t('intake.done.made', { name: outcome.made.name }) } : null,
        outcome.repaired ? { kind: 'ok', text: t('intake.done.repaired', { n: outcome.repaired.steps, changed: n(outcome.repaired.changed) }) } : null,
        outcome.renewed ? { kind: 'ok', text: t('intake.guids.done') } : null,
        outcome.shared ? { kind: 'warn', text: t(outcome.other ? 'intake.guids.other' : 'intake.guids', { n: n(outcome.shared.n), list: outcome.shared.names.join(', ') }) } : null,
        outcome.clean && !outcome.shared && !outcome.renewed ? { kind: 'ok', text: t('intake.done.clean') } : null,
        ...(outcome.waiting || []).map((step) => ({ kind: 'warn', text: t('intake.waiting.' + step) })),
        ...(outcome.failed || []).map((f) => ({ kind: 'warn', text: t('intake.failed.' + f.step, { message: f.message }) })),
      ].filter(Boolean);
    }
    /**
     * The result of an import with choices: the lines, what the upgrade changed and lost, and the way to take the repairs back.
     * Repairs that only wait are not a fault in the import: they are offered beside the list Brister in Kontrollera (`repairs`, P-2397).
     * @param {any} meta the dataset as the import gave it @param {{check: () => void, made?: (meta: any) => void, repairs?: boolean, done?: () => void}} on made: a new model of the file; `repairs`: only the repairs
     */
    function result(meta, on) {
      const outcome = meta && meta.intake;
      if (!outcome) return null;
      const el = h('div', { class: 'dm-stack-sm', 'data-intake-result': '' });
      const state = live.get(outcome) || { busy: '', draw: () => {} };
      live.set(outcome, state); state.draw = draw;
      async function now(step) {
        if (state.busy) return;
        const stopping = step === 'upgrade' ? new AbortController() : null;
        state.busy = step; state.stop = stopping ? () => stopping.abort() : undefined; state.along = cost.follow(); state.draw();
        const made = await intake.now(meta, outcome, step, stopping ? stopping.signal : undefined, state.along.tell);
        state.busy = ''; state.draw();
        if (made && on.made) on.made(made);
        if (step === 'repair' && on.done && !(outcome.failed || []).some((f) => f.step === step)) on.done();
      }
      /** A step that waits or was refused: its button, which may ask about the internet. */
      const later = (step) => {
        const failed = (outcome.failed || []).find((f) => f.step === step);
        if (on.repairs ? step !== 'repair' : step === 'repair' && !failed) return null;
        if (step === 'guids' ? !outcome.shared || outcome.other : !failed && !(outcome.waiting || []).includes(step)) return null;
        return consentWay.button(failed && failed.error, () => now(step)) || basic.button({ label: t('intake.now.' + step), icon: 'pencil', size: 'sm', loading: state.busy === step, disabled: state.busy ? '' : null, title: t('intake.now.' + step + '.tip'), 'data-intake-now': step, onClick: () => { void now(step); } });
      };
      function draw() {
        const facts = on.repairs ? [] : intake.upgradeFacts(outcome.upgraded || (outcome.made && outcome.made.info));
        const mine = (/** @type {string} */ step) => (step === 'repair') === !!on.repairs;
        const said = on.repairs ? { waiting: (outcome.waiting || []).filter(mine), failed: (outcome.failed || []).filter((f) => mine(f.step)) } : Object.assign({}, outcome, { waiting: (outcome.waiting || []).filter(mine) });
        const kv = /** @type {any} */ (facts.length ? h('dm-kv') : null);
        if (kv) kv.items = facts;
        const upgrade = later('upgrade'); const file = meta.model || {};
        replace(el, ...lines(said).map((l) => h('p', { class: l.kind === 'warn' ? 'dm-warn dm-small' : 'dm-help dm-small', text: l.text })), kv,
          ...(upgrade && !state.busy ? costOf(file.entities, (meta.source || {}).size) : []), state.busy === 'upgrade' ? upgrading(state.stop, 'intake.stop.now.tip', state.along) : null,
          h('div', { class: 'dm-row-wrap' }, later('repair'), upgrade, later('guids'), on.repairs ? null : basic.button({ title: t('tip.intake.check'), label: t('intake.check'), icon: 'list-checks', size: 'sm', 'data-intake-check': '', onClick: on.check })));
      }
      draw();
      return el;
    }
    /** The safe repairs of a model taken in, while they wait or were refused; null when there is nothing to do. @param {any} ds @param {() => void} done */
    function repairsLeft(ds, done) {
      const outcome = intake.outcomeOf(ds.id);
      if (!outcome || !((outcome.waiting || []).includes('repair') || (outcome.failed || []).some((f) => f.step === 'repair'))) return null;
      return result(Object.assign({}, ds, { intake: outcome }), { check: () => {}, repairs: true, done });
    }
    return { create, chosen, lines, result, repairsLeft, upgrading };
  });
})();
