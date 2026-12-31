// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan in 3D (F148 a, PLAN 19): the plan map's other view, drawn with three.js (loaded on first use through
 * viz/model-draw). Each use and property area stands as a translucent volume from the ground to its highest allowed height, read
 * from its provision (Högsta nockhöjd, totalhöjd or byggnadshöjd in metres); an area without such a height lies flat on the ground
 * in its colour, a use in Boverket's colour and a property area as a thin film, so that it can still be chosen. A height over the
 * zero plane (+45,0) needs the ground's own height, which this step does not have: the ground is flat at z = 0, and such areas lie
 * flat and are counted (`info.absolute`) until the terrain is read. A provision with a lower and an upper edge (underkant, överkant:
 * a street under housing, a tunnel) then stands between its heights, also under the ground, where it is drawn through it (P-321); one
 * with a lower edge only, or an upper edge under the ground, is a flat area at that height, since the plan sets no other side.
 *
 * The scene has Z up, X east and Y north in metres around the plan's middle, from a local Web Mercator (the scale of the middle's
 * latitude), so that a background map in Web Mercator lies on the ground as one picture: it is drawn by the plan map's own layers
 * (viz/ol.basemap, the same consent and addresses, asked with CORS) on a small OpenLayers map off screen, and laid as the ground's
 * texture; a service without CORS gives a plain ground instead. Sweden's orthophoto read for the view comes through `o.image`,
 * and the other datasets shown over the plan map through `o.groundLayers`, drawn on the same picture above the background map
 * (on the plain ground's colour when there is none).
 * (ui/viz/basemap-choice drawView). No Worker, no WebGL layer of OpenLayers and no lookup of a code are made.
 *
 * The plan view talks to the handle: the areas chosen (`highlight`), the layers shown (`setHidden`), `fit`, `viewBox` (the part
 * of the ground in view, for the plan map when the person goes back), and `adapter`, the callbacks of dm-view-bar. After Markera
 * med rektangel (`boxMode`) the next drag draws a rectangle on the canvas instead of turning the view, and every area that shows and
 * meets it is chosen (`onBox`), as on the plan map.
 *
 * Measuring in 3D (PLAN 30 a, M3): while `measuring` is set a click gives the point under it (`pointAt`: on the ground, a volume
 * or a building, in the scene's metres and in degrees) to it instead of choosing an area, and `setMarks` draws what is measured
 * over everything. A click near a corner or an edge of the volume or building under it, or of a building when the ground is under it,
 * is drawn to it (`snapOf`, PLAN 9 b; within SNAP_PX on the canvas, corners first; Alt measures where the click is). Once the terrain is read, `heightsAt` asks the terrain model for heights at points (the same source as the
 * ground, at the points themselves), `allowedAt` gives the highest heights the plan allows at a point, and `base` the height of
 * the scene's zero.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-3d', ['viz/model-draw', 'viz/ol', 'viz/theme', 'data/geo', 'data/plan', 'data/plan-geometry', 'data/no-plan-heights', 'data/plan-xplan'], (modelDraw, olMod, theme, geo, plan, pg, noHeights, xplan) => {
    const R = 6378137;
    /** The ground's picture: at most this many pixels a side, and never finer than this many metres a pixel. */
    const GROUND_PX = 2048;
    const GROUND_RES = 0.25;
    /** The grid of the terrain model's heights over the ground, points a side (at most api/heights' 5000 in all). */
    const TERRAIN_N = 48;
    /** How near on the canvas, in CSS pixels, a measuring click is drawn to a corner or an edge (PLAN 9 b). */
    const SNAP_PX = 10;
    /** The opacity of a volume, of a chosen one, and of a property area's film on the ground. */
    const VOLUME_OPACITY = 0.5;
    const PICKED_OPACITY = 0.78;
    const FILM_OPACITY = 0.14;
    /** A use lying flat on a background map: as the plan map draws it over one (viz/ol-plan, B-124). */
    const LAID_OPACITY = 0.6;
    const TURN = Math.PI / 12;

    const known = (v) => v !== null && v !== undefined && v !== '';
    const num = (v) => { if (!known(v) || !String(v).trim()) return null; const n = Number(String(v).trim().replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
    /** Words of a provision that limit something else than the highest height of a building above the ground. */
    const NOT_UPPER = /lägsta|minsta|takvinkel|lutning|våning|fri höjd|frihöjd|markens höjd|marknivå|schakt|fyllning/;
    /**
     * The highest height a provision allows: `height` in metres above the ground (Högsta nockhöjd är 12 meter), or `absolute`
     * when it is a height over the zero plane (+45,0, över nollplanet, or the top of a 3D provision), or neither.
     * @param {any} row a row of a detailed plan @returns {{height: number|null, absolute: number|null}}
     */
    function heightOf(row) {
      const none = { height: null, absolute: null };
      if (!row) return none;
      if (noHeights.isHeight(row)) { const n = noHeights.ofRow(row); return n ? noHeights.top([n]) : none; }
      if (xplan.isHeight(row)) return xplan.heightOf(row);
      const text = [row.formulering, row.kategori, row.underkategori].filter(Boolean).join(' ').toLowerCase();
      if (!/höjd/.test(text) || NOT_UPPER.test(text) || /min/i.test(String(row.vardetyp || ''))) return none;
      const values = String(known(row.varde) ? row.varde : '').split(';').map(num).filter((v) => v !== null);
      if (!values.length) { const m = text.match(/([+-]?\s?\d+(?:[.,]\d+)?)\s*(?:m\b|meter)/); if (m) values.push(num(m[1])); }
      const unitOk = !known(row.enhet) || /^(m|meter)$/i.test(String(row.enhet).trim());
      const absolute = /nollplan|över havet|\+\s?\d/.test(text);
      if (!values.length || !unitOk) return known(row.overkant) && num(row.overkant) !== null ? { height: null, absolute: num(row.overkant) } : none;
      const v = Math.max(...values);
      if (absolute) return { height: null, absolute: v };
      return v > 0 && v < 1000 ? { height: v, absolute: null } : none;
    }

    /** The colours of a building checked against the plan: neutral, and red where a check failed (data colours, as the plan's). */
    const BUILDING_OK = '#9e9e9e';
    const BUILDING_FAILED = '#d32f2f';
    /** The terrain read for a plan in its 3D view, by the plan's key, while the app runs. */
    const grounds = new Map();
    /**
     * The absolute ground height (RH 2000) at a point in degrees from the terrain a plan's 3D view read, or null when it has read
     * none (it is never fetched for this). @param {string} key @returns {((lon: number, lat: number) => number|null)|null}
     */
    function groundOf(key) {
      return grounds.get(key) || null;
    }
    /**
     * Keep a terrain read elsewhere for a plan, so that a building checked against the plan stands on it (data/plan-site reads the
     * ground at a model's place in its 3D view). @param {string} key @param {(lon: number, lat: number) => number|null} at
     */
    function keepGround(key, at) { if (key && typeof at === 'function') grounds.set(key, at); }
    /** Web Mercator in metres of a point in degrees. @param {number[]} p [lon, lat] */
    const merc = (p) => [R * p[0] * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + (p[1] * Math.PI / 180) / 2))];
    /**
     * The scene's local grid around a middle in degrees: metres east and north from it, at the scale of its latitude.
     * @param {number[]} mid [lon, lat]
     */
    function localGrid(mid) {
      const c = merc(mid); const k = Math.cos(mid[1] * Math.PI / 180);
      return {
        k, centre: c,
        toLocal: (p) => { const m = merc(p); return [(m[0] - c[0]) * k, (m[1] - c[1]) * k]; },
        toMerc: (x, y) => [c[0] + x / k, c[1] + y / k],
        toLonLat: (x, y) => { const mx = c[0] + x / k; const my = c[1] + y / k; return [mx / R * 180 / Math.PI, (2 * Math.atan(Math.exp(my / R)) - Math.PI / 2) * 180 / Math.PI]; },
      };
    }
    /** The middle in degrees of the rows' geometries, or null when none has a place. */
    function middleOf(rows) {
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      const walk = (c) => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else for (const x of c) walk(x); };
      for (const r of rows || []) {
        const g = geo.parseGeometry(r.geometri);
        if (!g) continue;
        for (const part of g.type === 'GeometryCollection' ? g.geometries || [] : [g]) if (part && part.coordinates) walk(part.coordinates);
      }
      return Number.isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : null;
    }

    /**
     * The plan's areas as the 3D view draws them, in a grid `project([lon, lat])` gives: each use and property area with its
     * height (heightOf), its colour (a use's own; a property area's is the use it regulates or lies in) and its rings; the plan
     * area and administrative areas are not drawn. A use with Norwegian regulated heights in it stands to the highest one
     * (data/no-plan-heights). Pure: the tests read it without WebGL.
     * @param {any[]} rows @param {(p: number[]) => number[]} project @param {(row: any) => any} [entryOf]
     * `absolute` is the highest height over the zero plane, or a vertically delimited provision's upper edge, and `lower` its lower edge.
     * @returns {Array<{row: any, kind: string, rings: number[][][], height: number|null, absolute: number|null, lower: number|null, color: string|null, pattern: string}>}
     */
    function volumesOf(rows, project, entryOf) {
      const { areas, lines } = pg.featuresOf(rows, project, entryOf);
      const uses = areas.filter((a) => a.kind === 'use');
      const inUses = noHeights.inUses(lines, uses);
      const byId = new Map((rows || []).map((r) => [String(r.objektid || '').toLowerCase(), r]));
      const useColour = (a) => {
        const ids = pg.factsOf(a.row).reglerarAnvandningsbestammelse;
        for (const id of Array.isArray(ids) ? ids : []) { const u = byId.get(String(id).toLowerCase()); if (u && u.objekttyp === 'anvandning') return plan.fillOf(u); }
        const p = pg.pole(a.rings, 1);
        const u = uses.find((x) => pg.inPolygon(p[0], p[1], x.rings));
        return u ? plan.fillOf(u.row) : null;
      };
      const out = [];
      for (const a of areas) {
        if (a.kind === 'plan' || a.row.objekttyp === 'administrativ') continue;
        const within = inUses.get(a);
        const hgt = within ? noHeights.top(within) : heightOf(a.row);
        out.push({ row: a.row, kind: a.kind, rings: a.rings, height: hgt.height, absolute: hgt.height === null && hgt.absolute === null ? num(a.row.overkant) : hgt.absolute, lower: num(a.row.underkant), color: a.kind === 'use' ? plan.fillOf(a.row) : useColour(a), pattern: a.symbol || '' });
      }
      return out;
    }

    /**
     * Draw a detailed plan in 3D in an element.
     * @param {HTMLElement} el
     * @param {{rows: any[], layers?: any[], hidden?: Set<string>, entryOf?: (row: any) => any, basemap?: any, tileFactory?: Function,
     *   image?: (ground: any) => Promise<any>, onPick?: (rows: any[], opts: {toggle?: boolean}) => void, box?: number[]|null,
     *   onBox?: (rows: any[], add: boolean) => void, boxMode?: () => boolean, groundLayers?: (ol: any, proj: any) => Promise<any[]>,
     *   label?: string, building?: {ring: number[][], height: number, failed: boolean, load?: (toLocal: (p: number[]) => number[]) => Promise<Float32Array|null>}|null,
     *   buildings?: any[], groundKey?: string, from?: {eye: number[], target: number[]}|null}} o `box` [west, south,
     *   east, north] in degrees, the part of the plan map in view (the same extent); `image` lays a picture read for the ground's view
     *   (Sweden's orthophoto); `building` a building checked against the plan (data/plan-check: its footprint in degrees and its
     *   height), drawn as its footprint raised to its height, neutral grey, red when a check failed, and with its own triangles once
     *   `load` gives them (the view's metres, heights above its lowest point; P4); `buildings` several such, each model checked
     *   against the plan (P4); `groundKey` names the plan
     *   whose terrain, once read, the check of a building may use (groundOf)
     */
    async function create(el, o) {
      const THREE = await modelDraw.ensureThree();
      const controlsLib = await D.assets.importGraph('three');
      const tk = theme.tokens();
      const mid = middleOf(o.rows) || [15, 62];
      const grid = localGrid(mid);
      const volumes = volumesOf(o.rows, grid.toLocal, o.entryOf);
      const keyByRow = new Map();
      for (const l of o.layers || []) for (const r of l.rows || []) keyByRow.set(r, l.key);
      const info = { volumes: 0, flat: 0, absolute: 0, maxHeight: 0, ground: 'none', groundFilter: '', attribution: '', basemapDenied: false, basemapKey: '', basemapView: '' };

      let renderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch (_e) { throw new Error(D.t('model.err.webgl')); }
      const width = () => Math.max(1, el.clientWidth || 800);
      const height = () => Math.max(1, el.clientHeight || 500);
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
      renderer.setSize(width(), height());
      const canvas = renderer.domElement;
      canvas.classList.add('dm-model-canvas');
      canvas.tabIndex = 0;
      canvas.setAttribute('aria-label', o.label || '');
      el.classList.add('dm-plan-3d');
      el.appendChild(canvas);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(tk.background);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.0));
      const sun = new THREE.DirectionalLight(0xffffff, 1.4);
      sun.position.set(-0.6, -1, 2);
      scene.add(sun);
      const camera = new THREE.PerspectiveCamera(45, width() / height(), 0.5, 100000);
      camera.up.set(0, 0, 1);
      const controls = new controlsLib.OrbitControls(camera, canvas);
      controls.enableDamping = false;
      controls.zoomToCursor = true;
      controls.screenSpacePanning = false;
      controls.maxPolarAngle = Math.PI / 2 - 0.03;

      // ---- the areas ------------------------------------------------------------------------------------------------
      const colour = (c) => new THREE.Color().setStyle(c || tk.muted, THREE.SRGBColorSpace);
      // An area in the plan map's colour (viz/theme.mapColour): Boverket's on a light theme, darkened on a dark one, as in 2D (B-124).
      const areaColour = (c) => colour(c ? theme.mapColour(c) : c);
      const ink = tk.text;
      const withMap = !!(o.basemap && o.basemap.basemap && o.basemap.basemap !== 'none');
      // The background map as the plan map shows it: a street map darkened with the theme, toned down when chosen for the person.
      const mapFilter = withMap ? [o.basemap.basemap === 'osm' ? tk.planMapFilter : '', o.basemapTone ? tk.planMapTone : ''].filter((f) => f && f !== 'none').join(' ') : '';
      info.groundFilter = mapFilter;
      // The ground gets a picture for a background map or for other datasets shown over the plan; the flat areas then let it through.
      const laid = withMap || !!o.groundLayers;
      const shapeOf = (rings) => {
        const pts = (r) => r.slice(0, -1).map((p) => new THREE.Vector2(p[0], p[1]));
        const shape = new THREE.Shape(pts(rings[0]));
        for (const hole of rings.slice(1)) shape.holes.push(new THREE.Path(pts(hole)));
        return shape;
      };
      const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      /** @type {Array<{v: any, group: any, mesh: any, edges: any, mat: any, edgeMat: any, solid: boolean, below?: boolean}>} */
      const items = [];
      const byRow = new Map();
      const areaGroup = new THREE.Group();
      scene.add(areaGroup);
      volumes.forEach((v, i) => {
        for (const p of v.rings[0]) { box.x0 = Math.min(box.x0, p[0]); box.y0 = Math.min(box.y0, p[1]); box.x1 = Math.max(box.x1, p[0]); box.y1 = Math.max(box.y1, p[1]); }
        const solid = v.height !== null;
        // A use with heights of its own (a tunnel) can lie within another use: drawn over it, and never fighting with it, while flat.
        const film = v.kind !== 'use'; const over = film ? 3 : v.absolute !== null || v.lower !== null ? 2 : 1;
        const shape = shapeOf(v.rings);
        let geometry; let mat;
        if (solid) {
          geometry = new THREE.ExtrudeGeometry(shape, { depth: v.height, bevelEnabled: false });
          mat = new THREE.MeshLambertMaterial({ color: areaColour(v.color), transparent: true, opacity: VOLUME_OPACITY, depthWrite: false, side: THREE.DoubleSide });
          info.volumes++; info.maxHeight = Math.max(info.maxHeight, v.height);
        } else {
          geometry = new THREE.ShapeGeometry(shape);
          mat = new THREE.MeshBasicMaterial({ color: film ? colour(ink) : areaColour(v.color), transparent: film || laid, opacity: film ? FILM_OPACITY * (v.pattern ? 1.8 : 1) : LAID_OPACITY, depthWrite: !film, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -over, polygonOffsetUnits: -over });
          info.flat++;
          if (v.absolute !== null || v.lower !== null) info.absolute++;
        }
        const mesh = new THREE.Mesh(geometry, mat);
        // Flat areas a hair above the ground, a use under a property area's film.
        if (!solid) mesh.position.z = 0.01 + over / 100;
        mesh.userData.row = v.row;
        mesh.renderOrder = solid ? 2 : 1;
        const edgeMat = new THREE.LineBasicMaterial({ color: colour(ink), transparent: true, opacity: solid ? 0.7 : 0.45 });
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), edgeMat);
        edges.position.z = mesh.position.z + 0.01;
        edges.renderOrder = 3;
        const group = new THREE.Group();
        group.add(mesh, edges);
        areaGroup.add(group);
        const item = { v, group, mesh, edges, mat, edgeMat, solid, i };
        items.push(item);
        if (!byRow.has(v.row)) byRow.set(v.row, []);
        byRow.get(v.row).push(item);
      });
      // ---- the buildings checked against the plan (F169 d, P4): each footprint raised to its height, on the ground at its middle ----
      /** @type {Array<{group: any, mid: number[], span: number, height: number, local: number[][], from: any}>} */
      const buildings = [];
      const given = (Array.isArray(o.buildings) ? o.buildings : o.building ? [o.building] : []).filter((b) => b && Array.isArray(b.ring) && b.ring.length >= 4 && b.height > 0);
      for (const b of given) {
        const local = b.ring.map((p) => grid.toLocal(p));
        for (const p of local) { box.x0 = Math.min(box.x0, p[0]); box.y0 = Math.min(box.y0, p[1]); box.x1 = Math.max(box.x1, p[0]); box.y1 = Math.max(box.y1, p[1]); }
        const geometry = new THREE.ExtrudeGeometry(shapeOf([local]), { depth: b.height, bevelEnabled: false });
        const mat = new THREE.MeshLambertMaterial({ color: colour(b.failed ? BUILDING_FAILED : BUILDING_OK), transparent: true, opacity: 0.92, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.renderOrder = 4;
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), new THREE.LineBasicMaterial({ color: colour(ink) }));
        const group = new THREE.Group();
        group.add(mesh, edges);
        scene.add(group);
        const mid = local.slice(0, -1).reduce((m, p) => [m[0] + p[0], m[1] + p[1]], [0, 0]).map((v) => v / (local.length - 1));
        const span = local.reduce((m, p) => Math.max(m, Math.abs(p[0] - mid[0]), Math.abs(p[1] - mid[1])), 0);
        buildings.push({ group, mid, span, height: b.height, local, from: b });
        info.maxHeight = Math.max(info.maxHeight, b.height);
      }
      if (buildings.length) {
        el.setAttribute('data-plan-3d-building', given.some((b) => b.failed) ? 'fail' : 'ok');
        el.setAttribute('data-plan-3d-buildings', String(buildings.length));
      }
      if (!Number.isFinite(box.x0)) { box.x0 = -100; box.y0 = -100; box.x1 = 100; box.y1 = 100; }

      // ---- the ground --------------------------------------------------------------------------------------------------
      const side = Math.max(box.x1 - box.x0, box.y1 - box.y0, 100);
      const pad = Math.max(side * 0.25, 50);
      const gx0 = box.x0 - pad; const gy0 = box.y0 - pad; const gx1 = box.x1 + pad; const gy1 = box.y1 + pad;
      let groundGeom = new THREE.PlaneGeometry(gx1 - gx0, gy1 - gy0);
      const groundMat = new THREE.MeshBasicMaterial({ color: colour(tk.grid), side: THREE.DoubleSide });
      const ground = new THREE.Mesh(groundGeom, groundMat);
      ground.position.set((gx0 + gx1) / 2, (gy0 + gy1) / 2, 0);
      ground.renderOrder = 0;
      scene.add(ground);
      let texture = null;

      let destroyed = false; let scheduled = false;
      const draw = () => { if (!destroyed) renderer.render(scene, camera); };
      const schedule = () => { if (scheduled || destroyed) return; scheduled = true; requestAnimationFrame(() => { scheduled = false; draw(); }); };
      controls.addEventListener('change', schedule);

      // ---- the camera ------------------------------------------------------------------------------------------------
      /** Aim at a part of the ground (local metres) from the south, leaning, with the heights in it in view. */
      function frame(x0, y0, x1, y1, top) {
        const centre = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, top / 3);
        const aspect = width() / height();
        const half = Math.max((x1 - x0) / 2 / Math.max(aspect, 0.2), (y1 - y0) / 2, top / 2, 5);
        const dir = new THREE.Vector3(0.25, -0.85, 1.0).normalize();
        const distance = half / Math.tan((camera.fov * Math.PI / 180) / 2) * 1.15;
        stand(centre.clone().addScaledVector(dir, distance), centre);
      }
      /** The eye at a point, looking at another (local metres). */
      function stand(eye, centre) {
        const distance = eye.distanceTo(centre);
        camera.near = Math.max(distance / 2000, 0.1);
        camera.far = Math.max(distance * 20, (gx1 - gx0 + gy1 - gy0) * 4);
        camera.position.copy(eye);
        camera.updateProjectionMatrix();
        controls.target.copy(centre);
        controls.update();
        schedule();
      }
      /** Where the eye is and what it looks at, [east, north in degrees, metres up] each, for `from` of the next view of the plan. */
      function standpoint() {
        const out = (v) => { const p = grid.toLonLat(v.x, v.y); return [p[0], p[1], v.z]; };
        return { eye: out(camera.position), target: out(controls.target) };
      }
      /** Fit the view to the areas that show. */
      function fit() {
        const shown = items.filter((x) => x.group.visible);
        const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        let top = 0;
        for (const x of shown.length ? shown : items) { for (const p of x.v.rings[0]) { b.x0 = Math.min(b.x0, p[0]); b.y0 = Math.min(b.y0, p[1]); b.x1 = Math.max(b.x1, p[0]); b.y1 = Math.max(b.y1, p[1]); } if (x.solid) top = Math.max(top, x.v.height); }
        if (!Number.isFinite(b.x0)) Object.assign(b, box);
        frame(b.x0, b.y0, b.x1, b.y1, top);
      }
      /** The part of the ground in view, [west, south, east, north] in degrees (for the plan map's view when going back). */
      function viewBox() {
        const dist = camera.position.distanceTo(controls.target);
        const hh = dist * Math.tan((camera.fov * Math.PI / 180) / 2);
        const hw = hh * (width() / height());
        const t = controls.target;
        const sw = grid.toLonLat(t.x - hw, t.y - hh); const ne = grid.toLonLat(t.x + hw, t.y + hh);
        return [sw[0], sw[1], ne[0], ne[1]];
      }

      // ---- choosing ----------------------------------------------------------------------------------------------------
      const raycaster = new THREE.Raycaster();
      /** The row of the nearest area that shows under a point of the canvas (CSS pixels from its top left), or null. */
      function rowAt(x, y) {
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const hits = raycaster.intersectObjects(items.filter((it) => it.group.visible).map((it) => it.mesh), false);
        return hits.length ? hits[0].object.userData.row : null;
      }
      let downAt = null;
      /** The fingers on the view: two turn or zoom it, and lifting them chooses nothing and gives no point. */
      const fingers = new Set();
      const onDown = (ev) => { if (ev.isPrimary) fingers.clear(); fingers.add(ev.pointerId); downAt = fingers.size > 1 ? null : [ev.clientX, ev.clientY]; };
      const onCancel = (ev) => { fingers.delete(ev.pointerId); downAt = null; };
      /** A finger rolls some pixels where a mouse stands still. */
      const still = (ev) => !!downAt && Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) <= (ev.pointerType === 'touch' ? 10 : 4);
      const onUp = (ev) => {
        fingers.delete(ev.pointerId);
        if (!still(ev) || (o.menuTook && o.menuTook())) { downAt = null; return; }
        downAt = null;
        const r = canvas.getBoundingClientRect();
        if (measuring) { const pt = pointAt(ev.clientX - r.left, ev.clientY - r.top, { snap: !ev.altKey }); if (pt) measuring(pt, ev); return; }
        const row = rowAt(ev.clientX - r.left, ev.clientY - r.top);
        if (o.onPick && row) o.onPick([row], { toggle: !!(ev.shiftKey || ev.ctrlKey || ev.metaKey) });
      };
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      // Markera med rektangel: the drag draws a rectangle, and OrbitControls, which would turn the view, sits it out. The element's
      // capture comes before the canvas' own listeners, OrbitControls' among them.
      let drag = null;
      const local = (ev) => { const r = canvas.getBoundingClientRect(); return [Math.min(Math.max(ev.clientX - r.left, 0), width()), Math.min(Math.max(ev.clientY - r.top, 0), height())]; };
      const placeBox = () => {
        const [x0, y0] = drag.from; const [x1, y1] = drag.to;
        Object.assign(drag.el.style, { left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' });
      };
      const onBoxDown = (ev) => {
        // Two fingers never mark: the second one gives the rectangle up (F878 a).
        if (drag && ev.pointerType === 'touch' && ev.pointerId !== drag.pointer) { drag.el.remove(); drag = null; controls.enabled = true; downAt = null; ev.stopPropagation(); return; }
        if (!o.boxMode || !o.boxMode() || ev.button !== 0 || ev.target !== canvas) return;
        controls.enabled = false;
        const box = document.createElement('div');
        box.className = 'dm-plan-3d-dragbox';
        box.setAttribute('data-plan-3d-box', '');
        el.appendChild(box);
        drag = { pointer: ev.pointerId, from: local(ev), to: local(ev), el: box, add: !!(ev.shiftKey || ev.ctrlKey || ev.metaKey) };
        placeBox();
        downAt = null;
        ev.stopPropagation();
      };
      const onBoxMove = (ev) => { if (!drag) return; drag.to = local(ev); placeBox(); };
      const onBoxUp = (ev) => {
        if (!drag) return;
        const d = drag; drag = null;
        d.to = local(ev);
        d.el.remove();
        controls.enabled = true;
        downAt = null;
        ev.stopPropagation();
        if (Math.abs(d.to[0] - d.from[0]) < 4 && Math.abs(d.to[1] - d.from[1]) < 4) return;
        if (o.onBox) o.onBox(rowsIn([Math.min(d.from[0], d.to[0]), Math.min(d.from[1], d.to[1]), Math.max(d.from[0], d.to[0]), Math.max(d.from[1], d.to[1])]), d.add || !!ev.shiftKey);
      };
      el.addEventListener('pointerdown', onBoxDown, true);
      el.addEventListener('pointermove', onBoxMove, true);
      el.addEventListener('pointerup', onBoxUp, true);
      /**
       * The rows of the areas that show and meet a rectangle of the canvas [left, top, right, bottom] in CSS pixels: a corner of the
       * area, on the ground or at the top of its volume, inside it, or the area under its middle or a corner.
       */
      function rowsIn(rect) {
        const inside = (p) => p[0] >= rect[0] && p[0] <= rect[2] && p[1] >= rect[1] && p[1] <= rect[3];
        const v = new THREE.Vector3();
        const toScreen = (x, y, z) => { v.set(x, y, z).project(camera); return v.z > 1 ? null : [(v.x + 1) / 2 * width(), (1 - v.y) / 2 * height()]; };
        const found = new Set();
        for (const it of items) {
          if (!it.group.visible || found.has(it.v.row)) continue;
          const tops = (it.solid ? [0, it.v.height] : [0.05]).map((z) => z + it.group.position.z);
          if (it.v.rings.some((ring) => ring.some((pt) => tops.some((z) => { const s = toScreen(pt[0], pt[1], z); return s && inside(s); })))) found.add(it.v.row);
        }
        for (const p of [[(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2], [rect[0], rect[1]], [rect[2], rect[1]], [rect[0], rect[3]], [rect[2], rect[3]]]) {
          const row = rowAt(p[0], p[1]);
          if (row) found.add(row);
        }
        return Array.from(found);
      }
      /** The chosen areas: their edges in the error colour over everything, a volume more opaque. @param {any[]} rows */
      function highlight(rows) {
        const set = new Set(rows || []);
        for (const it of items) {
          const on = set.has(it.v.row);
          it.edgeMat.color.copy(colour(on ? tk.error : ink));
          it.edgeMat.opacity = on ? 1 : (it.solid ? 0.7 : 0.45);
          it.edgeMat.depthTest = !on && !it.below;
          it.edges.renderOrder = on ? 5 : 3;
          if (it.solid) it.mat.opacity = on ? PICKED_OPACITY : VOLUME_OPACITY;
        }
        el.setAttribute('data-plan-picked', String(set.size));
        schedule();
      }
      /** The layers shown: an area whose layer is hidden is not drawn and cannot be chosen. @param {Set<string>} hidden */
      function setHidden(hidden) {
        const h = new Set(hidden || []);
        for (const it of items) it.group.visible = !h.has(keyByRow.get(it.v.row) || '');
        schedule();
      }
      setHidden(o.hidden || new Set());
      /** Where a row's first area stands on the canvas (its middle at half its height), in CSS pixels; for the tests. */
      function screenOf(row) {
        const it = (byRow.get(row) || [])[0];
        if (!it) return null;
        const p = pg.pole(it.v.rings, 0.5);
        const v = new THREE.Vector3(p[0], p[1], it.solid ? it.v.height : 0.05).project(camera);
        return [(v.x + 1) / 2 * width(), (1 - v.y) / 2 * height()];
      }

      // ---- measuring (PLAN 30 a, M3) -----------------------------------------------------------------------------------
      /** @type {((pt: any, ev: any) => void)|null} */
      let measuring = null;
      const marks = new THREE.Group();
      marks.renderOrder = 7;
      scene.add(marks);
      /**
       * The point under a point of the canvas (CSS pixels): on the ground, a volume that shows or a building, nearest first; its
       * place in the scene's metres, in degrees, what it lies on and the area's row, drawn to a corner or an edge near it unless
       * `opts.snap` is false (`snap` says which). Null over nothing. @param {number} x @param {number} y @param {{snap?: boolean}} [opts]
       * @returns {{local: number[], ll: number[], on: string, row: any, snap: string|null}|null}
       */
      function pointAt(x, y, opts = {}) {
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const bodies = buildings.map((b) => b.group.children[0]);
        const hits = raycaster.intersectObjects([ground].concat(items.filter((it) => it.group.visible && it.solid).map((it) => it.mesh), bodies), false);
        if (!hits.length) return null;
        const hit = hits[0];
        let p = [hit.point.x, hit.point.y, hit.point.z];
        let on = hit.object === ground ? 'ground' : bodies.includes(hit.object) ? 'building' : 'volume';
        let snap = null;
        if (opts.snap !== false) {
          const near = snapOf((on === 'ground' ? bodies : [hit.object]).flatMap(edgesOf), { origin: raycaster.ray.origin.toArray(), dir: raycaster.ray.direction.toArray() }, screenAt, [x, y]);
          if (near) { p = near.point; snap = near.kind; if (on === 'ground') on = 'building'; }
        }
        return { local: p, ll: grid.toLonLat(p[0], p[1]), on, row: on === 'volume' ? hit.object.userData.row || null : null, snap };
      }
      /** A mesh's edges where its faces meet at an angle, in the scene's metres; read once per geometry. @param {any} mesh @returns {number[][][]} */
      function edgesOf(mesh) {
        const g = mesh.geometry;
        if (!g.userData.snapEdges) { const e = new THREE.EdgesGeometry(g, 20); g.userData.snapEdges = Array.from(e.attributes.position.array); e.dispose(); }
        mesh.updateMatrixWorld();
        const a = g.userData.snapEdges; const out = []; const v = new THREE.Vector3();
        const at = (i) => { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(mesh.matrixWorld); return [v.x, v.y, v.z]; };
        for (let i = 0; i + 5 < a.length; i += 6) out.push([at(i), at(i + 3)]);
        return out;
      }
      /** Where a point of the scene stands on the canvas, in CSS pixels, or null behind the camera; for the tests. @param {number[]} p */
      function screenAt(p) {
        const v = new THREE.Vector3(p[0], p[1], p[2] || 0).project(camera);
        return v.z > 1 ? null : [(v.x + 1) / 2 * width(), (1 - v.y) / 2 * height()];
      }
      /**
       * Draw what is measured over everything: each line through its points in the scene's metres, closed when `closed`, its points
       * marked; none clears. @param {Array<{points: number[][], closed?: boolean}>} lines
       */
      function setMarks(lines) {
        for (const c of marks.children.slice()) { marks.remove(c); c.geometry.dispose(); c.material.dispose(); }
        const accent = colour(tk.accent);
        for (const l of lines || []) {
          const pts = (l.points || []).map((p) => new THREE.Vector3(p[0], p[1], (p[2] || 0) + 0.05));
          if (!pts.length) continue;
          if (pts.length > 1) {
            const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(l.closed ? pts.concat([pts[0]]) : pts), new THREE.LineBasicMaterial({ color: accent, depthTest: false, transparent: true }));
            line.renderOrder = 7;
            marks.add(line);
          }
          const dots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: accent, size: 8, sizeAttenuation: false, depthTest: false, transparent: true }));
          dots.renderOrder = 8;
          marks.add(dots);
        }
        el.setAttribute('data-plan-3d-marks', String((lines || []).length));
        schedule();
      }
      /**
       * The highest heights the plan allows at a point of the scene: each area that shows there with a height, its height above the
       * ground at its middle and its top over the height system's zero (null until the terrain is read, unless the provision gives it).
       * @param {number} x @param {number} y @returns {Array<{row: any, height: number|null, top: number|null}>}
       */
      function allowedAt(x, y) {
        const out = [];
        for (const it of items) {
          if (!it.group.visible || it.below || (!it.solid && it.v.absolute === null) || !pg.inPolygon(x, y, it.v.rings)) continue;
          const top = terrain ? terrain.base + it.group.position.z + (it.solid ? it.v.height : 0) : it.v.absolute;
          out.push({ row: it.v.row, height: it.solid && it.v.absolute === null ? it.v.height : null, top: Number.isFinite(top) ? top : null });
        }
        return out;
      }
      /**
       * Heights over the height system's zero at points [lon, lat] from the terrain model the ground was read from, at the points
       * themselves (null where it has none); null before the terrain is read. @param {number[][]} lls
       * @returns {Promise<Array<number|null>|null>}
       */
      async function heightsAt(lls) {
        if (!terrain || !terrain.sample) return null;
        const got = await terrain.sample(lls);
        const hs = (got && got.heights) || [];
        return lls.map((_p, i) => (Number.isFinite(hs[i]) ? hs[i] : null));
      }

      // ---- the view bar's adapter (dm-view-bar): pan, dolly, fit, turn about the vertical -----------------------------------
      const adapter = {
        panLeft: () => controls.pan(canvas.clientWidth / 3, 0), panRight: () => controls.pan(-canvas.clientWidth / 3, 0),
        panUp: () => controls.pan(0, canvas.clientHeight / 3), panDown: () => controls.pan(0, -canvas.clientHeight / 3),
        zoomIn: () => controls.dollyIn(0.8), zoomOut: () => controls.dollyOut(0.8), fit: () => fit(),
        rotate: () => controls.rotateLeft(-TURN), rotateBack: () => controls.rotateLeft(TURN),
      };
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
      function resize() {
        if (destroyed) return;
        camera.aspect = width() / height();
        camera.updateProjectionMatrix();
        renderer.setSize(width(), height());
        draw();
      }
      if (observer) observer.observe(el);

      // The same view as before (P-1063), or the same extent as the plan map had, else the whole plan.
      const at = (p) => { const l = grid.toLocal([p[0], p[1]]); return new THREE.Vector3(l[0], l[1], p[2]); };
      if (o.from) stand(at(o.from.eye), at(o.from.target));
      else if (o.box && o.box.length === 4 && o.box.every(Number.isFinite)) {
        const a = grid.toLocal([o.box[0], o.box[1]]); const b = grid.toLocal([o.box[2], o.box[3]]);
        frame(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), info.maxHeight);
      } else fit();
      draw();
      el.setAttribute('data-plan-3d-volumes', String(info.volumes));
      el.setAttribute('data-plan-3d-ground', info.ground);

      // ---- the background map as the ground's picture, after the consent the plan map asks for ---------------------------------
      const ready = (async () => {
        if (!laid) return;
        const picture = await groundPicture(withMap ? Object.assign({}, o, { basemapFilter: mapFilter }) : Object.assign({}, o, { basemap: null }), info, grid.toMerc(gx0, gy0), grid.toMerc(gx1, gy1), withMap ? tk.background : tk.grid).catch((err) => { D.log('plan-3d', err); return null; });
        if (destroyed) return;
        if (!picture) { if (withMap && info.ground === 'none' && !info.basemapDenied) info.ground = 'failed'; }
        else {
          texture = new THREE.CanvasTexture(picture);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          groundMat.map = texture; groundMat.color.set(0xffffff); groundMat.needsUpdate = true;
          info.ground = 'texture';
          if (info.attribution) { const a = document.createElement('div'); a.className = 'dm-plan-3d-attribution'; a.textContent = info.attribution; el.appendChild(a); }
        }
        el.setAttribute('data-plan-3d-ground', info.ground);
        schedule();
      })();

      // ---- the ground's heights (PLAN 19, F169 d) ----------------------------------------------------------------------------
      let terrain = null;
      /** The ground's height in the scene (metres over its lowest point) at a local point, bilinear in the grid; 0 without heights. */
      function groundAt(x, y) {
        if (!terrain) return 0;
        const n = terrain.n;
        const fx = Math.min(n - 1, Math.max(0, (x - gx0) / (gx1 - gx0) * (n - 1)));
        const fy = Math.min(n - 1, Math.max(0, (gy1 - y) / (gy1 - gy0) * (n - 1)));
        const i = Math.min(n - 2, Math.floor(fx)); const j = Math.min(n - 2, Math.floor(fy));
        const u = fx - i; const w = fy - j; const z = terrain.z;
        return (z[j * n + i] * (1 - u) + z[j * n + i + 1] * u) * (1 - w) + (z[(j + 1) * n + i] * (1 - u) + z[(j + 1) * n + i + 1] * u) * w;
      }
      /**
       * Lay the ground on the terrain model: `sample` gives heights in metres (RH 2000) at points [lon, lat] (api/heights.at), on a
       * grid of TERRAIN_N × TERRAIN_N over the ground. The ground follows them from its lowest point; each area stands on the ground
       * at its middle, and an area whose highest height is over the zero plane (+45,0) becomes a volume up to that height, from its
       * lower edge when it has one. A point without a height takes the lowest known. @param {(points: number[][]) => Promise<{heights: Array<number|null>}>} sample
       * @returns {Promise<{ok: boolean, base?: number, relief?: number, absolute?: number, below?: number}>}
       */
      async function setTerrain(sample) {
        const n = TERRAIN_N; const pts = [];
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push(grid.toLonLat(gx0 + (gx1 - gx0) * i / (n - 1), gy1 - (gy1 - gy0) * j / (n - 1)));
        const got = await sample(pts);
        if (destroyed) return { ok: false };
        const hs = (got && got.heights) || [];
        const known = hs.filter((v) => Number.isFinite(v));
        if (!known.length) return { ok: false };
        const base = Math.min(...known);
        const z = pts.map((_p, k) => (Number.isFinite(hs[k]) ? hs[k] - base : 0));
        terrain = { n, z, base, sample };
        // PlaneGeometry's vertices run row by row from the top (north) and left to right, as the grid above.
        const next = new THREE.PlaneGeometry(gx1 - gx0, gy1 - gy0, n - 1, n - 1);
        const pos = next.attributes.position;
        for (let k = 0; k < pos.count; k++) pos.setZ(k, z[k]);
        pos.needsUpdate = true; next.computeVertexNormals();
        ground.geometry.dispose(); ground.geometry = next; groundGeom = next;
        let absolute = 0; let top = 0; let below = 0;
        for (const it of items) {
          let mx = 0; let my = 0; const ring = it.v.rings[0];
          for (const p of ring) { mx += p[0]; my += p[1]; }
          const g = groundAt(mx / ring.length, my / ring.length);
          // Over the zero plane: a volume from the lower edge, else the ground, up to that height; a side the plan leaves open under the
          // ground or upwards gives a flat area at the height it has (P-321).
          const upper = it.solid || it.v.absolute === null ? null : it.v.absolute - base; const lower = it.solid || it.v.lower === null ? null : it.v.lower - base;
          const from = lower !== null ? lower : upper !== null && upper < g ? upper : g;
          it.group.position.z = from;
          it.below = from < g - 0.05;
          if (upper !== null && upper - from > (lower === null ? 0.5 : 0.05)) {
            const depth = upper - from;
            it.mesh.geometry.dispose(); it.edges.geometry.dispose();
            it.mesh.geometry = new THREE.ExtrudeGeometry(shapeOf(it.v.rings), { depth, bevelEnabled: false });
            it.mat.dispose();
            it.mat = new THREE.MeshLambertMaterial({ color: areaColour(it.v.color), transparent: true, opacity: VOLUME_OPACITY, depthWrite: false, side: THREE.DoubleSide });
            it.mesh.material = it.mat; it.mesh.position.z = 0; it.mesh.renderOrder = 2;
            it.edges.geometry = new THREE.EdgesGeometry(it.mesh.geometry, 25); it.edges.position.z = 0.01;
            it.solid = true; it.v.height = depth; absolute++; info.volumes++; info.flat--;
          }
          if (it.below) { it.mat.depthTest = false; it.edgeMat.depthTest = false; below++; }
          if (it.solid) top = Math.max(top, from + it.v.height);
        }
        if (below) el.setAttribute('data-plan-3d-below', String(below));
        info.maxHeight = Math.max(info.maxHeight, top);
        for (const b of buildings) b.group.position.z = groundAt(b.mid[0], b.mid[1]);
        // The terrain stays known for the plan, so that a building checked against it stands on it (data/plan-check).
        if (o.groundKey) grounds.set(o.groundKey, (lon, lat) => { const p = grid.toLocal([lon, lat]); return Math.round((base + groundAt(p[0], p[1])) * 100) / 100; });
        info.terrain = { base, relief: Math.max(...z), absolute, below };
        el.setAttribute('data-plan-3d-terrain', String(Math.round(info.terrain.relief * 10) / 10));
        schedule();
        return { ok: true, base, relief: info.terrain.relief, absolute, below };
      }

      // Each checked building's own shape (P4): its elements' triangles replace the raised footprint once read, one building after
      // the other; the footprint stays when they cannot be read or are too many.
      let shaped = 0;
      (async () => {
        for (const building of buildings) {
          if (typeof building.from.load !== 'function') continue;
          const pos = await Promise.resolve(building.from.load(grid.toLocal)).catch((err) => { D.log('plan-3d', err); return null; });
          if (destroyed) return;
          if (!pos || !pos.length) continue;
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          geometry.computeVertexNormals();
          const [mesh, edges] = building.group.children;
          mesh.geometry.dispose(); mesh.geometry = geometry;
          edges.geometry.dispose(); edges.geometry = new THREE.EdgesGeometry(geometry, 25);
          el.setAttribute('data-plan-3d-building-shape', 'model');
          el.setAttribute('data-plan-3d-building-shapes', String(++shaped));
          schedule();
        }
      })();

      /**
       * The view as pictures from the four quarters, south, west, north and east, leaning as the first view does: round the checked
       * buildings when there are any, else round the point the view looks at (P4, L4: the basis for the neighbours' hearing). Each is
       * a PNG as a data address, read right after it is drawn; the view is put back as it was.
       * @returns {Array<{key: string, src: string}>}
       */
      function pictures() {
        const keepPos = camera.position.clone(); const keepTarget = controls.target.clone();
        let target = keepTarget.clone(); let half = Math.max(keepPos.distanceTo(keepTarget) * 0.5, 25);
        if (buildings.length) {
          // Round what is drawn, the model's own shape once it is read, so that it stands in the middle (G660).
          const drawn = new THREE.Box3(); for (const b of buildings) drawn.expandByObject(b.group);
          const size = drawn.getSize(new THREE.Vector3()); target = drawn.getCenter(new THREE.Vector3());
          half = Math.max(Math.max(size.x, size.y) * 1.25, size.z * 1.5, 25);
        }
        const distance = half / Math.tan((camera.fov * Math.PI / 180) / 2);
        const out = [];
        for (const [key, deg] of [['s', -90], ['w', 180], ['n', 90], ['e', 0]]) {
          const a = deg * Math.PI / 180;
          const dir = new THREE.Vector3(Math.cos(a) * 0.85, Math.sin(a) * 0.85, 0.75).normalize();
          camera.position.copy(target).addScaledVector(dir, distance);
          controls.target.copy(target);
          controls.update();
          renderer.render(scene, camera);
          out.push({ key, src: renderer.domElement.toDataURL('image/png') });
        }
        camera.position.copy(keepPos);
        controls.target.copy(keepTarget);
        controls.update();
        schedule();
        return out;
      }

      const handle = {
        kind: 'plan3d', THREE, renderer, scene, camera, controls, info, volumes, items, grid, ready, adapter,
        fit, viewBox, standpoint, highlight, setHidden, rowAt, rowsIn, screenOf, resize, redraw: draw, setTerrain, groundAt, pictures,
        pointAt, screenAt, setMarks, allowedAt, heightsAt,
        /** Clicks to measure with instead of choosing areas, or null to choose again. @param {((pt: any, ev: any) => void)|null} fn */
        measure(fn) { measuring = typeof fn === 'function' ? fn : null; el.toggleAttribute('data-plan-3d-measuring', !!measuring); },
        /** The height of the scene's zero over the height system's (the terrain's lowest point), or null before the terrain is read. */
        get base() { return terrain ? terrain.base : null; },
        /** The buildings checked against the plan: each name and footprint in degrees. */
        buildings: () => buildings.map((b) => ({ name: b.from.name || '', ring: b.from.ring })),
        /** The scene's height at the top of a row's volume (null when it lies flat). */
        heightOfRow: (row) => { const it = (byRow.get(row) || []).find((x) => x.solid); return it ? it.v.height : null; },
        /** The texture on the ground, or null. */
        get texture() { return texture; },
        alive: () => !destroyed && el.isConnected,
        destroy() {
          if (destroyed) return;
          destroyed = true;
          if (observer) observer.disconnect();
          canvas.removeEventListener('pointerdown', onDown);
          canvas.removeEventListener('pointerup', onUp);
          canvas.removeEventListener('pointercancel', onCancel);
          el.removeEventListener('pointerdown', onBoxDown, true);
          el.removeEventListener('pointermove', onBoxMove, true);
          el.removeEventListener('pointerup', onBoxUp, true);
          controls.dispose();
          for (const it of items) { it.mesh.geometry.dispose(); it.mat.dispose(); it.edges.geometry.dispose(); it.edgeMat.dispose(); }
          groundGeom.dispose(); groundMat.dispose(); if (texture) texture.dispose();
          for (const b of buildings) for (const c of b.group.children) { c.geometry.dispose(); c.material.dispose(); }
          for (const c of marks.children) { c.geometry.dispose(); c.material.dispose(); }
          renderer.dispose();
          try { renderer.forceContextLoss(); } catch (_e) { /* the context is gone already */ }
          el.classList.remove('dm-plan-3d');
          el.replaceChildren();
          /** @type {any} */ (el)._dmPlan3d = null;
        },
      };
      /** @type {any} */ (el)._dmPlan3d = handle;
      return handle;
    }

    /**
     * The steps of a CSS filter as functions of a pixel [r, g, b, a] (0–255), by the matrices of the Filter Effects standard:
     * `invert`, `hue-rotate`, `brightness`, `contrast`, `grayscale` and `opacity`, which the background map's tokens use.
     * @param {string} css @returns {((p: number[]) => void)[]} empty for `none`; an unknown function is passed over
     */
    function filterSteps(css) {
      const steps = [];
      const matrix = (m) => (p) => { const [r, g, b] = p; p[0] = m[0] * r + m[1] * g + m[2] * b; p[1] = m[3] * r + m[4] * g + m[5] * b; p[2] = m[6] * r + m[7] * g + m[8] * b; };
      const each = (k, add) => (p) => { p[0] = p[0] * k + add; p[1] = p[1] * k + add; p[2] = p[2] * k + add; };
      for (const [, name, arg] of String(css || '').matchAll(/([a-z-]+)\(([^)]*)\)/g)) {
        const v = arg.trim() === '' ? (name === 'hue-rotate' ? 0 : 1) : parseFloat(arg) / (/%\s*$/.test(arg) ? 100 : 1);
        if (name === 'invert') { const k = Math.min(1, v); steps.push(each(1 - 2 * k, 255 * k)); }
        else if (name === 'brightness') steps.push(each(v, 0));
        else if (name === 'contrast') steps.push(each(v, 127.5 * (1 - v)));
        else if (name === 'opacity') steps.push((p) => { p[3] *= Math.min(1, v); });
        else if (name === 'grayscale') {
          const k = 1 - Math.min(1, v);
          steps.push(matrix([0.2126 + 0.7874 * k, 0.7152 - 0.7152 * k, 0.0722 - 0.0722 * k, 0.2126 - 0.2126 * k, 0.7152 + 0.2848 * k, 0.0722 - 0.0722 * k, 0.2126 - 0.2126 * k, 0.7152 - 0.7152 * k, 0.0722 + 0.9278 * k]));
        } else if (name === 'hue-rotate') {
          const a = v * (/turn/.test(arg) ? 2 * Math.PI : /g?rad/.test(arg) ? (/grad/.test(arg) ? Math.PI / 200 : 1) : Math.PI / 180);
          const c = Math.cos(a); const n = Math.sin(a);
          steps.push(matrix([0.213 + 0.787 * c - 0.213 * n, 0.715 - 0.715 * c - 0.715 * n, 0.072 - 0.072 * c + 0.928 * n,
            0.213 - 0.213 * c + 0.143 * n, 0.715 + 0.285 * c + 0.14 * n, 0.072 - 0.072 * c - 0.283 * n,
            0.213 - 0.213 * c - 0.787 * n, 0.715 - 0.715 * c + 0.715 * n, 0.072 + 0.928 * c + 0.072 * n]));
        }
      }
      return steps;
    }
    /**
     * A CSS filter on a canvas's own pixels, for a browser whose canvas has no `filter` (Safari, P-584); a band at a time, so that the
     * page answers meanwhile. A canvas that cannot be read back throws, as getImageData does.
     * @param {HTMLCanvasElement} canvas @param {string} css
     */
    async function filterPixels(canvas, css) {
      const steps = filterSteps(css);
      const g = canvas.getContext('2d', { willReadFrequently: true });
      if (!steps.length) return;
      const p = [0, 0, 0, 0]; const BAND = 128;
      let began = performance.now();
      for (let y = 0; y < canvas.height; y += BAND) {
        const image = g.getImageData(0, y, canvas.width, Math.min(BAND, canvas.height - y));
        const d = image.data; const px = new Uint32Array(d.buffer);
        // A map has few colours, side by side: a pixel like the one before takes its answer.
        let from = 0; let to = 0; let known = false;
        for (let i = 0; i < px.length; i++) {
          if (known && px[i] === from) { px[i] = to; continue; }
          from = px[i]; known = true;
          const at = i * 4;
          p[0] = d[at]; p[1] = d[at + 1]; p[2] = d[at + 2]; p[3] = d[at + 3];
          for (const step of steps) { step(p); for (let c = 0; c < 4; c++) p[c] = p[c] < 0 ? 0 : p[c] > 255 ? 255 : p[c]; }
          d[at] = p[0]; d[at + 1] = p[1]; d[at + 2] = p[2]; d[at + 3] = p[3];
          to = px[i];
        }
        g.putImageData(image, 0, y);
        if (performance.now() - began > 30) { await new Promise((resolve) => setTimeout(resolve)); began = performance.now(); }
      }
    }

    /**
     * The background map over a box in Web Mercator as one picture: an OpenLayers map off screen with the plan map's background
     * layer (viz/ol.basemap: consent, tier and keys as on the map; tiles and WMS asked with CORS) and, for Sweden's orthophoto,
     * the picture `o.image` lays on it, and over them the layers `o.groundLayers` gives (the other datasets shown over the plan);
     * its canvases are put together once it has drawn. Null when nothing was drawn or the picture cannot be read back (a service
     * without CORS). `info` gets the flags of viz/ol.basemap and the attribution. `o.basemapFilter` is a CSS filter for the
     * background map's own layer, as the plan map's CSS gives it (`--dm-plan-map-filter`, `--dm-plan-map-tone`); none on paper;
     * `o.canFilter` false takes the way of a browser without canvas filters, for tests.
     * @param {any} o @param {any} info @param {number[]} sw @param {number[]} ne corners in Web Mercator metres
     * @param {string} [fill] the colour under everything, for a ground without a background map
     * @returns {Promise<HTMLCanvasElement|null>}
     */
    async function groundPicture(o, info, sw, ne, fill) {
      const ol = await olMod.ensure();
      const proj = ol.proj.get('EPSG:3857');
      const layer = o.basemap ? await olMod.basemap(o.basemap, { tileFactory: o.tileFactory, crossOrigin: 'anonymous' }, info, proj) : null;
      const extra = o.groundLayers ? await o.groundLayers(ol, proj).catch((err) => { D.log('plan-3d', err); return []; }) : [];
      if (!layer && !info.basemapView && !extra.length) return null;
      const ext = [sw[0], sw[1], ne[0], ne[1]];
      const w = ext[2] - ext[0]; const hgt = ext[3] - ext[1];
      const res = Math.max(w / GROUND_PX, hgt / GROUND_PX, GROUND_RES);
      const W = Math.max(64, Math.round(w / res)); const H = Math.max(64, Math.round(hgt / res));
      const host = document.createElement('div');
      host.style.cssText = `position:absolute;left:-30000px;top:0;width:${W}px;height:${H}px;`;
      document.body.appendChild(host);
      const view = new ol.View({ projection: proj, center: [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2], resolution: res });
      const attribution = new ol.control.Attribution({ collapsible: false });
      const map = new ol.Map({ target: host, layers: (layer ? [layer] : []).concat(extra), view, controls: [attribution], interactions: [], pixelRatio: 1 });
      let alive = true;
      try {
        if (info.basemapView && o.image) {
          // The ground's view as the plan map's handle says its own (ui/viz/basemap-choice drawView lays the picture with showImage).
          const lonlat = (c) => ol.proj.toLonLat(c, proj);
          const a = lonlat([ext[0], ext[1]]); const b = lonlat([ext[2], ext[3]]);
          await o.image({
            info, map, code: 3857, alive: () => alive,
            viewBox: () => [a[0], a[1], b[0], b[1]],
            pixelsOf: () => ({ w: W, h: H }),
            showImage: (url, bounds, attr) => {
              const nw = ol.proj.fromLonLat([bounds[0][1], bounds[0][0]], proj); const se = ol.proj.fromLonLat([bounds[1][1], bounds[1][0]], proj);
              const img = new ol.layer.Image({ source: new ol.source.ImageStatic({ url, imageExtent: [Math.min(nw[0], se[0]), Math.min(nw[1], se[1]), Math.max(nw[0], se[0]), Math.max(nw[1], se[1])], projection: proj, attributions: attr ? [attr] : undefined }) });
              map.addLayer(img);
              return img;
            },
          });
        }
        if (map.getLayers().getLength() === 0) return null;
        await new Promise((resolve) => { const timer = setTimeout(resolve, 10000); map.once('rendercomplete', () => { clearTimeout(timer); resolve(); }); map.renderSync(); });
        const out = document.createElement('canvas');
        out.width = W; out.height = H;
        const ctx = out.getContext('2d');
        if (!ctx) return null;
        if (fill) { ctx.fillStyle = fill; ctx.fillRect(0, 0, W, H); }
        const canFilter = o.canFilter === undefined ? 'filter' in ctx : o.canFilter;
        for (const c of Array.from(map.getViewport().querySelectorAll('canvas'))) {
          const cv = /** @type {HTMLCanvasElement} */ (c);
          if (!cv.width) continue;
          const parent = /** @type {HTMLElement} */ (cv.parentNode);
          const op = (parent && parent.style.opacity) || cv.style.opacity;
          ctx.globalAlpha = op === '' || op === undefined ? 1 : Number(op);
          const base = (parent && parent.classList && parent.classList.contains('dm-ol-basemap')) || cv.classList.contains('dm-ol-basemap');
          const filter = base && o.basemapFilter ? o.basemapFilter : 'none';
          if (canFilter) ctx.filter = filter;
          const m = String(cv.style.transform || '').match(/^matrix\(([^(]*)\)$/);
          const k = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];
          if (!canFilter && filter !== 'none') {
            const own = document.createElement('canvas'); own.width = W; own.height = H;
            const g = own.getContext('2d', { willReadFrequently: true });
            g.setTransform(k[0], k[1], k[2], k[3], k[4], k[5]);
            g.drawImage(cv, 0, 0);
            // A map that cannot be read back is noticed below, as with the browser's own filter.
            try { await filterPixels(own, filter); } catch (_e) { /* kept as it is */ }
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.drawImage(own, 0, 0);
            continue;
          }
          ctx.setTransform(k[0], k[1], k[2], k[3], k[4], k[5]);
          ctx.drawImage(cv, 0, 0);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; if (canFilter) ctx.filter = 'none';
        // A picture from a service without CORS cannot be read back: no texture, a plain ground.
        try { ctx.getImageData(0, 0, 1, 1); } catch (_e) { info.ground = 'cors'; return null; }
        info.attribution = Array.from(host.querySelectorAll('.ol-attribution li')).map((li) => li.textContent || '').filter(Boolean).join(' · ');
        return out;
      } finally { alive = false; map.setTarget(undefined); host.remove(); }
    }

    /**
     * The corner or the edge a measuring click is drawn to (PLAN 9 b): the nearest end of a segment within `px` on the canvas, else
     * the point of a segment nearest the click's ray within `px`, else null. `segments` are pairs of points in the scene's metres,
     * `ray` the click's through the scene, `screen` a point's place on the canvas (null behind the camera) and `at` the click's.
     * @param {number[][][]} segments @param {{origin: number[], dir: number[]}} ray @param {(p: number[]) => number[]|null} screen
     * @param {number[]} at @param {number} [px] @returns {{point: number[], kind: 'corner'|'edge'}|null}
     */
    function snapOf(segments, ray, screen, at, px = SNAP_PX) {
      const off = (p) => { const s = screen(p); return s ? Math.hypot(s[0] - at[0], s[1] - at[1]) : Infinity; };
      let best = null; let bestD = px;
      for (const seg of segments) for (const p of seg) { const d = off(p); if (d <= bestD) { bestD = d; best = { point: p.slice(), kind: /** @type {'corner'} */ ('corner') }; } }
      if (best) return best;
      bestD = px;
      for (const [a, b] of segments) {
        const p = nearestToRay(a, b, ray);
        const d = off(p);
        if (d <= bestD) { bestD = d; best = { point: p, kind: /** @type {'edge'} */ ('edge') }; }
      }
      return best;
    }
    /** The point of the segment a–b nearest a ray's line. @param {number[]} a @param {number[]} b @param {{origin: number[], dir: number[]}} ray */
    function nearestToRay(a, b, ray) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const v = ray.dir; const w = [a[0] - ray.origin[0], a[1] - ray.origin[1], a[2] - ray.origin[2]];
      const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      const uu = dot(u, u); const uv = dot(u, v); const vv = dot(v, v); const uw = dot(u, w); const vw = dot(v, w);
      const den = uu * vv - uv * uv;
      const s = uu < 1e-12 ? 0 : Math.abs(den) < 1e-12 ? 0 : Math.max(0, Math.min(1, (uv * vw - vv * uw) / den));
      return [a[0] + s * u[0], a[1] + s * u[1], a[2] + s * u[2]];
    }

    return { create, heightOf, volumesOf, localGrid, middleOf, groundPicture, filterPixels, groundOf, keepGround, snapOf, BUILDING_OK, BUILDING_FAILED, SNAP_PX };
  });
})();
