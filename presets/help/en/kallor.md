# Fetching data

In *Import* you open files and fetch data from public agencies, databases and servers. Everything you fetch becomes a dataset in your
workspace.

## How to start

1. Go to *Import* and drop a file on the surface. If you want to try first, choose *Example data* or *Sample models* on the left.
2. Look at the preview. For a table, also check the types of the columns.
3. Press *Import*.

Open data from a public agency is fetched like this:

1. Choose *Open APIs* on the left, find the source and press *Add*.
2. Choose a table and variables and press *Save as dataset*.
3. Later, fetch the same table again with one click under *Saved fetches* in *Manage*.

## What you can fetch from

| Source | Used for |
|---|---|
| *Files*, *Paste*, *Web address* | A file or a table you already have |
| *Open APIs* | Statistics and registers from agencies in the Nordic countries, Germany and the EU |
| *Geodata source*, *Geodataportalen* | Map layers from open services |
| *Boundaries for maps* | Municipalities and regions, which come with the app |
| *External database* | A database that answers at a web address |
| *Database through the bridge* | Access, Excel, SQL Server, PostgreSQL and other databases on your computer |
| *OpenCDE* | Models, documents and issues on a project server, see [The server](server.md) |
| *The phone* | What you have collected on the phone, see [Collecting in the field](insamling.md) |

The bridge is a small script that you start yourself on the computer. It is needed because the browser may not open databases. The form
shows what to write. It answers only your own computer, requires a code and changes nothing unless you allow it.

## Good to know

- Some services do not let a browser read them. Then you can download the file yourself or go through the bridge.
- A key is kept only until you close the app, or encrypted with a passphrase that you choose.
- An API of your own is added with *API from file*. The safest way is to export an existing source and change it.

## More help

[Formats](format.md), [Maps](kartor.md) and [Questions and answers](faq.md).
