#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
# Docker-Image neu bauen und als Datei für andere VMs exportieren (dist/)
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"
docker build -t sshfilecopy:latest --build-arg VERSION="$(sed -n 's/^## \([0-9.]*\).*/\1/p' "$SRC/CHANGELOG.md" | head -n 1)" "$SRC"
mkdir -p "$SRC/dist"
docker save sshfilecopy:latest | gzip -1 > "$SRC/dist/sshfilecopy-image.tar.gz"
cp "$SRC/docker/docker-compose.yml" "$SRC/dist/"
ls -lh "$SRC/dist"
