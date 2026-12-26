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
    const formatBytes = (n) => base.i18n.formatBytes(n);
    /** The family and the sending, loaded with their groups the first time something is written. */
    const family = () => D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), cdeSend: D.require('ui/share/cde-send') }));

    /**
     * What a row of a server stands for: the place, the project and the folder's path ('/' at the project), the container, and
     * on the rows of information models the model (`models` on all of them, `model` on a model and its members).
     * @param {any} node
     */
    function whereOf(node) {
      // A row in no tree carries its place itself (ui/datasets/server-actions).
      if (node.at) return node.at;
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

    /** What a field the server refused is told with (F290 a), by the server's name of it; any other gets `cde.field.other`. */
    const FIELD_WORDS = new Map(Object.entries({ title: 'cde.field.title', name: 'cde.field.name', path: 'cde.field.path', fields: 'cde.field.fields', team_id: 'cde.team.err.gone', code: 'cde.field.code', container_types: 'cde.field.list', classifications: 'cde.field.list',
      description: 'cde.field.text', message: 'cde.field.text', reason: 'cde.field.text', note: 'cde.field.text', asset_id: 'cde.req.field.asset_id', check: 'cde.req.field.check', retain_until: 'cde.handover.field.retain_until', model_id: 'cde.handover.field.model_id',
      case_number: 'cde.decision.err.case_number', outcome: 'cde.decision.err.outcome', decided_on: 'cde.decision.err.decided_on', authority: 'cde.decision.err.authority',
      container_type: 'cde.field.container_type', classification: 'cde.field.classification', status: 'cde.field.status', containers: 'cde.field.status' }));
    /** The fields' titles in the server's own first template (Dataregium's `neutral`), by their names. */
    const FIRST_WORDS = { project: 'Project', originator: 'Originator', type: 'Type of information', number: 'Number' };
    /** The team last chosen in each project, as a convenience of this browser. */
    const TEAM_KEY = 'dataspatium.cde.team';
    const teamsKept = () => { try { const v = JSON.parse(localStorage.getItem(TEAM_KEY) || 'null'); return v && typeof v === 'object' ? v : {}; } catch (_e) { return {}; } };
    const keepTeam = (key, id) => { try { localStorage.setItem(TEAM_KEY, JSON.stringify(Object.assign(teamsKept(), { [key]: id }))); } catch (_e) { /* not kept: private mode */ } };

    /** @param {any} ctx */
    function create(ctx) {
      const { ui, services, store } = ctx;
      const toast = (text, kind) => ui.toast.show(text, { kind: kind || 'ok', timeout: 8000 });
      const fail = (err) => {
        const status = err && err.status;
        // The person stopped the wait for the server's check, which is no error.
        if (err && err.kind === 'aborted' && !status) { toast(String(err.message || ''), 'info'); return; }
        // A delivery that the server's check stops is told by the server's `reason`, never by its words (P-2427).
        const checked = status === 409 && err.reason && D.has('ui/datasets/server-check') ? D.require('ui/datasets/server-check').why(err) : '';
        // Someone else's lock (423) already says who and until when in the error's text.
        const text = status === 423 ? String((err && err.message) || err) : status === 412 ? t('cde.container.stale') : status === 409 && err.field === 'name' ? t('cde.model.taken') : status === 409 && err.field === 'code' ? t('cde.req.taken') : status === 400 && (err.field === 'asset_id' || err.field === 'check') ? t('cde.req.field.' + err.field) : status === 409 ? t('cde.container.conflict') : status === 403 ? t('cde.container.forbidden') : String((err && err.message) || err);
        toast(checked || text, 'error');
        D.log('server-send', err);
      };
      /** The references the server refused a model for (P-310), in a dialog that leads to each; whether the error was such a refusal. */
      async function refusedFor(err, id) {
        if (!err || !err.dangling || !id) return false;
        D.require('data/dangling').keep(id, err.dangling);
        const list = D.require('ui/share/dangling-list').create(ctx, id, { onOpen: () => { const dialog = list && list.closest('dialog'); if (dialog) /** @type {any} */ (dialog).close(); } });
        await ui.dialog.open({ title: t('dangling.refused'), body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'dangling' }, list), actions: [{ label: t('common.close'), value: false, primary: true }] });
        return true;
      }
      const datasetOf = (id) => store.get().datasets.find((d) => d.id === id) || null;
      /**
       * A dialog that sends what it holds and comes back with what was written when the server refuses a field of it: a 400 with
       * `field` (Dataregium's F290 a) is told by that field in the app's words, never the server's. A name the form has no field for is
       * told at the top of the form with the server's words as text, so that what was written is kept. Anything else is thrown.
       * @param {any} options the dialog's, whose body is kept between the tries
       * @param {Object<string, any>} fields the server's names of the fields and their elements
       * @param {() => Promise<any>} go sends; false asks again, for what the dialog itself found missing
       * @returns {Promise<boolean>} false when the person cancelled
       */
      async function ask(options, fields, go) {
        let bad = /** @type {any} */ (null);
        /** The first field that says what is wrong, for the keyboard to stand in (J112). */
        const told = () => Array.from(options.body.querySelectorAll ? options.body.querySelectorAll('dm-input[error], dm-select[error]') : []).find((x) => !x.closest('[hidden]')) || null;
        const note = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-server-form-note': '' });
        for (;;) {
          const answer = ui.dialog.open(options);
          if (bad) bad.focus();
          if (await answer !== true) return false;
          for (const el of Object.values(fields)) if (el) el.error = '';
          bad = null; note.remove();
          try { if (await go() !== false) return true; bad = told(); } catch (err) {
            const name = err && (err.status === 400 || !err.status) && err.field ? String(err.field) : '';
            // A code that is taken (409) is told at the code, with what the person has written still there (P-2517).
            if (err && err.status === 409 && err.field === 'code' && fields.code) { bad = fields.code; bad.error = t('cde.field.code.taken'); D.log('server-send', err); continue; }
            bad = name && Object.keys(fields).includes(name) ? fields[name] : null;
            if (bad && bad.hidden) bad = null;
            if (bad) bad.error = t(FIELD_WORDS.get(name) || 'cde.field.other');
            else if (name && err.status === 400) { note.textContent = t('cde.field.unknown', { message: String(err.message || '') }); options.body.prepend(note); } else throw err;
            D.log('server-send', err);
          }
        }
      }
      let reloadRow = (_id) => {};
      const reload = (id) => { if (id) reloadRow(id); };

      /**
       * The person's choice of what goes up: the original file, or an export in a format. Each dataset is offered in its own format
       * (io/export ownChoice): a model, a raster, an IDS file, documents and pictures as their own files, and a dataset read from a
       * file as an export in that file's format where the app writes it (an Excel workbook as XLSX, a GeoJSON as GeoJSON). The format
       * is asked only for an export; the formats for places are offered only when the dataset has geometry.
       */
      async function choiceFields(d, preset, version = false) {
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
        const unapproved = d.kind === 'model' ? await D.ensure(['share'], () => D.require('ui/share/unapproved-note').create(ctx, d, null)) : null; const pictures = h('div', { 'data-server-pictures': '' }); const pictureNote = d.kind === 'model' ? await D.ensure(['share'], () => D.require('ui/share/picture-note')) : null;
        const shown = () => {
          format.hidden = what.value === 'original';
          const goes = d.kind !== 'model' ? '' : what.value === 'original' ? 'model-original' : format.value;
          const note = pictureNote && /^model-(original|control-plan|ifczip)$/.test(goes) ? pictureNote.create(d, goes === 'model-ifczip', version ? null : () => { what.value = 'dataset'; format.value = 'model-ifczip'; shown(); }) : null;
          pictures.replaceChildren(...(note ? [note] : []));
        };
        what.addEventListener('change', shown);
        format.addEventListener('change', shown);
        shown();
        return { els: [what, format, pictures, unapproved].filter(Boolean), value: () => ({ what: what.value === 'original' ? 'original' : 'dataset', format: format.value }) };
      }

      /** The identifier's fields of the project's template as inputs, filled with `values`. */
      function fieldInputs(template, values) {
        // The words of the server's own first template, which it has in English only; a project's own words stand as they are (G731).
        const nameOf = (/** @type {any} */ f) => { const key = 'cde.container.id.' + f.name; return FIRST_WORDS[f.name] === f.title && base.i18n.has(key) ? t(key) : f.title || f.name; };
        const fields = template && template.identifier && Array.isArray(template.identifier.fields) ? template.identifier.fields : [];
        const els = fields.map((f) => {
          if (Array.isArray(f.codes)) {
            const sel = /** @type {any} */ (h('dm-select', { label: nameOf(f), 'data-server-field': f.name, help: f.codes.length ? '' : t('cde.container.field.empty', { menu: t('cde.lists') }) }));
            sel.options = [{ value: '', label: t('cde.container.field.none') }].concat(f.codes.map((c) => ({ value: String(c.code), label: c.title ? `${c.code} – ${c.title}` : String(c.code) })));
            sel.value = values[f.name] || '';
            return sel;
          }
          const input = /** @type {any} */ (h('dm-input', { label: nameOf(f), 'data-server-field': f.name, placeholder: f.digits ? '0'.repeat(Number(f.digits) || 1) : '' }));
          input.value = values[f.name] || '';
          return input;
        });
        const value = () => {
          const out = {};
          for (const el of els) { const v = String(el.value || '').trim(); if (v) out[el.getAttribute('data-server-field')] = v; }
          return out;
        };
        if (!fields.length) return { els, value, preview: null, check: () => true };
        // What the parts make together, as the server joins them, and what is still missing or not of its form (K1, K2).
        const preview = h('p', { class: 'dm-help', 'data-server-identifier': '' });
        const parts = () => fields.map((f, i) => { const v = String(els[i].value || '').trim(); return f.digits && /^\d+$/.test(v) ? v.padStart(Number(f.digits), '0') : v; });
        const draw = () => {
          const p = parts(); const some = p.some(Boolean);
          preview.textContent = some ? t(p.every(Boolean) ? 'cde.container.identifier' : 'cde.container.identifier.part', { id: p.map((x) => x || '\u2026').join(String(template.identifier.delimiter || '-')) }) : t('cde.container.identifier.none');
        };
        for (const el of els) for (const ev of ['change', 'input']) el.addEventListener(ev, draw);
        draw();
        /** Whether the parts make an identifier, or there are none and it has none; each part that does not says why. A short number gets its zeros. */
        const check = (required = false) => {
          const p = parts(); const some = required || p.some(Boolean); let first = /** @type {any} */ (null);
          fields.forEach((f, i) => {
            const el = els[i]; const digits = Number(f.digits) || 0;
            if (p[i] && !Array.isArray(f.codes) && p[i] !== el.value) el.value = p[i];
            el.error = !some ? '' : !p[i] ? t('cde.container.identifier.missing') : digits && !(p[i].length === digits && /^\d+$/.test(p[i])) ? t('cde.container.identifier.digits', { n: digits }) : '';
            if (el.error && !first) first = el;
          });
          draw();
          return !first;
        };
        return { els, value, preview, check };
      }

      const input = (label, value, attr) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attr))); el.value = value || ''; return el; };

      /**
       * The team a new container or information model goes to (K14), asked in the dialog that adds it. A server that lists its teams for
       * every member (F289 a) gives a list with the person's own first: a single one is chosen beforehand, among several one has to be
       * chosen before anything goes, and only a manager may take a team one is not in. With an older server only when there is a choice, that
       * is for a manager of a project with several teams, for a person known to be in several, and where a team was chosen before; else
       * the server takes the person's one team. When the server's answer still asks for a team, `wanted` shows the question and the
       * dialog is opened again with what the person had written.
       */
      async function teamField(connector, project) {
        const manage = D.require('api/families/opencde-manage');
        const key = connector.id + '|' + project;
        const el = /** @type {any} */ (h('dm-select', { label: t('cde.container.team'), help: t('cde.team.help'), 'data-server-team': '' }));
        const note = h('p', { class: 'dm-error dm-small', 'data-server-team-note': '', hidden: '' });
        const box = h('div', { class: 'dm-stack-sm', 'data-server-team-field': '', hidden: '' }, note, el);
        let listed = false; let none = false;
        const say = (words) => { note.textContent = t(words); note.hidden = false; };
        const fill = (info, empty) => {
          const last = teamsKept()[key];
          listed = info.listed; none = !info.mine.length;
          const own = (x) => info.mine.includes(x.id);
          const both = info.listed && info.mine.length > 0 && info.mine.length < info.teams.length;
          const options = info.teams.map((x) => ({ value: x.id, label: x.name, group: both ? t(own(x) ? 'cde.team.group.own' : info.outsider ? 'cde.team.group.managers' : 'cde.team.group.others') : '', disabled: info.listed && info.outsider && !own(x) }));
          const only = info.listed && info.mine.length === 1 ? info.mine[0] : '';
          el.options = (only ? [] : [{ value: '', label: empty, group: '', disabled: false }]).concat(options);
          el.value = only || (options.some((x) => x.value === last && !x.disabled) ? last : '');
          box.hidden = false;
        };
        const nobody = (info) => !!info && info.listed && info.outsider && info.teams.length > 0 && !info.mine.length;
        const info = await manage.containerTeams(connector, project).catch(() => null);
        // In none of the project's teams, and no manager: the server would refuse, so the person is told before anything is written.
        if (nobody(info)) throw new Error(t('cde.team.err.none'));
        if (info && info.listed) { if (info.teams.length) fill(info, t('cde.team.choose')); }
        else if (info && ((info.manager ? info.teams.length : info.mine.length) > 1 || info.teams.some((x) => x.id === teamsKept()[key]))) fill(info, t('cde.team.own'));
        const value = () => (box.hidden ? '' : String(el.value || ''));
        return { el: box, value,
          /** The team chosen, kept for the next time in the project. */
          keep: () => { if (value()) keepTeam(key, value()); },
          /** Whether a team has to be chosen first, which is then said by the list. */
          missing: () => {
            note.hidden = true;
            if (box.hidden || !listed || value()) return false;
            say(none ? 'cde.team.ask.none' : 'cde.team.ask.several');
            return true;
          },
          /** Whether the refusal was about the team and the person can answer it; an error of its own when nobody here can. */
          wanted: async (err) => {
            const said = String((err && (err.detail || err.message)) || '');
            // The field says it (F290 a); an older server only in its words.
            const missing = !!err && err.status === 400 && (err.field ? err.field === 'team_id' : /\bteam_id\b/.test(said));
            const foreign = !!err && err.status === 403 && !!value() && /\bteam\b/i.test(said);
            if (!missing && !foreign) return false;
            const known = await manage.containerTeams(connector, project, { force: true }).catch(() => null);
            // Only a manager gives something to a team the person is not in, and the server says when the person is in none.
            const noTeam = known && known.listed ? !known.mine.length : /\bno team\b/.test(said);
            if (missing && noTeam && !(known && known.manager)) throw new Error(t('cde.team.err.none'));
            if (!known || !known.teams.length) throw new Error(t('cde.team.err.unknown'));
            const was = value();
            fill(known, t('cde.team.choose'));
            if (foreign && !known.listed) el.value = was; else if (!el.value && known.teams.length === 1) el.value = known.teams[0].id;
            say(foreign ? 'cde.team.err.foreign' : was ? 'cde.team.err.gone' : noTeam ? 'cde.team.ask.none' : 'cde.team.ask.several');
            return true;
          } };
      }

      /**
       * Send datasets dropped on a server's project or folder.
       * @param {any} target @param {string[]} ids
       */
      async function send(target, ids) {
        const at = whereOf(target); const sent = /** @type {string[]} */ ([]);
        if (!at) return sent;
        const { opencde, cdeSend } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        if (!connector) { toast(t('places.server.gone'), 'error'); return sent; }
        if (!opencde.signedIn(connector)) { toast(t('places.server.signin.first'), 'error'); return sent; }
        const c = await opencde.containersOf(connector);
        for (const id of ids) {
          const d = datasetOf(id);
          if (!d) continue;
          try {
            if (await (c && c.parts.includes('create') ? sendContainer : sendDocument)(opencde, cdeSend, connector, at, d)) sent.push(id);
          } catch (err) { if (!(err && err.name === 'AbortError') && !(await refusedFor(err, d.id))) fail(err); }
        }
        reload(at.projectRow);
        return sent;
      }

      /** The role the person gave and an AI's part in it, offered for a version's message (P-3046). @param {any} d @param {string} [since] */ const said = (d, since) => D.ensure(['recipes'], () => D.require('data/version-words').line(d, since));
      /** The files of a model's logbook go before the model (P-2647). */ const logbook = () => D.require('data/logbook-server');
      /** A new container in WIP at the folder's path, with its first version. */
      async function sendContainer(opencde, cdeSend, connector, at, d) {
        const tpl = await opencde.containerTemplate(connector, at.project).catch(() => null);
        const title = input(t('cde.container.title'), d.name, { 'data-server-title': '' });
        const path = input(t('cde.container.path'), at.path, { 'data-server-path': '' });
        const message = input(t('cde.container.message'), await said(d), { 'data-server-message': '' });
        const choice = await choiceFields(d);
        const fields = fieldInputs(tpl && tpl.data, {});
        const details = D.require('ui/datasets/server-fields').details(tpl && tpl.data);
        const team = await teamField(connector, at.project);
        const reviewed = reviewedFile(cdeSend, connector, at, d);
        let body = /** @type {any} */ ({}); let made = /** @type {any} */ (null); let files = /** @type {any} */ (null); let sent = '';
        const ok = await ask({
          title: t('cde.container.new.title', { name: d.name }), help: 'server',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'create' }, h('p', { class: 'dm-help', text: t('cde.container.new.hint', { server: connector.name }) }), team.el, title, path, fields.els, fields.preview, details.els, choice.els, message),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.container.new.send'), variant: 'primary', value: true, primary: true }],
        }, Object.assign({ title, path, fields: fields.els[0], message }, details.map), async () => {
          if ([team.missing(), !details.check(), !fields.check()].some(Boolean)) return false;
          const file = await reviewed(choice.value());
          if (!file) return;
          sent = file.name;
          body = { title: await cdeSend.wordsWith(d, file, String(title.value || '').trim() || d.name), path: String(path.value || '').trim() || '/', ...details.values() };
          const f = fields.value();
          if (Object.keys(f).length) body.fields = f;
          if (String(message.value || '').trim()) body.message = String(message.value).trim();
          if (team.value()) body.team_id = team.value();
          try { files = await logbook().before(opencde, connector, { project: at.project, path: body.path, team: body.team_id }, d, file); made = await opencde.createContainer(connector, at.project, body, file); } catch (err) { if (!(await team.wanted(err))) throw err; return false; }
        });
        if (!ok || !made) return;
        team.keep();
        const cont = made.container || {};
        const version = made.version || {};
        await cdeSend.remember(await reviewed(choice.value()), connector, cont.document_id || version.document_id, version.version_index || 1);
        await follow(opencde, connector, at, d, { documentId: String(cont.document_id || version.document_id || ''), versionIndex: Number(version.version_index) || 1, fileName: sent });
        toast(t('cde.container.new.done', { name: cont.information_id || body.title, server: connector.name }) + logbook().said(files) + await checked(opencde, connector, made.version, d, String(cont.document_id || version.document_id || '')));
        return true;
      }

      /** The server and the project a file goes to, by their names, for what the review says. @param {any} connector @param {any} at */
      async function placeSaid(connector, at) {
        const list = await D.require('api/families/opencde').projects(connector).catch(() => []);
        const project = list.find((/** @type {any} */ p) => p.project_id === at.project);
        return { connectorId: connector.id, server: connector.name, project: (project && project.name) || '' };
      }
      /**
       * The file as the review let it go, made once: when the server asks for something and the dialog comes again, the same file goes,
       * unless another choice was made. @returns {(choice: any) => Promise<any>} null when the person cancelled the review
       */
      function reviewedFile(cdeSend, connector, at, d) {
        let file = /** @type {any} */ (null); let sent = '';
        return async (choice) => {
          const what = JSON.stringify(choice);
          if (file && what === sent) return file;
          file = await cdeSend.fileOf(ctx, d, Object.assign({ where: await placeSaid(connector, at) }, choice));
          sent = what;
          if (file) planNote(await cdeSend.planTopicFor(connector, at.project, d, file));
          return file;
        };
      }

      /** What making the plan's own topic said, when it went wrong: the version goes unsigned (F268 a). @param {any} r */
      function planNote(r) { if (r && r.error) toast(t('controlplan.signature.notopic', { reason: r.error }), 'info'); }

      /** Without containers: the Documents API's own page asks for the project and the title. */
      async function sendDocument(opencde, cdeSend, connector, at, d) {
        const choice = await choiceFields(d);
        const chosen = (await opencde.projects(connector).catch(() => [])).find((/** @type {any} */ p) => p.project_id === at.project) || null; const opensOn = await opencde.opensOnProject(connector); const message = input(t('cde.container.message'), await said(d), { 'data-server-message': '' });
        const ok = await ui.dialog.open({
          title: t('cde.container.new.title', { name: d.name }), help: 'server',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'document' }, h('p', { class: 'dm-help', text: t('cde.container.document.hint', { server: connector.name }) }), chosen ? h('p', { class: 'dm-help', 'data-cde-page-project': '', text: cdeSend.pageProject(opensOn, chosen.name) }) : null, choice.els, message),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.container.new.send'), variant: 'primary', value: true, primary: true }],
        });
        if (ok !== true) return;
        const file = await cdeSend.fileOf(ctx, d, Object.assign({ where: await placeSaid(connector, at) }, choice.value()));
        if (!file) return;
        const version = await opencde.uploadDocument(connector, file, { projectId: at.project, message: await cdeSend.wordsWith(d, file, String(message.value || '').trim()), popup: cdeSend.askedPopup(ui) });
        if (!version) { toast(t('cde.send.cancelled'), 'info'); return; }
        // The server's page may have put it in another project than the one it was dropped on: the project that lists it counts.
        const docId = String(version.document_id || '');
        await cdeSend.remember(file, connector, docId, version.version_index || 1);
        const listed = docId ? await opencde.projectOfDocument(connector, docId, await opencde.projects(connector).catch(() => []), at.project) : null;
        await follow(opencde, connector, listed ? Object.assign({}, at, { project: listed.project_id }) : at, d, { documentId: docId, versionIndex: Number(version.version_index) || 1, fileName: file.name });
        toast(t('cde.send.done.document', { name: version.title || file.name, version: String(version.version_number || version.version_index) }) + cdeSend.landedElsewhere(listed, chosen) + await checked(opencde, connector, version, d, docId));
        return true;
      }

      /**
       * The dataset that went up points at the version it became (the row is then marked, and the next version builds on it), and
       * the sending is part of its history. A dataset from elsewhere keeps its own source and gets `cde` beside it.
       */
      async function follow(opencde, connector, at, d, v) {
        if (!v.documentId) return;
        const project = (await opencde.projects(connector).catch(() => [])).find((p) => p.project_id === at.project) || { project_id: at.project, name: '' };
        const cde = { connectorId: connector.id, connectorName: connector.name, host: opencde.hostOf(connector.baseUrl), projectId: at.project, projectName: project.name || '', kind: 'document', reference: `/documents/1.0/documents/${encodeURIComponent(v.documentId)}/versions/${encodeURIComponent(String(v.versionIndex))}/download`, documentId: v.documentId, versionIndex: v.versionIndex, ifcProject: null, ...(v.fileName ? { fileName: v.fileName } : {}), fetchedAt: new Date().toISOString() };
        const meta = await datasets.ensureOpen(d.id);
        await datasets.updateMeta(d.id, { source: D.require('data/two-homes').keep(d.source || { kind: 'local' }, cde) });
        try { await datasets.appendLog(meta, 'shared', { name: t('cde.send.log', { host: opencde.hostOf(connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('server-send', err); }
        // The own copy's document says which shared one it belongs to, for the person's other computer (P-2300).
        await D.require('data/home-link').write(connector, d.id);
      }

      /** What is said of a version the server has not checked in full (P-2679), with a space before it; followed while Hantera is shown, or with a button to ask with in a notice of its own when the consent was given for one time (P-2714). @param {any} opencde @param {any} connector @param {any} version @param {any} d @param {string} documentId */
      async function checked(opencde, connector, version, d, documentId) {
        const mode = store.get().mode; const follow = D.require('ui/datasets/check-follow');
        const what = { cde: { documentId, versionIndex: Number(version && version.version_index) || 1 }, name: d.name, datasetId: d.id, alive: () => store.get().mode === mode };
        const text = await follow.sent(ctx, opencde, connector, version, what);
        if (text && !(await follow.byItself(opencde, connector))) { follow.offer(ctx, opencde, connector, what, text); return ''; }
        return text ? ' ' + text : '';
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
            has('template') ? { id: 'server-template', label: t('cde.template'), icon: 'tags', onSelect: () => projectTemplate(node) } : null,
            has('template') ? { id: 'server-template-lists', label: t('cde.lists'), icon: 'list-checks', onSelect: () => templateOf('lists', node) } : null,
            has('template') && has('list') ? { id: 'server-template-check', label: t('cde.against'), icon: 'circle-check', onSelect: () => templateOf('check', node) } : null,
            has('trash') ? { id: 'server-trash-list', label: t('cde.trash'), icon: 'trash-2', onSelect: () => trash('list', node) } : null,
            has('handover') ? { id: 'server-handover', label: t('cde.handover'), icon: 'package', onSelect: () => projectHandover(node) } : null].concat(has('list') ? viewItems(at.projectRow) : []).filter(Boolean);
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
          if (may('share') || may('publish')) items.push({ id: 'server-reject', label: t('cde.container.reject'), icon: 'octagon-x', onSelect: () => reject(node) });
          if (may('revise')) items.push({ id: 'server-revise', label: t('cde.container.revise'), icon: 'rotate-ccw', onSelect: () => move(node, 'wip') });
        }
        // The lock (ADR 0035): taken or renewed by one who may write, released by its holder or a project's manager.
        if (info.container && actions && Array.isArray(info.parts) && info.parts.includes('lock')) {
          if (actions.includes('lock')) items.push({ id: 'server-lock', label: t(info.lock && info.lock.mine ? 'cde.lock.renew' : 'cde.lock.take'), icon: 'lock', onSelect: () => lock(node) });
          if (actions.includes('unlock') && info.lock) items.push({ id: 'server-unlock', label: t('cde.lock.release'), icon: 'key-round', onSelect: () => unlock(node) });
        }
        if (info.container && Array.isArray(info.parts) && (info.parts.includes('journal') || info.parts.includes('revisions'))) items.push({ id: 'server-journal', label: t('cde.container.journal'), icon: 'history', onSelect: () => journal(node) });
        if (info.container && Array.isArray(info.parts) && info.parts.includes('requirements')) items.push({ id: 'server-requirements', label: t('cde.req.container'), icon: 'list-checks', onSelect: () => containerRequirements(node) });
        // Into an information model without dragging: by the keyboard and on a phone too (G714).
        // The model decides who may (its actions, in the dialog): a container that is shared or published goes in as well.
        if (info.container && Array.isArray(info.parts) && info.parts.includes('information_models')) items.push({ id: 'server-to-model', label: t('cde.model.add'), icon: 'plus', onSelect: () => intoModel(node) });
        // The decision on the latest revision (L4): read by anyone in the project, recorded by its manager when the revision is shared
        // or published.
        if (info.container && Array.isArray(info.parts) && info.parts.includes('decision') && (info.state === 'shared' || info.state === 'published')) items.push({ id: 'server-decision', label: t('cde.decision'), icon: 'square-check', tip: t('permitreview.server.who'), onSelect: () => decision(node) });
        // The server names `trash` for a manager alone, and only while the document may go there; no server with the part leaves the action out.
        if (info.container && actions && actions.includes('trash') && Array.isArray(info.parts) && info.parts.includes('trash')) items.push({ id: 'server-trash', label: t('cde.trash.put'), icon: 'trash-2', onSelect: () => trash('put', node) });
        return items;
      }

      /** The views of a project's containers (F184 b): the folders of their paths, or groups by state, status, classification, type or team. */
      function viewItems(projectRow) {
        const views = D.has('ui/datasets/server-views') ? D.require('ui/datasets/server-views') : null;
        if (!views) return [];
        const now = views.viewOf(projectRow);
        return [{ separator: true, id: 'server-view', label: t('places.server.view') }].concat(views.VIEWS.map((v) => ({ id: 'server-view-' + v, label: t('places.server.view.' + v), checked: v === now, onSelect: () => { views.setView(projectRow, v); reload(projectRow); } })));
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
            await ui.dialog.open({ title: t('cde.decision.title', { name: node.label, revision: which }), help: 'server',
              body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'decision', 'data-server-decision': String(had.outcome || '') }, ...facts.map((x) => h('p', { text: x }))),
              actions: [{ label: t('common.close'), value: false, primary: true }] });
            return;
          }
          // One who may not write it is told so before the form, not by the server after it is filled in (P-2378).
          if (!(await c.opencde.manages(c.connector, at.project).catch(() => true))) {
            await ui.dialog.open({ title: t('cde.decision.title', { name: node.label, revision: which }), help: 'server',
              body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'decision', 'data-server-decision-who': '' }, h('p', { text: t('cde.decision.notyet') }), h('p', { text: t('permitreview.server.who') })),
              actions: [{ label: t('common.close'), value: false, primary: true }] });
            return;
          }
          const caseNumber = input(t('cde.decision.case'), '', { 'data-server-decision-case': '', maxlength: '100' });
          const outcome = select(t('cde.decision.outcome'), c.opencde.DECISION_OUTCOMES.map((o) => ({ value: o, label: t('cde.decision.outcome.' + o) })), 'granted', { 'data-server-decision-outcome': '' });
          const date = input(t('cde.decision.date'), D.require('ui/i18n').formatDate(), { type: 'date', 'data-server-decision-date': '' });
          const authority = input(t('cde.decision.authority'), '', { 'data-server-decision-authority': '', maxlength: '200' });
          const note = input(t('cde.decision.note'), '', { rows: '3', 'data-server-decision-note': '' });
          const ok = await ask({
            title: t('cde.decision.title', { name: node.label, revision: which }), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'decision' }, h('p', { class: 'dm-help', text: t('cde.decision.hint') }), caseNumber, outcome, date, authority, note),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.decision.go'), variant: 'primary', value: true, primary: true }],
          }, { case_number: caseNumber, outcome, decided_on: date, authority, note }, () => c.opencde.recordDecision(c.connector, at.project, at.doc, revId, { case_number: caseNumber.value, outcome: outcome.value, decided_on: date.value, authority: authority.value, note: note.value }, got.etag));
          if (!ok) return;
          toast(t('cde.decision.done', { name: node.label, revision: which }));
        } catch (err) {
          if (err && err.status === 409) toast(t('cde.decision.exists'), 'error');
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
          const list = await c.opencde.containersIn(c.connector, at.project);
          const revs = new Map();
          if (caps.parts.includes('revisions')) {
            for (const x of list.slice(0, TEAM_REVISIONS)) revs.set(x.document_id, await c.opencde.containerList(c.connector, at.project, x.document_id, 'revisions').catch(() => null));
          }
          const rows = cdeLists.boundaryRows(list, caps.parts.includes('revisions') ? (id) => (revs.has(id) ? revs.get(id) : null) : undefined);
          const teams = cdeLists.teamsOf(rows);
          const meta = await datasets.create({ name: t('cde.teams.name', { project: node.label || at.project }), columns: cdeLists.BOUNDARY.map((x) => Object.assign({}, x)), rows,
            description: t('cde.teams.description', { n: rows.length, teams: teams.filter((x) => x.id).length }),
            source: { kind: 'derived', cdeList: Object.assign(await readFrom(c, at, node), { what: 'teams', at: new Date().toISOString() }) } });
          toast(t('cde.teams.done', { n: rows.length, teams: teams.filter((x) => x.id).length, changed: teams.reduce((m, x) => m + x.changed, 0) }));
          store.set({ selectedId: meta.id });
        } catch (err) { fail(err); }
      }

      /**
       * Where a table read from the server came from, in names a person knows (J136): the server, the project and the model.
       * @param {any} c what `signedIn` gave @param {any} at @param {any} node the project's or the model's row
       */
      async function readFrom(c, at, node) {
        const project = at.model ? (await c.opencde.projects(c.connector).catch(() => [])).find((p) => p.project_id === at.project) : { name: node.label };
        return Object.assign({ connectorId: at.pl.connectorId, connectorName: c.connector.name, projectId: at.project, projectName: (project && project.name) || '' }, at.model ? { model: at.model, modelName: node.label || '' } : {});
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
            source: { kind: 'derived', cdeList: Object.assign(await readFrom(c, at, node), { what: 'element_status', next: got.next, at: new Date().toISOString() }) } });
          toast(t('cde.status.done', { n: rows.length, entries: got.entries.length }));
          store.set({ selectedId: meta.id });
        } catch (err) { fail(err); }
      }

      /** A model's geodata layers, from all its containers, as one dataset of layers that opens on the map (P-533). @param {any} node */
      async function modelLayers(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        let handle = null;
        try {
          const { reader, columns } = await D.ensure(['sources', 'plan'], () => ({ reader: D.require('api/families/opencde-model-layers'), columns: D.require('data/plan-delivery').LAYER_COLUMNS }));
          handle = await datasets.createEmpty({ name: t('cdegeo.model.name', { model: node.label || at.model }), columns: columns.map((x) => Object.assign({}, x)), kind: 'layers',
            source: { kind: 'derived', cdeList: Object.assign(await readFrom(c, at, node), { what: 'geodata_layers', at: new Date().toISOString() }) } });
          const got = await reader.read(c.connector, await c.opencde.capabilities(c.connector), at.project, at.model, { onRows: (rows) => datasets.appendImportRows(handle, rows) });
          if (!got.lager.length) { datasets.abortImport(handle); toast(t('cdegeo.model.none'), 'info'); return; }
          const layers = { filer: got.filer, lager: got.lager, tomma: got.tomma };
          handle.meta.layers = layers;
          await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['layers', JSON.stringify(layers)]);
          const open = handle; handle = null;
          const meta = await datasets.finishImport(open, {});
          const facts = { n: got.lager.length, m: base.i18n.formatNumber(got.features) };
          toast(t(got.truncated ? 'cdegeo.model.truncated' : 'cdegeo.model.done', facts), got.truncated ? 'warn' : 'ok');
          store.set({ selectedId: meta.id });
        } catch (err) { if (handle) datasets.abortImport(handle); fail(err); }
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
              title: t('cde.handover.title', { name: node.label || at.project }), help: 'server',
              body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'handover', 'data-server-handover-state': s.state }, ...facts.map((x) => h('p', { text: x })), listOf('handed_over', s.handed_over), listOf('not_handed_over', s.not_handed_over)),
              actions: [{ label: t('common.close'), value: false }],
            });
            return;
          }
          const may = Array.isArray(s.actions) && s.actions.includes('close');
          if (!may) {
            await ui.dialog.open({ title: t('cde.handover.title', { name: node.label || at.project }), help: 'server', body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'handover', 'data-server-handover-state': 'open' }, h('p', { text: t('cde.handover.open') })), actions: [{ label: t('common.close'), value: false }] });
            return;
          }
          const later = new Date(); later.setFullYear(later.getFullYear() + 10);
          const retain = input(t('cde.handover.retain_until'), D.require('ui/i18n').formatDate(later), { type: 'date', 'data-server-handover-retain': '', help: t('cde.handover.retain_until.help') });
          const reason = input(t('cde.handover.reason'), '', { rows: '2', 'data-server-handover-reason': '' });
          const caps = await c.opencde.containersOf(c.connector);
          const models = caps && caps.parts.includes('information_models') ? await c.opencde.informationModels(c.connector, at.project).catch(() => []) : [];
          const model = models.length ? select(t('cde.handover.model'), [{ value: '', label: t('cde.handover.model.all') }].concat(models.map((m) => ({ value: m.model_id, label: m.name || m.model_id }))), '', { 'data-server-handover-model': '' }) : null;
          let done = /** @type {any} */ (null);
          const ok = await ask({
            title: t('cde.handover.title', { name: node.label || at.project }), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'handover', 'data-server-handover-state': 'open' }, h('p', { class: 'dm-help', text: t('cde.handover.hint') }), retain, reason, model),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.handover.close'), variant: 'primary', value: true, primary: true }],
          }, { retain_until: retain, reason, model_id: model }, async () => {
            const body = { retain_until: String(retain.value || '').trim() };
            if (String(reason.value || '').trim()) body.reason = String(reason.value).trim();
            if (model && model.value) body.model_id = model.value;
            done = await c.opencde.closeProject(c.connector, at.project, body, got.etag);
          });
          if (!ok) return;
          const r = done.data || {};
          toast(t('cde.handover.done', { n: Array.isArray(r.handed_over) ? r.handed_over.length : 0, m: Array.isArray(r.not_handed_over) ? r.not_handed_over.length : 0 }));
        } catch (err) { fail(err); }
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
          info.geo ? { id: 'server-model-layers', label: t('cdegeo.model.layers'), icon: 'layers', onSelect: () => modelLayers(node) } : null,
          // Only a manager may delete a model, and only a manager publishes: the same person approves the whole of it (K12).
          actions.includes('delete') && Array.isArray(info.parts) && info.parts.includes('transitions') ? { id: 'server-model-publish', label: t('cde.model.publish'), icon: 'circle-check', onSelect: () => publishModel(node) } : null,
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
       * A new requirement, PIR for the project or EIR for a team that delivers, with its check. The teams to choose from are the
       * project's, or with an older server those its containers name, and the IDS containers are the project's; the server says who may (a manager) and refuses a code it has (409).
       */
      async function newRequirement(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        if (at.org) return newOrgRequirement(node, at, c);
        try {
          const caps = await c.opencde.containersOf(c.connector);
          const all = caps && caps.parts.includes('list') ? await c.opencde.api(c.connector, caps.url('list', at.project)) : [];
          // The project's teams where the server lists them for every member, the person's own first; else those the containers name.
          const listed = await D.require('api/families/opencde-manage').memberTeams(c.connector, at.project);
          const teams = new Map((listed || []).map((x) => [x.id, x.name]));
          if (!listed) for (const x of Array.isArray(all) ? all : []) if (x.team && x.team.team_id) teams.set(x.team.team_id, x.team.name || x.team.team_id);
          const idsFiles = (Array.isArray(all) ? all : []).filter((x) => { const f = x.latest_version && Array.isArray(x.latest_version.files) && x.latest_version.files[0]; return f && /\.ids$/i.test(String(f.file_name)); });
          const level = select(t('cde.req.level'), [{ value: 'PIR', label: t('cde.req.level.PIR') }, { value: 'EIR', label: t('cde.req.level.EIR') }], 'PIR', { 'data-server-req-level': '' });
          const team = select(t('cde.container.team'), Array.from(teams, ([value, label]) => ({ value, label })), teams.size ? teams.keys().next().value : '', { 'data-server-req-team': '' });
          // The team is the one that delivers: only EIR has one.
          const ofTeam = () => { team.hidden = level.value !== 'EIR'; };
          level.addEventListener('change', ofTeam); ofTeam();
          const code = input(t('cde.req.code'), '', { 'data-server-req-code': '' });
          const title = input(t('cde.container.title'), '', { 'data-server-req-title': '' });
          const description = input(t('cde.container.description'), '', { 'data-server-description': '', rows: '3' });
          const ids = select(t('cde.req.ids'), idsFiles.map((x) => ({ value: x.document_id, label: x.information_id || x.title || x.document_id })), idsFiles.length ? idsFiles[0].document_id : '', { 'data-server-req-ids': '' });
          const picker = checkPicker(caps, true, ids);
          const types = input(t('cde.req.types'), '', { 'data-server-req-types': '' });
          const classes = input(t('cde.req.classes'), '', { 'data-server-req-classes': '' });
          let body = /** @type {any} */ ({});
          const ok = await ask({
            title: t('cde.req.new'), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'req-new' }, h('p', { class: 'dm-help', text: t('cde.req.hint') }), level, team, code, title, description, ...picker.fields, types, classes),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          }, { level, team_id: team, code, title, description, check: picker.kind, container_types: types, classifications: classes }, async () => {
            body = { level: level.value, code: String(code.value || '').trim(), title: String(title.value || '').trim(), check: picker.check() };
            if (level.value === 'EIR') body.team_id = team.value;
            if (String(description.value || '').trim()) body.description = String(description.value).trim();
            if (list(types.value).length) body.container_types = list(types.value);
            if (list(classes.value).length) body.classifications = list(classes.value);
            await c.opencde.createRequirement(c.connector, at.owner, body);
          });
          if (!ok) return;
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
          // An asset belongs to an AIR alone; an OIR holds for all the organisation's projects (J109).
          const assetShown = () => { asset.hidden = level.value !== 'AIR'; };
          level.addEventListener('change', assetShown); assetShown();
          const code = input(t('cde.req.code'), '', { 'data-server-req-code': '' });
          const title = input(t('cde.container.title'), '', { 'data-server-req-title': '' });
          const description = input(t('cde.container.description'), '', { 'data-server-description': '', rows: '3' });
          const caps = await c.opencde.containersOf(c.connector);
          const withIds = !!(caps && caps.parts.includes('requirement_ids'));
          const idsFile = withIds ? idsFileField() : null;
          const picker = checkPicker(caps, withIds, idsFile, true);
          const types = input(t('cde.req.types'), '', { 'data-server-req-types': '' });
          const classes = input(t('cde.req.classes'), '', { 'data-server-req-classes': '' });
          let body = /** @type {any} */ ({}); let made = /** @type {any} */ (null);
          const ok = await ask({
            title: t('cde.req.new'), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'req-new' }, h('p', { class: 'dm-help', text: t(withIds ? 'cde.req.org.hint.ids' : 'cde.req.org.hint') }), level, asset, code, title, description, ...picker.fields, types, classes),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          }, { level, asset_id: asset, code, title, description, check: picker.kind, container_types: types, classifications: classes }, async () => {
            body = { level: level.value, code: String(code.value || '').trim(), title: String(title.value || '').trim(), check: picker.check() };
            if (level.value === 'AIR') body.asset_id = asset.value;
            if (String(description.value || '').trim()) body.description = String(description.value).trim();
            if (list(types.value).length) body.container_types = list(types.value);
            if (list(classes.value).length) body.classifications = list(classes.value);
            made = await c.opencde.createRequirement(c.connector, at.owner, body);
          });
          if (!ok) return;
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
          let changes = /** @type {any} */ ({});
          const ok = await ask({
            title: t('cde.req.edit.title', { code: r.code || at.requirement }), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'req-edit' }, title, description, types, classes),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          }, { title, description, container_types: types, classifications: classes }, async () => {
            changes = {};
            if (String(title.value || '').trim() !== (r.title || '')) changes.title = String(title.value || '').trim();
            if (String(description.value || '').trim() !== (r.description || '')) changes.description = String(description.value || '').trim();
            if (JSON.stringify(list(types.value)) !== JSON.stringify(r.container_types || [])) changes.container_types = list(types.value);
            if (JSON.stringify(list(classes.value)) !== JSON.stringify(r.classifications || [])) changes.classifications = list(classes.value);
            if (Object.keys(changes).length) await c.opencde.updateRequirement(c.connector, at.owner, at.requirement, changes, one.etag);
          });
          if (!ok || !Object.keys(changes).length) return;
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
                  const set = (reason) => c.opencde.setRequirement(c.connector, at.project, at.doc, r.requirement_id, sw.checked, reason);
                  if (sw.checked) await set('');
                  else {
                    const why = input(t('cde.req.reason'), '', { 'data-server-reason': '', rows: '2' });
                    const gone = await ask({ title: t('cde.req.notapply', { code: r.code }), size: 'sm', body: h('div', { 'data-server-dialog': 'req-reason' }, why), actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }] }, { reason: why }, async () => {
                      const reason = String(why.value || '').trim();
                      if (!reason) { why.error = t('cde.req.reason.empty'); return false; }
                      await set(reason);
                    });
                    if (!gone) { sw.checked = true; return; }
                  }
                } catch (err) { fail(err); }
                await draw().catch(fail);
              });
            }
            return h('li', { class: 'dm-stack-xs', 'data-server-req': r.requirement_id, 'data-server-req-status': r.applies === false ? 'removed' : (r.status || 'not_checked') },
              h('strong', { text: [r.code, r.title].filter(Boolean).join(' ') }), h('span', { class: 'dm-small', text: line }), findingsOf(r), sw);
          });
          base.replace(body,
            h('p', { class: 'dm-help', text: data.frozen ? t('cde.req.frozen', { code: rev.code || '', when: when(data.frozen_at) }) : t(may ? 'cde.req.open' : 'cde.req.open.others', { n: rev.number || '' }) }),
            rows.length ? h('ul', { class: 'dm-list', 'data-server-reqs': String(rows.length) }, rows) : h('p', { class: 'dm-help', text: t('cde.req.empty') }));
        };
        try {
          await draw();
          await ui.dialog.open({ title: t('cde.req.container.title', { name: node.label }), help: 'server', body, actions: [{ label: t('common.close'), value: true, primary: true }] });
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

      /**
       * The team of a container or an information model that is there, for a project's manager, who alone changes it (Dataregium's
       * F235 a): the project's teams, or none; null for anyone else. @param {any} connector @param {string} project @param {any} thing
       */
      async function heldTeam(connector, project, thing) {
        const known = await D.require('api/families/opencde-manage').containerTeams(connector, project).catch(() => null);
        const held = thing.team && thing.team.team_id ? String(thing.team.team_id) : '';
        const teams = known && known.manager ? known.teams.slice() : [];
        if (!teams.length) return null;
        if (held && !teams.some((x) => x.id === held)) teams.unshift({ id: held, name: String(thing.team.name || held) });
        const el = select(t('cde.container.team'), [{ value: '', label: t('cde.team.nobody') }].concat(teams.map((x) => ({ value: x.id, label: x.name }))), held, { help: t(known.all ? 'cde.team.help' : 'cde.team.help.some'), 'data-server-team': '' });
        return { el, changes: () => (el.value !== held ? { team_id: el.value || null } : {}) };
      }

      /**
       * A model's name and description, asked for and handed to `go`, which sends them (see `ask`).
       * @returns {Promise<boolean>} false when the person cancelled
       */
      async function modelForm(kind, title, values, team, go) {
        const name = input(t('cde.model.name'), values.name || '', { 'data-server-model-name': '' });
        const description = input(t('cde.container.description'), values.description || '', { 'data-server-description': '', rows: '3' });
        return ask({
          title, help: 'server',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': kind }, h('p', { class: 'dm-help', text: t('cde.model.hint') }), team ? team.el : null, name, description),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
        }, { name, description, team_id: team && team.el }, async () => {
          const form = { name: String(name.value || '').trim(), description: String(description.value || '').trim() };
          if (!form.name) { name.error = t('cde.field.name.empty'); return false; }
          return go(form);
        });
      }

      /** A new information model in the project; the server gives it the person's team, or the one chosen, as for containers. */
      async function newModel(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const team = await teamField(c.connector, at.project);
          let name = '';
          const ok = await modelForm('model-new', t('cde.model.new'), {}, team, async (form) => {
            if (team.missing()) return false;
            const body = { name: form.name };
            if (form.description) body.description = form.description;
            if (team.value()) body.team_id = team.value();
            try {
              const made = await c.opencde.createModel(c.connector, at.project, body);
              name = (made.data && made.data.name) || form.name;
            } catch (err) { if (!(await team.wanted(err))) throw err; return false; }
          });
          if (!ok) return;
          team.keep();
          toast(t('cde.model.new.done', { name }));
        } catch (err) { fail(err); }
        reload(modelsRow(at));
      }

      /** Change a model's name, description and, for a manager, its team, under If-Match with the ETag just read. */
      async function editModel(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const one = await c.opencde.informationModel(c.connector, at.project, at.model);
          const m = one.data || {};
          const team = await heldTeam(c.connector, at.project, m);
          let done = '';
          await modelForm('model-edit', t('cde.model.edit.title', { name: m.name || at.model }), m, team, async (form) => {
            const changes = /** @type {any} */ (team ? team.changes() : {});
            if (form.name !== m.name) changes.name = form.name;
            if (form.description !== (m.description || '')) changes.description = form.description;
            if (!Object.keys(changes).length) return;
            await c.opencde.updateModel(c.connector, at.project, at.model, changes, one.etag);
            done = form.name;
          });
          if (!done) return;
          toast(t('cde.container.edit.done', { name: done }));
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

      /** The project's models to choose among for a container; without any, the form for a new one, which the container then goes into. */
      async function intoModel(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const of = () => c.opencde.informationModels(c.connector, at.project);
          let models = await of();
          if (!models.length) { await newModel(node); models = await of(); }
          if (!models.length) return;
          models = models.filter((m) => !Array.isArray(m.actions) || m.actions.includes('add'));
          if (!models.length) { toast(t('cde.model.add.role'), 'error'); return; }
          const model = select(t('cde.model.choose'), models.map((m) => ({ value: String(m.model_id), label: String(m.name || m.model_id) })), String(models[0].model_id), { 'data-server-into-model': '' });
          const ok = await ui.dialog.open({ title: t('cde.model.add.title', { name: node.label }), size: 'sm', help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'into-model' }, h('p', { class: 'dm-help', text: t('cde.model.hint') }), model),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.model.add.ok'), variant: 'primary', value: true, primary: true }] });
          if (ok === true) await member({ id: at.projectRow + '|m|' + model.value }, true, at.doc);
        } catch (err) { fail(err); }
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
          // A model's journal names its containers as the tree does, not by the server's ids (J108).
          const names = new Map();
          if (forModel && Array.isArray(rows) && rows.some((j) => j.document_id)) for (const x of await c.opencde.containersIn(c.connector, at.project).catch(() => [])) names.set(String(x.document_id), x.identifier || x.title || '');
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
              const offer = () => {
                if (!box.querySelector('[data-server-sign]')) {
                  box.appendChild(ui.button({ label: t('cde.signature.sign'), icon: 'circle-check', size: 'sm', title: t('cde.signature.sign.hint'), 'data-server-sign': String(r.revision_id), onClick: async (ev) => {
                    const btn = /** @type {any} */ (ev.currentTarget);
                    btn.setAttribute('loading', '');
                    try { await kpl.signRevision(c.connector, at.project, at.doc, r.revision_id); btn.remove(); await show(); toast(t('cde.signature.signed', { n: r.number })); } catch (err) { btn.removeAttribute('loading'); fail(err); }
                  } }));
                }
              };
              if (!sig) { line.setAttribute('data-server-signature', 'none'); line.textContent = t('cde.signature.unsigned'); offer(); return; }
              const v = await kpl.verifyRevision(sig, keyList, { documentId: at.doc, revisionId: r.revision_id });
              const s = v.signed || {};
              line.setAttribute('data-server-signature', v.state);
              line.textContent = v.state === 'valid'
                ? t('cde.signature.valid', { status: String(s.status || ''), state: s.state ? t('places.server.state.' + s.state) : '', when: when(s.signed_at), who: String((s.user && (s.user.name || s.user.id)) || '') })
                : t('cde.signature.' + v.state, { reason: v.reason || '' });
              // The server signs a revision once in each state: one signed as shared and published since is not signed as published (P-2517).
              if (v.state === 'valid' && s.state && s.state !== r.state) {
                line.setAttribute('data-server-signature', 'earlier');
                line.textContent += ' ' + t('cde.signature.earlier', { state: t('places.server.state.' + s.state), now: t('places.server.state.' + r.state) });
                offer();
              }
            };
            show();
            return box;
          };
          const revList = Array.isArray(revisions) && revisions.length ? h('ul', { class: 'dm-list dm-xs', 'data-server-revisions': String(revisions.length) }, revisions.map((r) => h('li', { class: 'dm-small' }, h('div', { text: [t('cde.container.revision', { n: r.number }), r.code || '', r.status || '', r.state ? t('places.server.state.' + r.state) : '', when(r.published_at || r.shared_at || r.opened_at || r.created_at)].filter(Boolean).join(' · ') }), signatureOf(r)))) : null;
          const line = (j) => [when(j.at), j.username || '', (base.i18n.has('cde.journal.' + j.action) ? t('cde.journal.' + j.action) : String(j.action || '')), j.outcome && base.i18n.has('cde.journal.outcome.' + j.outcome) ? t('cde.journal.outcome.' + j.outcome) : '', j.from_state && j.to_state ? (j.action === 'rejected' ? t('places.server.state.' + j.from_state) : `${t('places.server.state.' + j.from_state)} → ${t('places.server.state.' + j.to_state)}`) : '', j.status ? t('cde.journal.status', { status: j.status }) : '', j.version_index ? t('opencde.file.version', { n: j.version_index }) : '', j.document_id && forModel ? names.get(String(j.document_id)) || t('cde.journal.container.gone') : '', j.reason || ''].filter(Boolean).join(' · ');
          const list = Array.isArray(rows) && rows.length ? h('ul', { class: 'dm-list dm-xs', 'data-server-journal': String(rows.length) }, rows.map((j) => h('li', { class: 'dm-small', text: line(j) }))) : h('p', { class: 'dm-help', text: t('cde.journal.none') });
          await ui.dialog.open({
            title: t(forModel ? 'cde.model.journal.title' : 'cde.container.journal.title', { name: node.label }), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'journal' }, revList ? h('h4', { text: t('cde.container.revisions') }) : null, revList, h('h4', { text: t('cde.container.journal') }), list),
            actions: [{ label: t('common.close'), value: true, primary: true }],
          });
        } catch (err) { fail(err); }
      }

      /** Change a container's title, path and identifier fields, and for a manager its team, under If-Match. */
      async function edit(node) {
        const at = whereOf(node);
        const { opencde } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        try {
          const [one, tpl] = await Promise.all([opencde.container(connector, at.project, at.doc), opencde.containerTemplate(connector, at.project).catch(() => null)]);
          const c = one.data || {};
          const team = await heldTeam(connector, at.project, c);
          const title = input(t('cde.container.title'), c.title || '', { 'data-server-title': '' });
          const path = input(t('cde.container.path'), c.path || '/', { 'data-server-path': '' });
          const description = input(t('cde.container.description'), c.description || '', { 'data-server-description': '', rows: '3' });
          const fields = fieldInputs(tpl && tpl.data, c.fields || {});
          // What the fields show as the form opens: under another template than the container's own they lack its values, which stay
          // until a field is changed.
          const shown = JSON.stringify(fields.value());
          const details = D.require('ui/datasets/server-fields').details(tpl && tpl.data, c);
          let done = '';
          await ask({
            title: t('cde.container.edit.title', { name: c.information_id || c.title || at.doc }), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'edit' }, title, path, description, details.els, team ? team.el : null, fields.els, fields.preview),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }],
          }, Object.assign({ title, path, description, team_id: team && team.el, fields: fields.els[0] }, details.map), async () => {
            if (!details.check()) return false;
            const changes = details.changes();
            const next = { title: String(title.value || '').trim(), path: String(path.value || '').trim() || '/', description: String(description.value || '') };
            for (const k of Object.keys(next)) if (next[k] !== (c[k] || (k === 'path' ? '/' : ''))) changes[k] = next[k];
            // Parts that are changed have to make an identifier: the server takes no container's away.
            if (JSON.stringify(fields.value()) !== shown && !fields.check(true)) return false;
            const f = fields.value();
            if (JSON.stringify(f) !== shown) changes.fields = f;
            if (team) Object.assign(changes, team.changes());
            if (!Object.keys(changes).length) return;
            await opencde.updateContainer(connector, at.project, at.doc, changes, one.etag);
            done = next.title || at.doc;
          });
          if (!done) return;
          toast(t('cde.container.edit.done', { name: done }));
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
            title: t('cde.search.title', { name: node.label }), help: 'server',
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
        const dialog = {
          title: t(held && held.mine ? 'cde.lock.renew.title' : 'cde.lock.take.title', { name: node.label }), help: 'server',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'lock' }, h('p', { class: 'dm-help', text: t('cde.lock.hint') }), minutes, note),
          actions: [{ label: t('common.cancel'), value: false }, { label: t(held && held.mine ? 'cde.lock.renew.go' : 'cde.lock.take.go'), variant: 'primary', value: true, primary: true }],
        };
        try {
          let done = /** @type {any} */ (null);
          if (!(await ask(dialog, { minutes, note }, async () => { done = await c.opencde.lockContainer(c.connector, at.project, at.doc, { minutes: Number(minutes.value), note: String(note.value || '') }); }))) return;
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
            title: t('cde.lock.override.title', { name: node.label }), help: 'server',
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

      /** The moves of a revision (ui/datasets/server-revisions): shared, published, new, refused, and a whole model approved. */
      const revisions = async () => { await family(); return D.require('ui/datasets/server-revisions').create({ ui, whereOf, signedIn, ask, toast, fail, reload }); };
      const move = async (node, to) => (await revisions()).move(node, to);
      const reject = async (node) => (await revisions()).reject(node);
      const publishModel = async (node) => (await revisions()).publishModel(node);
      /** The project's template for information containers, and another for its manager (P-170). */
      const projectTemplate = (node) => templateOf('choose', node);
      /** @param {'choose'|'lists'|'check'} what the template chosen, its own code lists written, or the containers held against it @param {any} node the project's row */
      async function templateOf(what, node) { await family(); return D.require('ui/datasets/server-template').create({ ctx, whereOf, signedIn, ask, toast, fail, reload })[what](node); }

      /** The project's trash on the server (P-2741). @param {'put'|'list'} what @param {any} node */
      async function trash(what, node) { await family(); return D.require('ui/datasets/server-trash').create({ ctx, whereOf, signedIn, ask, toast, fail, reload })[what](node); }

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
        if (!cde || !cde.documentId) return null;
        const { opencde } = await family();
        const connector = await connectors.get(cde.connectorId);
        if (!connector) { toast(t('cde.err.noconnector', { host: cde.host || '' }), 'error'); return null; }
        const c = await opencde.containersOf(connector).catch(() => null);
        let container = false;
        if (c && c.parts.includes('versions')) container = !!(await opencde.container(connector, cde.projectId, cde.documentId).catch(() => null));
        return sendVersion({ pl: { connectorId: cde.connectorId }, project: cde.projectId, doc: cde.documentId, projectRow: '' }, ds.name, { datasetId: ds.id, dataset: options.brief ? ds : null, container, format: options.format || '', brief: !!options.brief });
      }
      /**
       * The model as the next version of its own copy on the server of the person's own computer (P-2301), or as a new document there the
       * first time: a few words, the review, and nothing of the server's pages. That home then is the one in use; the shared one stays
       * beside it (data/two-homes). @param {any} ds @param {any} connector signed in @returns {Promise<boolean>} whether a version was made
       */
      async function saveOwn(ds, connector) {
        const homes = D.require('data/two-homes'); const at = (cde) => !!(cde && cde.documentId && cde.connectorId === connector.id);
        if (at(ds.source && ds.source.cde)) return !!(await newVersionOf(ds, { brief: true }));
        const other = homes.otherOf(ds);
        if (!at(other)) return !!(await firstOwn(ds, connector));
        if (await newVersionOf(await homes.change(ds.id), { brief: true })) return true;
        // Nothing went: the home in use is the one it was, unless conflicts with the own copy now wait to be settled.
        const state = await D.require('data/work-copies').facts(await datasets.get(ds.id));
        if (!state || state.state !== 'conflict') await homes.change(ds.id);
        return false;
      }
      /** The model as a new document on the own server, in the project chosen. @param {any} ds @param {any} connector */
      async function firstOwn(ds, connector) {
        const { opencde, cdeSend } = await family();
        try {
          const c = await opencde.containersOf(connector); const list = await opencde.projects(connector);
          if (!list.length) { toast(t('ownsave.noproject', { server: connector.name }), 'error'); return null; }
          const project = /** @type {any} */ (h('dm-select', { label: t('opencde.project'), 'data-server-project': '' }));
          project.options = list.map((p) => ({ value: p.project_id, label: p.name || p.project_id })); project.value = list[0].project_id;
          const message = input(t('cde.container.message'), await said(ds), { 'data-server-message': '' });
          const where = () => ({ pl: { connectorId: connector.id }, project: String(project.value), path: '/' });
          if (!c || !c.parts.includes('create')) { await sendDocument(opencde, cdeSend, connector, where(), ds); return true; }
          const reviewed = reviewedFile(cdeSend, connector, where(), ds); const own = services.exporter.ownChoice(ds, { geometry: false });
          let file = /** @type {any} */ (null); let made = /** @type {any} */ (null); let files = /** @type {any} */ (null);
          const ok = await ask({ title: t('ownsave.first.title', { name: ds.name }), help: 'server',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'own' }, h('p', { class: 'dm-help', text: t('ownsave.first.hint', { server: connector.name }) }), project, message),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }] }, { message }, async () => {
            file = await reviewed(own); if (!file) return;
            const words = String(message.value || '').trim();
            files = await logbook().before(opencde, connector, { project: where().project, path: '/' }, ds, file);
            made = await opencde.createContainer(connector, where().project, Object.assign({ title: await cdeSend.wordsWith(ds, file, ds.name), path: '/' }, words ? { message: words } : {}), file);
          });
          if (!ok || !made) return null;
          const id = String((made.container && made.container.document_id) || (made.version && made.version.document_id) || ''); const n = Number(made.version && made.version.version_index) || 1;
          await cdeSend.remember(file, connector, id, n);
          await follow(opencde, connector, where(), ds, { documentId: id, versionIndex: n, fileName: file.name });
          toast(t('cde.container.new.done', { name: ds.name, server: connector.name }) + logbook().said(files) + await checked(opencde, connector, made.version, ds, id));
          return made;
        } catch (err) { if (!(err && err.name === 'AbortError') && !(await refusedFor(err, ds.id))) fail(err); return null; }
      }
      /**
       * What a dataset holds goes up as the next version of the same file in another project (P-382, data/same-file), on the version
       * found there: a version that came since is refused or merged by the server. The dataset stays a copy of its own document.
       * @param {any} ds @param {any} place @returns {Promise<boolean>} whether a version was made
       */
      async function copyTo(ds, place) {
        return !!(await sendVersion({ pl: { connectorId: place.connectorId }, project: place.projectId, doc: place.documentId, projectRow: '' }, `${place.title} (${place.project})`, { dataset: ds, container: place.container, copyOn: place.version }));
      }
      async function sendVersion(at, label, info) {
        const node = { label };
        let d = info.dataset || (info.datasetId ? datasetOf(info.datasetId) : null);
        if (!at || !d) return;
        const { opencde, cdeSend } = await family();
        const connector = await connectors.get(at.pl.connectorId);
        const copyOf = !info.copyOn && !!(d.source && d.source.cde && d.source.cde.documentId === at.doc && d.source.cde.connectorId === at.pl.connectorId);
        if (copyOf && connector) {
          try { d = await D.require('ui/share/version-guard').joined(ctx, connector, d, false); } catch (err) { fail(err); return; }
          if (!d) return;
        }
        const choice = await choiceFields(d, info.format, true);
        // Saving on the own server asks for the words alone; the pictures that stay behind are told all the same.
        if (info.brief) choice.els = choice.els.slice(2);
        // What was chosen when the copy was merged stands there, to be read and changed before it goes (P-3060).
        const copy = !info.copyOn && d.source && d.source.cde && d.source.cde.documentId === at.doc ? d.source.cde : {};
        const offered = [copy.chose, await said(d, copy.fetchedAt)].filter(Boolean).join('\n');
        const message = input(t('cde.container.message'), offered, Object.assign({ 'data-server-message': '' }, offered ? { type: 'textarea', rows: copy.chose ? '4' : '2' } : {}));
        const dialog = {
          title: t('cde.container.version.title', { name: node.label }), help: 'server',
          body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'version' }, h('p', { class: 'dm-help', text: t(info.copyOn ? 'samefile.send.hint' : info.brief ? 'ownsave.version.hint' : 'cde.container.version.hint', { name: d.name, server: connector.name, n: String(info.copyOn || (d.source && d.source.cde && d.source.cde.versionIndex) || '?') }) }), choice.els, message),
          actions: [{ label: t('common.cancel'), value: false }, { label: t(info.brief ? 'common.save' : 'cde.container.new.send'), variant: 'primary', value: true, primary: true }],
        };
        try {
          const own = !!(d.source && d.source.cde && d.source.cde.documentId === at.doc);
          const base = info.copyOn || (own ? d.source.cde.versionIndex : undefined);
          const reviewed = reviewedFile(cdeSend, connector, at, d);
          let file = /** @type {any} */ (null); let version = /** @type {any} */ (null); let files = /** @type {any} */ (null);
          const ok = await ask(dialog, { message }, async () => {
            file = await reviewed(Object.assign(choice.value(), { versionOf: own, to: { kind: 'server', connectorId: connector.id, documentId: String(at.doc) } }));
            if (!file) return;
            const words = await cdeSend.wordsWith(d, file, String(message.value || '').trim());
            // Past the containers' API the server does not look at someone else's lock (P-525): the person is told first.
            if (!info.container && !(await D.require('ui/share/upload-lock').ask(ui, connector, at.project, at.doc, label))) return;
            // A server that does not look at the version a file builds on gets nothing over a later one (P-166).
            if (!info.container && base !== undefined && !(await D.require('ui/share/version-guard').clear(ui, connector, { documentId: at.doc, versionIndex: base, name: d.name }))) return;
            files = await logbook().before(opencde, connector, { project: at.project, documentId: String(at.doc) }, d, file);
            version = info.container
              ? await opencde.containerVersion(connector, at.project, at.doc, file, { baseVersionIndex: base, message: words, resolvesConflict: copy.resolves })
              : await opencde.uploadDocument(connector, file, { documentId: at.doc, baseVersionIndex: base, message: words, resolvesConflict: copy.resolves, popup: cdeSend.askedPopup(ui) });
          });
          if (!ok || !file) return;
          if (!version) { toast(t('cde.send.cancelled'), 'info'); return; }
          await cdeSend.remember(file, connector, at.doc, version.version_index);
          let done = t('cde.send.done.document', { name: version.title || file.name, version: String(version.version_number || version.version_index) });
          if (version.sent && version.sent.form === 'patch') done += ' ' + t('cde.send.patch', { sent: formatBytes(version.sent.bytes), file: formatBytes(version.sent.fileBytes), n: String(version.sent.lines) });
          done += logbook().said(files);
          // Merged by the server with what came between (ifc3way) or with ids moved: the stored version becomes the model, as Dela's
          // sending does, so that the next version does not undo a colleague's changes with the file that went up.
          if (info.copyOn) { /* the dataset is a copy of its own document still, whatever this one became */ } else if (base !== undefined && (version.merged || version.renumbered)) {
            const { ownNames = '' } = await opencde.adoptStored(connector, d.id, version) || {};
            await D.require('data/home-link').write(connector, d.id);
            if (ownNames) done += ' ' + ownNames;
            if (version.merged) done += ' ' + t('cde.send.merged', { other: String(version.merged.withVersion) });
            if (version.renumbered) done += ' ' + t(version.merged ? 'cde.send.renumbered.also' : 'cde.send.renumbered', { n: version.renumbered.count });
          } else await follow(opencde, connector, at, d, { documentId: at.doc, versionIndex: Number(version.version_index) || 1, fileName: file.name });
          toast(done + await checked(opencde, connector, version, d, String(at.doc)));
          reload(at.projectRow);
          return version;
        } catch (err) {
          // The server found that others have changed the same things: the app's own merge shows them object by object, with a choice.
          if (copyOf && err && err.code === 'version_conflict' && D.require('data/work-copies').mergeable(d)) {
            await D.require('data/work-copies').clashed(d.id, err.conflictCommit);
            const told = await D.require('ui/share/version-guard').joined(ctx, connector, d, true).then(() => true, (e) => { D.log('server-send', e); return false; });
            const state = told ? await D.require('data/work-copies').facts(await datasets.get(d.id)) : null;
            if (state && (state.state === 'conflict' || state.base !== Number(d.source.cde.versionIndex))) { reload(at.projectRow); return; }
          }
          // A document that moved on and collides: the keys in words and the way to see them; a container's 412 is the ETag's.
          if (!info.container && err && err.code === 'version_conflict') toast(t('cde.document.conflict', { n: String(Array.isArray(err.conflicts) ? err.conflicts.length : 0), keys: (err.conflicts || []).slice(0, 5).join(', ') }), 'error');
          else if (!(await refusedFor(err, d.id))) fail(err);
        }
        reload(at.projectRow);
      }

      return { send, choiceFields, menu, open: (/** @type {any} */ node) => D.ensure(['cde'], () => D.require('ui/datasets/server-actions')).then((m) => m.open(ctx, { menu }, node)), edit, move, reject, publishModel, search, lock, unlock, newVersion, newModel, editModel, deleteModel, member, canAdd, addTo, journal, newVersionOf, saveOwn, newRequirement, editRequirement, retireRequirement, containerRequirements, projectHandover, decision, copyTo, teamList, statusTable, modelLayers, setReload: (fn) => { reloadRow = fn; } };
    }

    return { create, whereOf };
  });
})();
