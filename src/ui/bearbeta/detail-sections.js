// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two sections of the model view's inspector for what the tables do not hold (data/ifc-details), each read when it is unfolded
 * and kept while the file is the same:
 *
 * - Linjeföring (P-82): the model's alignments. The one chosen is drawn in the view with its stations (the others as lines), its
 *   length, radii and gradients are listed with its segments, the camera goes to it, also straight from above, and it is saved as a
 *   table of points with a chart of its profile.
 * - Rumsgränser (P-83): the boundaries of the room or the element chosen, by level, with their side and area, outlined in the view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/detail-sections', ['ui/base', 'ui/basic', 'data/ifc-step', 'data/alignment', 'data/line-events', 'data/datasets', 'viz/charts', 'viz/vega-builder', 'ui/bearbeta/line-event-diagram'], (base, basic, ifcStep, alignment, lineEvents, datasets, charts, builder, fallDiagram) => {
    const { h, t, i18n, replace } = base;
    /** The most rows shown of a list; the rest are counted. */
    const MOST = 60;
    const n = (v, digits = 2) => i18n.formatNumber(v, { maximumFractionDigits: digits });
    const m = (v, digits = 2) => n(v, digits) + ' m';
    const kv = (items) => { const x = /** @type {any} */ (h('dm-kv')); x.items = items.filter(Boolean); return x; };
    const typeText = (type) => (i18n.has('align.type.' + type) ? t('align.type.' + type) : type || t('align.type.other'));
    const station = (v) => alignment.stationText(v, (x) => n(x, 3));
    const more = (all) => (all > MOST ? h('p', { class: 'dm-help dm-small', text: t('align.more', { n: n(all - MOST, 0) }) }) : null);

    /**
     * @param {{source: () => {key: string, bytes: () => Promise<Uint8Array|null>}|null, element: () => number|null, handle: () => any, plan?: () => any,
     *   redraw: () => void, select: (id: number) => void, dataset: () => any, saved: (made: any, text: string) => void,
     *   failed: (text: string) => void, edit?: (a: any) => void, write?: (tool: string, args: any) => void}} o the file shown, the element chosen alone, the drawing, `redraw` to draw the view's lines
     *   again (`lines()` here among them); `edit` opens a line's dialog, and `write` makes the change set's step (both left out: no buttons)
     */
    function create(o) {
      /** What a section reads, with its latest answer. @type {Record<string, {el: HTMLElement, asked: string, got: any, error: string}>} */
      const parts = {};
      for (const what of ['alignments', 'bounds']) parts[what] = { el: h('div', { class: 'dm-stack-sm', 'data-model-details': what }), asked: '', got: null, error: '' };
      const st = { line: 0, show: true, outline: true, swept: 0 };
      const opened = (what) => { const fold = /** @type {any} */ (parts[what].el.closest('dm-collapsible')); return !fold || fold.open; };

      /** Reads a section's part of the file when it is unfolded and not read. @param {'alignments'|'bounds'} what */
      async function sync(what) {
        const part = parts[what]; const src = o.source(); const id = what === 'bounds' ? o.element() : null;
        if (!src || (what === 'bounds' && id === null)) { if (part.got) { part.got = null; part.asked = ''; o.redraw(); } return; }
        if (!opened(what)) { if (what === 'bounds' && part.got) { part.got = null; part.asked = ''; o.redraw(); } return; }
        const question = `${src.key}|${id}`;
        if (part.asked === question) return;
        part.asked = question; part.error = '';
        if (!part.got) replace(part.el, h('p', { class: 'dm-help dm-small', text: t('align.reading') }));
        try {
          const got = await ifcStep.details(what, src.key, src.bytes, id === null ? undefined : id);
          if (part.asked !== question) return;
          if (what === 'alignments') st.swept = got.swept || 0;
          part.got = what === 'alignments' ? got.alignments.map((a) => ({ a, line: alignment.lineOf(a) })) : got[what];
        } catch (err) {
          if (part.asked !== question) return;
          part.asked = ''; part.got = null; part.error = String((err && err.message) || err);
          D.log('details', err);
        }
        draw(what);
        o.redraw();
      }
      function draw(what) {
        const part = parts[what];
        if (part.error) { replace(part.el, h('p', { class: 'dm-error dm-small', text: part.error })); return; }
        if (part.got) replace(part.el, ...(what === 'alignments' ? drawLines(part.got) : drawBounds(part.got)).filter(Boolean));
      }

      // ---- Linjeföring -------------------------------------------------------------------------------------------------------
      const nameOf = (x) => x.a.name || t('align.unnamed', { id: x.a.id });
      const chosen = () => { const list = parts.alignments.got || []; return list[st.line] || list[0] || null; };
      const swatch = (label, checked, attrs, fn) => { const sw = /** @type {any} */ (h('dm-switch', Object.assign({ label }, attrs))); sw.checked = checked; sw.addEventListener('change', () => fn(sw.checked)); return sw; };
      function drawLines(list) {
        if (!list.length) return [h('p', { class: 'dm-help dm-small', text: t('align.none') })];
        const x = chosen(); const line = x.line;
        const out = [list.length > 1 ? basic.select(t('align.line'), list.map((y, i) => ({ value: String(i), label: nameOf(y) })), String(list.indexOf(x)), (v) => { st.line = Number(v); draw('alignments'); o.redraw(); }, { title: t('align.line.tip'), 'data-align-line': '' }) : h('h4', { text: nameOf(x) })];
        if (!line && x.a.edge) return out.concat(h('p', { class: 'dm-help dm-small', 'data-align-edge': x.a.edge.side, text: t('align.edge.' + x.a.edge.side, { line: x.a.edge.line }) }));
        if (!line && x.a.offset) return out.concat(h('p', { class: 'dm-help dm-small', 'data-align-offset': '', text: t('align.offset', { line: x.a.offset.name }) }));
        if (!line && x.a.space) return out.concat(h('p', { class: 'dm-help dm-small', 'data-align-space': String(x.a.space.length), text: t('align.space', { n: n(x.a.space.length, 0) }) }));
        if (!line) return out.concat(h('p', { class: 'dm-help dm-small', 'data-align-empty': '', text: t('align.noplan') }));
        const radii = line.plan.flatMap((g) => [g.k0, g.k1]).filter(Boolean).map((k) => Math.abs(1 / k)); const steep = line.profile.flatMap((v) => [v.g0, v.g1]);
        const steepest = steep.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
        out.push(swatch(t('align.show'), st.show, { title: t('align.show.tip'), 'data-align-show': '' }, (on) => { st.show = on; o.redraw(); }),
          h('div', { 'data-align-facts': String(Math.round(line.length * 1000) / 1000) }, kv([
            { label: t('align.length'), value: m(line.length) },
            { label: t('align.stations'), value: `${station(line.station(0))} – ${station(line.station(line.length))}` },
            x.a.shared ? { label: t('align.shared'), value: x.a.shared } : null,
            radii.length ? { label: t('align.radius'), value: m(Math.min(...radii), 1) } : null,
            line.profile.length ? { label: t('align.gradient'), value: n(steepest * 100, 2) + ' %' } : null,
          ])),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('align.fit'), icon: 'search', size: 'sm', title: t('align.fit.tip'), 'data-align-fit': '', onClick: () => fit(false) }),
            basic.button({ label: t('align.top'), icon: 'map', size: 'sm', title: t('align.top.tip'), 'data-align-top': '', onClick: () => fit(true) }),
            basic.button({ label: t('align.save'), icon: 'table', size: 'sm', title: t('align.save.tip'), 'data-align-save': '', onClick: () => save() }),
            o.edit && !x.a.shared ? basic.button({ label: t('align.edit'), icon: 'pencil', size: 'sm', title: t('align.edit.tip'), 'data-align-edit': '', onClick: () => /** @type {any} */ (o.edit)(x.a) }) : null));
        if (st.swept) out.push(h('p', { class: 'dm-help dm-small', 'data-align-swept': String(st.swept), text: t('align.swept', { n: n(st.swept, 0) }) }));
        if (!line.profile.length) out.push(h('p', { class: 'dm-help dm-small', text: t('align.noprofile') }));
        if (!line.stations) out.push(h('p', { class: 'dm-help dm-small', text: t('align.nostations') }));
        if (!x.a.placed) out.push(h('p', { class: 'dm-warn dm-small', text: t('align.unplaced') }));
        if ((x.a.junctions || []).length) out.push(h('p', { class: 'dm-help dm-small', 'data-align-junctions': String(x.a.junctions.length), text: t('line.junctions', { names: x.a.junctions.map((j) => j.name || '#' + j.id).join(', ') }) }));
        if (line.gap > 0.01) out.push(h('p', { class: 'dm-warn dm-small', 'data-align-gap': '', text: t('align.gap', { d: m(line.gap, 3) }) }));
        const row = (from, length, text) => ({ label: station(line.station(from)), value: `${text}, ${m(length)}` });
        const radius = (k) => (k ? 'R ' + n(Math.abs(1 / k), 1) : '∞');
        out.push(h('details', { class: 'dm-more', 'data-align-plan': String(line.plan.length) }, h('summary', { text: t('align.plan', { n: line.plan.length }) }),
          kv(line.plan.slice(0, MOST).map((g) => row(g.from, g.length, typeText(g.type) + (g.k0 || g.k1 ? ` ${g.k0 === g.k1 ? radius(g.k0) : radius(g.k0) + ' → ' + radius(g.k1)}` : '')))), more(line.plan.length)));
        if (line.profile.length) out.push(h('details', { class: 'dm-more', 'data-align-profile': String(line.profile.length) }, h('summary', { text: t('align.profile', { n: line.profile.length }) }),
          kv(line.profile.slice(0, MOST).map((v) => row(v.from, v.length, `${typeText(v.type)} ${n(v.g0 * 100)}${v.g0 === v.g1 ? '' : ' → ' + n(v.g1 * 100)} %`))), more(line.profile.length)));
        if (line.cants.length) out.push(h('details', { class: 'dm-more', 'data-align-cant': String(line.cants.length) }, h('summary', { text: t('align.cant', { n: line.cants.length }) }),
          kv(line.cants.slice(0, MOST).map((c) => row(c.from, c.length, t('align.cant.row', { left: n(c.left0 * 1000, 1) + (c.left0 === c.left1 ? '' : ' → ' + n(c.left1 * 1000, 1)), right: n(c.right0 * 1000, 1) + (c.right0 === c.right1 ? '' : ' → ' + n(c.right1 * 1000, 1)) })))), more(line.cants.length)));
        const events = x.a.events || []; const said = (kind, k, unit) => events.filter((e) => e.kind === kind && e.distance !== null && e.value !== null).map((e) => ({ label: station(line.station(e.distance)), value: `${n(e.value * k, 3)} ${unit}, ${t('line.side.' + e.side)}${e.transition ? ', ' + t('line.way.' + e.transition) : ''}` }));
        for (const [kind, k, unit] of /** @type {Array<[string, number, string]>} */ ([['superelevation', 100, '%'], ['width', 1, 'm']])) {
          const rows = said(kind, k, unit);
          if (rows.length) out.push(h('details', { class: 'dm-more', ['data-align-' + kind]: String(rows.length) }, h('summary', { text: `${t('line.part.' + kind)} (${n(rows.length, 0)})` }), kind === 'superelevation' ? fallDiagram.draw(events, line.length, (d) => station(line.station(d))) : null, kv(rows.slice(0, MOST)), more(rows.length)));
        }
        return out;
      }
      /** A line's step between points: a metre on a short one, never more than two thousand points. */
      const stepOf = (line) => Math.max(1, Math.ceil(line.length / 2000));
      const xyz = (p) => [p.x, p.y, p.flat];
      /** The step a line is drawn with: a decimetre on a short one, so that a tight curve is round. */
      const drawStep = (line) => Math.max(0.1, line.length / 2000);
      function fit(top) {
        const x = chosen(); const view = o.handle(); const plan = o.plan ? o.plan() : null;
        if (x && x.line && plan && plan.fitRoute) { if (!st.show) { st.show = true; draw('alignments'); o.redraw(); } const { toStorey } = D.require('ui/bearbeta/model-tools'); plan.fitRoute(x.line.points(stepOf(x.line)).map((p) => toStorey(plan.frame, xyz(p)).slice(0, 2))); return; }
        if (!x || !x.line || !view || !view.fitPoints) return;
        if (!st.show) { st.show = true; draw('alignments'); o.redraw(); }
        view.fitPoints(x.line.points(stepOf(x.line)).map(xyz), { top });
      }
      /** *Som tabell och profil*: the line's points as a dataset, and a line chart of the height over the distance. */
      async function save() {
        const x = chosen(); const ds = o.dataset();
        if (!x || !x.line || !ds) return null;
        try {
          const name = t('align.saved.name', { line: nameOf(x), model: ds.name }); const step = stepOf(x.line) * (x.line.length > 200 ? 10 : 1);
          const rows = alignment.rowsOf(nameOf(x), x.line, step, typeText, (v) => n(v, 3));
          const made = await datasets.create({ name, columns: alignment.COLUMNS.map((c) => Object.assign({}, c)), rows, source: { kind: 'derived', beside: true, alignment: { datasetId: ds.id, guid: x.a.guid, step } } });
          let chart = null;
          if (x.line.profile.length) {
            const cols = await datasets.columns(made.id); const col = (c) => cols.find((y) => y.name === c); const state = builder.defaultState('line', cols);
            state.x = builder.channel(col('langd_m'), { title: t('align.axis.length') }); state.y = builder.channel(col('hojd_m'), { aggregate: 'none', title: t('align.axis.height') }); state.color = null; state.points = false;
            const c = charts.create('vega', made, name); c.vega.type = 'line'; c.vega.state = state;
            chart = await charts.save(c);
          }
          o.saved({ dataset: made, chart }, t('align.saved', { name, n: n(rows.length, 0) }));
          return { dataset: made, chart };
        } catch (err) { D.log('details', err); o.failed(String((err && err.message) || err)); return null; }
      }

      // ---- Rumsgränser -------------------------------------------------------------------------------------------------------
      function drawBounds(list) {
        const write = o.write ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('bounds.write'), icon: 'wand-sparkles', size: 'sm', title: t('bounds.write.tip'), 'data-bounds-write': '2', onClick: () => /** @type {any} */ (o.write)('compute_space_boundaries', { spaces: null, level: 2 }) })) : null;
        if (!list.length) return [h('p', { class: 'dm-help dm-small', 'data-bounds-none': '', text: t('bounds.none') }), write];
        const me = o.element(); const out = [swatch(t('bounds.outline'), st.outline, { title: t('bounds.outline.tip'), 'data-bounds-outline': '' }, (on) => { st.outline = on; o.redraw(); })];
        for (const level of [2, 1, 0]) {
          const those = list.filter((b) => b.level === level);
          if (!those.length) continue;
          const measured = those.filter((b) => b.area !== null);
          out.push(h('h4', { text: t('bounds.level.' + level, { n: n(those.length, 0) }) }),
            measured.length ? h('p', { class: 'dm-help dm-small', 'data-bounds-area': String(level), text: t('bounds.sum', { area: n(measured.reduce((a, b) => a + b.area, 0)) + ' m²', n: n(measured.length, 0) }) }) : null,
            h('ul', { class: 'dm-plan-provisions', 'data-bounds-level': String(level) }, those.slice(0, MOST).map((b) => {
              const other = b.space && b.space.id === me ? b.element : b.space;
              const said = [b.type, b.virtual ? t('bounds.virtual') : '', i18n.has('bounds.side.' + b.side) ? t('bounds.side.' + b.side) : '', b.area === null ? '' : n(b.area) + ' m²'].filter(Boolean).join(' · ');
              return h('li', { 'data-bounds': String(b.id) }, other && !b.virtual ? basic.button({ label: `${other.name || other.cls}`, size: 'sm', variant: 'ghost', title: t('bounds.select.tip', { cls: other.cls }), 'data-bounds-select': String(other.id), onClick: () => o.select(other.id) }) : h('span', { text: other ? other.name || other.cls : t('bounds.open') }),
                h('span', { class: 'dm-help dm-small', text: ' ' + said }));
            })), more(those.length));
        }
        if (write) out.push(write);
        return out;
      }

      /** The points in space of a line without a design of its own, null when they are not read. @param {any} y */
      function spaced(y) {
        if (y.a.space) return y.a.space;
        const base = y.a.offset ? (parts.alignments.got || []).find((/** @type {any} */ z) => z.a.id === y.a.offset.of) : null;
        return base && base.line ? lineEvents.offsetOf(base.line, y.a.offset.at, drawStep(base.line)).map(xyz) : null;
      }
      /** The lines these sections add to the view's (viz/model-draw setGrids), in the model's coordinates; `what` alignments: those alone. @param {string} [what] */
      function lines(what) {
        const out = []; const list = st.show ? parts.alignments.got || [] : []; const x = chosen();
        for (const y of list) if (y.line) out.push({ solid: y === x ? 'accent' : 'muted', pts: y.line.points(drawStep(y.line)).map(xyz), marks: y === x ? alignment.marksOf(y.line).map((p) => ({ at: xyz(p), text: station(p.station) })) : [] });
        // A line without a design, as its curve is saved: a road's edge or another at distances from a line, or one through points.
        for (const y of list) if (!y.line) { const pts = spaced(y); if (pts) out.push({ solid: y === x ? 'accent' : 'muted', pts, marks: [] }); }
        if (st.outline && what !== 'alignments') for (const b of parts.bounds.got || []) for (const ring of b.rings) out.push({ solid: 'accent', pts: ring.concat([ring[0]]) });
        return out;
      }
      /** Another model: nothing read. */
      function reset() { for (const p of Object.values(parts)) { p.asked = ''; p.got = null; p.error = ''; replace(p.el); } st.line = 0; }
      return { parts, state: st, sync, lines, reset, save, fit };
    }
    return { create };
  });
})();
