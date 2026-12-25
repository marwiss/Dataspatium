// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An object of an IFC model that has no row in the elements table (a type, a group, a grid, a port, a task, a material, a document …;
 * P-510): what its record and the records around it say, and the steps that change it with ifc-model-ops' operations. `near` reads
 * the lines of a record and its neighbours (data/step-text `neighbours`), `membersOf` a group's members and the relationship that
 * holds them, `memberSteps` the steps that add members or let them go, and `removal` the steps that remove the object, or why it
 * cannot be removed.
 *
 * Removing a group (P-66): the core's delete_elements takes any object, but leaves an IfcRelAssignsToGroup of several members behind
 * without its group (1.55.0), and a relationship of one member goes with it. So the relationship is first cut down to one member
 * (set_entity_attributes), and the members stay in the model. An object that is the only one an IfcRelAssociates or an
 * IfcRelAssignsToControl, -Process, -Actor or -Resource relates would leave an empty relationship, so it is refused with its reason.
 * Pure: no worker, no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/record-object', ['data/step-attr'], (stepAttr) => {
    /** The groups (IfcGroup and its subtypes) IFC2X3, IFC4 and IFC 4.3 have, in upper case. */
    const GROUPS = new Set(['IFCGROUP', 'IFCZONE', 'IFCSYSTEM', 'IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCBUILDINGSYSTEM', 'IFCBUILTSYSTEM',
      'IFCELECTRICALCIRCUIT', 'IFCCONDITION', 'IFCASSET', 'IFCINVENTORY', 'IFCSTRUCTURALANALYSISMODEL', 'IFCSTRUCTURALLOADGROUP', 'IFCSTRUCTURALLOADCASE', 'IFCSTRUCTURALRESULTGROUP']);
    /** The systems set_group finds by their name, beside the zones. */
    const SYSTEMS = new Set(['IFCSYSTEM', 'IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCBUILDINGSYSTEM', 'IFCBUILTSYSTEM']);
    const upper = (c) => String(c || '').toUpperCase();
    const isGroup = (cls) => GROUPS.has(upper(cls));
    const isType = (cls) => /^IFC\w+(TYPE|STYLE)$/.test(upper(cls)) || upper(cls) === 'IFCTYPEOBJECT' || upper(cls) === 'IFCTYPEPRODUCT';
    /** The relationships that relate the objects of their argument 4 to one thing and are left empty without their only object. */
    const LEFT_EMPTY = /^IFCRELASS(OCIATES(CLASSIFICATION|DOCUMENT|LIBRARY|APPROVAL|CONSTRAINT)|IGNSTO(CONTROL|PROCESS|ACTOR|RESOURCE))$/;

    /** The ids an argument's text refers to, in order (texts in it left aside). @param {{text: string}|undefined} arg @returns {number[]} */
    function refsIn(arg) {
      const out = [];
      const re = /'(?:[^']|'')*'|#(\d+)/g;
      let m;
      while (arg && (m = re.exec(arg.text))) if (m[1]) out.push(Number(m[1]));
      return out;
    }
    /** An argument's text value, null for another kind. @param {{text: string}|undefined} arg @returns {string|null} */
    function textIn(arg) {
      if (!arg || arg.text[0] !== "'") return null;
      try { const v = stepAttr.parseValue(arg.text); return v.k === 'str' ? v.v : null; } catch (e) { return null; }
    }

    /**
     * @typedef {{id: number, cls: string, args: Array<{text: string, from: number, to: number}>}} Rec
     * @param {string} text the lines of a record and its neighbours @param {number} id the record's
     * @returns {{own: Rec|null, line: string, users: Rec[], byId: Map<number, Rec>, cut: number[]}} users: the records that refer to it;
     *   cut: the ids of those whose line is too long to be read whole
     */
    function near(text, id) {
      const byId = new Map(); const cut = [];
      let own = null; let line = '';
      for (const l of String(text || '').split('\n')) {
        const rec = stepAttr.parseRecord(l);
        if (!rec) { const m = /^#(\d+)\s*=/.exec(l); if (m) cut.push(Number(m[1])); continue; }
        byId.set(rec.id, rec);
        if (rec.id === id) { own = rec; line = l; }
      }
      const users = [...byId.values()].filter((r) => r.id !== id && r.args.some((a) => refsIn(a).includes(id)));
      return { own, line, users, byId, cut };
    }

    /**
     * The ids a relationship's list holds as the change set leaves it: the record's, as the steps on it set it and, for a group's, those
     * that set_group on the group (by its id) put in or take out.
     */
    function listNow(rel, index, attribute, ops, group) {
      let list = refsIn(rel.args[index]);
      for (const op of ops || []) {
        if (op && op.tool === 'set_entity_attributes' && Number(op.id) === rel.id && op.attributes && Array.isArray(op.attributes[attribute])) list = op.attributes[attribute].map((x) => x && x.ref);
        else if (group !== undefined && op && op.tool === 'set_group' && Number(op.id) === group) list = op.remove ? list.filter((x) => !(op.ids || []).includes(x)) : list.concat((op.ids || []).filter((x) => !list.includes(x)));
      }
      return list;
    }
    /**
     * A group's members and the relationship that holds them (the first, where a file has several), as the change set leaves them.
     * @param {number} id @param {Rec[]} users @param {any[]} [ops] the change set's steps
     * @returns {{rel: Rec|null, ids: Array<number|string>}}
     */
    function membersOf(id, users, ops) {
      const rels = users.filter((r) => /^IFCRELASSIGNSTOGROUP(BYFACTOR)?$/.test(r.cls) && refsIn(r.args[6]).includes(id));
      const ids = [];
      for (const r of rels) for (const x of listNow(r, 4, 'RelatedObjects', ops, id)) if (!ids.includes(x)) ids.push(x);
      return { rel: rels[0] || null, ids };
    }

    /**
     * The steps that add members to a group or let them go. A zone or a system whose name is its own takes set_group by it; another group
     * set_group by its id (catalogue 1.48.0), which says what goes in or out and keeps what a system serves (G372). The last member cannot go: IFC has no
     * relationship without one, and set_group would remove the group.
     * @param {{id: number, cls: string, name: string, named: boolean, users: Rec[], ops?: any[], cut?: number[]}} g named: no other zone (or system) has its name
     * @param {{add?: Array<number|string>, remove?: Array<number|string>}} change
     * @returns {{steps: Array<{tool: string, args: any}>, why?: string}} why: a text key's end
     */
    function memberSteps(g, change) {
      const now = membersOf(g.id, g.users, g.ops);
      const add = (change.add || []).filter((x) => x !== g.id && !now.ids.includes(x));
      const gone = (change.remove || []).filter((x) => now.ids.includes(x));
      if (!add.length && !gone.length) return { steps: [], why: 'members.same' };
      if (gone.length && now.ids.length - gone.length < 1) return { steps: [], why: 'members.last' };
      const cls = upper(g.cls);
      const kind = cls === 'IFCZONE' ? 'zone' : SYSTEMS.has(cls) ? 'system' : '';
      const byName = !!(kind && g.named && String(g.name || '').trim());
      if (byName) {
        const step = (ids, remove) => ({ tool: 'set_group', args: Object.assign({ kind, name: String(g.name).trim(), ids, predefined_type: null, long_name: null }, remove ? { remove: true } : {}) });
        return { steps: [].concat(add.length ? [step(add, false)] : [], gone.length ? [step(gone, true)] : []) };
      }
      if ((g.cut || []).length) return { steps: [], why: 'members.long' };
      const step = (ids, remove) => ({ tool: 'set_group', args: Object.assign({ id: g.id, kind: null, name: null, ids, predefined_type: null, long_name: null }, remove ? { remove: true } : {}) });
      return { steps: [].concat(add.length ? [step(add, false)] : [], gone.length ? [step(gone, true)] : []) };
    }

    /**
     * The steps that remove an object, or why it cannot be: a group (its members stay), a grid, a port, an opening with the door or window
     * in it, a type without occurrences and a task (remove_phase, with its sub-tasks); null for an object whose removal is not
     * offered. @param {{id: number, cls: string, users: Rec[], ops?: any[], cut?: number[], objectType?: string, placed?: boolean}} o placed: whether something stands by the grid's axes (IfcGridPlacement)
     * @returns {{steps: Array<{tool: string, args: any}>, kind: string, n?: number, why?: string, rel?: string}|null}
     */
    function removal(o) {
      const cls = upper(o.cls);
      const kind = isGroup(cls) ? 'group' : cls === 'IFCGRID' ? 'grid' : cls === 'IFCDISTRIBUTIONPORT' ? 'port' : /^IFCOPENING(ELEMENT|STANDARDCASE)$/.test(cls) ? 'opening'
        : isType(cls) ? 'type' : cls === 'IFCTASK' ? 'task' : '';
      if (!kind) return null;
      const no = (why, rel) => ({ steps: [], kind, why, rel });
      // A drawing's group goes with its drawing (remove_drawing).
      if (kind === 'group' && upper(o.objectType) === 'DRAWING') return no('drawing');
      if (kind === 'grid' && o.placed) return no('placed');
      if (kind === 'task') return { steps: [{ tool: 'remove_phase', args: { id: o.id, confirm: true } }], kind };
      if (kind === 'type' && o.users.some((r) => r.cls === 'IFCRELDEFINESBYTYPE' && refsIn(r.args[5]).includes(o.id) && refsIn(r.args[4]).length)) return no('occurrences');
      if (kind === 'type' && (o.cut || []).length) return no('occurrences');
      const alone = o.users.find((r) => LEFT_EMPTY.test(r.cls) && refsIn(r.args[4]).length === 1 && refsIn(r.args[4])[0] === o.id);
      if (alone) return no('alone', alone.cls);
      const steps = [];
      const ids = [o.id];
      let n = 0;
      if (kind === 'group') {
        for (const r of o.users) {
          if (!/^IFCRELASSIGNSTOGROUP(BYFACTOR)?$/.test(r.cls) || !refsIn(r.args[6]).includes(o.id)) continue;
          const list = listNow(r, 4, 'RelatedObjects', o.ops, o.id);
          n += list.length;
          if (list.length > 1) steps.push({ tool: 'set_entity_attributes', args: { id: r.id, attributes: { RelatedObjects: [{ ref: list[0] }] } } });
        }
        if ((o.cut || []).length) return no('long');
      }
      // The door or window in the opening goes with it: it would hang in the air.
      if (kind === 'opening') for (const r of o.users) if (r.cls === 'IFCRELFILLSELEMENT' && refsIn(r.args[4]).includes(o.id)) { ids.push(...refsIn(r.args[5])); n++; }
      steps.push({ tool: 'delete_elements', args: { ids, confirm: true } });
      return { steps, kind, n };
    }

    /** The other port of a port's connection (IfcRelConnectsPorts), or null. @param {number} id @param {Rec[]} users @returns {number|null} */
    function connectedTo(id, users) {
      for (const r of users) {
        if (r.cls !== 'IFCRELCONNECTSPORTS') continue;
        const a = refsIn(r.args[4])[0]; const b = refsIn(r.args[5])[0];
        if (a === id && b) return b;
        if (b === id && a) return a;
      }
      return null;
    }

    return { GROUPS, isGroup, isType, refsIn, textIn, near, membersOf, memberSteps, removal, connectedTo };
  });
})();
