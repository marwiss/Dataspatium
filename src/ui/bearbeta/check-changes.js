// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Jämför kontrollerna under the change set's preview (P-822): which findings of the model's checks the change brings, which it solves and
 * how many it leaves (data/check-changes), before the person approves. The comparison stays after the approval, until it is closed or
 * another preview is made. It runs on the button, since the checks read the whole model twice; the design checks alone also run by
 * themselves after each preview when the person has turned that on (P-912), in a model small enough for it (AUTO).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/check-changes', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/overlays', 'data/selection', 'data/datasets', 'platform/storage/idb'], (base, basic, _collapsible, overlays, selection, datasets, idb) => {
    const { h, t, i18n } = base;
    /** The findings listed per rule, of the new and of the solved. */
    const SHOWN = 10;
    /** By themselves: only in a file of at most `bytes`, no more once a run has taken longer than `ms`, and when the preview has stood for `wait` ms.
     * Measured on 2026-12-23 on GitHub's computers with houses of boxes: 0.6 MB 0.3 s, 2.4 MB 0.9 s and 4.8 MB (9 000 parts) 1.5 s, and 2.6 s the first time,
     * when the model itself is checked too; the page was never held for 50 ms. On 2026-12-24 with models from programs (P-1858): 18 MB 1.8 to 2.5 s the
     * first time and 1.1 to 1.6 s then, 95 MB 17 to 24 s and 10 to 14 s, whatever is linked to them. */
    const AUTO = { bytes: 25 * 1024 * 1024, ms: 5000, wait: 300 };
    const SETTING = 'checks.while-drawing';
    const fmt = (n) => i18n.formatNumber(n);
    /**
     * @param {{datasetId: string, bytes: () => Uint8Array|null, render: () => void, active?: () => boolean, log: (msg: string, kind?: string) => void, onMarked?: Function, mark?: (ids: number[]) => any}} o bytes: the previewed file, null without a preview; active: whether the change set has steps
     */
    function create(o) {
      const s = { of: /** @type {Uint8Array|null} */ (null), busy: false, approved: false, error: '', got: /** @type {any} */ (null),
        auto: false, slow: 0, before: /** @type {any} */ (null) };
      /** One run by itself at a time; the preview shown when it is done is taken next. */
      let working = false; let timer = /** @type {any} */ (0);
      idb.getSetting(SETTING, false).then((on) => { if (on && !s.auto) { s.auto = true; previewed(); o.render(); } }).catch((err) => D.log('check-changes', err));
      function clear() { s.of = null; s.busy = false; s.approved = false; s.error = ''; s.got = null; s.before = null; }
      const small = (bytes) => bytes.length <= AUTO.bytes;
      /** The preview is another: with the choice on, the design checks run on it once it has stood a moment. */
      function previewed() {
        clearTimeout(timer);
        const bytes = o.bytes();
        if (!s.auto || s.slow || !bytes || s.of === bytes || !small(bytes)) return;
        timer = setTimeout(async () => {
          if (working || !s.auto || o.bytes() !== bytes || s.of === bytes) return;
          working = true; const t0 = performance.now();
          try { await run(['design']); } finally { working = false; }
          if (s.of === bytes && performance.now() - t0 > AUTO.ms) { s.slow = Math.round((performance.now() - t0) / 1000); o.render(); }
          previewed();
        }, AUTO.wait);
      }
      async function setAuto(on) {
        s.auto = on; s.slow = 0;
        try { await idb.setSetting(SETTING, on); } catch (err) { D.log('check-changes', err); }
        if (on) previewed(); else { clearTimeout(timer); s.before = null; }
        o.render();
      }
      /** @param {string[]} [only] the design checks alone, run by themselves */
      async function run(only) {
        const bytes = o.bytes();
        if (s.busy || !bytes) return null;
        const before = s.before || (only ? s.got : null);
        clear(); s.before = only ? before : null; s.of = bytes; s.busy = true; o.render();
        let got = null; let error = '';
        try {
          await D.ensure(['kontrollera']);
          got = await D.require('data/check-changes').compare(o.datasetId, bytes, only);
          for (const c of got.checks) c.name = c.check.startsWith('ids:') ? c.name || ((await datasets.get(c.check.slice(4))) || {}).name || t('versioncheck.ids.gone') : t('versioncheck.' + c.check);
        } catch (err) { error = String((err && err.message) || err); D.log('check-changes', err); }
        // Another preview meanwhile: this one is not of what is shown.
        if (s.of !== bytes) return null;
        s.busy = false; s.error = error; s.got = got; s.before = null;
        if (got && (!only || got.came)) o.log(t('checkchange.done', { came: fmt(got.came), gone: fmt(got.gone), stays: fmt(got.stays) }), got.came ? 'warn' : 'ok');
        o.render();
        return got;
      }
      async function mark(ids) {
        const made = await selection.setFromWhere(o.datasetId, `id in (${ids.join(', ')})`, [], t('checkchange.title'));
        if (made && o.onMarked) o.onMarked(made);
        // The selection is of rows: the view and the inspector mark the elements themselves (G380).
        if (made && o.mark) await o.mark(ids);
        overlays.toast.show(made ? t('selection.made', { n: fmt(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
      }
      const titleOf = (c, g) => (g.id ? `${t((c.check === 'health' ? 'modelhealth.' : 'designcheck.') + g.id)} (${g.id})` : c.name);
      function groupView(c, g) {
        const list = (items, kind) => items.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-check-change': kind }, h('dm-badge', { kind: kind === 'new' ? 'error' : 'ok', text: t('checkchange.' + kind) }), ' ', [x.name, x.text].filter(Boolean).join(' · ')))
          .concat(items.length > SHOWN ? [h('li', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(items.length - SHOWN) }) })] : []);
        const ids = Array.from(new Set(g.came.map((x) => x.id).filter((id) => id !== null && (s.approved || (s.got || s.before).known.has(id)))));
        return h('dm-collapsible', { heading: titleOf(c, g), count: `+${fmt(g.came.length)} −${fmt(g.gone.length)}`, closed: g.came.length ? null : '', 'data-check-group': g.id || c.check, 'data-check-came': String(g.came.length), 'data-check-gone': String(g.gone.length) },
          h('div', { class: 'dm-stack-xs' }, h('ul', { class: 'dm-list dm-stack-xs' }, list(g.came, 'new'), list(g.gone, 'solved')),
            g.capped ? h('p', { class: 'dm-help dm-xs', text: t('checkchange.capped') }) : null,
            ids.length ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('checkchange.mark'), icon: 'scan-line', size: 'sm', title: t('checkchange.mark.tip'), 'data-check-mark': '', onClick: () => { void mark(ids); } })) : null));
      }
      /** The choice of the design checks by themselves, with why they are not run where they are not. @param {Uint8Array|null} bytes */
      function choice(bytes) {
        const mb = (n) => i18n.formatNumber(n / 1048576, { maximumFractionDigits: 1 });
        const why = !s.auto ? '' : bytes && !small(bytes) ? t('checkchange.auto.large', { size: mb(bytes.length), most: mb(AUTO.bytes) }) : s.slow ? t('checkchange.auto.slow', { s: fmt(s.slow) }) : '';
        const sw = /** @type {any} */ (h('dm-switch', { label: t('checkchange.auto'), 'data-tip': t('checkchange.auto.tip'), 'data-check-auto': '' }));
        sw.checked = s.auto; sw.addEventListener('change', () => { void setAuto(!!sw.checked); });
        return h('div', { class: 'dm-stack-xs' }, sw, why ? h('p', { class: 'dm-help dm-xs', 'data-check-auto-off': '', text: why }) : null);
      }
      /** The button while there is a preview, and the comparison under it. @returns {HTMLElement|null} */
      function view() {
        const bytes = o.bytes();
        if (s.of && s.of !== bytes && (bytes || !s.approved)) { const before = s.auto && !s.approved && !s.slow && (!bytes || small(bytes)) ? s.got || s.before : null; clear(); s.before = before; }
        const drawing = !!(o.active && o.active());
        if (!drawing && !bytes) s.before = null;
        if (!bytes && !s.approved && !(s.auto && drawing)) return null;
        const button = bytes ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('checkchange.run'), icon: 'list-checks', size: 'sm', loading: s.busy, title: t('checkchange.run.tip'), 'data-check-compare': '', onClick: () => run() })) : null;
        const by = s.approved ? null : choice(bytes);
        const got = s.got || s.before;
        if (!got) return h('div', { class: 'dm-stack-xs', 'data-check-changes': '' }, button, by, s.busy ? h('p', { class: 'dm-help dm-xs', role: 'status', text: t('checkchange.busy') }) : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null);
        const all = got.checks.flatMap((c) => c.groups.map((g) => ({ c, g }))); const moved = all.filter((x) => x.g.came.length || x.g.gone.length); const left = all.filter((x) => x.g.stays);
        return h('div', { class: 'dm-stack-xs', role: 'status', 'data-check-changes': [got.came, got.gone, got.stays].join(','), 'data-check-before': s.got ? null : '', 'data-check-approved': s.approved ? '' : null },
          button, by,
          s.got ? null : h('p', { class: 'dm-help dm-xs', text: t(s.busy ? 'checkchange.busy' : 'checkchange.before') }),
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t(s.approved ? 'checkchange.title.approved' : 'checkchange.title') }),
            basic.button({ label: t('checkchange.close'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('checkchange.close.tip'), 'data-check-close': '', onClick: () => { const of = s.of; clear(); s.of = of; o.render(); } })),
          h('div', { class: 'dm-row-wrap' }, [['came', 'error'], ['gone', 'ok'], ['stays', null]].filter(([k]) => got[/** @type {string} */ (k)]).map(([k, kind]) => h('dm-badge', { kind, text: t('checkchange.' + k, { n: got[/** @type {string} */ (k)] }) }))),
          moved.length ? null : got.checks.every((c) => c.error) ? null : h('p', { class: 'dm-help dm-small', text: t(got.stays ? 'checkchange.same' : 'checkchange.none') }),
          moved.map((x) => groupView(x.c, x.g)),
          left.length ? h('p', { class: 'dm-help dm-xs', text: t('checkchange.left', { list: left.map((x) => `${titleOf(x.c, x.g)} (${fmt(x.g.stays)})`).join(' · ') }) }) : null,
          got.checks.filter((c) => c.error).map((c) => h('p', { class: 'dm-warn dm-small', 'data-check-failed': c.check, text: t('checkchange.failed', { name: c.name, error: c.error }) })),
          got.checks.filter((c) => c.python).map((c) => h('p', { class: 'dm-help dm-xs', text: t('checkchange.python', { name: c.name, n: c.python }) })));
      }
      return { state: s, run: () => run(), view, previewed, setAuto, destroy: () => { clearTimeout(timer); s.auto = false; }, approved: () => { if (s.got) s.approved = true; else clear(); } };
    }
    return { create, AUTO };
  });
})();
