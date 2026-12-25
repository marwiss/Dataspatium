// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which tools go with a question when the provider takes fewer than the app has (B-329; `maxTools` of ai/providers). The loop's own
 * tools, the reading ones and the plainest changes always go; the rest are taken by the subjects the question names, in Swedish or
 * English, then by those of the earlier questions in the conversation ("gör den högre" is about what was asked before, P-2107), and
 * then in the catalogue's order. The questions alone decide, so the same conversation always gets the same tools.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/tool-choice', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    /** The changes most work needs, whatever the question says. */
    const PLAIN = new Set(['manage_changeset', 'create_storeys_and_grid', 'define_type', 'create_wall', 'create_slab', 'create_roof', 'create_opening', 'create_element', 'create_elements', 'create_spaces', 'set_properties', 'set_classification', 'set_material', 'assign', 'edit_element', 'transform_elements', 'delete_elements', 'change_type', 'edit_storey']);
    /** Subjects: the beginnings of words in the question ("*" before one that may also end a compound), and the tools they are about. @type {Array<[string, RegExp]>} */
    const SUBJECTS = [
      ['*vägg wall skiljevägg regel stud framing stomme', /wall|curtain|framing|clip_elements|fill/],
      ['*bjälklag *platta *golv slab floor', /slab|floor|covering/],
      ['*tak roof kupa takkup dormer', /roof|dormer|clip_elements|covering/],
      ['*dörr *fönster door window *öppning *hål opening hole glas', /opening|fill|curtain|dormer/],
      ['*rum room space utrymme zon zone area', /space|spatial|separation|compute_/],
      ['*våning storey story plan1 nivå level', /storey|storeys|stacked|spatial/],
      ['*trappa stair räcke railing balk beam pelare column stomme frame', /create_element|assembly|array|merge|extend/],
      ['grund* *grund footing foundation *påle pile sockel', /footing|terrain/],
      ['*terräng mark ground terrain schakt *grav excavat fyllning grade slänt', /terrain|site/],
      ['tomt fastighet *gräns property parcel plot', /site|property_line/],
      ['*väg road gata street träd tree växt plant vatten water yta', /geographic|alignment|along|site/],
      ['befintlig existing ombyggnad rivning demol riv renover skede phase status byggskede', /existing|phase|status/],
      ['byggnad building hus house kopiera copy *kopia', /building|copy|house/],
      ['*skikt layer lager', /material|layer|constituent|covering/],
      ['beklädnad covering undertak ceiling *kakel tile', /covering/],
      ['material *stål steel trä wood betong concrete', /material|constituent|surface/],
      ['färg color colour textur texture utseende yta surface', /style|texture|layer/],
      ['typ type bibliotek library mall template', /type|library|template|fill/],
      ['egenskap property properties pset värde value uppsättning', /propert|pset|attributes|quantit/],
      ['*mängd quantit *area volym volume längd length', /quantit|compute/],
      ['klassif classif bsab coclass byggdel code kod', /classif|reference_designation/],
      ['klass class ifcklass', /change_class|class/],
      ['beteckning designation märkning *numm number', /designation|attributes/],
      ['dokument document fil länk link', /document|library|reference/],
      ['*ritning drawing revision *tabell', /drawing|revision|symbol/],
      ['symbol', /symbol|drawing/],
      ['mått dimension måttsätt', /dimension/],
      ['*grupp group system zon zone', /group|assign/],
      ['godkän approv krav requirement constraint mål objective', /approval|objective/],
      ['ansvar responsib aktör actor person organisation', /responsible|actor/],
      ['roter rotate vrid spegl mirror flytta move', /rotate|mirror|move|transform|flip/],
      ['rad rader array upprepa repeat serie kopior', /array|copy/],
      ['dela split kapa cut', /split|cut|clip|segment/],
      ['sammanfog merge join slå ihop anslut connect koppla förläng extend', /merge|join|connect|extend|align/],
      ['sammansatt assembl montage del delar part nest', /assembl|nest|aspect/],
      ['*rör pipe kanal duct *kabel cable ventilation vvs el elektr electr installation port fall', /port|segment|fitting|run|append|insert|nest/],
      ['krock clash kollision interfer frihöjd clearance fritt', /interference|clearance/],
      ['armering reinforc rebar bygel stirrup', /reinforcing|stirrup/],
      ['last load bärverk struct stöd support beräkningsmodell analys', /struct|load/],
      ['linje alignment station sträckning räl rail', /alignment|stationing|along/],
      ['tid time *plan schedule aktivitet task uppgift kalender calendar vecka datum date', /schedule|task|calendar/],
      ['kostnad cost pris price budget kalkyl', /cost/],
      ['resurs resource arbetskraft labour labor', /resource/],
      ['livslängd life underhåll maintenance förvalt inventarie asset', /asset|service_life/],
      ['rutnät grid modullinj axel', /grid/],
      ['norr north koordinat coordinat georef läge position enhet unit projekt project', /georef|rebase|north|units|context|site/],
      ['städa tidy rensa purge oanvänd unused reparera repair guid historik history dubblett duplicate', /tidy|purge|repair|guid|representation|extrusion|stacked|remove_/],
      ['ta tabort remove delete radera', /remove|delete|purge/],
      ['flera många all alla many lika', /elements|alike|array/],
      ['utrymning brand fire', /propert|space/],
      ['del part shape form geometri geometry', /aspect|representation|extrusion|repair/],
      ['frigör release', /release/],
      ['post entity attribut attribute step', /attributes|entity/],
      ['referens reference refer', /reference/],
    ];
    const rules = SUBJECTS.map(([words, about]) => ({ about, stems: words.split(' ').filter((w) => w !== '').map((w) => ({ any: w.startsWith('*'), stem: w.replace(/\*/g, '') })) }));
    /** @param {string} text */
    const wordsOf = (text) => String(text || '').toLowerCase().match(/[\p{L}\d_]+/gu) || [];
    const WRITES = new Set(catalogue.TOOLS.map((/** @type {any} */ x) => x.name));

    /** How well a changing tool fits a question's words: its own name in the question first, then each subject it belongs to. @param {string} name @param {string[]} words */
    function fit(name, words) {
      if (words.includes(name)) return 1000;
      return rules.reduce((sum, r) => sum + (r.about.test(name) && r.stems.some((s) => words.some((w) => (s.any ? w.includes(s.stem) : w.startsWith(s.stem)))) ? 1 : 0), 0);
    }
    /**
     * The tools for one question, in the order they were offered, and the names of those left out; everything when there is no limit
     * or room for all. @param {any[]} tools @param {{max: number, question: string, earlier?: string[], first?: string[]}} how earlier: the questions before it; first: the loop's own tools
     * @returns {{tools: any[], left: string[]}}
     */
    function choose(tools, how) {
      if (!how.max || tools.length <= how.max) return { tools, left: [] };
      const words = wordsOf(how.question); const before = wordsOf((how.earlier || []).join(' ')); const first = new Set(how.first || []);
      const rank = (/** @type {string} */ name) => (first.has(name) ? 4e6 : !WRITES.has(name) ? 3e6 : PLAIN.has(name) ? 2e6 : fit(name, words) * 1000 + Math.min(999, fit(name, before)));
      const order = tools.map((tool, i) => ({ i, rank: rank(tool.name) })).sort((a, b) => b.rank - a.rank || a.i - b.i);
      const kept = new Set(order.slice(0, how.max).map((x) => x.i));
      return { tools: tools.filter((_, i) => kept.has(i)), left: tools.filter((_, i) => !kept.has(i)).map((tool) => tool.name) };
    }
    /** What the AI is told of the tools left out, so that it says so instead of doing the thing another way. @param {string[]} left */
    const note = (left) => (left.length ? ` The provider takes fewer tools than the app has, so these are not here: ${left.join(', ')}. When the request needs one of them, say so and ask the person to name the thing in a question of its own; never make do with another tool.` : '');
    return { choose, note, fit, wordsOf, PLAIN };
  });
})();
