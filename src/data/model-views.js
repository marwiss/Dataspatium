// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's own drawings as drawings of the app's definition (data/model-drawings; P-142): the cameras data/ifc-step reads out of the
 * file (each IfcAnnotation DRAWING's placement, view volume, view and scale) become a plan, a ceiling plan, a section or an elevation
 * with its cut, depth, area, scale, name, GlobalId and signs (viz/sheet-signs). IFC's own places go first (the sub-context's TargetView and TargetScale);
 * `EPset_Drawing`, Bonsai's set, is read only where they say nothing, and never written (B-134). What the definition has no place
 * for is said, drawing by drawing: a `left` drawing could not be made at all, a `partly` made one lacks something.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-views', ['data/model-drawings', 'data/drawing-view'], (drawings, views) => {
    /** How far a direction may be from an axis (about a quarter of a degree), and two heights or depths from each other (metres). */
    const STRAIGHT = 0.99999; const SAME = 0.01;
    const cm = (v) => Math.round(v * 1000) / 1000;
    const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    /** A view this near the model's axes (degrees) is along them. */
    const STRAIGHT_BY = 0.25;
    /** What a drawing of the app never shows, so that leaving it out needs no rule. */
    const NEVER = /^IFC(VIRTUALELEMENT|OPENINGELEMENT|OPENINGSTANDARDCASE|ANNOTATION|GRID)$/;
    const EVERYTHING = /^IFC(PRODUCT|ELEMENT|OBJECT|ROOT)$/;

    /** A scale as 1/n or 1:n in the set: n, or null. @param {any} text */
    function scaleOf(text) {
      const m = /^\s*(\d+(?:\.\d+)?)\s*[/:]\s*(\d+(?:\.\d+)?)\s*$/.exec(String(text || ''));
      const n = m && Number(m[1]) > 0 ? Number(m[2]) / Number(m[1]) : 0;
      return n >= 1 && n <= 5000 ? Math.round(n * 1000) / 1000 : null;
    }
    /** The classes of a list such as `IfcWall, IfcSlab`, in capitals; null for any other rule. @param {any} text */
    function classesOf(text) {
      const parts = String(text || '').slice(0, 2000).split(',').map((x) => x.trim()).filter(Boolean);
      return parts.length && parts.every((x) => /^Ifc[A-Za-z0-9]+$/.test(x)) ? parts.map((x) => x.toUpperCase()) : null;
    }
    /**
     * The set's Include as IDS's applicability: only a list of classes the model has, since a class above others would take nothing in
     * IDS, which names classes exactly. @returns {{rule: any[]|null, lost: boolean}}
     */
    function ruleOf(set, classes) {
      const text = String((set && set.include) || '').trim(); const out = String((set && set.exclude) || '').trim();
      const without = out ? classesOf(out) : []; const lost = !without || without.some((x) => !NEVER.test(x));
      if (!text) return { rule: null, lost };
      const list = classesOf(text);
      if (!list) return { rule: null, lost: true };
      if (list.some((x) => EVERYTHING.test(x))) return { rule: null, lost };
      const names = list.map((x) => [x, x + 'STANDARDCASE', x + 'ELEMENTEDCASE'].filter((n) => classes.has(n)));
      if (names.some((x) => !x.length)) return { rule: null, lost: true };
      const all = [...new Set(names.flat())];
      return { rule: [{ entity: { name: all.length === 1 ? all[0] : { enumeration: all } } }], lost };
    }
    /** The extent [u0, v0, u1, v1] as a crop: a limit outside the model is left open; null when it cuts nothing, false when it misses it. */
    function cropOf(area, whole) {
      if (area[0] >= whole[2] || area[2] <= whole[0] || area[1] >= whole[3] || area[3] <= whole[1]) return false;
      const crop = area.map((v, i) => ((i < 2 ? v > whole[i] : v < whole[i]) ? cm(v) : null));
      return crop.some((v) => v !== null) ? crop : null;
    }

    /**
     * One camera as a drawing. @param {any} v data/ifc-step drawing()'s view
     * @param {{storeys: Array<{name: string, floor: number}>, box: {min: number[], max: number[]}, classes: Set<string>, letter: () => string}} o
     * @returns {{drawing?: any, why?: string, lost: string[]}} why it could not be made, or what it lacks
     */
    function drawingOf(v, o) {
      const set = v.set || {}; const lost = []; const box = o.box;
      const view = v.view || String(set.view || '').trim().toUpperCase();
      if (v.perspective) return { why: 'perspective', lost };
      if (!/^(PLAN|REFLECTED_PLAN|SECTION|ELEVATION)_VIEW$/.test(view)) return { why: 'view', lost };
      if (!v.at || !v.volume) return { why: 'volume', lost };
      const { o: at, x: right, z: back } = v.at; const { width, height, near, far } = v.volume;
      const out = /** @type {any} */ ({});
      const flat = view === 'PLAN_VIEW' || view === 'REFLECTED_PLAN_VIEW';
      // The middle of the volume's face as the camera has it, and the camera's place along its own directions.
      const up = v.at.y; const mid = [0, 1, 2].map((i) => at[i] + right[i] * v.volume.middle[0] + up[i] * v.volume.middle[1]);
      const cut = [0, 1, 2].map((i) => mid[i] - back[i] * near);
      if (flat) {
        const sign = view === 'PLAN_VIEW' ? 1 : -1;
        if (back[2] * sign < STRAIGHT) return { why: 'tilted', lost };
        const under = o.storeys.filter((s) => s.floor <= cut[2] - 0.1 + SAME).sort((a, b) => b.floor - a.floor)[0];
        if (!under || cut[2] - under.floor > 20) return { why: 'storey', lost };
        Object.assign(out, { kind: sign > 0 ? 'plan' : 'ceiling', storey: under.name, cut: cm(cut[2] - under.floor) });
        const reach = Math.min(far - near, sign > 0 ? cut[2] - box.min[2] : box.max[2] - cut[2]);
        if (reach > SAME && (sign < 0 || Math.abs(reach - out.cut) > SAME)) out.depth = cm(reach);
        // Along the house's directions (P-1033): its part shown lies along them too.
        const stand = views.sideOf((Math.atan2(right[1] * sign, right[0] * sign) * 180) / Math.PI); const own = stand.side === '-y' && Math.abs(stand.turn) >= STRAIGHT_BY ? views.viewOf(stand.turn) : null;
        const w = (Math.abs(right[0]) * width + Math.abs(up[0]) * height) / 2; const h = (Math.abs(right[1]) * width + Math.abs(up[1]) * height) / 2;
        if (own) out.turn = stand.turn; else if (right[0] * sign < STRAIGHT) lost.push('turned');
        const [m, [u0, u1], [v0, v1]] = own ? [own.flat(mid), views.reachOf(box, own.right), views.reachOf(box, own.look)] : [mid, [0, 0], [0, 0]];
        const crop = own ? cropOf([m[0] - width / 2, m[1] - height / 2, m[0] + width / 2, m[1] + height / 2], [u0, v0, u1, v1]) : cropOf([mid[0] - w, mid[1] - h, mid[0] + w, mid[1] + h], [box.min[0], box.min[1], box.max[0], box.max[1]]);
        if (crop === false) return { why: 'outside', lost };
        if (crop) out.crop = crop;
      } else {
        if (up[2] < STRAIGHT) return { why: 'tilted', lost };
        // Looking to the left of its right, at any angle to the model's axes (P-948).
        const stand = views.sideOf((Math.atan2(right[1], right[0]) * 180) / Math.PI); if (Math.abs(stand.turn) < STRAIGHT_BY) stand.turn = 0;
        const own = views.elevation(stand); const at2 = own.project(cut); const [front, behind] = views.reachOf(box, own.look); const [u0, u1] = views.reachOf(box, own.right);
        if (view === 'SECTION_VIEW') {
          if (at2[2] <= front || at2[2] >= behind) return { why: 'outside', lost };
          out.kind = 'section'; out.id = o.letter();
          if (stand.turn) {
            // Its line as the camera has it, no longer than the building.
            const ends = [Math.max(u0, at2[0] - width / 2), Math.min(u1, at2[0] + width / 2)];
            Object.assign(out, { axis: stand.side === '-y' || stand.side === '+y' ? 'y' : 'x', line: (ends[1] - ends[0] > SAME ? ends : [u0, u1]).map((u) => own.at3([u, 0], at2[2]).slice(0, 2).map(cm)) });
          } else {
            const d = { axis: own.look[1] ? 'y' : 'x', flip: stand.side === '+y' || stand.side === '-x' };
            Object.assign(out, { axis: d.axis, at: cm(views.atOf(d, at2[2])) }, d.flip ? { flip: true } : {});
          }
          if (far - near < behind - at2[2] - SAME) out.depth = cm(far - near);
        } else Object.assign(out, { kind: 'elevation', side: stand.side }, stand.turn ? { turn: stand.turn } : {});
        const c = own.project(mid)[0];
        const crop = cropOf([c - width / 2, mid[2] - height / 2, c + width / 2, mid[2] + height / 2], [u0, box.min[2], u1, box.max[2]]);
        if (crop === false) return { why: 'outside', lost };
        if (crop) out.crop = crop;
      }
      const scale = v.scale || scaleOf(set.scale);
      if (scale) out.scale = scale; else lost.push('scale');
      const rule = ruleOf(set, o.classes);
      if (rule.rule) out.include = rule.rule;
      if (rule.lost) lost.push('rule');
      const own = D.require('viz/sheet-signs').fromIfc(v.signs || [], views.planeOf(out), !flat);
      if (own.signs.length) out.signs = own.signs.slice(0, drawings.MOST_SIGNS);
      // Symbols on their elements are an installation drawing's own (P-1683): it draws them anew, its words come with the labels.
      if (v.symbols && !v.other && out.kind === 'plan') out.services = { show: 'all', lines: 'double', say: [], flow: true };
      if (own.lost || v.unread || own.signs.length > drawings.MOST_SIGNS) lost.push('signs');
      if (v.name) out.name = v.name;
      out.ifc = v.guid;
      return { drawing: out, lost };
    }

    /**
     * The model's drawings the definition lacks, as drawings of it. @param {any[]} views data/ifc-step drawing()'s views
     * @param {any[]} have the definition's drawings
     * @param {{storeys: Array<{name: string, floor: number}>, box: {min: number[], max: number[]}, classes: Iterable<string>}} model
     * @returns {{drawings: any[], left: Array<{guid: string, name: string, why: string}>, partly: Array<{name: string, lost: string[]}>}}
     */
    function fromModel(views, have, model) {
      const all = drawings.flat(have); const known = new Set(all.map((d) => d.ifc).filter(Boolean));
      const used = new Set(all.filter((d) => d.kind === 'section').map((d) => d.id));
      const letter = () => { let id = LETTERS.find((c) => !used.has(c)); for (let n = 1; !id; n++) if (!used.has('S' + n)) id = 'S' + n; return id; };
      const o = { storeys: model.storeys, box: model.box, classes: new Set([...model.classes].map((c) => String(c).toUpperCase())), letter };
      const out = { drawings: [], left: [], partly: [] };
      for (const v of views || []) {
        if (known.has(v.guid)) continue;
        const got = drawingOf(v, o); const name = v.name || v.guid;
        if (!got.drawing) { out.left.push({ guid: v.guid, name, why: String(got.why) }); continue; }
        if (got.drawing.id) used.add(got.drawing.id);
        out.drawings.push(got.drawing);
        if (got.lost.length) out.partly.push({ name, lost: got.lost });
      }
      return out;
    }
    return { fromModel, scaleOf };
  });
})();
