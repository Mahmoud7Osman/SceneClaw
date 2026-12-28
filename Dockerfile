# syntax=docker/dockerfile:1
# SceneClaw Studio: one container with the backend (:9899), the production-built frontend (:9898),
# Remotion (+ headless Chrome), ffmpeg, the Claude Code CLI, Manim, Blender, PowerPoint import, transcription (Cohere Transcribe 2 Nano, on the CPU) and the virtual desktop of the
# Virtual Desktop Agent (Xvfb + openbox + Chromium: it needs no display, GPU or privileged mode from the host).
# That Chromium runs without its own sandbox here (SCENECLAW_VDESKTOP_NO_SANDBOX=1): the container is the boundary, and Docker's default seccomp
# profile does not let the sandbox start anyway.
# What else that desktop has: --build-arg VIRTUAL_DESKTOP_FEATURES="qterminal vnc feh plank" (the default; any subset, or "" for the browser alone)
#   qterminal  a terminal, which you AND the recording agent can open on it (with the Adwaita Mono font, fetched from GNOME: it has the symbols
#              Claude Code draws with, and Debian does not package it yet)
#   vnc        x11vnc + noVNC: “Open Desktop” on the Virtual Desktop Agent shows the screen in your browser, through port 9898 (/vnc/)
#   feh        the wallpaper (an Assets picture wired to the node's “wallpaper” input, or a gradient)
#   plank      a dock, with the picom compositor (shadows, round corners)
# One more, NOT in the default set (~0.5 GB, from Microsoft's package repository). Microsoft's licence does not allow passing it on: only for an image you keep to yourself, never one you publish.
#   vscode     VS Code, for recordings that write code: --build-arg VIRTUAL_DESKTOP_FEATURES="qterminal vnc feh plank vscode"
# The app's user `node` is a sudoer, so you (in the terminal) and Claude can `sudo apt-get install` things. Password: sceneclaw
# (--build-arg NODE_PASSWORD=…; it is visible in `docker history`, so it is no secret from someone who has the image).
# Every feature is in the image by default. Only CUDA is OFF (turn it on with --build-arg):
#   CUDA for transcription on an NVIDIA GPU (PyTorch's CUDA build, ~4 GB more): --build-arg WITH_CUDA=1
# Voicebox is NOT in this image: set VOICEBOX_URL in .env to point at your Voicebox server.
# Fish Audio (cloud text to speech / voice cloning) needs nothing in the image except the `fish-audio` npm package (installed with the backend below) and
# internet access to api.fish.audio. The API key comes from FISH_API_KEY in .env, or is pasted in a Fish Audio node and saved in /data/fish.json
# (the data volume, so it survives updates; a saved key wins over FISH_API_KEY).
#
#   docker build -t sceneclaw-studio .
#   docker run -it --name sceneclaw --env-file .env \
#     --add-host=host.docker.internal:host-gateway \
#     -p 127.0.0.1:9898:9898 -v sceneclaw-data:/data -v sceneclaw-glb:/glb-pack sceneclaw-studio
#   open http://127.0.0.1:9898        (only 9898 needs publishing: it proxies /api and /media to the backend)
# The container runs in the foreground and shows the start-up banner and status (the same as ./start.sh, in colour thanks to -t).
# Ctrl+C or closing the terminal stops it. Next time:  docker start -ai sceneclaw   (settings are fixed when the container is created).
# Add -e SCENECLAW_DEBUG=1 to stream the backend / frontend output as well. For a background service use -dt and read it with  docker logs -f sceneclaw
#
# Network exposure: the editor can run Claude with edit rights and shell commands and has no password until you set one, so the backend listens on the
# container's own 127.0.0.1 and is reached only through the frontend's proxy; publish 9898 on 127.0.0.1 as above to keep it on this computer.
# -p 0.0.0.0:9898:9898 opens the port to your LAN, but the API still only answers clients on this machine (loopback and the container's
# Docker gateway address, which is how the host's own browser arrives through Docker's port proxy) unless SCENECLAW_ALLOW_ALL_ORIGINS=1 is set:
# with that a password is required (SCENECLAW_PASSWORD in .env, or: docker exec -it sceneclaw node /app/backend/src/password.js), and it is still only for a network you trust. Other containers on the same host also arrive from the gateway, and
# rootless Docker / Podman may show EVERY client with that address: keep the port on 127.0.0.1 there, and don't run untrusted containers beside it.
# Incoming Webhooks / MCP Server nodes (token-protected, and every future HTTP-serving node) are reached THROUGH port 9898 by default: the frontend
# forwards /hooks, /mcp, /mcp-files, /mcp-upload and /webapp (the Web Application node's page + API) to the listener inside the container
# (frontend/hook-proxy.js), so the docs and $$video_url$$ links show http://localhost:9898/hooks/<project>/<node>. The listener's host/port can be changed in the editor; the proxy follows.
# Those paths accept ANY host name (an ngrok / Cloudflare tunnel, your own domain, an IP): the node token is their protection. Behind a tunnel or
# domain, set WEBHOOK_PUBLIC_URL in .env so the docs / links show it. The editor page and /api stay limited to localhost and IP addresses; to open the
# editor itself under a domain, add it to ALLOWED_HOSTS. Publishing the listener port too (-p 127.0.0.1:9897:9897) is optional: a second, direct route.
#
# Optional NVIDIA GPU (Settings → Hardware: Chromium on the GPU through Vulkan, NVENC). Needs the NVIDIA driver and the NVIDIA Container
# Toolkit on the HOST (https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/), then just add --gpus all:
#   docker run -d --name sceneclaw --gpus all --env-file .env --add-host=host.docker.internal:host-gateway \
#     -p 127.0.0.1:9898:9898 -v sceneclaw-data:/data -v sceneclaw-glb:/glb-pack sceneclaw-studio
#   docker compose: under the service add  deploy: { resources: { reservations: { devices: [ { driver: nvidia, count: all, capabilities: [gpu] } ] } } }
# Check inside:  docker exec sceneclaw nvidia-smi   and   docker exec sceneclaw vulkaninfo --summary   (Settings → Hardware shows both).
# Without --gpus everything works on the CPU: the GPU options are off by default and a failed GPU render is retried on the CPU.
#
# GLB pack (ThreeD Video nodes): the volume sceneclaw-glb is mounted at /glb-pack. Put your own .glb files there; models the ThreeD agent downloads with the
# 3d-asset-server MCP are kept there too (/glb-pack/3d-assets/<source>-<id>/), so each model is fetched once and survives rebuilds and upgrades.
#   add your own files:  docker cp ./my-models/. sceneclaw:/glb-pack/      (or mount a host folder instead:  -v /path/to/glb-pack:/glb-pack)
#
# First run, if you did not put ANTHROPIC_API_KEY / CLAUDE_CODE_OAUTH_TOKEN in .env:  docker exec -it sceneclaw claude login

