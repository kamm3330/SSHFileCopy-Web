# Änderungen / Changelog

## 1.19 – 2027-01-01
- Klassische Ansicht: Die Leisten für Proxmox (mit Drop Save), rclone und Favoriten lassen sich einzeln mit dem Knopf „‹“ links daneben ausblenden und mit „›“ wieder einblenden. Datei-Explorer, Terminal, Editor und Notizen nutzen den frei gewordenen Platz
- DeskSet (Seitenleiste, über den Links): drei Speicherplätze für das Aussehen der klassischen Ansicht – ▼ speichert, ▲ lädt (Leisten, Stil, Schriftgröße, Spalten, Ansicht der Dateien, Terminal). Offene Fenster von Editor, Notizen, WORD und DOCKER samt Dateien, Lage und Größe gehören dazu und werden wieder geöffnet. DeskSet 1 wird beim Start automatisch geladen. Das Symbol neben „DeskSet“ wechselt zum virtuellen Desktop
- DeskSet für den virtuellen Desktop (Startmenü): eigene drei Plätze mit Hintergrund, Symbolen und ihren Plätzen, Stil, Zoom, Arbeitsflächen und allen Fenstern (Dateien, Terminals, Editor, WORD, Browser, ReDesk …) samt Lage und Größe
- Alle ausgeblendeten Bereiche werden für den nächsten Start gemerkt (je Browser): die drei Leisten, Seitenleiste, Werkzeugleiste und der maximierte Datei-Explorer
- Farbstile des Desktops (Greybird, Adwaita, Arc, Nord …) auch in der klassischen Ansicht: Haken im Erscheinungsbild oder unter Config → Allgemein → Stil

## 1.18 – 2026-12-28
- WORD überarbeitet: Schrift, Größe, Farbe, Listen, Absätze, Einfügen und Rückgängig rechnet WORD jetzt selbst, statt die eingebauten Befehle des Browsers zu benutzen. Damit wird die Schriftgröße auch in Firefox richtig angezeigt, gespeichert und wieder geöffnet. Aufzählungszeichen, Zeilenhöhe und leere Zeilen haben die Größe des Textes; enthält eine Auswahl verschiedene Größen, bleibt das Feld leer
- DOCKER: „Nach Update suchen“ vergleicht die Images aller Container mit ihrer Quelle im Netz. Ein Klick auf „Update verfügbar“ lädt das neue Image und aktualisiert den Container
- Desktop: Symbole von SYNC-Favoriten ohne farbigen Hintergrund

## 1.17 – 2026-12-28
- DOCKER (Werkzeugleiste und Startmenü): Container eines Rechners mit Zustand, IP-Adresse, Ports, CPU-Last und Speicher; Start, Stop, Restart, Log, Terminal im Container, Clone, Löschen. Images hochladen (vom eigenen PC, von einem Rechner oder aus dem Netz) und Container damit aktualisieren – Einstellungen und Volumes bleiben, startet der neue Container nicht, kommt der alte zurück. Nicht gebrauchte Images löschen
- WORD (Werkzeugleiste, Startmenü und Taskleiste): Textverarbeitung auf weißen DIN-A4-Blättern mit Bildern (Datei, Bildschirmfoto, Strg+V), Tabellen, Symbolen, Liste der zuletzt geöffneten Dokumente, Rechtschreibprüfung, Drucken und PDF
- HAOS (Werkzeugleiste, Startmenü und Taskleiste): Geräte in Home Assistant über ein Zugriffstoken ein- und ausschalten
- Favoriten: ReDesk-Verbindungen (pink) und Syncs (hellblau) lassen sich über den Stern in ihren Listen hinzufügen
- ReDesk: Borderless (nur ein schmaler Rahmen), Fenstergröße je Verbindung, „Start in Fullscreen“ über den ganzen Bildschirm, schmalere Titelleiste
- Desktop: Proxmox-VMs mit Starten, Herunterfahren, Neustart und Backup im Startmenü; Symbole lassen sich ausblenden und im Startmenü unter „Ausgeblendete“ wieder einblenden
- SYNC: Das Protokoll wird jeden Monat am vorletzten Tag geleert

