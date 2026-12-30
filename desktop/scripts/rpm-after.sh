#!/bin/sh
# An rpm update installs the new version first and removes the old one afterwards, and that takes along what both share: the command "sceneclaw" and
# the AppArmor profile. This runs at the very end and puts them back. (deb does it in the other order.)
if command -v update-alternatives >/dev/null 2>&1; then
  if [ -L /usr/bin/sceneclaw ] && [ -e /usr/bin/sceneclaw ]; then :; else update-alternatives --install /usr/bin/sceneclaw sceneclaw /opt/SceneClaw/sceneclaw 100 || :; fi
elif [ ! -e /usr/bin/sceneclaw ]; then ln -sf /opt/SceneClaw/sceneclaw /usr/bin/sceneclaw || :
fi
profile=/opt/SceneClaw/resources/apparmor-profile
if [ ! -f /etc/apparmor.d/sceneclaw ] && command -v apparmor_status >/dev/null 2>&1 && apparmor_status --enabled >/dev/null 2>&1 && apparmor_parser --skip-kernel-load --debug "$profile" >/dev/null 2>&1; then
  cp -f "$profile" /etc/apparmor.d/sceneclaw && apparmor_parser --replace --write-cache --skip-read-cache /etc/apparmor.d/sceneclaw || :
fi
exit 0
