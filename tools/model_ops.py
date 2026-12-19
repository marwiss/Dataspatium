# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write src/ai/model-ops.js from ifc-model-ops's catalogue (python/ifc-model-ops/model-ops.json, copied unchanged from its
repository: python/ifc-model-ops/LICENSE), so that the AI's write tools take their tools, limits and value lists from the
catalogue instead of keeping their own (B-106, fas 1 b). src/ai/write-tools.js reads the module; its own checks stay where the
catalogue has no field for them.

The module holds the catalogue's form and version, every limit's value by its name, every value list by its name, the tools as the
providers see them (each operation's AI tool and the catalogue's other tools: name, description and the JSON schema of the
arguments) and each operation's effect, ref, server flag and the version it came in. It also holds the SHA-256 of the catalogue
file, which tests/model-ops.test.js compares with the copy.

It writes the handbook's reference of the operations as well, docs/sv/modelloperationer.md and docs/en/modelloperationer.md: each
operation with what it does, its effect, its refs, its arguments and its limits. The Swedish summaries are kept here (SV), since the
catalogue is in English; an operation without one stops the tool. Run tools/wrap_local.py afterwards, as after any change to docs/.

Usage, from the repository's root:

    python -I tools/model_ops.py            write src/ai/model-ops.js and the two documents
    python -I tools/model_ops.py --check    exit 1 when one of them is not what the catalogue gives
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOGUE = ROOT / "python" / "ifc-model-ops" / "model-ops.json"
OUT = ROOT / "src" / "ai" / "model-ops.js"
DOC = "modelloperationer.md"