## 1.16 – 2026-12-28
- ReDesk (Werkzeugleiste und Startmenü des Desktops): entfernte Desktops über xfreerdp, rdesktop oder VNC verwalten und im Browser bedienen. Jede Verbindung hat ein eigenes Fenster, der entfernte Desktop passt sich dessen Größe an; Ton, Zwischenablage, Strg+Alt+Entf, Druckserver (CUPS). Fertige Befehle („xfreerdp /v:… /u:…“) lassen sich einfügen, COPY kopiert einen Eintrag. Passwörter liegen verschlüsselt auf dem Server
- Das Docker-Image enthält dafür FreeRDP, rdesktop, TigerVNC und PulseAudio und ist deshalb deutlich größer

## 1.15 – 2026-12-27
- SYNC: Knopf „Alles Sync“ führt alle Aufträge der Liste nacheinander aus; Aufträge mit ausgeschalteten Rechnern werden ausgelassen, nötige Bestätigungen kommen der Reihe nach
- SYNC mit rclone-Speichern (Cloud, WebDAV, verschlüsselt …) auf einer oder beiden Seiten, auch als BACKUP-Ordner. Zwischen dem rclone-Rechner und dem Speicher überträgt rclone direkt
- SYNC: Reihenfolge der Aufträge mit ▲ ▼ ändern; sie gilt für „Alles Sync“ und für gleichzeitig fällige Zeitpläne. Es läuft immer nur ein Sync, der nächste beginnt erst nach dem Ende des vorherigen
- SYNC: Protokolldatei für alle Syncs mit Uhrzeit, Knopf „Log“ zum Ansehen und Herunterladen

## 1.14 – 2026-12-27
- SYNC (Werkzeugleiste und Startmenü des Desktops): zwei Ordner auf beliebigen eingerichteten Rechnern abgleichen, in beide Richtungen oder nur in eine. Lese- und Schreibrechte werden vorher geprüft; die neuere Datei gewinnt
- Ein BACKUP-Ordner für alle Syncs: Gelöschte Dateien kommen vor dem Löschen dorthin, je Lauf in einen Ordner mit Datum und Uhrzeit. Ist der BACKUP-Rechner aus, werden Löschungen später nachgeholt. Er darf auf demselben Rechner und auch innerhalb eines Sync-Ordners liegen (dann wird er beim Abgleich ausgelassen)
- Start von Hand, über eine Crontab-Zeile je Sync (läuft im Dienst, auch ohne Browser) oder einige Sekunden, nachdem einer der beiden Rechner eingeschaltet wurde. Fehlt ein Rechner, wird der Lauf ausgelassen und vermerkt
- Der erste Lauf zeigt einen Plan und muss bestätigt werden, ebenso ungewöhnlich viele Löschungen oder ein leerer Ordner (Laufwerk nicht eingebunden)
- COPY in der Sync-Liste: Auftrag mit allen Einstellungen kopieren, vor dem Speichern anpassbar

## 1.13 – 2026-12-27
- Desktop: „Erscheinungsbild“ (Rechtsklick auf die Fläche oder Startmenü) mit 13 Farbstilen (Greybird, Adwaita, Arc, Yaru, Nord …) und den Symbolthemen elementary-xfce, elementary-xfce-dark, GNOME, Yaru (mit Farbvarianten) und hicolor; Symbolgröße und Anzahl der Arbeitsflächen (1–12) einstellbar
- Desktop: Rechtsklick auf ein Symbol → „Symbol ändern“: Bild aus einem der Themen, eigenes Bild oder Bilddatei von einem Rechner
- Desktop: Verlauf der Zwischenablage in der Taskleiste (ähnlich Clipman), Bildschirmfoto in die Zwischenablage, Kalender beim Klick auf die Uhr, Notizen neben dem Editor-Knopf
- Editor: jede Datei bekommt einen Tab im selben Fenster (Alt+Bild auf/ab wechselt)
- Kopieren: Symlinks wahlweise als Link oder „Inhalt statt Link“. Zeigt ein kopierter Link ins Leere, kennt das Ziel keine Links oder überspringt rclone sie, erscheint jetzt eine Meldung
- Kopieren: Antwortet ein Rechner nicht mehr, endet der Auftrag nach 90 Sekunden (Kopieren auf demselben Rechner: 6 Minuten) mit einer Fehlermeldung, statt endlos zu laufen; Abbrechen beendet auch den Kopierbefehl auf dem Rechner. Verschieben klappt jetzt auch zwischen zwei Dateisystemen desselben Rechners
- Aufträge: Erledigte verschwinden von selbst aus der Liste, fehlgeschlagene bleiben mit Fehlermeldung stehen
- Desktop-Browser ohne Chromium auf dem Server: eigener Hinweis mit Knopf „Im eigenen Browser öffnen“ statt der Fehlerseite von Firefox bei Seiten, die das Einbetten verbieten

