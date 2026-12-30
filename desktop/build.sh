#!/usr/bin/env bash
# Makes the installers of the SceneClaw launcher. ./build.sh --help explains everything.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; cd "$HERE" || exit 1
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/sceneclaw-build"; OUT="$HERE/release"; LOG="$OUT/build.log"

usage() { cat <<'HELP'
Makes the installers of the SceneClaw launcher and puts them in desktop/release.

Usage:  ./build.sh [what] [options]

What to make (one or more; without any: everything this computer can make)
  linux        AppImage, deb and rpm
  appimage     only the AppImage (runs on most Linux systems, nothing to install)
  deb          only the .deb (Debian, Ubuntu, Mint)
  rpm          only the .rpm (Fedora, RHEL, openSUSE); takes a few minutes
  win          the Windows setup .exe (on Windows, or on Linux with Wine)
  mac          the .dmg for Intel and Apple chips; only works on a Mac

Options
  --version X  give the installers this version, for example 1.2.0
               (default: the version in package.json, which is not changed)
  --check      only say what is missing on this computer, change nothing
  --yes, -y    install missing system packages without asking (uses sudo)
  --clean      empty desktop/release first
  --skip-tests do not run the launcher's own tests first
  --try        start the finished program once, to see that it opens
  --verbose    show everything the tools print
  --help, -h   show this message

What it does
  1. checks Node.js, npm, and the system packages the chosen installers need
  2. installs the npm packages if they are missing or out of date
  3. runs the launcher's tests
  4. downloads Electron (continues a broken download, checks the checksum)
  5. makes the installers, and SHA256SUMS.txt with their checksums

On Windows, run it in Git Bash. On GitHub, .github/workflows/launcher.yml runs
it on Linux, Windows and Mac, and publishes a release for every version tag.

Needs  Node.js 22.12 or newer, npm and curl.
       deb: ar, xz     rpm: rpmbuild     deb and rpm: libcrypt.so.1
       win (on Linux): Wine
       The script offers to install these.

It does not need Docker, and it does not build the SceneClaw image: the
installers hold only the launcher. The image names are in config/images.json.
The installers are not signed, so Windows and macOS warn before opening them.

Examples
  ./build.sh                       everything this computer can make
  ./build.sh win appimage          only these two
  ./build.sh --version 1.2.0 --clean
  ./build.sh --check               is everything there to build?
HELP
}

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then B=$'\e[1m' D=$'\e[2m' G=$'\e[32m' Y=$'\e[33m' R=$'\e[31m' N=$'\e[0m'; else B='' D='' G='' Y='' R='' N=''; fi
step() { printf '\n%s%s%s\n' "$B" "$*" "$N"; }
ok()   { printf '  %sok%s    %s\n' "$G" "$N" "$*"; }
note() { printf '  %s%s%s\n' "$D" "$*" "$N"; }
bad()  { printf '  %sno%s    %s\n' "$R" "$N" "$*"; }
die()  { printf '\n%s%s%s\n' "$R" "$*" "$N" >&2; exit 1; }
wrong() { printf '%s\nSee ./build.sh --help\n' "$*" >&2; exit 2; }
has()  { command -v "$1" >/dev/null 2>&1; }
took() { local s=$((SECONDS - $1)); [ $s -ge 60 ] && printf '%d min %d s' $((s / 60)) $((s % 60)) || printf '%d s' $s; }

# ---- what was asked
WHAT='' VERSION='' CHECK='' YES='' CLEAN='' TESTS=1 VERBOSE='' TRY=''
add() { local t; for t in "$@"; do case " $WHAT " in *" $t "*) ;; *) WHAT="${WHAT:+$WHAT }$t" ;; esac; done; }
while [ $# -gt 0 ]; do
  case "$1" in
    linux) add appimage deb rpm ;;
    appimage|AppImage) add appimage ;;
    deb|rpm|win|mac) add "$1" ;;
    exe|windows) add win ;;
    dmg) add mac ;;
    --version) [ $# -ge 2 ] || wrong '--version needs a number, for example 1.2.0'; VERSION="$2"; shift ;;
    --version=*) VERSION="${1#*=}"; [ -n "$VERSION" ] || wrong '--version needs a number, for example 1.2.0' ;;
    --check) CHECK=1 ;;
    --yes|-y) YES=1 ;;
    --clean) CLEAN=1 ;;
    --skip-tests) TESTS='' ;;
    --try) TRY=1 ;;
    --verbose|-v) VERBOSE=1 ;;
    --help|-h|help) usage; exit 0 ;;
    *) wrong "Unknown: $1" ;;
  esac
  shift
