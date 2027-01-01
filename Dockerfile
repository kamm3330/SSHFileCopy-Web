# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
# SSH File Copy – Web-Dateimanager für mehrere Linux-PCs (SFTP + Terminal)
# ReDesk braucht Xvnc, FreeRDP, rdesktop und PulseAudio; die 3D-Treiber (LLVM/Mesa, 200 MB) braucht dabei niemand
FROM debian:trixie-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      python3 python3-flask python3-paramiko python3-simple-websocket openssh-client gpg gpg-agent tzdata \
      hunspell hunspell-de-de hunspell-en-us \
      tigervnc-standalone-server x11-xkb-utils freerdp3-x11 rdesktop pulseaudio pulseaudio-utils libasound2-plugins \
 && find /usr/lib \( -name 'libLLVM*' -o -name 'libgallium*' \) -delete \
 && find /usr/share/iso-codes /usr/share/xml/iso-codes -type f -delete \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home-dir /data --shell /usr/sbin/nologin sfc \
 && install -d -o sfc -g sfc -m 0700 /data

COPY server/sshfilecopy.py /app/sshfilecopy.py
COPY web/ /app/web/

ENV SFC_DATA=/data \
    SFC_WEB=/app/web \
    SFC_LISTEN=0.0.0.0 \
    SFC_PORT=7788 \
    HOME=/data \
    TZ=Europe/Berlin \
    PYTHONUNBUFFERED=1

# Versionsnummer für „Nach Update suchen“ im DOCKER-Fenster
ARG VERSION=
LABEL org.opencontainers.image.version=$VERSION

USER sfc
VOLUME /data
EXPOSE 7788
HEALTHCHECK --interval=30s --timeout=5s CMD python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:7788/api/auth/state',timeout=4)" || exit 1
CMD ["python3", "/app/sshfilecopy.py"]
