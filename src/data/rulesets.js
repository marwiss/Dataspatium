// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The register of rule sets (P-1501, F664): every law, regulation, standard and classification system the app rests on, by country and
 * subject, with its edition, the days it holds between, where it is read, whether its text may be shipped, and the figures it carries.
 * Checks and calculations take their limits from here, so that a figure stands in one place with its source; data/ruleset-choice says
 * which set the workspace uses, and data/country which country. A new edition is a new entry and the old one stays, so that an older
 * case is still tried by its own rules.
 *
 * What a set is:
 * - `id`, unique; `key`, the edition's short name within its country and subject; `country`, a scope of data/country (INT: everywhere);
 * - `subject`, one of SUBJECTS; `name`, the edition as it is cited; `from` the first day it holds and `before` the day from which a
 *   case that comes in may no longer use it (YYYY-MM-DD; absent: no such day);
 * - `terms`: 'act' (an act's text is free to use), 'name' (a licensed standard or system: only its name and edition stand in the app)
 *   'figures' (an authority's requirements: their numbers and figures stand in the app, never their text or drawings, B-316) or 'app' (the app's own assumption, no rule);
 * - `acts`: the acts it consists of, as the statute book's service names them, with the day each came into force and its address;
 * - `read`: the day the text was last read in the original for the app; absent, nobody has noted that it was;
 * - `values`: the figures checks ask for. A set without them is known by name only: `has` is false and nothing is tried against it.
 * - `coming`: rules on their way that replace the set, in words (rulesets.coming.<id>);
 * - `cases`: which cases may use an older edition, in words (rulesets.cases.<id>); `together`: the sets that are only used together;
 * - `measured`: the measures the app takes by a licensed standard whose text does not stand here (SS 21054, B-290); no new ones are added.
 * The larger tables a set needs (Fgeo per municipality) and the words of its sections stay beside what reads them (presets/energi,
 * data/rule-library, data/floor-area-check). Where each figure was read is told in the module that uses it. The inventory behind the
 * register: every subject and what the other countries have. Pure: reads and fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rulesets', [], () => {
    /** The subjects, in the order they are listed. */
    const SUBJECTS = ['area', 'permit', 'application', 'access', 'safety', 'fire', 'daylight', 'air', 'workair', 'work', 'guard', 'acoustics', 'energy', 'climate', 'lifecycle', 'waste', 'control', 'ventilation', 'classification', 'heights', 'road', 'rail'];
    /** Subjects whose sets hold only where the person has chosen them: whether a building has workplaces a model does not say. */
    const OPTIONAL = ['work'];
    /** What the app names and never tries, by country and subject: its criteria are free to read but may not be used in a product without the owner's leave. @type {Record<string, Record<string, string[]>>} */
    const UNTRIED = { DE: { lifecycle: ['QNG (Qualitätssiegel Nachhaltiges Gebäude)'] } };
    const bfs = (/** @type {string} */ no, /** @type {string} */ from, of = no) => ({ id: 'BFS' + no.replace(':', '-'), name: 'BFS ' + no, from, url: `https://rinfo.boverket.se/BFS${of.replace(':', '-')}/pdf/BFS${no.replace(':', '-')}.pdf` }); // an amendment lies with the regulation it amends, `of`
    /** Boverket's rules of 2025 and the older ones that may still be used for a case from before 2026-07-01 (BFS 2024:14 points 1–3). */
    const NEW = '2025-07-01'; const OLD = '2026-07-01';
    const bbr = (/** @type {string} */ subject, /** @type {string} */ part, /** @type {Record<string, any>} */ values) => ({ id: `se-${subject}-bbr`, key: 'bbr', country: 'SE', subject, name: `BBR 30 avsnitt ${part}`, before: OLD, cases: 'bbr', together: 'bbr', terms: 'act', read: '2026-12-23',
      acts: [{ id: 'BFS2011-6', name: 'BFS 2011:6', from: '', url: 'https://rinfo.boverket.se/BFS2011-6/pdf/BFS2024-5.pdf', amended: 'BFS 2024:5', amendedFrom: '2025-01-01' }], values });
    const PBL = { id: 'SFS2010-900', name: 'PBL (2010:900)', from: '', url: 'https://data.riksdagen.se/dokument/sfs-2010-900.text' };
    const PBF = { id: 'SFS2011-338', name: 'PBF (2011:338)', from: '', url: 'https://data.riksdagen.se/dokument/sfs-2011-338.text' };
    const RETS = 'https://www.retsinformation.dk/eli/lta/';
    const AX = 'https://www.regeringen.ax/alandsk-lagstiftning/alex/';
    // The acts of the other countries that carry rules in several subjects (P-1504); `short`: what a section is cited by.
    const TEK17 = { id: 'FOR-2017-06-19-840', name: 'TEK17 (FOR-2017-06-19-840)', short: 'TEK17', from: '2017-07-01', url: 'https://lovdata.no/forskrift/2017-06-19-840' };
    const BR18 = [{ id: 'BEK2019-1399', name: 'BEK nr 1399 af 12/12/2019', short: 'BR18', from: '2020-01-01', url: RETS + '2019/1399' }, { id: 'BR18', name: 'bygningsreglementet.dk', from: '', url: 'https://www.bygningsreglementet.dk/' }];
    const finlex = (/** @type {string} */ no) => { const [n, year] = no.split('/'); return { id: `FI${year}-${n}`, name: no, from: '2018-01-01', url: `https://www.finlex.fi/fi/lainsaadanto/${year}/${n}` }; };
    const IS112 = { id: 'IS2012-112', name: 'Byggingarreglugerð nr. 112/2012', from: '', url: 'https://island.is/reglugerdir/nr/0112-2012' };
    // Guidance that goes with an act: another solution may do, and its text is not free to give again (`guide`, P-1534).
    const DIBK = 'https://www.dibk.no/regelverk/byggteknisk-forskrift-tek17/';
    const VTEK = { id: 'NO-VTEK17', name: 'Veiledning til TEK17', from: '2017-07-01', url: DIBK + '11/iv/11-13' };
    const DKFIRE = { id: 'DK-BR18-5-VEJL', name: 'Vejledning til BR18 kap. 5, kapitel 2 (08.02.2021)', from: '2021-02-08', url: 'https://www.bygningsreglementet.dk/tekniske-bestemmelser/05/vejledninger/generel_brand/kapitel-2/' };
    // P-1766, read 2026-12-25: what the rooms are asked for in the guidance to § 13-8, and the guidance's chapters on the spread of fire and on the rescue service.
    const VTEK8 = Object.assign({}, VTEK, { id: 'NO-VTEK17-13-8', name: 'Veiledning til TEK17 § 13-8', url: DIBK + '13/v/13-8' });
    const DKSPREAD = { id: 'DK-BR18-5-4-VEJL', name: 'Vejledning til BR18 kap. 5, kapitel 4 (15.01.2021)', from: '2021-01-15', url: 'https://www.bygningsreglementet.dk/tekniske-bestemmelser/05/vejledninger/generel_brand/kapitel-4/' };
    const DKRESCUE = { id: 'DK-BR18-5-5-VEJL', name: 'Vejledning til BR18 kap. 5, kapitel 5 (04.03.2021)', from: '2021-03-04', url: 'https://www.bygningsreglementet.dk/tekniske-bestemmelser/05/vejledninger/generel_brand/kapitel-5/' };
    const BK17 = { id: 'FO2016-72', name: 'Kunngerð nr. 72 frá 27. juni 2016', short: 'BK17', from: '2017-01-01', url: 'https://logir.fo/kunngerd/72-fra-27-06-2016-um-um-bygningskunngerd-2017' };
    const FIAIR = { id: 'FI-IV-OPAS-2019', name: 'Opas asuinrakennusten ilmanvaihdon mitoitukseen (30.11.2019)', from: '2019-11-30', url: 'https://ym.fi/rakentamismaaraykset' };
    const BR06 = { id: 'GL2006-13', name: 'Hjemmestyrets bekendtgørelse nr. 13 af 18. august 2006', short: 'BR06', from: '2006-09-01', url: 'https://nalunaarutit.gl/groenlandsk-lovgivning/2006/bkg-13-2006?sc_lang=da' };
    const YM413 = [{ id: 'FI-YM-4-13', name: 'YMa 4/13', from: '2013-06-01', url: 'https://www.finlex.fi/fi/viranomaiset/maarayskokoelmat/ymparistoministerio/2013/40799' }, { id: 'FI-YM-2-17', name: 'YMa 2/17', from: '2017-06-01', url: 'https://www.finlex.fi/fi/viranomaiset/maarayskokoelmat/ymparistoministerio/2017/43242' }];
    const AXBBS = { id: 'AX2015-5', name: 'LF 2015:5', from: '', url: AX + '20155', amended: '2025/55', amendedFrom: '2025-09-01' };
    /** One of a country's sets with figures. @param {string} country @param {string} subject @param {string} key @param {string} name @param {any[]} acts @param {Record<string, any>} values @param {string} [from] */
    const set = (country, subject, key, name, acts, values, from) => Object.assign({ id: `${country.toLowerCase()}-${subject}-${key}`, key, country, subject, name, terms: 'act', read: '2026-12-23', acts, values }, from ? { from } : {});
    // An energy frame's kinds (analysis/energy-frame): one figure each, and Finland's by the order of its classes.
    const flat = (/** @type {Record<string, number>} */ by) => Object.fromEntries(Object.entries(by).map(([k, base]) => [k, [{ base }]]));
    const every = (/** @type {string[]} */ kinds, /** @type {any} */ v) => Object.fromEntries(kinds.map((k) => [k, v]));
    const evalue = (/** @type {string} */ source, /** @type {string} */ weighed, /** @type {number[]} */ w, /** @type {any[]} */ l, /** @type {number} */ more) => {
      const rest = ['row', 'flats', 'office', 'trade', 'lodging', 'school', 'sport', 'hospital'];
      return { source, weighed, weights: { el: w[0], heat: w[1], cool: w[2], bio: w[3], fossil: w[4] },
        kinds: Object.assign({ house: [{ from: 50, least: true, to: 150, base: l[0][0], times: l[0][1] }, { from: 150, to: 600, base: l[1][0], times: l[1][1] }, { from: 600, base: l[2] }] }, flat(Object.fromEntries(rest.map((k, i) => [k, l[3 + i]]))), { none: [] }),
        // A school of at most 1 000 m²; then the share for solid timber, of a house to 150 m² and over; then row houses with a heating network of three buildings or more.
        adds: [{ id: 'little', to: 1000, kinds: { school: more } }, { id: 'timber', ask: true, share: true, split: 150, kinds: Object.assign({ house: [0.2, 0.15] }, every(rest, 0.1)) }, { id: 'net', ask: true, kinds: { row: more } }] };
    };
    // Finland's reference values for the heat loss (analysis/heat-loss), the same in both decrees: warm spaces, half-warm ones and movable buildings, and holiday homes; `timber`: solid timber of 180 mm (130 in a holiday home).
    // `leak`: x of the leaking air by the storeys; `glass`: the windows' share of the floor area over ground and at most of the facade; `share`: of the reference, what the loss may be.
    const heatloss = (/** @type {string} */ source, /** @type {string} */ structuralSource, /** @type {number} */ share) => ({ source, structuralSource, share, q50: 2, back: 0.55, glass: { share: 0.15, facade: 0.5 }, leak: { 1: 35, 2: 24, 3: 20, 5: 15 },
      ref: { warm: { wall: 0.17, timber: 0.4, roof: 0.09, crawl: 0.17, ground: 0.16, opening: 1 }, half: { wall: 0.26, timber: 0.6, roof: 0.14, crawl: 0.26, ground: 0.24, opening: 1.4 }, cabin: { wall: 0.24, timber: 0.8, roof: 0.15, crawl: 0.19, ground: 0.24, opening: 1.4 } },
      structural: { wall: { house: 0.12, flats: 0.14 }, roof: 0.07, ground: 0.1, opening: 0.7, q50: 0.6, back: 0.65, sfp: 1.5 } });
    // 868/2026 6 §: kg CO₂e/m² heated net area a year, by the classes of the E-value, with the shares it adds in its own order.
    const emission = (/** @type {any} */ frame) => ({ source: '868/2026 6 §', kinds: Object.assign({ house: [{ from: 50, least: true, to: 150, base: 19.15, times: -0.057 }, { from: 150, to: 600, base: 11.204, times: -0.004 }, { from: 600, base: 8.8 }], none: [] },
      flat({ row: 10.1, flats: 7, office: 7.2, trade: 9, lodging: 13.7, school: 8.1, sport: 8.1, hospital: 25.2 })),
      adds: frame.adds.map((/** @type {any} */ a) => (a.id === 'timber' ? a : Object.assign({}, a, { share: true, kinds: every(Object.keys(a.kinds), 0.05) }))) });
    // 4/13 5 § as amended by 2/17, and 869/2026 5 §: what a renewed system must reach. The yearly heat recovery and the fans' power are the decrees' own; the rest is the same in both.
    const systems = (/** @type {string} */ source, /** @type {number} */ back, /** @type {number} */ supply, /** @type {number} */ exhaust, /** @type {number} */ air) => ({ source, back, supply, exhaust, air, ratio: 0.8, least: 0.73, pump: 2.4, aid: 2.5 });
    // 1010/2017 28 § and 868/2026 32 §: U of what parts a cooled cold room, or a half-warm one, from the rest.
    const between = (/** @type {string} */ source, /** @type {number} */ heated) => Object.assign({ source, cold: { part: 0.27, door: 1.4 }, half: { part: 0.6, opening: 2.8 } }, heated ? { heated } : {});
    // `wording` on an act: a text of its own (rulesets.wording.*) says which wording was read and what was not looked at; the act's words are not repeated, as the terms of the site it was read at speak against it or are not clear (P-2961).
    // Hesse's building act as it stands after the third amendment (in force 2025-10-14). The official gazette was searched issue by issue up to 2026-12-22 (nr. 127): no later change to the act was found.
    const HBO = { id: 'DE-HE-HBO2018', name: 'Hessische Bauordnung (HBO) vom 28. Mai 2018', short: 'HBO', from: '2025-10-14', url: 'https://wirtschaft.hessen.de/sites/wirtschaft.hessen.de/files/2025-11/hbo_broschuere_stand_oktober_2025-baupaket_i_2.pdf', amended: 'GVBl. 2025 Nr. 66', amendedFrom: '2025-10-14', wording: 'HE' };
    const hessen = (/** @type {string} */ subject, /** @type {string} */ part, /** @type {any} */ values, /** @type {string[]} */ standards = []) => Object.assign({ id: `de-he-${subject}-hbo2025`, key: 'hbo2025', country: 'DE', state: 'HE', subject, name: `HBO ${part}, Oktober 2025`, from: '2025-10-14', terms: 'act', read: '2026-12-25', coming: 'baupaket2', acts: [HBO], values }, standards.length ? { standards } : {});
    // The act before that amendment, for a case from before its day (P-2771). The official amending act says what it changed, and the consolidated text of 2020 with the chamber of architects' list of later changes that nothing else the app counts by did.
    const HBO_BEFORE = { id: 'DE-HE-HBO2018-2025-05', name: 'Hessische Bauordnung (HBO) vom 28. Mai 2018', short: 'HBO', from: '2018-07-07', url: 'https://www.akh.de/fileadmin/Beratung/Recht/Gesetze/HBO/HBO-2020.pdf', amended: 'GVBl. 2025 Nr. 29', amendedFrom: '2025-05-15', wording: 'HE' };
    /** The set before the amendment; `as`: whose rules in data/rule-tables it goes by, as their figures are the same. */
    const hessenBefore = (/** @type {string} */ subject, /** @type {string} */ part, /** @type {any} */ values, /** @type {string[]} */ standards = []) => Object.assign({ id: `de-he-${subject}-hbo2018`, key: 'hbo2018', country: 'DE', state: 'HE', subject, name: `HBO ${part}, vor Oktober 2025`, from: '2018-07-07', before: '2025-10-14', terms: 'act', read: '2026-12-26', acts: [HBO_BEFORE], values: Object.assign({}, values, values.rules ? { as: `de-he-${subject}-hbo2025` } : {}) }, standards.length ? { standards } : {});
    // North Rhine-Westphalia and Bavaria (P-2768), read 2026-12-26 in the states' own collections. NRW: the sections counted by read the same in the text of 2024-01-01 and in that of 2026-09-01, compared sentence by sentence. Bavaria: only the text in force from 2026-05-01 was at hand.
    const NRW = { id: 'DE-NW-BAUO2018', name: 'Bauordnung für das Land Nordrhein-Westfalen (BauO NRW 2018)', short: 'BauO NRW', from: '2024-01-01', url: 'https://recht.nrw.de', amended: 'GV. NRW. 2026 S. 537', amendedFrom: '2026-09-01' };
    const BAYERN = { id: 'DE-BY-BAYBO', name: 'Bayerische Bauordnung (BayBO)', short: 'BayBO', from: '2026-05-01', url: 'https://www.gesetze-bayern.de/Content/Document/BayBO', amended: '', amendedFrom: '2026-05-01' };
    // Baden-Württemberg and Lower Saxony, read 2026-12-26. BW: the act's new full text in the official gazette; what stood in the regulation LBOAVO is in the act since June 2025. NI: section by section in the state's own collection NI-VORIS, where each says since when it reads so; § 2 is the latest of those counted by.
    const LBO_BW = { id: 'DE-BW-LBO', name: 'Landesbauordnung für Baden-Württemberg (LBO)', short: 'LBO BW', from: '2026-03-16', url: 'https://www.landtag-bw.de/files/live/sites/LTBW/files/dokumente/gesetzblaetter/2026/GBl2026044.pdf', amended: 'GBl. 2026 Nr. 44', amendedFrom: '2026-03-16', wording: 'BW' };
    const NBAUO = { id: 'DE-NI-NBAUO', name: 'Niedersächsische Bauordnung (NBauO)', short: 'NBauO', from: '2025-07-01', url: 'https://voris.wolterskluwer-online.de/browse/document/919d9cd8-c18b-3a6e-a487-6caca4e62097', amended: '', amendedFrom: '2026-12-17', wording: 'NI' };
    const DVO_NBAUO = { id: 'DE-NI-DVONBAUO', name: 'Durchführungsverordnung zur Niedersächsischen Bauordnung (DVO-NBauO)', short: 'DVO-NBauO', from: '2022-06-01', url: 'https://voris.wolterskluwer-online.de/browse/document/ea3b178e-a1f4-3df9-80b2-377125be46ac', amended: '', amendedFrom: '2022-06-01', wording: 'NI' };
    /** A subject's sets in those two. @param {string} subject @param {[string, any]} bw @param {[string, any]} ni @param {string[]} [standards] */
    const nextStates = (subject, bw, ni, standards = []) => [[LBO_BW, 'BW', bw, 'lbobw', []], [NBAUO, 'NI', ni, 'nbauo', subject === 'permit' ? [] : [DVO_NBAUO]]].map((/** @type {any} */ [a, state, [part, values], key, more]) => Object.assign({ id: `de-${state.toLowerCase()}-${subject}-${key}`, key, country: 'DE', state, subject, name: `${a.short} ${part}`, from: a.from, terms: 'act', read: '2026-12-26', acts: [a].concat(more), values }, standards.length ? { standards } : {}));
    /** A subject's sets in the two states. @param {string} subject @param {[string, any]} nw the sections and the figures @param {[string, any]} by @param {string[]} [standards] */
    const twoStates = (subject, nw, by, standards = []) => [[NRW, 'NW', nw, 'baunrw2018'], [BAYERN, 'BY', by, 'baybo']].map((/** @type {any} */ [a, state, [part, values], key]) => Object.assign({ id: `de-${state.toLowerCase()}-${subject}-${key}`, key, country: 'DE', state, subject, name: `${a.short} ${part}`, from: a.from, terms: 'act', read: '2026-12-26', acts: [a], values }, standards.length ? { standards } : {}));
    // Saxony, Berlin, Hamburg, Rhineland-Palatinate and Brandenburg (P-2923), read 2026-12-26. SN: every version in the state's own collection compared: the sections counted by read the same since June 2022. BE: the Senate's
    // synopsis of the amending act; an amendment after it is not looked at. HH: the new act in the official gazette and every later issue of it. RP: the ministry's unofficial synopses one after another, as the state's portal
    // does not let itself be read by a machine. BB: the state's own collection; what a Vollgeschoss is stands in the act of 2008 (BbgBO § 88 (2)).
    const MORE = /** @type {Record<string, [string, any]>} */ ({
      SN: ['saechsbo', { id: 'DE-SN-SAECHSBO', name: 'Sächsische Bauordnung (SächsBO)', short: 'SächsBO', from: '2022-06-08', url: 'https://www.revosax.sachsen.de/vorschrift/1779-Saechsische-Bauordnung', amended: 'SächsGVBl. 2026 S. 420', amendedFrom: '2026-12-23' }],
      BE: ['bauobln', { id: 'DE-BE-BAUOBLN', name: 'Bauordnung für Berlin (BauO Bln)', short: 'BauO Bln', from: '2026-07-23', url: 'https://www.berlin.de/sen/stadt/_assets/service/rechtsvorschriften/bereich-bauen/synopseaendbauobln_durchgeb.pdf', amended: 'GVBl. 2026 S. 692', amendedFrom: '2026-07-23', wording: 'BE' }],
      HH: ['hbauo', { id: 'DE-HH-HBAUO', name: 'Hamburgische Bauordnung (HBauO) vom 6. Januar 2025', short: 'HBauO', from: '2026-01-01', url: 'https://www.luewu.de/wp-content/uploads/2025/08/GVBL_HH_2025-2.pdf', amended: 'HmbGVBl. 2026 Nr. 29 S. 243', amendedFrom: '2026-09-09', wording: 'HH' }],
      RP: ['lbauorp', { id: 'DE-RP-LBAUO', name: 'Landesbauordnung Rheinland-Pfalz (LBauO)', short: 'LBauO RP', from: '2026-01-01', url: 'https://mkbwk.rlp.de/fileadmin/07/Bilder/Themen/Baurecht_und_Bautechnik/Bauvorschriften/Bauordnungsrecht/Synopse_LBauO.pdf', amended: 'GVBl. 2025 S. 672', amendedFrom: '2026-01-01' }],
      BB: ['bbgbo', { id: 'DE-BB-BBGBO', name: 'Brandenburgische Bauordnung (BbgBO)', short: 'BbgBO', from: '2026-06-30', url: 'https://bravors.brandenburg.de/gesetze/bbgbo_2016', amended: 'GVBl. I 2026 Nr. 20', amendedFrom: '2026-06-30' }],
      // Bremen: the act as promulgated in the gazette (2024 no. 60) and the act changing it from 2027 (2026 no. 93), which leaves the figures held here. Thuringia: the act in the gazette, from the parliament's documents, and the act of 2026-07-06, which
      // changes it for the first time and none of the figures held here; an issue after that of 2026-07-23 is not looked at. What a Vollgeschoss is stands in ThürBO § 100 (2).
      HB: ['bremlbo', { id: 'DE-HB-BREMLBO', name: 'Bremische Landesbauordnung (BremLBO)', short: 'BremLBO', from: '2024-07-01', url: 'https://www.gesetzblatt.bremen.de', amended: 'Brem.GBl. 2026 S. 623', amendedFrom: '2027-01-01', wording: 'HB' }],
      TH: ['thuerbo', { id: 'DE-TH-THUERBO', name: 'Thüringer Bauordnung (ThürBO) vom 2. Juli 2024', short: 'ThürBO', from: '2024-07-19', url: 'https://parldok.thueringer-landtag.de/ParlDok/dokument/98016/gesetz_und_verordnungsblatt_nr_9_2024.pdf', amended: 'GVBl. 2026 S. 150', amendedFrom: '2026-07-24', wording: 'TH' }],
    });
    /** A subject's sets in those seven. @param {string} subject @param {Record<string, [string, any]>} parts the sections and the figures by state @param {string[]} [standards] */
    const moreStates = (subject, parts, standards = []) => Object.entries(parts).map(([state, [part, values]]) => { const [key, a] = MORE[state]; return Object.assign({ id: `de-${state.toLowerCase()}-${subject}-${key}`, key, country: 'DE', state, subject, name: `${a.short} ${part}`, from: a.from, terms: 'act', read: '2026-12-26', acts: [a], values }, standards.length ? { standards } : {}); });
    const ASR = (/** @type {string} */ no, /** @type {string} */ from, /** @type {string} */ amended, /** @type {string} */ amendedFrom) => ({ id: 'DE-ASR-' + no, name: 'ASR ' + no, short: 'ASR ' + no, from, url: `https://vorschriften.bgn-branchenwissen.de/daten/tr/asr_${no.toLowerCase().replace('.', '_')}/titel.htm`, amended, amendedFrom });
    const names = (/** @type {string} */ country, /** @type {string} */ subject, /** @type {string[]} */ list) => list.map((name) => ({ id: `${country}-${subject}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), key: name, country, subject, name, terms: 'name' }));

    // The line of a road by its reference speed (data/road-rules): the first of a pair is asked of a new road, the second holds when one is rebuilt, or for the transition curves with the client's approval. `bus`: the crest where a bus decides, the only figures that differ between the editions.
    const byVr = (/** @type {string} */ rule, /** @type {any[]} */ rows) => ({ rule, by: Object.fromEntries([120, 110, 100, 90, 80, 70, 60, 50, 40, 30].map((vr, i) => [vr, rows[i]]).filter(([, x]) => x)) });
    // Markings (P-2173): the same figures in both editions, compared. Lines as [width, dash, gap], whole without the last two; the measures of the symbols as they stand in the
    // figures, for data/road-symbols to reckon the outlines from. TSFS 2010:171 (Transportstyrelsen; its first form, no amendments in its register 2026-12-24) gives the lines across and how much of the triangle is filled.
    // `warning` is M3, whose dash and width the regulation gives and whose gap neither it nor VGU does: the gap is left out, for the one who paints to say.
    const markedLines = (/** @type {string} */ road, /** @type {string} */ rule, /** @type {any} */ lines) => ({ road, rule, lines }); const whole = (/** @type {number} */ w) => [w, null, null]; const own = { warning: 'TSFS 2010:171 2 kap. 8 §, K237689' };
    const warned = (/** @type {string} */ road, /** @type {string} */ rule, /** @type {any} */ lines) => ({ road, rule, lines: Object.assign({}, lines, { warning: [lines.centre[0], 9, null] }), rules: own });
    const MARKING = {
      lines: [
        markedLines('motorway', 'K237669, K237675', { edge: whole(0.3), lane: [0.15, 3, 9], ramp: [0.3, 3, 3] }), markedLines('divided', 'K237669', { edgeLeft: whole(0.3), edgeRight: whole(0.2), lane: [0.15, 3, 9], ramp: [0.3, 3, 3] }),
        warned('rural', 'K237669', { edge: [0.15, 1, 2], centre: [0.15, 3, 9], ramp: [0.3, 3, 3] }), warned('ruralQuiet', 'K237669', { edge: [0.1, 1, 2], centre: [0.1, 3, 9], ramp: [0.3, 3, 3] }),
        warned('urbanFast', 'K237675', { edge: [0.1, 1, 2], centre: [0.1, 3, 9], ramp: [0.2, 3, 3] }), warned('urbanSlow', 'K237675', { edge: [0.1, 1, 2], centre: [0.1, 3, 3], ramp: [0.2, 3, 3] }),
      ],
      symbols: {
        ahead: { rule: 'K237772', apart: { rule: 'K237770', by: { 5: 20, 7.5: 25 } }, by: { 5: { shaft: 0.2, wing: 0.3, stem: 3, tip: 2 }, 7.5: { shaft: 0.2, wing: 0.3, stem: 5.5, tip: 2 } } },
        turn: { rule: 'K237772', apart: { rule: 'K237770', by: { 5: 20, 7.5: 25 } }, by: { 5: { shaft: 0.2, reach: 0.5, wing: 0.3, stem: 2.7, rise: 0.8, low: 0.5, foot: 0.7, top: 0.8 }, 7.5: { shaft: 0.2, reach: 0.5, wing: 0.3, stem: 4.7, rise: 0.8, low: 0.5, foot: 1.2, top: 1.3 } } },
        change: { rule: 'K237777', rows: { rule: 'K237776', by: { 70: [20, 40, 60], 90: [25, 50, 75, 100] } }, by: { 7.5: { length: 7.5, shaft: 0.3, straight: 2.4, radius: 7.5, off: 1.05, head: 2, base: 1.5, angle: 70 } } },
        yield: { rule: 'K237763, TSFS 2010:171 4 kap. 1 §', by: { 3: { length: 3, base: 2, side: 0.1, fill: 0.5 }, 6: { length: 6, base: 2, side: 0.1, fill: 1 } } },
        stopline: { rule: 'TSFS 2010:171 3 kap. 4 §', wide: 0.4 }, giveway: { rule: 'TSFS 2010:171 3 kap. 7 §', height: 0.7, base: 0.5, gap: 0.5 }, crossing: { rule: 'TSFS 2010:171 3 kap. 9 §, K237749', wide: 0.5, gap: 0.5, least: 2.5, leastFast: 4 },
      },
      // M9: the slant is `lean` along the road for one across it, and past `long` metres outside a town the stripes lie `far` apart.
      hatch: { rule: 'K237725', lean: 2, clear: 0.2, long: 100, by: { town: { apart: 3, far: null, wide: 0.2, tip: 1, border: 0.2 }, road: { apart: 3, far: 6, wide: 0.4, tip: 1.5, border: 0.3 }, motorway: { apart: 3, far: 6, wide: 0.4, tip: 2, border: 0.3 } } },
    };
    const vgu = (/** @type {number[]} */ bus) => ({ marking: MARKING, line: {
      tilted: byVr('K236231', [[1200, 1200], [900, 700], [700, 550], [550, 400], [400, 300], [300, 250], [250, 150], [150, 100], [100, 60], [60, 30]]),
      level: byVr('K236233', [[5400], [4600], [3900], [3200], [2600], [2100], [1600], [1200]]),
      transition: byVr('K236255', [[1300], [1160, 1020], [1020, 660], [660, 570], [570, 480], [480, 390], [390, 300], [300, 210], [140, 90], [70, 40]]),
      clothoid: byVr('K236256', [[325], [290, 255], [255, 220], [220, 190], [190, 160], [160, 130], [130, 100], [100, 70], [70, 45], [45, 25]]),
      crestLong: byVr('K236342', [[12000], [8300], [5600, 4700], [4800, 3900], [3100, 2300], [1900, 1300], [1100, 700], [600, 400], [400, 300], [400, 300]]),
      crestShort: byVr('K236342', [[2700], [2300], [1900, 1600], [1600, 1300], [1300, 1000], [1000, 800], [800, 600], [600, 400], [400, 250], [400, 250]]),
      sagDark: byVr('K236342', [[4500], [4500], [4500, 4400], [3800, 3300], [2900, 2400], [2200, 1700], [1500, 1100], [1000, 600], [600], [600]]),
      sagLit: byVr('K236342', [[2700], [2300], [1900, 1600], [1600, 1300], [1300, 1000], [1000, 800], [800, 600], [600, 400], [400, 250], [400, 250]]),
      bus: { rule: 'K236342', by: { 100: bus[0], 90: bus[0], 80: bus[1], 70: bus[2], 60: bus[3] } },
      kinds: { rule: 'K236223' }, compound: { rule: 'K236236', steps: [{ over: 1000, most: 2 }, { over: 500, most: 1.7 }, { over: 0, most: 1.5 }] }, reverse: { rule: 'K236237', radius: 2500 }, grade: { rule: 'K236356', most: [0.06, 0.08] },
    } });

    // The line of a track by its speed (data/rail-rules), heights in millimetres. The tables by the trains' category (1 to 10) and by the highest speed they hold for; of a pair the first is the normal figure and the second the exceptional one.
    const ten = (/** @type {Array<number|null>} */ first, /** @type {number|null} */ rest) => Array.from({ length: 10 }, (_x, i) => (i < first.length ? first[i] : rest));
    const TRACK = {
      balance: { rule: 'K30512', factor: 11.8 }, radius: { rule: 'K30495, K30501', least: 150, most: 99000 }, applied: { rule: 'K30514–K30523', least: 20, most: 160, step: 5, tight: { radius: 290, less: 50, by: 1.5 } },
      deficiency: { rule: 'K30530', steps: [[250, [100, 130, 153, 165, 180, 210, 225, 245, 275, 300]], [300, ten([null, null, 130, 130, 130], 153)], [360, ten([null, null], 100)]], spike: [80, 100] }, excess: { rule: 'K30537', most: 100 },
      transition: { rule: 'K30547–K30549' }, length: { rampRule: 'K242467, K30555', curveRule: 'K30561, K30566', margin: 1.3, twist: 2.5, qa: ten([6, 5, 5, 5, 4.78], 4), qb: ten([6, 5, 5, 5, 4], 3.5) },
      between: { rule: 'K30570, K165459', least: 20, by: 4 }, jump: { rule: 'K30574, K30577', main: [[230, 25], [360, 20]], side: [[100, 100], [230, 85], [360, 20]] },
      grade: { rule: 'K30591', freight: [0.01, 0.0125], passenger: [0.025], parking: [0.002] },
      vertical: { rule: 'K30600, K30602, K30605', by: [0.3, 0.175], main: [3000, 2000], side: [600, 900], ramp: 5000, freeRule: 'K30597, K30598', free: [[40, 0.002], [160, 0.001], [360, 0.0005]], length: 20 },
    };

    /**
     * @typedef {{id: string, key: string, country: string, subject: string, name: string, from?: string, before?: string, terms: string, read?: string, measured?: boolean, cases?: string, coming?: string, together?: string,
     *   acts?: Array<{id: string, name: string, from: string, url: string, amended?: string, amendedFrom?: string}>, values?: Record<string, any>}} RuleSet
     */
    /** The sets of a country and subject stand oldest first. @type {RuleSet[]} */
    const SETS = [
      // ---- Sweden ----
      { id: 'se-area-ss21054', key: 'ss21054', country: 'SE', subject: 'area', name: 'SS 21054:2020', terms: 'name',
        // The app measures by these (B-290). A floor counts where the room is `high` over at least `wide`, and as far past that line; `wall`: into a thick inner wall from each side.
        // Building area (6.3.1, 6.4.2): a part whose underside is over `cantilever` does not count, unless it is under `overhangTop` and reaches more than `overhangReach` out; an eave to `eave`; parts under `low`.
        measured: { high: 1.9, wide: 0.6, wall: 0.15, cantilever: 3, eave: 0.5, overhangTop: 5, overhangReach: 1.5, low: 0.6 } },
      { id: 'se-permit-2025', key: '2025', country: 'SE', subject: 'permit', name: 'PBL 9 kap. (2025:974)', from: '2025-12-01', terms: 'act', read: '2026-12-23', acts: [PBL, PBF],
        values: {
          // 4–5 §§: a complementary building without a permit, its area, ridge and the plot's sum, in a detailed plan and outside one.
          complement: { plan: { area: 30, ridge: 4, total: 45 }, outside: { area: 50, ridge: 4.5, total: 65 } },
          // 99 and 99 a §§, PBF 6 kap. 5 §: the weeks to decide in and the most they may be extended by.
          weeks: { usual: { weeks: 10, more: 10 }, solar: { weeks: 10, more: 2 }, heat: { weeks: 4, more: 0 }, notification: { weeks: 4, more: 4 } },
        } },
      { id: 'se-application-2026-712', key: 'sfs2026-712', country: 'SE', subject: 'application', name: 'PBL 9 kap. 86 § (2026:712)', before: '2027-03-01', terms: 'act', read: '2026-12-23', acts: [PBL] },
      { id: 'se-application-2026-2154', key: 'sfs2026-2154', country: 'SE', subject: 'application', name: 'PBL 9 kap. 86–88 §§ (2026:2154)', from: '2027-03-01', terms: 'act', read: '2026-12-23', acts: [PBL] },
      bbr('access', '3', { rules: true }),
      { id: 'se-access-bfs2024', key: 'bfs2024', country: 'SE', subject: 'access', name: 'BFS 2024:12, 2024:13', from: NEW, terms: 'act', read: '2026-12-23', acts: [bfs('2024:12', NEW), bfs('2024:13', NEW), bfs('2026:4', '2026-07-01')],
        values: { rules: true } },
      bbr('safety', '8', { rules: true, headroom: 2 }),
      { id: 'se-safety-bfs2024', key: 'bfs2024', country: 'SE', subject: 'safety', name: 'BFS 2024:9', from: NEW, terms: 'act', read: '2026-12-23', acts: [bfs('2024:9', NEW)], values: { rules: true, headroom: 2 } },
      // Table 5:331 and the advice under it. 5:22: the storeys above which class 0 is due, the building area, and the people in an assembly hall in and over the ground storey that ask for class 0.
      bbr('fire', '5', { rules: true, escape: { 1: 45, 3: 45, '5B': 45, '2A': 30, '2B': 30, 4: 30, '5A': 30, '5C': 30, '2C': 15 }, sprinkler: { any: 4 / 3, '2C': 2 }, level: 4,
        classArea: 200, classStoreys: 16, classPeople: { '2B': { upper: 1000 }, '2C': { ground: 600, upper: 300 } } }),
      { id: 'se-fire-bfs2024', key: 'bfs2024', country: 'SE', subject: 'fire', name: 'BFS 2024:7', from: NEW, terms: 'act', read: '2026-12-23', acts: [Object.assign(bfs('2024:7', NEW), { amended: 'BFS 2025:10', amendedFrom: '2025-12-01' })],
        values: {
          rules: true,
          // 7 kap. 19, 21 and 22 §§: the longest way to an exit by occupancy class, what sprinklers lengthen it by, and what a metre of level counts as.
          escape: { 1: 45, 3: 45, '5B': 45, '2A': 30, '2B': 30, 4: 30, '5A': 30, '5C': 30, '2C': 15 }, sprinkler: { any: 4 / 3, '2C': 2 }, level: 4,
          // 2 kap. 7 and 8 §§: the building area above which two storeys make class 2.
          classArea: 200,
        } },
      // One per cent at a point of the room that a licensed standard says where to take: no share of the room's area to hold against.
      bbr('daylight', '6:322', { factor: 1 }),
      { id: 'se-daylight-bfs2024', key: 'bfs2024', country: 'SE', subject: 'daylight', name: 'BFS 2024:8', from: NEW, terms: 'act', read: '2026-12-23', acts: [bfs('2024:8', NEW)], values: { factor: 1, share: 0.5 } },
      bbr('air', '6:25', { area: 0.35 }),
      { id: 'se-air-bfs2024', key: 'bfs2024', country: 'SE', subject: 'air', name: 'BFS 2024:8', from: NEW, terms: 'act', read: '2026-12-23', acts: [bfs('2024:8', NEW)], values: { area: 0.35, person: 4 } },
      { id: 'se-workair-afs2023', key: 'afs2023', country: 'SE', subject: 'workair', name: 'AFS 2023:12', terms: 'act', read: '2026-12-23', values: { area: 0.35, person: 7 } },
      // Table 7:21d, of apartment buildings' stairwells and corridors only; for premises BBR points to a licensed standard.
      bbr('acoustics', '7', { stairwell: 1.5, corridor: 1 }),
      { id: 'se-acoustics-bfs2024', key: 'bfs2024', country: 'SE', subject: 'acoustics', name: 'BFS 2024:10', from: NEW, terms: 'act', read: '2026-12-23', acts: [bfs('2024:10', NEW)], values: { reverberation: 0.5 } },
      { id: 'se-energy-bbr29', key: 'bbr29', country: 'SE', subject: 'energy', name: 'BBR 29', before: '2027-10-01', cases: 'bbr29', terms: 'act', read: '2026-12-20', acts: [{ id: 'BFS2020-4', name: 'BFS 2020:4', from: '', url: '' }],
        // Tables 9:2a (Um by kind of building) and 9:92 (U per part of an alteration).
        values: { um: { house1: 0.30, house2: 0.30, multi: 0.40, premises: 0.50, small: 0.33 }, alter: { roof: 0.13, wall: 0.18, floor: 0.15, window: 1.2, door: 1.2 } } },
      { id: 'se-energy-bfs2026', key: 'bfs2026', country: 'SE', subject: 'energy', name: 'BFS 2026:9', from: '2026-10-01', terms: 'act', read: '2026-12-20', acts: [bfs('2026:9', '2026-10-01'), ...[['13', '2027-01-01'], ['14', '2028-01-01'], ['15', '2029-01-01'], ['16', '2030-01-01'], ['17', '2033-01-01']].map(([no, from]) => bfs('2026:' + no, from, '2026:9'))],
        values: {
          // 2 kap. 10 § (BFS 2026:13): solar technology in a new building whose premises have more than so many m² of temperature-controlled area; `must`: the day from which no case may leave it out.
          solar: { area: 1500, from: '2027-01-01', must: '2027-10-01' },
          // 2 kap. 3 §: from these days a case's new building follows table 2 and not table 1, one owned by a public body (BFS 2026:14) and every one (BFS 2026:16); older provisions hold for a case from before the day.
          zero: { owned: '2028-01-01', all: '2030-01-01' },
          // 3 kap. 3 b § (BFS 2026:14): solar technology at a larger alteration, over `solar.area` of premises. 4 kap. 3 § (BFS 2026:14 and 2026:15): in a standing building of premises owned by a public body, over so many m² from each day. No transition. From 2030 dwellings with comfort cooling count in 2 kap. 10 § (BFS 2026:16).
          solarAltered: '2028-01-01', solarOwned: [['2028-01-01', 2000, 'BFS 2026:14'], ['2029-01-01', 1500, 'BFS 2026:15']], solarCooled: '2030-01-01',
          // 4 kap. 1 a § with annex 2 table 7 (BFS 2026:16 and, lower, 2026:17): Etal's limit for a standing building of premises, no dwelling house; `home`: dwellings under half of it.
          standing: [
            { from: '2030-01-01', home: [51, 93], office: [62, 142], education: [68, 161], hospital: [118, 120], lodging: [116, 185], sport: [75, 185], retail: [95, 122], other: [54, 185] },
            { from: '2033-01-01', home: [48, 79], office: [53, 114], education: [59, 124], hospital: [102, 89], lodging: [104, 144], sport: [66, 145], retail: [82, 94], other: [44, 143] },
          ],
          // Annex 2, tables 4 and 6.
          um: { house1: 0.30, house2: 0.40, multi: 0.40, premises: 0.50, small: null }, alter: { roof: 0.13, wall: 0.18, floor: 0.15, window: 1.1, door: 1.1 },
          // 1 kap. 3 §: the least area the rules hold for, m²; 1 kap. 5 §: a space heated to more than so many °C is part of Atemp; annex 1 table 1: the weights per carrier.
          smallest: 50, warm: 10, weights: { el: 1.8, heat: 0.7, cool: 0.6, bio: 0.6, fossil: 1.8 },
          // Annex 2, tables 1–3: Etal's limit a + b · Fgeo; a house's three rows are under 90 m², under 130 m² and larger.
          etal: {
            1: { house: [[20, 80], [19, 76], [18, 72]], multi: [40, 35], office: [29, 46], education: [38, 44], hospital: [78, 45], lodging: [72, 30], sport: [42, 48], retail: [58, 41], other: [16, 28] },
            2: { house: [[18, 72], [18, 68], [17, 64]], multi: [39, 29], office: [27, 41], education: [36, 38], hospital: [74, 37], lodging: [70, 22], sport: [40, 41], retail: [55, 34], other: [15, 25] },
            3: { house: [[23, 96], [21, 89], [20, 80]], multi: [41, 42], office: [34, 59], education: [42, 59], hospital: [81, 50], lodging: [78, 53], sport: [46, 68], retail: [62, 49], other: [22, 55] },
          },
          // Annex 2, table 5: Pel's limit a + b · Fgeo; a house under 130 m² has b · 130/Atemp.
          pel: { house: [11, 18], multi: [13, 10], office: [1, 12], education: [4, 17], hospital: [9, 13], lodging: [13, 10], sport: [9, 15], retail: [5, 14], other: [3, 7] },
        } },
      { id: 'se-climate-bfs2021', key: 'bfs2021', country: 'SE', subject: 'climate', name: 'BFS 2021:7', terms: 'act', read: '2026-12-23', acts: [bfs('2021:7', '')], values: { declaration: true } },
      { id: 'se-waste-pbl', key: 'pbl', country: 'SE', subject: 'waste', name: 'PBL 10 kap. 8 a §', from: '2026-07-01', terms: 'act', read: '2026-12-23', acts: [PBL], values: { inventory: true } },
      { id: 'se-control-pbl', key: 'pbl', country: 'SE', subject: 'control', name: 'PBL 10 kap. 6 §', terms: 'act', read: '2026-12-23', acts: [PBL], values: { plan: true } },
      { id: 'se-ventilation-ovk', key: 'ovk', country: 'SE', subject: 'ventilation', name: 'BFS 2011:16 (BFS 2025:6)', terms: 'act', read: '2026-12-23', acts: [PBL, PBF], 
        // 3 § table 1: the years between the controls of care and schools, of fans for supply and exhaust air, and of the rest.
        values: { years: { care: 3, fans: 3, exhaust: 6 } } },
      ...names('SE', 'classification', ['CoClass', 'BSAB 96']),
      ...names('SE', 'heights', ['RH 2000']),
      { id: 'se-road-vgu1', key: 'vgu1', country: 'SE', subject: 'road', name: 'VGU, TRVINFRA-00396 version 1.0', from: '2024-11-01', terms: 'figures', read: '2026-12-24', cases: 'vgu', values: vgu([9200, 5200, 2800, 1500]) },
      { id: 'se-road-vgu2', key: 'vgu2', country: 'SE', subject: 'road', name: 'VGU, TRVINFRA-00396 version 2.0', from: '2027-01-01', terms: 'figures', read: '2026-12-24', values: vgu([7900, 5150, 3100, 1850]) },
      { id: 'se-rail-banutformning3', key: 'banutformning3', country: 'SE', subject: 'rail', name: 'Banutformning, TRVINFRA-00398 version 3.0', from: '2026-01-01', terms: 'figures', read: '2026-12-24', values: { track: TRACK } },
      // ---- Norway ----
      { id: 'no-area-ns3940', key: 'ns3940-2012', country: 'NO', subject: 'area', name: 'NS 3940:2012', terms: 'name' },
      { id: 'no-permit-pbl', key: 'pbl', country: 'NO', subject: 'permit', name: 'pbl § 29-4, SAK10 § 4-1', terms: 'act', read: '2026-12-15', acts: [{ id: 'LOV-2008-06-27-71', name: 'pbl', from: '', url: 'https://lovdata.no/lov/2008-06-27-71' }, { id: 'FOR-2010-03-26-488', name: 'SAK10', from: '', url: 'https://lovdata.no/forskrift/2010-03-26-488' }],
        // pbl § 29-4 første og andre ledd: the heights where no plan says otherwise, and the least distance to the boundary; SAK10
        // § 4-1 første ledd bokstav a: a free-standing building without application.
        values: { heights: { eaves: 8, ridge: 9, distance: 4 }, exempt: { area: 50, ridge: 4, eaves: 3, boundary: 1 },
          // The same paragraph's letters b, d and f as last changed 2024-12-18 (in force 2025-01-01, read 2026-12-25): an extension, a terrace at the building, and a screen wall, which may stand at the boundary when it is no longer than `short`.
          small: { extension: { area: 15, storeys: 2 }, terrace: { height: 1, reach: 4, boundary: 1 }, screen: { height: 1.8, length: 10, short: 5, boundary: 1 } } } },
      set('NO', 'access', 'tek17', 'TEK17 kap. 8, 12', [TEK17, VTEK8], { rules: true }),
      set('NO', 'safety', 'tek17', 'TEK17 kap. 12', [TEK17, Object.assign({}, VTEK, { id: 'NO-VTEK17-12-14', url: DIBK + '12/iii/12-14' })], { rules: true }),
      // The guidance to § 11-13, table 1: the longest way in a fire cell to the nearest exit by risk class (class 4 has none), here along the way, and the escape windows.
      set('NO', 'fire', 'vtek17', 'Veiledning til TEK17 § 11-13', [VTEK, TEK17], { rules: true, guide: true, escape: { NO1: 50, NO2: 50, NO3: 30, NO5: 30, NO6: 25 }, level: 1 }),
      // The guidance to § 13-7: the mean daylight factor of a room, and for dwellings glass of at least 0.07 of the floor over the glass's transmittance.
      set('NO', 'daylight', 'vtek17', 'Veiledning til TEK17 § 13-7', [Object.assign({}, VTEK, { id: 'NO-VTEK17-13', url: DIBK + '13/v/13-7' })], { guide: true, mean: 2, clear: 0.07 }),
      // §§ 13-2 and 13-3: 1.2 and 2.5 m³/h per m², 26 m³/h per bed and per person; here in litres per second.
      set('NO', 'air', 'tek17', 'TEK17 § 13-2', [TEK17], { area: 1.2 / 3.6, person: 26 / 3.6 }),
      set('NO', 'workair', 'tek17', 'TEK17 § 13-3', [TEK17], { area: 2.5 / 3.6, person: 26 / 3.6 }),
      // § 14-3 første ledd bokstav a: the least level of every part. § 14-2 (analysis/energy-frame): the net energy need, kWh/m² heated BRA a year, a zone
      // for each category; in brackets in the act where the heat of the exhaust air cannot be used; § 14-5 femte ledd: 10 more with renewable electricity.
      set('NO', 'energy', 'tek17', 'TEK17 §§ 14-2–14-5', [TEK17], { um: {}, supply: { source: 'TEK17 § 14-4', over: 1000, share: 60, cabin: { none: 70, small: 150 } }, alter: { wall: 0.22, roof: 0.18, floor: 0.18, window: 1.2, door: 1.2 },
        frame: { source: 'TEK17 § 14-2', kinds: Object.assign({ small: [{ base: 100, per: 1600 }], cabin: [{ from: 150, base: 100, per: 1600 }] }, flat({ flats: 95, kindergarten: 135, office: 115, school: 110, university: 125, hospital: 225, nursing: 195, hotel: 170, sport: 145, shop: 180, culture: 130, workshop: 140 })),
          adds: [{ id: 'risk', ask: true, set: true, kinds: { hospital: 265, nursing: 230, workshop: 160 } }, { id: 'sun', ask: true, kinds: every(['small', 'cabin', 'flats', 'kindergarten', 'office', 'school', 'university', 'hospital', 'nursing', 'hotel', 'sport', 'shop', 'culture', 'workshop'], 10) }] },
        // § 14-2 annet ledd's measures for dwellings, § 14-5 fjerde ledd's for walls of log (over and up to 150 m²), and § 14-3's least level; § 14-5 andre and tredje ledd: a cabin up to 70 m² has none and one up to 150 m² only the least.
        measures: { source: 'TEK17 § 14-2 (2)', laftSource: 'TEK17 § 14-5 (4)', leastSource: 'TEK17 § 14-3', table: { wall: 0.18, roof: 0.13, floor: 0.1, opening: 0.8, share: 25, back: 80, sfp: 1.5, leak: 0.6 }, bridge: { small: 0.05, flats: 0.07, cabin: 0.05 },
          laft: { log: 8, roof: 0.13, floor: 0.1, opening: 0.8, leak: 4 }, laftCabin: { log: 8, roof: 0.13, floor: 0.15, opening: 1.2, leak: 4.5 }, least: { wall: 0.22, roof: 0.18, floor: 0.18, opening: 1.2, leak: 1.5 }, leastLaft: { log: 6, roof: 0.18, floor: 0.18, opening: 1.2, leak: 6 }, cabin: { none: 70, small: 150 } } }),
      ...names('NO', 'classification', ['NS 3451', 'TFM']),
      ...names('NO', 'heights', ['NN2000']),
      // ---- Denmark ----
      { id: 'dk-area-br18', key: 'br18', country: 'DK', subject: 'area', name: 'BR18 § 455', from: '2024-01-01', terms: 'act', read: '2026-12-23',
        acts: [{ id: 'BEK2019-1399', name: 'BEK nr 1399 af 12/12/2019', short: 'BR18', from: '2020-01-01', url: RETS + '2019/1399' }, { id: 'BEK2023-1673', name: 'BEK nr 1673 af 11/12/2023', from: '2024-01-01', url: RETS + '2023/1673' }],
        values: {
          // § 170 stk. 2 nr. 1–5: the ratio up to which the municipality cannot refuse, by the building's kind.
          ratios: { etage: 60, row: 40, semi: 40, detached: 30, summer: 15, other: 45 },
          // § 455 stk. 4: garages, sheds and the like left out, m² per dwelling, or a share of the other area; stk. 3 nr. 1: a
          // basement counts where the ground lies at least this far under its ceiling, metres.
          small: { etage: 20, row: 20, semi: 50, detached: 50, summer: 50, other: null }, smallShare: 0.25, basement: 1.25,
        } },
      set('DK', 'access', 'br18', 'BR18 kap. 2, 9, 10', BR18, { rules: true }),
      set('DK', 'safety', 'br18', 'BR18 kap. 2', BR18, { rules: true }),
      // The guidance's chapter on evacuation, 2.3.2: 30 m, 45 m in offices, and 60 m in offices with an alarm or sprinklers, a warning system and the top floor at most 22 m up (annex 3, table 2.3.1); a part that leads one
      // way only counts one and a half times. The act itself gives no way.
      set('DK', 'fire', 'vejl-5', 'Vejledning til BR18 kap. 5, evakuering', [DKFIRE, DKSPREAD, DKRESCUE], { rules: true, guide: true, escape: { DK30: 30, DK45: 45, DK60: 60 }, level: 1, way: { common: 1.5, guide: true } }),
      // § 379 stk. 2: glass of a tenth of the floor. The guidance of 11 January 2019 says how the glass counts (`counts`): by its light transmittance over 0.75, more for a roof light (at most 60° from level) and for
      // windows in several faces (the least at least 0.3 of the largest), less in a dwelling's room that reaches more than 6 m in. Its tables for thick walls and shade are not here: those are for a person.
      set('DK', 'daylight', 'br18', 'BR18 § 379', [...BR18, { id: 'DK-BR18-18-VEJL', name: 'Vejledning om 10 procent-reglen (11.01.2019)', from: '2019-01-11', url: 'https://www.bygningsreglementet.dk/media/akxpf4xm/vejledning-dagslys-10-pct-regel-tbst_110119-a.pdf' }],
        { glass: 0.1, counts: { light: 0.75, roof: 1.4, lean: 60, faces: 1.2, least: 0.3, deep: 0.9, over: 6 } }),
      set('DK', 'air', 'br18', 'BR18 § 443', BR18, { area: 0.3 }),
      // Annex 2 table 1 as of BEK 1673/2023 (a door with a function requirement may have 1.4); windows by their energy balance (§ 258), which is no U-value.
      set('DK', 'energy', 'br18', 'BR18 §§ 257–264, bilag 2', [BR18[0], ...[['2020', '1872', '07/12/2020', '2021-01-01'], ['2021', '1282', '11/06/2021', '2021-06-30'], ['2023', '1673', '11/12/2023', '2024-01-01']].map(([year, no, day, from]) => ({ id: `BEK${year}-${no}`, name: `BEK nr ${no} af ${day}`, from, url: RETS + `${year}/${no}` })), BR18[1]], { um: {}, alter: { wall: 0.3, roof: 0.2, floor: 0.2, door: 1 },
        // § 258 as of BEK 1872/2020 and 1282/2021: the balance of the reference window over the heating season, kWh/m². §§ 252, 259–262: the energy frame, and the share from which one use is taken for all.
        windows: { facade: { g: 196.4, u: 90.36, least: 0 }, roof: { g: 345, u: 90.36, least: 10 }, panel: 0.6 },
        // § 264: the design loss, W/m² of heated floor, by the number of storeys and the floor, with more for high rooms; § 263: the leak at 50 Pa, by the floor or, where the envelope is more than 3 times the floor, by the envelope.
        transmission: { source: 'BR18 § 264', by: 'floor', base: 12, storey: 6, per: 300, high: 4, above: 1, basement: 0.4, leak: { source: 'BR18 § 263', floor: 1, envelope: 0.3, over: 3, round: true } },
        frame: { source: 'BR18 §§ 259–262', weighed: 'BR18 § 252', weights: { el: 1.9, heat: 0.85, other: 1 }, whole: true, main: 0.8, kinds: { homes: [{ base: 30, per: 1000 }], other: [{ base: 41, per: 1000 }] } } }),
      ...names('DK', 'classification', ['SB11', 'CCS']),
      ...names('DK', 'heights', ['DVR90']),
      // ---- Finland ----
      { id: 'fi-area-751', key: '751-2023', country: 'FI', subject: 'area', name: 'Rakentamislaki 9 §', from: '2025-01-01', terms: 'act', read: '2026-12-23',
        acts: [{ id: 'FI2023-751', name: '751/2023', from: '2025-01-01', url: 'https://www.finlex.fi/fi/lainsaadanto/2023/751' }], values: { floor: true } },
      set('FI', 'access', '241-2017', 'VNa 241/2017', [finlex('241/2017'), Object.assign(finlex('631/2024'), { from: '2025-01-01' })], { rules: true }, '2018-01-01'),
      set('FI', 'safety', '1007-2017', 'YMa 1007/2017', [finlex('1007/2017')], { rules: true }, '2018-01-01'),
      // 848/2017 32 § and table 10, read in the consolidated text: metres by the area's use and by its protection (none; a fire alarm by smoke or
      // sprinklers; both). A pair goes from a mean room height of 3 m or less to one of 10 m or more, linearly. The shortest way that can be walked is
      // measured, what two ways have in common counts twice, and the area with one exit may be a fifth longer on the ground with windows to leave by.
      // The decree only says that a level difference is taken into account; the ministry's memorandum to it (20.11.2017, on 32 §) that it usually counts four times (`level`, P-1765).
      set('FI', 'fire', '1007-2017', 'YMa 848/2017 32 §, 1007/2017 15 §', [finlex('848/2017'), finlex('1007/2017')], { rules: true,
        escape: { 'fi.one': [30, 30, 30], 'fi.care': [30, 30, 30], 'fi.lodging': [30, [40, 50], [45, 60]], 'fi.other': [45, [50, 60], [60, 70]] },
        way: { straight: true, common: 2, once: ['fi.one'], over: { 'fi.one': 1.2 } }, level: 4 }, '2018-01-01'),
      // 631/2024 replaced 1008/2017 with the same figure; 11 §: what was pending on 2025-01-01 keeps the older one.
      Object.assign(set('FI', 'daylight', '1008-2017', 'YMa 1008/2017 5 §', [finlex('1008/2017')], { glass: 0.1 }, '2018-01-01'), { before: '2025-01-01', cases: 'fi1008' }),
      set('FI', 'daylight', '631-2024', 'YMa 631/2024 5 §', [Object.assign(finlex('631/2024'), { from: '2025-01-01' })], { glass: 0.1 }, '2025-01-01'),
      // 9 §: 6 l/s per person, and at least 0.35 l/s per m² of the whole building. The guide's table 2 (`room`, `bed`, `large`): 8 l/s to a room people live in, and 12 to the largest bedroom and to every one over 11 m².
      set('FI', 'air', '1009-2017', 'YMa 1009/2017 9 §', [finlex('1009/2017'), FIAIR], { area: 0.35, person: 6, unit: 18, room: 8, bed: 12, large: 11 }, '2018-01-01'),
      set('FI', 'workair', '1009-2017', 'YMa 1009/2017 9 §', [finlex('1009/2017')], { area: 0.35, person: 6, larger: true }, '2018-01-01'),
      // The E-value, kWh/m² heated net area a year, by § 4 of each decree; the older may be followed until every new building must meet 868/2026 (39 §: public ones from 2028-01-01).
      Object.assign(set('FI', 'energy', '1010-2017', 'YMa 1010/2017', [finlex('1010/2017'), finlex('788/2017'), ...YM413], { um: {}, alter: {}, frame: evalue('1010/2017 4 §', '788/2017', [1.2, 0.5, 0.28, 0.5, 1], [[200, -0.6], [116, -0.04], 92, 105, 90, 100, 135, 160, 100, 100, 320], 5), loss: heatloss('1010/2017 23–26 §', '1010/2017 33 §', 1),
        // 4/13 with 2/17, an altered building: 4 § (no figure for the floor), 7 §, and 6 §'s most energy used in place of it; 869/2026 takes its place at the latest when 868/2026 takes that of this decree.
        change: { source: '4/13 4 §', eSource: '4/13 7 §', useSource: '4/13 6 §', share: 0.5, parts: { wall: 0.17, roof: 0.09 }, use: { wall: 0.6, roof: 0.6 }, openings: { window: [1, 1], door: [1, 1] }, uncapped: true,
          e: { house: [0.8], row: [0.8, 0.85], flats: [0.85], office: [0.7], trade: [0.7], lodging: [0.7], school: [0.8], sport: [0.8], hospital: [0.8] },
          used: { house: [180], row: [130, 180], flats: [130], office: [145], trade: [180], lodging: [180], school: [150], sport: [170], hospital: [370] }, systems: systems('4/13 5 §', 0.45, 2, 1, 2.5) },
        between: between('1010/2017 28 §', 0), summer: { source: '1010/2017 29 §', hours: 150, over: { 2: 27, 3: 25 } } }, '2018-01-01'), { before: '2030-01-01', cases: 'fi1010' }),
// 869/2026 4 § and 7 §, an altered building: a share of the part's own U before and a figure beside it, the figure with a new use, new windows and doors (0.8, a door with glass 1.0), or a share of
      // the E-value before (row houses 0.8 and low blocks of flats 0.85 are one class here).
      (() => { const frame = evalue('868/2026 4 §', '872/2026', [0.9, 0.38, 0.21, 0.38, 1], [[143, -0.45], [80, -0.03], 62, 71, 63, 71, 97, 114, 71, 71, 230], 3);
        return set('FI', 'energy', '868-2026', 'YMa 868/2026', ['868/2026', '869/2026', '872/2026'].map((no) => Object.assign(finlex(no), { from: '2027-01-01' })), { um: {}, alter: {}, frame: Object.assign(frame, { emission: emission(frame), clean: { source: '868/2026 23 §', heat: 0.87, effective: 1, cool: 0.96, el: 0.96 } }), loss: heatloss('868/2026 27–30 §', '868/2026 37 §', 0.9),
          change: { source: '869/2026 4 §', eSource: '869/2026 7 §', share: 0.45, parts: { wall: 0.17, roof: 0.09, floor: 0.17 }, use: { wall: 0.54, roof: 0.54, floor: 0.35 }, openings: { window: [0.8, 0.8], door: [0.8, 1] },
            e: { house: [0.8], row: [0.8, 0.85], flats: [0.85], office: [0.75], trade: [0.7], lodging: [0.7], school: [0.8], sport: [0.8], hospital: [0.8] }, systems: systems('869/2026 5 §', 0.55, 1.8, 0.9, 1.8) },
          between: between('868/2026 32 §', 0.1), summer: { source: '868/2026 33 §', hours: 150, over: { 1: 27, 2: 27, 3: 25 }, spare: { share: 0.2, g: 0.4 } } }, '2027-01-01'); })(),
      ...names('FI', 'classification', ['Talo 2000']),
      ...names('FI', 'heights', ['N2000']),
      // ---- Iceland, Åland, the Faroe Islands, Greenland ----
      { id: 'is-area-ist50', key: 'ist50', country: 'IS', subject: 'area', name: 'ÍST 50', terms: 'name' },
      set('IS', 'access', '112-2012', 'Byggingarreglugerð 6.4', [IS112], { rules: true }),
      set('IS', 'safety', '112-2012', 'Byggingarreglugerð 6.4, 6.5', [IS112], { rules: true, headroom: 2.1 }),
      // 9.5.6 and table 9.04, guide values: metres to a stairwell, another fire compartment or an exit, along the walls at right angles, a stair as four times its
      // height, and twice where the way leads one way only. Water sprinklers may add 30 % in the fire design. The rows of access balconies (25 and
      // 15 m from a dwelling's door) and table 9.05 (corridors with one way) are no way from a room, so they are not here.
      set('IS', 'fire', '112-2012', 'Byggingarreglugerð 9.5.5, 9.5.6', [IS112], { rules: true, escape: { 'is.clear': 60, 'is.known': 45, 'is.many': 30, 'is.danger': 15 }, sprinkler: { any: 1.3 }, way: { common: 2, guide: true } }),
      set('IS', 'daylight', '112-2012', 'Byggingarreglugerð 10.4.4', [IS112], { glass: 0.1, atleast: 1 }),
      set('IS', 'air', '112-2012', 'Byggingarreglugerð 10.2.5', [IS112], { area: 0.3, person: 7 }),
      set('IS', 'workair', '112-2012', 'Byggingarreglugerð 10.2.7', [IS112], { area: 0.7, person: 7, larger: true }),
      // Table 13.01, rooms of 18 °C or more; a light wall 0.30, and the floor against the open 0.20.
      set('IS', 'energy', '112-2012', 'Byggingarreglugerð 13.3.2', [IS112], { um: {}, alter: { wall: 0.4, roof: 0.2, floor: 0.3, window: 2, door: 3 } }),
      ...names('IS', 'heights', ['ISH2004']),
      { id: 'ax-area-pbl', key: 'pbl', country: 'AX', subject: 'area', name: 'PBL 2 § 18 p.', terms: 'act', read: '2026-12-23',
        acts: [{ id: 'AX2008-102', name: 'PBL (2008:102)', from: '', url: AX + '2008102' }, { id: 'AX2008-107', name: 'PBF (2008:107)', from: '', url: AX + '2008107' }],
        // PBL 2 § 17: a storey partly over ground counts when the floor above lies more than this over the ground, metres; PBF 20 §:
        // the plot's building right where a plan says nothing, % of the plot.
        values: { above: 1.5, ratio: 15 } },
      set('AX', 'access', '2015-5', 'LF 2015:5 avsnitt 3', [AXBBS], { rules: true }),
      set('AX', 'safety', '2015-5', 'LF 2015:5 avsnitt 8', [AXBBS], { rules: true, headroom: 2 }),
      // 5:7351, 5:7353 and 5:7354.
      set('AX', 'fire', '2015-5', 'LF 2015:5 avsnitt 5', [AXBBS], { rules: true, escape: { 1: 45, 3: 45, '5B': 45, '2A': 30, '2B': 30, 4: 30, '5A': 30, '5C': 30, '2C': 15 }, sprinkler: { any: 4 / 3, '2C': 2 }, level: 4 }),
      set('AX', 'air', '2015-5', 'LF 2015:5 avsnitt 6', [AXBBS], { area: 0.35 }),
      // Tables 9:2a (2023/105) and 9:92 (2023/48).
      set('AX', 'energy', '2015-5', 'LF 2015:5 avsnitt 9', [AXBBS], { um: { house1: 0.30, house2: 0.30, multi: 0.40, premises: 0.50, small: 0.33 }, alter: { roof: 0.13, wall: 0.18, floor: 0.15, window: 1.2, door: 1.2 } }),
      // 2.2.1: the ratio by the kind of building; 1A.1.3 stk. 4: garages, sheds and the like left out, m² per dwelling; 2.2.3.1–2.2.3.3: the storeys, the walls and the ridge, metres over
      // the level the municipality sets; 2.2.3.2: a wall at most 2.4 times its distance to the boundary, never nearer than 2.5 m. Within these the municipality cannot refuse.
      set('FO', 'area', 'bk17', 'BK17 kap. 2.2', [BK17], { ratios: { etage: 60, row: 40, semi: 40, detached: 30, summer: 30, other: 45 }, small: { etage: 20, row: 20, semi: 35, detached: 35, summer: 35, other: 0 },
        heights: { usual: { storeys: 2, wall: 6, ridge: 9 }, summer: { storeys: 1, wall: 3, ridge: 6 } }, distance: { least: 2.5, times: 2.4 } }, '2017-01-01'),
      set('FO', 'access', 'bk17', 'BK17 kap. 2.4, 3.2, 3.3', [BK17], { rules: true }, '2017-01-01'),
      set('FO', 'safety', 'bk17', 'BK17 kap. 3.2', [BK17], { rules: true }, '2017-01-01'),
      // 5.2.2 stk. 6, the column of guidance: from any place in a room to the nearest door to an escape route.
      set('FO', 'fire', 'bk17', 'BK17 kap. 5.2', [BK17], { guide: true, escape: { FO25: 25 }, level: 1, way: { common: 1, over: { FO25: 1e9 } } }, '2017-01-01'),
      // 6.5.2 stk. 1, the column of guidance: of workrooms, institutions and classrooms.
      set('FO', 'daylight', 'bk17', 'BK17 kap. 6.5.2', [BK17], { guide: true, glass: 0.1, work: true }, '2017-01-01'),
      set('FO', 'air', 'bk17', 'BK17 kap. 6.3.1.2', [BK17], { area: 0.3 }, '2017-01-01'),
      // 7.5: the least insulation of a new building's parts; an addition's and an altered building's stand in data/part-cases. 7.2.2 and 7.2.3: the energy frame, by the weights and the 80 % of annex 1C; the frame of 2018 (7.2.4) is a level to choose.
      set('FO', 'energy', 'bk17', 'BK17 kap. 7.2–7.5', [BK17], { um: {}, alter: { wall: 0.3, roof: 0.2, floor: 0.2, door: 1.8 },
        frame: { source: 'BK17 kap. 7.2', weighed: 'BK17 skjal 1C', weights: { el: 2.5, heat: 0.8, other: 1 }, whole: true, main: 0.8, kinds: { homes: [{ base: 70, per: 2200 }], other: [{ base: 95, per: 2200 }] }, also: { source: 'BK17 7.2.4, 7.2.5', kinds: { homes: [{ base: 55, per: 1600 }], other: [{ base: 70, per: 1600 }] } } },
        // 7.2.1 stk. 8: the design loss, W/m² of envelope without the windows and doors, by the storeys (its guidance: −5 °C outside); stk. 4: the leak at 50 Pa.
        transmission: { source: 'BK17 7.2.1 stk. 8', by: 'envelope', storeys: { 1: 4, 2: 5, 3: 6 }, outside: -5, leak: { source: 'BK17 7.2.1 stk. 4', floor: 1.5, envelope: 0.5, over: 3 } } }, '2017-01-01'),
      // ---- Limits on a new building's climate impact (P-1628), kg CO₂e per m² (`yearly`: and year) by the act's own categories. `modules`: what the act counts; `swap`: what a replacement is; `skip`: analysis/climate's rules for parts it leaves out; `net`: per heated net area; `apart`: each use of a building meets its own limit, else one is weighted by area.
      { id: 'no-climate-tek17-2023', key: 'tek17-2023', country: 'NO', subject: 'climate', name: 'TEK17 § 17-1', before: '2027-07-01', terms: 'name' },
      // Building parts 22–26, 28 and 61, and of A5 only the waste (A5.3); no foundations and no services. The older wording may be chosen for a case applied for before 2027-07-01.
      set('NO', 'climate', 'tek17-2027', 'TEK17 § 17-2 (FOR-2026-12-15-2880)', [Object.assign({}, TEK17, { amended: 'FOR-2026-12-15-2880', amendedFrom: '2027-01-01' })], { modules: ['a1a3', 'a4', 'a5', 'b2', 'b4'], waste: true, skip: ['footing', 'pile', 'services', 'covering-services', 'solar'],
        limits: { small: 220, school: 370, flats: 354, office: 396, shop: 326, care: 373, hotel: 465, warmcellar: 296, coldcellar: 241 } }, '2027-01-01'),
      // § 298 has the wording of BEK 271/2025 and its limits still stand. Since then only § 297 and annex 2 were changed: by 851/2025 (terraces, energy on site, tables 7 and 10), 1485/2025 and 1228/2026 (what is left out). Read against the list of amendments at retsinformation.dk 2026-12-24.
      set('DK', 'climate', 'br18-2025', 'BR18 § 298', [BR18[0], ...[['2025', '271', '11/03/2025', '2025-07-01'], ['2025', '851', '23/06/2025', '2025-07-01'], ['2025', '1485', '01/12/2025', '2026-01-01'], ['2026', '1228', '03/12/2026', '2027-01-01']].map(([year, no, day, from]) => ({ id: `BEK${year}-${no}`, name: `BEK nr ${no} af ${day}`, from, url: RETS + `${year}/${no}` })), BR18[1]], { modules: ['a1a3', 'b4', 'b6', 'c3', 'c4'], swap: ['a1a3', 'c3', 'c4'], yearly: true, round: 1,
        limits: { cabin: 4, bigcabin: 6.7, house: 6.7, flats: 7.5, other: 8 }, site: { modules: ['a4', 'a5'], limit: 1.5 } }, '2025-07-01'),
      ...[['2026', '3 §', '2026-01-09', [16, 16, 20, 22, 25, 20, 21, 29, 24]], ['2029', '4 §', '2029-01-01', [13, 12, 17, 18, 22, 16, 18, 28, 21]]].map(([key, section, from, list]) => set('FI', 'climate', 'vna2026-2-' + key, `2/2026 ${section}`, [{ id: 'FI2026-2', name: '2/2026', from: '2026-01-09', url: 'https://www.finlex.fi/fi/lainsaadanto/2026/2' }],
        { modules: ['a1a3', 'a4', 'a5', 'b4', 'b6', 'c1', 'c2', 'c3', 'c4'], yearly: true, round: 1, net: true, apart: true, limits: Object.fromEntries(['low', 'flats', 'office', 'trade', 'lodging', 'school', 'sport', 'hospital', 'store'].map((k, i) => [k, list[i]])) }, /** @type {string} */ (from))),
      ...names('FO', 'heights', ['FVR09']),
      // BR06 stands until BR24 is adopted (P-1686). Its left column is the rule and the right one guidance.
      ...[set('GL', 'access', 'br06', 'BR06 kap. 2.6, 4.2', [BR06], { rules: true }, '2006-09-01'),
        set('GL', 'safety', 'br06', 'BR06 kap. 4.2, 4.3', [BR06], { rules: true }, '2006-09-01'),
        // 6.5.2: over 50 people from any place in a fire cell to the nearest exit; else to its door and from the door to the exit, 25 m each, and in a cell of at most 150 m² only the latter. So a longer way is for a person to judge.
        set('GL', 'fire', 'br06', 'BR06 kap. 6.5, 6.6', [BR06], { rules: true, escape: { GL25: 25 }, level: 1, way: { common: 1, over: { GL25: 1e9 } } }, '2006-09-01'),
        // 4.4.2, the column of guidance: glass from the side of a tenth of a workroom's floor.
        set('GL', 'daylight', 'br06', 'BR06 kap. 4.4.2', [BR06], { guide: true, glass: 0.1, work: true }, '2006-09-01'),
        // 11.2.2 stk. 1: at a room height of 2.5 m.
        set('GL', 'air', 'br06', 'BR06 kap. 11.2.2', [BR06], { area: 0.35 }, '2006-09-01'),
        // 8.5: the least insulation of every part, a heavy wall's (a light one 0.30). 8.4.2 and 8.4.3: the need of heat for heating and ventilation, MJ/m² a year south and north of
        // the polar circle, here in kWh; `stack` is divided by the storeys (heated area over built area) and `foot` by the built area.
        set('GL', 'energy', 'br06', 'BR06 kap. 8.2–8.5', [BR06], { um: {}, alter: { wall: 0.3, roof: 0.2, floor: 0.2, window: 1.8, door: 1.8 },
          frame: { source: 'BR06 kap. 8.4', need: 'heat', built: true, kinds: { homes: [{ base: 420 / 3.6, stack: 280 / 3.6 }], homesnorth: [{ base: 510 / 3.6, stack: 320 / 3.6 }],
            other: [{ base: 290 / 3.6, stack: 280 / 3.6, foot: 13000 / 3.6 }], othernorth: [{ base: 350 / 3.6, stack: 325 / 3.6, foot: 16000 / 3.6 }] },
            // 8.4.3 stk. 2 and 3, by the guidance's formulas: MJ/m² a year per weekly hour and l/s·m² over the flow, with heat recovery and where there can be none.
            air: { source: 'BR06 8.4.3 stk. 2', bareSource: 'BR06 8.4.3 stk. 3', kinds: ['other', 'othernorth'], usual: { by: 1, over: 1.2 }, bare: { by: 2.4, over: 0.6 } } } }, '2006-09-01'),
        // 2.4 stk. 5: a height that cannot be refused; 2.3 stk. 2: metres to the middle of the road, less by a short or private one; 3.1 stk. 3 and 4: what counts of a basement, a cover and garages.
        set('GL', 'area', 'br06', 'BR06 kap. 2.4, 3.1', [BR06], { small: { etage: 10, other: null }, smallShare: 0.25, basement: 1.25, storeys: 2, height: 7.5, road: 7.5, lane: 3 }, '2006-09-01'),
      ].map((s) => Object.assign(s, { coming: 'br24' })),
      ...names('GL', 'heights', ['GVR2016']),
      // ---- Germany ---- (P-2732, read 2026-12-25). The federation's sets carry no `state`; a building act belongs to its state. `standards`: what the act leaves to licensed standards, which the app names and never tries.
      { id: 'de-area-baunvo', key: 'baunvo', country: 'DE', subject: 'area', name: 'BauNVO §§ 19, 20', terms: 'act', read: '2026-12-25', acts: [{ id: 'DE-BAUNVO', name: 'BauNVO', from: '', url: 'https://www.gesetze-im-internet.de/baunvo/' }],
        // § 19 (4): garages, parking and annexes may take the area half over, at most to 0.8. § 22 (2): the longest building in offene Bauweise, metres.
        values: { over: 1.5, cap: 0.8, length: 50 } },
      // § 2 (5): when a storey counts. § 6 (4) and (5): the Abstandsfläche by the wall's height, `trade` in Gewerbe- and Industriegebiete, a roof over `steep` degrees by a third and over `wall` as the wall. § 6 (10): what may stand at the boundary.
      hessenBefore('permit', '§§ 2, 6', { storey: { over: 1.4, height: 2.3, share: 0.75 }, distance: { factor: 0.4, trade: 0.2, least: 3, piece: 16, steep: 45, wall: 70, closed: 1.5, dormer: { back: 0.5, third: 0.2, whole: 0.5 } }, small: { area: 100, height: 3 } }),
      hessen('permit', '§§ 2, 6', { storey: { over: 1.4, height: 2.3, share: 0.75 }, distance: { factor: 0.4, trade: 0.2, least: 2.5, piece: 16, steep: 45, wall: 70, closed: 1.5, dormer: { back: 0.5, third: 0.2, whole: 0.5 } }, small: { area: 100, height: 3 } }),
      hessenBefore('access', '§§ 40, 42, 50', { rules: true }, ['DIN 18040-1:2010-10', 'DIN 18040-2:2011-09']),
      hessen('access', '§§ 40, 42, 50', { rules: true }, ['DIN 18040-1:2010-10', 'DIN 18040-2:2011-09']),
      hessenBefore('safety', '§§ 37, 41', { rules: true }, ['DIN 18065:2020-08']),
      hessen('safety', '§§ 37, 41', { rules: true }, ['DIN 18065:2020-08']),
      // § 38 (2): the way to a notwendiger Treppenraum or out; the act does not say how it is measured (`along`), so a longer way along the walls than the straight one is for a person.
      hessenBefore('fire', '§§ 36, 38, 40', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }),
      hessen('fire', '§§ 36, 38, 40', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }),
      // § 50 (2): the raw openings of the windows, not their glass.
      hessenBefore('daylight', '§ 50', { glass: 0.125, opening: true }),
      hessen('daylight', '§ 50', { glass: 0.125, opening: true }),
      // NRW § 2 (5)–(6), § 6: `clear` the height is the room's, `core` in a Kerngebiet and `street` in one and in an urbanes Gebiet towards what is public, `low` what a dwelling house of class 1 or 2 needs, `gable` the share of a gable that counts.
      // Bavaria Art. 6; what a Vollgeschoss is stands in Art. 2 (5) of the act as it read until 2007-12-31 (Art. 83 (6)), `own` its share of its own area and `ceiling` a cellar's. `city`: Art. 6 (5a), 1 H in the municipalities over 250 000 inhabitants.
      ...twoStates('permit', ['§§ 2, 6', { storey: { over: 1.6, height: 2.3, share: 0.75, clear: true, every: true }, distance: { factor: 0.4, trade: 0.2, core: 0.2, least: 3, piece: 0, steep: 45, wall: 70, gable: true, closed: 0, exact: true, low: { height: 7, area: 400, storeys: 3 }, dormer: { back: 0.5, third: 0.5, whole: 1000, roof: true } }, small: { area: 100, height: 3 }, inner: true }],
        ['Art. 6, 83', { storey: { own: 2 / 3, height: 2.3, ceiling: 1.2 }, distance: { factor: 0.4, trade: 0.2, city: 1, whole: true, least: 3, piece: 0, steep: 0, wall: 70, closed: 0, exact: true, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: false }]),
      ...twoStates('access', ['§§ 37, 39, 46', { rules: true }], ['Art. 35, 37, 45', { rules: true }], ['DIN 18040-1:2010-10', 'DIN 18040-2:2011-09']),
      ...twoStates('safety', ['§§ 34, 38', { rules: true }], ['Art. 32, 36', { rules: true }], ['DIN 18065:2020-08']),
      ...twoStates('fire', ['§§ 33, 35, 37', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], ['Art. 31, 33, 35', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }]),
      ...twoStates('daylight', ['§ 46', { glass: 0.125, opening: true }], ['Art. 45', { glass: 0.125, opening: true }]),
      // Baden-Württemberg §§ 2, 5, 6: `outer` the storey's height to the roof's outside; `gable` and `lift` the shares of a gable and of a roof over `steep` degrees that count; `cores` the areas with `core`, `whole` no other figure at such an area's edge, `narrow` what a wall of at most 5 m needs.
      // Lower Saxony §§ 2, 5, 7: every point of the building by its own height (`point`: `gable` the width under which a gable's top does not count, `from` the slope over which a roof decides); `loose` nearer houses on one plot in a commercial area may be allowed.
      ...nextStates('permit', ['§§ 2, 5, 6', { storey: { over: 1.4, height: 2.3, share: 0.75, outer: true }, distance: { factor: 0.4, trade: 0.125, core: 0.2, cores: ['MK', 'MD', 'MDW', 'MU', 'WB'], special: true, whole: true, least: 2.5, narrow: { width: 5, least: 2 }, piece: 0, steep: 45, wall: 70, gable: 0.25, lift: 0.25, closed: 0, exact: true, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: true }],
        ['§§ 2, 5, 7', { storey: { over: 1.4, height: 2.2, share: 2 / 3, clear: true }, distance: { factor: 0.4, trade: 0.2, special: true, least: 3, piece: 0, steep: 68, wall: 68, closed: 0, loose: true, point: { gable: 6, from: 68 }, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: false }]),
      // mine: the share of a storey's own area that is high enough, under a roof `roof`; any: every storey over the ground counts, whatever its height (BB). spare: a part of a gable is free (RP), burn: walls of combustible material need more.
      // RP: a Kerngebiet or a Sondergebiet may be let have less without a figure, which `core` stands for.
      ...moreStates('permit', {
        SN: ['§§ 6, 90', { storey: { over: 1.4, height: 2.3, mine: 2 / 3, clear: true }, distance: { factor: 0.4, trade: 0.2, whole: true, least: 3, low: { height: 7, area: 400, storeys: 3 }, piece: 0, steep: 0, wall: 70, closed: 0, exact: true, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: false }],
        BE: ['§§ 2, 6', { storey: { over: 1.4, height: 2.3, mine: 2 / 3, share: 2 / 3, clear: true }, distance: { factor: 0.4, trade: 0.2, whole: true, least: 3, piece: 0, steep: 68, wall: 68, closed: 0, exact: true, low: { height: 7, area: 400, storeys: 3 }, point: { gable: 0, from: 68 }, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: false }],
        HH: ['§§ 2, 6', { storey: { over: 1.4, height: 2.3, share: 2 / 3, clear: true }, distance: { factor: 0.4, trade: 0.2, least: 2.5, piece: 0, steep: 0, wall: 70, closed: 0, exact: true, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: false }],
        RP: ['§§ 2, 8', { storey: { over: 1.4, height: 2.3, mine: 2 / 3, roof: 0.75, share: 2 / 3, outer: true }, distance: { factor: 0.4, trade: 0.25, core: 0.001, cores: ['MK', 'SO'], only: true, least: 3, piece: 0, steep: 45, wall: 70, gable: true, spare: true, burn: { depth: 5, storeys: 2 }, closed: 0, exact: true, dormer: { back: 0.5, third: 0.5, whole: 1000, roof: true } }, small: { area: 100, height: 3.2 }, inner: true }],
        BB: ['§§ 6, 88', { storey: { over: 1.4, height: 0, any: true }, distance: { factor: 0.4, trade: 0.2, whole: true, least: 3, piece: 0, steep: 68, wall: 68, closed: 0, exact: true, low: { height: 7, area: 400, storeys: 3 }, point: { gable: 0, from: 68 }, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: false }],
        // street: over this many metres above the ground a storey is above it wherever the street lies, which is not known; roofed: the topmost storey's height is taken to the underside of the roof (HB). No strip is needed where BauGB § 34 lets the house be (`inner`).
        HB: ['§§ 2, 6', { storey: { over: 1.4, street: 2, height: 2.3, share: 2 / 3, every: true, roofed: true }, distance: { factor: 0.4, trade: 0.2, whole: true, least: 3, low: { height: 7, area: 400, storeys: 3 }, piece: 0, steep: 0, wall: 70, closed: 0, exact: true, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: true }],
        TH: ['§§ 6, 100', { storey: { over: 1.4, height: 2.3, mine: 2 / 3, clear: true }, distance: { factor: 0.4, trade: 0.2, special: true, whole: true, least: 3, low: { height: 7, area: 400, storeys: 3 }, piece: 0, steep: 68, wall: 68, closed: 0, exact: true, point: { gable: 0, from: 68 }, dormer: { back: 1000, third: 0, whole: 0 } }, small: { area: 100, height: 3 }, inner: true }],
      }),
      ...nextStates('access', ['§§ 29, 34', { rules: true }], ['§§ 38, 43', { rules: true }], ['DIN 18040-1:2010-10', 'DIN 18040-2:2011-09']),
      ...moreStates('access', { SN: ['§§ 37, 39, 47, 50', { rules: true }], BE: ['§§ 37, 39, 47, 50', { rules: true }], HH: ['§§ 37, 39, 47, 50', { rules: true }], RP: ['§§ 36, 43, 45, 51', { rules: true }], BB: ['§§ 37, 39, 47, 50', { rules: true }], HB: ['§§ 39, 47, 50', { rules: true }], TH: ['§§ 40, 42, 50, 53', { rules: true }] }, ['DIN 18040-1:2010-10', 'DIN 18040-2:2011-09']),
      ...nextStates('safety', ['§§ 16, 28', { rules: true }], ['§ 34, DVO-NBauO § 4', { rules: true }], ['DIN 18065:2020-08']),
      ...moreStates('safety', { SN: ['§§ 34, 38', { rules: true }], BE: ['§§ 34, 38', { rules: true }], HH: ['§§ 34, 38', { rules: true }], RP: ['§§ 33, 38', { rules: true }], BB: ['§§ 34, 38', { rules: true }], HB: ['§§ 34, 38', { rules: true }], TH: ['§§ 37, 41', { rules: true }] }, ['DIN 18065:2020-08']),
      ...nextStates('fire', ['§§ 15, 28a, 28c', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], ['§§ 33, 35, DVO-NBauO §§ 13, 20', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }]),
      ...moreStates('fire', { SN: ['§§ 33, 35, 37', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], BE: ['§§ 33, 35, 37', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], HH: ['§§ 33, 35, 37', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], RP: ['§§ 15, 34, 37', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], BB: ['§§ 33, 35, 37', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], HB: ['§§ 33, 35, 37', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }], TH: ['§§ 36, 38, 40', { rules: true, escape: { DE35: 35 }, level: 1, way: { common: 1, straight: true } }] }),
      ...nextStates('daylight', ['§ 34', { glass: 0.1, opening: true }], ['§ 43, DVO-NBauO § 20', { glass: 0.125, opening: true }]),
      ...moreStates('daylight', { SN: ['§ 47', { glass: 0.125, opening: true }], BE: ['§ 47', { glass: 0.125, opening: true }], HH: ['§ 47', { glass: 0.125, opening: true }], RP: ['§ 43', { glass: 0.1, opening: true }], BB: ['§ 47', { glass: 0.125, opening: true }], HB: ['§ 47', { glass: 0.125, opening: true }], TH: ['§ 50', { glass: 0.125, opening: true }] }),
      // The federation's energy act (GModG, called GEG until 2026-07-28), two editions by the day of the application (§ 111). The figures the app holds are the same in both; the calculation standards differ. They stand in data/part-cases.
      ...[['2026', '2026-07-29', '2027-01-01', 'DIN V 18599:2018-09'], ['2027', '2027-01-01', '', 'DIN/TS 18599:2025-10']].map(([year, from, before, standard]) => Object.assign({ id: 'de-energy-gmodg' + year, key: 'gmodg' + year, country: 'DE', subject: 'energy', name: `GModG §§ 19, 36, 39, ${year}`, from, terms: 'act', read: '2026-12-25',
        acts: [{ id: 'DE-GMODG', name: 'GModG, BGBl. 2026 I Nr. 226', from, url: 'https://www.gesetze-im-internet.de/geg/' }], values: { um: {}, alter: {} }, standards: [standard] }, before ? { before } : {})),
      // The technical rules for workplaces, announced by the ministry in its gazette (P-2738, read 2026-12-25). Whoever keeps them is presumed to meet the regulation; another solution may do (`guide`).
      { id: 'de-work-asr', key: 'asr', country: 'DE', subject: 'work', name: 'ASR A1.2, A1.8, A2.3', terms: 'figures', read: '2026-12-25', acts: [ASR('A1.2', '', 'GMBl 2022 S. 241', '2022-03-18'), ASR('A1.8', '', 'GMBl 2024 S. 412', ''), ASR('A2.3', '2022-03-18', 'GMBl 2024 S. 913', '2024-11-04')], values: { rules: true, guide: true, escape: { 'DE-ASR': 35 }, level: 1, way: { common: 1, straight: true, along: 1.5, guide: true }, widths: [[5, 0.8, 0.9], [20, 0.9, 1], [50, 0.9, 1.2], [100, 1, 1.2], [200, 1.05, 1.2], [300, 1.65, 1.8], [400, 2.25, 2.4]], between: 200 } },
      ...names('DE', 'classification', ['DIN 276']),
      ...names('DE', 'heights', ['DHHN2016']),
      // ---- The EU's, and the app's own assumptions, everywhere ----
      { id: 'eu-lifecycle-2026-52', key: '2026-52', country: 'EU', subject: 'lifecycle', name: '(EU) 2026/52', from: '2026-05-24', terms: 'act', read: '2026-12-23', values: { years: 50 } },
      // A fall deeper than this is an edge to look at, and a guard reaches at least this high (metres): BFS 2024:9 gives no figure.
      { id: 'app-guard', key: 'app', country: 'INT', subject: 'guard', name: 'Dataspatium', terms: 'app', values: { fall: 0.5, guard: 0.9 } },
    ];
    /** Nothing that reads the register may change it. @template T @param {T} x @returns {T} */
    const freeze = (x) => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
    freeze(SETS);

    /** @param {any} id @returns {RuleSet|null} */
    const of = (id) => SETS.find((s) => s.id === id) || null;
    /** The figures of a set that must have them. @param {string} id @returns {Record<string, any>} */
    function valuesOf(id) { const s = of(id); if (!s || !s.values) throw new Error('No figures in the register for the rule set ' + id); return s.values; }
    /** The measures the app takes by a licensed standard. @param {string} id @returns {Record<string, number>} */
    function measuresOf(id) { const s = /** @type {any} */ (of(id)); if (!s || !s.measured) throw new Error('No measures in the register for the rule set ' + id); return s.measured; }
    /** The sets of a country (exactly that scope) and a subject, oldest first. @param {string} country @param {string} subject */
    const list = (country, subject) => SETS.filter((s) => s.country === country && s.subject === subject);
    /** Whether a country has a set that carries figures for a subject, or the one named by `key`. @param {string} country @param {string} subject @param {string} [key] */
    const has = (country, subject, key) => list(country, subject).some((s) => !!s.values && (!key || s.values[key] !== undefined));
    /** The countries that have figures for a subject, in the register's order. @param {string} subject @param {string} [key] @returns {string[]} */
    const countriesOf = (subject, key) => Array.from(new Set(SETS.filter((s) => s.subject === subject && has(s.country, subject, key)).map((s) => s.country)));
    /** The names of a country's sets in a subject. @param {string} country @param {string} subject @returns {string[]} */
    const namesOf = (country, subject) => list(country, subject).map((s) => s.name);
    /**
     * The sets of a list by whether a case of a day may use them. @param {RuleSet[]} sets @param {string} day YYYY-MM-DD
     * @returns {{open: RuleSet[], coming: RuleSet[], past: RuleSet[]}} `open`: one, or two while the person may choose
     */
    function at(sets, day) {
      const out = { open: /** @type {RuleSet[]} */ ([]), coming: /** @type {RuleSet[]} */ ([]), past: /** @type {RuleSet[]} */ ([]) };
      for (const s of sets) (s.from && day < s.from ? out.coming : s.before && day >= s.before ? out.past : out.open).push(s);
      return out;
    }
    /**
     * How the technical requirements follow an altered building (P-366): PBL chapters 1 and 8 and PBF chapter 3 by Lag (2026:746) and
     * Förordning (2026:1265), in force 2027-01-01; a case begun before that day goes on by the older wording (point 2 of both). `lift`:
     * the storeys from which a dwelling must be reached by lift, in a new building and in an altered or moved one (PBF 3 kap. 4–4 b and
     * 18–18 b §§). No subject of its own: it says how the rules in force are used, and holds beside every edition of them.
     */
    const WORKS = [
      { id: 'se-works-2025', key: 'sfs2025-974', country: 'SE', before: '2027-01-01', read: '2026-12-23', acts: [PBL, PBF], lift: { new: 3, altered: 3 } },
      { id: 'se-works-2026-746', key: 'sfs2026-746', country: 'SE', from: '2027-01-01', read: '2026-12-23', acts: [Object.assign({}, PBL, { amended: 'SFS 2026:746', amendedFrom: '2027-01-01' }), Object.assign({}, PBF, { amended: 'SFS 2026:1265', amendedFrom: '2027-01-01' })], lift: { new: 3, altered: 4 } },
    ];
    /**
     * A permit for what departs from a plan, 9 kap. 60 § PBL (P-367), read in the act as amended up to SFS 2026:2154 at data.riksdagen.se
     * 2027-01-01. Point 2 gets the words "eller bebyggas" on 2027-03-01 by Lag (2026:2154), whose original has no transitional provision for it:
     * the day is therefore the decision's and not the application's, and the app goes by today.
     */
    const DEVIATION = [
      { id: 'se-deviation-2025', key: 'sfs2025-974', country: 'SE', before: '2027-03-01', read: '2027-01-01', acts: [PBL] },
      { id: 'se-deviation-2026-2154', key: 'sfs2026-2154', country: 'SE', from: '2027-03-01', read: '2027-01-01', acts: [Object.assign({}, PBL, { amended: 'SFS 2026:2154', amendedFrom: '2027-03-01' })] },
    ];
    /** An act by the name the statute book's service gives it (BFS2024-12). @param {string} id */
    function act(id) { for (const s of SETS) for (const a of s.acts || []) if (a.id === id) return a; throw new Error('No act in the register: ' + id); }

    return { SUBJECTS, OPTIONAL, UNTRIED, SETS, WORKS, DEVIATION, of, valuesOf, measuresOf, list, has, countriesOf, namesOf, at, act };
  });
})();
