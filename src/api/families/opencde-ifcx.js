// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC5 model on an OpenCDE server (P-840, tier Experimental): fetched once by its layers, and after that only the changes go, each a
 * JSON text of the form `dataregium-ifcx-change/1` (data/ifcx-store) in the body of the request. No server has this yet; the addresses
 * are those agreed for the changes, and proposed for the rest:
 *
 * - `extensions.ifcx_changes` in the capabilities: `enabled`, `forms`, `limits {change_bytes}`, `proposals`;
 * - the project's information models are those the server has already (api/families/opencde); a layer is a container, its id the `document_id`;
 * - `GET …/information-models/{id}/state` {name, version, chain, layers [{id, name, version, chain, sha256, on}], layers_etag,
 *   hidden_layers}, weakest first, each layer with the version it was last changed in; `GET …/{id}/layers/{layer}?version=n`, the layer as one IFCX file;
 * - `GET …/{id}/changes?after=n&limit=m` {receipts, latest}; `GET …/{id}/changes/{sum}`, a change's bytes; `POST …/{id}/changes`, and with
 *   `?state=proposal` as a proposal; `PUT …/{id}/changes/{sum}/message`; `GET …/{id}/versions/{n}/signature`, a JWS.
 * - Of a layer that the person may not see a receipt has only `version`, `change`, `chain`, `previous_chain` and `hidden: true`.
 *
 * Without a net the work goes on: one's own changes lie in the dataset after `remote.synced`, the latest version that both have, until
 * they are sent. When others have been first, theirs are put before one's own (data/ifcx-store rebase), and what both have changed is asked of.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-ifcx', ['api/families/opencde', 'api/connectors', 'data/datasets', 'ui/i18n'], (opencde, connectors, datasets, i18n) => {
    const { t } = i18n; const FORM = 'dataregium-ifcx-change/1'; const encode = encodeURIComponent;
    /** How many times one's own are put after others' while sending, before the person is asked to try again. */
    const ROUNDS = 4;
    /** Receipts asked for at a time. */
    const PAGE = 200;
    const parts = () => D.ensure(['ifcx', 'import'], () => ({ store: D.require('data/ifcx-store'), importer: D.require('io/importers/ifcx-graph'), join: D.require('io/importers/ifcx-layers').join }));
    const place = (remote) => `/documents/1.0/projects/${encode(remote.project)}/information-models/${encode(remote.model)}`;
    const sumOf = (bytes) => D.require('platform/digest').sha256Hex(bytes);
    const wrong = (key, params, code) => Object.assign(new Error(t('ifcxserver.err.' + key, params)), { code });
    const hex = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
    const bytesFrom = async (connector, path) => new Uint8Array(await opencde.api(connector, path, { responseType: 'arraybuffer', headers: { Accept: 'application/json' } }));

    /** What the server says it can of this, or null. @param {any} connector */
    async function offered(connector) {
      const caps = await opencde.capabilities(connector); const ext = opencde.hasExtension(caps, 'ifcx_changes') ? caps.extensions.ifcx_changes : null;
      return ext && Array.isArray(ext.forms) && ext.forms.includes(FORM) ? ext : null;
    }
    /** The model as it is on the server: its version and the layers the person may see. `hidden` is how many more there are. */
    async function stateOf(connector, remote) {
      const m = await opencde.api(connector, `${place(remote)}/state`);
      if (!m || !Number.isInteger(m.version) || !hex(m.chain) || !Array.isArray(m.layers) || !m.layers.length || !m.layers.every((l) => l && typeof l.id === 'string' && Number.isInteger(l.version) && hex(l.chain) && hex(l.sha256))) throw wrong('answer', { server: connector.name });
      return Object.assign(m, { hidden: Number.isInteger(m.hidden_layers) && m.hidden_layers > 0 ? m.hidden_layers : 0 });
    }
    /** What is kept of it with the dataset: the layers' names and order, and how many are not seen. The order changes neither version nor chain. */
    const about = (m) => ({ names: Object.fromEntries(m.layers.map((l) => [l.id, String(l.name || l.id)])), order: typeof m.layers_etag === 'string' ? m.layers_etag : JSON.stringify(m.layers.map((l) => [l.id, l.on !== false])), hidden: m.hidden });
    /** A layer's file in the version the model was said to have, also when another change has come meanwhile. */
    async function layerBytes(connector, remote, m, l) {
      const bytes = await bytesFrom(connector, `${place(remote)}/layers/${encode(l.id)}?version=${m.version}`);
      if (await sumOf(bytes) !== l.sha256) throw wrong('sum', { what: String(l.name || l.id) });
      return bytes;
    }
    const fileOf = (l) => `${l.id.replace(/[\\/:*?"<>|]+/g, '_').replace(/\.ifcx$/i, '')}.ifcx`;
    /** The receipts after a version up to another, a page at a time. */
    async function receiptsFrom(connector, remote, after, upTo) {
      const out = [];
      for (let at = after; at < upTo;) {
        const page = await opencde.api(connector, `${place(remote)}/changes?after=${at}&limit=${PAGE}`); const list = page && Array.isArray(page.receipts) ? page.receipts : [];
        // A page without a step on would be asked for for ever.
        if (!list.length) throw wrong('answer', { server: connector.name });
        for (const r of list) {
          if (!r || r.version !== at + 1 || !hex(r.change) || !hex(r.chain)) throw wrong('answer', { server: connector.name });
          at++; if (at <= upTo) out.push(r);
        }
      }
      return out;
    }
    /** What has been written about the versions, by dataset: read from the server while the app is open and never kept, so that a name taken away there is gone here. @type {Map<string, Map<number, string>>} */
    const words = new Map();
    const wordsOf = (id) => { if (!words.has(id)) words.set(id, new Map()); return /** @type {Map<number, string>} */ (words.get(id)); };
    const heard = (id, list) => { const m = wordsOf(id); for (const r of list) if (typeof r.message === 'string' && r.message) m.set(r.version, r.message); else m.delete(r.version); };
    /**
     * What is written about the versions on the server, read anew. @param {string} id @returns {Promise<Map<number, string>>} by version
     */
    async function messages(id) {
      const s = await state(id); if (!s || !s.connector) return wordsOf(id);
      const { store } = await parts(); const first = await store.firstOf(id);
      heard(id, await receiptsFrom(s.connector, s.remote, first - 1, s.version));
      return wordsOf(id);
    }
    /**
     * Write something else about a version, or nothing any more. One that is on the server is changed there, which only its author and the
     * project's leader may. @param {string} id @param {number} n @param {string} message
     */
    async function setMessage(id, n, message) {
      const { store } = await parts(); const s = await state(id); const r = (await store.receipts(id)).find((x) => x.version === n);
      if (s && s.connector && r && n <= s.version) {
        try { await opencde.api(s.connector, `${place(s.remote)}/changes/${r.change}/message`, { method: 'PUT', json: { message } }); } catch (err) { throw err.status === 403 ? wrong('author', { n }) : err; }
        heard(id, [{ version: n, message }]);
        if (r.message) await store.setMessage(id, n, '');
      } else await store.setMessage(id, n, message);
    }
    /**
     * Fetch a model as it is now, as a dataset. @param {any} connector @param {{id: string, name?: string}} project @param {string} modelId
     * @returns {Promise<any>} the dataset's facts
     */
    async function fetchModel(connector, project, modelId) {
      if (!(await offered(connector))) throw wrong('none', { server: connector.name });
      const { store, importer, join } = await parts(); const remote = { connector: connector.id, project: project.id, model: modelId };
      const m = await stateOf(connector, remote); const files = [];
      for (const l of m.layers) files.push(new File([/** @type {any} */ (await layerBytes(connector, remote, m, l))], `${String(files.length + 1).padStart(3, '0')}-${fileOf(l)}`));
      const meta = await importer.importFile(files.length > 1 ? join(files) : files[0], {}, String(m.name || modelId));
      try {
        await store.anchor(meta.id, { version: m.version, chain: m.chain, hidden: m.hidden > 0 }, m.layers.map((l) => ({ id: l.id, version: l.version, chain: l.chain, sha256: l.sha256, on: l.on !== false })), Object.assign(remote, about(m), { synced: { version: m.version, chain: m.chain }, proposed: [], lost: [] }));
      } catch (err) { await datasets.remove(meta.id).catch(() => {}); throw err; }
      return datasets.get(meta.id);
    }
    const remoteOf = async (id) => { const meta = await datasets.get(id); return (meta && meta.ifcx && meta.ifcx.remote) || null; };
    /** Where a model is on a server and which of one's own changes have not been sent; null for a model of one's own. No request is made. @param {string} id */
    async function state(id) {
      const remote = await remoteOf(id);
      if (!remote) return null;
      const { store } = await parts(); const connector = await connectors.get(remote.connector);
      const own = await store.receipts(id, remote.synced.version); const waits = new Map((remote.proposed || []).map((p) => [p.now, p]));
      return { remote, connector, version: remote.synced.version, unsent: own.filter((r) => !waits.has(r.change)), proposed: own.filter((r) => waits.has(r.change)).map((r) => Object.assign({}, r, { topic: waits.get(r.change).topic })) };
    }
    /** One's own changes as they would be sent, with the texts in them for the review before sharing. Shapes and other long values are left out. @param {string} id @returns {Promise<Array<{version: number, message: string, texts: string[]}>>} */
    async function outgoing(id) {
      const { store } = await parts(); const s = await state(id); const out = [];
      for (const r of s ? s.unsent : []) {
        const file = await store.changeFile(id, r.change); const texts = [];
        const walk = (v) => { if (typeof v === 'string') { if (v.length <= 4096) texts.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
        if (file) for (const entry of JSON.parse(new TextDecoder().decode(new Uint8Array(file.bytes))).ifcx.data) walk(entry.attributes);
        out.push({ version: r.version, message: r.message, texts });
      }
      return out;
    }
    const there = async (id) => { const s = await state(id); if (!s) throw wrong('local'); if (!s.connector) throw wrong('source'); return s; };
    /** One thing at a time with each model. @type {Map<string, Promise<any>>} */
    const busy = new Map();
    const alone = (id, fn) => { if (busy.has(id)) return Promise.reject(wrong('busy')); const p = Promise.resolve().then(fn).finally(() => busy.delete(id)); busy.set(id, p); return p; };

    /**
     * Fetch what others have made and put it before one's own. Refused with `version_conflict` and `meetings` where both changed the same.
     * @param {string} id @param {{at: number, layers: Record<string, Array<'model'|'change'>>}} [picks] by layer, for the version `at` of the refusal
     * @returns {Promise<{came: number, added?: string[], moved?: boolean, lost?: string[]}>} how many versions came, the names of layers that did, whether their order or which are on did, and those the server no longer shows
     */
    async function catchUp(id, picks) {
      const { store } = await parts(); const s = await there(id); const { remote, connector } = s;
      const m = await stateOf(connector, remote); const from = remote.synced.version; const incoming = [];
      if (m.version < from || (m.version === from && m.chain !== remote.synced.chain)) throw wrong('base', { server: connector.name });
      const had = await store.layers(id); const lostBefore = new Set(remote.lost || []); const here = new Set(had.map((l) => l.id).filter((x) => !lostBefore.has(x))); const own = await store.receipts(id, from);
      const list = await receiptsFrom(connector, remote, from, m.version);
      for (const r of list) {
        const receipt = { version: r.version, change: r.change, chain: r.chain, received_at: String(r.received_at || '') };
        // A layer that is not seen, or one that is new: its place in the chain is kept, and a new one comes with its file below.
        if (r.hidden === true || !here.has(r.layer)) { incoming.push({ receipt, bytes: null }); continue; }
        const kept = own.some((x) => x.change === r.change) ? await store.changeFile(id, r.change) : null;
        const bytes = kept ? new Uint8Array(kept.bytes) : await bytesFrom(connector, `${place(remote)}/changes/${r.change}`);
        if (await sumOf(bytes) !== r.change) throw wrong('sum', { what: String(r.version) });
        incoming.push({ receipt, bytes });
      }
      const come = []; for (const l of m.layers) if (!here.has(l.id)) come.push({ id: l.id, version: l.version, chain: l.chain, sha256: l.sha256, name: fileOf(l), bytes: await layerBytes(connector, remote, m, l) });
      if (incoming.length) await store.rebase(id, from, incoming, { picks, proposed: remote.proposed, remote });
      heard(id, list);
      const now = (await remoteOf(id)) || remote; const next = about(m); const seen = new Set(m.layers.map((l) => l.id));
      const lost = Array.from(here).filter((x) => !seen.has(x)); const all = had.filter((l) => !seen.has(l.id)).map((l) => l.id);
      const kept = Object.assign({}, now, next, { names: Object.assign({}, now.names, next.names), lost: all });
      const line = (layers) => JSON.stringify(layers.filter((l) => here.has(l.id) && seen.has(l.id)).map((l) => [l.id, l.on]));
      const moved = remote.order !== next.order && line(had.map((l) => ({ id: l.id, on: !l.off }))) !== line(m.layers.map((l) => ({ id: l.id, on: l.on !== false })));
      if (come.length || lost.length || moved) await store.regroup(id, { version: m.version, chain: m.chain }, m.layers.map((l) => ({ id: l.id, on: l.on !== false })), come, kept);
      else if (JSON.stringify(kept) !== JSON.stringify(now)) await store.setFacts(id, { remote: kept });
      const name = (x) => String(kept.names[x] || x);
      return Object.assign({ came: incoming.length }, come.length ? { added: come.map((l) => name(l.id)) } : {}, moved ? { moved: true } : {}, lost.length ? { lost: lost.map(name) } : {});
    }
    /** @param {string} id @param {{at: number, layers: Record<string, Array<'model'|'change'>>}} [picks] @returns {Promise<{came: number, added?: string[], moved?: boolean, lost?: string[]}>} */
    const fetchNew = (id, picks) => alone(id, () => catchUp(id, picks));

    /**
     * Send one's own changes in the order they were made, one request for each. When others have been first, theirs come in before and the
     * rest is sent on top. What has got there stays there when the net goes; the next time goes on from it.
     * @param {string} id @param {{picks?: {at: number, layers: Record<string, Array<'model'|'change'>>}, proposal?: boolean}} [o] `proposal`: all of them as proposals
     * @returns {Promise<{sent: number, proposed: number, came: number}>}
     */
    const send = (id, o = {}) => alone(id, async () => {
      const { store } = await parts(); const out = /** @type {any} */ ({ sent: 0, proposed: 0, came: 0 }); let s = await there(id); const connector = s.connector;
      const can = await offered(connector);
      if (!can) throw wrong('none', { server: connector.name });
      if (o.proposal && !can.proposals) throw wrong('proposals', { server: connector.name });
      const took = (got, own = 0) => { out.came += Math.max(0, got.came - own); if (got.added) out.added = (out.added || []).concat(got.added); if (got.lost) out.lost = (out.lost || []).concat(got.lost); if (got.moved) out.moved = true; };
      if (o.picks) { took(await catchUp(id, o.picks)); s = await there(id); }
      for (let round = 0; s.unsent.length;) {
        // Those that wait for an answer go last, so that what is sent does not lean on them.
        if (s.proposed.length && s.proposed[0].version < s.unsent[s.unsent.length - 1].version) { await store.rebase(id, s.version, [], { proposed: s.remote.proposed, remote: s.remote }); s = await there(id); }
        const r = s.unsent[0]; const file = await store.changeFile(id, r.change);
        if (!file) throw wrong('gone', { n: r.version });
        const most = Number(can.limits && can.limits.change_bytes) || 0;
        if (most && file.bytes.byteLength > most) throw wrong('large', { n: r.version, size: i18n.formatBytes(file.bytes.byteLength), most: i18n.formatBytes(most) });
        let got;
        try { got = await opencde.api(connector, `${place(s.remote)}/changes${o.proposal ? '?state=proposal' : ''}`, { method: 'POST', body: await D.require('platform/turns').blob(file.bytes), headers: { 'Content-Type': 'application/json' }, retries: 0 }); } catch (err) {
          // Another came first: its change is taken in, and this one said again after it.
          if ((err.status === 409 || err.status === 412) && round++ < ROUNDS) {
            const got = await catchUp(id); took(got);
            if (!got.came) throw err.status === 409 ? wrong('base', { server: connector.name }) : told(err, r, connector, s.remote.hidden);
            s = await there(id); continue;
          }
          throw err.status ? told(err, r, connector, s.remote.hidden) : err;
        }
        if (!got || (got.state === 'proposal' ? got.change !== r.change : !Number.isInteger(got.version) || !hex(got.chain) || got.change !== r.change)) throw wrong('answer', { server: connector.name });
        if (got.state === 'proposal') {
          const remote = Object.assign({}, s.remote, { proposed: (s.remote.proposed || []).concat({ change: r.change, now: r.change, topic: typeof got.topic === 'string' ? got.topic : '' }) });
          await store.setFacts(id, { remote }); out.proposed++;
        } else {
          out.sent++;
          // The words about it go by themselves, outside every sum; a server that does not take them has the change all the same.
          let kept = false;
          if (r.message) try { await opencde.api(connector, `${place(s.remote)}/changes/${r.change}/message`, { method: 'PUT', json: { message: r.message } }); heard(id, [{ version: got.version, message: r.message }]); } catch (err) { kept = true; D.log('opencde-ifcx', 'message', err); }
          if (got.version === r.version && got.chain === r.chain) await store.known(id, got, Object.assign({}, s.remote, { synced: { version: got.version, chain: got.chain } }), kept);
          else { took(await catchUp(id), 1); if (kept) await store.setMessage(id, got.version, r.message); }
        }
        s = await there(id);
      }
      return out;
    });
    /** What the server refused a change with, said of the version it was. */
    function told(err, r, connector, hidden) {
      // It holds here, where every layer that is seen lies: what it runs into is in one that is not, which the server does not name.
      if (hidden && ['tree', 'dangling_reference', 'version_conflict'].includes(err.code) && !err.path && !(err.conflicts || []).length) return Object.assign(wrong('unseen', { n: r.version, server: connector.name }), { status: err.status, code: err.code });
      const key = { 400: 'refused', 403: 'forbidden', 404: 'missing', 413: 'toolarge', 422: 'refused', 423: 'locked' }[err.status];
      return key ? Object.assign(wrong(key, { n: r.version, server: connector.name, why: err.detail || '' }), { status: err.status, code: err.code, field: err.field }) : err;
    }
    /**
     * The server's signature of a version, held against its own keys. @param {string} id @param {number} n
     * @returns {Promise<{jws: string, keys: any}|null>} null when the version is not signed, or is not on the server
     */
    async function signature(id, n) {
      const s = await state(id);
      if (!s || !s.connector || n > s.version) return null;
      const { store } = await parts(); const r = (await store.receipts(id)).find((x) => x.version === n);
      if (!r) return null;
      let text; try { text = new TextDecoder().decode(await bytesFrom(s.connector, `${place(s.remote)}/versions/${n}/signature`)); } catch (err) { if (err && err.status === 404) return null; throw err; }
      const keys = await opencde.jwks(s.connector); const jws = D.require('api/jws');
      const said = await jws.verify(text, keys, { kind: 'ifcx_version', server: s.connector.baseUrl, fields: { model_id: s.remote.model, project_id: s.remote.project, version: n, chain: r.chain } });
      if (said.state !== 'valid' && said.state !== 'unsupported') throw wrong('signature', { n, server: s.connector.name });
      return { jws: text.trim(), keys };
    }
    return { FORM, offered, fetchModel, state, outgoing, fetchNew, send, messages, wordsOf, setMessage, signature };
  });
})();
