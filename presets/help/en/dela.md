# Share

The Share mode gathers everything about giving data to other people and devices. Export is about files to your own
computer; Share about bundles, GitHub, devices, the share menu, publishing and receiving. Before datasets leave
the app they go through a review of personal data (see below).

## Bundle

A bundle is a ZIP file with chosen datasets and what belongs to them: charts, dashboards, templates, notebooks and
scripts, together with a message, the sender's name and a change log of what has been done with each dataset since
it was last shared. *Create bundle* opens the dialog with all datasets preselected; with a dataset selected there is
also *Bundle only this one*. The recipient opens the bundle under *Receive* and sees the message and the changes
before anything is taken in. The inspector shows how much there is to share. See also [format.md](format.md) on how
the bundle is built.

**The files.** A dataset with files shows how large they are, and you can leave them behind to make the bundle smaller. The rows follow. Without its files a picture collection shows only the facts about the pictures, and a document its text. A raster leaves only its original files behind and keeps its previews and thumbnails, so the size is that of the originals; a saved orthophoto has no originals to leave.

**Data package.** Under *More options*, *Also as a data package (CSV) for other programs* makes the tables go along as a
Frictionless data package in the folder `datapackage` of the bundle too: a CSV file per table and `datapackage.json` with the
columns' types and labels. It is written from the copies that leave the app, so the review's choices (dropped and pseudonymised
columns) apply there too. The folder alone can be read by programs such as R, Python and QGIS, and by Dataspatium itself as a data
package.

## GitHub

The workspace as a folder in a GitHub repository, preferably private. Enter the repository (`owner/name`), branch
and folder, and a fine-grained access token that may only read and write the contents of that repository. The token
is used for the session or stored encrypted; nothing is sent until you press *Push to GitHub*, *Fetch from
GitHub* or *Propose on GitHub*. Only changed files are sent, in one commit with your message. When fetching you choose, as for bundles,
whether datasets that already exist are replaced (your own version is kept under *Versions*). The first time, the
app asks for permission to contact GitHub (see *Internet access* in [anvandarguide.md](anvandarguide.md)).

## Working together through GitHub

When you fetch from GitHub, what is here is compared with what was fetched, by their histories. The dialog says for each
dataset who has changed what, and comments and notes from both sides are always kept.

- If only the other side has changed the data, that version comes in and yours is kept as a version to go back to.
- If only you have changed the data, your version stays.
- If both have, you choose: keep both, with the fetched one as a dataset of its own, keep yours or take the fetched one. Keeping
  both is the default, so nothing is lost.

Comments from others that you have not read show in the status bar. A click opens them, and the name of the writer stands by
each comment. The name is what that person has given.

An IFC model can also be proposed as a pull request on GitHub. Choose the model in the list and press *Propose on GitHub* under
the GitHub card. The repository, branch and folder are the card's, and the access token then also needs *Pull requests: Read
and write*.

- You write the pull request's title and description and a message for the commit. Then the model goes through the review
  before sharing, and the reviewed copy of the model's file is what is sent.
- The file goes on a new branch, `dataspatium/<the model's name>-<date and time>`, made from the card's branch, and a pull
  request is opened from the new branch to the card's branch. The link to it shows on the card.
- The file goes where the model was proposed last time, else as `datasets/<id>.ifc` in the card's folder, the way the workspace
  names the dataset. A model fetched from a GitHub address in the same repository (*Web address* in Import) goes back to the
  same file, and the file as it was fetched is its base.
- If the file on the branch has changed since the model's base, that is the file it came from or the one on the branch when it
  was first proposed, the changes are merged with yours first, as in *To the CDE*. When the merge is clean, the model here becomes
  the merged one and that is what is proposed; the merge can be undone. When there are conflicts they are listed, and nothing is
  sent. When the app does not know which version the model builds on, no merge is made, and the card says so. Bytes that would be
  lost and the encoding per file are handled as in *To the CDE*.
- If the branch changes while the proposal is made, it is made once more against the new version.
- Everything goes to api.github.com alone, after the consent for GitHub, and the token comes from the app's secrets. When the
  token or the permission is missing, the branch is there already or the file is larger than 100 MB, the card says what you can do.

## Devices

Direct transfer to phones, tablets and other computers over the local network, without a server. The computer
shows a QR code; the phone scans it with the camera and opens Dataspatium Mobile, which receives bundles and files,
shows the tables and can forward them or hand them to another computer. The first time, the phone shows a code
that is typed into the computer and the devices are paired; after that one scan is enough. Both devices show the
same verification code, and the receiver approves before anything is received. Two computers connect with pasted
codes. The whole flow, requirements and troubleshooting are in [mobil.md](mobil.md). The button *QR code for the
mobile page* shows the address to scan for opening the mobile page the first time.

