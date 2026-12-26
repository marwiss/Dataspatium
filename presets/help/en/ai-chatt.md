# Let an AI chat control the app

If you have an AI program on the computer, such as Claude, Claude Code or VS Code, it can work in the app while you watch. You write in
the chat what you want. The AI reads in the app at once, and you approve everything that changes something in the app first.

There are two ways. Claude Desktop has an extension that you install once. Other programs connect through the bridge, a small program that
you start yourself.

## Claude Desktop, with the extension

1. Download [dataspatium.mcpb](https://github.com/MarWiss/Dataspatium/releases/latest/download/dataspatium.mcpb).
2. Double-click the file. Claude shows what the extension is and what it may do. Press "Install". If nothing opens, choose Settings,
   Extensions, Advanced settings and "Install Extension…" in Claude and pick the file.
3. If you have the app in a folder rather than on the web, write the path to `index.html` in the extension's setting "The app's address".
4. Write in the chat: "Open Dataspatium". The app opens in the browser and asks whether to connect. Answer *Yes, connect*. The app also
   asks about internet access, since it is to talk with a program on the computer.
5. Ask for what you want, for example "Which datasets do I have?"

Nothing else needs to be installed. On a computer run by an organisation, the administrator may have turned extensions off.

## Other programs, without an extension

1. Go to *Manage*, choose *Workspace* and press *Connect an AI chat* under *Internet access*. It says what to do on your computer.
2. Start the bridge. On Windows you double-click `start-bridge.cmd`. On Mac and Linux you run `sh start-bridge.sh` in a terminal, and
   Python 3 is needed. If you have the app in a folder, the files are in `tools`. On the web you download them where the button is.
3. The app opens and asks. Answer *Yes, connect*. If you have the app open already, you can paste the link from the bridge's window instead.
4. Choose your AI program, press *Copy the text* and paste it where the app says.
5. Ask for something in the chat. The app tells you when a program connects.

Leave the bridge's window open while you work. If you reload the app, press Enter in the window for a new link. If you start the bridge
again it gets a new key, and you paste a new text into the AI program.

## On a tablet or a phone, by the server

A chat on a tablet cannot reach a bridge on the computer. It can go by a Dataregium server instead, if whoever runs the server has
turned that on for your account. Otherwise no such choice is shown.

1. Open the app from the web and sign in to the server in *Import*.
2. Press *Connect an AI chat* and then *Turn on by* with the server's name. You sign in once more, since this has a permission of its own.
3. Ask for something in the chat. The connection to the server has to be added there. The app asks before the chat may read anything.

What Claude asks for goes from the app by the server to Anthropic. Keep the tab in view beside the chat. If the network breaks the app
connects again by itself. The chat gets its answer when the change is saved in the browser. Only one tab at a time is connected, and *Turn off* in the same box disconnects.

## Approve what is changed

A command that changes something waits in the app until you have answered. You see who asks, what is to be done and every step. If you say
no nothing changes, and the AI is told. The AI can never approve, publish or sign anything for you.

## See what the AI does

While the AI works, the bar at the top says what it is doing and in which mode. The view goes to where the AI is, but stays while you
write or draw yourself. Turn that off with *Follow the AI* in the log. What the AI wants to change is shown in the view behind the question
when possible, and what it has changed is marked in the table, on the map and in the model.

- *Stop* cancels what is under way, a long run too, and turns off the control. What is already changed stays.
- Open the log by pressing the text in the bar, or with the tab *The AI* in *Log*. It has every command with its time, who asked for it
  and what was changed. *Show* takes you there, and *Undo* takes back the latest change in a dataset.
- What your own code, your flows and the AI in a model have run is there too. Passwords and keys are never written in. The log stays in
  the browser, and you can save or clear it.

## Turn it off

- Remote control is off every time you open the app. Turn it off earlier with *Let programs on this computer control the app through the
  bridge* in *Manage*, under *Internet access*. There you also see which programs are connected.
- *Disconnect* in *Import*, under *Database through the bridge*, lets go of the bridge altogether.
- Close the bridge's window, or turn off the extension in Claude, and nothing can connect.

## What is sent

What the AI reads in the app goes to the company behind the AI program, like what you write in the chat. That holds for tables, models and
everything else you have in the workspace. So do not connect them when the workspace holds something that may not leave the computer. A
project on a Dataregium server that only allows a local AI is closed to a chat from outside, and whoever manages the project on the server
can change that. The app, the bridge and the extension themselves send nothing over the net.

## Good to know

- Say yes only if it is you who has just started the bridge or asked Claude to open the app.
- The name of the program is what the program itself says.
- When a command takes more than about 50 seconds the AI gets a number and fetches the answer later. Ask it to stop if you change your
  mind. What has begun is done in full or not at all.
- A chat that exists only on the web does not reach the app through the bridge, only by a server that has it turned on.
- The extension is new. If it does not work for you, use the bridge and [write to us](testa.md).

## More help

[The commands](kommandon.md) the AI can use, [AI in the app](ai.md) and [security](sakerhet.md).