# ======================================================================================================================
# How this file keeps updates small. Whoever updates SceneClaw downloads only the layers that changed, so:
#   * Every large part is made in a stage of its own and added with COPY --link. Such a layer does not depend on the ones before it: a new Blender
#     changes the Blender layer and nothing else.
#   * Every version is written down (ARG …_VERSION, the lock files, the base image's digest). To update a part, change its line. Never "latest".
#   * Debian packages are the one chain where a change renews everything AFTER it. A new package goes in a NEW step at the END of the `system` stage,
#     never into an existing step. To take Debian's security updates (Chromium, FFmpeg …), change DEBIAN_PACKAGES to today: those layers are downloaded again.
#   * The app's own code comes last: a few MB. A new node or a fix changes only that.
#   * GitHub Actions starts on an empty machine, so it brings the earlier layers back from the image's `buildcache` tag (docker-image.yml). Without that,
#     every build would make new layers with the same contents, and everybody would download everything again.
# ======================================================================================================================

ARG NODE_PASSWORD=sceneclaw
# what Blender needs from Debian (it brings the rest itself); used where it is tested and in the finished image
ARG BLENDER_LIBS="libx11-6 libxrender1 libxxf86vm1 libxfixes3 libxi6 libxkbcommon0 libsm6 libice6 libgl1 libegl1 libgomp1"

