// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app must know of XPlanGML to change a plan in it (P-2792): where a property stands among the others, what sort of value it
 * has, its unit, whether it may be left out, and which codes each version has. The app's own table, with the names and numbers a file
 * must have to be read by others, for the properties the app writes and those that stand round them; no text of the standard is here
 * (B-405). Read off the published versions 5.0 to 6.1 on 2026-12-25. Versions 4.0 and 4.1 are read, not changed: their form was not at
 * hand. A property the table does not name is never written, and one it does not know in a file is left where it is.
 *
 * One order serves the versions: where a property came or went, the others keep their places. The two exceptions are named in `orderOf`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-names', [], () => {
    const w = (/** @type {string} */ s) => s.split(/\s+/).filter(Boolean);
    /** The versions a plan can be changed in. */
    const VERSIONS = ['5.0', '5.1', '5.2', '5.3', '5.4', '6.0', '6.1'];
    const PLAN = w('name nameBasis fassungsbezeichnung nummer internalId beschreibung kommentar technHerstellDatum genehmigungsDatum untergangsDatum aendert wurdeGeaendertVon aendertPlan wurdeGeaendertVonPlan aendertPlanBereich wurdeGeaendertVonPlanBereich zusammenzeichnung erstellungsMassstab bezugshoehe hoehenbezug technischerPlanersteller raeumlicherGeltungsbereich verfahrensMerkmale hatGenerAttribut externeReferenz texte');
    const LEGAL = w('versionBauNVODatum versionBauNVOText versionBauNVO versionBauGBDatum versionBauGBText versionBauGB versionSonstRechtsgrundlageDatum versionSonstRechtsgrundlageText versionSonstRechtsgrundlage bereich');
    const HEARING = w('fruehzeitigeOeffentlichkeitsbeteiligungsStartDatum fruehzeitigeOeffentlichkeitsbeteiligungsEndDatum fruehzeitigeTraegerbeteiligungsStartDatum fruehzeitigeTraegerbeteiligungsEndDatum auslegungsStartDatum auslegungsEndDatum traegerbeteiligungsStartDatum traegerbeteiligungsEndDatum');
    const TOWN = w('gemeinde planaufstellendeGemeinde plangeber planArt sonstPlanArt');
    const OBJECT = w('uuid text rechtsstand gesetzlicheGrundlage gliederung1 gliederung2 ebene vertikaleLage hatGenerAttribut hoehenangabe externeReferenz gehoertZuBereich wirdDargestelltDurch refBegruendungInhalt startBedingung endeBedingung aufschrift rechtscharakter massstabFaktor skalierung');
    const SHAPE = w('position flaechenschluss flussrichtung nordwinkel');
    const BP = w('refTextInhalt wirdAusgeglichenDurchFlaeche wirdAusgeglichenDurchABE wirdAusgeglichenDurchSPEMassnahme wirdAusgeglichenDurchSPEFlaeche wirdAusgeglichenDurchMassnahme laermkontingent laermkontingentGebiet zusatzkontingent zusatzkontingentFlaeche richtungssektorGrenze immissionsort');
    const LAW = w('vonGenehmigungAusgenommen wirdAusgeglichenDurchFPFlaeche wirdAusgeglichenDurchFPSPE wirdAusgeglichenDurchBPFlaeche wirdAusgeglichenDurchBPABE wirdAusgeglichenDurchBPSPEMassnahme wirdAusgeglichenDurchBPSPEFlaeche wirdAusgeglichenDurchBPMassnahme laermkontingent laermkontingentGebiet zusatzkontingent zusatzkontingentFlaeche richtungssektorGrenze immissionsort');
    const ROOF = w('dachgestaltung DNmin DNmax DN DNZwingend FR dachform detaillierteDachform abweichungText');
    const MEASURE = w('MaxZahlWohnungen MinGRWohneinheit Fmin Fmax Bmin Bmax Tmin Tmax GFZmin GFZmax GFZ GFZ_Ausn GFmin GFmax GF GF_Ausn BMZ BMZ_Ausn BM BM_Ausn GRZmin GRZmax GRZ GRZ_Ausn GRZ_Abw GRmin GRmax GR GR_Ausn GR_Abw Zmin Zmax Zzwingend Z Z_Ausn Z_Staffel Z_Dach ZUmin ZUmax ZUzwingend ZU ZU_Ausn MZspezial wohnnutzungEGStrasse ZWohn GFAntWohnen GFWohnen GFAntGewerbe GFGewerbe VF');
    const USE = w('allgArtDerBaulNutzung besondereArtDerBaulNutzung sondernutzung detaillierteArtDerBaulNutzung detaillierteSondernutzung nutzungText abweichungBauNVO');
    const BUILD = w('bauweise bauweiseText abweichendeBauweise vertikaleDifferenzierung bebauungsArt bebauungVordereGrenze bebauungRueckwaertigeGrenze bebauungSeitlicheGrenze refGebaeudequerschnitt');
    const PURPOSE = w('zweckbestimmung detaillierteZweckbestimmung');
    /** The classes the app writes properties of their own into, after what every object has. */
    const OWN = {
      BP_BaugebietsTeilFlaeche: [].concat(ROOF, MEASURE, USE, BUILD, w('zugunstenVon')),
      BP_UeberbaubareGrundstuecksFlaeche: [].concat(ROOF, MEASURE, BUILD, w('baugrenze baulinie geschossMin geschossMax gebaeudeTyp')),
      BP_GemeinbedarfsFlaeche: [].concat(ROOF, MEASURE, PURPOSE, w('bauweise bauweiseText abweichendeBauweise bebauungsArt traeger zugunstenVon')),
      BP_GruenFlaeche: [].concat(MEASURE, PURPOSE, w('nutzungsform zugunstenVon')),
      BP_StrassenVerkehrsFlaeche: [].concat(MEASURE, w('nutzungsform begrenzungslinie')),
      FP_BebauungsFlaeche: w('GFZ GFZmin GFZmax GFZdurchschnittlich BMZ GRZ allgArtDerBaulNutzung besondereArtDerBaulNutzung sondernutzung sonderNutzung detaillierteArtDerBaulNutzung detaillierteSondernutzung nutzungText abweichungBauNVO'),
    };
    const PLANS = {
      BP_Plan: [].concat(TOWN, w('verfahren rechtsstand status aenderungenBisDatum aufstellungsbeschlussDatum veraenderungssperreBeschlussDatum veraenderungssperreDatum veraenderungssperreEndDatum verlaengerungVeraenderungssperre'), HEARING, w('satzungsbeschlussDatum rechtsverordnungsDatum inkrafttretensDatum ausfertigungsDatum veraenderungssperre staedtebaulicherVertrag erschliessungsVertrag durchfuehrungsVertrag gruenordnungsplan'), LEGAL),
      FP_Plan: [].concat(TOWN, w('sachgebiet verfahren rechtsstand status aufstellungsbeschlussDatum'), HEARING, w('aenderungenBisDatum entwurfsbeschlussDatum planbeschlussDatum wirksamkeitsDatum'), LEGAL),
    };
    const TEXTS = w('schluessel gesetzlicheGrundlage text refText rechtscharakter sonstRechtscharakter gehoertZuPlan gehoertZuBereich gehoertZuObjekt');
    const PART = w('nummer name bedeutung detaillierteBedeutung erstellungsMassstab geltungsbereich refScan refPlangrundlage rasterBasis planinhalt praesentationsobjekt aendertPlan wurdeGeaendertVonPlan aendertPlanBereich wurdeGeaendertVonPlanBereich texte verfahren').concat(LEGAL.filter((x) => x !== 'bereich'), 'gehoertZuPlan');
    const isText = (/** @type {string} */ cls) => /^(XP|BP|FP|SO)_TextAbschnitt$/.test(cls);
    const isPlan = (/** @type {string} */ cls) => /^(BP|FP)_Plan$/.test(cls);
    const isArea = (/** @type {string} */ cls) => /^(BP|FP|SO)_/.test(cls) && !isText(cls) && !/_(Plan|Bereich|EmissionskontingentLaermGebiet)$/.test(cls);
    /** The order of the standard's own properties of a class as far as it is known (GML's own, as gml:boundedBy, stand before them); what is not here comes after. @param {string} cls @param {string} version @returns {string[]} */
    function orderOf(cls, version) {
      const six = version >= '6';
      if (isPlan(cls)) {
        const own = /** @type {string[]} */ (PLANS[/** @type {'BP_Plan'} */ (cls)]);
        // The reasons came first in 6.1. The level of the heights was a detailed plan's own before 6.0, and the ban on changes stood last among the dates.
        const base = version >= '6.1' ? ['begruendungsTexte'].concat(PLAN) : PLAN.filter((x) => six || x !== 'hoehenbezug').concat('begruendungsTexte');
        if (cls !== 'BP_Plan') return base.concat(own);
        return base.concat(six ? own.filter((x) => x !== 'veraenderungssperre').flatMap((x) => (x === 'aufstellungsbeschlussDatum' ? [x, 'veraenderungssperre'] : [x])) : own.flatMap((x) => (x === 'aenderungenBisDatum' ? ['hoehenbezug', x] : [x])));
      }
      if (isText(cls)) return TEXTS;
      if (/^(BP|FP)_Bereich$/.test(cls)) return PART;
      if (!isArea(cls)) return [];
      if (/^SO_/.test(cls)) return OBJECT.concat(six ? w('refTextInhalt sonstRechtscharakter') : w('sonstRechtscharakter refTextInhalt'), LAW, SHAPE);
      const kin = /^FP_/.test(cls) ? (six ? w('refTextInhalt spezifischePraegung vonGenehmigungAusgenommen') : w('spezifischePraegung vonGenehmigungAusgenommen refTextInhalt')).concat(w('wirdAusgeglichenDurchFlaeche wirdAusgeglichenDurchSPE')) : BP;
      return OBJECT.concat(kin, SHAPE, OWN[/** @type {'BP_GruenFlaeche'} */ (cls)] || []);
    }

    /** Codes by version: those of 5.0, then those that came ({code: version}) and those that went. */
    const CODES = {
      kind: [w('1000 2000 3000 4000 9999')],
      zone: [w('1000 1100 1200 1300 1400 1500 1550 1600 1700 1800 2000 2100 3000 4000 9999'), { 1450: '5.4' }],
      special: [w('1000 1100 1200 1300 1400 1500 1600 16000 16001 16002 1700 1800 1900 2000 2100 2200 2300 2400 2500 2600 2700 2800 2900 9999'), { 23000: '5.2', 2720: '5.2', 1650: '6.0', 3000: '6.1' }],
      bauweise: [w('1000 2000 3000')], grenze: [w('1000 2000 3000')],
      houses: [w('1000 2000 3000 4000 5000 6000 7000'), { 8000: '5.2' }, { 8000: '6.0' }],
      roof: [w('1000 2100 2200 3100 3200 3300 3400 3500 3600 3700 3800 3900 4000 5000 9999'), { 3000: '5.2', 4100: '5.2' }],
      bpStatus: [w('1000 2000 2100 2200 2300 2400 3000 4000 4500 5000'), { 50000: '5.3', 50001: '5.3', 2250: '6.0', 45000: '6.0', 45001: '6.0', 1500: '6.1', 2050: '6.1', 2260: '6.1' }],
      fpStatus: [w('1000 2000 2100 2200 2300 2400 3000 4000 5000'), { 50000: '5.3', 50001: '5.3', 2250: '6.0' }],
      bpType: [w('1000 10000 10001 3000 4000 40000 40001 40002 5000 7000 9999'), { 3100: '5.2', 10002: '5.4' }],
      fpType: [w('1000 2000 3000 4000 5000 9999')],
      character: [w('1000 2000 3000 4000 5000 9998'), { 4100: '6.0', 4200: '6.0', 4300: '6.0', 4400: '6.0', 4500: '6.0', 4600: '6.0', 4700: '6.0', 5100: '6.0', 5200: '6.0', 5300: '6.0', 6000: '6.0', 7000: '6.0', 8000: '6.0', 9999: '6.0' }],
      // Another law's objects had three characters more before 6.0.
      soCharacter: [w('1000 1500 1800 2000 3000 4000 5000 9998 9999')],
      from: [w('1000 2000 2500 3000'), { 1100: '5.1', 1200: '5.1', 3500: '5.3', 4000: '6.0' }],
      top: [w('1000 2000 3000 3500 4000 4500 5000 5500 6000'), { 6500: '5.1', 6600: '5.3' }],
      green: [w('1000 10000 10001 10002 10003 1200 12000 1400 14000 14001 14002 14003 14004 14005 14006 14007 1600 16000 16001 1800 18000 2000 2200 22000 22001 2400 24000 24001 24002 24003 24004 24005 24006 2600 9999 99990'), { 2700: '5.4' }, { 14007: '6.0', 24002: '6.0' }],
      public: [w('1000 10000 10001 10002 10003 1200 12000 12001 12002 12003 12004 1400 14000 14001 14002 14003 1600 16000 16001 16002 16003 16004 1800 18000 18001 2000 20000 20001 20002 2200 22000 22001 22002 2400 24000 24001 24002 24003 2600 26000 26001 9999'), { 16005: '5.3' }, { 10003: '6.0', 12004: '6.0', 14003: '6.0', 16004: '6.0', 18001: '6.0', 20002: '6.0', 22002: '6.0', 24003: '6.0', 26001: '6.0' }],
    };
    /** The codes of a list in a version. @param {string} list @param {string} version @returns {string[]} */
    function codesOf(list, version) {
      const [first, came = {}, went = {}] = /** @type {any[]} */ (CODES[/** @type {'kind'} */ (list)] || [[]]);
      return first.concat(Object.keys(came).filter((c) => came[c] <= version)).filter((/** @type {string} */ c) => !went[c] || went[c] > version);
    }
    /**
     * The properties the app writes: sort of value (text, date, number, whole, code), the unit a number is given in, the list of a
     * code, `must` when it may not be left out, `since` and `until` (the version it came in, and the first without it).
     * @type {Record<string, {sort: string, uom?: string, list?: string, must?: boolean, since?: string, until?: string}>}
     */
    const PROPS = {
      gliederung1: { sort: 'text' }, gliederung2: { sort: 'text' }, text: { sort: 'text' }, aufschrift: { sort: 'text', since: '5.1' }, rechtscharakter: { sort: 'code', list: 'character', must: true },
      allgArtDerBaulNutzung: { sort: 'code', list: 'kind' }, besondereArtDerBaulNutzung: { sort: 'code', list: 'zone' }, nutzungText: { sort: 'text', until: '6.0' },
      bauweise: { sort: 'code', list: 'bauweise' }, bauweiseText: { sort: 'text', since: '6.0' }, bebauungsArt: { sort: 'code', list: 'houses' }, bebauungVordereGrenze: { sort: 'code', list: 'grenze' }, bebauungRueckwaertigeGrenze: { sort: 'code', list: 'grenze' }, bebauungSeitlicheGrenze: { sort: 'code', list: 'grenze' },
      MaxZahlWohnungen: { sort: 'whole' }, MinGRWohneinheit: { sort: 'number', uom: 'm2', since: '5.3' }, Z_Staffel: { sort: 'whole' }, Z_Dach: { sort: 'whole' },
      schluessel: { sort: 'text' },
    };
    for (const [k, uom] of [['GRZ', ''], ['GFZ', ''], ['BMZ', ''], ['GR', 'm2'], ['GF', 'm2'], ['BM', 'm3']]) for (const tail of ['', '_Ausn'].concat(/^BM/.test(k) ? [] : ['min', 'max'])) PROPS[k + tail] = uom ? { sort: 'number', uom } : { sort: 'number' };
    for (const k of ['Z', 'ZU']) for (const tail of ['', 'min', 'max', 'zwingend', '_Ausn']) PROPS[k + tail] = { sort: 'whole' };
    for (const [k, uom] of [['Fmin', 'm2'], ['Fmax', 'm2'], ['Bmin', 'm'], ['Bmax', 'm'], ['Tmin', 'm'], ['Tmax', 'm']]) PROPS[k] = { sort: 'number', uom };
    const DATES = w('technHerstellDatum genehmigungsDatum untergangsDatum aufstellungsbeschlussDatum aenderungenBisDatum satzungsbeschlussDatum rechtsverordnungsDatum inkrafttretensDatum ausfertigungsDatum entwurfsbeschlussDatum planbeschlussDatum wirksamkeitsDatum');
    const PLAN_PROPS = Object.assign({ name: { sort: 'text', must: true }, nummer: { sort: 'text' }, beschreibung: { sort: 'text' } }, Object.fromEntries(DATES.map((k) => [k, { sort: 'date' }])));
    /** A property's facts in a class, null when the app does not write it there or the version does not have it. @param {string} cls @param {string} name @param {string} version @returns {any} */
    function propOf(cls, name, version) {
      let p = null;
      if (isPlan(cls)) p = name === 'rechtsstand' ? { sort: 'code', list: cls === 'BP_Plan' ? 'bpStatus' : 'fpStatus' } : name === 'planArt' ? { sort: 'code', list: cls === 'BP_Plan' ? 'bpType' : 'fpType', must: true } : /** @type {any} */ (PLAN_PROPS)[name] || null;
      else if (isText(cls)) p = /^(schluessel|text|rechtscharakter)$/.test(name) ? PROPS[name] : name === 'gesetzlicheGrundlage' ? { sort: 'text' } : null;
      else if (isArea(cls)) p = PROPS[name] || null;
      if (p && p.list === 'character' && /^SO_/.test(cls) && version < '6') p = Object.assign({}, p, { list: 'soCharacter' });
      if (cls === 'BP_GemeinbedarfsFlaeche' && /^(bauweise|bebauungsArt)$/.test(name) && version < '5.2') return null;
      if (!p || (p.since && version < p.since) || (p.until && version >= p.until)) return null;
      return orderOf(cls, version).includes(name) ? p : null;
    }
    /** The properties the app writes in a class of a version, in the standard's order. @param {string} cls @param {string} version @returns {string[]} */
    const writable = (cls, version) => Array.from(new Set(orderOf(cls, version))).filter((n) => propOf(cls, n, version));
    /** Which property of a use holds the codes of what it is for: written as a code of its own before 6.0, and inside an object from it. */
    const PURPOSES = { BP_GruenFlaeche: ['zweckbestimmung', 'green', 'BP_KomplexeZweckbestGruen'], BP_GemeinbedarfsFlaeche: ['zweckbestimmung', 'public', 'BP_KomplexeZweckbestGemeinbedarf'], BP_BaugebietsTeilFlaeche: ['sondernutzung', 'special', 'BP_KomplexeSondernutzung'], FP_BebauungsFlaeche: ['sondernutzung', 'special', 'FP_KomplexeSondernutzung'] };
    /** @param {string} cls @param {string} version @returns {{name: string, list: string, wrap: string}|null} */
    function purposeOf(cls, version) { const p = PURPOSES[/** @type {'BP_GruenFlaeche'} */ (cls)]; return !p ? null : { name: cls === 'FP_BebauungsFlaeche' && version < '6' ? 'sonderNutzung' : p[0], list: p[1], wrap: version >= '6' ? p[2] : '' }; }
    /** Whether a use may name several of them. @param {string} cls @param {string} version */
    const manyPurposes = (cls, version) => (cls === 'BP_BaugebietsTeilFlaeche' ? version >= '5.3' : cls === 'FP_BebauungsFlaeche' ? version >= '5.2' : true);
    /** Whether a class the app knows is not in a version: from 6.0 there is one sort of text for every plan, and no traffic area of the plan's own. @param {string} cls @param {string} version */
    const absent = (cls, version) => (isText(cls) ? (cls === 'XP_TextAbschnitt') !== (version >= '6') : cls === 'BP_StrassenVerkehrsFlaeche' && version >= '6');
    /** The parts of a height (XP_Hoehenangabe), in order. */
    const HEIGHT = w('abweichenderHoehenbezug hoehenbezug abweichenderBezugspunkt bezugspunkt bezugspunktText hMin hMax hZwingend h');

    /** The properties' names in the words of the law and of the standard's own names. */
    const WORDS = { name: 'Name', nummer: 'Nummer', beschreibung: 'Beschreibung', planArt: 'Art des Plans', rechtsstand: 'Rechtsstand', gliederung1: 'Bezeichnung', gliederung2: 'Bezeichnung, zweiter Teil', text: 'Text', aufschrift: 'Aufschrift', rechtscharakter: 'Rechtscharakter',
      allgArtDerBaulNutzung: 'Allgemeine Art der baulichen Nutzung', besondereArtDerBaulNutzung: 'Besondere Art der baulichen Nutzung', nutzungText: 'Nutzung in Worten', zweckbestimmung: 'Zweckbestimmung', sondernutzung: 'Sondernutzung', sonderNutzung: 'Sondernutzung',
      bauweise: 'Bauweise', bauweiseText: 'Abweichende Bauweise in Worten', bebauungsArt: 'Zulässige Häuser', bebauungVordereGrenze: 'Bebauung an der vorderen Grenze', bebauungRueckwaertigeGrenze: 'Bebauung an der rückwärtigen Grenze', bebauungSeitlicheGrenze: 'Bebauung an der seitlichen Grenze',
      MaxZahlWohnungen: 'Höchstzahl der Wohnungen', MinGRWohneinheit: 'Mindestfläche je Wohneinheit', Z_Staffel: 'Zusätzliche Staffelgeschosse', Z_Dach: 'Zusätzliche Dachgeschosse', schluessel: 'Nummer der Festsetzung', gesetzlicheGrundlage: 'Gesetzliche Grundlage', hoehenangabe: 'Höhenangabe', refTextInhalt: 'Textabschnitt', texte: 'Textabschnitt', position: 'Lage', raeumlicherGeltungsbereich: 'Räumlicher Geltungsbereich', geltungsbereich: 'Geltungsbereich', planinhalt: 'Planinhalt',
      Fmin: 'Grundstücksfläche, mindestens', Fmax: 'Grundstücksfläche, höchstens', Bmin: 'Grundstücksbreite, mindestens', Bmax: 'Grundstücksbreite, höchstens', Tmin: 'Grundstückstiefe, mindestens', Tmax: 'Grundstückstiefe, höchstens',
      bezugspunkt: 'Höhe gemessen bis', hoehenbezug: 'Höhe gemessen von', h: 'Höhe, höchstens', hMin: 'Höhe, mindestens', hMax: 'Höhe, höchstens (mit Mindesthöhe)', hZwingend: 'Höhe, zwingend',
      technHerstellDatum: 'Technisch hergestellt am', genehmigungsDatum: 'Genehmigt am', untergangsDatum: 'Untergegangen am', aufstellungsbeschlussDatum: 'Aufstellungsbeschluss am', aenderungenBisDatum: 'Änderungen berücksichtigt bis', satzungsbeschlussDatum: 'Satzungsbeschluss am', rechtsverordnungsDatum: 'Rechtsverordnung vom', inkrafttretensDatum: 'In Kraft getreten am', ausfertigungsDatum: 'Ausgefertigt am', entwurfsbeschlussDatum: 'Entwurfsbeschluss am', planbeschlussDatum: 'Planbeschluss am', wirksamkeitsDatum: 'Wirksam seit' };
    const MEASURES = { GRZ: 'Grundflächenzahl (GRZ)', GFZ: 'Geschossflächenzahl (GFZ)', BMZ: 'Baumassenzahl (BMZ)', GR: 'Grundfläche (GR)', GF: 'Geschossfläche (GF)', BM: 'Baumasse (BM)', ZU: 'Unterirdische Geschosse', Z: 'Vollgeschosse' };
    const TAILS = { '': 'höchstens', min: 'mindestens', max: 'höchstens (mit Mindestmaß)', zwingend: 'zwingend', _Ausn: 'ausnahmsweise' };
    /** A property's name for a person; the standard's own when there is no other. @param {string} name @returns {string} */
    function labelOf(name) { const own = /** @type {any} */ (WORDS)[name]; if (own) return own; const m = /^(GRZ|GFZ|BMZ|GR|GF|BM|ZU|Z)(min|max|zwingend|_Ausn)?$/.exec(name); return m ? `${/** @type {any} */ (MEASURES)[m[1]]}, ${/** @type {any} */ (TAILS)[m[2] || '']}` : name; }
    return { labelOf, VERSIONS, orderOf, codesOf, propOf, writable, purposeOf, manyPurposes, isPlan, isText, isArea, absent, HEIGHT, CODES, PROPS, DATES };
  });
})();
