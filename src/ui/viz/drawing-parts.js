// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a drawing's form (ui/viz/drawing-form) has beside the drawing's own settings, each in a foldable section that stays as it was
 * left: *Papper och text* (the paper's orientation, the texts' height, the materials' hatching; P-141, P-408, P-137; the paper itself and
 * the scale are fields in front, `sheetFront`, as a plan's measures and colours are, `planFront`: V5),
 * *Område och detaljer* (the part of the drawing shown, by two clicks in the preview or by its limits in metres, and a detail made of
 * a part at a larger scale; P-517, P-408), *På samma blad* (ui/viz/drawing-also, P-496), *Texter* (free texts and texts with a leader, placed by clicks in the preview; P-408), *Tecken* (ui/viz/drawing-signs, P-951) and
 * *Ritningar i modellen* (the IfcAnnotation DRAWINGs of the file, each removed through the model's change set; P-562). A click is read
 * as metres on the drawing's plane from the sheet's own scale and place (viz/plan-sheet build's view); Esc leaves a click undone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-parts', ['ui/base', 'ui/basic', 'data/model-drawings', 'data/drawing-view', 'ui/viz/drawing-also', 'ui/viz/drawing-signs', 'ui/viz/drawing-pick'], (base, basic, drawings, views, alsoUi, signsUi, picks) => {
    const { h, t, i18n } = base;
    /** The least side of an area chosen by clicks (metres). */
    const LEAST = 0.05;
    /** How near a drawn line's end a click takes hold of it (mm on the paper). */
    const SNAP = 2;
    const cm = (v) => Math.round(v * 100) / 100;

    /** A drawing as another kind: what the kinds share is kept, what lies on the drawing's plane only between a plan and a ceiling plan. */
    function asKind(d, kind, storeys, all) {
      if (kind === 'schedule') return Object.assign({ kind, schedule: D.require('analysis/schedule').template('doors') }, d.document ? { document: d.document } : {});
      const flat = (k) => k === 'plan' || k === 'ceiling';
      const out = { kind };
      const keep = ['sets', 'paper', 'orientation', 'text', 'styles', 'phase', 'phases', 'include', 'document', 'revisions', 'keynotes', 'legend', 'tags', 'linked', 'also', 'slot'].concat(flat(kind) && flat(d.kind) ? ['storey', 'measures', 'scale', 'crop', 'detail', 'notes', 'signs', 'turn'] : []);
      for (const k of keep) if (d[k] !== undefined) out[k] = d[k];
      if (flat(kind) && !out.storey) out.storey = storeys[0] || '';
      if (kind === 'section') { const used = new Set(all.filter((x) => x.kind === 'section' && !x.interior && !x.across).map((x) => x.id)); out.id = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((c) => !used.has(c)) || 'A'; out.axis = 'y'; }
      if (kind === 'elevation') out.side = '-y';
      // A plan made of another kind lies as the app's own; a plan and a ceiling plan keep their choice.
      if (flat(kind) && !flat(d.kind)) out.turn = 'building';
      if (kind === 'section' || kind === 'elevation') out.turn = d.turn === undefined && (d.kind === 'section' || d.kind === 'elevation') ? undefined : 'building';
      if (out.turn === undefined) delete out.turn;
      return out;
    }
    /** A detail of a drawing: the same drawing, only its part `crop`, at the scale that fits, under the next free name (D1, D2, …). */
    function detailOf(d, crop, all) {
      const out = JSON.parse(JSON.stringify(d));
      for (const k of ['ifc', 'name', 'sets', 'notes', 'signs', 'scale', 'orientation', 'paper', 'measures', 'above', 'also', 'slot', 'revisions']) delete out[k];
      const used = new Set(all.map((x) => x.detail).filter(Boolean));
      let n = 1; while (used.has('D' + n)) n++;
      return Object.assign(out, { crop, detail: 'D' + n });
    }

    /**
     * The sections of a drawing's form. `form` lends the form's own: current() the drawing, all() the definition's drawings, built() the
     * sheet shown, planShown() puts a plan in the preview for a line to be drawn on and again() what was there, turned() the building's turn, storeys(), styled() the materials the model has a style of its own for, inModel() the model's drawings, changed()
     * after a setting, render() to draw the form again, choose(index) to go to a drawing, say(text) under the preview, number and text
     * and select as fields, removeFromModel(drawing) or null, fetchFromModel()
     * to add the model's drawings to the definition and carried() what that could not take over ({lines, left: Set of GlobalIds}).
     * @param {HTMLElement} img the preview @param {any} form
     * @returns {{preview: HTMLElement, kind: (d: any) => HTMLElement, plan: (d: any) => HTMLElement[], planFront: (d: any) => HTMLElement[], sheetFront: (d: any) => HTMLElement[], cut: (d: any) => HTMLElement[], along: (d: any) => HTMLElement[], sections: (d: any) => HTMLElement[], stop: () => void, picking: () => boolean}}
     */
    function create(img, form) {
      const band = h('div', { class: 'dm-sheet-band', hidden: true }); const rule = h('div', { class: 'dm-sheet-line', hidden: true });
      const preview = h('div', { class: 'dm-sheet-pick' }, img, band, rule);
      const open = {};
      let noteText = '';
      /** @type {{words: string[], points: number[][], first: number[]|null, area: boolean|'line', done: (points: number[][]) => void, left?: () => void, snap?: boolean, most?: number, test?: (p: number[]) => string}|null} */
      let pick = null;

      /** A place in the window as [u, v] in metres on the drawing's plane. */
      function placeOf(ev) {
        const b = form.built(); const r = img.getBoundingClientRect();
        if (!b || !b.view || !r.width) return null;
        const v = b.view; const mm = [((ev.clientX - r.left) / r.width) * b.width, ((ev.clientY - r.top) / r.height) * b.height];
        // On a sheet of several only the drawing that is edited takes clicks.
        if (v.cell && (mm[0] < v.cell[0] || mm[1] < v.cell[1] || mm[0] > v.cell[0] + v.cell[2] || mm[1] > v.cell[1] + v.cell[3])) return null;
        return [v.cx + ((mm[0] - v.frame.x - v.frame.w / 2) * v.scale) / 1000, v.cy - ((mm[1] - v.frame.y - v.frame.h / 2) * v.scale) / 1000];
      }
      /** A place, or the end of a drawn line within a reach of it on the paper. @param {number[]} p */
      function snapped(p) {
        const b = form.built(); const reach = (SNAP * b.view.scale) / 1000; let best = p; let near = reach;
        for (const e of b.snaps ? b.snaps() : []) for (let i = 0; i + 1 < e.segs.length; i += 2) { const far = Math.hypot(e.segs[i] - p[0], e.segs[i + 1] - p[1]); if (far < near) { near = far; best = [e.segs[i], e.segs[i + 1]]; } }
        return best;
      }
      function stop() {
        if (!pick) return;
        const { left } = pick; pick = null; band.hidden = true; rule.hidden = true; img.classList.remove('dm-picking');
        document.removeEventListener('keydown', onKey, true);
        form.say(''); if (left) left();
      }
      const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stop(); } else if (ev.key === 'Enter' && pick && pick.most && pick.points.length > 1) { ev.preventDefault(); ev.stopPropagation(); finish(); } };
      const finish = () => { const { points, done } = pick; stop(); done(points); };
      /** Ask for places in the preview, one per text of `words`; `area` shows the rectangle ('line': the line) between the last and the pointer; `left` is called when it ends, done or not; `snap` takes the drawn lines' ends; `most`: a line of up to so many points, done at Enter or a click on its last point again, its last text shown from then on; `test` says what is wrong with a place, which is then not taken. */
      function ask(words, area, done, left = undefined, snap = false, most = 0, test = undefined) {
        stop();
        pick = { words, points: [], first: null, area, done, left, snap, most, test };
        img.classList.add('dm-picking');
        document.addEventListener('keydown', onKey, true);
        form.say(t(words[0]));
        img.scrollIntoView({ block: 'nearest' });
      }
      img.addEventListener('click', (ev) => {
        const p = pick && placeOf(ev);
        if (!pick || !p) return;
        const wrong = pick.test ? pick.test(p) : ''; if (wrong) { form.say(wrong); return; }
        const q = pick.snap ? snapped(p) : p; const last = pick.points[pick.points.length - 1];
        if (pick.most && last && Math.hypot(q[0] - last[0], q[1] - last[1]) < (SNAP * form.built().view.scale) / 1000) { if (pick.points.length > 1) finish(); return; }
        pick.points.push(q);
        const r = preview.getBoundingClientRect(); pick.first = [ev.clientX - r.left, ev.clientY - r.top];
        if (pick.points.length < pick.words.length) { form.say(t(pick.words[pick.points.length])); return; }
        if (pick.most && pick.points.length < pick.most) { form.say(t(pick.words[pick.words.length - 1])); return; }
        finish();
      });
      img.addEventListener('pointermove', (ev) => {
        if (!pick || !pick.area || !pick.first) return;
        const r = preview.getBoundingClientRect(); const x = ev.clientX - r.left; const y = ev.clientY - r.top;
        if (pick.area === 'line') {
          const [dx, dy] = [x - pick.first[0], y - pick.first[1]];
          Object.assign(rule.style, { left: pick.first[0] + 'px', top: pick.first[1] + 'px', width: Math.hypot(dx, dy) + 'px', transform: `rotate(${Math.atan2(dy, dx)}rad)` }); rule.hidden = false; return;
        }
        Object.assign(band.style, { left: Math.min(x, pick.first[0]) + 'px', top: Math.min(y, pick.first[1]) + 'px', width: Math.abs(x - pick.first[0]) + 'px', height: Math.abs(y - pick.first[1]) + 'px' });
        band.hidden = false;
      });
      /** The rectangle between two clicks, or null (and said) when it is too small. */
      function areaOf(points) {
        const [a, b] = points; const crop = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])].map(cm);
        if (crop[2] - crop[0] < LEAST || crop[3] - crop[1] < LEAST) { form.say(t('drawing.form.pick.small')); return null; }
        return crop;
      }
      const corners = ['drawing.form.pick.corner1', 'drawing.form.pick.corner2'];

      const signs = signsUi.create(form, ask); const elements = picks.reader(form.id);
      const section = (name, title, ...content) => h('details', { class: 'dm-more', open: open[name] ? true : null, 'data-drawing-section': name, ontoggle: (ev) => { open[name] = ev.target.open; } },
        h('summary', { text: title }), h('div', { class: 'dm-stack-sm' }, ...content));
      const small = (options) => basic.button(Object.assign({ size: 'sm' }, options));

      /** The drawing's kind. */
      const kind = (d) => form.select(t('drawing.form.kind'), drawings.KINDS.map((k) => ({ value: k, label: t('drawing.list.kind.' + k) })), d.kind,
        (v) => { if (v === 'schedule' && (d.also || []).some(drawings.isDrawing)) { form.say(t('drawing.also.schedule')); form.render(); } else if (v !== d.kind) form.replace(asKind(d, v, form.storeys(), form.all())); }, { 'data-drawing-kind': '' });
      /** Asks for a section's line on the plan shown, which is turned by `angle`; done(line) gets it in the model, straightened to the building's or the model's direction when it lies near one. */
      const askLine = (done, left = undefined, angle = 0) => ask(['drawing.form.pick.line1', 'drawing.form.pick.line2'], 'line', (p) => {
        if (Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) < LEAST) { form.say(t('drawing.form.pick.small')); return; }
        const view = views.viewOf(angle); done(views.straightened(p.map((q) => view.at3([q[0], 0], q[1]).slice(0, 2)), form.turned()));
      }, left);
      const flag = (label, on, set, attrs) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label }, attrs))); el.checked = !!on; el.addEventListener('change', () => { set(el.checked); form.changed(); }); return el; };
      /** How a drawing is turned (degrees). @param {any} d */
      const angleOf = (d) => (d.turn === 'building' ? form.turned() : Number(d.turn) || 0);
      /** Whether a drawing follows the building's directions: asked for when the building stands askew, or the drawing has a turn. @param {any} d */
      const along = (d) => (!form.turned() && typeof d.turn !== 'number' ? [] : [form.select(t('drawing.form.along'), [{ value: 'building', label: t('drawing.form.along.building', { angle: i18n.formatNumber(form.turned(), { maximumFractionDigits: 1 }) }) }, { value: '', label: t('drawing.form.along.model') }]
        .concat(typeof d.turn === 'number' ? [{ value: 'own', label: t('drawing.form.along.own', { angle: i18n.formatNumber(d.turn, { maximumFractionDigits: 1 }) }) }] : []), typeof d.turn === 'number' ? 'own' : d.turn || '',
      (v) => { if (v !== 'own') { const was = angleOf(d); d.turn = v || undefined; if (d.kind === 'plan' || d.kind === 'ceiling') { Object.assign(d, views.movedPlan(d, was, angleOf(d))); if (!d.crop) delete d.crop; } } form.render(); }, { help: t('drawing.form.along.help'), 'data-drawing-along': '' })]);
      /** A section's line: along one of two axes at a place, or drawn on a plan, and the way it looks. @param {any} d */
      function cut(d) {
        const draw = async () => { if (await form.planShown()) askLine((line) => { d.line = line; delete d.at; delete d.turn; form.changed(); form.render(); }, () => form.again()); };
        const how = form.select(t('drawing.form.axis'), ['y', 'x'].map((v) => ({ value: v, label: t('drawing.form.axis.' + v) })).concat(d.line ? [{ value: 'line', label: t('drawing.form.axis.line') }] : []), d.line ? 'line' : d.axis,
          (v) => { if (v === 'line') return; if (d.line) { delete d.line; if (form.turned()) d.turn = 'building'; } d.axis = v; form.render(); }, { 'data-drawing-axis': '' });
        // About the middle of what the drawing shows, while the drawing itself is in the preview.
        const middle = () => { const b = form.built(); return b && b.view && !form.showing() ? b.view.cx : 0; };
        const turn = (angle, along) => { Object.assign(d, views.turnedTo(d, form.turned(), angle, along)); for (const k of ['turn', 'at']) if (d[k] === undefined) delete d[k]; };
        const angle = form.number(t('drawing.form.angle'), Math.round(views.lineAngle(d, form.turned()) * 100) / 100, (v) => { if (Number.isFinite(v)) turn(v, middle()); form.render(); }, { help: t('drawing.form.angle.help'), 'data-drawing-angle': '' });
        const byWall = async () => {
          const along = middle(); const who = await elements(); if (!(await form.planShown())) return;
          const at = (p) => { const b = form.built(); return b && b.snaps ? picks.elementAt(b.snaps(), p, (1.5 * b.view.scale) / 1000, (el) => { const e = who.of(el); return !!e && /^IFC(WALL|CURTAINWALL)/.test(e.cls); }) : null; };
          ask(['drawing.form.pick.wall'], false, ([p]) => { turn(picks.wayOf(/** @type {any} */ (at(p)).segs), along); form.changed(); form.render(); }, () => form.again(), false, 0, (p) => (at(p) ? '' : t('drawing.form.pick.wall.none')));
        };
        return [how, angle, small({ label: t('drawing.form.wall'), icon: 'rotate-cw', title: t('drawing.form.wall.tip'), 'data-drawing-wall': '', onClick: byWall }), ...(d.line ? [] : [...along(d), form.number(t('drawing.form.at'), d.at, (v) => { d.at = v; }, { help: t('drawing.form.at.help'), 'data-drawing-at': '' })]),
          flag(t('drawing.form.flip'), d.flip, (on) => { d.flip = on || undefined; }, { title: t('drawing.form.flip.tip'), 'data-drawing-flip': '' }),
          small({ label: t(d.line ? 'drawing.form.line.again' : 'drawing.form.line'), icon: 'pencil', title: t('drawing.form.line.tip'), 'data-drawing-line': '', onClick: draw })];
      }
      /** A new section by its line, drawn on the plan that is shown. @param {any} d */
      const newSection = (d) => small({ label: t('drawing.form.line.new'), icon: 'plus', title: t('drawing.form.line.new.tip'), 'data-drawing-line-new': '',
        onClick: () => askLine((line) => form.add(Object.assign(asKind({ kind: 'plan' }, 'section', form.storeys(), drawings.flat(form.all())), { line }, d.phase ? { phase: d.phase } : {})), undefined, angleOf(d)) });
      /** What is chosen for most plans: the measures, and what the rooms are coloured by. @param {any} d */
      const planFront = (d) => [
        form.select(t('drawing.form.measures'), drawings.MEASURES.map((m) => ({ value: m, label: t('drawing.form.measures.' + m) })), d.measures || 'walls', (v) => { d.measures = v === 'walls' ? undefined : v; },
          { help: t('drawing.form.measures.help'), 'data-drawing-measures': '' }),
        d.kind === 'plan' ? form.select(t('drawing.form.colours'), [{ value: '', label: t('drawing.form.colours.none') }].concat(drawings.COLOURS.map((c) => ({ value: c, label: t('drawing.form.colours.' + c) }))), d.colours || '', (v) => { d.colours = v || undefined; },
          { help: t('drawing.form.colours.help'), 'data-drawing-colours': '' }) : null].filter(Boolean);
      /** What else a plan has of its own: what is shown over its cut, and a section drawn on it. */
      const plan = (d) => [
        ...along(d),
        d.kind === 'plan' ? form.number(t('drawing.form.above'), d.above, (v) => { d.above = v || undefined; }, { help: t('drawing.form.above.help'), min: '0', 'data-drawing-above': '' }) : null, d.kind === 'plan' ? newSection(d) : null].filter(Boolean);

      /** The paper and the scale, in front. @param {any} d */
      const sheetFront = (d) => [
        form.select(t('drawing.form.paper'), drawings.PAPERS.map((p) => ({ value: p, label: p })), d.paper || 'A3', (v) => { d.paper = v === 'A3' ? undefined : v; }, { 'data-drawing-paper': '' }),
        form.select(t('drawing.form.scale'), [{ value: '', label: t('drawing.form.scale.auto') }].concat((d.scale && !drawings.SCALES.includes(d.scale) ? drawings.SCALES.concat(d.scale) : drawings.SCALES).map((s) => ({ value: String(s), label: `1:${s}` }))), d.scale ? String(d.scale) : '',
          (v) => { d.scale = Number(v) || undefined; }, { 'data-drawing-scale': '' })];
      function sheetSection(d) {
        const styled = form.styled();
        return section('sheet', t('drawing.form.sheet.group'), h('div', { class: 'dm-form-grid' },
          form.select(t('drawing.form.orientation'), ['landscape', 'portrait'].map((v) => ({ value: v, label: t('drawing.form.orientation.' + v) })), d.orientation || 'landscape',
            (v) => { d.orientation = v === 'landscape' ? undefined : v; }, { 'data-drawing-orientation': '' }),
          form.select(t('drawing.form.text'), [{ value: '', label: t('drawing.form.text.usual') }].concat((d.text && !drawings.TEXT_HEIGHTS.includes(d.text) ? drawings.TEXT_HEIGHTS.concat(d.text).sort((a, b) => a - b) : drawings.TEXT_HEIGHTS).map((v) => ({ value: String(v), label: `${i18n.formatNumber(v)} mm` }))), d.text ? String(d.text) : '',
            (v) => { d.text = Number(v) || undefined; }, { help: t('drawing.form.text.help'), 'data-drawing-text': '' }),
          styled.length ? form.select(t('drawing.form.styles'), ['model', 'app'].map((v) => ({ value: v, label: t('drawing.form.styles.' + v) })), d.styles || 'model', (v) => { d.styles = v === 'app' ? 'app' : undefined; },
            { help: t('drawing.form.styles.help', { materials: styled.join(', ') }), 'data-drawing-styles': '' }) : null));
      }
      function areaSection(d) {
        const limit = (i, key) => form.number(t('drawing.form.area.' + key), d.crop ? d.crop[i] : null, (v) => {
          const crop = (d.crop || [null, null, null, null]).slice(); crop[i] = v === undefined ? null : v;
          if (crop.some((x) => x !== null)) d.crop = crop; else { delete d.crop; delete d.detail; }
        }, { ['data-drawing-' + key]: '' });
        const change = () => { form.changed(); form.render(); };
        return section('area', t('drawing.form.area.group'), h('p', { class: 'dm-help dm-xs', text: t('drawing.form.area.about') }),
          h('div', { class: 'dm-row-wrap' },
            small({ label: t('drawing.form.area.pick'), icon: 'square-dashed', title: t('drawing.form.area.pick.hint'), 'data-drawing-area': '', onClick: () => ask(corners, true, (p) => { const crop = areaOf(p); if (crop) { d.crop = crop; change(); } }) }),
            d.crop ? small({ label: t('drawing.form.area.whole'), icon: 'undo-2', title: t('drawing.form.area.whole'), 'data-drawing-whole': '', onClick: () => { delete d.crop; delete d.detail; change(); } }) : null,
            d.detail ? null : small({ label: t('drawing.form.detail.add'), icon: 'plus', title: t('drawing.form.detail.add.hint'), 'data-drawing-detail': '',
              onClick: () => ask(corners, true, (p) => { const crop = areaOf(p); if (crop) form.add(detailOf(d, crop, form.all())); }) })),
          h('div', { class: 'dm-form-grid' }, limit(0, 'left'), limit(1, 'lower'), limit(2, 'right'), limit(3, 'upper'),
            d.detail ? form.text(t('drawing.form.detail.name'), d.detail, (v) => { d.detail = v ? v.slice(0, 8) : d.detail; }, { 'data-drawing-detail-name': '' }) : null));
      }
      function notesSection(d) {
        const field = /** @type {any} */ (h('dm-input', { label: t('drawing.form.notes.text'), 'data-drawing-note': '' }));
        field.value = noteText;
        field.addEventListener('input', () => { noteText = String(field.value); });
        const place = (words) => {
          const text = String(field.value || '').trim().slice(0, drawings.NOTE_LENGTH);
          if (!text) { form.say(t('drawing.form.notes.empty')); field.focus(); return; }
          ask(words, false, (p) => {
            const note = /** @type {any} */ ({ text, at: p[p.length - 1] }); if (p.length === 2) note.to = p[0];
            d.notes = (d.notes || []).concat([note]); noteText = ''; form.changed(); form.render();
          });
        };
        return section('notes', t('drawing.form.notes.group'), field,
          h('div', { class: 'dm-row-wrap' },
            small({ label: t('drawing.form.notes.add'), icon: 'plus', title: t('drawing.form.notes.add.hint'), 'data-drawing-note-add': '', onClick: () => place(['drawing.form.pick.at']) }),
            small({ label: t('drawing.form.notes.leader'), icon: 'message-square', title: t('drawing.form.notes.leader.hint'), 'data-drawing-leader-add': '', onClick: () => place(['drawing.form.pick.to', 'drawing.form.pick.at']) })),
          (d.notes || []).length ? h('ul', { class: 'dm-drawing-rows' }, d.notes.map((n, i) => h('li', { class: 'dm-row', 'data-drawing-note-row': String(i) }, h('span', { class: 'dm-grow', text: n.text }),
            small({ label: t('drawing.form.notes.move', { text: n.text }), icon: 'move', 'icon-only': true, variant: 'ghost', title: t('drawing.form.notes.move', { text: n.text }), 'data-drawing-note-move': '',
              onClick: () => ask(['drawing.form.pick.at'], false, (p) => { n.at = p[0]; form.changed(); }) }),
            small({ label: t('drawing.form.notes.remove', { text: n.text }), icon: 'trash-2', 'icon-only': true, variant: 'ghost', title: t('drawing.form.notes.remove', { text: n.text }), 'data-drawing-note-remove': '',
              onClick: () => { d.notes.splice(i, 1); if (!d.notes.length) delete d.notes; form.changed(); form.render(); } }))))
            : h('p', { class: 'dm-help dm-xs', text: t('drawing.form.notes.none') }));
      }
      function modelSection() {
        const list = form.inModel();
        if (!list.length) return null;
        const have = new Set(drawings.flat(form.all()).map((d) => d.ifc)); const more = list.filter((x) => !have.has(x.guid) && !form.carried().left.has(x.guid)).length;
        return section('model', t('drawing.form.model.group'), more ? h('p', { class: 'dm-help dm-xs', text: t('drawing.form.model.fetch.about') }) : null,
          more ? small({ label: t('drawing.form.model.fetch', { n: more }), icon: 'download', title: t('drawing.form.model.fetch.hint'), 'data-drawing-model-fetch': '', onClick: () => form.fetchFromModel() }) : null,
          form.carried().lines.length ? h('ul', { class: 'dm-help dm-xs', 'data-drawing-model-notes': '' }, form.carried().lines.map((text) => h('li', { text }))) : null,
          !form.removeFromModel ? null : h('p', { class: 'dm-help dm-xs', text: t('drawing.form.model.about') }), !form.removeFromModel ? null : h('ul', { class: 'dm-drawing-rows' }, list.map((x) => h('li', { class: 'dm-row', 'data-drawing-in-model': x.guid }, h('span', { class: 'dm-grow', text: x.name || x.guid }),
            small({ label: t('drawing.form.model.remove', { name: x.name || x.guid }), icon: 'trash-2', 'icon-only': true, variant: 'ghost', title: t('drawing.form.model.remove', { name: x.name || x.guid }), 'data-drawing-model-remove': '',
              onClick: () => form.removeFromModel(x) })))));
      }
      return { preview, kind, plan, planFront, sheetFront, cut, along, sections: (d) => (d.kind === 'schedule' ? [modelSection()] : [sheetSection(d), section('also', t('drawing.also.group'), ...alsoUi.content(d, form)), areaSection(d), notesSection(d), section('signs', t('drawing.signs'), ...signs.content(d)), modelSection()]).filter(Boolean), stop, pick: ask, picking: () => !!pick };
    }
    return { create, asKind, detailOf };
  });
})();
