// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The national package (nationellt paket; F590 a, F591 a, F594 a, B-131): what one country or area with its own laws brings to the
 * app (its checks, rules, templates, processes, sources and terms), one at a time and never two mixed, or Internationellt (no
 * package). Every country and area of the source presets' codes (api/schema COUNTRIES) has a package; Sweden and Norway carry
 * checks and rules, the others their sources until their laws are mapped (F594 a). Sweden is the default and what held before the
 * choice. The choice is a setting of the workspace (platform/storage/idb, and the backup's manifest, data/workspace), read before
 * the first mode draws (`load`), and the modes that depend on it hear of a change (`subscribe`).
 *
 * Everything national carries a scope: a code of `CODES`. Presets and files carry it as `country` (presets/api, the geodata
 * services, the orthophotos), an IDS template in its file name's prefix (SE-Dataspatium_Grund.ids; none is international), and the
 * app's own cards, tools, templates, processes and AI tools in the one table `SCOPES` here, by the name the modes ask with. The modes
 * ask `shows(entry)` and `applies(scope)` and never test the country themselves. What reads a file in its own format (a Swedish plan,
 * a Norwegian SOSI plan) is data and follows the file, not the package (F593 a); so do coordinate systems, boundaries, code lists,
 * identity numbers and background maps.
 *
 * The language of the interface and the package are two choices (F591 a): a package has its `languages` (a country may have several,
 * and one language may be spoken in several countries), and `term(key)` gives its technical words in the package's term language,
 * whatever the interface's language is.
 *
 * In Germany the building regulations are each state's own (P-2732, B-388): the package has `states`, and one of them is chosen beside
 * the country. A state with `law` is mapped, and its sets in the register carry `state`; without a state, or with one that is not
 * mapped, nothing is tried by building regulations (`lacking`), and one state's figures are never used for another.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/country', ['platform/storage/idb', 'data/rulesets'], (idb, rulesets) => {
    const SETTING = 'country';
    const LANGUAGE_SETTING = 'country.language';
    const STATE_SETTING = 'country.state';
    const DEFAULT = 'SE';
    /** No package: only what is international, and the sources marked EU or INT. */
    const INT = 'INT';
    /** The scopes, in the order of api/schema COUNTRIES (a test keeps them equal). */
    const CODES = ['SE', 'DK', 'NO', 'FI', 'IS', 'FO', 'GL', 'AX', 'DE', 'NORDIC', 'EU', 'INT'];
    /** The Norwegian NTM zones. */
    const NTM = Array.from({ length: 26 }, (_v, i) => 5 + i);
    const NONE = { plan: [], compound: [] };
    /**
     * The packages in the order the card lists them, each with what it governs: the area standard, the classification systems and the
     * height system (`area`, `classification`, `heights`: the names in the register, data/rulesets), the laws, the plan systems and the compound systems with the heights offered when a model is placed, the
     * languages of its terms (the first is the default) and whether it is Nordic (the sources marked NORDIC apply). An empty `area`
     * or `law` is not mapped yet (the Faroese law: whether nr. 13 of 21 May 1954 is in force could not be read at logir.fo). The app's IDS templates (presets/ids) belong to the package their file name begins with.
     * @type {Array<{code: string, nordic: boolean, languages: string[], area: string, law: string[], classification: string[],
     *   heights: string, crs: {plan: number[], compound: number[]}}>}
     */
    const PACKAGES = /** @type {any[]} */ ([
      { code: INT, nordic: false, languages: [], law: [], crs: NONE },
      {
        code: 'SE', nordic: true, languages: ['sv'], law: ['PBL (2010:900)', 'PBF (2011:338)', 'BFS 2020:5'],
        crs: { plan: [3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018], compound: [5845, 5846, 5847, 5848, 5849, 5850, 5851, 5852, 5853, 5854, 5855, 5856, 5857] },
      },
      {
        code: 'NO', nordic: true, languages: ['nb', 'nn'], law: ['PBL (LOV-2008-06-27-71)', 'SAK10 (FOR-2010-03-26-488)', 'TEK17 (FOR-2017-06-19-840)'],
        crs: { plan: [25832, 25833, 25835, ...NTM.map((z) => 5100 + z)], compound: [5972, 5973, 5975, ...NTM.map((z) => 5940 + z)] },
      },
      { code: 'DK', nordic: true, languages: ['da'], law: ['Byggeloven (LBK nr 1178 af 23/09/2016)', 'BR18 (BEK nr 1399 af 12/12/2019)', 'Planloven (LBK nr 572 af 29/05/2024)'], crs: { plan: [25832, 25833], compound: [7416, 7417] } },
      { code: 'FI', nordic: true, languages: ['fi', 'sv'], law: ['Rakentamislaki (751/2023)', 'Alueidenkäyttölaki (132/1999)'], crs: { plan: [3067], compound: [] } },
      { code: 'IS', nordic: true, languages: ['is'], law: ['Skipulagslög (nr. 123/2010)', 'Lög um mannvirki (nr. 160/2010)', 'Skipulagsreglugerð (nr. 90/2013)', 'Byggingarreglugerð (nr. 112/2012)'], crs: { plan: [3057, 5325, 8088], compound: [9951, 9952, 9953] } },
      { code: 'AX', nordic: true, languages: ['sv'], law: ['PBL (2008:102)', 'PBF (2008:107)'], crs: { plan: [3067], compound: [] } },
      { code: 'FO', nordic: true, languages: ['fo', 'da'], law: ['BK17 (kunngerð nr. 72 frá 27. juni 2016)'], crs: { plan: [5316, 25829], compound: [5318] } },
      { code: 'GL', nordic: true, languages: ['kl', 'da'], law: ['BR06 (Hjemmestyrets bekendtgørelse nr. 13 af 18. august 2006)', 'Byggeri (Inatsisartutlov nr. 13 af 26. maj 2010, LBK nr. 76 af 08/12/2023)', 'Planlægning og arealanvendelse (Inatsisartutlov nr. 17 af 17. november 2010, LBK nr. 4 af 25/01/2024)'], crs: NONE },
      // The federation's acts; the building regulations stand with the state. No compound system: 5555 and 5556 carry the older DHHN92, and there is none with UTM and DHHN2016.
      { code: 'DE', nordic: false, languages: ['de'], law: ['BauGB (3. November 2017)', 'BauNVO (21. November 2017)', 'PlanZV (18. Dezember 1990)', 'GModG (8. August 2020)', 'ArbStättV (12. August 2004)'], crs: { plan: [25832, 25833], compound: [] },
        states: [{ code: 'HE', name: 'Hessen', law: ['HBO (28. Mai 2018)'] }].concat([['BW', 'Baden-Württemberg', 'LBO (16. März 2026)'], ['BY', 'Bayern', 'BayBO (14. August 2007)'], ['BE', 'Berlin', 'BauO Bln (29. September 2005)'], ['BB', 'Brandenburg', 'BbgBO (15. November 2018)'], ['HB', 'Bremen', 'BremLBO (29. Mai 2024)'], ['HH', 'Hamburg', 'HBauO (6. Januar 2025)'], ['MV', 'Mecklenburg-Vorpommern'], ['NI', 'Niedersachsen', 'NBauO (3. April 2012)', 'DVO-NBauO (26. September 2012)'],
          ['NW', 'Nordrhein-Westfalen', 'BauO NRW 2018 (21. Juli 2018)'], ['RP', 'Rheinland-Pfalz', 'LBauO (24. November 1998)'], ['SL', 'Saarland'], ['SN', 'Sachsen', 'SächsBO (11. Mai 2016)'], ['ST', 'Sachsen-Anhalt'], ['SH', 'Schleswig-Holstein'], ['TH', 'Thüringen', 'ThürBO (2. Juli 2024)']].map(([code, name, ...law]) => ({ code, name, law }))) },
    ]).map((c) => Object.assign(c, { area: rulesets.namesOf(c.code, 'area')[0] || '', classification: rulesets.namesOf(c.code, 'classification'), heights: rulesets.namesOf(c.code, 'heights')[0] || '' }));
    /**
     * Where a law of a package is read: the official collection's own page, by the name in `law`, looked up on
     * 2026-12-23. The sections that `area` and TERMS build on were read there in the original; Planloven and Alueidenkäyttölaki only by
     * their title and status. Greenland's two laws
     * were read in the official collection's consolidated text. Of the Faroese law only the building order was read, not the act it rests on.
     * @type {Record<string, string>}
     */
    const LAW_URLS = {
      'Byggeloven (LBK nr 1178 af 23/09/2016)': 'https://www.retsinformation.dk/eli/lta/2016/1178',
      'BR18 (BEK nr 1399 af 12/12/2019)': 'https://www.retsinformation.dk/eli/lta/2019/1399',
      'Planloven (LBK nr 572 af 29/05/2024)': 'https://www.retsinformation.dk/eli/lta/2024/572',
      'Rakentamislaki (751/2023)': 'https://www.finlex.fi/fi/lainsaadanto/2023/751',
      'Alueidenkäyttölaki (132/1999)': 'https://www.finlex.fi/fi/lainsaadanto/1999/132',
      'Skipulagsreglugerð (nr. 90/2013)': 'https://island.is/reglugerdir/nr/0090-2013',
      'Byggingarreglugerð (nr. 112/2012)': 'https://island.is/reglugerdir/nr/0112-2012',
      'PBL (2008:102)': 'https://www.regeringen.ax/alandsk-lagstiftning/alex/2008102',
      'PBF (2008:107)': 'https://www.regeringen.ax/alandsk-lagstiftning/alex/2008107',
      'BK17 (kunngerð nr. 72 frá 27. juni 2016)': 'https://logir.fo/kunngerd/72-fra-27-06-2016-um-um-bygningskunngerd-2017',
      'BR06 (Hjemmestyrets bekendtgørelse nr. 13 af 18. august 2006)': 'https://nalunaarutit.gl/groenlandsk-lovgivning/2006/bkg-13-2006?sc_lang=da',
      'Byggeri (Inatsisartutlov nr. 13 af 26. maj 2010, LBK nr. 76 af 08/12/2023)': 'https://nalunaarutit.gl/groenlandsk-lovgivning/2023/selvstyrets-lovbekendtgoerelse-nr-76-af-08_12_2023?sc_lang=da',
      'Planlægning og arealanvendelse (Inatsisartutlov nr. 17 af 17. november 2010, LBK nr. 4 af 25/01/2024)': 'https://nalunaarutit.gl/groenlandsk-lovgivning/2024/selvstyrets-lovbekendtgoerelse-nr-4-af-25_01_2024?sc_lang=da',
      // Read 2026-12-25; Hesse's act in the ministry's reading edition, as the state's collection is only read in a browser with scripts.
      'BauGB (3. November 2017)': 'https://www.gesetze-im-internet.de/bbaug/',
      'BauNVO (21. November 2017)': 'https://www.gesetze-im-internet.de/baunvo/',
      'PlanZV (18. Dezember 1990)': 'https://www.gesetze-im-internet.de/planzv_90/',
      'GModG (8. August 2020)': 'https://www.gesetze-im-internet.de/geg/',
      'ArbStättV (12. August 2004)': 'https://www.gesetze-im-internet.de/arbst_ttv_2004/',
      'BayBO (14. August 2007)': 'https://www.gesetze-bayern.de/Content/Document/BayBO',
      'BauO NRW 2018 (21. Juli 2018)': 'https://recht.nrw.de',
      'LBO (16. März 2026)': 'https://www.landtag-bw.de/files/live/sites/LTBW/files/dokumente/gesetzblaetter/2026/GBl2026044.pdf',
      'NBauO (3. April 2012)': 'https://voris.wolterskluwer-online.de/browse/document/919d9cd8-c18b-3a6e-a487-6caca4e62097',
      'DVO-NBauO (26. September 2012)': 'https://voris.wolterskluwer-online.de/browse/document/ea3b178e-a1f4-3df9-80b2-377125be46ac',
      'SächsBO (11. Mai 2016)': 'https://www.revosax.sachsen.de/vorschrift/1779-Saechsische-Bauordnung',
      'BauO Bln (29. September 2005)': 'https://www.berlin.de/sen/stadt/_assets/service/rechtsvorschriften/bereich-bauen/synopseaendbauobln_durchgeb.pdf',
      'HBauO (6. Januar 2025)': 'https://www.luewu.de/wp-content/uploads/2025/08/GVBL_HH_2025-2.pdf',
      'LBauO (24. November 1998)': 'https://mkbwk.rlp.de/fileadmin/07/Bilder/Themen/Baurecht_und_Bautechnik/Bauvorschriften/Bauordnungsrecht/Synopse_LBauO.pdf',
      'BbgBO (15. November 2018)': 'https://bravors.brandenburg.de/gesetze/bbgbo_2016',
      'BremLBO (29. Mai 2024)': 'https://www.gesetzblatt.bremen.de',
      'ThürBO (2. Juli 2024)': 'https://parldok.thueringer-landtag.de/ParlDok/dokument/98016/gesetz_und_verordnungsblatt_nr_9_2024.pdf',
      'HBO (28. Mai 2018)': 'https://wirtschaft.hessen.de/sites/wirtschaft.hessen.de/files/2025-11/hbo_broschuere_stand_oktober_2025-baupaket_i_2.pdf',
    };
    /**
     * The scope of everything national in the app's own code, by the name the modes ask with: `card:` a card in Kontrollera (its
     * data-card), `format:` a format in Inhämta's lists (io/formats), `view:` a part of a view in Bearbeta, `place:` a part of Placera på
     * kartan, `process:` a process of the process guide, `new:` a form of Ny datamängd, `template:` a built-in document template and
     * `ai:` a tool the AI is offered. A scope `rules:<subject>.<figure>` is every country that has the figure in the register
     * (data/rulesets), so that a tool opens for a country when its rules come there. An entry the table does not name is international. Laws and rules follow the package; a check
     * of a file against its own format follows the file and is not here (F593 a).
     * @type {Record<string, string>}
     */
    const SCOPES = {
      // Kontrollera: the checks against Swedish law, plans and guidance (PBL, PBF, BFS, Praxi), and the Norwegian one.
      'card:permit-review': 'SE', 'card:plan-check': 'SE', 'card:site-trial': 'SE', 'card:permit': 'SE', 'card:as-built': 'SE',
      'card:basics': 'SE', 'card:ventilation': 'SE', 'card:bridge-list': 'SE', 'card:base-map': 'SE', 'card:norway-check': 'NO', 'card:germany-check': 'DE', 'card:floor-area-dk': 'DK', 'card:floor-area-fi': 'FI', 'card:floor-area-ax': 'AX', 'card:floor-area-fo': 'FO', 'card:floor-area-gl': 'GL',
      // Analysera has no row: every country keeps the tools, which measure and say where the app holds no rules (B-289, data/ruleset-choice).
      // The control plan and its points have no row: every country keeps them, without what only Swedish law asks (P-1642, ui/kinds/control-plan).
      // Bearbeta: the building right meter, the page for the neighbours' hearing.
      'view:plan-meter': 'SE', 'view:hearing': 'SE',
      // Bearbeta: a German plan changed in its own XPlanGML, with the app's checks of the file (data/xplan-ops).
      'view:xplan-edit': 'DE', 'op:xplan_edit': 'DE', 'new:newgermanplan': 'DE',
      // Inhämta: a country's own format in the lists of formats. A file in it is still recognised and read (F593 a).
      'format:xplanarchive': 'DE',
      // Placera på kartan: Hämta ur planen reads the place from a Swedish detailed plan of the workspace.
      'place:from-plan': 'SE',
      // Hantera: the process guide's processes, Ny översiktsplan and Ny detaljplan.
      'process:bygglov': 'SE', 'process:bygghandling': 'SE', 'process:kontrollplan': 'SE', 'process:lovgranskning': 'SE',
      'new:newplan': 'SE', 'new:newdetailplan': 'SE', 'new:newsite': 'SE',
      // Exportera and Dela: the control plan's templates after the municipalities' forms.
      'template:builtin-kontrollplan-kalmar': 'SE', 'template:builtin-kontrollplan-knivsta': 'SE', 'template:builtin-kontrollplan-haninge': 'SE',
      'template:builtin-kontrollplan-sammanstallning': 'SE', 'template:builtin-kontrollplan-utlatande': 'SE',
      'template:builtin-kontrollplan-dagordning': 'SE', 'template:builtin-kontrollplan-protokoll': 'SE',
      // The AI's tools for plans, Sweden's, and for the rules with a section, wherever the register has such rules (P-1669).
      // The commands that propose the site and the provisions by them: Lantmäteriet's heights, the planbestämmelsekatalog.
      'cmd:generate_site_steps': 'SE', 'cmd:generate_plan_steps': 'SE',
      'ai:get_site_rules': 'SE', 'ai:check_plan': 'SE', 'ai:check_rules': 'rules:access.rules', 'ai:read_section': 'rules:access.rules',
    };
    /**
     * The package's technical words in its term languages, by key (F591 a): the words stand as the package's law writes them,
     * whatever the interface's language is.
     * @type {Record<string, Record<string, Record<string, string>>>}
     */
    const TERMS = {
      NO: {
        eaves: { nb: 'gesimshøyde', nn: 'gesimshøgd' },
        ridge: { nb: 'mønehøyde', nn: 'mønehøgd' },
        bya: { nb: 'BYA', nn: 'BYA' },
        bta: { nb: 'BTA', nn: 'BTA' },
      },
      // BR18 §§ 453 and 455.
      DK: { bta: { da: 'etageareal' }, density: { da: 'bebyggelsesprocent' } },
      // Rakentamislaki 751/2023 7 § and 9 §, in both languages of the law.
      FI: { bta: { fi: 'kerrosala', sv: 'våningsyta' }, right: { fi: 'rakennusoikeus', sv: 'byggrätt' } },
      // Skipulagsreglugerð 90/2013: the definitions (nýtingarhlutfall) and what a deiliskipulag states of buildings.
      IS: { bta: { is: 'brúttóflatarmál' }, density: { is: 'nýtingarhlutfall' }, ridge: { is: 'mænishæð' } },
      // PBL (2008:102) 2 § points 5 and 18; taknockshöjd in the exemptions from bygglov.
      AX: { bta: { sv: 'våningsyta' }, bya: { sv: 'byggnadsarea' }, ridge: { sv: 'taknockshöjd' } },
      // BK17 kap. 2.2.1 and 2.2.3.
      FO: { bta: { fo: 'hæddarvídd' }, density: { fo: 'byggistig' }, ridge: { fo: 'møna' } },
      // BauNVO §§ 19 and 20.
      DE: { bta: { de: 'Geschossfläche' }, bya: { de: 'Grundfläche' }, density: { de: 'Geschossflächenzahl (GFZ)' } },
    };
    const listeners = new Set();
    /** @type {string|null} */
    let chosen = null;
    /** @type {string|null} */
    let chosenLanguage = null;
    /** @type {string|null} */
    let chosenState = null;

    const upper = (v) => String(v === undefined || v === null ? '' : v).trim().toUpperCase();
    /** A package's entry, or null. @param {any} code */
    const of = (code) => PACKAGES.find((c) => c.code === upper(code)) || null;
    /** The package in effect: the choice, else Sweden. @returns {string} */
    const current = () => chosen || DEFAULT;
    /** The entry of the package in effect. */
    const profile = () => /** @type {any} */ (of(current()));
    /** Whether the package in effect is this one. @param {string} code */
    const is = (code) => current() === upper(code);
    /** The states of the package in effect, or of the one given; empty where the building regulations are the country's own. @param {string} [code] @returns {any[]} */
    const states = (code) => { const pkg = of(code || current()); return (pkg && pkg.states) || []; };
    /** The state chosen in the package in effect, its entry; null for none, or where the package has no states. @returns {{code: string, name: string, law: string[]}|null} */
    const state = () => states().find((s) => s.code === chosenState) || null;
    /** What keeps the building regulations from being tried: no state is chosen, or the chosen one's act is not mapped; '' for nothing. @returns {''|'choose'|'unmapped'} */
    const lacking = () => (!states().length ? '' : !state() ? 'choose' : state().law.length ? '' : 'unmapped');
    /** The names of the states whose building act the app has, in the package's order. @param {string} [code] @returns {string[]} */
    const mapped = (code) => states(code).filter((s) => s.law.length).map((s) => s.name);
    /** The laws in effect: the package's and the chosen state's. @returns {string[]} */
    const laws = () => { const s = state(); return (s ? s.law : []).concat(profile().law); };
    /**
     * A country's name, with the state whose rules are meant where it has states: "Tyskland, Hessen". @param {(key: string, p?: any) => string} t
     * @param {string} [code] @param {string|null} [which] a state's code, null for none said; the chosen one unless given
     */
    function nameOf(t, code = current(), which) {
      const name = t('country.' + code); if (!states(code).length || which === null) return name;
      const s = which ? states(code).find((x) => x.code === which) : code === current() ? state() : null;
      return name + ', ' + (s ? s.name : t('country.state.nochoice'));
    }
    /** Whether a set of the register applies here: its country, and its state where it belongs to one. @param {{country: string, state?: string}} set @param {string} [code] @returns {boolean} */
    function fits(set, code) { const s = state(); return applies(set.country, code) && (!set.state || (code && code !== current() ? states(code).some((x) => x.code === set.state) : !!s && s.code === set.state)); }

    /** The countries of a scope that rests on the register (rules:energy.um), null for a scope that is a code. @param {any} scope @returns {string[]|null} */
    function ruled(scope) { const m = /^rules:([a-z]+)(?:\.(\w+))?$/.exec(String(scope || '')); return m ? rulesets.countriesOf(m[1], m[2]) : null; }
    /**
     * Whether a scope applies under a package (the one in effect unless given): INT and EU always, and so does a thing without a
     * scope; NORDIC when the package is Nordic; a country's or area's code only under its own package; an unknown code never.
     * @param {any} scope @param {string} [code] @returns {boolean}
     */
    function applies(scope, code) {
      const by = ruled(scope);
      if (by) return by.some((c) => applies(c, code));
      const s = upper(scope) || INT;
      if (s === INT || s === 'EU') return true;
      const pkg = of(code || current());
      if (!pkg || !CODES.includes(s)) return false;
      if (s === 'NORDIC') return pkg.nordic;
      return s === pkg.code;
    }
    /** The scope of an entry: its row of SCOPES, INT when it has none. @param {string} entry */
    const scopeOf = (entry) => SCOPES[entry] || INT;
    /** Whether an entry (a card, a tool, a template …) is shown under the package in effect. @param {string} entry */
    const shows = (entry) => applies(scopeOf(entry));
    /**
     * The entries of a list that the package in effect hides, grouped by the scope they belong to, in the list's order.
     * @param {string[]} entries @returns {Array<{scope: string, entries: string[]}>}
     */
    function hiddenBy(entries) {
      const groups = new Map();
      for (const e of entries) {
        if (shows(e)) continue;
        const s = (ruled(scopeOf(e)) || [scopeOf(e)])[0];
        if (!groups.has(s)) groups.set(s, []);
        groups.get(s).push(e);
      }
      return Array.from(groups, ([scope, list]) => ({ scope, entries: list }));
    }
    /** The scope of an IDS template from its file name's prefix (SE-…); a file without a known prefix is international. @param {string} name */
    function idsScope(name) {
      const m = /^([A-Za-z]+)[-_]/.exec(String(name || '').replace(/^.*\//, ''));
      return m && CODES.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : INT;
    }
    /** Whether an IDS template of presets/ids applies under the package in effect. @param {string} name */
    const idsShown = (name) => applies(idsScope(name));

    /** The term languages of the package in effect. @returns {string[]} */
    const languages = () => profile().languages.slice();
    /** The term language in effect: the choice when the package has it, else the package's first, null for none. @returns {string|null} */
    const termLanguage = () => { const langs = profile().languages; return chosenLanguage && langs.includes(chosenLanguage) ? chosenLanguage : langs[0] || null; };
    /**
     * A technical word of the package in effect (or the one given) in its term language; null when it has none for the key.
     * @param {string} key @param {string} [code] @returns {string|null}
     */
    function term(key, code) {
      const pkg = of(code || current());
      const words = pkg && TERMS[pkg.code] ? TERMS[pkg.code][key] : null;
      if (!words) return null;
      const lang = pkg.code === current() ? termLanguage() : pkg.languages[0];
      return words[lang || ''] || words[pkg.languages.find((l) => words[l]) || ''] || null;
    }

    /** The keys of the technical words the package in effect has. @returns {string[]} */
    const terms = () => Object.keys(TERMS[current()] || {});

    const notify = () => { for (const fn of Array.from(listeners)) { try { fn(current()); } catch (err) { console.error(err); } } };
    /** Read the choice (the shell, before the first mode draws). @returns {Promise<string>} */
    async function load() {
      try { const v = await idb.getSetting(SETTING, null); chosen = of(v) ? upper(v) : null; } catch (_e) { chosen = null; }
      try { const l = await idb.getSetting(LANGUAGE_SETTING, null); chosenLanguage = typeof l === 'string' && l ? l : null; } catch (_e) { chosenLanguage = null; }
      try { const s = await idb.getSetting(STATE_SETTING, null); chosenState = typeof s === 'string' && s ? s : null; } catch (_e) { chosenState = null; }
      return current();
    }
    /**
     * Choose a package, or null for the default; stored first, so that a failed write changes nothing.
     * @param {string|null} code @returns {Promise<string>} the package in effect
     */
    async function set(code) {
      if (code !== null && !of(code)) throw new Error('Unknown national package: ' + code);
      const c = code === null ? null : upper(code);
      if (c === null) await idb.deleteSetting(SETTING); else await idb.setSetting(SETTING, c);
      chosen = c;
      notify();
      return current();
    }
    /**
     * Choose the term language among the package's, or null for its first. @param {string|null} lang @returns {Promise<string|null>}
     */
    async function setLanguage(lang) {
      if (lang !== null && !profile().languages.includes(lang)) throw new Error('Not a language of the package: ' + lang);
      if (lang === null) await idb.deleteSetting(LANGUAGE_SETTING); else await idb.setSetting(LANGUAGE_SETTING, lang);
      chosenLanguage = lang;
      notify();
      return termLanguage();
    }
    /** Choose a state of the package in effect, or null for none; stored first. @param {string|null} code @returns {Promise<any>} the state in effect */
    async function setState(code) {
      if (code !== null && !states().some((s) => s.code === upper(code))) throw new Error('Not a state of the package: ' + code);
      const c = code === null ? null : upper(code);
      if (c === null) await idb.deleteSetting(STATE_SETTING); else await idb.setSetting(STATE_SETTING, c);
      chosenState = c;
      notify();
      return state();
    }
    /** @param {(code: string) => void} fn @returns {() => void} */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    return {
      PACKAGES, COUNTRIES: PACKAGES, CODES, SCOPES, TERMS, LAW_URLS, DEFAULT, INT, of, current, profile, is, applies, scopeOf, shows, hiddenBy,
      idsScope, idsShown, languages, termLanguage, term, terms, states, mapped, state, lacking, laws, nameOf, fits, load, set, setLanguage, setState, subscribe, choice: () => chosen, languageChoice: () => chosenLanguage, stateChoice: () => chosenState,
    };
  });
})();
