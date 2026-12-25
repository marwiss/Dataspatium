// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Operations of catalogue 1.50.0 (core 1.59.0) for ai/write-tools: many elements of one operation in one step (create_elements), what
 * lies and stands on the site beside its terrain (create_geographic_element) and a curtain wall's grid (edit_curtain_wall). `build`
 * checks a call as far as the change set shows it and gives the step, with only what is given on it; what needs the model is the
 * core's to check. `describe` says the step in the person's language. A message never quotes what was sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-many', ['ai/model-ops', 'ai/many-steps'], (/** @type {any} */ catalogue, /** @type {any} */ many) => {
    const { LIMITS, ENUMS } = catalogue;
    /** The most a path is wide and a tree is high, as the core's _Landscape. */
    const MOST_WIDE = 500; const MOST_HIGH = 150;
    const FORMS = ['points', 'outline', 'path', 'tree'];
    const PANELS = ['IfcPlate', 'IfcDoor', 'IfcWindow'];

    /** @param {any} h ai/write-tools' helpers, with `single` that checks one step of another operation as a call of it is checked */
    function create(h) {
      const { given, finite, number, text, fmt } = h;
      const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
      const t = (k, p) => D.t(k, p);
      function known(v, where, keys) {
        if (!plain(v) || Object.keys(v).some((k) => !keys.includes(k))) throw new Error(`${where} is {${keys.join(', ')}}`);
      }
      /** [[x, y, z]] in metres, at least so many. @param {any} v @param {string} key @param {number} least @param {number} most */
      function points3(v, key, least, most) {
        if (!Array.isArray(v) || v.length < least || v.length > most || v.some((p) => !Array.isArray(p) || p.length !== 3 || !p.every(finite))) throw new Error(`${key} is a list of ${least} to ${most} points [x, y, z] in metres in the project's coordinates`);
        return v.map((p) => p.slice());
      }

      const BUILD = {
        create_elements(cs, a) {
          const name = given(a.operation) ? String(a.operation).trim() : '';
          if (!many.REPEATED.includes(name)) throw new Error(`operation must be one of ${many.REPEATED.join(', ')}`);
          if (a.common !== null && a.common !== undefined && !plain(a.common)) throw new Error(`common is an object of the fields every item of ${name} has, or null`);
          if (!Array.isArray(a.items) || !a.items.length || a.items.length > many.MOST || a.items.some((x) => !plain(x) || !Object.keys(x).length)) throw new Error(`items is a list of 1 to ${many.MOST} objects of ${name}'s fields`);
          // What is null in common, or undefined anywhere, says nothing.
          const common = Object.fromEntries(Object.entries(a.common || {}).filter(([, v]) => v !== null && v !== undefined));
          const items = a.items.map((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)));
          // Each item is checked as a call of the operation, on a change set that holds the items before it, so that it may name one.
          const trial = Object.assign({}, cs, { ops: cs.ops.slice() }); const built = [];
          items.forEach((x, i) => {
            let op;
            try { op = h.single(trial, name, Object.assign({}, a.common, x)); } catch (e) { throw new Error(`items[${i}]: ${String((e && e.message) || e)}`); }
            if (many.gives(name)) op.ref = 'new-' + (++trial.refs);
            trial.ops.push(op); built.push(op);
          });
          // Only the values the checks left (a name cut, a word in capitals), in the call's own form, never what they dropped: the core
          // would take it, and a server refuses it. What the items do not get alike from common is given in each of them instead.
          const op = { tool: many.TOOL, operation: name }; const shared = {};
          for (const k of Object.keys(common)) {
            const heirs = built.filter((_op, i) => !(k in items[i])).map((made) => made[k]);
            if (heirs.length && given(heirs[0]) && heirs.every((v) => JSON.stringify(v) === JSON.stringify(heirs[0]))) shared[k] = heirs[0];
          }
          const fits = many.fits(shared);
          if (items.length > fits) throw new Error(`common holds too much for ${items.length} items, since each of them gets all of it: ${fits > 1 ? `give at most ${fits} items in a step, and the rest in further steps` : 'make them one by one with ' + name}`);
          if (Object.keys(shared).length) op.common = shared;
          op.items = items.map((x, i) => {
            const out = {};
            for (const k of new Set([...Object.keys(common), ...Object.keys(x)])) {
              if (k in shared && !(k in x)) continue;
              if (x[k] !== null && given(built[i][k])) out[k] = built[i][k];
              else if (k in shared) out[k] = null;  // goes before common's
            }
            if (built[i].part_names) out.part_names = built[i].part_names;  // a curtain wall's parts in the person's language
            return Object.keys(out).length ? out : { name: null };
          });
          return op;
        },
        create_geographic_element(_cs, a) {
          const forms = FORMS.filter((k) => given(a[k]));
          if (forms.length !== 1) throw new Error('give one form: points with triangles, outline, path with width, or tree');
          const [form] = forms;
          if (given(a.triangles) !== (form === 'points')) throw new Error('triangles goes with points, and points with triangles');
          if (given(a.width) !== (form === 'path')) throw new Error('width goes with path, and path with width');
          const op = { tool: 'create_geographic_element' };
          for (const key of ['name', 'description', 'object_type']) { const v = text(a, key); if (v && v.trim()) op[key] = v.trim(); }
          if (given(a.predefined_type)) {
            op.predefined_type = String(a.predefined_type).trim().toUpperCase();
            if (op.predefined_type === 'TERRAIN') throw new Error("the ground itself is create_terrain's");
            if (!ENUMS.geographic_kinds.includes(op.predefined_type)) throw new Error(`predefined_type must be ${ENUMS.geographic_kinds.join(', ')} or null`);
            if (op.predefined_type === 'USERDEFINED' && !op.object_type) throw new Error('USERDEFINED needs object_type, what it is, such as ROAD');
          }
          if (form === 'points') {
            op.points = points3(a.points, 'points', 3, LIMITS.max_terrain_points);
            if (!Array.isArray(a.triangles) || !a.triangles.length || a.triangles.length > LIMITS.max_terrain_triangles) throw new Error(`triangles is a list of 1 to ${LIMITS.max_terrain_triangles} [i, j, k], indices into points from 0`);
            op.triangles = a.triangles.map((x) => {
              if (!Array.isArray(x) || x.length !== 3 || !x.every((i) => Number.isInteger(i) && i >= 0 && i < op.points.length) || new Set(x).size < 3) throw new Error(`each of triangles is three different indices into points, 0 to ${op.points.length - 1}`);
              return x.slice();
            });
          } else if (form === 'outline') op.outline = points3(a.outline, 'outline', LIMITS.min_outline_corners || 3, LIMITS.max_outline);
          else if (form === 'path') {
            op.path = points3(a.path, 'path', 2, LIMITS.max_outline);
            op.width = number(a, 'width', { positive: true });
            if (op.width > MOST_WIDE) throw new Error(`width is at most ${MOST_WIDE} m`);
          } else {
            known(a.tree, 'tree', ['at', 'height', 'crown', 'trunk']);
            const [at] = points3([a.tree.at], 'tree.at', 1, 1);
            const size = (key, required) => { try { return number(a.tree, key, { positive: true, required }); } catch (e) { throw new Error('tree.' + String((e && e.message) || e)); } };
            const height = size('height', true); const crown = size('crown', true); const trunk = size('trunk', false);
            if (height > MOST_HIGH || crown > MOST_HIGH) throw new Error(`a tree's height and crown are at most ${MOST_HIGH} m`);
            if (trunk !== null && trunk >= crown) throw new Error('tree.trunk is the diameter of the trunk, less than the crown');
            op.tree = Object.assign({ at, height, crown }, trunk !== null ? { trunk } : {});
          }
          return op;
        },
        edit_curtain_wall(cs, a) {
          if (!given(a.id)) throw new Error("id is required: the curtain wall's id, GlobalId or ref");
          const op = { tool: 'edit_curtain_wall', id: h.idOrRef(cs, a.id, 'id') };
          const made = h.stepOf(cs, op.id);
          if (made && made.tool.startsWith('create_') && made.ifc_class !== 'IfcCurtainWall') throw new Error(`${op.id} is no curtain wall`);
          const list = (key, most) => {
            if (a[key] === null || a[key] === undefined || (Array.isArray(a[key]) && !a[key].length)) return null;
            if (!Array.isArray(a[key]) || a[key].length > most) throw new Error(`${key} is a list of at most ${most}, or null`);
            return a[key];
          };
          const lines = list('lines', LIMITS.curtain_max_bays + LIMITS.curtain_max_rows); const panels = list('panels', LIMITS.curtain_max_panels);
          if (!lines && !panels) throw new Error('nothing to change: give lines, panels or both');
          if (lines) {
            const seen = new Set();
            op.lines = lines.map((x, i) => {
              const where = `lines[${i}]`;
              known(x, where, ['direction', 'line', 'at', 'remove']);
              const direction = given(x.direction) ? String(x.direction).trim().toLowerCase() : '';
              if (direction !== 'vertical' && direction !== 'horizontal') throw new Error(`${where}.direction is vertical or horizontal`);
              if (x.remove !== null && x.remove !== undefined && typeof x.remove !== 'boolean') throw new Error(`${where}.remove is true, false or null`);
              const out = { direction }; const remove = x.remove === true;
              if (given(x.line)) {
                if (!Number.isInteger(x.line) || x.line < 2) throw new Error(`${where}.line is the number of an inner line, from 2: the outer lines stay`);
                out.line = x.line;
                if (seen.has(direction + x.line)) throw new Error(`${where}: the line is given twice`);
                seen.add(direction + x.line);
              }
              if (given(x.at)) { if (!finite(x.at) || x.at <= 0) throw new Error(`${where}.at is metres from the curtain wall's start or foot to the line's middle`); out.at = x.at; }
              if (remove) out.remove = true;
              if (out.line === undefined ? remove || out.at === undefined : remove === (out.at !== undefined)) throw new Error(`${where}: a new line takes at; one with a number takes at, to move it, or remove true`);
              return out;
            });
          }
          if (panels) {
            const seen = new Set();
            op.panels = panels.map((x, i) => {
              const where = `panels[${i}]`;
              known(x, where, ['bay', 'row', 'type', 'ifc_class']);
              for (const key of ['bay', 'row']) if (!Number.isInteger(x[key]) || x[key] < 1) throw new Error(`${where}.${key} is a number from 1`);
              if (seen.has(`${x.bay},${x.row}`)) throw new Error(`${where}: the panel is given twice`);
              seen.add(`${x.bay},${x.row}`);
              const out = { bay: x.bay, row: x.row };
              if (given(x.type)) out.type = h.idOrRef(cs, x.type, `${where}.type`);
              if (given(x.ifc_class)) {
                const cls = PANELS.find((c) => c.toLowerCase() === String(x.ifc_class).trim().toLowerCase());
                if (!cls) throw new Error(`${where}.ifc_class is ${PANELS.join(', ')} or null`);
                if (out.type !== undefined && cls !== 'IfcPlate') throw new Error(`${where}: type is a plate type, so it does not go with a door or a window`);
                out.ifc_class = cls;
              }
              if (out.type === undefined && out.ifc_class === undefined) throw new Error(`${where} needs type or ifc_class`);
              return out;
            });
          }
          return op;
        },
      };

      const at3 = (p) => `(${p.slice(0, 2).map((x) => fmt(x)).join(', ')})`;
      const DESCRIBE = {
        create_elements(op) {
          const refs = op.refs || [];
          if (!many.gives(op.operation)) return t('ai.change.many.' + op.operation, { n: op.items.length, first: h.describeOp(many.item(op, 0)) });
          return t('ai.change.create_elements', { n: op.items.length, what: t('ai.change.many.' + op.operation), refs: refs.length > 1 ? `${refs[0]} – ${refs[refs.length - 1]}` : refs[0] || '', first: h.describeOp(many.item(op, 0)) });
        },
        create_geographic_element(op) {
          const kind = op.object_type || (op.predefined_type && op.predefined_type !== 'NOTDEFINED' ? op.predefined_type : '');
          const form = op.tree ? t('ai.change.geographic.tree', { at: at3(op.tree.at), height: fmt(op.tree.height), crown: fmt(op.tree.crown) })
            : op.path ? t('ai.change.geographic.path', { n: op.path.length, width: fmt(op.width) }) : t('ai.change.geographic.surface', { n: (op.outline || op.points).length });
          return t('ai.change.create_geographic_element', { ref: op.ref || '', name: [op.name, kind && kind !== op.name ? `(${kind})` : ''].filter(Boolean).join(' '), form });
        },
        edit_curtain_wall(op) {
          const parts = (op.lines || []).map((l) => t(l.remove ? 'ai.change.curtainwall.remove' : l.line ? 'ai.change.curtainwall.move' : 'ai.change.curtainwall.add.' + l.direction, { line: t('ai.change.curtainwall.' + l.direction), n: l.line || '', at: fmt(l.at) }))
            .concat((op.panels || []).map((p) => t(p.type !== undefined ? 'ai.change.curtainwall.type' : 'ai.change.curtainwall.class', { bay: p.bay, row: p.row, type: fmt(p.type), cls: p.ifc_class || '' })));
          return t('ai.change.edit_curtain_wall', { id: fmt(op.id), changes: parts.join('; ') });
        },
      };
      return {
        has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool),
        build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a),
        describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op),
      };
    }
    return { create };
  });
})();
