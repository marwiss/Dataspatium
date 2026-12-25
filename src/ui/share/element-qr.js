// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Skanna QR-kod* (P-222): reads a code of the labels (ui/bearbeta/element-labels) or a drawing's title block with the camera or from a
 * picture, or takes a code typed, and opens what it points at here: a link (data/deep-link), a GlobalId or an element's own mark
 * (ui/share/code-find). A code is never opened as a web address.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/element-qr', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/share/qr-scan', 'ui/share/code-find'], (base, basic, overlays, qrScan, codes) => {
    const { h, t, replace } = base;
    /** The text of a QR code in a picture file, or null. @param {Blob} file @returns {Promise<string|null>} */
    async function fromPicture(file) {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        await new Promise((resolve, reject) => { img.onload = () => resolve(null); img.onerror = () => reject(new Error(t('qrscan.picture'))); img.src = url; });
        // A large photo is read small first, where the code is sharp enough, then larger.
        for (const most of [1000, 2200]) {
          const k = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
          const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }));
          g.drawImage(img, 0, 0, c.width, c.height);
          const text = await qrScan.decode(g.getImageData(0, 0, c.width, c.height));
          if (text) return text;
          if (k === 1) break;
        }
        return null;
      } finally { URL.revokeObjectURL(url); }
    }
    /** Which of the elements with the same mark, or null. @param {any[]} hits @param {string} text @returns {Promise<any|null>} */
    async function choose(hits, text) {
      const got = await overlays.dialog.open({ title: t('qrscan.several'), size: 'sm',
        body: (finish) => h('div', { class: 'dm-stack-sm', 'data-qr-hits': String(hits.length) }, h('p', { class: 'dm-help', text: t('qrscan.several.help', { n: hits.length, code: text.trim().slice(0, 60) }) }),
          h('ul', { class: 'dm-stack-xs' }, hits.map((x, i) => h('li', null, basic.button({ label: [x.name || x.cls, x.storey, x.dataset.name].filter(Boolean).join(' · '), size: 'sm', variant: 'ghost', title: [x.cls, x.guid].filter(Boolean).join(' '), 'data-qr-hit': String(i), onClick: () => finish(x) }))))),
        actions: [{ label: t('common.cancel'), value: false }] });
      return got && got.dataset ? got : null;
    }
    const one = async (hits, text) => { const x = hits.length > 1 ? await choose(hits, text) : hits[0]; return x ? codes.routeOf(x) : null; };
    const findOf = (/** @type {any} */ shell, /** @type {string} */ text) => { const state = shell.store ? shell.store.get() : {}; return codes.find(text, state.datasets || [], state.selectedId || null); };
    /** Why a code opens nothing. @param {string} text */
    const missing = (text) => (codes.isMark(text) ? t('qrscan.unknown', { code: String(text).trim().slice(0, 60) }) : t('qrscan.other'));
    /** Open what a code points at, or say that it is none of the app's. @param {any} shell @param {string|null} text @returns {Promise<boolean>} */
    async function openText(shell, text) {
      if (!text) { overlays.toast.show(t('qrscan.nothing'), { kind: 'warn' }); return false; }
      const got = await findOf(shell, text);
      const to = got.route || (got.hits.length ? await one(got.hits, text) : null);
      if (!to) { if (!got.hits.length) overlays.toast.show(missing(text), { kind: 'warn' }); return false; }
      await shell.activate(to.mode);
      await shell.openRoute(to);
      return true;
    }
    /** Skanna QR-kod: the camera where there is one, a picture, or the code typed. @param {any} shell */
    async function scan(shell) {
      const input = /** @type {HTMLInputElement} */ (h('input', { type: 'file', accept: 'image/*', hidden: '', 'data-qr-picture': '' }));
      const error = h('div');
      let picked = /** @type {string|null} */ (null);
      const typed = /** @type {any} */ (h('dm-input', { label: t('qrscan.type'), help: t('qrscan.type.help'), placeholder: t('qrscan.type.example'), 'data-qr-typed': '' }));
      const answer = await overlays.dialog.open({ title: t('qrscan.title'), size: 'sm',
        body: (finish) => {
          input.addEventListener('change', async () => {
            const file = input.files && input.files[0]; if (!file) return;
            try { picked = await fromPicture(file); if (picked) finish('picture'); else replace(error, h('p', { class: 'dm-error dm-small', role: 'alert', text: t('qrscan.nothing') })); } catch (err) { replace(error, h('p', { class: 'dm-error dm-small', role: 'alert', text: String((err && err.message) || err) })); }
          });
          let looking = false;
          // A code that opens nothing is said here, where it can be mended, and not after the dialog has gone with it (K37).
          const take = async () => {
            const text = String(typed.value || '').trim(); if (!text) { typed.setAttribute('error', t('qrscan.type.none')); return; }
            if (looking) return;
            looking = true;
            try { const got = await findOf(shell, text); if (got.route || got.hits.length) { picked = text; finish('typed'); } else typed.setAttribute('error', missing(text)); } catch (err) { typed.setAttribute('error', String((err && err.message) || err)); } finally { looking = false; }
          };
          typed.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); take(); } });
          return h('div', { class: 'dm-stack', 'data-qr-open': '' }, h('p', { class: 'dm-help', text: t('qrscan.hint') + '.' }), input,
            h('div', { class: 'dm-row-wrap' }, qrScan.available() ? basic.button({ label: t('qrscan.camera'), icon: 'scan-line', title: t('qrscan.camera.tip'), 'data-qr-camera': '', onClick: () => finish('camera') }) : null,
              basic.button({ label: t('qrscan.file'), icon: 'upload', title: t('qrscan.file.tip'), onClick: () => input.click() })),
            h('div', { class: 'dm-stack-xs' }, typed, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('qrscan.type.open'), icon: 'search', title: t('qrscan.type.open.tip'), 'data-qr-typed-open': '', onClick: take }))), error);
        },
        actions: [{ label: t('common.cancel'), value: false }] });
      if (answer === 'camera') { const text = await qrScan.scan({ title: t('qrscan.title'), hint: t('qrscan.camera.hint'), accept: codes.takes }); return text ? openText(shell, text) : false; }
      return answer === 'picture' || answer === 'typed' ? openText(shell, picked) : false;
    }
    return { fromPicture, openText, scan };
  });
})();
