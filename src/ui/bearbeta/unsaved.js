// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a person has typed in a panel of a dataset's view and not saved (P-1159): another mode, or another dataset, takes the panel
 * down, and the same panel drawn again for the same dataset begins with it. Only in memory. A panel says what it holds with
 * `attach`, a plain form with `form`; the mode collects before its view is taken down (ui/modes/dataset-host).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/unsaved', ['ui/base', 'ui/overlays'], (base, overlays) => {
    /** @typedef {{datasetId: string, key: string, name?: string, el: HTMLElement|null, read: () => any, write: (draft: any, anyway?: boolean) => any, restored?: boolean, still?: boolean}} Holder still: only what it held, its view gone */
    /** What was typed, by dataset and panel, until the panel is drawn again. @type {Map<string, any>} */
    const drafts = new Map();
    /** The panels drawn last, by the same key. @type {Map<string, Holder>} */
    const live = new Map();
    const keyOf = (/** @type {string} */ id, /** @type {string} */ key) => id + '|' + key;
    /** What a panel holds now; one drawn anew without it has let go of what it was given only when that is saved or dropped. @param {Holder|undefined} f */
    const holds = (f) => (f && (f.restored || !f.el || f.el.isConnected) ? f.read() : null);

    /**
     * A panel that can hold something unsaved, once its values are in it: it gets back what was left in it. `read` gives that or null;
     * `write` takes it, and answers false when it no longer fits (what it was a change of has changed), null when there is nothing left
     * of it to put back. `name` is said to the person, also when it no longer fits: the button then writes it `anyway` (P-1193).
     * @param {Holder} f @returns {() => void} lets go of it, when the panel is closed by the person
     */
    function attach(f) {
      const key = keyOf(f.datasetId, f.key); const before = live.get(key);
      const left = drafts.has(key); const draft = left ? drafts.get(key) : before && before.restored ? before.read() : null;
      drafts.delete(key); live.set(key, f);
      const got = draft === null ? null : f.write(draft);
      if (got !== false && got !== null) {
        f.restored = true;
        if (left && f.name) kept(f.name);
      } else if (got === false && left && f.name) changed(f.name, () => { const now = live.get(key); if (now) { now.write(draft, true); now.restored = true; } });
      return () => { if (live.get(key) === f) live.delete(key); };
    }
    /** Says that what was typed is there again. @param {string} name */
    function kept(name) { overlays.toast.show(D.t('kept.unsaved', { name }), { kind: 'info', timeout: 7000 }); }
    /** Says that what is saved was changed meanwhile and shows, with a button that puts back what was typed. @param {string} name @param {() => void} back */
    function changed(name, back) { overlays.toast.show(D.t('kept.changed', { name }), { kind: 'warn', timeout: 20000, action: { label: D.t('kept.changed.back'), onClick: back } }); }
    /** Whether a panel not open now has something waiting. @param {string} datasetId @param {string} key */
    function waits(datasetId, key) {
      const k = keyOf(datasetId, key); const f = live.get(k);
      return drafts.has(k) || !!(f && f.restored && holds(f) !== null);
    }
    /** What a panel held is saved or put aside by the person. @param {string} datasetId @param {string} key */
    function drop(datasetId, key) { drafts.delete(keyOf(datasetId, key)); live.delete(keyOf(datasetId, key)); }
    /** Before the view is taken down: what its panels hold is kept. @param {string} datasetId */
    function collect(datasetId) {
      for (const [key, f] of [...live]) {
        if (f.datasetId !== datasetId) continue;
        const held = holds(f); live.delete(key);
        if (held !== null) drafts.set(key, held);
      }
    }
    /**
     * A view has been taken down: what its panels hold is still known, but not the panels, which know of the view and of all that was read
     * for it (P-3177). A panel still on the page is left as it is. @param {string} datasetId
     */
    function rest(datasetId) {
      for (const [key, f] of [...live]) {
        if (f.datasetId !== datasetId || (f.el && f.el.isConnected)) continue;
        const held = holds(f);
        if (held === null) live.delete(key); else live.set(key, { datasetId, key: f.key, name: f.name, el: null, restored: f.restored, read: () => held, write: () => true, still: true });
      }
    }

    /**
     * A form of fields that a button saves.
     * @param {{datasetId: string, key: string, name: string, el: HTMLElement, fields?: any[]}} o fields: those of `el` that count, else all
     */
    function form(o) {
      const fields = () => {
        const list = o.fields || Array.from(o.el.querySelectorAll('dm-input, dm-select'));
        return new Map(list.map((/** @type {any} */ x, /** @type {number} */ i) => { const a = Array.from(x.attributes).find((y) => /** @type {Attr} */ (y).name.startsWith('data-')); return [a ? `${/** @type {Attr} */ (a).name}=${/** @type {Attr} */ (a).value}` : String(i), x]; }));
      };
      const values = () => Object.fromEntries(Array.from(fields(), ([k, x]) => [k, String(x.value)]));
      const was = values(); const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b);
      return attach({ datasetId: o.datasetId, key: o.key, name: o.name, el: o.el,
        read: () => { const now = values(); return same(now, was) ? null : { was, now }; },
        write: (d, anyway) => {
          // Only what the person typed: a field somebody else has changed meanwhile keeps its new value.
          const mine = Object.entries(d.now).filter(([k, v]) => d.was[k] !== v);
          if (mine.every(([k, v]) => was[k] === v)) return null;
          if (!anyway && mine.some(([k]) => was[k] !== d.was[k])) return false;
          // In their order: a choice may bring other fields with it, which are looked up after it.
          for (const [k, v] of mine) {
            const x = fields().get(k); if (!x || String(x.value) === v) continue;
            x.value = v;
            if (x.localName === 'dm-select') x.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return true;
        } });
    }
    return { attach, form, kept, changed, waits, drop, collect, rest, /** The panels known that a view may hang on, by key: for the tests. @param {string} datasetId */ knows: (datasetId) => [...live.values()].filter((f) => f.datasetId === datasetId && !f.still).map((f) => f.key) };
  });
})();
