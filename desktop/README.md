# SceneClaw desktop launcher

A small Electron app that runs SceneClaw in Docker, so nobody has to type a Docker command. It only runs `docker pull` and `docker run`: it never builds an image.

- **SceneClaw is not installed yet:** it checks Docker and the graphics card, asks one question (graphics card or processor), downloads the image and opens SceneClaw's Home.
- **SceneClaw exists already** (a container named `sceneclaw`, also one you made by hand): it starts it at once and opens Home.
- **Docker is missing or stopped:** it shows the steps for Windows, Mac or Linux, and continues by itself when Docker answers.

## Settings of a release

The files in `config/` are copied next to the program (`resources/config`), so they can be changed without building again.

| File | What it holds |
|---|---|
| `images.json` | `gpu-enabled` and `cpu-only`: the image for each choice. Without a tag, `latest` is used. |
| `container.json` | The container's name, its first port, and the names of its two volumes. |

If the `gpu-enabled` image is not on Docker Hub, the graphics card option downloads the `cpu-only` image and gives it access to the card. Once the image is published, **SceneClaw → Check for updates** switches to it.

## What it runs

```
docker run -d --name sceneclaw --add-host=host.docker.internal:host-gateway \
  -p 127.0.0.1:9898:9898 -e FRONTEND_PORT=9898 \
  -v sceneclaw-data:/data -v sceneclaw-glb:/glb-pack [--gpus all] <image>
```

There are no limits on processor or memory unless the user sets them under **Options**. If port 9898 is taken, it uses 9908, 9918 and so on.

Changing the setup or updating replaces the container. The old one is kept as `sceneclaw-previous` until the new one works, and comes back if it does not. The launcher cannot delete a volume.

## Updates

A few seconds after opening, and once a day, it asks the registry which image `latest` points to, and compares that fingerprint (digest) with the installed one. This downloads nothing and does not count as a pull.

- **Something new:** an **● Update** entry appears in the menu bar with the version and the size of what is missing, and one message is shown. Nothing is downloaded before **Update** is pressed.
- **While it downloads**, SceneClaw goes on. If something is still running after that, it asks before it restarts.
- **The size and the progress** count only the layers that no image on this computer has.
- **Restart later:** the downloaded image is used as it is, also after the app was closed. It is not checked or downloaded again.
- **Not offered:** updates for an image of your own, or for another tag such as `edge`.
- **Switch it off:** SceneClaw → Look for updates automatically.

### The desktop app itself

At the same moment it looks for a newer GitHub release and downloads its own update quietly, mostly only the changed parts.

| Installed as | What happens then |
|---|---|
| Windows | **● Update → Restart to update**, or by itself when SceneClaw is closed. The setup shows its progress and asks nothing |
| AppImage | The same. The file keeps its place and its name |
| deb, rpm | **● Update → Install**. The system asks for the password, then `apt`, `dnf` or `zypper` installs it |
| Mac | The menu opens <https://sceneclaw.org/#download>. A Mac only updates apps that Apple signed off, and this one is not |

- **When it does not work** (no space, a folder it may not write to, a damaged download), the old app stays as it is and the same download page opens.
- **Every release has a new version, but not always a new desktop app.** `build.sh` puts a fingerprint of the launcher's files into the release, and an app with the same fingerprint is not offered.
- **It works from the first version that has it.** 0.1.0 and 0.1.1 have to be replaced by hand once.
- **The release needs `latest.yml` and `latest-linux.yml`.** `build.sh` makes them; without them the app falls back to the download page.

## Work on it

```bash
cd desktop
npm install
npm start      # opens the launcher
npm test       # its own tests, no Docker needed
```

To try it without touching your own SceneClaw, give it another config folder and data folder:

```bash
SCENECLAW_CONFIG_DIR=/path/to/config npm start -- --user-data-dir=/tmp/launcher-test
```

| File | What it does |
|---|---|
| `src/flow.js` | What happens when: start, set up, download, replace, update |
| `src/docker.js` | Everything it asks of Docker |
| `src/updates.js` | Is there a newer image, or a newer desktop app? |
| `src/appupdate.js` | The desktop app updates itself |
| `src/system.js` | The graphics card, and the help steps for each system |
| `src/main.js` | Windows, menu, closing |
| `src/editor.js` | Safety rules for the SceneClaw window |
| `src/claude.js` | Signing in to Claude without a terminal |
| `src/linux-entry.js` | The icon in Linux docks: an app entry for the AppImage and `npm start` |
| `ui/` | The launcher's pages |
| `build/installer.nsh` | Windows setup: an update skips its questions |
| `scripts/` | Used by `build.sh`: the fingerprint, the update files, and the end of an rpm update |

The SceneClaw window shows web pages and agent output, so it has no access to Docker or to the launcher. The only thing it gets is a working `prompt()`, which Electron lacks.

## Make the installers

```bash
./build.sh                       # everything this computer can make
./build.sh win appimage          # only these
./build.sh --version 1.2.0       # with another version number
./build.sh --check               # is everything there to build?
./build.sh --help
```

It checks this computer, installs what is missing (it asks before using `sudo`), runs the tests, downloads Electron and puts the installers with their checksums in `release/`.

| On | It makes |
|---|---|
| Linux | AppImage, deb, rpm, and the Windows setup (with Wine) |
| Mac | dmg, and the Windows setup |
| Windows (in Git Bash) | the Windows setup |

The installers hold only the launcher, so they are only needed again when something in `desktop/` changes. A file `latest.yml` (Windows) or `latest-linux.yml` tells installed apps about them. They are not signed yet, so Windows and macOS warn before opening them.

The app icons in `build/` come from `frontend/public/logo.svg`. When the logo changes, they are made again by themselves if Inkscape is installed; commit them.

## Publish a release

`.github/workflows/launcher.yml` runs `build.sh` on Linux, Windows and Mac. A version tag publishes a GitHub release with all installers and their checksums; the tag is the version:

```bash
git tag v1.2.0
git push origin v1.2.0
```

- **The same tag also builds the Docker image** (`docker-image.yml`) as `1.2.0` and `latest`. Only a version tag moves `latest`, so only then are people offered an update. A push to `main` gives `edge`.
- **A test version:** a tag with a dash, for example `v1.2.0-beta.1`, is published as a pre-release, and its image does not become `latest`.
- **Only build, publish nothing:** Actions → Launcher release → Run workflow. The installers are at the bottom of that run's page.
- **A release is published only when all three systems worked.** Each one also starts the finished program once, to see that it opens.
- The text on the release page comes from `release-notes.md`; GitHub adds the list of changes.

The Mac app has a signature without a name ("ad-hoc"), because Apple chips do not start an app without one. With an Apple Developer certificate, change `identity` and `hardenedRuntime` under `build.mac` in `package.json`.
