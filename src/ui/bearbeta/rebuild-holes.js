// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Doors and windows in a wall that stands already (P-2546): one that is demolished has its hole bricked up, one that is put in has the piece of
 * wall that is taken out, and one that is moved has both, so that the demolition plan, the finished plan and the quantities agree. The pieces are
 * walls in the opening itself (the core's fill_wall_opening): an opening may hold several fillings, each with its own Status.
 *
 * A door or a window is new when Ny is chosen for what is drawn (data/draw-status), and the wall stands when it, its type or its whole says
 * EXISTING, in the file (data/opening-fills) or in a step. Without both nothing is done: a window moved is then a drawing put right.
 * A moved one is a copy with a GlobalId of its own, since IFC gives an element one Status, and the old one stays to be demolished; that is said
 * each time. Whether the new piece bears a load is not guessed: the person is asked, and nothing is written unless they say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/rebuild-holes', ['ui/base', 'ui/basic', 'ui/overlays', 'data/draw-status'], (base, basic, overlays, drawStatus) => {
    const { h, t } = base;
    const FILL = /^Ifc(Door|Window)/i; const OP = 'fill_wall_opening';
    const num = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

    /**
     * @param {{facts: () => any, ops: () => any[], status: () => string, schema: () => string, has: (tool: string) => boolean, typeOf: (id: any) => string, types?: () => Array<{value: string, label: string}>}} kit
     *   facts: data/opening-fills read, null until it has come; ops: every step of the change set; types: the wall types to choose among
     */
    function create(kit) {
      const offered = () => kit.has(OP) && drawStatus.offered(kit.schema());
      const key = (/** @type {any} */ id) => (typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id);
      const isFill = (/** @type {any} */ id) => FILL.test(String(kit.typeOf(id) || '')) || kit.ops().some((op) => op.tool === 'create_opening' && op.ref === id && !!op.fill);
      /** The wall a door or a window stands in, as the steps leave it; null when it is not known. @param {any} id @returns {any} */
      function wallOf(id) {
        const facts = kit.facts(); let wall = facts && facts.fills.has(key(id)) ? facts.fills.get(key(id)).wall : null;
        for (const op of kit.ops()) {
          if (op.tool === 'create_opening' && op.ref === id) wall = op.wall_id;
          else if (/^(copy|array)_elements$/.test(op.tool) && (op.refs || []).includes(id)) wall = wallOf(op.ids[op.refs.indexOf(id) % op.ids.length]);
          else if (op.tool === 'move_opening' && String(op.id) === String(id)) wall = op.wall_id;
        }
        return wall;
      }
      /** The status of an element as the steps leave it: its own, else for a door or a window its wall's. @param {any} id @returns {string} */
      function statusOf(id) {
        const facts = kit.facts(); let word = facts ? facts.words.get(key(id)) || '' : ''; let own = false;
        for (const op of kit.ops()) {
          if (op.ref === id && op.status) { word = op.status; own = true; }
          if (op.tool === 'set_status' && (op.ids || []).some((/** @type {any} */ x) => String(x) === String(id))) { word = op.status; own = true; }
        }
        // One of the file with no status of its own has had its wall's (data/element-standing); one a step makes has none there.
        if (!word && !own) { const wall = wallOf(id); if (wall !== null && wall !== undefined && String(wall) !== String(id)) return statusOf(wall); }
        return word;
      }
      const stands = (/** @type {any} */ id) => statusOf(id) === 'EXISTING';
      /** Whether a step, or taking out (`remove`), hangs on what the file says of its openings and that has not been read yet (P-2943). @param {string} name @param {any} args @returns {boolean} */
      function undecided(name, args) {
        if (!args || !offered() || kit.facts()) return false; if (name !== 'remove' && kit.status() !== 'NEW') return false;
        return name === 'create_opening' ? args.depth === null || args.depth === undefined : name === 'move_opening' || (/^(remove|transform_elements|copy_elements)$/.test(name) && (args.ids || []).some(isFill));
      }
      /** Whether the hole of a door or a window has a piece of wall with a status already. @param {any} id @param {string} status */
      function hasPiece(id, status) {
        const facts = kit.facts(); const f = facts && facts.fills.get(key(id));
        return !!(f && (facts.pieces.get(f.opening) || []).some((/** @type {any} */ p) => p.status === status)) || kit.ops().some((op) => op.tool === OP && op.status === status && String(op.id) === String(id));
      }
      /** The step for an opening of the file that says another status than goes with the piece; one that says none gets it with the piece (core 1.129.0). @param {any} id @param {string} status the piece's @returns {any[]} */
      function hole(id, status) {
        const facts = kit.facts(); const f = facts && facts.fills.get(key(id)); const says = f ? facts.words.get(f.opening) : ''; const goes = status === 'NEW' ? 'DEMOLISH' : 'NEW';
        return says && says !== goes ? [{ tool: 'set_status', args: { ids: [f.opening], status: goes } }] : [];
      }
      /** One piece of wall: its name is the app's (ai/write-tools toModel), and whether it bears is said only when the person has. */
      const piece = (/** @type {any} */ id, /** @type {string} */ status, /** @type {string|null} */ type = null, /** @type {''|'true'|'false'} */ bears = '') => ({ tool: OP, args: { id, status, type, load_bearing: bears ? bears === 'true' : null, name: null } });

      /**
       * The steps in place of one that puts in or moves doors and windows as part of the conversion; null when the step stands as it is.
       * @param {string} name @param {any} args @param {{offset?: number, width?: number, sill?: number, height?: number, wall?: any}|null} [was] where the opening moved was
       * @returns {{steps: Array<{tool: string, args: any}>, say: string}|null}
       */
      function stepsFor(name, args, was = null) {
        if (kit.status() !== 'NEW' || !offered() || !args) return null;
        if (name === 'create_opening') {
          if ((args.depth !== null && args.depth !== undefined) || !stands(args.wall_id)) return null;
          return { steps: [{ tool: name, args }, { tool: OP, args: (/** @type {any[]} */ refs) => piece(refs[0], 'DEMOLISH').args }], say: 'made' };
        }
        if (name === 'copy_elements') return copied(args, was);
        const ids = name === 'move_opening' ? [args.id] : name === 'transform_elements' ? args.ids || [] : [];
        if (!ids.length || !ids.every((/** @type {any} */ id) => isFill(id) && stands(id))) return null;
        const facts = kit.facts(); const sizeOf = (/** @type {any} */ id) => (facts && facts.fills.get(key(id))) || { width: null, height: null };
        /** Whether the new hole meets the old one, so that no piece of the old hole's form fits; also when it cannot be told. @param {any} id */
        const meets = (id) => {
          if (name === 'move_opening') {
            if (String(args.wall_id) !== String(wallOf(id))) return false;
            if (!was || typeof was.offset !== 'number' || !(num(was.width) > 0)) return true;
            const up = typeof args.sill === 'number' && typeof was.sill === 'number' ? Math.abs(args.sill - was.sill) : 0;
            return Math.abs(args.offset - was.offset) < num(was.width) - 1e-6 && !(num(was.height) > 0 && up >= num(was.height) - 1e-6);
          }
          const s = sizeOf(id); return !((num(s.width) > 0 && Math.hypot(num(args.dx), num(args.dy)) >= num(s.width) - 1e-6) || (num(s.height) > 0 && Math.abs(num(args.dz)) >= num(s.height) - 1e-6));
        };
        const close = ids.some(meets); let made = /** @type {any[]} */ ([]);
        // The copy takes its hole's status along, and no step reaches that hole in the same change (P-2563): a hole that says something else is new while it
        // is copied, and is to be demolished afterwards as its door or window is.
        const others = ids.flatMap((/** @type {any} */ id) => { const f = facts && facts.fills.get(key(id)); const says = f ? facts.words.get(f.opening) : ''; return says && says !== 'NEW' ? [f.opening] : []; });
        const steps = /** @type {any[]} */ (others.length ? [{ tool: 'set_status', args: { ids: others, status: 'NEW' } }] : []);
        steps.push({ tool: 'copy_elements', args: Object.assign({ ids: ids.slice() }, name === 'move_opening' ? { dx: 0, dy: 0, dz: 0 } : { dx: num(args.dx), dy: num(args.dy), dz: num(args.dz) }) });
        steps.push({ tool: 'set_status', args: (/** @type {any[]} */ _refs, /** @type {any[]} */ copies) => { made = copies.slice(); return { ids: ids.slice().concat(others), status: 'DEMOLISH' }; } });
        if (name === 'move_opening') steps.push({ tool: name, args: () => Object.assign({}, args, { id: made[0] }) });
        const into = name === 'move_opening' ? stands(args.wall_id) : true;
        if (!close) ids.forEach((/** @type {any} */ id, /** @type {number} */ i) => {
          if (!hasPiece(id, 'NEW')) steps.push(...(others.length && others.includes(facts.fills.get(key(id)).opening) ? [] : hole(id, 'NEW')), piece(id, 'NEW'));
          if (into) steps.push({ tool: OP, args: () => piece(made[i], 'DEMOLISH').args });
        });
        return { steps, say: close ? 'moved.close' : 'moved' };
      }

      /** The steps in place of a copy into a wall that stands: a piece is taken out of the wall for each new hole, as for one put in (P-2563). @param {any} args @param {any} was `apart`: the copies go on to a place clear of the old holes */
      function copied(args, was) {
        const ids = args.ids || []; const facts = kit.facts(); if (!ids.length || args.angle || args.count > 1 || (args.storeys && args.storeys.length) || !ids.every((/** @type {any} */ id) => isFill(id) && stands(wallOf(id)))) return null;
        const clear = (/** @type {any} */ id) => { const s = (facts && facts.fills.get(key(id))) || {}; return (num(s.width) > 0 && Math.hypot(num(args.dx), num(args.dy)) >= num(s.width) - 1e-6) || (num(s.height) > 0 && Math.abs(num(args.dz)) >= num(s.height) - 1e-6); };
        if (!(was && was.apart) && !ids.every(clear)) return null;
        /** The holes of the file that say something else than NEW, by what they say. @type {Map<string, any[]>} */ const says = new Map();
        for (const id of ids) { const f = facts && facts.fills.get(key(id)); const word = f ? facts.words.get(f.opening) : ''; if (word && word !== 'NEW') says.set(word, (says.get(word) || []).concat(f.opening)); }
        let made = /** @type {any[]} */ ([]); const steps = /** @type {any[]} */ (says.size ? [{ tool: 'set_status', args: { ids: [...says.values()].flat(), status: 'NEW' } }] : []);
        steps.push({ tool: 'copy_elements', args }); const pieces = ids.map((/** @type {any} */ _id, /** @type {number} */ i) => ({ tool: OP, args: (/** @type {any[]} */ _refs, /** @type {any[]} */ copies) => { if (!i) made = copies.slice(); return piece(made[i], 'DEMOLISH').args; } }));
        return { steps: steps.concat(pieces, [...says].map(([status, list]) => ({ tool: 'set_status', args: { ids: list, status } }))), say: 'made' };
      }

      /** Whether Ta bort asks if these are to be demolished: doors and windows that stand already. @param {any[]} ids */
      const mayDemolish = (ids) => offered() && !!ids.length && ids.every((id) => isFill(id) && stands(id));
      /** The steps that demolish doors and windows. @param {any[]} ids @param {{fill: boolean, type: string, bears: ''|'true'|'false'}} how @returns {Array<{tool: string, args: any}>} */
      function demolish(ids, how) {
        const steps = /** @type {any[]} */ ([{ tool: 'set_status', args: { ids: ids.slice(), status: 'DEMOLISH' } }]);
        return how.fill ? steps.concat(filled(ids, how)) : steps;
      }
      /** The steps that brick up the holes of doors and windows. @param {any[]} ids @param {{type: string, bears: ''|'true'|'false'}} how */
      function filled(ids, how) {
        return ids.filter((id) => !hasPiece(id, 'NEW')).flatMap((id) => /** @type {any[]} */ ([...hole(id, 'NEW'), piece(id, 'NEW', how.type || null, how.bears)]));
      }
      /** The choices of how a hole is bricked up: like the wall or with another type, and whether the piece bears. */
      function choices() {
        const how = { type: '', bears: /** @type {''|'true'|'false'} */ ('') }; const types = kit.types ? kit.types() : [];
        const el = h('div', { class: 'dm-stack-sm' },
          basic.select(t('rebuild.type'), [{ value: '', label: t('rebuild.type.host') }].concat(types), '', (/** @type {string} */ v) => { how.type = v; }, { 'data-rebuild-type': '' }),
          basic.select(t('rebuild.bears'), [['', 'unsaid'], ['true', 'yes'], ['false', 'no']].map(([value, word]) => ({ value, label: t('rebuild.bears.' + word) })), '', (/** @type {any} */ v) => { how.bears = v; }, { title: t('rebuild.bears.tip'), 'data-rebuild-bears': '' }));
        return { el, how };
      }
      /**
       * Ta bort of doors and windows that stand already: demolish them, or take away what was drawn wrong.
       * @param {any[]} ids @returns {Promise<{steps: any[]}|'delete'|null>} null when nothing is to be done
       */
      async function askDemolish(ids) {
        const n = ids.length; const { el, how } = choices(); let fill = true;
        const along = /** @type {any} */ (h('dm-switch', { label: t('rebuild.fill', { n }), checked: '', 'data-rebuild-fill': '' })); along.addEventListener('change', () => { fill = !!along.checked; el.hidden = !fill; });
        const body = h('div', { class: 'dm-stack-sm', 'data-rebuild-demolish': String(n) }, h('p', { text: t('rebuild.demolish.text', { n }) }), along, el);
        const answer = await overlays.dialog.open({ title: t('rebuild.demolish.title', { n }), body, actions: [{ label: t('common.cancel'), value: null }, { label: t('rebuild.demolish.delete'), variant: 'danger', value: 'delete', title: t('rebuild.demolish.delete.tip') },
          { label: t('rebuild.demolish.go'), variant: 'primary', value: 'demolish', primary: true }] });
        return answer === 'demolish' ? { steps: demolish(ids, Object.assign({ fill }, how)) } : answer === 'delete' ? 'delete' : null;
      }
      /** Those that are demolished and whose hole is closed: the piece goes with them if they are taken out of the model. @param {any[]} ids */
      const closed = (ids) => ids.filter((id) => isFill(id) && statusOf(id) === 'DEMOLISH' && hasPiece(id, 'NEW'));
      /** Whether they are to go all the same, told what goes with them. @param {any[]} ids @returns {Promise<boolean>} */
      async function askDrop(ids) {
        const n = closed(ids).length;
        return await overlays.dialog.open({ title: t('rebuild.drop.title', { n }), body: h('p', { text: t('rebuild.drop.text', { n }), 'data-rebuild-drop': String(n) }),
          actions: [{ label: t('rebuild.drop.go'), variant: 'danger', value: 'drop' }, { label: t('rebuild.drop.keep', { n }), variant: 'primary', value: null, primary: true }] }) === 'drop';
      }
      /** What a door or a window chosen lacks: 'fill' its hole is not bricked up, 'cut' the piece taken out for it is not shown; '' for nothing. @param {any} id */
      function lacks(id) {
        if (!offered() || !isFill(id)) return ''; const own = statusOf(id); const wall = wallOf(id); if (wall === null || wall === undefined || !stands(wall)) return '';
        return own === 'DEMOLISH' && !hasPiece(id, 'NEW') ? 'fill' : own === 'NEW' && !hasPiece(id, 'DEMOLISH') ? 'cut' : '';
      }
      /** The button in the inspector that lays what is lacking, for one whose status was set elsewhere. @param {any} id @param {(steps: any[]) => void} add @returns {HTMLElement|null} */
      function offer(id, add) {
        const what = lacks(id); if (!what) return null; const { el, how } = choices();
        return h('div', { class: 'dm-stack-sm', 'data-rebuild-offer': what }, h('p', { class: 'dm-small', text: t('rebuild.offer.' + what) }), what === 'fill' ? el : null,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(`rebuild.offer.${what}.go`), icon: 'brick-in', size: 'sm', title: t(`rebuild.offer.${what}.tip`), 'data-rebuild-offer-go': '', onClick: () => add(what === 'fill' ? filled([id], how) : [...hole(id, 'DEMOLISH'), piece(id, 'DEMOLISH')]) })));
      }
      return { offered, undecided, statusOf, wallOf, stepsFor, mayDemolish, demolish, askDemolish, closed, askDrop, lacks, offer };
    }
    return { create };
  });
})();
