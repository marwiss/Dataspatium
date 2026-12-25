// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lantmäteriet's orthophoto on a model's own terrain in its 3D view (P-635), a part of *Planen på platsen* (ui/bearbeta/model-view):
 * the terrains of the IFC file (data/ifc-step terrains) are carried to SWEREF 99 TM through the model's georeference, one image over
 * them is read on the person's press (api/orthophoto-cog with its consent, key and login, at most 1 km²), and each corner of the
 * terrain gets its place in the image, which viz/model-draw then draws on the triangles.
 * The picture is a view in the app until the person saves it in the model (P-705, core 1.60.0's set_surface_texture): a step per terrain
 * says where in the plan it lies, and the picture itself is a file beside the IFC file, which names it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/terrain-photo', ['ui/base', 'ui/overlays', 'data/geo', 'data/ifc-step', 'api/orthophoto-cog', 'viz/orthophotos', 'ui/viz/basemap-choice'], (base, overlays, geo, ifcStep, cog, orthophotos, choice) => {
    const { t, i18n } = base;
    const PRESET = 'ortho-se';
    /** Corners carried at a time, so that the page never waits long. */
    const PORTION = 20000;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

    /** Whether a model has something an orthophoto could lie on. @param {any} ds */
    const offered = (ds) => !!(ds && ds.model && (ds.model.types || []).some((x) => x && x.name === 'IfcGeographicElement' && x.count > 0));

    /**
     * An IFC file's terrains as one set of triangles, with each corner in SWEREF 99 TM. Null when it has none.
     * @param {Uint8Array} bytes @param {{toTM: (x: number, y: number) => number[]}} place
     * @returns {Promise<{points: number[], triangles: number[], tm: Float64Array, box: number[]}|null>} `box` [e0, n0, e1, n1]
     */
    async function groundOf(bytes, place) {
      const got = await ifcStep.terrains(bytes);
      const points = []; const triangles = [];
      for (const tr of got.terrains) {
        const first = points.length / 3;
        for (const v of tr.points) points.push(v);
        for (const i of tr.triangles) triangles.push(first + i);
      }
      if (!triangles.length) return null;
      const tm = new Float64Array(points.length / 3 * 2); const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < tm.length / 2; i++) {
        const [e, n] = place.toTM(points[i * 3], points[i * 3 + 1]);
        tm[i * 2] = e; tm[i * 2 + 1] = n;
        box[0] = Math.min(box[0], e); box[1] = Math.min(box[1], n); box[2] = Math.max(box[2], e); box[3] = Math.max(box[3], n);
        if (i % PORTION === PORTION - 1) await breathe();
      }
      return { points, triangles, tm, box };
    }
    /** A box in SWEREF 99 TM as degrees [west, south, east, north] around it. @param {number[]} box */
    function degreesOf([e0, n0, e1, n1]) {
      const c = [[e0, n0], [e1, n0], [e1, n1], [e0, n1]].map((p) => geo.swerefToWgs84(p[0], p[1], 3006));
      return [Math.min(...c.map((p) => p[0])), Math.min(...c.map((p) => p[1])), Math.max(...c.map((p) => p[0])), Math.max(...c.map((p) => p[1]))];
    }
    /**
     * Each corner's place in the image, from 0 to 1 to the east and to the north.
     * @param {Float64Array} tm corners in SWEREF 99 TM @param {number[][]} bounds the image's north-west and south-east corners
     *   [lat, lon], as api/orthophoto-cog gives them for a reading in that grid
     */
    function uvOf(tm, bounds) {
      const [w, n] = geo.wgs84ToSweref(bounds[0][1], bounds[0][0]); const [e, s] = geo.wgs84ToSweref(bounds[1][1], bounds[1][0]);
      const uv = new Float32Array(tm.length);
      for (let i = 0; i < tm.length; i += 2) { uv[i] = (tm[i] - w) / (e - w); uv[i + 1] = (tm[i + 1] - s) / (n - s); }
      return uv;
    }

    /** Tells the person why no image came. @param {any} err @param {() => void} again */
    function tell(err, again) {
      const code = err && err.name === 'ConsentError' ? 'denied' : (err && err.code) || '';
      const words = code === 'denied' ? t('ortho.se.denied') : code === 'large' ? t('model.site.photo.large') : String((err && err.message) || err);
      const action = code !== 'login' ? {} : { action: { label: t('ortho.se.login.enter'),
        onClick: async () => { const preset = await orthophotos.get(PRESET); if (await choice.askLogin(preset, { again: true })) again(); } } };
      overlays.toast.show(words, Object.assign({ kind: ['denied', 'large', 'outside', 'none', 'login'].includes(code) ? 'warn' : 'error', timeout: 9000 }, action));
    }
    /**
     * Reads the image over a model's terrains, on the person's press. Null when the person gave no key or no image came, which has
     * then been told.
     * @param {Uint8Array} bytes the IFC file @param {any} place @param {() => void} again what the button after a refused login does
     * @returns {Promise<{image: HTMLImageElement, bounds: number[][], said: string, laid: {points: number[], triangles: number[], uv: Float32Array}}|null>}
     */
    async function read(bytes, place, again) {
      const ground = await groundOf(bytes, place);
      if (!ground) { overlays.toast.show(t('model.site.photo.none'), { kind: 'warn' }); return null; }
      if (!(await choice.ensure(PRESET))) return null;
      const preset = await orthophotos.get(PRESET);
      const busy = overlays.toast.show(t('ortho.se.loading'), { kind: 'info', timeout: 0 });
      try {
        const got = await cog.load(degreesOf(ground.box), { grid: 3006, width: cog.MAX_SIDE, height: cog.MAX_SIDE, login: () => choice.askLogin(preset) });
        if (got.needsKey) return null;
        const image = new Image();
        try { image.src = got.url; await image.decode(); } finally { cog.release(got); }
        return { image, bounds: got.bounds, laid: { points: ground.points, triangles: ground.triangles, uv: uvOf(ground.tm, got.bounds) },
          said: t('model.site.photo.shown', { attribution: got.attribution, resolution: i18n.formatNumber(got.resolution, { maximumFractionDigits: 2 }) }) };
      } catch (err) { D.log('terrain-photo', err); tell(err, again); return null; } finally { if (busy) busy.remove(); }
    }
    /**
     * Where the image lies in the model's own plan, as set_surface_texture's extent: its lower left corner, its size and how its lower
     * edge is turned. The grid the image is north-up in and the model's plan differ by one turn, scale and move over a terrain.
     * @param {{toTM: (x: number, y: number) => number[]}} place @param {number[]} near a point of the terrain in the model @param {number[][]} bounds as uvOf's
     */
    function extentOf(place, near, bounds) {
      const [w, n] = geo.wgs84ToSweref(bounds[0][1], bounds[0][0]); const [e, s] = geo.wgs84ToSweref(bounds[1][1], bounds[1][0]);
      const SPAN = 100; const o = place.toTM(near[0], near[1]);
      const ax = place.toTM(near[0] + SPAN, near[1]).map((v, i) => (v - o[i]) / SPAN); const ay = place.toTM(near[0], near[1] + SPAN).map((v, i) => (v - o[i]) / SPAN);
      const det = ax[0] * ay[1] - ax[1] * ay[0];
      const back = (de, dn) => [(de * ay[1] - dn * ay[0]) / det, (ax[0] * dn - ax[1] * de) / det];
      const mm = (v) => Math.round(v * 1000) / 1000;
      const corner = back(w - o[0], s - o[1]); const right = back(e - w, 0); const up = back(0, n - s);
      const extent = /** @type {any} */ ({ origin: [mm(near[0] + corner[0]), mm(near[1] + corner[1])], width: mm(Math.hypot(right[0], right[1])), height: mm(Math.hypot(up[0], up[1])) });
      const turned = Math.round(Math.atan2(right[1], right[0]) * 180 / Math.PI * 1e6) / 1e6;
      if (turned) extent.rotation = turned;
      return extent;
    }
    /** The picture's file name beside the IFC file: only letters, digits and hyphens, whatever the model is called. @param {string} name */
    const fileName = (name) => `ortofoto-${String(name || '').normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').toLowerCase().slice(0, 60) || 'modell'}.jpg`;
    /**
     * The picture read before as the model has one: a step per terrain, and the picture's file to keep beside the IFC file.
     * @param {Uint8Array} bytes the IFC file @param {any} place @param {{image: any, bounds: number[][]}} photo @param {string} name the model's
     * @returns {Promise<{steps: Array<{tool: string, args: any}>, name: string, blob: Blob|null}>}
     */
    async function saved(bytes, place, photo, name) {
      const { terrains } = await ifcStep.terrains(bytes); const file = fileName(name);
      const steps = terrains.filter((x) => x.triangles.length).map((x) => ({ tool: 'set_surface_texture', args: { id: x.id, image: file, extent: extentOf(place, x.points, photo.bounds), coordinates: null, repeat: null, remove: null } }));
      const canvas = document.createElement('canvas');
      canvas.width = photo.image.naturalWidth || photo.image.width; canvas.height = photo.image.naturalHeight || photo.image.height;
      /** @type {any} */ (canvas.getContext('2d')).drawImage(photo.image, 0, 0);
      return { steps, name: file, blob: await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92)) };
    }
    /** The image read before laid on the terrains as they are now. @param {Uint8Array} bytes @param {any} place @param {number[][]} bounds */
    async function relay(bytes, place, bounds) {
      const ground = await groundOf(bytes, place);
      return ground ? { points: ground.points, triangles: ground.triangles, uv: uvOf(ground.tm, bounds) } : null;
    }
    return { offered, groundOf, degreesOf, uvOf, extentOf, fileName, saved, read, relay };
  });
})();
