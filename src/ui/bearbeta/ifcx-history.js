// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The history of an IFC5 model (P-806, data/ifcx-store): in the inspector the versions, the latest first, and a version in a dialog with
 * what it changed or how it differs from another, and what can be done with it: take the change back, go back to it as a new version,
 * save it as a file, take its message away, and join the versions up to it. Only the last of these removes anything, and it is asked for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ifcx-history', ['ui/base', 'platform/files', 'ui/bearbeta/ifcx-words'], (base, files, words) => {
    const { h, t, i18n, replace } = base;
    /** The versions listed at first, and by each press of Visa fler; the most differences that are listed. */
    const STEP = 10; const MOST = 200;
    const store = () => D.ensure(['ifcx'], () => D.require('data/ifcx-store'));
    const short = (text) => (text.length > 80 ? text.slice(0, 80) + '…' : text);
    const inWords = (w) => (!w ? t('ifcxgraph.history.nothing') : w.size ? t('ifcxgraph.large', { size: i18n.formatBytes(w.size) }) : short(String(w.called || words.valueOf(w.value))));
    /** Who made a change: the one who sits here is you. @param {string} author @param {string} me */
    const byWhom = (author, me) => (author && author === me ? t('ifcxgraph.you') : author);
    /** @param {any} v a version @param {{from: number, me: string}} o the first that is there, and the one who makes the changes here */
    const line = (v, o) => (v.hidden ? t('ifcxgraph.history.unseen') : [v.layer_name || v.layer, i18n.formatDateTime(v.received_at),
      v.base === null ? (o.from > 1 && v.version === o.from ? t('ifcxgraph.history.joinedto', { n: v.version }) : t('ifcxgraph.history.file')) : byWhom(v.author, o.me)].filter(Boolean).join(' · '));

    /**
     * The section with the versions. @param {{versions: any[], shown: number, onOpen: (n: number) => void, onMore: () => void, onReceive: () => void, from: number, me: string, ui: any}} o versions as data/ifcx-store receipts
     */
    function section(o) {
      // Those that were joined into another can be neither shown nor taken back (G523).
      const list = o.versions.filter((v) => v.version >= o.from).reverse();
      return { id: 'history', title: t('ifcxgraph.history', { n: i18n.formatNumber(list.length ? list[0].version : 0) }), tip: t('ifcxgraph.history.tip'), content: [
        h('div', { class: 'dm-list', 'data-ifcx-history': String(list.length) }, list.slice(0, o.shown).map((v) => h('button', { type: 'button', class: 'dm-list-item', 'data-ifcx-version': String(v.version), onclick: () => o.onOpen(v.version) },
          h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: v.message ? `${v.version}: ${v.message}` : t('ifcxgraph.history.version', { n: v.version }) }), h('span', { class: 'dm-list-sub', text: line(v, o) }))))),
        h('div', { class: 'dm-row-wrap' }, o.ui.button({ label: t('ifcxgraph.receive'), icon: 'upload', size: 'sm', title: t('ifcxgraph.receive.tip'), 'data-ifcx-receive': '', onClick: o.onReceive }),
          o.ui.button({ label: t('ifcxgraph.archive.check'), icon: 'list-checks', size: 'sm', title: t('ifcxgraph.archive.check.tip'), 'data-ifcx-archive-check': '', onClick: () => checkArchive(o.ui) })),
        o.from > 1 ? h('p', { class: 'dm-help dm-small', text: t('ifcxgraph.history.joined', { n: o.from }) }) : null,
        list.length > o.shown ? h('div', { class: 'dm-row-wrap' }, o.ui.button({ title: t('tip.more'), label: t('dangling.more'), icon: 'chevron-down', size: 'sm', onClick: o.onMore })) : null] };
    }

    /** An archive chosen and tried, and what came of it in a dialog. @param {any} ui @param {File} [given] */
    async function checkArchive(ui, given) {
      const file = given || (await files.pick({ accept: '.zip' }))[0];
      if (!file) return;
      try {
        await store(); const got = await D.require('data/ifcx-archive').check(file); const s = got.signature;
        const all = got.faults.slice(0, MOST).map((f) => t('ifcxgraph.archive.fault.' + f.reason, { path: f.path || '', n: f.version || '' }));
        const body = h('div', { class: 'dm-stack-sm', 'data-ifcx-archive-result': got.ok ? 'ok' : 'faults' },
          h('p', { class: got.faults.length ? 'dm-error' : '', text: got.faults.length ? t('ifcxgraph.archive.faults', { n: got.faults.length }) : t('ifcxgraph.archive.ok', { n: got.version, m: got.versions }) }),
          all.length ? h('ul', { class: 'dm-stack-xs' }, all.map((text) => h('li', { text }))) : null,
          got.first > 1 ? h('p', { class: 'dm-help', text: t('ifcxgraph.history.joined', { n: got.first }) }) : null,
          h('p', { class: s.state === 'invalid' ? 'dm-error' : 'dm-help', text: t('ifcxgraph.archive.signature.' + s.state, { server: s.server || '', time: s.signedAt ? i18n.formatDateTime(s.signedAt) : '' }) }),
          h('p', { class: 'dm-help dm-small', text: t('ifcxgraph.archive.chain', { chain: got.chain }) }));
        await ui.dialog.open({ title: t('ifcxgraph.archive.title', { file: file.name }), body, actions: [{ label: t('common.close'), value: null }] });
      } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 }); }
    }

    /** The differences, an object at a time: what it was and what it is. @param {any[]} list */
    function differences(list) {
      if (!list.length) return h('p', { class: 'dm-help', 'data-ifcx-differences': '0', text: t('ifcxgraph.history.same') });
      const by = new Map();
      for (const x of list.slice(0, MOST)) { if (!by.has(x.path)) by.set(x.path, []); by.get(x.path).push(x); }
      return h('div', { class: 'dm-stack-sm', 'data-ifcx-differences': String(list.length) }, Array.from(by.values(), (rows) => {
        const kv = /** @type {any} */ (h('dm-kv', { class: 'dm-kv-lines' }));
        const names = rows.filter((x) => x.part === 'attributes').map((x) => x.name);
        kv.items = rows.map((x) => ({ tip: x.part === 'attributes' ? x.name : undefined, label: x.part === 'attributes' ? words.nameOf(x.name, names) : t(x.part === 'children' ? 'ifcxgraph.part' : 'ifcxgraph.history.inherits', { name: x.name }), value: `${inWords(x.was)} → ${inWords(x.is)}` }));
        return h('div', null, h('strong', { text: rows[0].node }), kv);
      }), list.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('ifcxgraph.against.more', { n: i18n.formatNumber(list.length - MOST) }) }) : null);
    }

    /**
     * A version in a dialog. @param {{ui: any, shell: any}} ctx @param {{id: string, name: string, n: number, onChanged?: (versions: number[]) => void}} o
     */
    async function open(ctx, o) {
      const { ui, shell } = ctx; const s = await store(); const edit = D.require('data/ifcx-edit');
      const meta = (await D.require('data/datasets').get(o.id)) || {}; const served = !!(meta.ifcx || {}).remote; const server = D.require('ui/bearbeta/ifcx-server');
      if (served) await server.listen(o.id);
      const versions = served ? server.written(o.id, await s.receipts(o.id)) : await s.receipts(o.id); const v = versions.find((x) => x.version === o.n); const from = await s.firstOf(o.id);
      if (!v) return;
      // What has not been sent to the model's server is not joined.
      const its = ((((await D.require('data/datasets').get(o.id)) || {}).ifcx || {}).remote || {}).synced; const shared = its ? its.version : Infinity;
      const last = versions[versions.length - 1].version; const whole = versions.filter((x) => x.version >= from);
      const say = (err) => ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 });
      const body = h('div', { class: 'dm-stack-sm', 'data-ifcx-version-dialog': String(o.n) });
      const seen = h('div'); let busy = false; let finish = (_v) => {};
      const against = /** @type {any} */ (h('dm-select', { label: t('ifcxgraph.history.against'), 'data-ifcx-against-version': '' }));
      const others = whole.filter((x) => x.version !== o.n).reverse();
      against.options = others.map((x) => ({ value: String(x.version), label: x.message ? `${x.version}: ${short(x.message)}` : t('ifcxgraph.history.version', { n: x.version }) }));
      const before = others.find((x) => x.version === o.n - 1) || others[0];
      let asked = 0;
      const compare = async () => {
        if (o.n < from || !others.length) return;
        const my = ++asked; const a = Number(against.value);
        replace(seen, h('dm-progress', { indeterminate: true, label: t('common.loading') }));
        // Always from the older to the newer.
        try { const got = await s.compare(o.id, Math.min(a, o.n), Math.max(a, o.n)); if (my === asked) replace(seen, differences(got)); } catch (err) { if (my === asked) replace(seen, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); }
      };
      if (before) against.value = String(before.version);
      against.addEventListener('change', compare);
      /** One of the actions; the dialog closes when it has changed the model. */
      const act = async (run, close) => {
        if (busy) return; busy = true;
        try { const said = await run(); if (said) { ui.toast.show(said, { kind: 'ok' }); shell.log(said, 'ok'); } if (close && said) finish(true); } catch (err) { say(err); } finally { busy = false; }
      };
      const fileName = (ext) => `${o.name}-version-${o.n}.${ext}`;
      const toIfc = async () => {
        const blob = await s.asFile(o.id, o.n);
        const reader = await D.ensure(['import'], () => D.require('engines/ifcx'));
        return reader.toIfc([{ name: fileName('ifcx'), bytes: new Uint8Array(await blob.arrayBuffer()) }], { name: fileName('ifc') });
      };
      const asArchive = async () => {
        let made = null; let why = '';
        try { made = await toIfc(); } catch (err) { why = String((err && err.message) || err); D.log('ifcx-history', err); }
        // Signed by the server where the version is shared; without its answer the archive is written unsigned, which its check tells.
        let signed = null;
        if ((((await D.require('data/datasets').get(o.id)) || {}).ifcx || {}).remote) try { signed = await D.ensure(['cde'], () => D.require('api/families/opencde-ifcx').signature(o.id, o.n)); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'info', timeout: 8000 }); }
        files.download(await D.require('data/ifcx-archive').write(o.id, o.n, { ifc: made && new Uint8Array(made.bytes), signature: signed }), fileName('zip'));
        return why ? t('ifcxgraph.archive.noifc', { file: fileName('zip'), why }) : t('ifcxgraph.history.saved', { file: fileName('zip') });
      };
      const asIfc = async () => {
        const made = await toIfc();
        files.download(await D.require('platform/turns').blob(made.bytes, 'application/x-step'), fileName('ifc'));
        return t('ifcxgraph.history.saved', { file: fileName('ifc') });
      };
      const button = (id, more) => ui.button(Object.assign({ size: 'sm', 'data-ifcx-version-act': id }, more));
      const there = o.n >= from;
      body.append(h('p', { class: 'dm-help', text: line(v, { from, me: await edit.me() }) }));
      if (v.message) body.append(h('div', { class: 'dm-row' }, h('p', { text: v.message }), button('message', { label: t('ifcxgraph.history.message.remove'), icon: 'x', variant: 'ghost', title: t('ifcxgraph.history.message.tip'), onClick: () => act(async () => { if (served) await D.ensure(['cde'], () => D.require('api/families/opencde-ifcx').setMessage(o.id, o.n, '')); else await s.setMessage(o.id, o.n, ''); return t('ifcxgraph.history.message.gone'); }, true) })));
      body.append(h('div', { class: 'dm-row-wrap' }, ...[
        v.base !== null && there ? button('undo', { label: t('ifcxgraph.history.undo'), icon: 'undo-2', title: t('ifcxgraph.history.undo.tip'), onClick: () => act(async () => { const got = await edit.undo(o.id, o.n); if (o.onChanged) o.onChanged([got.version]); return t('ifcxgraph.edit.undone', { n: o.n, now: got.version }); }, true) }) : null,
        there && o.n !== last ? button('back', { label: t('ifcxgraph.history.back'), icon: 'history', title: t('ifcxgraph.history.back.tip'), onClick: () => act(async () => { const got = await edit.goBack(o.id, o.n); if (o.onChanged) o.onChanged(got.map((x) => x.version)); return t('ifcxgraph.history.went', { n: o.n, now: got[got.length - 1].version }); }, true) }) : null,
        v.base !== null ? button('send', { label: t('ifcxgraph.history.send'), icon: 'download', title: t('ifcxgraph.history.send.tip'), onClick: () => act(async () => { const got = await s.changeFile(o.id, v.change); const file = `${o.name}-andring-${o.n}.json`; if (!got) return ''; files.download(await D.require('platform/turns').blob(got.bytes, 'application/json'), file); return t('ifcxgraph.history.saved', { file }); }) }) : null,
        there ? button('ifcx', { label: t('ifcxgraph.history.ifcx'), icon: 'download', title: t('ifcxgraph.history.ifcx.tip'), onClick: () => act(async () => { files.download(await s.asFile(o.id, o.n), fileName('ifcx')); return t('ifcxgraph.history.saved', { file: fileName('ifcx') }); }) }) : null,
        there ? button('ifc', { label: t('ifcxgraph.history.ifc'), icon: 'download', title: t('ifcxgraph.history.ifc.tip'), onClick: () => act(asIfc) }) : null,
        there ? button('archive', { label: t('ifcxgraph.archive'), icon: 'package', title: t('ifcxgraph.archive.tip'), onClick: () => act(asArchive) }) : null,
        there && o.n > Math.max(from, versions.filter((x) => x.base === null).length) && o.n <= shared ? button('join', { label: t('ifcxgraph.history.join'), icon: 'combine', title: t('ifcxgraph.history.join.tip'), onClick: () => act(async () => {
          if (!await ui.dialog.confirm(t('ifcxgraph.history.join.ask', { n: o.n }), { okLabel: t('ifcxgraph.history.join'), danger: true })) return '';
          await s.squash(o.id, o.n); return t('ifcxgraph.history.join.done', { n: o.n });
        }, true) }) : null,
      ].filter(Boolean)));
      if (there && others.length) { body.append(against, seen); compare(); }
      await ui.dialog.open({ title: t('ifcxgraph.history.version', { n: o.n }), size: 'lg', body: (done) => { finish = done; return body; }, actions: [{ label: t('common.close'), value: null }] });
    }
    return { STEP, section, open, differences, checkArchive };
  });
})();