# What each operation does, in Swedish (the catalogue's summary is English).
SV = {
    "create_storeys_and_grid": "Lägger till våningar, ett rektangulärt rutnät eller båda.",
    "define_type": "Definierar en typ för väggar, bjälklag, tak, beklädnader, pelare, balkar, fundament, räcken, dörrar, fönster eller glasfasader.",
    "create_wall": "Lägger till en rak vägg längs en axel på en våning.",
    "create_slab": "Lägger till ett bjälklag med en kontur på en våning, plant eller med lutning.",
    "create_roof": "Lägger till ett sadeltak, valmat tak, pulpettak eller platt tak av takplattor över en rektangel eller en kontur.",
    "create_dormer": "Lägger till en takkupa med sadeltak eller pulpettak på ett takfall, med väggar, hål i taket och fönster.",
    "create_opening": "Tar upp en öppning i en vägg, med en dörr, ett fönster eller tom.",
    "create_element": "Lägger till en byggdel utan eget verktyg, en trappa, en rak ramp, ett räcke eller en glasfasad.",
    "create_spaces": "Gör rummen som väggarna omsluter till utrymmen (IfcSpace).",
    "set_properties": "Sätter egenskaper i en egenskaps- eller mängduppsättning på element eller typer.",
    "set_classification": "Klassar element med en klass ur ett namngivet klassifikationssystem.",
    "remove_classification": "Tar bort en klass i ett namngivet klassifikationssystem från element eller typer.",
    "assign": "Flyttar element till en våning, ger dem ett material eller båda.",
    "set_material": "Ger ett material i modellen dess kategori, dess densitet, den resurs i ett bibliotek som det står för, ett nytt namn eller en beskrivning.",
    "edit_element": "Ändrar en vägg, ett bjälklag, en öppning eller ett tak på plats och behåller dess GlobalId.",
    "transform_elements": "Flyttar element en sträcka i våningens plan.",
    "delete_elements": "Tar bort element med det som hänger på dem.",
    "set_site": "Placerar modellen på jorden: platsens läge och kartkonverteringen.",
    "set_responsible_party": "Anger organisationen som svarar för modellen, med dess roll.",
    "set_document": "Hänvisar element till ett dokument utanför modellen, som detaljplanen platsen ligger i.",
    "set_group": "Samlar rum i en zon, som en lägenhet eller en brandcell, eller element i ett system, som ett värmesystem.",
    "set_approval": "Godkänner eller släpper objekt under ett namn, som ett kontrollområde frisläppt för produktion, med status, nivå och dag.",
    "append_type": "Hämtar en typ ur ett bibliotek till modellen, med dess ursprung.",
    "update_type": "Uppdaterar en typ i modellen från biblioteket den kom ifrån.",
    "change_type": "Ger element en annan typ av deras klass.",
    "purge_unused": "Tar bort typer, materialuppsättningar, material, profiler, portar och relationer som inget använder.",
    "rotate_elements": "Vrider element kring en lodrät linje i våningens plan.",
    "mirror_elements": "Speglar element på plats i en linje i våningens plan.",
    "copy_elements": "Kopierar element med en förskjutning i våningens plan.",
    "lift_type": "Lyfter en typ ur en annan modell till den här modellen, ett typbibliotek.",
    "edit_fill_type": "Ändrar en dörr- eller fönstertyps karm och bågar: öppningssätt eller indelning, karmens djup och tjocklek och bågarnas djup.",
    "manage_changeset": "Listar det öppna ändringssetets steg, tar bort det sista eller tömmer det.",
    "set_reference_designation": "Ger element och typer en referensbeteckning enligt IEC 81346 (till exempel =A1-UAA001) i Tag, där Praxi lägger den, eller tar bort den.",
    "split_wall": "Delar en vägg i två vid ett avstånd från dess början; öppningarna följer den del de ligger i.",
    "merge_walls": "Slår ihop två väggar som möts ände mot ände på en linje till den första.",
    "align_walls": "Flyttar väggar i sidled så att deras yta till vänster eller höger om en parallell vägg, eller deras mitt, ligger i linje med den väggens.",
    "extend_walls": "Förlänger väggar upp till undersidan av ett bjälklag ovanför och kopplar dem till det.",
    "create_footings": "Lägger en grundsula under var och en av väggarna, centrerad under väggen med överkanten vid väggens underkant.",
    "change_class": "Ger byggdelar en annan IFC-klass på plats, som en proxy som blir en dörr, och behåller deras GlobalId och STEP-id.",
    "define_pset_template": "Definierar en egen egenskapsuppsättning för projektet som en mall i projektbiblioteket.",
    "set_attributes": "Sätter namn, beskrivning, långt namn, objekttyp eller tagg på objekt, vart och ett sitt eget, som en tabell hämtad med GlobalId anger dem.",
    "create_assembly": "Samlar element i en våning till en sammansättning (IfcElementAssembly), som ett bjälklags reglar och skivor.",
    "array_elements": "Upprepar element längs en linje som vanliga kopior, som reglar med ett visst avstånd.",
    "remove_assembly": "Löser upp sammansättningar och lägger tillbaka deras delar i våningen.",
    "create_coverings": "Ger rum golvbeläggning eller innertak, väggars utsida fasadbeklädnad eller bjälklag isolering eller tätskikt (IfcCovering).",
    "create_slab_opening": "Tar upp en bjälklagsöppning eller ett urtag i ett bjälklag eller en takplatta, som ett trapphål (IfcOpeningElement).",
    "define_type_from_element": "Gör en typ ur ett element, med dess form och material, som elementet sedan får (Bonsais omvandling till typ).",
    "create_separation_line": "Ritar en rumsgränslinje där ingen vägg skiljer två rum åt (IfcVirtualElement).",
    "create_terrain": "Gör tomtens terräng ur ett rutnät av höjder eller ur trianglar (IfcGeographicElement TERRAIN).",
    "cut_terrain": "Skär bort marken under en byggnads fotavtryck i en terräng, eller lägger den plan där med en slänt eller ett band runt om.",
    "create_building": "Lägger till ytterligare en byggnad på tomten, med eget läge och egna våningar (IfcBuilding).",
    "create_existing_building": "Lägger till en befintlig byggnad, som grannens hus, som en enkel volym med sin status (IfcBuildingElementProxy).",
    "create_property_line": "Ritar fastighetsgränsen eller en byggnadslinje, som byggnader ska hålla sig bakom, på tomten (IfcAnnotation).",
    "copy_building": "Kopierar en byggnad med allt i den till ett nytt läge på tomten, vriden eller speglad (IfcBuilding).",
    "remove_psets": "Tar bort egenskapsuppsättningar med givna namn, som ett programs egna när innehållet står på IFC:s sätt.",
    "tidy_owner_history": "Slår ihop likadana ägarhistoriker, program, personer och organisationer, och avidentifierar personerna om så önskas.",
    "tidy_relations": "Tar ut delar av ett element ur en egen rumslig behållare, eftersom IFC håller en del i sin helhet.",
    "create_drawing": "Lagrar en plan, sektion eller fasad i modellen på IFC:s sätt: kamera, vyvolym, skala, etiketter och ritningsblad.",
    "update_drawing": "Ändrar en ritning på plats med samma GlobalId: namn, vy, skala, kamera, volym, våning, element, etiketter eller blad.",
    "remove_drawing": "Tar bort en ritning med dess etiketter, grupp, dokument och plats på ett blad; elementen den visar står kvar.",
    "set_material_style": "Ger ett material hur en ritning ritar det där det skärs: konturlinje, skraffering och fyllnad.",
    "set_status": "Markerar element som nya, befintliga, rivs eller tillfälliga, i varje elements egen gemensamma egenskapsuppsättning.",
    "create_phase": "Skapar en fas i arbetet, som rivningen före en ombyggnad, som en aktivitet i projektets tidplan.",
    "assign_phase": "Ger element till en fas, den som bygger eller river dem, eller tar ut dem ur den.",
    "remove_phase": "Tar bort en fas med dess datum, ordningsföljd och tilldelningar; elementen står kvar.",
}
WORDS = {
    "sv": {
        "title": "Modelleringens operationer",
        "intro": [
            "Det här är operationerna som AI-panelen, `dm_changeset` i Analysera och modelleringsverktygen i Bearbeta lägger i ett",
            "ändringsset (se [CAD och BIM](cad-bim.md) och [Python](python.md)). De kommer ur katalogen i",
            "[ifc-model-ops](https://github.com/marwiss/ifc-model-ops), katalog %(version)s i formen `%(form)s`, och sidan skrivs ur den.",
        ],
        "rules": [
            "Längder är meter och vinklar grader. x och y ligger i våningens plan, och z räknas uppåt från våningen.",
            "Ett element eller en typ pekas ut med sitt GlobalId, sitt id i filen eller en referens `new-1`, `new-2` … som ett tidigare steg i samma ändringsset gav.",
            "Ett ändringsset rymmer högst %(max_steps)d steg. Ett argument som är `null` betyder att det inte anges.",
        ],
        "table": ("Operation", "Gör", "Slag", "Referens"),
        "effect": {"create": "skapar", "change": "ändrar", "delete": "tar bort", "project": "ändrar projektet", "read": "läser"},
        "ref": {"none": "–", "one": "en", "per_item": "en per angiven post"},
        "args": "Argument", "limits": "Gränser", "other": "Ändringssetet självt",
        "unit": {"count": "", "characters": " tecken", "m": " m", "deg": "°"},
    },
    "en": {
        "title": "The modelling operations",
        "intro": [
            "These are the operations that the AI panel, `dm_changeset` in Analyse and the modelling tools in Process put in a change",
            "set (see [CAD and BIM](cad-bim.md) and [Python](python.md)). They come from the catalogue of",
            "[ifc-model-ops](https://github.com/marwiss/ifc-model-ops), catalogue %(version)s in the form `%(form)s`, and this page is written from it.",
        ],
        "rules": [
            "Lengths are metres and angles degrees. x and y lie in the storey's plane, and z counts up from the storey.",
            "An element or a type is named by its GlobalId, its id in the file or a ref `new-1`, `new-2` … that an earlier step of the same change set gave.",
            "A change set holds at most %(max_steps)d steps. An argument that is `null` is not given.",
        ],
        "table": ("Operation", "Does", "Effect", "Ref"),
        "effect": {"create": "creates", "change": "changes", "delete": "deletes", "project": "changes the project", "read": "reads"},
        "ref": {"none": "–", "one": "one", "per_item": "one per item listed"},
        "args": "Arguments", "limits": "Limits", "other": "The change set itself",
        "unit": {"count": "", "characters": " characters", "m": " m", "deg": "°"},
    },
}


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(", ", ": "))


