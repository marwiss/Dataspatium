// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Visa i profil (P-2138): the pipes of Ledningar i mark in a longitudinal profile, along one of the model's lines with the pipes that go
 * near it, or one pipe by itself, as a picture in a dialog. A profile along a line can be put among the model's drawings. Writes nothing in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/profile-view', ['ui/base', 'ui/basic', 'ui/overlays', 'data/long-profile', 'viz/long-profile', 'viz/plan-sheet', 'data/model-drawings'], (base, basic, overlays, long, sheet, planSheet, drawings) => {
    const { h, t, replace } = base;
    /** The most pipes to choose among. */
    const MOST = 500;
    /** @param {any} ds the model @param {any} r analysis/buried-pipes' answer @param {any} shell */
    async function open(ds, r, shell) {
      const lines = await long.linesOf(ds.id); const pipes = r.pipes.filter((/** @type {any} */ p) => p.profile && p.profile.length > 1).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => (a.least ? a.least.cover : Infinity) - (b.least ? b.least.cover : Infinity)).slice(0, MOST);
      const choices = lines.map((l, i) => ({ value: 'l' + i, label: t('longprofile.of.line', { name: l.name }) })).concat(pipes.map((/** @type {any} */ p, /** @type {number} */ i) => ({ value: 'p' + i, label: t('longprofile.of.pipe', { name: p.namn || '#' + p.id }) })));
      const img = /** @type {HTMLImageElement} */ (h('img', { class: 'dm-sheet-preview', alt: '', 'data-profile-picture': '' })); const told = h('p', { class: 'dm-help dm-small', role: 'status', 'data-profile-told': '' }); const field = h('div', {}); let body = /** @type {any} */ (null);
      const s = { at: choices[0].value, url: '', gone: false, turn: 0 }; const line = () => (s.at[0] === 'l' ? lines[Number(s.at.slice(1))] : null);
      /** A pipe by itself can only be shown: then Stäng is the main button, and what it cannot be is told on the other (P-2674). */
      function mainButton() {
        const dlg = body && body.closest('dialog'); const keep = dlg && dlg.querySelector('[data-profile-keep]'); if (!keep) return; const can = !!line();
        keep.setAttribute('variant', can ? 'primary' : 'default'); keep.toggleAttribute('disabled', !can); keep.setAttribute('title', can ? '' : t('longprofile.keep.line')); dlg.querySelector('[data-profile-close]').setAttribute('variant', can ? 'default' : 'primary');
      }
      async function draw() {
        const mine = ++s.turn; told.textContent = t('longprofile.busy'); mainButton();
        try {
          const l = line(); const data = l ? await long.of(ds.id, l.guid, { pipes: r.pipes }) : long.ofPipe(pipes[Number(s.at.slice(1))]); if (s.gone || mine !== s.turn || !data) return;
          const [o] = await sheet.sheetsOf(data, { titleOf: (what) => [{ text: t('longprofile.title').toLocaleUpperCase(), size: 'status', bold: true, gap: 1, tag: 'H1' }, { text: String(ds.name || ''), size: 'name', bold: true, gap: 1, tag: 'P' }, { text: what, gap: 1 }] }); const svg = planSheet.build(o).pages[0]; if (s.gone || mine !== s.turn) return;
          if (s.url) URL.revokeObjectURL(s.url); s.url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); img.src = s.url; img.alt = o.site.alt;
          told.textContent = l ? t(data.pipes.length ? 'longprofile.near' : 'longprofile.near.none', { n: data.pipes.length, m: long.REACH }) : '';
        } catch (err) { if (!s.gone && mine === s.turn) told.textContent = String((err && /** @type {any} */ (err).message) || err); }
      }
      replace(field, basic.select(t('longprofile.of'), choices, s.at, (v) => { s.at = v; void draw(); }, { title: t('longprofile.of.tip'), 'data-profile-of': '' }));
      body = h('div', { class: 'dm-stack-sm', 'data-profile-view': '' }, field, told, img, h('p', { class: 'dm-help dm-xs', text: t(r.ground ? 'longprofile.view.other' : 'longprofile.view.about') })); const drawn = draw();
      try {
        // The kept profile is drawn anew from the model, so one with another model's ground would lose it.
        const got = await overlays.dialog.open({ title: t('longprofile.title'), size: 'lg', body, actions: [/** @type {any} */ ({ label: t('common.close'), value: '', variant: choices[0].value[0] === 'l' && !r.ground ? 'default' : 'primary', attrs: { 'data-profile-close': '' } })].concat(lines.length && !r.ground ? [/** @type {any} */ ({ label: t('longprofile.keep'), variant: 'primary', primary: true, value: 'keep', attrs: { 'data-profile-keep': '' }, check: () => !!line() })] : []) });
        const l = line(); if (got !== 'keep' || !l) return; const def = await drawings.read(ds.id);
        await drawings.write(ds.id, Object.assign({}, def, { drawings: def.drawings.concat([{ kind: 'schedule', profile: { line: l.guid, name: l.name, pipes: true } }]) })); const msg = t('longprofile.kept', { name: l.name }); shell.log(msg, 'ok'); overlays.toast.show(msg, { kind: 'ok' });
      } finally { s.gone = true; if (s.url) URL.revokeObjectURL(s.url); drawn.catch(() => {}); }
    }
    return { open };
  });
})();
