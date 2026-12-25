// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Vägmarkering under Väg och spår (Väg 17, core 1.110.0's create_surface_feature, IFC 4.3): a line painted on the element that is marked,
 * such as a road's surface course, whole or in dashes with gaps between two clicks on an alignment or all along it, so far beside the line
 * or beside the road's edge (data/line-events), by the measures of the country's rules for the kind of road where they are known
 * (data/rulesets `marking`, P-2173); a symbol or a line across of the same rules, set where the road line is clicked (data/road-symbols);
 * a row of arrows and an area no one may drive on (data/road-hatch) by those rules too; or an area drawn corner by corner. It takes the heights of the element's own surface (data/road-marking), so it follows curves and the
 * crossfall, and is refused where the surface does not reach; a hole in the surface is left unpainted. The colour is a material with its
 * look and Pset_RoadMarkingCommon's MaterialColour. What `line-tools` lends it: its fields, lines and the elements marked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/road-marking-tool', ['ui/base', 'ui/basic', 'data/alignment', 'data/line-events', 'data/road-marking', 'data/road-masses', 'data/road-symbols', 'data/road-hatch', 'data/ruleset-choice'], (base, basic, alignment, lineEvents, marking, roadMasses, symbols, roadHatch, choice) => {
    const { t, i18n } = base;
    /** The colours offered, as a model shows them. */
    const COLOURS = { white: '#f4f4f0', yellow: '#f2c200' };
    const COLOURED = ['white', 'yellow', 'none'];
    /** The steps that change where an element lies or its shape, after which the surface read from the file is no longer its own. */
    const MOVES = ['transform_elements', 'rotate_elements', 'mirror_elements', 'edit_element', 'place_along', 'split_along', 'delete_elements'];
    const STATE = () => ({ way: 'line', line: '', beside: 'line', left: 0, width: 0.1, dash: '', gap: '', kind: 'LINEMARKING', area: 'SYMBOLMARKING', colour: 'white', name: '', road: '', painted: '', symbol: 'ahead5', side: 'RIGHT', towards: 'along', span: 3.5, length: 2.5, count: 1, speed: '', areafor: 'road', traffic: 'both', tips: 'both' });

    /** @param {any} kit build-tools' @param {any} lent line-tools': st, lineNow, lines, pickLine, here, attr, label, num, free, choose, note, blocked, typed, nearest, curve, flat, same, world, tidy, fmt */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.roadmark; const { tidy, fmt, same } = lent;
      let from = /** @type {number|null} */ (null);
      let surface = /** @type {{key: string, busy: boolean, height: ((x: number, y: number) => number|null)|null, ground: any}} */ ({ key: '', busy: false, height: null, ground: null });
      const host = () => lent.here()[0] || null;
      /** Reads the marked element's triangles once; false when there is no element to read. */
      function load() {
        const id = host(); const src = kit.options.alignments ? kit.options.alignments() : null; const key = id ? `${src ? src.key : ''}|${id}` : '';
        if (key === surface.key) return !!key;
        const mine = surface = { key, busy: !!key, height: null, ground: null };
        if (!key) return false;
        void (async () => {
          try {
            const got = kit.options.volume && Number.isFinite(Number(id)) ? await kit.options.volume(Number(id)) : null;
            if (got && got.length) { const mesh = marking.meshOf(Float64Array.from(got)); mine.height = roadMasses.groundOf([mesh]); mine.ground = marking.groundFrom(mesh, mine.height); }
          } catch (err) { D.log('road-marking', err); }
          mine.busy = false; if (surface === mine) kit.render();
        })();
        return true;
      }
      /** The surface to paint on, or why there is none, in words. */
      function ready() {
        if (lent.blocked()) return false;
        if (!load()) { s.error = t('model.edit.roadmark.nomarked'); return false; }
        if (surface.busy) { s.error = t('model.edit.roadmark.reading'); return false; }
        const id = String(host()); const steps = kit.options.ops ? kit.options.ops() || [] : [];
        if (surface.height && steps.some((/** @type {any} */ op) => MOVES.includes(op.tool) && [op.id].concat(op.ids || []).map(String).includes(id))) { s.error = t('model.edit.roadmark.moved'); return false; }
        // What is swept along a line whose shape a step changes lies where the line will be, not where it was read.
        if (surface.height && steps.some((/** @type {any} */ op) => op.tool === 'edit_alignment' && ['start', 'direction', 'horizontal', 'start_height', 'vertical'].some((k) => op[k] !== null && op[k] !== undefined))) { s.error = t('model.edit.roadmark.linemoved'); return false; }
        if (!surface.height) { s.error = t('model.edit.roadmark.noface'); return false; }
        return true;
      }
      /** What is painted along the line between two distances: faces, or why not. @param {any} x @param {number} a @param {number} b */
      function along(x, a, b) {
        const [dash, gap] = [lent.typed(o.dash), lent.typed(o.gap)];
        if (!!dash !== !!gap || Number(dash) < 0 || Number(gap) < 0 || Number.isNaN(dash) || Number.isNaN(gap)) return { error: 'dashes' };
        if (!(o.width > 0)) return { error: 'width' };
        const beside = lateral(x); if (!beside) return { error: 'noedge' };
        return marking.alongLine(x.line, { from: a, to: b, width: o.width, dash, gap, left: beside.left, stops: beside.stops }, /** @type {any} */ (surface.height), undefined, surface.ground);
      }
      /** How far to the left of the line the middle of what is painted lies, and where that jumps; null where the line has no such edge. @param {any} x */
      function lateral(x) {
        const side = o.beside === 'line' ? null : o.beside; const events = x.draft.events || []; const rows = side ? lineEvents.rowsOf(events, 'width', side) : [];
        if (side && !rows.length) return null;
        const way = side === 'LEFT' ? 1 : -1;
        return { left: (/** @type {number} */ d) => (side ? way * lineEvents.at(rows, d) : 0) + (o.left || 0), stops: rows.map((/** @type {any} */ r) => r.distance) };
      }
      /** The country's rules on markings in effect, or null. */
      const rules = () => { const f = choice.figures('road'); return f.set && f.values && f.values.marking ? { name: f.set.name, marking: f.values.marking } : null; };
      /** The rules' line chosen and what it rests on, as long as the measures are the rules' own. */
      function lineRule() {
        const r = o.kind === 'LINEMARKING' && o.road && o.painted ? rules() : null; const row = r && r.marking.lines.find((/** @type {any} */ y) => y.road === o.road); const of = row && row.lines[o.painted];
        
        // A line whose gap the rules leave unsaid keeps its source whatever gap is given.
        return of && o.width === of[0] && (lent.typed(o.dash) || null) === of[1] && ((lent.typed(o.gap) || null) === of[2] || (of[1] && !of[2])) ? { rule: (row.rules && row.rules[o.painted]) || row.rule, mark: symbols.numberOf(o.painted, of), name: t('model.edit.roadmark.painted.' + o.painted) } : null;
      }
      /** The symbol chosen and what it rests on, or null. */
      const symbolNow = () => { const r = rules(); const got = r && symbols.measuresOf(r.marking, o.symbol); return got ? { rule: got.rule, mark: got.symbol.mark, name: t('model.edit.roadmark.symbol.' + o.symbol), symbol: got.symbol, measures: got.measures } : null; };
      /** Where a measure is from, in words: the requirements with the edition they were read in. @param {string} rule */
      function source(rule) { const r = rules(); const [own, other] = [true, false].map((k) => rule.split(', ').filter((x) => /^K\d/.test(x) === k)); return (own.length && r ? [`${r.name}, ${own.join(', ')}`] : []).concat(other).join('; '); }
      /** The symbols at a place of the line, one or a row, each as polygons in the project. @param {any} x @param {number} d */
      function symbolsAt(x, d) {
        const r = rules(); const beside = lateral(x); if (!r || !beside) return { error: 'noedge' };
        const got = symbols.drawn(r.marking, o.symbol, { side: o.side, span: o.span, length: o.length }); if (!got.length || got.some((p) => p[0].length < 3)) return { error: 'room' };
        const against = o.towards === 'against'; const each = symbols.rowOf(r.marking, o.symbol, { count: o.count, speed: o.speed }).at.map((b) => (against ? d + b : d - b));
        return each.some((e) => e < -1e-6 || e > x.line.length + 1e-6) ? { error: 'row' } : { each: each.map((e) => symbols.placed(x.line, e, beside.left(e), against, got)) };
      }
      const hatching = () => o.way === 'hatched';
      /** The area no one may drive on with an outline, in convex pieces, or why not. @param {any} x @param {number[][]} ring in the project */
      function hatchOf(x, ring) {
        const r = rules(); if (!r || !r.marking.hatch) return { error: 'none' };
        return roadHatch.hatched(ring, x.line, (p) => lent.nearest(x.line, p).at, r.marking.hatch, r.marking.hatch.by[o.areafor], { traffic: o.traffic, tips: o.tips });
      }
      const wrong = (/** @type {any} */ got) => { s.error = got.at === undefined ? t('model.edit.roadmark.wrong.' + got.error) : t('model.edit.roadmark.wrong.beyond', { d: fmt(got.at) }); };
      const symbolic = () => o.way === 'symbol';
      const kindNow = () => { const now = symbolic() ? symbolNow() : null; return symbolic() ? (now && now.symbol.cross ? 'PAVEMENTSURFACEMARKING' : 'SYMBOLMARKING') : hatching() ? 'HATCHMARKING' : o.way === 'line' ? o.kind : o.area; };
      /** What the marking rests on in the rules, a row's own requirement too, its number and its name, or null. */
      function byNow() {
        const r = rules(); if (hatching()) return r && r.marking.hatch ? { rule: r.marking.hatch.rule, mark: 'M9', name: t('model.edit.roadmark.kind.HATCHMARKING') } : null;
        if (!symbolic()) return o.way === 'line' ? lineRule() : null;
        const now = symbolNow(); const row = now && r ? symbols.rowOf(r.marking, o.symbol, { count: o.count, speed: o.speed }).rule : ''; return row && now ? Object.assign({}, now, { rule: `${now.rule}, ${row}` }) : now;
      }
      /** The steps: each marking on its element, its colour as a material that looks so, and as the property a marking has for it. @param {any[]} all */
      function paint(...all) {
        const kind = kindNow(); const by = byNow(); const name = o.name.trim() || (by ? by.name : t('model.edit.roadmark.kind.' + kind)); const props = /** @type {any[]} */ (by ? [{ name: 'DiagramNumber', value: by.mark }] : []);
        const steps = /** @type {any[]} */ (all.map((got) => ({ tool: 'create_surface_feature', args: { name, element: host(), kind, faces: got.faces, length: got.length, object_type: null, description: by ? source(by.rule) : null } }))); const made = (/** @type {any[]} */ refs) => refs.slice(0, all.length);
        if (o.colour !== 'none') {
          const colour = t('model.edit.roadmark.colour.' + o.colour); const material = t('model.edit.roadmark.material', { colour: colour.toLowerCase() });
          const known = (kit.options.materials ? kit.options.materials() : []).includes(material) || (kit.options.ops ? kit.options.ops() || [] : []).some((/** @type {any} */ op) => op.tool === 'set_material_style' && op.material === material);
          steps.push({ tool: 'assign', args: (/** @type {any[]} */ refs) => ({ ids: made(refs), storey: null, material, category: null }) });
          if (!known) steps.push({ tool: 'set_material_style', args: { material, surface: { colour: COLOURS[/** @type {'white'} */ (o.colour)] } } });
          props.push({ name: 'MaterialColour', value: colour });
        }
        if (props.length && marking.PAINTED.includes(kind)) steps.push({ tool: 'set_properties', args: (/** @type {any[]} */ refs) => ({ ids: made(refs), pset: 'Pset_RoadMarkingCommon', properties: props }) });
        return kit.addAll(steps);
      }
      /** @param {number} a @param {number} b */
      function between(a, b) {
        const x = lent.lineNow(o);
        if (!ready()) return;
        if (!x) { s.error = t('model.edit.alignment.none'); return; }
        const got = along(x, a, b);
        if ('error' in got) { wrong(got); return; }
        if (paint(got)) from = null;
      }
      const drawn = () => o.way === 'drawn' || hatching();
      /** The measures of the rules' line put in the fields. @param {any} r */
      const measured = (r) => { const of = symbols.linesOf(r.marking, o.road)[o.painted]; if (of) { o.width = of[0]; o.dash = of[1] ? String(of[1]) : ''; o.gap = of[2] ? String(of[2]) : ''; } };
      const near = (/** @type {any} */ x, /** @type {number[]} */ q) => tidy(lent.nearest(x.line, lent.world(q)).at, 2);
      /** The outlines of faces in the view's plan, closed. @param {number[][][]} faces */
      const rings = (faces) => marking.edgesOf(faces).slice(0, 300).map((f) => { const pts = f.map((p) => kit.fromModel(p)); return { pts: pts.concat([pts[0]]), high: true }; });
      const tool = {
        place(/** @type {number[]} */ q) {
          if (drawn()) {
            const last = s.chain[s.chain.length - 1];
            if (same(last, q) || (s.chain.length >= 3 && same(s.chain[0], q))) tool.end(); else if (ready()) s.chain.push([q[0], q[1]]);
            return;
          }
          const x = lent.lineNow(o);
          if (!ready()) return;
          if (!x) { s.error = t('model.edit.alignment.none'); return; }
          const d = near(x, q);
          if (symbolic()) {
            const at = symbolsAt(x, d); if ('error' in at) { wrong(at); return; }
            const got = at.each.map((polygons) => surface.ground.lay(polygons)); const bad = got.find((y) => 'error' in y); if (bad) wrong(bad); else paint(...got);
            return;
          }
          if (from === null) { from = d; return; }
          if (Math.abs(d - from) >= 0.01) between(Math.min(d, from), Math.max(d, from));
        },
        end() {
          if (!drawn() || s.chain.length < 3 || !ready()) return;
          const ring = s.chain.map((/** @type {number[]} */ p) => lent.world(p)); const x = hatching() ? lent.lineNow(o) : null;
          if (hatching() && !x) { s.error = t('model.edit.alignment.none'); return; }
          const area = x ? hatchOf(x, ring) : { polygons: [[ring]] }; if ('error' in area) { wrong(area); return; }
          const got = surface.ground.lay(area.polygons);
          if ('error' in got) { wrong(got); return; }
          if (paint(got)) { s.drawn.push(...s.chain); s.chain = []; }
        },
        sketch() {
          const x = lent.lineNow(o);
          if (drawn()) {
            const ring = s.chain.length > 1 && s.hover ? s.chain.concat([[s.hover[0], s.hover[1]]]) : null; if (!ring) return [];
            const all = hatching() && x ? hatchOf(x, ring.map((/** @type {number[]} */ p) => lent.world(p))) : { error: '' }; const z = x ? x.line.at(0).z || 0 : 0;
            return /** @type {any[]} */ ([{ pts: ring.concat([ring[0]]) }]).concat('polygons' in all ? rings(all.polygons.map((p) => p[0].map((c) => [c[0], c[1], z]))) : []);
          }
          if (!x) return [];
          const out = /** @type {any[]} */ ([{ pts: lent.curve(x.line), high: true }]);
          if (!s.hover) return out;
          const d = near(x, s.hover); const p = lent.flat(x.line.at(d));
          if (symbolic()) { const at = symbolsAt(x, d); if ('each' in at) out.push(...rings(at.each.flat(2).map((r) => r.map((c) => [c[0], c[1], x.line.at(d).z || 0])))); }
          if (from !== null && Math.abs(d - from) > 0.01) {
            const got = surface.height ? along(x, Math.min(d, from), Math.max(d, from)) : { error: '' };
            if ('faces' in got) out.push(...rings(got.faces));
            out.push({ pts: lent.curve(x.line, Math.min(d, from), Math.max(d, from)), high: true, at: p, label: `${fmt(Math.abs(d - from))} m` });
          } else out.push({ pts: [p, s.hover], at: p, label: alignment.stationText(x.line.station(d), (/** @type {number} */ v) => fmt(v)) });
          return out;
        },
        fields() {
          const old = lent.old();
          if (old) return old;
          const has = load(); const { label, attr, choose, num, free, note } = lent; const x = lent.lineNow(o); const kind = drawn() ? 'area' : 'kind';
          /** A choice whose words are longer than half the panel: the whole width, under its name. */
          const long = (/** @type {any} */ el) => { el.removeAttribute('inline'); el.setAttribute('data-long', ''); return el; };
          const kinds = marking.KINDS[/** @type {'line'} */ (o.way)] || [];
          const pickKind = basic.select(label('kind'), kinds.map((v) => ({ value: v, label: t('model.edit.roadmark.kind.' + v) })), o[kind], (v) => { o[kind] = v; s.error = ''; kit.render(); }, attr('kind'));
          const r = rules(); if ((symbolic() || hatching()) && !r) o.way = 'line'; const now = byNow(); const sym = symbolic() ? symbolNow() : null; const across = sym && sym.symbol.cross;
          const row = sym && r ? r.marking.symbols[sym.symbol.draw] : null; const gapless = o.way === 'line' && now && !lent.typed(o.gap) && !!lent.typed(o.dash);
          const sides = x && !drawn() ? ['line'].concat(['LEFT', 'RIGHT'].filter((v) => lineEvents.rowsOf(x.draft.events || [], 'width', v).length)) : ['line'];
          if (!sides.includes(o.beside)) o.beside = 'line';
          return [has ? (surface.busy ? note('reading', t('model.edit.roadmark.reading')) : surface.height ? null : note('noface', t('model.edit.roadmark.noface'))) : note('nomarked', t('model.edit.roadmark.nomarked')),
            surface.ground && surface.ground.holes.length ? note('holes', t('model.edit.roadmark.holes', { n: surface.ground.holes.length })) : null,
            choose('way', r ? ['line', 'symbol', ...(r.marking.hatch ? ['hatched'] : []), 'drawn'] : ['line', 'drawn'], undefined, () => { s.chain = []; from = null; }), symbolic() || hatching() ? null : pickKind,
            ...(o.way === 'line' && r ? [long(choose('road', [''].concat(r.marking.lines.map((/** @type {any} */ y) => y.road)), (v) => t('model.edit.roadmark.road.' + (v || 'own')), (v) => { const has = Object.keys(symbols.linesOf(r.marking, v)); if (!has.includes(o.painted)) o.painted = has[0] || ''; measured(r); })),
              o.road ? choose('painted', Object.keys(symbols.linesOf(r.marking, o.road)), undefined, () => measured(r)) : null] : []),
            ...(symbolic() && r ? [long(choose('symbol', symbols.offered(r.marking).map((y) => y.id))), sym && sym.symbol.sides ? choose('side', ['LEFT', 'RIGHT']) : null, choose('towards', ['along', 'against']),
              across ? num('span', { step: '0.5' }) : null, sym && sym.symbol.long ? num('length', { step: '0.5' }) : null, sym && sym.symbol.long && o.length < sym.measures.least ? note('short', t('model.edit.roadmark.short', { least: fmt(sym.measures.least), fast: fmt(sym.measures.leastFast) })) : null,
              row && row.apart && sym ? num('count', { step: '1', min: '1' }) : null, row && row.apart && sym ? note('apart', t('model.edit.roadmark.apart', { m: fmt(row.apart.by[sym.symbol.size]) })) : null,
              row && row.rows ? choose('speed', [''].concat(Object.keys(row.rows.by)), (v) => t('model.edit.roadmark.speed.' + (v || 'one'))) : null, row && row.rows ? note('nofigure', t('model.edit.roadmark.nofigure')) : null] : []),
            ...(hatching() && r ? [long(choose('areafor', Object.keys(r.marking.hatch.by))), lent.pickLine(), choose('traffic', ['both', 'along', 'against']), choose('tips', ['both', 'start', 'end', 'none'])] : []),
            ...(drawn() ? [] : [lent.pickLine(), sides.length > 1 ? choose('beside', sides) : null, num('left', { step: '0.05' }, 'signed'), ...(symbolic() ? [] : [num('width', { step: '0.05' }), free('dash'), free('gap')])]), gapless ? note('nogap', t('model.edit.roadmark.nogap')) : null, now ? note('source', t('model.edit.roadmark.source', { rule: source(now.rule) })) : null,
            choose('colour', COLOURED), kit.textField(label('name'), o, 'name', attr('name')),
            o.way !== 'line' || !x ? null : basic.button({ label: label('whole'), icon: 'check', size: 'sm', title: t('model.edit.roadmark.whole.tip'), 'data-model-tools-build': 'roadmark.whole', onClick: () => { s.error = ''; between(0, x.line.length); kit.render(); } })].filter(Boolean);
        },
        step: () => 'model.edit.roadmark.' + (drawn() ? (s.chain.length >= 3 ? 'close' : s.chain.length ? 'next' : 'corner') : symbolic() ? (o.symbol === 'change75' ? 'herepoint' : o.count > 1 && /^(ahead|turn)/.test(o.symbol) ? 'herefirst' : 'here') : from === null ? 'first' : 'second'),
        choices: () => [t(symbolic() ? 'model.edit.roadmark.symbol.' + o.symbol : 'model.edit.roadmark.kind.' + kindNow()), o.way === 'line' && o.dash && o.gap ? `${i18n.formatNumber(Number(lent.typed(o.dash)))} + ${i18n.formatNumber(Number(lent.typed(o.gap)))} m` : ''].filter(Boolean),
        leave() { from = null; },
      };
      return tool;
    }
    return { create, STATE, COLOURS };
  });
})();
