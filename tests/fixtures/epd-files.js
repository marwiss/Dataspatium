// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Environmental product declarations in ILCD+EPD written for the tests (P-2444): the product, the owner, the numbers and every value
 * are made up; only the names of the elements and the identifiers of the indicators and units are the format's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/epd-files', [], () => {
    const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
    const FLOW = id(77); const MASS = '93a60a56-a3c8-11da-a746-0800200b9a66'; const VOLUME = '93a60a56-a3c8-22da-a746-0800200c9a66'; const AREA = '93a60a56-a3c8-19da-a746-0800200c9a66'; const PIECES = '01846770-4cfe-4a25-8ad9-919d8d378345';
    const CO2 = '1ebf3012-d0db-4de2-aefd-ef30cedb0be1'; const MJ = '93a60a57-a3c8-11da-a746-0800200c9a66'; const KG = '93a60a57-a4c8-11da-a746-0800200c9a66'; const M3 = '93a60a57-a3c8-12da-a746-0800200c9a66';
    const IDS = { total: '6a37f984-a4b3-458a-a20a-64418c145fa2', fossil: '5f635281-343e-44fb-83df-1971b155e6b6', biogenic: '2356e1ab-0185-4db5-86e5-16de51c7485c', luluc: '4331bbdb-978a-490d-8707-eeb047f01a55', ghg: 'fb774615-0575-45de-9a89-1ded92f19770',
      old: '77e416eb-a363-4258-a04e-171d843a6460', oldAp: 'b4274add-93b7-4905-a5e4-2e878c4e4216', renewable: '53f97275-fa8a-4cdd-9024-65936002acd0', rest: '06159210-646b-4c8d-8583-da9b3b95a6c1', water: '3cf952c8-f3a4-461d-8c96-96456ca62246', waste: '430f9e0f-59b2-46a0-8e0d-55e0e84948fc', unknown: id(999) };
    const FLOWS = new Set(['renewable', 'rest', 'water', 'waste']); const GROUP = { renewable: MJ, rest: MJ, water: M3, waste: KG, oldAp: 'bc50c624-a9bc-45b1-a9b0-e6b10d00476f' };
    /** The values of a wall board after +A2: modules, a scenario pair at the end of life, and A1–A3 as one. */
    const A2 = { total: { 'A1-A3': 10, A4: 1, C1: 0.5, 'C3@Återvinning': 2, 'C3@Förbränning': 9, C4: 0.25, D: -3 }, fossil: { 'A1-A3': 14, A4: 1, 'C3@Återvinning': 2 }, biogenic: { 'A1-A3': -4.5 }, luluc: { 'A1-A3': 0.5 }, renewable: { 'A1-A3': 20 }, rest: { 'A1-A3': 180 }, water: { 'A1-A3': 0.3 }, waste: { 'A1-A3': 0.01 }, unknown: { 'A1-A3': 7 } };
    const A1 = { old: { A1: 5, A2: 1, A3: 2, A4: 0.4, C4: 0.1 }, oldAp: { A1: 0.01, A2: 0.02, A3: 0.03 }, renewable: { A1: 4, A2: 0, A3: 1 } };
    /**
     * @param {{name?: string, uuid?: string, number?: string, values?: Record<string, Record<string, any>>, standard?: string, valid?: string, until?: string, amount?: number, type?: string, head?: string, extra?: string, groups?: Record<string, string>, uri?: string, kind?: string, margin?: number}} [o]
     *   values: indicator → module or module@scenario → value; `head` before the root element, `extra` inside it
     */
    function xml(o = {}) {
      const values = o.values || A2; const ref = (tag, to, text) => `<${tag} type="x" refObjectId="${to}"><common:shortDescription xml:lang="en">${text}</common:shortDescription></${tag}>`;
      const amounts = (key) => `<common:other>${Object.entries(values[key]).map(([m, v]) => { const [module, scenario] = m.split('@'); return `<epd:amount epd:module="${module}"${scenario ? ` epd:scenario="${scenario}"` : ''}>${v === null ? '' : v}</epd:amount>`; }).join('')}${ref('epd:referenceToUnitGroupDataSet', (o.groups || {})[key] || GROUP[key] || CO2, 'x')}</common:other>`;
      const flows = Object.keys(values).filter((k) => FLOWS.has(k)); const impacts = Object.keys(values).filter((k) => !FLOWS.has(k));
      return `${o.head === undefined ? '<?xml version="1.0" encoding="UTF-8"?>' : o.head}
<processDataSet xmlns="http://lca.jrc.it/ILCD/Process" xmlns:common="http://lca.jrc.it/ILCD/Common" xmlns:epd="http://www.iai.kit.edu/EPD/2013" xmlns:epd2="http://www.indata.network/EPD/2019" version="1.1" epd2:epd-version="1.2">
<processInformation><dataSetInformation><common:UUID>${o.uuid || id(1)}</common:UUID><name><baseName xml:lang="en">${o.name || 'Made-up board'}</baseName>${o.name ? '' : '<baseName xml:lang="sv">Påhittad skiva</baseName>'}</name>
<common:other>${o.margin ? `<epd:safetyMargins><epd:margins>${o.margin}</epd:margins></epd:safetyMargins>` : ''}<epd:scenarios><epd:scenario epd:name="Återvinning" epd:group="EoL" epd:default="true"/><epd:scenario epd:name="Förbränning" epd:group="EoL"/></epd:scenarios></common:other></dataSetInformation>
<quantitativeReference><referenceToReferenceFlow>5</referenceToReferenceFlow></quantitativeReference>
<time><common:referenceYear>2025</common:referenceYear><common:dataSetValidUntil>${o.valid === undefined ? '2030' : o.valid}</common:dataSetValidUntil>${o.until ? `<common:other><epd2:expirationDateOfEPD>${o.until}</epd2:expirationDateOfEPD></common:other>` : ''}</time></processInformation>
<modellingAndValidation><LCIMethodAndAllocation><typeOfDataSet>${o.type || 'EPD'}</typeOfDataSet>${o.kind ? `<common:other><epd:subType>${o.kind} dataset</epd:subType></common:other>` : ''}</LCIMethodAndAllocation><validation><review type="Independent external review"/></validation>
<complianceDeclarations>${o.standard === '' ? '' : `<compliance>${ref('common:referenceToComplianceSystem', o.standard || 'c0016b33-8cf7-415c-ac6e-deba0d21440d', 'x')}</compliance>`}</complianceDeclarations></modellingAndValidation>
<administrativeInformation><publicationAndOwnership><common:dataSetVersion>01.00.000</common:dataSetVersion><common:permanentDataSetURI>${o.uri || 'https://exempel.invalid/epd/1'}</common:permanentDataSetURI>${ref('common:referenceToRegistrationAuthority', id(3), 'Påhittat program')}<common:registrationNumber>${o.number || 'PÅ-0001'}</common:registrationNumber>${ref('common:referenceToOwnershipOfDataSet', id(2), 'Skivbolaget')}</publicationAndOwnership></administrativeInformation>
<exchanges><exchange dataSetInternalID="5">${ref('referenceToFlowDataSet', FLOW, 'the board')}<meanAmount>${o.amount || 1}</meanAmount></exchange>
${flows.map((k, i) => `<exchange dataSetInternalID="${10 + i}">${ref('referenceToFlowDataSet', IDS[k], k)}${amounts(k)}</exchange>`).join('\n')}</exchanges>
<LCIAResults>${impacts.map((k) => `<LCIAResult>${ref('referenceToLCIAMethodDataSet', IDS[k], k)}${amounts(k)}</LCIAResult>`).join('\n')}</LCIAResults>${o.extra || ''}
</processDataSet>`;
    }
    /** The flow of the declaration: its unit first, other units it is known in, and material properties [name, unit, value]. @param {{units?: Array<[string, number]>, material?: Array<[string, string, number]>}} [o] */
    function flow(o = {}) {
      const m = o.material || [];
      return `<?xml version="1.0"?>
<flowDataSet xmlns="http://lca.jrc.it/ILCD/Flow" xmlns:common="http://lca.jrc.it/ILCD/Common"><flowInformation><dataSetInformation><common:UUID>${FLOW}</common:UUID>
${m.length ? `<common:other xmlns="http://www.matml.org/"><MatML_Doc><Material><BulkDetails>${m.map((x, i) => `<PropertyData property="p${i}"><Data format="float">${x[2]}</Data></PropertyData>`).join('')}</BulkDetails></Material><Metadata>${m.map((x, i) => `<PropertyDetails id="p${i}"><Name>${x[0]}</Name><Units name="${x[1]}"/></PropertyDetails>`).join('')}</Metadata></MatML_Doc></common:other>` : ''}
</dataSetInformation><quantitativeReference><referenceToReferenceFlowProperty>0</referenceToReferenceFlowProperty></quantitativeReference></flowInformation>
<flowProperties>${(o.units || [[AREA, 1]]).map(([p, v], i) => `<flowProperty dataSetInternalID="${i}"><referenceToFlowPropertyDataSet refObjectId="${p}"/><meanValue>${v}</meanValue></flowProperty>`).join('')}</flowProperties></flowDataSet>`;
    }
    /** A ZIP of texts, under the names given. @param {Record<string, string>} entries @param {string} [name] */
    const zip = async (entries, name = 'epd.zip') => new File([await (await D.require('platform/storage/zip').createZip(entries)).arrayBuffer()], name);
    return { id, IDS, FLOW, MASS, VOLUME, AREA, PIECES, MJ, KG, A1, A2, xml, flow, zip };
  });
})();
