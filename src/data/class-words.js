// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The IFC class for a thing named in Swedish or German (P-3036): search_ifc_class reads IFC's own English words, and a word in another
 * language is first looked up here. The words are the app's own (the classes' names in the language in use and in Swedish) and those
 * below for the kinds a class has values for (washbasin: IfcSanitaryTerminal WASHHANDBASIN). A joined word is found by its end.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/class-words', ['ui/i18n'], (i18n) => {
    /** The class, with a value of its PredefinedType where the word says one, and the words, = before one that is only itself. @type {[string, string][]} */
    const WORDS = [
      ['IfcSanitaryTerminal WASHHANDBASIN', 'tvättställ handfat waschbecken waschtisch handwaschbecken'], ['IfcSanitaryTerminal TOILETPAN', '=wc toalett toalettstol klosett toilette klosettbecken'], ['IfcSanitaryTerminal URINAL', 'urinoar pissoar urinal'],
      ['IfcSanitaryTerminal SHOWER', 'dusch duschkabin duschplats dusche'], ['IfcSanitaryTerminal BATH', 'badkar badewanne'], ['IfcSanitaryTerminal SINK', 'diskho diskbänk utslagsback spüle spülbecken ausgussbecken'], ['IfcSanitaryTerminal BIDET', 'bidé bidet'],
      ['IfcWall', 'vägg yttervägg innervägg wand mauer'], ['IfcWall PARTITIONING', 'mellanvägg trennwand'], ['IfcCurtainWall', 'glasfasad glasparti vorhangfassade glasfassade'], ['IfcSlab', 'bjälklag decke'], ['IfcSlab BASESLAB', 'bottenplatta grundplatta bodenplatte sohlplatte'],
      ['IfcSlab LANDING', 'vilplan treppenpodest podest'], ['IfcRoof', 'yttertak =tak takkonstruktion =dach'], ['IfcCovering CEILING', 'innertak undertak unterdecke abhangdecke'], ['IfcCovering FLOORING', 'golv golvbeläggning parkett bodenbelag fussboden parkettboden'], ['IfcCovering CLADDING', 'fasadbeklädnad panel fassadenbekleidung verkleidung bekleidung'],
      ['IfcCovering ROOFING', 'takpannor taktäckning dachziegel dachdeckung'], ['IfcCovering INSULATION', 'isolering dämmung wärmedämmung'], ['IfcCovering SKIRTINGBOARD', 'golvlist sockellist sockelleiste fussleiste'], ['IfcCovering MEMBRANE', 'tätskikt duk abdichtung'],
      ['IfcDoor', 'dörr =port garageport tür =tor garagentor'], ['IfcDoor TRAPDOOR', 'taklucka golvlucka bodenluke'], ['IfcWindow', 'fönster fenster'], ['IfcWindow SKYLIGHT', 'takfönster dachfenster oberlicht'],
      ['IfcBeam', 'balk träger unterzug balken'], ['IfcBeam LINTEL', 'överliggare balköverliggare sturz fenstersturz'], ['IfcBeam JOIST', 'golvbjälke bjälke deckenbalken'], ['IfcColumn', 'pelare stütze säule pfeiler'], ['IfcMember', '=stång =stab'], ['IfcMember STUD', '=regel väggregel ständer'], ['IfcMember RAFTER', 'takstolsben högben sparren'], ['IfcMember PURLIN', 'takås =ås pfette'], ['IfcMember POST', 'stolpe pfosten'], ['IfcMember BRACE', 'snedsträva sträva strebe'], ['IfcElementAssembly TRUSS', 'takstol fackverk fachwerkträger dachbinder'],
      ['IfcPlate', 'plåt blech'], ['IfcStair', 'trappa =trapp treppe'], ['IfcStairFlight', 'trapplopp treppenlauf'], ['IfcRamp', 'ramp rampe'], ['IfcRailing HANDRAIL', 'ledstång handledare handlauf'], ['IfcRailing GUARDRAIL', 'räcke skyddsräcke geländer'], ['IfcRailing BALUSTRADE', 'balustrad brüstungsgeländer'],
      ['IfcFooting', 'fundament'], ['IfcFooting STRIP_FOOTING', 'sula kantbalk grundsula streifenfundament'], ['IfcFooting PAD_FOOTING', 'plintfundament =plint einzelfundament'], ['IfcPile', 'påle pfahl'], ['IfcChimney', 'skorsten murstock schornstein kamin'], ['IfcShadingDevice', 'solskydd sonnenschutz'], ['IfcShadingDevice AWNING', 'markis markise'], ['IfcShadingDevice JALOUSIE', 'persienn jalusi jalousie'],
      ['IfcFurniture', 'möbel mobiliar'], ['IfcFurniture CHAIR', '=stol stuhl'], ['IfcFurniture TABLE', '=bord matbord tisch'], ['IfcFurniture DESK', 'skrivbord schreibtisch'], ['IfcFurniture BED', 'säng bett'], ['IfcFurniture FILECABINET', 'arkivskåp aktenschrank'], ['IfcFurniture SHELF', 'hylla regal bokhylla'], ['IfcFurniture SOFA', 'soffa sofa'], ['IfcFurniture', '=skåp köksskåp schrank küchenschrank garderobsskåp'],
      ['IfcSpace', 'rum utrymme raum zimmer'], ['IfcBuildingStorey', 'våning våningsplan geschoss stockwerk'], ['IfcTransportElement ELEVATOR', 'hiss aufzug fahrstuhl'], ['IfcTransportElement ESCALATOR', 'rulltrappa rolltreppe'], ['IfcBuildingElementProxy', 'platshållare'],
      ['IfcPipeSegment', 'rör rohr rohrleitung'], ['IfcPipeFitting', 'rördel rörböj rohrbogen'], ['IfcDuctSegment', 'ventilationskanal =kanal lüftungskanal luftkanal'], ['IfcDuctFitting', 'kanalböj kanaldel'], ['IfcValve', 'ventil'], ['IfcAirTerminal', 'luftdon tilluftsdon frånluftsdon luftauslass'], ['IfcAirTerminal GRILLE', 'ventilationsgaller galler lüftungsgitter'], ['IfcDamper', 'spjäll brandspjäll klappe'], ['IfcDamper FIREDAMPER', 'brandspjäll brandschutzklappe'], ['IfcFan', 'fläkt ventilator'], ['IfcPump', 'pump pumpe'],
      ['IfcUnitaryEquipment AIRHANDLER', 'ventilationsaggregat luftbehandlingsaggregat lüftungsgerät'], ['IfcUnitaryEquipment', 'värmepump wärmepumpe'], ['IfcBoiler', 'värmepanna =panna heizkessel'], ['IfcSpaceHeater RADIATOR', 'radiator heizkörper'], ['IfcSpaceHeater', 'golvvärme fussbodenheizung'], ['IfcTank', 'tank varmvattenberedare warmwasserspeicher'], ['IfcWasteTerminal FLOORTRAP', 'golvbrunn bodenablauf'], ['IfcFireSuppressionTerminal SPRINKLER', 'sprinkler sprinklerhuvud'], ['IfcFireSuppressionTerminal', 'brandpost brandsläckare hydrant feuerlöscher'],
      ['IfcElectricDistributionBoard', 'elcentral elskåp gruppcentral proppskåp fördelningscentral elektroverteiler verteilerschrank sicherungskasten'], ['IfcOutlet', 'eluttag vägguttag uttag steckdose'], ['IfcSwitchingDevice', 'strömbrytare lichtschalter schalter'], ['IfcLightFixture', 'armatur belysning lampa leuchte lampe'], ['IfcCableSegment', '=kabel elkabel'], ['IfcCableCarrierSegment', 'kabelstege kabelränna kabelrinne kabeltrasse'], ['IfcSensor', 'givare sensor fühler'], ['IfcSensor SMOKESENSOR', 'rökdetektor brandvarnare rauchmelder'], ['IfcAlarm', 'larm larmdon'], ['IfcElectricAppliance', 'vitvara hushållsapparat haushaltsgerät'], ['IfcElectricAppliance DISHWASHER', 'diskmaskin geschirrspüler'], ['IfcElectricAppliance WASHINGMACHINE', 'tvättmaskin waschmaschine'], ['IfcElectricAppliance ELECTRICCOOKER', 'spis herd'], ['IfcElectricAppliance REFRIGERATOR', 'kylskåp kühlschrank'], ['IfcElectricAppliance FREEZER', 'frys gefrierschrank'], ['IfcSolarDevice SOLARPANEL', 'solcell solpanel solarmodul'],
      ['IfcReinforcingBar', 'armeringsjärn armering bewehrung bewehrungsstab'], ['IfcReinforcingMesh', 'armeringsnät bewehrungsmatte'], ['IfcMechanicalFastener', 'skruv bult schraube'], ['IfcGeographicElement', 'träd buske häck baum hecke'], ['IfcOpeningElement', 'öppning hål öffnung aussparung'],
    ];
    const fold = (/** @type {any} */ s) => String(s || '').toLocaleLowerCase('sv').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    /** @typedef {{cls: string, kind: string|null, alone: boolean}} Hit */
    const OWN = new Map(WORDS.flatMap(([of, words]) => { const [cls, kind] = of.split(' '); return words.split(' ').map((w) => /** @type {[string, Hit]} */ ([fold(w), { cls, kind: kind || null, alone: w[0] === '=' }])); }));
    const PLACES = ['ai.change.cls.', 'model.name.', 'meshifc.class.'];
    /** The app's own words for the classes in the languages it has loaded. @type {{of: string, map: Map<string, Hit>}|null} */ let app = null;
    function appWords() {
      const codes = i18n.loaded(); const of = codes.join(); if (app && app.of === of) return app.map;
      const map = new Map();
      for (const code of codes) if (code !== 'en') for (const key of i18n.keys(code)) {
        const at = PLACES.find((p) => key.startsWith(p + 'Ifc')); if (!at || !/^Ifc[A-Za-z0-9]+$/.test(key.slice(at.length))) continue;
        const word = fold(i18n.tIn(code, key)); if (word && word.length > 1 && !map.has(word)) map.set(word, { cls: key.slice(at.length), kind: null, alone: false });
      }
      app = { of, map }; return map;
    }
    /** An ending of the plural or the definite form taken away, the likeliest first. @param {string} word @returns {string[]} */
    const forms = (word) => Array.from(new Set([word, ...['orna', 'arna', 'erna', 'ar', 'or', 'er', 'en', 'et', 'na', 'n', 't', 'e', 's', 'r'].filter((x) => word.length > x.length + 2 && word.endsWith(x)).map((x) => word.slice(0, -x.length)), ...(/(or|orna)$/.test(word) ? [word.replace(/(or|orna)$/, 'a')] : []), ...(/n$/.test(word) ? [word.slice(0, -1)] : [])]));
    /**
     * What a thing is in IFC, by a Swedish or German word for it, the likeliest first; none for what is not known here, as English words.
     * @param {string} text @returns {{cls: string, kind: string|null, word: string}[]} word: what it was read by
     */
    function find(text) {
      const whole = fold(text); if (!whole) return [];
      const words = appWords(); const at = (/** @type {string} */ w) => OWN.get(w) || words.get(w) || null; const out = new Map();
      const add = (/** @type {Hit|null} */ hit, /** @type {string} */ word) => { if (hit && !out.has(hit.cls + (hit.kind || ''))) out.set(hit.cls + (hit.kind || ''), { cls: hit.cls, kind: hit.kind, word }); return !!hit; };
      for (const f of forms(whole)) if (add(at(f), f)) return [...out.values()];
      for (const one of whole.split(' ').reverse()) {
        if (one.length < 2 || forms(one).some((f) => add(at(f), f))) continue;
        // The end of a joined word says what the thing is: köksfönster, Kellertür.
        const ends = [...OWN, ...words].filter(([w, x]) => !x.alone && w.length > 2 && forms(one).some((f) => f.length > w.length + 1 && f.endsWith(w))).sort((a, b) => b[0].length - a[0].length); if (ends.length) add(ends[0][1], ends[0][0]);
      }
      return [...out.values()];
    }
    return { find };
  });
})();
