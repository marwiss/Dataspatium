// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How the view of the dataset last left looked (P-994): another mode takes the view down, and the view drawn when the person comes
 * back begins from here, with its camera, choice, filter and open tools, and the picture shown until the new drawing is done. One
 * dataset's at a time and only in memory; a view gives it with `keep()` before it is destroyed, and takes it as `options.kept`.
 * It is let go when another dataset is chosen or the dataset is removed, and goes with the shell it belongs to.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/kept-view', ['ui/overlays'], (overlays) => {
    /** @type {WeakMap<object, any>} */
    const byShell = new WeakMap();

    /** Whether something asks to be shown in the dataset (a link, a search hit, a tool to begin with): it goes before what was kept. */
    const asked = (state, id) => Object.keys(state).some((k) => /^open[A-Z]/.test(k) && state[k] && (state[k] === id || state[k].datasetId === id));

    /** The part of a kept view that shows how the file looked, which is no longer true once the dataset has changed. */
    const PICTURES = ['still', 'planStill', 'trial'];

    /** @param {any} store the shell's store @param {(tool: string) => void} [tell] says that something half drawn is let go */
    function create(store, tell) {
      /** @type {{id: string, view: string, updatedAt: any, what: any}|null} */
      let held = null; let staying = false;
      const drop = () => { held = null; staying = false; };
      /** Let go of for something else than what it waited for: what was half drawn in it is said to be lost (P-1160). */
      const forgo = () => { const begun = held && held.what.begun; drop(); if (begun && tell) tell(begun); };
      store.subscribe((state, changed) => {
        if (held && (changed.includes('selectedId') || changed.includes('datasets')) && (state.selectedId !== held.id || !state.datasets.some((d) => d.id === held.id))) { if (state.datasets.some((d) => d.id === held.id)) forgo(); else drop(); }
      });
      return {
        /** @param {string} view the view's id in Bearbeta @param {any} ds @param {any} what the view's own, with `begun` the name of what is half drawn in it, or null for nothing */
        keep(view, ds, what) { held = what ? { id: ds.id, view, updatedAt: ds.updatedAt, what } : null; },
        /** What was kept of the dataset in the view, given once; null when there is none or something else is asked for. */
        take(view, ds) {
          const was = held;
          const goes = staying; staying = false;
          if (!was) return null;
          if (was.view !== view || was.id !== ds.id || (asked(store.get(), ds.id) && !goes)) { forgo(); return null; }
          drop();
          const what = Object.assign({}, was.what, { id: ds.id });
          if (was.updatedAt !== ds.updatedAt) for (const k of PICTURES) what[k] = null;
          return what;
        },
        /** The next view goes on from this one though it is asked for a tool: the way from Bearbeta to Rita (P-1068). */
        stay() { staying = true; },
        drop,
        get held() { return held; },
      };
    }
    /**
     * Says that something half made did not come along (P-1062); what was made is saved, or a step in Ändringar.
     * @param {any} ctx @param {string} tool the tool's name
     */
    function tellLost(ctx, tool) { const text = D.t('kept.lost', { tool }); ctx.ui.toast.show(text, { kind: 'warn', timeout: 9000 }); ctx.shell.log(text, 'warn'); }
    /** The one of a shell, the same for every mode that shows datasets. @param {any} shell */
    function of(shell) {
      let own = byShell.get(shell);
      if (!own) { own = create(shell.store, (tool) => tellLost({ ui: { toast: overlays.toast }, shell }, tool)); byShell.set(shell, own); }
      return own;
    }
    return { create, of, tellLost };
  });
})();
