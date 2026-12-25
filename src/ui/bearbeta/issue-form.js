// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The form of a new issue (P-435): the title, the description and the fields of review practice (ui/bearbeta/issue-fields), with a
 * template that says what the issue needs and gives the description its headings, one of the app's or the person's own, and for a BCF
 * file the receiver's own lists, read from a BCF file of theirs and kept with the project (data/issue-templates), else for the session. The dialog's button first checks the issue (data/issue-check) and says what is
 * left, so that nothing typed is lost.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/issue-form', ['ui/base', 'ui/basic', 'ui/bearbeta/issue-fields', 'data/issue-check', 'data/issue-templates', 'ui/bearbeta/issue-templates'], (base, basic, issueFields, issueCheck, templates, ownTemplates) => {
    const { h, t, i18n, replace } = base;
    /** The receiver's lists of the session: the file's name, its extensions and the project they were read for ('' without one). */
    let receiver = /** @type {{name: string, ext: any, project: string}|null} */ (null);
    /** The receiver's lists for a project: those of the session, else those kept. @param {string} [project] the IfcProject's GlobalId */
    async function receiverFor(project = '') {
      if (!receiver || receiver.project !== project) { const kept = await templates.receiverOf(project); receiver = kept ? Object.assign({ project }, kept) : null; }
      return receiver;
    }

    /**
     * @param {{ext: any, initial?: any, marked: number, titleHelp?: string, project?: string}} options `ext` a project's lists, or null for a
     *   file; `project` the GlobalId of the model's IfcProject, which the receiver's lists are kept with
     * @returns {{nodes: HTMLElement[], check: () => boolean, values: () => {title: string, description: string, fields: any}, setReceiver: (r: any) => void, ready: Promise<void>, title: any, description: any}}
     */
    function create(options) {
      const title = /** @type {any} */ (h('dm-input', Object.assign({ label: t('issues.new.title'), 'data-issue-file-title': '' }, options.titleHelp ? { help: options.titleHelp } : {})));
      const description = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '5', label: t('common.description') }));
      const host = h('div', { class: 'dm-stack', 'data-issue-fields': '' }); const left = h('div', { role: 'alert', 'data-issue-check': '' }); const lists = h('div', { class: 'dm-stack-xs' });
      let template = /** @type {any} */ (null); let skeleton = ''; let fields = /** @type {any} */ (null);
      const project = String(options.project || ''); let own = /** @type {any[]} */ ([]);
      const held = () => (receiver && receiver.project === project ? receiver : null);
      const ext = () => options.ext || (held() && held().ext) || null;
      /** The fields drawn for the lists and the template that hold now; what was chosen is kept where the list has it. */
      function draw() {
        const had = fields ? Object.fromEntries(Object.entries(fields.inputs).map(([k, el]) => [k, String(el.value || '')]).filter(([, v]) => v)) : {};
        const initial = Object.assign({}, options.initial, template ? { topic_type: template.types, priority: template.priorities } : {}, had);
        // A new template gives its own type; the one before was the template's or the list's first.
        if (template && draw.template !== template.id) initial.topic_type = template.types;
        draw.template = template ? template.id : '';
        fields = issueFields.create(ext(), { required: options.ext ? ['topic_type', 'topic_status'] : [], initial, free: !options.ext });
        replace(host, ...fields.nodes); replace(left);
      }
      draw.template = '';
      const choices = () => [{ value: '', label: t('issues.template.none') }].concat(issueCheck.TEMPLATES.map((x) => ({ value: x.id, label: t('issues.template.' + x.id) })), own.map((x) => ({ value: x.id, label: x.name })));
      const pick = basic.select(t('issues.template'), choices(), '', (id) => {
        template = own.find((x) => x.id === id) || issueCheck.templateOf(id);
        if (!String(description.value || '').trim() || description.value === skeleton) { skeleton = issueCheck.skeletonOf(template); description.value = skeleton; }
        draw();
      }, { 'data-issue-template': '', help: t('issues.template.help') });
      /** The receiver's lists taken in, or let go. @param {{name: string, ext: any}|null} r */
      function setReceiver(r) {
        receiver = r ? { name: r.name, ext: r.ext, project } : null;
        templates.keepReceiver(project, r).catch((err) => D.log('issue-form', err));
        drawLists(); draw();
      }
      /** The person's own templates read again; the one chosen follows what it now says, or is let go. */
      async function readOwn() {
        own = await templates.list();
        const id = template && template.own ? template.id : '';
        pick.options = choices();
        if (id) { template = own.find((x) => x.id === id) || null; pick.value = template ? id : ''; draw(); } else pick.value = template ? template.id : '';
      }
      const ownButton = basic.button({ label: t('issues.own'), icon: 'pencil', size: 'sm', variant: 'ghost', title: t('issues.own.tip'), 'data-issue-own': '', onClick: async () => { await ownTemplates.open(); await readOwn(); } });
      function drawLists(error = '') {
        const input = /** @type {any} */ (h('input', { type: 'file', accept: '.bcf,.bcfzip', hidden: '', 'data-issue-receiver-input': '' }));
        input.addEventListener('change', async () => {
          const file = input.files && input.files[0];
          if (!file) return;
          try {
            const got = await issueCheck.listsOf(new Uint8Array(await file.arrayBuffer()));
            if (got) setReceiver({ name: file.name, ext: got }); else drawLists(t('issues.receiver.empty', { file: file.name }));
          } catch (err) { drawLists(String((err && err.message) || err)); }
        });
        replace(lists, h('div', { class: 'dm-row-wrap' }, input,
          basic.button({ label: t('issues.receiver'), icon: 'list-checks', size: 'sm', title: t('issues.receiver.tip'), 'data-issue-receiver': '', onClick: () => input.click() }),
          held() ? h('span', { class: 'dm-help dm-small', 'data-issue-receiver-name': '', text: held().name }) : null,
          held() ? basic.button({ label: t('issues.receiver.clear'), size: 'sm', variant: 'ghost', title: t('issues.receiver.clear.tip'), onClick: () => setReceiver(null) }) : null),
        error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : null);
      }
      if (!options.ext) drawLists();
      draw();
      const ready = Promise.all([readOwn(), options.ext ? null : receiverFor(project).then((r) => { if (r) { drawLists(); draw(); } })]).then(() => {});
      // A file without the receiver's lists has no list of types to choose from: the template's own word is the type.
      const values = () => ({ title: String(title.value || '').trim(), description: String(description.value || '').trim(),
        fields: Object.assign(!options.ext && template && template.types[0] && !fields.inputs.topic_type ? { topic_type: template.types[0] } : {}, fields.values()) });
      /** Whether the issue may go; what is left is said in the form. */
      function check() {
        const v = values();
        const found = issueCheck.check(Object.assign({ responsible: fields.inputs.responsible ? String(fields.inputs.responsible.value || '') : '', marked: options.marked }, v), { template, ext: ext(), offered: Object.keys(fields.inputs) });
        replace(left, found.length ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-error dm-small', text: t('issues.check.left', { n: i18n.formatNumber(found.length) }) }), h('ul', { class: 'dm-stack-xs' }, found.map((x) => h('li', { class: 'dm-small', 'data-issue-left': x.code, text: issueCheck.wordsOf(x) })))) : null);
        return !found.length;
      }
      // What is left is told anew as the fields are filled in, never kept in red over a field that has its answer (G416).
      for (const el of [title, description, host]) for (const ev of ['input', 'change']) el.addEventListener(ev, () => { if (left.firstChild) check(); });
      return { nodes: [pick, ownButton, options.ext ? null : lists, title, description, host, left].filter(Boolean), check, values, setReceiver, ready, title, description };
    }
    return { create, receiverFor };
  });
})();
