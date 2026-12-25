// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändringar i flera filer (P-12): a step whose elements lie in several files of a federation, as one step in each file's own change
 * set, and the change sets of all the files previewed, approved and undone together. A file is never changed by another's change
 * set: `add` puts the parts in whole or not at all, `approve` takes the files in turn and undoes those already approved when one
 * fails or is declined, and `undo` takes the last approval back in every file, only while it is still the last change of each.
 * `part` is the line shown over the files' own sections in the inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/changes-together', ['ui/base', 'ui/basic', 'data/recipes'], (base, basic, recipes) => {
    const { h, t, i18n } = base;
    /**
     * @param {{panel: (slot: number) => any, sets: () => Array<{slot: number, id: string, name: string, panel: any}>, changed: () => void, redraw: () => any, said: (text: string, kind: string) => void}} options
     *   panel: a file's change set (ui/bearbeta/ai-panel), made when needed; sets: those there are, the model's last, so that the links
     *   are approved before it; changed: draw the inspector again; redraw: draw the files again; said: a message
     */
    function create(options) {
      const s = { busy: '', error: '', done: /** @type {Array<{id: string, name: string, mark: any}>} */ ([]) };
      /** The files of the last steps given, for taking one back. @type {number[][]} */
      const given = [];
      const holding = () => options.sets().filter((x) => x.panel.state.changeset.ops.length);
      const takeBack = (list) => { for (const slot of list) options.panel(slot).add('manage_changeset', { action: 'remove_last' }); };

      /** A step's parts into each file's change set, all or none. @param {string} name @param {Array<{slot: number, args: any}>} parts */
      function add(name, parts) {
        const did = []; let last = /** @type {any} */ ({});
        for (const p of parts) {
          const panel = options.panel(p.slot);
          const out = panel ? panel.add(name, p.args) : { error: t('model.federation.readonly') };
          if (out.error) { takeBack(did); return out; }
          did.push(p.slot); last = out;
        }
        given.push(did);
        options.changed();
        return last;
      }
      /** The last step given taken back in the files it went to; false when none was given here. */
      function removeLast() { const did = given.pop(); if (did) takeBack(did); return !!did; }

      async function act(what, work) {
        if (s.busy) return;
        s.busy = what; s.error = ''; options.changed();
        try { await work(); } catch (err) { s.error = String((err && err.message) || err); D.log('changes-together', err); }
        s.busy = ''; options.changed();
      }
      const tried = (x) => { const p = x.panel.state.preview; return !!p && !(Number((p.report || {}).errors) > 0); };
      const preview = () => act('preview', async () => { for (const x of holding()) if (!tried(x)) { await x.panel.preview(); if (!tried(x)) throw new Error(t('together.err.preview', { name: x.name })); } });
      const approve = () => act('approve', async () => {
        const list = holding(); const done = [];
        if (list.some((x) => !tried(x))) throw new Error(t('together.err.untried'));
        for (const x of list) {
          const was = recipes.undoMark(x.id); const steps = x.panel.state.changeset;
          await x.panel.approve();
          const mark = recipes.undoMark(x.id);
          if (x.panel.state.changeset.ops.length || !mark || mark === was) {
            // Declined or refused: the files approved before it go back and get their steps again, so that none is changed alone.
            for (const d of done.reverse()) { await recipes.undo(d.id); d.panel.state.changeset = d.steps; d.panel.setMode('change'); }
            if (done.length) await options.redraw();
            throw new Error(t('together.err.approve', { name: x.name }));
          }
          done.push({ id: x.id, name: x.name, mark, panel: x.panel, steps });
        }
        given.length = 0; s.done = done.map((d) => ({ id: d.id, name: d.name, mark: d.mark }));
        options.said(t('together.approved', { n: done.length }), 'ok');
      });
      /** Whether the last approval is still the last change of every file. */
      const undoable = () => s.done.length > 1 && s.done.every((d) => recipes.undoMark(d.id) === d.mark);
      const undo = () => act('undo', async () => {
        if (!undoable()) throw new Error(t('together.err.undo'));
        const list = s.done; s.done = [];
        for (const d of list) await recipes.undo(d.id);
        await options.redraw();
        options.said(t('together.undone', { n: list.length }), 'ok');
      });

      /** The line over the files' change sets: with steps in two files or more, or an approval of several to undo; else null. */
      function part() {
        const list = holding(); const several = list.length > 1;
        if (!several && !undoable() && !s.error && !s.busy) return null;
        const button = (what, label, icon, off, onClick) => basic.button({ label: t(label), icon, size: 'sm', variant: what === 'approve' ? undefined : 'ghost', loading: s.busy === what, disabled: s.busy || off ? '' : null, title: t(label + '.tip'), ['data-together-' + what]: '', onClick: () => { void onClick(); } });
        return h('div', { class: 'dm-stack-xs', 'data-changes-together': String(list.length) },
          several ? h('p', { class: 'dm-help dm-small', text: t('together.lead', { n: i18n.formatNumber(list.length), names: i18n.listOf(list.map((x) => x.name)) }) }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-together-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            several ? button('preview', 'together.preview', 'eye', list.every(tried), preview) : null,
            several ? button('approve', 'together.approve', 'check', !list.every(tried), approve) : null,
            !several && undoable() ? button('undo', 'together.undo', 'undo-2', false, undo) : null));
      }
      return { add, removeLast, preview, approve, undo, undoable, part, state: s };
    }
    return { create };
  });
})();
