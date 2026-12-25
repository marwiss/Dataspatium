// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A photo placed in a model (ui/kinds/photo-place) as an issue on the server the model came from, with its views at once (P-221): the
 * topic, a viewpoint with the camera and the photo, a viewpoint with the same camera and the model's picture, the photo in full as a
 * document when the project takes them, and the model's file in the topic's header. It leaves the app only after the review before
 * sharing (ui/share/review), which may leave out either picture; the photo never has its EXIF. What has arrived is remembered in the
 * browser (api/issue-drafts), so that a break halfway sends nothing twice and the rest waits in Ärenden.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/photo-send', ['ui/base', 'data/bcf-xml', 'platform/tier', 'platform/text'], (base, bcfXml, tier, text) => {
    const { t } = base;
    /** An inspection when the project has the type, an issue otherwise. */
    const TYPES = [/inspe[ck]|besikt/i, /issue|ärende|fel/i];

    /** The model's project on its server, when issues can go there; null otherwise. Nothing is asked of the server. @param {any} meta the model's record */
    async function serverOf(meta) {
      const cde = meta && meta.source && meta.source.cde;
      if (!cde || !cde.connectorId || !cde.projectId || !tier.shows('cde.bcf', { server: cde.connectorId })) return null;
      const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
      const connector = await D.require('api/connectors').get(cde.connectorId);
      return connector && opencde.isOpenCde(connector) ? { cde, connector, opencde, project: String(cde.projectName || cde.projectId) } : null;
    }
    async function snapshotOf(picture) {
      const fitted = await bcfXml.fitSnapshot(picture);
      return { snapshot_type: fitted.type === 'image/png' ? 'png' : 'jpg', snapshot_data: text.base64Of(fitted.bytes) };
    }

    /**
     * What is to go, through the review: a draft for `send`, or null when the person cancels.
     * @param {any} ctx @param {any} server from serverOf @param {any} meta the model's record
     * @param {{topic: {title: string, description: string}, camera: any, photo: {bytes: Uint8Array, type: string}, model: {bytes: Uint8Array, type: string}, doc: {bytes: Uint8Array, name: string}}} parts
     */
    async function prepare(ctx, server, meta, parts) {
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const name = parts.doc.name;
      const ok = await review.issue(ctx, { texts: { title: parts.topic.title, description: parts.topic.description, name }, snapshot: true, photo: true, server: server.connector.name, project: server.project });
      if (!ok) return null;
      const viewpoints = [];
      if (ok.photo) viewpoints.push({ perspective_camera: parts.camera, snapshot: await snapshotOf(parts.photo) });
      viewpoints.push(Object.assign({ perspective_camera: parts.camera }, ok.snapshot ? { snapshot: await snapshotOf(parts.model) } : {}));
      // A name the review masked no longer has its ending.
      const file = ok.texts.name === name ? name : 'foto.jpg';
      const { cde, connector, opencde } = server;
      const ext = (await opencde.extensions(connector, cde.projectId).catch(() => null)) || {};
      const type = TYPES.map((re) => (Array.isArray(ext.topic_type) ? ext.topic_type : []).find((x) => re.test(String(x)))).find(Boolean);
      const drafts = await D.ensure(['cde'], () => D.require('api/issue-drafts'));
      // Without the right to add documents the photo is in its viewpoint, which is enough.
      return drafts.make({ connectorId: String(cde.connectorId || connector.id), projectId: cde.projectId, body: Object.assign({ title: ok.texts.title.slice(0, 255), description: ok.texts.description }, type ? { topic_type: type } : {}), viewpoints,
        doc: ok.photo ? { bytes: parts.doc.bytes, name: file, type: /\.png$/i.test(file) ? 'image/png' : 'image/jpeg', text: t('photo.document', { name: file }) } : null, model: { cde, header: bcfXml.headerOf(meta)[0] } });
    }
    /** Sends what of a draft has not arrived. @param {any} server @param {any} draft @param {(text: string, kind?: string) => void} log @returns {Promise<any>} the topic */
    async function send(server, draft, log) {
      const { opencde, connector, cde } = server;
      const ext = (await opencde.extensions(connector, cde.projectId).catch(() => null)) || {};
      return D.require('api/issue-drafts').send({ opencde, connector, ext, log }, draft);
    }
    return { serverOf, prepare, send };
  });
})();