## 1.12 – 2026-12-27
- Virtueller Desktop (Knopf „Desktop“): die ganze Oberfläche als Arbeitsfläche im Browser, ohne Installation auf den Rechnern. Symbole für Rechner, Favoriten und Links, Startmenü mit Suche, Taskleiste, vier Arbeitsflächen, Hintergrundbilder; beliebig viele Dateifenster (mit eigener Werkzeugleiste und Seitenleiste) und Terminals, dazu Editor, Notizen und alle anderen Werkzeuge als Fenster. Fenster an allen Kanten ziehbar, Andocken am Bildschirmrand, Zoom skaliert den ganzen Desktop. Offene Dateifenster sind nach dem Neuladen wieder da
- Desktop: Browser-Fenster mit Tabs (Chromium läuft auf dem Server, zeigt jede Seite); Bilder, PDFs, Videos und Musik öffnen per Doppelklick in eigenen Fenstern – Bildbetrachter mit Zoom und Blättern, PDF-Anzeige, Mediaplayer mit Tonspuren und Untertiteln (MKV, AVI, TS … über ffmpeg auf dem Server); eigenes Hintergrundbild hochladen
- Config → Allgemein → „Beim Start öffnen“: Virtueller Desktop, klassische Ansicht oder wie zuletzt
- Dateien lassen sich in Teilen abrufen (Range): Spulen in Videos, schnellere PDF-Anzeige
- Einheitliche Fensterknöpfe Minimieren, Maximieren, Schließen, immer rechts oben – in Editor, Notizen, Terminal und allen kleinen Fenstern (diese lassen sich jetzt auch minimieren und maximieren)
- Neue Fenster öffnen sich immer im Vordergrund; bisher lag der Editor hinter offenen Notizen. Alt+E/Alt+N holen ein verdecktes Fenster nach vorn, statt das andere zu schließen

## 1.11 – 2026-12-26
- Linke Spalte (Rechner, Links) und Werkzeugleiste lassen sich einzeln nach links ein- und ausklappen, alles andere rückt nach; der Zustand wird je Browser gemerkt
- Werkzeugleiste reicht bis ganz nach oben; Drop Save/Proxmox, rclone und Favoriten beginnen rechts daneben. Editor und Notizen enden links an der Werkzeugleiste
- Klick auf den Namen links oben öffnet SSH File Copy in einem neuen Tab
- Notizen: Kopfzeile 30 % niedriger
- Debian-Paket `sshfilecopy_1.11_all.deb`: läuft als Dienst auf Port 7788, ohne nginx; bauen mit `deploy/deb-build.sh`

## 1.10 – 2026-12-22
- Config → Export / Import: komplette Konfiguration (Rechner mit Zugangsdaten, Links, Favoriten, Alias, Proxmox, rclone, Drop Save, Notizen, Install-Skripte, Wörterbuch, App-Schlüssel, Ansicht des Browsers) in einer mit Passwort verschlüsselten Datei sichern und auf einem anderen SSH File Copy einlesen. Beim Import wählbar, was übernommen wird; vorher wird der alte Stand gesichert, ein vorhandener Login bleibt erhalten

