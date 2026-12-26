// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an export may be of only a part, or on another paper, as a command or a flow asks for it (P-2841): which of a model's sheets, by
 * number or by storey, which storeys get an IFC file of their own (P-2858), and the paper and scale of its drawings or of a detailed plan's sheet. What the format does not take is an error that
 * says so, never passed over. The answer is plain data for io/export: `sheets` are places in the model's definition, so that a cleaned copy
 * (data/share-scan exportCopy) gives the same part.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/export-choice', ['data/datasets', 'data/model-drawings'], (datasets, drawings) => {
    const t = (k, p) => D.t(k, p); const say = (k, p) => t('commands.export.' + k, p);
    const NAMES = ['sheets', 'storeys', 'paper', 'scale'];
    /** @param {string} format */
    const ofModel = (format) => /^model-drawings(-svg|-dxf)?$/.test(format);
    const given = (v) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
    /**
     * @param {string} id the dataset @param {string} format @param {{sheets?: number[]|null, storeys?: string[]|null, paper?: string|null, scale?: number|null}} p
     * @returns {Promise<{sheets?: number[], paper?: string, scale?: number, leaveStoreys?: number[]}|null>} null when nothing is chosen
     */
    async function of(id, format, p) {
      const asked = NAMES.filter((k) => given(p[k])); if (!asked.length) return null; const out = /** @type {any} */ ({});
      const one = (name, v, list) => { if (!list.map(String).includes(String(v))) throw new Error(say('err.value', { name, value: String(v), list: list.join(', ') })); return v; };
      const meta = await datasets.get(id); const plan = /^plan-sheet(-svg)?$/.test(format) && ((meta && meta.plan) || {}).slag !== 'oversiktsplan';
      const takes = ofModel(format) ? NAMES : plan ? ['paper', 'scale'] : format === 'model-storeys' ? ['storeys'] : []; const no = asked.find((k) => !takes.includes(k)); if (no) throw new Error(say('err.format', { name: no, format }));
      if (format === 'model-storeys') {
        // A storey by its name, or with its building's before it where two buildings have one alike; what lies on none by the word the app has for it.
        const kit = await D.ensure(['model', 'export'], () => D.require('io/exporters/storey-files')); const { parts } = await kit.plan(id); const low = (s) => String(s).trim().toLowerCase(); const want = (p.storeys || []).map(low);
        const called = (x) => [kit.nameOf(x), x.name].filter(Boolean).map(low); const lost = want.findIndex((w) => !parts.some((x) => called(x).includes(w)));
        if (lost >= 0) throw new Error(say('err.storey', { name: (p.storeys || [])[lost], list: parts.map(kit.nameOf).join(', ') }));
        return { leaveStoreys: parts.filter((x) => !called(x).some((n) => want.includes(n))).map((x) => x.id) };
      }
      if (given(p.paper)) out.paper = one('paper', p.paper, drawings.PAPERS);
      if (given(p.scale)) { if (plan) one('scale', p.scale, (await D.ensure(['export'], () => D.require('viz/plan-sheet'))).CHOICES); out.scale = Number(p.scale); if (!(out.scale >= 1 && out.scale <= 5000 || plan)) throw new Error(say('err.value', { name: 'scale', value: String(p.scale), list: '1–5000' })); }
      if (!given(p.sheets) && !given(p.storeys)) return out;
      const def = await drawings.read(id); const all = def.drawings.map((_d, i) => i); let which = all;
      if (given(p.sheets)) { which = Array.from(new Set((p.sheets || []).map(Number))); const bad = which.find((n) => !def.drawings[n - 1]); if (bad !== undefined) throw new Error(t('commands.sheet.err.number', { n: bad, of: all.length })); which = which.map((n) => n - 1); }
      if (given(p.storeys)) {
        const low = (s) => String(s).trim().toLowerCase(); const names = await drawings.storeysIn(id); const lost = (p.storeys || []).find((s) => !names.some((n) => low(n) === low(s))); if (lost !== undefined) throw new Error(t('commands.sheet.err.storey', { name: lost, list: names.join(', ') }));
        const want = new Set((p.storeys || []).map(low)); which = which.filter((i) => drawings.onSheet(def.drawings[i]).some((x) => x.storey && want.has(low(x.storey))));
      }
      if (!which.length) throw new Error(say('err.none')); out.sheets = which.sort((a, b) => a - b); return out;
    }
    return { NAMES, of };
  });
})();
