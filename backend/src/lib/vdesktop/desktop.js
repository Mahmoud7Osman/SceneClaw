// A private virtual desktop for the Virtual Desktop Agent: an X server with no monitor (TurboVNC's Xvnc, else Xvfb) + openbox + Chromium on a throw-away
// profile, driven with xdotool and filmed with ffmpeg (x11grab, cursor included). Nothing touches the user's real screen, mouse or browser,
// and it needs no GPU, no /dev/uinput and no host display, so it also works in a container.
// System packages: Xvfb, openbox, xdotool, ffmpeg, Chromium (+ xmodmap, to type non-ASCII text reliably). Optional: QTerminal, OBS (apps that can
// be opened on the screen), feh, picom and plank (wallpaper, shadows, dock: look.js), x11vnc (to look at and use a desktop from the browser, viewer.js).
//   Fedora: xorg-x11-server-Xvfb openbox xdotool chromium xmodmap wmctrl xprop      Debian: xvfb openbox xdotool chromium x11-xserver-utils wmctrl x11-utils
// SCENECLAW_VDESKTOP_CHROME = another Chromium binary; SCENECLAW_VDESKTOP_NO_SANDBOX=1 only where Chromium's sandbox cannot start (containers).
import { editorData, editorExtensions, newScratch } from './dirs.js';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { agentRc, userRc, userMenu, writeTheme, writeDock, entryName, PICOM, GRADIENT, MINIMIZE_SECONDS, SLIDES_CLASS, SLIDES_ICON, DOCK_STEP } from './look.js';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { onPath } from './dirs.js';
import { addedApp, cleanApps } from './apps.js';
import { devtools, PIPE_FLAGS } from './devtools.js';
import { between, easeOut, uneven, keyGaps, tremor } from './motion.js';

export { onPath };
export const SCREEN = { w: 1920, h: 1080, fps: 30 };
export const SHOT = { w: 1280, h: 720 }; // the screenshots the agent sees, and so the coordinates it answers in
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ended = (c) => c.exitCode != null || c.signalCode != null; // a crash ends with a signal, not a code
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const chromiumBin = () => [process.env.SCENECLAW_VDESKTOP_CHROME, 'chromium-browser', 'chromium', 'google-chrome'].filter(Boolean).map((n) => (n.includes('/') ? (fs.existsSync(n) ? n : null) : onPath(n))).find(Boolean);
const runs = (f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
// TurboVNC's X server is a virtual screen that is also the VNC server it is watched and used through (“Open Desktop”, the Preview Screen). Without
// it (or with SCENECLAW_VDESKTOP_XVFB=1) the screen is Xvfb as before, with x11vnc and ffmpeg pictures. Filming is ffmpeg on the screen either way.
export function turboVnc() {
  if (/^(1|true|yes|on)$/i.test(String(process.env.SCENECLAW_VDESKTOP_XVFB || ''))) return null;
  const bin = [process.env.SCENECLAW_TURBOVNC_DIR, '/opt/TurboVNC'].filter(Boolean).map((d) => path.join(d, 'bin')).find((d) => runs(path.join(d, 'Xvnc')) && runs(path.join(d, 'vncpasswd')));
  return bin ? { xvnc: path.join(bin, 'Xvnc'), vncpasswd: path.join(bin, 'vncpasswd') } : null;
}
export const missingTools = () => [...[...(turboVnc() ? [] : ['Xvfb']), 'openbox', 'xdotool', 'ffmpeg'].filter((t) => !onPath(t)), ...(chromiumBin() ? [] : ['chromium'])];

// ---- apps besides the browser: whichever of these are installed, for the person's desktop and the agent's alike. Outside a container the terminal
// is the person's own shell (their choice: no opt-in).
// VS Code (or VSCodium). The `code` on PATH is a script that starts the editor and leaves, so the program itself (one folder up) is run: the desktop
// can then tell it opened, and it is closed with the desktop. Its profile, extensions and work folder are the desktop's own, never the person's.
const EDITOR = onPath('code') || !onPath('codium') ? 'code' : 'codium';
const editorExec = () => { const found = onPath(EDITOR); if (!found) return null; const real = fs.realpathSync(found); const own = path.join(path.dirname(real), '..', path.basename(real)); return path.basename(path.dirname(real)) === 'bin' && fs.existsSync(own) ? path.resolve(own) : real; };
export const projectDirOf = (home) => path.join(home, 'project'); // the folder the editor opens: where the recording's code files live
const noSandboxWanted = () => /^(1|true|yes|on)$/i.test(String(process.env.SCENECLAW_VDESKTOP_NO_SANDBOX || ''));
// the desktop's own VS Code, however it is started
const NOTCH = 150; // screen pixels one wheel click scrolls in the recording browser
const editorFlags = (d) => [`--user-data-dir=${editorData(d.userHome)}`, `--extensions-dir=${editorExtensions(d.userHome)}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--disable-updates', '--disable-telemetry',
      '--password-store=basic', '--disable-gpu', '--disable-dev-shm-usage', ...(noSandboxWanted() ? ['--no-sandbox'] : [])];
export const APPS = {
  terminal: { bin: 'qterminal', label: 'Terminal', entries: ['qterminal'], icon: 'qterminal', args: (d) => ['-w', d.userHome] },
  obs: { bin: 'obs', label: 'OBS Studio', entries: ['com.obsproject.Studio'], icon: 'com.obsproject.Studio', args: () => ['--disable-shutdown-check'] },
  editor: {
    bin: EDITOR, exec: editorExec, label: 'VS Code', entries: [EDITOR], icon: EDITOR === 'code' ? 'vscode' : 'vscodium', loads: 4,
    args: (d) => [...editorFlags(d), '--new-window', projectDirOf(d.userHome)],
  },
};
// one of those, or an app of this computer added to a machine's dock (apps.js). null: not here
export const appOf = (a) => (Object.hasOwn(APPS, a) ? APPS[a] : addedApp(a));
export const installedApps = (added = []) => [...Object.keys(APPS).filter((a) => onPath(APPS[a].bin)), ...cleanApps(added).filter(addedApp)];
const execOf = (a) => appOf(a).exec?.() || appOf(a).bin;
const BROWSER_CLASS = 'sceneclaw-chromium'; // the desktop's browser windows, so the dock knows whose they are (a signed-in profile changes Chromium's own)
const NO_KEYS = () => APP_ENV.map((k) => `-u ${k}`).join(' ');
// VS Code's settings may hold comments and trailing commas
function readJsonc(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || '').replace(/("(?:\\.|[^"\\])*")|,(\s*[}\]])/g, (m, str, end) => str || end);
  try { return JSON.parse(text); } catch { return {}; }
}
// the editor's settings: no first-run screens or AI side bar. On the agent's desktop also no help with typing: whatever closes brackets, indents,
// suggests or reformats would change the code while it is being typed, and what is typed has to be what ends up in the file, character for character.
const EDITOR_QUIET = { 'workbench.startupEditor': 'none', 'window.restoreWindows': 'none', 'workbench.tips.enabled': false, 'workbench.secondarySideBar.defaultVisibility': 'hidden', 'chat.disableAIFeatures': true, 'chat.commandCenter.enabled': false, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoCheckUpdates': false, 'extensions.ignoreRecommendations': true, 'security.workspace.trust.enabled': false, 'git.enabled': false, 'files.simpleDialog.enable': true, 'window.restoreWindows': 'none' };
const EDITOR_EXACT = {
  'editor.autoClosingBrackets': 'never', 'editor.autoClosingQuotes': 'never', 'editor.autoClosingComments': 'never', 'editor.autoClosingDelete': 'never', 'editor.autoSurround': 'never', 'editor.autoIndent': 'none',
  'editor.autoIndentOnPaste': false, 'editor.formatOnType': false, 'editor.formatOnSave': false, 'editor.formatOnPaste': false, 'editor.quickSuggestions': { other: 'off', comments: 'off', strings: 'off' }, 'editor.suggestOnTriggerCharacters': false,
  'editor.acceptSuggestionOnEnter': 'off', 'editor.acceptSuggestionOnCommitCharacter': false, 'editor.wordBasedSuggestions': 'off', 'editor.inlineSuggest.enabled': false, 'editor.parameterHints.enabled': false, 'editor.snippetSuggestions': 'none', 'editor.tabCompletion': 'off',
  'editor.linkedEditing': false, 'editor.detectIndentation': false, 'editor.insertSpaces': false, 'editor.tabSize': 4, 'emmet.triggerExpansionOnTab': false, 'html.autoClosingTags': false, 'html.autoCreateQuotes': false, 'javascript.autoClosingTags': false, 'typescript.autoClosingTags': false,
  'javascript.suggest.autoImports': false, 'typescript.suggest.autoImports': false, 'files.autoSave': 'off', 'files.trimTrailingWhitespace': false, 'files.insertFinalNewline': false, 'files.trimFinalNewlines': false,
  'explorer.compactFolders': false, 'editor.minimap.enabled': false, 'editor.fontSize': 16, 'window.zoomLevel': 1.2,
};
// readable in a video, and no questions on first start. Written only where there is no config yet (the person's own settings are kept).
// The terminal's font. Adwaita Mono has every symbol Claude Code draws with, and at 15pt its cells are whole pixels (at 16 thin seams split block
// art and lines). Where it is not installed, the earlier default stays. (The Docker image fetches it.)
const OLD_FONT = 'fontFamily=Liberation Mono\nfontSize=16\n';
const termFont = () => { try { return String(execFileSync('fc-list', ['Adwaita Mono', 'family'])).trim() ? 'fontFamily=Adwaita Mono\nfontSize=15\n' : OLD_FONT; } catch { return OLD_FONT; } };
const APP_CONFIG = {
  // the shell must not draw its first prompt while its window is still being sized: line editing would keep the small width and overwrite long lines
  '.bashrc': 'sleep 0.6\n',
  '.config/qterminal.org/qterminal.ini': '[General]\nfontFamily=Liberation Mono\nfontSize=16\ncolorScheme=BreezeModified\nHideTabBarWithOneTab=true\nScrollbarPosition=0\nTerminalMargin=8\nAskOnExit=false\nConfirmMultilinePaste=false\nMenuVisible=false\nshowTerminalSizeHint=false\n',
  '.config/obs-studio/global.ini': '[General]\nFirstRun=true\nLastVersion=503447555\n',
};
// what a terminal on the desktop may see of the backend's environment: what `claude` needs to be signed in there
const APP_ENV = ['CLAUDE_CONFIG_DIR', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_OAUTH_TOKEN'];

const classPattern = (cls) => (cls ? cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '^$nothing'); // xdotool searches with a pattern
const quote = (a) => `'${String(a).replace(/'/g, `'\\''`)}'`;
const claudeHome = () => (process.env.CLAUDE_CONFIG_DIR ? `CLAUDE_CONFIG_DIR=${quote(process.env.CLAUDE_CONFIG_DIR)}` : `HOME=${quote(os.homedir())}`);
// The terminal's prompt, as the node's “Terminal prompt” sets it. Written like name@name:PWD$ it is coloured (name@name green, the folder blue, and
// PWD stands for the folder the shell is in). Anything else is shown exactly as written, uncoloured: it is held in a variable that the prompt only
// reads, so nothing in it is ever run or taken as a code.
export const COLOUR_PROMPT = /^([\w.-]+@[\w.-]+):PWD\$$/;
export function bashPrompt(ps1) {
  const text = String(ps1 || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 120); if (!text.trim()) return '';
  const who = text.trim().match(COLOUR_PROMPT)?.[1];
  if (who) return `PS1='\\[\\e[1;32m\\]${who}\\[\\e[0m\\]:\\[\\e[1;34m\\]\\w\\[\\e[0m\\]\\$ '\n`;
  return `SCENECLAW_PROMPT=${quote(/\s$/.test(text) ? text : `${text} `)}\nPS1='\${SCENECLAW_PROMPT}'\n`;
}
// a launcher (menu, dock): what was set up for the window manager and the dock does not reach the program it starts
const script = (file, line) => fs.writeFileSync(file, `#!/bin/sh\nunset XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME GSETTINGS_BACKEND DBUS_SESSION_BUS_ADDRESS\n${line}\n`, { mode: 0o755 });
// Placing windows (place_window, and drag by a title or an edge) needs these two small programs; without them the agent is not offered it
export const canPlaceWindows = () => !!(onPath('wmctrl') && onPath('xprop'));
const PLACE_SECONDS = 0.5;
const smooth = (k) => k * k * k * (k * (6 * k - 15) + 10); // starts and stops gently
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const listening = (port) => new Promise((resolve) => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); resolve(true); }); s.on('error', () => resolve(false)); });

