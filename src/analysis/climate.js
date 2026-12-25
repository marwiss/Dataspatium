// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A preliminary climate declaration from a building model (F43, decisions B-59 and B-59.1). Every building element gets one of
 * Boverket's four categories, or "not included", and one of the six layers of a building (Boverket's rapport 2024:26, chapter 3,
 * figure 1), from one table of rules that reads only the IFC class, the PredefinedType (of the occurrence, or of its type) and
 * the common properties LoadBearing and IsExternal; no classification system is read. A rule either decides, decides
 * provisionally (the element is surely declared but its category is uncertain, say an interior wall without LoadBearing: it
 * counts in the totals and is listed for the person), or cannot decide (it does not count until the person settles it). When
 * IsExternal is not given it may be derived: from the building's topology when the person has run it, and for a door or window
 * from the wall it sits in; the rule then says so. The mullions, transoms and panels of an internal curtain wall follow it to the
 * interior walls. The person's settlement of an element is kept per GlobalId with the model.
 * Quantities come from the file's quantity sets, otherwise from a simple extrusion in the geometry (profile area × depth) or a
 * door's or window's overall size, otherwise there is none. A post is one material of one element (a layer, a constituent, the
 * only material), or the element itself keyed by its type when it is a window, a door or has no material. Each material is
 * matched with a resource of Boverket's climate database (api/klimatdatabas): within the database category its IfcMaterial
 * Category names when it has one, by name otherwise, and the person's choice wins. GWP-GHG is summed for A1–A3, A4 and A5 (the
 * waste, A5.1). `gather` reads a model dataset and its file; everything else is a pure function, for the tests.
 * The decisions that have a place in IFC become steps for the model's change set (`stepsOf`, phase 3 d of B-106): IsExternal
 * derived from the topology or from the wall, and what a person's category says about IsExternal and LoadBearing, written in the
 * element's own Pset_*Common only where the file gives no value and only when the rules then decide the same category for sure.
 * The resource the person chose for a material becomes the material's library resource, with the database's density where the
 * file gives the material none (`materialStepsOf`, set_material of ifc-model-ops 1.5.0).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate', ['data/datasets', 'data/model', 'data/ifc-step', 'platform/storage/idb', 'ui/i18n', 'analysis/climate-composite', 'analysis/climate-traits', 'platform/turns', 'data/element-standing', 'analysis/climate-kept'], (datasets, model, step, idb, i18n, composite, traits, turns, standing, kept) => {
    const t = (k, p) => D.t(k, p);
    /** Boverket's four categories, then what is not included and what the rules cannot decide. */
    const CATEGORIES = ['grund', 'barande', 'skarm', 'inner', 'ingar_inte', 'oklar'];
    /** The categories a declaration sums. */
    const DECLARED = ['grund', 'barande', 'skarm', 'inner'];
    /** The six layers of a building: site and foundation, frame, envelope, services, interior, fixed furnishings. */
    const LAYERS = [1, 2, 3, 4, 5, 6];
    /** The layer of a declared category, for an element the person settles. */
    const CATEGORY_LAYER = { grund: 1, barande: 2, skarm: 3, inner: 5 };

    /** Building services (IfcDistributionElement and its subtypes in IFC4 and IFC4X3) and transport elements. */
    const SERVICES = ['IfcDistributionElement', 'IfcDistributionControlElement', 'IfcDistributionFlowElement', 'IfcDistributionChamberElement',
      'IfcEnergyConversionDevice', 'IfcFlowController', 'IfcFlowFitting', 'IfcFlowMovingDevice', 'IfcFlowSegment', 'IfcFlowStorageDevice',
      'IfcFlowTerminal', 'IfcFlowTreatmentDevice', 'IfcActuator', 'IfcAlarm', 'IfcController', 'IfcFlowInstrument', 'IfcProtectiveDeviceTrippingUnit',
      'IfcSensor', 'IfcUnitaryControlElement', 'IfcAirToAirHeatRecovery', 'IfcBoiler', 'IfcBurner', 'IfcChiller', 'IfcCoil', 'IfcCondenser',
      'IfcCooledBeam', 'IfcCoolingTower', 'IfcElectricGenerator', 'IfcElectricMotor', 'IfcEngine', 'IfcEvaporativeCooler', 'IfcEvaporator',
      'IfcHeatExchanger', 'IfcHumidifier', 'IfcMotorConnection', 'IfcTransformer', 'IfcTubeBundle', 'IfcUnitaryEquipment', 'IfcAirTerminalBox',
      'IfcDamper', 'IfcElectricDistributionBoard', 'IfcDistributionBoard', 'IfcElectricTimeControl', 'IfcFlowMeter', 'IfcProtectiveDevice',
      'IfcSwitchingDevice', 'IfcValve', 'IfcCableCarrierFitting', 'IfcCableFitting', 'IfcDuctFitting', 'IfcJunctionBox', 'IfcPipeFitting',
      'IfcCompressor', 'IfcFan', 'IfcPump', 'IfcCableCarrierSegment', 'IfcCableSegment', 'IfcDuctSegment', 'IfcPipeSegment', 'IfcConveyorSegment',
      'IfcElectricFlowStorageDevice', 'IfcTank', 'IfcAirTerminal', 'IfcAudioVisualAppliance', 'IfcCommunicationsAppliance', 'IfcElectricAppliance',
      'IfcFireSuppressionTerminal', 'IfcLamp', 'IfcLightFixture', 'IfcMedicalDevice', 'IfcOutlet', 'IfcSanitaryTerminal', 'IfcSpaceHeater',
      'IfcStackTerminal', 'IfcWasteTerminal', 'IfcLiquidTerminal', 'IfcMobileTelecommunicationsAppliance', 'IfcSignal', 'IfcDuctSilencer',
      'IfcFilter', 'IfcInterceptor', 'IfcElectricFlowTreatmentDevice', 'IfcTransportElement'];

    /**
     * The rules, in order: the first that matches decides. `classes` and `predefined` list what matches; `external` and `loadBearing`
     * are the values of IsExternal and LoadBearing that match (true, false, or null for not given; a list for several); a missing
     * key matches anything. `category` is one of CATEGORIES and `layer` one of LAYERS, or null when the rule cannot say. A rule
     * with `uncertain` decides provisionally: the element is declared either way, so it counts, but its category waits for the
     * person. `reason` says why (climate.reason.<reason>). Boverket's page "Byggdelar som ingår" (read 2026-11-12) is the ground:
     * piles, earthworks, services, fixed furnishings, movable walls, interior surface layers and shading are not included;
     * stairs, ramps and their railings are load-bearing; ceilings, interior doors and glazed partitions belong to interior walls.
     */
    const RULES = [
      { id: 'footing', classes: ['IfcFooting'], category: 'grund', layer: 1 },
      { id: 'pile', classes: ['IfcPile', 'IfcDeepFoundation', 'IfcCaissonFoundation'], category: 'ingar_inte', layer: 1 },
      { id: 'site', classes: ['IfcEarthworksCut', 'IfcEarthworksFill', 'IfcEarthworksElement', 'IfcReinforcedSoil', 'IfcGeographicElement', 'IfcCivilElement', 'IfcCourse', 'IfcPavement', 'IfcKerb', 'IfcGeotechnicalElement', 'IfcGeotechnicalStratum', 'IfcBorehole'], category: 'ingar_inte', layer: 1 },
      { id: 'slab-base', classes: ['IfcSlab'], predefined: ['BASESLAB'], category: 'grund', layer: 1 },
      { id: 'wall-retaining', classes: ['IfcWall'], predefined: ['RETAININGWALL'], category: 'ingar_inte', layer: 1 },
      { id: 'solar', classes: ['IfcSolarDevice'], category: 'oklar', layer: null, reason: 'solar' },
      { id: 'services', classes: SERVICES, category: 'ingar_inte', layer: 4 },
      { id: 'furnishing', classes: ['IfcFurnishingElement', 'IfcFurniture', 'IfcSystemFurnitureElement'], category: 'ingar_inte', layer: 6 },
      { id: 'shading', classes: ['IfcShadingDevice'], category: 'ingar_inte', layer: 3 },
      { id: 'frame-notbearing', classes: ['IfcColumn', 'IfcBeam'], loadBearing: false, category: 'oklar', layer: 2, reason: 'notbearing' },
      { id: 'frame', classes: ['IfcColumn', 'IfcBeam'], category: 'barande', layer: 2 },
      { id: 'stair', classes: ['IfcStair', 'IfcStairFlight', 'IfcRamp', 'IfcRampFlight'], category: 'barande', layer: 2 },
      { id: 'railing-fence', classes: ['IfcRailing'], predefined: ['FENCE'], category: 'ingar_inte', layer: 1 },
      { id: 'railing', classes: ['IfcRailing'], category: 'barande', layer: 2 },
      { id: 'slab-landing', classes: ['IfcSlab'], predefined: ['LANDING'], category: 'barande', layer: 2 },
      { id: 'slab-roof', classes: ['IfcSlab'], predefined: ['ROOF'], category: 'skarm', layer: 3 },
      { id: 'roof', classes: ['IfcRoof'], category: 'skarm', layer: 3 },
      { id: 'slab-external', classes: ['IfcSlab'], external: true, category: 'skarm', layer: 3 },
      { id: 'floor-notbearing', classes: ['IfcSlab'], predefined: ['FLOOR'], loadBearing: false, category: 'inner', layer: 5, uncertain: true, reason: 'floor' },
      { id: 'floor', classes: ['IfcSlab'], predefined: ['FLOOR'], category: 'barande', layer: 2 },
      { id: 'slab-bearing', classes: ['IfcSlab'], loadBearing: true, category: 'barande', layer: 2 },
      { id: 'slab-unknown', classes: ['IfcSlab'], category: 'barande', layer: 2, uncertain: true, reason: 'slab' },
      { id: 'wall-movable', classes: ['IfcWall'], predefined: ['MOVABLE'], category: 'ingar_inte', layer: 5 },
      { id: 'wall-external', classes: ['IfcWall'], external: true, category: 'skarm', layer: 3 },
      { id: 'partition-bearing', classes: ['IfcWall'], predefined: ['PARTITIONING'], external: [false, null], loadBearing: true, category: 'barande', layer: 2 },
      { id: 'partition', classes: ['IfcWall'], predefined: ['PARTITIONING'], external: [false, null], category: 'inner', layer: 5 },
      { id: 'wall-internal-bearing', classes: ['IfcWall'], external: false, loadBearing: true, category: 'barande', layer: 2 },
      { id: 'wall-internal', classes: ['IfcWall'], external: false, loadBearing: false, category: 'inner', layer: 5 },
      { id: 'wall-internal-unknown', classes: ['IfcWall'], external: false, category: 'inner', layer: 5, uncertain: true, reason: 'bearing' },
      { id: 'wall-bearing-unknown', classes: ['IfcWall'], loadBearing: true, category: 'barande', layer: 2, uncertain: true, reason: 'external' },
      { id: 'wall-unknown', classes: ['IfcWall'], category: 'inner', layer: 5, uncertain: true, reason: 'external' },
      { id: 'curtainwall-internal', classes: ['IfcCurtainWall'], external: false, category: 'inner', layer: 5 },
      { id: 'curtainwall', classes: ['IfcCurtainWall'], category: 'skarm', layer: 3 },
      { id: 'window-internal', classes: ['IfcWindow'], external: false, category: 'inner', layer: 5 },
      { id: 'window-external', classes: ['IfcWindow'], external: true, category: 'skarm', layer: 3 },
      { id: 'window', classes: ['IfcWindow'], category: 'skarm', layer: 3, uncertain: true, reason: 'external' },
      { id: 'door-external', classes: ['IfcDoor'], external: true, category: 'skarm', layer: 3 },
      { id: 'door-internal', classes: ['IfcDoor'], external: false, category: 'inner', layer: 5 },
      { id: 'door', classes: ['IfcDoor'], category: 'inner', layer: 5, uncertain: true, reason: 'external' },
      { id: 'member-mullion', classes: ['IfcMember'], predefined: ['MULLION'], category: 'skarm', layer: 3 },
      { id: 'member-roof', classes: ['IfcMember'], predefined: ['RAFTER', 'PURLIN', 'COLLAR', 'CHORD'], category: 'barande', layer: 2 },
      { id: 'plate-curtain', classes: ['IfcPlate'], predefined: ['CURTAIN_PANEL'], category: 'skarm', layer: 3 },
      { id: 'member-bearing', classes: ['IfcMember', 'IfcPlate'], loadBearing: true, category: 'barande', layer: 2 },
      { id: 'member-external', classes: ['IfcMember', 'IfcPlate'], external: true, category: 'skarm', layer: 3 },
      { id: 'member-internal', classes: ['IfcMember', 'IfcPlate'], external: false, loadBearing: false, category: 'inner', layer: 5 },
      { id: 'member-unknown', classes: ['IfcMember', 'IfcPlate'], category: 'barande', layer: 2, uncertain: true, reason: 'bearing' },
      { id: 'covering-ceiling', classes: ['IfcCovering'], predefined: ['CEILING'], category: 'inner', layer: 5 },
      { id: 'covering-finish', classes: ['IfcCovering'], predefined: ['FLOORING', 'MOLDING', 'SKIRTINGBOARD'], category: 'ingar_inte', layer: 5 },
      { id: 'covering-services', classes: ['IfcCovering'], predefined: ['SLEEVING', 'WRAPPING'], category: 'ingar_inte', layer: 4 },
      { id: 'covering-roofing', classes: ['IfcCovering'], predefined: ['ROOFING'], category: 'skarm', layer: 3 },
      { id: 'covering-topping', classes: ['IfcCovering'], predefined: ['TOPPING'], category: 'barande', layer: 2 },
      { id: 'covering-membrane-internal', classes: ['IfcCovering'], predefined: ['MEMBRANE'], external: false, category: 'ingar_inte', layer: 5 },
      { id: 'covering-insulation-internal', classes: ['IfcCovering'], predefined: ['INSULATION'], external: false, category: 'inner', layer: 5 },
      { id: 'covering-lining', classes: ['IfcCovering'], predefined: ['CLADDING'], external: false, category: 'inner', layer: 5, uncertain: true, reason: 'lining' },
      { id: 'covering-envelope', classes: ['IfcCovering'], predefined: ['CLADDING', 'INSULATION', 'MEMBRANE'], category: 'skarm', layer: 3 },
      { id: 'covering-unknown', classes: ['IfcCovering'], category: 'oklar', layer: null, reason: 'covering' },
      { id: 'reinforcement', classes: ['IfcReinforcingElement', 'IfcReinforcingBar', 'IfcReinforcingMesh', 'IfcTendon', 'IfcTendonAnchor', 'IfcTendonConduit'], category: 'barande', layer: 2, uncertain: true, reason: 'reinforcement' },
      { id: 'proxy', classes: ['IfcBuildingElementProxy', 'IfcBuiltElement', 'IfcBuildingElement', 'IfcElementAssembly', 'IfcBuildingElementPart', 'IfcElementComponent', 'IfcChimney', 'IfcDiscreteAccessory', 'IfcFastener', 'IfcMechanicalFastener'], category: 'oklar', layer: null, reason: 'proxy' },
      { id: 'unknown', category: 'oklar', layer: null, reason: 'class' },
    ];
    const UPPER = new Map(RULES.map((r) => [r, r.classes ? new Set(r.classes.map((c) => c.toUpperCase())) : null]));

    /** The IFC class without the StandardCase and ElementedCase endings of IFC2X3 and IFC4, in capitals. @param {string} cls */
    const classKey = (cls) => String(cls || '').toUpperCase().replace(/(STANDARDCASE|ELEMENTEDCASE)$/, '');
    const meaningful = (v) => !!v && v !== 'NOTDEFINED' && v !== 'USERDEFINED';
    /**
     * The PredefinedType that applies: the type's when it says something (IFC: a type's value goes before the occurrence's),
     * otherwise the occurrence's. @param {string|null} occurrence @param {string|null} type @returns {string|null}
     */
    const predefinedOf = (occurrence, type) => (meaningful(type) ? type : meaningful(occurrence) ? occurrence : (occurrence || type || null));
    /** A property value as true, false or null (not given). @param {any} v @returns {boolean|null} */
    function bool(v) {
      if (v === true || v === false) return v;
      const s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
      if (['true', 't', '.t.', '1', 'yes', 'ja'].includes(s)) return true;
      if (['false', 'f', '.f.', '0', 'no', 'nej'].includes(s)) return false;
      return null;
    }
    const oneOf = (want, have) => (Array.isArray(want) ? want : [want]).includes(have === undefined ? null : have);
    function matches(rule, el) {
      const classes = UPPER.get(rule);
      if (classes && !classes.has(classKey(el.cls))) return false;
      if (rule.predefined && !rule.predefined.includes(el.predefined)) return false;
      if (rule.external !== undefined && !oneOf(rule.external, el.external)) return false;
      if (rule.loadBearing !== undefined && !oneOf(rule.loadBearing, el.loadBearing)) return false;
      return true;
    }
    const shown = (v) => (v === null || v === undefined ? t('climate.notgiven') : String(v));
    /**
     * The rule's own words for an element: the class, the PredefinedType and the properties the rule looked at (a derived IsExternal
     * says where from), and the reason when it cannot decide for sure. @param {any} rule @param {any} el
     */
    function ruleText(rule, el) {
      const parts = [String(el.cls || '')];
      if (rule.predefined) parts.push(String(el.predefined));
      if (rule.external !== undefined) parts.push('IsExternal = ' + shown(el.external) + (el.externalFrom ? ' (' + t('climate.derived.' + el.externalFrom) + ')' : ''));
      if (rule.loadBearing !== undefined) parts.push('LoadBearing = ' + shown(el.loadBearing));
      if (rule.reason) parts.push(t('climate.reason.' + rule.reason));
      return parts.join(' · ');
    }
    /**
     * Category and layer of one element. `uncertain` marks a provisional category: declared, but the person should settle it.
     * @param {{cls: string, predefined?: string|null, external?: boolean|null, loadBearing?: boolean|null, externalFrom?: string|null}} el
     * @returns {{category: string, layer: number|null, rule: string, reason: string|null, uncertain: boolean, text: string}}
     */
    function classify(el) {
      const e = { cls: el.cls, predefined: el.predefined || null, external: el.external === undefined ? null : el.external, loadBearing: el.loadBearing === undefined ? null : el.loadBearing, externalFrom: el.externalFrom || null };
      const rule = RULES.find((r) => matches(r, e)) || RULES[RULES.length - 1];
      return { category: rule.category, layer: rule.layer, rule: rule.id, reason: rule.reason || null, uncertain: !!rule.uncertain, text: ruleText(rule, e) };
    }

    /**
     * IsExternal from the building's topology (python/dataspatium.py `_ifc_topology`, run on the person's action): the walls along a
     * storey's outer boundary are external, and on a closed storey the other walls of its rooms are internal.
     * @param {any[]} storeys the topology's list @returns {Map<number, boolean>} wall id → IsExternal
     */
    function externalFromTopology(storeys) {
      const out = new Map();
      for (const s of Array.isArray(storeys) ? storeys : []) {
        const outer = new Set((s.external || []).map((w) => Number(w.wall)));
        for (const id of outer) out.set(id, true);
        if (s.closed) for (const room of s.rooms || []) for (const w of room.walls || []) if (!outer.has(Number(w))) out.set(Number(w), false);
      }
      return out;
    }

    // ---- interior surface layers among an element's material layers ----------------------------------------------------------
    /** The classes whose material layers may end in an interior surface layer: walls, slabs and roofs. */
    const SURFACED = new Set(['IFCWALL', 'IFCSLAB', 'IFCROOF']);
    /** What a layer is by its material's name, in the app's seven languages (P-883): a plaster that a board's name could hide, a board (which stays), and the finishes. */
    const GYPSUM_PLASTER = /gipspu(ts|ds|ss)|gypsum plaster(?!\s?board)|kipsirappaus|gifsmúr/;
    const BOARD = /skiv(a|or|an|orna)(?!\p{L})|board|plywood|(?<!\p{L})(osb|mdf|gips|gypsum)(?!\p{L})|gips|gifs|kipsi|fermacell|pla(de|der|te|ter|ta)(?!\p{L})|plötur|levy(?!\p{L})|roof|tak(panna|pannor|tegel|stein)|tagsten|katto(huopa|tiili|pelti)|þak(panna|flís|stein|járn|papp)/u;
    /** Finishes that lie only towards a room, and those that may lie on either side. */
    const INDOOR = /tapet|wall\s?(paper|covering)|parkett|parquet|laminatgolv|laminate floor|linoleum|vinylgolv|vinyl\s?matta|vinyl floor|plastmatta|våtrumsmatta|heltäckningsmatta|textil(matta|golv)|carpet|trägolv|wood(en)? floor|(laminat|vinyl|tr[æe]|parket)gulv|gulv(belegg|belægning|tæppe|teppe)|væg-til-væg|parket|tapetti|laminaatti|muovimatto|kokolattiamatto|linoleumi|vinyylilattia|puulattia|veggfóður|gólf(dúk|tepp)|viðargólf/;
    const FINISH = /färg(?!ad)|målning|paint(?!ed)|lasyr|(?<!\p{L})lack(?!\p{L})|(?<!out)puts(?!skiv|ad)|puds(?!er|et)|puss(?!e)|plaster|stucco|(?<!\p{L})render(ing)?(?!\p{L})|kakel|(?<!lätt|let|lett)klinker|(?<!\p{L})flis(e|er|ene)?(?!\p{L})|(væg|vegg|gulv)flis|granitkeramik|keramisk|(?<!\p{L})tiles?(?!\p{L})|mosai[kc]|terrazzo|spackel|sparkel|spartel|spartl|(?<!för)maling|(?<!\p{L})lakk?(?!\p{L})|maali|maalaus|lakka(?!\p{L})|rappaus|kaakeli|(?<!kevyt)klinkkeri|keraami|mosaiikki|tasoite|málning|málun|múrhúð|flísa|flís(?!\p{L})/u;
    const OUTSIDE = /fasad|fa[cç]ade|utvänd|udvendig|utvendig|ulko|julkisivu|utanhúss|(?<!\p{L})(external|exterior)|tegel|tegl|tiili|múrstein|brick|vindskydd|vindsp[eæ]rre|tuulensuoja|utegips|takpapp|tagpap|þakpapp|kattohuopa|tak(panna|pannor|stein)|tagsten|roofing|cladding/u;
    const INSIDE = /invänd|indvendig|innvendig|sisä|innanhúss|kipsi|gifs|(?<!\p{L})(internal|interior)|gips|gypsum/u;
    const VAPOUR = /ångspärr|dampsp[æe]rre|höyrynsul|rakasperr|ångbroms|plastfolie|diffusionsspärr|vapou?r/; const INSULATION = /isoler|isolas|eriste|einangrun|(mineral|glas|sten)uld|(glass|stein)ull|glerull|(mineraali|lasi|kivi)villa|insulation|mineralull|glasull|stenull|cellplast|(?<!\p{L})(eps|xps|pir)(?!\p{L})/u;
    /** A surface layer is thin; a thicker one of such a material (m) is left to the person. */
    const SURFACE_MOST = 0.03;
    const low = (v) => String(v || '').toLowerCase();
    /** @param {any[]} item a material layer as gather reads it @returns {''|'board'|'indoor'|'finish'} */
    function finishOf(item) {
      const name = low(item[0]);
      if (!GYPSUM_PLASTER.test(name) && BOARD.test(name)) return 'board';
      return INDOOR.test(name) ? 'indoor' : GYPSUM_PLASTER.test(name) || FINISH.test(name) || /^(paint|färg|maling|maali|málning)$/.test(low(item[4]).trim()) ? 'finish' : '';
    }
    /** What the layer's own category says of it, a finish, and the side that the category or a name gives. */
    function roleOf(item) { const own = low(item[3]); const c = [own, low(item[0]), low(item[7])].join(' '); return { finish: /finish|ytskikt|overfla[dt]e|pintakäsittely|yfirborð/.test(own), side: /inner ?finish|inside|interior|invänd|indvendig|innvendig|sisäp|innanhúss/.test(c) ? 'room' : /outer ?finish|outside|exterior|utvänd|fasad|fa[cç]ade|udvendig|utvendig|ulkop|julkisivu|utanhúss/.test(c) ? 'outside' : '' }; }
    /** Which end of an envelope's layers is outside, by what lies there and by the vapour barrier inside the insulation: 0 the first, 1 the last, null when nothing tells. */
    function outerEnd(items) {
      const bare = items.filter((i) => { const k = finishOf(i); return k !== 'finish' && k !== 'indoor'; });
      const ends = [[items[0], bare[0]], [items[items.length - 1], bare[bare.length - 1]]];
      let first = 0;
      ends.forEach((end, n) => {
        const texts = end.filter(Boolean).map((i) => low(i[0]) + ' ' + low(i[7])); const role = roleOf(end[0]).side; const s = n === 0 ? 1 : -1;
        if (role === 'outside' || texts.some((x) => OUTSIDE.test(x))) first += s;
        else if (role === 'room' || finishOf(end[0]) === 'indoor' || texts.some((x) => INSIDE.test(x))) first -= s;
      });
      const at = (re) => items.findIndex((i) => re.test(low(i[0]))); const v = at(VAPOUR); const ins = at(INSULATION);
      if (v >= 0 && ins >= 0 && v !== ins) first += v > ins ? 1 : -1;
      return first > 0 ? 0 : first < 0 ? 1 : null;
    }
    /**
     * What one end of an element's layers faces: a room, the outside, or null when the model does not tell. The layers of a slab or a
     * roof run upwards with the usage's POSITIVE direction; those of a wall may start on either side.
     * @param {any} el @param {any} materials @param {0|1} end
     */
    function faces(el, materials, end) {
      const cls = classKey(el.cls); const top = materials.sense ? (materials.sense > 0 ? 1 : 0) : null;
      if (cls === 'IFCWALL') {
        if (el.external === false || el.predefined === 'PARTITIONING') return 'room';
        if (el.external !== true) return null;
      } else if (cls === 'IFCROOF' || el.predefined === 'ROOF') {
        if (top !== null) return end === top ? 'outside' : 'room';
      } else if (el.external !== true) return 'room';
      const outer = outerEnd(materials.items);
      return outer === null ? null : outer === end ? 'outside' : 'room';
    }
    /** What a layer that lies outermost in its wall, slab or roof faces, null for one inside it. @param {any} el @param {any} post */
    function sideOf(el, post) {
      const m = post.materials; if (!m || m.kind !== 'layers' || !SURFACED.has(classKey(el.cls))) return null;
      const end = post.at === 0 ? 0 : post.at === m.items.length - 1 ? 1 : null; return end === null || m.items.length < 2 ? null : faces(el, m, end);
    }
    /**
     * Whether a layer of a wall, a slab or a roof is an interior surface layer, which a declaration leaves out (BFS 2021:7, 7 §): it
     * lies outermost towards a room and its material or its category says it is a finish. A building board stays. Null when it is no
     * surface layer; `sure` false when the side, the material or the thickness leaves it to the person.
     * @param {any} el an element of decide @param {any} post a post of it
     * @returns {{sure: boolean, reason: 'room'|'side'|'material'|'thick'|'place'}|null}
     */
    function surfaceOf(el, post) {
      const m = post.materials; const item = m && m.items[post.at];
      if (!item || !SURFACED.has(classKey(el.cls))) return null;
      const kind = finishOf(item); const role = roleOf(item);
      if (kind === 'board' || role.side === 'outside' || (!kind && !role.finish)) return null;
      if (m.kind === 'constituents') return { sure: false, reason: 'place' };
      const covers = (i) => { const k = finishOf(i); return k === 'indoor' || k === 'finish' || (k !== 'board' && roleOf(i).finish); };
      const ends = /** @type {Array<0|1>} */ ([]);
      if (m.items.slice(0, post.at).every(covers)) ends.push(0);
      if (m.items.slice(post.at + 1).every(covers)) ends.push(1);
      if (!ends.length) return null;
      const sides = role.side === 'room' || kind === 'indoor' ? ['room'] : ends.map((end) => faces(el, m, end));
      if (sides.every((s) => s === 'outside')) return null;
      if (typeof item[1] === 'number' && item[1] > SURFACE_MOST) return { sure: false, reason: 'thick' };
      if (!sides.every((s) => s === 'room')) return { sure: false, reason: 'side' };
      // A material that says nothing is taken for a finish by its category alone only when that names the inner side, or when the
      // layer gives way to every other one (the lowest Priority of the set).
      const given = m.items.map((i) => i[6]).filter((v) => typeof v === 'number'); const last = typeof item[6] === 'number' && given.length === m.items.length && item[6] === Math.min(...given) && item[6] < Math.max(...given);
      return kind || role.side === 'room' || last ? { sure: true, reason: 'room' } : { sure: false, reason: 'material' };
    }
    /**
     * The same for a part of its own (IfcBuildingElementPart) of a wall, a slab or a roof (P-883), by its material and its own name. The
     * app does not read where in the element a part sits, so it is sure only of what occurs towards rooms alone (a wallpaper, a
     * parquet) and of a finish whose name says the inner side; any other finish is left to the person.
     * @param {any} el the part @param {any} parent the element it belongs to @param {any} post a post of the part
     * @returns {{sure: boolean, reason: 'partroom'|'part'|'thick'}|null}
     */
    function partSurfaceOf(el, parent, post) {
      if (classKey(el.cls) !== 'IFCBUILDINGELEMENTPART' || !parent || !SURFACED.has(classKey(parent.cls)) || !DECLARED.includes(parent.category)) return null;
      const label = [el.namn, el.typnamn].filter(Boolean).join(' ');
      const kind = finishOf([post.name, null, null, null, post.materialCategory]) || finishOf([label]); const role = roleOf([post.name, null, null, label]);
      if (kind === 'board' || role.side === 'outside' || (!kind && !role.finish)) return null;
      const thick = post.thickness !== null && post.thickness !== undefined ? post.thickness : post.volume > 0 && post.area > 0 ? post.volume / post.area : null;
      if (thick !== null && thick > SURFACE_MOST) return { sure: false, reason: 'thick' };
      return kind === 'indoor' || role.side === 'room' ? { sure: true, reason: 'partroom' } : { sure: false, reason: 'part' };
    }
    /** The key a layer's settlement is kept under, beside the elements' (GlobalId): its element and its place among the layers (0 for a part of one material). */
    const layerKey = (post) => (post.guid ? post.guid + '#' + (post.at === undefined ? 0 : post.at) : null);

    /**
     * The decision for every element and post. IsExternal is the file's, else the topology's, else (for a door or a window) its
     * host's; a part the rules cannot decide for sure takes the decision of the element it belongs to, and so does a part of an
     * internal curtain wall that the rules put in the envelope (IsExternal false: a glazed partition's mullions, transoms and panels
     * are interior walls, while its other parts keep their rules); and the person's settlement (GlobalId → category) goes before
     * everything. An interior surface layer among a declared element's layers, or a part of its own that is one, is proposed as not included
     * (`surfaceOf`, `partSurfaceOf`), an unsure one counts and waits for the person; `surface` on the post says so with the rule, and the person's own choice for the layer
     * ('ingar' or 'ingar_inte') goes before it. `surfaces: false` leaves the layers with their element (the material inventory).
     * What gather marks as not new (`left`, P-2483) is decided like the rest, since others take after it, and is then given apart in `left`.
     * The data from gather is not changed. `decideSteps` is the same as work for turns.through, so that thousands of elements do not hold the page (P-2320).
     * @param {{elements: any[], posts: any[]}} data @param {{derived?: Map<number, boolean>|null, settled?: Record<string, string>|null, surfaces?: boolean}} [options]
     * @returns {{elements: any[], posts: any[], left: any[]}}
     */
    const decide = (data, options = {}) => turns.whole(decideSteps(data, options));
    /** @param {{elements: any[], posts: any[]}} data @param {any} [options] decide's @returns {Generator<undefined, {elements: any[], posts: any[], left: any[]}, any>} */
    function* decideSteps(data, options = {}) {
      const derived = options.derived || new Map();
      const settled = options.settled || {};
      const byId = new Map();
      const elements = /** @type {any[]} */ ([]);
      for (const raw of data.elements) {
        yield;
        const el = Object.assign({}, raw, { externalFrom: null });
        if (el.external === null && derived.has(el.id)) { el.external = derived.get(el.id); el.externalFrom = 'topology'; }
        byId.set(el.id, el); elements.push(el);
      }
      for (const el of elements) {
        const host = el.external === null && el.host !== null && el.host !== undefined ? byId.get(el.host) : null;
        if (host && host.external !== null && /^IFC(DOOR|WINDOW)$/.test(classKey(el.cls))) { el.external = host.external; el.externalFrom = 'host'; }
      }
      for (const el of elements) {
        yield;
        const c = classify(el);
        Object.assign(el, { category: c.category, layer: c.layer, rule: c.rule, reason: c.reason, uncertain: c.uncertain, ruleText: c.text });
      }
      for (const el of elements) {
        yield;
        const parent = el.parent !== null && el.parent !== undefined ? byId.get(el.parent) : null;
        // The part rules (member-mullion, plate-curtain) say envelope; those parts of an internal curtain wall follow their whole
        // instead, and a part its own rule puts elsewhere (a moulding, a load-bearing post) keeps that rule.
        const inside = !!parent && classKey(parent.cls) === 'IFCCURTAINWALL' && parent.external === false && el.category === 'skarm';
        if (parent && (inside || ((el.category === 'oklar' || el.uncertain) && parent.category !== 'oklar' && !parent.uncertain))) {
          Object.assign(el, { category: parent.category, layer: parent.layer, rule: 'part', reason: null, uncertain: false, ruleText: t('climate.reason.part', { cls: parent.cls, rule: parent.ruleText }) });
        }
      }
      for (const el of elements) {
        yield;
        el.ruled = { category: el.category, layer: el.layer, uncertain: el.uncertain, reason: el.reason, text: el.ruleText };
        const choice = el.guid ? settled[el.guid] : undefined;
        if (choice && CATEGORIES.includes(choice) && choice !== 'oklar') {
          Object.assign(el, { category: choice, layer: CATEGORY_LAYER[choice] || el.layer, rule: 'person', reason: null, uncertain: false, ruleText: t('climate.rule.person', { rule: el.ruled.text }) });
        }
      }
      const postOf = (/** @type {any} */ p) => {
        const el = byId.get(p.id);
        const out = Object.assign({}, p, el ? { category: el.category, layer: el.layer, rule: el.rule, uncertain: el.uncertain, ruleText: el.ruleText } : {});
        const s = el && options.surfaces !== false && DECLARED.includes(el.category) ? surfaceOf(el, p) || (el.rule === 'person' ? null : partSurfaceOf(el, byId.get(el.parent), p)) : null;
        if (!s) return out;
        const text = t('climate.surface.' + s.reason, { material: p.label }); const key = layerKey(p); const said = key ? settled[key] : '';
        const choice = said === 'ingar' || said === 'ingar_inte' ? said : '';
        out.surface = { sure: s.sure, reason: s.reason, text, key, choice };
        if (choice === 'ingar_inte' || (!choice && s.sure)) Object.assign(out, { category: 'ingar_inte', layer: 5, rule: choice ? 'person' : 'surface', uncertain: false });
        else Object.assign(out, choice ? { rule: 'person' } : { uncertain: true });
        out.ruleText = choice ? t('climate.rule.person', { rule: text }) : s.sure ? text : el.ruleText + ' · ' + text;
        return out;
      };
      const posts = /** @type {any[]} */ ([]); for (const p of data.posts) { yield; posts.push(postOf(p)); }
      return { elements: elements.filter((e) => !e.left), posts, left: elements.filter((e) => e.left) };
    }

    // ---- the decisions as steps in the model -------------------------------------------------------------------------------
    /** The common property set of IFC that holds IsExternal (and LoadBearing where it has it) for a class. */
    const COMMON = { IFCWALL: 'Pset_WallCommon', IFCSLAB: 'Pset_SlabCommon', IFCMEMBER: 'Pset_MemberCommon', IFCPLATE: 'Pset_PlateCommon',
      IFCCOLUMN: 'Pset_ColumnCommon', IFCBEAM: 'Pset_BeamCommon', IFCDOOR: 'Pset_DoorCommon', IFCWINDOW: 'Pset_WindowCommon', IFCCURTAINWALL: 'Pset_CurtainWallCommon' };
    /** The classes whose common set has LoadBearing. */
    const BEARING = new Set(['IFCWALL', 'IFCSLAB', 'IFCMEMBER', 'IFCPLATE', 'IFCCOLUMN', 'IFCBEAM']);
    /** The most ids in one step (the catalogue's max_ids for set_properties). */
    const STEP_IDS = 500;
    /**
     * The values a person's category may say about an element of a class, the fewest first: each is tried until the rules,
     * given it, decide that category for sure. @param {string} cls @param {string} category @returns {Array<Record<string, boolean>>}
     */
    function impliedBy(cls, category) {
      const bears = BEARING.has(classKey(cls));
      if (category === 'skarm') return [{ IsExternal: true }];
      if (category === 'inner') return bears ? [{ IsExternal: false }, { IsExternal: false, LoadBearing: false }] : [{ IsExternal: false }];
      if (category === 'barande' && bears) return [{ LoadBearing: true }, { LoadBearing: true, IsExternal: false }];
      return [];
    }
    /**
     * The decisions with a place in IFC as steps set_properties for the change set: per element the IsExternal derived from the
     * topology or the wall (what the rules used), and for an element the person settled the values its category implies, only
     * where the file gives none, and only when the rules then decide that category for sure; a person's category that no value
     * can carry (Ingår inte, grundläggning, an internal slab) stays among the model's settlements. One step per set and values, by GlobalId.
     * @param {any[]} elements decide().elements
     * @returns {{steps: Array<{tool: string, args: {ids: Array<string|number>, pset: string, properties: Array<{name: string, value: boolean}>}}>, written: number, kept: number}}
     */
    function stepsOf(elements) {
      const groups = new Map(); let written = 0; let kept = 0;
      for (const el of elements || []) {
        const pset = COMMON[classKey(el.cls)];
        const file = { IsExternal: el.externalFrom ? null : (el.external === undefined ? null : el.external), LoadBearing: el.loadBearing === undefined ? null : el.loadBearing };
        const props = {};
        if (pset && el.externalFrom && el.external !== null && el.external !== undefined) props.IsExternal = el.external;
        if (el.rule === 'person') {
          let carried = false;
          for (const values of pset ? impliedBy(el.cls, el.category) : []) {
            if (Object.keys(values).some((n) => file[n] !== null && file[n] !== values[n])) continue;
            const trial = Object.assign({ IsExternal: props.IsExternal === undefined ? file.IsExternal : props.IsExternal, LoadBearing: file.LoadBearing }, values);
            const c = classify({ cls: el.cls, predefined: el.predefined, external: trial.IsExternal, loadBearing: trial.LoadBearing });
            if (c.category !== el.category || c.uncertain) continue;
            for (const n of Object.keys(values)) if (file[n] === null) props[n] = values[n]; else delete props[n];
            carried = true;
            break;
          }
          if (!carried) kept++;
        }
        const names = Object.keys(props).sort();
        if (!names.length) continue;
        written++;
        const key = pset + '\u0001' + names.map((n) => n + '=' + props[n]).join(',');
        let g = groups.get(key);
        if (!g) { g = { pset, properties: names.map((n) => ({ name: n, value: props[n] })), ids: [] }; groups.set(key, g); }
        g.ids.push(el.guid || el.id);
      }
      const steps = [];
      for (const g of groups.values()) for (let i = 0; i < g.ids.length; i += STEP_IDS) steps.push({ tool: 'set_properties', args: { ids: g.ids.slice(i, i + STEP_IDS), pset: g.pset, properties: g.properties } });
      return { steps, written, kept };
    }

    /**
     * The person's choices of resource as steps set_material (phase 3 d): per material whose resource the person chose, the
     * database's building product as the material's library resource (code its id, name its Swedish name, the library with the
     * database's version, publication date and address), and its density as Pset_MaterialCommon.MassDensity where the file gives
     * none of the model's materials of that name one and the product is counted in kilograms. A proposal the person has not
     * confirmed, a choice of none and a door or window keyed by its type stay in the browser.
     * @param {any[]} posts decide().posts @param {any} db the kept database {version, published, resources}
     * @param {Record<string, string>} choices @param {{library: string, uri: string|null}} library klimatdatabas.library
     * @param {any[][]} [materialProps] gather().materialProps: [material id, set, name, value]
     * @returns {{steps: Array<{tool: string, args: any}>, written: number}}
     */
    function materialStepsOf(posts, db, choices, library, materialProps) {
      if (!db || !library) return { steps: [], written: 0 };
      const dense = new Set((materialProps || []).filter((r) => r[1] === 'Pset_MaterialCommon' && r[2] === 'MassDensity' && typeof r[3] === 'number' && r[3] > 0).map((r) => r[0]));
      const ids = new Map();
      for (const p of posts || []) {
        if (!String(p.key || '').startsWith('m:') || p.material === null || p.material === undefined) continue;
        if (!ids.has(p.key)) ids.set(p.key, new Set());
        ids.get(p.key).add(p.material);
      }
      const list = materialsOf(posts || []);
      const picked = resolve(list, db, choices || {});
      const published = String(db.published || '');
      const date = /^\d{4}-\d{2}-\d{2}/.test(published) ? published.slice(0, 10) : null;
      const steps = [];
      for (const m of list) {
        const pick = picked.get(m.key);
        if (!String(m.key).startsWith('m:') || !m.name || !pick || !pick.chosen || !pick.resource) continue;
        const r = pick.resource;
        const own = Array.from(ids.get(m.key) || []);
        const density = r.unit === 'kg' && r.density > 0 && !composite.named(m.name) && !own.some((id) => dense.has(id)) ? r.density : null;
        steps.push({ tool: 'set_material', args: { material: m.name, category: null, density,
          resource: { library: library.library, version: db.version ? String(db.version) : null, date, library_uri: library.uri || null, code: String(r.code || r.id), name: String(r.name), uri: null } } });
      }
      return { steps, written: steps.length };
    }

    // ---- quantities --------------------------------------------------------------------------------------------------
    const SIDE_AREA = new Set(['IFCWALL', 'IFCCURTAINWALL']);
    /** Which volume, area and weight of a quantity set to take: net before plain before gross; undefined for names that do not apply. */
    const RANK = {
      volym: (name) => ({ NETVOLUME: 0, VOLUME: 1, GROSSVOLUME: 2 })[String(name).toUpperCase()],
      area: (name, cls) => {
        const n = String(name).toUpperCase();
        if (SIDE_AREA.has(cls)) { const side = ({ NETSIDEAREA: 0, GROSSSIDEAREA: 1 })[n]; if (side !== undefined) return side; }
        return ({ NETAREA: 2, AREA: 3, GROSSAREA: 4 })[n];
      },
      vikt: (name) => ({ NETWEIGHT: 0, WEIGHT: 1, GROSSWEIGHT: 2 })[String(name).toUpperCase()],
      langd: (name) => ({ LENGTH: 0 })[String(name).toUpperCase()],
    };
    /** The best value of one kind among an element's quantities ([name, value, kind] rows), or null, and whether it is a gross one. */
    function pick(rows, kind, cls) {
      let best = null; let rank = Infinity; let gross = false;
      for (const [name, value, slag] of rows) {
        if (slag !== kind || typeof value !== 'number' || !Number.isFinite(value)) continue;
        const r = RANK[kind](name, cls);
        if (r !== undefined && r < rank) { rank = r; best = value; gross = /^GROSS/i.test(String(name)); }
      }
      return { value: best, gross };
    }
    /** Whether an element's extrusion is before its openings or a clipping. @param {any} fact */
    const undeducted = (fact) => !!fact && typeof fact.volume === 'number' && !!(fact.openings || fact.clipped);
    /** Classes that are counted by what they cover or hold, never as a piece or by the metre. */
    const SPREAD = new Set(['IFCWALL', 'IFCSLAB', 'IFCROOF', 'IFCCOVERING', 'IFCCURTAINWALL', 'IFCFOOTING']);
    /**
     * An element's volume (m³), area (m²) and mass (kg), and the length (m) of what is no wall, slab or the like, each with where it came from: the file's quantity sets, the extrusion in
     * the geometry, or a door's or window's overall size. What the file says only before the openings of an element that has some, and
     * what the extrusion does not deduct, is taken from `measured` where it is given; else the source says so (P-1516); the gross values of an element without openings are its net ones, and the source says that too (`solid`, P-1543). @param {string} cls @param {any[][]} qto [name, value, slag] rows
     * @param {any} fact the file's facts for the element (data/ifc-step.climate), or null
     * @param {{volume: number|null, area: number|null}|null} [measured] net, on the geometry
     */
    function quantitiesOf(cls, qto, fact, measured = null) {
      const key = classKey(cls);
      const said = { volume: pick(qto || [], 'volym', key), area: pick(qto || [], 'area', key), mass: pick(qto || [], 'vikt', key) };
      const q = /** @type {any} */ ({ volume: said.volume.value, area: said.area.value, mass: said.mass.value, sources: {}, notes: [] });
      for (const k of ['volume', 'area', 'mass']) if (q[k] !== null) q.sources[k] = k !== 'mass' && said[k].gross && fact ? (fact.openings ? 'gross' : 'solid') : 'qto';
      const short = { volume: q.sources.volume === 'gross' || (q.volume === null && undeducted(fact)), area: q.sources.area === 'gross' };
      for (const k of ['volume', 'area']) if (short[k] && measured && typeof measured[k] === 'number') { q[k] = measured[k]; q.sources[k] = 'measured'; }
      if (q.volume === null && fact && typeof fact.volume === 'number') {
        q.volume = fact.volume; q.sources.volume = 'extrusion';
        if (fact.clipped) q.notes.push(t('climate.source.clipped'));
        if (fact.openings) q.notes.push(t('climate.source.openings', { n: fact.openings }));
      }
      if (!SPREAD.has(key)) { const run = pick(qto || [], 'langd', key).value; if (run !== null) { q.length = run; q.sources.length = 'qto'; } }
      if (q.area === null && fact && Array.isArray(fact.overall)) { q.area = fact.overall[0] * fact.overall[1]; q.sources.area = 'overall'; }
      return q;
    }

    /** The key a material is chosen under: the same name in any model gets the same resource. */
    const materialKey = (name) => 'm:' + String(name).trim().toLowerCase();
    /** The key of an element without a material of its own, a window or a door: its type's name, or its class. */
    const typeKey = (el) => 't:' + String(el.typnamn || el.cls || '').trim().toLowerCase();
    /** Windows and doors are whole products in the climate database, counted per square metre. */
    const WHOLE_PRODUCTS = new Set(['IFCWINDOW', 'IFCDOOR']);
    /** The classes a whole's body can be made of; every other part, a cladding, a reinforcing bar or a fitting, is added to the body. */
    const BUILDS = new Set(['IFCBUILDINGELEMENTPART', 'IFCWALL', 'IFCSLAB', 'IFCROOF', 'IFCPLATE', 'IFCMEMBER', 'IFCBEAM', 'IFCCOLUMN', 'IFCFOOTING', 'IFCPILE', 'IFCCOURSE', 'IFCCURTAINWALL', 'IFCDOOR', 'IFCWINDOW',
      'IFCELEMENTASSEMBLY', 'IFCBUILDINGELEMENTPROXY', 'IFCSTAIRFLIGHT', 'IFCRAMPFLIGHT', 'IFCRAILING']);
    /** The share of a whole's volume its parts are to have for them to be the body told once more. */ const FILLED = 0.8;
    /**
     * Which elements are counted in others, so that nothing is counted twice and nothing is lost (P-2644). A whole without a body of its own is
     * its parts. One with a body is counted itself, and its parts too, unless parts that can make up a body fill it (or a volume to
     * tell it by is missing): then the parts are that body told once more. With `products` a door or a window is counted whole, without its parts.
     * @param {Array<{id: number, cls: string, parent: number|null, hasParts: boolean, body: boolean, volume: number|null}>} list @param {{products?: boolean}} [options]
     * @returns {{inParts: Set<number>, inWhole: Set<number>}}
     */
    function countedElsewhere(list, options = {}) {
      const by = new Map(list.map((e) => [e.id, e])); const parts = new Map(); const inParts = new Set(); const inWhole = new Set();
      for (const e of list) if (by.has(e.parent)) { const l = parts.get(e.parent); if (l) l.push(e); else parts.set(e.parent, [e]); }
      /** @param {any} e @param {Set<number>} seen its own volume, else its parts' together; null when one is not known */
      const volumeOf = (e, seen) => {
        if (e.body || !parts.has(e.id) || seen.has(e.id)) return e.volume;
        seen.add(e.id); let sum = 0; for (const p of parts.get(e.id)) { const v = volumeOf(p, seen); if (v === null) return null; sum += v; } return sum;
      };
      for (const e of list) {
        if (!e.hasParts || (options.products && WHOLE_PRODUCTS.has(classKey(e.cls)))) continue;
        if (!e.body) { inParts.add(e.id); continue; }
        const builds = (parts.get(e.id) || []).filter((p) => BUILDS.has(classKey(p.cls)) && (p.body || parts.has(p.id))); if (!builds.length) continue;
        let sum = 0; for (const p of builds) { const v = volumeOf(p, new Set()); sum = v === null || sum === null ? null : sum + v; }
        if (sum === null || e.volume === null || sum >= FILLED * e.volume) inParts.add(e.id);
      }
      if (options.products) for (const e of list) {
        const seen = new Set(); let up = by.get(e.parent);
        while (up && !seen.has(up.id)) { if (WHOLE_PRODUCTS.has(classKey(up.cls))) { inWhole.add(e.id); break; } seen.add(up.id); up = by.get(up.parent); }
      }
      return { inParts, inWhole };
    }
    /**
     * The posts of one element: one per material (a layer's volume is its share of the thickness, a constituent's its fraction),
     * or the element itself keyed by its type. A post has a key, a label, the name and the IfcMaterial Category resources are
     * matched on, the layer thickness and its volume, area and mass with their sources, and the IfcMaterial's id (`material`, null
     * for a post keyed by its type). The material inventory passes `whole: false` to count doors and windows per material too.
     * @param {any} el {cls, typnamn} @param {any} q quantitiesOf
     * @param {any} materials {kind, items: [name, thickness, fraction, item category, material category, material id][]}
     * @param {{whole?: boolean}} [options]
     */
    function postsOf(el, q, materials, options = {}) {
      const whole = (key, label, name, category, material) => [{ key, label, name, materialCategory: category || null, material: material === undefined ? null : material, thickness: null, volume: q.volume, area: q.area, mass: q.mass, ...(SPREAD.has(classKey(el.cls)) ? {} : { pieces: 1, ...(q.length > 0 ? { length: q.length } : {}) }), sources: SPREAD.has(classKey(el.cls)) ? q.sources : Object.assign({ pieces: 'piece' }, q.sources), notes: q.notes.slice() }];
      const items = materials && Array.isArray(materials.items) ? materials.items : [];
      const named = items.filter((i) => i && String(i[0] || '').trim());
      if ((options.whole !== false && WHOLE_PRODUCTS.has(classKey(el.cls))) || !named.length) {
        const name = String(el.typnamn || el.cls || '').trim();
        return whole(typeKey(el), t('climate.material.type', { name: el.typnamn ? name : D.require('ui/thing-words').classWord(name) }), el.typnamn ? name : '', null, null);
      }
      if (named.length === 1 && materials.kind !== 'layers') return whole(materialKey(named[0][0]), String(named[0][0]).trim(), String(named[0][0]).trim(), named[0][4], named[0][5]);
      const post = (i, volume, area, sources) => ({ key: materialKey(i[0]), label: String(i[0]).trim(), name: String(i[0]).trim(), materialCategory: i[4] || null, material: i[5] === undefined ? null : i[5], thickness: typeof i[1] === 'number' ? i[1] : null, volume, area, mass: null, sources, notes: q.notes.slice(), materials, at: items.indexOf(i) });
      if (materials.kind === 'layers') {
        const total = items.reduce((s, i) => s + (typeof i[1] === 'number' && i[1] > 0 ? i[1] : 0), 0);
        // Every layer covers the element's whole area; without an area the volume over the total thickness gives it, and the
        // other way round, so each kind keeps the source it was derived from.
        const area = q.area !== null ? q.area : (q.volume !== null && total > 0 ? q.volume / total : null);
        const sources = { volume: q.sources.volume || q.sources.area, area: q.sources.area || q.sources.volume };
        return named.map((i) => {
          const th = typeof i[1] === 'number' && i[1] > 0 ? i[1] : null;
          const volume = th === null ? null : q.volume !== null && total > 0 ? q.volume * th / total : area !== null ? area * th : null;
          return post(i, volume, area, sources);
        });
      }
      if (materials.kind === 'constituents' && named.every((i) => typeof i[2] === 'number' && i[2] > 0)) {
        const sum = named.reduce((s, i) => s + i[2], 0);
        return named.map((i) => post(i, q.volume === null ? null : q.volume * i[2] / sum, null, { volume: q.sources.volume }));
      }
      // Several materials without shares: each is listed, none has a quantity of its own.
      return named.map((i) => Object.assign(post(i, null, null, {}), { notes: [t('climate.source.shares')] }));
    }

    // ---- resources: proposals, choices and the computation ------------------------------------------------------------------
    /**
     * IfcMaterial.Category (IFC4 recommends concrete, steel, aluminium, block, brick, stone, wood, glass, gypsum, plastic and earth)
     * and a few common words, to the categories of Boverket's climate database by their code there (6 Betong, 8 Stål och andra
     * metaller, 9 Murblock och tegel, 12 Trävaror, 4 Fönster, dörrar och glas, 10 Byggskivor, 7 Isolering, 2 Bruk och
     * bindemedel, 11 Tätskikt, 5 Färg och fog).
     */
    const MATERIAL_GROUPS = {
      concrete: ['6'], betong: ['6'], steel: ['8'], stål: ['8'], aluminium: ['8'], aluminum: ['8'], metal: ['8'], metall: ['8'],
      block: ['9'], brick: ['9'], tegel: ['9'], stone: ['9'], sten: ['9'], masonry: ['9'], wood: ['12'], timber: ['12'], trä: ['12'],
      // The same in Danish, Norwegian, Finnish and Icelandic.
      beton: ['6'], betoni: ['6'], steypa: ['6'], teräs: ['8'], stál: ['8'], alumiini: ['8'], ál: ['8'], tegl: ['9'], tiili: ['9'], kivi: ['9'], stein: ['9'], steinn: ['9'], træ: ['12'], tre: ['12'], puu: ['12'], viður: ['12'], timbur: ['12'],
      lasi: ['4'], gler: ['4'], kipsi: ['10'], gifs: ['10'], levy: ['10'], isolasjon: ['7'], eriste: ['7'], einangrun: ['7'], maling: ['5'], maali: ['5'], málning: ['5'],
      glass: ['4'], glas: ['4'], gypsum: ['10'], gips: ['10'], board: ['10'], insulation: ['7'], isolering: ['7'],
      mortar: ['2'], bruk: ['2'], membrane: ['11'], waterproofing: ['11'], tätskikt: ['11'], paint: ['5'], färg: ['5'],
    };
    /** Words that name a whole database category: they choose it but say nothing about which product in it fits best. */
    const GROUP_ONLY = new Set(['insulation', 'isolering', 'isolasjon', 'eriste', 'einangrun', 'wood', 'timber', 'trä', 'træ', 'tre', 'puu', 'viður', 'timbur', 'board', 'metal', 'metall']);
    const categoryWords = (category) => String(category || '').toLowerCase().split(/[^\p{L}]+/u).filter((w) => MATERIAL_GROUPS[w]);
    /** The database categories an IfcMaterial Category names, or null. @param {string|null|undefined} category @returns {string[]|null} */
    function groupsOf(category) {
      const found = new Set();
      for (const w of categoryWords(category)) for (const g of MATERIAL_GROUPS[w]) found.add(g);
      return found.size ? Array.from(found) : null;
    }
    /** What a post can be counted by; an element of one material that is no wall, slab or the like is a piece too, and has the length the file gives (P-2214). */
    const KINDS = ['volume', 'area', 'mass', 'length', 'pieces'];
    /** The kinds of quantity a post can offer a resource. @param {any} post @returns {string[]} */
    const kindsOf = (post) => KINDS.filter((k) => post[k] !== null && post[k] !== undefined);
    /** Whether a resource can be counted from one of these kinds of quantity. @param {any} r @param {string[]|Set<string>} kinds */
    function compatible(r, kinds) {
      const has = (k) => (kinds instanceof Set ? kinds.has(k) : kinds.includes(k));
      if (r.unit === 'kg') return (has('volume') && !!r.density) || (has('area') && !!r.areal) || has('mass');
      if (r.unit === 'm²') return has('area');
      if (r.unit === 'st') return has('pieces') || (has('mass') && !!r.each);
      if (r.unit === 'm') return has('length') || (has('mass') && !!r.each);
      // Insulation by its resistance (analysis/climate-br18) can be chosen before its λ is known.
      return r.unit === 'R1' && has('volume');
    }
    const words = (s) => String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && !/^\d+$/.test(w));
    /**
     * How well a name matches a resource: a whole word counts most, then a word that ends with it (Swedish compounds name the
     * thing last: fabriksbetong is concrete, betongtakpannor are tiles), then one that holds it.
     */
    function score(query, r) {
      const target = words([r.name, r.nameEn, r.synonyms].join(' '));
      let s = 0;
      for (const w of words(query)) {
        if (target.includes(w)) s += 4;
        else if (w.length >= 4 && target.some((x) => x.endsWith(w))) s += 3;
        else if (w.length >= 4 && target.some((x) => x.includes(w))) s += 1;
      }
      return s;
    }
    /**
     * Resources proposed for a material, best first, among those its quantities can count: within the database categories its
     * IfcMaterial Category names when there are such resources (ranked by the name and a category word that tells products apart,
     * such as gypsum among the boards, the database's order breaking ties), otherwise by name alone.
     * A resource that is made for something (`traits`, analysis/climate-traits) is proposed only where the name or `uses`, the elements the material is in, say so; insulation that lacks its λ comes after the others.
     * @param {string} name @param {any[]} resources @param {string[]|Set<string>} kinds @param {number} [limit] @param {string|null} [category] @param {any} [uses] materialsOf's
     */
    function suggest(name, resources, kinds, limit = 5, category = null, uses = null) {
      const pool = resources.filter((r) => compatible(r, kinds));
      const groups = groupsOf(category);
      const within = groups ? pool.filter((r) => groups.includes(String(r.group))) : [];
      const query = [name].concat(within.length ? categoryWords(category).filter((w) => !GROUP_ONLY.has(w)) : []).join(' ');
      const rank = (r) => { const s = score(query, r); if (!r.traits) return s; const f = traits.fit(r.traits, name, uses); return !f || (!s && !f.whole) ? 0 : Math.max(0.5, s + f.points + (f.whole ? 4 : 0) - (r.unit === 'R1' ? 4 : 0)); };
      const ranked = (within.length ? within : pool).map((r, i) => ({ r, i, s: rank(r) }));
      return (within.length ? ranked : ranked.filter((x) => x.s > 0)).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, limit).map((x) => x.r);
    }
    /**
     * The materials of the posts, each with its key, label, name, IfcMaterial Category, number of elements and posts, total
     * quantities, the kinds it offers, how many of its posts are in a roof, a floor and so on (`uses`, analysis/climate-traits) and
     * how many are of each strength class by the elements' own property (`grades`, '' for none).
     * @param {any[]} posts @returns {Array<{key: string, label: string, name: string, category: string|null, elements: number, posts: number, volume: number, area: number, mass: number, length: number, pieces: number, kinds: string[], uses: {n: number, of: Record<string, number>}, grades: Map<string, number>}>}
     */
    const materialsOf = (posts) => turns.whole(materialsSteps(posts));
    /** @param {any[]} posts @returns {Generator<undefined, any[], any>} */
    function* materialsSteps(posts) {
      const by = new Map();
      for (const p of posts) {
        yield;
        let m = by.get(p.key);
        if (!m) { m = { key: p.key, label: p.label, name: p.name || '', category: null, ids: new Set(), posts: 0, volume: 0, area: 0, mass: 0, length: 0, pieces: 0, kinds: new Set(), uses: { n: 0, of: {} }, grades: new Map() }; by.set(p.key, m); }
        if (!m.category && p.materialCategory) m.category = p.materialCategory;
        m.ids.add(p.id); m.posts++; m.uses.n++; for (const u of p.uses || []) m.uses.of[u] = (m.uses.of[u] || 0) + 1;
        m.grades.set(p.grade || '', (m.grades.get(p.grade || '') || 0) + 1);
        for (const k of kindsOf(p)) { m[k] += p[k]; m.kinds.add(k); }
      }
      return Array.from(by.values()).sort((a, b) => a.label.localeCompare(b.label, i18n.locale()))
        .map((m) => ({ key: m.key, label: m.label, name: m.name, category: m.category, elements: m.ids.size, posts: m.posts, volume: m.volume, area: m.area, mass: m.mass, length: m.length, pieces: m.pieces, kinds: Array.from(m.kinds), uses: m.uses, grades: m.grades }));
    }
    /**
     * The resource of each material: the person's choice (an empty choice means none), otherwise the best proposal. Concrete with a
     * strength class (`grade`, analysis/climate-br18) is proposed only for a class that is said: by the material's name, or else by the
     * elements' own Pset_ConcreteElementGeneral.StrengthClass, each element with the row of its class (`byGrade`, P-2246; `resource`
     * is that row where all have the same). What has no class, or one the table lacks, is not counted, and `asks` is 'grade' (P-2240).
     * @param {any[]} materials materialsOf @param {any} db {resources} @param {Record<string, string>} choices
     * @returns {Map<string, {resource: any, chosen: boolean, asks?: string, byGrade?: Map<string, any>}>}
     */
    const resolve = (materials, db, choices) => turns.whole(resolveSteps(materials, db, choices));
    /** @param {any[]} materials @param {any} db @param {Record<string, string>} choices @returns {Generator<undefined, Map<string, {resource: any, chosen: boolean, asks?: string, byGrade?: Map<string, any>}>, any>} */
    function* resolveSteps(materials, db, choices) {
      const resources = (db && db.resources) || [];
      const byId = new Map(resources.map((r) => [String(r.id), r]));
      const out = new Map();
      for (const m of materials) {
        yield;
        const choice = choices && Object.prototype.hasOwnProperty.call(choices, m.key) ? String(choices[m.key]) : null;
        if (choice !== null && (choice === '' || byId.has(choice))) out.set(m.key, { resource: choice ? byId.get(choice) : null, chosen: true });
        else {
          const r = suggest(m.name, resources, m.kinds, 1, m.category, m.uses)[0] || null; const said = r && r.grade ? traits.gradeOf(m.name) : '';
          const is = (/** @type {any} */ x, /** @type {string} */ grade) => x.grade === grade || String(x.grade || '').startsWith(grade + '/');
          if (!r || !r.grade || (said && is(r, said))) { out.set(m.key, { resource: r, chosen: false }); continue; }
          const byGrade = new Map(); const grades = Array.from((m.grades || new Map()).keys());
          if (!said) for (const g of grades.filter(Boolean)) { const own = suggest(m.name, resources.filter((x) => is(x, g)), m.kinds, 1, m.category, m.uses)[0]; if (own) byGrade.set(g, own); }
          if (!byGrade.size) { out.set(m.key, { resource: null, chosen: false, asks: 'grade' }); continue; }
          const whole = grades.every((g) => byGrade.has(g)); const rows = new Set(byGrade.values());
          out.set(m.key, { resource: whole && rows.size === 1 ? byGrade.get(grades[0]) : null, chosen: false, asks: whole ? '' : 'grade', byGrade });
        }
      }
      return out;
    }
    /**
     * How much of a resource a post holds, in the resource's own unit: the post's mass, its volume times the density or its area
     * times the mass per area for a resource counted in kilograms, its area for one counted in square metres, itself or its length for
     * one counted per piece or metre (else its mass over the resource's `each`); null otherwise. Of a
     * layer of several materials (`part`, analysis/climate-composite) the resource is only the share the person gave.
     */
    function amountOf(post, r) {
      if (!r) return null;
      if (r.unit === 'kg') {
        if (post.part && post.volume !== null && post.volume !== undefined && r.density) return { amount: post.volume * post.part * r.density, basis: 'volume', mass: post.volume * post.part * r.density };
        if (post.mass !== null && post.mass !== undefined) return { amount: post.mass, basis: 'mass', mass: post.mass };
        if (post.volume !== null && post.volume !== undefined && r.density) return { amount: post.volume * r.density, basis: 'volume', mass: post.volume * r.density };
        if (post.area !== null && post.area !== undefined && r.areal) return { amount: post.area * r.areal, basis: 'area', mass: post.area * r.areal };
        return null;
      }
      if (r.unit === 'm²' && post.area !== null && post.area !== undefined) return { amount: post.area, basis: 'area', mass: r.areal ? post.area * r.areal : null };
      // A value per storey, kW or kWh counts as many times as the person says that each piece has them, and not before (P-2240).
      const n = r.unit === 'st' ? (r.asks && typeof post.pieces === 'number' ? (post.times ? post.pieces * post.times : null) : post.pieces) : r.unit === 'm' ? post.length : null;
      if (typeof n === 'number') return { amount: n, basis: r.unit === 'st' ? 'pieces' : 'length', mass: r.each ? n * r.each : null };
      if ((r.unit === 'st' || r.unit === 'm') && r.each && !(r.asks && typeof post.pieces === 'number') && typeof post.mass === 'number') return { amount: post.mass / r.each, basis: 'mass', mass: post.mass };
      return null;
    }
    /**
     * GWP-GHG of every post in kg CO₂e: A1–A3 with the conservative or the typical value, A4 and A5 (the waste) where the database
     * gives them. `specific` (analysis/climate-declaration `specificOf`) gives a row an EPD's A1–A3, and its waste when the person
     * wants it; the row then has `specific` (`whole` when the EPD is for its whole element of several materials), the EPD in `epd`, and in `epdReason` why an EPD does not count.
     * `transport` (analysis/climate-declaration `transportOf`) puts the project's own transports in A4.
     * A row of a layer of several materials that is counted whole, for want of a share, has `undivided`; what the person says is the rest of one with a share is a row of its own (`rest`, P-2199).
     * `computeSteps` is the same as work for turns.through.
     * @param {any[]} asked decide().posts @param {{db?: any, choices?: Record<string, string>, value?: 'conservative'|'typical', specific?: ((post: any, amount: any, resource: any, amountFor: (post: any) => any) => any)|null, transport?: ((rows: any[]) => any[])|null}} options
     */
    const compute = (asked, options = {}) => turns.whole(computeSteps(asked, options));
    /** @param {any[]} asked @param {any} [options] compute's @returns {Generator<undefined, any[], any>} */
    function* computeSteps(asked, options = {}) {
      const posts = /** @type {any[]} */ ([]);
      for (const one of asked) { yield; for (const p of composite.divide([one], options.choices, (name) => t('climate.composite.rest.of', { name }))) { const times = composite.timesOf(options.choices, p.key); posts.push(times === null ? p : Object.assign({}, p, { times })); } }
      const picked = yield* resolveSteps(yield* materialsSteps(posts), options.db, options.choices || {});
      const typical = options.value === 'typical';
      /** The row a post is counted with: the material's, or that of its element's own strength class. */
      const rowOf = (x) => { const c = picked.get(x.key); return c ? c.resource || (c.byGrade && c.byGrade.get(x.grade || '')) || null : null; };
      const amountFor = (x) => amountOf(x, rowOf(x));
      const countedOf = (/** @type {any} */ p) => {
        const choice = picked.get(p.key) || { resource: null, chosen: false };
        const r = rowOf(p);
        const a = amountOf(p, r);
        // What the person has to say before the row can be counted: a strength class, a count or an insulation's λ.
        const asks = a ? '' : (r ? '' : choice.asks) || (r && (r.asks || (r.unit === 'R1' ? 'lambda' : ''))) || '';
        const basis = a ? a.basis : r && r.asks ? 'pieces' : (p.volume !== null ? 'volume' : p.area !== null ? 'area' : p.mass !== null ? 'mass' : null);
        let gwp = null;
        if (a) {
          const a13 = typical ? r.a1a3.typical : r.a1a3.conservative;
          gwp = { a1a3: typeof a13 === 'number' ? a.amount * a13 : null, a4: typeof r.a4 === 'number' ? a.amount * r.a4 : null, a5: typeof r.a5 === 'number' ? a.amount * r.a5 : null };
        }
        const s = options.specific ? options.specific(p, a, r, amountFor) : null;
        const specific = s && !s.reason ? { a1a3: s.a1a3, a5: s.a5 !== null, whole: !!s.whole } : null;
        if (specific) gwp = { a1a3: s.a1a3, a4: gwp ? gwp.a4 : null, a5: s.a5 !== null ? s.a5 : gwp ? gwp.a5 : null };
        if (gwp) gwp.total = (gwp.a1a3 || 0) + (gwp.a4 || 0) + (gwp.a5 || 0);
        return Object.assign({}, p, { resource: r, undivided: !!r && !p.part && !p.rest && !!a && a.basis !== 'area' && !specific && composite.named(p.name || p.label), chosen: choice.chosen, gradeFrom: r && choice.byGrade ? 'element' : '', asks, basis, mass: a ? a.mass : p.mass, gwp, specific, epd: s ? s.epd : null, epdReason: s ? s.reason : '' });
      };
      const counted = /** @type {any[]} */ ([]); for (const p of posts) { yield; counted.push(countedOf(p)); }
      const rows = composite.once(counted); yield;
      return options.transport ? options.transport(rows) : rows;
    }

    // ---- the person's choices of resource and settlements, kept with the model (analysis/climate-kept) -------------------------
    const { choices, choose, settled, settle } = kept;

    // ---- sums and tables ------------------------------------------------------------------------------------------------
    const round = (v, d = 3) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * Math.pow(10, d)) / Math.pow(10, d) : null);
    const col = (name, type) => ({ name, type, label: t('climate.col.' + name) });
    /** The column of categories, wide enough for the two of the load-bearing parts to be told apart. */
    const catCol = (name) => Object.assign(col(name, 'text'), { width: 300 });
    const categoryLabel = (c) => t('climate.cat.' + c);
    const layerLabel = (n) => (n ? t('climate.layer.' + n) : t('climate.cat.oklar'));
    /** How an element's category was reached: a rule, provisionally, not at all, or by the person. */
    const decision = (r) => t('climate.decision.' + (r.rule === 'person' ? 'person' : r.category === 'oklar' ? 'undecided' : r.uncertain ? 'uncertain' : 'rule'));
    /**
     * Sums per category (Boverket's four, their total, then not included and undecided) or per layer of the building. Provisional
     * categories count where they stand, and `uncertain` says how many of the elements are provisional.
     * With `area` (m²) every group has its figure per square metre of gross floor area, otherwise null; `energy` (climate-declaration
     * `energyOf`) is the building site's, a group of its own (`energi`) in the declaration's sum when the person has entered any.
     * `specificShare` is the part of A1–A3 counted with specific climate data, in per cent.
     * @param {any[]} rows compute @param {'category'|'layer'} by @param {{area?: number|null, energy?: {rows: any[], total: number, counted: number}|null}} [more]
     */
    function summarize(rows, by, more = {}) {
      const groups = by === 'layer' ? LAYERS.map(String).concat(['']) : CATEGORIES;
      const empty = (group, label) => ({ group, label, ids: new Set(), unsure: new Set(), posts: 0, withQuantity: 0, withResource: 0, a1a3: 0, a4: 0, a5: 0, total: 0, specific: 0 });
      const sums = new Map(groups.map((g) => [g, empty(g, by === 'layer' ? layerLabel(Number(g) || null) : categoryLabel(g))]));
      for (const r of rows) {
        const s = sums.get(by === 'layer' ? (r.layer ? String(r.layer) : '') : r.category);
        if (!s) continue;
        s.ids.add(r.id); if (r.uncertain) s.unsure.add(r.id); s.posts++;
        if (r.basis) s.withQuantity++;
        if (r.resource) s.withResource++;
        if (r.gwp) { s.a1a3 += r.gwp.a1a3 || 0; s.a4 += r.gwp.a4 || 0; s.a5 += r.gwp.a5 || 0; s.total += r.gwp.total; if (r.specific) s.specific += r.specific.a1a3; }
      }
      const list = groups.map((g) => sums.get(g));
      if (by !== 'layer') {
        const site = more.energy && more.energy.rows.length ? Object.assign(empty('energi', t('climate.cat.energi')), { a5: more.energy.total, total: more.energy.total }) : null;
        const declared = empty('total', t(site ? 'climate.cat.total.energy' : 'climate.cat.total'));
        for (const s of list.filter((x) => DECLARED.includes(x.group))) {
          s.ids.forEach((id) => declared.ids.add(id)); s.unsure.forEach((id) => declared.unsure.add(id));
          for (const k of ['posts', 'withQuantity', 'withResource', 'a1a3', 'a4', 'a5', 'total', 'specific']) declared[k] += s[k];
        }
        if (site) { declared.a5 += site.a5; declared.total += site.total; list.splice(DECLARED.length, 0, site); }
        list.splice(DECLARED.length + (site ? 1 : 0), 0, declared);
      }
      const base = by === 'layer' ? list.reduce((s, x) => s + x.total, 0) : list.find((x) => x.group === 'total').total;
      return list.map((s) => ({ group: s.group, label: s.label, elements: s.ids.size, uncertain: s.unsure.size, posts: s.posts, withQuantity: s.withQuantity, withResource: s.withResource, a1a3: s.a1a3, a4: s.a4, a5: s.a5, total: s.total,
        share: base > 0 && (by === 'layer' || DECLARED.includes(s.group) || s.group === 'total' || s.group === 'energi') ? s.total / base * 100 : null,
        perArea: more.area && s.group !== 'oklar' && s.group !== 'ingar_inte' ? s.total / more.area : null, specificShare: s.a1a3 > 0 ? s.specific / s.a1a3 * 100 : null }));
    }
    /** The sums as a table. @param {any[]} rows compute @param {'category'|'layer'} by @param {{area?: number|null, energy?: any}} [more] as summarize's */
    function summaryTable(rows, by, more = {}) {
      return {
        columns: [catCol(by === 'layer' ? 'skikt' : 'kategori'), col('totalt', 'number'), col('per_m2', 'number'), col('andel', 'number'), col('a1_a3', 'number'), col('a4', 'number'), col('a5', 'number'), col('andel_specifik', 'number'), col('element', 'integer'), col('osakra', 'integer'), col('poster', 'integer'), col('med_mangd', 'integer'), col('med_resurs', 'integer')],
        // What no post could be counted for is unknown, not nought (the database is not fetched, or no material has a resource).
        rows: summarize(rows, by, more).map((s) => (s.posts && !s.withResource && !s.total ? Object.assign({}, s, { total: null, perArea: null, a1a3: null, a4: null, a5: null }) : s)).map((s) => [s.label, round(s.total, 1), round(s.perArea, 2), round(s.share, 1), round(s.a1a3, 1), round(s.a4, 1), round(s.a5, 1), round(s.specificShare, 1), s.elements, s.uncertain, s.posts, s.withQuantity, s.withResource]),
      };
    }
    const UNIT = { volume: 'm³', area: 'm²', mass: 'kg', length: 'm', get pieces() { return t('impact.unit.st'); } };
    /** The quantity a row is counted with; of a layer with a share the resource's part of the volume (P-2231). @param {any} r */
    const countedOf = (r) => (r.basis ? r[r.basis] * (r.part && r.basis === 'volume' && !(r.specific && r.specific.whole) ? r.part : 1) : null);
    /** How many elements are counted with the file's gross quantity, having no openings (P-1543). @param {any[]} rows compute */
    const solidOf = (rows) => new Set(rows.filter((r) => r.basis && r.sources && r.sources[r.basis] === 'solid').map((r) => r.id)).size;
    /** Where the quantity a post is counted with came from, with its notes. */
    function sourceText(row) {
      const source = row.basis ? (row.sources && row.sources[row.basis]) || 'qto' : 'none';
      return [t('climate.source.' + source)].concat(source === 'extrusion' ? row.notes : row.notes.filter((n) => n === t('climate.source.shares'))).join(', ');
    }
    /** One row per element and material, as the dataset the tool saves. @param {any[]} rows compute */
    function elementTable(rows) {
      return {
        columns: [col('id', 'integer'), col('guid', 'text'), col('typ', 'text'), col('namn', 'text'), col('vaning', 'text'), col('typnamn', 'text'), col('material', 'text'), col('tjocklek_mm', 'number'),
          catCol('kategori'), col('beslut', 'text'), col('skikt', 'text'), col('regel', 'text'), col('mangd', 'number'), col('enhet', 'text'), col('mangdkalla', 'text'), col('resurs', 'text'), col('resurs_id', 'text'), col('val', 'text'),
          col('massa_kg', 'number'), col('a1_a3', 'number'), col('a4', 'number'), col('a5', 'number'), col('totalt', 'number'), col('klimatdata', 'text'), col('epd', 'text'), col('epd_anm', 'text'), col('transport', 'text')],
        rows: rows.map((r) => [r.id, r.guid, r.typ, r.namn, r.vaning, r.typnamn, r.label, r.thickness === null ? null : round(r.thickness * 1000, 1), categoryLabel(r.category), decision(r), layerLabel(r.layer), r.ruleText,
          round(countedOf(r)), r.basis ? UNIT[r.basis] : null, sourceText(r), r.resource ? r.resource.name : null, r.resource ? String(r.resource.id) : null,
          r.resource ? t(r.chosen ? 'climate.choice.chosen' : 'climate.choice.proposal') + (r.gradeFrom ? '; ' + t('climate.br18.grade.from', { list: r.grade }) : '') : null, round(r.mass, 1), r.gwp ? round(r.gwp.a1a3) : null, r.gwp ? round(r.gwp.a4) : null, r.gwp ? round(r.gwp.a5) : null, r.gwp ? round(r.gwp.total) : null,
          r.gwp ? t(r.specific ? 'climate.data.specific' : 'climate.data.generic') : null, r.epd ? r.epd.number || t('climate.epd.unnamed') : null, r.epdReason ? t('climate.epd.why.' + r.epdReason) : r.specific ? r.epd.indicator + (r.specific.a5 ? '; ' + t('climate.epd.waste.used') : '') + (r.specific.whole ? '; ' + t('climate.epd.whole') : '') : null,
          r.gwp && r.gwp.a4 !== null ? t(r.transportReason ? 'climate.transport.why.' + r.transportReason : r.transport ? 'climate.transport.own' : 'climate.data.generic') : null]),
      };
    }
    /** Whether the rules left an element to the person: undecided or provisional, or settled by the person. */
    const toSettle = (el) => el.rule === 'person' || el.category === 'oklar' || el.uncertain;
    /** The elements to settle, once each, with the category they count in now and the rule's reason, and then the surface layers. @param {any[]} elements decide().elements @param {any[]} [posts] decide().posts */
    function settleTable(elements, posts = []) {
      const list = elements.filter(toSettle);
      return { columns: [col('id', 'integer'), col('guid', 'text'), col('typ', 'text'), col('namn', 'text'), col('vaning', 'text'), col('typnamn', 'text'), col('material', 'text'), catCol('kategori'), col('beslut', 'text'), col('regel', 'text')],
        rows: list.map((e) => [e.id, e.guid, e.typ, e.namn, e.vaning, e.typnamn, null, categoryLabel(e.category), decision(e), e.ruleText])
          .concat(posts.filter((p) => p.surface).map((p) => [p.id, p.guid, p.typ, p.namn, p.vaning, p.typnamn, p.label, categoryLabel(p.category), decision(p), p.ruleText])) };
    }
    /**
     * The interior surface layers among the elements' material layers, in groups the person can settle at once: the same class, type,
     * material and rule. @param {any[]} posts decide().posts
     * @returns {Array<{label: string, text: string, sure: boolean, count: number, keys: string[], choice: string}>}
     */
    function surfaceGroups(posts) {
      const by = new Map();
      for (const p of posts) {
        if (!p.surface) continue;
        const key = [p.typ, p.typnamn || '', p.key, p.surface.reason].join('\u0001');
        const g = by.get(key) || { label: [p.label, p.typ, p.typnamn].filter(Boolean).join(' · '), text: p.surface.text, sure: p.surface.sure, count: 0, keys: [], choices: new Set() };
        g.count++; if (p.surface.key) g.keys.push(p.surface.key);
        g.choices.add(p.surface.choice); by.set(key, g);
      }
      return Array.from(by.values()).sort((a, b) => Number(a.sure) - Number(b.sure) || b.count - a.count || a.label.localeCompare(b.label, i18n.locale()))
        .map((g) => ({ label: g.label, text: g.text, sure: g.sure, count: g.count, keys: g.keys, choice: g.choices.size === 1 ? Array.from(g.choices)[0] : '' }));
    }
    /**
     * The elements to settle in groups the person can settle at once: the same class, type and rule. Each group says how many
     * elements it holds, the category they count in now, and the person's common choice ('' when none or mixed).
     * @param {any[]} elements decide().elements @param {Record<string, string>} settledNow
     * @returns {Array<{key: string, label: string, text: string, count: number, guids: string[], category: string, uncertain: boolean, choice: string}>}
     */
    function settleGroups(elements, settledNow) {
      const by = new Map();
      for (const el of elements.filter(toSettle)) {
        const key = [el.typ, el.typnamn || '', el.ruled.text].join('\u0001');
        let g = by.get(key);
        if (!g) { g = { key, label: [el.typ, el.typnamn].filter(Boolean).join(' · '), text: el.ruled.text, count: 0, guids: [], category: el.ruled.category, uncertain: el.ruled.uncertain, choices: new Set() }; by.set(key, g); }
        g.count++;
        if (el.guid) g.guids.push(el.guid);
        g.choices.add((el.guid && settledNow && settledNow[el.guid]) || '');
      }
      return Array.from(by.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, i18n.locale()))
        .map((g) => ({ key: g.key, label: g.label, text: g.text, count: g.count, guids: g.guids, category: g.category, uncertain: g.uncertain, choice: g.choices.size === 1 ? Array.from(g.choices)[0] : '' }));
    }

    // ---- reading a model dataset ----------------------------------------------------------------------------------------
    async function execOn(engine, sql) {
      const res = await engine.exec(sql);
      return res[0] ? res[0].values : [];
    }
    /**
     * The net volume and area on the geometry of the elements whose own quantities or extrusions are before their openings or a
     * clipping (P-1516); only those are meshed. An opening without a form cuts nothing, so its element keeps the note instead.
     * @param {string} id @param {any[][]} rows @param {Map<number, any[]>} qtos @param {Map<number, any>} facts
     * @param {{engine: any, bytes: Uint8Array}|null} from a saved version @returns {Promise<Map<number, {volume: number|null, area: number|null}>>}
     */
    async function netOf(id, rows, qtos, facts, from) {
      const pace = turns.pace(turns.SHORT); const want = /** @type {any[][]} */ ([]); const asked = (/** @type {any[]} */ [eid, , typ]) => {
        const fact = facts.get(eid);
        if (!fact || (fact.hasParts && fact.geometry === 'none') || WHOLE_PRODUCTS.has(classKey(typ)) || !(fact.openings || fact.clipped)) return false;
        const { sources } = quantitiesOf(typ, qtos.get(eid) || [], fact);
        return sources.volume === 'gross' || sources.area === 'gross' || (sources.volume === 'extrusion' && undeducted(fact));
      };
      for (const r of rows) { if (pace.due()) await pace.rest(); if (asked(r)) want.push(r); }
      if (!want.length) return new Map();
      const quantities = await D.ensure(['draw'], () => D.require('analysis/element-quantities'));
      const voids = await quantities.voidsOf(id, from ? from.engine : null);
      const shaped = want.filter(([eid]) => voids.get(Number(eid)) !== false);
      const stats = await quantities.some(id, shaped.map(([eid]) => Number(eid)), { from });
      return new Map(shaped.map(([eid, , typ]) => [eid, { volume: quantities.kindOf(typ, stats.get(Number(eid)), 'volym'), area: quantities.kindOf(typ, stats.get(Number(eid)), 'area') }]));
    }
    /**
     * Everything the tool reads from a model dataset: its elements with class, PredefinedType, IsExternal and LoadBearing (the
     * occurrence's before its type's), the element each belongs to and the one a door or window sits in, and the posts with their
     * quantities. The facts from the original file are read in the IFC reader's worker; a model without its file (geometry from
     * the server) has classes and properties only. An element made of parts is counted in them, or itself (`countedElsewhere`):
     * its `hasParts` says that it is counted in its parts, and `inWhole` that a part is counted with its door or window. Nothing is decided here.
     * An element that stands already, is to be demolished or is temporary (its Status, data/element-standing) is no new material: it has `left` and
     * no post, unless `all` asks for every element (the material inventory, which is made of just those).
     * `wholeProducts: false` counts doors and windows per material (the material inventory); `materialProps` are the materials'
     * own properties from the file (data/ifc-step.climate). `from` reads another version instead (data/model-diff `openOther`).
     * @param {string} id @param {{onProgress?: (share: number) => void, wholeProducts?: boolean, all?: boolean, from?: {engine: any, bytes: Uint8Array|null}|null}} [options]
     * @returns {Promise<{elements: any[], posts: any[], containers: number, hasFile: boolean, materialProps: any[][]}>}
     */
    const gather = (id, options = {}) => (options.from ? gatherNow(id, options) : datasets.whole(id, () => gatherNow(id, options)));
    async function gatherNow(id, options = {}) {
      const engine = options.from ? options.from.engine : (await datasets.ensureOpen(id)).engine;
      const all = await execOn(engine, "select id, guid, typ, namn, vaning, typnamn from data where kategori = 'byggdel' order by id");
      // A proposal of a hole is nothing built, whichever class the schema has for it (P-2379).
      const asked = await D.ensure(['draw'], () => D.require('analysis/element-quantities').provisionsOf(engine)); const rows = all.filter((/** @type {any[]} */ r) => !asked.has(Number(r[0])));
      const props = new Map(); const pace = turns.pace(turns.SHORT);
      for (const [eid, name, value, source] of await execOn(engine, "select id, namn, varde, kalla from _properties where namn in ('LoadBearing', 'IsExternal') and uppsattning like 'Pset%Common'")) {
        if (pace.due()) await pace.rest();
        const p = props.get(eid) || {};
        // The occurrence's value goes before its type's.
        if (p[name] === undefined || (source === 'objekt' && p[name + ':typ'])) { p[name] = bool(value); p[name + ':typ'] = source !== 'objekt'; }
        props.set(eid, p);
      }
      // The strength class of a concrete element, for a material whose name does not say it (P-2246); the occurrence's before its type's.
      const grades = new Map();
      for (const [eid, value, source] of await execOn(engine, "select id, varde, kalla from _properties where namn = 'StrengthClass' and uppsattning = 'Pset_ConcreteElementGeneral'")) {
        if (pace.due()) await pace.rest();
        const grade = traits.statedGrade(value); if (grade && (source === 'objekt' || !grades.has(eid))) grades.set(eid, grade);
      }
      const qtos = new Map();
      for (const [eid, name, value, slag] of await execOn(engine, "select id, namn, varde, slag from _quantities where slag in ('area', 'volym', 'vikt') or (slag = 'langd' and lower(namn) = 'length')")) {
        if (pace.due()) await pace.rest();
        const list = qtos.get(eid) || [];
        list.push([name, value, slag]);
        qtos.set(eid, list);
      }
      const original = options.from ? (options.from.bytes ? { bytes: options.from.bytes } : null) : await model.original(id).catch(() => null);
      const facts = new Map();
      let materialProps = [];
      if (original) {
        const out = await step.climate(original.bytes, { onProgress: options.onProgress });
        for (const f of out.elements) { if (pace.due()) await pace.rest(); facts.set(f[0], { predefined: f[1], typePredefined: f[2], materials: f[3], overall: f[4], volume: f[5], clipped: f[6], geometry: f[7], parent: f[8], hasParts: f[9], openings: f[10], host: f[11] }); }
        materialProps = out.materialProps || [];
      }
      const postOptions = { whole: options.wholeProducts !== false };
      const net = original ? await netOf(id, rows, qtos, facts, options.from ? { engine, bytes: options.from.bytes } : null).catch((err) => { D.log('climate', err); return new Map(); }) : new Map();
      const hosted = new Set(); const status = standing.placed(rows.map(([eid]) => ({ id: eid, parent: facts.has(eid) ? facts.get(eid).parent : null, host: facts.has(eid) ? facts.get(eid).host : null })), await standing.read((sql) => execOn(engine, sql)), hosted);
      const amount = (/** @type {any[]} */ [eid, , typ]) => quantitiesOf(typ, qtos.get(eid), facts.get(eid) || null, net.get(eid)); const has = rows.filter(([eid]) => facts.has(eid));
      const elsewhere = countedElsewhere(has.some(([eid]) => facts.get(eid).hasParts) ? has.map((r) => { const f = facts.get(r[0]); return { id: r[0], cls: r[2], parent: f.parent, hasParts: f.hasParts, body: f.geometry !== 'none', volume: f.hasParts || f.parent !== null ? amount(r).volume : null }; }) : [], { products: postOptions.whole });
      const elements = []; const posts = []; let containers = 0;
      for (let i = 0; i < rows.length; i++) {
        const [eid, guid, typ, namn, vaning, typnamn] = rows[i];
        const fact = facts.get(eid) || null;
        const p = props.get(eid) || {};
        const el = { id: eid, guid, typ, cls: typ, namn, vaning, typnamn, predefined: fact ? predefinedOf(fact.predefined, fact.typePredefined) : null,
          external: p.IsExternal === undefined ? null : p.IsExternal, loadBearing: p.LoadBearing === undefined ? null : p.LoadBearing,
          parent: fact ? fact.parent : null, host: fact ? fact.host : null, hasParts: elsewhere.inParts.has(eid), inWhole: elsewhere.inWhole.has(eid), status: status.get(eid) || '', hosted: hosted.has(eid), left: !options.all && standing.isLeft(status.get(eid)) ? status.get(eid) : '' };
        elements.push(el);
        if (el.hasParts) { if (!el.left) containers++; } else if (!el.left && !el.inWhole) for (const post of postsOf(el, amount(rows[i]), fact ? fact.materials : null, postOptions)) posts.push(Object.assign(post, { id: eid, guid, typ, namn, vaning, typnamn }));
        if (pace.due()) await pace.rest();
      }
      // What each post is used in, for the proposals: its element, or the one it is a part of, and what an outermost layer faces.
      const byId = new Map(elements.map((e) => [e.id, e]));
      for (const p of posts) { if (pace.due()) await pace.rest(); const own = byId.get(p.id); const el = (classKey(own.cls) === 'IFCBUILDINGELEMENTPART' && byId.get(own.parent)) || own; p.uses = traits.usesOf(classKey(el.cls), el.predefined, sideOf(own, p)); p.grade = grades.get(own.id) || (el === own ? '' : grades.get(el.id)) || ''; }
      return { elements, posts, containers, hasFile: !!original, materialProps };
    }

    return { CATEGORIES, DECLARED, LAYERS, RULES, SERVICES, MATERIAL_GROUPS, classify, predefinedOf, bool, externalFromTopology, decide, quantitiesOf, postsOf, materialKey, typeKey, kindsOf, compatible, groupsOf, score, suggest, materialsOf, resolve, amountOf, compute, decideSteps, materialsSteps, computeSteps,
      choices, choose, settled, settle, summarize, summaryTable, solidOf, elementTable, settleTable, settleGroups, surfaceGroups, stepsOf, materialStepsOf, countedElsewhere, gather, round };
  });
})();