## 1.9 – 2026-12-22
- Terminal: Farbeinstellungen (Palettensymbol in der Terminal-Leiste) mit den Farbschemata aus WebTerm; Hintergrund, Text, Cursor, Markierung und alle 16 ANSI-Farben auch einzeln wählbar
- Terminal-Reiter zeigen nur noch Rechner und IP
- Editor und Notizen auf Wunsch als eigene, verschiebbare Fenster (Config → Allgemein), Lage und Größe werden gemerkt
- Editor: „Datei öffnen“ hellblau, „Zuletzt geöffnet“ hellgrün, „Speichern“ hellrot
- Belegung zeigt zusätzlich Gesamtgröße, belegten und freien Platz des Dateisystems und den Anteil des Ordners
- Install: RUN fragt nach und führt das Skript im Terminal mit dem Fokus aus; ohne offenes Terminal im Hintergrund über die Verbindung des Datei-Explorers, Ausgabe über die Auftragsliste
- Neuer Knopf NET: Geräte im Netzwerk mit Name (DNS), MAC-Adresse, Hersteller und offenen Ports, dazu Netzwerkkarten, Gateway und DNS-Server

## 1.8 – 2026-12-21
- Rechtschreibprüfung in Editor und Notizen: ABC-Knopf in der Leiste schaltet sie ein/aus, rote Wellenlinie, Rechtsklick = Vorschläge / ins Wörterbuch / ignorieren. Geprüft wird auf dem Server mit hunspell oder aspell, Sprache in Config → Allgemein (oder „Browser“)
- Editor: Dateiname und Werkzeuge in einer gemeinsamen Leiste; bei .html-Dateien Vorschau rechts, die beim Tippen mitläuft (Bilder/CSS neben der Datei werden geladen)
- Editor und Notizen minimieren (Knopf oder Alt+M); minimierte Fenster stehen links oben über den Rechnern
- Belegung (Knopf rechts neben „Suchen“): Ordnergrößen im aktuellen Verzeichnis als Liste und Ringdiagramm wie Baobab, hinein-/hinausklicken
- Knopf rechts neben der Pfadzeile maximiert den Datei-Explorer (alles andere wird ausgeblendet)
- Linke Spalte: oben 2/3 Rechner, unten 1/3 Links
- Docker-Image und install.sh bringen hunspell mit deutschem und englischem Wörterbuch mit

## 1.7 – 2026-12-19
- Kopieren/Verschieben im Hintergrund: Haken im Dialog bzw. Knopf „Im Hintergrund“ im Auftragsfenster; Fortschritt in der Statusleiste. Laufende Aufträge werden auch nach QUIT oder Schließen des Browsers zu Ende geführt
- Proxmox-Leiste: bei ausgeschalteten Maschinen zusätzlich „Backup erstellen“ (vzdump, Speicherauswahl); während des Backups ist die Maschine blau, danach Meldung
- Werkzeugleiste: farbige Symbole für Editor (hellgrün), Notizen (hellgelb), Info (hellblau), Install (hellrot)
- Text-Editor ohne Datei öffnen, Ort und Name werden beim ersten Speichern gewählt
- Info: Systeminfo des Rechners (CPU, RAM, Festplatten/Belegung, Linux-Version, Netzwerk, Benutzer, Dienste, Docker, Ports)
- Install: fünf Bash-Skripte mit RUN-Knopf, automatisch (verschlüsselt) gespeichert, Ausgabe im Terminal
- Editor und Notizen reichen bis zur Proxmox-Leiste (über Favoriten- und rclone-Leiste)
- AppImage (x86_64 und aarch64 für Raspberry Pi/GT-King, 64 Bit): eine Datei, ohne Installation; QUIT beendet dort auch das Programm. Bauen mit deploy/appimage-build.sh
- Tastenkürzel Alt+E (Editor) und Alt+N (Notizen), auch im Terminal

