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
  D.define('ui/datasets/server-send', ['ui/base', 'data/datasets', 'data/kinds', 'platform/storage/places', 'api/connectors', 'data/cde-lists'], (base, datasets, kinds, places, connectors, cdeLists) => {
    const { h, t } = base;
    /** The family and the sending, loaded with their groups the first time something is written. */
    const family = () => D.ensure(['families', 'dela'], () => ({ opencde: D.require('api/families/opencde'), cdeSend: D.require('ui/share/cde-send') }));

    /**
     * What a row of a server stands for: the place, the project and the folder's path ('/' at the project), the container, and
     * on the rows of information models the model (`models` on all of them, `model` on a model and its members).
     * @param {any} node
     */
    function whereOf(node) {
      const id = String(node.id || '');
      const parts = id.slice(2).split('|');
      const pl = places.get(parts[0]);
      if (!pl) return null;
      // An organisation's row or one of its OIR and AIR (Dataregium's d3).
      if (parts[1] === 'o') return { pl, org: parts[2] || '', orgRow: 's:' + parts.slice(0, 3).join('|'), owner: { organisation: parts[2] || '' }, reqs: !!parts[2], requirement: parts.slice(3).join('|'), project: '', path: '/', projectRow: '', doc: '', models: false, model: '' };
      if (parts[1] !== 'p') return null;
      const project = parts[2];
      const folderAt = parts.indexOf('f');
      const path = folderAt > 0 ? parts.slice(folderAt + 1).join('|') : '/';
      const projectRow = 's:' + parts.slice(0, 3).join('|');
      const inModel = parts[3] === 'm';
      const doc = parts[3] === 'd' ? parts.slice(4).join('|') : inModel && parts[5] === 'd' ? parts.slice(6).join('|') : '';
      const inReqs = parts[3] === 'r';
      return { pl, project, owner: project, path: path || '/', projectRow, doc, models: inModel, model: inModel ? parts[4] || '' : '', reqs: inReqs, requirement: inReqs ? parts.slice(4).join('|') : '', org: '', orgRow: '' };
    }

    /** @param {any} ctx */
    function create(ctx) {
      const { ui, services, store } = ctx;
      const toast = (text, kind) => ui.toast.show(text, { kind: kind || 'ok', timeout: 8000 });
      const fail = (err) => {
        const status = err && err.status;
        // Someone else's lock (423) already says who and until when in the error's text.
        const text = status === 423 ? String((err && err.message) || err) : status === 412 ? t('cde.container.stale') : status === 409 && err.field === 'name' ? t('cde.model.taken') : status === 409 && err.field === 'code' ? t('cde.req.taken') : status === 400 && (err.field === 'asset_id' || err.field === 'check') ? t('cde.req.field.' + err.field) : status === 409 ? t('cde.container.conflict') : status === 403 ? t('cde.container.forbidden') : String((err && err.message) || err);
        toast(text, 'error');
        D.log('server-send', err);
      };
      const datasetOf = (id) => store.get().datasets.find((d) => d.id === id) || null;
      let reloadRow = (_id) => {};
      const reload = (id) => { if (id) reloadRow(id); };

      /**
       * The person's choice of what goes up: the original file, or an export in a format. Each dataset is offered in its own format
       * (io/export ownChoice): a model, a raster, an IDS file, documents and pictures as their own files, and a dataset read from a
       * file as an export in that file's format where the app writes it (an Excel workbook as XLSX, a GeoJSON as GeoJSON). The format
       * is asked only for an export; the formats for places are offered only when the dataset has geometry.
       */
      async function choiceFields(d, preset) {
        const exporter = services.exporter;
        const geometry = await exporter.geometrySource(d.id).then((x) => !!x, () => false);
        const facts = { geometry };
        const formats = exporter.sendFormats(d, facts);
        const original = exporter.originalFormat(d, facts);
        const own = exporter.ownChoice(d, facts);
        const what = /** @type {any} */ (h('dm-select', { label: t('dela.share.what'), 'data-server-what': '' }));
        what.options = [{ value: 'dataset', label: t('cde.send.what.export', { name: d.name }) }].concat(original ? [{ value: 'original', label: t('cde.send.what.original') }] : []);
        what.value = own.what === 'original' && original ? 'original' : 'dataset';
        const format = /** @type {any} */ (h('dm-select', { label: t('dela.share.format'), 'data-server-format': '' }));
        format.options = formats.map((f) => ({ value: f.id, label: t(f.key) }));
        format.value = own.what === 'dataset' && formats.some((f) => f.id === own.format) ? own.format : (formats.find((f) => f.id === 'csv') || formats[0] || { id: '' }).id;
        // A format asked for by the caller (the control plan's *Skicka med modellen*), when the dataset can go in it.
        if (preset && formats.some((f) => f.id === preset)) { what.value = 'dataset'; format.value = preset; }
        const shown = () => { format.hidden = what.value === 'original'; };
        what.addEventListener('change', shown);
        shown();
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
        const choice = await choiceFields(d);
        const fields = fieldInputs(tpl && tpl.data, {});
        const ok = await ui.dialog.open({
          title: t('cde.container.new.title', { name: d.name }), help: 'anvandarguide#servern-i-hantera',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'create' }, h('p', { class: 'dm-help', text: t('cde.container.new.hint', { server: connector.name }) }), title, path, fields.els, choice.els, message),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.container.new.send'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        const file = await cdeSend.fileOf(ctx, d, choice.value());
        if (!file) return;
        planNote(await cdeSend.planTopicFor(connector, at.project, d, file));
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

      /** What making the plan's own topic said, when it went wrong: the version goes unsigned (F268 a). @param {any} r */
      function planNote(r) { if (r && r.error) toast(t('controlplan.signature.notopic', { reason: r.error }), 'info'); }

      /** Without containers: the Documents API's own page asks for the project and the title. */
      async function sendDocument(opencde, cdeSend, connector, at, d) {
        const choice = await choiceFields(d);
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
        if (!at || !info.connectorId) return [];
        if (at.models) return modelMenu(node, at, info);
        if (at.reqs) return requirementMenu(node, at, info);
        // A project's row: its closing and handover to operation, where the server has it (Dataregium's 10 e, K17).
        // and the search among its containers (Dataregium's ADR 0035).
        if (!at.doc && info.project && node.id === at.projectRow) {
          const has = (p) => Array.isArray(info.parts) && info.parts.includes(p);
          return [has('search') ? { id: 'server-search', label: t('cde.search'), icon: 'search', onSelect: () => search(node) } : null,
            has('list') ? { id: 'server-teams', label: t('cde.teams'), icon: 'table', onSelect: () => teamList(node) } : null,
            has('handover') ? { id: 'server-handover', label: t('cde.handover'), icon: 'archive', onSelect: () => projectHandover(node) } : null].filter(Boolean);
        }
        if (!at.doc) return [];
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
        // The lock (ADR 0035): taken or renewed by one who may write, released by its holder or a project's manager.
        if (info.container && actions && Array.isArray(info.parts) && info.parts.includes('lock')) {
          if (actions.includes('lock')) items.push({ id: 'server-lock', label: t(info.lock && info.lock.mine ? 'cde.lock.renew' : 'cde.lock.take'), icon: 'lock', onSelect: () => lock(node) });
          if (actions.includes('unlock') && info.lock) items.push({ id: 'server-unlock', label: t('cde.lock.release'), icon: 'key-round', onSelect: () => unlock(node) });
        }
        if (info.container && Array.isArray(info.parts) && (info.parts.includes('journal') || info.parts.includes('revisions'))) items.push({ id: 'server-journal', label: t('cde.container.journal'), icon: 'history', onSelect: () => journal(node) });
        if (info.container && Array.isArray(info.parts) && info.parts.includes('requirements')) items.push({ id: 'server-requirements', label: t('cde.req.container'), icon: 'list-checks', onSelect: () => containerRequirements(node) });
        // The decision on the latest revision (L4): read by anyone in the project, recorded by its manager when the revision is shared
        // or published.
        if (info.container && Array.isArray(info.parts) && info.parts.includes('decision') && (info.state === 'shared' || info.state === 'published')) items.push({ id: 'server-decision', label: t('cde.decision'), icon: 'square-check', onSelect: () => decision(node) });
        return items;
      }

      /**
       * The decision on a container's latest revision (L4, SA-388): when there is one, what it says and whether the server signed it;
       * else the form, sent under the container's If-Match. One per revision: a 409 says someone recorded it first.
       * @param {any} node the container's row
       */
      async function decision(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const got = await c.opencde.container(c.connector, at.project, at.doc);
          const rev = (got.data && got.data.revision) || {};
          const revId = rev.revision_id || rev.number;
          if (!revId) { toast(t('cde.decision.norevision'), 'error'); return; }
          const which = [rev.code, rev.status].filter(Boolean).join(' ') || 'r' + String(rev.number || revId);
          const had = await c.opencde.revisionDecision(c.connector, at.project, at.doc, revId);
          if (had) {
            const facts = [t('cde.decision.facts', { outcome: t('cde.decision.outcome.' + had.outcome), case: String(had.case_number || ''), date: String(had.decided_on || ''), authority: String(had.authority || '') }),
              had.decided_by || had.recorded_at ? t('cde.decision.recorded', { who: String(had.decided_by || '?'), when: had.recorded_at ? base.i18n.formatDateTime(had.recorded_at) : '' }) : '',
              had.note ? String(had.note) : '', t(had.signature ? 'cde.decision.signed' : 'cde.decision.unsigned')].filter(Boolean);
            await ui.dialog.open({ title: t('cde.decision.title', { name: node.label, revision: which }), help: 'anvandarguide#servern-i-hantera',
              body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'decision', 'data-server-decision': String(had.outcome || '') }, ...facts.map((x) => h('p', { text: x }))),
              actions: [{ label: t('common.close'), value: false, primary: true }] });
            return;
          }
          const caseNumber = input(t('cde.decision.case'), '', { 'data-server-decision-case': '', maxlength: '100' });
          const outcome = select(t('cde.decision.outcome'), c.opencde.DECISION_OUTCOMES.map((o) => ({ value: o, label: t('cde.decision.outcome.' + o) })), 'granted', { 'data-server-decision-outcome': '' });
          const date = input(t('cde.decision.date'), new Date().toISOString().slice(0, 10), { type: 'date', 'data-server-decision-date': '' });
          const authority = input(t('cde.decision.authority'), '', { 'data-server-decision-authority': '', maxlength: '200' });
          const note = input(t('cde.decision.note'), '', { rows: '3', 'data-server-decision-note': '' });
          const ok = await ui.dialog.open({
            title: t('cde.decision.title', { name: node.label, revision: which }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'decision' }, h('p', { class: 'dm-help', text: t('cde.decision.hint') }), caseNumber, outcome, date, authority, note),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.decision.go'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return;
          await c.opencde.recordDecision(c.connector, at.project, at.doc, revId, { case_number: caseNumber.value, outcome: outcome.value, decided_on: date.value, authority: authority.value, note: note.value }, got.etag);
          toast(t('cde.decision.done', { name: node.label, revision: which }));
        } catch (err) {
          if (err && err.status === 409) toast(t('cde.decision.exists'), 'error');
          else if (err && err.field && !err.status) toast(String(err.message), 'error');
          else fail(err);
        }
        reload(at.projectRow);
      }

      /** How many containers' revisions are read for the boundary list at most; the rest say okänt. */
      const TEAM_REVISIONS = 300;
      /**
       * The boundary list per team (T4, T6): the project's containers under the team the server holds for each, with whether each has
       * changed since its latest published revision, as a table dataset. Nothing on the server changes.
       * @param {any} node the project's row
       */
      async function teamList(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const caps = await c.opencde.containersOf(c.connector);
          if (!caps || !caps.parts.includes('list')) { toast(t('cde.container.none'), 'error'); return; }
          const all = await c.opencde.api(c.connector, caps.url('list', at.project));
          const list = Array.isArray(all) ? all : all && Array.isArray(all.containers) ? all.containers : [];
          const revs = new Map();
          if (caps.parts.includes('revisions')) {
            for (const x of list.slice(0, TEAM_REVISIONS)) revs.set(x.document_id, await c.opencde.containerList(c.connector, at.project, x.document_id, 'revisions').catch(() => null));
          }
          const rows = cdeLists.boundaryRows(list, caps.parts.includes('revisions') ? (id) => (revs.has(id) ? revs.get(id) : null) : undefined);
          const teams = cdeLists.teamsOf(rows);
          const meta = await datasets.create({ name: t('cde.teams.name', { project: node.label || at.project }), columns: cdeLists.BOUNDARY.map((x) => Object.assign({}, x)), rows,
            description: t('cde.teams.description', { n: rows.length, teams: teams.filter((x) => x.id).length }),
            source: { kind: 'derived', cdeList: { connectorId: at.pl.connectorId, projectId: at.project, what: 'teams', at: new Date().toISOString() } } });
          toast(t('cde.teams.done', { n: rows.length, teams: teams.filter((x) => x.id).length, changed: teams.reduce((m, x) => m + x.changed, 0) }));
          store.set({ selectedId: meta.id });
        } catch (err) { fail(err); }
      }

      /**
       * A model's status per element and zone (T5): the server's journal, the latest entry per GlobalId, as a table dataset for
       * dashboards. Nothing on the server changes. @param {any} node the model's row
       */
      async function statusTable(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const got = await c.opencde.elementStatus(c.connector, at.project, at.model);
          if (!got) { toast(t('cde.status.none'), 'error'); return; }
          const rows = cdeLists.statusRows(got.entries);
          const meta = await datasets.create({ name: t('cde.status.name', { model: node.label || at.model }), columns: cdeLists.STATUS.map((x) => Object.assign({}, x)), rows,
            description: t('cde.status.description', { n: rows.length, entries: got.entries.length }),
            source: { kind: 'derived', cdeList: { connectorId: at.pl.connectorId, projectId: at.project, model: at.model, what: 'element_status', next: got.next, at: new Date().toISOString() } } });
          toast(t('cde.status.done', { n: rows.length, entries: got.entries.length }));
          store.set({ selectedId: meta.id });
        } catch (err) { fail(err); }
      }

      /**
       * A project's closing (K17): how it stands, and for a manager of an open project the form that closes it. The latest
       * published revision of each container goes to the project's asset (or only an information model's), a container in work
       * or shared stays as it is, and afterwards everyone only reads. Under If-Match with the ETag just read.
       * @param {any} node the project's row
       */
      async function projectHandover(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const got = await c.opencde.handover(c.connector, at.project);
          const s = got.data || {};
          const when = (x) => (x ? base.i18n.formatDateTime(x) : '');
          const names = (list) => (Array.isArray(list) ? list : []).map((x) => [x.information_id || x.title || x.document_id, x.code || (x.revision_number ? 'r' + x.revision_number : ''), x.state ? t('places.server.state.' + x.state) : ''].filter(Boolean).join(' '));
          const listOf = (key, list) => (names(list).length ? h('div', { class: 'dm-stack-xs' }, h('strong', { text: t('cde.handover.' + key, { n: names(list).length }) }), h('ul', { class: 'dm-list dm-small', ['data-server-handover-' + key.replace(/_/g, '-')]: String(names(list).length) }, names(list).map((x) => h('li', { text: x })))) : null);
          if (s.state && s.state !== 'open') {
            const facts = [t('cde.handover.state.' + s.state), s.closed_at ? t('cde.handover.closedat', { when: when(s.closed_at), who: s.closed_by || '' }) : '', s.retain_until ? t('cde.handover.retain', { date: s.retain_until }) : '', s.reason || ''].filter(Boolean);
            await ui.dialog.open({
              title: t('cde.handover.title', { name: node.label || at.project }), help: 'anvandarguide#servern-i-hantera',
              body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'handover', 'data-server-handover-state': s.state }, ...facts.map((x) => h('p', { text: x })), listOf('handed_over', s.handed_over), listOf('not_handed_over', s.not_handed_over)),
              actions: [{ label: t('common.close'), value: false }],
            });
            return;
          }
          const may = Array.isArray(s.actions) && s.actions.includes('close');
          if (!may) {
            await ui.dialog.open({ title: t('cde.handover.title', { name: node.label || at.project }), help: 'anvandarguide#servern-i-hantera', body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'handover', 'data-server-handover-state': 'open' }, h('p', { text: t('cde.handover.open') })), actions: [{ label: t('common.close'), value: false }] });
            return;
          }
          const later = new Date(); later.setFullYear(later.getFullYear() + 10);
          const retain = input(t('cde.handover.retain_until'), later.toISOString().slice(0, 10), { type: 'date', 'data-server-handover-retain': '', help: t('cde.handover.retain_until.help') });
          const reason = input(t('cde.handover.reason'), '', { rows: '2', 'data-server-handover-reason': '' });
          const caps = await c.opencde.containersOf(c.connector);
          const models = caps && caps.parts.includes('information_models') ? await c.opencde.informationModels(c.connector, at.project).catch(() => []) : [];
          const model = models.length ? select(t('cde.handover.model'), [{ value: '', label: t('cde.handover.model.all') }].concat(models.map((m) => ({ value: m.model_id, label: m.name || m.model_id }))), '', { 'data-server-handover-model': '' }) : null;
          const ok = await ui.dialog.open({
            title: t('cde.handover.title', { name: node.label || at.project }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'handover', 'data-server-handover-state': 'open' }, h('p', { class: 'dm-help', text: t('cde.handover.hint') }), retain, reason, model),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.handover.close'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return;
          const body = { retain_until: String(retain.value || '').trim() };
          if (String(reason.value || '').trim()) body.reason = String(reason.value).trim();
          if (model && model.value) body.model_id = model.value;
          const done = await c.opencde.closeProject(c.connector, at.project, body, got.etag);
          const r = done.data || {};
          toast(t('cde.handover.done', { n: Array.isArray(r.handed_over) ? r.handed_over.length : 0, m: Array.isArray(r.not_handed_over) ? r.not_handed_over.length : 0 }));
        } catch (err) {
          if (err && err.status === 400 && (err.field === 'retain_until' || err.field === 'model_id')) { toast(t('cde.handover.field.' + err.field), 'error'); D.log('server-send', err); } else fail(err);
        }
        reload(at.projectRow);
      }

      /** The rows of information models: a new model on the models row; change, journal and delete on a model; out of it on a member. */
      function modelMenu(node, at, info) {
        if (!at.model) return [{ id: 'server-model-new', label: t('cde.model.new'), icon: 'plus', onSelect: () => newModel(node) }];
        if (at.doc) {
          const items = Array.isArray(info.modelActions) && info.modelActions.includes('remove') ? [{ id: 'server-model-remove', label: t('cde.model.remove'), icon: 'minus', onSelect: () => member(node, false) }] : [];
          if (Array.isArray(info.parts) && info.parts.includes('journal')) items.push({ id: 'server-journal', label: t('cde.container.journal'), icon: 'history', onSelect: () => journal(node) });
          return items;
        }
        const actions = Array.isArray(info.actions) ? info.actions : [];
        return [
          actions.includes('update') ? { id: 'server-model-edit', label: t('cde.model.edit'), icon: 'pencil', onSelect: () => editModel(node) } : null,
          Array.isArray(info.parts) && info.parts.includes('element_status') ? { id: 'server-model-status', label: t('cde.status'), icon: 'list-checks', onSelect: () => statusTable(node) } : null,
          { id: 'server-model-journal', label: t('cde.model.journal'), icon: 'history', onSelect: () => journal(node) },
          actions.includes('delete') ? { id: 'server-model-delete', label: t('cde.model.delete'), icon: 'trash-2', onSelect: () => deleteModel(node) } : null,
        ].filter(Boolean);
      }

      /** The requirements row: a new requirement; a requirement: change and retire, as its `actions` allow (a manager). */
      function requirementMenu(node, at, info) {
        if (at.org && !at.requirement && !(Array.isArray(info.actions) && info.actions.includes('requirements'))) return [];
        if (!at.requirement) return [{ id: 'server-req-new', label: t('cde.req.new'), icon: 'plus', onSelect: () => newRequirement(node) }];
        const actions = Array.isArray(info.actions) ? info.actions : [];
        return [
          actions.includes('update') ? { id: 'server-req-edit', label: t('cde.req.edit'), icon: 'pencil', onSelect: () => editRequirement(node) } : null,
          actions.includes('update') && at.org && info.idsFile ? { id: 'server-req-ids', label: t('cde.req.idsfile.upload'), icon: 'upload', onSelect: () => uploadRequirementIds(node) } : null,
          actions.includes('retire') || actions.includes('delete') ? { id: 'server-req-retire', label: t('cde.req.retire'), icon: 'trash-2', onSelect: () => retireRequirement(node) } : null,
        ].filter(Boolean);
      }
      /** The row that lists the requirement: the organisation's, or the project's requirements row. */
      const reqRow = (at) => (at.org ? at.orgRow : at.projectRow + '|r');
      const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
      const select = (label, options, value, attr) => { const el = /** @type {any} */ (h('dm-select', Object.assign({ label }, attr))); el.options = options; el.value = value; return el; };
      /** The checks of a server that does not list its own (`check_kinds`): the core's four. */
      const CORE_CHECKS = ['ifc_schema', 'step', 'gherkin', 'ids'];
      /** A check's name, its own words where the app has them, else the server's word. @param {string} kind */
      const checkName = (kind) => (base.i18n.has('cde.req.check.' + kind) ? t('cde.req.check.' + kind) : String(kind));
      /**
       * The check of a new requirement: the server's checks with their file types, and the options of the geodata module's (the
       * coordinate system, the layers and their fields, the specification's version), shown for the check chosen.
       * @param {any} caps the server's containers (`containersOf`) @param {boolean} withIds whether an IDS check may be named
       * @param {any} [ids] the select of IDS containers, or the IDS file of an organisation's requirement, shown for `ids`
       * @param {boolean} [ownFile] the organisation's requirement holds its own IDS file (SA-376): no container is named
       * @returns {{fields: any[], kind: any, check: () => any}}
       */
      function checkPicker(caps, withIds, ids, ownFile) {
        const offered = caps && caps.checkKinds ? caps.checkKinds : Object.fromEntries(CORE_CHECKS.map((k) => [k, []]));
        const kinds = Object.keys(offered).filter((k) => withIds || k !== 'ids');
        const label = (k) => checkName(k) + (offered[k] && offered[k].length ? ' (' + offered[k].join(', ') + ')' : '');
        const kind = select(t('cde.req.check'), kinds.map((k) => ({ value: k, label: label(k) })), kinds.includes('ifc_schema') ? 'ifc_schema' : kinds[0] || '', { 'data-server-req-kind': '' });
        const crs = input(t('cde.req.crs'), 'EPSG:3006', { 'data-server-req-crs': '' });
        const layers = input(t('cde.req.layers'), '', { 'data-server-req-layers': '', rows: '4', help: t('cde.req.layers.help'), placeholder: 'plangrans: id\nanvandningsgrans: id, beteckning' });
        const version = select(t('cde.req.version'), [{ value: '4.1', label: '4.1' }], '4.1', { 'data-server-req-version': '' });
        const shown = () => {
          const k = kind.value;
          if (ids) ids.hidden = k !== 'ids';
          crs.hidden = k !== 'geodata_crs'; layers.hidden = k !== 'geodata_layers'; version.hidden = k !== 'detaljplan_natspec';
        };
        kind.addEventListener('change', shown);
        shown();
        const check = () => {
          const k = kind.value; const out = { kind: k };
          if (k === 'ids' && ids && !ownFile) out.ids_document_id = ids.value;
          if (k === 'geodata_crs') out.crs = String(crs.value || '').trim();
          if (k === 'geodata_layers') out.layers = layersOf(layers.value);
          if (k === 'detaljplan_natspec') out.version = version.value;
          return out;
        };
        return { fields: [kind].concat(ids ? [ids] : [], [crs, layers, version]), kind, check };
      }
      /**
       * The layers a check of the geodata module asks for, one a line: `name: field, field` (the fields optional), as the server
       * takes them (`[{name, fields}]`, names as written).
       * @param {string} text @returns {{name: string, fields: string[]}[]}
       */
      function layersOf(text) {
        return String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
          const i = line.indexOf(':');
          const name = (i < 0 ? line : line.slice(0, i)).trim();
          return { name, fields: i < 0 ? [] : list(line.slice(i + 1)) };
        }).filter((l) => l.name);
      }

      /**
       * A new requirement, PIR for the project or EIR for a team that delivers, with its check. The teams and the IDS containers to
       * choose from are those the project's containers name; the server says who may (a manager) and refuses a code it has (409).
       */
      async function newRequirement(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        if (at.org) return newOrgRequirement(node, at, c);
        try {
          const caps = await c.opencde.containersOf(c.connector);
          const all = caps && caps.parts.includes('list') ? await c.opencde.api(c.connector, caps.url('list', at.project)) : [];
          const teams = new Map();
          for (const x of Array.isArray(all) ? all : []) if (x.team && x.team.team_id) teams.set(x.team.team_id, x.team.name || x.team.team_id);
          const idsFiles = (Array.isArray(all) ? all : []).filter((x) => { const f = x.latest_version && Array.isArray(x.latest_version.files) && x.latest_version.files[0]; return f && /\.ids$/i.test(String(f.file_name)); });
          const level = select(t('cde.req.level'), [{ value: 'PIR', label: t('cde.req.level.PIR') }, { value: 'EIR', label: t('cde.req.level.EIR') }], 'PIR', { 'data-server-req-level': '' });
          const team = select(t('cde.container.team'), Array.from(teams, ([value, label]) => ({ value, label })), teams.size ? teams.keys().next().value : '', { 'data-server-req-team': '' });
          const code = input(t('cde.req.code'), '', { 'data-server-req-code': '' });
          const title = input(t('cde.container.title'), '', { 'data-server-req-title': '' });
          const description = input(t('cde.container.description'), '', { 'data-server-description': '', rows: '3' });
          const ids = select(t('cde.req.ids'), idsFiles.map((x) => ({ value: x.document_id, label: x.information_id || x.title || x.document_id })), idsFiles.length ? idsFiles[0].document_id : '', { 'data-server-req-ids': '' });
          const picker = checkPicker(caps, true, ids);
          const types = input(t('cde.req.types'), '', { 'data-server-req-types': '' });
          const classes = input(t('cde.req.classes'), '', { 'data-server-req-classes': '' });
          const ok = await ui.dialog.open({
            title: t('cde.req.new'), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'req-new' }, h('p', { class: 'dm-help', text: t('cde.req.hint') }), level, team, code, title, description, ...picker.fields, types, classes),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return;
          const body = { level: level.value, code: String(code.value || '').trim(), title: String(title.value || '').trim(), check: picker.check() };
          if (level.value === 'EIR') body.team_id = team.value;
          if (String(description.value || '').trim()) body.description = String(description.value).trim();
          if (list(types.value).length) body.container_types = list(types.value);
          if (list(classes.value).length) body.classifications = list(classes.value);
          await c.opencde.createRequirement(c.connector, at.owner, body);
          toast(t('cde.req.new.done', { code: body.code }));
        } catch (err) { fail(err); }
        reload(reqRow(at));
      }

      /**
       * A field for an IDS file chosen from the computer: a button, the file's name, and the file as `field.file`.
       * @returns {any}
       */
      function idsFileField() {
        const name = h('span', { class: 'dm-help', text: t('cde.req.idsfile.none') });
        const field = /** @type {any} */ (h('div', { class: 'dm-row-wrap', 'data-server-req-idsfile': '' }));
        field.file = null;
        field.append(ui.button({ label: t('cde.req.idsfile.pick'), icon: 'folder-open', size: 'sm', title: t('cde.req.idsfile.pick.hint'), onClick: async () => {
          const f = await pickIds();
          if (f) { field.file = f; name.textContent = f.name; }
        } }), name);
        return field;
      }
      /** An IDS file picked from the computer, or null when the person cancels. @returns {Promise<File|null>} */
      function pickIds() {
        return new Promise((resolve) => {
          const el = /** @type {HTMLInputElement} */ (h('input', { type: 'file', accept: '.ids,.xml', hidden: '' }));
          const done = (f) => { el.remove(); resolve(f); };
          el.addEventListener('change', () => done((el.files && el.files[0]) || null));
          el.addEventListener('cancel', () => done(null));
          document.body.appendChild(el);
          el.click();
        });
      }
      /** The IDS file to the organisation's requirement under If-Match with its ETag; the projects it reaches are checked again. */
      async function putIds(c, organisation, requirementId, file, etag) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        return c.opencde.putRequirementIds(c.connector, organisation, requirementId, { name: file.name, bytes }, etag);
      }
      /** Give an organisation's IDS requirement its IDS file, or replace it (a manager). */
      async function uploadRequirementIds(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const file = await pickIds();
        if (!file) return;
        try {
          await putIds(c, at.owner.organisation, at.requirement, file);
          toast(t('cde.req.idsfile.done', { name: file.name }));
        } catch (err) { fail(err); }
        reload(reqRow(at));
      }

      /**
       * A new requirement of an organisation, by its manager: OIR for all its projects or AIR for one asset's, with a check of the
       * file; an IDS check holds its own IDS file where the server has `requirement_ids` (SA-376), uploaded after the requirement is
       * made. A code it has is 409, a wrong asset or check 400 with the field.
       */
      async function newOrgRequirement(node, at, c) {
        try {
          const assets = Array.isArray(node.data && node.data.assets) ? node.data.assets : [];
          const levels = [{ value: 'OIR', label: t('cde.req.level.OIR') }].concat(assets.length ? [{ value: 'AIR', label: t('cde.req.level.AIR') }] : []);
          const level = select(t('cde.req.level'), levels, 'OIR', { 'data-server-req-level': '' });
          const asset = select(t('cde.req.asset'), assets.map((a) => ({ value: a.asset_id, label: a.name || a.asset_id })), assets.length ? assets[0].asset_id : '', { 'data-server-req-asset': '' });
          const code = input(t('cde.req.code'), '', { 'data-server-req-code': '' });
          const title = input(t('cde.container.title'), '', { 'data-server-req-title': '' });
          const description = input(t('cde.container.description'), '', { 'data-server-description': '', rows: '3' });
          const caps = await c.opencde.containersOf(c.connector);
          const withIds = !!(caps && caps.parts.includes('requirement_ids'));
          const idsFile = withIds ? idsFileField() : null;
          const picker = checkPicker(caps, withIds, idsFile, true);
          const types = input(t('cde.req.types'), '', { 'data-server-req-types': '' });
          const classes = input(t('cde.req.classes'), '', { 'data-server-req-classes': '' });
          const ok = await ui.dialog.open({
            title: t('cde.req.new'), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'req-new' }, h('p', { class: 'dm-help', text: t(withIds ? 'cde.req.org.hint.ids' : 'cde.req.org.hint') }), level, asset, code, title, description, ...picker.fields, types, classes),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return;
          const body = { level: level.value, code: String(code.value || '').trim(), title: String(title.value || '').trim(), check: picker.check() };
          if (level.value === 'AIR') body.asset_id = asset.value;
          if (String(description.value || '').trim()) body.description = String(description.value).trim();
          if (list(types.value).length) body.container_types = list(types.value);
          if (list(classes.value).length) body.classifications = list(classes.value);
          const made = await c.opencde.createRequirement(c.connector, at.owner, body);
          toast(t('cde.req.new.done', { code: body.code }));
          if (body.check.kind === 'ids' && idsFile && idsFile.file && made && made.data) {
            await putIds(c, at.owner.organisation, made.data.requirement_id, idsFile.file, made.etag || undefined);
            toast(t('cde.req.idsfile.done', { name: idsFile.file.name }));
          }
        } catch (err) { fail(err); }
        reload(reqRow(at));
      }

      /** Change a requirement's title, description and scope under If-Match with the ETag just read. */
      async function editRequirement(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const one = await c.opencde.requirement(c.connector, at.owner, at.requirement);
          const r = one.data || {};
          const title = input(t('cde.container.title'), r.title || '', { 'data-server-req-title': '' });
          const description = input(t('cde.container.description'), r.description || '', { 'data-server-description': '', rows: '3' });
          const types = input(t('cde.req.types'), (r.container_types || []).join(', '), { 'data-server-req-types': '' });
          const classes = input(t('cde.req.classes'), (r.classifications || []).join(', '), { 'data-server-req-classes': '' });
          const ok = await ui.dialog.open({
            title: t('cde.req.edit.title', { code: r.code || at.requirement }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'req-edit' }, title, description, types, classes),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return;
          const changes = {};
          if (String(title.value || '').trim() !== (r.title || '')) changes.title = String(title.value || '').trim();
          if (String(description.value || '').trim() !== (r.description || '')) changes.description = String(description.value || '').trim();
          if (JSON.stringify(list(types.value)) !== JSON.stringify(r.container_types || [])) changes.container_types = list(types.value);
          if (JSON.stringify(list(classes.value)) !== JSON.stringify(r.classifications || [])) changes.classifications = list(classes.value);
          if (!Object.keys(changes).length) return;
          await c.opencde.updateRequirement(c.connector, at.owner, at.requirement, changes, one.etag);
          toast(t('cde.container.edit.done', { name: r.code || at.requirement }));
        } catch (err) { fail(err); }
        reload(reqRow(at));
      }

      /** Retire a requirement after a confirmation; revisions already shared keep their copy. */
      async function retireRequirement(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const ok = await ui.dialog.open({
          title: t('cde.req.retire'), size: 'sm',
          body: h('div', { 'data-server-dialog': 'req-retire' }, h('p', { text: t('cde.req.retire.confirm', { name: node.label }) })),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.req.retire'), variant: 'danger', value: true, primary: true }],
        });
        if (ok !== true) return;
        try {
          await c.opencde.retireRequirement(c.connector, at.owner, at.requirement);
          toast(t('cde.req.retire.done', { name: node.label }));
        } catch (err) { fail(err); }
        reload(reqRow(at));
      }

      /**
       * A container's requirements: each with its level, where it came from (scope or added), its status on the revision's latest
       * version and why it failed; frozen when the revision is shared. In WIP, for the team and the managers (`actions` has
       * `requirements`), a switch says whether a requirement applies, and one that does not needs a reason, which goes in the journal.
       */
      async function containerRequirements(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const info = node.data || {};
        const body = h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'requirements' });
        const draw = async () => {
          const got = await c.opencde.containerRequirements(c.connector, at.project, at.doc);
          const data = got.data || {};
          // A detailed plan's findings in the specification's words (data/natspec-dp, in the plan's group of scripts).
          const natspec = (Array.isArray(data.requirements) ? data.requirements : []).some((r) => r.check && r.check.kind === 'detaljplan_natspec' && r.detail)
            ? await D.loadGroup('plan').then(() => D.require('data/natspec-dp'), () => null) : null;
          /** The findings of a detailed plan's check as a list: level, id, the requirement's words and the object. */
          const findingsOf = (r) => {
            if (!natspec || !r.check || r.check.kind !== 'detaljplan_natspec' || typeof r.detail !== 'string') return null;
            const f = natspec.findings(r.detail);
            if (!f.items.length) return null;
            return h('ul', { class: 'dm-small', 'data-server-req-findings': r.requirement_id },
              ...f.items.map((x) => h('li', { 'data-server-req-finding': x.id, 'data-level': x.level, text: [t('cde.req.level.' + x.level), x.id, x.text || '', x.object ? '(' + x.object + ')' : ''].filter(Boolean).join(' ') })),
              f.more ? h('li', { text: t('cde.req.findings.more', { n: f.more }) }) : null);
          };
          const rev = data.revision || {};
          const may = !data.frozen && rev.state === 'wip' && Array.isArray(info.actions) && info.actions.includes('requirements');
          const when = (x) => (x ? base.i18n.formatDateTime(x) : '');
          const rows = (Array.isArray(data.requirements) ? data.requirements : []).map((r) => {
            const status = r.applies === false ? t('cde.req.status.removed') : t('cde.req.status.' + (r.status || 'not_checked'));
            const line = [r.level, r.asset && r.asset.name ? r.asset.name : r.organisation && r.organisation.name ? r.organisation.name : '', t('cde.req.source.' + (r.source || 'scope')), status, r.checked_at ? when(r.checked_at) : '', r.detail ? String(typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail)) : '', r.applies === false && r.reason ? r.reason : ''].filter(Boolean).join(' · ');
            const sw = may ? /** @type {any} */ (h('dm-switch', { label: t('cde.req.applies'), 'data-server-req-applies': r.requirement_id })) : null;
            if (sw) {
              sw.checked = r.applies !== false;
              sw.addEventListener('change', async () => {
                try {
                  let reason = '';
                  if (!sw.checked) {
                    const why = input(t('cde.req.reason'), '', { 'data-server-reason': '', rows: '2' });
                    const go = await ui.dialog.open({ title: t('cde.req.notapply', { code: r.code }), size: 'sm', body: h('div', { 'data-server-dialog': 'req-reason' }, why), actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }] });
                    reason = String(why.value || '').trim();
                    if (go !== true || !reason) { sw.checked = true; return; }
                  }
                  await c.opencde.setRequirement(c.connector, at.project, at.doc, r.requirement_id, sw.checked, reason);
                } catch (err) { fail(err); }
                await draw().catch(fail);
              });
            }
            return h('li', { class: 'dm-stack-xs', 'data-server-req': r.requirement_id, 'data-server-req-status': r.applies === false ? 'removed' : (r.status || 'not_checked') },
              h('strong', { text: [r.code, r.title].filter(Boolean).join(' ') }), h('span', { class: 'dm-small', text: line }), findingsOf(r), sw);
          });
          base.replace(body,
            h('p', { class: 'dm-help', text: data.frozen ? t('cde.req.frozen', { code: rev.code || '', when: when(data.frozen_at) }) : t('cde.req.open', { n: rev.number || '' }) }),
            rows.length ? h('ul', { class: 'dm-list', 'data-server-reqs': String(rows.length) }, rows) : h('p', { class: 'dm-help', text: t('cde.req.empty') }));
        };
        try {
          await draw();
          await ui.dialog.open({ title: t('cde.req.container.title', { name: node.label }), help: 'anvandarguide#servern-i-hantera', body, actions: [{ label: t('common.close'), value: true, primary: true }] });
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      /** The signed-in connector of a row's place, or null with a toast. */
      async function signedIn(at) {
        const { opencde } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        if (!connector) { toast(t('places.server.gone'), 'error'); return null; }
        if (!opencde.signedIn(connector)) { toast(t('places.server.signin.first'), 'error'); return null; }
        return { opencde, connector };
      }
      const modelsRow = (at) => at.projectRow + '|m';

      /** A model's name and description, asked for; null when cancelled. */
      async function modelForm(kind, title, values) {
        const name = input(t('cde.model.name'), values.name || '', { 'data-server-model-name': '' });
        const description = input(t('cde.container.description'), values.description || '', { 'data-server-description': '', rows: '3' });
        const ok = await ui.dialog.open({
          title, help: 'anvandarguide#servern-i-hantera',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': kind }, h('p', { class: 'dm-help', text: t('cde.model.hint') }), name, description),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true || !String(name.value || '').trim()) return null;
        return { name: String(name.value).trim(), description: String(description.value || '').trim() };
      }

      /** A new information model in the project; the server gives it the person's team as for containers. */
      async function newModel(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const form = await modelForm('model-new', t('cde.model.new'), {});
        if (!form) return;
        try {
          const body = { name: form.name };
          if (form.description) body.description = form.description;
          const made = await c.opencde.createModel(c.connector, at.project, body);
          toast(t('cde.model.new.done', { name: (made.data && made.data.name) || form.name }));
        } catch (err) { fail(err); }
        reload(modelsRow(at));
      }

      /** Change a model's name and description under If-Match with the ETag just read. */
      async function editModel(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const one = await c.opencde.informationModel(c.connector, at.project, at.model);
          const m = one.data || {};
          const form = await modelForm('model-edit', t('cde.model.edit.title', { name: m.name || at.model }), m);
          if (!form) return;
          const changes = {};
          if (form.name !== m.name) changes.name = form.name;
          if (form.description !== (m.description || '')) changes.description = form.description;
          if (!Object.keys(changes).length) return;
          await c.opencde.updateModel(c.connector, at.project, at.model, changes, one.etag);
          toast(t('cde.container.edit.done', { name: form.name }));
        } catch (err) { fail(err); }
        reload(modelsRow(at));
      }

      /** Delete a model after a confirmation; its containers stay. */
      async function deleteModel(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const ok = await ui.dialog.open({
          title: t('cde.model.delete'), size: 'sm',
          body: h('div', { 'data-server-dialog': 'model-delete' }, h('p', { text: t('cde.model.delete.confirm', { name: node.label }) })),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.model.delete'), variant: 'danger', value: true, primary: true }],
        });
        if (ok !== true) return;
        try {
          await c.opencde.deleteModel(c.connector, at.project, at.model);
          toast(t('cde.model.delete.done', { name: node.label }));
        } catch (err) { fail(err); }
        reload(modelsRow(at));
      }

      /** Put a container in a model (dropped on it) or take a member out, under If-Match with the model's ETag just read. */
      async function member(node, add, documentId) {
        const at = whereOf(node);
        const c = at && at.model && await signedIn(at);
        if (!c) return;
        const doc = add ? documentId : at.doc;
        try {
          const one = await c.opencde.informationModel(c.connector, at.project, at.model);
          await c.opencde.modelMember(c.connector, at.project, at.model, doc, add, one.etag);
          const name = (one.data && one.data.name) || at.model;
          toast(t(add ? 'cde.model.added' : 'cde.model.removed', { model: name }));
        } catch (err) { fail(err); }
        reload(modelsRow(at));
      }

      /** Whether a container's row (`from`) can be dropped on a row (`to`): a model, or a member of one, of the same project. */
      function canAdd(from, to) {
        const a = whereOf({ id: from });
        const b = whereOf({ id: to });
        return !!(a && b && a.doc && !a.models && b.model && a.pl.id === b.pl.id && a.project === b.project);
      }
      /** The container of row `from` into the model of row `to`. */
      function addTo(to, from) {
        const a = whereOf({ id: from });
        if (!a || !canAdd(from, to)) return;
        const b = whereOf({ id: to });
        return member({ id: b.projectRow + '|m|' + b.model }, true, a.doc);
      }

      /**
       * A container's revisions and journal, or a model's journal, read now and shown in a dialog. The names stay in the app (they
       * are not part of any dataset, and nothing here is sent anywhere).
       */
      async function journal(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const forModel = at.model && !at.doc;
          const [revisions, rows] = forModel
            ? [null, await c.opencde.modelJournal(c.connector, at.project, at.model)]
            : await Promise.all([c.opencde.containerList(c.connector, at.project, at.doc, 'revisions'), c.opencde.containerList(c.connector, at.project, at.doc, 'journal')]);
          const when = (x) => (x ? base.i18n.formatDateTime(x) : '');
          // The server's signature on a shared or published revision's status (ADR 0039): read and checked here, and asked for by a manager.
          const kpl = forModel ? null : D.require('api/families/kpl');
          const signing = kpl ? await kpl.revisionSigning(c.connector).catch(() => null) : null;
          const keyList = signing ? await kpl.revisionKeys(c.connector).catch(() => []) : [];
          const signatureOf = (r) => {
            if (!signing || !r.revision_id || (r.state !== 'shared' && r.state !== 'published')) return null;
            const line = h('span', { class: 'dm-help', 'data-server-signature': 'reading', text: t('cde.signature.reading') });
            const box = h('div', { class: 'dm-row', 'data-server-signature-of': String(r.revision_id) }, line);
            const show = async () => {
              const sig = await kpl.revisionSignature(c.connector, at.project, at.doc, r.revision_id).catch((err) => { D.log('opencde', 'revision signature not read', err); return undefined; });
              if (sig === undefined) { line.setAttribute('data-server-signature', 'error'); line.textContent = t('cde.signature.error'); return; }
              if (!sig) {
                line.setAttribute('data-server-signature', 'none'); line.textContent = t('cde.signature.unsigned');
                if (!box.querySelector('[data-server-sign]')) {
                  box.appendChild(ui.button({ label: t('cde.signature.sign'), icon: 'circle-check', size: 'sm', title: t('cde.signature.sign.hint'), 'data-server-sign': String(r.revision_id), onClick: async (ev) => {
                    const btn = /** @type {any} */ (ev.currentTarget);
                    btn.setAttribute('loading', '');
                    try { await kpl.signRevision(c.connector, at.project, at.doc, r.revision_id); btn.remove(); await show(); toast(t('cde.signature.signed', { n: r.number })); } catch (err) { btn.removeAttribute('loading'); fail(err); }
                  } }));
                }
                return;
              }
              const v = await kpl.verifyRevision(sig, keyList, { documentId: at.doc, revisionId: r.revision_id });
              const s = v.signed || {};
              line.setAttribute('data-server-signature', v.state);
              line.textContent = v.state === 'valid'
                ? t('cde.signature.valid', { status: String(s.status || ''), state: s.state ? t('places.server.state.' + s.state) : '', when: when(s.signed_at), who: String((s.user && (s.user.name || s.user.id)) || '') })
                : t('cde.signature.' + v.state, { reason: v.reason || '' });
            };
            show();
            return box;
          };
          const revList = Array.isArray(revisions) && revisions.length ? h('ul', { class: 'dm-list dm-xs', 'data-server-revisions': String(revisions.length) }, revisions.map((r) => h('li', { class: 'dm-small' }, h('div', { text: [t('cde.container.revision', { n: r.number }), r.code || '', r.status || '', r.state ? t('places.server.state.' + r.state) : '', when(r.published_at || r.shared_at || r.opened_at || r.created_at)].filter(Boolean).join(' · ') }), signatureOf(r)))) : null;
          const line = (j) => [when(j.at), j.username || '', (base.i18n.has('cde.journal.' + j.action) ? t('cde.journal.' + j.action) : String(j.action || '')), j.outcome && base.i18n.has('cde.journal.outcome.' + j.outcome) ? t('cde.journal.outcome.' + j.outcome) : '', j.from_state && j.to_state ? `${t('places.server.state.' + j.from_state)} → ${t('places.server.state.' + j.to_state)}` : '', j.version_index ? t('opencde.file.version', { n: j.version_index }) : '', j.document_id && forModel ? j.document_id : '', j.reason || ''].filter(Boolean).join(' · ');
          const list = Array.isArray(rows) && rows.length ? h('ul', { class: 'dm-list dm-xs', 'data-server-journal': String(rows.length) }, rows.map((j) => h('li', { class: 'dm-small', text: line(j) }))) : h('p', { class: 'dm-help', text: t('cde.journal.none') });
          await ui.dialog.open({
            title: t(forModel ? 'cde.model.journal.title' : 'cde.container.journal.title', { name: node.label }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'journal' }, revList ? h('h4', { text: t('cde.container.revisions') }) : null, revList, h('h4', { text: t('cde.container.journal') }), list),
            actions: [{ label: t('common.close'), value: true, primary: true }],
          });
        } catch (err) { fail(err); }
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

      /**
       * Search a project's containers on the server (ADR 0035): text in the title, description or identifier, the latest revision's
       * state, status and code, and the identifier's fields of the project's template, all together. The project's row then lists
       * only what matches, under a line that clears the search.
       * @param {any} node the project's row
       */
      async function search(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const serverPlace = D.require('ui/datasets/server-place');
        const was = serverPlace.queryOf(at.projectRow) || {};
        try {
          const [caps, tpl] = await Promise.all([c.opencde.containersOf(c.connector), c.opencde.containerTemplate(c.connector, at.project).catch(() => null)]);
          const q = input(t('cde.search.q'), was.q || '', { 'data-server-search-q': '', placeholder: t('cde.search.q.placeholder') });
          const states = caps && caps.states.length ? caps.states : ['wip', 'shared', 'published'];
          const state = select(t('cde.search.state'), [{ value: '', label: t('cde.search.any') }].concat(states.map((s) => ({ value: s, label: t('places.server.state.' + s) }))), was.state || '', { 'data-server-search-state': '' });
          const codes = tpl && tpl.data && Array.isArray(tpl.data.status_codes) ? tpl.data.status_codes : [];
          const status = codes.length
            ? select(t('cde.search.status'), [{ value: '', label: t('cde.search.any') }].concat(codes.map((x) => ({ value: String(x.code || x), label: x.title ? `${x.code} – ${x.title}` : String(x.code || x) }))), was.status || '', { 'data-server-search-status': '' })
            : input(t('cde.search.status'), was.status || '', { 'data-server-search-status': '' });
          const revision = input(t('cde.search.revision'), was.revision || '', { 'data-server-search-revision': '', placeholder: 'P01' });
          const fields = fieldInputs(tpl && tpl.data, was.fields || {});
          const ok = await ui.dialog.open({
            title: t('cde.search.title', { name: node.label }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'search' }, h('p', { class: 'dm-help', text: t('cde.search.hint') }), q, state, status, revision, fields.els.length ? h('h4', { text: t('cde.search.fields') }) : null, ...fields.els),
            actions: [{ label: t('common.cancel'), value: false }, was && Object.keys(was).length ? { label: t('places.server.search.clear'), value: 'clear' } : null, { label: t('cde.search.go'), variant: 'primary', value: true, primary: true }].filter(Boolean),
          });
          if (ok === 'clear') serverPlace.setQuery(at.projectRow, null);
          else if (ok === true) serverPlace.setQuery(at.projectRow, { q: String(q.value || '').trim().slice(0, 200), state: String(state.value || ''), status: String(status.value || '').trim(), revision: String(revision.value || '').trim(), fields: fields.value() });
          else return;
        } catch (err) { fail(err); return; }
        reload(at.projectRow);
      }

      /** Take or renew a container's lock, for how long and with a note the others see. */
      async function lock(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const held = (node.data && node.data.lock) || null;
        const minutes = select(t('cde.lock.minutes'), [30, 60, 120, 240, 480, 1440].map((m) => ({ value: String(m), label: t('cde.lock.minutes.' + m) })), '240', { 'data-server-lock-minutes': '' });
        const note = input(t('cde.lock.note'), held && held.note ? held.note : '', { 'data-server-lock-note': '', maxlength: '200' });
        const ok = await ui.dialog.open({
          title: t(held && held.mine ? 'cde.lock.renew.title' : 'cde.lock.take.title', { name: node.label }), help: 'anvandarguide#servern-i-hantera',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'lock' }, h('p', { class: 'dm-help', text: t('cde.lock.hint') }), minutes, note),
          actions: [{ label: t('common.cancel'), value: false }, { label: t(held && held.mine ? 'cde.lock.renew.go' : 'cde.lock.take.go'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        try {
          const done = await c.opencde.lockContainer(c.connector, at.project, at.doc, { minutes: Number(minutes.value), note: String(note.value || '') });
          const l = c.opencde.lockOf(done && done.data);
          toast(t('cde.lock.done', { name: node.label, until: l && l.until ? base.i18n.formatDateTime(l.until) : '' }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      /** Release a container's lock: one's own, or as a project's manager someone else's, which the journal notes as overridden. */
      async function unlock(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        const held = (node.data && node.data.lock) || null;
        if (held && !held.mine) {
          const ok = await ui.dialog.open({
            title: t('cde.lock.override.title', { name: node.label }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'unlock' }, h('p', { text: t('cde.lock.override.hint', { who: held.heldBy || '?' }) })),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.lock.release'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return;
        }
        try {
          await c.opencde.unlockContainer(c.connector, at.project, at.doc);
          toast(t('cde.lock.released', { name: node.label }));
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
      async function newVersion(node) { return sendVersion(whereOf(node), node.label, node.data || {}); }
      /**
       * A local dataset that is the working copy of a container or document (its `source.cde`) goes up as the next version, from
       * the dataset's own card; whether it is a container is asked of the server. `options.format` chooses the format the dialog
       * starts with (the control plan in the model, KPL-17).
       * @param {any} ds @param {{format?: string}} [options]
       */
      async function newVersionOf(ds, options = {}) {
        const cde = ds && ds.source && ds.source.cde;
        if (!cde || !cde.documentId) return;
        const { opencde } = await family();
        const connector = await connectors.get(cde.connectorId);
        if (!connector) { toast(t('cde.err.noconnector', { host: cde.host || '' }), 'error'); return; }
        const c = await opencde.containersOf(connector).catch(() => null);
        let container = false;
        if (c && c.parts.includes('versions')) container = !!(await opencde.container(connector, cde.projectId, cde.documentId).catch(() => null));
        await sendVersion({ pl: { connectorId: cde.connectorId }, project: cde.projectId, doc: cde.documentId, projectRow: '' }, ds.name, { datasetId: ds.id, container, format: options.format || '' });
      }
      async function sendVersion(at, label, info) {
        const node = { label };
        const d = info.datasetId ? datasetOf(info.datasetId) : null;
        if (!at || !d) return;
        const { opencde, cdeSend } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        const choice = await choiceFields(d, info.format);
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
          planNote(await cdeSend.planTopicFor(connector, at.project, d, file));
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

      return { send, choiceFields, menu, edit, move, search, lock, unlock, newVersion, newModel, editModel, deleteModel, member, canAdd, addTo, journal, newVersionOf, newRequirement, editRequirement, retireRequirement, containerRequirements, projectHandover, decision, teamList, statusTable, setReload: (fn) => { reloadRow = fn; } };
    }

    return { create, whereOf };
  });
})();
