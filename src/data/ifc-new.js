// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A new, empty building model (OB-06 Schemaval för nya modeller): data/ifc-start writes an IFC file with a project in metres, the
 * model contexts, a site, a building and a first storey in the schema the person chooses (IFC4X3_ADD2 by default, IFC4 or IFC2X3),
 * and the file becomes a model dataset like any imported one. No Python and no internet (P-986); the steps that then build in the
 * model are the wheel's, whose components are asked for when they are first previewed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-new', ['data/ifc-start'], (start) => {
    /** The schemas offered, the default first; the names are the IFC schema identifiers. */
    const SCHEMAS = ['IFC4X3_ADD2', 'IFC4', 'IFC2X3'];
    const DEFAULT_SCHEMA = SCHEMAS[0];
    const clean = (value, fallback) => {
      const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 255);
      return text || fallback;
    };

    /**
     * The settings of a new model with the defaults filled in, or an error the person can act on.
     * @param {{name?: string, schema?: string, project?: string, site?: string, building?: string, storey?: string, elevation?: number}} input
     * @returns {{name: string, schema: string, project: string, site: string, building: string, storey: string, elevation: number}}
     */
    function settings(input = {}) {
      const asked = String(input.schema || DEFAULT_SCHEMA).toUpperCase(); const schema = asked === 'IFC4X3' ? 'IFC4X3_ADD2' : asked; // 4.3 is written by its published addendum
      if (!SCHEMAS.includes(schema)) throw new Error(D.t('newmodel.err.schema', { schema, list: SCHEMAS.join(', ') }));
      const elevation = input.elevation == null || input.elevation === '' ? 0 : Number(input.elevation);
      if (!Number.isFinite(elevation)) throw new Error(D.t('newmodel.err.elevation'));
      const project = clean(input.project, D.t('newmodel.default.project'));
      return {
        name: clean(input.name, project),
        schema,
        project,
        site: clean(input.site, D.t('newmodel.default.site')),
        building: clean(input.building, D.t('newmodel.default.building')),
        storey: clean(input.storey, D.t('newmodel.default.storey')),
        elevation,
      };
    }

    /** The optional fields of the section Beteckningar in the form (identity), in their order there. */
    const IDENTITY_FIELDS = ['property', 'building_number', 'building_name', 'building_id', 'storey_description', 'author', 'organization'];

    /**
     * The Swedish names and numbers of a new model for data/ifc-start (recommendations 2, 11 and 15 of the Praxi and native IFC studies,
     * B3 of Boverket's report 2024:26), each key only when its field is filled in: a property designation names the site (IfcSite.Name,
     * with a site name entered as its LongName) and is its Pset_LandRegistration.LandID; a building number names the building
     * (IfcBuilding.Name) and the building's name is its LongName (else the building entered, when there is a number); the national
     * building id goes to Pset_BuildingCommon.BuildingID; the first storey's description to its Description; author and organisation,
     * personal data, to the file's header only when entered; `party` (organisation, role, designation, contact) becomes the model's
     * responsible party (recommendation 8 of the study of the IFC and BCF guidelines).
     * @param {{[key: string]: any}} input the form's values
     * @returns {{site?: string, site_long_name?: string, land_id?: string, building?: string, building_long_name?: string, building_id?: string, storey_description?: string, author?: string, organization?: string, party?: any}}
     */
    function identity(input = {}) {
      const v = (key) => clean(input[key], '');
      /** @type {any} */
      const out = {};
      const property = v('property'); const number = v('building_number');
      if (property) { out.site = property; out.land_id = property; if (v('site')) out.site_long_name = v('site'); }
      if (number) out.building = number;
      const longName = v('building_name') || (number ? v('building') : '');
      if (longName) out.building_long_name = longName;
      for (const key of ['building_id', 'storey_description', 'author', 'organization']) if (v(key)) out[key] = v(key);
      // The responsible party (the form of ui/bearbeta/party), checked as the core's set_responsible_party takes it.
      const party = input.party && typeof input.party === 'object' ? input.party : null;
      if (party && Object.values(party).some((x) => clean(x, ''))) {
        const op = D.require('ai/write-tools').partyOp(party, { person: true });
        delete op.tool;
        out.party = op;
      }
      return out;
    }

    /** A file name from the dataset name: letters, digits, dashes and underscores, ending in .ifc. */
    function fileNameOf(name) {
      const base = String(name || 'model').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
      return (base || 'model') + '.ifc';
    }

    /**
     * Write a new model and keep it as a model dataset.
     * @param {Parameters<typeof settings>[0] & {[key: string]: any}} input the settings, the optional fields of identity(), and siteOnly
     *   for a site model without a building
     * @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{dataset: any, info: any}>}
     */
    async function create(input, options = {}) {
      const s = settings(input);
      // A site model (ui/datasets/site-from-map) has the project and the site and no building or storey (site_only).
      const fileName = fileNameOf(s.name);
      const made = start.write(s.schema, Object.assign({ project: s.project, site: s.site, building: s.building, storey: s.storey, elevation: s.elevation }, identity(input), input.siteOnly ? { site_only: true } : {}), { fileName });
      // Through the importer like any other file, so that the list, the store and the kind of dataset follow as usual.
      const file = new File([/** @type {any} */ (made.bytes)], fileName, { type: 'application/x-step' });
      const meta = await D.require('io/import').run(file, {}, null, s.name, options.onProgress ? (p) => options.onProgress(Number(p && p.share) || 0) : undefined);
      const datasets = D.require('data/datasets');
      await datasets.updateMeta(meta.id, { source: { kind: 'new', fileName, schema: s.schema, createdAt: new Date().toISOString() }, description: D.t(input.siteOnly ? 'sitemodel.description' : 'newmodel.description', { schema: s.schema }) });
      return { dataset: await datasets.get(meta.id), info: { schema: s.schema, entities: made.entities, storeys: made.storeys } };
    }

    return { SCHEMAS, DEFAULT_SCHEMA, IDENTITY_FIELDS, settings, identity, fileNameOf, create };
  });
})();
