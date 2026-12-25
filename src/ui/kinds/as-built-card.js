// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Byggt enligt lovet* in Kontrollera for an IFC model (PLAN 28.8, L5): the person chooses the version the permit was granted
 * for (another model in the workspace, such as the one sent with the application or fetched from the server), and on a press the card
 * measures both buildings from above as the plan check does (ui/kinds/plan-check-card buildingOf), compares their elements on GlobalId
 * (data/model-diff) and shows per measure (data/as-built.compareFacts) what was built, what was granted and whether it differs: the
 * place, the building area, the gross area, the height, the highest point and the elements added, removed and changed. It marks the
 * control plan's step in the process guide. A support before the final notice, not a decision: the board says whether the building
 * agrees with the permit. Nothing in either model changes. While it goes on the card says how far it has come, and Avbryt leaves the card
 * as it was before (P-2126).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/as-built-card', ['ui/base', 'data/as-built', 'data/model-diff', 'ui/bearbeta/compare-progress', 'ui/kinds/plan-check-card', 'ui/kinds/check-memory', 'ui/consent-way'], (base, asBuilt, modelDiff, compareProgress, planCheckCard, memory, consentWay) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', changed: 'warn', unknown: null };
    /** Elements named per list. */
    const SHOWN = 5;
    const num = (v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });

    /**
     * The model that was built against the one that was granted: both measured from above and their elements compared. What could not be
     * made is in `notes`, in words.
     * @param {string} id @param {string} grantedId @param {{signal?: AbortSignal, say?: (text: string) => void, tell?: any}} [o] say and tell: how far it has come
     * @returns {Promise<{result: any, notes: string[], diff: any}>}
     */
    async function compare(id, grantedId, o = {}) {
      const notes = /** @type {string[]} */ ([]); const say = o.say || (() => {}); const gone = () => !!(o.signal && o.signal.aborted); const words = (/** @type {any} */ err) => String((err && err.message) || err);
      /** A building measured from above, or null with the reason noted. @param {string} which @param {string} side */
      async function measure(which, side) {
        const word = t('asbuilt.side.' + side) + ': '; say(word + t('compare.reading'));
        try { return await planCheckCard.buildingOf(which, '', { own: true, signal: o.signal, onProgress: (/** @type {number} */ n) => say(word + t('model.loading.n', { n: i18n.formatNumber(n) })) }); } catch (err) { if (gone()) throw err; notes.push(word + words(err)); return null; }
      }
      let built = await measure(id, 'built'); let granted = await measure(grantedId, 'granted');
      // Two models without a georeference are compared in their own system (P-1256); one of each has no system in common.
      const own = !!(built && granted && built.own && granted.own);
      if (own) notes.push(t('asbuilt.own'));
      else {
        if (built && built.own) { notes.push(t('asbuilt.side.built') + ': ' + t('plancheck.err.place')); built = Object.assign({}, built, { ring: [] }); }
        if (granted && granted.own) { notes.push(t('asbuilt.side.granted') + ': ' + t('plancheck.err.place')); granted = Object.assign({}, granted, { ring: [] }); }
      }
      say(t('compare.reading')); let diff = null;
      try { diff = await modelDiff.diff(id, { datasetId: grantedId }, { signal: o.signal, onProgress: o.tell }); } catch (err) { if (gone()) throw err; notes.push(t('asbuilt.check.elements') + ': ' + words(err)); }
      return { result: asBuilt.compareFacts(built, granted, diff, { own }), notes, diff };
    }
    /** The words of a measure's row. */
    function said(r) {
      if (r.check === 'elements') return r.status === 'unknown' ? t('asbuilt.value.none') : t('asbuilt.value.elements', { added: r.added, removed: r.removed, changed: r.changed });
      if (r.check === 'place') return r.status === 'unknown' ? t('asbuilt.value.none') : t('asbuilt.value.place', { moved: num(r.diff), corner: r.corner === null ? '–' : num(r.corner) });
      if (r.built === null && r.granted === null) return t('asbuilt.value.none');
      const v = (x) => (x === null ? '–' : num(x) + ' ' + r.unit);
      return t('asbuilt.value', { built: v(r.built), granted: v(r.granted), diff: r.diff === null ? '–' : (r.diff > 0 ? '+' : '') + num(r.diff) + ' ' + r.unit });
    }

    /** @param {any} ctx @param {any} ds the as-built model dataset */
    function card(ctx, ds) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'as-built' });
      const st = { busy: false, error: '', granted: '', choices: /** @type {any[]|null} */ (null), result: /** @type {any} */ (null), notes: /** @type {string[]} */ ([]), diff: /** @type {any} */ (null), stopped: false }; const progress = compareProgress.create();
      async function load() {
        try { st.choices = (await modelDiff.choices(ds.id)).filter((c) => !c.snapshot); } catch (err) { st.choices = []; D.log('as-built-card', err); }
        if (!st.granted && st.choices.length) st.granted = st.choices[0].datasetId;
        draw();
      }
      async function run() {
        if (st.busy || !st.granted) return;
        const before = { result: st.result, notes: st.notes, diff: st.diff }; const signal = progress.begin(); st.stopped = false;
        st.busy = true; st.error = ''; st.result = null; st.notes = []; st.diff = null; draw();
        try {
          Object.assign(st, await compare(ds.id, st.granted, { signal, say: (text) => progress.say(text), tell: progress.tell }));
          D.require('data/process-guide').mark(ds.id, 'asbuilt', { ok: st.result.changed === 0 && st.result.unknown === 0 ? true : st.result.changed ? false : null }).catch((err) => D.log('process-guide', err));
          memo.keep();
        } catch (err) { if (signal.aborted) Object.assign(st, before, { stopped: true }); else st.error = String((err && err.message) || err); }
        progress.end(); st.busy = false; draw();
      }
      /** The elements of one list in brief: class, name and GlobalId. */
      function names(list, key) {
        const shown = (list || []).slice(0, SHOWN);
        if (!shown.length) return null;
        return h('li', { class: 'dm-small', 'data-asbuilt-list': key, text: t('asbuilt.list.' + key) + ': ' + shown.map((e) => `${e.typ}${e.namn ? ' ' + e.namn : ''} (${e.guid})`).join(', ') + (list.length > SHOWN ? ' …' : '') });
      }
      function rowPart(r) {
        const extra = r.check === 'elements' && st.diff ? h('ul', { class: 'dm-stack-xs' }, names(st.diff.onlyHere, 'added'), names(st.diff.onlyThere, 'removed'), names(st.diff.changed, 'changed')) : null;
        return h('div', { class: 'dm-stack-xs', 'data-asbuilt-check': r.check, 'data-asbuilt-status': r.status },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('asbuilt.check.' + r.check) }), h('dm-badge', { text: t('asbuilt.status.' + r.status), kind: BADGE[r.status] })),
          h('p', { class: 'dm-small', text: said(r) }), extra);
      }
      function draw() {
        const choices = st.choices || [];
        let chooser = null;
        if (st.choices && choices.length) {
          const sel = /** @type {any} */ (h('dm-select', { label: t('asbuilt.granted'), 'data-asbuilt-granted': '' }));
          sel.options = choices.map((c) => ({ value: c.datasetId, label: c.label }));
          sel.value = st.granted; sel.disabled = st.busy;
          sel.addEventListener('change', () => { st.granted = sel.value; st.result = null; draw(); });
          chooser = sel;
        } else if (st.choices) chooser = h('p', { class: 'dm-help dm-small', 'data-asbuilt-none': '', text: t('asbuilt.granted.none') });
        const r = st.result;
        replace(el,
          h('h3', { text: t('asbuilt.title') }),
          h('p', { class: 'dm-help', text: t('asbuilt.help') }),
          chooser,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('asbuilt.run'), icon: 'arrow-right-left', size: 'sm', loading: st.busy, disabled: !st.granted, title: t('asbuilt.run.hint'), 'data-asbuilt-run': '', onClick: run })),
          st.busy ? progress.row() : null,
          st.error ? h('p', { class: 'dm-error dm-small', 'data-asbuilt-error': '', text: st.error }) : null, consentWay.button(st.error, run),
          r ? h('p', { class: 'dm-small', 'data-asbuilt-changed': String(r.changed), text: r.changed ? t('asbuilt.summary.changed', { n: r.changed }) : r.unknown ? t('asbuilt.summary.unknown', { n: r.unknown }) : t('asbuilt.summary.same') }) : null,
          r ? r.rows.map(rowPart) : null,
          st.notes.length ? h('ul', { class: 'dm-stack-xs' }, st.notes.map((n) => h('li', { class: 'dm-help dm-xs', text: n }))) : null,
          r ? h('p', { class: 'dm-help dm-xs', text: t('asbuilt.support') }) : null);
      }
      draw();
      const choosing = load();
      const memo = memory.of(el, ds, 'as-built', { run: async () => { await choosing; if (!st.granted) throw new Error(t('asbuilt.granted.none')); return run(); }, error: () => st.error || (st.stopped ? t('compare.stopped') : ''),
        get: () => (st.result ? { result: st.result, notes: st.notes, diff: st.diff, granted: st.granted } : null),
        found: (v) => ({ state: v.result.changed || v.result.unknown ? 'warn' : 'ok', count: v.result.changed + v.result.unknown }),
        // The answer is of the version it was compared with, while that one is still here to choose.
        set: async (v) => { await choosing; if (st.busy || st.result || !(st.choices || []).some((c) => c.datasetId === v.granted)) return; Object.assign(st, v); draw(); } });
      return el;
    }
    return { card, compare, said };
  });
})();
