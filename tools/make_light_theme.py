#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Generator für das helle Design (web/theme-light.css)
# Copyright (C) 2026 kamm3330 and contributors
"""Erzeugt web/theme-light.css aus web/style.css.

Warum ein Generator?
    style.css ist das (dunkle) Original und enthält die Farben direkt als Hex-Werte.
    Damit das helle Design nicht von Hand parallel gepflegt werden muss, liest dieses
    Skript alle CSS-Regeln, sucht darin Farben und schreibt für jede Regel mit Farben
    eine Gegenregel mit dem Präfix ``html[data-theme=light]``. Die Farbe wird dabei
    im OKLab-Farbraum in der *Helligkeit* umgekehrt – Farbton und Sättigung bleiben,
    aus Dunkelgrau wird Hellgrau, aus Hellgelb wird ein kräftiges Dunkelgelb usw.

Aufruf (nach jeder Farbänderung in style.css):
    python3 tools/make_light_theme.py

Feinschliff, der sich nicht automatisch ergibt, steht in tools/light-extra.css und
wird unverändert ans Ende der erzeugten Datei gehängt.
"""
import math
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "web", "style.css")
DST = os.path.join(ROOT, "web", "theme-light.css")
EXTRA = os.path.join(ROOT, "tools", "light-extra.css")
PREFIX = "html[data-theme=light]"

# Regeln, deren Selektor mit einem dieser Präfixe beginnt, bleiben dunkel
# (Diaschau = schwarzer Hintergrund ist dort gewollt).
KEEP_DARK = (".ss",)

# Helligkeits-Abbildung L' = A - B * L  (OKLab-L zwischen 0 und 1).
# Gewählt so, dass Hintergrund #17191d (L≈0.21) → ≈0.98 und Text #e6e8eb (L≈0.93) → ≈0.25.
A, B = 1.193, 1.014

HEX = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b")


# ---------------------------------------------------------------- Farbumrechnung sRGB <-> OKLab
def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _gam(c):
    c = max(0.0, min(1.0, c))
    return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def rgb_to_oklab(r, g, b):
    r, g, b = _lin(r), _lin(g), _lin(b)
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l, m, s = l ** (1 / 3), m ** (1 / 3), s ** (1 / 3)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


def oklab_to_rgb(L, a, b):
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    return (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)


def in_gamut(rgb):
    return all(-0.001 <= c <= 1.001 for c in rgb)


def invert(hexstr):
    """Hex-Farbe (#rgb, #rgba, #rrggbb, #rrggbbaa) in die helle Entsprechung umrechnen."""
    h = hexstr[1:]
    if len(h) in (3, 4):
        h = "".join(ch * 2 for ch in h)
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    alpha = h[6:8] if len(h) == 8 else ""
    # Halbtransparentes Schwarz/Weiß (Schatten, Abdunklung hinter Dialogen) bleibt wie es ist
    if alpha and len(set((round(r, 2), round(g, 2), round(b, 2)))) == 1 and r in (0.0, 1.0):
        return hexstr
    L, a, bb = rgb_to_oklab(r, g, b)
    L2 = max(0.15, min(0.995, A - B * L))
    # Chroma verringern, bis die Farbe in sRGB darstellbar ist
    C, hue = math.hypot(a, bb), math.atan2(bb, a)
    for _ in range(40):
        rgb = oklab_to_rgb(L2, C * math.cos(hue), C * math.sin(hue))
        if in_gamut(rgb):
            break
        C *= 0.9
    out = "#" + "".join(f"{round(_gam(c) * 255):02x}" for c in rgb)
    return out + alpha


# ---------------------------------------------------------------- einfacher CSS-Parser
def blocks(css):
    """Liefert (selektor, rumpf, media) für jede Regel; @media wird eine Ebene tief aufgelöst."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    i, n = 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0:
            break
        sel = css[i:j].strip()
        depth, k = 1, j + 1
        while depth and k < n:
            depth += {"{": 1, "}": -1}.get(css[k], 0)
            k += 1
        body = css[j + 1:k - 1]
        if sel.startswith("@media"):
            for s2, b2, _ in blocks(body):
                yield s2, b2, sel
        elif not sel.startswith("@"):
            yield sel, body, None
        i = k


def prefix_selector(sel):
    out = []
    for part in sel.split(","):
        part = part.strip()
        if part in (":root", "html"):
            out.append(PREFIX)
        elif part.startswith(("html,", "html ")):
            out.append(PREFIX + part[4:])
        else:
            out.append(f"{PREFIX} {part}")
    return ", ".join(out)


def main():
    css = open(SRC, encoding="utf-8").read()
    out = ["/* AUTOMATISCH ERZEUGT von tools/make_light_theme.py – nicht von Hand ändern!",
           "   Helles Design: alle Farben aus style.css in der Helligkeit umgekehrt (OKLab).",
           "   Eigene Korrekturen gehören nach tools/light-extra.css. */", ""]
    for sel, body, media in blocks(css):
        if any(s.strip().startswith(KEEP_DARK) for s in sel.split(",")):
            continue
        decls = [d.strip() for d in body.split(";") if d.strip()]
        colored = [d for d in decls if HEX.search(d) and ":" in d and not d.startswith("--name")]
        if not colored:
            continue
        new = "; ".join(HEX.sub(lambda m: invert(m.group(0)), d) for d in colored)
        rule = f"{prefix_selector(sel)} {{ {new}; }}"
        out.append(f"{media} {{ {rule} }}" if media else rule)
    if os.path.exists(EXTRA):
        out += ["", "/* ---- aus tools/light-extra.css ---- */", open(EXTRA, encoding="utf-8").read()]
    open(DST, "w", encoding="utf-8").write("\n".join(out) + "\n")
    print(f"{DST}: {len(out)} Zeilen")


if __name__ == "__main__":
    main()
