// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The offer to bring the gable walls up to a new pitched roof (G29): when Tak has made one, the walls that end below it are counted
 * (data/gable-walls), and one press gives the extend_walls step. The offer stands among the roof's options until it is taken or passed. With
 * Dra upp väggarna chosen beforehand they are brought up at once, in the same change as the roof (P-1107).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/roof-gables', ['ui/base', 'ui/basic', 'data/gable-walls', 'data/wall-follow', 'data/roof-faces'], (base, basic, gables, walls, faces) => {
    const { t } = base;
    /**
     * @param {{add: (tool: string, args: any) => boolean, along?: (tool: string, args: any) => boolean, raises?: () => boolean, ops: () => any[], render: () => void, plans: () => Array<{key: string, names: string[], plan: any, elevation: number}>}} kit
     *   plans: the storeys', with their heights; raises: whether the walls go up at once; along: a step in the same change as the one before it
     */
    function create(kit) {
      /** @type {{ids: any[], ref: string}|null} */ let open = null; let toast = /** @type {HTMLElement|null} */ (null);
      /** The walls of a storey with their tops over it, as the steps leave them. @param {any} at */
      function standing(at) {
        const ops = kit.ops(); const steps = D.require('data/draft-moves').settled(ops); const here = (/** @type {any} */ op) => at.names.includes(op.storey);
        const tops = new Map(((at.plan && at.plan.outlines) || []).filter((/** @type {any} */ o) => typeof o.top === 'number').map((/** @type {any} */ o) => [String(o.id), o.top]));
        for (const op of steps) {
          if (op.tool === 'create_wall' && op.ref && op.height > 0) tops.set(String(op.ref), (Number(op.base) || 0) + Number(op.height));
          else if (op.tool === 'edit_element' && op.height > 0 && tops.has(String(op.id))) tops.set(String(op.id), Number(op.height));
          else if (op.tool === 'extend_walls') for (const id of op.ids || []) tops.delete(String(id));
        }
        return walls.wallsOf(at.plan, ops, here).filter((w) => !w.gone && !w.odd && !w.arc).map((w) => ({ id: w.id, pts: w.pts, top: tops.has(String(w.id)) ? tops.get(String(w.id)) : null }));
      }
      /** Looks at the roof just made. @param {string|null} ref */
      function made(ref) {
        close();
        const op = ref ? kit.ops().find((x) => x.tool === 'create_roof' && x.ref === ref) : null;
        if (!op || op.shape === 'flat') return;
        void new Promise((resolve, reject) => D.ensure(['kontrollera'], resolve).catch(reject)).then(() => {
          if (!kit.ops().includes(op)) return;
          const plans = kit.plans(); const at = plans.find((x) => x.names.includes(op.storey)); if (!at) return;
          const under = plans.filter((x) => x.elevation < at.elevation - 0.01).sort((a, b) => b.elevation - a.elevation)[0];
          let ids = /** @type {any[]} */ ([]);
          // The roof's own storey, or the one below when the roof stands on a storey of its own.
          for (const x of [at, under]) {
            if (!x || ids.length) continue;
            const list = standing(x); if (!list.length) continue;
            const pts = list.flatMap((w) => w.pts); const box = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
            ids = gables.below(faces.roofFaces(op, box), list, x === at ? (op.base === undefined ? null : op.base) : (Number(op.base) || 0) + at.elevation - x.elevation);
            break;
          }
          if (!ids.length) return;
          if (kit.raises && kit.raises()) { (kit.along || kit.add)('extend_walls', { ids, to: ref }); kit.render(); return; }
          open = { ids, ref: /** @type {string} */ (ref) };
          toast = D.require('ui/overlays').toast.show(t('model.edit.gables', { n: ids.length }), { timeout: 15000, action: { label: t('model.edit.gables.do'), onClick: raise } });
          kit.render();
        }).catch((err) => D.log('roof-gables', err));
      }
      function raise() { const now = open; close(); if (now && kit.ops().some((x) => x.ref === now.ref)) kit.add('extend_walls', { ids: now.ids, to: now.ref }); kit.render(); }
      function close() { open = null; if (toast) toast.remove(); toast = null; }
      /** The offer among the roof's options, while it stands. */
      const field = () => (open && kit.ops().some((x) => open && x.ref === open.ref) ? basic.button({ label: t('model.edit.gables.do'), icon: 'arrow-up', size: 'sm', title: t('model.edit.gables', { n: open.ids.length }), 'data-model-tools-gables': String(open.ids.length), onClick: raise }) : null);
      return { made, field, close };
    }
    return { create };
  });
})();
