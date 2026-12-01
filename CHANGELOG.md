# Änderungen / Changelog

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
