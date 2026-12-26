// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a model's clash checks found (P-409, P-576), kept in the model's own SQLite file, so that it travels with it in packages, the
 * portable folder, backups and GitHub: `_clash_checks` with the latest run of each kind of check and `_clash_found` with its clashes,
 * `_clash_parts` with the parts a whole was hit in, which say whose the clash is (analysis/clash-triage; a run kept before them has none),
 * `_clash_tests` with the checks the person saved by name (P-953), and `_clash_distances` with the person's own distances in the checks
 * per discipline and where they are from (P-1604).
 * Which of them are approved is kept with the other checks' approvals (data/approvals). They are written without a new `updatedAt`,
 * as the model's links are, since the model itself is not changed, and an undo of the model keeps them (data/datasets KEPT_TABLES).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/clash-store', ['data/datasets', 'platform/storage/idb', 'data/approvals'], (datasets, idb, approved) => {
    const CHECKS = '_clash_checks'; const FOUND = '_clash_found'; const PARTS = '_clash_parts'; const TESTS = '_clash_tests'; const DISTANCES = '_clash_distances';
    /** The kinds of check whose last run is kept per model, the latest. */
    const KEPT = 8;
    const SIDE = [['file', 'fil', 'text'], ['guid', 'guid', 'text'], ['id', 'id', 'integer'], ['typ', 'typ', 'text'], ['namn', 'namn', 'text'], ['vaning', 'vaning', 'text']];
    const FIELDS = ['kontroll', 'nyckel', 'slag', 'prov', 'djup', 'avstand', 'x', 'y', 'z', 'omfang'].concat(...['a', 'b'].map((s) => SIDE.map((f) => s + '_' + f[1])));
    const SCHEMA = [
      `create table if not exists ${CHECKS} (kontroll text primary key, tid text, par text)`,
      `create table if not exists ${FOUND} (kontroll text, nyckel text, slag text, prov text, djup real, avstand real, x real, y real, z real, omfang real, ${['a', 'b'].map((s) => SIDE.map((f) => `${s}_${f[1]} ${f[2]}`).join(', ')).join(', ')})`,
    ];
    const PART_FIELDS = ['kontroll', 'nyckel', 'sida', 'guid', 'klass', 'namn'];
    /** Where the first version kept it, in this browser only. */
    const OLD = (id) => 'ds:' + id + ':clash';
    /** A side's file: its mark, or its dataset for a report from a server. */
    const fileOf = (x) => x.file || x.datasetId || '';
    const num = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

    const rowOf = (check, key, c) => [check, key, c.kind || '', c.check || null, num(c.depth), num(c.distance), num((c.point || [])[0]), num((c.point || [])[1]), num((c.point || [])[2]), num(c.extent)]
      .concat(...[c.a, c.b].map((x) => SIDE.map(([k]) => (k === 'file' ? fileOf(x) : k === 'id' ? num(x.id) : x[k] || ''))));
    /** A kept clash as the check gave it, with its key; `file` and `datasetId` are its file's mark until analysis/clash locates it. */
    function clashOf(r) {
      const side = (at) => { const x = /** @type {any} */ ({}); SIDE.forEach(([k], i) => { x[k] = r[at + i]; }); x.datasetId = x.file; return x; };
      /** @type {any} */ const c = { key: r[1], kind: r[2], depth: r[4], distance: r[5], point: [r[6] || 0, r[7] || 0, r[8] || 0], extent: r[9] || 0, a: side(10), b: side(10 + SIDE.length) };
      if (r[3]) c.check = r[3];
      return c;
    }
    const rowsOf = (res) => (res[0] ? res[0].values : []);
    /** The parts hit of a clash's two sides, a row each. */
    const partsOf = (check, key, c) => ['a', 'b'].flatMap((side) => ((c[side] && c[side].hitParts) || []).map((/** @type {any} */ p) => [check, key, side, p.guid || '', p.typ || '', p.namn || '']));

    /** Whether a model has kept anything, without making the tables. */
    async function has(handle) { return rowsOf(await handle.engine.exec("select count(*) from sqlite_master where type = 'table' and name = ?", [CHECKS]))[0][0] > 0; }
    /** The model with the tables made, and what the first version kept in this browser taken in. @param {string} id */
    async function open(id) {
      const handle = await datasets.ensureOpen(id);
      if (await has(handle)) return handle;
      for (const sql of SCHEMA) await handle.engine.run(sql);
      const old = await idb.loadBlob(OLD(id));
      if (!old) return handle;
      let check = ''; const found = []; const given = [];
      for (const line of new TextDecoder().decode(old).split('\n').filter(Boolean)) {
        let x; try { x = JSON.parse(line); } catch (err) { D.log('clash-store', err); continue; }
        if (x.approved) given.push({ key: x.approved, at: x.at, on: true });
        else if (x.check) { check = x.check; await handle.engine.run(`insert or replace into ${CHECKS} values (?, ?, ?)`, [check, x.at, JSON.stringify(x.pairs || [])]); } else if (check && x.clash) found.push(rowOf(check, x.key, x.clash));
      }
      await handle.engine.insertRows(FOUND, FIELDS, found);
      await approved.table(handle);
      if (given.length) await approved.put(handle, given);
      await keep(id);
      await idb.deleteBlob(OLD(id));
      return handle;
    }
    /** Saved as it is, without a new `updatedAt`: the model has not changed. */
    const keep = (id) => datasets.updateMeta(id, {}, { quiet: true });
    /** One change after the other. @type {Promise<any>} */ let turn = Promise.resolve();
    function inTurn(fn) { const next = turn.then(fn); turn = next.catch(() => {}); return next; }

    /** The last run of a kind of check. @param {string} id @param {string} check @returns {Promise<{at: string, pairs: string[], clashes: Map<string, any>}|null>} */
    const last = (id, check) => inTurn(() => lastOf(id, check));
    async function lastOf(id, check) {
      const handle = await open(id);
      const head = rowsOf(await handle.engine.exec(`select tid, par from ${CHECKS} where kontroll = ?`, [check]))[0];
      if (!head) return null;
      const clashes = new Map();
      for (let at = 0; ; at += 2000) {
        const rows = rowsOf(await handle.engine.exec(`select ${FIELDS.join(', ')} from ${FOUND} where kontroll = ? order by rowid limit 2000 offset ${at}`, [check]));
        for (const r of rows) clashes.set(String(r[1]), clashOf(r));
        if (rows.length < 2000) break;
      }
      const parted = clashes.size && rowsOf(await handle.engine.exec("select 1 from sqlite_master where type = 'table' and name = ?", [PARTS])).length;
      for (let at = 0; parted; at += 5000) {
        const rows = rowsOf(await handle.engine.exec(`select ${PART_FIELDS.join(', ')} from ${PARTS} where kontroll = ? order by rowid limit 5000 offset ${at}`, [check]));
        for (const r of rows) { const c = clashes.get(String(r[1])); const x = c && c[r[2] === 'b' ? 'b' : 'a']; if (x) (x.hitParts = x.hitParts || []).push({ guid: String(r[3] || ''), typ: String(r[4] || ''), namn: String(r[5] || '') }); }
        if (rows.length < 5000) break;
      }
      let pairs = []; try { pairs = JSON.parse(String(head[1])); } catch (err) { D.log('clash-store', err); }
      return { at: String(head[0]), pairs, clashes };
    }
    /**
     * Sets a run in the place of the last of its kind. `change` gets that one and gives the new one with its answer.
     * @param {string} id @param {string} check @param {(before: any) => {run: {pairs: string[], clashes: Map<string, any>}, answer: any}} change @returns {Promise<any>}
     */
    const replace = (id, check, change) => inTurn(async () => {
      const before = await lastOf(id, check);
      const { run, answer } = change(before);
      const { engine } = await open(id);
      const rows = []; const parts = [];
      let n = 0;
      for (const [key, c] of run.clashes) { rows.push(rowOf(check, key, c)); for (const p of partsOf(check, key, c)) parts.push(p); if (++n % 1000 === 0) await new Promise((done) => setTimeout(done, 0)); }
      await engine.run(`delete from ${FOUND} where kontroll = ?`, [check]);
      await engine.run(`insert or replace into ${CHECKS} values (?, ?, ?)`, [check, new Date().toISOString(), JSON.stringify(run.pairs)]);
      await engine.insertRows(FOUND, FIELDS, rows, 2000);
      await engine.run(`create table if not exists ${PARTS} (${PART_FIELDS.map((f) => f + ' text').join(', ')})`); await engine.run(`delete from ${PARTS} where kontroll = ?`, [check]);
      if (parts.length) await engine.insertRows(PARTS, PART_FIELDS, parts, 2000);
      await engine.run(`delete from ${CHECKS} where kontroll not in (select kontroll from ${CHECKS} order by tid desc limit ${KEPT})`);
      for (const table of [FOUND, PARTS]) await engine.run(`delete from ${table} where kontroll not in (select kontroll from ${CHECKS})`);
      await keep(id);
      return answer;
    });
    /** The kinds of check a model has kept, the latest first. @param {string} id @returns {Promise<string[]>} */
    const checks = (id) => inTurn(async () => rowsOf(await (await open(id)).engine.exec(`select kontroll from ${CHECKS} order by tid desc`)).map((r) => String(r[0])));

    /**
     * What a clash measures, as an approval's value: its depth, or its distance for a clearance, and who measured it, since the server's
     * depth is not the app's, nor is the one the app measured before P-1073 (`@here`): an approval given then holds. @param {any} c @param {boolean} [server] @returns {string}
     */
    function valueOf(c, server) { const v = num(c.depth) === null ? num(c.distance) : num(c.depth); return v === null ? '' : `@${server ? 'server' : num(c.depth) === null ? 'here' : 'here2'} ${approved.measure(v)}`; }
    /** The approvals given in a model, the clashes' among them, with what the first version kept taken in. @param {string} id */
    const approvals = async (id) => { await inTurn(() => open(id)); return approved.approvals(id); };
    /** Approves clashes, or takes the approval back. @param {string} id @param {Array<{key: string, value?: string}>} list @param {boolean} on @param {{who?: string, why?: string, n?: number}} [said] n: how many clashes they are, when an older name of one is among them */
    const approve = async (id, list, on, said = {}) => {
      await inTurn(() => open(id));
      return approved.approve(id, list, on, Object.assign({ action: 'clash', words: D.t(on ? 'clash.log.approved' : 'clash.log.reopened', { n: said.n || list.length }) }, said));
    };

    /** The checks saved by name, by their names. @param {string} id @returns {Promise<Array<{name: string, spec: any}>>} */
    const tests = (id) => inTurn(async () => {
      const { engine } = await datasets.ensureOpen(id);
      if (!rowsOf(await engine.exec("select 1 from sqlite_master where type = 'table' and name = ?", [TESTS])).length) return [];
      return rowsOf(await engine.exec(`select namn, val from ${TESTS} order by namn collate nocase`)).flatMap((r) => { try { return [{ name: String(r[0]), spec: JSON.parse(String(r[1])) }]; } catch (err) { D.log('clash-store', err); return []; } });
    });
    /** Saves a check under a name, in place of the one that had it; without `spec` it is taken away. @param {string} id @param {string} name @param {any} spec */
    const saveTest = (id, name, spec) => inTurn(async () => {
      const { engine } = await open(id);
      await engine.run(`create table if not exists ${TESTS} (namn text primary key, val text)`);
      if (spec) await engine.run(`insert or replace into ${TESTS} values (?, ?)`, [name, JSON.stringify(spec)]); else await engine.run(`delete from ${TESTS} where namn = ?`, [name]);
      await keep(id);
    });

    /**
     * The model's own distances in the checks per discipline (analysis/clash-matrix). @param {string} id
     * @returns {Promise<Record<string, {hard: number, clearance: number|null, source: string}>>} by the check's id, in millimetres
     */
    const distances = (id) => inTurn(async () => {
      const { engine } = await datasets.ensureOpen(id);
      if (!rowsOf(await engine.exec("select 1 from sqlite_master where type = 'table' and name = ?", [DISTANCES])).length) return {};
      return Object.fromEntries(rowsOf(await engine.exec(`select prov, hard, fritt, kalla from ${DISTANCES}`)).map((r) => [String(r[0]), { hard: Number(r[1]) || 0, clearance: num(r[2]), source: String(r[3] || '') }]));
    });
    /** Sets the model's own distances, all of them; an empty object goes back to the app's. @param {string} id @param {Record<string, {hard: number, clearance: number|null, source?: string}>} own */
    const setDistances = (id, own) => inTurn(async () => {
      const { engine } = await open(id);
      await engine.run(`create table if not exists ${DISTANCES} (prov text primary key, hard real, fritt real, kalla text)`);
      await engine.run(`delete from ${DISTANCES}`);
      for (const [check, x] of Object.entries(own)) await engine.run(`insert into ${DISTANCES} values (?, ?, ?, ?)`, [check, x.hard, x.clearance, x.source || '']);
      await keep(id);
    });

    return { tests, saveTest, distances, setDistances, CHECKS, FOUND, TABLES: [CHECKS, FOUND, PARTS], fileOf, last, replace, checks, valueOf, approvals, approve };
  });
})();
