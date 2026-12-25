// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A view of a model in a link (P-431; the link itself: data/deep-link): the camera, the section, the linked files hidden, the filter
 * or the elements shown alone, the colouring, the picture's choices, the sun and the storeys apart, as a short text after `view=`.
 * Nothing of the model is in it but the names the filter has and the GlobalIds of the elements shown alone. What comes in is read
 * value by value, and whatever is not a number, a known name or a GlobalId is left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/view-link', ['platform/text'], (text) => {
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/;
    /** The most elements shown alone a link names: a longer address is cut by mail programs, and does not fit in a QR code. */
    const MOST = 60;
    const LONGEST = 6000;
    const LOOKS = ['contours', 'shade', 'caps'];
    const FILTER = ['typ', 'vaning', 'search', 'system', 'party', 'status'];
    const round = (v, d) => Math.round(Number(v) * 10 ** d) / 10 ** d;
    const flat = (p, d) => [p.x, p.y, p.z].map((v) => round(v, d));
    const numbers = (list, n) => Array.isArray(list) && list.length === n && list.every((v) => typeof v === 'number' && Number.isFinite(v));
    const xyz = (l, at = 0) => ({ x: l[at], y: l[at + 1], z: l[at + 2] });
    const guids = (list) => (Array.isArray(list) ? list : []).filter((g) => typeof g === 'string' && GUID.test(g)).slice(0, MOST);
    const words = (v, most = 120) => (typeof v === 'string' ? v.slice(0, most) : '');

    /**
     * @param {{viewpoint: any, hidden?: number[], colorBy?: string, looks?: any, sun?: any, apart?: number, filter?: any, only?: string[], away?: string[]}} v a view as
     *   ui/bearbeta/model-scene keeps it, but `hidden` are the files' slots; `only` the GlobalIds of the elements shown alone, `away` of those hidden
     * @returns {string}
     */
    function encode(v) {
      /** @type {any} */ const out = {}; const p = v.viewpoint || {}; const c = p.perspective_camera || p.orthogonal_camera;
      if (c) out.c = [...flat(c.camera_view_point, 3), ...flat(c.camera_direction, 5), p.perspective_camera ? round(c.field_of_view, 1) : -round(c.view_to_world_scale, 3)];
      if (Array.isArray(p.clipping_planes) && p.clipping_planes.length) out.s = p.clipping_planes.map((x) => [...flat(x.location, 3), ...flat(x.direction, 5)]);
      if (v.hidden && v.hidden.length) out.h = v.hidden;
      if (v.colorBy && v.colorBy !== 'issues') out.b = v.colorBy;
      if (v.looks) out.l = LOOKS.map((k) => (v.looks[k] ? 1 : 0)).join('');
      if (v.sun) out.u = [v.sun.day, v.sun.minutes];
      if (v.apart) out.a = v.apart;
      const f = {}; for (const k of FILTER) if (v.filter && v.filter[k]) f[k] = String(v.filter[k]);
      if (Object.keys(f).length) { if (v.filter.ghost) f.ghost = 1; out.f = f; }
      if (v.only && v.only.length) out.i = v.only.filter((g) => GUID.test(g)).slice(0, MOST);
      if (v.away && v.away.length) out.x = v.away.filter((g) => GUID.test(g)).slice(0, MOST);
      return text.base64Of(new TextEncoder().encode(JSON.stringify(out))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    /** What a view kept by name hides, for its link; many when a link cannot hold it. @param {any} v */
    function ofKept(v) {
      const vis = v.visibility || {}; const list = (Array.isArray(vis.exceptions) ? vis.exceptions : []).map((/** @type {any} */ x) => String((x && x.ifc_guid) || '')).filter((/** @type {string} */ g) => GUID.test(g));
      return { only: vis.default_visibility === false ? list : [], away: vis.default_visibility === false ? [] : list, many: list.length > MOST };
    }

    /** The view a link's text says, or null for no view. @param {string} s @returns {any|null} as encode takes it */
    function decode(s) {
      if (!s || s.length > LONGEST || !/^[\w-]+$/.test(s)) return null;
      let v;
      try { v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); } catch (_e) { return null; }
      if (!v || typeof v !== 'object' || !numbers(v.c, 7) || !v.c[6] || !Math.hypot(v.c[3], v.c[4], v.c[5])) return null;
      const camera = { camera_view_point: xyz(v.c), camera_direction: xyz(v.c, 3) };
      /** @type {any} */ const viewpoint = v.c[6] > 0 ? { perspective_camera: Object.assign(camera, { field_of_view: v.c[6] }) } : { orthogonal_camera: Object.assign(camera, { view_to_world_scale: -v.c[6] }) };
      const planes = (Array.isArray(v.s) ? v.s : []).filter((x) => numbers(x, 6)).slice(0, 12);
      if (planes.length) viewpoint.clipping_planes = planes.map((x) => ({ location: xyz(x), direction: xyz(x, 3) }));
      const filter = {}; const f = v.f && typeof v.f === 'object' ? v.f : {};
      for (const k of FILTER) if (words(f[k])) filter[k] = words(f[k]);
      return { viewpoint, hidden: (Array.isArray(v.h) ? v.h : []).filter((n) => Number.isInteger(n) && n >= 0).slice(0, 50), colorBy: words(v.b, 240), filter: Object.assign(filter, f.ghost ? { ghost: true } : {}),
        looks: /^[01]{3}$/.test(v.l) ? Object.fromEntries(LOOKS.map((k, i) => [k, v.l[i] === '1'])) : null,
        sun: Array.isArray(v.u) && /^\d{4}-\d{2}-\d{2}$/.test(v.u[0]) && v.u[1] >= 0 && v.u[1] < 1440 ? { day: v.u[0], minutes: Number(v.u[1]) } : null,
        apart: Math.max(0, Math.min(10, Number(v.a) || 0)), only: guids(v.i), away: guids(v.x) };
    }
    return { MOST, encode, decode, ofKept };
  });
})();
