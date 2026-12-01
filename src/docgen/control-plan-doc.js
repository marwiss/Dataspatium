// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The control plan as documents (KPL-4): the context of the built-in templates Kontrollplan (in the column forms of the municipal
 * templates of Kalmar, Knivsta and Haninge) for a model's control plan (data/control-plan), and the plan as the exchange format
 * `kontrollplan.json` (presets/kontrollplan/kontrollplan.schema.json, after Boverket's proposal of 2023 for an information set until a
 * national format exists), checked against the schema here. The context and the JSON are built from the copies the review let go
 * (ui/share/review `points`), never from more than the person chose. Every value is literal text for the Markdown
 * (docgen/markdown.literal), so data never becomes markup.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/control-plan-doc', ['docgen/markdown', 'data/datasets', 'data/control-plan'], (markdown, datasets, plan) => {
    const t = (k, p) => D.t(k, p);
    const lit = markdown.literal;
    /** The built-in templates, one per municipal column form. */
    const TEMPLATES = ['builtin-kontrollplan-kalmar', 'builtin-kontrollplan-knivsta', 'builtin-kontrollplan-haninge', 'builtin-kontrollplan-sammanstallning', 'builtin-kontrollplan-utlatande'];
    const FORMAT = 'dataspatium-kontrollplan/1';
    const SCHEMA = 'presets/kontrollplan/kontrollplan.schema.json';

    const last = (p) => (p.verifications.length ? p.verifications[p.verifications.length - 1] : null);
    const word = (prefix, v, list) => (v ? (list.includes(v) ? t(prefix + v) : v) : '');
    /** One row of a table: every value literal. */
    function row(p, n) {
      const v = last(p);
      const methodWord = word('controlplan.method.', p.method, plan.METHODS);
      return {
        nr: String(n), vad: lit(p.title), egenskapskrav: lit(p.properties.join(', ')), krav: lit(p.requirement), underlag: lit(p.basis), metod: lit(methodWord),
        vem: lit(p.who), roll: lit(p.role ? t('controlplan.role.' + p.role) : ''), vem_roll: lit(p.who ? (p.role ? `${p.who} (${t('controlplan.role.' + p.role)})` : p.who) : ''),
        skede: lit(p.stage), datum: lit(p.due), dokumentation: lit(word('controlplan.doc.', p.documentation, plan.DOCUMENTS)), status: lit(t('controlplan.status.' + p.status)),
        resultat: lit(v ? [t('controlplan.result.' + v.result), [v.value, v.unit].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''),
        anmarkning: lit(v ? v.note : ''), signatur: lit(v ? [v.who, v.date].filter(Boolean).join(' ') : ''), bilagor: v ? String(v.files.length) : '0',
        atgard: lit(p.action), kontrolltext: lit(p.requirementText ? p.requirementText.slice(0, 600) : ''),
      };
    }
    /**
     * The context of a control-plan template for a model, from the reviewed copies of its rows when given.
     * @param {string} datasetId the model @param {{points?: any[]}} [options]
     */
    async function context(datasetId, options = {}) {
      const meta = await datasets.get(datasetId);
      if (!meta) throw new Error(t('err.dataset.gone'));
      const points = options.points || (await plan.list(datasetId));
      const facts = await plan.info(datasetId);
      const findings = plan.check(points, facts);
      const pr = facts.project;
      const wording = plan.wordingOf(pr);
      const of = (kind) => points.filter((p) => p.kind === kind);
      const titleOf = new Map(points.map((p) => [p.guid, p.title]));
      const people = options.organisation || facts.organisation;
      return {
        titel: lit(t('controlplan.doc.title', { model: meta.name })), modell: lit(meta.name), datamangd: lit(meta.name), app: 'Dataspatium', datum: new Date().toISOString().slice(0, 10),
        lydelse: lit(wording ? t('controlplan.wording.' + wording) : t('controlplan.wording.unknown')),
        projekt: { fastighet: lit(pr.property), diarienummer: lit(pr.caseNumber), atgard: lit(pr.action), ansokan: lit(pr.applied), start: lit(pr.start), klart: lit(pr.end) },
        organisation: people.map((x) => ({ roll: lit(x.role ? t('controlplan.role.' + x.role) : ''), namn: lit(x.name), initialer: lit(x.initials), foretag: lit(x.company), certifikat: lit(x.certificate) })),
        punkter: of('point').map(row),
        avvikelser: of('deviation').map((p, i) => Object.assign(row(p, i + 1), { punkt: lit(titleOf.get(p.related) || '') })),
        anmalningar: of('notice').map(row),
        besok: of('visit').map(row),
        kontroller: findings.filter((f) => f.level !== 'info').map((f) => ({ niva: lit(t('controlplan.level.' + f.level)), text: lit(t('controlplan.check.' + f.code, f.params || {})) })),
        kalla_bfs: points.some((p) => p.requirementRef) ? lit(`${t('bfs.source')} ${t('bfs.source.name')}, ${D.require('api/bfs').SOURCE_URL}. ${t('bfs.nolegal')}`) : '',
        antal: String(of('point').length),
        // The summary for the final consultation (KPL-11, PBL 10 kap. 34 §): every verification, the deviations that are still open,
        // what is not yet checked, the visits and notices carried out, and the controlling official for the draft of the statement.
        alla_verifikat: points.flatMap((p) => p.verifications.map((v) => ({ punkt: lit(p.title), sort: lit(p.kind === 'point' ? '' : t('controlplan.kind.' + p.kind)),
          resultat: lit(t('controlplan.result.' + v.result)), matvarde: lit([v.value, v.unit].filter(Boolean).join(' ')), metod: lit(word('controlplan.method.', v.method || p.method, plan.METHODS)),
          anmarkning: lit(v.note), vem: lit(v.who), datum: lit(v.date), bilagor: lit(v.files.map((f) => f.name).join(', ')),
          signatur: lit(v.server && v.server.verified ? t('controlplan.signature.' + v.server.verified.state) : v.server && v.server.signature ? t('controlplan.signature.signed') : '') }))),
        oppna_avvikelser: of('deviation').filter((p) => !['fixed', 'void'].includes(p.status)).map((p, i) => Object.assign(row(p, i + 1), { punkt: lit(titleOf.get(p.related) || '') })),
        ej_kontrollerade: of('point').filter((p) => p.status === 'open').map(row),
        summering: {
          punkter: String(of('point').length), godkanda: String(of('point').filter((p) => p.status === 'done').length),
          avvikelser: String(of('deviation').length), atgardade: String(of('deviation').filter((p) => p.status === 'fixed').length),
          oppna: String(of('deviation').filter((p) => !['fixed', 'void'].includes(p.status)).length), ej_kontrollerade: String(of('point').filter((p) => p.status === 'open').length),
          besok: String(of('visit').length), besok_gjorda: String(of('visit').filter((p) => p.status === 'done').length),
          anmalningar: String(of('notice').length), anmalningar_gjorda: String(of('notice').filter((p) => p.status === 'done').length),
        },
        allt_klart: of('point').every((p) => ['done', 'fixed', 'void'].includes(p.status)) && of('deviation').every((p) => ['fixed', 'void'].includes(p.status)),
        inte_klart: !(of('point').every((p) => ['done', 'fixed', 'void'].includes(p.status)) && of('deviation').every((p) => ['fixed', 'void'].includes(p.status))),
        ka: (() => { const k = people.find((x) => x.role === 'ka'); return k ? { namn: lit(k.name || k.initials), certifikat: lit(k.certificate), foretag: lit(k.company) } : { namn: '', certifikat: '', foretag: '' }; })(),
      };
    }

    // ---- kontrollplan.json -------------------------------------------------------------------------------------------------
    /**
     * The plan in the exchange format: the project, the organisation, the rows with their verifications (attachments by name, size
     * and type, the bytes stay in the BCF file) and the plan's checks. From the reviewed copies.
     * @param {any} meta the model's record @param {any[]} points @param {{project: any, organisation: any[]}} facts
     */
    function toJson(meta, points, facts) {
      const ref = (r) => (r ? { regulation: r.regulation, abbreviation: r.abbreviation || undefined, section: r.paragraph, heading: r.heading || undefined, inForce: r.inForce || undefined, updated: r.updated || undefined, link: r.link || undefined } : undefined);
      const out = {
        format: FORMAT, created: new Date().toISOString(), app: { name: 'Dataspatium', version: D.version },
        wording: plan.wordingOf(facts.project) || 'unknown',
        model: { name: meta ? meta.name : '', file: (meta && meta.model && (meta.model.headerName || meta.model.file)) || undefined, ifcProject: (meta && meta.model && meta.model.projectGuid) || undefined },
        project: Object.fromEntries(Object.entries(facts.project).filter(([, v]) => v)),
        organisation: facts.organisation.map((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v))),
        items: points.map((p) => ({
          id: p.guid, kind: p.kind, title: p.title, status: p.status, properties: p.properties,
          requirement: p.requirement || undefined, requirementSource: ref(p.requirementRef), basis: p.basis || undefined, method: p.method || undefined,
          who: p.who || undefined, role: p.role || undefined, stage: p.stage || undefined, due: p.due || undefined, documentation: p.documentation || undefined,
          related: p.related || undefined, action: p.action || undefined, elements: p.elements, view: p.viewpoint || undefined,
          verifications: p.verifications.map((v) => ({ id: v.guid, result: v.result, value: v.value || undefined, unit: v.unit || undefined, method: v.method || undefined, note: v.note || undefined, who: v.who || undefined, date: v.date,
            attachments: v.files.map((f) => ({ name: f.name, type: f.type, size: f.bytes ? f.bytes.length : 0 })) })),
        })),
        checks: plan.check(points, facts).map((f) => ({ level: f.level, code: f.code, item: f.guid || undefined })),
      };
      return JSON.parse(JSON.stringify(out));
    }

    /**
     * A small checker for the subset of JSON Schema the schema uses (type, required, properties, items, enum, pattern, minimum,
     * maximum, const, additionalProperties false, $ref to #/$defs). Returns the paths and what is wrong; empty when valid.
     * @param {any} schema @param {any} value @returns {string[]}
     */
    function validate(schema, value) {
      const errors = [];
      const defs = schema.$defs || {};
      const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
      function walk(s, v, path) {
        if (s.$ref) { const name = String(s.$ref).replace('#/$defs/', ''); s = defs[name]; if (!s) { errors.push(`${path}: unknown $ref`); return; } }
        if (s.const !== undefined && v !== s.const) errors.push(`${path}: must be ${JSON.stringify(s.const)}`);
        if (s.type) {
          const types = Array.isArray(s.type) ? s.type : [s.type];
          const actual = typeOf(v);
          if (!types.includes(actual) && !(actual === 'integer' && types.includes('number'))) { errors.push(`${path}: ${actual} is not ${types.join('|')}`); return; }
        }
        if (s.enum && !s.enum.includes(v)) errors.push(`${path}: ${JSON.stringify(v)} is not one of ${s.enum.join(', ')}`);
        if (s.pattern && typeof v === 'string' && !new RegExp(s.pattern).test(v)) errors.push(`${path}: does not match ${s.pattern}`);
        if (typeof v === 'number') { if (s.minimum !== undefined && v < s.minimum) errors.push(`${path}: below ${s.minimum}`); if (s.maximum !== undefined && v > s.maximum) errors.push(`${path}: above ${s.maximum}`); }
        if (Array.isArray(v) && s.items) v.forEach((x, i) => walk(s.items, x, `${path}[${i}]`));
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          for (const k of s.required || []) if (!(k in v)) errors.push(`${path}: ${k} is required`);
          const props = s.properties || {};
          for (const [k, x] of Object.entries(v)) {
            if (props[k]) walk(props[k], x, `${path}.${k}`);
            else if (s.additionalProperties === false) errors.push(`${path}: ${k} is not allowed`);
          }
        }
      }
      walk(schema, value, '$');
      return errors;
    }
    /** The schema shipped with the app. @returns {Promise<any>} */
    async function schema() { return JSON.parse(await D.assets.loadText(SCHEMA)); }

    return { TEMPLATES, FORMAT, SCHEMA, context, toJson, validate, schema };
  });
})();
