// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The register of the checks in Kontrollera and the analyses in Analysera that a command can run (B-402, F819 a): `run_check` and
 * `run_analysis` run them, and each is also a command by its address, `check.<name>` or `analysis.<name>`. A post says the kinds of
 * dataset it is `for`, what it `needs` (net, file, python), the app's own functions it stands for (`covers`, see tools/check_ways.py),
 * a summary in Swedish and English, its arguments as JSON Schema with their Swedish words (`arguments_sv`), and an example. An
 * argument is never called as one of the commands' own (OWN), since an address takes them side by side. data/check-runs and
 * data/analysis-runs have what each does. tools/commands.py and tools/check_ways.py read the JSON between the two marker lines.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/check-register', [], () => {
    /** @type {any} */
    const REGISTER =
// register:begin
{
  "form": "dataspatium-checks/1",
  "entries": [
    {
      "address": "check.health",
      "for": ["model"],
      "needs": [],
      "covers": ["check:health"],
      "summary": {"sv": "Prövar om modellens fil är hel: GlobalId, struktur, enheter, form och koppling till våningar (Modellhälsa).", "en": "Tries whether the model's file is whole: GlobalIds, structure, units, shapes and storeys (Model health)."},
      "description": "Tried against the IFC schema it is not: that is validation.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.design",
      "for": ["model"],
      "needs": [],
      "covers": ["check:design"],
      "summary": {"sv": "Prövar utformningen: vägar till rummen, dörrar, trappor, räcken, fall och fri höjd (Designkontroller).", "en": "Tries the design: ways to the rooms, doors, stairs, guards, falls and headroom (Design checks)."},
      "description": "Limits left out are the workspace's own; one it has none of leaves its check untried. Metres.",
      "parameters": {"type": "object", "properties": {"fall": {"type": ["number", "null"], "minimum": 0.2, "maximum": 5, "description": "the height to fall from which a guard is asked for (m)"}, "guard": {"type": ["number", "null"], "minimum": 0.3, "maximum": 2, "description": "the least height of a guard (m)"}, "headroom": {"type": ["number", "null"], "minimum": 0.5, "maximum": 5, "description": "the least free height over a stair (m)"}, "front": {"type": ["number", "null"], "minimum": 0.1, "maximum": 5, "description": "the free depth asked for before a door (m)"}, "buried": {"type": ["number", "null"], "minimum": 0.01, "maximum": 10, "description": "how far a part may go into another before it is said (m)"}, "hang": {"type": ["number", "null"], "minimum": 0.01, "maximum": 10, "description": "how far a part may hang over nothing (m)"}, "toward": {"type": ["number", "null"], "minimum": 0.01, "maximum": 10, "description": "how far apart two parts may stand and still be taken to meet (m)"}, "bearing": {"type": ["number", "null"], "minimum": 0.01, "maximum": 1, "description": "the shortest length a beam's end is to rest on (m)"}}, "required": ["fall", "guard", "headroom", "front", "buried", "hang", "toward", "bearing"], "additionalProperties": false},
      "arguments_sv": {"fall": "fallhöjden från vilken ett räcke krävs (m)", "guard": "räckets minsta höjd (m)", "headroom": "den minsta fria höjden över en trappa (m)", "front": "det fria djup som krävs framför en dörr (m)", "buried": "hur långt en del får gå in i en annan innan det sägs (m)", "hang": "hur långt en del får hänga över ingenting (m)", "toward": "hur långt isär två delar får stå och ändå räknas som möten (m)", "bearing": "den kortaste längd en balks ände ska ligga på (m)"},
      "example": {"fall": 0.5, "guard": 1.1}
    },
    {
      "address": "check.rooms",
      "for": ["model"],
      "needs": [],
      "covers": ["check:rooms"],
      "summary": {"sv": "Prövar rummen: nummer, area, våning och planerad area mot ritad (Rum).", "en": "Tries the rooms: numbers, areas, storeys and planned area against drawn (Rooms)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"differ": {"type": ["number", "null"], "minimum": 0, "maximum": 100, "description": "how much the drawn area may differ from the planned (percent)"}, "least": {"type": ["number", "null"], "minimum": 0, "maximum": 100000, "description": "the least area of a room (m²)"}, "only": {"type": ["string", "null"], "description": "words in the name of the rooms the least area holds for"}}, "required": ["differ", "least", "only"], "additionalProperties": false},
      "arguments_sv": {"differ": "hur mycket den ritade arean får skilja sig från den planerade (procent)", "least": "rummets minsta area (m²)", "only": "ord i namnet på de rum som den minsta arean gäller"},
      "example": {"least": 7, "only": "sovrum"}
    },
    {
      "address": "check.furniture",
      "for": ["model"],
      "needs": [],
      "covers": ["check:furniture"],
      "summary": {"sv": "Prövar möblerna: fritt framför, passage och dörrar som slår i (Möblering).", "en": "Tries the furniture: free in front, passages and doors that hit it (Furniture)."},
      "description": "The person's own rules for kinds of furniture hold too.",
      "parameters": {"type": "object", "properties": {"front": {"type": ["number", "null"], "minimum": 0.2, "maximum": 3, "description": "the free depth before a piece (m)"}, "pass": {"type": ["number", "null"], "minimum": 0.2, "maximum": 3, "description": "the least width of a passage (m)"}}, "required": ["front", "pass"], "additionalProperties": false},
      "arguments_sv": {"front": "det fria djupet framför en möbel (m)", "pass": "passagens minsta bredd (m)"},
      "example": {"front": 0.7}
    },
    {
      "address": "check.network",
      "for": ["model"],
      "needs": [],
      "covers": ["check:network"],
      "summary": {"sv": "Prövar installationernas nät: lösa ändar, mått, system och fall (Installationernas nät).", "en": "Tries the networks of pipes, ducts and cables: loose ends, sizes, systems and falls (Networks)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"fall": {"type": ["number", "null"], "minimum": 0, "maximum": 1000, "description": "the least fall of a waste pipe (mm per m); needs source"}, "source": {"type": ["string", "null"], "description": "where the least fall comes from"}}, "required": ["fall", "source"], "additionalProperties": false},
      "arguments_sv": {"fall": "avloppsrörets minsta fall (mm per m); kräver source", "source": "varifrån det minsta fallet kommer"},
      "example": {"fall": 10, "source": "Projektets krav"}
    },
    {
      "address": "check.import",
      "for": ["model"],
      "needs": [],
      "covers": ["check:import"],
      "summary": {"sv": "Prövar det som brukar gå fel i filen från programmet som skrev den (Efter import).", "en": "Tries what usually goes wrong in a file from the program that wrote it (After import)."},
      "description": "Proposes nothing: the mends stay in the card.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.suspects",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["check:suspects"],
      "summary": {"sv": "Letar delar som kan ha fel klass, efter form och läge (Misstänkt fel klass).", "en": "Looks for parts whose class may be another, by shape and place (Suspected class)."},
      "description": "What it finds is suspected, never a fault.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.logcheck",
      "for": ["model"],
      "needs": [],
      "covers": ["check:logcheck"],
      "summary": {"sv": "Prövar loggboken: händelser, dagar, avfall och återvinning (Loggboken).", "en": "Tries the logbook: events, days, waste and recovery (The logbook)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.road_delivery",
      "for": ["model"],
      "needs": [],
      "covers": ["check:road-delivery"],
      "summary": {"sv": "Prövar en väg- eller järnvägsmodell inför leverans (Leveranskontroll).", "en": "Tries a road or railway model before delivery (Delivery check)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"ids": {"type": ["string", "null"], "description": "an IDS file to try too: a dataset of the kind ids by id or name, or the name of one of the app's"}}, "required": ["ids"], "additionalProperties": false},
      "arguments_sv": {"ids": "en IDS-fil att också pröva: en datamängd av slaget ids med id eller namn, eller namnet på en av appens"},
      "example": {"ids": "Skyltkrav"}
    },
    {
      "address": "check.line_report",
      "for": ["model"],
      "needs": [],
      "covers": ["check:line-report"],
      "summary": {"sv": "Prövar linjernas element: glapp, vinklar, lutning och ritad kurva (Linjerapport).", "en": "Tries the lines' elements: gaps, angles, gradients and the drawn curve (Line report)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"gap": {"type": ["number", "null"], "minimum": 0.001, "description": "the largest gap between two elements (mm)"}, "angle": {"type": ["number", "null"], "minimum": 0.0001, "description": "the largest turn between two elements (gon)"}}, "required": ["gap", "angle"], "additionalProperties": false},
      "arguments_sv": {"gap": "det största glappet mellan två element (mm)", "angle": "den största vinkeln mellan två element (gon)"},
      "example": {"gap": 1}
    },
    {
      "address": "check.road_parts",
      "for": ["model"],
      "needs": [],
      "covers": ["check:road-parts"],
      "summary": {"sv": "Prövar vägdelarnas uppgifter: hastighet, trafik och typ (Vägens delar).", "en": "Tries the facts of the road's parts: speed, traffic and type (The road's parts)."},
      "description": "The rows are every part with its facts.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.line_check",
      "for": ["model"],
      "needs": [],
      "covers": ["check:line-check"],
      "summary": {"sv": "Prövar vägens linjer mot gällande krav för en hastighet (Linjens geometri).", "en": "Tries a road's lines against the requirements in force for a speed (The line's geometry)."},
      "description": "The rows are every measure with what is asked and its requirement.",
      "parameters": {"type": "object", "properties": {"speed": {"type": ["integer", "null"], "enum": [30, 40, 50, 60, 70, 80, 90, 100, 110, 120], "description": "the reference speed (km/h); left out, the one the model says"}, "line": {"type": ["string", "null"], "description": "a line by its name or GlobalId; left out, all of them"}, "work": {"type": ["string", "null"], "enum": ["new", "rebuilt"], "description": "a new road or one rebuilt"}, "tilted": {"type": ["boolean", "null"], "description": "the road has crossfall in its curves"}, "long": {"type": ["boolean", "null"], "description": "the vertical curves are long"}, "lit": {"type": ["boolean", "null"], "description": "the road is lit"}, "bus": {"type": ["boolean", "null"], "description": "buses are to run on it"}}, "required": ["speed", "line", "work", "tilted", "long", "lit", "bus"], "additionalProperties": false},
      "arguments_sv": {"speed": "referenshastigheten (km/h); utelämnad den som modellen säger", "line": "en linje med namn eller GlobalId; utelämnad alla", "work": "ny väg eller ombyggnad", "tilted": "vägen har skevning i kurvorna", "long": "vertikalkurvorna är långa", "lit": "vägen är belyst", "bus": "bussar ska köra på den"},
      "example": {"speed": 80, "work": "new"}
    },
    {
      "address": "check.cant",
      "for": ["model"],
      "needs": [],
      "covers": ["check:cant"],
      "summary": {"sv": "Prövar spårets linjer: rälsförhöjning, brist, ramper och lutning (Rälsförhöjning).", "en": "Tries a track's lines: cant, deficiency, ramps and gradients (Cant)."},
      "description": "The rows are every measure with what is asked and its requirement.",
      "parameters": {"type": "object", "properties": {"speed": {"type": "number", "minimum": 1, "description": "the speed (km/h)"}, "category": {"type": ["integer", "null"], "minimum": 1, "maximum": 10, "description": "the train category"}, "line": {"type": ["string", "null"], "description": "a line by its name or GlobalId; left out, all of them"}, "track": {"type": ["string", "null"], "enum": ["main", "other", "side"], "description": "the kind of track"}, "traffic": {"type": ["string", "null"], "enum": ["freight", "passenger", "parking"], "description": "the traffic"}, "work": {"type": ["string", "null"], "enum": ["new", "old"], "description": "a new track or an old one"}, "spike": {"type": ["boolean", "null"], "description": "the rails are fastened with spikes"}}, "required": ["speed", "category", "line", "track", "traffic", "work", "spike"], "additionalProperties": false},
      "arguments_sv": {"speed": "hastigheten (km/h)", "category": "tågkategorin", "line": "en linje med namn eller GlobalId; utelämnad alla", "track": "spårets slag", "traffic": "trafiken", "work": "nytt spår eller befintligt", "spike": "rälsen är fäst med spik"},
      "example": {"speed": 160, "track": "main"}
    },
    {
      "address": "check.buried",
      "for": ["model"],
      "needs": [],
      "covers": ["check:buried"],
      "summary": {"sv": "Prövar ledningar i mark: täckning, avstånd, korsningar och vinklar i brunnar (Ledningar i mark).", "en": "Tries pipes and cables in the ground: cover, distances, crossings and turns in chambers (Buried pipes)."},
      "description": "A limit left out leaves its check untried. The rows are every pipe.",
      "parameters": {"type": "object", "properties": {"pipe": {"type": ["number", "null"], "minimum": 0, "maximum": 1000, "description": "the least cover over a pipe (m)"}, "cable": {"type": ["number", "null"], "minimum": 0, "maximum": 1000, "description": "the least cover over a cable (m)"}, "along": {"type": ["number", "null"], "minimum": 0, "maximum": 1000, "description": "the least distance between two side by side (m)"}, "cross": {"type": ["number", "null"], "minimum": 0, "maximum": 1000, "description": "the least distance where two cross (m)"}, "turn": {"type": ["number", "null"], "minimum": 0, "maximum": 180, "description": "the largest turn in a chamber (degrees)"}, "source": {"type": ["string", "null"], "description": "where the limits come from"}, "ground": {"type": ["string", "null"], "description": "a model whose terrain is the ground, by id or name; left out, the model's own"}}, "required": ["pipe", "cable", "along", "cross", "turn", "source", "ground"], "additionalProperties": false},
      "arguments_sv": {"pipe": "den minsta täckningen över ett rör (m)", "cable": "den minsta täckningen över en kabel (m)", "along": "det minsta avståndet mellan två som ligger längs varandra (m)", "cross": "det minsta avståndet där två korsar varandra (m)", "turn": "den största vinkeln i en brunn (grader)", "source": "varifrån gränserna kommer", "ground": "en modell vars terräng är marken, med id eller namn; utelämnad modellens egen"},
      "example": {"pipe": 1.2, "source": "Projektets krav"}
    },
    {
      "address": "check.terrain",
      "for": ["model"],
      "needs": [],
      "covers": ["check:terrain"],
      "summary": {"sv": "Prövar terrängens yta: spikar, hål, dubbla trianglar och överlapp (Terrängmodell).", "en": "Tries the terrain's surface: spikes, holes, double triangles and overlaps (Terrain model)."},
      "description": "The rows are every finding kept, with its place.",
      "parameters": {"type": "object", "properties": {"spike": {"type": ["number", "null"], "minimum": 0.01, "maximum": 100, "description": "how far a corner may stand from its neighbours (m)"}}, "required": ["spike"], "additionalProperties": false},
      "arguments_sv": {"spike": "hur långt ett hörn får stå från sina grannar (m)"},
      "example": {"spike": 1}
    },
    {
      "address": "check.cloud",
      "for": ["model"],
      "needs": [],
      "covers": ["check:cloud"],
      "summary": {"sv": "Jämför byggdelarna med ett punktmoln (Punktmoln mot modell).", "en": "Holds the elements against a point cloud (Point cloud against model)."},
      "description": "The rows are every element with its deviation. An element without points is said so, never as built.",
      "parameters": {"type": "object", "properties": {"cloud": {"type": "string", "description": "the point cloud, a dataset by id or name"}, "ok": {"type": ["number", "null"], "minimum": 1, "maximum": 1000, "description": "the deviation that is accepted (mm)"}, "warn": {"type": ["number", "null"], "minimum": 1, "maximum": 1000, "description": "the deviation from which an element is out (mm)"}, "reach": {"type": ["number", "null"], "minimum": 1, "maximum": 1000, "description": "how far from an element a point counts (mm)"}}, "required": ["cloud", "ok", "warn", "reach"], "additionalProperties": false},
      "arguments_sv": {"cloud": "punktmolnet, en datamängd med id eller namn", "ok": "avvikelsen som godtas (mm)", "warn": "avvikelsen från vilken en del ligger fel (mm)", "reach": "hur långt från en del en punkt räknas (mm)"},
      "example": {"cloud": "Skanning", "ok": 20}
    },
    {
      "address": "check.clearance",
      "for": ["model"],
      "needs": [],
      "covers": ["check:clearance"],
      "summary": {"sv": "Prövar fri höjd längs en linje (Fri höjd).", "en": "Tries the clearance along a line (Clearance)."},
      "description": "The rows are every part over or beside the road.",
      "parameters": {"type": "object", "properties": {"line": {"type": ["string", "null"], "description": "the line by its name or GlobalId; left out, the first"}, "kind": {"type": ["string", "null"], "enum": ["auto", "bridge", "light", "gantry", "tunnel", "wire", "phase", "crossing", "riding", "walking", "walksign", "own"], "description": "what the height is asked of; auto takes it from each part, own is need"}, "need": {"type": ["number", "null"], "minimum": 0.5, "maximum": 30, "description": "the height asked for with kind own (m)"}, "left": {"type": ["number", "null"], "minimum": 0, "maximum": 60, "description": "the carriageway's width to the left of the line (m)"}, "right": {"type": ["number", "null"], "minimum": 0, "maximum": 60, "description": "the carriageway's width to the right of the line (m)"}, "beside": {"type": ["number", "null"], "minimum": 1, "maximum": 20, "description": "how far outside the edges is looked at (m)"}, "snow": {"type": ["number", "null"], "minimum": 0, "maximum": 2, "description": "the depth of snow and new paving (m)"}, "fall": {"type": ["number", "null"], "minimum": 0, "maximum": 20, "description": "the crossfall (percent)"}, "way": {"type": ["string", "null"], "enum": ["both", "left", "right"], "description": "the way the road falls: from the middle to both sides, or to one"}}, "required": ["line", "kind", "need", "left", "right", "beside", "snow", "fall", "way"], "additionalProperties": false},
      "arguments_sv": {"line": "linjen med namn eller GlobalId; utelämnad den första", "kind": "vad höjden krävs av; auto tar det ur varje del, own är need", "need": "höjden som krävs med slaget own (m)", "left": "körbanans bredd till vänster om linjen (m)", "right": "körbanans bredd till höger om linjen (m)", "beside": "hur långt utanför kanterna som ses efter (m)", "snow": "snö och ny beläggning (m)", "fall": "tvärfallet (procent)", "way": "vart vägen faller: från mitten åt båda håll, eller åt ett"},
      "example": {"need": 4.7, "kind": "own"}
    },
    {
      "address": "check.sight",
      "for": ["model"],
      "needs": [],
      "covers": ["check:sight"],
      "summary": {"sv": "Prövar sikten längs en linje eller i en korsning (Sikt).", "en": "Tries the sight along a line or at a crossing (Sight)."},
      "description": "The rows are every place looked from.",
      "parameters": {"type": "object", "properties": {"line": {"type": ["string", "null"], "description": "the line by its name or GlobalId; left out, the first"}, "other": {"type": ["string", "null"], "description": "the crossing line by its name or GlobalId, with kind crossing"}, "kind": {"type": ["string", "null"], "enum": ["car", "rebuilt", "target", "bus", "overtake", "crossing", "own"], "description": "the sight asked for: to stop, on a rebuilt road, at a target, for buses, to overtake, at a crossing, or need"}, "speed": {"type": ["number", "null"], "minimum": 30, "maximum": 120, "description": "the speed (km/h)"}, "need": {"type": ["number", "null"], "minimum": 5, "maximum": 2000, "description": "the sight asked for with kind own (m)"}, "eye": {"type": ["number", "null"], "minimum": 0.2, "maximum": 5, "description": "the eye's height (m)"}, "object": {"type": ["number", "null"], "minimum": 0, "maximum": 5, "description": "the height of what is to be seen (m)"}, "left": {"type": ["number", "null"], "minimum": 0, "maximum": 60, "description": "the carriageway's width to the left of the line (m)"}, "right": {"type": ["number", "null"], "minimum": 0, "maximum": 60, "description": "the carriageway's width to the right of the line (m)"}, "back": {"type": ["number", "null"], "minimum": 3, "maximum": 100, "description": "the eye's distance from the road at a crossing (m)"}, "every": {"type": ["number", "null"], "minimum": 1, "maximum": 100, "description": "how far apart the places are (m)"}, "ground": {"type": ["boolean", "null"], "description": "the ground may hide"}, "parts": {"type": ["boolean", "null"], "description": "the elements may hide"}}, "required": ["line", "other", "kind", "speed", "need", "eye", "object", "left", "right", "back", "every", "ground", "parts"], "additionalProperties": false},
      "arguments_sv": {"line": "linjen med namn eller GlobalId; utelämnad den första", "other": "den korsande linjen med namn eller GlobalId, med slaget crossing", "kind": "sikten som krävs: för att stanna, vid ombyggnad, vid målpunkt, för buss, för omkörning, i korsning eller need", "speed": "hastigheten (km/h)", "need": "sikten som krävs med slaget own (m)", "eye": "ögats höjd (m)", "object": "höjden på det som ska synas (m)", "left": "körbanans bredd till vänster om linjen (m)", "right": "körbanans bredd till höger om linjen (m)", "back": "ögats avstånd från vägen i en korsning (m)", "every": "hur långt isär platserna ligger (m)", "ground": "marken får skymma", "parts": "delarna får skymma"},
      "example": {"kind": "car", "speed": 80}
    },
    {
      "address": "check.linedev",
      "for": ["model"],
      "needs": [],
      "covers": ["check:linedev"],
      "summary": {"sv": "Jämför en väg med ett punktmoln, sektion för sektion (Avvikelse längs linjen).", "en": "Holds a road against a point cloud, section by section (Deviation along the line)."},
      "description": "The rows are every section with its deviation.",
      "parameters": {"type": "object", "properties": {"cloud": {"type": "string", "description": "the point cloud or the table of points, a dataset by id or name"}, "line": {"type": ["string", "null"], "description": "the line by its name or GlobalId; left out, the first"}, "of": {"type": ["string", "null"], "enum": ["road", "all"], "description": "what is held against the points: the road's layers or every part"}, "left": {"type": ["number", "null"], "minimum": 0, "maximum": 100, "description": "the width to the left of the line (m)"}, "right": {"type": ["number", "null"], "minimum": 0, "maximum": 100, "description": "the width to the right of the line (m)"}, "length": {"type": ["number", "null"], "minimum": 1, "maximum": 1000, "description": "a section's length (m)"}, "ok": {"type": ["number", "null"], "minimum": 1, "maximum": 1000, "description": "the deviation that is accepted (mm)"}, "reach": {"type": ["number", "null"], "minimum": 1, "maximum": 5000, "description": "how far from the surface a point counts (mm)"}, "few": {"type": ["integer", "null"], "minimum": 1, "maximum": 1000, "description": "the least points a section of a table is judged by"}}, "required": ["cloud", "line", "of", "left", "right", "length", "ok", "reach", "few"], "additionalProperties": false},
      "arguments_sv": {"cloud": "punktmolnet eller tabellen med punkter, en datamängd med id eller namn", "line": "linjen med namn eller GlobalId; utelämnad den första", "of": "vad som jämförs med punkterna: vägens lager eller alla delar", "left": "bredden till vänster om linjen (m)", "right": "bredden till höger om linjen (m)", "length": "sektionens längd (m)", "ok": "avvikelsen som godtas (mm)", "reach": "hur långt från ytan en punkt räknas (mm)", "few": "det minsta antal punkter som en sektion ur en tabell bedöms av"},
      "example": {"cloud": "Skanning", "length": 20}
    },
    {
      "address": "check.native",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["check:native"],
      "summary": {"sv": "Letar det som modellen skriver på ett eget sätt där IFC har en plats (Native IFC).", "en": "Looks for what the model writes in a way of its own where IFC has a place (Native IFC)."},
      "description": "Proposes nothing: the steps that mend it stay in the card.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.basics",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["check:basics"],
      "summary": {"sv": "Prövar grunduppgifterna: filhuvud, koordinatsystem, namn, rumsnummer, egna uppsättningar och enheter (Grunduppgifter).", "en": "Tries the basic facts: header, coordinate system, names, room numbers, own sets and units (Basic requirements)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.classes",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["check:classes"],
      "summary": {"sv": "Prövar IFC-klasserna: proxyelement, USERDEFINED utan namn, element utan typ och utanför strukturen (IFC-klasser).", "en": "Tries the IFC classes: proxies, USERDEFINED without a name, elements without a type and outside the structure (IFC classes)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.topology",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["check:topology"],
      "summary": {"sv": "Prövar om väggarna sluter våningarna: rum, lösa ändar och ytterväggar per väderstreck (Topologi).", "en": "Tries whether the walls close the storeys: rooms, loose ends and external walls per direction (Topology)."},
      "description": "Each storey is a check; the rows are the loose wall ends.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.georef",
      "for": ["model"],
      "needs": [],
      "covers": ["check:georef"],
      "summary": {"sv": "Prövar var modellen och de länkade modellerna ligger på kartan och vad andra program kan läsa olika (Georeferering).", "en": "Tries where the model and its linked models lie on the map and what other programs may read differently (Georeferencing)."},
      "description": "Each file is a check. Moves nothing.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.naming",
      "for": ["model"],
      "needs": [],
      "covers": ["check:naming"],
      "summary": {"sv": "Prövar namnen mot arbetsytans egna namnregler (Namnregler).", "en": "Tries the names against the workspace's own naming rules (Naming rules)."},
      "description": "Each rule is a check. The rules are made on the card or read from a file there.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.designations",
      "for": ["model"],
      "needs": [],
      "covers": ["check:designations"],
      "summary": {"sv": "Prövar referensbeteckningarna och installationernas namn: form, dubbletter och element utan beteckning (Beteckningar och system).", "en": "Tries the reference designations and the names of the installations: form, doubles and elements without one (Designations and systems)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.federated",
      "for": ["model"],
      "needs": [],
      "covers": ["check:federated"],
      "summary": {"sv": "Prövar modellen mot andra modeller: samma GlobalId, samma del två gånger, våningar, schema, läge och rutnät (Dubbletter mellan modeller).", "en": "Tries the model against other models: the same GlobalId, the same part twice, storeys, schema, place and grid (Duplicates between models)."},
      "description": "The rows have both sides of each finding.",
      "parameters": {"type": "object", "properties": {"against": {"type": "array", "items": {"type": "string"}, "description": "the other models, by id or name"}, "overlap": {"type": ["number", "null"], "minimum": 50, "maximum": 100, "description": "how much of the larger part the other must cover to be the same (percent)"}}, "required": ["against", "overlap"], "additionalProperties": false},
      "arguments_sv": {"against": "de andra modellerna, med id eller namn", "overlap": "hur mycket av den större delen den andra måste täcka för att vara samma (procent)"},
      "example": {"against": ["Konstruktion"], "overlap": 80}
    },
    {
      "address": "check.plan",
      "for": ["plan"],
      "needs": [],
      "covers": ["kind-check:plan-catalog", "kind-check:plan-structure"],
      "summary": {"sv": "Prövar detaljplanen mot Planbestämmelsekatalogen och reglerna för hur en plan är uppbyggd (Detaljplanens kontroll).", "en": "Tries a detailed plan against the catalogue of provisions and the rules for how a plan is built (The detailed plan's check)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.comprehensive_plan",
      "for": ["plan"],
      "needs": [],
      "covers": ["kind-check:op-themes", "kind-check:op-content", "kind-check:op-statement", "kind-check:op-catalog", "kind-check:op-sections", "kind-check:op-rules"],
      "summary": {"sv": "Prövar översiktsplanen: teman, innehåll, länsstyrelsens yttrande, ÖP-katalogen, kopplingen till texten och reglerna (Översiktsplanens kontroll).", "en": "Tries a comprehensive plan: themes, content, the county board's statement, the catalogue, the links to the text and the rules (The comprehensive plan's check)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.layers",
      "for": ["layers"],
      "needs": [],
      "covers": ["kind-check:layers-geometry"],
      "summary": {"sv": "Prövar kartlagrens geometrier: tomma, trasiga, självkorsande, dubbletter och lager utan koordinatsystem (Kartlagrens kontroll).", "en": "Tries the geometries of map layers: empty, broken, crossing themselves, doubles and layers without a coordinate system (The map layers' check)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.graph",
      "for": ["graph"],
      "needs": [],
      "covers": ["kind-check:graph-graph"],
      "summary": {"sv": "Prövar grafen: kanter utan nod, noder utan kanter, id två gånger och noder som liknar varandra (Grafens kontroll).", "en": "Tries the graph: edges without a node, nodes without edges, ids twice and nodes that look alike (The graph's check)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.document",
      "for": ["document"],
      "needs": [],
      "covers": ["kind-check:document-text"],
      "summary": {"sv": "Prövar om dokumentens sidor har text eller behöver läsas med OCR (Dokumentens kontroll).", "en": "Tries whether the documents' pages have text or need OCR (The documents' check)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.images",
      "for": ["images"],
      "needs": [],
      "covers": ["kind-check:images-pictures"],
      "summary": {"sv": "Prövar om bilderna har plats och tid (Bildernas kontroll).", "en": "Tries whether the pictures have a place and a time (The pictures' check)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    }
  ]
}
// register:end
    ;
    /** What an argument may not be called. */
    const OWN = ['dataset', 'check', 'analysis', 'arguments', 'args', 'tool', 'note', 'limit'];
    /** @type {Map<string, any>} */ const ENTRIES = new Map(REGISTER.entries.map((/** @type {any} */ e) => [e.address, e]));
    /** A post by its address, or by its name and which list it is in. @param {string} name @param {string} [list] 'check' or 'analysis' @returns {any} */
    const entry = (name, list) => ENTRIES.get(name) || (list && ENTRIES.get(`${list}.${name}`)) || null;
    /** The posts of one of the lists. @param {string} list @returns {any[]} */
    const of = (list) => REGISTER.entries.filter((/** @type {any} */ e) => e.address.startsWith(list + '.'));
    /** What a check or an analysis is called in the app: the words in brackets that end its summary. @param {string} name @param {string} list @returns {string} */
    function called(name, list) {
      const e = entry(name, list); const said = e && /\(([^()]+)\)\.$/.exec(e.summary[D.require('ui/i18n').language() === 'sv' ? 'sv' : 'en']);
      return said ? said[1] : String(name);
    }
    return { called, ENTRIES: REGISTER.entries, OWN, entry, of };
  });
})();
