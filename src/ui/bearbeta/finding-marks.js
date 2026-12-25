// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Fynd i vyn (P-918): the open findings of the model's checks as marks in 3D (viz/finding-marks), and a panel in the inspector with what
 * a pressed mark stands for. The findings are those Brister in Kontrollera gathered last, when the model's file is the same, else they are
 * gathered when the panel opens. An approved finding has no mark. The marks are of the file as it was checked: they go while a
 * preview is shown, and when the model has got another file the person asks for the checks again.
 * With linked models drawn their own findings can be asked for too, each file's in its place; and the person chooses which severities
 * have marks (P-942). A clash has the severity its own tool gives it and marks both its elements.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/finding-marks', ['ui/base', 'ui/basic', 'data/datasets', 'data/federation', 'analysis/defects', 'analysis/model-health', 'viz/finding-marks', 'platform/storage/idb', 'platform/turns'], (base, basic, datasets, fed, defects, health, marks, idb, turns) => {
    const { h, t, i18n, replace } = base;
    /** The findings of a mark that are listed. */
    const SHOWN = 20;
    const BADGE = { critical: 'error', major: 'warn', minor: 'accent', info: null };
    const fmt = (n) => i18n.formatNumber(n);

    /** A linked file's point in the model it is drawn with: `matrix` is the file's place (data/federation mapMatrix), in the view's frame with Y up. @param {number[]} p @param {number[]|null} m */
    function toHost(p, m) {
      if (!m) return p;
      const v = [p[0], p[2], -p[1], 1]; const at = (k) => v.reduce((n, x, c) => n + m[c * 4 + k] * x, 0);
      return [at(0), -at(2), at(1)];
    }
    /**
     * The open findings with a place: the clash's point, the middle of the element's form as the check read it, or of the elements drawn.
     * @param {any} gathered analysis/defects' @param {(ids: number[]) => ({min: number[], max: number[]}|null)} boundsOf @param {Map<string, number>} byGuid the elements a check named by GlobalId only
     * @param {{slot: number, matrix: number[]|null, name: string, sides?: Map<any, {ids: number[], severity: string}>}} [file] the linked file the findings
     *   are of (its elements get their federated ids and its points their place in the model), and what is known of each clash
     * @returns {Generator<void, {list: Array<{at: number[], ids: number[], severity: string, name: string, line: string}>, without: number}>} without: how many
     *   have no place; in steps (platform/turns), since linked models may have tens of thousands
     */
    function* placing(gathered, boundsOf, byGuid, file = { slot: 0, matrix: null, name: '' }) {
      const list = []; let without = 0;
      for (const d of gathered.defects) {
        const title = d.source === 'ids' || !d.code ? d.title : [d.title, `(${d.code})`].filter(Boolean).join(' ');
        for (const f of d.open) {
          yield;
          const known = f.clash && file.sides ? file.sides.get(f.clash) : null;
          const ids = known ? known.ids : (f.ids.length ? f.ids : byGuid.has(f.guid) ? [byGuid.get(f.guid)] : []).map((id) => fed.idOf(file.slot, id));
          const b = f.point || f.box || !ids.length ? null : boundsOf(ids);
          const at = f.point ? toHost(f.point, file.matrix) : f.box ? toHost([0, 1, 2].map((k) => (f.box[k] + f.box[k + 3]) / 2), file.matrix) : b ? b.min.map((v, k) => (v + b.max[k]) / 2) : null;
          if (!at) { without += f.n; continue; }
          list.push({ at, ids, severity: known ? known.severity : d.severity, name: title, line: [f.typ, f.namn, f.detail, file.name].filter(Boolean).join(' · ') });
        }
      }
      return { list, without };
    }
    /** The same at once. @param {any} gathered @param {any} boundsOf @param {any} byGuid @param {any} [file] */
    const placed = (gathered, boundsOf, byGuid, file) => turns.whole(placing(gathered, boundsOf, byGuid, file));
    /** What is chosen to be seen: the severities without marks, kept between sessions (P-1214), and whether the linked models are checked too, which takes long and is asked for each time. */
    const seen = { off: /** @type {Set<string>} */ (new Set()), linked: false };
    const SETTING = 'finding-marks.off';
    let kept = /** @type {Promise<void>|null} */ (null); let chosenNow = false;
    /** The severities left out last time, read once; a choice made before they are read stands. @param {boolean} [again] */
    function restore(again) {
      if (again) { kept = null; chosenNow = false; seen.off.clear(); }
      if (!kept) kept = idb.getSetting(SETTING, []).then((/** @type {any} */ off) => { if (!chosenNow && Array.isArray(off)) for (const x of off) if (health.SEVERITIES.includes(x)) seen.off.add(x); }).catch((err) => D.log('finding-marks', err));
      return kept;
    }
    /** @param {string} x the severity shown or left out */
    function toggle(x) {
      chosenNow = true; if (!seen.off.delete(x)) seen.off.add(x);
      return idb.setSetting(SETTING, Array.from(seen.off)).catch((err) => D.log('finding-marks', err));
    }

    /**
     * @param {any} ctx shell context @param {any} ds the model
     * @param {{mark: (ids: number[]) => void, log: (msg: string, kind?: string) => void, files?: () => Array<{slot: number, id: string, name: string, matrix: number[]|null}>}} o
     *   mark: elements to mark in the view; files: the linked models drawn, those hidden left out
     */
    function create(ctx, ds, o) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-finding-panel': '' });
      let again = /** @type {{anew: boolean}|null} */ (null);
      const s = { busy: '', file: '', error: '', result: /** @type {any} */ (null), changed: false, chosen: /** @type {any[]} */ ([]), places: { list: /** @type {any[]} */ ([]), without: 0 }, of: /** @type {Map<string, {result: any, byGuid: Map<string, number>, sides: Map<any, any>}>} */ (new Map()), old: /** @type {string[]} */ ([]) };
      const filesNow = () => (o.files ? o.files() : []);
      let view = /** @type {any} */ (null); let layer = /** @type {any} */ (null); let gone = false; let turn = 0;

      /** @param {number} [mine] the load the places are for: one begun later has its own */
      async function place(mine = turn) {
        // An element that is not drawn (a door without a form, a file of the graph) has no place.
        const boundsOf = (ids) => { const drawn = ids.filter((id) => view.meshes.stats.has(id)); return drawn.length ? view.boundsIfc(drawn) : null; };
        const of3d = view; const list = []; let without = 0;
        if (s.result && view && !s.changed) for (const f of [{ slot: 0, id: ds.id, name: '', matrix: null }].concat(seen.linked ? filesNow() : [])) {
          const of = s.of.get(f.id); if (!of) continue;
          const p = await turns.through(placing(of.result, boundsOf, of.byGuid, Object.assign({ sides: of.sides }, f))); if (gone || mine !== turn || view !== of3d) return; for (const x of p.list) list.push(x); without += p.without;
        }
        const rank = (x) => health.SEVERITIES.indexOf(x.severity);
        s.places = { list: list.sort((a, b) => rank(a) - rank(b)), without };
        if (layer) layer.refresh();
      }
      const showing = () => s.places.list.filter((x) => !seen.off.has(x.severity));
      /** Each clash of a file with the elements it is between, found again by GlobalId in the files drawn, and the severity of its own tool. */
      async function sidesOf(result, id) {
        const found = result.defects.filter((d) => d.source === 'clash').flatMap((d) => d.open.map((f) => f.clash).filter(Boolean)); const out = new Map();
        if (!found.length) return out;
        const [clash, triage] = await D.ensure(['kontrollera'], () => [D.require('analysis/clash'), D.require('analysis/clash-triage')]);
        // A linked file's clashes with a third file name that one as that file's links did: only its own elements are looked for.
        const files = [{ slot: 0, id: ds.id, name: ds.name }].concat(filesNow()); const mine = id === ds.id ? files : files.filter((f) => f.id === id);
        const keys = await clash.fileKeys(mine); const names = Object.fromEntries(mine.map((f) => [f.id, f.name]));
        const at = await clash.locate(found, { files: mine.map((f) => ({ datasetId: f.id, slot: f.slot, key: keys.get(f.id) })) });
        at.forEach((c, i) => { const of = (x) => triage.disciplineOf(x, names[x.datasetId]); out.set(found[i], { ids: [c.a.fid, c.b.fid, ...(c.a.parts || []), ...(c.b.parts || [])].filter((x) => x !== null && x !== undefined), severity: triage.severityOf(c, of(c.a), of(c.b)).severity }); });
        return out;
      }
      async function take(result, id) {
        const guids = Array.from(new Set(result.defects.flatMap((d) => d.open.filter((f) => !f.ids.length && f.guid).map((f) => f.guid))));
        const r = guids.length ? await (await datasets.ensureOpen(id)).engine.exec('select guid, id from data where guid in (select value from json_each(?))', [JSON.stringify(guids)]) : [];
        const byGuid = new Map((r[0] ? r[0].values : []).map((x) => [String(x[0]), Number(x[1])])); const sides = await sidesOf(result, id);
        if (gone) return;
        s.of.set(id, { result, byGuid, sides }); if (id === ds.id) { s.result = result; s.changed = false; }
      }
      /** The findings Brister has, when they are of this file; `anew`: the checks made again. */
      async function load(anew) {
        if (s.busy && !gone) { again = again || { anew }; return; }
        const mine = ++turn; s.error = ''; s.chosen = [];
        try {
          let got = anew ? null : await defects.latest(ds.id);
          if (gone || mine !== turn) return;
          if (!got && s.result && !anew) { s.changed = true; await place(); render(); return; }
          if (!got) { s.busy = 'health'; render(); got = await defects.gather(ds.id, { onStep: (step) => { if (!gone && mine === turn) { s.busy = step; render(); } } }); }
          if (gone || mine !== turn) return;
          await take(got, ds.id);
          s.old = [];
          for (const f of seen.linked ? filesNow() : []) {
            const step = (x) => { if (!gone && mine === turn) { s.busy = x; s.file = f.name; render(); } };
            let theirs = anew ? null : await defects.latest(f.id);
            if (gone || mine !== turn) return;
            if (!theirs && s.of.has(f.id) && !anew) { s.of.delete(f.id); s.old.push(f.name); continue; }
            if (!theirs) { step('health'); theirs = await defects.gather(f.id, { onStep: step }); }
            if (gone || mine !== turn) return;
            await take(theirs, f.id);
          }
        } catch (err) { s.error = String((err && err.message) || err); o.log(s.error, 'error'); }
        if (gone || mine !== turn) return;
        await place(mine); if (gone || mine !== turn) return;
        s.busy = ''; s.file = ''; render();
        if (again) { const next = again; again = null; void load(next.anew); }
      }
      function pick(list) {
        s.chosen = list; render();
        const ids = Array.from(new Set(list.flatMap((f) => f.ids))); if (ids.length) o.mark(ids);
      }
      function linkedSwitch(n) {
        const sw = /** @type {any} */ (h('dm-switch', { label: t('findingmarks.linked', { n }), 'data-tip': t('findingmarks.linked.tip'), 'data-finding-linked': '' }));
        sw.checked = seen.linked; sw.addEventListener('change', () => { seen.linked = !!sw.checked; s.chosen = []; s.old = []; void load(false); });
        return sw;
      }
      function render() {
        const r = s.result; const n = s.places.list.length; const files = filesNow(); const drawn = r && view && !s.changed && !s.busy;
        replace(el, h('p', { class: 'dm-help dm-small', text: t('findingmarks.help') }),
          s.busy ? h('dm-progress', { indeterminate: true, label: [t('defects.busy.' + s.busy), s.file].filter(Boolean).join(' ') }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null,
          s.changed ? h('p', { class: 'dm-warn dm-small', 'data-finding-stale': '', text: t('findingmarks.changed') }) : null,
          s.old.length ? h('p', { class: 'dm-warn dm-small', 'data-finding-stale-linked': '', text: t('findingmarks.changed.linked', { names: s.old.join(', ') }) }) : null,
          drawn && n ? h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('findingmarks.severity') }, health.SEVERITIES.map((x) => {
            const has = s.places.list.filter((f) => f.severity === x).length; if (!has) return null;
            return h('button', { type: 'button', class: 'dm-chip', 'aria-pressed': String(!seen.off.has(x)), 'data-finding-severity': x, 'data-tip': t('findingmarks.severity.tip'), text: `${t('modelhealth.severity.' + x)} (${fmt(has)})`,
              onClick: () => { void toggle(x); s.chosen = []; if (layer) layer.refresh(); render(); const el2 = /** @type {any} */ (el.querySelector(`[data-finding-severity="${x}"]`)); if (el2) el2.focus(); } });
          })) : null,
          files.length ? linkedSwitch(files.length) : null,
          r && !s.changed && !s.busy ? h('p', { class: 'dm-small', role: 'status', 'data-finding-count': `${n},${s.places.without}`, text: !view ? t('findingmarks.preview') : n || s.places.without ? [t('findingmarks.count', { n: fmt(n) }), s.places.without ? t('findingmarks.without', { n: fmt(s.places.without) }) : ''].filter(Boolean).join(' ') : t('defects.none') }) : null,
          s.chosen.length ? h('ul', { class: 'dm-stack-xs', 'data-finding-chosen': String(s.chosen.length) }, s.chosen.slice(0, SHOWN).map((f) => h('li', { class: 'dm-stack-xs' }, h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: BADGE[f.severity], text: t('modelhealth.severity.' + f.severity) }), h('strong', { class: 'dm-small', text: f.name })), f.line ? h('span', { class: 'dm-small', text: f.line }) : null)),
            s.chosen.length > SHOWN ? h('li', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(s.chosen.length - SHOWN) }) }) : null) : null,
          s.busy ? null : h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('findingmarks.again'), icon: 'refresh-cw', size: 'sm', title: t('findingmarks.again.tip'), 'data-finding-again': '', onClick: () => { void load(true); } }),
            basic.button({ label: t('findingmarks.open'), icon: 'list-checks', size: 'sm', title: t('findingmarks.open.tip'), 'data-finding-open': '', onClick: () => { ctx.store.set({ selectedId: ds.id, openModelDefects: { datasetId: ds.id } }); ctx.shell.activate('kontrollera'); } })));
      }
      function detach() { if (layer) layer.destroy(); layer = null; view = null; }
      /** The 3D view drawn anew: null while it shows a preview. @param {any} handle */
      function attach(handle) {
        detach(); view = handle;
        if (view) layer = marks.create(view, { list: showing, pick });
        void load(false);
      }
      render();
      void restore().then(() => { if (gone || !seen.off.size) return; if (layer) layer.refresh(); render(); });
      return { el, state: s, attach, detach, load, shown: () => (layer ? layer.shown() : []), destroy: () => { gone = true; detach(); } };
    }
    return { create, placed, restore };
  });
})();