def module(raw):
    cat = json.loads(raw)
    sha = hashlib.sha256(raw).hexdigest()
    tools = [{"name": op["name"], "description": op["description"], "parameters": op["tool"]} for op in cat["operations"]]
    tools += [{"name": t["name"], "description": t["description"], "parameters": t["tool"]} for t in cat.get("tools", [])]
    operations = {op["name"]: {"since": op["since"], "effect": op["effect"], "ref": op["ref"], "server": op["server"],
                               "limits": op.get("limits", [])} for op in cat["operations"]}
    lines = [
        "// @ts-check",
        "// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0",
        "/**",
        " * ifc-model-ops's catalogue of the modelling operations, for the AI's write tools (src/ai/write-tools.js). Written by",
        " * tools/model_ops.py from python/ifc-model-ops/model-ops.json (catalogue %s, form %s); do not edit, run the tool." % (cat["catalogue"], cat["form"]),
        " */",
        "(function () {",
        "  'use strict';",
        "  const D = globalThis.Dataspatium;",
        "  D.define('ai/model-ops', [], () => {",
        "    const SHA256 = %s;" % dump(sha),
        "    const FORM = %s;" % dump(cat["form"]),
        "    const VERSION = %s;" % dump(cat["catalogue"]),
        "    /** Each limit's value by its name, in the catalogue's unit (count, characters, m or deg). */",
        "    const LIMITS = {",
    ]
    lines += ["      %s: %s," % (name, dump(v["value"])) for name, v in cat["limits"].items()]
    lines += ["    };", "    /** Each value list by its name. */", "    const ENUMS = {"]
    lines += ["      %s: %s," % (name, dump(v["values"])) for name, v in cat["enums"].items()]
    lines += ["    };", "    /** Each operation's effect, the refs it gives, whether a server runs it, and the version it came in. */",
              "    const OPERATIONS = {"]
    lines += ["      %s: %s," % (name, dump(v)) for name, v in operations.items()]
    lines += ["    };", "    /** The tools as the providers see them: the operations' AI tools, then the catalogue's other tools. */",
              "    const TOOLS = ["]
    lines += ["      %s," % dump(t) for t in tools]
    lines += ["    ];",
              "    return { SHA256, FORM, VERSION, LIMITS, ENUMS, OPERATIONS, TOOLS };",
              "  });",
              "})();",
              ""]
    return "\n".join(lines)


