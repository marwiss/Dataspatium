// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Writing to a pinned OpenCDE server from Hantera's tree (PLAN 24 step 4, F178 b, F184 b): a dataset dropped on a project or on
 * one of its folders goes up, and a container's row offers what its `actions` allow. Everything that leaves goes through the
 * review (ui/share/cde-send fileOf, ui/share/review); the dataset itself is never changed, only its `source.cde` follows the
 * version it became.
 *
 * A server that announces information containers with `create` gets a new container in WIP at the folder's path, with the title,
 * the identifier's fields from the project's template and the version's message, and the file goes up in the Documents API's
 * parts with the person's own token. Each change of a container goes under If-Match with the ETag just read, so that a change
 * someone else made in between is refused (412) and the row is read again. Without containers the Documents API 1.0 is used:
 * the server's own page asks for the title and the project, and a dataset fetched from a document goes back as its next version.
 *
 *   serverSend.create(ctx)  -> { send(target, ids), menu(node), edit, newVersion, move }   lent to the tree as hooks.write
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-send', ['ui/base', 'data/datasets', 'data/kinds', 'platform/storage/places', 'api/connectors'], (base, datasets, kinds, places, connectors) => {
    const { h, t } = base;
    /** The family and the sending, loaded with their groups the first time something is written. */
    const family = () => D.ensure(['families', 'dela'], () => ({ opencde: D.require('api/families/opencde'), cdeSend: D.require('ui/share/cde-send') }));

    /**
     * What a row of a server stands for: the place, the project and the folder's path ('/' at the project), or the container.
     * @param {any} node
     */
    function whereOf(node) {
      const id = String(node.id || '');
      const parts = id.slice(2).split('|');
      const pl = places.get(parts[0]);
      if (!pl || parts[1] !== 'p') return null;
      const project = parts[2];
      const folderAt = parts.indexOf('f');
      const path = folderAt > 0 ? parts.slice(folderAt + 1).join('|') : '/';
      const projectRow = 's:' + parts.slice(0, 3).join('|');
      return { pl, project, path: path || '/', projectRow, doc: parts[3] === 'd' ? parts.slice(4).join('|') : '' };
    }

    /** @param {any} ctx */
    function create(ctx) {
      const { ui, services, store } = ctx;
      const toast = (text, kind) => ui.toast.show(text, { kind: kind || 'ok', timeout: 8000 });
      const fail = (err) => {
        const status = err && err.status;
        const text = status === 412 ? t('cde.container.stale') : status === 409 ? t('cde.container.conflict') : status === 403 ? t('cde.container.forbidden') : String((err && err.message) || err);
        toast(text, 'error');
        D.log('server-send', err);
      };
      const datasetOf = (id) => store.get().datasets.find((d) => d.id === id) || null;
      let reload = (_id) => {};

      /** The person's choice of what goes up: an export in a format, or the original file; null when cancelled. */
      function choiceFields(d) {
        const profile = kinds.of(d);
        const formats = services.exporter.formatsFor(d).filter((f) => !f.places && !f.kind);
        const what = /** @type {any} */ (h('dm-select', { label: t('dela.share.what'), 'data-server-what': '' }));
        what.options = [{ value: 'dataset', label: t('cde.send.what.export', { name: d.name }) }].concat(profile.files ? [{ value: 'original', label: t('cde.send.what.original') }] : []);
        what.value = profile.files && profile.wholeFormat === 'ifc' ? 'original' : 'dataset';
        const format = /** @type {any} */ (h('dm-select', { label: t('dela.share.format'), 'data-server-format': '' }));
        format.options = formats.map((f) => ({ value: f.id, label: t(f.key) }));
        // A table goes as CSV unless the person chooses otherwise; other kinds take their first format.
        format.value = (formats.find((f) => f.id === 'csv') || formats[0] || { id: '' }).id;
        return { els: [what, format], value: () => ({ what: what.value === 'original' ? 'original' : 'dataset', format: format.value }) };
      }

      /** The identifier's fields of the project's template as inputs, filled with `values`. */
      function fieldInputs(template, values) {
        const fields = template && template.identifier && Array.isArray(template.identifier.fields) ? template.identifier.fields : [];
        const els = fields.map((f) => {
          if (Array.isArray(f.codes)) {
            const sel = /** @type {any} */ (h('dm-select', { label: f.title || f.name, 'data-server-field': f.name }));
            sel.options = [{ value: '', label: t('cde.container.field.none') }].concat(f.codes.map((c) => ({ value: String(c.code), label: c.title ? `${c.code} – ${c.title}` : String(c.code) })));
            sel.value = values[f.name] || '';
            return sel;
          }
          const input = /** @type {any} */ (h('dm-input', { label: f.title || f.name, 'data-server-field': f.name, placeholder: f.digits ? '0'.repeat(Number(f.digits) || 1) : '' }));
          input.value = values[f.name] || '';
          return input;
        });
        const value = () => {
          const out = {};
          for (const el of els) { const v = String(el.value || '').trim(); if (v) out[el.getAttribute('data-server-field')] = v; }
          return out;
        };
        return { els, value };
      }

      const input = (label, value, attr) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attr))); el.value = value || ''; return el; };

      /**
       * Send datasets dropped on a server's project or folder.
       * @param {any} target @param {string[]} ids
       */
      async function send(target, ids) {
        const at = whereOf(target);
        if (!at) return;
        const { opencde, cdeSend } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        if (!connector) { toast(t('places.server.gone'), 'error'); return; }
        if (!opencde.signedIn(connector)) { toast(t('places.server.signin.first'), 'error'); return; }
        const c = await opencde.containersOf(connector);
        for (const id of ids) {
          const d = datasetOf(id);
          if (!d) continue;
          try {
            if (c && c.parts.includes('create')) await sendContainer(opencde, cdeSend, connector, at, d);
            else await sendDocument(opencde, cdeSend, connector, at, d);
          } catch (err) { if (!(err && err.name === 'AbortError')) fail(err); }
        }
        reload(at.projectRow);
      }

      /** A new container in WIP at the folder's path, with its first version. */
      async function sendContainer(opencde, cdeSend, connector, at, d) {
        const tpl = await opencde.containerTemplate(connector, at.project).catch(() => null);
        const title = input(t('cde.container.title'), d.name, { 'data-server-title': '' });
        const path = input(t('cde.container.path'), at.path, { 'data-server-path': '' });
        const message = input(t('cde.container.message'), '', { 'data-server-message': '' });
        const choice = choiceFields(d);
        const fields = fieldInputs(tpl && tpl.data, {});
        const ok = await ui.dialog.open({
          title: t('cde.container.new.title', { name: d.name }), help: 'anvandarguide#servern-i-hantera',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'create' }, h('p', { class: 'dm-help', text: t('cde.container.new.hint', { server: connector.name }) }), title, path, fields.els, choice.els, message),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.container.new.send'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        const file = await cdeSend.fileOf(ctx, d, choice.value());
        if (!file) return;
        const body = { title: String(title.value || '').trim() || d.name, path: String(path.value || '').trim() || '/' };
        const f = fields.value();
        if (Object.keys(f).length) body.fields = f;
        if (String(message.value || '').trim()) body.message = String(message.value).trim();
        const made = await opencde.createContainer(connector, at.project, body, file);
        const cont = made.container || {};
        const version = made.version || {};
        await follow(opencde, connector, at, d, { documentId: String(cont.document_id || version.document_id || ''), versionIndex: Number(version.version_index) || 1 });
        toast(t('cde.container.new.done', { name: cont.information_id || body.title, server: connector.name }));
      }

      /** Without containers: the Documents API's own page asks for the project and the title. */
      async function sendDocument(opencde, cdeSend, connector, at, d) {
        const choice = choiceFields(d);
        const ok = await ui.dialog.open({
          title: t('cde.container.new.title', { name: d.name }), help: 'anvandarguide#servern-i-hantera',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'document' }, h('p', { class: 'dm-help', text: t('cde.container.document.hint', { server: connector.name }) }), choice.els),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.container.new.send'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        const file = await cdeSend.fileOf(ctx, d, choice.value());
        if (!file) return;
        const version = await opencde.uploadDocument(connector, file, {});
        if (!version) { toast(t('cde.send.cancelled'), 'info'); return; }
        await follow(opencde, connector, at, d, { documentId: String(version.document_id || ''), versionIndex: Number(version.version_index) || 1 });
        toast(t('cde.send.done.document', { name: version.title || file.name, version: String(version.version_number || version.version_index) }));
      }

      /**
       * The dataset that went up points at the version it became (the row is then marked, and the next version builds on it), and
       * the sending is part of its history. A dataset from elsewhere keeps its own source and gets `cde` beside it.
       */
      async function follow(opencde, connector, at, d, v) {
        if (!v.documentId) return;
        const project = (await opencde.projects(connector).catch(() => [])).find((p) => p.project_id === at.project) || { project_id: at.project, name: '' };
        const cde = { connectorId: connector.id, connectorName: connector.name, host: opencde.hostOf(connector.baseUrl), projectId: at.project, projectName: project.name || '', kind: 'document', reference: `/documents/1.0/documents/${encodeURIComponent(v.documentId)}/versions/${encodeURIComponent(String(v.versionIndex))}/download`, documentId: v.documentId, versionIndex: v.versionIndex, ifcProject: null, fetchedAt: new Date().toISOString() };
        const meta = await datasets.ensureOpen(d.id);
        await datasets.updateMeta(d.id, { source: Object.assign({}, d.source || { kind: 'local' }, { cde }) });
        try { await datasets.appendLog(meta, 'shared', { name: t('cde.send.log', { host: opencde.hostOf(connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('server-send', err); }
      }

      /** What a container's row offers, from its `actions` and the parts the server has built. @param {any} node */
      function menu(node) {
        const at = whereOf(node);
        const info = node.data || {};
        if (!at || !at.doc || !info.connectorId) return [];
        const actions = Array.isArray(info.actions) ? info.actions : null;
        const may = (a) => !actions || actions.includes(a);
        const items = [];
        const local = info.datasetId ? datasetOf(info.datasetId) : null;
        if (local && (info.container ? may('upload') : true)) items.push({ id: 'server-version', label: t('cde.container.version'), icon: 'upload', onSelect: () => newVersion(node) });
        if (info.container && actions) {
          if (may('update')) items.push({ id: 'server-edit', label: t('cde.container.edit'), icon: 'pencil', onSelect: () => edit(node) });
          if (may('share')) items.push({ id: 'server-share', label: t('cde.container.share'), icon: 'share-2', onSelect: () => move(node, 'shared') });
          if (may('publish')) items.push({ id: 'server-publish', label: t('cde.container.publish'), icon: 'circle-check', onSelect: () => move(node, 'published') });
          if (may('revise')) items.push({ id: 'server-revise', label: t('cde.container.revise'), icon: 'rotate-ccw', onSelect: () => move(node, 'wip') });
        }
        return items;
      }

      /** Change a container's title, path and identifier fields under If-Match. */
      async function edit(node) {
        const at = whereOf(node);
        const { opencde } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        try {
          const [one, tpl] = await Promise.all([opencde.container(connector, at.project, at.doc), opencde.containerTemplate(connector, at.project).catch(() => null)]);
          const c = one.data || {};
          const title = input(t('cde.container.title'), c.title || '', { 'data-server-title': '' });
          const path = input(t('cde.container.path'), c.path || '/', { 'data-server-path': '' });
          const description = input(t('cde.container.description'), c.description || '', { 'data-server-description': '', rows: '3' });
          const fields = fieldInputs(tpl && tpl.data, c.fields || {});
          const ok = await ui.dialog.open({
            title: t('cde.container.edit.title', { name: c.information_id || c.title || at.doc }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'edit' }, title, path, description, fields.els),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return;
          const changes = {};
          const next = { title: String(title.value || '').trim(), path: String(path.value || '').trim() || '/', description: String(description.value || '') };
          for (const k of Object.keys(next)) if (next[k] !== (c[k] || (k === 'path' ? '/' : ''))) changes[k] = next[k];
          const f = fields.value();
          if (JSON.stringify(f) !== JSON.stringify(c.fields || {})) changes.fields = f;
          if (!Object.keys(changes).length) return;
          await opencde.updateContainer(connector, at.project, at.doc, changes, one.etag);
          toast(t('cde.container.edit.done', { name: next.title || at.doc }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      /** Ask for a revision's move, with a reason that goes in the journal. */
      async function move(node, to) {
        const at = whereOf(node);
        const { opencde } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        const reason = input(t('cde.container.reason'), '', { 'data-server-reason': '', rows: '2' });
        const ok = await ui.dialog.open({
          title: t('cde.container.move.' + to, { name: node.label }), help: 'anvandarguide#servern-i-hantera',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'move' }, h('p', { class: 'dm-help', text: t('cde.container.move.' + to + '.hint') }), reason),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.container.move.go'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        try {
          const done = await opencde.transitionContainer(connector, at.project, at.doc, to, { reason: String(reason.value || '').trim() });
          const rev = done && done.data && done.data.revision;
          toast(t('cde.container.move.done', { name: node.label, code: rev && rev.code ? rev.code : '', state: t('places.server.state.' + to) }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      /** The dataset fetched from a container or document goes back as its next version, built on the version it came from. */
      async function newVersion(node) {
        const at = whereOf(node);
        const info = node.data || {};
        const d = info.datasetId ? datasetOf(info.datasetId) : null;
        if (!at || !d) return;
        const { opencde, cdeSend } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        const choice = choiceFields(d);
        const message = input(t('cde.container.message'), '', { 'data-server-message': '' });
        const ok = await ui.dialog.open({
          title: t('cde.container.version.title', { name: node.label }), help: 'anvandarguide#servern-i-hantera',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'version' }, h('p', { class: 'dm-help', text: t('cde.container.version.hint', { name: d.name, n: String((d.source && d.source.cde && d.source.cde.versionIndex) || '?') }) }), choice.els, message),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.container.new.send'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        try {
          const file = await cdeSend.fileOf(ctx, d, choice.value());
          if (!file) return;
          const base = d.source && d.source.cde && d.source.cde.documentId === at.doc ? d.source.cde.versionIndex : undefined;
          const words = String(message.value || '').trim();
          const version = info.container
            ? await opencde.containerVersion(connector, at.project, at.doc, file, { baseVersionIndex: base, message: words })
            : await opencde.uploadDocument(connector, file, { documentId: at.doc, baseVersionIndex: base, message: words });
          if (!version) { toast(t('cde.send.cancelled'), 'info'); return; }
          await follow(opencde, connector, at, d, { documentId: at.doc, versionIndex: Number(version.version_index) || 1 });
          toast(t('cde.send.done.document', { name: version.title || file.name, version: String(version.version_number || version.version_index) }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      return { send, menu, edit, move, newVersion, setReload: (fn) => { reload = fn; } };
    }

    return { create, whereOf };
  });
})();