## 1.6 – 2026-12-16
- TextClipboard (Werkzeugleiste unter „Hilfe“): kleines Fenster mit Textfeld; beim Schließen wird der Text zur Zwischenablage des laufenden Linux-Desktops auf dem Rechner der aktuellen SSH-Verbindung (X11 per xclip/xsel, Wayland per wl-copy; dort mit Strg+V einfügbar) und des Browsers; „Ins Terminal“ fügt den Text ohne Desktop direkt in die SSH-Sitzung ein; Einfügen-Knopf/Rechtsklick im Terminal nutzt den Text auch über http
- Taschenrechner „Calc“: Ganzzahlen beliebiger Größe, DEC/HEX/BIN/OCT, AND/OR/XOR/NOT/Schieben/MOD/Potenz, ASC (Zeichen → Codes) und CHR (Codes → Zeichen), Ergebnis in allen Basen; Kommazahlen (DEC), sin/cos/tan (DEG/RAD), log, ln, √, x², π, Prozent wie am Tischrechner, Grad-Eingabe 12°30'15" und Anzeige Grad° Min′ Sek″
- TransCode: Original-Text, Passwort, verschlüsselter Text; AES-256-GCM, ChaCha20-Poly1305, AES-256-CBC (openssl-kompatibel), OpenPGP (gpg), Fernet, XOR, Base64/Base32/Hex/URL/ROT13
- Die drei Fenster sind klein, verschiebbar, in der Größe änderbar und nicht modal (mehrere gleichzeitig möglich)
- SSH-Terminal schließt ohne Rückfrage
- Gelber/blauer Farbbalken links an Favoriten- und rclone-Leiste entfernt
- Docker-Image enthält gpg und gpg-agent (für TransCode/OpenPGP)

## 1.5 – 2026-12-11
- Neues Layout: Terminal links neben Werkzeugleiste und Datei-Explorer, Breite am Trenner ziehbar (Doppelklick = Hälfte, je Browser gemerkt)
- Terminal-Werkzeuge (Schriftgröße, Kopieren/Einfügen, Explorer aus/ein, Vollbild, Minimieren) in der Kopfleiste; minimiert laufen die Sitzungen weiter (blauer Punkt beim Rechner holt sie mit Inhalt zurück)
- Editor und Notizen öffnen sich im Bereich des Datei-Explorers, das Terminal bleibt nutzbar
- „Schrift − 15 +“ wirkt als Seiten-Zoom auf die ganze Oberfläche (auch Terminal, Editor, Notizen), je Browser/Gerät gespeichert (TV/PC)
- Werkzeugleiste schmaler, Standard nur Symbole
- Explorer: Knopf „Neu laden“ neben dem Haus, Navigationsknöpfe enger; Spalten Größe/Typ/Geändert in der Breite ziehbar (Doppelklick = Standard); Berechtigungen nicht mehr als Spalte (Tooltip am Namen, Ändern über „Rechte“); in schmalen Fenstern werden Typ/Datum automatisch ausgeblendet
- Statusleiste ganz unten über die volle Breite, kleine Schrift: letzte Meldung mit Uhrzeit, laufende Aufträge (Kopieren, Packen, Hochladen …) mit Fortschritt, Speicherplatz, Auswahl

## 1.4 – 2026-12-05
- Favoritenleiste unter der rclone-Leiste: Rechtsklick auf einen Ordner (oder freie Stelle) → „Als Favorit hinzufügen …“ mit eigenem Namen; Klick öffnet den Ordner (auch auf anderem Rechner), Rechtsklick-Menü, Dateien darauf ziehen = kopieren. Config → Favoriten: umbenennen, Rechner/Ordner ändern, kopieren, löschen, sortieren
- Name oben links neben der Uhr in Config → Allgemein frei wählbar, 10 % größer, gelb (dunkel) / schwarz (hell)
- Dateiliste: neue Spalte „Typ“; Größe/Berechtigungen (−10 %)/Typ/Geändert nur so breit wie die Überschrift
- Rechnerfeld oben im Fenster zeigt zusätzlich die letzte Zahl der IP-Adresse
- Vollbild-Knopf für Editor, Notizen und Terminal
- Drop Save: im Archivfenster „Neuer Ordner …“ (F7) und „Verschieben nach …“ (F6), Einträge auch per Ziehen auf Ordner/Pfad verschieben
- Editor: Python-/Shell-Skripte mit F5 starten (Ausgabe und Eingabe unten im Editor), Umschalt+F5 bricht ab; Strg+O Datei öffnen mit Dateiauswahl; zuletzt geöffnete Dateien; Speichern unter (Strg+Umschalt+S); Drucken (Strg+P)
- Config → Alias: Alias, die beim Öffnen jedes SSH-Terminals nur für diese Sitzung gesetzt werden (bash)
- rclone: Config → rclone (Rechner mit rclone wählen, „rclone suchen“, Ordner der Konfiguration /root oder /home/user). Eigene, bläulich abgesetzte Leiste unter der Proxmox-Leiste mit allen Verbindungen aus der rclone.conf samt freiem Speicher. Klick öffnet den Speicher im aktiven Fenster (Liste, Ordner anlegen, Umbenennen, Löschen, Hoch-/Herunterladen, Editor, Vorschau, Suche). Kopieren/Verschieben von allen Rechnern dorthin (Zielauswahl „rclone-Speicher“ oder Ziehen auf einen Knopf); zwischen rclone-Speichern und dem rclone-Rechner kopiert rclone selbst mit Fortschritt
- Kopieren/Verschieben: Ordnerauswahl mit Haken „Versteckte Ordner anzeigen“ (wird gemerkt)
- Terminal: Solange ein Terminal ausgeblendet ist, wird der Punkt des Rechners blau; Klick darauf holt genau dieses Terminal zurück

