// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which rule set the workspace uses for each subject, and the figures that hold there (P-1501, P-1502, F664): the person's choice
 * among the sets of the national package in effect, else the newest edition that holds today; and over it the person's own figures,
 * which must name their source (a client's requirement, a municipality's programme). Without a set of the country's own the EU's or an
 * international one is used, which names itself as such, and without either there is none: a subject another country has rules for is
 * never tried by that country's. The choices are kept per country, so that they are there again when the package is changed back, as
 * a setting of the workspace (platform/storage/idb), and go with its backup (data/workspace). `basis` is the line every result shows.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ruleset-choice', ['platform/storage/idb', 'data/country', 'data/rulesets'], (idb, country, rulesets) => {
    const SETTING = 'rulesets';
    const U = 'W/m²K';
    /**
     * The figures a person may give of their own, by subject: `path` in the set's values, its unit, the key of its name, and what a
     * share is shown times (per cent).
     * @type {Record<string, Array<{path: string, unit: string, label: string, times?: number}>>}
     */
    const FIGURES = {
      guard: [{ path: 'fall', unit: 'm', label: 'rulesets.f.fall' }, { path: 'guard', unit: 'm', label: 'rulesets.f.guard' }],
      daylight: [{ path: 'factor', unit: '%', label: 'rulesets.f.factor' }, { path: 'share', unit: '%', label: 'rulesets.f.share', times: 100 }],
      air: [{ path: 'area', unit: 'l/s m²', label: 'rulesets.f.airarea' }, { path: 'person', unit: 'l/s', label: 'rulesets.f.airperson' }],
      workair: [{ path: 'area', unit: 'l/s m²', label: 'rulesets.f.airarea' }, { path: 'person', unit: 'l/s', label: 'rulesets.f.airperson' }],
      acoustics: [{ path: 'reverberation', unit: 's', label: 'rulesets.f.reverberation' }],
      energy: ['house1', 'house2', 'multi', 'premises'].map((x) => ({ path: 'um.' + x, unit: U, label: 'energy.building.' + x }))
        .concat(['roof', 'wall', 'floor', 'window', 'door'].map((x) => ({ path: 'alter.' + x, unit: U, label: 'energy.part.' + x }))),
    };
    const listeners = new Set();
    /** By country and subject: the set chosen, the person's own figures by path, and where those come from. @type {Record<string, Record<string, {set?: string, own?: Record<string, number>, source?: string}>>} */
    let chosen = {};
    /** Whether the app holds more of a set than its name: its figures, or its measures (SS 21054, B-290). @param {any} s */
    const held = (s) => !!(s && (s.values || s.measured));
    const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const valid = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e4;
    const at = (/** @type {any} */ o, /** @type {string} */ path) => path.split('.').reduce((x, k) => (x === null || x === undefined ? undefined : x[k]), o);

    /** What of a kept or imported choice the register still knows, each set under its own country and subject. @param {any} v */
    function clean(v) {
      const out = /** @type {typeof chosen} */ ({});
      for (const [code, by] of Object.entries(v && typeof v === 'object' ? v : {})) {
        if (!country.of(code)) continue;
        for (const [subject, e] of Object.entries(by && typeof by === 'object' ? /** @type {Record<string, any>} */ (by) : {})) {
          if (!e || typeof e !== 'object' || !rulesets.SUBJECTS.includes(subject)) continue;
          const keep = /** @type {any} */ ({}); const s = rulesets.of(e.set);
          if (s && s.subject === subject && country.fits(s, code)) keep.set = s.id;
          const source = typeof e.source === 'string' ? e.source.trim().slice(0, 300) : '';
          const own = Object.fromEntries((FIGURES[subject] || []).filter((f) => e.own && valid(e.own[f.path])).map((f) => [f.path, e.own[f.path]]));
          if (source && Object.keys(own).length) { keep.own = own; keep.source = source; }
          if (Object.keys(keep).length) (out[code] = out[code] || {})[subject] = keep;
        }
      }
      return out;
    }
    /** The sets that a workspace under the package in effect has in a subject: the country's, the EU's and the international ones. @param {string} subject */
    const options = (subject) => rulesets.SETS.filter((s) => s.subject === subject && country.fits(s));
    const entryOf = (/** @type {string} */ subject) => (chosen[country.current()] || {})[subject] || {};

    /**
     * The set in effect for a subject, on a day (today unless given).
     * @param {string} subject @param {string} [day] YYYY-MM-DD, the case's
     * @returns {{set: any, chosen: boolean, country: string}} `set` null: no rule set for the subject here
     */
    function current(subject, day) {
      const code = country.current(); const id = entryOf(subject).set;
      const own = id ? rulesets.of(id) : null; if (own && country.fits(own)) return { set: own, chosen: true, country: code }; // a set of another state than the chosen one is kept for when that is chosen again
      if (!rulesets.OPTIONAL.includes(subject)) for (const c of [code, 'EU', country.INT]) {
        const open = rulesets.at(rulesets.list(c, subject).filter((s) => country.fits(s)), day || today()).open;
        if (open.length) return { set: open[open.length - 1], chosen: false, country: code };
      }
      return { set: null, chosen: false, country: code };
    }
    /** A set's values with the person's own over them. @param {any} values @param {Record<string, number>} own */
    function over(values, own) {
      const out = JSON.parse(JSON.stringify(values || {}));
      for (const [path, v] of Object.entries(own)) { const keys = path.split('.'); const last = String(keys.pop()); let o = out; for (const k of keys) o = o[k] = o[k] || {}; o[last] = v; }
      return out;
    }
    /**
     * The figures that hold for a subject: the set's, with the person's own over them.
     * @param {string} subject @param {string} [day]
     * @returns {{values: Record<string, any>|null, set: any, chosen: boolean, country: string, own: Record<string, number>, source: string}} `values` null: the app holds none
     */
    function figures(subject, day) {
      const c = current(subject, day); const e = entryOf(subject); const own = e.own || {}; const some = Object.keys(own).length > 0;
      return Object.assign(c, { values: some ? over(c.set && c.set.values, own) : (c.set && c.set.values) || null, own: Object.assign({}, own), source: e.source || '' });
    }
    /**
     * What a result rests on, in one sentence: the set with its edition and country, the person's own figures with their source, or
     * that the app holds no rules for the subject in the country. @param {ReturnType<typeof figures>} f @param {string} subject @param {(key: string, p?: any) => string} t
     */
    function basis(f, subject, t) {
      const word = t('rulesets.s.' + subject);
      const p = { subject: D.inline(word, (s) => s.charAt(0).toLocaleLowerCase() + s.slice(1)), country: f.set ? country.nameOf(t, f.set.country, f.set.state || null) : country.nameOf(t, f.country, /** @type {any} */ (f).state), name: f.set ? f.set.name : '', source: f.source };
      const first = !f.set ? t(rulesets.OPTIONAL.includes(subject) && options(subject).length ? 'rulesets.basis.unused' : 'rulesets.basis.none', p) : f.set.terms === 'app' ? t('rulesets.basis.app', p) : !held(f.set) ? t('rulesets.basis.name', p) : t(f.chosen ? 'rulesets.basis.chosen' : 'rulesets.basis.default', p);
      return first.replace(p.name.includes(`(${p.country})`) ? `${p.name} (${p.country})` : '\0', p.name) + (f.set && f.set.values && f.set.values.guide ? ' ' + t('rulesets.basis.guide') : '') + (f.set && f.set.values && f.set.values.limits ? ' ' + t('rulesets.basis.limits') : '') + (Object.keys(f.own).length ? ' ' + t(f.source ? 'rulesets.basis.own' : 'rulesets.basis.own.bare', p) : '');
    }

    /** The subjects a check (its card's id in Kontrollera) or a tool of the model is held against. @type {Record<string, string[]>} */
    const USES = {
      'line-check': ['road'], cant: ['rail'],
      'plan-check': ['permit', 'area'], 'permit-review': ['permit'], 'site-trial': ['permit', 'area'], permit: ['application'], rules: ['access', 'safety', 'fire', 'work'], 'control-plan': ['control'],
      'norway-check': ['permit'], 'germany-check': ['permit', 'area'], 'floor-area-dk': ['area'], 'floor-area-fi': ['area'], 'floor-area-ax': ['area'], 'floor-area-fo': ['area'], 'floor-area-gl': ['area'], design: ['guard', 'safety'], areas: ['area'], climate: ['climate'], inventory: ['waste'], energy: ['energy'],
    };
    /**
     * What a result rests on, small enough to be kept with it: the set and the person's own figures per subject.
     * @param {string[]} subjects @param {Record<string, string>} [sets] the set counted by where the tool chose another than the workspace's
     * @returns {{country: string, by: Record<string, {set: string|null, chosen?: boolean, own?: Record<string, number>, source?: string}>}}
     */
    function stamp(subjects, sets = {}) {
      const by = /** @type {any} */ ({});
      for (const subject of subjects) {
        if (rulesets.OPTIONAL.includes(subject) && !options(subject).length) continue;
        const f = figures(subject); const id = sets[subject] || (f.set ? f.set.id : null);
        by[subject] = Object.assign({ set: id }, f.chosen && f.set && f.set.id === id ? { chosen: true } : {}, Object.keys(f.own).length ? { own: f.own, source: f.source } : {});
      }
      const here = country.state(); return Object.assign({ country: country.current(), by }, here ? { state: here.code } : {});
    }
    /** A stamp to be kept with a dataset, which may be shared: without the words the person wrote as the source. @param {any} kept */
    const bare = (kept) => Object.assign(kept.state ? { state: kept.state } : {}, { country: kept.country, by: Object.fromEntries(Object.entries(kept.by).map(([s, { source: _own, ...e }]) => [s, e])) });
    const figuresOf = (/** @type {any} */ kept, /** @type {any} */ e) => ({ set: rulesets.of(e.set), chosen: !!e.chosen, country: kept.country, state: kept.state, own: e.own || {}, source: e.source || '', values: null });
    const ownText = (/** @type {any} */ e) => Object.entries(e.own || {}).sort().join(';');
    /** The subjects of a kept stamp in which the workspace now uses other rules or figures. @param {any} kept stamp's @returns {string[]} */
    function changed(kept) {
      const same = (/** @type {any} */ a, /** @type {any} */ b) => a.set === b.set && (!a.source || a.source === b.source) && ownText(a) === ownText(b);
      const now = stamp(Object.keys((kept && kept.by) || {})).by;
      return Object.keys(now).filter((s) => !same(kept.by[s], now[s]));
    }
    /** A stamp in words: the sets of one country together, else a sentence per subject. @param {any} kept stamp's @param {(key: string, p?: any) => string} t */
    function lineOf(kept, t) {
      const list = Object.entries((kept && kept.by) || {}).filter(([s]) => rulesets.SUBJECTS.includes(s)).map(([subject, e]) => ({ subject, f: figuresOf(kept, e) }));
      const off = list.filter((x) => !x.f.set && rulesets.OPTIONAL.includes(x.subject)); if (off.length && list.length > 1) return [lineOf({ by: Object.fromEntries(Object.entries(kept.by).filter(([s]) => !rulesets.OPTIONAL.includes(s))), country: kept.country, state: kept.state }, t), ...off.map((x) => basis(x.f, x.subject, t))].filter(Boolean).join(' ');
      const plain = list.length > 1 && list.every((x) => x.f.set && held(x.f.set) && !x.f.chosen && x.f.set.terms !== 'app' && !(x.f.set.values && x.f.set.values.guide) && x.f.set.country === /** @type {any} */ (list[0].f.set).country && x.f.set.state === /** @type {any} */ (list[0].f.set).state && !Object.keys(x.f.own).length);
      if (!plain) return list.map((x) => basis(x.f, x.subject, t)).join(' ');
      return t('rulesets.basis.many', { names: Array.from(new Set(list.map((x) => x.f.set.name))).join('; '), country: country.nameOf(t, list[0].f.set.country, list[0].f.set.state || null) });
    }
    /** What a kept result says when the workspace has changed its rules since, or ''. @param {any} kept @param {(key: string, p?: any) => string} t */
    const changedOf = (kept, t) => { const list = changed(kept); return list.length ? t('rulesets.changed', { now: lineOf(stamp(list), t) }) : ''; };
    /** Whether the rules in effect for a subject are a country's own with figures: what is built on one country's rules shows only then. @param {string} subject @param {string} code */
    const ruledBy = (subject, code) => { const { set } = current(subject); return !!set && set.country === code && held(set); };

    const notify = () => { for (const fn of Array.from(listeners)) { try { fn(); } catch (err) { console.error(err); } } };
    /** Read the choices (the shell, after the country). */
    async function load() { try { chosen = clean(await idb.getSetting(SETTING, {})); } catch (_e) { chosen = {}; } }
    /** Keep the whole of the choices, as a backup holds them; stored first, so that a failed write changes nothing. @param {any} v */
    async function restore(v) {
      const next = clean(v);
      if (Object.keys(next).length) await idb.setSetting(SETTING, next); else await idb.deleteSetting(SETTING);
      chosen = next; notify();
    }
    /** @param {string} subject @param {any} change laid over what is kept for the subject; a null value takes it away */
    async function put(subject, change) {
      const code = country.current(); const e = /** @type {any} */ (Object.assign({}, entryOf(subject), change));
      for (const k of Object.keys(e)) if (e[k] === null) delete e[k];
      await restore(Object.assign({}, chosen, { [code]: Object.assign({}, chosen[code], { [subject]: e }) }));
    }
    /** Choose a set for a subject under the package in effect, or null for the country's default. @param {string} subject @param {string|null} id */
    async function choose(subject, id) {
      if (id !== null && !options(subject).some((s) => s.id === id)) throw new Error(`Not a rule set of this workspace for ${subject}: ${id}`);
      await put(subject, { set: id });
    }
    /** The subjects where a set that is only used together with others is not used, though it is in another. @param {any} set @returns {string[]} */
    const apart = (set) => (set && set.together ? rulesets.SETS.filter((s) => { const now = current(s.subject).set; return s.together === set.together && country.applies(s.country) && (!now || now.id !== s.id); }).map((s) => s.subject) : []);
    /** Choose the sets that are used together, each in its subject. @param {string} group */
    async function chooseTogether(group) {
      const code = country.current(); const by = Object.assign({}, chosen[code]);
      for (const s of rulesets.SETS) if (s.together === group && country.applies(s.country)) by[s.subject] = Object.assign({}, by[s.subject], { set: s.id });
      await restore(Object.assign({}, chosen, { [code]: by }));
    }
    /**
     * Keep the person's own figures for a subject under the package in effect, with where they come from; null takes them away.
     * @param {string} subject @param {Record<string, number>|null} own by FIGURES' paths @param {string} [source]
     */
    async function setOwn(subject, own, source) {
      if (own === null) { await put(subject, { own: null, source: null }); return; }
      const known = (FIGURES[subject] || []).map((f) => f.path); const keys = Object.keys(own);
      if (!keys.length || keys.some((k) => !known.includes(k) || !valid(own[k]))) throw new Error('Not figures of ' + subject);
      if (!String(source || '').trim()) throw new Error('Own figures need a source');
      await put(subject, { own, source });
    }
    /** @param {() => void} fn @returns {() => void} */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    /** The choices as they are kept. */
    const all = () => JSON.parse(JSON.stringify(chosen));
    return { FIGURES, USES, at, held, options, current, figures, basis, stamp, bare, changed, lineOf, changedOf, ruledBy, apart, choose, chooseTogether, setOwn, load, restore, all, subscribe, today };
  });
})();
