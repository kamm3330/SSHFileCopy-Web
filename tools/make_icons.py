#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
"""Symbolthemen für den virtuellen Desktop bündeln: web/icons/<Thema>.zip

Aufruf: tools/make_icons.py <Ordner>
<Ordner> enthält die mit „dpkg-deb -x“ entpackten Debian-Pakete elementary-xfce-icon-theme, gnome-icon-theme und
yaru-theme-icon (usr/share/icons, usr/share/doc). Je Symbol wird eine Größe übernommen (höchstens 96 Pixel). Inhalt der
zip-Datei: index.json {title, parent, icons: {Gruppe: {Name: Datei}}} (Verweise zeigen auf dieselbe Datei), die Bilder
und die Lizenz des Themas (COPYRIGHT). hicolor ist kein Paket mit Bildern: der Server liest es aus /usr/share/icons.
"""
import hashlib
import io
import json
import os
import sys
import zipfile

from PIL import Image

MAX = 96
CTX = ("places", "devices", "apps", "categories", "mimetypes", "actions", "status", "emblems", "emotes")
YARU = "Yaru-bark Yaru-blue Yaru-magenta Yaru-olive Yaru-prussiangreen Yaru-purple Yaru-red Yaru-sage Yaru-viridian".split()
# Thema: (Titel, Elternthema, Paket mit der Lizenz, Ordnermuster – das erste mit dem Symbol gewinnt)
EL = ["{c}/96", "{c}/128", "{c}/64", "{c}/48", "{c}/32"]
YA = ["48x48@2x/{c}", "256x256/{c}", "48x48/{c}", "32x32@2x/{c}"]
THEMES = {
    "elementary-xfce": ("elementary Xfce", None, "elementary-xfce-icon-theme", EL),
    "elementary-xfce-dark": ("elementary Xfce dark", "elementary-xfce", "elementary-xfce-icon-theme", EL),
    "gnome": ("GNOME", None, "gnome-icon-theme", ["256x256/{c}", "48x48/{c}", "32x32/{c}"]),
    "Yaru": ("Yaru", None, "yaru-theme-icon", YA),
    **{y: (y, "Yaru", "yaru-theme-icon", YA) for y in YARU},
}


def main():
    root = os.path.join(sys.argv[1], "usr/share")
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "icons")
    os.makedirs(out, exist_ok=True)
    for theme, (title, parent, pkg, dirs) in THEMES.items():
        icons, blobs = {}, {}
        for c in CTX:
            for d in dirs:
                p = os.path.join(root, "icons", theme, d.format(c=c))
                for f in sorted(os.listdir(p)) if os.path.isdir(p) else []:
                    name, ext = os.path.splitext(f)
                    full = os.path.join(p, f)
                    if ext != ".png" or name in icons.get(c, {}) or not os.path.exists(full):
                        continue
                    im = Image.open(full).convert("RGBA")
                    if max(im.size) > MAX:
                        im.thumbnail((MAX, MAX), Image.LANCZOS)
                    b = io.BytesIO()
                    im.save(b, "PNG", optimize=True)
                    h = hashlib.sha1(b.getvalue()).hexdigest()[:12] + ".png"
                    blobs[h] = b.getvalue()
                    icons.setdefault(c, {})[name] = h
        path = os.path.join(out, theme + ".zip")
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            def put(n, data, comp=zipfile.ZIP_DEFLATED):
                zi = zipfile.ZipInfo(n, (2026, 1, 1, 0, 0, 0))     # feste Zeit: gleicher Inhalt ergibt dieselbe Datei
                zi.compress_type = comp
                z.writestr(zi, data)
            put("index.json", json.dumps({"title": title, "parent": parent, "icons": icons}, sort_keys=True, separators=(",", ":")))
            with open(os.path.join(root, "doc", pkg, "copyright"), "rb") as f:
                put("COPYRIGHT", f.read())
            for h in sorted(blobs):
                put(h, blobs[h], zipfile.ZIP_STORED)
        print(f"{theme}: {sum(map(len, icons.values()))} Namen, {len(blobs)} Bilder, {os.path.getsize(path) / 1e6:.2f} MB")


main()
