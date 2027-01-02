// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lägenhet från annan fil (P-3340, core 1.179.0's append_flat), one of ui/bearbeta/build-tools' tools: a flat of another IFC model of
 * the workspace, its zone or its rooms when the file has no zones, is fetched whole into the storey shown. Its outline is drawn where it
 * lies in its own file until the pointer is over the drawing, and then there; a press lays it, and a button at the same place as in the
 * file. data/flat-source reads the file, once; what stands here already and what was left out the core says in the change set's notes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/flat-in-tool', ['ui/base', 'ui/basic', 'data/flat-copy'], (base, basic, flats) => {
    const { h, t, i18n } = base;
    /** The corner of the rooms' box that goes where one presses: which of its four sides' values. */
    const CORNERS = /** @type {Record<string, number[]>} */ ({ sw: [0, 1], se: [2, 1], ne: [2, 3], nw: [0, 3] });
    /** The most rooms listed one by one. */ const MOST = 100;
    const turned = (/** @type {number[]} */ p, /** @type {number} */ angle) => { const [c, s] = [Math.cos(angle), Math.sin(angle)]; return [c * p[0] - s * p[1], s * p[0] + c * p[1]]; };

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { library: '', zone: '', storey: '', rooms: /** @type {string[]} */ ([]), rotation: 0, corner: 'sw', name: '' };
      let files = /** @type {Array<{id: string, name: string}>|null} */ (null); let known = -1;
      /** The file chosen as it is read. @type {{of: string, src: any, error: string}} */ let held = { of: '', src: null, error: '' };
      const source = () => D.require('data/flat-source'); const words = (/** @type {any} */ err) => D.require('ai/core-words').wordsOf(String((err && err.message) || err));

      async function load() {
        try { files = await D.ensure(['ai'], () => D.require('data/type-library').models(kit.options.datasetId ? kit.options.datasetId() || undefined : undefined)); } catch (err) { D.log('flat-in', err); files = []; }
        if (!(files || []).some((x) => x.id === st.library)) st.library = (files || []).length ? /** @type {any[]} */ (files)[0].id : ''; await read();
      }
      async function read() {
        const mine = held = { of: st.library, src: null, error: '' }; kit.render(); if (!st.library) return;
        try { mine.src = await source().prepare(st.library); } catch (err) { D.log('flat-in', err); mine.error = t('flatin.err.read'); }
        if (held !== mine) return; const src = mine.src;
        if (src) { if (!src.zones.some((/** @type {any} */ z) => z.guid === st.zone)) st.zone = src.zones.length ? src.zones[0].guid : ''; st.rooms = st.rooms.filter((g) => src.rooms.has(g)); const on = storeys(); if (!on.includes(st.storey)) st.storey = on[0] || ''; }
        if (s.tool === 'flatin') kit.render();
      }
      const src = () => (held.of === st.library ? held.src : null);
      const storeys = () => (src() ? Array.from(new Set([...src().rooms.values()].filter((r) => r.ring).map((r) => r.storey))) : []);
      const given = () => (st.zone ? [st.zone] : st.rooms);
      /** What is chosen: its rooms with their outlines and the box of them in their storey, or why it cannot be fetched; null while nothing is. @returns {{rooms: any[], box: number[]|null, error: string}|null} */
      function chosen() {
        if (!src() || !given().length) return null;
        try {
          const rooms = source().resolve(st.library, given()).rooms.filter((/** @type {any} */ r) => r.ring && r.frame); const pts = rooms.flatMap((/** @type {any} */ r) => r.ring);
          return { rooms, box: pts.length ? [0, 1].map((k) => Math.min(...pts.map((/** @type {number[]} */ p) => p[k]))).concat([0, 1].map((k) => Math.max(...pts.map((/** @type {number[]} */ p) => p[k])))) : null, error: pts.length ? '' : t('flatin.err.outline') };
        } catch (err) { return { rooms: [], box: null, error: words(err) }; }
      }
      const areaOf = (/** @type {any[]} */ rooms) => rooms.reduce((sum, r) => sum + Math.abs(r.ring.reduce((/** @type {number} */ a, /** @type {number[]} */ p, /** @type {number} */ i) => { const q = r.ring[(i + 1) % r.ring.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, 0);
      const fmt = (/** @type {number} */ v) => i18n.formatNumber(Math.round(v * 10) / 10);

      /** Fetches the flat. @param {number[]|null} q the place, null for the same as in its file */
      function lay(q) {
        const got = chosen(); if (!got) { s.error = t(held.error ? 'flatin.err.read' : files && !files.length ? 'flatin.none' : src() ? 'flatin.err.choose' : 'flatin.reading'); return; }
        if (got.error) { s.error = got.error; return; } if (!kit.storey()) { s.error = t('flat.err.nostorey'); return; }
        const box = /** @type {number[]} */ (got.box); const anchor = CORNERS[st.corner].map((i) => Math.round(box[i] * 1e6) / 1e6); const name = st.name.trim() || null;
        // The core's own anchor is the corner down to the left, as it measures the rooms itself.
        if (!kit.add('append_flat', { library: st.library, rooms: given(), storey: kit.storeyArg(), at: q ? [q[0], q[1]] : null, anchor: st.corner === 'sw' ? null : anchor, rotation: st.rotation || null, name })) return;
        if (q) s.drawn.push(q); st.name = ''; D.require('ui/overlays').toast.show(t('flatin.added'), { kind: 'ok' });
      }
      /** The rooms' outlines where the flat comes to lie, in the storey's plane. */
      function sketch() {
        const got = chosen(); const here = kit.storey(); if (!got || !got.box || !here) return [];
        const box = got.box; const a = CORNERS[st.corner].map((i) => box[i]); const turn = (st.rotation || 0) * Math.PI / 180; const q = s.hover ? s.hover.slice(0, 2) : null;
        const place = (/** @type {any} */ r) => (/** @type {number[]} */ p) => {
          const d = turned([p[0] - a[0], p[1] - a[1]], turn); if (q) return [q[0] + d[0], q[1] + d[1]];
          const w = turned([a[0] + d[0], a[1] + d[1]], r.frame.angle); return kit.fromModel([r.frame.origin[0] + w[0], r.frame.origin[1] + w[1], 0]).slice(0, 2);
        };
        return got.rooms.map((r, i) => { const pts = r.ring.map(place(r)); return { pts: pts.concat([pts[0]]), ...(i ? {} : { at: place(r)(flats.middle(r.ring)), label: `${fmt(areaOf(got.rooms))} m²` }) }; });
      }

      const attr = (/** @type {string} */ key, /** @type {any} */ more) => Object.assign({ title: t(`flatin.${key}.tip`), 'data-model-tools-build': 'flatin.' + key }, more || {});
      const line = (/** @type {string} */ key, /** @type {string} */ text, bad = false) => h('p', { class: bad ? 'dm-error dm-small' : 'dm-help dm-xs', 'data-model-tools-build': 'flatin.' + key, text });
      const roomName = (/** @type {any} */ r) => [r.name, r.called].filter(Boolean).join(' ') || t('flatin.unnamed');
      /** @returns {any[]} */
      function fields() {
        const n = (kit.options.datasets ? kit.options.datasets() || [] : []).length; if (n !== known) { known = n; void load(); }
        if (!files) return [line('busy', t('flatin.reading'))]; if (!files.length) return [line('none', t('flatin.none'))];
        const now = src(); const got = chosen(); const file = basic.select(t('model.edit.copyin.library'), files.map((x) => ({ value: x.id, label: x.name })), st.library, (/** @type {string} */ v) => { st.library = v; st.rooms = []; s.error = ''; void read(); }, Object.assign({ inline: '' }, attr('library')));
        if (!now) return [file, held.error ? line('failed', held.error, true) : line('busy', t('flatin.reading'))];
        if (!now.zones.length && !storeys().length) return [file, line('norooms', t('flatin.norooms'), true)];
        return [file, ...(now.zones.length ? [basic.select(t('flatin.zone'), now.zones.map((/** @type {any} */ z) => ({ value: z.guid, label: t('flatin.zone.row', { name: z.name || t('flat.name'), n: z.rooms.length, storey: Array.from(new Set(z.rooms.map((/** @type {string} */ g) => (now.rooms.get(g) || {}).storey).filter(Boolean))).join(', ') }) })), st.zone, (/** @type {string} */ v) => { st.zone = v; s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr('zone')))] : roomFields(now)),
          got && got.error ? line('wrong', got.error, true) : null,
          kit.num(t('flat.angle'), st.rotation, attr('rotation', { step: '90', signed: true }), (/** @type {number} */ v) => { st.rotation = v; kit.render(); }, 'signed'),
          basic.button({ label: t('flatin.same'), icon: 'log-in', size: 'sm', title: t('flatin.same.tip'), disabled: got && !got.error ? null : '', 'data-model-tools-build': 'flatin.same', onClick: () => { s.error = ''; lay(null); kit.render(); } })].filter(Boolean);
      }
      /** The rooms to choose among, a storey at a time, in a file without zones. @param {any} now */
      function roomFields(now) {
        const all = storeys(); const list = [...now.rooms.values()].filter((r) => r.ring && r.storey === st.storey);
        return [all.length > 1 ? basic.select(t('flatin.storey'), all.map((x) => ({ value: x, label: x || t('flatin.unnamed') })), st.storey, (/** @type {string} */ v) => { st.storey = v; st.rooms = []; s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr('storey'))) : null,
          ...list.slice(0, MOST).map((r) => { const el = /** @type {any} */ (h('dm-switch', { label: roomName(r), title: t('flatin.room.tip'), 'data-flatin-room': r.guid })); el.checked = st.rooms.includes(r.guid); el.addEventListener('change', () => { st.rooms = el.checked ? st.rooms.concat([r.guid]) : st.rooms.filter((g) => g !== r.guid); s.error = ''; kit.render(); }); return el; }),
          list.length > MOST ? line('many', t('flat.more', { n: list.length - MOST })) : null].filter(Boolean);
      }
      function more() {
        if (!src()) return [];
        return [basic.select(t('flat.corner'), Object.keys(CORNERS).map((v) => ({ value: v, label: t('flat.corner.' + v) })), st.corner, (/** @type {string} */ v) => { st.corner = v; kit.render(); }, Object.assign({ inline: '' }, attr('corner'))), kit.textField(t('flatin.name'), st, 'name', attr('name'))];
      }
      return { state: st, place: lay, sketch, fields, more, load, step: () => (files && !files.length ? 'flatin.none' : !src() ? 'flatin.reading' : 'flatin.pick'), choices: () => { const got = chosen(); return [got && got.rooms.length ? source().nameOf({ library: st.library, rooms: given() }) : '', st.rotation ? `${fmt(st.rotation)}°` : '']; } };
    }
    return { create };
  });
})();
