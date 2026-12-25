// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Taking in a change that somebody else made of an IFC5 model (P-808): a JSON file with only what is changed, tried by the rules a server
 * has (data/ifcx-store). What does not meet goes together at once. Where both have changed the same thing every such thing is shown with
 * what the version they began from said, what the model says and what the change says, and nothing is chosen for the person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ifcx-receive', ['ui/base', 'platform/files', 'ui/bearbeta/ifcx-words'], (base, files, words) => {
    const { h, t, i18n } = base;
    const parts = () => D.ensure(['ifcx'], () => ({ store: D.require('data/ifcx-store'), edit: D.require('data/ifcx-edit') }));
    const short = (text) => (text.length > 80 ? text.slice(0, 80) + '…' : text);

    /**
     * Where the layer itself said nothing of what both have changed, what held then came from another layer (G524): the word of the
     * strongest of the others, with its layer's name, goes along as `under`.
     * @param {string} id @param {string} layer the layer both have changed @param {any[]} conflicts @param {number} [base] the version both started from
     */
    async function withUnder(id, layer, conflicts, base = Infinity) {
      const { store } = await parts(); const layers = await store.layers(id); const nameOf = new Map(layers.map((l) => [l.nr, l]));
      for (const c of conflicts) {
        if (c.reason === 'parent' || c.reason === 'tree' || !c.base || !(c.base.missing || c.base.withdrawn)) continue;
        const said = (await store.opinions(id, c.path)).filter((x) => x.part === c.part && x.name === c.name && !x.off && x.change <= base && nameOf.get(x.layer).id !== layer);
        // Each layer's last word, and of those that say something the strongest.
        const held = said.filter((x) => said.filter((y) => y.layer === x.layer).pop() === x && x.kind !== 'none').pop();
        if (held && held.kind === 'value') c.under = Object.assign(held.size ? { sha256: '-', size: held.size } : { value: held.value }, { layer: nameOf.get(held.layer).name });
      }
      return conflicts;
    }

    /**
     * The conflicts with a choice for each. @param {{ui: any}} ctx @param {any[]} conflicts @param {Map<string, string>} names of the nodes by id
     * @returns {Promise<Array<'model'|'change'>|null>} null when the person closes it
     */
    async function choose(ctx, conflicts, names) {
      const { ui } = ctx;
      const name = (path) => names.get(path) || path;
      const word = (x, part) => (x.value !== undefined ? short(part === 'attributes' ? words.valueOf(x.value) : name(x.value))
        : x.deleted ? t('ifcxgraph.word.delete') : x.withdrawn ? t('ifcxgraph.word.none') : x.sha256 ? t('ifcxgraph.large', { size: i18n.formatBytes(x.size) }) : t('ifcxgraph.history.nothing'));
      const items = conflicts.map((c, i) => {
        const place = c.reason === 'parent' || c.reason === 'tree';
        const el = /** @type {any} */ (h('dm-select', { label: place ? t('ifcxgraph.receive.place', { name: name(c.path) }) : `${name(c.path)}: ${c.part === 'attributes' ? words.nameOf(c.name, conflicts.map((x) => x.name)) : t(c.part === 'children' ? 'ifcxgraph.part' : 'ifcxgraph.history.inherits', { name: c.name })}`, 'data-ifcx-conflict': String(i) }));
        el.options = [{ value: '', label: t('ifcxgraph.receive.choose') }, { value: 'model', label: t('ifcxgraph.receive.model', { value: word(c.theirs, place ? 'children' : c.part), n: c.version || '–' }) }]
          .concat(c.reason === 'tree' ? [] : [{ value: 'change', label: t('ifcxgraph.receive.change', { value: word(c.ours, place ? 'children' : c.part) }) }]);
        el.value = '';
        return { el, node: h('div', null, el, h('p', { class: 'dm-help dm-small', text: c.reason === 'tree' ? t('ifcxgraph.receive.ring') : c.under ? t('ifcxgraph.receive.was.layer', { value: word(c.under, c.part), layer: c.under.layer }) : t('ifcxgraph.receive.was', { value: word(c.base, place ? 'children' : c.part) }) })) };
      });
      const every = (side) => { items.forEach((x, i) => { x.el.value = conflicts[i].reason === 'tree' ? 'model' : side; }); };
      const left = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: '' });
      const body = h('div', { class: 'dm-stack-sm', 'data-ifcx-conflicts': String(conflicts.length) }, h('p', { class: 'dm-help', text: t('ifcxgraph.receive.help') }),
        conflicts.length > 1 ? h('div', { class: 'dm-row-wrap' }, ui.button({ title: t('tip.ifcx.model'), label: t('ifcxgraph.receive.all.model'), size: 'sm', 'data-ifcx-all': 'model', onClick: () => every('model') }), ui.button({ title: t('tip.ifcx.change'), label: t('ifcxgraph.receive.all.change'), size: 'sm', 'data-ifcx-all': 'change', onClick: () => every('change') })) : null,
        items.map((x) => x.node), left);
      const ok = await ui.dialog.open({ title: conflicts.length === 1 ? t('ifcxgraph.receive.title.one') : t('ifcxgraph.receive.title', { n: i18n.formatNumber(conflicts.length) }), size: 'lg', body, actions: [{ label: t('common.cancel'), value: null },
        { label: t('ifcxgraph.receive.apply'), variant: 'primary', value: true, check: () => {
          const first = items.find((x) => !x.el.value);
          if (!first) return true;
          left.hidden = false; left.textContent = t('ifcxgraph.receive.left', { n: i18n.formatNumber(items.filter((x) => !x.el.value).length) });
          const inner = first.el.querySelector('select'); if (inner) inner.focus();
          return false;
        } }] });
      return ok ? items.map((x) => x.el.value) : null;
    }

    /**
     * Take in a change, asked for as a file unless it is given. @param {{ui: any, shell: any}} ctx @param {string} id @param {File} [given]
     * @returns {Promise<any>} the receipt; null when nothing was taken in
     */
    async function take(ctx, id, given) {
      const { ui, shell } = ctx; const { store, edit } = await parts();
      const file = given || (await files.pick({ accept: '.json,application/json' }))[0];
      if (!file) return null;
      const tell = (text, kind = 'ok') => { ui.toast.show(text, { kind, timeout: 8000 }); shell.log(text, kind === 'ok' ? 'ok' : 'info'); };
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        const got = await edit.receive(id, bytes);
        tell(got.repeated ? t('ifcxgraph.receive.had', { n: got.version }) : t(got.merged ? 'ifcxgraph.receive.merged' : 'ifcxgraph.receive.done', { n: got.version }), got.repeated ? 'info' : 'ok');
        return got.repeated ? null : got;
      } catch (err) {
        if (err.code !== 'version_conflict') throw err;
        const ids = err.conflicts.flatMap((c) => [c.path].concat(c.part === 'attributes' ? [] : [c.base, c.theirs, c.ours].map((x) => x.value).filter((v) => typeof v === 'string')));
        const doc = JSON.parse(new TextDecoder().decode(bytes));
        const picks = await choose(ctx, await withUnder(id, doc.layer, err.conflicts, doc.base.version), await store.names(id, ids));
        if (!picks) { tell(t('ifcxgraph.receive.not'), 'info'); return null; }
        const got = await edit.settle(id, new TextDecoder().decode(bytes), err.conflicts, picks);
        tell(got ? t('ifcxgraph.receive.merged', { n: got.version }) : t('ifcxgraph.receive.nothing'), got ? 'ok' : 'info');
        return got;
      }
    }
    return { take, choose, withUnder };
  });
})();
