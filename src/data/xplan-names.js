// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app must know of XPlanGML to change a plan in it (P-2792): where a property stands among the others, what sort of value it
 * has, its unit, whether it may be left out, and which codes each version has. The app's own table, with the names and numbers a file
 * must have to be read by others, for the properties the app writes and those that stand round them; no text of the standard is here
 * (B-405). Read off the published versions 5.0 to 6.1 on 2026-12-25, and off 4.0 and 4.1 as their makers keep them on 2026-12-26 (P-2823).
 * A property the table does not name is never written, and one it does not know in a file is left where it is.
 *
 * One order serves the versions from 5.0: where a property came or went, the others keep their places. The two exceptions are named in
 * `orderOf`. Before 5.0 an object and its part of the plan name each other by other properties (`partProp`, `contentProp`), and what an
 * area is for stands in several (`purposeOf`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-names', [], () => {
    const w = (/** @type {string} */ s) => s.split(/\s+/).filter(Boolean);
    /** The versions a plan can be changed in. */
    const VERSIONS = ['4.0', '4.1', '5.0', '5.1', '5.2', '5.3', '5.4', '6.0', '6.1'];
    const PLAN = w('name nameBasis fassungsbezeichnung nummer internalId beschreibung kommentar technHerstellDatum genehmigungsDatum untergangsDatum aendert wurdeGeaendertVon aendertPlan wurdeGeaendertVonPlan aendertPlanBereich wurdeGeaendertVonPlanBereich zusammenzeichnung erstellungsMassstab bezugshoehe hoehenbezug technischerPlanersteller raeumlicherGeltungsbereich verfahrensMerkmale hatGenerAttribut externeReferenz texte');
    const LEGAL = w('versionBauNVODatum versionBauNVOText versionBauNVO versionBauGBDatum versionBauGBText versionBauGB versionSonstRechtsgrundlageDatum versionSonstRechtsgrundlageText versionSonstRechtsgrundlage bereich');
    const HEARING = w('fruehzeitigeOeffentlichkeitsbeteiligungsStartDatum fruehzeitigeOeffentlichkeitsbeteiligungsEndDatum fruehzeitigeTraegerbeteiligungsStartDatum fruehzeitigeTraegerbeteiligungsEndDatum auslegungsStartDatum auslegungsEndDatum traegerbeteiligungsStartDatum traegerbeteiligungsEndDatum');
    const TOWN = w('gemeinde planaufstellendeGemeinde plangeber planArt sonstPlanArt');
    const OBJECT = w('uuid text rechtsstand gesetzlicheGrundlage gliederung1 gliederung2 ebene vertikaleLage hatGenerAttribut hoehenangabe externeReferenz gehoertZuBereich wirdDargestelltDurch refBegruendungInhalt startBedingung endeBedingung aufschrift rechtscharakter massstabFaktor skalierung');
    const SHAPE = w('position flaechenschluss flussrichtung nordwinkel');
    const BP = w('refTextInhalt wirdAusgeglichenDurchFlaeche wirdAusgeglichenDurchABE wirdAusgeglichenDurchSPEMassnahme wirdAusgeglichenDurchSPEFlaeche wirdAusgeglichenDurchMassnahme laermkontingent laermkontingentGebiet zusatzkontingent zusatzkontingentFlaeche richtungssektorGrenze immissionsort');
    const LAW = w('vonGenehmigungAusgenommen wirdAusgeglichenDurchFPFlaeche wirdAusgeglichenDurchFPSPE wirdAusgeglichenDurchBPFlaeche wirdAusgeglichenDurchBPABE wirdAusgeglichenDurchBPSPEMassnahme wirdAusgeglichenDurchBPSPEFlaeche wirdAusgeglichenDurchBPMassnahme laermkontingent laermkontingentGebiet zusatzkontingent zusatzkontingentFlaeche richtungssektorGrenze immissionsort');
    const ROOF = w('dachgestaltung DNmin DNmax DN DNZwingend FR dachform detaillierteDachform abweichungText');
    const MEASURE = w('MaxZahlWohnungen MinGRWohneinheit Fmin Fmax Bmin Bmax Tmin Tmax GFZmin GFZmax GFZ GFZ_Ausn GFmin GFmax GF GF_Ausn BMZmin BMZmax BMZ BMZ_Ausn BMmin BMmax BM BM_Ausn GRZmin GRZmax GRZ GRZ_Ausn GRZ_Abw GRmin GRmax GR GR_Ausn GR_Abw Zmin Zmax Zzwingend Z Z_Ausn Z_Staffel Z_Dach ZUmin ZUmax ZUzwingend ZU ZU_Ausn MZspezial wohnnutzungEGStrasse ZWohn GFAntWohnen GFWohnen GFAntGewerbe GFGewerbe VF');
    const USE = w('allgArtDerBaulNutzung besondereArtDerBaulNutzung sondernutzung detaillierteArtDerBaulNutzung detaillierteSondernutzung nutzungText abweichungBauNVO');
    const BUILD = w('bauweise bauweiseText abweichendeBauweise vertikaleDifferenzierung bebauungsArt bebauungVordereGrenze bebauungRueckwaertigeGrenze bebauungSeitlicheGrenze refGebaeudequerschnitt refGebaedequerschnitt');
    const row = (/** @type {string} */ name) => [1, 2, 3, 4, 5].map((n) => name + n);
    const PURPOSE = [].concat('zweckbestimmung', row('weitereZweckbestimmung'), 'besondereZweckbestimmung', row('weitereBesondZweckbestimmung'), 'detaillierteZweckbestimmung', row('weitereDetailZweckbestimmung'));
    /** The classes the app writes properties of their own into, after what every object has. */
    const OWN = {
      BP_BaugebietsTeilFlaeche: [].concat(ROOF, MEASURE, USE, BUILD, w('zugunstenVon')),
      BP_UeberbaubareGrundstuecksFlaeche: [].concat(ROOF, MEASURE, BUILD, w('baugrenze baulinie geschossMin geschossMax gebaeudeTyp')),
      BP_GemeinbedarfsFlaeche: [].concat(ROOF, MEASURE, PURPOSE, w('bauweise bauweiseText abweichendeBauweise bebauungsArt traeger zugunstenVon')),
      BP_GruenFlaeche: [].concat(MEASURE, PURPOSE, w('nutzungsform zugunstenVon')), FP_Gruen: [].concat(PURPOSE, w('nutzungsform zugunstenVon')),
      FP_Gemeinbedarf: [].concat(PURPOSE, w('traeger zugunstenVon')), BP_WaldFlaeche: [].concat(PURPOSE, w('eigentumsart betreten')), FP_WaldFlaeche: [].concat(PURPOSE, w('eigentumsart betreten')),
      BP_SpielSportanlagenFlaeche: [].concat(MEASURE, PURPOSE, w('zugunstenVon')), FP_SpielSportanlage: [].concat(PURPOSE, w('zugunstenVon')), BP_VerEntsorgung: [].concat(MEASURE, PURPOSE, w('textlicheErgaenzung zugunstenVon')), FP_VerEntsorgung: [].concat(PURPOSE, w('textlicheErgaenzung zugunstenVon')),
      BP_VerkehrsflaecheBesondererZweckbestimmung: [].concat(MEASURE, PURPOSE, w('nutzungsform begrenzungslinie zugunstenVon')), FP_Strassenverkehr: [].concat(PURPOSE, w('nutzungsform zugunstenVon')),
      BP_Landwirtschaft: PURPOSE, BP_LandwirtschaftsFlaeche: PURPOSE, FP_Landwirtschaft: PURPOSE, FP_LandwirtschaftsFlaeche: PURPOSE, BP_GewaesserFlaeche: PURPOSE, FP_Gewaesser: PURPOSE, BP_WasserwirtschaftsFlaeche: PURPOSE, FP_Wasserwirtschaft: PURPOSE,
      BP_StrassenVerkehrsFlaeche: [].concat(MEASURE, w('nutzungsform begrenzungslinie')),
      FP_BebauungsFlaeche: w('GFZ GFZmin GFZmax GFZdurchschnittlich BMZ GRZ allgArtDerBaulNutzung besondereArtDerBaulNutzung sondernutzung sonderNutzung detaillierteArtDerBaulNutzung detaillierteSondernutzung nutzungText abweichungBauNVO'),
    };
    const PLANS = {
      BP_Plan: [].concat(TOWN, w('verfahren rechtsstand status aenderungenBisDatum aufstellungsbeschlussDatum veraenderungssperreBeschlussDatum veraenderungssperreDatum veraenderungssperreEndDatum verlaengerungVeraenderungssperre'), HEARING, w('satzungsbeschlussDatum rechtsverordnungsDatum inkrafttretensDatum ausfertigungsDatum veraenderungssperre staedtebaulicherVertrag erschliessungsVertrag durchfuehrungsVertrag gruenordnungsplan'), LEGAL),
      FP_Plan: [].concat(TOWN, w('sachgebiet verfahren rechtsstand status aufstellungsbeschlussDatum'), HEARING, w('aenderungenBisDatum entwurfsbeschlussDatum planbeschlussDatum wirksamkeitsDatum'), LEGAL),
    };
    const TEXTS = w('schluessel gesetzlicheGrundlage text refText rechtscharakter sonstRechtscharakter gehoertZuPlan gehoertZuBereich gehoertZuObjekt');
    const PART = w('nummer name bedeutung detaillierteBedeutung erstellungsMassstab geltungsbereich refScan refPlangrundlage rasterBasis planinhalt praesentationsobjekt aendertPlan wurdeGeaendertVonPlan aendertPlanBereich wurdeGeaendertVonPlanBereich texte verfahren').concat(LEGAL.filter((x) => x !== 'bereich'), 'gehoertZuPlan');
    // ---- before 5.0 -------------------------------------------------------------------------------------------------------------
    const PLAN4 = w('name nummer internalId beschreibung kommentar technHerstellDatum genehmigungsDatum untergangsDatum aendert wurdeGeaendertVon erstellungsMassstab xPlanGMLVersion bezugshoehe raeumlicherGeltungsbereich verfahrensMerkmale rechtsverbindlich informell hatGenerAttribut refBeschreibung refBegruendung refExternalCodeList refLegende refRechtsplan refPlangrundlage texte begruendungsTexte');
    const PAPERS4 = w('refKoordinatenListe refGrundstuecksverzeichnis refPflanzliste refUmweltbericht refSatzung refGruenordnungsplan refErlaeuterung bereich');
    const PART4 = w('nummer name bedeutung detaillierteBedeutung erstellungsMasstab geltungsbereich nachrichtlich praesentationsobjekt rasterBasis versionBauNVO versionBauNVOText versionBauGB versionBauGBText gehoertZuPlan inhaltBPlan inhaltFPlan rasterAenderung');
    const OBJECT4 = w('uuid text rechtsstand gesetzlicheGrundlage textSchluessel textSchluesselBegruendung gliederung1 gliederung2 ebene rechtsverbindlich informell hatGenerAttribut hoehenangabe gehoertNachrichtlichZuBereich wirdDargestelltDurch refTextInhalt refBegruendungInhalt rechtscharakter');
    const KIN4 = { BP: w('startBedingung endeBedingung wirdAusgeglichenDurchFlaeche wirdAusgeglichenDurchABE wirdAusgeglichenDurchSPEMassnahme wirdAusgeglichenDurchSPEFlaeche wirdAusgeglichenDurchMassnahme gehoertZuBP_Bereich'), FP: w('spezifischePraegung gehoertZuFP_Bereich wirdAusgeglichenDurchFlaeche wirdAusgeglichenDurchSPE'), SO: w('sonstRechtscharakter gehoertZuSO_Bereich') };
    /** What came in 4.1. */
    const NOT40 = ['genehmigungsDatum', 'ausfertigungsDatum', 'sachgebiet', 'refSatzung', 'refGruenordnungsplan', 'refErlaeuterung', 'Z_Staffel', 'Z_Dach', 'geschossMin', 'geschossMax'];
    /** The order of a class before 5.0, as `orderOf` gives it after. @param {string} cls @param {string} version @returns {string[]} */
    function orderBefore(cls, version) {
      const some = (/** @type {string[]} */ list) => (version < '4.1' ? list.filter((x) => !NOT40.includes(x)) : list);
      if (isPlan(cls)) return some(PLAN4.concat((cls === 'BP_Plan' ? orderOf(cls, '5.0') : PLANS.FP_Plan).filter((x) => !PLAN4.includes(x) && !LEGAL.includes(x)), PAPERS4));
      if (isText(cls)) return w('schluessel gesetzlicheGrundlage text refText').concat(cls === 'XP_TextAbschnitt' ? [] : ['rechtscharakter']);
      if (/^(BP|FP)_Bereich$/.test(cls)) return PART4;
      if (!isArea(cls)) return [];
      let own = some(OWN[/** @type {'BP_GruenFlaeche'} */ (cls)] || []);
      if (cls === 'BP_UeberbaubareGrundstuecksFlaeche') own = own.filter((x) => !/^bau(grenze|linie)$/.test(x)).concat('baugrenze', 'baulinie');
      if (cls === 'BP_BaugebietsTeilFlaeche' && version < '4.1') own = own.filter((x) => x !== 'abweichungText').concat('abweichungText');
      if (cls === 'BP_SpielSportanlagenFlaeche' && version < '4.1') own = own.filter((x) => !PURPOSE.includes(x)).concat(PURPOSE);
      // The uses of farming stood in an order of their own.
      if (cls === 'FP_LandwirtschaftsFlaeche') own = [].concat(row('weitereZweckbestimmung').slice(1, 3), 'detaillierteZweckbestimmung', row('weitereDetailZweckbestimmung'), 'zweckbestimmung', 'weitereZweckbestimmung1');
      return OBJECT4.concat(KIN4[/** @type {'BP'} */ (cls.slice(0, 2))], SHAPE, own);
    }
    /** The property by which an object names its part of the plan, and the part the object: another law's objects stood by themselves before 5.0. @param {string} cls the object's @param {string} version */
    const partProp = (cls, version) => (version >= '5' ? 'gehoertZuBereich' : /^SO_/.test(cls) ? 'gehoertNachrichtlichZuBereich' : `gehoertZu${cls.slice(0, 2)}_Bereich`);
    /** @param {string} cls the object's @param {string} version */
    const contentProp = (cls, version) => (version >= '5' ? 'planinhalt' : /^SO_/.test(cls) ? 'nachrichtlich' : `inhalt${cls[0]}Plan`);
    /** Whether a property names an object's part of the plan, in any version. @param {string} name */
    const isPartProp = (name) => /^gehoert(Nachrichtlich)?Zu(BP_|FP_|SO_)?Bereich$/.test(name);
    /** Whether a property of a part names an object in it, in any version. @param {string} name */
    const isContentProp = (name) => /^(planinhalt|nachrichtlich|inhalt[BF]Plan)$/.test(name);
    /** The class of a text of a plan: one for all plans before 4.1 and from 6.0. @param {string} plan BP_Plan or FP_Plan @param {string} version */
    const textClass = (plan, version) => (version >= '6' || version < '4.1' ? 'XP' : plan.slice(0, 2)) + '_TextAbschnitt';

    const isText = (/** @type {string} */ cls) => /^(XP|BP|FP|SO)_TextAbschnitt$/.test(cls);
    const isPlan = (/** @type {string} */ cls) => /^(BP|FP)_Plan$/.test(cls);
    const isArea = (/** @type {string} */ cls) => /^(BP|FP|SO)_/.test(cls) && !isText(cls) && !/_(Plan|Bereich|EmissionskontingentLaermGebiet)$/.test(cls);
    /** The order of the standard's own properties of a class as far as it is known (GML's own, as gml:boundedBy, stand before them); what is not here comes after. @param {string} cls @param {string} version @returns {string[]} */
    function orderOf(cls, version) {
      if (version < '5') return orderBefore(cls, version); const six = version >= '6';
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

    /** Codes by version: those of 5.0, then those that came ({code: version}) and those that went; what was only before 5.0 went then, and LATE says what was not yet there in 4.0 and 4.1. */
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
    Object.assign(CODES, {
      wood: [w('1000 1200 1400 1600 1800 9999'), { 10000: '5.2', 16000: '5.2', 16001: '5.2', 16002: '5.2', 16003: '5.2', 16004: '5.2', 1700: '5.2', 1900: '5.2' }],
      farm: [w('1000 1100 1200 1300 1400 1500 1600 1700 9999')], sport: [w('1000 2000 3000 9999')],
      supply: [w('1000 10000 10001 10002 10003 10004 10005 10006 10007 10008 10009 10010 100010 1200 12000 12001 12002 12003 12004 12005 1300 13000 13001 13002 13003 1400 14000 14001 14002 1600 16000 16001 16002 16003 16004 16005 1800 18000 18001 18002 18003 18004 18005 18006 2000 20000 20001 2200 22000 22001 22002 22003 2400 24000 24001 24002 24003 24004 24005 2600 26000 26001 26002 2800 28000 28001 28002 28003 28004 3000 9999 99990'), { 100011: '5.3', 100012: '5.3', 100013: '5.3' }, { 10010: '5.0', 28000: '5.0', 28001: '5.0', 28002: '5.0', 28003: '5.0', 28004: '5.0', 18005: '6.0' }],
      road: [w('1000 1200 1400 14000 14001 14002 14003 14004 14005 14006 14007 14008 14009 14010 14011 140010 140011 1600 16000 16001 9999'), { 1300: '5.2', 140012: '5.1', 140013: '5.1', 16002: '5.1', 3000: '5.1', 3100: '5.1', 3200: '5.1', 3300: '5.1', 3400: '5.1', 3500: '5.1' }, { 14010: '5.0', 14011: '5.0' }],
      traffic: [w('1000 1100 1200 1300 1400 1500 1550 1580 1600 1700 1800 2000 2100 2200 2300 2400 9999'), { 1560: '5.1', 2500: '5.1', 2600: '5.1', 3000: '5.1', 3100: '5.1', 3200: '5.1', 3300: '5.1', 3400: '5.1', 3500: '5.1' }],
      water: [w('1000 1100 1200 9999'), { 10000: '5.2' }], flood: [w('1000 1100 1200 1300 1400 9999'), { 1500: '5.2' }],
    });
    /** @type {Record<string, Record<string, string>>} */
    const LATE = { zone: { 1550: '5.0' }, fpType: { 5000: '4.1' }, character: { 2000: '5.0', 9998: '5.0' }, soCharacter: { 1000: '5.0', 1500: '5.0', 1800: '5.0', 2000: '5.0', 9998: '5.0' }, supply: { 100010: '5.0', 18006: '5.0', 2800: '4.1', 3000: '4.1', 28000: '4.1', 28001: '4.1', 28002: '4.1', 28003: '4.1', 28004: '4.1' }, road: { 140010: '5.0', 140011: '5.0', 16000: '5.0', 16001: '5.0' }, flood: { 1400: '5.0' } };
    /** The codes of a list in a version. @param {string} list @param {string} version @returns {string[]} */
    function codesOf(list, version) {
      const [all, came = {}, went = {}] = /** @type {any[]} */ (CODES[/** @type {'kind'} */ (list)] || [[]]); const late = LATE[list] || {}; const first = all.filter((/** @type {string} */ c) => !late[c] || late[c] <= version);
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
      if (cls === 'BP_UeberbaubareGrundstuecksFlaeche' && /^(bauweise|bebauung.*)$/.test(name) && version < '5') return null;
      // Before 5.0 a file could leave out what every later one must say.
      if (p && p.must && version < '5' && (isArea(cls) || name === 'name' || (cls === 'FP_Plan' && name === 'planArt'))) p = Object.assign({}, p, { must: false });
      if (!p || (p.since && version < p.since) || (p.until && version >= p.until)) return null;
      return orderOf(cls, version).includes(name) ? p : null;
    }
    /** The properties the app writes in a class of a version, in the standard's order. @param {string} cls @param {string} version @returns {string[]} */
    const writable = (cls, version) => Array.from(new Set(orderOf(cls, version))).filter((n) => propOf(cls, n, version));
    /** What the uses are for: {class: [list, how many further ones it had places for before 4.1, the version it could be for several from]}. */
    const USES = { BP_GruenFlaeche: ['green', 4], FP_Gruen: ['green', 5], BP_GemeinbedarfsFlaeche: ['public', 4], FP_Gemeinbedarf: ['public', 5], BP_WaldFlaeche: ['wood', 2], FP_WaldFlaeche: ['wood', 2], BP_Landwirtschaft: ['farm', 3], BP_LandwirtschaftsFlaeche: ['farm', 0], FP_Landwirtschaft: ['farm', 0], FP_LandwirtschaftsFlaeche: ['farm', 3], BP_SpielSportanlagenFlaeche: ['sport', 1], FP_SpielSportanlage: ['sport', 1], BP_VerEntsorgung: ['supply', 3], FP_VerEntsorgung: ['supply', 3],
      BP_VerkehrsflaecheBesondererZweckbestimmung: ['traffic', 0, '5.2'], FP_Strassenverkehr: ['road', 0, '5.2'], BP_GewaesserFlaeche: ['water', 0, '9'], FP_Gewaesser: ['water', 0, '9'], BP_WasserwirtschaftsFlaeche: ['flood', 0, '9'], FP_Wasserwirtschaft: ['flood', 0, '9'], BP_BaugebietsTeilFlaeche: ['special', 0, '5.3'], FP_BebauungsFlaeche: ['special', 0, '5.2'] };
    const WRAPS = { green: 'KomplexeZweckbestGruen', public: 'KomplexeZweckbestGemeinbedarf', wood: 'KomplexeZweckbestWald', farm: 'KomplexeZweckbestLandwirtschaft', sport: 'KomplexeZweckbestSpielSportanlage', supply: 'KomplexeZweckbestVerEntsorgung', special: 'KomplexeSondernutzung' };
    /**
     * Which property of a use holds the codes of what it is for: written as a code of its own before 6.0, and inside an object from it
     * (`wrap`). Before 5.0 the finer codes, of five figures, stood in a property of their own, and in 4.0 each further code in one with a
     * number; `all` names every property that may hold one. @param {string} cls @param {string} version @returns {{name: string, list: string, wrap: string, all: string[]}|null}
     */
    function purposeOf(cls, version) {
      const p = /** @type {any[]} */ (USES[/** @type {'FP_Gruen'} */ (cls)]); if (!p || absent(cls, version)) return null; const special = p[0] === 'special'; const name = !special ? 'zweckbestimmung' : cls === 'FP_BebauungsFlaeche' && version < '6' ? 'sonderNutzung' : 'sondernutzung';
      const all = version >= '5' || special ? [name] : [name].concat(row('weitereZweckbestimmung').slice(0, p[1]), /^(green|public|supply|road)$/.test(p[0]) ? ['besondereZweckbestimmung'].concat(row('weitereBesondZweckbestimmung').slice(0, p[1])) : []); const wrap = version >= '6' ? /** @type {any} */ (WRAPS)[p[0]] : '';
      return { name, list: p[0], wrap: wrap ? cls.slice(0, 3) + wrap : '', all };
    }
    /** The property each code is written in: [name, code], in the order of the codes; null when there is no room for them all. @param {string} cls @param {string} version @param {string[]} codes @returns {Array<[string, string]>|null} */
    function purposeProps(cls, version, codes) {
      const p = /** @type {any} */ (purposeOf(cls, version)); const count = { main: 0, fine: 0 }; const out = /** @type {Array<[string, string]>} */ ([]);
      for (const c of codes) { const fine = p.all.includes('besondereZweckbestimmung') && c.length > 4; const n = count[fine ? 'fine' : 'main']++; if (n && !manyPurposes(cls, version)) return null; const base = fine ? 'besondereZweckbestimmung' : p.name; const name = version >= '4.1' || !n ? base : (fine ? 'weitereBesondZweckbestimmung' : 'weitereZweckbestimmung') + n; if (!p.all.includes(name)) return null; out.push([name, c]); }
      return out;
    }
    /** Whether a use may name several of them. @param {string} cls @param {string} version */
    const manyPurposes = (cls, version) => { const p = /** @type {any[]} */ (USES[/** @type {'FP_Gruen'} */ (cls)]); return !!p && version >= String(p[2] || '4') && (version >= '4.1' || p[1] > 0); };
    /** The classes that went with 6.0, and the two that came in 5.1. */
    const WENT = w('BP_StrassenVerkehrsFlaeche BP_VerkehrsflaecheBesondererZweckbestimmung FP_Strassenverkehr BP_GewaesserFlaeche FP_Gewaesser BP_WasserwirtschaftsFlaeche FP_Wasserwirtschaft BP_Landwirtschaft FP_LandwirtschaftsFlaeche');
    /** Whether a class the app knows is not in a version. @param {string} cls @param {string} version */
    const absent = (cls, version) => (isText(cls) ? (cls === 'XP_TextAbschnitt' ? version >= '5' && version < '6' : version >= '6' || version < '4.1') : WENT.includes(cls) ? version >= '6' : /^(BP_LandwirtschaftsFlaeche|FP_Landwirtschaft)$/.test(cls) && version < '5.1');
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
    return { labelOf, VERSIONS, orderOf, codesOf, propOf, writable, purposeOf, purposeProps, manyPurposes, partProp, contentProp, isPartProp, isContentProp, textClass, isPlan, isText, isArea, absent, HEIGHT, CODES, PROPS, DATES };
  });
})();
