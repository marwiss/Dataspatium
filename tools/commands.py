# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write the handbook's page of the app's commands from the register (src/data/command-register.js, B-402 and B-404), so that no
command is described by hand: presets/help/sv/kommandon.md and presets/help/en/kommandon.md. Each command with what it does, whether
it changes something, may ask or sends words away, its tier, its arguments, its answer and an example from the command line. The
register's descriptions are in English, for an AI; the Swedish text of each argument is kept here (SV), and an argument without one
stops the tool. Run tools/wrap_local.py afterwards, as after any change to the help.

Usage, from the repository's root:

    python -I tools/commands.py            write the two pages
    python -I tools/commands.py --check    exit 1 when one of them is not what the register gives
"""
import json
import keyword
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTER = ROOT / "src" / "data" / "command-register.js"
CHECKS = ROOT / "src" / "data" / "check-register.js"
DOC = "kommandon.md"

# What each argument is, in Swedish, by its English text in the register.
SV = {
    "the delivery's number, from list_deliveries": "leveransens nummer, från list_deliveries",
    "what the delivery is; open takes the mark away": "vad leveransen är: received är mottagen, missing saknas, open tar bort markeringen",
    "the day as YYYY-MM-DD; null for today": "dagen som ÅÅÅÅ-MM-DD; null för i dag",
    "the day in the plan": "dagen i planen",
    "the words to look for": "orden att söka efter",
    "dataset ids or exact names, from list_datasets, or null for all": "datamängders id eller exakta namn, från list_datasets, eller null för alla",
    "rows of each dataset (5)": "rader ur varje datamängd (5)",
    "rows found": "rader som hittades",
    "only these files in the dataset, by name; null for all": "bara de här filerna i datamängden, med namn; null för alla",
    "the text's language; null for the app's. English is read alongside": "textens språk; null för appens. Engelska läses jämte",
    "the version to fetch, by its number in cde_list_versions; null for the latest": "versionen som ska hämtas, med numret i cde_list_versions; null för den senaste",
    "the earlier version, by its number in cde_list_versions": "den tidigare versionen, med numret i cde_list_versions",
    "the later version, in the same way": "den senare versionen, på samma sätt",
    "the GlobalId of the element it is in": "GlobalId för byggdelen som den sitter i",
    "its class and name, when the app holds version b": "dess klass och namn, när appen har version b",
    "how far it moved, x, y and z in metres": "hur långt den flyttats, x, y och z i meter",
    "names and fields left out because they may name a person": "namn och fält som utelämnats eftersom de kan namnge en person",
    "how many points of the history, newest first (20, at most 100)": "hur många punkter i historiken, nyast först (20, högst 100)",
    "version, upload, conflict or proposal": "version, upload (uppladdning), conflict (krock) eller proposal (förslag)",
    "the version the sender had": "versionen som avsändaren hade",
    "the version the server merged it with, or the one it conflicted with": "versionen som servern slog ihop den med, eller den som den krockade med",
    "the version settles a conflict by choice": "versionen löser en krock med val",
    "the version an upload, a conflict or a proposal became": "versionen som en uppladdning, en krock eller ett förslag blev",
    "how long a conflict that is not settled is kept": "hur länge en olöst krock sparas",
    "how many characters of the text to answer (4000)": "hur många tecken av texten som svaras (4000)",
    "the id of the dataset that has the text": "id för datamängden som har texten",
    "pages read this time": "sidor som lästes den här gången",
    "how sure the reading is, 0 to 100": "hur säker läsningen är, 0 till 100",
    "the text read, each picture or page after its name in brackets": "den lästa texten, varje bild eller sida efter sitt namn inom klamrar",
    "pictures or pages not read": "bilder eller sidor som inte lästes",
    "the area in WGS 84 as JSON: [west, south, east, north] or its points [[longitude, latitude], …]": "området i WGS 84 som JSON: [väster, söder, öster, norr] eller dess punkter [[longitud, latitud], …]",
    "the model placed on the map that the steps are for, null for a new one": "den modell med läge på kartan som stegen gäller; null för en ny",
    "the terrain's cell in metres, null for the finest that the area allows": "terrängens cell i meter; null för den finaste som området tillåter",
    "false leaves the terrain out, null: with it": "false utelämnar terrängen; null: med terräng",
    "what stands and lies there, as JSON: [{\"kind\": buildings, boundaries, plan, roads, water, landcover or trees, \"dataset\": id or name, \"heights\": a point cloud for the buildings' heights, \"most\": the most trees}]": "det som står och ligger där, som JSON: [{\"kind\": buildings (byggnader), boundaries (fastighetsgränser), plan (detaljplan), roads (vägar), water (vatten), landcover (marktäcke) eller trees (träd), \"dataset\": id eller namn, \"heights\": ett punktmoln för byggnadernas höjder, \"most\": högst så många träd}]",
    "a building's height in metres where the source has none (6)": "en byggnads höjd i meter när källan saknar den (6)",
    "a road's width in metres where the source has none (6)": "en vägs bredd i meter när källan saknar den (6)",
    "the points as JSON: [{\"x\", \"y\" in the model in metres, \"east\", \"north\" on the map}, …]": "punkterna som JSON: [{\"x\", \"y\" i modellen i meter, \"east\", \"north\" på kartan}, …]",
    "the map's system, such as EPSG:3006": "kartans koordinatsystem, till exempel EPSG:3006",
    "the height above the sea of the model's zero, null when it is not known": "höjden över havet för modellens nolla; null när den inte är känd",
    "the model with the volume: dataset id or exact name, from list_datasets": "modellen med volymen: datamängdens id eller exakta namn",
    "the detailed plan the provisions are for, null for a new one": "detaljplanen som bestämmelserna gäller; null för en ny",
    "a resource for each material, as JSON: {\"the material's key or name\": resource id, null or \"\"}": "en resurs per material, som JSON: {\"materialets nyckel eller namn\": resursens id, null eller \"\"}",
    "JSON: {\"the material's key or name\" (list_climate_materials): {\"number\", \"value\": kg CO2e per unit for A1-A3, \"unit\": kg, m3, m2 or st, \"indicator\": GWP-GHG, GWP-fossil or GWP-total, \"for_waste\": true when it counts for the waste too} or null}": "JSON: {\"materialets nyckel eller namn\" (list_climate_materials): {\"number\", \"value\": kg CO2e per enhet för A1-A3, \"unit\": kg, m3, m2 eller st, \"indicator\": GWP-GHG, GWP-fossil eller GWP-total, \"for_waste\": true när det även gäller spillet} eller null}",
    "JSON: {\"the material's key or name\": {\"source\", \"kind\": epd or default, \"unit\", \"indicator\", \"no_biogenic\": true when the product holds no biogenic carbon, \"service_life\": whole years, \"values\": {module: kg CO2e per unit}} or null}; modules a1a3, a4, a5, b1, b2, b3, c1, c2, c3, c4, d1": "JSON: {\"materialets nyckel eller namn\": {\"source\", \"kind\": epd eller default, \"unit\", \"indicator\", \"no_biogenic\": true när produkten inte innehåller biogent kol, \"service_life\": hela år, \"values\": {modul: kg CO2e per enhet}} eller null}; modulerna a1a3, a4, a5, b1, b2, b3, c1, c2, c3, c4, d1",
    "JSON: {\"the type's name, or the IFC class of elements without a type\": {\"years\": whole years, \"source\"} or null}": "JSON: {\"typens namn, eller IFC-klassen för byggdelar utan typ\": {\"years\": hela år, \"source\"} eller null}",
    "JSON: {module: {\"kg\": kg CO2e, \"per_m2\": true when it is per square metre of gross floor area, \"kind\": own or default, \"source\"} or null}; modules b1, b2, b3, b4, c1, c2, c3, c4, d1": "JSON: {modul: {\"kg\": kg CO2e, \"per_m2\": true när det gäller per kvadratmeter bruttoarea, \"kind\": own eller default, \"source\"} eller null}; modulerna b1, b2, b3, b4, c1, c2, c3, c4, d1",
    "true: only the materials that lack a figure": "true: bara de material som saknar siffra",
    "words to search the database's resources for": "ord att söka efter bland databasens resurser",
    "the most lines of each list (200)": "högst så många rader i varje lista (200)",
    "the plan that is changed: dataset id or exact name, from list_datasets": "planen som ändras: datamängdens id eller exakta namn",
    "the other copy, which stays as it is: dataset id or exact name, from list_datasets": "den andra kopian, som inte ändras: datamängdens id eller exakta namn",
    "the version both copies came from: an id of bases, null for the nearest": "versionen som båda kopiorna utgår från: ett id ur bases; null för den närmaste",
    "a side for conflicts, as a JSON object {\"the conflict's key\": \"ours\" or \"theirs\"}": "en sida för konflikterna, som ett JSON-objekt {\"konfliktens nyckel\": \"ours\" eller \"theirs\"}",
    "the side for the conflicts not in choices, null to leave them open": "sidan för de konflikter som inte står i choices; null lämnar dem öppna",
    "the place, or an address where the service has them": "orten, eller en adress där tjänsten har adresser",
    "a ZIP of the .xsd files, in their folders, as base64": "en ZIP med .xsd-filerna i sina mappar, som base64",
    "at most this many findings, null for 200": "högst så många avvikelser, null för 200",
    "the plan: dataset id or exact name": "planen: datamängdens id eller exakta namn",
    "the map sheet: the id or exact name of a dataset with pictures or a PDF document": "kartbladet: id eller exakt namn på en datamängd med bilder eller ett PDF-dokument",
    "the picture or the document in the dataset, null for the first": "bilden eller dokumentet i datamängden; null för det första",
    "the points on the sheet and the same points on the ground": "punkterna på bladet och samma punkter på marken: x och y som andelar av bildens bredd och höjd, 0–1, med öst och nord i meter; out: punkten räknas inte med",
    "the points' system as EPSG:3006 and so on, null for the plan's own": "punkternas koordinatsystem, till exempel EPSG:3006; null för planens eget",
    "null for helmert": "null för helmert",
    "the scale the sheet states, 1000 for 1:1000": "skalan som står på bladet, 1000 för 1:1000",
    "the pixels per inch the paper was scanned with; a PDF's page is known": "bildpunkter per tum som pappret skannades med; för en PDF-sida är det känt",
    "a new name": "ett nytt namn",
    "none or osm (OpenStreetMap)": "none (ingen) eller osm (OpenStreetMap)",
    "the map's height (px)": "kartans höjd (px)",
    "the part shown: bounds, or a centre with a scale, or a scale alone about the same centre": "det som visas: bounds (väster, söder, öster, norr), eller center (longitud, latitud) med scale (10000 för 1:10 000), eller bara scale kring samma mitt; crs när koordinaterna inte är grader; all: true visar allt",
    "the layers from the top down; those not named stay under them": "lagren uppifrån och ned; de som inte nämns ligger kvar under",
    "the layers to change": "lagren som ändras: layer (namn, id eller plats uppifrån), color_by (kolumnen som ger färgen), mode (category, graduated eller plan_symbols), classes, values (egna färger och texter i teckenförklaringen), label (kolumnen som skrivs ut), opacity, visible, remove med mera",
    "true: keep it though one point does not agree with the rest": "true: behåll kartan fast en punkt inte stämmer med de andra",
    "the sheet: the dataset it came from or the placed map, null for the only one": "bladet: datamängden det kom ur eller kartan på plats; null för det enda",
    "the sheet's file, when the dataset has several": "bladets fil, när datamängden har flera",
    "the PDF's page, when several are placed": "PDF:ens sida, när flera ligger på plats",
    "which lines divide the map of a detailed plan: all, only the wide ones, or none (its colours alone); null for all": "vilka linjer som delar en detaljplans karta: alla, bara de breda eller inga (bara färgerna); null för alla",
    "the smallest area (m²), null for the app's own": "den minsta ytan (m²); null för appens egen",
    "how many to answer, at most 200 (default 50)": "hur många som svaret har, högst 200 (50 om inget anges)",
    "what is read: the id or exact name of a dataset with a document or pictures": "det som läses: id eller exakt namn på en datamängd med ett dokument eller bilder",
    "the PDF's pages, as 1-3, 5; null for all, at most 40 at a time": "PDF:ens sidor, som 1-3, 5; null för alla, högst 40 åt gången",
    "the plan's day as 1965-06-10, null for the day the plan was adopted or got legal force": "planens dag, som 1965-06-10; null för dagen då planen antogs eller fick laga kraft",
    "the model or table: dataset id or exact name": "modellen eller tabellen: datamängdens id eller exakta namn",
    "none: no named room to work out; done: worked out; due: left until Python runs; failed: see reason": "none: inget rum med namn att räkna om; done: omräknade; due: kvar tills Python är igång; failed: se reason",
    "rooms without a name, which are worked out when they have got one": "rum utan namn, som räknas om när de har fått ett",
    "walls from one side that go through a room from the other, which the person divides": "väggar från ena sidan som går genom ett rum från den andra, som personen delar",
    "a table's column that tells its rows, one of the keys answered; remembered for the table": "tabellens kolumn som skiljer raderna åt, en av dem i keys i svaret; tabellen minns valet",
    "the model: dataset id or exact name": "modellen: datamängdens id eller exakta namn",
    "the IDS: in the app a dataset id or name, on the server a document id": "IDS:en: i appen datamängdens id eller namn, på servern ett dokuments id",
    "at most this many rows in the answer, the specifications counted in, null for 200": "högst så många rader i svaret, specifikationerna inräknade; null för 200",
    "also the schema's EXPRESS rules, null for no": "också schemats EXPRESS-regler; null för nej",
    "at most this many findings in the answer, null for 200": "högst så många fynd i svaret; null för 200",
    "the drawing: the id or exact name of a dataset with a PDF document, a DXF drawing or pictures": "ritningen: id eller exakt namn på en datamängd med ett PDF-dokument, en DXF-ritning eller bilder",
    "the document or the picture in the dataset, null for the first": "dokumentet eller bilden i datamängden; null för den första",
    "the dataset with the PDF or the DXF drawing: id or exact name": "datamängden med PDF:en eller DXF-ritningen: id eller exakt namn",
    "one document of the dataset, null for all": "ett av datamängdens dokument; null för alla",
    "the pages to read, or a DXF file's drawings counted from the left, null for those that say they are a section or an elevation": "sidorna att läsa, eller en DXF-fils ritningar räknade från vänster; null för dem som säger att de är en sektion eller fasad",
    "100 for 1:100, null for the scale each page states": "100 för 1:100; null för den skala varje sida anger",
    "the dataset with the PDF or DXF drawing whose sections and elevations say how high the doors and windows sit, how thick the floor is and how high the top storey's walls are (often the drawing itself); null to use the measures given": "datamängden med PDF:en eller DXF-ritningen vars sektioner och fasader säger hur högt dörrarna och fönstren sitter, hur tjockt bjälklaget är och hur höga den översta våningens väggar är (ofta ritningen själv); null för att använda måtten som anges",
    "the PDF's page, null for 1": "PDF:ens sida; null för 1",
    "the storey's name, building/name or GlobalId, null for the lowest in use": "våningens namn, byggnad/namn eller GlobalId; null för den lägsta som används",
    "how many times larger the building is than the drawing: 100 for 1:100; null for what the drawing states": "hur många gånger större byggnaden är än ritningen: 100 för 1:100; null för det ritningen anger",
    "where the drawing's lower left corner (a DXF's zero) lies, [x, y] in metres in the storey's plane": "var ritningens nedre vänstra hörn (en DXF:s nollpunkt) ligger, [x, y] i meter i våningens plan",
    "degrees counter-clockwise": "grader moturs",
    "two points of the drawing, [[x, y], [x, y]]: millimetres of paper from the page's lower left corner, a DXF's own units, or a picture's pixels from its lower left corner; together with model_points they give the scale, the origin and the rotation, together with length or paper_length the scale alone": "två punkter på ritningen, [[x, y], [x, y]]: millimeter på papperet från sidans nedre vänstra hörn, en DXF:s egna enheter eller en bilds pixlar från dess nedre vänstra hörn; tillsammans med model_points ger de skalan, läget och vridningen, tillsammans med length eller paper_length bara skalan",
    "how far apart the two drawing_points are in the building, metres, in place of model_points": "avståndet mellan de två drawing_points i byggnaden, i meter, i stället för model_points",
    "how far apart they are on the printed paper, centimetres, as read on a ruler; scale is then the scale the drawing states, null for 100": "avståndet mellan dem på det utskrivna papperet, i centimeter, avläst på en linjal; scale är då skalan som ritningen anger, null för 100",
    "for a photo taken askew: the four corners of something that is a rectangle (the drawing's frame, the paper), in the picture's pixels from its lower left corner; the picture is shown straight, and drawing_points are still the pixels of the picture as it came": "för ett foto taget snett: de fyra hörnen på något som är en rektangel (ritningens ram, papperet), i bildens pixlar från dess nedre vänstra hörn; bilden visas rak, och drawing_points är fortfarande pixlar i bilden som den kom",
    "where those two points lie, [[x, y], [x, y]] in metres in the storey's plane": "var de två punkterna ligger, [[x, y], [x, y]] i meter i våningens plan",
    "a DXF's units, null for what the file says": "en DXF:s enheter; null för det filen anger",
    "0 to 1, null for 0.6": "0 till 1; null för 0,6",
    "the scale the model's drawing is to have, 100 for 1:100: needed for a DXF's texts and hatchings": "skalan modellens ritning ska ha, 100 för 1:100: behövs för texter och linjemönster i en DXF",
    "one drawing by its name; null for all": "en ritning, med dess namn; null för alla",
    "as read_drawing_look answers it": "så som read_drawing_look svarar",
    "the capitals' height, mm on paper": "versalernas höjd, mm på papperet",
    "true takes the look away": "true tar bort utseendet",
    "words to search for, all of them, in Swedish, English or German; the operations whose name has them come first; with group null in every group": "sökord som alla ska finnas, på svenska, engelska eller tyska; de operationer som har dem i namnet kommer först; med group null söks alla grupper",
    "how many rows to skip; the next rows when truncated is true": "hur många rader som hoppas över; ger nästa rader när truncated är true",
    "the part to draw, [least x, least y, greatest x, greatest y]: metres in the coordinate system the answer names, degrees (longitude, latitude), or a DXF's own units; null for all of it": "utsnittet, [minsta x, minsta y, största x, största y]: meter i koordinatsystemet som svaret anger, grader (longitud, latitud) eller en DXF:s egna enheter; null för hela",
    "a raster to lay under it: dataset id or exact name": "ett raster att lägga under: datamängdens id eller exakta namn",
    "a document or a collection of pictures: dataset id or exact name, from list_datasets": "ett dokument eller en bildsamling: datamängdens id eller exakta namn, från list_datasets",
    "the file's name in the dataset (the first)": "filens namn i datamängden (den första)",
    "the page of the PDF (1)": "sidan i PDF:en (1)",
    "the part to draw, [left, lower, right, upper] in mm on the page or in the picture's pixels; null for all of it": "utsnittet, [vänster, nederkant, höger, överkant] i mm på sidan eller i bildens pixlar; null för hela",
    "the steps as a JSON array, as in run_plan": "stegen som en JSON-lista, som i run_plan",
    "or a saved flow: its id or name": "eller ett sparat flöde: dess id eller namn",
    "also try the steps of change_model on a copy of the model (needs the app's Python, which starts after the person's yes)": "pröva också stegen i change_model på en kopia av modellen (kräver appens Python, som startar efter personens ja)",
    "the underlay's number, from list_underlays; null when the model has one": "underlagets nummer, ur list_underlays; null när modellen har ett enda",
    "what layers and blocks are, as a JSON object {name: role} over what their names propose: wall, slab, space, column, grid, door, window, stair, label, or null for nothing; a block is door, window, column or stair": "vad lager och block är, som ett JSON-objekt {namn: roll} i stället för det namnen föreslår: wall, slab, space, column, grid, door, window, stair, label eller null för inget; ett block är door, window, column eller stair",
    "what a person says of stairs found, as a JSON object {find id: {\"risers\": from floor to floor, \"reverse\": true to swap foot and top, false when the direction is right}}": "vad en person säger om funna trappor, som ett JSON-objekt {fyndets id: {\"risers\": antal steg från golv till golv, \"reverse\": true för att byta fot och topp, false när riktningen är rätt}}",
    "what a stair rises in metres, null for the height to the storey above, else 3": "trappans höjd i meter; null för höjden till våningen ovanför, annars 3",
    "which of several drawings in the file, null for the storey's": "vilken av flera ritningar i filen; null för våningens",
    "which of several drawings on the page, null for the storey's": "vilken av flera ritningar på sidan; null för våningens",
    "false to read this sheet alone when the storey is divided on two, null to put them together": "false läser bara det här bladet när våningen är delad på två; null sätter ihop dem",
    "metres, null for the height to the storey above, else 3": "meter; null för höjden till våningen ovanför, annars 3",
    "metres, null for 2.1": "meter; null för 2,1",
    "metres, null for 1.2": "meter; null för 1,2",
    "the height under a window in metres, null for 0.9": "höjden under ett fönster i meter; null för 0,9",
    "metres, null for 0.25": "meter; null för 0,25",
    "finds, by their id, to leave out of the steps": "fynd, med sina id, som inte ska vara med i stegen",
    "whether the steps have the uncertain finds too, null for yes": "om också de osäkra fynden är med i stegen; null för ja",
    "the sheet's number, from list_sheets": "bladets nummer, ur list_sheets",
    "the settings as a JSON object {name: value}, as list_sheet_settings has them; in update_sheet null takes one away": "inställningarna som ett JSON-objekt {namn: värde}, så som list_sheet_settings har dem; i update_sheet tar null bort en",
    "only those of this kind, null for all": "bara de som gäller detta slag; null för alla",
    "the number of the sheet it goes before, null for last": "numret på bladet det läggs före; null för sist",
    "the property's designation, empty for the model's own": "fastighetens beteckning; tom för modellens egen",
    "who has drawn the sheets": "vem som har ritat bladen",
    "who answers for them": "vem som ansvarar för dem",
    "the logotype: the id or exact name of a dataset with the picture (PNG, JPEG or SVG), empty to take it away": "logotypen: id eller exakt namn på en datamängd med bilden (PNG, JPEG eller SVG); tom för att ta bort den",
    "the picture in that dataset, null for the first": "bilden i den datamängden; null för den första",
    "null for png": "null för png",
    "the settings all of them share as a JSON object, as list_sheet_settings has them: paper, scale, tags, measures and so on; null for the usual": "inställningarna som alla delar, som ett JSON-objekt så som list_sheet_settings har dem: papper, skala, märken, mått och så vidare; null för de vanliga",
    "storeys: a plan of each storey (or a ceiling plan, with kind in settings); rooms: a plan of each room, cut to it; walls: every wall of each room seen from inside, the interior elevations": "storeys: en plan per våning (eller en undertaksplan, med kind i settings); rooms: en plan per rum, beskuren till det; walls: varje vägg i varje rum sedd inifrån, de invändiga uppställningarna",
    "only these storeys, by name; null for all": "bara de här våningarna, med namn; null för alla",
    "only these rooms, by number and name as list_rooms has them; null for all": "bara de här rummen, med nummer och namn så som list_rooms har dem; null för alla",
    "for walls: only those that lie to the north, east, south or west; null for all": "för walls: bara de som ligger mot norr, öster, söder eller väster (n, e, s, w); null för alla",
    "the most drawings on one sheet, laid in a grid; null for 1, and for walls all of a room's": "högst så många ritningar på ett blad, lagda i ett rutnät; null för 1, och för walls alla i ett rum",
    "the drawings' names as a pattern with {storey}, {room}, {side}, {detail} (the place on the sheet: 1, 2 …) and {n} (the sheet's number; {nnn} for 001); the name is printed on the sheet; null for the app's own": "ritningarnas namn som ett mönster med {storey}, {room}, {side}, {detail} (platsen på bladet: 1, 2 …) och {n} (bladets nummer; {nnn} för 001); namnet skrivs på bladet; null för appens egna",
    "the number {n} has on the first sheet, null for its place among the sheets": "numret {n} har på det första bladet; null för dess plats bland bladen",
    "the number of the sheet they go before, null for last": "numret på bladet de läggs före; null för sist",
    "what it holds, in the units of its kind": "vad den innehåller, i datamängdsslagets egna enheter",
    "what the version is called; null for Version and its number": "vad versionen ska heta; null för Version och dess nummer",
    "the version's number, from list_versions": "versionens nummer, från list_versions",
    "the version the state before was saved as; null for a dataset that has a history of its own": "versionen som läget före sparades som; null för en datamängd med egen historik",
    "with commas between": "med komman emellan",
    "GlobalId of the elements it points at": "GlobalId för elementen det pekar ut",
    "the issues' dataset: id or exact name; null for all": "datamängden med ärenden: id eller exakt namn; null för alla",
    "only this one: its guid or exact title; null for all": "bara det här: dess guid eller exakta titel; null för alla",
    "the files to make: docx, pdf or html to read, xlsx, csv or json as data, icdd a linked container (ISO 21597) with all of it and what lies beside; null for docx": "filerna som görs: docx, pdf eller html att läsa, xlsx, csv eller json som data, icdd en länkad container (ISO 21597) med allt och det som ligger bredvid; null för docx",
    "the building's name in the logbook, null for the model's": "byggnadens namn i loggboken, null för modellens",
    "whether the IFC file lies in the container (true)": "om IFC-filen ligger i containern (true)",
    "other datasets that go along in the container, such as a table of maintenance: ids or exact names": "andra datamängder som följer med i containern, till exempel en underhållstabell: id eller exakta namn",
    "whether the control plan's points and their attachments go along (true)": "om kontrollplanens punkter och deras bilagor följer med (true)",
    "whether the building's consumption by the year and the month goes along (false): that of one home may be personal data, so ask the person": "om byggnadens förbrukning per år och månad följer med (false): en enda bostads kan vara personuppgifter, så fråga personen",
    "only those with this status; null for all": "bara de med den här statusen; null för alla",
    "only those that point at any of these GlobalIds; null for all": "bara de som pekar på något av de här GlobalId:na; null för alla",
    "the dataset of issues it goes into: id or exact name, from list_issues; null for a new one": "datamängden med ärenden som det läggs i: id eller exakt namn, från list_issues; null för en ny",
    "what a new dataset is called; null for Issues and the model's name": "vad en ny datamängd ska heta; null för Ärenden och modellens namn",
    "what it is about; null for none": "vad det gäller; null för inget",
    "the kind of issue, such as Issue, Request or Clash; null for Issue": "ärendets slag, till exempel Issue, Request eller Clash; null för Issue",
    "the status, null for Open; one that says approved is the person's own to give and is refused": "statusen, null för Open; en som säger godkänt är personens egen att sätta och nekas",
    "the priority; null for none": "prioriteten; null för ingen",
    "who is to see to it, as the project writes it; null for nobody": "vem som ska ta hand om det, som projektet skriver det; null för ingen",
    "the day it is to be done, as 2026-12-31; null for none": "dagen det ska vara klart, som 2026-12-31; null för ingen",
    "labels with commas between; null for none": "etiketter med komman emellan; null för inga",
    "a first comment; null for none": "en första kommentar; null för ingen",
    "the model the elements are in: dataset id or exact name; null without elements": "modellen som elementen finns i: datamängdens id eller exakta namn; null utan element",
    "GlobalId of the model's elements it points at; they get a camera towards them. null for none": "GlobalId för modellens element som det pekar ut; de får en kamera mot sig. null för inga",
    "who writes it, as the person says; null for Dataspatium": "vem som skriver det, som personen anger; null för Dataspatium",
    "the dataset of issues: id or exact name, from list_issues": "datamängden med ärenden: id eller exakt namn, från list_issues",
    "the issue: its guid or exact title": "ärendet: dess guid eller exakta titel",
    "the title; null leaves it": "titeln; null låter den vara",
    "what it is about; null leaves it, empty takes it away": "vad det gäller; null låter det vara, tomt tar bort det",
    "the kind of issue, such as Issue, Request or Clash; null leaves it, empty takes it away": "ärendets slag, till exempel Issue, Request eller Clash; null låter det vara, tomt tar bort det",
    "the status; one that says approved is the person's own to give and is refused; null leaves it": "statusen; en som säger godkänt är personens egen att sätta och nekas; null låter den vara",
    "the priority; null leaves it, empty takes it away": "prioriteten; null låter den vara, tomt tar bort den",
    "who is to see to it, as the project writes it; null leaves it, empty takes it away": "vem som ska ta hand om det, som projektet skriver det; null låter det vara, tomt tar bort det",
    "the day it is to be done, as 2026-12-31; null leaves it, empty takes it away": "dagen det ska vara klart, som 2026-12-31; null låter den vara, tomt tar bort den",
    "labels with commas between; null leaves it, empty takes it away": "etiketter med komman emellan; null låter dem vara, tomt tar bort dem",
    "a comment to add; null for none": "en kommentar att lägga till; null för ingen",
    "GlobalId of more elements it points at; null for none": "GlobalId för fler element som det pekar ut; null för inga",
    "how many viewpoints that point at elements": "hur många vyer som pekar ut element",
    "only these of a model's sheets, by the number list_sheets gives, for the formats model-drawings, model-drawings-svg and model-drawings-dxf; null for all": "bara de här av en modells ritblad, med numret som list_sheets ger, för formaten model-drawings, model-drawings-svg och model-drawings-dxf; null för alla",
    "only these storeys, by name: the sheets with a plan of them, for the same formats, or the IFC files of model-storeys, one per storey; null for all": "bara de här våningarna, med namn: bladen med en plan av dem, för samma format, eller IFC-filerna i model-storeys, en per våning; null för alla",
    "the paper, for a model's sheets (A3, A2 or A1) and for plan-sheet; null for each sheet's own": "papperet, för en modells ritblad (A3, A2 eller A1) och för plan-sheet; null för varje blads eget",
    "the scale, 50 for 1:50, for a model's sheets and for plan-sheet; null for each sheet's own": "skalan, 50 för 1:50, för en modells ritblad och för plan-sheet; null för varje blads egen",
    "the new dataset's name, or null for the app's own": "den nya datamängdens namn, eller null för appens eget",
    "the columns to group by, or null for the whole table": "kolumnerna att gruppera efter, eller null för hela tabellen",
    "the column to measure; null only for count, which then counts the rows": "kolumnen att räkna på; null bara för count, som då räknar raderna",
    "the new column's name, or null for the function and the column": "den nya kolumnens namn, eller null för funktionen och kolumnen",
    "what to work out for each group": "vad som räknas ut för varje grupp",
    "the pairs of columns that must be equal, all of them": "kolumnparen som ska vara lika, alla",
    "left keeps every row of left, inner only those with a match (left)": "left behåller alla rader i left, inner bara de som har en träff (left)",
    "the columns to take from right, or null for all but the keys": "kolumnerna att ta från right, eller null för alla utom nycklarna",
    "the rows of left without a match": "raderna i left utan träff",
    "dataset ids or exact names, in the order of the rows": "datamängdernas id eller exakta namn, i radernas ordning",
    "the most groups (50)": "högst så många grupper (50)",
    "what the rule asks of the rows": "vad regeln kräver av raderna",
    "the column; not for unique and sql": "kolumnen; inte för unique och sql",
    "unique: the columns that together are never the same twice": "unique: kolumnerna som tillsammans aldrig är lika två gånger",
    "range and length: the lowest allowed": "range och length: det lägsta tillåtna",
    "range and length: the highest allowed": "range och length: det högsta tillåtna",
    "inset: the allowed values; not_in: the forbidden ones": "inset: de tillåtna värdena; not_in: de förbjudna",
    "regex: a JavaScript regular expression that the value holds": "regex: ett reguljärt uttryck i JavaScript som värdet innehåller",
    "format: a ready-made pattern": "format: ett färdigt mönster",
    "parsable: what the text can be read as": "parsable: vad texten går att läsa som",
    "identifier: the kind of identity number, whose check digit is tried": "identifier: slaget av identitetsnummer, vars kontrollsiffra prövas",
    "compare: how column stands to column2": "compare: hur column förhåller sig till column2",
    "compare: the other column": "compare: den andra kolumnen",
    "reference: the dataset that has the values, by id or exact name": "reference: datamängden som har värdena, med id eller exakt namn",
    "reference: its column with the values": "reference: dess kolumn med värdena",
    "completeness: how many percent of the rows have a value, at least": "completeness: hur många procent av raderna som minst har ett värde",
    "outliers: standard deviations from the mean (sd, the usual) or quartile distances (iqr)": "outliers: standardavvikelser från medelvärdet (sd, det vanliga) eller kvartilavstånd (iqr)",
    "outliers: how many of them, null for 3 (sd) or 1.5 (iqr)": "outliers: hur många av dem, null för 3 (sd) eller 1,5 (iqr)",
    "sql: an SQLite condition on the row that is to be true; it only reads": "sql: ett villkor i SQLite som ska vara sant för raden; det läser bara",
    "the rule: its type and the fields that type takes, the others null or left out": "regeln: dess typ och fälten som typen tar, de andra null eller utelämnade",
    "the rule's id, from list_table_rules": "regelns id, från list_table_rules",
    "the rule as add_table_rule takes it, with only the fields of its type": "regeln som add_table_rule tar den, med bara fälten för dess typ",
    "how many rules are not handed out, and why": "hur många regler som inte lämnas ut, och varför",
    "also the rules the app suggests, null for no": "även reglerna som appen föreslår, null för nej",
    "the rules that are left": "reglerna som är kvar",
    "only these rules, by id, null for all": "bara de här reglerna, med id, null för alla",
    "at most this many examples of each rule, null for 5": "högst så många exempel på varje regel, null för 5",
    "the rows that break it, null when it could not be tried": "raderna som bryter mot den, null när den inte gick att pröva",
    "their share of the rows, 0 to 1": "deras andel av raderna, 0 till 1",
    "rows that break it, with the values of columns": "rader som bryter mot den, med värdena i columns",
    "the drawing: dataset id or exact name": "ritningen: datamängdens id eller exakta namn",
    "the drawing's coordinate system, such as EPSG:3006, or null for the one it names or fits": "ritningens koordinatsystem, till exempel EPSG:3006, eller null för det som den anger eller passar i",
    "the drawing's unit, or null for the one it names or fits": "ritningens enhet, eller null för den som den anger eller passar med",
    "the drawing's layers to leave out, by their names": "ritningens lager som ska utelämnas, med sina namn",
    "the areas: a map layer with polygons, or a building model whose buildings are taken": "ytorna: ett kartlager med polygoner, eller en byggnadsmodell vars byggnader tas",
    "the ground: a dataset with heights (a height raster, points, a surface or a point cloud)": "marken: en datamängd med höjder (höjdraster, punkter, en yta eller ett punktmoln)",
    "the level to cut and fill to, in metres in the ground's height system; null for each area's own or the balance": "nivån att schakta och fylla till, i meter i markens höjdsystem; null för ytans egen eller massbalans",
    "the layer's column with a level for each area, which goes before level": "lagrets kolumn med en nivå för varje yta, som går före level",
    "a planned ground instead of levels: another dataset with heights, or a model with its finished ground": "planerad mark i stället för nivåer: en annan datamängd med höjder, eller en modell med sin färdiga mark",
    "a layer whose polygons the volumes are divided among, such as plots": "ett lager vars polygoner volymerna delas upp på, till exempel tomter",
    "how much room what is dug takes loose, over its volume in the ground; null for not worked out, and never assumed": "hur stor plats det schaktade tar löst mot dess volym i marken; null för inte uträknat, och antas aldrig",
    "square metres that have no height and are not counted": "kvadratmeter som saknar höjd och inte räknas med",
    "how it was counted, in words for the person": "hur det räknades, i ord för personen",
    "the most areas and plots listed (100); the total has them all": "högst så många ytor och tomter i listan (100); summan har alla",
    "null for what lies in no plot": "null för det som inte ligger i någon tomt",
    "true for a picture of the depths too, to lay on the map": "true för en bild av djupen också, att lägga på kartan",
    "the schedule's name, number or GlobalId, or null when the model has one": "tidplanens namn, nummer eller GlobalId, eller null när modellen har en",
    "the task by its GlobalId, code or name; null with by": "uppgiften med sitt GlobalId, sin kod eller sitt namn; null med by",
    "instead of one task, every task whose code stands in this field of the element": "i stället för en uppgift, varje uppgift vars kod står i det här fältet hos elementet",
    "the type's name or the element's ObjectType": "typens namn eller elementets ObjectType",
    "a property as Set.Name, such as Pset_WallCommon.LoadBearing": "en egenskap som Uppsättning.Namn, till exempel Pset_WallCommon.LoadBearing",
    "the property's value; null for any that is filled in": "egenskapens värde; null för vilket som helst som är ifyllt",
    "those the task has already": "de som uppgiften redan har",
    "those added that have another task too": "de tillagda som också har en annan uppgift",
    "the steps for change_model, as a JSON array": "stegen till change_model, som en JSON-lista",
    "true for the steps that make the links": "true för stegen som gör kopplingarna",
    "all the rules, in their order; an empty list takes them away": "alla regler i ordning; en tom lista tar bort dem",
    "the elements whose corners are wanted, by their IFC class with its subclasses, such as IfcFooting, IfcColumn or IfcWall": "elementen vars hörn som ska med, efter IFC-klass med dess underklasser, till exempel IfcFooting, IfcColumn eller IfcWall",
    "these elements instead, by their GlobalIds": "de här elementen i stället, med sina GlobalId",
    "the crossings of the grid's axes too; null for yes when the model has a grid": "även modulnätets korsningar; null för ja när modellen har ett modulnät",
    "only this storey, by its name": "bara den här våningen, med sitt namn",
    "a text before every number, such as P": "en text före varje nummer, till exempel P",
    "the table of points measured in: dataset id or exact name": "tabellen med inmätta punkter: datamängdens id eller exakta namn",
    "the tolerance in plan and in height, in millimetres: the project's own, asked of the person": "toleransen i plan och i höjd, i millimeter: projektets egen, som personen anger",
    "to the east, to the north and up": "åt öster, åt norr och uppåt",
    "the control point: its id or exact title, from list_control_points": "kontrollpunkten: dess id eller exakta titel, från list_control_points",
    "how many results are kept with it": "hur många resultat som är sparade till den",
    "whether only the person changes or deletes it, in the app": "om bara personen ändrar eller tar bort den, i appen",
    "GlobalIds of the elements it is about; null for none": "GlobalId för elementen den gäller; null för inga",
    "what is checked": "vad som kontrolleras",
    "the requirement it is checked against, as it is to be cited; null when it is not said": "kravet som den kontrolleras mot, så som det ska anges; null när det inte är sagt",
    "the basis, such as a drawing or an instruction; null when it is not said": "underlaget, till exempel en ritning eller en anvisning; null när det inte är sagt",
    "how it is checked; null when it is not said": "hur den kontrolleras; null när det inte är sagt",
    "who checks; null when it is not said": "vem som kontrollerar; null när det inte är sagt",
    "that person's role; ka is the controlling official (kontrollansvarig); null when it is not said": "den personens roll; ka är kontrollansvarig; null när det inte är sagt",
    "when in the work, such as before casting; null when it is not said": "när i arbetet, till exempel före gjutning; null när det inte är sagt",
    "the day, as 2027-03-01; null when it is not said": "dagen, som 2027-03-01; null när det inte är sagt",
    "what is to show that it was checked; null when it is not said": "vad som ska visa att den är kontrollerad; null när det inte är sagt",
    "the technical requirements of PBL 8 kap. 4 § it is about, by number; only in Sweden; null for none": "de tekniska egenskapskraven i PBL 8 kap. 4 § som den gäller, med nummer; bara i Sverige; null för inga",
    "what is checked; null leaves it": "vad som kontrolleras; null låter den vara",
    "the requirement it is checked against, as it is to be cited; null leaves it, empty takes it away": "kravet som den kontrolleras mot, så som det ska anges; null låter den vara, tomt tar bort den",
    "the basis, such as a drawing or an instruction; null leaves it, empty takes it away": "underlaget, till exempel en ritning eller en anvisning; null låter den vara, tomt tar bort den",
    "how it is checked; null leaves it, empty takes it away": "hur den kontrolleras; null låter den vara, tomt tar bort den",
    "who checks; null leaves it, empty takes it away": "vem som kontrollerar; null låter den vara, tomt tar bort den",
    "that person's role; ka is the controlling official (kontrollansvarig); null leaves it, empty takes it away": "den personens roll; ka är kontrollansvarig; null låter den vara, tomt tar bort den",
    "when in the work, such as before casting; null leaves it, empty takes it away": "när i arbetet, till exempel före gjutning; null låter den vara, tomt tar bort den",
    "the day, as 2027-03-01; null leaves it, empty takes it away": "dagen, som 2027-03-01; null låter den vara, tomt tar bort den",
    "what is to show that it was checked; null leaves it, empty takes it away": "vad som ska visa att den är kontrollerad; null låter den vara, tomt tar bort den",
    "the technical requirements of PBL 8 kap. 4 § it is about, by number; only in Sweden; null leaves them, an empty list takes them away": "de tekniska egenskapskraven i PBL 8 kap. 4 § som den gäller, med nummer; bara i Sverige; null låter dem vara, en tom lista tar bort dem",
    "the file's identification, sha256: and its sum, from list_logbook_files": "filens identifikation, sha256: och dess summa, från list_logbook_files",
    "whether a document in the model names the file": "om ett dokument i modellen anger filen",
    "the file's name with its ending; null for the name it has in the dataset it comes from": "filens namn med ändelse; null för namnet den har i datamängden den kommer från",
    "the content as base64": "innehållet som base64",
    "or a dataset of documents or pictures that has the file: id or exact name": "eller en datamängd med dokument eller bilder som har filen: id eller exakt namn",
    "the file in that dataset, null for the first": "filen i den datamängden, null för den första",
    "the model the others are linked to; null when it is not in the workspace": "modellen som de andra är länkade till; null när den inte finns i arbetsytan",
    "the file now against the one saved: same, changed, no longer linked, gone from the workspace, in the trash, or linked since": "filen nu mot den sparade: samma, ändrad, inte länkad längre, borta ur arbetsytan, i papperskorgen eller länkad sedan dess",
    "a company, a discipline or a role": "ett företag, ett fackområde eller en roll",
    "who answers for which file": "vem som ansvarar för vilken fil",
    "true to keep a version of each file too, so that it can be shown later; it takes as much room as the files": "true för att också spara en version av varje fil, så att den kan visas senare; det tar lika mycket plats som filerna",
    "the coordination model: dataset id or exact name, from list_coordination_models": "samordningsmodellen: datamängdens id eller exakta namn, från list_coordination_models",
    "only those of this model, or null for all": "bara de för den här modellen, eller null för alla",
    "the models to link to it, or null for those linked now": "modellerna att länka till den, eller null för de som är länkade nu",
    "a new name, or null to keep it": "ett nytt namn, eller null för att behålla det",
    "the question's name, from list_design_questions": "frågans namn, från list_design_questions",
    "the GlobalIds of its elements": "dess elements GlobalId",
    "only this question, with its comparison; null for all without": "bara den här frågan, med jämförelsen; null för alla utan",
    "what is not decided yet, such as Trappans läge": "det som inte är bestämt än, till exempel Trappans läge",
    "the alternatives, in their order": "alternativen i ordning",
    "the alternative to show, or null for all": "alternativet som ska visas, eller null för alla",
    "all the alternatives, or null to keep them": "alla alternativ, eller null för att behålla dem",
    "the alternative to show, an empty text for all, or null to keep it": "alternativet som ska visas, en tom text för alla, eller null för att behålla det",
    "the dataset of the figures": "datamängden med siffrorna",
    "the dataset with the lines: id or exact name": "datamängden med linjerna: id eller exakt namn",
    "the column with the geometries, or null for the likeliest": "kolumnen med geometrierna, eller null för den troligaste",
    "the column that names the lines, or null for their row numbers": "kolumnen som namnger linjerna, eller null för deras radnummer",
    "how many rows from the top, or null for the first alone": "hur många rader uppifrån, eller null för bara den första",
    "metres between the points, or null for 10": "meter mellan punkterna, eller null för 10",
    "a table of findings from an inspection: dataset id or exact name": "en tabell med fynd från en besiktning: datamängdens id eller exakta namn",
    "the other inspection of the same building, in either order": "den andra besiktningen av samma byggnad, i valfri ordning",
    "only the elements this happened to, or null for all": "bara de byggdelar som detta har hänt med, eller null för alla",
    "the most elements to list, or null for 200": "det största antalet byggdelar i listan, eller null för 200",
    "the dataset of the search: id or exact name": "datamängden med sökresultatet: id eller exakt namn",
    "the most files fetch_linked_files takes at a time": "det största antalet filer som fetch_linked_files tar åt gången",
    "the files' addresses, or their names when no two have the same": "filernas adresser, eller deras namn när inga två heter lika",
    "The earlier model: dataset id or exact name, from list_datasets": "den tidigare modellen: datamängdens id eller exakta namn, från list_datasets",
    "The later model, in the same way": "den senare modellen, på samma sätt",
    "the first set": "den första mängden",
    "the second set": "den andra mängden",
    "what counts as a clash": "vad som räknas som en krock",
    "replace: changes made here and never sent give way to the server's version, kept in a saved version; null to stop when there are any": "replace: ändringar som gjorts här och aldrig skickats ger plats åt serverns version och finns kvar i en sparad version; null för att avbryta om det finns några",
    "IFC classes, each with its subclasses, null for every element": "IFC-klasser, var och en med sina underklasser; null för alla objekt",
    "comparison; != also finds the rows where the column is empty": "jämförelse; != hittar också raderna där kolumnen är tom",
    "value to compare with; null for is_null and not_null": "värdet att jämföra med; null för is_null och not_null",
    "width of the lines of what is cut, mm on paper": "bredden på linjerna för det som snittas, mm på pappret",
    "width of cut doors, windows and railings, mm": "bredden på snittade dörrar, fönster och räcken, mm",
    "width of what is seen, mm": "bredden på det som syns, mm",
    "the colour of the lines, #rrggbb": "linjernas färg, #rrggbb",
    "what fills walls and the like where they are cut, whatever their material": "det som fyller väggar och liknande där de snittas, oavsett material",
    "the fill's colour, #rrggbb": "fyllningens färg, #rrggbb",
    "one or two angles of the fill's lines, degrees": "en eller två vinklar för fyllningens linjer, grader",
    "between the fill's lines, mm on paper": "mellan fyllningens linjer, mm på pappret",
    "width of the fill's lines, mm": "bredden på fyllningens linjer, mm",
    "the texts' width, 1 for the app's own typeface": "texternas bredd, 1 för appens eget typsnitt",
    "slanted texts": "lutande texter",
    "the layer's or the block's name": "lagrets eller blockets namn",
    "empty: not used": "tom: används inte",
    "true: the point takes no part, and only its distance is told": "true: punkten räknas inte med, och bara dess avstånd anges",
    "west, south, east, north": "väst, syd, öst, nord",
    "longitude and latitude, or easting and northing with crs": "longitud och latitud, eller öst och nord med crs",
    "10000 for 1:10 000": "10000 för 1:10 000",
    "the coordinates' system as EPSG:3006, null for degrees": "koordinaternas system, som EPSG:3006; null för grader",
    "true: no saved part, everything is shown": "true: ingen sparad del, allt visas",
    "the layer's name, its id, or its place from the top as 1": "lagrets namn, dess id eller dess plats uppifrån, som 1",
    "true: take the layer out of the map; its dataset stays": "true: ta bort lagret ur kartan; dess datamängd blir kvar",
    "the column whose values give the colours; an empty text for one colour": "kolumnen vars värden ger färgerna; en tom text för en enda färg",
    "null: graduated for numbers, else category. plan_symbols: a comprehensive plan's own symbols": "null: graduated för tal, annars category. plan_symbols: en översiktsplans egna symboler",
    "how many classes numbers are divided into": "hur många klasser tal delas in i",
    "own colours and legend texts: value for a category, from and to for a class of numbers": "egna färger och texter i teckenförklaringen: value för en kategori, from och to för en klass av tal",
    "the column written beside each object on the map and in its picture, where one label does not lie on another; an empty text for none": "kolumnen som skrivs vid varje objekt på kartan och i dess bild, där en etikett inte hamnar på en annan; en tom text för ingen",
    "plan_symbols: the land uses' designations are written too": "plan_symbols: markanvändningens beteckningar skrivs också",
    "one colour as #2b6cb0": "en färg, som #2b6cb0",
    "0 to 1: the fill, or a picture layer as a whole": "0 till 1: fyllningen, eller ett helt bildlager",
    "the line's width (px)": "linjens bredd (px)",
    "a point's radius (px)": "en punkts radie (px)",
    "conditions that must all hold, null for none": "villkor som alla ska gälla; null för inga",
    "only what stands on this storey, by its exact name": "bara det som står på den här våningen; exakt namn",
    "only what belongs to this system (IfcSystem and its kinds), by its exact name": "bara det som hör till det här systemet (IfcSystem och dess slag); exakt namn",
    "only what has this property, the element's own value before its type's": "bara det som har den här egenskapen; objektets eget värde går före typens",
    "the property set, such as Pset_DoorCommon": "egenskapsuppsättningen, till exempel Pset_DoorCommon",
    "the property, such as FireRating": "egenskapen, till exempel FireRating",
    "its value, null for any: a text to the letter, a number in the file's unit, or true or false for a boolean; the text \"true\" is no boolean": "värdet, null för vilket som helst: en text exakt, ett tal i filens enhet, eller true eller false för ett ja- eller nej-värde; texten \"true\" är inget sådant värde",
    "true for the elements that lack the property, and then value is null; null for false": "true för de objekt som saknar egenskapen, och då är value null; null för nej",
    "element sorts the clashes into groups, each clash under the one of its two elements that has the most clashes, a when equal; null for no groups": "element delar in krockarna i grupper, var och en under det av de två objekten som har flest krockar, a när de har lika många; null för inga grupper",
    "at most this many groups in the answer, null for 200; read only with group_by": "högst så här många grupper i svaret, null för 200; läses bara med group_by",
    "how deep elements may go into each other, in metres, null for 0.002, the default that the app and the server share": "hur djupt objekt får gå in i varandra, i meter; null för 0,002, som appen och servern har gemensamt",
    "the distance asked for in mode clearance, null for 0.05": "avståndet som krävs i läget clearance; null för 0,05",
    "An IFC class, such as IfcDoor": "en IFC-klass, som IfcDoor",
    "A part of the name": "en del av namnet",
    "The whole name of a storey, with no regard to capitals": "en vånings hela namn, oavsett stora och små bokstäver",
    "A part of the type's name": "en del av typens namn",
    "The most listed (50)": "hur många som listas som mest (50)",
    "How many to pass over first (0)": "hur många som hoppas över först (0)",
    "Its STEP id or GlobalId": "objektets STEP-id eller GlobalId",
    "Whether to say what lies in each room (false)": "om svaret ska säga vad som finns i varje rum (nej)",
    "Only these rules (all)": "bara dessa regler (alla)",
    "The most findings given (200)": "hur många fynd som ges som mest (200)",
    "The earlier version: dataset id or exact name, from list_datasets": "den tidigare versionen: datamängdens id eller exakta namn, ur list_datasets",
    "The later version, in the same way": "den senare versionen, på samma sätt",
    "Compare by GlobalId alone, without STEP ids (false)": "jämför bara efter GlobalId, utan STEP-id (nej)",
    "true always reads the whole files and false only what the changed rows concern; null chooses, and the answer is the same": "ja läser alltid hela filerna och nej bara det som de ändrade raderna rör; null väljer själv, och svaret är detsamma",
    "The most elements each list names (200); truncated says when there are more": "hur många objekt varje lista nämner som mest (200); truncated säger när det finns fler",
    "an address, such as table.rename_column, model.create_wall, layer.add_feature, check.health or analysis.trend; without a group, table's comes first": "en adress, som table.rename_column, model.create_wall, layer.add_feature, check.health eller analysis.trend; utan grupp söks table först",
    "table (also null): everything apply_operation runs; check: the checks run_check runs; analysis: the analyses run_analysis runs; model: the modelling operations of ifc-model-ops and the model's read tools; plan, layer, drawing: those of plans, map layers and DXF drawings; or one part of table (column, values, rows, structure, calc, timeseries, regex, geo, graph, model_file, plan, code)": "table (också null): allt som apply_operation kör; check: kontrollerna som run_check kör; analysis: analyserna som run_analysis kör; model: modelleringens operationer i ifc-model-ops och modellens läsverktyg; plan, layer, drawing: planernas, kartlagrens och DXF-ritningarnas; eller en del av table (column, values, rows, structure, calc, timeseries, regex, geo, graph, model_file, plan, code)",
    "dataset id or exact name: only those for its kind; null for all": "datamängdens id eller exakta namn: bara det som gäller dess slag; null för alla",
    "a check from list_checks, such as check.health": "en kontroll ur list_checks, som check.health",
    "the check's arguments as JSON (describe_operation), or null for its own defaults": "kontrollens argument som JSON (describe_operation), eller null för dess egna förval",
    "an analysis from list_analyses, such as analysis.trend": "en analys ur list_analyses, som analysis.trend",
    "the analysis's arguments as JSON (describe_operation), or null for its own defaults": "analysens argument som JSON (describe_operation), eller null för dess egna förval",
    "how many rows to answer, at most 200 (default 50)": "hur många rader svaret har, högst 200 (förval 50)",
    "the number of the saved version, or null for the latest; the answer lists them all": "den sparade versionens nummer, eller null för den senaste; svaret listar alla",
    "the most rows of each list (200)": "hur många rader varje lista har som mest (200)",
    "what the rows are of, at most two (type, the IFC class)": "vad raderna gäller, högst två (type, IFC-klassen)",
    "only this category of the model's table, such as byggdel (building elements), or null for all": "bara den här kategorin i modellens tabell, som byggdel, eller null för alla",
    "only this category of the model's table, such as byggdel (building elements), or null for all; it is not an IFC class": "bara den här kategorin i modellens tabell, som byggdel, eller null för alla; det är ingen IFC-klass",
    "only this schedule, by its name or GlobalId": "bara den här kalkylen, med dess namn eller GlobalId",
    "the name of a new first column with the name of the dataset each row came from, or null for none": "namnet på en ny första kolumn med namnet på datamängden som raden kom från, eller null för ingen",
    "the file's quantity sets, the file and the geometry for what it lacks, or the geometry (file)": "filens mängder, filens och geometrins för det som saknas, eller geometrins (file)",
    "another model (dataset id or exact name), or the number of a saved version of this one, to list what differs from it": "en annan modell (datamängdens id eller exakta namn), eller numret på en sparad version av den här, för att lista det som skiljer",
    "the new dataset's name, or null for a name after the model's": "den nya datamängdens namn, eller null för ett namn efter modellens",
    "the categories of the Swedish declaration or the layers of the building; null for what the country's rules use": "den svenska deklarationens kategorier eller byggnadens skikt; null för det som landets regler använder",
    "which of Boverket's two A1-A3 values (conservative); other databases have one": "vilket av Boverkets två värden för A1-A3 (conservative); andra databaser har ett",
    "the most materials named in lacking (200)": "hur många material som nämns i lacking som mest (200)",
    "an IFC model: dataset id or exact name, from list_datasets": "en IFC-modell: datamängdens id eller exakta namn, ur list_datasets",
    "only this kind, or null for all": "bara detta slag, eller null för alla",
    "words that the name or description must have": "ord som ska finnas i namnet eller beskrivningen",
    "one source's id or exact name, to get its endpoints": "en källas id eller exakta namn, för att få dess hämtningar",
    "the source's id or exact name, from list_sources": "källans id eller exakta namn, ur list_sources",
    "the endpoint's id or exact name, or the database's table; null when there is only one": "hämtningens id eller exakta namn, eller databasens tabell; null när det bara finns en",
    "the endpoint's parameters as a JSON object, e.g. {\"q\": \"detaljplan\"}": "hämtningens fält som ett JSON-objekt, till exempel {\"q\": \"detaljplan\"}",
    "the new dataset's name, or null for the source's own": "den nya datamängdens namn, eller null för källans eget",
    "the most pages to fetch, or null for the source's own limit": "hur många sidor som hämtas som mest, eller null för källans egen gräns",
    "what to make": "vad som ska skapas",
    "the new dataset's name, or null for the kind's own": "den nya datamängdens namn, eller null för slagets eget",
    "the kind's fields as a JSON object, or null for the defaults": "slagets fält som ett JSON-objekt, eller null för standardvärdena",
    "the new name, or null to keep it": "det nya namnet, eller null för att behålla det",
    "the folder, with / between folders, or null to keep it": "mappen, med / mellan mappar, eller null för att behålla den",
    "all its tags, or null to keep them": "alla taggar, eller null för att behålla dem",
    "the new description, or null to keep it": "den nya beskrivningen, eller null för att behålla den",
    "the copy's name, or null for a name after the original's": "kopians namn, eller null för ett namn efter originalets",
    "dataset ids or exact names, or null for all": "datamängdernas id eller exakta namn, eller null för alla",
    "the package's name": "paketets namn",
    "a message to the one who opens it": "ett meddelande till den som öppnar det",
    "a library from this command, to get its types": "ett bibliotek ur det här kommandot, för att få dess typer",
    "a rule's id, such as ramp-slope": "en regels id, som ramp-slope",
    "the regulation, such as BFS 2024:12": "författningen, som BFS 2024:12",
    "chapter and section, such as 2-4": "kapitel och paragraf, som 2-4",
    "the words to search for": "orden att söka efter",
    "the most classes (10)": "hur många klasser som mest (10)",
    "the named view (iso)": "vyn med namn (iso)",
    "degrees clockwise from the model's north, the side the camera looks from": "grader medurs från modellens norr, sidan kameran tittar från",
    "degrees above the horizon (30)": "grader över horisonten (30)",
    "only this storey": "bara den här våningen",
    "only this IFC class with its subclasses, such as IfcWall": "bara den här IFC-klassen med dess underklasser, som IfcWall",
    "STEP ids or GlobalIds to mark, at most 500": "STEP-id eller GlobalId att markera, högst 500",
    "draw only the elements in ids": "rita bara objekten i ids",
    "how the depth is drawn (perspective)": "hur djupet ritas (perspective)",
    "a storey's plan or a vertical section": "en vånings plan eller en lodrät sektion",
    "the storey; a plan needs it": "våningen; en plan behöver den",
    "metres above the floor where the plan is cut (1.2)": "meter över golvet där planen skärs (1,2)",
    "the axis the section runs along (x)": "axeln som sektionen går längs (x)",
    "where the section lies on the other axis, in metres (the middle)": "var sektionen ligger på den andra axeln, i meter (mitten)",
    "where the section's line begins, [x, y] in metres": "var sektionens linje börjar, [x, y] i meter",
    "where the section's line ends, [x, y] in metres": "var sektionens linje slutar, [x, y] i meter",
    "the query's name, or null to list them": "frågans namn, eller null för att lista dem",
    "an IFC class, such as IfcWall": "en IFC-klass, som IfcWall",
    "the property set's name": "egenskapsuppsättningens namn",
    "the property's name": "egenskapens namn",
    "an object's GlobalId": "ett objekts GlobalId",
    "a version index": "ett versionsindex",
    "why, in a sentence, shown to the person": "varför, i en mening, som visas för personen",
    "Python code": "Pythonkod",
    "R code": "R-kod",
    "a read tool, such as get_model_overview or query_elements": "ett läsverktyg, som get_model_overview eller query_elements",
    "a read tool, such as get_plan_overview or list_provisions": "ett läsverktyg, som get_plan_overview eller list_provisions",
    "a read tool, such as get_layer_overview or list_features": "ett läsverktyg, som get_layer_overview eller list_features",
    "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; ids are the column id as it was before the first step": "stegen som en JSON-lista av {\"tool\": operationens namn, argumenten bredvid}; ids är kolumnen id som den var före det första steget",
    "also try the steps on a copy of the model (needs the app's Python, which starts after the person's yes)": "pröva också stegen på en kopia av modellen (kräver appens Python, som startar efter personens ja)",
    "chart id or name": "diagrammets id eller namn",
    "column name": "kolumnens namn",
    "column names, or null for all": "kolumnernas namn, eller null för alla",
    "column to make one chart per value of": "kolumn som ger ett diagram per värde",
    "column to make one document per value of": "kolumn som ger ett dokument per värde",
    "column to sort by": "kolumn att ordna efter",
    "conditions that must all hold, or null": "villkor som alla ska gälla, eller null",
    "dashboard id or name": "dashboardens id eller namn",
    "dataset id or exact name, from list_datasets": "datamängdens id eller exakta namn, ur list_datasets",
    "dataset id or name, or null for all": "datamängdens id eller namn, eller null för alla",
    "dataset it is done on": "datamängden det görs på",
    "dataset whose recipe is used": "datamängden vars recept används",
    "file format": "filformat",
    "file format; original: the file as it was read in, unchanged (models, plans, rasters, documents); xplangml: a German plan with the changes made in the app": "filformat; original: filen som den lästes in, oförändrad (modeller, planer, raster, dokument); xplangml: en tysk plan med ändringarna gjorda i appen",
    "flow id or name": "flödets id eller namn",
    "its arguments as a JSON object, or null": "dess argument som ett JSON-objekt, eller null",
    "its arguments as a JSON object, or null. query_elements: ifc_class, storey, name_contains, type_name, property_set, property_name, property_value, missing_property, limit; get_element: id or guid; get_topology: storey; get_parameters: ids; search_ifc_class: query, limit; get_class_suspects: check, limit; the others take none": "dess argument som ett JSON-objekt, eller null. query_elements: ifc_class, storey, name_contains, type_name, property_set, property_name, property_value, missing_property, limit; get_element: id eller guid; get_topology: storey; get_parameters: ids; search_ifc_class: query, limit; get_class_suspects: check, limit; de andra tar inga",
    "list id or name": "listans id eller namn",
    "none (also null) or osm": "none (också null) eller osm",
    "priority": "prioritet",
    "rows to return, 1–200": "antal rader, 1–200",
    "rows to skip": "rader att hoppa över",
    "script id or name, from list_items scripts": "skriptets id eller namn, ur list_items scripts",
    "sort from the largest": "ordna från det största",
    "operation id from list_operations": "åtgärdens id ur list_operations",
    "template id or name": "mallens id eller namn",
    "the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import": "OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta",
    "the aggregate for y, or null": "sammanräkningen för y, eller null",
    "the chart type": "diagramtypen",
    "the chart's name": "diagrammets namn",
    "the dashboard's name": "dashboardens namn",
    "the charts by id or exact name, in order": "diagrammen med id eller exakt namn, i ordning",
    "how many charts beside each other, 1 to 3; null is 2": "hur många diagram bredvid varandra, 1 till 3; null är 2",
    "columns to filter all the charts by, or null": "kolumner att filtrera alla diagrammen på, eller null",
    "what it shows, or null": "vad den visar, eller null",
    "the flow's name": "flödets namn",
    "what the flow does, or null": "vad flödet gör, eller null",
    "go on after a step that fails; null is no. A step the person says no to always ends the flow": "fortsätt efter ett steg som misslyckas; null är nej. Ett steg som personen säger nej till avslutar alltid flödet",
    "the places of the steps that ask when they run, as 2 or 2.1": "platserna för de steg som frågar när de körs, som 2 eller 2.1",
    "the column on the x axis": "kolumnen på x-axeln",
    "the column on the y axis, or null to count rows": "kolumnen på y-axeln, eller null för att räkna rader",
    "the column that colours the series, or null": "kolumnen som färgar serierna, eller null",
    "the comment": "kommentaren",
    "the file's name with its ending, such as kommuner.csv; the dataset is named after it": "filens namn med ändelse, till exempel kommuner.csv; datamängden får namn efter den",
    "a web address (https) to fetch the file from": "en webbadress (https) att hämta filen från",
    "the content as text, such as CSV, JSON or IFC": "innehållet som text, till exempel CSV, JSON eller IFC",
    "the content of any file as base64, at most 64 MB": "innehållet i vilken fil som helst som base64, högst 64 MB",
    "how many entries at most, 200 or fewer (50)": "högst så många rader, 200 eller färre (50)",
    "the file's exact name, from list_files": "filens exakta namn, ur list_files",
    "file format; original: the file as it was read in, unchanged; plan-xplan: a German plan with the changes made in the app; bcf: a dataset of issues with their comments and pictures, which the person reviews as the file is made; those of a kind (model-, plan-, raster-, graph formats) only for a dataset of that kind, and the error lists what this one has": "filformat; original: filen som den lästes in, oförändrad; plan-xplan: en tysk plan med ändringarna som gjorts i appen; bcf: en datamängd med ärenden, med kommentarer och bilder, som personen granskar när filen skrivs; de som hör till ett slag (modell-, plan-, raster- och grafformat) bara för en datamängd av det slaget, och felet räknar upp vad den här har",
    "the description": "beskrivningen",
    "the file's exact name or document id": "filens exakta namn eller dokument-id",
    "the map chart's id or exact name": "kartans id eller exakta namn",
    "the map's name": "kartans namn",
    "the new dataset's name, or null for the list's": "den nya datamängdens namn, eller null för listans",
    "the library, an IFC model: dataset id or exact name, from list_datasets": "biblioteket, en IFC-modell: datamängdens id eller exakta namn, ur list_datasets",
    "whose library it becomes": "vems bibliotek det blir",
    "the id or exact name of the library on that level that this is the next version of; null for a new library": "id eller exakt namn på det bibliotek på den nivån som detta är nästa version av; null för ett nytt bibliotek",
    "a new library's name; null for the dataset's": "ett nytt biblioteks namn; null för datamängdens",
    "the project's id or exact name (cde_list_projects)": "projektets id eller exakta namn (cde_list_projects)",
    "the statement": "satsen",
    "the steps as a JSON array": "stegen som en JSON-lista",
    "the template's name": "mallens namn",
    "the template: Markdown with tags": "mallen: Markdown med taggar",
    "the title": "rubriken",
    "the topic's guid or exact title": "ärendets guid eller exakta rubrik",
    "topic_status": "status (topic_status)",
    "topic_type": "typ (topic_type)",
    "what the plan is called": "vad planen heter",
    "what to list": "vad som ska listas",
    "why, in a sentence, kept with the step": "varför, i en mening som sparas med steget",
    "the parameters as a JSON object, e.g. {\"column\": \"a\", \"name\": \"b\"}": "parametrarna som ett JSON-objekt, till exempel {\"column\": \"a\", \"name\": \"b\"}",
    "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made": "stegen som en JSON-lista av {\"tool\": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort",
}
WORDS = {
    "sv": {
        "title": "Kommandon", "groups": {"datasets": "Datamängder", "operations": "Åtgärder och operationer", "checks": "Kontroller och analyser", "model": "Byggnadsmodeller", "places": "Planer, kartlager och ritningar", "charts": "Diagram, kartor och dashboards", "documents": "Dokument", "files": "Filer", "flows": "Flöden", "code": "Kod", "server": "OpenCDE-servern"},
        "intro": "Kommandona är appens funktioner utan gränssnitt: i flöden, från kommandoraden och för en AI (genom MCP), och i appens Python och R. Samma sak heter samma överallt. Sidan skrivs ur appens register. På kommandoraden ger `python tools/dataspatium.py run <kommando> --help` samma sak, också när appen är stängd.",
        "rules": ["Ett kommando som ändrar något godkänns i appen innan det körs, utom i ett flöde som du själv startar.",
                  "Text som skickas till en server går först genom granskningen före delning. Utan någon vid skärmen skickas inget.",
                  "Argument som får vara null kan utelämnas. Argument som är JSON kan skrivas som text eller som objekt och listor.",
                  "En åtgärd eller operation är också ett kommando med sin adress: `table.rename_column` eller `model.create_wall`, med `dataset` och operationens argument. Modellens operationer står i [Modelloperationer](modelloperationer.md); planernas, kartlagrens och ritningarnas listar `list_operations`.",
                  "En AI får ett körningsnummer när ett kommando tar längre än ungefär 50 sekunder. `read_run` hämtar svaret och `stop_run` avbryter. De finns bara för den AI-anslutning som startade kommandot. En ändring görs hel eller inte alls. Hade en plan eller ett flöde hunnit med några steg ligger de kvar, och svaret säger vilka.",
                  "En bild i ett svar står i `image` med `mime_type`, `base64`, `width` och `height`. En AI får den som en bild. Högst 1 000 000 tecken base64 ryms.",
                  "Ett kommando utifrån svarar när det som ändrats är sparat i webbläsaren. Tar det mer än fem sekunder, som i en stor modell, står `saving` i svaret, och i varje senare svar tills det är sparat: låt fliken vara öppen så länge. Gick det inte att spara säger `save_error` varför. Misslyckas det efter ett svar med `saving`, står `save_error` i nästa svar, också i det från en läsning som `list_datasets`, i en ny session och till ett annat program, tills det är sparat: fråga alltså en gång till efter `saving`.",
                  "Ett gammalt namn fungerar, men visas inte i listorna. Svaret säger det nya i `renamed_to`.",
                  "I appens Python och R kör `dm_run` ett kommando, `dm_commands` listar dem och `dm_help` visar argumenten. I Python skrivs `await` framför. Det gäller kod som du själv kör: konsolen, en anteckningsbok eller ett sparat skript, aldrig ett steg i ett recept eller ett diagrams kod. Efter ett nej frågar körningen inte igen.",
                  "I R körs ett uttryck om från början när det bett om ett kommando, med svaret på plats. Variabler, filer och slumptal återställs först. Skriv därför helst `svar <- dm_run(…)` på en egen rad, i synnerhet i en lång slinga. En lista med ett enda värde skrivs `list(…)`."],
        "for": "För slagen", "needs": "Behöver", "need": {"net": "nätet", "file": "en fil", "python": "appens Python"}, "addresses": "Varje kontroll och analys",
        "addresses.intro": "Var och en körs med `run_check` eller `run_analysis`, eller med sin adress som kommando: `dataset`, argumenten här och `limit`. Det som inte är prövat står i `untried` med skälet och räknas aldrig som utan fynd. En kontroll läser, och ändrar inget.",
        "writes": "Ändrar", "reads": "Läser", "attended": "kan behöva fråga dig, och körs därför inte i ett flöde vid start", "sends": "skickar text från appen",
        "tier": {"documents": "Dokument", "bim-gis": "BIM och GIS", "experimental": "Experimentell"}, "from": "från nivån", "old": "hette", "args": "Argument", "alike": "Samma fält som `{}`.", "none": "Inga argument.", "answer": "Svar", "example": "Exempel", "may": "får utelämnas", "or": "eller",
        "types": {"string": "text", "integer": "heltal", "number": "tal", "boolean": "ja eller nej", "array": "lista", "object": "objekt"}},
    "en": {
        "title": "Commands", "groups": {"datasets": "Datasets", "operations": "Operations", "checks": "Checks and analyses", "model": "Building models", "places": "Plans, map layers and drawings", "charts": "Charts, maps and dashboards", "documents": "Documents", "files": "Files", "flows": "Flows", "code": "Code", "server": "The OpenCDE server"},
        "intro": "The commands are the app's functions without its interface: in flows, from the command line and for an AI (through MCP), and in the app's Python and R. The same thing has the same name everywhere. This page is written from the app's register. On the command line `python tools/dataspatium.py run <command> --help` gives the same, also when the app is closed.",
        "rules": ["A command that changes something is approved in the app before it runs, except in a flow you start yourself.",
                  "Text sent to a server goes through the review before sharing first. With nobody at the screen nothing is sent.",
                  "Arguments that may be null can be left out. Arguments that are JSON can be written as text or as objects and lists.",
                  "An operation is also a command by its address: `table.rename_column` or `model.create_wall`, with `dataset` and the operation's arguments. The model's operations are in [Model operations](modelloperationer.md); `list_operations` lists those of plans, map layers and drawings.",
                  "An AI gets the number of a run when a command takes longer than about 50 seconds. `read_run` gets the answer and `stop_run` stops it. They exist only for the AI connection that started the command. A change is made whole or not at all. The steps a plan or a flow had time for stay, and the answer names them.",
                  "A picture in an answer stands in `image` with `mime_type`, `base64`, `width` and `height`. An AI gets it as a picture. At most 1,000,000 characters of base64 fit.",
                  "A command from outside answers when what it changed is saved in the browser. When that takes more than five seconds, as in a large model, the answer has `saving`, and so has each later answer until it is saved: leave the tab open meanwhile. When it could not be saved, `save_error` says why. When the save fails after an answer with `saving`, the next answer has `save_error`, also that of a read such as `list_datasets`, in a new session and to another program, until it is saved: so ask once more after `saving`.",
                  "An old name works but is not listed. The answer gives the new one in `renamed_to`.",
                  "In the app's Python and R `dm_run` runs a command, `dm_commands` lists them and `dm_help` shows the arguments. In Python `await` stands before it. This is for code that you run yourself: the console, a notebook or a saved script, never a step in a recipe or a chart's code. After a no the run does not ask again.",
                  "In R an expression that has asked for a command is evaluated again from its start, with the answer in place. Variables, files and random numbers are put back first. So write `answer <- dm_run(…)` on a line of its own when you can, above all in a long loop. A list of a single value is written `list(…)`."],
        "for": "For the kinds", "needs": "Needs", "need": {"net": "the network", "file": "a file", "python": "the app's Python"}, "addresses": "Every check and analysis",
        "addresses.intro": "Each is run with `run_check` or `run_analysis`, or by its address as a command: `dataset`, the arguments here and `limit`. What was not tried stands in `untried` with the reason and never counts as no findings. A check reads, and changes nothing.",
        "writes": "Changes", "reads": "Reads", "attended": "may have to ask you, so it does not run in a flow at start", "sends": "sends text from the app",
        "tier": {"documents": "Documents", "bim-gis": "BIM and GIS", "experimental": "Experimental"}, "from": "from the tier", "old": "was", "args": "Arguments", "alike": "The same fields as `{}`.", "none": "No arguments.", "answer": "Answer", "example": "Example", "may": "may be left out", "or": "or",
        "types": {"string": "text", "integer": "whole number", "number": "number", "boolean": "yes or no", "array": "list", "object": "object"}},
}


def read_register(path=REGISTER):
    """The register: strict JSON between the two marker lines of the script."""
    text = path.read_text(encoding="utf-8")
    return json.loads(text.split("// register:begin\n", 1)[1].split("// register:end", 1)[0])


def types_of(schema):
    kinds = schema.get("type") or []
    return [kinds] if isinstance(kinds, str) else kinds


def argument(name, schema, w, lang, own=None, at=""):
    kinds = [w["types"][k] for k in types_of(schema) if k != "null"]
    text = schema.get("description") or ""
    if lang == "sv" and own is not None:
        text = own.get(name, "")
    elif lang == "sv" and text:
        if text not in SV:
            raise SystemExit(f"tools/commands.py: no Swedish text (SV) for the argument {name}: {text}")
        text = SV[text]
    facts = [", ".join(kinds)] + ([w["may"]] if "null" in types_of(schema) else [])
    values = ": " + ", ".join(f"`{v}`" for v in schema["enum"] if v is not None) if schema.get("enum") else ""
    text = (text + values).lstrip(": ")
    return f"- `{at}{name}` ({', '.join(facts)})" + (f": {text}." if text else "")


def arguments(props, w, lang, own=None, at=""):
    """The arguments a line each, and after one that is an object, or a list of objects, its fields by their path; those of an earlier one alike are not told twice."""
    out, told = [], {}
    for name, schema in props.items():
        inner = schema.get("properties") or (schema.get("items") or {}).get("properties")
        line = argument(name, schema, w, lang, own, at)
        key = json.dumps(inner, sort_keys=True)
        out.append(line + (f" {w['alike'].format(told[key])}" if inner and key in told else ""))
        if inner and key not in told:
            told[key] = at + name
            out += arguments(inner, w, lang, None, at + name + ("." if schema.get("properties") else "[]."))
    return out


def in_python(value):
    """A JSON value as Python writes it."""
    if isinstance(value, dict):
        return "{" + ", ".join(f"{json.dumps(k, ensure_ascii=False)}: {in_python(v)}" for k, v in value.items()) + "}"
    if isinstance(value, list):
        return "[" + ", ".join(in_python(v) for v in value) + "]"
    return repr(value) if value is None or isinstance(value, bool) else json.dumps(value, ensure_ascii=False)


def r_name(name):
    return name if re.fullmatch(r"[A-Za-z.][\w.]*", name) and name not in ("if", "else", "repeat", "while", "function", "for", "next", "break", "in") else f"`{name}`"


def in_r(value):
    """A JSON value as R writes it: a list of plain values of one kind with c(), any other with list()."""
    if isinstance(value, dict):
        return "list(" + ", ".join(f"{r_name(k)} = {in_r(v)}" for k, v in value.items()) + ")"
    if isinstance(value, list):
        plain = len(value) > 1 and len({type(v) for v in value}) == 1 and isinstance(value[0], (str, int, float))
        return ("c(" if plain else "list(") + ", ".join(in_r(v) for v in value) + ")"
    return {None: "NULL", True: "TRUE", False: "FALSE"}[value] if value is None or isinstance(value, bool) else json.dumps(value, ensure_ascii=False)


def in_code(name, example, language):
    """The example as a call of dm_run in Python or R."""
    if language == "python":
        given = [f"{k}_={in_python(v)}" if keyword.iskeyword(k) else f"{k}={in_python(v)}" for k, v in example.items()]
        return "await dm_run(" + ", ".join([f'"{name}"'] + given) + ")"
    return "dm_run(" + ", ".join([f'"{name}"'] + [f"{r_name(k)} = {in_r(v)}" for k, v in example.items()]) + ")"


def listed(entries, w, lang):
    """The checks and analyses by their addresses, each with its summary, what it needs and its arguments."""
    out = []
    for e in entries:
        out += [f"### {e['address']}", "", e["summary"][lang], "", f"{w['for']}: " + ", ".join(f"`{k}`" for k in e["for"]) + "." + (f" {w['needs']}: " + ", ".join(w["need"][n] for n in e["needs"]) + "." if e["needs"] else ""), ""]
        args = e["parameters"]["properties"]
        out += arguments(args, w, lang, e["arguments_sv"]) + [""] if args else [w["none"], ""]
    return out


def page(register, lang):
    w = WORDS[lang]
    out = [f"# {w['title']}", "", w["intro"], ""] + [f"- {r}" for r in w["rules"]] + [""]
    for group, heading in w["groups"].items():
        mine = [c for c in register["commands"] if c["group"] == group]
        if not mine:
            continue
        out += [f"## {heading}", ""]
        for c in mine:
            facts = [w["writes"] if c["writes"] else w["reads"]] + [w[k] for k in ("attended", "sends") if c.get(k)]
            if c["tier"] != "documents":
                facts.append(f"{w['from']} {w['tier'][c['tier']]}")
            if c.get("replaces"):
                facts.append(f"{w['old']} " + f" {w['or']} ".join(f"`{o}`" for o in c["replaces"]))
            out += [f"### {c['name']}", "", c["summary"][lang], "", "; ".join(facts) + ".", ""]
            args = c["parameters"]["properties"]
            out += [f"{w['args']}:", ""] + arguments(args, w, lang) + [""] if args else [w["none"], ""]
            fields = (c["returns"].get("properties") or {}).keys()
            if fields:
                out += [f"{w['answer']}: " + ", ".join(f"`{f}`" for f in fields) + ".", ""]
            given = f" --args '{json.dumps(c['example'], ensure_ascii=False)}'" if c["example"] else ""
            out += [f"{w['example']}:", "", "```sh", f"python tools/dataspatium.py run {c['name']}{given}", "```", ""]
            for language in ("python", "r"):
                out += [f"```{language}", in_code(c["name"], c["example"], language), "```", ""]
    out += [f"## {w['addresses']}", "", w["addresses.intro"], ""] + listed(read_register(CHECKS)["entries"], w, lang)
    left = {c["group"] for c in register["commands"]} - set(w["groups"])
    if left:
        raise SystemExit("tools/commands.py: a group without a heading: " + ", ".join(sorted(left)))
    return "\n".join(out).rstrip("\n") + "\n"


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    register = read_register()
    wrong = 0
    for lang in WORDS:
        path = ROOT / "presets" / "help" / lang / DOC
        text = page(register, lang)
        if "--check" in sys.argv[1:]:
            if not path.is_file() or path.read_text(encoding="utf-8") != text:
                print(f"commands: {path.relative_to(ROOT).as_posix()} is not what the register gives; run python -I tools/commands.py")
                wrong = 1
        else:
            path.write_text(text, encoding="utf-8", newline="\n")
    if not wrong:
        print(f"commands: {len(register['commands'])} commands, the pages are current")
    return wrong


if __name__ == "__main__":
    sys.exit(main())
