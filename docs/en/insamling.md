# Field collection

With **Field collection** you collect rows where you are, without a computer: you fill them in on the phone, with or without a
network, with photo and position. The form is built on a dataset's columns and rules, so a wrong row shows at once where you stand.
The rows then come back to the computer as a new version of the dataset. The photos become an image collection and the positions end
up on the map.

## The phone in Import

Everything that comes from the phone is under **Phone** in *Common sources* in Import, since the computer brings in what the phone
gives. Phone has two tabs:

- *Pair and receive*: pair the phone with the computer once, and then receive what Dataspatium Mobil sends directly over the
  local network, without a server. You accept before anything is received. Collected rows become a new version of the dataset,
  their photos an image collection, and files are imported as usual.
- *Field collection*: the form the phone fills in.

In Dataspatium Mobil the button is called *Send to the computer*. Under **Devices** in Share you send datasets and files to a
phone or another computer instead, and **Receive** in Share receives bundles from other people.

## How it works

1. In **Import**, choose *Phone* and the tab *Field collection*, and there a dataset or *New dataset*.
2. Decide which fields the phone should ask for, and press *Send to the phone*.
3. The tab *Pair and receive* opens with the form chosen. Connect the phone and send the form. The phone needs a network this
   time.
4. On the phone, open the form and collect rows. No network is needed now.
5. When you are back, press *Send to the computer* and scan the computer's code.
6. The computer shows what has arrived, and you choose *Add*.

## The form

Each column becomes a field. You can switch a column off, change the label and choose whether the field is required. *Keep for the next
row* suits what is the same on many rows, such as a date or an area.

The field's type comes from the column. Value labels and the rule *allowed values* become a list of choices by themselves. You can also
write choices yourself, one per line as `value` or `code = text`, or fetch them with *Fetch choices from the column*.

With *Send the table's rows along* under *More options* the phone gets the table's rows (at most 2,000) to fill in, for example
a list of trees to inspect. Rows without an id in the column `falt_id` get one when the form is sent, and the log says so. On the
phone the rows stand as *to fill in*; only those filled in are sent back, and they update their rows on the computer.

Position and photos can be off, optional or required. Photos are reduced on the phone so that the long side becomes 2048 pixels, unless
you choose something else under *More options*.

*New dataset* takes one column per line, such as `place` or `count: integer`.

Before the form leaves the computer the app shows what goes along. That is fields, labels, choices and rules, never rows.

## The rules

The phone checks the rules with the same SQLite as the computer, so a row is judged alike in both places.

- **Checked on the phone:** ranges, allowed and forbidden values, patterns, formats, length, identity numbers, comparisons between
  columns and free SQL conditions that only use the form's columns.
- **Unique values** are compared only with the rows on the phone. The computer checks against the whole dataset.
- **Checked only on the computer:** completeness, values in another dataset and rules about columns that are not in the form.

An error in the form, such as an empty required field or a letter in a number field, stops the row from being saved. A broken rule stops
it once. If you press Save again the row is kept with the rule noted, since you who stand on the spot may know better than the rule.

## On the phone

The form is at the top of the start page in Dataspatium Mobil. *Save and new row* is the usual way on.

A row you are working on is saved as a draft from the first change, and photos are stored as soon as they are taken. Phones sometimes close
the page when the camera opens. The form then offers *Continue the draft* when you come back.

The phone shows *Works without a network on this phone* when it has all it needs. If it says instead that the page should be opened once
more, do that while you have a network. Install the page on the home screen if you can. Browsers may otherwise clear the storage of pages
that are not used, and on an iPhone that can happen after a week without use.

A form for photos in a model (*To the phone* on the card Photo in the model in Check, see [cad-bim.md](cad-bim.md#photo-in-the-model))
first shows the storey's plan: press where you stand and drag towards what you photograph, then take the photo and write a note.

Rows stay on the phone until you choose *Clear sent*. A sent row can be changed again on the phone: it then becomes a new
version of the same row and is sent anew, and the computer updates the row instead of skipping it as a copy. The same package
twice changes nothing.

If you have no connection to the computer you can use *Share as a file* and send the file another way. It is received under **Receive** in Share.

## On the computer

The rows arrive through *Pair and receive* in Phone or through Receive in Share, and you see them before anything is added.

- The table is first saved as a version, so you can go back.
- Missing columns are added: `falt_id`, `lat`, `lon`, `noggrannhet_m`, `foto`, `insamlad` and `insamlad_av`. If the dataset already has
  columns for longitude and latitude, those are used.
- The dataset opens as a map in Process, since the rows have positions.
- The photos become the image collection *Name: photos*, with the row's position and time. Later deliveries join the same collection.
- The dataset's rules are run on the result, and the log says how many are broken.

Rows are recognised by `falt_id`. The same file can therefore be received twice without anything being doubled, but a row changed on the
computer is not overwritten.

If the dataset is no longer on the computer, a new one with the form's columns is suggested.

### Several phones

Several phones can collect into the same table with the same form. New rows are added separately. When the table's rows go with the
form, two phones can change the same row:

- A change from a phone that got the row after the latest change on the computer overwrites the row as usual.
- A change from a phone that had not seen another phone's later change becomes a **conflict**. The table keeps its values, and the
  phone's wait under *Conflicts between phones* on the right in Field collection. If the phone says the same as the table there is no
  conflict.
- For each conflict you choose *Take the phone's*, which saves a version and writes the phone's values into the row, or *Keep the
  table's*, which drops the phone's change.

Send the form again after a delivery, so that the phones get the latest values.

## Personal data

Position and photos are often personal data, and a photo can show people. Ask only for what is needed, and otherwise switch position and photos off.

The phone asks for permission before it gives out the position, and the position itself goes nowhere until you send the rows. Rows and photos
lie unencrypted in the browser's storage on the phone, so send them and clear them regularly.

## Limits

- Dataspatium Mobil runs from a web address, not from a file, and needs a network the first time.
- The accuracy of a position depends on the phone. The field `noggrannhet_m` says how sure it is.
- Large collections are divided into several files, which are received one at a time.
- Several phones can collect with the same form. Each phone has its own rows, and they are added separately; when two phones change
  the same row you settle the conflict (see *Several phones*). The phones do not see each other's rows until the form is sent again.
