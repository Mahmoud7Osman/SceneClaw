# Setup without Docker

[← Back to the README](../README.md) · [Docker setup (easier)](dockersetup.md)

Run SceneClaw Studio straight on your computer. This is best if you want to change the code.

- [What you need](#what-you-need)
- [Start and stop](#start-and-stop)
- [Settings in a `.env` file](#settings-in-a-env-file)
- [Optional extras](#optional-extras)
- [Where your projects are](#where-your-projects-are)
- [For developers](#for-developers)

---

## What you need

- **Node.js 24** (22.12 or newer works too)
- **ffmpeg** (with ffprobe)
- **Claude Code**, installed and logged in:

```bash
npm install -g @anthropic-ai/claude-code
```

```bash
claude login
```

---

## Start and stop

Get the code:

```bash
git clone https://github.com/Mahmoud7Osman/SceneClawStudio.git
```

```bash
cd SceneClawStudio
```

Start (the first time, it installs everything it needs):

```bash
./start.sh
```

Then open **http://127.0.0.1:9898**.

Stop:

```bash
./start.sh stop
```

Restart:

```bash
./start.sh restart
```

The start builds the editor by itself when its code changed, so the first start and the first one after an update take a little longer.

If you want to change SceneClaw's own code, start it in debug mode. The editor then shows your edits right away and the terminal shows all output, but the editor is slower:

```bash
./start.sh --debug
```

To update, stop it, then run `git pull` and start it again. New packages are installed by themselves when the start finds that a package list changed.

### Settings in a `.env` file

Instead of typing settings in the terminal each time, copy [`.env.example`](../.env.example) to `.env` (next to `start.sh`) and fill in what you need. `./start.sh` reads these from it:

| Setting | What it does |
|---|---|
| `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` | Use a Claude key instead of `claude login`. |
| `FISH_API_KEY` | Your Fish Audio key (see [Optional extras](#optional-extras)). |
| `TRANSCRIBE_LANGUAGE` | Force a transcription language, like `en` or `ar`. |
| `SCENECLAW_PASSWORD` | The password of the editor and the web interfaces ([Password](#password)). |
| `SCENECLAW_HOST`, `SCENECLAW_PORT`, `SCENECLAW_ALLOW_ALL_ORIGINS` | Where the editor listens, and who may use it. |
| `SCENECLAW_LOG_PROMPTS=0` | Stop printing every prompt sent to Claude in the log. |

A setting that is already in your terminal's environment wins over the file, and a line with no value (`KEY=`) is ignored. The other lines of the example file are for Docker only.


---

## Optional extras

The editor works without these. Add them for the features you want.

**Manim nodes** (math and diagram animations). Also needs the cairo and pango libraries from your system's package manager:

```bash
python3 -m venv ~/sceneclaw-studio/manim-venv && ~/sceneclaw-studio/manim-venv/bin/pip install manim
```

**3D model maker** needs [Blender](https://www.blender.org/download/) 4.2 or newer.

**Virtual Desktop Agent** (screen recordings; Linux only) needs a virtual screen, a window manager, an input tool and Chromium:

```bash
sudo apt install xvfb openbox xdotool wmctrl x11-utils x11-xserver-utils chromium   # Debian, Ubuntu
sudo dnf install xorg-x11-server-Xvfb openbox xdotool wmctrl xprop xmodmap chromium   # Fedora
```

`wmctrl` and `xprop` let the recorder place windows side by side and move or resize them; without them everything else still works.

To see and use that screen in your browser (**Open Desktop** on the node), also install `novnc` (in Debian, Ubuntu and Fedora) and [TurboVNC](https://turbovnc.org) (from its own package repository). With TurboVNC installed (`/opt/TurboVNC`, or `SCENECLAW_TURBOVNC_DIR`), its X server is the desktop's screen, for recordings too. Without it the screen is `Xvfb` and the viewer needs `x11vnc`; `SCENECLAW_VDESKTOP_XVFB=1` chooses that even with TurboVNC installed. With `qterminal` or `obs-studio` installed, your desktop's dock and right-click menu offer them. `claude` typed in that terminal is already signed in: it uses your own sign-in and settings (`~/.claude`, or `CLAUDE_CONFIG_DIR` if you set it).

**Watch the agent work:** wire the recorder's **live preview** port to a **Preview Screen** node. It shows the agent's screen while it records and takes no clicks or keys (with TurboVNC the screen itself refuses them; without it you see a few frames a second); **Watch large** opens it in its own tab.

**Machines (keep extensions, settings and sign-ins).** A recording normally starts from an empty desktop. To start from a prepared one, press **New** next to **Machine** on the recorder node and name it (start from an empty desktop, from this computer's VS Code and git settings, or as a copy of another machine). Then press **Open Desktop**, install what you need, sign in, and press **Save & close** (it also saves by itself after two hours with nobody looking). Each recording with that machine gets a copy of it, which is thrown away afterwards, so a recording never changes the machine. One recording at a time uses a machine; others wait. Machines are kept on this computer (`~/.local/share/sceneclaw/machines`), outside your projects, so they are not exported with a project. Whatever is installed or signed in on a machine can show up in a video, and the recording agent, which reads web pages, can use it. The machine can also be wired in on the recorder's **Machine** input (a choice: a machine's name, or `clean`).

For a wallpaper, install `feh`; for the dock, shadows and round corners, `plank` and `picom` (Debian, Ubuntu: also `dbus-daemon`). For the wallpaper, wire an **Assets** node holding a picture to the recorder's **wallpaper** input. All of these settings live in the virtual screen's own temporary folder: your own desktop is not changed. The recording agent gets the same apps as your desktop. It records on an empty, throwaway home folder. Before filming, it checks what the narration lists, opens or types, and creates stand-in files with made-up contents (never your real ones) for anything missing; the run log names each one. To set the prompt its terminals show, fill **Terminal prompt** on the recorder: written like `name@name:PWD$` (for example `student@course:PWD$`) it is coloured and `PWD` is the current folder; anything else is shown exactly as written, without colours. On your own computer that terminal is your own shell: what the agent types there runs as you. (In the [Docker image](dockersetup.md#the-virtual-desktop) it runs inside the container.)

**Talk to the agent while it records:** a chat appears in the recorder's panel, under its live preview, and on the left of the page **Watch large** opens. Tell it to do something else instead, to skip a step, to do it again, or to start over from the beginning. If it is waiting for something it reacts at once, otherwise after its current action; **Stop & send** also stops the typing or movement it is in the middle of. What is skipped or redone is cut out of the video, and your changes go into its action log for the scripting agent. When the narration already exists, the speech stays as it is, so this suits recordings made from an action plan best.

**Drive the agent yourself:** wire nothing to **action plan** and **transcript**, press **Record**, and tell the agent in the chat what to do, one thing after another. After each one it says so and waits for your next message; the waiting is cut out of the video. Press **Finish** in the chat to end the recording. A Prompt attached to the node is done first. The **actions** output has the same form as with an action plan, so the Screencast Scripting Agent can write the voiceover from it. If nobody writes for 30 minutes, the recording finishes by itself.

- **Keep the agent waiting for me** (a switch in the chat and the panel, and the true/false input **Keep waiting for me**): the same with an action plan or a narration, once its work is done. Off by default; without an action plan or a narration it is always on.
- **Keep agent aware during inactivity** (the input **Stay aware**, off by default): while it waits it is also sent a screenshot when the screen changes, which costs more tokens. Off, it is sent nothing until you write.

**Waiting:** the app watches the screen for the agent and sends a new screenshot only when something changed. After about 3 minutes of waiting with no result the agent tries once more, then leaves that step out.

**Dock apps:** the dock shows the browser, the terminal, OBS and VS Code. To add other programs installed on your computer, choose a **machine** on the recorder and use **Dock apps → Add app** (up to 8). They are saved with the machine, and the recorder and the Action Planner Agent know about them. Open a new app once on the machine's desktop first, to get past its welcome window. Programs that only run in a terminal, or only on Wayland, are not offered or do not open.

A narrated screencast takes four steps:

1. **Screencast Scripting Agent**: give it a draft script (its Script input) and/or a Prompt saying what to show. It writes a voiceover that can be performed on screen, one step per sentence. Every claim is checked online first: it searches, reads the pages, and a claim whose page it did not read is not accepted. The node lists each claim with its source. Web addresses and code are named, not read out (“I'm gonna open the Claude docs link”); they come out on its **screen plan** port, with the words they belong to. The screen plan also holds the shots: what happens on screen from the words `say` to the words `until`.
2. **Voice**: wire the script to **Fish Voice Clone** (its transcript output is word-level), **VoiceBox**, or record yourself. For a voice other than Fish, run **Transcribe** with word level on over the speech.
3. **Virtual Desktop Agent**: wire that word-level Transcript to its **transcript** input. Wire the Variable from **screen plan** to its **screen plan** input: it follows the shots, and opens the links and types the code exactly as written while the voice describes them (you can edit the text, or write your own). Pointer movement, scrolling and typing are paced to last as long as their words, and move the way a hand does. It does what the narration says, in order, typing what is said to be typed, and outputs the **recording** and the list of **actions**, each with the words it goes with. A Prompt node can add instructions. It can search and read the web, and read and write files in a throw-away folder of its own (attached Assets are copied there); it sees no other file of yours through its file tools. The browser's file dialog can still navigate your disk.
4. **Action Sync**: wire the recording, the speech, the transcript and the actions. It cuts and holds the recording to fit the speech; the speech itself is never edited.

**Record first, narrate afterwards.** The other order: the screen is recorded from a plan, and the voiceover is written from what really happened, so it describes each action as it is seen (code line by line, never read out). Wire it like this, each node's **On Finish** to the next one's **Trigger**:

1. **Action Planner Agent**: give it the draft (**Draft** input) and a Prompt with your instructions. It outputs the **action plan** into a Variable. Slides are off by default: turn on **Enable Slides** (a switch on the node, and a true/false input) to also get a **slide brief**.
2. **Slide Generation Agent** (only with **Enable Slides** on; without it, wire the planner's **On Finish** straight to the recorder's **Trigger**): the slide brief goes to its **Task**; its deck goes to the recorder's **slides** input.
3. **Virtual Desktop Agent**: the action plan goes to its **Action plan** input. Leave **transcript** and **screen plan** unwired: a wired transcript wins over the plan.
4. **Screencast Scripting Agent**: the recorder's **actions** go to its **Recorded actions** input, and your instructions on a Prompt. It writes from what was done, what came of it and the official sources; a draft on its **Script** input is not used here.
5. **Voice**: the script goes to the voice node, as above.
6. **Action Sync**: wire the recording, the speech, its transcript, and the scripting agent's **screen plan** (now a list of timed actions) to **Actions**.

A Web Interface field fills one node: to give the same instructions to both agents, send it to a Variable and wire that to both Prompts.

Without a transcript or an action plan, you drive the Virtual Desktop Agent from its chat (see above). Remove the wire from **action plan** and an old plan no longer counts.

**Code on screen:** with VS Code (or VSCodium) installed, it is one of the desktop's apps, with its own throw-away profile: your settings and extensions are not used or changed. Its typing help (auto-indent, closing brackets, suggestions) is off there, so what is typed is exactly what appears. A terminal runs what is typed for real, so read the **screen plan** before recording if its commands would run on your own computer.

The browser starts with an empty, temporary profile, so it is signed in nowhere. For a site that needs a login, switch on **Record in a signed-in browser** on the node and press **Sign in**: a window opens on your screen (on a machine without one, the virtual desktop opens in a new tab), you sign in yourself and close it. The agent never sees your password; the profile is kept in `~/.local/share/sceneclaw/browser-profiles/`, outside your projects. Some sites show a CAPTCHA to automated browsers: the node then stops and says so.

**Transcription** needs Python 3.11 or newer with these packages:

```bash
pip install torch torchaudio "transformers>=5.27"
```

Then tell SceneClaw where that Python is, for example:

```bash
export TRANSCRIBE_PYTHON=/path/to/python
```

It uses your NVIDIA GPU if you have one. The language is detected by itself; set `TRANSCRIBE_LANGUAGE=en` (or `ar`, `fr`…) to force one.

**Text to speech** uses [Voicebox](https://github.com/jamiepine/voicebox), which runs as its own app.

**Fish Audio** (voice profiles, voice cloning and speech in the cloud) needs a [Fish Audio API key](https://fish.audio/app/api-keys) and an internet connection. Nothing else to install. Paste the key in the side panel of a Fish Audio node: it is saved once for the whole studio in `fish.json` in your projects folder, never inside a project. Or set it before you start:

For pauses of an exact length, use **Fish Patched Generation (delay-patch)** instead of Fish Voice Clone: it works the same, and `<delay 5s>` or `<delay 1m>` in the script puts that much silence there. Fish Audio never receives those tags: the script is spoken in pieces and joined with ffmpeg. **VoiceBox (delay-patch)** does the same for the local VoiceBox node.

```bash
export FISH_API_KEY=your-key
```

A key saved in a node wins over `FISH_API_KEY`. You can also put `FISH_API_KEY=your-key` in a `.env` file (see [Settings in a `.env` file](#settings-in-a-env-file)).

---

## Where your projects are

Your projects are normal folders in `~/sceneclaw-studio`.

By default, only your own computer can open the editor. To open it from other devices, set a [password](#password), then start it with `./start.sh --host 0.0.0.0 --allow-all-origins`. Without a password, nobody is let in. Whoever signs in can run commands on your computer, and `http` is not encrypted, so only do this on a network you trust.

## Password

One password protects the editor and every web interface. There is no user name, and each browser stays signed in for 7 days. Set it in **Settings → Login**, or in the terminal (this also helps when you forgot it):

```bash
./start.sh password
```

`./start.sh password --remove` takes it away. You can also put `SCENECLAW_PASSWORD=your-password` in `.env` and restart.

Webhooks and MCP links keep their own tokens and don't ask for the password, because programs use them.

---

## For developers

<details>
<summary><b>Start each part yourself</b></summary>

```bash
cd core && npm install
```

```bash
cd backend && npm install && npm start
```

```bash
cd frontend && npm install && npm run dev
```

The backend runs on port 9899 and the editor on 9898.

</details>

<details>
<summary><b>Extend SceneClaw</b></summary>

You can add things without changing existing code:

- **Agents:** a JSON file in `backend/agents/`, or in `agents/` in your projects folder.
- **Tools:** a script in `core/` or `core/tools/`. A `# description:` line at the top is shown in the editor.
- **ToolBox nodes:** a JSON file in `backend/toolbox/`.
- **Backend features:** a file in `backend/src/routes/`.
- **New run types:** a file in `backend/src/lib/executors/`.
- **Editor nodes and panels:** register them in `frontend/src/lib/registry.js`.

See [CONTRIBUTING.md](../CONTRIBUTING.md) before sending changes.

</details>
