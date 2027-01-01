// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A file that refers to records it lacks, from its import to its export, through the interface alone (P-709; tests/person): taken in
 * in Inhämta, a wall's name changed in Bearbeta, the change previewed and approved, the model saved as IFC in Exportera and taken in
 * again. The change is there, every element is, and the approval says what became of the references that were broken from the start.
 * Needs Python (?python=1), which writes the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { start, waitFor, wait } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const python = async () => { try { if (new URLSearchParams(location.search).get('python') === '1') return true; } catch (_e) { /* no address */ } return !!(await D.require('engines/python/catalog').cachedRuntime()); };
  const say = (text) => console.log(`DATASPATIUM-LOG: RESA | brutna referenser | ${text}`.slice(0, 900));
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  /** A record's references that no record of the file answers to: [from, to] by STEP id. @param {string} text */
  function broken(text) {
    const lines = Array.from(text.matchAll(/^\s*#(\d+)\s*=\s*(.*?);\s*$/gm)); const have = new Set(lines.map((m) => m[1]));
    return lines.flatMap((m) => Array.from(m[2].replace(/'[^']*'/g, "''").matchAll(/#(\d+)/g)).filter((r) => !have.has(r[1])).map((r) => [Number(m[1]), Number(r[1])]));
  }
  /** The house with a member too many in a relation, a relation whose property set is gone and a storey's list with one that is gone. */
  function file() {
    let rel = 0; let list = 0;
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3, spaces: true }).split('\n').map((l) => {
      if (/^#\d+=IFCRELDEFINESBYPROPERTIES/.test(l)) { rel += 1; if (rel === 1) return l.replace(/,\(#(\d+)\),/, ',(#$1,#990001),'); if (rel === 2) return l.replace(/#\d+\);$/, '#990002);'); }
      if (/^#\d+=IFCRELCONTAINEDINSPATIALSTRUCTURE/.test(l) && list++ === 0) return l.replace(/,\(#/, ',(#990003,#');
      return l;
    }).join('\n');
    return new File([text], 'brutna-referenser.ifc');
  }

  test('journey, broken references: a file that lacks records is taken in, a name changed, approved, saved as IFC and read back', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const made = []; const p = await start(); const { root, shell } = p;
    const typesOf = async (id) => Object.fromEntries((await D.require('data/model').rowsOf(id, 'select typ, count(*) as n from data group by typ')).map((r) => [String(r.typ), Number(r.n)]));
    const namesOf = async (id) => (await D.require('data/model').rowsOf(id, "select namn from data where typ like 'IfcWall%'")).map((r) => String(r.namn)).sort();
    try {
      const f = file(); const was = broken(await f.text());
      assert.deepEqual(was.map((x) => x[1]).sort(), [990001, 990002, 990003], 'the file lacks three records');
      const ds = await p.takeIn([f]); made.push(ds.id);
      const types = await typesOf(ds.id); const names = await namesOf(ds.id); say(`taken in: ${JSON.stringify(types)}`);
      await p.pick(ds.id).catch(() => shell.store.set({ selectedId: ds.id }));
      await p.mode('rita');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      // Below 760 px the object panel is a sheet, away until it is asked for.
      if (/** @type {HTMLElement} */ (root.querySelector('.dm-shell')).getAttribute('data-left') === 'closed') await p.press('[data-panel-toggle="left"]', 'the object panel');
      const section = await p.until('.dm-left dm-collapsible[data-pane-section="structure"]', 'Struktur');
      if (!section.details.open) section.querySelector('summary').click();
      const find = await p.until('[data-model-structure-search]', 'the search in Struktur'); find.value = names[0]; find.dispatchEvent(new Event('input'));
      await p.press(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).filter((b) => (b.textContent || '').includes(names[0])).map((b) => (b.matches('button') ? b : b.querySelector('[data-part="main"]') || b)).pop(), names[0]).catch(async () => {
        /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).filter((b) => (b.textContent || '').includes(names[0])).pop()).click(); });
      await p.press('.dm-right [data-model-edit-element] button', 'Ändra', 60000);
      await p.write('[data-element-edit-field="name"]', 'Lagad vägg', 'the name', 60000);
      await p.press('[data-element-edit-add] button', 'Lägg till');
      await waitFor(() => p.see('.dm-right [data-ai-changes] li'), 10000, 'the step in Ändringar');
      await p.press(p.named(t('ai.change.preview'), '.dm-right'), t('ai.change.preview'));
      const approve = p.named(t('ai.change.approve'), '.dm-right');
      const problem = () => Array.from(root.querySelectorAll('.dm-right .dm-error, [data-changes-error]')).map((e) => squash(e.textContent)).filter(Boolean).join(' / ');
      await waitFor(() => { const b = approve(); return (b && !b.querySelector('button').disabled) || problem(); }, 300000, 'the preview');
      say('the preview says: ' + squash((p.see('[data-ai-report]') || {}).textContent));
      assert.equal(problem(), '', 'nothing in the way of the change');
      await p.press(approve, t('ai.change.approve'));
      await wait(200);
      const d = document.querySelector('dialog[open]');
      assert.ok(d && squash(d.textContent).includes(t('readloss.values', { n: 1, list: 'IFCRELDEFINESBYPROPERTIES.6 (1)' })) && /IFCRELDEFINESBYPROPERTIES\.5 \(1\)/.test(d.textContent) && /IFCRELCONTAINEDINSPATIALSTRUCTURE\.5 \(1\)/.test(d.textContent), 'all three are told of before the approval: ' + squash(d && d.textContent));
      if (d) { say('asked: ' + squash(d.textContent)); /** @type {HTMLElement} */ (Array.from(d.querySelectorAll('.dm-dialog-actions button')).pop()).click(); }
      await waitFor(async () => (await namesOf(ds.id)).includes('Lagad vägg'), 60000, 'the approved name in the model');
      assert.deepEqual(await typesOf(ds.id), types, 'every element left after the approval');
      await p.mode('exportera');
      const format = await waitFor(() => Array.from(document.querySelectorAll('.dm-center dm-select')).find((x) => x.getAttribute('label') === t('export.format') && (x.options || []).some((o) => o.value === 'model-original')), 15000, 'the format IFC');
      format.value = 'model-original'; format.dispatchEvent(new Event('change', { bubbles: true }));
      await p.press(p.named(t('export.run')), t('export.run'));
      const out = await waitFor(() => p.saved.find((x) => /\.ifc$/i.test(x.name)), 30000, 'the file saved');
      const text = await out.blob.text(); const now = broken(text); say(`broken before: ${JSON.stringify(was)}, after: ${JSON.stringify(now)}`);
      const back = await p.takeIn([new File([text], 'ater.ifc')]); made.push(back.id);
      assert.deepEqual([await typesOf(back.id), (await namesOf(back.id)).includes('Lagad vägg')], [types, true], 'read back the same');
      assert.ok(now.every(([, to]) => was.some((x) => x[1] === to)), 'no reference broken by the change');
      return `${was.length} broken before, ${now.length} after`;
    } finally {
      await p.leave(); D.require('viz/model-draw').clearCache(); await datasets.flushSaves();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 600000);
})();
