// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Hämta ur LandXML (P-1090), one of Linje's: a file's lines become IfcAlignment by the steps a drawn one does (create_alignment,
 * set_stationing), and a line whose name the model has already is changed in place (edit_alignment), so that it keeps its GlobalId.
 * The dialog says where the lines will lie and what of the file does not come along, before anything is made.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/landxml-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/geo', 'data/encoding', 'data/landxml-lines', 'data/alignment-draft', 'data/alignment', 'io/exporters/landxml'], (base, basic, overlays, geo, encoding, landxml, drafts, alignment, words) => {
    const { h, t, i18n, replace } = base;
    const fmt = (v, n = 2) => i18n.formatNumber(v, { maximumFractionDigits: n });
    const given = (v) => v !== null && v !== undefined;
    /** How far a line may lie from the file's own points without it being said (m). */
    const NEAR = 0.01;
    /** Farther from the model than this its lines are said to lie somewhere else (m), as a drawing's under a storey (data/underlay-place). */
    const FAR = 20000;

    /**
     * The ways the file's coordinates can go into the model, the likeliest first: `map` through the map (both have a place there), `new`
     * the model gets its place from the file, `asis` as they stand. @param {any} got landxml's `parse` @param {any} place data/georef's placementOf, or null
     */
    function waysOf(got, place) {
      const known = !!got.crs && geo.knownCrs(got.crs);
      if (!place) return known ? ['new', 'asis'] : ['asis'];
      if (known) return geo.knownCrs(place.crs) ? ['map', 'asis'] : ['asis'];
      if (got.crs) return ['asis'];
      // No system named: numbers of a map's size are taken to be the model's map's.
      const big = got.lines.some((x) => x.marks.some((m) => Math.max(Math.abs(m[0]), Math.abs(m[1])) > 50000));
      return big ? ['map', 'asis'] : ['asis', 'map'];
    }
    /** @param {any} got @param {any} place @param {string} way @param {any} first the first line taken @returns {{put: (x: number, y: number) => number[], lift: number, step: any|null}} */
    function layOf(got, place, way, first) {
      if (way === 'new') {
        const g = first.a.horizontal[0]; const [e, n] = [g.x, g.y].map((v) => Math.floor(v / 100) * 100); const at = /** @type {any} */ (geo.toWgs84({ type: 'Point', coordinates: [e, n] }, got.crs)).coordinates;
        const tidy = (v) => Number(v.toFixed(8)); const datum = got.heights && !geo.compoundHeight(got.crs) ? got.heights : null;
        return { put: (x, y) => [x - e, y - n], lift: 0, step: { tool: 'set_site', args: { latitude: tidy(at[1]), longitude: tidy(at[0]), elevation: null, crs: 'EPSG:' + words.codeOf(got.crs), eastings: e, northings: n, rotation: null, site_name: null, vertical_datum: datum } } };
      }
      if (way === 'asis' || !place) return { put: (x, y) => [x, y], lift: 0, step: null };
      const r = place.rotation * Math.PI / 180; const k = Math.abs(place.scale - 1) < 1e-9 ? 1 : place.scale; const other = got.crs && geo.crsCode(got.crs) !== geo.crsCode(place.crs);
      const over = (x, y) => { if (!other) return [x, y]; const ll = /** @type {any} */ (geo.toWgs84({ type: 'Point', coordinates: [x, y] }, got.crs)).coordinates; return geo.fromWgs84(ll[0], ll[1], place.crs) || [NaN, NaN]; };
      return { put: (x, y) => { const p = over(x, y); const [de, dn] = [p[0] - place.eastings, p[1] - place.northings]; return [(Math.cos(r) * de + Math.sin(r) * dn) / k, (-Math.sin(r) * de + Math.cos(r) * dn) / k]; }, lift: -place.height, step: null };
    }
    /**
     * How far from the model the lines come to lie: from its box to the nearest place where one of them begins or changes, in metres.
     * @param {any} got @param {any} place @param {string} way @param {any[]} lines those taken @param {{min: number[], max: number[]}|null|undefined} extent the model's box, without which its origin stands for it
     */
    function awayOf(got, place, way, lines, extent) {
      if (way === 'new' || !lines.length) return 0;
      const box = extent || { min: [0, 0], max: [0, 0] };
      const { put } = layOf(got, place, way, lines[0]); let least = Infinity;
      for (const x of lines) for (const g of x.a.horizontal) { const q = put(g.x, g.y); const d = Math.hypot(...[0, 1].map((i) => Math.max(box.min[i] - q[i], 0, q[i] - box.max[i]))); if (d < least) least = d; }
      return Number.isFinite(least) ? least : 0;
    }
    /**
     * The steps of the lines taken. @param {any[]} lines `parse`'s @param {{put: any, lift: number, step: any|null}} lay
     * @param {Array<{ref: any, name: string, draft: any}>} had the model's lines
     * @returns {{steps: any[], made: Array<{name: string, off: number, scale: number, filled: string[], old: any}>}}
     */
    function stepsOf(lines, lay, had) {
      const steps = lay.step ? [lay.step] : []; const made = []; const taken = new Set();
      for (const x of lines) {
        const base0 = x.name || t('model.edit.alignment.name', { n: had.length + made.length + 1 }); let name = base0; for (let n = 2; taken.has(name); n++) name = `${base0} (${n})`; taken.add(name);
        const got = landxml.carried(x.a, lay.put, lay.lift, x.marks); const d = drafts.draftOf(got.a); const old = had.find((y) => y.name === name) || null;
        // Profile and cant end with the line: the last part takes what rounding leaves.
        const ending = (rows) => rows.map((v, i) => (i === rows.length - 1 ? Object.assign({}, v, { length: null }) : v)); const horizontal = d.horizontal.map((g) => Object.fromEntries(Object.entries(g).filter(([, v]) => given(v))));
        const args = { start: d.start, direction: d.direction, horizontal, start_height: d.vertical.length ? d.start_height : null, vertical: d.vertical.length ? ending(d.vertical) : null, cant: d.cant.length ? ending(d.cant) : null, rail_head_distance: d.cant.length ? d.rail_head_distance : null };
        // Where the crossfall and the width change, when the file has them from this app; a file that says nothing of it takes nothing away.
        const far = drafts.lengthOf(horizontal); const list = (kind) => { const rows = d.events.filter((e) => e.kind === kind).map((e) => ({ distance: Math.min(e.distance, far), side: e.side, value: e.value, transition: e.transition || null })); return rows.length ? rows : null; };
        const events = d.events.length ? { superelevation: list('superelevation'), width: list('width'), edges: null } : null;
        const referents = d.referents; const plain = referents.length === 1 && referents[0].increasing !== false;
        if (old) {
          // What the file lacks goes, when the model's line has it.
          for (const key of ['vertical', 'cant']) if (!args[key] && old.draft[key] && old.draft[key].length) args[key] = [];
          steps.push({ tool: 'edit_alignment', args: Object.assign({ id: old.ref, name: null, description: x.a.description || null }, args) }, { tool: 'set_stationing', args: { id: old.ref, referents } });
          if (events) steps.push({ tool: 'set_line_events', args: Object.assign({ id: old.ref }, events) });
        } else {
          const i = steps.length; steps.push({ tool: 'create_alignment', args: Object.assign({ name, description: x.a.description || null, start_station: plain ? referents[0].station : null }, args) });
          if (!plain) steps.push({ tool: 'set_stationing', args: (refs) => ({ id: refs[i], referents }) });
          if (events) steps.push({ tool: 'set_line_events', args: (refs) => Object.assign({ id: refs[i] }, events) });
        }
        made.push({ name, off: got.off, scale: got.scale, filled: d.filled, old });
      }
      return { steps, made };
    }

    /**
     * The dialog's content. @param {{got: any, place: any, had: any[], extent?: any}} o `extent` the model's box in its own coordinates
     * @returns {{node: HTMLElement, state: {way: string, on: boolean[]}, result: () => {steps: any[], made: any[]}, say: (text: string) => void, draw: () => void}}
     */
    function create(o) {
      const ways = waysOf(o.got, o.place); const state = { way: ways[0], on: o.got.lines.map((x) => !x.stops) }; const body = h('div', { class: 'dm-stack-sm' }); const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-landxml-error': '', hidden: true });
      const label = (crs) => geo.crsLabel(crs) || crs; const chosen = () => o.got.lines.filter((x, i) => state.on[i] && !x.stops);
      const result = () => { const list = chosen(); return list.length ? stepsOf(list, layOf(o.got, o.place, state.way, list[0]), o.had) : { steps: [], made: [] }; };
      const p = (text, more) => h('p', Object.assign({ class: 'dm-help dm-small', text }, more || {}));
      const list = (rows) => (rows.length ? h('ul', { class: 'dm-list dm-xs' }, rows.map((text) => h('li', { text }))) : null);
      function draw() {
        const away = (way) => awayOf(o.got, o.place, way, chosen(), o.extent); const far = away(state.way); const nearer = far > FAR ? ways.find((v) => v !== state.way && away(v) <= FAR) : null;
        const { made } = result(); let next = 0; const heights = o.got.heights || geo.compoundHeight(o.got.crs); const own = o.place ? o.place.vertical || geo.compoundHeight(o.place.crs) : '';
        replace(body,
          p(o.got.crs ? t('landxml.crs', { crs: label(o.got.crs) }) : t('landxml.crs.none'), { 'data-landxml-crs': o.got.crs }),
          ways.length > 1 ? basic.select(t('landxml.way'), ways.map((v) => ({ value: v, label: t('landxml.way.' + v) })), state.way, (v) => { state.way = v; draw(); }, { inline: '', title: t('landxml.way.tip'), 'data-landxml-way': '' }) : null,
          p(t(`landxml.way.${state.way}.about`, { crs: o.place ? label(o.place.crs) : label(o.got.crs) }), { 'data-landxml-about': state.way }),
          far > FAR ? p([t('landxml.far', { km: i18n.formatNumber(Math.round(far / 1000)) }), nearer ? t('landxml.far.try', { way: t('landxml.way.' + nearer) }) : t('landxml.far.check')].join(' '), { class: 'dm-warn dm-small', role: 'alert', 'data-landxml-far': String(Math.round(far / 1000)) }) : null,
          state.way === 'asis' && o.got.crs && o.place && !geo.knownCrs(o.got.crs) ? p(t('landxml.crs.unknown', { crs: label(o.got.crs) }), { class: 'dm-warn dm-small' }) : null,
          heights && own && heights.replace(/\W/g, '').toLowerCase() !== own.replace(/\W/g, '').toLowerCase() ? p(t('landxml.heights', { file: heights, model: own }), { class: 'dm-warn dm-small', 'data-landxml-heights': '' }) : null,
          o.got.lines.map((x, i) => {
            const on = state.on[i] && !x.stops; const m = on ? made[next++] : null; const line = x.stops ? null : alignment.lineOf(x.a); const sw = /** @type {any} */ (h('dm-switch', Object.assign({ label: x.name || t('align.unnamed', { id: i + 1 }), title: t('landxml.take.tip'), 'data-landxml-take': String(i) }, x.stops ? { disabled: '' } : {})));
            sw.checked = on; sw.addEventListener('change', () => { state.on[i] = !!sw.checked; draw(); });
            return h('div', { class: 'dm-stack-xs', 'data-landxml-line': x.name }, sw,
              line ? p([t('line.fact.length', { l: fmt(line.length) }), t('landxml.stations', { from: words.station(line.station(0)), to: words.station(line.station(line.length)) }), t(x.a.vertical.length ? 'landxml.profile' : 'landxml.noprofile', { n: x.a.vertical.length }), x.a.cant.length ? t('landxml.cant') : ''].filter(Boolean).join(' · '), { 'data-landxml-facts': '' }) : null,
              m && m.old ? p(t('landxml.old'), { 'data-landxml-old': '' }) : null,
              list(words.wordsOf(x.left).concat(m && m.filled.includes('profile') ? [t('landxml.filled')] : [], m && m.off > NEAR ? [t('landxml.off', { d: fmt(m.off) })] : [], m && m.scale !== 1 ? [t('landxml.scale', { k: fmt(m.scale, 8) })] : [])));
          }),
          o.got.left.length ? p(t('landxml.rest', { list: words.wordsOf(o.got.left).join(', ') }), { 'data-landxml-rest': '' }) : null, errorEl);
      }
      draw();
      return { node: body, state, result, draw, say: (text) => { errorEl.textContent = text; errorEl.hidden = !text; } };
    }
    /**
     * Reads a file and asks which of its lines to take. @param {File} file
     * @param {{place: any, had: any[], extent?: any, save: (steps: any[]) => string}} o save makes the steps and answers with the error's text, which keeps the dialog open
     * @returns {Promise<boolean>} whether lines were taken; throws when the file has none
     */
    async function open(file, o) {
      const { text } = await encoding.readText(file); const doc = await D.ensure(['import'], () => D.require('io/xml-scan')).then((xml) => xml.documentOf(text));
      const got = doc && landxml.parse(text, doc);
      if (!got) throw new Error(t('import.err.landxml'));
      if (!got.lines.length) throw new Error(t('landxml.err.nolines'));
      const f = create({ got, place: o.place, had: o.had, extent: o.extent });
      const check = () => { const { steps } = f.result(); const error = steps.length ? o.save(steps) : t('landxml.err.notaken'); f.say(error); return !error; };
      return !!(await overlays.dialog.open({ title: t('landxml.title', { file: file.name }), size: 'lg', body: f.node, actions: [{ label: t('common.cancel'), value: false }, { label: t('landxml.take'), variant: 'primary', value: true, primary: true, check }] }));
    }
    return { waysOf, layOf, awayOf, stepsOf, create, open };
  });
})();