# Pinned base: Node 24.22.3 on Debian trixie (the Node version SceneClaw is developed and tested on), by digest. A floating tag such as
# node:24-trixie-slim moves whenever the Node image is republished, and then every layer is downloaded again.
# Bump this line on purpose (new version + digest) to take Node fixes.
#   digest of a tag:  docker buildx imagetools inspect node:<version>-trixie-slim
FROM node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4 AS base
ENV DEBIAN_FRONTEND=noninteractive

# ############################################ parts that are made on their own ############################################

# the parts download at the same time, so a slow connection gets more tries and more time
FROM base AS npm
ENV npm_config_fetch_retries=6 npm_config_fetch_retry_maxtimeout=120000 npm_config_fetch_timeout=600000

# ---- Claude Code CLI (the backend runs every agent as `claude -p`) ---------------------------------------------------
FROM npm AS claude
ARG CLAUDE_CODE_VERSION=2.1.358
RUN npm install -g --prefix /out/usr/local --no-audit --no-fund @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} && /out/usr/local/bin/claude --version

FROM base AS python
ENV PIP_RETRIES=10 PIP_DEFAULT_TIMEOUT=120
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates python3 python3-venv python3-pip && rm -rf /var/lib/apt/lists/*

# ---- Transcription (core/transcribe.sh and core/tools/transcribe-words.sh use TRANSCRIBE_PYTHON) ---------------------------
# Cohere Transcribe 2 Nano (CohereLabs/cohere-transcribe-2.0-nano, 450M, Apache-2.0) through Hugging Face Transformers. Word timestamps are the
# model's own (torchaudio's forced_align reads its timing heads: no separate alignment model). By default PyTorch's CPU build is installed (from
# download.pytorch.org/whl/cpu, no CUDA libraries, ~1 GB). WITH_CUDA=1 installs the standard wheels (~5 GB), which carry CUDA 13: with --gpus and a
# host driver >= 580 the model then runs on the GPU, otherwise still on the CPU (the scripts fall back by themselves). The weights (~1 GB) download on
# first use into HF_HOME (on /data, so once). The versions are the ones tested locally (they resolve on Debian trixie's Python 3.13).
FROM python AS transcribe
ARG TORCH_VERSION=2.11.0
ARG TRANSFORMERS_VERSION=5.27.0
ARG HF_HUB_VERSION=2.4.0
ARG NUMPY_VERSION=2.5.1
ARG WITH_CUDA=0
RUN python3 -m venv /opt/transcribe \
 && if [ "$WITH_CUDA" = "1" ]; then \
      /opt/transcribe/bin/pip install --no-cache-dir torch==${TORCH_VERSION} torchaudio==${TORCH_VERSION} ; \
    else \
      /opt/transcribe/bin/pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==${TORCH_VERSION} torchaudio==${TORCH_VERSION} ; \
    fi \
 && /opt/transcribe/bin/pip install --no-cache-dir transformers==${TRANSFORMERS_VERSION} huggingface_hub==${HF_HUB_VERSION} numpy==${NUMPY_VERSION}

# ---- Manim (Manim nodes: Python animations; ~0.3 GB; WITH_MANIM=0 skips it). A private venv; the backend finds it through MANIM_BIN. Text and shapes
# only: no LaTeX, so MathTex needs a TeX Live added by you. pycairo and manimpango have no Python 3.13 wheels, so they are built here; the compilers stay
# behind in this stage. ----
FROM python AS manim
ARG MANIM_VERSION=0.22.1
ARG WITH_MANIM=1
RUN mkdir -p /opt/manim && if [ "$WITH_MANIM" = "1" ]; then \
      apt-get update && apt-get install -y --no-install-recommends build-essential pkg-config python3-dev libcairo2-dev libpango1.0-dev \
   && python3 -m venv /opt/manim && /opt/manim/bin/pip install --no-cache-dir manim==${MANIM_VERSION} ; \
    fi

# ---- Blender (GLB Maker: the agent's script runs as `blender -b`, no GPU or display needed; WITH_BLENDER=0 skips it) -----------------------------------
# Blender's own build, not Debian's: its version is exactly the one written here, it does not move with Debian, and it brings its own Python and numpy
# (without numpy, Blender starts but cannot export a .glb). Left out, because exporting a model never uses it: drivers and
# kernels for graphics cards, translations, the asset library. The export below shows that the rest still works.
# A new version: take the checksum from https://download.blender.org/release/Blender<x.y>/blender-<x.y.z>.sha256 (only x64 exists for Linux).
FROM base AS blender
ARG BLENDER_LIBS
ARG BLENDER_VERSION=5.2.6
ARG BLENDER_SHA256=cb46b4a3f2cb033e4a1813d024ca5b184bd8738194e5aca8e6d313cd8a4cde4e
ARG WITH_BLENDER=1
RUN mkdir -p /out && if [ "$WITH_BLENDER" = "1" ]; then set -e; \
      apt-get update; apt-get install -y --no-install-recommends ca-certificates curl xz-utils $BLENDER_LIBS; \
      curl -fL --retry 5 -o /tmp/b.tar.xz "https://download.blender.org/release/Blender${BLENDER_VERSION%.*}/blender-${BLENDER_VERSION}-linux-x64.tar.xz"; \
      echo "$BLENDER_SHA256  /tmp/b.tar.xz" | sha256sum -c -; \
      mkdir -p /out/opt/blender /out/usr/local/bin; tar xf /tmp/b.tar.xz -C /out/opt/blender --strip-components=1 --no-same-owner; rm /tmp/b.tar.xz; \
      ( cd /out/opt/blender && rm -rf */scripts/addons_core/cycles/lib lib/libOpenImageDenoise_device_* lib/libur_adapter* */datafiles/locale */datafiles/assets \
        */datafiles/studiolights/world */python/lib/libpython*.a ); ln -s /opt/blender/blender /out/usr/local/bin/blender; \
      /out/opt/blender/blender -b --factory-startup --python-exit-code 1 --python-expr "import bpy; bpy.ops.export_scene.gltf(filepath='/tmp/check.glb', export_format='GLB')"; \
      test -s /tmp/check.glb; find /out/opt/blender -name __pycache__ -type d -prune -exec rm -rf {} +; \
    fi

