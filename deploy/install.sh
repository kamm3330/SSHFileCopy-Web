#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
# SSH File Copy installieren bzw. aktualisieren (Debian/Ubuntu, als root)
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"

apt-get install -y nginx python3 python3-flask python3-paramiko python3-simple-websocket openssh-client hunspell hunspell-de-de hunspell-en-us ffmpeg chromium >/dev/null
# ReDesk (RDP/VNC im Browser); FreeRDP 3 gibt es erst ab Debian 13, deshalb darf das fehlschlagen
apt-get install -y --no-install-recommends tigervnc-standalone-server x11-xkb-utils freerdp3-x11 rdesktop pulseaudio pulseaudio-utils libasound2-plugins >/dev/null || echo "Hinweis: Programme für ReDesk (RDP) fehlen"

install -d /usr/share/sshfilecopy /usr/lib/sshfilecopy
rm -rf /usr/share/sshfilecopy/www.new
cp -r "$SRC/web" /usr/share/sshfilecopy/www.new
rm -rf /usr/share/sshfilecopy/www
mv /usr/share/sshfilecopy/www.new /usr/share/sshfilecopy/www
install -m 0644 "$SRC/server/sshfilecopy.py" /usr/lib/sshfilecopy/sshfilecopy.py

install -m 0644 "$SRC/deploy/nginx-sshfilecopy.conf" /etc/nginx/sites-available/sshfilecopy
ln -sf /etc/nginx/sites-available/sshfilecopy /etc/nginx/sites-enabled/sshfilecopy
nginx -t
systemctl reload nginx 2>/dev/null || systemctl restart nginx

install -m 0644 "$SRC/deploy/sshfilecopy.service" /etc/systemd/system/sshfilecopy.service
systemctl daemon-reload
systemctl enable sshfilecopy >/dev/null
systemctl restart sshfilecopy

echo "SSH File Copy: http://$(hostname -I | awk '{print $1}'):7788/"
