// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The IFC graph worked out in the browser, without a server (IB-07): the graph IFC-DB keeps of a model in a server's database,
 * made from the model's IFC file with IFClite's schema tables (data/ifc-step `graph`) and saved as a graph dataset (data/graph). A
 * node keeps all its labels in the property `etiketter`, so analysis/cypher finds an IfcWallStandardCase as IfcWall and as Entity;
 * the node's label is its class. Geometry is left out as the server leaves it out of its skeleton (data/ifc-graph
 * GEOMETRY_LABELS); a reference to it keeps the STEP id in `<attribute>__step`. A Model node carries the model's facts, so the
 * graph workbench's views (data/ifc-graph VIEWS), which filter on `model_id`, read the dataset as they read the server's graph.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-local-graph', ['data/model', 'data/graph', 'data/ifc-graph', 'data/ifc-step'], (model, graph, ifcGraph, ifcStep) => {
    /** The version of the graph's shape that IFC-DB documents (its `form_version`). */
    const FORM_VERSION = 2;
    /** A display name for a node: its Name, else its GlobalId, else class and STEP id. */
    function nameOf(n) {
      const p = n.props || {};
      if (p.Name !== undefined && p.Name !== null && p.Name !== '') return String(p.Name);
      if (p.GlobalId) return String(p.GlobalId);
      return `${p.ifc_class || 'Entity'} #${p.step_id}`;
    }
    /**
     * The graph of an IFC file as a graph for data/graph: nodes {id, label, name, properties} and edges {id, source, target, type,
     * properties}, with a Model node first.
     * @param {{schema: string, fileSchema: string, nodes: any[], edges: any[], lines: number, skipped: number, unknown: number}} made
     * @param {{modelId: string, fileName?: string}} info
     */
    function toGraph(made, info) {
      const nodes = [{ id: info.modelId, label: 'Model', name: info.fileName || info.modelId,
        properties: { id: info.modelId, etiketter: ['Model'], format: 'step', schema: made.fileSchema, form_version: FORM_VERSION, geometry: 'none',
          file_name: info.fileName || '', entities: made.nodes.length, relationships: made.edges.length, lines: made.lines, state: 'done',
          imported_at: new Date().toISOString() } }];
      for (const n of made.nodes) nodes.push({ id: n.id, label: n.labels[1] || n.labels[0], name: nameOf(n), properties: Object.assign({ etiketter: n.labels }, n.props) });
      const edges = made.edges.map((e, i) => ({ id: `r${i + 1}`, source: e.source, target: e.target, type: e.type, properties: e.props || {} }));
      return { nodes, edges, directed: true };
    }
    /**
     * The IFC graph of a model dataset, not saved. @param {string} datasetId a model dataset with its IFC file @param {{onProgress?: (p: {phase: string, done: number, total: number}) => void}} [options]
     * @returns {Promise<{graph: any, made: any, file: any}>}
     */
    async function make(datasetId, options = {}) {
      const file = await model.original(datasetId);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const made = await ifcStep.graph(file.bytes, { modelId: datasetId, geometry: ifcGraph.GEOMETRY_LABELS, onProgress: options.onProgress });
      return { graph: toGraph(made, { modelId: datasetId, fileName: file.name || '' }), made, file };
    }
    /**
     * Make the IFC graph of a model dataset and save it as a new graph dataset.
     * @param {string} datasetId a model dataset with its IFC file
     * @param {{name?: string, onProgress?: (p: {phase: string, done: number, total: number}) => void}} [options]
     * @returns {Promise<{meta: any, nodes: number, edges: number, skipped: number, schema: string}>}
     */
    async function build(datasetId, options = {}) {
      const { graph: g, made, file } = await make(datasetId, options); const modelId = datasetId;
      const meta = await graph.createGraphDataset({ name: options.name || file.name || datasetId, graph: g,
        description: D.t('ifcgraph.local.description'), source: { kind: 'derived', from: datasetId, format: 'ifc-graph', schema: made.fileSchema },
        meta: { ifcGraph: { modelId, schema: made.fileSchema, formVersion: FORM_VERSION, skipped: made.skipped, unknown: made.unknown, typeParts: made.nodes.filter((n) => n.props.part_of_type !== undefined).length } } });
      return { meta, nodes: made.nodes.length, edges: made.edges.length, skipped: made.skipped, schema: made.fileSchema };
    }
    return { FORM_VERSION, toGraph, make, build };
  });
})();
