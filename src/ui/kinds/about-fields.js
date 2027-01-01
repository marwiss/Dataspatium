// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the person says of a dataset, in its card in Hantera (H1): the name, the description, the sensitivity and the tags, each changed
 * where it stands. The portal's tab shows the same description with the same field, so that there is one to write in.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/about-fields', ['ui/base', 'ui/basic', 'ui/icons', 'ui/overlays', 'data/datasets', 'data/project-ties'], (base, basic, icons, overlays, datasets, ties) => {
    const { h, t, replace } = base;
    /** What is half written, by dataset and field: a page drawn again meanwhile opens the field with it. @type {Map<string, string>} */
    const drafts = new Map();
    /** A press that is going on: what it was aimed at must not move before it is let go. */
    let pressing = false; document.addEventListener('pointerdown', () => { pressing = true; }, true); for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { pressing = false; }, true);
    const letGo = () => new Promise((done) => { if (!pressing) { done(null); return; } const end = () => { for (const ev of ['pointerup', 'pointercancel']) document.removeEventListener(ev, end, true); setTimeout(done, 0); }; for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, end, true); });

    /** Keep a field, and say so. @param {any} ctx @param {string} id @param {any} patch @returns {Promise<boolean>} */
    async function save(ctx, id, patch) {
      try { await datasets.updateMeta(id, patch); ctx.shell.log(t('datasets.saved'), 'ok'); return true; }
      catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); return false; }
    }
    /** A value that is pressed to be changed. @param {string} key @param {string} label @param {any} shown @param {() => void} onPress */
    const press = (key, label, shown, onPress) => h('button', { type: 'button', class: 'dm-edit-value', 'data-about-edit': key, 'data-tip': t('about.edit.tip', { what: label }), onclick: onPress },
      shown || h('span', { class: 'dm-faint', text: '–' }), icons.icon('pencil', 14), h('span', { class: 'dm-sr-only', text: t('about.edit.tip', { what: label }) }));

    /**
     * A text that becomes a field when it is pressed, and is kept when the field is left; Escape leaves it as it was.
     * @param {any} ctx @param {any} ds @param {{key: string, label: string, text: string, shown?: any, rows?: boolean, help?: string, patch: (text: string) => any}} o
     */
    function text(ctx, ds, o) {
      const at = `${ds.id}|${o.key}`; const el = h('div', { 'data-about': o.key }); let now = o.text; let shown = o.shown;
      const read = () => replace(el, press(o.key, o.label, shown || (now ? h('span', { class: 'dm-own-name', text: now }) : null), () => write(now).focus()));
      /** @param {string} value */
      function write(value) {
        const input = /** @type {any} */ (h('dm-input', { type: o.rows ? 'textarea' : 'text', rows: o.rows ? '3' : null, 'aria-label': o.label, help: o.help || null, 'data-about-field': o.key })); input.value = value; let done = false;
        const leave = async (/** @type {boolean} */ keep) => {
          if (done) return; done = true; const next = String(input.value || '').trim(); drafts.delete(at); if (pressing) await letGo();
          if (keep && next !== now) { const was = [now, shown]; now = next; shown = null; read(); if (!(await save(ctx, ds.id, o.patch(next)))) { [now, shown] = was; read(); } } else read();
        };
        input.addEventListener('input', () => { drafts.set(at, input.value); });
        input.addEventListener('focusout', () => { void leave(true); });
        input.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
          if (e.key !== 'Escape' && (e.key !== 'Enter' || o.rows)) return;
          e.preventDefault(); e.stopPropagation(); void leave(e.key === 'Enter'); const again = /** @type {any} */ (el.querySelector('button')); if (again) again.focus();
        });
        replace(el, input); return input;
      }
      if (drafts.has(at)) write(String(drafts.get(at))); else read();
      return el;
    }

    /** The dataset's own description. @param {any} ctx @param {any} ds */
    const description = (ctx, ds) => text(ctx, ds, { key: 'description', label: t('common.description'), text: ds.description || '', rows: true, patch: (x) => ({ description: x }) });

    /** How sensitive it is (ISO 19650-5): the review before sharing names a sensitive dataset on every way out. @param {any} ctx @param {any} ds */
    function sensitivity(ctx, ds) {
      const sens = /** @type {any} */ (h('dm-select', { 'aria-label': t('sensitivity.label'), 'data-sensitivity': '' }));
      sens.options = [{ value: '', label: t('sensitivity.none') }].concat(datasets.SENSITIVITIES.map((/** @type {string} */ v) => ({ value: v, label: t('sensitivity.' + v) })));
      sens.value = ds.sensitivity || ''; sens.addEventListener('change', () => { void save(ctx, ds.id, { sensitivity: sens.value }); });
      // One that nobody has judged and that was made of a marked one is offered its mark, never given it (P-3190).
      const all = ctx.store.get(); const from = ds.sensitivity ? null : ties.markedOrigin(ds, (all.datasets || []).concat(all.trash || []), true);
      if (!from) return sens;
      const level = t('sensitivity.' + from.sensitivity);
      const offer = h('div', { class: 'dm-stack-xs', 'data-sensitivity-offer': from.sensitivity }, h('p', { class: 'dm-help', text: t('sensitivity.offer', { source: from.name, level }) }),
        basic.button({ label: t('sensitivity.give', { level }), title: t('sensitivity.give.tip'), size: 'sm', onClick: () => { sens.value = from.sensitivity; sens.dispatchEvent(new Event('change')); } }));
      sens.addEventListener('change', () => offer.remove());
      return h('div', { class: 'dm-stack-xs' }, sens, offer);
    }

    /**
     * The rows of the card that can be changed. @param {any} ctx @param {any} ds @param {() => void} rename the name's own dialog, with the short name
     * @returns {Array<{label: string, value: any, tip?: string}>}
     */
    function rows(ctx, ds, rename) {
      const tags = ds.tags || [];
      return [
        { label: t('common.name'), value: press('name', t('common.name'), h('span', { class: 'dm-own-name', text: ds.name }), rename) },
        { label: t('common.description'), value: description(ctx, ds) },
        { label: t('sensitivity.label'), value: sensitivity(ctx, ds), tip: t('sensitivity.help') },
        { label: t('datasets.tags'), value: text(ctx, ds, { key: 'tags', label: t('datasets.tags'), text: tags.join(', '), help: t('datasets.tags.help'),
          shown: tags.length ? h('span', null, tags.map((/** @type {string} */ tag) => h('span', { class: 'dm-chip dm-chip-static', text: tag }))) : null, patch: (x) => ({ tags: Array.from(new Set(x.split(',').map((y) => y.trim()).filter(Boolean))) }) }) },
      ];
    }
    return { rows, description };
  });
})();
