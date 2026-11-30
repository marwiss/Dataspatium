// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The control plan in the interface (data/control-plan; Boverket's proposal B1, UL-66). *Kontrollpunkt* in the 3D view of an IFC
 * model (Bearbeta) asks what is checked, against which requirement, who checks and when, and keeps the point with the marked elements
 * and the view (camera, section, snapshot). The card *Kontrollplan* in Kontrollera lists the points with their status, which the
 * person sets; *Visa i modellen* opens the model in Bearbeta with the point's elements marked from its camera; *Ladda ned BCF* writes the
 * plan as a BCF file; *Skicka till CDE* sends the points to an OpenCDE server's BCF API as topics with their viewpoints, and *Hämta
 * status* reads their statuses back. Nothing is sent without the person's press, and the requests go through the consent for the server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/control-plan', ['ui/base', 'data/datasets', 'data/control-plan', 'data/bcf-xml', 'data/comments', 'platform/tier'], (base, datasets, plan, bcfXml, comments, tier) => {
    const { h, t, i18n, replace } = base;
    const message = (err) => String((err && err.message) || err);
    const BADGE = { open: 'warn', deviation: 'error', done: 'ok' };

    /**
     * The view of the 3D drawing as a BCF viewpoint: the camera in the model's own coordinates, the section as clipping planes and the
     * marked elements as the selection; the snapshot apart, at most 1500 px. @param {any} view the model view's `view()` with `ifc`
     * @param {string} picture a data URL @param {string[]} guids @returns {Promise<{viewpoint: any, snapshot: {bytes: Uint8Array, type: string}|null}>}
     */
    async function viewpointOf(view, picture, guids) {
      const vp = {};
      if (view) Object.assign(vp, bcfXml.cameraOfView(view.ifc ? Object.assign({}, view, view.ifc) : view, view.ifc ? { worldUp: [0, 0, 1] } : {}));
      if (view && Array.isArray(view.section) && view.section.length) {
        const pt = (v) => ({ x: Math.round(v[0] * 1000) / 1000, y: Math.round(v[1] * 1000) / 1000, z: Math.round(v[2] * 1000) / 1000 });
        vp.clipping_planes = view.section.map((c) => ({ location: pt(c.location), direction: pt(c.direction) }));
      }
      vp.components = { selection: guids.map((g) => ({ ifc_guid: g, originating_system: 'Dataspatium' })), visibility: { default_visibility: true } };
      const fitted = picture ? await bcfXml.fitDataUrl(picture) : null;
      return { viewpoint: vp, snapshot: fitted ? { bytes: fitted.bytes, type: fitted.snapshotType } : null };
    }
    /** The IFC GUIDs of a model's elements. @param {string} id @param {number[]} ids */
    async function guidsOf(id, ids) {
      if (!ids.length) return [];
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec(`select guid from data where id in (${ids.map(() => '?').join(', ')}) and guid is not null`, ids);
      return (r[0] ? r[0].values : []).map((row) => String(row[0]));
    }
    /** The model's elements for GUIDs (a new version of the model may have given them new STEP ids). @param {string} id @param {string[]} guids */
    async function idsOf(id, guids) {
      if (!guids.length) return [];
      const engine = (await datasets.ensureOpen(id)).engine;
      const out = [];
      for (let i = 0; i < guids.length; i += 500) {
        const part = guids.slice(i, i + 500);
        const r = await engine.exec(`select id from data where guid in (${part.map(() => '?').join(', ')})`, part);
        for (const row of r[0] ? r[0].values : []) out.push(Number(row[0]));
      }
      return out;
    }

    /**
     * *Kontrollpunkt*: the dialog for a new point from the 3D view, and the point kept. Null when the person cancels.
     * @param {any} ctx @param {any} ds the model @param {{view: () => any, png: () => string, marked: () => number[]}} hooks
     */
    async function newPoint(ctx, ds, hooks) {
      const { ui, shell } = ctx;
      const marked = hooks.marked() || [];
      const input = (key, attrs) => /** @type {any} */ (h('dm-input', Object.assign({ label: t('controlplan.field.' + key), 'data-control-field': key }, attrs || {})));
      const title = input('title', { placeholder: t('controlplan.field.title.placeholder') });
      const requirement = input('requirement', { type: 'textarea', rows: '2', placeholder: t('controlplan.field.requirement.placeholder') });
      const who = input('who', { placeholder: t('controlplan.field.who.placeholder') });
      const stage = input('stage', { placeholder: t('controlplan.field.stage.placeholder') });
      const due = input('due', { type: 'date' });
      const ok = await ui.dialog.open({
        title: t('controlplan.new'), size: 'md', help: 'cad-bim#kontrollplan',
        body: h('div', { class: 'dm-stack', 'data-control-dialog': '' }, h('p', { class: 'dm-help', text: marked.length ? t('controlplan.new.marked', { n: i18n.formatNumber(marked.length) }) : t('controlplan.new.unmarked') }),
          title, requirement, who, h('div', { class: 'dm-row-wrap' }, stage, due)),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('controlplan.new.create'), variant: 'primary', value: true, primary: true }],
      });
      if (ok !== true) return null;
      if (!String(title.value || '').trim()) { ui.toast.show(t('controlplan.err.title'), { kind: 'warn' }); return null; }
      const guids = await guidsOf(ds.id, marked);
      const shot = await viewpointOf(hooks.view(), hooks.png(), guids);
      const point = await plan.add(ds.id, { title: title.value, requirement: requirement.value, who: who.value, stage: stage.value, due: due.value, elementIds: marked, elements: guids, viewpoint: shot.viewpoint, snapshot: shot.snapshot });
      const msg = t('controlplan.created', { title: point.title });
      shell.log(msg, 'ok');
      ui.toast.show(msg, { kind: 'ok' });
      return point;
    }

    /**
     * The card *Kontrollplan* in Kontrollera's model page.
     * @param {any} ctx @param {any} ds the model @returns {HTMLElement & {refresh: () => Promise<void>}}
     */
    function card(ctx, ds) {
      const { ui, shell, store } = ctx;
      const el = /** @type {any} */ (h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'control-plan' }));
      const cde = (ds.source && ds.source.cde) || {};
      const s = { points: null, busy: '', error: '', done: '', connectors: [], connector: null, projects: null, projectId: cde.projectId || '' };
      const fail = (err) => { s.error = message(err); shell.log(s.error, 'error'); };

      async function refresh() {
        try { s.points = await plan.list(ds.id); } catch (err) { fail(err); s.points = []; }
        if (!s.connectors.length) {
          // The OpenCDE sources whose tier holds the BCF API (as api/families/opencde isOpenCde reads them, without loading the family).
          s.connectors = (await D.require('api/connectors').list()).filter((c) => c.family && c.family.type === 'opencde' && tier.shows('cde.bcf', { server: c.id }));
          s.connector = s.connectors.find((c) => c.id === cde.connectorId) || s.connectors[0] || null;
        }
        render();
      }
      async function work(kind, fn) {
        if (s.busy) return;
        s.busy = kind; s.error = ''; s.done = ''; render();
        try { await fn(); } catch (err) { fail(err); }
        s.busy = '';
        await refresh();
      }
      const openInModel = (p) => work('open', async () => {
        const ids = await idsOf(ds.id, p.elements);
        const use = ids.length ? ids : p.elementIds;
        store.set({ selectedId: ds.id, openElement: { datasetId: ds.id, id: use[0] || null, ids: use, viewpoint: p.viewpoint && (p.viewpoint.perspective_camera || p.viewpoint.orthogonal_camera) ? p.viewpoint : null } });
        ctx.shell.activate('bearbeta');
      });
      const download = () => work('bcf', async () => {
        const meta = await datasets.get(ds.id);
        const blob = await plan.toBcf(meta || ds, s.points || [], { author: await comments.author() });
        ctx.services.files.download(blob, ctx.services.files.safeName(t('controlplan.file', { model: ds.name }), 'bcfzip'));
        s.done = t('controlplan.bcf.saved', { n: i18n.formatNumber((s.points || []).length) });
      });
      async function ready() {
        // The OpenCDE family is the group 'families' (src/boot.js), loaded on the person's press.
        await D.ensure(['families']);
        const opencde = D.require('api/families/opencde');
        if (!s.connector) throw new Error(t('controlplan.err.noserver'));
        if (!opencde.signedIn(s.connector)) {
          if (!opencde.redirectUri()) throw new Error(t('issues.err.file'));
          await opencde.login(s.connector);
        }
        if (!s.projects) s.projects = await opencde.projects(s.connector);
        if (!s.projectId || !s.projects.some((p) => p.project_id === s.projectId)) s.projectId = s.projects[0] ? s.projects[0].project_id : '';
        if (!s.projectId) throw new Error(t('controlplan.err.noproject'));
        return opencde;
      }
      /**
       * What goes to the server, said before it goes (the points are typed by the person, but "who" can name people): the number of
       * points, the server and project, and the names; nothing is sent without the yes.
       */
      async function confirmSend() {
        const points = s.points || [];
        const names = Array.from(new Set(points.map((p) => p.who).filter(Boolean)));
        const project = (s.projects || []).find((p) => p.project_id === s.projectId);
        const ok = await ui.dialog.open({
          title: t('controlplan.send'), size: 'sm', help: 'cad-bim#kontrollplan',
          body: h('div', { class: 'dm-stack', 'data-control-confirm': '' },
            h('p', { text: t('controlplan.send.confirm', { n: i18n.formatNumber(points.length), name: s.connector.name, project: project ? project.name : s.projectId }) }),
            h('p', { class: 'dm-help', text: t('controlplan.send.confirm.what') }),
            names.length ? h('p', { class: 'dm-help', 'data-control-confirm-who': '', text: t('controlplan.send.confirm.who', { names: names.join(', ') }) }) : null),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('controlplan.send'), variant: 'primary', value: true, primary: true }],
        });
        return ok === true;
      }
      const sendAll = () => work('send', async () => {
        const opencde = await ready();
        if (!(await confirmSend())) { s.done = t('controlplan.send.cancelled'); return; }
        const fromHere = cde.connectorId === s.connector.id && cde.projectId === s.projectId;
        const link = fromHere ? async (topic, ext) => {
          try { const file = await opencde.modelFile(s.connector, s.projectId, cde, bcfXml.headerOf(ds)[0]); await opencde.linkTopic(s.connector, s.projectId, topic, ext, file); } catch (err) { shell.log(t('issues.files.failed', { message: message(err) }), 'warn'); }
        } : undefined;
        const r = await plan.send(s.connector, s.projectId, ds.id, { link });
        s.done = t('controlplan.sent', { created: i18n.formatNumber(r.created), updated: i18n.formatNumber(r.updated), same: i18n.formatNumber(r.same) });
        shell.log(s.done, 'ok');
      });
      const pullAll = () => work('pull', async () => {
        await ready();
        const r = await plan.pull(s.connector, s.projectId, ds.id);
        s.done = t('controlplan.pulled', { changed: i18n.formatNumber(r.changed), missing: i18n.formatNumber(r.missing) });
        shell.log(s.done, 'ok');
      });

      function pointRow(p) {
        const status = /** @type {any} */ (h('dm-select', { 'aria-label': t('controlplan.status'), inline: true, 'data-control-status': p.guid }));
        status.options = plan.STATUSES.map((v) => ({ value: v, label: t('controlplan.status.' + v) }));
        status.value = p.status;
        status.addEventListener('change', () => work('status', () => plan.setStatus(ds.id, p.guid, status.value)));
        const sub = [p.who, p.stage, p.due, p.elements.length ? t('issues.elements.n', { n: i18n.formatNumber(p.elements.length) }) : '', p.server ? t('controlplan.onserver', { id: p.server.id || p.server.guid }) : ''].filter(Boolean).join(' · ');
        return h('li', { class: 'dm-stack-xs', 'data-control-point': p.guid },
          h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: BADGE[p.status], text: t('controlplan.status.' + p.status) }), h('strong', { text: p.title })),
          p.requirement ? h('p', { class: 'dm-small', text: p.requirement }) : null,
          sub ? h('p', { class: 'dm-help dm-xs', text: sub }) : null,
          h('div', { class: 'dm-row-wrap' }, status,
            ui.button({ label: t('controlplan.show'), icon: 'box', size: 'sm', variant: 'ghost', title: t('controlplan.show.hint'), 'data-control-show': p.guid, onClick: () => openInModel(p) }),
            ui.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, title: t('controlplan.remove.hint'), 'data-control-remove': p.guid, onClick: () => work('remove', () => plan.remove(ds.id, p.guid)) })));
      }
      function serverRow() {
        if (!s.connectors.length) return h('p', { class: 'dm-help dm-xs', text: t('controlplan.server.none') });
        const nodes = [];
        if (s.connectors.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('issues.source'), inline: true }));
          sel.options = s.connectors.map((c) => ({ value: c.id, label: c.name }));
          sel.value = s.connector ? s.connector.id : '';
          sel.addEventListener('change', () => { s.connector = s.connectors.find((c) => c.id === sel.value) || null; s.projects = null; render(); });
          nodes.push(sel);
        }
        if (s.projects && s.projects.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('opencde.project'), inline: true }));
          sel.options = s.projects.map((p) => ({ value: p.project_id, label: p.name }));
          sel.value = s.projectId;
          sel.addEventListener('change', () => { s.projectId = sel.value; });
          nodes.push(sel);
        }
        const none = !(s.points && s.points.length);
        nodes.push(ui.button({ label: t('controlplan.send'), icon: 'upload', size: 'sm', loading: s.busy === 'send', disabled: none, title: t('controlplan.send.hint', { name: s.connector ? s.connector.name : '' }), 'data-control-send': '', onClick: sendAll }),
          ui.button({ label: t('controlplan.pull'), icon: 'refresh-cw', size: 'sm', variant: 'ghost', loading: s.busy === 'pull', disabled: none || !(s.points || []).some((p) => p.server), title: t('controlplan.pull.hint'), 'data-control-pull': '', onClick: pullAll }));
        return h('div', { class: 'dm-row-wrap' }, ...nodes);
      }
      function render() {
        const points = s.points || [];
        const counts = plan.STATUSES.map((v) => [v, points.filter((p) => p.status === v).length]).filter((x) => x[1]);
        replace(el,
          h('h3', { text: t('controlplan.title') }),
          h('p', { class: 'dm-help', text: t('controlplan.help') }),
          s.points === null ? h('dm-progress', { indeterminate: true }) : null,
          s.points && !points.length ? h('p', { class: 'dm-help dm-small', 'data-control-empty': '', text: t('controlplan.none') }) : null,
          counts.length ? h('div', { class: 'dm-row-wrap' }, counts.map(([v, n]) => h('dm-badge', { kind: BADGE[v], text: `${t('controlplan.status.' + v)}: ${i18n.formatNumber(n)}` }))) : null,
          points.length ? h('ul', { class: 'dm-stack-sm dm-control-list', 'data-control-list': '' }, points.map(pointRow)) : null,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('controlplan.new.open'), icon: 'square-check', size: 'sm', title: t('controlplan.new.open.hint'), 'data-control-new': '', onClick: () => { store.set({ selectedId: ds.id }); ctx.shell.activate('bearbeta'); } }),
            ui.button({ label: t('controlplan.bcf'), icon: 'download', size: 'sm', variant: 'ghost', loading: s.busy === 'bcf', disabled: !points.length, title: t('controlplan.bcf.hint'), 'data-control-bcf': '', onClick: download })),
          serverRow(),
          s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null,
          s.done ? h('p', { class: 'dm-success dm-small', 'data-control-done': '', text: s.done }) : null);
      }
      el.refresh = refresh;
      render();
      refresh().catch(fail);
      return el;
    }

    return { newPoint, card, viewpointOf, guidsOf, idsOf };
  });
})();
