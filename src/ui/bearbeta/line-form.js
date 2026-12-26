// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Linje (P-82, core 1.62.0's create_alignment, edit_alignment and set_stationing, 1.109.0's set_line_events): an alignment's design parameters in one dialog, for
 * a line just drawn and for one there is. The elements in plan are a table, the profile is points where the tangents meet with the
 * length of the vertical curve there, the cant is a table in millimetres and the stations a table of distances; a line there is has where
 * the road's crossfall and width change too, and its edges, which are drawn beside it; the line in plan and
 * the profile are drawn as they will be. Only the parts that were changed become steps, so that the rest of a file's line stays as
 * its program wrote it. A line fitted to points shows how far they stand from it as it is changed (analysis/line-fit).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/line-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/alignment-draft', 'data/line-events', 'ui/bearbeta/line-event-diagram', 'data/alignment'], (base, basic, overlays, drafts, lineEvents, fallDiagram, alignment) => {
    const { h, t, i18n, replace } = base;
    const NS = 'http://www.w3.org/2000/svg'; const WIDTH = 640; const HEIGHT = 160; const PAD = 10;
    const given = (v) => v !== null && v !== undefined;
    const sign = () => i18n.formatNumber(0.5).charAt(1);
    /** A value in its field: to a millimetre, a small one to six decimals; the line keeps the whole number until another is written (P-2564). */
    const shown = (v) => (given(v) ? String(typeof v === 'number' && Number.isFinite(v) ? tidy(v, Math.abs(v) >= 1 ? 3 : 6) : v).replace('.', sign()) : '');
    const numberOf = (v) => { const x = String(given(v) ? v : '').replace(/\s/g, '').replace(',', '.').replace('−', '-'); return x === '' ? null : Number(x); };
    const fmt = (v, digits = 2) => i18n.formatNumber(v, { maximumFractionDigits: digits });
    const tidy = (v, n = 6) => Number(v.toFixed(n)) + 0;
    /** A draft's own form: the profile as points, and its copy to change. @param {any} draft data/alignment-draft's lists */
    function stateOf(draft) {
      const d = JSON.parse(JSON.stringify(Object.assign({ name: '', description: '', start: [0, 0], direction: 0, horizontal: [], start_height: null, vertical: [], cant: [], rail_head_distance: null, referents: [], events: [], edges: [], unknown: [], filled: [] }, draft)));
      for (const kind of lineEvents.KINDS) d[kind] = d.events.filter((x) => x.kind === kind).map(({ distance, side, value, transition }) => ({ distance, side, value, transition: transition || null })).sort((a, b) => a.distance - b.distance);
      const length = drafts.lengthOf(d.horizontal); const got = drafts.pointsOf(d.start_height, d.vertical, length);
      return Object.assign(d, { points: got.points, kind: got.kind });
    }
    /** A curve drawn into a box: [across, up] in their own units, both with one scale unless `free`; `beside` other lines there. */
    function drawn(points, label, free, dots, beside = []) {
      const svg = document.createElementNS(NS, 'svg');
      for (const [k, v] of Object.entries({ viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'dm-sketch', role: 'img', 'aria-label': label })) svg.setAttribute(k, v);
      if (points.length < 2) return svg;
      const box = [0, 1].map((i) => points.concat(...beside).reduce((b, p) => [Math.min(b[0], p[i]), Math.max(b[1], p[i])], [Infinity, -Infinity]));
      const span = box.map(([a, b]) => Math.max(b - a, 1e-6)); let k = [(WIDTH - 2 * PAD) / span[0], (HEIGHT - 2 * PAD) / span[1]];
      if (!free) k = [Math.min(...k), Math.min(...k)]; else k[1] = Math.min(k[1], k[0] * 1000);
      const put = (p) => [PAD + (WIDTH - 2 * PAD - span[0] * k[0]) / 2 + (p[0] - box[0][0]) * k[0], HEIGHT - PAD - (HEIGHT - 2 * PAD - span[1] * k[1]) / 2 - (p[1] - box[1][0]) * k[1]].map((v) => v.toFixed(1));
      for (const own of [points, ...beside]) { const line = document.createElementNS(NS, 'polyline'); line.setAttribute('class', 'dm-sketch-line'); line.setAttribute('points', own.map((p) => put(p).join(',')).join(' ')); svg.append(line); }
      for (const p of dots || []) { const c = document.createElementNS(NS, 'circle'); const [x, y] = put(p); for (const [a, v] of Object.entries({ cx: x, cy: y, r: '4', class: 'dm-sketch-node' })) c.setAttribute(a, v); svg.append(c); }
      return svg;
    }

    /**
     * The form of one line. @param {{draft: any, fresh: boolean, points?: any[]}} o points: those the line was fitted to (analysis/line-fit)
     * @returns {{node: HTMLElement, state: any, touched: Set<string>, result: () => {line: any, referents: any[]|null, events: any}, draw: () => void}}
     *   result: create_alignment's or edit_alignment's fields that were changed, the stations when they were, and set_line_events' lists that were; throws an error to show
     */
    function create(o) {
      const d = stateOf(o.draft); const was = JSON.parse(JSON.stringify(d)); const touched = /** @type {Set<string>} */ (new Set());
      const length = () => drafts.lengthOf(d.horizontal);
      const errorOf = (err) => (err && err.key ? t('line.err.' + err.key, { n: err.at }) : String((err && err.message) || err));
      const wrong = (key, n) => Object.assign(new Error(key), { key, at: n });
      const tables = h('div', { class: 'dm-stack-sm' }); const told = h('p', { class: 'dm-small', role: 'status', 'data-line-facts': '' }); const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-line-error': '', hidden: true });
      const planBox = h('div', { 'data-line-sketch': 'plan' }); const profileBox = h('div', { 'data-line-sketch': 'profile' }); const fallBox = h('div', { 'data-line-sketch': 'fall' });
      const pointsBox = o.points && o.points.length ? h('div', { class: 'dm-stack-xs', role: 'status', 'data-line-points': '' }) : null; let counted = 0;

      /** The line's segments in plan checked as the core checks them, in the person's words. */
      function planned() {
        if (!d.horizontal.length) throw wrong('noplan', 1);
        if (![d.start[0], d.start[1], d.direction].every(Number.isFinite)) throw wrong('number', 1);
        return d.horizontal.map((g, i) => {
          if (!(g.length > 0)) throw wrong('length', i + 1);
          // The corner where it begins; the first goes the line's own way.
          if (i && given(g.turn) && !(Math.abs(g.turn) <= 180)) throw wrong('turn', i + 1);
          const turn = i && g.turn ? { turn: g.turn } : {};
          const r = [g.start_radius, g.end_radius].map((v) => (given(v) && v !== 0 ? v : null));
          if (r.some((v) => v !== null && !Number.isFinite(v))) throw wrong('number', i + 1);
          if (g.type === 'line') return Object.assign({ type: 'line', length: g.length }, turn);
          if (g.type === 'arc') { if (r[0] === null) throw wrong('radius', i + 1); return Object.assign({ type: 'arc', length: g.length, start_radius: r[0] }, turn); }
          if (r[0] === r[1]) throw wrong('transition', i + 1);
          return Object.assign({ type: g.type, length: g.length, start_radius: r[0], end_radius: r[1] }, g.type === 'viennese' && g.gravity_height ? { gravity_height: g.gravity_height } : {}, turn);
        });
      }
      function profiled() {
        if (!d.points.length) return { start_height: null, vertical: [] };
        if (d.points.some((p) => ![p.at, p.height, p.curve || 0].every(Number.isFinite))) throw wrong('number', d.points.findIndex((p) => ![p.at, p.height, p.curve || 0].every(Number.isFinite)) + 1);
        return drafts.profileOf(d.points, length(), d.kind);
      }
      function canted() {
        let used = 0;
        return d.cant.map((c, i) => {
          const last = i === d.cant.length - 1; const bad = [...c.left, ...c.right].some((v) => !Number.isFinite(v));
          if (bad) throw wrong('number', i + 1);
          if (!last && !(c.length > 0)) throw wrong('length', i + 1);
          used += last ? 0 : c.length;
          if (used >= length()) throw wrong('cant', i + 1);
          const level = c.left[0] === c.left[1] && c.right[0] === c.right[1];
          if (level !== (c.type === 'constant')) throw wrong(level ? 'cant.same' : 'cant.constant', i + 1);
          return { type: c.type, length: last ? null : c.length, left: c.left.slice(), right: c.right.slice() };
        });
      }
      /** The whole line as it is now. */
      const whole = () => Object.assign({ start: d.start, direction: d.direction, horizontal: planned(), rail_head_distance: d.rail_head_distance }, profiled(), { cant: canted(), referents: d.referents, start_station: d.start_station });
      function stations() {
        const rows = d.referents.map((r, i) => { if (![r.distance, r.station].every(Number.isFinite)) throw wrong('number', i + 1); if (r.distance < 0 || r.distance > length() + 0.001) throw wrong('station', i + 1); return Object.assign({}, r); }).sort((a, b) => a.distance - b.distance);
        const twice = rows.findIndex((r, i) => i > 0 && r.distance - rows[i - 1].distance < 0.001);
        if (twice > 0) throw wrong('station.twice', twice + 1);
        return rows;
      }
      const kindsNow = () => lineEvents.KINDS.flatMap((kind) => d[kind].map((r) => Object.assign({ kind }, r)));
      /** The events and the edges checked as the core checks them, in the person's words. */
      function happenings() {
        for (const kind of lineEvents.KINDS) {
          d[kind].forEach((r, i) => {
            if (![r.distance, r.value].every((v) => typeof v === 'number' && Number.isFinite(v))) throw wrong('number', i + 1);
            if (r.distance < 0 || r.distance > length() + 0.001) throw wrong('event', i + 1);
            if (kind === 'width' ? r.value < 0 : Math.abs(r.value) > 1) throw wrong(kind + '.value', i + 1);
            if (d[kind].slice(0, i).some((y) => Math.abs(y.distance - r.distance) < 0.001 && (y.side === r.side || y.side === 'BOTH' || r.side === 'BOTH'))) throw wrong('event.twice', i + 1);
          });
        }
        for (const { side } of d.edges) {
          if (!lineEvents.rowsOf(kindsNow(), 'width', side).length) throw wrong('edge.nowidth.' + side, 1);
          const x = lineEvents.unsaid(kindsNow(), side);
          if (x) throw wrong(x.kind + '.unsaid', d[x.kind].findIndex((r) => r.distance === x.distance && r.side === x.side) + 1);
        }
        const out = /** @type {any} */ ({});
        for (const kind of lineEvents.KINDS) if (touched.has(kind)) out[kind] = d[kind].map((r, i) => ({ r, i })).sort((a, b) => a.r.distance - b.r.distance || a.i - b.i).map(({ r }) => ({ distance: r.distance, side: r.side, value: r.value, transition: r.transition || null }));
        if (touched.has('edges')) out.edges = d.edges.map((x) => ({ side: x.side, name: was.edges.some((y) => y.side === x.side) ? null : t('line.edge.name.' + x.side, { name: String(d.name || '').trim() }) }));
        return out;
      }
      function result() {
        const name = String(d.name || '').trim();
        if (!name) throw wrong('noname', 1);
        const all = whole(); const line = /** @type {any} */ ({});
        if (o.fresh || name !== was.name) line.name = name;
        const about = String(d.description || '').trim();
        if (o.fresh ? about : about !== was.description) line.description = about;
        const plan = o.fresh || touched.has('plan');
        if (plan) Object.assign(line, { start: all.start, direction: all.direction, horizontal: all.horizontal });
        // Profile and cant end where the line does, so a line of another length takes them along.
        const longer = plan && Math.abs(length() - drafts.lengthOf(was.horizontal)) > 1e-6;
        if (all.vertical.length ? o.fresh || touched.has('profile') || longer : was.points.length && touched.has('profile')) Object.assign(line, { vertical: all.vertical }, all.vertical.length ? { start_height: all.start_height } : {});
        if (all.cant.length ? o.fresh || touched.has('cant') || longer : was.cant.length && touched.has('cant')) {
          if (all.cant.length && !d.points.length) throw wrong('cant.noprofile', 1);
          if (all.cant.length && !(d.rail_head_distance > 0)) throw wrong('rail', 1);
          Object.assign(line, { cant: all.cant }, all.cant.length ? { rail_head_distance: d.rail_head_distance } : {});
        }
        if (o.fresh && given(d.start_station)) { if (!Number.isFinite(d.start_station)) throw wrong('number', 1); line.start_station = d.start_station; }
        const referents = !o.fresh && touched.has('stations') ? stations() : null;
        const events = o.fresh ? {} : happenings();
        if (!o.fresh && !Object.keys(line).length && !referents && !Object.keys(events).length) throw wrong('same', 1);
        return { line, referents, events: Object.keys(events).length ? events : null };
      }

      // ---- the fields ----
      const tip = (key) => ({ title: t(`line.${key}.tip`), 'data-line-field': key });
      function number(key, get, set, more) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('line.' + key), inputmode: 'decimal', value: shown(get()), inline: '' }, tip(key), more || {})));
        input.addEventListener('change', () => { set(numberOf(input.value)); draw(); });
        return input;
      }
      const words = (key) => { const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('line.' + key), value: d[key] || '', inline: '' }, tip(key)))); input.addEventListener('input', () => { d[key] = String(input.value || ''); }); return input; };
      /**
       * A table to change: a row for each of `rows`, a column for each of `cols` {key, get, set, kinds?: string[], say?: (kind) => string, fixed?: (i) => text|null}.
       * @param {string} part @param {any[]} rows @param {any[]} cols @param {(i: number) => void} add adds a row after i @param {(i: number) => boolean} [keeps] rows that stay
       */
      function table(part, rows, cols, add, keeps) {
        const change = (redraw) => { touched.add(part); if (redraw) fill(); draw(); };
        const cell = (row, i, c) => {
          const label = `${t(`line.${part}.${c.key}`)}, ${t('line.row', { n: i + 1 })}`; const own = { 'aria-label': label, 'data-line-cell': `${part}.${c.key}.${i}`, title: t(`line.${part}.${c.key}.tip`) };
          if (c.kinds) return basic.select('', c.kinds.map((v) => ({ value: v, label: c.say ? c.say(v) : t(`line.type.${v}`) })), c.get(row), (v) => { c.set(row, v); change(true); }, own);
          const text = c.fixed ? c.fixed(i) : null;
          if (text !== null) return h('span', { class: 'dm-small', 'data-line-cell': `${part}.${c.key}.${i}`, text });
          const input = /** @type {any} */ (h('dm-input', Object.assign({ inputmode: 'decimal', value: shown(c.get(row)), inline: '' }, own)));
          input.addEventListener('change', () => { c.set(row, numberOf(input.value)); change(false); });
          return input;
        };
        return h('div', { class: 'dm-stack-xs', 'data-line-table': part },
          rows.length ? h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, cols.map((c) => h('th', { scope: 'col', text: t(`line.${part}.${c.key}`) })), h('th', { scope: 'col' }, h('span', { class: 'dm-visually-hidden', text: t('line.act') })))),
            h('tbody', null, rows.map((row, i) => h('tr', null, cols.map((c) => h('td', null, cell(row, i, c))), h('td', null, h('div', { class: 'dm-row' },
              basic.button({ label: t('line.add'), icon: 'plus', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('line.add.tip'), 'data-line-add': `${part}.${i}`, onClick: () => { add(i); change(true); } }),
              keeps && keeps(i) ? null : basic.button({ label: t('line.remove'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('line.remove.tip'), 'data-line-remove': `${part}.${i}`, onClick: () => { rows.splice(i, 1); change(true); } })))))))) : null);
      }
      const starts = (part, make) => basic.button({ label: t(`line.${part}.start`), icon: 'plus', size: 'sm', variant: 'ghost', title: t(`line.${part}.start.tip`), 'data-line-start': part, onClick: () => { make(); touched.add(part); fill(); draw(); } });
      const clears = (part, make) => basic.button({ label: t(`line.${part}.clear`), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t(`line.${part}.clear.tip`), 'data-line-clear': part, onClick: () => { make(); touched.add(part); fill(); draw(); } });
      const part = (key, open, ...content) => h('details', Object.assign({ class: 'dm-more', 'data-line-part': key }, open ? { open: '' } : {}), h('summary', { text: t('line.part.' + key) }), h('div', { class: 'dm-stack-sm' }, content.filter(Boolean)));
      function fill() {
        const open = (key, first) => { const el = /** @type {any} */ (tables.querySelector(`[data-line-part="${key}"]`)); return el ? el.open : first; };
        const spread = { plan: open('plan', true), points: open('points', true), profile: open('profile', true), cant: open('cant', d.cant.length > 0), stations: open('stations', o.fresh), events: open('events', false) };
        const size = (key) => ({ key, get: (r) => (Number.isFinite(r[key]) ? tidy(r[key], 3) : r[key]), set: (r, v) => { r[key] = v; } }); const pair = (key, side, k) => ({ key, get: (r) => (Number.isFinite(r[side][k]) ? tidy(r[side][k] * 1000, 3) : null), set: (r, v) => { r[side][k] = v === null ? NaN : v / 1000; } });
        const end = d.points.length - 1; const at = (i) => (i === 0 ? '0' : i === end ? fmt(length(), 3) : null);
        const plan = (key, get, set) => number(key, get, (v) => { set(v === null ? NaN : v); touched.add('plan'); });
        const none = (row, key) => { const g = d.horizontal[row]; return g.type === 'line' ? '–' : key === 'end_radius' && g.type === 'arc' ? '=' : null; };
        /** The events of a kind: where along the line, on which side, the value and the way there from the event before. */
        const happens = (kind, k, ways) => h('div', { class: 'dm-stack-xs' }, h('h4', { text: t('line.part.' + kind) }),
          table(kind, d[kind], [size('distance'), { key: 'side', kinds: ['BOTH', 'LEFT', 'RIGHT'], say: (v) => t('line.side.' + v), get: (r) => r.side, set: (r, v) => { r.side = v; } },
            { key: 'value', get: (r) => (Number.isFinite(r.value) && r.value !== null ? tidy(r.value * k, 3) : null), set: (r, v) => { r.value = v === null ? null : tidy(v / k, 9); } },
            { key: 'transition', kinds: ways, say: (v) => t('line.way.' + (v || 'none')), get: (r) => r.transition || '', set: (r, v) => { r.transition = v || null; } }],
          (i) => { const r = d[kind][i]; d[kind].splice(i + 1, 0, { distance: null, side: r.side, value: r.value, transition: 'LINEAR' }); }),
          d[kind].length ? null : starts(kind, () => { d[kind].push({ distance: 0, side: 'BOTH', value: null, transition: null }); }));
        const edge = (side) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('line.edge.' + side), title: t('line.edge.tip'), 'data-line-edge': side })); sw.checked = d.edges.some((x) => x.side === side);
          sw.addEventListener('change', () => { d.edges = d.edges.filter((x) => x.side !== side).concat(sw.checked ? [was.edges.find((x) => x.side === side) || { side }] : []).sort((a, b) => (a.side < b.side ? -1 : 1)); touched.add('edges'); draw(); });
          return sw;
        };
        replace(tables,
          part('plan', spread.plan, planBox, h('div', { class: 'dm-row-wrap' }, plan('x', () => d.start[0], (v) => { d.start[0] = v; }), plan('y', () => d.start[1], (v) => { d.start[1] = v; }), plan('direction', () => d.direction, (v) => { d.direction = v; })),
            d.moved ? h('p', { class: 'dm-help dm-small', text: t('line.moved') }) : null, (d.junctions || []).length ? h('p', { class: 'dm-warn dm-small', 'data-line-junctions': String(d.junctions.length), text: t('line.junctions', { names: d.junctions.join(', ') }) }) : null,
            table('plan', d.horizontal, [{ key: 'type', kinds: Object.keys(drafts.PLAN), get: (r) => r.type, set: (r, v) => { r.type = v; if (v === 'line') { delete r.start_radius; delete r.end_radius; } else if (v === 'arc') { r.start_radius = r.start_radius || r.end_radius || 200; delete r.end_radius; } } }, size('length'),
              Object.assign(size('start_radius'), { fixed: (i) => none(i, 'start_radius') }), Object.assign(size('end_radius'), { fixed: (i) => none(i, 'end_radius') }), Object.assign(size('turn'), { set: (r, v) => { if (v === null) delete r.turn; else r.turn = v; }, fixed: (i) => (i ? null : '–') })],
            (i) => { d.horizontal.splice(i + 1, 0, { type: 'line', length: 50 }); }, () => d.horizontal.length === 1)),
          pointsBox ? part('points', spread.points, pointsBox) : null,
          part('profile', spread.profile, profileBox,
            d.points.length ? basic.select(t('line.profile.kind'), ['parabola', 'arc'].map((v) => ({ value: v, label: t('line.profile.kind.' + v) })), d.kind, (v) => { d.kind = v; touched.add('profile'); draw(); }, Object.assign({ inline: '' }, tip('profile.kind'))) : h('p', { class: 'dm-help dm-small', text: t('line.profile.none') }),
            d.points.length ? table('profile', d.points, [Object.assign(size('at'), { fixed: at }), size('height'), Object.assign(size('curve'), { set: (r, v) => { r.curve = v || 0; }, fixed: (i) => (i === 0 || i === end ? '–' : null) }), { key: 'gradient', get: () => null, set: () => {}, fixed: () => '' }],
              (i) => { const a = d.points[Math.min(i, end - 1)]; const b = d.points[Math.min(i, end - 1) + 1]; d.points.splice(Math.min(i, end - 1) + 1, 0, { at: tidy((a.at + b.at) / 2, 3), height: tidy((a.height + b.height) / 2, 3), curve: 0 }); }, (i) => i === 0 || i === end) : null,
            d.points.length ? clears('profile', () => { d.points = []; }) : starts('profile', () => { d.points = [{ at: 0, height: 0, curve: 0 }, { at: length(), height: 0, curve: 0 }]; })),
          part('cant', spread.cant, h('p', { class: 'dm-help dm-small', text: t('line.cant.about') }),
            d.cant.length ? number('rail', () => d.rail_head_distance, (v) => { d.rail_head_distance = v; touched.add('cant'); }) : null,
            d.cant.length ? table('cant', d.cant, [{ key: 'type', kinds: Object.keys(drafts.CANT), get: (r) => r.type, set: (r, v) => { r.type = v; } }, Object.assign(size('length'), { fixed: (i) => (i === d.cant.length - 1 ? t('line.rest') : null) }), pair('left0', 'left', 0), pair('left1', 'left', 1), pair('right0', 'right', 0), pair('right1', 'right', 1)],
              (i) => { const c = d.cant[i]; const rest = i === d.cant.length - 1; const left = length() - d.cant.slice(0, -1).reduce((a, x) => a + (x.length || 0), 0); if (rest) c.length = tidy(Math.max(left / 2, 0.001), 3); d.cant.splice(i + 1, 0, { type: 'constant', length: 20, left: [c.left[1], c.left[1]], right: [c.right[1], c.right[1]] }); }) : null,
            d.cant.length ? clears('cant', () => { d.cant = []; }) : starts('cant', () => { d.cant = [{ type: 'constant', length: null, left: [0, 0], right: [0, 0] }]; if (!d.rail_head_distance) d.rail_head_distance = 1.5; })),
          o.fresh ? part('stations', spread.stations, number('station', () => d.start_station, (v) => { d.start_station = v; }))
            : part('stations', spread.stations, table('stations', d.referents, [size('distance'), size('station'), Object.assign(size('incoming_station'), { set: (r, v) => { if (v === null) delete r.incoming_station; else r.incoming_station = v; } })],
              (i) => { const r = d.referents[i]; const next = tidy(Math.min(r.distance + 100, length()), 3); d.referents.splice(i + 1, 0, { distance: next, station: tidy(r.station + (next - r.distance) * (r.increasing === false ? -1 : 1), 3) }); }),
              d.referents.length ? null : starts('stations', () => { d.referents.push({ distance: 0, station: 0 }); })),
          o.fresh ? null : part('events', spread.events, h('p', { class: 'dm-help dm-small', text: t('line.events.about') }), fallBox, happens('superelevation', 100, ['', 'LINEAR']), happens('width', 1, ['', 'LINEAR', 'CONST']), h('div', { class: 'dm-row-wrap' }, ['LEFT', 'RIGHT'].map(edge))));
      }
      /** How far the points the line came from stand from it as it is now; nothing while it cannot be worked out. @param {any} line */
      async function against(line) {
        if (!pointsBox) return; const mine = ++counted; if (!line) { replace(pointsBox, h('p', { class: 'dm-help dm-small', text: t('line.points.none') })); return; }
        const got = await D.require('analysis/line-fit').deviationsOf(line, /** @type {any[]} */ (o.points)); if (mine !== counted) return; const fit = D.require('ui/bearbeta/line-fit-form');
        replace(pointsBox, h('p', { class: 'dm-small', 'data-line-points-most': String(got.most), text: got.most === null ? t('line.points.beside') : t('line.points.fit', { middle: fit.mm(got.middle), most: fit.mm(got.most) }) }), got.beyond && got.most !== null ? h('p', { class: 'dm-help dm-small', text: t('linefit.beyond', { n: fmt(got.beyond, 0) }) }) : null,
          ...(got.most === null ? [] : fit.standing(Object.assign({ line, elements: line.plan }, got))));
      }
      /** The two drawings, the facts and what is wrong; the fields stay, so that the focus does. */
      function draw() {
        const l = length();
        if (d.points.length) { d.points[d.points.length - 1].at = l; const last = tables.querySelector(`[data-line-cell="profile.at.${d.points.length - 1}"]`); if (last) last.textContent = fmt(l, 3); }
        let line = null; let error = '';
        try { line = drafts.lineOf(whole()); if (!o.fresh && touched.has('stations')) stations(); if (!o.fresh) happenings(); } catch (err) { error = errorOf(err); }
        d.points.forEach((p, i) => { const el = tables.querySelector(`[data-line-cell="profile.gradient.${i}"]`); const before = d.points[i - 1]; if (el) el.textContent = before && p.at > before.at ? `${fmt((p.height - before.height) / (p.at - before.at) * 100, 2)} %` : '–'; });
        if (line) {
          const points = line.points(Math.max(0.5, line.length / 300)); const heights = points.filter((p) => p.z !== null);
          const edges = o.fresh ? [] : d.edges.map((x) => lineEvents.edgeOf(line, kindsNow(), x.side, Math.max(0.5, line.length / 300))).filter(Boolean).map((pts) => pts.map((p) => [p.x, p.y]));
          replace(planBox, drawn(points.map((p) => [p.x, p.y]), t('line.sketch.plan'), false, [points[0]].map((p) => [p.x, p.y]), edges));
          replace(profileBox, heights.length ? drawn(heights.map((p) => [p.distance, p.z]), t('line.sketch.profile'), true, d.points.map((p) => [p.at, p.height]).filter((p) => p[1] >= Math.min(...heights.map((q) => q.z)) - 1e-6 && p[1] <= Math.max(...heights.map((q) => q.z)) + 1e-6)) : null);
          const own = /** @type {any} */ (line); replace(fallBox, o.fresh ? null : fallDiagram.draw(kindsNow(), own.length, (x) => alignment.stationText(own.station(x), (v) => fmt(v, 3))));
          const radii = line.plan.flatMap((g) => [g.k0, g.k1]).filter(Boolean).map((k) => Math.abs(1 / k)); const steep = line.profile.flatMap((v) => [v.g0, v.g1]).map(Math.abs);
          told.textContent = [t('line.fact.length', { l: fmt(line.length) }), radii.length ? t('line.fact.radius', { r: fmt(Math.min(...radii), 1) }) : '', steep.length ? t('line.fact.gradient', { g: fmt(Math.max(...steep) * 100) }) : ''].filter(Boolean).join(' · ');
        }
        errorEl.textContent = error; errorEl.hidden = !error; void against(line);
      }
      const node = h('div', { class: 'dm-stack-sm', 'data-line-form': o.fresh ? 'new' : 'edit' }, h('div', { class: 'dm-row-wrap' }, words('name'), words('description')),
        d.unknown.length ? h('p', { class: 'dm-warn dm-small', 'data-line-unknown': '', text: t('line.unknown', { types: d.unknown.join(', ') }) }) : null,
        d.filled.map((part) => h('p', { class: 'dm-muted dm-small', 'data-line-filled': part, text: t('line.filled.' + part) })), tables, told, errorEl);
      fill(); draw();
      const say = (text) => { errorEl.textContent = text; errorEl.hidden = !text; };
      return { node, state: d, touched, result, draw, fill, say, errorOf };
    }

    /**
     * Asks for the line. @param {{draft: any, fresh: boolean, points?: any[], save: (got: {line: any, referents: any[]|null, events: any}) => Promise<string>|string}} o save
     *   makes the steps and answers with the error's text, which keeps the dialog open
     * @returns {Promise<boolean>} whether it was saved
     */
    async function open(o) {
      const f = create(o);
      const check = async () => { try { const error = await o.save(f.result()); f.say(error || ''); return !error; } catch (err) { f.say(f.errorOf(err)); return false; } };
      return !!(await overlays.dialog.open({ title: t(o.fresh ? 'line.title.new' : 'line.title.edit', { name: o.draft.name || '' }), size: 'lg', body: f.node,
        actions: [{ label: t('common.cancel'), value: false }, { label: t(o.fresh ? 'line.save.new' : 'line.save.edit'), variant: 'primary', value: true, primary: true, check }] }));
    }
    /**
     * Changes a line there is: edit_alignment with what was changed, set_stationing with the stations and set_line_events with the crossfall, the width and the edges. @param {{ref: any, name: string, draft: any}} x
     * @param {(tool: string, args: any) => Promise<any>|any} add answers with {error}, in the app's words, when the step is refused
     */
    const edit = (x, add, sent = '', placed = '') => open({ draft: x.draft, fresh: false, save: async (got) => {
      const none = { name: null, description: null, start: null, direction: null, horizontal: null, start_height: null, vertical: null, cant: null, rail_head_distance: null };
      // Pressed again when only a later step was refused: those before it are there already.
      const line = JSON.stringify(got.line);
      if (Object.keys(got.line).length && line !== sent) { const out = (await add('edit_alignment', Object.assign({ id: x.ref }, none, got.line))) || {}; if (out.error) return out.error; sent = line; }
      const marks = JSON.stringify(got.referents);
      if (got.referents && marks !== placed) { const out = (await add('set_stationing', { id: x.ref, referents: got.referents })) || {}; if (out.error) return out.error; placed = marks; }
      if (got.events) { const out = (await add('set_line_events', Object.assign({ id: x.ref, superelevation: null, width: null, edges: null }, got.events))) || {}; if (out.error) return out.error; }
      return '';
    } });
    return { create, open, edit, stateOf };
  });
})();