TYPES = {
    "sv": {"string": "text", "number": "tal", "integer": "heltal", "boolean": "sant eller falskt", "object": "objekt", "array": "lista",
           "list of": "lista med %s"},
    "en": {"string": "text", "number": "number", "integer": "whole number", "boolean": "true or false", "object": "object",
           "array": "list", "list of": "list of %s"},
}


def kind(schema, lang):
    """An argument's type in short: text, number, [x, y], a list, an object … with '| null' when it may be left out."""
    names = TYPES[lang]
    types = schema.get("type", [])
    types = types if isinstance(types, list) else [types]
    named = [t for t in types if t != "null"]
    if named == ["array"]:
        items = schema.get("items", {})
        shown = "[x, y]" if items.get("type") == "number" else names["list of"] % kind(items, lang) if "type" in items else names["array"]
    else:
        shown = " | ".join(names.get(t, t) for t in named) or "–"
    return shown + (" | null" if "null" in types else "")


def document(cat, lang):
    """The handbook's reference of the operations in one language, as Markdown."""
    w = WORDS[lang]
    missing = [op["name"] for op in cat["operations"] + cat.get("tools", []) if op["name"] not in SV]
    if missing:
        raise SystemExit("tools/model_ops.py: no Swedish summary (SV) for %s" % ", ".join(missing))
    values = {"version": cat["catalogue"], "form": cat["form"], "max_steps": cat["limits"]["max_steps"]["value"]}
    out = ["# %s" % w["title"], ""]
    out += [line % values for line in w["intro"]] + [""]
    out += ["- %s" % (line % values) for line in w["rules"]] + [""]
    out += ["| %s |" % " | ".join(w["table"]), "|---|---|---|---|"]
    summary = (lambda op: SV[op["name"]]) if lang == "sv" else (lambda op: op["summary"])
    for op in cat["operations"]:
        # The help's anchors keep letters, digits and hyphens (ui/help slug): create_wall is #createwall.
        out.append("| [`%s`](#%s) | %s | %s | %s |" % (op["name"], op["name"].replace("_", ""), summary(op),
                                                       w["effect"].get(op["effect"], op["effect"]), w["ref"].get(op["ref"], op["ref"])))
    for op in cat["operations"]:
        out += ["", "## %s" % op["name"], "", summary(op)]
        if lang == "en":
            out += ["", op["description"]]
        args = op["tool"].get("properties", {})
        out += ["", "%s: %s." % (w["args"], ", ".join("`%s` (%s)" % (name, kind(schema, lang)) for name, schema in args.items()))]
        if op.get("limits"):
            shown = []
            for name in op["limits"]:
                limit = cat["limits"][name]
                value = str(limit["value"]).replace(".", ",") if lang == "sv" else str(limit["value"])  # 0,3 m in Swedish
                shown.append("`%s` %s%s" % (name, value, w["unit"].get(limit.get("unit"), " " + str(limit.get("unit") or ""))))
            out += ["", "%s: %s." % (w["limits"], ", ".join(shown))]
    for tool in cat.get("tools", []):
        out += ["", "## %s" % tool["name"], "", "%s. %s" % (w["other"], SV[tool["name"]] if lang == "sv" else tool["summary"])]
        args = tool["tool"].get("properties", {})
        out += ["", "%s: %s." % (w["args"], ", ".join("`%s` (%s)" % (name, kind(schema, lang)) for name, schema in args.items()))]
    return "\n".join(out) + "\n"


def outputs():
    raw = CATALOGUE.read_bytes()
    cat = json.loads(raw)
    files = {OUT: module(raw)}
    for lang in WORDS:
        files[ROOT / "docs" / lang / DOC] = document(cat, lang)
    return files


def main(argv):
    files = outputs()
    if "--check" in argv:
        stale = [path for path, text in files.items() if not path.exists() or path.read_text(encoding="utf-8") != text]
        for path in stale:
            print("%s is not what %s gives: run python -I tools/model_ops.py" % (path.relative_to(ROOT).as_posix(), CATALOGUE.relative_to(ROOT).as_posix()))
        if not stale:
            print("%s hold" % ", ".join(path.relative_to(ROOT).as_posix() for path in files))
        return 1 if stale else 0
    for path, text in files.items():
        path.write_text(text, encoding="utf-8", newline="\n")
        print("wrote %s" % path.relative_to(ROOT).as_posix())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