done
case "$(uname -s)" in Linux) SYS=linux ;; Darwin) SYS=mac ;; MINGW*|MSYS*) SYS=win ;; *) die 'This script runs on Linux, Mac, and Windows (in Git Bash).' ;; esac
if [ -z "$WHAT" ]; then case $SYS in mac) add mac win ;; win) add win ;; *) add appimage deb rpm win ;; esac; fi
wants() { case " $WHAT " in *" $1 "*) return 0 ;; esac; return 1; }
wants mac && [ $SYS != mac ] && die 'The Mac version can only be made on a Mac.'
if [ $SYS != linux ] && { wants appimage || wants deb || wants rpm; }; then die 'Make the Linux versions on a Linux computer.'; fi
if [ -n "$VERSION" ]; then VERSION="${VERSION#v}"; printf '%s' "$VERSION" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$' || wrong "Not a version: $VERSION (it looks like 1.2.0 or 1.2.0-beta.1)"; fi

# ---- 1. this computer
step 'Checking this computer'
STOP=''
if ! has node; then bad 'Node.js is missing: https://nodejs.org (22.12 or newer)'; STOP=1
elif ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 12) ? 0 : 1)'; then bad "Node.js $(node -v) is too old: 22.12 or newer is needed, https://nodejs.org"; STOP=1
else ok "Node.js $(node -v)"; fi
for t in npm curl; do if has $t; then ok "$t"; else bad "$t is missing"; STOP=1; fi; done

# The packager for deb and rpm needs the old libcrypt.so.1, which newer systems no longer install
OLDLIB="$CACHE/lib"
libcrypt() { [ -e "$OLDLIB/usr/lib64/libcrypt.so.1" ] || { PATH="$PATH:/sbin:/usr/sbin" ldconfig -p 2>/dev/null | grep -q 'libcrypt\.so\.1 '; }; }
missing() { # what the chosen installers still need
  if [ $SYS = linux ]; then
    if wants deb || wants rpm; then libcrypt || printf 'libcrypt '; fi
    if wants deb; then has ar || printf 'ar '; has xz || printf 'xz '; fi
    if wants rpm; then has rpmbuild || printf 'rpmbuild '; fi
    if wants win; then has wine || printf 'wine '; fi
  fi
}
packages() { # their names on this system
  local m
  for m in "$@"; do case "$PM:$m" in
    dnf:libcrypt|pacman:libcrypt) printf 'libxcrypt-compat ' ;; apt-get:libcrypt|zypper:libcrypt) printf 'libcrypt1 ' ;;
    dnf:rpmbuild|zypper:rpmbuild) printf 'rpm-build ' ;; apt-get:rpmbuild) printf 'rpm ' ;; pacman:rpmbuild) printf 'rpm-tools ' ;;
    *:wine) printf 'wine ' ;; *:ar) printf 'binutils ' ;; apt-get:xz) printf 'xz-utils ' ;; *:xz) printf 'xz ' ;;
  esac; done
}
PM=''; for p in dnf apt-get pacman zypper; do has $p && { PM=$p; break; }; done
# Fedora: a private copy of that library is enough, so no administrator password is needed
can_private() { [ "$PM" = dnf ] && has rpm2cpio && has cpio; }
private_libcrypt() {
  can_private || return 1
  local d="$CACHE/lib.new" f; rm -rf "$d"; mkdir -p "$d" || return 1
  ( cd "$d" && dnf download --arch "$(uname -m)" libxcrypt-compat ) >/dev/null 2>&1 || return 1
  f="$(ls "$d"/libxcrypt-compat*.rpm 2>/dev/null | head -1)"; [ -n "$f" ] || return 1
  rpm -K "$f" 2>/dev/null | grep -q 'signatures OK' || return 1
  ( cd "$d" && rpm2cpio "$f" | cpio -idm --quiet ) 2>/dev/null || return 1
  [ -e "$d/usr/lib64/libcrypt.so.1" ] || return 1
  rm -rf "$OLDLIB"; mv "$d" "$OLDLIB"
}
NEED="$(missing)"
case " $NEED" in *' libcrypt '*)
  if [ -n "$CHECK" ]; then can_private && { ok 'libcrypt.so.1 (the build downloads a private copy, nothing gets installed)'; NEED="$(printf '%s' "$NEED" | sed 's/libcrypt //')"; }
  else note 'Downloading a private copy of libcrypt.so.1'; private_libcrypt && NEED="$(missing)"; fi ;;
esac
if [ $SYS = linux ]; then
  if { wants deb || wants rpm; } && libcrypt; then ok 'libcrypt.so.1'; fi
  if wants deb && has ar; then ok 'ar'; fi
  if wants deb && has xz; then ok 'xz'; fi
  if wants rpm && has rpmbuild; then ok 'rpmbuild'; fi
  if wants win && has wine; then ok 'Wine'; fi
