// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An environmental product declaration out of a file in ILCD+EPD (P-2444): the XML of its process data set, and of its flow, flow
 * property, unit group and source when they come with it in the ZIP it is published in. The names, the identifiers and the units are
 * facts of the format (InDataWG/ILCD-EPD-Data-Format, Apache 2.0, read 2026-12-25; versions 1.1 to 1.3); no text of a standard is quoted.
 *
 * What is read is told apart from what is not: an indicator counts as one the app knows by its identifier alone, never by its name; a
 * module without a value is missing, never nothing; the climate indicators of EN 15804+A1 (one) and +A2 (total, fossil, biogenic, land
 * use; GWP-GHG in the Nordic countries) have codes of their own; and the declared unit is known only when the flow says it.
 * The XML is somebody else's: a document type declaration (which entities need) is refused, and so are more bytes, levels and elements
 * than a declaration has. No DOM and no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/epd-file', ['io/xml-scan'], (xml) => {
    /** `bytes` a file's, `total` of all the files read out of a ZIP, `files` how many of them. */
    const LIMITS = { bytes: 10 * 1024 * 1024, total: 60 * 1024 * 1024, files: 400, depth: 60, elements: 200000, indicators: 300, amounts: 200, text: 300 };
    const NS = { process: 'http://lca.jrc.it/ILCD/Process', flow: 'http://lca.jrc.it/ILCD/Flow', property: 'http://lca.jrc.it/ILCD/FlowProperty', units: 'http://lca.jrc.it/ILCD/UnitGroup', source: 'http://lca.jrc.it/ILCD/Source' };
    /** The modules, in order; a file may give A1, A2 and A3 apart or together. */
    const MODULES = ['A1', 'A2', 'A3', 'A1-A3', 'A4', 'A5', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'C1', 'C2', 'C3', 'C4', 'D'];
    /** The stages shown: A1–A3 as one. */
    const STAGES = MODULES.filter((m) => !['A1', 'A2', 'A3'].includes(m));
    const CO2 = '1ebf3012-d0db-4de2-aefd-ef30cedb0be1';
    /** Identifier → code, the set it belongs to ('' for both, `nordic` for a national one) and its unit. */
    const INDICATORS = /** @type {Record<string, [string, string, string]>} */ ({
      '20f32be5-0398-4288-9b6d-accddd195317': ['PERE', '', 'MJ'], 'fb3ec0de-548d-4508-aea5-00b73bf6f702': ['PERM', '', 'MJ'], '53f97275-fa8a-4cdd-9024-65936002acd0': ['PERT', '', 'MJ'],
      'ac857178-2b45-46ec-892a-a9a4332f0372': ['PENRE', '', 'MJ'], '1421caa0-679d-4bf4-b282-0eb850ccae27': ['PENRM', '', 'MJ'], '06159210-646b-4c8d-8583-da9b3b95a6c1': ['PENRT', '', 'MJ'],
      'c6a1f35f-2d09-4f54-8dfb-97e502e1ce92': ['SM', '', 'kg'], '64333088-a55f-4aa2-9a31-c10b07816787': ['RSF', '', 'MJ'], '89def144-d39a-4287-b86f-efde453ddcb2': ['NRSF', '', 'MJ'], '3cf952c8-f3a4-461d-8c96-96456ca62246': ['FW', '', 'm3'],
      '430f9e0f-59b2-46a0-8e0d-55e0e84948fc': ['HWD', '', 'kg'], 'b29ef66b-e286-4afa-949f-62f1a7b4d7fa': ['NHWD', '', 'kg'], '3449546e-52ad-4b39-b809-9fb77cea8ff6': ['RWD', '', 'kg'],
      'a2b32f97-3fc7-4af2-b209-525bc6426f33': ['CRU', '', 'kg'], 'd7fe48a5-4103-49c8-9aae-b0b5dfdbd6ae': ['MFR', '', 'kg'], '59a9181c-3aaf-46ee-8b13-2b3723b6e447': ['MER', '', 'kg'],
      '4da0c987-2b76-40d6-9e9e-82a017aaaf29': ['EEE', '', 'MJ'], '98daf38a-7a79-46d3-9a37-2b7bd0955810': ['EET', '', 'MJ'],
      '77e416eb-a363-4258-a04e-171d843a6460': ['GWP', 'A1', 'kg CO2'], '06dcd26f-025f-401a-a7c1-5e457eb54637': ['ODP', 'A1', 'kg CFC-11'], 'b4274add-93b7-4905-a5e4-2e878c4e4216': ['AP', 'A1', 'kg SO2'],
      'f58827d0-b407-4ec6-be75-8b69efb98a0f': ['EP', 'A1', 'kg PO4'], '1e84a202-dae6-42aa-9e9d-71ea48b8be00': ['POCP', 'A1', 'kg C2H4'], 'f7c73bb9-ab1a-4249-9c6d-379a0de6f67e': ['ADPE', 'A1', 'kg Sb'], '804ebcdf-309d-4098-8ed8-fdaf2f389981': ['ADPF', 'A1', 'MJ'],
      '6a37f984-a4b3-458a-a20a-64418c145fa2': ['GWP-total', 'A2', 'kg CO2'], '2356e1ab-0185-4db5-86e5-16de51c7485c': ['GWP-biogenic', 'A2', 'kg CO2'], '5f635281-343e-44fb-83df-1971b155e6b6': ['GWP-fossil', 'A2', 'kg CO2'], '4331bbdb-978a-490d-8707-eeb047f01a55': ['GWP-luluc', 'A2', 'kg CO2'],
      'a7ea142a-9749-11ed-a8fc-0242ac120002': ['GWP-total', 'A2', 'kg CO2'], 'a7ea186c-9749-11ed-a8fc-0242ac120002': ['GWP-biogenic', 'A2', 'kg CO2'], 'a7ea19c0-9749-11ed-a8fc-0242ac120002': ['GWP-fossil', 'A2', 'kg CO2'], 'a7ea1ae2-9749-11ed-a8fc-0242ac120002': ['GWP-luluc', 'A2', 'kg CO2'],
      'fb774615-0575-45de-9a89-1ded92f19770': ['GWP-GHG', 'nordic', 'kg CO2'], 'e03c018f-8526-44bc-b5e4-bc03c3ab32f3': ['GWP-GHG', 'nordic', 'kg CO2'],
      'b5c611c6-def3-11e6-bf01-fe55135034f3': ['AP', 'A2', 'mol H+'], 'b53ec18f-7377-4ad3-86eb-cc3f4f276b2b': ['EP-freshwater', 'A2', 'kg P'], 'b5c619fa-def3-11e6-bf01-fe55135034f3': ['EP-marine', 'A2', 'kg N'], 'b5c614d2-def3-11e6-bf01-fe55135034f3': ['EP-terrestrial', 'A2', 'mol N'],
      'b5c629d6-def3-11e6-bf01-fe55135034f3': ['ODP', 'A2', 'kg CFC-11'], 'b5c610fe-def3-11e6-bf01-fe55135034f3': ['POCP', 'A2', 'kg NMVOC'], 'b2ad6110-c78d-11e6-9d9d-cec0c932ce01': ['ADPF', 'A2', 'MJ'], 'b2ad6494-c78d-11e6-9d9d-cec0c932ce01': ['ADPE', 'A2', 'kg Sb'],
      'b2ad66ce-c78d-11e6-9d9d-cec0c932ce01': ['WDP', 'A2', 'm3'], 'b5c602c6-def3-11e6-bf01-fe55135034f3': ['PM', 'A2', ''], 'b5c632be-def3-11e6-bf01-fe55135034f3': ['IRP', 'A2', 'kBq U235'], 'ee1082d1-b0f7-43ca-a1f0-21e2a4a74511': ['ETP-fw', 'A2', 'CTUe'], '05316e7a-b254-4bea-9cf0-6bf33eb5c630': ['ETP-fw', 'A2', 'CTUe'],
      '2299222a-bbd8-474f-9d4f-4dd1f18aea7c': ['HTP-c', 'A2', 'CTUh'], '3af763a5-b7a1-48c9-9cee-1f223481fcef': ['HTP-nc', 'A2', 'CTUh'], '7cfdcfcf-b222-4b26-888a-a55f9fbf7ac8': ['HTP-nc', 'A2', 'CTUh'], 'b2ad6890-c78d-11e6-9d9d-cec0c932ce01': ['SQP', 'A2', ''],
    });
    /** The unit groups of the indicators whose values are used, with those the format has given up: a value in another unit is not used. */
    const GROUPS = { 'kg CO2': [CO2], MJ: ['93a60a57-a3c8-11da-a746-0800200c9a66'], kg: ['93a60a57-a4c8-11da-a746-0800200c9a66', 'ad38d542-3fe9-439d-9b95-2f5f7752acaf'], m3: ['93a60a57-a3c8-12da-a746-0800200c9a66', 'cd950537-0a98-4044-9ba7-9f9a68d0a504'],
      'kg Sb': ['54ccd2d9-a32a-4fc2-923d-f2c8c93e89d4'], 'kg SO2': ['bc50c624-a9bc-45b1-a9b0-e6b10d00476f'], 'kg PO4': ['67b5401d-873c-485f-bcf3-6ae83b918822'], 'kg C2H4': ['01c26c17-9a76-406e-8295-f17b55fd909e'], 'kg CFC-11': ['88054749-b0a6-47ea-a82b-dc5b29326512', 'd9e957c9-7309-4474-bf3a-7777df6c4e5b'] };
    /** The flow properties a declared unit can be in, and the unit groups, by their identifiers. */
    const PROPERTIES = { '93a60a56-a3c8-11da-a746-0800200b9a66': 'kg', '7e18d0ad-e78e-47a0-8e96-1c0a581902e2': 'kg', '93a60a56-a3c8-22da-a746-0800200c9a66': 'm3', '93a60a56-a3c8-19da-a746-0800200c9a66': 'm2', '838aaa23-0117-11db-92e3-0800200c9a66': 'm', '01846770-4cfe-4a25-8ad9-919d8d378345': 'st' };
    const UNIT_GROUPS = { '93a60a57-a4c8-11da-a746-0800200c9a66': 'kg', 'ad38d542-3fe9-439d-9b95-2f5f7752acaf': 'kg', '93a60a57-a3c8-12da-a746-0800200c9a66': 'm3', 'cd950537-0a98-4044-9ba7-9f9a68d0a504': 'm3', '93a60a57-a3c8-18da-a746-0800200c9a66': 'm2', 'c20a03d7-bd90-4569-bc94-66cfd364dfc8': 'm2',
      '838aaa22-0117-11db-92e3-0800200c9a66': 'm', '5beb6eed-33a9-47b8-9ede-1dfe8f679159': 'st', '934110e3-baf4-49e9-992c-3d8109a6aafb': 'st' };
    /** The reference unit of a unit group by its name: the unit, and how many of it one is. */
    const UNIT_NAMES = { kg: ['kg', 1], g: ['kg', 0.001], t: ['kg', 1000], m3: ['m3', 1], 'm^3': ['m3', 1], 'm³': ['m3', 1], m2: ['m2', 1], 'm^2': ['m2', 1], 'm²': ['m2', 1], m: ['m', 1], 'item(s)': ['st', 1], items: ['st', 1], item: ['st', 1], pcs: ['st', 1], 'pcs.': ['st', 1], piece: ['st', 1] };
    const STANDARDS = { 'b00f9ec0-7874-11e3-981f-0800200c9a66': 'A1', 'c0016b33-8cf7-415c-ac6e-deba0d21440d': 'A2', 'd4aa3ec7-b1d7-4a4a-a6cb-37af88dcc902': 'A2' };
    /** The material properties of the format with the unit their value is in, which must be that. */
    const MATERIAL = { 'gross density': ['density', 'kg/m^3'], 'bulk density': ['bulk', 'kg/m^3'], grammage: ['grammage', 'kg/m^2'], 'layer thickness': ['thickness', 'm'], 'linear density': ['linear', 'kg/m'], 'weight per piece': ['piece', 'kg'], 'conversion factor to 1 kg': ['toKg', ''] };
    const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    const finite = (v) => typeof v === 'number' && Number.isFinite(v);

    const kids = (el, local) => (el ? el.kids.filter((k) => k.local === local) : []);
    /** The first element down a path of local names. @param {any} el @param {...string} path @returns {any} */
    const at = (el, ...path) => path.reduce((x, name) => kids(x, name)[0] || null, el);
    const clean = (v, n = LIMITS.text) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    const textOf = (el) => (el ? clean(el.text) : '');
    /** A text given in several languages: the one of the app, English, else the first (no xml:lang means English). @param {any[]} list */
    function said(list) {
      const lang = String((D.has('ui/i18n') && D.require('ui/i18n').language()) || 'sv').slice(0, 2);
      const of = (x) => (list || []).find((e) => textOf(e) && String(e.attrs['xml:lang'] || 'en').toLowerCase().slice(0, 2) === x);
      return textOf(of(lang) || of('en') || (list || []).find(textOf));
    }
    const refId = (el) => { const v = clean(el && el.attrs.refObjectId).toLowerCase(); return UUID.test(v) ? v : ''; };
    const refText = (el) => said(kids(el, 'shortDescription'));
    /** A number as XML writes it; nothing else is one, and an empty element is none. @param {any} v @returns {number|null} */
    const numberOf = (v) => { const x = clean(v, 40); return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d{1,3})?$/.test(x) && Number.isFinite(Number(x)) ? Number(x) : null; };
    const dayOf = (el) => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(textOf(el)); return m && !Number.isNaN(Date.parse(m[1])) ? m[1] : ''; };
    const web = (v) => { const x = clean(v, 2000); return /^https?:\/\/[^\s<>"]+$/i.test(x) ? x : ''; };
    const uuidOf = (info) => { const v = textOf(at(info, 'UUID')).toLowerCase(); return UUID.test(v) ? v : ''; };
    /** Every element of a name below one. @param {any} el @param {string} local @returns {any[]} */
    function all(el, local) { const out = []; const walk = (x) => { for (const k of x.kids) { if (k.local === local) out.push(k); walk(k); } }; if (el) walk(el); return out; }

    /**
     * Whether the start of an XML text is an EPD in the format: a process data set whose root names the format's own namespace.
     * @param {string} head
     */
    function sniff(head) {
      const m = /^\ufeff?(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)*<(?:[\w.-]+:)?processDataSet(\s[^>]*)>/.exec(String(head || '').slice(0, 65536));
      return !!m && m[1].includes(NS.process) && /iai\.kit\.edu\/EPD\/|indata\.network\/EPD\//.test(m[1]);
    }
    /** What data set the start of an XML text is: a key of NS or ''. @param {string} head */
    function kindOf(head) {
      const m = /^\ufeff?(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)*<(?:[\w.-]+:)?(processDataSet|flowDataSet|flowPropertyDataSet|unitGroupDataSet|sourceDataSet)\s/.exec(String(head || '').slice(0, 65536));
      return m ? { processDataSet: 'process', flowDataSet: 'flow', flowPropertyDataSet: 'property', unitGroupDataSet: 'units', sourceDataSet: 'source' }[m[1]] || '' : '';
    }
    /** An XML text as elements, refused when it is no plain declaration's. @param {string} text @returns {Promise<any>} */
    async function treeOf(text) {
      const s = String(text || '');
      if (s.length > LIMITS.bytes) throw new Error(D.t('epd.err.large', { max: String(LIMITS.bytes / 1048576) }));
      if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error(D.t('epd.err.doctype'));
      return xml.tree(s, { depth: LIMITS.depth, elements: LIMITS.elements });
    }

    /** The unit of a flow property: known by its identifier, else by the unit group it names; how many of the unit one is from the unit group's own file. */
    function unitOf(id, data) {
      const property = data.property && data.property.get(id); const group = property ? refId(at(property, 'flowPropertiesInformation', 'quantitativeReference', 'referenceToReferenceUnitGroup')) : '';
      const units = group && data.units ? data.units.get(group) : null;
      if (units) {
        const no = textOf(at(units, 'unitGroupInformation', 'quantitativeReference', 'referenceToReferenceUnit'));
        const u = kids(at(units, 'units'), 'unit').find((x) => String(x.attrs.dataSetInternalID) === no); const named = u && UNIT_NAMES[textOf(at(u, 'name')).toLowerCase()];
        if (named) return { id: String(named[0]), factor: Number(named[1]) };
        if (u) return null;
      }
      const known = PROPERTIES[id] || UNIT_GROUPS[group];
      return known ? { id: known, factor: 1 } : null;
    }
    /** What the flow says of the reference flow: its amounts in each unit, the reference property's first. */
    function amountsOf(flow, amount, data) {
      const no = textOf(at(flow, 'flowInformation', 'quantitativeReference', 'referenceToReferenceFlowProperty')); const out = [];
      for (const p of kids(at(flow, 'flowProperties'), 'flowProperty')) {
        const unit = unitOf(refId(at(p, 'referenceToFlowPropertyDataSet')), data); const v = numberOf((at(p, 'meanValue') || {}).text);
        const reference = String(p.attrs.dataSetInternalID) === no;
        if (unit && v !== null && v > 0) out[reference ? 'unshift' : 'push']({ unit: unit.id, amount: v * unit.factor * amount, reference });
      }
      return out[0] && out[0].reference ? out : [];
    }
    /** The material properties (MatML) of a data set. @param {any} root @returns {Record<string, number>} */
    function materialOf(root) {
      const out = /** @type {Record<string, number>} */ ({});
      for (const doc of all(root, 'MatML_Doc')) {
        const names = new Map(all(doc, 'PropertyDetails').map((d) => [String(d.attrs.id), { name: textOf(at(d, 'Name')).toLowerCase(), unit: clean((at(d, 'Units') || { attrs: {} }).attrs.name) }]));
        for (const p of all(doc, 'PropertyData')) {
          const said2 = names.get(String(p.attrs.property)); const as = said2 && MATERIAL[said2.name]; const v = numberOf((at(p, 'Data') || {}).text);
          if (as && v !== null && v > 0 && (!as[1] || said2.unit.replace(/\s/g, '') === as[1]) && out[as[0]] === undefined) out[as[0]] = v;
        }
      }
      if (out.density === undefined && out.bulk !== undefined) out.density = out.bulk;
      delete out.bulk;
      return out;
    }

    /**
     * @typedef {{id: string, code: string, set: string, name: string, unit: string, unitOk: boolean, amounts: Array<[string, string, number|null]>}} Indicator
     *   `code` '' for one the app does not know; `amounts` [module, scenario, value], a value null where the file has the module without one
     * @typedef {{uuid: string, version: string, format: string, kind: string, margin: number|null, name: string, owner: string, program: string, number: string, link: string, review: string, valid: string, published: string,
     *   standard: string, standardBy: string, clash: boolean, unit: {id: string, amount: number}|null, others: Array<{unit: string, amount: number}>, amount: number, flow: string, material: Record<string, number>,
     *   scenarios: Array<{name: string, group: string, chosen: boolean, about: string}>, indicators: Indicator[], warnings: Array<{key: string, value: string}>}} Epd
     *   `kind` what the format calls the data: generic, representative, average, specific or template, '' when it is not said; `margin` the per cent added to a generic value for safety;
     *   `amount` the reference flow as the process gives it, `unit` what it is by its flow (null: the file does not say)
     */
    /**
     * A declaration out of its process data set. @param {string} text
     * @param {{flow?: Map<string, any>, property?: Map<string, any>, units?: Map<string, any>, source?: Map<string, any>}} [data] the other data sets, as elements by their identifiers
     * @returns {Promise<Epd>}
     */
    async function read(text, data = {}) {
      const root = await treeOf(text);
      if (root.local !== 'processDataSet' || root.ns !== NS.process) throw new Error(D.t('epd.err.none'));
      const info = at(root, 'processInformation', 'dataSetInformation'); const time = at(root, 'processInformation', 'time'); const model = at(root, 'modellingAndValidation');
      if (!/^EPD$/i.test(textOf(at(model, 'LCIMethodAndAllocation', 'typeOfDataSet')))) throw new Error(D.t('epd.err.type'));
      const publication = at(root, 'administrativeInformation', 'publicationAndOwnership'); const warnings = /** @type {Array<{key: string, value: string}>} */ ([]);
      const uuid = uuidOf(info);
      // The reference flow, and what the flow says of it.
      const exchanges = kids(at(root, 'exchanges'), 'exchange'); const no = textOf(at(root, 'processInformation', 'quantitativeReference', 'referenceToReferenceFlow'));
      const reference = exchanges.find((x) => String(x.attrs.dataSetInternalID) === no) || null;
      const amount = reference ? numberOf((at(reference, 'resultingAmount') || {}).text) || numberOf((at(reference, 'meanAmount') || {}).text) || 1 : 1;
      const flowId = refId(at(reference, 'referenceToFlowDataSet')); const flow = flowId && data.flow ? data.flow.get(flowId) : null;
      const amounts = flow ? amountsOf(flow, amount, data) : [];
      // The indicators: resource use and waste among the exchanges, the impacts among the results.
      /** @type {Indicator[]} */ const indicators = [];
      const add = (el, ref) => {
        const id = refId(ref); if (!id || indicators.length >= LIMITS.indicators) return;
        const other = at(el, 'other'); const group = at(other, 'referenceToUnitGroupDataSet'); const known = INDICATORS[id];
        if (indicators.some((x) => x.id === id)) { warnings.push({ key: 'twice', value: known ? known[0] : refText(ref) || id }); return; }
        const list = /** @type {Array<[string, string, number|null]>} */ ([]);
        for (const a of kids(other, 'amount').slice(0, LIMITS.amounts)) {
          const module = clean(xml.attr(a, 'module'), 20).toUpperCase().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s/g, ''); const scenario = clean(xml.attr(a, 'scenario'));
          if (!MODULES.includes(module)) { if (!warnings.some((w) => w.key === 'module' && w.value === module)) warnings.push({ key: 'module', value: module || '–' }); continue; }
          if (!list.some((x) => x[0] === module && x[1] === scenario)) list.push([module, scenario, numberOf(a.text)]);
        }
        if (!list.length && !known) return;
        const groups = known && GROUPS[known[2]]; const gid = refId(group); const unitOk = !!known && (!groups || !gid || groups.includes(gid));
        if (known && !unitOk) warnings.push({ key: 'unit', value: known[0] });
        indicators.push({ id, code: known ? known[0] : '', set: known ? known[1] : '', name: refText(ref), unit: refText(group) || (known ? known[2] : ''), unitOk, amounts: list });
      };
      for (const x of exchanges) if (x !== reference) add(x, at(x, 'referenceToFlowDataSet'));
      for (const x of kids(at(root, 'LCIAResults'), 'LCIAResult')) add(x, at(x, 'referenceToLCIAMethodDataSet'));
      const has = (set) => indicators.some((x) => x.set === set && x.amounts.some((a) => a[2] !== null));
      // The standard: what the file says it follows, else what its indicators are of.
      const says = new Set(kids(at(model, 'complianceDeclarations'), 'compliance').map((c) => at(c, 'referenceToComplianceSystem')).map((r) => STANDARDS[refId(r)] || (/15804\s*\+?\s*A([12])\b/i.exec(refText(r)) || [])[1]).filter(Boolean).map((x) => (/^A/.test(x) ? x : 'A' + x)));
      const is = new Set(['A1', 'A2'].filter(has)); const one = (/** @type {Set<string>} */ s) => (s.size === 1 ? Array.from(s)[0] : '');
      const standard = one(says) || one(is); const clash = is.size > 1 || (!!one(says) && !!one(is) && one(says) !== one(is));
      const other = at(time, 'other'); const until = dayOf(at(other, 'expirationDateOfEPD')); const year = (/^\d{4}$/.exec(textOf(at(time, 'dataSetValidUntil'))) || [''])[0];
      // The declaration itself as a document: the source it refers to, when it comes along with an address.
      const original = refId(at(model, 'dataSourcesTreatmentAndRepresentativeness', 'other', 'referenceToOriginalEPD')); const source = original && data.source ? data.source.get(original) : null;
      const files = source ? kids(at(source, 'sourceInformation', 'dataSetInformation'), 'referenceToDigitalFile').map((x) => web(x.attrs.uri)).filter(Boolean) : [];
      const named = at(info, 'name');
      return {
        uuid, version: textOf(at(publication, 'dataSetVersion')), format: clean(xml.attr(root, 'epd-version'), 20),
        kind: (/^(generic|representative|average|specific|template) dataset$/i.exec(textOf(at(model, 'LCIMethodAndAllocation', 'other', 'subType'))) || ['', ''])[1].toLowerCase(), margin: numberOf((at(info, 'other', 'safetyMargins', 'margins') || {}).text), name: said(kids(named, 'baseName')) || uuid,
        owner: refText(at(publication, 'referenceToOwnershipOfDataSet')), program: refText(at(publication, 'referenceToRegistrationAuthority')) || refText(at(publication, 'other', 'referenceToPublisher')),
        number: textOf(at(publication, 'registrationNumber')) || uuid, link: files[0] || web(textOf(at(publication, 'permanentDataSetURI'))),
        review: clean((at(model, 'validation', 'review') || { attrs: {} }).attrs.type, 80), valid: until || year, published: dayOf(at(other, 'publicationDateOfEPD')),
        standard, standardBy: one(says) ? 'said' : standard ? 'indicators' : '', clash,
        unit: amounts.length ? { id: amounts[0].unit, amount: amounts[0].amount } : null, others: amounts.slice(1).map((x) => ({ unit: x.unit, amount: x.amount })), amount, flow: refText(at(reference, 'referenceToFlowDataSet')),
        material: Object.assign(materialOf(root), flow ? materialOf(flow) : {}),
        scenarios: kids(at(info, 'other', 'scenarios'), 'scenario').slice(0, 100).map((x) => ({ name: clean(xml.attr(x, 'name')), group: clean(xml.attr(x, 'group')), chosen: xml.attr(x, 'default') === 'true', about: said(kids(x, 'description')) })).filter((x) => x.name),
        indicators, warnings,
      };
    }

    // ---- what a declaration says -------------------------------------------------------------------------------------------------
    /** Whether the declaration no longer holds, null when it says nothing of it; a year holds through its last day. @param {{valid: string}} epd @param {string} [today] YYYY-MM-DD */
    function expired(epd, today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)) {
      return !epd.valid ? null : (epd.valid.length === 4 ? epd.valid + '-12-31' : epd.valid) < today;
    }
    /** The scenarios of a module that have values. @param {Epd} epd @param {string} module */
    const scenariosOf = (epd, module) => Array.from(new Set(epd.indicators.flatMap((x) => x.amounts.filter((a) => a[0] === module && a[1]).map((a) => a[1]))));
    /**
     * The scenarios to choose between, the modules with the same ones as one choice. @param {Epd} epd
     * @returns {Array<{key: string, modules: string[], names: string[], chosen: string}>} `chosen` the file's own, '' when it names none of them
     */
    function choices(epd) {
      const by = new Map();
      for (const m of MODULES) {
        const names = scenariosOf(epd, m); if (!names.length) continue;
        const key = names.slice().sort().join('\u0001'); const had = by.get(key);
        if (had) { had.modules.push(m); continue; }
        const own = names.filter((n) => epd.scenarios.some((s) => s.name === n && s.chosen));
        by.set(key, { key, modules: [m], names, chosen: names.length === 1 ? names[0] : own.length === 1 ? own[0] : '' });
      }
      return Array.from(by.values());
    }
    /**
     * An indicator's value in a stage for the whole reference flow, null when the file has none: A1–A3 also as the sum of the three
     * when all of them are there, and a scenario's by the choice. @param {Epd} epd @param {Indicator|undefined|null} x @param {string} stage @param {Record<string, string>} [picked] choices' key → scenario
     * @returns {number|null}
     */
    function valueOf(epd, x, stage, picked = {}) {
      if (!x) return null;
      const one = (module) => {
        const own = x.amounts.filter((a) => a[0] === module); const c = own.some((a) => a[1]) ? choices(epd).find((g) => g.modules.includes(module)) : null; const name = c ? picked[c.key] || c.chosen : '';
        const got = (name && own.find((a) => a[1] === name)) || own.find((a) => !a[1]); return got ? got[2] : null;
      };
      const whole = one(stage); if (whole !== null || stage !== 'A1-A3') return whole;
      const parts = ['A1', 'A2', 'A3'].map(one); return parts.every((v) => v !== null) ? parts.reduce((s, v) => /** @type {number} */ (s) + /** @type {number} */ (v), 0) : null;
    }
    /** An indicator by its code, of a set when two have the same; only one whose unit is the format's. @param {Epd} epd @param {string} code @param {string} [set] */
    const byCode = (epd, code, set) => epd.indicators.find((x) => x.code === code && x.unitOk && (set === undefined || x.set === set)) || null;
    /** The climate indicators of a file, in the order they are shown. @param {Epd} epd */
    const climate = (epd) => ['GWP-GHG', 'GWP-total', 'GWP-fossil', 'GWP-biogenic', 'GWP-luluc', 'GWP'].map((c) => byCode(epd, c)).filter((x) => x !== null);
    /** The stages no indicator has a value for. @param {Epd} epd @param {Record<string, string>} [picked] */
    const missing = (epd, picked) => STAGES.filter((s) => !epd.indicators.some((x) => valueOf(epd, x, s, picked) !== null));

    // ---- as a table --------------------------------------------------------------------------------------------------------------
    const columnOf = (m) => m.toLowerCase().replace('-', '_');
    const COLUMNS = [['indikator', 'text'], ['kand', 'text'], ['enhet', 'text'], ['scenario', 'text']].map(([name, type]) => ({ name, type })).concat(MODULES.map((m) => ({ name: columnOf(m), type: 'number', label: m.replace('-', '–') })), [{ name: 'id', type: 'text' }]);
    /** A row per indicator and scenario, an empty cell where the file has no value. @param {Epd} epd @returns {any[][]} */
    function rowsOf(epd) {
      const out = [];
      for (const x of epd.indicators) for (const scenario of Array.from(new Set(x.amounts.map((a) => a[1]))).sort()) {
        const of = new Map(x.amounts.filter((a) => a[1] === scenario).map((a) => [a[0], a[2]]));
        if (!Array.from(of.values()).some(finite)) continue;
        out.push([x.code || x.name || x.id, D.t(x.code ? 'epd.known' : 'epd.unknown'), x.unit, scenario || null].concat(MODULES.map((m) => { const v = of.get(m); return v === undefined ? null : v; }), [x.id]));
      }
      return out;
    }
    return { LIMITS, NS, MODULES, STAGES, INDICATORS, COLUMNS, sniff, kindOf, treeOf, uuidOf, at, read, expired, scenariosOf, choices, valueOf, byCode, climate, missing, rowsOf, numberOf };
  });
})();
