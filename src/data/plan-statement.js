// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The county administrative board's review statement in a comprehensive plan (länsstyrelsens granskningsyttrande, P-379). PBL 3 kap.
 * 16 § says what it covers, and 20 § that the municipality presents it together with the plan. In Boverket's ÖP model an objection is
 * an area of its own category and a section of the type Länsstyrelsens invändning, and the municipality's answer a section of the
 * type Kommentar på länsstyrelsens invändning. `check` tells, for Kontrollera (data/kind-checks): whether a file of the plan is the
 * statement, as far as its name says; the objections' areas that no text concerns; and the objections without an answer. That an answer
 * is given is no requirement, so its lack is only told. Nothing here touches the DOM or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-statement', ['data/plan-links', 'data/plan-stages', 'data/dataset-files', 'data/plan-delivery'], (links, stages, dsFiles, delivery) => {
    const FILE = /granskningsyttrand|l[aä]nsstyrelsens?[ _-]*(gransknings)?[ _-]*yttrand|yttrand.*l[aä]nsstyrels/i;
    const ANSWER = /^kommentar\b.*inv[aä]ndning/i;
    const OBJECTION = /^l[aä]nsstyrelsens?\s+inv[aä]ndning/i;
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();

    /**
     * What a plan shows of the statement.
     * @param {{stage: string, files: string[], sections: Array<{typ: string, rubrik: string, avsnitt: string, objekt: string[]}>, areas: any[]}} p
     *   stage: data/plan-stages; files: the names of the plan's files; areas: the rows of the category of objections
     * @returns {Array<{status: string, key: string, params: any, rows: any[]}>} rows: the areas a finding is about
     */
    function check(p) {
      const out = [];
      const add = (status, key, params = {}, rows = []) => out.push({ status, key: 'kindcheck.op.statement.' + key, params, rows });
      const file = p.files.find((name) => FILE.test(name));
      const objections = p.sections.filter((s) => OBJECTION.test(str(s.typ)));
      const answers = p.sections.filter((s) => ANSWER.test(str(s.typ)));
      const adopted = p.stage === 'antagen' || p.stage === 'lagakraft';
      // Before the review there is no statement to present.
      if (!file && !objections.length && !p.areas.length && (p.stage === 'arbete' || p.stage === 'samrad')) return out;
      if (file) add('ok', 'file', { name: file.split('/').pop() }); else add(adopted ? 'warn' : 'info', 'nofile');
      if (!objections.length && !p.areas.length) { add('info', 'none'); return out; }
      const ids = (list) => new Set(list.flatMap((s) => s.objekt.map((x) => links.key(x))));
      const about = ids(p.sections); const answered = ids(answers);
      const silent = p.areas.filter((r) => !about.has(links.key(r.objektid)));
      if (silent.length) add('warn', 'areas.silent', { n: silent.length }, silent); else if (p.areas.length) add('ok', 'areas.told', { n: p.areas.length });
      if (!answers.length) { add('info', 'noanswer', { n: Math.max(objections.length, p.areas.length) }, p.areas); return out; }
      const open = p.areas.filter((r) => about.has(links.key(r.objektid)) && !answered.has(links.key(r.objektid)));
      if (open.length) add('info', 'areas.open', { n: open.length }, open); else add('ok', 'answered', { n: answers.length });
      return out;
    }
    /** The same for a dataset. @param {any} meta the plan's dataset @param {any[]} areas its rows of the category of objections */
    async function of(meta, areas) {
      const [files, sections] = await Promise.all([dsFiles.list(meta.id), delivery.sectionsOf(meta.id)]);
      return check({ stage: stages.stageOf(meta.plan), files: files.map((f) => str(f.name)), sections, areas });
    }
    return { check, of };
  });
})();
