// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändra de markerade (PLAN 30 c, F197 b's "beslut för många element på en gång"; B3): the status (Ny, Befintlig, Rivs, Tillfällig,
 * Annan, Okänd or Ingen: IFC's PEnum_ElementStatus) and a hazardous substance for every element marked in the model view, as steps
 * of the change set, the card Ändringar. The status is one set_status step (ifc-model-ops catalogue 1.35.0) for all the marked
 * elements whose class has a common set with Status (Pset_WallCommon …, or Pset_<Class>TypeCommon for distribution elements and
 * furniture), which the core writes in each element's own set; the substance goes in Pset_Risk's RiskType with NatureOfRisk, one
 * step per class. Both only where IfcOpenShell's templates for the element's class offer them (Status as a choice; Pset_Risk with
 * RiskType as a choice, which is IFC 4.3): Python reads the templates of one element per class when the editor opens. The elements
 * whose class has no such set are counted and said, never given a set of the app's own. The steps go in whole or not at all.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/elements-batch', ['ui/base', 'ui/basic', 'data/ifc-ops'], (base, basic, ifcOps) => {
    const { h, t, i18n, replace } = base;
    /** The statuses offered (PEnum_ElementStatus, as set_status takes them), as *Ändra* names them in words. */
    const STATUSES = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', 'OTHER', 'NOTKNOWN', 'UNSET'];
    /** Pset_Risk's RiskType values for a substance in the material, in the app's order (as element-edit). */
    const SUBSTANCES = ['ASBESTOSEFFECTS', 'LEADEFFECTS', 'CHEMICALEFFECTS', 'HAZARDOUSDUST', 'SILICADUST', 'MATERIALEFFECTS'];

    /** The common set with Status as a choice among a class's templates, or null. @param {any[]} templates */
    const commonOf = (templates) => (templates || []).find((x) => /Common$/.test(x.name) && x.properties.some((p) => p.name === 'Status' && p.kind === 'enum')) || null;
    /** Pset_Risk with RiskType as a choice, or null. @param {any[]} templates */
    const riskOf = (templates) => (templates || []).find((x) => x.name === 'Pset_Risk' && x.properties.some((p) => p.name === 'RiskType' && p.kind === 'enum')) || null;
    const valuesOf = (tpl, name) => { const p = tpl && tpl.properties.find((x) => x.name === name); return p && Array.isArray(p.values) ? p.values : []; };

    /**
     * The steps for the marked elements: the status as one set_status step for the elements whose class's templates have it, and
     * per class the substance in Pset_Risk, and the elements left out of each.
     * @param {Array<{id: number, typ: string}>} elements @param {Record<string, any[]>} templatesByClass
     * @param {{status?: string, hazard?: string, text?: string}} chosen
     * @returns {{steps: Array<{tool: string, args: any}>, noStatus: number, noHazard: number}}
     */
    function stepsFor(elements, templatesByClass, chosen) {
      const steps = []; let noStatus = 0; let noHazard = 0; const statused = [];
      const byClass = new Map();
      for (const e of elements) { const k = String(e.typ || ''); if (!byClass.has(k)) byClass.set(k, []); byClass.get(k).push(Number(e.id)); }
      for (const [cls, ids] of byClass) {
        const templates = templatesByClass[cls] || [];
        if (chosen.status) {
          const c = commonOf(templates);
          if (c && valuesOf(c, 'Status').includes(chosen.status)) statused.push(...ids);
          else noStatus += ids.length;
        }
        if (chosen.hazard) {
          const r = riskOf(templates);
          if (r && valuesOf(r, 'RiskType').includes(chosen.hazard)) {
            const props = [{ name: 'RiskType', value: chosen.hazard }];
            const text = String(chosen.text || '').trim();
            if (text && r.properties.some((p) => p.name === 'NatureOfRisk')) props.push({ name: 'NatureOfRisk', value: text });
            steps.push({ tool: 'set_properties', args: { ids, pset: r.name, properties: props } });
          } else noHazard += ids.length;
        }
      }
      if (statused.length) steps.unshift({ tool: 'set_status', args: { ids: statused, status: chosen.status } });
      return { steps, noStatus, noHazard };
    }

    /**
     * @param {{datasetId: string, elements: Array<{id: number, typ: string}>, add: (name: string, args: any) => any, onDone: (added: number) => void}} options
     *   add: a step into the change set ({error} when refused); onDone: closed, with the steps added
     * @returns {{el: HTMLElement, state: any, apply: () => Promise<number>, destroy: () => void}}
     */
    function create(options) {
      const elements = options.elements.slice();
      const s = { loading: true, error: '', templates: /** @type {Record<string, any[]>} */ ({}), status: '', hazard: '', text: '', adding: false, left: '', gone: false };
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-model-batch': String(elements.length) });

      async function load() {
        try {
          const first = new Map();
          for (const e of elements) if (!first.has(e.typ)) first.set(e.typ, e.id);
          for (const [cls, id] of first) {
            const got = await ifcOps.editInfoOf(options.datasetId, id);
            if (s.gone) return;
            s.templates[cls] = Array.isArray(got && got.templates) ? got.templates : [];
          }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.loading = false; render();
      }

      /** The steps into Ändringar, whole or not at all; closes when given. @returns {Promise<number>} the steps added */
      async function apply() {
        if (s.adding || s.loading) return 0;
        if (String(s.text || '').trim() && !s.hazard) { s.error = t('element.edit.err.hazard'); render(); return 0; }
        if (!s.status && !s.hazard) { s.error = t('model.batch.err.none'); render(); return 0; }
        const got = stepsFor(elements, s.templates, s);
        s.left = [got.noStatus ? t('model.batch.noStatus', { n: got.noStatus }) : '', got.noHazard ? t('model.batch.noHazard', { n: got.noHazard }) : ''].filter(Boolean).join(' ');
        if (!got.steps.length) { s.error = t('model.batch.err.nothing'); render(); return 0; }
        s.adding = true; s.error = ''; render();
        let added = 0;
        for (const step of got.steps) {
          const out = (await options.add(step.tool, step.args)) || {};
          if (out.error) {
            for (let i = 0; i < added; i++) await options.add('manage_changeset', { action: 'remove_last' });
            s.adding = false; s.error = String(out.error); render();
            return 0;
          }
          added++;
        }
        s.adding = false;
        options.onDone(added);
        return added;
      }

      function render() {
        if (s.loading) { replace(el, h('h4', { text: t('model.batch.title', { n: i18n.formatNumber(elements.length) }) }), h('dm-progress', { indeterminate: true, label: t('model.batch.loading') })); return; }
        const anyRisk = Object.values(s.templates).some((x) => riskOf(x));
        const text = /** @type {any} */ (h('dm-input', { label: t('element.edit.hazard.text'), title: t('element.edit.hazard.text.tip'), 'data-model-batch-hazard-text': '' }));
        text.value = s.text;
        text.addEventListener('input', () => { s.text = text.value; });
        replace(el,
          h('h4', { text: t('model.batch.title', { n: i18n.formatNumber(elements.length) }) }),
          h('p', { class: 'dm-help dm-xs', text: t('model.batch.help') }),
          basic.select(t('element.edit.status'), [{ value: '', label: t('element.edit.unchanged') }].concat(STATUSES.map((v) => ({ value: v, label: t('model.edit.props.status.' + v) }))), s.status, (v) => { s.status = v; }, { inline: '', 'data-model-batch-status': '' }),
          anyRisk ? basic.select(t('element.edit.hazard'), [{ value: '', label: '–' }].concat(SUBSTANCES.map((v) => ({ value: v, label: t('element.edit.hazard.' + v) }))), s.hazard, (v) => { s.hazard = v; }, { inline: '', title: t('element.edit.hazard.tip'), 'data-model-batch-hazard': '' }) : null,
          anyRisk ? text : h('p', { class: 'dm-help dm-xs', 'data-model-batch-no-risk': '', text: t('model.batch.noRisk') }),
          s.left ? h('p', { class: 'dm-help dm-xs', 'data-model-batch-left': '', text: s.left }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-model-batch-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('model.batch.apply'), icon: 'plus', size: 'sm', loading: s.adding, title: t('model.batch.apply.tip'), 'data-model-batch-apply': '', onClick: () => { apply().catch((err) => D.log('model', err)); } }),
            basic.button({ label: t('model.batch.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.batch.cancel.tip'), 'data-model-batch-cancel': '', onClick: () => options.onDone(0) })));
      }
      render();
      load();
      return { el, state: s, apply, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create, stepsFor, commonOf, riskOf };
  });
})();