When the computer has a camera the code can be read with it instead of pasted: *Scan with the camera* beside the field for the
other device's code, and beside the field for the phone's answer code. The browser asks about the camera, and the picture never
leaves the computer; where the browser has no QR reader of its own (Edge and Firefox on Windows) jsQR is used.

Outside the local network a STUN server is needed, which tells the device its public address. Give it under *More options* on the
card This device (for example `stun:stun.example.org:3478`); by default there is none, and only the local network is used. When a
connection starts the app asks about the purpose STUN before the server is contacted, and the QR code says which server is used so
that the phone can ask about the same one. If you say no, the app connects within the local network only.

## Review before sharing

Everything that leaves the app through bundles, devices or the share menu is reviewed first, and the review covers the whole file. The app looks for identity numbers, e-mail addresses and
phone numbers, both in whole columns and inside running text, and lists what otherwise comes along without showing in the table. For each part you choose what happens in the copy.

| Part | Choice |
|---|---|
| Column with identity numbers, e-mail or phone | Keep, pseudonymise or drop. Pseudonymise means that the same value gives the same code, but the value cannot be read back |
| Running text, such as the paragraphs of documents | Keep, mask the matches or drop the column |
| The graph's edges and the model's properties | Keep, mask the matches or remove in the copy |
| Original files | Keep or remove. They cannot be pseudonymised, so removal is suggested when anything else changes |
| Pictures | Keep or remove. The position is removed separately, both from the table and from the picture file |
| Comments and authors in the documents' metadata | Keep or remove |
| Collected rows | Who collected can be pseudonymised, and the position can be removed |

A raster's original files (GeoTIFF) can carry tags that name a person, such as Artist, HostComputer, IPTC and GDAL_METADATA. The app
never reads out the values, but the review names the tags by the file and then suggests removing the originals. The copy keeps the
raster's previews and thumbnails (see [raster.md](raster.md#export-and-share)), but not the files whose rows you have removed. The
raster's attribution, the text from the files' Copyright tag, follows the choice for the column *kalla*.

A dataset marked *Sensitive* in Manage (ISO 19650-5) is named first in the review on every way out, also when there is nothing else to
choose, and the button is then called *Share anyway*; share it only with those who need the information. When something is
published to anyone, those marked *Internal* are named too.

Only the copy that is shared changes, and the dataset in the app stays as it is. If you change anything, neither the change log nor the recipe comes along, since they can hold the original values.
Bundles are also cleaned of traces of removed values in the file itself.

The review does not see everything. Names, addresses and the contents of original files and pictures you have to judge yourself. A bundle carries charts, dashboards and notebooks only for the chosen
datasets. Personal data in them, in templates and scripts, in the notebooks' saved outputs and in the datasets' names and file names is listed
under *What else the package carries* and masked in the copy, unless you choose to keep it, remove the outputs or leave the file out.

A sync to **GitHub** must be able to come back as it was, so nothing can be pseudonymised there. Instead the app shows what may be personal data before you send. **Publish** creates an HTML page with
the values the charts show, so check them before you put the page out.

### Personal data in an IFC model

A model handed to an authority becomes a public record, and the IFC file carries more than the 3D view shows. For an IFC model the review therefore looks inside the
file itself. The tables of elements and properties are built from the file and are not listed apart.

| Part of the model | What is found |
|---|---|
| People (IfcPerson) | Names, identification and the person's addresses with e-mail and phone |
| The organisations' addresses | Postal addresses, e-mail and phone (IfcPostalAddress, IfcTelecomAddress) |
| The owner history (IfcOwnerHistory) | The user who owns or last changed the objects, and the application |
| The file header (FILE_NAME) | Author, organisation and the person who authorised the file |
| Actors and occupants (IfcActor, IfcOccupant) | The roles and the people they point to |
| Free text | E-mail addresses, identity numbers and phone numbers in names, descriptions and properties, with the same checks as in tables |

Each part can be kept, pseudonymised or removed in the copy. The default is to pseudonymise people, owner history and actors, and to remove addresses, the
header and the matches in free text.

- *Pseudonymise* replaces names, identities and addresses with codes. The same value gives the same code in the file and in the tables. The application in the
  owner history stays.
- *Remove in the copy* empties the header and removes the addresses, the actors and the owner history. In IFC2X3, where every object must have an owner history,
  the objects get the app's neutral one instead. People who remain become the app's neutral user, and the matches in free text become [***].
- A person who only stood in the owner history or with an actor goes with it.
- GlobalIds, storeys, elements, types and geometry are kept, and the copy's tables are rebuilt from the cleaned file.