fi
for m in $NEED; do bad "$m is missing"; done
if [ -n "$NEED" ]; then
  # shellcheck disable=SC2086
  PK="$(packages $NEED)"; PK="${PK% }"
  case "$PM" in dnf) INSTALL="dnf install -y $PK" ;; apt-get) INSTALL="apt-get install -y $PK" ;; pacman) INSTALL="pacman -S --needed --noconfirm $PK" ;; zypper) INSTALL="zypper install -y $PK" ;; *) INSTALL='' ;; esac
  [ "$(id -u)" = 0 ] || INSTALL="${INSTALL:+sudo $INSTALL}"
fi
if [ -n "$CHECK" ]; then
  [ -n "$NEED" ] && { [ -n "$INSTALL" ] && note "To install: $INSTALL" || note 'Install these with your package manager.'; }
  [ -z "$STOP$NEED" ] && { step "Ready to make: $WHAT"; exit 0; }; exit 1
fi
[ -n "$STOP" ] && die 'Install what is missing, then run this again.'
if [ -n "$NEED" ]; then
  [ -n "$INSTALL" ] || die "Install these with your package manager, then run this again: $NEED"
  if [ -z "$YES" ]; then
    [ -t 0 ] || die "Run this first, or add --yes:  $INSTALL"
    printf '\n  %s\n  Run this now? [y/N] ' "$INSTALL"; read -r a
    case "$a" in y|Y|yes) ;; *) die 'Nothing was installed. You can also make only some installers, for example: ./build.sh appimage' ;; esac
  fi
  if [ "$PM" = apt-get ]; then ${INSTALL%%apt-get*} apt-get update || true; fi
  $INSTALL || die 'The installation failed.'
  NEED="$(missing)"; [ -z "$NEED" ] || die "Still missing: $NEED"
fi

[ -n "$CLEAN" ] && rm -rf "$OUT"
mkdir -p "$OUT" "$CACHE" || die "Cannot write to $OUT"
: > "$LOG"; START="$(mktemp)"; trap 'rm -f "$START"' EXIT; trap 'echo; exit 130' INT TERM
# runs a command into the log (and onto the screen with --verbose)
run() { printf '\n$ %s\n' "$*" >> "$LOG"; if [ -n "$VERBOSE" ]; then "$@" 2>&1 | tee -a "$LOG"; return "${PIPESTATUS[0]}"; else "$@" >> "$LOG" 2>&1; fi; }
failed() { [ -n "$VERBOSE" ] || { echo; tail -15 "$LOG" | cut -c1-220; }; die "$1  Everything it printed: $LOG"; }

