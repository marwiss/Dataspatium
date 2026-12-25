// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a row of a climate table is made for, so that a material gets a likely row proposed and not only one whose name has the same
 * word (P-2214): "Betong" in a wall is no prefabricated wall element, and "Tegel" is a roof tile in a roof and nowhere else. A row's
 * Danish name says that it is an element, a tile, a floor, a pipe, a finish and so on (`TRAITS`); such a row is proposed only where
 * the material's own name asks for it (`words`) or the elements it is used in are such (`uses`, by their class and where the layer
 * lies). It is still a proposal, and every row that can be counted is there to choose. No DOM, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-traits', [], () => {
    /**
     * @typedef {{id: string, re: RegExp, words: RegExp, uses?: string[], whole?: boolean}} Trait `re` the row's name, `words` the
     * material's, in the app's languages; `whole` a product that is the element itself, so that its class alone proposes it
     */
    const TRAITS = /** @type {Trait[]} */ ([
      { id: 'element', re: /vægelement|huldæk|ribbedæk|sandwichelement/i, words: /element|prefab|förtillverk|hålbjälk|håldäck|huldæk|hulldekke|hollow|sandwich|\bhdf\b/i },
      { id: 'block', re: /letbeton|porebeton|letklinker|slaggebeton|betonmursten/i, words: /lätt|lett?betong|letbeton|gasbeton|por(e|en)beton|block|blokk|leca|siporex|ytong|lightweight|aerated|klinker/i },
      { id: 'joint', re: /fugebeton|fuge(masse|skum|mørtel)|flisefuge/i, words: /fog|fuge|joint|sealant/i },
      { id: 'roof', re: /tagsten|tagpap|undertag|tagmembran|tagfolie|dachbahn|stråtag|fladt tag|glastag|ovenlys|grønt tag|bølgeplade/i, words: /(?<!\p{L})tak(?!t)|yttertak|(?<!\p{L})tag(?!e)|roof|katto|(?<!\p{L})þak/iu, uses: ['roof'] },
      { id: 'floor', re: /gulv|parket|linoleum|vinyl|tæppeflise|trinlyd|epoxy gulv/i, words: /golv|gulv|floor|parkett?|matta|lattia|gólf|linoleum|vinyl|stegljud|trinlyd/i, uses: ['floor'] },
      { id: 'baseslab', re: /terrændæk/i, words: /platta på mark|markskiva|terrændæk|ground/i, uses: ['baseslab'] },
      { id: 'ceiling', re: /akustik|loftspanel/i, words: /akusti|acoustic|undertak|innertak|ceiling|loft(?!s?bjælke)|himling/i, uses: ['ceiling'] },
      { id: 'facade', re: /fa[cç]ade|udv\.|vindspærre|udendørs/i, words: /fasad|fa[cç]ade|julkisivu|utvänd|utvendig|udvendig|exterior|external|vind(skydd|spær|sperr)|utegips|weather|cladding/i, uses: ['outside', 'cladding'] },
      { id: 'wet', re: /vådrum/i, words: /våt|våd|wet|bad(?!e)|bath|märkä/i },
      { id: 'fire', re: /gipsplade, brand|brandhæmmende/i, words: /brand|brann|fire|palo/i },
      { id: 'technical', re: /teknisk|rørisolering|pipe insulation/i, words: /tekni|rör|rør|pipe|putki/i, uses: ['pipe'] },
      { id: 'pipe', re: /(?<!\p{L})rør|\p{L}rør(?!\p{L})|rørgods|kanaler|brønd|tagrende/iu, words: /rör|rør|pipe|kanal|duct|hängränna|tagrende|gutter|brunn|brønd|putki/i, uses: ['pipe'] },
      { id: 'door', re: /^dør/i, words: /dörr|dør|door|ovi/i, uses: ['door'], whole: true },
      { id: 'window', re: /vindue(?!s)/i, words: /fönster|vindu|window|ikkuna|gluggi/i, uses: ['window'], whole: true },
      { id: 'curtain', re: /curtain wall facade|glasvægge/i, words: /glasparti|glasvägg|glasvæg|glassvegg|curtain|glazed/i, uses: ['curtain'], whole: true },
      { id: 'windowpart', re: /vindues(ramme|karm|profil|beslag|håndtag)|curtain wall profil|tætning/i, words: /karm|båge|ramme|profil|beslag|frame|tätning|tætning|seal/i },
      { id: 'pane', re: /^rude|^glas \d/i, words: /glas|rude|pane|lasi|gler/i },
      { id: 'stair', re: /trappe(?!r)/i, words: /trapp|stair|portaa/i, uses: ['stair'], whole: true },
      { id: 'machine', re: /varmepumpe|kedel|fyr(?=\s?\d|,| <)|ventilator|ventilations\s?a|pumpe|aggregat|tank|elevator|rulletrappe|beslag|radiator|kølemiddel|fjernvarme|gulvvarme|solvarme|solcelle|aircondition|vandvarmer|batteri|skorsten|skortsten/i, words: /pump|panna|kedel|fläkt|ventilator|aggregat|tank|hiss|elevator|rulltrapp|beslag|radiator|fjärrvärme|fjernvarme|golvvärme|gulvvarme|solcell|solvärme|batteri|skorsten|boiler|lift|chimney/i },
      { id: 'coating', re: /^overflade|maling|(?<!\p{L})lak(?!\p{L})|grunder|primer|coating|lim(?!træ)(?!\p{L})|klæber|membran(?=\s*$)/iu, words: /färg|målning|maling|maal|lack|lasyr|grund(?!m)|primer|paint|coat|(?<!\p{L})lim(?!t)|adhesive|membran|tätskikt/iu },
      { id: 'loose', re: /granulat|nødder|løsuld|skærver|singels|grus|(?<!\p{L})sand(?!\p{L})|pulver|perlite/iu, words: /lös|løs|loose|granul|kross|makadam|grus|gravel|singel|sand|pulver|powder|fyll|perlit/i },
      { id: 'rebar', re: /armeringsstål/i, words: /armer|reinforc|raudoit|(?<!\p{L})bend/iu },
      { id: 'ground', re: /belægningssten|asfalt/i, words: /asfalt|asphalt|marksten|markplatt|belægning|beläggning|paving|kantsten/i },
      { id: 'clt', re: /krydslamineret/i, words: /korslim|krysslim|krydslam|(?<!\p{L})kl-?\s?trä|(?<!\p{L})clt(?!\p{L})|massivträ|massivtre/iu },
      { id: 'glulam', re: /limtræ/i, words: /limträ|limtre|limtræ|glulam|glued|liimapuu/i },
      { id: 'lvl', re: /kertotræ|lvl/i, words: /kerto|(?<!\p{L})lvl(?!\p{L})|fanerträ/iu },
      { id: 'fibre', re: /træfiber|træbeton/i, words: /fib(er|re)|träull|træuld/i },
      { id: 'bound', re: /cementbundet|melamin/i, words: /cement|melamin/i },
      { id: 'masonry', re: /murbatts/i, words: /murskiva|murbatt/i },
    ]);
    const BY = new Map(TRAITS.map((x) => [x.id, x]));
    /** What a row's name says that it is made for. @param {string} name @returns {string[]} */
    const of = (name) => TRAITS.filter((x) => x.re.test(String(name || ''))).map((x) => x.id);
    /**
     * How a row's traits go with a material: null when one of them is neither asked for by its name nor what its elements are, else
     * points to add to the name's. @param {string[]} traits of @param {string} name the material's @param {{n: number, of: Record<string, number>}|null} [uses] how many of its posts are of each use
     * @returns {{points: number, whole: boolean}|null} `whole` where the element's class alone is reason enough
     */
    function fit(traits, name, uses = null) {
      let points = 0; let whole = false;
      for (const id of traits) {
        const x = BY.get(id); if (!x) continue;
        const share = uses && uses.n ? Math.min(1, Math.max(0, ...(x.uses || []).map((u) => uses.of[u] || 0)) / uses.n) : 0;
        if (share > 0) { points += 6 * share - 3; if (x.whole && share > 0.5) whole = true; } else if (!x.words.test(String(name || ''))) return null;
      }
      return { points, whole };
    }
    /**
     * What an element is, for the traits: the words of `uses`. @param {string} cls its class in capitals @param {string|null} predefined
     * @param {'outside'|'room'|null} [side] what the layer faces, where it lies outermost
     */
    function usesOf(cls, predefined, side = null) {
      const kind = predefined ? String(predefined).toUpperCase() : ''; const out = [];
      if (cls === 'IFCROOF' || kind === 'ROOF' || kind === 'ROOFING') out.push('roof');
      else if (cls === 'IFCSLAB') { if (kind === 'BASESLAB') out.push('baseslab'); } else if (cls === 'IFCCOVERING') { if (kind === 'FLOORING') out.push('floor'); if (kind === 'CEILING') out.push('ceiling'); if (kind === 'CLADDING') out.push('cladding'); }
      else if (/^IFC(DOOR|WINDOW)$/.test(cls)) out.push(cls.slice(3).toLowerCase());
      else if (cls === 'IFCCURTAINWALL') out.push('curtain');
      else if (/^IFCSTAIR/.test(cls)) out.push('stair');
      else if (/PIPE|DUCT|FLOWSEGMENT|FLOWFITTING/.test(cls)) out.push('pipe');
      return side === 'outside' ? out.concat('outside') : out;
    }
    /** What a row declared per piece is per instead, by its name: "(komponenter pr. etage)" is one storey's, "(per 1 kW)" one kilowatt's (P-2240). @type {Array<[string, RegExp]>} */
    const PER = [['floor', /(?<!\p{L})(?:pr|per)\.?\s*(?:1\s*)?etage/iu], ['kwh', /(?<!\p{L})(?:(?:pr|per)\.?\s*(?:1\s*)?|\(\s*1\s*)kWh(?!\p{L})/iu], ['kw', /(?<!\p{L})(?:pr|per)\.?\s*(?:1\s*)?kW(?!\p{L})/iu]];
    /** @param {string} name a row's @returns {string} 'floor', 'kw' or 'kwh'; '' for a piece */
    const perOf = (name) => (PER.find(([, re]) => re.test(String(name || ''))) || [''])[0];
    /** The strength class of concrete in a name, "C30/37" or its first part "C30"; '' for none. @param {string} name */
    const gradeOf = (name) => { const m = /(?<![\p{L}\d])C\s?(\d{2,3})(?:\s?\/\s?(\d{2,3}))?(?!\d)/iu.exec(String(name || '')); return m ? 'C' + m[1] + (m[2] ? '/' + m[2] : '') : ''; };
    /** The strength class a property states, where also "30/37" alone is C30/37 (P-2258): the cylinder's strength and then the cube's, which is higher. @param {any} value */
    const statedGrade = (value) => { const m = /^\s*(\d{2,3})\s?\/\s?(\d{2,3})\s*$/.exec(String(value === null || value === undefined ? '' : value)); return m ? (Number(m[2]) > Number(m[1]) ? `C${m[1]}/${m[2]}` : '') : gradeOf(value); };
    return { TRAITS, of, fit, usesOf, perOf, gradeOf, statedGrade };
  });
})();