// the text cut where it needs more different non-ASCII characters than there are spare keys (`room`) -> [{text, special}]
export function stretches(text, room) {
  const out = []; let part = ''; const special = new Set();
  for (const c of text) {
    if (room && c.codePointAt(0) > 126 && !special.has(c)) {
      if (special.size === room) { out.push({ text: part, special: [...special] }); part = ''; special.clear(); }
      special.add(c);
    }
    part += c;
  }
  if (part) out.push({ text: part, special: [...special] });
  return out;
}

export const run = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
  execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, encoding: 'buffer', ...opts }, (err, stdout, stderr) => (err ? reject(new Error(`${cmd} failed: ${String(stderr || err.message).trim().slice(-600)}`)) : resolve({ stdout, stderr: String(stderr) })));
});

// The first H.264 encoder that really works here (NVENC needs an NVIDIA GPU; Fedora's ffmpeg-free has no libx264; Debian's has it).
const ENCODERS = [['h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0'], ['libx264', '-preset', 'veryfast', '-crf', '18'], ['libopenh264', '-b:v', '12M']];
let encoder = null;
export async function videoEncoder() {
  if (encoder) return encoder;
  for (const [name, ...args] of ENCODERS) {
    try { await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=s=256x256:r=30:d=0.2', '-c:v', name, ...args, '-pix_fmt', 'yuv420p', '-f', 'null', '-']); return (encoder = ['-c:v', name, ...args, '-pix_fmt', 'yuv420p', '-g', '30']); } catch { /* try the next one */ }
  }
  throw new Error('ffmpeg has no working H.264 encoder (libx264, libopenh264 or h264_nvenc).');
}

// Desktops still running. Their processes have their own process groups (so a whole browser can be killed at once), which also means they would
// outlive a backend that is stopped mid-recording: kill them when it exits, or is told to stop (a signal ends Node without its 'exit' event).
const live = new Set();
const killAll = () => { for (const d of live) { d.killNow(); for (const dir of [d.home, d.scratch]) { try { if (dir) fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } } } };
process.once('exit', killAll);
const onSignal = Object.fromEntries(['SIGINT', 'SIGTERM'].map((sig) => [sig, () => { killAll(); unhook(); if (!process.listenerCount(sig)) process.kill(process.pid, sig); }])); // then let the signal do what it would have done
const hook = (d) => { if (!live.size) for (const [s, h] of Object.entries(onSignal)) process.on(s, h); live.add(d); };
function unhook() { for (const [s, h] of Object.entries(onSignal)) process.removeListener(s, h); }

export class VirtualDesktop {
  // own = the person's desktop (viewer.js) rather than the agent's: a persistent `home`, a menu, windows that can be resized.
  // wallpaper = a picture's path. profile = the signed-in browser profile the dock's and menu's browser opens (else a throw-away one).
  // ps1 = the terminals' prompt on the agent's desktop (bashPrompt above)
  // slides = a deck will be presented: the dock has an icon for it. added = apps of this computer the machine's dock has besides the usual ones
  constructor({ own = false, home = null, wallpaper = null, profile = null, ps1 = '', slides = false, added = [] } = {}) { this.own = own; this.added = added; this.withSlides = slides; this.keepHome = home; this.ps1 = ps1; this.wallpaper = wallpaper; this.menuProfile = profile; this.procs = []; this.pos = [SCREEN.w / 2, SCREEN.h / 2]; this.recorder = null; this.browser = null; this.t0 = 0; }
  get alive() { return !!this.xserver && !ended(this.xserver); }

  launch(cmd, args, opts = {}) {
    const c = spawn(cmd, args, { detached: true, env: this.env, ...opts }); // its own process group, so its children die with it
    c.errTail = ''; c.on('error', (e) => { c.errTail += e.message; }); c.stderr?.on('data', (b) => { c.errTail = (c.errTail + b).slice(-4000); });
    this.procs.push(c); return c;
  }

  // the X server: it picks a free display number itself and writes it to fd 3 once it is ready
  async xServer(name, cmd, args) {
    const x = this.xserver = this.launch(cmd, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe'] });
    const num = await new Promise((resolve, reject) => {
      let s = ''; const t = setTimeout(() => reject(new Error(`${name} did not start: ${x.errTail.slice(-300)}`)), 15000);
      x.stdio[3].on('data', (b) => { s += b; if (s.includes('\n')) { clearTimeout(t); resolve(s.trim()); } });
      x.on('exit', () => { clearTimeout(t); reject(new Error(`${name} exited: ${x.errTail.slice(-300)}`)); });
    });
    this.env.DISPLAY = `:${num}`;
    return x;
  }
  async startScreen() {
    const turbo = turboVnc();
    if (turbo) {
      try { return await this.startTurbo(turbo); }
      catch (e) {
        if (!onPath('Xvfb')) throw e;
        this.killNow(); this.procs = []; this.xserver = this.vncProc = this.vncPort = this.viewPassword = null;
        this.screenProblem = `TurboVNC did not start, using Xvfb: ${e.message}`;
      }
    }
    await this.xServer('Xvfb', 'Xvfb', ['-displayfd', '3', '-screen', '0', `${SCREEN.w}x${SCREEN.h}x24`, '-nolisten', 'tcp', '-noreset']);
  }
  // Two throw-away passwords: one may use the screen, the other only look (the server itself ignores its keys and mouse). Loopback only.
  async startTurbo({ xvnc, vncpasswd }) {
    const password = () => crypto.randomBytes(6).toString('base64url').slice(0, 8); // VNC passwords are 8 characters
    const full = password(); const view = password();
    const secret = path.join(this.home, 'vnc.pass'); fs.writeFileSync(secret, execFileSync(vncpasswd, ['-f'], { input: `${full}\n${view}\n` }), { mode: 0o600 });
    const port = await freePort();
    const x = await this.xServer('TurboVNC', xvnc, ['-displayfd', '3', '-geometry', `${SCREEN.w}x${SCREEN.h}`, '-depth', '24', '-nolisten', 'tcp', '-noreset',
      '-rfbport', String(port), '-localhost', '-securitytypes', 'vnc', '-rfbauth', secret, '-alwaysshared', '-desktop', 'SceneClaw']);
    const end = Date.now() + 15000;
    while (!(await listening(port))) { if (Date.now() > end || ended(x)) throw new Error(`TurboVNC did not start listening: ${x.errTail.slice(-300)}`); await sleep(100); }
    this.vncProc = x; this.vncPort = port; this.vncPassword = full; this.viewPassword = view;
  }

  async start() {
    this.home = fs.mkdtempSync(path.join(os.tmpdir(), 'sceneclaw-vdesktop-')); hook(this);
    const runtime = path.join(this.home, 'run'); fs.mkdirSync(runtime, { mode: 0o700 });
    // The desktop's HOME holds only its own files (and downloads). Unless it has a kept one it is in a throw-away folder on disk, with the throw-away
    // browser profiles: /tmp is often held in memory. Sockets and scripts stay in /tmp (short paths).
    this.scratch = newScratch();
    this.userHome = this.keepHome || path.join(this.scratch, 'home'); fs.mkdirSync(this.userHome, { recursive: true, mode: 0o700 });
    // what the browser would hand to another program (opening a download, an app link) goes nowhere
    const bin = path.join(this.home, 'bin'); this.bin = bin; fs.mkdirSync(bin); script(path.join(bin, 'xdg-open'), 'exit 0');
    // a minimal environment on purpose: the browser gets none of the backend's keys, and its HOME (profile, downloads) is thrown away afterwards
    this.env = { PATH: `${bin}:${process.env.PATH}`, HOME: this.userHome, XDG_RUNTIME_DIR: runtime, LANG: 'C.UTF-8' /* built in everywhere; slim containers have no en_US, and xdotool then cannot type non-ASCII */, XCURSOR_THEME: 'Adwaita', XCURSOR_SIZE: '40' };
    await this.startScreen();
    // the window manager, the dock and their theme read these, not this computer's (or the person's) own settings
    const share = this.share = path.join(this.home, 'share'); const conf = this.conf = path.join(this.home, 'config');
    writeTheme(share);
    // what the menu and the dock offer: the browser, and the apps this desktop may have
    const apps = this.apps = installedApps(this.added);
    this.browserPids = path.join(this.home, 'browser.pids');
    // the launcher's browser notes its process id, so the recorder can ask it to close (viewer.js); it is not given the Claude sign-in
    // (`held`: the recorder clicked the icon for the viewer to see, and starts the program itself, with what it needs to work with it)
    this.held = path.join(this.home, 'held'); const unlessHeld = `[ -e ${quote(this.held)} ] && rm -f ${quote(this.held)} && exit 0\n`;
    script(path.join(bin, 'sceneclaw-browser'), `${unlessHeld}echo $$ >> ${quote(this.browserPids)}\nexec env ${APP_ENV.slice(1).map((k) => `-u ${k}`).join(' ')} ${[chromiumBin(), ...this.browserArgs(this.menuProfile, this.windowed)].map(quote).join(' ')} "$@"`);
    if (apps.length) this.configureApp();
    // `claude` typed in any terminal (the editor's too) is already signed in: here HOME is the desktop's own folder, so `claude`, and only it, gets the
    // person's real home, or the folder Docker keeps the sign-in in.
    const claude = (apps.includes('terminal') || apps.includes('editor')) && onPath('claude');
    if (claude) script(path.join(bin, 'claude'), `exec env ${claudeHome()} ${quote(claude)} "$@"`);
    this.writeLaunchers();
    const config = path.join(this.home, 'openbox.xml'); fs.writeFileSync(config, this.own ? userRc(this.menuFile) : agentRc(!!this.wallpaper));
    // apps started from the menu or the dock are children of those, so those carry what an app may see (none for a recorder without apps)
    const forApps = this.forApps = apps.length ? this.appEnv() : this.env;
    this.launch('openbox', ['--sm-disable', '--config-file', config], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...forApps, XDG_DATA_HOME: share }, cwd: this.userHome });
    await this.setWallpaper(this.wallpaper);
    if (this.withSlides) { fs.writeFileSync(path.join(this.home, 'slides.svg'), SLIDES_ICON); script(path.join(bin, 'sceneclaw-slides'), 'exit 0'); }
    await this.startDock();
    await sleep(600);
    await this.xdo('mousemove', this.pos[0], this.pos[1]);
  }

  // the picture behind everything: the given one, else a soft gradient (without feh: a plain colour)
  async setWallpaper(file) {
    try {
      let picture = file;
      if (!picture) { picture = path.join(this.home, 'gradient.png'); if (!fs.existsSync(picture)) await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'lavfi', '-i', GRADIENT(SCREEN.w, SCREEN.h), '-frames:v', '1', '-y', picture], { env: this.env }); }
      await run('feh', ['--no-fehbg', '--bg-fill', picture], { env: this.env });
    } catch (e) {
      if (file) this.lookProblem = onPath('feh') ? `the wallpaper could not be shown: ${String(e.stderr || e.message).slice(-200)}` : 'feh is not installed: the wallpaper is not shown';
      try { await run('xsetroot', ['-solid', '#232842'], { env: this.env }); } catch { /* a black desktop works too */ }
    }
  }
  // a compositor (shadows, round corners, and what makes a dock see-through) and the dock. Both optional; a dock without a compositor looks broken.
  async startDock() {
    if (!onPath('picom')) return;
    const picom = path.join(this.home, 'picom.conf'); fs.writeFileSync(picom, PICOM);
    this.launch('picom', ['--config', picom], { stdio: ['ignore', 'ignore', 'pipe'] });
    await this.showDock();
  }
  async showDock() {
    if (!onPath('plank') || !onPath('dbus-daemon')) return;
    this.dock = ['browser', ...this.apps, ...(this.withSlides ? ['slides'] : [])]; // the icons, from left to right
    writeDock({ config: this.conf, share: this.share, running: this.own }, this.dock.map((a) => {
      const script = path.join(this.bin, `sceneclaw-${a}`);
      if (a === 'browser') return { label: 'Web browser', script, name: 'sceneclaw-browser', entries: ['chromium', 'chromium-browser'], cls: BROWSER_CLASS };
      if (a === 'slides') return { label: 'Slides', script, entries: ['sceneclaw-slides'], icon: path.join(this.home, 'slides.svg'), wm: SLIDES_CLASS };
      const app = appOf(a); return { label: app.label, script, entries: app.entries, icon: app.icon, wm: app.bin };
    }));
    // The dock's window tracker (bamfdaemon) is found over a session bus: a private one, which the browser and apps are not put on. It is shown
    // the dock's own launchers (it still reads /usr/share/applications: see dockHint).
    const only = path.join(this.share, 'tracker', 'dbus-1', 'services'); fs.mkdirSync(only, { recursive: true });
    for (const d of (process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').concat('/usr/share')) { const f = path.join(d, 'dbus-1', 'services', 'org.ayatana.bamf.service'); if (d && fs.existsSync(f)) { fs.copyFileSync(f, path.join(only, path.basename(f))); break; } }
    const bus = this.launch('dbus-daemon', ['--session', '--nofork', '--print-address=3'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe'], env: { ...this.env, XDG_DATA_HOME: this.share, XDG_DATA_DIRS: path.join(this.share, 'tracker') } });
    const address = await new Promise((resolve) => { let s = ''; const t = setTimeout(() => resolve(''), 8000); bus.stdio[3].on('data', (b) => { s += b; if (s.includes('\n')) { clearTimeout(t); resolve(s.trim()); } }); bus.on('exit', () => { clearTimeout(t); resolve(''); }); });
    if (!address) { this.lookProblem = 'the dock did not start (no session bus)'; return; }
    const plank = this.launch('plank', [], { stdio: ['ignore', 'ignore', 'pipe'], cwd: this.userHome, env: { ...this.forApps, DBUS_SESSION_BUS_ADDRESS: address, XDG_CONFIG_HOME: this.conf, XDG_DATA_HOME: this.share, XDG_CACHE_HOME: path.join(this.home, 'cache'), GSETTINGS_BACKEND: 'keyfile', NO_AT_BRIDGE: '1' } });
    this.dockProcs = [plank, bus];
    const end = Date.now() + 8000; while (Date.now() < end && !(await this.windowOf('plank'))) await sleep(250);
    this.hasDock = !!(await this.windowOf('plank'));
  }
  // Tells the dock's tracker which launcher a program belongs to. By itself it may pick another entry of the same program (VS Code's “URL Handler”, or
  // this computer's own instead of the dock's), and the icon stays dark. Not for the terminal: what is started in it would inherit the terminal's icon.
  dockHint(a) { return a === 'editor' || appOf(a)?.extra ? { BAMF_DESKTOP_FILE_HINT: path.join(this.share, 'applications', `${entryName(appOf(a).entries)}.desktop`) } : {}; }
  // what the dock and the menu start: a small script for each app. The browser's is written in start().
  // (the editor and added apps get no Claude keys: what is on screen is filmed)
  writeLaunchers() {
    const { bin, apps } = this; const hint = (a) => Object.entries(this.dockHint(a)).map(([k, v]) => `${k}=${quote(v)}`).join(' ');
    for (const f of this.typed || []) fs.rmSync(f, { force: true }); this.typed = [];
    for (const a of apps) script(path.join(bin, `sceneclaw-${a}`), `[ -e ${quote(this.held)} ] && rm -f ${quote(this.held)} && exit 0\nexec ${a === 'editor' || appOf(a).extra ? `env ${NO_KEYS()} ${hint(a)} ` : ''}${quote(execOf(a))} ${appOf(a).args(this).map(quote).join(' ')}`);
    if (apps.includes('editor')) script(path.join(bin, EDITOR), `exec env ${NO_KEYS()} ${hint('editor')} ${[onPath(EDITOR), ...editorFlags(this)].map(quote).join(' ')} "$@"`); // `code .` typed in a terminal is the same VS Code as the dock's, with the same settings and extensions, not one with folders of its own
    for (const a of apps) { // an added app typed in a terminal is the dock's too
      const app = appOf(a); const file = path.join(bin, app.comm || ''); const real = app.extra && app.bin && onPath(app.comm); if (!real || fs.existsSync(file)) continue;
      script(file, `exec env ${hint(a)} ${quote(real)} "$@"`); this.typed.push(file);
    }
    this.menuFile = path.join(this.home, 'menu.xml');
    if (this.own) fs.writeFileSync(this.menuFile, userMenu([['Web browser', 'sceneclaw-browser'], ...apps.map((a) => [appOf(a).label, `sceneclaw-${a}`])]));
  }
  // your desktop is open while apps are added to its machine: the dock is started again with them; what is open stays open
  async changeApps(added) {
    this.added = added; this.apps = installedApps(added); this.writeLaunchers();
    try { await run('openbox', ['--reconfigure'], { env: this.env }); } catch { /* the menu is older until the next start */ }
    for (const c of this.dockProcs || []) { if (c.pid && !ended(c)) { const gone = new Promise((r) => c.once('exit', r)); try { process.kill(-c.pid, 'SIGTERM'); } catch { /* gone */ } await Promise.race([gone, sleep(2000)]); } }
    this.procs = this.procs.filter((c) => !(this.dockProcs || []).includes(c)); await this.showDock();
  }

  appEnv() { return { ...this.env, SHELL: fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh', TERM: 'xterm-256color', ...Object.fromEntries(APP_ENV.filter((k) => process.env[k]).map((k) => [k, process.env[k]])) }; }
  configureApp() {
    const font = termFont();
    const prompt = this.own ? '' : bashPrompt(this.ps1); // your own desktop keeps your own prompt
    for (const [rel, base] of Object.entries(APP_CONFIG)) {
      const f = path.join(this.userHome, rel); const text = rel === '.bashrc' ? base + prompt : base;
      if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text.replace(OLD_FONT, font)); continue; }
      let have = fs.readFileSync(f, 'utf8'); if (have.includes(OLD_FONT) && font !== OLD_FONT) fs.writeFileSync(f, have = have.replace(OLD_FONT, font)); // a kept desktop still on the old default
      if (rel.endsWith('qterminal.ini') && !this.own && !/^showTerminalSizeHint=/m.test(have)) fs.writeFileSync(f, have = have.replace(/^\[General\]\n/m, '$&showTerminalSizeHint=false\n')); // no “Size: 80 x 24” over the text while its window is resized on camera
      if (rel === '.bashrc' && prompt && !have.endsWith(prompt)) fs.writeFileSync(f, `${have.replace(/\n?$/, '\n')}${prompt}`); // a machine's shell, this recording's prompt
    }
    if (!onPath(EDITOR)) return;
    fs.mkdirSync(projectDirOf(this.userHome), { recursive: true });
    // Your own desktop's settings are written once: what you change is kept. A recording always gets the ones it needs on top (a machine has its own).
    const settings = path.join(editorData(this.userHome), 'User', 'settings.json');
    const have = fs.existsSync(settings) ? readJsonc(settings) : null;
    // The Claude Code extension runs its own `claude`, which would look for a sign-in in the desktop's empty HOME. It is pointed at the app's sign-in
    // (CLAUDE_CONFIG_DIR, not HOME: what it runs keeps ~ as the desktop's own Home).
    const key = 'claudeCode.environmentVariables'; const signIn = { name: 'CLAUDE_CONFIG_DIR', value: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') };
    const set = Array.isArray(have?.[key]) ? have[key] : [];
    if (this.own && set.some((v) => v?.name === signIn.name && v.value === signIn.value)) return;
    const base = this.own ? have || EDITOR_QUIET : { ...have, ...EDITOR_QUIET, ...EDITOR_EXACT };
    fs.mkdirSync(path.dirname(settings), { recursive: true }); fs.writeFileSync(settings, JSON.stringify({ ...base, [key]: [...set.filter((v) => v?.name !== signIn.name), signIn] }, null, 2));
  }
  async windowOf(cls) { try { return String((await this.xdo('search', '--onlyvisible', '--class', cls)).stdout).trim().split('\n').filter(Boolean)[0] || null; } catch { return null; } }
  // which program has the keyboard: 'terminal', 'editor', an added app that is not a web browser, or null (a browser, OBS, the desktop)
  async frontApp() {
    try {
      const front = String((await this.xdo('getactivewindow')).stdout).trim();
      for (const a of ['terminal', 'editor', ...(this.apps || []).filter((x) => appOf(x)?.extra && !appOf(x).web)]) { try { if (String((await this.xdo('search', '--class', this.classOf(a))).stdout).split('\n').includes(front)) return a; } catch { /* none of its windows */ } }
      return null;
    } catch { return null; }
  }
  // an app's window, also while it is minimized (only a visible one can be searched for, so it is remembered from when it was). null: not open
  async windowFor(name) {
    this.windows ||= {}; const shown = await this.windowOf(this.classOf(name)); if (shown) return this.windows[name] = shown;
    if (!this.windows[name]) return null;
    try { await this.xdo('getwindowname', this.windows[name]); return this.windows[name]; } catch { return this.windows[name] = null; }
  }
  browserWindow() { return this.windowFor('browser'); } // also one started from the dock or the menu
  classOf(name) { return name === 'browser' ? 'chrom' : name === 'slides' ? SLIDES_CLASS : this.classes?.[name] || (appOf(name)?.extra ? classPattern(appOf(name).bin) : APPS[name]?.bin); }
  async active() { try { return String((await this.xdo('getactivewindow')).stdout).trim(); } catch { return ''; } }
  slidesShown() { return this.slidesProc && !ended(this.slidesProc) ? this.windowOf(SLIDES_CLASS) : null; }
  // is this app what the viewer is looking at
  async inFront(name) {
    if (name === 'slides') return !!(await this.slidesShown());
    if (await this.slidesShown()) return false;
    const open = await this.windowOf(this.classOf(name)); return !!open && open === await this.active();
  }
  // Goes to an app the way a person does, so the viewer sees why it appears: the slides, if they cover the screen, shrink away and leave the
  // desktop; the pointer goes to the app's icon in the dock and clicks it. window = its window when it is open (null: the caller starts it).
  // The click itself brings the window; if the dock did not know it, it is brought by hand. -> false: there is no dock to click
  async pressDock(name, window) {
    const i = (this.dock || []).indexOf(name); if (!this.hasDock || i < 0) return false;
    if (await this.slidesShown()) {
      for (const other of this.dock) if (other !== 'slides') { if (await this.windowOf(this.classOf(other))) await this.xdo('windowminimize', await this.windowFor(other)); } // unseen, behind the slides
      await this.hideSlides();
    }
    await this.glide(Math.round(SCREEN.w / 2 + (i - (this.dock.length - 1) / 2) * DOCK_STEP + between(-6, 6)), Math.round(SCREEN.h - 35 + between(-5, 5)));
    await sleep(between(120, 220));
    fs.writeFileSync(this.held, ''); // the dock starts nothing itself: not knowing a window, it would open the program a second time
    await this.click();
    if (!window) return true;
    for (let k = 0; k < 8 && fs.existsSync(this.held); k++) { await sleep(120); if ((await this.active()) === String(window) && await this.windowOf(this.classOf(name))) { fs.rmSync(this.held, { force: true }); return true; } }
    fs.rmSync(this.held, { force: true }); await this.xdo('windowactivate', '--sync', window); return true;
  }
  // opens an app, or brings it to the front if it is open. byHand = on camera: with the pointer (pressDock)
  async openApp(name, { byHand = false } = {}) {
    const app = name === 'browser' ? null : appOf(name); const open = name === 'browser' ? await this.browserWindow() : app && await this.windowFor(name);
    if (!open && !app) throw new Error('The browser is not open yet.');
    if (byHand && open && await this.inFront(name)) return; // a click on its icon would put it away
    if (byHand && await this.pressDock(name, open)) { if (open) { await sleep(MINIMIZE_SECONDS * 1000); await this.settle(); return; } }
    else { await this.hideSlides(open); if (open) { await this.xdo('windowactivate', '--sync', open); await this.settle(); return; } }
    this.configureApp();
    const others = app.extra ? await this.shownWindows() : null; // an added app's window may not have the class its entry says
    const editor = name === 'editor'; // its window is asked where things are (showFile), over a private pipe as with the browser
    const c = this.launch(execOf(name), [...(editor ? [PIPE_FLAGS[0]] : []), ...app.args(this)], { stdio: ['ignore', 'ignore', 'pipe', ...(editor ? ['pipe', 'pipe'] : [])], env: name === 'editor' || app.extra ? { ...this.env, ...this.dockHint(name), SHELL: this.appEnv().SHELL } : this.appEnv(), cwd: this.userHome }); // the editor's terminal runs the same shell, without the keys
    if (editor) this.editorTools = devtools(c);
    const end = Date.now() + 30000;
    while (Date.now() < end && !ended(c)) { if (await this.windowOf(this.classOf(name)) || (others && await this.learnWindow(name, others))) return this.settle({ min: app.loads || 1.5, max: 12 }); await sleep(300); }
    throw new Error(`${app.label} did not open: ${c.errTail.slice(-400)}`);
  }

  // ---- where windows are. A box is [x, y, width, height] of the whole window, its title bar included.
  async edges(window) { // what the window manager draws around it: [left, right, top, bottom]
    try { return String((await run('xprop', ['-id', String(window), '_NET_FRAME_EXTENTS'], { env: this.env })).stdout).match(/= (.*)/)[1].split(',').map(Number); } catch { return [0, 0, 0, 0]; }
  }
  async boxOf(window) {
    // xwininfo first: xdotool before 2021 (Debian, Ubuntu) counts the title bar twice in the position. Without xwininfo (Fedora packs it apart), xdotool is a newer one.
    let n = null; try { const s = String((await run('xwininfo', ['-id', String(window)], { env: this.env })).stdout); n = ['Absolute upper-left X', 'Absolute upper-left Y', 'Width', 'Height'].map((k) => Number(s.match(new RegExp(`${k}: +(-?\\d+)`))?.[1])); } catch { /* not installed */ }
    if (!n?.every(Number.isFinite)) { const s = String((await this.xdo('getwindowgeometry', '--shell', window)).stdout); n = ['X', 'Y', 'WIDTH', 'HEIGHT'].map((k) => Number(s.match(new RegExp(`^${k}=(-?\\d+)`, 'm'))?.[1])); }
    const [x, y, w, h] = n;
    const [l, r, t, b] = await this.edges(window); return [x - l, y - t, w + l + r, h + t + b];
  }
  async maximized(window) { try { return /MAXIMIZED_(VERT|HORZ)/.test(String((await run('xprop', ['-id', String(window), '_NET_WM_STATE'], { env: this.env })).stdout)); } catch { return false; } }
  // the screen without the dock
  async workArea() { try { const n = String((await run('xprop', ['-root', '_NET_WORKAREA'], { env: this.env })).stdout).match(/= (.*)/)[1].split(',').map(Number); if (n[2] > 0) return n.slice(0, 4); } catch { /* the whole screen */ } return [0, 0, SCREEN.w, SCREEN.h]; }
  // where = left | right | center | full; width = percent of the screen for left and right. With a wallpaper there is a margin around and between.
  async spot(where, width = 50) {
    const [x, y, w, h] = await this.workArea(); const m = this.wallpaper ? 28 : 0; const part = Math.round((w - 3 * m) * width / 100);
    if (where === 'left') return [x + m, y + m, part, h - 2 * m];
    if (where === 'right') return [x + w - m - part, y + m, part, h - 2 * m];
    const [a, b] = where === 'full' ? (this.wallpaper ? [0.88, 0.9] : [1, 1]) : [0.66, 0.76];
    return [Math.round(x + w * (1 - a) / 2), Math.round(y + h * (1 - b) / 2), Math.round(w * a), Math.round(h * b)];
  }
  // Moves and sizes a window to the box, in one go or gliding there (its program draws itself anew at every step, as when a person resizes it)
  async putWindow(window, to, seconds = 0) {
    const id = `0x${Number(window).toString(16)}`; const [l, r, t, b] = await this.edges(window); const from = await this.boxOf(window);
    const put = ([x, y, w, h]) => `wmctrl -ir ${id} -e 0,${Math.round(x) + l},${Math.round(y) + t},${Math.round(w) - l - r},${Math.round(h) - t - b}`; // the client's own place: these windows ask for “static” gravity
    const lines = await this.maximized(window) ? [`wmctrl -ir ${id} -b remove,maximized_vert,maximized_horz`, put(from)] : [];
    const steps = seconds ? Math.max(4, Math.round(seconds * 30)) : 1;
    for (let i = 1; i <= steps; i++) { const e = smooth(i / steps); lines.push(put(from.map((v, k) => v + (to[k] - v) * e)), ...(seconds ? [`sleep ${(seconds / steps - 0.004).toFixed(3)}`] : [])); }
    await run('sh', ['-c', lines.join('\n')], { env: this.env });
  }
  // the app's window on the screen, in front; it must have been opened (open_app is what the viewer sees bringing it)
  async shownWindow(name) {
    const app = name === 'browser' ? 'The browser' : appOf(name)?.label; if (!app) throw new Error(`There is no app “${name}” here.`);
    if (await this.slidesShown()) throw new Error('The slides cover the screen: go to the app first.');
    const window = await this.windowOf(this.classOf(name)); if (!window) throw new Error(`${app} is not on the screen: open it first.`);
    this.windows ||= {}; this.windows[name] = window;
    if ((await this.active()) !== window) { await this.xdo('windowactivate', '--sync', window); await sleep(250); }
    return window;
  }
  async placeWindow(name, where, width) {
    const window = await this.shownWindow(name);
    await this.putWindow(window, await this.spot(where, width), PLACE_SECONDS);
    if (where === 'full' && !this.wallpaper) await run('wmctrl', ['-ir', `0x${Number(window).toString(16)}`, '-b', 'add,maximized_vert,maximized_horz'], { env: this.env });
  }
  // The point where a window is held to move it (`title`) or to resize it (an edge or a corner) -> { x, y, hold(): what to press there }
  async gripOf(name, grab) {
    const window = await this.shownWindow(name); let [x, y, w, h] = await this.boxOf(window); const move = grab === 'title';
    const along = move ? { browser: 0.62, editor: 0.74 }[name] ?? 0.4 : 0; const inside = 5; // a free bit of the title bar: no tab, button or menu
    const at = () => (move ? [x + w * along, y + 15] : [/left/.test(grab) ? x + inside : /right/.test(grab) ? x + w - inside : x + w / 2, /bottom/.test(grab) ? y + h - inside : y + h / 2]).map(Math.round);
    const [px, py] = at();
    return { x: px, y: py, button: move ? 1 : 3, ready: async () => { // a maximized window neither moves nor resizes: it lets go of that first
      if (!(await this.maximized(window))) return;
      if (move) { const [, , nw, nh] = await this.spot('center'); await this.putWindow(window, [px - nw * along, y, nw, nh]); } else await this.putWindow(window, [x, y, w, h]);
      await sleep(60);
    } };
  }

  async shownWindows() { try { return String((await this.xdo('search', '--onlyvisible', '--name', '.+')).stdout).trim().split('\n').filter(Boolean); } catch { return []; } }
  // the window that is new since `before` is the app's: from now on it is found by the class it really has
  async learnWindow(name, before) {
    for (const w of await this.shownWindows()) {
      if (before.includes(w)) continue;
      try { const cls = String((await this.xdo('getwindowclassname', w)).stdout).trim(); if (cls && !/^(plank|openbox|picom)$/i.test(cls)) { (this.classes ||= {})[name] = `^${classPattern(cls)}$`; return w; } } catch { /* gone again */ }
    }
    return null;
  }

  // A slide deck (lib/deck) in a window of its own: full screen, no browser bars, a throw-away profile apart from the browser's. It waits minimized
  // and is minimized again whenever something else is switched to (picom animates both ways: look.js), so it is never left lying behind other
  // windows, and it comes back on the slide it was on. Its window class is not the browser's, so start_page and open_app "browser" are not confused.
  async loadSlides(file) {
    if (this.slidesProc && !ended(this.slidesProc)) { const c = this.slidesProc; const gone = new Promise((r) => c.once('exit', r)); c.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); }
    const args = this.browserArgs(null).filter((a) => !/^--(user-data-dir|class|start-maximized|window-|force-device)/.test(a));
    const c = this.slidesProc = this.launch(chromiumBin(), [`--user-data-dir=${path.join(this.scratch || this.home, 'slides-profile')}`, ...args, `--class=${SLIDES_CLASS}`, '--force-device-scale-factor=1', '--kiosk', `--app=${pathToFileURL(file).href}`, ...PIPE_FLAGS.filter((f) => !args.includes(f))], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], cwd: this.userHome });
    this.slidesTools = devtools(c); // asked whether a slide is still moving
    const end = Date.now() + 30000; let shown = null;
    while (!shown && Date.now() < end && !ended(c)) { shown = await this.windowOf(SLIDES_CLASS); if (!shown) await sleep(300); }
    if (!shown) throw new Error(`The slides did not open: ${c.errTail.slice(-400)}`);
    await this.settle({ min: 1.5, max: 10 });
    this.slides = file; this.slidesWindow = shown;
    await this.hideSlides();
  }
  async openSlides(file, { byHand = false } = {}) {
    if (this.slides !== file || !this.slidesProc || ended(this.slidesProc)) await this.loadSlides(file);
    if (byHand && await this.slidesShown()) return;
    if (!byHand || !await this.pressDock('slides', this.slidesWindow)) await this.xdo('windowactivate', '--sync', this.slidesWindow); await sleep((MINIMIZE_SECONDS + 0.1) * 1000); await this.settle();
  }
  // waits until the slide on screen has finished appearing, and a moment more so the finished slide is in the film
  async slidesStill(max = 8000) {
    const end = Date.now() + max; await sleep(150);
    try { for (let quiet = 0; quiet < 3 && Date.now() < end; ) { quiet = await this.slidesTools.ask('!!(window.__deck && window.__deck.busy())') ? 0 : quiet + 1; await sleep(50); } }
    catch { await sleep(1600); } // it cannot be asked: longer than a slide's animations usually take
    await sleep(300);
  }
  // minimizes the slides if they are on the screen. under = the window being switched to: raised beneath them first, so it is what they uncover
  async hideSlides(under = null) {
    if (!this.slidesProc || ended(this.slidesProc) || !(await this.windowOf(SLIDES_CLASS))) return;
    if (under) await this.xdo('windowraise', under);
    await this.xdo('windowminimize', '--sync', this.slidesWindow); await sleep((MINIMIZE_SECONDS + 0.05) * 1000);
  }

  // ---- looking and using from outside (viewer.js): TurboVNC already is that server; for an Xvfb screen x11vnc is started when first needed, on a
  // loopback port of its own with a throw-away password. Both speak WebSocket on their port, so the browser's viewer needs no bridge program.
  async vnc() {
    if (this.vncPort && this.vncProc && !ended(this.vncProc)) return this.vncPort;
    if (!onPath('x11vnc')) throw new Error('x11vnc is not installed on the machine running the backend.');
    this.vncPassword = crypto.randomBytes(6).toString('base64url').slice(0, 8); // VNC passwords are 8 characters
    const secret = path.join(this.home, 'vnc.pass'); fs.writeFileSync(secret, `${this.vncPassword}\n`, { mode: 0o600 });
    const port = await freePort();
    const c = this.vncProc = this.launch('x11vnc', ['-display', this.env.DISPLAY, '-localhost', '-rfbport', String(port), '-rfbportv6', '-1', '-passwdfile', `rm:${secret}`, '-forever', '-shared', '-xkb', '-quiet'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const end = Date.now() + 15000;
    while (Date.now() < end && !ended(c)) { if (await listening(port)) return (this.vncPort = port); await sleep(200); }
    throw new Error(`The VNC server did not start: ${c.errTail.slice(-400)}`);
  }

  // `profile` = a signed-in profile to use (profile.js); without it the browser starts empty and is thrown away
  browserArgs(profile, windowed = false) {
    const noSandbox = /^(1|true|yes|on)$/i.test(String(process.env.SCENECLAW_VDESKTOP_NO_SANDBOX || ''));
    return [
      `--user-data-dir=${profile || path.join(this.scratch || this.home, 'profile')}`, `--class=${BROWSER_CLASS}`, '--ozone-platform=x11', '--no-first-run', '--no-default-browser-check', '--password-store=basic', '--disable-gpu', '--disable-dev-shm-usage',
      ...(windowed ? ['--window-position=120,30', '--window-size=1290,740'] : ['--start-maximized', '--window-position=0,0', `--window-size=${SCREEN.w},${SCREEN.h}`]), '--force-device-scale-factor=1.25', // 1.25: readable in a video (window sizes are given before this scaling)
      '--disable-session-crashed-bubble', '--hide-crash-restore-bubble', '--disable-sync', '--disable-component-update', '--disable-features=Translate,MediaRouter,OptimizationHints', '--lang=en-US',
      ...(noSandbox ? ['--no-sandbox', '--test-type'] : []),
    ];
  }
  get windowed() { return this.own || !!this.wallpaper; } // windows that leave the desktop to be seen

  async openBrowser(url, { profile, byHand = false } = {}) {
    if (!byHand || !await this.pressDock('browser', null)) await this.hideSlides();
    this.profile = profile || null;
    this.browser = this.launch(chromiumBin(), [...this.browserArgs(profile, this.windowed), ...PIPE_FLAGS, url], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], cwd: this.userHome });
    this.devtools = devtools(this.browser);
    const end = Date.now() + 30000; let shown = false;
    while (!shown && !ended(this.browser) && Date.now() < end) {
      try { await this.xdo('search', '--onlyvisible', '--class', 'hrom'); shown = true; } catch { await sleep(300); }
    }
    if (!shown || ended(this.browser)) throw new Error(`Chromium did not start: ${this.browser.errTail.slice(-500)}${/sandbox/i.test(this.browser.errTail) ? '\nIn a container, set SCENECLAW_VDESKTOP_NO_SANDBOX=1 (or allow Chromium\'s sandbox with a seccomp profile).' : ''}`);
    await this.settle({ min: 2, max: 15 });
  }

  // ---- looking
  async grab(vf, out, mouse) { return (await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'x11grab', '-video_size', `${SCREEN.w}x${SCREEN.h}`, '-draw_mouse', mouse ? '1' : '0', '-i', this.env.DISPLAY, '-frames:v', '1', '-vf', vf, ...out, '-'], { env: this.env })).stdout; }
  screenshot() { return this.grab(`scale=${SHOT.w}:${SHOT.h}:flags=lanczos`, ['-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '4'], true); }
  frame() { return this.grab(`scale=${SHOT.w}:${SHOT.h}`, ['-f', 'rawvideo', '-pix_fmt', 'gray'], false); } // to compare (screen.js): no pointer in it
  // moving pictures of an Xvfb screen for someone to watch (MJPEG on stdout). Pictures only: nothing can be sent back to the desktop through it.
  watchStream() {
    const c = this.launch('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'x11grab', '-framerate', '6', '-video_size', `${SCREEN.w}x${SCREEN.h}`, '-draw_mouse', '1', '-i', this.env.DISPLAY, '-vf', `scale=${SHOT.w}:${SHOT.h}`, '-q:v', '6', '-f', 'mpjpeg', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
    c.on('exit', () => { const i = this.procs.indexOf(c); if (i >= 0) this.procs.splice(i, 1); });
    return c;
  }
  // waits until the screen stops changing (a page finished loading), or `max` seconds
  async settle({ min = 0.5, quiet = 3, max = 6, stop } = {}) { // stop() = true: no more waiting (the person wrote)
    const small = () => this.grab('scale=192:108', ['-f', 'rawvideo', '-pix_fmt', 'gray'], false);
    await sleep(min * 1000); let prev = await small(); let same = 0; const end = Date.now() + max * 1000;
    while (Date.now() < end && same < quiet && !stop?.()) {
      await sleep(200); const cur = await small(); let sum = 0; for (let i = 0; i < cur.length; i++) sum += Math.abs(cur[i] - prev[i]);
      same = sum / cur.length < 0.5 ? same + 1 : 0; prev = cur;
    }
  }

  // ---- filming. t0 = the wall-clock time of the first frame (x11grab stamps frames with it), so now() is the position in the file.
  async record(file) {
    const enc = await videoEncoder();
    this.recorder = this.launch('ffmpeg', ['-hide_banner', '-nostats', '-f', 'x11grab', '-framerate', String(SCREEN.fps), '-video_size', `${SCREEN.w}x${SCREEN.h}`, '-draw_mouse', '1', '-i', this.env.DISPLAY, '-t', '10800', ...enc, '-y', file], { stdio: ['pipe', 'ignore', 'pipe'] });
    const c = this.recorder; const end = Date.now() + 15000;
    while (Date.now() < end) {
      const m = c.errTail.match(/start: (\d+\.\d+)/); if (m) this.t0 = Number(m[1]);
      if (this.t0 && c.errTail.includes('Output #0')) break;
      if (ended(c)) break;
      await sleep(50);
    }
    if (!this.t0 || ended(c)) throw new Error(`The screen recording did not start: ${c.errTail.slice(-500)}`);
    await sleep(700);
  }
  now() { return Math.max(0, Date.now() / 1000 - this.t0); }
  async stopRecording() {
    const c = this.recorder; if (!c) return; this.recorder = null;
    if (ended(c)) throw new Error(`The screen recording stopped early: ${c.errTail.slice(-500)}`);
    const done = new Promise((r) => c.once('exit', r)); c.stdin.on('error', () => {}); c.stdin.write('q');
    const t = setTimeout(() => { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ } }, 30000); await done; clearTimeout(t);
  }

  // ---- input
  async xdo(...args) { return run('xdotool', args.map(String), { env: this.env, ...(this.movement && { signal: this.movement.signal }) }); }
  // Runs a movement (typing, a trace, a scroll…) that halt() may stop half way. -> true when it was stopped
  async stoppable(fn) {
    const m = this.movement = new AbortController();
    try { await fn(); } catch (e) { if (!m.signal.aborted) throw e; } finally { this.movement = null; }
    if (!m.signal.aborted) return false;
    await this.xdo('keyup', 'shift', 'keyup', 'ctrl', 'keyup', 'alt'); await this.release(); // nothing stays held down
    const at = String((await this.xdo('getmouselocation')).stdout).match(/x:(\d+) y:(\d+)/); if (at) this.pos = [Number(at[1]), Number(at[2])];
    return true;
  }
  halt() { this.movement?.abort(); }
  // screenshot coordinates -> screen pixels
  toScreen(x, y) { return [Math.round(clamp(x * (SCREEN.w / SHOT.w), 0, SCREEN.w - 1)), Math.round(clamp(y * (SCREEN.h / SHOT.h), 0, SCREEN.h - 1))]; }
  // the pointer travels there like a hand moves it: eased, on a slight arc (one xdotool call, so the steps are evenly timed)
  async glide(tx, ty, atLeast = 0) { // atLeast = seconds the narration leaves for the way there (never more than 1 is used: actions.js keeps that much before an action)
    const [x0, y0] = this.pos; const dx = tx - x0; const dy = ty - y0; const dist = Math.hypot(dx, dy);
    if (dist < 2) return;
    const dur = Math.max(clamp((0.35 + dist / 2400) * between(0.9, 1.1), 0.35, 1), Math.min(1, atLeast)); const steps = Math.round(dur * 60);
    // an arc to one side or the other, widest before or after the middle, and a hand that is not perfectly steady
    const curve = easeOut(); const bow = (Math.random() < 0.5 ? -1 : 1) * Math.min(65, dist * between(0.03, 0.1)); const widest = Math.log(0.5) / Math.log(between(0.35, 0.6)); const shake = tremor();
    const args = [];
    for (let i = 1; i <= steps; i++) {
      const k = i / steps; const e = curve(k); const a = Math.sin(Math.PI * e ** widest) * bow + shake(k);
      args.push('mousemove', Math.round(x0 + dx * e - (dy / dist) * a), Math.round(y0 + dy * e + (dx / dist) * a), 'sleep', (dur / steps / 1.1).toFixed(4)); // /1.1: xdotool's own overhead makes up the rest
    }
    await this.xdo(...args, 'mousemove', tx, ty); this.pos = [tx, ty];
  }
  async click(button = 1, count = 1) { await this.xdo('click', '--repeat', count, '--delay', 130, button); }
  // an app loaded before the filming and left minimized: switching to it then shows it ready, not a blank window filling itself in
  async preload(name) {
    await this.openApp(name); const window = await this.windowFor(name);
    if (window) { await this.xdo('windowminimize', '--sync', window); await sleep(500); }
  }
  // Shows a file of the work folder the way a person does: a double click on it in the Explorer (its folders opened first), or for a new one the
  // Explorer's New File button and its name typed. The editor must be in front. -> false: it could not be found there (openFile does it then)
  async showFile(file) {
    if (!this.editorTools) return false;
    const window = await this.windowOf(APPS.editor.bin); const names = path.relative(projectDirOf(this.userHome), file).split(path.sep);
    const look = async () => JSON.parse(await this.editorTools.ask(`JSON.stringify((()=>{const box=(e)=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}};const v=document.querySelector('.explorer-folders-view');if(!v)return null;const b=[...document.querySelectorAll('.pane-header .action-label')].find((e)=>/^New File/.test(e.getAttribute('aria-label')||''));return{scale:devicePixelRatio,view:box(v),add:b&&box(b),input:!!v.querySelector('.monaco-inputbox input'),rows:[...v.querySelectorAll('.monaco-list-row')].map((e)=>({...box(e),name:(e.querySelector('.label-name')||{}).textContent||'',level:+e.getAttribute('aria-level'),open:e.getAttribute('aria-expanded'),chosen:e.classList.contains('selected')})).sort((p,q)=>p.y-q.y)}})())`));
    const geometry = String((await this.xdo('getwindowgeometry', '--shell', window)).stdout); const [ox, oy] = ['X', 'Y'].map((k) => Number(geometry.match(new RegExp(`^${k}=(-?\\d+)$`, 'm'))?.[1]));
    const go = (v, b, across = 0.5) => this.glide(Math.round(ox + (b.x + b.w * across) * v.scale), Math.round(oy + (b.y + b.h / 2) * v.scale));
    const find = (v, depth, from) => { for (let i = from; i < v.rows.length; i++) { const r = v.rows[i]; if (r.level < depth) return -1; if (r.level === depth && r.name === names[depth - 1]) return i; } return -1; };
    const inView = (v, r) => r.y >= v.view.y - 1 && r.y + r.h <= v.view.y + v.view.h + 1;
    try {
      let v = await look(); if (!v || !(v.view.w > 0)) return false;
      if (fs.existsSync(file)) {
        for (let depth = 1, from = 0; depth <= names.length; depth++) {
          const i = find(v, depth, from); if (i < 0 || !inView(v, v.rows[i])) return false;
          if (depth === names.length) { await go(v, v.rows[i], between(0.2, 0.35)); await sleep(120); await this.click(1, 2); await sleep(400); return true; }
          if (v.rows[i].open === 'false') { await go(v, v.rows[i], between(0.15, 0.3)); await sleep(120); await this.click(); await sleep(450); v = await look(); }
          from = i + 1;
        }
      }
      const chosen = v.rows.find((r) => r.chosen); const last = v.rows.at(-1); // a chosen folder, or a file in one, would get the new file: nothing is chosen first
      if (chosen && (chosen.level > 1 || chosen.open != null)) { const y = last.y + last.h * 2; if (y > v.view.y + v.view.h) return false; await go(v, { ...last, y }, 0.5); await this.click(); await sleep(250); }
      else await go(v, v.rows[0] || { ...v.view, h: 60 }, 0.6); // the button shows while the pointer is over the Explorer
      await sleep(200); v = await look(); if (!v.add?.w) return false;
      await go(v, v.add); await sleep(250); await this.click(); await sleep(500);
      if (!(await look()).input) return false;
      await this.type(names.join('/'), 150); await sleep(250); await this.xdo('key', 'Return');
      for (let k = 0; k < 30; k++) { await sleep(100); if (fs.existsSync(file)) { await sleep(500); return true; } }
      await this.xdo('key', 'Escape'); return false;
    } catch { return false; }
  }
  // opens a file of the work folder in the editor (made empty if it is not there yet), in the window that is open
  async openFile(file, { byHand = false } = {}) {
    await this.openApp('editor', { byHand });
    if (byHand && await this.showFile(file)) return this.settle();
    if (!fs.existsSync(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); }
    const app = APPS.editor; const args = app.args(this).filter((a) => a !== '--new-window' && a !== projectDirOf(this.userHome));
    this.launch(execOf('editor'), [...args, '--reuse-window', file], { stdio: ['ignore', 'ignore', 'pipe'], cwd: this.userHome }); // hands the file to the open editor and leaves
    await this.settle({ min: 1.5, max: 10 });
  }
  // Characters the keyboard layout does not have (Arabic, Cyrillic, Japanese, accents, emoji): xdotool alone re-binds one spare key over and over
  // while typing, faster than the browser re-reads the layout, and letters come out wrong. So they are bound to unused keys before each stretch.
  async type(text, delay = 130) { // delay / 2 = milliseconds a key takes on average (keyGaps, motion.js); a newline is Return, a tab is Tab
    if (this.spare === undefined) { // only keys with nothing on them: a browser acts on keys such as Copy or Paste whatever is bound to them
      try { this.spare = String((await run('xmodmap', ['-pke'], { env: this.env })).stdout).split('\n').map((l) => l.match(/^keycode\s+(\d+) =\s*(?:NoSymbol\s*)*$/)?.[1]).filter(Boolean); } catch { this.spare = []; } // no xmodmap: xdotool's own way
    }
    for (const part of stretches(String(text), this.spare.length)) {
      if (part.special.length) {
        await run('xmodmap', part.special.flatMap((c, i) => { const key = `U${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`; return ['-e', `keycode ${this.spare[i]} = ${key} ${key}`]; }), { env: this.env });
        await sleep(300);
      }
      const keys = [...part.text]; const gaps = keyGaps(part.text, (keys.length * delay) / 2000);
      await this.xdo(...keys.flatMap((c, i) => ['type', '--clearmodifiers', '--delay', 0, '--args', 1, '--', c, 'sleep', gaps[i].toFixed(3)]));
    }
  }
  // the pointer goes from where it is to tx,ty in `seconds`: under a line or down a list as it is being read, not at one speed (motion.js)
  async trace(tx, ty, seconds) {
    const [x0, y0] = this.pos; const dx = tx - x0; const dy = ty - y0; const dist = Math.hypot(dx, dy) || 1;
    const steps = Math.max(2, Math.round(seconds * 30)); const curve = uneven(seconds / 1.1, between(1.35, 1.65)); const shake = tremor(between(1.2, 2.4)); const args = [];
    for (let i = 1; i <= steps; i++) {
      const k = i / steps; const e = curve(k); const a = shake(k);
      args.push('mousemove', Math.round(x0 + dx * e - (dy / dist) * a), Math.round(y0 + dy * e + (dx / dist) * a), 'sleep', (seconds / steps).toFixed(4));
    }
    await this.xdo(...args, 'mousemove', tx, ty); this.pos = [tx, ty];
  }
  // Holds the mouse button where the pointer is, goes to tx,ty and lets go there. grip = a window held by its title or edge (gripOf)
  async drag(tx, ty, seconds = 0, grip = null) {
    const dist = Math.hypot(tx - this.pos[0], ty - this.pos[1]);
    await grip?.ready();
    this.pressed = { button: grip?.button || 1, key: grip ? 'super' : null };
    await this.xdo(...(grip ? ['keydown', 'super', 'sleep', '0.03'] : []), 'mousedown', this.pressed.button); await sleep(between(110, 190));
    await this.trace(tx, ty, seconds || clamp((0.6 + dist / 1300) * between(0.9, 1.1), 0.7, 2.4));
    await sleep(between(140, 240)); await this.release();
  }
  async release() {
    if (!this.pressed) return; const { button, key } = this.pressed; this.pressed = null;
    await this.xdo('mouseup', button, ...(key ? ['keyup', key] : []));
  }
  async key(keys) { await sleep(between(60, 200)); await this.xdo('key', '--clearmodifiers', '--', keys); } // a finger is never quite on time
  // seconds = how long the narration gives the scroll (0: a quick one)
  async scroll(direction, pixels, seconds = 0) {
    const notches = clamp(Math.round(pixels / 110), 1, 60); const args = [];
    const quick = clamp(0.45 + notches * 0.07, 0.6, 2.2) * between(0.9, 1.15);
    if (await this.smoothScroll(direction, notches * NOTCH, seconds || quick)) return;
    const gap = seconds ? clamp(seconds / notches, 0.07, 0.13) : 0.07; // further apart than that it stops and starts
    for (let i = 0; i < notches; i++) args.push('click', direction === 'up' ? 4 : 5, 'sleep', (gap * between(0.75, 1.25) * (0.6 + 0.8 * (i / notches))).toFixed(3)); // a finger, not a motor: quick at first
    await this.xdo(...args);
  }

  // a continuous scroll in the browser the recorder opened, when that is what is in front (devtools.js). -> false: use the wheel
  async smoothScroll(direction, pixels, seconds) {
    if (!this.devtools || ended(this.browser)) return false;
    try {
      if (Number(String((await this.xdo('getactivewindow', 'getwindowpid')).stdout).trim()) !== this.browser.pid) return false;
      return await this.devtools.scroll(this.pos[0], this.pos[1], direction, pixels, seconds, uneven(seconds / 1.3, between(2, 3)));
    } catch { return false; }
  }

  killNow() { for (const c of this.procs) { if (c.pid && c.exitCode == null) { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ } } } }
  // Programs opened from the menu, the dock or a terminal, found by the desktop's HOME and display: asked to close and given time to save what they
  // keep (a machine being set up, sign-ins). Only the first process of each is asked: it closes its own helpers in order.
  async closeApps(ms = 8000) {
    const marks = [`\0HOME=${this.userHome}\0`, `\0DISPLAY=${this.env?.DISPLAY}\0`]; const screen = new Set(this.procs.map((c) => c.pid));
    const find = () => fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p)).map(Number).filter((pid) => {
      if (pid === process.pid || screen.has(pid)) return false;
      try { const env = `\0${fs.readFileSync(`/proc/${pid}/environ`, 'utf8')}`; return marks.every((m) => env.includes(m)); } catch { return false; }
    });
    const found = new Set(find());
    for (const pid of found) {
      try { const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); if (!found.has(Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]))) process.kill(pid, 'SIGTERM'); } catch { /* gone */ }
    }
    // only the programs a person uses are waited for: the desktop's helper services do not leave on request
    const added = (this.apps || []).map(appOf).filter((a) => a?.extra).map((a) => a.comm.slice(0, 15));
    const keeps = (pid) => { try { const comm = fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim(); return /^(code|codium|chrom|obs|qterminal)/.test(comm) || added.includes(comm); } catch { return false; } };
    const end = Date.now() + ms; while (Date.now() < end && find().some(keeps)) await sleep(250);
  }

  async close() {
    try { await this.stopRecording(); } catch { /* reported by the caller when it matters */ }
    if (this.own && this.alive) await this.closeApps();
    if (this.profile && this.browser && !ended(this.browser)) { // a kept profile: let the browser save its cookies before anything is killed
      const gone = new Promise((r) => this.browser.once('exit', r)); try { this.browser.kill('SIGTERM'); } catch { /* gone */ }
      await Promise.race([gone, sleep(8000)]);
    }
    for (const c of [...this.procs].reverse()) { if (c.pid && c.exitCode == null) { try { process.kill(-c.pid, 'SIGTERM'); } catch { /* gone */ } } }
    await sleep(800); this.killNow(); live.delete(this); if (!live.size) unhook();
    for (const dir of [this.home, this.scratch]) if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}
