#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
# AppImage bauen → dist/SSHFileCopy-<arch>.AppImage     Aufruf: deploy/appimage-build.sh [x86_64|aarch64]
# Braucht: python3 mit pip, curl, squashfs-tools. Die geladenen Bausteine werden per SHA-256 geprüft.
set -e
ARCH="${1:-x86_64}"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
PY=3.13.18; PYREL=20261215; RT=20251108
case "$ARCH" in
  x86_64)  PYSUM=ff74eb4cbfedf13968cb04545b4626bbcd1c05bf976f7dbaa625cb5143ef44b7; RTSUM=2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d ;;
  aarch64) PYSUM=6ba18019c976442543df14609e3c8d32943a85dff417900cea3fc9290a61748d; RTSUM=00cbdfcf917cc6c0ff6d3347d59e0ca1f7f45a6df1a428a0d6d8a78664d87444 ;;
  *) echo "Unbekannte Architektur: $ARCH" >&2; exit 1 ;;
esac
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
curl -fsSL -o "$W/py.tgz" "https://github.com/astral-sh/python-build-standalone/releases/download/$PYREL/cpython-$PY%2B$PYREL-$ARCH-unknown-linux-gnu-install_only_stripped.tar.gz" &
curl -fsSL -o "$W/runtime" "https://github.com/AppImage/type2-runtime/releases/download/$RT/runtime-$ARCH" &
wait
printf '%s  %s\n%s  %s\n' "$PYSUM" "$W/py.tgz" "$RTSUM" "$W/runtime" | sha256sum -c -

D="$W/AppDir"; mkdir -p "$D/app"
tar -xzf "$W/py.tgz" -C "$D"
L="$D/python/lib/python3.13"
# Nicht benötigte Teile weglassen (Tests, Tk, pip, Entwicklerdateien)
rm -rf "$D/python/include" "$D/python/share" "$L/test" "$L/idlelib" "$L/tkinter" "$L/turtledemo" "$L/ensurepip" \
  "$L"/config-3.13* "$L"/site-packages/pip* "$D"/python/lib/libtcl* "$D"/python/lib/libtk* "$D"/python/lib/tcl* \
  "$D"/python/lib/tk* "$D"/python/lib/itcl* "$D"/python/lib/thread* "$D"/python/lib/pkgconfig "$L"/lib-dynload/_tkinter*
# Fertige Pakete (wheels) für die Zielarchitektur; laufen ab glibc 2.28 (Debian 10, Ubuntu 18.10)
python3 -m pip install --quiet --disable-pip-version-check --root-user-action=ignore --no-compile --only-binary=:all: \
  --platform "manylinux2014_$ARCH" --platform "manylinux_2_28_$ARCH" --python-version 3.13 --implementation cp \
  --target "$L/site-packages" flask paramiko simple-websocket cryptography
cp "$SRC/server/sshfilecopy.py" "$SRC/appimage/launcher.py" "$SRC/LICENSE" "$D/app/"
cp -r "$SRC/web" "$D/app/web"
cp "$SRC/appimage/sshfilecopy.desktop" "$SRC/appimage/sshfilecopy.svg" "$D/"
ln -s sshfilecopy.svg "$D/.DirIcon"
install -m 0755 "$SRC/appimage/AppRun" "$D/AppRun"
find "$D" -name __pycache__ -type d -prune -exec rm -rf {} +

mksquashfs "$D" "$W/fs" -root-owned -noappend -comp zstd -b 1M -quiet -no-progress
mkdir -p "$SRC/dist"
O="$SRC/dist/SSHFileCopy-$ARCH.AppImage"
cat "$W/runtime" "$W/fs" > "$O.tmp"; chmod 0755 "$O.tmp"; mv "$O.tmp" "$O"
ls -lh "$O"