# ---- npm packages. core = Remotion 4.0.547 (cli, player, transitions, google-fonts, three) + react-three-fiber/three, react 19, uisfx + node-web-audio-api
# (sound effects); backend = express 5, cors, puppeteer-core (Context from web; drives the Chrome that Remotion downloads below, or CHROME_BIN),
# @hyperframes/core + gsap (Hyperframe Video nodes), fish-audio (Fish Audio API client: pure JavaScript); frontend = vite 8 + React 19, @xyflow/react, three, tone.
# First only what decides which packages are installed: a changed script, description or version number in a package.json then renews nothing.
FROM base AS manifests
COPY core/package.json core/package-lock.json /in/core/
COPY backend/package.json backend/package-lock.json /in/backend/
COPY frontend/package.json frontend/package-lock.json /in/frontend/
COPY docker/manifests.mjs /in/
RUN node /in/manifests.mjs /in /out

FROM npm AS core-deps
WORKDIR /app/core
COPY --from=manifests /out/core/ ./
RUN npm ci --include=dev --no-audit --no-fund

# Remotion's headless Chrome, so the first render does not need the network. A layer of its own: it only changes with Remotion's version.
FROM core-deps AS chrome
RUN npx remotion browser ensure && test -d node_modules/.remotion

FROM npm AS backend-deps
WORKDIR /app/backend
COPY --from=manifests /out/backend/ ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM npm AS frontend-deps
WORKDIR /app/frontend
COPY --from=manifests /out/frontend/ ./
# vite is a devDependency but is needed at build and at runtime (vite preview)
RUN npm ci --include=dev --no-audit --no-fund

# 3d-asset-server (github.com/arielshad/3d-asset-server, pinned commit): the 3D model search/download MCP server of the ThreeD agent. Server part only.
FROM npm AS asset-server
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
COPY scripts/install-asset-server.sh /tmp/
RUN bash /tmp/install-asset-server.sh /opt/3d-asset-server

