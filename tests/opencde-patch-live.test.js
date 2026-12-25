// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Versions and proposals as patches against a real Dataregium, with the check that goes on after each (P-2713, P-2714, P-2715): a container's
 * new version goes and comes as what differs, a version is never told as checked before the server has said so, a check that ends with errors
 * is told as such, and a proposal goes as a patch, is tried and taken back. tools/check_dataregium.py runs it in Chrome and in Firefox.
 * Runs only with ?cdepatch=1 and a server on this computer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search); const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const BASE = (params.get('cde') || '').replace(/\/+$/, ''); const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, ''); const CLIENT = params.get('cdeclient') || '';
  if (params.get('cdepatch') !== '1' || !LOCAL.test(BASE) || !LOCAL.test(HELPER) || !CLIENT || !/^https?:$/.test(location.protocol)) {
    test('opencde patch live: skipped', async () => 'skipped: give ?cdepatch=1&cde=<server on this computer>&cdehelper=<helper>&cdeclient=<client id>');
    return;
  }
  const t = D.require('ui/i18n').t; const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const http = D.require('api/http');
  const log = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: cdepatch ' + text); const short = (/** @type {any} */ x, n = 700) => String(JSON.stringify(x)).slice(0, n);
  const enc = new TextEncoder(); const dec = new TextDecoder(); const sha = (/** @type {string} */ text) => D.require('platform/digest').sha256Hex(enc.encode(text));

  test('opencde patch live: versions and a proposal go as what differs, a check is told only when the server has said it, also one with errors (P-2715)', async (assert) => {
    const made = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' })).connector; made.auth = Object.assign({}, made.auth, { scope: 'profile bcf documents project' });
    const c = await connectors.save(made); const consent = D.require('platform/consent'); const was = consent.state; const real = http.request; const asked = /** @type {string[]} */ ([]);
    try {
      await opencde.login(c, { popup: async (/** @type {string} */ url) => { const j = await (await fetch(`${HELPER}/authorize?${new URLSearchParams({ url, user: 'officer' })}`)).json(); if (j.error) throw new Error('helper: ' + j.error); return j.callback; }, redirectUri: location.origin + '/oauth-callback.html' });
      const projects = await opencde.projects(c); const project = projects.find((/** @type {any} */ p) => p.name === (params.get('cdeproject') || 'Building permit')); assert.ok(project, 'the project among ' + short(projects.map((/** @type {any} */ p) => p.name))); const pid = String(project.project_id);
      http.request = (/** @type {any} */ req) => { if (String(req.url).startsWith(BASE)) asked.push(`${String(req.method || 'GET').toUpperCase()} ${new URL(req.url).pathname}`); return real(req); }; const since = () => asked.splice(0);
      const house = D.require('tests/fixtures/ifc').ifcText({ walls: 40, name: 'provhus.ifc' }).replace(/[^\x00-\x7f]/g, (/** @type {string} */ x) => '\\X2\\' + x.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
      const tagged = (/** @type {string} */ to) => { const out = house.replace("'V11',.SOLIDWALL.", `'${to}',.SOLIDWALL.`); if (out === house) throw new Error('no wall V11'); return out; }; const file = (/** @type {string} */ text) => new File([text], 'provhus.ifc', { type: 'application/x-step' });
      const doc = String((await opencde.createContainer(c, pid, { title: 'Patchprovet ' + Date.now().toString(36), path: '/Prov', message: 'Första versionen' }, file(house))).container.document_id);
      await D.ensure(['cde']); const follow = D.require('ui/datasets/check-follow'); const told = /** @type {any[]} */ ([]);
      const ctx = { ui: { toast: { show: (/** @type {string} */ text, /** @type {any} */ o) => { told.push([text, !!(o && o.action)]); return null; } } }, store: { set() {}, get: () => ({}) }, shell: { log: (/** @type {string} */ text) => { told.push([text, false]); }, activate() {} } };
      consent.state = async () => 'unknown'; // the yes was given for one time
      /** Asks as the button does until the server is done; what was said before that is never that it is. @param {any} version */
      const checked = async (version) => {
        const n = Number(version.version_index); const what = { cde: { documentId: doc, versionIndex: n }, name: 'provhus', alive: () => true }; const word = await follow.sent(ctx, opencde, c, version, what); let waits = 0;
        assert.equal(word, version.checking ? t('validation.follow.waits') : '', 'said to go on just when it does'); assert.equal(await follow.byItself(opencde, c), false);
        for (const end = Date.now() + 180000; Date.now() < end; await new Promise((r) => setTimeout(r, 1000))) { const got = await follow.askOnce(ctx, opencde, c, what); if (got.status !== 'pending') { log(`version ${n}: checking ${short(version.checking || null)}, asked ${waits + 1} times, ${got.status}: ${got.text}`); return got; } waits++; assert.equal(got.text, t('validation.follow.still')); }
        throw new Error('no answer about version ' + n);
      };
      const next = async (/** @type {string} */ text, /** @type {number} */ base) => {
        since(); const v = await opencde.containerVersion(c, pid, doc, file(text), { baseVersionIndex: base, message: 'Version ' + (base + 1) }); const went = since(); log(`version ${base + 1}: ${short(v.sent)}`);
        assert.equal(Number(v.version_index), base + 1, short(v)); assert.ok(v.sent && v.sent.form === 'patch' && v.sent.bytes < v.sent.fileBytes / 5, 'as what differs: ' + short([v.sent, went]));
        assert.ok(went.some((x) => /^POST .*\/upload-sessions\/[^/]+\/patches\/[^/]+$/.test(x)) && !went.some((x) => /complete$|\/parts?\b/.test(x)), 'no whole file: ' + short(went, 1500)); assert.equal(opencde.shaOf(await opencde.versionMetadata(c, doc, base + 1)), await sha(text), 'the server has the file to the byte'); return v;
      };
      assert.equal((await checked({ version_index: 1 })).status !== 'issues', true, 'the first version is without errors');
      const second = tagged('V11-A'); assert.ok((await checked(await next(second, 1))).status !== 'issues', 'the second too');

      // Fetched where version 1 is kept: only what differs comes.
      await opencde.keepBase(c, doc, 1, enc.encode(house)); since(); const got = await opencde.downloadFile(c, { reference: `${BASE}/documents/1.0/documents/${doc}/versions/2/download`, filename: 'provhus.ifc', documentId: doc, versionIndex: 2 }); const came = since();
      assert.equal(dec.decode(await got.arrayBuffer()), second, 'the file to the byte'); assert.ok(came.some((x) => /ifc-patch$/.test(x)) && !came.some((x) => /download$/.test(x)), short(came));

      // An owner history that says ADDED without a date breaks IFC's own rule.
      const wrong = second.replace(/\.ADDED\.,\d+,/, '.ADDED.,$$,'); assert.ok(wrong !== second, 'the error is in the file'); told.length = 0; const bad = await checked(await next(wrong, 2));
      assert.equal(bad.status, 'issues'); assert.ok(told.some(([text]) => text === bad.text) && /\d/.test(bad.text), 'told: ' + short(told)); const report = await opencde.validationReport(c, doc, 3); assert.ok(report.status === 'issues' && report.issues.length, short(report));
      const fourth = tagged('V11-B'); assert.ok((await checked(await next(fourth, 3))).status !== 'issues', 'mended');

      // A proposal as a patch, tried by the server and taken back: the document stays as it was.
      const wanted = tagged('V11-C'); const p = await opencde.proposeFile(c, pid, { title: 'Ändrad vägg', bytes: enc.encode(wanted), fileName: 'provhus.ifc', base: { document_id: doc, version_index: 4 } }); log('proposal: ' + short(p.sent)); assert.equal(p.sent.form, 'patch', short(p.sent));
      const trial = await opencde.proposalTrial(c, p.proposalUrl, { pollMs: 1000 }); log('trial: ' + short(trial)); assert.equal(trial && trial.state, 'clean', short(trial, 1500)); assert.ok((await opencde.ifcProposals(c, pid, doc)).some((/** @type {any} */ x) => String(x.topic_guid) === String(p.topic.guid)), 'among the document\'s proposals');
      await opencde.deleteTopic(c, pid, p.topic.guid); assert.ok(!(await opencde.ifcProposals(c, pid, doc)).some((/** @type {any} */ x) => String(x.topic_guid) === String(p.topic.guid)), 'taken back');
      const kept = (await opencde.container(c, pid, doc)).data.latest_version; assert.equal(Number(kept.version_index), 4, short(kept)); return navigator.userAgent.replace(/.* /, '');
    } finally { http.request = real; consent.state = was; await opencde.logout(c).catch(() => null); await connectors.remove(c.id).catch(() => null); }
  }, 600000);
})();
