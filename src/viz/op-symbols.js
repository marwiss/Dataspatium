// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The symbols of a comprehensive plan's map (B-95), each defined once and drawn from the same definition in the map (viz/ol-plan)
 * and in its legend (ui/bearbeta/op-legend), so that the two can never differ.
 *
 * Boverket gives no colours or symbols for a comprehensive plan: the ÖP catalogue and the GIS database model carry none, and
 * the first ÖP model said its colours were only illustrations. What is official is the content and its order: the tables of
 * Boverket's regulations on comprehensive plans (BFS 2024:2 as amended by BFS 2025:15, 3 kap. 2–7 §§), from utvecklingsinriktning
 * and mark- och vattenanvändning to länsstyrelsens invändningar and konsekvenser, which the legend's groups follow. The symbols
 * follow Lantmäteriet's HMK Kartografi (draft 2025: colours by association, blue water and green vegetation, patterns as a
 * complement to colour, hatching for planned use, line patterns near 45 degrees with gaps wider than their lines) and the
 * municipal web maps of comprehensive plans: land and water use as solid fills (the shades the app uses for a detailed plan's
 * uses where the uses meet, plan.OP_USE_COLORS), new or changed use hatched over its colour, national interests hatched with a
 * coloured edge per kind, the other themes as hatched or dashed overlays that leave the land use readable beneath, the plan's
 * boundary as a black dash-dot line. A row's own colour name (`farg`, F108) goes before all of it. The colours are the app's
 * own data colours, as on paper in every theme.
 *
 * Unknown layer names are mapped to the ÖP model's groups and land uses by words in the theme, the layer, the content type and an
 * attribute `kategori` (a plan in another model, as Karlskrona's test plan); what is still unknown is drawn as an outline of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/op-symbols', ['data/plan', 'data/plan-catalog', 'ui/i18n', 'viz/theme'], (plan, catalog, i18n, theme) => {
    const { t } = i18n;
    /**
     * The legend's groups in the order of BFS 2024:2 3 kap. (tables 1–14 as amended by BFS 2025:15), then the plan's own areas,
     * its documents' support, what the app could not place and the plan's boundary. `rank` is the drawing order: land use lowest,
     * the boundary on top.
     */
    const GROUPS = [
      { id: 'utvecklingsinriktning', law: '3 kap. 2 §', rank: 3 },
      { id: 'markochvattenanvandning', law: '3 kap. 3 §', rank: 0 },
      { id: 'riksintressen', law: '3 kap. 4 §', rank: 4 },
      { id: 'riksintressenop', law: '3 kap. 4 §', rank: 4 },
      { id: 'miljokvalitetsnormer', law: '3 kap. 4 §', rank: 4 },
      { id: 'ovrigaforhallandeavvasentligbetydelse', law: '3 kap. 4 §', rank: 4 },
      { id: 'bostadsforsorjning', law: '3 kap. 5 §', rank: 5 },
      { id: 'malplanprogram', law: '3 kap. 5 §', rank: 5 },
      { id: 'lis', law: '3 kap. 5 §', rank: 5 },
      { id: 'sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden', law: '3 kap. 5 §', rank: 5 },
      { id: 'klimatrelateradrisk', law: '3 kap. 5 §', rank: 5 },
      { id: 'avvikelsefranregionplan', law: '3 kap. 5 §', rank: 6 },
      { id: 'mellankommunalaochregionalaintressen', law: '3 kap. 5 §', rank: 6 },
      { id: 'lansstyrelsensinvandning', law: '3 kap. 6 §', rank: 7 },
      { id: 'konsekvenser', law: '3 kap. 7 §', rank: 6 },
      { id: 'omrade', law: '', rank: 1 },
      { id: 'underlag', law: '', rank: 1 },
      { id: 'annan', law: '', rank: 2 },
      { id: 'plangeometri', law: '', rank: 9 },
    ];
    const GROUP = new Map(GROUPS.map((g, i) => [g.id, Object.assign({ order: i }, g)]));
    /** The land and water uses of the ÖP catalogue in the legend's order: built-up, infrastructure, green, rural, water, other. */
    const USE_ORDER = ['bostadsbebyggelse', 'funktionsblandad bebyggelse', 'service', 'verksamheter', 'teknisk infrastruktur', 'energiproduktion', 'vägtrafik', 'järnväg', 'luftfart', 'sjöfart',
      'grönområde', 'friluftsliv och rekreation', 'natur- och kulturlandskap', 'jordbruk', 'skogsbruk', 'renskötsel', 'landsbygd', 'vatten', 'vattenbruk', 'yrkesfiske', 'annan mark- och vattenanvändning'];

    const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** Words folded for matching: lower case, å/ä → a, ö → o, every other sign a space. */
    const fold = (v) => ' ' + str(v).toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    /** The first pattern of a list a text matches, or null. @param {string} text @param {Array<[RegExp, any]>} list */
    const firstOf = (text, list) => { for (const [re, v] of list) if (re.test(text)) return v; return null; };

    // ---- which group and category a row belongs to ---------------------------------------------------------------------
    /** Words → a group of the ÖP model, for themes and layers of other names (the most particular first). */
    const GROUP_WORDS = [
      [/ plangeometri | plangrans| planomrade| oversiktsplan(en)? ?$/, 'plangeometri'],
      [/invandning/, 'lansstyrelsensinvandning'],
      [/riksintresse.*(kommunens|stallningstag)|riksintressenop/, 'riksintressenop'],
      [/riksintress/, 'riksintressen'],
      [/miljokvalitetsnorm| mkn /, 'miljokvalitetsnormer'],
      [/utvecklingsinriktning|utvecklingsstrategi|strukturbild/, 'utvecklingsinriktning'],
      [/ lis |landsbygdsutveckling i strand|strandnara/, 'lis'],
      [/klimat|oversvamning| skred| ras |erosion|risk/, 'klimatrelateradrisk'],
      [/bostadsforsorjning/, 'bostadsforsorjning'],
      [/mellankommunal|regionala intressen/, 'mellankommunalaochregionalaintressen'],
      [/avvikelse/, 'avvikelsefranregionplan'],
      [/konsekvens/, 'konsekvenser'],
      [/ mal planer| program/, 'malplanprogram'],
      [/sarskilt vardefull|vardefulla byggnadsverk/, 'sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden'],
      [/forhallande/, 'ovrigaforhallandeavvasentligbetydelse'],
      [/ underlag /, 'underlag'],
      [/ omrade /, 'omrade'],
    ];
    /** Words → a land or water use of the ÖP catalogue (the most particular first). */
    const USE_WORDS = [
      [/vattenbruk/, 'vattenbruk'], [/fiske/, 'yrkesfiske'], [/rensk/, 'renskötsel'],
      [/funktionsblandad|mangfunktionell|blandad|centrum| stadsbebyggelse/, 'funktionsblandad bebyggelse'],
      [/bostad|boende|villa/, 'bostadsbebyggelse'],
      [/service|skola| vard /, 'service'],
      [/verksamhet|industri|foretag|handel|logistik/, 'verksamheter'],
      [/energi|vindkraft|solcell|kraftverk/, 'energiproduktion'],
      [/teknisk|avlopp|avfall|vattenverk|ledning/, 'teknisk infrastruktur'],
      [/jarnvag|spar/, 'järnväg'], [/luftfart|flyg/, 'luftfart'], [/sjofart|hamn|farled/, 'sjöfart'],
      [/vag|trafik|transport|gata|kommunikation/, 'vägtrafik'],
      [/gronomrade|park|gronstruktur| gron /, 'grönområde'],
      [/frilufts|rekreation/, 'friluftsliv och rekreation'],
      [/natur|kulturlandskap|landskap/, 'natur- och kulturlandskap'],
      [/jordbruk|aker|odling/, 'jordbruk'], [/skog/, 'skogsbruk'], [/landsbygd/, 'landsbygd'],
      [/vatten| hav | sjo | sjoar|vattendrag/, 'vatten'],
      [/bebyggelse/, 'bostadsbebyggelse'],
      [/markanvandning|mark och vatten/, 'annan mark- och vattenanvändning'],
    ];
    /** A row's attribute `kategori` (or `typ`) from its other attributes, the way plans in other models name the use. */
    function extraCategory(row) {
      const raw = row && row.egenskaper;
      if (!raw) return '';
      let p = raw;
      if (typeof raw === 'string') { try { p = JSON.parse(raw); } catch (_e) { return ''; } }
      if (!p || typeof p !== 'object') return '';
      return str(p.kategori || p.Kategori || p.anvandning || p.typ || '');
    }
    /**
     * The group of a row: its theme when it is the ÖP model's, else one read from the words of its theme, layer, content type
     * and category; a land use when those name one; else 'annan'. @param {any} row @returns {string}
     */
    function groupOf(row) {
      if (!row) return 'annan';
      const tema = str(row.tema).toLowerCase();
      if (GROUP.has(tema) && tema !== 'annan') return tema;
      const words = fold([row.tema, row.lager, row.innehallstyp, extraCategory(row)].join(' '));
      const g = firstOf(words, GROUP_WORDS);
      if (g) return g;
      return firstOf(words, USE_WORDS) ? 'markochvattenanvandning' : 'annan';
    }
    /** The ÖP catalogue's use of a land use row (lower case): its content type when it is one, else one read from its words. */
    function useOf(row) {
      const own = str(row.innehallstyp).trim().toLowerCase();
      // ÖP-katalogen 2.3 calls fiske yrkesfiske.
      if (own === 'fiske') return 'yrkesfiske';
      if (plan.OP_USE_COLORS[own]) return own;
      const words = fold([extraCategory(row), row.innehallstyp, row.lager, row.tema].join(' '));
      return firstOf(words, USE_WORDS) || 'annan mark- och vattenanvändning';
    }
    /** Whether a land use is new or changed (the ÖP model's användningsstatus), drawn hatched over its colour. */
    const isPlanned = (row) => /\b(ny|nya|nytt|andrad|forandrad|utveckl|planerad|framtida|utbyggnad)/.test(fold(row && row.anvandningsstatus));
    const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

    // ---- colours ---------------------------------------------------------------------------------------------------------
    /** National interests by kind (MB 3 and 4 kap.), the most particular first: a hue each, near the thing it protects. */
    const INTEREST_COLORS = [
      [/natura 2000|vilda faglar|vilda djur/, '#00695c'], [/naturvard/, '#2e7d32'], [/frilufts|turism/, '#689f38'], [/kulturmiljo/, '#8d4b2b'],
      [/totalforsvar/, '#7f0000'], [/energi/, '#ef6c00'], [/vattenforsorjning|vattendrag/, '#1565c0'], [/yrkesfiske|fiske/, '#0277bd'],
      [/kust/, '#00838f'], [/fjall/, '#6d4c41'], [/rennaring/, '#795548'], [/fyndighet|material|mineral/, '#616161'],
      [/kommunikation|trafik|hamn|flyg|jarnvag|vag /, '#455a64'], [/industri/, '#5d4037'], [/avfall|karnbransle|karnavfall/, '#6a1b9a'], [/nationalstadspark/, '#33691e'],
    ];
    const DEVELOPMENT_COLORS = [[/gron|bla/, '#2e7d32'], [/kommunikation|trafik|transport/, '#37474f'], [/bebyggelse/, '#c0562b']];
    const RISK_COLORS = [[/oversvamning|hogvatten|skyfall/, ['#1565c0', 'horiz']], [/erosion/, ['#ef6c00', 'back']], [/ras|skred/, ['#bf360c', 'back']]];
    /**
     * The symbols of the groups other than land use: colour, hatch (fwd /, back \, cross, horiz, vert, dots or none), edge width
     * and dash. Lines take the colour and dash, points the colour; areas the hatch and the edge.
     */
    const THEME = {
      utvecklingsinriktning: { color: '#c0562b', hatch: 'fwd', width: 2, dash: null },
      riksintressen: { color: '#7b1fa2', hatch: 'back', width: 1.5, dash: null, shape: 'square' },
      riksintressenop: { color: '#7b1fa2', hatch: 'fwd', width: 2, dash: [7, 3], shape: 'square' },
      miljokvalitetsnormer: { color: '#6a1b9a', hatch: 'horiz', width: 1.5, dash: [2, 3] },
      ovrigaforhallandeavvasentligbetydelse: { color: '#6d4c41', hatch: 'dots', width: 1.5, dash: null },
      bostadsforsorjning: { color: '#e65100', hatch: 'vert', width: 2, dash: [8, 4] },
      malplanprogram: { color: '#455a64', hatch: null, width: 2, dash: [10, 3, 2, 3] },
      lis: { color: '#00838f', hatch: 'cross', width: 2, dash: null, shape: 'triangle' },
      sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden: { color: '#8d4b2b', hatch: 'fwd', width: 1.5, dash: [5, 2], shape: 'diamond' },
      klimatrelateradrisk: { color: '#c62828', hatch: 'back', width: 1.5, dash: null },
      avvikelsefranregionplan: { color: '#ad1457', hatch: null, width: 2.5, dash: [10, 4] },
      mellankommunalaochregionalaintressen: { color: '#5e35b1', hatch: null, width: 2.5, dash: [12, 4, 2, 4] },
      lansstyrelsensinvandning: { color: '#d32f2f', hatch: 'cross', width: 2.5, dash: null },
      konsekvenser: { color: '#616161', hatch: null, width: 1.5, dash: [2, 3] },
      omrade: { color: '#424242', hatch: null, width: 1.2, dash: [6, 4] },
      underlag: { color: '#757575', hatch: null, width: 1, dash: null },
      annan: { color: '#546e7a', hatch: null, width: 1.5, dash: [4, 3] },
      plangeometri: { color: '#000000', hatch: null, width: 2.5, dash: [14, 4, 3, 4] },
    };
    /** The edge of land use areas: thin and neutral, so that neighbouring colours do not run into each other (HMK). */
    const USE_EDGE = '#6b6b6b';
    /** A colour darkened towards black by `k` (0–1), for a hatch over a fill and a line or point of a light use. */
    function darken(hex, k) {
      const m = /^#([0-9a-f]{6})$/i.exec(str(hex));
      if (!m) return hex;
      const n = parseInt(m[1], 16);
      const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(x * (1 - k)));
      return '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
    }

    /**
     * The symbol of a row as its legend entry: {key, group, label, mark, fill, stroke, width, dash, hatch, hatchColor, shape,
     * edgeOnly}. `mark` is polygon, line or point (from the row's geometry when not given). A land use is filled with its colour,
     * hatched when new or changed; the other groups are hatched or dashed overlays in their colour; a colour name the row carries
     * (`farg`) goes first. These are the paper's colours, which the saved maps, the exports, the published pages and the QGIS
     * styles keep in every theme; the plan view on screen draws `shownSymbolOf`. @param {any} row @param {string} [mark]
     * @returns {OpSymbol}
     */
    function symbolOf(row, mark) {
      const m = mark || markOf(row);
      const group = groupOf(row);
      const own = catalog.colorFor(row && row.farg);
      if (group === 'markochvattenanvandning') {
        const use = useOf(row);
        const color = own || plan.OP_USE_COLORS[use] || plan.OP_USE_COLORS['annan mark- och vattenanvändning'];
        const planned = isPlanned(row);
        const label = cap(use) + (planned ? ', ' + t('op.legend.planned') : '');
        const base = { key: ['use', use, planned ? 'ny' : '', m, color].join('|'), group, label, category: use, planned, mark: m, shape: 'circle', edgeOnly: false };
        if (m === 'polygon') return Object.assign(base, { fill: color, stroke: USE_EDGE, width: 0.6, dash: null, hatch: planned ? 'back' : null, hatchColor: darken(color, 0.5) });
        return Object.assign(base, { fill: m === 'point' ? color : null, stroke: darken(color, 0.4), width: m === 'line' ? 3 : 1, dash: planned ? [8, 4] : null, hatch: null, hatchColor: null });
      }
      const def = THEME[group] || THEME.annan;
      const words = fold([row && row.innehallstyp, row && row.namn, extraCategory(row)].join(' '));
      let color = def.color; let hatch = def.hatch;
      if (group === 'riksintressen' || group === 'riksintressenop') color = firstOf(words, INTEREST_COLORS) || color;
      else if (group === 'utvecklingsinriktning') color = firstOf(words, DEVELOPMENT_COLORS) || color;
      else if (group === 'klimatrelateradrisk') { const r = firstOf(words, RISK_COLORS); if (r) { color = r[0]; hatch = r[1]; } }
      if (own) color = own;
      const label = labelOf(row, group);
      const edgeOnly = group === 'plangeometri';
      return { key: [group, label, m, color].join('|'), group, label, category: label, planned: false, mark: m, fill: m === 'point' ? color : null, stroke: color, width: m === 'line' ? Math.max(2.5, def.width + 1) : def.width, dash: def.dash, hatch: m === 'polygon' ? hatch : null, hatchColor: color, shape: def.shape || 'circle', edgeOnly };
    }
    /** The words of a row's legend entry: its content type when it says more than its group, else the group's name. */
    function labelOf(row, group) {
      const gl = groupLabel(group);
      const own = str(row && row.innehallstyp).trim() || extraCategory(row).trim();
      if (!own || fold(own) === fold(gl) || fold(own) === fold(plan.OP_CATEGORIES[group] || '') || plan.themeKey(own) === group) return gl;
      if (group === 'annan' || group === 'underlag') return own;
      return cap(own);
    }
    /** A group's name in the language shown. @param {string} id */
    const groupLabel = (id) => (i18n.has('plan.theme.' + id) ? t('plan.theme.' + id) : id === 'underlag' ? t('op.legend.underlag') : t('plan.theme.annan'));
    /** A row's mark from its geometry type or its geometry. */
    function markOf(row) {
      const g = str(row && row.geometrityp) || (() => { try { return JSON.parse(str(row && row.geometri)).type || ''; } catch (_e) { return ''; } })();
      return /point/i.test(g) ? 'point' : /line/i.test(g) ? 'line' : 'polygon';
    }

    // ---- drawing on a canvas --------------------------------------------------------------------------------------------
    /** The hatch tiles in CSS px: lines near 45 degrees, horizontal or vertical, crossed, or dots, the gap wider than the line. */
    const TILE = 8;
    const tiles = new Map();
    /**
     * A hatch as a CanvasPattern for a context, at the pixel ratio (one tile per kind, colour and ratio, shared by the map and the
     * legend). @param {CanvasRenderingContext2D} ctx @param {string} kind @param {string} color @param {number} [p] @returns {CanvasPattern|null}
     */
    function pattern(ctx, kind, color, p = 1) {
      if (!kind || typeof document === 'undefined') return null;
      const k = kind + ':' + color + ':' + p;
      let tile = tiles.get(k);
      if (!tile) {
        tile = document.createElement('canvas');
        const s = Math.max(2, Math.round(TILE * p));
        tile.width = s; tile.height = s;
        drawTile(tile.getContext('2d'), kind, color, s, p);
        tiles.set(k, tile);
      }
      return ctx.createPattern(tile, 'repeat');
    }
    /**
     * Draw a hatch's tile, s device pixels a side at pixel ratio p. A standalone function without outer references: the published
     * page (viz/leaflet.htmlFor) carries its source, so that the page hatches with the very same lines.
     * @param {CanvasRenderingContext2D} c @param {string} kind @param {string} color @param {number} s @param {number} p
     */
    function drawTile(c, kind, color, s, p) {
      c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 1.1 * p; c.lineCap = 'square';
      const line = (x0, y0, x1, y1) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
      if (kind === 'fwd' || kind === 'cross') { line(0, s, s, 0); line(-s / 2, s / 2, s / 2, -s / 2); line(s / 2, s * 1.5, s * 1.5, s / 2); }
      if (kind === 'back' || kind === 'cross') { line(0, 0, s, s); line(-s / 2, s / 2, s / 2, s * 1.5); line(s / 2, -s / 2, s * 1.5, s / 2); }
      if (kind === 'horiz') line(0, s / 2, s, s / 2);
      if (kind === 'vert') line(s / 2, 0, s / 2, s);
      if (kind === 'dots') { c.beginPath(); c.arc(s / 2, s / 2, 1.2 * p, 0, Math.PI * 2); c.fill(); }
    }
    /** A point's shape as a path at x, y with radius r (circle, square, triangle, diamond); standalone, the published page carries it. */
    function shapePath(ctx, shape, x, y, r) {
      ctx.beginPath();
      if (shape === 'square') ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
      else if (shape === 'triangle') { ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.95, y + r * 0.7); ctx.lineTo(x - r * 0.95, y + r * 0.7); ctx.closePath(); }
      else if (shape === 'diamond') { ctx.moveTo(x, y - r * 1.1); ctx.lineTo(x + r * 1.1, y); ctx.lineTo(x, y + r * 1.1); ctx.lineTo(x - r * 1.1, y); ctx.closePath(); }
      else ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    /** The radius of a point in CSS px. */
    const POINT_R = 5.5;
    /** The fill's opacity: solid on the paper, lighter over a background map. */
    const fillOpacity = (basemap) => (basemap ? 0.65 : 1);
    /**
     * Paint a symbol in a w × h box (device px from 0, 0): an area's fill, hatch and edge, a line across, or a point in the middle,
     * exactly as the map draws them. @param {CanvasRenderingContext2D} ctx @param {OpSymbol} sym @param {number} p @param {number} w @param {number} h
     */
    function paint(ctx, sym, p, w, h) {
      ctx.save();
      const dash = (sym.dash || []).map((d) => d * p);
      if (sym.mark === 'line') {
        ctx.beginPath(); ctx.moveTo(2 * p, h / 2); ctx.lineTo(w - 2 * p, h / 2);
        ctx.strokeStyle = sym.stroke; ctx.lineWidth = sym.width * p; ctx.setLineDash(dash); ctx.lineCap = 'butt'; ctx.stroke();
      } else if (sym.mark === 'point') {
        shapePath(ctx, sym.shape, w / 2, h / 2, POINT_R * p);
        ctx.fillStyle = sym.fill || sym.stroke; ctx.fill(); ctx.lineWidth = 1 * p; ctx.strokeStyle = sym.stroke === sym.fill ? darken(sym.stroke, 0.4) : sym.stroke; ctx.stroke();
      } else {
        const inset = Math.max(1, sym.width) * p / 2;
        if (sym.fill) { ctx.fillStyle = sym.fill; ctx.fillRect(0, 0, w, h); }
        const pat = sym.hatch ? pattern(ctx, sym.hatch, sym.hatchColor || sym.stroke, p) : null;
        if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); }
        ctx.strokeStyle = sym.stroke; ctx.lineWidth = sym.width * p; ctx.setLineDash(dash);
        ctx.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset);
      }
      ctx.restore();
    }
    const SW = 40; const SH = 20;
    /**
     * A symbol's swatch: a canvas of CSS size 40 × 20 (or w × h) painted by `paint`, the legend's and the layer list's.
     * @param {OpSymbol} sym @param {number} [w] @param {number} [h] @returns {HTMLCanvasElement}
     */
    function swatch(sym, w = SW, h = SH) {
      const p = Math.min(3, globalThis.devicePixelRatio || 1);
      const c = document.createElement('canvas');
      c.width = Math.round(w * p); c.height = Math.round(h * p);
      c.style.width = w + 'px'; c.style.height = h + 'px';
      c.className = 'dm-plan-swatch dm-op-swatch';
      c.setAttribute('aria-hidden', 'true');
      c.setAttribute('data-op-symbol', sym.key);
      c.setAttribute('data-op-mark', sym.mark);
      if (sym.hatch) c.setAttribute('data-op-hatch', sym.hatch);
      const ctx = c.getContext('2d');
      if (ctx) paint(ctx, sym, p, c.width, c.height);
      return c;
    }

    // ---- OpenLayers ------------------------------------------------------------------------------------------------------
    const rgba = (hex, a) => { const m = /^#([0-9a-f]{6})$/i.exec(str(hex)); if (!m) return hex; const n = parseInt(m[1], 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
    /**
     * The OpenLayers styles of a symbol: the area's fill (lighter over a background map), its hatch from the same tile as the
     * legend's and its edge; a line; a point's shape. Clear fill for an overlay without fill, so that a click inside chooses it,
     * and none for the plan's boundary (only its edge is clicked). @param {any} ol @param {OpSymbol} sym
     * @param {{ctx: CanvasRenderingContext2D|null, ratio: number, basemap: boolean}} o @returns {any[]}
     */
    function olStyles(ol, sym, o) {
      const stroke = new ol.style.Stroke({ color: sym.stroke, width: sym.width, lineDash: sym.dash || undefined, lineCap: 'butt' });
      if (sym.mark === 'line') return [new ol.style.Style({ stroke })];
      if (sym.mark === 'point') {
        const fill = new ol.style.Fill({ color: sym.fill || sym.stroke });
        const edge = new ol.style.Stroke({ color: sym.stroke === sym.fill ? darken(sym.stroke, 0.4) : sym.stroke, width: 1 });
        const r = POINT_R;
        const image = sym.shape === 'circle' ? new ol.style.Circle({ radius: r, fill, stroke: edge })
          : new ol.style.RegularShape({ points: sym.shape === 'triangle' ? 3 : 4, radius: sym.shape === 'square' ? r * 1.2 : sym.shape === 'diamond' ? r * 1.1 : r, angle: sym.shape === 'square' ? Math.PI / 4 : 0, fill, stroke: edge });
        return [new ol.style.Style({ image })];
      }
      const out = [];
      const fill = sym.fill ? new ol.style.Fill({ color: rgba(sym.fill, fillOpacity(o.basemap)) }) : sym.edgeOnly ? null : new ol.style.Fill({ color: 'rgba(0,0,0,0)' });
      out.push(new ol.style.Style({ fill: fill || undefined, stroke: sym.hatch ? undefined : stroke }));
      const pat = sym.hatch && o.ctx ? pattern(o.ctx, sym.hatch, sym.hatchColor || sym.stroke, o.ratio) : null;
      if (pat) out.push(new ol.style.Style({ fill: new ol.style.Fill({ color: pat }), stroke }));
      else if (sym.hatch) out[0].setStroke(stroke);
      return out;
    }

    /**
     * The symbol as the plan view shows it on screen: in the dark theme (B-118) every colour dark in its own hue and the black
     * boundary white; the key stays the category's, so that a cache of drawn styles also keys on `theme.isDark()`.
     * @param {any} row @param {string} [mark] @returns {OpSymbol}
     */
    function shownSymbolOf(row, mark) {
      const sym = symbolOf(row, mark);
      if (!theme.isDark()) return sym;
      const c = (v) => (v ? theme.darkColour(v) : v);
      return Object.assign({}, sym, { fill: c(sym.fill), stroke: c(sym.stroke), hatchColor: c(sym.hatchColor) });
    }

    // ---- the legend --------------------------------------------------------------------------------------------------------
    /**
     * The legend of rows: their groups in the order of BFS 2024:2, each with an entry per symbol (land uses in USE_ORDER, new or
     * changed after the use, the rest by name), with the rows each stands for, in the paper's colours or, with `shown`, as the
     * plan view shows them (`shownSymbolOf`). @param {any[]} rows @param {{shown?: boolean}} [opt]
     * @returns {Array<{id: string, label: string, law: string, entries: Array<{key: string, label: string, sym: OpSymbol, rows: any[]}>}>}
     */
    function legend(rows, opt = {}) {
      const byGroup = new Map();
      const of = opt.shown ? shownSymbolOf : symbolOf;
      for (const r of rows || []) {
        if (!r) continue;
        const sym = of(r);
        let g = byGroup.get(sym.group);
        if (!g) { g = new Map(); byGroup.set(sym.group, g); }
        let e = g.get(sym.key);
        if (!e) { e = { key: sym.key, label: sym.label, sym, rows: [] }; g.set(sym.key, e); }
        e.rows.push(r);
      }
      const MARKS = { polygon: 0, line: 1, point: 2 };
      const useRank = (e) => { const i = USE_ORDER.indexOf(e.sym.category); return i < 0 ? USE_ORDER.length : i; };
      return GROUPS.filter((g) => byGroup.has(g.id)).map((g) => {
        const entries = Array.from(byGroup.get(g.id).values());
        entries.sort((a, b) => (g.id === 'markochvattenanvandning' ? useRank(a) - useRank(b) || (a.sym.planned ? 1 : 0) - (b.sym.planned ? 1 : 0) : a.label.localeCompare(b.label, 'sv')) || MARKS[a.sym.mark] - MARKS[b.sym.mark]);
        return { id: g.id, label: groupLabel(g.id), law: g.law, entries };
      });
    }
    /** The drawing order of a row's group (land use lowest, the plan's boundary on top). @param {any} row */
    const rankOf = (row) => (GROUP.get(groupOf(row)) || GROUP.get('annan')).rank;
    /** A group's place in the legend's order. @param {string} id */
    const orderOf = (id) => (GROUP.has(id) ? GROUP.get(id).order : GROUPS.length);

    /**
     * @typedef {{key: string, group: string, label: string, category: string, planned: boolean, mark: string, fill: string|null,
     *   stroke: string, width: number, dash: number[]|null, hatch: string|null, hatchColor: string|null, shape: string, edgeOnly: boolean}} OpSymbol
     */
    /**
     * A hatch as an SVG <pattern> with the canvas tile's lines (same size, width and angle), for the exported maps (viz/leaflet's
     * SVG, and the PDF made from it). `id` and `color` come from the app (an id it makes, a colour of THEME or the catalogue).
     * @param {string} id @param {string} kind @param {string} color @returns {string}
     */
    function svgPattern(id, kind, color) {
      const s = TILE; const h2 = s / 2;
      const d = {
        fwd: `M0 ${s}L${s} 0M${-h2} ${h2}L${h2} ${-h2}M${h2} ${s + h2}L${s + h2} ${h2}`,
        back: `M0 0L${s} ${s}M${-h2} ${h2}L${h2} ${s + h2}M${h2} ${-h2}L${s + h2} ${h2}`,
        horiz: `M0 ${h2}H${s}`, vert: `M${h2} 0V${s}`,
      };
      d.cross = d.fwd + d.back;
      const safe = /^#[0-9a-f]{6}$/i.test(String(color)) ? color : '#000000';
      const body = kind === 'dots' ? `<circle cx="${h2}" cy="${h2}" r="1.2" fill="${safe}"/>` : `<path d="${d[kind] || ''}" stroke="${safe}" stroke-width="1.1" stroke-linecap="square" fill="none"/>`;
      return `<pattern id="${String(id).replace(/[^\w-]/g, '')}" patternUnits="userSpaceOnUse" width="${s}" height="${s}">${body}</pattern>`;
    }
    /** A point's shape as an SVG element at x, y with radius r, as shapePath draws it on a canvas. */
    function svgShape(shape, x, y, r, attrs) {
      const n = (v) => Math.round(v * 10) / 10;
      if (shape === 'square') return `<rect x="${n(x - r * 0.85)}" y="${n(y - r * 0.85)}" width="${n(r * 1.7)}" height="${n(r * 1.7)}" ${attrs}/>`;
      if (shape === 'triangle') return `<polygon points="${n(x)},${n(y - r)} ${n(x + r * 0.95)},${n(y + r * 0.7)} ${n(x - r * 0.95)},${n(y + r * 0.7)}" ${attrs}/>`;
      if (shape === 'diamond') return `<polygon points="${n(x)},${n(y - r * 1.1)} ${n(x + r * 1.1)},${n(y)} ${n(x)},${n(y + r * 1.1)} ${n(x - r * 1.1)},${n(y)}" ${attrs}/>`;
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${attrs}/>`;
    }
    return { GROUPS, USE_ORDER, THEME, TILE, POINT_R, groupOf, groupLabel, useOf, isPlanned, symbolOf, shownSymbolOf, markOf, pattern, drawTile, svgPattern, shapePath, svgShape, paint, swatch, olStyles, legend, rankOf, orderOf, darken, fillOpacity };
  });
})();
