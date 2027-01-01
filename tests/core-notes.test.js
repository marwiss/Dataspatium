// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core's notes in the app's language (ai/core-words, noteOf): notes as the core writes them, with what it puts together inside
 * them, say the same in Swedish and English with nothing of the core's own wording left. That the list has every note the pinned
 * core can give is held by tools/check_core_notes.py.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const words = D.require('ai/core-words');
  const { t, formatNumber } = D.require('ui/i18n');
  const DIFFERS = () => t('model.types.differs.shape') + ', ' + t('model.types.differs.parts');
  /** @type {Array<[string, string, Record<string, any>]>} a note of the core's, its key and the values it is said with */
  const NOTES = [
    ["the Plan drawing of #12 'D1' has an arc over what would grow, so it was taken off with the old size; create_plan_symbols draws a plan symbol", 'drawn.plan', { id: 'Plan', element: "#12 'D1'" }],
    ["IfcWindowType 'Fast' has 2 more of its own size, which stay as they are: #12 'F1' has got a type of its own, 'Fast 1000 x 1500'", 'drawn.type', { type: 'Fast', n: '2', element: "#12 'F1'", name: 'Fast 1000 x 1500' }],
    ["#12 'F1' has the new size, but these values that another program wrote still say the old one: Mått.Höjd; set_properties or set_quantities changes them", 'drawn.values', { element: "#12 'F1'", what: 'Mått.Höjd' }],
    ["type Fast gives no lining depth (IfcDoorLiningProperties or IfcWindowLiningProperties), so its shape says where it stands: flush with the wall's face", 'drawn.stands.depth.flush', { type: 'Fast' }],
    ["type Fast has its shape beside its lining, outside the wall, so its shape says where it stands: in the middle of the wall, which it is deeper than", 'drawn.stands.beside.middle', { type: 'Fast' }],
    ["the material of type D 9x21 does not say what its leaf 1, leaf 2 and glass are of, so those parts have none", 'fillparts.bare', { type: 'D 9x21', fillparts: () => ['leaf', 'leaf'].map((x, i) => t('core.fillpart.' + x) + ' ' + (i + 1)).join(', ') + ` ${t('core.and')} ` + t('core.fillpart.glass') }],
    ["the shape aspects 'Seat', 'Leg' of type 'B' went with their solids", 'solids.aspects', { names: "'Seat', 'Leg'", type: "'B'" }],
    ['type Skylt A is made of 3 parts, of 3 types', 'typeparts.made', { type: 'Skylt A', n: 3, types: 3 }],
    ['type Knut 1 is made of 2 parts, of 1 types; 2 parts of the same name were numbered', 'typeparts.numbered', { type: 'Knut 1', n: 2, types: 1, same: 2 }],
    ["type 'S' came with its 3 parts and 2 new types of them", 'typelib.came', { type: 'S', n: '3', types: '2' }],
    ["type 'S' is here already and is used as it is; the library's is otherwise in its shape, parts (update_type takes it)", 'typelib.reused', { type: 'S', differs: DIFFERS }],
    ["the library counts in other units, so the properties of type 'S' here and there were not compared", 'typelib.units', { type: 'S' }],
    ["type 'S' has the library's form now, and the 4 of its elements that are drawn by it follow", 'typelib.form', { type: 'S', n: '4' }],
    ["2 elements of type 'S' have a shape of their own, and keep it: #12 'V1'", 'typelib.own', { n: '2', type: 'S', elements: "#12 'V1'" }],
    ["type 'S' keeps its Plan PLAN_VIEW, which the library's type has none of", 'typelib.left', { type: 'S', what: 'Plan PLAN_VIEW' }],
    ["type 'S' did not come from this library and stays as it is; the library's is otherwise in its shape, parts", 'typelib.elsewhere', { type: 'S', differs: DIFFERS }],
    ["type 'S', which a part is of, is made as the library's too, in its shape, parts; 4 elements in the model have it", 'typelib.inner', { type: 'S', differs: DIFFERS, n: '4' }],
    ["type 'S' keeps its form: the library's type has none", 'typelib.kept', { type: 'S' }],
    ["the profile of type 'S' is also another type's, so its elements keep the shape they have", 'typelib.profile', { type: 'S' }],
    ["the part 'Lampa' has properties or a material of its own in the library's type, beside those of its type; they are left out", 'typelib.part.own', { part: 'Lampa' }],
    ["IFC2X3 has no place for the terms of library 'Lib' (IfcLibraryInformation.Description), so they are left out: CC BY 4.0", 'typelib.terms', { library: 'Lib', text: 'CC BY 4.0' }],
    ["the parts of type 'S' are made as the library's are: 1 parts moved, 2 parts added; 3 of its 4 occurrences follow", 'typelib.parts', { type: 'S', n: '3', of: '4' }],
    ["the cost item 'Målning' counts #12 'V1' by the parts that make it up, so that nothing is counted twice", 'cost.parts', { name: 'Målning', elements: "#12 'V1'" }],
    ["the cost item 'Målning' counts #12 'V1' and not the parts of it that are there, since not all that make it up are", 'cost.whole', { name: 'Målning', elements: "#12 'V1'" }],
    ["the volume of #12 'V1' or of its parts is not known, so its parts were taken to be all of it in the cost item 'Målning'", 'cost.unsure', { elements: "#12 'V1'", name: 'Målning' }],
    ["the cost item 'Målning' is counted without what was deleted", 'cost.deleted', { name: 'Målning' }],
    ["the cost item 'Målning' is counted without what was deleted, and has no quantity left", 'cost.deleted.none', { name: 'Målning' }],
    ["the cost item 'Målning' counts #12 'V1' by quantities of the old shape (Area): measure them anew", 'cost.shape', { name: 'Målning', elements: "#12 'V1'", what: 'Area' }],
    ["the cost item 'Målning' no longer counts #12 'V1', whose quantity was of its old shape: give it another", 'cost.shape.gone', { name: 'Målning', element: "#12 'V1'" }],
    ["the objective 'Ljud' has different intents for different objects; the first is told: 'Mängder', 'Drift'", 'objective.intents', { name: 'Ljud', what: "'Mängder', 'Drift'" }],
    ["IFC2X3 has no relationship between an objective and a document, so the standard is told by the objective's source only", 'objective.standard.old', {}],
    ["the document 'STD 1' is in the model already with another name and status, which is kept", 'objective.document.kept', { name: 'STD 1' }],
    ["the objective 'Ljud' refers to 1 more document, which it keeps", 'objective.document.more', { name: 'Ljud', n: '1' }],
    ["the objective 'Ljud' refers to 2 more documents, which it keeps", 'objective.document.more', { name: 'Ljud', n: '2' }],
    ["the objective 'Ljud' refers to 2 documents; the first is told", 'objective.documents', { name: 'Ljud', n: '2' }],
    ["IFC2X3 has no relationship that says that #20 'Stomme' lies within #12 'V1', so the wall's net volume counts the frame too", 'frame.counted', { frame: "#20 'Stomme'", wall: "#12 'V1'" }],
    ["#13 'V1 (2)' is not under the cost item 'Målning', which would count NetSideArea twice; the item stays on the first piece, and assign_cost puts the others under it", 'cost.pieces', { elements: "#13 'V1 (2)'", name: 'Målning', quantity: 'NetSideArea' }],
    ["the volume of #12 'V1' could not be counted: the faces that IfcOpenShell makes of its body do not close", 'volume.open', { element: "#12 'V1'" }],
    ["#9 'Lager' was drawn anew under a surface of 36 m² seen from above", 'layer.drawn', { element: "#9 'Lager'", area: 36 }],
    ["walls #12 'V1' and new-1 'V2' were joined as drawn: their faces do not meet where their ends do", 'joint.faces', { a: "#12 'V1'", b: "new-1 'V2'" }],
    ["the frame follows the body of #12 'V1' as it is joined, from 0.1 to 6.1 m along the wall; its line runs from 0 to 6 m", 'framing.joined', { wall: "#12 'V1'", from: 0.1, to: 6.1 }],
    ["12 parts of #9 'Stomme' are turned to lie as their mirror images would; their own shapes are not mirrored", 'mirror.parts', { n: '12', element: "#9 'Stomme'" }],
    ["the annotation 'Höjder' has 2 points, in site 'Tomt'", 'annotation', { name: 'Höjder', n: '2', place: () => t('core.part.site') + "'Tomt'" }], ["the annotation 'Höjd' has 1 point, in site 'Tomt'", 'annotation', { name: 'Höjd', n: '1', place: () => t('core.part.site') + "'Tomt'" }],
    ["the annotation 'Körspår' has an area of 41.2 m², in site 'Tomt'", 'annotation.area', { name: 'Körspår', area: 41.2, place: () => t('core.part.site') + "'Tomt'" }],
    ["the sharp corner of walls #12 'V1' and #14 'V2' keeps its point: a cut across it would cut the curved wall elsewhere too", 'corner.point', { a: "#12 'V1'", b: "#14 'V2'" }],
    ["the mitred end of wall #12 'V1' moved and is square now; join_walls mitres it with the wall it meets", 'joint.bevel', { wall: "#12 'V1'", what: ['end'] }],
    ["opening #30 'Ö1' would no longer go through #12 'V1', 0.25 m off its axis now that the wall is joined; move it with edit_element (offset, width), or ask the person", 'joint.openings', { element: "#30 'Ö1'", why: ['through', { wall: "#12 'V1'", gap: 0.25 }] }],
    ["the wall finish of #5 'Kök' covers 2 openings whose body is not one upright box", 'cover.finish', { space: "#5 'Kök'", n: '2' }],
    ["the ceiling of #5 'Kök' reaches 2.7 m above its floor, past the slab above at 2.5 m", 'cover.past', { space: "#5 'Kök'", height: 2.7, what: ['above'], at: 2.5 }],
    ["IfcElementAssembly 'Stolpar' has 6 elements now in 2 rows of 3", 'array', { cls: 'IfcElementAssembly', name: 'Stolpar', n: '6', what: ['rows', { m: '2', n: '3' }] }],
    ["storey 'Loft' (2.4 m above) was merged into 'Plan 2' with 3 elements and spaces", 'storey.merged', { name: 'Loft', where: ['level.above', { gap: 2.4 }], to: 'Plan 2', n: '3', what: '' }],
    ["storey 'Plan 1' is at 0.5 m; its placement was at 0 m and its Elevation not given; what it holds went along", 'storey.level', { name: 'Plan 1', value: 0.5, was: '0', what: ['notgiven'], more: ['along'] }],
    ["left as they were: #4 'D1' (it has no shape), #6 'D2' (it does not stand in IfcWall #12 'V1')", 'left.as.were', { why: () => `#4 'D1' ${t('core.part.w.shapeless')}, #6 'D2' ${t('core.part.w.outside', { element: "IfcWall #12 'V1'" })}` }],
    ["the base quantities could not be made: AttributeError: 'NoneType' object has no attribute 'Name'", 'failed', { what: ['f.quantities'], why: 'AttributeError', error: "'NoneType' object has no attribute 'Name'" }],
    ["#12 'V1' has no PredefinedType in IFC2X3, so SOLIDWALL was left out", 'predefined.none', { element: "#12 'V1'", schema: 'IFC2X3', value: 'SOLIDWALL' }],
    ["IfcWindow #7 'F1' left its type 'Karm' and no longer has its sets Pset_WindowCommon", 'type.left', { cls: 'IfcWindow', element: "#7 'F1'", type: 'Karm', what: 'Pset_WindowCommon' }],
    ["IfcDoor #7 'D1' left IfcElementAssembly #9 'Vägg' and is contained in IfcBuildingStorey #3 'Plan 1'", 'left', { element: "IfcDoor #7 'D1'", what: "IfcElementAssembly #9 'Vägg'", more: ['contained', { where: "IfcBuildingStorey #3 'Plan 1'" }] }],
    ["slab Platta på mark falls to 2 drains 0.05 to 0.08 m below its edges, 1.2 % at the least and 2.5 % at the most", 'slab.falls', { name: 'Platta', what: () => `på mark ${t('core.part.falls.range', { n: '2', depth: formatNumber(0.05), to: formatNumber(0.08), low: formatNumber(1.2), high: formatNumber(2.5) })}` }],
    ['remove_psets took Pset_A off 3 objects and types and removed 1 sets that nothing else had', 'sets.off', { what: 'Pset_A', holders: ['objects', { n: '3' }], n: '1' }],
    ["taken out: 4 repeated points, 1 empty representations", 'repaired', { what: () => `${t('core.part.points', { n: '4' })}, ${t('core.part.representations', { n: '1' })}` }],
    ["IfcWall #3 'V': IfcFacetedBrep with 12 corners is now an extrusion of an outline of 6 corners with 1 holes, 3 m deep; volume 1.5 m³ before and 1.5 after; 2 other occurrences of its type follow", 'shape.rebuilt', { cls: 'IfcWall', name: 'V', what: () => `IfcFacetedBrep${t('core.part.extruded', { n: '12', form: t('core.part.outline', { n: '6' }) + t('core.part.holes', { n: '1' }), depth: '3' })}`, was: 1.5, now: 1.5, more: ['occurrences', { n: '2' }] }],
    ['set_quantities wrote Areor (SS 21054:2020) on 3 objects', 'quantities.set', { name: 'Areor', method: 'SS 21054:2020', n: '3' }],
    ["IfcColumn #47 'Pelare nedre' now stands 6 m high for the 2 elements merged; deleted: #55 'Pelare övre' (3abc); it is referenced in 'Plan 2'", 'stacked', { element: "IfcColumn #47 'Pelare nedre'", height: '6', n: '2', what: "#55 'Pelare övre' (3abc)", more: ['referenced', { what: "'Plan 2'" }] }],
    ["slab #3 'B' was split: it keeps 7.75 m² and the new slab new-1 has 7.13 m²", 'split', { slab: "#3 'B'", kept: 7.75, area: 7.13 }],
    ["IfcWall #12 'V1' is already referenced in IfcBuildingStorey #3 'Plan 2'", 'further.same', { element: "IfcWall #12 'V1'", storey: "IfcBuildingStorey #3 'Plan 2'" }],
    ["#30 'Igensättning' has LoadBearing true from its type; give load_bearing if that does not go for it", 'piece.bears', { piece: "#30 'Igensättning'", bears: () => t('rebuild.bears.yes') }],
    ["the piece of wall #30 'Igensättning' keeps its shape: its opening or its wall can no longer be read", 'piece.shape', { piece: "#30 'Igensättning'" }],
    ["opening #21 'Hål' had no status and got DEMOLISH, since the piece of wall in it is NEW", 'piece.hole', { opening: "#21 'Hål'", stands: () => t('model.edit.props.status.DEMOLISH') }],
    ["opening #21 'Hål' keeps its status EXISTING, while a piece of wall that is NEW goes with an opening that is DEMOLISH; change it with set_status if the piece is right", 'piece.hole.keeps', { opening: "#21 'Hål'", stands: () => t('model.edit.props.status.EXISTING'), stood: () => t('model.edit.props.status.DEMOLISH') }],
    ['no GlobalId was changed: the elements have their earlier ones already', 'guid.same', {}],
  ];
  const part = (value) => (typeof value === 'function' ? value() : Array.isArray(value) ? t('core.part.' + value[0], said(value[1] || {})) : typeof value === 'number' ? formatNumber(value, { maximumFractionDigits: 4 }) : value);
  const said = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, part(v)]));

  test('core notes: a note of the core\'s and what it puts together inside it are said in the app\'s language', (assert) => {
    for (const [text, key, values] of NOTES) {
      const got = words.noteOf(text);
      assert.equal(got, t('core.note.' + key, said(values)), key);
      assert.ok(!/\{\w+[|}]|core\.(note|part)/.test(got), 'every value is given: ' + got);
    }
  });
  test('core notes: what Beklädnad and Plansymboler are refused for is said in the app\'s language (G434, G446)', (assert) => {
    for (const [text, key, element] of [["IfcSlab #9 'B' is not a space: FLOORING and CEILING cover spaces (IfcSpace), CLADDING covers walls and the walls of a space", 'cover.space', "IfcSlab #9 'B'"],
      ["IfcBeam #1228 'Balk' is no door, window or type of them", 'symbols.not', "IfcBeam #1228 'Balk'"], ['the model has no doors or windows', 'symbols.none', '']]) assert.equal(words.wordsOf(text), t('core.err.' + key, { element }), key);
  });
  test('core notes: two notes in one are both said, a grid\'s axes are counted, and what is unknown stands as it was', (assert) => {
    const two = words.noteOf("the wall finish of #5 'Kök' covers 1 opening whose body is not one upright box; #12 'V1' is cut under a roof, which the wall finish of #5 'Kök' does not follow: give top where they are lower than the room");
    assert.equal(two, `${t('core.note.cover.finish', { space: "#5 'Kök'", n: '1' })} ${t('core.note.cover.finish.roof', { space: "#5 'Kök'", elements: "#12 'V1'" })}`);
    const grid = words.noteOf("grid 'G': 2 moved, 1 added; it has 4 U axes (A to D) and 1 V axis (1)");
    assert.ok(grid.includes('(A–D)') && !/; it has|A to D/.test(grid), grid);
    assert.equal(words.noteOf('something the core has never said; not even this'), 'something the core has never said; not even this');
  });

  /** What the steps share says is wrong: found by name, fields, classes and kinds (G544). @type {Array<[string, string, Record<string, any>]>} */
  const SHARED = [
    ["no spatial element named 'Plan 9'; they are 'Tomt' (IfcSite), 'Plan 1' (IfcBuildingStorey), and the project is null or \"project\"", 'spatial.none', { name: 'Plan 9', list: "'Tomt' (IfcSite), 'Plan 1' (IfcBuildingStorey)" }],
    ["IfcBuildingStorey #13, IfcBuildingStorey #14 are all named 'Plan 1'; give the parent by its GlobalId (a, b), or a storey as building/storey", 'spatial.many', { places: 'IfcBuildingStorey #13, IfcBuildingStorey #14', name: 'Plan 1' }],
    ['parent must name the project or a spatial element (a site, a building, a storey, a space ...), not IfcWall #12', 'spatial.not', {}],
    ["type: no IfcWallType named 'V9'; the model has 'V1', 'V2'", 'named.none', { cls: 'IfcWallType', name: 'V9', list: "'V1', 'V2'" }],
    ['width must be a number (metres)', 'field.number', { field: 'width' }], ['height must be greater than zero', 'field.positive', { field: 'height' }], ['name is at most 255 characters', 'field.long', { field: 'name', n: '255' }],
    ['an outline needs at least three different corners', 'outline.corners', {}], ['IfcElement is abstract in IFC4; use one of IfcWall, IfcSlab', 'class.abstract', { cls: 'IfcElement', schema: 'IFC4', list: 'IfcWall, IfcSlab' }],
    ['IfcRoad is not an entity of IFC4', 'class.unknown', { cls: 'IfcRoad', schema: 'IFC4' }], ['the placement of IfcSlab #20 cannot be followed; place it with an IfcLocalPlacement', 'placement.unread', { element: 'IfcSlab #20' }],
    ["axes: grid 'R1' has no axis tagged 'Q'; its axes are A, B", 'axis.none', { grid: 'R1', name: 'Q', list: 'A, B' }], ['an element is named twice in ids', 'ids.twice', {}],
  ];
  test('core errors: what every step shares is said in the app\'s language, also from the preview\'s traceback (G544)', async (assert) => {
    for (const [said, key, values] of SHARED) assert.equal(words.wordsOf(said), t('core.err.' + key, values), said);
    assert.equal(words.refusalOf(`Traceback (most recent call last):\nifc_model_ops.DataspatiumError: step 2 (create_spatial): ${SHARED[0][0]}`), t('core.err.spatial.none', SHARED[0][2]));
    return 'ok';
  });
})();
