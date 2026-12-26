// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Requirements in a spreadsheet as an IDS (P-1110): each row says a building part, a piece of information and a value in people's words,
 * and is read without any AI and nothing fetched. The part becomes an IFC class by Swedish, English and German words, also as the end of a
 * compound (ytterväggar), and what the word says beside the class becomes a condition where IFC's common set has it (exterior,
 * load-bearing); the information becomes a property of the standard set the class has, a quantity, an attribute, the material or the
 * classification; the value becomes a list, a least, a most, a range, a pattern or one value, in SI units as IDS compares.
 * A sheet with a column for each property is read cell by cell (P-1153), and a part can be narrowed by what its elements are called
 * (P-1150): a kind of room (badrum) by the room's name, and any other part by the words the person chooses. A row is `ok`, `check` where
 * something was guessed or left out (`notes`), or `none` (`why`); only what a person approves is written. The names of sets and
 * properties are those of buildingSMART's templates, taken by IfcOpenShell's own; no text of a standard is here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/requirement-sheet', ['data/bsdd-ids', 'data/standard-words'], (ids, standardWords) => {
    const ROLES = ['element', 'property', 'value', 'unit', 'set'];
    const LIMITS = { rows: 5000, text: 200, words: 7, sample: 200 };
    /** What the columns may be called, in Swedish, English, German, Danish and Norwegian; ß is written ss, as fold leaves it. */
    const NAMES = {
      element: ['byggdel', 'byggnadsdel', 'objekt', 'objekttyp', 'element', 'building element', 'building part', 'component', 'komponent', 'bygningsdel', 'ifc klass', 'ifc class', 'ifcclass', 'entity', 'klass', 'class', 'del', 'bauteil', 'bauteile', 'bauelement', 'gebäudeteil', 'ifc klasse', 'ifc entität', 'klasse', 'komponente'],
      property: ['egenskap', 'uppgift', 'parameter', 'property', 'information', 'attribut', 'attribute', 'krav på', 'egenskab', 'egenskapsnamn', 'property name', 'krav', 'requirement', 'eigenschaft', 'merkmal', 'eigenschaften', 'merkmale', 'eigenschaftsname', 'merkmalsname', 'anforderung', 'anforderungen'],
      value: ['värde', 'kravvärde', 'value', 'required value', 'krav värde', 'gränsvärde', 'tillåtna värden', 'allowed values', 'kravnivå', 'verdi', 'værdi', 'krav', 'requirement', 'wert', 'sollwert', 'geforderter wert', 'anforderungswert', 'grenzwert', 'werte', 'zulässige werte', 'vorgabe', 'anforderung', 'anforderungen'],
      unit: ['enhet', 'unit', 'enhed', 'sort', 'måttenhet', 'einheit', 'masseinheit'], set: ['egenskapsuppsättning', 'property set', 'propertyset', 'pset', 'egenskapsgrupp', 'eigenschaftssatz', 'merkmalsatz', 'merkmalssatz', 'merkmalsgruppe', 'eigenschaftsgruppe'],
    };
    /** Words for the classes; = before one that is only itself, never the end of a compound. */
    const CLASSES = {
      IfcWall: 'vägg|väggar|wall|walls|wand|wände|wänden', IfcCurtainWall: 'glasfasad|glasfasader|glasparti|glaspartier|=curtain wall|=curtain walls|vorhangfassade|vorhangfassaden|glasfassade|glasfassaden|=pfosten riegel fassade|=pfosten riegel fassaden', IfcSlab: 'bjälklag|bottenplatta|bottenplattor|=platta på mark|slab|slabs|decke|decken|bodenplatte|bodenplatten|sohlplatte|fundamentplatte',
      IfcRoof: 'yttertak|=tak|=roof|=roofs|dach|dächer', 'IfcCovering.CEILING': 'innertak|undertak|=ceiling|=ceilings|unterdecke|unterdecken|abhangdecke|abhangdecken|=abgehängte decke|=abgehängte decken', 'IfcCovering.FLOORING': 'golv|golvbeläggning|=flooring|=floor covering|fussboden|fussböden|bodenbelag|bodenbeläge|=boden|=böden', IfcCovering: 'ytskikt|=covering|=coverings|bekleidung|bekleidungen|verkleidung|verkleidungen|belag|beläge',
      IfcDoor: 'dörr|dörrar|=port|=portar|garageport|garageportar|door|doors|tür|türen|=tor|=tore|garagentor|garagentore', IfcWindow: 'fönster|window|windows|fenster|fenstern', IfcBeam: 'balk|balkar|=beam|=beams|balken|träger|unterzug|unterzüge', IfcColumn: 'pelare|=column|=columns|stütze|stützen|säule|säulen|pfeiler', IfcMember: '=stång|=stänger|=member|=members|=stab|=stäbe|=strebe|=streben',
      IfcPlate: 'plåt|plåtar|=plate|=plates|blech|bleche', IfcStair: 'trappa|trappor|=trapp|=stair|=stairs|staircase|treppe|treppen', IfcRamp: 'ramp|ramper|=ramps|rampe|rampen', IfcRailing: 'räcke|räcken|ledstång|ledstänger|=railing|=railings|handrail|handrails|geländer|handlauf|handläufe',
      IfcFooting: 'fundament|grundplatta|grundplattor|=footing|=footings|fundamente', IfcPile: 'påle|pålar|=pile|=piles|pfahl|pfähle', IfcSpace: 'rum|utrymme|utrymmen|=lokal|=lokaler|=space|=spaces|room|rooms|raum|räume|zimmer', IfcBuildingStorey: 'våning|våningar|våningsplan|=storey|=storeys|=story|geschoss|geschosse|stockwerk|stockwerke|=etage|=etagen',
      IfcBuilding: 'byggnad|byggnader|=hus|=building|=buildings|gebäude|=haus|=häuser|=bauwerk', IfcFurniture: 'möbel|möbler|=furniture|mobiliar|möbelstück|möbelstücke', IfcPipeSegment: 'rör|=pipe|=pipes|rohr|rohre|rohrleitung|rohrleitungen', IfcDuctSegment: 'ventilationskanal|ventilationskanaler|=kanal|=kanaler|=duct|=ducts|lüftungskanal|lüftungskanäle|luftkanal|luftkanäle|lüftungsrohr|lüftungsrohre',
      IfcSanitaryTerminal: '=wc|toalett|toaletter|tvättställ|=toilet|=toilets|=washbasin|toilette|toiletten|waschtisch|waschtische|waschbecken', IfcLightFixture: 'armatur|armaturer|=light fixture|=luminaire|=luminaires|leuchte|leuchten', IfcTransportElement: 'hiss|hissar|=elevator|=elevators|=lift|=lifts|aufzug|aufzüge|=fahrstuhl|=fahrstühle', IfcChimney: 'skorsten|skorstenar|=chimney|schornstein|schornsteine', IfcShadingDevice: 'solskydd|=shading device|sonnenschutz|=jalousie|=jalousien',
    };
    /** Kinds of rooms that do not end in rum: spaces with a name of their own, as badrum is. */
    const ROOMS = 'kök|hall|entré|trapphus|trapphall|korridor|förråd|tvättstuga|garderob|klädkammare|kontor|vindfång|balkong|garage|pentry|matsal|kitchen|bathroom|bedroom|corridor|stairwell|storage|office|küche|bad|flur|diele|treppenhaus|windfang|balkon|loggia|halle|büro|abstellkammer|speisekammer|waschküche|garderobe|kantine';
    /** The attributes a part can be narrowed by: what its elements are called. */
    const WHERE = ['LongName', 'Name', 'ObjectType', 'Tag'];
    /** What a word beside the class says, where the class's common set has the property. */
    const SAYS = { IsExternal: ['ytter|utvändig|utvändiga|yttre|exterior|external|aussen|aussenliegend|aussenliegende|aussenliegenden|äussere|äusseren', 'inner|invändig|invändiga|inre|interior|internal|innen|innenliegend|innenliegende|innenliegenden|innere|inneren'], LoadBearing: ['bärande|loadbearing|load bearing|tragend|tragende|tragenden|tragendes|tragender|lasttragend|lasttragende|lasttragenden', 'icke bärande|ej bärande|non loadbearing|non load bearing|non bearing|nichttragend|nichttragende|nichttragenden|nichttragendes|nichttragender|nicht tragend|nicht tragende|nicht tragenden|nicht tragendes|nicht tragender'] };
    /** Kind, words and the classes whose common set (Pset_…Common) has the property, and other sets that have it. */
    const PROPS = {
      FireRating: ['', 'brandklass|brandteknisk klass|brandmotstånd|brandklassning|brandkrav|fire rating|fire resistance|fire class|feuerwiderstandsklasse|feuerwiderstand|feuerwiderstandsdauer|brandschutzklasse|brandschutzanforderung', 'Wall Slab Roof Door Window Beam Column Member Plate Stair Ramp Covering CurtainWall BuildingElementProxy Chimney'],
      AcousticRating: ['', 'ljudklass|ljudreduktion|ljudkrav|luftljudsisolering|ljudisolering|acoustic rating|sound rating|sound reduction|sound insulation|schallschutz|schallschutzklasse|schallschutzanforderung|schalldämmung|luftschalldämmung|schalldämmmass|schalldämm mass|bewertetes schalldämmmass|bewertetes schalldämm mass', 'Wall Slab Roof Door Window Plate Covering CurtainWall'],
      LoadBearing: ['bool', 'bärande|bärande del|lastbärande|load bearing|loadbearing|structural|tragend|lasttragend|tragendes bauteil', 'Wall Slab Beam Column Member Plate Footing Pile BuildingElementProxy Chimney'],
      IsExternal: ['bool', 'utvändig|yttre|extern|ytter|exteriör|is external|external|exterior|aussen|aussenliegend|aussenbauteil', 'Wall Slab Roof Door Window Beam Column Member Plate Stair Ramp Railing Covering CurtainWall Space BuildingElementProxy Chimney ShadingDevice'],
      ThermalTransmittance: ['u', 'u värde|uvärde|värmegenomgångskoefficient|värmegenomgång|u value|uvalue|thermal transmittance|u wert|uwert|wärmedurchgangskoeffizient', 'Wall Slab Roof Door Window Beam Column Member Plate Stair Ramp Covering CurtainWall BuildingElementProxy Chimney ShadingDevice'],
      Combustible: ['bool', 'brännbar|brännbart|combustible|brennbar', 'Wall Slab Covering CurtainWall'],
      SurfaceSpreadOfFlame: ['', 'ytskiktsklass|flamspridning|surface spread of flame|baustoffklasse|brandverhalten|brandverhaltensklasse|flammenausbreitung', 'Wall Slab Covering CurtainWall'],
      Compartmentation: ['bool', 'brandcellsgräns|brandcellsskiljande|compartmentation|fire compartment|brandabschnitt|brandabschnittsbildend|brandabschnittstrennend', 'Wall Slab'],
      FireExit: ['bool', 'nödutgång|utrymningsväg|utrymningsdörr|fire exit|emergency exit|notausgang|fluchttür|fluchtweg|rettungsweg', 'Door Window Stair Ramp TransportElement', 'Pset_SpaceFireSafetyRequirements: Space'],
      HandicapAccessible: ['bool', 'tillgänglig|tillgänglighet|tillgänglighetsanpassad|rullstolsanpassad|accessible|handicap accessible|wheelchair accessible|barrierefrei|barrierefreiheit|rollstuhlgerecht', 'Door Stair Ramp Space'],
      SelfClosing: ['bool', 'självstängande|dörrstängare|self closing|door closer|selbstschliessend|selbstschliessung|türschliesser', 'Door'],
      SmokeStop: ['bool', 'brandgastät|röktät|smoke stop|smoke tight|rauchdicht|rauchschutz', 'Door Window'],
      SecurityRating: ['', 'inbrottsklass|säkerhetsklass|skyddsklass|motståndsklass|inbrottsskydd|security rating|burglar resistance|einbruchhemmung|einbruchschutz|widerstandsklasse|sicherheitsklasse', 'Door Window'],
      WindLoadRating: ['', 'vindlast|vindlastklass|wind load rating|wind load|windlast|windlastklasse|widerstand gegen windlast', 'Door Window'],
      WaterTightnessRating: ['', 'vattentäthet|regntäthet|water tightness|water tightness rating|schlagregendichtheit|wasserdichtheit', 'Door Window'],
      GlazingAreaFraction: ['ratio', 'glasandel|andel glas|glazing area fraction|glazing fraction|glasanteil|glasflächenanteil|verglasungsanteil', 'Door Window'],
      Infiltration: ['flow', 'lufttäthet|luftläckage|infiltration|air leakage|luftdurchlässigkeit|luftdichtheit|fugendurchlässigkeit', 'Door Window'],
      Reference: ['id', 'typbeteckning|littera|typkod|type mark|reference|typbezeichnung|typenbezeichnung|typkennung|typenkennung|typcode', 'Wall Slab Roof Door Window Beam Column Member Plate Stair StairFlight Ramp RampFlight Railing Covering CurtainWall Footing Pile Space Building BuildingStorey BuildingElementProxy Chimney ShadingDevice TransportElement'],
      Status: ['', 'status|skede|byggstatus|status of element|bauzustand|baustatus', 'Wall Slab Roof Door Window Beam Column Member Plate Stair StairFlight Ramp RampFlight Railing Covering CurtainWall Footing Pile BuildingElementProxy Chimney ShadingDevice TransportElement'],
      Finish: ['text', 'ytbehandling|kulör|finish|oberflächenbehandlung|farbton|anstrich', 'Covering'],
      FlammabilityRating: ['', 'antändlighet|flammability rating|entflammbarkeit', 'Covering'],
      Span: ['plen', 'spännvidd|span|spannweite|stützweite', 'Beam Member'],
      Slope: ['angle', 'lutning|slope|neigung|gefälle', 'Beam Column Member RampFlight'],
      PitchAngle: ['angle', 'takfall|pitch angle|pitch|dachneigung|neigungswinkel', 'Slab'],
      NumberOfRiser: ['count', 'antal sättsteg|antal steg|number of risers|number of riser|anzahl steigungen|anzahl der steigungen|anzahl stufen|anzahl der stufen', 'Stair StairFlight'],
      NumberOfTreads: ['count', 'antal plansteg|number of treads|anzahl auftritte|anzahl der auftritte', 'Stair StairFlight'],
      RiserHeight: ['plen', 'steghöjd|sättstegshöjd|riser height|steigungshöhe|stufenhöhe|setzstufenhöhe', 'Stair StairFlight'],
      TreadLength: ['plen', 'stegdjup|plansteg|planstegsdjup|tread length|tread depth|auftritt|auftrittsbreite|auftrittstiefe|stufentiefe', 'Stair StairFlight'],
      RequiredHeadroom: ['plen', 'fri höjd|fri takhöjd|headroom|required headroom|lichte höhe|lichte durchgangshöhe|durchgangshöhe|kopffreiheit', 'Stair Ramp'],
      RequiredSlope: ['angle', 'rampens lutning|required slope|rampenneigung|neigung der rampe', 'Ramp'],
      PubliclyAccessible: ['bool', 'publik|allmänt tillgänglig|publicly accessible|öffentlich zugänglich|öffentlich', 'Space'],
      OccupancyNumber: ['count', 'antal personer|personantal|occupancy|number of people|occupancy number|anzahl personen|anzahl der personen|personenzahl|personenanzahl', '', 'Pset_SpaceOccupancyRequirements: Space'],
      SprinklerProtection: ['bool', 'sprinkler|sprinklat|sprinklerskydd|sprinkler protection|sprinklered|sprinklerschutz|gesprinklert|sprinkleranlage', 'Building BuildingStorey', 'Pset_SpaceFireSafetyRequirements: Space'],
      FloorCovering: ['', 'golvbeläggning|golvmaterial|floor covering|floor finish|bodenbelag|fussbodenbelag', '', 'Pset_SpaceCoveringRequirements: Space'],
      WallCovering: ['', 'väggbeklädnad|väggytskikt|wall covering|wall finish|wandbekleidung|wandbelag', '', 'Pset_SpaceCoveringRequirements: Space'],
      CeilingCovering: ['', 'takbeklädnad|innertaksmaterial|ceiling covering|ceiling finish|deckenbekleidung', '', 'Pset_SpaceCoveringRequirements: Space'],
      StrengthClass: ['', 'hållfasthetsklass|betongklass|strength class|concrete class|festigkeitsklasse|betonfestigkeitsklasse|betongüte', '', 'Pset_ConcreteElementGeneral: *'],
      ExposureClass: ['', 'exponeringsklass|exposure class|expositionsklasse|expositionsklassen', '', 'Pset_ConcreteElementGeneral: *'],
      Manufacturer: ['', 'tillverkare|fabrikat|manufacturer|make|hersteller', '', 'Pset_ManufacturerTypeInformation: *'],
      ModelLabel: ['', 'produktnamn|modell|modellbeteckning|model label|product name|model|produktname|modellbezeichnung|produktbezeichnung', '', 'Pset_ManufacturerTypeInformation: *'],
      ArticleNumber: ['id', 'artikelnummer|artikelnr|art nr|article number|artikel nr|art nummer', '', 'Pset_ManufacturerTypeInformation: *'],
      SerialNumber: ['id', 'serienummer|serial number|seriennummer|serien nr', '', 'Pset_ManufacturerOccurrence: *'],
    };
    /** Quantities by the class: Qto_…BaseQuantities. */
    const QUANTITIES = {
      width: ['bredd|width|breite', 'Door:Width Window:Width RampFlight:Width Footing:Width'],
      thick: ['tjocklek|thickness|dicke|stärke|wanddicke|wandstärke|deckendicke|deckenstärke', 'Wall:Width Slab:Depth Plate:Width Covering:Width'],
      height: ['höjd|height|höhe|raumhöhe', 'Wall:Height Door:Height Window:Height CurtainWall:Height Footing:Height Space:Height Building:Height'],
      length: ['längd|length|länge', 'Wall:Length Slab:Length Beam:Length Column:Length Member:Length StairFlight:Length RampFlight:Length Railing:Length CurtainWall:Length Footing:Length Pile:Length Chimney:Length PipeSegment:Length DuctSegment:Length'],
      area: ['area|yta|nettoarea|net area|fläche|nettofläche|nettogrundfläche|netto grundfläche|nettoraumfläche|netto raumfläche|nrf', 'Wall:NetSideArea Slab:NetArea Roof:NetArea Door:Area Window:Area Plate:NetArea RampFlight:NetArea Covering:NetArea CurtainWall:NetSideArea Space:NetFloorArea Building:NetFloorArea BuildingStorey:NetFloorArea'],
      gross: ['bruttoarea|bta|gross area|gross floor area|bruttofläche|bruttogrundfläche|brutto grundfläche|bgf', 'Wall:GrossSideArea Slab:GrossArea Roof:GrossArea Plate:GrossArea RampFlight:GrossArea Covering:GrossArea CurtainWall:GrossSideArea Space:GrossFloorArea Building:GrossFloorArea BuildingStorey:GrossFloorArea'],
      volume: ['volym|volume|volumen', 'Wall:NetVolume Slab:NetVolume Beam:NetVolume Column:NetVolume Member:NetVolume Plate:NetVolume StairFlight:NetVolume RampFlight:NetVolume Footing:NetVolume Pile:NetVolume Space:NetVolume Building:NetVolume BuildingStorey:NetVolume BuildingElementProxy:NetVolume'],
      weight: ['vikt|massa|weight|mass|gewicht', 'Wall:GrossWeight Slab:GrossWeight Beam:GrossWeight Column:GrossWeight Member:GrossWeight Plate:GrossWeight Footing:GrossWeight Pile:GrossWeight PipeSegment:GrossWeight DuctSegment:GrossWeight SanitaryTerminal:GrossWeight LightFixture:GrossWeight'],
    };
    const QUANTITY_KIND = { width: 'len', thick: 'len', height: 'len', length: 'len', area: 'area', gross: 'area', volume: 'vol', weight: 'mass' };
    /**
     * The quantities in IFC2X3 (P-1152). That release has no Qto_ sets: it names the quantities with the classes (NominalWidth, NetSideArea …) and
     * leaves the set's name to agreements, which programs have settled as BaseQuantities. For the lengths they write the short name as
     * well, so either will do; areas, volumes and weights are named as later. A slab's thickness is its width there.
     */
    const OLD_SET = 'BaseQuantities';
    const OLD_NAMES = { Width: ['NominalWidth', 'Width'], Length: ['NominalLength', 'Length'], Height: ['NominalHeight', 'Height'], Depth: ['NominalWidth', 'Width', 'Depth'] };
    /** A quantity's requirement as IFC2X3 has it; every other as it is. @param {any} q */
    const oldOf = (q) => (q.type === 'property' && /^Qto_/.test(q.set) ? Object.assign({}, q, { set: OLD_SET, names: OLD_NAMES[q.name] || null }) : q);
    const OTHERS = { attribute: { Name: 'namn|name|benämning|bezeichnung|benennung', Description: 'beskrivning|description|beschreibung', ObjectType: 'objekttyp|object type|objektart', Tag: 'märkning|tag|mark|kennzeichnung|kennzeichen' }, material: 'material|materiale|baustoff|werkstoff', classification: 'klassifikation|klassificering|klassifikationskod|classification|classification code|klassifizierung|klassifizierungscode|kostengruppe' };
    /** The data types of the kinds, and their units with the factor to SI. */
    const KINDS = {
      '': { ifc: 'IFCLABEL' }, text: { ifc: 'IFCTEXT' }, id: { ifc: 'IFCIDENTIFIER' }, bool: { ifc: 'IFCBOOLEAN' }, count: { ifc: 'IFCCOUNTMEASURE', units: { '': 1, st: 1, styck: 1, pcs: 1, personer: 1, persons: 1, stück: 1, stk: 1, personen: 1 } }, real: { ifc: '', units: { '': 1 } },
      len: { ifc: 'IFCLENGTHMEASURE', units: { m: 1, mm: 0.001, cm: 0.01, dm: 0.1, km: 1000 } }, plen: { ifc: 'IFCPOSITIVELENGTHMEASURE' }, area: { ifc: 'IFCAREAMEASURE', units: { m2: 1, kvm: 1, qm: 1, cm2: 1e-4, mm2: 1e-6 } }, vol: { ifc: 'IFCVOLUMEMEASURE', units: { m3: 1, kbm: 1, cbm: 1, l: 0.001, dm3: 0.001 } },
      mass: { ifc: 'IFCMASSMEASURE', units: { kg: 1, g: 0.001, t: 1000, ton: 1000 } }, u: { ifc: 'IFCTHERMALTRANSMITTANCEMEASURE', units: { 'w/m2k': 1 } }, flow: { ifc: 'IFCVOLUMETRICFLOWRATEMEASURE', units: { 'm3/s': 1, 'l/s': 0.001, 'm3/h': 1 / 3600 } },
      ratio: { ifc: 'IFCPOSITIVERATIOMEASURE', units: { '': 1, '%': 0.01, procent: 0.01, prozent: 0.01 } }, angle: { ifc: 'IFCPLANEANGLEMEASURE', units: { rad: 1, '°': Math.PI / 180, grader: Math.PI / 180, grad: Math.PI / 180, deg: Math.PI / 180, degrees: Math.PI / 180 } },
    };
    /** @type {any} */ (KINDS.plen).units = KINDS.len.units;
    Object.assign(KINDS, { power: { ifc: 'IFCPOWERMEASURE', units: { w: 1, kw: 1000 } }, pressure: { ifc: 'IFCPRESSUREMEASURE', units: { pa: 1, kpa: 1000, mpa: 1e6 } },
      lux: { ifc: 'IFCILLUMINANCEMEASURE', units: { lux: 1, lx: 1 } }, volt: { ifc: 'IFCELECTRICVOLTAGEMEASURE', units: { v: 1, kv: 1000 } }, amp: { ifc: 'IFCELECTRICCURRENTMEASURE', units: { a: 1, ma: 0.001 } }, hertz: { ifc: 'IFCFREQUENCYMEASURE', units: { hz: 1, khz: 1000 } },
      // IDS compares temperatures in kelvin; `zero` is where the unit begins on that scale.
      temp: { ifc: 'IFCTHERMODYNAMICTEMPERATUREMEASURE', units: { '°c': 1, c: 1, '°': 1, grader: 1, graderc: 1, gradercelsius: 1, grad: 1, gradc: 1, gradcelsius: 1, celsius: 1, degc: 1, degreesc: 1, degreescelsius: 1, k: 1, kelvin: 1 } } });
    const zeroOf = (kind, unit) => (kind === 'temp' && !/^k/.test(unit) ? 273.15 : 0);
    /** The kind of a property by the data type the standard gives it; another measure is a bare number. @param {string} type in upper case @returns {string|null} */
    const kindOfType = (type) => (!type ? null : /^IFC(BOOLEAN|LOGICAL)$/.test(type) ? 'bool' : type === 'IFCINTEGER' ? 'count' : /RATIOMEASURE$/.test(type) ? 'ratio' : type === 'IFCPOSITIVEPLANEANGLEMEASURE' ? 'angle' : type === 'IFCNONNEGATIVELENGTHMEASURE' ? 'plen'
      : Object.keys(KINDS).find((k) => KINDS[k].ifc === type) || (/^IFCREAL$|MEASURE$/.test(type) && type !== 'IFCDESCRIPTIVEMEASURE' ? 'real' : ''));
    /**
     * What IFC2X3's own sets lack of the places above (P-1316), read out of the standard's templates: * for a set that release does not
     * have. No common set had Status yet.
     */
    const OLD_LACKS = { Pset_FootingCommon: '*', Pset_PileCommon: '*', Pset_SpaceCoveringRequirements: '*', Pset_RoofCommon: 'AcousticRating ThermalTransmittance', Pset_BuildingElementProxyCommon: 'FireRating LoadBearing IsExternal ThermalTransmittance',
      Pset_CoveringCommon: 'IsExternal ThermalTransmittance', Pset_SpaceCommon: 'IsExternal', Pset_BeamCommon: 'ThermalTransmittance', Pset_ColumnCommon: 'ThermalTransmittance', Pset_MemberCommon: 'ThermalTransmittance', Pset_StairCommon: 'ThermalTransmittance',
      Pset_RampCommon: 'ThermalTransmittance', Pset_WindowCommon: 'FireExit WindLoadRating WaterTightnessRating', Pset_DoorCommon: 'WindLoadRating WaterTightnessRating', Pset_BuildingCommon: 'Reference', Pset_BuildingStoreyCommon: 'Reference', Pset_ConcreteElementGeneral: 'StrengthClass ExposureClass' };
    /** What IFC2X3 does not have of a place: the set or the property in it, '' when it has both. @param {string} set @param {string} name */
    const oldLack = (set, name) => { const x = OLD_LACKS[set] || ''; return x === '*' ? set : x.split(' ').includes(name) || (name === 'Status' && /^Pset_\w+Common$/.test(set)) ? `${set}.${name}` : ''; };
    /** What a number without a unit is taken to be in, for the kinds whose SI unit people write. */
    const BARE = { area: 'm2', vol: 'm3', mass: 'kg', u: 'w/m2k', temp: '°c', lux: 'lux', volt: 'v', amp: 'a', hertz: 'hz' };
    const FIRE_STEPS = [15, 30, 45, 60, 90, 120, 180, 240];

    const clean = (v) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f\u00a0\u202f\s]+/g, ' ').trim();
    /** A text to look words up by: camel case apart, ß as ss, no brackets, dashes or dots. */
    const fold = (v) => clean(v).replace(/([a-zåäöüß])([A-ZÅÄÖÜ])/g, '$1 $2').toLowerCase().replace(/ß/g, 'ss').replace(/[([].*?[)\]]/g, ' ').replace(/[_\-–.:*"'”]+/g, ' ').replace(/\s+/g, ' ').trim();
    const split = (words) => words.split('|');
    const CLASS_WORDS = new Map(Object.entries(CLASSES).flatMap(([cls, words]) => split(words).map((w) => /** @type {[string, {cls: string, alone: boolean}]} */ ([w.replace('=', ''), { cls, alone: w[0] === '=' }]))));
    const ROOM_WORDS = new Set(split(ROOMS));
    const classWord = (cls) => 'Ifc' + cls;
    /** Every word for a piece of information: a property, a quantity, an attribute, the material, the classification. */
    const INFO = new Map();
    for (const [name, p] of Object.entries(PROPS)) for (const w of split(p[1]).concat(fold(name))) INFO.set(w, { kind: 'property', name });
    for (const [name, p] of Object.entries(QUANTITIES)) for (const w of split(p[0])) INFO.set(w, { kind: 'quantity', name });
    for (const [name, words] of Object.entries(OTHERS.attribute)) for (const w of split(words)) INFO.set(w, { kind: 'attribute', name });
    for (const kind of ['material', 'classification']) for (const w of split(OTHERS[kind])) INFO.set(w, { kind, name: '' });

    // ---- the part --------------------------------------------------------------------------------------------------------
    /** The class a word is, itself or as the end of a compound, with what stands before it. @param {string} word @param {Map<string, string>} extra */
    function classAt(word, extra) {
      const own = CLASS_WORDS.get(word); if (own) return { cls: own.cls, before: '' };
      if (ROOM_WORDS.has(word)) return { cls: 'IfcSpace', before: '', room: word };
      if (extra.has(word)) return { cls: String(extra.get(word)), before: '' };
      let best = null;
      for (const [w, x] of CLASS_WORDS) if (!x.alone && w.length > 2 && word.length > w.length + 1 && word.endsWith(w) && (!best || w.length > best.w.length)) best = { w, cls: x.cls };
      return best ? { cls: best.cls, before: word.slice(0, -best.w.length), room: best.cls === 'IfcSpace' && /^(rum|raum|zimmer)$/.test(best.w) ? word : '' } : null;
    }
    /**
     * The parts a text names. Half a word takes its end from the next (Innen- und Außenwände), and words that are no part belong to the one
     * before them, else to the first after (Innenwände, nichttragend): what they say is used, or told to be left out, never dropped.
     * @param {string} text @param {Map<string, string>} extra @returns {string[]}
     */
    function partsOf(text, extra) {
      const list = clean(text).split(/\s*(?:,|;|\/|&|\+|\s(?:och|samt|and|eller|or|und|sowie|oder|bzw\.?)\s)\s*/i).filter(Boolean); const out = /** @type {string[]} */ ([]); let loose = '';
      const isPart = (/** @type {string} */ x) => { const words = fold(x).split(' ').filter(Boolean); return /\bIfc[A-Za-z]/.test(x) || words.some((w, i) => !!classAt(w, extra) || [2, 3, 4].some((n) => CLASS_WORDS.has(words.slice(i, i + n).join(' ')))); };
      for (let i = list.length - 2; i >= 0; i--) if (/[a-zåäöüß][-–]$/i.test(list[i])) { const word = fold(list[i + 1]).split(' ').find((w) => classAt(w, extra)) || ''; const before = word ? /** @type {any} */ (classAt(word, extra)).before : ''; if (before) list[i] = list[i].slice(0, -1) + word.slice(before.length); }
      for (const x of list) { if (!isPart(x)) { if (out.length) out[out.length - 1] += ' ' + x; else loose += x + ' '; } else { out.push(loose + x); loose = ''; } }
      return out;
    }
    /**
     * The classes a building part's words say, with the conditions they carry and what could not be used.
     * @param {string} text @param {Record<string, any>} tables data/ids-lint.tables @param {Map<string, string>} [extra] more words: folded word to class
     * @returns {Array<{entity: string, name: string, predefined: string, versions: string[], filter: Array<{name: string, value: boolean}>, left: string, where: {attr: string, text: string}|null}>} where: the words its elements' names hold
     */
    function classesOf(text, tables, extra = new Map()) {
      const out = [];
      for (const part of partsOf(text, extra)) {
        const explicit = /\bIfc[A-Za-z]+(?:\.[A-Z_]+)?/.exec(part);
        let cls = ''; let left = ''; let room = ''; const said = fold(part);
        if (explicit) { cls = explicit[0]; left = fold(part.replace(explicit[0], ' ')); } else {
          const words = said.split(' ').filter(Boolean);
          // Two words together first (curtain wall), then the first word that is a class: what follows it is where it stands.
          for (let n = Math.min(4, words.length); n > 0 && !cls; n--) for (let i = 0; i + n <= words.length && !cls; i++) {
            const hit = n > 1 ? (CLASS_WORDS.has(words.slice(i, i + n).join(' ')) ? { cls: /** @type {any} */ (CLASS_WORDS.get(words.slice(i, i + n).join(' '))).cls, before: '' } : null) : classAt(words[i], extra);
            if (hit) { cls = hit.cls; room = /** @type {any} */ (hit).room || ''; left = words.slice(0, i).concat(hit.before && !room ? [hit.before] : [], words.slice(i + n)).join(' '); }
          }
        }
        const got = cls ? ids.ifcClassOf(cls, tables) : null; if (!got || !got.versions.length) continue;
        const table = Object.values(tables).find((x) => x.entities[got.entity]); const name = table ? table.entities[got.entity].n : cls;
        const filter = [];
        for (const [prop, sides] of Object.entries(SAYS)) for (const [i, value] of [[1, false], [0, true]]) {
          const words = split(sides[Number(i)]).sort((a, b) => b.length - a.length).find((w) => (' ' + left + ' ').includes(' ' + w + ' '));
          if (words && split(PROPS[prop][2]).join(' ').split(' ').some((c) => classWord(c) === name)) { filter.push({ name: prop, value: !!value }); left = (' ' + left + ' ').replace(' ' + words + ' ', ' ').trim(); break; }
        }
        out.push({ entity: got.entity, name, predefined: got.predefined, versions: got.versions, filter, left: left.replace(/^(alla|samtliga|all|every|alle|sämtliche|jede|jeder|jedes)$/, ''), where: room ? { attr: 'LongName', text: room } : null });
      }
      return out;
    }

    // ---- the information -------------------------------------------------------------------------------------------------
    /** What a text names, exactly or as a phrase in it. @param {string} text @returns {{kind: string, name: string, sure: boolean}|null} */
    function infoOf(text) {
      const said = fold(text); const own = INFO.get(said); if (own) return Object.assign({ sure: true }, own);
      let best = ''; for (const w of INFO.keys()) if (w.length > 3 && w.length > best.length && (' ' + said + ' ').includes(' ' + w + ' ')) best = w;
      // A no before the word turns it round (nicht brennbar): that is another question, and never guessed.
      if (best && /(?:^| )(?:nicht|kein|keine|ej|icke|inte|not|non|no) $/.test((said + ' ').slice(0, (' ' + said + ' ').indexOf(' ' + best + ' ')))) return null;
      return best ? Object.assign({ sure: false }, INFO.get(best)) : null;
    }
    /**
     * Where a class keeps it: set, name and kind; null when IFC's templates have no place for it.
     * @param {{kind: string, name: string}} info @param {string} cls as IfcWall
     */
    function placeOf(info, cls) {
      const short = cls.replace(/^Ifc/, '');
      if (info.kind === 'quantity') {
        const hit = QUANTITIES[info.name][1].split(' ').find((x) => x.startsWith(short + ':')); if (!hit) return null;
        return { set: short === 'CurtainWall' || short === 'BuildingElementProxy' ? `Qto_${short}Quantities` : `Qto_${short}BaseQuantities`, name: hit.split(':')[1], kind: QUANTITY_KIND[info.name] };
      }
      const p = PROPS[info.name]; if (!p) return null;
      if (p[2].split(' ').includes(short)) return { set: `Pset_${short}Common`, name: info.name, kind: p[0] };
      for (const one of (p[3] || '').split('; ')) { const [set, list] = one.split(': '); if (list && (list === '*' ? /** @type {any} */ (!/^(Space|Building|BuildingStorey|Site)$/.test(short)) : list.split(' ').includes(short))) return { set, name: info.name, kind: p[0] }; }
      return null;
    }
    /** The sets that are buildingSMART's own, by the beginning it keeps for them: a name in one of them is the standard's or wrong. */
    const OWN_SET = /^(Pset|Qto)_/;
    /** A name as the standard writes them; one with another letter or a space is nobody's. */
    const IDENTIFIER = /^[A-Z][A-Za-z0-9_]*$/;
    /** The names in the standard's sets that the app knows. */
    const STANDARD_NAMES = new Set(Object.keys(PROPS).concat(Object.values(QUANTITIES).flatMap((q) => q[1].split(' ').map((x) => x.split(':')[1])), standardWords.names()));
    /**
     * The standard's name for what a word says, when it is a name in this very set (J169): Brandklass in Pset_WallCommon is FireRating.
     * Null when the word is unknown, or the set has no such thing. A part of the text is only a guess (`sure`), and never one in a name.
     * @param {string} text @param {string} set @param {string} cls as IfcWall @returns {{name: string, sure: boolean}|null}
     */
    function nameInSet(text, set, cls) {
      const info = infoOf(text); if (!info || (!info.sure && IDENTIFIER.test(text))) return null;
      const of = /^(?:Pset_(\w+)Common|Qto_(\w+?)(?:Base)?Quantities)$/.exec(set);
      const at = [cls].concat(of ? ['Ifc' + (of[1] || of[2])] : []).map((c) => placeOf(info, c)).find((p) => p && p.set === set);
      return at ? { name: at.name, sure: info.sure } : null;
    }
    /** A set and a name written out: Pset_WallCommon.FireRating, or the name with the set in a column of its own. */
    function written(text, set) {
      const m = /^([A-Za-z][\w-]*)\s*[.:/]\s*(\S.*)$/.exec(clean(text));
      if (set) return { set: clean(set), name: m && m[1] === clean(set) ? m[2] : clean(text) };
      return m && /_/.test(m[1]) ? { set: m[1], name: m[2] } : null;
    }

    // ---- the standard's own sets (P-1149) -------------------------------------------------------------------------------
    /** @type {Record<string, Record<string, Record<string, {types: string[], versions: string[]}>>>} the sets by class, read this session */
    const kept = {};
    /** A class as the standard's sets are asked for. @param {{name: string, predefined: string}} c */
    const standardKey = (c) => c.name + (c.predefined ? '.' + c.predefined : '');
    /**
     * The standard's sets of these classes, read from IfcOpenShell's templates and kept for the session. It starts Python when it is not
     * running, so only the person's action may call it.
     * @param {string[]} keys of standardKey @returns {Promise<typeof kept>}
     */
    async function standard(keys) {
      const missing = Array.from(new Set(keys)).filter((k) => !kept[k]);
      if (missing.length) {
        const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge); const got = await bridge.runIfcClassSets(missing);
        for (const k of missing) kept[k] = got[k] || {};
      }
      return kept;
    }
    /** Forget the sets read this session (the tests). */
    const forget = () => { for (const k of Object.keys(kept)) delete kept[k]; };
    /**
     * The property of the standard that a text names, exactly or by a Swedish or German word for it (data/standard-words), on a class whose sets
     * have been read: the class's common set first. `alts` are the other properties the word can stand for.
     * @param {string} text @param {{name: string, predefined: string}} c @param {string} [set] only in this set
     * @returns {{set: string, name: string, kind: string|null, ifc: string, versions: string[], others: number, alts: string[]}|null}
     */
    function inStandard(text, c, set = '') {
      const sets = kept[standardKey(c)]; if (!sets) return null; const bare = (v) => fold(v).replace(/ /g, '');
      const rank = (s) => (s === `Pset_${c.name.replace(/^Ifc/, '')}Common` ? 0 : /^Pset_/.test(s) ? 1 : 2);
      const at = (said) => (said ? Object.keys(sets).filter((s) => !set || s === set).flatMap((s) => Object.keys(sets[s]).filter((n) => bare(n) === said).map((n) => ({ s, n }))) : []);
      let hits = at(bare(text)); let alts = /** @type {string[]} */ ([]);
      if (!hits.length) {
        const own = INFO.get(fold(text)); const found = standardWords.namesOf(fold(text)).concat(own && own.kind === 'property' ? [own.name] : []).map((n) => at(bare(n))).filter((x) => x.length);
        if (found.length) { hits = found[0]; alts = Array.from(new Set(found.slice(1).map((x) => x[0].n))); }
      }
      if (!hits.length) return null;
      hits.sort((a, b) => rank(a.s) - rank(b.s) || (a.s < b.s ? -1 : 1)); const { s, n } = hits[0]; const p = sets[s][n];
      return { set: s, name: n, kind: kindOfType(p.types[0] || ''), ifc: p.types[0] || '', versions: p.versions, others: rank(s) ? hits.length - 1 : 0, alts };
    }

    // ---- the value -------------------------------------------------------------------------------------------------------
    const YES = /^(ja|yes|true|sant|sann|wahr|j|y|1)$/i; const NO = /^(nej|no|false|falskt|falsk|nein|falsch|unwahr|n|0)$/i;
    const EXISTS = /^(x|krävs|kravs|obligatorisk|finns|anges|valfritt värde|required|mandatory|any|any value|(ska|skall|bör|måste) (anges|finnas|redovisas|vara ifylld|fyllas i)|(shall|must|should) (exist|be (given|stated|specified|filled in))|erforderlich|gefordert|vorhanden|pflicht|pflichtangabe|pflichtfeld|beliebig|beliebiger wert|(ist )?anzugeben|(muss|soll|sollte) (angegeben|ausgefüllt|eingetragen) (sein|werden)|(muss|soll|sollte) vorhanden sein)$/i;
    const NOTHING = /^(ej krav|inget krav|inga krav|no requirement|keine|keine anforderung|keine anforderungen|nicht erforderlich|nicht gefordert|entfällt|n\/a|na|-|–|—)$/i;
    const NUM = '[-−]?\\d+(?: \\d{3})*(?:[.,]\\d+)?';
    const toNumber = (s) => Number(s.replace(/ /g, '').replace('−', '-').replace(',', '.'));
    const LEAST = '(?:≥|>=|=>|minst|minimum|min(?:\\.|\\b)|lägst|at least|no less than|not less than|mindestens|mind(?:\\.|\\b)|wenigstens|nicht weniger als|nicht kleiner als|nicht unter\\b|ab\\b)'; const MOST = '(?:≤|<=|=<|högst|maximalt|maximum|max(?:\\.|\\b)|at most|no more than|up to|upp till|höchstens|maximal|nicht mehr als|nicht gr(?:ö|oe)(?:ß|ss)er als|nicht über\\b|bis zu\\b|bis\\b)';
    const OVER = '(?:>|över|mer än|större än|högre än|more than|greater than|above|over|mehr als|gr(?:ö|oe)(?:ß|ss)er als|höher als|über\\b)'; const UNDER = '(?:<|under|mindre än|lägre än|less than|below|weniger als|kleiner als|niedriger als|unter\\b)';
    const unitKey = (u) => clean(u).toLowerCase().replace(/²/g, '2').replace(/³/g, '3').replace(/[\s()·⋅*^]/g, '').replace(/\.$/, '');

    /**
     * The numbers' points between thousands taken out, as German writes them: 1.250,5 and 1.250.000 are sure. One point before three digits
     * can be either: millimetres have no thousandths, everything else is read as decimals, and a person is asked to look (`point`).
     * @param {string} said @param {string|null} kind @param {string} unitText @param {string[]} notes
     */
    function pointsOf(said, kind, unitText, notes) {
      return said.replace(/(^|[^\d.,])([1-9]\d{0,2}(?:\.\d{3})+)(,\d+)?(?![\d.,]*\d)/g, (all, before, number, decimals) => {
        if (decimals || number.split('.').length > 2) return before + number.replace(/\./g, '') + (decimals || '');
        if (!notes.includes('point')) notes.push('point');
        const lengths = kind === null || kind === 'len' || kind === 'plen'; return before + (lengths && /\bmm\b/i.test(said + ' ' + unitText) ? number.replace('.', '') : number);
      });
    }
    /** The words of a rule taken from a text: its form and what is left. @param {string} said */
    function formOf(said) {
      let m;
      if ((m = new RegExp(`^(?:mellan|between|från|from|zwischen|von)?\\s*(${NUM})\\s*(\\D*?)\\s*(?:–|—|-|till|to|och|and|bis|und|\\.\\.\\.?)\\s*(${NUM})\\s*(\\D*)$`, 'i').exec(said)) && !/^-/.test(m[3])) return { form: 'range', min: m[1], max: m[3], unit: m[4] || m[2] };
      if ((m = new RegExp(`^(${LEAST}|${MOST}|${OVER}|${UNDER})\\s*(.+)$`, 'i').exec(said))) return { form: new RegExp(`^${LEAST}$`, 'i').test(m[1]) ? 'min' : new RegExp(`^${MOST}$`, 'i').test(m[1]) ? 'max' : new RegExp(`^${OVER}$`, 'i').test(m[1]) ? 'over' : 'under', rest: m[2] };
      if ((m = /^(.+?),? (?:eller|or|oder) (mer|högre|större|more|higher|greater|mehr|höher|größer|grösser|mindre|lägre|less|lower|weniger|kleiner|niedriger)$/i.exec(said))) return { form: /^(mer|högre|större|more|higher|greater|mehr|höher|größer|grösser)$/i.test(m[2]) ? 'min' : 'max', rest: m[1] };
      return null;
    }
    /** The values of a list; a comma parts them only before a space, and never the droplet class of a surface (B-s1, d0). @param {string} said */
    function listOf(said) {
      const list = said.replace(/,\s*(?=d[0-2]\b)/g, ',').split(/\s*(?:;|\||\s\/\s|,\s+|\s(?:eller|or|oder|bzw\.?|alt\.?|alternativt|alternativ)\s)\s*/i).map((x) => x.trim()).filter(Boolean);
      return Array.from(new Set(list));
    }
    /**
     * The spellings of one value that people and programs mix (P-1151): letters and a number with or without a space (EI 60, EI60), and a
     * surface class with or without one after its comma (B-s1,d0). IDS compares texts exactly, so the file takes them all.
     * @param {string} v @returns {string[]} the value alone when it has no other spelling
     */
    function spellings(v) {
      const m = /^([A-ZÅÄÖ]{1,4}) ?(\d[^ ]*)$/.exec(v); if (m) return [`${m[1]} ${m[2]}`, m[1] + m[2]];
      const s = /^([A-F][12]?(?:fl|L)?-s[123]), ?(d[0-2])$/.exec(v); return s ? [`${s[1]},${s[2]}`, `${s[1]}, ${s[2]}`] : [v];
    }
    /** The values one spelling each, as the sheet wrote it first. @param {string[]} list */
    const oneEach = (list) => { const seen = new Set(); return list.filter((v) => { const k = spellings(v)[0]; if (seen.has(k)) return false; seen.add(k); return true; }); };
    /** Whole numbers from n and up as a pattern. @param {number} n */
    function fromUp(n) {
      const d = String(n); const out = [d];
      for (let i = d.length - 1; i >= 0; i--) { const c = Number(d[i]); if (c < 9) out.push(d.slice(0, i) + (c === 8 ? '9' : `[${c + 1}-9]`) + '[0-9]'.repeat(d.length - 1 - i)); }
      return out.concat(`[1-9][0-9]{${d.length},}`).join('|');
    }
    /** Whole numbers up to n as a pattern. @param {number} n */
    function upTo(n) {
      const d = String(n); const out = [d]; if (d.length > 1) out.push(d.length > 2 ? `[0-9]{1,${d.length - 1}}` : '[0-9]');
      for (let i = 0; i < d.length; i++) { const c = Number(d[i]); const low = i || d.length === 1 ? 0 : 1; if (c > low) out.push(d.slice(0, i) + (c - 1 === low ? String(low) : `[${low}-${c - 1}]`) + '[0-9]'.repeat(d.length - 1 - i)); }
      return out.join('|');
    }
    /**
     * A least or a most for a property that is text in IFC, as a pattern (P-1150): the first number of the text is what counts (45 dB, Rw 45,
     * R'w 45 dB). Whole numbers only; '' for any other. @param {string} form @param {string} said
     */
    function numberInText(form, said) {
      const m = /^\D*?(\d{1,6})(?![\d.,]|\s*[:\/-]\s*\d)\D*$/.exec(said); if (!m) return '';
      const n = Number(m[1]); if (form === 'under' && !n) return '';
      const [some, more] = form === 'min' ? [fromUp(n), '([.,][0-9]+)?'] : form === 'over' ? [fromUp(n + 1), '([.,][0-9]+)?'] : form === 'max' ? [upTo(n), '([.,]0+)?'] : [upTo(n - 1), '([.,][0-9]+)?'];
      return `[^0-9]*(${some})${more}([^0-9.,].*)?`;
    }
    /** The kind a unit speaks of, for a property the app does not know. @param {string} unit */
    const kindOfUnit = (unit) => Object.keys(KINDS).find((k) => k !== 'plen' && k !== 'count' && k !== 'ratio' && unit && KINDS[k].units && KINDS[k].units[unit] !== undefined) || null;

    /**
     * A value's words as a rule. The numbers are in SI; `unit` is the unit they were read in.
     * @param {string} text @param {string|null} kind one of KINDS, null for a property the app does not know @param {string} [unitText] the unit's own column
     * @returns {{form: string, kind: string, values: string[], min?: number, max?: number, over?: number, under?: number, pattern?: string, said?: {form: string, value: string}, unit: string, notes: string[]}|{why: string}}
     */
    function ruleOf(text, kind, unitText = '') {
      const notes = []; const rule = (o) => Object.assign({ kind: kind || '', values: [], unit: '', notes }, o);
      const said = kind === null || KINDS[kind].units ? pointsOf(clean(text).slice(0, LIMITS.text), kind, unitText, notes) : clean(text).slice(0, LIMITS.text);
      if (NOTHING.test(said)) return { why: 'nothing' };
      if (!said) { notes.push('empty'); return rule({ form: 'exists' }); }
      if (EXISTS.test(said)) return rule({ form: 'exists' });
      if (kind === 'bool' || (kind === null && (YES.test(said) || NO.test(said)) && !/^\d/.test(said))) { kind = 'bool'; return YES.test(said) || NO.test(said) ? rule({ form: 'values', values: [YES.test(said) ? 'true' : 'false'] }) : { why: 'bool' }; }
      const formed = formOf(said); const numeric = kind !== null && !!KINDS[kind].units;
      const first = new RegExp(`^(${NUM})\\s*(\\D*)$`).exec(formed && formed.rest ? formed.rest : said); const unitSaid = unitKey((formed && formed.form === 'range' ? formed.unit : first ? first[2] : '') || unitText);
      if (kind === null) kind = (formed && formed.form === 'range') || first ? kindOfUnit(unitSaid) || (unitSaid ? '' : 'real') : '';
      if (KINDS[kind].units) {
        const units = KINDS[kind].units; let unit = unitSaid; let factor = units[unit];
        /** A number's words in SI, with the unit they carry. */
        const si = (s) => { const v = toNumber(s); return Number((v * factor + zeroOf(kind, unit)).toPrecision(12)); };
        const list = !formed ? listOf(said).map((x) => new RegExp(`^(${NUM})\\s*(\\D*)$`).exec(x)) : [];
        const ratio = kind === 'angle' && /^(?:(?:högst|höchstens|maximal|max\.?|≤|<=)\s*)?1\s*:\s*(\d+(?:[.,]\d+)?)$/i.exec(said);
        if (ratio) { notes.push('slope'); return rule({ form: 'max', max: Number(Math.atan(1 / toNumber(ratio[1])).toPrecision(12)), unit: '1:' + ratio[1] }); }
        if (!formed && !list.every(Boolean)) return { why: numeric ? 'number' : 'value' };
        if (!formed) { const u = unitKey((list.map((x) => /** @type {any} */ (x)[2]).filter(Boolean).pop()) || unitText); unit = u; factor = units[u]; }
        if (factor === undefined && !unit) {
          const numbers = formed ? [formed.min, formed.max, first && first[1]].filter(Boolean).map((x) => toNumber(String(x))) : list.map((x) => toNumber(/** @type {any} */ (x)[1]));
          unit = kind === 'len' || kind === 'plen' ? (Math.max(...numbers) >= 50 ? 'mm' : 'm') : kind === 'angle' ? '°' : BARE[kind] || ''; factor = units[unit]; notes.push('unit');
        }
        if (factor === undefined) return { why: 'unit' };
        if (formed && formed.form !== 'range' && !first) return { why: 'number' };
        const at = (o) => rule(Object.assign({ unit }, o));
        if (formed && formed.form === 'range') { const a = si(String(formed.min)); const b = si(String(formed.max)); return at({ form: 'range', min: Math.min(a, b), max: Math.max(a, b) }); }
        if (formed) return at({ form: formed.form, [formed.form]: si(/** @type {any} */ (first)[1]) });
        return at({ form: 'values', values: list.map((x) => String(si(/** @type {any} */ (x)[1]))) });
      }
      // Text: a pattern, a list, or a class of fire resistance and those above it.
      const starts = /^(?:börjar (?:med|på)|starts? with|begins with|beginnt mit|beginnend mit)\s+["”']?(.+?)["”']?$/i.exec(said); const literal = (x) => x.replace(/[.\\+?()[\]{}|^$*]/g, '\\$&');
      const shaped = /^(?:mönster|pattern|muster|regex):?\s+(.+)$/i.exec(said);
      if (shaped) return rule({ form: 'pattern', pattern: shaped[1].replace(/^\^|\$$/g, '') });
      if (starts) return rule({ form: 'pattern', pattern: literal(starts[1]) + '.*' });
      if (/[*]/.test(said) && !/\s/.test(said)) return rule({ form: 'pattern', pattern: said.split('*').map(literal).join('.*') });
      const fire = formed && formed.rest && /^([A-Z]{1,3})\s?(\d{2,3})(.*)$/.exec(formed.rest);
      if (fire && (formed.form === 'min' || formed.form === 'over') && FIRE_STEPS.includes(Number(fire[2])) && fire[3].length < 8) {
        const gap = formed.rest.slice(fire[1].length).startsWith(' ') ? ' ' : ''; notes.push('steps');
        return rule({ form: 'values', values: FIRE_STEPS.filter((n) => (formed.form === 'min' ? n >= Number(fire[2]) : n > Number(fire[2]))).map((n) => fire[1] + gap + n + fire[3]) });
      }
      const least = formed && formed.rest && kind !== 'id' ? numberInText(formed.form, formed.rest) : '';
      if (least) { notes.push('number'); return rule({ form: 'pattern', pattern: least, said: { form: formed.form, value: formed.rest } }); }
      if (formed) { notes.push('text'); return rule({ form: 'exists' }); }
      const list = listOf(said);
      if (list.some((x) => x.split(' ').length > LIMITS.words)) return { why: 'sentence' };
      return rule({ form: 'values', values: list });
    }

    // ---- the rows --------------------------------------------------------------------------------------------------------
    /**
     * One row read.
     * @param {{element: string, property: string, value: string, unit?: string, set?: string, where?: {attr: string, text: string}|null}} row where: what the person chose to narrow the part by, with no attribute for nothing
     * @param {Record<string, any>} tables @param {{extra?: Map<string, string>, noValue?: boolean, cell?: boolean, memo?: Map<string, any>}} [o]
     *   cell: the value is a cell of a matrix, where a yes to what is no yes or no asks for the information; noValue: the sheet has no column of values, so that the information only has to be there
     */
    function readRow(row, tables, o = {}) {
      const known = o.memo && o.memo.get(row.element); let classes = known || classesOf(row.element, tables, o.extra); if (o.memo && !known) o.memo.set(row.element, classes);
      const chosen = row.where || null; if (chosen) classes = classes.map((c) => Object.assign({}, c, { left: '', where: chosen.attr && clean(chosen.text) ? { attr: chosen.attr, text: clean(chosen.text) } : null }));
      const out = { classes, requires: /** @type {any[]} */ ([]), state: 'none', why: '', notes: /** @type {string[]} */ ([]), left: '', tells: /** @type {Array<{key: string, what: string}>} */ ([]), alts: /** @type {string[]} */ ([]) };
      const no = (why) => { out.why = why; return out; };
      if (!clean(row.element)) return no('noelement');
      if (!out.classes.length) return no('class');
      if (!clean(row.property)) return no('noproperty');
      out.left = out.classes.map((c) => c.left).filter(Boolean).join(', '); if (out.left) out.notes.push('left'); if (!chosen && out.classes.some((c) => c.where)) out.notes.push('room');
      const own = written(row.property, row.set || ''); const info = own ? null : infoOf(row.property);
      /** A property the standard has by that very name goes before a guess, and stands in where the app's own list has no place. */
      const found = out.classes.map((c) => (own ? inStandard(own.name, c, own.set) : info && info.sure && (info.kind !== 'property' || placeOf(info, c.name)) ? null : inStandard(row.property, c)));
      if (!own && !info && !found.every(Boolean)) return no('property');
      if (info && !info.sure && !found.every(Boolean)) out.notes.push('property');
      const tell = (key, what) => { if (!out.tells.some((x) => x.key === key && x.what === what)) out.tells.push({ key, what }); };
      for (const [i, c] of out.classes.entries()) {
        const std = found[i]; let place = null; let type = 'property'; let kind = /** @type {string|null} */ (null);
        if (own) {
          let name = own.name;
          if (std) { name = std.name; if (std.alts.length && !out.notes.includes('word')) { out.notes.push('word'); out.alts = std.alts; } } else if (OWN_SET.test(own.set)) {
            // A word for a property in one of the standard's own sets is written with the standard's name, or not without being told of.
            const at = nameInSet(name, own.set, c.name); const read = (kept[standardKey(c)] || {})[own.set];
            if (at) { name = at.name; if (!at.sure && !out.notes.includes('property')) out.notes.push('property'); } else if (read || !IDENTIFIER.test(name)) return no('setname'); else if (!STANDARD_NAMES.has(name) && !out.notes.includes('setname')) out.notes.push('setname');
          }
          const known = PROPS[name]; kind = known ? known[0] : null; if (/^Qto_/.test(own.set)) { const q = Object.keys(QUANTITIES).find((k) => QUANTITIES[k][1].split(' ').some((x) => x.endsWith(':' + name))); if (q) kind = QUANTITY_KIND[q]; } if (std && std.ifc) kind = std.kind; place = { set: own.set, name };
        } else if (std) { place = std; kind = std.kind; if (std.others && !out.notes.includes('sets')) out.notes.push('sets'); if (std.alts.length && !out.notes.includes('word')) { out.notes.push('word'); out.alts = std.alts; } } else if (info && (info.kind === 'property' || info.kind === 'quantity')) { place = placeOf(info, c.name); if (!place) return no('place'); kind = /** @type {any} */ (place).kind; } else if (info) { type = info.kind; kind = ''; place = { set: '', name: info.name }; }
        const all = o.cell && kind !== 'bool' && /^\D/.test(clean(row.value)); if (all && NO.test(clean(row.value))) return no('nothing');
        const rule = o.noValue || (all && YES.test(clean(row.value))) ? { form: 'exists', kind: kind || '', values: [], unit: '', notes: [] } : ruleOf(row.value, kind, row.unit); if ('why' in rule) return no(rule.why);
        // A property the app does not know and a rule without a value say nothing of its data type.
        out.requires.push({ type, set: /** @type {any} */ (place).set, name: /** @type {any} */ (place).name, rule, typed: kind !== null || rule.form !== 'exists', ifc: std ? std.ifc : '' });
        if (type === 'property' && c.versions.includes('IFC2X3')) {
          const at = /** @type {any} */ (place); const lack = std && !/^Qto_/.test(at.set) ? (std.versions.includes('IFC2X3') ? '' : `${at.set}.${at.name}`) : oldLack(at.set, at.name); if (lack) tell('old', lack);
          if (std && !std.versions.includes('IFC4X3_ADD2') && c.versions.includes('IFC4X3_ADD2')) tell('new', `${at.set}.${at.name}`);
          for (const f of c.filter) { const x = oldLack(`Pset_${c.name.replace(/^Ifc/, '')}Common`, f.name); if (x) tell('old', x); }
        }
        if (type === 'property' && rule.kind === '') { rule.values = oneEach(rule.values); const more = rule.values.flatMap((v) => spellings(v).filter((x) => x !== v)); if (more.length) tell('spelling', more.join('; ')); }
        for (const n of rule.notes) if (!out.notes.includes(n)) out.notes.push(n);
      }
      out.state = out.notes.length ? 'check' : 'ok';
      return out;
    }
    /** A heading's words and the unit in its brackets or after in: U-värde (W/m²K), Breite in mm. @param {string} head @returns {{name: string, unit: string}} */
    function headOf(head) {
      const said = clean(head); const isUnit = (/** @type {string} */ u) => { const k = unitKey(u); return !!k && Object.values(KINDS).some((x) => x.units && x.units[k] !== undefined); };
      const m = [/^(.*?)\s*[([]([^()[\]]*(?:\([^()]*\)[^()[\]]*)?)[)\]]\s*$/, /^(.*\S)\s+(?:in|i)\s+(\S+)$/].map((x) => x.exec(said)).find((x) => x && x[1] && isUnit(x[2]));
      return m ? { name: m[1], unit: m[2] } : { name: said, unit: '' };
    }
    /** The columns that name a property, a quantity or another piece of information. @param {string[]} columns @param {number} element the parts' column @returns {number[]} */
    function matrixOf(columns, element) {
      const known = (name) => !!written(name, '') || !!(infoOf(name) || {}).sure || Object.keys(kept).some((k) => inStandard(name, { name: k.split('.')[0], predefined: k.split('.')[1] || '' }));
      return columns.map((_c, i) => i).filter((i) => i !== element && known(headOf(columns[i]).name));
    }
    /** Which column is which: by its name, else by what its cells say. @param {string[]} columns @param {any[][]} rows @returns {any} -1 for none; -2 for the property when each has a column of its own, `matrix` */
    function guess(columns, rows) {
      const names = columns.map(fold); const out = /** @type {Record<string, number>} */ ({}); const taken = () => Object.values(out);
      const share = (i, test) => { const list = Array.from(new Set(rows.slice(0, LIMITS.sample).map((r) => clean(r[i])).filter(Boolean))); return list.length ? list.filter(test).length / list.length : 0; };
      const says = { element: (x) => /^Ifc[A-Z]/.test(x) || !!x.split(/[ ,]+/).slice(0, 4).find((w) => classAt(fold(w), new Map())), property: (x) => !!written(x, '') || !!infoOf(x) };
      for (const role of ['element', 'property', 'set', 'unit', 'value']) {
        let at = -1; for (const n of NAMES[role]) { at = names.findIndex((x, i) => x === n && !taken().includes(i)); if (at >= 0) break; }
        if (says[role] && (at < 0 || share(at, says[role]) < 0.2)) { let top = 0.34; columns.forEach((_c, i) => { if (taken().includes(i)) return; const v = share(i, says[role]); if (v > top) { top = v; at = i; } }); }
        out[role] = at;
      }
      // Without a column of properties: each may have its own (P-1153). A list of the elements themselves says the same part again and again.
      if (out.property < 0 && out.element >= 0) {
        const matrix = matrixOf(columns, out.element); const parts = rows.slice(0, LIMITS.sample).map((r) => fold(r[out.element])).filter(Boolean);
        // Areas, names and materials alone make a list of quantities, not of requirements.
        const told = matrix.filter((i) => { const name = headOf(columns[i]).name; return !!written(name, '') || (infoOf(name) || {}).kind !== 'quantity' && !['attribute', 'material', 'classification'].includes((infoOf(name) || {}).kind); }); if (told.length > 1 && share(out.element, says.element) >= 0.34 && parts.length && new Set(parts).size >= parts.length * 0.7) return { element: out.element, property: -2, set: -1, unit: -1, value: -1, matrix };
      }
      return out;
    }
    /**
     * The sheet's rows; a row without a part takes the one above, as merged cells and lists leave it.
     * In a matrix every filled cell is a requirement, with its column's heading as the property. `key` tells the requirements apart.
     * @param {any[][]} rows @param {any} at the columns of the roles, and `matrix` @param {Record<string, any>} tables @param {Map<string, string>} [extra] @param {string[]} [columns] the headings, for a matrix
     */
    function read(rows, at, tables, extra, columns = []) {
      const out = []; let above = ''; const memo = new Map();
      rows.slice(0, LIMITS.rows).forEach((r, i) => {
        if (at.matrix) {
          const element = clean(r[at.element]); if (!element) return;
          for (const c of at.matrix) {
            const head = headOf(columns[c]); const texts = { element, property: head.name, value: clean(r[c]), unit: head.unit, set: '' }; if (!texts.value || NOTHING.test(texts.value)) continue;
            const got = readRow(texts, tables, { extra, memo, cell: true }); if (got.why !== 'nothing') out.push(Object.assign({ key: `${i + 1}-${c + 1}`, row: i + 1, texts, carried: false, cell: true, on: got.state === 'ok' }, got));
          }
          return;
        }
        const cell = (role) => (at[role] >= 0 && at[role] !== undefined ? clean(r[at[role]]) : ''); const texts = { element: cell('element'), property: cell('property'), value: cell('value'), unit: cell('unit'), set: cell('set') };
        if (!Object.values(texts).some(Boolean)) return;
        const carried = !texts.element && !!above; if (texts.element) above = texts.element; else texts.element = above;
        // A row with only a part is the heading of those under it.
        if (!texts.property && !texts.value) return;
        const read_ = readRow(texts, tables, { extra, memo, noValue: !(at.value >= 0) }); out.push(Object.assign({ key: String(i + 1), row: i + 1, texts, carried, on: read_.state === 'ok' }, read_));
      });
      return out;
    }

    // ---- the file --------------------------------------------------------------------------------------------------------
    /** One requirement as a facet of IDS. @param {any} q @param {string} [cardinality] */
    function facetOf(q) {
      const r = q.rule; const type = KINDS[r.kind] || KINDS['']; const number = !!type.units;
      const bounds = {}; for (const [k, name] of [['min', 'minInclusive'], ['max', 'maxInclusive'], ['over', 'minExclusive'], ['under', 'maxExclusive']]) if (typeof r[k] === 'number') bounds[name] = r[k];
      const values = q.type === 'property' && r.kind === '' ? r.values.flatMap(spellings) : r.values;
      const p = { name: q.name, names: q.names || null, propertySet: q.set, dataType: r.kind === 'bool' ? 'boolean' : r.kind === 'count' ? 'integer' : number ? 'real' : 'string', ifcType: q.ifc || (q.typed ? type.ifc : ''), unit: '', values, pattern: r.pattern || '', bounds };
      const value = ids.valueOf(p);
      if (q.type === 'attribute') return `<attribute cardinality="required"><name><simpleValue>${q.name}</simpleValue></name>${value}</attribute>`;
      if (q.type === 'material') return `<material cardinality="required">${value}</material>`;
      if (q.type === 'classification') return `<classification cardinality="required">${value}<system><xs:restriction base="xs:string"><xs:pattern value=".+"/></xs:restriction></system></classification>`;
      return ids.propertyFacet(p);
    }
    /**
     * The words a part is narrowed by, as a facet: a text that holds them, in capitals or not. @param {{attr: string, text: string}} w
     */
    const whereFacet = (w) => `<attribute><name><simpleValue>${w.attr}</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value=".*${Array.from(w.text).map((x) => (x.toLowerCase() !== x.toUpperCase() ? `[${x.toUpperCase()}${x.toLowerCase()}]` : /[<>&"]/.test(x) ? '.' : x.replace(/[.\\+?()[\]{}|^$*]/g, '\\$&'))).join('')}.*"/></xs:restriction></value></attribute>`;
    /**
     * The names a class has in each release: IDS compares them exactly, and IFC2X3 and IFC4 keep most walls as IfcWallStandardCase.
     * @param {{entity: string, versions: string[]}} c @param {Record<string, any>} tables @returns {Array<{names: string[], versions: string[]}>}
     */
    function namesOf(c, tables) {
      const all = D.require('data/ids-lint').VERSIONS; const by = new Map();
      for (const v of c.versions) { const more = c.entity + 'STANDARDCASE'; const names = [c.entity].concat(tables[all[v]].entities[more] ? [more] : []); const x = by.get(names.join()) || { names, versions: [] }; x.versions.push(v); by.set(names.join(), x); }
      return Array.from(by.values());
    }
    /**
     * The approved rows as an IDS file: a specification for each part as the sheet words it and each class it is, in two where the class
     * has more names in some releases than in others, or where a quantity stands elsewhere in IFC2X3.
     * @param {any[]} list rows of read @param {Record<string, any>} tables @param {{title: string, date?: string, describe: (rows: number[]) => string}} o describe: the words of where it comes from
     * @returns {{xml: string, specifications: number, requirements: number}} xml is '' without an approved row
     */
    function make(list, tables, o) {
      const specs = new Map();
      for (const x of list) if (x.on && x.state !== 'none') x.classes.forEach((c, i) => {
        const key = [fold(x.texts.element), c.entity, c.predefined, JSON.stringify([c.filter, c.where])].join('|');
        const spec = specs.get(key) || { name: x.classes.length > 1 ? `${x.texts.element}: ${c.name}` : x.texts.element, c, requires: new Map(), rows: new Set() }; specs.set(key, spec);
        spec.requires.set(facetOf(x.requires[i]), x.requires[i]); spec.rows.add(x.row);
      });
      let requirements = 0;
      const parts = Array.from(specs.values()).flatMap((s) => {
        requirements += s.requires.size;
        const filter = s.c.filter.map((f) => ids.propertyFacet({ name: f.name, propertySet: `Pset_${s.c.name.replace(/^Ifc/, '')}Common`, dataType: 'boolean', value: String(f.value) }).replace(/ cardinality="\w+"/, '')); if (s.c.where) filter.unshift(whereFacet(s.c.where));
        const wanted = Array.from(s.requires.values()); const old = 'IFC2X3';
        const groups = namesOf(s.c, tables).flatMap((x) => (wanted.some((q) => oldOf(q) !== q) && x.versions.includes(old) && x.versions.length > 1
          ? [{ names: x.names, versions: [old] }, { names: x.names, versions: x.versions.filter((v) => v !== old) }] : [x]));
        const facets = (x) => (x.versions.includes(old) ? Array.from(new Set(wanted.map((q) => facetOf(oldOf(q))))) : Array.from(s.requires.keys()));
        return groups.map((x) => ids.specification({ name: s.name, description: o.describe(Array.from(s.rows)), versions: x.versions, applies: ids.entityFacet({ entity: x.names, predefined: s.c.predefined }) + filter.join(''), requires: facets(x) }));
      });
      return { xml: parts.length ? ids.file({ title: o.title, date: o.date, specs: parts }) : '', specifications: parts.length, requirements };
    }
    return { ROLES, LIMITS, KINDS, PROPS, WHERE, zeroOf, fold, matrixOf, classesOf, infoOf, placeOf, standard, standardKey, kept, forget, spellings, ruleOf, readRow, guess, read, facetOf, make };
  });
})();
