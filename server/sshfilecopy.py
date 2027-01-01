#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
#
# SSH File Copy – Web-Dateimanager für mehrere Linux-PCs über SSH/SFTP
# Copyright (C) 2026 kamm3330 and contributors
#
# This program is free software: you can redistribute it and/or modify it under the terms
# of the GNU General Public License as published by the Free Software Foundation, either
# version 3 of the License, or (at your option) any later version.
#
# This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY;
# without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
# See the GNU General Public License for more details. You should have received a copy of
# the GNU General Public License along with this program (file LICENSE). If not, see
# <https://www.gnu.org/licenses/>.
"""SSH File Copy – Backend (Flask + Paramiko).

Aufbau dieser Datei (von oben nach unten):
    1. Konfiguration          config.json lesen/schreiben, Hilfsfunktionen für Schlüssel/Passwörter
    2. Geheimnisse            Verschlüsselung gespeicherter Passwörter (Fernet, Schlüssel in store.key)
    3. Sprache                tr() übersetzt Server-Meldungen ins Englische
    4. SSH-Verbindungen       Klasse Conn: eine wiederverwendete SSH-Verbindung je Rechner
    5. Aufträge               Kopieren/Verschieben/Löschen im Hintergrund mit Fortschritt
    6. Flask-API              alle Endpunkte unter /api/ (Anmeldung, Rechner, Dateien, Aufträge …)
    7. Proxmox                VMs/LXC anzeigen, starten, herunterfahren, CPU-Last
    8. Archive                anzeigen, entpacken, packen (Programme laufen auf dem Zielrechner)
    9. Notizen / Beenden      Notizen (optional mit Passwort verschlüsselt), QUIT-Knopf
   10. Terminal               WebSocket ↔ SSH-Shell
   11. Export / Import       komplette Konfiguration als verschlüsselte Datei
   12. SYNC                  Ordner zweier Rechner abgleichen, Crontab, nach dem Einschalten
   13. ReDesk                RDP (xfreerdp, rdesktop) und VNC im Browserfenster
   14. Docker                Container verwalten, Images laden, Container klonen und aktualisieren
   15. HAOS                  Geräte in Home Assistant schalten
   16. Start                 Entwicklungsserver von Werkzeug (threaded)

Umgebungsvariablen:
    SFC_DATA    Datenordner (config.json, Schlüssel)      Standard /var/lib/sshfilecopy
    SFC_WEB     Ordner mit der Weboberfläche (web/)       nur ohne nginx nötig
    SFC_LISTEN  Adresse, auf der gelauscht wird           Standard 0.0.0.0 (Dienst: 127.0.0.1)
    SFC_PORT    Port                                      Standard 8096

Sicherheit: Jede ändernde Anfrage muss die Kopfzeile "X-SFC: 1" tragen (Schutz gegen CSRF,
fremde Webseiten können sie nicht setzen). Ist ein Zugangspasswort gesetzt, braucht jede
/api/-Anfrage außer /api/auth/* eine angemeldete Sitzung.
"""
import base64
import concurrent.futures
import calendar
import glob
import hashlib
import hmac
import html
import http.client
import json
import os
import posixpath
import re
import secrets
import shlex
import shutil
import socket
import stat
import subprocess
import sys
import threading
import time
import uuid

import paramiko
from flask import Flask, Response, abort, jsonify, request, session, stream_with_context

APP_VERSION = "1.19"           # wie in CHANGELOG.md
DATA_DIR = os.environ.get("SFC_DATA", "/var/lib/sshfilecopy")
WEB_DIR = os.environ.get("SFC_WEB", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web"))
LISTEN = os.environ.get("SFC_LISTEN", "0.0.0.0")
PORT = int(os.environ.get("SFC_PORT", "8096"))
APP_MODE = os.environ.get("SFC_APP") == "1"   # als AppImage gestartet: QUIT beendet auch das Programm

CONFIG_FILE = os.path.join(DATA_DIR, "config.json")
KNOWN_HOSTS = os.path.join(DATA_DIR, "known_hosts")
APP_KEY = os.path.join(DATA_DIR, "id_ed25519")
SECRET_FILE = os.path.join(DATA_DIR, "session.key")
STORE_KEY = os.path.join(DATA_DIR, "store.key")
CHUNK = 256 * 1024

os.makedirs(DATA_DIR, exist_ok=True)
os.chmod(DATA_DIR, 0o700)

# ---------------------------------------------------------------- Konfiguration
_cfg_lock = threading.RLock()


def load_cfg():
    """config.json lesen (fehlende Schlüssel mit Standardwerten ergänzen)."""
    with _cfg_lock:
        try:
            with open(CONFIG_FILE) as f:
                cfg = json.load(f)
        except FileNotFoundError:
            cfg = {}
        cfg.setdefault("hosts", [])
        cfg.setdefault("access_password", None)
        cfg.setdefault("show_hidden", False)
        return cfg


def save_cfg(cfg):
    """config.json atomar schreiben (erst .tmp, dann umbenennen; Rechte 0600)."""
    with _cfg_lock:
        tmp = CONFIG_FILE + ".tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(cfg, f, indent=2, ensure_ascii=False)
        os.replace(tmp, CONFIG_FILE)


def find_host(hid):
    """Rechner-Eintrag zu einer ID holen, sonst HTTP 404 (rclone-Speicher: Pseudo-Eintrag "rc:<name>")."""
    if is_rc(hid):
        return {"id": hid, "name": hid[len(RC_PREFIX):], "host": "", "user": "", "start": "/", "rclone": True}
    for h in load_cfg()["hosts"]:
        if h["id"] == hid:
            return h
    abort(404, "Host nicht gefunden")


def public_host(h):
    """Rechner-Daten für den Browser – ohne Passwort/Schlüssel, nur ob welche gespeichert sind."""
    return {
        "id": h["id"], "name": h["name"], "host": h["host"], "port": h.get("port", 22),
        "user": h["user"], "auth": h.get("auth", "password"), "start": h.get("start", ""),
        "has_password": bool(h.get("password")), "has_key": bool(h.get("key")),
    }


def ensure_app_key():
    """App-eigenes SSH-Schlüsselpaar (ed25519) anlegen, falls nötig; liefert den öffentlichen Schlüssel."""
    if not os.path.exists(APP_KEY) and not shutil.which("ssh-keygen"):
        # Ohne openssh-client (z. B. AppImage auf einem schlanken System): Schlüssel selbst erzeugen
        from cryptography.hazmat.primitives import serialization as ser
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        k = Ed25519PrivateKey.generate()
        with open(APP_KEY + ".pub", "wb") as f:
            f.write(k.public_key().public_bytes(ser.Encoding.OpenSSH, ser.PublicFormat.OpenSSH) + b" sshfilecopy\n")
        fd = os.open(APP_KEY, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(k.private_bytes(ser.Encoding.PEM, ser.PrivateFormat.OpenSSH, ser.NoEncryption()))
    if not os.path.exists(APP_KEY):
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "sshfilecopy",
                        "-f", APP_KEY], check=True)
    with open(APP_KEY + ".pub") as f:
        return f.read().strip()


def secret_key():
    """Geheimer Schlüssel für die Flask-Sitzungscookies (einmalig erzeugt, in session.key)."""
    if not os.path.exists(SECRET_FILE):
        fd = os.open(SECRET_FILE, os.O_WRONLY | os.O_CREAT, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(secrets.token_hex(32))
    with open(SECRET_FILE) as f:
        return f.read().strip()


def hash_pw(pw, salt=None):
    """Zugangspasswort als PBKDF2-SHA256-Hash (200 000 Runden, zufälliges Salz)."""
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt), 200_000)
    return f"pbkdf2${salt}${dk.hex()}"


def check_pw(pw, stored):
    """Passwort gegen gespeicherten Hash prüfen (zeitkonstanter Vergleich)."""
    try:
        _, salt, _ = stored.split("$")
    except ValueError:
        return False
    return hmac.compare_digest(hash_pw(pw, salt), stored)


# ---------------------------------------------------------------- Gespeicherte Geheimnisse verschlüsseln
# SSH-Passwörter, private Schlüssel und das Proxmox-Passwort liegen in config.json nur
# verschlüsselt (Fernet = AES-128-CBC + HMAC-SHA256). Der Schlüssel steht getrennt in
# store.key (0600). Über die Web-Oberfläche werden Geheimnisse nie zurückgegeben.
ENC_PREFIX = "enc:v1:"
_fernet_obj = None
try:
    from cryptography.fernet import Fernet
except ImportError:  # pragma: no cover
    Fernet = None


def _fernet():
    """Fernet-Objekt mit dem Schlüssel aus store.key (wird beim ersten Aufruf erzeugt)."""
    global _fernet_obj
    if Fernet is None:
        return None
    if _fernet_obj is None:
        if not os.path.exists(STORE_KEY):
            fd = os.open(STORE_KEY, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(Fernet.generate_key())
        with open(STORE_KEY, "rb") as f:
            _fernet_obj = Fernet(f.read().strip())
    return _fernet_obj


def enc(s):
    """Geheimnis verschlüsseln → "enc:v1:…" (bereits verschlüsselte Werte bleiben unverändert)."""
    if not s or str(s).startswith(ENC_PREFIX):
        return s
    fe = _fernet()
    return ENC_PREFIX + fe.encrypt(str(s).encode()).decode() if fe else s


def dec(s):
    """Mit enc() verschlüsselten Wert entschlüsseln; Klartext (alte Configs) wird durchgereicht."""
    if not s:
        return ""
    if not str(s).startswith(ENC_PREFIX):
        return s
    try:
        return _fernet().decrypt(s[len(ENC_PREFIX):].encode()).decode()
    except Exception:
        print("FEHLER: Gespeichertes Geheimnis lässt sich nicht entschlüsseln (store.key fehlt/geändert?)",
              file=sys.stderr)
        return ""


def migrate_secrets():
    """Alte Klartext-Passwörter beim Start verschlüsseln."""
    if _fernet() is None:
        print("WARNUNG: python3-cryptography fehlt – Passwörter werden unverschlüsselt gespeichert", file=sys.stderr)
        return
    cfg = load_cfg()
    changed = False
    for h in cfg["hosts"]:
        for k in ("password", "key"):
            if h.get(k) and not str(h[k]).startswith(ENC_PREFIX):
                h[k] = enc(h[k])
                changed = True
    pv = cfg.get("proxmox") or {}
    if pv.get("password") and not str(pv["password"]).startswith(ENC_PREFIX):
        pv["password"] = enc(pv["password"])
        changed = True
    if changed:
        save_cfg(cfg)
    for fn in (SECRET_FILE, STORE_KEY, CONFIG_FILE, APP_KEY):
        try:
            os.chmod(fn, 0o600)
        except OSError:
            pass


# ---------------------------------------------------------------- Sprache (Meldungen des Servers)
EN = {
    "Fenstergröße: Breite und Höhe zwischen 200 und 8192 Pixel angeben oder beide leer lassen": "Window size: enter width and height between 200 and 8192 pixels or leave both empty",
    "Auf diesem Rechner ist Docker nicht installiert": "Docker is not installed on this host",
    "Der Benutzer darf Docker nicht benutzen. Auf dem Rechner als root: usermod -aG docker <Benutzer>, danach neu verbinden": "The user is not allowed to use Docker. On the host as root: usermod -aG docker <user>, then reconnect",
    "wird von einem Container benutzt": "is used by a container",
    "Das ist kein lesbares Docker-Image: ": "This is not a readable Docker image: ",
    "Ungültiger Name des Images": "Invalid image name",
    "Image laden": "Load image",
    "Dieses Image gibt es auf dem Rechner nicht": "This image does not exist on the host",
    "Dieser Container löscht sich beim Stoppen selbst (--rm) und lässt sich deshalb nicht aktualisieren": "This container deletes itself when stopped (--rm) and therefore cannot be updated",
    "Ausgabe des neuen Containers:": "Output of the new container:",
    "Alter Container wird gestoppt …": "Stopping the old container …",
    "Neuer Container startet …": "Starting the new container …",
    "Das hat nicht geklappt – der alte Container wird wiederhergestellt.": "That did not work – restoring the old container.",
    "Der neue Container läuft nicht stabil – der alte wird wiederhergestellt.": "The new container does not keep running – restoring the old one.",
    "Alter Container gelöscht.": "Old container deleted.",
    "Alter Container bleibt gestoppt erhalten:": "The old container is kept, stopped:",
    "Volume konnte nicht kopiert werden: ": "Could not copy the volume: ",
    "Einen Container mit diesem Namen gibt es schon": "A container with this name already exists",
    "Bitte die Adresse von Home Assistant angeben, z. B. http://192.168.0.20:8123": "Please enter the address of Home Assistant, e.g. http://192.168.0.20:8123",
    "Home Assistant lehnt das Token ab": "Home Assistant rejects the token",
    "Unter dieser Adresse antwortet kein Home Assistant": "No Home Assistant answers at this address",
    "Home Assistant ist noch nicht eingerichtet": "Home Assistant is not set up yet",
    "Neue Adresse: bitte auch das Token neu eingeben": "New address: please enter the token again as well",
    "Bitte das Token eingeben": "Please enter the token",
    "Verbindung nicht gefunden": "Connection not found",
    "Zusätzliche Parameter: Anführungszeichen nicht geschlossen": "Additional parameters: unclosed quote",
    "Anmeldung abgelehnt: Benutzer oder Passwort falsch": "Login rejected: wrong user or password",
    "Das Benutzerkonto ist gesperrt oder eingeschränkt": "The user account is locked or restricted",
    "Das Passwort ist abgelaufen und muss auf dem Rechner geändert werden": "The password has expired and must be changed on the host",
    "Das Zertifikat des Rechners hat sich geändert. Ist das in Ordnung (z. B. neu installiert), in den Einstellungen der Verbindung „Zertifikat vergessen“ wählen": "The certificate of the host has changed. If that is expected (e.g. reinstalled), choose “Forget certificate” in the settings of the connection",
    "Ein anderer Benutzer hat sich angemeldet und diese Verbindung übernommen": "Another user logged in and took over this connection",
    "Der Rechner hat die Verbindung wegen Untätigkeit beendet": "The host closed the connection due to inactivity",
    "Keine gemeinsame Sicherheitsstufe mit dem Rechner gefunden": "No common security level with the host",
    "Die Verbindung zum Rechner ist abgebrochen": "The connection to the host was lost",
    "Verbindung beendet": "Connection closed",
    "Der Rechner hat die Verbindung geschlossen": "The host closed the connection",
    "Das ist kein VNC-Server": "This is not a VNC server",
    "Anmeldeverfahren des VNC-Servers wird nicht unterstützt": "The login method of the VNC server is not supported",
    "Der VNC-Server hat die Verschlüsselung abgelehnt": "The VNC server refused encryption",
    "Der Bildschirm auf dem Server startet nicht (Xvnc)": "The screen on the server does not start (Xvnc)",
    "Bitte Adresse oder Name des Rechners angeben": "Please enter the address or name of the host",
    "Ungültiger Port": "Invalid port",
    "Ungültige Adresse des Druckservers": "Invalid address of the print server",
    "Auf dem Server fehlen Programme für diese Verbindung. Nötig (Debian/Ubuntu): ": "Programs for this connection are missing on the server. Required (Debian/Ubuntu): ",
    "Zu viele offene Verbindungen – bitte erst eine schließen": "Too many open connections – please close one first",
    "Parameter nicht erlaubt: ": "Parameter not allowed: ",
    "Verbindung fehlgeschlagen": "Connection failed",
    "Sync nicht gefunden": "Sync not found",
    "Das Hauptverzeichnis / kann nicht gewählt werden": "The root directory / cannot be chosen",
    "Das ist kein Ordner": "This is not a folder",
    "Keine Leserechte in diesem Ordner": "No read permission in this folder",
    "Keine Schreibrechte in diesem Ordner": "No write permission in this folder",
    "Die Testdatei kam verändert zurück": "The test file came back modified",
    "nicht lesbar": "not readable",
    "Dateiname ist nicht in UTF-8": "File name is not UTF-8",
    "hat sich gerade geändert": "has just changed",
    "{n} Symlinks werden nicht synchronisiert": "{n} symlinks are not synchronised",
    "gleiches Datum, aber verschiedene Größe – bitte selbst entscheiden": "same date but different size – please decide yourself",
    "Datei im Ziel ist neuer und bleibt erhalten": "file at the destination is newer and is kept",
    "in der Quelle gelöscht, im Ziel aber geändert – bleibt erhalten": "deleted at the source but changed at the destination – kept",
    "Ein Ordner ist LEER. Ist das Laufwerk dort eingebunden? Auf der anderen Seite würden {n} Dateien gelöscht.": "One folder is EMPTY. Is the drive mounted there? {n} files would be deleted on the other side.",
    "Ungewöhnlich viele Löschungen: {n} Dateien.": "Unusually many deletions: {n} files.",
    "Es gibt dort eine Datei gleichen Namens": "There is a file with the same name",
    "Kopie ist unvollständig (Datenträger voll?)": "The copy is incomplete (disk full?)",
    "neuer": "newer",
    "wartet auf einen anderen Sync": "waiting for another sync",
    "Ein Rechner dieses Syncs ist nicht mehr eingerichtet": "A host of this sync is no longer configured",
    "Nicht erreichbar: ": "Not reachable: ",
    "Verbinden, Lesen und Schreiben prüfen": "Connecting, checking read and write access",
    "Ordner fehlt (Laufwerk nicht eingebunden?)": "Folder missing (drive not mounted?)",
    "Kein BACKUP-Ordner eingerichtet": "No BACKUP folder configured",
    "Dieser Ordner ist als BACKUP-Ordner für gelöschte Dateien eingetragen und kann nicht zugleich synchronisiert werden. Bitte im SYNC-Fenster über „BACKUP-Ordner …“ einen anderen BACKUP-Ordner wählen": "This folder is set as the BACKUP folder for deleted files and cannot be synchronised as well. Please choose another BACKUP folder with “BACKUP folder …” in the SYNC window",
    "Dieser Ordner wird schon synchronisiert und kann nicht zugleich BACKUP-Ordner sein – bitte einen eigenen Ordner für gelöschte Dateien wählen": "This folder is already synchronised and cannot be the BACKUP folder as well – please choose a separate folder for deleted files",
    "BACKUP-Ordner {p} liegt im Sync-Ordner und wird nicht mitsynchronisiert": "BACKUP folder {p} is inside the sync folder and is not synchronised",
    "mehrere Dateien mit demselben Namen": "several files with the same name",
    "Größe unbekannt (Online-Dokument?) – übersprungen": "size unknown (online document?) – skipped",
    "Zeilenumbruch im Namen – übersprungen": "line break in the name – skipped",
    "Name gibt es in verschiedenen Schreibweisen (Groß/klein, Umlaute) – übersprungen": "name exists in different spellings (upper/lower case, accents) – skipped",
    "Kopie ist unvollständig oder die Datei hat sich gerade geändert": "Copy is incomplete or the file has just changed",
    "Löschen fehlgeschlagen": "Deleting failed",
    "verschiedene Größe, der Speicher kennt aber kein Dateidatum – bitte selbst entscheiden": "different size, but the storage has no file dates – please decide yourself",
    "wurde nicht vollständig hochgeladen und fehlt in der Quelle – bitte selbst prüfen": "was not uploaded completely and is missing in the source – please check yourself",
    "von Hand": "by hand",
    "Zeitplan": "schedule",
    "nach Einschalten": "after power-on",
    "ausgelassen": "skipped",
    "Die beiden Ordner dürfen nicht ineinander liegen": "The two folders must not be inside each other",
    "Die Uhren der Rechner gehen {n} Minuten auseinander – „neuer“ kann falsch sein": "The clocks of the hosts differ by {n} minutes – “newer” may be wrong",
    "Dateien": "files",
    "Vergleichen": "Comparing",
    "Bitte Plan ansehen und bestätigen": "Please review and confirm the plan",
    "Zu wenig Speicherplatz": "Not enough disk space",
    "BACKUP-Rechner: {e} – {n} Löschungen werden später nachgeholt": "BACKUP host: {e} – {n} deletions will be done later",
    "hat sich gerade geändert – kommt beim nächsten Mal dran": "has just changed – will be handled next time",
    "Ordner bleibt, er ist nicht leer": "folder is kept, it is not empty",
    "BACKUP-Kopie unvollständig – nichts gelöscht": "BACKUP copy incomplete – nothing deleted",
    "gelöscht": "deleted",
    "alles aktuell": "everything up to date",
    "Die Crontab-Zeile braucht fünf Felder: Minute Stunde Tag Monat Wochentag": "The crontab line needs five fields: minute hour day month weekday",
    "Crontab-Zeile, ungültiges Feld: ": "Crontab line, invalid field: ",
    "Der erste Lauf muss von Hand gestartet und bestätigt werden": "The first run must be started and confirmed manually",
    "Bitte Rechner und Ordner wählen": "Please choose host and folder",
    "Bitte einen Namen eingeben": "Please enter a name",
    "Diesen Namen gibt es schon": "This name already exists",
    "Bitte zuerst den BACKUP-Ordner festlegen": "Please set the BACKUP folder first",
    "Dieser Sync läuft gerade – bitte erst abbrechen": "This sync is running – please cancel it first",
    "Keine Antwort seit {n} Sekunden – Auftrag beendet": "No response for {n} seconds – job ended",
    "Symlink lässt sich am Ziel nicht anlegen – das Dateisystem dort kennt vermutlich keine Links (FAT, exFAT, SMB). Bitte „Inhalt statt Link“ wählen": "The symlink cannot be created at the destination – the file system there probably has no links (FAT, exFAT, SMB). Please choose “content instead of link”",
    "Link führt im Kreis – übersprungen": "Link leads in a circle – skipped",
    "Link ist angelegt, zeigt am neuen Ort aber ins Leere. Für die Datei selbst bitte „Inhalt statt Link“ wählen": "The link was created but points nowhere at its new place. For the file itself please choose “content instead of link”",
    "Symlink übersprungen – rclone-Speicher kennen keine Links. Bitte „Inhalt statt Link“ wählen": "Symlink skipped – rclone storages have no links. Please choose “content instead of link”",
    "Der Rechner meldet einen Fehler (Datenträger voll oder schreibgeschützt?)": "The host reports an error (disk full or read-only?)",
    "Nicht gefunden": "Not found",
    "Bild zu groß": "Image too large",
    "Kein PNG-Bild": "Not a PNG image",
    "Der eigene PC ist nicht als Rechner eingerichtet": "Your own PC is not set up as a host",
    "Ungültige Adresse": "Invalid address",
    "Das Passwort muss mindestens 8 Zeichen haben": "The password must have at least 8 characters",
    "Das Zugangspasswort dieser Oberfläche ist falsch": "The access password of this interface is wrong",
    "Datei zu groß": "File too large",
    "Das ist keine Exportdatei von SSH File Copy": "This is not an SSH File Copy export file",
    "Die Datei stammt von einer neueren Version – bitte SSH File Copy aktualisieren": "The file was made by a newer version – please update SSH File Copy",
    "Falsches Passwort oder beschädigte Datei": "Wrong password or damaged file",
    "Es laufen noch Aufträge – bitte erst abwarten oder abbrechen": "Jobs are still running – please wait or cancel them first",
    "rclone-Speicher haben keinen Desktop": "rclone storages have no desktop",
    "Text zu lang (höchstens 64 KB)": "Text too long (max. 64 KB)",
    "Text zu lang (höchstens 1 MB)": "Text too long (max. 1 MB)",
    "Auf dem Rechner fehlt xclip/xsel bzw. wl-clipboard – bitte installieren (z. B. apt install xclip wl-clipboard)": "xclip/xsel or wl-clipboard is missing on the host – please install (e.g. apt install xclip wl-clipboard)",
    "Kein laufender Linux-Desktop für diesen Benutzer gefunden": "No running Linux desktop found for this user",
    "Unbekanntes Verfahren": "Unknown method",
    "Bitte ein Passwort eingeben": "Please enter a password",
    "Entschlüsseln fehlgeschlagen – falsches Passwort, falsches Verfahren oder beschädigter Text": "Decryption failed – wrong password, wrong method or damaged text",
    "XOR mit Passwort (Base64, schwach)": "XOR with password (Base64, weak)",
    "Base64 (ohne Passwort)": "Base64 (no password)",
    "Base32 (ohne Passwort)": "Base32 (no password)",
    "Hex (ohne Passwort)": "Hex (no password)",
    "URL-Kodierung (ohne Passwort)": "URL encoding (no password)",
    "ROT13 (ohne Passwort)": "ROT13 (no password)",
    "Host nicht gefunden": "Host not found",
    "Anmeldung erforderlich": "Login required",
    "Ungültige Anfrage": "Invalid request",
    "ffmpeg fehlt auf dem Server": "ffmpeg is missing on the server",
    "Datei lässt sich nicht abspielen": "The file cannot be played",
    "Bild ist zu groß (höchstens 30 MB)": "Picture is too large (30 MB at most)",
    "Bitte ein Bild wählen (png, jpg, webp …)": "Please choose a picture (png, jpg, webp …)",
    "Zu viele offene Tabs": "Too many open tabs",
    "Tab gibt es nicht mehr": "The tab no longer exists",
    "Nur http- und https-Adressen": "Only http and https addresses",
    "Chromium fehlt auf dem Server": "Chromium is missing on the server",
    "Falsches Passwort": "Wrong password",
    "Anmeldung fehlgeschlagen": "Authentication failed",
    "Keine Berechtigung": "Permission denied",
    "Ungültiger Name": "Invalid name",
    "Datei existiert bereits": "File already exists",
    "Ziel existiert bereits": "Target already exists",
    "Ungültiger Alias-Name: ": "Invalid alias name: ",
    "Alias ohne Befehl: ": "Alias without command: ",
    "Alias-Befehl muss einzeilig sein: ": "Alias command must be a single line: ",
    "Beendet": "Finished",
    "Abgebrochen": "Stopped",
    "Ordner existiert bereits": "Folder already exists",
    "Ein Ordner kann nicht in sich selbst verschoben werden": "A folder cannot be moved into itself",
    "Datei zu groß für den Editor (max. 2 MB)": "File too large for the editor (max. 2 MB)",
    "Kein Wörterbuch für die Rechtschreibprüfung gefunden (hunspell/aspell installieren)": "No spell-check dictionary found (install hunspell/aspell)",
    "Ungültiges Wort": "Invalid word",
    "Unbekanntes Wörterbuch": "Unknown dictionary",
    "Für rclone-Speicher nicht verfügbar": "Not available for rclone storage",
    "Passwort fehlt": "Password missing",
    "Notiz nicht gefunden": "Note not found",
    "python3-cryptography fehlt": "python3-cryptography missing",
    "Binärdatei – kann nicht bearbeitet werden": "Binary file – cannot be edited",
    "Nichts ausgewählt": "Nothing selected",
    "Unbekannte Aktion": "Unknown action",
    "Fremder Ursprung": "Foreign origin",
    "Schlüssel konnte nicht übertragen werden": "Key could not be installed",
    "Ersteinrichtung ist bereits erfolgt": "Initial setup has already been done",
    "Bitte ein Passwort angeben": "Please enter a password",
    "Proxmox ist nicht eingerichtet": "Proxmox is not configured",
    "Proxmox: Anmeldung fehlgeschlagen": "Proxmox: login failed",
    "Ungültige Proxmox-Aktion": "Invalid Proxmox action",
    "Kein unterstütztes Archiv": "Not a supported archive",
    "Archiv konnte nicht gelesen werden": "Archive could not be read",
    "Ziel liegt im Quellordner": "Target is inside the source folder",
    "existiert bereits – übersprungen": "already exists – skipped",
    "wegen Fehlern nicht gelöscht": "not deleted because of errors",
    "Sonderdatei übersprungen": "special file skipped",
    "/ wird nicht gelöscht": "/ will not be deleted",
    "Fehler": "errors",
    "Kopieren": "Copy", "Verschieben": "Move", "Löschen": "Delete",
    "Entpacken": "Extract", "Packen": "Pack",
    "Datei zu groß für die Vorschau": "File too large for preview",
    "Archiv existiert bereits": "Archive already exists",
    "Ungültiges Format": "Invalid format",
    "sftp-server nicht gefunden": "sftp-server not found",
    "SFTP konnte nicht gestartet werden": "SFTP could not be started",
    "Drop Save ist nicht eingerichtet (Config → Drop Save)": "Drop Save is not configured (Config → Drop Save)",
    "Bitte einen vollständigen Pfad angeben (/… oder ~/…)": "Please enter a full path (/… or ~/…)",
    "Zwischenordner konnte nicht angelegt werden": "Temporary folder could not be created",
    "Ungültiger Zwischenordner": "Invalid temporary folder",
    "übersprungen": "skipped",
    "Für rclone-Speicher nicht möglich": "Not possible for rclone storage",
    "rclone ist nicht eingerichtet (Config → rclone)": "rclone is not configured (Config → rclone)",
    "rclone wurde auf dem Rechner nicht gefunden": "rclone was not found on the host",
    "rclone-Speicher kennen keine Symlinks": "rclone storage has no symlinks",
    "Bitte den Rechner mit rclone wählen": "Please choose the host with rclone",
    "Speicherplatz wird von diesem Speicher nicht gemeldet": "This storage does not report its free space",
    "rclone: Speicherplatz nicht ermittelbar": "rclone: free space unknown",
    "Ordner aus rclone-Speichern bitte erst auf einen Rechner kopieren und dort herunterladen":
        "Please copy folders from rclone storage to a host first and download them there",
    "Kein Proxmox-Speicher für Backups gefunden": "No Proxmox storage for backups found",
    "Ungültiger Backup-Speicher": "Invalid backup storage",
    "Für diese Maschine läuft schon ein Backup": "A backup of this machine is already running",
    "rclone-Speicher haben keine Systeminfo": "rclone storage has no system information",
    "Systeminfo konnte nicht gelesen werden": "Could not read the system information",
    "Skript zu lang (höchstens 64 KB)": "Script too long (64 KB at most)",
    "Skriptfeld ist leer": "The script field is empty",
    "Verbindung abgebrochen": "Connection lost",
    "Auftrag nicht mehr vorhanden": "Job no longer available",
    "Netzwerkdaten konnten nicht gelesen werden": "Could not read the network data",
    "Drucker": "Printer",
}
EN_PREFIX = [
    ("Docker antwortet nicht: ", "Docker does not respond: "), ("Home Assistant nicht erreichbar: ", "Home Assistant not reachable: "),
    ("Nicht gefunden: ", "Not found: "), ("Verbindungsfehler: ", "Connection error: "),
    ("SFTP-Fehler: ", "SFTP error: "), ("Feld '", "Field '"),
    ("Auf dem Rechner fehlt ", "Missing on the host: "),
    ("Proxmox nicht erreichbar: ", "Proxmox not reachable: "),
    ("Zwischenablage konnte nicht gesetzt werden: ", "Could not set the clipboard: "),
    ("Verschlüsseln fehlgeschlagen: ", "Encryption failed: "),
    ("Rechtschreibprüfung fehlgeschlagen: ", "Spell check failed: "),
    ("SFTP gestört", "SFTP disturbed: the host probably prints text in ~/.bashrc or similar. "
                     "Only allow output there for interactive shells ([[ $- == *i* ]]).#"),
]


def lang():
    """Eingestellte Sprache der Oberfläche ("de" oder "en")."""
    return load_cfg().get("lang") or "de"


def tr(s):
    """Meldung in die eingestellte Sprache übersetzen (Schlüssel = deutscher Text)."""
    if not isinstance(s, str) or lang() != "en":
        return s
    if s in EN:
        return EN[s]
    for de, en in EN_PREFIX:
        if s.startswith(de):
            if en.endswith("#"):
                return en[:-1]
            rest = s[len(de):].replace("' fehlt", "' missing").replace(" – bitte installieren", " – please install")
            return en + rest
    return s


# ---------------------------------------------------------------- SSH-Verbindungen
def _load_pkey(text):
    """Privaten Schlüssel aus Text laden (Ed25519, ECDSA oder RSA, ohne Passphrase)."""
    import io
    for cls in (paramiko.Ed25519Key, paramiko.ECDSAKey, paramiko.RSAKey):
        try:
            return cls.from_private_key(io.StringIO(text))
        except Exception:
            continue
    raise ValueError("Privater Schlüssel konnte nicht gelesen werden (ohne Passphrase, OpenSSH/PEM)")


class Conn:
    """Eine SSH-Verbindung zu einem Rechner (wird wiederverwendet, bei Abbruch neu aufgebaut).

    Liefert SFTP-Clients (sftp()), führt Befehle aus (run()) und öffnet Kanäle für Terminal/Streams."""
    def __init__(self, h):
        """Verbindung vorbereiten (noch kein Aufbau)."""
        self.h = h
        self.lock = threading.Lock()
        self.transport = None
        self.sftp_mode = "std"

    def _connect(self, password_override=None):
        """SSH-Verbindung aufbauen und anmelden (Passwort, App-Schlüssel oder eigener Schlüssel)."""
        h = self.h
        sock_client = paramiko.SSHClient()
        if os.path.exists(KNOWN_HOSTS):
            sock_client.load_host_keys(KNOWN_HOSTS)
        sock_client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        kw = dict(hostname=h["host"], port=int(h.get("port") or 22), username=h["user"],
                  timeout=10, banner_timeout=15, auth_timeout=15,
                  allow_agent=False, look_for_keys=False)
        auth = h.get("auth", "password")
        if password_override is not None:
            kw["password"] = password_override
        elif auth == "password":
            kw["password"] = dec(h.get("password"))
        elif auth == "appkey":
            ensure_app_key()
            kw["key_filename"] = APP_KEY
        elif auth == "key":
            kw["pkey"] = _load_pkey(dec(h.get("key")))
        sock_client.connect(**kw)
        sock_client.save_host_keys(KNOWN_HOSTS)
        t = sock_client.get_transport()
        t.set_keepalive(30)
        t._sfc_client = sock_client  # Referenz halten
        return t

    def transport_(self):
        """Aktiven SSH-Transport liefern, bei Bedarf (neu) verbinden."""
        with self.lock:
            if self.transport is None or not self.transport.is_active():
                self.transport = self._connect()
            return self.transport

    def _sftp_std(self):
        """Normaler Weg: SFTP-Subsystem des SSH-Servers öffnen."""
        try:
            return self.transport_().open_sftp_client()
        except (paramiko.SSHException, EOFError, OSError):
            with self.lock:
                self.transport = None
            return self.transport_().open_sftp_client()

    def _sftp_exec(self):
        """SFTP-Server selbst starten – Ausgaben von ~/.bashrc o. ä. werden übersprungen."""
        ch = self.open_channel()
        ch.settimeout(15)
        ch.exec_command(wrap(
            "for p in /usr/lib/openssh/sftp-server /usr/libexec/openssh/sftp-server /usr/lib/ssh/sftp-server "
            "/usr/libexec/sftp-server /usr/lib/sftp-server /usr/sbin/sftp-server; do "
            "[ -x \"$p\" ] && exec \"$p\"; done; echo 'sftp-server nicht gefunden' >&2; exit 127"))
        buf = b""
        while MARK not in buf:
            b = ch.recv(4096)
            if not b:
                err = ch.recv_stderr(4096).decode("utf-8", "replace").strip()
                ch.close()
                raise paramiko.SSHException(err or "SFTP konnte nicht gestartet werden")
            buf += b
        ch.settimeout(None)
        return paramiko.SFTPClient(ch)

    def sftp(self):
        """SFTP-Client liefern; fällt bei gestörtem Subsystem automatisch auf _sftp_exec() zurück."""
        if self.sftp_mode == "exec":
            return self._sftp_exec()
        try:
            return self._sftp_std()
        except paramiko.AuthenticationException:
            raise
        except Exception as ex:
            # Typisch: "Garbage packet received" – die Login-Shell schreibt Text in den SFTP-Strom
            try:
                c = self._sftp_exec()
            except Exception:
                raise ex
            self.sftp_mode = "exec"
            app.logger.warning("%s: SFTP-Standardweg gestört (%s) – nutze Ausweichweg", self.h["name"], ex)
            return c

    def run(self, cmd, timeout=None, chan_cb=None, line_cb=None):
        """Befehl ausführen -> (exitcode, stdout, stderr). line_cb bekommt jede fertige Ausgabezeile sofort."""
        ch = self.open_channel()
        if timeout:
            ch.settimeout(timeout)
        if chan_cb:
            chan_cb(ch)
        ch.exec_command(wrap(cmd))
        out, err = bytearray(), bytearray()
        seen = 0
        while True:
            if ch.recv_ready():
                out += ch.recv(65536)
                while line_cb and (n := out.find(b"\n", seen)) >= 0:
                    line_cb(out[seen:n].decode("utf-8", "replace"))
                    seen = n + 1
            if ch.recv_stderr_ready():
                err += ch.recv_stderr(65536)
            if ch.exit_status_ready() and not ch.recv_ready() and not ch.recv_stderr_ready():
                break
            if ch.closed and not ch.recv_ready():
                break
            time.sleep(0.01)
        code = ch.recv_exit_status() if ch.exit_status_ready() else -1
        ch.close()
        i = out.find(MARK)
        if i >= 0:
            out = out[i + len(MARK):]
        return code, out.decode("utf-8", "replace"), err.decode("utf-8", "replace")

    def open_channel(self):
        """Neuen Kanal öffnen; bei vollem Sitzungslimit (sshd MaxSessions) kurz warten."""
        for i in range(40):
            try:
                return self.transport_().open_session()
            except paramiko.ChannelException:
                if i == 39:
                    raise
                time.sleep(0.5)
            except paramiko.SSHException as ex:
                if "Unable to open channel" not in str(ex) or i == 39:
                    raise
                time.sleep(0.5)

    def close(self):
        """Verbindung schließen."""
        with self.lock:
            if self.transport:
                try:
                    self.transport.close()
                except Exception:
                    pass
            self.transport = None


MARK = b"\n@@SFC-START@@\n"


def wrap(cmd):
    """Ausgaben aus ~/.bashrc o. ä. vor dem eigentlichen Befehl abtrennen."""
    return "printf '\\n@@SFC-START@@\\n'; " + cmd


_conns = {}
_conns_lock = threading.Lock()


def conn(hid):
    """Gemeinsame Conn für einen Rechner holen (neu, wenn sich die Einstellungen geändert haben).
    Für "rc:<name>" kommt eine RcConn (rclone-Speicher, Befehle laufen auf dem rclone-Rechner)."""
    if is_rc(hid):
        name = hid[len(RC_PREFIX):]
        if not RC_NAME.match(name):
            abort(404, "Host nicht gefunden")
        return RcConn(name, rc_ready())
    h = find_host(hid)
    with _conns_lock:
        c = _conns.get(hid)
        if c is None or c.h != h:
            if c:
                c.close()
            c = _conns[hid] = Conn(h)
        return c


def drop_conn(hid):
    """Verbindung eines Rechners verwerfen (z. B. nach Änderung der Zugangsdaten)."""
    with _conns_lock:
        c = _conns.pop(hid, None)
    if c:
        c.close()


def resolve(sftp, path):
    """Pfad auf dem Rechner auflösen: leer/~ = persönlicher Ordner, ~/x relativ dazu."""
    if not path or path == "~":
        return sftp.normalize(".")
    if path.startswith("~/"):
        return posixpath.join(sftp.normalize("."), path[2:])
    return posixpath.normpath(path) if path.startswith("/") else sftp.normalize(path)


def perm_string(mode):
    """Modus als Text, z. B. "rwxr-xr-x"."""
    return stat.filemode(mode)[1:]


def entry_info(sftp, dirpath, a):
    """Ein Verzeichniseintrag als dict für die Dateiliste (Typ, Größe, Rechte, Linkziel …)."""
    mode = a.st_mode or 0
    typ = "file"
    target_dir = False
    link = None
    if stat.S_ISDIR(mode):
        typ = "dir"
    elif stat.S_ISLNK(mode):
        typ = "link"
        try:
            link = sftp.readlink(posixpath.join(dirpath, a.filename))
            st = sftp.stat(posixpath.join(dirpath, a.filename))
            target_dir = stat.S_ISDIR(st.st_mode)
        except Exception:
            pass
    elif not stat.S_ISREG(mode):
        typ = "special"
    return {
        "name": a.filename, "type": typ, "dir": typ == "dir" or target_dir,
        "size": a.st_size or 0, "perms": perm_string(mode), "mode": stat.S_IMODE(mode),
        "mtime": a.st_mtime or 0, "uid": a.st_uid, "gid": a.st_gid, "link": link,
    }


# ---------------------------------------------------------------- rclone-Speicher
# rclone ist auf EINEM der SSH-Rechner installiert (Config → rclone). Jede Verbindung aus dessen
# rclone.conf erscheint als Pseudo-Rechner "rc:<name>". Alle rclone-Befehle laufen per SSH auf
# diesem Rechner. RcFS bildet die von den Dateifunktionen benutzten SFTP-Methoden nach
# (listdir_attr, stat, open …), dadurch funktionieren Liste, Editor, Hoch-/Herunterladen und
# Kopieren von/zu anderen Rechnern ohne Sonderwege.
RC_PREFIX = "rc:"
RC_NAME = re.compile(r"^[\w][\w.\- +@]{0,99}$")
RC_NA = "Für rclone-Speicher nicht möglich"
_RC_TS = re.compile(r"^\d{4}/\d\d/\d\d \d\d:\d\d:\d\d(\.\d+)?\s+")


def is_rc(hid):
    """Ist die ID ein rclone-Speicher ("rc:<name>")?"""
    return isinstance(hid, str) and hid.startswith(RC_PREFIX)


def rc_settings(cfg=None):
    """rclone-Einstellungen aus der Config: {host, home, bin}."""
    return (cfg or load_cfg()).get("rclone") or {}


def rc_conf_path(s):
    """Pfad der rclone.conf: <home>/.config/rclone/rclone.conf (oder direkt angegebene .conf)."""
    home = (s.get("home") or "").strip()
    if home.endswith(".conf"):
        return home
    return (home.rstrip("/") or "") + "/.config/rclone/rclone.conf"


def rc_ready(s=None):
    """Einstellungen liefern oder HTTP 400, wenn rclone nicht eingerichtet ist."""
    s = s or rc_settings()
    if not s.get("host") or not s.get("home"):
        abort(400, "rclone ist nicht eingerichtet (Config → rclone)")
    return s


def rc_base_cmd(s):
    """rclone-Aufruf mit Konfigurationsdatei (ohne Unterbefehl)."""
    q = shlex.quote
    return f"{q(s.get('bin') or 'rclone')} --config {q(rc_conf_path(s))}"


def rc_errmsg(err):
    """Aussagekräftige Zeile aus der rclone-Fehlerausgabe (ohne Zeitstempel/Stufe)."""
    lines = []
    for ln in err.splitlines():
        ln = _RC_TS.sub("", ln.strip())
        ln = re.sub(r"^(ERROR|CRITICAL|NOTICE|INFO)\s*:\s*", "", ln)
        if ln:
            lines.append(ln)
    if not lines:
        return ""
    msg = lines[-1]
    return msg if msg.lower().startswith("rclone") else "rclone: " + msg


def rc_raise(code, err, path=""):
    """rclone-Fehler als Exception (nicht gefunden → FileNotFoundError)."""
    msg = rc_errmsg(err) or f"rclone: Code {code}"
    low = msg.lower()
    if code == 127 or "not found" in low and ("command" in low or "rclone: rclone" in low):
        raise RuntimeError(tr("rclone wurde auf dem Rechner nicht gefunden"))
    if code in (3, 4) or "not found" in low or "doesn't exist" in low:
        ex = FileNotFoundError(msg)
        ex.filename = path
        raise ex
    raise OSError(msg)


def _rc_time(s):
    """ISO-Zeit von rclone (2026-12-02T10:11:12.123456789+01:00) → Unix-Zeit."""
    if not s:
        return 0
    from datetime import datetime
    m = re.match(r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?(Z|[+-]\d\d:\d\d)?", s)
    if not m:
        return 0
    try:
        return int(datetime.fromisoformat(m.group(1) + (m.group(3) or "Z").replace("Z", "+00:00")).timestamp())
    except ValueError:
        return 0


def _rc_attr(d, name=None):
    """lsjson-Eintrag → SFTPAttributes (Ordner 755, Dateien 644)."""
    a = paramiko.SFTPAttributes()
    a.filename = name or d.get("Name") or posixpath.basename(d.get("Path", ""))
    a.st_mode = (stat.S_IFDIR | 0o755) if d.get("IsDir") else (stat.S_IFREG | 0o644)
    sz = d.get("Size") or 0
    a.st_size = sz if sz > 0 else 0
    a.st_mtime = a.st_atime = _rc_time(d.get("ModTime"))
    a.st_uid = a.st_gid = None
    return a


class RcConn:
    """Ein rclone-Speicher. Befehle laufen über die SSH-Verbindung des rclone-Rechners."""
    def __init__(self, remote, s):
        self.remote = remote
        self.s = s
        self.hid = s["host"]
        self.h = {"id": RC_PREFIX + remote, "name": remote, "rclone": True}
        self.own = None       # eigene SSH-Verbindung (SYNC), sonst die gemeinsame

    @property
    def base(self):
        """SSH-Verbindung des rclone-Rechners."""
        return self.own or conn(self.hid)

    def path(self, path):
        """Pfad in der Oberfläche (/a/b) → "remote:a/b" (ungequotet)."""
        p = posixpath.normpath("/" + (path or "").lstrip("/")).lstrip("/")
        return f"{self.remote}:{p}"

    def spec(self, path):
        """Wie path(), aber für die Shell gequotet."""
        return shlex.quote(self.path(path))

    def cmd(self, args):
        """Vollständiger rclone-Befehl."""
        return rc_base_cmd(self.s) + " " + args

    def rc(self, args, timeout=120, chan_cb=None, path=""):
        """rclone-Befehl ausführen, Ausgabe liefern; Fehler → Exception."""
        code, out, err = self.base.run(self.cmd(args), timeout=timeout, chan_cb=chan_cb)
        if code != 0:
            rc_raise(code, err, path)
        return out

    def sftp(self):
        """SFTP-ähnliches Objekt für diesen Speicher."""
        return RcFS(self)

    def run(self, *a, **k):
        """Shell-Befehle (tar, 7z, chmod …) gibt es auf rclone-Speichern nicht."""
        raise RuntimeError(tr(RC_NA))

    def open_channel(self):
        """Kein Terminal auf rclone-Speichern."""
        raise RuntimeError(tr(RC_NA))

    def close(self):
        """Nichts zu tun – die SSH-Verbindung gehört dem rclone-Rechner."""
        pass


class RcFS:
    """SFTP-Nachbau auf rclone-Basis (mit kleinem Verzeichnis-Zwischenspeicher je Anfrage/Auftrag)."""
    def __init__(self, rc):
        self.rc = rc
        self.cache = {}   # Ordnerpfad -> {name: SFTPAttributes}

    def normalize(self, p):
        """Pfad normalisieren; "", ".", "~" = Wurzel des Speichers."""
        if not p or p in (".", "~"):
            return "/"
        if p.startswith("~/"):
            p = p[1:]
        return posixpath.normpath("/" + p.lstrip("/"))

    def _put(self, path, a):
        """Eintrag im Zwischenspeicher des Elternordners ergänzen."""
        parent, name = posixpath.split(path)
        if parent in self.cache:
            a.filename = name
            self.cache[parent][name] = a

    def _drop(self, path):
        """Pfad (und alles darunter) aus dem Zwischenspeicher nehmen."""
        parent, name = posixpath.split(path)
        if parent in self.cache:
            self.cache[parent].pop(name, None)
        for k in [k for k in self.cache if k == path or k.startswith(path.rstrip("/") + "/")]:
            del self.cache[k]

    def listdir_attr(self, path):
        """Ordnerinhalt (rclone lsjson)."""
        path = self.normalize(path)
        if path not in self.cache:
            out = self.rc.rc("lsjson --no-mimetype " + self.rc.spec(path), timeout=300, path=path)
            d = {}
            for x in json.loads(out.strip() or "[]"):
                a = _rc_attr(x)
                d[a.filename] = a
            self.cache[path] = d
        return list(self.cache[path].values())

    def listdir(self, path):
        """Nur die Namen."""
        return [a.filename for a in self.listdir_attr(path)]

    def stat(self, path):
        """Infos zu einem Pfad (aus dem Zwischenspeicher oder rclone lsjson --stat)."""
        path = self.normalize(path)
        if path == "/":
            return _rc_attr({"IsDir": True}, "/")
        parent, name = posixpath.split(path)
        if parent in self.cache:
            a = self.cache[parent].get(name)
            if a is None:
                raise FileNotFoundError(2, "Nicht gefunden", path)
            return a
        out = self.rc.rc("lsjson --stat --no-mimetype " + self.rc.spec(path), path=path)
        d = json.loads(out.strip() or "null")
        if not d:
            raise FileNotFoundError(2, "Nicht gefunden", path)
        return _rc_attr(d, name)

    lstat = stat

    def readlink(self, path):
        raise OSError(tr("rclone-Speicher kennen keine Symlinks"))

    def symlink(self, target, path):
        raise OSError(tr("rclone-Speicher kennen keine Symlinks"))

    def chmod(self, path, mode):
        """Rechte gibt es nicht – still ignorieren (beim Kopieren)."""
        pass

    def utime(self, path, times):
        """Zeitstempel werden von rclone selbst gesetzt."""
        pass

    def mkdir(self, path, mode=0o777):
        path = self.normalize(path)
        self.rc.rc("mkdir " + self.rc.spec(path), path=path)
        self._put(path, _rc_attr({"IsDir": True}))
        self.cache.setdefault(path, {})

    def remove(self, path):
        path = self.normalize(path)
        self.rc.rc("deletefile " + self.rc.spec(path), path=path)
        self._drop(path)

    def rmdir(self, path):
        path = self.normalize(path)
        self.rc.rc("rmdir " + self.rc.spec(path), path=path)
        self._drop(path)

    def purge(self, path, chan_cb=None):
        """Ordner samt Inhalt löschen."""
        path = self.normalize(path)
        if path == "/":
            raise OSError(tr("/ wird nicht gelöscht"))
        self.rc.rc("purge " + self.rc.spec(path), timeout=None, chan_cb=chan_cb, path=path)
        self._drop(path)

    def posix_rename(self, src, dst):
        """Umbenennen/Verschieben innerhalb des Speichers (rclone moveto)."""
        src, dst = self.normalize(src), self.normalize(dst)
        self.rc.rc(f"moveto {self.rc.spec(src)} {self.rc.spec(dst)}", timeout=None, path=src)
        self.cache.clear()

    rename = posix_rename

    def open(self, path, mode="rb"):
        path = self.normalize(path)
        return RcWriter(self, path) if ("w" in mode or "a" in mode) else RcReader(self, path)

    def tree_size(self, path, j=None):
        """Gesamtgröße (eine rclone-Abfrage für den ganzen Baum; füllt den Zwischenspeicher)."""
        path = self.normalize(path)
        a = self.stat(path)
        if not stat.S_ISDIR(a.st_mode):
            return a.st_size
        out = self.rc.rc("lsjson -R --no-mimetype " + self.rc.spec(path), timeout=None, path=path)
        self.cache.setdefault(path, {})
        total = 0
        for x in json.loads(out.strip() or "[]"):
            full = posixpath.join(path, x.get("Path", ""))
            e = _rc_attr(x, posixpath.basename(full))
            self.cache.setdefault(posixpath.dirname(full), {})[e.filename] = e
            if x.get("IsDir"):
                self.cache.setdefault(full, {})
            else:
                total += e.st_size
        return total

    def close(self):
        pass


def _drain_stderr(ch):
    """Restliche Fehlerausgabe eines Kanals lesen."""
    err = b""
    while True:
        b = ch.recv_stderr(65536)
        if not b:
            break
        err += b
    return err.decode("utf-8", "replace")


class RcReader:
    """Datei lesen über "rclone cat" (Datenstrom aus einem SSH-Kanal); opts z. B. "--offset 100 --count 50"."""
    def __init__(self, fs, path, opts=""):
        self.path = path
        self.ch = fs.rc.base.open_channel()
        self.ch.exec_command(wrap(fs.rc.cmd(f"cat {opts} " + fs.rc.spec(path))))
        self.buf = b""
        self.started = False
        self.eof = False

    def _fill(self):
        b = self.ch.recv(CHUNK)
        if not b:
            self.eof = True
            code = self.ch.recv_exit_status()
            if code != 0:
                rc_raise(code, _drain_stderr(self.ch), self.path)
            if not self.started:
                self.buf = b""
            return
        self.buf += b
        if not self.started:
            i = self.buf.find(MARK)
            if i >= 0:
                self.buf = self.buf[i + len(MARK):]
                self.started = True

    def read(self, n=-1):
        while not self.eof and (not self.started or n is None or n < 0 or len(self.buf) < n):
            self._fill()
        if n is None or n < 0:
            out, self.buf = self.buf, b""
        else:
            out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def prefetch(self, *a, **k):
        pass

    def close(self):
        self.ch.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


class RcWriter:
    """Datei schreiben über "rclone rcat" (Daten gehen in die Standardeingabe)."""
    def __init__(self, fs, path):
        self.fs = fs
        self.path = path
        self.n = 0
        self.ch = fs.rc.base.open_channel()
        self.ch.exec_command(wrap(fs.rc.cmd("rcat " + fs.rc.spec(path))))

    def set_pipelined(self, *a, **k):
        pass

    def write(self, b):
        if b:
            self.ch.sendall(b)
            self.n += len(b)

    def abort(self):
        """Abbruch: Kanal schließen, ohne die Datei abzuschließen."""
        self.ch.close()

    def close(self):
        if self.ch.closed:
            return
        self.ch.shutdown_write()
        code = self.ch.recv_exit_status()
        err = _drain_stderr(self.ch)
        self.ch.close()
        if code != 0:
            if self.n == 0:
                # leere Datei: manche Speicher mögen rcat ohne Daten nicht → touch
                self.fs.rc.rc("touch " + self.fs.rc.spec(self.path), path=self.path)
            else:
                rc_raise(code, err, self.path)
        a = _rc_attr({"Size": self.n})
        a.st_mtime = a.st_atime = int(time.time())
        self.fs._put(self.path, a)

    def __enter__(self):
        return self

    def __exit__(self, et, ev, tb):
        if et is not None:
            self.abort()
        else:
            self.close()


def rc_spec_for(s, hid, path):
    """Quelle/Ziel für die rclone-Kommandozeile: rclone-Speicher oder lokaler Pfad des rclone-Rechners."""
    if is_rc(hid):
        return RcConn(hid[len(RC_PREFIX):], s).spec(path)
    return shlex.quote(path)


_RC_UNITS = {"": 1, "B": 1, "K": 1024, "M": 1024 ** 2, "G": 1024 ** 3, "T": 1024 ** 4, "P": 1024 ** 5, "E": 1024 ** 6}
_RC_STATS = re.compile(r"([\d.]+)\s*([KMGTPE]?)i?B\s*/\s*([\d.]+)\s*([KMGTPE]?)i?B,\s*(\d+)%")
_RC_COPIED = re.compile(r"INFO\s*:\s*(.+?):\s*(Copied|Moved)")


_RC_LINK = re.compile(r"NOTICE\s*:\s*(.+?): Can't follow symlink")


def rc_progress_run(j, s, args):
    """rclone-Befehl auf dem rclone-Rechner mit Fortschrittsanzeige (--stats) und Abbruch ausführen."""
    c = conn(s["host"])
    ch = c.open_channel()
    ch.exec_command(wrap(rc_base_cmd(s) + " -v --stats 1s --stats-one-line --stats-log-level NOTICE " + args))
    base_done, base_total = j["done"], j["total"]
    tail = []
    buf = b""
    try:
        while True:
            if j["cancel"]:
                raise Cancelled()
            got = False
            if ch.recv_stderr_ready():
                b = ch.recv_stderr(65536)
                got = True
                buf += b
                *lines, buf = buf.split(b"\n")
                for ln in lines:
                    ln = ln.decode("utf-8", "replace")
                    m = _RC_STATS.search(ln)
                    if m:
                        done = float(m.group(1)) * _RC_UNITS[m.group(2)]
                        tot = float(m.group(3)) * _RC_UNITS[m.group(4)]
                        j["indeterminate"] = False
                        j["done"] = base_done + int(done)
                        j["total"] = max(j["total"], base_total + int(tot))
                        continue
                    m = _RC_LINK.search(ln)
                    if m:       # rclone lässt Links sonst stillschweigend aus
                        j["errors"].append(f"{m.group(1)}: {tr('Symlink übersprungen – rclone-Speicher kennen keine Links. Bitte „Inhalt statt Link“ wählen')}")
                        continue
                    m = _RC_COPIED.search(ln)
                    if m:
                        j["current"] = m.group(1)
                        continue
                    if ln.strip():
                        tail = (tail + [ln])[-20:]
            if ch.recv_ready():
                ch.recv(65536)
                got = True
            if not got and ch.exit_status_ready() and not ch.recv_stderr_ready() and not ch.recv_ready():
                break
            if not got:
                time.sleep(0.05)
        code = ch.recv_exit_status()
    finally:
        ch.close()
    if code != 0:
        errs = [x for x in tail if "ERROR" in x or "Failed" in x or "CRITICAL" in x] or tail
        raise RuntimeError(rc_errmsg("\n".join(errs[-1:])) or f"rclone: Code {code}")


def rc_delete(j, hid, fs, path):
    """Datei/Ordner löschen – auf rclone-Speichern (purge/deletefile) oder per rm -rf."""
    if is_rc(hid):
        a = fs.lstat(path)
        if stat.S_ISDIR(a.st_mode):
            fs.purge(path)
        else:
            fs.remove(path)
    else:
        run_cmd_checked(j, conn(hid), f"command rm -rf -- {shlex.quote(path)}")


def job_transfer_rc(j, op, src_hid, items, dst_hid, dst_dir, conflict, s, follow=False):
    """Kopieren/Verschieben, bei dem rclone selbst arbeitet: zwischen rclone-Speichern oder
    zwischen einem rclone-Speicher und dem rclone-Rechner (kein Umweg über diesen Server)."""
    sfs = conn(src_hid).sftp()
    dfs = sfs if src_hid == dst_hid else conn(dst_hid).sftp()
    try:
        dst_dir = resolve(dfs, dst_dir)
        j["dst_dir"] = dst_dir
        j["indeterminate"] = True
        for p in items:
            check_cancel(j)
            name = posixpath.basename(p.rstrip("/"))
            dst = posixpath.join(dst_dir, name)
            j["current"] = p
            if src_hid == dst_hid and (dst == p or dst.startswith(p.rstrip("/") + "/")):
                if dst == p and op == "copy":
                    dst = posixpath.join(dst_dir, unique_name(dfs, dst_dir, name))
                else:
                    j["errors"].append(f"{p}: {tr('Ziel liegt im Quellordner')}")
                    continue
            ex = exists(dfs, dst)
            if ex and conflict == "skip":
                j["errors"].append(f"{name}: {tr('existiert bereits – übersprungen')}")
                continue
            if ex and conflict == "rename":
                dst = posixpath.join(dst_dir, unique_name(dfs, dst_dir, name))
                ex = False
            try:
                a = sfs.lstat(p)
                if stat.S_ISLNK(a.st_mode) and not follow:
                    raise RuntimeError(tr("Symlink übersprungen – rclone-Speicher kennen keine Links. Bitte „Inhalt statt Link“ wählen"))
                isdir = stat.S_ISDIR((sfs.stat(p) if follow else a).st_mode)
                opt, before = "--copy-links " if follow else "", len(j["errors"])
                sp, dp = rc_spec_for(s, src_hid, p), rc_spec_for(s, dst_hid, dst)
                # Ordner: copy/move (Inhalt von Quelle → Zielordner, leere Ordner mit); Dateien: copyto/moveto
                if op == "move" and src_hid == dst_hid:
                    # gleicher Speicher: serverseitig verschieben
                    if isdir:
                        rc_progress_run(j, s, f"move --create-empty-src-dirs --delete-empty-src-dirs {sp} {dp}")
                        try:
                            sfs.rmdir(p)
                        except Exception:
                            pass
                    else:
                        rc_progress_run(j, s, f"moveto {sp} {dp}")
                else:
                    rc_progress_run(j, s, f"copy {opt}--create-empty-src-dirs {sp} {dp}" if isdir else f"copyto {opt}{sp} {dp}")
                    if op == "move" and len(j["errors"]) > before:
                        j["errors"].append(f"{p}: {tr('wegen Fehlern nicht gelöscht')}")
                    elif op == "move":
                        rc_delete(j, src_hid, sfs, p)
                j["files"] += 1
            except Cancelled:
                raise
            except Exception as ex2:
                j["errors"].append(f"{p}: {ex2}")
    finally:
        sfs.close()
        if dfs is not sfs:
            dfs.close()


# ---------------------------------------------------------------- Aufträge (Kopieren/Verschieben/Löschen)
class Cancelled(Exception):
    """Wird ausgelöst, wenn der Benutzer einen Auftrag abbricht."""
    pass


class Stalled(Cancelled):
    """Der Wächter hat den Auftrag beendet, weil sich zu lange nichts bewegt hat."""
    pass


STALL_SFTP = int(os.environ.get("SFC_STALL", "90"))     # Sekunden ohne Fortschritt: Übertragung zwischen Rechnern
STALL_CP = STALL_SFTP * 4                               # Kopierbefehl auf demselben Rechner (große Blöcke, Netzlaufwerke)


_jobs = {}
_jobs_lock = threading.Lock()


def new_job(op, label):
    """Neuen Hintergrund-Auftrag (Kopieren, Löschen, Packen …) anlegen und registrieren."""
    j = {"id": uuid.uuid4().hex[:12], "op": op, "label": label, "state": "running",
         "total": 0, "done": 0, "files": 0, "current": "", "error": None, "errors": [],
         "started": time.time(), "finished": None, "cancel": False, "indeterminate": False,
         "dst_host": None, "dst_dir": None, "src_host": None, "src_dir": None}
    with _jobs_lock:
        _jobs[j["id"]] = j
    return j


def job_public(j):
    """Auftrag für den Browser (ohne Abbruch-Flag und interne Felder mit „_“)."""
    return {k: v for k, v in j.items() if k != "cancel" and k[0] != "_"}


def check_cancel(j):
    """Abbruch prüfen – in Schleifen regelmäßig aufrufen (zählt zugleich als Lebenszeichen für watch_job)."""
    if j.get("_stalled"):
        raise Stalled()
    if j["cancel"]:
        raise Cancelled()
    j["_beat"] = time.time()


def watch_job(j):
    """Wächter für Kopieraufträge: Meldet sich nichts mehr (Verbindung weg, Netzlaufwerk hängt), wird der Auftrag mit
    einer Fehlermeldung beendet, statt endlos zu „laufen“. j["_stall"] = erlaubte Sekunden ohne Lebenszeichen."""
    while j["state"] == "running":
        time.sleep(1)
        if time.time() - j["_beat"] < j["_stall"] or j["state"] != "running":
            continue
        j["_stalled"] = True
        msg = tr("Keine Antwort seit {n} Sekunden – Auftrag beendet").replace("{n}", str(j["_stall"]))
        j["errors"].append((j["current"] + ": " if j["current"] else "") + msg)
        j.update(state="error", error=msg, finished=time.time(), current="")
        for c in j.get("_close", []):       # weckt den wartenden Thread
            threading.Thread(target=_close_quiet, args=(c,), daemon=True).start()
        return


def _close_quiet(c):
    try:
        c.close()
    except Exception:
        pass


def link_error(ex):
    """Fehler beim Anlegen eines Symlinks verständlich machen."""
    if isinstance(ex, PermissionError) or "rclone" in str(ex):
        return str(ex)
    return f"{tr('Symlink lässt sich am Ziel nicht anlegen – das Dateisystem dort kennt vermutlich keine Links (FAT, exFAT, SMB). Bitte „Inhalt statt Link“ wählen')} ({ex})"


def err_text(ex):
    """Fehlertext für die Auftragsliste (SFTP meldet oft nur „Failure“)."""
    if isinstance(ex, FileNotFoundError):
        return tr("Nicht gefunden")
    if isinstance(ex, PermissionError):
        return tr("Keine Berechtigung")
    if str(ex) in ("Failure", ""):
        return tr("Der Rechner meldet einen Fehler (Datenträger voll oder schreibgeschützt?)")
    return str(ex)


def dangling(sftp, path):
    """Zeigt der Symlink ins Leere?"""
    try:
        sftp.stat(path)
        return False
    except FileNotFoundError:
        return True
    except Exception:
        return False


def unique_name(sftp, ddir, name):
    """Freien Namen im Zielordner finden: "datei (Kopie).txt", "datei (Kopie 2).txt" …"""
    base, ext = name, ""
    if "." in name.strip(".") and not name.startswith("."):
        base, ext = name.rsplit(".", 1)
        ext = "." + ext
    n = 1
    while True:
        cand = f"{base} (Kopie){ext}" if n == 1 else f"{base} (Kopie {n}){ext}"
        try:
            sftp.lstat(posixpath.join(ddir, cand))
            n += 1
        except FileNotFoundError:
            return cand


def exists(sftp, path):
    """Gibt es den Pfad (ohne Symlinks zu folgen)?"""
    try:
        sftp.lstat(path)
        return True
    except FileNotFoundError:
        return False


def link_stat(sftp, path, follow):
    """lstat; mit follow die Angaben des Linkziels (zeigt der Link ins Leere: die des Links)."""
    a = sftp.lstat(path)
    if follow and stat.S_ISLNK(a.st_mode):
        try:
            return sftp.stat(path)
        except FileNotFoundError:
            pass
    return a


def enter_dir(sftp, path, follow, seen):
    """Echte Pfade der Ordner, in denen wir stecken – None, wenn ein Link im Kreis führt (nur mit follow nötig)."""
    if not follow:
        return seen
    real = sftp.normalize(path)
    return None if real in seen else seen + (real,)


def tree_size(sftp, path, j, follow=False, seen=()):
    """Gesamtgröße eines Ordners rekursiv (für die Fortschrittsanzeige)."""
    check_cancel(j)
    if isinstance(sftp, RcFS):
        return sftp.tree_size(path, j)
    a = link_stat(sftp, path, follow)
    if stat.S_ISDIR(a.st_mode):
        seen = enter_dir(sftp, path, follow, seen)
        if seen is None:
            return 0
        return sum(tree_size(sftp, posixpath.join(path, e.filename), j, follow, seen) for e in sftp.listdir_attr(path))
    return a.st_size if stat.S_ISREG(a.st_mode) else 0


def stream_copy(j, s_sftp, d_sftp, src, dst, overwrite, follow=False, seen=()):
    """Rekursiv von einem SFTP auf ein anderes kopieren; follow: statt eines Symlinks den Inhalt seines Ziels."""
    check_cancel(j)
    j["current"] = src
    a = link_stat(s_sftp, src, follow)
    m = a.st_mode
    if stat.S_ISLNK(m):
        target = s_sftp.readlink(src)
        if exists(d_sftp, dst):
            if not overwrite:
                return
            d_sftp.remove(dst)
        try:
            d_sftp.symlink(target, dst)
        except OSError as ex:
            raise RuntimeError(link_error(ex)) from ex
        return
    if stat.S_ISDIR(m):
        seen = enter_dir(s_sftp, src, follow, seen)
        if seen is None:
            raise RuntimeError(tr("Link führt im Kreis – übersprungen"))
        try:
            d_sftp.mkdir(dst)
        except OSError:
            if not exists(d_sftp, dst):
                raise
        for e in s_sftp.listdir_attr(src):
            try:
                stream_copy(j, s_sftp, d_sftp, posixpath.join(src, e.filename),
                            posixpath.join(dst, e.filename), overwrite, follow, seen)
            except Cancelled:
                raise
            except Exception as ex:
                j["errors"].append(f"{posixpath.join(src, e.filename)}: {err_text(ex)}")
        try:
            d_sftp.chmod(dst, stat.S_IMODE(m))
            d_sftp.utime(dst, (a.st_atime, a.st_mtime))
        except Exception:
            pass
        return
    if not stat.S_ISREG(m):
        j["errors"].append(f"{src}: {tr('Sonderdatei übersprungen')}")
        return
    if exists(d_sftp, dst):
        if not overwrite:
            j["done"] += a.st_size
            return
        if stat.S_ISLNK(d_sftp.lstat(dst).st_mode):
            d_sftp.remove(dst)              # vorhandenen Link ersetzen, nicht sein Ziel überschreiben
    with s_sftp.open(src, "rb") as fin:
        fin.prefetch(a.st_size)
        with d_sftp.open(dst, "wb") as fout:
            fout.set_pipelined(True)
            while True:
                check_cancel(j)
                buf = fin.read(CHUNK)
                if not buf:
                    break
                fout.write(buf)
                j["done"] += len(buf)
    try:
        d_sftp.chmod(dst, stat.S_IMODE(m))
        d_sftp.utime(dst, (a.st_atime, a.st_mtime))
    except Exception:
        pass
    j["files"] += 1


CP_WATCH = r"""%s &
p=$!
trap 'kill $p 2>/dev/null' HUP PIPE TERM
while kill -0 $p 2>/dev/null; do
  n=; [ -r /proc/$p/io ] && n=$(awk '/^(rchar|wchar|write_bytes):/ {s+=$2} END {if (NR) printf "%%.0f", s}' /proc/$p/io 2>/dev/null)
  echo "io ${n:-$(date +%%s)}" || { kill $p; exit 1; }
  i=0; while [ $i -lt 10 ] && kill -0 $p 2>/dev/null; do sleep 0.2 2>/dev/null || sleep 1; i=$((i+1)); done
done
wait $p"""


def run_copy(j, c, cmd):
    """Kopierbefehl auf dem Rechner ausführen. Er meldet alle 2 s seinen Fortschritt (/proc/<pid>/io), damit watch_job
    ein Hängen erkennt; beim Abbruch wird er dort wirklich beendet."""
    last = [None]

    def progress(line):
        """Lebenszeichen nur, wenn wirklich Daten geflossen sind."""
        if line.startswith("io ") and line != last[0]:
            last[0] = line
            j["_beat"] = time.time()

    j["_beat"], j["_stall"] = time.time(), STALL_CP
    try:
        run_cmd_checked(j, c, "exec sh -c " + shlex.quote(CP_WATCH % cmd), progress)
    finally:
        j["_beat"], j["_stall"] = time.time(), STALL_SFTP


def run_cmd_checked(j, c, cmd, line_cb=None):
    """Befehl in einem Thread ausführen, dabei auf Abbruch achten; Fehler → Exception. line_cb: jede Ausgabezeile sofort."""
    holder = {}

    def keep(ch):
        """Kanal merken, damit er beim Abbruch geschlossen werden kann."""
        holder["ch"] = ch

    result = {}

    def worker():
        """Führt den Befehl aus und merkt sich Ergebnis oder Fehler."""
        try:
            result["r"] = c.run(cmd, chan_cb=keep, line_cb=line_cb)
        except Exception as ex:
            result["e"] = ex

    th = threading.Thread(target=worker, daemon=True)
    th.start()
    while th.is_alive():
        if (j["cancel"] or j.get("_stalled")) and "ch" in holder:
            holder["ch"].close()
            th.join(2)
            check_cancel(j)
        if not line_cb:
            j["_beat"] = time.time()       # Befehl ohne eigene Fortschrittsmeldung (Packen, Löschen …): nicht überwachen
        th.join(0.2)
    if "e" in result:
        raise result["e"]
    code, out, err = result["r"]
    if code != 0:
        raise RuntimeError(err.strip() or f"Befehl fehlgeschlagen (Code {code})")
    return out


def job_transfer(j, op, src_hid, items, dst_hid, dst_dir, conflict, follow=False):
    """Kopieren/Verschieben: gleicher Rechner → cp/rename dort, verschiedene Rechner → SFTP-Strom.
    Mit rclone-Speichern: rclone selbst kopiert, wenn beide Seiten rclone bzw. der rclone-Rechner sind."""
    if is_rc(src_hid) or is_rc(dst_hid):
        s = rc_ready()
        if all(is_rc(h) or h == s["host"] for h in (src_hid, dst_hid)):
            return job_transfer_rc(j, op, src_hid, items, dst_hid, dst_dir, conflict, s, follow)
    sc = conn(src_hid)
    dc = conn(dst_hid)
    s_sftp = sc.sftp()
    d_sftp = s_sftp if src_hid == dst_hid else dc.sftp()
    same = src_hid == dst_hid
    j["_close"] = [s_sftp, d_sftp]
    j["_beat"], j["_stall"] = time.time(), STALL_SFTP
    if is_rc(src_hid) or is_rc(dst_hid):
        j["_stall"] = 1800                  # Cloud-Speicher: lange Listen und das Ende eines Uploads melden nichts zwischendurch
    threading.Thread(target=watch_job, args=(j,), daemon=True).start()
    try:
        dst_dir = resolve(d_sftp, dst_dir)
        j["dst_dir"] = dst_dir
        if not same:
            for p in items:
                j["current"] = p
                try:
                    j["total"] += tree_size(s_sftp, p, j, follow)
                except (FileNotFoundError, PermissionError):
                    pass                    # wird unten beim Kopieren gemeldet
        else:
            j["indeterminate"] = True
        for p in items:
            check_cancel(j)
            name = posixpath.basename(p.rstrip("/"))
            dst = posixpath.join(dst_dir, name)
            j["current"] = p
            if same and (dst == p or dst.startswith(p.rstrip("/") + "/")):
                if dst == p and op == "copy":
                    dst = posixpath.join(dst_dir, unique_name(d_sftp, dst_dir, name))
                else:
                    j["errors"].append(f"{p}: {tr('Ziel liegt im Quellordner')}")
                    continue
            ex = exists(d_sftp, dst)
            if ex and conflict == "skip":
                j["errors"].append(f"{name}: {tr('existiert bereits – übersprungen')}")
                continue
            if ex and conflict == "rename":
                dst = posixpath.join(dst_dir, unique_name(d_sftp, dst_dir, name))
                ex = False
            try:
                # Einzeln gewählter Link: hinterher prüfen, ob er am neuen Ort noch irgendwohin zeigt
                link = not follow and not is_rc(src_hid) and stat.S_ISLNK(s_sftp.lstat(p).st_mode) and not dangling(s_sftp, p) and s_sftp.readlink(p)
                if same:
                    q = shlex.quote
                    cp = f"cp -aT{'L' if follow else ''} -- {q(p)} {q(dst)}"
                    if ex and stat.S_ISLNK(d_sftp.lstat(dst).st_mode):
                        d_sftp.remove(dst)      # vorhandenen Link ersetzen, nicht sein Ziel überschreiben
                    done = False
                    if op == "move" and not ex and not follow:
                        try:
                            s_sftp.posix_rename(p, dst)
                            done = True
                        except (FileNotFoundError, PermissionError):
                            raise
                        except OSError:
                            pass                # anderes Dateisystem: kopieren und löschen
                    if not done:
                        run_copy(j, sc, cp)
                        if op == "move":
                            run_cmd_checked(j, sc, f"command rm -rf -- {q(p)}")
                    j["files"] += 1
                else:
                    before = len(j["errors"])
                    stream_copy(j, s_sftp, d_sftp, p, dst, True, follow)
                    if op == "move":
                        if len(j["errors"]) == before:
                            rc_delete(j, src_hid, s_sftp, p)
                        else:
                            j["errors"].append(f"{p}: {tr('wegen Fehlern nicht gelöscht')}")
                if link and exists(d_sftp, dst) and dangling(d_sftp, dst):
                    j["errors"].append(f"{name} → {link}: {tr('Link ist angelegt, zeigt am neuen Ort aber ins Leere. Für die Datei selbst bitte „Inhalt statt Link“ wählen')}")
            except Cancelled:
                raise
            except Exception as ex2:
                j["errors"].append(f"{p}: {err_text(ex2)}")
    finally:
        s_sftp.close()
        if d_sftp is not s_sftp:
            d_sftp.close()


def job_delete(j, hid, items):
    """Löschen per "rm -rf" auf dem Rechner ("/" wird nie gelöscht); rclone: purge/deletefile."""
    c = conn(hid)
    j["indeterminate"] = True
    fs = c.sftp() if is_rc(hid) else None
    for p in items:
        check_cancel(j)
        if p.rstrip("/") in ("", "/"):
            j["errors"].append(tr("/ wird nicht gelöscht"))
            continue
        j["current"] = p
        try:
            rc_delete(j, hid, fs, p)
            j["files"] += 1
        except Cancelled:
            raise
        except Exception as ex:
            j["errors"].append(f"{p}: {ex}")


def start_job(j, fn, *args):
    """Auftrag in einem eigenen Thread starten und Endzustand (fertig/Fehler/abgebrochen) setzen."""
    def runner():
        """Thread-Hauptfunktion des Auftrags."""
        try:
            fn(j, *args)
            if j.get("_stalled"):
                return                      # Meldung und Zustand hat watch_job schon gesetzt
            j["state"] = "error" if j["errors"] else "done"
            if j["errors"]:
                j["error"] = j["errors"][0] if len(j["errors"]) == 1 else f"{len(j['errors'])} {tr('Fehler')}"
        except Exception as ex:
            if j.get("_stalled"):
                return
            if isinstance(ex, Cancelled):
                j["state"] = "cancelled"
            else:
                j["state"] = "error"
                j["error"] = err_text(ex)
        j["finished"] = time.time()
        j["current"] = ""

    threading.Thread(target=runner, daemon=True).start()


# ---------------------------------------------------------------- Flask
app = Flask(__name__, static_folder=None)
app.secret_key = secret_key()
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict",
                  PERMANENT_SESSION_LIFETIME=60 * 60 * 24 * 30)


@app.errorhandler(Exception)
def on_error(ex):
    """Alle Fehler einheitlich als JSON {"error": …} mit passendem HTTP-Status zurückgeben."""
    from werkzeug.exceptions import HTTPException
    if isinstance(ex, HTTPException):
        return jsonify(error=tr(ex.description)), ex.code
    if isinstance(ex, FileNotFoundError):
        return jsonify(error=tr("Nicht gefunden: " + (ex.filename or str(ex)))), 404
    if isinstance(ex, PermissionError):
        return jsonify(error=tr("Keine Berechtigung")), 403
    if isinstance(ex, paramiko.AuthenticationException):
        return jsonify(error=tr("Anmeldung fehlgeschlagen")), 502
    if isinstance(ex, paramiko.SFTPError):
        return jsonify(error=tr(f"SFTP-Fehler: {ex}")), 502
    if isinstance(ex, (paramiko.SSHException, OSError, EOFError)):
        if "too long" in str(ex) or "Garbage packet" in str(ex):
            return jsonify(error=tr("SFTP gestört: Auf dem Rechner gibt vermutlich ~/.bashrc o. ä. Text aus. "
                                    "Ausgaben dort nur für interaktive Shells erlauben ([[ $- == *i* ]]).")), 502
        return jsonify(error=tr(f"Verbindungsfehler: {ex}")), 502
    app.logger.exception(ex)
    return jsonify(error=tr(str(ex))), 500


@app.before_request
def guard():
    """Vor jeder API-Anfrage: Anmeldung prüfen und CSRF-Schutz (Kopfzeile X-SFC bei POST/PUT/DELETE)."""
    if not request.path.startswith("/api/") or request.path.startswith(("/api/auth/", "/api/pv/")):
        return
    cfg = load_cfg()
    if cfg.get("access_password") and not session.get("ok"):
        return jsonify(error=tr("Anmeldung erforderlich"), login=True), 401
    if request.method not in ("GET", "HEAD") and request.headers.get("X-SFC") != "1":
        return jsonify(error=tr("Ungültige Anfrage")), 400


def body():
    """JSON-Rumpf der Anfrage (leeres dict, wenn keiner)."""
    return request.get_json(force=True, silent=True) or {}


# --- Anmeldung an der Web-App
@app.get("/api/auth/state")
def auth_state():
    """Zustand für den Start der Oberfläche: Passwortschutz, angemeldet, Ersteinrichtung, Sprache, Design."""
    cfg = load_cfg()
    need = bool(cfg.get("access_password"))
    return jsonify(protected=need, ok=(not need) or bool(session.get("ok")),
                   setup=bool(cfg.get("setup_done") or need), lang=cfg.get("lang") or "de",
                   theme=cfg.get("theme") or "dark", brand=cfg.get("brand") or "SSH File Copy",
                   app=APP_MODE)


@app.post("/api/auth/setup")
def auth_setup():
    """Ersteinrichtung: dauerhaft mit oder ohne Anmeldung arbeiten."""
    if request.headers.get("X-SFC") != "1":
        abort(400, "Ungültige Anfrage")
    cfg = load_cfg()
    if cfg.get("setup_done") or cfg.get("access_password"):
        abort(403, "Ersteinrichtung ist bereits erfolgt")
    d = body()
    if d.get("lang") in ("de", "en"):
        cfg["lang"] = d["lang"]
    if d.get("mode") == "login":
        if not d.get("password"):
            abort(400, "Bitte ein Passwort angeben")
        cfg["access_password"] = hash_pw(d["password"])
        session.permanent = True
        session["ok"] = True
    cfg["setup_done"] = True
    save_cfg(cfg)
    return jsonify(ok=True, protected=bool(cfg.get("access_password")))


@app.post("/api/settings")
def settings_set():
    """Allgemeine Einstellungen speichern (Sprache, Design)."""
    d = body()
    cfg = load_cfg()
    if d.get("lang") in ("de", "en"):
        cfg["lang"] = d["lang"]
    if d.get("theme") in ("dark", "light", "auto"):
        cfg["theme"] = d["theme"]
    if "spell_lang" in d:
        # Sprache der Rechtschreibprüfung (leer = automatisch, "browser" = Prüfung des Browsers)
        v = str(d["spell_lang"] or "")
        if v and v != "browser" and v not in spell_langs():
            abort(400, "Unbekanntes Wörterbuch")
        cfg["spell_lang"] = v
    if "brand" in d:
        # Eigener Name oben links (neben der Uhr); leer = „SSH File Copy“
        cfg["brand"] = " ".join(str(d["brand"] or "").split())[:40]
    save_cfg(cfg)
    return jsonify(ok=True, lang=cfg.get("lang", "de"), theme=cfg.get("theme", "dark"),
                   brand=cfg.get("brand") or "SSH File Copy")


@app.post("/api/auth/login")
def auth_login():
    """Anmelden mit dem Zugangspasswort (bei Fehler 1 s Pause gegen Durchprobieren)."""
    cfg = load_cfg()
    pw = body().get("password", "")
    if cfg.get("access_password") and check_pw(pw, cfg["access_password"]):
        session.permanent = True
        session["ok"] = True
        return jsonify(ok=True)
    time.sleep(1)
    return jsonify(error=tr("Falsches Passwort")), 403


@app.post("/api/auth/logout")
def auth_logout():
    """Abmelden (Sitzung löschen)."""
    session.clear()
    return jsonify(ok=True)


@app.post("/api/auth/password")
def auth_setpw():
    """Zugangspasswort setzen oder (leer) entfernen."""
    cfg = load_cfg()
    if cfg.get("access_password") and not session.get("ok"):
        abort(401)
    pw = body().get("password") or ""
    cfg["access_password"] = hash_pw(pw) if pw else None
    cfg["setup_done"] = True
    save_cfg(cfg)
    if pw:
        session.permanent = True
        session["ok"] = True
    return jsonify(ok=True, protected=bool(pw))


# --- Hosts
@app.get("/api/hosts")
def hosts_list():
    """Alle Rechner (ohne Geheimnisse)."""
    return jsonify(hosts=[public_host(h) for h in load_cfg()["hosts"]])


@app.get("/api/ping")
def hosts_ping():
    """Prüft parallel, ob der SSH-Port jedes Rechners erreichbar ist."""
    import socket
    from concurrent.futures import ThreadPoolExecutor

    hosts = load_cfg()["hosts"]

    def probe(h):
        """TCP-Verbindung zum SSH-Port versuchen."""
        try:
            with socket.create_connection((h["host"], int(h.get("port", 22))), timeout=2):
                return h["id"], True
        except OSError:
            return h["id"], False

    if not hosts:
        return jsonify(state={})
    with ThreadPoolExecutor(max_workers=min(16, len(hosts))) as ex:
        res = dict(ex.map(probe, hosts))
    return jsonify(state=res)


@app.get("/api/pubkey")
def pubkey():
    """Öffentlicher App-Schlüssel zum Eintragen in authorized_keys."""
    return jsonify(key=ensure_app_key())


@app.post("/api/hosts")
def hosts_save():
    """Rechner anlegen oder ändern; Passwort/Schlüssel werden verschlüsselt gespeichert."""
    d = body()
    for f in ("name", "host", "user"):
        if not str(d.get(f, "")).strip():
            abort(400, f"Feld '{f}' fehlt")
    cfg = load_cfg()
    h = None
    if d.get("id"):
        h = next((x for x in cfg["hosts"] if x["id"] == d["id"]), None)
    if h is None:
        h = {"id": uuid.uuid4().hex[:10]}
        cfg["hosts"].append(h)
    h.update(name=d["name"].strip(), host=d["host"].strip(), port=int(d.get("port") or 22),
             user=d["user"].strip(), auth=d.get("auth", "password"),
             start=(d.get("start") or "").strip())
    if d.get("password"):
        h["password"] = enc(d["password"])
    if d.get("clear_password"):
        h.pop("password", None)
    if d.get("key"):
        _load_pkey(d["key"])
        h["key"] = enc(d["key"].strip() + "\n")
    save_cfg(cfg)
    drop_conn(h["id"])
    return jsonify(host=public_host(h))


@app.delete("/api/hosts/<hid>")
def hosts_delete(hid):
    """Rechner entfernen."""
    cfg = load_cfg()
    cfg["hosts"] = [h for h in cfg["hosts"] if h["id"] != hid]
    save_cfg(cfg)
    drop_conn(hid)
    return jsonify(ok=True)


@app.post("/api/hosts/order")
def hosts_order():
    """Reihenfolge der Rechner in der Seitenleiste speichern."""
    order = body().get("order", [])
    cfg = load_cfg()
    cfg["hosts"].sort(key=lambda h: order.index(h["id"]) if h["id"] in order else 999)
    save_cfg(cfg)
    return jsonify(ok=True)


@app.post("/api/hosts/<hid>/test")
def hosts_test(hid):
    """Verbindung testen: Anmeldung, Betriebssystem, Host-Fingerabdruck, SFTP."""
    drop_conn(hid)
    c = conn(hid)
    t0 = time.time()
    t = c.transport_()
    code, out, _ = c.run("uname -srn; cat /etc/os-release 2>/dev/null | grep ^PRETTY_NAME=", timeout=10)
    fp = t.get_remote_server_key().get_fingerprint().hex(":")
    try:
        sf = c.sftp()
        sf.listdir(".")
        sf.close()
        sftp_info = "SFTP: OK" if c.sftp_mode == "std" else \
            "SFTP: OK über Ausweichweg (die Login-Shell gibt Text aus, z. B. ~/.bashrc)"
    except Exception as ex:
        sftp_info = f"SFTP: FEHLER – {ex}"
    lines = out.strip().splitlines()
    osname = ""
    for ln in lines:
        if ln.startswith("PRETTY_NAME="):
            osname = ln.split("=", 1)[1].strip('"')
    return jsonify(ok=True, ms=int((time.time() - t0) * 1000),
                   uname=lines[0] if lines else "", os=osname, fingerprint=fp, sftp=sftp_info)


@app.post("/api/hosts/<hid>/installkey")
def hosts_installkey(hid):
    """App-Schlüssel per Passwort-Anmeldung in ~/.ssh/authorized_keys eintragen und auf "appkey" umstellen."""
    h = find_host(hid)
    pw = body().get("password") or dec(h.get("password"))
    pub = ensure_app_key()
    tmp = Conn(dict(h, auth="password"))
    t = tmp._connect(password_override=pw)
    tmp.transport = t
    cmd = ("umask 077; mkdir -p ~/.ssh && touch ~/.ssh/authorized_keys && "
           f"(grep -qxF {shlex.quote(pub)} ~/.ssh/authorized_keys || echo {shlex.quote(pub)} >> ~/.ssh/authorized_keys)")
    code, _, err = tmp.run(cmd, timeout=15)
    tmp.close()
    if code != 0:
        abort(500, err or "Schlüssel konnte nicht übertragen werden")
    cfg = load_cfg()
    for x in cfg["hosts"]:
        if x["id"] == hid:
            x["auth"] = "appkey"
            if body().get("forget_password"):
                x.pop("password", None)
    save_cfg(cfg)
    drop_conn(hid)
    return jsonify(ok=True)


# --- Links in der Seitenleiste
@app.get("/api/links")
def links_get():
    """Links der Seitenleiste."""
    return jsonify(links=load_cfg().get("links", []))


@app.post("/api/links")
def links_set():
    """Links speichern (fehlendes http:// wird ergänzt)."""
    links = []
    for l in body().get("links", []):
        name, url = str(l.get("name", "")).strip(), str(l.get("url", "")).strip()
        if not name or not url:
            continue
        if not url.lower().startswith(("http://", "https://", "/")):
            url = "http://" + url
        links.append({"name": name, "url": url})
    cfg = load_cfg()
    cfg["links"] = links
    save_cfg(cfg)
    return jsonify(links=links)


# --- Favoriten (Leiste unter der rclone-Leiste): Name + Rechner + Ordner
@app.get("/api/favorites")
def favorites_get():
    """Favoriten-Ordner."""
    return jsonify(favorites=load_cfg().get("favorites", []))


@app.post("/api/favorites")
def favorites_set():
    """Favoriten speichern (komplette Liste, Reihenfolge wie übergeben)."""
    favs = []
    for f in body().get("favorites", []):
        name = " ".join(str(f.get("name", "")).split())[:60]
        if f.get("type") in ("redesk", "sync"):          # Verweis auf eine ReDesk-Verbindung oder einen Sync
            if name and re.fullmatch(r"[0-9a-f]{6,32}", str(f.get("ref") or "")):
                favs.append({"name": name, "type": f["type"], "ref": f["ref"]})
            continue
        host, path = str(f.get("host", "")).strip(), str(f.get("path", "")).strip()
        if not name or not host or not path:
            continue
        favs.append({"name": name, "host": host, "path": path})
    cfg = load_cfg()
    cfg["favorites"] = favs
    save_cfg(cfg)
    return jsonify(favorites=favs)


def fav_drop(cfg, kind, ref):
    """Favorit einer gelöschten ReDesk-Verbindung oder eines gelöschten Syncs mit entfernen."""
    cfg["favorites"] = [f for f in cfg.get("favorites", []) if not (f.get("type") == kind and f.get("ref") == ref)]


# --- Alias: werden beim Öffnen eines SSH-Terminals nur für diese Sitzung gesetzt
ALIAS_NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.:+@%-]*$")


@app.get("/api/aliases")
def aliases_get():
    """Alias-Liste."""
    return jsonify(aliases=load_cfg().get("aliases", []))


@app.post("/api/aliases")
def aliases_set():
    """Alias-Liste speichern; ungültige Namen werden abgewiesen."""
    out = []
    for a in body().get("aliases", []):
        name, cmd = str(a.get("name", "")).strip(), str(a.get("cmd", "")).strip()
        if not name and not cmd:
            continue
        if not ALIAS_NAME.match(name):
            abort(400, tr("Ungültiger Alias-Name: ") + name)
        if not cmd:
            abort(400, tr("Alias ohne Befehl: ") + name)
        if "\n" in cmd or "\r" in cmd:
            abort(400, tr("Alias-Befehl muss einzeilig sein: ") + name)
        out.append({"name": name, "cmd": cmd, "on": bool(a.get("on", True))})
    cfg = load_cfg()
    cfg["aliases"] = out
    save_cfg(cfg)
    return jsonify(aliases=out)


def alias_rc(aliases):
    """Startdatei für bash: Anmelde-Dateien wie bei einer Login-Shell lesen, dann die Alias setzen."""
    lines = [
        "[ -r /etc/profile ] && . /etc/profile",
        "if [ -r ~/.bash_profile ]; then . ~/.bash_profile; elif [ -r ~/.bash_login ]; then . ~/.bash_login; "
        "elif [ -r ~/.profile ]; then . ~/.profile; fi",
    ]
    for a in aliases:
        if a.get("on", True) and ALIAS_NAME.match(a.get("name", "")) and a.get("cmd"):
            lines.append(f"alias {a['name']}={shlex.quote(a['cmd'])}")
    lines.append("exec 3<&-")
    return "\n".join(lines)


# --- Dateien
@app.get("/api/ls")
def ls():
    """Ordnerinhalt auflisten."""
    hid = request.args["host"]
    c = conn(hid)
    sftp = c.sftp()
    try:
        path = request.args.get("path") or find_host(hid).get("start") or "~"
        path = resolve(sftp, path)
        entries = [entry_info(sftp, path, a) for a in sftp.listdir_attr(path)]
        home = sftp.normalize(".")
    finally:
        sftp.close()
    if is_rc(hid):
        for e in entries:
            e["perms"] = ""
    return jsonify(path=path, entries=entries, home=home)


@app.get("/api/stat")
def stat_():
    """Infos zu einem Pfad (Ordner? Größe?)."""
    c = conn(request.args["host"])
    sftp = c.sftp()
    try:
        p = resolve(sftp, request.args["path"])
        a = sftp.stat(p)
        return jsonify(path=p, dir=stat.S_ISDIR(a.st_mode), size=a.st_size)
    finally:
        sftp.close()


@app.get("/api/find")
def find():
    """Rekursiv suchen mit find -iname auf dem Rechner (max. 1000 Treffer)."""
    c = conn(request.args["host"])
    path = request.args["path"]
    q = request.args.get("q", "").strip()
    if not q:
        return jsonify(results=[])
    pat = q if any(ch in q for ch in "*?[") else f"*{q}*"
    if isinstance(c, RcConn):
        import fnmatch
        path = posixpath.normpath("/" + path.lstrip("/"))
        out = c.rc("lsjson -R --no-mimetype " + c.spec(path), timeout=300, path=path)
        res = []
        for x in json.loads(out.strip() or "[]"):
            if not fnmatch.fnmatch(x.get("Name", "").lower(), pat.lower()):
                continue
            p = posixpath.join(path, x.get("Path", ""))
            res.append({"path": p, "name": x.get("Name", ""), "type": "dir" if x.get("IsDir") else "file",
                        "dir": bool(x.get("IsDir")), "size": max(0, x.get("Size") or 0),
                        "mtime": _rc_time(x.get("ModTime")), "perms": "", "mode": 0})
            if len(res) >= 1000:
                break
        return jsonify(results=res)
    cmd = (f"find {shlex.quote(path)} -xdev -iname {shlex.quote(pat)} "
           "-printf '%y\\t%s\\t%T@\\t%m\\t%p\\n' 2>/dev/null | head -n 1000")
    _, out, _ = c.run(cmd, timeout=120)
    res = []
    for ln in out.splitlines():
        parts = ln.split("\t", 4)
        if len(parts) != 5:
            continue
        typ, size, mt, mode, p = parts
        mode_i = int(mode, 8)
        full = (stat.S_IFDIR if typ == "d" else stat.S_IFLNK if typ == "l" else stat.S_IFREG) | mode_i
        res.append({"path": p, "name": posixpath.basename(p), "type": {"d": "dir", "l": "link"}.get(typ, "file"),
                    "dir": typ == "d", "size": int(size), "mtime": int(float(mt)),
                    "perms": perm_string(full), "mode": mode_i})
    return jsonify(results=res)


def range_response(sftp, hid, path, size):
    """Teil einer Datei ausliefern (Kopfzeile Range) – zum Spulen in Videos und für PDF-Anzeigen."""
    import mimetypes
    mt = mimetypes.guess_type(path)[0] or "application/octet-stream"
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", request.headers.get("Range", "").strip())
    start, end = 0, size - 1
    if m and m[1]:
        start, end = int(m[1]), min(int(m[2] or size - 1), size - 1)
    elif m and m[2]:
        start = max(0, size - int(m[2]))
    if start > end:
        sftp.close()
        return Response(status=416, headers={"Content-Range": f"bytes */{size}"})

    def gen():
        """Fensterweise lesen: springt der Browser weiter, wird nichts unnötig übertragen."""
        f = RcReader(sftp, path, f"--offset {start} --count {end - start + 1}") if is_rc(hid) else sftp.open(path, "rb")
        try:
            pos, win = start, 256 * 1024
            while pos <= end:
                n = min(win, end - pos + 1)
                if is_rc(hid):
                    data = f.read(n)
                else:
                    data = b"".join(f.readv([(pos + i, min(32768, n - i)) for i in range(0, n, 32768)]))
                if not data:
                    break
                yield data
                pos += len(data)
                win = min(win * 2, 4 * 1024 * 1024)
        finally:
            f.close()
            sftp.close()
    return Response(stream_with_context(gen()), status=206, mimetype=mt, headers={
        "Content-Length": str(end - start + 1), "Content-Range": f"bytes {start}-{end}/{size}", "Accept-Ranges": "bytes"})


@app.get("/api/download")
def download():
    """Datei herunterladen (gestreamt); Ordner werden als .tar.gz gepackt."""
    hid = request.args["host"]
    path = request.args["path"]
    c = conn(hid)
    sftp = c.sftp()
    a = sftp.stat(path)
    name = posixpath.basename(path.rstrip("/")) or "root"
    from urllib.parse import quote
    if stat.S_ISDIR(a.st_mode):
        sftp.close()
        if is_rc(hid):
            abort(400, "Ordner aus rclone-Speichern bitte erst auf einen Rechner kopieren und dort herunterladen")
        t = c.transport_()
        ch = c.open_channel()
        parent = posixpath.dirname(path.rstrip("/")) or "/"
        ch.exec_command(wrap(f"tar -czf - -C {shlex.quote(parent)} -- {shlex.quote(name)}"))

        def gen_tar():
            """tar-Ausgabe streamen (Text vor der Startmarke wird verworfen)."""
            try:
                head = b""
                while MARK not in head:
                    b = ch.recv(CHUNK)
                    if not b:
                        return
                    head += b
                rest = head[head.find(MARK) + len(MARK):]
                if rest:
                    yield rest
                while True:
                    b = ch.recv(CHUNK)
                    if not b:
                        break
                    yield b
            finally:
                ch.close()
        fn = name + ".tar.gz"
        return Response(stream_with_context(gen_tar()), mimetype="application/gzip", headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(fn)}"})

    if request.headers.get("Range"):
        return range_response(sftp, hid, path, a.st_size)
    f = sftp.open(path, "rb")
    f.prefetch(a.st_size)

    def gen():
        """Datei in Blöcken streamen."""
        try:
            while True:
                b = f.read(CHUNK)
                if not b:
                    break
                yield b
        finally:
            f.close()
            sftp.close()
    inline = request.args.get("inline") == "1"
    import mimetypes
    mt = mimetypes.guess_type(name)[0] or "application/octet-stream"
    return Response(stream_with_context(gen()), mimetype=mt, headers={
        "Content-Length": str(a.st_size), "Accept-Ranges": "bytes",
        "Content-Disposition": f"{'inline' if inline else 'attachment'}; filename*=UTF-8''{quote(name)}"})


@app.put("/api/upload")
def upload():
    """Datei hochladen (Rumpf = Dateiinhalt); legt Unterordner bei Ordner-Uploads an."""
    hid = request.args["host"]
    ddir = request.args["dir"]
    rel = request.args["name"].lstrip("/")
    if any(part in ("..", "") for part in rel.split("/")):
        abort(400, "Ungültiger Name")
    c = conn(hid)
    sftp = c.sftp()
    try:
        target = posixpath.join(ddir, rel)
        # Unterordner (Ordner-Upload) anlegen
        cur = ddir
        for part in rel.split("/")[:-1]:
            cur = posixpath.join(cur, part)
            if not exists(sftp, cur):
                sftp.mkdir(cur)
        if exists(sftp, target) and request.args.get("overwrite") != "1":
            abort(409, f"{rel} existiert bereits")
        n = 0
        with sftp.open(target, "wb") as f:
            f.set_pipelined(True)
            stream = request.stream
            while True:
                b = stream.read(CHUNK)
                if not b:
                    break
                f.write(b)
                n += len(b)
    finally:
        sftp.close()
    return jsonify(ok=True, size=n)


@app.post("/api/mkdir")
def mkdir():
    """Ordner anlegen (mit parents=True auch alle fehlenden Elternordner)."""
    d = body()
    sftp = conn(d["host"]).sftp()
    try:
        if d.get("parents"):
            cur = "/" if d["path"].startswith("/") else ""
            for part in d["path"].split("/"):
                if not part:
                    continue
                cur = posixpath.join(cur, part) if cur else part
                if not exists(sftp, cur):
                    sftp.mkdir(cur)
        else:
            sftp.mkdir(d["path"])
    finally:
        sftp.close()
    return jsonify(ok=True)


@app.post("/api/touch")
def touch():
    """Leere Datei anlegen."""
    d = body()
    sftp = conn(d["host"]).sftp()
    try:
        if exists(sftp, d["path"]):
            abort(409, "Datei existiert bereits")
        sftp.open(d["path"], "wb").close()
    finally:
        sftp.close()
    return jsonify(ok=True)


@app.post("/api/rename")
def rename():
    """Umbenennen (Ziel darf nicht existieren)."""
    d = body()
    sftp = conn(d["host"]).sftp()
    try:
        if exists(sftp, d["dst"]):
            abort(409, "Ziel existiert bereits")
        sftp.posix_rename(d["src"], d["dst"])
    finally:
        sftp.close()
    return jsonify(ok=True)


@app.post("/api/chmod")
def chmod():
    """Rechte ändern, auf Wunsch rekursiv (chmod -R auf dem Rechner)."""
    d = body()
    if is_rc(d["host"]):
        abort(400, RC_NA)
    c = conn(d["host"])
    mode = int(str(d["mode"]), 8)
    if d.get("recursive"):
        code, _, err = c.run(f"chmod -R {mode:o} -- " + " ".join(shlex.quote(p) for p in d["paths"]))
        if code:
            abort(500, err)
    else:
        sftp = c.sftp()
        try:
            for p in d["paths"]:
                sftp.chmod(p, mode)
        finally:
            sftp.close()
    return jsonify(ok=True)


@app.get("/api/read")
def read_text():
    """Textdatei für den Editor lesen (max. 2 MB, keine Binärdateien)."""
    sftp = conn(request.args["host"]).sftp()
    try:
        p = request.args["path"]
        a = sftp.stat(p)
        if a.st_size > 2 * 1024 * 1024:
            abort(413, "Datei zu groß für den Editor (max. 2 MB)")
        with sftp.open(p, "rb") as f:
            data = f.read()
    finally:
        sftp.close()
    if b"\0" in data[:8192]:
        abort(415, "Binärdatei – kann nicht bearbeitet werden")
    return jsonify(text=data.decode("utf-8", "replace"), mtime=a.st_mtime)


@app.post("/api/write")
def write_text():
    """Textdatei aus dem Editor speichern."""
    d = body()
    sftp = conn(d["host"]).sftp()
    try:
        with sftp.open(d["path"], "wb") as f:
            f.write(d["text"].encode("utf-8"))
    finally:
        sftp.close()
    return jsonify(ok=True)


@app.get("/api/df")
def disk_free():
    """Belegten/freien Platz des Dateisystems zum Pfad (df auf dem Rechner, Werte in Bytes)."""
    if is_rc(request.args["host"]):
        a = rc_about(request.args["host"][len(RC_PREFIX):])
        if a.get("error") or a.get("free") is None:
            abort(502, a.get("error") or "rclone: Speicherplatz nicht ermittelbar")
        return jsonify(total=a.get("total") or 0, used=a.get("used") or 0, free=a["free"], mount="rclone")
    c = conn(request.args["host"])
    path = request.args.get("path") or "."
    if path.startswith("~"):
        path = "$HOME" + shlex.quote(path[1:]) if len(path) > 1 else "$HOME"
    else:
        path = shlex.quote(path)
    code, out, err = c.run("LC_ALL=C df -Pk -- " + path + " 2>&1 | tail -n 1", timeout=15)
    f = out.split()
    try:
        total, used, avail = int(f[1]) * 1024, int(f[2]) * 1024, int(f[3]) * 1024
    except (IndexError, ValueError):
        abort(502, "df: " + (out or err).strip()[:200])
    return jsonify(total=total, used=used, free=avail, mount=f[5] if len(f) > 5 else "")


# --- Rechtschreibprüfung (Editor, Notizen): hunspell oder aspell auf dem SSH-File-Copy-Server
SPELL_WORDS = os.path.join(DATA_DIR, "spell_words.json")
HUNSPELL_DIRS = ("/usr/share/hunspell", "/usr/share/myspell", "/usr/share/myspell/dicts",
                 os.path.expanduser("~/.local/share/hunspell"))
_spell_cache = {"t": 0, "langs": {}}


def spell_langs():
    """Verfügbare Wörterbücher -> {Sprache: Programm} (eine Minute zwischengespeichert)."""
    if time.time() - _spell_cache["t"] < 60:
        return _spell_cache["langs"]
    langs = {}
    if shutil.which("hunspell"):
        for d in HUNSPELL_DIRS:
            try:
                names = os.listdir(d)
            except OSError:
                continue
            for n in names:
                if n.endswith(".dic") and n[:-4] + ".aff" in names and re.match(r"^[A-Za-z]{2,3}([_-][A-Za-z0-9]+)*$", n[:-4]):
                    langs.setdefault(n[:-4], "hunspell")
    if shutil.which("aspell"):
        try:
            out = subprocess.run(["aspell", "dicts"], capture_output=True, text=True, timeout=10).stdout
            for n in out.split():
                if re.match(r"^[A-Za-z]{2,3}([_-][A-Za-z0-9]+)*$", n):
                    langs.setdefault(n, "aspell")
        except (OSError, subprocess.SubprocessError):
            pass
    _spell_cache.update(t=time.time(), langs=langs)
    return langs


def spell_lang(cfg=None):
    """Eingestellte Prüfsprache; ohne Einstellung passend zur Oberflächensprache."""
    cfg = cfg or load_cfg()
    langs = spell_langs()
    want = cfg.get("spell_lang") or ""
    if want == "browser":
        return "browser"
    if want in langs:
        return want
    pref = ("de_DE", "de", "de_AT", "de_CH") if (cfg.get("lang") or "de") == "de" else ("en_US", "en_GB", "en")
    for p in pref:
        if p in langs:
            return p
    return sorted(langs)[0] if langs else ""


def spell_user_words():
    try:
        with open(SPELL_WORDS, encoding="utf-8") as f:
            return set(json.load(f))
    except (OSError, ValueError):
        return set()


@app.get("/api/spell/langs")
def spell_langs_get():
    """Wörterbücher für Config → Allgemein und die eingestellte Sprache."""
    langs = spell_langs()
    return jsonify(langs=sorted(langs), engines=langs, lang=spell_lang(), setting=load_cfg().get("spell_lang") or "")


@app.post("/api/spell")
def spell_check():
    """Wörter prüfen -> {bad: {wort: [vorschläge]}}. Jedes Wort als eigene Zeile mit ^ (ispell-Pipe-Modus)."""
    d = body()
    lang_ = d.get("lang") or spell_lang()
    langs = spell_langs()
    if lang_ not in langs:
        abort(400, "Kein Wörterbuch für die Rechtschreibprüfung gefunden (hunspell/aspell installieren)")
    user = spell_user_words()
    words = [w for w in dict.fromkeys(str(x) for x in (d.get("words") or [])[:5000])
             if 0 < len(w) <= 60 and "\n" not in w and w not in user]
    if not words:
        return jsonify(bad={}, lang=lang_)
    if langs[lang_] == "hunspell":
        cmd = ["hunspell", "-a", "-i", "utf-8", "-d", lang_]
    else:
        cmd = ["aspell", "-a", "--encoding=utf-8", "--lang=" + lang_]
    try:
        out = subprocess.run(cmd, input="".join("^" + w + "\n" for w in words), capture_output=True,
                             text=True, encoding="utf-8", errors="replace", timeout=30).stdout
    except (OSError, subprocess.SubprocessError) as ex:
        abort(502, f"Rechtschreibprüfung fehlgeschlagen: {ex}")
    lines = out.split("\n")[1:]          # erste Zeile = Kennung des Programms
    bad, i = {}, 0
    for w in words:
        grp = []
        while i < len(lines) and lines[i] != "":
            grp.append(lines[i])
            i += 1
        i += 1
        for g in grp:
            if g[:1] == "&":
                bad[w] = [s.strip() for s in g.split(":", 1)[1].split(",")][:8] if ":" in g else []
                break
            if g[:1] == "#":
                bad[w] = []
                break
    return jsonify(bad=bad, lang=lang_)


@app.post("/api/spell/add")
def spell_add():
    """Wort ins eigene Wörterbuch (gilt für alle Sprachen)."""
    w = str(body().get("word") or "").strip()
    if not w or len(w) > 60:
        abort(400, "Ungültiges Wort")
    words = spell_user_words()
    words.add(w)
    tmp = SPELL_WORDS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(sorted(words), f, ensure_ascii=False)
    os.replace(tmp, SPELL_WORDS)
    return jsonify(ok=True)


# --- Belegung (wie Baobab): du auf dem Rechner, Ordnergrößen bis zur gewünschten Tiefe
@app.get("/api/du")
def disk_usage():
    """Ordnergrößen unter path -> {path, items: [[KiB, "rel/pfad"], …]} ("." = path selbst)."""
    hid = request.args["host"]
    if is_rc(hid):
        abort(400, "Für rclone-Speicher nicht verfügbar")
    c = conn(hid)
    path = request.args.get("path") or "."
    depth = max(1, min(6, int(request.args.get("depth") or 3)))
    if path.startswith("~"):
        qp = "\"$HOME\"" + shlex.quote(path[1:]) if len(path) > 1 else "\"$HOME\""
    else:
        qp = shlex.quote(path)
    code, out, err = c.run(f"cd -- {qp} && pwd && LC_ALL=C du -x -k -d {depth} . 2>/dev/null"
                           f" || LC_ALL=C du -x -k --max-depth={depth} . 2>/dev/null", timeout=600)
    lines = out.split("\n")
    real = lines[0].strip() if lines else path
    items = []
    for ln in lines[1:]:
        kb, _, rel = ln.partition("\t")
        if rel and kb.isdigit():
            items.append([int(kb), rel[2:] if rel.startswith("./") else rel])
    if not items:
        abort(502, "du: " + (err.strip()[:200] or "keine Ausgabe"))
    if len(items) > 30000:   # sehr viele Ordner: die größten behalten
        items.sort(key=lambda x: -x[0])
        items = items[:30000]
    return jsonify(path=real, items=items, depth=depth)


# --- HTML-Vorschau im Editor: Dateien neben der HTML-Datei über ein kurzlebiges Kennwort
# (der Vorschaurahmen ist abgeschottet und schickt kein Sitzungs-Cookie mit)
_pv_tokens = {}


@app.post("/api/pvtoken")
def preview_token():
    """Kennwort für die Vorschau: liest nur unterhalb des übergeordneten Ordners der HTML-Datei, 2 Stunden."""
    d = body()
    hid, path = d.get("host"), d.get("path") or ""
    if not hid or not path.startswith("/"):
        abort(400, "Ungültige Anfrage")
    root = posixpath.dirname(posixpath.dirname(posixpath.normpath(path))) or "/"
    now = time.time()
    for k in [k for k, v in _pv_tokens.items() if v["exp"] < now]:
        _pv_tokens.pop(k, None)
    tok = secrets.token_urlsafe(24)
    _pv_tokens[tok] = {"host": hid, "root": root, "exp": now + 7200}
    return jsonify(token=tok, root=root)


@app.get("/api/pv/<tok>/<path:rel>")
def preview_file(tok, rel):
    """Datei für die HTML-Vorschau (Bilder, CSS, Skripte …)."""
    t = _pv_tokens.get(tok)
    if not t or t["exp"] < time.time():
        abort(404)
    p = posixpath.normpath(posixpath.join(t["root"], rel))
    if p != t["root"] and not p.startswith(t["root"].rstrip("/") + "/"):
        abort(403)
    sftp = conn(t["host"]).sftp()
    try:
        a = sftp.stat(p)
        if stat.S_ISDIR(a.st_mode) or a.st_size > 50 * 1024 * 1024:
            abort(404)
        with sftp.open(p, "rb") as f:
            data = f.read()
    except FileNotFoundError:
        abort(404)
    finally:
        sftp.close()
    import mimetypes
    return Response(data, mimetype=mimetypes.guess_type(p)[0] or "application/octet-stream",
                    headers={"Cache-Control": "no-store"})


@app.post("/api/jobs")
def jobs_create():
    """Auftrag starten: copy, move oder delete."""
    d = body()
    op = d["op"]
    items = [p for p in d.get("items", []) if p]
    if not items:
        abort(400, "Nichts ausgewählt")
    names = ", ".join(posixpath.basename(p) for p in items[:3]) + (" …" if len(items) > 3 else "")
    if op == "delete":
        j = new_job(op, f"{tr('Löschen')}: {names}")
        j["src_host"] = d["src_host"]
        j["src_dir"] = posixpath.dirname(items[0])
        start_job(j, job_delete, d["src_host"], items)
    elif op in ("copy", "move"):
        verb = tr("Kopieren" if op == "copy" else "Verschieben")
        j = new_job(op, f"{verb}: {names}")
        j.update(src_host=d["src_host"], dst_host=d["dst_host"], dst_dir=d["dst_dir"],
                 src_dir=posixpath.dirname(items[0]))
        start_job(j, job_transfer, op, d["src_host"], items, d["dst_host"], d["dst_dir"],
                  d.get("conflict", "rename"), d.get("links") == "follow")
    else:
        abort(400, "Unbekannte Aktion")
    j["bg"] = bool(d.get("bg"))   # im Hintergrund: Auftragsfenster klappt nicht auf
    return jsonify(job=job_public(j))


@app.get("/api/jobs")
def jobs_list():
    """Alle Aufträge (fertige werden nach 1 h vergessen, fehlgeschlagene nach einem Tag)."""
    with _jobs_lock:
        now = time.time()
        for k in [k for k, j in _jobs.items() if j["finished"] and now - j["finished"] > (86400 if j["state"] == "error" else 3600)]:
            del _jobs[k]
        return jsonify(jobs=[job_public(j) for j in sorted(_jobs.values(), key=lambda x: x["started"])])


@app.post("/api/jobs/<jid>/cancel")
def jobs_cancel(jid):
    """Auftrag abbrechen."""
    j = _jobs.get(jid) or abort(404)
    j["cancel"] = True
    return jsonify(ok=True)


@app.post("/api/jobs/clear")
def jobs_clear():
    """Fertige Aufträge aus der Liste entfernen."""
    with _jobs_lock:
        for k in [k for k, j in _jobs.items() if j["state"] != "running"]:
            del _jobs[k]
    return jsonify(ok=True)


@app.post("/api/exists")
def exists_many():
    """Welche Namen gibt es im Zielordner schon? (Nachfrage vor dem Überschreiben)"""
    d = body()
    sftp = conn(d["host"]).sftp()
    try:
        ddir = resolve(sftp, d["dir"])
        found = [n for n in d.get("names", [])[:5000] if n and "/" not in n and exists(sftp, posixpath.join(ddir, n))]
    finally:
        sftp.close()
    return jsonify(existing=found, dir=ddir)


# --- rclone (Leiste mit den Verbindungen aus rclone.conf, Einstellungen)
_rc_cache = {"key": None, "t": 0, "remotes": None}
_rc_about = {}   # name -> (zeit, dict)
_rc_lock = threading.Lock()


def rc_public(s):
    """rclone-Einstellungen für den Browser."""
    return {"host": s.get("host", ""), "home": s.get("home", ""), "bin": s.get("bin", ""),
            "conf": rc_conf_path(s) if s.get("home") else "",
            "enabled": bool(s.get("host") and s.get("home"))}


def rc_remotes(s, force=False):
    """Verbindungen aus der rclone.conf (rclone listremotes --long), 60 s zwischengespeichert."""
    key = json.dumps(s, sort_keys=True)
    with _rc_lock:
        if not force and _rc_cache["key"] == key and time.time() - _rc_cache["t"] < 60:
            return _rc_cache["remotes"]
    c = conn(s["host"])
    code, out, err = c.run(rc_base_cmd(s) + " listremotes --long", timeout=30)
    if code != 0:
        rc_raise(code, err)
    res = []
    for ln in out.splitlines():
        m = re.match(r"^(.+?):\s+(\S+)\s*$", ln.strip())
        if m and RC_NAME.match(m.group(1)):
            res.append({"name": m.group(1), "type": m.group(2)})
    with _rc_lock:
        _rc_cache.update(key=key, t=time.time(), remotes=res)
        _rc_about.clear() if force else None
    return res


def rc_about(name, force=False):
    """Speicherplatz einer Verbindung (rclone about --json), 5 min zwischengespeichert."""
    with _rc_lock:
        hit = _rc_about.get(name)
        if hit and not force and time.time() - hit[0] < 300:
            return hit[1]
    s = rc_ready()
    rc = RcConn(name, s)
    try:
        d = json.loads(rc.rc("about --json " + shlex.quote(name + ":"), timeout=60).strip() or "{}")
        res = {"total": d.get("total"), "used": d.get("used"), "free": d.get("free"), "trashed": d.get("trashed")}
        if res["free"] is None and res["total"] is not None and res["used"] is not None:
            res["free"] = max(0, res["total"] - res["used"])
    except Exception as ex:
        msg = str(ex)
        if "doesn't support about" in msg or "not supported" in msg:
            msg = tr("Speicherplatz wird von diesem Speicher nicht gemeldet")
        res = {"error": msg}
    with _rc_lock:
        _rc_about[name] = (time.time(), res)
    return res


@app.get("/api/rclone")
def rclone_bar():
    """Verbindungen für die rclone-Leiste."""
    s = rc_settings()
    pub = rc_public(s)
    if not pub["enabled"]:
        return jsonify(enabled=False, remotes=[])
    try:
        remotes = rc_remotes(s, force=request.args.get("force") == "1")
        return jsonify(enabled=True, host=s["host"], remotes=remotes)
    except Exception as ex:
        return jsonify(enabled=True, host=s["host"], remotes=[], error=tr(str(ex)))


@app.get("/api/rclone/about")
def rclone_about():
    """Freier Speicher einer rclone-Verbindung."""
    name = request.args.get("remote", "")
    if not RC_NAME.match(name):
        abort(400, "Ungültiger Name")
    return jsonify(rc_about(name, force=request.args.get("force") == "1"))


@app.get("/api/rclone/config")
def rclone_config_get():
    """rclone-Einstellungen."""
    return jsonify(rc_public(rc_settings()))


@app.post("/api/rclone/config")
def rclone_config_set():
    """rclone-Einstellungen speichern ({clear: true} entfernt sie) und die Verbindungen prüfen."""
    d = body()
    cfg = load_cfg()
    if d.get("clear"):
        cfg.pop("rclone", None)
        save_cfg(cfg)
        _rc_cache["key"] = None
        return jsonify(rc_public({}))
    host = str(d.get("host") or "")
    home = str(d.get("home") or "").strip()
    rbin = str(d.get("bin") or "").strip()
    if not host or not any(h["id"] == host for h in cfg["hosts"]):
        abort(400, "Bitte den Rechner mit rclone wählen")
    if not home.startswith("/"):
        abort(400, "Bitte einen vollständigen Pfad angeben (/… oder ~/…)")
    if rbin and not rbin.startswith("/"):
        abort(400, "Bitte einen vollständigen Pfad angeben (/… oder ~/…)")
    s = {"host": host, "home": home.rstrip("/") or "/"}
    if rbin:
        s["bin"] = rbin
    cfg["rclone"] = s
    save_cfg(cfg)
    _rc_about.clear()
    pub = rc_public(s)
    try:
        pub["remotes"] = rc_remotes(s, force=True)
    except Exception as ex:
        pub["error"] = tr(str(ex))
    return jsonify(pub)


@app.post("/api/rclone/probe")
def rclone_probe():
    """Auf einem Rechner nach rclone und vorhandenen rclone.conf suchen (für die Ordnerauswahl)."""
    hid = body().get("host") or ""
    c = conn(hid)
    cmd = ('B=$(command -v rclone 2>/dev/null); '
           'if [ -z "$B" ]; then for p in /usr/bin/rclone /usr/local/bin/rclone /snap/bin/rclone "$HOME/bin/rclone" "$HOME/.local/bin/rclone"; do '
           '[ -x "$p" ] && B=$p && break; done; fi; '
           'echo "BIN=$B"; [ -n "$B" ] && echo "VER=$("$B" version 2>/dev/null | head -n 1)"; '
           'echo "HOME=$HOME"; echo "USER=$(id -un)"; '
           'for f in /root/.config/rclone/rclone.conf /home/*/.config/rclone/rclone.conf; do '
           '[ -e "$f" ] && { [ -r "$f" ] && echo "CONF=$f" || echo "NOREAD=$f"; }; done; true')
    code, out, err = c.run(cmd, timeout=20)
    r = {"bin": "", "version": "", "home": "", "user": "", "homes": [], "unreadable": []}
    for ln in out.splitlines():
        k, _, v = ln.partition("=")
        v = v.strip()
        if k == "BIN":
            r["bin"] = v
        elif k == "VER":
            r["version"] = v
        elif k == "HOME":
            r["home"] = v
        elif k == "USER":
            r["user"] = v
        elif k in ("CONF", "NOREAD") and v.endswith("/.config/rclone/rclone.conf"):
            (r["homes"] if k == "CONF" else r["unreadable"]).append(v[:-len("/.config/rclone/rclone.conf")] or "/")
    return jsonify(r)


# --- Proxmox VE (VMs und LXC-Container in der oberen Leiste)
import ssl
import urllib.error
import urllib.parse
import urllib.request

_pve_lock = threading.Lock()
_pve_ticket = {}   # Schlüssel (host, port, user, pw-hash) -> (ticket, csrf, zeit)


def pve_settings(cfg=None):
    """Proxmox-Einstellungen aus der Config."""
    return (cfg or load_cfg()).get("proxmox") or {}


def _pve_base(p):
    """Basis-URL der Proxmox-API (akzeptiert IP, Hostname, mit/ohne https:// und Port)."""
    host = (p.get("host") or "").strip()
    if not host:
        abort(400, "Proxmox ist nicht eingerichtet")
    host = re.sub(r"^https?://", "", host).split("/")[0]
    port = int(p.get("port") or 8006)
    if re.search(r":\d+$", host) and not host.startswith("["):
        host, port = host.rsplit(":", 1)[0], int(host.rsplit(":", 1)[1])
    return f"https://{host}:{port}/api2/json"


def _pve_user(p):
    """Benutzername mit Realm (fehlt er, wird @pam ergänzt)."""
    u = (p.get("user") or "root").strip()
    if "@" not in u.split("!")[0]:
        u = u.split("!")[0] + "@pam" + ("!" + u.split("!", 1)[1] if "!" in u else "")
    return u


def _pve_http(p, method, path, data=None, headers=None):
    """Eine HTTPS-Anfrage an die Proxmox-API; 401 → PermissionError, andere Fehler → HTTP 502."""
    ctx = ssl.create_default_context()
    if not p.get("verify"):
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
    url = _pve_base(p) + path
    body_ = urllib.parse.urlencode(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body_, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, context=ctx, timeout=10) as r:
            return json.loads(r.read().decode() or "{}").get("data")
    except urllib.error.HTTPError as ex:
        if ex.code == 401:
            raise PermissionError("pve401")
        msg = ex.reason
        try:
            j = json.loads(ex.read().decode())
            msg = j.get("message") or (json.dumps(j["errors"]) if j.get("errors") else msg)
        except Exception:
            pass
        abort(502, f"Proxmox: {str(msg).strip()}")
    except (urllib.error.URLError, OSError) as ex:
        abort(502, f"Proxmox nicht erreichbar: {getattr(ex, 'reason', ex)}")


def pve_call(method, path, data=None, p=None):
    """Proxmox-API aufrufen: mit API-Token oder Ticket-Anmeldung (Ticket wird 90 min zwischengespeichert)."""
    p = p or pve_settings()
    user, pw = _pve_user(p), dec(p.get("password"))
    if "!" in user:   # API-Token: Benutzer = root@pam!tokenname, Passwort = Token-Secret
        try:
            return _pve_http(p, method, path, data, {"Authorization": f"PVEAPIToken={user}={pw}"})
        except PermissionError:
            abort(502, "Proxmox: Anmeldung fehlgeschlagen")
    key = (p.get("host"), p.get("port"), user, hashlib.sha256(pw.encode()).hexdigest())
    for attempt in (0, 1):
        with _pve_lock:
            t = _pve_ticket.get(key)
            if not t or time.time() - t[2] > 5400 or attempt:
                try:
                    r = _pve_http(p, "POST", "/access/ticket", {"username": user, "password": pw})
                except PermissionError:
                    r = None
                if not r or not r.get("ticket"):
                    _pve_ticket.pop(key, None)
                    abort(502, "Proxmox: Anmeldung fehlgeschlagen")
                t = _pve_ticket[key] = (r["ticket"], r.get("CSRFPreventionToken", ""), time.time())
        hdr = {"Cookie": "PVEAuthCookie=" + t[0]}
        if method != "GET":
            hdr["CSRFPreventionToken"] = t[1]
        try:
            return _pve_http(p, method, path, data, hdr)
        except PermissionError:
            if attempt:
                abort(502, "Proxmox: Anmeldung fehlgeschlagen")
    return None


def pve_nodes_from(res):
    """Knoten (Server) aus /cluster/resources – für die CPU-Anzeige."""
    out = []
    for r in res:
        if r.get("type") != "node":
            continue
        out.append({"node": r.get("node", ""), "status": r.get("status", "unknown"),
                    "cpu": r.get("cpu", 0) or 0, "maxcpu": r.get("maxcpu", 0) or 0,
                    "mem": r.get("mem", 0) or 0, "maxmem": r.get("maxmem", 0) or 0})
    out.sort(key=lambda x: x["node"])
    return out


def pve_guests(p=None, res=None):
    """VMs und LXC-Container aus /cluster/resources."""
    if res is None:
        res = pve_call("GET", "/cluster/resources?type=vm", p=p) or []
    out = []
    for r in res:
        if r.get("type") not in ("qemu", "lxc"):
            continue
        out.append({
            "vmid": int(r.get("vmid", 0)), "name": r.get("name") or "", "node": r.get("node", ""),
            "type": r["type"], "status": r.get("status", "unknown"), "template": bool(r.get("template")),
            "uptime": r.get("uptime", 0), "cpu": r.get("cpu", 0), "maxcpu": r.get("maxcpu", 0),
            "mem": r.get("mem", 0), "maxmem": r.get("maxmem", 0), "lock": r.get("lock", ""),
        })
    out.sort(key=lambda x: x["vmid"])
    return out


def pve_public(p):
    """Proxmox-Einstellungen für den Browser (ohne Passwort)."""
    return {"host": p.get("host", ""), "port": int(p.get("port") or 8006), "user": p.get("user", "root@pam"),
            "has_password": bool(p.get("password")), "verify": bool(p.get("verify")),
            "label": p.get("label", "name"), "show": p.get("show", {}), "enabled": bool(p.get("host")),
            "cpu": bool(p.get("cpu"))}


@app.get("/api/pve/config")
def pve_config_get():
    """Proxmox-Einstellungen lesen."""
    return jsonify(pve_public(pve_settings()))


@app.post("/api/pve/config")
def pve_config_set():
    """Proxmox-Einstellungen speichern (Passwort verschlüsselt)."""
    d = body()
    cfg = load_cfg()
    p = cfg.setdefault("proxmox", {})
    for k in ("host", "user"):
        if k in d:
            p[k] = str(d[k]).strip()
    if "port" in d:
        p["port"] = int(d.get("port") or 8006)
    if "verify" in d:
        p["verify"] = bool(d["verify"])
    if "cpu" in d:
        p["cpu"] = bool(d["cpu"])
    if d.get("label") in ("name", "id"):
        p["label"] = d["label"]
    if d.get("password"):
        p["password"] = enc(d["password"])
    if d.get("clear_password"):
        p.pop("password", None)
    if isinstance(d.get("show"), dict):
        p["show"] = {str(int(k)): bool(v) for k, v in d["show"].items() if v}
    save_cfg(cfg)
    return jsonify(pve_public(p))


@app.get("/api/pve/all")
def pve_all():
    """Alle VMs/LXC für die Auswahl in der Config."""
    p = pve_settings()
    return jsonify(guests=pve_guests(p), show=p.get("show", {}))


@app.get("/api/pve")
def pve_bar():
    """Nur die in der Config angehakten Maschinen – für die obere Leiste."""
    p = pve_settings()
    if not p.get("host"):
        return jsonify(enabled=False, guests=[])
    show = p.get("show", {})
    want_cpu = bool(p.get("cpu"))
    if not show and not want_cpu:
        return jsonify(enabled=True, guests=[], label=p.get("label", "name"))
    try:
        # Ein Aufruf liefert VMs/LXC und Knoten (für die CPU-Last)
        res = pve_call("GET", "/cluster/resources", p=p) or []
        g = [x for x in pve_guests(p, res) if show.get(str(x["vmid"]))]
        nodes = pve_nodes_from(res) if want_cpu else []
    except Exception as ex:
        desc = getattr(ex, "description", None) or str(ex)
        return jsonify(enabled=True, guests=[], error=tr(desc), label=p.get("label", "name"), cpu=want_cpu)
    for x in g:
        b = pve_backup_state(p, x)
        if b:
            x["backup"] = b
    return jsonify(enabled=True, guests=g, nodes=nodes, cpu=want_cpu, label=p.get("label", "name"))


_pve_backups = {}   # vmid -> {node, upid, started, finished, ok, msg}


def pve_backup_state(p, g):
    """Backup-Zustand einer Maschine: laufend, gerade beendet (10 min lang) oder None.

    Läuft ein Backup, das nicht von hier gestartet wurde, ist es an der Sperre „backup“ erkennbar."""
    b = _pve_backups.get(g["vmid"])
    if b and not b["finished"]:
        try:
            r = pve_call("GET", f"/nodes/{b['node']}/tasks/{urllib.parse.quote(b['upid'], safe='')}/status", p=p) or {}
        except Exception:
            r = {}   # kurz nicht erreichbar → beim nächsten Mal wieder fragen
        if r.get("status") == "stopped":
            msg = str(r.get("exitstatus") or "")
            b.update(finished=time.time(), ok=msg == "OK" or msg.startswith("WARNINGS"), msg=msg)
    if b and b["finished"] and time.time() - b["finished"] > 600:
        _pve_backups.pop(g["vmid"], None)
        b = None
    if b:
        return {"running": not b["finished"], "upid": b["upid"], "started": b["started"],
                "ok": b["ok"], "msg": b["msg"]}
    if g.get("lock") == "backup":
        return {"running": True, "upid": "", "started": None, "ok": None, "msg": ""}
    return None


@app.get("/api/pve/storages")
def pve_storages():
    """Speicher eines Knotens, auf denen Backups abgelegt werden können."""
    node = request.args.get("node", "")
    if not re.fullmatch(r"[A-Za-z0-9._-]+", node):
        abort(400, "Ungültige Proxmox-Aktion")
    res = pve_call("GET", f"/nodes/{node}/storage?content=backup&enabled=1") or []
    out = [{"storage": r["storage"], "type": r.get("type", ""), "avail": r.get("avail") or 0,
            "total": r.get("total") or 0} for r in res if r.get("storage") and r.get("active", 1)]
    if not out:
        abort(404, "Kein Proxmox-Speicher für Backups gefunden")
    return jsonify(storages=sorted(out, key=lambda x: x["storage"]))


@app.post("/api/pve/backup")
def pve_backup():
    """Backup (vzdump) einer VM/LXC starten. Alte Backups bleiben unangetastet (remove=0).

    Modus „snapshot“: ist die Maschine aus, sichert Proxmox sie direkt; wurde sie inzwischen
    gestartet, wird sie dafür nicht heruntergefahren."""
    d = body()
    node, storage, vmid = str(d.get("node", "")), str(d.get("storage", "")), int(d["vmid"])
    if not re.fullmatch(r"[A-Za-z0-9._-]+", node):
        abort(400, "Ungültige Proxmox-Aktion")
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9._-]*", storage):
        abort(400, "Ungültiger Backup-Speicher")
    b = _pve_backups.get(vmid)
    if b and not b["finished"]:
        abort(409, "Für diese Maschine läuft schon ein Backup")
    upid = pve_call("POST", f"/nodes/{node}/vzdump",
                    {"vmid": vmid, "storage": storage, "mode": "snapshot", "compress": "zstd", "remove": 0})
    _pve_backups[vmid] = {"node": node, "upid": str(upid), "started": time.time(),
                          "finished": None, "ok": None, "msg": ""}
    return jsonify(ok=True, upid=upid)


@app.post("/api/pve/action")
def pve_action():
    """VM/LXC starten, herunterfahren, neu starten oder hart ausschalten."""
    d = body()
    act = d.get("action")
    typ = d.get("type")
    node = str(d.get("node", ""))
    if act not in ("start", "shutdown", "reboot", "stop") or typ not in ("qemu", "lxc") \
            or not re.fullmatch(r"[A-Za-z0-9._-]+", node):
        abort(400, "Ungültige Proxmox-Aktion")
    vmid = int(d["vmid"])
    upid = pve_call("POST", f"/nodes/{node}/{typ}/{vmid}/status/{act}", {})
    return jsonify(ok=True, upid=upid)


# --- Archive: anzeigen, entpacken, packen
ARCH_RE = [
    ("tar", re.compile(r"\.(tar|tar\.(gz|bz2|xz|zst|lz4|lzma|lz|z)|tgz|tbz2?|txz|tzst|tlz)$", re.I)),
    ("zip", re.compile(r"\.(zip|jar|war|apk|xpi)$", re.I)),
    ("7z", re.compile(r"\.(7z|iso)$", re.I)),
    ("rar", re.compile(r"\.rar$", re.I)),
    ("single", re.compile(r"\.(gz|bz2|xz|zst|lz4|lzma)$", re.I)),
]
SINGLE_DEC = {"gz": "gzip -dc", "bz2": "bzip2 -dc", "xz": "xz -dc", "lzma": "xz -dc", "zst": "zstd -dc",
              "lz4": "lz4 -dc"}
PACK_FMT = {"tar": "tar", "tar.gz": "tar", "tar.bz2": "tar", "tar.xz": "tar", "tar.zst": "tar",
            "zip": "zip", "7z": "7z"}
_tools_cache = {}


def arch_kind(name):
    """Archivtyp anhand des Namens: "tar", "zip", "7z", "rar", "single" (nur komprimiert) oder None."""
    for k, rx in ARCH_RE:
        if rx.search(name):
            return k
    return None


def host_tools(c, hid):
    """Welche Packprogramme gibt es auf dem Rechner? (5 min zwischengespeichert)"""
    t = _tools_cache.get(hid)
    if t and time.time() - t[1] < 300:
        return t[0]
    _, out, _ = c.run("for t in tar gzip bzip2 xz zstd lz4 zip unzip 7z 7zz 7za 7zr unrar python3; do "
                      "command -v $t >/dev/null 2>&1 && echo $t; done", timeout=20)
    tools = set(out.split())
    _tools_cache[hid] = (tools, time.time())
    return tools


def seven_bin(tools):
    """Name des vorhandenen 7-Zip-Programms (7zz, 7z, 7za oder 7zr)."""
    for b in ("7zz", "7z", "7za", "7zr"):
        if b in tools:
            return b
    return None


def need_tool(ok, name):
    """Fehlt ein Programm, mit verständlicher Meldung abbrechen (HTTP 501)."""
    if not ok:
        abort(501, f"Auf dem Rechner fehlt {name} – bitte installieren")


@app.get("/api/archive/tools")
def archive_tools():
    """Verfügbare Programme und daraus mögliche Pack-Formate."""
    hid = request.args["host"]
    c = conn(hid)
    t = host_tools(c, hid)
    s7 = seven_bin(t)
    fmts = {"tar": "tar" in t, "tar.gz": "tar" in t and "gzip" in t, "tar.bz2": "tar" in t and "bzip2" in t,
            "tar.xz": "tar" in t and "xz" in t, "tar.zst": "tar" in t and "zstd" in t,
            "zip": "zip" in t or "python3" in t or bool(s7), "7z": bool(s7)}
    return jsonify(tools=sorted(t), pack=fmts)


def _zip_entries(sftp, path):
    """Inhalt eines ZIP – direkt per SFTP gelesen (nur das Inhaltsverzeichnis am Dateiende)."""
    import zipfile
    f = sftp.open(path, "rb")
    try:
        z = zipfile.ZipFile(f)
        out = []
        for i in z.infolist()[:50000]:
            y, mo, dd, hh, mi, ss = i.date_time
            out.append({"name": i.filename, "dir": i.is_dir(), "size": i.file_size, "csize": i.compress_size,
                        "mtime": time.mktime((y, mo, dd, hh, mi, ss, 0, 0, -1)) if y > 1980 else 0})
        return out
    finally:
        f.close()


TAR_LINE = re.compile(r"^(\S{10})\s+(\S+)\s+(\d+|\d+,\s*\d+)\s+(\d{4}-\d\d-\d\d)\s+(\d\d:\d\d(?::\d\d)?)\s(.*)$")


def _tar_entries(c, path):
    """Inhalt eines tar-Archivs über "tar -tvf" auf dem Rechner."""
    q = shlex.quote(path)
    code, out, err = c.run(f"LC_ALL=C.UTF-8 tar --quoting-style=literal --full-time -tvf {q} 2>&1 || "
                           f"LC_ALL=C.UTF-8 tar -tvf {q}", timeout=600)
    out_l = []
    for ln in out.splitlines():
        m = TAR_LINE.match(ln)
        if not m:
            continue
        perms, _, size, dt, tm, name = m.groups()
        if perms[0] in "lh":
            name = re.split(r" -> | link to ", name)[0]
        try:
            mt = time.mktime(time.strptime(dt + " " + (tm + ":00" if len(tm) == 5 else tm[:8]),
                                           "%Y-%m-%d %H:%M:%S"))
        except ValueError:
            mt = 0
        out_l.append({"name": name, "dir": perms[0] == "d", "size": int(size) if size.isdigit() else 0,
                      "mtime": mt, "perms": perms})
        if len(out_l) >= 50000:
            break
    if not out_l and code != 0:
        abort(502, (err or out).strip()[-400:] or "Archiv konnte nicht gelesen werden")
    return out_l


def _7z_entries(c, tools, path):
    """Inhalt von 7z/rar/iso über "7z l -slt" (oder "unrar lb") auf dem Rechner."""
    b = seven_bin(tools)
    if not b and "unrar" in tools and arch_kind(path) == "rar":
        _, out, _ = c.run(f"unrar lb {shlex.quote(path)}", timeout=300)
        return [{"name": n, "dir": False, "size": 0, "mtime": 0} for n in out.splitlines() if n]
    need_tool(b, "7z (Paket 7zip oder p7zip-full)")
    code, out, err = c.run(f"LC_ALL=C.UTF-8 {b} l -slt -p- -- {shlex.quote(path)}", timeout=600)
    if code not in (0, 1) and "----------" not in out:
        abort(502, (err or out).strip()[-400:] or "Archiv konnte nicht gelesen werden")
    body_ = out.split("\n----------\n", 1)[-1]
    res = []
    for block in body_.split("\n\n"):
        kv = {}
        for ln in block.splitlines():
            if " = " in ln:
                k, v = ln.split(" = ", 1)
                kv[k.strip()] = v
        if "Path" not in kv:
            continue
        isdir = kv.get("Folder") == "+" or kv.get("Attributes", "").startswith("D")
        try:
            mt = time.mktime(time.strptime(kv.get("Modified", "")[:19], "%Y-%m-%d %H:%M:%S"))
        except ValueError:
            mt = 0
        res.append({"name": kv["Path"] + ("/" if isdir else ""), "dir": isdir,
                    "size": int(kv.get("Size") or 0), "mtime": mt})
        if len(res) >= 50000:
            break
    return res


@app.get("/api/archive/list")
def archive_list():
    """Archivinhalt auflisten."""
    hid, path = request.args["host"], request.args["path"]
    kind = arch_kind(path)
    if not kind:
        abort(400, "Kein unterstütztes Archiv")
    c = conn(hid)
    if kind == "zip":
        sftp = c.sftp()
        try:
            entries = _zip_entries(sftp, path)
        except Exception as ex:
            if isinstance(ex, (FileNotFoundError, PermissionError)):
                raise
            abort(502, f"{tr('Archiv konnte nicht gelesen werden')}: {ex}")
        finally:
            sftp.close()
    elif kind == "tar":
        entries = _tar_entries(c, path)
    elif kind in ("7z", "rar"):
        entries = _7z_entries(c, host_tools(c, hid), path)
    else:
        base = posixpath.basename(path).rsplit(".", 1)[0]
        sftp = c.sftp()
        try:
            a = sftp.stat(path)
        finally:
            sftp.close()
        entries = [{"name": base, "dir": False, "size": a.st_size, "mtime": a.st_mtime, "packed": True}]
    for e in entries:
        while e["name"].startswith("./"):
            e["name"] = e["name"][2:]
    entries = [e for e in entries if e["name"] not in ("", ".", "./")]
    return jsonify(kind=kind, entries=entries, truncated=len(entries) >= 50000)


def _glob_esc(s):
    """Platzhalterzeichen für unzip-Muster maskieren."""
    return re.sub(r"([\[\]*?\\])", r"\\\1", s)


def job_extract(j, hid, path, dst, members, conflict):
    """Archiv auf dem Rechner entpacken (ganz oder ausgewählte Einträge)."""
    c = conn(hid)
    kind = arch_kind(path)
    tools = host_tools(c, hid)
    q = shlex.quote
    j["indeterminate"] = True
    j["current"] = posixpath.basename(path)
    over = conflict != "skip"
    mk = f"mkdir -p -- {q(dst)} && "
    if kind == "tar":
        need_tool("tar" in tools, "tar")
        m = " ".join(q(x.rstrip("/")) for x in members)
        cmd = mk + f"tar -x {'' if over else '--skip-old-files '}-f {q(path)} -C {q(dst)}" + (f" -- {m}" if m else "")
    elif kind == "zip":
        if "unzip" in tools:
            pats = []
            for x in members:
                pats.append(_glob_esc(x) + ("*" if x.endswith("/") else ""))
            m = " ".join(q(x) for x in pats)
            cmd = mk + f"unzip -q {'-o' if over else '-n'} {q(path)}" + (f" {m}" if m else "") + f" -d {q(dst)}"
        elif "python3" in tools:
            script = ("import zipfile,sys,os\nz=zipfile.ZipFile(sys.argv[1]);d=sys.argv[2];o=sys.argv[3]=='1';"
                      "m=sys.argv[4:]\nfor i in z.infolist():\n"
                      " if m and not any(i.filename==x or (x.endswith('/') and i.filename.startswith(x)) for x in m):"
                      " continue\n"
                      " t=os.path.join(d,i.filename)\n"
                      " if not o and os.path.exists(t): continue\n"
                      " z.extract(i,d)\n")
            cmd = mk + f"python3 -c {q(script)} {q(path)} {q(dst)} {'1' if over else '0'} " + \
                " ".join(q(x) for x in members)
        elif seven_bin(tools):
            kind = "7z"
        else:
            need_tool(False, "unzip")
    if kind in ("7z", "rar"):
        b = seven_bin(tools)
        m = " ".join(q(x.rstrip("/")) for x in members)
        if b:
            cmd = mk + f"{b} x -y -p- {'-aoa' if over else '-aos'} -o{q(dst)} -- {q(path)}" + (f" {m}" if m else "")
        else:
            need_tool(kind == "rar" and "unrar" in tools, "7z (Paket 7zip oder p7zip-full)")
            cmd = mk + f"unrar x -p- {'-o+' if over else '-o-'} {q(path)}" + (f" {m}" if m else "") + f" {q(dst + '/')}"
    elif kind == "single":
        ext = path.rsplit(".", 1)[1].lower()
        prog = SINGLE_DEC[ext]
        need_tool(prog.split()[0] in tools, prog.split()[0])
        out = posixpath.join(dst, posixpath.basename(path)[: -(len(ext) + 1)])
        test = "" if over else f"[ -e {q(out)} ] || "
        cmd = mk + test + f"{prog} -- {q(path)} > {q(out)}"
    run_cmd_checked(j, c, cmd)
    j["files"] += 1


def job_pack(j, hid, paths, dst_dir, name, fmt, overwrite):
    """Archiv auf dem Rechner erstellen (tar*, zip, 7z)."""
    c = conn(hid)
    tools = host_tools(c, hid)
    q = shlex.quote
    j["indeterminate"] = True
    base = posixpath.commonpath([posixpath.dirname(p.rstrip("/")) or "/" for p in paths])
    rels = [posixpath.relpath(p.rstrip("/"), base) for p in paths]
    out = posixpath.join(dst_dir, name)
    j["current"] = name
    pre = f"cd {q(base)} && "
    pre += f"rm -f -- {q(out)} && " if overwrite else f"! [ -e {q(out)} ] || {{ echo {q(tr('Archiv existiert bereits'))} >&2; exit 17; }}; "
    r = " ".join(q(x) for x in rels)
    if fmt.startswith("tar"):
        need_tool("tar" in tools, "tar")
        comp = {"tar": "", "tar.gz": "-z", "tar.bz2": "-j", "tar.xz": "-J", "tar.zst": "--zstd"}[fmt]
        need_tool(fmt == "tar" or {"tar.gz": "gzip", "tar.bz2": "bzip2", "tar.xz": "xz", "tar.zst": "zstd"}[fmt] in tools,
                  {"tar.gz": "gzip", "tar.bz2": "bzip2", "tar.xz": "xz", "tar.zst": "zstd"}.get(fmt, "tar"))
        cmd = pre + f"tar -c {comp} -f {q(out)} -- {r}"
    elif fmt == "zip":
        if "zip" in tools:
            cmd = pre + f"zip -q -r -y {q(out)} " + " ".join(q("./" + x) for x in rels)
        elif seven_bin(tools):
            cmd = pre + f"{seven_bin(tools)} a -tzip -y {q(out)} -- {r} >/dev/null"
        else:
            need_tool("python3" in tools, "zip")
            cmd = pre + f"python3 -m zipfile -c {q(out)} {r}"
    elif fmt == "7z":
        b = seven_bin(tools)
        need_tool(b, "7z (Paket 7zip oder p7zip-full)")
        cmd = pre + f"{b} a -t7z -y {q(out)} -- {r} >/dev/null"
    else:
        abort(400, "Ungültiges Format")
    run_cmd_checked(j, c, cmd)
    j["files"] = len(paths)


@app.post("/api/archive/extract")
def archive_extract():
    """Entpack-Auftrag starten."""
    d = body()
    hid, path = d["host"], d["path"]
    if not arch_kind(path):
        abort(400, "Kein unterstütztes Archiv")
    dst = d.get("dst") or posixpath.dirname(path)
    j = new_job("extract", f"{tr('Entpacken')}: {posixpath.basename(path)}")
    j.update(src_host=hid, dst_host=hid, src_dir=posixpath.dirname(path), dst_dir=posixpath.dirname(dst.rstrip("/")) or "/")
    j["refresh_dirs"] = [posixpath.dirname(path), dst]
    start_job(j, job_extract, hid, path, dst, [m for m in d.get("members", []) if m], d.get("conflict", "overwrite"))
    return jsonify(job=job_public(j))


@app.post("/api/archive/pack")
def archive_pack():
    """Pack-Auftrag starten."""
    d = body()
    paths = [p for p in d.get("paths", []) if p]
    if not paths:
        abort(400, "Nichts ausgewählt")
    fmt = d.get("fmt", "tar.gz")
    if fmt not in PACK_FMT:
        abort(400, "Ungültiges Format")
    name = str(d.get("name", "")).strip()
    if not name or "/" in name or name in (".", ".."):
        abort(400, "Ungültiger Name")
    dst_dir = d.get("dst_dir") or posixpath.dirname(paths[0])
    j = new_job("pack", f"{tr('Packen')}: {name}")
    j.update(src_host=d["host"], dst_host=d["host"], src_dir=posixpath.dirname(paths[0]), dst_dir=dst_dir)
    start_job(j, job_pack, d["host"], paths, dst_dir, name, fmt, bool(d.get("overwrite")))
    return jsonify(job=job_public(j))


# --- Drop Save: alles, was auf „Drop Save“ gezogen wird, landet in EINEM verschlüsselten 7z-Archiv
_dropsave_lock = threading.Lock()
DS_TMP = ".dropsave-"


def ds_settings(cfg=None):
    """Drop-Save-Einstellungen (Rechner, Archivpfad, verschlüsseltes Passwort)."""
    return (cfg or load_cfg()).get("dropsave", {})


def ds_public(d):
    """Drop-Save-Einstellungen für den Browser (ohne Passwort)."""
    return {"host": d.get("host", ""), "path": d.get("path", ""), "has_password": bool(d.get("password")),
            "enabled": bool(d.get("host") and d.get("path") and d.get("password"))}


def ds_ready():
    """Einstellungen prüfen und (Rechner-ID, Archivpfad, Passwort) liefern."""
    d = ds_settings()
    if not (d.get("host") and d.get("path") and d.get("password")):
        abort(400, "Drop Save ist nicht eingerichtet (Config → Drop Save)")
    find_host(d["host"])
    return d["host"], d["path"], dec(d["password"])


def ds_tmp_ok(arch, tmp):
    """Gehört der Zwischenordner zu Drop Save (liegt neben dem Archiv, Name .dropsave-XXXX)?"""
    t = posixpath.normpath(tmp or "")
    return posixpath.dirname(t) == posixpath.dirname(arch) and posixpath.basename(t).startswith(DS_TMP)


def ds_mktemp(c, arch):
    """Zwischenordner neben dem Archiv anlegen (Elternordner bei Bedarf mit)."""
    q = shlex.quote
    d = posixpath.dirname(arch)
    code, out, err = c.run(f"mkdir -p -- {q(d)} && mktemp -d -- {q(posixpath.join(d, DS_TMP + 'XXXXXXXX'))}", timeout=30)
    if code != 0 or not out.strip():
        raise RuntimeError(err.strip() or tr("Zwischenordner konnte nicht angelegt werden"))
    return out.strip().splitlines()[-1]


@app.get("/api/dropsave/config")
def dropsave_config_get():
    """Drop-Save-Einstellungen lesen."""
    return jsonify(ds_public(ds_settings()))


@app.post("/api/dropsave/config")
def dropsave_config_set():
    """Drop-Save-Einstellungen speichern (Passwort verschlüsselt)."""
    d = body()
    cfg = load_cfg()
    s = cfg.setdefault("dropsave", {})
    if "host" in d:
        if d["host"]:
            find_host(d["host"])
        s["host"] = str(d["host"] or "")
    if "path" in d:
        p = str(d["path"] or "").strip()
        if p and not (p.startswith("/") or p.startswith("~/")):
            abort(400, "Bitte einen vollständigen Pfad angeben (/… oder ~/…)")
        if p and not p.lower().endswith(".7z"):
            p += ".7z"
        s["path"] = p
    if d.get("password"):
        s["password"] = enc(d["password"])
    if d.get("clear"):
        cfg["dropsave"] = s = {}
    save_cfg(cfg)
    return jsonify(ds_public(s))


@app.post("/api/dropsave/tmp")
def dropsave_tmp():
    """Zwischenordner für Dateien vom eigenen PC anlegen (sie werden dorthin hochgeladen)."""
    hid, path, _ = ds_ready()
    c = conn(hid)
    sftp = c.sftp()
    try:
        arch = resolve(sftp, path)
    finally:
        sftp.close()
    return jsonify(host=hid, dir=ds_mktemp(c, arch))


def job_dropsave(j, src_hid, items, tmp):
    """Dateien/Ordner ins Drop-Save-Archiv aufnehmen (7z a, AES-256, Dateinamen verschlüsselt)."""
    hid, path, pw = ds_ready()
    c = conn(hid)
    q = shlex.quote
    tools = host_tools(c, hid)
    b = seven_bin(tools)
    if not b:
        raise RuntimeError(tr("Auf dem Rechner fehlt 7z (Paket 7zip oder p7zip-full) – bitte installieren"))
    d_sftp = c.sftp()
    cleanup = None
    try:
        arch = resolve(d_sftp, path)
        if tmp:
            if not ds_tmp_ok(arch, tmp):
                raise RuntimeError(tr("Ungültiger Zwischenordner"))
            cleanup = tmp
        elif src_hid != hid:
            # Anderer Rechner: erst in einen Zwischenordner neben dem Archiv kopieren
            cleanup = ds_mktemp(c, arch)
            s_sftp = conn(src_hid).sftp()
            try:
                for p in items:
                    j["total"] += tree_size(s_sftp, p, j)
                copied = []
                for p in items:
                    dst = posixpath.join(cleanup, posixpath.basename(p.rstrip("/")))
                    stream_copy(j, s_sftp, d_sftp, p, dst, overwrite=True)
                    copied.append(dst)
                items = copied
            finally:
                s_sftp.close()
        j["indeterminate"] = True
        groups = {}
        for p in items:
            p = p.rstrip("/") or "/"
            if p == arch or p == "/":
                j["errors"].append(f"{p}: {tr('übersprungen')}")
                continue
            groups.setdefault(posixpath.dirname(p), []).append(posixpath.basename(p))
        j["current"] = arch
        with _dropsave_lock:
            for base, names in groups.items():
                check_cancel(j)
                cmd = (f"cd {q(base)} && mkdir -p -- {q(posixpath.dirname(arch))} && "
                       f"{b} a -t7z -mhe=on -y {q('-p' + pw)} -- {q(arch)} " + " ".join(q(n) for n in names) + " >/dev/null")
                try:
                    run_cmd_checked(j, c, cmd)
                except RuntimeError as ex:
                    # Passwort nicht in Fehlermeldungen zeigen
                    msg = " ".join(x.strip() for x in str(ex).replace(pw, "***").splitlines() if x.strip())
                    raise RuntimeError(msg)
                j["files"] += len(names)
    finally:
        if cleanup and ds_tmp_ok(arch, cleanup):
            try:
                c.run(f"command rm -rf -- {q(cleanup)}", timeout=120)
            except Exception:
                pass
        d_sftp.close()


def ds_open(d):
    """Für das Drop-Save-Fenster: Passwort prüfen, Verbindung, 7z-Programm und Archivpfad liefern."""
    hid, path, pw = ds_ready()
    given = str(d.get("password") or "")
    if not given or not hmac.compare_digest(given.encode(), pw.encode()):
        abort(403, "Falsches Passwort")
    c = conn(hid)
    b = seven_bin(host_tools(c, hid))
    need_tool(b, "7z (Paket 7zip oder p7zip-full)")
    sftp = c.sftp()
    try:
        arch = resolve(sftp, path)
        there = exists(sftp, arch)
    finally:
        sftp.close()
    return c, b, arch, pw, there


def ds_run(c, cmd, pw):
    """7z-Befehl ausführen; Fehler einzeilig und ohne Passwort melden."""
    code, out, err = c.run(cmd, timeout=1800)
    if code != 0:
        msg = " ".join(x.strip() for x in (err or out).replace(pw, "***").splitlines() if x.strip())
        if "Wrong password" in msg:
            abort(403, "Falsches Passwort")
        abort(502, msg[-400:] or "Archiv konnte nicht gelesen werden")
    return out


def ds_entries(c, b, arch, pw):
    """Inhalt des Drop-Save-Archivs (7z l -slt)."""
    out = ds_run(c, f"LC_ALL=C.UTF-8 {b} l -slt {shlex.quote('-p' + pw)} -- {shlex.quote(arch)}", pw)
    res = []
    for block in out.split("\n----------\n", 1)[-1].split("\n\n"):
        kv = {}
        for ln in block.splitlines():
            if " = " in ln:
                k, v = ln.split(" = ", 1)
                kv[k.strip()] = v
        if "Path" not in kv:
            continue
        isdir = kv.get("Folder") == "+" or kv.get("Attributes", "").startswith("D")
        try:
            mt = time.mktime(time.strptime(kv.get("Modified", "")[:19], "%Y-%m-%d %H:%M:%S"))
        except ValueError:
            mt = 0
        res.append({"name": kv["Path"], "dir": isdir, "size": int(kv.get("Size") or 0), "mtime": mt})
    return res


@app.post("/api/dropsave/list")
def dropsave_list():
    """Inhalt des Drop-Save-Archivs (Passwort nötig)."""
    c, b, arch, pw, there = ds_open(body())
    if not there:
        return jsonify(path=arch, exists=False, entries=[])
    with _dropsave_lock:
        ents = ds_entries(c, b, arch, pw)
    return jsonify(path=arch, exists=True, entries=ents)


@app.post("/api/dropsave/delete")
def dropsave_delete():
    """Einträge aus dem Drop-Save-Archiv löschen (Ordner mit Inhalt)."""
    d = body()
    names = [str(n).strip("/") for n in d.get("names", []) if str(n).strip("/")]
    if not names:
        abort(400, "Nichts ausgewählt")
    c, b, arch, pw, there = ds_open(d)
    if not there:
        abort(404, "Nicht gefunden: " + arch)
    q = shlex.quote
    with _dropsave_lock:
        for i in range(0, len(names), 200):
            part = names[i:i + 200]
            ds_run(c, f"{b} d -t7z -spd -y {q('-p' + pw)} -- {q(arch)} " + " ".join(q(n) for n in part) + " >/dev/null", pw)
    return jsonify(ok=True)


@app.post("/api/dropsave/rename")
def dropsave_rename():
    """Eintrag im Drop-Save-Archiv umbenennen (bei Ordnern auch alle Einträge darin)."""
    d = body()
    old = str(d.get("old", "")).strip("/")
    new = str(d.get("new", "")).strip()
    if not old or not new or "/" in new or new in (".", ".."):
        abort(400, "Ungültiger Name")
    c, b, arch, pw, there = ds_open(d)
    if not there:
        abort(404, "Nicht gefunden: " + arch)
    parent = posixpath.dirname(old)
    target = posixpath.join(parent, new) if parent else new
    if target == old:
        return jsonify(ok=True)
    q = shlex.quote
    with _dropsave_lock:
        names = [e["name"] for e in ds_entries(c, b, arch, pw)]
        if target in names:
            abort(409, "Ziel existiert bereits")
        if old not in names:
            abort(404, "Nicht gefunden: " + old)
        pairs = [(n, target + n[len(old):]) for n in names if n == old or n.startswith(old + "/")]
        for i in range(0, len(pairs), 200):
            args = " ".join(f"{q(a)} {q(z)}" for a, z in pairs[i:i + 200])
            ds_run(c, f"{b} rn -t7z -y {q('-p' + pw)} -- {q(arch)} {args} >/dev/null", pw)
    return jsonify(ok=True, name=target)


def ds_clean_path(p):
    """Pfad innerhalb des Archivs prüfen und normalisieren ("" = oberste Ebene)."""
    parts = [x for x in str(p or "").split("/") if x]
    if any(x in (".", "..") for x in parts):
        abort(400, "Ungültiger Name")
    return "/".join(parts)


@app.post("/api/dropsave/mkdir")
def dropsave_mkdir():
    """Neuen (leeren) Ordner im Drop-Save-Archiv anlegen: leeren Ordner in einem
    Zwischenordner erzeugen und mit seinem relativen Pfad ins Archiv aufnehmen."""
    d = body()
    parent = ds_clean_path(d.get("parent"))
    name = str(d.get("name", "")).strip()
    if not name or "/" in name or name in (".", ".."):
        abort(400, "Ungültiger Name")
    target = f"{parent}/{name}" if parent else name
    c, b, arch, pw, there = ds_open(d)
    q = shlex.quote
    with _dropsave_lock:
        if there and target in {e["name"] for e in ds_entries(c, b, arch, pw)}:
            abort(409, "Ordner existiert bereits")
        code, out, err = c.run("mktemp -d -t sfc-ds-XXXXXXXX", timeout=30)
        tmp = (out or "").strip().splitlines()[-1] if code == 0 and out.strip() else ""
        if not tmp.startswith("/") or "sfc-ds-" not in tmp:
            abort(502, (err or "").strip() or "Zwischenordner konnte nicht angelegt werden")
        try:
            ds_run(c, f"mkdir -p -- {q(posixpath.join(tmp, target))} && cd {q(tmp)} && mkdir -p -- {q(posixpath.dirname(arch))} && "
                      f"{b} a -t7z -mhe=on -y {q('-p' + pw)} -- {q(arch)} {q(target)} >/dev/null", pw)
        finally:
            c.run(f"command rm -rf -- {q(tmp)}", timeout=60)
    return jsonify(ok=True, name=target)


@app.post("/api/dropsave/move")
def dropsave_move():
    """Einträge im Drop-Save-Archiv in einen anderen Ordner des Archivs verschieben
    (dest "" = oberste Ebene); Ordner samt Inhalt."""
    d = body()
    names = [ds_clean_path(n) for n in d.get("names", [])]
    names = [n for n in names if n]
    dest = ds_clean_path(d.get("dest"))
    if not names:
        abort(400, "Nichts ausgewählt")
    c, b, arch, pw, there = ds_open(d)
    if not there:
        abort(404, "Nicht gefunden: " + arch)
    q = shlex.quote
    with _dropsave_lock:
        all_names = [e["name"] for e in ds_entries(c, b, arch, pw)]
        have = set(all_names)
        pairs, moved = [], 0
        for old in names:
            if old not in have:
                abort(404, "Nicht gefunden: " + old)
            if dest == old or dest.startswith(old + "/"):
                abort(400, "Ein Ordner kann nicht in sich selbst verschoben werden")
            if posixpath.dirname(old) == dest:
                continue
            target = posixpath.join(dest, posixpath.basename(old)) if dest else posixpath.basename(old)
            if target in have:
                abort(409, "Ziel existiert bereits")
            pairs += [(n, target + n[len(old):]) for n in all_names if n == old or n.startswith(old + "/")]
            moved += 1
        for i in range(0, len(pairs), 200):
            args = " ".join(f"{q(a)} {q(z)}" for a, z in pairs[i:i + 200])
            ds_run(c, f"{b} rn -t7z -y {q('-p' + pw)} -- {q(arch)} {args} >/dev/null", pw)
    return jsonify(ok=True, moved=moved)


@app.post("/api/dropsave")
def dropsave():
    """Drop-Save-Auftrag starten: items vom Rechner src_host (oder hochgeladen nach tmp)."""
    d = body()
    items = [p for p in d.get("items", []) if p]
    if not items:
        abort(400, "Nichts ausgewählt")
    hid, path, _ = ds_ready()
    names = ", ".join(posixpath.basename(p.rstrip("/")) for p in items[:3]) + (" …" if len(items) > 3 else "")
    j = new_job("dropsave", f"Drop Save: {names}")
    src = d.get("src_host") or hid
    j.update(src_host=src, dst_host=hid, src_dir=posixpath.dirname(items[0].rstrip("/")),
             dst_dir=posixpath.dirname(path))
    start_job(j, job_dropsave, src, items, d.get("tmp") or None)
    return jsonify(job=job_public(j))


@app.get("/api/archive/cat")
def archive_cat():
    """Einzelne Datei aus einem Archiv anzeigen (max. 20 MB)."""
    import mimetypes
    hid, path, member = request.args["host"], request.args["path"], request.args["member"]
    limit = 20 * 1024 * 1024
    kind = arch_kind(path)
    c = conn(hid)
    if kind == "zip":
        import zipfile
        sftp = c.sftp()
        try:
            f = sftp.open(path, "rb")
            z = zipfile.ZipFile(f)
            info = z.getinfo(member)
            if info.file_size > limit:
                abort(413, "Datei zu groß für die Vorschau")
            data = z.read(info)
            f.close()
        finally:
            sftp.close()
    else:
        q = shlex.quote
        tools = host_tools(c, hid)
        if kind == "tar":
            cmd = f"tar -xOf {q(path)} -- {q(member)}"
        elif kind in ("7z", "rar"):
            b = seven_bin(tools)
            need_tool(b, "7z")
            cmd = f"{b} e -so -p- -- {q(path)} {q(member)}"
        elif kind == "single":
            ext = path.rsplit(".", 1)[1].lower()
            cmd = f"{SINGLE_DEC[ext]} -- {q(path)}"
        else:
            abort(400, "Kein unterstütztes Archiv")
        ch = c.open_channel()
        ch.settimeout(120)
        ch.exec_command(wrap(cmd + f" | head -c {limit + 1}"))
        buf = bytearray()
        while True:
            b = ch.recv(CHUNK)
            if not b:
                break
            buf += b
        ch.close()
        i = buf.find(MARK)
        data = bytes(buf[i + len(MARK):] if i >= 0 else buf)
        if len(data) > limit:
            abort(413, "Datei zu groß für die Vorschau")
    mt = mimetypes.guess_type(member)[0] or "application/octet-stream"
    if b"\0" not in data[:8192] and not mt.startswith(("image/", "video/", "audio/")) and mt != "application/pdf":
        mt = "text/plain; charset=utf-8"
    return Response(data, mimetype=mt, headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
                                                "Content-Security-Policy": "sandbox"})


# ---------------------------------------------------------------- Notizen
# Notizen liegen in notes.json im Datenordner. Auf Wunsch wird der Text mit einem eigenen
# Passwort verschlüsselt (PBKDF2-SHA256, 390000 Runden → Fernet-Schlüssel). Das Passwort wird
# nirgends gespeichert – ohne Passwort ist der Text nicht wiederherstellbar. Titel und Farben
# bleiben lesbar, damit die Liste ohne Passwort angezeigt werden kann.
NOTES_FILE = os.path.join(DATA_DIR, "notes.json")
_notes_lock = threading.Lock()
NOTE_ROUNDS = 390000


def notes_load():
    """Alle Notizen (Liste von Dicts)."""
    try:
        with open(NOTES_FILE, encoding="utf-8") as f:
            return json.load(f).get("notes", [])
    except (OSError, ValueError):
        return []


def notes_save(notes):
    """Notizen atomar schreiben (0600)."""
    tmp = NOTES_FILE + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump({"notes": notes}, f, ensure_ascii=False, indent=1)
    os.replace(tmp, NOTES_FILE)


def note_key(pw, salt):
    """Fernet-Schlüssel aus Notiz-Passwort und Salz ableiten."""
    import base64
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=NOTE_ROUNDS)
    return Fernet(base64.urlsafe_b64encode(kdf.derive(pw.encode("utf-8"))))


def note_public(n):
    """Notiz für die Oberfläche (verschlüsselter Text bleibt draußen)."""
    r = {k: n.get(k) for k in ("id", "title", "fg", "bg", "size", "mtime", "enc")}
    if not n.get("enc"):
        r["text"] = n.get("text", "")
    return r


@app.get("/api/notes")
def notes_list():
    """Alle Notizen, neueste zuerst."""
    return jsonify(notes=[note_public(n) for n in sorted(notes_load(), key=lambda n: -n.get("mtime", 0))])


@app.post("/api/notes")
def notes_put():
    """Notiz anlegen/speichern; encrypt=true + password → Text verschlüsselt ablegen."""
    import base64
    d = body()
    note = {
        "id": d.get("id") or uuid.uuid4().hex[:12],
        "title": str(d.get("title") or "").strip()[:200] or time.strftime("%d.%m.%Y %H:%M"),
        "fg": str(d.get("fg") or "#000000")[:20],
        "bg": str(d.get("bg") or "#ffeb3b")[:20],
        "size": max(8, min(72, int(d.get("size") or 18))),
        "mtime": time.time(),
        "enc": bool(d.get("encrypt")),
    }
    text = str(d.get("text") or "")
    if note["enc"]:
        pw = str(d.get("password") or "")
        if not pw:
            abort(400, "Passwort fehlt")
        if Fernet is None:
            abort(500, "python3-cryptography fehlt")
        salt = os.urandom(16)
        note["salt"] = base64.b64encode(salt).decode()
        note["data"] = note_key(pw, salt).encrypt(text.encode("utf-8")).decode()
    else:
        note["text"] = text
    with _notes_lock:
        notes = [n for n in notes_load() if n.get("id") != note["id"]]
        notes.append(note)
        notes_save(notes)
    return jsonify(note=note_public(note))


@app.post("/api/notes/<nid>/unlock")
def notes_unlock(nid):
    """Verschlüsselte Notiz mit Passwort öffnen → Text."""
    import base64
    n = next((x for x in notes_load() if x.get("id") == nid), None)
    if not n:
        abort(404, "Notiz nicht gefunden")
    if not n.get("enc"):
        return jsonify(text=n.get("text", ""))
    try:
        text = note_key(str(body().get("password") or ""), base64.b64decode(n["salt"])).decrypt(n["data"].encode())
    except Exception:
        return jsonify(error=tr("Falsches Passwort")), 403
    return jsonify(text=text.decode("utf-8"))


@app.post("/api/notes/<nid>/delete")
def notes_delete(nid):
    """Notiz löschen."""
    with _notes_lock:
        notes_save([n for n in notes_load() if n.get("id") != nid])
    return jsonify(ok=True)


# ---------------------------------------------------------------- Systeminfo
# Ein POSIX-sh-Skript sammelt alles in einem Rutsch; jeder Abschnitt beginnt mit "@@name".
# Fehlende Programme ergeben leere Abschnitte (läuft so auch auf kleinen Systemen mit busybox).
INFO_SCRIPT = r"""
LC_ALL=C; export LC_ALL
PATH="$PATH:/usr/sbin:/sbin"; export PATH
have() { command -v "$1" >/dev/null 2>&1; }
# Befehle, die hängen können (z. B. df bei totem NFS), nach 6 s abbrechen
lim() { if have timeout; then timeout 6 "$@"; else "$@"; fi; }
cpu1=$(head -n1 /proc/stat)
echo @@sys
echo "host=$(hostname 2>/dev/null || cat /proc/sys/kernel/hostname)"
( . /etc/os-release 2>/dev/null; echo "os=$PRETTY_NAME" )
echo "debian=$(cat /etc/debian_version 2>/dev/null)"
echo "kernel=$(uname -r)"
echo "arch=$(uname -m)"
echo "virt=$(have systemd-detect-virt && systemd-detect-virt 2>/dev/null)"
echo "vendor=$(cat /sys/class/dmi/id/sys_vendor 2>/dev/null) $(cat /sys/class/dmi/id/product_name 2>/dev/null)"
echo "model=$(tr -d '\000' < /proc/device-tree/model 2>/dev/null)"
echo "uptime=$(cut -d' ' -f1 /proc/uptime)"
echo "time=$(date '+%d.%m.%Y %H:%M:%S %Z')"
echo "me=$(id -un) (uid $(id -u))"
echo "shell=$SHELL"
echo "load=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "cores=$(grep -c '^processor' /proc/cpuinfo)"
echo "cpu=$(sed -n 's/^\(model name\|Hardware\|cpu model\)[[:space:]]*:[[:space:]]*//p' /proc/cpuinfo | head -n1)"
have lscpu && lscpu 2>/dev/null | sed -n 's/^Model name:[[:space:]]*/cpu2=/p; s/^CPU max MHz:[[:space:]]*/mhz=/p' 
echo @@mem
cat /proc/meminfo | head -n 60
echo @@temp
for z in /sys/class/thermal/thermal_zone*; do [ -r "$z/temp" ] && echo "$(cat "$z/type" 2>/dev/null)|$(cat "$z/temp" 2>/dev/null)"; done
for h in /sys/class/hwmon/hwmon*; do n=$(cat "$h/name" 2>/dev/null); case "$n" in coretemp|k10temp|nvme|drivetemp|cpu_thermal) [ -r "$h/temp1_input" ] && echo "$n|$(cat "$h/temp1_input" 2>/dev/null)";; esac; done
echo @@df
if df -PT / >/dev/null 2>&1; then lim df -PTk 2>/dev/null; else lim df -Pk 2>/dev/null | awk '{print $1, "-", $2, $3, $4, $5, $6}'; fi
echo @@disk
have lsblk && lim lsblk -dbP -o NAME,SIZE,ROTA,TYPE,TRAN,MODEL 2>/dev/null
echo @@net
have ip && { ip -o addr show 2>/dev/null | awk '$3=="inet"||$3=="inet6"{print $2, $4}'; ip route 2>/dev/null | sed -n 's/^default via \([^ ]*\) dev \([^ ]*\).*/gw \1 \2/p'; }
sed -n 's/^nameserver[[:space:]]*/dns /p' /etc/resolv.conf 2>/dev/null
echo @@who
have who && who 2>/dev/null
echo @@users
awk -F: '($3==0||$3>=1000)&&$3<65000&&$7!~/(nologin|false|sync)$/{print $1"|"$3"|"$6"|"$7}' /etc/passwd
echo @@svc
have systemctl && lim systemctl list-units --type=service --state=running --no-legend --no-pager --plain 2>/dev/null | awk '{n=$1; $1=$2=$3=$4=""; sub(/^ +/,""); print n"|"$0}'
echo @@failed
have systemctl && lim systemctl list-units --state=failed --no-legend --no-pager --plain 2>/dev/null | awk '{n=$1; $1=$2=$3=$4=""; sub(/^ +/,""); print n"|"$0}'
echo @@ports
have ss && lim ss -H -tulnp 2>/dev/null | awk '{p=""; for(i=7;i<=NF;i++)p=p $i; print $1"|"$5"|"p}'
echo @@docker
have docker && lim docker ps --format '{{.Names}}|{{.Image}}|{{.Status}}' 2>/dev/null
echo @@top
ps -eo pid,user,pcpu,pmem,comm --sort=-pcpu 2>/dev/null | head -n 11
sleep 1
echo @@stat
echo "$cpu1"
head -n1 /proc/stat
echo @@end
"""
# Dateisysteme ohne eigenen Speicherplatz nicht anzeigen
INFO_SKIP_FS = {"tmpfs", "devtmpfs", "squashfs", "efivarfs", "ramfs", "overlay", "fuse.lxcfs", "iso9660"}


def info_parse(out):
    """Ausgabe von INFO_SCRIPT in ein Dict für den Browser umwandeln."""
    sec, cur = {}, None
    for line in out.splitlines():
        if line.startswith("@@"):
            cur = sec.setdefault(line[2:], [])
        elif cur is not None and line.strip():
            cur.append(line.rstrip())
    get = lambda n: sec.get(n, [])
    s = {}
    for line in get("sys"):
        k, _, v = line.partition("=")
        if v.strip():
            s[k] = v.strip()
    s["cpu"] = s.pop("cpu2", None) or s.get("cpu") or s.get("arch", "")
    mem = {}
    for line in get("mem"):
        m = re.match(r"(\w+):\s+(\d+)", line)
        if m:
            mem[m[1]] = int(m[2]) * 1024
    total = mem.get("MemTotal", 0)
    avail = mem.get("MemAvailable", mem.get("MemFree", 0) + mem.get("Buffers", 0) + mem.get("Cached", 0))
    # CPU-Last aus zwei Messungen von /proc/stat
    pct = None
    try:
        a, b = [[int(x) for x in line.split()[1:9]] for line in get("stat")[:2]]
        dt = sum(b) - sum(a)
        pct = round(100 * (1 - (b[3] + b[4] - a[3] - a[4]) / dt)) if dt > 0 else 0
    except (ValueError, IndexError):
        pass
    temps = {}
    for line in get("temp"):
        n, _, v = line.rpartition("|")
        if re.fullmatch(r"-?\d+", v) and 0 < int(v) < 150000:
            temps[n] = max(temps.get(n, 0), round(int(v) / 1000))
    fs, seen = [], set()
    for line in get("df"):
        f = line.split(None, 6)
        if len(f) < 7 or not f[2].isdigit() or f[1] in INFO_SKIP_FS or int(f[2]) == 0 or f[6].startswith("/boot/efi"):
            continue
        if (f[0], f[2]) in seen:   # dasselbe Laufwerk mehrfach eingehängt (bind mount)
            continue
        seen.add((f[0], f[2]))
        fs.append({"dev": f[0], "type": f[1], "total": int(f[2]) * 1024, "used": int(f[3]) * 1024,
                   "free": int(f[4]) * 1024, "mount": f[6]})
    disks = []
    for line in get("disk"):
        d = dict(re.findall(r'(\w+)="([^"]*)"', line))
        if d.get("TYPE") == "disk" and d.get("SIZE", "0") != "0" and not re.match(r"(zram|ram|nbd)", d["NAME"]):
            disks.append({"name": d["NAME"], "size": int(d["SIZE"]), "hdd": d.get("ROTA") == "1",
                          "tran": d.get("TRAN", ""), "model": d.get("MODEL", "").strip()})
    net, gw, dns = {}, [], []
    for line in get("net"):
        f = line.split()
        if f[0] == "gw":
            gw.append(" · ".join(f[1:]))
        elif f[0] == "dns":
            dns.append(f[1] if len(f) > 1 else "")
        elif len(f) == 2 and f[0] != "lo" and not f[1].startswith("fe80"):
            net.setdefault(f[0], []).append(f[1])
    ports = {}
    for line in get("ports"):
        f = line.split("|", 2)
        if len(f) < 3:
            continue
        addr, _, port = f[1].rpartition(":")
        prog = re.search(r'\("([^"]+)"', f[2])
        e = ports.setdefault((f[0], port), {"proto": f[0], "port": port, "prog": "", "local": True})
        e["prog"] = e["prog"] or (prog[1] if prog else "")
        if not addr.startswith(("127.", "[::1]")):
            e["local"] = False
    pairs = lambda n: [line.split("|", 1) for line in get(n) if "|" in line]
    return {
        "sys": s, "cpu_pct": pct, "temps": [{"name": k, "c": v} for k, v in temps.items()],
        "mem": {"total": total, "used": max(0, total - avail),
                "swap_total": mem.get("SwapTotal", 0), "swap_used": mem.get("SwapTotal", 0) - mem.get("SwapFree", 0)},
        "fs": fs, "disks": disks, "net": [{"dev": k, "addrs": v} for k, v in net.items()], "gw": gw, "dns": dns,
        "who": get("who"), "users": [u.split("|") for u in get("users")],
        "services": pairs("svc"), "failed": pairs("failed"),
        "ports": sorted(ports.values(), key=lambda x: (int(x["port"]) if x["port"].isdigit() else 0, x["proto"])),
        "docker": [c.split("|", 2) for c in get("docker") if c.count("|") >= 2],
        "top": [line.split(None, 4) for line in get("top")[1:]],
    }


@app.get("/api/sysinfo")
def sysinfo():
    """Systeminfo eines Rechners: CPU, Speicher, Laufwerke, Netz, Benutzer, Dienste …"""
    hid = request.args["host"]
    if is_rc(hid):
        abort(400, "rclone-Speicher haben keine Systeminfo")
    _, out, err = conn(hid).run("sh -c " + shlex.quote(INFO_SCRIPT), timeout=45)
    if "@@end" not in out:
        app.logger.warning("Systeminfo unvollständig: %s", err.strip()[:300])
        if "@@mem" not in out:
            abort(502, "Systeminfo konnte nicht gelesen werden")
    return jsonify(info_parse(out))


# ---------------------------------------------------------------- Netzwerk (Knopf „NET“)
# Alles läuft auf dem gewählten Rechner, gesucht wird also in dessen Netz – auch wenn SSH File Copy
# selbst in einem Container oder einem anderen Netz steckt. Durchsucht werden nur private IPv4-Netze,
# höchstens der /24-Bereich um den Rechner.
NET_SCRIPT = r"""
LC_ALL=C; export LC_ALL
PATH="$PATH:/usr/sbin:/sbin"; export PATH
have() { command -v "$1" >/dev/null 2>&1; }
lim() { if have timeout; then timeout 6 "$@"; else "$@"; fi; }
echo @@link
for d in /sys/class/net/*; do
  n=${d##*/}; [ "$n" = lo ] && continue
  w=; [ -d "$d/wireless" ] && w=1
  echo "$n|$(cat "$d/address" 2>/dev/null)|$(cat "$d/operstate" 2>/dev/null)|$(cat "$d/speed" 2>/dev/null)|$w|$(cat "$d/statistics/rx_bytes" 2>/dev/null)|$(cat "$d/statistics/tx_bytes" 2>/dev/null)"
done
echo @@net
have ip && { ip -o addr show 2>/dev/null | awk '$3=="inet"||$3=="inet6"{print $2, $4}'; ip route 2>/dev/null | sed -n 's/^default via \([^ ]*\) dev \([^ ]*\).*/gw \1 \2/p'; }
sed -n 's/^nameserver[[:space:]]*/dns /p' /etc/resolv.conf 2>/dev/null
echo @@dns2
have resolvectl && lim resolvectl dns 2>/dev/null | sed 's/^[^:]*://'
echo @@search
sed -n 's/^\(search\|domain\)[[:space:]]*//p' /etc/resolv.conf 2>/dev/null
echo @@ports
have ss && lim ss -H -tulnp 2>/dev/null | awk '{p=""; for(i=7;i<=NF;i++)p=p $i; print $1"|"$5"|"p}'
echo @@end
"""
# $1 = "a.b.c." (erste drei Zahlen), $2/$3 = erste und letzte Adresse. Erst alle anpingen, dann die
# Nachbartabelle lesen (dort stehen auch Geräte, die nicht auf Ping antworten), dann Namen und Hersteller.
NET_SCAN = r"""
LC_ALL=C; export LC_ALL
PATH="$PATH:/usr/sbin:/sbin"; export PATH
have() { command -v "$1" >/dev/null 2>&1; }
lim() { if have timeout; then timeout 3 "$@"; else "$@"; fi; }
echo @@ping
i=$2
while [ "$i" -le "$3" ]; do
  ( ping -c1 -W1 "$1$i" 2>/dev/null | sed -n "s/.*time[=<]\([0-9.]*\).*/$1$i \1/p" ) &
  i=$((i+1)); [ $((i % 128)) -eq 0 ] && wait
done
wait
sleep 1
N=$( { ip -4 neigh show 2>/dev/null || awk 'NR>1&&$3!="0x0"{print $1,"dev",$6,"lladdr",$4,"STALE"}' /proc/net/arp; } | grep lladdr)
echo @@neigh
echo "$N"
echo @@vendor
for m in $(echo "$N" | sed -n 's/.*lladdr \([0-9a-fA-F:]*\).*/\1/p' | sort -u); do
  o=$(echo "$m" | cut -c1-8 | tr -d : | tr a-f A-F); v=
  have systemd-hwdb && v=$(systemd-hwdb query "OUI:$o" 2>/dev/null | sed -n 's/^ID_OUI_FROM_DATABASE=//p')
  [ -z "$v" ] && for f in /usr/share/nmap/nmap-mac-prefixes /usr/share/ieee-data/oui.txt /var/lib/ieee-data/oui.txt /usr/share/misc/oui.txt; do
    [ -r "$f" ] && v=$(grep -i -m1 "^$o" "$f" | sed 's/^[^[:space:]]*[[:space:]]*\((base 16)\)\{0,1\}[[:space:]]*//') && [ -n "$v" ] && break
  done
  echo "$m|$v"
done
echo @@end
"""
NET_NAMES = r"""
PATH="$PATH:/usr/sbin:/sbin"; export PATH
have() { command -v "$1" >/dev/null 2>&1; }
lim() { if have timeout; then timeout 3 "$@"; else "$@"; fi; }
for ip in "$@"; do
  ( n=$(lim getent hosts "$ip" 2>/dev/null | awk '{$1=""; print}'); a=
    have avahi-resolve && a=$(lim avahi-resolve -a "$ip" 2>/dev/null | awk '{print $2}')
    echo "$ip|$n $a" ) &
done
wait
"""
NET_PORTS = {
    21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 80: "HTTP", 81: "HTTP", 110: "POP3", 111: "RPC",
    139: "NetBIOS", 143: "IMAP", 443: "HTTPS", 445: "SMB", 515: "LPD", 548: "AFP", 554: "RTSP", 587: "SMTP",
    631: "IPP", 873: "rsync", 993: "IMAPS", 1883: "MQTT", 2049: "NFS", 2222: "SSH", 2375: "Docker", 3000: "",
    3128: "Proxy", 3306: "MySQL", 3389: "RDP", 5000: "", 5001: "", 5432: "PostgreSQL", 5555: "adb", 5601: "",
    5900: "VNC", 5901: "VNC", 6379: "Redis", 6881: "", 7788: "SSH File Copy", 8000: "", 8006: "Proxmox", 8008: "Cast",
    8009: "Cast", 8022: "WebTerm", 8080: "HTTP", 8081: "HTTP", 8096: "Jellyfin", 8123: "Home Assistant", 8200: "DLNA",
    8443: "HTTPS", 8883: "MQTT", 8888: "HTTP", 9000: "", 9090: "", 9100: "Drucker", 9443: "HTTPS",
    10000: "Webmin", 27017: "MongoDB", 32400: "Plex", 62078: "iPhone",
}
NET_PORT_PY = r"""
import socket, sys
from concurrent.futures import ThreadPoolExecutor
ports = [int(p) for p in sys.argv[1].split(",")]
def f(a):
    s = socket.socket()
    s.settimeout(0.8)
    try:
        return a if s.connect_ex(a) == 0 else None
    except OSError:
        return None
    finally:
        s.close()
with ThreadPoolExecutor(400) as ex:
    for a in ex.map(f, [(ip, p) for p in ports for ip in sys.argv[2:]]):
        if a:
            print(a[0], a[1])
"""
NET_PORT_BASH = r"""
P=$1; shift; n=0
for p in ${P//,/ }; do for ip in "$@"; do
  ( timeout 1 bash -c "exec 3<>/dev/tcp/$ip/$p" 2>/dev/null && echo "$ip $p" ) &
  n=$((n+1)); [ $((n % 60)) -eq 0 ] && wait
done; done
wait
"""
# Virtuelle Netze (Container, VMs) nicht durchsuchen
NET_SKIP = re.compile(r"^(lo|docker|br-|veth|virbr|vnet|tap|tun|wg|tailscale|zt|fwbr|fwln|fwpr|lxc|cni|flannel)")


def net_info(c):
    """Netzwerkkarten, Gateway, DNS und eigene Ports eines Rechners."""
    _, out, _ = c.run("sh -c " + shlex.quote(NET_SCRIPT), timeout=30)
    if "@@end" not in out:
        abort(502, "Netzwerkdaten konnten nicht gelesen werden")
    d = info_parse(out)
    sec, cur = {}, None
    for line in out.splitlines():
        if line.startswith("@@"):
            cur = sec.setdefault(line[2:], [])
        elif cur is not None and line.strip():
            cur.append(line.strip())
    addrs = {x["dev"]: x["addrs"] for x in d["net"]}
    num = lambda v: int(v) if v.lstrip("-").isdigit() else 0
    links = []
    for line in sec.get("link", []):
        f = line.split("|")
        # Hilfsschnittstellen von Containern/VMs ohne Adresse weglassen
        if len(f) < 7 or (f[0] not in addrs and NET_SKIP.match(f[0])):
            continue
        links.append({"dev": f[0], "mac": f[1] if f[1] != "00:00:00:00:00:00" else "", "state": f[2],
                      "speed": max(0, num(f[3])), "wifi": f[4] == "1", "rx": num(f[5]), "tx": num(f[6]),
                      "addrs": addrs.get(f[0], [])})
    links.sort(key=lambda x: (x["state"] != "up", not x["addrs"], x["dev"]))
    # Bei systemd-resolved steht in resolv.conf nur 127.0.0.53 → die echten Server aus resolvectl dazu
    dns = list(dict.fromkeys(d["dns"] + " ".join(sec.get("dns2", [])).split()))
    return {"links": links, "gw": d["gw"], "dns": dns, "ports": d["ports"],
            "search": list(dict.fromkeys(" ".join(sec.get("search", [])).split()))}


@app.get("/api/net")
def net_get():
    """Netzwerkdaten eines Rechners (schnell, ohne Suche)."""
    if is_rc(request.args["host"]):
        abort(400, "Für rclone-Speicher nicht verfügbar")
    return jsonify(net_info(conn(request.args["host"])))


@app.get("/api/net/scan")
def net_scan():
    """Geräte im privaten Netz des Rechners: IP, MAC, Hersteller, Namen, Antwortzeit und offene Ports."""
    import ipaddress
    hid = request.args["host"]
    if is_rc(hid):
        abort(400, "Für rclone-Speicher nicht verfügbar")
    c, q = conn(hid), shlex.quote
    info = net_info(c)
    own, nets = {}, {}
    for x in info["links"]:
        for a in x["addrs"]:
            i = ipaddress.ip_interface(a)
            if i.version != 4:
                continue
            own[str(i.ip)] = x["mac"]
            if NET_SKIP.match(x["dev"]) or not i.ip.is_private or i.ip.is_link_local or i.network.prefixlen > 30:
                continue
            n = i.network if i.network.prefixlen >= 24 else ipaddress.ip_network(f"{i.ip}/24", strict=False)
            nets[str(n)] = n
    dev, vendor = {}, {}
    for n in list(nets.values())[:4]:
        base = str(n.network_address).rsplit(".", 1)[0] + "."
        lo = int(str(n.network_address).rsplit(".", 1)[1]) + 1
        _, out, _ = c.run(f"sh -c {q(NET_SCAN)} net {base} {lo} {lo + n.num_addresses - 3}", timeout=90)
        cur = ""
        for line in out.splitlines():
            f = line.split()
            if line.startswith("@@"):
                cur = line[2:]
            elif cur == "ping" and len(f) == 2:
                dev.setdefault(f[0], {}).update(up=True, ms=float(f[1]))
            elif cur == "neigh" and "lladdr" in f and f.index("lladdr") + 1 < len(f):
                try:
                    if ipaddress.ip_address(f[0]) not in n:
                        continue
                except ValueError:
                    continue
                e = dev.setdefault(f[0], {})
                e["mac"] = f[f.index("lladdr") + 1].lower()
                e["up"] = e.get("up") or f[-1] == "REACHABLE"
            elif cur == "vendor" and "|" in line:
                m, _, v = line.partition("|")
                vendor[m.lower()] = html.unescape(v.strip())
    for ip, mac in own.items():
        if ip in dev:
            dev[ip].update(self=True, mac=mac)
    ips = sorted(dev, key=lambda x: ipaddress.ip_address(x))
    up = [ip for ip in ips if dev[ip].get("up")]
    names, ports, checked = {}, {}, 0
    if ips:
        _, out, _ = c.run(f"sh -c {q(NET_NAMES)} net {' '.join(ips)}", timeout=60)
        for line in out.splitlines():
            ip, _, v = line.partition("|")
            names[ip] = list(dict.fromkeys(x.rstrip(".") for x in v.split()))
    if up:
        arg = ",".join(map(str, NET_PORTS)) + " " + " ".join(up)
        code, out, _ = c.run(f"if command -v python3 >/dev/null 2>&1; then python3 -c {q(NET_PORT_PY)} {arg}; "
                             f"elif command -v bash >/dev/null 2>&1; then bash -c {q(NET_PORT_BASH)} net {arg}; "
                             "else exit 90; fi", timeout=180)
        checked = 0 if code == 90 else len(NET_PORTS)
        for line in out.splitlines():
            ip, _, p = line.partition(" ")
            if p.isdigit():
                ports.setdefault(ip, []).append(int(p))
    gws = {g.split(" · ")[0] for g in info["gw"]}
    up_macs = {dev[ip].get("mac") for ip in up}
    res = []
    for ip in ips:
        e = dev[ip]
        mac = e.get("mac", "")
        # Router antworten per Proxy-ARP für unbenutzte Adressen (z. B. VPN-Bereich der FritzBox) – kein Gerät
        if not e.get("up") and not names.get(ip) and mac in up_macs:
            continue
        res.append({"ip": ip, "mac": mac, "vendor": vendor.get(mac, ""), "up": bool(e.get("up")), "ms": e.get("ms"),
                    # zweites Bit gesetzt = selbst vergebene Adresse (Handys mit „privater WLAN-Adresse“, VMs)
                    "random": bool(mac) and not vendor.get(mac) and bool(int(mac[:2], 16) & 2),
                    "names": names.get(ip, []), "self": bool(e.get("self")), "gw": ip in gws, "dns": ip in info["dns"],
                    "ports": [[p, tr(NET_PORTS[p])] for p in sorted(ports.get(ip, []))]})
    return jsonify(devices=res, nets=list(nets)[:4], checked=checked)


# ---------------------------------------------------------------- Install-Skripte
# Fünf frei belegbare Bash-Skripte (Fenster „Install“). Sie liegen verschlüsselt in scripts.json
# im Datenordner. Ausgeführt werden sie vom Browser in einem offenen Terminal oder als Hintergrund-Auftrag
# über /api/scripts/run.
SCRIPTS_FILE = os.path.join(DATA_DIR, "scripts.json")
SCRIPT_N = 5
SCRIPT_MAX = 64 * 1024
_scripts_lock = threading.Lock()


def scripts_load():
    """Die fünf Skripte als Klartext-Liste."""
    try:
        with open(SCRIPTS_FILE, encoding="utf-8") as f:
            raw = json.load(f).get("scripts", [])
    except (OSError, ValueError):
        raw = []
    return [dec(x) for x in (raw + [""] * SCRIPT_N)[:SCRIPT_N]]


@app.get("/api/scripts")
def scripts_get():
    """Gespeicherte Install-Skripte lesen."""
    return jsonify(scripts=scripts_load())


@app.post("/api/scripts")
def scripts_set():
    """Geänderte Felder speichern: {"changes": {"0": "text", …}} – andere Felder bleiben unverändert."""
    ch = {int(k): str(v) for k, v in (body().get("changes") or {}).items()}
    if any(not 0 <= k < SCRIPT_N for k in ch):
        abort(400, "Ungültige Anfrage")
    if any(len(v.encode("utf-8")) > SCRIPT_MAX for v in ch.values()):
        abort(413, "Skript zu lang (höchstens 64 KB)")
    with _scripts_lock:
        cur = scripts_load()
        for k, v in ch.items():
            cur[k] = v
        tmp = SCRIPTS_FILE + ".tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump({"scripts": [enc(x) for x in cur]}, f, indent=1)
        os.replace(tmp, SCRIPTS_FILE)
    return jsonify(ok=True)


SCRIPT_OUT_MAX = 256 * 1024    # so viel Ausgabe (das Ende) bleibt je Auftrag im Speicher


def job_script(j, hid, text):
    """Install-Skript ohne Terminal ausführen; Ausgabe landet in j["_out"], Eingaben gibt es nicht."""
    import base64
    b64 = base64.b64encode(text.encode("utf-8")).decode()
    c = conn(hid)
    ch = c.open_channel()
    pid = None
    try:
        ch.set_combine_stderr(True)
        # Text geht als Argument an bash, auf dem Rechner entsteht keine Datei. sshd macht die Shell zum
        # Anführer einer eigenen Prozessgruppe – die Nummer wird für „Abbrechen“ gebraucht.
        ch.exec_command(wrap(f"echo $$; cd 2>/dev/null; B='bash --norc'; command -v bash >/dev/null || B=sh; "
                             f"exec $B -c \"$(printf %s {b64} | base64 -d)\" install"))
        ch.shutdown_write()
        ch.settimeout(0.5)
        buf, body_ = b"", False
        while True:
            check_cancel(j)
            try:
                data = ch.recv(65536)
            except socket.timeout:
                continue
            if not data:
                break
            buf += data
            if not body_:
                k = buf.find(MARK)
                if k < 0 or b"\n" not in buf[k + len(MARK):]:
                    continue
                first, buf = buf[k + len(MARK):].split(b"\n", 1)
                pid, body_ = first.strip().decode("ascii", "replace"), True
            buf = buf[-SCRIPT_OUT_MAX:]
            j["_out"] = buf.decode("utf-8", "replace")
            j["current"] = j["_out"].strip().rsplit("\n", 1)[-1].rsplit("\r", 1)[-1][:120]
        ch.status_event.wait(5)
        rc = ch.exit_status if ch.exit_status_ready() else -1
    except Cancelled:
        if pid and pid.isdigit():
            c.run(f"kill -TERM -{pid} 2>/dev/null || kill -TERM {pid}", timeout=10)
        raise
    finally:
        ch.close()
    if rc != 0:
        raise RuntimeError(f"{tr('Beendet')} – Exit-Code {rc}" if rc >= 0 else tr("Verbindung abgebrochen"))


@app.post("/api/scripts/run")
def scripts_run():
    """Install-Skript n im Hintergrund auf einem Rechner ausführen (wenn kein Terminal offen ist)."""
    d = body()
    n = d.get("n")
    if not isinstance(n, int) or not 0 <= n < SCRIPT_N or is_rc(d["host"]):
        abort(400, "Ungültige Anfrage")
    h = find_host(d["host"])
    text = scripts_load()[n].replace("\r\n", "\n")
    if not text.strip():
        abort(400, "Skriptfeld ist leer")
    j = new_job("script", f"Install {n + 1}: {h['name']}")
    j.update(bg=True, indeterminate=True, _out="")
    start_job(j, job_script, d["host"], text)
    return jsonify(job=job_public(j))


@app.get("/api/jobs/<jid>/output")
def jobs_output(jid):
    """Bisherige Ausgabe eines Hintergrund-Skripts."""
    j = _jobs.get(jid) or abort(404, "Auftrag nicht mehr vorhanden")
    return jsonify(output=j.get("_out", ""), state=j["state"], error=j["error"])


# ---------------------------------------------------------------- Beenden
@app.post("/api/quit")
def quit_app():
    """QUIT-Knopf: alle SSH-Verbindungen schließen und abmelden (der Dienst selbst läuft weiter)."""
    with _jobs_lock:
        busy = any(j["state"] == "running" for j in _jobs.values())
    with _conns_lock:
        # Laufende Aufträge (Kopieren …) sollen nach QUIT zu Ende laufen → Verbindungen behalten
        all_c = [] if busy else list(_conns.values())
        if not busy:
            _conns.clear()
    for c in all_c:
        try:
            c.close()
        except Exception:
            pass
    rd_stop_all()
    session.clear()
    if APP_MODE:
        _app_quit.set()
        threading.Thread(target=app_exit_when_idle, daemon=True).start()
    return jsonify(ok=True)


_app_quit = threading.Event()


def app_exit_when_idle():
    """AppImage: Programm nach QUIT beenden – erst wenn kein Auftrag mehr läuft.

    Wird die Oberfläche vorher neu geöffnet (static_files), bleibt das Programm an."""
    time.sleep(1.5)   # Antwort noch ausliefern
    while _app_quit.is_set():
        with _jobs_lock:
            busy = any(j["state"] == "running" for j in _jobs.values())
        if not busy:
            os._exit(0)
        time.sleep(1)


# --- Terminal (WebSocket <-> SSH-Shell mit PTY)
RUNNERS = {"py": "python3 -u", "sh": "bash"}   # Editor: Skript starten (F5)

def ws_origin():
    """WebSockets nur von der eigenen Seite annehmen."""
    origin = request.headers.get("Origin", "")
    host_hdr = request.headers.get("X-Forwarded-Host") or request.headers.get("Host", "")
    if origin and origin.split("://", 1)[-1] != host_hdr:
        abort(403, "Fremder Ursprung")


@app.route("/api/term", websocket=True)
def term():
    """Terminal: WebSocket ↔ SSH-Shell mit PTY. Nachrichten vom Browser: {"t":"i","d":…} = Eingabe, {"t":"r","c":…,"r":…} = Größe."""
    import simple_websocket
    ws_origin()
    hid = request.args["host"]
    cols = int(request.args.get("cols", 100))
    rows = int(request.args.get("rows", 30))
    path = request.args.get("path", "")
    run = request.args.get("run", "")
    box = request.args.get("docker", "")
    q = shlex.quote
    if box:
        # Shell in einem Docker-Container: bash, wenn vorhanden, sonst sh
        cmd = (f"{DK_PATH}exec {dk_cmd(hid)} exec -it -e TERM=xterm-256color {dk_id({'id': box})} "
               "sh -c 'if command -v bash >/dev/null 2>&1; then exec bash; else exec sh; fi'")
    elif run:
        # Skript aus dem Editor starten (im Ordner der Datei), nur bekannte Interpreter
        interp = RUNNERS.get(request.args.get("lang", ""))
        if not interp or not run.startswith("/"):
            abort(400, "Ungültige Anfrage")
        # Bildschirm zuerst leeren (falls ~/.bashrc des Rechners Text ausgibt)
        cmd = (f"cd {q(posixpath.dirname(run))} 2>/dev/null; printf '\\033[H\\033[2J\\033[3J\\033[90m$ %s\\033[0m\\r\\n' {q(interp + ' ' + run)}; "
               f"exec {interp} {q(run)}")
    else:
        cmd = ""
        if path:
            cmd = f"cd {q(path)} 2>/dev/null; "
        als = [a for a in load_cfg().get("aliases", []) if a.get("on", True)]
        if als:
            # Alias nur für diese Sitzung: bash mit eigener Startdatei (über fd 3, keine Datei auf dem Rechner)
            cmd += ('case "${SHELL##*/}" in bash) exec "$SHELL" --rcfile /dev/fd/3 -i 3<<\'SFC_RC_EOF\'\n'
                    + alias_rc(als) + "\nSFC_RC_EOF\n;; esac\n")
        cmd += 'exec "${SHELL:-/bin/sh}" -l'
    c = conn(hid)
    ws = simple_websocket.Server(request.environ, ping_interval=25)
    try:
        ch = c.open_channel()
        ch.get_pty(term="xterm-256color", width=cols, height=rows)
        ch.exec_command(cmd)
    except Exception as ex:
        ws.send(f"\r\n\x1b[31mVerbindung fehlgeschlagen: {ex}\x1b[0m\r\n".encode())
        ws.close()
        return Response()

    def pump():
        """Ausgaben der Shell an den Browser weiterreichen."""
        try:
            while True:
                data = ch.recv(65536)
                if not data:
                    break
                ws.send(data)
        except Exception:
            pass
        try:
            if run:
                ch.status_event.wait(3)
                rc = ch.exit_status if ch.exit_status_ready() else -1
                msg = f"{tr('Beendet')} – Exit-Code {rc}" if rc >= 0 else tr("Abgebrochen")
                ws.send(f"\r\n\x1b[{'90' if rc == 0 else '33'}m[{msg}]\x1b[0m\r\n".encode())
            else:
                ws.send(b"\r\n\x1b[90m[Verbindung beendet]\x1b[0m\r\n")
            ws.close()
        except Exception:
            pass

    threading.Thread(target=pump, daemon=True).start()
    try:
        while True:
            msg = ws.receive()
            if msg is None:
                break
            if isinstance(msg, bytes):
                ch.sendall(msg)
                continue
            try:
                m = json.loads(msg)
            except ValueError:
                continue
            if m.get("t") == "i":
                ch.sendall(m.get("d", "").encode("utf-8"))
            elif m.get("t") == "r":
                ch.resize_pty(width=int(m["c"]), height=int(m["r"]))
    except (simple_websocket.ConnectionClosed, OSError, EOFError):
        pass
    finally:
        ch.close()
    return Response()


# --- Text-Zwischenablage: Text als Clipboard des laufenden Linux-Desktops auf dem Rechner setzen
# Über SSH gibt es kein DISPLAY. Das Skript sucht deshalb in /proc nach Prozessen mit DISPLAY bzw.
# WAYLAND_DISPLAY (als normaler Benutzer nur die eigenen, als root alle) und setzt den Text je
# gefundenem Desktop mit wl-copy (Wayland) und xclip/xsel (X11/Xwayland). xclip/wl-copy bleiben
# im Hintergrund, bis ein anderes Programm die Zwischenablage übernimmt – so funktioniert Strg+V.
CLIP_MAX = 64 * 1024
CLIP_SCRIPT = r'''
B=%s; F=%s; M=%s
put() { if [ -n "$F" ]; then cat "$F"; else printf %%s "$B" | base64 -d; fi; }
have() { command -v "$1" >/dev/null 2>&1; }
list=$(grep -saz -H -E '^(DISPLAY|XAUTHORITY|WAYLAND_DISPLAY|XDG_RUNTIME_DIR)=' /proc/[0-9]*/environ 2>/dev/null | tr '\0' '\n' |
  awk -F: '{f=$1; sub(/^[^:]*:/,""); i=index($0,"="); k=substr($0,1,i-1); v=substr($0,i+1); e[f,k]=v; fs[f]=1}
  END {for (f in fs) { d=e[f,"DISPLAY"]; w=e[f,"WAYLAND_DISPLAY"]; if (d=="" && w=="") continue;
       r=e[f,"XDG_RUNTIME_DIR"]; key=d "|" w "|" r; if (!(key in s) || (s[key]=="" && e[f,"XAUTHORITY"]!="")) s[key]=e[f,"XAUTHORITY"] }
       for (k in s) print k "|" s[k] }')
if [ -z "$list" ]; then
  for x in /tmp/.X11-unix/X*; do [ -S "$x" ] && list="$list
:${x##*/X}|||$HOME/.Xauthority"; done
fi
done_x=" "; done_w=" "
printf '%%s\n' "$list" | while IFS='|' read -r d w r a; do
  [ -z "$d$w" ] && continue
  if [ -n "$w" ] && [ -n "$r" ]; then
    case "$done_w" in *" $r/$w "*) ;; *)
      done_w="$done_w$r/$w "
      if have wl-copy; then
        if put | XDG_RUNTIME_DIR="$r" WAYLAND_DISPLAY="$w" setsid wl-copy ${M:+--type $M} >/dev/null 2>&1; then echo "OK wayland $w"; else echo "FAIL wayland $w"; fi
      else echo "NOTOOL wayland $w"; fi ;;
    esac
  fi
  if [ -n "$d" ]; then
    case "$done_x" in *" $d "*) continue ;; esac
    done_x="$done_x$d "
    [ -n "$a" ] || a="$HOME/.Xauthority"
    if have xclip; then
      if put | DISPLAY="$d" XAUTHORITY="$a" setsid xclip -selection clipboard ${M:+-t $M} >/dev/null 2>&1; then echo "OK x11 $d"; else echo "FAIL x11 $d"; fi
    elif have xsel && [ -z "$M" ]; then
      if put | DISPLAY="$d" XAUTHORITY="$a" setsid xsel -b -i >/dev/null 2>&1; then echo "OK x11 $d"; else echo "FAIL x11 $d"; fi
    else echo "NOTOOL x11 $d"; fi
  fi
done
echo END
'''


@app.post("/api/clipboard")
def clipboard_set():
    """Text auf dem Rechner in die Zwischenablage des laufenden Desktops (X11/Wayland) legen."""
    import base64
    b = body()
    hid = b.get("host") or ""
    text = b.get("text") or ""
    if is_rc(hid):
        abort(400, "rclone-Speicher haben keinen Desktop")
    data = text.encode("utf-8")
    if len(data) > CLIP_MAX:
        abort(413, "Text zu lang (höchstens 64 KB)")
    return clip_result(conn(hid), base64.b64encode(data).decode(), "", "")


def clip_result(c, b64, path, mime):
    """CLIP_SCRIPT ausführen (Text als Base64 oder Datei auf dem Rechner) und das Ergebnis melden."""
    code, out, err = c.run(CLIP_SCRIPT % (shlex.quote(b64), shlex.quote(path), shlex.quote(mime)), timeout=30)
    ok, notool, fail = [], [], []
    for line in out.splitlines():
        p = line.split(" ", 2)
        if len(p) == 3:
            {"OK": ok, "NOTOOL": notool, "FAIL": fail}.get(p[0], []).append(f"{p[1]} {p[2]}")
    if ok:
        return jsonify(ok=True, displays=ok)
    if notool:
        abort(424, "Auf dem Rechner fehlt xclip/xsel bzw. wl-clipboard – bitte installieren (z. B. apt install xclip wl-clipboard)")
    if fail:
        abort(502, "Zwischenablage konnte nicht gesetzt werden: " + ", ".join(fail))
    abort(404, "Kein laufender Linux-Desktop für diesen Benutzer gefunden")


def client_host():
    """Der eingerichtete Rechner, auf dem der Browser gerade läuft (gleiche IP-Adresse), oder None."""
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[-1].strip()
    for h in load_cfg()["hosts"]:
        try:
            if ip in {x[4][0] for x in socket.getaddrinfo(h["host"], None)}:
                return h
        except OSError:
            continue
    return None


@app.post("/api/clipboard/image")
def clipboard_image():
    """PNG-Bild in die Zwischenablage des Rechners legen, vor dem der Benutzer sitzt. Über http darf der Browser selbst
    keine Bilder in die Zwischenablage schreiben; ist der eigene PC als Rechner eingerichtet, geht es über SSH."""
    data = request.get_data(cache=False) if (request.content_length or 0) <= 40 << 20 else abort(413, "Bild zu groß")
    if not data.startswith(b"\x89PNG\r\n"):
        abort(400, "Kein PNG-Bild")
    h = client_host()
    if not h:
        abort(404, "Der eigene PC ist nicht als Rechner eingerichtet")
    c = conn(h["id"])
    sftp = c.sftp()
    path = f"/tmp/.sfc-clip-{uuid.uuid4().hex}.png"
    try:
        with sftp.open(path, "wx") as f:
            f.chmod(0o600)
            f.set_pipelined(True)
            f.write(data)
        clip_result(c, "", path, "image/png")
        return jsonify(ok=True, host=h["name"])
    finally:
        try:
            sftp.remove(path)
        except OSError:
            pass
        sftp.close()


# --- Symbolthemen des Desktops: web/icons/*.zip (gebaut mit tools/make_icons.py) und hicolor des Servers
ICON_DIR = os.path.join(WEB_DIR, "icons")
HICOLOR = "/usr/share/icons/hicolor"
HICOLOR_SIZES = ("96x96", "128x128", "64x64", "48x48", "256x256", "scalable", "512x512", "32x32", "24x24", "16x16")
_icon_cache = {}


def icon_theme(name):
    """Verzeichnis eines Themas: {title, parent, icons: {Gruppe: {Name: Datei}}} – oder None."""
    if name == "hicolor":
        key = os.path.getmtime(HICOLOR) if os.path.isdir(HICOLOR) else 0
    else:
        p = os.path.join(ICON_DIR, name + ".zip")
        if not re.fullmatch(r"[\w-]{1,60}", name) or not os.path.isfile(p):
            return None
        key = os.path.getmtime(p)
    c = _icon_cache.get(name)
    if c and c[0] == key and (name != "hicolor" or time.time() - c[2] < 300):
        return c[1]
    if name != "hicolor":
        import zipfile
        with zipfile.ZipFile(p) as z:
            d = json.loads(z.read("index.json"))
    else:
        d = {"title": "hicolor", "parent": None, "icons": {}}
        for size in HICOLOR_SIZES:
            for f in glob.glob(os.path.join(glob.escape(HICOLOR), size, "*", "*")):
                n, ext = os.path.splitext(os.path.basename(f))
                if ext in (".png", ".svg"):
                    d["icons"].setdefault(os.path.basename(os.path.dirname(f)), {}).setdefault(n, f)
    _icon_cache[name] = (key, d, time.time())
    return d


@app.get("/api/icons")
def icons_list():
    """Vorhandene Symbolthemen."""
    names = sorted((os.path.basename(f)[:-4] for f in glob.glob(os.path.join(glob.escape(ICON_DIR), "*.zip"))), key=str.lower) + ["hicolor"]
    return jsonify(themes=[{"id": n, "title": d["title"], "parent": d["parent"], "count": sum(map(len, d["icons"].values()))}
                           for n in names if (d := icon_theme(n))])


@app.get("/api/icons/<theme>")
def icons_index(theme):
    """Alle Symbolnamen eines Themas nach Gruppen."""
    d = icon_theme(theme) or abort(404)
    r = jsonify(parent=d["parent"], icons={c: sorted(v) for c, v in d["icons"].items()})
    r.headers["Cache-Control"] = "private, max-age=300"
    return r


@app.get("/api/icons/<theme>/<ctx>/<name>")
def icons_file(theme, ctx, name):
    """Ein Symbol als Bild (nur Namen, die im Verzeichnis des Themas stehen)."""
    d = icon_theme(theme) or abort(404)
    f = d["icons"].get(ctx, {}).get(name) or abort(404)
    if theme == "hicolor":
        with open(f, "rb") as fh:
            data = fh.read()
    else:
        import zipfile
        with zipfile.ZipFile(os.path.join(ICON_DIR, theme + ".zip")) as z:
            data = z.read(f)
    # SVG nur als Bild: ohne Skripte, falls jemand die Adresse direkt öffnet
    return Response(data, mimetype="image/svg+xml" if f.endswith(".svg") else "image/png",
                    headers={"Cache-Control": "private, max-age=604800", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox"})


# --- TransCode: Text mit Passwort ver-/entschlüsseln oder kodieren (läuft hier auf dem Server,
# weil die Seite meist über http läuft und der Browser dann kein WebCrypto anbietet).
TC_ROUNDS = 200000
TC_ALGOS = [
    # id, Bezeichnung, braucht Passwort
    ("aes-gcm", "AES-256-GCM (PBKDF2-SHA256)", True),
    ("chacha", "ChaCha20-Poly1305 (PBKDF2-SHA256)", True),
    ("openssl", "AES-256-CBC (openssl enc -pbkdf2 -a)", True),
    ("gpg", "OpenPGP AES-256 (gpg -c --armor)", True),
    ("fernet", "Fernet (AES-128-CBC + HMAC)", True),
    ("xor", "XOR mit Passwort (Base64, schwach)", True),
    ("base64", "Base64 (ohne Passwort)", False),
    ("base32", "Base32 (ohne Passwort)", False),
    ("hex", "Hex (ohne Passwort)", False),
    ("url", "URL-Kodierung (ohne Passwort)", False),
    ("rot13", "ROT13 (ohne Passwort)", False),
]


def _tc_key(pw, salt, n=32, rounds=TC_ROUNDS):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=n, salt=salt, iterations=rounds).derive(pw.encode("utf-8"))


def _b64d(s):
    import base64
    s = re.sub(r"\s+", "", s)
    return base64.b64decode(s + "=" * (-len(s) % 4), validate=False)


def _tc_gpg(enc_, text, pw):
    import tempfile
    with tempfile.TemporaryDirectory() as home:
        r, w = os.pipe()
        os.write(w, pw.encode("utf-8"))
        os.close(w)
        try:
            args = ["gpg", "--homedir", home, "--batch", "--yes", "--quiet", "--pinentry-mode", "loopback",
                    "--passphrase-fd", str(r)]
            args += ["--symmetric", "--armor", "--cipher-algo", "AES256"] if enc_ else ["--decrypt"]
            p = subprocess.run(args, input=text.encode("utf-8"), capture_output=True, timeout=30, pass_fds=(r,))
        finally:
            os.close(r)
    if p.returncode != 0:
        raise ValueError(p.stderr.decode("utf-8", "replace").strip()[-200:])
    return p.stdout.decode("utf-8")


def transcode(algo, enc_, text, pw):
    """Eine Umwandlung ausführen; ValueError bei falschem Passwort/Format."""
    import base64
    import urllib.parse as up
    if algo in ("aes-gcm", "chacha"):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM, ChaCha20Poly1305
        cls = AESGCM if algo == "aes-gcm" else ChaCha20Poly1305
        if enc_:
            salt, nonce = os.urandom(16), os.urandom(12)
            ct = cls(_tc_key(pw, salt)).encrypt(nonce, text.encode("utf-8"), None)
            return base64.b64encode(salt + nonce + ct).decode()
        raw = _b64d(text)
        if len(raw) < 44:
            raise ValueError("zu kurz")
        return cls(_tc_key(pw, raw[:16])).decrypt(raw[16:28], raw[28:], None).decode("utf-8")
    if algo == "openssl":
        # Gleiches Format wie: openssl enc -aes-256-cbc -pbkdf2 -a  (PBKDF2-SHA256, 10000 Runden)
        from cryptography.hazmat.primitives import padding
        from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
        if enc_:
            salt = os.urandom(8)
            ki = _tc_key(pw, salt, 48, 10000)
            pd = padding.PKCS7(128).padder()
            data = pd.update(text.encode("utf-8")) + pd.finalize()
            e = Cipher(algorithms.AES(ki[:32]), modes.CBC(ki[32:])).encryptor()
            b = base64.b64encode(b"Salted__" + salt + e.update(data) + e.finalize()).decode()
            return "\n".join(b[i:i + 64] for i in range(0, len(b), 64))
        raw = _b64d(text)
        if not raw.startswith(b"Salted__") or len(raw) < 32:
            raise ValueError("kein openssl-Format")
        ki = _tc_key(pw, raw[8:16], 48, 10000)
        d = Cipher(algorithms.AES(ki[:32]), modes.CBC(ki[32:])).decryptor()
        data = d.update(raw[16:]) + d.finalize()
        up_ = padding.PKCS7(128).unpadder()
        return (up_.update(data) + up_.finalize()).decode("utf-8")
    if algo == "gpg":
        return _tc_gpg(enc_, text, pw)
    if algo == "fernet":
        from cryptography.fernet import Fernet
        if enc_:
            salt = os.urandom(16)
            f = Fernet(base64.urlsafe_b64encode(_tc_key(pw, salt)))
            return base64.urlsafe_b64encode(salt).decode().rstrip("=") + ":" + f.encrypt(text.encode("utf-8")).decode()
        s, _, tok = re.sub(r"\s+", "", text).partition(":")
        salt = base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
        return Fernet(base64.urlsafe_b64encode(_tc_key(pw, salt))).decrypt(tok.encode()).decode("utf-8")
    if algo == "xor":
        k = pw.encode("utf-8")
        data = text.encode("utf-8") if enc_ else _b64d(text)
        out = bytes(c ^ k[i % len(k)] for i, c in enumerate(data))
        return base64.b64encode(out).decode() if enc_ else out.decode("utf-8")
    if algo == "base64":
        return base64.b64encode(text.encode("utf-8")).decode() if enc_ else _b64d(text).decode("utf-8")
    if algo == "base32":
        if enc_:
            return base64.b32encode(text.encode("utf-8")).decode()
        s = re.sub(r"\s+", "", text).upper()
        return base64.b32decode(s + "=" * (-len(s) % 8)).decode("utf-8")
    if algo == "hex":
        return text.encode("utf-8").hex() if enc_ else bytes.fromhex(re.sub(r"[\s:]|0x", "", text)).decode("utf-8")
    if algo == "url":
        return up.quote(text, safe="") if enc_ else up.unquote(text)
    if algo == "rot13":
        import codecs
        return codecs.encode(text, "rot13")
    raise ValueError("unbekanntes Verfahren")


@app.get("/api/transcode")
def transcode_algos():
    """Verfügbare Verfahren für TransCode (gpg nur, wenn installiert)."""
    import shutil
    have_gpg = bool(shutil.which("gpg"))
    return jsonify(algos=[{"id": i, "label": tr(lb), "pw": pw} for i, lb, pw in TC_ALGOS if i != "gpg" or have_gpg])


@app.post("/api/transcode")
def transcode_run():
    """Text ver- oder entschlüsseln: {algo, op: enc|dec, text, password}."""
    b = body()
    algo, op, text, pw = b.get("algo"), b.get("op"), b.get("text") or "", b.get("password") or ""
    spec = next((a for a in TC_ALGOS if a[0] == algo), None)
    if not spec or op not in ("enc", "dec"):
        abort(400, "Unbekanntes Verfahren")
    if len(text) > 1024 * 1024:
        abort(413, "Text zu lang (höchstens 1 MB)")
    if spec[2] and not pw:
        abort(400, "Bitte ein Passwort eingeben")
    try:
        return jsonify(text=transcode(algo, op == "enc", text, pw))
    except Exception as ex:  # falsches Passwort, beschädigter Text, falsches Format …
        if op == "enc":
            abort(500, f"Verschlüsseln fehlgeschlagen: {ex}")
        abort(422, "Entschlüsseln fehlgeschlagen – falsches Passwort, falsches Verfahren oder beschädigter Text")


# ---------------------------------------------------------------- Komplette Konfiguration exportieren / importieren
# Eine Datei mit allem aus dem Datenordner: config.json, Notizen, Install-Skripte, eigenes Wörterbuch,
# App-Schlüssel und bekannte SSH-Hosts, dazu die Ansicht des Browsers (localStorage). Der Inhalt ist immer
# mit einem Passwort verschlüsselt (wie Notizen: PBKDF2-SHA256 → Fernet), denn die gespeicherten
# Zugangsdaten stehen darin lesbar – store.key des alten Servers wird so nicht gebraucht.
# Vor dem Import wird der bisherige Stand nach <Datenordner>/backup-JJJJMMTT-HHMMSS kopiert.
BACKUP_FORMAT = "sshfilecopy-config"
BACKUP_MAX = 64 * 1024 * 1024
BACKUP_PW_MIN = 8
BACKUP_KEEP = 5
_backup_lock = threading.Lock()


def _secrets_out(v, lost):
    """Verschlüsselte Werte ("enc:v1:…") in {"$secret": Klartext} umwandeln (rekursiv)."""
    if isinstance(v, dict):
        return {k: _secrets_out(x, lost) for k, x in v.items()}
    if isinstance(v, list):
        return [_secrets_out(x, lost) for x in v]
    if isinstance(v, str) and v.startswith(ENC_PREFIX):
        s = dec(v)
        if not s:
            lost.append(1)
        return {"$secret": s}
    return v


def _secrets_in(v):
    """Umkehrung von _secrets_out: Geheimnisse mit dem Schlüssel dieses Servers verschlüsseln."""
    if isinstance(v, dict):
        if set(v) == {"$secret"}:
            return enc(str(v["$secret"]))
        return {k: _secrets_in(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_secrets_in(x) for x in v]
    return v


def _read_text(path):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def _write_private(path, text):
    """Datei atomar mit Rechten 0600 schreiben."""
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


def _spell_words_raw():
    try:
        return json.loads(_read_text(SPELL_WORDS) or "null")
    except ValueError:
        return None


@app.post("/api/config/export")
def config_export():
    """Alles in eine verschlüsselte Datei: {password, login_password, browser} → {name, content, lost}."""
    import base64
    d = body()
    pw = str(d.get("password") or "")
    if len(pw) < BACKUP_PW_MIN:
        abort(400, "Das Passwort muss mindestens 8 Zeichen haben")
    if Fernet is None:
        abort(500, "python3-cryptography fehlt")
    cfg = load_cfg()
    # Die Datei enthält alle Zugangsdaten: bei aktivem Login das Zugangspasswort noch einmal verlangen
    if cfg.get("access_password") and not check_pw(str(d.get("login_password") or ""), cfg["access_password"]):
        time.sleep(1)
        abort(403, "Das Zugangspasswort dieser Oberfläche ist falsch")
    lost = []
    data = {
        "config": _secrets_out(cfg, lost),
        "notes": notes_load(),
        "scripts": scripts_load(),
        "spell_words": _spell_words_raw(),
        "app_key": {"key": _read_text(APP_KEY), "pub": _read_text(APP_KEY + ".pub")},
        "known_hosts": _read_text(KNOWN_HOSTS),
        "browser": d.get("browser") if isinstance(d.get("browser"), dict) else {},
    }
    salt = os.urandom(16)
    now = time.time()
    content = json.dumps({
        "format": BACKUP_FORMAT, "version": 1, "created": int(now),
        "kdf": "pbkdf2-sha256", "rounds": NOTE_ROUNDS, "salt": base64.b64encode(salt).decode(),
        "data": note_key(pw, salt).encrypt(json.dumps(data, ensure_ascii=False).encode("utf-8")).decode(),
    }, indent=1)
    return jsonify(name=time.strftime("sshfilecopy-config-%Y-%m-%d_%H%M.json", time.localtime(now)),
                   content=content, lost=len(lost))


def _backup_open(content, pw):
    """Exportdatei prüfen und entschlüsseln → (Inhalt, Erstellungszeit)."""
    import base64
    from cryptography.fernet import InvalidToken
    if Fernet is None:
        abort(500, "python3-cryptography fehlt")
    if len(content) > BACKUP_MAX:
        abort(413, "Datei zu groß")
    try:
        box = json.loads(content)
        if box["format"] != BACKUP_FORMAT:
            raise ValueError
        ver, created = int(box["version"]), int(box["created"])
        salt, token = base64.b64decode(box["salt"]), box["data"].encode()
    except (ValueError, KeyError, TypeError, AttributeError):
        abort(400, "Das ist keine Exportdatei von SSH File Copy")
    if ver != 1 or box.get("rounds") != NOTE_ROUNDS:
        abort(400, "Die Datei stammt von einer neueren Version – bitte SSH File Copy aktualisieren")
    try:
        data = json.loads(note_key(pw, salt).decrypt(token))
    except InvalidToken:
        time.sleep(1)
        abort(403, "Falsches Passwort oder beschädigte Datei")
    cfg = data.get("config") if isinstance(data, dict) else None
    ok = isinstance(cfg, dict) and isinstance(cfg.get("hosts"), list) and all(
        isinstance(h, dict) and all(isinstance(h.get(k), str) and h[k] for k in ("id", "name", "host", "user"))
        for h in cfg["hosts"])
    ok = ok and all(isinstance(n, dict) and n.get("id") for n in data.get("notes") or [])
    if not ok:
        abort(400, "Das ist keine Exportdatei von SSH File Copy")
    return data, created


def _backup_current():
    """Bisherigen Stand sichern (nur die letzten BACKUP_KEEP Sicherungen bleiben)."""
    name = time.strftime("backup-%Y%m%d-%H%M%S")
    dst = os.path.join(DATA_DIR, name)
    os.makedirs(dst, mode=0o700, exist_ok=True)
    for fn in (CONFIG_FILE, STORE_KEY, NOTES_FILE, SCRIPTS_FILE, SPELL_WORDS, APP_KEY, APP_KEY + ".pub", KNOWN_HOSTS):
        if os.path.exists(fn):
            shutil.copy2(fn, dst)
    old = sorted(n for n in os.listdir(DATA_DIR) if re.fullmatch(r"backup-\d{8}-\d{6}", n))
    for n in old[:-BACKUP_KEEP]:
        shutil.rmtree(os.path.join(DATA_DIR, n), ignore_errors=True)
    return name


def _merge_known_hosts(text):
    """Bekannte SSH-Hosts ergänzen; hier schon gespeicherte Host-Schlüssel haben Vorrang."""
    cur = _read_text(KNOWN_HOSTS)
    have = {tuple(ln.split()[:2]) for ln in cur.splitlines() if len(ln.split()) >= 3}
    add = [ln for ln in text.splitlines() if len(ln.split()) >= 3 and tuple(ln.split()[:2]) not in have]
    if add:
        _write_private(KNOWN_HOSTS, "\n".join(cur.splitlines() + add) + "\n")


@app.post("/api/config/import")
def config_import():
    """Exportdatei einlesen: {content, password, apply, parts, login}.

    Ohne apply nur prüfen und den Inhalt als Übersicht melden; mit apply die Teile aus parts
    (config, notes, scripts, words, key) ersetzen. login=true übernimmt auch das Zugangspasswort der Datei."""
    d = body()
    data, created = _backup_open(str(d.get("content") or ""), str(d.get("password") or ""))
    new = data["config"]
    if not d.get("apply"):
        return jsonify(
            created=created, brand=new.get("brand") or "SSH File Copy",
            hosts=[h["name"] for h in new["hosts"]], links=len(new.get("links") or []),
            favorites=len(new.get("favorites") or []), aliases=len(new.get("aliases") or []), redesk=len(new.get("redesk") or []),
            proxmox=bool(new.get("proxmox")), rclone=bool(new.get("rclone")), dropsave=bool(new.get("dropsave")),
            notes=len(data.get("notes") or []), scripts=sum(1 for s in data.get("scripts") or [] if s),
            words=bool(data.get("spell_words")), key=bool((data.get("app_key") or {}).get("key")),
            login=bool(new.get("access_password")), browser=bool(data.get("browser")),
            cur_login=bool(load_cfg().get("access_password")))
    parts = set(d.get("parts") or [])
    key = data.get("app_key") or {}
    if "key" in parts and key.get("key"):
        _load_pkey(key["key"])     # bricht bei unbrauchbarem Schlüssel ab, bevor etwas geändert wird
    with _backup_lock:
        with _jobs_lock:
            if any(j["state"] == "running" for j in _jobs.values()):
                abort(409, "Es laufen noch Aufträge – bitte erst abwarten oder abbrechen")
        name = _backup_current()
        if "key" in parts and key.get("key"):
            _write_private(APP_KEY, key["key"])
            _write_private(APP_KEY + ".pub", key.get("pub") or "")
        if "config" in parts:
            with _cfg_lock:
                cur = load_cfg()
                cfg = _secrets_in(new)
                # Der Import darf einen vorhandenen Zugangsschutz nie unbemerkt aufheben oder ändern
                if not (d.get("login") and new.get("access_password")):
                    cfg["access_password"] = cur.get("access_password")
                cfg["setup_done"] = True
                save_cfg(cfg)
            if cfg["access_password"]:
                session.permanent = True
                session["ok"] = True
            _merge_known_hosts(str(data.get("known_hosts") or ""))
        if "notes" in parts:
            with _notes_lock:
                notes_save(data.get("notes") or [])
        if "scripts" in parts:
            sc = [str(x or "") for x in data.get("scripts") or []]
            with _scripts_lock:
                _write_private(SCRIPTS_FILE, json.dumps({"scripts": [enc(x) for x in (sc + [""] * SCRIPT_N)[:SCRIPT_N]]}, indent=1))
        if "words" in parts and data.get("spell_words"):
            _write_private(SPELL_WORDS, json.dumps(data["spell_words"], ensure_ascii=False, indent=1))
    # Offene Verbindungen können zu alten Zugangsdaten gehören
    with _conns_lock:
        old = list(_conns.values())
        _conns.clear()
    for c in old:
        try:
            c.close()
        except Exception:
            pass
    with _rc_lock:
        _rc_cache.update(key=None, t=0, remotes=None)
        _rc_about.clear()
    return jsonify(ok=True, backup=name, browser=data.get("browser") if d.get("browser") else None)


# ---------------------------------------------------------------- SYNC: Ordner zwischen zwei Rechnern abgleichen
# Ein Sync = zwei Ordner (Seite a und b) auf eingerichteten Rechnern, Richtung both|ab|ba. Die Definitionen stehen in
# config.json ("syncs", "sync_backup" = ein BACKUP-Ordner für alle). Je Sync liegt im Datenordner unter sync/:
#   <id>.json       Merkzettel: Größe/Datum jeder Datei auf beiden Seiten nach dem letzten Abgleich. Nur damit lässt
#                   sich „gelöscht“ von „neu“ unterscheiden; ohne Merkzettel wird nie etwas gelöscht.
#   <id>.last.json  Ergebnis und Protokoll des letzten Laufs, ggf. ein Plan, der bestätigt werden muss.
# Regeln: Neuere Datei gewinnt (ohne BACKUP). Gelöschtes kommt erst ins BACKUP, dann wird es auf der anderen Seite
# gelöscht. Auf einer Seite gelöscht, auf der anderen geändert: die geänderte bleibt. Erster Lauf und ungewöhnlich
# viele Löschungen brauchen eine Bestätigung im Browser – der Zeitplan führt sie nie von selbst aus.
SYNC_DIR = os.path.join(DATA_DIR, "sync")
SYNC_TMP = ".sfcsync-tmp-"
SYNC_TOL = 2                     # Sekunden: gröbere Zeitstempel (FAT) gelten noch als gleich
SYNC_PROBE = 10                  # alle … Sekunden prüfen, ob ein Rechner eingeschaltet wurde
SYNC_OFF_AFTER = 3               # so viele Fehlversuche nacheinander = ausgeschaltet
_sync_queue = []                 # Auftrags-IDs: Syncs laufen nacheinander in dieser Reihenfolge (sie können sich Ordner teilen)
_sync_lock = threading.Lock()    # schützt _sync_jobs und die Dateien *.last.json
_sync_jobs = {}                  # Sync-ID → laufender Auftrag


def sync_find(sid, cfg=None):
    """Definition eines Syncs, sonst 404."""
    for s in (cfg or load_cfg()).get("syncs", []):
        if s["id"] == sid:
            return s
    abort(404, "Sync nicht gefunden")


def _sync_file(sid, ext):
    return os.path.join(SYNC_DIR, sid + ext)


def _sync_json(path):
    """JSON-Datei lesen, {} wenn sie fehlt oder beschädigt ist."""
    try:
        d = json.loads(_read_text(path) or "{}")
        return d if isinstance(d, dict) else {}
    except ValueError:
        return {}


def _sync_write(path, data):
    os.makedirs(SYNC_DIR, mode=0o700, exist_ok=True)
    _write_private(path, json.dumps(data, ensure_ascii=False))


def sync_last_update(sid, **kw):
    """Einzelne Felder von <id>.last.json ändern (None = entfernen)."""
    with _sync_lock:
        d = _sync_json(_sync_file(sid, ".last.json"))
        for k, v in kw.items():
            if v is None:
                d.pop(k, None)
            else:
                d[k] = v
        _sync_write(_sync_file(sid, ".last.json"), d)


def sync_sig(s, hosts):
    """Kennung der beiden Ordner: Ändert sich Rechner, Adresse oder Ordner, gilt der alte Merkzettel nicht mehr."""
    return [[s[k]["host"], (hosts.get(s[k]["host"]) or {}).get("host", ""), s[k]["path"]] for k in "ab"]


def sync_state(s, hosts):
    """Merkzettel laden; passt er nicht zu den Ordnern, leer beginnen. ok = erster Lauf mit diesen Regeln bestätigt."""
    d = _sync_json(_sync_file(s["id"], ".json"))
    if d.get("sig") != sync_sig(s, hosts) or not isinstance(d.get("files"), dict):
        d = {"files": {}, "dirs": [], "ok": False}
    if d.get("rule") != [s["dir"], s["del"]]:
        d["ok"] = False
    return d


def host_up(h):
    """Antwortet der SSH-Port? (kurz, ohne Anmeldung)"""
    try:
        with socket.create_connection((h["host"], int(h.get("port") or 22)), timeout=2):
            return True
    except (OSError, ValueError):
        return False


def sync_connect(c):
    """Verbindung aufbauen; ausgeschaltete Rechner verständlich melden. Bewusst ohne host_up() davor: sshd (ab 9.8)
    sperrt Adressen kurz, von denen viele Verbindungen ohne Anmeldung kommen."""
    try:
        c.transport_()
    except paramiko.SSHException:
        raise
    except (OSError, EOFError) as ex:
        raise RuntimeError(tr("Nicht erreichbar: ") + c.h["name"]) from ex
    return c


def _under(p, root):
    return p == root or p.startswith(root.rstrip("/") + "/")


def sync_hosts(cfg, extra=()):
    """Alle Rechner {id: eintrag}, dazu die in Syncs benutzten rclone-Speicher (mit der Adresse des rclone-Rechners)."""
    hosts = {h["id"]: h for h in cfg["hosts"]}
    base = hosts.get(rc_settings(cfg).get("host"))
    ids = [s[k]["host"] for s in cfg.get("syncs", []) for k in "ab"] + [(cfg.get("sync_backup") or {}).get("host"), *extra]
    for hid in ids:
        if base and is_rc(hid):
            hosts[hid] = {"id": hid, "name": hid[len(RC_PREFIX):], "host": base["host"], "port": base.get("port"), "rclone": True}
    return hosts


def _same_machine(h1, h2):
    if h1.get("rclone") or h2.get("rclone"):
        return h1["id"] == h2["id"]
    return h1["id"] == h2["id"] or (h1["host"].lower(), int(h1.get("port") or 22)) == (h2["host"].lower(), int(h2.get("port") or 22))


def sync_overlap(h1, p1, h2, p2):
    """Liegen zwei Ordner auf derselben Maschine ineinander?"""
    return _same_machine(h1, h2) and (_under(p1, p2) or _under(p2, p1))


def sync_backup_rel(h, root, hosts, bak):
    """Liegt der BACKUP-Ordner in diesem Sync-Ordner? → relativer Pfad ("" = derselbe Ordner), sonst None.
    Ein BACKUP darin wird beim Abgleich ausgelassen; ein Sync-Ordner unterhalb des BACKUP-Ordners stört nicht."""
    if not bak or bak["host"] not in hosts or not _same_machine(h, hosts[bak["host"]]) or not _under(bak["path"], root):
        return None
    return bak["path"][len(root):].strip("/")


def sync_check(sftp, path, quick=False):
    """Ordner auflösen und Lesen/Schreiben mit einer Testdatei prüfen → (echter Pfad, Abweichung der Uhr in s oder None).
    quick = bei rclone-Speichern ohne Testdatei (jeder Zugriff dort dauert)."""
    path = sftp.normalize(resolve(sftp, path))
    rc = isinstance(sftp, RcFS)
    if path == "/" and not rc:
        abort(400, "Das Hauptverzeichnis / kann nicht gewählt werden")
    if not stat.S_ISDIR(sftp.stat(path).st_mode):
        abort(400, "Das ist kein Ordner")
    if rc and quick:
        return path, None
    try:
        sftp.listdir_attr(path)
    except PermissionError:
        abort(403, "Keine Leserechte in diesem Ordner")
    tmp = posixpath.join(path, SYNC_TMP + "test-" + uuid.uuid4().hex[:8])
    data = os.urandom(1024)
    now = time.time()
    try:
        try:
            with sftp.open(tmp, "wb") as f:
                f.write(data)
        except OSError as ex:
            abort(403, f"{tr('Keine Schreibrechte in diesem Ordner')} ({ex})" if rc else "Keine Schreibrechte in diesem Ordner")
        with sftp.open(tmp, "rb") as f:
            if f.read() != data:
                abort(500, "Die Testdatei kam verändert zurück")
        clock = (sftp.lstat(tmp).st_mtime or 0) - now
    finally:
        try:
            sftp.remove(tmp)
        except OSError:
            pass
    return path, None if rc else int(clock)


def _sync_ignored(name):
    return name.startswith((SYNC_TMP, ".syncapp-tmp-", ".Trash-")) or name == "lost+found"


# --- SYNC mit rclone-Speichern. Vergleich und Regeln sind dieselben (sync_plan), nur Einlesen und Übertragen laufen
# über rclone auf dem rclone-Rechner, in Stapeln. Besonderheiten:
# * Speicher ohne eigenes Dateidatum (z. B. manche WebDAV) zeigen die Hochladezeit → „times“ False, siehe sync_plan(nt).
# * Ein abgebrochenes Hochladen kann eine halbe Datei hinterlassen. Vorher wird sie als „busy“ in den Merkzettel
#   geschrieben und beim nächsten Lauf neu hochgeladen, statt als „neuere Datei“ zurückzukommen.
# * Heruntergeladen wird in einen Zwischenordner im Ziel, erst fertige Dateien werden an ihren Platz verschoben.
SYNC_RC_IDLE = 600               # Sekunden, die rclone ohne jede Ausgabe arbeiten darf
SYNC_RC_FILES, SYNC_RC_BYTES = 400, 2 * 1024 ** 3        # Stapelgröße
_RC_PARTIAL = re.compile(r"\.[0-9a-zA-Z]{6,10}\.partial$")


def sync_rc(j, rc, args, names=None, line_cb=None):
    """rclone ausführen → (code, stdout, stderr). names = Dateiliste, im Befehl als "$L" (für --files-from-raw).
    rclone startet nur mit vollständiger Liste: Ohne Einträge würde es ALLE Dateien nehmen – auch beim Löschen."""
    cmd = rc.cmd(args)
    if names is not None:
        if not names:
            raise ValueError("leere Dateiliste")
        cmd = "exec sh -c " + shlex.quote(
            "L=$(mktemp) || exit 1; trap 'rm -f \"$L\"' EXIT; trap 'exit 1' HUP TERM PIPE; cat > \"$L\"; "
            f"[ \"$(wc -l < \"$L\")\" -eq {len(names)} ] || {{ echo 'Dateiliste unvollständig' >&2; exit 1; }}; " + cmd)
    ch = rc.base.open_channel()
    out, err, seen, last = bytearray(), bytearray(), 0, time.time()
    try:
        ch.exec_command(wrap(cmd))
        if names is not None:
            ch.sendall("".join(n + "\n" for n in names).encode())
        ch.shutdown_write()
        while True:
            if j.get("_stalled") or j["cancel"]:
                check_cancel(j)
            end, got = ch.exit_status_ready(), False
            if ch.recv_ready():
                out += ch.recv(65536)
                got = True
            if ch.recv_stderr_ready():
                err += ch.recv_stderr(65536)
                got = True
                while line_cb and (n := err.find(b"\n", seen)) >= 0:
                    line_cb(err[seen:n].decode("utf-8", "replace"))
                    seen = n + 1
                if line_cb and seen > 65536:
                    del err[:seen]
                    seen = 0
            if got:
                last = time.time()
            elif end:
                break
            elif ch.closed:
                raise RuntimeError(tr("Verbindung abgebrochen"))
            else:
                time.sleep(0.02)
            if time.time() - last < SYNC_RC_IDLE:
                j["_beat"] = time.time()
        code = ch.recv_exit_status()
        if code < 0:
            raise RuntimeError(tr("Verbindung abgebrochen"))
    finally:
        ch.close()
    i = out.find(MARK)
    return code, (out[i + len(MARK):] if i >= 0 else out).decode("utf-8", "replace"), err.decode("utf-8", "replace")


def sync_rc_info(j, rc):
    """Eigenschaften des Speichers: times = Dateidatum setzbar, fold = Groß-/Kleinschreibung egal, empty = leere Ordner möglich."""
    code, out, _ = sync_rc(j, rc, "backend features " + shlex.quote(rc.remote + ":"))
    try:
        d = json.loads(out) if code == 0 else {}
    except ValueError:
        d = {}
    f = d.get("Features") or {}
    return {"times": 0 < (d.get("Precision") or 0) <= SYNC_TOL * 10 ** 9, "fold": f.get("CaseInsensitive", True),
            "empty": f.get("CanHaveEmptyDirectories", True)}


def sync_scan_rc(j, rc, root, label, omit=None):
    """Wie sync_scan, für einen rclone-Speicher. Ein unvollständiges Listing ist ein Fehler, nie „gelöscht“."""
    t = {"files": {}, "dirs": set(), "blocked": {omit: ""} if omit else {}, "links": 0}
    j["current"] = f"{label}: {root}"
    code, out, err = sync_rc(j, rc, "lsjson -R --no-mimetype " + rc.spec(root))
    if code:
        rc_raise(code, err, root)
    for x in json.loads(out.strip() or "[]"):
        p = x["Path"]
        if omit and _under(p, omit) or any(_sync_ignored(n) for n in p.split("/")) or _RC_PARTIAL.search(p):
            continue
        if x.get("IsDir"):
            t["dirs"].add(p)
        elif p in t["files"]:
            t["blocked"][p] = tr("mehrere Dateien mit demselben Namen")
        elif (x.get("Size") or 0) < 0:
            t["blocked"][p] = tr("Größe unbekannt (Online-Dokument?) – übersprungen")
        else:
            t["files"][p] = (x.get("Size") or 0, _rc_time(x.get("ModTime")))
        while (p := p.rpartition("/")[0]) and p not in t["dirs"]:
            t["dirs"].add(p)
    return t


def sync_rc_names(a, b, fold):
    """Pfade sperren, die auf einem rclone-Speicher nicht eindeutig sind (Groß-/Kleinschreibung, Umlaut-Schreibweise)."""
    import unicodedata
    seen = {}
    for t in (a, b):
        for p in list(t["files"]) + list(t["dirs"]):
            if "\n" in p or "\r" in p:
                a["blocked"][p] = tr("Zeilenumbruch im Namen – übersprungen")
                continue
            k = unicodedata.normalize("NFC", p)
            seen.setdefault(k.casefold() if fold else k, set()).add(p)
    for k in sorted(seen):
        if len(seen[k]) > 1:
            for p in seen[k]:
                a["blocked"][p] = tr("Name gibt es in verschiedenen Schreibweisen (Groß/klein, Umlaute) – übersprungen")


def _sync_stat(j, side, root, names):
    """Aktueller Stand mehrerer Dateien → {pfad: (größe, zeit)}; fehlende sind nicht enthalten."""
    r = {}
    if side.get("rc"):
        code, out, err = sync_rc(j, side["rc"], '--files-from-raw "$L" lsjson -R --no-mimetype ' + side["rc"].spec(root), names)
        if code == 3:
            return r
        if code:
            rc_raise(code, err, root)
        for x in json.loads(out.strip() or "[]"):
            if not x.get("IsDir"):
                r[x["Path"]] = (x.get("Size") or 0, _rc_time(x.get("ModTime")))
        return r
    for p in names:
        check_cancel(j)
        try:
            s = side["sftp"].lstat(posixpath.join(root, p))
            r[p] = (s.st_size, int(s.st_mtime)) if stat.S_ISREG(s.st_mode) else (-1, -1)
        except FileNotFoundError:
            pass
    return r


def _sync_rc_copy(j, rc, src, dst, names, errs):
    """Stapel mit „rclone copy“ übertragen → Menge der wirklich kopierten Pfade; Fehlertexte kommen nach errs."""
    copied, before, last = set(), j["done"], [""]

    def line(ln):
        try:
            d = json.loads(ln)
        except ValueError:
            last[0] = ln.strip() or last[0]
            return
        if isinstance(d.get("stats"), dict):
            j["done"] = before + int(d["stats"].get("bytes") or 0)
            return
        p, msg = d.get("object"), str(d.get("msg") or "")
        if d.get("level") in ("error", "critical", "fatal"):
            last[0] = msg
            if p:
                errs[p] = msg
        elif p and re.match(r"(Multi-thread )?Copied \(", msg):
            copied.add(p)
            errs.pop(p, None)
            j["current"] = p

    code, _, err = sync_rc(j, rc, '--files-from-raw "$L" --ignore-times --use-json-log -v --stats 1s --stats-log-level NOTICE '
                                  f"copy {src} {dst}", names, line)
    if code and not copied and not errs:
        raise RuntimeError(rc_errmsg(last[0]) or f"rclone: Code {code}")
    return copied


def _sync_rc_put(j, src, rc, sp, dp, info, times):
    """Eine Datei von einem anderen Rechner in den Speicher leiten (rclone rcat) und, wenn möglich, das Datum setzen."""
    ch = rc.base.open_channel()
    n = 0
    try:
        ch.exec_command(wrap(rc.cmd("rcat " + rc.spec(dp))))
        with src["sftp"].open(sp, "rb") as fin:
            fin.prefetch(info[0])
            while True:
                check_cancel(j)
                buf = fin.read(CHUNK)
                if not buf:
                    break
                ch.sendall(buf)
                n += len(buf)
                j["done"] += len(buf)
        ch.shutdown_write()
        end = time.time() + SYNC_RC_IDLE * 3             # der Speicher nimmt große Dateien erst jetzt ganz an
        while not ch.exit_status_ready():
            if ch.closed or time.time() > end:
                raise RuntimeError(tr("Verbindung abgebrochen"))
            check_cancel(j)
            time.sleep(0.05)
        code = ch.recv_exit_status()
        if code:
            raise RuntimeError(rc_errmsg(_drain_stderr(ch)) or f"rclone: Code {code}")
    finally:
        ch.close()
    if times or not n:
        stamp = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(info[1]))
        code, _, err = sync_rc(j, rc, (f"touch --timestamp {stamp} " if times else "touch ") + rc.spec(dp))
        if code and times:         # ohne Dateidatum meldet touch einen Fehler, legt die leere Datei aber an
            raise RuntimeError(rc_errmsg(err) or f"rclone: Code {code}")


def sync_xfer(j, src, sroot, dst, droot, items, errs):
    """Dateien [(pfad, stand_quelle)] übertragen → {pfad: neuer Stand am Ziel}. Was fehlt, steht in errs oder hat sich geändert."""
    infos = dict(items)
    spec = lambda s, root: s["rc"].spec(root) if s.get("rc") else shlex.quote(root)
    rc = dst.get("rc") or src.get("rc")
    native = rc and src["native"] and dst["native"]
    if dst.get("rc"):
        if native:
            done = _sync_rc_copy(j, rc, spec(src, sroot), spec(dst, droot), list(infos), errs)
        else:
            done = set()
            for p, info in items:
                j["current"] = p
                try:
                    _sync_rc_put(j, src, rc, posixpath.join(sroot, p), posixpath.join(droot, p), info, dst["info"]["times"])
                    done.add(p)
                except Cancelled:
                    raise
                except Exception as ex:
                    check_cancel(j)
                    if not rc.base.transport or not rc.base.transport.is_active():
                        raise RuntimeError(tr("Verbindung abgebrochen")) from ex
                    errs[p] = err_text(ex)
        now = _sync_stat(j, dst, droot, sorted(done)) if done else {}
        for p in done:
            if p not in now or now[p][0] != infos[p][0]:
                errs[p] = tr("Kopie ist unvollständig oder die Datei hat sich gerade geändert")
        return {p: v for p, v in now.items() if p in infos and v[0] == infos[p][0]}
    r, d = {}, dst["sftp"]
    _sync_mkdirs(d, droot)
    stage = posixpath.join(droot, f"{SYNC_TMP}d-{j['id']}")
    try:
        if native:
            d.mkdir(stage)
            done = _sync_rc_copy(j, rc, spec(src, sroot), shlex.quote(stage), list(infos), errs)
        for i, (p, info) in enumerate(items):
            check_cancel(j)
            path, tmp = posixpath.join(droot, p), posixpath.join(stage, p)
            try:
                if native and p not in done:
                    continue
                if native and d.lstat(tmp).st_size != info[0]:
                    errs[p] = tr("Kopie ist unvollständig oder die Datei hat sich gerade geändert")
                    continue
                _sync_mkdirs(d, posixpath.dirname(path))
                try:
                    old = d.lstat(path)
                except FileNotFoundError:
                    old = None
                if native:
                    if old:
                        for f, v in ((d.chown, (old.st_uid, old.st_gid)), (d.chmod, (stat.S_IMODE(old.st_mode),))):
                            try:
                                f(tmp, *v)
                            except OSError:
                                pass
                    d.posix_rename(tmp, path)
                elif not _sync_put(j, src, dst, posixpath.join(sroot, p), path, info,
                                   posixpath.join(posixpath.dirname(path), f"{SYNC_TMP}{j['id']}-{i}"), old is not None):
                    continue
                n = d.lstat(path)
                r[p] = (n.st_size, int(n.st_mtime))
            except Cancelled:
                raise
            except Exception as ex:
                check_cancel(j)
                if not dst["conn"].transport or not dst["conn"].transport.is_active():
                    raise RuntimeError(tr("Verbindung abgebrochen")) from ex
                errs[p] = err_text(ex)
    finally:
        if native:
            try:
                dst["conn"].run(f"rm -rf -- {shlex.quote(stage)}", timeout=60)
            except Exception:
                pass
    return r


def _sync_chunks(acts):
    """Kopier-/Löschaktionen in Stapel teilen."""
    cur, size = [], 0
    for x in acts:
        n = (x[3] or x[4])[0]
        if cur and (len(cur) >= SYNC_RC_FILES or size + n > SYNC_RC_BYTES):
            yield cur
            cur, size = [], 0
        cur.append(x)
        size += n
    if cur:
        yield cur


def sync_apply_rc(j, acts, sides, roots, names, Z, zroot, base, busy, stats, say, note, save):
    """Plan ausführen, wenn ein rclone-Speicher beteiligt ist (Seite oder BACKUP); gleiche Sicherungen wie im SFTP-Weg."""
    late = tr("hat sich gerade geändert – kommt beim nächsten Mal dran")

    def fail(p, msg):
        j["errors"].append(f"{p}: {msg}")
        say(f"✗ {p}: {msg}")

    def finish(x):
        j["files"] += 1
        say(_sync_text(x, names))

    for k in "ab":
        o = "b" if k == "a" else "a"
        S, O = sides[k], sides[o]
        rcs = S.get("rc")
        # 1. Löschen: erst ins BACKUP, dann hier entfernen
        for part in _sync_chunks([x for x in acts if x[0] == "del" and x[1] == k] if Z else []):
            ps = [x[2] for x in part]
            j["current"] = f"{names[k]}: {ps[0]}"
            now, there = _sync_stat(j, S, roots[k], ps), _sync_stat(j, O, roots[o], ps)
            items = {x[2]: (x[3] or x[4]) for x in part}
            good = [(p, i) for p, i in items.items() if now.get(p) == tuple(i) and p not in there]
            errs, count = {}, j["done"]
            saved = sync_xfer(j, S, roots[k], Z, zroot, good, errs) if good else {}
            j["done"] = count                                      # zählt nicht zum Kopierfortschritt
            safe = [p for p in saved if saved[p][0] == items[p][0]]
            now = _sync_stat(j, S, roots[k], safe) if safe else {}
            safe = [p for p in safe if now.get(p) == tuple(items[p])]
            if rcs and safe:
                _, _, err = sync_rc(j, rcs, '--files-from-raw "$L" delete ' + rcs.spec(roots[k]), safe)
                for p in _sync_stat(j, S, roots[k], safe):
                    errs[p] = rc_errmsg(err) or tr("Löschen fehlgeschlagen")
            for p in safe if not rcs else []:
                try:
                    S["sftp"].remove(posixpath.join(roots[k], p))
                except OSError as ex:
                    errs[p] = err_text(ex)
            for x in part:
                p = x[2]
                if p in errs:
                    fail(p, errs[p])
                elif p in safe:
                    base["files"].pop(p, None)
                    stats["del"] += 1
                    finish(x)
                else:
                    note(f"{p}: {late}")
            save()
        # 2. Leere Ordner entfernen
        for x in [x for x in acts if x[0] == "rmdir" and x[1] == k]:
            check_cancel(j)
            if Z is None and any(y[0] == "del" for y in acts):
                break
            try:
                S["sftp"].rmdir(posixpath.join(roots[k], x[2]))
            except FileNotFoundError:
                pass
            except OSError:
                note(f"{x[2]}/: {tr('Ordner bleibt, er ist nicht leer')}")
                continue
            base["dirs"].discard(x[2])
            finish(x)
        # 3. Ordner anlegen; im Speicher nur die untersten ohne Dateien, alle anderen entstehen dabei von selbst
        mk = [x for x in acts if x[0] == "mkdir" and x[1] == k]
        inner = set()
        for x in mk + [x for x in acts if x[0] == "copy" and x[1] == k] if rcs else []:
            p = x[2]
            while (p := p.rpartition("/")[0]) and p not in inner:
                inner.add(p)
        for x in mk:
            check_cancel(j)
            if x[2] in inner:
                continue
            j["current"] = f"{names[k]}: {x[2]}"
            try:
                path = posixpath.join(roots[k], x[2])
                S["sftp"].mkdir(path) if rcs else _sync_mkdirs(S["sftp"], path)
                base["dirs"].add(x[2])
                finish(x)
            except Exception as ex:
                check_cancel(j)
                fail(x[2] + "/", err_text(ex))
    # 4. Kopieren
    for k in "ab":
        o = "b" if k == "a" else "a"
        S, O = sides[k], sides[o]
        for part in _sync_chunks([x for x in acts if x[0] == "copy" and x[1] == k]):
            ps = [x[2] for x in part]
            j["current"] = f"{names[k]}: {ps[0]}"
            now = _sync_stat(j, S, roots[k], ps)
            srcs = None if O.get("rc") else _sync_stat(j, O, roots[o], ps)
            items = []
            for _, _, p, x, y in part:
                want, src = (y, x) if k == "b" else (x, y)
                if (p in busy or now.get(p) == (tuple(want) if want else None)) and (srcs is None or srcs.get(p) == tuple(src)):
                    items.append((p, src))
            before, errs, got = j["done"], {}, {}
            if items:
                if S.get("rc"):
                    busy.update({p: k for p, _ in items})
                    save()
                got = sync_xfer(j, O, roots[o], S, roots[k], items, errs)
            j["done"] = before + sum(i[0] for p, i in items)
            infos = dict(items)
            for x in part:
                p = x[2]
                if p in got:
                    src = infos[p]
                    base["files"][p] = [*src, *got[p]] if k == "b" else [*got[p], *src]
                    busy.pop(p, None)
                    stats[k] += 1
                    finish(x)
                elif p in errs:
                    fail(p, errs[p])
                else:
                    note(f"{p}: {late}")
            save()


# --- Eine Protokolldatei für alle Syncs: <Datenordner>/sync/sync.log (ab 5 MB wird daraus sync.log.1)
SYNC_LOG = os.path.join(SYNC_DIR, "sync.log")
SYNC_LOG_MAX = 5 * 1024 * 1024
_sync_log_lock = threading.Lock()


def sync_log(name, line):
    """Eine Zeile mit Datum und Name des Syncs anhängen. Fehler dabei dürfen keinen Sync stören."""
    text = " ".join(f"{time.strftime('%Y-%m-%d %H:%M:%S')}  [{name}] {line}".splitlines()) + "\n"
    try:
        with _sync_log_lock:
            os.makedirs(SYNC_DIR, mode=0o700, exist_ok=True)
            if os.path.exists(SYNC_LOG) and os.path.getsize(SYNC_LOG) > SYNC_LOG_MAX:
                os.replace(SYNC_LOG, SYNC_LOG + ".1")
            with open(os.open(SYNC_LOG, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600), "a", encoding="utf-8", errors="replace") as f:
                f.write(text)
    except OSError as ex:
        app.logger.warning("SYNC-Log: %s", ex)


def sync_log_monthly(now=None):
    """Protokoll einmal im Monat leeren: am vorletzten Tag (war der Dienst da aus, am letzten)."""
    t = time.localtime(now)
    if t.tm_mday < calendar.monthrange(t.tm_year, t.tm_mon)[1] - 1:
        return False
    mark, month = os.path.join(SYNC_DIR, "log-cleared"), time.strftime("%Y-%m", t)
    if _read_text(mark).strip() == month:
        return False
    os.makedirs(SYNC_DIR, mode=0o700, exist_ok=True)
    with _sync_log_lock:
        for f in (SYNC_LOG, SYNC_LOG + ".1"):
            try:
                os.remove(f)
            except FileNotFoundError:
                pass
    _write_private(mark, month + "\n")
    return True


def sync_scan(j, sftp, root, label, omit=None):
    """Ordner rekursiv einlesen → {files: {pfad: (größe, zeit)}, dirs: set, blocked: {pfad: grund}, links: n}.
    blocked = Zustand unbekannt (nicht lesbar, Symlink, Sonderdatei): wird samt Inhalt nie angefasst.
    omit = relativer Pfad, der ausgelassen wird (BACKUP-Ordner im Sync-Ordner); gilt dadurch auch auf der Gegenseite."""
    t = {"files": {}, "dirs": set(), "blocked": {omit: ""} if omit else {}, "links": 0}
    todo = [""]
    while todo:
        check_cancel(j)
        d = todo.pop()
        full = posixpath.join(root, d) if d else root
        j["current"] = f"{label}: {d or root}"
        try:
            ents = sftp.listdir_attr(full)
        except (PermissionError, UnicodeError) as ex:
            if not d:
                raise
            t["dirs"].discard(d)
            t["blocked"][d] = tr("nicht lesbar") if isinstance(ex, PermissionError) else tr("Dateiname ist nicht in UTF-8")
            continue
        except FileNotFoundError:
            if not d:
                raise
            t["dirs"].discard(d)         # gerade verschwunden – beim nächsten Lauf eindeutig
            t["blocked"][d] = tr("hat sich gerade geändert")
            continue
        for a in ents:
            n, m = a.filename, a.st_mode or 0
            rel = posixpath.join(d, n) if d else n
            if omit and rel == omit:
                continue
            if _sync_ignored(n):
                if n.startswith(SYNC_TMP) and stat.S_ISREG(m) and time.time() - (a.st_mtime or 0) > 86400:
                    try:
                        sftp.remove(posixpath.join(full, n))    # Rest eines abgebrochenen Laufs
                    except OSError:
                        pass
            elif stat.S_ISLNK(m):
                t["blocked"][rel] = ""
                t["links"] += 1
            elif stat.S_ISDIR(m):
                t["dirs"].add(rel)
                todo.append(rel)
            elif stat.S_ISREG(m):
                t["files"][rel] = (a.st_size or 0, int(a.st_mtime or 0))
            else:
                t["blocked"][rel] = tr("Sonderdatei übersprungen")
    return t


def sync_plan(direction, delete, base, a, b, nt=False):
    """Vergleichen, ohne etwas anzufassen → (Aktionen, Hinweise, Anzahl unverändert).

    base = {"files": {pfad: [a_größe, a_zeit, b_größe, b_zeit]}, "dirs": set}; bereits gleiche Dateien werden darin
    vermerkt, beidseitig verschwundene gestrichen. Aktion: (op, seite, pfad, a_info, b_info), seite = wo geändert wird;
    op = del | rmdir | mkdir | copy. Reihenfolge: löschen, Ordner entfernen, Ordner anlegen, kopieren.
    nt = eine Seite ist ein Speicher, der statt des Dateidatums die Hochladezeit zeigt: Ohne Merkzettel gilt gleiche Größe als
    gleich, bei verschiedener Größe wird nur ersetzt, was sicher älter ist; mit Merkzettel gewinnt die geänderte Seite."""
    to_b, to_a = direction != "ba", direction != "ab"
    blocked = {**a["blocked"], **b["blocked"]}
    notes = [f"{p}: {why}" for p, why in sorted(blocked.items()) if why]
    links = a["links"] + b["links"]
    if links:
        notes.append(tr("{n} Symlinks werden nicht synchronisiert").replace("{n}", str(links)))

    def skip(p):
        """Liegt der Pfad in einem unbekannten Bereich?"""
        if not blocked:
            return False
        while p:
            if p in blocked:
                return True
            p = p.rpartition("/")[0]
        return False

    bf, bd, same = base["files"], base["dirs"], 0
    dels, rmd, mkd, copies = [], [], [], []
    files = sorted(set(a["files"]) | set(b["files"]))
    dirs = sorted(a["dirs"] | b["dirs"])
    for p in files:
        if skip(p):
            continue
        x, y, e = a["files"].get(p), b["files"].get(p), bf.get(p)
        xc = x is not None and (e is None or list(x) != e[:2])
        yc = y is not None and (e is None or list(y) != e[2:])
        if x and y:
            if not xc and not yc:
                same += 1
                continue
            diff = x[1] - y[1]
            if nt and (e is None and x[0] == y[0]):
                bf[p] = [*x, *y]
                same += 1
                continue
            if nt and e is None and (nt == "ab" or diff * (1 if nt == "a" else -1) > 0):
                notes.append(f"{p}: {tr('verschiedene Größe, der Speicher kennt aber kein Dateidatum – bitte selbst entscheiden')}")
                continue
            if nt and e is not None and xc != yc:
                side = "b" if xc else "a"
            elif abs(diff) <= SYNC_TOL:
                if x[0] == y[0]:
                    bf[p] = [*x, *y]
                    same += 1
                    continue
                if direction != "both":
                    side = "b" if to_b else "a"
                elif xc != yc:
                    side = "b" if xc else "a"
                else:
                    notes.append(f"{p}: {tr('gleiches Datum, aber verschiedene Größe – bitte selbst entscheiden')}")
                    continue
            else:
                side = "b" if diff > 0 else "a"
            if not (to_b if side == "b" else to_a):
                notes.append(f"{p}: {tr('Datei im Ziel ist neuer und bleibt erhalten')}")
                continue
            copies.append(("copy", side, p, x, y))
            continue
        # Nur auf einer Seite vorhanden
        have, chg = ("a", xc) if x else ("b", yc)
        other = "b" if have == "a" else "a"
        fwd, back = (to_b, to_a) if have == "a" else (to_a, to_b)     # darf dorthin kopiert / hier gelöscht werden?
        if e is None or (fwd and (not back or chg)):
            if fwd:
                copies.append(("copy", other, p, x, y))
        elif chg:
            notes.append(f"{p}: {tr('in der Quelle gelöscht, im Ziel aber geändert – bleibt erhalten')}")
        elif delete:
            dels.append(("del", have, p, x, y))
    present = set(files)
    for p in [p for p in bf if p not in present and not skip(p)]:
        del bf[p]
    for p in dirs:
        if skip(p):
            continue
        ina, inb = p in a["dirs"], p in b["dirs"]
        if ina and inb:
            bd.add(p)
            continue
        have, other = ("a", "b") if ina else ("b", "a")
        fwd, back = (to_b, to_a) if ina else (to_a, to_b)
        if fwd and (p not in bd or not back):
            mkd.append(("mkdir", other, p, None, None))
        elif p in bd and delete and back:
            rmd.append(("rmdir", have, p, None, None))
    for p in [p for p in bd if p not in a["dirs"] and p not in b["dirs"] and not skip(p)]:
        bd.discard(p)
    # Ordner nur entfernen, wenn darin nichts erhalten bleibt; sonst auf der Gegenseite wieder anlegen
    gone = {x[2] for x in dels}
    keep = set()
    for p in [f for f in files if f not in gone] + list(blocked) + [d for d in dirs if d not in {x[2] for x in rmd}]:
        while (p := p.rpartition("/")[0]) and p not in keep:
            keep.add(p)
    for x in [x for x in rmd if x[2] in keep]:
        other = "b" if x[1] == "a" else "a"
        if to_b if other == "b" else to_a:
            mkd.append(("mkdir", other, x[2], None, None))
    rmd = sorted((x for x in rmd if x[2] not in keep), key=lambda x: x[2], reverse=True)
    return dels + rmd + sorted(mkd, key=lambda x: x[2]) + copies, notes, same


def sync_danger(acts, base, a, b):
    """Warntext bei ungewöhnlichen Löschungen (leerer Ordner = Laufwerk nicht eingebunden?), sonst ""."""
    da, db = (sum(1 for x in acts if x[0] == "del" and x[1] == s) for s in "ab")
    n = da + db
    if da and not b["files"] or db and not a["files"]:
        return tr("Ein Ordner ist LEER. Ist das Laufwerk dort eingebunden? Auf der anderen Seite würden {n} Dateien gelöscht.").replace("{n}", str(n))
    if n > 50 or (n >= 5 and n * 4 > len(base["files"])):
        return tr("Ungewöhnlich viele Löschungen: {n} Dateien.").replace("{n}", str(n))
    return ""


def _sync_same(info, sftp, path):
    """Ist die Datei noch so wie beim Einlesen? info None = es darf dort nichts geben."""
    try:
        s = sftp.lstat(path)
    except FileNotFoundError:
        return info is None
    return info is not None and stat.S_ISREG(s.st_mode) and (s.st_size, int(s.st_mtime)) == tuple(info)


def _sync_mkdirs(sftp, path):
    """Ordner samt Elternordnern anlegen."""
    try:
        if not stat.S_ISDIR(sftp.stat(path).st_mode):
            raise RuntimeError(tr("Es gibt dort eine Datei gleichen Namens"))
    except FileNotFoundError:
        parent = posixpath.dirname(path)
        if parent != path:
            _sync_mkdirs(sftp, parent)
        sftp.mkdir(path)


def _sync_put(j, src, dst, sp, dp, info, tmp, replace):
    """Datei von Seite src nach dst kopieren: Zwischendatei, Größe prüfen, Datum setzen, dann erst umbenennen.
    src/dst = {"id", "conn", "sftp"}. replace = vorhandene Zieldatei ersetzen (Besitzer bleibt)."""
    s_sftp, d_sftp = src["sftp"], dst["sftp"]
    if s_sftp is d_sftp:
        # Zum Lesen ein eigener Kanal: prefetch und set_pipelined auf demselben nehmen sich die Antworten weg und hängen ewig
        if "read" not in src:
            src["read"] = src["conn"].sftp()
        s_sftp = src["read"]
    done = False
    before = j["done"]
    try:
        if src["conn"] is dst["conn"] and info[0] > 4 * 1024 * 1024:
            run_copy(j, src["conn"], f"cp -- {shlex.quote(sp)} {shlex.quote(tmp)}")
            j["done"] += info[0]
        else:
            with s_sftp.open(sp, "rb") as fin:
                fin.prefetch(info[0])
                with d_sftp.open(tmp, "wb") as fout:
                    fout.set_pipelined(True)
                    while True:
                        check_cancel(j)
                        buf = fin.read(CHUNK)
                        if not buf:
                            break
                        fout.write(buf)
                        j["done"] += len(buf)
        if not _sync_same(info, s_sftp, sp):
            return False
        st = d_sftp.lstat(tmp)
        if st.st_size != info[0]:
            raise RuntimeError(tr("Kopie ist unvollständig (Datenträger voll?)"))
        old = d_sftp.lstat(dp) if replace else None
        if old and (old.st_uid, old.st_gid) != (st.st_uid, st.st_gid):
            try:
                d_sftp.chown(tmp, old.st_uid, old.st_gid)
            except OSError:
                pass
        try:
            m = old if isinstance(s_sftp, RcFS) else s_sftp.lstat(sp)      # rclone-Speicher kennen keine Rechte
            if m:
                d_sftp.chmod(tmp, stat.S_IMODE(m.st_mode))
        except OSError:
            pass
        d_sftp.utime(tmp, (info[1], info[1]))
        try:
            d_sftp.posix_rename(tmp, dp)
        except (FileNotFoundError, PermissionError):
            raise
        except OSError:                          # Server ohne posix-rename: alte Datei erst beiseite legen
            if old:
                d_sftp.rename(dp, tmp + ".alt")
            try:
                d_sftp.rename(tmp, dp)
            except OSError:
                if old:
                    d_sftp.rename(tmp + ".alt", dp)
                raise
            if old:
                d_sftp.remove(tmp + ".alt")
        done = True
        return True
    finally:
        if not done:
            j["done"] = before
            try:
                d_sftp.remove(tmp)
            except Exception:
                pass


def _sync_text(x, names):
    """Eine Aktion als Protokollzeile."""
    op, side, p, a, b = x
    to = names[side]
    if op == "del":
        return f"✕ {to}: {p}"
    if op == "rmdir":
        return f"✕ {to}: {p}/"
    if op == "mkdir":
        return f"→ {to}: {p}/"
    return f"→ {to}: {p}" + ("" if (b if side == "b" else a) is None else f"  ({tr('neuer')})")


def _sync_token(acts):
    """Prüfsumme der heiklen Aktionen (Löschen, Ersetzen): Eine Bestätigung gilt nur für genau diesen Plan."""
    hot = [x[:3] for x in acts if x[0] == "del" or (x[0] == "copy" and x[3] and x[4])]
    return hashlib.sha256(json.dumps(hot).encode()).hexdigest()[:24]


def job_sync(j, s, trigger, confirm):
    """Einen Sync ausführen. confirm = Prüfsumme des im Browser bestätigten Plans (oder None)."""
    sid, log, stats = s["id"], [], {"a": 0, "b": 0, "del": 0, "notes": 0}
    conns, result = {}, {"ok": False, "msg": ""}
    j["_beat"], j["_stall"], j["_close"] = time.time(), STALL_SFTP, []
    threading.Thread(target=watch_job, args=(j,), daemon=True).start()

    def say(line):
        sync_log(s["name"], line)
        if len(log) < 5000:
            log.append(line)

    def note(line):
        stats["notes"] += 1
        say("⚠ " + line)

    def side(hid):
        """Eigene Verbindung zum Rechner (frisch, damit keine alte aus der Zeit vor dem Ausschalten benutzt wird)."""
        if hid not in conns and is_rc(hid):
            rs = rc_ready()
            c = RcConn(hid[len(RC_PREFIX):], rs)
            c.own = side(rs["host"])["conn"]
            conns[hid] = {"id": hid, "conn": c.own, "sftp": c.sftp(), "rc": c, "native": True}
        elif hid not in conns:
            c = Conn(find_host(hid))
            j["_close"].append(c)
            sync_connect(c)
            rh = {h["id"]: h for h in load_cfg()["hosts"]}.get(rc_settings().get("host"))
            conns[hid] = {"id": hid, "conn": c, "sftp": c.sftp(),        # native: rclone erreicht diese Dateien direkt
                          "native": bool(rh) and _same_machine(c.h, rh) and c.h["user"] == rh["user"]}
        return conns[hid]

    try:
        j["current"] = tr("wartet auf einen anderen Sync")
        while _sync_queue[0] != j["id"]:
            check_cancel(j)
            time.sleep(0.3)
        cfg = load_cfg()
        hosts = sync_hosts(cfg, [s[k]["host"] for k in "ab"])
        for k in "ab":
            if s[k]["host"] not in hosts:
                raise RuntimeError(tr("Ein Rechner dieses Syncs ist nicht mehr eingerichtet"))
        names = {k: hosts[s[k]["host"]]["name"] for k in "ab"}
        if names["a"] == names["b"]:
            names = {k: f"{names[k]}:{s[k]['path']}" for k in "ab"}
        sync_log(s["name"], f"▶ {tr(SYNC_TRIGGER.get(trigger, trigger))}: {names['a']} {s['a']['path']} "
                            f"{dict(both='⇄', ab='→', ba='←')[s['dir']]} {names['b']} {s['b']['path']}")
        j["current"] = tr("Verbinden, Lesen und Schreiben prüfen")
        A, B = side(s["a"]["host"]), side(s["b"]["host"])
        roots, clocks = {}, {}
        for k, c in (("a", A), ("b", B)):
            check_cancel(j)
            try:
                real, clocks[k] = sync_check(c["sftp"], s[k]["path"], quick=True)
            except FileNotFoundError:
                raise RuntimeError(f"{names[k]}: {tr('Ordner fehlt (Laufwerk nicht eingebunden?)')} {s[k]['path']}") from None
            except Exception as ex:
                if getattr(ex, "description", None):
                    raise RuntimeError(f"{names[k]}: {tr(ex.description)}") from ex
                raise
            roots[k] = real
        bak = cfg.get("sync_backup")
        if s["del"]:
            if not bak or bak["host"] not in hosts:
                raise RuntimeError(tr("Kein BACKUP-Ordner eingerichtet"))
        omit = {k: sync_backup_rel(hosts[s[k]["host"]], roots[k], hosts, bak) for k in "ab"}
        if s["del"] and "" in omit.values():
            raise RuntimeError(tr("Dieser Ordner ist als BACKUP-Ordner für gelöschte Dateien eingetragen und kann nicht zugleich synchronisiert werden. Bitte im SYNC-Fenster über „BACKUP-Ordner …“ einen anderen BACKUP-Ordner wählen") + f": {bak['path']}")
        if sync_overlap(hosts[s["a"]["host"]], roots["a"], hosts[s["b"]["host"]], roots["b"]):
            raise RuntimeError(tr("Die beiden Ordner dürfen nicht ineinander liegen"))
        if None not in clocks.values() and abs(clocks["a"] - clocks["b"]) > 120:
            note(tr("Die Uhren der Rechner gehen {n} Minuten auseinander – „neuer“ kann falsch sein").replace("{n}", str(abs(clocks["a"] - clocks["b"]) // 60)))

        st = sync_state(s, hosts)
        base = {"files": st["files"], "dirs": set(st.get("dirs") or [])}
        busy = dict(st.get("busy") or {})              # angefangene Uploads {pfad: seite}, siehe sync_apply_rc
        rcs = [k for k, c in (("a", A), ("b", B)) if c.get("rc")]
        if rcs or bak and is_rc(bak["host"]):
            j["_stall"] = max(STALL_SFTP, 300)

        def save(ok):
            _sync_write(_sync_file(sid, ".json"), {"sig": sync_sig(s, hosts), "rule": [s["dir"], s["del"]], "ok": ok,
                                                   "files": base["files"], "dirs": sorted(base["dirs"]), "busy": busy})

        a, b = (sync_scan_rc(j, c["rc"], roots[k], names[k], omit[k]) if c.get("rc") else
                sync_scan(j, c["sftp"], roots[k], names[k], omit[k]) for k, c in (("a", A), ("b", B)))
        nt = ""
        if rcs:
            trees = {"a": (a, A, b), "b": (b, B, a)}
            for k in rcs:
                tree, c, other = trees[k]
                c["info"] = sync_rc_info(j, c["rc"])
                nt += "" if c["info"]["times"] else k
                if not c["info"]["empty"]:
                    tree["dirs"] |= other["dirs"]              # der Speicher kennt keine leeren Ordner
            for p, k in list(busy.items()):
                tree, _, other = trees[k]
                if p in other["files"]:                        # halber Upload: neu hochladen
                    tree["files"].pop(p, None)
                    base["files"].pop(p, None)
                elif p in tree["files"]:
                    tree["blocked"][p] = tr("wurde nicht vollständig hochgeladen und fehlt in der Quelle – bitte selbst prüfen")
                else:
                    del busy[p]
            sync_rc_names(a, b, any(trees[k][1]["info"]["fold"] for k in rcs))
        for k in "ab":
            if omit[k]:
                say(f"{names[k]}: " + tr("BACKUP-Ordner {p} liegt im Sync-Ordner und wird nicht mitsynchronisiert").replace("{p}", omit[k]))
        say(f"{names['a']}: {len(a['files'])} · {names['b']}: {len(b['files'])} {tr('Dateien')}")
        j["current"] = tr("Vergleichen")
        acts, notes, same = sync_plan(s["dir"], s["del"], base, a, b, nt)
        for n in notes:
            note(n)
        danger = sync_danger(acts, base, a, b)
        token = _sync_token(acts)
        cnt = {k: sum(1 for x in acts if x[0] == "copy" and x[1] == k) for k in "ab"}
        size = {k: sum((x[3] if k == "b" else x[4])[0] for x in acts if x[0] == "copy" and x[1] == k) for k in "ab"}
        ndel = sum(1 for x in acts if x[0] == "del")
        if (not st["ok"] or danger) and confirm != token:
            # Nichts ändern: Plan ablegen, der Browser zeigt ihn und startet mit der Prüfsumme neu
            result.update(need=True, msg=danger or tr("Bitte Plan ansehen und bestätigen"))
            pending = {"token": token, "danger": danger, "first": not st["ok"], "names": names, "copy": cnt, "size": size,
                       "del": {k: sum(1 for x in acts if x[0] == "del" and x[1] == k) for k in "ab"}, "same": same,
                       "notes": notes[:100], "acts": [_sync_text(x, names) for x in acts[:500]], "more": max(0, len(acts) - 500)}
            sync_last_update(sid, pending=pending)
            j["need"] = True
            return
        sync_last_update(sid, pending=None)
        save(st["ok"])

        # Platz prüfen, bevor etwas geschrieben wird
        for k, c in (("a", A), ("b", B)):
            if size[k] and c.get("rc"):
                code, out, _ = sync_rc(j, c["rc"], "about --json " + shlex.quote(c["rc"].remote + ":"))
                try:
                    free = json.loads(out).get("free") if code == 0 else None
                except ValueError:
                    free = None
                if free is not None and free < size[k]:
                    raise RuntimeError(f"{names[k]}: {tr('Zu wenig Speicherplatz')}")
            elif size[k]:
                code, out, _ = c["conn"].run(f"df -Pk -- {shlex.quote(roots[k])}", timeout=20)
                f = out.strip().splitlines()[-1].split() if code == 0 and out.strip() else []
                if len(f) >= 6 and f[3].isdigit() and int(f[3]) * 1024 < size[k] + 20 * 1024 * 1024:
                    raise RuntimeError(f"{names[k]}: {tr('Zu wenig Speicherplatz')}")

        j["total"], j["done"], j["indeterminate"] = sum(size.values()), 0, not sum(size.values())
        Z, stamp = None, time.strftime("%Y-%m-%d_%H-%M-%S")
        safe = re.sub(r'[/\\:*?"<>|\x00-\x1f]', "_", s["name"]).strip(". ") or sid
        if ndel:
            try:
                Z = side(bak["host"])
                sync_check(Z["sftp"], bak["path"], quick=True)
                if Z.get("rc"):
                    Z["info"] = sync_rc_info(j, Z["rc"])
            except Cancelled:
                raise
            except Exception as ex:
                Z = None
                note(tr("BACKUP-Rechner: {e} – {n} Löschungen werden später nachgeholt").replace("{n}", str(ndel))
                     .replace("{e}", tr(getattr(ex, "description", None) or err_text(ex))))
        saved, late = time.time(), tr("hat sich gerade geändert – kommt beim nächsten Mal dran")
        rcway = rcs or Z and Z.get("rc")
        if rcway:
            sync_apply_rc(j, acts, {"a": A, "b": B}, roots, names, Z, Z and posixpath.join(bak["path"], stamp, safe),
                          base, busy, stats, say, note, lambda: save(st["ok"]))
        for i, (op, k, p, x, y) in enumerate(() if rcway else acts):
            check_cancel(j)
            if op in ("del", "rmdir") and Z is None and ndel:
                continue
            c, o = (A, B) if k == "a" else (B, A)
            path = posixpath.join(roots[k], p)
            opath = posixpath.join(roots["b" if k == "a" else "a"], p)
            j["current"] = f"{names[k]}: {p}"
            try:
                if op == "mkdir":
                    _sync_mkdirs(c["sftp"], path)
                    base["dirs"].add(p)
                elif op == "rmdir":
                    try:
                        c["sftp"].rmdir(path)
                    except FileNotFoundError:
                        pass
                    except PermissionError:
                        raise
                    except OSError:
                        note(f"{p}/: {tr('Ordner bleibt, er ist nicht leer')}")
                        continue
                    base["dirs"].discard(p)
                elif op == "del":
                    if not _sync_same(x or y, c["sftp"], path):
                        note(f"{p}: {late}")
                        continue
                    try:
                        if stat.S_ISREG(o["sftp"].lstat(opath).st_mode):
                            note(f"{p}: {late}")
                            continue
                    except FileNotFoundError:
                        pass
                    bdst = posixpath.join(bak["path"], stamp, safe, p)
                    _sync_mkdirs(Z["sftp"], posixpath.dirname(bdst))
                    moved = False
                    if Z["id"] == c["id"]:
                        try:
                            c["sftp"].rename(path, bdst)       # gleiches Laufwerk: verschieben (überschreibt nie)
                            moved = True
                        except OSError:
                            pass
                    if not moved:
                        total = j["done"]
                        ok = _sync_put(j, c, Z, path, bdst, x or y, posixpath.join(posixpath.dirname(bdst), f"{SYNC_TMP}{j['id']}-{i}"), False)
                        j["done"] = total                      # zählt nicht zum Kopierfortschritt
                        if not ok or not _sync_same(x or y, c["sftp"], path):
                            note(f"{p}: {late}")
                            continue
                        if Z["sftp"].lstat(bdst).st_size != (x or y)[0]:
                            raise RuntimeError(tr("BACKUP-Kopie unvollständig – nichts gelöscht"))
                        c["sftp"].remove(path)
                    base["files"].pop(p, None)
                    stats["del"] += 1
                else:
                    src = x if k == "b" else y
                    if not _sync_same(src, o["sftp"], opath) or not _sync_same(y if k == "b" else x, c["sftp"], path):
                        note(f"{p}: {late}")
                        continue
                    _sync_mkdirs(c["sftp"], posixpath.dirname(path))
                    if not _sync_put(j, o, c, opath, path, src, posixpath.join(posixpath.dirname(path), f"{SYNC_TMP}{j['id']}-{i}"), (y if k == "b" else x) is not None):
                        note(f"{p}: {late}")
                        continue
                    n = c["sftp"].lstat(path)
                    new = [n.st_size, int(n.st_mtime)]
                    base["files"][p] = [*src, *new] if k == "b" else [*new, *src]
                    stats[k] += 1
                j["files"] += 1
                say(_sync_text((op, k, p, x, y), names))
            except Cancelled:
                raise
            except Exception as ex:
                check_cancel(j)
                for q in (A, B):                               # Verbindung weg? Dann nicht jede weitere Datei versuchen
                    if not q["conn"].transport or not q["conn"].transport.is_active():
                        raise RuntimeError(f"{find_host(q['id'])['name']}: {tr('Verbindung abgebrochen')}") from ex
                j["errors"].append(f"{p}: {err_text(ex)}")
                say(f"✗ {p}: {err_text(ex)}")
            finally:
                if time.time() - saved > 15:
                    save(st["ok"])
                    saved = time.time()
        # Bestätigt gilt der Sync erst, wenn ein bestätigter Lauf ohne Fehler durchging
        save(st["ok"] or (confirm == token and not j["errors"]))
        result["ok"] = not j["errors"]
    except Cancelled:
        result["msg"] = j["error"] if j.get("_stalled") else tr("Abgebrochen")
        raise
    except Exception as ex:
        result["msg"] = tr(getattr(ex, "description", None) or err_text(ex))
        if getattr(ex, "description", None) or isinstance(ex, paramiko.AuthenticationException):
            result["msg"] = tr("Anmeldung fehlgeschlagen") if isinstance(ex, paramiko.AuthenticationException) else result["msg"]
            raise RuntimeError(result["msg"]) from ex
        raise
    finally:
        try:
            if "base" in locals() and "st" in locals() and "save" in locals():
                if not result["ok"] and not result.get("need") and "acts" in locals():
                    save(st["ok"])                            # auch nach Abbruch merken, was schon erledigt ist
        finally:
            _sync_queue.remove(j["id"])
            for c in conns.values():
                threading.Thread(target=_close_quiet, args=(c["conn"],), daemon=True).start()
            if j.get("_stalled") and not result["msg"]:
                result["msg"] = j["error"]
            parts = [f"{stats[k]} → {names[k]}" for k in "ba" if stats[k]] if "names" in locals() else []
            if stats["del"]:
                parts.append(f"{stats['del']} {tr('gelöscht')}")
            text = ", ".join(parts) or (tr("alles aktuell") if result["ok"] else "")
            if j["errors"] and not result["msg"]:
                result["msg"] = f"{len(j['errors'])} {tr('Fehler')}"
            msg = " – ".join(x for x in (result["msg"], text) if x)
            say(("✓ " if result["ok"] else "… " if result.get("need") else "✗ ") + msg)
            sync_last_update(sid, t=int(time.time()), ok=result["ok"], need=bool(result.get("need")), msg=msg,
                             notes=stats["notes"], trigger=trigger, log=log, skip=None)
            with _sync_lock:
                _sync_jobs.pop(sid, None)


def sync_start(s, trigger, confirm=None):
    """Sync als Hintergrund-Auftrag starten; läuft er schon, kommt der laufende Auftrag zurück."""
    with _sync_lock:
        j = _sync_jobs.get(s["id"])
        if j and j["state"] == "running":
            return j
        j = new_job("sync", f"SYNC: {s['name']}")
        j.update(bg=True, sync=s["id"], src_host=s["a"]["host"], src_dir=s["a"]["path"],
                 dst_host=s["b"]["host"], dst_dir=s["b"]["path"], indeterminate=True)
        _sync_jobs[s["id"]] = j
        _sync_queue.append(j["id"])
    start_job(j, job_sync, dict(s), trigger, confirm)
    return j


# --- Zeitplan: Crontab-Zeile (Minute Stunde Tag Monat Wochentag) in der Zeitzone des Servers
SYNC_TRIGGER = {"hand": "von Hand", "cron": "Zeitplan", "start": "nach Einschalten"}
CRON_WORDS = {"@hourly": "0 * * * *", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@weekly": "0 0 * * 0", "@monthly": "0 0 1 * *"}
CRON_NAMES = [{}, {}, {}, {n: i + 1 for i, n in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())},
              {n: i for i, n in enumerate("sun mon tue wed thu fri sat".split())}]
CRON_RANGE = [(0, 59), (0, 23), (1, 31), (1, 12), (0, 7)]


def cron_parse(expr):
    """Crontab-Zeile → (fünf Mengen, Tag eingeschränkt?, Wochentag eingeschränkt?); ValueError bei Fehlern."""
    f = CRON_WORDS.get(expr.strip().lower(), expr).split()
    if len(f) != 5:
        raise ValueError(tr("Die Crontab-Zeile braucht fünf Felder: Minute Stunde Tag Monat Wochentag"))
    sets = []
    for i, field in enumerate(f):
        lo, hi = CRON_RANGE[i]
        vals = set()
        for part in field.lower().split(","):
            m = re.fullmatch(r"(\*|\w+)(?:-(\w+))?(?:/(\d+))?", part)
            try:
                if not m:
                    raise ValueError
                step = int(m[3]) if m[3] else 1
                num = lambda x: CRON_NAMES[i][x] if x in CRON_NAMES[i] else int(x)
                if m[1] == "*":
                    if m[2]:
                        raise ValueError
                    x, y = lo, hi
                else:
                    x = num(m[1])
                    y = num(m[2]) if m[2] else hi if m[3] else x
                if step < 1 or not lo <= x <= y <= hi:
                    raise ValueError
            except ValueError:
                raise ValueError(tr("Crontab-Zeile, ungültiges Feld: ") + part) from None
            vals.update(range(x, y + 1, step))
        sets.append(vals)
    if 7 in sets[4]:
        sets[4].add(0)
    return sets, not f[2].startswith("*"), not f[4].startswith("*")


def _cron_day(c, t):
    """Passt der Tag? Wie bei cron: sind Tag UND Wochentag eingeschränkt, genügt einer von beiden."""
    (_, _, dom, mon, dow), rd, rw = c
    if t.tm_mon not in mon:
        return False
    d, w = t.tm_mday in dom, (t.tm_wday + 1) % 7 in dow
    return (d or w) if rd and rw else d and w


def cron_match(c, t):
    return t.tm_min in c[0][0] and t.tm_hour in c[0][1] and _cron_day(c, t)


def cron_next(c, now=None, n=1):
    """Die nächsten n Zeitpunkte (Unix-Zeit), höchstens rund vier Jahre im Voraus."""
    out, now = [], now or time.time()
    d = time.localtime(now)
    for k in range(1500):
        noon = time.mktime((d.tm_year, d.tm_mon, d.tm_mday + k, 12, 0, 0, 0, 0, -1))
        day = time.localtime(noon)
        if not _cron_day(c, day):
            continue
        for h in sorted(c[0][1]):
            for m in sorted(c[0][0]):
                t = time.mktime((day.tm_year, day.tm_mon, day.tm_mday, h, m, 0, 0, 0, -1))
                if t > now and time.localtime(t).tm_hour == h:
                    out.append(int(t))
                    if len(out) >= n:
                        return out
    return out


def sync_auto(s, trigger):
    """Automatischer Start (Zeitplan, Rechner eingeschaltet): nur wenn beide Rechner da sind und der erste Lauf bestätigt ist."""
    cfg = load_cfg()
    hosts = sync_hosts(cfg)
    pair = [hosts.get(s[k]["host"]) for k in "ab"]
    why = ""
    if not all(pair):
        why = tr("Ein Rechner dieses Syncs ist nicht mehr eingerichtet")
    elif not sync_state(s, hosts)["ok"]:
        why = tr("Der erste Lauf muss von Hand gestartet und bestätigt werden")
    else:
        off = [h["name"] for h in pair if not host_up(h)]
        if off:
            why = tr("Nicht erreichbar: ") + ", ".join(dict.fromkeys(off))
    if why:
        sync_last_update(s["id"], skip={"t": int(time.time()), "msg": why, "trigger": trigger})
        sync_log(s["name"], f"⏭ {tr(SYNC_TRIGGER.get(trigger, trigger))} – {tr('ausgelassen')}: {why}")
        return
    sync_start(s, trigger)


def sync_scheduler():
    """Dauerläufer: Crontab-Zeilen jede Minute, dazu Rechner mit der Option „nach dem Einschalten“ beobachten."""
    minute, probed = time.strftime("%Y%m%d%H%M"), 0
    fails, off, due = {}, set(), {}          # Fehlversuche je Rechner, sicher ausgeschaltete, fällige Syncs {id: zeit}

    def auto(group, trigger):
        """Gleichzeitig fällige Syncs in der Reihenfolge der Liste einreihen (ein Thread, sonst entscheidet der Zufall)."""
        def work():
            for s in group:
                try:
                    sync_auto(s, trigger)
                except Exception as ex:
                    app.logger.warning("SYNC %s: %s", s["name"], ex)
        if group:
            threading.Thread(target=work, daemon=True).start()

    while True:
        time.sleep(1)
        try:
            now = time.time()
            stamp = time.strftime("%Y%m%d%H%M", time.localtime(now))
            tick, look = stamp > minute, now - probed >= SYNC_PROBE     # > : die doppelte Stunde im Herbst zählt einmal
            if not (tick or look or due):
                continue
            cfg = load_cfg()
            syncs = cfg.get("syncs", [])
            if tick:
                minute = stamp
                sync_log_monthly(now)
                auto([s for s in syncs if s.get("cron") and cron_match(cron_parse(s["cron"]), time.localtime(now))], "cron")
            if look:
                probed = now
                watch = {s[k]["host"] for s in syncs if s.get("onstart") for k in "ab"}
                hosts = [h for h in cfg["hosts"] if h["id"] in watch]
                fails = {k: v for k, v in fails.items() if k in watch}
                off &= watch
                if hosts:
                    from concurrent.futures import ThreadPoolExecutor
                    with ThreadPoolExecutor(max_workers=min(16, len(hosts))) as ex:
                        up = list(ex.map(host_up, hosts))
                    for h, ok in zip(hosts, up):
                        if not ok:
                            fails[h["id"]] = fails.get(h["id"], 0) + 1
                            if fails[h["id"]] >= SYNC_OFF_AFTER:
                                off.add(h["id"])
                            continue
                        fails[h["id"]] = 0
                        if h["id"] in off:             # war aus, ist jetzt an
                            off.discard(h["id"])
                            for s in syncs:
                                if s.get("onstart") and h["id"] in (s["a"]["host"], s["b"]["host"]):
                                    due[s["id"]] = time.time() + s.get("delay", 60)
            ready = {k for k, t in due.items() if t <= time.time()}
            for sid in ready:
                del due[sid]
            auto([s for s in syncs if s["id"] in ready and s.get("onstart")], "start")
        except Exception as ex:
            app.logger.warning("SYNC-Zeitplan: %s", ex)


def sync_public(s, hosts):
    """Sync mit Zustand für den Browser."""
    last = _sync_json(_sync_file(s["id"], ".last.json"))
    d = {k: s.get(k) for k in ("id", "name", "a", "b", "dir", "del", "cron", "onstart", "delay")}
    d["confirmed"] = sync_state(s, hosts)["ok"]
    d["last"] = {k: last.get(k) for k in ("t", "ok", "need", "msg", "notes", "trigger")} if last.get("t") else None
    d["skip"], d["pending"] = last.get("skip"), bool(last.get("pending"))
    try:
        d["next"] = (cron_next(cron_parse(s["cron"])) or [None])[0] if s.get("cron") else None
    except ValueError:
        d["next"] = None
    j = _sync_jobs.get(s["id"])
    d["job"] = j["id"] if j and j["state"] == "running" else None
    d["wait"] = bool(d["job"]) and _sync_queue[:1] != [d["job"]]
    return d


@app.get("/api/sync")
def sync_list():
    """Alle Syncs mit Zustand, dazu der BACKUP-Ordner."""
    cfg = load_cfg()
    hosts = sync_hosts(cfg)
    return jsonify(syncs=[sync_public(s, hosts) for s in cfg.get("syncs", [])], backup=cfg.get("sync_backup"),
                   now=int(time.time()), tz=time.strftime("%Z"))


def _sync_side(d):
    """Eine Seite aus der Anfrage prüfen: Rechner erreichbar, Ordner les- und beschreibbar → ({host, path}, Uhr)."""
    if not isinstance(d, dict) or not d.get("path"):
        abort(400, "Bitte Rechner und Ordner wählen")
    h = find_host(d["host"])
    try:
        c = conn(h["id"])
        sync_connect(c.base if isinstance(c, RcConn) else c)
        sftp = c.sftp()
    except RuntimeError as ex:
        abort(502, str(ex))
    try:
        path, clock = sync_check(sftp, str(d["path"]))
    finally:
        sftp.close()
    return {"host": h["id"], "path": path}, clock


@app.post("/api/sync/check")
def sync_check_api():
    """Lese- und Schreibrechte eines Ordners prüfen."""
    side, clock = _sync_side(body())
    return jsonify(ok=True, clock=clock, **side)


@app.get("/api/sync/cron")
def sync_cron_api():
    """Crontab-Zeile prüfen und die nächsten drei Zeitpunkte liefern."""
    try:
        return jsonify(next=cron_next(cron_parse(request.args.get("expr", "")), n=3))
    except ValueError as ex:
        abort(400, str(ex))


@app.post("/api/sync/backup")
def sync_backup_set():
    """BACKUP-Ordner (einer für alle Syncs) prüfen und festlegen."""
    side, _ = _sync_side(body())
    with _cfg_lock:
        cfg = load_cfg()
        hosts = sync_hosts(cfg, [side["host"]])
        for s in cfg.get("syncs", []):
            for k in "ab":
                if s["del"] and s[k]["host"] in hosts and sync_backup_rel(hosts[s[k]["host"]], s[k]["path"], hosts, side) == "":
                    abort(400, tr("Dieser Ordner wird schon synchronisiert und kann nicht zugleich BACKUP-Ordner sein – bitte einen eigenen Ordner für gelöschte Dateien wählen") + f": {side['path']}")
        cfg["sync_backup"] = side
        save_cfg(cfg)
    return jsonify(ok=True, backup=side)


@app.post("/api/sync")
def sync_save():
    """Sync anlegen oder ändern. Neue oder geänderte Ordner werden vorher auf Lesen/Schreiben geprüft."""
    d = body()
    cfg = load_cfg()
    old = sync_find(d["id"], cfg) if d.get("id") else None
    name = str(d.get("name") or "").strip()[:80]
    if not name:
        abort(400, "Bitte einen Namen eingeben")
    if d.get("dir") not in ("both", "ab", "ba"):
        abort(400, "Ungültige Anfrage")
    cron = " ".join(str(d.get("cron") or "").split())
    if cron:
        try:
            cron_parse(cron)
        except ValueError as ex:
            abort(400, str(ex))
    try:
        delay = min(86400, max(0, int(d.get("delay") if d.get("delay") not in (None, "") else 60)))
    except (TypeError, ValueError):
        abort(400, "Ungültige Anfrage")
    sides = {}
    for k in "ab":
        x = d.get(k) or {}
        if old and x.get("host") == old[k]["host"] and x.get("path") == old[k]["path"]:
            sides[k] = old[k]          # unverändert: der Rechner darf gerade ausgeschaltet sein
        else:
            sides[k], _ = _sync_side(x)
    new = {"id": old["id"] if old else uuid.uuid4().hex[:10], "name": name, **sides, "dir": d["dir"], "del": bool(d.get("del")),
           "cron": cron, "onstart": bool(d.get("onstart")), "delay": delay}
    with _cfg_lock:
        cfg = load_cfg()
        hosts = sync_hosts(cfg, [sides[k]["host"] for k in "ab"])
        syncs = cfg.setdefault("syncs", [])
        if any(s["name"].lower() == name.lower() and s["id"] != new["id"] for s in syncs):
            abort(400, "Diesen Namen gibt es schon")
        bak = cfg.get("sync_backup")
        if new["del"] and not bak:
            abort(400, "Bitte zuerst den BACKUP-Ordner festlegen")
        if all(sides[k]["host"] in hosts for k in "ab"):
            if sync_overlap(hosts[sides["a"]["host"]], sides["a"]["path"], hosts[sides["b"]["host"]], sides["b"]["path"]):
                abort(400, "Die beiden Ordner dürfen nicht ineinander liegen")
            if new["del"] and any(sync_backup_rel(hosts[sides[k]["host"]], sides[k]["path"], hosts, bak) == "" for k in "ab"):
                abort(400, tr("Dieser Ordner ist als BACKUP-Ordner für gelöschte Dateien eingetragen und kann nicht zugleich synchronisiert werden. Bitte im SYNC-Fenster über „BACKUP-Ordner …“ einen anderen BACKUP-Ordner wählen") + f": {bak['path']}")
        i = next((i for i, s in enumerate(syncs) if s["id"] == new["id"]), None)
        if i is None:
            syncs.append(new)
        else:
            syncs[i] = new
        save_cfg(cfg)
    return jsonify(ok=True, id=new["id"])


@app.post("/api/sync/<sid>/run")
def sync_run_api(sid):
    """START-SYNC: beide Rechner prüfen, dann als Hintergrund-Auftrag starten."""
    s = sync_find(sid)
    hosts = sync_hosts(load_cfg())
    pair = [hosts.get(s[k]["host"]) for k in "ab"]
    if not all(pair):
        abort(400, "Ein Rechner dieses Syncs ist nicht mehr eingerichtet")
    off = [h["name"] for h in pair if not host_up(h)]
    if off:
        abort(502, tr("Nicht erreichbar: ") + ", ".join(dict.fromkeys(off)))
    return jsonify(job=job_public(sync_start(s, "hand", body().get("confirm"))))


@app.post("/api/sync/order")
def sync_order():
    """Reihenfolge der Syncs ändern: {id, up} verschiebt einen Sync um einen Platz."""
    d = body()
    with _cfg_lock:
        cfg = load_cfg()
        s = sync_find(d.get("id"), cfg)
        l = cfg["syncs"]
        i = l.index(s)
        n = i - 1 if d.get("up") else i + 1
        if 0 <= n < len(l):
            l[i], l[n] = l[n], l[i]
            save_cfg(cfg)
    return jsonify(ok=True)


@app.post("/api/sync/all")
def sync_all_api():
    """Alles Sync: alle Syncs der Liste in die Warteschlange stellen; Syncs mit ausgeschalteten Rechnern auslassen."""
    from concurrent.futures import ThreadPoolExecutor
    cfg = load_cfg()
    syncs, hosts = cfg.get("syncs", []), sync_hosts(cfg)
    used = [hosts[i] for i in dict.fromkeys(s[k]["host"] for s in syncs for k in "ab") if i in hosts]
    with ThreadPoolExecutor(max_workers=16) as ex:
        up = {h["id"] for h, ok in zip(used, ex.map(host_up, used)) if ok}
    started, skipped = [], []
    for s in syncs:
        off = [hosts[s[k]["host"]]["name"] if s[k]["host"] in hosts else "?" for k in "ab" if s[k]["host"] not in up]
        if off:
            msg = tr("Nicht erreichbar: ") + ", ".join(dict.fromkeys(off))
            sync_last_update(s["id"], skip={"t": int(time.time()), "msg": msg})
            sync_log(s["name"], f"⏭ {tr('ausgelassen')}: {msg}")
            skipped.append(f"{s['name']} ({msg})")
        else:
            sync_start(s, "hand")
            started.append(s["id"])
    return jsonify(started=started, skipped=skipped)


@app.get("/api/sync/log")
def sync_log_api():
    """Protokolldatei aller Syncs: das Ende als JSON oder mit ?dl=1 die ganze Datei zum Herunterladen."""
    dl, data = request.args.get("dl"), b""
    with _sync_log_lock:
        for f in (SYNC_LOG + ".1", SYNC_LOG):
            try:
                with open(f, "rb") as fh:
                    data += fh.read()
            except FileNotFoundError:
                pass
    if dl:
        return Response(data, mimetype="text/plain; charset=utf-8", headers={"Content-Disposition": "attachment; filename=sync.log"})
    cut = len(data) > 400000
    if cut:
        data = data[data.index(b"\n", len(data) - 400000) + 1:]
    return jsonify(text=data.decode("utf-8", "replace"), cut=cut)


@app.get("/api/sync/<sid>/last")
def sync_last_api(sid):
    """Protokoll des letzten Laufs und ein Plan, der auf Bestätigung wartet."""
    sync_find(sid)
    d = _sync_json(_sync_file(sid, ".last.json"))
    return jsonify(log=d.get("log") or [], pending=d.get("pending"), t=d.get("t"), msg=d.get("msg"))


@app.delete("/api/sync/<sid>")
def sync_delete(sid):
    """Sync aus der Liste entfernen (Dateien auf den Rechnern bleiben unberührt)."""
    j = _sync_jobs.get(sid)
    if j and j["state"] == "running":
        abort(409, "Dieser Sync läuft gerade – bitte erst abbrechen")
    with _cfg_lock:
        cfg = load_cfg()
        sync_find(sid, cfg)
        cfg["syncs"] = [s for s in cfg["syncs"] if s["id"] != sid]
        fav_drop(cfg, "sync", sid)
        save_cfg(cfg)
    for ext in (".json", ".last.json"):
        try:
            os.remove(_sync_file(sid, ext))
        except OSError:
            pass
    return jsonify(ok=True)


# --- Videos und Musik: ffprobe/ffmpeg auf dem Server, der die Oberfläche ausliefert.
# ffmpeg liest die Datei über eine interne Adresse mit kurzlebigem Kennwort (mit Range, also spulbar).
_raw_tokens = {}


@app.get("/api/pv/raw/<tok>")
def media_raw(tok):
    """Datei für ffmpeg (nur mit gültigem Kennwort)."""
    t = _raw_tokens.get(tok)
    if not t or t["exp"] < time.time():
        abort(404)
    sftp = conn(t["host"]).sftp()
    return range_response(sftp, t["host"], t["path"], sftp.stat(t["path"]).st_size)


def media_url(hid, path):
    """Interne Adresse einer Datei für ffmpeg."""
    now = time.time()
    for k in [k for k, v in list(_raw_tokens.items()) if v["exp"] < now]:
        _raw_tokens.pop(k, None)
    tok = secrets.token_urlsafe(24)
    _raw_tokens[tok] = {"host": hid, "path": path, "exp": now + 12 * 3600}
    ip = "127.0.0.1" if LISTEN in ("", "0.0.0.0", "::", "localhost") else LISTEN
    return f"http://{'[' + ip + ']' if ':' in ip else ip}:{PORT}/api/pv/raw/{tok}"


# Nur http: eine präparierte Datei (z. B. eine Abspielliste) darf ffmpeg keine Dateien des Servers öffnen lassen
FF_IN = ["-protocol_whitelist", "http,tcp"]


@app.get("/api/media/info")
def media_info():
    """Dauer, Bild- und Tonspuren einer Datei."""
    if not (shutil.which("ffprobe") and shutil.which("ffmpeg")):
        return jsonify(ok=False)
    try:
        r = subprocess.run(["ffprobe", "-v", "error", *FF_IN, "-show_format", "-show_streams", "-of", "json",
                            media_url(request.args["host"], request.args["path"])], capture_output=True, timeout=40)
        d = json.loads(r.stdout or b"{}")
    except (subprocess.TimeoutExpired, ValueError):
        d = {}
    v = a = None
    au = []
    for x in d.get("streams", []):
        if x.get("codec_type") == "video" and not v and not (x.get("disposition") or {}).get("attached_pic"):
            v = {"codec": x.get("codec_name"), "w": x.get("width"), "h": x.get("height"), "pix": x.get("pix_fmt"), "field": x.get("field_order")}
        elif x.get("codec_type") == "audio":
            g = x.get("tags") or {}
            au.append({"codec": x.get("codec_name"), "ch": x.get("channels"), "lang": g.get("language", ""), "title": g.get("title", "")})
    f = d.get("format") or {}
    return jsonify(ok=bool(v or au), dur=float(f.get("duration") or 0), start=float(f.get("start_time") or 0), fmt=f.get("format_name", ""), v=v, a=au)


@app.get("/api/media/key")
def media_key():
    """Schlüsselbild an oder vor Sekunde t: nur dort kann das Bild unverändert beginnen."""
    q = request.args
    t, start = max(0.0, float(q.get("t", 0))), float(q.get("start", 0))
    key = None
    try:
        r = subprocess.run(["ffprobe", "-v", "error", *FF_IN, "-select_streams", "V:0", "-read_intervals", f"{t + start:.3f}%+#1",
                            "-show_entries", "packet=pts_time", "-of", "csv=p=0", media_url(q["host"], q["path"])], capture_output=True, timeout=20)
        key = max(0.0, float(r.stdout.decode().split(",")[0].split()[0]) - start)
    except (subprocess.TimeoutExpired, ValueError, IndexError):
        pass
    return jsonify(t=key)


@app.get("/api/media/stream")
def media_stream():
    """Datei ab Sekunde t als MP4 streamen; Bild unverändert (v=copy) oder als H.264 umgerechnet."""
    if not shutil.which("ffmpeg"):
        abort(400, "ffmpeg fehlt auf dem Server")
    q = request.args
    t = max(0.0, float(q.get("t", 0)))
    cmd = ["ffmpeg", "-v", "error", "-nostdin", *FF_IN, "-ss", f"{t:.3f}", "-i", media_url(q["host"], q["path"]),
           "-map", "0:V:0?", "-map", f"0:a:{int(q.get('a', 0))}?", "-sn", "-dn"]
    if q.get("v") == "copy":
        cmd += ["-c:v", "copy"]
    else:
        cmd += ["-c:v", "libx264", "-preset", "superfast", "-crf", "22", "-pix_fmt", "yuv420p", "-g", "100",
                "-vf", "yadif=deint=interlaced,scale='trunc(min(1920,iw)/2)*2':-2"]
    cmd += ["-c:a", "aac", "-ac", "2", "-b:a", "160k", "-avoid_negative_ts", "make_zero", "-max_muxing_queue_size", "4096",
            "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-frag_duration", "1000000", "-f", "mp4", "pipe:1"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    first = p.stdout.read1(65536)
    if not first:
        p.kill()
        p.wait()
        abort(415, "Datei lässt sich nicht abspielen")

    def gen():
        """Ausgabe weiterreichen; beim Schließen oder Spulen endet ffmpeg."""
        try:
            b = first
            while b:
                yield b
                b = p.stdout.read1(65536)
        finally:
            p.kill()
            p.stdout.close()
            p.wait()
    return Response(gen(), mimetype="video/mp4", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


# --- Hintergrundbilder des virtuellen Desktops (vom eigenen PC hochgeladen)
WALL_DIR = os.path.join(DATA_DIR, "wallpapers")
WALL_MAX = 30 * 1024 * 1024


def wall_type(b):
    """Bildformat am Dateianfang erkennen (None = kein erlaubtes Bild)."""
    if b[:3] == b"\xff\xd8\xff":
        return "jpg"
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    return None


@app.get("/api/wallpapers")
def walls_list():
    """Hochgeladene Hintergrundbilder, neueste zuerst."""
    try:
        fs = [f for f in os.listdir(WALL_DIR) if re.fullmatch(r"[0-9a-f]{12}\.(jpg|png|webp)", f)]
    except FileNotFoundError:
        fs = []
    fs.sort(key=lambda f: os.path.getmtime(os.path.join(WALL_DIR, f)), reverse=True)
    return jsonify(files=fs)


@app.put("/api/wallpapers")
def walls_add():
    """Bild hochladen (Rumpf = Bilddatei)."""
    if (request.content_length or 0) > WALL_MAX:
        abort(413, "Bild ist zu groß (höchstens 30 MB)")
    data = request.stream.read(WALL_MAX + 1)
    ext = wall_type(data)
    if len(data) > WALL_MAX:
        abort(413, "Bild ist zu groß (höchstens 30 MB)")
    if not ext:
        abort(400, "Bitte ein Bild wählen (png, jpg, webp …)")
    os.makedirs(WALL_DIR, mode=0o700, exist_ok=True)
    name = f"{secrets.token_hex(6)}.{ext}"
    with open(os.path.join(WALL_DIR, name), "wb") as f:
        f.write(data)
    return jsonify(ok=True, file=name)


@app.route("/api/wallpapers/<name>", methods=["GET", "DELETE"])
def walls_file(name):
    """Bild ausliefern bzw. löschen."""
    p = os.path.join(WALL_DIR, name)
    if not re.fullmatch(r"[0-9a-f]{12}\.(jpg|png|webp)", name) or not os.path.isfile(p):
        abort(404)
    if request.method == "DELETE":
        os.remove(p)
        return jsonify(ok=True)
    from flask import send_file
    return send_file(p, max_age=31536000)


# --- Browser des virtuellen Desktops: Chromium läuft ohne Bildschirm auf diesem Server, die Oberfläche
# bekommt das Bild und schickt Maus und Tastatur. Gesteuert wird über eine Pipe (DevTools-Protokoll),
# es gibt also keinen offenen Port. Aufgerufen werden nur http- und https-Adressen (kein file://).
CHROME_DIR = os.path.join(DATA_DIR, "browser")
CHROME_IDLE = 180           # Sekunden ohne Tab, dann wird Chromium beendet
CHROME_TABS = 16
CHROME_JS = r"""(() => {
  // Auswahllisten zeichnet Chromium ohne Bildschirm nicht: Einträge an die Oberfläche melden
  addEventListener('mousedown', (e) => {
    const s = e.target.closest && e.target.closest('select');
    if (!s || s.multiple || s.size > 1 || s.disabled || e.button) return;
    e.preventDefault(); s.focus(); globalThis.sfcSel = s;
    sfcSelect(JSON.stringify({ i: s.selectedIndex, o: [...s.options].slice(0, 400).map((o) => [o.text.slice(0, 200), o.disabled]) }));
  }, true);
  // Seitentitel melden (die Ereignisse des DevTools-Protokolls lassen spätere Änderungen aus)
  let last = null;
  if (top === self) setInterval(() => { if (document.title !== last) sfcSelect(JSON.stringify({ t: last = document.title })); }, 400);
})()"""


def chrome_bin():
    """Pfad von Chromium/Chrome auf dem Server oder None."""
    return next((b for b in map(shutil.which, filter(None, [
        os.environ.get("SFC_CHROMIUM"), "chromium", "chromium-browser", "google-chrome-stable", "google-chrome"])) if b), None)


class Chrome:
    """Der eine Chromium-Prozess; Befehle und Ereignisse laufen als JSON (mit Nullbyte getrennt) über zwei Pipes."""
    def __init__(self):
        self.lock = threading.RLock()
        self.wlock = threading.Lock()
        self.proc = None
        self.n = 0
        self.wait = {}
        self.tabs = {}          # targetId → ChromeTab
        self.popups = set()     # von Seiten geöffnete Tabs, die noch kein Fenster haben
        self.downloads = {}
        self.idle = None

    def ensure(self):
        """Chromium starten, falls er nicht läuft."""
        with self.lock:
            if self.idle:
                self.idle.cancel()
                self.idle = None
            if self.proc and self.proc.poll() is None:
                return
            os.makedirs(os.path.join(CHROME_DIR, "dl"), mode=0o700, exist_ok=True)
            for f in os.listdir(CHROME_DIR):
                if f.startswith("Singleton"):       # Sperre eines früheren Laufs
                    os.remove(os.path.join(CHROME_DIR, f))
            r1, w1 = os.pipe()
            r2, w2 = os.pipe()
            # Chromium erwartet die Pipes als Deskriptor 3 und 4; ein kleiner Zwischenschritt legt sie dorthin
            fds = ("import fcntl,os,sys;a,b=(fcntl.fcntl(int(x),fcntl.F_DUPFD,20) for x in sys.argv[1:3]);"
                   "os.dup2(a,3);os.dup2(b,4);os.closerange(5,64);os.execv(sys.argv[3],sys.argv[3:])")
            self.proc = subprocess.Popen(
                [sys.executable, "-I", "-c", fds, str(r1), str(w2), chrome_bin(), "--headless=new", "--remote-debugging-pipe",
                 "--user-data-dir=" + CHROME_DIR, "--no-first-run", "--no-default-browser-check", "--disable-extensions",
                 "--disable-sync", "--password-store=basic", "--mute-audio", "about:blank"],
                pass_fds=(r1, w2), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            os.close(r1)
            os.close(w2)
            self.w = w1
            self.wait, self.tabs, self.popups = {}, {}, set()
            threading.Thread(target=self.reader, args=(r2, w1), daemon=True).start()
            v = self.call("Browser.getVersion", timeout=25)
            self.ua = v["userAgent"].replace("Headless", "")
            self.call("Target.setDiscoverTargets", {"discover": True})
            self.call("Browser.setDownloadBehavior", {"behavior": "allowAndName", "downloadPath": os.path.join(CHROME_DIR, "dl"), "eventsEnabled": True})

    def reader(self, fd, w):
        """Antworten und Ereignisse von Chromium verteilen."""
        buf = b""
        while True:
            try:
                b = os.read(fd, 1 << 20)
            except OSError:
                b = b""
            if not b:
                break
            buf += b
            if b"\0" not in b:
                continue
            *msgs, buf = buf.split(b"\0")
            for m in msgs:
                try:
                    self.dispatch(json.loads(m))
                except Exception as ex:
                    print("Browser:", repr(ex), file=sys.stderr)
        os.close(fd)
        os.close(w)
        for cb in list(self.wait.values()):
            cb({"error": {"message": "Browser beendet"}})
        for t in list(self.tabs.values()):
            t.send({"end": 1})

    def dispatch(self, d):
        if "id" in d:
            cb = self.wait.pop(d["id"], None)
            if cb:
                cb(d)
            return
        m, p = d.get("method"), d.get("params", {})
        if d.get("sessionId"):
            t = next((x for x in list(self.tabs.values()) if x.sid == d["sessionId"]), None)
            if t:
                t.event(m, p)
        elif m == "Target.targetCreated":
            i = p["targetInfo"]
            o = self.tabs.get(i.get("openerId"))
            if i["type"] == "page" and o:
                self.popups.add(i["targetId"])
                o.send({"popup": i["targetId"]})
        elif m == "Target.targetDestroyed":
            self.popups.discard(p["targetId"])
            t = self.tabs.pop(p["targetId"], None)
            if t:
                t.send({"end": 1})
        elif m == "Browser.downloadWillBegin":
            t = self.tabs.get(p.get("frameId")) or max(self.tabs.values(), key=lambda x: x.used, default=None)
            self.downloads[p["guid"]] = {"name": p.get("suggestedFilename") or "download", "tab": t}
        elif m == "Browser.downloadProgress" and p["state"] != "inProgress":
            x = self.downloads.get(p["guid"])
            if x and x["tab"]:
                x["tab"].send({"dl": p["guid"] if p["state"] == "completed" else "", "name": x["name"]})

    def post(self, method, params=None, sid=None, cb=None):
        """Befehl schicken, ohne auf die Antwort zu warten."""
        with self.wlock:
            self.n += 1
            n = self.n
            if cb:
                self.wait[n] = cb
            d = {"id": n, "method": method, "params": params or {}}
            if sid:
                d["sessionId"] = sid
            data = memoryview(json.dumps(d).encode() + b"\0")
            while data:
                data = data[os.write(self.w, data):]

    def call(self, method, params=None, sid=None, timeout=15):
        """Befehl schicken und auf die Antwort warten."""
        ev, out = threading.Event(), {}
        self.post(method, params, sid, lambda d: (out.update(d), ev.set()))
        if not ev.wait(timeout):
            raise RuntimeError("Browser antwortet nicht")
        if "error" in out:
            raise RuntimeError(out["error"].get("message", "?"))
        return out.get("result", {})

    def release(self):
        """Nach dem letzten Tab: Chromium nach einer Weile beenden."""
        with self.lock:
            if not self.tabs and not self.idle:
                self.idle = threading.Timer(CHROME_IDLE, self.stop, (True,))
                self.idle.daemon = True
                self.idle.start()

    def stop(self, idle=False):
        with self.lock:
            self.idle = None
            if (idle and self.tabs) or not self.proc or self.proc.poll() is not None:
                return
            try:
                self.post("Browser.close")
                self.proc.wait(10)
            except (OSError, subprocess.TimeoutExpired):
                self.proc.kill()
                self.proc.wait()
            shutil.rmtree(os.path.join(CHROME_DIR, "dl"), ignore_errors=True)
            self.downloads.clear()


CHROME = Chrome()


class ChromeTab:
    """Ein Tab: verbindet einen WebSocket der Oberfläche mit einer Seite in Chromium."""
    def __init__(self, ws):
        import queue
        self.ws, self.q = ws, queue.Queue()
        self.sid = self.tid = None
        self.used = time.time()
        self.loading = self.cur_t = 0
        self.dsf, self.last, self.still_t = 1, None, None
        self.lang = "de-DE,de,en" if (load_cfg().get("lang") or "de") == "de" else "en"

    def send(self, d):
        self.q.put(d)

    def sender(self):
        """Nachrichten an die Oberfläche (eigener Faden, damit ein langsamer Empfänger nichts blockiert)."""
        try:
            while True:
                d = self.q.get()
                if d is None:
                    return
                self.ws.send(d if isinstance(d, bytes) else json.dumps(d))
                if isinstance(d, dict) and d.get("end"):
                    self.ws.close()
        except Exception:
            pass

    def post(self, m, p=None, cb=None):
        try:
            CHROME.post(m, p, self.sid, cb)
        except OSError:
            self.send({"end": 1})

    def open(self, tid=None):
        """Neue Seite anlegen oder einen von einer Seite geöffneten Tab übernehmen."""
        CHROME.ensure()
        if len(CHROME.tabs) >= CHROME_TABS:
            raise RuntimeError(tr("Zu viele offene Tabs"))
        if tid:
            if tid not in CHROME.popups:
                raise RuntimeError(tr("Tab gibt es nicht mehr"))
            CHROME.popups.discard(tid)
        else:
            tid = CHROME.call("Target.createTarget", {"url": "about:blank"})["targetId"]
        self.tid = tid
        self.sid = CHROME.call("Target.attachToTarget", {"targetId": tid, "flatten": True})["sessionId"]
        CHROME.tabs[tid] = self
        for m, p in (("Page.enable", {}), ("Runtime.enable", {}),
                     ("Emulation.setUserAgentOverride", {"userAgent": CHROME.ua, "acceptLanguage": self.lang}),
                     ("Runtime.addBinding", {"name": "sfcSelect", "executionContextName": "sfc"}),
                     ("Page.addScriptToEvaluateOnNewDocument", {"source": CHROME_JS, "worldName": "sfc", "runImmediately": True}),
                     ("Page.setInterceptFileChooserDialog", {"enabled": True})):
            self.post(m, p)

    def shut(self):
        if self.still_t:
            self.still_t.cancel()
        self.q.put(None)
        if self.tid and CHROME.tabs.pop(self.tid, None):
            try:
                CHROME.post("Target.closeTarget", {"targetId": self.tid})
            except OSError:
                pass
        CHROME.release()

    def history(self):
        """Adresse sowie Zurück/Vor an die Oberfläche melden."""
        def cb(d):
            r = d.get("result")
            if r:
                i, e = r["currentIndex"], r["entries"]
                self.hist = r
                self.send({"url": e[i]["url"], "title": e[i]["title"], "back": i > 0 and (i > 1 or e[0]["url"] != "about:blank"), "fwd": i < len(e) - 1})
        self.post("Page.getNavigationHistory", {}, cb)

    def still(self):
        """Nach der letzten Änderung ein scharfes Standbild in voller Auflösung nachreichen."""
        def cb(d):
            r = d.get("result")
            if r:
                self.send(b"\0\0\0\0" + base64.b64decode(r["data"]))
        self.post("Page.captureScreenshot", {"format": "jpeg", "quality": 92}, cb)

    def event(self, m, p):
        """Ereignis der Seite (läuft im Lesefaden: hier nie auf Antworten warten)."""
        if m == "Page.screencastFrame":
            data = base64.b64decode(p["data"])
            self.send(int(p["sessionId"]).to_bytes(4, "big") + data)
            h = hash(data)
            if h != self.last:          # gleiches Bild (z. B. nach dem Standbild): kein neues Standbild
                self.last = h
                if self.still_t:
                    self.still_t.cancel()
                self.still_t = threading.Timer(0.25, self.still)
                self.still_t.daemon = True
                self.still_t.start()
        elif m == "Page.frameNavigated" and not p["frame"].get("parentId"):
            self.history()
        elif m == "Page.navigatedWithinDocument" and p["frameId"] == self.tid:
            self.history()
        elif m in ("Page.frameStartedLoading", "Page.frameStoppedLoading") and p["frameId"] == self.tid:
            self.send({"load": m == "Page.frameStartedLoading"})
        elif m == "Page.javascriptDialogOpening":
            self.send({"dlg": p["type"], "msg": p.get("message", ""), "def": p.get("defaultPrompt", "")})
        elif m == "Runtime.bindingCalled" and p["name"] == "sfcSelect":
            x = json.loads(p["payload"])
            if "t" in x:
                self.send({"title": str(x["t"])[:300]})
            else:
                self.sel_ctx = p["executionContextId"]
                self.send({"select": x})
        elif m == "Page.fileChooserOpened":
            self.send({"chooser": 1})
        elif m == "Inspector.targetCrashed":
            self.send({"crash": 1})

    def go(self, url):
        """Adresse aufrufen (nur http/https)."""
        if not re.match(r"https?://[^/\s]", url, re.I):
            self.send({"err": tr("Nur http- und https-Adressen"), "url": url})
            return

        def cb(d):
            e = (d.get("error") or {}).get("message") or (d.get("result") or {}).get("errorText")
            if e and e != "net::ERR_ABORTED":
                self.send({"err": e, "url": url, "cert": e.startswith("net::ERR_CERT")})
        self.post("Page.navigate", {"url": url}, cb)

    def evaluate(self, js, cb=None, ctx=None):
        self.post("Runtime.evaluate", {"expression": js, "returnByValue": True, **({"contextId": ctx} if ctx else {})},
                  cb and (lambda d: cb(((d.get("result") or {}).get("result") or {}).get("value"))))

    def message(self, d):
        """Eingabe aus der Oberfläche."""
        self.used = time.time()
        if "a" in d:
            self.post("Page.screencastFrameAck", {"sessionId": int(d["a"])})
        elif "m" in d:
            typ, x, y, btn, btns, clicks, mods = d["m"]
            self.post("Input.dispatchMouseEvent", {"type": typ, "x": x, "y": y, "button": btn, "buttons": btns, "clickCount": clicks, "modifiers": mods})
            if typ == "mouseMoved" and not btns and time.time() - self.cur_t > 0.12:
                self.cur_t = time.time()
                self.evaluate(f"(() => {{ const e = document.elementFromPoint({float(x)}, {float(y)}); if (!e) return ''; const c = getComputedStyle(e).cursor; "
                              "return c !== 'auto' ? c : e.closest('a[href]') ? 'pointer' : e.matches('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]), textarea, p, span, h1, h2, h3, li, td') ? 'text' : 'default'; })()",
                              lambda v: self.send({"cur": v or "default"}))
        elif "w" in d:
            x, y, dx, dy, mods = d["w"]
            self.post("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": x, "y": y, "deltaX": dx, "deltaY": dy, "modifiers": mods})
        elif "k" in d:
            typ, key, code, vk, mods, text, rep = d["k"]
            self.post("Input.dispatchKeyEvent", {"type": typ, "key": key, "code": code, "windowsVirtualKeyCode": vk, "modifiers": mods,
                                                 "autoRepeat": bool(rep), **({"text": text, "unmodifiedText": text} if text else {})})
        elif "t" in d:
            self.post("Input.insertText", {"text": str(d["t"])})
        elif "size" in d:
            w, h, z = d["size"]
            self.dsf = max(0.5, min(4, float(z)))
            self.last = None
            self.post("Emulation.setDeviceMetricsOverride", {"width": max(200, min(4000, int(w))), "height": max(120, min(3000, int(h))), "deviceScaleFactor": self.dsf, "mobile": False})
        elif "vis" in d:
            if d["vis"]:
                self.last = None
                self.post("Page.startScreencast", {"format": "jpeg", "quality": 70, "maxWidth": 4000, "maxHeight": 3000})
            else:
                self.post("Page.stopScreencast")
        elif "go" in d:
            self.go(str(d["go"]))
        elif "nav" in d:
            n = d["nav"]
            if n == "reload":
                self.post("Page.reload")
            elif n == "stop":
                self.post("Page.stopLoading")
            elif getattr(self, "hist", None):
                i = self.hist["currentIndex"] + (1 if n == "fwd" else -1)
                if 0 <= i < len(self.hist["entries"]):
                    self.post("Page.navigateToHistoryEntry", {"entryId": self.hist["entries"][i]["id"]})
        elif "copy" in d:
            self.evaluate("(() => { const a = document.activeElement; return a && a.value !== undefined && a.selectionStart != null ? a.value.slice(a.selectionStart, a.selectionEnd) : String(getSelection()); })()",
                          lambda v: self.send({"clip": v or ""}))
        elif "sel" in d:
            self.evaluate(f"(() => {{ const s = globalThis.sfcSel; if (!s) return; s.selectedIndex = {int(d['sel'])}; for (const n of ['input', 'change']) s.dispatchEvent(new Event(n, {{ bubbles: true }})); }})()",
                          ctx=getattr(self, "sel_ctx", None))
        elif "dlg" in d:
            self.post("Page.handleJavaScriptDialog", {"accept": bool(d["dlg"]), "promptText": str(d.get("text") or "")})
        elif "cert" in d:
            # Nutzer will die Seite trotz ungültigem Zertifikat (z. B. Proxmox im Heimnetz); gilt nur für diesen Tab
            self.post("Security.setIgnoreCertificateErrors", {"ignore": True})
            self.go(str(d["cert"]))


@app.route("/api/term/browser", websocket=True)
def browser_ws():
    """Ein Tab des Desktop-Browsers (unter /api/term/, weil nginx dort WebSockets durchreicht)."""
    import simple_websocket
    ws_origin()
    ws = simple_websocket.Server(request.environ, ping_interval=25, max_message_size=4 * 1024 * 1024)
    tab = ChromeTab(ws)
    threading.Thread(target=tab.sender, daemon=True).start()
    try:
        if not chrome_bin():
            raise RuntimeError(tr("Chromium fehlt auf dem Server"))
        tab.open(request.args.get("target"))
        tab.send({"ready": 1})
        if request.args.get("target"):
            tab.history()
        while True:
            tab.message(json.loads(ws.receive()))
    except simple_websocket.ConnectionClosed:
        pass
    except Exception as ex:
        tab.send({"fatal": str(ex)})
        tab.send({"end": 1})
        time.sleep(0.5)
    finally:
        tab.shut()
    return Response()


@app.get("/api/browser")
def browser_state():
    """Ist auf dem Server ein Chromium für den Desktop-Browser vorhanden?"""
    return jsonify(ok=bool(chrome_bin()))


@app.get("/api/browser/embed")
def browser_embed():
    """Ohne Chromium: Darf die Seite in einem Rahmen gezeigt werden? (X-Frame-Options / CSP frame-ancestors)
    Meldet nur ja/nein, damit die Oberfläche statt der Fehlerseite des Browsers einen eigenen Hinweis zeigen kann."""
    url = request.args.get("url", "")
    if not re.match(r"https?://", url, re.I):
        abort(400, "Ungültige Adresse")
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    try:
        try:
            resp = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=8, context=ctx)
        except urllib.error.HTTPError as ex:
            resp = ex
        with resp:
            xfo = (resp.headers.get("X-Frame-Options") or "").strip()
            csp = " ".join(resp.headers.get_all("Content-Security-Policy") or [])
    except Exception:
        return jsonify(ok=True)         # nicht prüfbar: der Rahmen zeigt dann selbst, was los ist
    m = re.search(r"frame-ancestors([^;]*)", csp, re.I)
    return jsonify(ok=(m.group(1).split() == ["*"]) if m else not xfo)


@app.delete("/api/browser")
def browser_clear():
    """Browser beenden und Cookies, Verlauf und Anmeldungen löschen."""
    CHROME.stop()
    shutil.rmtree(CHROME_DIR, ignore_errors=True)
    return jsonify(ok=True)


@app.get("/api/browser/dl/<guid>")
def browser_download(guid):
    """Im Desktop-Browser heruntergeladene Datei an den eigenen PC geben."""
    x = CHROME.downloads.get(guid)
    p = os.path.join(CHROME_DIR, "dl", guid)
    if not x or not os.path.isfile(p):
        abort(404)
    from flask import send_file
    return send_file(p, mimetype="application/octet-stream", as_attachment=True, download_name=x["name"])


# ---------------------------------------------------------------- ReDesk: entfernte Desktops (RDP und VNC) im Browser
# RDP: Je Verbindung läuft auf diesem Server ein unsichtbarer Bildschirm (Xvnc, nur über einen Unix-Socket erreichbar),
# darauf xfreerdp oder rdesktop. Der Browser zeigt den Bildschirm mit noVNC in einem Fenster. Ändert sich dessen Größe,
# ändert noVNC die Größe des Bildschirms, RD_WM zieht das Programmfenster nach und RDP meldet es dem entfernten Rechner.
# VNC: Der Server meldet sich beim VNC-Rechner an und reicht danach nur noch Daten durch.
# In beiden Fällen bleibt das Passwort auf dem Server (verschlüsselt in config.json, "redesk"). Ton: PulseAudio je
# Verbindung, dessen Ausgabe als PCM über einen zweiten WebSocket zum Browser geht.
RD_KINDS = ("xfreerdp", "rdesktop", "vnc")
RD_PORT = {"xfreerdp": 3389, "rdesktop": 3389, "vnc": 5900}
RD_KBD = {  # Tastatur: Layout des X-Servers, Kennung für Windows, Name bei rdesktop
    "de": ("de", "0x00000407", "de"), "ch": ("ch", "0x00000807", "de-ch"), "us": ("us", "0x00000409", "en-us"),
    "gb": ("gb", "0x00000809", "en-gb"), "fr": ("fr", "0x0000040C", "fr"), "it": ("it", "0x00000410", "it"),
    "es": ("es", "0x0000040A", "es"), "pl": ("pl", "0x00000415", "pl"), "dk": ("dk", "0x00000406", "da"),
    "se": ("se", "0x0000041D", "sv"), "no": ("no", "0x00000414", "no"),
}
RD_GRACE = 25           # Sekunden ohne Browser, dann endet die Verbindung (Neuladen, WLAN-Aussetzer)
RD_MAX = 12             # gleichzeitige Verbindungen
RD_RATE = 44100
# Freie Zusatz-Parameter: nur Schalter, die weder Dateien dieses Servers freigeben noch hier Programme starten
# (z. B. /drive, /action-script, /rdp2tcp oder rdesktop -r disk wären das).
RD_XF_OK = set("""admin aero app async-channels async-update authentication auto-reconnect auto-reconnect-max-retries
    bitmap-cache bpp cache cert client-build-number client-hostname clipboard codec-cache compression compression-level
    credentials-delegation disp dynamic-resolution encryption-methods fonts frame-ack gateway gdi gfx glyph-cache heartbeat jpeg
    jpeg-quality kbd load-balance-info max-fast-path-size menu-anims mouse-motion multitransport network nsc
    offscreen-cache old-license orientation pcb persistent-cache prevent-session-lock proxy relax-order-checks
    restricted-admin rfx rfx-mode scale scale-desktop scale-device sec server-name shell shell-dir smart-sizing
    sound span spn-class themes timeout tls unmap-buttons video vmconnect wallpaper window-drag""".split())
RD_RD_OK = {"-0": 0, "-4": 0, "-5": 0, "-b": 0, "-B": 0, "-e": 0, "-E": 0, "-m": 0, "-M": 0, "-N": 0, "-P": 0, "-t": 0, "-z": 0,
            "-a": 1, "-c": 1, "-k": 1, "-L": 1, "-n": 1, "-s": 1, "-V": 1, "-x": 1}
# Winziger Fenstermanager: hält alle Fenster auf Bildschirmgröße und meldet "map" (Fenster da) und "size B H".
RD_WM = r'''
import ctypes as C
X = C.CDLL("libX11.so.6"); L = C.c_long; V = C.c_void_p
X.XOpenDisplay.restype = V; X.XDefaultRootWindow.restype = L
quiet = C.CFUNCTYPE(C.c_int, V, V)(lambda d, e: 0); X.XSetErrorHandler(quiet)
d = V(X.XOpenDisplay(None)); root = L(X.XDefaultRootWindow(d)); s = X.XDefaultScreen(d); wins = []
size = [X.XDisplayWidth(d, s), X.XDisplayHeight(d, s)]
X.XSelectInput(d, root, L(1 << 20 | 1 << 19 | 1 << 17)); ev = (L * 24)()
def fit(w): X.XMoveResizeWindow(d, L(w), 0, 0, max(200, size[0] & ~1), max(200, size[1]))
print("ready", flush=True)
while True:
    X.XNextEvent(d, ev); t = ev[0] & 0xffffffff; w = ev[5]
    if t == 20:
        fit(w); X.XMapRaised(d, L(w)); X.XSync(d, 0); X.XSetInputFocus(d, L(w), 1, L(0))
        if w not in wins: wins.append(w)
        print("map", flush=True)
    elif t == 23: fit(w)
    elif t == 22 and w == root.value:
        i = C.cast(C.byref(ev, 48), C.POINTER(C.c_int))
        if [i[2], i[3]] != size:
            size[:] = [i[2], i[3]]
            for x in wins: fit(x)
            print("size", *size, flush=True)
    elif t in (17, 18) and w in wins:
        wins.remove(w)
        if wins: X.XSetInputFocus(d, L(wins[-1]), 1, L(0))
'''
_rd_sessions = {}
_rd_lock = threading.Lock()


def rd_bin(kind):
    """Pfad des Programms oder None; xfreerdp erst ab Version 3 (heißt bei Debian xfreerdp3)."""
    if kind == "xfreerdp":
        return shutil.which("xfreerdp3")
    return shutil.which(kind)


def rd_avail():
    x = bool(shutil.which("Xvnc") and shutil.which("setxkbmap"))
    return {"xfreerdp": x and bool(rd_bin("xfreerdp")), "rdesktop": x and bool(rd_bin("rdesktop")), "vnc": True,
            "audio": bool(shutil.which("pulseaudio") and shutil.which("parec"))}


def rd_find(rid, cfg=None):
    for r in (cfg or load_cfg()).get("redesk") or []:
        if r["id"] == rid:
            return r
    abort(404, "Verbindung nicht gefunden")


def rd_extra(kind, text):
    """Zusätzliche Parameter zerlegen und prüfen → Liste; ValueError bei nicht erlaubten."""
    try:
        args = shlex.split(text)
    except ValueError:
        raise ValueError(tr("Zusätzliche Parameter: Anführungszeichen nicht geschlossen"))
    out, i = [], 0
    while i < len(args):
        a = args[i]
        if kind == "xfreerdp":
            m = re.fullmatch(r"[/+-]([a-z0-9-]+)(?::(.*))?", a, re.S)
            if not m or m.group(1) not in RD_XF_OK or re.search(r"secrets-file|persist-file", m.group(2) or ""):
                raise ValueError(tr("Parameter nicht erlaubt: ") + a)
        elif kind == "rdesktop":
            if a not in RD_RD_OK or (RD_RD_OK[a] and i + 1 >= len(args)):
                raise ValueError(tr("Parameter nicht erlaubt: ") + a)
            if RD_RD_OK[a]:
                out.append(a)
                i += 1
                a = args[i]
        else:
            raise ValueError(tr("Parameter nicht erlaubt: ") + a)
        out.append(a)
        i += 1
    return out


def rd_cmd(r, pw, w, h, audio):
    """Programmaufruf → (Befehl, Eingabe für stdin). Das Passwort steht nie in der Prozessliste."""
    host = f"[{r['host']}]" if ":" in r["host"] else r["host"]
    kbd = RD_KBD.get(r.get("kbd"), RD_KBD["de"])
    extra = rd_extra(r["kind"], r.get("extra") or "")
    sound = r.get("sound") if r.get("sound") != "local" or audio else "off"
    if r["kind"] == "xfreerdp":
        a = [f"/v:{host}:{r['port']}", f"/u:{r.get('user') or ''}", f"/p:{pw}", f"/size:{max(200, w & ~1)}x{max(200, h)}",
             "/dynamic-resolution", "/cert:" + ("ignore" if r.get("cert") == "ignore" else "tofu"), f"/kbd:layout:{kbd[1]}",
             ("+" if r.get("clipboard") else "-") + "clipboard", ("+" if r.get("compress") else "-") + "compression",
             "-toggle-fullscreen", "/log-level:WARN"]
        if r.get("domain"):
            a.append(f"/d:{r['domain']}")
        if r.get("bpp"):
            a.append(f"/bpp:{r['bpp']}")
        a.append({"local": "/sound:sys:pulse", "remote": "/audio-mode:1"}.get(sound, "/audio-mode:2"))
        if r.get("printer"):
            a.append("/printer")
        if r.get("rfx"):
            a.append(f"/rfx-mode:{r['rfx']}")
        return [rd_bin("xfreerdp"), "/args-from:stdin"], "\n".join(a + extra) + "\n"
    a = [rd_bin("rdesktop"), "-v", "-k", kbd[2], "-g", f"{max(200, w & ~1)}x{max(200, h)}", "-a", str(r.get("bpp") or 32), "-T", "rdesktop"]
    if r.get("user"):
        a += ["-u", r["user"]]
    if r.get("domain"):
        a += ["-d", r["domain"]]
    if pw:
        a += ["-p", "-"]
    if r.get("compress"):
        a.append("-z")
    a += ["-r", {"local": "sound:local:alsa", "remote": "sound:remote"}.get(sound, "sound:off"),
          "-r", "clipboard:" + ("CLIPBOARD" if r.get("clipboard") else "off")]
    return a + extra + [f"{host}:{r['port']}"], (pw + "\n" if pw else "") + "yes\n"      # „yes“: Zertifikat annehmen


def rd_reason(kind, log, rc):
    """Aus der Ausgabe des Programms eine verständliche Meldung machen; '' = normal beendet."""
    for rx, msg in (
            (r"LOGON_FAILURE|AUTHENTICATION_FAILED|WRONG_PASSWORD|ACCESS_DENIED|INSUFFICIENT_PRIVILEGES|CredSSP.*fail|authentication failure",
             "Anmeldung abgelehnt: Benutzer oder Passwort falsch"),
            (r"ACCOUNT_LOCKED_OUT|ACCOUNT_DISABLED|ACCOUNT_RESTRICTION|ACCOUNT_EXPIRED", "Das Benutzerkonto ist gesperrt oder eingeschränkt"),
            (r"PASSWORD_EXPIRED|PASSWORD_MUST_CHANGE|PASSWORD_CERTAINLY_EXPIRED", "Das Passwort ist abgelaufen und muss auf dem Rechner geändert werden"),
            (r"does not match the certificate used for previous",
             "Das Zertifikat des Rechners hat sich geändert. Ist das in Ordnung (z. B. neu installiert), in den Einstellungen der Verbindung „Zertifikat vergessen“ wählen"),
            (r"DISCONNECTED_BY_OTHER_?CONNECTION|another user connected|Another user", "Ein anderer Benutzer hat sich angemeldet und diese Verbindung übernommen"),
            (r"IDLE_TIMEOUT", "Der Rechner hat die Verbindung wegen Untätigkeit beendet"),
            (r"SECURITY_NEGO_CONNECT_FAILED|protocol security negotiation", "Keine gemeinsame Sicherheitsstufe mit dem Rechner gefunden"),
            (r"CONNECT_TRANSPORT_FAILED|CONNECT_FAILED|unable to connect|Connection refused|Connection reset", "Die Verbindung zum Rechner ist abgebrochen")):
        if re.search(rx, log, re.I):
            return msg
    if rc in (0, 1, 2, 11, 12) or (kind == "rdesktop" and rc in (62, 81)):       # Abmelden, Trennen am Rechner
        return ""
    lines = [re.sub(r"^(\[[^\]]*\]\s*)+(\[[^\]]*\]\s*-?\s*)*", "", x).strip() for x in log.splitlines() if "ERROR" in x or "rror" in x]
    return tr("Verbindung beendet") + (": " + lines[-1][:300] if lines else f" (Code {rc})")


class RdTls:
    """TLS-Verbindung, auf der ein Thread liest und ein anderer schreibt (OpenSSL erlaubt das nicht gleichzeitig)."""
    def __init__(self, sock):
        self.s, self.lock = sock, threading.Lock()
        sock.setblocking(False)

    def recv(self, n):
        import select
        while True:
            with self.lock:
                try:
                    return self.s.recv(n)
                except (ssl.SSLWantReadError, ssl.SSLWantWriteError):
                    pass
            select.select([self.s], [], [], 1)

    def sendall(self, data):
        import select
        data = memoryview(data)
        while data:
            with self.lock:
                try:
                    data = data[self.s.send(data):]
                    continue
                except (ssl.SSLWantReadError, ssl.SSLWantWriteError):
                    pass
            select.select([], [self.s], [], 1)

    def shutdown(self, how):
        socket.socket.shutdown(self.s, how)

    def close(self):
        self.s.close()


def rd_read(sock, n):
    b = b""
    while len(b) < n:
        x = sock.recv(n - len(b))
        if not x:
            raise OSError(tr("Der Rechner hat die Verbindung geschlossen"))
        b += x
    return b


def rd_vnc_open(host, port, user, pw):
    """Mit einem VNC-Server verbinden und anmelden; danach folgt ClientInit. RuntimeError mit Klartext bei Fehlern."""
    s = socket.create_connection((host, port), timeout=8)
    try:
        s.settimeout(15)
        s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        v = rd_read(s, 12)
        m = re.fullmatch(rb"RFB (\d{3})\.(\d{3})\n", v)
        if not m:
            raise RuntimeError(tr("Das ist kein VNC-Server"))
        minor = 8 if int(m[2]) >= 8 or int(m[1]) > 3 else 7 if int(m[2]) == 7 else 3
        s.sendall(b"RFB 003.%03d\n" % minor)

        def reason():
            n = int.from_bytes(rd_read(s, 4), "big")
            return rd_read(s, min(n, 2000)).decode("utf-8", "replace")

        if minor == 3:
            kind = int.from_bytes(rd_read(s, 4), "big")
            if kind == 0:
                raise RuntimeError(reason())
        else:
            n = rd_read(s, 1)[0]
            if not n:
                raise RuntimeError(reason())
            types = rd_read(s, n)
            kind = next((k for k in ((2, 19, 1) if pw else (1, 19, 2)) if k in types), None)
            if kind is None:
                raise RuntimeError(tr("Anmeldeverfahren des VNC-Servers wird nicht unterstützt") + f" ({', '.join(map(str, types))})")
            s.sendall(bytes([kind]))

        def des():
            from cryptography.hazmat.primitives.ciphers import Cipher, modes
            try:
                from cryptography.hazmat.decrepit.ciphers.algorithms import TripleDES
            except ImportError:
                from cryptography.hazmat.primitives.ciphers.algorithms import TripleDES
            key = bytes(int(f"{c:08b}"[::-1], 2) for c in pw.encode("latin-1", "replace")[:8].ljust(8, b"\0"))
            e = Cipher(TripleDES(key * 3), modes.ECB()).encryptor()
            s.sendall(e.update(rd_read(s, 16)) + e.finalize())

        tls = False
        if kind == 19:                      # VeNCrypt: Verschlüsselung und Anmeldung getrennt ausgehandelt
            rd_read(s, 2)
            s.sendall(b"\0\2")
            if rd_read(s, 1) != b"\0":
                raise RuntimeError(tr("Anmeldeverfahren des VNC-Servers wird nicht unterstützt"))
            n = rd_read(s, 1)[0]
            subs = [int.from_bytes(rd_read(s, 4), "big") for _ in range(n)]
            order = (262, 259, 261, 258, 260, 257, 256) if user else (261, 258, 260, 257, 262, 259, 256)
            sub = next((k for k in order if k in subs), None)
            if sub is None:
                raise RuntimeError(tr("Anmeldeverfahren des VNC-Servers wird nicht unterstützt") + f" (VeNCrypt {subs})")
            s.sendall(sub.to_bytes(4, "big"))
            if sub != 256:
                if rd_read(s, 1) != b"\1":
                    raise RuntimeError(tr("Der VNC-Server hat die Verschlüsselung abgelehnt"))
                ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
                ctx.check_hostname = False
                ctx.verify_mode = ssl.CERT_NONE
                if sub in (257, 258, 259):
                    ctx.maximum_version = ssl.TLSVersion.TLSv1_2        # ohne Zertifikat (anonym) gibt es nur bis TLS 1.2
                    ctx.set_ciphers("ADH:AECDH:@SECLEVEL=0")
                s = ctx.wrap_socket(s)
                tls = True
            if sub in (258, 261):
                des()
            elif sub in (256, 259, 262):
                u, p = user.encode(), pw.encode()
                s.sendall(len(u).to_bytes(4, "big") + len(p).to_bytes(4, "big") + u + p)
            kind = 2 if sub not in (257, 260) else 1
        elif kind == 2:
            des()
        if (kind != 1 or minor == 8) and int.from_bytes(rd_read(s, 4), "big"):
            why = ""
            if minor == 8:
                try:
                    why = reason()
                except OSError:
                    pass
            raise RuntimeError(tr("Anmeldung abgelehnt: Benutzer oder Passwort falsch") + (f" ({why})" if why else ""))
        s.settimeout(None)
        return RdTls(s) if tls else s
    except Exception:
        s.close()
        raise


class RdSession:
    """Eine laufende Verbindung mit allen Hilfsprozessen; endet mit dem Programm oder RD_GRACE Sekunden ohne Browser."""
    def __init__(self, r, pw, w, h):
        self.sid, self.r, self.pw = secrets.token_hex(12), r, pw
        self.w, self.h = w, h
        self.state, self.error, self.log = "start", "", []
        self.procs, self.client, self.dir = [], None, None
        self.clients, self.seen = 0, time.time()
        self.lock = threading.RLock()
        self.audio = r["kind"] != "vnc" and r.get("sound") == "local" and rd_avail()["audio"]
        self.resized = 0            # rdesktop: Zeitpunkt der letzten noch nicht übernommenen Größenänderung
        self.starting = False

    # ---- RDP: Bildschirm, Fenstermanager, Ton und Programm starten
    def start(self):
        import tempfile
        # erst prüfen, ob der Rechner überhaupt antwortet: schnelle, klare Meldung
        try:
            socket.create_connection((self.r["host"], self.r["port"]), timeout=6).close()
        except OSError:
            raise RuntimeError(tr("Nicht erreichbar: ") + f"{self.r['host']}:{self.r['port']}")
        if self.r["kind"] != "vnc":
            self.dir = tempfile.mkdtemp(prefix="sfcrd-")
            conf = os.path.join(DATA_DIR, "redesk")
            os.makedirs(conf, mode=0o700, exist_ok=True)
            self.sock = os.path.join(self.dir, "vnc")
            rfd, wfd = os.pipe()
            try:
                self.procs.append(subprocess.Popen(
                    ["Xvnc", "-displayfd", str(wfd), "-rfbunixpath", self.sock, "-rfbport", "-1", "-SecurityTypes", "None", "-geometry",
                     f"{self.w}x{self.h}", "-depth", "24", "-nolisten", "tcp", "-nolisten", "local", "-SendPrimary=0", "-SetPrimary=0", "-br"],
                    pass_fds=(wfd,), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True))
                os.close(wfd)
                wfd = None
                import select
                num = os.read(rfd, 32).decode().strip() if select.select([rfd], [], [], 15)[0] else ""
            finally:
                os.close(rfd)
                if wfd is not None:
                    os.close(wfd)
            if not num:
                raise RuntimeError(tr("Der Bildschirm auf dem Server startet nicht (Xvnc)"))
            self.env = {**os.environ, "DISPLAY": ":" + num, "HOME": self.dir, "XDG_CONFIG_HOME": conf, "XDG_RUNTIME_DIR": self.dir}
            self.env.pop("WAYLAND_DISPLAY", None)
            self.env.pop("CUPS_SERVER", None)
            if self.r.get("cups"):
                self.env["CUPS_SERVER"] = self.r["cups"]
            subprocess.run(["setxkbmap", "-layout", RD_KBD.get(self.r.get("kbd"), RD_KBD["de"])[0]], env=self.env, timeout=10,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            wm = subprocess.Popen([sys.executable, "-I", "-c", RD_WM], env=self.env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, start_new_session=True, text=True)
            self.procs.append(wm)
            if wm.stdout.readline().strip() != "ready":
                raise RuntimeError(tr("Der Bildschirm auf dem Server startet nicht (Xvnc)"))
            threading.Thread(target=self._wm, args=(wm,), daemon=True).start()
            if self.audio:
                self._pulse()
            self._run()
        else:
            self.sock0 = rd_vnc_open(self.r["host"], self.r["port"], self.r.get("user") or "", self.pw)
            self.state = "up"
        threading.Thread(target=self._watch, daemon=True).start()

    def _pulse(self):
        p = os.path.join(self.dir, "pa.sock")       # nicht „pulse“: so heißt das Laufzeitverzeichnis von PulseAudio
        self.env.update(PULSE_SERVER="unix:" + p, PULSE_COOKIE=os.path.join(self.dir, "cookie"))
        with open(os.path.join(self.dir, ".asoundrc"), "w") as f:         # rdesktop kennt nur ALSA → an PulseAudio weiterreichen
            f.write("pcm.!default { type pulse }\nctl.!default { type pulse }\n")
        self.procs.append(subprocess.Popen(
            ["pulseaudio", "-n", "--daemonize=no", "--exit-idle-time=-1", "--use-pid-file=no", "--disable-shm=yes", "--log-target=stderr",
             "-L", f"module-native-protocol-unix socket={p} auth-anonymous=1",
             "-L", f"module-null-sink sink_name=out rate={RD_RATE} channels=2 format=s16le"],
            env={k: v for k, v in self.env.items() if k != "PULSE_SERVER"}, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, start_new_session=True))
        for _ in range(60):
            if os.path.exists(p):
                return
            time.sleep(0.05)
        self.audio = False

    def _run(self):
        """RDP-Programm starten (bei rdesktop auch erneut nach einer Größenänderung)."""
        cmd, inp = rd_cmd(self.r, self.pw, self.w, self.h, self.audio)
        c = subprocess.Popen(cmd, env=self.env, cwd=self.dir, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             start_new_session=True)
        self.client = c
        try:
            c.stdin.write(inp.encode())
            c.stdin.close()
        except OSError:
            pass
        threading.Thread(target=self._out, args=(c,), daemon=True).start()

    def _out(self, c):
        """Ausgabe mitlesen; endet das Programm, endet die Verbindung."""
        for line in iter(c.stdout.readline, b""):
            s = line.decode("utf-8", "replace").rstrip()
            if "Window resize detected" in s:
                self.resized = 0                                     # rdesktop passt die Größe selbst an
            self.log = (self.log + [s])[-200:]
            if "does not match the certificate used for previous" in s:      # xfreerdp würde jetzt auf eine Antwort warten
                self.stop(rd_reason(self.r["kind"], s, 1))
        rc = c.wait()
        if c is self.client and not self.starting:
            self.stop(rd_reason(self.r["kind"], "\n".join(self.log), rc))

    def _wm(self, wm):
        for line in wm.stdout:
            p = line.split()
            if p[0] == "map" and self.state == "start":
                self.state = "up"
            elif p[0] == "size":
                self.w, self.h = int(p[1]), int(p[2])
                if self.r["kind"] == "rdesktop":
                    self.resized = time.time()

    def _watch(self):
        """Verwaiste Verbindung beenden; rdesktop nach einer Größenänderung neu verbinden, wenn es das nicht selbst tut."""
        while self.state != "end":
            time.sleep(0.5)
            if not self.clients and time.time() - self.seen > RD_GRACE:
                self.stop()
            elif self.resized and self.state == "up" and time.time() - self.resized > 1.8:
                with self.lock:
                    self.resized, self.starting = 0, True
                    old = self.client
                    self._kill(old)
                    self.log = []
                    if self.state != "end":
                        self._run()
                    self.starting = False

    @staticmethod
    def _kill(p):
        if p and p.poll() is None:
            p.terminate()
            try:
                p.wait(2)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()

    def attach(self):
        """Verbindung zum Bildschirm öffnen; beide Seiten sind danach bei ClientInit."""
        if self.r["kind"] == "vnc":
            with self.lock:
                s, self.sock0 = self.sock0, None
            return s or rd_vnc_open(self.r["host"], self.r["port"], self.r.get("user") or "", self.pw)
        s = socket.socket(socket.AF_UNIX)
        s.connect(self.sock)
        rd_read(s, 12)
        s.sendall(b"RFB 003.008\n")
        rd_read(s, rd_read(s, 1)[0])
        s.sendall(b"\1")
        rd_read(s, 4)
        return s

    def stop(self, error=""):
        with self.lock:
            if self.state == "end":
                return
            self.state, self.error, self.ended = "end", tr(error), time.time()
        self.pw = ""
        for p in [self.client, *reversed(self.procs)]:
            self._kill(p)
        if getattr(self, "sock0", None):
            self.sock0.close()
        if self.dir:
            shutil.rmtree(self.dir, ignore_errors=True)


def rd_stop_all():
    with _rd_lock:
        ss = list(_rd_sessions.values())
    ts = [threading.Thread(target=s.stop) for s in ss]
    for t in ts:
        t.start()
    for t in ts:
        t.join(5)


def rd_public(r):
    return {**{k: v for k, v in r.items() if k != "password"}, "has_password": bool(r.get("password"))}


@app.get("/api/redesk")
def rd_list():
    """Alle Verbindungen, laufende Sitzungen und was auf dem Server vorhanden ist."""
    with _rd_lock:
        run = [s.r["id"] for s in _rd_sessions.values() if s.state != "end"]
    return jsonify(items=[{**rd_public(r), "running": run.count(r["id"])} for r in load_cfg().get("redesk") or []], avail=rd_avail())


@app.post("/api/redesk")
def rd_save():
    """Verbindung anlegen oder ändern (id). copy = ID der Vorlage, deren Passwort übernommen wird, wenn keins angegeben ist."""
    d = body()

    def s(k, n=200):
        return re.sub(r"[\x00-\x1f\x7f]", "", str(d.get(k) or "")).strip()[:n]

    kind = d.get("kind")
    if kind not in RD_KINDS:
        abort(400, "Ungültige Anfrage")
    host = s("host").strip("[]")
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.:%-]*|::[0-9A-Fa-f:.]*", host):
        abort(400, "Bitte Adresse oder Name des Rechners angeben")
    try:
        port = int(d.get("port") or RD_PORT[kind])
        bpp = int(d.get("bpp") or 0)
    except (TypeError, ValueError):
        abort(400, "Ungültiger Port")
    try:
        win_w, win_h = int(d.get("win_w") or 0), int(d.get("win_h") or 0)
    except (TypeError, ValueError):
        win_w = win_h = -1
    if (win_w or win_h) and not (200 <= win_w <= 8192 and 200 <= win_h <= 8192):
        abort(400, "Fenstergröße: Breite und Höhe zwischen 200 und 8192 Pixel angeben oder beide leer lassen")
    if not 0 < port < 65536:
        abort(400, "Ungültiger Port")
    cups = s("cups")
    if cups and not re.fullmatch(r"[A-Za-z0-9_\[][A-Za-z0-9_.:\[\]-]*", cups):
        abort(400, "Ungültige Adresse des Druckservers")
    r = {"name": s("name", 80) or host, "kind": kind, "host": host, "port": port, "user": s("user"), "max": bool(d.get("max")),
         "borderless": bool(d.get("borderless")), "win_w": win_w, "win_h": win_h}
    if kind == "vnc":
        r.update(fit=bool(d.get("fit")), view=bool(d.get("view")), shared=bool(d.get("shared")), clipboard=bool(d.get("clipboard")))
    else:
        r.update(domain=s("domain"), bpp=bpp if bpp in (8, 15, 16, 24, 32) else 0, clipboard=bool(d.get("clipboard")), compress=bool(d.get("compress")),
                 sound=d.get("sound") if d.get("sound") in ("local", "remote") else "off", kbd=d.get("kbd") if d.get("kbd") in RD_KBD else "de",
                 extra=s("extra", 1000))
        try:
            rd_extra(kind, r["extra"])
        except ValueError as ex:
            abort(400, str(ex))
        if r["user"].startswith("-") or r["domain"].startswith("-"):
            abort(400, "Ungültige Anfrage")
    if kind == "xfreerdp":
        r.update(printer=bool(d.get("printer")), cups=cups, rfx=d.get("rfx") if d.get("rfx") in ("video", "image") else "",
                 cert="ignore" if d.get("cert") == "ignore" else "tofu")
    with _cfg_lock:
        cfg = load_cfg()
        items = cfg.setdefault("redesk", [])
        old = rd_find(d["id"], cfg) if d.get("id") else None
        src = old or (rd_find(d["copy"], cfg) if d.get("copy") else None)
        r["id"] = old["id"] if old else uuid.uuid4().hex[:10]
        pw = re.sub(r"[\r\n\x00]", "", str(d.get("password") or ""))
        r["password"] = enc(pw) if pw else "" if d.get("no_password") or not src else src.get("password") or ""
        if old:
            items[items.index(old)] = r
        else:
            items.append(r)
        save_cfg(cfg)
    return jsonify(ok=True, id=r["id"])


@app.delete("/api/redesk/<rid>")
def rd_delete(rid):
    with _cfg_lock:
        cfg = load_cfg()
        rd_find(rid, cfg)
        cfg["redesk"] = [r for r in cfg["redesk"] if r["id"] != rid]
        fav_drop(cfg, "redesk", rid)
        save_cfg(cfg)
    return jsonify(ok=True)


@app.post("/api/redesk/<rid>/forget")
def rd_forget(rid):
    """Gemerktes Zertifikat des Rechners löschen (nach Neuinstallation)."""
    r, n = rd_find(rid), 0
    for f in glob.glob(os.path.join(DATA_DIR, "redesk", "freerdp", "server", "*")):
        if os.path.basename(f).lower() == f"{r['host']}_{r['port']}.pem".lower():
            os.remove(f)
            n += 1
    return jsonify(ok=True, n=n)


@app.post("/api/redesk/start")
def rd_start():
    """Verbindung starten: {id, w, h, password?} → {sid, audio}. Das Bild folgt über /api/term/redesk?sid=…"""
    d = body()
    r = rd_find(str(d.get("id") or ""))
    av = rd_avail()
    if not av[r["kind"]]:
        abort(501, tr("Auf dem Server fehlen Programme für diese Verbindung. Nötig (Debian/Ubuntu): ")
              + "tigervnc-standalone-server x11-xkb-utils " + ("freerdp3-x11" if r["kind"] == "xfreerdp" else "rdesktop"))
    try:
        w, h = max(200, min(7680, int(d.get("w") or 1024))), max(200, min(4320, int(d.get("h") or 700)))
    except (TypeError, ValueError):
        abort(400, "Ungültige Anfrage")
    pw = re.sub(r"[\r\n\x00]", "", str(d["password"])) if d.get("password") is not None else dec(r.get("password"))
    s = RdSession(r, pw, w, h)
    with _rd_lock:
        for k in [k for k, x in _rd_sessions.items() if x.state == "end" and time.time() - x.ended > 300]:
            del _rd_sessions[k]
        if sum(x.state != "end" for x in _rd_sessions.values()) >= RD_MAX:
            abort(429, "Zu viele offene Verbindungen – bitte erst eine schließen")
        _rd_sessions[s.sid] = s
    try:
        s.start()
    except Exception as ex:
        s.stop(str(ex))
        with _rd_lock:
            _rd_sessions.pop(s.sid, None)
        abort(502, str(ex) if isinstance(ex, (RuntimeError, ValueError)) else tr("Verbindung fehlgeschlagen") + f": {ex}")
    return jsonify(sid=s.sid, audio=s.audio)


def rd_session(sid):
    s = _rd_sessions.get(sid)
    if not s:
        abort(404, "Verbindung nicht gefunden")
    return s


@app.get("/api/redesk/s/<sid>")
def rd_state(sid):
    """Zustand für das Fenster: start (verbindet), up (Bild da), end (beendet, ggf. mit Grund)."""
    s = rd_session(sid)
    return jsonify(state=s.state, error=s.error)


@app.delete("/api/redesk/s/<sid>")
def rd_end(sid):
    rd_session(sid).stop()
    return jsonify(ok=True)


@app.route("/api/term/redesk", websocket=True)
def rd_ws():
    """Bild und Eingaben: noVNC ↔ Bildschirm (unter /api/term/, weil nginx dort WebSockets durchreicht)."""
    import simple_websocket
    ws_origin()
    s = rd_session(request.args.get("sid", ""))
    ws = simple_websocket.Server(request.environ, ping_interval=25, max_message_size=16 * 1024 * 1024)
    with s.lock:
        s.clients += 1
    sock, buf = None, b""

    def need(n):
        nonlocal buf
        while len(buf) < n:
            m = ws.receive()
            buf += m if isinstance(m, bytes) else str(m).encode()
        out, buf = buf[:n], buf[n:]
        return out

    def pump():
        try:
            while True:
                b = sock.recv(262144)
                if not b:
                    break
                ws.send(b)
        except Exception:
            pass
        if s.r["kind"] == "vnc":            # Rechner hat aufgelegt (nicht der Browser)
            time.sleep(0.3)
            if not gone:
                s.stop(tr("Der Rechner hat die Verbindung geschlossen"))
        try:
            ws.close()
        except Exception:
            pass

    gone = False
    try:
        if s.state == "end":
            raise OSError
        sock = s.attach()
        # Anmeldung ist erledigt: dem Browser einen Server ohne Passwort zeigen
        ws.send(b"RFB 003.008\n")
        need(12)
        ws.send(b"\1\1")
        need(1)
        ws.send(b"\0\0\0\0")
        threading.Thread(target=pump, daemon=True).start()
        if buf:
            sock.sendall(buf)
        while True:
            m = ws.receive()
            sock.sendall(m if isinstance(m, bytes) else str(m).encode())
    except (simple_websocket.ConnectionClosed, OSError):
        pass
    except RuntimeError as ex:
        s.stop(str(ex))
    finally:
        gone = True
        with s.lock:
            s.clients -= 1
            s.seen = time.time()
        if sock:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            sock.close()
        try:
            ws.close()
        except Exception:
            pass
    return Response()


@app.route("/api/term/redesk/audio", websocket=True)
def rd_audio_ws():
    """Ton der Verbindung als PCM (16 Bit, Stereo, RD_RATE); Stille wird nicht übertragen."""
    import simple_websocket
    ws_origin()
    s = rd_session(request.args.get("sid", ""))
    ws = simple_websocket.Server(request.environ, ping_interval=25)
    p = None
    try:
        if s.audio and s.state != "end":
            p = subprocess.Popen(["parec", "-d", "out.monitor", "--format=s16le", f"--rate={RD_RATE}", "--channels=2", "--latency-msec=30"],
                                 env=s.env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)
            quiet = 0
            while True:
                b = p.stdout.read(RD_RATE // 50 * 4)              # 20 ms
                if not b:
                    break
                quiet = quiet + 1 if b.count(0) == len(b) else 0
                if quiet < 10:
                    ws.send(b)
                elif not ws.connected:
                    break
    except (simple_websocket.ConnectionClosed, OSError):
        pass
    finally:
        RdSession._kill(p)
        try:
            ws.close()
        except Exception:
            pass
    return Response()


# ---------------------------------------------------------------- Docker (Knopf „DOCKER“): Container eines Rechners
# Alles läuft per SSH über das Programm „docker“ auf dem Rechner. Wo es genauer sein muss (Container klonen oder mit neuem
# Image anlegen), spricht der Server die Docker-API durch „docker system dial-stdio“ – derselbe Weg wie bei DOCKER_HOST=ssh://.
DK_ID = re.compile(r"^[0-9a-f]{12,64}$")
DK_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}$")
DK_REF = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,250}$")
DK_PATH = 'PATH="$PATH:/usr/local/bin:/usr/bin:/snap/bin"; export PATH; '
DK_PROBE = DK_PATH + r"""command -v docker >/dev/null 2>&1 || { echo none; exit; }
docker version -f x >/dev/null 2>&1 && { echo docker; exit; }
sudo -n docker version -f x >/dev/null 2>&1 && { echo sudo -n docker; exit; }
echo "err $(docker version -f x 2>&1 | tail -n 1)" """
DK_CHECK = 8                     # Sekunden, die ein aktualisierter Container ohne Absturz laufen muss
_dk_cmds = {}                    # Rechner → (Conn, Befehl)


def dk_cmd(hid):
    """Wie „docker“ auf dem Rechner aufgerufen wird: direkt oder über sudo ohne Passwort."""
    if is_rc(hid):
        abort(400, RC_NA)
    c = conn(hid)
    old = _dk_cmds.get(hid)
    if old and old[0] is c:
        return old[1]
    out = c.run(DK_PROBE)[1].strip()
    if out == "none":
        abort(501, "Auf diesem Rechner ist Docker nicht installiert")
    if out not in ("docker", "sudo -n docker"):
        if "permission denied" in out.lower():
            abort(403, "Der Benutzer darf Docker nicht benutzen. Auf dem Rechner als root: usermod -aG docker <Benutzer>, danach neu verbinden")
        abort(502, "Docker antwortet nicht: " + out[4:300])
    _dk_cmds[hid] = (c, out)
    return out


def dk_run(hid, args, tail="", check=True):
    """docker <args> auf dem Rechner ausführen → Ausgabe; Fehler werden als Meldung weitergegeben."""
    cmd = DK_PATH + dk_cmd(hid) + " " + " ".join(shlex.quote(a) for a in args) + tail
    code, out, err = conn(hid).run(cmd)
    if check and code != 0:
        abort(502, "Docker: " + (err.strip() or out.strip() or f"Code {code}")[-600:])
    return out


class DkApi(http.client.HTTPConnection):
    """Eine HTTP-Verbindung zur Docker-API des Rechners durch einen SSH-Kanal."""
    def __init__(self, hid):
        super().__init__("docker")
        self.hid = hid

    def connect(self):
        ch = conn(self.hid).open_channel()
        ch.settimeout(120)
        ch.exec_command(wrap(f"{DK_PATH}exec {dk_cmd(self.hid)} system dial-stdio"))
        buf = b""
        while MARK not in buf:
            b = ch.recv(4096)
            if not b:
                raise RuntimeError("Docker: " + ch.recv_stderr(4096).decode("utf-8", "replace").strip())
            buf += b
        self.sock = ch


def dk_api(hid, method, path, data=None, missing=False):
    """Anfrage an die Docker-API → JSON. missing=True: 404 liefert None."""
    api_ = DkApi(hid)
    try:
        api_.request(method, path, json.dumps(data) if data is not None else None,
                     {"Content-Type": "application/json", "Connection": "close"})
        r = api_.getresponse()
        raw = r.read().decode("utf-8", "replace")
    finally:
        api_.close()
    try:
        d = json.loads(raw) if raw.strip() else {}
    except ValueError:
        d = {"message": raw}
    if r.status == 404 and missing:
        return None
    if r.status >= 400:
        raise RuntimeError("Docker: " + str(d.get("message") if isinstance(d, dict) else d)[:600])
    return d


def dk_id(d):
    """Container-ID aus der Anfrage prüfen."""
    i = str(d.get("id") or "")
    if not DK_ID.match(i):
        abort(400, "Ungültige Anfrage")
    return i


def dk_own():
    """ID des Containers, in dem SSH File Copy selbst läuft, sonst ''."""
    m = re.search(r"/containers/([0-9a-f]{64})/", _read_text("/proc/self/mountinfo"))
    return m.group(1) if m else ""


def dk_detach(cmd):
    """Shell-Text, der cmd vom SSH-Kanal gelöst startet – nötig, wenn es SSH File Copy selbst trifft."""
    q = shlex.quote(cmd)
    return f"if command -v setsid >/dev/null; then setsid nohup sh -c {q} >/dev/null 2>&1 </dev/null & else nohup sh -c {q} >/dev/null 2>&1 </dev/null & fi"


@app.get("/api/docker")
def docker_list():
    """Alle Container des Rechners: Name, Image, Zustand, IP-Adressen, Ports."""
    hid = request.args["host"]
    d = dk_cmd(hid)
    out = conn(hid).run(f"{DK_PATH}{d} images --no-trunc --format '{{{{.ID}}}} {{{{.Repository}}}}:{{{{.Tag}}}}'; echo @@SFC; "
                        f"I=$({d} ps -aq --no-trunc) || exit 1; [ -z \"$I\" ] || {d} inspect --type container $I 2>/dev/null; true")
    if out[0] != 0:
        _dk_cmds.pop(hid, None)
        abort(502, "Docker antwortet nicht: " + out[2].strip()[-300:])
    imgs, _, js = out[1].partition("@@SFC\n")
    tags = {}
    for ln in imgs.splitlines():
        i, _, ref = ln.partition(" ")
        tags[ref] = i
    own, items = dk_own(), []
    for c in json.loads(js or "[]"):
        st, cf, hc = c.get("State") or {}, c.get("Config") or {}, c.get("HostConfig") or {}
        ns = c.get("NetworkSettings") or {}
        ref = cf.get("Image") or ""
        full = ref if ":" in ref.rsplit("/", 1)[-1] or "@" in ref else ref + ":latest"
        ports = []
        for k, v in sorted(((ns.get("Ports") if st.get("Running") else None) or hc.get("PortBindings") or {}).items()):
            for b in v or []:
                p = {"c": k, "h": b.get("HostPort") or "", "ip": b.get("HostIp") or ""}
                if not any(x["c"] == p["c"] and x["h"] == p["h"] for x in ports):     # IPv4 und IPv6 nur einmal
                    ports.append(p)
        items.append({
            "id": c["Id"], "name": c["Name"].lstrip("/"), "image": ref, "image_id": c.get("Image", ""),
            "newer": bool(tags.get(full) and tags[full] != c.get("Image")),
            "state": st.get("Status", ""), "health": (st.get("Health") or {}).get("Status", ""), "code": st.get("ExitCode", 0),
            "started": st.get("StartedAt", ""), "finished": st.get("FinishedAt", ""),
            "net": hc.get("NetworkMode", ""), "restart": (hc.get("RestartPolicy") or {}).get("Name") or "no", "autoremove": bool(hc.get("AutoRemove")),
            "ips": [{"net": n, "ip": e.get("IPAddress") or e.get("GlobalIPv6Address")} for n, e in (ns.get("Networks") or {}).items() if e.get("IPAddress") or e.get("GlobalIPv6Address")],
            "ports": ports, "own": c["Id"] == own,
            "volumes": [{"type": m.get("Type"), "src": m.get("Name") or m.get("Source"), "dst": m.get("Destination")} for m in c.get("Mounts") or []],
        })
    items.sort(key=lambda x: (x["state"] != "running", x["name"].lower()))
    return jsonify(items=items)


DK_REPO = "kamm3330/SSHFileCopy-Web"      # SSH File Copy selbst liegt nicht in einer Registry, sondern bei GitHub


def dk_github():
    """Neueste veröffentlichte Version von SSH File Copy → (Version, Adresse)."""
    req = urllib.request.Request(f"https://api.github.com/repos/{DK_REPO}/releases/latest", headers={"User-Agent": "sshfilecopy", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=15) as r:
        d = json.load(r)
    return str(d["tag_name"]).lstrip("v"), f"https://github.com/{DK_REPO}/releases/latest"


@app.post("/api/docker/check")
def docker_check():
    """Für jeden Container nachsehen, ob es sein Image im Netz neuer gibt. Es wird nichts geladen und nichts geändert.

    Das Docker des Rechners fragt selbst bei der Registry nach der Prüfsumme hinter dem Namen (GET /distribution/…);
    steht sie nicht bei dem Image, das der Container benutzt, gibt es dort ein anderes, also neueres.
    state: new | ok | local (nicht aus dem Netz geladen) | pinned (feste Prüfsumme) | err"""
    hid = body()["host"]
    dk_cmd(hid)
    own, imgs, res, ask = dk_own(), {x["Id"]: x for x in dk_api(hid, "GET", "/images/json")}, {}, {}
    for c in dk_api(hid, "GET", "/containers/json?all=1"):
        i = c["Id"]
        info = dk_api(hid, "GET", f"/containers/{i}/json", missing=True)
        if not info:
            continue
        cf = info.get("Config") or {}
        ref, img = cf.get("Image") or "", imgs.get(info.get("Image")) or {}
        digests = {d.split("@", 1)[1] for d in img.get("RepoDigests") or [] if "@" in d}
        repo = re.sub(r":[^/:]*$", "", ref.split("@")[0]).rsplit("/", 1)[-1]
        if "@" in ref:
            res[i] = {"state": "pinned"}
        elif repo == "sshfilecopy":            # neuere Docker-Versionen geben auch selbst geladenen Images eine Prüfsumme
            res[i] = {"state": "gh", "have": (cf.get("Labels") or {}).get("org.opencontainers.image.version") or (APP_VERSION if i == own else "")}
        elif not digests or not DK_REF.match(ref):
            res[i] = {"state": "local"}
        else:
            ask.setdefault(ref if ":" in ref.rsplit("/", 1)[-1] else ref + ":latest", []).append((i, digests))

    def look(ref):
        """Prüfsumme in der Registry → (Prüfsumme, Fehler)."""
        try:
            return dk_api(hid, "GET", f"/distribution/{urllib.parse.quote(ref, safe='/:')}/json")["Descriptor"]["digest"], ""
        except Exception as ex:      # Netz weg, Anmeldung nötig, Image zurückgezogen …
            return "", str(ex).removeprefix("Docker: ")[:300] or type(ex).__name__
    if ask:
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            for (ref, users), (dig, err) in zip(ask.items(), pool.map(look, ask)):
                for i, digests in users:
                    res[i] = {"state": "err", "msg": err} if err else {"state": "ok" if dig in digests else "new"}
    gh = [x for x in res.values() if x["state"] == "gh"]
    if gh:
        try:
            ver, url = dk_github()
            num = lambda v: [int(n) for n in re.findall(r"\d+", v)]
            for x in gh:
                x.update(latest=ver, url=url, state="local" if not x["have"] else "ghnew" if num(ver) > num(x["have"]) else "ok")
        except (OSError, ValueError, KeyError) as ex:
            for x in gh:
                x.update(state="err", msg=f"GitHub: {ex}"[:300])
    return jsonify(items=res)


@app.get("/api/docker/stats")
def docker_stats():
    """CPU-Last und Speicher der laufenden Container (docker stats braucht dafür etwa zwei Sekunden)."""
    out = dk_run(request.args["host"], ["stats", "--no-stream", "--no-trunc", "--format", "{{json .}}"])
    res = {}
    for ln in out.splitlines():
        try:
            d = json.loads(ln)
        except ValueError:
            continue
        res[d.get("ID") or d.get("Container")] = {"cpu": d.get("CPUPerc", ""), "mem": d.get("MemUsage", "").split(" / ")[0], "memp": d.get("MemPerc", "")}
    return jsonify(stats=res)


@app.post("/api/docker/action")
def docker_action():
    """Container starten, stoppen, neu starten oder löschen."""
    d = body()
    hid, i, act = d["host"], dk_id(d), d.get("action")
    args = {"start": ["start"], "stop": ["stop"], "restart": ["restart"], "delete": ["rm", "-f"] if d.get("force") else ["rm"]}.get(act)
    if not args:
        abort(400, "Unbekannte Aktion")
    if i == dk_own():
        # Der Befehl beendet diesen Server: gelöst starten, damit die Antwort noch ankommt und ein Neustart zu Ende läuft
        conn(hid).run(dk_detach(f"{DK_PATH}sleep 1; {dk_cmd(hid)} {' '.join(args)} {i}"))
    else:
        dk_run(hid, args + [i])
    return jsonify(ok=True)


@app.get("/api/docker/log")
def docker_log():
    """Letzte Zeilen der Container-Ausgabe."""
    n = max(10, min(20000, int(request.args.get("tail") or 1000)))
    args = ["logs", "--tail", str(n)] + (["-t"] if request.args.get("time") == "1" else []) + [dk_id(request.args)]
    return jsonify(text=dk_run(request.args["host"], args, " 2>&1 | tail -c 600000"))


@app.get("/api/docker/images")
def docker_images():
    """Alle Images mit den Containern, die sie benutzen."""
    hid = request.args["host"]
    imgs, used = dk_api(hid, "GET", "/images/json"), {}
    for c in dk_api(hid, "GET", "/containers/json?all=1"):
        used.setdefault(c["ImageID"], []).append(c["Names"][0].lstrip("/") if c.get("Names") else c["Id"][:12])
    items = [{"id": x["Id"], "tags": [r for r in x.get("RepoTags") or [] if r != "<none>:<none>"], "size": x.get("Size", 0),
              "created": x.get("Created", 0), "used": used.get(x["Id"], [])} for x in imgs]
    items.sort(key=lambda x: (not x["tags"], x["tags"][:1], -x["created"]))
    return jsonify(items=items)


@app.post("/api/docker/images/remove")
def docker_images_remove():
    """Ausgewählte Images löschen. Ohne Zwang: Was ein Container benutzt, lehnt Docker ab."""
    d = body()
    hid, want = d["host"], {str(x) for x in d.get("ids") or []}
    used = {c["ImageID"] for c in dk_api(hid, "GET", "/containers/json?all=1")}
    done, errors = 0, []
    for x in dk_api(hid, "GET", "/images/json"):
        if x["Id"] not in want:
            continue
        tags = [r for r in x.get("RepoTags") or [] if r != "<none>:<none>"]
        if x["Id"] in used:
            errors.append(f"{(tags or [x['Id'][7:19]])[0]}: {tr('wird von einem Container benutzt')}")
            continue
        try:
            for r in tags or [x["Id"]]:
                dk_api(hid, "DELETE", "/images/" + urllib.parse.quote(r, safe="/:@"), missing=True)
            done += 1
        except RuntimeError as ex:
            errors.append(f"{(tags or [x['Id'][7:19]])[0]}: {ex}")
    return jsonify(done=done, errors=errors)


def dk_load(hid, chunks):
    """Image-Datei (docker save, auch gepackt) in „docker load“ schieben → Liste der geladenen Images."""
    cmd = dk_cmd(hid)
    ch = conn(hid).open_channel()
    out = b""
    try:
        ch.set_combine_stderr(True)
        ch.settimeout(600)
        ch.exec_command(wrap(f"{DK_PATH}exec {cmd} load"))
        try:
            for b in chunks:
                ch.sendall(b)
            ch.shutdown_write()
        except OSError:
            pass                          # docker load hat vorzeitig aufgehört: der Grund steht in der Ausgabe
        while b := ch.recv(65536):
            out += b
        code = ch.recv_exit_status()
    finally:
        ch.close()
    text = out.split(MARK, 1)[-1].decode("utf-8", "replace")
    refs = re.findall(r"Loaded image(?: ID)?: *(\S+)", text)
    if code != 0 or not refs:
        raise RuntimeError(tr("Das ist kein lesbares Docker-Image: ") + (text.strip().splitlines() or ["?"])[-1][:300])
    return refs


@app.put("/api/docker/load")
def docker_load():
    """Image-Datei vom eigenen PC (Rumpf der Anfrage) auf den Rechner laden."""
    hid = request.args["host"]
    try:
        return jsonify(images=dk_load(hid, iter(lambda: request.stream.read(CHUNK), b"")))
    except RuntimeError as ex:
        abort(502, str(ex))


def job_docker_image(j, hid, mode, ref, src_host, src_path):
    """Image aus dem Netz holen (pull) oder als Datei von einem eingerichteten Rechner laden."""
    cmd, c = dk_cmd(hid), conn(hid)
    if mode == "pull":
        run_cmd_checked(j, c, f"{DK_PATH}{cmd} pull {shlex.quote(ref)}", lambda ln: j.update(current=ln[:120]))
        j["images"] = [ref]
        return
    if src_host == hid:
        out = run_cmd_checked(j, c, f"{DK_PATH}{cmd} load -i {shlex.quote(src_path)}")
        j["images"] = re.findall(r"Loaded image(?: ID)?: *(\S+)", out)
        return
    sftp = conn(src_host).sftp()
    try:
        with sftp.open(src_path, "rb") as f:
            j["total"], j["indeterminate"] = f.stat().st_size, False
            f.prefetch(j["total"], 64)

            def chunks():
                while b := f.read(CHUNK):
                    check_cancel(j)
                    j["done"] += len(b)
                    yield b
            j["images"] = dk_load(hid, chunks())
    finally:
        sftp.close()


@app.post("/api/docker/image")
def docker_image():
    """Image im Hintergrund holen: {host, mode: pull|host, ref | src_host, src_path} → Auftrag (images = geladene Images)."""
    d = body()
    mode, ref = d.get("mode"), str(d.get("ref") or "").strip()
    dk_cmd(d["host"])
    if mode == "pull":
        if not DK_REF.match(ref):
            abort(400, "Ungültiger Name des Images")
        label = ref
    elif mode == "host" and not is_rc(d["src_host"]):
        find_host(d["src_host"])
        label = posixpath.basename(d["src_path"])
    else:
        abort(400, "Ungültige Anfrage")
    j = new_job("docker", f"{tr('Image laden')}: {label}")
    j.update(bg=True, indeterminate=True)
    start_job(j, job_docker_image, d["host"], mode, ref, d.get("src_host"), d.get("src_path"))
    return jsonify(job=job_public(j))


def dk_spec(info, old_img, clone):
    """Aus „docker inspect“ die Angaben für einen neuen Container machen → (Anlegen-Daten, weitere Netze).

    Was nur aus dem alten Image stammt (Startbefehl, Umgebungsvariablen, Labels …), fällt heraus: Dort gilt dann
    die Vorgabe des neuen Images. Anonyme Volumes werden mit Namen eingetragen, sonst wären ihre Daten verloren."""
    cf, hc = json.loads(json.dumps(info["Config"])), json.loads(json.dumps(info["HostConfig"]))
    ic, short = (old_img or {}).get("Config") or {}, info["Id"][:12]
    mode = hc.get("NetworkMode") or "default"
    cf["Env"] = [e for e in cf.get("Env") or [] if e not in (ic.get("Env") or [])]
    # Docker übernimmt den Startbefehl des Images nur, wenn beide Felder leer sind; ein eigener ENTRYPOINT bleibt samt CMD
    if cf.get("Entrypoint") == ic.get("Entrypoint"):
        cf["Entrypoint"] = None
        if cf.get("Cmd") == ic.get("Cmd"):
            cf["Cmd"] = None
    for k in ("WorkingDir", "User", "StopSignal", "Healthcheck"):
        if cf.get(k) == ic.get(k):
            cf.pop(k, None)
    for k in ("Labels", "ExposedPorts", "Volumes"):
        cf[k] = {a: b for a, b in (cf.get(k) or {}).items() if a not in (ic.get(k) or {}) or (ic.get(k) or {})[a] != b}
    for k in ("MacAddress", "OnBuild", "ArgsEscaped"):
        cf.pop(k, None)
    if clone:
        cf["Labels"] = {k: v for k, v in cf["Labels"].items() if not k.startswith("com.docker.compose.")}
    if clone or cf.get("Hostname") == short or mode == "host" or mode.startswith("container:"):
        cf.pop("Hostname", None)
        cf.pop("Domainname", None)
    if mode.startswith("container:"):
        cf.pop("ExposedPorts", None)
    if hc.get("Links"):                       # inspect liefert „/ziel:/name/alias“, anlegen will „/ziel:alias“
        hc["Links"] = [f"{x.split(':', 1)[0]}:{x.rsplit('/', 1)[-1]}" for x in hc["Links"]]
    known = {b.split(":")[1] for b in hc.get("Binds") or [] if ":" in b} | {m.get("Target") for m in hc.get("Mounts") or []}
    for m in info.get("Mounts") or []:
        if m.get("Type") == "volume" and m["Destination"] not in known and not hc.get("VolumesFrom"):
            hc["Binds"] = (hc.get("Binds") or []) + [f"{m['Name']}:{m['Destination']}" + ("" if m.get("RW", True) else ":ro")]
            cf["Volumes"].pop(m["Destination"], None)
    nets = {}
    if mode not in ("default", "bridge", "host", "none") and not mode.startswith("container:"):
        for n, e in ((info.get("NetworkSettings") or {}).get("Networks") or {}).items():
            nets[n] = {k: e[k] for k in ("IPAMConfig", "Links", "DriverOpts", "GwPriority") if e.get(k) and not (clone and k == "IPAMConfig")}
            al = [a for a in e.get("Aliases") or [] if a != short]
            if al and not clone:
                nets[n]["Aliases"] = al
    first = next((n for n in nets if n == mode), next(iter(nets), None))
    spec = {**cf, "HostConfig": hc, "NetworkingConfig": {"EndpointsConfig": {first: nets.pop(first)} if first else {}}}
    return spec, nets


def dk_create(hid, name, spec, nets):
    """Container anlegen (noch nicht starten) und mit den weiteren Netzen verbinden → ID."""
    i = dk_api(hid, "POST", "/containers/create?name=" + urllib.parse.quote(name), spec)["Id"]
    try:
        for n, e in nets.items():
            dk_api(hid, "POST", f"/networks/{urllib.parse.quote(n, safe='')}/connect", {"Container": i, "EndpointConfig": e})
    except Exception:
        dk_api(hid, "DELETE", f"/containers/{i}?force=1", missing=True)
        raise
    return i


# Tausch alter → neuer Container. Läuft gelöst auf dem Rechner selbst, denn beim Aktualisieren von SSH File Copy
# endet mit dem alten Container auch dieser Server. Scheitert der neue, kommt der alte zurück.
DK_SWAP = r"""%(path)s
D="%(docker)s"; OLD=%(old)s; NEW=%(new)s; NAME=%(name)s; ALT=%(alt)s; RUN=%(run)d; KEEP=%(keep)d
back() {
  echo "$1"; echo "--- %(log)s"; $D logs --tail 30 $NEW 2>&1; echo "---"
  $D rm -f $NEW >/dev/null
  [ "$($D inspect -f '{{.Name}}' $OLD)" = "/$NAME" ] || $D rename $OLD $NAME
  $D update --restart=%(policy)s $OLD >/dev/null
  [ $RUN = 0 ] || $D start $OLD >/dev/null
  echo "@@ERR"; end
}
end() { sleep 900; rm -rf "$(dirname "$0")"; exit; }
sleep 1
$D update --restart=no $OLD >/dev/null
if [ $RUN = 1 ]; then echo "%(t_stop)s"; $D stop $OLD >/dev/null || back "%(t_fail)s"; fi
$D rename $OLD $ALT && $D rename $NEW $NAME || back "%(t_fail)s"
if [ $RUN = 1 ]; then
  echo "%(t_start)s"; $D start $NEW >/dev/null || back "%(t_fail)s"
  i=0
  while [ $i -lt %(check)d ]; do
    sleep 1; i=$((i+1))
    [ "$($D inspect -f '{{.State.Running}} {{.State.Restarting}} {{.RestartCount}}' $NEW)" = "true false 0" ] || back "%(t_crash)s"
  done
fi
if [ $KEEP = 0 ]; then $D rm $OLD >/dev/null && echo "%(t_del)s"; else echo "%(t_keep)s $ALT"; fi
echo "@@OK"; end
"""


@app.post("/api/docker/update")
def docker_update():
    """Container mit einem anderen/neueren Image neu anlegen, alle Einstellungen bleiben: {host, id, image, keep}."""
    d = body()
    hid, i, ref = d["host"], dk_id(d), str(d.get("image") or "").strip()
    if not DK_REF.match(ref):
        abort(400, "Ungültiger Name des Images")
    docker = dk_cmd(hid)
    info = dk_api(hid, "GET", f"/containers/{i}/json")
    if not dk_api(hid, "GET", f"/images/{urllib.parse.quote(ref, safe='/:@')}/json", missing=True):
        abort(404, "Dieses Image gibt es auf dem Rechner nicht")
    if info["HostConfig"].get("AutoRemove"):
        abort(400, "Dieser Container löscht sich beim Stoppen selbst (--rm) und lässt sich deshalb nicht aktualisieren")
    spec, nets = dk_spec(info, dk_api(hid, "GET", f"/images/{info['Image']}/json", missing=True), False)
    spec["Image"] = ref
    name, names = info["Name"].lstrip("/"), {n.lstrip("/") for c in dk_api(hid, "GET", "/containers/json?all=1") for n in c.get("Names") or []}
    alt = f"{name}-alt"
    if alt in names:
        alt += time.strftime("-%Y%m%d-%H%M%S")
    pol = info["HostConfig"].get("RestartPolicy") or {}
    policy = (pol.get("Name") or "no") + (f":{pol['MaximumRetryCount']}" if pol.get("Name") == "on-failure" and pol.get("MaximumRetryCount") else "")
    new = dk_create(hid, f"{name}-neu-{secrets.token_hex(3)}", spec, nets)
    script = DK_SWAP % {
        "path": DK_PATH, "docker": docker, "old": i, "new": new, "name": shlex.quote(name), "alt": shlex.quote(alt), "policy": shlex.quote(policy),
        "run": bool(info["State"].get("Running")), "keep": d.get("keep") is not False, "check": DK_CHECK, "log": tr("Ausgabe des neuen Containers:"),
        "t_stop": tr("Alter Container wird gestoppt …"), "t_start": tr("Neuer Container startet …"),
        "t_fail": tr("Das hat nicht geklappt – der alte Container wird wiederhergestellt."),
        "t_crash": tr("Der neue Container läuft nicht stabil – der alte wird wiederhergestellt."),
        "t_del": tr("Alter Container gelöscht."), "t_keep": tr("Alter Container bleibt gestoppt erhalten:")}
    b64 = base64.b64encode(script.encode()).decode()
    code, out, err = conn(hid).run(
        f"umask 077; T=$(mktemp -d /tmp/sfc-docker.XXXXXXXXXX) && printf %s {b64} | base64 -d > $T/run.sh || exit 1; "
        "if command -v setsid >/dev/null; then setsid nohup sh $T/run.sh >$T/log 2>&1 </dev/null & else nohup sh $T/run.sh >$T/log 2>&1 </dev/null & fi; echo ${T##*.}")
    if code != 0:
        dk_api(hid, "DELETE", f"/containers/{new}?force=1", missing=True)
        abort(502, "Docker: " + err.strip()[-300:])
    return jsonify(run=out.strip(), own=i == dk_own(), name=name)


@app.get("/api/docker/update")
def docker_update_state():
    """Stand einer Aktualisierung: state = run | ok | err, dazu das Protokoll."""
    run = request.args.get("run", "")
    if not re.fullmatch(r"[A-Za-z0-9]{10}", run):
        abort(400, "Ungültige Anfrage")
    code, out, _ = conn(request.args["host"]).run(f"cat /tmp/sfc-docker.{run}/log")
    if code != 0:
        abort(404, "Auftrag nicht mehr vorhanden")
    st = "ok" if "@@OK" in out else "err" if "@@ERR" in out else "run"
    return jsonify(state=st, log=re.sub(r"@@(OK|ERR)\n?", "", out).strip())


def job_docker_clone(j, hid, info, name, ports, data, start):
    """Container klonen: gleiche Einstellungen, eigener Name, eigene Ports; Volumes kopieren, leer oder gemeinsam."""
    docker, c = dk_cmd(hid), conn(hid)
    spec, nets = dk_spec(info, dk_api(hid, "GET", f"/images/{info['Image']}/json", missing=True), True)
    spec["Image"] = info["Config"]["Image"] if (dk_api(hid, "GET", f"/images/{urllib.parse.quote(info['Config']['Image'], safe='/:@')}/json", missing=True) or {}).get("Id") == info["Image"] else info["Image"]
    hc = spec["HostConfig"]
    hc["PortBindings"] = ports
    hc.pop("ContainerIDFile", None)
    vols = []                                 # (alter Name, neuer Name, Ziel)
    if data != "share":
        have = {v["Name"] for v in dk_api(hid, "GET", "/volumes").get("Volumes") or []}
        for m in info.get("Mounts") or []:
            if m.get("Type") != "volume":
                continue
            base = nv = f"{name}-{re.sub(r'[^A-Za-z0-9_.-]+', '-', m['Destination'].strip('/')) or 'data'}"
            n = 2
            while nv in have:
                nv, n = f"{base}-{n}", n + 1
            have.add(nv)
            vols.append((m["Name"], nv, m["Destination"]))
        new = {(a, t): b for a, b, t in vols}

        def swap(b):
            p = b.split(":")
            return ":".join([new.get((p[0], p[1]), p[0])] + p[1:]) if len(p) > 1 else b
        hc["Binds"] = [swap(b) for b in hc.get("Binds") or []]
        for m in hc.get("Mounts") or []:
            if m.get("Type") == "volume":
                m["Source"] = new.get((m.get("Source"), m.get("Target"))) or next((b for a, b, t in vols if t == m.get("Target")), m.get("Source"))
        if hc.get("VolumesFrom"):
            hc["VolumesFrom"] = None
            hc["Binds"] += [f"{b}:{t}" for a, b, t in vols if not any(x.split(":")[1:2] == [t] for x in hc["Binds"])]
    cid = dk_create(hid, name, spec, nets)
    try:
        if data == "copy":
            for _, _, dst in vols:
                j["current"] = dst
                src, to = shlex.quote(f"{info['Id']}:{dst.rstrip('/')}/."), shlex.quote(f"{cid}:{dst}")
                out = run_cmd_checked(j, c, f"{DK_PATH}{{ {{ {docker} cp -a {src} - 2>&4 || echo bad >&3; }} | {docker} cp -a - {to} >/dev/null; }} 3>&1 4>&2")
                if "bad" in out:
                    raise RuntimeError(tr("Volume konnte nicht kopiert werden: ") + dst)
        check_cancel(j)
        if start:
            dk_api(hid, "POST", f"/containers/{cid}/start")
    except BaseException:
        # Halbfertigen Klon samt seinen neuen Volumes wieder entfernen; am Original wurde nichts geändert
        dk_api(hid, "DELETE", f"/containers/{cid}?force=1", missing=True)
        for _, nv, _ in vols:
            dk_api(hid, "DELETE", f"/volumes/{urllib.parse.quote(nv)}", missing=True)
        raise


@app.post("/api/docker/clone")
def docker_clone():
    """Container klonen: {host, id, name, ports: [{c: "80/tcp", h: 8080, ip}], data: copy|empty|share, start}."""
    d = body()
    hid, i, name = d["host"], dk_id(d), str(d.get("name") or "").strip()
    if not DK_NAME.match(name):
        abort(400, "Ungültiger Name")
    info = dk_api(hid, "GET", f"/containers/{i}/json")
    if dk_api(hid, "GET", f"/containers/{urllib.parse.quote(name)}/json", missing=True):
        abort(409, "Einen Container mit diesem Namen gibt es schon")
    ports = {}
    for p in d.get("ports") or []:
        k, h = str(p.get("c") or ""), str(p.get("h") or "").strip()
        if not h:
            continue
        if not re.fullmatch(r"\d{1,5}/(tcp|udp|sctp)", k) or not h.isdigit() or not 0 < int(h) < 65536:
            abort(400, "Ungültiger Port")
        ports.setdefault(k, []).append({"HostIp": str(p.get("ip") or ""), "HostPort": h})
    j = new_job("docker", f"Clone: {name}")
    j.update(bg=True, indeterminate=True)
    start_job(j, job_docker_clone, hid, info, name, ports, d.get("data") if d.get("data") in ("empty", "share") else "copy", bool(d.get("start")))
    return jsonify(job=job_public(j))


# ---------------------------------------------------------------- HAOS (Knopf „HAOS“): Geräte in Home Assistant schalten
# Adresse und „Langlebiges Zugriffstoken“ liegen auf dem Server (Token verschlüsselt); der Browser sieht es nie.
HA_DOMAINS = ("light", "switch", "input_boolean", "fan", "cover", "climate", "humidifier", "media_player", "siren", "automation", "scene", "script")
HA_AREAS = ("{%% set ns = namespace(l=[]) %%}{%% for s in states if s.domain in %s %%}{%% set a = area_name(s.entity_id) %%}"
            "{%% if a %%}{%% set ns.l = ns.l + [[s.entity_id, a]] %%}{%% endif %%}{%% endfor %%}{{ ns.l | tojson }}") % json.dumps(HA_DOMAINS)
_ha_areas = {"key": None, "t": 0, "map": {}}


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Umleitungen nicht folgen: Das Token darf nur an die eingetragene Adresse gehen."""
    def redirect_request(self, *a):
        return None


def ha_url(u):
    """Eingabe („192.168.0.20“, „ha.local:8123“, „https://…“) in eine Basisadresse umwandeln."""
    u = str(u or "").strip().rstrip("/")
    if u and "://" not in u:
        u = "http://" + u
    p = urllib.parse.urlsplit(u)
    try:
        port = p.port
    except ValueError:
        port = -1
    if p.scheme not in ("http", "https") or not p.hostname or port == -1:
        abort(400, "Bitte die Adresse von Home Assistant angeben, z. B. http://192.168.0.20:8123")
    if port is None and p.scheme == "http":
        p = p._replace(netloc=p.netloc + ":8123")
    return urllib.parse.urlunsplit((p.scheme, p.netloc, re.sub(r"/(lovelace.*|api)?$", "", p.path), "", ""))


def ha_call(h, method, path, data=None):
    """Anfrage an die REST-API von Home Assistant → JSON (oder Text)."""
    ctx = ssl.create_default_context()
    if not h.get("verify"):
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(h["url"] + path, method=method, data=json.dumps(data).encode() if data is not None else None,
                                 headers={"Authorization": "Bearer " + dec(h.get("token")), "Content-Type": "application/json"})
    try:
        with urllib.request.build_opener(_NoRedirect, urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=ctx)).open(req, timeout=10) as r:
            raw = r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as ex:
        if ex.code in (401, 403):
            abort(502, "Home Assistant lehnt das Token ab")
        abort(502, f"Home Assistant: {ex.code} {ex.reason}")
    except (OSError, http.client.HTTPException) as ex:
        abort(502, f"Home Assistant nicht erreichbar: {getattr(ex, 'reason', ex)}")
    try:
        return json.loads(raw)
    except ValueError:
        abort(502, "Unter dieser Adresse antwortet kein Home Assistant")


def ha_settings():
    h = load_cfg().get("haos") or {}
    if not h.get("url") or not h.get("token"):
        abort(400, "Home Assistant ist noch nicht eingerichtet")
    return h


@app.get("/api/haos/config")
def haos_config_get():
    h = load_cfg().get("haos") or {}
    return jsonify(url=h.get("url", ""), verify=bool(h.get("verify")), has_token=bool(h.get("token")), pins=h.get("pins") or [])


@app.post("/api/haos/config")
def haos_config_set():
    """Adresse und Token prüfen und speichern; {pins} ändert nur die angehefteten Geräte, {clear} löscht alles."""
    d = body()
    if "pins" in d:
        with _cfg_lock:
            cfg = load_cfg()
            cfg.setdefault("haos", {})["pins"] = [x for x in d["pins"] if re.fullmatch(r"[a-z_]+\.[a-z0-9_]+", str(x))][:500]
            save_cfg(cfg)
        return jsonify(ok=True)
    if d.get("clear"):
        with _cfg_lock:
            cfg = load_cfg()
            cfg.pop("haos", None)
            save_cfg(cfg)
        return jsonify(ok=True)
    old = load_cfg().get("haos") or {}
    h = {"url": ha_url(d.get("url")), "verify": bool(d.get("verify"))}
    token = "".join(str(d.get("token") or "").split())
    if not token and old.get("token") and h["url"] != old.get("url"):
        abort(400, "Neue Adresse: bitte auch das Token neu eingeben")
    h["token"] = enc(token) if token else old.get("token")
    if not h["token"]:
        abort(400, "Bitte das Token eingeben")
    if not token.isascii():
        abort(400, "Home Assistant lehnt das Token ab")
    r = ha_call(h, "GET", "/api/")
    if not isinstance(r, dict) or "message" not in r:
        abort(502, "Unter dieser Adresse antwortet kein Home Assistant")
    with _cfg_lock:
        cfg = load_cfg()
        cfg["haos"] = {**h, "pins": (cfg.get("haos") or {}).get("pins") or []}
        save_cfg(cfg)
    return jsonify(ok=True, url=h["url"])


def ha_areas(h):
    """Raum je Gerät (nur mit Administrator-Token abfragbar, sonst leer); 5 Minuten zwischengespeichert."""
    if _ha_areas["key"] != h["url"] or time.time() - _ha_areas["t"] > 300:
        try:
            m = dict(ha_call(h, "POST", "/api/template", {"template": HA_AREAS}))
        except Exception:
            m = {}
        _ha_areas.update(key=h["url"], t=time.time(), map=m)
    return _ha_areas["map"]


@app.get("/api/haos")
def haos_list():
    """Schaltbare Geräte mit Zustand und Raum."""
    h = ha_settings()
    areas, items = ha_areas(h), []
    for s in ha_call(h, "GET", "/api/states"):
        dom, st, at = s["entity_id"].split(".", 1)[0], s.get("state"), s.get("attributes") or {}
        if dom not in HA_DOMAINS:
            continue
        on = st in ("open", "opening") if dom == "cover" else st == "on" if dom not in ("climate", "media_player") else st not in ("off", "standby", "unavailable", "unknown")
        items.append({"id": s["entity_id"], "dom": dom, "name": at.get("friendly_name") or s["entity_id"], "state": st, "on": on,
                      "gone": st == "unavailable", "area": areas.get(s["entity_id"], ""),
                      "info": f"{round(at['brightness'] / 2.55)} %" if dom == "light" and on and isinstance(at.get("brightness"), (int, float)) else
                              f"{at['current_temperature']} °" if dom == "climate" and at.get("current_temperature") is not None else ""})
    items.sort(key=lambda x: (x["name"].lower(), x["id"]))
    return jsonify(items=items, pins=h.get("pins") or [])


@app.post("/api/haos/switch")
def haos_switch():
    """Gerät schalten: {id, on}. Szenen und Skripte werden ausgelöst."""
    d = body()
    m = re.fullmatch(r"([a-z_]+)\.[a-z0-9_]+", str(d.get("id") or ""))
    if not m or m.group(1) not in HA_DOMAINS:
        abort(400, "Ungültige Anfrage")
    dom, on = m.group(1), bool(d.get("on"))
    srv = ("open_cover" if on else "close_cover") if dom == "cover" else "turn_on" if on or dom == "scene" else "turn_off"
    ha_call(ha_settings(), "POST", f"/api/services/{dom}/{srv}", {"entity_id": d["id"]})
    return jsonify(ok=True)


# --- Statische Dateien (nur für Betrieb ohne nginx)
@app.get("/")
@app.get("/<path:p>")
def static_files(p="index.html"):
    """Statische Dateien ausliefern (nur bei Betrieb ohne nginx, z. B. im Docker-Container)."""
    from flask import send_from_directory
    if p == "index.html":
        _app_quit.clear()
    return send_from_directory(os.path.abspath(WEB_DIR), p)


if __name__ == "__main__":
    ensure_app_key()
    migrate_secrets()
    threading.Thread(target=sync_scheduler, daemon=True).start()
    from werkzeug.serving import run_simple
    print(f"SSH File Copy auf http://{LISTEN}:{PORT}/", file=sys.stderr)
    run_simple(LISTEN, PORT, app, threaded=True, use_reloader=False)
