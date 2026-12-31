// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's defects as issues to its owner (P-405): one BCF topic per defect (analysis/defects), with what is wrong, why it matters,
 * how it is put right in the export of the program that wrote the model, the first elements in words, and a viewpoint with up to
 * MOST of them. The same defect of the same model keeps its guid, so that it is not made twice on a server. ui/share/defect-send
 * takes the person through the review before anything leaves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/defect-issues', ['data/datasets', 'data/model', 'data/bcf-xml', 'engines/ifc-said', 'analysis/defects', 'analysis/findings', 'ui/i18n'], (datasets, model, bcfXml, ifc, defects, findings, i18n) => {
    const { t } = i18n;
    /** The most elements a viewpoint has, and those the description names. */
    const MOST = 500; const LINES = 10;

    /** What a model's issues are the same within: its project on the server, and its IfcProject (or its name). @param {any} ds @returns {string} */
    function scopeOf(ds) {
      const cde = ds.source && ds.source.cde; const head = bcfXml.headerOf(ds)[0];
      return [cde && cde.projectId ? cde.projectId : '', (head && head.ifc_project) || ds.name].join('/');
    }
    /** The defect's elements that have a GlobalId, at most MOST. */
    async function elementsOf(datasetId, d) {
      if (!d.where) return [];
      const { engine } = await datasets.ensureOpen(datasetId);
      const r = await engine.exec(`select id, guid, typ, namn from data where (${d.where}) and guid is not null order by id limit ${MOST}`);
      return r[0] ? r[0].values.map((x) => ({ id: Number(x[0]), guid: String(x[1]), typ: String(x[2] || ''), namn: String(x[3] || ''), detail: '' })) : [];
    }
    /** The boxes of elements by their STEP id, in the model's coordinates; none when the geometry cannot be read. */
    async function boxesOf(datasetId, elements) {
      const boxes = new Map();
      const want = new Set(elements.map((e) => e.id));
      const types = Array.from(new Set(elements.map((e) => e.typ.toUpperCase()))).filter((x) => x && !/^IFC(PROJECT|BUILDING|BUILDINGSTOREY)$/.test(x));
      if (!types.length) return boxes;
      try {
        const file = await model.original(datasetId);
        for (const b of await ifc.bodies(file.bytes, types)) {
          if (!want.has(b.id)) continue;
          const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < b.pos.length; i++) { const k = i % 3; if (b.pos[i] < min[k]) min[k] = b.pos[i]; if (b.pos[i] > max[k]) max[k] = b.pos[i]; }
          boxes.set(b.id, { min, max });
        }
      } catch (err) { D.log('defects', err); }
      return boxes;
    }
    /**
     * The defects as issues in analysis/clash's form (issuesFile, sendIssues).
     * @param {any} ds the model dataset's record @param {any[]} list defects of `gather` @param {{program?: string, application?: string, approved?: any[]}} [from] the program that wrote the model, and its
     *   approved findings, which are told with their reasons in the issue of the same check
     * @returns {Promise<Array<{title: string, description: string, guids: {topic: string, viewpoint: string}, viewpoint: any}>>}
     */
    async function issuesOf(ds, list, from = {}) {
      const scope = scopeOf(ds);
      const elements = new Map();
      for (const d of list) elements.set(d.key, await elementsOf(ds.id, d));
      const boxes = await boxesOf(ds.id, Array.from(elements.values()).flat());
      const out = [];
      for (const d of list) {
        const found = elements.get(d.key);
        const examples = (d.examples.some((x) => x.detail) || !found.length ? d.examples : found).slice(0, LINES);
        const lines = examples.map((x) => [x.typ, x.namn, x.guid || (x.id !== null ? '#' + x.id : ''), x.detail].filter(Boolean).join(' · ')).filter(Boolean).map((x) => '- ' + x);
        if (d.count > lines.length && lines.length) lines.push(t('kontrollera.classes.more', { n: i18n.formatNumber(d.count - lines.length) }));
        const topic = await bcfXml.guidOf(scope, 'defect/' + d.key);
        const seen = found.map((e) => boxes.get(e.id)).filter(Boolean);
        const viewpoint = seen.length ? {
          perspective_camera: bcfXml.cameraOfBox({ min: [0, 1, 2].map((k) => Math.min(...seen.map((b) => b.min[k]))), max: [0, 1, 2].map((k) => Math.max(...seen.map((b) => b.max[k]))) }),
          components: { selection: found.map((e) => ({ ifc_guid: e.guid, originating_system: 'Dataspatium' })), coloring: [], visibility: { default_visibility: true } },
        } : null;
        out.push({
          title: t('defects.issue.title', { name: d.source === 'ids' ? d.title : [d.code, d.title].filter(Boolean).join(' '), n: i18n.formatNumber(d.count) }).slice(0, 255),
          description: [d.why, `${t('defects.issue.advice')} ${defects.adviceFor(d.fix, from.program || '', { app: false })}`, from.application ? t('defects.issue.program', { name: from.application }) : '', lines.join('\n'),
            findings.noteOf((from.approved || []).filter((x) => x.defect.key === d.key).map((x) => ({ name: [x.finding.typ, x.finding.namn, x.finding.guid].filter(Boolean).join(' · ') || t('approve.whole'), by: x.by })), LINES)].filter(Boolean).join('\n\n'),
          guids: { topic, viewpoint: await bcfXml.guidOf(topic, 'viewpoint') }, viewpoint,
        });
      }
      return out;
    }
    return { MOST, scopeOf, issuesOf, boxesOf };
  });
})();
