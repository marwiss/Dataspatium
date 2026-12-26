// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's climate figures by what is kept with it: the values of the database that counts, the person's choices and settlements, the
 * declarations and the project's transports, with IsExternal from the topology where the file has none (analysis/climate-external). The
 * model's overview, the live figures, the logbook's values and the commands all count here, so that they give the same (P-2891); the tool
 * Klimatpåverkan keeps what it has read between its views and counts with the same parts. `wholeLife` goes on with the later stages.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-figures', ['analysis/climate', 'analysis/climate-external', 'analysis/climate-source', 'analysis/climate-declaration', 'analysis/climate-life', 'data/element-standing', 'platform/turns', 'ui/i18n', 'analysis/climate-composite', 'data/ruleset-choice'], (climate, external, source, declaration, life, standing, turns, i18n, composite, choice) => {
    /** Which of the database's values counts: only Boverket's has two. @param {string} basis @param {any} db @param {string} [asked] @returns {'conservative'|'typical'} */
    const valueOf = (basis, db, asked) => /** @type {any} */ (basis || (db && db.margin) ? 'conservative' : asked || 'conservative');
    /**
     * @param {string} id @param {{value?: string, read?: boolean}} [o] `read`: climate-external decide's, for an answer that is asked for
     * @returns {Promise<{basis: string, db: any|null, missing: string, value: 'conservative'|'typical', read: boolean, choices: Record<string, string>, settled: Record<string, string>, data: any, decided: any, rows: any[]}>}
     *   `db` null, `missing` saying what and nothing counted when there are no values; `decided` climate-external decide's, `rows` climate.compute's
     */
    async function of(id, o = {}) {
      const { basis, db, missing } = await source.current(id); const value = valueOf(basis, db, o.value); if (!db) return { basis, db, missing, value, read: !!o.read, choices: {}, settled: {}, data: null, decided: null, rows: [] };
      const [choices, settled, data] = await Promise.all([climate.choices(id, basis), climate.settled(id), climate.gather(id)]);
      const [specific, transport] = await Promise.all([declaration.specificFor(id, data.posts, basis), declaration.transportFor(id, db)]);
      const decided = await external.decide(id, data, settled, { read: o.read });
      return { basis, db, missing, value, read: !!o.read, choices: choices || {}, settled, data, decided, rows: await turns.through(climate.computeSteps(decided.posts, { db, choices: choices || {}, value, specific, transport }), turns.SHORT) };
    }
    /** Whether a row is in the model's sum: under Swedish rules only what the declaration has, elsewhere all. @param {any} r a row of `of`'s @returns {boolean} */
    const inSum = (r) => !choice.ruledBy('climate', 'SE') || climate.DECLARED.includes(r.category);
    /** What a figure rests on in a few words, without a full stop: the values, what is left out and what could not be told. @param {any} db @param {any} decided */
    function said(db, decided) {
      const s = standing.summary(decided.left, decided.elements);
      return [source.shortText(db), s.n ? D.t('standing.head', { n: i18n.formatNumber(s.n) }) : '', external.note(decided.outside)].filter(Boolean).map((x) => x.replace(/\.$/, '')).join('. ');
    }
    /**
     * Choose resources, shares and counts for a model's materials as one step of its history, which undo takes back: the tool's and the command's (P-2911).
     * @param {string} id @param {{basis: string, db: any, choices: Record<string, string>|null, posts: any[]}} now what the model is counted with @param {Record<string, string|number|null>} picks climate-kept choose's
     */
    async function choose(id, now, picks) {
      const list = climate.materialsOf(now.posts); const picked = climate.resolve(list, now.db, now.choices || {}); const nameOf = (/** @type {any} */ v) => { const r = now.db && now.db.resources.find((/** @type {any} */ x) => String(x.id) === String(v)); return r ? r.name : D.t('climate.resource.none'); };
      const words = [];
      for (const m of list) {
        if (picks[m.key] !== undefined) { const was = picked.get(m.key); words.push(D.t('commands.climate.material', { material: m.label, to: picks[m.key] === null ? D.t('climate.choice.proposal') : nameOf(picks[m.key]), from: was && was.resource ? was.resource.name : D.t('climate.resource.none') })); }
        const share = picks[composite.keyOf(m.key)]; if (share !== undefined) words.push(`${m.label}: ${D.t('climate.composite.share')} ${share === null ? '–' : i18n.formatNumber(Number(share) * 100, { maximumFractionDigits: 1 })}`);
        const rest = picks[composite.restKeyOf(m.key)]; if (rest !== undefined) words.push(`${m.label}: ${D.t('climate.composite.rest')} ${rest === null ? '–' : nameOf(rest)}`);
        for (const key of [m.key, composite.restKeyOf(m.key)]) { const n = picks[composite.timesKeyOf(key)]; if (n !== undefined && n !== null) words.push(`${m.label}: × ${i18n.formatNumber(Number(n))}`); }
      }
      // Values as they are kept: a number is kept as text, and null takes a choice back.
      const given = Object.fromEntries(Object.entries(picks).map(([k, v]) => [k, v === null ? null : String(v)]));
      await D.require('data/recipes').apply(id, 'climate_choice', { picks: JSON.stringify(given), basis: now.basis || '' }, { description: words.length ? D.t('commands.climate.step', { list: words.join('; ') }) : D.t('op.climate_choice') });
    }
    /**
     * Keep what the person says for the climate tools as one step of the model's history, which undo takes back (data/climate-ops `climate_data`).
     * @param {string} id @param {Record<string, Record<string, any>>} changes @param {string} words what the history says of it @param {string} [basis] the database, for the figures of the whole building
     */
    const keep = (id, changes, words, basis = '') => D.require('data/recipes').apply(id, 'climate_data', { changes: JSON.stringify(changes), basis }, { description: words });
    /**
     * The whole life of the building on top of `of`'s rows, by what the person has entered in the view Hela livscykeln.
     * @param {string} id @param {any} now of's @param {{household?: boolean}} [o] `household` false leaves out the energy written in the tool Energi unless it is of typical use: what one household uses may be personal data
     * @returns {Promise<{withheld: boolean, built: any, input: any, elements: any[], choice: any, site: any, outside: any}>} `built` climate-life build's, `outside` what is told of IsExternal, of what stands too
     */
    async function wholeLife(id, now, o = {}) {
      const { basis, db } = now; const withheld = o.household === false && !(await D.require('analysis/energy-number').kept(id)).typical;
      const [entries, choice, { lives, given }, told, model, site, area] = await Promise.all([life.entries(id), life.choice(id, basis), life.livesOf(id), withheld ? {} : life.toldOf(id), life.modelOf(id), declaration.site(id, basis), declaration.modelArea(id)]);
      const stands = await life.standing(id, choice, { db, choices: now.choices, value: now.value, settled: now.settled, read: now.read }); const elements = now.decided.elements.concat(stands.elements);
      const parents = new Map(elements.filter((/** @type {any} */ e) => e.parent !== null && e.parent !== undefined).map((/** @type {any} */ e) => [e.id, e.parent]));
      const input = { rows: now.rows.concat(stands.rows), lives, parents, entries, choice, siteEnergy: declaration.energyOf(site, db), area: declaration.areaOf(site, area).value, db, told, model, given };
      return { withheld: withheld && choice.energy.some((/** @type {any} */ e) => e.carrier), built: await turns.through(life.buildSteps(input), turns.SHORT), input, elements, choice, site, outside: now.decided.outside.why ? now.decided.outside : stands.outside || now.decided.outside };
    }
    return { valueOf, of, inSum, said, choose, keep, wholeLife };
  });
})();
