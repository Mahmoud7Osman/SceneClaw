# Shared look of start.sh and the Docker entrypoint (docker/entrypoint.sh): colours, symbols, the banner and the support note.
# Sourced, never run. Colour only when stdout is a terminal (docker run -t), so plain logs stay plain.
REPO_URL="${REPO_URL:-https://www.github.com/Mahmoud7Osman/SceneClawStudio}"

# ---- colours and symbols ----------------------------------------------------------------------------------------------------------------
# Colour only on a terminal, never with NO_COLOR or TERM=dumb: 256 colours when the terminal has them, the basic 8 otherwise.
# Unicode symbols (block letters, spinner, ✔ ✘ ♥) only in a UTF-8 locale; any other gets plain ASCII.
C1=; C2=; EYE=; SCR=; SHADES=(); GRN=; RED=; PINK=; LINK=; DIM=; BOLD=; RST=
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-dumb}" != dumb ]; then
  BOLD=$'\e[1m'; DIM=$'\e[2m'; RST=$'\e[0m'
  if [ "$(tput colors 2>/dev/null || echo 8)" -ge 256 ]; then
    C1=$'\e[38;5;209m'; C2=$'\e[38;5;202m'; EYE=$'\e[38;5;230m'; SCR=$'\e[48;5;234m'; SHADES=(209 209 209 209 202 202 202 202 202 166 166 166); SHADES=("${SHADES[@]/#/$'\e[38;5;'}"); SHADES=("${SHADES[@]/%/m}")
    GRN=$'\e[38;5;84m'; RED=$'\e[38;5;203m'; PINK=$'\e[38;5;205m'; LINK=$'\e[4;38;5;117m'
    case "${COLORTERM:-}" in truecolor|24bit) # the exact colours of the logo (top to bottom, one per line of the crab)
      C1=$'\e[38;2;255;138;112m'; C2=$'\e[38;2;240;82;52m'; EYE=$'\e[38;2;255;243;234m'; SCR=$'\e[48;2;28;20;22m'
      SHADES=('255;128;92' '255;122;85' '252;115;78' '249;108;72' '246;102;66' '243;96;60' '240;90;55' '236;84;50' '230;77;46' '222;71;42' '213;65;39' '204;60;36')
      SHADES=("${SHADES[@]/#/$'\e[38;2;'}"); SHADES=("${SHADES[@]/%/m}") ;;
    esac
  else C1=$'\e[31m'; C2=$'\e[31m'; EYE=$'\e[37m'; SCR=$'\e[40m'; SHADES=($'\e[31m'); GRN=$'\e[32m'; RED=$'\e[31m'; PINK=$'\e[35m'; LINK=$'\e[4;36m'; fi
fi
case "${LC_ALL:-${LC_CTYPE:-${LANG:-}}}" in *[Uu][Tt][Ff]-8*|*[Uu][Tt][Ff]8*) UTF=1 ;; *) UTF=0 ;; esac
if [ "$UTF" = 1 ]; then OKM='✔'; BADM='✘'; HEART='♥'; ARROW='›'; frames='⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'; NF=10
else OKM='OK'; BADM='X'; HEART='<3'; ARROW='>'; frames='|/-\'; NF=4; fi

