// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Changing an IFC5 model in one of its layers (P-805): each of these says something in the layer chosen, as a change of the same form as
 * one that is sent (data/ifcx-store), on top of the latest version. Nothing is ever laid as a layer of its own.
 *
 * What another layer says is not touched. A layer that lies over the one changed keeps its word, so a value may be said and not show:
 * the answer's `overruled` names those layers. An object cannot be moved or taken away where a layer over this one says whose child it
 * is, since both would then have it; that is told before anything is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifcx-edit', ['data/ifcx-store', 'platform/storage/idb'], (store, idb) => {
    const CLASS = 'bsi::ifc::class'; const NAME = 'bsi::ifc::prop::Name';
    const CLASS_URI = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/';
    /** Who makes the changes here: an id drawn once for this browser, never a name (form, rule 6). @returns {Promise<string>} */
    async function author() {
      let id = await idb.getSetting('ifcx.author', '');
      if (!id) { id = 'u-' + store.newId().replace(/-/g, '').slice(0, 12); await idb.setSetting('ifcx.author', id); }
      return id;
    }
    /** The same id when there is one, for telling one's own changes; none is drawn. @returns {Promise<string>} */
    const me = async () => String((await idb.getSetting('ifcx.author', '')) || '');
    const wrong = (key, params, code = 'invalid_change') => Object.assign(new Error(D.t('ifcxgraph.edit.err.' + key, params)), { code });

    /**
     * Say words in a layer: `[path, part, name, kind, value]`, kind `value`, `delete` or `none` (no word of its own any more).
     * @param {string} id @param {string} layer the layer's id @param {any[][]} words @param {{message?: string}} [more]
     * @returns {Promise<any>} the receipt, with `overruled`: the layers whose word goes before
     */
    async function say(id, layer, words, more = {}) {
      const base = (await store.receipts(id)).pop();
      const got = await store.addChange(id, store.write({ layer, base, author: await author(), words }), more);
      return Object.assign(got, { overruled: await store.overruled(id, got.version) });
    }
    /** @param {string} id @param {string} layer @param {string} path @param {string} name @param {any} value null takes the value away, also what a layer under says */
    const set = (id, layer, path, name, value, more) => say(id, layer, [[path, 'attributes', name, value === null ? 'delete' : 'value', value]], more);
    /** No word of its own any more: what the layers under say holds again. */
    const withdraw = (id, layer, path, part, name, more) => say(id, layer, [[path, part, name, 'none']], more);

    /** The layer's place, and the words that take an object from where it hangs; refused where a stronger layer holds it there. */
    async function loosen(id, layer, path) {
      const layers = await store.layers(id); const place = layers.findIndex((l) => l.id === layer);
      const held = await store.parents(id, path);
      const over = held.map((x) => layers.findIndex((l) => l.nr === x.layer)).find((at) => at > place);
      if (over !== undefined) throw wrong('stronger', { layer: layers[over].name });
      return held;
    }
    const cut = (held) => held.map((x) => [x.path, 'children', x.name, 'delete']);
    /** A name that no layer uses among a parent's children. */
    async function freeName(id, parent, wanted) {
      const taken = new Set((await store.opinions(id, parent)).filter((o) => o.part === 'children').map((o) => o.name));
      let name = wanted;
      for (let i = 2; taken.has(name); i++) name = `${wanted}_${i}`;
      return name;
    }
    /** Hang an object under another parent; one that hangs nowhere is hung in again. */
    async function move(id, layer, path, parent, more) {
      const held = await loosen(id, layer, path);
      if (held.some((x) => x.path === parent)) throw wrong('there');
      const words = cut(held);
      words.push([parent, 'children', await freeName(id, parent, held.length ? held[0].name : 'Del'), 'value', path]);
      return say(id, layer, words, more);
    }
    /** Take an object out of the model, with all that hangs under it. It is still said of, so it can be hung in again. */
    async function remove(id, layer, path, more) {
      const held = await loosen(id, layer, path);
      if (!held.length) throw wrong('loose');
      return say(id, layer, cut(held), more);
    }
    /**
     * Why an object cannot be added as it is written, before it is tried: an IFC class that is none, or neither class, name nor values.
     * @param {{class?: string, name?: string, attributes?: Record<string, any>}} what @returns {{field: 'class'|'name', error: Error}|null}
     */
    function faultOf(what) {
      const cls = String(what.class || '').trim();
      if (cls && !/^Ifc[A-Za-z0-9]+$/.test(cls)) return { field: 'class', error: wrong('class', { class: cls.slice(0, 80) }) };
      return cls || String(what.name || '').trim() || Object.keys(what.attributes || {}).length ? null : { field: 'name', error: wrong('empty') };
    }
    /**
     * A new object under a parent. @param {string} id @param {string} layer @param {string} parent
     * @param {{class?: string, name?: string, attributes?: Record<string, any>}} what @param {{message?: string}} [more]
     * @returns {Promise<any>} the receipt, with the new object's `path`
     */
    async function add(id, layer, parent, what, more) {
      const path = store.newId(); const words = [];
      const label = String(what.name || '').trim(); const cls = String(what.class || '').trim();
      const fault = faultOf(what); if (fault) throw fault.error;
      words.push([parent, 'children', await freeName(id, parent, label.replace(/[/\s]+/g, '_') || cls.slice(3) || 'Del'), 'value', path]);
      if (cls) words.push([path, 'attributes', CLASS, 'value', { code: cls, uri: CLASS_URI + cls }]);
      if (label) words.push([path, 'attributes', NAME, 'value', label]);
      for (const [name, value] of Object.entries(what.attributes || {})) words.push([path, 'attributes', name, value === null ? 'delete' : 'value', value]);
      return Object.assign(await say(id, layer, words, more), { path });
    }
    /** Take the change of a version back, with a new one. @param {string} id @param {number} n @param {{message?: string}} [more] */
    async function undo(id, n, more = {}) {
      try { return await store.undo(id, n, Object.assign({ author: await author() }, more)); } catch (err) {
        if (err.code === 'version_conflict') throw Object.assign(wrong('undo', { n }, err.code), { conflicts: err.conflicts });
        throw err;
      }
    }
    const goBack = async (id, n, more = {}) => store.goBack(id, n, Object.assign({ author: await author() }, more));
    /** A change that somebody sent, taken in as it is. @param {string} id @param {string|Uint8Array} text @param {{message?: string}} [more] */
    const receive = (id, text, more) => store.addChange(id, text, more);
    /** The same change with a choice for each conflict, said by the one who chose. */
    const settle = async (id, text, conflicts, picks, more = {}) => store.settle(id, text, conflicts, picks, Object.assign({ author: await author() }, more));
    return { receive, settle, author, me, faultOf, say, set, withdraw, move, remove, add, undo, goBack };
  });
})();
