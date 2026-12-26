// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The waste codes for construction and demolition waste (P-2043): chapter 17 of the list of waste and others that are common in demolition, word
 * for word in Swedish, English and German, with the source and the wording they were taken from, which code the app proposes for a material, and the codes of treatment (P-2003).
 *
 * The app only proposes. Whoever produces the waste classifies it (avfallsförordningen 2 kap. 1-3 §§), and a model does not say what a
 * material is contaminated with, so a hazardous code (`*`) is never proposed. The code of a mixture is proposed only when the
 * material is unknown, names several or is known as a mixture, and then `mixed` says so.
 *
 * The code texts are statute text, not the app's own (docs/sv/licenser.md). No code of the ordinance is a requirement on a control
 * plan or a waste management plan: PBL 10 kap. 8 a § asks what waste the measure gives rise to and how it is taken care of.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/waste-codes', [], () => {
    /** Where the texts come from and the wording they had. Read 2026-12-24. */
    const SOURCES = {
      sv: { name: 'Avfallsförordningen (2020:614) bilaga 3', wording: 'SFS 2026:1447', url: 'https://data.riksdagen.se/dokument/sfs-2020-614.html' },
      en: { name: 'Commission Decision 2000/532/EC', wording: '2015-06-01', url: 'https://eur-lex.europa.eu/eli/dec/2000/532' },
      de: { name: 'Entscheidung 2000/532/EG der Kommission', wording: '2015-06-01', url: 'https://eur-lex.europa.eu/eli/dec/2000/532' },
    };
    /** Chapter 17: the code, whether it is hazardous waste (the asterisk), the Swedish and the English text. @type {Array<[string, boolean, string, string]>} */
    const ROWS = [
      ['17 01 01', false, 'Betong.', 'Concrete'],
      ['17 01 02', false, 'Tegel.', 'Bricks'],
      ['17 01 03', false, 'Klinker och keramik.', 'tiles and ceramics'],
      ['17 01 06', true, 'Blandningar eller separata fraktioner av betong, tegel, klinker och keramik som innehåller farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'mixtures of, or separate fractions of concrete, bricks, tiles and ceramics containing hazardous substances'],
      ['17 01 07', false, 'Andra blandningar av betong, tegel, klinker och keramik än de som anges i 17 01 06.', 'mixtures of concrete, bricks, tiles and ceramics other than those mentioned in 17 01 06'],
      ['17 02 01', false, 'Trä.', 'Wood'],
      ['17 02 02', false, 'Glas.', 'Glass'],
      ['17 02 03', false, 'Plast.', 'Plastic'],
      ['17 02 04', true, 'Glas, plast och trä som innehåller eller som är förorenade med farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'glass, plastic and wood containing or contaminated with hazardous substances'],
      ['17 03 01', true, 'Bitumenblandningar som innehåller stenkolstjära och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'bituminous mixtures containing coal tar'],
      ['17 03 02', false, 'Andra bitumenblandningar än de som anges i 17 03 01.', 'bituminous mixtures other than those mentioned in 17 03 01'],
      ['17 03 03', true, 'Stenkolstjära och tjärprodukter.', 'coal tar and tarred products'],
      ['17 04 01', false, 'Koppar, brons, mässing.', 'copper, bronze, brass'],
      ['17 04 02', false, 'Aluminium.', 'Aluminium'],
      ['17 04 03', false, 'Bly.', 'Lead'],
      ['17 04 04', false, 'Zink.', 'Zinc'],
      ['17 04 05', false, 'Järn och stål.', 'iron and steel'],
      ['17 04 06', false, 'Tenn.', 'Tin'],
      ['17 04 07', false, 'Blandade metaller.', 'mixed metals'],
      ['17 04 09', true, 'Metallavfall som är förorenat av farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'metal waste contaminated with hazardous substances'],
      ['17 04 10', true, 'Kablar som innehåller olja, stenkolstjära eller andra farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'cables containing oil, coal tar and other hazardous substances'],
      ['17 04 11', false, 'Andra kablar än de som anges i 17 04 10.', 'cables other than those mentioned in 17 04 10'],
      ['17 05 03', true, 'Jord och sten som innehåller farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'soil and stones containing hazardous substances'],
      ['17 05 04', false, 'Annan jord och sten än den som anges i 17 05 03.', 'soil and stones other than those mentioned in 17 05 03'],
      ['17 05 05', true, 'Muddermassor som innehåller farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'dredging spoil containing hazardous substances'],
      ['17 05 06', false, 'Andra muddermassor än de som anges i 17 05 05.', 'dredging spoil other than those mentioned in 17 05 05'],
      ['17 05 07', true, 'Spårballast som innehåller farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'track ballast containing hazardous substances'],
      ['17 05 08', false, 'Annan spårballast än den som anges i 17 05 07.', 'track ballast other than those mentioned in 17 05 07'],
      ['17 06 01', true, 'Isolermaterial som innehåller asbest och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'insulation materials containing asbestos'],
      ['17 06 03', true, 'Andra isolermaterial som består av eller som innehåller farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'other insulation materials consisting of or containing hazardous substances'],
      ['17 06 04', false, 'Andra isolermaterial än de som anges i 17 06 01 och 17 06 03.', 'insulation materials other than those mentioned in 17 06 01 and 17 06 03'],
      ['17 06 05', true, 'Byggmaterial som innehåller asbest.', 'construction materials containing asbestos'],
      ['17 08 01', true, 'Gipsbaserade byggmaterial som är förorenade med farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'gypsum-based construction materials contaminated with hazardous substances'],
      ['17 08 02', false, 'Andra gipsbaserade byggmaterial än de som anges i 17 08 01.', 'gypsum-based construction materials other than those mentioned in 17 08 01'],
      ['17 09 01', true, 'Bygg- och rivningsavfall som innehåller kvicksilver och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'construction and demolition wastes containing mercury'],
      ['17 09 02', true, 'Bygg- och rivningsavfall som innehåller en PCB-produkt (t.ex. fogmassor, hartsbaserade golv, isolerrutor och kondensatorer som innehåller en PCB-produkt) och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'construction and demolition wastes containing PCB (for example PCB-containing sealants, PCB-containing resin-based floorings, PCB-containing sealed glazing units, PCB-containing capacitors)'],
      ['17 09 03', true, 'Annat bygg- och rivningsavfall (även blandat avfall) som innehåller farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'other construction and demolition wastes (including mixed wastes) containing hazardous substances'],
      ['17 09 04', false, 'Annat blandat bygg- och rivningsavfall än det som anges i 17 09 01-17 09 03.', 'mixed construction and demolition wastes other than those mentioned in 17 09 01, 17 09 02 and 17 09 03'],
    ];
    /** Codes of other chapters that demolition often gives rise to (P-2003): paint and sealants, oils, refrigerants, packaging, electrical waste, batteries. The selection is the app's; the batteries' texts are those of (EU) 2025/934. @type {Array<[string, boolean, string, string]>} */
    const OTHER = [
      ['08 01 11', true, 'Färg- och lackavfall som innehåller organiska lösningsmedel eller andra farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'waste paint and varnish containing organic solvents or other hazardous substances'],
      ['08 01 12', false, 'Annat färg- och lackavfall än det som anges i 08 01 11.', 'waste paint and varnish other than those mentioned in 08 01 11'],
      ['08 01 17', true, 'Avfall från färg- och lackborttagning som innehåller organiska lösningsmedel eller andra farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'wastes from paint or varnish removal containing organic solvents or other hazardous substances'],
      ['08 01 18', false, 'Annat avfall från färg- och lackborttagning än det som anges i 08 01 17.', 'wastes from paint or varnish removal other than those mentioned in 08 01 17'],
      ['08 04 09', true, 'Lim och fogmassa som innehåller organiska lösningsmedel eller andra farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'waste adhesives and sealants containing organic solvents or other hazardous substances'],
      ['08 04 10', false, 'Annat lim och annan fogmassa än de som anges i 08 04 09.', 'waste adhesives and sealants other than those mentioned in 08 04 09'],
      ['13 01 01', true, 'Hydrauloljor som innehåller en PCB-produkt.', 'hydraulic oils, containing PCBs'],
      ['13 02 08', true, 'Andra motor-, transmissions- och smörjoljor.', 'other engine, gear and lubricating oils'],
      ['13 03 01', true, 'Isoler- eller värmeöverföringsoljor som innehåller en PCB-produkt.', 'insulating or heat transmission oils containing PCBs'],
      ['13 07 01', true, 'Eldningsolja och diesel.', 'fuel oil and diesel'],
      ['14 06 01', true, 'Klorfluorkarboner, HCFC, HFC.', 'chlorofluorocarbons, HCFC, HFC'],
      ['15 01 01', false, 'Pappers- och pappförpackningar.', 'paper and cardboard packaging'],
      ['15 01 02', false, 'Plastförpackningar.', 'plastic packaging'],
      ['15 01 03', false, 'Träförpackningar.', 'wooden packaging'],
      ['15 01 04', false, 'Metallförpackningar.', 'metallic packaging'],
      ['15 01 06', false, 'Blandade förpackningar.', 'mixed packaging'],
      ['15 01 07', false, 'Glasförpackningar.', 'glass packaging'],
      ['15 01 10', true, 'Förpackningar som innehåller rester av eller som är förorenade av farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'packaging containing residues of or contaminated by hazardous substances'],
      ['15 02 02', true, 'Absorbermedel, filtermaterial (även oljefilter som inte anges på annan plats), torkdukar och skyddskläder förorenade av farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'absorbents, filter materials (including oil filters not otherwise specified), wiping cloths, protective clothing contaminated by hazardous substances'],
      ['15 02 03', false, 'Andra absorbermedel, filtermaterial, torkdukar och skyddskläder än de som anges i 15 02 02.', 'absorbents, filter materials, wiping cloths and protective clothing other than those mentioned in 15 02 02'],
      ['16 02 09', true, 'Transformatorer och kondensatorer som innehåller en PCB-produkt och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'transformers and capacitors containing PCBs'],
      ['16 02 10', true, 'Annan kasserad utrustning än den som anges i 16 02 09 som innehåller eller som är förorenad av en PCB-produkt och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'discarded equipment containing or contaminated by PCBs other than those mentioned in 16 02 09'],
      ['16 02 11', true, 'Kasserad utrustning som innehåller klorfluorkarboner, HCFC eller HFC och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'discarded equipment containing chlorofluorocarbons, HCFC, HFC'],
      ['16 02 12', true, 'Kasserad utrustning som innehåller fri asbest och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'discarded equipment containing free asbestos'],
      ['16 02 13', true, 'Kasserad utrustning som innehåller andra farliga komponenter än de som anges i 16 02 09-16 02 12 och som enligt 2 kap. 3 § ska anses vara farligt avfall. Farliga komponenter från elektrisk och elektronisk utrustning kan omfatta sådana ackumulatorer och batterier som anges i 16 06 och som är märkta som farliga; kvicksilverbrytare, glas från katodstrålerör och annat aktiverat glas m.m.', 'discarded equipment containing hazardous components other than those mentioned in 16 02 09 to 16 02 12'],
      ['16 02 14', false, 'Annan kasserad utrustning än den som anges i 16 02 09-16 02 13.', 'discarded equipment other than those mentioned in 16 02 09 to 16 02 13'],
      ['16 02 15', true, 'Farliga komponenter som avlägsnats från kasserad utrustning och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'hazardous components removed from discarded equipment'],
      ['16 02 16', false, 'Andra komponenter än de som anges i 16 02 15 som avlägsnats från kasserad utrustning.', 'components removed from discarded equipment other than those mentioned in 16 02 15'],
      ['16 05 04', true, 'Gaser i tryckbehållare (även haloner) som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'gases in pressure containers (including halons) containing hazardous substances'],
      ['16 05 05', false, 'Andra gaser i tryckbehållare än de som anges i 16 05 04.', 'gases in pressure containers other than those mentioned in 16 05 04'],
      ['16 06 01', true, 'Förbrukade blybatterier.', 'waste lead-acid batteries'],
      ['16 06 02', true, 'Förbrukade nickel-kadmiumbatterier.', 'waste nickel-cadmium batteries'],
      ['16 06 03', true, 'Förbrukade kvicksilverhaltiga batterier.', 'waste mercury-containing batteries'],
      ['16 06 04', true, 'Förbrukade alkaliska batterier utom de som anges i 16 06 03.', 'waste alkaline-based batteries (other than those mentioned in 16 06 03)'],
      ['16 06 07', true, 'Förbrukade litiumbaserade batterier.', 'waste lithium-based batteries'],
      ['16 06 13', true, 'Blandade förbrukade batterier.', 'mixed waste batteries'],
      ['16 07 08', true, 'Oljehaltigt avfall.', 'wastes containing oil'],
      ['20 01 21', true, 'Lysrör och annat kvicksilverhaltigt avfall.', 'fluorescent tubes and other mercury-containing waste'],
      ['20 01 23', true, 'Kasserad utrustning som innehåller klorfluorkarboner.', 'discarded equipment containing chlorofluorocarbons'],
      ['20 01 35', true, 'Annan kasserad elektrisk och elektronisk utrustning än den som anges i 20 01 21 och 20 01 23 som innehåller farliga komponenter och som enligt 2 kap. 3 § ska anses vara farligt avfall. Farliga komponenter från elektrisk och elektronisk utrustning kan omfatta sådana ackumulatorer och batterier som anges i 16 06 och som är märkta som farliga; kvicksilverbrytare, glas från katodstrålerör och annat aktiverat glas m.m.', 'discarded electrical and electronic equipment other than those mentioned in 20 01 21 and 20 01 23 containing hazardous components'],
      ['20 01 36', false, 'Annan kasserad elektrisk och elektronisk utrustning än den som anges i 20 01 21, 20 01 23 och 20 01 35.', 'discarded electrical and electronic equipment other than those mentioned in 20 01 21, 20 01 23 and 20 01 35'],
      ['20 01 37', true, 'Trä som innehåller farliga ämnen och som enligt 2 kap. 3 § ska anses vara farligt avfall.', 'wood containing hazardous substances'],
      ['20 01 38', false, 'Annat trä än det som anges i 20 01 37.', 'wood other than that mentioned in 20 01 37'],
      ['20 01 42', true, 'Förbrukade batterier som ingår i 16 06 01-16 06 04, 16 06 08-16 06 11 eller 16 06 14 och blandade förbrukade batterier som innehåller dessa förbrukade batterier, inklusive de som anges i 16 06 07.', 'waste batteries included in 16 06 01 to 16 06 04, 16 06 08 to 16 06 11 or 16 06 14 and mixed waste batteries containing those waste batteries including also 16 06 07'],
      ['20 01 43', true, 'Förbrukade litiumbaserade batterier som ingår i 16 06 07.', 'waste lithium-based batteries included in 16 06 07.'],
      ['20 01 44', false, 'Andra förbrukade batterier än de som anges i 20 01 42 och 20 01 43.', 'waste batteries other than those mentioned in 20 01 42 and 20 01 43'],
    ];
    /**
     * The German texts of the codes, word for word from the same decision (the consolidated text of 2015-06-01; the batteries from (EU) 2025/934), without the
     * footnotes' numbers. Germany's own list (Abfallverzeichnis-Verordnung) has the same codes. Read 2026-12-26. @type {Record<string, string>}
     */
    const GERMAN = {
      '17 01 01': 'Beton',
      '17 01 02': 'Ziegel',
      '17 01 03': 'Fliesen und Keramik',
      '17 01 06': 'Gemische aus oder getrennte Fraktionen von Beton, Ziegeln, Fliesen und Keramik, die gefährliche Stoffe enthalten',
      '17 01 07': 'Gemische aus Beton, Ziegeln, Fliesen und Keramik mit Ausnahme derjenigen, die unter 17 01 06 fallen',
      '17 02 01': 'Holz',
      '17 02 02': 'Glas',
      '17 02 03': 'Kunststoff',
      '17 02 04': 'Glas, Kunststoff und Holz, die gefährliche Stoffe enthalten oder durch gefährliche Stoffe verunreinigt sind',
      '17 03 01': 'kohlenteerhaltige Bitumengemische',
      '17 03 02': 'Bitumengemische mit Ausnahme derjenigen, die unter 17 03 01 fallen',
      '17 03 03': 'Kohlenteer und teerhaltige Produkte',
      '17 04 01': 'Kupfer, Bronze, Messing',
      '17 04 02': 'Aluminium',
      '17 04 03': 'Blei',
      '17 04 04': 'Zink',
      '17 04 05': 'Eisen und Stahl',
      '17 04 06': 'Zinn',
      '17 04 07': 'gemischte Metalle',
      '17 04 09': 'Metallabfälle, die durch gefährliche Stoffe verunreinigt sind',
      '17 04 10': 'Kabel, die Öl, Kohlenteer oder andere gefährliche Stoffe enthalten',
      '17 04 11': 'Kabel mit Ausnahme derjenigen, die unter 17 04 10 fallen',
      '17 05 03': 'Boden und Steine, die gefährliche Stoffe enthalten',
      '17 05 04': 'Boden und Steine mit Ausnahme derjenigen, die unter 17 05 03 fallen',
      '17 05 05': 'Baggergut, das gefährliche Stoffe enthält',
      '17 05 06': 'Baggergut mit Ausnahme desjenigen, das unter 17 05 05 fällt',
      '17 05 07': 'Gleisschotter, der gefährliche Stoffe enthält',
      '17 05 08': 'Gleisschotter mit Ausnahme desjenigen, der unter 17 05 07 fällt',
      '17 06 01': 'Dämmmaterial, das Asbest enthält',
      '17 06 03': 'anderes Dämmmaterial, das aus gefährlichen Stoffen besteht oder solche Stoffe enthält',
      '17 06 04': 'Dämmmaterial mit Ausnahme desjenigen, das unter 17 06 01 und 17 06 03 fällt',
      '17 06 05': 'asbesthaltige Baustoffe',
      '17 08 01': 'Baustoffe auf Gipsbasis, die durch gefährliche Stoffe verunreinigt sind',
      '17 08 02': 'Baustoffe auf Gipsbasis mit Ausnahme derjenigen, die unter 17 08 01 fallen',
      '17 09 01': 'Bau- und Abbruchabfälle, die Quecksilber enthalten',
      '17 09 02': 'Bau- und Abbruchabfälle, die PCB enthalten (z. B. PCB-haltige Dichtungsmassen, PCB-haltige Bodenbeläge auf Harzbasis, PCB-haltige Isolierverglasungen, PCB-haltige Kondensatoren)',
      '17 09 03': 'sonstige Bau- und Abbruchabfälle (einschließlich gemischte Abfälle), die gefährliche Stoffe enthalten',
      '17 09 04': 'gemischte Bau- und Abbruchabfälle mit Ausnahme derjenigen, die unter 17 09 01, 17 09 02 und 17 09 03 fallen',
      '08 01 11': 'Farb- und Lackabfälle, die organische Lösemittel oder andere gefährliche Stoffe enthalten',
      '08 01 12': 'Farb- und Lackabfälle mit Ausnahme derjenigen, die unter 08 01 11 fallen',
      '08 01 17': 'Abfälle aus der Farb- oder Lackentfernung, die organische Lösemittel oder andere gefährliche Stoffe enthalten',
      '08 01 18': 'Abfälle aus der Farb- oder Lackentfernung mit Ausnahme derjenigen, die unter 08 01 17 fallen',
      '08 04 09': 'Klebstoff- und Dichtmassenabfälle, die organische Lösemittel oder andere gefährliche Stoffe enthalten',
      '08 04 10': 'Klebstoff- und Dichtmassenabfälle mit Ausnahme derjenigen, die unter 08 04 09 fallen',
      '13 01 01': 'Hydrauliköle, die PCB enthalten',
      '13 02 08': 'andere Maschinen-, Getriebe- und Schmieröle',
      '13 03 01': 'Isolier- und Wärmeübertragungsöle, die PCB enthalten',
      '13 07 01': 'Heizöl und Diesel',
      '14 06 01': 'Fluorchlorkohlenwasserstoffe, HFCKW, HFKW',
      '15 01 01': 'Verpackungen aus Papier und Pappe',
      '15 01 02': 'Verpackungen aus Kunststoff',
      '15 01 03': 'Verpackungen aus Holz',
      '15 01 04': 'Verpackungen aus Metall',
      '15 01 06': 'gemischte Verpackungen',
      '15 01 07': 'Verpackungen aus Glas',
      '15 01 10': 'Verpackungen, die Rückstände gefährlicher Stoffe enthalten oder durch gefährliche Stoffe verunreinigt sind',
      '15 02 02': 'Aufsaug- und Filtermaterialien (einschließlich Ölfilter a. n. g.), Wischtücher und Schutzkleidung, die durch gefährliche Stoffe verunreinigt sind',
      '15 02 03': 'Aufsaug- und Filtermaterialien, Wischtücher und Schutzkleidung mit Ausnahme derjenigen, die unter 15 02 02 fallen',
      '16 02 09': 'Transformatoren und Kondensatoren, die PCB enthalten',
      '16 02 10': 'gebrauchte Geräte, die PCB enthalten oder damit verunreinigt sind, mit Ausnahme derjenigen, die unter 16 02 09 fallen',
      '16 02 11': 'gebrauchte Geräte, die Fluorchlorkohlenwasserstoffe, HFCKW, HFKW enthalten',
      '16 02 12': 'gebrauchte Geräte, die freies Asbest enthalten',
      '16 02 13': 'gefährliche Bauteile enthaltende gebrauchte Geräte mit Ausnahme derjenigen, die unter 16 02 09 bis 16 02 12 fallen',
      '16 02 14': 'gebrauchte Geräte mit Ausnahme derjenigen, die unter 16 02 09 bis 16 02 13 fallen',
      '16 02 15': 'aus gebrauchten Geräten entfernte gefährliche Bauteile',
      '16 02 16': 'aus gebrauchten Geräten entfernte Bauteile mit Ausnahme derjenigen, die unter 16 02 15 fallen',
      '16 05 04': 'gefährliche Stoffe enthaltende Gase in Druckbehältern (einschließlich Halonen)',
      '16 05 05': 'Gase in Druckbehältern mit Ausnahme derjenigen, die unter 16 05 04 fallen',
      '16 06 01': 'Blei-Säure-Altbatterien',
      '16 06 02': 'Nickel-Cadmium-Altbatterien',
      '16 06 03': 'Quecksilber enthaltende Altbatterien',
      '16 06 04': 'Alkali-Altbatterien (mit Ausnahme derjenigen, die unter 16 06 03 fallen)',
      '16 06 07': 'Lithium-Altbatterien',
      '16 06 13': 'gemischte Altbatterien',
      '16 07 08': 'ölhaltige Abfälle',
      '20 01 21': 'Leuchtstoffröhren und andere quecksilberhaltige Abfälle',
      '20 01 23': 'gebrauchte Geräte, die Fluorchlorkohlenwasserstoffe enthalten',
      '20 01 35': 'gebrauchte elektrische und elektronische Geräte, die gefährliche Bauteile enthalten, mit Ausnahme derjenigen, die unter 20 01 21 und 20 01 23 fallen',
      '20 01 36': 'gebrauchte elektrische und elektronische Geräte mit Ausnahme derjenigen, die unter 20 01 21, 20 01 23 und 20 01 35 fallen',
      '20 01 37': 'Holz, das gefährliche Stoffe enthält',
      '20 01 38': 'Holz mit Ausnahme desjenigen, das unter 20 01 37 fällt',
      '20 01 42': 'Altbatterien, die unter 16 06 01 bis 16 06 04, 16 06 08 bis 16 06 11 oder 16 06 14 fallen, und gemischte Altbatterien, die diese Altbatterien umfassen, einschließlich 16 06 07',
      '20 01 43': 'unter 16 06 07 fallende Lithium-Altbatterien',
      '20 01 44': 'Altbatterien mit Ausnahme derjenigen, die unter 20 01 42 und 20 01 43 fallen',
    };
    /** @param {Array<[string, boolean, string, string]>} rows @returns {Array<{code: string, hazardous: boolean, sv: string, en: string, de: string}>} */
    const listOf = (rows) => rows.map(([code, hazardous, sv, en]) => ({ code, hazardous, sv, en, de: GERMAN[code] }));
    const CODES = listOf(ROWS); const ALL = CODES.concat(listOf(OTHER));
    const BY_CODE = new Map(ALL.map((c) => [c.code, c]));
    /** Whether a hazardous code holds only when the substances reach the limits (2 kap. 3 §), so that the waste is to be tried. @param {any} v */
    const tried = (v) => { const c = get(v); return !!c && c.hazardous && /2 kap\. 3 §/.test(c.sv); };
    /** What becomes of the waste, as the final account tells it: the app's own order. `interim` is no end: what follows is not known. */
    const OUTCOMES = ['reuse', 'recycling', 'backfilling', 'energy', 'recovery', 'incineration', 'landfill', 'disposal', 'interim'];
    /**
     * How the waste is treated: the codes R 1-R 13 (avfallsförordningen bilaga 1, directive 2008/98/EC annex II) and D 1-D 15 (bilaga 2, annex I), their
     * main text, and the outcomes each can be. The outcomes are the app's proposal and no statute text; with several the person says which. D 11 is forbidden and has none.
     * @type {Array<{code: string, outcomes: string[], sv: string, en: string, de: string}>}
     */
    const TREATMENTS = [
      { code: 'R 1', outcomes: ['energy'], sv: 'Användning främst som bränsle eller annan energikälla.', en: 'Use principally as a fuel or other means to generate energy', de: 'Hauptverwendung als Brennstoff oder als anderes Mittel der Energieerzeugung' },
      { code: 'R 2', outcomes: ['recycling'], sv: 'Återställande eller regenerering av lösningsmedel.', en: 'Solvent reclamation/regeneration', de: 'Rückgewinnung/Regenerierung von Lösemitteln' },
      { code: 'R 3', outcomes: ['reuse', 'recycling', 'backfilling'], sv: 'Materialåtervinning eller återställande av organiska ämnen som inte används som lösningsmedel.', en: 'Recycling/reclamation of organic substances which are not used as solvents (including composting and other biological transformation processes)', de: 'Recycling/Rückgewinnung organischer Stoffe, die nicht als Lösemittel verwendet werden (einschließlich der Kompostierung und sonstiger biologischer Umwandlungsverfahren)' },
      { code: 'R 4', outcomes: ['reuse', 'recycling'], sv: 'Materialåtervinning eller återställande av metaller eller metallföreningar.', en: 'Recycling/reclamation of metals and metal compounds', de: 'Recycling/Rückgewinnung von Metallen und Metallverbindungen' },
      { code: 'R 5', outcomes: ['reuse', 'recycling', 'backfilling'], sv: 'Materialåtervinning eller återställande av andra oorganiska material.', en: 'Recycling/reclamation of other inorganic materials', de: 'Recycling/Rückgewinnung von anderen anorganischen Stoffen' },
      { code: 'R 6', outcomes: ['recycling'], sv: 'Regenerering av syror eller baser.', en: 'Regeneration of acids or bases', de: 'Regenerierung von Säuren und Basen' },
      { code: 'R 7', outcomes: ['recovery'], sv: 'Återvinning av komponenter som används för att minska föroreningar.', en: 'Recovery of components used for pollution abatement', de: 'Wiedergewinnung von Bestandteilen, die der Bekämpfung von Verunreinigungen dienen' },
      { code: 'R 8', outcomes: ['recovery'], sv: 'Återvinning av katalysatorkomponenter.', en: 'Recovery of components from catalysts', de: 'Wiedergewinnung von Katalysatorenbestandteilen' },
      { code: 'R 9', outcomes: ['recycling'], sv: 'Omraffinering av olja eller annan återanvändning av olja.', en: 'Oil re-refining or other reuses of oil', de: 'Erneute Ölraffination oder andere Wiederverwendungen von Öl' },
      { code: 'R 10', outcomes: ['recovery'], sv: 'Markspridning med positiva effekter på jordbruket eller ekologin.', en: 'Land treatment resulting in benefit to agriculture or ecological improvement', de: 'Aufbringung auf den Boden zum Nutzen der Landwirtschaft oder zur ökologischen Verbesserung' },
      { code: 'R 11', outcomes: ['reuse', 'recycling', 'backfilling', 'recovery'], sv: 'Användning av avfall som har uppkommit genom någon sådan hantering som avses i R 1-R 10.', en: 'Use of waste obtained from any of the operations numbered R 1 to R 10', de: 'Verwendung von Abfällen, die bei einem der unter R 1 bis R 10 aufgeführten Verfahren gewonnen werden' },
      { code: 'R 12', outcomes: ['interim'], sv: 'Utväxling av avfall som ska bli föremål för någon sådan hantering som avses i R 1-R 11.', en: 'Exchange of waste for submission to any of the operations numbered R 1 to R 11', de: 'Austausch von Abfällen, um sie einem der unter R 1 bis R 11 aufgeführten Verfahren zu unterziehen' },
      { code: 'R 13', outcomes: ['interim'], sv: 'Lagring av avfall före någon sådan hantering som avses i R 1-R 12.', en: 'Storage of waste pending any of the operations numbered R 1 to R 12 (excluding temporary storage, pending collection, on the site where the waste is produced)', de: 'Lagerung von Abfällen bis zur Anwendung eines der unter R 1 bis R 12 aufgeführten Verfahren (ausgenommen zeitweilige Lagerung – bis zur Sammlung – auf dem Gelände der Entstehung der Abfälle)' },
      { code: 'D 1', outcomes: ['landfill'], sv: 'Deponering på eller under markytan.', en: 'Deposit into or on to land (e.g. landfill, etc.)', de: 'Ablagerungen in oder auf dem Boden (z.B. Deponien usw.)' },
      { code: 'D 2', outcomes: ['disposal'], sv: 'Behandling i markbädd.', en: 'Land treatment (e.g. biodegradation of liquid or sludgy discards in soils, etc.)', de: 'Behandlung im Boden (z.B. biologischer Abbau von flüssigen oder schlammigen Abfällen im Erdreich usw.)' },
      { code: 'D 3', outcomes: ['disposal'], sv: 'Djupinjicering.', en: 'Deep injection (e.g. injection of pumpable discards into wells, salt domes or naturally occurring repositories, etc.)', de: 'Verpressung (z.B. Verpressung pumpfähiger Abfälle in Bohrlöcher, Salzdome oder natürliche Hohlräume usw.)' },
      { code: 'D 4', outcomes: ['disposal'], sv: 'Invallning.', en: 'Surface impoundment (e.g. placement of liquid or sludgy discards into pits, ponds or lagoons, etc.)', de: 'Oberflächenaufbringung (z.B. Ableitung flüssiger oder schlammiger Abfälle in Gruben, Teiche oder Lagunen usw.)' },
      { code: 'D 5', outcomes: ['landfill'], sv: 'Särskilt utformad markdeponering.', en: 'Specially engineered landfill (e.g. placement into lined discrete cells which are capped and isolated from one another and the environment, etc.)', de: 'Speziell angelegte Deponien (z.B. Ablagerung in abgedichteten, getrennten Räumen, die gegeneinander und gegen die Umwelt verschlossen und isoliert werden, usw.)' },
      { code: 'D 6', outcomes: ['disposal'], sv: 'Utsläpp till andra vatten än hav och oceaner.', en: 'Release into a water body except seas/oceans', de: 'Einleitung in ein Gewässer mit Ausnahme von Meeren/Ozeanen' },
      { code: 'D 7', outcomes: ['disposal'], sv: 'Utsläpp till hav eller oceaner.', en: 'Release to seas/oceans including sea-bed insertion', de: 'Einleitung in Meere/Ozeane einschließlich Einbringung in den Meeresboden' },
      { code: 'D 8', outcomes: ['interim'], sv: 'Biologisk behandling som inte omfattas av någon annan punkt i denna bilaga och som leder till en slutprodukt i form av en förening eller blandning som bortskaffas med någon sådan hantering som anges i D 1-D 12.', en: 'Biological treatment not specified elsewhere in this Annex which results in final compounds or mixtures which are discarded by means of any of the operations numbered D 1 to D 12', de: 'Biologische Behandlung, die nicht an anderer Stelle in diesem Anhang beschrieben ist und durch die Endverbindungen oder Gemische entstehen, die mit einem der unter D 1 bis D 12 aufgeführten Verfahren entsorgt werden' },
      { code: 'D 9', outcomes: ['interim'], sv: 'Fysikalisk kemisk behandling som inte omfattas av någon annan punkt i denna bilaga och som leder till en slutprodukt i form av en förening eller blandning som bortskaffas med någon sådan hantering som anges i D 1-D 12 (t.ex. avdunstning, torkning eller kalcinering).', en: 'Physico-chemical treatment not specified elsewhere in this Annex which results in final compounds or mixtures which are discarded by means of any of the operations numbered D 1 to D 12 (e.g. evaporation, drying, calcination, etc.)', de: 'Chemisch-physikalische Behandlung, die nicht an anderer Stelle in diesem Anhang beschrieben ist und durch die Endverbindungen oder Gemische entstehen, die mit einem der unter D 1 bis D 12 aufgeführten Verfahren entsorgt werden (z.B. Verdampfen, Trocknen, Kalzinieren usw.)' },
      { code: 'D 10', outcomes: ['incineration'], sv: 'Förbränning på land.', en: 'Incineration on land', de: 'Verbrennung an Land' },
      { code: 'D 11', outcomes: [], sv: 'Förbränning till havs.', en: 'Incineration at sea', de: 'Verbrennung auf See' },
      { code: 'D 12', outcomes: ['landfill'], sv: 'Permanent lagring.', en: 'Permanent storage (e.g. emplacement of containers in a mine, etc.)', de: 'Dauerlagerung (z.B. Lagerung von Behältern in einem Bergwerk usw.)' },
      { code: 'D 13', outcomes: ['interim'], sv: 'Sammansmältning eller blandning före en hantering som anges i D 1-D 12.', en: 'Blending or mixing prior to submission to any of the operations numbered D 1 to D 12', de: 'Vermengung oder Vermischung vor Anwendung eines der unter D 1 bis D 12 aufgeführten Verfahren' },
      { code: 'D 14', outcomes: ['interim'], sv: 'Omförpackning före något sådant bortskaffande som anges i D 1-D 13.', en: 'Repackaging prior to submission to any of the operations numbered D 1 to D 13', de: 'Neuverpacken vor Anwendung eines der unter D 1 bis D 13 aufgeführten Verfahren' },
      { code: 'D 15', outcomes: ['interim'], sv: 'Lagring före något sådant bortskaffande som anges i D 1-D 14.', en: 'Storage pending any of the operations numbered D 1 to D 14 (excluding temporary storage, pending collection, on the site where the waste is produced)', de: 'Lagerung bis zur Anwendung eines der unter D 1 bis D 14 aufgeführten Verfahren (ausgenommen zeitweilige Lagerung – bis zur Sammlung – auf dem Gelände der Entstehung der Abfälle)' },
    ];
    /** @param {any} v `R 4`, `r4` @returns {{code: string, outcomes: string[], sv: string, en: string, de: string}|null} */
    const treatment = (v) => { const m = /^\s*([RD])\s*(\d{1,2})\s*$/i.exec(String(v || '')); return (m && TREATMENTS.find((x) => x.code === `${m[1].toUpperCase()} ${Number(m[2])}`)) || null; };
    /** The outcome of a treatment: the one it has, else the person's when it is one of those it can be, else ''. @param {any} v @param {any} [said] */
    const outcomeOf = (v, said) => { const x = treatment(v); return !x ? '' : x.outcomes.length === 1 ? x.outcomes[0] : x.outcomes.includes(String(said)) ? String(said) : ''; };
    /** The six ways to transport waste that NFS 2020:5 4 § names. */
    const TRANSPORTS = ['road', 'rail', 'sea', 'air', 'inland', 'pipeline'];
    /** The code of a waste fraction (analysis/inventory) as a whole: the mixture's for mineral, metal and what the rules leave open. */
    const WHOLE = { tra: '17 02 01', glas: '17 02 02', plast: '17 02 03', metall: '17 04 07', mineral: '17 01 07', gips: '17 08 02', ovrigt: '17 09 04' };
    /** The codes that stand for a mixture. */
    const MIXED = new Set(['17 01 07', '17 04 07', '17 09 04']);
    /**
     * The codes of one material within a fraction, by the words that name it, in the Nordic languages, English and German: `word` the whole
     * word, `edge` at its start or end, `any` anywhere.
     * @type {Record<string, Array<{code: string, word?: string[], edge?: string[], any?: string[]}>>}
     */
    const MATERIALS = {
      mineral: [
        { code: '17 01 01', any: ['beton', 'concrete', 'steyp'] },
        { code: '17 01 02', edge: ['tegl'], any: ['tegel', 'brick', 'tiili', 'ziegel'] },
        { code: '17 01 03', edge: ['kakel', 'fliese', 'fliesen'], any: ['klinker', 'clinker', 'keramik', 'ceramic', 'keraami', 'steinzeug', 'steingut'] },
        { code: '17 05 04', word: ['sten', 'stein', 'stone', 'kivi', 'sandsten', 'sandstone', 'sandstein'], any: ['natursten', 'naturstein', 'granit', 'marmor', 'marble', 'kalksten', 'limestone', 'kalkstein', 'skiffer', 'slate', 'schiefer'] },
      ],
      metall: [
        { code: '17 04 01', edge: ['brons', 'bronze'], any: ['koppar', 'kobber', 'copper', 'kupfer', 'kupari', 'mässing', 'messing', 'brass'] },
        { code: '17 04 02', any: ['aluminium', 'aluminum'] },
        { code: '17 04 03', word: ['bly', 'lead', 'lyijy', 'blei'] },
        { code: '17 04 04', word: ['sink'], edge: ['zink', 'zinc'] },
        { code: '17 04 05', edge: ['stål', 'stál', 'steel', 'stahl', 'eisen', 'järn', 'jern', 'iron', 'teräs', 'rauta'], any: ['rostfri', 'stainless'] },
        { code: '17 04 06', word: ['tenn', 'tina', 'zinn'] },
      ],
      ovrigt: [
        { code: '17 03 02', any: ['bitum', 'asfalt', 'asphalt', 'takpapp', 'dachpappe', 'kattohuopa'] },
        { code: '17 06 04', word: ['stenull', 'steinull', 'steinuld', 'stenuld', 'glasull', 'glassull', 'glasuld', 'steinwolle', 'glaswolle', 'rockwool'], any: ['mineralull', 'mineraluld', 'mineralvilla', 'mineralwolle', 'dämmstoff', 'dämmung', 'dämmplatte', 'vuorivilla', 'lasivilla', 'isolering', 'isolasjon', 'insulation', 'mineral wool', 'glass wool', 'stone wool', 'rock wool'] },
      ],
    };
    const wordsOf = (/** @type {any} */ s) => String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    /** The codes of the materials a text names. @param {string} fraction @param {any} text @returns {string[]} */
    function named(fraction, text) {
      const words = wordsOf(text); const line = words.join(' ');
      return (MATERIALS[fraction] || []).filter((m) => (m.any || []).some((x) => line.includes(x))
        || words.some((w) => (m.word || []).includes(w) || (m.edge || []).some((x) => w.startsWith(x) || w.endsWith(x)))).map((m) => m.code);
    }
    /** Words for substances that make waste hazardous: a material named so gets no ordinary code of its own, and is to be examined. */
    const SUSPECT = /asbest|eternit|(^| )pcb|kreosot|creosote|stenkolstjär|coal tar|(^| )(?:steinkohlen|kohlen)?teer|kvicksilver|mercury|quecksilber|holzschutzmittel|(^| )(?:kmf|pak)( |$)/;
    /** @param {any[]} texts */
    const suspect = (...texts) => texts.some((x) => SUSPECT.test(wordsOf(x).join(' ')));
    /**
     * The code to propose for a material of a fraction. A fraction with one code gives that; otherwise the material's category decides
     * when it names one material, and then its name. Nothing named, or several, gives the mixture's code with `mixed` true.
     * @param {string} fraction one of analysis/inventory FRACTIONS @param {any} [name] @param {any} [category]
     * @returns {{code: string, mixed: boolean}}
     */
    function propose(fraction, name, category) {
      const whole = WHOLE[fraction] || WHOLE.ovrigt;
      if (suspect(name, category)) return { code: whole, mixed: MIXED.has(whole) };
      for (const text of [category, name]) {
        const hits = named(fraction, text);
        if (hits.length === 1) return { code: hits[0], mixed: false };
        if (hits.length > 1) return { code: whole, mixed: true };
      }
      return { code: whole, mixed: MIXED.has(whole) };
    }
    /** A code of the list, written `17 01 01` with or without the asterisk and the spaces, or null. @param {any} v @returns {{code: string, hazardous: boolean, sv: string, en: string, de: string}|null} */
    function get(v) {
      const digits = String(v || '').replace(/[\s*]/g, '');
      return (/^\d{6}$/.test(digits) && BY_CODE.get(digits.replace(/(\d\d)(?=\d)/g, '$1 '))) || null;
    }
    /** The fraction of avfallsförordningen 3 kap. 19 § that a code of the list belongs with. @param {any} v @returns {string|null} */
    function fractionOf(v) {
      const c = get(v);
      if (!c) return null;
      const whole = Object.keys(WHOLE).find((f) => WHOLE[f] === c.code);
      if (whole) return whole;
      return /^17 0(1|5 0[34])/.test(c.code) ? 'mineral' : c.code.startsWith('17 04') && !['17 04 10', '17 04 11'].includes(c.code) ? 'metall' : c.code === '17 08 01' ? 'gips' : 'ovrigt';
    }
    /** A code as it is written, with the asterisk of a hazardous one. @param {any} v */
    const written = (v) => { const c = get(v); return c ? c.code + (c.hazardous ? '*' : '') : String(v || ''); };
    /** A code's or a treatment's text in a language, without its full stop. @param {any} x one of ALL or TREATMENTS @param {string} lang */
    const textIn = (x, lang) => String((['sv', 'de'].includes(lang) && x[lang]) || x.en).replace(/\.$/, '');
    /** The text of a code, in the reader's language and in English where it has none, without its full stop. @param {any} v @param {string} [lang] */
    const textOf = (v, lang = 'sv') => { const c = get(v); return c ? textIn(c, lang) : ''; };

    return { SOURCES, CODES, ALL, WHOLE, MIXED, OUTCOMES, TREATMENTS, TRANSPORTS, tried, treatment, outcomeOf, propose, suspect, get, fractionOf, written, textOf, textIn };
  });
})();
