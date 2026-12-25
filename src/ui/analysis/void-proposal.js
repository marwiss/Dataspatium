// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Föreslå hål beside Åtgärdsförslag in Kollisioner (M9): the hole the clash chosen needs becomes a provision for void, a step in Ändringar in
 * the model of what goes through. Who has the wall or the slab answers it under Hålförslag (ui/kinds/void-provision-card).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/void-proposal', ['ui/base', 'ui/fields', 'analysis/void-provisions'], (base, _fields, voids) => {
    const { h, t, replace } = base;
    /** The choice of a rectangular or a round hole. @param {boolean} round @param {(round: boolean) => void} onChange */
    function forms(round, onChange) {
      const el = /** @type {any} */ (h('dm-select', { label: t('voidprov.form'), title: t('voidprov.form.tip'), 'data-voidprov-form': '' }));
      el.options = [{ value: 'rectangle', label: t('voidprov.form.rectangle') }, { value: 'round', label: t('voidprov.form.round') }]; el.value = round ? 'round' : 'rectangle';
      el.addEventListener('change', () => onChange(el.value === 'round')); return el;
    }
    /** Föreslå hål for a clash in Kollisioner: the hole it needs measured and put as a proposal in the file of what goes through. Null where nothing of the two goes through a wall or a slab. @param {any} ctx @param {any} result the check's, made in the app @param {any} c one of its clashes @returns {HTMLElement|null} */
    function create(ctx, result, c) {
      if (!voids.sidesOf(c)) return null;
      const { ui, store, shell } = ctx; const el = h('div', { class: 'dm-row-end' }); let busy = false; let round = false;
      const draw = () => replace(el, forms(round, (v) => { round = v; }), ui.button({ label: t('voidprov.propose'), icon: 'square-dashed', size: 'sm', loading: busy, title: t('voidprov.propose.hint'), 'data-voidprov-propose': '', onClick: async () => {
        if (busy) return; busy = true; draw();
        try {
          const m = await voids.measure(result, c);
          if (!m) ui.toast.show(t('voidprov.propose.none'), { kind: 'info' });
          else if (m.already) ui.toast.show(t('voidprov.propose.already', { name: m.already }), { kind: 'info' });
          else { const datasetId = m.through.datasetId; const steps = await voids.propose(result, m, round); D.require('data/open-in').open({ store, shell }, datasetId, { openModelAi: { datasetId, mode: 'change', steps } }); }
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        busy = false; draw();
      } }));
      draw(); return el;
    }
    return { create, forms };
  });
})();
