// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The quality report of an IFC model (P-434): the latest result of every check the app keeps for it (data/ifc-validation: the
 * server's validation, the schema, IDS, model health, design, clashes, text aimed at an AI) and its georeference, read from the file
 * now, in one place; an IDS check per file, and the cards' own checks (P-1255). A check that has not been run is said to be so, and one of an older version of the model too: the report counts
 * nothing as passed that nobody has tried. The findings a person has approved follow with the reason, by whom and when (P-908). Markdown first, then Word (docgen/builders-office).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/model-quality', ['data/datasets', 'data/ifc-validation', 'data/georef', 'ui/i18n', 'data/approvals', 'data/clash-store', 'analysis/findings', 'data/country', 'data/ruleset-choice'], (datasets, validation, georef, i18n, approvals, clashes, findings, country, choice) => {
    const t = i18n.t;
    const n = (v) => i18n.formatNumber(Number(v) || 0);
    const num = (v, d) => i18n.formatNumber(Number(v), { maximumFractionDigits: d });
    /** The checks in the report's order. */
    const CHECKS = ['server', 'schema', 'ids', 'health', 'design', 'rooms', 'network', 'topology', 'classes', 'basics', 'rules', 'clash', 'injection'];
    /** Those of a national package, told of only where it shows (data/country). */
    const NATIONAL = ['basics'];
    /** The checks told of only once they have run, and the names of those that go by their card's. */
    const TITLES = { rooms: 'roomcheck.title', network: 'netcheck.title', topology: 'kontrollera.topology', classes: 'kontrollera.classes', suspects: 'suspects.title', drawing: 'drawcheck.title', 'sheet-clashes': 'sheetclash.title', basics: 'kontrollera.basics', rules: 'rulelib.title',
      'void-provisions': 'voidprov.title', 'fire-penetrations': 'firepen.title', logcheck: 'logcheck.title', terrain: 'tincheck.title', import: 'importcheck.title', furniture: 'furniture.title', cloud: 'cloudcheck.title', native: 'kontrollera.native', naming: 'naming.title', designations: 'designations.title', bsdd: 'bsddcheck.title',
      'plan-check': 'plancheck.title', permit: 'permit.title', 'as-built': 'asbuilt.title', 'norway-check': 'norway.title', 'germany-check': 'germany.name', federated: 'kontrollera.federated', 'engine-compare': 'enginecompare.title' };
    /** A check's name. @param {string} id @param {any} [r] its result: an IDS check goes by its file */
    const nameOf = (id, r) => (TITLES[id] ? t(TITLES[id]) : t('modelquality.check.' + id) + (id === 'ids' && r && r.file ? ': ' + r.file : ''));
    const bySeverity = (list) => ['critical', 'major', 'minor', 'info'].map((s) => [s, list.filter((c) => c.severity === s).length]).filter(([, k]) => k).map(([s, k]) => `${t('modelhealth.severity.' + s)}: ${n(k)}`).join(', ');

    /** One check's result as a state and a sentence. @param {string} id @param {any} r @returns {{state: 'ok'|'warn'|'unknown'|'untried'|'partly'|'empty'|'none'|'measured'|'exempt', text: string}} */
    function outcome(id, r) { return id === 'rules' && r ? metFirst(said(id, r), r) : said(id, r); }
    /** @param {string} id @param {any} r */
    function said(id, r) {
      if (!r || (id === 'server' && !r.status)) return { state: 'none', text: t('modelquality.notrun') };
      const found = (count) => (count ? { state: /** @type {const} */ ('warn'), text: t('modelquality.findings', { n: n(count) }) } : { state: /** @type {const} */ ('ok'), text: t('modelquality.clean') });
      // A pass that leaves the project's IDS files untried is a pass in part (P-2364).
      const rest = id === 'server' ? validation.untriedWords(r) : ''; const why = id === 'server' ? validation.reasonWords(r.reason) : '';
      if (id === 'server' && (r.idsUntried || rest || why)) return { state: r.status === 'passed' ? 'partly' : r.status === 'issues' || r.status === 'warnings' ? 'warn' : 'none', text: [t('validation.status.' + r.status, { n: n(r.issues) }), [why, r.idsUntried ? t('validation.ids.untried', { n: r.idsUntried }) : '', rest ? t('validation.untried', { names: rest }) : ''].filter(Boolean).join(' ')].join('. ') };
      if (id === 'server') return { state: r.status === 'passed' ? 'ok' : r.status === 'issues' || r.status === 'warnings' ? 'warn' : 'none', text: t('validation.status.' + r.status, { n: n(r.issues) }) };
      if (id === 'schema') return found(r.findings);
      if (id === 'injection') return found(r.count);
      if (id === 'clash') {
        // What took no part in the check is told of, and without a clash found it is no clean bill. A server may not say how many it tried.
        const left = [r.missing ? t('clash.missing', { n: n(r.missing) }) : '', r.parted ? t('clash.parted', { n: n(r.parted) }) : '', !r.server && (r.setA === 0 || r.setB === 0) ? t('modelquality.clash.empty') : ''].filter(Boolean).join(' ');
        return !left ? found(r.count) : { state: r.count ? 'warn' : 'unknown', text: [t('modelquality.findings', { n: n(r.count || 0) }), left].join(' ') };
      }
      if (id === 'ids') {
        // Nothing in it could be tried: no finding, and the reason (J142). What the model has nothing of was nothing to try (P-2066).
        if (r.why) return { state: r.why === 'none' ? 'empty' : 'untried', text: t('modelquality.untried.' + r.why, { file: r.file || 'IDS' }) };
        const untested = r.untested ? ' ' + t('modelquality.untested', { n: n(r.untested) }) : '';
        // Where no specification applied to anything there was nothing to try, and beside those that passed the check was made in part (P-2066).
        const failed = r.fail || r.failed; const none = !failed && !r.checks && !r.met && r.untested > 0 && r.untested >= (r.specs || 0);
        if (none) return r.python ? { state: 'unknown', text: untested.trim() } : { state: 'empty', text: t('modelquality.empty') + untested };
        const lacks = r.failed ? ' ' + t('modelquality.ids.failed', { n: n(r.failed) }) : '';
        return { state: failed || (!r.checks && !r.met) ? 'warn' : r.untested ? 'partly' : 'ok', text: t('modelquality.ids', { file: r.file || 'IDS', pass: n(r.pass), fail: n(r.fail) }) + lacks + untested };
      }
      // Measured where the app holds no rules to try (B-289): neither findings nor a clean bill.
      if (r.state === 'measured') return { state: 'measured', text: t('modelquality.measured', { n: n(r.count) }) };
      // What a rule had no measure for is no finding, and not clean either.
      if (Number(r.unknown) > 0) return { state: r.count ? 'warn' : 'unknown', text: [r.count ? found(r.count).text : '', t('modelquality.unknown', { n: n(r.unknown) })].filter(Boolean).join(' ') };
      // With nothing to try it is neither clean nor a fault, and what could not be tried beside the rest is told of (G499).
      const some = Array.isArray(r.checks) ? r.checks.length : r.count || r.state === 'warn';
      if (r.tried === 0 && !some) return { state: 'empty', text: t(r.lacks ? 'modelquality.empty.' + r.lacks : 'modelquality.empty') };
      const left = Number(r.left) > 0 ? t('modelquality.left', { n: n(r.left) }) : '';
      if (left && !some) return { state: 'partly', text: [t('modelquality.clean.part'), left].join(' ') };
      const got = byChecks(r, found);
      return left ? { state: ['ok', 'info'].includes(got.state) ? 'partly' : got.state, text: [got.text.replace(/([^.])$/, '$1.'), left].join(' ') } : got;
    }
    /** A building's rules: how many are met comes first, then what the others say (P-2400). @param {any} got @param {any} r */
    const metFirst = (got, r) => (r.of > 0 ? { state: got.state, text: [t('rulelib.met', { n: Number(r.met) || 0, of: n(r.of) }) + '.', got.state === 'ok' ? '' : got.text].filter(Boolean).join(' ') } : got);
    /** A result as its checks by severity, or as its number. @param {any} r @param {(count: number) => any} found */
    function byChecks(r, found) {
      if (!Array.isArray(r.checks)) return { state: r.state === 'warn' || r.count ? 'warn' : 'ok', text: r.count ? found(r.count).text : r.state === 'warn' ? t('modelquality.state.warn') : t('modelquality.clean') };
      const checks = r.checks;
      // What the requirements allow only as an exception is no fault, and not clean either: somebody has to have allowed it (G763).
      if (r.exempt > 0 && !checks.some((c) => c.severity !== 'info')) return { state: 'exempt', text: t('modelquality.exempt', { n: n(r.exempt) }) };
      // What is only told of is no fault, but "no findings" over a list of them is not true either (G810).
      return { state: checks.some((c) => c.severity !== 'info') ? 'warn' : checks.length ? 'info' : 'ok', text: checks.length ? bySeverity(checks) : t('modelquality.clean') };
    }

    /**
     * What is known of a model's quality. @param {string} id
     * @returns {Promise<{name: string, schema: string, file: string, rows: Array<{id: string, name: string, state: string, text: string, at: string, old: boolean}>, results: any, bad: any[]}>}
     */
    async function summary(id) {
      const meta = await datasets.get(id);
      if (!meta) throw new Error(t('model.err.nofile'));
      const results = await validation.results(id);
      const sum = await validation.fileSum(id);
      /** @type {any[]} */
      const row = (check, r) => {
        const got = outcome(check, r);
        // The rules it rests on, and that the workspace has others now.
        const text = r && r.rules ? [got.text, choice.lineOf(r.rules, t), choice.changedOf(r.rules, t)].filter(Boolean).join(' ') : got.text;
        return Object.assign({ id: check, name: nameOf(check, r), at: r ? String((check === 'server' && r.checkedAt) || r.at || '') : '', old: validation.isOld(r, sum, meta.updatedAt) }, got, { text });
      };
      const rows = CHECKS.concat(Object.keys(TITLES).filter((check) => !CHECKS.includes(check) && validation.latestOf(results, check)))
        .filter((check) => !NATIONAL.includes(check) || country.shows('card:' + check))
        .flatMap((check) => { const files = check === 'ids' ? validation.idsFilesOf(results) : []; return files.length ? files.map((r) => row(check, r)) : [row(check, validation.latestOf(results, check))]; });
      // The model alone, without its links; its head is read in a worker (data/model-links).
      const got = await D.require('data/model-links').georefOf(id, { ids: [] }).catch((err) => { D.log('model-quality', err); return null; });
      const place = got ? got.host : null;
      const file = ((await D.require('data/dataset-files').list(id, 'original'))[0] || {}).name || '';
      const bad = place ? place.findings.filter((f) => f.level !== 'info') : [];
      rows.push({ id: 'georef', name: nameOf('georef'), at: '', old: false, state: !place ? 'none' : bad.length || place.level < 50 ? 'warn' : 'ok',
        text: !place ? t('modelquality.notrun') : [t('modelquality.level', { level: n(place.level) }), bad.length ? t('modelquality.findings', { n: n(bad.length) }) : ''].filter(Boolean).join(' ') });
      return { name: String(meta.name || ''), schema: place ? String(place.schema || '') : '', file: String(file), rows, results, bad };
    }

    /** How many checks are clean, have findings and have not been run. @param {any} s summary's */
    const summaryLine = (s) => { const k = (state) => n(s.rows.filter((r) => r.state === state).length); return t('modelquality.summary', { ok: k('ok'), warn: k('warn'), none: k('none') }) + ['info', 'partly', 'exempt', 'unknown', 'empty'].filter((x) => s.rows.some((r) => r.state === x)).map((x) => ' ' + t('modelquality.summary.' + x, { n: k(x) })).join('') + (s.rows.some((r) => r.state === 'untried') ? ' ' + t('modelquality.summary.untried', { n: k('untried') }) : ''); };
    /** A georeference finding in words, as the view's own list has it. @param {any} f */
    // Where nothing places the model, the view says so as its state; the same words stand here.
    const STATES = { no_map_conversion: 'none', map_in_site: 'site', map_in_geometry: 'geometry' };
    const wordsOf = (f) => t(STATES[f.code] ? 'georef.state.' + (f.latLon ? 'latlon' : STATES[f.code]) : 'georef.find.' + f.code + (f.code === 'crs_name' && !f.epsg ? '.unknown' : ''), { north: num(f.north, 2), expected: num(f.expected, 2), rotation: num(f.rotation, 2), turn: num(Math.abs(f.rotation), 2), distance: num(f.distance, 0), km: num(f.distance / 1000, 1),
      scale: num(f.scale, 7), unit: num(f.unit, 7), ppm: num(georef.perKm(f), 0), context: f.context, name: f.name, crs: f.crs, epsg: f.epsg });

    /** The findings approved in a model, the latest first, each with its elements in words. @param {string} id @returns {Promise<Array<{check: string, element: string, why: string, who: string, at: string}>>} */
    async function approvedOf(id) {
      const given = Array.from(await clashes.approvals(id)).filter(([key]) => !key.startsWith('loin/')).map(([key, by]) => Object.assign({ by }, findings.readKey(key)));
      const r = given.length ? await (await datasets.ensureOpen(id)).engine.exec("select guid, trim(coalesce(typ, '') || ' ' || coalesce(namn, '')) from data where guid in (select value from json_each(?))", [JSON.stringify(given.flatMap((x) => x.guids))]) : [];
      const names = new Map((r[0] ? r[0].values : []).map((x) => [String(x[0]), String(x[1])]));
      return given.sort((a, b) => (a.by.at < b.by.at ? 1 : -1)).map((x) => ({ check: x.check, element: x.guids.map((g) => (names.has(g) ? `${names.get(g)} (${g})` : g)).join(' – ') || t('approve.whole'), why: x.by.why || t('approve.noreason'), who: x.by.who || t('comments.anonymous'), at: x.by.at }));
    }

    /** The report as Markdown. @param {string} id @param {any[]} [approved] approvedOf's, as the review lets them leave @returns {Promise<string>} */
    async function markdownFor(id, approved) {
      const s = await summary(id);
      const lit = D.require('docgen/markdown').literal;
      const cell = (v) => lit(String(v).replace(/\r?\n/g, ' '));
      const table = (head, rows) => [`| ${head.map(cell).join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`].concat(rows.map((r) => `| ${r.map(cell).join(' | ')} |`)).join('\n');
      const when = (row) => (row.at ? i18n.formatDateTime(row.at) + (row.old ? '. ' + t('modelquality.old') : '') : '');
      const out = [`# ${lit(t('modelquality.heading', { name: s.name }))}`, '', lit(t('quality.generated', { date: i18n.formatDateTime(new Date()) })), '', lit([s.file, s.schema].filter(Boolean).join(' · ')), '', lit(summaryLine(s)), '',
        table([t('modelquality.check'), t('modelquality.state'), t('modelquality.result'), t('modelquality.when')], s.rows.map((r) => [r.name, t('modelquality.state.' + r.state), r.text, when(r)])), ''];
      for (const ids of validation.idsFilesOf(s.results)) if ((ids.specifications || []).length) out.push(`## ${lit(nameOf('ids', ids))}`, '', table([t('modelquality.spec'), t('modelquality.pass'), t('modelquality.fail')], ids.specifications.map((x) => [x.name, n(x.pass), n(x.fail)])), '');
      for (const [check, key] of [['health', 'modelhealth'], ['design', 'designcheck']]) {
        const list = (s.results[check] && s.results[check].checks) || [];
        if (list.length) out.push(`## ${lit(t('modelquality.check.' + check))}`, '', table([t('modelquality.check'), t('modelquality.severity'), t('modelquality.count')], list.map((c) => [i18n.has(`${key}.${c.id}`) ? `${t(`${key}.${c.id}`)} (${c.id})` : c.id, t('modelhealth.severity.' + c.severity), n(c.count)])), '');
      }
      if (s.bad.length) out.push(`## ${lit(t('modelquality.check.georef'))}`, '', s.bad.map((f) => `- ${lit(wordsOf(f))}`).join('\n'), '');
      const list = approved || await approvedOf(id);
      if (list.length) out.push(`## ${lit(t('modelquality.approved'))}`, '', lit(t('modelquality.approved.note')), '', table([t('modelquality.check'), t('modelquality.element'), t('approve.why'), t('modelquality.who'), t('modelquality.when')], list.map((x) => [x.check, x.element, x.why, x.who, i18n.formatDateTime(x.at)])), '');
      out.push(lit(t('modelquality.note')));
      return out.join('\n');
    }
    /** @param {string} id @param {any[]} [approved] @returns {Promise<Blob>} */
    async function toDocx(id, approved) {
      const meta = await datasets.get(id);
      return D.require('docgen/builders-office').toDocx(D.require('docgen/markdown').parse(await markdownFor(id, approved)), { title: t('modelquality.heading', { name: meta ? meta.name : '' }) });
    }
    return { CHECKS, nameOf, outcome, summary, summaryLine, approvedOf, markdownFor, toDocx };
  });
})();