# the editor, built (needs core's packages too: the live preview uses the same copy of Remotion)
FROM frontend-deps AS web
ENV NODE_ENV=production
COPY --from=core-deps /app/core/node_modules /app/core/node_modules
COPY frontend/ ./
RUN npm run build

# ################################################ Debian packages, one chain ################################################
#  ffmpeg (+ffprobe)      media probing, frame stills, silence detection, transcription audio prep, Media Merger / Media Injector
#                         (the Media Injector passes its filter graph as `-/filter_complex <file>`: needs ffmpeg >= 7.0; trixie ships 7.1)
#  chrome libraries       Remotion renders with its own headless Chrome; these are its runtime deps
#  libvulkan1/vulkan-tools/libegl1  Vulkan loader + vulkaninfo: Chromium renders on the NVIDIA GPU through Vulkan when the container has --gpus.
#                         Recent NVIDIA drivers (seen with 610) load libEGL.so.1 inside their Vulkan driver: without it Vulkan finds no GPU
#  fonts                  text in rendered scenes (Latin, emoji, CJK fallbacks)
#  poppler-utils          pdftoppm: PDF pages -> PNG (Presentation Parser -> Video Nodes slide pictures)
#  python3 + cairo/pango  the transcription tool and Manim
#  tini/curl/git/tar/...  init, healthcheck, claude CLI needs git, skill packs are downloaded as tarballs
FROM base AS system
# Change this date to get Debian's newest packages (security updates): it renews every step below
ARG DEBIAN_PACKAGES=2026-12-28
RUN apt-get update && apt-get install -y --no-install-recommends \
      fonts-liberation fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/*
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git tar gzip tini procps sudo \
      ffmpeg poppler-utils \
      libnss3 libdbus-1-3 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libgbm1 libasound2t64 \
      libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libxkbcommon0 libx11-6 libxcb1 libxext6 \
      libpango-1.0-0 libpangocairo-1.0-0 libpangoft2-1.0-0 libcairo2 libcairo-gobject2 libglib2.0-0t64 libexpat1 \
      libvulkan1 vulkan-tools libegl1 \
      python3 python3-venv python3-pip \
 && rm -rf /var/lib/apt/lists/*

# LibreOffice: PowerPoint -> PDF (Presentation Parser -> Video Nodes slide pictures, ~0.5 GB). WITH_PPTX=0 skips it: then upload a PDF export next to the .pptx
ARG WITH_PPTX=1
RUN if [ "$WITH_PPTX" = "1" ]; then apt-get update && apt-get install -y --no-install-recommends libreoffice-impress && rm -rf /var/lib/apt/lists/*; fi

# The Virtual Desktop Agent's screen: a private screen, a browser and the mouse / keyboard that drive it (~0.6 GB). WITH_VDESKTOP=0 skips it
ARG WITH_VDESKTOP=1
RUN if [ "$WITH_VDESKTOP" = "1" ]; then apt-get update && apt-get install -y --no-install-recommends xvfb openbox xdotool wmctrl x11-utils x11-xserver-utils chromium adwaita-icon-theme && rm -rf /var/lib/apt/lists/*; fi

# ---- what the virtual desktop offers besides the browser (VIRTUAL_DESKTOP_FEATURES; only with WITH_VDESKTOP=1) -------------
# qterminal and vscode are apps on that screen; feh draws the wallpaper; plank is the dock (with picom and a session bus for it).
# vnc = what Open Desktop and the Preview Screen are served by: TurboVNC (its X server is the desktop's screen; from TurboVNC's own apt repository, as
# Debian does not ship it), x11vnc as the fallback (SCENECLAW_VDESKTOP_XVFB=1) and noVNC's web files only: Debian's novnc package would pull in
# Python, numpy and a second Node for a bridge that is not needed here (both servers speak WebSocket, and the backend passes the browser's on).
ARG VIRTUAL_DESKTOP_FEATURES="qterminal vnc feh plank"
ARG TURBOVNC_VERSION=3.3.3-20261217
RUN set -e; \
    if [ "$WITH_VDESKTOP" = "1" ]; then \
      pkgs=""; vnc=""; mono=""; vscode=""; \
      for f in $(printf '%s' "$VIRTUAL_DESKTOP_FEATURES" | tr ',' ' '); do \
        case "$f" in \
          qterminal) pkgs="$pkgs qterminal ca-certificates"; mono=1;; \
          vnc) pkgs="$pkgs x11vnc"; vnc=1;; \
          feh) pkgs="$pkgs feh";; \
          plank) pkgs="$pkgs plank picom dbus-daemon";; \
          vscode) vscode=1;; \
          *) echo "VIRTUAL_DESKTOP_FEATURES: unknown feature '$f' (known: qterminal vnc feh plank vscode)" >&2; exit 1;; \
        esac; \
      done; \
      if [ -n "$pkgs" ]; then apt-get update; apt-get install -y --no-install-recommends $pkgs; fi; \
      if [ -n "$mono" ]; then python3 -c 'import hashlib, io, os, sys, tarfile, urllib.request; data = urllib.request.urlopen(sys.argv[1], timeout=300).read(); sys.exit("Adwaita Mono: the download does not match its checksum") if hashlib.sha256(data).hexdigest() != sys.argv[2] else None; out = "/usr/share/fonts/truetype/adwaita-mono"; os.makedirs(out, exist_ok=True); tar = tarfile.open(fileobj=io.BytesIO(data), mode="r:xz"); [open(os.path.join(out, os.path.basename(m.name)), "wb").write(tar.extractfile(m).read()) for m in tar.getmembers() if m.isfile() and (m.name.endswith("/LICENSE") or ("/mono/" in m.name and m.name.endswith(".ttf")))]' \
        https://download.gnome.org/sources/adwaita-fonts/50/adwaita-fonts-50.0.tar.xz 4c927fbfeec1c503801ba510c2c94e0054c82c522cf7ba0d3be5d4d41fcf5c86; fc-cache -f /usr/share/fonts/truetype/adwaita-mono; fi; \
      if [ -n "$vscode" ]; then apt-get update; apt-get install -y --no-install-recommends ca-certificates; \
        python3 -c 'import sys, urllib.request; open(sys.argv[2], "wb").write(urllib.request.urlopen(sys.argv[1], timeout=300).read())' https://packages.microsoft.com/keys/microsoft.asc /usr/share/keyrings/microsoft.asc; \
        echo "deb [arch=amd64,arm64,armhf signed-by=/usr/share/keyrings/microsoft.asc] https://packages.microsoft.com/repos/code stable main" > /etc/apt/sources.list.d/vscode.list; \
        echo "code code/add-microsoft-repo boolean false" | debconf-set-selections; \
        apt-get update; apt-get install -y --no-install-recommends code; fi; \
      if [ -n "$vnc" ]; then apt-get update; apt-get install -y --no-install-recommends ca-certificates curl; \
        curl -fsSL https://packagecloud.io/dcommander/turbovnc/gpgkey -o /usr/share/keyrings/turbovnc.asc; \
        echo "deb [signed-by=/usr/share/keyrings/turbovnc.asc] https://packagecloud.io/dcommander/turbovnc/any/ any main" > /etc/apt/sources.list.d/turbovnc.list; \
        apt-get update; apt-get install -y --no-install-recommends "turbovnc=$TURBOVNC_VERSION"; test -x /opt/TurboVNC/bin/Xvnc; fi; \
      if [ -n "$vnc" ]; then mkdir /tmp/novnc; cd /tmp/novnc; apt-get download novnc; dpkg-deb -x novnc_*.deb x; cp -a x/usr/share/novnc /usr/share/novnc; cd /; rm -rf /tmp/novnc; fi; \
      rm -rf /var/lib/apt/lists/*; \
    fi

ARG BLENDER_LIBS
RUN apt-get update && apt-get install -y --no-install-recommends $BLENDER_LIBS && rm -rf /var/lib/apt/lists/*

# >>> A new Debian package: a new RUN step here, below the others <<<

# ---- NVIDIA GPU plumbing (only used when the container is started with --gpus): the NVIDIA runtime injects the driver libraries, and the Vulkan loader
# needs an ICD file that points to them; the runtime does not always provide one, so ship it. Harmless on machines without a GPU.
# ---- the folders of the app's user, who may become root (`sudo`, with a password): for installing packages from the terminal, by you or by Claude
ARG NODE_PASSWORD
RUN mkdir -p /etc/vulkan/icd.d /tmp/.X11-unix /app /data /glb-pack && chmod 1777 /tmp/.X11-unix && chown node:node /app /data /glb-pack \
 && printf '{\n  "file_format_version" : "1.0.0",\n  "ICD": { "library_path": "libGLX_nvidia.so.0", "api_version" : "1.3.0" }\n}\n' > /etc/vulkan/icd.d/nvidia_icd.json \
 && usermod -aG sudo node && echo "node:$NODE_PASSWORD" | chpasswd

# ##################################################### the finished image #####################################################
FROM system
ARG NODE_PASSWORD
USER node
WORKDIR /app

# NVIDIA_DRIVER_CAPABILITIES: graphics = Vulkan/OpenGL, video = NVENC, compute + utility = CUDA / nvidia-smi
# SCENECLAW_VDESKTOP_NO_SANDBOX: no Chromium sandbox inside the container. SCENECLAW_VDESKTOP_DATA: browser sign-ins and your desktop's files, on the
# /data volume. SCENECLAW_NODE_PASSWORD: what agents with a shell are told to use with sudo.
ENV HOME=/home/node \
    HOST=127.0.0.1 \
    PORT=9899 \
    WEBHOOK_HOST=0.0.0.0 \
    FRONTEND_PORT=9898 \
    VITE_HOST=0.0.0.0 \
    SCENECLAW_HOME=/data \
    SCENECLAW_GLB_PACK=/glb-pack \
    ASSET_SERVER_DIR=/opt/3d-asset-server \
    ASSET_SERVER_TELEMETRY=0 \
    DO_NOT_TRACK=1 \
    CLAUDE_CONFIG_DIR=/data/.claude \
    HF_HOME=/data/.cache/huggingface \
    TRANSCRIBE_PYTHON=/opt/transcribe/bin/python \
    HF_HUB_DISABLE_TELEMETRY=1 \
    HF_HUB_DISABLE_XET=1 \
    MANIM_BIN=/opt/manim/bin/manim \
    NODE_ENV=production \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics,video \
    SCENECLAW_VDESKTOP_NO_SANDBOX=1 \
    SCENECLAW_VDESKTOP_DATA=/data/.desktop \
    SCENECLAW_NODE_PASSWORD="$NODE_PASSWORD"

# The large parts. 1000:1000 is the user `node` (--link needs the numbers).
COPY --link --from=transcribe /opt/transcribe /opt/transcribe
COPY --link --from=manim /opt/manim /opt/manim
COPY --link --from=blender /out/ /
COPY --link --from=claude /out/ /
COPY --link --chown=1000:1000 --from=chrome /app/core/node_modules/.remotion /app/core/node_modules/.remotion
COPY --link --chown=1000:1000 --from=core-deps /app/core/node_modules /app/core/node_modules
COPY --link --chown=1000:1000 --from=backend-deps /app/backend/node_modules /app/backend/node_modules
COPY --link --chown=1000:1000 --from=frontend-deps /app/frontend/node_modules /app/frontend/node_modules
COPY --link --chown=1000:1000 --from=asset-server /opt/3d-asset-server /opt/3d-asset-server

# The app's own code: what a normal update changes
COPY --link --chown=1000:1000 . /app/
COPY --link --chown=1000:1000 --from=web /app/frontend/dist /app/frontend/dist
COPY --link --chmod=755 docker/entrypoint.sh /usr/local/bin/sceneclaw-entrypoint

# /data = projects, settings, Claude login; /glb-pack = the shared GLB pack (own models + downloaded ones). Both are volumes, so nothing is lost on rebuild.
VOLUME ["/data", "/glb-pack"]
EXPOSE 9898 9897
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

ENTRYPOINT ["tini", "--", "sceneclaw-entrypoint"]
