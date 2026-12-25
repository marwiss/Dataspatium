// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * XPlanArchiv: a German plan in XPlanGML (`xplan.gml`) zipped with the documents and scanned maps it points to (P-2736). It becomes
 * the plan of data/plan-xplan or data/plan-xplan-fp with the documents as its files, listed under Filer in the plan view. The scanned
 * maps that say where they lie are drawn as rasters over the plan's map (data/plan-sheets, P-2758).
 *
 * The ZIP comes from anywhere, so nothing in it is trusted:
 * - more than LIMITS.entries entries and it is not read at all; what is unpacked is bounded per file and in all by the sizes its
 *   directory states, and a file that turns out larger than stated is stopped there (io/archive entryFile);
 * - a name that leads out of the archive (.., an absolute path, a drive) or has control characters is not read, only told;
 * - only the sorts of files in KINDS are unpacked and kept; any other is told by its name and never opened. A ZIP inside is one of
 *   those. A kept file opens in a tab only when it is a PDF or a picture by its own bytes (data/dataset-files tabType);
 * - the plan file has no document type declaration, so no entities of its own; an address in it is shown and never fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/xplan-archive', ['io/archive', 'io/importers/detaljplan', 'data/plan-xplan', 'data/plan-sheets'], (archive, dpImp, xplan, planSheets) => {
    const MB = 1048576;
    const LIMITS = { entries: 1000, plan: 200 * MB, file: 100 * MB, total: 300 * MB, looked: 5, head: 65536 };
    /** The sorts of files that are kept with the plan, by their ending. */
    const KINDS = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', tif: 'image/tiff', tiff: 'image/tiff', txt: 'text/plain', tfw: 'text/plain', tifw: 'text/plain', tiffw: 'text/plain', pgw: 'text/plain', pngw: 'text/plain', jgw: 'text/plain', jpgw: 'text/plain', jpegw: 'text/plain', wld: 'text/plain', xml: 'application/xml', gml: 'application/gml+xml', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    const ending = (name) => (/\.([^./]+)$/.exec(String(name)) || ['', ''])[1].toLowerCase();
    const isZip = (file) => /\.zip$/i.test(String((file && file.name) || ''));
    /** A name as it may be shown: without control characters and those that turn the direction of writing, and not endlessly long. */
    const shown = (path) => { const s = String(path).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '\ufffd'); return s.length > 200 ? s.slice(0, 199) + '…' : s; };

    /**
     * An entry's place inside the archive with / between its parts, or '' when it is no place there.
     * @param {string} path
     */
    function placeOf(path) {
      const s = String(path).replace(/\\/g, '/');
      if (!s || s.length > 1000 || /^\/|^[a-z]:/i.test(s) || /[\u0000-\u001f\u007f-\u009f]/.test(s)) return '';
      const parts = s.split('/').filter((p) => p && p !== '.');
      return parts.includes('..') ? '' : parts.join('/');
    }

    /** What an archive holds, from its directory only: the entries with a place in it, and the names that have none. @param {Blob} file */
    async function contents(file) {
      const list = (await archive.entries(file)).filter((e) => !/[\\/]$/.test(e.path));
      const inside = new Map(); const refused = [];
      if (list.length > LIMITS.entries) return { inside, refused, count: list.length };
      for (const e of list) {
        const place = placeOf(e.path);
        if (/(^|\/)(__MACOSX\/|\._|thumbs\.db$|desktop\.ini$|\.ds_store$)/i.test(place)) continue;
        if (!place) refused.push({ fil: shown(e.path), why: 'path' });
        else if (inside.has(place)) refused.push({ fil: shown(place), why: 'twice' });
        else inside.set(place, e);
      }
      return { inside, refused, count: list.length };
    }

    /** The places that may be the plan's file: xplan.gml nearest the top when there is one, else the first few .gml and .xml files. */
    function candidates(inside) {
      const depth = (p) => p.split('/').length;
      const all = Array.from(inside.keys()).filter((p) => /\.(gml|xml)$/i.test(p)).sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));
      const named = all.filter((p) => /(^|\/)xplan\.gml$/i.test(p)).filter((p, _i, l) => depth(p) === depth(l[0]));
      return (named.length ? named : all).slice(0, LIMITS.looked);
    }
    /** The files of an archive that hold a plan the app reads. @param {Blob} file @param {Map<string, any>} inside */
    async function plansIn(file, inside) {
      const out = [];
      for (const place of candidates(inside)) {
        try { if (xplan.sniff(await archive.entryHead(file, inside.get(place), LIMITS.head))) out.push(place); } catch (err) { D.log('xplan-archive', place, err); }
      }
      return out;
    }
    /** True when a ZIP is an XPlanArchiv: one of its GML files is a plan of the standard. @param {File} file */
    async function sniff(file) {
      if (!isZip(file)) return false;
      try { const { inside } = await contents(file); return (await plansIn(file, inside)).length > 0; } catch (_err) { return false; }
    }

    /** The place in the archive an address in the plan points to, from the plan file's folder; '' for one elsewhere. @param {string} address @param {string} folder */
    function pointed(address, folder) {
      const s = String(address || '').trim(); if (!s || /^[a-z][a-z0-9+.-]*:/i.test(s) || /^[\\/]{1,2}/.test(s)) return '';
      let name = s.replace(/[?#].*$/, ''); try { name = decodeURIComponent(name); } catch (_e) { /* as it stands */ }
      return placeOf(folder + name);
    }

    /**
     * The scanned maps of a plan among the files kept, with the text of the world file that each names or that lies beside it. A scan the
     * browser has no way to draw as a map (a PDF) is a document only.
     * @param {Array<{lank: string, georef: string}>} named @param {any[]} kept @param {(address: string) => string} find an address's place in the archive
     */
    function sheetsIn(named, kept, find) {
      const files = new Map(kept.map((f) => [f.name.toLowerCase(), f])); const at = (/** @type {string} */ name) => files.get(name.toLowerCase());
      return named.map((s) => ({ file: at(find(s.lank)), georef: at(find(s.georef)) })).filter((s) => s.file && planSheets.drawable(s.file.name)).map(({ file, georef }) => {
        const beside = georef && planSheets.WORLD.test(georef.name) ? georef : planSheets.worldNames(file.name).map(at).find(Boolean);
        return Object.assign({}, file, beside ? { world: new TextDecoder().decode(beside.bytes.subarray(0, 4096)) } : {});
      });
    }
    /** The rasters of a plan shown over its map from the start; the plan itself never waits on them. @param {string} id @param {string[]} rasters */
    async function show(id, rasters) {
      try { await D.ensure(['bearbeta']); await D.require('ui/viz/map-overlays').remember(id, rasters); } catch (err) { D.log('xplan-archive', err); }
    }

    /**
     * The plan of an archive read, and its documents chosen and unpacked with `keep`.
     * @param {File} file @param {any} [options] @param {{keep?: boolean, progress?: Function}} [how]
     */
    async function readArchive(file, options = {}, how = {}) {
      const { inside, refused, count } = await contents(file);
      if (count > LIMITS.entries) throw new Error(D.t('plan.xplanarchive.err.entries', { n: count, max: LIMITS.entries }));
      const found = await plansIn(file, inside);
      if (!found.length) throw new Error(D.t('plan.xplanarchive.err.noplan'));
      if (found.length > 1) throw new Error(D.t('plan.xplanarchive.err.many', { files: found.map(shown).join(', ') }));
      const at = found[0]; const entry = inside.get(at);
      if (entry.size > LIMITS.plan) throw new Error(D.t('plan.xplanarchive.err.size', { name: shown(at), max: LIMITS.plan / MB }));
      const planFile = await archive.entryFile(file, entry);
      const parsed = await dpImp.read(planFile, options);

      const folder = at.includes('/') ? at.slice(0, at.lastIndexOf('/') + 1) : '';
      /** What each file is to the plan, by its place. @type {Map<string, string>} */ const roles = new Map();
      const absent = []; const byLower = new Map(Array.from(inside.keys(), (p) => [p.toLowerCase(), p]));
      for (const paper of parsed.plan.handlingar || []) {
        const place = pointed(paper.lank, folder); if (!place) continue;
        const real = inside.has(place) ? place : byLower.get(place.toLowerCase());
        if (real) roles.set(real, paper.roll); else absent.push({ fil: shown(place), why: 'absent' });
      }
      // The documents the plan names come first, so that they are the ones that have room.
      const files = []; let total = entry.size;
      for (const [place, e] of Array.from(inside).filter(([p]) => p !== at).sort((a, b) => Number(roles.has(b[0])) - Number(roles.has(a[0])) || a[0].localeCompare(b[0]))) {
        const size = Math.max(e.size, e.compressed); const type = KINDS[ending(place)];
        const why = !type ? 'kind' : e.encrypted ? 'encrypted' : e.method !== 0 && e.method !== 8 ? 'method' : size > LIMITS.file ? 'size' : total + size > LIMITS.total ? 'total' : '';
        if (why) { refused.push({ fil: shown(place), why }); continue; }
        total += size; files.push({ place, entry: e, type });
      }
      const kept = []; const listed = [];
      for (const f of files) {
        if (how.keep) {
          if (how.progress) how.progress({ step: 'read', file: shown(f.place) });
          try { kept.push({ name: f.place, kind: 'bilaga', type: f.type, bytes: new Uint8Array(await (await archive.entryFile(file, f.entry)).arrayBuffer()) }); } catch (err) { D.log('xplan-archive', f.place, err); refused.push({ fil: shown(f.place), why: 'broken' }); continue; }
        }
        listed.push(Object.assign({ namn: f.place, roll: 'bilaga' }, roles.has(f.place) ? { typ: roles.get(f.place) } : {}));
      }
      const sheets = sheetsIn(parsed.sheets || [], kept, (address) => { const p = pointed(address, folder); return inside.has(p) ? p : byLower.get(p.toLowerCase()) || ''; });
      const told = refused.concat(absent).map((x) => x.fil + ': ' + D.t('plan.xplanarchive.left.' + x.why));
      const plan = Object.assign({}, parsed.plan, { leverans: { arkiv: String(file.name || ''), filer: [{ namn: at, roll: 'original' }].concat(listed), varningar: told } });
      return { plan, rows: parsed.rows, format: parsed.format, at, planFile, kept, listed, refused, absent, sheets };
    }

    /** Preview for Inhämta: the plan's facts, its rows as a table and what lies beside it. @param {File} file */
    async function preview(file, options = {}) {
      const r = await readArchive(file, options);
      const columns = dpImp.columnsFor(r.plan);
      return { kind: 'plan', format: 'xplan-archive', plan: r.plan, planFormat: r.plan.format, header: true, columns: columns.map((c) => c.name), declaredTypes: columns.map((c) => c.type),
        dataRows: D.require('data/plan').toRows(r.rows, columns).slice(0, options.previewRows || 100), totalRows: r.rows.length, datasetName: r.plan.namn || String(file.name).replace(/\.zip$/i, '') };
    }
    /** The archive → one plan dataset with its documents. @param {File} file @param {any} [options] @param {string} [name] @param {Function} [progress] */
    async function importFile(file, options = {}, name, progress) {
      const r = await readArchive(file, options, { keep: true, progress });
      if (r.plan.slag === 'oversiktsplan') for (const row of r.rows) row.fil = r.at;
      const drawn = await planSheets.drawAll(r.sheets, { crs: r.plan.crs, rows: r.rows, plan: name || r.plan.namn, progress });
      if (drawn.left.length) r.plan.leverans.varningar = r.plan.leverans.varningar.concat(drawn.left.map((x) => shown(x.fil) + ': ' + D.t('plan.xplanarchive.left.' + x.why)));
      if (drawn.made.length && r.plan.anteckning === D.t('plan.xplan.outline')) r.plan.anteckning = D.t('plan.xplan.outline.sheet');
      const original = { name: r.at, kind: 'original', type: KINDS.gml, bytes: new Uint8Array(await r.planFile.arrayBuffer()) };
      // The archive itself too, byte for byte, so that the plan can leave as it came (io/export `plan-original`, B-405).
      const whole = file.size <= LIMITS.file;
      if (!whole) r.plan.leverans.varningar = r.plan.leverans.varningar.concat(shown(file.name) + ': ' + D.t('plan.xplanarchive.left.whole'));
      const files = [original].concat(r.kept, whole ? [{ name: String(file.name), kind: D.require('data/dataset-files').ARCHIVE, type: 'application/zip', bytes: file }] : []);
      const rasters = drawn.made.map((x) => x.id); let made;
      try {
        made = await dpImp.createPlanDataset(r.plan, r.rows, name || r.plan.namn || String(file.name).replace(/\.zip$/i, ''),
          { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'xplan-archive', planFormat: r.plan.format, archive: whole }, files);
      } catch (err) { for (const id of rasters) await D.require('data/datasets').remove(id); throw err; }
      if (rasters.length) await show(made.id, rasters);
      return made;
    }

    return { id: 'xplanarchive', kind: 'plan', detect: () => false, LIMITS, placeOf, pointed, sniff, readArchive, preview, importFile };
  });
})();
