# SSH File Copy – Dateimanager für mehrere Linux-PCs im Browser / Web file manager for several Linux PCs

![SSH File Copy – Drop Save, Proxmox-, rclone- und Favoritenleiste](docs/screenshot-favoriten.png)

**[Deutsch](#deutsch)** · **[English](#english)**

---

## Deutsch

SSH File Copy ist ein Dateimanager im Browser für beliebig viele Linux-Rechner. Er braucht
auf den Rechnern **nur einen normalen SSH-Server** – alles läuft über SSH/SFTP. Zwei Fenster
nebeneinander, Kopieren von PC zu PC, Terminal, Editor, Archive, Diaschau und eine
Proxmox-Leiste zum Starten und Herunterfahren von VMs.

### Funktionen

- **Zwei Fenster** nebeneinander, jedes mit eigenem Rechner – Kopieren/Verschieben per Knopf,
  Drag & Drop oder Strg+C / Strg+V, auch zwischen verschiedenen PCs (Datenstrom direkt von
  Rechner zu Rechner, Rechte und Zeitstempel bleiben erhalten)
- **Linke Spalte**: oben die Rechner mit Statuspunkt (Klick auf den **grünen Punkt** öffnet
  ein SSH-Terminal, ausgeschaltete PCs werden durchgestrichen), unten eigene **Links**
- **Dateien von außen ins Browserfenster ziehen** = hochladen (mit Nachfrage vor dem Überschreiben),
  Ordner werden mit Unterordnern übertragen
- **Archive**: zip, tar, tar.gz/xz/bz2/zst, 7z, rar, iso, .gz öffnen, Inhalt durchsuchen,
  Dateien darin ansehen, ganz oder teilweise **entpacken**; Auswahl **packen** als
  tar.gz, zip, 7z, tar.xz, tar.bz2, tar.zst oder tar
- **Diaschau** im Vollbild: 5 / 10 / 20 / 30 s, Reihenfolge A–Z, neueste zuerst oder zufällig
- **Editor** mit Zeilennummern, Syntaxfarben, Suchen & Ersetzen
- **SSH-Terminal** (xterm.js) mit Reitern, Farbschemata, Vollbild oder angedockt
- **SYNC**: zwei Ordner auf beliebigen Rechnern abgleichen (beide Richtungen oder nur eine), von Hand, per
  Crontab-Zeile oder nach dem Einschalten eines Rechners; gelöschte Dateien kommen vorher in einen BACKUP-Ordner
- **ReDesk**: entfernte Desktops über xfreerdp, rdesktop oder VNC im Browser, jeder in einem eigenen Fenster,
  dessen Größe der Desktop folgt; mit Ton, Zwischenablage und Druckserver
- **DOCKER**: Container eines Rechners starten, stoppen, klonen, löschen; Log, Terminal, CPU-Last; nach Updates der Images suchen, Images hochladen
  und Container damit aktualisieren
- **WORD**: Textverarbeitung auf DIN-A4-Blättern mit Bildern, Rechtschreibprüfung, Drucken und PDF
- **HAOS**: Geräte in Home Assistant über ein Zugriffstoken schalten
- **Drop Save**: grünes Feld oben links – darauf gezogene Dateien/Ordner (aus einem Fenster
  oder vom eigenen PC) – oder per Kontextmenü „Drop Save“ – landen im Hintergrund in **einem**
  verschlüsselten 7z-Archiv (AES-256, auch die Dateinamen); Klick + Passwort zeigt den Inhalt, Einträge löschen, umbenennen,
  verschieben und Ordner anlegen
- **rclone**: eigene Leiste mit allen Verbindungen aus der rclone.conf samt freiem Speicher,
  Cloud-Speicher öffnen wie einen Rechner, Kopieren/Verschieben dorthin
- **Favoritenleiste**: Ordner per Rechtsklick als Favorit mit eigenem Namen speichern, Klick
  öffnet ihn (auch auf einem anderen Rechner); in der Config umbenennen, kopieren, löschen
- **Editor**: Python-/Shell-Skripte mit **F5** starten (Umschalt+F5 bricht ab), Strg+O öffnen,
  zuletzt geöffnete Dateien, Speichern unter, Drucken, Vollbild
- **Kopieren im Hintergrund**, **Proxmox-Backup** ausgeschalteter VMs, **Systeminfo** je Rechner und
  **NET**: Geräte im Netzwerk mit DNS-Namen, MAC-Adresse, Hersteller und offenen Ports;
  **Install**: fünf gespeicherte Bash-Skripte mit RUN-Knopf (im offenen Terminal oder im Hintergrund); Alt+E = Editor, Alt+N = Notizen
- **Virtueller Desktop**: Arbeitsfläche im Browser mit Symbolen, Startmenü, Taskleiste, Symbolthemen und Farbstilen, Kalender, Zwischenablage-Verlauf, Bildschirmfoto, bis zu zwölf Arbeitsflächen und
  frei verschiebbaren Fenstern für Dateien, Terminals, Editor usw. – ohne Installation auf den Rechnern; mit Browser, Bildbetrachter, PDF-Anzeige und
  Mediaplayer (auf dem Server optional `chromium` und `ffmpeg`)
- **DeskSet**: je drei Speicherplätze für das Aussehen der klassischen Ansicht und des virtuellen Desktops samt offenen Fenstern;
  ▼ speichert, ▲ lädt, DeskSet 1 kommt beim Start von selbst
- **Leisten ausblenden**: Proxmox, rclone, Favoriten, Seitenleiste und Werkzeugleiste einzeln; die Farbstile des Desktops gibt es auch in der klassischen Ansicht
- **Alias**: in der Config festgelegte Alias gelten in jedem SSH-Terminal (nur für die Sitzung)
- **Rechtschreibprüfung** in Editor und Notizen (hunspell/aspell, Sprache in der Config), **HTML-Vorschau**
  im Editor, Editor/Notizen **minimieren** (Alt+M), **Belegung** der Ordner als Ringdiagramm (wie Baobab),
  Datei-Explorer maximieren
- Dateiliste mit Spalte **Typ**, Name oben links frei wählbar, Vollbild für Editor/Notizen/Terminal
- **Layout**: Terminal links (Breite ziehbar), schmale senkrechte Werkzeugleiste, Datei-Explorer rechts;
  Editor/Notizen erscheinen im Explorer-Bereich; Statusleiste unten mit Aufträgen und Speicherplatz
- **Seiten-Zoom** (Schrift − 15 +) für die ganze Oberfläche, je Browser/Gerät gespeichert (TV/PC);
  Spaltenbreiten in der Dateiliste ziehbar
- **Proxmox VE**: ausgewählte VMs/LXC oben in der Leiste mit grünem/rotem Punkt, Klick =
  Starten bzw. Herunterfahren; optional CPU-Last des Servers
- Rekursive Suche, Rechte ändern (auch rekursiv), Liste/Kacheln, Schriftgröße, versteckte Dateien
- **Deutsch / Englisch**, **helles / dunkles / automatisches Design**
- **TextClipboard**: Text tippen/einfügen → wird zur Zwischenablage des Linux-Desktops auf dem Rechner
  (X11/Wayland, dort Strg+V) oder direkt ins SSH-Terminal eingefügt
- **Taschenrechner**: DEC/HEX/BIN/OCT, ASC/CHR, Bit-Operationen, sin/cos/tan (DEG/RAD), log, ln, √, %,
  Grad° Min′ Sek″
- **TransCode**: Text mit Passwort ver-/entschlüsseln – AES-256-GCM, ChaCha20-Poly1305, openssl-kompatibles
  AES-256-CBC, OpenPGP (gpg), Fernet, dazu Base64/Base32/Hex/URL/ROT13
- Eingebaute **Hilfe** (F1) mit Beschreibung aller Funktionen

| Zwei Fenster (dunkel) | Hell | Archiv |
|---|---|---|
| ![dunkel](docs/screenshot-dark.png) | ![hell](docs/screenshot-light.png) | ![Archiv](docs/screenshot-archiv.png) |
| **Hilfe** | **Proxmox-Einstellungen** | |
| ![Hilfe](docs/screenshot-hilfe.png) | ![Proxmox](docs/screenshot-proxmox.png) | |
| **Konfiguration** | **Drop Save** | |
| ![Config](docs/screenshot-config.png) | ![Drop Save](docs/screenshot-dropsave.png) | |

### Installation (Debian / Ubuntu)

```bash
git clone https://github.com/kamm3330/SSHFileCopy-Web.git
cd SSHFileCopy-Web
sudo sh deploy/install.sh
```

Danach im Browser öffnen: **http://&lt;IP-des-Servers&gt;:7788/**. Beim ersten Aufruf wird
gefragt, ob die Oberfläche **mit Login** (Passwort) oder **ohne Login** benutzt werden soll.
Rechner werden unter **Config** eingetragen. `install.sh` funktioniert auch für Updates.

Installiert werden `python3-flask`, `python3-paramiko`, `python3-simple-websocket`, `nginx`.
Der Dienst läuft als eigener, abgeschotteter systemd-Benutzer (`DynamicUser`), die Daten
liegen in `/var/lib/sshfilecopy`.

### Debian-Paket (.deb)

```bash
sudo apt install ./sshfilecopy_1.19_all.deb
```

Für Debian, Ubuntu und Raspberry Pi OS auf jeder Architektur. Der Dienst läuft ohne nginx direkt auf Port 7788, Adresse und Port
stehen in `/etc/default/sshfilecopy`. Wer bisher `install.sh` benutzt hat, kann das Paket darüber installieren, Daten und nginx-Seite
bleiben. `apt remove` behält die Daten, `apt purge` löscht sie. Selbst bauen: `deploy/deb-build.sh` → `dist/`.

### Docker

```bash
docker build -t sshfilecopy .
docker compose -f docker/docker-compose.yml up -d     # Port 7788, Daten im Volume /data
```
`deploy/docker-build.sh` erzeugt zusätzlich ein Image-Archiv in `dist/` für andere Rechner.

### AppImage (ohne Installation)

`SSHFileCopy-x86_64.AppImage` ausführbar machen und starten – der Browser öffnet sich von selbst:

```sh
chmod +x SSHFileCopy-x86_64.AppImage
./SSHFileCopy-x86_64.AppImage            # --port N · --no-browser · --lan (im Netz erreichbar, nur mit Login!)
```

Für Raspberry Pi (64-Bit-System) und ARM-Boxen wie den GT-King gibt es `SSHFileCopy-aarch64.AppImage`.
Daten liegen in `~/.local/share/sshfilecopy`, **QUIT** beendet das Programm. Ohne FUSE:
`--appimage-extract-and-run` anhängen. Selbst bauen: `deploy/appimage-build.sh [x86_64|aarch64]` → `dist/`.

### Voraussetzungen auf den verwalteten Rechnern

- SSH-Server (`openssh-server`) mit SFTP – Standard bei jeder Linux-Installation
- Für Packen/Entpacken: `tar`, `gzip`; optional `zip`/`unzip`, `xz-utils`, `bzip2`, `zstd`,
  `7zip` bzw. `p7zip-full`, `unrar`. Fehlende Formate werden in der Oberfläche ausgegraut.
- Für TextClipboard auf einen Desktop: `xclip` oder `xsel` (X11) bzw. `wl-clipboard` (Wayland)

### Sicherheit

- SSH-Passwörter, private Schlüssel und das Proxmox-Passwort werden in `config.json`
  **verschlüsselt** gespeichert (Fernet/AES, Schlüssel getrennt in `store.key`, Rechte 0600)
  und nie an den Browser zurückgegeben. **`store.key` mit sichern** – ohne ihn sind die
  gespeicherten Passwörter verloren.
- **Export / Import** (Config): komplette Konfiguration samt Zugangsdaten in einer Datei, immer mit einem
  eigenen Passwort verschlüsselt (PBKDF2 + Fernet/AES); `store.key` wird dafür nicht gebraucht.
  Vor jedem Import wird der alte Stand im Datenordner gesichert (`backup-…`).
- Das Zugangspasswort der Oberfläche wird nur als PBKDF2-Hash gespeichert.
- Jede ändernde Anfrage braucht die Kopfzeile `X-SFC: 1` (CSRF-Schutz).
- Wer die Oberfläche öffnen kann, hat Zugriff auf alle eingetragenen Rechner – im Netz
  daher **mit Login** betreiben und nicht ungeschützt ins Internet stellen.

### Aufbau

| Datei | Aufgabe |
|---|---|
| `server/sshfilecopy.py` | Backend (Flask + Paramiko): API, SSH/SFTP, Aufträge, Terminal, Proxmox, Archive |
| `web/index.html` | Grundgerüst der Seite |
| `web/app.js` | gesamte Oberfläche (reines JavaScript, kein Build-Schritt) |
| `web/i18n.js` | englische Übersetzungen – Texte im Code stehen auf Deutsch in `t('…')` |
| `web/style.css` | Aussehen (dunkles Design) |
| `web/theme-light.css` | helles Design – **erzeugt** von `tools/make_light_theme.py` |
| `web/deskapps.js` | Browser, Bildbetrachter, PDF, Mediaplayer |
| `web/desktop.js`, `web/desktop.css`, `web/desktools.js` | Virtueller Desktop |
| `web/icons/` | Symbolthemen, gebaut mit `tools/make_icons.py` ([Lizenzen](web/icons/README.md)) |
| `web/vendor/` | xterm.js (MIT-Lizenz), noVNC (MPL 2.0) |
| `tools/` | Generator für das helle Design + Handkorrekturen (`light-extra.css`) |
| `deploy/` | Installationsskript, systemd-Dienst, nginx-Konfiguration, Docker-Export |
| `Dockerfile`, `docker/` | Container-Betrieb |

Entwickeln: `SFC_DATA=/tmp/sfc SFC_PORT=8096 python3 server/sshfilecopy.py` startet das
Backend samt Oberfläche ohne nginx unter http://localhost:8096/. Nach Farbänderungen in
`style.css`: `python3 tools/make_light_theme.py`.

### Lizenz

SSH File Copy ist freie Software unter der **GNU General Public License v3.0 oder neuer**
(siehe [LICENSE](LICENSE)). Du darfst es nutzen, weitergeben und verändern; veränderte
Versionen müssen wieder unter der GPL veröffentlicht werden. Ohne jede Gewährleistung.
xterm.js in `web/vendor/` steht unter der MIT-Lizenz ([LICENSE-xterm.txt](web/vendor/LICENSE-xterm.txt)),
noVNC in `web/vendor/novnc/` unter der MPL 2.0 ([LICENSE.txt](web/vendor/novnc/LICENSE.txt)).
Die Symbolthemen in `web/icons/` haben eigene freie Lizenzen ([Übersicht](web/icons/README.md)).

---

## English

SSH File Copy is a browser-based file manager for any number of Linux machines. The machines
only need a **regular SSH server** – everything runs over SSH/SFTP. Two panes side by side,
copying from PC to PC, terminal, editor, archives, slideshow and a Proxmox bar to start and
shut down VMs.

### Features

- **Two panes**, each with its own host – copy/move via button, drag & drop or Ctrl+C / Ctrl+V,
  also between different PCs (streamed directly, permissions and timestamps are kept)
- **Left column**: hosts with status dot (a click on the **green dot** opens an SSH terminal,
  switched-off PCs are struck through) and your own **links** below
- **Drag files from your desktop into the browser window** to upload them (asks before
  overwriting), folders including subfolders
- **Archives**: open zip, tar, tar.gz/xz/bz2/zst, 7z, rar, iso, .gz, browse and view files,
  **extract** all or selected entries; **pack** a selection as tar.gz, zip, 7z, tar.xz,
  tar.bz2, tar.zst or tar
- Full-screen **slideshow**: 5 / 10 / 20 / 30 s, order A–Z, newest first or random
- **Editor** with line numbers, syntax colours, find & replace
- **SSH terminal** (xterm.js) with tabs, full screen or docked
- **SYNC**: synchronise two folders on any hosts (both directions or one way), manually, by crontab line or
  after a host was switched on; deleted files are moved to a BACKUP folder first
- **ReDesk**: remote desktops via xfreerdp, rdesktop or VNC in the browser, each in its own window that the
  desktop adapts to; with sound, clipboard and print server
- **DOCKER**: start, stop, clone and delete the containers of a host; log, terminal, CPU load; check images for updates, upload images and
  update containers with them
- **WORD**: word processor on A4 sheets with pictures, spell check, printing and PDF
- **HAOS**: switch devices in Home Assistant with an access token
- **Drop Save**: green field at the top left – files/folders dropped on it (from a pane or
  from your own PC) – or sent via the “Drop Save” context menu entry – are added in the
  background to **one** encrypted 7z archive (AES-256, file names too); click + password shows the contents, entries can be deleted, renamed and moved, folders created
- **rclone**: own bar with all remotes from rclone.conf and their free space, open cloud
  storage like a host, copy/move there
- **Favourites bar**: save a folder as a favourite with its own name via right-click, a click
  opens it (also on another host); rename, copy, delete in the config
- **Editor**: run Python/shell scripts with **F5** (Shift+F5 stops), Ctrl+O open, recent files,
  save as, print, full screen
- **Virtual desktop**: workspace in the browser with icons, start menu, taskbar, four workspaces and movable windows
  for files, terminals, editor etc. – nothing to install on the hosts; with browser, image viewer, PDF viewer and
  media player (optional on the server: `chromium` and `ffmpeg`)
- **Aliases**: aliases defined in the config apply in every SSH terminal (session only)
- **Spell check** in editor and notes (hunspell/aspell, language in the config), **HTML preview** in the
  editor, **minimise** editor/notes (Alt+M), folder **disk usage** as a ring chart (like Baobab),
  maximise the file explorer
- **Background copying**, **Proxmox backup** of powered-off VMs, **system information** per host and
  **NET**: devices on the network with DNS names, MAC address, vendor and open ports;
  **Install**: five saved bash scripts with RUN buttons (in the open terminal or in the background); Alt+E = editor, Alt+N = notes
- File list with **type** column, custom name at the top left, full screen for editor/notes/terminal
- **Layout**: terminal on the left (resizable), narrow vertical toolbar, file explorer on the right;
  editor/notes open in the explorer area; status bar at the bottom with jobs and disk space
- **Page zoom** (font − 15 +) for the whole interface, stored per browser/device (TV/PC);
  resizable columns in the file list
- **Proxmox VE**: selected VMs/LXC in the top bar with green/red dot, click = start or
  shut down; optional CPU load of the server
- Recursive search, permissions (also recursive), list/tiles, font size, hidden files
- **German / English**, **light / dark / automatic theme**
- **TextClipboard**: type/paste text → becomes the clipboard of the Linux desktop on the host
  (X11/Wayland, Ctrl+V there) or is pasted straight into the SSH terminal
- **Calculator**: DEC/HEX/BIN/OCT, ASC/CHR, bit operations, sin/cos/tan (DEG/RAD), log, ln, √, %,
  degrees° min′ sec″
- **TransCode**: encrypt/decrypt text with a password – AES-256-GCM, ChaCha20-Poly1305, openssl-compatible
  AES-256-CBC, OpenPGP (gpg), Fernet, plus Base64/Base32/Hex/URL/ROT13
- Built-in **help** (F1) describing every function

![Screenshots](docs/screenshot-light.png)

### Installation (Debian / Ubuntu)

```bash
git clone https://github.com/kamm3330/SSHFileCopy-Web.git
cd SSHFileCopy-Web
sudo sh deploy/install.sh
```

Then open **http://&lt;server-ip&gt;:7788/**. On first start you choose whether to use the
interface **with login** (password) or **without login**. Add hosts under **Config**.
Run `install.sh` again to update.

**Debian package:** `sudo apt install ./sshfilecopy_1.19_all.deb` (Debian, Ubuntu, Raspberry Pi OS, any architecture). It runs as a
service on port 7788 without nginx; address and port are set in `/etc/default/sshfilecopy`. `apt purge` also deletes the stored data.

Docker: `docker build -t sshfilecopy .` and `docker compose -f docker/docker-compose.yml up -d`
(port 7788, data in the `/data` volume).

### AppImage (no installation)

Make `SSHFileCopy-x86_64.AppImage` executable and start it; the browser opens by itself. Options:
`--port N`, `--no-browser`, `--lan` (reachable on the network, use with login only!). For
Raspberry Pi (64-bit OS) and other ARM boxes use `SSHFileCopy-aarch64.AppImage`. Data is stored in
`~/.local/share/sshfilecopy`, **QUIT** ends the program. Without FUSE add `--appimage-extract-and-run`.
Build it with `deploy/appimage-build.sh [x86_64|aarch64]`.

### Security

SSH passwords, private keys and the Proxmox password are stored **encrypted** in
`config.json` (Fernet/AES, key in `store.key`, mode 0600) and are never sent to the browser –
**back up `store.key`** together with the config, or use **Config → Export / Import**: the complete
configuration in one password-encrypted file (the previous state is saved before each import). The access password is stored as a PBKDF2
hash. Anyone who can open the interface can access all configured hosts, so use a login on
shared networks and do not expose it to the internet.

### Development

All UI code is plain JavaScript in `web/app.js` (no build step); UI texts are written in German
inside `t('…')`, English translations live in `web/i18n.js`. The light theme
`web/theme-light.css` is generated from `web/style.css` by `tools/make_light_theme.py`.
Run the backend without nginx: `SFC_DATA=/tmp/sfc SFC_PORT=8096 python3 server/sshfilecopy.py`.

### License

SSH File Copy is free software licensed under the **GNU General Public License v3.0 or later**
(see [LICENSE](LICENSE)). xterm.js in `web/vendor/` is MIT licensed, noVNC in `web/vendor/novnc/` MPL 2.0.
The icon themes in `web/icons/` have their own free licenses ([overview](web/icons/README.md)).
