<p align="center">
  <img src="frontend/public/logo.svg" width="132" alt="SceneClaw logo" />
</p>

<h1 align="center">SceneClaw</h1>

<p align="center">
  <b>Wire up your ideas. Let the agents do the hard work.</b>
</p>

<p align="center">
  SceneClaw is an open source, general-purpose, agent-driven video and motion graphics automation and production framework. You lay out the scenes and say what each one shows.
  AI agents write the animation, speak the narration, even record the screen.
</p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a> &nbsp;·&nbsp;
  <a href="#what-it-can-do"><b>Features</b></a> &nbsp;·&nbsp;
  <a href="docs/dockersetup.md"><b>Docker guide</b></a> &nbsp;·&nbsp;
  <a href="docs/setup.md"><b>Without Docker</b></a> &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md"><b>Contributing</b></a>
</p>

<br />

<p align="center">
  <a href="docs/media/sceneclaw.mp4">
    <img src="docs/media/sceneclaw.webp" width="900" alt="A one minute film of SceneClaw. A crab walks along a chain of nodes and turns each prompt into a finished scene. Four engines draw one film. An agent researches a topic, plans it and records a coding tutorial on its own desktop, and the voiceover is written afterwards. The web page of the project shows the run as a graph, and the agent's live screen with a chat. Action Sync fits the recording to the voice. A fix list, Autocut, a project run from a phone and by Claude, voice cloning, green screen, slide decks, 3D models, loops, versions, sharing, and the real studio." />
  </a>
</p>

<p align="center">
  <sub>One minute of SceneClaw. Click it for the full quality film.</sub>
</p>

<br />

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) and a Claude account or API key.

**1. Start SceneClaw**

```bash
docker run -it --name sceneclaw --add-host=host.docker.internal:host-gateway -p 127.0.0.1:9898:9898 -v sceneclaw-data:/data -v sceneclaw-glb:/glb-pack mahmoud9osman/sceneclaw:latest
```

**2. Sign in to Claude, once.** In a second terminal:

```bash
docker exec -it sceneclaw claude login
```

**3. Open <http://127.0.0.1:9898>** and make your first project.

Next time, `docker start -ai sceneclaw` is enough. Your projects stay safe when you update.

**More ways to run it**

