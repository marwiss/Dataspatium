// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The moves of a container's revision on a pinned server (Dataregium's ADR 0035, K11 and K12): shared after a check, published by a
 * project's manager, a new revision in work, or refused with a reason; and the approval of a whole information model at once. A refusal
 * moves nothing: the server writes it in the container's journal, and the revision stays where it is.
 *
 * A whole model is published in one call where the server has it (the part `model_publication`), all of its named containers or none,
 * after a trial that the person confirms; else its containers are published one by one. Either way each goes with the ETag it had when
 * the person saw the list: one that somebody changed in between is refused and named, never published unseen.
 *
 *   serverRevisions.create(host) -> { move(node, to), reject(node), publishModel(node) }     serverRevisions.statesOf(containers, lockOf)
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-revisions', ['ui/base', 'ui/datasets/server-fields', 'data/container-template', 'ui/datasets/server-template', 'ui/datasets/server-check'], (base, serverFields, containerTemplate, serverTemplate, serverCheck) => {
    const { h, t, i18n } = base;
    const HELP = 'anvandarguide#servern-i-hantera';
    /** The names shown of a list before the rest is counted. */
    const SHOWN = 30;

    /**
     * Which containers of a model can be published now, and why each of the others cannot: `published` already, still in work (`wip`),
     * locked by someone else (`locked`, with who) or not for this person to publish (`forbidden`).
     * @param {any[]} containers as the server gives each of them @param {(c: any) => any} lockOf
     * @returns {{ready: any[], held: Array<{container: any, why: string, who: string}>}}
     */
    function statesOf(containers, lockOf) {
      const ready = []; const held = [];
      for (const c of containers) {
        const state = c.revision ? String(c.revision.state || '') : '';
        const lock = lockOf(c);
        if (lock && !lock.mine) held.push({ container: c, why: 'locked', who: lock.heldBy });
        else if (Array.isArray(c.actions) && c.actions.includes('publish')) ready.push(c);
        else held.push({ container: c, why: state === 'published' ? 'published' : state === 'shared' ? 'forbidden' : 'wip', who: '' });
      }
      return { ready, held };
    }
    const idOf = (c) => String(c.document_id).toLowerCase();
    /** The server's codes for what stops a model's publication, as the words `cde.model.publish.why.*`. */
    const STOPPED = new Map([['changed', 'changed'], ['locked', 'locked'], ['not_shared', 'wip'], ['not_in_model', 'gone']]);
    const nameOf = (c) => String(c.information_id || c.title || c.document_id);

    /**
     * @param {{ui: any, whereOf: (node: any) => any, signedIn: (at: any) => Promise<any>, ask: Function, toast: Function, fail: (err: any) => void, reload: (id: string) => void}} host
     *   lent by ui/datasets/server-send
     */
    function create(host) {
      const { ui, whereOf, signedIn, ask, toast, fail, reload } = host;
      /** A delivery that waits for the server's check of the file and goes again when it is done. @param {any} c @param {any} at @param {string} name @param {any[]} seen @param {() => Promise<any>} go */
      const whenChecked = (c, at, name, seen, go) => serverCheck.run(ui, c.opencde, { name, seen, read: (id) => c.opencde.container(c.connector, at.project, id) }, go);
      const reasonField = (label, required) => { const el = /** @type {any} */ (h('dm-input', { label, 'data-server-reason': '', rows: '2', maxlength: '2000', required: required ? '' : null })); return el; };
      const templateOf = (c, project) => c.opencde.containerTemplate(c.connector, project).then((x) => x && x.data, () => null);
      const actionsOf = (go, variant) => [{ label: t('common.cancel'), value: false }, { label: go, variant: variant || 'primary', value: true, primary: true }];

      /** The server's count of the requirements that apply to a container's revision, by their result. */
      function countsOf(container) {
        const sum = container && container.requirements_summary; const n = (/** @type {string} */ key) => (sum && Number(sum[key])) || 0;
        return { n, of: n('passed') + n('failed') + n('not_checked') };
      }
      /** The containers whose requirements are not all met, each with how many are. @param {any[]} list */
      const unmet = (list) => list.map((x) => ({ x, c: countsOf(x) })).filter(({ c }) => c.of > c.n('passed')).map(({ x, c }) => nameOf(x) + ': ' + t('places.server.requirements.met', { n: c.n('passed'), of: c.of }));
      /**
       * What the server's checks say of the revision's requirements, before it is shared or published (K11, K12): how many are met,
       * and that some fail or are not checked yet. Null when none applies or the server does not count them.
       */
      function requirementsNote(container, to) {
        const { n, of } = countsOf(container);
        if (!of) return null;
        const left = [n('failed') ? t('cde.container.move.req.failed', { n: n('failed') }) : '', n('not_checked') ? t('cde.container.move.req.unchecked', { n: n('not_checked') }) : ''].filter(Boolean);
        return h('p', { class: left.length ? 'dm-small dm-warn' : 'dm-small', 'data-server-move-requirements': n('failed') ? 'failed' : left.length ? 'unchecked' : 'met', role: left.length ? 'alert' : null,
          text: [t('places.server.requirements.met', { n: n('passed'), of }) + '.', ...left, left.length && to === 'shared' ? t('cde.container.move.req.frozen') : '', left.length ? t('cde.container.move.req.where', { menu: t('cde.req.container') }) : ''].filter(Boolean).join(' ') });
      }

      const logbook = () => D.require('data/logbook-server');
      /** The files of a model's logbook that are moved first, so that no one sees the model without them (P-2647). @param {any} files as data/logbook-server ahead gives them @param {'shared'|'published'} to */
      const filesNote = (files, to) => (files && files.behind.length + files.missing.length + files.unknown ? h('div', { class: 'dm-stack-xs' },
        listOf('data-server-move-files', t('logbook.server.first.' + to, { n: files.behind.length }), files.behind.map(nameOf)),
        listOf('data-server-move-files-missing', t('logbook.server.missing', { n: files.missing.length }), files.missing),
        files.unknown ? h('p', { class: 'dm-help', 'data-server-move-files-unknown': String(files.unknown), text: t('logbook.server.unknown', { n: files.unknown }) }) : null) : null);
      /** @param {any} c @param {any} at @param {any} files @param {'shared'|'published'} to @param {{reason?: string, status?: string}} how */
      const moveFiles = (c, at, files, to, how) => (files ? logbook().first(files.behind, to, async (x, step, last) => {
        const held = await c.opencde.container(c.connector, at.project, x.document_id);
        await whenChecked(c, at, nameOf(x), [held], () => c.opencde.transitionContainer(c.connector, at.project, x.document_id, step, { reason: how.reason, status: last ? how.status : '', etag: held.etag }));
      }) : null);

      /** What the container lacks under the project's template but its status, which the dialog asks for (K1, K2, K5, K11). */
      const lacks = (tpl, container) => containerTemplate.gaps(tpl, container).filter((x) => !x.id.startsWith('status')).map(serverTemplate.gapText);

      /** A revision's move, with a reason for the journal and, as it is shared or published, its status. @param {any} node @param {'shared'|'published'|'wip'} to */
      async function move(node, to) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const [tpl, one] = to === 'wip' ? [null, null] : await Promise.all([templateOf(c, at.project), c.opencde.container(c.connector, at.project, at.doc)]);
          const status = serverFields.status(tpl, String((one && one.data && one.data.revision && one.data.revision.status) || ''));
          const reason = reasonField(t('cde.container.reason'), false);
          const met = to === 'wip' ? null : requirementsNote(one && one.data, to);
          const gaps = to === 'wip' ? [] : lacks(tpl, one && one.data);
          const left = gaps.length ? h('p', { class: 'dm-small dm-warn', role: 'alert', 'data-server-move-template': String(gaps.length), text: t('cde.container.move.template', { list: gaps.join('; '), menu: t('cde.container.edit') }) }) : null;
          const files = to === 'wip' || !one ? null : await logbook().ahead(c.opencde, c.connector, at.project, one.data, to);
          let done = /** @type {any} */ (null);
          await ask({
            title: t('cde.container.move.' + to, { name: node.label }), help: HELP,
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'move' }, h('p', { class: 'dm-help', text: t('cde.container.move.' + to + '.hint') }), filesNote(files, /** @type {any} */ (to)), met, left, status ? status.el : null, reason),
            actions: actionsOf(t('cde.container.move.go.' + to)),
          }, { reason, status: status && status.el }, async () => {
            const held = one ? { etag: one.etag, data: one.data } : null;
            await moveFiles(c, at, files, /** @type {any} */ (to), { reason: String(reason.value || '').trim(), status: status ? status.value() : '' });
            done = await whenChecked(c, at, node.label, held ? [held] : [], () => c.opencde.transitionContainer(c.connector, at.project, at.doc, to, { reason: String(reason.value || '').trim(), status: status ? status.value() : '', etag: held ? held.etag : undefined }));
          });
          if (!done) return;
          const rev = done.data && done.data.revision;
          toast(t('cde.container.move.done', { name: node.label, code: rev && rev.code ? rev.code : '', state: t('places.server.state.' + to) }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      /** Refuse the revision's next move: the reason is required and goes in the journal; the revision stays where it is. @param {any} node */
      async function reject(node) {
        const at = whereOf(node);
        const c = at && await signedIn(at);
        if (!c) return;
        try {
          const one = await c.opencde.container(c.connector, at.project, at.doc);
          const rev = (one.data && one.data.revision) || {};
          if (rev.state !== 'wip' && rev.state !== 'shared') { toast(t('cde.container.stale'), 'error'); reload(at.projectRow); return; }
          const reason = reasonField(t('cde.container.reject.reason'), true);
          let done = false;
          await ask({
            title: t('cde.container.reject.title', { name: node.label }), help: HELP,
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'reject' }, h('p', { class: 'dm-help', text: t('cde.container.reject.hint.' + rev.state) }), reason),
            actions: actionsOf(t('cde.container.reject.go'), 'danger'),
          }, { reason }, async () => {
            const why = String(reason.value || '').trim();
            if (!why) { reason.error = t('cde.container.reject.empty'); return false; }
            await c.opencde.transitionContainer(c.connector, at.project, at.doc, rev.state === 'wip' ? 'shared' : 'published', { outcome: 'rejected', reason: why, etag: one.etag });
            done = true;
          });
          if (!done) return;
          toast(t('cde.container.reject.done', { name: node.label, state: t('places.server.state.' + rev.state) }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      const listOf = (attr, heading, items) => (items.length ? h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: heading }), h('ul', { class: 'dm-list dm-small dm-list-scroll', [attr]: String(items.length) }, items.slice(0, SHOWN).map((x) => h('li', { text: x })), items.length > SHOWN ? h('li', { text: t('cde.model.publish.more', { n: items.length - SHOWN }) }) : null)) : null);

      /** The model's containers as the server has them now, each with its ETag, and which of them can be published. */
      async function readModel(at, c) {
        const model = await c.opencde.informationModel(c.connector, at.project, at.model);
        const members = model.data && Array.isArray(model.data.members) ? model.data.members : [];
        const etags = new Map(); const read = [];
        for (const m of members) {
          const one = await c.opencde.container(c.connector, at.project, m.document_id);
          etags.set(m.document_id, one.etag); read.push(one.data || m);
        }
        return Object.assign({ etags, codes: new Map(), together: false }, statesOf(read, c.opencde.lockOf));
      }
      /** The logbook files of the models among the containers, those that are not to be published with them anyway; `needs` has the others by their model. @param {any} c @param {any} at @param {any[]} ready */
      async function filesOf(c, at, ready) {
        const out = { behind: /** @type {any[]} */ ([]), missing: /** @type {string[]} */ ([]), unknown: 0, needs: /** @type {Map<string, string[]>} */ (new Map()) }; const among = new Set(ready.map(idOf)); const has = new Set(among);
        for (const x of ready) {
          const files = await logbook().ahead(c.opencde, c.connector, at.project, x, 'published'); out.unknown += files.unknown;
          out.needs.set(idOf(x), files.behind.map(idOf).filter((id) => among.has(id)));
          for (const y of files.behind) if (!has.has(idOf(y))) { has.add(idOf(y)); out.behind.push(y); }
          out.missing.push(...files.missing.filter((name) => !out.missing.includes(name)));
        }
        return out;
      }
      const named = (s) => s.ready.map((x) => ({ document_id: x.document_id, etag: s.etags.get(x.document_id) }));
      /** Those of `ready` that the server's 409 names, each with why. */
      const stoppedBy = (err, ready) => {
        const codes = new Map((err && err.status === 409 && err.containers || []).map((x) => [idOf(x), x.code]));
        return ready.filter((x) => codes.has(idOf(x))).map((x) => ({ container: x, why: STOPPED.get(codes.get(idOf(x))) || 'other', who: '' }));
      };
      /**
       * The server's trial of the publication: what it would publish, with the codes the revisions get, and what it leaves out. A
       * container that stops it is held with its reason, and the rest is tried again. The trial too waits for the server's check of
       * the files; true when it did, for the containers are then to be read anew (P-2503).
       */
      async function tryOut(at, c, s, name) {
        while (s.ready.length) {
          let asked = 0;
          let answer = /** @type {any} */ (null);
          try { answer = await whenChecked(c, at, name, [], () => { asked++; return c.opencde.publishModel(c.connector, at.project, at.model, named(s), { dryRun: true }); }); } catch (err) {
            const stopped = stoppedBy(err, s.ready);
            if (!stopped.length) throw err;
            if (asked > 1) return true;
            s.held.push(...stopped);
            s.ready = s.ready.filter((x) => !stopped.some((y) => y.container === x));
            continue;
          }
          if (asked > 1) return true;
          for (const x of answer.published) if (x.revision && x.revision.code) s.codes.set(idOf(x), String(x.revision.code));
          // What the server leaves out, in its words where the app has read no reason of its own.
          for (const x of answer.left_out) {
            const known = s.held.find((y) => idOf(y.container) === idOf(x));
            const why = x.code === 'already_published' ? 'published' : x.code === 'not_shared' ? 'wip' : 'other';
            if (!known) s.held.push({ container: x, why, who: '' }); else if (why === 'published') known.why = why;
          }
          return false;
        }
        return false;
      }

      /**
       * Approve a whole information model: its shared containers are published, and the others are named with why they are not. A server
       * that publishes a model in one call tries it first, and then publishes all of them or none; one that cannot, or a model with more
       * containers than one call takes, has them published one by one. @param {any} node
       */
      async function publishModel(node) {
        const at = whereOf(node);
        const c = at && at.model && await signedIn(at);
        if (!c) return;
        try {
          const caps = await c.opencde.containersOf(c.connector);
          const inOne = !!(caps && caps.parts.includes('model_publication'));
          const why = (x) => nameOf(x.container) + ': ' + t('cde.model.publish.why.' + (x.why === 'locked' && !x.who ? 'locked.other' : x.why), { who: x.who || '' });
          const reason = reasonField(t('cde.container.reason'), false);
          let status = /** @type {any} */ (undefined); let tpl = /** @type {any} */ (null);
          let stopped = /** @type {any[]} */ ([]);
          for (;;) {
            const s = await readModel(at, c);
            s.together = inOne && s.ready.length > 0 && s.ready.length <= c.opencde.PUBLISH_MAX && s.ready.every((x) => s.etags.get(x.document_id));
            if (s.together && await tryOut(at, c, s, node.label)) continue;
            const { ready, held } = s;
            const waiting = held.filter((x) => x.why !== 'published');
            if (ready.length && status === undefined) { tpl = await templateOf(c, at.project); status = serverFields.status(tpl, '', t('cde.model.publish.keep')); }
            const outside = ready.map((x) => ({ x, gaps: lacks(tpl, x) })).filter((x) => x.gaps.length).map(({ x, gaps }) => nameOf(x) + ': ' + gaps.join('; '));
            const said = stopped; stopped = [];
            const files = await filesOf(c, at, ready);
            const failed = /** @type {any[]} */ ([]); let n = 0;
            const ok = await ask({
              title: t('cde.model.publish.title', { name: node.label }), help: HELP,
              body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'model-publish' },
                said.length ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-server-publish-stopped-note': '', text: t('cde.model.publish.stopped.note') }) : null,
                listOf('data-server-publish-stopped', t('cde.model.publish.stopped', { n: said.length }), said.map(why)),
                h('p', { class: 'dm-help', text: t(!ready.length ? 'cde.model.publish.none' : s.together ? 'cde.model.publish.hint.together' : 'cde.model.publish.hint') }),
                listOf('data-server-publish-ready', t('cde.model.publish.ready', { n: ready.length }), ready.map((x) => nameOf(x) + (s.codes.has(idOf(x)) ? ' (' + s.codes.get(idOf(x)) + ')' : ''))),
                listOf('data-server-publish-unmet', t('cde.model.publish.unmet', { n: unmet(ready).length }), unmet(ready)),
                listOf('data-server-publish-template', t('cde.model.publish.template', { n: outside.length }), outside),
                listOf('data-server-publish-held', t('cde.model.publish.held', { n: waiting.length }), waiting.map(why)),
                filesNote(files, 'published'),
                held.length > waiting.length ? h('p', { class: 'dm-help', text: t('cde.model.publish.already', { n: held.length - waiting.length }) }) : null,
                ready.length && status ? status.el : null, ready.length ? reason : null),
              actions: ready.length ? actionsOf(t('cde.model.publish.go', { n: ready.length })) : [{ label: t('common.close'), value: false, primary: true }],
            }, { reason, status: status && status.el, containers: status && status.el }, async () => {
              const how = { reason: String(reason.value || '').trim(), status: status ? status.value() : '' };
              await moveFiles(c, at, files, 'published', how);
              if (s.together) {
                // Under the ETags read before the trial, those of what the person has just seen: what changed since then is not published.
                const seen = ready.map((x) => ({ etag: s.etags.get(x.document_id), data: x }));
                const now = () => seen.map((x) => ({ document_id: x.data.document_id, etag: x.etag }));
                try { n = (await whenChecked(c, at, node.label, seen, () => c.opencde.publishModel(c.connector, at.project, at.model, now(), how))).published.length; } catch (err) {
                  stopped = stoppedBy(err, ready);
                  if (!stopped.length) throw err;
                  D.log('server-revisions', 'nothing published', err);
                }
                return;
              }
              // One by one: a model's files before the model, and not the model when one of them was stopped.
              const wanted = new Set(Array.from(files.needs.values()).flat()); const order = ready.slice().sort((a, b) => Number(wanted.has(idOf(b))) - Number(wanted.has(idOf(a))));
              for (const x of order) {
                if ((files.needs.get(idOf(x)) || []).some((id) => failed.some((y) => idOf(y) === id))) { failed.push(x); continue; }
                const held = { etag: s.etags.get(x.document_id), data: x };
                try {
                  await whenChecked(c, at, nameOf(x), [held], () => c.opencde.transitionContainer(c.connector, at.project, x.document_id, 'published', Object.assign({ etag: held.etag }, how)));
                  n++;
                } catch (err) {
                  // Stopped by the person: the rest is not sent either.
                  if (err && err.kind === 'aborted') { failed.push(...order.slice(order.indexOf(x))); break; }
                  failed.push(x); D.log('server-revisions', 'not published', x.document_id, err);
                }
              }
            });
            if (ok !== true) { if (said.length) reload(at.projectRow); return; }
            // Something stopped it and nothing is published: the model is read again and the person sees what and why.
            if (stopped.length) continue;
            if (failed.length) toast(t('cde.model.publish.failed', { n, of: ready.length, names: i18n.listOf(failed.map(nameOf), 5) }), 'error');
            else toast(t('cde.model.publish.done', { n, name: node.label }));
            break;
          }
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      return { move, reject, publishModel };
    }
    return { create, statesOf };
  });
})();
