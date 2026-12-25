// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC file taken in as a part of a coordination model or as a model of its own (P-89, B-177): Inhämta's choice of the model of the
 * workspace that the new one is shown with, and the link made when the import is done (data/model-links), so that the two are drawn,
 * filtered and checked for clashes together. The file stays a dataset of its own and its owner's; the link can be taken off in Filer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/model-part', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t } = base;
    /** The models a file can be a part of: the workspace's IFC models. @param {any[]} all */
    const hosts = (all) => (all || []).filter((d) => d && d.kind === 'model' && !d.trashed && /^IFC/i.test(String((d.model && d.model.schema) || '')));
    /** The choice, null without a model to be part of; `choice.part` holds the model's id. @param {{choice: any, datasets: any[]}} o */
    function field(o) {
      const list = hosts(o.datasets);
      if (!list.length) return null;
      return basic.select(t('intake.part'), [{ value: '', label: t('intake.part.own') }].concat(list.map((d) => ({ value: d.id, label: t('intake.part.of', { name: d.name }) }))),
        list.some((d) => d.id === o.choice.part) ? o.choice.part : '', (v) => { o.choice.part = v; }, { title: t('intake.part.tip'), 'data-intake-part': '' });
    }
    /**
     * Links a model taken in to the one chosen. The import has succeeded whatever comes of it.
     * @param {any} meta the dataset taken in @param {string|undefined} part the model's id @param {any[]} datasets the workspace's
     * @returns {Promise<{id: string, name: string, text: string, kind: 'ok'|'warn'}|null>} null with nothing to link
     */
    async function join(meta, part, datasets) {
      const host = part ? hosts(datasets).find((d) => d.id === part) : null;
      if (!host || !meta || meta.kind !== 'model' || meta.id === host.id) return null;
      const said = (kind, key, more) => ({ id: host.id, name: host.name, kind, text: t(key, Object.assign({ name: meta.name, host: host.name }, more)) });
      try {
        const links = await D.ensure(['draw'], () => D.require('data/model-links'));
        const now = await links.read(host.id);
        if (now.length >= links.MOST) return said('warn', 'intake.part.full', { n: links.MOST });
        await links.write(host.id, now.concat([meta.id]));
        return said('ok', 'intake.part.done');
      } catch (err) { return said('warn', 'intake.part.failed', { message: String((err && err.message) || err) }); }
    }
    /** The result's line with the way to the model it is a part of. @param {any} joined @param {(id: string) => void} open */
    const result = (joined, open) => (joined ? h('div', { class: 'dm-row-wrap', 'data-intake-joined': joined.id }, h('p', { class: joined.kind === 'warn' ? 'dm-warn dm-small' : 'dm-help dm-small', text: joined.text }),
      basic.button({ label: t('intake.part.open', { name: joined.name }), icon: 'box', size: 'sm', title: t('intake.part.open.tip'), 'data-intake-open': '', onClick: () => open(joined.id) })) : null);
    return { hosts, field, join, result };
  });
})();