## 1.2 – 2026-12-01
- Drop Save: grünes Feld oben links (links neben „PVE“). Darauf gezogene Dateien/Ordner (aus einem Fenster oder vom eigenen PC) werden im Hintergrund in EIN festes 7z-Archiv aufgenommen (AES-256, Dateinamen verschlüsselt). Einstellungen: Config → Drop Save (Rechner, Archivpfad, Passwort)
- Dateiliste: Jahr zweistellig (01.12.26 14:05)
- Werkzeugleiste senkrecht links (150 px, nach neues-design.png), in Config → Allgemein wählbar: mit Text / nur Symbole, eine / zwei Spalten
- Drop Save: Linksklick öffnet nach Passworteingabe den Archivinhalt – Einträge löschen (Entf) und umbenennen (F2, auch Ordner)
- Drop-Save-Fenster: „Schließen“ ging nach Löschen/Umbenennen nicht mehr – behoben
- Auftragsfenster unten rechts schließt sich 5 s nach Ende aller Aufträge (Maus darüber = bleibt offen); neue Aufträge zeigen es wieder

## 1.1 – 2026-11-29
- Statusleiste: belegter und freier Speicherplatz der aktuellen Verbindung in MB (df), Schrift 15 % größer, gelb (dunkel) / schwarz (hell)
- Roter QUIT-Knopf (Größe wie die übrigen Knöpfe): schließt Terminals und SSH-Verbindungen, meldet ab
- Notizen: Schriftgröße und Farben je Notiz (Vorgabe schwarz auf gelb), optional mit eigenem Passwort verschlüsselt (PBKDF2 + Fernet)
- Terminal-Farben wie xfce4-terminal (weiß auf schwarz, klassische 16-Farben-Palette; hell: schwarz auf weiß)
- Editor: Kopfbereich 30 % niedriger, Notiz-Knopf
- Dateiliste: Spalte „Geändert“ mit Uhrzeit (HH:MM)
- Start immer im Ein-Fenster-Modus; Dialoge (z. B. Passwort für Notizen) liegen jetzt über Notizen/Editor/Terminal

## 1.0 – 2026-11-29
- Zwei-Fenster-Dateimanager über SSH/SFTP, Kopieren/Verschieben zwischen Rechnern, Aufträge mit Fortschritt
- Editor, SSH-Terminal (xterm.js), rekursive Suche, Rechte, Liste/Kacheln
- Linke Spalte geteilt (Rechner / Links), grüner Punkt öffnet Terminal, Erreichbarkeitsprüfung
- Proxmox VE: VMs/LXC starten/herunterfahren, CPU-Last
- Archive anzeigen/entpacken/packen (zip, tar.*, 7z, rar, iso)
- Diaschau (5/10/20/30 s, A–Z / neueste zuerst / zufällig)
- Drag & Drop vom Desktop mit Überschreiben-Nachfrage
- Ersteinrichtung mit/ohne Login, verschlüsselte Zugangsdaten
- Deutsch/Englisch, helles/dunkles/automatisches Design, eingebaute Hilfe
- Lizenz: GPL-3.0-or-later
