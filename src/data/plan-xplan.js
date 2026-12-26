// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German *Bebauungsplan* in the exchange standard XPlanung (XPlanGML 4.0 to 6.0), read into the same plan rows as the Swedish and
 * the Nordic ones (data/plan, P-2732): the plan with its status and dates, the *Baugebiete* and the other areas as uses, and one row
 * per *Festsetzung* that has a value of its own (GRZ, GFZ, Vollgeschosse, heights, Bauweise, roofs), so that each can be searched and
 * later held against a building. The headings are those of the Planzeichenverordnung's annex, the short names those of BauNVO § 1
 * and of the annex, and the wordings the app's own in German, as the other countries' plans have their own language.
 *
 * What the standard tells apart is kept apart:
 * - the codes for *Rechtscharakter* changed in 6.0: 3000 was a *Hinweis* and 5000 a *Kennzeichnung*, which are 6000 and 7000 now;
 * - only a *Festsetzung* binds: what is *nachrichtlich übernommen*, a *Kennzeichnung* or a *Hinweis* is an administrative row under its
 *   own heading, and so is everything a file does not say the character of when it comes from other law (SO_ classes);
 * - a height's system: 1000 is NHN in DHHN92 and 1200 is DHHN2016 from 6.0; before it neither says which, and the app does not guess;
 * - a height without a *Bezugspunkt* bounds where the area applies and is no highest height of a building.
 *
 * The codes' meanings are read in the standard's own JSON schemas (versions 5.4 and 6.0) at the coordinating office's project. A code
 * that is not known here is shown as its number. Pure: `read(got, version)` takes what io/importers/gml gives.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-xplan', ['data/geo'], (geo) => {
    /** The namespace of every version, with the version in it. */
    const NS = /www\.xplanung\.de\/xplangml\/(\d+)\/(\d+)/;
    /** The plans of the standard that are not read as plans: Regionalplan, Landschaftsplan and other law's. */
    const OTHER = /<(?:[\w.-]+:)?(RP|LP|SO)_Plan[\s>]/;
    /** Whether a file's head is an XPlanGML that this reader may read (another kind of plan is left to the GML reader). @param {string} head */
    const sniff = (head) => { const t = String(head || ''); return NS.test(t) && !(OTHER.test(t) && !/<(?:[\w.-]+:)?(BP|FP)_Plan[\s>]/.test(t)); };
    /** @param {string} head @returns {number} 6 for 6.0, 5.4 for 5.4, 0 when it is not said */
    const versionOf = (head) => { const m = NS.exec(String(head || '')); return m ? Number(m[1] + '.' + m[2]) : 0; };
    /** The properties that hold objects whose parts belong together, which the GML reader is asked to keep so. */
    const OBJECTS = ['hoehenangabe', 'dachgestaltung', 'gemeinde', 'externeReferenz', 'refScan'];

    // ---- the headings (Planzeichenverordnung, annex) --------------------------------------------------------------------
    const H = {
      art: 'Art der baulichen Nutzung', mass: 'Maß der baulichen Nutzung', bau: 'Bauweise, Baulinien, Baugrenzen',
      gemein: 'Flächen für den Gemeinbedarf, Flächen für Sport- und Spielanlagen', verkehr: 'Verkehrsflächen',
      ver: 'Flächen für Versorgungsanlagen, Abfallentsorgung und Abwasserbeseitigung', gruen: 'Grünflächen',
      wasser: 'Wasserflächen und Flächen für die Wasserwirtschaft', boden: 'Flächen für Aufschüttungen und Abgrabungen',
      land: 'Flächen für die Landwirtschaft und Wald', natur: 'Schutz, Pflege und Entwicklung von Natur und Landschaft',
      denkmal: 'Stadterhaltung und Denkmalschutz', sonst: 'Sonstige Planzeichen', gestaltung: 'Gestaltung (örtliche Bauvorschriften)', text: 'Textliche Festsetzungen',
    };
    const HEIGHTS = 'Höhe baulicher Anlagen';
    /** Rechtscharakter by the version's codes: 'fest' binds as the plan's own, the others under their heading. */
    const CHARACTER = {
      old: { 1000: 'fest', 2000: 'Nachrichtliche Übernahmen', 3000: 'Hinweise', 4000: 'Vermerke', 5000: 'Kennzeichnungen' },
      new: { 1000: 'fest', 2000: 'Nachrichtliche Übernahmen', 6000: 'Hinweise', 7000: 'Kennzeichnungen', 8000: 'Vermerke' },
    };
    const UNSAID = 'Ohne Angabe des Rechtscharakters';

    // ---- code lists -------------------------------------------------------------------------------------------------------
    /** Besondere Art der baulichen Nutzung: code → [short name in BauNVO § 1 (2), name, colour]. */
    const ZONES = {
      1000: ['WS', 'Kleinsiedlungsgebiet', 'röd'], 1100: ['WR', 'Reines Wohngebiet', 'röd'], 1200: ['WA', 'Allgemeines Wohngebiet', 'röd'], 1300: ['WB', 'Besonderes Wohngebiet', 'röd'],
      1400: ['MD', 'Dorfgebiet', 'brun'], 1450: ['MDW', 'Dörfliches Wohngebiet', 'brun'], 1500: ['MI', 'Mischgebiet', 'brun'], 1550: ['MU', 'Urbanes Gebiet', 'brun'], 1600: ['MK', 'Kerngebiet', 'brun'],
      1700: ['GE', 'Gewerbegebiet', 'grå'], 1800: ['GI', 'Industriegebiet', 'grå'],
      2000: ['SO', 'Sondergebiet, das der Erholung dient', 'orange'], 2100: ['SO', 'Sonstiges Sondergebiet', 'orange'], 3000: ['SW', 'Wochenendhausgebiet', 'orange'], 4000: ['SO', 'Sondergebiet', 'orange'],
      9999: ['', 'Sonstiges Gebiet', 'ljusgrå'],
    };
    /** Allgemeine Art der baulichen Nutzung (BauNVO § 1 (1)). */
    const KINDS = { 1000: ['W', 'Wohnbaufläche', 'röd'], 2000: ['M', 'Gemischte Baufläche', 'brun'], 3000: ['G', 'Gewerbliche Baufläche', 'grå'], 4000: ['S', 'Sonderbaufläche', 'orange'], 9999: ['', 'Sonstige Baufläche', 'ljusgrå'] };
    const SPECIAL = { 1000: 'Wochenendhausgebiet', 1100: 'Ferienhausgebiet', 1200: 'Campingplatzgebiet', 1300: 'Kurgebiet', 1400: 'Sonstiges Sondergebiet für Erholung', 1500: 'Einzelhandelsgebiet', 1600: 'Großflächiger Einzelhandel', 16000: 'Ladengebiet', 16001: 'Einkaufszentrum', 16002: 'Sonstiger großflächiger Einzelhandel', 1650: 'Großhandelsgebiet', 1700: 'Verkehrsübungsplatz', 1800: 'Hafengebiet', 1900: 'Erneuerbare Energien', 2000: 'Militärisches Sondergebiet', 2100: 'Landwirtschaft', 2200: 'Sport', 2300: 'Gesundheit und Soziales', 23000: 'Klinikgebiet', 2400: 'Golfplatz', 2500: 'Kultur', 2600: 'Tourismus', 2700: 'Büro und Verwaltung', 2720: 'Justiz', 2800: 'Hochschule und Forschung', 2900: 'Messe' };
    const BAUWEISE = { 1000: ['o', 'Offene Bauweise'], 2000: ['g', 'Geschlossene Bauweise'], 3000: ['a', 'Abweichende Bauweise'] };
    const BEBAUUNG = { 1000: ['E', 'Nur Einzelhäuser zulässig'], 2000: ['D', 'Nur Doppelhäuser zulässig'], 3000: ['H', 'Nur Hausgruppen zulässig'], 4000: ['ED', 'Nur Einzel- und Doppelhäuser zulässig'], 5000: ['EH', 'Nur Einzelhäuser und Hausgruppen zulässig'], 6000: ['DH', 'Nur Doppelhäuser und Hausgruppen zulässig'], 7000: ['', 'Nur Reihenhäuser zulässig'], 8000: ['', 'Einzelhäuser, Doppelhäuser und Hausgruppen zulässig'] };
    const BORDER = { 1000: 'verboten', 2000: 'erlaubt', 3000: 'vorgeschrieben' };
    const ROOFS = { 1000: 'Flachdach', 2100: 'Pultdach', 2200: 'Versetztes Pultdach', 3000: 'Geneigtes Dach', 3100: 'Satteldach', 3200: 'Walmdach', 3300: 'Krüppelwalmdach', 3400: 'Mansarddach', 3500: 'Zeltdach', 3600: 'Kegeldach', 3700: 'Kuppeldach', 3800: 'Sheddach', 3900: 'Bogendach', 4000: 'Turmdach', 4100: 'Tonnendach', 5000: 'Gemischte Dachform', 9999: 'Sonstige Dachform' };
    const STATUS = { 1000: 'Aufstellungsbeschluss', 2000: 'Im Verfahren', 2100: 'Frühzeitige Behördenbeteiligung', 2200: 'Frühzeitige Öffentlichkeitsbeteiligung', 2250: 'Entwurfsbeschluss', 2300: 'Behördenbeteiligung', 2400: 'Öffentliche Auslegung', 3000: 'Satzung', 4000: 'In Kraft getreten', 4500: 'Teilweise untergegangen', 45000: 'Teilweise aufgehoben', 45001: 'Teilweise außer Kraft', 5000: 'Untergegangen', 50000: 'Aufgehoben', 50001: 'Außer Kraft' };
    const TYPES = { 1000: 'Bebauungsplan', 10000: 'Einfacher Bebauungsplan', 10001: 'Qualifizierter Bebauungsplan', 10002: 'Bebauungsplan zur Wohnraumversorgung', 3000: 'Vorhabenbezogener Bebauungsplan', 3100: 'Vorhaben- und Erschließungsplan', 4000: 'Innenbereichssatzung', 40000: 'Klarstellungssatzung', 40001: 'Entwicklungssatzung', 40002: 'Ergänzungssatzung', 5000: 'Außenbereichssatzung', 7000: 'Örtliche Bauvorschrift', 9999: 'Sonstige Planart' };
    /** The edition of the BauNVO by the code the versions before 5.4 have (the later ones give a date or a text). */
    const BAUNVO = { 1000: '1962', 2000: '1968', 3000: '1977', 4000: '1990' };
    const GREEN = { 1000: 'Parkanlage', 10000: 'Historische Parkanlage', 10001: 'Naturnahe Parkanlage', 10002: 'Parkanlage mit Waldcharakter', 10003: 'Ufernahe Parkanlage', 1200: 'Dauerkleingärten', 12000: 'Erholungsgärten', 1400: 'Sportplatz', 14000: 'Reitsportanlage', 14001: 'Hundesportanlage', 14002: 'Wassersportanlage', 14003: 'Schießstand', 14004: 'Golfplatz', 14005: 'Skisport', 14006: 'Tennisanlage', 1600: 'Spielplatz', 16000: 'Bolzplatz', 16001: 'Abenteuerspielplatz', 1800: 'Zeltplatz', 18000: 'Campingplatz', 2000: 'Badeplatz', 2200: 'Freizeit und Erholung', 22000: 'Kleintierhaltung', 22001: 'Festplatz', 2400: 'Spezielle Grünfläche', 24000: 'Straßenbegleitgrün', 24001: 'Böschungsfläche', 24003: 'Uferschutzstreifen', 24004: 'Abschirmgrün', 2600: 'Friedhof', 2700: 'Naturerfahrungsraum', 99990: 'Gärtnerei' };
    const PUBLIC = { 1000: 'Öffentliche Verwaltung', 10000: 'Kommunale Einrichtung', 10001: 'Betrieb mit öffentlicher Zweckbestimmung', 10002: 'Anlage des Bundes oder eines Landes', 1200: 'Bildung und Forschung', 12000: 'Schule', 12001: 'Hochschule', 12002: 'Berufsbildende Schule', 12003: 'Forschungseinrichtung', 1400: 'Kirche', 14000: 'Sakralgebäude', 14001: 'Kirchliche Verwaltung', 14002: 'Kirchengemeinde', 1600: 'Soziale Zwecke', 16000: 'Einrichtung für Kinder', 16001: 'Einrichtung für Jugendliche', 16002: 'Einrichtung für Familien und Erwachsene', 16003: 'Einrichtung für Senioren', 16005: 'Einrichtung für Menschen mit Behinderung', 1800: 'Gesundheit', 18000: 'Krankenhaus', 2000: 'Kultur', 20000: 'Musik und Theater', 20001: 'Museum oder Bibliothek', 2200: 'Sport', 22000: 'Bad', 22001: 'Sportplatz oder Sporthalle', 2400: 'Sicherheit und Ordnung', 24000: 'Feuerwehr', 24001: 'Schutzbauwerk', 24002: 'Justiz', 2600: 'Infrastruktur', 26000: 'Post' };
    const TRAFFIC = { 1000: 'Parkierungsfläche', 1100: 'Fußgängerbereich', 1200: 'Verkehrsberuhigter Bereich', 1300: 'Rad- und Gehweg', 1400: 'Radweg', 1500: 'Gehweg', 1550: 'Wanderweg', 1560: 'Reit- und Kutschweg', 1580: 'Wirtschaftsweg', 1600: 'Fahrradabstellplatz', 1700: 'Überführender Verkehrsweg', 1800: 'Unterführender Verkehrsweg', 2000: 'P+R-Anlage', 2100: 'Platz', 2200: 'Anschlussfläche', 2300: 'Landwirtschaftlicher Verkehr', 2400: 'Verkehrsgrün', 2500: 'Rastanlage', 2600: 'Busbahnhof', 3000: 'Carsharing', 3100: 'Bikesharing', 3200: 'B+R-Anlage', 3300: 'Parkhaus', 3400: 'Mischverkehrsfläche', 3500: 'Ladestation' };
    /** Roads from 6.0, where they are SO_Strassenverkehr with codes of their own. */
    const ROADS = { 1000: 'Autobahn oder ähnliche Straße', 1200: 'Hauptverkehrsstraße', 14000: 'Verkehrsberuhigter Bereich', 14001: 'Platz', 14002: 'Fußgängerbereich', 14003: 'Rad- und Gehweg', 14004: 'Radweg', 14005: 'Gehweg', 14006: 'Wanderweg', 14007: 'Reit- und Kutschweg', 14008: 'Rastanlage', 14009: 'Busbahnhof', 14014: 'Anschlussfläche', 14015: 'Verkehrsgrün', 140012: 'Wirtschaftsweg', 1600: 'Ruhender Verkehr', 16000: 'Parkplatz', 16001: 'Fahrradabstellplatz', 16002: 'P+R-Anlage', 16003: 'B+R-Anlage', 16004: 'Parkhaus', 3400: 'Mischverkehrsfläche', 3500: 'Ladestation' };
    const SUPPLY = { 1000: 'Elektrizität', 10000: 'Hochspannungsleitung', 10001: 'Trafostation oder Umspannwerk', 10002: 'Solarkraftwerk', 10003: 'Windkraftwerk', 10004: 'Geothermiekraftwerk', 10005: 'Elektrizitätswerk', 10006: 'Wasserkraftwerk', 10007: 'Biomassekraftwerk', 10008: 'Kabelleitung', 10009: 'Niederspannungsleitung', 10010: 'Leitungsmast', 100010: 'Leitungsmast', 100011: 'Kernkraftwerk', 100012: 'Kohlekraftwerk', 100013: 'Gaskraftwerk', 1200: 'Gas', 12000: 'Ferngasleitung', 12001: 'Gaswerk', 12002: 'Gasbehälter', 12003: 'Gasdruckregler', 12004: 'Gasstation', 12005: 'Gasleitung', 1300: 'Erdöl', 13000: 'Erdölleitung', 13001: 'Bohrstelle', 13002: 'Erdölpumpstation', 13003: 'Öltank', 1400: 'Wärmeversorgung', 14000: 'Blockheizkraftwerk', 14001: 'Fernwärmeleitung', 14002: 'Fernheizwerk', 1600: 'Wasser', 16000: 'Wasserwerk', 16001: 'Wasserleitung', 16002: 'Wasserspeicher', 16003: 'Brunnen', 16004: 'Pumpwerk', 16005: 'Quelle', 1800: 'Abwasser', 18000: 'Abwasserleitung', 18001: 'Abwasserrückhaltebecken', 18002: 'Abwasserpumpwerk', 18003: 'Kläranlage', 18004: 'Anlage für Klärschlamm', 18006: 'Salz- oder Soleleitung', 2000: 'Regenwasser', 20000: 'Regenwasserrückhaltebecken', 20001: 'Niederschlagswasserleitung', 2200: 'Abfallentsorgung', 22000: 'Müllumladestation', 22001: 'Müllbeseitigungsanlage', 22002: 'Müllsortieranlage', 22003: 'Recyclinghof', 2400: 'Ablagerung', 24000: 'Erdaushubdeponie', 24001: 'Bauschuttdeponie', 24002: 'Hausmülldeponie', 24003: 'Sondermülldeponie', 24004: 'Stillgelegte Deponie', 24005: 'Rekultivierte Deponie', 2600: 'Telekommunikation', 26000: 'Fernmeldeanlage', 26001: 'Mobilfunkanlage', 26002: 'Fernmeldekabel', 2800: 'Erneuerbare Energien', 28000: 'Windenergie', 28001: 'Photovoltaik', 28002: 'Biomasse', 28003: 'Geothermie', 3000: 'Kraft-Wärme-Kopplung', 99990: 'Produktenleitung' };
    const EXTRAS = { 1000: 'Stellplätze', 2000: 'Garagen', 3000: 'Spielplatz', 3100: 'Carport', 3200: 'Tiefgarage', 3300: 'Nebengebäude', 3400: 'Abfallsammelanlagen', 3500: 'Energieverteilungsanlagen', 3600: 'Abfall- und Wertstoffbehälter', 3700: 'Fahrradstellplätze' };
    const SHARED = { 1000: 'Gemeinschaftsstellplätze', 2000: 'Gemeinschaftsgaragen', 3000: 'Spielplatz', 3100: 'Carport', 3200: 'Gemeinschaftstiefgarage', 3300: 'Nebengebäude', 3400: 'Abfallsammelanlagen', 3500: 'Energieverteilungsanlagen', 3600: 'Abfall- und Wertstoffbehälter', 3700: 'Freizeiteinrichtungen', 3800: 'Lärmschutzanlagen', 3900: 'Abwasser und Regenwasser', 4000: 'Ausgleichsmaßnahmen', 4100: 'Fahrradstellplätze' };
    const PLANTING = { 1000: 'Bindungen für Bepflanzungen und für die Erhaltung', 2000: 'Anpflanzen von Bäumen, Sträuchern und sonstigen Bepflanzungen', 3000: 'Anpflanzen und Erhalten von Bepflanzungen' };
    const WAYS = { 1000: 'Gehrecht', 2000: 'Fahrrecht', 2500: 'Radfahrrecht', 3000: 'Geh- und Fahrrecht', 4000: 'Leitungsrecht', 4100: 'Geh- und Leitungsrecht', 4200: 'Fahr- und Leitungsrecht', 5000: 'Geh-, Fahr- und Leitungsrecht', 9999: 'Sonstiges Nutzungsrecht' };
    const HAZARDS = { 1000: 'Vorkehrungen gegen Naturgewalten', 2000: 'Abbau von Mineralien', 3000: 'Vorkehrungen gegen äußere Einwirkungen', 4000: 'Boden mit umweltgefährdenden Stoffen belastet', 5000: 'Erhebliche Lärmbelastung', 6000: 'Bergbau', 7000: 'Bodenordnung', 8000: 'Vorhabengebiet' };
    const FARM = { 1000: 'Landwirtschaft', 1100: 'Ackerbau', 1200: 'Wiesen- und Weidewirtschaft', 1300: 'Gartenbauliche Erzeugung', 1400: 'Obstbau', 1500: 'Weinbau', 1600: 'Imkerei', 1700: 'Binnenfischerei' };
    const WOOD = { 1000: 'Naturwald', 10000: 'Waldschutzgebiet', 1200: 'Nutzwald', 1400: 'Erholungswald', 1600: 'Schutzwald', 16000: 'Bodenschutzwald', 16001: 'Biotopschutzwald', 16002: 'Naturnaher Wald', 16003: 'Wald zum Schutz vor schädlichen Umwelteinwirkungen', 16004: 'Schonwald', 1700: 'Bannwald', 1800: 'Fläche für die Forstwirtschaft', 1900: 'Immissionsgeschädigter Wald' };
    const PLAY = { 1000: 'Sportanlage', 2000: 'Spielanlage', 3000: 'Spiel- und Sportanlage' };
    const WATER = { 1000: 'Hafen', 10000: 'Sportboothafen', 1100: 'Wasserfläche', 1200: 'Fließgewässer' };
    const FLOOD = { 1000: 'Hochwasserrückhaltebecken', 1100: 'Überschwemmungsgebiet', 1200: 'Versickerungsfläche', 1300: 'Entwässerungsgraben', 1400: 'Deich', 1500: 'Regenrückhaltebecken' };
    const MONUMENT = { 1000: 'Denkmalschutz Ensemble', 1100: 'Denkmalschutz Einzelanlage', 1200: 'Grabungsschutzgebiet', 1300: 'Engere Pufferzone Weltkulturerbe', 1400: 'Weitere Pufferzone Weltkulturerbe', 1500: 'Archäologisches Denkmal', 1600: 'Bodendenkmal' };

    /**
     * The classes with a name of their own: [heading, name, the codes of what it is for, colour of an area that is a use]. A class
     * that is not here keeps its own name with the words apart.
     * @type {Record<string, [string, string, (Record<number, string>|null)?, string?]>}
     */
    const CLASSES = {
      BP_GemeinbedarfsFlaeche: [H.gemein, 'Fläche für den Gemeinbedarf', PUBLIC, 'rosa'], BP_SpielSportanlagenFlaeche: [H.gemein, 'Fläche für Sport- und Spielanlagen', PLAY, 'rosa'],
      BP_StrassenVerkehrsFlaeche: [H.verkehr, 'Straßenverkehrsfläche', null, 'gul'], SO_Strassenverkehr: [H.verkehr, 'Straßenverkehrsfläche', ROADS, 'gul'], BP_VerkehrsflaecheBesondererZweckbestimmung: [H.verkehr, 'Verkehrsfläche besonderer Zweckbestimmung', TRAFFIC, 'gul'],
      BP_StrassenbegrenzungsLinie: [H.verkehr, 'Straßenbegrenzungslinie'], BP_BereichOhneEinAusfahrtLinie: [H.verkehr, 'Bereich ohne Ein- und Ausfahrt'], BP_EinfahrtsbereichLinie: [H.verkehr, 'Einfahrtsbereich'], BP_EinfahrtPunkt: [H.verkehr, 'Einfahrt'],
      BP_VerEntsorgung: [H.ver, 'Fläche oder Leitung für Versorgung und Entsorgung', SUPPLY, 'gul'],
      BP_GruenFlaeche: [H.gruen, 'Grünfläche', GREEN, 'grön'], BP_GewaesserFlaeche: [H.wasser, 'Wasserfläche', WATER, 'blå'], SO_Gewaesser: [H.wasser, 'Wasserfläche', WATER, 'blå'],
      BP_WasserwirtschaftsFlaeche: [H.wasser, 'Fläche für die Wasserwirtschaft', FLOOD, 'ljusblå'], SO_Wasserwirtschaft: [H.wasser, 'Fläche für die Wasserwirtschaft', FLOOD, 'ljusblå'],
      BP_Landwirtschaft: [H.land, 'Fläche für die Landwirtschaft', FARM, 'ljusgrön'], BP_LandwirtschaftsFlaeche: [H.land, 'Fläche für die Landwirtschaft', FARM, 'ljusgrön'], BP_WaldFlaeche: [H.land, 'Fläche für Wald', WOOD, 'blågrön'],
      BP_AufschuettungsFlaeche: [H.boden, 'Fläche für Aufschüttungen', null, 'beige'], BP_AbgrabungsFlaeche: [H.boden, 'Fläche für Abgrabungen', null, 'beige'],
      BP_BesondererNutzungszweckFlaeche: [H.sonst, 'Fläche mit besonderem Nutzungszweck', null, 'orange'], BP_FreiFlaeche: [H.sonst, 'Von der Bebauung freizuhaltende Fläche', null, 'ljusgrön'], BP_FlaecheOhneFestsetzung: [H.sonst, 'Fläche ohne Festsetzung', null, 'ljusgrå'],
      BP_GemeinschaftsanlagenFlaeche: [H.sonst, 'Fläche für Gemeinschaftsanlagen', SHARED, 'ljusgrå'], BP_NebenanlagenFlaeche: [H.sonst, 'Fläche für Nebenanlagen', EXTRAS, 'ljusgrå'], BP_NebenanlagenAusschlussFlaeche: [H.sonst, 'Fläche ohne Nebenanlagen'],
      BP_UeberbaubareGrundstuecksFlaeche: [H.bau, 'Überbaubare Grundstücksfläche'], BP_NichtUeberbaubareGrundstuecksflaeche: [H.bau, 'Nicht überbaubare Grundstücksfläche'], BP_BauGrenze: [H.bau, 'Baugrenze'], BP_BauLinie: [H.bau, 'Baulinie'],
      BP_AbstandsFlaeche: [H.bau, 'Maß der Tiefe der Abstandsfläche'], BP_AbstandsMass: [H.sonst, 'Abstandsmaß', { 1000: 'Maßpfeil', 2000: 'Maßkreis' }], BP_SpezielleBauweise: [H.bau, 'Besondere Bauweise'], BP_GebaeudeStellung: [H.bau, 'Stellung der baulichen Anlagen'],
      BP_AnpflanzungBindungErhaltung: [H.natur, 'Anpflanzung oder Erhaltung', PLANTING], BP_SchutzPflegeEntwicklungsFlaeche: [H.natur, 'Fläche für Maßnahmen zum Schutz, zur Pflege und zur Entwicklung von Boden, Natur und Landschaft'],
      BP_SchutzPflegeEntwicklungsMassnahme: [H.natur, 'Maßnahme zum Schutz, zur Pflege und zur Entwicklung von Boden, Natur und Landschaft'], BP_AusgleichsFlaeche: [H.natur, 'Fläche zum Ausgleich'], BP_AusgleichsMassnahme: [H.natur, 'Maßnahme zum Ausgleich'], SO_SchutzgebietNaturschutzrecht: [H.natur, 'Schutzgebiet nach Naturschutzrecht'],
      BP_ErhaltungsBereichFlaeche: [H.denkmal, 'Erhaltungsbereich'], SO_Denkmalschutzrecht: [H.denkmal, 'Denkmalschutz', MONUMENT], BP_DenkmalschutzEnsembleFlaeche: [H.denkmal, 'Denkmalschutz Ensemble'],
      BP_NutzungsartenGrenze: [H.sonst, 'Abgrenzung unterschiedlicher Nutzung'], BP_Wegerecht: [H.sonst, 'Geh-, Fahr- oder Leitungsrecht', WAYS], BP_Immissionsschutz: [H.sonst, 'Vorkehrungen zum Schutz vor schädlichen Umwelteinwirkungen'], BP_KennzeichnungsFlaeche: [H.sonst, 'Kennzeichnung', HAZARDS],
      BP_HoehenMass: [H.mass, 'Höhenmaß'], BP_TextlicheFestsetzungsFlaeche: [H.text, 'Fläche mit textlicher Festsetzung'], BP_TextAbschnittFlaeche: [H.text, 'Fläche mit textlicher Festsetzung'], BP_UnverbindlicheVormerkung: [H.sonst, 'Unverbindliche Vormerkung'], BP_EingriffsBereich: [H.natur, 'Eingriffsbereich'],
      SO_Schienenverkehrsrecht: [H.verkehr, 'Bahnanlage'], SO_Luftverkehrsrecht: [H.verkehr, 'Festlegung nach Luftverkehrsrecht'], SO_Strassenverkehrsrecht: [H.verkehr, 'Festlegung nach Straßenverkehrsrecht'], SO_Wasserrecht: [H.wasser, 'Festlegung nach Wasserrecht'], SO_SchutzgebietWasserrecht: [H.wasser, 'Schutzgebiet nach Wasserrecht'],
    };
    /** Measures: [the property, its short name, its name, its unit]. The variants (min, max, zwingend, _Ausn) are read from the name. */
    const MEASURES = [['GRZ', 'GRZ', 'Grundflächenzahl', ''], ['GFZ', 'GFZ', 'Geschossflächenzahl', ''], ['GR', 'GR', 'Grundfläche', 'm²'], ['GF', 'GF', 'Geschossfläche', 'm²'], ['BMZ', 'BMZ', 'Baumassenzahl', ''], ['BM', 'BM', 'Baumasse', 'm³'], ['Z', 'Z', 'Zahl der Vollgeschosse', ''], ['ZU', 'ZU', 'Zahl der unterirdischen Geschosse', '']];
    /** Measures of a plot and of dwellings, which have one bound each. */
    const PLOTS = [['Fmin', 'F', 'Größe des Baugrundstücks', 'mindestens', 'm²'], ['Fmax', 'F', 'Größe des Baugrundstücks', 'höchstens', 'm²'], ['Bmin', 'B', 'Breite des Baugrundstücks', 'mindestens', 'm'], ['Bmax', 'B', 'Breite des Baugrundstücks', 'höchstens', 'm'], ['Tmin', 'T', 'Tiefe des Baugrundstücks', 'mindestens', 'm'], ['Tmax', 'T', 'Tiefe des Baugrundstücks', 'höchstens', 'm'],
      ['MaxZahlWohnungen', 'Wo', 'Zahl der Wohnungen in Wohngebäuden', 'höchstens', ''], ['MinGRWohneinheit', '', 'Grundstücksfläche je Wohneinheit', 'mindestens', 'm²'], ['Z_Staffel', '', 'Zusätzliche Staffelgeschosse', 'höchstens', ''], ['Z_Dach', '', 'Zusätzliche Dachgeschosse, die Vollgeschosse sind', 'höchstens', '']];
    /** What a height is measured to: [short, name, whether it is the top of the whole building]. */
    const TOPS = { 1000: ['TH', 'Traufhöhe', false], 2000: ['FH', 'Firsthöhe', true], 3000: ['OK', 'Oberkante', true], 3500: ['LH', 'Lichte Höhe', false], 4000: ['SH', 'Sockelhöhe', false], 4500: ['EFH', 'Erdgeschossfußbodenhöhe', false], 5000: ['HBA', HEIGHTS, true], 5500: ['UK', 'Unterkante', false], 6000: ['GBH', 'Gebäudehöhe', true], 6500: ['WH', 'Wandhöhe', false], 6600: ['GOK', 'Geländeoberkante', false] };
    /** What a height is measured from, when it is not a height system. */
    const FROM = { 2000: 'über Geländeoberkante', 2500: 'über Gehweg', 3000: 'über der Bezugshöhe des Plans', 3500: 'über Straße', 4000: 'über dem Erdgeschossfußboden' };
    const GROUND = FROM[2000];

    // ---- small ones ---------------------------------------------------------------------------------------------------------
    const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
    const num = (v) => { const s = str(v); const n = s ? Number(s) : NaN; return Number.isFinite(n) ? n : null; };
    const list = (v) => str(v).split('; ').map((x) => x.trim()).filter(Boolean);
    /** A number as a German reads it. */
    const said = (v) => String(v).replace('.', ',');
    const roman = (n) => { if (!Number.isInteger(n) || n < 1 || n > 39) return String(n); return 'X'.repeat(Math.floor(n / 10)) + ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n % 10]; };
    const spoken = (type) => str(type).replace(/^(BP|FP|SO|LP|XP)_/, '').replace(/([a-zäöü])([A-ZÄÖÜ])/g, '$1 $2').replace(/ae/g, 'ä').replace(/oe/g, 'ö').replace(/([^aeq])ue/g, '$1ü');
    const code = (/** @type {Record<string, any>} */ names, v) => (names[str(v)] === undefined ? str(v) : names[str(v)]);
    /** Properties that are the file's own workings and not the plan's content. */
    const INNER = /^(wirdDargestelltDurch|gehoertZu\w*|gehoertNachrichtlichZu\w*|refTextInhalt|refBegruendungInhalt|uuid|rechtscharakter|hoehenangabe|dachgestaltung|externeReferenz|refScan|flaechenschluss|position)$/;
    /** What an object says of itself besides what the rows have places for, with the names of the documents it points to. @param {any} q */
    function factsOf(q) {
      const facts = Object.fromEntries(Object.entries(q || {}).filter(([k, v]) => !INNER.test(k) && v !== null && v !== undefined && str(v) !== ''));
      const papers = (Array.isArray((q || {}).externeReferenz) ? q.externeReferenz : []).map((r) => str(r.referenzName) || str(r.referenzURL)).filter(Boolean);
      return papers.length ? Object.assign(facts, { externeReferenz: papers.join('; ') }) : facts;
    }
    /** What a document is to its plan (XP_ExterneReferenzTyp). */
    const PAPERS = { 1000: 'Beschreibung', 1010: 'Begründung', 1020: 'Legende', 1030: 'Rechtsplan', 1040: 'Plangrundlage', 1050: 'Umweltbericht', 1060: 'Satzung', 1065: 'Verordnung', 1070: 'Karte', 1080: 'Erläuterung', 1090: 'Zusammenfassende Erklärung', 2000: 'Koordinatenliste', 2100: 'Grundstücksverzeichnis', 2200: 'Pflanzliste', 2300: 'Grünordnungsplan', 2400: 'Erschließungsvertrag', 2500: 'Durchführungsvertrag', 2600: 'Städtebaulicher Vertrag', 2700: 'Umweltbezogene Stellungnahmen', 2800: 'Beschluss', 2850: 'Beschluss', 2900: 'Vorhaben- und Erschließungsplan', 3000: 'Metadaten', 3100: 'Städtebauliches Entwicklungskonzept', 4000: 'Genehmigung', 5000: 'Bekanntmachung' };
    /**
     * The scanned maps a plan and its Bereiche point to, with the world file each names: {lank, georef}. A scan stands in a Bereich, in
     * what the Bereich is drawn on (rasterBasis), or among the plan's documents as one with a place.
     * @param {any} feature the plan @param {any[]} features every object of the file @param {RegExp} parts the classes of the Bereiche
     */
    function sheetsOf(feature, features, parts) {
      const of = (props, key) => (Array.isArray((props || {})[key]) ? props[key] : []);
      const scans = features.filter((f) => parts.test(f.type)).flatMap((f) => of(f.props, 'refScan')).concat(of((feature || {}).props, 'externeReferenz').filter((r) => str(r.georefURL) || /^PlanMitGeoreferenz$/i.test(str(r.art))));
      const seen = new Set(); return scans.map((r) => ({ lank: str(r.referenzURL), georef: str(r.georefURL) })).filter((s) => s.lank && !seen.has(s.lank) && seen.add(s.lank));
    }
    /** The documents a plan points to, its scanned maps last: {roll, namn, lank}. Nothing is fetched from their addresses. @param {any} plan @param {any} feature the plan @param {any[]} areas its Bereiche */
    function addPapers(plan, feature, areas) {
      const of = (props, key) => (Array.isArray((props || {})[key]) ? props[key] : []);
      const papers = of((feature || {}).props, 'externeReferenz').map((r) => [r, code(PAPERS, r.typ)]).concat(areas.flatMap((f) => of(f.props, 'refScan').map((r) => [r, 'Planzeichnung'])))
        .map(([r, roll]) => ({ roll: /^\d*$/.test(roll) ? 'Dokument' : roll, namn: str(r.referenzName) || str(r.referenzURL), datum: str(r.datum).slice(0, 10), lank: str(r.referenzURL) })).filter((d) => d.namn);
      if (papers.length) plan.handlingar = papers;
    }
    /** The objects of a file that no row was made of, by their class: [{klass, antal}], most first. @param {any[]} features @param {(f: any) => boolean} read */
    function unread(features, read) {
      const count = new Map(); for (const f of features) if (!/^Envelope/.test(f.type) && f.type !== 'XP_TextAbschnitt' && !read(f)) count.set(f.type, (count.get(f.type) || 0) + 1);
      return Array.from(count, ([klass, antal]) => ({ klass, antal })).sort((a, b) => b.antal - a.antal || a.klass.localeCompare(b.klass));
    }
    /** What sort of content an object is; before 5.0 it was the reference to its part of the plan that said what was taken over from other law. @param {any} q */
    const characterOf = (q) => (list(q.gehoertNachrichtlichZuBereich).length ? '2000' : str(q.rechtscharakter));
    /** The edition of the BauNVO a plan or a Bereich names. @param {any} o */
    const editionOf = (o) => BAUNVO[str(o.versionBauNVO)] || str(o['versionBauNVO.datum']).slice(0, 10) || str(o.versionBauNVODatum).slice(0, 10) || str(o.versionBauNVOText) || str(o['versionBauNVO.name']);

    /**
     * The upper height of a building a row sets: `absolute` a level in a height system, `height` metres over the ground, or neither
     * (a bound downwards, a height of the eaves, or one from another level than the ground). @param {any} row
     * @returns {{height: number|null, absolute: number|null}}
     */
    function heightOf(row) {
      const none = { height: null, absolute: null };
      const top = Object.values(TOPS).find((t) => t[0] === str(row.kod));
      if (!isHeight(row) || !top || !top[2] || str(row.vardetyp) === 'mindestens') return none;
      if (num(row.overkant) !== null) return { height: null, absolute: num(row.overkant) };
      const facts = saidOf(row);
      return facts.bezug === GROUND && num(row.varde) !== null ? { height: num(row.varde), absolute: null } : none;
    }
    /** Whether a row is a German plan's height. @param {any} row */
    const isHeight = (row) => !!row && row.kategori === H.mass && row.underkategori === HEIGHTS;
    const saidOf = (row) => { try { return JSON.parse(row.egenskaper || '{}') || {}; } catch (_e) { return {}; } };

    /**
     * The features of a file (io/importers/gml read with OBJECTS kept) → {plan, rows, plans}: the first plan's facts, the rows in the
     * shape of data/plan's DP_COLUMNS, and how many plans the file has.
     * @param {{features: any[], crs: string}} got @param {number} version
     */
    function read(got, version) {
      const features = got.features || [];
      const plans = features.filter((f) => f.type === 'BP_Plan'); const p = (plans[0] && plans[0].props) || {};
      const texts = new Map(features.filter((f) => /_TextAbschnitt$/.test(f.type)).map((f) => [str(f.id), f]));
      const characters = version >= 6 ? CHARACTER.new : CHARACTER.old;
      // Before 5.0 the finer codes of a use, and each further one, had properties of their own.
      const older = ['besondereZweckbestimmung'].concat(...[1, 2, 3, 4].map((n) => ['weitereZweckbestimmung' + n, 'weitereBesondZweckbestimmung' + n]));
      const systems = new Set(); const rows = []; let ordning = 0;
      /** The areas a text is given for, by the text's id. @type {Map<string, any[]>} */
      const used = new Map();
      const place = (g) => { const w = g ? geo.toWgs84(g, got.crs || undefined) : null; return w ? JSON.stringify(w) : null; };
      const add = (o) => rows.push(Object.assign({ objektid: '', objekttyp: 'egenskap', beteckning: '', formulering: '', katalogreferens: '', kod: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null, status: '', etikett: '', egenskaper: '', ordning: ordning++, geometri: null }, o, { farg: o.farg ? o.farg.charAt(0).toUpperCase() + o.farg.slice(1) : '' }));

      for (const f of plans) add({ objektid: str(f.id), objekttyp: 'planomrade', beteckning: str(f.props.nummer), formulering: str(f.props.name), kod: list(f.props.planArt)[0] || '', kategori: list(f.props.planArt).map((c) => code(TYPES, c)).join(', '), status: code(STATUS, f.props.rechtsstand), etikett: str(f.props.name), geometri: place(f.geometry) });

      for (const f of features) {
        if (/^(BP_Plan|BP_Bereich|XP_|Envelope)/.test(f.type) || /_TextAbschnitt$/.test(f.type) || !/^(BP|SO|LP)_/.test(f.type)) continue;
        const q = f.props || {}; const id = str(f.id); const geometri = place(f.geometry);
        const flat = /Polygon/.test((f.geometry && f.geometry.type) || '');
        for (const href of list(q.refTextInhalt)) { const t = href.replace(/^.*#/, ''); if (!used.has(t)) used.set(t, []); used.get(t).push(f); }
        const known = CLASSES[f.type] || [H.sonst, spoken(f.type)];
        const character = characters[characterOf(q)];
        // Another law's object is never the plan's own Festsetzung unless the file says so.
        const own = character ? character === 'fest' : !/^SO_/.test(f.type) && !str(q.rechtscharakter);
        const heading = own ? '' : character || UNSAID;
        const facts = factsOf(q);
        const base = { geometri, status: '' };
        const row = (part, o) => add(Object.assign({}, base, { objektid: part ? id + ':' + part : id }, o, own ? {} : { objekttyp: 'administrativ', underkategori: o.kategori, kategori: heading }));
        const note = [str(q.text), str(q.aufschrift), str(q.nutzungText)].filter(Boolean).join('. ');

        if (f.type === 'BP_BaugebietsTeilFlaeche') {
          const zone = ZONES[str(q.besondereArtDerBaulNutzung)] || KINDS[str(q.allgArtDerBaulNutzung)] || ['', 'Baugebiet', 'ljusgrå'];
          const special = list(q.sondernutzung || q['sondernutzung.allgemein']).filter((c) => c !== '9999').map((c) => code(SPECIAL, c)).join(', ');
          const text = [str(q.nutzungText), str(q['sondernutzung.nutzungText'])].filter(Boolean).join(', ');
          const label = str(q.gliederung1);
          row('', { objekttyp: 'anvandning', beteckning: !label || !zone[0] || label.startsWith(zone[0]) ? label || zone[0] : zone[0] + ' ' + label, formulering: zone[1] + (special || text ? ': ' + (special || text) : ''), kod: zone[0] || str(q.besondereArtDerBaulNutzung), kategori: H.art, farg: zone[2], etikett: str(q.text), egenskaper: JSON.stringify(facts) });
        } else if (f.type !== 'BP_HoehenMass') {
          const [cat, name, names, colour] = known;
          const kinds = names ? (older.some((k) => q[k]) ? ['zweckbestimmung'].concat(older).flatMap((k) => list(q[k])) : list(q.zweckbestimmung || q['zweckbestimmung.allgemein'] || q.artDerFestlegung || q.massnahme || q.typ)).filter((c) => c !== '9999' || names === WAYS) : [];
          const words = kinds.map((c) => code(names || {}, c)).join(', ');
          // An area lying over the others (flaechenschluss false) is no use of its own.
          const use = !!colour && flat && str(q.flaechenschluss) !== 'false';
          row('', { objekttyp: use ? 'anvandning' : 'egenskap', beteckning: str(q.gliederung1), formulering: name + (words ? ': ' + words : '') + (note ? '. ' + note : ''), kod: kinds[0] || '', kategori: cat, farg: use ? colour : '', egenskaper: JSON.stringify(facts), varde: str(num(q.bautiefe) ?? num(q.wert) ?? num(q.tiefe) ?? num(q.breite) ?? ''), enhet: num(q.bautiefe) !== null || num(q.wert) !== null || num(q.tiefe) !== null || num(q.breite) !== null ? (f.type === 'BP_AbstandsMass' && str(q.typ) === '2000' ? '°' : 'm') : '', vardetyp: num(q.bautiefe) !== null ? 'Bautiefe' : num(q.tiefe) !== null ? 'Tiefe' : num(q.breite) !== null ? 'Breite' : '' });
        }
        measures(q, row); building(q, row);
        for (const [n, x] of (Array.isArray(q.hoehenangabe) ? q.hoehenangabe : []).entries()) height(x, n, row);
      }

      /** The measures of building use: one row each, with its bound in `vardetyp`. */
      function measures(q, row) {
        for (const [key, short, name, unit] of MEASURES) {
          const v = { max: num(q[key]), lo: num(q[key + 'min']), hi: num(q[key + 'max']), must: num(q[key + 'zwingend']), but: num(q[key + '_Ausn']) };
          const one = (part, value, bound, text, extra) => {
            const mark = key === 'Z' ? (bound === 'zwingend' ? '(' + roman(value) + ')' : bound === 'von bis' ? roman(extra.min) + '–' + roman(value) : bound === 'mindestens' ? 'mind. ' + roman(value) : roman(value)) : short + ' ' + said(value);
            row(part, { beteckning: bound === 'ausnahmsweise' ? '' : mark, formulering: `${name} (${short}) ${text}${unit ? ' ' + unit : ''}`, kod: short, kategori: H.mass, underkategori: name, varde: String(value), vardetyp: bound, enhet: unit, egenskaper: extra ? JSON.stringify(extra) : '' });
          };
          if (v.max !== null) one(key, v.max, 'höchstens', 'höchstens ' + said(v.max));
          if (v.hi !== null) one(key + 'max', v.hi, v.lo !== null ? 'von bis' : 'höchstens', v.lo !== null ? `mindestens ${said(v.lo)} und höchstens ${said(v.hi)}` : 'höchstens ' + said(v.hi), v.lo !== null ? { min: v.lo } : undefined);
          else if (v.lo !== null) one(key + 'min', v.lo, 'mindestens', 'mindestens ' + said(v.lo));
          if (v.must !== null) one(key + 'zwingend', v.must, 'zwingend', 'zwingend ' + said(v.must));
          if (v.but !== null) one(key + '_Ausn', v.but, 'ausnahmsweise', 'ausnahmsweise bis ' + said(v.but));
        }
        for (const [key, short, name, bound, unit] of PLOTS) { const v = num(q[key]); if (v !== null) row(key, { beteckning: key === 'MaxZahlWohnungen' ? said(v) + ' ' + short : '', formulering: `${name} ${bound} ${said(v)}${unit ? ' ' + unit : ''}`, kod: key, kategori: key === 'MaxZahlWohnungen' ? H.art : /^Z_/.test(key) ? H.mass : H.sonst, underkategori: name, varde: String(v), vardetyp: bound, enhet: unit }); }
      }
      /** How the houses stand and what roofs they may have. */
      function building(q, row) {
        const way = BAUWEISE[str(q.bauweise)]; const text = str(q.bauweiseText);
        if (way || text) row('bauweise', { beteckning: way ? way[0] : '', formulering: (way ? way[1] : 'Bauweise') + (text ? ': ' + text : ''), kod: way ? way[0] : '', kategori: H.bau, underkategori: 'Bauweise' });
        const houses = BEBAUUNG[str(q.bebauungsArt)];
        if (houses) row('bebauungsArt', { beteckning: houses[0], formulering: houses[1], kod: str(q.bebauungsArt), kategori: H.bau, underkategori: 'Bauweise' });
        for (const [key, name] of [['bebauungVordereGrenze', 'vorderen'], ['bebauungRueckwaertigeGrenze', 'rückwärtigen'], ['bebauungSeitlicheGrenze', 'seitlichen']]) if (BORDER[str(q[key])]) row(key, { formulering: `Bebauung an der ${name} Grundstücksgrenze ${BORDER[str(q[key])]}`, kod: str(q[key]), kategori: H.bau, underkategori: 'Bebauung an der Grenze' });
        // From 6.0 the roof is an object of its own, before it properties of the area; the older files may have both.
        const roofs = (Array.isArray(q.dachgestaltung) ? q.dachgestaltung : []).filter((r) => Object.keys(r).length);
        for (const [n, r] of (roofs.length ? roofs : [q]).entries()) {
          const part = 'dach' + (roofs.length > 1 ? n + 1 : '');
          const forms = list(r.dachform); const word = forms.map((c) => code(ROOFS, c)).join(' oder ');
          if (forms.length) row(part, { beteckning: '', formulering: 'Dachform: ' + word, kod: forms.join(', '), kategori: H.gestaltung, underkategori: 'Dachform' });
          const [max, lo, hi, must] = [num(r.DN), num(r.DNmin), num(r.DNmax), num(r.DNZwingend !== undefined ? r.DNZwingend : r.DNzwingend)];
          const pitch = must !== null ? [must, 'zwingend', `zwingend ${said(must)}°`] : hi !== null ? [hi, lo !== null ? 'von bis' : 'höchstens', lo !== null ? `mindestens ${said(lo)}° und höchstens ${said(hi)}°` : `höchstens ${said(hi)}°`] : max !== null ? [max, 'höchstens', `höchstens ${said(max)}°`] : lo !== null ? [lo, 'mindestens', `mindestens ${said(lo)}°`] : null;
          if (pitch) row(part + ':neigung', { formulering: `Dachneigung ${pitch[2]}${word && roofs.length > 1 ? ' bei ' + word : ''}`, kod: 'DN', kategori: H.gestaltung, underkategori: 'Dachneigung', varde: String(pitch[0]), vardetyp: String(pitch[1]), enhet: '°', egenskaper: lo !== null && hi !== null ? JSON.stringify({ min: lo }) : '' });
        }
      }
      /** One height: what it is measured to, from where, and which way it bounds. */
      function height(x, n, row) {
        const top = TOPS[str(x.bezugspunkt)]; const other = str(x.abweichenderBezugspunkt);
        const from = str(x.hoehenbezug); const level = ['1000', '1100', '1200'].includes(from);
        const system = from === '1100' ? 'NN' : from === '1200' ? 'DHHN2016' : version >= 6 && from === '1000' ? 'DHHN92' : level ? 'NHN' : '';
        const values = { max: num(x.h), lo: num(x.hMin), hi: num(x.hMax), must: num(x.hZwingend) };
        const [value, bound] = values.must !== null ? [values.must, 'zwingend'] : values.hi !== null ? [values.hi, values.lo !== null ? 'von bis' : 'höchstens'] : values.max !== null ? [values.max, 'höchstens'] : [values.lo, 'mindestens'];
        if (value === null) return;
        const where = level ? 'ü. ' + (from === '1200' ? 'NHN (DHHN2016)' : system === 'DHHN92' ? 'NHN (DHHN92)' : system) : FROM[from] || str(x.abweichenderHoehenbezug) || 'ohne angegebenen Höhenbezug';
        const place0 = FROM[from] && /Bezugshöhe/.test(FROM[from]) ? num(p.bezugshoehe) : null;
        const span = bound === 'von bis' ? `${said(values.lo)} bis ${said(value)}` : said(value);
        const what = top ? top[1] : other;
        const words = bound === 'von bis' ? '' : bound + ' ';
        // Without a Bezugspunkt the height says where the area itself applies, or a level of the ground: it bounds no building.
        const formulering = what ? `${what}${str(x.bezugspunktText) ? ' (' + str(x.bezugspunktText) + ')' : ''} ${words}${span} m ${where}` : `Höhenangabe ${bound === 'höchstens' || bound === 'zwingend' ? '' : words}${span} m ${where}`;
        const absolute = level ? value : place0 !== null ? place0 + value : null;
        const limits = !!top && top[2] && bound !== 'mindestens';
        // NHN alone does not say which levelling network, so no system is claimed for the plan.
        if (level) systems.add(system);
        row('hoehe' + (n + 1), { beteckning: what ? `${top ? top[0] : other} ${span} m` : `${span} m`, formulering, kod: top ? top[0] : '', kategori: H.mass, underkategori: HEIGHTS, varde: String(value), vardetyp: what ? bound : 'Höhenangabe', enhet: 'm', overkant: limits ? absolute : null, egenskaper: JSON.stringify(Object.assign({ bezug: system || FROM[from] || str(x.abweichenderHoehenbezug) }, values.lo !== null && bound === 'von bis' ? { min: values.lo } : {}, place0 !== null ? { bezugshoehe: place0 } : {})) });
      }

      // The written provisions: with the areas that refer to them, and for the whole plan when none does.
      for (const [id, t] of texts) {
        const at = used.get(id) || []; const character = characters[str(t.props.rechtscharakter)];
        const polys = at.flatMap((f) => (!f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []));
        if (!str(t.props.text) && !str(t.props['refText.referenzName'])) continue;
        add({ objektid: id, objekttyp: 'administrativ', beteckning: str(t.props.schluessel), formulering: str(t.props.text) || str(t.props['refText.referenzName']), kategori: !character || character === 'fest' ? H.text : character, etikett: str(t.props.gesetzlicheGrundlage), egenskaper: JSON.stringify({ geltungsbereich: at.length ? at.map((f) => str(f.id)) : 'Plan' }), geometri: polys.length ? place({ type: 'MultiPolygon', coordinates: polys }) : null });
      }

      const area = features.find((f) => f.type === 'BP_Bereich') || { props: {} };
      const town = (Array.isArray(p.gemeinde) ? p.gemeinde : [])[0] || {};
      const antal = {}; for (const r of rows) antal[r.objekttyp] = (antal[r.objekttyp] || 0) + 1;
      const plan = { slag: 'detaljplan', land: 'DE', format: 'bebauungsplan-xplan', objektid: str(plans[0] && plans[0].id), beteckning: str(p.nummer), namn: str(p.name) || 'Bebauungsplan', kommun: str(town.gemeindeName), kommunkod: str(town.ags) || str(town.rs), status: code(STATUS, p.rechtsstand), typ: list(p.planArt).map((c) => code(TYPES, c)).join(', '),
        datumLagakraft: str(p.inkrafttretensDatum).slice(0, 10), datumAntagande: str(p.satzungsbeschlussDatum).slice(0, 10), crs: str(got.crs), xplan: version ? version.toFixed(1) : '', bauNVO: editionOf(area.props) || editionOf(p), antal };
      addPapers(plan, plans[0], features.filter((f) => f.type === 'BP_Bereich')); plan.olast = unread(features, (f) => /^(BP|SO|LP)_/.test(f.type));
      if (systems.size === 1 && !systems.has('NHN') && !systems.has('NN')) plan.hojdsystem = systems.has('DHHN2016') ? 'EPSG:7837' : 'EPSG:5783';
      return { plan, rows, plans: plans.length, sheets: sheetsOf(plans[0], features, /^(BP_Bereich|\w+_Raster\w+)$/) };
    }

    return { sniff, versionOf, read, factsOf, addPapers, sheetsOf, unread, editionOf, characterOf, TOOLS: { str, num, list, said, spoken, code }, TABLES: { CLASSES, ZONES, KINDS, SPECIAL, STATUS, UNSAID, TYPES, BAUWEISE, BEBAUUNG, BORDER, TOPS, FROM }, heightOf, isHeight, OBJECTS, HEADINGS: H, HEIGHTS, GROUND };
  });
})();
