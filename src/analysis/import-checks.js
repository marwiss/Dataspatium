// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks after the program that wrote a model (P-300): what its exports often leave wrong (data/import-scan, in a worker,
 * without Python), in the form of model health so that the same list shows both, those that matter most for the program first among
 * the equally grave. A check may have proposals, a row each with the steps that would mend it: guesses for a person to take or leave
 * (ui/kinds/import-card), never steps that are made by themselves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/import-checks', ['data/datasets', 'data/model', 'data/ifc-step', 'analysis/model-health', 'ui/i18n'], (datasets, model, ifcStep, health, i18n) => {
    const { t } = i18n;
    const CHECKS = [
      { id: 'I01', severity: 'major' }, { id: 'I02', severity: 'major' }, { id: 'I03', severity: 'minor' }, { id: 'I04', severity: 'minor' }, { id: 'I05', severity: 'minor' },
      { id: 'I06', severity: 'major' }, { id: 'I07', severity: 'major' }, { id: 'I08', severity: 'major' }, { id: 'I09', severity: 'info' }, { id: 'I10', severity: 'minor' },
    ];
    /** The programs known by the name in the file, and the checks to look at first for each (ifc-import-praxis.md, Per program). */
    const WRITERS = [
      { name: 'Revit', re: /revit/i, first: ['I02', 'I05', 'I03', 'I01', 'I04', 'I08', 'I09'] },
      { name: 'Archicad', re: /archicad/i, first: ['I02', 'I05', 'I01', 'I10'] },
      { name: 'Tekla', re: /tekla/i, first: ['I08', 'I02'] },
      { name: 'SketchUp', re: /sketchup/i, first: ['I02', 'I05'] },
      { name: 'Allplan', re: /allplan/i, first: ['I05', 'I02'] },
      { name: 'Civil 3D', re: /civil\s*3d/i, first: ['I02', 'I08', 'I05'] },
      { name: 'MagiCAD', re: /magicad/i, first: ['I02'] },
      { name: 'DDS-CAD', re: /dds-?cad/i, first: ['I02'] },
    ];
    /** The order the steps are taken in: a wall is made whole and its openings found before the doors are put in them. */
    const ORDER = ['I06', 'I05', 'I02', 'I01', 'I10', 'I03', 'I04', 'I09'];
    /** Which program wrote a model, '' for one that is not known. @param {string} application */
    const writerOf = (application) => (WRITERS.find((w) => w.re.test(String(application || ''))) || { name: '' }).name;
    /** The checks in the order for a program. @param {string} application */
    function checksFor(application) {
      const w = WRITERS.find((x) => x.re.test(String(application || ''))); if (!w) return CHECKS;
      const place = (c) => { const i = w.first.indexOf(c.id); return i < 0 ? w.first.length : i; };
      return CHECKS.slice().sort((a, b) => place(a) - place(b) || CHECKS.indexOf(a) - CHECKS.indexOf(b));
    }

    /**
     * @param {string} datasetId
     * @returns {Promise<any>} model health's result, with `writer`, `other` (someone else answers for the model, so nothing is
     *   proposed) and per check `proposals` [{key, to, why, from, value, types, n, typ, name, steps}] and `more`, those not listed
     */
    async function run(datasetId) {
      const ds = await datasets.get(datasetId);
      const original = ds ? await model.original(datasetId) : null;
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : datasetId }));
      const t0 = performance.now();
      const raw = await ifcStep.imported(original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes));
      for (const c of Object.values(raw.checks)) if (c.count && c === raw.checks.I09) c.level = 'info';
      const application = String((ds.model && ds.model.application) || ''); const other = !!(ds.source && ds.source.owner === 'other');
      const r = health.resultOf(raw, { datasetId, name: ds.name, seconds: Math.round((performance.now() - t0) / 100) / 10 }, checksFor(application));
      for (const c of r.checks) { const x = raw.checks[c.id] || {}; c.proposals = other ? [] : x.proposals || []; c.more = other ? 0 : x.more || 0; }
      return Object.assign(r, { writer: writerOf(application), application, other });
    }

    /** What a check found in an example, in words. @param {{id: string}} check @param {any} x @returns {string} */
    const detailOf = (check, x) => (!x.detail ? '' : check.id === 'I08' ? t('importcheck.I08.' + x.detail) : check.id === 'I02' || check.id === 'I09' ? '→ ' + x.detail : check.id === 'I03' ? t('importcheck.I03.as', { type: x.detail }) : x.detail);
    /** A proposal in one line. @param {any} p @returns {string} */
    const rowText = (p) => t('importcheck.row.' + p.key, { name: p.name || p.typ, typ: p.typ, n: i18n.formatNumber(p.n), to: p.to || t('importcheck.row.none'), from: p.from || '', types: p.types || 0,
      why: p.why ? t('importcheck.why.' + p.why) : '', value: p.value === true ? t('common.yes') : p.value === false ? t('common.no') : String(p.value === undefined ? '' : p.value) });
    /** The steps of the chosen proposals, in the order they are to be made. @param {any} result @param {Set<any>} chosen */
    const stepsOf = (result, chosen) => ORDER.flatMap((id) => { const c = result.checks.find((x) => x.id === id); return ((c && c.proposals) || []).filter((p) => chosen.has(p)).flatMap((p) => p.steps); });
    return { CHECKS, WRITERS, writerOf, checksFor, run, detailOf, rowText, stepsOf, ORDER };
  });
})();
