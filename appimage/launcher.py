#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
"""Start des AppImages: Server im eigenen Benutzerkonto starten und den Browser öffnen.

Daten liegen in ~/.local/share/sshfilecopy. Läuft das Programm schon, wird nur der Browser
geöffnet (app.lock enthält die Adresse). Ohne --lan ist es nur von diesem PC aus erreichbar."""
import argparse
import fcntl
import os
import runpy
import shutil
import socket
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))


def open_browser(url):
    """Standardbrowser öffnen; ohne Desktop nur die Adresse ausgeben."""
    print(f"SSH File Copy: {url}", flush=True)
    if not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
        return
    env = {k: v for k, v in os.environ.items() if k not in ("APPDIR", "APPIMAGE", "ARGV0", "OWD") and not k.startswith("SFC_")}
    for prog in ("xdg-open", "x-www-browser", "firefox", "chromium", "google-chrome"):
        if shutil.which(prog):
            subprocess.Popen([prog, url], env=env, cwd=os.path.expanduser("~"), start_new_session=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return


def free_port(addr, want):
    """Gewünschten Port nehmen, sonst den nächsten freien."""
    for port in range(want, want + 30):
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind((addr, port))
                return port
            except OSError:
                continue
    sys.exit(f"Kein freier Port ab {want} gefunden")


def main():
    ap = argparse.ArgumentParser(prog="SSHFileCopy", description="SSH File Copy – Dateimanager für Linux-PCs im Browser")
    ap.add_argument("--port", type=int, default=7788, help="Port (Standard 7788, belegt = nächster freier)")
    ap.add_argument("--lan", action="store_true", help="auch von anderen Geräten im Netz erreichbar (nur mit Login benutzen!)")
    ap.add_argument("--no-browser", action="store_true", help="keinen Browser öffnen")
    a = ap.parse_args()

    base = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
    data = os.environ.get("SFC_DATA") or os.path.join(base, "sshfilecopy")
    os.makedirs(data, mode=0o700, exist_ok=True)
    lock = open(os.path.join(data, "app.lock"), "a+")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        for _ in range(20):          # läuft schon (oder startet gerade)
            lock.seek(0)
            url = lock.read().strip()
            if url:
                break
            time.sleep(0.2)
        print("SSH File Copy läuft bereits.")
        if not a.no_browser and url:
            open_browser(url)
        return
    addr = "0.0.0.0" if a.lan else "127.0.0.1"
    port = free_port(addr, a.port)
    url = f"http://127.0.0.1:{port}/"
    lock.truncate(0)
    lock.write(url)
    lock.flush()

    os.environ.update(SFC_DATA=data, SFC_WEB=os.path.join(HERE, "web"), SFC_LISTEN=addr, SFC_PORT=str(port), SFC_APP="1")

    def when_ready():
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), 1).close()
                break
            except OSError:
                time.sleep(0.1)
        if a.no_browser:
            print(f"SSH File Copy: {url}", flush=True)
        else:
            open_browser(url)

    threading.Thread(target=when_ready, daemon=True).start()
    sys.argv = [os.path.join(HERE, "sshfilecopy.py")]
    runpy.run_path(sys.argv[0], run_name="__main__")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
