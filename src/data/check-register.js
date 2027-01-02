// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The register of the checks in Kontrollera and the analyses in Analysera that a command can run (B-402, F819 a): `run_check` and
 * `run_analysis` run them, and each is also a command by its address, `check.<name>` or `analysis.<name>`. A post says the kinds of
 * dataset it is `for`, what it `needs` (net, file, python), the app's own functions it stands for (`covers`, see tools/check_ways.py),
 * a summary in Swedish, English and German, its arguments as JSON Schema with their Swedish words (`arguments_sv`), and an example. An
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
      "summary": {"sv": "Prövar om modellens fil är hel: GlobalId, struktur, enheter, form och koppling till våningar (Modellhälsa).", "en": "Tries whether the model's file is whole: GlobalIds, structure, units, shapes and storeys (Model health).", "de": "Prüft, ob die Datei des Modells heil ist: GlobalId, Struktur, Einheiten, Form und Zuordnung zu Geschossen (Zustand des Modells)."},
      "description": "It does not try the file against the IFC schema: check_schema does.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.design",
      "for": ["model"],
      "needs": [],
      "covers": ["check:design"],
      "summary": {"sv": "Prövar utformningen: vägar till rummen, dörrar, trappor, räcken, fall och fri höjd (Designkontroller).", "en": "Tries the design: ways to the rooms, doors, stairs, guards, falls and headroom (Design checks).", "de": "Prüft die Gestaltung: Wege zu den Räumen, Türen, Treppen, Geländer, Absturzhöhen und lichte Höhe (Entwurfsprüfungen)."},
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
      "summary": {"sv": "Prövar rummen: nummer, area, våning och planerad area mot ritad (Rum).", "en": "Tries the rooms: numbers, areas, storeys and planned area against drawn (Rooms).", "de": "Prüft die Räume: Nummern, Flächen, Geschosse und geplante Fläche gegen gezeichnete (Räume)."},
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
      "summary": {"sv": "Prövar möblerna: fritt framför, passage och dörrar som slår i (Möblering).", "en": "Tries the furniture: free in front, passages and doors that hit it (Furniture).", "de": "Prüft die Möbel: freie Fläche davor, Durchgänge und anschlagende Türen (Möblierungsprüfung)."},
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
      "summary": {"sv": "Prövar installationernas nät: lösa ändar, mått, system och fall (Installationernas nät).", "en": "Tries the networks of pipes, ducts and cables: loose ends, sizes, systems and falls (Networks).", "de": "Prüft die Netze der technischen Anlagen: lose Enden, Maße, Systeme und Gefälle (Netz der technischen Anlagen)."},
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
      "summary": {"sv": "Prövar det som brukar gå fel i filen från programmet som skrev den (Efter import).", "en": "Tries what usually goes wrong in a file from the program that wrote it (After import).", "de": "Prüft, was in der Datei aus dem schreibenden Programm häufig schiefgeht (Nach dem Import)."},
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
      "summary": {"sv": "Letar delar som kan ha fel klass, efter form och läge (Misstänkt fel klass).", "en": "Looks for parts whose class may be another, by shape and place (Suspected class).", "de": "Sucht Teile, die nach Form und Lage eine falsche Klasse haben können (Vermutlich falsche Klasse)."},
      "description": "What it finds is suspected, never a fault.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.drawing",
      "for": ["model"],
      "needs": [],
      "covers": ["check:drawing"],
      "summary": {"sv": "Jämför modellen med ritningarna som ligger som underlag: vad som saknas, är för mycket, är flyttat eller har fel mått (Modellen mot ritningen).", "en": "Compares the model with the drawings laid as underlays: what is missing, too much, moved or of another measure (The model against the drawing).", "de": "Vergleicht das Modell mit den unterlegten Zeichnungen: was fehlt, zu viel oder verschoben ist oder ein falsches Maß hat (Das Modell gegen die Zeichnung)."},
      "description": "Reads walls, doors, windows, columns and rooms of the drawing as Build parts does. Compares the saved model, not the change set. A kind the drawing gave none of, and what could not be read, is under untried.",
      "parameters": {"type": "object", "properties": {"underlay": {"type": ["string", "null"], "description": "one drawing, by its dataset's id or name; null for all that lie under the model"}, "storey": {"type": ["string", "null"], "description": "only the drawings under this storey"}, "layers": {"type": ["array", "null"], "items": {"type": "object", "properties": {"name": {"type": "string", "description": "the layer's or the block's name"}, "role": {"type": "string", "enum": ["", "wall", "slab", "space", "column", "grid", "door", "window", "label"], "description": "empty: not used"}}, "required": ["name", "role"], "additionalProperties": false}, "description": "what layers and blocks are, where their names do not say it"}, "exact_mm": {"type": ["number", "null"], "minimum": 1, "maximum": 5000, "description": "smaller differences count as alike (20)"}, "near_mm": {"type": ["number", "null"], "minimum": 1, "maximum": 5000, "description": "how far away a moved part is looked for (500)"}}, "required": ["underlay", "storey", "layers", "exact_mm", "near_mm"], "additionalProperties": false},
      "arguments_sv": {"underlay": "en ritning, med datamängdens id eller namn; null för alla som ligger under modellen", "storey": "bara ritningarna under den här våningen", "layers": "vad lager och block är, när namnen inte säger det", "exact_mm": "mindre skillnader räknas som lika (20)", "near_mm": "hur långt bort en flyttad del söks (500)"},
      "example": {"storey": "Plan 1", "exact_mm": 20}
    },
    {
      "address": "check.sheet_clashes",
      "for": ["model"],
      "needs": [],
      "covers": ["check:sheet-clashes"],
      "summary": {"sv": "Letar texter och märken som krockar på modellens ritblad (Texterna på ritbladen).", "en": "Looks for texts and marks that clash on the model's sheets (The texts on the sheets).", "de": "Sucht Texte und Zeichen, die auf den Blättern des Modells zusammenstoßen (Die Texte auf den Blättern)."},
      "description": "Draws the sheets as they are printed. Places are in mm from the sheet's upper left corner.",
      "parameters": {"type": "object", "properties": {"drawing": {"type": ["string", "null"], "description": "one drawing by its name; null for all"}, "depth_mm": {"type": ["number", "null"], "minimum": 0.05, "maximum": 5, "description": "how far two texts must lie in each other to be told of, on the paper (0.2)"}}, "required": ["drawing", "depth_mm"], "additionalProperties": false},
      "arguments_sv": {"drawing": "en ritning, med dess namn; null för alla", "depth_mm": "hur långt in i varandra två texter måste ligga för att räknas, på papperet (0,2)"},
      "example": {"depth_mm": 0.5}
    },
    {
      "address": "check.logcheck",
      "for": ["model"],
      "needs": [],
      "covers": ["check:logcheck"],
      "summary": {"sv": "Prövar loggboken: händelser, dagar, avfall och återvinning (Loggboken).", "en": "Tries the logbook: events, days, waste and recovery (The logbook).", "de": "Prüft das Gebäudelogbuch: Ereignisse, Tage, Abfall und Verwertung (Bereit für das Gebäudelogbuch)."},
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
      "summary": {"sv": "Prövar en väg- eller järnvägsmodell inför leverans (Leveranskontroll).", "en": "Tries a road or railway model before delivery (Delivery check).", "de": "Prüft ein Straßen- oder Bahnmodell vor der Lieferung (Lieferprüfung)."},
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
      "summary": {"sv": "Prövar linjernas element: glapp, vinklar, lutning och ritad kurva (Linjerapport).", "en": "Tries the lines' elements: gaps, angles, gradients and the drawn curve (Line report).", "de": "Prüft die Elemente der Trassen: Lücken, Winkel, Neigungen und die gezeichnete Kurve (Trassenbericht)."},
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
      "summary": {"sv": "Prövar vägdelarnas uppgifter: hastighet, trafik och typ (Vägens delar).", "en": "Tries the facts of the road's parts: speed, traffic and type (The road's parts).", "de": "Prüft die Angaben der Straßenteile: Geschwindigkeit, Verkehr und Typ (Straßenteile)."},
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
      "summary": {"sv": "Prövar vägens linjer mot gällande krav för en hastighet (Linjens geometri).", "en": "Tries a road's lines against the requirements in force for a speed (The line's geometry).", "de": "Prüft die Trassen einer Straße gegen die geltenden Anforderungen für eine Geschwindigkeit (Geometrie der Trasse)."},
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
      "summary": {"sv": "Prövar spårets linjer: rälsförhöjning, brist, ramper och lutning (Rälsförhöjning).", "en": "Tries a track's lines: cant, deficiency, ramps and gradients (Cant).", "de": "Prüft die Trassen eines Gleises: Überhöhung, Fehlbetrag, Rampen und Neigungen (Überhöhung)."},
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
      "summary": {"sv": "Prövar ledningar i mark: täckning, avstånd, korsningar och vinklar i brunnar (Ledningar i mark).", "en": "Tries pipes and cables in the ground: cover, distances, crossings and turns in chambers (Buried pipes).", "de": "Prüft Leitungen im Boden: Überdeckung, Abstände, Kreuzungen und Winkel in Schächten (Leitungen im Erdreich)."},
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
      "summary": {"sv": "Prövar terrängens yta: spikar, hål, dubbla trianglar och överlapp (Terrängmodell).", "en": "Tries the terrain's surface: spikes, holes, double triangles and overlaps (Terrain model).", "de": "Prüft die Geländeoberfläche: Spitzen, Löcher, doppelte Dreiecke und Überlappungen (Gelände)."},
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
      "summary": {"sv": "Jämför byggdelarna med ett punktmoln (Punktmoln mot modell).", "en": "Holds the elements against a point cloud (Point cloud against model).", "de": "Vergleicht die Bauteile mit einer Punktwolke (Punktwolke gegen das Modell)."},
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
      "summary": {"sv": "Prövar fri höjd längs en linje (Fri höjd).", "en": "Tries the clearance along a line (Clearance).", "de": "Prüft die lichte Höhe entlang einer Trasse (Lichte Höhe entlang einer Straße)."},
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
      "summary": {"sv": "Prövar sikten längs en linje eller i en korsning (Sikt).", "en": "Tries the sight along a line or at a crossing (Sight).", "de": "Prüft die Sicht entlang einer Trasse oder an einer Kreuzung (Sichtweite entlang einer Straße)."},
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
      "summary": {"sv": "Jämför en väg med ett punktmoln, sektion för sektion (Avvikelse längs linjen).", "en": "Holds a road against a point cloud, section by section (Deviation along the line).", "de": "Vergleicht eine Straße Querschnitt für Querschnitt mit einer Punktwolke (Istbestand je Abschnitt)."},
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
      "summary": {"sv": "Letar det som modellen skriver på ett eget sätt där IFC har en plats (Native IFC).", "en": "Looks for what the model writes in a way of its own where IFC has a place (Native IFC).", "de": "Sucht, was das Modell auf eigene Weise schreibt, obwohl IFC dafür einen Platz hat (Natives IFC)."},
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
      "summary": {"sv": "Prövar grunduppgifterna: filhuvud, koordinatsystem, namn, rumsnummer, egna uppsättningar och enheter (Grunduppgifter).", "en": "Tries the basic facts: header, coordinate system, names, room numbers, own sets and units (Basic requirements).", "de": "Prüft die Grundangaben: Dateikopf, Koordinatensystem, Namen, Raumnummern, eigene Eigenschaftssätze und Einheiten (Grundanforderungen)."},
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
      "summary": {"sv": "Prövar IFC-klasserna: proxyelement, USERDEFINED utan namn, element utan typ och utanför strukturen (IFC-klasser).", "en": "Tries the IFC classes: proxies, USERDEFINED without a name, elements without a type and outside the structure (IFC classes).", "de": "Prüft die IFC-Klassen: Proxy-Elemente, USERDEFINED ohne Namen, Elemente ohne Typ und außerhalb der Struktur (IFC-Klassen)."},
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
      "summary": {"sv": "Prövar om väggarna sluter våningarna: rum, lösa ändar och ytterväggar per väderstreck (Topologi).", "en": "Tries whether the walls close the storeys: rooms, loose ends and external walls per direction (Topology).", "de": "Prüft, ob die Wände die Geschosse schließen: Räume, lose Enden und Außenwände je Himmelsrichtung (Topologie)."},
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
      "summary": {"sv": "Prövar var modellen och de länkade modellerna ligger på kartan och vad andra program kan läsa olika (Georeferering).", "en": "Tries where the model and its linked models lie on the map and what other programs may read differently (Georeferencing).", "de": "Prüft, wo das Modell und die verbundenen Modelle auf der Karte liegen und was andere Programme anders lesen können (Georeferenzierung)."},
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
      "summary": {"sv": "Prövar namnen mot arbetsytans egna namnregler (Namnregler).", "en": "Tries the names against the workspace's own naming rules (Naming rules).", "de": "Prüft die Namen gegen die eigenen Regeln des Arbeitsbereichs (Benennungsregeln)."},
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
      "summary": {"sv": "Prövar referensbeteckningarna och installationernas namn: form, dubbletter och element utan beteckning (Beteckningar och system).", "en": "Tries the reference designations and the names of the installations: form, doubles and elements without one (Designations and systems).", "de": "Prüft die Referenzkennzeichen und die Namen der technischen Anlagen: Form, Duplikate und Elemente ohne Kennzeichen (Kennzeichnungen und Systeme)."},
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
      "summary": {"sv": "Prövar modellen mot andra modeller: samma GlobalId, samma del två gånger, våningar, schema, läge och rutnät (Dubbletter mellan modeller).", "en": "Tries the model against other models: the same GlobalId, the same part twice, storeys, schema, place and grid (Duplicates between models).", "de": "Prüft das Modell gegen andere Modelle: gleiche GlobalId, doppelte Teile, Geschosse, Schema, Lage und Raster (Duplikate zwischen Modellen)."},
      "description": "The rows have both sides of each finding.",
      "parameters": {"type": "object", "properties": {"against": {"type": "array", "items": {"type": "string"}, "description": "the other models, by id or name"}, "overlap": {"type": ["number", "null"], "minimum": 50, "maximum": 100, "description": "how much of the larger part the other must cover to be the same (percent)"}}, "required": ["against", "overlap"], "additionalProperties": false},
      "arguments_sv": {"against": "de andra modellerna, med id eller namn", "overlap": "hur mycket av den större delen den andra måste täcka för att vara samma (procent)"},
      "example": {"against": ["Konstruktion"], "overlap": 80}
    },
    {
      "address": "check.plan",
      "for": ["plan"],
      "needs": [],
      "covers": ["kind-check:plan-catalog", "kind-check:plan-structure", "kind-check:plan-xplan"],
      "summary": {"sv": "Prövar detaljplanen mot Planbestämmelsekatalogen och reglerna för hur en plan är uppbyggd (Detaljplanens kontroll).", "en": "Tries a detailed plan against the catalogue of provisions and the rules for how a plan is built (The detailed plan's check).", "de": "Prüft den Bebauungsplan gegen den schwedischen Festsetzungskatalog und die Regeln für den Aufbau eines Plans (Prüfung des Bebauungsplans)."},
      "description": "A plan of another country is not held against the Swedish rules. With Germany's country package a plan in XPlanGML is checked in its own file, and untried says what of the standard was not looked at. details has each finding with its object and property, and what was changed since the plan was read in. For an older plan being digitised, whether its boundary was drawn outside the area (plan.outside) and what is not reviewed (plan.review.left) are for the person to answer in the plan's view, not for a program.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.comprehensive_plan",
      "for": ["plan"],
      "needs": [],
      "covers": ["kind-check:op-themes", "kind-check:op-content", "kind-check:op-statement", "kind-check:op-catalog", "kind-check:op-sections", "kind-check:op-rules"],
      "summary": {"sv": "Prövar översiktsplanen: teman, innehåll, länsstyrelsens yttrande, ÖP-katalogen, kopplingen till texten och reglerna (Översiktsplanens kontroll).", "en": "Tries a comprehensive plan: themes, content, the county board's statement, the catalogue, the links to the text and the rules (The comprehensive plan's check).", "de": "Prüft den Flächennutzungsplan: Themen, Inhalt, Stellungnahme der Provinzialregierung (länsstyrelsen), Katalog, Verknüpfung mit dem Text und Regeln (Prüfung des Flächennutzungsplans)."},
      "description": "A plan of another country is not held against the Swedish rules. With Germany's country package a plan in XPlanGML is checked in its own file, and untried says what of the standard was not looked at. details has each finding with its object and property, and what was changed since the plan was read in.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.layers",
      "for": ["layers"],
      "needs": [],
      "covers": ["kind-check:layers-geometry"],
      "summary": {"sv": "Prövar kartlagrens geometrier: tomma, trasiga, självkorsande, dubbletter och lager utan koordinatsystem (Kartlagrens kontroll).", "en": "Tries the geometries of map layers: empty, broken, crossing themselves, doubles and layers without a coordinate system (The map layers' check).", "de": "Prüft die Geometrien der Kartenebenen: leer, defekt, sich selbst schneidend, doppelt und Ebenen ohne Koordinatensystem (Prüfung der Kartenebenen)."},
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
      "summary": {"sv": "Prövar grafen: kanter utan nod, noder utan kanter, id två gånger och noder som liknar varandra (Grafens kontroll).", "en": "Tries the graph: edges without a node, nodes without edges, ids twice and nodes that look alike (The graph's check).", "de": "Prüft den Graphen: Kanten ohne Knoten, Knoten ohne Kanten, doppelte Kennungen und ähnliche Knoten (Prüfung des Graphen)."},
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
      "summary": {"sv": "Prövar om dokumentens sidor har text eller behöver läsas med OCR (Dokumentens kontroll).", "en": "Tries whether the documents' pages have text or need OCR (The documents' check).", "de": "Prüft, ob die Seiten der Dokumente Text haben oder mit OCR gelesen werden müssen (Prüfung der Dokumente)."},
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
      "summary": {"sv": "Prövar om bilderna har plats och tid (Bildernas kontroll).", "en": "Tries whether the pictures have a place and a time (The pictures' check).", "de": "Prüft, ob die Bilder Ort und Zeit haben (Prüfung der Bilder)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.trend",
      "for": ["table"],
      "needs": [],
      "covers": ["analysis-stats:trend"],
      "summary": {"sv": "Räknar en rät linje genom ett värde per period: hur mycket det ändras (Trend).", "en": "Reckons a straight line through a value per period: how much it changes (Trend).", "de": "Berechnet eine Gerade durch einen Wert je Zeitraum: wie stark er sich ändert (Trend)."},
      "description": "Run in R.",
      "parameters": {"type": "object", "properties": {"period": {"type": "string", "description": "the column with the periods, such as years"}, "value": {"type": "string", "description": "the column with the numbers"}, "by": {"type": ["string", "null"], "enum": ["mean", "sum"], "description": "how the rows of a period are put together"}}, "required": ["period", "value", "by"], "additionalProperties": false},
      "arguments_sv": {"period": "kolumnen med perioderna, till exempel år", "value": "kolumnen med talen", "by": "hur en periods rader läggs ihop"},
      "example": {"period": "år", "value": "antal"}
    },
    {
      "address": "analysis.crosstab",
      "for": ["table"],
      "needs": [],
      "covers": ["analysis-stats:crosstab"],
      "summary": {"sv": "Räknar hur två kategorier samvarierar, med ett chi²-test (Korstabell).", "en": "Reckons how two categories vary together, with a chi² test (Crosstab).", "de": "Berechnet mit einem Chi²-Test, wie zwei Kategorien zusammenhängen (Kreuztabelle)."},
      "description": "Run in R.",
      "parameters": {"type": "object", "properties": {"row": {"type": "string", "description": "the column on the rows"}, "column": {"type": "string", "description": "the column on the columns"}, "percent": {"type": ["string", "null"], "enum": ["none", "row", "column"], "description": "shares of the row or the column instead of numbers"}}, "required": ["row", "column", "percent"], "additionalProperties": false},
      "arguments_sv": {"row": "kolumnen på raderna", "column": "kolumnen på kolumnerna", "percent": "andelar av raden eller kolumnen i stället för antal"},
      "example": {"row": "län", "column": "typ"}
    },
    {
      "address": "analysis.correlation",
      "for": ["table"],
      "needs": [],
      "covers": ["analysis-stats:correlation"],
      "summary": {"sv": "Räknar hur starkt talkolumner hänger ihop, parvis (Korrelation).", "en": "Reckons how strongly columns of numbers go together, in pairs (Correlation).", "de": "Berechnet paarweise, wie stark Zahlenspalten zusammenhängen (Korrelation)."},
      "description": "Run in R.",
      "parameters": {"type": "object", "properties": {"columns": {"type": "array", "items": {"type": "string"}, "description": "two columns of numbers or more"}, "method": {"type": ["string", "null"], "enum": ["pearson", "spearman"], "description": "spearman reckons on ranks"}}, "required": ["columns", "method"], "additionalProperties": false},
      "arguments_sv": {"columns": "två talkolumner eller fler", "method": "spearman räknar på rangordning"},
      "example": {"columns": ["längd", "vikt"]}
    },
    {
      "address": "analysis.test",
      "for": ["table"],
      "needs": [],
      "covers": ["analysis-stats:test"],
      "summary": {"sv": "Prövar om en skillnad kan vara slumpen (Hypotestest).", "en": "Tries whether a difference may be chance (Hypothesis test).", "de": "Prüft, ob ein Unterschied Zufall sein kann (Hypothesentest)."},
      "description": "Run in R. t_one needs mean, t_paired needs second, the others group.",
      "parameters": {"type": "object", "properties": {"kind": {"type": ["string", "null"], "enum": ["t_two", "t_one", "t_paired", "wilcox", "anova", "kruskal"], "description": "the test (default t_two: the means of two groups)"}, "value": {"type": "string", "description": "the column with the numbers"}, "group": {"type": ["string", "null"], "description": "the column with the groups"}, "second": {"type": ["string", "null"], "description": "the second column of numbers, for t_paired"}, "mean": {"type": ["number", "null"], "description": "what the mean is held against, for t_one"}}, "required": ["kind", "value", "group", "second", "mean"], "additionalProperties": false},
      "arguments_sv": {"kind": "testet (förval t_two: medelvärdet i två grupper)", "value": "kolumnen med talen", "group": "kolumnen med grupperna", "second": "den andra talkolumnen, för t_paired", "mean": "vad medelvärdet jämförs med, för t_one"},
      "example": {"kind": "t_two", "value": "vikt", "group": "kön"}
    },
    {
      "address": "analysis.regression",
      "for": ["table"],
      "needs": [],
      "covers": ["analysis-stats:regression"],
      "summary": {"sv": "Räknar hur en kolumn beror på andra (Regression).", "en": "Reckons how a column depends on others (Regression).", "de": "Berechnet, wie eine Spalte von anderen abhängt (Regression)."},
      "description": "Run in R. The model is not saved: that is done on the tab.",
      "parameters": {"type": "object", "properties": {"target": {"type": "string", "description": "the column to explain"}, "predictors": {"type": "array", "items": {"type": "string"}, "description": "the columns that explain it"}, "kind": {"type": ["string", "null"], "enum": ["linear", "logistic", "multinomial"], "description": "a number, two outcomes, or more than two classes"}}, "required": ["target", "predictors", "kind"], "additionalProperties": false},
      "arguments_sv": {"target": "kolumnen att förklara", "predictors": "kolumnerna som förklarar den", "kind": "ett tal, två utfall eller fler än två klasser"},
      "example": {"target": "pris", "predictors": ["area", "rum"]}
    },
    {
      "address": "analysis.tree",
      "for": ["table"],
      "needs": [],
      "covers": ["analysis-stats:tree"],
      "summary": {"sv": "Delar raderna efter förklarande kolumner så att målet blir så lika som möjligt (Beslutsträd).", "en": "Splits the rows by explaining columns so that the target is as alike as it can be (Decision tree).", "de": "Teilt die Zeilen nach erklärenden Spalten so, dass das Ziel möglichst einheitlich wird (Entscheidungsbaum)."},
      "description": "Run in R. The rows are how much each column counts.",
      "parameters": {"type": "object", "properties": {"target": {"type": "string", "description": "the column to name or predict"}, "predictors": {"type": "array", "items": {"type": "string"}, "description": "the columns that explain it"}, "kind": {"type": ["string", "null"], "enum": ["auto", "class", "number"], "description": "whether the target is a class or a number"}, "depth": {"type": ["integer", "null"], "minimum": 1, "maximum": 10, "description": "the most splits after each other"}}, "required": ["target", "predictors", "kind", "depth"], "additionalProperties": false},
      "arguments_sv": {"target": "kolumnen att bestämma", "predictors": "kolumnerna som förklarar den", "kind": "om målet är en klass eller ett tal", "depth": "högsta antal delningar efter varandra"},
      "example": {"target": "typ", "predictors": ["area", "höjd"]}
    },
    {
      "address": "analysis.cluster",
      "for": ["table"],
      "needs": [],
      "covers": ["analysis-stats:cluster"],
      "summary": {"sv": "Delar raderna i grupper som liknar varandra, med k-means (Klustring).", "en": "Splits the rows into groups that are alike, with k-means (Clustering).", "de": "Teilt die Zeilen mit k-Means in einander ähnliche Gruppen (Clusteranalyse)."},
      "description": "Run in R. The rows are each group's size and means; which row is in which group is saved on the tab.",
      "parameters": {"type": "object", "properties": {"columns": {"type": "array", "items": {"type": "string"}, "description": "the columns of numbers to group by"}, "groups": {"type": ["integer", "null"], "minimum": 2, "maximum": 50, "description": "how many groups (default 3)"}, "scale": {"type": ["boolean", "null"], "description": "give the columns the same weight (default true)"}}, "required": ["columns", "groups", "scale"], "additionalProperties": false},
      "arguments_sv": {"columns": "talkolumnerna att gruppera efter", "groups": "antal grupper (förval 3)", "scale": "ge kolumnerna samma vikt (förval sant)"},
      "example": {"columns": ["längd", "vikt"], "groups": 3}
    },
    {
      "address": "analysis.text_summary",
      "for": ["document"],
      "needs": [],
      "covers": ["analysis-text:summary"],
      "summary": {"sv": "Räknar sidor, stycken och ord per dokument (Översikt).", "en": "Counts pages, paragraphs and words per document (Overview).", "de": "Zählt Seiten, Absätze und Wörter je Dokument (Übersicht)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"document": {"type": ["string", "null"], "description": "one document's name; left out, all of them"}}, "required": ["document"], "additionalProperties": false},
      "arguments_sv": {"document": "ett dokuments namn; utelämnat alla"},
      "example": {}
    },
    {
      "address": "analysis.words",
      "for": ["document"],
      "needs": [],
      "covers": ["analysis-text:words"],
      "summary": {"sv": "Räknar de vanligaste orden (Ordfrekvens).", "en": "Counts the most common words (Word frequency).", "de": "Zählt die häufigsten Wörter (Worthäufigkeit)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"document": {"type": ["string", "null"], "description": "one document's name; left out, all of them"}, "language": {"type": ["string", "null"], "enum": ["sv", "en", "da", "nb", "nn", "fi", "is", "de"], "description": "the language of the small words left out (default the app's)"}, "keep_small": {"type": ["boolean", "null"], "description": "count the small words too (och, att …)"}, "leave_out": {"type": ["string", "null"], "description": "more words to leave out, with commas"}, "shortest": {"type": ["integer", "null"], "minimum": 1, "maximum": 30, "description": "the shortest word counted (default 2)"}, "numbers": {"type": ["boolean", "null"], "description": "count numbers too"}, "top": {"type": ["integer", "null"], "minimum": 1, "maximum": 1000, "description": "how many words (default 100)"}}, "required": ["document", "language", "keep_small", "leave_out", "shortest", "numbers", "top"], "additionalProperties": false},
      "arguments_sv": {"document": "ett dokuments namn; utelämnat alla", "language": "språket på småorden som utelämnas (förval appens)", "keep_small": "räkna också småorden (och, att …)", "leave_out": "fler ord att utelämna, med komma", "shortest": "kortaste ord som räknas (förval 2)", "numbers": "räkna också tal", "top": "hur många ord (förval 100)"},
      "example": {"language": "sv", "top": 50}
    },
    {
      "address": "analysis.keyword_in_context",
      "for": ["document"],
      "needs": [],
      "covers": ["analysis-text:kwic"],
      "summary": {"sv": "Letar ett ord och visar orden omkring det (Nyckelord i kontext).", "en": "Finds a word and shows the words round it (Keywords in context).", "de": "Sucht ein Wort und zeigt die Wörter darum herum (Stichwort im Kontext)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"word": {"type": "string", "description": "the word or phrase"}, "document": {"type": ["string", "null"], "description": "one document's name; left out, all of them"}, "whole": {"type": ["boolean", "null"], "description": "whole words only"}, "same_case": {"type": ["boolean", "null"], "description": "tell capitals from small letters"}, "regex": {"type": ["boolean", "null"], "description": "read the word as a regular expression"}}, "required": ["word", "document", "whole", "same_case", "regex"], "additionalProperties": false},
      "arguments_sv": {"word": "ordet eller uttrycket", "document": "ett dokuments namn; utelämnat alla", "whole": "bara hela ord", "same_case": "skilj på stora och små bokstäver", "regex": "läs ordet som ett reguljärt uttryck"},
      "example": {"word": "brandcell"}
    },
    {
      "address": "analysis.word_pairs",
      "for": ["document"],
      "needs": [],
      "covers": ["analysis-text:pairs"],
      "summary": {"sv": "Räknar ord som står nära varandra (Samförekomster).", "en": "Counts words that stand near each other (Co-occurrences).", "de": "Zählt Wörter, die nahe beieinander stehen (Gemeinsames Vorkommen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"document": {"type": ["string", "null"], "description": "one document's name; left out, all of them"}, "language": {"type": ["string", "null"], "enum": ["sv", "en", "da", "nb", "nn", "fi", "is", "de"], "description": "the language of the small words left out (default the app's)"}, "leave_out": {"type": ["string", "null"], "description": "more words to leave out, with commas"}, "within": {"type": ["integer", "null"], "minimum": 0, "maximum": 20, "description": "how many words apart; 0 is the same paragraph (default)"}, "top": {"type": ["integer", "null"], "minimum": 1, "maximum": 1000, "description": "how many pairs (default 100)"}}, "required": ["document", "language", "leave_out", "within", "top"], "additionalProperties": false},
      "arguments_sv": {"document": "ett dokuments namn; utelämnat alla", "language": "språket på småorden som utelämnas (förval appens)", "leave_out": "fler ord att utelämna, med komma", "within": "hur många ord ifrån varandra; 0 är samma stycke (förval)", "top": "hur många par (förval 100)"},
      "example": {"within": 5}
    },
    {
      "address": "analysis.graph_summary",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:summary"],
      "summary": {"sv": "Räknar grafens noder, kanter, täthet, grad och komponenter (Sammanfattning).", "en": "Counts a graph's nodes, edges, density, degree and components (Summary).", "de": "Zählt Knoten, Kanten, Dichte, Grad und Komponenten des Graphen (Übersicht)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.degrees",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:degrees"],
      "summary": {"sv": "Räknar kanterna ut från och in till varje nod (Grad).", "en": "Counts the edges out of and into each node (Degree).", "de": "Zählt die Kanten, die von jedem Knoten aus- und in ihn eingehen (Grad)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.components",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:components"],
      "summary": {"sv": "Räknar de delar av grafen som hänger ihop (Komponenter).", "en": "Reckons the parts of a graph that hang together (Components).", "de": "Berechnet die zusammenhängenden Teile des Graphen (Komponenten)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.pagerank",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:pagerank"],
      "summary": {"sv": "Räknar PageRank per nod: hur mycket andra pekar på den (PageRank).", "en": "Reckons PageRank per node: how much others point at it (PageRank).", "de": "Berechnet den PageRank je Knoten: wie sehr andere auf ihn zeigen (PageRank)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.communities",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:communities"],
      "summary": {"sv": "Räknar täta grupper av noder (Samhällen).", "en": "Reckons dense groups of nodes (Communities).", "de": "Berechnet dichte Gruppen von Knoten (Gemeinschaften)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.centrality",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:centrality"],
      "summary": {"sv": "Räknar hur nära och hur mellanliggande varje nod är (Centralitet).", "en": "Reckons how near and how between each node is (Centrality).", "de": "Berechnet, wie nah und wie vermittelnd jeder Knoten ist (Zentralität)."},
      "description": "Reckoned from a sample of nodes in a large graph.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.shortest_path",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:path"],
      "summary": {"sv": "Räknar den kortaste vägen mellan två noder (Kortaste väg).", "en": "Reckons the shortest path between two nodes (Shortest path).", "de": "Berechnet den kürzesten Weg zwischen zwei Knoten (Kürzester Weg)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"start": {"type": "string", "description": "a node by its id or name"}, "end": {"type": "string", "description": "a node by its id or name"}, "both_ways": {"type": ["boolean", "null"], "description": "follow the edges against their direction too (default true)"}}, "required": ["start", "end", "both_ways"], "additionalProperties": false},
      "arguments_sv": {"start": "en nod med id eller namn", "end": "en nod med id eller namn", "both_ways": "följ kanterna också mot riktningen (förval sant)"},
      "example": {"start": "Kök", "end": "Entré"}
    },
    {
      "address": "analysis.graph_pattern",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:pattern"],
      "summary": {"sv": "Letar noder med en relation mellan sig (Mönster).", "en": "Finds nodes with a relation between them (Pattern).", "de": "Sucht Knoten mit einer Beziehung zueinander (Muster)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"first": {"type": ["string", "null"], "description": "the label of the first node; left out, any"}, "relation": {"type": ["string", "null"], "description": "the type of the relation; left out, any"}, "second": {"type": ["string", "null"], "description": "the label of the second node; left out, any"}, "direction": {"type": ["string", "null"], "enum": ["out", "in", "both"], "description": "which way the relation goes from the first"}, "property": {"type": ["string", "null"], "description": "a property of the first node to choose by, such as name"}, "operator": {"type": ["string", "null"], "enum": ["=", "<>", "<", "<=", ">", ">=", "CONTAINS", "STARTS WITH"], "description": "how the property is compared (default =)"}, "value": {"type": ["string", "null"], "description": "what it is compared with"}, "most": {"type": ["integer", "null"], "minimum": 1, "maximum": 5000, "description": "the most rows found (default 200)"}}, "required": ["first", "relation", "second", "direction", "property", "operator", "value", "most"], "additionalProperties": false},
      "arguments_sv": {"first": "den första nodens etikett; utelämnad vilken som helst", "relation": "relationens typ; utelämnad vilken som helst", "second": "den andra nodens etikett; utelämnad vilken som helst", "direction": "åt vilket håll relationen går från den första", "property": "en egenskap hos den första noden att välja efter, som name", "operator": "hur egenskapen jämförs (förval =)", "value": "vad den jämförs med", "most": "högsta antal rader som söks (förval 200)"},
      "example": {"first": "IfcSpace", "direction": "both"}
    },
    {
      "address": "analysis.subgraph",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:subgraph"],
      "summary": {"sv": "Tar ut noderna med vissa etiketter och kanterna mellan dem (Delgraf).", "en": "Takes out the nodes with some labels and the edges between them (Subgraph).", "de": "Nimmt die Knoten mit bestimmten Labels und die Kanten dazwischen heraus (Teilgraph)."},
      "description": "The rows are the edges. Makes no dataset: that is done on the tab.",
      "parameters": {"type": "object", "properties": {"labels": {"type": ["array", "null"], "items": {"type": "string"}, "description": "the nodes' labels; left out, all"}, "types": {"type": ["array", "null"], "items": {"type": "string"}, "description": "the edges' types; left out, all"}}, "required": ["labels", "types"], "additionalProperties": false},
      "arguments_sv": {"labels": "nodernas etiketter; utelämnade alla", "types": "kanternas typer; utelämnade alla"},
      "example": {"labels": ["IfcSpace", "IfcDoor"]}
    },
    {
      "address": "analysis.graph_layout",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:layout"],
      "summary": {"sv": "Räknar nodernas lägen i en ritning av grafen (Layout).", "en": "Reckons where the nodes stand in a drawing of the graph (Layout).", "de": "Berechnet die Lage der Knoten in einer Zeichnung des Graphen (Layout)."},
      "description": "The dataset is not changed: the layout is kept on the tab.",
      "parameters": {"type": "object", "properties": {"rounds": {"type": ["integer", "null"], "minimum": 10, "maximum": 500, "description": "how many rounds (default 60)"}}, "required": ["rounds"], "additionalProperties": false},
      "arguments_sv": {"rounds": "antal varv (förval 60)"},
      "example": {"rounds": 100}
    },
    {
      "address": "analysis.graph_table",
      "for": ["graph"],
      "needs": [],
      "covers": ["analysis-graph:tables"],
      "summary": {"sv": "Ger grafens noder eller kanter som tabell (Tabeller).", "en": "Gives a graph's nodes or edges as a table (Tables).", "de": "Gibt die Knoten oder Kanten des Graphen als Tabelle aus (Tabellen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"part": {"type": ["string", "null"], "enum": ["nodes", "edges"], "description": "which of them (default nodes)"}}, "required": ["part"], "additionalProperties": false},
      "arguments_sv": {"part": "vilka (förval noderna)"},
      "example": {"part": "edges"}
    },
    {
      "address": "analysis.image_overview",
      "for": ["images"],
      "needs": [],
      "covers": ["analysis-images:overview"],
      "summary": {"sv": "Räknar bilderna per typ, kamera, år eller månad (Översikt).", "en": "Counts the pictures per type, camera, year or month (Overview).", "de": "Zählt die Bilder je Typ, Kamera, Jahr oder Monat (Übersicht)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"by": {"type": ["string", "null"], "enum": ["type", "camera", "year", "month"], "description": "what they are counted by (default type)"}}, "required": ["by"], "additionalProperties": false},
      "arguments_sv": {"by": "vad de räknas efter (förval typ)"},
      "example": {"by": "year"}
    },
    {
      "address": "analysis.image_duplicates",
      "for": ["images"],
      "needs": [],
      "covers": ["analysis-images:duplicates"],
      "summary": {"sv": "Letar bilder som liknar varandra (Dubbletter).", "en": "Finds pictures that are alike (Duplicates).", "de": "Sucht Bilder, die sich ähneln (Duplikate)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"distance": {"type": ["integer", "null"], "minimum": 0, "maximum": 20, "description": "how much they may differ, in bits of 64 (default 5)"}}, "required": ["distance"], "additionalProperties": false},
      "arguments_sv": {"distance": "hur mycket de får skilja sig, i bitar av 64 (förval 5)"},
      "example": {"distance": 5}
    },
    {
      "address": "analysis.measure",
      "for": ["table", "images", "plan"],
      "needs": [],
      "covers": ["analysis-geo:measure"],
      "summary": {"sv": "Räknar yta, längd, mittpunkt och utbredning per objekt på kartan (Mått).", "en": "Reckons area, length, centre and extent per object on the map (Measures).", "de": "Berechnet Fläche, Länge, Mittelpunkt und Ausdehnung je Objekt auf der Karte (Maße)."},
      "description": "The geometry itself is left out of the rows, as in every one of these. area_km2 is exact to the square metre for what is smaller than a square kilometre: 0.0006 is 600 m².",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.points_in_areas",
      "for": ["table", "images", "plan"],
      "needs": [],
      "covers": ["analysis-geo:points"],
      "summary": {"sv": "Räknar punkter per område, eller ger varje punkt sitt område (Punkter i områden).", "en": "Counts points per area, or gives each point its area (Points in areas).", "de": "Zählt Punkte je Fläche oder gibt jedem Punkt seine Fläche (Punkte in Flächen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"areas": {"type": "string", "description": "a dataset with areas by id or name, or boundary:<id> of the app's own, such as boundary:kommuner"}, "each_point": {"type": ["boolean", "null"], "description": "a row per point with its area instead of a row per area"}, "sum": {"type": ["string", "null"], "description": "a column of numbers to add up per area"}}, "required": ["areas", "each_point", "sum"], "additionalProperties": false},
      "arguments_sv": {"areas": "en datamängd med ytor med id eller namn, eller boundary:<id> av appens egna, som boundary:kommuner", "each_point": "en rad per punkt med dess område i stället för en rad per område", "sum": "en talkolumn att summera per område"},
      "example": {"areas": "boundary:kommuner"}
    },
    {
      "address": "analysis.nearest",
      "for": ["table", "images", "plan"],
      "needs": [],
      "covers": ["analysis-geo:nearest"],
      "summary": {"sv": "Räknar det närmaste objektet i en annan datamängd, och avståndet (Närmaste).", "en": "Reckons the nearest object of another dataset, and how far it is (Nearest).", "de": "Berechnet das nächste Objekt in einem anderen Datensatz und den Abstand (Nächstes Objekt)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"to": {"type": "string", "description": "the other dataset, by id or name"}}, "required": ["to"], "additionalProperties": false},
      "arguments_sv": {"to": "den andra datamängden, med id eller namn"},
      "example": {"to": "Hållplatser"}
    },
    {
      "address": "analysis.buffer",
      "for": ["table", "images", "plan"],
      "needs": [],
      "covers": ["analysis-geo:buffer"],
      "summary": {"sv": "Räknar ytan inom ett avstånd från varje objekt (Buffert).", "en": "Reckons the area within a distance of each object (Buffer).", "de": "Berechnet die Fläche innerhalb eines Abstands um jedes Objekt (Puffer)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"radius": {"type": "number", "minimum": 1, "maximum": 1000000, "description": "the distance (m)"}}, "required": ["radius"], "additionalProperties": false},
      "arguments_sv": {"radius": "avståndet (m)"},
      "example": {"radius": 500}
    },
    {
      "address": "analysis.overlay",
      "for": ["table", "plan"],
      "needs": [],
      "covers": ["analysis-geo:overlay"],
      "summary": {"sv": "Räknar ytorna som två datamängder har gemensamt, eller det som bara den första har (Överlagring).", "en": "Reckons the areas two datasets have in common, or what only the first has (Overlay).", "de": "Berechnet die gemeinsamen Flächen zweier Datensätze oder was nur der erste hat (Überlagerung)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"other": {"type": "string", "description": "the other dataset, by id or name"}, "keep": {"type": ["string", "null"], "enum": ["intersect", "difference"], "description": "what they have in common, or what only the first has"}}, "required": ["other", "keep"], "additionalProperties": false},
      "arguments_sv": {"other": "den andra datamängden, med id eller namn", "keep": "det gemensamma, eller det som bara den första har"},
      "example": {"other": "Naturreservat"}
    },
    {
      "address": "analysis.dissolve",
      "for": ["table", "plan"],
      "needs": [],
      "covers": ["analysis-geo:dissolve"],
      "summary": {"sv": "Slår ihop ytor med samma värde i en kolumn (Sammanslagning).", "en": "Joins areas with the same value in a column (Dissolve).", "de": "Fasst Flächen mit demselben Wert in einer Spalte zusammen (Zusammenfassen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"by": {"type": ["string", "null"], "description": "the column; left out, all the areas are joined"}}, "required": ["by"], "additionalProperties": false},
      "arguments_sv": {"by": "kolumnen; utelämnad slås alla ytor ihop"},
      "example": {"by": "län"}
    },
    {
      "address": "analysis.simplify",
      "for": ["table", "plan"],
      "needs": [],
      "covers": ["analysis-geo:simplify"],
      "summary": {"sv": "Räknar hur många punkter formerna får med en tolerans (Förenkling).", "en": "Reckons how many points the shapes keep with a tolerance (Simplify).", "de": "Berechnet, wie viele Punkte die Formen mit einer Toleranz behalten (Vereinfachen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"tolerance": {"type": "number", "minimum": 1, "maximum": 100000, "description": "how far the line may move (m)"}}, "required": ["tolerance"], "additionalProperties": false},
      "arguments_sv": {"tolerance": "hur långt linjen får flytta sig (m)"},
      "example": {"tolerance": 100}
    },
    {
      "address": "analysis.terrain_model",
      "for": ["table", "images", "plan"],
      "needs": ["net"],
      "covers": ["analysis-geo:terrain"],
      "summary": {"sv": "Räknar höjdkurvor ur markhöjdmodellen över det datamängden täcker (Höjdmodell).", "en": "Reckons contours from the national terrain model over what the dataset covers (Terrain model).", "de": "Berechnet Höhenlinien aus dem nationalen Geländemodell für das Gebiet des Datensatzes (Geländemodell)."},
      "description": "Asks Lantmäteriet, with the key and the consent of its source.",
      "parameters": {"type": "object", "properties": {"cell": {"type": ["number", "null"], "minimum": 1, "maximum": 100, "description": "the distance between the heights (m; default 2)"}, "interval": {"type": ["number", "null"], "minimum": 0.1, "maximum": 100, "description": "between the contours (m); left out, after the ground"}}, "required": ["cell", "interval"], "additionalProperties": false},
      "arguments_sv": {"cell": "avståndet mellan höjderna (m; förval 2)", "interval": "mellan kurvorna (m); utelämnat efter marken"},
      "example": {"cell": 5, "interval": 1}
    },
    {
      "address": "check.defects",
      "for": ["model"],
      "needs": [],
      "covers": ["check:defects"],
      "summary": {"sv": "Samlar modellens brister ur alla kontroller i en lista, de allvarligaste först (Brister).", "en": "Gathers a model's defects from every check in one list, the gravest first (Defects).", "de": "Sammelt die Mängel des Modells aus allen Prüfungen in einer Liste, die schwersten zuerst (Mängel)."},
      "description": "Runs model health, the import, design, room and network checks, and adds what the checks kept with the model said. A defect of a house left open (a wall that ends below the roof, a room without a ceiling, a storey or a room that is not reached, a floor missing between two rooms) has why and next, the operations that mend it, for change_model in the order given; extend_walls comes complete where the core can take the walls, after the create_wall of a gable that is missing over an attic floor. design/D14 is a note: rooms open to each other where the storey has a floor elsewhere, as round an atrium. A check never made of the model is told in untried. Findings a person has approved are left out and counted in notes.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.quality",
      "for": ["model"],
      "needs": [],
      "covers": ["check:model-quality"],
      "summary": {"sv": "Säger hur det gick i varje kontroll som är gjord av modellen, och vilka som inte är gjorda (Kvalitetsrapport).", "en": "Says how each check made of the model went, and which are not made (Quality report).", "de": "Sagt, wie jede am Modell gemachte Prüfung ausging und welche nicht gemacht sind (Qualitätsbericht)."},
      "description": "Runs nothing but the reading of the georeference: a check of an older version of the model counts as untried.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.void_provisions",
      "for": ["model"],
      "needs": [],
      "covers": ["check:void-provisions"],
      "summary": {"sv": "Prövar hålförslagen mot det som går genom dem och det de sitter i (Hålförslag).", "en": "Tries the provisions for void against what goes through them and what they lie in (Provisions for void).", "de": "Prüft die Durchbruchsangaben gegen das, was hindurchgeht, und das, worin sie liegen (Durchbruchsangaben)."},
      "description": "Linked models are read too. Answers no provision: a person does.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.fire_penetrations",
      "for": ["model"],
      "needs": [],
      "covers": ["check:fire-penetrations"],
      "summary": {"sv": "Listar rör, kanaler och kablar genom väggar och bjälklag med brandklass, och om modellen visar en tätning (Brandtätning).", "en": "Lists the pipes, ducts and cables through walls and slabs with a fire rating, and whether the model shows a seal (Fire sealing).", "de": "Listet Rohre, Kanäle und Kabel durch Wände und Decken mit Feuerwiderstandsklasse auf und ob das Modell eine Abschottung zeigt (Brandabschottung)."},
      "description": "Linked models are read too. B01: no seal in the model. B02: the seal's class is lower. B03: no opening drawn. B04: an opening with nothing in it. B05: the seal's class is not told. The requirement is the opening's FireRating, else the wall's or the slab's. Penetrations where the model gives no FireRating are counted in untried, never as passed. A seal is IfcDiscreteAccessory FILLER, IfcFastener MORTAR, what fills the opening (IfcRelFillsElement), or an element named as a fire seal.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.bsdd",
      "for": ["model"],
      "needs": ["net"],
      "covers": ["check:bsdd"],
      "summary": {"sv": "Slår upp modellens klasser i bSDD och prövar det som bär dem (Klasser och värden mot bSDD).", "en": "Looks the model's classes up in bSDD and tries what carries them (Classes and values against bSDD).", "de": "Schlägt die Klassen des Modells in bSDD nach und prüft, was sie trägt (Klassen und Werte gegen bSDD)."},
      "description": "Asks the service of bSDD, with the consent for its host.",
      "parameters": {"type": "object", "properties": {"dictionaries": {"type": ["array", "null"], "items": {"type": "string"}, "description": "what bSDD calls a system without an address, each as system=address"}}, "required": ["dictionaries"], "additionalProperties": false},
      "arguments_sv": {"dictionaries": "vad bSDD kallar ett system utan adress, var och en som system=adress"},
      "example": {"dictionaries": ["CoClass=https://identifier.buildingsmart.org/uri/example/example/1.0"]}
    },
    {
      "address": "check.class_edition",
      "for": ["model"],
      "needs": [],
      "covers": ["check:class-edition"],
      "summary": {"sv": "Prövar modellens klasser mot en annan utgåva av samma system, ur en egen tabell (Ny utgåva av klassifikationen).", "en": "Tries the model's classes against another edition of the same system, from a table of one's own (A new edition of the classification).", "de": "Prüft die Klassen des Modells gegen eine andere Ausgabe desselben Systems aus einer eigenen Tabelle (Neue Ausgabe der Klassifikation)."},
      "description": "Changes no class.",
      "parameters": {"type": "object", "properties": {"edition": {"type": "string", "description": "the table with the other edition, by id or name"}, "system": {"type": ["string", "null"], "description": "the model's classification system, when it has several"}}, "required": ["edition", "system"], "additionalProperties": false},
      "arguments_sv": {"edition": "tabellen med den andra utgåvan, med id eller namn", "system": "modellens klassifikationssystem, när den har flera"},
      "example": {"edition": "Klasser 2026", "system": null}
    },
    {
      "address": "check.ventilation",
      "for": ["model"],
      "needs": [],
      "covers": ["check:ventilation"],
      "summary": {"sv": "Säger om byggnaden behöver OVK, hur ofta och när nästa ska göras, för varje ventilationssystem (Ventilationskontroll, OVK).", "en": "Says whether the building needs the mandatory ventilation control, how often and when the next is due, for each ventilation system (Ventilation control, OVK).", "de": "Sagt, ob das Gebäude die in Schweden vorgeschriebene Lüftungskontrolle braucht, wie oft und wann die nächste fällig ist, für jedes Lüftungssystem (Lüftungskontrolle, OVK)."},
      "description": "Swedish law. What is left out is taken from what the person has said on the card. Nothing is kept.",
      "parameters": {"type": "object", "properties": {"building": {"type": ["string", "null"], "enum": ["small", "care", "other", "farm", "industry", "defence"], "description": "what the building is: small (one or two dwellings), care (school, health care), other"}, "system": {"type": ["string", "null"], "enum": ["S", "F", "FX", "FT", "FTX"], "description": "how it is ventilated"}, "last": {"type": ["string", "null"], "description": "the day of the last control, YYYY-MM-DD"}, "due": {"type": ["string", "null"], "description": "the day it was to be made by, YYYY-MM-DD"}, "later": {"type": ["string", "null"], "description": "the later day the municipality has decided, YYYY-MM-DD"}, "named": {"type": ["string", "null"], "description": "one of the model's ventilation systems, by name or GlobalId; left out, each of them"}}, "required": ["building", "system", "last", "due", "later", "named"], "additionalProperties": false},
      "arguments_sv": {"building": "vad byggnaden är: small (en- eller tvåbostadshus), care (skola, vård), other (annat)", "system": "hur den ventileras", "last": "dagen för den senaste kontrollen, ÅÅÅÅ-MM-DD", "due": "dagen då den skulle ha varit gjord, ÅÅÅÅ-MM-DD", "later": "den senare dag som kommunen har beslutat, ÅÅÅÅ-MM-DD", "named": "ett av modellens ventilationssystem, med namn eller GlobalId; utelämnat: vart och ett"},
      "example": {"building": "care", "system": "FTX", "last": "2024-05-01"}
    },
    {
      "address": "check.plan_fit",
      "for": ["model"],
      "needs": [],
      "covers": ["check:plan-check"],
      "summary": {"sv": "Prövar byggnaden mot en detaljplan: användning, höjder, areor, prickmark och avstånd (Pröva mot detaljplanen).", "en": "Tries the building against a detailed plan: use, heights, areas, land not to be built on and distances (Check against the detailed plan).", "de": "Prüft das Gebäude gegen einen Bebauungsplan: Nutzung, Höhen, Flächen, nicht überbaubare Flächen und Abstände (Prüfung gegen den Bebauungsplan)."},
      "description": "Swedish plans of the workspace. A provision the app cannot measure is told in untried. The building board decides.",
      "parameters": {"type": "object", "properties": {"plan": {"type": ["string", "null"], "description": "the plan, by id or name; left out, the one that holds the place"}, "complement": {"type": ["boolean", "null"], "description": "also as a complementary building without a permit (false)"}}, "required": ["plan", "complement"], "additionalProperties": false},
      "arguments_sv": {"plan": "planen, med id eller namn; utelämnad den som gäller på platsen", "complement": "också som komplementbyggnad utan bygglov (false)"},
      "example": {"plan": "Kvarteret Provet", "complement": false}
    },
    {
      "address": "check.site_trial",
      "for": ["model"],
      "needs": [],
      "covers": ["check:site-trial"],
      "summary": {"sv": "Provar byggnaden på en plats mot planen, kartlagren och husen runt om (Prova en plats).", "en": "Tries the building on a spot against the plan, the map layers and the buildings around (Try a place).", "de": "Probiert das Gebäude an einem Ort gegen den Plan, die Kartenebenen und die Häuser ringsum aus (Standort ausprobieren)."},
      "description": "The model is not moved.",
      "parameters": {"type": "object", "properties": {"east": {"type": "number", "minimum": 200000, "maximum": 1000000, "description": "east in SWEREF 99 TM (m)"}, "north": {"type": "number", "minimum": 6000000, "maximum": 7800000, "description": "north in SWEREF 99 TM (m)"}, "turn": {"type": ["number", "null"], "minimum": -360, "maximum": 360, "description": "turned so many degrees (0)"}}, "required": ["east", "north", "turn"], "additionalProperties": false},
      "arguments_sv": {"east": "öst i SWEREF 99 TM (m)", "north": "nord i SWEREF 99 TM (m)", "turn": "vriden så många grader (0)"},
      "example": {"east": 674030, "north": 6580040, "turn": 15}
    },
    {
      "address": "check.rules",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["check:rules"],
      "summary": {"sv": "Prövar modellen mot byggreglerna: tillgänglighet, säkerhet och brand, regel för regel (Regler med paragraf).", "en": "Tries the model against the building rules: access, safety and fire, rule by rule (Rules with their section).", "de": "Prüft das Modell Regel für Regel gegen die Bauvorschriften: Barrierefreiheit, Sicherheit und Brandschutz (Regeln mit Fundstelle)."},
      "description": "The rules of the workspace's country and edition. Without rules in the app the measures are given and nothing is held against them.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.permit",
      "for": ["model"],
      "needs": [],
      "covers": ["check:permit"],
      "summary": {"sv": "Prövar om modellen har det som behövs för ett bygglov (Redo för bygglov).", "en": "Tries whether the model has what a building permit needs (Ready for a building permit).", "de": "Prüft, ob das Modell hat, was ein Bauantrag braucht (Bereit für den Bauantrag)."},
      "description": "The app's IDS for permits, the schema, the georeference and the place. A support, no decision.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.received_package",
      "for": ["model"],
      "needs": [],
      "covers": ["check:permit-review"],
      "summary": {"sv": "Prövar filerna i ett mottaget ansökningspaket mot innehållsförteckningen (Granska lovmodellen).", "en": "Tries the files of a received application's package against its list of contents (Review the permit model).", "de": "Prüft die Dateien eines eingegangenen Antragspakets gegen das Inhaltsverzeichnis (Genehmigungsmodell prüfen)."},
      "description": "What has changed since an earlier submission is told by compare_versions. The decision is the committee's, on the card.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.control_plan",
      "for": ["model"],
      "needs": [],
      "covers": ["check:control-plan"],
      "summary": {"sv": "Prövar vad kontrollplanen saknar: vem, metod, krav, underlag, organisation och intyg (Kontrollplan).", "en": "Tries what the control plan lacks: who, method, requirement, documents, organisation and certificates (Control plan).", "de": "Prüft, was dem Kontrollplan fehlt: wer, Methode, Anforderung, Unterlagen, Organisation und Nachweise (Kontrollplan)."},
      "description": "Makes no point and sets no status: a person does.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "check.as_built",
      "for": ["model"],
      "needs": [],
      "covers": ["check:as-built"],
      "summary": {"sv": "Jämför det byggda med den version som fick bygglov: läge, areor, höjder och element (Byggt enligt lovet).", "en": "Compares what was built with the version the permit was granted for: place, areas, heights and elements (Built as permitted).", "de": "Vergleicht das Gebaute mit der genehmigten Version: Lage, Flächen, Höhen und Elemente (Wie genehmigt gebaut)."},
      "description": "The dataset is the model as built.",
      "parameters": {"type": "object", "properties": {"approved": {"type": "string", "description": "the model the permit was granted for, by id or name"}}, "required": ["approved"], "additionalProperties": false},
      "arguments_sv": {"approved": "modellen som bygglovet gavs för, med id eller namn"},
      "example": {"approved": "Beviljad modell"}
    },
    {
      "address": "check.norway",
      "for": ["model"],
      "needs": [],
      "covers": ["check:norway-check"],
      "summary": {"sv": "Prövar byggnaden mot norska regler: höjd, planens höjder, avstånd till gränsen och det som får byggas utan ansökan (Pröva mot plan- og bygningsloven).", "en": "Tries the building against Norwegian rules: height, the plan's heights, the distance to the boundary and what may be built without an application (Check against plan- og bygningsloven).", "de": "Prüft das Gebäude gegen norwegische Regeln: Höhe, Höhen im Plan, Abstand zur Grenze und was ohne Antrag gebaut werden darf (Prüfung gegen das norwegische Baugesetz)."},
      "description": "A building larger than what may be built without an application is told as info.",
      "parameters": {"type": "object", "properties": {"fetch": {"type": ["boolean", "null"], "description": "also fetch the property boundaries, with the consent for the net (false)"}}, "required": ["fetch"], "additionalProperties": false},
      "arguments_sv": {"fetch": "hämta också fastighetsgränserna, med samtycke till nätet (false)"},
      "example": {"fetch": false}
    },
    {
      "address": "check.germany",
      "for": ["model"],
      "needs": [],
      "covers": ["check:germany-check"],
      "summary": {"sv": "Prövar byggnaden mot Bebauungsplan, BauNVO och delstatens krav på avstånd (Pröva mot Bebauungsplan och Bauordnung).", "en": "Tries the building against the Bebauungsplan, BauNVO and the state's distances (Check against the Bebauungsplan and the Bauordnung).", "de": "Prüft das Gebäude gegen den Bebauungsplan, die BauNVO und die Abstandsflächen des Landes (Prüfung gegen Bebauungsplan und Bauordnung)."},
      "description": "What is left out is taken from what the person has said on the card.",
      "parameters": {"type": "object", "properties": {"plot": {"type": ["number", "null"], "minimum": 0, "description": "the plot's area (m²)"}, "side": {"type": ["number", "null"], "minimum": 0, "description": "garages, parking and other side areas (m²)"}, "zone": {"type": ["string", "null"], "enum": ["other", "trade"], "description": "the kind of area: trade (Gewerbe- or Industriegebiet) or other"}, "law": {"type": ["string", "null"], "enum": ["34"], "description": "34 when no Bebauungsplan rules the distances and the place lies in a built-up part (BauGB § 34)"}, "day": {"type": ["string", "null"], "pattern": "^\\d{4}-\\d{2}-\\d{2}$", "description": "the day of the case (YYYY-MM-DD); else the one kept with the model, or today"}, "fetch": {"type": ["boolean", "null"], "description": "also fetch the parcels, and with law 34 the buildings round it, with the consent for the net (false)"}}, "required": ["plot", "side", "zone", "law", "day", "fetch"], "additionalProperties": false},
      "arguments_sv": {"plot": "tomtens area (m²)", "side": "garage, parkering och biytor (m²)", "zone": "områdets slag: trade (Gewerbe- eller Industriegebiet) eller other", "law": "34 när ingen Bebauungsplan bestämmer avstånden och platsen ligger i bebyggt område (BauGB § 34)", "day": "ärendets dag (ÅÅÅÅ-MM-DD); annars den som är sparad med modellen, eller i dag", "fetch": "hämta också fastigheterna, och med law 34 byggnaderna runt om, med samtycke till nätet (false)"},
      "example": {"plot": 800, "zone": "other"}
    },
    {
      "address": "check.floor_area",
      "for": ["model"],
      "needs": [],
      "covers": ["check:floor-area-dk", "check:floor-area-fi", "check:floor-area-ax", "check:floor-area-fo", "check:floor-area-gl"],
      "summary": {"sv": "Prövar byggnadens yta mot byggrätten i Danmark, Finland, Åland, Färöarna eller Grönland (Bebyggelsesprocent, Våningsyta, Byggrätt).", "en": "Tries the building's floor area against the building right in Denmark, Finland, Åland, the Faroe Islands or Greenland (Floor area).", "de": "Prüft die Geschossfläche des Gebäudes gegen das Baurecht in Dänemark, Finnland, auf Åland, den Färöern oder in Grönland (Geschossfläche)."},
      "description": "What is left out is taken from what the person has said on the card.",
      "parameters": {"type": "object", "properties": {"country": {"type": ["string", "null"], "enum": ["DK", "FI", "AX", "FO", "GL"], "description": "whose rules, when the workspace shows several"}, "kind": {"type": ["string", "null"], "enum": ["etage", "row", "semi", "detached", "summer", "other"], "description": "what is built (Denmark, Faroe Islands; etage or other in Greenland)"}, "plot": {"type": ["number", "null"], "minimum": 0, "description": "the plot's area (m²)"}, "allowed": {"type": ["number", "null"], "minimum": 0, "description": "what the plan allows: percent in Denmark and the Faroe Islands, else m²"}, "others": {"type": ["number", "null"], "minimum": 0, "description": "other buildings on the plot (m²)"}, "homes": {"type": ["integer", "null"], "minimum": 0, "description": "the number of dwellings"}}, "required": ["country", "kind", "plot", "allowed", "others", "homes"], "additionalProperties": false},
      "arguments_sv": {"country": "vilket lands regler, när arbetsytan visar flera", "kind": "vad som byggs (Danmark, Färöarna; etage eller other på Grönland)", "plot": "tomtens yta (m²)", "allowed": "det planen tillåter: procent i Danmark och Färöarna, annars m²", "others": "andra byggnader på tomten (m²)", "homes": "antalet bostäder"},
      "example": {"kind": "detached", "plot": 800}
    },
    {
      "address": "check.bridge_list",
      "for": ["model"],
      "needs": [],
      "covers": ["check:bridge-list"],
      "summary": {"sv": "Prövar om varje objekt har brolistans 19 uppgifter och om de kan stämma (Trafikverkets brolista).", "en": "Tries whether each object has the bridge list's 19 facts and whether they can be right (The Swedish Transport Administration's bridge list).", "de": "Prüft, ob jedes Objekt die 19 Angaben der Brückenliste hat und ob sie stimmen können (Brückenliste der schwedischen Verkehrsverwaltung)."},
      "description": "Reads what is written in the model, not what is filled in on the card.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.model_board",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:board"],
      "summary": {"sv": "Samlar modellens nyckeltal: byggdelar, areor, kontroller, ärenden, klimat, kostnad och tid (Instrumentpanel).", "en": "Gathers a model's key figures: elements, areas, checks, issues, climate, cost and time (Dashboard).", "de": "Sammelt die Kennzahlen des Modells: Bauteile, Flächen, Prüfungen, Issues, Klima, Kosten und Zeit (Dashboard)."},
      "description": "Nothing is counted anew: every figure is what its own tool gives, and a part without a figure stands in untried with what is missing.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.road_quantities",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:road"],
      "summary": {"sv": "Delar en vägs mängder per sträcka längs linjen (Mängder längs väg).", "en": "Divides a road's quantities by stretches along its line (Quantities along the road).", "de": "Teilt die Mengen einer Straße nach Abschnitten entlang der Trasse auf (Mengen entlang der Straße)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"step": {"type": ["integer", "null"], "enum": [20, 50, 100, 0], "description": "metres to a stretch, 0 for the road's own parts (20)"}, "by": {"type": ["string", "null"], "enum": ["namn", "typnamn", "material"], "description": "what the rows are divided by: namn (name), typnamn (type) or material"}, "measured": {"type": ["boolean", "null"], "description": "measure the shapes instead of taking the file's quantities (false)"}}, "required": ["step", "by", "measured"], "additionalProperties": false},
      "arguments_sv": {"step": "meter per sträcka, 0 för vägens egna delar (20)", "by": "vad raderna delas efter: namn, typnamn eller material", "measured": "mät formerna i stället för att ta filens mängder (false)"},
      "example": {"step": 50, "by": "typnamn"}
    },
    {
      "address": "analysis.areas",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:areas"],
      "summary": {"sv": "Summerar rummens och våningarnas areor (Areor).", "en": "Sums the areas of the rooms and storeys (Areas).", "de": "Summiert die Flächen der Räume und Geschosse (Flächen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"by": {"type": ["string", "null"], "enum": ["storeys", "rooms", "measured", "measured_rooms", "summary", "living"], "description": "storeys or rooms by what the file says, measured or measured_rooms on the shapes, summary (Sweden: building area BYA, gross area BTA and open area OPA, the numbers of the site plan), or living (the German living area)"}, "unheated": {"type": ["boolean", "null"], "description": "when measured, count a room without a temperature as unheated (false)"}}, "required": ["by", "unheated"], "additionalProperties": false},
      "arguments_sv": {"by": "storeys (våningar) eller rooms (rum) enligt filen, measured eller measured_rooms uppmätt på formerna, summary (Sverige: byggnadsarea BYA, bruttoarea BTA och öppenarea OPA, samma tal som i situationsplanen), eller living (tysk boarea)", "unheated": "vid mätning räknas ett rum utan temperatur som ouppvärmt (false)"},
      "example": {"by": "rooms"}
    },
    {
      "address": "analysis.energy_difference",
      "for": ["model"],
      "needs": [],
      "covers": ["energy-difference:Electricity", "energy-difference:Heat"],
      "summary": {"sv": "Räknar skillnaden mellan uppmätt och simulerad energi per månad och år (Förbrukning i Loggbok).", "en": "Works out the difference between measured and simulated energy by the month and the year (Consumption in the Logbook).", "de": "Berechnet den Unterschied zwischen gemessener und simulierter Energie je Monat und Jahr (Verbrauch im Logbuch)."},
      "description": "One row for each year and month that both the measured and the simulated series of the building or meter have, electricity and heat each, in kWh and in per cent of the simulated. A year without a value of its own on both sides is the sum of the months both have; the months and years left out are told in untried. It says nothing of what is good or bad.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.energy",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:energy"],
      "summary": {"sv": "Räknar klimatskalets U-värden och energin mot landets regler (Energi).", "en": "Reckons the envelope's U-values and the energy against the country's rules (Energy).", "de": "Berechnet die U-Werte der Gebäudehülle und die Energie gegen die Regeln des Landes (Energie)."},
      "description": "What the person has written in the tool and is kept with the model holds where no argument is given; nothing is kept from here. The views beside parts and elements are for the countries whose rules have them, number for Sweden.",
      "parameters": {"type": "object", "properties": {"by": {"type": ["string", "null"], "enum": ["parts", "elements", "number", "frame", "windows", "loss", "change", "summer", "transmission", "measures", "supply"], "description": "what is reckoned: Um by building part or element, the energy performance number, or a view of another country's rules (parts)"}, "edition": {"type": ["string", "null"], "enum": ["bfs2026", "bbr29"], "description": "the Swedish rules; left out, those that hold on the case's day"}, "building": {"type": ["string", "null"], "enum": ["house1", "house2", "multi", "premises", "small"], "description": "the kind of building Um is held to (multi)"}, "bridges": {"type": ["number", "null"], "minimum": 0, "description": "the loss of the thermal bridges (W/K)"}, "heated_area": {"type": ["number", "null"], "minimum": 0, "description": "the heated area for number (m²); left out, measured"}, "category": {"type": ["string", "null"], "enum": ["house", "multi", "office", "education", "hospital", "lodging", "sport", "retail", "other"], "description": "the use of the building, for number"}, "table": {"type": ["integer", "null"], "enum": [1, 2, 3, 7], "description": "the table of limits, for number: 1 a new building, 2 a new zero-emission building, 3 an altered or existing one, 7 an existing building of premises from 2030"}, "publicly_owned": {"type": ["boolean", "null"], "description": "whether a public body owns the building, for number"}, "municipality": {"type": ["string", "null"], "description": "the municipality, for number"}, "electricity": {"type": ["number", "null"], "minimum": 0, "description": "electricity bought in a year (kWh), for number"}, "district_heating": {"type": ["number", "null"], "minimum": 0, "description": "district heating in a year (kWh), for number"}, "district_cooling": {"type": ["number", "null"], "minimum": 0, "description": "district cooling in a year (kWh), for number"}, "biofuel": {"type": ["number", "null"], "minimum": 0, "description": "renewable fuels in a year (kWh), for number"}, "fossil": {"type": ["number", "null"], "minimum": 0, "description": "fossil fuels in a year (kWh), for number"}}, "required": ["by", "edition", "building", "bridges", "heated_area", "category", "table", "publicly_owned", "municipality", "electricity", "district_heating", "district_cooling", "biofuel", "fossil"], "additionalProperties": false},
      "arguments_sv": {"by": "vad som räknas: Um per byggnadsdel (parts) eller objekt (elements), energiprestandatalet (number), eller en vy för ett annat lands regler", "edition": "de svenska reglerna; utelämnade de som gäller ärendets dag", "building": "byggnadsslaget som Um hålls mot (multi)", "bridges": "köldbryggornas förlust (W/K)", "heated_area": "uppvärmd area för number (m²); utelämnad uppmätt", "category": "byggnadens användning, för number", "table": "tabellen med gränsvärden, för number: 1 ny byggnad, 2 ny nollutsläppsbyggnad, 3 ändrad eller befintlig, 7 befintlig lokalbyggnad från 2030", "publicly_owned": "om ett offentligt organ äger byggnaden, för number", "municipality": "kommunen, för number", "electricity": "köpt el per år (kWh), för number", "district_heating": "fjärrvärme per år (kWh), för number", "district_cooling": "fjärrkyla per år (kWh), för number", "biofuel": "förnybara bränslen per år (kWh), för number", "fossil": "fossila bränslen per år (kWh), för number"},
      "example": {"by": "parts", "building": "multi"}
    },
    {
      "address": "analysis.building",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:building", "ways:exit"],
      "summary": {"sv": "Räknar dagsljus, utrymningsavstånd, ventilation, efterklang, värme, kyla, solceller eller soltimmar (Byggnadsanalys).", "en": "Reckons daylight, distances for escape, ventilation, reverberation, heating, cooling, solar cells or hours of sun (Building analysis).", "de": "Berechnet Tageslicht, Rettungsweglängen, Lüftung, Nachhall, Heizung, Kühlung, Solarzellen oder Sonnenstunden (Gebäudeanalyse)."},
      "description": "What the person has written in the tool and is kept with the model holds where no argument is given; nothing is kept from here.",
      "parameters": {"type": "object", "properties": {"kind": {"type": "string", "enum": ["daylight", "escape", "air", "reverberation", "heat", "cooling", "solar", "sun"], "description": "which analysis"}, "place": {"type": ["string", "null"], "description": "the place of the winter temperature or the sun, for heat and solar"}, "day": {"type": ["string", "null"], "description": "the day, YYYY-MM-DD, for sun and cooling"}, "start": {"type": ["string", "null"], "description": "the hours of sun from this time, HH:MM"}, "end": {"type": ["string", "null"], "description": "the hours of sun to this time, HH:MM"}, "use": {"type": ["string", "null"], "enum": ["dwelling", "work"], "description": "what the rooms are used for, for air"}, "occupancy": {"type": ["string", "null"], "description": "the occupancy class of the rules, for escape"}, "sprinklers": {"type": ["boolean", "null"], "description": "whether there are sprinklers, for escape"}, "room_height": {"type": ["number", "null"], "minimum": 0, "description": "the height of the rooms (m), for escape"}, "transmittance": {"type": ["number", "null"], "minimum": 0, "maximum": 1, "description": "the light the glass lets through, for daylight"}, "target": {"type": ["number", "null"], "minimum": 0, "description": "the reverberation time aimed at (s)"}, "indoor": {"type": ["number", "null"], "description": "the temperature indoors (°C), for heat"}, "airflow": {"type": ["number", "null"], "minimum": 0, "description": "the air exchanged (l/s), for heat"}, "recovery": {"type": ["number", "null"], "minimum": 0, "maximum": 100, "description": "the heat recovered from the air (%), for heat"}}, "required": ["kind", "place", "day", "start", "end", "use", "occupancy", "sprinklers", "room_height", "transmittance", "target", "indoor", "airflow", "recovery"], "additionalProperties": false},
      "arguments_sv": {"kind": "vilken analys", "place": "orten för vintertemperaturen eller solen, för heat och solar", "day": "dagen, ÅÅÅÅ-MM-DD, för sun och cooling", "start": "soltimmarna från den här tiden, TT:MM", "end": "soltimmarna till den här tiden, TT:MM", "use": "vad rummen används till, för air", "occupancy": "reglernas verksamhetsklass, för escape", "sprinklers": "om det finns sprinkler, för escape", "room_height": "rummens höjd (m), för escape", "transmittance": "ljuset som glaset släpper igenom, för daylight", "target": "efterklangstiden som eftersträvas (s)", "indoor": "temperaturen inne (°C), för heat", "airflow": "luften som byts (l/s), för heat", "recovery": "värmen som återvinns ur luften (%), för heat"},
      "example": {"kind": "daylight"}
    },
    {
      "address": "analysis.way",
      "for": ["model"],
      "needs": [],
      "covers": ["ways:between"],
      "summary": {"sv": "Mäter kortaste gångvägen mellan två platser, med trappa eller hiss, och den trängsta punkten (Gångvägar).", "en": "Measures the shortest walk between two places, by stairs or lift, and its narrowest point (Walking routes).", "de": "Misst den kürzesten Gehweg zwischen zwei Orten, über Treppe oder Aufzug, und die engste Stelle (Gehwege)."},
      "description": "One row for each part of the way on a storey, with what it goes on by. A lift is used only between the storeys the model shows that it reaches; the others are told in untried. Only the walk is counted, not the wait or the ride. It is no way of escape: analysis.building with escape is, and never takes a lift.",
      "parameters": {"type": "object", "properties": {"start": {"type": "array", "items": {"type": "number"}, "description": "where the way begins in the model, [x, y, z] with z the floor's height (m)"}, "end": {"type": "array", "items": {"type": "number"}, "description": "where the way ends, in the same way"}, "width": {"type": ["number", "null"], "minimum": 0.1, "maximum": 10, "description": "the least free width looked for (0.6 m, the app's own value)"}, "lift": {"type": ["boolean", "null"], "description": "false keeps to the stairs (true)"}}, "required": ["start", "end", "width", "lift"], "additionalProperties": false},
      "arguments_sv": {"start": "där vägen börjar i modellen, [x, y, z] med z som golvets höjd (m)", "end": "där vägen slutar, på samma sätt", "width": "den minsta fria bredd som söks (0,6 m, appens eget värde)", "lift": "false håller sig till trapporna (true)"},
      "example": {"start": [1, 4, 0], "end": [7, 4, 3]}
    },
    {
      "address": "analysis.quantity_list",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:list"],
      "summary": {"sv": "Listar varje mängd som filen anger, summerad per klass (Mängdlista).", "en": "Lists every quantity the file states, summed by class (Quantity list).", "de": "Listet jede in der Datei angegebene Menge auf, summiert je Klasse (Mengenliste)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.schedule",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:schedule"],
      "summary": {"sv": "Gör en förteckning, som dörrar, fönster eller rum (Förteckning).", "en": "Makes a schedule, such as doors, windows or rooms (Schedule).", "de": "Erstellt eine Liste, etwa der Türen, Fenster oder Räume (Bauteilliste)."},
      "description": "The definition used is among the facts, to change and give back. With grandTotal in it the last row is the sum of the others; a dataset made of the answer (create_dataset, kind analysis) is without that row.",
      "parameters": {"type": "object", "properties": {"template": {"type": ["string", "null"], "enum": ["doors", "windows", "rooms", "walls", "materials", "finishes", "finishbuy", "members", "cutting", "bars", "pipes", "ducts", "installations", "installorder", "pipecut", "ductcut", "strata", "alongline", "roadequipment", "provisions"], "description": "one of the app's schedules (doors)"}, "definition": {"type": ["string", "null"], "description": "a definition of your own as JSON, in place of a template"}}, "required": ["template", "definition"], "additionalProperties": false},
      "arguments_sv": {"template": "en av appens förteckningar (doors)", "definition": "en egen definition som JSON, i stället för en mall"},
      "example": {"template": "rooms"}
    },
    {
      "address": "analysis.waste_inventory",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:inventory"],
      "summary": {"sv": "Räknar vad som kan återanvändas, avfall per fraktion och farliga ämnen (Materialinventering).", "en": "Counts what can be reused, waste by fraction and hazardous substances (Material inventory).", "de": "Zählt, was wiederverwendet werden kann, Abfall je Fraktion und gefährliche Stoffe (Materialinventar)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"view": {"type": ["string", "null"], "enum": ["reuse", "fractions", "layers", "hazards", "flow", "elements"], "description": "what is shown: products to reuse, waste by fraction or by layer, hazardous substances, before and after, or every element (reuse)"}, "measure": {"type": ["string", "null"], "enum": ["mass", "volume", "per_area"], "description": "what flow counts (mass)"}}, "required": ["view", "measure"], "additionalProperties": false},
      "arguments_sv": {"view": "vad som visas: reuse (återanvändning), fractions (fraktioner), layers (skikt), hazards (farliga ämnen), flow (före och efter) eller elements (alla byggdelar)", "measure": "vad flow räknar: mass (massa), volume (volym) eller per_area (per area)"},
      "example": {"view": "fractions"}
    },
    {
      "address": "analysis.service_life",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:service"],
      "summary": {"sv": "Räknar när byggdelarna byts, av deras livslängder (Livslängd och byten).", "en": "Counts when the elements are replaced, by their service lives (Service life and replacements).", "de": "Berechnet aus den Nutzungsdauern, wann die Bauteile ausgetauscht werden (Nutzungsdauer und Austausch)."},
      "description": "How long an element lasts is what the model says, ServiceLifeDuration of Pset_ServiceLife, and it can be written there with set_properties (change_model) as {\"set_point\": \"P25Y\"} for 25 years; what the person has written in the tool holds before it. The app has no service lives of its own: ask the person, or take them from a table of theirs. An element without one is listed without a year.",
      "parameters": {"type": "object", "properties": {"start": {"type": ["integer", "null"], "minimum": 1000, "maximum": 3000, "description": "the first year; left out, this year or the one kept"}, "years": {"type": ["integer", "null"], "minimum": 1, "maximum": 500, "description": "how many years are counted (50)"}}, "required": ["start", "years"], "additionalProperties": false},
      "arguments_sv": {"start": "det första året; utelämnat i år eller det som sparats", "years": "hur många år som räknas (50)"},
      "example": {"start": 2026, "years": 50}
    },
    {
      "address": "analysis.air_flow",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:air"],
      "summary": {"sv": "Räknar flöde och hastighet i kanalerna av donens flöden (Luftflöde).", "en": "Reckons the flow and the velocity in the ducts by the terminals' flows (Air flow).", "de": "Berechnet Volumenstrom und Geschwindigkeit in den Kanälen aus den Luftmengen der Auslässe (Luftvolumenstrom)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"velocity": {"type": ["number", "null"], "minimum": 0.1, "maximum": 100, "description": "the highest velocity allowed (m/s); left out, the model's"}, "source": {"type": ["string", "null"], "description": "where the highest velocity is from"}}, "required": ["velocity", "source"], "additionalProperties": false},
      "arguments_sv": {"velocity": "högsta tillåtna hastighet (m/s); utelämnad modellens", "source": "varifrån den högsta hastigheten kommer"},
      "example": {"velocity": 5, "source": "Projektets krav"}
    },
    {
      "address": "analysis.pressure_drop",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:pressure"],
      "summary": {"sv": "Räknar tryckfallet genom kanaler eller rör, del för del (Tryckfall).", "en": "Reckons the pressure drop through ducts or pipes, part by part (Pressure drop).", "de": "Berechnet den Druckverlust durch Kanäle oder Rohre, Teil für Teil (Druckverlust)."},
      "description": "Losses the person has written in the tool hold here too.",
      "parameters": {"type": "object", "properties": {"medium": {"type": ["string", "null"], "enum": ["air", "water"], "description": "what flows; left out, air when the model has ducts"}, "temperature": {"type": ["number", "null"], "minimum": -50, "maximum": 100, "description": "its temperature (°C)"}, "density": {"type": ["number", "null"], "minimum": 0.01, "maximum": 5000, "description": "its density (kg/m³), with the viscosity in place of the temperature"}, "viscosity": {"type": ["number", "null"], "minimum": 0.01, "maximum": 1000, "description": "its kinematic viscosity (mm²/s)"}, "roughness": {"type": ["number", "null"], "minimum": 0, "maximum": 10, "description": "the roughness of the inside (mm)"}}, "required": ["medium", "temperature", "density", "viscosity", "roughness"], "additionalProperties": false},
      "arguments_sv": {"medium": "vad som strömmar; utelämnat luft (air) när modellen har kanaler, annars water (vatten)", "temperature": "temperaturen (°C)", "density": "densiteten (kg/m³), med viskositeten i stället för temperaturen", "viscosity": "den kinematiska viskositeten (mm²/s)", "roughness": "insidans råhet (mm)"},
      "example": {"medium": "air", "temperature": 20, "roughness": 0.15}
    },
    {
      "address": "analysis.duct_sound",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:sound"],
      "summary": {"sv": "Räknar ljudet från ventilationen i varje rum (Ljud).", "en": "Reckons the sound of the ventilation in each room (Sound).", "de": "Berechnet den Schall der Lüftung in jedem Raum (Schall)."},
      "description": "Sound data the person has written in the tool hold here too.",
      "parameters": {"type": "object", "properties": {"reverberation": {"type": ["number", "null"], "minimum": 0.05, "maximum": 20, "description": "the rooms' reverberation time (s)"}, "distance": {"type": ["number", "null"], "minimum": 0.1, "maximum": 50, "description": "how far from the terminal the listener is (m)"}, "highest": {"type": ["number", "null"], "minimum": 1, "maximum": 120, "description": "the highest level allowed, dB(A)"}, "source": {"type": ["string", "null"], "description": "where the figures are from"}}, "required": ["reverberation", "distance", "highest", "source"], "additionalProperties": false},
      "arguments_sv": {"reverberation": "rummens efterklangstid (s)", "distance": "hur långt från donet lyssnaren är (m)", "highest": "högsta tillåtna nivå, dB(A)", "source": "varifrån talen kommer"},
      "example": {"reverberation": 0.5, "highest": 30, "source": "Projektets krav"}
    },
    {
      "address": "analysis.electrical_load",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:electric"],
      "summary": {"sv": "Räknar last, ström och spänningsfall för varje grupp (Elgrupper).", "en": "Reckons the load, the current and the voltage drop of each circuit (Circuits).", "de": "Berechnet Last, Strom und Spannungsfall für jeden Stromkreis (Stromkreise)."},
      "description": "Conductors the person has written in the tool hold here too.",
      "parameters": {"type": "object", "properties": {"voltage": {"type": ["number", "null"], "minimum": 1, "maximum": 100000, "description": "the phase voltage (V)"}, "phases": {"type": ["integer", "null"], "enum": [1, 3], "description": "the phases of the circuits that do not say"}, "outlet": {"type": ["number", "null"], "minimum": 0.1, "maximum": 100000, "description": "the load of an outlet (W)"}, "temperature": {"type": ["number", "null"], "minimum": -50, "maximum": 250, "description": "the temperature of the conductors (°C)"}, "highest_drop": {"type": ["number", "null"], "minimum": 0.01, "maximum": 100, "description": "the highest voltage drop allowed (%)"}, "source": {"type": ["string", "null"], "description": "where the figures are from"}}, "required": ["voltage", "phases", "outlet", "temperature", "highest_drop", "source"], "additionalProperties": false},
      "arguments_sv": {"voltage": "fasspänningen (V)", "phases": "faserna i grupper som inte anger dem", "outlet": "lasten per uttag (W)", "temperature": "ledarnas temperatur (°C)", "highest_drop": "högsta tillåtna spänningsfall (%)", "source": "varifrån talen kommer"},
      "example": {"voltage": 230, "phases": 1, "highest_drop": 4, "source": "Projektets krav"}
    },
    {
      "address": "analysis.water_way",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:runoff"],
      "summary": {"sv": "Visar vart vattnet rinner på marken, från en plats eller för hela ytan (Vattnets väg).", "en": "Shows where the water runs on the ground, from a place or for the whole surface (The water's way).", "de": "Zeigt, wohin das Wasser auf dem Gelände läuft, von einem Ort oder für die ganze Fläche (Wasserabfluss)."},
      "description": "Without x and y every place the water ends in is listed.",
      "parameters": {"type": "object", "properties": {"ground": {"type": ["string", "null"], "description": "the ground's name or id; left out, the first"}, "fill": {"type": ["number", "null"], "minimum": 0, "maximum": 100, "description": "the depth of a hollow that is filled (m)"}, "x": {"type": ["number", "null"], "description": "x of the place in the model (m)"}, "y": {"type": ["number", "null"], "description": "y of the place in the model (m)"}}, "required": ["ground", "fill", "x", "y"], "additionalProperties": false},
      "arguments_sv": {"ground": "markens namn eller id; utelämnat den första", "fill": "djupet på en svacka som fylls (m)", "x": "platsens x i modellen (m)", "y": "platsens y i modellen (m)"},
      "example": {"x": 10, "y": 5}
    },
    {
      "address": "analysis.properties",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:properties"],
      "summary": {"sv": "Räknar värdena på en egenskap, eller hur ifyllda alla är (Egenskaper).", "en": "Counts the values of a property, or how far all are filled in (Properties).", "de": "Zählt die Werte einer Eigenschaft oder wie weit alle ausgefüllt sind (Eigenschaften)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"set": {"type": ["string", "null"], "description": "the property set, when several have the property"}, "property": {"type": ["string", "null"], "description": "the property; left out, the fill rate of all"}}, "required": ["set", "property"], "additionalProperties": false},
      "arguments_sv": {"set": "egenskapsmängden, när flera har egenskapen", "property": "egenskapen; utelämnad ifyllnadsgraden för alla"},
      "example": {"set": "Pset_WallCommon", "property": "FireRating"}
    },
    {
      "address": "analysis.entity_types",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:entities", "analysis-drawing:entities"],
      "summary": {"sv": "Räknar filens objekt av varje klass (Entiteter).", "en": "Counts the file's objects of each class (Entities).", "de": "Zählt die Objekte der Datei je Klasse (Entitäten)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.drawing_quantities",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-drawing:quantities"],
      "summary": {"sv": "Räknar antal, längd och area i en ritning (Mängder).", "en": "Counts the number, length and area in a drawing (Quantities).", "de": "Berechnet Anzahl, Länge und Fläche in einer Zeichnung (Mengen)."},
      "description": "For DXF drawings.",
      "parameters": {"type": "object", "properties": {"by": {"type": ["string", "null"], "enum": ["layer", "type"], "description": "what the rows are divided by (layer)"}, "then": {"type": ["string", "null"], "enum": ["layer", "type"], "description": "what they are divided by after that"}}, "required": ["by", "then"], "additionalProperties": false},
      "arguments_sv": {"by": "vad raderna delas efter: layer (lager) eller type (typ)", "then": "vad de delas efter sedan"},
      "example": {"by": "layer", "then": "type"}
    },
    {
      "address": "analysis.issue_summary",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:issues"],
      "summary": {"sv": "Räknar projektets sparade ärenden per status, typ eller byggdel (Ärenden).", "en": "Counts the project's saved issues by status, type or element (Issues).", "de": "Zählt die gespeicherten Issues des Projekts nach Status, Typ oder Bauteil (Issues)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"table": {"type": ["string", "null"], "description": "the saved table of issues; left out, the model's own"}, "by": {"type": ["string", "null"], "enum": ["status", "type", "priority", "assigned_to", "element_type", "storey"], "description": "what they are counted by (status)"}, "then": {"type": ["string", "null"], "enum": ["status", "type", "priority", "assigned_to", "element_type", "storey"], "description": "and by after that"}}, "required": ["table", "by", "then"], "additionalProperties": false},
      "arguments_sv": {"table": "den sparade tabellen med ärenden; utelämnad modellens egen", "by": "vad de räknas efter (status)", "then": "och efter det sedan"},
      "example": {"by": "status", "then": "priority"}
    },
    {
      "address": "analysis.spatial_structure",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["analysis-model:structure"],
      "summary": {"sv": "Visar tomten, byggnaden, våningarna och rummen som ett träd (Rumslig struktur).", "en": "Shows the site, the building, the storeys and the rooms as a tree (Spatial structure).", "de": "Zeigt Grundstück, Gebäude, Geschosse und Räume als Baum (Räumliche Struktur)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.property_sets",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["analysis-model:psets"],
      "summary": {"sv": "Gör en tabell av egenskaperna för alla element av en klass (Egenskapsmängder).", "en": "Makes a table of the properties of all elements of a class (Property sets).", "de": "Erstellt eine Tabelle der Eigenschaften aller Elemente einer Klasse (Eigenschaftssätze)."},
      "description": "read_element gives all of one element.",
      "parameters": {"type": "object", "properties": {"ifc_class": {"type": ["string", "null"], "description": "the class, with its subclasses (IfcElement)"}, "quantities": {"type": ["boolean", "null"], "description": "also the quantity sets (false)"}}, "required": ["ifc_class", "quantities"], "additionalProperties": false},
      "arguments_sv": {"ifc_class": "klassen, med dess underklasser (IfcElement)", "quantities": "också mängduppsättningarna (false)"},
      "example": {"ifc_class": "IfcWall", "quantities": true}
    },
    {
      "address": "analysis.ifc_selection",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["analysis-model:select"],
      "summary": {"sv": "Väljer element med ett uttryck i IfcOpenShells urvalsspråk (IFC-urval).", "en": "Selects elements by an expression in IfcOpenShell's selector language (IFC selection).", "de": "Wählt Elemente mit einem Ausdruck in der Auswahlsprache von IfcOpenShell (IFC-Auswahl)."},
      "description": "find_elements is simpler for a class, a name, a storey or a type; this also takes properties, materials and classifications.",
      "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "the expression"}}, "required": ["query"], "additionalProperties": false},
      "arguments_sv": {"query": "uttrycket"},
      "example": {"query": "IfcWall, Pset_WallCommon.IsExternal=TRUE"}
    },
    {
      "address": "analysis.geometry",
      "for": ["model"],
      "needs": ["python"],
      "covers": ["analysis-model:geometry"],
      "summary": {"sv": "Mäter elementens volym, yta och mått på formen (Geometrimått).", "en": "Measures the volume, surface and extents of the elements on their shapes (Geometry measures).", "de": "Misst Volumen, Oberfläche und Maße der Elemente an ihrer Form (Geometriemaße)."},
      "description": "",
      "parameters": {"type": "object", "properties": {"ifc_class": {"type": ["string", "null"], "description": "the class, with its subclasses (IfcElement)"}}, "required": ["ifc_class"], "additionalProperties": false},
      "arguments_sv": {"ifc_class": "klassen, med dess underklasser (IfcElement)"},
      "example": {"ifc_class": "IfcSlab"}
    },
    {
      "address": "analysis.ifc_graph",
      "for": ["model"],
      "needs": [],
      "covers": ["analysis-model:graph"],
      "summary": {"sv": "Läser filen som en graf av objekt och relationer (IFC-graf).", "en": "Reads the file as a graph of objects and relationships (IFC graph).", "de": "Liest die Datei als Graphen aus Objekten und Beziehungen (IFC-Graph)."},
      "description": "No dataset is made: the tool in the app saves the graph.",
      "parameters": {"type": "object", "properties": {"part": {"type": ["string", "null"], "enum": ["nodes", "edges"], "description": "which table (nodes)"}}, "required": ["part"], "additionalProperties": false},
      "arguments_sv": {"part": "vilken tabell: nodes (noder) eller edges (relationer)"},
      "example": {"part": "edges"}
    },
    {
      "address": "analysis.plan_summary",
      "for": ["plan"],
      "needs": [],
      "covers": ["analysis-plan:summary"],
      "summary": {"sv": "Sammanfattar planen: uppgifter, antal bestämmelser och katalogens svar (Sammanfattning).", "en": "Summarises the plan: its facts, the number of provisions and the catalogue's answer (Summary).", "de": "Fasst den Plan zusammen: Angaben, Anzahl der Festsetzungen und die Antwort des Katalogs (Übersicht)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.plan_provisions",
      "for": ["plan"],
      "needs": [],
      "covers": ["analysis-plan:provisions"],
      "summary": {"sv": "Listar planens bestämmelser med läget i katalogen (Bestämmelser).", "en": "Lists the plan's provisions with their standing in the catalogue (Provisions).", "de": "Listet die Festsetzungen des Plans mit ihrem Stand im Katalog auf (Festsetzungen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.plan_areas",
      "for": ["plan"],
      "needs": [],
      "covers": ["analysis-plan:areas"],
      "summary": {"sv": "Summerar planens areor per användning (Areor).", "en": "Sums the plan's areas by use (Areas).", "de": "Summiert die Flächen des Plans je Nutzung (Flächen)."},
      "description": "",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.plan_catalog",
      "for": ["plan"],
      "needs": [],
      "covers": ["analysis-plan:catalog"],
      "summary": {"sv": "Prövar varje bestämmelse mot Boverkets katalog (Katalogkontroll).", "en": "Tries every provision against Boverket's catalogue (Catalogue check).", "de": "Prüft jede Festsetzung gegen den Katalog von Boverket (Katalogabgleich)."},
      "description": "For Swedish detailed plans.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "arguments_sv": {},
      "example": {}
    },
    {
      "address": "analysis.plan_search",
      "for": ["plan"],
      "needs": [],
      "covers": ["analysis-plan:search"],
      "summary": {"sv": "Söker i Boverkets katalog över planbestämmelser (Sök i katalogen).", "en": "Searches Boverket's catalogue of plan provisions (Search the catalogue).", "de": "Sucht im Katalog der Festsetzungen von Boverket (Im Katalog suchen)."},
      "description": "The plan is only read for its country.",
      "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "words of the provision, or its designation"}, "type": {"type": ["string", "null"], "enum": ["anvandning", "egenskap", "administrativ", "overgang"], "description": "the type of provision"}, "land": {"type": ["string", "null"], "enum": ["Kvartersmark", "Allmän plats", "Vattenområde", "Planområdet"], "description": "the kind of land"}, "expired": {"type": ["boolean", "null"], "description": "also provisions no longer in force (false)"}}, "required": ["query", "type", "land", "expired"], "additionalProperties": false},
      "arguments_sv": {"query": "ord i bestämmelsen, eller dess beteckning", "type": "bestämmelsens typ", "land": "slaget av mark", "expired": "också bestämmelser som inte gäller längre (false)"},
      "example": {"query": "nockhöjd", "type": "egenskap"}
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
      const e = entry(name, list); const said = e && /\(([^()]+)\)\.$/.exec(D.require('ui/i18n').inWords(e.summary));
      return said ? said[1] : String(name);
    }
    return { called, ENTRIES: REGISTER.entries, OWN, entry, of };
  });
})();
