// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The measures of an element that edit_element has taken since core 1.57.0 (P-672), as fields of the inspector's Ändra
 * (ui/bearbeta/element-edit), beside those it had: a wall's lean, or the height of a curved wall's arc; a slab's top and slope; the
 * corners, depth and face of an opening in a slab; a roof's pitch per side, corners and eaves height; and a stair's steps, width,
 * landing and turn. Since core 1.59.0 (P-686, P-695, P-696) also a wall's foot and a curved wall made straight, the falls of a slab
 * that stands, and the section, length and foot of a column, a beam, a plate or a footing. Since core 1.61.0 also a spiral stair, the
 * steps that wind through a turn, and the radii of a section's corners. Since catalogue 1.73.0 also a straight wall made curved, sides of
 * an outline that are arcs, and a handrail along a wall (railing). What is not changed is not in the step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/measure-fields', ['ui/base', 'ui/basic', 'ui/bearbeta/form-tools', 'data/steel-sections', 'data/measure-text', 'data/arc-outline', 'data/run-line'], (base, basic, formTools, steel, measureText, arcs, runLine) => {
    const { h, t, i18n } = base;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace('−', '-').replace(',', '.'); return /^[-+]?\d*\.?\d+$/.test(x) ? Number(x) : NaN; };
    const said = (v) => i18n.formatNumber(Math.round(v * 1e4) / 1e4, { useGrouping: false, maximumFractionDigits: 4 });
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    /** The number fields: its lowest value (null: none), whether it is a whole one, and whether it may be emptied (null then). */
    const RULES = { slant: { least: -45, most: 45 }, arc: {}, top: {}, slope: { least: 0, most: 60 }, direction: {}, diameter: { over: 0 }, depth: { over: 0 }, base: {}, lower_pitch: { over: 0, most: 85 }, break: { over: 0 },
      width: { over: 0 }, risers: { least: 2, whole: true }, tread_length: { over: 0 }, rise: { over: 0 }, thickness: { over: 0 }, landing: { least: 0 }, first: { least: 1, whole: true }, winders: { least: 0, whole: true }, inner: { least: 0.01 }, column: { least: 0 }, board: { least: 0 }, closing: { least: 0 }, nosing: { least: 0 }, stringthick: { over: 0 }, fall: { over: 0 }, falldepth: { over: 0 }, long: { over: 0 } };
    /** The fields that are no single length: angles, falls, counts and lists of corners. */
    const NO_LENGTH = ['slant', 'lower_pitch', 'slope', 'direction', 'risers', 'first', 'winders', 'fall', 'sweep', 'outline', 'drains'];
    /** The sections of shape and their sizes, as the core's SHAPE_FIELDS; a fillet may be left empty. */
    const SECTIONS = { rectangle: ['x', 'y'], circle: ['radius'], i: ['x', 'y', 'wall', 'flange'], u: ['x', 'y', 'wall', 'flange'], t: ['x', 'y', 'wall', 'flange'], l: ['x', 'y', 'wall'], rectangle_hollow: ['x', 'y', 'wall'], circle_hollow: ['radius', 'wall'] };
    /** A stair's fields that lie in edit_element's stair. */
    const STAIR = ['risers', 'rise', 'tread_length', 'thickness', 'landing', 'first'];
    const TURNS = ['straight', 'left', 'right', 'spiralleft', 'spiralright'];
    const isSpiral = (v) => /^spiral/.test(v);
    /** The radii of a section's corners, any of which may be empty. */
    const CORNERS = ['fillet', 'outer_fillet', 'edge_radius'];
    /** Where a stair's stringers stand as it rises (core 1.60.0). */
    const STRINGS = ['none', 'left', 'right', 'both'];

    /** A handrail's fields: their names in the step's railing, and in its wall. */
    const RAIL = { height: 'height', diameter: 'rail', spacing: 'spacing' }; const ALONG = { distance: 'distance', rise: 'rise' }; const CHOICES = { side: 'side', ends: 'start', last: 'end' };
    /** The fields of a railing along a stair (core 1.93.0): the least of each measure and its text, and the ways it stands and ends. */
    const FLIGHT = { height: { over: 0, text: 'model.edit.stair.railheight' }, rail: { over: 0, text: 'model.edit.railing.rail' }, spacing: { over: 0, text: 'model.edit.railing.spacing' }, panel: { least: 0, text: 'model.edit.railing.panel' }, inset: { least: 0, text: 'model.edit.stair.inset' } };
    const ENDS = { sides: ['model.edit.stair.rail', 'model.edit.stair.rail.', ['left', 'right', 'both']], start: ['model.edit.stair.railstart', 'model.edit.railing.wall.ends.', ['open', 'floor', 'wall']], end: ['model.edit.stair.railend', 'model.edit.railing.wall.ends.', ['open', 'floor', 'wall']] };
    /** Corners as text: x; y of each on its own, separated by a slash; a third number is how far the side to the next bends to the left. @param {number[][]} pts */
    const cornersText = (pts) => pts.map((p, i) => `${said(p[0])}; ${said(p[1])}` + (arcs.isArc(p) ? `; ${said(arcs.height(p, pts[(i + 1) % pts.length]))}` : '')).join(' / ');
    /** The corners of such a text, or null when it is not three points or more; an arc that stands as it was in `was` is kept exactly. @param {string} text @param {number[][]} [was] @returns {number[][]|null} */
    function cornersOf(text, was = []) {
      const out = String(text).split('/').map((s) => s.trim()).filter(Boolean).map((s) => s.split(';').map(numberOf));
      if (out.length < 3 || !out.every((p) => (p.length === 2 || p.length === 3) && p.every(Number.isFinite))) return null;
      const like = (/** @type {number[]} */ p, /** @type {number[]} */ q) => said(p[0]) === said(q[0]) && said(p[1]) === said(q[1]);
      return out.map((p, i) => {
        if (!p[2]) return p.slice(0, 2);
        const q = out[(i + 1) % out.length]; const old = was.find((c, k) => arcs.isArc(c) && like(c, p) && like(was[(k + 1) % was.length], q) && said(arcs.height(c, was[(k + 1) % was.length])) === said(p[2]));
        return old ? old.slice() : arcs.bent(p.slice(0, 2), q.slice(0, 2), p[2]);
      });
    }
    /**
     * The pitches a roof with one pitch has, per side: on a gable roof over four corners the two shorter sides are gables, which the
     * person changes when the ridge runs the other way. @param {any} p edit_element's reading of the roof @returns {Array<number|null>}
     */
    function pitchesOf(p) {
      if (Array.isArray(p.pitches)) return p.pitches.slice();
      const side = p.outline.map((a, i) => { const b = p.outline[(i + 1) % p.outline.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
      const gabled = p.shape === 'gable' && side.length === 4;
      return side.map((l, i) => (gabled && l < side[(i + 1) % 4] - 1e-6 ? null : p.pitch));
    }

    /**
     * @param {{parameters: any, storey?: string, render: () => void}} o parameters: the element as edit_element reads it (python/
     *   `_ChangeSet.parameters`); render: draws the form again (Lutning per sida opened, a stair that turns)
     * @returns {{rows: () => any[], edit: () => {edit?: any, error?: string}}} edit: the fields changed, for one edit_element step
     */
    function create(o) {
      const p = o.parameters || {}; const kind = p.kind;
      /** What the element has, and what the fields hold as text. */
      const now = /** @type {any} */ ({}); const values = /** @type {any} */ ({});
      const put = (key, v) => { if (v === null || v === undefined) return; now[key] = v; values[key] = typeof v === 'number' ? said(v) : v; };
      const hole = kind === 'opening' && !!p.slab; const roofed = kind === 'roof' && Array.isArray(p.outline) && !['flat', 'gambrel', 'mansard'].includes(p.shape);
      if (kind === 'wall') { if (p.through) put('arc', formTools.heightOf(p.start, p.end, p.through)); else { if (p.start && p.end && !p.slant) put('arc', 0); put('slant', Number(p.slant) || 0); } put('base', p.base); }
      const rail = kind === 'handrail' ? p.railing || {} : null; const beside = (rail && rail.wall) || {};
      if (rail) { for (const [key, at] of Object.entries(RAIL)) put('rail.' + key, rail[at]); for (const [key, at] of Object.entries(ALONG)) put('rail.' + key, beside[at]); for (const [key, at] of Object.entries(CHOICES)) put('rail.' + key, beside[at]); }
      const flight = kind === 'stair_railing' ? p.railing || {} : null; if (flight) for (const key of [...Object.keys(FLIGHT), ...Object.keys(ENDS)]) put('stair.' + key, key === 'panel' ? flight.panel || 0 : flight[key]);
      if (kind === 'slab') { put('top', p.top); put('slope', p.slope ? p.slope.angle : 0); put('direction', p.slope ? p.slope.direction : 0); }
      const falls = kind === 'slab' && !p.slope && p.top !== undefined ? p.falls || {} : null;
      if (falls) { put('drains', falls.drains ? cornersText(falls.drains) : ''); if (falls.depth && !falls.fall) put('falldepth', falls.depth); else put('fall', falls.fall || 1); }
      const shape = kind === 'shape' ? p.shape || {} : null;
      if (shape) {
        put('long', shape.depth); put('base', p.base);
        // The part of a lying profile that its height is counted to (core 1.77.0).
        if (p.along === 'x') put('line', shape.line);
        if (SECTIONS[shape.profile]) { put('section', shape.profile); for (const key of ['x', 'y', 'radius', 'wall', 'flange']) put(key, shape[key]); for (const key of CORNERS) put(key, shape[key] ? said(shape[key]) : ''); }
        else if (Array.isArray(p.outline)) put('outline', cornersText(p.outline));
      }
      if (hole || (kind === 'opening' && p.side)) put('depth', p.depth);
      // A round hole in a slab (core 1.87.0) by its diameter; Flytta takes it elsewhere.
      if (hole) put('diameter', p.diameter);
      if ((hole && !p.diameter) || kind === 'roof') if (Array.isArray(p.outline)) put('outline', cornersText(p.outline));
      if (kind === 'roof') { put('base', p.base); for (const key of ['lower_pitch', 'break']) if (p[key] > 0) put(key, p[key]); }
      if (kind === 'stair') {
        const st = p.stair || {};
        put('width', p.width); put('base', p.base); put('turn', (st.spiral ? 'spiral' : '') + (st.turn || (st.spiral ? 'left' : 'straight')));
        // A spiral's radii and angle, and how many steps wind through a turn (core 1.61.0); a stair that is no spiral has these to become one.
        const sp = st.spiral || {}; put('inner', sp.inner_radius || 0.15); put('column', sp.column || 0); put('sweep', sp.angle ? said(sp.angle) : ''); put('winders', st.winders || 0); put('more', (st.more_turns || []).map((/** @type {any} */ m) => m.turn).join(' '));
        for (const key of ['risers', 'tread_length', 'thickness', 'first']) put(key, st[key]);
        put('rise', st.rise || (st.risers && st.riser_height ? Math.round(st.risers * st.riser_height * 1e6) / 1e6 : null));
        put('landing', st.landing || 0); put('angle', String(st.angle || 90));
        // Since core 1.60.0 (P-625): a stair of boards, 0 for a solid one, and its stringers.
        if (st.risers) { const g = st.stringers || {}; put('board', st.tread_thickness || 0); put('closing', st.riser_thickness || 0); put('nosing', st.nosing || 0); put('strings', g.sides || 'none'); put('stringthick', g.thickness || 0.05); put('stringdepth', g.depth ? said(g.depth) : ''); }
      }
      /** A roof's pitch per side as text, '' for a gable; null until it is opened (a roof whose sides differ opens at once). */
      let alone = false; let sides = /** @type {string[]|null} */ (null); const was = roofed ? pitchesOf(p) : [];
      const open = () => { sides = was.map((v) => (v === null ? '' : said(v))); };
      if (Array.isArray(p.pitches) && roofed) open();
      const SIZE = new Set(['x', 'y', 'radius', 'wall', 'flange']);
      const winding = () => numberOf(values.winders) > 0; const bent = () => kind === 'stair' && values.turn !== 'straight' && (isSpiral(values.turn) || winding());
      const label = (key) => (SIZE.has(key) ? t('element.edit.size', { name: t('model.shape.measure.size.' + key) }) : key === 'long' ? t('element.edit.size', { name: t('model.shape.measure.' + (/^Ifc(Plate|Covering)/.test(String(p.ifc_class)) ? 'thickness' : p.along === 'x' ? 'length' : 'height')) }) : key === 'base' && roofed ? t('model.edit.roof.base') : t('element.edit.' + key));
      const tip = (key) => t(SIZE.has(key) || key === 'long' ? 'element.edit.size.tip' : `element.edit.${key}.tip`);

      function field(key) {
        const el = /** @type {any} */ (h('dm-input', { label: CORNERS.includes(key) ? t('model.edit.part.' + key) : label(key), value: values[key], inline: '', inputmode: key === 'outline' || key === 'drains' ? null : 'decimal', title: CORNERS.includes(key) ? t(`model.edit.part.${key}.tip`) : tip(key), 'data-element-edit-measure': key }));
        el.addEventListener('change', () => { if (!NO_LENGTH.includes(key)) { const v = measureText.settled(el.value); if (v !== String(el.value).trim()) el.value = v; } values[key] = String(el.value); if (key === 'winders') o.render(); });
        return el;
      }
      const sectionField = () => basic.select(t('element.edit.section'), Object.keys(SECTIONS).map((v) => ({ value: v, label: t('model.shape.profile.' + v) })), values.section, (v) => { values.section = v; o.render(); }, { inline: '', title: t('element.edit.section.tip'), 'data-element-edit-measure': 'section' });
      const choice = (key, list) => basic.select(label(key), list.map((v) => ({ value: v, label: t(`element.edit.${key}.${v}`) })), values[key], (v) => { values[key] = v; o.render(); }, { inline: '', title: t(`element.edit.${key}.tip`), 'data-element-edit-measure': key });
      /** A handrail along a wall: the fields Räcke has for one. */
      const RAILS = { height: { over: 0 }, diameter: { over: 0 }, spacing: { least: 0 }, distance: { least: 0 }, rise: {} };
      const railText = (/** @type {string} */ key) => t('model.edit.railing.wall.' + key);
      const railNumber = (/** @type {string} */ key, at = 'rail.' + key, text = 'model.edit.railing.wall.' + key) => {
        const el = /** @type {any} */ (h('dm-input', { label: t(text), value: values[at], inline: '', inputmode: 'decimal', title: t(text + '.tip'), 'data-element-edit-measure': at })); el.addEventListener('change', () => { const v = measureText.settled(el.value); if (v !== String(el.value).trim()) el.value = v; values[at] = String(el.value); }); return el; };
      const railChoice = (/** @type {string} */ key, /** @type {string[]} */ list) => basic.select(railText(key), list.map((v) => ({ value: v, label: railText(`${key}.${v}`) })), values['rail.' + key], (v) => { values['rail.' + key] = v; }, { inline: '', title: railText(key + '.tip'), 'data-element-edit-measure': 'rail.' + key });
      function sideFields() {
        if (!roofed) return [];
        if (!sides) return [basic.button({ label: t('element.edit.pitches'), icon: 'chevron-up', size: 'sm', title: t('element.edit.pitches.tip'), 'data-element-edit-measure': 'pitches', onClick: () => { open(); o.render(); } })];
        return sides.map((v, i) => {
          const a = p.outline[i]; const b = p.outline[(i + 1) % p.outline.length];
          const el = /** @type {any} */ (h('dm-input', { label: t('element.edit.pitches.side', { n: i + 1, length: said(Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 100) / 100) }), value: v, inline: '', inputmode: 'decimal', placeholder: t('element.edit.pitches.gable'), title: t('element.edit.pitches.side.tip'), 'data-element-edit-measure': 'pitch:' + i }));
          el.addEventListener('change', () => { if (sides) sides[i] = String(el.value).trim(); });
          return el;
        });
      }
      /** The fields, in the order they are used. @returns {any[]} */
      function rows() {
        const has = (key) => now[key] !== undefined;
        const turning = kind === 'stair' && values.turn !== 'straight';
        const order = kind === 'stair' ? ['risers', 'rise', 'tread_length', 'width', 'thickness', 'landing', 'base'] : ['lower_pitch', 'break', 'arc', 'slant', 'top', 'slope', 'drains', 'fall', 'falldepth', 'diameter', 'depth', 'long', 'base'];
        const out = order.filter(has).map(field);
        if (flight) out.push(...Object.entries(FLIGHT).filter(([key]) => has('stair.' + key)).map(([key, x]) => railNumber(key, 'stair.' + key, x.text)), ...Object.entries(ENDS).filter(([key]) => has('stair.' + key)).map(([key, [text, one, list]]) => basic.select(t(text), list.map((v) => ({ value: v, label: t(one + v) })), values['stair.' + key], (v) => { values['stair.' + key] = v; }, { inline: '', title: t(text + '.tip'), 'data-element-edit-measure': 'stair.' + key })));
        if (rail) out.push(...Object.keys(RAILS).filter((key) => has('rail.' + key)).map((key) => railNumber(key)), ...(has('rail.side') ? [railChoice('side', ['left', 'right'])] : []), ...['ends', 'last'].filter((key) => has('rail.' + key)).map((key) => railChoice(key, ['wall', 'floor', 'open'])));
        if (has('line')) out.push(basic.select(t('model.edit.beam.level'), ['top', 'middle', 'bottom'].map((v) => ({ value: v, label: t('model.edit.beam.level.' + v) })), values.line, (v) => { values.line = v; }, { inline: '', title: t('element.edit.line.tip'), 'data-element-edit-measure': 'line' }));
        if (kind === 'slab') out.splice(2, 0, field('direction'));
        if (has('arc') && now.arc) out.splice(1, 0, basic.button({ label: t('element.edit.straighten'), icon: 'minus', size: 'sm', title: t('element.edit.straighten.tip'), 'data-element-edit-measure': 'straight', onClick: () => { values.arc = '0'; o.render(); } }));
        if (has('section')) out.unshift(sectionField(), ...SECTIONS[values.section].concat(steel.CORNERS[values.section] || []).map(field));
        if (kind === 'stair') { out.push(choice('turn', TURNS));
          if (isSpiral(values.turn)) out.push(...['inner', 'sweep', 'column'].map(field));
          else if (turning) { out.push(choice('angle', ['90', '180']), field('winders')); if (has('first')) out.push(field('first'));
            if (winding() && values.angle === '90') out.push(basic.select(t('model.edit.stair.more'), formTools.moreOptions(), values.more, (v) => { values.more = v; }, { inline: '', title: t('model.edit.stair.more.tip'), 'data-element-edit-measure': 'more' })); }
          if (has('board')) out.push(field('board'), field('nosing'), ...(bent() ? [] : [field('closing'), choice('strings', STRINGS)]), ...(values.strings !== 'none' && !bent() ? ['stringthick', 'stringdepth'].map(field) : []));
        }
        // What a pipe, a duct or a cable is connected to goes with its ends, unless it is chosen that only this one changes.
        if (kind === 'shape' && runLine.isFlow(p.ifc_class) && (has('long') || has('base'))) out.push(basic.select(t('model.edit.follow'), ['joined', 'one'].map((v) => ({ value: v, label: t('model.edit.follow.' + v) })), alone ? 'one' : 'joined', (v) => { alone = v === 'one'; }, { inline: '', title: t('model.edit.follow.tip'), 'data-element-edit-measure': 'follow' }));
        out.push(...sideFields());
        if (has('outline')) out.push(field('outline'));
        return out;
      }
      const wrong = (key) => ({ error: t('element.edit.err.number', { field: label(key) }) });
      function edit() {
        const got = /** @type {any} */ ({}); const changed = /** @type {any} */ ({});
        for (const key of Object.keys(now)) {
          if (!RULES[key] || (key === 'first' && (values.turn === 'straight' || isSpiral(values.turn))) || (key === 'winders' && isSpiral(values.turn)) || (['inner', 'column'].includes(key) && !isSpiral(values.turn))) continue;
          const rule = RULES[key]; const v = numberOf(values[key]);
          if (!Number.isFinite(v) || (rule.least !== undefined && v < rule.least) || (rule.most !== undefined && v > rule.most) || (rule.over !== undefined && v <= rule.over) || (rule.whole && !Number.isInteger(v))) return wrong(key);
          got[key] = v;
          if (!near(v, Math.round(now[key] * 1e4) / 1e4)) changed[key] = v;
        }
        const out = /** @type {any} */ ({});
        for (const key of ['slant', 'top', 'diameter', 'depth', 'base', 'width', 'lower_pitch', 'break']) if (changed[key] !== undefined) out[key] = changed[key];
        if (changed.arc !== undefined && !near(changed.arc, 0) && got.slant) return { error: t('element.edit.arc.slant') };
        if (changed.arc !== undefined) {
          if (near(changed.arc, 0)) out.straight = true; else out.through = formTools.throughOf(p.start, p.end, changed.arc);
        }
        if (changed.slope !== undefined || (changed.direction !== undefined && got.slope > 0)) out.slope = { direction: got.direction, angle: got.slope, rise: null, at: p.slope ? p.slope.at : null };
        if (now.outline !== undefined && String(values.outline).trim() !== now.outline) {
          const pts = cornersOf(values.outline, p.outline);
          if (!pts) return { error: t('element.edit.outline.err') };
          out.outline = pts;
        }
        if (falls) {
          const text = String(values.drains).trim(); const by = now.falldepth !== undefined ? 'falldepth' : 'fall';
          const drains = text ? text.split('/').map((v) => v.split(';').map(numberOf)) : [];
          if (drains.some((q) => q.length !== 2 || !q.every(Number.isFinite))) return { error: t('element.edit.drains.err') };
          if (!drains.length && now.drains) out.level = true;
          else if (drains.length && (text !== now.drains || changed[by] !== undefined)) out.falls = { drains, fall: by === 'fall' ? got.fall : null, depth: by === 'falldepth' ? got.falldepth : null, underside: falls.underside || null };
        }
        if (flight) {
          const next = /** @type {any} */ ({});
          for (const [key, rule] of Object.entries(FLIGHT)) {
            const at = 'stair.' + key; if (now[at] === undefined) continue; const v = numberOf(String(values[at]).trim() || (key === 'panel' ? '0' : ''));
            if (!Number.isFinite(v) || (rule.over !== undefined ? v <= rule.over : v < rule.least)) return { error: t('element.edit.err.number', { field: t(rule.text) }) };
            if (!near(v, Math.round(now[at] * 1e4) / 1e4)) next[key] = v;
          }
          for (const key of Object.keys(ENDS)) if (values['stair.' + key] !== now['stair.' + key]) next[key] = values['stair.' + key];
          if (Object.keys(next).length) out.railing = next;
        }
        if (rail) {
          const next = /** @type {any} */ ({}); const wall = /** @type {any} */ ({});
          for (const key of Object.keys(RAILS)) {
            const at = 'rail.' + key; if (now[at] === undefined) continue;
            const rule = RAILS[key]; const v = numberOf(values[at]);
            if (!Number.isFinite(v) || (rule.over !== undefined && v <= rule.over) || (rule.least !== undefined && v < rule.least)) return { error: t('element.edit.err.number', { field: railText(key) }) };
            if (!near(v, Math.round(now[at] * 1e4) / 1e4)) { if (RAIL[key]) next[RAIL[key]] = v; else wall[ALONG[key]] = v; }
          }
          for (const [key, at] of Object.entries(CHOICES)) if (values['rail.' + key] !== now['rail.' + key]) wall[at] = values['rail.' + key];
          if (Object.keys(wall).length) next.wall = wall;
          if (Object.keys(next).length) out.railing = next;
        }
        if (shape) {
          const st = /** @type {any} */ ({});
          if (changed.long !== undefined) st.depth = changed.long;
          if (now.line !== undefined && values.line !== now.line) st.line = values.line;
          if (now.section !== undefined) {
            const other = values.section !== now.section;
            if (other) st.profile = values.section;
            for (const key of steel.CORNERS[values.section] || []) {
              const text = String(values[key]).trim(); const v = numberOf(text);
              if (text === now[key] && !other) continue;
              if (text ? !(v > 0) : !other) return { error: t(text ? 'element.edit.err.number' : 'element.edit.corner.err', { field: t('model.edit.part.' + key) }) };
              if (text) st[key] = v;
            }
            for (const key of SECTIONS[values.section]) {
              const v = numberOf(values[key]);
              if (!(v > 0)) return wrong(key);
              if (other || !near(v, Math.round(now[key] * 1e4) / 1e4)) st[key] = v;
            }
          }
          if (Object.keys(st).length) out.shape = st;
          // A pipe, a duct or a cable whose ends move takes along what is connected to it, or leaves it and the core says what no longer meets.
          if ((st.depth !== undefined || out.base !== undefined) && runLine.isFlow(p.ifc_class) && !alone) out.follow = true;
        }
        if (sides) {
          const list = sides.map((v) => (v === '' ? null : numberOf(v)));
          if (list.some((v) => v !== null && !(v > 0 && v < 90))) return wrong('pitches');
          if (list.every((v) => v === null)) return { error: t('element.edit.pitches.none') };
          if (out.outline && out.outline.length !== list.length) return { error: t('element.edit.pitches.count') };
          if (list.some((v, i) => (v === null) !== (was[i] === null) || (v !== null && !near(v, Math.round(was[i] * 1e4) / 1e4))) || (out.outline && Array.isArray(p.pitches))) out.pitches = list;
        }
        if (kind === 'stair') {
          const st = /** @type {any} */ ({});
          for (const key of STAIR) if (changed[key] !== undefined) st[key] = changed[key];
          if (changed.board !== undefined) st.tread_thickness = changed.board;
          if (changed.closing !== undefined && got.board > 0 && !bent()) st.riser_thickness = changed.closing;
          if (changed.nosing !== undefined) st.nosing = changed.nosing;
          if (!bent() && !(got.board > 0) && got.closing > 0 && !(now.closing > 0 && changed.closing === undefined)) return { error: t('element.edit.closing.err') };
          // A stair that turns by its steps is one flight without boards between the treads and stringers, so those it had go.
          if (bent()) { if (now.closing > 0 && !(got.board === 0)) st.riser_thickness = 0; if (now.strings !== undefined && now.strings !== 'none') st.stringers = { sides: 'none' }; } else if (now.strings !== undefined && values.strings === 'none') { if (now.strings !== 'none') st.stringers = { sides: 'none' }; } else if (now.strings !== undefined) {
            const text = String(values.stringdepth).trim(); const depth = text ? numberOf(text) : null;
            if (depth !== null && !(depth > 0)) return wrong('stringdepth');
            if (values.strings !== now.strings || changed.stringthick !== undefined || text !== now.stringdepth) st.stringers = { thickness: got.stringthick, depth, sides: values.strings };
          }
          if (values.turn !== now.turn) st.turn = values.turn.replace('spiral', '');
          if (isSpiral(values.turn)) {
            const text = String(values.sweep).trim(); const other = !isSpiral(now.turn); const sp = /** @type {any} */ ({});
            if (text && !(numberOf(text) > 0)) return wrong('sweep');
            if (other || changed.inner !== undefined) sp.inner_radius = got.inner;
            if ((other && got.column > 0) || (!other && changed.column !== undefined)) sp.column = got.column;
            if (text && text !== now.sweep) { if (st.tread_length !== undefined) return { error: t('model.edit.stair.spiral.either') }; sp.angle = numberOf(text); }
            if (Object.keys(sp).length) st.spiral = sp;
          } else if (values.turn !== 'straight') {
            if (changed.winders !== undefined) st.winders = got.winders;
            if (winding() && values.angle === '90' && values.more !== now.more) st.more_turns = formTools.moreTurns(values.more, got.winders);
            if (st.first !== undefined && st.first < 2 && !winding()) return wrong('first');
          }
          if (values.turn !== 'straight' && !isSpiral(values.turn) && (st.turn || values.angle !== now.angle)) st.angle = Number(values.angle);
          if (Object.keys(st).length) out.stair = st;
        }
        return { edit: out };
      }
      return { rows, edit };
    }
    return { create, cornersOf, cornersText, pitchesOf };
  });
})();
