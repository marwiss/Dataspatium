// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Välj ändrat sedan … (P-544): marks in the model view what has changed since a saved version of the model, or against another model,
 * without opening Jämför versioner: what is new, what has moved or turned and what has other attributes or properties, in any
 * combination. The comparison is data/model-diff's; every element is marked, however many Jämför lists.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/changed-since', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-diff'], (base, basic, overlays, modelDiff) => {
    const { h, t } = base;
    const KINDS = ['added', 'moved', 'changed'];
    const keyOf = (c) => (c.snapshot ? `v${c.snapshot}` : c.datasetId);

    /** The elements of the kinds chosen, each once, in the model's order. @param {{ids: Record<string, number[]>}} diff @param {Record<string, boolean>} kinds @returns {number[]} */
    const idsOf = (diff, kinds) => Array.from(new Set(KINDS.flatMap((k) => (kinds[k] ? diff.ids[k] || [] : [])))).filter((id) => Number.isInteger(id) && id > 0).sort((a, b) => a - b);

    /**
     * Asks for the version and the kinds, compares and marks. @param {{datasetId: string, mark: (ids: number[]) => any}} o
     * @returns {Promise<number[]|null>} the elements marked, null when cancelled or with nothing to compare with
     */
    async function open(o) {
      const choices = await modelDiff.choices(o.datasetId);
      if (!choices.length) { overlays.toast.show(t('changedsince.none'), { kind: 'info' }); return null; }
      const st = { choice: keyOf(choices[0]), kinds: /** @type {Record<string, boolean>} */ ({ added: true, moved: true, changed: true }) };
      const body = h('div', { class: 'dm-stack-sm', 'data-changed-since': '' },
        basic.select(t('changedsince.version'), choices.map((c) => ({ value: keyOf(c), label: c.label })), st.choice, (v) => { st.choice = v; }, { 'data-changed-since-version': '' }),
        ...KINDS.map((k) => h('label', { class: 'dm-check' }, h('input', { type: 'checkbox', checked: true, 'data-changed-since-kind': k, onchange: (ev) => { st.kinds[k] = !!ev.target.checked; } }), h('span', { text: t('changedsince.kind.' + k) }))));
      const ok = await overlays.dialog.open({ title: t('changedsince.title'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('changedsince.run'), variant: 'primary', value: true, primary: true }] });
      const ref = choices.find((c) => keyOf(c) === st.choice);
      if (!ok || !ref) return null;
      const ids = idsOf(await modelDiff.diff(o.datasetId, ref), st.kinds);
      if (ids.length) await o.mark(ids);
      overlays.toast.show(ids.length ? t('changedsince.done', { n: ids.length, version: ref.label }) : t('changedsince.nothing', { version: ref.label }), { kind: ids.length ? 'ok' : 'info' });
      return ids;
    }
    return { KINDS, idsOf, open };
  });
})();
