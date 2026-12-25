# Questions and answers

## Where is my data?

In the browser on your computer, in the browser and profile you use. Nothing is sent away. If you clear the browser's data everything is
gone, so make a backup, see [Save and back up](anvandarguide.md#save-and-back-up).

## Do I need the internet?

No, not for most things. The network is needed when you fetch open data, background maps and some additions such as Python. The app asks the
first time, and you change the answer in *Manage*, under *Workspace* and *Internet access*. Additions are saved and then work without a
network.

## May I use the app at work?

Yes, if the use is not commercial, for example at a public authority, in a municipality, a school or a non-profit association. Commercial use
requires permission. See [Licences](licenser.md).

## How do I update?

Download the new ZIP file and unpack it in a new folder. Your data remains, since it is in the browser. *Check for updates* in the help says
whether there is a new version. On the web you get the new version by itself. If the app asks you to reload the page, do so.

## Why is the workspace empty?

The browser saves data per address. The app in a folder, the app on the web and the app in another browser each have a workspace of their own.
Move between them with a backup.

## How does Firefox differ from Edge and Chrome?

The portable folder and linked files exist only in Edge and Chrome. The rest works in all three.

## How large files can the app take?

The computer's memory sets the limit. A couple of million rows work well in Edge and Chrome. Close other tabs when you open a large model.

## Why does an API not work?

Usually because the service does not let a browser read the answer (CORS). Download the file by hand or through the bridge, see
[Fetching data](kallor.md). Some services also need a key.

## Why does R or Python take time the first time?

They are unpacked or downloaded the first time. After that it is quicker. Code that hangs is stopped with *Restart R*.

## Can I have the app open in several tabs?

Yes, but do not change the same dataset in two tabs at the same time. The one that saves last wins.

## Can another file on the computer read my data?

In Edge and Chrome all HTML files that you open from the computer share the same storage. So do not open unknown HTML files when you have
sensitive data in the app. Keys are always encrypted. See [Security](sakerhet.md).

## Why are the model's measures or position wrong?

The file can have the wrong unit or lack a position. Measure something you know. The position is corrected with *Place on the map* in *Draw*.
A drawing in DXF often has no unit.

## Can the app run from a web server of my own?

Yes. Put the folder unchanged on a static web server. With https the app can also be installed and R code be interrupted.

## How do I set up the app for an organisation?

Change the file `dataspatium.config.js`, beside `index.html`:

```js
globalThis.DATASPATIUM_CONFIG = {
  tier: 'bim-gis',
  language: 'sv',
  server: { baseUrl: 'https://cde.example.org', name: 'Our Dataregium' },
};
```

- `tier` is the highest tier the users can choose: `documents`, `bim-gis` or `experimental`.
- `language` is the language before the user has chosen one.
- `server` is added as a source the first time. It is not contacted until the user opens it.

Keep a copy of the file. A new version of the app has a new file without your settings.

## Do I not find the answer here?

Ask with [Leave a suggestion](testa.md#leave-a-suggestion).
