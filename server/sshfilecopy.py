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
   11. Start                 Entwicklungsserver von Werkzeug (threaded)

Umgebungsvariablen:
    SFC_DATA    Datenordner (config.json, Schlüssel)      Standard /var/lib/sshfilecopy
    SFC_WEB     Ordner mit der Weboberfläche (web/)       nur ohne nginx nötig
    SFC_LISTEN  Adresse, auf der gelauscht wird           Standard 0.0.0.0 (Dienst: 127.0.0.1)
    SFC_PORT    Port                                      Standard 8096

Sicherheit: Jede ändernde Anfrage muss die Kopfzeile "X-SFC: 1" tragen (Schutz gegen CSRF,
fremde Webseiten können sie nicht setzen). Ist ein Zugangspasswort gesetzt, braucht jede
/api/-Anfrage außer /api/auth/* eine angemeldete Sitzung.
"""
import hashlib
import hmac
import json
import os
import posixpath
import re
import secrets
import shlex
import stat
import subprocess
import sys
import threading
import time
import uuid

import paramiko
from flask import Flask, Response, abort, jsonify, request, session, stream_with_context

DATA_DIR = os.environ.get("SFC_DATA", "/var/lib/sshfilecopy")
WEB_DIR = os.environ.get("SFC_WEB", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web"))
LISTEN = os.environ.get("SFC_LISTEN", "0.0.0.0")
PORT = int(os.environ.get("SFC_PORT", "8096"))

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
    """Rechner-Eintrag zu einer ID holen, sonst HTTP 404."""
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
    "Host nicht gefunden": "Host not found",
    "Anmeldung erforderlich": "Login required",
    "Ungültige Anfrage": "Invalid request",
    "Falsches Passwort": "Wrong password",
    "Anmeldung fehlgeschlagen": "Authentication failed",
    "Keine Berechtigung": "Permission denied",
    "Ungültiger Name": "Invalid name",
    "Datei existiert bereits": "File already exists",
    "Ziel existiert bereits": "Target already exists",
    "Datei zu groß für den Editor (max. 2 MB)": "File too large for the editor (max. 2 MB)",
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
}
EN_PREFIX = [
    ("Nicht gefunden: ", "Not found: "), ("Verbindungsfehler: ", "Connection error: "),
    ("SFTP-Fehler: ", "SFTP error: "), ("Feld '", "Field '"),
    ("Auf dem Rechner fehlt ", "Missing on the host: "),
    ("Proxmox nicht erreichbar: ", "Proxmox not reachable: "),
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

    def run(self, cmd, timeout=None, chan_cb=None):
        """Befehl ausführen -> (exitcode, stdout, stderr)."""
        ch = self.open_channel()
        if timeout:
            ch.settimeout(timeout)
        if chan_cb:
            chan_cb(ch)
        ch.exec_command(wrap(cmd))
        out, err = bytearray(), bytearray()
        while True:
            if ch.recv_ready():
                out += ch.recv(65536)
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
    """Gemeinsame Conn für einen Rechner holen (neu, wenn sich die Einstellungen geändert haben)."""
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


# ---------------------------------------------------------------- Aufträge (Kopieren/Verschieben/Löschen)
class Cancelled(Exception):
    """Wird ausgelöst, wenn der Benutzer einen Auftrag abbricht."""
    pass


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
    """Auftrag für den Browser (ohne internes Abbruch-Flag)."""
    return {k: v for k, v in j.items() if k != "cancel"}


def check_cancel(j):
    """Abbruch prüfen – in Schleifen regelmäßig aufrufen."""
    if j["cancel"]:
        raise Cancelled()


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


def tree_size(sftp, path, j):
    """Gesamtgröße eines Ordners rekursiv (für die Fortschrittsanzeige)."""
    a = sftp.lstat(path)
    if stat.S_ISDIR(a.st_mode):
        total = 0
        for e in sftp.listdir_attr(path):
            check_cancel(j)
            total += tree_size(sftp, posixpath.join(path, e.filename), j)
        return total
    return a.st_size if stat.S_ISREG(a.st_mode) else 0


def stream_copy(j, s_sftp, d_sftp, src, dst, overwrite):
    """Rekursiv von einem SFTP auf ein anderes kopieren."""
    check_cancel(j)
    a = s_sftp.lstat(src)
    m = a.st_mode
    if stat.S_ISLNK(m):
        target = s_sftp.readlink(src)
        if exists(d_sftp, dst):
            if not overwrite:
                return
            d_sftp.remove(dst)
        d_sftp.symlink(target, dst)
        return
    if stat.S_ISDIR(m):
        try:
            d_sftp.mkdir(dst)
        except OSError:
            if not exists(d_sftp, dst):
                raise
        for e in s_sftp.listdir_attr(src):
            try:
                stream_copy(j, s_sftp, d_sftp, posixpath.join(src, e.filename),
                            posixpath.join(dst, e.filename), overwrite)
            except Cancelled:
                raise
            except Exception as ex:
                j["errors"].append(f"{posixpath.join(src, e.filename)}: {ex}")
        try:
            d_sftp.chmod(dst, stat.S_IMODE(m))
            d_sftp.utime(dst, (a.st_atime, a.st_mtime))
        except Exception:
            pass
        return
    if not stat.S_ISREG(m):
        j["errors"].append(f"{src}: {tr('Sonderdatei übersprungen')}")
        return
    if exists(d_sftp, dst) and not overwrite:
        j["done"] += a.st_size
        return
    j["current"] = src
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


def run_cmd_checked(j, c, cmd):
    """Befehl in einem Thread ausführen, dabei auf Abbruch achten; Fehler → Exception."""
    holder = {}

    def keep(ch):
        """Kanal merken, damit er beim Abbruch geschlossen werden kann."""
        holder["ch"] = ch

    result = {}

    def worker():
        """Führt den Befehl aus und merkt sich Ergebnis oder Fehler."""
        try:
            result["r"] = c.run(cmd, chan_cb=keep)
        except Exception as ex:
            result["e"] = ex

    th = threading.Thread(target=worker, daemon=True)
    th.start()
    while th.is_alive():
        if j["cancel"] and "ch" in holder:
            holder["ch"].close()
            th.join(2)
            raise Cancelled()
        th.join(0.2)
    if "e" in result:
        raise result["e"]
    code, out, err = result["r"]
    if code != 0:
        raise RuntimeError(err.strip() or f"Befehl fehlgeschlagen (Code {code})")
    return out


def job_transfer(j, op, src_hid, items, dst_hid, dst_dir, conflict):
    """Kopieren/Verschieben: gleicher Rechner → cp/rename dort, verschiedene Rechner → SFTP-Strom."""
    sc = conn(src_hid)
    dc = conn(dst_hid)
    s_sftp = sc.sftp()
    d_sftp = s_sftp if src_hid == dst_hid else dc.sftp()
    same = src_hid == dst_hid
    try:
        dst_dir = resolve(d_sftp, dst_dir)
        j["dst_dir"] = dst_dir
        if not same:
            for p in items:
                j["total"] += tree_size(s_sftp, p, j)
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
                if same:
                    q = shlex.quote
                    if op == "copy":
                        run_cmd_checked(j, sc, f"command cp -aT -- {q(p)} {q(dst)}")
                    elif not ex:
                        s_sftp.posix_rename(p, dst)
                    else:
                        run_cmd_checked(j, sc, f"command cp -aT -- {q(p)} {q(dst)} && command rm -rf -- {q(p)}")
                    j["files"] += 1
                else:
                    before = len(j["errors"])
                    stream_copy(j, s_sftp, d_sftp, p, dst, overwrite=True)
                    if op == "move":
                        if len(j["errors"]) == before:
                            run_cmd_checked(j, sc, f"command rm -rf -- {shlex.quote(p)}")
                        else:
                            j["errors"].append(f"{p}: {tr('wegen Fehlern nicht gelöscht')}")
            except Cancelled:
                raise
            except Exception as ex2:
                j["errors"].append(f"{p}: {ex2}")
    finally:
        s_sftp.close()
        if d_sftp is not s_sftp:
            d_sftp.close()


def job_delete(j, hid, items):
    """Löschen per "rm -rf" auf dem Rechner ("/" wird nie gelöscht)."""
    c = conn(hid)
    j["indeterminate"] = True
    for p in items:
        check_cancel(j)
        if p.rstrip("/") in ("", "/"):
            j["errors"].append(tr("/ wird nicht gelöscht"))
            continue
        j["current"] = p
        try:
            run_cmd_checked(j, c, f"command rm -rf -- {shlex.quote(p)}")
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
            j["state"] = "error" if j["errors"] else "done"
            if j["errors"]:
                j["error"] = f"{len(j['errors'])} {tr('Fehler')}"
        except Cancelled:
            j["state"] = "cancelled"
        except Exception as ex:
            j["state"] = "error"
            j["error"] = str(ex)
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
    if not request.path.startswith("/api/") or request.path.startswith("/api/auth/"):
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
                   theme=cfg.get("theme") or "dark")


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
    save_cfg(cfg)
    return jsonify(ok=True, lang=cfg.get("lang", "de"), theme=cfg.get("theme", "dark"))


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
        "Content-Length": str(a.st_size),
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
                  d.get("conflict", "rename"))
    else:
        abort(400, "Unbekannte Aktion")
    return jsonify(job=job_public(j))


@app.get("/api/jobs")
def jobs_list():
    """Alle Aufträge (fertige werden nach 1 h vergessen)."""
    with _jobs_lock:
        now = time.time()
        for k in [k for k, j in _jobs.items() if j["finished"] and now - j["finished"] > 3600]:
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
    return jsonify(enabled=True, guests=g, nodes=nodes, cpu=want_cpu, label=p.get("label", "name"))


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


# ---------------------------------------------------------------- Beenden
@app.post("/api/quit")
def quit_app():
    """QUIT-Knopf: alle SSH-Verbindungen schließen und abmelden (der Dienst selbst läuft weiter)."""
    with _conns_lock:
        all_c = list(_conns.values())
        _conns.clear()
    for c in all_c:
        try:
            c.close()
        except Exception:
            pass
    session.clear()
    return jsonify(ok=True)


# --- Terminal (WebSocket <-> SSH-Shell mit PTY)
@app.route("/api/term", websocket=True)
def term():
    """Terminal: WebSocket ↔ SSH-Shell mit PTY. Nachrichten vom Browser: {"t":"i","d":…} = Eingabe, {"t":"r","c":…,"r":…} = Größe."""
    import simple_websocket
    origin = request.headers.get("Origin", "")
    host_hdr = request.headers.get("X-Forwarded-Host") or request.headers.get("Host", "")
    if origin and origin.split("://", 1)[-1] != host_hdr:
        abort(403, "Fremder Ursprung")
    hid = request.args["host"]
    cols = int(request.args.get("cols", 100))
    rows = int(request.args.get("rows", 30))
    path = request.args.get("path", "")
    c = conn(hid)
    ws = simple_websocket.Server(request.environ, ping_interval=25)
    try:
        ch = c.open_channel()
        ch.get_pty(term="xterm-256color", width=cols, height=rows)
        cmd = 'exec "${SHELL:-/bin/sh}" -l'
        if path:
            cmd = f"cd {shlex.quote(path)} 2>/dev/null; " + cmd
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


# --- Statische Dateien (nur für Betrieb ohne nginx)
@app.get("/")
@app.get("/<path:p>")
def static_files(p="index.html"):
    """Statische Dateien ausliefern (nur bei Betrieb ohne nginx, z. B. im Docker-Container)."""
    from flask import send_from_directory
    return send_from_directory(os.path.abspath(WEB_DIR), p)


if __name__ == "__main__":
    ensure_app_key()
    migrate_secrets()
    from werkzeug.serving import run_simple
    print(f"SSH File Copy auf http://{LISTEN}:{PORT}/", file=sys.stderr)
    run_simple(LISTEN, PORT, app, threaded=True, use_reloader=False)
