// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IDS 1.0 file made from classes and properties of bSDD (P-393; api/bsdd.classOf gives them, on the person's action). One
 * specification per class, in one of two forms the person chooses:
 *
 * - `class`: what carries the class (its code in the dictionary) must have the chosen properties;
 * - `ifc`: the IFC classes the bSDD class is related to must carry the class, with its address as the facet's uri, and have the
 *   properties. A class of the dictionary IFC is itself the IFC class, in both forms.
 *
 * Every classification and property facet has the bSDD address as its uri, so that who reads the file finds the definition. The
 * class's allowed values, its one value, its pattern and its bounds become the property's value. What IDS cannot say is said to the
 * person instead (`notes`): a property without a set is asked for in any set, a bound in a unit the app does not know the SI factor
 * of is left out (IDS compares in SI units), and a class with neither an IFC class nor a property gives no specification.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/bsdd-ids', [], () => {
    const FORMS = ['ifc', 'class'];
    const IFC_DICTIONARY = /\/uri\/buildingsmart\/ifc\//i;
    /**
     * The units bSDD writes a number in: IFC's measure for each, the kind of unit an IfcProject has for it, and each unit's factor to SI
     * (a mass in kilograms; the temperatures with what is added). A unit that is not here gives no number in the IDS, and a measure whose
     * unit says two things (a percentage, a pressure in a column of water) is left out. A sound level has no other unit than dB.
     * @type {Array<[string, string, Record<string, number>]>}
     */
    const UNITS = [
      ['IfcLengthMeasure', 'LENGTHUNIT', { m: 1, dm: 0.1, cm: 1e-2, mm: 1e-3, km: 1000 }], ['IfcAreaMeasure', 'AREAUNIT', { m2: 1, dm2: 1e-2, cm2: 1e-4, mm2: 1e-6 }], ['IfcVolumeMeasure', 'VOLUMEUNIT', { m3: 1, dm3: 1e-3, l: 1e-3, cm3: 1e-6, mm3: 1e-9 }],
      ['IfcMassMeasure', 'MASSUNIT', { kg: 1, g: 1e-3, mg: 1e-6, t: 1000 }], ['IfcTimeMeasure', 'TIMEUNIT', { s: 1, ms: 1e-3, min: 60, h: 3600, d: 86400 }],
      ['IfcThermodynamicTemperatureMeasure', 'THERMODYNAMICTEMPERATUREUNIT', { K: 1, '°C': 1 }], ['IfcPowerMeasure', 'POWERUNIT', { W: 1, mW: 1e-3, kW: 1000, MW: 1e6 }],
      ['IfcPressureMeasure', 'PRESSUREUNIT', { Pa: 1, hPa: 100, kPa: 1000, MPa: 1e6, GPa: 1e9, bar: 1e5, 'N/m2': 1, 'kN/m2': 1000, 'N/mm2': 1e6 }], ['IfcForceMeasure', 'FORCEUNIT', { N: 1, kN: 1000, MN: 1e6 }],
      ['IfcEnergyMeasure', 'ENERGYUNIT', { J: 1, kJ: 1000, MJ: 1e6, GJ: 1e9, Wh: 3600, kWh: 3.6e6, MWh: 3.6e9 }], ['IfcFrequencyMeasure', 'FREQUENCYUNIT', { Hz: 1, kHz: 1000, MHz: 1e6 }],
      ['IfcElectricCurrentMeasure', 'ELECTRICCURRENTUNIT', { A: 1, mA: 1e-3, kA: 1000 }], ['IfcElectricVoltageMeasure', 'ELECTRICVOLTAGEUNIT', { V: 1, mV: 1e-3, kV: 1000 }], ['IfcElectricResistanceMeasure', 'ELECTRICRESISTANCEUNIT', { 'Ω': 1, ohm: 1, 'kΩ': 1000 }],
      ['IfcIlluminanceMeasure', 'ILLUMINANCEUNIT', { lx: 1, lux: 1, klx: 1000 }], ['IfcLuminousFluxMeasure', 'LUMINOUSFLUXUNIT', { lm: 1 }], ['IfcLuminousIntensityMeasure', 'LUMINOUSINTENSITYUNIT', { cd: 1 }],
      ['IfcThermalTransmittanceMeasure', 'THERMALTRANSMITTANCEUNIT', { 'W/m2K': 1 }], ['IfcThermalConductivityMeasure', 'THERMALCONDUCTANCEUNIT', { 'W/mK': 1 }], ['IfcThermalResistanceMeasure', 'THERMALRESISTANCEUNIT', { 'm2K/W': 1 }],
      ['IfcHeatFluxDensityMeasure', 'HEATFLUXDENSITYUNIT', { 'W/m2': 1, 'kW/m2': 1000 }], ['IfcSpecificHeatCapacityMeasure', 'SPECIFICHEATCAPACITYUNIT', { 'J/kgK': 1, 'kJ/kgK': 1000 }], ['IfcMassDensityMeasure', 'MASSDENSITYUNIT', { 'kg/m3': 1, 'g/cm3': 1000, 't/m3': 1000 }],
      ['IfcLinearVelocityMeasure', 'LINEARVELOCITYUNIT', { 'm/s': 1, 'km/h': 1 / 3.6 }], ['IfcVolumetricFlowRateMeasure', 'VOLUMETRICFLOWRATEUNIT', { 'm3/s': 1, 'm3/h': 1 / 3600, 'l/s': 1e-3, 'l/min': 1 / 60000 }], ['IfcMassFlowRateMeasure', 'MASSFLOWRATEUNIT', { 'kg/s': 1, 'kg/h': 1 / 3600 }],
      ['IfcSoundPressureLevelMeasure', 'SOUNDPRESSURELEVELUNIT', { dB: 1 }], ['IfcSoundPowerLevelMeasure', 'SOUNDPOWERLEVELUNIT', { dB: 1 }],
    ];
    const DEGREE = /^°?C$/;
    /** A unit as bSDD, IFC and people write it, in one form: W/(m²·K), W/m2K and W/(m^2 K) are the same. @param {any} unit */
    const plainUnit = (unit) => String(unit === null || unit === undefined ? '' : unit).replace(/²/g, '2').replace(/³/g, '3').replace(/\u2126/g, '\u03a9').replace(/[\s()^·⋅*]/g, '');
    /**
     * A unit: what one of it is in SI and what is added (a temperature), and the measure it is of, by its data type where that is known; null
     * for one that is not in the list. '' and 1 are a bare number. @param {any} unit @param {string} [ifcType]
     * @returns {{factor: number, add: number, measure: string, kind: string}|null}
     */
    function unitOf(unit, ifcType = '') {
      const u = plainUnit(unit);
      if (u === '' || u === '1') return { factor: 1, add: 0, measure: '', kind: '' };
      const hits = UNITS.filter((x) => Object.hasOwn(x[2], u) || (x[0] === 'IfcThermodynamicTemperatureMeasure' && DEGREE.test(u) && u !== 'C'));
      const hit = hits.find((x) => x[0].toLowerCase() === String(ifcType).toLowerCase()) || hits[0];
      return hit ? { factor: hit[2][u], add: DEGREE.test(u) ? 273.15 : 0, measure: hit[0], kind: hit[1] } : null;
    }
    /** A number in one unit as it is in another, both from unitOf. */
    const convert = (n, from, to) => Number(((n * from.factor + from.add - to.add) / to.factor).toPrecision(12));
    const BARE = { factor: 1, add: 0, measure: '', kind: '' };
    const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const simple = (v) => `<simpleValue>${esc(v)}</simpleValue>`;
    const oneOf = (list, base = 'xs:string') => (list.length === 1 ? simple(list[0]) : `<xs:restriction base="${base}">${list.map((v) => `<xs:enumeration value="${esc(v)}"/>`).join('')}</xs:restriction>`);
    const isNumber = (p) => /^(real|integer|number)$/i.test(p.dataType);

    /**
     * An IFC class named by bSDD (`IfcWall`, `IfcWallSOLIDWALL`, `IfcWall.SOLIDWALL` or a class's address) in the schemas' tables
     * (data/ids-lint.tables): the class in upper case, its predefined type and the IFC versions that have it, or null.
     * @param {string} name @param {Record<string, any>} tables
     * @returns {{entity: string, predefined: string, versions: string[]}|null}
     */
    function ifcClassOf(name, tables) {
      const word = String(name || '').split('/').pop().trim();
      const versions = D.require('data/ids-lint').VERSIONS;
      const up = word.toUpperCase();
      /** @type {{entity: string, predefined: string}|null} */ let found = null;
      for (const release of Object.keys(tables)) {
        const all = tables[release].entities;
        if (all[up]) { found = { entity: up, predefined: '' }; break; }
        for (let n = up.length - 1; n > 3 && !found; n--) {
          const e = all[up.slice(0, n)]; const rest = word.slice(n).replace(/^[.\s:]+/, '');
          if (e && rest && (e.p || []).includes(rest)) found = { entity: up.slice(0, n).replace(/[.\s:]+$/, ''), predefined: rest };
        }
        if (found) break;
      }
      if (!found) return null;
      const got = /** @type {{entity: string, predefined: string}} */ (found);
      return Object.assign(got, { versions: Object.keys(versions).filter((v) => { const e = tables[versions[v]] && tables[versions[v]].entities[got.entity]; return e && (!got.predefined || (e.p || []).includes(got.predefined)); }) });
    }

    /**
     * A property's value in IDS, '' without one: the one value, the allowed ones, the pattern or the bounds.
     * @param {any} p a property of api/bsdd.classOf @param {(note: string) => void} [say] told what is left out
     */
    function valueOf(p, say = () => {}) {
      const number = isNumber(p); const base = /^integer$/i.test(p.dataType) ? 'xs:integer' : number ? 'xs:double' : 'xs:string';
      const unit = unitOf(p.unit, p.ifcType);
      const written = (v) => {
        if (/^boolean$/i.test(p.dataType)) return /^(true|1|yes)$/i.test(v) ? 'true' : 'false';
        const n = Number(String(v).replace(',', '.'));
        return number && Number.isFinite(n) ? String(convert(n, /** @type {any} */ (unit), BARE)) : v;
      };
      if (number && !unit && (p.value || (p.values || []).length || Object.keys(p.bounds || {}).length)) { say('unit'); return ''; }
      if (p.value) return `<value>${simple(written(p.value))}</value>`;
      const values = Array.from(new Set((p.values || []).map(written)));
      if (/^boolean$/i.test(p.dataType) && values.length > 1) return '';
      if (values.length) return `<value>${oneOf(values, base)}</value>`;
      const parts = [];
      if (p.pattern && !number) parts.push(`<xs:pattern value="${esc(p.pattern)}"/>`);
      if (number) for (const [k, v] of Object.entries(p.bounds || {})) parts.push(`<xs:${k} value="${written(String(v))}"/>`);
      return parts.length ? `<value><xs:restriction base="${base}">${parts.join('')}</xs:restriction></value>` : '';
    }
    /**
     * The name a property of bSDD has in an IFC file: its code (PropertyCode is what bSDD gives as IfcProperty.Name and the IDS facet's
     * baseName, `FireRating`), not the name people read (`Fire Rating`); the name when the dictionary gives no code.
     * @param {{code?: string, name?: string}} p @returns {string}
     */
    const nameOf = (p) => String(p.code || p.name || '');
    /**
     * A property of a class as a facet; `ifcType` is its IFC data type where the caller knows it (data/requirement-sheet).
     * @param {any} p @param {'required'|'optional'} [cardinality] @param {(note: string) => void} [say]
     */
    function propertyFacet(p, cardinality = 'required', say = () => {}) {
      if (!p.propertySet) say('set');
      const set = p.propertySet ? simple(p.propertySet) : '<xs:restriction base="xs:string"><xs:pattern value=".+"/></xs:restriction>';
      const type = p.ifcType ? ` dataType="${esc(p.ifcType.toUpperCase())}"` : /^boolean$/i.test(p.dataType) ? ' dataType="IFCBOOLEAN"' : '';
      return `<property${type}${p.uri ? ` uri="${esc(p.uri)}"` : ''} cardinality="${cardinality}"><propertySet>${set}</propertySet><baseName>${p.names && p.names.length ? oneOf(p.names) : simple(nameOf(p))}</baseName>${valueOf(p, say)}</property>`;
    }
    /** A class as a facet. @param {{code: string, name?: string, uri?: string}} c @param {string} system @param {boolean} [required] with its uri and cardinality, which only a requirement has */
    function classFacet(c, system, required = false) {
      return `<classification${required ? `${c.uri ? ` uri="${esc(c.uri)}"` : ''} cardinality="required"` : ''}><value>${simple(c.code || c.name)}</value><system>${simple(system)}</system></classification>`;
    }
    /** An IFC class, or one of several names. @param {{entity: string|string[], predefined?: string}} e */
    const entityFacet = (e) => `<entity><name>${oneOf([e.entity].flat())}</name>${e.predefined ? `<predefinedType>${simple(e.predefined)}</predefinedType>` : ''}</entity>`;

    /** One specification. @param {{name: string, identifier?: string, description?: string, versions: string[], applies: string, requires: string[], required?: boolean}} s */
    function specification(s) {
      return `    <specification name="${esc(s.name)}" ifcVersion="${s.versions.join(' ')}"${s.identifier ? ` identifier="${esc(s.identifier)}"` : ''}${s.description ? ` description="${esc(s.description)}"` : ''}>
      <applicability minOccurs="${s.required ? 1 : 0}" maxOccurs="unbounded">${s.applies}</applicability>
      <requirements>${s.requires.join('')}</requirements>
    </specification>`;
    }
    /** A whole IDS file. @param {{title: string, description?: string, date?: string, purpose?: string, milestone?: string, specs: string[]}} o */
    function file(o) {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || '')) ? String(o.date) : new Date().toISOString().slice(0, 10);
      return `<?xml version="1.0" encoding="UTF-8"?>
<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd">
  <info>
    <title>${esc(o.title)}</title>
${o.description ? `    <description>${esc(o.description)}</description>\n` : ''}    <date>${date}</date>
${o.purpose ? `    <purpose>${esc(o.purpose)}</purpose>\n` : ''}${o.milestone ? `    <milestone>${esc(o.milestone)}</milestone>\n` : ''}  </info>
  <specifications>
${o.specs.join('\n')}
  </specifications>
</ids>
`;
    }

    /**
     * The IDS file of the chosen classes.
     * @param {{title: string, form?: string, date?: string, classes: Array<{cls: any, properties: any[]}>}} choice the classes of
     *   api/bsdd.classOf, each with the properties chosen of it
     * @param {Record<string, any>} tables data/ids-lint.tables
     * @returns {{xml: string, specifications: number, notes: Array<{class: string, note: 'nothing'|'unit'|'set', property?: string}>}} xml is ''
     *   when no class gave a specification
     */
    function make(choice, tables) {
      const specs = []; /** @type {Array<any>} */ const notes = [];
      const all = Object.keys(D.require('data/ids-lint').VERSIONS);
      for (const { cls, properties } of choice.classes) {
        const label = [cls.code, cls.name].filter((x, i, l) => x && l.indexOf(x) === i).join(' ');
        const own = IFC_DICTIONARY.test(cls.dictionaryUri || cls.uri);
        const facets = properties.map((p) => propertyFacet(p, 'required', (note) => notes.push({ class: label, note, property: p.name })));
        const about = { identifier: cls.code, description: cls.definition ? cls.definition.replace(/\s+/g, ' ').slice(0, 500) : '' };
        const names = own ? [cls.code || cls.name] : choice.form === 'class' ? [] : cls.ifc || [];
        const entities = names.map((n) => ifcClassOf(n, tables)).filter(Boolean);
        if (own ? !entities.length || !facets.length : choice.form === 'class' ? !facets.length : !entities.length) { notes.push({ class: label, note: 'nothing' }); continue; }
        if (!own && choice.form === 'class') specs.push(specification(Object.assign({ name: label, versions: all, applies: classFacet(cls, cls.dictionary), requires: facets }, about)));
        else for (const e of entities) specs.push(specification(Object.assign({ name: entities.length > 1 ? `${label}: ${e.entity}${e.predefined ? '.' + e.predefined : ''}` : label, versions: e.versions, applies: entityFacet(e), requires: own ? facets : [classFacet(cls, cls.dictionary, true)].concat(facets) }, about)));
      }
      const from = Array.from(new Set(choice.classes.map((c) => c.cls.dictionary).filter(Boolean))).join(', ');
      return { xml: specs.length ? file({ title: choice.title, description: from ? `bSDD: ${from}` : '', date: choice.date, specs }) : '', specifications: specs.length, notes };
    }
    return { FORMS, UNITS, unitOf, convert, IFC_DICTIONARY, ifcClassOf, nameOf, valueOf, propertyFacet, classFacet, entityFacet, specification, file, make };
  });
})();
