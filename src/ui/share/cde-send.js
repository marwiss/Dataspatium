// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela: a dataset, or its original file, to a project on an OpenCDE server. The dataset is written in a file format from a copy
 * that has been through the review, or the original is sent after the warning (an IFC model's file through the review, which
 * looks inside it and cleans the copy), and the file goes up through the Documents API
 * (the server's own page asks for title and version) or as a BCF document. A dataset that came from the CDE can go back as a new
 * version of the same document. A workspace bundle (the package dialog, through the review) goes the same way, so that two
 * Dataspatium users share through the server; the source view's files card receives it on the other side. A model fetched from
 * Dataregium and changed since in the table or with Python can instead go as a change proposal (decision F123 a): the changes from
 * the base version's file (fetched from the server, since each step replaces the model's own) to the model's, in the server's form,
 * through the review and ui/share/change-proposal, as in the AI panel; when the changes cannot carry what changed (new or deleted
 * elements, relationships, shapes) and the server takes files, the whole file goes instead, through the review as an upload
 * (decision F124 a). When the server has a newer version than the one the model was fetched as, the proposal first merges what came
 * between into the model in the browser (data/ifc-merge, IfcMerge's rules, PLAN 18): a clean merge becomes the model and the proposal
 * is made against the latest version, and conflicts are listed here before anything goes; the server still decides at the approval.
 * When bytes of a file would be lost (read as replacement characters), the proposal asks before it goes, with *Choose encoding* as
 * the way out; a file whose encoding was a guess can be named one under *More options* and the merge run again (`encodings`).
 * A 412 of the server's ifcmerge names the branch it keeps the upload on for a while (its phase 5.5): the panel compares it with the
 * latest version in Bearbeta's 3D view, and says so when the branch is gone. Each conflict, of the merge here or of the server's 412,
 * can be settled by a choice (keep mine, take the latest; F603 a): the app then fetches the latest version, merges here with the
 * choices (data/ifc-merge `choices`) and sends on it what merged.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/cde-send', ['ui/base', 'ui/basic', 'data/datasets', 'data/kinds', 'data/model', 'data/ifc-ops', 'data/ifc-merge', 'api/connectors', 'ui/share/review', 'data/share-scan', 'platform/tier', 'ui/settings/tier', 'data/ifc-validation', 'data/dangling', 'ui/thing-words', 'ui/share/conflict-groups'], (base, basic, datasets, kinds, model, ifcOps, ifcMerge, connectors, review, shareScan, tier, tierUi, validation, dangling, thingWords, conflictGroups) => {
    const { h, t, i18n, replace } = base;
    const { brief, labelOf: labelIn } = thingWords;
    /** The file's own name and the program that wrote it, in its header, which are no collisions (data/ifc-merge). */
    const HEADER_NAME = /^FILE_NAME\.(name|0|preprocessor_version|4)$/i;
    /** A side's value in a conflict row: "borttagen" where base had it and the side has not. @param {any} x @param {string} side */
    const sideValue = (x, side) => (x[side] === null && x.base !== null && x.base !== undefined ? t('cde.send.conflict.deleted') : brief(x[side]));
    /**
     * The reading of a merge in a few words after the done line: each side's encoding worth a word and the strings written again.
     * @param {{sides: any[], reencoded: number}} rd @param {string} theirs
     */
    function readingWords(rd, theirs) {
      const parts = rd.sides.map((x) => t('cde.merge.encoding', { side: sideName(x.side, theirs), encoding: x.encoding || '?' }) + (x.certain ? '' : ' ' + t('cde.merge.encoding.unsure')) + (x.mixed ? ' ' + t('cde.merge.encoding.mixed') : '') + (x.replaced ? ' ' + t('cde.merge.encoding.lost', { n: i18n.formatNumber(x.replaced) }) : ''));
      if (rd.reencoded) parts.push(t('cde.merge.reencoded', { n: i18n.formatNumber(rd.reencoded) }));
      return parts.length ? ' ' + parts.join(' ') : '';
    }
    /**
     * The alignment and the settled owner-history conflicts of a merge in a few words after the done line.
     * @param {{aligned: {paired: number, unpaired: number, blocked: number}|null, resolved: number}} al
     */
    function alignmentWords(al) {
      const parts = [];
      if (al.aligned) {
        parts.push(t('cde.merge.aligned', { n: i18n.formatNumber(al.aligned.paired) }));
        const lone = al.aligned.unpaired + al.aligned.blocked;
        if (lone) parts.push(t('cde.merge.aligned.unpaired', { n: i18n.formatNumber(lone) }));
      }
      if (al.resolved) parts.push(t('cde.merge.resolved.history', { n: i18n.formatNumber(al.resolved) }));
      return parts.length ? ' ' + parts.join(' ') : '';
    }
    /** A side's name in the merge's words: the model here, theirs (as the place names it) or both. */
    const sideName = (side, theirs) => (side === 'ours' ? t('cde.merge.side.ours') : side === 'theirs' ? theirs : side === 'base' ? t('cde.merge.side.base') : t('cde.merge.side.both'));
    const opName = (op) => (op ? t('cde.merge.op.' + op) : '–');
    /** Which project the server's own page has chosen when it opens, or that it must be chosen there as well (G746). @param {boolean} opensOn @param {string} project */
    const pageProject = (opensOn, project) => t(opensOn ? 'cde.send.page.project' : 'cde.send.page.choose', { project });
    /** That a new document went to another project than the one chosen here, as the server's page allows. @param {any} project the one that lists it @param {any} chosen */
    const landedElsewhere = (project, chosen) => (project && chosen && project.project_id !== chosen.project_id ? ' ' + t('cde.send.elsewhere', { project: project.name, chosen: chosen.name }) : '');
    /**
     * One conflict of the app's merge as a line, in the form of the server's conflict_details (key, base, ours, theirs) with what each
     * side did; a whole file, a duplicated GlobalId and who deleted are said in words. Rendered as text, never as markup.
     * @param {any} x an entry of data/ifc-merge details @param {string} theirs the other side's name
     */
    function mergeLine(x, theirs) {
      const kind = t('cde.merge.kind.' + x.kind);
      let text;
      if (x.kind === 'file') {
        const side = x.ours !== null ? 'ours' : 'theirs';
        text = `${kind}: ${t('cde.merge.file.' + (x.ours !== null ? x.ours : x.theirs), { side: sideName(side, theirs) })}`;
      } else if (x.kind === 'duplicate-globalid') {
        text = `${kind}: ${t('cde.merge.duplicate', { guid: String(x.guid || '?'), ref: String(x.ref), id: String(x.step_id), ours: brief(x.ours), theirs: brief(x.theirs) })}`;
      } else if (thingWords.valuesOf(x)) text = thingWords.valueLine(x, theirs);
      else {
        text = t('cde.merge.row', { kind, key: thingWords.mergeName(x), base: brief(x.base), ours: brief(x.ours), theirs: brief(x.theirs), ourOp: opName(x.ops.ours), theirOp: opName(x.ops.theirs) });
        const more = [x.deletedBy ? (x.kind === 'reference-to-deleted' && x.ref !== null ? t('cde.merge.deleted', { ref: String(x.ref), who: sideName(x.deletedBy, theirs) }) : t('cde.merge.deleted.self', { who: sideName(x.deletedBy, theirs) })) : ''];
        // Kept, the changed instance would share its GlobalId with what the deleting side added (IfcMerge 0.4.0, its rules 9.1).
        if (x.duplicateIfKept && x.duplicateIfKept.length) {
          more.push(t('cde.merge.duplicate.kept', { guid: x.duplicateIfKept[0].globalId, ids: x.duplicateIfKept.map((d) => '#' + d.id).join(', '), who: sideName(x.duplicateIfKept[0].side, theirs) }));
        }
        text = thingWords.sentences(text, more);
      }
      return text;
    }
    /**
     * The files of a merge whose bytes would be lost, as sentences: how many bytes, in which file, read as what.
     * @param {any} m the merge's state (its `reading`) @param {string} theirs the other side's name @returns {string[]}
     */
    const lossLines = (m, theirs) => ((m.reading && m.reading.sides) || []).filter((x) => x.replaced > 0)
      .map((x) => t('cde.merge.lost.side', { n: i18n.formatNumber(x.replaced), side: sideName(x.side, theirs), encoding: x.encoding || '?' }));
    /**
     * Before a clean merge whose bytes would be lost becomes the model and goes: the person sends anyway (true), or chooses an
     * encoding ('choose'), or cancels (anything else); nothing is changed until then.
     * @param {any} ui ctx.ui @param {any} m the merge's state @param {string} theirs the other side's name
     * @returns {Promise<true|'choose'|null>}
     */
    async function confirmLoss(ui, m, theirs) {
      const got = await ui.dialog.open({ title: t('cde.merge.lost.title'), help: 'server#skicka-tillbaka',
        body: h('div', { class: 'dm-stack-sm', 'data-cde-merge-loss': '' }, lossLines(m, theirs).map((text) => h('p', { text })), h('p', { class: 'dm-help', text: t('cde.merge.lost.hint') })),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.merge.lost.send'), value: 'send' }, { label: t('cde.merge.lost.choose'), variant: 'primary', value: 'choose', primary: true }] });
      return got === 'send' || got === true ? true : got === 'choose' ? 'choose' : null;
    }
    /**
     * Under *More options*, when a file's encoding was a guess, lost bytes or was named by the person: an encoding per such file (the
     * guess by default) and *Merge again*, which runs the proposal again with them. A merge that became the model is taken back first
     * (data/ifc-merge takeBack), as long as nothing has changed the model since (P-523).
     * @param {any} m @param {string} theirs @param {(encodings: Record<string, string>) => void} again
     */
    function encodingChoice(m, theirs, again) {
      const chosen = Object.assign({}, m.encodings || {});
      const read = (m.reading && m.reading.sides) || [];
      const sides = read.filter((x) => !x.certain || x.replaced > 0 || chosen[x.side])
        .concat(Object.keys(chosen).filter((side) => !read.some((x) => x.side === side)).map((side) => ({ side })));
      if (!sides.length) return null;
      const names = D.require('data/ifc-merge').ENCODINGS;
      return h('details', { class: 'dm-more', 'data-cde-merge-encodings': '', open: !!m.open }, h('summary', { text: t('common.more') }),
        h('div', { class: 'dm-stack-sm' },
          h('p', { class: 'dm-help dm-xs', text: t(m.state === 'clean' ? 'cde.merge.encoding.hint.done' : 'cde.merge.encoding.hint') }),
          sides.map((x) => basic.select(t('cde.merge.encoding.choose', { side: sideName(x.side, theirs) }),
            [{ value: '', label: chosen[x.side] ? t('cde.merge.encoding.auto') : t('cde.merge.encoding.guessed', { encoding: x.encoding || '?' }) }].concat(names.map((e) => ({ value: e, label: e }))),
            chosen[x.side] || '', (v) => { if (v) chosen[x.side] = v; else delete chosen[x.side]; }, { 'data-cde-merge-encoding-choice': x.side })),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('cde.merge.again'), icon: 'refresh-cw', size: 'sm', title: t('cde.merge.again.hint'), 'data-cde-merge-again': '', onClick: () => again(Object.assign({}, chosen)) }))));
    }
    /** Whether a conflict the server names is in something worked out from the shapes: the surface between a room and what bounds it, or a length, area or volume. @param {any} x a `conflict_details` row */
    const isWorkedOut = (x) => (/^IfcRelSpaceBoundary/i.test(String(x.entity)) && x.attribute === 'ConnectionGeometry') || (/^IfcQuantity(Length|Area|Volume)$/i.test(String(x.entity)) && /^(Length|Area|Volume)Value$/.test(String(x.attribute)));
    /**
     * What a clean merge did with the rooms (P-259): the conflicts on their boundary surfaces that the app settled itself, the rooms
     * both sides changed around, whose surfaces were worked out anew or wait for the button, and a wall of one side straight through
     * a room of the other's. @param {any} m the merge's state (`derived`, `rooms`: data/merge-rooms find) @param {(() => void)|undefined} act
     */
    function roomLines(m, act) {
      const r = m.rooms; const out = [];
      const work = D.require('data/merge-rooms');
      if (m.derived) out.push(h('p', { class: 'dm-help dm-xs', 'data-cde-merge-derived': String(m.derived), text: t('mergerooms.derived', { n: m.derived }) }));
      if (m.counted) out.push(h('p', { class: 'dm-help dm-xs', 'data-cde-merge-counted': String(m.counted), text: t('mergeqty.derived', { n: m.counted }) }));
      if (!r) return out;
      // What is left to do is never said without the way to do it.
      if (r.rooms.length && (act || r.state === 'done')) {
        out.push(h('p', { class: r.state === 'done' ? 'dm-help dm-xs' : 'dm-warn dm-xs', 'data-cde-merge-rooms': r.state, text: work.say(r.rooms, r.state === 'done' ? 'done' : r.state === 'failed' ? 'failed' : 'due', r.detail) }));
        if (act && r.state !== 'done') out.push(h('div', { class: 'dm-row-wrap' }, basic.button({ label: work.label(r.rooms, 'button'), icon: 'refresh-cw', size: 'sm', loading: r.state === 'busy', title: work.label(r.rooms, 'button.hint'), 'data-cde-merge-rooms-run': '', onClick: act })));
      }
      if (r.nameless) out.push(h('p', { class: 'dm-warn dm-xs', 'data-cde-merge-rooms-nameless': String(r.nameless), text: t('mergerooms.nameless', { n: r.nameless }) }));
      for (const x of r.through.slice(0, 5)) out.push(h('p', { class: 'dm-warn dm-xs', 'data-cde-merge-through': '', text: t('mergerooms.through', x) }));
      return out;
    }
    /**
     * The rooms of a merge that just became the model: found, and worked out at once when Python runs or is needed anyway. A fault
     * here never stops what the merge was made for. @param {string} id @param {any} result @param {any} m the merge's state @param {boolean} now @param {number|null} [version] the server's version merged with
     */
    async function settleRooms(id, result, m, now, version = null) {
      const rooms = D.require('data/merge-rooms');
      m.derived = result.derived || 0; m.counted = result.counted || 0;
      try {
        m.rooms = await rooms.gather(id, result, await rooms.due(id));
        // What an earlier merge left goes with this one's, and is kept with the model until it is done: asked about before the model goes (roomsFirst).
        if (m.rooms && m.rooms.rooms.length) await rooms.keepDue(id, m.rooms, version);
        if (m.rooms && (now || rooms.ready())) await rooms.recompute(id, m.rooms, m.mark);
      } catch (err) { D.log('cde', 'the rooms after the merge', err); }
    }
    /**
     * Before a merged model goes (P-3061): rooms both sides changed around have boundaries that do not fit the walls until they are
     * worked out anew. Done at once when Python runs; otherwise the person is asked, and nothing goes without an answer.
     * @param {any} ui ctx.ui @param {string} id @param {any} [m] the merge's state, when it was made just now
     * @returns {Promise<{go: boolean, note: string}>} note: what the version's message has to say when it goes without
     */
    async function roomsFirst(ui, id, m) {
      const rooms = D.require('data/merge-rooms'); const kept = await rooms.due(id);
      if (!kept.length) return { go: true, note: '' };
      const left = m && m.rooms && (!m.datasetId || m.datasetId === id) && m.rooms.state !== 'done' ? m.rooms : { rooms: kept, nameless: 0, through: [], state: 'due', detail: '' };
      for (let start = rooms.ready() && left.state !== 'failed'; ; start = true) {
        if (start) {
          await rooms.recompute(id, left, m && m.mark);
          if (left.state === 'done') return { go: true, note: '' };
        }
        const got = await ui.dialog.open({ title: rooms.label(left.rooms, 'ask.title'), help: 'server#skicka-tillbaka',
          body: h('div', { class: 'dm-stack-sm', 'data-merge-rooms-ask': String(kept.length) }, h('p', { text: rooms.say(left.rooms, 'ask') }), left.state === 'failed' ? h('p', { class: 'dm-warn', text: rooms.say(left.rooms, 'failed', left.detail) }) : null, h('p', { class: 'dm-help', text: t('mergerooms.ask.hint') })),
          actions: [{ label: t('mergerooms.ask.wait'), value: false }, { label: t('mergerooms.ask.anyway'), value: 'anyway' }, { label: rooms.label(left.rooms, 'button'), variant: 'primary', value: 'work', primary: true }] });
        if (got === 'anyway') return { go: true, note: rooms.say(left.rooms, 'ask.note') };
        if (got !== 'work' && got !== true) return { go: false, note: '' };
      }
    }
    /**
     * What the app's merge gave before a proposal goes, in Dela (Till CDE and GitHub alike): the model merged, or the conflicts that
     * stopped the proposal before anything went, or the bytes that would be lost when the person stopped there (`held`), or why it
     * could not run; and what was decided automatically (owner histories). With `again`, the merge offers an encoding for each file
     * that was a guess or lost bytes (encodingChoice); one that became the model only while `redo` says it can be taken back.
     * @param {{state: string, details?: any[], resolved?: any[], renumbered?: number, reading?: any, encodings?: any, open?: boolean}} m
     * @param {{theirs: string, done: string, failed: string, title: string, hint: string, fileHint: string}} words the other side's
     *   name and the sentences of the place
     * @param {{again?: (encodings: Record<string, string>) => void, redo?: boolean, resolve?: (picks: Record<string, string>) => void, rooms?: () => void, fits?: () => HTMLElement[], note?: any}} [actions]
     *   resolve: a choice per conflict, merged again with them (choiceList, F603 a); rooms: works out the rooms' surfaces (roomLines); note: the version's message with the choices (choiceList)
     */
    function mergeView(m, words, actions = {}) {
      if (m.state === 'failed') return h('p', { class: 'dm-warn dm-small', 'data-cde-merge': 'failed', text: words.failed });
      const details = m.details || [];
      // What one side took away and the other never touched is told by the thing, not by each record that went with it.
      const done = (m.resolved || []).filter((x) => !x.untouched || !/^IFC(REL|PROPERTYSET|ELEMENTQUANTITY|OPENING)/i.test(String(x.entity || '')));
      const whole = details.some((x) => x.kind === 'file');
      const resolved = done.length ? [h('p', { class: 'dm-help dm-xs', text: t('cde.merge.resolved', { n: i18n.formatNumber(done.length) }) }),
        h('ul', { class: 'dm-list dm-xs', 'data-cde-merge-resolved': String(done.length) }, done.slice(0, 20).map((x) => h('li', { class: 'dm-small', 'data-tip': String(x.key), text: t(x.untouched ? 'cde.merge.resolved.untouched' : 'cde.merge.resolved.row', { key: D.require('ui/thing-words').mergeName(Object.assign({}, x, { attribute: null })), chosen: sideName(x.chosen, words.theirs) }) })))] : [];
      // What the files were read as, when it is worth a word: another encoding than ASCII or UTF-8, an unsure or mixed one, lost
      // characters, and strings written again for the output's edition (they show as changed lines in a text comparison).
      const rd = m.reading || { sides: [], reencoded: 0, lost: 0 };
      const readingLines = rd.sides.map((x) => h('p', { class: x.replaced ? 'dm-warn dm-xs' : 'dm-help dm-xs', 'data-cde-merge-encoding': x.side,
        text: t('cde.merge.encoding', { side: sideName(x.side, words.theirs), encoding: x.encoding || '?' }) + (x.certain ? '' : ' ' + t('cde.merge.encoding.unsure')) + (x.mixed ? ' ' + t('cde.merge.encoding.mixed') : '')
          + (x.replaced ? ' ' + t('cde.merge.encoding.lost', { n: i18n.formatNumber(x.replaced) }) : '') }))
        .concat(rd.reencoded ? [h('p', { class: 'dm-help dm-xs', 'data-cde-merge-reencoded': String(rd.reencoded), text: t('cde.merge.reencoded', { n: i18n.formatNumber(rd.reencoded) }) })] : []);
      const chosen = (m.chosen || []).length ? h('p', { class: 'dm-help dm-xs', 'data-cde-merge-chosen': String(m.chosen.length), text: t('cde.merge.chosen', { n: m.chosen.length }) }) : null;
      if (m.state === 'clean') {
        return h('div', { class: 'dm-stack-sm', 'data-cde-merge': 'clean' },
          h('p', { class: 'dm-help dm-small', text: words.done }),
          chosen,
          m.saved ? h('p', { class: 'dm-help dm-xs', 'data-cde-merge-saved': '', text: t('work.join.saved', { name: m.saved }) }) : null,
          ...(m.tells || []).map((/** @type {string} */ text) => h('p', { class: 'dm-help dm-xs', 'data-cde-merge-tells': '', text })),
          ...(actions.fits ? actions.fits() : []),
          ...roomLines(m, actions.rooms),
          ...readingLines,
          m.renumbered ? h('p', { class: 'dm-help dm-xs', 'data-cde-merge-renumbered': String(m.renumbered), text: t('cde.merge.renumbered', { n: i18n.formatNumber(m.renumbered) }) }) : null,
          actions.again && actions.redo ? encodingChoice(m, words.theirs, actions.again) : null,
          ...resolved);
      }
      const choice = actions.again ? encodingChoice(m, words.theirs, actions.again) : null;
      if (m.state === 'held') {
        return h('div', { class: 'dm-card dm-stack-sm', 'data-cde-merge': 'held' },
          h('p', { class: 'dm-warn dm-small', text: t('cde.merge.held') }),
          lossLines(m, words.theirs).map((text) => h('p', { class: 'dm-help dm-xs', text })),
          choice);
      }
      const picks = m.picks || (m.picks = {});
      const listed = conflictGroups.choiceList(details, picks, (x) => mergeLine(x, words.theirs), actions.resolve ? (x) => D.require('data/ifc-merge').choosable(x) : null,
        { row: 'data-cde-merge-conflict', theirs: words.theirs, tips: true, note: actions.note, apply: () => { if (actions.resolve) actions.resolve(Object.assign({}, picks)); } });
      return h('div', { class: 'dm-card dm-stack-sm', role: 'group', 'aria-label': words.title, 'data-cde-merge': 'conflicts', 'data-cde-merge-conflicts': String(details.length) },
        h('h4', { text: words.title }),
        chosen,
        h('ul', { class: 'dm-list dm-xs' }, listed.rows),
        listed.controls,
        h('p', { class: 'dm-help dm-small', text: whole ? words.fileHint : words.hint }),
        ...readingLines,
        choice,
        ...resolved);
    }
    /** Tests give a popup of their own; the app opens the server's page in a window. */
    let popup = null;
    /** Tests under file:// give the redirect address too; the app derives it from its root. */
    let redirectOverride = null;

    /**
     * The panel for the tab in Dela.
     * @param {any} ctx shell context @param {{dataset: () => any}} hooks the dataset chosen in the list
     */
    /**
     * The server's page in a popup, for a sending that has no place of its own to say so (Hantera's, ui/datasets/server-send): when the
     * browser blocks the window because the click is too long ago, a question with Öppna serverns sida opens it on its own click
     * (brist 50); declined, the sending stops as cancelled. @param {any} ui the shell's ui, with dialog.confirm
     * @returns {(url: string, early?: Window|null) => Promise<string>}
     */
    function askedPopup(ui) {
      return async (url, early) => {
        const opencde = D.require('api/families/opencde');
        try { return await opencde.popupFlow(url, early); } catch (err) {
          if (String((err && err.message) || '') !== t('opencde.err.popup')) throw err;
          if (!(await ui.dialog.confirm(t('cde.send.window'), { okLabel: t('cde.send.window.open') }))) throw new Error(t('opencde.err.cancelled'));
          return opencde.popupFlow(url);
        }
      };
    }
    /** The file with the review's choices beside it, for the words that go with it (wordsWith). @param {File} file @param {any} tr */
    const reviewedAs = (file, tr, reviewed) => Object.defineProperties(file, { reviewedAs: { value: tr }, remember: { value: reviewed && reviewed.remember } });
    /**
     * Keep the review's choices and codes for the document the file became a version of (data/review-memory), once it is there.
     * @param {any} file from fileOf @param {any} connector @param {any} documentId @param {any} [version]
     */
    async function remember(file, connector, documentId, version) {
      if (file && file.remember && documentId) await file.remember({ kind: 'server', connectorId: connector.id, documentId: String(documentId) }, version);
    }
    /** The source whose server a file goes to: its answer about personal data is the one that holds (P-2410). @param {any} d @param {any} choice */
    const serverTo = (d, choice) => (choice.where && choice.where.connectorId) || (choice.to && choice.to.kind === 'server' && choice.to.connectorId) || (choice.versionOf && d.source && d.source.cde && d.source.cde.connectorId) || null;
    /** What the review is told of where a file goes: the document it becomes a version of, and that version's file. @param {any} d @param {any} choice */
    function toOf(d, choice) {
      const cde = d.source && d.source.cde;
      const own = choice.versionOf && cde && cde.documentId ? cde : null;
      return {
        versionOf: choice.versionOf ? [d.id] : [],
        server: serverTo(d, choice),
        to: choice.to || (own ? { kind: 'server', connectorId: own.connectorId, documentId: String(own.documentId) } : null),
        base: own ? async () => {
          const opencde = D.require('api/families/opencde'); const connector = await D.require('api/connectors').get(own.connectorId);
          const kept = connector ? await opencde.keptBase(connector, String(own.documentId), Number(own.versionIndex)) : null;
          return kept ? kept.bytes : connector && opencde.signedIn(connector) ? (await opencde.baseBytesOf(connector, String(own.documentId), Number(own.versionIndex))).bytes : null;
        } : undefined,
      };
    }
    /** The server and the project a file goes to, for the review's warning; those of the model's own document when the caller did not say. @param {any} d @param {any} choice */
    const whereTo = (d, choice) => { const cde = d.source && d.source.cde; return choice.where || { server: (cde && (cde.connectorName || cde.host)) || '', project: (cde && cde.projectName) || '' }; };
    /** A title or a description that goes with a file from fileOf: the dataset's name in it as the review lets it leave. @param {any} d @param {any} file @param {string} text */
    const wordsWith = (d, file, text) => shareScan.inWords(d, file && file.reviewedAs, text);
    /**
     * The file of a dataset that goes to a server, through the review: an export in `format` of a reviewed copy, or the original
     * after the warning (an IFC model's own file through the review, which looks inside it and cleans the copy). Null when the
     * person cancelled. Also used by Hantera when a dataset is dropped on a server (ui/datasets/server-send). `versionOf` says the
     * file goes as the next version of the document the model came from, so the review starts with its people kept (review.review).
     * @param {any} ctx @param {any} d @param {{what: 'dataset'|'original', format: string, versionOf?: boolean, to?: any, where?: {server: string, project: string}}} choice to: another document
     *   it becomes a version of (data/review-memory Recipient) @returns {Promise<File|null>}
     */
    async function fileOf(ctx, d, choice) {
      if (choice.what === 'dataset' && choice.format === 'model-control-plan') return planInModel(ctx, d, choice);
      const { services, shell } = ctx;
      if (choice.what === 'original' && (await shareScan.isIfc(d.id))) {
        const reviewed = await review.review(ctx, [d.id], toOf(d, choice));
        if (!reviewed) return null;
        const tr = reviewed.transform[d.id] || {}; const shown = await shareScan.nameOf(d, tr);
        const format = kinds.of(d).wholeFormat;
        // The copy keeps the file's own name, as the model's file does when it goes up unchanged.
        const out = shareScan.changes(tr) ? await shareScan.exportCopy(d, format, tr, { filename: null }) : await services.exporter.exportDataset(d.id, format);
        const note = review.summary(reviewed.transform);
        if (note && shell) shell.log(note, 'info');
        return reviewedAs(new File([out.blob], out.filename || D.require('platform/files').safeName(shown, 'ifc'), { type: out.blob.type || 'application/octet-stream' }), tr, reviewed);
      }
      if (choice.what === 'source') {
        // The file the model was read from, as it is: the review cannot look inside it, so the person is warned as for any original.
        const kept = D.require('data/dataset-files'); const names = ((d.model && d.model.converted && d.model.converted.files) || []).map(String);
        const own = (await kept.list(d.id, 'bilaga')).filter((/** @type {any} */ x) => names.includes(x.name) || /\.ifcx$/i.test(x.name));
        if (!own.length) throw new Error(t('export.err.nofiles'));
        if (!(await review.warn(ctx, [d.id], { to: whereTo(d, choice), server: serverTo(d, choice) }))) return null;
        const got = await Promise.all(own.map(async (/** @type {any} */ x) => ({ name: x.name, data: (await kept.read(d.id, x.name, 'bilaga')).bytes })));
        if (got.length === 1) return new File([got[0].data], got[0].name, { type: 'application/json' });
        return new File([await D.require('platform/storage/zip').createZip(Object.fromEntries(got.map((x) => [x.name, x.data])))], D.require('platform/files').safeName(d.name, 'zip'), { type: 'application/zip' });
      }
      if (choice.what === 'original') {
        if (!(await review.warn(ctx, [d.id], { to: whereTo(d, choice), server: serverTo(d, choice) }))) return null;
        const out = await services.exporter.exportDataset(d.id, (services.exporter.originalFormat(d) || { id: kinds.of(d).wholeFormat }).id);
        return new File([out.blob], out.filename, { type: out.blob.type || 'application/octet-stream' });
      }
      const reviewed = await review.review(ctx, [d.id], toOf(d, choice));
      if (!reviewed) return null;
      const out = await shareScan.exportCopy(d, choice.format, reviewed.transform[d.id] || {});
      if (out.note && shell) shell.log(out.note, 'warn');
      return reviewedAs(new File([out.blob], out.filename, { type: out.blob.type || 'application/octet-stream' }), reviewed.transform[d.id] || {}, reviewed);
    }
    /**
     * The model's file with its control plan in IFC (KPL-17, B-126), for a new version in the CDE: the file through the model's
     * review (which looks inside it and cleans a copy) and the plan through the control plan's (the names under who, the texts, the
     * pictures and the organisation), both on copies. Null when the person cancelled.
     * @param {any} ctx @param {any} d the model dataset @param {any} choice as fileOf's @returns {Promise<File|null>}
     */
    async function planInModel(ctx, d, choice) {
      const controlPlan = D.require('data/control-plan');
      const reviewed = await review.review(ctx, [d.id], toOf(d, choice));
      if (!reviewed) return null;
      const tr = reviewed.transform[d.id] || {};
      const info = await controlPlan.info(d.id);
      const points = /** @type {any} */ (await review.points(ctx, { points: await controlPlan.list(d.id), organisation: info.organisation }));
      if (!points) return null;
      const copy = shareScan.changes(tr) ? await shareScan.exportCopy(d, kinds.of(d).wholeFormat, tr, { filename: null }) : null;
      const bytes = copy ? new Uint8Array(await copy.blob.arrayBuffer()) : undefined;
      const cp = await D.ensure(['export'], () => D.require('io/exporters/control-plan-ifc'));
      const blob = await cp.toIfc(d.id, { bytes, points, info: Object.assign({}, info, { organisation: points.organisation || info.organisation }) });
      const file = reviewedAs(new File([blob], D.require('platform/files').safeName(await shareScan.nameOf(d, tr), 'ifc'), { type: 'application/x-step' }), tr, reviewed);
      // The plan's IfcWorkPlan, whose GlobalId names the plan's own topic on the server (F268 a): see planTopicFor.
      const m = /=IFCWORKPLAN\('([0-9A-Za-z_$]{22})',[^,]*,(?:'(?:[^']|'')*'|\$),[^,]*,'ControlPlan'/.exec(await blob.text());
      if (m) Object.defineProperty(file, 'planGlobalId', { value: m[1] });
      return file;
    }
    /**
     * Before a version with the control plan goes to a server (F266 d, F268 a): the plan's own topic there, labelled Kontrollplan with
     * the IfcWorkPlan's GlobalId as its guid, so that the server signs the version when it comes. Never stops the sending: what went
     * wrong is given back, and the version goes unsigned. @param {any} connector @param {string} projectId @param {any} d @param {any} file
     * @returns {Promise<{guid?: string, created?: boolean, error?: string}|null>}
     */
    async function planTopicFor(connector, projectId, d, file) {
      if (!file || !file.planGlobalId || !projectId || !connector) return null;
      try {
        // Only a server that signs in open standards (its keys as a JWK set) gets the topic; another would only get a topic more.
        const c = await D.require('api/families/opencde').containersOf(connector);
        if (!c || !c.jwksUrl) return null;
        return await D.require('data/control-plan').planTopic(connector, projectId, d.id, file.planGlobalId);
      } catch (err) { D.log('cde-send', err); return { error: String((err && err.message) || err) }; }
    }
    function create(ctx, hooks) {
      const { ui, shell, services } = ctx;
      // The OpenCDE family is part of the group 'cde' (src/boot.js), which load() below has loaded before the panel is made.
      const opencde = D.require('api/families/opencde');
      const s = { connectors: [], connector: null, projects: null, projectId: '', what: '', format: '', facts: {}, factsFor: '', how: 'documents', busy: '', error: '', checking: /** @type {{status: string, text: string}|null} */ (null), progress: null, window: /** @type {any} */ (null), done: '', message: '', messageMax: opencde.MESSAGE_MAX, conflict: null,
        // The change proposal (F123 a): whether the server takes them, the model's own steps since it was fetched (for `stepsFor`,
        // read again when `stepsKey` changes), the last proposal computed with its note when it cannot go, and the one sent.
        takesChanges: false, takesFiles: false, steps: null, stepsKey: '', stepsFor: '', proposal: null, proposalNote: '', cde: null, proposed: null, approvingServer: false,
        // The app's own merge with a newer version before a proposal goes (data/ifc-merge): its share done while it runs, then what
        // it gave (clean, conflicts or failed) for the dataset it was made for.
        merging: null, comparing: null, merge: null, again: null, homeFor: '',
        // The encodings the person named for a merge's files ({datasetId, map}), and the words the proposal was given, for *Merge again*.
        encodings: null, words: undefined };
      const el = h('div', { class: 'dm-stack' });
      const fail = (err) => { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); if (err && err.dangling && ds()) dangling.keep(ds().id, err.dangling); };
      const ds = () => hooks.dataset();
      const flow = D.require('ui/share/change-proposal').create({ state: s, log: (msg, kind) => shell.log(msg, kind || 'ok'), fail, render: () => render(), busy: () => !!s.busy, dataset: ds });

      async function start() {
        s.connectors = (await connectors.list()).filter((c) => opencde.isOpenCde(c));
        s.connector = homeOf(ds()) || s.connectors[0] || null;
        render();
        await readServer();
      }
      const readServer = () => during(async () => { const turn = asking; if (!s.connector || !opencde.signedIn(s.connector)) return; try { await loadLimits(); if (turn === asking) await loadProjects(); } catch (err) { if (turn === asking) throw err; } });
      /** The server a dataset came from, which it goes back to when nothing else is chosen (K45). @param {any} d */
      const homeOf = (d) => { const id = d && d.source && d.source.cde && d.source.cde.connectorId; return id ? s.connectors.find((c) => c.id === id) || null : null; };
      /**
       * How many times a server has been chosen: what is read of one, or signed in to, before another was chosen writes nothing here
       * (P-2239). While something is sent or merged neither server nor project can be changed, since the sending goes on with them.
       */
      let asking = 0; const READS = ['projects', 'login'];
      const locked = () => (s.busy && !READS.includes(s.busy) ? '' : null);
      /** Another server is chosen: what was read of the one before goes. @param {any} c */
      function useServer(c) { asking++; if (READS.includes(s.busy)) s.busy = ''; s.error = ''; s.connector = c; s.projects = null; s.projectId = ''; s.messageMax = opencde.MESSAGE_MAX; s.takesChanges = false; s.takesFiles = false; s.opensOn = false; }
      /** How long a version's message may be on the chosen server (Dataregium's capability git). */
      async function loadLimits() {
        const turn = asking; const c = s.connector;
        const messageMax = await opencde.messageMax(c); const takesChanges = await opencde.takesChanges(c); const takesFiles = takesChanges && await opencde.takesFiles(c); const opensOn = await opencde.opensOnProject(c);
        if (turn !== asking) return;
        Object.assign(s, { messageMax, takesChanges, takesFiles, opensOn });
        render();
      }
      /** What the person starts here is one errand to the server: a yes that is not remembered holds until it is over (K41). */
      const during = (/** @type {() => any} */ work) => D.require('platform/consent').during(work);
      const signIn = () => during(signInNow);
      async function signInNow() {
        const turn = asking; s.busy = 'login'; s.error = ''; render();
        try {
          await opencde.login(s.connector, { elsewhere: true });
          if (turn === asking) await loadLimits();
          if (turn === asking) await loadProjects();
        } catch (err) { if (turn === asking) fail(err); }
        if (turn !== asking) return;
        s.busy = ''; render();
      }
      async function loadProjects() {
        // The projects are the BCF API's. A server with the Documents API alone has none to list; its own page asks for the project
        // when a file goes up.
        if (!opencde.hasBcf(s.connector)) { s.projects = []; s.projectId = ''; render(); return; }
        const turn = asking; s.busy = 'projects'; render();
        try {
          const projects = await opencde.projects(s.connector);
          if (turn !== asking) return;
          s.projects = projects;
          const d = ds();
          const home = d && d.source && d.source.cde && d.source.cde.connectorId === s.connector.id ? d.source.cde.projectId : '';
          if (!s.projectId || !s.projects.some((p) => p.project_id === s.projectId)) s.projectId = (home && s.projects.some((p) => p.project_id === home) ? home : (s.projects[0] ? s.projects[0].project_id : ''));
        } catch (err) { if (turn !== asking) return; fail(err); }
        s.busy = ''; render();
      }
      /** The file to send: an export of a reviewed copy, or the original after the warning. */
      async function fileToSend(d, versionOf, documentId) {
        if (s.what === 'bundle') {
          let picked = null;
          const res = await D.require('ui/share/bundle').shareBundle(ctx, { datasetIds: d ? [d.id] : undefined, deliver: async (blob, name) => { picked = { blob, name }; } });
          if (!res || !picked) return null;
          return new File([picked.blob], picked.name, { type: 'application/zip' });
        }
        return fileOf(ctx, d, { what: s.what, format: s.format, versionOf: !!versionOf, to: s.how === 'bcf' && !documentId ? { kind: 'bcf:' + s.connector.id } : documentId ? { kind: 'server', connectorId: s.connector.id, documentId: String(documentId) } : null, where: { connectorId: s.connector.id, server: s.connector.name, project: String(((s.projects || []).find((p) => p.project_id === s.projectId) || {}).name || (d && d.source && d.source.cde && (!s.projectId || d.source.cde.projectId === s.projectId) && d.source.cde.projectName) || '') } });
      }
      /**
       * Send the chosen dataset. `asVersionOf` makes it a new version of that Documents API document.
       * @param {{asVersionOf?: string}} [options]
       */
      const send = (/** @type {any} */ options) => during(() => sendNow(options));
      async function sendNow(options = {}) {
        let d = ds(); let tell = '';
        // Only a BCF document needs the project chosen here; the Documents API's page asks for the project itself, and opens on this one.
        const bcfDocument = s.how === 'bcf' && !options.asVersionOf;
        if (!d || !s.connector || s.busy || (bcfDocument && !s.projectId)) return;
        // A BCF document belongs to the BCF API, BIM och GIS (platform/tier), also capped by the server's own tier.
        if (bcfDocument && !tier.shows('cde.bcf', { server: s.connector.id })) return;
        dangling.clear(d.id); s.answered = true; s.busy = 'send'; s.error = ''; s.done = ''; s.checking = null; s.progress = null; s.conflict = null; s.merge = null; render();
        try {
          d = Object.assign({}, d, await datasets.get(d.id));
          // A model sent as the next version of its own document is first merged here with what came on the server since it was
          // fetched (PLAN 18), when the server does not merge uploads itself: conflicts are shown and nothing goes, and a clean merge
          // becomes the model, so that the version builds on the latest.
          const own = options.asVersionOf && d.source && d.source.cde && d.source.cde.documentId === options.asVersionOf && d.source.cde.connectorId === s.connector.id ? d.source.cde : null;
          // The Documents API does not look at someone else's lock (P-525): the person is told first.
          if (own && !(await D.require('ui/share/upload-lock').ask(ui, s.connector, own.projectId, options.asVersionOf, d.name))) { s.done = t('cde.send.cancelled'); s.busy = ''; render(); return; }
          // With the person's choices after the server's 412 (F603 a) the app merges here too, so that the version goes on the latest.
          const choosing = !!(options.choices && s.choices && s.choices.datasetId === d.id);
          if (own && s.what !== 'bundle' && model.isModel(d) && !model.isDxf(d) && (choosing || !(await opencde.mergesUploads(s.connector)))) {
            s.again = () => send(options);
            const fresh = await upToDate(d, own, { base: false });
            if (!fresh) { s.busy = ''; render(); return; }
            if (fresh.cde !== own) d = Object.assign({}, d, await datasets.get(d.id));
          } else if (own && s.what !== 'bundle' && !model.isModel(d)) {
            // A table is joined row by row with what others have sent (P-772); what cannot be joined comes back as it is.
            const fresh = await D.require('ui/share/version-guard').joined(ctx, s.connector, d, false);
            if (!fresh) { s.done = t('cde.send.cancelled'); s.busy = ''; render(); return; }
            d = Object.assign({}, d, fresh);
          }
          if (own && s.what !== 'bundle' && model.isModel(d) && !model.isDxf(d)) {
            const first = await roomsFirst(ui, d.id, s.merge);
            if (!first.go) { s.done = t('mergerooms.ask.stopped'); s.busy = ''; render(); return; }
            if (first.note && !s.message.includes(first.note)) s.message = [s.message, first.note].filter(Boolean).join('\n').slice(0, s.messageMax);
            d = Object.assign({}, d, await datasets.get(d.id));
          }
          const unworked = own ? await D.require('data/merge-rooms').due(d.id) : [];
          const file = await fileToSend(d, own, options.asVersionOf);
          if (!file) { s.busy = ''; render(); return; }
          // Asked last, since the review may have taken its time: a server that does not look at the base gets nothing over a later version.
          if (own && !(await D.require('ui/share/version-guard').clear(ui, s.connector, Object.assign({}, d.source.cde, { name: d.name })))) { s.done = t('cde.send.cancelled'); s.busy = ''; render(); return; }
          let result;
          if (s.how === 'bcf' && !options.asVersionOf) {
            result = await opencde.uploadBcfDocument(s.connector, s.projectId, file);
            s.done = t('cde.send.done.bcf', { name: file.name, id: result.guid });
          } else {
            // On this computer's own server the file goes straight in, without the server's page asking for each version (P-2109).
            // As the dataset is now: a merge just before, or one with the person's choices after a 412, has moved it to the latest version.
            const logbookServer = D.require('data/logbook-server'); let files = /** @type {any} */ (null);
            const straight = await sentStraight(d, own && d.source.cde, file, (/** @type {any} */ to) => logbookServer.before(opencde, s.connector, to, d, file).then((r) => { files = r; }));
            const redirect = redirectOverride || opencde.redirectUri();
            if (!straight && !redirect) throw new Error(t('opencde.err.file.documents'));
            // A new version of a document fetched from this server's project: the plan's own topic first (F268 a).
            const at = d.source && d.source.cde && d.source.cde.connectorId === s.connector.id && d.source.cde.documentId === options.asVersionOf ? d.source.cde.projectId : '';
            const pt = options.asVersionOf ? await planTopicFor(s.connector, at, d, file) : null;
            if (pt && pt.error) shell.log(pt.error, 'warn');
            // The logbook's files go before the model (P-2647); for a new document the project is first known on the server's page, so there they stay.
            if (!straight) files = await logbookServer.before(opencde, s.connector, { project: at, documentId: String(options.asVersionOf || '') }, d, file);
            const version = straight || await opencde.uploadDocument(s.connector, file, { documentId: options.asVersionOf || null, projectId: s.projectId, baseVersionIndex: options.asVersionOf && d.source && d.source.cde && d.source.cde.documentId === options.asVersionOf && d.source.cde.versionIndex != null ? Number(d.source.cde.versionIndex) : null, message: s.message ? await wordsWith(d, file, s.message) : '', resolvesConflict: own ? d.source.cde.resolves : null, redirectUri: redirect, popup: popup || pagePopup, onProgress: (p) => { s.progress = p; renderProgress(); } });
            if (!version) { s.done = t('cde.send.cancelled'); }
            else {
              result = version;
              await remember(file, s.connector, version.document_id || options.asVersionOf, version.version_index);
              s.done = t('cde.send.done.document', { name: version.title || file.name, version: String(version.version_number || version.version_index) });
              // Sent as a STEP patch against its base (Dataregium's F284 a): how much went instead of the whole file.
              if (version.sent && version.sent.form === 'patch') {
                const bytes = (n) => i18n.formatBytes(n);
                s.done += ' ' + t('cde.send.patch', { sent: bytes(version.sent.bytes), file: bytes(version.sent.fileBytes) });
              }
              s.done += logbookServer.said(files);
              const same = options.asVersionOf && d.source && d.source.cde && d.source.cde.documentId === options.asVersionOf;
              s.message = '';
              if (same) { s.side = null; D.require('data/ai-marks').clear(d.id); }
              // The server moved ids the file reused (Dataregium's safety net): the stored version becomes the model, so that the next
              // change builds on the ids the server keeps. Otherwise the dataset that went back now points at that version.
              let adopted = false;
              // Merged by the server's ifcmerge with what came between its base and the latest (Dataregium's phase 5.3): the stored
              // version holds both sides and the server's ids, so it becomes the model as well.
              if (same && (version.renumbered || version.merged)) {
                try {
                  const { ownNames = '' } = await opencde.adoptStored(s.connector, d.id, version) || {};
                  adopted = true;
                  if (ownNames) s.done += ' ' + ownNames;
                  if (version.merged) s.done += ' ' + t('cde.send.merged', { other: String(version.merged.withVersion) });
                  // Under the server's ifc3way engine: what the files were read as, and the strings written again (SA-257).
                  if (version.merged && version.reading) s.done += readingWords(version.reading, t('cde.merge.side.theirs', { latest: String(version.merged.withVersion) }));
                  if (version.renumbered) s.done += ' ' + t(version.merged ? 'cde.send.renumbered.also' : 'cde.send.renumbered', { n: version.renumbered.count });
                  // A file written anew (new ids) aligned to its base before the merge, and the owner-history conflicts settled (SA-259, SA-265).
                  if (version.merged && version.alignment) s.done += alignmentWords(version.alignment);
                  // Whether the quantities and boundaries follow the merged forms is read by the server afterwards (P-3109): most often it has not begun.
                  if (version.merged && await opencde.findsStale(s.connector)) { const stale = D.require('data/stale-values'); await stale.keep(d.id, ((await datasets.get(d.id)).source || {}).cde, stale.of(version.metadata || [], true)); }
                } catch (err) {
                  D.log('cde', err);
                  s.error = version.merged ? t('cde.send.merged.failed', { other: String(version.merged.withVersion), detail: String((err && err.message) || err) }) : t('cde.send.renumbered.failed', { n: version.renumbered.count, detail: String((err && err.message) || err) });
                }
              }
              // When the stored version could not be fetched, the dataset keeps pointing at the version it came from, so that the server
              // refuses the next version (version_conflict) and Sök ny version offers the stored one.
              if (same && !adopted && !version.renumbered && !version.merged) {
                const cde = Object.assign({}, d.source.cde, { resolves: undefined, chose: undefined, versionIndex: Number(version.version_index), fileName: file.name, reference: version.links && version.links.document_version_download ? version.links.document_version_download.url : d.source.cde.reference, fetchedAt: new Date().toISOString() });
                await datasets.updateMeta(d.id, { source: Object.assign({}, d.source, { cde }) });
              }
              // Sent without the rooms worked out: they are left to do in the version that now stands here too.
              if (same && unworked.length) await D.require('data/merge-rooms').keepDue(d.id, { state: 'due', rooms: unworked }, Number(version.version_index));
              // A new document: the dataset becomes its working copy, as one dropped on the project in Hantera does, so that the next
              // version, the proposals and Jämför versioner know where it is. The server's page chose the project.
              if (!options.asVersionOf && version.document_id && opencde.hasBcf(s.connector)) {
                const docId = String(version.document_id);
                const project = await opencde.projectOfDocument(s.connector, docId, await opencde.projects(s.connector).catch(() => []), s.projectId);
                s.done += landedElsewhere(project, (s.projects || []).find((p) => p.project_id === s.projectId));
                if (project && s.what !== 'source') await opencde.linkDocument(s.connector, project, { filename: file.name, reference: opencde.versionReference(s.connector, version), documentId: docId, versionIndex: Number(version.version_index) || 1, ifcProject: null }, d.id);
                if (project && s.what !== 'source' && await teamless(project.project_id, docId)) s.done += ' ' + t('cde.send.noteam', { menu: t('cde.container.edit') });
              }
            }
          }
          if (result && result.checking) {
            const follow = D.require('ui/datasets/check-follow'); const connector = s.connector;
            const what = { cde: { documentId: String(result.document_id || options.asVersionOf), versionIndex: Number(result.version_index) || 1 }, name: d.name, datasetId: d.id, alive: () => el.isConnected,
              onOver: (/** @type {any} */ said, /** @type {string} */ words) => { s.checking = { status: String(said.status || ''), text: words }; render(); } };
            const text = await follow.sent(ctx, opencde, connector, result, what);
            // The yes was given for one time: the app does not ask again by itself, and the person gets the button (P-2714).
            const ask = async () => {
              const of = s.checking; if (!of || of.busy) return; of.busy = true; render();
              const got = await follow.askOnce(ctx, opencde, connector, what).catch((/** @type {any} */ err) => { D.log('cde', err); return { status: 'pending', text: text + ' ' + String((err && err.message) || err) }; });
              if (s.checking === of) { s.checking = got.status === 'pending' ? { status: 'pending', text: got.text, ask } : got; render(); }
            };
            s.checking = await follow.byItself(opencde, connector) ? { status: 'pending', text } : { status: 'pending', text, ask };
          }
          if (result) {
            // The own copy's document says which shared one it belongs to, for the person's other computer (P-2300).
            await D.require('data/home-link').write(s.connector, d.id);
            if (s.merge) s.merge.mark = null;
            const at = ((await datasets.get(d.id)) || d).source; const project = (at && at.cde && at.cde.connectorId === s.connector.id && at.cde.projectId) || s.projectId;
            if (D.has('ui/datasets/server-place')) D.require('ui/datasets/server-place').changed(s.connector.id, String(project || ''));
            shell.log(s.done, 'ok'); tell = s.done;
            // Sharing is part of the dataset's history, as with bundles.
            try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('cde.send.log', { host: opencde.hostOf(s.connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('cde', err); }
          }
        } catch (err) {
          // Only the header differs on both sides: the app merges here, where the file's name and the program that wrote it are no collisions (K47,
          // P-6), and sends on. A server names such keys, or gives the whole file with the reason (Dataregium's "both sides changed the file's header").
          const named = err && err.code === 'version_conflict' && Array.isArray(err.conflicts) ? err.conflicts : [];
          const headOnly = named.length && (named.every((k) => HEADER_NAME.test(String(k))) || (named.length === 1 && named[0] === '*' && /changed the file's header/i.test(String(err.detail || err.message))));
          // The same when all that the server names is worked out from the shapes, which the merge here does anew (P-3108, P-3110): rooms' surfaces and measured quantities.
          const told = (Array.isArray(err && err.conflictDetails) ? err.conflictDetails : []).filter((x) => !HEADER_NAME.test(String(x.key))); const workedOut = told.length > 0 && told.length === named.filter((k) => !HEADER_NAME.test(String(k))).length && told.every(isWorkedOut);
          if ((headOnly || workedOut) && options.asVersionOf && !options.choices && d && model.isModel(d) && !model.isDxf(d) && d.source && d.source.cde && d.source.cde.documentId === options.asVersionOf) {
            s.choices = { datasetId: d.id, map: {}, to: Number(err.merge && err.merge.latestVersionIndex) || 0 };
            if (err.conflictCommit) s.side = { documentId: options.asVersionOf, commit: err.conflictCommit };
            s.busy = ''; s.progress = null; await send({ asVersionOf: options.asVersionOf, choices: true }); return;
          }
          if (isCancelled(err)) s.done = t('cde.send.cancelled');
          else {
            fail(err);
            if (err && err.code === 'ifc_validation_failed' && err.report) refusedReport(String(err.report)).catch((e) => D.log('cde', e));
            // The server's ifcmerge found changes on both sides of the same thing (Dataregium's phase 5.3): the panel lists them.
            // From its phase 5.5 the upload that did not merge is kept on a branch for a while (conflict_commit, conflict_expires_at).
            if (err && err.code === 'version_conflict' && Array.isArray(err.conflicts)) s.conflict = { keys: named.length > 1 ? named.filter((k) => !HEADER_NAME.test(String(k))) : named, details: (Array.isArray(err.conflictDetails) ? err.conflictDetails : []).filter((x) => named.length === 1 || !HEADER_NAME.test(String(x.key))), merge: err.merge || null, origin: err.origin || null, commit: err.conflictCommit || null, expiresAt: err.conflictExpiresAt || null, gone: false, documentId: options.asVersionOf || null, datasetId: d ? d.id : null, sent: err.sent || null };
            // The report under the buttons says it in full, with what to do, so the server's general sentence is not said twice.
            if (s.conflict) s.error = '';
            if (s.conflict && s.conflict.commit && d && options.asVersionOf) await D.require('data/work-copies').clashed(d.id, s.conflict.commit, options.asVersionOf);
          }
        }
        s.busy = ''; s.progress = null; render();
        // The receipt in the card says it; the message only where the card is out of sight.
        if (tell) ui.toast.show(tell, { kind: 'ok', timeout: 8000, seenIn: el.querySelector('[data-cde-done]') });
        const c = s.conflict;
        if (c && c.origin !== 'merge' && c.details.length && options.asVersionOf && d && model.isModel(d) && !model.isDxf(d) && s.what !== 'bundle') await readOwn(c, d.id);
      }
      /**
       * A server's 412 names records by their numbers; the app has the model and can fetch the two versions, so it merges them
       * here as well, without changing anything, and shows what the conflicts come from (P-3056). What cannot be read leaves the
       * server's own list. @param {any} c the report @param {string} id
       */
      async function readOwn(c, id) {
        const cde = ((await datasets.get(id)).source || {}).cde; const latest = Number(c.merge && c.merge.latestVersionIndex) || 0;
        if (!cde || cde.documentId !== c.documentId || !latest) return;
        c.reading = true; render();
        try {
          const base = await opencde.baseFile(s.connector, cde); const theirs = await opencde.baseFile(s.connector, { documentId: cde.documentId, versionIndex: latest });
          const result = await ifcMerge.mergeModel(id, base, theirs, {});
          if (result.ok) c.clean = true; else if (!result.conflicts.some((/** @type {any} */ x) => x.kind === 'file')) c.own = ifcMerge.details(result.conflicts, { versionIndex: latest });
        } catch (err) { D.log('cde', 'the conflicts read here', err); }
        c.reading = false; if (s.conflict === c) render();
      }
      /**
       * A file sent to the server of the person's own computer through its containers, where nobody has to approve it: the next version of
       * `own`, or a new document in the project chosen. Null where the server is another, or has no containers for it.
       * @param {any} d @param {any} own @param {File} file @param {(to: any) => Promise<any>} first what goes before the model, to the same place
       */
      async function sentStraight(d, own, file, first) {
        const c = s.connector;
        if (!D.require('api/families/opencde-local').isLocal(c) && !(own && D.require('data/two-homes').isOwn(own))) return null;
        const at = await opencde.containersOf(c).catch(() => null); const parts = (at && at.parts) || [];
        const onProgress = (/** @type {any} */ p) => { s.progress = p; renderProgress(); };
        if (own) {
          if (!parts.includes('versions') || !own.projectId) return null;
          await first({ project: own.projectId, documentId: String(own.documentId) });
          return opencde.containerVersion(c, own.projectId, own.documentId, file, { baseVersionIndex: Number(own.versionIndex), message: await wordsWith(d, file, s.message), resolvesConflict: own.resolves, onProgress }).catch((/** @type {any} */ err) => { if (err && err.status === 404) return null; throw err; });
        }
        if (!parts.includes('create') || !s.projectId) return null;
        await first({ project: s.projectId, path: '/' });
        const made = await opencde.createContainer(c, s.projectId, { title: await wordsWith(d, file, d.name), path: '/', message: s.message ? await wordsWith(d, file, s.message) : '' }, file, { onProgress });
        return Object.assign({ version_index: 1, title: file.name }, made.version, { document_id: String((made.container && made.container.document_id) || (made.version && made.version.document_id) || '') });
      }
      /** The model's other home comes into use, with its server. @param {any} d */
      async function changeHome(d) {
        if (s.busy) return;
        s.busy = 'home'; s.error = ''; s.done = ''; render();
        try {
          const next = await D.require('data/two-homes').change(d.id); const home = next && homeOf(next);
          s.stepsKey = ''; s.stepsFor = '';
          if (home) useServer(home);
          s.busy = ''; render(); await readServer();
        } catch (err) { s.busy = ''; fail(err); render(); }
      }
      /** The latest of the shared document joined into the model without changing home (P-2302). @param {any} d @param {any} other */
      const latestFrom = (d, other) => D.require('ui/sign-in').onPress(other.connectorId, async () => {
        if (s.busy) return;
        s.busy = 'latest'; s.error = ''; s.done = ''; render();
        try {
          const view = D.require('ui/datasets/work-copies');
          await view.signIn(other.connectorId, other.host);
          await view.joinHere(ctx, d.id, d.name, other.documentId);
        } catch (err) { fail(err); }
        s.busy = ''; render();
      });
      /** Which of the model's two servers is in use, and the button that changes it; null for a model with one. @param {any} d */
      function homesBox(d) {
        const other = D.require('data/two-homes').otherOf(d); const now = other && d.source.cde;
        if (!other || !s.connectors.some((c) => c.id === other.connectorId)) return null;
        const nameOf = (/** @type {any} */ x) => (s.connectors.find((c) => c.id === x.connectorId) || {}).name || x.connectorName || x.host;
        return h('div', { class: 'dm-card dm-stack-sm', 'data-cde-homes': now.connectorId },
          h('p', { class: 'dm-help dm-small', text: t('cde.homes.note', { here: nameOf(now), version: String(now.versionIndex), there: nameOf(other), other: String(other.versionIndex) }) }),
          h('div', { class: 'dm-row-wrap' }, model.isModel(d) && !D.require('data/two-homes').isOwn(other) ? ui.button({ label: t('cde.homes.latest'), icon: 'combine', size: 'sm', loading: s.busy === 'latest', disabled: waits('latest'), title: t('cde.homes.latest.tip', { name: nameOf(other) }), 'data-cde-home-latest': '', onClick: latestFrom(d, other) }) : null,
            ui.button({ label: t('cde.homes.change', { name: nameOf(other) }), icon: 'repeat', size: 'sm', loading: s.busy === 'home', disabled: waits('home'), title: t('cde.homes.change.tip', { name: nameOf(other) }), 'data-cde-home-change': '', onClick: () => changeHome(d) })));
      }
      /**
       * Whether a new document went to no team in a project that has teams: the server gives it its sender's only team, and one who is
       * in several or in none gets a document that the whole project sees at once (Dataregium's F235 a). False when it cannot be told.
       */
      async function teamless(projectId, documentId) {
        try {
          const c = await opencde.containersOf(s.connector);
          if (!c || !c.teamVisibility) return false;
          const one = await opencde.container(s.connector, projectId, documentId);
          if (!one || !one.data || one.data.team || one.data.team_id) return false;
          const known = await D.require('api/families/opencde-manage').containerTeams(s.connector, projectId);
          return !!known && known.teams.length > 0;
        } catch (err) { D.log('cde', 'the document\'s team was not read', err); return false; }
      }
      /** The report of a refused upload (Dataregium's OB-28): its counts in the message, and the dataset's card shows the server's check. */
      async function refusedReport(url) {
        const validation = D.require('data/ifc-validation');
        const report = await opencde.api(s.connector, url);
        const c = validation.counts(report);
        s.error = t('cde.send.refused.validation', { findings: i18n.formatNumber(c.findings), errors: i18n.formatNumber(c.errors) }) + ' ' + s.error;
        const d = ds(); const cde = d && d.source && d.source.cde;
        const before = cde && cde.connectorId === s.connector.id ? await validation.errorsBefore(opencde, s.connector, cde) : null;
        if (before) s.error += ' ' + t('ai.change.precheck.before', before);
        if (d) await validation.record(d.id, 'server', { status: report && report.status ? report.status : 'issues', findings: c.findings, errors: c.errors, refused: true });
        render();
      }
      // ---- the model's changes as a change proposal (decision F123 a) ------------------------------------------------------
      /**
       * Whether the button Föreslå ändringarna is offered: an IFC model that came from a document on this server, a server that takes
       * change proposals (`ifc_changes`) and BCF topics in the tier (platform/tier), and steps on the model since it was fetched. The
       * steps are read from the dataset's log, once per dataset and change; nothing is asked of the server or Python here.
       * @param {any} d @param {any} own the dataset's source.cde on this server, or null
       */
      function offersProposal(d, own) {
        if (!own || !s.takesChanges || !model.isModel(d) || model.isDxf(d) || !tier.shows('cde.bcf', { server: s.connector.id })) return false;
        const key = `${d.id}|${d.updatedAt || ''}|${own.versionIndex || ''}|${own.fetchedAt || ''}`;
        if (s.stepsKey !== key) checkSteps(d, key);
        // A copy fetched from the own server on another computer has no steps here; what it changed is computed from the files (P-2300).
        return s.stepsFor === d.id && !!s.steps && (s.steps.steps.length > 0 || !!own.carried);
      }
      async function checkSteps(d, key) {
        s.stepsKey = key;
        // Another dataset: what was computed or sent for the last one is not shown under this one.
        if (s.stepsFor !== d.id) { s.steps = null; s.proposal = null; s.proposalNote = ''; s.proposed = null; s.cde = null; s.merge = null; }
        let got = null;
        try { got = await ifcOps.stepsSinceFetch(d.id); } catch (err) { D.log('cde', err); }
        if (s.stepsKey !== key) return;
        s.steps = got || (d.source && d.source.cde && d.source.cde.carried ? { steps: [], descriptions: [], labels: [] } : got); s.stepsFor = d.id;
        render();
      }
      /** Why a computed proposal cannot go, pointing at the new version instead; '' when it can. */
      function whyNot(p, cde) {
        const un = p.unexpressed;
        const button = t('cde.send.version', { n: String((Number(cde.versionIndex) || 0) + 1) });
        if (p.truncated) return t('cde.propose.none.truncated', { n: i18n.formatNumber(p.changes.length), button });
        if (p.changes.length) return '';
        if (p.persons && !un.created && !un.deleted && !un.relations && !un.geometry) return t('cde.propose.none.persons');
        if (!un.created && !un.deleted && !un.relations && !un.geometry) return t('cde.propose.none.same', { version: String(cde.versionIndex) });
        // New elements bring their relationships along, so only deletions and new shapes tell otherwise.
        if (un.created && !un.deleted && !un.geometry) return t('cde.propose.none.created', { n: i18n.formatNumber(un.created), button });
        return t('cde.propose.none.unexpressed', { created: i18n.formatNumber(un.created), deleted: i18n.formatNumber(un.deleted), relations: i18n.formatNumber(un.relations), geometry: i18n.formatNumber(un.geometry), button });
      }
      /** Whether the change set cannot carry what changed: new or deleted elements, relationships, shapes, or more than it holds. */
      const beyondChanges = (p) => { const un = p.unexpressed; return !!(p.truncated || un.created || un.deleted || un.relations || un.geometry); };
      /** Whether the proposal goes as the whole file (decision F124 a): the change set does not express everything and the server takes files. */
      const asFile = (p) => s.takesFiles && beyondChanges(p);
      /** What the proposal carries, and what only its description can tell. */
      function proposalLines(p) {
        const un = p.unexpressed;
        const counts = { created: i18n.formatNumber(un.created), deleted: i18n.formatNumber(un.deleted), relations: i18n.formatNumber(un.relations), geometry: i18n.formatNumber(un.geometry) };
        if (asFile(p)) return [t('cde.propose.file.lines', Object.assign({ n: i18n.formatNumber(p.changes.length) }, counts))];
        const lines = [t('ai.change.propose.summary', { n: i18n.formatNumber(p.changes.length), m: i18n.formatNumber(p.instances) })];
        if (un.created || un.deleted || un.relations || un.geometry) lines.push(t('cde.propose.unexpressed', counts));
        return lines;
      }
      /**
       * The model on the latest version before a proposal goes (PLAN 18): when the server has a newer version than the one the model
       * was fetched as, that version's file and the base's are fetched and IfcMerge merges what came between with the model's changes,
       * in a worker (data/ifc-merge, the model's maxId as the floor for new ids). A clean merge becomes the model, as an undoable step,
       * and the dataset then points at the latest version, so that the proposal is made against it; its fetch time stays, so that the
       * steps since then are still the person's own. Conflicts are shown here and nothing goes. When the latest version cannot be read
       * or the merge cannot run, the proposal goes against the base as before, and the server decides with its 412.
       * Skicka som version merges the same way before its upload (send), but goes unmerged only when the person says so, and only
       * to a server that looks at the version it builds on (ui/share/version-guard).
       * @param {any} d @param {any} cde the dataset's source.cde @param {{base?: boolean}} [options] base false: the base's file is
       *   fetched only when there is something to merge
       * @returns {Promise<{cde: any, baseBytes: Uint8Array|null}|null>} what to propose against, or null when the merge has conflicts
       */
      async function upToDate(d, cde, options = {}) {
        let latest = null;
        const from = Number(cde.versionIndex);
        // A version never goes unmerged without the person knowing (P-166); a proposal changes nothing on the server by itself.
        const unmerged = async (kind, latestIndex, err) => {
          const detail = String((err && err.message) || err);
          const got = await D.require('ui/share/version-guard').ask(ui, s.connector, { kind, name: d.name, base: from, latest: latestIndex, detail });
          s.merge = { datasetId: d.id, from, to: latestIndex, state: 'failed', detail, text: got.text };
          shell.log(got.text, 'warn');
          return got.go ? { cde, baseBytes: null } : null;
        };
        try { latest = await opencde.newerVersion(s.connector, d); } catch (err) {
          D.log('cde', 'the latest version not read', err);
          if (options.base === false) return unmerged('unread', 0, err);
        }
        const to = latest && latest.newer && latest.version ? Number(latest.version.version_index) : 0;
        // A version sent as a whole file needs the base only to merge (options.base false).
        if (!(to > from) && options.base === false) return { cde, baseBytes: null };
        let baseBytes = null;
        try { baseBytes = await opencde.baseFile(s.connector, cde); } catch (err) {
          if (options.base !== false) throw err;
          return unmerged('merge', to, err);
        }
        if (!(to > from)) return { cde, baseBytes };
        let result = null; let theirs = null;
        const encodings = s.encodings && s.encodings.datasetId === d.id ? s.encodings.map : {};
        // The person's choice per conflict (F603 a), given in the conflict list here or in the server's 412; made for the values of that
        // version, so a later one on the server shows its conflicts anew (P-166).
        const choices = s.choices && s.choices.datasetId === d.id && (!s.choices.to || s.choices.to === to) ? s.choices.map : null;
        await datasets.ensureOpen(d.id);
        const mark = datasets.contentMarker(d.id);
        s.merging = { to, share: 0 }; render(); renderMerging();
        try {
          theirs = await opencde.baseFile(s.connector, { documentId: cde.documentId, versionIndex: to });
          result = await ifcMerge.mergeModel(d.id, baseBytes, theirs, Object.assign({ encodings, onProgress: (share) => { s.merging = { to, share }; renderMerging(); } }, choices ? { choices } : {}));
        } catch (err) {
          D.log('cde', 'the merge with the latest version', err);
          if (options.base === false) { s.merging = null; return unmerged('merge', to, err); }
          s.merge = { datasetId: d.id, from, to, state: 'failed', detail: String((err && err.message) || err) };
          shell.log(t('cde.merge.failed', { latest: String(to), base: String(from), detail: s.merge.detail }), 'warn');
          return { cde, baseBytes };
        } finally { s.merging = null; }
        s.merge = { datasetId: d.id, from, to, version: options.base === false, state: result.ok ? 'clean' : 'conflicts', details: ifcMerge.details(result.conflicts, { versionIndex: to }), resolved: ifcMerge.details(result.resolved, { versionIndex: to }), renumbered: result.renumbered.length, reading: ifcMerge.reading(result.stats), encodings, chosen: result.chosen || [], tells: ifcMerge.tells(result, false), fits: D.require('ui/bearbeta/room-fit').rowsOf(result), nothing: result.nothing, picks: choices ? Object.assign({}, choices) : {}, note: {} };
        if (!result.ok) { shell.log(t('cde.merge.conflict.title', { n: result.conflicts.length, latest: String(to) }), 'warn'); return null; }
        // Bytes that would be lost: the person decides before the merge becomes the model and anything goes.
        if (s.merge.reading.lost > 0) {
          const ask = await confirmLoss(ui, s.merge, mergeWords(s.merge).theirs);
          if (ask !== true) { s.merge.state = 'held'; s.merge.open = ask === 'choose'; shell.log(t('cde.merge.held'), 'warn'); return null; }
        }
        let kept = { saved: '', text: '' };
        try { kept = await ifcMerge.saveFirst(d.id, result, { version: to, mark }); } catch (err) { s.merge = null; throw err; }
        s.merge.saved = kept.saved;
        const asked = (s.choices && s.choices.list) || []; s.encodings = null; s.choices = null;
        await ifcMerge.adopt(d.id, result, { version: to, description: t('cde.merge.log', { latest: String(to), base: String(from) }) + kept.text });
        s.merge.mark = D.require('data/recipes').undoMark(d.id);
        // A proposal is computed with Python in any case; a file sent as a version is not, and nothing starts Python for it.
        await settleRooms(d.id, result, s.merge, options.base !== false, to);
        const meta = await datasets.get(d.id);
        const side = s.side && s.side.documentId === cde.documentId ? s.side.commit : meta.source.cde.resolves;
        const chose = !choices ? '' : options.base === false ? s.message : [meta.source.cde.chose, conflictGroups.noteOf(asked, choices, t('cde.merge.side.theirs', { latest: String(to) }))].filter(Boolean).join('\n');
        // The conflict this merge settles is named when the version goes, also after the app has been closed meanwhile (P-3060).
        const next = Object.assign({}, meta.source.cde, side ? { resolves: side } : {}, chose ? { chose } : {}, { versionIndex: to, reference: opencde.versionReference(s.connector, latest.version) });
        await datasets.updateMeta(d.id, { source: Object.assign({}, meta.source, { cde: next }) });
        await opencde.seedStepIds(s.connector, d.id, String(cde.documentId), to);
        shell.log(t('cde.merge.log', { latest: String(to), base: String(from) }), 'ok');
        return { cde: next, baseBytes: theirs };
      }
      /**
       * The model's changes since it was fetched as a change proposal on its server: the base version's file is fetched from the
       * server, Python computes the changes from it to the model's file (data/ifc-ops proposalBetween), the person gives the topic's
       * words, the review takes out values with personal data when the person wants, and the proposal goes with the base version, the
       * signed-in user and the steps that made it as its provenance. The model is not published. When the server has a newer version,
       * the model is first merged with it (upToDate), and a conflict stops the proposal before anything goes.
       * @param {{title?: string, description?: string}} [given] the words, when the dialog is not to ask
       * @param {{title?: string, description?: string}|null} [errors] what the server said of the given words, when the dialog comes again
       */
      const propose = (/** @type {any} */ given, /** @type {any} */ errors) => during(() => proposeNow(given, errors));
      async function proposeNow(given, errors) {
        const d = ds();
        let start = d && d.source && d.source.cde;
        if (!d || !start || !start.documentId || !s.connector || start.connectorId !== s.connector.id || s.busy || !s.steps || s.stepsFor !== d.id) return;
        let words = /** @type {any} */ (null); let refused = /** @type {any} */ (null);
        s.answered = true; s.busy = 'propose'; s.error = ''; s.done = ''; s.proposalNote = ''; s.conflict = null; s.merge = null; s.words = given; render();
        try {
          // As the dataset is now: a merge taken back has just moved it, and the list the card reads may be a moment behind.
          start = ((await datasets.get(d.id)).source || {}).cde || start;
          // Dataregium's floor for proposing is the role editor (its F35 a).
          if (!(await opencde.canPropose(s.connector, start.projectId).catch(() => true))) throw new Error(t('ai.change.propose.role.none'));
          s.again = () => propose(s.words);
          const fresh = await upToDate(d, start);
          if (!fresh || !(await roomsFirst(ui, d.id, s.merge)).go) return;
          const cde = fresh.cde;
          // Every conflict settled for the latest version, and nothing of one's own beside them (G728).
          if (s.merge && s.merge.nothing) { s.proposal = null; s.proposalNote = t('cde.propose.none.theirs', { version: String(cde.versionIndex) }); return; }
          const stopping = new AbortController(); s.comparing = { share: 0, stop: () => stopping.abort() }; render();
          let found;
          try {
            found = await ifcOps.proposalBetween(d.id, fresh.baseBytes, { signal: stopping.signal, onProgress: (p) => { if (s.comparing) { s.comparing.share = p.total ? p.done / p.total : 0; renderComparing(); } } });
          } catch (err) { if (stopping.signal.aborted) return; throw err; } finally { s.comparing = null; }
          const proposal = D.require('ui/share/change-proposal').withoutNames(found);
          s.proposal = proposal;
          const whole = asFile(proposal);
          s.proposalNote = whole ? '' : whyNot(proposal, cde);
          if (s.proposalNote) return;
          const project = cde.projectName || cde.projectId;
          const lines = proposalLines(proposal);
          // Said before anything goes: a change set never carries a person's name, and a whole file's are chosen about in the review.
          const people = await D.require('data/share-scan').peopleOf(d.id).catch(() => null);
          const persons = proposal.persons || (people && people.persons.length) ? [t(whole ? 'ai.change.propose.persons.file' : 'cde.propose.persons')] : [];
          const said = await D.require('data/version-words').line(d, cde.fetchedAt);
          const defaults = { title: t('cde.propose.default.title', { name: d.name }).slice(0, 120), description: s.steps.descriptions.slice(0, 20).concat(cde.chose ? ['', cde.chose] : [], said ? ['', said] : [], [''], lines).join('\n').trim() };
          const how = (s.steps.labels || s.steps.steps).map((op) => t('op.' + op)).join(', ');
          const values = given && !errors ? given : await D.require('ui/share/change-proposal').askWords(Object.assign({ hint: t(whole ? 'cde.propose.file.dialog.hint' : 'cde.propose.dialog.hint', { project, version: String(cde.versionIndex), how }), lines: lines.concat(persons), help: 'server#skicka-tillbaka' }, defaults, given || {}, { errors }));
          if (!values) return;
          words = values;
          if (whole) {
            // The whole file goes through the review as an upload's does, and only the reviewed copy leaves.
            const file = await fileOf(ctx, d, { what: 'original', format: '', versionOf: true });
            if (!file) return;
            // What the person wrote may hold more than the model does (P-2499).
            const said = await review.words(ctx, { words: { title: await wordsWith(d, file, values.title || defaults.title), description: await wordsWith(d, file, values.description || defaults.description) }, datasetId: d.id, connectorId: s.connector.id, documentId: String(cde.documentId || ''), server: s.connector.name });
            if (!said) return;
            s.cde = cde; s.proposed = null;
            await flow.sendFile(s.connector, { title: said.title, description: said.description, bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name, aiModel: s.steps.aiModel, toolCall: s.steps.steps.join(',') });
            await remember(file, s.connector, cde.documentId);
            try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('cde.propose.file.log', { host: opencde.hostOf(s.connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('cde', err); }
            return;
          }
          const reviewed = await review.changeSet(ctx, { changes: proposal.changes, server: s.connector.name, project, words: { title: values.title || defaults.title, description: values.description || defaults.description }, datasetId: d.id, connectorId: s.connector.id, documentId: String(cde.documentId || '') });
          if (!reviewed) return;
          if (!reviewed.changes.length) throw new Error(t('cde.propose.none.left'));
          if (reviewed.dropped) shell.log(t('cde.propose.dropped', { n: i18n.formatNumber(reviewed.dropped) }), 'info');
          s.cde = cde; s.proposed = null;
          await flow.send(s.connector, { title: reviewed.words.title, description: reviewed.words.description, changes: reviewed.changes, aiModel: s.steps.aiModel, toolCall: s.steps.steps.join(',') });
          try { await datasets.appendLog(await datasets.ensureOpen(d.id), 'shared', { name: t('cde.propose.log', { host: opencde.hostOf(s.connector.baseUrl) }) }); datasets.scheduleSave(d.id); } catch (err) { D.log('cde', err); }
        } catch (err) {
          refused = words ? D.require('ui/share/change-proposal').refusedWords(err) : null;
          if (refused) D.log('cde', err); else fail(err);
          if (err && err.status === 403) s.error = t('ai.change.propose.role');
        } finally { s.busy = ''; render(); }
        // The server did not take the topic's title or description: the dialog comes again with what was written, and why.
        if (refused) await propose(words, refused);
      }
      /** The proposal under the buttons: why it cannot go, what the last one computed carries, and the one sent with its trial. */
      function proposalView() {
        const d = ds();
        return h('div', { class: 'dm-stack-sm', 'data-cde-proposal-box': '' },
          ...mergeBox(d), compareBox(),
          s.proposalNote ? h('p', { class: 'dm-help dm-small', 'data-cde-propose-note': '', text: s.proposalNote }) : null,
          s.proposal && !s.proposalNote ? h('p', { class: 'dm-help dm-xs', 'data-cde-proposal': String(s.proposal.changes.length), text: proposalLines(s.proposal).join(' ') }) : null,
          ...flow.view());
      }
      /** The merge with the latest version, running or done, for a proposal or a version (`s.again` sends it again). @param {any} d */
      function mergeBox(d) {
        mergingEl = s.merging !== null ? h('div', { 'data-cde-merging': '' }) : null;
        // A version already sent holds the merge (send lets go of its mark): only a proposal, or a sending that stopped, can redo it.
        const redo = !!(d && s.merge && ifcMerge.standing(d.id, s.merge.mark));
        return [mergingEl, s.merge && d && s.merge.datasetId === d.id ? mergeView(s.merge, mergeWords(s.merge), { again: (map) => mergeAgain(d.id, map), redo, fits: () => D.require('ui/bearbeta/room-fit').view(d.id, s.merge.fits, { mark: s.merge.mark, redraw: render, disabled: !!s.busy }), rooms: () => roomsAgain(d.id, s.merge),
          note: s.merge.version ? { max: s.messageMax, state: s.merge.note, before: s.message } : undefined,
          resolve: (map) => { const list = new Map(((s.choices && s.choices.datasetId === d.id && s.choices.list) || []).concat(s.merge.details || []).map((/** @type {any} */ x) => [String(x.key), x])); s.choices = { datasetId: d.id, map, to: s.merge.to, list: Array.from(list.values()) }; if (s.merge.version) s.message = s.merge.note.text || ''; if (s.again) s.again(); } }) : null, ...staleLines(d), ...roomsLeft(d)];
      }
      /**
       * What the server says of the quantities and boundaries in a version it merged itself (P-3109). It is asked by itself once for each version where the consent is
       * kept and the person signed in, and again with growing gaps while it is not over; otherwise there is a button. What is stale stands under it with Räkna om (roomsLeft).
       * @param {any} d
       */
      function staleLines(d) {
        if (!d || !d.source || !d.source.cde || !model.isModel(d) || model.isDxf(d) || !D.has('data/stale-values')) return [];
        const stale = D.require('data/stale-values'); const key = `${d.id}|${d.source.cde.documentId}|${d.source.cde.versionIndex}`;
        if (!s.stale || s.stale.key !== key) s.stale = { key, tried: false, busy: false, error: '' };
        const mine = s.stale; const had = stale.kept(d);
        if (!mine.tried && !s.busy && stale.open(d)) {
          mine.tried = true;
          const run = async () => {
            for (const wait of [0, 10, 30, 90, 300]) {
              if (wait) await D.require('api/http').sleep(wait * 1000);
              if (s.stale !== mine || (wait && !el.isConnected) || !(await D.require('ui/datasets/check-follow').byItself(opencde, s.connector)) || !(await opencde.findsStale(s.connector))) return;
              if (!s.busy && (await staleAsk(d.id, mine)) !== 'pending') return;
            }
          };
          run().catch((err) => D.log('cde', 'the quantities of the merged version', err));
        }
        const out = []; const waits = !!had && had.state === 'pending';
        if (had && (had.state !== 'stale' || !had.named || D.require('data/merge-rooms').left(d).length)) out.push(h('p', { class: had.state === 'fits' || waits ? 'dm-help dm-xs' : 'dm-warn dm-xs', role: 'status', 'data-cde-stale': had.state, text: stale.words(had) }));
        else if (had && had.untried) out.push(h('p', { class: 'dm-warn dm-xs', role: 'status', 'data-cde-stale': 'rest', text: stale.rest(had) })); // worked out, but for what the server could not try
        if (mine.error) out.push(h('p', { class: 'dm-warn dm-xs', 'data-cde-stale-error': '', text: mine.error }));
        if (waits) out.push(h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('stalevalues.ask'), icon: 'refresh-cw', size: 'sm', title: t('stalevalues.ask.hint'), loading: mine.busy, 'data-cde-stale-ask': '', onClick: async () => { mine.busy = true; mine.error = ''; render(); try { await staleAsk(d.id, mine); } catch (err) { mine.error = String((err && err.message) || err); } mine.busy = false; render(); } })));
        return out;
      }
      /** @param {string} id @param {any} mine the card's state for the version @returns {Promise<string>} what the server said, and the card drawn again */
      async function staleAsk(id, mine) { const got = await D.require('data/stale-values').ask(id); if (s.stale === mine) { if (got.left && s.left) s.left.rooms = null; render(); } return got.state; }
      /** Rooms an earlier merge left, also after the version went without them and when the app is opened again: said with the button. @param {any} d */
      function roomsLeft(d) {
        const shown = s.merge && d && s.merge.datasetId === d.id && s.merge.rooms && s.merge.rooms.rooms.length; if (!d || shown) return [];
        if (!s.left || s.left.datasetId !== d.id) s.left = { datasetId: d.id, rooms: null };
        const kept = D.require('data/merge-rooms').left(d); const now = s.left.rooms;
        if (!now || (now.state !== 'busy' && now.state !== 'failed')) { if (kept.length) s.left.rooms = { rooms: kept, nameless: 0, through: [], state: 'due', detail: '' }; else if (!now || now.state !== 'done') return []; }
        return roomLines(s.left, () => roomsAgain(d.id, s.left));
      }
      /** The surfaces of the rooms both sides changed around, on the person's button. @param {string} id @param {any} m the merge's state, or what is left (roomsLeft) */
      async function roomsAgain(id, m) {
        if (s.busy || !m || !m.rooms) return;
        s.busy = 'rooms'; render();
        // The step is drawn as busy by recompute's own state, so the card is drawn again once it has begun.
        const run = D.require('data/merge-rooms').recompute(id, m.rooms, ifcMerge.standing(id, m.mark) ? m.mark : null); render();
        try { await run; } finally { s.busy = ''; render(); }
      }
      /** Merge again with the encodings the person named, a merge that became the model taken back first. @param {string} id @param {Record<string, string>} map */
      async function mergeAgain(id, map) {
        if (s.busy) return;
        if (s.merge && s.merge.state === 'clean') {
          s.busy = 'merge'; s.error = ''; render();
          try {
            // The dataset as it is now, not as the list the card reads has it: moved to another version since, the merge stands.
            const cde = ((await datasets.get(id)).source || {}).cde;
            if (!cde || Number(cde.versionIndex) !== s.merge.to) throw new Error(t('ifcmerge.err.changed'));
            await ifcMerge.takeBack(id, s.merge.mark); shell.log(t('cde.merge.takenback'), 'info'); } catch (err) { fail(err); return; } finally { s.busy = ''; render(); }
        }
        s.encodings = { datasetId: id, map };
        if (s.again) await s.again();
      }
      let comparingEl = /** @type {any} */ (null);
      /** The comparison with the base version while Python makes it, which takes minutes for a large model written anew: how far it has come, and Avbryt (P-2978). */
      function compareBox() {
        if (!s.comparing) { comparingEl = null; return null; }
        const stays = !!(D.capabilities && D.capabilities.sharedArrayBuffer); comparingEl = h('dm-progress', { indeterminate: true, said: true, label: t('cde.propose.comparing') }); renderComparing();
        return h('div', { class: 'dm-stack-sm', 'data-cde-comparing': '' }, comparingEl,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t(stays ? 'model.ifc.stop.tip' : 'model.ifc.stop.tip.restart'), 'data-cde-comparing-stop': '', onClick: () => { if (s.comparing) s.comparing.stop(); } })));
      }
      function renderComparing() {
        if (!comparingEl || !s.comparing) return; const share = s.comparing.share; const counted = share > 0 && share < 1;
        comparingEl.toggleAttribute('indeterminate', !counted); if (counted) comparingEl.setAttribute('value', String(Math.floor(share * 100)));
      }
      let mergingEl = null;
      /** How far the merge with the latest version has come, while it runs in its worker. */
      function renderMerging() {
        if (!mergingEl || s.merging === null) return;
        replace(mergingEl, h('dm-progress', { value: String(Math.round(s.merging.share * 100)), label: t('cde.merge.running', { latest: String(s.merging.to) }) }));
      }
      /** The sentences of the merge with the latest version on the server (mergeView), from the version it was fetched as. @param {any} m s.merge */
      function mergeWords(m) {
        const latest = String(m.to); const from = String(m.from);
        return { theirs: t('cde.merge.side.theirs', { latest }), done: t(m.version ? 'cde.merge.done.version' : 'cde.merge.done', { latest, base: from }), failed: m.text || t('cde.merge.failed', { latest, base: from, detail: m.detail || '' }),
          title: t('cde.merge.conflict.title', { n: conflictGroups.groupsOf(m.details || []).length, latest }), hint: t('cde.merge.conflict.hint', { latest, base: from }), fileHint: t('cde.merge.file.hint', { latest, base: from }) };
      }
      /** Something else is under way (the projects are read), and a press now would do nothing. @param {string} own */
      const waits = (own) => !!s.busy && s.busy !== own;
      const isCancelled = (err) => String((err && err.message) || '') === t('opencde.err.cancelled');
      /**
       * The server's page in a popup, as the upload flow opens it; when the browser blocks the window, because the click that started
       * the sending is too long ago (a large model's reviewed copy takes a while), the flow waits for Öppna serverns sida, whose own
       * click opens it (brist 50). @param {string} url @param {Window|null} [early]
       */
      function pagePopup(url, early) {
        return opencde.popupFlow(url, early).catch((err) => {
          if (String((err && err.message) || '') !== t('opencde.err.popup')) throw err;
          return new Promise((resolve, reject) => {
            s.window = {
              open: () => { s.window = null; render(); opencde.popupFlow(url).then(resolve, reject); },
              cancel: () => { s.window = null; render(); reject(new Error(t('opencde.err.cancelled'))); },
            };
            render();
          });
        });
      }
      /** While the server's page is open in a popup (sign-in, upload): stop waiting instead of sitting out the five minutes. */
      const cancelButton = () => ui.button({ label: t('common.cancel'), size: 'sm', title: t('opencde.cancel.hint'), 'data-cde-cancel': '', onClick: () => opencde.cancelPopup() });
      let progressEl = null;
      function renderProgress() {
        if (!progressEl || !s.progress) return;
        const p = s.progress;
        replace(progressEl, h('dm-progress', { value: String(p.total ? Math.round((p.done / p.total) * 100) : 0), label: t('cde.send.uploading') }), h('p', { class: 'dm-help dm-small', text: t('cde.send.progress', { done: i18n.formatBytes(p.done), total: i18n.formatBytes(p.total) }) }));
      }
      function render() {
        const d = ds();
        // Another dataset than before: its own server, unless something is on its way (K45).
        if (d && s.homeFor !== d.id && !s.busy) { const first = !s.homeFor; s.homeFor = d.id; const home = homeOf(d); if (home && !first && s.connector && home.id !== s.connector.id) { useServer(home); readServer().catch(fail); } }
        const nodes = [h('h3', { text: t('cde.send.title') }), h('p', { class: 'dm-help', text: t('cde.send.hint') })];
        if (!s.connectors.length) { nodes.push(h('p', { class: 'dm-help', text: t('cde.send.none.source') }), h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('cde.server.add'), icon: 'plus', size: 'sm', title: t('cde.server.add.tip'), 'data-cde-add': '', onClick: () => { ctx.store.set({ pendingImportSource: 'opencde' }); ctx.shell.activate('inhamta'); } }))); replace(el, h('div', { class: 'dm-card dm-stack' }, nodes)); return; }
        if (s.connectors.length > 1) {
          const sel = /** @type {any} */ (h('dm-select', { label: t('issues.source'), disabled: locked() }));
          sel.options = s.connectors.map((c) => ({ value: c.id, label: c.name }));
          sel.value = s.connector ? s.connector.id : '';
          sel.addEventListener('change', () => { useServer(s.connectors.find((c) => c.id === sel.value) || null); render(); readServer().catch(fail); });
          nodes.push(sel);
        }
        if (d) nodes.push(homesBox(d));
        const signed = s.connector && opencde.signedIn(s.connector);
        if (!signed) {
          nodes.push(h('p', { class: 'dm-help dm-small', text: t('cde.send.signin.hint', { name: s.connector ? s.connector.name : '' }) }), h('div', { class: 'dm-row' },
            ui.button({ title: t('tip.cde.signin'), label: t('opencde.signin'), icon: 'chevron-right', variant: 'primary', loading: s.busy === 'login', onClick: signIn }),
            s.busy === 'login' ? cancelButton() : null));
        } else {
          if (s.projects && opencde.hasBcf(s.connector)) {
            const sel = /** @type {any} */ (h('dm-select', { label: t('opencde.project'), disabled: locked() }));
            sel.options = s.projects.map((p) => ({ value: p.project_id, label: p.name }));
            sel.value = s.projectId;
            sel.addEventListener('change', () => { s.projectId = sel.value; render(); });
            nodes.push(s.projects.length ? sel : h('p', { class: 'dm-help', text: t('opencde.projects.none') }));
            // The file goes where the server's own page says, so the page's project is said beside this one (G746).
            const chosen = s.projects.find((p) => p.project_id === s.projectId);
            if (chosen && s.how === 'documents' && opencde.hasDocuments(s.connector) && !D.require('api/families/opencde-local').isLocal(s.connector)) nodes.push(h('p', { class: 'dm-help dm-small', 'data-cde-page-project': '', text: pageProject(s.opensOn, chosen.name) }));
          }
          if (!d) nodes.push(h('p', { class: 'dm-help', text: t('dela.inspector.hint') }));
          else {
            // The original file only where the export that carries it can work: a raster that kept none (a saved orthophoto, a file
            // over the limits, a copy shared without them) has nothing to send. Each dataset starts in its own format (io/export
            // ownChoice): its own file, or an export in the format it was read from; the formats for places once it has geometry.
            if (s.factsFor !== d.id) {
              s.factsFor = d.id; s.facts = {}; s.what = ''; s.format = '';
              services.exporter.geometrySource(d.id).then((x) => { if (s.factsFor === d.id) { s.facts = { geometry: !!x }; render(); } }, () => {});
            }
            const original = services.exporter.originalFormat(d, s.facts);
            const ownFormat = services.exporter.ownChoice(d, s.facts);
            if (!s.what) s.what = ownFormat.what;
            // A model read from IFCX is an IFC file the app made, with the IFCX file kept beside it: which is which is said (G722).
            const made = d.model && d.model.converted && d.model.converted.from === 'ifcx' ? d.model.converted : null;
            const what = /** @type {any} */ (h('dm-select', { label: t('dela.share.what') }));
            what.options = [{ value: 'dataset', label: t('cde.send.what.export', { name: d.name }) }].concat(original ? [{ value: 'original', label: made ? t('cde.send.what.original.made', { file: String(made.file || 'IFCX') }) : t('cde.send.what.original') }] : []).concat(made ? [{ value: 'source', label: t('cde.send.what.source', { file: String(made.file || 'IFCX') }) }] : []).concat([{ value: 'bundle', label: t('cde.send.what.bundle') }]);
            if ((s.what === 'original' && !original) || (s.what === 'source' && !made)) s.what = 'dataset';
            what.value = s.what;
            what.addEventListener('change', () => { s.what = what.value; render(); });
            const formats = services.exporter.sendFormats(d, s.facts);
            const format = /** @type {any} */ (h('dm-select', { label: t('dela.share.format') }));
            format.options = formats.map((f) => ({ value: f.id, label: t(f.key) }));
            if (!formats.some((f) => f.id === s.format)) s.format = formats.some((f) => f.id === ownFormat.format) ? ownFormat.format : (formats.find((f) => f.id === 'csv') || formats[0] || { id: '' }).id;
            format.value = s.format;
            format.addEventListener('change', () => { s.format = format.value; if (d.kind === 'model') render(); });
            // A server of BCF API 2.1 alone has no Documents API, so a file goes as a BCF document or not at all, and one with the
            // Documents API alone takes no BCF document; a BCF document needs the tier BIM och GIS, of the app and of the server
            // (platform/tier), and without either way the panel says why.
            const documents = opencde.hasDocuments(s.connector);
            const bcfOk = opencde.hasBcf(s.connector) && tier.shows('cde.bcf', { server: s.connector.id });
            if (!documents) s.how = 'bcf';
            else if (s.how === 'bcf' && !bcfOk) s.how = 'documents';
            if (!documents && !bcfOk) { nodes.push(tierUi.notice(ctx, 'cde.bcf', { server: s.connector.id })); replace(el, h('div', { class: 'dm-card dm-stack' }, nodes)); return; }
            const how = /** @type {any} */ (h('dm-select', { label: t('cde.send.how') }));
            how.options = (documents ? [{ value: 'documents', label: t('cde.send.how.documents') }] : []).concat(bcfOk ? [{ value: 'bcf', label: t('cde.send.how.bcf') }] : []);
            how.value = s.how;
            how.addEventListener('change', () => { s.how = how.value; render(); });
            const own = documents && d.source && d.source.cde && d.source.cde.documentId && d.source.cde.connectorId === s.connector.id ? d.source.cde : null;
            const offer = offersProposal(d, own);
            progressEl = h('div', { 'data-cde-progress': '' });
            // What the new version changes, or what the first one is, for its message on the server (at most what the server's capability git says).
            let message = null;
            // A copy written for somebody else (after a model view, for Bonsai, BIP or Trafikverket) lacks what the model has: it is a document beside it, never its next version.
            const beside = s.what === 'dataset' && d.kind === 'model' && !!(formats.find((f) => f.id === s.format) || {}).named;
            const next = !!own && s.what !== 'source' && !beside;
            choicesTold(d, next ? own : null);
            if (next || s.how !== 'bcf') {
              message = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', label: t(next ? 'cde.send.message' : 'cde.send.message.first'), help: t('cde.send.message.help', { n: i18n.formatNumber(s.messageMax) }), 'data-cde-message': '' }));
              message.value = s.message;
              message.addEventListener('input', () => { s.message = String(message.value || '').slice(0, s.messageMax); });
            }
            const fresh = ui.button({ label: t(next ? 'cde.send.button.new' : 'cde.send.button'), icon: next ? 'plus' : 'upload', variant: next ? null : 'primary', loading: s.busy === 'send', disabled: waits('send'), title: t(next ? 'cde.send.button.new.hint' : 'cde.send.button.hint'), 'data-cde-send': '', onClick: () => send() });
            // The pictures on a model's surfaces that are files of their own (ui/share/picture-note). A new version stays the IFC file
            // the server compares and merges.
            const goes = d.kind !== 'model' || s.what === 'bundle' ? '' : s.what === 'original' ? 'model-original' : s.format;
            nodes.push(what, s.what === 'dataset' ? format : null,
              /^model-(original|control-plan|ifczip)$/.test(goes) ? D.require('ui/share/picture-note').create(d, goes === 'model-ifczip', own ? null : () => { s.what = 'dataset'; s.format = 'model-ifczip'; render(); }) : null,
              goes === 'model-drawings-bonsai' ? D.require('ui/share/bonsai-note').create(d) : goes === 'model-bip' ? D.require('ui/share/bip-note').create(d, { choices: false }) : /^model-view-/.test(goes) ? h('p', { class: 'dm-help dm-small', 'data-view-note': goes, text: t('export.view.about.' + goes.slice(11)) }) : null, s.what === 'bundle' ? h('p', { class: 'dm-help dm-small', text: t('cde.send.what.bundle.hint') }) : null, how,
              h('p', { class: 'dm-help dm-small', text: t(s.how === 'bcf' ? 'cde.send.how.bcf.hint' : D.require('api/families/opencde-local').isLocal(s.connector) ? 'cde.send.how.own.hint' : 'cde.send.how.documents.hint') }),
              checkLine(d),
              s.what === 'source' ? null : D.require('ui/share/unapproved-note').create(ctx, d),
              message,
              h('div', { class: 'dm-row-wrap' },
                // A document that is on the server already gets its next version; another document beside it is the second choice (P-2433).
                next ? null : fresh,
                // The next version's number: after the server's 412 the latest is known, and the version goes after it.
                next ? ui.button({ label: t('cde.send.version', { n: String(Math.max(Number(own.versionIndex) || 0, s.conflict && s.conflict.documentId === own.documentId && s.conflict.merge ? Number(s.conflict.merge.latestVersionIndex) || 0 : 0) + 1) }), icon: 'upload', variant: 'primary', loading: s.busy === 'send', disabled: waits('send'), title: t('cde.send.version.hint'), 'data-cde-send-version': '', onClick: () => send({ asVersionOf: own.documentId }) }) : null,
                next ? fresh : null,
                offer ? ui.button({ label: t('cde.propose'), icon: 'share-2', loading: s.busy === 'propose', disabled: waits('propose'), title: s.proposalNote || t('cde.propose.hint'), 'data-cde-propose': '', onClick: () => propose() }) : null,
                s.busy === 'send' && !s.window ? cancelButton() : null),
              s.busy === 'projects' ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-cde-reading': '', text: t('cde.send.reading') }) : null,
              s.window ? h('div', { class: 'dm-stack-sm', 'data-cde-window': '' }, h('p', { class: 'dm-help dm-small', text: t('cde.send.window') }),
                h('div', { class: 'dm-row-wrap' },
                  ui.button({ label: t('cde.send.window.open'), icon: 'external-link', variant: 'primary', title: t('cde.send.window.open.tip'), 'data-cde-window-open': '', onClick: () => s.window && s.window.open() }),
                  ui.button({ title: t('tip.stop'), label: t('common.cancel'), size: 'sm', 'data-cde-window-cancel': '', onClick: () => s.window && s.window.cancel() }))) : null,
              progressEl,
              offer ? proposalView() : own ? h('div', { class: 'dm-stack-sm' }, ...mergeBox(d)) : null);
          }
        }
        if (s.error) nodes.push(h('p', { class: 'dm-error', 'data-cde-error': '', text: s.error }));
        // The references the server refused the file for stay until the next sending, also after a visit to Bearbeta (P-310).
        if (ds() && dangling.of(ds().id)) nodes.push(D.require('ui/share/dangling-list').create(ctx, ds().id));
        if (s.conflict) nodes.push(conflictReport(s.conflict));
        // Said whole: what the merge and the names gave is added while the stored version is fetched.
        if (s.done && s.busy !== 'send') nodes.push(h('p', { class: s.done === t('cde.send.cancelled') ? 'dm-help' : 'dm-success', role: 'status', 'data-cde-done': '', text: s.done }));
        if (s.checking && s.busy !== 'send') nodes.push(h('p', { class: s.checking.status === 'issues' ? 'dm-warn dm-small' : 'dm-help dm-small', role: 'status', 'data-cde-checking': s.checking.status, text: s.checking.text }));
        if (s.checking && s.checking.ask && s.busy !== 'send') nodes.push(h('div', { class: 'dm-row' }, basic.button({ label: t('validation.follow.ask'), icon: 'refresh-cw', size: 'sm', title: t('validation.follow.ask.tip'), disabled: !!s.checking.busy, 'data-cde-checking-ask': '', onClick: s.checking.ask })));
        const at = document.activeElement; const held = !!at && el.contains(at) && at.hasAttribute('data-cde-answer');
        replace(el, h('div', { class: 'dm-card dm-stack' }, nodes));
        // A conflict has the version's message in its own field, with the choices in it: one field at a time (P-3116).
        const upper = /** @type {any} */ (el.querySelector('[data-cde-message]')); if (upper && el.querySelector('[data-cde-merge-message]')) upper.hidden = true;
        renderProgress(); renderMerging();
        if (s.answered && !s.busy) { s.answered = false; showAnswer(true); } else if (held) showAnswer(false);
      }
      /** What a sending or a proposal came to is brought into view and takes the focus, which was on the button that is gone, so that a screen reader says it (P-3116). @param {boolean} scroll */
      function showAnswer(scroll) {
        const box = /** @type {HTMLElement|null} */ (['[data-cde-conflicts]', '[data-cde-merge="conflicts"]', '[data-cde-merge="held"]', '[data-cde-error]', '[data-cde-done]'].map((x) => el.querySelector(x)).find(Boolean) || null);
        if (!box || !el.isConnected) return;
        const at = document.activeElement; box.tabIndex = -1; box.setAttribute('data-cde-answer', '');
        if (!at || at === document.body || el.contains(at)) box.focus({ preventScroll: true });
        if (scroll) box.scrollIntoView({ block: box.offsetHeight > innerHeight / 2 ? 'start' : 'nearest' });
      }
      /** What was chosen when the model was merged outside Dela stands in the message once (P-3060), and goes with it when another dataset is chosen. @param {any} d @param {any} own its document here, or null */
      function choicesTold(d, own) {
        saidOf(d, own);
        const parts = [String((own && own.chose) || ''), s.said && s.said.id === d.id ? s.said.text : ''].filter(Boolean); const was = s.told && s.told.id === d.id ? s.told.parts : [];
        for (const x of (s.told || { parts: [] }).parts) if (s.told.id !== d.id || !parts.includes(x)) s.message = s.message.replace(x, '').trim();
        // One the person has taken away is not put there again.
        for (const x of parts) if (!was.includes(x) && !s.message.includes(x)) s.message = [s.message, x].filter(Boolean).join('\n').slice(0, s.messageMax);
        s.told = { id: d.id, parts };
      }
      /** The role the person gave and an AI's part in it (P-3046), read again when the dataset has changed or was sent, and offered when it is known. @param {any} d @param {any} own */
      function saidOf(d, own) {
        const since = String((own && own.fetchedAt) || ''); const key = [d.id, d.updatedAt, since].join('|'); if (s.saidFor === key) return;
        s.saidFor = key;
        void D.require('data/version-words').line(d, since).then((/** @type {string} */ text) => { if (s.saidFor !== key) return; const had = s.said; s.said = { id: d.id, text }; if (text !== (had && had.id === d.id ? had.text : '')) render(); });
      }
      /**
       * The check before sharing (ISO 19650-2; PLAN 28 step 4, phase 5 of modelling): for an IFC model, the latest check against the
       * project's IDS that Validera modellen in Hantera keeps (data/ifc-validation), its verdict and date, and whether the model has
       * changed since; without one, a word that the model has not been checked. It tells, and never stops the sending: the person
       * decides.
       */
      function checkLine(d) {
        if (!d || !model.isModel(d) || model.isDxf(d)) return null;
        if (s.checksFor !== d.id) {
          s.checksFor = d.id; s.checks = null;
          validation.results(d.id).then((r) => { if (s.checksFor === d.id) { s.checks = r || {}; render(); } }, () => {});
          return null;
        }
        if (!s.checks) return null;
        const ids = s.checks.ids;
        if (!ids || !ids.at) return h('p', { class: 'dm-help dm-small', 'data-cde-check': 'none', text: t('cde.send.check.none') });
        const date = i18n.formatDateTime(ids.at);
        const fail = Number(ids.fail) || 0;
        const stale = d.updatedAt && String(d.updatedAt) > String(ids.at);
        return h('p', { class: fail ? 'dm-small dm-warn' : 'dm-help dm-small', 'data-cde-check': fail ? 'fail' : 'pass', 'data-cde-check-stale': stale ? '1' : '0',
          text: t(fail ? 'cde.send.check.fail' : 'cde.send.check.pass', { file: String(ids.file || 'IDS'), date, fail: i18n.formatNumber(fail), checks: i18n.formatNumber(Number(ids.checks) || 0) }) + (stale ? ' ' + t('cde.send.check.stale') : '') });
      }
      /** The conflicts ifcmerge found against the latest version, with what to do. */
      function conflictReport(c) {
        const latest = c.merge && c.merge.latestVersionIndex ? String(c.merge.latestVersionIndex) : '?';
        const whole = c.keys.length === 1 && c.keys[0] === '*';
        // What the record is called and the attribute's word (ui/thing-words), the key in the tip: from the details where the server gives
        // it, else from the model here, which holds the record as the base and this side have it (read once per report).
        // The record here wins over the server's class, which for a record that only stands referenced (a room's placement or
        // shape, gap 54) has named the element that refers to it; a side that gives the bare reference shows the record here.
        const own = (x) => (c.labels && typeof x.step_id === 'number' ? c.labels.get(x.step_id) || '' : '');
        const labelOf = (x) => labelIn(x, c.labels, c.details);
        const bare = (x, v) => typeof v === 'string' && v === x.key && own(x) ? own(x) : null;
        // Why the row is a collision, which the server says since Dataregium 0.7.5 (`reason`, SA-445), and what would share its
        // GlobalId if the changed one were kept (`duplicate_if_kept`, SA-257).
        const why = (x) => { const words = D.require('ui/share/change-proposal'); return [words.twinsOf(x, latest), words.reasonOf(x, latest)]; };
        const line = (x) => thingWords.sentences(thingWords.valueLine(x, t('cde.merge.side.theirs', { latest }), labelOf(x) || ' ', thingWords.thingOn(x, c.labels)) || t('cde.send.conflict.row', { key: thingWords.conflictName(x, labelOf(x)), op: ['set', 'add', 'delete', 'keep'].includes(x.op || 'set') ? opName(x.op || 'set') : String(x.op), base: bare(x, x.base) || brief(x.base), ours: bare(x, x.ours) || sideValue(x, 'ours'), theirs: sideValue(x, 'theirs') }), why(x));
        // A choice per conflict (F603 a) when the model is the document's working copy: the app then fetches the latest version,
        // merges here with the choices and sends the version on it. The server's details carry no kind, so every row with a key may
        // be chosen; what the merge here cannot settle is listed again with its own choices.
        const d = ds();
        const canResolve = !!c.documentId && !!d && model.isModel(d) && !model.isDxf(d) && !!d.source && !!d.source.cde && d.source.cde.documentId === c.documentId;
        const picks = c.picks || (c.picks = {});
        if (canResolve && !c.labels && !c.labelling) {
          c.labelling = true;
          model.original(d.id).then(async (own) => { c.labels = await thingWords.readLabels(own.bytes, c.details); if (s.conflict === c) render(); })
            .catch((err) => D.log('cde', err));
        }
        // Another model sent as this document's version (P-3143): the file that was sent is here and names what it holds; nothing is fetched for it.
        if (!canResolve && c.datasetId && c.details.length && !c.labels && !c.labelling) {
          c.labelling = true;
          (async () => {
            const sent = await datasets.get(c.datasetId); if (!sent || !model.isModel(sent) || model.isDxf(sent)) return;
            const file = await model.original(sent.id); if (!file) return;
            c.labels = await thingWords.readLabels(file.bytes, c.details, true); if (s.conflict === c) render();
          })().catch((err) => D.log('cde', err));
        }
        const theirs = t('cde.merge.side.theirs', { latest }); const go = (/** @type {Record<string, string>} */ map) => {
          s.choices = { datasetId: d.id, map, to: Number(c.merge && c.merge.latestVersionIndex) || 0 }; s.side = c.commit ? { documentId: c.documentId, commit: c.commit } : null;
          send({ asVersionOf: c.documentId, choices: true });
        };
        // The app's own reading of the same conflicts, with what they come from, when it could make one (readOwn).
        const rows = canResolve && c.own ? c.own : c.details; const before = c.before === undefined ? (c.before = s.message) : c.before;
        const listed = conflictGroups.choiceList(rows, picks, rows === c.own ? (x) => mergeLine(x, theirs) : line, !canResolve ? null : rows === c.own ? (x) => ifcMerge.choosable(x) : (x) => !!x.key && x.key !== '*', { row: 'data-cde-conflict-row', theirs, tips: true, busy: s.busy === 'send',
          note: { max: s.messageMax, state: c.note || (c.note = {}), before },
          nameOf: (guid) => (c.labels && c.labels.get(guid)) || '',
          apply: () => { s.message = c.note.text || ''; go(Object.assign({}, picks)); } });
        const open = !whole && !c.reading && !(canResolve && c.clean);
        const title = whole ? t('cde.send.conflict.whole', { latest }) : t('cde.send.conflict.title', { n: c.details.length ? listed.asked : c.keys.length, latest });
        return h('div', { class: 'dm-card dm-stack-sm', role: 'group', 'aria-label': title, 'data-cde-conflicts': String(whole ? 0 : c.keys.length) },
          h('h4', { text: title }),
          // What neither side has, but the merged file would (origin "merge"): said first, since nothing is wrong in either version.
          c.origin === 'merge' ? h('p', { class: 'dm-help dm-small', 'data-cde-conflict-origin': 'merge', text: t('cde.conflict.origin.merge') }) : null,
          c.reading ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-cde-conflict-reading': '', text: t('cde.send.conflict.reading', { latest }) }) : null,
          canResolve && c.clean ? h('div', { class: 'dm-row-wrap', 'data-cde-conflict-clean': '' }, h('span', { class: 'dm-small dm-grow', text: t('cde.send.conflict.clean', { latest }) }), ui.button({ label: t('cde.send.conflict.clean.go'), icon: 'combine', size: 'sm', loading: s.busy === 'send', title: t('cde.merge.choice.apply.hint'), 'data-cde-conflict-clean-go': '', onClick: () => go({}) })) : null,
          open ? h('ul', { class: 'dm-list dm-xs' }, listed.rows) : null,
          open && !c.details.length ? h('p', { class: 'dm-help dm-xs', text: t('compare.more', { n: i18n.formatNumber(c.keys.length) }) }) : null,
          open ? listed.controls : null,
          h('p', { class: 'dm-help dm-small', text: t(listed.controls || c.reading || c.clean ? 'cde.send.conflict.hint.choose' : 'cde.send.conflict.hint', { latest }) }),
          // Under Fler alternativ: how the version went and on which base (gap 53; a patch is built from the base kept here, the whole file is merged as it is), and the server's name for what it keeps.
          branchPart(c),
          c.sent || c.commit ? h('details', { class: 'dm-more', 'data-cde-conflict-more': '' }, h('summary', { text: t('common.more') }),
            c.sent ? h('p', { class: 'dm-help dm-small', 'data-cde-conflict-sent': c.sent.form, text: t('cde.send.conflict.sent.' + c.sent.form, { base: c.sent.base === null ? '?' : String(c.sent.base) }) }) : null,
            c.commit ? h('p', { class: 'dm-help dm-small', 'data-cde-conflict-commit': '', text: t('cde.send.conflict.commit', { commit: c.commit.slice(0, 12) }) }) : null) : null);
      }
      /** The branch the server keeps the upload on (Dataregium's phase 5.5): compared with the latest version in 3D until it is gone. */
      function branchPart(c) {
        if (!c.commit) return null;
        const date = c.expiresAt ? i18n.formatDateTime(c.expiresAt) : '';
        if (c.gone || opencde.expired(c.expiresAt)) return h('p', { class: 'dm-warn dm-small', 'data-cde-conflict-gone': '', text: date ? t('cde.send.conflict.gone', { date }) : t('cde.send.conflict.gone.now') });
        const d = ds();
        // Only an IFC model is drawn in 3D, which is all ifcmerge merges anyway.
        const drawn = !!d && model.isModel(d) && !model.isDxf(d);
        return h('div', { class: 'dm-row-wrap', 'data-cde-conflict-branch': c.commit },
          h('span', { class: 'dm-help dm-small dm-grow', text: date ? t('cde.send.conflict.kept', { date }) : t('cde.send.conflict.kept.open') }),
          drawn ? ui.button({ label: t('cde.send.conflict.compare'), icon: 'layers', size: 'sm', loading: s.busy === 'branch', title: t('cde.send.conflict.compare.hint'), 'data-cde-conflict-compare': '', onClick: () => compareBranch() }) : null);
      }
      /**
       * The upload that did not merge compared with the latest version: the server's diff of the two sides (the branch's commit and the
       * latest version's index), then Jämför versioner on it, where the model is coloured in 3D. A branch the server has
       * taken away (404 after its time) says so here.
       */
      const compareBranch = () => during(compareBranchNow);
      async function compareBranchNow() {
        const c = s.conflict;
        const d = ds();
        const documentId = (c && c.documentId) || (d && d.source && d.source.cde && d.source.cde.documentId);
        if (!c || !c.commit || !d || !documentId || s.busy || !model.isModel(d)) return;
        if (opencde.expired(c.expiresAt)) { c.gone = true; render(); return; }
        s.busy = 'branch'; s.error = ''; render();
        try {
          let latest = c.merge && c.merge.latestVersionIndex ? Number(c.merge.latestVersionIndex) : 0;
          if (!latest) latest = (await opencde.documentVersions(s.connector, [documentId])).reduce((n, v) => Math.max(n, Number(v.version_index) || 0), 0);
          const diff = await opencde.sidesDiff(s.connector, documentId, c.commit, latest);
          if (!diff) throw new Error(t('compare.server.nodiff'));
          shell.log(t('cde.send.conflict.compared', { latest: String(latest) }), 'info');
          if (ctx.store && ctx.store.set && shell.activate) D.require('data/open-in').open({ store: ctx.store, shell }, d.id, { openModelCompare: { datasetId: d.id, conflict: { commit: c.commit, latest, expiresAt: c.expiresAt, diff, clashes: c.details } } });
        } catch (err) {
          if (err && err.status === 404) c.gone = true; else fail(err);
        }
        s.busy = ''; render();
      }
      function destroy() { progressEl = null; mergingEl = null; comparingEl = null; }

      return { el, start, send, propose, compareBranch, approveOnServer: flow.approve, resolveConflicts: flow.resolve, render, destroy, state: s };
    }

    /** Loads what the panel needs and the start does without: the group 'cde' with the OpenCDE family. Call it before create. */
    const load = () => D.ensure(['cde']);

    return { create, fileOf, toOf, remember, wordsWith, askedPopup, pageProject, landedElsewhere, planTopicFor, load, mergeView, confirmLoss, settleRooms, roomsFirst, setPopup: (fn, redirect) => { popup = fn; redirectOverride = redirect || null; } };
  });
})();
