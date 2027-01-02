// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's papers as a part of its logbook (P-2007; analysis/logbook-parts): the documents the model refers to, which of them end, and which ones are
 * expected but not there, by the national package in effect. The list says where each is expected from and never that this building must have it: the rules
 * decide that for each building, and a country whose sources have not been read has the common ones alone. A document is known by its name, its number and what it is
 * for, in Swedish or English. Nothing is fetched, and an address is only ever a link.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-documents', ['analysis/logbook', 'data/control-due', 'data/country', 'data/log-steps', 'data/log-events', 'ui/i18n'], (logbook, controlDue, country, logSteps, logEvents, i18n) => {
    const t = i18n.t; const col = (key) => ({ name: t('logbook.papers.col.' + key), type: 'text' }); const clean = (v) => String(v === null || v === undefined ? '' : v).trim();
    /** How many days ahead the end of a document counts as near. */ const SOON = 90;
    const word = (w) => new RegExp(`(?:^|[^\\p{L}])(?:${w})(?![\\p{L}])`, 'iu');
    /** The kinds beside those of analysis/logbook, by name, number or purpose. @type {Array<[string, RegExp]>} */
    const WORDS = [
      ['productpass', word('(?:digitalt )?produktpass(?:et)?|(?:digital )?product passports?|dpp')], ['wasteplan', word('avfallshanteringsplan(?:en)?|waste management plan')],
      ['permit', word('bygglov(?:et)?|rivningslov(?:et)?|startbesked(?:et)?|slutbesked(?:et)?|building permit|permits? and final clearance|lov och slutbesked')], ['structure', word('konstruktionsdokumentation(?:en)?|structural documentation')],
      ['fire', word('brandskyddsdokumentation(?:en)?|brandskyddsbeskrivning(?:en)?|fire safety documentation')], ['moisture', word('fuktsäkerhets\\p{L}*|fuktdokumentation(?:en)?|moisture documentation')], ['noise', word('buller\\p{L}*|ljuddokumentation(?:en)?|noise documentation')],
      ['drawing', word('relationsritning(?:ar|arna)?|ritning(?:ar|arna)?|as-built drawings?|drawings?')], ['safetyfile', word('arbetsmiljödokumentation(?:en)?|akt om säkerhet vid senare arbeten|health and safety file|safety file for later work')],
      ['ovk', word('ovk(?:-?\\p{L}+)?|ventilationskontroll\\p{L}*')], ['inspection', word('hissbesiktning\\p{L}*|besiktningsprotokoll(?:et)?|protokoll från återkommande kontroll|inspection (?:certificate|record|report)s?|records? of recurring inspection')],
    ];
    const COMMON = ['operation', 'drawing', 'permit'].map((kind) => ({ kind, source: '' }));
    /** What is expected where, as read in the acts themselves. `free`: of one's own will. The names of the acts are their own and not translated. @type {Record<string, Array<{kind: string, source: string, free?: boolean, of?: string}>>} of: only in a model with one of these */
    const EXPECTED = {
      SE: [{ kind: 'operation', source: 'BFS 2024:6, 2024:7, 2024:8, 2024:10, 2026:9' }, { kind: 'structure', source: 'BFS 2024:6, 2024:7, 2024:8, 2024:10, 2026:9' }, { kind: 'fire', source: 'BFS 2024:6, 2024:7, 2024:8, 2024:10, 2026:9' }, { kind: 'moisture', source: 'BFS 2024:6, 2024:7, 2024:8, 2024:10, 2026:9' }, { kind: 'noise', source: 'BFS 2024:6, 2024:7, 2024:8, 2024:10, 2026:9' },
        { kind: 'safetyfile', source: 'AFS 2023:3 10 kap.' }, { kind: 'ovk', source: 'PBF (2011:338) 5 kap.' }, { kind: 'inspection', source: 'PBF (2011:338) 5 kap.', of: 'IFCTRANSPORTELEMENT' }, { kind: 'energy', source: 'lag (2006:985) om energideklaration för byggnader' }, { kind: 'wasteplan', source: 'PBL (2010:900) 10 kap. 8 a §' }, { kind: 'passport', source: 'SFS 2026:869', free: true }],
      NO: [{ kind: 'operation', source: 'TEK17 § 4-1, § 4-2' }, { kind: 'safetyfile', source: 'Byggherreforskriften § 12' }],
      DK: [{ kind: 'operation', source: 'BR18' }, { kind: 'safetyfile', source: '92/57/EEG art. 5 c' }],
      FI: [{ kind: 'operation', source: 'Rakentamislaki (751/2023) 139 §' }, { kind: 'safetyfile', source: '92/57/EEG art. 5 c' }],
      IS: [{ kind: 'operation', source: 'Byggingarreglugerð (nr. 112/2012) 16.1' }],
    };
    /** What a building's logbook is expected to have in a country, its own acts before the common list. @param {string} [code] */
    const expected = (code = country.current()) => { const own = EXPECTED[code] || []; return own.concat(COMMON.filter((x) => !own.some((y) => y.kind === x.kind))); };
    const KINDS = Array.from(new Set(Object.values(EXPECTED).flat().concat(COMMON).map((x) => x.kind).concat('productpass', 'safety', 'performance', 'epd', 'climate', 'lifecycle', 'readiness')));
    const kindName = (/** @type {string} */ kind) => t((i18n.has('logbook.papers.kind.' + kind) ? 'logbook.papers.kind.' : 'logbook.kind.') + kind);
    const fileOf = (link) => { const last = clean(link).split(/[?#]/)[0].split('/').pop() || ''; try { return decodeURIComponent(last); } catch (_e) { return last; } };
    /** Every kind a document is, by all it says of itself. @param {string[]} texts @returns {string[]} */
    function kindsOf(texts) {
      const all = texts.map((x) => clean(x).replace(/_/g, ' ')).filter(Boolean); const own = WORDS.filter(([, re]) => all.some((x) => re.test(x))).map(([k]) => k);
      return Array.from(new Set(own.concat(all.map((x) => logbook.documentKind(x)).filter((k) => k !== 'other'))));
    }
    const stateOf = (until, today) => { if (!until) return ''; const { state, days } = controlDue.stateOf({ due: until }, today); return state === 'overdue' ? 'ended' : days <= SOON ? 'soon' : 'valid'; };

    /** @typedef {{name: string, number: string, location: string, sum: string, day: string, until: string, state: string, kinds: string[], count: number}} Paper */
    /**
     * The papers in the model and what is expected but not there. @param {string} id @param {any} read data/log-events' @param {string} [today]
     * @returns {Promise<{papers: Paper[], lacks: Array<{kind: string, source: string, free?: boolean, ended: boolean}>, country: string}>}
     */
    async function gather(id, read, today = controlDue.today()) {
      const papers = new Map(); const keyOf = (name, number, location) => JSON.stringify([name, number, location]);
      for (const p of read ? read.papers || [] : []) papers.set(keyOf(p.name, p.identification, p.location), { name: p.name, number: p.sum ? '' : p.identification, location: p.location, sum: p.sum, day: p.day, until: p.until, state: stateOf(p.until, today), kinds: kindsOf([p.name, p.identification, p.purpose, fileOf(p.location)]), count: p.count });
      // Those of the products' own sets (IFC 4.3), and what a document is classified as.
      for (const d of await logbook.documentsOf(id)) {
        const key = keyOf(d.name, d.number, d.link); const kinds = kindsOf([d.name, d.number, d.description, fileOf(d.link)]).concat(d.kind === 'other' ? [] : d.kind); const had = papers.get(key);
        if (had) { had.kinds = Array.from(new Set(had.kinds.concat(kinds))); had.count = Math.max(had.count, d.ids.length); } else papers.set(key, { name: d.name, number: /^sha256:/i.test(d.number) ? '' : d.number, location: d.link, sum: '', day: '', until: '', state: '', kinds: Array.from(new Set(kinds)), count: d.ids.length });
      }
      const list = Array.from(papers.values()).sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999') || a.name.localeCompare(b.name)); const have = new Set(list.filter((p) => p.state !== 'ended').flatMap((p) => p.kinds)); const had = new Set(list.flatMap((p) => p.kinds));
      const { engine } = await D.require('data/datasets').ensureOpen(id); const there = new Set(); for (const x of expected()) if (x.of) { const r = await engine.exec('select 1 from _entities where upper(typ) = ? limit 1', [x.of]).catch(() => []); if (r[0] && r[0].values.length) there.add(x.of); }
      return { papers: list, lacks: expected().filter((x) => !have.has(x.kind) && (!x.of || there.has(x.of))).map((x) => Object.assign({ ended: had.has(x.kind) }, x)), country: country.current() };
    }
    /** Where it is expected, and that the one there is has ended. */
    const sourceText = (/** @type {any} */ x) => { const from = x.source ? t(x.free ? 'logbook.papers.source.free' : 'logbook.papers.source.act', { source: x.source }) : t('logbook.papers.source.common'); return x.ended ? `${from.replace(/\.$/, '')}. ${t('logbook.papers.source.ended')}` : from; };
    const kindsText = (/** @type {any} */ p) => p.kinds.map(kindName).join(', ') || t('logbook.kind.other'); const stateText = (/** @type {any} */ p) => (p.state ? t('logbook.papers.state.' + p.state) : '');

    /**
     * The steps that refer to a paper, on the elements it is about or the building. @param {any} read @param {Array<string|number>} ids
     * @param {{kind: string, name?: string, number?: string, link?: string, day?: string, until?: string, decided?: string}} v @param {{name: string, sum: string}|null} file one kept beside the model (data/log-files)
     */
    function steps(read, ids, v, file) {
      if (read.old) throw new Error(t('logbook.event.err.old')); const link = clean(v.link);
      if (link && !/^https?:\/\/\S+$/i.test(link)) throw new Error(t('logbook.form.err.link')); if (!link && !file && !clean(v.number)) throw new Error(t('logbook.papers.err.none'));
      const day = (key) => { const x = clean(v[key]); if (!x) return ''; const d = logEvents.dayOf(x); if (!d) throw new Error(t('logbook.event.err.day')); return d; };
      const [made, until, decided] = ['day', 'until', 'decided'].map(day); if (made && until && until < made) throw new Error(t('logbook.papers.err.order'));
      // A file here is known by its sum; an address without a number is its own identity.
      const identification = file ? 'sha256:' + file.sum : clean(v.number) || link; if (identification.length > 255) throw new Error(t('logbook.papers.err.number'));
      const name = clean(v.name) || (file ? file.name : kindName(v.kind)); const out = [];
      for (let i = 0; i < ids.length; i += logSteps.MOST_IDS) {
        const some = ids.slice(i, i + logSteps.MOST_IDS); out.push({ tool: 'set_document', args: Object.assign({ ids: some, name, identification, location: link || null, purpose: kindName(v.kind) }, made ? { created: made } : {}, until ? { valid_until: until } : {}) });
        if (v.kind === 'wasteplan' && decided) out.push({ tool: 'set_approval', args: { ids: some, name, identifier: clean(v.number) || null, status: t('logbook.papers.decided.status'), date: decided } });
      }
      return out;
    }

    const tables = (/** @type {any} */ x) => [
      { id: 'papers', columns: [col('kind'), col('name'), col('number'), col('link'), col('day'), col('until'), col('state')], rows: x.papers.map((p) => [kindsText(p), p.name || null, p.number || null, p.location || null, p.day || null, p.until || null, stateText(p) || null]) },
      { id: 'paperslack', columns: [col('kind'), col('source')], rows: x.lacks.map((y) => [kindName(y.kind), sourceText(y)]) }].filter((y) => y.rows.length);
    const text = (/** @type {any} */ x) => { const ends = x.papers.filter((p) => p.until); return [
      { title: t('logbook.papers.ends'), lead: '', head: ['kind', 'name', 'until', 'state'].map((k) => t('logbook.papers.col.' + k)), rows: ends.map((p) => [kindsText(p), p.name, p.until, stateText(p)]) },
      { title: t('logbook.papers.lacks'), lead: t('logbook.papers.lead'), head: ['kind', 'source'].map((k) => t('logbook.papers.col.' + k)), rows: x.lacks.map((y) => [kindName(y.kind), sourceText(y)]) }].filter((y) => y.rows.length); };
    const missing = (/** @type {any} */ x) => { const ended = x.papers.filter((p) => p.state === 'ended'); return ended.length ? [{ code: 'papersended', n: ended.length, examples: ended.slice(0, 5).map((p) => p.name) }] : []; };
    return { id: 'papers', SOON, EXPECTED, KINDS, expected, kindsOf, kindName, sourceText, kindsText, stateText, steps, gather, tables, text, missing };
  });
})();