- **NVIDIA graphics card:** [turn it on](docs/dockersetup.md#use-your-nvidia-gpu) for faster rendering on Linux.
- **No Docker:** [run it straight on your computer](docs/setup.md).
- **An app instead of a terminal:** installers come with each version on the [Releases](https://github.com/Mahmoud7Osman/SceneClaw/releases) page. They still use Docker, but type the commands for you.
- **Password, API keys, voices, language:** see [Settings](docs/dockersetup.md#settings).

<br />

## How it works

1. **Lay out the scenes.** Every part of your video is a node. The order of the wire is your timeline.
2. **Say what each one shows.** Attach a prompt, your brand, a screenshot, notes or music.
3. **Press Generate Preview.** Agents plan each scene and write it as real code. You watch it in the browser, without rendering.
4. **Fix only what you don't like.** Point at a frame and say what is wrong. The other scenes stay as they are, and every version is kept.
5. **Render** to MP4 when you are happy.

<p align="center">
  <img src="docs/tour/shots/canvas.webp" width="900" alt="The SceneClaw canvas. A Web Interface button starts a Script Writer Agent, VoiceBox speaks the script, Transcribe times the words, and a wire then starts the preview of four scenes made with Remotion, Manim, Three.js and HyperFrames." />
</p>

<br />

## What it can do

### Four engines in one film

Pick the right one for each scene: **Remotion** (React), **HyperFrames** (HTML and GSAP), **Manim** (animated math) or **ThreeD** (3D models). It is all code that you can open and edit.

### Tutorials that record themselves

Give it a topic. One agent researches it and plans every step. The **Virtual Desktop Agent** does those steps on its own hidden Linux desktop and records them, typing and moving the mouse like a person. The voiceover is written last, from what really happened on screen. You can also start from a finished voiceover, or tell the agent what to do in a chat while it records.

**Action Sync** then moves each action under the words that describe it. Only the recording is cut or held. The voice is never touched.

### A web page for every project

Turn a project into a page with your own fields and buttons, and open it on your phone with a QR code. Upload a file, press a button, follow the run on the **Progress Graph**, watch the agent's screen and write to it.

### Projects that run on their own

Connect triggers, webhooks, variables, conditions and loops. A project can also become an **MCP server**, so Claude and other AI apps can run it.

### And the rest of the toolbox

<details>
<summary><b>Voice and words</b></summary>
<br />

- **Script Writer** and **Research** agents for the narration.
- **VoiceBox:** speech and voice cloning on your own computer, through the separate [Voicebox](https://github.com/jamiepine/voicebox) app.
- **Fish Audio:** cloud voices, your own cloned voice, and delivery tags. Needs your own API key.
- **Exact pauses:** with the delay-patch voice nodes, `<delay 5s>` in the script gives five seconds of silence.
- **Transcribe:** speech to text on your computer, timed word by word, in many languages (Cohere Transcribe 2).
- **WPM Calculator:** how fast a voice speaks.

</details>

<details>
<summary><b>Video and sound</b></summary>
<br />

- **Autocut** finds "uh", "um" and false starts. You approve each cut.
- **Transcript Splitter** and **Media Splitter** give each scene its own words and its own clip.
- **Chroma Key** removes a green screen.
- Media merging, camera and microphone recording, background music that gets quieter under speech, and sound effects.

</details>

<details>
<summary><b>Screen recording</b></summary>
<br />

- **Action Planner Agent** checks the facts online and plans what happens on screen.
- **Virtual Desktop Agent** (Linux or Docker) works in a browser, a terminal and VS Code when it is installed. **Open Desktop** lets you watch or use that desktop yourself. Use your own wallpaper, and choose the apps in its dock.
- **Screencast Scripting Agent** writes a voiceover from what was recorded, and lists its sources.
- Both orders are explained step by step in the [setup guide](docs/setup.md#optional-extras).

</details>

<details>
<summary><b>Slides, 3D and templates</b></summary>
<br />

- **Slide Generation Agent** makes animated HTML slides, which the desktop agent can present.
- **PowerPoint import** turns slides into scenes.
- **GLB Agent** makes 3D models.
- **Template Generator** saves a look you can use again.

</details>

<details>
<summary><b>Reviewing, rendering and sharing</b></summary>
<br />

- **Fix list:** watch the video, collect notes with their time and frame, then let the agents fix them one by one. It works on the web page too.
- **Versions:** compare any two and go back.
- **Rendering** on your graphics card, or on another computer in your network.
- **Sharing:** pack a project into one `.sceneclaw` file, with a password and your own terms if you want.

</details>

<br />

## Is it for me?

SceneClaw is made for **explainers, tutorials and motion graphics with narration**, especially when you make many of them: build the workflow once, then change the topic.

For heavy footage editing or color grading, a classic video editor is still the better tool. The two work well together.

<br />

## Privacy and security

Your projects, videos and renders stay on your computer. The agents run on Claude, so the prompts and files they work with are sent to Anthropic. Web research and Fish Audio also go online, only when you use them.

The editor can run Claude and shell commands, so treat it like a terminal:

- By default, only your own computer can open it.
- Set a password in **Settings → Login**. It protects the web pages too, and a browser stays signed in for 7 days. [More about the password](docs/setup.md#password)
- Opening it to other devices needs a password. Do that only on a network you trust. [How to do it](docs/dockersetup.md#more-ways-to-run)

Stronger isolation for agents and commands is planned.

<br />

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

**Most wanted: other AI providers.** Today the agents run only on Claude, through [Claude Code](https://claude.com/claude-code). Help with other providers, open-weight models and local models is very welcome.

<br />

## Support the project

SceneClaw is free and open source. If it saves you time, a donation helps keep it going. It is completely optional. A star, a bug report or a video you made with it helps too.

| Currency | Network | Address |
|---|---|---|
| **USDC** | Solana | `ENFij8feShsm4pbB81Y7QVMDfmsJT4cfFQfPwmzoWN1X` |
| **Bitcoin (BTC)** | Bitcoin | `1KNfcfvjER7ssdGhqGZZtz3Eoz6XDhwAey` |

> [!WARNING]
> Send each currency only on the network shown. Money sent on another network (for example USDC on Ethereum) is lost. Check the address before you send.

<br />

---

<p align="center">
  Made by <a href="https://github.com/Mahmoud7Osman">Mahmoud7Osman</a> &nbsp;·&nbsp; <a href="LICENSE">MIT License</a>
</p>
