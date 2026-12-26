// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Three-way merge of IFC versions in the browser (decisions F140 a, F140.1, F150 a), with the same rules as the server's Python
 * version (IfcMerge's docs/rules.md): IfcMerge's script, copied unchanged from its repository into presets/ifcmerge/ (B-87; the commit
 * and SHA-256 are SOURCE and the folder's LICENSE), runs in a classic Blob worker of its own without internet. The three files go to
 * the worker as bytes and are merged as bytes, one character per byte, whatever their encoding, as the Python version does; the
 * merged file comes back as bytes, transferred. A worker is made for each merge and ended after it, or when `signal` aborts, so that
 * the three models' memory goes with it.
 *
 * `details` gives each conflict in the form of Dataregium's `conflict_details` (key, GlobalId, path, step id, attribute, op, base,
 * ours, theirs, version index), with what each side did, who deleted (`deletedBy`) and IfcMerge's kinds (`file` with `schema` or
 * `rewritten`, `duplicate-globalid`) besides. For a model dataset `mergeModel` takes the model's file as ours and the highest STEP id
 * any version of it has had (`_meta.model.maxId`) as the floor for new ids, and `adopt` makes a clean merge the model: an undoable
 * step (data/ifc-ops `ifc_stored`, in the history but not the recipe) that moves the comments on ours' renumbered additions to their
 * new ids, after which the floor is raised to the merge's `stats.maxId` (never lowered). Comments are what the dataset keys by STEP
 * id; a selection is by row and ends with any change of content, and BCF topics and viewpoints point at GlobalIds, which a merge
 * keeps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /**
   * The worker: IfcMerge loaded from the asset, then one merge per message ({id, base, ours, theirs, idFloor}, the files as
   * ArrayBuffers). It answers {id, progress} while it reads and merges, then {id, ok, result} with the merged file's bytes
   * transferred, or {id, ok: false, error, code, input, line}. Standalone: no references outside itself.
   */
  function dataspatiumIfcMergeWorker() {
    'use strict';
    var dm = self.__dataspatium;
    var loaded = dm.ready.then(function () { importScripts('dataspatium-asset://presets/ifc3way/ifc3way.js'); });
    var SIDES = ['base', 'ours', 'theirs'];
    var GUID = /^'([0-9A-Za-z_$]{22})'$/;
    /** The merged file's parts, bytes in UTF-8, as one array. */
    function joined(chunks) {
      var n = 0; var i;
      for (i = 0; i < chunks.length; i++) n += chunks[i].length;
      var out = new Uint8Array(n); var k = 0;
      for (i = 0; i < chunks.length; i++) { out.set(chunks[i], k); k += chunks[i].length; }
      return out;
    }
    /** The GlobalId a record begins with (rules 5.1), or null. */
    function guidOf(record) {
      if (typeof record !== 'string' || record.charAt(0) === '(') return null;
      var split = self.Ifc3Way.splitRecord(record);
      var m = split && split.attrs.length ? GUID.exec(split.attrs[0]) : null;
      return m ? m[1] : null;
    }
    /** The conflict as the page reads it (its texts already decoded, rules 2.6), with the GlobalId of its instance. */
    function readable(c, models) {
      var out = {};
      for (var key in c) out[key] = c[key];
      var guid = null;
      if (c.kind === 'duplicate-globalid') guid = guidOf(c.ours) || guidOf(c.theirs);
      else if (c.section === 'data' && typeof c.id === 'number') {
        for (var i = 0; i < 3 && !guid; i++) if (c[SIDES[i]] !== null || i === 0) guid = guidOf(models[i].entities.get(c.id));
      }
      out.guid = guid;
      return out;
    }
    /** Rooted records that only carry data to an object: the way up goes on through them. */
    var CARRIES = /^IFC(PROPERTYSET|ELEMENTQUANTITY|\w+PROPERTIES)$/;
    /** Records that nearly everything uses: what uses them is not what the conflict is about. */
    var COMMON = /^IFC(OWNERHISTORY|GEOMETRICREPRESENTATION(SUB)?CONTEXT|SIUNIT|UNITASSIGNMENT)$/;
    /**
     * The objects each conflict lies in (P-166), so that the person chooses for a wall and not for "#4711": the record itself when it
     * is an object, otherwise the objects that use it, through property sets, relationships and shapes. `elements` {id, guid, type,
     * name}, at most five, and `elementsTotal`, on each conflict, and `record`, the name of a property or quantity; a record is looked for in ours, then base, then theirs. Each pass
     * reads the file's records once, and only a file with conflicts is read.
     */
    function ownersOf(models, conflicts) {
      var MOST = 5000; var DEEP = 10;
      [1, 0, 2].forEach(function (k) {
        var ents = models[k].entities;
        var front = new Map(); var seen = new Map();
        var found = new Map();
        var add = function (next, id, c) {
          var had = seen.get(id);
          if (!had) { had = new Set(); seen.set(id, had); }
          if (had.has(c)) return;
          had.add(c);
          var rec = ents.get(id); var type = typeOfRec(rec).toUpperCase(); var guid = guidOf(rec);
          if (guid && /^IFCREL/.test(type)) {
            refsOf(rec).forEach(function (r) { var t = typeOfRec(ents.get(r)).toUpperCase(); if (guidOf(ents.get(r)) && !/^IFCREL/.test(t) && !CARRIES.test(t)) add(next, r, c); });
          } else if (guid && !CARRIES.test(type)) {
            if (!found.has(c)) found.set(c, []);
            found.get(c).push(thingOf(rec, id));
          } else if (!COMMON.test(type)) {
            if (!next.has(id)) next.set(id, []);
            next.get(id).push(c);
          }
        };
        conflicts.slice(0, MOST).forEach(function (c) { if (!c.elements && c.section === 'data' && typeof c.id === 'number' && ents.has(c.id)) {
          c.elements = []; c.elementsTotal = 0;
          var rec = ents.get(c.id);
          if (/^IFC(PROPERTY(?!SET)|QUANTITY)/i.test(typeOfRec(rec))) c.record = textOf(self.Ifc3Way.splitRecord(rec).attrs[0]) || '';
          add(front, c.id, c);
        } });
        for (var deep = 0; deep < DEEP && front.size; deep++) {
          var next = new Map();
          ents.forEach(function (rec, id) {
            var placed = null;
            refsOf(rec).forEach(function (r) {
              var list = front.get(r);
              if (!list) return;
              // A placement on another placement is another object's place, not this one's.
              if (placed === null) placed = /^IFCLOCALPLACEMENT$/i.test(typeOfRec(rec));
              if (placed && /^IFCLOCALPLACEMENT$/i.test(typeOfRec(ents.get(r)))) return;
              list.forEach(function (c) { add(next, id, c); });
            });
          });
          front = next;
        }
        found.forEach(function (list, c) { c.elements = list.slice(0, 5); c.elementsTotal = list.length; });
      });
      return conflicts;
    }
    /** An object as the page names it; a room by its long name, which is what it is called. */
    function thingOf(rec, id) {
      var type = typeOfRec(rec).toUpperCase(); var a = self.Ifc3Way.splitRecord(rec).attrs;
      return { id: id, guid: guidOf(rec), type: type, name: (type === 'IFCSPACE' && textOf(a[7])) || textOf(a[2]) || '' };
    }
    /** The conflict's key as data/ifc-merge details gives it ("<GlobalId>.Name", "#<id>.Name", "#<id>"). */
    function keyOf(c) {
      var head = c.kind === 'file' ? '*' : c.section === 'header' ? String(c.id) : c.guid ? String(c.guid) : '#' + c.id;
      if (c.kind === 'same-tie') return head + '/' + c.tie;
      var attr = c.attribute === null || c.attribute === undefined || c.kind === 'duplicate-globalid' || c.kind === 'file' ? null
        : (typeof c.attributeName === 'string' && c.attributeName ? c.attributeName : String(c.attribute));
      return attr === null ? head : head + '.' + attr;
    }
    /**
     * The person's choice for a conflict: under its own key, else under the key a server gives the same conflict, which names an
     * instance by its STEP id also when it has a GlobalId ("#59.Name", "#59"), and one that was deleted and is still referred to by the
     * deleted instance (Dataregium's conflict_details); else the choice for all.
     */
    function choiceOf(c, choices) {
      var keys = [keyOf(c)];
      if (c.section === 'data' && c.kind === 'reference-to-deleted') keys.push('#' + c.ref);
      else if (c.section === 'data' && c.kind !== 'same-tie') keys.push(keyOf({ kind: c.kind, section: c.section, id: c.id, attribute: c.attribute, attributeName: c.attributeName }));
      for (var i = 0; i < keys.length; i++) if (Object.prototype.hasOwnProperty.call(choices, keys[i])) return choices[keys[i]];
      return choices['*'];
    }
    /** Whether a person can settle the conflict by keeping one side (data/ifc-merge choosable). */
    function choosable(c) {
      if (c.section === 'header') return c.kind === 'attribute' && typeof c.attribute === 'number';
      if (c.section !== 'data' || typeof c.id !== 'number') return false;
      if (c.kind === 'attribute') return typeof c.attribute === 'number';
      if (c.kind === 'entity' || c.kind === 'delete-modify' || c.kind === 'same-tie') return true;
      return c.kind === 'reference-to-deleted' && (c.deletedBy === 'ours' || c.deletedBy === 'theirs') && typeof c.ref === 'number' && typeof c.attribute === 'number';
    }
    /** The end of a record that starts at i: the index after its ';', strings ('', with '' inside) skipped. */
    function recordEnd(u, i) {
      var inStr = false;
      for (var p = i; p < u.length; p++) {
        var b = u[p];
        if (inStr) { if (b === 39) { if (u[p + 1] === 39) p++; else inStr = false; } continue; }
        if (b === 39) inStr = true; else if (b === 59) return p + 1;
      }
      return u.length;
    }
    /** The byte ranges [start, end) of the records #id= among `wanted` in a STEP file; strings and comments skipped. */
    function recordRanges(u, wanted) {
      var out = new Map(); var n = u.length; var i = 0; var atStart = true; var inStr = false;
      while (i < n) {
        var c = u[i];
        if (inStr) { if (c === 39) { if (u[i + 1] === 39) i++; else inStr = false; } i++; continue; }
        if (c === 39) { inStr = true; atStart = false; i++; continue; }
        if (c === 47 && u[i + 1] === 42) { var e = i + 2; while (e < n - 1 && !(u[e] === 42 && u[e + 1] === 47)) e++; i = e + 2; continue; }
        if (c === 59) { atStart = true; i++; continue; }
        if (c === 32 || c === 9 || c === 10 || c === 13) { i++; continue; }
        if (atStart && c === 35) {
          var j = i + 1; var id = 0;
          while (j < n && u[j] >= 48 && u[j] <= 57) { id = id * 10 + (u[j] - 48); j++; }
          while (j < n && (u[j] === 32 || u[j] === 9 || u[j] === 10 || u[j] === 13)) j++;
          if (u[j] === 61) {
            var end = recordEnd(u, j + 1);
            if (wanted.has(id)) out.set(id, [i, end]);
            i = end; atStart = true; continue;
          }
        }
        atStart = false; i++;
      }
      return out;
    }
    /** The attributes of the record in u[start, end) as byte ranges, split at the commas of its outermost parentheses. */
    function attributeRanges(u, start, end) {
      var p = start; while (p < end && u[p] !== 40) p++;
      var out = []; var depth = 0; var from = p + 1; var inStr = false;
      for (var k = p; k < end; k++) {
        var b = u[k];
        if (inStr) { if (b === 39) { if (u[k + 1] === 39) k++; else inStr = false; } continue; }
        if (b === 39) inStr = true;
        else if (b === 40) depth++;
        else if (b === 41) { depth--; if (depth === 0) { out.push([from, k]); return out; } }
        else if (b === 44 && depth === 1) { out.push([from, k]); from = k + 1; }
      }
      return null;
    }
    /** Where a record not in the file goes: before the last ENDSEC (the DATA section's), or at the end. */
    function insertAt(u) {
      var word = [69, 78, 68, 83, 69, 67];
      for (var i = u.length - word.length; i >= 0; i--) {
        var hit = true;
        for (var k = 0; k < word.length && hit; k++) if (u[i + k] !== word[k]) hit = false;
        if (hit) return i;
      }
      return u.length;
    }
    var HEADER_NAMES = { FILE_DESCRIPTION: ['description'], FILE_NAME: ['name', null, 'author', 'organization', 'preprocessor_version', 'originating_system', 'authorization'] };
    /**
     * What both sides changed in the header, settled before the merge: by the person's choice, and the file's own name (FILE_NAME.name,
     * which a program sets at each saving) by itself, as the latest version has it when nobody chose (K47). Returns per side what goes
     * back to base's value, and the choices made; what nobody chose is left, and shown as a conflict. The program that wrote the file
     * (FILE_NAME.preprocessor_version) is the merge itself, `writer`, whatever the sides say, and never a conflict (P-6).
     */
    function headerEdits(models, choices, writer) {
      var edits = [null, {}, {}]; var chosen = [];
      var recordOf = function (m, type) { var r = m.header.filter(function (h) { return typeOfRec(h).toUpperCase() === type; }); return r.length === 1 ? self.Ifc3Way.splitRecord(r[0]) : null; };
      Object.keys(HEADER_NAMES).forEach(function (type) {
        var recs = models.map(function (m) { return recordOf(m, type); });
        if (recs.some(function (r) { return !r || r.attrs.length !== recs[0].attrs.length; })) return;
        HEADER_NAMES[type].forEach(function (name, i) {
          var v = recs.map(function (r) { return r.attrs[i]; });
          if (writer && name === 'preprocessor_version') {
            [v[0], "'" + writer.replace(/'/g, "''") + "'"].forEach(function (value, k) { (edits[k + 1][type] = edits[k + 1][type] || []).push({ attr: i, value: value }); });
            return;
          }
          if (!name || v[1] === v[0] || v[2] === v[0] || v[1] === v[2]) return;
          var own = type === 'FILE_NAME' && i === 0;
          var c = { kind: 'attribute', section: 'header', id: type, attribute: i, attributeName: name };
          var side = choices ? choiceOf(c, choices) : null;
          if (side !== 'ours' && side !== 'theirs') { if (!own) return; side = 'theirs'; } else if (!own) chosen.push({ key: keyOf(c), kind: c.kind, chosen: side });
          var loser = side === 'ours' ? 2 : 1;
          (edits[loser][type] = edits[loser][type] || []).push({ attr: i, value: v[0] });
        });
      });
      return { edits: edits, chosen: chosen };
    }
    /** A model with its header edited (headerEdits). */
    function withHeader(m, edits) {
      if (!edits) return m;
      m.header = m.header.map(function (h) {
        var list = edits[typeOfRec(h).toUpperCase()]; var s = list ? self.Ifc3Way.splitRecord(h) : null;
        if (!s) return h;
        list.forEach(function (e) { s.attrs[e.attr] = e.value; });
        return s.type + '(' + s.attrs.join(',') + ')';
      });
      return m;
    }
    /**
     * The person's choices made into edits of the losing side, so that the same script merges again without the conflict: the
     * losing side's record or attribute goes back to base's, so that the winning side's change is the only one (IfcMerge's rules
     * 9.1). A reference to a record the other side deleted: keeping the reference restores base's record on the deleting side;
     * keeping the deletion takes the attribute back to base's on the referring side. What nobody chose follows the choice of its cause
     * (`decided`, sidesOf), and so do the surfaces of a room's boundaries (P-3061). A quantity measured on what both sides reshaped is
     * nobody's choice (`counts`, countsOf; P-3108): it takes one side's value until it is measured anew. Returns the edits per side, what was chosen and what is to be measured.
     */
    function editsOf(conflicts, choices, bounds, decided, counts) {
      var edits = { ours: [], theirs: [] }; var chosen = []; var derived = 0; var counted = [];
      for (var i = 0; i < conflicts.length; i++) {
        var c = conflicts[i];
        if (!choosable(c) || c.section === 'header') continue;
        var key = keyOf(c);
        var calc = counts ? counts.of(c) : null;
        if (calc) { edits[decided.get(calc.guid) === 'ours' ? 'theirs' : 'ours'].push({ id: c.id, attr: c.attribute }); counted.push(calc); continue; }
        var own = bounds ? bounds.sideOf(c) : null;
        if (own && (c.kind === 'attribute' || c.kind === 'entity')) (c.elements || []).forEach(function (e) { if (e.type === 'IFCSPACE' && decided.has(e.guid)) own = decided.get(e.guid); });
        var side = own || choiceOf(c, choices) || (c.cause && decided.get(c.cause.roots[0].guid));
        if (side !== 'ours' && side !== 'theirs') continue;
        if (own) { bounds.left(c, own === 'ours' ? 'theirs' : 'ours').forEach(function (e) { edits[own === 'ours' ? 'theirs' : 'ours'].push(e); }); derived++; }
        var loser = side === 'ours' ? 'theirs' : 'ours';
        if (c.kind === 'attribute') edits[loser].push({ id: c.id, attr: c.attribute });
        else if (c.kind === 'same-tie') {
          // The losing side's own tie of the object goes: the object out of its relationship's list (tieEdits drops what is left empty).
          var rels = c[loser + 'Ties'] || [];
          for (var r = 0; r < rels.length; r++) edits[loser].push({ id: rels[r].rel, attr: rels[r].attr, remove: [c.id], tie: c.tie });
        } else if (c.kind === 'reference-to-deleted') {
          // A boundary of the losing side's own that names what went, a door for one, goes with it.
          if (own && bounds.isNew(c.id)) edits[loser].push({ id: c.id, drop: true });
          else if (side === c.deletedBy) edits[loser].push({ id: c.id, attr: c.attribute });
          else edits[c.deletedBy].push({ id: c.ref, attr: null });
        } else edits[loser].push({ id: c.id, attr: null });
        if (!own) chosen.push({ key: key, kind: c.kind, chosen: side });
      }
      return { edits: edits, chosen: chosen, derived: derived, counted: counted };
    }
    /**
     * A record that one side deleted and the other left as it was but for who owns it (IfcRoot.OwnerHistory): the first change in a
     * model gives every object without a history one, and that is no change of the person's, so the deletion stands (P-3056).
     */
    function untouched(c, models) {
      if (c.kind !== 'delete-modify' || c.section !== 'data' || (c.deletedBy !== 'ours' && c.deletedBy !== 'theirs')) return false;
      var was = models[0].entities.get(c.id); var is = models[c.deletedBy === 'ours' ? 2 : 1].entities.get(c.id);
      if (!was || !is || guidOf(was) === null || typeOfRec(was) !== typeOfRec(is)) return false;
      var a = self.Ifc3Way.splitRecord(was).attrs; var b = self.Ifc3Way.splitRecord(is).attrs;
      return a.length === b.length && a.every(function (x, i) { return i === 1 || x.trim() === b[i].trim(); });
    }
    /**
     * What the objects of the three files have to do with each other, by GlobalId: a room with what bounds it (`rooms`), a wall with
     * its openings and what fills them (`hosts` upwards, `holds` downwards), and walls that meet (`meets`).
     */
    function tiesBetween(models) {
      var out = { rooms: new Map(), hosts: new Map(), holds: new Map(), meets: new Map(), things: new Map() };
      var add = function (map, a, b) { if (!map.has(a)) map.set(a, new Set()); map.get(a).add(b); };
      var at = { IFCRELVOIDSELEMENT: [4, 5], IFCRELFILLSELEMENT: [4, 5], IFCRELCONNECTSPATHELEMENTS: [5, 6] };
      models.forEach(function (m) {
        m.entities.forEach(function (rec) {
          var type = typeOfRec(rec).toUpperCase(); var bound = BOUNDARY.test(type); var spec = bound ? [4, 5] : at[type];
          if (!spec) return;
          var s = self.Ifc3Way.splitRecord(rec); if (!s || s.attrs.length <= spec[1]) return;
          var ids = spec.map(function (i) { return refsOf(s.attrs[i])[0]; });
          var two = ids.map(function (id) { return id === undefined ? null : guidOf(m.entities.get(id)); });
          if (!two[0] || !two[1]) return;
          two.forEach(function (g, i) { if (!out.things.has(g)) out.things.set(g, thingOf(m.entities.get(ids[i]), ids[i])); });
          if (bound) add(out.rooms, two[1], two[0]);
          else if (type === 'IFCRELCONNECTSPATHELEMENTS') { add(out.meets, two[0], two[1]); add(out.meets, two[1], two[0]); } else { add(out.hosts, two[1], two[0]); add(out.holds, two[0], two[1]); }
        });
      });
      return out;
    }
    /** Records that only carry or tie, whose conflicts are no change of an object's own form. */
    var NOT_FORM = /^IFC(REL|PROPERTY|QUANTITY|ELEMENTQUANTITY|COMPLEXPROPERTY)/;
    /**
     * What the conflicts come from (P-3056), so that the person answers one question for each cause: a wall that both sides moved or
     * reshaped, with the walls that end at it and the rooms beside it, whose outlines, quantities and boundaries were worked out from
     * it; and an object that one side took away, with what went with it. `cause` on each such conflict: {kind: 'moved' | 'changed' |
     * 'deleted', by, roots, follows, rooms}, one object shared by all the conflicts of the cause. Two walls beside the same room are
     * one cause, since the room can only follow one side.
     */
    function causesOf(models, conflicts) {
      if (!conflicts.some(function (c) { return (c.elements || []).length; })) return conflicts;
      var ties = tiesBetween(models); var things = new Map(); var form = new Set(); var hit = new Set(); var gone = new Map();
      var whole = function (c) { return Array.isArray(c.elements) && c.elements.length > 0 && c.elements.length === Number(c.elementsTotal); };
      var deletes = function (c) { return c.kind === 'delete-modify' || c.kind === 'reference-to-deleted'; };
      var missing = function (e, side) { return side === 'ours' || side === 'theirs' ? models[0].entities.has(e.id) && !models[SIDES.indexOf(side)].entities.has(e.id) : false; };
      // What a person writes of a thing (its name, its properties) comes from no move: a question of its own.
      var written = function (c) {
        if (deletes(c)) return false;
        return /^IFC(COMPLEX)?PROPERTY/i.test(String(c.entity || '')) || (!!c.attributeName && c.elements.some(function (e) { return e.id === c.id; }) && !/^(ObjectPlacement|Representation|Overall(Width|Height))$/.test(c.attributeName));
      };
      conflicts.forEach(function (c) {
        if (!whole(c) || written(c)) return;
        c.elements.forEach(function (e) {
          if (!things.has(e.guid) || e.at) things.set(e.guid, e);
          if (deletes(c)) { if (missing(e, c.deletedBy)) gone.set(e.guid, c.deletedBy); return; }
          hit.add(e.guid);
          if (c.elements.length === 1 && !NOT_FORM.test(String(c.entity || '').toUpperCase())) form.add(e.guid);
        });
      });
      var each = function (map, g, fn) { if (map.has(g)) map.get(g).forEach(fn); };
      var both = function (e) { return !!e.moved && e.moved.ours > 0.0005 && e.moved.theirs > 0.0005; };
      /** Union of what belongs together. */
      var parent = new Map();
      var top = function (g) { while (parent.get(g) !== g) g = parent.get(g); return g; };
      var join = function (a, b) { if (!parent.has(a)) parent.set(a, a); if (!parent.has(b)) parent.set(b, b); a = top(a); b = top(b); if (a !== b) parent.set(b, a); };
      var root = new Set();
      form.forEach(function (g) { if (!/^IFC(SPACE|OPENING)/.test(things.get(g).type)) root.add(g); });
      // A wall that ends at one that moved, or a door in it, follows it: it stands still, or went along its own line or with the wall.
      var follows = function (g, by) {
        var e = things.get(g); var x = things.get(by);
        if (!both(x) || by === g) return false;
        if (!both(e) || e.along) return !x.along;
        return ['ours', 'theirs'].every(function (s) { return x.at && e.at && x.at[s] && e.at[s] && x.at[s].every(function (v, i) { return Math.abs((v - x.at.base[i]) - (e.at[s][i] - e.at.base[i])) < 0.0005; }); }) && ties.hosts.has(g);
      };
      Array.from(root).forEach(function (g) {
        var led = false;
        var look = function (by) { if (form.has(by) && follows(g, by)) led = true; };
        each(ties.meets, g, look); each(ties.hosts, g, function (o) { look(o); each(ties.hosts, o, look); });
        if (led) root.delete(g);
      });
      root.forEach(function (g) {
        join(g, g);
        each(ties.rooms, g, function (r) { if (hit.has(r)) join(g, r); });
        each(ties.meets, g, function (w) { if (hit.has(w) && !root.has(w)) join(g, w); });
        each(ties.holds, g, function (o) { join(g, o); each(ties.holds, o, function (f) { if (!root.has(f) && !gone.has(f)) join(g, f); each(ties.rooms, f, function (r) { if (hit.has(r)) join(g, r); }); }); });
      });
      // What went with something taken away: its opening, and what filled it.
      gone.forEach(function (side, g) {
        if (parent.has(g) && root.has(g)) return;
        join('- ' + g, '- ' + g);
        each(ties.hosts, g, function (h) { if (gone.get(h) === side) join('- ' + h, '- ' + g); });
      });
      var causes = new Map();
      parent.forEach(function (_p, name) { var k = top(name); if (!causes.has(k)) causes.set(k, []); causes.get(k).push(name); });
      causes.forEach(function (names, k) {
        var del = k.slice(0, 2) === '- '; var guids = names.map(function (n) { return del ? n.slice(2) : n; });
        var thing = function (g) { var e = things.get(g) || ties.things.get(g); return { id: e.id, guid: e.guid, type: e.type, name: e.name, moved: e.moved, at: e.at }; };
        var heads = del ? guids.filter(function (g) { var up = false; each(ties.hosts, g, function (h) { if (guids.indexOf(h) >= 0) up = true; }); return !up; }) : guids.filter(function (g) { return root.has(g); });
        // An opening by itself is nothing to a person: what fills it is.
        if (del) heads = heads.map(function (g) { var f = null; if (/^IFCOPENING/.test(thing(g).type)) each(ties.holds, g, function (x) { if (guids.indexOf(x) >= 0) f = x; }); return f || g; });
        var order = function (g) { return /^IFCSPACE/.test(thing(g).type) ? 1 : 0; };
        var rest = guids.filter(function (g) { return heads.indexOf(g) < 0 && !/^IFCOPENING/.test(thing(g).type); }).sort(function (a, b) { return order(a) - order(b); });
        causes.set(k, { kind: del ? 'deleted' : heads.some(function (g) { return both(things.get(g)); }) ? 'moved' : 'changed', by: del ? gone.get(guids[0]) : null, roots: heads.map(thing), follows: rest.map(thing), rooms: rest.filter(function (g) { return order(g) === 1; }).length });
      });
      conflicts.forEach(function (c) {
        if (!whole(c) || written(c)) return;
        var del = deletes(c); var tie = /^IFCREL/i.test(String(c.entity || '')) || c.elements.length > 1;
        var of = c.elements.map(function (e) { var n = (del && gone.has(e.guid) ? '- ' : '') + e.guid; return parent.has(n) ? top(n) : null; });
        if (del) of = of.filter(function (k) { return k && k.slice(0, 2) === '- '; });
        var known = of.filter(Boolean);
        if (known.length && (tie || known.length === of.length) && known.every(function (k) { return k === known[0]; })) c.cause = causes.get(known[0]);
      });
      return conflicts;
    }
    /**
     * The side chosen for each cause, by the GlobalIds of all it concerns, from the choices of its conflicts when they agree: what is
     * not a question of its own (a room's boundaries, a conflict that a choice brings up) is settled the same way (P-3061).
     */
    function sidesOf(conflicts, choices, decided) {
      var said = new Map();
      conflicts.forEach(function (c) {
        if (!c.cause || !choosable(c)) return;
        var side = choiceOf(c, choices); if (!said.has(c.cause)) said.set(c.cause, new Set());
        if (side) said.get(c.cause).add(side);
      });
      said.forEach(function (sides, cause) {
        var side = Array.from(sides)[0];
        if (sides.size === 1 && (side === 'ours' || side === 'theirs')) cause.roots.concat(cause.follows).forEach(function (e) { decided.set(e.guid, side); });
      });
    }
    var userCache = new WeakMap();
    /** How many times each record is referred to, but by its colours and layers, and by what is placed in it. */
    function usersOf(m) {
      var got = userCache.get(m); if (got) return got;
      got = new Map(); userCache.set(m, got);
      m.entities.forEach(function (rec) { var type = typeOfRec(rec); if (/^IFC(STYLEDITEM|PRESENTATIONLAYER)/i.test(type)) return; refsOf(/^IFCLOCALPLACEMENT$/i.test(type) ? self.Ifc3Way.splitRecord(rec).attrs[1] : rec).forEach(function (x) { got.set(x, (got.get(x) || 0) + 1); }); });
      return got;
    }
    /** The records only this object's placement and shape (or the attributes named) use, in one model. What it is placed in, contexts and shared shapes are not its own. */
    function ownRecords(m, id, attrs) {
      var ents = m.entities; var split = ents.has(id) ? self.Ifc3Way.splitRecord(ents.get(id)) : null; var set = new Set(); if (!split) return set;
      var inner = new Map(); var queue = [];
      var use = function (x) { inner.set(x, (inner.get(x) || 0) + 1); if (!set.has(x) && ents.has(x) && !/^IFC(GEOMETRICREPRESENTATION(SUB)?CONTEXT|REPRESENTATIONMAP|OWNERHISTORY)$/i.test(typeOfRec(ents.get(x)))) { set.add(x); queue.push(x); } };
      var down = function (x) { var rec = ents.get(x); return refsOf(/^IFCLOCALPLACEMENT$/i.test(typeOfRec(rec)) ? self.Ifc3Way.splitRecord(rec).attrs[1] : rec); };
      attrs.forEach(function (a) { refsOf(split.attrs[a]).forEach(use); });
      while (queue.length) down(queue.pop()).forEach(use);
      var users = usersOf(m);
      for (var any = true; any;) { any = false; set.forEach(function (x) { if ((users.get(x) || 0) > (inner.get(x) || 0)) { any = true; set.delete(x); down(x).forEach(function (y) { inner.set(y, inner.get(y) - 1); }); } }); }
      return set;
    }
    /** What takes an object's form, or the attributes named, back to base's on a side; empty when that side left it as it was. */
    function formBack(models, s, id, attrs) {
      var base = models[0].entities; var here = models[s].entities; var edits = []; if (!base.has(id) || !here.has(id)) return edits;
      var was = self.Ifc3Way.splitRecord(base.get(id)).attrs; var is = self.Ifc3Way.splitRecord(here.get(id)).attrs;
      attrs.forEach(function (a) { if (was[a] !== is[a]) edits.push({ id: id, attr: a }); });
      ownRecords(models[0], id, attrs).forEach(function (x) { if (here.get(x) !== base.get(x)) edits.push({ id: x, attr: null }); });
      ownRecords(models[s], id, attrs).forEach(function (x) { if (!base.has(x)) edits.push({ id: x, drop: true }); });
      return edits;
    }
    /** The same for the object's own quantities. */
    function quantitiesBack(models, s, id) {
      var base = models[0].entities; var here = models[s].entities; var edits = []; var now = tiesOf(models[s]).get(id);
      (tiesOf(models[0]).get(id) || new Map()).forEach(function (list, name) {
        var t = list[0]; var set = base.get(t.by); if (list.length !== 1 || !set || !/^IFCELEMENTQUANTITY$/i.test(typeOfRec(set)) || refsOf(self.Ifc3Way.splitRecord(base.get(t.rel)).attrs[t.attr]).length !== 1) return;
        var members = function (ents, by) { var q = ents.get(by) ? self.Ifc3Way.splitRecord(ents.get(by)) : null; return q ? refsOf(q.attrs[5]) : []; };
        if (!here.has(t.rel)) edits.push({ id: t.rel, attr: null });
        if (here.has(t.by) && self.Ifc3Way.splitRecord(here.get(t.by)).attrs[5] !== self.Ifc3Way.splitRecord(set).attrs[5]) edits.push({ id: t.by, attr: 5 });
        members(base, t.by).forEach(function (q) { if (here.get(q) !== base.get(q)) edits.push({ id: q, attr: null }); });
        var old = new Set(members(base, t.by)); members(here, t.by).forEach(function (q) { if (!old.has(q) && !base.has(q)) edits.push({ id: q, drop: true }); });
        // The set written anew under the same name goes with its values.
        ((now && now.get(name)) || []).forEach(function (n) {
          if (base.has(n.rel) || base.has(n.by) || refsOf(self.Ifc3Way.splitRecord(here.get(n.rel)).attrs[n.attr]).length !== 1) return;
          [n.rel, n.by].concat(members(here, n.by)).forEach(function (x) { if (!base.has(x)) edits.push({ id: x, drop: true }); });
        });
      });
      return edits;
    }
    var FORM = [5, 6];
    /** Where an object stands in its own placement, as the file has it. */
    function spotOf(m, id) {
      for (var i = 0, path = [5, 1, 0]; i < 3; i++) { var rec = m.entities.get(id); var split = rec ? self.Ifc3Way.splitRecord(rec) : null; id = split ? refsOf(split.attrs[path[i]])[0] : undefined; if (id === undefined) return null; }
      return coordsOf(m.entities.get(id));
    }
    function coordsOf(rec) { var c = /\(\s*\(([^()]*)\)\s*\)$/.exec(String(rec || '')); var v = c ? c[1].split(',').map(Number) : []; return v.length > 1 && v.every(isFinite) ? v : null; }
    var WALLISH = /^IFC(WALL|WALLSTANDARDCASE|WALLELEMENTEDCASE|VIRTUALELEMENT)$/i;
    /**
     * What a side changed because of the root of a cause, when the other side's answer holds for it (P-3083): the outline and the
     * quantities of the rooms beside it, which nothing but the walls decides, and the length of the walls that end at it. They are no
     * conflicts when only that side worked them out, and would stand as they were made for a wall that is no longer there. A room
     * whose other walls the side has changed too, a new height of the room, and a wall changed in any other way are the
     * person's own and stay. @returns [{thing, edits}]
     */
    function consequences(models, ties, cause, s) {
      var base = models[0].entities; var here = models[s].entities; var other = models[3 - s].entities; var out = [];
      var own = new Set(cause.roots.concat(cause.follows).map(function (e) { return e.guid; })); var undone = new Set();
      var id = function (g) { var e = ties.things.get(g); return e && base.has(e.id) && guidOf(base.get(e.id)) === g ? e.id : null; };
      var each = function (map, g, fn) { if (map.has(g)) map.get(g).forEach(fn); };
      var add = function (g, edits) { if (edits.length) out.push({ thing: ties.things.get(g), edits: edits }); };
      var changed = function (g) { var x = id(g); if (x === null) return guidOf(here.get(ties.things.get(g).id)) === g; return !here.has(x) || formBack(models, s, x, FORM).length > 0; };
      var far = 0; cause.roots.forEach(function (e) { var a = base.has(e.id) && spotOf(models[0], e.id); var b = here.has(e.id) && spotOf(models[s], e.id); if (a && b) far = Math.max(far, Math.hypot(b[0] - a[0], b[1] - a[1])); });
      /** Whether a wall is only longer or shorter, by no more than the root moved. */
      var reached = function (x) {
        var was = ownRecords(models[0], x, FORM); var is = ownRecords(models[s], x, FORM); if (!far || was.size !== is.size) return false;
        var spot = null; for (var k = x, i = 0, path = [5, 1, 0]; i < 3 && k !== undefined; i++) { var rs = base.get(k) && self.Ifc3Way.splitRecord(base.get(k)); k = rs ? refsOf(rs.attrs[path[i]])[0] : undefined; if (i === 2) spot = k; }
        var place = refsOf(self.Ifc3Way.splitRecord(base.get(refsOf(self.Ifc3Way.splitRecord(base.get(x)).attrs[5])[0]) || 'X()').attrs[1])[0]; var dirs = place === undefined ? [] : self.Ifc3Way.splitRecord(base.get(place)).attrs; var dir = coordsOf(base.get(refsOf(dirs[dirs.length - 1])[0])) || [1, 0];
        var fine = true;
        was.forEach(function (y) {
          var a = base.get(y); var b = here.get(y); if (!is.has(y)) fine = false; if (!fine || a === b) return;
          var type = typeOfRec(a).toUpperCase(); if (type !== typeOfRec(b).toUpperCase()) { fine = false; return; }
          if (type === 'IFCRECTANGLEPROFILEDEF') { var p = self.Ifc3Way.splitRecord(a).attrs; var q = self.Ifc3Way.splitRecord(b).attrs; fine = p.every(function (v, n) { return n === 3 ? Math.abs(Number(v) - Number(q[n])) <= far * 1.001 : v === q[n]; }); return; }
          var c = type === 'IFCCARTESIANPOINT' ? coordsOf(a) : null; var d = c ? coordsOf(b) : null; if (!c || !d || c.length !== d.length) { fine = false; return; }
          var dx = d[0] - c[0]; var dy = d[1] - c[1]; if (Math.hypot(dx, dy) > far * 1.001 || (c.length > 2 && d[2] !== c[2])) fine = false;
          else fine = y === spot ? Math.abs(dx * dir[1] - dy * dir[0]) <= far * 0.001 : dy === 0;
        });
        return fine;
      };
      cause.roots.forEach(function (e) {
        each(ties.meets, e.guid, function (g) {
          var x = id(g); if (x === null || undone.has(g) || own.has(g) || !here.has(x)) return;
          var lead = false; each(ties.meets, g, function (w) { if (!own.has(w) && changed(w)) lead = true; }); var back = formBack(models, s, x, FORM); if (lead || !back.length || !reached(x)) return;
          undone.add(g); add(g, back.concat(quantitiesBack(models, s, x)));
        });
      });
      var rooms = new Set(); var beside = function (g) { each(ties.rooms, g, function (x) { rooms.add(x); }); };
      cause.roots.concat(cause.follows).forEach(function (e) { if (/^IFCSPACE$/i.test(e.type)) return; beside(e.guid); each(ties.holds, e.guid, function (o) { each(ties.holds, o, beside); }); });
      rooms.forEach(function (g) {
        var x = id(g); if (x === null) return;
        var lead = false; ties.rooms.forEach(function (set, w) { if (!lead && set.has(g) && !own.has(w) && !undone.has(w) && WALLISH.test(ties.things.get(w).type) && changed(w)) lead = true; });
        if (lead) return;
        // Taken away with the wall that stands after all: it is back with what tied it in.
        if (!here.has(x)) { if (other.has(x)) add(g, [{ id: x, attr: null }]); return; }
        var high = function (m) { var v = []; ownRecords(m, x, FORM).forEach(function (y) { if (/^IFCEXTRUDEDAREASOLID$/i.test(typeOfRec(m.entities.get(y)))) v.push(self.Ifc3Way.splitRecord(m.entities.get(y)).attrs[3]); }); return v.join(); };
        var a = spotOf(models[0], x); var b = spotOf(models[s], x); if (high(models[0]) !== high(models[s]) || (a && b && a[2] !== b[2])) return;
        var edits = formBack(models, s, x, FORM).concat(quantitiesBack(models, s, x)); var told = edits.length;
        base.forEach(function (t, k) { if (!BOUNDARY.test(typeOfRec(t)) || refsOf(self.Ifc3Way.splitRecord(t).attrs[4])[0] !== x) return; if (!here.has(k)) { var by = refsOf(self.Ifc3Way.splitRecord(t).attrs[5])[0]; if (here.has(by)) edits.push({ id: k, attr: null }); } else edits = edits.concat(formBack(models, s, k, FORM)); });
        here.forEach(function (t, k) { if (base.has(k) || !BOUNDARY.test(typeOfRec(t))) return; var at = self.Ifc3Way.splitRecord(t).attrs; if (refsOf(at[4])[0] !== x || !base.has(refsOf(at[5])[0])) return; edits.push({ id: k, drop: true }); ownRecords(models[s], k, [6]).forEach(function (y) { if (!base.has(y)) edits.push({ id: y, drop: true }); }); });
        if (told || edits.length) out.push({ thing: ties.things.get(g), edits: edits });
      });
      return out;
    }
    /**
     * The rooms whose outline is one side's though both sides have changed walls round them, which the merge leaves (P-3083): of those
     * chosen about, or left out of `consequences`. [{guid, name, walls}]
     */
    function outlinesLeft(models, rooms) {
      if (!rooms.size) return []; var ties = tiesBetween(models); var out = [];
      rooms.forEach(function (g) {
        var walls = [[], []];
        ties.rooms.forEach(function (set, w) {
          var e = ties.things.get(w); if (!set.has(g) || !WALLISH.test(e.type)) return;
          var there = models.map(function (m) { return guidOf(m.entities.get(e.id)) === w; });
          for (var s = 1; s < 3; s++) if (there[s] !== there[0] || (there[0] && formBack(models, s, e.id, FORM).length)) walls[s - 1].push(e.name || w);
        });
        var e = ties.things.get(g); if (e && walls[0].length && walls[1].length) out.push({ guid: g, name: e.name, walls: Array.from(new Set(walls[0].concat(walls[1]))) });
      });
      return out;
    }
    /**
     * The rooms whose boundaries both sides wrote anew, with new GlobalIds (as the core does when a room's outline changes): merged,
     * each would stand twice (P-3061). The losing side's new boundaries of such a room go, with their surfaces: the side chosen for
     * the room's cause wins, else the latest version. Those of a thing that only the losing side has drawn stay: nothing else tells of it. A boundary
     * that stays and pointed at one that goes (a window's at its wall's) points where base had it, or nowhere. Returns edits as editsOf, and how many boundaries.
     */
    function doubledRooms(models, decided) {
      var edits = { ours: [], theirs: [] }; var n = 0; var known = new Set();
      models[0].entities.forEach(function (rec) { if (BOUNDARY.test(typeOfRec(rec))) known.add(guidOf(rec)); });
      var guids = models.map(function (m) { var all = null; return function (g) { if (!all) { all = new Set(); m.entities.forEach(function (rec) { var x = guidOf(rec); if (x) all.add(x); }); } return all.has(g); }; });
      var fresh = [1, 2].map(function (s) {
        var by = new Map();
        models[s].entities.forEach(function (rec, id) {
          if (!BOUNDARY.test(typeOfRec(rec)) || known.has(guidOf(rec))) return;
          var split = self.Ifc3Way.splitRecord(rec); var room = split ? guidOf(models[s].entities.get(refsOf(split.attrs[4])[0])) : null;
          if (room) { if (!by.has(room)) by.set(room, []); by.get(room).push(id); }
        });
        return by;
      });
      var bounds = null; var gone = [new Set(), new Set()];
      fresh[0].forEach(function (_list, room) {
        if (!fresh[1].has(room)) return;
        var s = decided.get(room) === 'ours' ? 2 : 1; var side = SIDES[s];
        if (!bounds) bounds = boundsOf(models);
        fresh[s - 1].get(room).forEach(function (id) {
          var by = guidOf(models[s].entities.get(refsOf(self.Ifc3Way.splitRecord(models[s].entities.get(id)).attrs[5])[0])); if (by && !guids[0](by) && !guids[3 - s](by)) return;
          n++; gone[s - 1].add(id); edits[side].push({ id: id, drop: true }); bounds.left({ id: id }, side).forEach(function (e) { edits[side].push(e); }); });
      });
      gone.forEach(function (ids, i) {
        if (ids.size) models[i + 1].entities.forEach(function (rec, id) {
          if (ids.has(id) || !BOUNDARY.test(typeOfRec(rec))) return;
          var was = models[0].entities.get(id); var old = was ? self.Ifc3Way.splitRecord(was).attrs : null;
          self.Ifc3Way.splitRecord(rec).attrs.forEach(function (a, k) {
            if (k < 9 || !refsOf(a).some(function (x) { return ids.has(x); })) return;
            var back = !!old && old.length > k && refsOf(old[k]).every(function (x) { return models[i + 1].entities.has(x); });
            edits[SIDES[i + 1]].push(back ? { id: id, attr: k } : { id: id, attr: k, empty: true });
          });
        });
      });
      return { edits: edits, n: n };
    }
    var BOUNDARY = /^IFCRELSPACEBOUNDARY/i;
    /**
     * The surfaces of the rooms' boundaries (ConnectionGeometry of IfcRelSpaceBoundary) are worked out from the walls, so two
     * people who each draw a wall at the same wall of a room both rewrite its surface (P-259, LD-216). The app settles such a
     * conflict itself: a boundary one side took away stays away, any other takes theirs, and what the other side drew instead goes
     * (`left`). `touched` then says where the surfaces have to be worked out anew. Null for files without boundaries.
     */
    function boundsOf(models) {
      var any = models.some(function (m) { var hit = false; m.entities.forEach(function (t) { if (!hit && BOUNDARY.test(typeOfRec(t))) hit = true; }); return hit; });
      if (!any) return null;
      var sets = [];
      /** The records only a boundary's surface uses, in one model. */
      var surfaces = function (i) {
        if (sets[i]) return sets[i];
        var ents = models[i].entities; var set = new Set(); var queue = [];
        var take = function (id) { if (!set.has(id) && ents.has(id)) { set.add(id); queue.push(id); } };
        ents.forEach(function (t) { if (BOUNDARY.test(typeOfRec(t))) { var s = self.Ifc3Way.splitRecord(t); if (s && s.attrs.length > 6) refsOf(s.attrs[6]).forEach(take); } });
        while (queue.length) refsOf(ents.get(queue.pop())).forEach(take);
        // What something else uses too (a shared point) is not only the surface's, nor is what it uses in its turn.
        var out = [];
        ents.forEach(function (t, id) {
          if (set.has(id)) return;
          var s = BOUNDARY.test(typeOfRec(t)) ? self.Ifc3Way.splitRecord(t) : null;
          refsOf(s ? s.attrs.filter(function (_a, k) { return k !== 6; }).join(',') : t).forEach(function (r) { if (set.has(r)) out.push(r); });
        });
        while (out.length) { var x = out.pop(); if (set.delete(x)) refsOf(ents.get(x)).forEach(function (r) { if (set.has(r)) out.push(r); }); }
        return (sets[i] = set);
      };
      return {
        sideOf: function (c) {
          if (c.section !== 'data' || typeof c.id !== 'number') return null;
          var rel = BOUNDARY.test(String(c.entity || ''));
          if ((c.kind === 'delete-modify' || c.kind === 'reference-to-deleted') && (rel || surfaces(0).has(c.id))) return c.deletedBy === 'ours' || c.deletedBy === 'theirs' ? c.deletedBy : null;
          if (rel) return c.kind === 'attribute' && c.attribute === 6 ? 'theirs' : null;
          return (c.kind === 'attribute' || c.kind === 'entity') && surfaces(0).has(c.id) ? 'theirs' : null;
        },
        isNew: function (id) { return !models[0].entities.has(id); },
        /** What the losing side drew for the conflict's record, its own records only, to be taken out of its file. */
        left: function (c, loser) {
          var i = SIDES.indexOf(loser); var set = surfaces(i); var ents = models[i].entities; var base = models[0].entities;
          var out = []; var seen = new Set(); var queue = refsOf(ents.get(c.id));
          while (queue.length) {
            var id = queue.pop();
            if (seen.has(id) || !set.has(id)) continue;
            seen.add(id);
            if (!base.has(id)) out.push({ id: id, drop: true });
            refsOf(ents.get(id)).forEach(function (r) { queue.push(r); });
          }
          return out;
        },
      };
    }
    /** Whether a record or something it uses is not as in base, asked of one side; a circle of references counts as unchanged on the way round. */
    function freshIn(here, base) {
      var memo = new Map();
      return function (id) {
        var stack = [id];
        while (stack.length) {
          var x = stack[stack.length - 1];
          if (memo.get(x) === true || memo.get(x) === false) { stack.pop(); continue; }
          var t = here.get(x);
          if (t === undefined || t !== base.get(x)) { memo.set(x, true); stack.pop(); continue; }
          var uses = refsOf(t);
          if (uses.some(function (r) { return memo.get(r) === true; })) { memo.set(x, true); stack.pop(); continue; }
          var next = memo.get(x) === 'open' ? [] : uses.filter(function (r) { return memo.get(r) === undefined; });
          memo.set(x, next.length ? 'open' : false);
          if (next.length) stack.push.apply(stack, next); else stack.pop();
        }
        return memo.get(id) === true;
      };
    }
    /** What the core measures (compute_quantities), with the set that has the class's name. */
    var MEASURED = /^IFC(WALL|SLAB|SPACE|ROOF|DOOR|WINDOW|COLUMN|BEAM|MEMBER|PLATE|FOOTING|STAIRFLIGHT|RAMPFLIGHT)(STANDARDCASE|ELEMENTEDCASE)?$/;
    /**
     * The quantities that are measured on a form both sides changed (P-3108): one made the wall lower and one put a door in it, so both
     * wrote its net area and neither value is the merged wall's. `of` gives the element with its set for such a conflict, and null for one that is
     * asked about: a quantity of a set with another name than the class's own (Qto_WallBaseQuantities) or another MethodOfMeasurement than
     * BaseQuantities, of a set that several share, or written by a side that had not changed the form, which is somebody's own value.
     */
    function countsOf(models) {
      models = models.slice(); var ties = [];
      var attrsOf = function (i, id) { var t = models[i].entities.get(id); var x = t === undefined ? null : self.Ifc3Way.splitRecord(t); return x ? x.attrs : null; };
      var tiesIn = function (i) {
        if (ties[i]) return ties[i];
        var out = { sets: new Map(), of: new Map(), kids: new Map(), fresh: freshIn(models[i].entities, models[0].entities) };
        var add = function (map, a, b) { if (!map.has(a)) map.set(a, []); map.get(a).push(b); };
        models[i].entities.forEach(function (t, id) {
          var type = typeOfRec(t).toUpperCase(); var at = { IFCELEMENTQUANTITY: 5, IFCRELDEFINESBYPROPERTIES: 5, IFCRELVOIDSELEMENT: 4, IFCRELFILLSELEMENT: 4, IFCRELAGGREGATES: 4 }[type];
          if (at === undefined) return;
          var x = self.Ifc3Way.splitRecord(t); if (!x || x.attrs.length < 6) return; var a = refsOf(x.attrs[4]); var b = refsOf(x.attrs[5]);
          if (type === 'IFCELEMENTQUANTITY') b.forEach(function (q) { add(out.sets, q, id); });
          else if (type === 'IFCRELDEFINESBYPROPERTIES') b.forEach(function (set) { a.forEach(function (e) { add(out.of, set, e); }); });
          else a.forEach(function (whole) { b.forEach(function (part) { add(out.kids, whole, part); }); });
        });
        return (ties[i] = out);
      };
      /** Whether a side changed what the element's quantities are measured on: its shape, a door's sizes, its openings with what fills them, its parts. */
      var reshaped = function (i, id, deep) {
        var a = attrsOf(0, id); var b = attrsOf(i, id); var t = tiesIn(i);
        if (!a || !b || a.length !== b.length || a.length < 7) return true;
        var other = function (k) { return (a[k] || '').trim() !== (b[k] || '').trim() || refsOf(b[k]).some(t.fresh); };
        if (other(6)) return true;
        var type = typeOfRec(models[i].entities.get(id)).toUpperCase();
        if (/^IFC(DOOR|WINDOW)/.test(type) && ((a[8] || '').trim() !== (b[8] || '').trim() || (a[9] || '').trim() !== (b[9] || '').trim())) return true;
        if (/^IFCOPENING/.test(type)) {
          // Where it lies in its host; the host's own move is no change of the opening's.
          var was = attrsOf(0, refsOf(a[5])[0]); var is = attrsOf(i, refsOf(b[5])[0]);
          if (!was !== !is || (was && (was[1] !== is[1] || refsOf(is[1]).some(t.fresh)))) return true;
        }
        var had = tiesIn(0).kids.get(id) || []; var has = t.kids.get(id) || [];
        if (had.length !== has.length || has.some(function (x) { return had.indexOf(x) < 0; })) return true;
        return deep < 4 && has.some(function (x) { return reshaped(i, x, deep + 1); });
      };
      return {
        of: function (c) {
          if (c.kind !== 'attribute' || c.section !== 'data' || c.attribute !== 3 || !/^IFCQUANTITY(LENGTH|AREA|VOLUME)$/i.test(typeOfRec(models[0].entities.get(c.id)))) return null;
          var at = [0, 1, 2].map(function (i) {
            var sets = tiesIn(i).sets.get(c.id) || []; var a = sets.length === 1 ? attrsOf(i, sets[0]) : null; var of = a ? tiesIn(i).of.get(sets[0]) || [] : [];
            var type = of.length === 1 ? MEASURED.exec(typeOfRec(models[i].entities.get(of[0])).toUpperCase()) : null;
            var way = a ? String(textOf(a[4]) || '').trim().toLowerCase() : '';
            return type && (!way || way === 'basequantities') && String(textOf(a[2]) || '').toLowerCase() === 'qto_' + type[1].toLowerCase() + 'basequantities' ? { set: sets[0], id: of[0] } : null;
          });
          if (!at.every(function (x) { return x && x.id === at[0].id && x.set === at[0].set; }) || !reshaped(1, at[0].id, 0) || !reshaped(2, at[0].id, 0)) return null;
          return Object.assign({ set: at[0].set }, thingOf(models[2].entities.get(at[0].id), at[0].id));
        },
      };
    }
    /** The elements to be measured, each once, with the volume their set states in the merged file in cubic metres, which the body shows right or wrong (data/merge-rooms); null where it states none or the unit is no SI unit. */
    function measuresOf(done, counted) {
      var out = new Map(); var units = [];
      if (counted.length) done.entities.forEach(function (t) { if (/^IFC(SIUNIT|CONVERSIONBASEDUNIT)/i.test(typeOfRec(t)) && t.indexOf('.VOLUMEUNIT.') > 0) units.push(t); });
      var si = units.length === 1 && /^IFCSIUNIT\([^,]*,\.VOLUMEUNIT\.,(?:\$|\.(\w+)\.),\.CUBIC_METRE\.\)/i.exec(units[0].replace(/\s+/g, ''));
      var per = si ? Math.pow(si[1] ? { DECI: 0.1, CENTI: 0.01, MILLI: 0.001 }[si[1].toUpperCase()] || NaN : 1, 3) : NaN;
      counted.forEach(function (x) {
        if (out.has(x.guid)) return; var set = done.entities.get(x.set); var said = {};
        if (set) refsOf(self.Ifc3Way.splitRecord(set).attrs[5]).forEach(function (q) { var a = /^IFCQUANTITYVOLUME/i.test(typeOfRec(done.entities.get(q))) ? self.Ifc3Way.splitRecord(done.entities.get(q)).attrs : null; if (a) said[textOf(a[0])] = Number(a[3]) * per; });
        var v = said.NetVolume; out.set(x.guid, { id: x.id, guid: x.guid, type: x.type, volume: v > 0 && isFinite(v) ? v : null });
      });
      return Array.from(out.values());
    }
    var BOUNDING = /^IFC(WALL|WALLSTANDARDCASE|WALLELEMENTEDCASE|SLAB|SLABSTANDARDCASE|DOOR|WINDOW|DOORSTANDARDCASE|WINDOWSTANDARDCASE|OPENINGELEMENT|OPENINGSTANDARDCASE|VIRTUALELEMENT|SPACE)$/i;
    /**
     * Where two sides changed what the rooms' boundaries are worked out from: the rooms, walls, slabs, doors, windows and openings
     * each side added, moved or reshaped, and the rooms beside a wall it took away, by their ids in the merged file (`moved` maps
     * ours' ids to the final ones), with every bounded room's; null when one side touched nothing of the kind or there are no rooms.
     */
    function touchedOf(models, moved) {
      var base = models[0].entities; var out = { ours: [], theirs: [], rooms: [] }; var rooms = new Set();
      var final = function (s, id) { return s === 1 && moved.has(id) ? moved.get(id) : id; };
      for (var s = 1; s < 3; s++) {
        var here = models[s].entities; var mine = new Set(); var fresh = freshIn(here, base);
        here.forEach(function (t, id) {
          var type = typeOfRec(t);
          if (!BOUNDING.test(type)) return;
          var split = self.Ifc3Way.splitRecord(t);
          if (!split || split.attrs.length < 7) return;
          if (!base.has(id) || refsOf(split.attrs[5] + ',' + split.attrs[6]).some(fresh)) mine.add(final(s, id));
        });
        // Only rooms that have first-level boundaries are gone through: the app gives no others any.
        here.forEach(function (t) {
          if (!/^IFCRELSPACEBOUNDARY(1STLEVEL)?$/i.test(typeOfRec(t))) return;
          var bs = self.Ifc3Way.splitRecord(t); var room = bs ? refsOf(bs.attrs[4])[0] : undefined;
          if (room !== undefined && /^IFCSPACE$/i.test(typeOfRec(here.get(room)))) rooms.add(final(s, room));
        });
        base.forEach(function (t) {
          if (!BOUNDARY.test(typeOfRec(t))) return;
          var sp = self.Ifc3Way.splitRecord(t); var by = sp ? refsOf(sp.attrs[5])[0] : undefined;
          if (by !== undefined && !here.has(by)) refsOf(sp.attrs[4]).forEach(function (room) { if (here.has(room)) mine.add(final(s, room)); });
        });
        out[SIDES[s]] = Array.from(mine);
      }
      out.rooms = Array.from(rooms);
      return out.rooms.length && out.ours.length && out.theirs.length ? out : null;
    }
    /** The ids a record refers to (#n outside its strings). */
    function refsOf(rec) {
      var t = String(rec || '').replace(/'(?:[^']|'')*'/g, "''");
      var out = []; var re = /#(\d+)/g; var m;
      while ((m = re.exec(t))) out.push(Number(m[1]));
      return out;
    }
    /** Records that only tie an object in: relationships and property definitions (a kept object brings them back). */
    var TYING = /^(IFCREL|IFCPROPERTYSET|IFCELEMENTQUANTITY|IFCPROPERTY|IFCQUANTITY|IFCCOMPLEXPROPERTY)/;
    function typeOfRec(rec) { var p = String(rec || '').indexOf('('); return p > 0 ? String(rec).slice(0, p).trim() : ''; }
    /**
     * What a record taken back on a side needs there (H3, gap 56): the records it uses that the side deleted, as base has them, and
     * base's relationships and property definitions that tie it in: taken back where the side deleted them, or the reference put back
     * into the list the side dropped it from. A tie that would bring back another object the side deleted stays out. Without this a
     * kept record points at records the merged file lacks. Adds to plan.edits; `append` edits put ids back into a list attribute.
     */
    function closeRestores(plan, models) {
      var base = models[0].entities; var referrers = null;
      for (var s = 1; s < 3; s++) {
        var list = plan.edits[SIDES[s]]; var here = models[s].entities;
        var queue = list.filter(function (e) { return e.attr === null; }).map(function (e) { return e.id; });
        if (!queue.length) continue;
        var queued = new Set(queue); var appends = new Map();
        var take = function (id) { queued.add(id); queue.push(id); list.push({ id: id, attr: null }); };
        while (queue.length) {
          var id = queue.shift(); var rec = base.get(id);
          if (rec === undefined) continue;
          var used = refsOf(rec);
          for (var u = 0; u < used.length; u++) if (!queued.has(used[u]) && base.has(used[u]) && !here.has(used[u])) take(used[u]);
          if (!referrers) {
            referrers = new Map();
            base.forEach(function (t, k) {
              if (!TYING.test(typeOfRec(t))) return;
              var r = refsOf(t);
              for (var q = 0; q < r.length; q++) { var a = referrers.get(r[q]); if (!a) referrers.set(r[q], a = []); if (a[a.length - 1] !== k) a.push(k); }
            });
          }
          var ties = referrers.get(id) || [];
          for (var j = 0; j < ties.length; j++) {
            var y = ties[j];
            if (queued.has(y)) continue;
            if (!here.has(y)) {
              // Only when everything it ties is here or tying too: a relationship is no way back for another deleted object, but a door's hole comes with it.
              var fills = /^IFCRELFILLSELEMENT$/i.test(typeOfRec(base.get(y))) && !/^IFCOPENING/i.test(typeOfRec(rec));
              var other = refsOf(base.get(y)).some(function (r) { return r !== id && !queued.has(r) && base.has(r) && !here.has(r) && !TYING.test(typeOfRec(base.get(r))) && guidOf(base.get(r)) !== null && !(fills && /^IFCOPENING/i.test(typeOfRec(base.get(r)))); });
              if (!other) take(y);
              continue;
            }
            if (refsOf(here.get(y)).indexOf(id) >= 0) continue;
            var split = self.Ifc3Way.splitRecord(base.get(y));
            if (!split) continue;
            for (var at = 0; at < split.attrs.length; at++) {
              var text = split.attrs[at];
              if (text.charAt(0) === '(' && refsOf(text).indexOf(id) >= 0) {
                var key = y + ':' + at; var got = appends.get(key);
                if (!got) appends.set(key, got = { id: y, attr: at, append: [] });
                got.append.push(id);
                break;
              }
            }
          }
        }
        appends.forEach(function (e) { list.push(e); });
      }
      return plan;
    }
    /** References in a merged model to records it does not have: [{id, ref}], at most `max`, and how many. */
    function danglingIn(m, max) {
      var out = []; var n = 0;
      m.entities.forEach(function (rec, id) {
        var r = refsOf(rec);
        for (var i = 0; i < r.length; i++) if (!m.entities.has(r[i])) { n++; if (out.length < max) out.push({ id: id, ref: r[i] }); }
      });
      return { list: out, count: n };
    }
    /**
     * Relationships of which an object may have one of a kind (H4, gap 58): the index of the attribute that lists the related objects,
     * of the one they relate to, and the kind. Two people who each give an object such a tie (a property set of the same name, a
     * spatial container, a type, a parent, a material) both add, and the text merge keeps both: IfcMerge leaves rules that span
     * records to a check after the merge (its rules 11), and this is that check.
     */
    var TIES = {
      IFCRELDEFINESBYPROPERTIES: [4, 5, 'set'], IFCRELCONTAINEDINSPATIALSTRUCTURE: [4, 5, 'IfcRelContainedInSpatialStructure'],
      IFCRELDEFINESBYTYPE: [4, 5, 'IfcRelDefinesByType'], IFCRELASSOCIATESMATERIAL: [4, 5, 'IfcRelAssociatesMaterial'],
      IFCRELAGGREGATES: [5, 4, 'IfcRelAggregates'], IFCRELNESTS: [5, 4, 'IfcRelNests'],
    };
    var tieCache = new WeakMap();
    /** A string attribute's text, its doubled quotes made single; null for anything else. */
    function textOf(a) { var m = /^'((?:[^']|'')*)'$/.exec(String(a === undefined || a === null ? '' : a).trim()); return m ? m[1].replace(/''/g, "'") : null; }
    /**
     * A model's ties: object id -> tie -> [{rel, attr, by}], the tie being a property set's or quantity set's name, or the
     * relationship's class for the others.
     */
    function tiesOf(m) {
      var got = tieCache.get(m);
      if (got) return got;
      var out = new Map();
      m.entities.forEach(function (rec, id) {
        var spec = TIES[typeOfRec(rec).toUpperCase()];
        if (!spec) return;
        var split = self.Ifc3Way.splitRecord(rec);
        if (!split || split.attrs.length <= Math.max(spec[0], spec[1])) return;
        var by = /^#(\d+)$/.exec(String(split.attrs[spec[1]]).trim());
        if (!by) return;
        var tie = spec[2];
        if (tie === 'set') {
          var def = m.entities.get(Number(by[1]));
          var ds = def ? self.Ifc3Way.splitRecord(def) : null;
          tie = ds && ds.attrs.length > 2 ? textOf(ds.attrs[2]) : null;
          if (!tie) return;
        }
        var objs = refsOf(split.attrs[spec[0]]);
        for (var i = 0; i < objs.length; i++) {
          var at = out.get(objs[i]); if (!at) out.set(objs[i], at = new Map());
          var list = at.get(tie); if (!list) at.set(tie, list = []);
          if (!list.some(function (x) { return x.rel === id; })) list.push({ rel: id, attr: spec[0], by: Number(by[1]) });
        }
      });
      tieCache.set(m, out);
      return out;
    }
    /** A value as written, in brief: a typed value's inside, a string without its quotes, a list's members. */
    function valueText(a) {
      var t = String(a === undefined || a === null ? '' : a).trim();
      if (t === '$' || t === '*') return '\u2013';
      if (t.charAt(0) === '(') return t.slice(1, -1).split(',').map(valueText).join(', ');
      var typed = /^IFC[A-Z0-9_]+\((.*)\)$/i.exec(t);
      if (typed) return valueText(typed[1]);
      var str = textOf(t);
      return str === null ? t : str;
    }
    /** A tie in words for the conflict's sides: a set's name and first values, or the related object's class and name. */
    function tieText(m, t) {
      var rec = m.entities.get(t.by);
      var split = rec ? self.Ifc3Way.splitRecord(rec) : null;
      if (!split) return '#' + t.by;
      var type = typeOfRec(rec).toUpperCase();
      if (/^IFC(PROPERTYSET|ELEMENTQUANTITY)$/.test(type)) {
        var members = refsOf(split.attrs[type === 'IFCPROPERTYSET' ? 4 : 5]).slice(0, 3).map(function (id) {
          var p = m.entities.get(id); var ps = p ? self.Ifc3Way.splitRecord(p) : null;
          if (!ps) return '#' + id;
          var quantity = /^IFCQUANTITY/i.test(typeOfRec(p));
          return (textOf(ps.attrs[0]) || '?') + ' = ' + valueText(ps.attrs[quantity ? 3 : 2]);
        });
        return (textOf(split.attrs[2]) || type) + (members.length ? ': ' + members.join(', ') : '');
      }
      var name = textOf(split.attrs[guidOf(rec) ? 2 : 0]);
      return type + (name ? " '" + name + "'" : '') + ' #' + t.by;
    }
    /**
     * Ties the merge made (H4, gap 58): an object in base that each side tied anew (a relationship of its own, or base's object put
     * into another of base's relationships) to the same kind of tie, and that the merged file therefore ties twice. Each is a
     * conflict of kind same-tie, settled like the others by keeping one side; an object tied twice already in a side is left alone.
     */
    function tiesMade(models, bytes) {
      var b = tiesOf(models[0]); var o = tiesOf(models[1]); var th = tiesOf(models[2]);
      var found = [];
      o.forEach(function (at, x) {
        var other = th.get(x);
        if (!other || !models[0].entities.has(x)) return;
        at.forEach(function (list, tie) {
          var tl = other.get(tie);
          if (!tl) return;
          var bl = (b.get(x) && b.get(x).get(tie)) || [];
          var fresh = function (t) { return !bl.some(function (z) { return z.rel === t.rel; }); };
          var on = list.filter(fresh); var tn = tl.filter(fresh);
          if (on.length && tn.length) found.push({ x: x, tie: tie, base: bl, ours: on, theirs: tn });
        });
      });
      if (!found.length) return [];
      var merged = tiesOf(self.Ifc3Way.parse(bytes));
      return found.filter(function (f) { var l = merged.get(f.x) && merged.get(f.x).get(f.tie); return !!l && l.length > 1; })
        .sort(function (p, q) { return p.x - q.x || (p.tie < q.tie ? -1 : p.tie > q.tie ? 1 : 0); })
        .map(function (f) {
          return { kind: 'same-tie', section: 'data', id: f.x, attribute: null, attributeName: null, tie: f.tie, entity: typeOfRec(models[0].entities.get(f.x)),
            base: f.base.length ? tieText(models[0], f.base[0]) : null, ours: tieText(models[1], f.ours[0]), theirs: tieText(models[2], f.theirs[0]),
            oursTies: f.ours, theirsTies: f.theirs };
        });
    }
    /**
     * A clean merge checked for ties it made (tiesMade): with any, the merge is held as one with these conflicts and no file; the
     * merged bytes are kept on the result for the caller otherwise.
     */
    function settled(models, r) {
      if (!r.ok || !r.chunks) return r;
      var bytes = joined(r.chunks);
      var made = tiesMade(models, bytes);
      if (!made.length) { r.bytes = bytes; return r; }
      return { ok: false, conflicts: made, resolved: r.resolved, renumbered: r.renumbered, stats: r.stats, chunks: null };
    }
    /**
     * The losing side's ties made into edits it can take (tiesMade): the object out of the relationship's list, or the relationship
     * dropped when the object was all it held, and then a property or quantity set of that side's own that nothing else uses, with
     * its own properties, so that nothing is left loose.
     */
    function tieEdits(plan, models) {
      var base = models[0].entities;
      for (var s = 1; s < 3; s++) {
        var list = plan.edits[SIDES[s]]; var here = models[s].entities;
        var drops = [];
        for (var i = 0; i < list.length; i++) {
          var e = list[i];
          if (!e.remove) continue;
          var rec = here.get(e.id); var split = rec ? self.Ifc3Way.splitRecord(rec) : null;
          if (!split || e.attr >= split.attrs.length) continue;
          var left = refsOf(split.attrs[e.attr]).filter(function (x) { return e.remove.indexOf(x) < 0; });
          // A relationship of base's keeps its place, emptied or not: only the side's own goes whole.
          if (left.length || base.has(e.id)) continue;
          list[i] = { id: e.id, drop: true };
          drops.push(e.id);
        }
        if (!drops.length) continue;
        // What the dropped relationships held, the side's own records only, while nothing else in the side refers to them.
        var gone = new Set(drops); var queue = drops.slice();
        while (queue.length) {
          var next = [];
          for (var q = 0; q < queue.length; q++) {
            var r = here.get(queue[q]);
            var type = typeOfRec(r).toUpperCase();
            if (!/^IFC(RELDEFINESBYPROPERTIES|PROPERTYSET|ELEMENTQUANTITY)$/.test(type)) continue;
            var used = refsOf(r);
            for (var u = 0; u < used.length; u++) {
              var y = used[u]; var ty = typeOfRec(here.get(y)).toUpperCase();
              if (!gone.has(y) && !base.has(y) && here.has(y) && /^IFC(PROPERTY|ELEMENTQUANTITY|QUANTITY|COMPLEXPROPERTY)/.test(ty)) next.push(y);
            }
          }
          if (!next.length) break;
          var wanted = new Set(next); var others = new Set();
          here.forEach(function (t, k) {
            if (gone.has(k) || wanted.has(k)) return;
            var refs = refsOf(t);
            for (var w = 0; w < refs.length; w++) if (wanted.has(refs[w])) others.add(refs[w]);
          });
          queue = [];
          wanted.forEach(function (y) { if (!others.has(y) && !gone.has(y)) { gone.add(y); queue.push(y); list.push({ id: y, drop: true }); } });
        }
      }
      return plan;
    }
    /** A side's bytes with its edits applied from base's bytes; null when nothing could be applied. */
    function applyEdits(base, u, list) {
      if (!list.length) return null;
      var wanted = new Set(list.map(function (e) { return e.id; }));
      var inBase = recordRanges(base, wanted); var inSide = recordRanges(u, wanted);
      var splices = []; var seen = new Set();
      for (var i = 0; i < list.length; i++) {
        var e = list[i]; var b = inBase.get(e.id); var s = inSide.get(e.id);
        if (e.drop) {
          if (!s || seen.has(e.id + ':*')) continue;
          seen.add(e.id + ':*');
          splices.push({ at: s[0], end: s[1], bytes: new Uint8Array(0) });
          continue;
        }
        if (e.remove) {
          if (!s || seen.has(e.id + ':*') || seen.has(e.id + ':' + e.attr)) continue;
          var rl = attributeRanges(u, s[0], s[1]);
          if (!rl || e.attr >= rl.length) continue;
          seen.add(e.id + ':' + e.attr);
          var kept = refsOf(new TextDecoder().decode(u.subarray(rl[e.attr][0], rl[e.attr][1]))).filter(function (x) { return e.remove.indexOf(x) < 0; });
          splices.push({ at: rl[e.attr][0], end: rl[e.attr][1], bytes: new TextEncoder().encode('(' + kept.map(function (x) { return '#' + x; }).join(',') + ')') });
          continue;
        }
        if (e.empty) {
          var el = s && !seen.has(e.id + ':*') && !seen.has(e.id + ':' + e.attr) ? attributeRanges(u, s[0], s[1]) : null;
          if (!el || e.attr >= el.length) continue;
          seen.add(e.id + ':' + e.attr); splices.push({ at: el[e.attr][0], end: el[e.attr][1], bytes: new TextEncoder().encode('$') });
          continue;
        }
        if (!b) continue;
        if (e.append) {
          if (!s || seen.has(e.id + ':*')) continue;
          var sl = attributeRanges(u, s[0], s[1]);
          if (!sl || e.attr >= sl.length) continue;
          var from = sl[e.attr][0]; var to = sl[e.attr][1];
          if (u[from] !== 40 || u[to - 1] !== 41) continue;
          var empty = to - from === 2;
          var add = new TextEncoder().encode((empty ? '' : ',') + e.append.map(function (x) { return '#' + x; }).join(',') + ')');
          splices.push({ at: to - 1, end: to, bytes: add });
          continue;
        }
        if (e.attr === null || !s) {
          if (seen.has(e.id + ':*')) continue;
          seen.add(e.id + ':*');
          var rec = base.subarray(b[0], b[1]);
          if (s) splices.push({ at: s[0], end: s[1], bytes: rec });
          else { var line = new Uint8Array(rec.length + 1); line.set(rec); line[rec.length] = 10; splices.push({ at: insertAt(u), end: -1, bytes: line }); }
          continue;
        }
        if (seen.has(e.id + ':*') || seen.has(e.id + ':' + e.attr)) continue;
        seen.add(e.id + ':' + e.attr);
        var ba = attributeRanges(base, b[0], b[1]); var sa = attributeRanges(u, s[0], s[1]);
        if (!ba || !sa || ba.length !== sa.length || e.attr >= ba.length) continue;
        splices.push({ at: sa[e.attr][0], end: sa[e.attr][1], bytes: base.subarray(ba[e.attr][0], ba[e.attr][1]) });
      }
      if (!splices.length) return null;
      // From the end, so that earlier offsets hold; an insertion (end -1) keeps what is there.
      splices.sort(function (x, y) { return y.at - x.at; });
      var parts = []; var tail = u.length;
      for (var k = 0; k < splices.length; k++) {
        var sp = splices[k]; var stop = sp.end < 0 ? sp.at : sp.end;
        if (stop > tail) continue;
        parts.push(u.subarray(stop, tail), sp.bytes);
        tail = sp.at;
      }
      parts.push(u.subarray(0, tail));
      return joined(parts.reverse());
    }
    /**
     * Where a side wrote an element anew, under another STEP id with the same GlobalId, and the person keeps the other side's change of
     * the old record: two elements would share the GlobalId (`duplicateIfKept`). The new record goes, base's comes back in its place,
     * and what the side pointed at the new one points at the old. Returns the side's bytes, or null when it cannot be done.
     */
    function asBefore(base, u, id, twin) {
      var b = recordRanges(base, new Set([id])).get(id); var own = recordRanges(u, new Set([twin])).get(twin);
      if (!b || !own) return null;
      var to = new TextEncoder().encode('#' + id);
      var parts = []; var last = 0; var inStr = false;
      for (var i = 0; i < u.length; i++) {
        if (i === own[0]) { parts.push(u.subarray(last, i), base.subarray(b[0], b[1])); last = own[1]; i = own[1] - 1; continue; }
        var c = u[i];
        if (inStr) { if (c === 39) { if (u[i + 1] === 39) i++; else inStr = false; } continue; }
        if (c === 39) { inStr = true; continue; }
        if (c !== 35) continue;
        var j = i + 1; var n = 0;
        while (j < u.length && u[j] >= 48 && u[j] <= 57) { n = n * 10 + (u[j] - 48); j++; }
        if (n === twin) { parts.push(u.subarray(last, i), to); last = j; }
        i = j - 1;
      }
      parts.push(u.subarray(last));
      return joined(parts);
    }
    /**
     * Who made a change, and the lists of values a property may have: records without a GlobalId that both sides may add alike, of
     * which the schema wants one (IfcApplication UR1 and UR2, IfcPropertyEnumeration UR1). The same classes as in the server's
     * own merge (Dataregium's collapse_identities): two are one when they are written alike, and an application by its identifier and
     * version; the latest version's stands. A program in two versions stays as two (doubledIn).
     */
    var IDENTITY = /^IFC(APPLICATION|ORGANIZATION|PERSON|PERSONANDORGANIZATION|PROPERTYENUMERATION)$/;
    /** A record's text with its references put through `to`, its strings left alone. */
    function referring(text, to) {
      return String(text).split("'").map(function (part, i) { return i % 2 ? part : part.replace(/#(\d+)/g, function (_m, n) { return '#' + (to.has(Number(n)) ? to.get(Number(n)) : n); }); }).join("'");
    }
    /** Ours' added identities that theirs has already: their ids in the merged file -> the id of theirs' that stands for them. */
    function alikes(models, moved) {
      var key = function (rec) {
        if (/^IFCAPPLICATION$/i.test(typeOfRec(rec))) { var s = self.Ifc3Way.splitRecord(rec); if (s && s.attrs.length > 3) return 'APPLICATION:' + s.attrs[3].trim() + ' ' + s.attrs[1].trim(); }
        return rec;
      };
      var isOne = function (rec) { return typeof rec === 'string' && IDENTITY.test(typeOfRec(rec).toUpperCase()); };
      var known = new Map(); var added = []; var out = new Map();
      models[2].entities.forEach(function (rec, id) { if (isOne(rec) && !known.has(key(rec))) known.set(key(rec), id); });
      models[1].entities.forEach(function (rec, id) { if (isOne(rec) && !models[0].entities.has(id)) added.push({ id: moved.has(id) ? moved.get(id) : id, rec: referring(rec, moved) }); });
      // A person with their organisation is alike once those two are, so the rest is looked at again after each find.
      for (var more = true; more;) {
        more = false;
        added.forEach(function (x) {
          if (out.has(x.id)) return;
          var one = known.get(key(referring(x.rec, out)));
          if (one !== undefined && one !== x.id) { out.set(x.id, one); more = true; }
        });
      }
      return out;
    }
    /**
     * IfcApplication's rules made to hold, as the core's merge_applications does it. `to`: the applications that say the same as an
     * earlier one, their ids -> the id of the one that stands for them, with its identifier and version or its full name and version
     * (UR2). `names`: each further one of an identifier (UR1), another version of the program -> what its identifier ends with after
     * the version ('' as a rule), so that it is "<identifier> <version>" and every object keeps the version it was made in (P-6).
     * @param entries [[id, record], ...], the ones to stand first
     */
    function doubledIn(entries) {
      var known = new Map(); var to = new Map(); var names = new Map(); var kept = []; var taken = new Map();
      entries.forEach(function (e) {
        var s = /^IFCAPPLICATION$/i.test(typeOfRec(e[1])) ? self.Ifc3Way.splitRecord(e[1]) : null; if (!s || s.attrs.length < 4) return;
        var a = s.attrs.map(function (x) { return x.trim(); });
        var keys = ['UR1 ' + a[3] + ' ' + a[1], 'UR2 ' + a[2] + ' ' + a[1]];
        var one = known.has(keys[0]) ? known.get(keys[0]) : known.get(keys[1]);
        if (one !== undefined) { to.set(e[0], one); return; }
        keys.forEach(function (k) { known.set(k, e[0]); }); kept.push([e[0], a[3], a[1]]);
      });
      kept.forEach(function (x) {
        var name = x[1]; var end = '';
        for (var n = 2; taken.has(name); n++) {
          name = x[1].slice(0, -1) + ' ' + x[2].slice(1, -1) + end + "'";
          // An identifier that is no text, or longer than IfcIdentifier holds, cannot carry the version: the first stands for it.
          if (x[1][0] !== "'" || x[2][0] !== "'" || name.length > 257) { to.set(x[0], taken.get(x[1])); return; }
          if (taken.has(name)) end = ' (' + n + ')'; else names.set(x[0], end);
        }
        taken.set(name, x[0]);
      });
      to.forEach(function (one, from) { if (to.has(one)) to.set(from, to.get(one)); });
      return { to: to, names: names };
    }
    /** The file's bytes with the version put last in the identifiers of the applications in `names` (doubledIn), in the file's own encoding. */
    function withVersions(u, names) {
      var parts = []; var last = 0;
      Array.from(recordRanges(u, names)).sort(function (a, b) { return a[1][0] - b[1][0]; }).forEach(function (r) {
        var text = attributeRanges(u, r[1][0], r[1][1]).map(function (x) { var a = x[0]; var b = x[1] - 1; while (a < b && u[a] !== 39) a++; while (b > a && u[b] !== 39) b--; return [a + 1, b]; });
        parts.push(u.subarray(last, text[3][1]), new TextEncoder().encode(' '), u.subarray(text[1][0], text[1][1]), new TextEncoder().encode(names.get(r[0]))); last = text[3][1];
      });
      parts.push(u.subarray(last));
      return joined(parts);
    }
    /**
     * Every identity to leave out of the merged file (`to`), its id -> what stands for it: what ours added that theirs has, and any two
     * applications that are one; and those to name with their version (`names`, doubledIn), also those that lay in the latest version before (its own come first, and stand).
     */
    function identities(models, moved) {
      var out = alikes(models, moved); var list = []; var isApp = function (rec) { return /^IFCAPPLICATION$/i.test(typeOfRec(rec)); };
      models[2].entities.forEach(function (rec, id) {
        if (!isApp(rec)) return;
        var was = models[0].entities.get(id); var mine = models[1].entities.get(id);
        if (was !== undefined && mine === undefined) return;
        list.push([id, was !== undefined && rec === was ? mine : rec]);
      });
      models[1].entities.forEach(function (rec, id) { var at = moved.has(id) ? moved.get(id) : id; if (isApp(rec) && !models[0].entities.has(id) && !out.has(at)) list.push([at, rec]); });
      var twice = doubledIn(list);
      out.forEach(function (to, from) { if (twice.to.has(to)) out.set(from, twice.to.get(to)); });
      twice.to.forEach(function (to, from) { out.set(from, to); });
      return { to: out, names: twice.names };
    }
    /** The file's bytes without the records in `to`, and every reference to one of them put to what stands for it. */
    function putTogether(u, to) {
      var gone = recordRanges(u, new Set(to.keys())); var starts = new Map();
      gone.forEach(function (r) { starts.set(r[0], r[1]); });
      var parts = []; var last = 0; var inStr = false;
      for (var i = 0; i < u.length; i++) {
        var c = u[i];
        if (inStr) { if (c === 39) { if (u[i + 1] === 39) i++; else inStr = false; } continue; }
        if (c === 39) { inStr = true; continue; }
        if (c !== 35) continue;
        if (starts.has(i)) {
          var end = starts.get(i);
          while (u[end] === 13 || u[end] === 10) end++;
          parts.push(u.subarray(last, i)); last = end; i = end - 1; continue;
        }
        var j = i + 1; var n = 0;
        while (j < u.length && u[j] >= 48 && u[j] <= 57) { n = n * 10 + (u[j] - 48); j++; }
        if (to.has(n)) { parts.push(u.subarray(last, i), new TextEncoder().encode('#' + to.get(n))); last = j; }
        i = j - 1;
      }
      parts.push(u.subarray(last));
      return joined(parts);
    }
    /**
     * How far each side moved the object a conflict lies in, in metres ({ours, theirs}, on its entry in `elements`), from where its
     * own placement stood in base; nothing for one that stands still, or in a file whose length unit is not a metre with a prefix.
     * `at` has where it stood and stands in its own placement, in metres, and `along` says that both moved it along its own line.
     */
    function movesOf(models, conflicts) {
      var PREFIX = { MILLI: 0.001, CENTI: 0.01, DECI: 0.1, KILO: 1000 }; var unit = 0;
      models[0].entities.forEach(function (rec) { if (!unit && /^IFCSIUNIT$/i.test(typeOfRec(rec)) && /\.LENGTHUNIT\./i.test(rec)) { var p = /\.LENGTHUNIT\.\s*,\s*(?:\$|\.(\w+)\.)/i.exec(rec); unit = p ? (p[1] ? PREFIX[p[1].toUpperCase()] || 0 : 1) : 0; } });
      if (!unit) return conflicts;
      var attrsOf = function (ents, id) { var rec = ents.get(id); var s = rec ? self.Ifc3Way.splitRecord(rec) : null; return s ? s.attrs : []; };
      var numbers = function (ents, id) {
        var m = /^\(([^()]*)\)$/.exec(String(attrsOf(ents, id)[0] || '').trim()); var v = m ? m[1].split(',').map(Number) : [];
        return v.length > 1 && v.every(isFinite) ? v : null;
      };
      var at = function (ents, id) {
        for (var i = 0, path = [5, 1, 0]; i < path.length; i++) { id = refsOf(attrsOf(ents, id)[path[i]])[0]; if (id === undefined) return null; }
        return numbers(ents, id);
      };
      /** The direction of the object's own line in the plan, its placement's reference direction. */
      var line = function (ents, id) {
        var place = refsOf(attrsOf(ents, refsOf(attrsOf(ents, id)[5])[0])[1])[0]; var a = attrsOf(ents, place); var d = refsOf(a[a.length - 1])[0];
        return (d !== undefined && numbers(ents, d)) || [1, 0];
      };
      var known = new Map();
      conflicts.forEach(function (c) { (c.elements || []).forEach(function (e) {
        if (!known.has(e.id)) {
          var p = models.map(function (m) { return at(m.entities, e.id); });
          var far = function (q) { if (!p[0] || !q) return 0; var s = 0; for (var i = 0; i < 3; i++) s += Math.pow((q[i] || 0) - (p[0][i] || 0), 2); return Math.sqrt(s) * unit; };
          var d = line(models[0].entities, e.id);
          var on = function (q) { return !!p[0] && !!q && Math.abs((q[0] - p[0][0]) * d[1] - (q[1] - p[0][1]) * d[0]) * unit < 0.0005 && Math.abs((q[2] || 0) - (p[0][2] || 0)) * unit < 0.0005; };
          var metres = function (q) { return q ? q.map(function (v) { return v * unit; }) : null; };
          known.set(e.id, { ours: far(p[1]), theirs: far(p[2]), at: p[0] && p[1] && p[2] ? { base: metres(p[0]), ours: metres(p[1]), theirs: metres(p[2]) } : null, along: on(p[1]) && on(p[2]) });
        }
        var got = known.get(e.id); if (got.ours > 0.0005 || got.theirs > 0.0005) { e.moved = { ours: got.ours, theirs: got.theirs }; if (got.at) e.at = got.at; if (got.along) e.along = true; }
      }); });
      return conflicts;
    }
    /** Whether the merged file says anything the latest version does not: its records but for who made what, and those nothing uses. */
    function saysMore(merged, theirs) {
      var gone = false; theirs.entities.forEach(function (_rec, id) { if (!merged.entities.has(id)) gone = true; });
      if (gone) return true;
      var uses = new Map(); var differs = new Set();
      merged.entities.forEach(function (rec, id) {
        refsOf(rec).forEach(function (r) { uses.set(r, (uses.get(r) || 0) + 1); });
        if (rec !== theirs.entities.get(id) && !IDENTITY.test(typeOfRec(rec).toUpperCase()) && !COMMON.test(typeOfRec(rec).toUpperCase())) differs.add(id);
      });
      // What nothing uses says nothing, nor does what only that uses.
      for (var loose = Array.from(differs); loose.length;) {
        var id = loose.pop(); var rec = merged.entities.get(id);
        if (!differs.has(id) || uses.get(id) || theirs.entities.has(id) || guidOf(rec) !== null) continue;
        differs.delete(id);
        refsOf(rec).forEach(function (r) { uses.set(r, uses.get(r) - 1); if (differs.has(r)) loose.push(r); });
      }
      return differs.size > 0;
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      var report = function (share) { self.postMessage({ id: msg.id, progress: share }); };
      var encodings = msg.encodings || {};
      loaded.then(function () {
        var models = [];
        var choices = msg.choices && typeof msg.choices === 'object' ? msg.choices : null;
        // The files are kept until the merge is clean, so that a losing side can be edited and read again: with the person's choices,
        // and for the conflicts on the rooms' boundary surfaces, which the app settles itself.
        var raw = [];
        var head = { edits: [], chosen: [] };
        var parse = function (i, u) {
          // Bytes in: the script decides each file's encoding (rules 2.6), or takes the one named.
          var named = typeof encodings[SIDES[i]] === 'string' && encodings[SIDES[i]] ? { encoding: encodings[SIDES[i]] } : undefined;
          try { return withHeader(self.Ifc3Way.parse(u, named), head.edits[i]); } catch (err) { err.input = SIDES[i]; throw err; }
        };
        for (var i = 0; i < 3; i++) {
          var u = new Uint8Array(msg[SIDES[i]]);
          models.push(parse(i, u));
          raw.push(u);
          msg[SIDES[i]] = null;
          report(0.2 * (i + 1));
        }
        var floor = msg.idFloor || 0;
        head = headerEdits(models, choices, msg.writer);
        for (i = 1; i < 3; i++) withHeader(models[i], head.edits[i]);
        var r = settled(models, self.Ifc3Way.merge(models[0], models[1], models[2], { idFloor: floor, chunks: true }));
        // The person's choice per conflict (keep mine, take theirs): the losing side's records go back to base's and the files are
        // merged again; what is left is shown as before.
        // A record taken back may bring conflicts of its own (what it uses, deleted on the losing side), so a few rounds at most.
        var chosen = []; var derived = 0; var twins = new Map(); var followed = new Map(); var aside = new Set();
        var bounds = r.ok ? null : boundsOf(models);
        var counts = r.ok || !msg.quantities ? null : countsOf(models); var counted = [];
        var decided = new Map(); var kept = [];
        var left = function () { return r.ok ? [] : r.conflicts.filter(function (c) { return untouched(c, models); }); };
        if (!choices && !bounds && !counts && !left().length && !doubledRooms(models, decided).n) raw = null;
        var first = r;
        // Base's bytes for a side's edits: the side's own encoding, which only an aligned side in UTF-8 has otherwise than base.
        var baseFor = [null, raw && raw[0], raw && raw[0]];
        var merged = function () { return settled(models, self.Ifc3Way.merge(models[0], models[1], models[2], { idFloor: floor, chunks: true })); };
        /** The edits made on the sides' bytes, which are read again. Whether there was anything to do. */
        var put = function (edits) {
          var any = false;
          for (var s = 1; s < 3; s++) {
            var edited = applyEdits(baseFor[s], raw[s], edits[SIDES[s]]);
            if (edited) { raw[s] = edited; models[s] = parse(s, edited); any = true; }
          }
          return any;
        };
        var settle = function () {
          choose();
          if (!raw || !r.ok) return;
          // No room's boundaries stand twice; a merge this would spoil is left as it was.
          var twice = doubledRooms(models, decided); if (!twice.n) return;
          var had = [raw.slice(), models.slice(), r];
          if (put(twice.edits)) r = merged();
          if (r.ok) derived += twice.n; else { raw = had[0]; models = had[1]; r = had[2]; }
        };
        /** What followed from the side that loses goes back with it. */
        var along = function (met, made) {
          var ties = null; var seen = new Set();
          met.forEach(function (c) {
            (c.elements || []).forEach(function (e) { if (/^IFCSPACE$/i.test(e.type) && choiceOf(c, choices)) aside.add(e.guid); });
            var side = c.cause && !seen.has(c.cause) ? decided.get(c.cause.roots[0].guid) : null; if (side !== 'ours' && side !== 'theirs') return;
            seen.add(c.cause); if (!ties) ties = tiesBetween(models); var s = side === 'ours' ? 2 : 1;
            c.cause.roots.forEach(function (e) { if (ties.rooms.has(e.guid)) ties.rooms.get(e.guid).forEach(function (g) { aside.add(g); }); });
            consequences(models, ties, c.cause, s).forEach(function (x) {
              followed.set(x.thing.guid, x.thing);
              x.edits.forEach(function (e) { if (!made.edits[SIDES[s]].some(function (y) { return y.id === e.id && y.attr === e.attr && !!y.drop === !!e.drop && !y.remove; })) made.edits[SIDES[s]].push(e); });
            });
            // A whole record first: an attribute of the same one is then done.
            made.edits[SIDES[s]].sort(function (a, b) { return (a.attr === null || a.drop ? 0 : 1) - (b.attr === null || b.drop ? 0 : 1); });
          });
        };
        var choose = function () {
          first = r;
          if (!raw || r.ok || r.conflicts.some(function (c) { return c.kind === 'file'; })) return;
          for (var idle = left(), again0 = 0; idle.length && again0 < 3; idle = left(), again0++) {
            var back = { ours: [], theirs: [] };
            idle.forEach(function (c) { back[c.deletedBy === 'ours' ? 'theirs' : 'ours'].push({ id: c.id, attr: null }); });
            idle = idle.map(function (c) { return Object.assign(readable(c, models), { chosen: c.deletedBy, untouched: true }); });
            if (!put(back)) break;
            kept = kept.concat(idle); r = merged(); first = r;
          }
          // An element written anew on the side that loses: its record is the old one again before the choices are made into edits.
          if (choices) {
            var anew = r.conflicts.filter(function (c) {
              return c.kind === 'delete-modify' && Array.isArray(c.duplicateIfKept) && c.duplicateIfKept.length === 1 && c.duplicateIfKept[0].side === c.deletedBy && choiceOf(readable(c, models), choices) === (c.deletedBy === 'ours' ? 'theirs' : 'ours');
            });
            anew.forEach(function (c) {
              var at = SIDES.indexOf(c.deletedBy); var twin = Number(c.duplicateIfKept[0].id); var was = asBefore(baseFor[at], raw[at], c.id, twin);
              if (!was) return;
              var name = readable(c, models);
              raw[at] = was; models[at] = parse(at, was);
              if (at === 1) twins.set(twin, c.id);
              chosen.push({ key: keyOf(name), kind: c.kind, chosen: c.deletedBy === 'ours' ? 'theirs' : 'ours' });
            });
            if (chosen.length) r = merged();
          }
          for (var round = 0; round < 3 && !r.ok && !r.conflicts.some(function (c) { return c.kind === 'file'; }); round++) {
            var met = r.conflicts.map(function (c) { return readable(c, models); });
            if (choices) sidesOf(causesOf(models, movesOf(models, ownersOf(models, met))), choices, decided);
            var planOf = function (more) { var made = editsOf(met, choices || {}, bounds, decided, counts); if (more) along(met, made); return tieEdits(closeRestores(made, models), models); };
            var plan = planOf(!!choices); var sides = [raw.slice(), models.slice()]; var loose = choices ? models.map(function (m) { return danglingIn(m, 0).count; }) : [];
            if (!put(plan.edits)) break;
            // What followed never breaks a file: then only what was asked about goes back.
            if (choices && models.some(function (m, k) { return danglingIn(m, 0).count > loose[k]; })) { raw = sides[0]; models = sides[1]; followed.clear(); plan = planOf(false); if (!put(plan.edits)) break; }
            if (bounds) bounds = boundsOf(models);
            derived += plan.derived; counted = counted.concat(plan.counted);
            report(0.7);
            r = merged();
            chosen = chosen.concat(plan.chosen);
          }
        };
        settle();
        // A side written anew (a new export: its GlobalIds at other ids, rules 9.5) is aligned to base and merged again (rules 14),
        // as Dataregium does with an upload, and the choices are then made there. Merge and
        // align leave their input models unchanged, so the parsed models serve again.
        var aligned = null;
        var whole = r.ok ? [] : r.conflicts.filter(function (c) { return c.kind === 'file' && c.section === 'data' && (c.ours === 'rewritten' || c.theirs === 'rewritten'); });
        var onOurs = whole.some(function (c) { return c.ours === 'rewritten'; });
        var onTheirs = whole.some(function (c) { return c.theirs === 'rewritten'; });
        var ids = new Map(r.renumbered.map(function (p) { return [p[0], p[1]]; }));
        // Only ours, as the server aligns only the upload: theirs (the latest version, or the model in the app) keeps its ids.
        if (msg.align !== false && whole.length && whole.length === r.conflicts.length && onOurs && !onTheirs) {
          report(0.7);
          var k = 1;
          var a = self.Ifc3Way.align(models[0], models[k], { asModel: !raw, withMap: true, idFloor: floor });
          if (raw) {
            // The aligned file is UTF-8 whatever ours was, and is read again after an edit.
            raw[k] = typeof a.text === 'string' ? new TextEncoder().encode(a.text) : a.text;
            encodings = Object.assign({}, encodings); encodings[SIDES[k]] = '';
            var written = models[0].encoding && models[0].encoding.encoding;
            if (written && written !== 'ascii' && written !== 'utf-8') baseFor[k] = new TextEncoder().encode(self.Ifc3Way.serialize(models[0]));
            models[k] = parse(k, raw[k]);
          } else models[k] = a.model;
          if (bounds) bounds = boundsOf(models);
          if (counts) counts = countsOf(models);
          r = merged();
          settle();
          ids = new Map(r.renumbered.map(function (p) { return [p[0], p[1]]; }));
          var sum = function (g) { var s = 0; for (var key in g || {}) s += Number(g[key]) || 0; return s; };
          aligned = { side: SIDES[k], paired: sum(a.stats.pairs), unpaired: sum(a.stats.unpaired), blocked: sum(a.stats.blocked) };
          // Ours' own ids through the alignment and the merge's renumbering: [original id, final id] for each record that moved.
          var moved = [];
          for (var j = 0; j < a.map.length; j++) {
            var on = twins.has(a.map[j][1]) ? twins.get(a.map[j][1]) : a.map[j][1];
            var to = ids.has(on) ? ids.get(on) : on;
            if (to !== a.map[j][0]) moved.push([a.map[j][0], to]);
          }
          r.renumbered = moved;
        } else twins.forEach(function (id, twin) { r.renumbered = r.renumbered.concat([[twin, ids.has(id) ? ids.get(id) : id]]); });
        raw = null;
        chosen = head.chosen.concat(chosen);
        report(0.8);
        var bytes = r.ok ? r.bytes || (r.chunks ? joined(r.chunks) : null) : null;
        // Who made the changes, once: both sides may have added the app, the person and the organisation (G718).
        var who = bytes ? identities(models, ids) : { to: new Map(), names: new Map() }; var one = who.to;
        if (who.names.size) bytes = withVersions(bytes, who.names);
        if (one.size) {
          bytes = putTogether(bytes, one);
          var after = new Set(r.renumbered.map(function (p) { return p[0]; }));
          r.renumbered = r.renumbered.map(function (p) { return one.has(p[1]) ? [p[0], one.get(p[1])] : p; });
          if (!aligned) one.forEach(function (to, from) { if (!after.has(from) && models[1].entities.has(from) && !ids.has(from)) r.renumbered.push([from, to]); });
        }
        // A merge with the person's choices is read once more: a reference to a record the file lacks stops it (H3, gap 56).
        var measured = [];
        if (bytes && (chosen.length || derived || kept.length || counted.length)) {
          var done = self.Ifc3Way.parse(bytes); var hanging = danglingIn(done, 5);
          if (chosen.length && !hanging.count) r.nothing = !saysMore(done, models[2]);
          if (hanging.count && !chosen.length) {
            // What the app settled by itself does not hold together: the person is shown the conflicts as they were.
            r = first; bytes = null; derived = 0; counted = [];
          } else if (hanging.count) {
            var bad = new Error(hanging.list.map(function (x) { return '#' + x.id + ' \u2192 #' + x.ref; }).join(', '));
            bad.code = 'IFC3WAY_DANGLING'; bad.count = hanging.count;
            throw bad;
          }
          if (bytes) measured = measuresOf(done, counted);
        }
        // What was decided by itself is listed in Dela, its first twenty with the objects they lie in.
        var owned = kept.concat(r.resolved.map(function (c) { return readable(c, models); }));
        ownersOf(models, owned.slice(0, 20));
        var shown = causesOf(models, movesOf(models, ownersOf(models, r.conflicts.map(function (c) { return readable(c, models); }))));
        // What would go back with either answer, though it is no conflict, belongs to the question.
        var known = new Set(); var between = null;
        shown.forEach(function (c) {
          if (!c.cause || known.has(c.cause)) return; known.add(c.cause); if (!between) between = tiesBetween(models);
          var more = new Map(); for (var s = 1; s < 3; s++) consequences(models, between, c.cause, s).forEach(function (x) { more.set(x.thing.guid, x.thing); });
          c.cause.roots.concat(c.cause.follows).forEach(function (e) { more.delete(e.guid); }); c.cause.also = Array.from(more.values());
        });
        var result = { followed: Array.from(followed.values()), outlines: r.ok ? outlinesLeft(models, aside) : [], ok: r.ok, bytes: bytes ? bytes.buffer : null, renumbered: r.renumbered, stats: r.stats, aligned: aligned, chosen: chosen, derived: derived, counted: counted.length, measured: measured, touched: r.ok ? touchedOf(models, ids) : null, nothing: !!r.nothing,
          conflicts: shown, resolved: owned };
        self.postMessage({ id: msg.id, ok: true, result: result }, bytes ? [bytes.buffer] : []);
      }).catch(function (err) {
        self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err), code: (err && err.code) || null, input: (err && err.input) || null, line: err && typeof err.line === 'number' ? err.line : null, count: err && typeof err.count === 'number' ? err.count : null });
      });
    };
  }

  // The page's side is data/ifc-merge (src/data/ifc-merge-client.js), which loads this file, the group 'merge', with a merge (P-440).
  D.define('data/ifc-merge-worker', [], () => ({ source: () => D.workers.functionSource(dataspatiumIfcMergeWorker) }));
})();
