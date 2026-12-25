// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A library's types as pictures (F521 a), under Typer in Modellera: a grid with a small picture of each type and a live 3D view of
 * the one chosen, which can be turned. The shapes come from data/type-shapes (a type's RepresentationMaps, or a sample of its
 * layers). A browser allows only some sixteen WebGL contexts, so the pictures are drawn one after the other in one view off the
 * screen, which is then let go, and kept for the session per library version and GlobalId; the live view is the one other context.
 * Without WebGL the grid shows the types without pictures. A server's library whose types carry the server's picture (Dataregium's
 * `preview.gltf_url`, SA-362) is drawn from those, one glTF per type, without its file; a type without one is drawn from the file
 * as before, which is then fetched. Nothing else is fetched and the library is untouched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-gallery', ['ui/base', 'ui/icons', 'data/type-shapes', 'data/type-library', 'viz/model-draw', 'viz/theme'], (base, icons, typeShapes, typeLibrary, modelDraw, theme) => {
    const { h, t } = base;
    /** The size of a picture in CSS pixels, drawn at that size (4:3, as the grid's frames). */
    const THUMB = { width: 160, height: 120 };
    /** The pictures drawn this session, by the showcase's key and the type's GlobalId. */
    const thumbs = new Map();
    /** The direction a type is seen from: from the front left and above, as a 3D view opens. */
    const SEEN = [0.6, 0.5, 0.62];

    /**
     * The gallery. `onSelect(guid)` is called when a type is chosen in it.
     * @param {{onSelect: (guid: string) => void}} options
     */
    function create(options) {
      const grid = h('div', { class: 'dm-photos dm-type-gallery', role: 'listbox', 'aria-label': t('model.types.gallery') });
      const live = h('div', { class: 'dm-type-gallery-view', 'data-type-gallery-view': '' });
      const el = h('div', { class: 'dm-stack-sm', 'data-type-gallery': '' }, live, grid);
      const s = { library: '', types: /** @type {any[]} */ ([]), selected: '', show: /** @type {any} */ (null), seq: 0, glb: false };
      /** Whether a type is drawn from the server's picture of it rather than from the library's file. @param {string} guid */
      const fromServer = (guid) => s.glb && s.types.some((x) => x.guid === guid && x.preview);
      /** The key of the server's pictures of the library at its version. */
      const glbKey = () => `${s.library}|server-${typeLibrary.remoteVersion(s.library)}|glb`;
      /** The file's showcase, made when first needed (for a server's library with pictures: for a type without one). */
      async function fileShow() {
        if (!s.show) s.show = await typeShapes.showcase(s.library, theme.tokens().palette);
        return s.show;
      }
      /** @type {any} */ let view = null; let viewKey = '';
      let destroyed = false;

      /** The tile of a type: its picture when drawn, else the icon of a box; its name and class under it. @param {any} x */
      function tile(x) {
        const url = fromServer(x.guid) ? thumbs.get(`${glbKey()}|${x.guid}`) : s.show ? thumbs.get(`${s.show.key}|${x.guid}`) : null;
        const shaped = fromServer(x.guid) || !!(s.show && s.show.proxies.has(x.guid));
        const picture = url ? h('img', { src: url, alt: x.name || '', 'data-type-gallery-thumb': '' }) : icons.icon(shaped ? 'loader-circle' : 'box', 24);
        const item = h('button', { type: 'button', class: 'dm-photos-item', role: 'option', 'data-type-gallery-item': x.guid, 'aria-selected': x.guid === s.selected ? 'true' : 'false',
          'aria-current': x.guid === s.selected ? 'true' : null, 'data-tip': [x.name, x.ifcClass, x.description].filter(Boolean).join(' · ') },
        h('span', { class: 'dm-photos-thumb' }, picture),
        h('span', { class: 'dm-photos-caption' }, h('span', { class: 'dm-truncate', text: x.name || t('model.types.unnamed') }), h('span', { class: 'dm-list-sub dm-truncate', text: String(x.ifcClass || '').replace(/^Ifc/, '') })));
        item.addEventListener('click', () => { if (s.selected !== x.guid) { s.selected = x.guid; options.onSelect(x.guid); drawGrid(); void drawLive(); } });
        return item;
      }
      function drawGrid() {
        base.replace(grid, ...s.types.map(tile));
        grid.setAttribute('data-type-gallery-count', String(s.types.length));
      }

      /** The chosen type in the live view: the view is made once per showcase, then shows the one type and fits it. */
      async function drawLive() {
        const my = s.seq;
        if (s.selected && fromServer(s.selected)) return drawServer(my);
        if (s.glb && s.selected && !s.show) {
          try { await fileShow(); } catch (err) { D.log('type-gallery', err); }
          if (destroyed || my !== s.seq) return;
        }
        live.removeAttribute('data-type-gallery-glb');
        const proxy = s.show && s.selected ? s.show.proxies.get(s.selected) : undefined;
        if (proxy === undefined) {
          if (view) { view.destroy(); view = null; viewKey = ''; }
          base.replace(live, h('p', { class: 'dm-help dm-small', 'data-type-gallery-noshape': '', text: s.show ? t('model.types.gallery.noshape') : t('model.types.loading') }));
          return;
        }
        try {
          if (!view || viewKey !== s.show.key) {
            if (view) view.destroy();
            view = null;
            base.replace(live);
            const made = await modelDraw.render(live, { bytes: s.show.bytes, visible: [proxy] });
            if (destroyed || my !== s.seq) { made.destroy(); return; }
            view = made; viewKey = s.show.key;
          }
          view.setVisible([proxy]);
          view.fit([proxy], SEEN);
          live.setAttribute('data-type-gallery-shown', s.selected);
        } catch (err) {
          D.log('type-gallery', err);
          base.replace(live, h('p', { class: 'dm-help dm-small', 'data-type-gallery-error': '', text: String((err && err.message) || err) }));
        }
      }

      /** The chosen type from the server's picture of it (SA-362), in a view of its own. @param {number} my */
      async function drawServer(my) {
        const guid = s.selected;
        try {
          const bytes = await typeLibrary.previewOf(s.library, guid);
          if (destroyed || my !== s.seq) return;
          if (view) { view.destroy(); view = null; viewKey = ''; }
          if (!bytes) { base.replace(live, h('p', { class: 'dm-help dm-small', 'data-type-gallery-noshape': '', text: t('model.types.gallery.noshape') })); return; }
          base.replace(live);
          const made = await modelDraw.render(live, { gltf: bytes });
          if (destroyed || my !== s.seq) { made.destroy(); return; }
          view = made; viewKey = `${glbKey()}|${guid}`;
          made.fit(Array.from(made.meshes.byElement.keys()), SEEN);
          live.setAttribute('data-type-gallery-shown', guid);
          live.setAttribute('data-type-gallery-glb', '');
        } catch (err) {
          D.log('type-gallery', err);
          base.replace(live, h('p', { class: 'dm-help dm-small', 'data-type-gallery-error': '', text: String((err && err.message) || err) }));
        }
      }

      /** The pictures of the types with the server's picture not drawn yet, each in a view off the screen that is then let go. */
      async function drawServerThumbs(my) {
        const key = glbKey();
        let drawn = 0;
        for (const x of s.types.filter((y) => y.preview)) {
          if (destroyed || my !== s.seq) return drawn;
          if (thumbs.has(`${key}|${x.guid}`)) { drawn++; continue; }
          const host = h('div', { class: 'dm-sr-only', style: `top:0;width:${THUMB.width}px;height:${THUMB.height}px` });
          let hd = null;
          try {
            const bytes = await typeLibrary.previewOf(s.library, x.guid);
            if (!bytes || destroyed || my !== s.seq) continue;
            document.body.appendChild(host);
            hd = await modelDraw.render(host, { gltf: bytes }, { preserve: true, width: THUMB.width, height: THUMB.height, pixelRatio: 1 });
            hd.fit(Array.from(hd.meshes.byElement.keys()), SEEN);
            thumbs.set(`${key}|${x.guid}`, hd.png());
            drawn++;
            const img = grid.querySelector(`[data-type-gallery-item="${x.guid}"] .dm-photos-thumb`);
            if (img) base.replace(img, h('img', { src: thumbs.get(`${key}|${x.guid}`), alt: '', 'data-type-gallery-thumb': '' }));
          } catch (err) {
            D.log('type-gallery', err);
            grid.setAttribute('data-type-gallery-error', '');
          } finally {
            if (hd) { hd.destroy(); try { hd.renderer.forceContextLoss(); } catch (_e) { /* the context is gone already */ } }
            host.remove();
          }
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        return drawn;
      }

      /** The pictures of the showcase's types not drawn yet, one after the other in one view off the screen. */
      async function drawThumbs() {
        const my = s.seq;
        let fromGlb = 0;
        if (s.glb) {
          fromGlb = await drawServerThumbs(my);
          if (destroyed || my !== s.seq) return;
          if (s.types.every((x) => x.preview)) { grid.setAttribute('data-type-gallery-drawn', String(fromGlb)); return; }
          try { await fileShow(); } catch (err) { D.log('type-gallery', err); }
          if (destroyed || my !== s.seq || !s.show) return;
        }
        const show = s.show;
        const todo = Array.from(show.proxies).filter(([guid]) => !fromServer(guid) && !thumbs.has(`${show.key}|${guid}`));
        if (!todo.length) { if (s.glb) grid.setAttribute('data-type-gallery-drawn', String(fromGlb)); return; }
        const host = h('div', { class: 'dm-sr-only', style: `top:0;width:${THUMB.width}px;height:${THUMB.height}px` });
        document.body.appendChild(host);
        let hd = null;
        try {
          hd = await modelDraw.render(host, { bytes: show.bytes }, { preserve: true, width: THUMB.width, height: THUMB.height, pixelRatio: 1 });
          for (const [guid, proxy] of todo) {
            if (destroyed || my !== s.seq) return;
            hd.setVisible([proxy]);
            hd.fit([proxy], SEEN);
            thumbs.set(`${show.key}|${guid}`, hd.png());
            const img = grid.querySelector(`[data-type-gallery-item="${guid}"] .dm-photos-thumb`);
            if (img) base.replace(img, h('img', { src: thumbs.get(`${show.key}|${guid}`), alt: '', 'data-type-gallery-thumb': '' }));
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
          grid.setAttribute('data-type-gallery-drawn', String(fromGlb + todo.length));
        } catch (err) {
          D.log('type-gallery', err);
          grid.setAttribute('data-type-gallery-error', '');
        } finally {
          if (hd) { hd.destroy(); try { hd.renderer.forceContextLoss(); } catch (_e) { /* the context is gone already */ } }
          host.remove();
        }
      }

      /**
       * Shows a library's types (data/type-library typesOf), the one of `selected` chosen.
       * @param {string} library the library's dataset @param {any[]} types @param {string} selected
       */
      async function show(library, types, selected) {
        const my = ++s.seq;
        s.library = library; s.types = types || []; s.selected = selected || '';
        if (!s.show || !s.show.key.startsWith(library + '|')) s.show = null;
        drawGrid();
        if (!library || !s.types.length) { base.replace(live); return; }
        // A server's library whose types carry the server's pictures needs its file only for a type without one.
        s.glb = typeLibrary.isRemote(library) && s.types.some((x) => x.preview);
        if (!s.glb) {
          try {
            const made = await typeShapes.showcase(library, theme.tokens().palette);
            if (destroyed || my !== s.seq) return;
            s.show = made;
          } catch (err) {
            D.log('type-gallery', err);
            s.show = null;
          }
        }
        drawGrid();
        await drawLive();
        if ((s.show || s.glb) && my === s.seq) await drawThumbs();
      }
      function destroy() { destroyed = true; s.seq++; if (view) { view.destroy(); view = null; } }
      return { el, show, destroy, state: s };
    }

    return { create, THUMB };
  });
})();
