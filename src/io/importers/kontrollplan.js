// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Importer for a control plan in the exchange format `kontrollplan.json` (dataspatium-kontrollplan/1, docgen/control-plan-doc, KPL-4),
 * as the building committee receives it (KPL-12): the file is checked against its schema
 * (presets/kontrollplan/kontrollplan.schema.json) and refused when it does not match; its rows (control points, deviations, notices,
 * site visits) become a table with one row per item, and the project, the organisation, the wording and the plan's own checks are
 * kept with the table (`source.plan`), so that Kontrollera can try the plan against Boverket's checklist for building inspectors.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/kontrollplan', ['data/datasets'], (datasets) => {
    const FORMAT = 'dataspatium-kontrollplan/1';
    const sniff = (head) => new RegExp('"format"\\s*:\\s*"' + FORMAT.replace('/', '\\/') + '"').test(String(head || ''));
    function detect(file) { return /\.kontrollplan\.json$/i.test(file.name || ''); }
    const COLUMNS = [
      { name: 'nr', type: 'integer' }, { name: 'sort', type: 'text' }, { name: 'vad', type: 'text' }, { name: 'egenskapskrav', type: 'text' }, { name: 'krav', type: 'text' },
      { name: 'underlag', type: 'text' }, { name: 'metod', type: 'text' }, { name: 'vem', type: 'text' }, { name: 'roll', type: 'text' }, { name: 'skede', type: 'text' },
      { name: 'datum', type: 'text' }, { name: 'dokumentation', type: 'text' }, { name: 'status', type: 'text' }, { name: 'verifikat', type: 'integer' },
      { name: 'senaste_resultat', type: 'text' }, { name: 'id', type: 'text' }, { name: 'avser', type: 'text' },
    ];
    const str = (v) => (v === undefined || v === null ? null : String(v));
    /** The file read and checked against the schema; throws with what is wrong. @param {File} file */
    async function read(file) {
      let data;
      try { data = JSON.parse(String(await file.text()).replace(/^﻿/, '')); } catch (_e) { throw new Error(D.t('err.invalid.json')); }
      const cpdoc = await D.ensure(['docgen'], () => D.require('docgen/control-plan-doc'));
      const errors = cpdoc.validate(await cpdoc.schema(), data);
      if (errors.length) throw new Error(D.t('controlplan.import.invalid', { errors: errors.slice(0, 3).join('; ') }));
      return data;
    }
    function rowsOf(data) {
      return data.items.map((x, i) => [i + 1, x.kind, x.title, (x.properties || []).join(', '), str(x.requirement), str(x.basis), str(x.method), str(x.who), str(x.role), str(x.stage), str(x.due),
        str(x.documentation), x.status, (x.verifications || []).length, x.verifications && x.verifications.length ? x.verifications[x.verifications.length - 1].result : null, x.id, str(x.related)]);
    }
    async function preview(file) {
      const data = await read(file);
      return { columns: COLUMNS.map((c) => c.name), dataRows: rowsOf(data).slice(0, 50), header: true, declaredTypes: COLUMNS.map((c) => c.type), meta: { format: 'kontrollplan', items: data.items.length } };
    }
    /** @param {File} file @param {any} [options] @param {string} [name] */
    async function importFile(file, options = {}, name) {
      const data = await read(file);
      const plan = { wording: data.wording, model: data.model, project: data.project || {}, organisation: data.organisation || [], checks: data.checks || [], created: data.created };
      return datasets.create({ name: name || D.t('controlplan.import.name', { model: (data.model && data.model.name) || file.name }), columns: COLUMNS, rows: rowsOf(data),
        source: { kind: 'file', fileName: file.name, size: file.size, format: 'kontrollplan', plan }, description: D.t('controlplan.import.description') });
    }
    return { id: 'kontrollplan', kind: 'table', detect, sniff, preview, importFile, FORMAT, COLUMNS };
  });
})();