# ---- 2. npm packages
step 'npm packages'
if [ ! -x node_modules/.bin/electron-builder ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  note 'Installing'; T=$SECONDS; run npm ci --no-audit --no-fund || failed 'npm could not install the packages.'; ok "installed in $(took $T)"
else ok 'up to date'; fi
run npm run --silent prepare-files || failed 'The logo files could not be prepared.'
MARK="$(node scripts/fingerprint.js)" || die 'The desktop files could not be read.' # what this app is made of: see scripts/fingerprint.js

# ---- 3. tests
if [ -n "$TESTS" ]; then step 'Tests'; run npm test || failed 'The tests failed, so nothing was built.'; ok 'passed'; fi

# ---- 4. Electron
step 'Electron'
EV="$(node -p "require('./node_modules/electron/package.json').version")" || die 'Electron is not installed.'
sum() { if has sha256sum; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
size() { [ -f "$1" ] && wc -c < "$1" || echo 0; }
native() { if [ $SYS = win ]; then cygpath -m "$1"; else printf '%s' "$1"; fi; } # a path the way the build tools want it
get_electron() { # platform-arch, e.g. win32-x64
  local z="electron-v$EV-$1.zip" want f part before after stuck=0 T=$SECONDS
  f="$CACHE/$z"; part="$f.part"
  want="$(node -p "require('./node_modules/electron/checksums.json')['$z'] || ''")"; [ -n "$want" ] || die "Electron $EV has no version for $1."
  good() { [ -f "$1" ] && [ "$(sum "$1" | cut -c1-64)" = "$want" ]; }
  if good "$f"; then ok "$1 $EV"; return; fi
  rm -f "$f"
  # npm may have downloaded the same file already
  while IFS= read -r c; do if [ -n "$c" ] && good "$c"; then cp "$c" "$f" && { ok "$1 $EV"; return; }; fi; done <<< "$(find "$HOME/.cache/electron" "$HOME/Library/Caches/electron" -name "$z" 2>/dev/null)"
  note "Downloading $1 $EV"
  while :; do
    before="$(size "$part")"
    if curl -fL --connect-timeout 20 --speed-limit 1000 --speed-time 30 -C - $([ -t 2 ] && echo --progress-bar || echo -sS) -o "$part" "https://github.com/electron/electron/releases/download/v$EV/$z"; then break; fi
    good "$part" && break
    after="$(size "$part")"
    if [ "$after" -gt "$before" ]; then stuck=0; else stuck=$((stuck + 1)); fi
    [ $stuck -ge 5 ] && die 'The download does not go on. Run this again later: it continues where it stopped.'
    note 'The connection broke, continuing'; sleep 3
  done
  good "$part" || { rm -f "$part"; die "The downloaded Electron for $1 has a wrong checksum and was deleted. Run this again."; }
  mv "$part" "$f"; ok "$1 $EV in $(took $T)"
}
if wants appimage || wants deb || wants rpm; then get_electron linux-x64; fi
if wants win; then get_electron win32-x64; fi
if wants mac; then get_electron darwin-x64; get_electron darwin-arm64; fi

# ---- 5. the installers
step "Installers, version ${VERSION:-$(node -p "require('./package.json').version")}"
[ -d "$OLDLIB/usr/lib64" ] && export LD_LIBRARY_PATH="$OLDLIB/usr/lib64${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export WINEPREFIX="$CACHE/wine" WINEDEBUG=-all WINEDLLOVERRIDES='mscoree,mshtml=' # its own Windows folder, not yours
make() { # name, then electron-builder's options
  local name="$1" T=$SECONDS try from; shift
  set -- node_modules/.bin/electron-builder "$@" -c.electronDist="$(native "$CACHE")" --publish never -c.extraMetadata.fingerprint="$MARK" -c.releaseInfo.vendor="$MARK"
  has nice && set -- nice -n 10 "$@"
  [ -n "$VERSION" ] && set -- "$@" -c.extraMetadata.version="$VERSION"
  note "Making the $name"
  for try in 1 2 3; do
    from=$(($(wc -l < "$LOG") + 1)); run "$@" && { ok "$name in $(took $T)"; return 0; }
    # only a broken download is worth another try
    tail -n +"$from" "$LOG" | grep -qE 'ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|fetch failed|status code 5[0-9][0-9]' || break
    [ $try -lt 3 ] && { note 'The connection broke, trying again'; sleep 4; }
  done
  bad "$name"; tail -n +"$from" "$LOG" | grep -E '⨯|rror' | head -4 | cut -c1-200 | sed 's/^/        /'; FAILED="${FAILED:+$FAILED, }$name"
}
# every Linux run writes the same latest-linux.yml, so each one is put aside, and they become one at the end
LINUXFEED="$OUT/latest-linux.yml" PARTS=''
keep() { [ -f "$LINUXFEED" ] || return 0; mv "$LINUXFEED" "$OUT/feed-$1.yml"; PARTS="$PARTS $1"; }
FAILED=''; rm -f "$LINUXFEED" "$OUT"/feed-*.yml
for t in $WHAT; do case "$t" in
  appimage) make AppImage --linux AppImage --x64; keep appimage ;;
  deb) make deb --linux deb --x64; keep deb ;;
  rpm) make 'rpm (a few minutes)' --linux rpm --x64; keep rpm ;;
  win) make 'Windows setup' --win --x64 ;;
  mac) make 'Mac dmg' --mac ;;
esac; done
if [ -n "$PARTS" ] && [ -z "$FAILED" ]; then
  # shellcheck disable=SC2086
  (cd "$OUT" && set -- $PARTS && run node ../scripts/feed.js latest-linux.yml $(printf 'feed-%s.yml ' "$@")) || failed 'The update file for Linux could not be made.'
fi

cd "$OUT" || exit 1
MADE="$(find . -maxdepth 1 -type f -newer "$START" \( -name '*.AppImage' -o -name '*.deb' -o -name '*.rpm' -o -name '*.exe' -o -name '*.dmg' \) | sed 's#^\./##' | sort)"
if [ -n "$MADE" ]; then
  # shellcheck disable=SC2046
  sum $(ls | grep -E '\.(AppImage|deb|rpm|exe|dmg)$') > SHA256SUMS.txt
  step 'Done'; for f in $MADE; do printf '  %4s MB  %s\n' $(($(wc -c < "$f") / 1000000)) "$OUT/$f"; done
fi
if [ -n "$TRY" ] && [ -z "$FAILED" ]; then
  step 'Starting the finished program'; cd "$HERE" || exit 1
  if { [ $SYS = linux ] && [ ! -x release/linux-unpacked/sceneclaw ]; } || { [ $SYS = win ] && ! wants win; } || { [ $SYS = mac ] && ! wants mac; }; then note 'Skipped: nothing for this system was made'
  elif T=$(node scripts/try.js 2>> "$LOG"); then ok "$T"; else failed 'The finished program does not open.'; fi
fi
[ -z "$FAILED" ] || die "Not made: $FAILED.  Everything it printed: $LOG"
