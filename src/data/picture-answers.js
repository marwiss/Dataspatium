// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A picture in a command's answer, to an AI or a program on the computer (P-2861, B-415, B-416). The rule: one yes from the person for a
 * session and a dataset holds for the pictures the app draws itself (a model, a plan, a map, a sheet, a chart); a photo, a scanned or
 * printed page, and a map that has one under it are asked about every time. The yes is for the one that asked, the same connected program,
 * and ends when the control from outside is turned off, when the page is left and when the dataset is replaced, taken away or fetched
 * anew. It is given in the app's own dialog (ui/picture-ask), which shows the picture, what it is of and whom it goes to; no command gives it.
 *
 * Who asks comes with the command (`pictures` in data/commands `run`): `view`, the object the control has while it is on (api/remote; a new
 * one each time), `session`, the connection's own random name (without one every picture is asked about), `to`, what the program says it
 * is called, which is shown and decides nothing, and `ask`. A caller without `pictures` (the person's own code, a flow) gets no picture
 * in its answer: the file stays in the app. What left is written in the log of what an AI does (data/ai-log), without the picture.
 *
 * The picture in an answer: `image: {mime_type, base64, width, height}`, at most one an answer and at most `MOST` characters.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/picture-answers', ['data/datasets', 'data/ai-log'], (datasets, aiLog) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** The most characters of base64 in one answer, and the longest side in pixels. */
    const MOST = 1e6; const SIDE = 2400;
    const KINDS = ['image/png', 'image/jpeg', 'image/webp'];
    /** The yeses: the caller's view → its session, name and dataset → what the dataset was then. @type {WeakMap<object, Map<string, string>>} */
    let given = new WeakMap();
    /** How many times a dataset has been replaced, taken away or brought back while the page is open. @type {Map<string, number>} */
    const replaced = new Map();
    datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => {
      const ids = !x ? [] : /^(replaced|deleted|trashed|restored|remote)$/.test(type) ? (x.ids || [x.id]) : [];
      for (const id of ids) if (id) replaced.set(id, (replaced.get(id) || 0) + 1);
    });
    /** What a dataset is, for a yes: another content in its place, or a fetch anew, is another. The steps the person or the AI takes in it are not. @param {any} ds */
    const markOf = (ds) => JSON.stringify([replaced.get(ds.id) || 0, ds.source || null]);
    const keyOf = (/** @type {any} */ by, /** @type {any} */ ds) => JSON.stringify([by.session, String(by.to || ''), ds.id]);
    /** Whether the person has said yes to this caller for all of these datasets. @param {any} by @param {any[]} list */
    function has(by, list) {
      const mine = by.view && by.session ? given.get(by.view) : null;
      return !!mine && list.length > 0 && list.every((ds) => mine.get(keyOf(by, ds)) === markOf(ds));
    }

    /** @param {Blob} blob @returns {Promise<string>} */
    const base64 = async (blob) => D.require('platform/text').base64Of(await blob.arrayBuffer());
    /** The picture as it can be answered: as it is when it is small enough, else as a JPEG, of a lower quality and then smaller. @param {Blob} blob */
    async function fit(blob) {
      const bitmap = await createImageBitmap(blob); const long = Math.max(bitmap.width, bitmap.height);
      try {
        const small = (/** @type {Blob} */ b) => Math.ceil(b.size / 3) * 4 <= MOST;
        if (KINDS.includes(blob.type) && small(blob) && long <= SIDE) return { mime_type: blob.type, base64: await base64(blob), width: bitmap.width, height: bitmap.height };
        let k = Math.min(1, SIDE / long);
        for (let i = 0; i < 12; i++, k *= 0.75) {
          const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bitmap.width * k)); canvas.height = Math.max(1, Math.round(bitmap.height * k));
          const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          for (const q of [0.88, 0.7]) {
            const out = /** @type {Blob|null} */ (await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', q); }));
            if (out && small(out)) return { mime_type: out.type, base64: await base64(out), width: canvas.width, height: canvas.height };
          }
        }
      } finally { bitmap.close(); }
      throw new Error(t('viz.err.png'));
    }

    /**
     * The picture for a command's answer, `{image}`, once the person has said yes; `{}` to a caller that takes no pictures. A no is an error.
     * @param {Blob|null} blob @param {{datasets: any[], photo?: boolean, shows: string}} about the datasets it is drawn of (their records), whether it is or
     *   holds a photo, a scan or a page, and what it shows in the person's words
     * @param {any} by the caller's `pictures` @param {{signal?: AbortSignal, entry?: any}} [o] `entry` the command's row in the log
     * @returns {Promise<{image?: {mime_type: string, base64: string, width: number, height: number}}>}
     */
    async function show(blob, about, by, o = {}) {
      if (!by || !blob || !KINDS.includes(blob.type)) return {};
      const image = await fit(blob); const photo = !!about.photo; const before = about.datasets.map((ds) => [keyOf(by, ds), markOf(ds)]);
      const told = { shows: about.shows, datasets: about.datasets.map((ds) => ds.name), photo, width: image.width, height: image.height, to: String(by.to || ''), sent: false };
      const log = () => { if (o.entry) aiLog.change(o.entry, { image: Object.assign({}, told) }); };
      const gone = () => { if (o.signal && o.signal.aborted) throw new Error(t('commands.err.cancelled')); };
      gone();
      if (photo || !has(by, about.datasets)) {
        log(); let yes = false;
        if (o.entry) aiLog.change(o.entry, { asking: true });
        try { yes = !!by.ask && (await by.ask({ image, shows: about.shows, photo, to: told.to, datasets: told.datasets, lasts: !photo && !!(by.view && by.session), signal: o.signal })) === true; } catch (err) { D.log('picture-answers', err); } finally { if (o.entry) aiLog.change(o.entry, { asking: false }); }
        // The control turned off, or the command cancelled, while the question stood open: nothing goes, and the yes is not kept.
        gone();
        if (!yes) throw Object.assign(new Error(t('pictures.err.refused')), { refused: true });
        if (!photo && by.view && by.session) { const mine = given.get(by.view) || new Map(); given.set(by.view, mine); for (const [k, m] of before) mine.set(k, m); }
      }
      told.sent = true; log();
      return { image };
    }
    /** Forgets every yes (tests). */
    function forget() { given = new WeakMap(); }
    return { MOST, SIDE, show, has, fit, forget };
  });
})();
