// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A fault reported in a room, as it travels from the phone to the computer (P-2549): a BCF topic of the type Fault with the room by GlobalId, the subject as its label,
 * the words and the photos, so that any program with BCF can read it. Who reports is the topic's author when the person has let the name go along (ui/share/issue-review),
 * and never comes into the model: the computer shows it beside the report (ui/bearbeta/log-faults). The phone page has none of the datasets, so nothing here needs them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/fault-report', ['data/bcf-xml', 'data/exif'], (bcfXml, exif) => {
    /** The topic type; a word of BCF's own lists would not tell a report from a remark. */ const TYPE = 'Fault'; const NAME = 200;
    const clean = (v) => String(v === null || v === undefined ? '' : v).trim();
    /** The first line of what was said, as long as a name may be. @param {any} words */
    const lineOf = (words) => { const line = clean(words).split(/\r?\n/)[0].trim(); return line.length > NAME ? line.slice(0, NAME - 1).trimEnd() + '…' : line; };
    /** A report's number, the same for the same report each time its file is read: F- and the first eight signs of its guid in the file. @param {string} guid */
    const numberOf = (guid) => 'F-' + clean(guid).replace(/[^0-9a-f]/gi, '').slice(0, 8).toUpperCase();
    /** What the review reads of a row on the phone. @param {any} row @returns {{words: string}} */
    const textsOf = (row) => ({ words: clean(row.values && row.values.anmarkning) });
    /**
     * A row of the phone as an item of data/bcf-xml `write`. The topic has the same guid each time, so that one sent again is known. @param {any} faultsOf the form's `faults` @param {any} row
     * @param {{words: string, by: string, photos: Array<{name: string, type: string, bytes: Uint8Array}>, box?: number[]|null}} parts as the review lets them leave; by: '' when nobody is named; box: the room's, x, y and z of its least corner and its greatest
     */
    async function itemOf(faultsOf, row, parts) {
      const p = row.place || {}; const subject = clean(row.values && row.values.amne); const said = (faultsOf.subjects || []).find((/** @type {any} */ x) => x.value === subject);
      const label = said ? said.label : ''; const topic = /** @type {any} */ ({ guid: await bcfXml.guidOf('fault', String(row.id)), title: [p.name, lineOf(parts.words)].filter(Boolean).join(': ').slice(0, 250), description: parts.words, topic_type: TYPE, topic_status: 'Open', creation_date: row.createdAt });
      if (label) topic.labels = [label]; if (parts.by) topic.creation_author = parts.by; if (row.revision) topic.modified_date = row.updatedAt;
      const b = parts.box || [0, 0, 0, 1, 1, 1]; const camera = bcfXml.cameraOfBox({ min: b.slice(0, 3), max: b.slice(3) });
      const view = () => ({ guid: bcfXml.newGuid(), perspective_camera: camera, components: { selection: p.guid ? [{ ifc_guid: p.guid, originating_system: 'Dataspatium' }] : [], coloring: [], visibility: { default_visibility: true } } });
      const viewpoints = /** @type {any[]} */ ([]); const documents = /** @type {any[]} */ ([]);
      for (const photo of parts.photos) { const bytes = exif.strip(photo.bytes); if (/^image\/(jpeg|png)$/.test(photo.type)) viewpoints.push({ viewpoint: view(), snapshot: { bytes, type: photo.type } }); else documents.push({ filename: photo.name, bytes }); }
      // The room goes along in a view also when there is no photo.
      if (!viewpoints.length) viewpoints.push({ viewpoint: view() });
      return { topic, comments: [], viewpoints, header: faultsOf.header || [], documents };
    }
    /** @param {any} faultsOf @param {any[]} items @returns {Promise<Blob>} */
    const write = (faultsOf, items) => bcfXml.write(items, { projectName: faultsOf.name });
    /**
     * @typedef {{guid: string, ident: string, words: string, subject: string, day: string, by: string, places: string[], photos: Array<{name: string, type: string, bytes: Uint8Array}>}} Report places: GlobalIds; by: who reported, '' when the file does not say
     */
    /** The reports of a BCF file; a topic of another type is none, unless every topic is asked for. @param {Uint8Array} bytes @param {{all?: boolean}} [o] @returns {Promise<Report[]>} */
    async function read(bytes, o = {}) {
      const got = await bcfXml.read(bytes); const of = (/** @type {any[]} */ list, /** @type {string} */ guid) => (list || []).filter((x) => x.topic_guid === guid);
      return got.topics.filter((/** @type {any} */ x) => o.all || clean(x.topic_type) === TYPE).map((/** @type {any} */ x) => {
        const ident = numberOf(x.guid); const by = clean(x.creation_author); const shots = of(got.snapshots, x.guid);
        return { guid: x.guid, ident, words: clean(x.description) || clean(x.title), subject: clean((x.labels || [])[0]), day: clean(x.creation_date).slice(0, 10), by: by === bcfXml.TOOL_AUTHOR ? '' : by, places: Array.from(new Set(of(got.components, x.guid).filter((c) => c.role === 'selection' && bcfXml.isIfcGuid(c.ifc_guid)).map((c) => c.ifc_guid))),
          photos: shots.map((/** @type {any} */ s, /** @type {number} */ i) => ({ name: `${ident}-${i + 1}.${s.type === 'image/png' ? 'png' : 'jpg'}`, type: s.type || 'image/jpeg', bytes: s.bytes })) };
      });
    }
    return { TYPE, lineOf, numberOf, textsOf, itemOf, write, read };
  });
})();
