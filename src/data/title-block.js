// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a model's sheets say in their title block beside what the model says (P-954): the office's logotype, the property's designation,
 * and who has drawn the sheets and who answers for them. Kept with the drawings' definition (`block` in data/model-drawings), the same on every
 * sheet of the model and on its site plan. Without a designation of its own the model's stands there (Pset_LandRegistration.LandID, else the
 * site's LandTitleNumber). The names are of people: a copy that is shared can leave them out (data/share-scan). The logotype is a picture
 * drawn anew as PNG when it is chosen, so that nothing of its file is kept, and a received one is taken only in that form and size.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/title-block', ['data/datasets', 'analysis/schedule', 'platform/storage/idb'], (datasets, schedule, idb) => {
    const t = (k, p) => D.t(k, p);
    /** The fields of text, in the order the sheet has them. */
    const FIELDS = ['property', 'drawn', 'responsible']; const LENGTH = 120;
    /** The logotype's largest size in pixels and as text, the file it may come from, and its room on the paper (mm). */
    const PIXELS = [900, 300]; const TEXT = 600000; const FILE = 5 * 1024 * 1024; const ROOM = [70, 16];
    const LAST = 'drawing.logo';
    const str = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, LENGTH);

    /** A logotype as it is kept, else null. @param {any} v @returns {{href: string, w: number, h: number}|null} */
    function logoOf(v) {
      if (!v || typeof v.href !== 'string' || v.href.length > TEXT || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v.href)) return null;
      const [w, h] = [v.w, v.h].map(Number);
      return w >= 1 && h >= 1 && w <= PIXELS[0] && h <= PIXELS[1] ? { href: v.href, w: Math.round(w), h: Math.round(h) } : null;
    }
    /** The title block of a definition checked; null when it says nothing. @param {any} v @returns {any|null} */
    function normalise(v) {
      if (!v || typeof v !== 'object') return null;
      const out = /** @type {any} */ ({}); const logo = logoOf(v.logo);
      if (logo) out.logo = logo;
      for (const k of FIELDS) if (str(v[k])) out[k] = str(v[k]);
      return Object.keys(out).length ? out : null;
    }
    /** The people a title block names. @param {any} v @returns {string[]} */
    const peopleOf = (v) => (v ? [...new Set([v.drawn, v.responsible].map(str).filter(Boolean))] : []);

    /** The property's designation in the model. @param {string} id @returns {Promise<string>} */
    async function propertyOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const rows = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const land = (await rows("select distinct varde from _properties where uppsattning = 'Pset_LandRegistration' and namn = 'LandID' and varde <> ''")).map((r) => str(r[0]));
      // LandTitleNumber is the site's thirteenth attribute in every schema.
      const site = land.length ? [] : (await rows("select attribut from _entities where upper(typ) = 'IFCSITE' order by id")).map((r) => { const v = schedule.argsOf(String(r[0] || ''))[12]; return str(v && typeof v === 'object' ? v.v : v); });
      return [...new Set(land.concat(site))].filter(Boolean).join(', ').slice(0, LENGTH);
    }
    /**
     * A title block's rows with what it says beside them: the logotype first, the property after the model's name, unless the rows have it, and the
     * people before the file's. @param {any[]} rows as viz/plan-sheet's `site.title`; the property's has `at` 'property' and the file's `at` 'file'
     * @param {any} block normalise's @param {string} [property] the model's designation @returns {any[]}
     */
    function into(rows, block, property = '') {
      const b = block || {}; const out = rows.slice();
      const land = b.property || property; const at = out.findIndex((r) => r.at === 'property');
      if (land && (at < 0 || b.property)) { const row = { text: t('siteplan.property', { property: land }), at: 'property' }; if (at >= 0) out[at] = row; else out.splice(2, 0, row); }
      const people = ['drawn', 'responsible'].filter((k) => b[k]).map((k) => ({ text: t('drawing.block.' + k + '.is', { name: b[k] }) }));
      const file = out.findIndex((r) => r.at === 'file'); out.splice(file < 0 ? out.length : file, 0, ...people);
      if (b.logo) { const k = Math.min(ROOM[0] / b.logo.w, ROOM[1] / b.logo.h); out.unshift({ image: b.logo.href, w: b.logo.w * k, h: b.logo.h * k, text: t('drawing.block.logo'), gap: 1.5 }); }
      return out;
    }

    /** An SVG file's picture needs a size of its own to be drawn: its view box, when it says no other. @param {string} text */
    function sized(text) {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml'); const svg = doc.documentElement;
      if (!svg || svg.nodeName !== 'svg') return text;
      const box = String(svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      const own = ['width', 'height'].map((k) => (/%\s*$/.test(svg.getAttribute(k) || '') ? NaN : parseFloat(svg.getAttribute(k) || '')));
      const [w, h] = own.every((v) => v > 0) ? own : box.length === 4 && box[2] > 0 && box[3] > 0 ? [box[2], box[3]] : [300, 100];
      const k = Math.min(PIXELS[0] / w, PIXELS[1] / h);
      if (box.length !== 4) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('width', String(w * k)); svg.setAttribute('height', String(h * k));
      return new XMLSerializer().serializeToString(doc);
    }
    /**
     * A picture file as a logotype: drawn on white, no larger than the sheet needs. Throws when it is too large or no picture.
     * @param {File|Blob} file @returns {Promise<{href: string, w: number, h: number}>}
     */
    async function logoFrom(file) {
      if (file.size > FILE) throw new Error(t('drawing.block.logo.large'));
      const svg = /svg/i.test(file.type) || /\.svg$/i.test(/** @type {any} */ (file).name || '');
      const url = URL.createObjectURL(svg ? new Blob([sized(await file.text())], { type: 'image/svg+xml' }) : file);
      try {
        const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error(t('drawing.block.logo.bad'))); i.src = url; });
        if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) throw new Error(t('drawing.block.logo.bad'));
        for (let k = Math.min(1, PIXELS[0] / img.naturalWidth, PIXELS[1] / img.naturalHeight); ; k *= 0.7) {
          const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
          const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const got = logoOf({ href: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height });
          if (got) return got;
          if (canvas.width < 60) throw new Error(t('drawing.block.logo.bad'));
        }
      } finally { URL.revokeObjectURL(url); }
    }
    /** The logotype chosen last on this computer, offered to the next model. @returns {Promise<any|null>} */
    const lastLogo = async () => logoOf(await idb.getSetting(LAST, null));
    /** @param {any} logo */
    const keepLogo = (logo) => idb.setSetting(LAST, logoOf(logo));

    return { FIELDS, normalise, peopleOf, propertyOf, into, logoFrom, lastLogo, keepLogo };
  });
})();
