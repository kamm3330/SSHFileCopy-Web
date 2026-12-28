#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
# Debian-Paket bauen → dist/sshfilecopy_<Version>_all.deb (Version = oberster Eintrag im CHANGELOG). Braucht: dpkg-deb, python3 mit pip
# Läuft ohne nginx direkt auf Port 7788 (/etc/default/sshfilecopy). Gleiche Pfade wie install.sh: Wurde damit installiert, bleiben
# dessen Dienst (/etc/systemd/system) und nginx-Seite bestehen, das Paket aktualisiert dann nur das Programm.
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"
V="$(sed -n 's/^## \([0-9][0-9.]*\) .*/\1/p' "$SRC/CHANGELOG.md" | head -1)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; chmod 755 "$T"
install -d "$T/DEBIAN" "$T/usr/share/sshfilecopy"
cp -r "$SRC/web" "$T/usr/share/sshfilecopy/www"
install -D -m 0644 "$SRC/server/sshfilecopy.py" "$T/usr/lib/sshfilecopy/sshfilecopy.py"
# simple-websocket (reines Python, MIT) fehlt in Debian 12, deshalb liegt es mit im Paket
echo 'simple-websocket==1.1.0 --hash=sha256:4af6069630a38ed6c561010f0e11a5bc0d4ca569b36306eb257cd9a192497c8c' > "$T/req"
python3 -m pip install --quiet --disable-pip-version-check --root-user-action=ignore --no-compile --no-deps --only-binary=:all: \
  --require-hashes -r "$T/req" --target "$T/usr/lib/sshfilecopy"
rm -rf "$T/req" "$T/usr/lib/sshfilecopy/bin"
install -D -m 0644 "$SRC/README.md" "$T/usr/share/doc/sshfilecopy/README.md"
install -m 0644 "$SRC/CHANGELOG.md" "$T/usr/share/doc/sshfilecopy/"
install -m 0644 "$SRC/LICENSE" "$T/usr/share/doc/sshfilecopy/copyright"
install -d "$T/usr/lib/systemd/system" "$T/etc/default"
sed -e '/^Environment=SFC_LISTEN=/d' -e 's|^Environment=SFC_PORT=.*|EnvironmentFile=-/etc/default/sshfilecopy|' \
  "$SRC/deploy/sshfilecopy.service" > "$T/usr/lib/systemd/system/sshfilecopy.service"
cat > "$T/etc/default/sshfilecopy" <<'C'
# SSH File Copy – nach Änderungen: systemctl restart sshfilecopy
# Adresse: 0.0.0.0 = im ganzen Netz erreichbar, 127.0.0.1 = nur von diesem PC
SFC_LISTEN=0.0.0.0
SFC_PORT=7788
C
find "$T/usr" "$T/etc" -type d -exec chmod 755 {} +; find "$T/usr" "$T/etc" -type f -exec chmod 644 {} +
echo /etc/default/sshfilecopy > "$T/DEBIAN/conffiles"
cat > "$T/DEBIAN/control" <<C
Package: sshfilecopy
Version: $V
Architecture: all
Maintainer: kamm3330 <118072505+kamm3330@users.noreply.github.com>
Section: net
Priority: optional
Installed-Size: $(du -sk "$T" | cut -f1)
Depends: python3 (>= 3.9), python3-flask, python3-paramiko, python3-wsproto, python3-cryptography, openssh-client
Recommends: hunspell, hunspell-de-de, hunspell-en-us, gpg, gpg-agent, ffmpeg
Suggests: chromium, tigervnc-standalone-server, freerdp3-x11, rdesktop, pulseaudio, pulseaudio-utils, libasound2-plugins
Homepage: https://github.com/kamm3330/SSHFileCopy-Web
Description: Dateimanager für mehrere Linux-PCs im Browser
 Kopiert und verwaltet Dateien auf beliebig vielen Rechnern über SSH/SFTP,
 mit Terminal, Editor, Notizen, Archiven, Proxmox- und rclone-Leiste.
 Läuft als Dienst, Aufruf im Browser: http://<Adresse>:7788/
C
cat > "$T/DEBIAN/postinst" <<'C'
#!/bin/sh
set -e
if [ "$1" = configure ] && [ -d /run/systemd/system ]; then
    systemctl daemon-reload
    systemctl enable sshfilecopy.service >/dev/null 2>&1 || true
    systemctl restart sshfilecopy.service || true
fi
C
cat > "$T/DEBIAN/prerm" <<'C'
#!/bin/sh
set -e
if [ "$1" = remove ] && [ -d /run/systemd/system ]; then systemctl disable --now sshfilecopy.service >/dev/null 2>&1 || true; fi
C
cat > "$T/DEBIAN/postrm" <<'C'
#!/bin/sh
set -e
if [ -d /run/systemd/system ]; then systemctl daemon-reload || true; fi
# Nur bei „purge“: gespeicherte Rechner, Passwörter und Schlüssel löschen
if [ "$1" = purge ]; then rm -rf /var/lib/private/sshfilecopy /var/lib/sshfilecopy; fi
C
chmod 755 "$T/DEBIAN/postinst" "$T/DEBIAN/prerm" "$T/DEBIAN/postrm"
mkdir -p "$SRC/dist"
dpkg-deb --root-owner-group -Zxz -b "$T" "$SRC/dist/sshfilecopy_${V}_all.deb"