This is done by IfcOpenShell in the app's Python. If Python is not running you can only keep the parts or cancel, and the dialog says why. *Start Python* starts it
(the first time it is fetched after your consent), and then the parts get every choice. Names written as plain text in properties are not recognised, so judge
those yourself.

The review of the model applies to every way out: bundles, devices, the share menu, publishing and OpenCDE, also when the model's own IFC file is sent. A sync to
GitHub cannot change anything, so there the review only shows what comes along.

## Share menu

The computer's or phone's own share menu: send a file to e-mail, Teams, messaging apps or other apps. Choose whether
the selected dataset is shared as a file (CSV, Excel, ODS or JSON) or whether all datasets are shared as a bundle,
and press *Share*. The share menu for files exists in Edge and Chrome on Windows and on mobile; in other browsers
(Firefox) the file is saved instead, and the button is then called *Save file*. On a phone with Dataspatium Mobile
installed, files can also be shared *to* Dataspatium from other apps; they end up under *Received* on the mobile
page.

## Publish

A standalone HTML file that works without Dataspatium and can be put on an intranet or sent: dashboards (with the
charts embedded) and documents from templates, filled with the selected dataset. Published files contain data and
charts in clear text; share them only with those who may see the information.

**A dataset as a page of its own.** Under Datasets, a dataset becomes a page in its own form: a text to read, pictures to look through, a map, a network or a table to filter. The page fetches nothing from the network and can be sent as one file. It goes through the review first and shows at most 2,000 rows or 100 pictures.

**Issue report.** Under Issue reports, a dataset of BCF issues becomes a page: how many issues are open, in progress, done and overdue, and then each issue by its state with its type, priority, who it is assigned to, due date, description and the building elements it points at. Overdue issues come first in their group. The page goes through the review first, fetches nothing from the network and shows at most 2,000 issues.

## Publishing a workspace

*Publish the workspace* makes a site of the whole workspace or a selection, to put on an intranet or send. It becomes a ZIP
with a start page and a page for each dataset, dashboard and document, with search in tables and a code book under each dataset.
The pages can only be read, hang together with relative links and fetch nothing from the network.

The datasets go through the review and are shown from copies. Dashboards and documents are drawn from the datasets as they are,
so there you are told what they hold and choose yourself whether they come along.

## To the CDE

The tab *To the CDE* sends a dataset to a project on an OpenCDE server such as Dataregium. Choose the server, sign in and choose
the project; then choose whether the dataset is written in a file format or the original file is sent, and whether it goes
through the Documents API, where the server's own page asks for title, version and project and the file then goes up in parts,
or as a BCF document, which takes the file only. The dataset is written from a copy that has been through the review, and
original files get the same warning as in bundles. A dataset fetched from the server can be sent as a new version of its
document, with a message on what the version changes (optional, at most as many characters as the server takes, 2000 on Dataregium), and the card *From the CDE* in
Manage then knows about it. Every send is noted in the dataset's history. A server with
the Documents API alone has no project list here and takes no BCF documents; the server's page asks for the project.

For an IFC model the tab shows the check before sharing that ISO 19650 asks for: the latest IDS check from the card *Validate the
model* in Manage, with how many requirements are met, which IDS file and when, and whether the model has changed since. A model
that has not been checked is said to be so. The line never stops the sending; you decide.

*Workspace bundle* sends a bundle instead of a dataset: the bundle dialog chooses datasets and contents as usual, the review is done,
and the file goes up as a document. The recipient sees the bundle in the source's file list in Import and receives it with a click.

*Propose the changes*: a model fetched from Dataregium that you have since changed in Process, with *Write a table into the
model* or *Python on the model*, can go to the server as a change proposal instead of as a new version of the whole file. The
button stands beside *Send as version* when the server states the capability `ifc_changes` and the model has steps since it was fetched.
The app then fetches the file of the version the model was fetched as from the server, since every step replaces the model's own
file and the app keeps no copy of the base. Python with IfcOpenShell then compares the base with the model's file: the rooted
entities that both files have with the same GlobalId are gone through, and every changed attribute is given in the server's form,
for instance names, descriptions, property values, placements and the storey an element belongs to.