# The logo in block characters, traced from frontend/public/logo.svg. { = body, < = body next to the dark screen, ( = the "pause" and "play" eyes.
crab() {
  local row c i=0
  if [ "$UTF" != 1 ]; then
    for row in \
'       _     _________________     _' \
'   |\_/ |  /  _______________  \  | \_/|' \
'   \    / |  |    _          |  |  \    /' \
'    \  \__|  |   | |   |\    |  |__/  /' \
'     \__  |  |   |_|   |/    |  |  __/' \
'        \_|  |_______________|  |_/' \
'      /  / \___________________/ \  \' \
'     /  /                         \  \' \
'     \  \                         /  /'; do printf '%24s%s%s%s\n' '' "$C2" "$row" "$RST"; done
    return
  fi
  for row in \
    '{            ▗▄▄████████████▄▄▖' \
    '{ ▄▄       ▄██████<▀▀▀▀▀▀▀▀{██████▄       ▄▄' \
    '{▟██▌ ▟█▖ ▟██<▀   (▗▄▖<    (▄▖<    ▀{██▙ ▗█▙ ▐██▙' \
    '{███████▌▐██<▌    (███<    (███▄<   ▐{██▌▐███████' \
    '{▝█████▛ ▐██<▌    (▜█▛<    (█▛▀<    ▐{██▌ ▜█████▘' \
    '{  ▝▜██▙▄▟██<▙                  ▟{██▙▄▟██▛▘' \
    '{    ▝▜███████<▄▄▄          ▗▄▄{███████▛▘' \
    '{    ▟████████████████████████████████▙' \
    '{   ▐███▀▘ ████▀▀▀▀▀▀▀▀▀▀▀▀▀▀████ ▝▀███▌' \
    '{   ██▛   ▐██▛▘              ▝▜██▌   ▜██' \
    '{   █▛    ▐██                  ██▌    ▜█' \
    '{         ▐█▘                  ▝█▌'; do
    c="${SHADES[$((i < ${#SHADES[@]} ? i : 0))]:-}"; i=$((i + 1))
    row=${row//'{'/"$RST$c"}; row=${row//'<'/"$RST$SCR$c"}; row=${row//'('/"$RST$SCR$EYE"}
    printf '%24s%s%s\n' '' "$row" "$RST"
  done
}

banner() {
  local row
  echo
  crab
  echo
  for row in \
    '  ______                                     @  ______  __' \
    ' /      \                                    @ /      \|  \' \
    '|  ▓▓▓▓▓▓\ _______  ______  _______   ______ @|  ▓▓▓▓▓▓\ ▓▓ ______  __   __   __' \
    '| ▓▓___\▓▓/       \/      \|       \ /      \@| ▓▓   \▓▓ ▓▓|      \|  \ |  \ |  \' \
    ' \▓▓    \|  ▓▓▓▓▓▓▓  ▓▓▓▓▓▓\ ▓▓▓▓▓▓▓\  ▓▓▓▓▓▓\@ ▓▓     | ▓▓ \▓▓▓▓▓▓\ ▓▓ | ▓▓ | ▓▓' \
    ' _\▓▓▓▓▓▓\ ▓▓     | ▓▓    ▓▓ ▓▓  | ▓▓ ▓▓    ▓▓@ ▓▓   __| ▓▓/      ▓▓ ▓▓ | ▓▓ | ▓▓' \
    '|  \__| ▓▓ ▓▓_____| ▓▓▓▓▓▓▓▓ ▓▓  | ▓▓ ▓▓▓▓▓▓▓▓@ ▓▓__/  \ ▓▓  ▓▓▓▓▓▓▓ ▓▓_/ ▓▓_/ ▓▓' \
    ' \▓▓    ▓▓\▓▓     \\▓▓     \ ▓▓  | ▓▓\▓▓     \@\▓▓    ▓▓ ▓▓\▓▓    ▓▓\▓▓   ▓▓   ▓▓' \
    '  \▓▓▓▓▓▓  \▓▓▓▓▓▓▓ \▓▓▓▓▓▓▓\▓▓   \▓▓ \▓▓▓▓▓▓▓@ \▓▓▓▓▓▓ \▓▓ \▓▓▓▓▓▓▓ \▓▓▓▓▓\▓▓▓▓'; do
    [ "$UTF" = 1 ] || row=${row//▓/#}
    printf '   %s%s%s%s%s%s\n' "$C1" "${row%%@*}" "$RST" "$C2" "${row##*@}" "$RST"
  done
  printf '\n%37s%sby%s %sMahmoud Osman%s\n\n' '' "$DIM" "$RST" "$BOLD" "$RST"
  printf '   %sBuild videos as a chain of nodes.%s Design your own multi-agent workflow, automate\n' "$BOLD" "$RST"
  printf '   your video production with agents, then turn it into a functioning web app or an\n'
  printf '   MCP server with one click.\n\n'
  printf '   %s%s%s\n' "$LINK" "$REPO_URL" "$RST"
  echo
}

support_note() {
  printf '   %s%s%s %sEnjoying SceneClaw?%s It is free and open source. If it saves you time, you can help fund and\n' "$PINK" "$HEART" "$RST" "$BOLD" "$RST"
  printf '     support its development: star it, sponsor it or contribute at\n'
  printf '     %s%s%s\n\n' "$LINK" "$REPO_URL" "$RST"
}