The dialog shows how many changes the proposal carries and what the form cannot express: new and removed elements, new
relationships, property sets and properties, and changed shapes. Those go into the topic's description instead. You write the
title and the description, and the review then shows whether any of the new values looks like personal data. Such changes can be
taken out of the proposal but not pseudonymised, since the value becomes the model's on the server when the proposal is approved.
The proposal carries the base version, your name on the server and the steps that made the change. The server tries the proposal,
and a manager of the project can approve it as the document's next version. When the document has got newer versions you decide
the collisions one by one, the same way as for proposals from the AI panel (see [CAD and BIM](cad-bim.md#change-with-ai)). The model
in the app does not change, except when its base was already out of date (see the next paragraph).

When the server has got a newer version since the model was fetched, the app first merges what came between with your changes,
before anything is sent. It fetches the files of the base version and of the latest version and merges them in the browser with
IFC Three-Way Merge (formerly IfcMerge), by the same rules as the server's merge: the instances are matched on their STEP ids, changes to different attributes of
the same instance go together, both sides' new members of the same relationship are kept, and the owner history is decided
automatically. Your new instances get ids above the highest id the model has ever had, so that no old id comes back, and the
comments on them come along. When your model was written anew with new ids, for example exported again from a modelling program,
its records are first paired with the base version, as the server does. When it merges, the merged file becomes the model here,
as a step you can undo, and the proposal is made
against the latest version and goes through the review as usual. When it conflicts, Share shows the conflicts before anything is sent,
in the same form as the server's: the key (GlobalId and the attribute's name in the schema, such as `ObjectType`, otherwise the STEP
id; in the header the record and the attribute, such as `FILE_DESCRIPTION.description`), the base's, your and the latest version's
value and what each side did, with who deleted an instance that something still refers to. The whole file conflicts when one side has
another schema or has been renumbered, as after a new export, and two instances with the same GlobalId are a conflict too (but not two that already shared a GlobalId in base). When one side deleted an instance and added a new one with the same GlobalId while the other changed it, the line says which new instance the changed one would share its GlobalId with if it were kept. The model
is then unchanged: fetch the latest version with *Check for a new version*, redo the changes there and propose again. When the latest
version cannot be fetched or merged, the proposal is made against the base version as before, and the server decides as always when
the proposal is approved.

Share also says how the files were read when it is worth a word: another encoding than ASCII or UTF-8, a guessed or mixed encoding,
and bytes that could not be read. When bytes would be lost, so that they become replacement characters in the merged file, the app
asks before the model changes or anything is sent, and says how many bytes and in which file. *Send anyway* goes on; *Choose encoding*
stops with the model unchanged. When the model did not become the merged one (conflicts, or you stopped) and a file's encoding was a
guess or bytes were lost, you can give the file its encoding under *More options* (UTF-8, Windows-1252, -1250, -1257, -1254, -1251,
KOI8-R, Windows-1253 or ISO 8859-2, -5 or -7) and choose *Merge again*. A guessed encoding in a merge that went together without lost
bytes is only a line; check characters such as å, ä and ö then, and undo the merge if they came out wrong.

When the change set cannot carry everything that changed, that is new or deleted elements, new relationships, changed shapes or
more changes than a proposal holds, and the server takes whole files (Dataregium names `file_snippet_type`), the app proposes the
whole model file instead. The file goes through the review before sharing just as an upload does, and the reviewed copy is what is
sent, as the topic's own attachment against the base version, with the steps that made the change as its provenance. The file may be
at most as large as the server takes. The server tries it and a manager approves it as a change set. When the file collides with a
newer version the panel shows the collisions, but for a whole file they cannot be chosen one by one: fetch the latest version, redo
the changes and propose again.

When the model does not differ from the base version the app says so at the button. When the server does not take whole files the
app also says so when the changes are only new elements, when nothing that changed can be expressed, or when the changes are more
than a proposal can carry. Use *Send as version* then: the app first merges the whole file with what came between, or the server does when it has ifcmerge.

From Dataregium 0.4.0 the server always merges with IFC Three-Way Merge. When the file was written anew with new ids, for example
exported again from a modelling program, the server first pairs its records with the version it was built on and then merges. After
the upload the app then says how many records were paired and how many could not be (they count as deleted or added), and how many
owner-history conflicts the merge settled in favour of the latest version.

When a new version collides with what came between since the base version, and the server merges with ifcmerge, the panel lists the
collisions. From Dataregium's phase 5.5 the server keeps your upload for a while on a conflict branch, and the panel says until when.
*Compare in 3D* has the server compare the conflict branch with the latest version and opens *Compare versions* in Process, where
the differences are coloured in the model. When the time has passed, or the server has already taken the branch away, the panel says
so; fetch the latest version then and redo your changes there.

## Receive

Open a bundle from a file (drop it on the surface) or from a web address. Sender, message and changes are shown
first; datasets that already exist can be replaced with the bundle's version, otherwise they are skipped. A backup
(ZIP from *Back up the workspace*) can also be opened here, but belongs under Manage, Workspace.

## What is not possible

A browser cannot be a server, so others cannot fetch data from your computer when it is off or when they are not on
the same network; then a file or a bundle passes through the share menu, a cloud folder (the portable folder under
Manage can live in OneDrive or Dropbox) or GitHub. On the same network the transfer goes directly between the
devices (the Devices tab). `mailto:` links cannot carry attachments; use the share menu or save the file and attach
it.
