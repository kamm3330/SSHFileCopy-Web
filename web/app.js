/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Web-Dateimanager für mehrere Linux-PCs über SSH/SFTP
 * Copyright (C) 2026 kamm3330 and contributors
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of
 * the GNU General Public License as published by the Free Software Foundation, either version 3
 * of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY.
 * See the file LICENSE or <https://www.gnu.org/licenses/>.
 *
 * web/app.js – die komplette Oberfläche (reines JavaScript, kein Framework, kein Build-Schritt).
 *
 * Aufbau (Abschnitte sind mit „// ----- Titel“ markiert):
 *   Symbole · Hilfen (api(), toast(), LS = localStorage) · Design (Hell/Dunkel) · Zustand S
 *   class Pane          ein Datei-Fenster (Liste, Navigation, Auswahl, Drag & Drop)
 *   Aufbau              Seitenleiste, Links, Werkzeugleiste (TOOLS), updateUI()
 *   Dialoge / Aktionen  modal(), Kopieren/Verschieben, Löschen, Umbenennen, Rechte, Zwischenablage
 *   Editor              openEditor()
 *   Drag & Drop / Hochladen / Aufträge / Kontextmenü / Tastatur
 *   Konfiguration       configDialog() mit Tabs Rechner, Links, Proxmox, Sicherheit, Allgemein, Export / Import, Hilfe
 *   Ersteinrichtung     setupDialog()
 *   Proxmox-Leiste      pvePoll(), renderPve(), pveAction()
 *   Drop Save           dsLoad(), dsRender(), dsSend(), dsUpload() – Config-Tab drawDs()
 *   Hilfe · Diaschau · Archive · Anmeldung · Terminal (xterm.js) · Start (init)
 *
 * Texte: immer über t('Deutscher Text') ausgeben – die englische Fassung steht in i18n.js.
 * Farben: nur in style.css; das helle Design wird mit tools/make_light_theme.py erzeugt.
 * Server-API: siehe server/sshfilecopy.py; ändernde Anfragen brauchen die Kopfzeile X-SFC: 1 (macht api()).
 */
'use strict';

// ------------------------------------------------------------------ Symbole
const P = {
  back: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  fwd: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  up: 'M7.41 15.41 12 10.83l4.59 4.58L18 14l-6-6-6 6z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  grid: 'M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z',
  list: 'M3 4h18v3H3zm0 6.5h18v3H3zM3 17h18v3H3z',
  refresh: 'M17.65 6.35A7.958 7.958 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
  copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
  move: 'M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6 12v-3h-4v-4h4V8l5 5-5 5z',
  del: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  rename: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  newfolder: 'M20 6h-8l-2-2H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-1 8h-3v3h-2v-3h-3v-2h3V9h2v3h3v2z',
  newfile: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 14h-3v3h-2v-3H8v-2h3v-3h2v3h3v2zm-3-7V3.5L18.5 9H13z',
  triup: 'M12 6l8 12H4z',
  tridown: 'M12 18L4 6h16z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  folder: 'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
  file: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z',
  dual: 'M3 4h8v16H3zm10 0h8v16h-8z',
  eye: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  paste: 'M19 2h-4.18C14.4.84 13.3 0 12 0S9.6.84 9.18 2H5c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm7 18H5V4h2v3h10V4h2v16z',
  cut: 'M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm0 12a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm6-7.5a.5.5 0 1 1 0-1 .5.5 0 0 1 0 1zM19 3l-6 6 2 2 7-7V3z',
  open: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  minus: 'M19 13H5v-2h14v2z',
  save: 'M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z',
  undo: 'M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z',
  redo: 'M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16a8.002 8.002 0 0 1 7.6-5.5c1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z',
  selall: 'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
  more: 'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  vmore: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  ext: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
  line: 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',
  term: 'M20 4H4c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8h16v10zm-2-1h-6v-2h6v2zM7.5 17l-1.41-1.41L8.67 13l-2.59-2.59L7.5 9l4 4-4 4z',
  swap: 'M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z',
  pack: 'M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM12 17.5 6.5 12H10v-2h4v2h3.5L12 17.5zM5.12 5l.81-1h12l.94 1H5.12z',
  unpack: 'M20.55 5.22l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.15.55L3.46 5.22C3.17 5.57 3 6.01 3 6.5V19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.49-.17-.93-.45-1.28zM12 9.5l5.5 5.5H14v2h-4v-2H6.5L12 9.5zM5.12 5l.82-1h12l.93 1H5.12z',
  slides: 'M10 8v8l5-4-5-4zm9-5H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14z',
  help: 'M11 18h2v-2h-2v2zm1-16C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-14c-2.21 0-4 1.79-4 4h2c0-1.1.9-2 2-2s2 .9 2 2c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5 0-2.21-1.79-4-4-4z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
  fullscreen: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
  note: 'M19 3H4.99C3.89 3 3 3.9 3 5l.01 14c0 1.1.89 2 1.99 2h10l6-6V5c0-1.1-.9-2-2-2zM7 8h10v2H7V8zm5 6H7v-2h5v2zm2 5.5V14h5.5L14 19.5z',
  edit: 'M14.06 9.02l.92.92L5.92 19H5v-.92l9.06-9.06M17.66 3a1 1 0 0 0-.7.29l-1.83 1.83 3.75 3.75 1.83-1.83a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-.71-.29zm-3.6 3.19L3 17.25V21h3.75L17.81 9.94l-3.75-3.75z',
  info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
  install: 'M20 17H4V5h9V3H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4v2h8v-2h4a2 2 0 0 0 2-2v-3h-2v3zm-3-3 5-5-1.41-1.41L18 10.17V3h-2v7.17l-2.59-2.58L12 9l5 5z',
  star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  stop: 'M6 6h12v12H6z',
  history: 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
  print: 'M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z',
  fsexit: 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z',
  saveas: 'M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.5v-2H5V5h11.17L19 7.83V12h2V7l-4-4zm-5 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 6h9v4H6V6zm10.5 9.5V14h1.5v1.5h1.5V17H18v1.5h-1.5V17H15v-1.5h1.5z',
  clipboard: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm2 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z',
  calc: 'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5.97 4.06L14.09 6l1.41 1.41L16.91 6l1.06 1.06-1.41 1.41 1.41 1.41-1.06 1.06-1.41-1.4-1.41 1.41-1.06-1.06 1.41-1.41-1.41-1.42zm-6.78.66h5v1.5h-5v-1.5zM11.5 16h-2v2H8v-2H6v-1.5h2v-2h1.5v2h2V16zm6.5 1.25h-5v-1.5h5v1.5zm0-2.5h-5v-1.5h5v1.5z',
  key: 'M12.65 10C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z',
  // Fensterknöpfe (überall gleich, rechts): Minimieren, Maximieren, Wiederherstellen – Schließen = close
  minimize: 'M5 11h14v2H5z',
  winmax: 'M5 5v14h14V5H5zm2 2h10v10H7V7z',
  winrest: 'M8 4v4H4v12h12v-4h4V4H8zm2 2h8v8h-2V8h-6V6zM6 10h8v8H6v-8z',
  screen: 'M20 3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h6v2H7v1.6h10V20h-3v-2h6c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 13H4V5h16v11zM12.5 6.5l4.5 4-4.5 4V12H7V9h5.5z',
  keyboard: 'M20 5H4c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z',
  desktop: 'M21 3H3c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 13H3V5h18v11z',
  spell: 'M12.45 16h2.09L9.43 3H7.57L2.46 16h2.09l1.12-3h5.64l1.14 3zm-6.02-5L8.5 5.48 10.57 11H6.43zm15.16.59-8.09 8.09L9.83 16l-1.41 1.41 5.09 5.09L23 13l-1.41-1.41z',
  pie: 'M11 2v20c-5.07-.5-9-4.79-9-10s3.93-9.5 9-10zm2.03 0v8.99H22c-.47-4.74-4.24-8.52-8.97-8.99zm0 11.01V22c4.74-.47 8.5-4.25 8.97-8.99h-8.97z',
  net: 'M10 2h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-1v3h6v5h1a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h1v-3H7v3h1a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h1v-5h6V8h-1a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z',
  palette: 'M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
  camera: 'M9 3 7.2 5H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2h-3.2L15 3H9zm3 14.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  docker: 'M3 10h3v3H3zM7 10h3v3H7zM11 10h3v3h-3zM7 6h3v3H7zM11 6h3v3h-3zM11 2h3v3h-3zM15 10h3v3h-3zM1 14h17.5c1.6 0 3-.6 4.500-2-.2 5-4 9-11 9-6.500 0-10.500-2-11-7z',
  word: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM13 9V3.500L18.500 9H13zM6.800 11h1.700l1.100 5 1.500-5h1.800l1.500 5 1.100-5h1.700l-1.900 8h-1.800L12 14.200 10.500 19H8.700z',
  haos: 'M12 3 2 12h3v8h14v-8h3L12 3zm-1 6.500h2v8h-2zM7.500 13h2v4.500h-2zM14.500 13h2v4.500h-2z',
  alignL: 'M15 15H3v2h12v-2zm0-8H3v2h12V7zM3 13h18v-2H3v2zm0 8h18v-2H3v2zM3 3v2h18V3H3z',
  alignC: 'M7 15v2h10v-2H7zm-4 6h18v-2H3v2zm0-8h18v-2H3v2zm4-6v2h10V7H7zM3 3v2h18V3H3z',
  alignR: 'M3 21h18v-2H3v2zm6-4h12v-2H9v2zm-6-4h18v-2H3v2zm6-4h12V7H9v2zM3 3v2h18V3H3z',
  alignJ: 'M3 21h18v-2H3v2zm0-4h18v-2H3v2zm0-4h18v-2H3v2zm0-4h18V7H3v2zm0-6v2h18V3H3z',
  ul: 'M4 10.500c-.83 0-1.500.67-1.500 1.500s.67 1.500 1.500 1.500 1.500-.67 1.500-1.500-.67-1.500-1.500-1.500zm0-6c-.83 0-1.500.67-1.500 1.500S3.170 7.500 4 7.500 5.500 6.830 5.500 6 4.830 4.500 4 4.500zm0 12c-.83 0-1.500.68-1.500 1.500s.68 1.500 1.500 1.500 1.500-.68 1.500-1.500-.67-1.500-1.500-1.500zM7 19h14v-2H7v2zm0-6h14v-2H7v2zm0-8v2h14V5H7z',
  ol: 'M2 17h2v.5H3v1h1v.5H2v1h3v-4H2v1zm1-9h1V4H2v1h1v3zm-1 3h1.800L2 13.100v.9h3v-1H3.200L5 10.900V10H2v1zm5-6v2h14V5H7zm0 14h14v-2H7v2zm0-6h14v-2H7v2z',
  image: 'M21 19V5c0-1.100-.9-2-2-2H5c-1.100 0-2 .9-2 2v14c0 1.100.9 2 2 2h14c1.100 0 2-.9 2-2zM8.500 13.500l2.500 3.010L14.500 12l4.500 6H5l3.500-4.500z',
  pagebreak: 'M5 2h14v7H5zM3 11h4v2H3zm7 0h4v2h-4zm7 0h4v2h-4zM5 15h14v7H5z',
  table: 'M3 3h18v18H3V3zm2 6v4h6V9H5zm8 0v4h6V9h-6zm-8 6v4h6v-4H5zm8 0v4h6v-4h-6z',
  omega: 'M12 4a7.500 7.500 0 0 0-4.200 13.700V18H4v2.500h6.500v-4.300A5 5 0 1 1 13.500 16.200v4.300H20V18h-3.800v-.3A7.500 7.500 0 0 0 12 4z',
  clearfmt: 'M3.270 5 2 6.270l6.970 6.970L6.500 19h3l1.570-3.660L16.730 21 18 19.730 3.550 5.270 3.270 5zM6 5v.18L8.820 8h2.400l-.72 1.680 2.100 2.100L14.210 8H20V5H6z',
  frame: 'M3 3h18v18H3zm1.200 1.200v15.600h15.600V4.200z',
  power: 'M13 3h-2v10h2V3zm4.83 2.17-1.42 1.42A6.92 6.92 0 0 1 19 12c0 3.87-3.13 7-7 7A6.995 6.995 0 0 1 7.58 6.58L6.17 5.17A8.932 8.932 0 0 0 3 12a9 9 0 0 0 18 0c0-2.74-1.23-5.18-3.17-6.83z',
};
const svg = (name) => `<svg viewBox="0 0 24 24"><path d="${P[name]}"/></svg>`;

// ------------------------------------------------------------------ Hilfen
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const join = (dir, name) => (dir.endsWith('/') ? dir : dir + '/') + name;
const dirname = (p) => { const i = p.replace(/\/+$/, '').lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
const basename = (p) => p.replace(/\/+$/, '').split('/').pop() || '/';
const LS = {
  get(k, d) { try { const v = localStorage.getItem('sfc.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('sfc.' + k, JSON.stringify(v)); },
};

// ------------------------------------------------------------------ Design (Hell / Dunkel / Automatisch)
// Die Farben stehen in style.css (dunkel). theme-light.css enthält die hellen Gegenstücke
// und greift, sobald <html data-theme="light"> gesetzt ist. Die Einstellung liegt in
// config.json (für alle Browser gleich) und zusätzlich in localStorage, damit index.html
// sie schon vor dem ersten Zeichnen setzen kann (kein Aufblitzen des falschen Designs).
const THEME = { pref: LS.get('theme', 'dark') };
const mqLight = window.matchMedia('(prefers-color-scheme: light)');
// Tatsächliches Design ("dark"/"light"); bei "auto" entscheidet das Betriebssystem.
function themeResolved() { return THEME.pref === 'auto' ? (mqLight.matches ? 'light' : 'dark') : THEME.pref; }
// Design setzen (und merken); passt auch offene Terminals an.
function applyTheme(pref) {
  if (pref) { THEME.pref = pref; LS.set('theme', pref); }
  document.documentElement.dataset.theme = themeResolved();
  DX.applyStyle();                        // ein gewählter Farbstil hat Vorrang
  // Offene Terminals mitnehmen (TERM existiert erst nach dem Laden des Skripts)
  if (window.TERM_READY) termApplyColors();
}
mqLight.addEventListener('change', () => { if (THEME.pref === 'auto') applyTheme(); });

// Bytes lesbar formatieren (KB, MB, GB …) im Zahlenformat der Sprache.
function fmtSize(n) {
  if (n == null) return '';
  if (n < 1024) return n + ' Bytes';
  const u = ['KB', 'MB', 'GB', 'TB'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return n.toLocaleString(LOC, { maximumFractionDigits: n < 10 ? 1 : 0 }) + ' ' + u[i];
}
// Unix-Zeit → kurzes Datum mit Uhrzeit, Jahr zweistellig (z. B. 28.11.26 14:05).
function fmtDate(t) {
  if (!t) return '';
  const d = new Date(t * 1000);
  return d.toLocaleDateString(LOC, { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + d.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' });
}
// Unix-Zeit → Datum und Uhrzeit.
function fmtDateLong(t) {
  return t ? new Date(t * 1000).toLocaleString(LOC) : '';
}

// Aufruf der Server-API. Mit {json: …} wird ein POST mit JSON-Rumpf gesendet.
// Wirft bei HTTP-Fehlern einen Error mit der Meldung des Servers (e.status = HTTP-Status);
// 401 mit login:true öffnet die Anmeldung.
async function api(path, opts = {}) {
  const o = { headers: { 'X-SFC': '1' }, ...opts };
  if (o.json !== undefined) {
    o.method = o.method || 'POST';
    o.headers['Content-Type'] = 'application/json';
    o.body = JSON.stringify(o.json);
    delete o.json;
  }
  const r = await fetch('api/' + path, o);
  let data = null;
  try { data = await r.json(); } catch { /* leer */ }
  if (!r.ok) {
    if (r.status === 401 && data && data.login) { showLogin(); }
    const e = new Error((data && data.error) || t('Fehler {n}', { n: r.status }));
    e.status = r.status;
    throw e;
  }
  return data;
}
const qs = (o) => new URLSearchParams(o).toString();

// Kurze Meldung unten in der Mitte (kind: "", "ok" oder "err").
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 6000 : 3000);
  statusFlash(msg, kind);
}
// Statusleiste links: Grundtext (Rechner: Pfad) – Meldungen erscheinen dort kurz mit Uhrzeit.
const STATUS = { base: '', until: 0, timer: 0 };
function status(msg) {
  STATUS.base = msg || '';
  if (Date.now() >= STATUS.until) { const el = $('#status'); el.className = ''; el.textContent = STATUS.base; el.title = STATUS.base; }
}
function statusFlash(msg, kind = '', ms = kind === 'err' ? 12000 : 8000) {
  const el = $('#status');
  if (!el || !msg) return;
  const tm = new Date().toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  el.textContent = `${tm}  ${msg}`;
  el.title = el.textContent;
  el.className = kind ? 'flash-' + kind : '';
  STATUS.until = Date.now() + ms;
  clearTimeout(STATUS.timer);
  STATUS.timer = setTimeout(() => { STATUS.until = 0; status(STATUS.base); }, ms);
}

// ------------------------------------------------------------------ Uhr
function tickClock() {
  const d = new Date();
  const c = $('#clockTime');
  c.textContent = d.toLocaleTimeString(LOC);
  c.title = d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
setInterval(tickClock, 1000);
tickClock();

// Eigener Name oben links neben der Uhr (Config → Allgemein, für alle Browser gespeichert).
const BRAND_DEF = 'SSH File Copy';
function applyBrand(name) {
  const n = (name || '').trim() || BRAND_DEF;
  $('#brandName').textContent = n;
  $('#brandName').title = n + ' – ' + t('in neuem Tab öffnen');
  $('#brandName').href = location.href.split('#')[0];
  document.title = n;
}

// Vollbild für Editor, Notizen und Terminal: Fenster füllt den ganzen Bildschirm
// (Browser-Vollbild über die ganze Seite, damit Dialoge darüber sichtbar bleiben).
function fsToggle(win, btn, on) {
  on = on ?? !win.classList.contains('fs-on');
  win.classList.toggle('fs-on', on);
  if (on && !S.desk && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  if (!on && !S.desk && document.fullscreenElement && !document.querySelector('.fs-on')) document.exitFullscreen?.().catch(() => {});
  fsButtons();
  if (win.classList.contains('tm-bg')) setTimeout(termFit, 60);
  win.dispatchEvent(new Event('fschange'));
}
// Die drei Fensterknöpfe rechts oben: Minimieren, Maximieren, Schließen – für alle Fenster gleich.
const winBtns = () => `<span class="wbs"><button class="wb" data-a="min" title="${t('Minimieren (Alt+M)')}">${svg('minimize')}</button><button class="wb" data-a="fs" data-fs title="${t('Maximieren (Vollbild)')}">${svg('winmax')}</button><button class="wb wb-x" data-a="close" title="${t('Schließen')}">${svg('close')}</button></span>`;
function fsButtons() {
  document.querySelectorAll('[data-fs]').forEach((b) => {
    const on = !!b.closest('.fs-on');
    b.innerHTML = svg(on ? 'winrest' : 'winmax');
    b.title = on ? t('Vollbild beenden') : t('Maximieren (Vollbild)');
  });
}
document.addEventListener('fullscreenchange', () => {
  // Browser-Vollbild mit Esc/F11 verlassen → auch die Fenster wieder normal
  if (!document.fullscreenElement && !S.desk) {
    document.querySelectorAll('.fs-on').forEach((w) => { w.classList.remove('fs-on'); w.dispatchEvent(new Event('fschange')); });
    fsButtons();
    setTimeout(termFit, 60);
  }
});

// ------------------------------------------------------------------ Zustand
const S = {
  hosts: [],
  hostState: {},           // id -> 'on' | 'err'
  reach: {},               // id -> true (erreichbar) | false (aus)
  dual: false,   // Start immer im Ein-Fenster-Modus
  desk: false,   // virtueller Desktop aktiv (desktop.js)
  active: 0,
  panes: [],
  clip: null,              // {op:'copy'|'move', host, paths}
  fontSize: LS.get('fs', 15),
  links: [],
  jobsHidden: undefined,   // Auftragsfenster: undefined = noch nicht entschieden
  jobsHiddenIds: new Set(),
};
// Seiten-Zoom: „Schrift − 15 +“ skaliert die ganze Oberfläche (CSS-Variable --z, 15 = 100 %).
// Gemerkt in localStorage, also je Browser/Gerät eigen (TV groß, PC normal).
// Terminal, Editor und Notizen haben zusätzlich ihre eigene Größe; der Zoom wird darauf multipliziert.
const ZF = () => S.fontSize / 15;
function applyFont() {
  S.fontSize = Math.max(9, Math.min(32, S.fontSize));
  const before = +document.documentElement.style.getPropertyValue('--z') || 1;
  document.documentElement.style.setProperty('--z', String(ZF()));
  LS.set('fs', S.fontSize);
  const v = $('#fszVal');
  if (v) v.textContent = S.fontSize;
  if (S.desk) DT.scaled(ZF() / before);
  window.dispatchEvent(new Event('sfc-zoom'));
}
applyFont();
// Spaltenbreiten (Größe, Typ, Datum) – per Ziehen an der Überschrift, je Browser gemerkt (in px bei 100 %).
const COLW = LS.get('colW', {});
function applyColW() {
  for (const k of ['size', 'type', 'date']) {
    if (COLW[k]) document.documentElement.style.setProperty('--cw-' + k, `calc(${COLW[k]} * var(--u))`);
    else document.documentElement.style.removeProperty('--cw-' + k);
  }
}
applyColW();
// Griff links an einer Spaltenüberschrift: nach links ziehen = Spalte breiter.
function colGrip(g) {
  const k = g.dataset.c;
  g.onclick = (ev) => ev.stopPropagation();
  g.ondblclick = (ev) => { ev.stopPropagation(); delete COLW[k]; LS.set('colW', COLW); applyColW(); };
  g.onpointerdown = (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    const cell = g.parentElement;
    const w0 = cell.getBoundingClientRect().width / ZF(), x0 = ev.clientX;
    g.classList.add('drag'); document.body.classList.add('col-drag');
    S.colDragged = true;
    const move = (e) => {
      COLW[k] = Math.round(Math.max(28, Math.min(600, w0 - (e.clientX - x0) / ZF())));
      applyColW();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.classList.remove('col-drag');
      document.querySelectorAll('.cgrip.drag').forEach((x) => x.classList.remove('drag'));
      LS.set('colW', COLW);
      setTimeout(() => { S.colDragged = false; }, 50);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
}
const isRc = (id) => typeof id === 'string' && id.startsWith('rc:');
const hostById = (id) => S.hosts.find((h) => h.id === id) || (isRc(id) ? (S.rcHosts || []).find((h) => h.id === id) : undefined);

// ------------------------------------------------------------------ Datei-Fenster
class Pane {
  // Fenster anlegen; Rechner, Pfad, Sortierung und Ansicht kommen aus localStorage.
  constructor(idx) {
    this.idx = idx;
    const saved = LS.get('pane' + idx, {});
    this.host = saved.host || null;
    this.path = saved.path || '';
    this.entries = [];
    this.sel = new Set();
    this.anchor = null;
    this.focus = null;
    this.hist = [];
    this.hpos = -1;
    this.sort = saved.sort || { key: 'name', dir: 1 };
    this.view = saved.view || 'list';
    this.hidden = saved.hidden ?? false;
    this.filter = '';
    this.search = null;      // {q, results}
    this.loading = false;
    this.build();
  }

  // Zustand des Fensters in localStorage merken.
  persist() {
    LS.set('pane' + this.idx, { host: this.host, path: this.path, sort: this.sort, view: this.view, hidden: this.hidden });
  }

  // DOM des Fensters aufbauen und alle Ereignisse (Navigation, Sortierung, Drag & Drop) verbinden.
  build() {
    const el = this.el = document.createElement('section');
    el.className = 'pane';
    el.innerHTML = `
      <div class="pane-head">
        <div class="pane-host" title="${t('Rechner wechseln: links in der Leiste auswählen')}">–</div>
        <button class="nbtn b-back" title="${t('Zurück (Alt+←)')}">${svg('back')}</button>
        <button class="nbtn b-fwd" title="${t('Vor (Alt+→)')}">${svg('fwd')}</button>
        <button class="nbtn b-up" title="${t('Übergeordneter Ordner (Backspace)')}">${svg('up')}</button>
        <button class="nbtn b-home" title="${t('Persönlicher Ordner')}">${svg('home')}</button>
        <button class="nbtn b-reload" title="${t('Neu laden (Strg+R)')}">${svg('refresh')}</button>
        <input class="pathbox" spellcheck="false" placeholder="/">
        <input class="filterbox" hidden placeholder="${t('Filtern – Enter = rekursiv suchen')}">
        <button class="nbtn b-max" title="${t('Nur den Datei-Explorer zeigen (maximieren)')}">${svg(document.body.classList.contains('ex-max') ? 'winrest' : 'winmax')}</button>
      </div>
      <div class="cols">
        <div data-k="name">${t('Name')}</div><div class="r" data-k="size" data-c="size">${t('Größe')}</div>
        <div class="c" data-k="type" data-c="type">${t('Typ')}</div><div class="r" data-k="mtime" data-c="date">${t('Geändert')}</div>
      </div>
      <div class="list" tabindex="0"></div>`;
    this.list = $('.list', el);
    this.pathbox = $('.pathbox', el);
    this.filterbox = $('.filterbox', el);
    el.addEventListener('mousedown', () => setActive(this.idx));
    $('.b-back', el).onclick = () => this.go(-1);
    $('.b-fwd', el).onclick = () => this.go(1);
    $('.b-up', el).onclick = () => this.up();
    $('.b-home', el).onclick = () => this.host && this.open('~');
    $('.b-max', el).onclick = () => { exMax(); LS.set('exMax', document.body.classList.contains('ex-max')); };
    $('.b-reload', el).onclick = async (ev) => {
      if (!this.host) return;
      const b = ev.currentTarget;
      b.classList.add('spin');
      await this.refresh();
      setTimeout(() => b.classList.remove('spin'), 300);
      diskInfo(this, true);
    };
    $('.pane-host', el).onclick = () => { setActive(this.idx); };
    this.pathbox.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { this.open(this.pathbox.value.trim() || '/'); this.list.focus(); }
      if (e.key === 'Escape') { this.pathbox.value = this.path; this.list.focus(); }
    });
    this.filterbox.addEventListener('input', () => { this.filter = this.filterbox.value; this.search = null; this.render(); });
    this.filterbox.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.doSearch(this.filterbox.value);
      if (e.key === 'Escape') this.toggleFilter(false);
      e.stopPropagation();
    });
    el.querySelectorAll('.cols div').forEach((d) => {
      d.onclick = () => {
        if (S.colDragged) return;
        const k = d.dataset.k;
        this.sort = { key: k, dir: this.sort.key === k ? -this.sort.dir : 1 };
        this.persist();
        this.render();
      };
    });
    this.list.addEventListener('mousedown', (e) => {
      if (e.target === this.list && e.button === 0) { this.sel.clear(); this.paintSel(); updateUI(); }
    });
    this.list.addEventListener('contextmenu', (e) => {
      if (e.target === this.list || e.target.classList.contains('empty')) {
        e.preventDefault(); this.sel.clear(); this.render(); updateUI(); ctxMenu(e, this, null);
      }
    });
    // Drag & Drop (Dateien vom Desktop oder aus dem anderen Fenster)
    this.list.addEventListener('dragover', (e) => {
      if (!this.host) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = e.dataTransfer.types.includes('application/x-sfc') ? (e.shiftKey ? 'move' : 'copy') : 'copy';
      this.list.classList.add('drop');
    });
    this.list.addEventListener('dragleave', (e) => { if (e.target === this.list) this.list.classList.remove('drop'); });
    this.list.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropOverlay(false);
      this.list.classList.remove('drop');
      const row = e.target.closest('.row');
      let targetDir = this.path;
      if (row && row.dataset.key === '..') targetDir = dirname(this.path);
      else if (row) { const en = this.entryByKey(row.dataset.key); if (en && en.dir) targetDir = en.full; }
      handleDrop(e, this, targetDir);
    });
  }

  get visible() {
    let arr;
    if (this.search) arr = this.search.results;
    else {
      arr = this.entries.filter((e) => this.hidden || !e.name.startsWith('.'));
      if (this.filter) { const f = this.filter.toLowerCase(); arr = arr.filter((e) => e.name.toLowerCase().includes(f)); }
    }
    const { key, dir } = this.sort;
    return arr.slice().sort((a, b) => {
      if (a.dir !== b.dir) return a.dir ? -1 : 1;
      let r;
      if (key === 'name') r = a.name.localeCompare(b.name, 'de', { numeric: true, sensitivity: 'base' });
      else if (key === 'perms') r = a.perms.localeCompare(b.perms);
      else if (key === 'type') r = fileType(a).localeCompare(fileType(b), 'de');
      else r = (a[key] || 0) - (b[key] || 0);
      return r * dir || a.name.localeCompare(b.name);
    });
  }
  entryByKey(k) { return (this.search ? this.search.results : this.entries).find((e) => e.full === k); }
  selected() { return this.visible.filter((e) => this.sel.has(e.full)); }

  // Ordner laden und anzeigen. push=false: nicht in den Verlauf; keepSel: Auswahl behalten (Aktualisieren).
  async open(path, { push = true, keepSel = false } = {}) {
    if (!this.host) return;
    const reqId = (this._req = (this._req || 0) + 1);
    this.loading = true;
    if (!keepSel) this.list.innerHTML = `<div class="loading">${t('Lade …')}</div>`;
    try {
      const d = await api('ls?' + qs({ host: this.host, path }));
      if (reqId !== this._req) return;
      S.hostState[this.host] = 'on';
      const changed = d.path !== this.path;
      this.path = d.path;
      this.home = d.home;
      this.entries = d.entries.map((e) => ({ ...e, full: join(d.path, e.name) }));
      this.search = null;
      if (changed) {
        this.filter = ''; this.filterbox.value = '';
        if (!keepSel) { this.sel.clear(); this.focus = null; }
        if (push) { this.hist = this.hist.slice(0, this.hpos + 1); this.hist.push(d.path); this.hpos = this.hist.length - 1; }
      } else {
        const names = new Set(this.entries.map((e) => e.full));
        this.sel.forEach((k) => { if (!names.has(k)) this.sel.delete(k); });
      }
      this.error = null;
      this.persist();
    } catch (e) {
      if (reqId !== this._req) return;
      if (e.status === 502 || e.status === 404 && /Host/.test(e.message)) S.hostState[this.host] = 'err';
      this.error = e.message;
      this.entries = [];
    } finally {
      if (reqId === this._req) { this.loading = false; this.render(); renderSidebar(); updateUI(); }
    }
  }
  refresh() { return this.open(this.path, { push: false, keepSel: true }); }
  up() { if (this.path && this.path !== '/') this.open(dirname(this.path)); }
  // Im Verlauf zurück (-1) oder vor (+1).
  go(delta) {
    const n = this.hpos + delta;
    if (n < 0 || n >= this.hist.length) return;
    this.hpos = n;
    this.open(this.hist[n], { push: false });
  }
  // Anderen Rechner in diesem Fenster öffnen (im Startordner oder `path`).
  setHost(hid, path) {
    this.host = hid;
    this.hist = []; this.hpos = -1; this.path = '';
    this.sel.clear();
    this.open(path || hostById(hid)?.start || '~');
  }

  // Filterfeld ein-/ausblenden.
  toggleFilter(on) {
    const show = on ?? this.filterbox.hidden;
    this.filterbox.hidden = !show;
    if (show) this.filterbox.focus();
    else { this.filter = ''; this.filterbox.value = ''; this.search = null; this.render(); this.list.focus(); }
  }

  // Rekursive Suche auf dem Rechner; Ergebnis ersetzt vorübergehend die Liste.
  async doSearch(q) {
    if (!q.trim() || !this.host) return;
    this.list.innerHTML = `<div class="loading">${t('Suche „{q}“ in {p} …', { q: esc(q), p: esc(this.path) })}</div>`;
    try {
      const d = await api('find?' + qs({ host: this.host, path: this.path, q }));
      this.search = { q, results: d.results.map((r) => ({ ...r, full: r.path, sub: dirname(r.path) })) };
      this.sel.clear();
    } catch (e) { toast(e.message, 'err'); }
    this.render(); updateUI();
  }

  // Liste komplett neu zeichnen (Kopf, Spalten, Zeilen); Auswahl/Scroll bleiben erhalten.
  render() {
    const h = hostById(this.host);
    const oct = h && !h.rc ? ipOctet(h.host) : '';
    $('.pane-host', this.el).innerHTML = esc(h ? (h.rc ? '☁ ' + h.name : h.name) : (isRc(this.host) ? '☁ ' + this.host.slice(3) : t('kein Rechner'))) +
      (oct ? ` <b class="ip" title="${esc(h.host)}">${oct}</b>` : '');
    $('.pane-host', this.el).title = h && !h.rc ? `${h.name} – ${h.user}@${h.host}${h.port && h.port != 22 ? ':' + h.port : ''}` : t('Rechner wechseln: links in der Leiste auswählen');
    $('.pane-host', this.el).classList.toggle('rc', isRc(this.host));
    this.el.classList.toggle('grid', this.view === 'grid');
    this.el.classList.toggle('active', S.active === this.idx);
    if (document.activeElement !== this.pathbox && this.pathbox.value !== this.path) { this.pathbox.value = this.path; this.pathbox.scrollLeft = this.pathbox.scrollWidth; }
    $('.b-back', this.el).disabled = this.hpos <= 0;
    $('.b-fwd', this.el).disabled = this.hpos >= this.hist.length - 1;
    $('.b-up', this.el).disabled = !this.path || this.path === '/';
    this.el.querySelectorAll('.cols > div').forEach((d) => {
      const base = d.textContent.replace(/[▲▼]/g, '').trim();
      d.innerHTML = esc(base) + (this.sort.key === d.dataset.k ? `<span class="sort-ind">${this.sort.dir > 0 ? '▲' : '▼'}</span>` : '') +
        (d.dataset.c ? `<i class="cgrip" data-c="${d.dataset.c}" title="${t('Spaltenbreite ziehen · Doppelklick = Standard')}"></i>` : '');
    });
    this.el.querySelectorAll('.cgrip').forEach(colGrip);

    if (!this.host) {
      this.list.innerHTML = `<div class="empty">${S.hosts.length ? t('Links einen Rechner auswählen.') : t('Noch kein Rechner eingerichtet – unten links auf <b>Config</b> klicken.')}</div>`;
      return;
    }
    if (this.error) { this.list.innerHTML = `<div class="err">${esc(this.error)}</div>`; return; }
    const items = this.visible;
    const parts = [];
    if (this.search) {
      parts.push(`<div class="search-banner">${svg('search').replace('<svg', '<svg width="18" height="18" fill="currentColor"')} ${t('{n} Treffer für „{q}“', { n: items.length, q: esc(this.search.q) })}${items.length >= 1000 ? t(' (gekürzt)') : ''}<button class="btn" data-act="endsearch">${t('Suche beenden')}</button></div>`);
    }
    const cut = S.clip && S.clip.op === 'move' && S.clip.host === this.host ? new Set(S.clip.paths) : null;
    if (!this.search && this.path && this.path !== '/') {
      parts.push(`<div class="row parent" data-key=".." title="${t('Übergeordneter Ordner')}: ${esc(dirname(this.path))}">
        <div class="name"><div class="ficon dir">${DX.fileIcon({ dir: true, name: '..' }) || svg('folder')}</div><span>..</span></div><div></div><div></div><div></div></div>`);
    }
    for (const e of items) {
      const cls = ['row'];
      if (this.sel.has(e.full)) cls.push('sel');
      if (cut && cut.has(e.full)) cls.push('cut');
      const icCls = e.dir ? 'dir' : 'file ' + extClass(e.name, e.perms);
      if (!e.dir && isArchive(e.name)) cls.push('is-arch');
      if (e.dir) cls.push('is-dir');
      parts.push(`<div class="${cls.join(' ')}" data-key="${esc(e.full)}">
        <div class="name"><div class="ficon ${icCls}${e.type === 'link' ? ' link' : ''}">${DX.fileIcon(e) || svg(e.dir ? 'folder' : 'file')}</div>
          <span class="${e.name.startsWith('.') ? 'hidden-file ' : ''}${e.dir ? '' : icCls.slice(5)}" title="${esc(e.full)}${e.link ? ' → ' + esc(e.link) : ''}${e.perms ? '\n' + esc(e.perms) : ''}">${esc(e.name)}</span>
          ${e.sub ? `<span class="sub">${esc(e.sub)}</span>` : e.link ? `<span class="lt">→ ${esc(e.link)}</span>` : ''}</div>
        <div class="size r">${e.dir ? '' : fmtSize(e.size)}</div>
        <div class="type c" title="${esc(fileTypeLong(e))}">${esc(fileType(e))}</div>
        <div class="date" title="${esc(fmtDateLong(e.mtime))}">${fmtDate(e.mtime)}</div>
      </div>`);
    }
    if (!items.length && !this.search) parts.push(`<div class="empty">${this.filter || this.search ? t('Keine Treffer.') : t('Dieser Ordner ist leer.')}</div>`);
    const st = this.list.scrollTop;
    this.list.innerHTML = parts.join('');
    this.list.scrollTop = st;
    const eb = this.list.querySelector('[data-act=endsearch]');
    if (eb) eb.onclick = () => { this.search = null; this.render(); };
    this.list.querySelectorAll('.row').forEach((r) => this.bindRow(r));
  }

  // Nur die Markierung neu setzen (schneller als render()).
  paintSel() {
    this.list.querySelectorAll('.row').forEach((r) => r.classList.toggle('sel', this.sel.has(r.dataset.key)));
  }

  // Maus-Ereignisse einer Zeile: Auswahl (Strg/Umschalt), Doppelklick, Kontextmenü, Ziehen.
  bindRow(r) {
    const key = r.dataset.key;
    if (key === '..') {
      r.addEventListener('mousedown', (e) => { if (e.button === 0) { this.sel.clear(); this.paintSel(); updateUI(); } });
      r.addEventListener('dblclick', () => this.up());
      r.addEventListener('contextmenu', (e) => { e.preventDefault(); this.sel.clear(); this.paintSel(); updateUI(); ctxMenu(e, this, null); });
      return;
    }
    r.draggable = true;
    r.addEventListener('mousedown', (e) => {
      if (e.button === 2) { if (!this.sel.has(key)) { this.sel.clear(); this.sel.add(key); this.anchor = key; this.paintSel(); updateUI(); } return; }
      if (e.button !== 0) return;
      if (e.ctrlKey || e.metaKey) { this.sel.has(key) ? this.sel.delete(key) : this.sel.add(key); this.anchor = key; }
      else if (e.shiftKey && this.anchor) {
        const keys = this.visible.map((x) => x.full);
        const a = keys.indexOf(this.anchor), b = keys.indexOf(key);
        this.sel.clear();
        keys.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((k) => this.sel.add(k));
      } else if (!this.sel.has(key)) { this.sel.clear(); this.sel.add(key); this.anchor = key; }
      this.focus = key;
      this._clickKey = key;
      this.paintSel(); updateUI();
    });
    r.addEventListener('click', (e) => {
      if (!e.ctrlKey && !e.shiftKey && !e.metaKey && this.sel.size > 1 && this._clickKey === key && !this._dragged) {
        this.sel.clear(); this.sel.add(key); this.anchor = key; this.paintSel(); updateUI();
      }
      this._dragged = false;
    });
    r.addEventListener('dblclick', () => this.activate(this.entryByKey(key)));
    r.addEventListener('contextmenu', (e) => { e.preventDefault(); ctxMenu(e, this, this.entryByKey(key)); });
    r.addEventListener('dragstart', (e) => {
      this._dragged = true;
      const paths = this.sel.has(key) ? [...this.sel] : [key];
      e.dataTransfer.setData('application/x-sfc', JSON.stringify({ pane: this.idx, host: this.host, paths }));
      e.dataTransfer.effectAllowed = 'copyMove';
    });
  }

  // Eintrag öffnen: Ordner betreten, sonst openFile().
  activate(e) {
    if (!e) return;
    if (e.dir) { this.open(e.full); return; }
    openFile(this, e);
  }

  // Tastatur-Navigation; extend = Auswahl erweitern (Umschalt).
  moveFocus(delta, extend) {
    const items = this.visible;
    if (!items.length) return;
    let i = items.findIndex((x) => x.full === this.focus);
    if (this.view === 'grid' && Math.abs(delta) === 1 && arguments[2] === 'v') {
      const cols = Math.max(1, Math.floor(this.list.clientWidth / 140));
      delta *= cols;
    }
    i = i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + delta));
    this.focus = items[i].full;
    if (!extend) { this.sel.clear(); this.anchor = this.focus; }
    this.sel.add(this.focus);
    this.paintSel(); updateUI();
    const row = this.list.querySelector(`.row[data-key="${CSS.escape(this.focus)}"]`);
    row && row.scrollIntoView({ block: 'nearest' });
  }
}

// ------------------------------------------------------------------ Aufbau
function setActive(i) {
  if (S.active === i) return;
  S.active = i;
  S.panes.forEach((p) => p.el.classList.toggle('active', p.idx === i));
  renderSidebar(); updateUI();
}
const AP = () => S.panes[S.active];
const otherPane = () => (S.desk ? DT.otherPane() : S.dual ? S.panes[1 - S.active] : null);

// Ein oder zwei Fenster anzeigen.
function layoutPanes() {
  const box = $('#panes');
  box.classList.toggle('dual', S.dual);
  box.innerHTML = '';
  box.appendChild(S.panes[0].el);
  if (S.dual) box.appendChild(S.panes[1].el);
  else if (S.active === 1) S.active = 0;
  S.panes.forEach((p) => p.render());
  renderSidebar(); updateUI();
}

// Farbklasse nach Dateiendung
const EXT_CLS = {
  img: 'png jpg jpeg gif bmp webp svg ico tif tiff heic xcf psd',
  vid: 'mp4 mkv avi mov webm ts m4v mpg mpeg flv wmv',
  aud: 'mp3 flac ogg wav m4a aac opus wma mod xm s3m it',
  arc: 'zip tar gz tgz bz2 xz zst 7z rar deb rpm iso img apk jar',
  code: 'py js ts c h cpp hpp cc rs go java bas bi sh bash php rb lua pl html htm css json xml yml yaml toml ini conf cfg sql mk',
  doc: 'txt md pdf doc docx odt xls xlsx ods ppt pptx odp rtf csv log',
};
const EXT_MAP = {};
for (const [k, v] of Object.entries(EXT_CLS)) v.split(' ').forEach((e) => { EXT_MAP[e] = k; });
// CSS-Klasse für die Farbe einer Datei nach Endung (ft-img, ft-code …).
function extClass(name, perms) {
  const i = name.lastIndexOf('.');
  const ext = i > 0 ? name.slice(i + 1).toLowerCase() : '';
  if (EXT_MAP[ext]) return 'ft-' + EXT_MAP[ext];
  if (perms && /x/.test(perms.slice(0, 3))) return 'ft-exe';
  return '';
}

// Spalte „Typ“: kurz (Endung in Großbuchstaben, Ordner, Link) und ausführlich für den Tooltip.
const TYPE_NAMES = { img: 'Bild', vid: 'Video', aud: 'Audio', arc: 'Archiv', code: 'Quelltext', doc: 'Dokument', exe: 'Programm' };
function fileType(e) {
  if (e.dir) return e.type === 'link' ? t('Link') : t('Ordner');
  const i = e.name.lastIndexOf('.');
  if (i > 0 && i < e.name.length - 1 && e.name.length - i <= 9) return e.name.slice(i + 1).toUpperCase();
  return e.type === 'link' ? t('Link') : (e.perms && /x/.test(e.perms.slice(0, 3)) ? t('Programm') : t('Datei'));
}
function fileTypeLong(e) {
  if (e.dir) return e.type === 'link' ? t('Verknüpfung auf einen Ordner') : t('Ordner');
  const c = extClass(e.name, e.perms).replace('ft-', '');
  const k = TYPE_NAMES[c] ? t(TYPE_NAMES[c]) : t('Datei');
  return (e.type === 'link' ? t('Verknüpfung') + ' · ' : '') + k + (fileType(e) !== k ? ` (${fileType(e)})` : '');
}

// Rechnerliste der linken Spalte zeichnen (Status-Punkt, L/R-Markierung, Drag & Drop).
function renderSidebar() {
  const nav = $('#hostlist');
  if (S.desk) DT.refresh();
  if (!S.hosts.length) { nav.innerHTML = `<div class="side-empty">${t('Noch keine Rechner.<br>Über „Config“ hinzufügen.')}</div>`; return; }
  nav.innerHTML = '';
  S.hosts.forEach((h, i) => {
    if (i > 0 && i % 7 === 0) nav.appendChild(Object.assign(document.createElement('div'), { className: 'side-sep' }));
    const b = document.createElement('button');
    const off = S.reach[h.id] === false;
    b.className = 'side-item' + (AP() && AP().host === h.id ? ' active' : '') + (off ? ' offline' : '');
    let tags = '';
    if (S.dual) S.panes.forEach((p) => { if (p.host === h.id) tags += `<span class="pane-tag">${p.idx === 0 ? 'L' : 'R'}</span>`; });
    const dc = off ? 'off' : S.hostState[h.id] || (S.reach[h.id] ? 'up' : '');
    const green = dc === 'on' || dc === 'up';
    const hiddenTerm = termHiddenFor(h.id);   // ausgeblendetes Terminal → blauer Punkt
    b.innerHTML = `<span class="hn">${esc(h.name)}</span>${off ? `<span class="off-tag">${t('aus')}</span>` : ''}${tags}` + (hiddenTerm
      ? `<span class="dot term-dot term-hidden" title="${esc(t('Ausgeblendetes Terminal „{n}“ wieder anzeigen', { n: hiddenTerm.title }))}"></span>`
      : `<span class="dot ${dc}${green ? ' term-dot' : ''}"${green ? ` title="${t('SSH-Terminal öffnen')}"` : ''}></span>`);
    b.title = `${h.user}@${h.host}:${h.port}` + (off ? t(' – nicht erreichbar (ausgeschaltet?)') : S.reach[h.id] ? t(' – erreichbar') : '');
    b.onclick = (ev) => {
      if (ev.target.classList.contains('term-hidden')) {
        ev.stopPropagation();
        const s = termHiddenFor(h.id);
        if (s) { termShow(true); termActivate(s); }
        return;
      }
      if (ev.target.classList.contains('term-dot')) {
        ev.stopPropagation();
        const p = S.panes.find((x) => x.host === h.id);
        termNew(h.id, p ? p.path : '');
        return;
      }
      AP().setHost(h.id);
    };
    b.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('application/x-sfc') || e.dataTransfer.types.includes('Files')) { e.preventDefault(); b.classList.add('active'); } });
    b.addEventListener('dragleave', () => b.classList.toggle('active', AP().host === h.id));
    b.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropOverlay(false);
      const d = e.dataTransfer.getData('application/x-sfc');
      if (d) { const src = JSON.parse(d); transferDialog(e.shiftKey ? 'move' : 'copy', { host: src.host, paths: src.paths }, { host: h.id, dir: '' }); return; }
      const p = S.panes.find((x) => x.host === h.id);
      const files = await collectDropped(e);
      if (files.files.length || files.dirs.length) uploadFiles(h.id, p ? p.path : (h.start || '~'), files.files, files.dirs);
    });
    nav.appendChild(b);
  });
  renderRc();
  renderFav();
  if (S.desk) DT.refresh();
}

// Erreichbarkeit der Rechner regelmäßig prüfen
async function pingHosts() {
  try {
    const r = await api('ping');
    S.reach = r.state || {};
    for (const [id, up] of Object.entries(S.reach)) if (!up && S.hostState[id] === 'on') delete S.hostState[id];
    renderSidebar();
  } catch { /* egal */ }
}
setInterval(() => { if (!document.hidden) pingHosts(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pingHosts(); });

// Links-Bereich der linken Spalte zeichnen.
function renderLinks() {
  const nav = $('#linklist');
  nav.innerHTML = `<div class="side-head">${t('Links')}</div>` + (S.links.length
    ? S.links.map((l) => `<a class="side-item" href="${esc(l.url)}" target="_blank" rel="noopener" title="${esc(l.url)}"><span class="hn">${esc(l.name)}</span><svg class="ext" viewBox="0 0 24 24"><path d="${P.ext}"/></svg></a>`).join('')
    : `<div class="side-empty">${t('Noch keine Links – in „Config“ → „Links“ anlegen.')}</div>`);
}
// Links vom Server holen und anzeigen.
async function reloadLinks() {
  try { S.links = (await api('links')).links; } catch { S.links = []; }
  renderLinks();
  if (S.desk) DT.refresh();
}

// Werkzeugleiste
const TOOLS = [
  { id: 'copy', icon: 'copy', label: t('Kopieren'), title: t('Kopieren nach … (F5)'), need: 'sel', run: () => transferFromPane('copy') },
  { id: 'move', icon: 'move', label: t('Verschieben'), title: t('Verschieben nach … (F6)'), need: 'sel', run: () => transferFromPane('move') },
  { id: 'paste', icon: 'paste', label: t('Einfügen'), title: t('Einfügen (Strg+V)'), need: 'clip', run: () => pasteClip() },
  { id: 'del', icon: 'del', label: t('Löschen'), title: t('Löschen (Entf)'), need: 'sel', cls: 'danger', run: () => deleteSel() },
  { id: 'rename', icon: 'rename', label: t('Umbenennen'), title: t('Umbenennen (F2)'), need: 'one', run: () => renameSel() },
  { id: 'chmod', icon: 'lock', label: t('Rechte'), title: t('Berechtigungen ändern'), need: 'sel', run: () => chmodDialog() },
  '|',
  { id: 'mkdir', icon: 'newfolder', label: t('Neuer Ordner'), title: t('Neuer Ordner (F7)'), need: 'host', run: () => newItem(true) },
  { id: 'touch', icon: 'newfile', label: t('Neue Datei'), title: t('Neue Datei'), need: 'host', run: () => newItem(false) },
  { id: 'upload', icon: 'upload', label: t('Hochladen'), title: t('Dateien vom eigenen PC hochladen (Umschalt = Ordner) – oder einfach ins Fenster ziehen'), need: 'host', run: (e) => (e && e.shiftKey ? $('#dirInput') : $('#fileInput')).click() },
  { id: 'download', icon: 'download', label: t('Herunterladen'), title: t('Auf den eigenen PC herunterladen (Ordner als .tar.gz)'), need: 'sel', run: () => downloadSel() },
  { id: 'pack', icon: 'pack', label: t('Packen'), title: t('Archiv erstellen (tar, tar.gz, zip, 7z …) aus der Auswahl'), need: 'sel', run: () => packDialog() },
  { id: 'unpack', icon: 'unpack', label: t('Entpacken'), title: t('Archiv öffnen / entpacken (zip, tar, 7z, rar …)'), need: 'arch', run: () => { const p = AP(); const [e] = p.selected(); openArchive(p, e); } },
  '|',
  { id: 'search', icon: 'search', label: t('Suchen'), title: t('Filtern / Suchen (Strg+F)'), need: 'host', run: () => AP().toggleFilter() },
  { id: 'du', icon: 'pie', label: t('Belegung'), title: t('Belegung: Speicherverbrauch der Ordner im aktuellen Verzeichnis als Ringdiagramm (wie Baobab)'), need: 'host', run: () => duWin() },
  { id: 'font', special: 'font' },
  { id: 'view', icon: 'grid', label: t('Ansicht'), title: t('Liste / Kacheln'), run: () => { const p = AP(); p.view = p.view === 'grid' ? 'list' : 'grid'; p.persist(); p.render(); updateUI(); } },
  { id: 'hidden', icon: 'eye', label: t('Versteckte'), title: t('Versteckte Dateien anzeigen (Strg+H)'), run: () => { const p = AP(); p.hidden = !p.hidden; p.persist(); p.render(); updateUI(); } },
  { id: 'slides', icon: 'slides', label: t('Diaschau'), title: t('Diaschau der Bilder in diesem Ordner (Vollbild)'), need: 'imgs', run: () => slideshowPane(AP()) },
  { id: 'refresh', icon: 'refresh', label: t('Aktualisieren'), title: t('Aktualisieren (Strg+R)'), need: 'host', run: () => AP().refresh() },
  { id: 'term', icon: 'term', label: t('Terminal'), title: t('SSH-Terminal zum Rechner im aktiven Fenster öffnen'), need: 'host', run: (e) => (e && e.shiftKey ? termNew(AP().host, AP().path) : termOpen()) },
  { id: 'dual', icon: 'dual', label: t('Zwei Fenster'), title: t('Zwei Fenster nebeneinander (für Kopieren von PC zu PC)'), run: () => { S.dual = !S.dual; LS.set('dual', S.dual); layoutPanes(); } },
  '|',
  { id: 'editor', icon: 'edit', label: t('Editor'), cls: 't-green', title: t('Text-Editor öffnen – leere Datei (Alt+E)'), run: () => editorNew() },
  { id: 'word', icon: 'word', label: 'WORD', cls: 't-blue', title: t('WORD: Text auf weißen DIN-A4-Blättern schreiben – mit Bildern, Rechtschreibprüfung, Drucken und PDF'), run: () => wordWin() },
  { id: 'notes', icon: 'note', label: t('Notizen'), cls: 't-yellow', title: t('Notizen erstellen und bearbeiten (auch mit Passwort verschlüsselt)') + ' (Alt+N)', run: () => notesDialog() },
  { id: 'info', icon: 'info', label: t('Info'), cls: 't-blue', title: t('Systeminfo des Rechners: CPU, Laufwerke, Linux-Version, Benutzer, Dienste …'), run: () => infoWin() },
  { id: 'net', icon: 'net', label: 'NET', cls: 't-blue', title: t('NET: Geräte im Netzwerk mit Namen (DNS), MAC-Adresse, Hersteller und offenen Ports'), run: () => netWin() },
  { id: 'sync', icon: 'refresh', label: 'SYNC', cls: 't-green', title: t('SYNC: Ordner zwischen zwei Rechnern abgleichen – von Hand, nach Zeitplan oder nach dem Einschalten'), run: () => syncWin() },
  { id: 'redesk', icon: 'screen', label: 'ReDesk', cls: 't-blue', title: t('ReDesk: entfernte Desktops über xfreerdp, rdesktop oder VNC, jeder in einem eigenen Fenster'), run: () => redeskWin() },
  { id: 'docker', icon: 'docker', label: 'DOCKER', cls: 't-blue', title: t('DOCKER: Container eines Rechners ansehen, starten, stoppen, klonen und aktualisieren'), run: () => dockerWin() },
  { id: 'haos', icon: 'haos', label: 'HAOS', cls: 't-green', title: t('HAOS: Geräte in Home Assistant ein- und ausschalten'), run: () => haosWin() },
  { id: 'desk', icon: 'desktop', label: 'Desktop', cls: 't-green', title: t('Virtueller Desktop: Arbeitsfläche mit Startmenü, Taskleiste und Fenstern'), run: () => DT.enter() },
  { id: 'install', icon: 'install', label: t('Install'), cls: 't-red', title: t('Install: fünf eigene Bash-Skripte speichern und auf einem Rechner ausführen'), run: () => installWin() },
  '|',
  { id: 'help', icon: 'help', label: t('Hilfe'), title: t('Hilfe – Beschreibung aller Funktionen (F1)'), run: () => helpDialog() },
  { id: 'clip', icon: 'clipboard', label: 'TextClip', title: t('TextClipboard: Text eingeben/einfügen – beim Schließen wird er zur Zwischenablage des Rechners (Linux-Desktop, Strg+V)'), run: () => clipWin() },
  { id: 'calc', icon: 'calc', label: 'Calc', title: t('Taschenrechner: HEX / DEC / BIN / OCT, ASC / CHR, sin / cos / tan, log, %, Grad'), run: () => calcWin() },
  { id: 'tcode', icon: 'key', label: 'TransCode', title: t('TransCode: Text mit Passwort ver- und entschlüsseln (AES, ChaCha20, OpenSSL, GPG …)'), run: () => transcodeWin() },
];

// Werkzeugleiste (senkrecht links): mit/ohne Text, 1 oder 2 Spalten – je Browser in localStorage.
function applyTbLayout() {
  document.body.classList.toggle('tb-2col', LS.get('tbCols', 2) === 2);
  document.body.classList.toggle('tb-notext', !LS.get('tbText', false));
}
// Werkzeugleiste aus TOOLS erzeugen.
function buildToolbar() {
  const box = $('#tbActions');
  box.innerHTML = '';
  applyTbLayout();
  for (const tl of TOOLS) {
    if (tl === '|') { const s = document.createElement('div'); s.className = 'tb-sep'; box.appendChild(s); continue; }
    if (tl.special === 'font') {
      const f = document.createElement('div');
      f.className = 'fsz';
      f.title = t('Zoom: Schriftgröße der ganzen Oberfläche (Strg + / Strg −) – wird je Browser/Gerät gemerkt');
      f.innerHTML = `<div class="fb"><button data-d="-1" title="${t('Kleiner')}">−</button><b id="fszVal">${S.fontSize}</b><button data-d="1" title="${t('Größer')}">+</button></div><span>${t('Schrift')}</span>`;
      f.querySelectorAll('button').forEach((b) => (b.onclick = () => { S.fontSize += +b.dataset.d; applyFont(); }));
      box.appendChild(f);
      continue;
    }
    const b = document.createElement('button');
    b.className = 'ibtn ' + (tl.cls || '');
    b.id = 'tb-' + tl.id;
    b.title = tl.title;
    b.innerHTML = svg(tl.icon) + `<span>${tl.label}</span>`;
    b.onclick = (e) => tl.run(e);
    box.appendChild(b);
  }
  if (!$('#tb-quit')) {
    const q = document.createElement('button');
    q.id = 'tb-quit';
    q.className = 'ibtn';
    q.innerHTML = svg('power') + '<span>QUIT</span>';
    q.title = t('SSH File Copy beenden: alle Verbindungen und Terminals schließen, abmelden');
    q.onclick = () => quitApp();
    $('#toolbar').appendChild(q);
  }
}

// Seitenleiste und Werkzeugleiste einzeln nach links einklappen (schmaler Streifen rechts daneben), je Browser gemerkt.
function applyCols() {
  for (const [key, cls, id, name] of [['sbOff', 'sb-off', '#sbGrip', t('Rechner und Links')], ['tbOff', 'tb-off', '#tbGrip', t('Werkzeuge')]]) {
    const off = LS.get(key, false), g = $(id);
    document.body.classList.toggle(cls, off);
    g.title = name + ': ' + (off ? t('einblenden') : t('ausblenden'));
    g.setAttribute('aria-expanded', String(!off));
    g.innerHTML = `<i>${off ? '›' : '‹'}</i><span>${name}</span>`;
    g.onclick = () => { LS.set(key, !off); applyCols(); setTimeout(termFit, 30); };
  }
  miniPlace();
  if (LS.get('sbOff', false)) $('#statusbar').prepend($('#deskset')); else $('#linklist').before($('#deskset'));
}
// Minimierte Fenster bleiben erreichbar: ohne Seitenleiste stehen sie oben neben Drop Save, ohne Proxmox-Leiste in einer eigenen Zeile
function miniPlace() {
  const m = $('#minibar');
  if (!LS.get('sbOff', false)) $('.brand').after(m); else if (!LS.get('pbOff', false)) $('#dropSave').after(m); else $('#belowPve').before(m);
}

// DeskSet: drei Speicherplätze für das Aussehen der klassischen Ansicht (Seitenleiste über „Links“; ist sie ausgeblendet, in der Statusleiste).
// ▲ lädt, ▼ speichert. LS deskSets = {1: {ls: {Schlüssel: Rohwert|null}, panes, dual, term, wins}}, je Browser; Rechner und Ordner
// der Datei-Fenster gehören nicht dazu. wins = offene Fenster Editor/Notizen/WORD/DOCKER von hinten nach vorn.
// DeskSet 1 wird beim Start geladen (neuer Tab, nicht beim Neuladen mit F5), je nach Startansicht das klassische oder das des Desktops.
const DSET_KEYS = ['sbOff', 'tbOff', 'pbOff', 'rbOff', 'fbOff', 'tbText', 'tbCols', 'fs', 'colW', 'theme', 'dtStyle', 'dtStyleClassic', 'tmColors', 'tmSize', 'tmMode2', 'tmW', 'areaWin', 'awGeo'];
// Der virtuelle Desktop hat eigene drei Plätze (Startmenü): LS dtSets = {n: {ls, wins}}, mit allen Fenstern samt Lage und Arbeitsfläche.
const DSET_DESK = ['fs', 'theme', 'dtStyle', 'tmColors', 'tmSize', 'awGeo', 'dtWall', 'dtIcons', 'dtIcon', 'dtHidden', 'dtIconTheme', 'dtIcoSize', 'dtWsN', 'dtWs', 'dtPane'];
const dsetKey = (desk = S.desk) => (desk ? 'dtSets' : 'deskSets');
const dsetCur = (desk = S.desk) => (desk ? 'dtSetCur' : 'deskSetCur');
// Kopf mit Umschalter zur jeweils anderen Ansicht und die drei Felder; before() läuft vor jedem Klick (Startmenü schließen)
function deskSetDraw(root = $('#deskset'), desk = false, before = () => {}) {
  const all = LS.get(dsetKey(desk), {}), cur = LS.get(dsetCur(desk), 0), sw = desk ? t('Zur klassischen Ansicht wechseln') : t('Zum virtuellen Desktop wechseln');
  root.innerHTML = `<div class="dset-head"><span class="side-head">DeskSet</span><button type="button" data-a="switch" title="${sw}" aria-label="${sw}">${svg(desk ? 'dual' : 'desktop')}</button></div><div class="dset-row">${[1, 2, 3].map((n) => {
    const on = !!all[n], up = on ? t('DeskSet {n} laden', { n }) : t('DeskSet {n} ist noch leer – mit ▼ speichern', { n }), down = t('Aktuelles Aussehen als DeskSet {n} speichern', { n });
    return `<div class="dset${on ? ' full' : ''}${on && cur === n ? ' on' : ''}"><b>${n}</b><button type="button" data-n="${n}" data-a="load" title="${up}" aria-label="${up}"${on ? '' : ' disabled'}>${svg('triup')}</button><button type="button" data-n="${n}" data-a="save" title="${down}" aria-label="${down}">${svg('tridown')}</button></div>`;
  }).join('')}</div>`;
  const acts = { load: deskSetLoad, save: deskSetSave, switch: () => (desk ? DT.leave() : DT.enter()) };
  root.querySelectorAll('button').forEach((b) => (b.onclick = () => { before(); acts[b.dataset.a](+b.dataset.n); }));
}
// Offene Fenster beschreiben: {k: ed|nt|wd|dk, min, …}; lost = es gibt Text, der noch in keiner Datei steht
function deskSetWins() {
  const wins = [];
  let lost = false;
  const z = (w) => +w.style.zIndex || 0;
  if (ED.cur) {
    const f = ED.list.map((x) => x._file());
    lost = f.some((x) => x.dirty);
    wins.push([z(ED.cur), { k: 'ed', min: ED.cur.hidden, cur: ED.list.indexOf(ED.cur), files: f.map((x) => ({ host: x.host, path: x.path || '' })) }]);
  }
  const nt = $('.nt-bg'), wd = $('.wd-bg'), dk = $('.dk-bg');
  if (nt) { const s = nt._state(); lost = lost || s.dirty; wins.push([z(nt), { k: 'nt', min: nt.hidden, id: s.id }]); }
  if (wd) { const s = wd._state(); lost = lost || s.dirty; wins.push([z(wd), { k: 'wd', min: wd.hidden, host: s.host, path: s.path }]); }
  if (dk) wins.push([z(dk), { k: 'dk', min: dk.hidden, host: $('.dk-host', dk).value }]);
  if (S.desk) {
    for (const [, d] of wins) d.geo = DT.winGeo({ ed: ED.cur, nt, wd, dk }[d.k]);
    for (const [w, d] of DT.winList()) wins.push([z(w), d]);
  }
  return { wins: wins.sort((a, b) => a[0] - b[0]).map((x) => x[1]), lost };
}
// Fenster wie gespeichert öffnen; was nicht dazugehört, wird geschlossen – mit ungespeichertem Text oder laufendem Skript nur minimiert.
let dsetSeq = 0;
async function deskSetOpen(wins) {
  if (!wins) return;                                    // Set aus der Zeit vor den Fenstern
  const seq = ++dsetSeq, desk = S.desk, ws = LS.get('dtWs', 1), get = (k) => wins.find((w) => w.k === k);
  const min = (bg) => { if (bg && !bg.hidden) $('[data-a=min]', bg).click(); };
  const ed = get('ed');
  for (const x of [...ED.list]) { const f = x._file(); if (!x._busy() && !ed?.files.some((y) => y.path && y.host === f.host && y.path === f.path)) x._close(); }
  if (!ed) min(ED.cur);
  for (const k of ['nt', 'wd', 'dk']) { const bg = $(`.${k}-bg`); if (bg && !get(k)) { if (bg._state?.().dirty) min(bg); else bg._close(); } }
  document.querySelectorAll('.ed-bg.aw, .nt-bg.aw, .wd-bg.aw, .dk-bg.aw').forEach((bg) => awPlace(bg));
  const have = desk ? DT.winPrep(wins) : null;         // Terminals und Programme, die schon offen sind
  const front = [];
  for (const w of wins) {
    if (w.k === 'ed') {
      const files = w.files.filter((f) => hostById(f.host));
      const got = await Promise.all(files.map(async (f) => {
        if (!f.path || ED.list.some((x) => x._file().host === f.host && x._file().path === f.path)) return '';
        try { return (await api('read?' + qs({ host: f.host, path: f.path }))).text; } catch (e) { toast(`${basename(f.path)}: ${e.message}`, 'err'); return null; }
      }));
      if (seq !== dsetSeq || S.desk !== desk) return;
      const tabs = files.map((f, i) => {
        if (got[i] === null) return null;
        openEditor({ host: f.host }, { name: f.path ? basename(f.path) : t('Unbenannt') + '.txt', full: f.path, dir: '' }, got[i]);
        return ED.cur;
      });
      const cur = tabs[files.indexOf(w.files[w.cur])];
      if (cur && ED.list.includes(cur)) edShow(cur);
      front.push([w, () => ED.cur]);
    } else if (w.k === 'nt') {
      const bg = $('.nt-bg');
      if (!bg) await notesDialog({ id: w.id }); else if (!bg._state().dirty) bg._select(w.id);
      front.push([w, () => $('.nt-bg')]);
    } else if (w.k === 'wd') {
      if (!$('.wd-bg')) await wordWin();
      const bg = $('.wd-bg'), s = bg._state();
      if (!s.dirty && (s.host !== w.host || s.path !== w.path) && (!w.path || hostById(w.host))) await bg._open(w.path ? { host: w.host, path: w.path } : null);
      front.push([w, () => $('.wd-bg')]);
    } else if (w.k === 'dk') {
      dockerWin(hostById(w.host) ? w.host : undefined);
      front.push([w, () => $('.dk-bg')]);
    } else if (desk) {
      try { const el = await DT.winOpen(w, have.get(w)); front.push([w, () => el]); } catch (e) { toast(e.message, 'err'); }
    }
    if (seq !== dsetSeq || S.desk !== desk) return;
  }
  for (const [w, f] of front) { const bg = f(); if (!bg || !bg.isConnected) continue; if (desk) DT.winPut(bg, w.geo); if (w.min) min(bg); else winRaise(bg); }
  areaSync();
  if (desk) DT.goTo(ws);
}
async function deskSetSave(n) {
  const desk = S.desk, store = dsetKey();
  if (LS.get(store, {})[n] && !(await confirm_('DeskSet ' + n, t('DeskSet {n} mit dem aktuellen Aussehen überschreiben?', { n }), t('Speichern')))) return;
  const ls = {};
  for (const k of desk ? DSET_DESK : DSET_KEYS) ls[k] = localStorage.getItem('sfc.' + k);
  const { wins, lost } = deskSetWins();
  const set = desk ? { ls, wins } : { ls, wins, dual: S.dual, term: !!TERM.el && !TERM.el.hidden, panes: S.panes.slice(0, 2).map((p) => ({ sort: { ...p.sort }, view: p.view, hidden: p.hidden })) };
  // Eigene Symbole sind Bilder: der Speicher des Browsers (etwa 5 MB) kann voll sein
  try { LS.set(store, { ...LS.get(store, {}), [n]: set }); } catch { toast(t('DeskSet {n} nicht gespeichert: Der Speicher des Browsers ist voll', { n }), 'err'); return; }
  LS.set(dsetCur(), n);
  deskSetDraw();
  toast(t('Aussehen als DeskSet {n} gespeichert', { n }) + (lost ? ' – ' + t('nicht gespeicherter Text in den Fenstern gehört nicht dazu') : ''), 'ok');
}
function deskSetLoad(n) {
  const set = LS.get(dsetKey(), {})[n];
  if (!set) return;
  const theme = THEME.pref;
  deskSetLook(n, set);
  if (THEME.pref !== theme) deskSetTheme();
  deskSetOpen(set.wins);
  toast(t('DeskSet {n} geladen', { n }), 'ok');
}
// Das Design (hell/dunkel) steht auch auf dem Server, sonst käme beim nächsten Start das alte
const deskSetTheme = () => api('settings', { json: { theme: THEME.pref } }).catch((e) => toast(e.message, 'err'));
// Nur das Aussehen, ohne Fenster und Server – beim Start schon vor der Anmeldung
function deskSetLook(n, set, desk = S.desk) {
  for (const k of desk ? DSET_DESK : DSET_KEYS) { if (!(k in set.ls)) continue; const v = set.ls[k]; if (v == null) localStorage.removeItem('sfc.' + k); else localStorage.setItem('sfc.' + k, v); }
  LS.set(dsetCur(desk), n);
  applyTheme(LS.get('theme', 'dark'));
  if (desk) {
    TERM.size = LS.get('tmSize', 15);
    if (TERM.el) $('.tm-szv', TERM.el).textContent = TERM.size;
    S.fontSize = LS.get('fs', 15); applyFont();
    if (S.desk) DT.setLook(); else if (set.wins) LS.set('dtWins', []);      // Start: DT.enter() folgt, die Fenster kommen aus dem Set
    return;
  }
  // Leisten, Spalten, Größen
  applyTbLayout(); applyCols(); applyBars();
  for (const k of Object.keys(COLW)) delete COLW[k];
  Object.assign(COLW, LS.get('colW', {})); applyColW();
  TERM.size = LS.get('tmSize', 15); TERM.mode = LS.get('tmMode2', 'dock');
  if (TERM.el) $('.tm-szv', TERM.el).textContent = TERM.size;
  S.fontSize = LS.get('fs', 15); applyFont();      // setzt auch die Schrift der Terminals
  areaRemount();
  // Datei-Fenster: Ansicht und Sortierung, Rechner und Ordner bleiben
  set.panes.forEach((v, i) => { const p = S.panes[i]; p.sort = { ...v.sort }; p.view = v.view; p.hidden = v.hidden; p.persist(); });
  S.dual = set.dual; LS.set('dual', S.dual);
  layoutPanes();
  if (TERM.sessions.length) termShow(set.term);
  deskSetDraw();
}

// Die drei Leisten oben einzeln aus- und einblenden, je Browser gemerkt. Der Knopf steht links neben seiner Leiste und ist
// so hoch wie sie; Knöpfe ausgeblendeter Leisten rutschen mit Beschriftung darunter (CSS order).
const BARS = [
  ['pbOff', 'pb-off', '#pbGrip', '#pvebar', 'Proxmox', 'Proxmox, Drop Save'],
  ['rbOff', 'rb-off', '#rbGrip', '#rcbar', 'rclone', 'rclone'],
  ['fbOff', 'fb-off', '#fbGrip', '#favbar', t('Favoriten'), t('Favoriten')],
];
function applyBars() {
  for (const [key, cls, id, , name, tip] of BARS) {
    const off = LS.get(key, false), g = $(id);
    document.body.classList.toggle(cls, off);
    g.classList.toggle('off', off);
    g.title = tip + ': ' + (off ? t('einblenden') : t('ausblenden'));
    g.setAttribute('aria-label', g.title);
    g.setAttribute('aria-expanded', String(!off));
    g.innerHTML = `<i>${off ? '›' : '‹'}</i><span>${name}</span>`;
    g.onclick = () => { LS.set(key, !off); applyBars(); setTimeout(termFit, 30); };
  }
  miniPlace();
  barGrips();
}
// Höhe der Knöpfe an die Leisten anpassen; ohne rclone gibt es dessen Leiste und Knopf nicht.
function barGrips() {
  for (const [, , id, bar] of BARS) {
    const g = $(id), b = $(bar);
    g.hidden = b.hidden;
    g.style.height = g.classList.contains('off') ? '' : b.offsetHeight + 'px';
  }
}
{
  const ro = new ResizeObserver(barGrips), mo = new MutationObserver(barGrips);
  for (const [, , , bar] of BARS) { ro.observe($(bar), { box: 'border-box' }); mo.observe($(bar), { attributes: true, attributeFilter: ['hidden'] }); }
}

// Ist ein Werkzeug für die Auswahl im Fenster p benutzbar?
function toolOk(tl, p) {
  const n = p.sel.size;
  if (isRc(p.host) && ['chmod', 'pack', 'unpack'].includes(tl.id)) return false;    // rclone: keine Rechte, keine Archive
  if (tl.need === 'host') return !!p.host;
  if (tl.need === 'sel') return !!p.host && n > 0;
  if (tl.need === 'one') return !!p.host && n === 1;
  if (tl.need === 'clip') return !!p.host && !!S.clip;
  if (tl.need === 'imgs') return !!p.host && p.visible.some((x) => !x.dir && IMG_RX.test(x.name));
  if (tl.need === 'arch') { const e = n === 1 ? p.selected()[0] : null; return !!(p.host && e && !e.dir && isArchive(e.name)); }
  return true;
}
// Knöpfe aktivieren/deaktivieren je nach Auswahl; Statusleiste aktualisieren.
function updateUI() {
  const p = AP();
  if (!p) return;
  const n = p.sel.size;
  for (const tl of TOOLS) {
    if (tl === '|' || tl.special) continue;
    const b = $('#tb-' + tl.id);
    b.disabled = !toolOk(tl, p);
  }
  if (isRc(p.host) && !TERM.sessions.length) $('#tb-term').disabled = true;     // rclone-Speicher: kein Terminal
  if (S.desk) DT.paneSync();
  $('#tb-view').innerHTML = svg(p.view === 'grid' ? 'list' : 'grid') + `<span>${p.view === 'grid' ? t('Liste') : t('Kacheln')}</span>`;
  $('#tb-hidden').classList.toggle('on', p.hidden);
  $('#tb-dual').classList.toggle('on', S.dual);
  $('#tb-term').classList.toggle('on', !!(TERM.el && !TERM.el.hidden));
  if (TERM.sessions.length) $('#tb-term').disabled = false;
  $('#tb-search').classList.toggle('on', !p.filterbox.hidden);
  const items = p.visible;
  const sel = p.selected();
  const size = sel.reduce((a, e) => a + (e.dir ? 0 : e.size), 0);
  $('#selinfo').textContent = p.host
    ? (n ? t('{n} ausgewählt', { n }) + `${size ? ' · ' + fmtSize(size) : ''} · ` : '') + t('{n} Einträge', { n: items.length })
    : '';
  if (!S.jobsRunning) status(p.host ? `${hostById(p.host)?.name || ''}: ${p.path}` : '');
  diskInfo(p);
}

// Belegten/freien Speicherplatz der aktiven Verbindung in MB anzeigen (df auf dem Rechner).
// Neu abgefragt bei Wechsel von Rechner/Ordner, sonst höchstens alle 30 s.
const DISK = { key: '', t: 0, busy: false, timer: 0 };
const fmtMB = (b) => Math.round(b / 1048576).toLocaleString(LOC) + ' MB';
function diskInfo(p = AP(), force = false) {
  const box = $('#diskinfo');
  if (!p || !p.host || !p.path) { box.textContent = ''; DISK.key = ''; return; }
  const key = p.host + '\n' + p.path;
  if (!force && key === DISK.key && Date.now() - DISK.t < 30000) return;
  if (key !== DISK.key) box.textContent = '';
  DISK.key = key; DISK.t = Date.now();
  clearTimeout(DISK.timer);
  DISK.timer = setTimeout(async () => {
    try {
      const r = await api(`df?host=${encodeURIComponent(p.host)}&path=${encodeURIComponent(p.path)}`);
      if (DISK.key !== key) return;
      const pct = r.total ? Math.round(r.used * 100 / r.total) : 0;
      box.innerHTML = `${t('Belegt')}: <b>${fmtMB(r.used)}</b> · ${t('Frei')}: <b>${fmtMB(r.free)}</b> <span>(${pct} %)</span>`;
      box.title = `${hostById(p.host)?.name || ''} – ${r.mount}\n${t('Gesamt')}: ${fmtMB(r.total)}`;
    } catch (e) { if (DISK.key === key) { box.textContent = ''; box.title = e.message; } }
  }, 250);
}
setInterval(() => { if (!document.hidden) diskInfo(AP(), true); }, 30000);

// ------------------------------------------------------------------ Dialoge
function modal({ title, body, buttons = [], cls = '', onOpen, tabs }) {
  return new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${cls}"><h2>${esc(title)}</h2>${tabs || ''}<div class="mb">${body}</div><div class="mf"></div></div>`;
    const m = $('.modal', bg);
    const foot = $('.mf', m);
    const close = (v) => { bg.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || '');
      el.textContent = b.label;
      el.onclick = async () => {
        if (b.action) {
          const r = await b.action(m, close);
          if (r === false) return;
        }
        if (b.value !== undefined) close(typeof b.value === 'function' ? b.value(m) : b.value);
      };
      if (b.left) { let l = $('.left', foot); if (!l) { l = document.createElement('div'); l.className = 'left'; foot.prepend(l); } l.appendChild(el); }
      else foot.appendChild(el);
      if (b.default) m._default = el;
    }
    if (!buttons.length) foot.remove();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && m._default && !(e.target.tagName === 'TEXTAREA') && !e.target.closest('.picker')) { e.preventDefault(); e.stopPropagation(); m._default.click(); }
    };
    document.addEventListener('keydown', onKey, true);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) bg._down = true; });
    bg.addEventListener('mouseup', (e) => { if (e.target === bg && bg._down) close(null); bg._down = false; });
    $('#modalRoot').appendChild(bg);
    onOpen && onOpen(m, close);
    const f = m.querySelector('[autofocus]') || m.querySelector('input:not([type=radio]):not([type=checkbox]), textarea');
    if (f) { f.focus(); if (f.select && f.dataset.selbase !== undefined) { const v = f.value; const i = v.lastIndexOf('.'); f.setSelectionRange(0, i > 0 ? i : v.length); } else if (f.select) f.select(); }
  });
}

// Eingabedialog; liefert den Text oder null bei Abbruch.
async function prompt_(title, label, value = '', selBase = false) {
  return modal({
    title,
    body: `<div class="field"><label>${esc(label)}</label><input class="txt" value="${esc(value)}" ${selBase ? 'data-selbase' : ''} spellcheck="false"></div>`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: 'OK', cls: 'primary', default: true, value: (m) => $('input', m).value }],
  });
}
// Ja/Nein-Dialog; liefert true/false.
async function confirm_(title, html, okLabel = 'OK', danger = false) {
  return modal({ title, body: html, buttons: [{ label: t('Abbrechen'), value: false }, { label: okLabel, cls: danger ? 'primary danger' : 'primary', default: true, value: true }] });
}

// ------------------------------------------------------------------ Aktionen
function selPaths(p = AP()) { return p.selected().map((e) => e.full); }

// Kopieren/Verschieben der Auswahl starten (Ziel vorbelegt mit dem anderen Fenster).
function transferFromPane(op) {
  const p = AP();
  const paths = selPaths(p);
  if (!paths.length) return;
  const o = otherPane();
  const target = o && o.host ? { host: o.host, dir: o.path } : { host: p.host, dir: p.path };
  transferDialog(op, { host: p.host, paths }, target);
}

// Dialog „Kopieren/Verschieben nach …“ mit Ziel-Rechner, Ordnerauswahl und Konfliktverhalten.
async function transferDialog(op, src, target) {
  const verb = op === 'copy' ? t('Kopieren') : t('Verschieben');
  const srcHost = hostById(src.host);
  const names = src.paths.map(basename);
  const what = names.length === 1 ? `„${esc(names[0])}“` : t('{n} Elemente', { n: names.length });
  const hostOpts = `<optgroup label="${t('Rechner (SSH)')}">` + S.hosts.map((h) => `<option value="${h.id}" ${h.id === target.host ? 'selected' : ''}>${esc(h.name)}  (${esc(h.user)}@${esc(h.host)})</option>`).join('') + '</optgroup>' +
    ((S.rcHosts || []).length ? `<optgroup label="${t('rclone-Speicher')}">` + S.rcHosts.map((h) => `<option value="${esc(h.id)}" ${h.id === target.host ? 'selected' : ''}>☁ ${esc(h.name)}  (${esc(h.type)})</option>`).join('') + '</optgroup>' : '');
  const res = await modal({
    title: `${verb}: ${names.length === 1 ? names[0] : t('{n} Elemente', { n: names.length })}`,
    body: `
      <div class="msg info">${t('{what} von <b>{host}</b>: {dir}', { what, host: esc(srcHost?.name), dir: esc(dirname(src.paths[0])) })}</div>
      <div class="frow">
        <div class="field" style="flex:0 0 42%"><label>${t('Ziel-Rechner')}</label><select class="t-host">${hostOpts}</select></div>
        <div class="field"><label>${t('Ziel-Ordner')}</label><input class="t-dir" spellcheck="false" value="${esc(target.dir || '')}" placeholder="${t('~ (persönlicher Ordner)')}"></div>
      </div>
      <div class="flabel pk-head"><span>${t('Ordner wählen (Doppelklick öffnet):')}</span><label class="pk-hidden"><input type="checkbox" class="t-hidden" ${LS.get('pickHidden', false) ? 'checked' : ''}> ${t('Versteckte Ordner anzeigen')}</label></div>
      <div class="picker"></div>
      <div class="field"><label>${t('Wenn das Ziel schon existiert')}</label>
        <div class="radio-row">
          <label><input type="radio" name="cf" value="rename" checked> ${t('Umbenennen (Kopie)')}</label>
          <label><input type="radio" name="cf" value="overwrite"> ${t('Überschreiben')}</label>
          <label><input type="radio" name="cf" value="skip"> ${t('Überspringen')}</label>
        </div></div>
      <div class="field"><label>${t('Symbolische Links')}</label>
        <div class="radio-row">
          <label title="${t('Der Link wird mit demselben Ziel neu angelegt; ein Link auf „../datei“ zeigt am neuen Ort oft ins Leere')}"><input type="radio" name="lk" value="keep" ${LS.get('copyLinks', 'keep') === 'follow' ? '' : 'checked'}> ${t('Als Link kopieren')}</label>
          <label title="${t('Statt des Links wird die Datei bzw. der Ordner kopiert, auf den er zeigt')}"><input type="radio" name="lk" value="follow" ${LS.get('copyLinks', 'keep') === 'follow' ? 'checked' : ''}> ${t('Inhalt statt Link')}</label>
        </div></div>
      <label class="chk" title="${t('Das Auftragsfenster bleibt zu; Fortschritt unten in der Statusleiste')}"><input type="checkbox" class="t-bg" ${LS.get('copyBg', false) ? 'checked' : ''}> ${t('Im Hintergrund ausführen (läuft auch weiter, wenn der Browser geschlossen wird)')}</label>`,
    buttons: [
      { label: t('Abbrechen'), value: null },
      { label: verb, cls: 'primary', default: true, value: (m) => ({ host: $('.t-host', m).value, dir: $('.t-dir', m).value.trim() || '~', conflict: $('input[name=cf]:checked', m).value, links: $('input[name=lk]:checked', m).value, bg: $('.t-bg', m).checked }) },
    ],
    onOpen: (m) => {
      const hostSel = $('.t-host', m), dirIn = $('.t-dir', m), pk = $('.picker', m);
      const load = async (path) => {
        pk.innerHTML = `<div>${t('Lade …')}</div>`;
        try {
          const d = await api('ls?' + qs({ host: hostSel.value, path: path || '~' }));
          dirIn.value = d.path;
          const showHidden = $('.t-hidden', m).checked;
          const dirs = d.entries.filter((e) => e.dir && (showHidden || !e.name.startsWith('.'))).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
          pk.innerHTML = (d.path !== '/' ? `<div data-p="${esc(dirname(d.path))}">${svg('up')} ..</div>` : '') +
            dirs.map((e) => `<div data-p="${esc(join(d.path, e.name))}">${svg('folder')} ${esc(e.name)}</div>`).join('');
          pk.querySelectorAll('div[data-p]').forEach((el) => {
            el.ondblclick = () => load(el.dataset.p);
            el.onclick = () => { pk.querySelectorAll('div').forEach((x) => x.classList.remove('on')); el.classList.add('on'); dirIn.value = el.dataset.p; };
          });
        } catch (e) { pk.innerHTML = `<div style="color:var(--danger)">${esc(e.message)}</div>`; }
      };
      hostSel.onchange = () => load(hostSel.value === target.host && target.dir ? target.dir : '');
      $('.t-hidden', m).onchange = (e) => { LS.set('pickHidden', e.target.checked); load(dirIn.value); };
      dirIn.addEventListener('keydown', (e) => { if (e.key === 'Tab' || (e.key === 'Enter' && e.ctrlKey)) { e.preventDefault(); load(dirIn.value); } });
      dirIn.addEventListener('change', () => load(dirIn.value));
      load(target.dir);
    },
  });
  if (!res) return;
  LS.set('copyBg', res.bg); LS.set('copyLinks', res.links);
  await startJob({ op, src_host: src.host, items: src.paths, dst_host: res.host, dst_dir: res.dir, conflict: res.conflict, links: res.links, bg: res.bg });
  if (op === 'move' && S.clip && S.clip.op === 'move') S.clip = null;
}

// Auftrag auf dem Server starten und die Fortschrittsanzeige aktualisieren.
async function startJob(body) {
  try {
    await api('jobs', { json: body });
    if (body.bg) {
      // Auch ein noch offenes Auftragsfenster (ältere Aufträge) schließen
      S.jobsHidden = true;
      S.jobsHiddenIds = new Set([...serverJobs, ...uploads].map((j) => j.id));
      toast(t('Läuft im Hintergrund – Fortschritt unten in der Statusleiste'), 'ok');
    }
    pollJobs();
  } catch (e) { toast(e.message, 'err'); }
}

// Auswahl nach Rückfrage löschen.
async function deleteSel() {
  const p = AP();
  const sel = p.selected();
  if (!sel.length) return;
  const list = sel.slice(0, 8).map((e) => `<li>${esc(e.name)}${e.dir ? '/' : ''}</li>`).join('') + (sel.length > 8 ? `<li>${t('… und {n} weitere', { n: sel.length - 8 })}</li>` : '');
  const ok = await confirm_(t('Löschen'), `<p>${t('Auf <b>{host}</b> endgültig löschen (inkl. Inhalt von Ordnern)?', { host: esc(hostById(p.host)?.name) })}</p><ul>${list}</ul><p class="hint">${t('Das kann nicht rückgängig gemacht werden.')}</p>`, t('Löschen'), true);
  if (!ok) return;
  await startJob({ op: 'delete', src_host: p.host, items: sel.map((e) => e.full) });
  p.sel.clear();
}

// Ein Element umbenennen.
async function renameSel() {
  const p = AP();
  const [e] = p.selected();
  if (!e) return;
  const name = await prompt_(t('Umbenennen'), t('Neuer Name'), e.name, !e.dir);
  if (!name || name === e.name) return;
  if (name.includes('/')) return toast(t('Der Name darf kein „/“ enthalten'), 'err');
  try {
    const dst = join(dirname(e.full), name);
    await api('rename', { json: { host: p.host, src: e.full, dst } });
    p.sel.clear(); p.sel.add(dst); p.focus = dst;
    await p.refresh();
    refreshOthers(p, p.host, p.path);
  } catch (err) { toast(err.message, 'err'); }
}

// Neuen Ordner (isDir) oder neue leere Datei anlegen.
async function newItem(isDir) {
  const p = AP();
  const name = await prompt_(isDir ? t('Neuer Ordner') : t('Neue Datei'), t('Name'), isDir ? t('Neuer Ordner') : t('neue-datei.txt'), !isDir);
  if (!name) return;
  if (name.includes('/')) return toast(t('Der Name darf kein „/“ enthalten'), 'err');
  const path = join(p.path, name);
  try {
    await api(isDir ? 'mkdir' : 'touch', { json: { host: p.host, path } });
    p.sel.clear(); p.sel.add(path); p.focus = path;
    await p.refresh();
    refreshOthers(p, p.host, p.path);
  } catch (e) { toast(e.message, 'err'); }
}

// Auswahl herunterladen (mehrere Dateien zeitversetzt, damit der Browser nicht blockiert).
function downloadSel() {
  const p = AP();
  const sel = p.selected();
  sel.forEach((e, i) => setTimeout(() => {
    const a = document.createElement('a');
    a.href = 'api/download?' + qs({ host: p.host, path: e.full });
    a.download = '';
    document.body.appendChild(a); a.click(); a.remove();
  }, i * 400));
}

// Dialog für Berechtigungen (Haken ↔ Oktalwert).
async function chmodDialog() {
  const p = AP();
  const sel = p.selected();
  if (!sel.length) return;
  const m0 = sel[0].mode & 0o777;
  const who = [t('Besitzer'), t('Gruppe'), t('Andere')], what = [t('Lesen'), t('Schreiben'), t('Ausführen')];
  let grid = '<table style="border-collapse:collapse;margin:8px 0"><tr><td></td>' + what.map((w) => `<td style="padding:4px 12px;color:var(--muted)">${w}</td>`).join('') + '</tr>';
  who.forEach((w, wi) => {
    grid += `<tr><td style="padding:4px 12px 4px 0">${w}</td>`;
    what.forEach((_, bi) => {
      const bit = 1 << (8 - (wi * 3 + bi));
      grid += `<td style="text-align:center"><input type="checkbox" data-bit="${bit}" ${m0 & bit ? 'checked' : ''}></td>`;
    });
    grid += '</tr>';
  });
  grid += '</table>';
  const res = await modal({
    title: t('Berechtigungen'),
    body: `<p>${sel.length === 1 ? esc(sel[0].name) : t('{n} Elemente', { n: sel.length })}</p>${grid}
      <div class="frow"><div class="field"><label>${t('Oktal')}</label><input class="oct" value="${m0.toString(8).padStart(3, '0')}"></div></div>
      ${sel.some((e) => e.dir) ? `<label><input type="checkbox" class="rec"> ${t('Rekursiv (auch Inhalt der Ordner)')}</label>` : ''}`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Übernehmen'), cls: 'primary', default: true, value: (m) => ({ mode: $('.oct', m).value, recursive: !!$('.rec', m)?.checked }) }],
    onOpen: (m) => {
      const oct = $('.oct', m);
      const sync = () => { let v = 0; m.querySelectorAll('[data-bit]').forEach((c) => { if (c.checked) v |= +c.dataset.bit; }); oct.value = v.toString(8).padStart(3, '0'); };
      m.querySelectorAll('[data-bit]').forEach((c) => (c.onchange = sync));
      oct.oninput = () => { const v = parseInt(oct.value, 8) || 0; m.querySelectorAll('[data-bit]').forEach((c) => (c.checked = !!(v & +c.dataset.bit))); };
    },
  });
  if (!res) return;
  if (!/^[0-7]{3,4}$/.test(res.mode)) return toast(t('Ungültiger Oktalwert'), 'err');
  try { await api('chmod', { json: { host: p.host, paths: sel.map((e) => e.full), mode: res.mode, recursive: res.recursive } }); p.refresh(); }
  catch (e) { toast(e.message, 'err'); }
}

// Zwischenablage (Strg+C / Strg+X / Strg+V) – auch zwischen Rechnern
function clipSet(op) {
  const p = AP();
  const paths = selPaths(p);
  if (!paths.length) return;
  S.clip = { op, host: p.host, paths };
  toast(t(op === 'copy' ? '{n} Element(e) kopiert – im Ziel Strg+V / „Einfügen“' : '{n} Element(e) ausgeschnitten – im Ziel Strg+V / „Einfügen“', { n: paths.length }));
  S.panes.forEach((x) => x.render()); updateUI();
}
// Zwischenablage (Strg+C/X) in den aktuellen Ordner oder `dir` einfügen.
async function pasteClip(dir) {
  const p = AP();
  if (!S.clip || !p.host) return;
  const c = S.clip;
  await startJob({ op: c.op, src_host: c.host, items: c.paths, dst_host: p.host, dst_dir: dir || p.path, conflict: 'rename', links: LS.get('copyLinks', 'keep') });
  if (c.op === 'move') S.clip = null;
  S.panes.forEach((x) => x.render()); updateUI();
}

// Datei öffnen: Text -> Editor, Bild/Video/PDF -> Vorschau, sonst Download
const PREVIEW = /\.(png|jpe?g|gif|webp|svg|bmp|ico|mp4|webm|ogv|mp3|ogg|wav|flac|pdf)$/i;
// Datei öffnen: Archiv → Archivansicht, Bild/Video/Audio/PDF → Vorschau, sonst Editor.
async function openFile(p, e) {
  if (isArchive(e.name)) { openArchive(p, e); return; }
  if (S.desk && DA.open(p, e)) return;          // Desktop: Bild, PDF, Video und Musik im eigenen Fenster
  if (PREVIEW.test(e.name)) {
    const url = 'api/download?' + qs({ host: p.host, path: e.full, inline: 1 });
    const n = e.name.toLowerCase();
    let inner;
    if (/\.(mp4|webm|ogv)$/.test(n)) inner = `<video src="${url}" controls autoplay></video>`;
    else if (/\.(mp3|ogg|wav|flac)$/.test(n)) inner = `<audio src="${url}" controls autoplay></audio>`;
    else if (n.endsWith('.pdf')) inner = `<iframe src="${url}" style="width:100%;height:72vh;border:0;background:#fff"></iframe>`;
    else inner = `<img src="${url}" alt="">`;
    const btns = [{ label: t('Herunterladen'), left: true, action: () => { p.sel.clear(); p.sel.add(e.full); downloadSel(); return false; } }];
    if (IMG_RX.test(e.name)) btns.push({ label: t('Diaschau'), left: true, action: (m, close) => { close(null); slideshowPane(p, e.full); return false; } });
    btns.push({ label: t('Schließen'), cls: 'primary', default: true, value: null });
    modal({ title: e.name, cls: 'wide', body: `<div class="preview">${inner}</div>`, buttons: btns });
    return;
  }
  let d;
  try { d = await api('read?' + qs({ host: p.host, path: e.full })); }
  catch (err) {
    if (err.status === 415 || err.status === 413) {
      if (await confirm_(e.name, `<p>${esc(err.message)}.</p><p>${t('Auf den eigenen PC herunterladen?')}</p>`, t('Herunterladen'))) { p.sel.clear(); p.sel.add(e.full); downloadSel(); }
    } else toast(err.message, 'err');
    return;
  }
  openEditor(p, e, d.text);
}

// ------------------------------------------------------------------ Editor
const KW = {
  sh: 'if then else elif fi for while until do done case esac in function return exit local export source alias unset readonly shift break continue select time echo printf read cd test set declare eval exec trap wait',
  py: 'def class return if elif else for while in not and or is None True False import from as with try except finally raise pass break continue lambda yield global nonlocal async await del assert print self',
  js: 'function return if else for while do switch case break continue var let const new class extends this null undefined true false typeof instanceof in of try catch finally throw async await import export from default yield delete void static get set',
  c: 'int char void float double long short unsigned signed struct union enum typedef static extern const return if else for while do switch case break continue sizeof goto include define ifdef ifndef endif NULL true false bool auto',
  conf: 'true false yes no on off null',
};
// Sprache für die Syntaxfarben anhand des Dateinamens.
function langOf(name) {
  const n = name.toLowerCase();
  if (/\.(sh|bash|zsh|profile|bashrc)$|^\.?(bashrc|profile|bash_aliases)$/.test(n)) return 'sh';
  if (/\.py$/.test(n)) return 'py';
  if (/\.(js|mjs|cjs|ts|json|java|php|go|rs|css|scss)$/.test(n)) return 'js';
  if (/\.(c|h|cpp|hpp|cc|bas|bi|ino)$/.test(n)) return 'c';
  return 'conf';
}
// Einfache Syntaxfärbung per regulärem Ausdruck (Kommentare, Strings, Variablen, Zahlen, Schlüsselwörter).
function highlight(text, lang) {
  const kws = new Set((KW[lang] || '').split(' '));
  const slashCom = lang === 'js' || lang === 'c';
  const re = new RegExp([
    slashCom ? '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)' : '((?:^|(?<=\\s))#[^\\n]*)',
    '("(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\')',
    '(\\$\\{?[A-Za-z_][A-Za-z0-9_]*\\}?|\\$[0-9#?@*$!])',
    '(\\b(?:0x[0-9a-fA-F]+|\\d+(?:\\.\\d+)?)\\b)',
    '([A-Za-z_][A-Za-z0-9_]*)',
  ].join('|'), 'gm');
  let out = '', last = 0, m;
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index));
    const [t, com, str, vr, num, word] = m;
    if (com) out += `<span class="tk-com">${esc(com)}</span>`;
    else if (str) out += `<span class="tk-str">${esc(str)}</span>`;
    else if (vr) out += lang === 'sh' || lang === 'conf' ? `<span class="tk-var">${esc(vr)}</span>` : esc(vr);
    else if (num) out += `<span class="tk-num">${num}</span>`;
    else if (word) out += kws.has(word) ? `<span class="tk-kw">${word}</span>` : word;
    else out += esc(t);
    last = m.index + t.length;
    if (t.length === 0) re.lastIndex++;
  }
  return out + esc(text.slice(last));
}

// Text-Editor: eine durchsichtige <textarea> liegt über einer gefärbten <pre>-Ebene,
// die beim Tippen und Scrollen synchron gehalten wird.
// Zuletzt geöffnete Dateien des Editors (je Browser, neueste zuerst).
const ED_RECENT_MAX = 15;
function edRecent() { return LS.get('edRecent', []).filter((r) => r && r.host && r.path); }
function edRecentAdd(host, path) {
  LS.set('edRecent', [{ host, path }, ...edRecent().filter((r) => !(r.host === host && r.path === path))].slice(0, ED_RECENT_MAX));
}
// Fenster neu einlesen, die den Ordner `dir` auf Rechner `host` zeigen.
function refreshDir(host, dir) { S.panes.forEach((x) => { if (x.host === host && x.path === dir) x.refresh(); }); }

// Dateiauswahl für den Editor: mode 'open' (Datei wählen) oder 'save' (Ordner + Dateiname).
// Liefert {host, path} oder null.
async function filePick({ title, host, dir, name = '', mode = 'open' }) {
  const hostOpts = S.hosts.map((h) => `<option value="${esc(h.id)}" ${h.id === host ? 'selected' : ''}>${esc(h.name)}  (${esc(h.user)}@${esc(h.host)})</option>`).join('');
  let names = new Set();
  return modal({
    title,
    cls: 'wide fpick',
    body: `
      <div class="frow">
        <div class="field" style="flex:0 0 38%"><label>${t('Rechner')}</label><select class="fp-host">${hostOpts}</select></div>
        <div class="field"><label>${t('Ordner')}</label><input class="fp-dir" spellcheck="false" value="${esc(dir || '')}"></div>
      </div>
      <div class="flabel pk-head"><span>${mode === 'open' ? t('Datei wählen (Doppelklick öffnet):') : t('Ordner wählen (Doppelklick öffnet):')}</span><label class="pk-hidden"><input type="checkbox" class="fp-hidden" ${LS.get('pickHidden', false) ? 'checked' : ''}> ${t('Versteckte anzeigen')}</label></div>
      <div class="picker fp-list"></div>
      <div class="field"><label>${t('Dateiname')}</label><input class="fp-name" spellcheck="false" value="${esc(name)}" ${mode === 'save' ? 'autofocus data-selbase' : ''}></div>`,
    buttons: [
      { label: t('Abbrechen'), value: null },
      { label: mode === 'open' ? t('Öffnen') : t('Speichern'), cls: 'primary', default: true, action: async (m) => {
        const nm = $('.fp-name', m).value.trim();
        if (!nm) { toast(t('Bitte einen Dateinamen angeben'), 'err'); return false; }
        if (nm.includes('/')) { toast(t('Der Name darf kein „/“ enthalten'), 'err'); return false; }
        if (mode === 'save' && names.has(nm) && !(await confirm_(t('Speichern unter'), t('„{n}“ gibt es dort schon. Überschreiben?', { n: esc(nm) }), t('Überschreiben'), true))) return false;
        return true;
      }, value: (m) => ({ host: $('.fp-host', m).value, path: join($('.fp-dir', m).value.trim() || '/', $('.fp-name', m).value.trim()) }) },
    ],
    onOpen: (m) => {
      const hostSel = $('.fp-host', m), dirIn = $('.fp-dir', m), pk = $('.fp-list', m), nameIn = $('.fp-name', m);
      const load = async (path) => {
        pk.innerHTML = `<div>${t('Lade …')}</div>`;
        try {
          const d = await api('ls?' + qs({ host: hostSel.value, path: path || '~' }));
          dirIn.value = d.path;
          const showHidden = $('.fp-hidden', m).checked;
          const ents = d.entries.filter((e) => showHidden || !e.name.startsWith('.'))
            .sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name, 'de', { numeric: true })));
          names = new Set(d.entries.filter((e) => !e.dir).map((e) => e.name));
          pk.innerHTML = (d.path !== '/' ? `<div data-p="${esc(dirname(d.path))}" data-d="1">${svg('up')} ..</div>` : '') +
            ents.map((e) => `<div data-p="${esc(join(d.path, e.name))}" data-d="${e.dir ? 1 : ''}" class="${e.dir ? '' : 'fp-file ' + extClass(e.name, e.perms)}">${svg(e.dir ? 'folder' : 'file')} ${esc(e.name)}${e.dir ? '' : `<small>${fmtSize(e.size)}</small>`}</div>`).join('');
          pk.querySelectorAll('div[data-p]').forEach((el) => {
            const isDir = !!el.dataset.d;
            el.ondblclick = () => { if (isDir) load(el.dataset.p); else { nameIn.value = basename(el.dataset.p); m._default.click(); } };
            el.onclick = () => {
              pk.querySelectorAll('div').forEach((x) => x.classList.remove('on'));
              el.classList.add('on');
              if (!isDir) nameIn.value = basename(el.dataset.p);
            };
          });
        } catch (e) { pk.innerHTML = `<div style="color:var(--danger)">${esc(e.message)}</div>`; }
      };
      hostSel.onchange = () => load(hostSel.value === host && dir ? dir : '');
      $('.fp-hidden', m).onchange = (e) => { LS.set('pickHidden', e.target.checked); load(dirIn.value); };
      dirIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); load(dirIn.value); } }, true);
      load(dir);
    },
  });
}

// Leeren Editor öffnen (Werkzeugleiste, Alt+E); beim ersten Speichern wird nach Ort und Name gefragt.
// Alle offenen Dateien teilen sich ein Editorfenster mit Tabs. Jeder Tab ist ein vollständiger Editor (.ed-bg) mit
// eigenem Rückgängig-Verlauf, Suche, Vorschau und Skriptausgabe; sichtbar ist nur ED.cur, die anderen tragen .ed-off
// (unsichtbar statt entfernt, sonst verlieren Textfelder ihren Rückgängig-Verlauf). Lage und Zustand des Fensters
// übernimmt jeweils der nächste sichtbare Tab.
const ED = { list: [], cur: null };
function edShow(bg) {
  const cur = ED.cur;
  if (cur && cur.hidden) miniRestore(cur);
  if (cur !== bg) {
    if (cur && cur.isConnected) {
      const fs = cur.classList.contains('fs-on');
      ['left', 'top', 'width', 'height'].forEach((k) => (bg.style[k] = cur.style[k]));
      bg._no = cur._no || bg._no; bg._snap = cur._snap;
      if (cur.dataset.ws) bg.dataset.ws = cur.dataset.ws;
      cur.classList.add('ed-off');
      cur.classList.remove('fs-on', 'dt-act', 'ws-off');
      bg.classList.toggle('fs-on', fs);
    }
    ED.cur = bg;
  }
  bg.classList.remove('ed-off');
  fsButtons();
  areaFront(bg);
  areaSync();
  bg._shown();
  edTabs();
}
function edTabs() {
  const bg = ED.cur, box = bg && $('.ed-tabs', bg);
  if (!box) return;
  box.innerHTML = '';
  ED.list.forEach((x) => {
    const b = document.createElement('div'), f = x._file();
    b.className = 'ed-tab' + (x === bg ? ' on' : '') + (f.dirty ? ' dirty' : '');
    b.title = `${hostById(f.host)?.name || f.host}: ${f.path || f.name}`;
    b.innerHTML = `<span></span><button title="${t('Tab schließen')}">${svg('close')}</button>`;
    $('span', b).textContent = f.name;
    b.onpointerdown = (e) => { if (e.button === 0 && !e.target.closest('button')) { e.preventDefault(); edShow(x); } };
    b.onauxclick = (e) => { if (e.button === 1) { e.preventDefault(); x._close(); } };
    $('button', b).onclick = () => x._close();
    b.oncontextmenu = (e) => {
      e.preventDefault();
      popMenu(e, [['close', t('Tab schließen'), () => x._close()], ['close', t('Andere Tabs schließen'), async () => { for (const y of [...ED.list]) if (y !== x && !y._close()) break; edShow(x); }]]);
    };
    box.appendChild(b);
  });
  const add = document.createElement('button');
  add.className = 'ed-add'; add.title = t('Neue Datei in neuem Tab'); add.innerHTML = svg('plus'); add.onclick = editorNew;
  box.appendChild(add);
  $('.ed-tab.on', box)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function edStep(d) { const n = ED.list.length; if (n > 1) edShow(ED.list[(ED.list.indexOf(ED.cur) + d + n) % n]); }

function editorNew() {
  const p = AP();
  const host = p && p.host && !isRc(p.host) ? p.host : currentSshHost();
  if (!host) { toast(t('Kein Rechner ausgewählt'), 'err'); return; }
  openEditor({ host }, { name: t('Unbenannt') + '.txt', full: '', dir: p && p.host === host ? p.path : '' }, '');
}
function openEditor(p, e, text) {
  // Datei ist schon offen: ihren Tab zeigen
  const same = e.full && ED.list.find((x) => x._file().host === p.host && x._file().path === e.full);
  if (same) { edShow(same); return; }
  // Ein leerer, unberührter „Unbenannt“-Tab wird durch die geöffnete Datei ersetzt
  const blank = e.full && ED.cur && ED.cur._file().blank ? ED.cur : null;
  let hid = p.host;                              // Rechner der Datei
  let file = { name: e.name, full: e.full };     // wechselt bei „Öffnen“ / „Speichern unter“
  let lang = langOf(e.name);
  const fileDir = () => (file.full ? dirname(file.full) : e.dir || '');   // noch nie gespeichert: Ordner des Fensters
  if (file.full) edRecentAdd(hid, file.full);
  let size = LS.get('edSize', 19);
  let dirty = false;
  let findHits = [], findIdx = -1;
  const bg = document.createElement('div');
  bg.className = 'ed-bg';
  const tb = (id, icon, title) => `<button data-a="${id}" title="${title}">${svg(icon)}</button>`;
  bg.innerHTML = `<div class="ed">
    <div class="ed-head">
      <div class="ed-title"><span class="nm"></span><small></small></div>
    <div class="ed-tools">
      ${tb('open', 'open', t('Datei öffnen (Strg+O)'))}${tb('recent', 'history', t('Zuletzt geöffnet'))}${tb('save', 'save', t('Speichern (Strg+S)'))}${tb('saveas', 'saveas', t('Speichern unter … (Strg+Umschalt+S)'))}${tb('print', 'print', t('Drucken (Strg+P)'))}
      <div class="sep"></div>
      ${tb('undo', 'undo', t('Rückgängig (Strg+Z)'))}${tb('redo', 'redo', t('Wiederholen (Strg+Y)'))}
      <div class="sep"></div>
      ${tb('find', 'search', t('Suchen & Ersetzen (Strg+F)'))}${tb('copy', 'copy', t('Kopieren (Strg+C)'))}${tb('cut', 'cut', t('Ausschneiden (Strg+X)'))}${tb('paste', 'paste', t('Einfügen (Strg+V)'))}${tb('selall', 'selall', t('Alles markieren (Strg+A)'))}
      <div class="sep"></div>
      ${tb('more', 'more', t('Weitere'))}
      <div class="sep"></div>
      ${tb('note', 'note', t('Notizen'))}
      <div class="sep"></div>
      <span class="ed-runbox">${tb('run', 'play', t('Skript starten (F5)'))}${tb('stop', 'stop', t('Skript abbrechen (Umschalt+F5)'))}</span>
      <div class="sep"></div>
      ${tb('spell', 'spell', t('Rechtschreibprüfung an/aus'))}<span class="ed-pvbox">${tb('preview', 'eye', t('HTML-Vorschau an/aus'))}</span>
    </div>
      <button class="eb" data-a="menu" title="${t('Menü')}">${svg('vmore')}</button>
      ${winBtns()}
    </div>
    <div class="ed-tabs"></div>
    <div class="ed-find" hidden>
      <input type="text" class="f-q" placeholder="${t('Suchen')}" spellcheck="false">
      <button class="btn" data-a="fprev" title="${t('Vorheriger (Umschalt+Enter)')}">▲</button><button class="btn" data-a="fnext" title="${t('Nächster (Enter)')}">▼</button>
      <span class="cnt"></span>
      <input type="text" class="f-r" placeholder="${t('Ersetzen durch')}" spellcheck="false">
      <button class="btn" data-a="frep">${t('Ersetzen')}</button><button class="btn" data-a="frepall">${t('Alle ersetzen')}</button>
      <label><input type="checkbox" class="f-case"> ${t('Groß/klein')}</label>
      <button class="btn" data-a="fclose" title="${t('Schließen')}">✕</button>
    </div>
    <div class="ed-body">
      <div class="ed-gutter"><div class="gi"></div></div>
      <div class="ed-main">
        <div class="ed-layer"><div class="li"><div class="ed-curline"></div><pre class="ed-hl"></pre><pre class="ed-sp"></pre></div></div>
        <textarea spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off"></textarea>
      </div>
      <div class="ed-pv" hidden><iframe sandbox="allow-scripts allow-forms allow-modals allow-popups" referrerpolicy="no-referrer"></iframe></div>
    </div>
    <div class="ed-run" hidden>
      <div class="ed-run-head"><span class="ed-run-dot"></span><b class="ed-run-title"></b><span class="sp"></span>
        <button class="btn" data-a="run" title="${t('Erneut starten (F5)')}">▶ ${t('Start')}</button>
        <button class="btn danger" data-a="stop" title="${t('Abbrechen (Umschalt+F5)')}">■ ${t('Stopp')}</button>
        <button class="btn" data-a="runclose" title="${t('Ausgabe schließen')}">✕</button></div>
      <div class="ed-run-term"></div>
    </div>
    <div class="ed-foot"><span class="lines"></span><span class="mut pos"></span><span class="mut ed-lang"></span><span class="sp"></span>
      <span class="mut">${t('Größe')}</span><input type="range" min="10" max="32" value="${size}"><span class="szv">${size}px</span></div>
  </div>`;
  bg._shown = () => {};
  bg._file = () => ({ host: hid, path: file.full, name: file.name, dirty, blank: !file.full && !dirty && !ta.value });
  const at = ED.list.indexOf(ED.cur);
  ED.list.splice(at < 0 ? ED.list.length : at + 1, 0, bg);
  if (ED.cur) {
    if (ED.cur.hidden) miniRestore(ED.cur);
    if (S.desk) ED.cur.dataset.ws = '';            // Fenster kommt auf die aktuelle Arbeitsfläche
    bg.classList.add('ed-off');
  }
  areaMount(bg);
  const ed = $('.ed', bg), ta = $('textarea', bg), hl = $('.ed-hl', bg), li = $('.li', bg), cur = $('.ed-curline', bg), spl = $('.ed-sp', bg);
  const gut = $('.ed-gutter', bg), gi = $('.gi', bg), findBar = $('.ed-find', bg), fq = $('.f-q', bg), fr = $('.f-r', bg);
  ta.value = text;
  let big = text.length > 300000;

  const zsize = () => Math.round(size * ZF());   // Editorgröße × Seiten-Zoom
  const lineH = () => Math.round(zsize() * 1.9);
  const applySize = () => {
    const lh = lineH(), fs = zsize();
    [hl, ta, spl].forEach((x) => { x.style.fontSize = fs + 'px'; x.style.lineHeight = lh + 'px'; });
    gi.style.fontSize = fs + 'px'; gi.style.lineHeight = lh + 'px';
    cur.style.height = lh + 'px';
    $('.szv', bg).textContent = size + 'px';
    LS.set('edSize', size);
    renderAll();
  };
  let lastLines = -1;
  const renderGutter = (n, curLine) => {
    if (n !== lastLines) {
      gi.innerHTML = Array.from({ length: n }, (_, i) => `<div>${i + 1}</div>`).join('');
      gut.style.width = (String(n).length * zsize() * 0.62 + 30 * ZF()) + 'px';
      lastLines = n;
    }
    gi.querySelector('.cur')?.classList.remove('cur');
    gi.children[curLine]?.classList.add('cur');
  };
  const curLineNo = () => ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
  const renderHL = () => {
    const v = ta.value;
    let html = big ? esc(v) : highlight(v, lang);
    if (findHits.length && !big) html = markFind(v);
    hl.innerHTML = html + '\n ';
  };
  const markFind = (v) => {
    // Treffer markieren (Syntaxfarben dafür aus)
    let out = '', last = 0;
    findHits.forEach(([a, b], i) => { out += esc(v.slice(last, a)) + `<mark class="tk-find${i === findIdx ? ' on' : ''}">${esc(v.slice(a, b))}</mark>`; last = b; });
    return out + esc(v.slice(last));
  };
  const updCursor = () => {
    const ln = curLineNo();
    cur.style.top = ln * lineH() + 'px';
    const n = ta.value.split('\n').length;
    renderGutter(n, ln);
    $('.lines', bg).textContent = t('{n} Zeilen', { n });
    const col = ta.selectionStart - ta.value.lastIndexOf('\n', ta.selectionStart - 1);
    $('.pos', bg).textContent = t('Zeile {l}, Spalte {c}', { l: ln + 1, c: col });
  };
  const sync = () => {
    li.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    gi.style.transform = `translateY(${-ta.scrollTop}px)`;
  };
  const renderAll = () => { renderHL(); spRender(); updCursor(); sync(); };
  const setDirty = (v) => { dirty = v; $('.nm', bg).innerHTML = esc(file.name) + (v ? ' <span class="dirty">●</span>' : ''); edTabs(); };
  const canRun = () => !!RUN_LANGS[lang] && !isRc(hid);
  const isHtml = () => /\.x?html?$/i.test(file.name);
  // HTML-Vorschau rechts (abgeschotteter Rahmen; Bilder/CSS neben der Datei über /api/pv/<kennwort>/…)
  const PV = { on: false, tok: null, tokKey: '', timer: 0 };
  const pvBox = $('.ed-pv', bg), pvFrame = $('.ed-pv iframe', bg);
  const pvUpdate = async () => {
    if (!PV.on) return;
    let html = ta.value, base = '';
    if (file.full) {
      const key = hid + '\n' + file.full;
      if (!PV.tok || PV.tokKey !== key) {
        try { const r = await api('pvtoken', { json: { host: hid, path: file.full } }); PV.tok = r; PV.tokKey = key; }
        catch (err) { PV.tok = null; }
      }
      if (PV.tok) {
        const root = PV.tok.root.replace(/\/+$/, '');
        const rel = dirname(file.full).slice(root.length).split('/').filter(Boolean).map(encodeURIComponent).join('/');
        base = new URL(`api/pv/${PV.tok.token}/${rel ? rel + '/' : ''}`, location.href).href;
      }
    }
    if (base) {
      const tag = `<base href="${esc(base)}">`;
      html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
    }
    pvFrame.srcdoc = html;
  };
  const pvToggle = (on = !PV.on) => {
    PV.on = on;
    pvBox.hidden = !on;
    $('[data-a=preview]', bg).classList.toggle('on', on);
    if (on) pvUpdate(); else pvFrame.srcdoc = '';
    renderAll();
  };
  // Rechtschreibprüfung: rote Wellenlinien in einer eigenen Ebene über dem Text
  const SP = { on: LS.get('edSpell', false), timer: 0, words: [] };
  const spText = () => (/\.(x?html?|xml|svg)$/i.test(file.name) ? spellMaskHtml(ta.value) : ta.value);
  const spRender = () => { spl.innerHTML = SP.on && !big ? spellHtml(ta.value, SP.words) + '\n ' : ''; };
  const spRun = async () => {
    if (!SP.on || big) { SP.words = []; spRender(); return; }
    SP.words = await spellRun(spText());
    spRender();
  };
  const spSchedule = () => { clearTimeout(SP.timer); if (SP.on) SP.timer = setTimeout(spRun, 450); };
  const spToggle = () => {
    SP.on = !SP.on; LS.set('edSpell', SP.on);
    $('[data-a=spell]', bg).classList.toggle('on', SP.on);
    spellPrep(ta, SP.on);
    spRun();
  };
  // Kopf, Sprache und Start-Knöpfe an die aktuelle Datei anpassen
  const showFile = () => {
    $('.ed-title small', bg).textContent = `${hostById(hid)?.name || hid}: ${file.full || t('noch nicht gespeichert')}`;
    $('.ed-lang', bg).textContent = lang === 'conf' ? t('Text') : lang.toUpperCase();
    $('.ed-runbox', bg).hidden = !canRun();
    $('.ed-pvbox', bg).hidden = !isHtml();
    if (!isHtml() && PV.on) pvToggle(false);
    PV.tok = null;
    if (PV.on) pvUpdate();
    setDirty(dirty);
  };

  let hlTimer;
  ta.addEventListener('input', () => {
    setDirty(true);
    if (findHits.length) runFind(false);
    clearTimeout(hlTimer);
    if (big) hlTimer = setTimeout(renderHL, 150); else renderHL();
    if (SP.on) { SP.words = spellShift(SP.words, spText()); spRender(); spSchedule(); }
    if (PV.on) { clearTimeout(PV.timer); PV.timer = setTimeout(pvUpdate, 500); }
    updCursor(); sync();
  });
  ta.addEventListener('contextmenu', (ev) => spellMenu(ev, ta, SP.on ? SP.words : [], () => spRun()));
  ta.addEventListener('scroll', sync);
  ['keyup', 'click', 'select', 'focus'].forEach((ev) => ta.addEventListener(ev, updCursor));
  document.addEventListener('selectionchange', () => { if (document.activeElement === ta) updCursor(); });

  const exec = (cmd, val) => { ta.focus(); return document.execCommand(cmd, false, val); };
  const save = async (quiet) => {
    if (!file.full) return saveAs();
    try {
      await api('write', { json: { host: hid, path: file.full, text: ta.value } });
      setDirty(false);
      if (!quiet) toast(t('Gespeichert'), 'ok');
      refreshDir(hid, dirname(file.full));
      return true;
    } catch (err) { toast(err.message, 'err'); return false; }
  };
  // Andere Datei öffnen (Strg+O, Verlauf): bekommt einen eigenen Tab.
  const loadFile = async (h, path) => {
    const open = ED.list.find((x) => x._file().host === h && x._file().path === path);
    if (open) { edShow(open); return; }
    let d;
    try { d = await api('read?' + qs({ host: h, path })); }
    catch (err) { toast(err.message, 'err'); return; }
    openEditor({ host: h }, { name: basename(path), full: path }, d.text);
  };
  const openDlg = async () => {
    const r = await filePick({ title: t('Datei öffnen'), host: hid, dir: fileDir(), mode: 'open' });
    if (r) loadFile(r.host, r.path); else ta.focus();
  };
  const saveAs = async () => {
    const r = await filePick({ title: t('Speichern unter'), host: hid, dir: fileDir(), name: file.name, mode: 'save' });
    if (!r) { ta.focus(); return false; }
    try { await api('write', { json: { host: r.host, path: r.path, text: ta.value } }); }
    catch (err) { toast(err.message, 'err'); return false; }
    hid = r.host; file = { name: basename(r.path), full: r.path }; lang = langOf(file.name);
    edRecentAdd(hid, file.full);
    setDirty(false); showFile(); renderAll();
    refreshDir(hid, dirname(file.full));
    toast(t('Gespeichert als {n}', { n: file.full }), 'ok');
    ta.focus();
    return true;
  };
  const recentMenu = (ev) => {
    const list = edRecent().filter((r) => hostById(r.host) && !(r.host === hid && r.path === file.full));
    const items = list.map((r) => ['file', `${basename(r.path)}  —  ${hostById(r.host).name}: ${dirname(r.path)}`, () => loadFile(r.host, r.path)]);
    if (!items.length) items.push(['history', t('Noch keine weiteren Dateien'), () => {}]);
    else items.push('-', ['del', t('Verlauf löschen'), () => { LS.set('edRecent', file.full ? [{ host: hid, path: file.full }] : []); toast(t('Verlauf gelöscht')); }]);
    if (!ev || !ev.clientX) { const b = $('[data-a=recent]', bg).getBoundingClientRect(); ev = { clientX: b.left, clientY: b.bottom }; }
    popMenu(ev, items);
  };
  // Drucken: Text in einem unsichtbaren Rahmen mit Zeilennummern ausgeben.
  const print = () => {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
    document.body.appendChild(fr);
    const lines = ta.value.split('\n');
    const w = String(lines.length).length;
    const doc = fr.contentDocument;
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(file.name)}</title><style>
      body{font:9.5pt "DejaVu Sans Mono",Consolas,monospace;margin:0;color:#000}
      h1{font:bold 11pt sans-serif;margin:0 0 2px} .sub{font:8pt sans-serif;color:#555;margin-bottom:10px;border-bottom:1px solid #999;padding-bottom:4px}
      pre{margin:0;white-space:pre-wrap;word-break:break-all;tab-size:4} .n{color:#888;user-select:none}
      @page{margin:14mm}</style></head><body><h1>${esc(file.name)}</h1>
      <div class="sub">${esc(hostById(hid)?.name || '')}: ${esc(file.full)} · ${esc(new Date().toLocaleString(LOC))}</div>
      <pre>${lines.map((l, i) => `<span class="n">${String(i + 1).padStart(w, ' ')}  </span>${esc(l)}`).join('\n')}</pre></body></html>`);
    doc.close();
    setTimeout(() => {
      try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (err) { toast(err.message, 'err'); }
      setTimeout(() => fr.remove(), 1000);
    }, 100);
  };

  // Skript starten (F5): speichert vorher, läuft per SSH im Ordner der Datei mit PTY –
  // Ausgabe unten im Editor, Eingaben (input()) direkt dort. Abbrechen: Umschalt+F5.
  const runBox = $('.ed-run', bg);
  const RUN = { term: null, fit: null, ws: null, alive: false };
  const runFit = () => { try { RUN.fit && RUN.fit.fit(); } catch { /* */ } };
  const runState = (alive) => {
    RUN.alive = alive;
    runBox.classList.toggle('alive', alive);
    $('.ed-run [data-a=stop]', bg).disabled = !alive;
    $('.ed-tools [data-a=stop]', bg).disabled = !alive;
  };
  const runStart = async () => {
    if (!canRun()) { toast(t('Nur Python- (.py) und Shell-Skripte (.sh) lassen sich starten'), 'err'); return; }
    if (dirty && !(await save(true))) return;
    if (RUN.ws) { RUN.closing = true; try { RUN.ws.close(); } catch { /* */ } }
    runBox.hidden = false;
    if (!RUN.term) {
      RUN.term = new Terminal({ fontSize: Math.max(11, size - 3), fontFamily: '"DejaVu Sans Mono", Consolas, monospace', cursorBlink: true, scrollback: 5000, theme: termTheme(), convertEol: false });
      RUN.fit = new FitAddon.FitAddon();
      RUN.term.loadAddon(RUN.fit);
      RUN.term.open($('.ed-run-term', bg));
      RUN.term.attachCustomKeyEventHandler((ev) => {
        if (ev.type !== 'keydown') return true;
        if (ev.ctrlKey && ev.key.toLowerCase() === 'c' && RUN.term.hasSelection()) { termCopy(RUN.term.getSelection()); RUN.term.clearSelection(); return false; }
        if (ev.ctrlKey && ev.key.toLowerCase() === 'v') return false;
        return true;
      });
      RUN.term.onData((d) => { if (RUN.alive && RUN.ws && RUN.ws.readyState === 1) RUN.ws.send(JSON.stringify({ t: 'i', d })); });
      RUN.term.onResize(({ cols, rows }) => { if (RUN.alive && RUN.ws && RUN.ws.readyState === 1) RUN.ws.send(JSON.stringify({ t: 'r', c: cols, r: rows })); });
    } else RUN.term.reset();
    runFit();
    renderAll();
    $('.ed-run-title', bg).textContent = `${file.name} – ${hostById(hid)?.name || ''}`;
    const base = location.pathname.replace(/[^/]*$/, '');
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${base}api/term?` +
      qs({ host: hid, run: file.full, lang, cols: RUN.term.cols, rows: RUN.term.rows }));
    ws.binaryType = 'arraybuffer';
    RUN.ws = ws; RUN.closing = false;
    ws.onopen = () => { ws._opened = true; runState(true); ws.send(JSON.stringify({ t: 'r', c: RUN.term.cols, r: RUN.term.rows })); RUN.term.focus(); };
    ws.onmessage = (ev) => RUN.term.write(typeof ev.data === 'string' ? ev.data : new Uint8Array(ev.data));
    ws.onclose = () => { if (RUN.ws === ws) runState(false); };
    ws.onerror = () => { if (RUN.ws === ws && !ws._opened) { runState(false); RUN.term.write('\r\n\x1b[31m' + t('Start fehlgeschlagen') + '\x1b[0m\r\n'); } };
  };
  const runStop = () => {
    const ws = RUN.ws;
    if (!ws || !RUN.alive) return;
    // erst Strg+C (KeyboardInterrupt), nach 1,5 s Verbindung trennen (beendet den Prozess)
    try { ws.send(JSON.stringify({ t: 'i', d: '\x03' })); } catch { /* */ }
    setTimeout(() => {
      if (RUN.ws === ws && RUN.alive) {
        try { ws.close(); } catch { /* */ }
        RUN.term.write('\r\n\x1b[33m[' + t('abgebrochen') + ']\x1b[0m\r\n');
        runState(false);
      }
    }, 1500);
  };
  const runClose = () => {
    if (RUN.alive) runStop();
    runBox.hidden = true;
    renderAll(); ta.focus();
  };
  new ResizeObserver(runFit).observe(runBox);
  const onColors = () => { if (RUN.term) RUN.term.options.theme = termTheme(); };
  window.addEventListener('sfc-termcolors', onColors);

  // Diesen Tab schließen; true = geschlossen
  const close = () => {
    if (dirty || RUN.alive) edShow(bg);              // Rückfrage nur zu dem Tab, den man sieht
    if (dirty && !window.confirm(`${file.name}: ${t('Ungespeicherte Änderungen verwerfen?')}`)) return false;
    if (RUN.alive && !window.confirm(t('Das Skript läuft noch. Abbrechen und schließen?'))) return false;
    if (RUN.ws) { try { RUN.ws.close(); } catch { /* */ } }
    if (RUN.term) RUN.term.dispose();
    const i = ED.list.indexOf(bg);
    ED.list.splice(i, 1);
    if (ED.cur === bg) {
      const next = ED.list[Math.min(i, ED.list.length - 1)];
      if (next) edShow(next); else { ED.cur = null; if (bg.classList.contains('fs-on')) fsToggle(bg, null, false); }
    } else edTabs();
    clearTimeout(SP.timer); clearTimeout(PV.timer);
    miniDrop(bg);
    bg.remove();
    areaSync();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('sfc-termcolors', onColors);
    window.removeEventListener('sfc-zoom', onZoom);
    return true;
  };
  bg._close = close;
  bg._busy = () => dirty || !!RUN.alive;
  // Fensterknopf „Schließen“: alle Tabs, bei ungespeicherten jeweils mit Rückfrage
  bg._closeAll = () => { for (const x of [...ED.list]) if (!x._close()) return; };
  const onZoom = () => { lastLines = -1; applySize(); };
  window.addEventListener('sfc-zoom', onZoom);
  const paste = async () => {
    try { const tx = await navigator.clipboard.readText(); exec('insertText', tx); }
    catch { ta.focus(); toast(t('Zum Einfügen bitte Strg+V drücken (Browser erlaubt den Zugriff nur über die Tastatur)')); }
  };
  const gotoLine = async () => {
    const v = await prompt_(t('Gehe zu Zeile'), t('Zeilennummer'), String(curLineNo() + 1));
    const n = parseInt(v, 10);
    if (!n) return;
    const lines = ta.value.split('\n');
    const pos = lines.slice(0, Math.min(n, lines.length) - 1).reduce((a, l) => a + l.length + 1, 0);
    ta.focus(); ta.setSelectionRange(pos, pos);
    ta.scrollTop = Math.max(0, (n - 5) * lineH());
    updCursor();
  };

  // Suchen / Ersetzen
  const runFind = (jump = true) => {
    const q = fq.value;
    findHits = [];
    if (q) {
      const cs = $('.f-case', bg).checked;
      const hay = cs ? ta.value : ta.value.toLowerCase(), nd = cs ? q : q.toLowerCase();
      let i = hay.indexOf(nd);
      while (i >= 0 && findHits.length < 10000) { findHits.push([i, i + q.length]); i = hay.indexOf(nd, i + q.length); }
    }
    if (jump) {
      findIdx = findHits.findIndex(([a]) => a >= ta.selectionStart);
      if (findIdx < 0) findIdx = findHits.length ? 0 : -1;
    } else if (findIdx >= findHits.length) findIdx = findHits.length - 1;
    $('.cnt', bg).textContent = q ? (findHits.length ? t('{a} von {b}', { a: findIdx + 1, b: findHits.length }) : t('keine Treffer')) : '';
    renderHL();
    if (jump) showHit();
  };
  const showHit = () => {
    const h = findHits[findIdx];
    if (!h) return;
    ta.setSelectionRange(h[0], h[1]);
    const ln = ta.value.slice(0, h[0]).split('\n').length - 1;
    const top = ln * lineH();
    if (top < ta.scrollTop || top > ta.scrollTop + ta.clientHeight - lineH() * 2) ta.scrollTop = top - ta.clientHeight / 3;
    $('.cnt', bg).textContent = t('{a} von {b}', { a: findIdx + 1, b: findHits.length });
    renderHL(); updCursor(); sync();
  };
  const step = (d) => { if (!findHits.length) return runFind(); findIdx = (findIdx + d + findHits.length) % findHits.length; showHit(); };
  const openFind = () => {
    findBar.hidden = false;
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (sel && !sel.includes('\n')) fq.value = sel;
    fq.focus(); fq.select();
    runFind();
  };
  const closeFind = () => { findBar.hidden = true; findHits = []; findIdx = -1; renderHL(); ta.focus(); };
  const replaceOne = () => {
    const h = findHits[findIdx];
    if (!h) return runFind();
    ta.focus(); ta.setSelectionRange(h[0], h[1]);
    document.execCommand('insertText', false, fr.value);
    runFind();
    fq.focus();
  };
  const replaceAll = () => {
    if (!findHits.length) return;
    const v = ta.value;
    let out = '', last = 0;
    findHits.forEach(([a, b]) => { out += v.slice(last, a) + fr.value; last = b; });
    out += v.slice(last);
    const n = findHits.length;
    ta.focus(); ta.select();
    document.execCommand('insertText', false, out);
    runFind(false);
    toast(t('{n} ersetzt', { n }));
  };
  fq.addEventListener('input', () => runFind());
  $('.f-case', bg).onchange = () => runFind();

  const menu = (ev, items) => popMenu(ev, items);
  const actions = {
    close: () => bg._closeAll(), save: () => save(), find: openFind, open: openDlg, recent: recentMenu, saveas: saveAs, print,
    run: runStart, stop: runStop, runclose: runClose, fs: () => fsToggle(bg, null),
    min: () => miniAdd(bg, file.name, 'edit', 't-green', () => ta.focus()), spell: spToggle, preview: () => pvToggle(), fclose: closeFind, fnext: () => step(1), fprev: () => step(-1), frep: replaceOne, frepall: replaceAll,
    undo: () => exec('undo'), redo: () => exec('redo'),
    note: () => notesDialog({ text: ta.value.slice(ta.selectionStart, ta.selectionEnd) }),
    copy: () => { exec('copy'); }, cut: () => { exec('cut'); }, paste, selall: () => { ta.focus(); ta.select(); updCursor(); },
    more: (ev) => menu(ev, [
      ['line', t('Gehe zu Zeile …'), gotoLine, t('Strg+G')],
      ['search', t('Suchen & Ersetzen'), openFind, t('Strg+F')],
      ['plus', t('Schrift größer'), () => { size = Math.min(32, size + 1); $('input[type=range]', bg).value = size; applySize(); }],
      ['minus', t('Schrift kleiner'), () => { size = Math.max(10, size - 1); $('input[type=range]', bg).value = size; applySize(); }],
    ]),
    menu: (ev) => menu(ev, [
      ['open', t('Öffnen …'), openDlg, t('Strg+O')],
      ['history', t('Zuletzt geöffnet …'), () => recentMenu(ev)],
      ['save', t('Speichern'), () => save(), t('Strg+S')],
      ['saveas', t('Speichern unter …'), saveAs, t('Strg+Umschalt+S')],
      ['print', t('Drucken …'), print, t('Strg+P')],
      ...(canRun() ? ['-', ['play', t('Skript starten'), runStart, 'F5'], ['stop', t('Skript abbrechen'), runStop, t('Umschalt+F5')]] : []),
      '-',
      ...(file.full ? [['refresh', t('Neu laden (Änderungen verwerfen)'), async () => {
        if (dirty && !window.confirm(t('Ungespeicherte Änderungen verwerfen?'))) return;
        try { const d = await api('read?' + qs({ host: hid, path: file.full })); ta.focus(); ta.select(); document.execCommand('insertText', false, d.text); setDirty(false); } catch (err) { toast(err.message, 'err'); }
      }],
      ['download', t('Herunterladen'), () => { const a = document.createElement('a'); a.href = 'api/download?' + qs({ host: hid, path: file.full }); a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }]] : []),
      ...(isHtml() ? [['eye', t('HTML-Vorschau an/aus'), () => pvToggle()]] : []),
      ['spell', t('Rechtschreibprüfung an/aus'), spToggle],
      ['fullscreen', t('Vollbild ein/aus'), () => fsToggle(bg, null)],
      ['minimize', t('Minimieren'), actions.min, 'Alt+M'],
      '-',
      ['close', t('Tab schließen'), close, 'Esc'],
      ...(ED.list.length > 1 ? [['close', t('Alle Tabs schließen'), bg._closeAll]] : []),
    ]),
  };
  bg.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', (ev) => actions[b.dataset.a](ev)));
  bg.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('mousedown', (ev) => { if (b.closest('.ed-tools')) ev.preventDefault(); }));
  $('input[type=range]', bg).oninput = (ev) => { size = +ev.target.value; applySize(); };

  const onKey = (ev) => {
    if (!areaHasKeys(bg, ev)) return;                  // minimiert, ohne Fokus oder ein anderes Fenster liegt darüber
    if ($('#ctxmenu') && !$('#ctxmenu').hidden && ev.key === 'Escape') { hideCtx(); ev.stopPropagation(); return; }
    if (document.querySelector('.modal-bg')) return;   // Dialog darüber (z. B. Gehe zu Zeile)
    if (ev.target.closest && ev.target.closest('.tm-bg')) return; // Tasten im Terminal gehören dem Terminal
    const c = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
    const inRun = !!(ev.target.closest && ev.target.closest('.ed-run'));
    let handled = true;
    if (ev.key === 'F5' && ev.shiftKey) runStop();
    else if (ev.key === 'F5' && !c) runStart();
    else if (inRun && !(c && (k === 's' || k === 'o'))) handled = false;   // Tasten an das laufende Skript
    else if (c && ev.shiftKey && k === 's') saveAs();
    else if (c && k === 's') save();
    else if (c && k === 'o') openDlg();
    else if (c && k === 'p') print();
    else if (c && k === 'f') openFind();
    else if (c && k === 'h') { openFind(); fr.focus(); }
    else if (c && k === 'g') gotoLine();
    else if (c && k === 'y') exec('redo');
    else if (ev.altKey && !c && (ev.key === 'PageDown' || ev.key === 'PageUp')) edStep(ev.key === 'PageDown' ? 1 : -1);
    else if (ev.key === 'Escape') { if (!findBar.hidden) closeFind(); else close(); }
    else if (ev.key === 'Enter' && ev.target === fq) step(ev.shiftKey ? -1 : 1);
    else if (ev.key === 'Enter' && ev.target === fr) replaceOne();
    else if (ev.key === 'F3') step(ev.shiftKey ? -1 : 1);
    else handled = false;
    if (handled) { ev.preventDefault(); ev.stopPropagation(); }
  };
  document.addEventListener('keydown', onKey, true);

  ta.addEventListener('keydown', (ev) => {
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const s0 = ta.selectionStart, s1 = ta.selectionEnd;
      if (s0 !== s1 && ta.value.slice(s0, s1).includes('\n')) {
        // Block ein-/ausrücken
        const ls = ta.value.lastIndexOf('\n', s0 - 1) + 1;
        const block = ta.value.slice(ls, s1);
        const nb = ev.shiftKey ? block.replace(/^(\t| {1,4})/gm, '') : block.replace(/^/gm, '\t');
        ta.setSelectionRange(ls, s1);
        document.execCommand('insertText', false, nb);
        ta.setSelectionRange(ls, ls + nb.length);
      } else if (!ev.shiftKey) document.execCommand('insertText', false, '\t');
    } else if (ev.key === 'Enter' && !ev.ctrlKey) {
      // Einrückung der aktuellen Zeile übernehmen
      const ls = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1;
      const ind = ta.value.slice(ls).match(/^[\t ]*/)[0];
      ev.preventDefault();
      document.execCommand('insertText', false, '\n' + ind);
    }
  });

  bg.addEventListener('mousedown', (ev) => { if (ev.target === bg) bg._down = true; });
  bg.addEventListener('mouseup', (ev) => { if (ev.target === bg && bg._down && !isWin(bg)) close(); bg._down = false; });
  applySize();
  setDirty(false);
  showFile();
  runState(false);
  fsButtons();
  $('[data-a=spell]', bg).classList.toggle('on', SP.on);
  if (SP.on) { spellPrep(ta, true); spRun(); }
  bg._shown = () => { renderAll(); runFit(); ta.focus({ preventScroll: true }); };
  edShow(bg);
  if (blank) blank._close();
  ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0;
  updCursor();
}
const RUN_LANGS = { py: 'python3', sh: 'bash' };

// Drag & Drop
async function collectDropped(e) {
  // Einträge sofort holen – nach dem ersten await ist dataTransfer leer
  const files = [], dirs = [];
  const items = [...(e.dataTransfer.items || [])].filter((i) => i.kind === 'file').map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (items.length) {
    const walk = async (entry, prefix) => {
      if (entry.isFile) {
        const f = await new Promise((res, rej) => entry.file(res, rej));
        files.push({ file: f, rel: prefix + f.name });
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch, n = 0;
        do {
          batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          n += batch.length;
          for (const c of batch) await walk(c, prefix + entry.name + '/');
        } while (batch.length);
        if (!n) dirs.push(prefix + entry.name);
      }
    };
    for (const it of items) await walk(it, '');
  } else {
    [...(e.dataTransfer.files || [])].forEach((f) => files.push({ file: f, rel: f.name }));
  }
  return { files, dirs };
}

// Etwas wurde in ein Fenster gezogen: Dateien aus einem anderen Fenster → Kopieren-Dialog,
// Dateien vom eigenen PC → hochladen.
async function handleDrop(e, pane, targetDir) {
  const d = e.dataTransfer.getData('application/x-sfc');
  if (d) {
    const src = JSON.parse(d);
    if (src.host === pane.host && src.paths.every((x) => dirname(x) === targetDir)) return;
    transferDialog(e.shiftKey ? 'move' : 'copy', { host: src.host, paths: src.paths }, { host: pane.host, dir: targetDir });
    return;
  }
  // Dateien/Ordner vom eigenen PC (Explorer, Desktop, Dateimanager)
  const { files, dirs } = await collectDropped(e);
  if (files.length || dirs.length) uploadFiles(pane.host, targetDir, files, dirs);
}

// Dateien irgendwo ins Browserfenster ziehen → in das aktive Fenster einfügen
let dragDepth = 0;
// Hinweis-Fläche „Hier ablegen“ beim Ziehen von Dateien über das Browserfenster.
function dropOverlay(on) {
  let o = $('#dropOverlay');
  if (!on || S.desk) { if (!on) dragDepth = 0; if (o) o.hidden = true; return; }   // Desktop: Ziel ist das Fenster unter der Maus
  if (!o) { o = document.createElement('div'); o.id = 'dropOverlay'; document.body.appendChild(o); }
  const p = AP();
  const h = p && hostById(p.host);
  o.innerHTML = h
    ? `<div>${svg('upload')}<b>${t('Hier ablegen zum Einfügen')}</b><span>${esc(h.name)}: ${esc(p.path)}</span></div>`
    : `<div>${svg('upload')}<b>${t('Zuerst links einen Rechner öffnen')}</b></div>`;
  o.classList.toggle('bad', !h);
  o.hidden = false;
}
const isFileDrag = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files') && ![...e.dataTransfer.types].includes('application/x-sfc');
document.addEventListener('dragenter', (e) => { if (!isFileDrag(e)) return; dragDepth++; if (!e.target.closest || !e.target.closest('.list, .side-item, #dropSave')) dropOverlay(true); else { const o = $('#dropOverlay'); if (o) o.hidden = true; } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) dropOverlay(false); });
document.addEventListener('dragover', (e) => { if (isFileDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = AP()?.host ? 'copy' : 'none'; } });
document.addEventListener('drop', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dropOverlay(false);
  if (S.desk) { toast(t('Bitte in ein Dateifenster oder auf einen Rechner ziehen')); return; }
  const p = AP();
  if (!p || !p.host) { toast(t('Zuerst links einen Rechner öffnen'), 'err'); return; }
  if ($('#modalRoot').children.length || $('#areaRoot').children.length || e.target.closest?.('.aw')) return;
  handleDrop(e, p, p.path);
});
document.addEventListener('dragend', () => dropOverlay(false));

// ------------------------------------------------------------------ Hochladen
const uploads = [];   // clientseitige Aufträge
// Dateien hochladen. Fragt vorher nach, wenn Namen im Ziel schon existieren.
// files: [{file: File, rel: "unter/ordner/name"}], dirs: leere Ordner (relativ).
async function uploadFiles(host, dir, files, dirs = [], quiet = false) {
  if (!host) return;
  const top = [...new Set([...files.map((f) => f.rel.split('/')[0]), ...dirs.map((d) => d.split('/')[0])])];
  let ex;
  try { ex = await api('exists', { json: { host, dir, names: top } }); }
  catch (err) { toast(err.message, 'err'); return; }
  dir = ex.dir;
  const existing = ex.existing;
  let overwrite = false;
  if (existing.length) {
    const r = await modal({
      title: t('Bereits vorhanden'),
      body: `<p>${t('Im Ziel <b>{dir}</b> existiert bereits:', { dir: esc(dir) })}</p><ul>${existing.slice(0, 12).map((n) => `<li>${esc(n)}</li>`).join('')}${existing.length > 12 ? `<li>${t('… und {n} weitere', { n: existing.length - 12 })}</li>` : ''}</ul>
        <p class="hint">${t('Überschreiben: gleichnamige Dateien werden ersetzt, Ordner zusammengeführt.')}</p>`,
      buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Überspringen'), value: 'skip' }, { label: t('Überschreiben'), cls: 'primary danger', default: true, value: 'over' }],
    });
    if (!r) return;
    overwrite = r === 'over';
    if (!overwrite) {
      files = files.filter((f) => !existing.includes(f.rel.split('/')[0]));
      dirs = dirs.filter((d) => !existing.includes(d.split('/')[0]));
    }
  }
  if (!files.length && !dirs.length) return;
  for (const d of dirs) {
    try { await api('mkdir', { json: { host, path: join(dir, d), parents: true } }); } catch (err) { toast(err.message, 'err'); }
  }
  const total = files.reduce((a, f) => a + f.file.size, 0);
  const job = { id: 'up' + Date.now(), label: `${t('Hochladen')}: ${files.length === 1 ? files[0].rel : t('{n} Dateien', { n: files.length })} → ${hostById(host)?.name}`, state: 'running', total, done: 0, files: 0, errors: [], current: '', client: true };
  uploads.push(job);
  renderJobs();
  let base = 0;
  for (const f of files) {
    if (job.cancel) break;
    job.current = f.rel;
    try {
      await new Promise((res, rej) => {
        const x = new XMLHttpRequest();
        job.xhr = x;
        x.open('PUT', 'api/upload?' + qs({ host, dir, name: f.rel, overwrite: overwrite ? 1 : 0 }));
        x.setRequestHeader('X-SFC', '1');
        x.upload.onprogress = (ev) => { job.done = base + ev.loaded; renderJobs(); };
        x.onload = () => { if (x.status < 300) res(); else { let m = t('Fehler {n}', { n: x.status }); try { m = JSON.parse(x.responseText).error || m; } catch { /* */ } rej(new Error(m)); } };
        x.onerror = () => rej(new Error(t('Netzwerkfehler')));
        x.onabort = () => rej(new Error(t('abgebrochen')));
        x.send(f.file);
      });
      job.files++;
    } catch (err) { if (!job.cancel) job.errors.push(`${f.rel}: ${err.message}`); }
    base += f.file.size;
    job.done = base;
    renderJobs();
  }
  job.state = job.cancel ? 'cancelled' : job.errors.length ? 'error' : 'done';
  job.error = job.errors.length ? t('{n} Fehler', { n: job.errors.length }) : null;
  job.current = '';
  job.finished = Date.now() / 1000;
  if (job.state === 'error') { jobsFail(job); toast(job.label + ' – ' + job.errors[0], 'err'); }
  renderJobs();
  if (job.state === 'done' && !quiet) toast(t('Hochladen fertig'), 'ok');
  S.panes.forEach((p) => { if (p.host === host && (p.path === dir || dirname(p.path) === dir)) p.refresh(); });
  return job;
}
$('#fileInput').onchange = (e) => { const p = AP(); uploadFiles(p.host, p.path, [...e.target.files].map((f) => ({ file: f, rel: f.name }))); e.target.value = ''; };
$('#dirInput').onchange = (e) => { const p = AP(); uploadFiles(p.host, p.path, [...e.target.files].map((f) => ({ file: f, rel: f.webkitRelativePath || f.name }))); e.target.value = ''; };

// ------------------------------------------------------------------ Aufträge anzeigen
let serverJobs = [];
let pollTimer = null;
const seenDone = new Set();
// Erledigte Aufträge verschwinden nach kurzer Zeit von selbst aus der Liste, fehlgeschlagene bleiben stehen
// (bis „Liste leeren“). Install-Skripte bleiben ebenfalls, weil ihre Ausgabe hier abrufbar ist.
const JOB_KEEP = 5000;
const goneAt = new Map();      // id → Zeitpunkt, ab dem der erledigte Auftrag nicht mehr gezeigt wird
let goneTimer = 0;
function jobList() {
  const now = Date.now();
  let next = Infinity;
  const list = [...serverJobs, ...uploads].filter((j) => {
    if (j.state === 'running' || j.state === 'error' || j.op === 'script') return true;
    if (!goneAt.has(j.id)) goneAt.set(j.id, now + JOB_KEEP);
    const at = goneAt.get(j.id);
    if (at > now) next = Math.min(next, at);
    return at > now;
  });
  clearTimeout(goneTimer);
  if (next < Infinity) goneTimer = setTimeout(renderJobs, next - now + 50);
  return list;
}
// Aufträge vom Server abfragen; solange einer läuft, alle 0,6 s.
async function pollJobs() {
  clearTimeout(pollTimer);
  try {
    const d = await api('jobs');
    serverJobs = d.jobs;
  } catch { /* still */ }
  for (const j of serverJobs) {
    if (j.state !== 'running' && !seenDone.has(j.id)) {
      seenDone.add(j.id);
      afterJob(j);
    }
  }
  renderJobs();
  const running = serverJobs.some((j) => j.state === 'running');
  S.jobsRunning = running;
  if (running) pollTimer = setTimeout(pollJobs, 600);
}
// Nach Ende eines Auftrags betroffene Fenster aktualisieren und Meldung zeigen.
function afterJob(j) {
  if (j.started && Date.now() / 1000 - (j.finished || 0) > 30) { goneAt.set(j.id, 0); return; }  // alte Aufträge beim Laden nicht melden
  S.panes.forEach((p) => {
    if (!p.host) return;
    if ((p.host === j.src_host && p.path === j.src_dir) || (p.host === j.dst_host && p.path === j.dst_dir) ||
        (p.host === j.src_host && (j.refresh_dirs || []).includes(p.path))) p.refresh();
  });
  if (j.need) toast(j.label + ' – ' + t('Bitte Plan ansehen und bestätigen'));
  else if (j.state === 'done') toast(t('{x} fertig', { x: j.label.split(':')[0] }), 'ok');
  else if (j.state === 'error') { toast(j.label + ' – ' + (j.error || t('Fehler')), 'err'); jobsFail(j); }
}
// Fehlgeschlagen: Auftragsfenster öffnen, auch wenn der Auftrag im Hintergrund lief oder das Fenster zu war.
function jobsFail(j) { S.jobsHidden = false; S.jobsHiddenIds.delete(j.id); j.bg = false; }
// Andere Fenster, die denselben Ordner zeigen, aktualisieren.
function refreshOthers(src, host, path) {
  S.panes.forEach((p) => { if (p !== src && p.host === host && p.path === path) p.refresh(); });
}

// Aufträge kurz in der Statusleiste: laufende mit Fortschritt, sonst das zuletzt beendete (30 s lang).
function jobStatus(all) {
  const box = $('#jobinfo');
  const run = all.filter((j) => j.state === 'running');
  let html = '';
  if (run.length) {
    const j = run[run.length - 1];
    const tot = run.reduce((a, x) => a + (x.total || 0), 0), done = run.reduce((a, x) => a + (x.done || 0), 0);
    const pct = tot ? Math.min(100, (done / tot) * 100) : 0;
    const ind = !tot || run.some((x) => x.indeterminate);
    const more = run.length > 1 ? ` (+${run.length - 1})` : '';
    html = `⏵ ${esc(j.label)}${more}${j.current ? ' · ' + esc(j.current) : ''} <i class="sb-bar${ind ? ' ind' : ''}"><i style="width:${pct.toFixed(1)}%"></i></i>` +
      (tot ? ` ${pct.toFixed(0)} % · ${fmtSize(done)} / ${fmtSize(tot)}` : (j.files ? ' ' + t('{n} erledigt', { n: j.files }) : ''));
  } else {
    const last = all.filter((j) => j.finished).sort((a, b) => b.finished - a.finished)[0];
    if (last && Date.now() / 1000 - last.finished < 30) {
      html = last.state === 'done' ? `<span class="ok">✓</span> ${esc(last.label)} – ${t('Fertig')}`
        : `<span class="bad">✗</span> ${esc(last.label)} – ${esc(last.state === 'cancelled' ? t('Abgebrochen') : (last.error || t('Fehler')))}`;
      clearTimeout(S.jobInfoT);
      S.jobInfoT = setTimeout(() => jobStatus([...serverJobs, ...uploads]), 31000 - (Date.now() / 1000 - last.finished) * 1000);
    }
  }
  if (box.innerHTML !== html) box.innerHTML = html;
  box.title = run.length ? t('Aufträge anzeigen') : '';
}
$('#jobinfo').onclick = () => { S.jobsHidden = false; renderJobs(); };

// Auftragsliste unten rechts zeichnen.
function renderJobs() {
  const all = jobList();
  jobStatus(all);
  const box = $('#jobs');
  // Ausgeblendet: erst wieder zeigen, wenn ein neuer Auftrag dazukommt. Hintergrund-Aufträge (bg)
  // öffnen das Fenster nie von selbst – ein Klick auf den Fortschritt in der Statusleiste zeigt sie.
  if (all.some((j) => !j.bg && !S.jobsHiddenIds.has(j.id))) S.jobsHidden = false;
  else if (S.jobsHidden === undefined) S.jobsHidden = true;
  if (!all.length || S.jobsHidden) { box.hidden = true; return; }
  box.hidden = false;
  const running = all.filter((j) => j.state === 'running').length;
  let html = `<div class="jh">${running ? t('{n} Auftrag/Aufträge laufen', { n: running }) : t('Aufträge')}${running ? `<button class="btn" data-a="bg" title="${t('Fenster schließen, Aufträge laufen weiter – Fortschritt unten in der Statusleiste')}">${t('Im Hintergrund')}</button>` : `<button class="btn" data-a="clear">${t('Liste leeren')}</button>`}<button class="nbtn" data-a="hide" title="${t('Ausblenden')}">✕</button></div>`;
  for (const j of all.slice().reverse()) {
    const pct = j.total ? Math.min(100, (j.done / j.total) * 100) : 0;
    const ind = j.state === 'running' && (j.indeterminate || !j.total);
    let info = '';
    if (j.state === 'running') info = j.total ? t('{a} von {b}', { a: fmtSize(j.done), b: fmtSize(j.total) }) + ` (${pct.toFixed(0)} %)` : t('{n} erledigt', { n: j.files });
    else if (j.state === 'done') info = t('Fertig') + (j.total ? ' – ' + fmtSize(j.total) : '');
    else if (j.state === 'cancelled') info = t('Abgebrochen');
    else info = t('Fehler') + ': ' + (j.error || '');
    html += `<div class="job ${j.state}">
      <div class="jt"><div class="jl" title="${esc(j.label)}">${esc(j.label)}</div>${j.op === 'script' ? `<button class="btn" data-out="${j.id}">${t('Ausgabe')}</button>` : ''}${j.state === 'running' ? `<button class="btn" data-cancel="${j.id}">${t('Abbrechen')}</button>` : ''}</div>
      <div class="js">${esc(info)}${j.current ? ' · ' + esc(j.current) : ''}</div>
      <div class="bar ${ind ? 'ind' : ''}"><i style="width:${j.state === 'running' ? pct : 100}%"></i></div>
      ${j.errors && j.errors.length ? `<div class="errs">${esc(j.errors.slice(0, 50).join('\n'))}</div>` : ''}
    </div>`;
  }
  box.innerHTML = html;
  const clr = box.querySelector('[data-a=clear]'), toBg = box.querySelector('[data-a=bg]');
  if (clr) clr.onclick = async () => {
    await api('jobs/clear', { json: {} }).catch(() => {});
    for (let i = uploads.length - 1; i >= 0; i--) if (uploads[i].state !== 'running') uploads.splice(i, 1);
    pollJobs();
  };
  const hide = () => { S.jobsHidden = true; S.jobsHiddenIds = new Set([...serverJobs, ...uploads].map((j) => j.id)); renderJobs(); };
  box.querySelector('[data-a=hide]').onclick = hide;
  if (toBg) toBg.onclick = () => { hide(); toast(t('Läuft im Hintergrund – Fortschritt unten in der Statusleiste')); };
  box.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.cancel;
    const u = uploads.find((x) => x.id === id);
    if (u) { u.cancel = true; u.xhr && u.xhr.abort(); return; }
    api(`jobs/${id}/cancel`, { json: {} }).then(() => pollJobs());
  }));
  box.querySelectorAll('[data-out]').forEach((b) => (b.onclick = () => scriptOutWin(b.dataset.out, serverJobs.find((j) => j.id === b.dataset.out)?.label || 'Install')));
  // Laufen keine Aufträge mehr, schließt sich das Fenster nach 5 s von selbst (Maus darüber oder Fehler = offen lassen)
  clearTimeout(S.jobsAutoHide);
  if (!running && !all.some((j) => j.state === 'error')) S.jobsAutoHide = setTimeout(function tick() {
    if ([...serverJobs, ...uploads].some((j) => j.state === 'running')) return;
    if (box.matches(':hover')) { S.jobsAutoHide = setTimeout(tick, 1500); return; }
    hide();
  }, 5000);
}

// ------------------------------------------------------------------ Kontextmenü
function ctxMenu(ev, pane, entry) {
  setActive(pane.idx);
  const n = pane.sel.size;
  const items = [];
  if (entry) {
    const arch = !entry.dir && n === 1 && isArchive(entry.name) && !isRc(pane.host);
    items.push(['open', entry.dir ? t('Öffnen') : arch ? t('Archiv öffnen (Inhalt anzeigen)') : t('Öffnen / Bearbeiten'), () => pane.activate(entry), 'Enter']);
    if (arch) {
      items.push(['unpack', t('Hier entpacken'), () => quickExtract(pane, entry, 'here')]);
      items.push(['unpack', t('Entpacken in „{d}“', { d: archBase(entry.name) }), () => quickExtract(pane, entry, 'sub')]);
      items.push(['unpack', t('Entpacken nach …'), () => extractDialog(pane, entry, [])]);
    }
    if (pane.search) items.push(['folder', t('Ordner anzeigen'), () => pane.open(dirname(entry.full))]);
    items.push('-');
    items.push(['copy', t('Kopieren nach …'), () => transferFromPane('copy'), 'F5']);
    items.push(['move', t('Verschieben nach …'), () => transferFromPane('move'), 'F6']);
    items.push(['copy', t('In Zwischenablage kopieren'), () => clipSet('copy'), t('Strg+C')]);
    items.push(['cut', t('Ausschneiden'), () => clipSet('move'), t('Strg+X')]);
    if (S.clip && entry.dir && n === 1) items.push(['paste', t('In diesen Ordner einfügen'), () => pasteClip(entry.full)]);
    items.push('-');
    if (n === 1) items.push(['rename', t('Umbenennen'), renameSel, 'F2']);
    const rc = isRc(pane.host);
    if (entry.dir && n === 1 && !rc) items.push(['term', t('Terminal in diesem Ordner'), () => termNew(pane.host, entry.full)]);
    if (entry.dir && n === 1) items.push(['slides', t('Diaschau dieses Ordners'), () => slideshowDir(pane.host, entry.full)]);
    if (entry.dir && n === 1) items.push(['star', t('Als Favorit hinzufügen …'), () => favAdd(pane.host, entry.full)]);
    if (!entry.dir && IMG_RX.test(entry.name)) items.push(['slides', t('Diaschau ab diesem Bild'), () => slideshowPane(pane, entry.full)]);
    if (!rc) items.push(['lock', t('Berechtigungen …'), chmodDialog]);
    if (!rc) items.push(['pack', t('Packen (Archiv erstellen) …'), packDialog]);
    items.push(['pack', t('Drop Save (ins verschlüsselte 7z-Archiv)'), () => dsFromPane(pane)]);
    if (!(rc && entry.dir)) items.push(['download', entry.dir && n === 1 ? t('Herunterladen (.tar.gz)') : t('Herunterladen'), downloadSel]);
    items.push('-');
    items.push(['del', t('Löschen'), deleteSel, t('Entf'), 'danger']);
  } else {
    if (S.clip) items.push(['paste', t('Einfügen'), () => pasteClip(), t('Strg+V')]);
    items.push(['newfolder', t('Neuer Ordner'), () => newItem(true), 'F7']);
    items.push(['newfile', t('Neue Datei'), () => newItem(false)]);
    items.push(['upload', t('Dateien hochladen …'), () => $('#fileInput').click()]);
    items.push(['upload', t('Ordner hochladen …'), () => $('#dirInput').click()]);
    items.push('-');
    items.push(['refresh', t('Aktualisieren'), () => pane.refresh(), t('Strg+R')]);
    if (!isRc(pane.host)) items.push(['term', t('Terminal hier öffnen'), () => termNew(pane.host, pane.path)]);
    if (pane.visible.some((x) => !x.dir && IMG_RX.test(x.name))) items.push(['slides', t('Diaschau'), () => slideshowPane(pane)]);
    if (pane.host && pane.path) items.push(['star', t('Diesen Ordner als Favorit hinzufügen …'), () => favAdd(pane.host, pane.path)]);
    if (otherPane()) items.push(['swap', t('Gleichen Ordner im anderen Fenster'), () => { const o = otherPane(); if (o.host !== pane.host) o.setHost(pane.host, pane.path); else o.open(pane.path); }]);
  }
  popMenu(ev, items);
}
// Menü an der Mausposition. items: [icon, text, funktion, tastenkürzel?, css-klasse?] oder "-".
function popMenu(ev, items) {
  const m = $('#ctxmenu');
  m.innerHTML = '';
  for (const it of items) {
    if (it === '-') { m.appendChild(document.createElement('hr')); continue; }
    const [ic, label, fn, kbd, cls] = it;
    const b = document.createElement('button');
    if (cls) b.className = cls;
    b.innerHTML = `${svg(ic)}<span>${esc(label)}</span>${kbd ? `<kbd>${kbd}</kbd>` : ''}`;
    b.onclick = () => { hideCtx(); fn(); };
    m.appendChild(b);
  }
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(ev.clientX, innerWidth - r.width - 6) + 'px';
  m.style.top = Math.min(ev.clientY, innerHeight - r.height - 6) + 'px';
}
// Kontextmenü schließen.
function hideCtx() { $('#ctxmenu').hidden = true; }
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctxmenu')) hideCtx(); });
window.addEventListener('blur', hideCtx);

// ------------------------------------------------------------------ Notizen
// Klassischer Notizzettel: schwarz auf gelb als Vorgabe, Schriftgröße und Farben je Notiz.
// „Verschlüsselt“ = der Text wird auf dem Server mit einem eigenen Passwort verschlüsselt
// gespeichert (das Passwort selbst wird nicht gespeichert, nur hier im Fenster gemerkt).
// ------------------------------------------------------------------ Rechtschreibprüfung (Editor, Notizen)
// Der Server prüft mit hunspell/aspell (Sprache: Config → Allgemein); Ergebnisse je Wort im Speicher.
// Ohne Wörterbuch auf dem Server (oder Einstellung „Browser“) prüft der Browser selbst.
const SPELL = { lang: null, langs: [], cache: new Map(), ignore: new Set(), busy: null };
async function spellInit(force = false) {
  if (SPELL.lang !== null && !force) return SPELL.lang;
  try { const d = await api('spell/langs'); SPELL.langs = d.langs; if (d.lang !== SPELL.lang) SPELL.cache.clear(); SPELL.lang = d.lang || 'browser'; }
  catch { SPELL.lang = 'browser'; }
  return SPELL.lang;
}
// Wörter im Text (ohne Bezeichner, Dateinamen, GROSSBUCHSTABEN, camelCase, Zahlen)
function spellTokens(text) {
  const out = [];
  const rx = /\p{L}[\p{L}\p{M}'’-]*/gu;
  let m;
  while ((m = rx.exec(text)) && out.length < 50000) {
    let w = m[0].replace(/['’-]+$/, '');
    const a = m.index, b = a + w.length;
    if (w.length < 2 || w.length > 60) continue;
    const pv = text[a - 1] || ' ', nx = text[b] || ' ', nx2 = text[b + 1] || ' ';
    if (/[\w@/\\$&#%]/.test(pv) || /[\w@/\\$&#%]/.test(nx)) continue;
    if (pv === '.' && /\w/.test(text[a - 2] || '')) continue;
    if (nx === '.' && /\w/.test(nx2)) continue;
    if (w === w.toUpperCase() || /\p{Ll}\p{Lu}/u.test(w) || /^\p{Lu}{2}/u.test(w)) continue;
    out.push({ w, a, b });
  }
  return out;
}
// HTML/XML: Tags, Kommentare, <script>/<style> und &Entitäten nicht prüfen (Positionen bleiben gleich)
const spellMaskHtml = (text) => text.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->|<[^>]*>|&#?\w+;/gi, (m) => m.replace(/[^\n]/g, ' '));
const spellBad = (w) => !SPELL.ignore.has(w) && Array.isArray(SPELL.cache.get(w));
function spellMarks(text) { return spellTokens(text).filter((x) => spellBad(x.w)); }
const spellShift = (_old, text) => spellMarks(text);
// Unbekannte Wörter prüfen lassen, danach die Fehlerstellen liefern.
async function spellRun(text) {
  const lang = await spellInit();
  if (lang === 'browser') return [];
  const todo = [...new Set(spellTokens(text).map((x) => x.w))].filter((w) => !SPELL.cache.has(w));
  for (let i = 0; i < todo.length; i += 3000) {
    const part = todo.slice(i, i + 3000);
    try {
      const r = await api('spell', { json: { lang, words: part } });
      part.forEach((w) => SPELL.cache.set(w, r.bad[w] || null));
    } catch (err) { statusFlash(err.message, 'err'); return []; }
  }
  return spellMarks(text);
}
function spellHtml(text, marks) {
  let out = '', last = 0;
  for (const m of marks) { out += esc(text.slice(last, m.a)) + `<span class="sp-bad">${esc(text.slice(m.a, m.b))}</span>`; last = m.b; }
  return out + esc(text.slice(last));
}
// Browser-Prüfung als Ersatz (Sprache per lang-Attribut; Chrome nimmt dafür seine eigenen Einstellungen)
async function spellPrep(ta, on) {
  const lang = await spellInit();
  ta.spellcheck = !!on && lang === 'browser';
  ta.lang = on && lang !== 'browser' ? lang.replace('_', '-') : LANG;
}
// Rechtsklick auf ein rot unterstrichenes Wort: Vorschläge, ins Wörterbuch, ignorieren.
function spellMenu(ev, ta, marks, after) {
  if (!marks.length) return;
  const pos = ta.selectionStart;
  const m = marks.find((x) => pos >= x.a && pos <= x.b);
  if (!m || ta.value.slice(m.a, m.b) !== m.w) return;
  ev.preventDefault();
  const sugg = SPELL.cache.get(m.w) || [];
  const put = (s) => { ta.focus(); ta.setSelectionRange(m.a, m.b); document.execCommand('insertText', false, s); };
  popMenu(ev, [
    ...(sugg.length ? sugg.map((s) => ['spell', s, () => put(s)]) : [['spell', t('Keine Vorschläge'), () => {}]]),
    '-',
    ['plus', t('„{w}“ ins Wörterbuch', { w: m.w }), async () => {
      try { await api('spell/add', { json: { word: m.w } }); SPELL.cache.set(m.w, null); after(); toast(t('Ins Wörterbuch aufgenommen'), 'ok'); }
      catch (err) { toast(err.message, 'err'); }
    }],
    ['eye', t('Ignorieren (bis zum Neuladen)'), () => { SPELL.ignore.add(m.w); after(); }],
  ]);
}

// ------------------------------------------------------------------ Minimieren (Editor, Notizen)
// Minimierte Fenster erscheinen links oben in der Seitenleiste (über den Rechnern); Klick oder Alt+M holt sie zurück.
const MINI = { list: [] };
const areaTop = () => [...$('#areaRoot').children].filter((c) => !c.hidden && !c.classList.contains('ed-off')).sort((a, b) => b.style.zIndex - a.style.zIndex)[0] || null;
// Editor/Notizen als frei verschiebbare Fenster (Config → Allgemein, LS areaWin) statt fest im Explorer-Bereich.
// Ein Fenster (.aw) liegt in #floatRoot wie Belegung oder Info; Lage und Größe je Art in LS awGeo.
// Mit dem virtuellen Desktop starten? (Config → Allgemein, LS startView: last | desk | classic)
const startDesk = () => ({ desk: true, classic: false })[LS.get('startView', 'last')] ?? LS.get('desk', false);
const areaAsWin = () => S.desk || LS.get('areaWin', false);
const isWin = (bg) => bg.classList.contains('aw');
// Nach vorn holen: Reihenfolge allein über z-index (FW.z zählt hoch), egal ob angedockt oder als Fenster.
// Angedockte liegen in #areaRoot; body.area-front hebt den ganzen Bereich über die schwebenden Fenster.
function areaFront(bg) {
  bg.style.zIndex = ++FW.z;
  document.body.classList.toggle('area-front', bg.parentNode === $('#areaRoot'));
  if (S.desk) DT.front(bg);
}
// Beliebiges Fenster (.ed-bg, .nt-bg, .fw) sichtbar machen und nach vorn holen.
function winRaise(bg) {
  if (bg.hidden) { miniRestore(bg); return; }
  areaFront(bg);
  if (bg._focus) { bg._focus(); return; }
  const ta = $('textarea', bg);
  if (ta && !ta.disabled) ta.focus(); else if (bg.tabIndex === -1) bg.focus();
}
// Gehört ein Tastendruck diesem Editor/Notizfenster? Fenster: nur mit Fokus darin; angedockt: das oberste.
function areaHasKeys(bg, ev) {
  if (bg.hidden || bg.classList.contains('ed-off')) return false;
  if (isWin(bg)) return bg.contains(ev.target);
  return bg === areaTop() && !ev.target.closest?.('.aw, .fw');
}
const areaKind = (bg) => ['nt', 'wd', 'dk'].find((k) => bg.classList.contains(k + '-bg')) || 'ed';
// Lage und Größe eines Fensters (.aw) wie zuletzt gemerkt, sonst mittig
function awPlace(bg) {
  const kind = areaKind(bg);
  const g = LS.get('awGeo', {})[kind] || { w: Math.min((kind === 'dk' ? 1180 : 1000) * ZF(), innerWidth * (kind === 'dk' ? 0.94 : 0.8)), h: Math.min(680 * ZF(), innerHeight * 0.8) };
  const w = Math.min(g.w, innerWidth - 8), h = Math.min(g.h, innerHeight - 8);
  const x = g.x ?? (innerWidth - w) / 2, y = g.y ?? (innerHeight - h) / 2;
  Object.assign(bg.style, { width: w + 'px', height: h + 'px', left: Math.max(0, Math.min(innerWidth - w, x)) + 'px', top: Math.max(0, Math.min(innerHeight - h, y)) + 'px' });
}
function areaMount(bg) {
  const win = areaAsWin();
  bg.classList.toggle('aw', win);
  if (!win) {
    ['left', 'top', 'width', 'height'].forEach((k) => (bg.style[k] = ''));
    if (bg.parentNode !== $('#areaRoot')) $('#areaRoot').appendChild(bg);
    if (!bg.hidden && !bg.classList.contains('ed-off')) areaFront(bg);
    areaSync();
    return;
  }
  const kind = areaKind(bg);
  if (bg.parentNode !== floatRoot()) {
    awPlace(bg);
    floatRoot().appendChild(bg);
    areaSync();
  }
  if (!bg.classList.contains('ed-off')) areaFront(bg);
  if (bg._aw) return;
  bg._aw = true;
  bg.tabIndex = -1;         // Klick irgendwo ins Fenster gibt ihm den Tastaturfokus
  bg.addEventListener('pointerdown', () => areaFront(bg), true);
  const keep = () => {
    if (!isWin(bg) || bg.hidden || bg.classList.contains('ed-off') || !bg.isConnected || bg.classList.contains('fs-on')) return;
    LS.set('awGeo', { ...LS.get('awGeo', {}), [kind]: { x: bg.offsetLeft, y: bg.offsetTop, w: bg.offsetWidth, h: bg.offsetHeight } });
  };
  dragWin(bg, $('.ed-head, .nt-head, .wd-head', bg), 'button, input, select', () => isWin(bg) && !bg.classList.contains('fs-on'), keep);
  let timer = 0;
  new ResizeObserver(() => {
    bg.classList.toggle('narrow', isWin(bg) && bg.offsetWidth < 960 * ZF());   // Werkzeuge in eine zweite Zeile
    clearTimeout(timer); timer = setTimeout(keep, 300);
  }).observe(bg);
}
// Nach dem Umschalten in der Config alle offenen Editor-/Notizfenster umsetzen (Text und Zustand bleiben).
function areaRemount() { document.querySelectorAll('.ed-bg, .nt-bg, .wd-bg, .dk-bg').forEach(areaMount); areaSync(); }
function areaSync() {
  const top = areaTop();
  $('#areaRoot').classList.toggle('idle', !top);
  if (!top) document.body.classList.remove('area-front');
}
function miniRender() {
  const box = $('#minibar');
  box.innerHTML = '';
  MINI.list.forEach((m) => {
    const b = document.createElement('button');
    b.className = 'side-item mini-item ' + (m.cls || '');
    b.title = t('Wiederherstellen (Alt+M)');
    b.innerHTML = `${svg(m.icon)}<span class="hn">${esc(m.label)}</span>`;
    b.onclick = () => miniRestore(m.bg);
    box.appendChild(b);
  });
  box.hidden = !MINI.list.length;
  areaSync();
}
function miniAdd(bg, label, icon, cls, onRestore) {
  if (bg.hidden) return;
  if (bg.classList.contains('fs-on')) fsToggle(bg, null, false);
  hideCtx();
  bg.hidden = true;
  MINI.list.push({ bg, label, icon, cls, onRestore });
  miniRender();
  if (bg.contains(document.activeElement)) document.activeElement.blur();
}
function miniRestore(bg) {
  const m = MINI.list.find((x) => x.bg === bg);
  if (!m) return;
  MINI.list = MINI.list.filter((x) => x !== m);
  // Terminal über die ganze Breite verdeckt den Bereich → angedockt zeigen
  const area = !bg.classList.contains('fw');
  if (area && !areaAsWin() && TERM.el && !TERM.el.hidden) {
    if (TERM.el.classList.contains('fs-on')) fsToggle(TERM.el, null, false);
    if (TERM.mode === 'max') { TERM.mode = 'dock'; LS.set('tmMode2', 'dock'); termLayout(); }
  }
  bg.hidden = false;
  if (area) areaMount(bg); else areaFront(bg);      // nach vorn holen
  miniRender();
  if (m.onRestore) setTimeout(m.onRestore, 0);
}
function miniDrop(bg) { const n = MINI.list.length; MINI.list = MINI.list.filter((x) => x.bg !== bg); if (n !== MINI.list.length) miniRender(); }
// Alt+M: oberstes Fenster minimieren – ist keins offen, das zuletzt minimierte zurückholen.
function miniHotkey() {
  const w = document.activeElement?.closest('.aw, .fw') || (!areaTop() && !MINI.list.length && document.querySelector('.aw:not([hidden]):not(.ed-off)'));
  if (w) { $('[data-a=min]', w).click(); return; }
  const top = areaTop();
  if (top && $('#areaRoot').getClientRects().length) { const b = $('[data-a=min]', top); if (b) b.click(); }
  else if (MINI.list.length) miniRestore(MINI.list[MINI.list.length - 1].bg);
}

const NOTE_DEF = { fg: '#000000', bg: '#ffeb3b', size: 18 };
const NOTE_PRESETS = [['#000000', '#ffeb3b'], ['#ffeb3b', '#000000'], ['#000000', '#ffffff'], ['#ffffff', '#1e1e1e'], ['#000000', '#a5d6a7'], ['#000000', '#90caf9'], ['#000000', '#f48fb1']];

async function notesDialog(opts = {}) {
  if ($('.nt-bg')) { winRaise($('.nt-bg')); return; }
  let notes = [];
  let cur = null;          // aktuell bearbeitete Notiz (Kopie mit text/pw)
  let dirty = false;
  const bg = document.createElement('div');
  bg.className = 'nt-bg';
  bg.innerHTML = `<div class="nt">
    <div class="nt-head">${svg('note').replace('<svg', '<svg style="width:22px;height:22px;fill:#ffeb3b"')}<h2>${t('Notizen')}</h2><span class="sp"></span>
      ${winBtns()}</div>
    <div class="nt-wrap">
      <div class="nt-list"><button class="btn primary add" data-a="new">+ ${t('Neue Notiz')}</button><div class="items"></div></div>
      <div class="nt-edit">
        <div class="nt-tools">
          <input class="txt n-title" placeholder="${t('Titel')}" spellcheck="false">
          <div class="fsz" title="${t('Schriftgröße')}"><div class="fb"><button data-d="-1">−</button><b class="n-szv">18</b><button data-d="1">+</button></div></div>
          <label title="${t('Schriftfarbe')}">${t('Schrift')} <input type="color" class="n-fg"></label>
          <label title="${t('Hintergrundfarbe')}">${t('Hintergrund')} <input type="color" class="n-bg"></label>
          <span class="presets">${NOTE_PRESETS.map(([f, b]) => `<button data-fg="${f}" data-bg="${b}" style="color:${f};background:${b}" title="${f} / ${b}">A</button>`).join('')}</span>
          <label title="${t('Text mit eigenem Passwort verschlüsselt speichern')}"><input type="checkbox" class="n-enc"> ${svg('lock').replace('<svg', '<svg class="lk"')} ${t('Verschlüsselt')}</label>
          <button class="btn nt-spell" data-a="spell" title="${t('Rechtschreibprüfung an/aus')}">${svg('spell')}</button>
        </div>
        <div class="nt-area">
          <textarea spellcheck="false"></textarea>
          <div class="nt-sp"></div>
          <div class="nt-lock" hidden><form><div class="big">${svg('lock')}</div><div>${t('Diese Notiz ist verschlüsselt.')}</div>
            <input type="password" class="txt n-pw" placeholder="${t('Passwort')}" autocomplete="off"><button class="btn primary" type="submit">${t('Öffnen')}</button></form></div>
          <div class="nt-empty">${t('Noch keine Notiz – „+ Neue Notiz“ anlegen.')}</div>
        </div>
        <div class="nt-foot"><span class="st"></span><span class="sp"></span>
          <button class="btn danger" data-a="del">${t('Löschen')}</button>
          <button class="btn primary" data-a="save">${t('Speichern')} (${t('Strg+S')})</button></div>
      </div>
    </div></div>`;
  areaMount(bg);
  const ta = $('textarea', bg), title = $('.n-title', bg), fg = $('.n-fg', bg), bgc = $('.n-bg', bg), enc = $('.n-enc', bg);
  const lock = $('.nt-lock', bg), empty = $('.nt-empty', bg), list = $('.items', bg), st = $('.st', bg);
  // Rechtschreibprüfung: Spiegel-Ebene über dem Textfeld mit roten Wellenlinien
  const spl = $('.nt-sp', bg);
  const SP = { on: LS.get('ntSpell', true), timer: 0, words: [] };
  const spRender = () => {
    if (!SP.on || ta.disabled) { spl.innerHTML = ''; return; }
    spl.style.width = ta.clientWidth + 'px';
    spl.innerHTML = spellHtml(ta.value, SP.words) + '\n ';
    spl.scrollTop = ta.scrollTop;
  };
  const spRun = async () => { SP.words = SP.on && !ta.disabled ? await spellRun(ta.value) : []; spRender(); };
  const spToggle = () => {
    SP.on = !SP.on; LS.set('ntSpell', SP.on);
    $('[data-a=spell]', bg).classList.toggle('on', SP.on);
    spellPrep(ta, SP.on);
    spRun();
  };
  ta.addEventListener('scroll', () => { spl.scrollTop = ta.scrollTop; });
  ta.addEventListener('contextmenu', (ev) => spellMenu(ev, ta, SP.on ? SP.words : [], () => spRun()));
  new ResizeObserver(() => spRender()).observe(ta);

  const setDirty = (v) => { dirty = v; st.innerHTML = v ? `<span class="dirty">● ${t('nicht gespeichert')}</span>` : (cur && cur.mtime ? t('Gespeichert {d}', { d: new Date(cur.mtime * 1000).toLocaleString(LOC) }) : ''); };
  const applyLook = () => {
    if (!cur) return;
    Object.assign(ta.style, { color: cur.fg, background: cur.bg, caretColor: cur.fg, fontSize: Math.round(cur.size * ZF()) + 'px' });
    spl.style.fontSize = ta.style.fontSize;
    fg.value = cur.fg; bgc.value = cur.bg; $('.n-szv', bg).textContent = cur.size;
  };
  const renderList = () => {
    list.innerHTML = notes.map((n) => `<div class="nt-item${cur && cur.id === n.id ? ' on' : ''}" data-id="${esc(n.id)}">
      <span class="sw" style="background:${esc(n.bg)}"></span><div class="tt">${esc(n.title)}<small>${new Date(n.mtime * 1000).toLocaleString(LOC)}</small></div>${n.enc ? svg('lock').replace('<svg', '<svg class="lk"') : ''}</div>`).join('');
    list.querySelectorAll('.nt-item').forEach((el) => (el.onclick = () => select(notes.find((n) => n.id === el.dataset.id))));
  };
  const show = () => {
    const locked = cur && cur.enc && cur.text == null;
    empty.hidden = !!cur;
    lock.hidden = !locked;
    ta.disabled = !cur || locked;
    [title, fg, bgc, enc].forEach((x) => (x.disabled = !cur));
    if (!cur) { ta.value = ''; title.value = ''; setDirty(false); renderList(); spRender(); return; }
    title.value = cur.title || '';
    enc.checked = !!cur.enc;
    ta.value = locked ? '' : cur.text;
    applyLook();
    setDirty(dirty);
    renderList();
    SP.words = []; spRender(); spRun();
    if (locked) setTimeout(() => $('.n-pw', bg).focus(), 0); else ta.focus();
  };
  const leaveOk = () => !dirty || window.confirm(t('Ungespeicherte Änderungen verwerfen?'));
  const select = (n) => {
    if (!n || (cur && cur.id === n.id) || !leaveOk()) return;
    cur = { ...n, text: n.enc ? null : n.text };
    dirty = false; show();
  };
  const newNote = (text = '') => {
    if (!leaveOk()) return;
    cur = { id: '', title: '', ...NOTE_DEF, enc: false, text, mtime: 0 };
    dirty = !!text; show(); title.focus();
  };
  bg._state = () => ({ id: cur ? cur.id : '', dirty });
  bg._select = (id) => select(notes.find((n) => n.id === id));
  const askPw = () => modal({
    title: t('Passwort für die Notiz'),
    body: `<div class="msg info">${t('Ohne dieses Passwort lässt sich die Notiz nicht mehr öffnen – es wird nirgends gespeichert.')}</div>
      <div class="field"><label>${t('Passwort')}</label><input type="password" class="txt p1" autocomplete="new-password"></div>
      <div class="field"><label>${t('Wiederholen')}</label><input type="password" class="txt p2" autocomplete="new-password"></div>`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: 'OK', cls: 'primary', default: true, action: (m) => {
      const a = $('.p1', m).value, b = $('.p2', m).value;
      if (!a) { toast(t('Bitte ein Passwort eingeben'), 'err'); return false; }
      if (a !== b) { toast(t('Die Passwörter stimmen nicht überein'), 'err'); return false; }
      return true;
    }, value: (m) => $('.p1', m).value }],
  });
  const save = async () => {
    if (!cur || (cur.enc && cur.text == null)) return;
    if (enc.checked && !cur.pw) {
      const pw = await askPw();
      if (!pw) return;
      cur.pw = pw;
    }
    if (!enc.checked) cur.pw = '';
    try {
      const r = await api('notes', { json: { id: cur.id, title: title.value, text: ta.value, fg: cur.fg, bg: cur.bg, size: cur.size, encrypt: enc.checked, password: cur.pw || '' } });
      Object.assign(cur, r.note, { text: ta.value });
      notes = [r.note, ...notes.filter((n) => n.id !== r.note.id)];
      dirty = false; show(); toast(t('Notiz gespeichert'), 'ok');
    } catch (err) { toast(err.message, 'err'); }
  };
  const del = async () => {
    if (!cur) return;
    if (!cur.id) { dirty = false; cur = null; show(); return; }
    if (!(await confirm_(t('Notiz löschen'), t('„{n}“ endgültig löschen?', { n: esc(cur.title) }), t('Löschen'), true))) return;
    try { await api(`notes/${encodeURIComponent(cur.id)}/delete`, { json: {} }); } catch (err) { toast(err.message, 'err'); return; }
    notes = notes.filter((n) => n.id !== cur.id);
    dirty = false; cur = null;
    if (notes[0]) select(notes[0]); else show();
  };
  const close = () => {
    if (!leaveOk()) return;
    if (bg.classList.contains('fs-on')) fsToggle(bg, null, false);
    clearTimeout(SP.timer);
    miniDrop(bg);
    bg.remove();
    areaSync();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('sfc-zoom', applyLook);
  };
  const onKey = (ev) => {
    if (!areaHasKeys(bg, ev)) return;                     // minimiert, ohne Fokus oder Editor darüber
    if (document.querySelector('.modal-bg')) return;
    if (ev.target.closest && ev.target.closest('.tm-bg')) return;   // Tasten im Terminal gehören dem Terminal
    const c = ev.ctrlKey || ev.metaKey;
    if (c && ev.key.toLowerCase() === 's') { ev.preventDefault(); ev.stopPropagation(); save(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); }
  };
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('sfc-zoom', applyLook);

  $('.nt-lock form', bg).onsubmit = async (ev) => {
    ev.preventDefault();
    const pw = $('.n-pw', bg).value;
    try {
      const r = await api(`notes/${encodeURIComponent(cur.id)}/unlock`, { json: { password: pw } });
      cur.text = r.text; cur.pw = pw; $('.n-pw', bg).value = ''; show();
    } catch (err) { toast(err.message, 'err'); $('.n-pw', bg).select(); }
  };
  ta.addEventListener('input', () => {
    setDirty(true);
    if (SP.on) { SP.words = spellShift(SP.words, ta.value); spRender(); clearTimeout(SP.timer); SP.timer = setTimeout(spRun, 450); }
  });
  title.addEventListener('input', () => setDirty(true));
  enc.addEventListener('change', () => { if (!enc.checked) cur.pw = ''; setDirty(true); });
  fg.addEventListener('input', () => { cur.fg = fg.value; applyLook(); setDirty(true); });
  bgc.addEventListener('input', () => { cur.bg = bgc.value; applyLook(); setDirty(true); });
  $('.presets', bg).querySelectorAll('button').forEach((b) => (b.onclick = () => { if (!cur) return; cur.fg = b.dataset.fg; cur.bg = b.dataset.bg; applyLook(); setDirty(true); }));
  $('.nt-tools .fsz', bg).querySelectorAll('button').forEach((b) => (b.onclick = () => { if (!cur) return; cur.size = Math.max(8, Math.min(72, cur.size + 2 * b.dataset.d)); applyLook(); setDirty(true); }));
  bg._close = close;
  const actions = { close, new: () => newNote(), save, del, fs: () => fsToggle(bg, null), spell: spToggle,
    min: () => miniAdd(bg, (cur && cur.title) || t('Notizen'), 'note', 't-yellow', () => { if (!ta.disabled) ta.focus(); }) };
  fsButtons();
  $('[data-a=spell]', bg).classList.toggle('on', SP.on);
  spellPrep(ta, SP.on);
  bg.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => actions[b.dataset.a]()));

  try { notes = (await api('notes')).notes; } catch (err) { toast(err.message, 'err'); }
  if (opts.text) newNote(opts.text);
  else if (notes[0]) select(notes.find((n) => n.id === opts.id) || notes[0]);
  else show();
}

// ------------------------------------------------------------------ Beenden (QUIT)
// Schließt Terminals und alle SSH-Verbindungen auf dem Server, meldet ab und zeigt eine
// Abschlussseite. Der Dienst selbst läuft weiter (sonst käme niemand mehr hinein).
async function quitApp() {
  if (!(await confirm_(t('Beenden'), t('SSH File Copy beenden? Alle Terminals und SSH-Verbindungen werden geschlossen.') + (uploads.some((u) => u.state === 'running') ? ' <b>' + t('Laufendes Hochladen wird abgebrochen.') + '</b>' : '') + (serverJobs.some((j) => j.state === 'running') ? ' ' + t('Laufende Aufträge (Kopieren …) werden auf dem Server noch fertig ausgeführt.') : ''), 'QUIT', true))) return;
  const wd = $('.wd-bg');
  if (wd && !(await wd._leaveOk())) return;       // ungespeichertes WORD-Dokument
  try { TERM.sessions.forEach((x) => { try { x.ws && x.ws.close(); } catch { /* */ } }); } catch { /* */ }
  try { await api('quit', { json: {} }); } catch { /* Server weg – trotzdem beenden */ }
  sessionStorage.removeItem('sfc.started');       // „Neu starten“ danach ist wieder ein erster Start
  // Alle Abfragen (Uhr, Ping, Proxmox, Speicherplatz …) anhalten – die Oberfläche ist weg
  const last = setTimeout(() => {}, 0);
  for (let i = 1; i <= last; i++) { clearTimeout(i); clearInterval(i); }
  document.body.innerHTML = `<div style="position:fixed;inset:0;display:grid;place-items:center;background:#000;color:#ffd60a;font:20px sans-serif;text-align:center">
    <div><div style="font-size:42px;font-weight:700;color:#e53935;margin-bottom:14px">QUIT</div>${esc(t('SSH File Copy wurde beendet. Das Fenster kann geschlossen werden.'))}
    <div style="margin-top:24px"${S.appMode ? ' hidden' : ''}><button onclick="location.reload()" style="font:16px sans-serif;padding:10px 22px;border-radius:8px;border:0;background:#2b3138;color:#fff;cursor:pointer">${esc(t('Neu starten'))}</button></div></div></div>`;
  setTimeout(() => { try { window.close(); } catch { /* nur bei per Skript geöffneten Fenstern erlaubt */ } }, 300);
}

// ------------------------------------------------------------------ Tastatur
// Alt+E = Text-Editor, Alt+N = Notizen: gelten überall (auch im Terminal), nochmals drücken schließt.
// e.code statt e.key, damit es auch bei anderem Tastenlayout passt; AltGr (= Strg+Alt) bleibt frei.
document.addEventListener('keydown', (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.getModifierState && e.getModifierState('AltGraph'))) return;
  if (e.code !== 'KeyE' && e.code !== 'KeyN' && e.code !== 'KeyM') return;
  if (e.target.closest?.('.rd-screen')) return;      // ReDesk: Tasten gehören dem entfernten Rechner
  if ($('#modalRoot').children.length || $('.login') || !S.hosts.length) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat) return;
  if (e.code === 'KeyM') { miniHotkey(); return; }
  const notes = $('.nt-bg'), ed = ED.cur;
  // Als Fenster: öffnen, nach vorn holen oder – wenn es den Fokus hat – schließen
  const own = e.code === 'KeyN' ? notes : ed;
  if (own && own === ed && own.contains(document.activeElement)) { own._closeAll(); return; }
  if (own ? isWin(own) : areaAsWin()) {
    if (!own) { if (e.code === 'KeyN') notesDialog(); else editorNew(); }
    else if (own.hidden) miniRestore(own);
    else if (own.contains(document.activeElement)) $('[data-a=close]', own).click();
    else winRaise(own);
    return;
  }
  // Angedockt: öffnen, nach vorn holen oder – wenn es schon vorn liegt – schließen
  const hiddenArea = !$('#areaRoot').getClientRects().length;
  // Terminal über die ganze Breite/Vollbild verdeckt den Bereich → Explorer-Seite wieder zeigen
  if (TERM.el && !TERM.el.hidden) {
    if (TERM.el.classList.contains('fs-on')) fsToggle(TERM.el, null, false);
    if (TERM.mode === 'max') { TERM.mode = 'dock'; LS.set('tmMode2', 'dock'); termLayout(); }
  }
  if (!own) { if (e.code === 'KeyN') notesDialog(); else editorNew(); return; }
  if (own === areaTop() && !hiddenArea) { $('[data-a=close]', own).click(); return; }
  winRaise(own);
}, true);
document.addEventListener('keydown', (e) => {
  if ($('#modalRoot').children.length || areaTop() || $('.login')) return;
  if (TERM.el && !TERM.el.hidden && (TERM.mode === 'max' || e.target.closest('.tm-bg'))) return;
  const t = e.target;
  const inFiles = t.closest && t.closest('.fw-files');    // Dateifenster auf dem virtuellen Desktop
  if (S.desk ? !inFiles || (t.tagName === 'BUTTON' && e.key === 'Enter') : t.closest && t.closest('.fw, .aw')) return;
  if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return;
  const p = AP();
  if (!p) return;
  const k = e.key, c = e.ctrlKey || e.metaKey;
  const map = () => {
    if (k === 'ArrowDown') return p.moveFocus(1, e.shiftKey, 'v');
    if (k === 'ArrowUp') return p.moveFocus(-1, e.shiftKey, 'v');
    if (k === 'ArrowRight' && p.view === 'grid' && !e.altKey) return p.moveFocus(1, e.shiftKey);
    if (k === 'ArrowLeft' && p.view === 'grid' && !e.altKey) return p.moveFocus(-1, e.shiftKey);
    if (k === 'Home') return p.moveFocus(-1e9, e.shiftKey);
    if (k === 'End') return p.moveFocus(1e9, e.shiftKey);
    if (k === 'PageDown') return p.moveFocus(10, e.shiftKey);
    if (k === 'PageUp') return p.moveFocus(-10, e.shiftKey);
    if (k === 'Enter') return p.activate(p.entryByKey(p.focus) || p.selected()[0]);
    if (k === 'Backspace' || (e.altKey && k === 'ArrowUp')) return p.up();
    if (e.altKey && k === 'ArrowLeft') return p.go(-1);
    if (e.altKey && k === 'ArrowRight') return p.go(1);
    if (k === 'Delete') return deleteSel();
    if (k === 'F2') return renameSel();
    if (k === 'F5') return transferFromPane('copy');
    if (k === 'F6') return transferFromPane('move');
    if (k === 'F7') return newItem(true);
    if (k === 'F1') return helpDialog();
    if (k === 'Tab' && S.dual) return setActive(1 - S.active);
    if (k === 'Escape') { p.sel.clear(); p.paintSel(); updateUI(); return; }
    if (c && k.toLowerCase() === 'a') { p.visible.forEach((x) => p.sel.add(x.full)); p.paintSel(); updateUI(); return; }
    if (c && (k === '+' || k === '=')) { S.fontSize++; applyFont(); return; }
    if (c && k === '-') { S.fontSize--; applyFont(); return; }
    if (c && k.toLowerCase() === 'c') return clipSet('copy');
    if (c && k.toLowerCase() === 'x') return clipSet('move');
    if (c && k.toLowerCase() === 'v') return pasteClip();
    if (c && k.toLowerCase() === 'f') return p.toggleFilter(true);
    if (c && k.toLowerCase() === 'r') return p.refresh();
    if (c && k.toLowerCase() === 'h') { p.hidden = !p.hidden; p.persist(); p.render(); updateUI(); return; }
    return 'pass';
  };
  if (map() !== 'pass') e.preventDefault();
});

// ------------------------------------------------------------------ Konfiguration
async function configDialog(selectId, startTab) {
  let hosts = (await api('hosts')).hosts;
  let cur = selectId || (hosts[0] && hosts[0].id) || null;
  let tab = startTab || 'hosts';
  let pub = '';
  let authState = await api('auth/state');
  api('pubkey').then((d) => { pub = d.key; const el = document.querySelector('.pubkey'); if (el) el.textContent = pub; });
  const TABS = [['hosts', t('Rechner (SSH-Verbindungen)')], ['links', t('Links')], ['fav', t('Favoriten')], ['alias', 'Alias'], ['pve', 'Proxmox'], ['rc', 'rclone'], ['ds', 'Drop Save'], ['sec', t('Sicherheit & Schlüssel')], ['gen', t('Allgemein')], ['bak', 'Export / Import'], ['help', t('Hilfe')]];

  await modal({
    title: t('Konfiguration'),
    cls: 'wide',
    tabs: `<div class="tabs">${TABS.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`,
    body: '<div class="cfg"></div>',
    buttons: [{ label: t('Schließen'), cls: 'primary', value: true }],
    onOpen: (m) => {
      m.querySelector('.mb').style.padding = '0';
      const root = $('.cfg', m);
      m.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => {
        tab = b.dataset.t;
        m.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
        draw();
      }));

      const draw = () => {
        if (tab === 'hosts') drawHosts();
        else if (tab === 'sec') drawSec();
        else if (tab === 'links') drawLinks();
        else if (tab === 'fav') drawFav();
        else if (tab === 'alias') drawAlias();
        else if (tab === 'pve') drawPve();
        else if (tab === 'ds') drawDs();
        else if (tab === 'rc') drawRc();
        else if (tab === 'gen') drawGen();
        else if (tab === 'bak') drawBak();
        else drawHelp();
      };

      const drawHosts = () => {
        const h = hosts.find((x) => x.id === cur) || (cur === 'new' ? { id: '', name: '', host: '', port: 22, user: 'root', auth: 'password', start: '' } : null);
        root.innerHTML = `
          <div class="cfg-list">
            <div class="items">${hosts.map((x) => `<div class="it ${x.id === cur ? 'sel' : ''}" data-id="${x.id}"><b>${esc(x.name)}</b><small>${esc(x.user)}@${esc(x.host)}${x.port != 22 ? ':' + x.port : ''}</small></div>`).join('') || `<div class="hint" style="padding:10px">${t('Noch keine Rechner.')}</div>`}</div>
            <div class="acts"><button class="btn primary" data-a="add">${t('+ Neuer Rechner')}</button><button class="btn" data-a="upr" title="${t('Nach oben')}">▲</button><button class="btn" data-a="dnr" title="${t('Nach unten')}">▼</button></div>
          </div>
          <div class="cfg-form">${h ? hostForm(h) : `<p class="hint" style="margin-top:30px">${t('Links einen Rechner wählen oder einen neuen anlegen.')}</p>`}</div>`;
        root.querySelectorAll('.it').forEach((el) => (el.onclick = () => { cur = el.dataset.id; drawHosts(); }));
        $('[data-a=add]', root).onclick = () => { cur = 'new'; drawHosts(); $('[name=name]', root).focus(); };
        const reorder = async (d) => {
          const i = hosts.findIndex((x) => x.id === cur);
          if (i < 0 || i + d < 0 || i + d >= hosts.length) return;
          [hosts[i], hosts[i + d]] = [hosts[i + d], hosts[i]];
          await api('hosts/order', { json: { order: hosts.map((x) => x.id) } });
          drawHosts(); reloadHosts();
        };
        $('[data-a=upr]', root).onclick = () => reorder(-1);
        $('[data-a=dnr]', root).onclick = () => reorder(1);
        if (h) bindForm(h);
      };

      const hostForm = (h) => `
        <h3>${h.id ? t('Rechner bearbeiten') : t('Neuer Rechner')}</h3>
        <div class="frow">
          <div class="field"><label>${t('Anzeigename (links in der Leiste)')}</label><input name="name" value="${esc(h.name)}" placeholder="${t('z. B. NAS')}"></div>
        </div>
        <div class="frow">
          <div class="field" style="flex:3"><label>${t('Rechner (IP-Adresse oder Hostname)')}</label><input name="host" value="${esc(h.host)}" placeholder="192.168.0.10"></div>
          <div class="field" style="flex:1"><label>${t('SSH-Port')}</label><input name="port" type="number" value="${esc(h.port || 22)}"></div>
        </div>
        <div class="frow">
          <div class="field"><label>${t('Benutzer')}</label><input name="user" value="${esc(h.user)}" autocomplete="off"></div>
          <div class="field"><label>${t('Startordner (leer = persönlicher Ordner)')}</label><input name="start" value="${esc(h.start || '')}" placeholder="/"></div>
        </div>
        <div class="field"><label>${t('Anmeldung')}</label>
          <div class="radio-row">
            <label><input type="radio" name="auth" value="password" ${h.auth === 'password' ? 'checked' : ''}> ${t('Passwort')}</label>
            <label><input type="radio" name="auth" value="appkey" ${h.auth === 'appkey' ? 'checked' : ''}> ${t('App-Schlüssel')}</label>
            <label><input type="radio" name="auth" value="key" ${h.auth === 'key' ? 'checked' : ''}> ${t('Eigener privater Schlüssel')}</label>
          </div></div>
        <div class="field a-password"><label>${t('Passwort')} ${h.has_password ? t('(gespeichert – leer lassen = unverändert)') : ''}</label><input name="password" type="password" autocomplete="new-password" placeholder="${h.has_password ? '••••••••' : ''}"></div>
        <div class="field a-key"><label>${t('Privater Schlüssel (OpenSSH-Format, ohne Passphrase)')} ${h.has_key ? t('– gespeichert, leer = unverändert') : ''}</label><textarea name="key" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"></textarea></div>
        <div class="hint a-appkey">${t('Der App-Schlüssel wird mit „Schlüssel übertragen“ einmalig per Passwort in <code>~/.ssh/authorized_keys</code> des Rechners eingetragen. Danach wird kein Passwort mehr benötigt.')}</div>
        <div class="hint" style="margin-top:8px">🔒 ${t('Passwörter und Schlüssel werden verschlüsselt gespeichert und nie an den Browser zurückgegeben.')}</div>
        <div class="out"></div>
        <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
          <button class="btn primary" data-a="save">${t('Speichern')}</button>
          ${h.id ? `<button class="btn" data-a="test">${t('Verbindung testen')}</button><button class="btn" data-a="inst">${t('Schlüssel übertragen')}</button><button class="btn" data-a="open">${t('Öffnen')}</button><span style="flex:1"></span><button class="btn danger" data-a="del">${t('Löschen')}</button>` : ''}
        </div>`;

      const bindForm = (h) => {
        const f = root.querySelector('.cfg-form');
        const out = $('.out', f);
        const show = (cls, msg) => (out.innerHTML = `<div class="msg ${cls}">${esc(msg)}</div>`);
        const upd = () => {
          const a = $('input[name=auth]:checked', f).value;
          $('.a-password', f).style.display = a === 'password' ? '' : 'none';
          $('.a-key', f).style.display = a === 'key' ? '' : 'none';
          $('.a-appkey', f).style.display = a === 'appkey' ? '' : 'none';
        };
        f.querySelectorAll('input[name=auth]').forEach((r) => (r.onchange = upd));
        upd();
        const val = (n) => { const el = f.querySelector(`[name=${n}]`); return el ? el.value : ''; };
        const save = async () => {
          const d = { id: h.id || undefined, name: val('name'), host: val('host'), port: +val('port') || 22, user: val('user'), start: val('start'), auth: $('input[name=auth]:checked', f).value };
          if (val('password')) d.password = val('password');
          if (val('key').trim()) d.key = val('key');
          const r = await api('hosts', { json: d });
          cur = r.host.id;
          hosts = (await api('hosts')).hosts;
          reloadHosts();
          return r.host;
        };
        $('[data-a=save]', f).onclick = async () => {
          try { await save(); drawHosts(); $('.cfg-form .out', root).innerHTML = `<div class="msg ok">${t('Gespeichert.')}</div>`; }
          catch (e) { show('err', e.message); }
        };
        const tb = $('[data-a=test]', f);
        if (tb) tb.onclick = async () => {
          show('info', t('Verbinde …'));
          try {
            await save();
            const r = await api(`hosts/${cur}/test`, { json: {} });
            S.hostState[cur] = 'on'; renderSidebar();
            show('ok', `${t('Verbindung erfolgreich ({ms} ms)', { ms: r.ms })}\n${r.os || ''}\n${r.uname}\n${t('Host-Schlüssel')}: ${r.fingerprint}`);
          } catch (e) { S.hostState[cur] = 'err'; renderSidebar(); show('err', e.message); }
        };
        const ib = $('[data-a=inst]', f);
        if (ib) ib.onclick = async () => {
          const pw = val('password') || (h.has_password ? '' : await prompt_(t('Schlüssel übertragen'), t('Passwort für {u}', { u: `${h.user}@${h.host}` })));
          if (pw === null) return;
          show('info', t('Übertrage Schlüssel …'));
          try {
            await api(`hosts/${cur}/installkey`, { json: { password: pw || undefined, forget_password: false } });
            hosts = (await api('hosts')).hosts;
            drawHosts();
            $('.cfg-form .out', root).innerHTML = `<div class="msg ok">${t('App-Schlüssel eingetragen – Anmeldung auf „App-Schlüssel“ umgestellt.')}</div>`;
          } catch (e) { show('err', e.message); }
        };
        const ob = $('[data-a=open]', f);
        if (ob) ob.onclick = () => { AP().setHost(cur); document.querySelector('.modal-bg .mf .btn').click(); };
        const db = $('[data-a=del]', f);
        if (db) db.onclick = async () => {
          if (!window.confirm(t('Rechner „{n}“ aus der Liste entfernen?', { n: h.name }))) return;
          await api('hosts/' + h.id, { method: 'DELETE' });
          hosts = (await api('hosts')).hosts;
          cur = hosts[0]?.id || null;
          S.panes.forEach((p) => { if (p.host === h.id) { p.host = null; p.entries = []; p.persist(); p.render(); } });
          reloadHosts(); drawHosts();
        };
      };

      let links = S.links.map((l) => ({ ...l }));
      const drawLinks = () => {
        root.innerHTML = `<div class="cfg-form">
          <h3>${t('Links in der linken Leiste')}</h3>
          <p class="hint">${t('Eigene Verknüpfungen (z. B. Proxmox-Weboberfläche, Router, NAS). Sie erscheinen links unter den Rechnern und öffnen sich in einem neuen Tab.')}</p>
          <div class="lnk-list">${links.map((l, i) => `<div class="lnk-row" data-i="${i}">
            <input class="ln" placeholder="${t('Name')}" value="${esc(l.name)}"><input class="lu" placeholder="http://192.168.0.10:8006" value="${esc(l.url)}">
            <button class="btn" data-a="u" title="${t('Nach oben')}">▲</button><button class="btn" data-a="d" title="${t('Nach unten')}">▼</button><button class="btn danger" data-a="x" title="${t('Entfernen')}">✕</button></div>`).join('') || `<p class="hint">${t('Noch keine Links.')}</p>`}</div>
          <div style="display:flex;gap:10px;margin-top:14px"><button class="btn" data-a="add">${t('+ Link hinzufügen')}</button><button class="btn primary" data-a="save">${t('Speichern')}</button></div>
          <div class="out"></div></div>`;
        const collect = () => root.querySelectorAll('.lnk-row').forEach((r) => { const l = links[+r.dataset.i]; l.name = $('.ln', r).value; l.url = $('.lu', r).value; });
        root.querySelectorAll('.lnk-row').forEach((r) => {
          const i = +r.dataset.i;
          r.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
            collect();
            const a = b.dataset.a;
            if (a === 'x') links.splice(i, 1);
            if (a === 'u' && i > 0) [links[i - 1], links[i]] = [links[i], links[i - 1]];
            if (a === 'd' && i < links.length - 1) [links[i + 1], links[i]] = [links[i], links[i + 1]];
            drawLinks();
          }));
        });
        $('[data-a=add]', root).onclick = () => { collect(); links.push({ name: '', url: '' }); drawLinks(); const r = root.querySelectorAll('.lnk-row'); $('.ln', r[r.length - 1]).focus(); };
        $('[data-a=save]', root).onclick = async () => {
          collect();
          try {
            const r = await api('links', { json: { links } });
            S.links = r.links; links = r.links.map((l) => ({ ...l })); renderLinks(); drawLinks();
            $('.out', root).innerHTML = `<div class="msg ok">${t('Links gespeichert.')}</div>`;
          } catch (e) { $('.out', root).innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
      };

      // --- Favoriten: umbenennen, Rechner/Ordner ändern, kopieren, löschen, sortieren
      let favs = FAV.list.map((f) => ({ ...f }));
      const drawFav = () => {
        const hostOpts = (sel) => S.hosts.map((h) => `<option value="${esc(h.id)}" ${h.id === sel ? 'selected' : ''}>${esc(h.name)}</option>`).join('') +
          (S.rcHosts || []).map((h) => `<option value="${esc(h.id)}" ${h.id === sel ? 'selected' : ''}>☁ ${esc(h.name)}</option>`).join('') +
          (sel && !hostById(sel) ? `<option value="${esc(sel)}" selected>${esc(sel)} (${t('fehlt')})</option>` : '');
        root.innerHTML = `<div class="cfg-form">
          <h3>${t('Favoriten (Leiste unter der rclone-Leiste)')}</h3>
          <p class="hint">${t('Neue Favoriten: im Dateifenster Rechtsklick auf einen Ordner (oder auf eine freie Stelle) → „Als Favorit hinzufügen …“; Verbindungen und Syncs über den Stern in ReDesk bzw. SYNC. Hier lassen sie sich umbenennen, kopieren, löschen und sortieren.')}</p>
          <div class="fav-list">${favs.map((f, i) => `<div class="fav-row" data-i="${i}">
            <input class="fn" placeholder="${t('Name')}" value="${esc(f.name)}" title="${t('Name (Umbenennen)')}">
            ${f.type ? `<span class="fav-kind${favCls(f)}">${f.type === 'sync' ? 'SYNC' : 'ReDesk'}</span>` : `<select class="fh">${hostOpts(f.host)}</select>
            <input class="fp" placeholder="/pfad/zum/ordner" value="${esc(f.path)}" spellcheck="false">`}
            <button class="btn" data-a="u" title="${t('Nach oben')}">▲</button><button class="btn" data-a="d" title="${t('Nach unten')}">▼</button>
            <button class="btn fav-copy" data-a="c" title="${t('Kopieren')}">${svg('copy')}</button><button class="btn danger" data-a="x" title="${t('Löschen')}">✕</button></div>`).join('') || `<p class="hint">${t('Noch keine Favoriten.')}</p>`}</div>
          <div style="display:flex;gap:10px;margin-top:14px"><button class="btn" data-a="add">${t('+ Favorit hinzufügen')}</button><button class="btn primary" data-a="save">${t('Speichern')}</button></div>
          <div class="out"></div></div>`;
        const collect = () => root.querySelectorAll('.fav-row').forEach((r) => { const f = favs[+r.dataset.i]; f.name = $('.fn', r).value; if (f.type) return; f.host = $('.fh', r).value; f.path = $('.fp', r).value.trim(); });
        root.querySelectorAll('.fav-row').forEach((r) => {
          const i = +r.dataset.i;
          r.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
            collect();
            const a = b.dataset.a;
            if (a === 'x') favs.splice(i, 1);
            if (a === 'c') favs.splice(i + 1, 0, { ...favs[i], name: favs[i].name + ' ' + t('(Kopie)') });
            if (a === 'u' && i > 0) [favs[i - 1], favs[i]] = [favs[i], favs[i - 1]];
            if (a === 'd' && i < favs.length - 1) [favs[i + 1], favs[i]] = [favs[i], favs[i + 1]];
            drawFav();
            if (a === 'c') { const n = root.querySelectorAll('.fav-row')[i + 1]; n && $('.fn', n).select(); }
          }));
        });
        $('[data-a=add]', root).onclick = () => {
          collect();
          const p = AP();
          favs.push({ name: p && p.path ? basename(p.path) : '', host: (p && p.host) || S.hosts[0]?.id || '', path: (p && p.path) || '/' });
          drawFav();
          const r = root.querySelectorAll('.fav-row'); $('.fn', r[r.length - 1]).focus();
        };
        $('[data-a=save]', root).onclick = async () => {
          collect();
          const bad = favs.find((f) => !f.name.trim() || (!f.type && !f.path));
          if (bad) { $('.out', root).innerHTML = `<div class="msg err">${t('Jeder Favorit braucht einen Namen und einen Ordner.')}</div>`; return; }
          try {
            favs = (await favSave(favs)).map((f) => ({ ...f }));
            drawFav();
            $('.out', root).innerHTML = `<div class="msg ok">${t('Favoriten gespeichert.')}</div>`;
          } catch (e) { $('.out', root).innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
      };

      // --- Alias: werden beim Öffnen jedes SSH-Terminals nur für diese Sitzung gesetzt
      let aliases = null;
      const drawAlias = async () => {
        if (!aliases) {
          root.innerHTML = `<div class="cfg-form"><p class="hint">${t('Lade …')}</p></div>`;
          try { aliases = (await api('aliases')).aliases; } catch (e) { root.innerHTML = `<div class="cfg-form"><div class="msg err">${esc(e.message)}</div></div>`; return; }
          if (tab !== 'alias') return;
        }
        root.innerHTML = `<div class="cfg-form">
          <h3>${t('Alias für alle Terminals')}</h3>
          <p class="hint">${t('Diese Alias werden beim Öffnen eines SSH-Terminals automatisch gesetzt – auf allen Rechnern gleich, aber nur für die Dauer der Sitzung. Auf den Rechnern wird nichts gespeichert (~/.bashrc bleibt unverändert). Gilt für Rechner mit bash als Anmelde-Shell; bereits offene Terminals erst nach dem Neu-Verbinden.')}</p>
          <div class="al-list">${aliases.map((a, i) => `<div class="al-row" data-i="${i}">
            <input type="checkbox" class="ao" ${a.on !== false ? 'checked' : ''} title="${t('Aktiv')}">
            <input class="an" placeholder="ll" value="${esc(a.name)}" spellcheck="false">
            <span class="al-eq">=</span>
            <input class="ac" placeholder="ls -alF --color=auto" value="${esc(a.cmd)}" spellcheck="false">
            <button class="btn" data-a="u" title="${t('Nach oben')}">▲</button><button class="btn" data-a="d" title="${t('Nach unten')}">▼</button><button class="btn danger" data-a="x" title="${t('Entfernen')}">✕</button></div>`).join('') || `<p class="hint">${t('Noch keine Alias.')}</p>`}</div>
          <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap"><button class="btn" data-a="add">${t('+ Alias hinzufügen')}</button><button class="btn" data-a="ex">${t('Beispiele einfügen')}</button><button class="btn primary" data-a="save">${t('Speichern')}</button></div>
          <div class="out"></div></div>`;
        const collect = () => root.querySelectorAll('.al-row').forEach((r) => { const a = aliases[+r.dataset.i]; a.on = $('.ao', r).checked; a.name = $('.an', r).value.trim(); a.cmd = $('.ac', r).value; });
        root.querySelectorAll('.al-row').forEach((r) => {
          const i = +r.dataset.i;
          r.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
            collect();
            const a = b.dataset.a;
            if (a === 'x') aliases.splice(i, 1);
            if (a === 'u' && i > 0) [aliases[i - 1], aliases[i]] = [aliases[i], aliases[i - 1]];
            if (a === 'd' && i < aliases.length - 1) [aliases[i + 1], aliases[i]] = [aliases[i], aliases[i + 1]];
            drawAlias();
          }));
        });
        $('[data-a=add]', root).onclick = () => { collect(); aliases.push({ name: '', cmd: '', on: true }); drawAlias(); const r = root.querySelectorAll('.al-row'); $('.an', r[r.length - 1]).focus(); };
        $('[data-a=ex]', root).onclick = () => {
          collect();
          const have = new Set(aliases.map((a) => a.name));
          [['ll', 'ls -alF --color=auto'], ['la', 'ls -A'], ['..', 'cd ..'], ['...', 'cd ../..'], ['df', 'df -h'], ['du1', 'du -h --max-depth=1'], ['ports', 'ss -tulpn'], ['upd', 'apt update && apt list --upgradable']]
            .forEach(([name, cmd]) => { if (!have.has(name)) aliases.push({ name, cmd, on: true }); });
          drawAlias();
        };
        $('[data-a=save]', root).onclick = async () => {
          collect();
          try {
            aliases = (await api('aliases', { json: { aliases } })).aliases;
            drawAlias();
            $('.out', root).innerHTML = `<div class="msg ok">${t('Alias gespeichert – gelten für jedes neu geöffnete Terminal.')}</div>`;
          } catch (e) { $('.out', root).innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
      };

      // --- Drop Save
      const drawDs = async () => {
        let c;
        try { c = await api('dropsave/config'); } catch (e) { root.innerHTML = `<div class="cfg-form"><div class="msg err">${esc(e.message)}</div></div>`; return; }
        root.innerHTML = `<div class="cfg-form">
          <h3>Drop Save</h3>
          <p class="hint">${t('Alles, was auf das grüne Feld „Drop Save“ oben links gezogen wird (Dateien/Ordner aus einem Fenster oder vom eigenen PC), wird im Hintergrund in EIN festes 7z-Archiv aufgenommen – verschlüsselt mit AES-256, auch die Dateinamen. Gleichnamige Einträge im Archiv werden aktualisiert. Auf dem Rechner muss 7z installiert sein (Paket 7zip oder p7zip-full).')}</p>
          <div class="frow">
            <div class="field" style="flex:1"><label>${t('Rechner, auf dem das Archiv liegt')}</label>
              <select name="dshost"><option value="">${t('– bitte wählen –')}</option>${hosts.map((h) => `<option value="${esc(h.id)}" ${h.id === c.host ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select></div>
            <div class="field" style="flex:2"><label>${t('Archivdatei (vollständiger Pfad, z. B. /home/user/dropsave.7z)')}</label><input name="dspath" value="${esc(c.path)}" placeholder="~/dropsave.7z"></div>
          </div>
          <div class="frow">
            <div class="field"><label>${t('Passwort für das Archiv')} ${c.has_password ? t('(gespeichert – leer lassen = unverändert)') : ''}</label><input name="dspw" type="password" autocomplete="new-password" placeholder="${c.has_password ? '••••••••' : ''}"></div>
            <div class="field"><label>${t('Wiederholen')}</label><input name="dspw2" type="password" autocomplete="new-password"></div>
          </div>
          <p class="hint">${t('Achtung: Das Passwort muss zum vorhandenen Archiv passen. Wird es geändert, lässt sich ein bereits bestehendes Archiv nicht mehr erweitern – dann einen neuen Dateinamen wählen.')}</p>
          <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
            <button class="btn primary" data-a="dssave">${t('Speichern')}</button>
            ${c.host || c.path || c.has_password ? `<button class="btn danger" data-a="dsoff">${t('Drop Save entfernen')}</button>` : ''}
          </div>
          <div class="out"></div>
        </div>`;
        const out = $('.out', root);
        $('[data-a=dssave]', root).onclick = async () => {
          const pw = $('[name=dspw]', root).value, pw2 = $('[name=dspw2]', root).value;
          if (pw !== pw2) { out.innerHTML = `<div class="msg err">${t('Die Passwörter stimmen nicht überein.')}</div>`; return; }
          const d = { host: $('[name=dshost]', root).value, path: $('[name=dspath]', root).value.trim() };
          if (pw) d.password = pw;
          try {
            DS.cfg = await api('dropsave/config', { json: d });
            dsRender();
            $('[name=dspw]', root).value = ''; $('[name=dspw2]', root).value = '';
            $('[name=dspath]', root).value = DS.cfg.path;
            out.innerHTML = DS.cfg.enabled ? `<div class="msg ok">${t('Gespeichert – Drop Save ist bereit.')}</div>` : `<div class="msg info">${t('Gespeichert. Für Drop Save fehlen noch Rechner, Pfad oder Passwort.')}</div>`;
          } catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
        const off = $('[data-a=dsoff]', root);
        if (off) off.onclick = async () => {
          if (!window.confirm(t('Drop-Save-Einstellungen entfernen? (Das Archiv selbst bleibt erhalten.)'))) return;
          DS.cfg = await api('dropsave/config', { json: { clear: true } });
          dsRender(); drawDs();
        };
      };

      // --- rclone: Rechner mit rclone + Ordner mit der Konfiguration (/root oder /home/<user>)
      const drawRc = async () => {
        let c;
        try { c = await api('rclone/config'); } catch (e) { root.innerHTML = `<div class="cfg-form"><div class="msg err">${esc(e.message)}</div></div>`; return; }
        root.innerHTML = `<div class="cfg-form">
          <h3>rclone</h3>
          <p class="hint">${t('rclone muss auf einem der eingetragenen Rechner installiert und eingerichtet sein (rclone config). Die Verbindungen aus dessen rclone.conf erscheinen unter der Proxmox-Leiste in einer eigenen Leiste: Klick öffnet den Speicher im aktiven Fenster, Dateien lassen sich von allen Rechnern dorthin kopieren und verschieben. Alle rclone-Befehle laufen per SSH auf diesem Rechner.')}</p>
          <div class="frow">
            <div class="field" style="flex:2"><label>${t('Rechner, auf dem rclone installiert ist')}</label>
              <select name="rchost"><option value="">${t('– bitte wählen –')}</option>${hosts.map((h) => `<option value="${esc(h.id)}" ${h.id === c.host ? 'selected' : ''}>${esc(h.name)}  (${esc(h.user)}@${esc(h.host)})</option>`).join('')}</select></div>
            <div class="field" style="flex:1;justify-content:flex-end"><label>&nbsp;</label><button class="btn" data-a="rcprobe">${t('rclone suchen')}</button></div>
          </div>
          <div class="rc-probe"></div>
          <div class="frow">
            <div class="field" style="flex:2"><label>${t('Ordner des Benutzers mit der rclone-Konfiguration (z. B. /root oder /home/user)')}</label><input name="rchome" value="${esc(c.home)}" placeholder="/root" spellcheck="false" list="rcHomes"><datalist id="rcHomes"></datalist></div>
            <div class="field" style="flex:1"><label>${t('rclone-Programm (leer = automatisch)')}</label><input name="rcbin" value="${esc(c.bin)}" placeholder="/usr/bin/rclone" spellcheck="false"></div>
          </div>
          <p class="hint rc-conf">${c.conf ? t('Konfigurationsdatei: {f}', { f: `<code>${esc(c.conf)}</code>` }) : ''}</p>
          <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
            <button class="btn primary" data-a="rcsave">${t('Speichern')}</button>
            ${c.enabled ? `<button class="btn danger" data-a="rcoff">${t('rclone entfernen')}</button>` : ''}
          </div>
          <div class="out"></div>
        </div>`;
        const out = $('.out', root), pr = $('.rc-probe', root), homeIn = $('[name=rchome]', root);
        const showConf = () => { const v = homeIn.value.trim(); $('.rc-conf', root).innerHTML = v ? t('Konfigurationsdatei: {f}', { f: `<code>${esc(v.endsWith('.conf') ? v : v.replace(/\/+$/, '') + '/.config/rclone/rclone.conf')}</code>` }) : ''; };
        homeIn.oninput = showConf;
        const probe = async () => {
          const hid = $('[name=rchost]', root).value;
          if (!hid) { pr.innerHTML = `<div class="msg err">${t('Bitte zuerst den Rechner wählen.')}</div>`; return; }
          pr.innerHTML = `<div class="msg info">${t('Suche rclone …')}</div>`;
          try {
            const r = await api('rclone/probe', { json: { host: hid } });
            const homes = [...new Set([...r.homes, r.home, '/root'].filter(Boolean))];
            $('#rcHomes').innerHTML = homes.map((h) => `<option value="${esc(h)}">`).join('');
            pr.innerHTML = `<div class="msg ${r.bin ? 'ok' : 'err'}">${r.bin ? `${esc(r.version || 'rclone')} – ${esc(r.bin)}` : t('rclone wurde auf dem Rechner nicht gefunden')}</div>` +
              `<div class="field"><label>${t('Welcher Ordner enthält die rclone-Konfiguration? (angemeldet als {u})', { u: esc(r.user) })}</label><div class="radio-row rc-homes">` +
              (r.homes.length ? r.homes.map((h) => `<label><input type="radio" name="rch" value="${esc(h)}" ${h === (homeIn.value || r.homes[0]) ? 'checked' : ''}> ${esc(h)}</label>`).join('')
                : `<span class="hint">${t('Keine lesbare rclone.conf unter /root oder /home/* gefunden – Ordner bitte von Hand eintragen.')}</span>`) +
              '</div></div>' +
              (r.unreadable.length ? `<p class="hint">${t('Vorhanden, aber für {u} nicht lesbar: {l}', { u: esc(r.user), l: r.unreadable.map(esc).join(', ') })}</p>` : '');
            pr.querySelectorAll('input[name=rch]').forEach((x) => (x.onchange = () => { homeIn.value = x.value; showConf(); }));
            if (!homeIn.value && r.homes.length) { homeIn.value = r.homes[0]; showConf(); }
            if (r.bin && !$('[name=rcbin]', root).value && !r.bin.match(/^\/(usr\/)?(local\/)?bin\/rclone$/)) $('[name=rcbin]', root).value = r.bin;
          } catch (e) { pr.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
        $('[data-a=rcprobe]', root).onclick = probe;
        $('[name=rchost]', root).onchange = () => { homeIn.value = ''; showConf(); probe(); };
        $('[data-a=rcsave]', root).onclick = async () => {
          out.innerHTML = `<div class="msg info">${t('Speichere und lese die Verbindungen …')}</div>`;
          try {
            const r = await api('rclone/config', { json: { host: $('[name=rchost]', root).value, home: homeIn.value.trim(), bin: $('[name=rcbin]', root).value.trim() } });
            out.innerHTML = r.error ? `<div class="msg err">${t('Gespeichert, aber rclone meldet einen Fehler:')}\n${esc(r.error)}</div>`
              : `<div class="msg ok">${t('Gespeichert – {n} Verbindung(en) gefunden:', { n: r.remotes.length })} ${r.remotes.map((x) => esc(x.name)).join(', ')}</div>`;
            rcLoad(true);
          } catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
        const off = $('[data-a=rcoff]', root);
        if (off) off.onclick = async () => {
          if (!window.confirm(t('rclone-Einstellungen entfernen? (rclone und seine Konfiguration auf dem Rechner bleiben unverändert.)'))) return;
          await api('rclone/config', { json: { clear: true } });
          S.panes.forEach((p) => { if (isRc(p.host)) { p.host = null; p.entries = []; p.persist(); p.render(); } });
          rcLoad(); drawRc();
        };
        if (c.host && !c.home) probe();
      };

      // --- Proxmox
      let pveCfg = null, pveList = null, pveShow = {};
      const drawPve = async () => {
        if (!pveCfg) {
          root.innerHTML = `<div class="cfg-form"><p class="hint">${t('Lade …')}</p></div>`;
          try { pveCfg = await api('pve/config'); pveShow = { ...pveCfg.show }; } catch (e) { root.innerHTML = `<div class="cfg-form"><div class="msg err">${esc(e.message)}</div></div>`; return; }
        }
        const c = pveCfg;
        root.innerHTML = `<div class="cfg-form">
          <h3>${t('Proxmox VE – VMs und Container')}</h3>
          <p class="hint">${t('Die angehakten VMs/LXC erscheinen oben in der Leiste mit grünem (läuft) bzw. rotem (aus) Punkt. Ein Klick startet bzw. fährt sie herunter.')}</p>
          <div class="frow">
            <div class="field" style="flex:3"><label>${t('Proxmox-Server (IP oder Hostname)')}</label><input name="phost" value="${esc(c.host)}" placeholder="192.168.0.10"></div>
            <div class="field" style="flex:1"><label>${t('Port')}</label><input name="pport" type="number" value="${esc(c.port || 8006)}"></div>
          </div>
          <div class="frow">
            <div class="field"><label>${t('Benutzer (z. B. root@pam)')}</label><input name="puser" value="${esc(c.user || 'root@pam')}" autocomplete="off"></div>
            <div class="field"><label>${t('Passwort')} ${c.has_password ? t('(gespeichert – leer lassen = unverändert)') : ''}</label><input name="ppw" type="password" autocomplete="new-password" placeholder="${c.has_password ? '••••••••' : ''}"></div>
          </div>
          <p class="hint">${t('Alternativ API-Token: Benutzer „root@pam!tokenname“, Passwort = Token-Secret.')}</p>
          <div class="field"><label>${t('Anzeige in der Leiste')}</label>
            <div class="radio-row">
              <label><input type="radio" name="plabel" value="name" ${c.label !== 'id' ? 'checked' : ''}> ${t('Name (max. 10 Zeichen)')}</label>
              <label><input type="radio" name="plabel" value="id" ${c.label === 'id' ? 'checked' : ''}> ${t('Nur die Nummer (VMID)')}</label>
            </div></div>
          <label class="chk"><input type="checkbox" name="pcpu" ${c.cpu ? 'checked' : ''}> ${t('CPU-Last des Proxmox-Servers oben neben „PVE“ anzeigen')}</label>
          <label class="chk"><input type="checkbox" name="pverify" ${c.verify ? 'checked' : ''}> ${t('TLS-Zertifikat prüfen (aus lassen bei selbst signiertem Proxmox-Zertifikat)')}</label>
          <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
            <button class="btn primary" data-a="psave">${t('Speichern & VMs laden')}</button>
            ${c.enabled ? `<button class="btn danger" data-a="poff">${t('Proxmox entfernen')}</button>` : ''}
          </div>
          <div class="out"></div>
          <div class="pve-list"></div>
        </div>`;
        const out = $('.out', root);
        const listBox = $('.pve-list', root);
        $('[name=pcpu]', root).onchange = async (ev) => {
          if (!c.enabled) return;
          try { pveCfg = await api('pve/config', { json: { cpu: ev.target.checked } }); pvePoll(); } catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
        const renderList = () => {
          if (!pveList) { listBox.innerHTML = ''; return; }
          if (!pveList.length) { listBox.innerHTML = `<p class="hint">${t('Keine VMs/Container gefunden.')}</p>`; return; }
          listBox.innerHTML = `<h3>${t('Welche Maschinen sollen oben angezeigt werden?')}</h3>
            <div style="display:flex;gap:8px;margin:6px 0 8px"><button class="btn" data-a="pall">${t('Alle')}</button><button class="btn" data-a="pnone">${t('Keine')}</button><span style="flex:1"></span><button class="btn primary" data-a="pshow">${t('Auswahl speichern')}</button></div>
            <table class="pve-tab"><tr><th>${t('Anzeigen')}</th><th>${t('Typ')}</th><th>ID</th><th>${t('Name')}</th><th>Node</th><th>${t('Status')}</th></tr>
            ${pveList.map((g) => `<tr${g.template ? ' class="tpl"' : ''}><td><input type="checkbox" data-id="${g.vmid}" ${pveShow[g.vmid] ? 'checked' : ''}></td>
              <td>${g.type === 'lxc' ? 'LXC' : 'VM'}</td><td>${g.vmid}</td><td>${esc(g.name)}${g.template ? ` <small>(${t('Vorlage')})</small>` : ''}</td><td>${esc(g.node)}</td>
              <td><span class="pv-dot ${g.status === 'running' ? 'run' : 'stop'}"></span> ${g.status === 'running' ? t('läuft') : t('aus')}</td></tr>`).join('')}</table>`;
          listBox.querySelectorAll('input[data-id]').forEach((cb) => (cb.onchange = () => { pveShow[cb.dataset.id] = cb.checked; if (!cb.checked) delete pveShow[cb.dataset.id]; }));
          $('[data-a=pall]', listBox).onclick = () => { pveList.forEach((g) => { if (!g.template) pveShow[g.vmid] = true; }); renderList(); };
          $('[data-a=pnone]', listBox).onclick = () => { pveShow = {}; renderList(); };
          $('[data-a=pshow]', listBox).onclick = async () => {
            try { pveCfg = await api('pve/config', { json: { show: pveShow } }); out.innerHTML = `<div class="msg ok">${t('Auswahl gespeichert.')}</div>`; pvePoll(); }
            catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
          };
        };
        const val = (n) => $(`[name=${n}]`, root).value;
        $('[data-a=psave]', root).onclick = async () => {
          const d = { host: val('phost'), port: +val('pport') || 8006, user: val('puser'), verify: $('[name=pverify]', root).checked, cpu: $('[name=pcpu]', root).checked, label: $('input[name=plabel]:checked', root).value, show: pveShow };
          if (val('ppw')) d.password = val('ppw');
          out.innerHTML = `<div class="msg info">${t('Verbinde …')}</div>`;
          try {
            pveCfg = await api('pve/config', { json: d });
            $('[name=ppw]', root).value = '';
            const r = await api('pve/all');
            pveList = r.guests;
            out.innerHTML = `<div class="msg ok">${t('Verbunden – {n} VMs/Container gefunden.', { n: pveList.length })}</div>`;
            renderList();
            pvePoll();
          } catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
        const off = $('[data-a=poff]', root);
        if (off) off.onclick = async () => {
          if (!window.confirm(t('Proxmox-Anbindung entfernen?'))) return;
          pveCfg = await api('pve/config', { json: { host: '', clear_password: true, show: {} } });
          pveList = null; pveShow = {};
          drawPve(); pvePoll();
        };
        if (c.enabled && !pveList) {
          api('pve/all').then((r) => { pveList = r.guests; if (tab === 'pve') renderList(); })
            .catch((e) => { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; });
        } else renderList();
      };

      const drawSec = () => {
        root.innerHTML = `<div class="cfg-form">
          <h3>${t('Zugangsschutz für diese Web-Oberfläche')}</h3>
          <p class="hint">${t('Wer die Seite öffnen kann, hat Zugriff auf alle eingetragenen Rechner. Mit einem Passwort wird beim Öffnen eine Anmeldung verlangt.')}</p>
          <p>${t('Status')}: <b>${authState.protected ? t('Mit Login (Passwort aktiv)') : t('Ohne Login (kein Passwort gesetzt)')}</b></p>
          <div class="frow"><div class="field"><label>${t('Neues Passwort (leer = Schutz aufheben)')}</label><input type="password" name="apw" autocomplete="new-password"></div>
          <div class="field"><label>${t('Wiederholen')}</label><input type="password" name="apw2" autocomplete="new-password"></div></div>
          <button class="btn primary" data-a="setpw">${t('Übernehmen')}</button> ${authState.protected ? `<button class="btn" data-a="logout">${t('Abmelden')}</button>` : ''}
          <div class="out"></div>
          <h3 style="margin-top:28px">${t('Gespeicherte Zugangsdaten')}</h3>
          <p class="hint">${t('SSH-Passwörter, private Schlüssel und das Proxmox-Passwort werden auf dem Server verschlüsselt (AES, Schlüsseldatei getrennt, nur für den Dienst lesbar) abgelegt. Die Web-Oberfläche zeigt nur „gespeichert“ an – auslesen lassen sie sich darüber nicht, außer über die verschlüsselte Exportdatei. Das Zugangspasswort selbst wird nur als PBKDF2-Hash gespeichert.')}</p>
          <h3 style="margin-top:28px">${t('Öffentlicher App-Schlüssel')}</h3>
          <p class="hint">${t('Diesen Schlüssel kann man auch von Hand in <code>~/.ssh/authorized_keys</code> eines Rechners eintragen und dort „App-Schlüssel“ als Anmeldung wählen.')}</p>
          <div class="pubkey">${esc(pub || t('lade …'))}</div>
          <button class="btn" data-a="cp" style="margin-top:8px">${t('Kopieren')}</button>
        </div>`;
        $('[data-a=setpw]', root).onclick = async () => {
          const a = $('[name=apw]', root).value, b = $('[name=apw2]', root).value;
          const out = $('.out', root);
          if (a !== b) { out.innerHTML = `<div class="msg err">${t('Die Passwörter stimmen nicht überein.')}</div>`; return; }
          try { const r = await api('auth/password', { json: { password: a } }); authState.protected = r.protected; drawSec(); $('.out', root).innerHTML = `<div class="msg ok">${r.protected ? t('Passwortschutz aktiv.') : t('Passwortschutz aufgehoben.')}</div>`; }
          catch (e) { out.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        };
        const lo = $('[data-a=logout]', root);
        if (lo) lo.onclick = async () => { await api('auth/logout', { json: {} }); location.reload(); };
        $('[data-a=cp]', root).onclick = () => { navigator.clipboard?.writeText(pub).then(() => toast(t('Kopiert'), 'ok'), () => toast(t('Bitte markieren und kopieren'))); };
      };

      const drawGen = () => {
        root.innerHTML = `<div class="cfg-form">
          <h3>${t('Sprache')} / Language</h3>
          <div class="radio-row" style="margin-top:8px">
            <label><input type="radio" name="lang" value="de" ${LANG === 'de' ? 'checked' : ''}> Deutsch</label>
            <label><input type="radio" name="lang" value="en" ${LANG === 'en' ? 'checked' : ''}> English</label>
          </div>
          <p class="hint">${t('Die Seite wird nach dem Umschalten neu geladen.')}</p>
          <h3 style="margin-top:26px">${t('Name oben links (neben der Uhr)')}</h3>
          <div class="frow" style="align-items:flex-end">
            <div class="field" style="flex:1"><label>${t('Eigener Name, z. B. „Mein Heimnetz“ (leer = SSH File Copy)')}</label><input name="brand" maxlength="40" value="${esc($('#brandName').textContent === BRAND_DEF ? '' : $('#brandName').textContent)}" placeholder="SSH File Copy"></div>
            <div class="field" style="flex:none"><button class="btn primary" data-a="brand">${t('Übernehmen')}</button></div>
          </div>
          <h3 style="margin-top:26px">${t('Rechtschreibprüfung (Editor und Notizen)')}</h3>
          <div class="frow" style="align-items:flex-end">
            <div class="field" style="flex:1"><label>${t('Sprache / Wörterbuch')}</label><select name="spell"><option value="">${t('lade …')}</option></select></div>
          </div>
          <p class="hint sp-hint">${t('Ein- und ausschalten mit dem ABC-Knopf in der Leiste von Editor bzw. Notizen. Geprüft wird auf dem Server mit hunspell oder aspell; „Browser“ nutzt die Prüfung des Browsers.')}</p>
          <h3 style="margin-top:26px">${t('Beim Start öffnen')}</h3>
          <div class="radio-row" style="margin-top:8px">
            ${[['desk', t('Virtueller Desktop')], ['classic', t('Klassische Ansicht')], ['last', t('Wie zuletzt benutzt')]].map(([v, l]) => `<label><input type="radio" name="startview" value="${v}" ${LS.get('startView', 'last') === v ? 'checked' : ''}> ${l}</label>`).join('\n            ')}
          </div>
          <p class="hint">${t('Gilt für diesen Browser.')} ${t('So kann der PC mit dem Desktop starten und das Handy mit der klassischen Ansicht.')}</p>
          <h3 style="margin-top:26px">${t('Design')}</h3>
          <div class="radio-row" style="margin-top:8px">
            <label><input type="radio" name="theme" value="dark" ${THEME.pref === 'dark' ? 'checked' : ''}> ${t('Dunkel')}</label>
            <label><input type="radio" name="theme" value="light" ${THEME.pref === 'light' ? 'checked' : ''}> ${t('Hell')}</label>
            <label><input type="radio" name="theme" value="auto" ${THEME.pref === 'auto' ? 'checked' : ''}> ${t('Automatisch (wie das Betriebssystem)')}</label>
          </div>
          <p class="hint">${t('Gilt sofort und für alle Browser, die diese Oberfläche öffnen.')}</p>
          <h3 style="margin-top:26px">${t('Stil')}</h3>
          <div class="cfg-style" style="margin-top:8px"></div>
          <p class="hint">${t('Derselbe Stil wie im Erscheinungsbild des Desktops. Ein Stil bringt sein eigenes helles oder dunkles Design mit, „Standard“ folgt der Einstellung darüber.')} ${t('Gilt für diesen Browser.')}</p>
          <h3 style="margin-top:26px">${t('Werkzeugleiste (links)')}</h3>
          <div class="radio-row" style="margin-top:8px">
            <label><input type="radio" name="tbtext" value="1" ${LS.get('tbText', false) ? 'checked' : ''}> ${t('Mit Text')}</label>
            <label><input type="radio" name="tbtext" value="0" ${LS.get('tbText', false) ? '' : 'checked'}> ${t('Nur Symbole')}</label>
          </div>
          <div class="radio-row" style="margin-top:8px">
            <label><input type="radio" name="tbcols" value="1" ${LS.get('tbCols', 2) === 1 ? 'checked' : ''}> ${t('Eine Spalte')}</label>
            <label><input type="radio" name="tbcols" value="2" ${LS.get('tbCols', 2) === 2 ? 'checked' : ''}> ${t('Zwei Spalten')}</label>
          </div>
          <p class="hint">${t('Gilt für diesen Browser.')}</p>
          <h3 style="margin-top:26px">${t('Editor und Notizen')}</h3>
          <div class="radio-row" style="margin-top:8px">
            <label><input type="radio" name="areawin" value="0" ${LS.get('areaWin', false) ? '' : 'checked'}> ${t('Im Bereich des Datei-Explorers')}</label>
            <label><input type="radio" name="areawin" value="1" ${LS.get('areaWin', false) ? 'checked' : ''}> ${t('Als eigenes Fenster (verschiebbar, wie Belegung)')}</label>
          </div>
          <p class="hint">${t('Gilt für diesen Browser.')} ${t('Lage und Größe der Fenster werden gemerkt.')}</p>
        </div>`;
        const saveBrand = async () => {
          try { const r = await api('settings', { json: { brand: $('[name=brand]', root).value } }); applyBrand(r.brand); toast(t('Gespeichert'), 'ok'); }
          catch (e) { toast(e.message, 'err'); }
        };
        $('[data-a=brand]', root).onclick = saveBrand;
        DX.styleBox($('.cfg-style', root));
        api('spell/langs').then((d) => {
          const sel = $('[name=spell]', root);
          if (!sel) return;
          const auto = t('Automatisch') + (d.lang && d.lang !== 'browser' ? ` (${d.lang})` : '');
          sel.innerHTML = `<option value="">${esc(auto)}</option>` + d.langs.map((l) => `<option value="${esc(l)}">${esc(l)} – ${esc(d.engines[l])}</option>`).join('') + `<option value="browser">${t('Browser (eingebaute Prüfung)')}</option>`;
          sel.value = d.setting || '';
          if (!d.langs.length) $('.sp-hint', root).insertAdjacentHTML('beforeend', ' <b>' + t('Auf dem Server ist kein Wörterbuch installiert (z. B. apt install hunspell hunspell-de-de).') + '</b>');
          sel.onchange = async () => {
            try { await api('settings', { json: { spell_lang: sel.value } }); await spellInit(true); toast(t('Gespeichert'), 'ok'); }
            catch (e) { toast(e.message, 'err'); }
          };
        }).catch(() => {});
        root.querySelectorAll('input[name=tbtext]').forEach((r) => (r.onchange = () => { LS.set('tbText', r.value === '1'); applyTbLayout(); }));
        root.querySelectorAll('input[name=tbcols]').forEach((r) => (r.onchange = () => { LS.set('tbCols', +r.value); applyTbLayout(); }));
        root.querySelectorAll('input[name=startview]').forEach((r) => (r.onchange = () => { LS.set('startView', r.value); toast(t('Gespeichert'), 'ok'); }));
        root.querySelectorAll('input[name=areawin]').forEach((r) => (r.onchange = () => { LS.set('areaWin', r.value === '1'); areaRemount(); }));
        root.querySelectorAll('input[name=lang]').forEach((r) => (r.onchange = async () => {
          try { await api('settings', { json: { lang: r.value } }); LS.set('lang', r.value); location.reload(); }
          catch (e) { toast(e.message, 'err'); }
        }));
        root.querySelectorAll('input[name=theme]').forEach((r) => (r.onchange = async () => {
          applyTheme(r.value);
          try { await api('settings', { json: { theme: r.value } }); } catch (e) { toast(e.message, 'err'); }
        }));
      };

      // Komplette Konfiguration als verschlüsselte Datei sichern / einlesen
      const drawBak = () => {
        root.innerHTML = `<div class="cfg-form">
          <h3>${t('Konfiguration exportieren')}</h3>
          <p class="hint">${t('Speichert alles in einer Datei: Rechner samt Passwörtern und Schlüsseln, Links, Favoriten, Alias, Proxmox, rclone-Einstellung, Drop Save, Notizen, Install-Skripte, Wörterbuch, App-Schlüssel und die Ansicht dieses Browsers. Die Datei ist mit dem Passwort verschlüsselt – ohne das Passwort lässt sie sich nicht mehr öffnen.')}</p>
          <div class="frow"><div class="field"><label>${t('Passwort für die Datei (mindestens 8 Zeichen)')}</label><input type="password" name="xp1" autocomplete="new-password"></div>
          <div class="field"><label>${t('Wiederholen')}</label><input type="password" name="xp2" autocomplete="new-password"></div></div>
          ${authState.protected ? `<div class="frow"><div class="field"><label>${t('Zugangspasswort dieser Oberfläche (zur Sicherheit)')}</label><input type="password" name="xlp" autocomplete="off"></div></div>` : ''}
          <button class="btn primary" data-a="exp">${t('Exportieren')}</button>
          <div class="out" data-o="exp"></div>
          <h3 style="margin-top:28px">${t('Konfiguration importieren')}</h3>
          <p class="hint">${t('Exportdatei wählen und das Passwort der Datei eingeben. Danach wird angezeigt, was darin steht; geändert wird erst nach „Jetzt importieren“.')}</p>
          <div class="frow"><div class="field"><label>${t('Exportdatei')}</label><input type="file" name="ifile" accept=".json,application/json"></div>
          <div class="field"><label>${t('Passwort der Datei')}</label><input type="password" name="ipw" autocomplete="off"></div></div>
          <button class="btn" data-a="chk">${t('Datei prüfen')}</button>
          <div class="out" data-o="imp"></div>
        </div>`;
        const say = (o, kind, text) => { const el = $(`[data-o=${o}]`, root); if (el) el.innerHTML = text ? `<div class="msg ${kind}">${esc(text)}</div>` : ''; };
        const val = (n) => { const el = $(`[name=${n}]`, root); return el ? el.value : ''; };

        $('[data-a=exp]', root).onclick = async (ev) => {
          const btn = ev.currentTarget, pw = val('xp1');
          if (pw.length < 8) return say('exp', 'err', t('Das Passwort muss mindestens 8 Zeichen haben.'));
          if (pw !== val('xp2')) return say('exp', 'err', t('Die Passwörter stimmen nicht überein.'));
          const browser = {};
          for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('sfc.')) browser[k] = localStorage.getItem(k); }
          btn.disabled = true;
          say('exp', 'info', t('Datei wird erstellt …'));
          try {
            const r = await api('config/export', { json: { password: pw, login_password: val('xlp'), browser } });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([r.content], { type: 'application/json' }));
            a.download = r.name;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
            say('exp', r.lost ? 'err' : 'ok', t('Gespeichert als {n}', { n: r.name }) + (r.lost ? '\n' + t('{n} gespeicherte Passwörter waren nicht lesbar und fehlen in der Datei.', { n: r.lost }) : ''));
          } catch (e) { say('exp', 'err', e.message); }
          btn.disabled = false;
        };

        let content = '';
        const reset = () => { content = ''; say('imp', '', ''); };
        $('[name=ifile]', root).onchange = reset;
        $('[name=ipw]', root).oninput = reset;
        $('[data-a=chk]', root).onclick = async (ev) => {
          const btn = ev.currentTarget, f = $('[name=ifile]', root).files[0], pw = val('ipw');
          if (!f) return say('imp', 'err', t('Bitte eine Exportdatei wählen.'));
          btn.disabled = true;
          say('imp', 'info', t('Datei wird geprüft …'));
          try {
            const txt = await f.text();
            const r = await api('config/import', { json: { content: txt, password: pw } });
            content = txt;
            showImport(r, pw);
          } catch (e) { say('imp', 'err', e.message); }
          btn.disabled = false;
        };

        const showImport = (r, pw) => {
          const out = $('[data-o=imp]', root);
          if (!out) return;
          const extra = [[r.links, t('Links')], [r.favorites, t('Favoriten')], [r.aliases, 'Alias'], [r.redesk, 'ReDesk']].filter(([n]) => n).map(([n, l]) => `${n} ${l}`)
            .concat(r.proxmox ? ['Proxmox'] : [], r.rclone ? ['rclone'] : [], r.dropsave ? ['Drop Save'] : []);
          const box = (k, label, on = true) => `<label style="display:block;margin:6px 0"><input type="checkbox" data-p="${k}" ${on ? 'checked' : ''}> ${label}</label>`;
          out.innerHTML = `<div class="msg info">${t('Export von „{b}“ vom {d}', { b: esc(r.brand), d: esc(fmtDateLong(r.created)) })}</div>
            ${box('config', `<b>${t('Einstellungen und {n} Rechner', { n: r.hosts.length })}</b>${r.hosts.length ? ': ' + esc(r.hosts.join(', ')) : ''}${extra.length ? '<br><small>' + esc(extra.join(' · ')) + '</small>' : ''}`)}
            ${r.key ? box('key', t('App-Schlüssel (für Rechner mit Anmeldung „App-Schlüssel“)')) : ''}
            ${r.notes ? box('notes', t('{n} Notizen', { n: r.notes })) : ''}
            ${r.scripts ? box('scripts', t('{n} Install-Skripte', { n: r.scripts })) : ''}
            ${r.words ? box('words', t('Eigenes Wörterbuch')) : ''}
            ${r.browser ? box('browser', t('Ansicht (Schriftgröße, Spalten, Farben …) für diesen Browser')) : ''}
            ${r.login ? box('login', t('Zugangspasswort (Login) aus der Datei übernehmen'), !r.cur_login) : ''}
            <p class="hint">${t('Die gewählten Teile werden ersetzt, nicht zusammengeführt. Der bisherige Stand wird vorher auf dem Server gesichert.')} ${r.cur_login ? t('Der Login dieser Oberfläche bleibt, wenn der Haken beim Zugangspasswort fehlt.') : ''}</p>
            <button class="btn primary" data-a="imp">${t('Jetzt importieren')}</button><div class="out" data-o="run"></div>`;
          const on = (k) => { const c = $(`[data-p=${k}]`, out); return !!(c && c.checked); };
          $('[data-a=imp]', out).onclick = async (ev) => {
            const btn = ev.currentTarget;
            const parts = ['config', 'key', 'notes', 'scripts', 'words'].filter(on);
            if (!parts.length && !on('browser')) return say('run', 'err', t('Nichts ausgewählt'));
            btn.disabled = true;
            try {
              const d = await api('config/import', { json: { content, password: pw, apply: true, parts, login: on('login'), browser: on('browser') } });
              if (d.browser) for (const [k, v] of Object.entries(d.browser)) if (k.startsWith('sfc.') && typeof v === 'string') localStorage.setItem(k, v);
              say('run', 'ok', t('Import fertig. Alter Stand: {n}. Die Seite wird neu geladen …', { n: d.backup }));
              setTimeout(() => location.reload(), 1800);
            } catch (e) { say('run', 'err', e.message); btn.disabled = false; }
          };
        };
      };

      const drawHelp = () => { root.innerHTML = `<div class="cfg-form help-body">${helpHtml()}</div>`; };
      draw();
    },
  });
}

// ------------------------------------------------------------------ Ersteinrichtung
function setupDialog() {
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'login setup';
    let lang = LANG, mode = 'login';
    const draw = () => {
      const T = (x, v) => tLang(lang, x, v);
      d.innerHTML = `<form>
        <h1>SSH File Copy</h1>
        <div class="radio-row" style="margin-bottom:14px">
          <label><input type="radio" name="lang" value="de" ${lang === 'de' ? 'checked' : ''}> Deutsch</label>
          <label><input type="radio" name="lang" value="en" ${lang === 'en' ? 'checked' : ''}> English</label>
        </div>
        <p>${T('Willkommen! Wie soll SSH File Copy dauerhaft verwendet werden?')}</p>
        <label class="choice ${mode === 'login' ? 'on' : ''}"><input type="radio" name="mode" value="login" ${mode === 'login' ? 'checked' : ''}>
          <b>${T('Mit Login')}</b><span>${T('Beim Öffnen wird ein Passwort verlangt. Empfohlen, wenn andere im Netz die Seite erreichen können.')}</span></label>
        <label class="choice ${mode === 'open' ? 'on' : ''}"><input type="radio" name="mode" value="open" ${mode === 'open' ? 'checked' : ''}>
          <b>${T('Ohne Login')}</b><span>${T('Jeder, der die Seite öffnen kann, hat sofort Zugriff auf alle eingetragenen Rechner.')}</span></label>
        <div class="pw" ${mode === 'login' ? '' : 'hidden'}>
          <div class="field"><label>${T('Passwort')}</label><input type="password" name="p1" autocomplete="new-password"></div>
          <div class="field"><label>${T('Wiederholen')}</label><input type="password" name="p2" autocomplete="new-password"></div>
        </div>
        <p class="hint">${T('Später jederzeit änderbar unter Config → Sicherheit.')}</p>
        <div class="out"></div>
        <button class="btn primary" style="width:100%;margin-top:8px">${T('Weiter')}</button>
      </form>`;
      d.querySelectorAll('input[name=lang]').forEach((r) => (r.onchange = () => { lang = r.value; draw(); }));
      d.querySelectorAll('input[name=mode]').forEach((r) => (r.onchange = () => { mode = r.value; draw(); }));
      const p1 = $('[name=p1]', d);
      if (p1) p1.focus();
      $('form', d).onsubmit = async (e) => {
        e.preventDefault();
        const out = $('.out', d);
        const body = { lang, mode };
        if (mode === 'login') {
          const a = $('[name=p1]', d).value, b = $('[name=p2]', d).value;
          if (!a) { out.innerHTML = `<div class="msg err">${T('Bitte ein Passwort angeben')}</div>`; return; }
          if (a !== b) { out.innerHTML = `<div class="msg err">${T('Die Passwörter stimmen nicht überein.')}</div>`; return; }
          body.password = a;
        }
        try {
          await api('auth/setup', { json: body });
          LS.set('lang', lang);
          location.reload();
          resolve();
        } catch (err) { out.innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
      };
    };
    draw();
    document.body.appendChild(d);
  });
}

// ------------------------------------------------------------------ Proxmox-Leiste
const PVE = { enabled: false, guests: [], nodes: [], cpu: false, label: 'name', busy: {}, timer: null, error: null };
// Proxmox-Status regelmäßig holen (15 s, mit CPU-Anzeige 5 s, während Schaltvorgängen 3 s).
async function pvePoll() {
  clearTimeout(PVE.timer);
  if (document.hidden) { PVE.timer = setTimeout(pvePoll, 15000); return; }
  try {
    const r = await api('pve');
    PVE.enabled = r.enabled; PVE.guests = r.guests || []; PVE.nodes = r.nodes || []; PVE.cpu = !!r.cpu; PVE.label = r.label || 'name'; PVE.error = r.error || null;
  } catch (e) { PVE.error = e.status === 401 ? null : e.message; }
  for (const g of PVE.guests) {
    // Von hier gestartetes Backup beendet → einmal melden (sfc.bkSeen: auch nach Neuladen nicht doppelt)
    const bk = g.backup;
    if (bk && !bk.running && LS.get('bkSeen', []).indexOf(bk.upid) < 0) {
      LS.set('bkSeen', [...LS.get('bkSeen', []), bk.upid].slice(-20));
      const nm = g.name || String(g.vmid);
      if (bk.ok) toast(t('Backup von {n} fertig', { n: nm }), 'ok');
      else toast(t('Backup von {n} fehlgeschlagen: {e}', { n: nm, e: bk.msg }), 'err');
    }
    const b = PVE.busy[g.vmid];
    if (b && (Date.now() - b.t > 180000 || g.status === b.want)) delete PVE.busy[g.vmid];
  }
  renderPve();
  PVE.timer = setTimeout(pvePoll, Object.keys(PVE.busy).length ? 3000 : PVE.cpu || PVE.guests.some(pveBackupOn) ? 5000 : 15000);
}
const pveBackupOn = (g) => !!(g && g.backup && g.backup.running);
// Sekunden → „2d 3h 5min“.
function fmtUptime(s) {
  if (!s) return '';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return (d ? d + 'd ' : '') + (h ? h + 'h ' : '') + m + 'min';
}
// Proxmox-Leiste zeichnen: CPU-Last je Knoten und ein Knopf je VM/LXC.
function renderPve() {
  if (S.desk) DT.pveSync();
  const bar = $('#pveInner');
  const show = PVE.enabled && (PVE.guests.length || PVE.error || (PVE.cpu && PVE.nodes.length));
  if (!show) { bar.innerHTML = ''; return; }
  const chips = PVE.guests.map((g) => {
    const run = g.status === 'running';
    // Backup geht vor: Proxmox meldet eine ausgeschaltete VM währenddessen teils als „running“
    const bk = pveBackupOn(g);
    const state = bk ? 'backup' : PVE.busy[g.vmid] ? 'busy' : run ? 'run' : 'stop';
    const label = PVE.label === 'id' ? String(g.vmid) : (g.name || String(g.vmid)).slice(0, 10);
    const tip = `${g.type === 'lxc' ? 'LXC' : 'VM'} ${g.vmid} – ${g.name}\nNode: ${g.node}\n${t('Status')}: ${bk ? t('Backup läuft') + (g.backup.started ? ' (' + fmtUptime(Date.now() / 1000 - g.backup.started) + ')' : '') : run ? t('läuft') : t('aus')}` +
      (run && !bk ? `\n${t('Laufzeit')}: ${fmtUptime(g.uptime)}\nCPU: ${(g.cpu * 100).toFixed(0)} % · RAM: ${fmtSize(g.mem)} / ${fmtSize(g.maxmem)}` : '') +
      (bk ? '' : `\n\n${run ? t('Klick = Herunterfahren …') : t('Klick = Starten / Backup …')}`);
    return `<button class="pv-chip ${state}" data-id="${g.vmid}" title="${esc(tip)}"><i class="pv-dot ${state}"></i><span>${esc(label)}</span></button>`;
  }).join('');
  const cpu = PVE.cpu && PVE.nodes.length ? `<span class="pv-cpu">${PVE.nodes.map((n) => {
    const pct = Math.round((n.cpu || 0) * 100);
    const lvl = n.status !== 'online' ? 'off' : pct >= 80 ? 'hi' : pct >= 50 ? 'mid' : 'lo';
    const tip = `Node ${n.node}: ${n.status === 'online' ? `CPU ${pct} % (${t('{n} Kerne', { n: n.maxcpu })}) · RAM ${fmtSize(n.mem)} / ${fmtSize(n.maxmem)}` : t('offline')}`;
    return `<span class="pv-node" title="${esc(tip)}">${PVE.nodes.length > 1 ? `<em>${esc(n.node)}</em>` : 'CPU'}<i class="pv-meter"><i class="${lvl}" style="width:${n.status === 'online' ? pct : 0}%"></i></i><b class="${lvl}">${n.status === 'online' ? pct + ' %' : '–'}</b></span>`;
  }).join('')}</span>` : '';
  bar.innerHTML = `<span class="pv-title" title="Proxmox VE">PVE</span>${cpu}${chips}${PVE.error ? `<span class="pv-err" title="${esc(PVE.error)}">⚠ ${esc(PVE.error.slice(0, 80))}</span>` : ''}`;
  bar.querySelectorAll('.pv-chip').forEach((b) => (b.onclick = () => pveAction(PVE.guests.find((g) => g.vmid === +b.dataset.id))));
}
// Backup (vzdump) einer ausgeschalteten Maschine starten. Gibt es mehrere Backup-Speicher, wird gefragt.
async function pveBackup(g, nm) {
  try {
    const list = (await api('pve/storages?' + qs({ node: g.node }))).storages;
    let storage = list[0].storage;
    if (list.length > 1) {
      const last = LS.get('bkStorage', '');
      storage = await modal({
        title: t('Backup erstellen') + ' – ' + nm,
        body: `<div class="field"><label>${t('Backup-Speicher')}</label><select class="bk-st">${list.map((x) => `<option value="${esc(x.storage)}" ${x.storage === last ? 'selected' : ''}>${esc(x.storage)} (${esc(x.type)}) – ${t('Frei')}: ${fmtSize(x.avail)}</option>`).join('')}</select></div>`,
        buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Backup erstellen'), cls: 'primary', default: true, value: (m) => $('.bk-st', m).value }],
      });
      if (!storage) return;
      LS.set('bkStorage', storage);
    }
    const r = await api('pve/backup', { json: { node: g.node, vmid: g.vmid, storage } });
    toast(t('Backup von {n} gestartet (Speicher {s})', { n: nm, s: storage }), 'ok');
    const cur = PVE.guests.find((x) => x.vmid === g.vmid) || g;
    cur.backup = { running: true, upid: r.upid, started: Date.now() / 1000 };
    renderPve();
    clearTimeout(PVE.timer);
    PVE.timer = setTimeout(pvePoll, 3000);
  } catch (e) { toast(e.message, 'err'); }
}
// Klick auf eine VM/LXC: Rückfrage, dann starten/herunterfahren/neu starten/ausschalten.
async function pveAction(g) {
  if (!g) return;
  const run = g.status === 'running';
  const kind = g.type === 'lxc' ? t('Container') : 'VM';
  const nm = `${kind} ${g.vmid}${g.name ? ' – ' + g.name : ''}`;
  if (pveBackupOn(g)) { toast(t('{n}: Backup läuft noch – bitte warten', { n: nm })); return; }
  const buttons = [{ label: t('Abbrechen'), value: null }];
  if (run) {
    buttons.push({ label: t('Neu starten'), value: 'reboot', left: true });
    buttons.push({ label: t('Hart ausschalten'), value: 'stop', cls: 'danger', left: true });
    buttons.push({ label: t('Herunterfahren'), value: 'shutdown', cls: 'primary danger', default: true });
  } else {
    buttons.push({ label: t('Backup erstellen'), value: 'backup', cls: 'bk' });
    buttons.push({ label: t('Starten'), value: 'start', cls: 'primary', default: true });
  }
  const act = await modal({
    title: nm,
    body: `<p><span class="pv-dot ${run ? 'run' : 'stop'}"></span> ${run ? t('läuft seit {u}', { u: fmtUptime(g.uptime) }) : t('ist ausgeschaltet')} · Node <b>${esc(g.node)}</b></p>
      <p>${run ? t('Herunterfahren (sauberes Shutdown über ACPI bzw. im Container)?') : t('Jetzt starten oder ein Backup erstellen?')}</p>`,
    buttons,
  });
  if (act) pveDo(g, act);
}
// Eine Aktion ausführen (Dialog oben, Startmenü des Desktops)
async function pveDo(g, act) {
  const nm = `${g.type === 'lxc' ? t('Container') : 'VM'} ${g.vmid}${g.name ? ' – ' + g.name : ''}`;
  if (pveBackupOn(g)) { toast(t('{n}: Backup läuft noch – bitte warten', { n: nm })); return; }
  if (act === 'backup') { pveBackup(g, nm); return; }
  if (act === 'stop' && !window.confirm(t('Wirklich hart ausschalten? Ungespeicherte Daten in der Maschine gehen verloren.'))) return;
  try {
    await api('pve/action', { json: { node: g.node, type: g.type, vmid: g.vmid, action: act } });
    PVE.busy[g.vmid] = { want: act === 'shutdown' || act === 'stop' ? 'stopped' : 'running', t: Date.now() };
    toast({ start: t('{n} wird gestartet …'), shutdown: t('{n} wird heruntergefahren …'), reboot: t('{n} wird neu gestartet …'), stop: t('{n} wird ausgeschaltet …') }[act].replace('{n}', nm), 'ok');
    renderPve();
    clearTimeout(PVE.timer);
    PVE.timer = setTimeout(pvePoll, act === 'reboot' ? 8000 : 2500);
    if (act === 'reboot') setTimeout(() => delete PVE.busy[g.vmid], 20000);
  } catch (e) { toast(e.message, 'err'); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && PVE.enabled) pvePoll(); });

// ------------------------------------------------------------------ rclone-Leiste
// Unter der Proxmox-Leiste: je Verbindung aus der rclone.conf des rclone-Rechners ein Knopf
// mit freiem Speicher. Klick = im aktiven Fenster öffnen; Ablegen = dorthin kopieren/hochladen.
const RC = { enabled: false, remotes: [], about: {}, error: null, host: '', timer: null };
async function rcLoad(force = false) {
  try {
    const r = await api('rclone' + (force ? '?force=1' : ''));
    RC.enabled = !!r.enabled; RC.remotes = r.remotes || []; RC.error = r.error || null; RC.host = r.host || '';
  } catch (e) { RC.enabled = false; RC.remotes = []; RC.error = null; }
  S.rcHosts = RC.remotes.map((r) => ({ id: 'rc:' + r.name, name: r.name, rc: true, type: r.type, start: '/', user: 'rclone', host: r.type, port: '' }));
  if (force) RC.about = {};
  renderRc();
  rcAbout(force);
  S.panes.forEach((p) => { if (isRc(p.host)) p.render(); });
}
// Freien Speicher aller Verbindungen holen (Server merkt ihn sich 5 min).
async function rcAbout(force = false) {
  clearTimeout(RC.timer);
  await Promise.all(RC.remotes.map(async (r) => {
    try { RC.about[r.name] = await api('rclone/about?' + qs({ remote: r.name, ...(force ? { force: 1 } : {}) })); }
    catch (e) { RC.about[r.name] = { error: e.message }; }
  }));
  renderRc();
  RC.timer = setTimeout(() => { if (!document.hidden) rcAbout(); else RC.timer = setTimeout(rcAbout, 60000); }, 300000);
}
// rclone-Leiste zeichnen.
function renderRc() {
  const bar = $('#rcbar');
  if (!bar) return;
  if (!RC.enabled) { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  const act = AP() && AP().host;
  const hostName = S.hosts.find((h) => h.id === RC.host)?.name || '';
  const chips = RC.remotes.map((r) => {
    const a = RC.about[r.name];
    const id = 'rc:' + r.name;
    let free = '', meter = '', tip = `rclone: ${r.name} (${r.type})`;
    if (a && !a.error && a.free != null) {
      free = `<b class="rc-free">${fmtSize(a.free)} ${t('frei')}</b>`;
      tip += `\n${t('Frei')}: ${fmtSize(a.free)}`;
      if (a.total) {
        const pct = Math.round((a.used || 0) * 100 / a.total);
        const lvl = pct >= 90 ? 'hi' : pct >= 75 ? 'mid' : 'lo';
        meter = `<i class="rc-meter"><i class="${lvl}" style="width:${pct}%"></i></i>`;
        tip += ` · ${t('Belegt')}: ${fmtSize(a.used || 0)} / ${fmtSize(a.total)} (${pct} %)`;
      }
    } else if (a && a.error) tip += `\n${a.error}`;
    else if (!a) free = '<b class="rc-free wait">…</b>';
    tip += `\n\n${t('Klick = im aktiven Fenster öffnen · Dateien hierher ziehen = kopieren (Umschalt = verschieben)')}`;
    return `<button class="rc-chip${act === id ? ' on' : ''}" data-id="${esc(id)}" title="${esc(tip)}"><span class="rc-n">${esc(r.name)}</span><em>${esc(r.type)}</em>${meter}${free}</button>`;
  }).join('');
  bar.innerHTML = `<span class="rc-title" title="${esc(t('rclone-Verbindungen auf {h}', { h: hostName }))}">☁ rclone</span>${chips}` +
    (RC.error ? `<span class="pv-err" title="${esc(RC.error)}">⚠ ${esc(RC.error.slice(0, 100))}</span>` : '') +
    (!RC.remotes.length && !RC.error ? `<span class="rc-empty">${t('Keine Verbindungen in der rclone-Konfiguration gefunden')}</span>` : '') +
    `<button class="rc-reload" title="${t('rclone-Konfiguration neu einlesen')}">${svg('refresh')}</button>`;
  $('.rc-reload', bar).onclick = () => rcLoad(true);
  bar.querySelectorAll('.rc-chip').forEach((b) => {
    const id = b.dataset.id;
    b.onclick = () => AP().setHost(id);
    b.addEventListener('dragover', (e) => { if (dsAccepts(e)) { e.preventDefault(); e.stopPropagation(); b.classList.add('over'); } });
    b.addEventListener('dragleave', () => b.classList.remove('over'));
    b.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.classList.remove('over');
      dropOverlay(false);
      const d = e.dataTransfer.getData('application/x-sfc');
      if (d) { const src = JSON.parse(d); transferDialog(e.shiftKey ? 'move' : 'copy', { host: src.host, paths: src.paths }, { host: id, dir: '' }); return; }
      const p = S.panes.find((x) => x.host === id);
      const files = await collectDropped(e);
      if (files.files.length || files.dirs.length) uploadFiles(id, p ? p.path : '/', files.files, files.dirs);
    });
  });
}

// ------------------------------------------------------------------ Favoriten-Leiste
// Unter der rclone-Leiste: gemerkte Ordner (Name, Rechner, Pfad). Anlegen über das Kontextmenü
// („Als Favorit hinzufügen …“), bearbeiten in Config → Favoriten.
const FAV = { list: [] };
async function favLoad() {
  try { FAV.list = (await api('favorites')).favorites || []; } catch { FAV.list = []; }
  renderFav();
}
async function favSave(list) {
  const r = await api('favorites', { json: { favorites: list } });
  FAV.list = r.favorites;
  renderFav();
  return FAV.list;
}
// Favoriten sind Ordner {host, path} oder Einträge aus ReDesk/SYNC {type, ref}; diese haben eigene Farben (Klasse f-…).
const favCls = (f) => (f.type ? ' f-' + f.type : '');
const favIcon = (f) => ({ redesk: 'screen', sync: 'refresh' }[f.type] || 'star');
const favTip = (f) => (f.type === 'redesk' ? `ReDesk: ${f.name}\n${t('Klick = verbinden · Rechtsklick = Menü')}` : f.type === 'sync' ? `SYNC: ${f.name}\n${t('Klick = Sync starten · Rechtsklick = Menü')}` : `${hostById(f.host)?.name || f.host}: ${f.path}`);
// Kontextmenü-Einträge für ReDesk- und SYNC-Favoriten
const favItems = (f) => (f.type === 'redesk'
  ? [['screen', t('Verbinden'), () => redeskFav(f.ref)], ['more', t('ReDesk-Fenster öffnen'), () => redeskWin()]]
  : [['play', t('Sync starten'), () => syncFav(f.ref)], ['info', t('Protokoll'), () => syncLog({ id: f.ref, name: f.name })], ['more', t('SYNC-Fenster öffnen'), () => syncWin()]]);
const favHas = (type, ref) => FAV.list.some((f) => f.type === type && f.ref === ref);
// Stern-Knopf in ReDesk und SYNC: zu den Favoriten hinzufügen bzw. wieder entfernen
async function favToggle(type, ref, name) {
  const on = !favHas(type, ref);
  try {
    await favSave(on ? [...FAV.list, { type, ref, name }] : FAV.list.filter((f) => !(f.type === type && f.ref === ref)));
    toast(on ? t('Favorit „{n}“ hinzugefügt', { n: name }) : t('Favorit „{n}“ entfernt', { n: name }), 'ok');
  } catch (e) { toast(e.message, 'err'); }
}
const favBtn = (type, ref) => `<button class="fw-ib fav-st ${favHas(type, ref) ? 'on' : ''}" title="${favHas(type, ref) ? t('Aus den Favoriten entfernen') : t('Zu den Favoriten hinzufügen')}">${svg('star')}</button>`;
// Favorit im aktiven Fenster öffnen (anderer Rechner → Rechner wechseln).
function favOpen(f, pane = AP()) {
  if (f.type === 'redesk') { redeskFav(f.ref); return; }
  if (f.type === 'sync') { syncFav(f.ref); return; }
  if (!hostById(f.host)) { toast(t('Rechner des Favoriten „{n}“ gibt es nicht (mehr)', { n: f.name }), 'err'); return; }
  if (pane.host === f.host) pane.open(f.path); else pane.setHost(f.host, f.path);
}
// Ordner als Favorit merken (fragt nach dem Namen).
async function favAdd(host, path) {
  if (!host || !path) return;
  const name = await prompt_(t('Als Favorit hinzufügen'), t('Name des Favoriten ({h}: {p})', { h: hostById(host)?.name || host, p: path }), basename(path) || '/');
  if (!name || !name.trim()) return;
  try { await favSave([...FAV.list, { name: name.trim(), host, path }]); toast(t('Favorit „{n}“ hinzugefügt', { n: name.trim() }), 'ok'); }
  catch (e) { toast(e.message, 'err'); }
}
function renderFav() {
  const bar = $('#favbar');
  if (!bar) return;
  const act = AP();
  const chips = FAV.list.map((f, i) => {
    if (f.type) return `<button class="fav-chip${favCls(f)}" data-i="${i}" title="${esc(favTip(f))}">${svg(favIcon(f))}<span>${esc(f.name)}</span></button>`;
    const h = hostById(f.host);
    const on = act && act.host === f.host && act.path === f.path;
    return `<button class="fav-chip${on ? ' on' : ''}${h ? '' : ' gone'}" data-i="${i}" title="${esc(`${f.name}\n${h ? h.name : f.host + ' – ' + t('Rechner fehlt')}: ${f.path}\n\n${t('Klick = öffnen · Rechtsklick = Menü · Dateien hierher ziehen = kopieren (Umschalt = verschieben)')}`)}">${svg('star')}<span>${esc(f.name)}</span></button>`;
  }).join('');
  bar.innerHTML = `<span class="fav-title">★ ${t('Favoriten')}</span>${chips || `<span class="fav-empty">${t('Noch keine Favoriten – Rechtsklick auf einen Ordner → „Als Favorit hinzufügen …“')}</span>`}` +
    `<button class="fav-cfg" title="${t('Favoriten bearbeiten (Config → Favoriten)')}">${svg('rename')}</button>`;
  $('.fav-cfg', bar).onclick = () => configDialog(null, 'fav');
  bar.querySelectorAll('.fav-chip').forEach((b) => {
    const f = FAV.list[+b.dataset.i];
    b.onclick = () => favOpen(f);
    b.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const items = f.type ? favItems(f) : [['open', t('Öffnen'), () => favOpen(f)]];
      if (!f.type && otherPane()) items.push(['dual', t('Im anderen Fenster öffnen'), () => { setActive(otherPane().idx); favOpen(f); }]);
      if (!f.type && hostById(f.host) && !isRc(f.host)) items.push(['term', t('Terminal in diesem Ordner'), () => termNew(f.host, f.path)]);
      items.push('-');
      items.push(['rename', t('Umbenennen …'), async () => {
        const n = await prompt_(t('Favorit umbenennen'), t('Neuer Name'), f.name);
        if (n && n.trim()) favSave(FAV.list.map((x) => (x === f ? { ...x, name: n.trim() } : x))).catch((e) => toast(e.message, 'err'));
      }]);
      items.push(['more', t('Favoriten bearbeiten …'), () => configDialog(null, 'fav')]);
      items.push(['del', t('Entfernen'), async () => {
        if (await confirm_(t('Favorit entfernen'), (f.type ? t('„{n}“ aus der Favoritenleiste entfernen? (Der Eintrag selbst bleibt.)', { n: esc(f.name) }) : t('„{n}“ aus der Favoritenleiste entfernen? (Der Ordner selbst bleibt.)', { n: esc(f.name) })), t('Entfernen'), true))
          favSave(FAV.list.filter((x) => x !== f)).catch((e) => toast(e.message, 'err'));
      }, '', 'danger']);
      popMenu(ev, items);
    });
    if (f.type) return;
    b.addEventListener('dragover', (e) => { if (dsAccepts(e)) { e.preventDefault(); e.stopPropagation(); b.classList.add('over'); } });
    b.addEventListener('dragleave', () => b.classList.remove('over'));
    b.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.classList.remove('over');
      dropOverlay(false);
      if (!hostById(f.host)) return;
      const d = e.dataTransfer.getData('application/x-sfc');
      if (d) { const src = JSON.parse(d); transferDialog(e.shiftKey ? 'move' : 'copy', { host: src.host, paths: src.paths }, { host: f.host, dir: f.path }); return; }
      const files = await collectDropped(e);
      if (files.files.length || files.dirs.length) uploadFiles(f.host, f.path, files.files, files.dirs);
    });
  });
}

// ------------------------------------------------------------------ Drop Save
// Grünes Feld links in der oberen Leiste: Dateien/Ordner (aus einem Fenster oder vom eigenen PC)
// darauf ablegen → werden im Hintergrund in EIN festes, verschlüsseltes 7z-Archiv aufgenommen.
const DS = { cfg: null };
async function dsLoad() {
  try { DS.cfg = await api('dropsave/config'); } catch { DS.cfg = null; }
  dsRender();
}
function dsRender() {
  const b = $('#dropSave');
  const c = DS.cfg;
  const on = !!(c && c.enabled);
  b.classList.toggle('off', !on);
  const h = on && hostById(c.host);
  b.title = on
    ? t('Drop Save – hier abgelegte Dateien/Ordner werden verschlüsselt in das 7z-Archiv aufgenommen:') + `\n${h ? h.name : c.host}: ${c.path}`
    : t('Drop Save – noch nicht eingerichtet. Klick = Einstellungen (Config → Drop Save)');
}
const dsAccepts = (e) => e.dataTransfer && (e.dataTransfer.types.includes('application/x-sfc') || e.dataTransfer.types.includes('Files'));
(() => {
  const b = $('#dropSave');
  b.onclick = () => (DS.cfg && DS.cfg.enabled ? dsBrowse() : configDialog(null, 'ds'));
  b.addEventListener('dragenter', (e) => { if (dsAccepts(e)) { e.preventDefault(); b.classList.add('over'); } });
  b.addEventListener('dragover', (e) => { if (dsAccepts(e)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; b.classList.add('over'); } });
  b.addEventListener('dragleave', () => b.classList.remove('over'));
  b.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    b.classList.remove('over');
    dropOverlay(false);
    if (!DS.cfg || !DS.cfg.enabled) { toast(t('Drop Save ist noch nicht eingerichtet (Config → Drop Save)'), 'err'); configDialog(null, 'ds'); return; }
    const d = e.dataTransfer.getData('application/x-sfc');
    if (d) { const src = JSON.parse(d); dsSend({ src_host: src.host, items: src.paths }); return; }
    // vom eigenen PC: Einträge sofort einsammeln (dataTransfer ist nach dem ersten await leer)
    const got = collectDropped(e);
    dsUpload(got);
  });
})();
// Klick auf „Drop Save“: Passwort abfragen, dann Inhalt des Archivs anzeigen (Löschen, Umbenennen).
async function dsBrowse() {
  const pw = await modal({
    title: 'Drop Save',
    body: `<p class="hint">${t('Passwort des Drop-Save-Archivs eingeben, um den Inhalt anzuzeigen.')}</p>
      <div class="field"><label>${t('Passwort')}</label><input type="password" class="txt" autocomplete="off" autofocus></div>`,
    buttons: [{ label: t('Einstellungen …'), left: true, value: '\u0000cfg' }, { label: t('Abbrechen'), value: null }, { label: t('Öffnen'), cls: 'primary', default: true, value: (m) => $('input', m).value }],
  });
  if (pw === '\u0000cfg') { configDialog(null, 'ds'); return; }
  if (!pw) return;
  let data;
  try { data = await api('dropsave/list', { json: { password: pw } }); }
  catch (err) { toast(err.message, 'err'); return; }

  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  const h = hostById(DS.cfg.host);
  bg.innerHTML = `<div class="modal wide arch ds-arch">
    <h2>${svg('pack').replace('<svg', '<svg class="h-ic"')} Drop Save<small>${esc(h ? h.name : '')}: ${esc(data.path)}</small></h2>
    <div class="ar-bar">
      <button class="nbtn ar-up" title="${t('Übergeordneter Ordner')}">${svg('up')}</button>
      <div class="ar-path"></div>
      <input class="ar-filter" placeholder="${t('Filtern …')}" spellcheck="false">
    </div>
    <div class="ar-cols"><div><input type="checkbox" class="ar-all" title="${t('Alle markieren')}"></div><div>${t('Name')}</div><div class="r">${t('Größe')}</div><div class="r">${t('Geändert')}</div></div>
    <div class="ar-list"></div>
    <div class="mf"><span class="ar-info hint"></span><span style="flex:1"></span>
      <button class="btn" data-a="reload">${t('Aktualisieren')}</button>
      <button class="btn" data-a="mkdir">${t('Neuer Ordner …')}</button>
      <button class="btn" data-a="mv" disabled>${t('Verschieben nach …')}</button>
      <button class="btn" data-a="ren" disabled>${t('Umbenennen …')}</button>
      <button class="btn danger" data-a="del" disabled>${t('Löschen')}</button>
      <button class="btn primary" data-a="close">${t('Schließen')}</button></div>
  </div>`;
  $('#modalRoot').appendChild(bg);
  const list = $('.ar-list', bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (ev) => {
    if (document.querySelectorAll('#modalRoot > *').length > 1) return;
    if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
    else if (ev.key === 'Delete' && ev.target.tagName !== 'INPUT' && sel.size) { ev.preventDefault(); doDel(); }
    else if (ev.key === 'F2' && sel.size === 1) { ev.preventDefault(); doRen(); }
    else if (ev.key === 'F7') { ev.preventDefault(); doMkdir(); }
    else if (ev.key === 'F6' && sel.size) { ev.preventDefault(); doMoveDlg(); }
    else if (ev.key === 'Backspace' && ev.target.tagName !== 'INPUT') { ev.preventDefault(); goUp(); }
  };
  document.addEventListener('keydown', onKey, true);
  bg.addEventListener('mousedown', (ev) => { if (ev.target === bg) bg._down = true; });
  bg.addEventListener('mouseup', (ev) => { if (ev.target === bg && bg._down) close(); bg._down = false; });
  $('[data-a=close]', bg).onclick = close;

  let root, cwd;
  const sel = new Set();   // Pfade im Archiv
  const find = (path) => { let n = root; for (const part of path.split('/').filter(Boolean)) n = n.kids.get(part) || n; return n; };
  const build = () => {
    root = { name: '', path: '', dir: true, kids: new Map() };
    let nFiles = 0, total = 0;
    for (const en of data.entries) {
      const parts = en.name.split('/').filter(Boolean);
      let node = root;
      parts.forEach((part, i) => {
        const last = i === parts.length - 1;
        let k = node.kids.get(part);
        if (!k) { k = { name: part, path: parts.slice(0, i + 1).join('/'), dir: !last || en.dir, kids: new Map(), size: 0, mtime: 0 }; node.kids.set(part, k); }
        if (last) { k.dir = en.dir || k.kids.size > 0; k.size = en.size; k.mtime = en.mtime; } else k.dir = true;
        node = k;
      });
      if (!en.dir) { nFiles++; total += en.size || 0; }
    }
    cwd = cwd ? find(cwd.path) : root;
    for (const p of [...sel]) if (find(p).path !== p) sel.delete(p);
    $('.ar-info', bg).textContent = data.exists ? t('{n} Dateien · {s} entpackt', { n: nFiles, s: fmtSize(total) }) : t('Das Archiv gibt es noch nicht – zuerst Dateien auf „Drop Save“ ziehen.');
  };
  const goUp = () => { if (cwd !== root) { cwd = find(cwd.path.split('/').slice(0, -1).join('/')); draw(); } };
  $('.ar-up', bg).onclick = goUp;
  const fb = $('.ar-filter', bg);
  fb.oninput = () => draw();
  const updBtns = () => {
    $('[data-a=del]', bg).disabled = !sel.size;
    $('[data-a=del]', bg).textContent = sel.size ? t('Löschen ({n})', { n: sel.size }) : t('Löschen');
    $('[data-a=ren]', bg).disabled = sel.size !== 1;
    $('[data-a=mv]', bg).disabled = !sel.size;
    $('[data-a=mv]', bg).textContent = sel.size > 1 ? t('Verschieben ({n}) nach …', { n: sel.size }) : t('Verschieben nach …');
  };
  const draw = () => {
    const crumbs = ['<span data-p="">/</span>'].concat(cwd.path.split('/').filter(Boolean).map((x, i, a) => `<span data-p="${esc(a.slice(0, i + 1).join('/'))}">${esc(x)}</span>`));
    $('.ar-path', bg).innerHTML = crumbs.join('<i>›</i>');
    $('.ar-path', bg).querySelectorAll('span').forEach((s) => { s.onclick = () => { cwd = find(s.dataset.p); draw(); }; dropTarget(s, s.dataset.p); });
    const f = fb.value.trim().toLowerCase();
    let items;
    if (f) {
      items = [];
      const walk = (n) => { for (const k of n.kids.values()) { if (k.name.toLowerCase().includes(f)) items.push(k); if (items.length < 3000) walk(k); } };
      walk(cwd);
    } else items = [...cwd.kids.values()];
    items.sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name, LOC, { numeric: true })));
    list.innerHTML = items.map((n) => `<div class="ar-row${n.dir ? ' is-dir' : ''}${sel.has(n.path) ? ' sel' : ''}" data-p="${esc(n.path)}">
        <div><input type="checkbox" ${sel.has(n.path) ? 'checked' : ''}></div>
        <div class="nm"><span class="ficon ${n.dir ? 'dir' : 'file ' + extClass(n.name)}">${svg(n.dir ? 'folder' : 'file')}</span><span class="${n.dir ? '' : extClass(n.name)}">${esc(n.name)}</span>${f && n.path !== n.name ? `<small>${esc(dirname('/' + n.path))}</small>` : ''}</div>
        <div class="r">${n.dir ? '' : fmtSize(n.size)}</div><div class="r">${fmtDate(n.mtime)}</div></div>`).join('') ||
      `<div class="empty">${f ? t('Keine Treffer.') : t('Leer')}</div>`;
    $('.ar-all', bg).checked = items.length > 0 && items.every((n) => sel.has(n.path));
    $('.ar-all', bg).onchange = (ev) => { items.forEach((n) => (ev.target.checked ? sel.add(n.path) : sel.delete(n.path))); draw(); };
    list.querySelectorAll('.ar-row').forEach((r) => {
      const n = find(r.dataset.p);
      const cb = $('input', r);
      cb.onchange = () => { cb.checked ? sel.add(n.path) : sel.delete(n.path); r.classList.toggle('sel', cb.checked); updBtns(); };
      r.onclick = (ev) => { if (ev.target !== cb) { cb.checked = !cb.checked; cb.onchange(); } };
      r.ondblclick = () => { if (n.dir) { cwd = n; fb.value = ''; draw(); } };
      // Ziehen innerhalb des Archivs: auf einen Ordner (oder oben auf den Pfad) = dorthin verschieben
      r.draggable = true;
      r.addEventListener('dragstart', (ev) => {
        if (!sel.has(n.path)) { sel.clear(); sel.add(n.path); draw(); }
        ev.dataTransfer.setData('application/x-sfc-ds', JSON.stringify([...sel]));
        ev.dataTransfer.effectAllowed = 'move';
      });
      if (n.dir) dropTarget(r, n.path);
    });
    updBtns();
  };
  // Element als Ablageziel für gezogene Archiv-Einträge (Verschieben im Archiv)
  function dropTarget(el, dest) {
    el.addEventListener('dragover', (ev) => {
      if (!ev.dataTransfer.types.includes('application/x-sfc-ds')) return;
      ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = 'move'; el.classList.add('ds-over');
    });
    el.addEventListener('dragleave', () => el.classList.remove('ds-over'));
    el.addEventListener('drop', (ev) => {
      if (!ev.dataTransfer.types.includes('application/x-sfc-ds')) return;
      ev.preventDefault(); ev.stopPropagation(); el.classList.remove('ds-over');
      let names = [];
      try { names = JSON.parse(ev.dataTransfer.getData('application/x-sfc-ds')); } catch { /* */ }
      doMove(names, dest);
    });
  }
  // Während einer Aktion Knöpfe sperren – „Schließen“ bleibt immer bedienbar
  const busy = (on) => {
    bg.querySelectorAll('.mf .btn:not([data-a=close])').forEach((x) => (x.disabled = on));
    if (!on) updBtns();
    bg.classList.toggle('ds-busy', on);
  };
  const reload = async () => {
    busy(true);
    try { data = await api('dropsave/list', { json: { password: pw } }); build(); draw(); }
    catch (err) { toast(err.message, 'err'); }
    busy(false);
  };
  const doDel = async () => {
    const names = [...sel];
    if (!names.length) return;
    const ok = await confirm_(t('Aus dem Archiv löschen'), `<p>${t('Diese Einträge endgültig aus dem Drop-Save-Archiv löschen (Ordner mit Inhalt)?')}</p><ul>${names.slice(0, 12).map((n) => `<li>${esc(n)}</li>`).join('')}${names.length > 12 ? `<li>${t('… und {n} weitere', { n: names.length - 12 })}</li>` : ''}</ul>`, t('Löschen'), true);
    if (!ok) return;
    busy(true);
    try { await api('dropsave/delete', { json: { password: pw, names } }); sel.clear(); toast(t('Gelöscht'), 'ok'); }
    catch (err) { toast(err.message, 'err'); }
    await reload();
  };
  const doRen = async () => {
    const [old] = [...sel];
    if (!old) return;
    const nn = await prompt_(t('Umbenennen'), t('Neuer Name'), basename(old), true);
    if (!nn || nn === basename(old)) return;
    busy(true);
    try { const r = await api('dropsave/rename', { json: { password: pw, old, new: nn.trim() } }); sel.clear(); toast(t('Umbenannt: {n}', { n: r.name }), 'ok'); }
    catch (err) { toast(err.message, 'err'); }
    await reload();
  };
  // Neuer (leerer) Ordner im aktuellen Archivordner
  const doMkdir = async () => {
    if (!data.exists) { toast(t('Das Archiv gibt es noch nicht – zuerst Dateien auf „Drop Save“ ziehen.'), 'err'); return; }
    const nn = await prompt_(t('Neuer Ordner im Archiv'), t('Name (in „/{d}“)', { d: cwd.path }), t('Neuer Ordner'));
    if (!nn || !nn.trim()) return;
    busy(true);
    try { const r = await api('dropsave/mkdir', { json: { password: pw, parent: cwd.path, name: nn.trim() } }); sel.clear(); sel.add(r.name); toast(t('Ordner angelegt: {n}', { n: r.name }), 'ok'); }
    catch (err) { toast(err.message, 'err'); }
    await reload();
  };
  // Einträge im Archiv in einen anderen Archivordner verschieben
  const doMove = async (names, dest) => {
    names = names.filter((n) => dirname('/' + n).slice(1) !== dest);
    if (!names.length) return;
    if (names.some((n) => dest === n || dest.startsWith(n + '/'))) { toast(t('Ein Ordner kann nicht in sich selbst verschoben werden'), 'err'); return; }
    busy(true);
    try { const r = await api('dropsave/move', { json: { password: pw, names, dest } }); sel.clear(); toast(t('{n} verschoben nach /{d}', { n: r.moved, d: dest }), 'ok'); }
    catch (err) { toast(err.message, 'err'); }
    await reload();
  };
  const doMoveDlg = async () => {
    const names = [...sel];
    if (!names.length) return;
    const dirs = [];
    const walk = (n, depth) => { for (const k of [...n.kids.values()].filter((x) => x.dir).sort((a, b) => a.name.localeCompare(b.name, LOC, { numeric: true }))) { dirs.push([k.path, depth]); walk(k, depth + 1); } };
    walk(root, 1);
    const blocked = (p) => names.some((n) => p === n || p.startsWith(n + '/'));
    const opts = [['', 0], ...dirs].map(([p, d]) => `<div class="dsm-it${blocked(p) ? ' off' : ''}" data-p="${esc(p)}" style="padding-left:${10 + d * 18}px">${svg('folder')} ${p ? esc(basename(p)) : t('/ (oberste Ebene)')}</div>`).join('');
    const dest = await modal({
      title: t('Verschieben im Archiv'),
      body: `<p>${names.length === 1 ? `„${esc(names[0])}“` : t('{n} Elemente', { n: names.length })} ${t('verschieben nach:')}</p>
        <div class="picker dsm-list">${opts}</div>
        <p class="hint">${t('Tipp: Einträge lassen sich auch direkt auf einen Ordner oder oben auf den Pfad ziehen.')}</p>`,
      buttons: [{ label: t('Neuer Ordner …'), left: true, value: '\u0000new' }, { label: t('Abbrechen'), value: null },
        { label: t('Verschieben'), cls: 'primary', default: true, action: (m) => (m.querySelector('.dsm-it.on') ? true : (toast(t('Bitte einen Zielordner wählen'), 'err'), false)), value: (m) => m.querySelector('.dsm-it.on').dataset.p }],
      onOpen: (m) => m.querySelectorAll('.dsm-it:not(.off)').forEach((el) => {
        el.onclick = () => { m.querySelectorAll('.dsm-it').forEach((x) => x.classList.toggle('on', x === el)); };
        el.ondblclick = () => { el.onclick(); m._default.click(); };
      }),
    });
    if (dest === '\u0000new') { await doMkdir(); return; }
    if (dest !== null && dest !== undefined) doMove(names, dest);
  };
  $('[data-a=mkdir]', bg).onclick = doMkdir;
  $('[data-a=mv]', bg).onclick = doMoveDlg;
  $('[data-a=del]', bg).onclick = doDel;
  $('[data-a=ren]', bg).onclick = doRen;
  $('[data-a=reload]', bg).onclick = reload;
  build();
  draw();
}

// Auftrag „Drop Save“ auf dem Server starten.
async function dsSend(d) {
  const b = $('#dropSave');
  b.classList.add('busy');
  setTimeout(() => b.classList.remove('busy'), 1500);
  try {
    await api('dropsave', { json: d });
    toast(t('Drop Save: wird im Hintergrund ins Archiv aufgenommen …'), 'ok');
    pollJobs();
  } catch (err) { toast(err.message, 'err'); }
}
// Kontextmenü „Drop Save“: markierte Dateien/Ordner des Fensters ins Archiv aufnehmen.
function dsFromPane(pane) {
  if (!DS.cfg || !DS.cfg.enabled) { toast(t('Drop Save ist noch nicht eingerichtet (Config → Drop Save)'), 'err'); configDialog(null, 'ds'); return; }
  const items = selPaths(pane);
  if (items.length) dsSend({ src_host: pane.host, items });
}
// Dateien vom eigenen PC: in einen Zwischenordner neben dem Archiv hochladen, dann ins Archiv.
async function dsUpload(got) {
  const { files, dirs } = await got;
  if (!files.length && !dirs.length) return;
  let tmp;
  try { tmp = await api('dropsave/tmp', { json: {} }); } catch (err) { toast(err.message, 'err'); return; }
  const job = await uploadFiles(tmp.host, tmp.dir, files, dirs, true);
  const top = [...new Set([...files.map((f) => f.rel.split('/')[0]), ...dirs.map((x) => x.split('/')[0])])];
  if (job && job.state !== 'done') {
    // Upload fehlgeschlagen/abgebrochen → Zwischenordner wieder weg
    api('jobs', { json: { op: 'delete', src_host: tmp.host, items: [tmp.dir] } }).catch(() => {});
    return;
  }
  dsSend({ src_host: tmp.host, items: top.map((n) => join(tmp.dir, n)), tmp: tmp.dir });
}

// ------------------------------------------------------------------ Hilfe
const L2 = (de, en) => (LANG === 'en' ? en : de);
const HELP_TOOLS = {
  copy: ['Markierte Dateien/Ordner auf einen anderen Rechner oder in einen anderen Ordner kopieren. Im Zwei-Fenster-Modus ist das andere Fenster automatisch das Ziel. Rechte und Zeitstempel bleiben erhalten.', 'Copy the selected files/folders to another host or folder. In two-pane mode the other pane is the target automatically. Permissions and timestamps are kept.'],
  move: ['Wie Kopieren, danach wird die Quelle entfernt. Auf demselben Rechner ist das ein schnelles Umbenennen.', 'Like copy, then the source is removed. On the same host this is a fast rename.'],
  paste: ['Fügt ein, was vorher mit Strg+C (kopieren) oder Strg+X (ausschneiden) gemerkt wurde – auch auf einem anderen Rechner.', 'Pastes what was remembered with Ctrl+C (copy) or Ctrl+X (cut) – also on another host.'],
  del: ['Löscht die Auswahl endgültig (Ordner mit Inhalt). Es gibt eine Sicherheitsabfrage, aber keinen Papierkorb.', 'Permanently deletes the selection (folders with contents). You are asked first, but there is no trash.'],
  rename: ['Neuer Name für genau ein markiertes Element.', 'New name for exactly one selected item.'],
  chmod: ['Lese-/Schreib-/Ausführrechte setzen, per Haken oder Oktalwert (z. B. 755), auf Wunsch rekursiv.', 'Set read/write/execute permissions via checkboxes or octal value (e.g. 755), optionally recursive.'],
  mkdir: ['Legt im aktuellen Ordner einen neuen Ordner an.', 'Creates a new folder in the current folder.'],
  touch: ['Legt eine leere Datei an, die man danach im Editor bearbeiten kann.', 'Creates an empty file that you can then edit in the editor.'],
  upload: ['Dateien vom eigenen PC hochladen (mit Umschalt: ganzen Ordner). Noch einfacher: Dateien/Ordner aus dem Explorer irgendwo ins Browserfenster ziehen. Bei vorhandenen Namen wird gefragt.', 'Upload files from your PC (with Shift: a whole folder). Even easier: drag files/folders from your file manager anywhere into the browser window. You are asked before overwriting.'],
  download: ['Lädt die Auswahl auf den eigenen PC; Ordner kommen als .tar.gz.', 'Downloads the selection to your PC; folders come as .tar.gz.'],
  pack: ['Erstellt aus der Auswahl ein Archiv: tar.gz, zip, 7z, tar.xz, tar.bz2, tar.zst oder tar. Formate, deren Programm auf dem Rechner fehlt, sind ausgegraut.', 'Creates an archive from the selection: tar.gz, zip, 7z, tar.xz, tar.bz2, tar.zst or tar. Formats whose program is missing on the host are greyed out.'],
  unpack: ['Öffnet das markierte Archiv: Inhalt ansehen, einzelne Dateien anzeigen, ganz oder teilweise entpacken.', 'Opens the selected archive: browse the contents, view single files, extract all or part of it.'],
  du: ['Belegung wie Baobab: ermittelt mit du (3 Ebenen tief, nur dieses Dateisystem) die Größe aller Ordner unter dem aktuellen Ordner und zeigt sie als Liste mit Balken und als Ringdiagramm. Darüber steht die Gesamtgröße des Dateisystems mit belegtem und freiem Platz. Klick auf einen Ring/Eintrag geht hinein, Klick in die Mitte oder ↑ wieder hinaus, Doppelklick öffnet den Ordner im Explorer.', 'Disk usage like Baobab: uses du (3 levels deep, this file system only) to determine the size of all folders below the current folder and shows them as a list with bars and as a ring chart. Click a ring/entry to go in, click the centre or ↑ to go out, double-click opens the folder in the explorer.'],
  search: ['Filtert die Liste beim Tippen; Enter sucht rekursiv in allen Unterordnern (auch mit * und ?).', 'Filters the list while typing; Enter searches recursively in all subfolders (also with * and ?).'],
  font: ['Zoom der ganzen Oberfläche wie beim Seiten-Zoom (15 = 100 %, auch Strg + / Strg −). Wird je Browser/Gerät gespeichert – so passt es auf dem TV wie auf dem PC.', 'Zoom of the whole interface like page zoom (15 = 100 %, also Ctrl + / Ctrl −). Stored per browser/device – so it fits on the TV as well as on the PC.'],
  view: ['Umschalten zwischen Liste und Kacheln.', 'Switch between list and tiles.'],
  hidden: ['Versteckte Dateien (Name beginnt mit „.“) ein-/ausblenden.', 'Show/hide hidden files (name starts with “.”).'],
  slides: ['Zeigt alle Bilder des Ordners als Diaschau im Vollbild. Wechsel alle 5, 10, 20 oder 30 Sekunden; Pfeiltasten blättern, Leertaste = Pause, Esc beendet.', 'Shows all images of the folder as a full-screen slideshow. Change every 5, 10, 20 or 30 seconds; arrow keys browse, space = pause, Esc ends.'],
  refresh: ['Liest den Ordner neu ein.', 'Reloads the folder.'],
  term: ['Öffnet ein SSH-Terminal zum Rechner im aktiven Fenster (im aktuellen Ordner). Es erscheint links neben dem Datei-Explorer, die Breite lässt sich am Trenner ziehen (Doppelklick = Hälfte). Mehrere Terminals als Reiter; jeder Reiter zeigt nur Rechner und IP; in der Kopfleiste Schriftgröße, Farben (Farbschemata wie in WebTerm oder jede Farbe einzeln), Kopieren/Einfügen, Explorer aus-/einblenden, Vollbild und Minimieren. Minimiert laufen die Sitzungen weiter – der blaue Punkt beim Rechner holt sie zurück.', 'Opens an SSH terminal to the host in the active pane (in the current folder). It appears to the left of the file explorer; drag the divider to change its width (double-click = half). Several terminals as tabs; each tab shows only host and IP; the header holds font size, colours (schemes as in WebTerm or every colour individually), copy/paste, hide/show explorer, full screen and minimise. Minimised sessions keep running – the blue dot next to the host brings them back.'],
  dual: ['Zwei Fenster nebeneinander – links und rechts verschiedene Rechner, ideal zum Kopieren von PC zu PC. Tab wechselt das aktive Fenster.', 'Two panes side by side – different hosts left and right, ideal for copying from PC to PC. Tab switches the active pane.'],
  notes: ['Notizzettel anlegen, bearbeiten und löschen – klassisch schwarz auf gelb, Schriftgröße und Farben je Notiz einstellbar. Mit Haken „Verschlüsselt“ wird der Text mit einem eigenen Passwort verschlüsselt gespeichert (Titel bleibt lesbar; Passwort vergessen = Text verloren). Auch im Editor oben über das Notiz-Symbol, markierter Text wird übernommen.', 'Create, edit and delete sticky notes – classic black on yellow, font size and colours per note. With “Encrypted” ticked the text is stored encrypted with its own password (the title stays readable; forgotten password = text lost). Also available in the editor via the note icon at the top; selected text is taken over.'],
  editor: ['Öffnet den Text-Editor mit einer leeren Datei (auch <b>Alt+E</b>, nochmals drücken schließt). Beim ersten Speichern wählt man Rechner, Ordner und Namen; über das Ordner-Symbol lassen sich vorhandene Dateien öffnen.', 'Opens the text editor with an empty file (also <b>Alt+E</b>, press again to close). The first save asks for host, folder and name; existing files can be opened via the folder icon.'],
  info: ['Systeminfo eines Rechners in einem eigenen Fenster: Linux-Version, Kernel, Laufzeit, CPU und Auslastung, Temperaturen, RAM, Festplatten und Belegung, Netzwerk, Benutzer, laufende und fehlgeschlagene Dienste, Docker-Container, offene Ports. Programmnamen fremder Dienste bei den Ports sieht nur root.', 'System information of a host in its own window: Linux version, kernel, uptime, CPU and load, temperatures, RAM, disks and usage, network, users, running and failed services, Docker containers, open ports. Program names of other users’ services are only visible to root.'],
  net: ['Netzwerk aus Sicht des gewählten Rechners: alle Geräte in seinem privaten Netz mit IP, Namen (DNS/mDNS), MAC-Adresse, Hersteller, Antwortzeit und offenen Ports (die üblichen TCP-Ports; Web-Ports sind anklickbar), dazu Netzwerkkarten, Gateway, DNS-Server und die offenen Ports des Rechners selbst. Große Netze werden auf den /24-Bereich um den Rechner begrenzt.', 'The network as seen from the chosen host: all devices in its private network with IP, names (DNS/mDNS), MAC address, vendor, response time and open ports (the usual TCP ports; web ports are clickable), plus network cards, gateway, DNS servers and the host’s own open ports. Large networks are limited to the /24 range around the host.'],
  install: ['Fünf Textfelder für eigene Bash-Skripte, je mit RUN-Knopf. Der Inhalt wird beim Tippen und beim Schließen automatisch (verschlüsselt) auf dem Server gespeichert. RUN führt das Skript nach einer Rückfrage in dem Terminal aus, das gerade den Fokus hat – dort erscheinen Ausgabe und Rückfragen (z. B. sudo-Passwort). Ist kein Terminal offen, läuft es nach Rückfrage im Hintergrund über die SSH-Verbindung des aktiven Datei-Fensters; die Ausgabe zeigt der Knopf „Ausgabe“ in der Auftragsliste. Rückfragen des Skripts sind im Hintergrund nicht möglich.', 'Five text fields for your own bash scripts, each with a RUN button. The contents are saved automatically (encrypted) on the server while typing and on closing. RUN asks first and then executes the script in the terminal that currently has the focus – output and prompts (e.g. sudo password) appear there. If no terminal is open, it runs (after asking) in the background over the SSH connection of the active file pane; the “Output” button in the job list shows its output. Scripts cannot ask questions in the background.'],
  sync: ['Gleicht zwei Ordner auf beliebigen eingerichteten Rechnern oder rclone-Speichern (☁) ab, in beide Richtungen oder nur in eine. „SYNC hinzufügen“ → zwei Ordner, Richtung und Name wählen; Lesen und Schreiben wird vorher geprüft. Es gewinnt immer die <b>neuere</b> Datei. Gelöschte Dateien kommen vorher in den <b>BACKUP-Ordner</b> (einer für alle Syncs, je Lauf ein Ordner mit Datum). Start: Knopf „Start-Sync“, <b>Crontab-Zeile</b> (Uhr des Servers) oder automatisch einige Sekunden, nachdem einer der Rechner eingeschaltet wurde. Ist ein Rechner aus, wird der Lauf ausgelassen und das in der Tabelle vermerkt. Der erste Lauf zeigt einen Plan und muss bestätigt werden, ebenso ungewöhnlich viele Löschungen oder ein leerer Ordner. <b>Alles Sync</b> führt alle Aufträge der Liste nacheinander aus, <b>Log</b> zeigt das Protokoll aller Syncs. Kennt ein rclone-Speicher kein Dateidatum, gelten beim ersten Lauf Dateien gleicher Größe als gleich. <b>COPY</b> ganz rechts legt eine Kopie des Auftrags mit allen Einstellungen an. Symlinks werden nicht abgeglichen. Der Abgleich läuft auf dem Server, der Browser darf geschlossen sein. Der Stern nimmt einen Sync in die Favoriten auf. Das Protokoll wird jeden Monat am vorletzten Tag geleert.', 'Synchronises two folders on any configured hosts or rclone storages (☁), in both directions or one way. “Add SYNC” → choose two folders, direction and name; read and write access is checked first. The <b>newer</b> file always wins. Deleted files are first moved to the <b>BACKUP folder</b> (one for all syncs, one dated folder per run). Start: “Start-Sync” button, <b>crontab line</b> (server clock) or automatically some seconds after one of the hosts was switched on. If a host is off the run is skipped and noted in the table. The first run shows a plan and must be confirmed, as must unusually many deletions or an empty folder. <b>Sync all</b> runs all jobs of the list one after another, <b>Log</b> shows the log of all syncs. If an rclone storage has no file dates, files of equal size count as equal on the first run. <b>COPY</b> on the far right creates a copy of the job with all settings. Symlinks are not synchronised. Syncing runs on the server, the browser may be closed. The star adds a sync to the favourites. The log is cleared every month on the second-last day.'],
  redesk: ['Entfernte Desktops über <b>xfreerdp</b>, <b>rdesktop</b> (RDP) oder <b>VNC</b>. „Hinzufügen“ → Verbindung wählen, Rechner, Benutzer, Passwort, Farbtiefe, Ton, Zwischenablage usw. eintragen; ein fertiger Befehl wie „xfreerdp /v:… /u:…“ füllt die Felder von selbst aus. <b>COPY</b> legt eine Kopie des Eintrags an. Jede Verbindung läuft in einem eigenen Fenster; wird es größer oder kleiner gezogen, passt sich der entfernte Desktop an (rdesktop verbindet dafür bei manchen Rechnern kurz neu, VNC skaliert, wenn der Rechner seine Auflösung nicht ändern kann). In der Fensterleiste: Ton aus/an, Text senden, Strg+Alt+Entf, neu verbinden. Drucker brauchen einen CUPS-Druckserver. Die Programme laufen auf dem Server, auf dem eigenen PC wird nichts installiert. Schließen des Fensters trennt die Verbindung, Programme auf dem entfernten Rechner laufen weiter. <b>Borderless</b> (Haken oder Knopf in der Titelleiste) zeigt nur einen ganz schmalen Rahmen; die Titelleiste erscheint, wenn die Maus oben in der Mitte am kleinen Griff stehen bleibt. <b>Start in Fullscreen</b> öffnet die Verbindung über den ganzen Bildschirm. Der Stern nimmt sie in die Favoriten auf.', 'Remote desktops via <b>xfreerdp</b>, <b>rdesktop</b> (RDP) or <b>VNC</b>. “Add” → choose the connection and enter host, user, password, colour depth, sound, clipboard etc.; a ready-made command such as “xfreerdp /v:… /u:…” fills in the fields by itself. <b>COPY</b> creates a copy of the entry. Each connection runs in its own window; when you resize it the remote desktop adapts (rdesktop briefly reconnects for this with some hosts, VNC scales if the host cannot change its resolution). In the title bar: sound off/on, send text, Ctrl+Alt+Del, reconnect. Printers need a CUPS print server. The programs run on the server, nothing is installed on your own PC. Closing the window disconnects; programs on the remote host keep running. <b>Borderless</b> (tick or button in the title bar) shows only a very thin frame; the title bar appears when the mouse rests on the small handle at the top centre. <b>Start in fullscreen</b> opens the connection across the whole screen. The star adds it to the favourites.'],
  docker: ['Zeigt die Docker-Container des gewählten Rechners mit Zustand, IP-Adresse, Ports, CPU-Last und Speicher. Je Container: <b>Start/Stop</b>, <b>Restart</b>, <b>Terminal</b> im Container, <b>Log</b> (läuft mit), <b>Update</b>, <b>Clone</b> und <b>Löschen</b>. „Image hochladen“ lädt eine mit „docker save“ erstellte Datei vom eigenen PC oder von einem Rechner, oder holt ein Image aus dem Netz; danach lässt sich der passende Container gleich damit aktualisieren – Name, Ports, Netze und Volumes bleiben, der alte Container bleibt auf Wunsch als „…-alt“ stehen, und startet der neue nicht, kommt der alte von selbst zurück. „Images / Aufräumen“ löscht nicht gebrauchte Images. Der Benutzer des Rechners muss Docker benutzen dürfen (root oder Gruppe docker).', 'Shows the Docker containers of the selected host with state, IP address, ports, CPU load and memory. Per container: <b>Start/Stop</b>, <b>Restart</b>, <b>terminal</b> inside the container, <b>log</b> (live), <b>Update</b>, <b>Clone</b> and <b>delete</b>. “Upload image” loads a file made with “docker save” from your own PC or from a host, or pulls an image from the network; the matching container can then be updated with it right away – name, ports, networks and volumes stay, the old container can be kept as “…-alt”, and if the new one does not start, the old one comes back by itself. “Images / clean up” deletes unused images. The host’s user must be allowed to use Docker (root or group docker).'],
  word: ['Kleine Textverarbeitung auf weißen <b>DIN-A4-Blättern</b>: Überschriften, Schriftart, Größe, Farben, Ausrichtung, Listen, Seitenumbruch (Strg+Enter). <b>Tabellen</b> einfügen und mit Rechtsklick Zeilen und Spalten ändern (Tab = nächste Zelle, Spaltenbreite am Rand ziehen), <b>Symbole</b> über das Ω. Die Uhr zeigt die zuletzt geöffneten und gespeicherten Dokumente. <b>Bilder</b> aus einer Datei, als Bildschirmfoto der Oberfläche, mit <b>Strg+V</b> oder durch Hineinziehen; ein Bild anklicken und an der Ecke ziehen ändert die Größe. <b>Rechtschreibprüfung</b> wie im Editor (Rechtsklick aufs Wort = Vorschläge). Gespeichert wird eine .html-Datei auf einem Rechner, die auch jeder Browser anzeigt; <b>PDF</b> speichert oder lädt das Dokument als PDF, <b>Strg+P</b> druckt.', 'Small word processor on white <b>A4 sheets</b>: headings, font, size, colours, alignment, lists, page break (Ctrl+Enter). Insert <b>tables</b> and change rows and columns by right-click (Tab = next cell, drag a border to change the column width), <b>symbols</b> via the Ω. The clock shows the recently opened and saved documents. <b>Pictures</b> from a file, as a screenshot of the interface, with <b>Ctrl+V</b> or by dragging them in; click a picture and drag its corner to resize it. <b>Spell check</b> as in the editor (right-click a word = suggestions). Documents are saved as an .html file on a host, which any browser can show; <b>PDF</b> saves or downloads the document as PDF, <b>Ctrl+P</b> prints.'],
  haos: ['Schaltet Geräte in <b>Home Assistant</b>: Licht, Schalter, Lüfter, Rollläden, Heizung, Medien, Szenen, Skripte …, geordnet nach Räumen. Beim ersten Öffnen die Adresse und ein <b>Langlebiges Zugriffstoken</b> eintragen (in Home Assistant unter Profil → Sicherheit erstellen); es liegt verschlüsselt auf dem Server. Der Stern heftet ein Gerät oben an.', 'Switches devices in <b>Home Assistant</b>: lights, switches, fans, covers, heating, media, scenes, scripts …, grouped by room. On first use enter the address and a <b>long-lived access token</b> (create it in Home Assistant under Profile → Security); it is stored encrypted on the server. The star pins a device to the top.'],
  desk: ['Virtueller Desktop: Arbeitsfläche über die ganze Seite, wie an einem Linux-PC – auf den Rechnern wird dafür nichts installiert. Doppelklick auf ein Symbol öffnet den Rechner, Favoriten oder Link; das Startmenü links unten enthält alle Programme und eine Suche. Dateifenster und Terminals lassen sich beliebig oft öffnen, Dateien von Fenster zu Fenster oder auf ein Rechner-Symbol ziehen (Umschalt = verschieben). Fenster: Kopfleiste ziehen, an allen Kanten in der Größe ändern, Doppelklick = maximieren, an den linken/rechten/oberen Rand ziehen = halbe Seite bzw. maximiert. Unten rechts: Verlauf der Zwischenablage (alle in SSH File Copy kopierten Texte; Stern = dauerhaft behalten), Bildschirmfoto (landet in der Zwischenablage; Rechtsklick: nur ein Fenster, verzögert), Arbeitsflächen (Mausrad wechselt, Rechtsklick ändert die Anzahl), Zoom für den ganzen Desktop, Vollbild, Uhr (Klick = Kalender), alle Fenster minimieren. Rechtsklick auf die Fläche: Hintergrund (auch eigenes Bild hochladen), Erscheinungsbild (Farbstil – auf Wunsch auch für die klassische Ansicht –, Symbolthema, Symbolgröße) und mehr. Rechtsklick auf ein Symbol → „Symbol ändern“ gibt ihm ein anderes Bild. Doppelklick auf Bilder, PDFs, Videos und Musik öffnet sie in einem eigenen Fenster; Formate, die der Browser nicht kennt (MKV, AVI …), rechnet ffmpeg auf dem Server um, Untertitel (.srt/.vtt mit gleichem Namen) werden angezeigt. Der Browser läuft als Chromium auf dem Server und zeigt sein Bild im Fenster, ohne Ton; Seiten mit Ton über das Pfeil-Symbol im eigenen Browser öffnen. Womit die Oberfläche startet: Config → Allgemein. Zurück über Startmenü → „Klassische Ansicht“. Rechtsklick auf ein Symbol → „Symbol ausblenden“; unter „Ausgeblendete“ im Startmenü lässt es sich wieder einblenden. Ist Proxmox eingerichtet, stehen dort auch die VMs mit Starten, Herunterfahren, Neustart und Backup.', 'Virtual desktop: a full-page workspace like on a Linux PC – nothing is installed on the hosts. Double-click an icon to open the host, favourite or link; the start menu at the bottom left holds all programs and a search. Open as many file windows and terminals as you like, drag files from window to window or onto a host icon (Shift = move). Windows: drag the title bar, resize at every edge, double-click = maximise, drag to the left/right/top edge = half page or maximised. Bottom right: clipboard history (all texts copied in SSH File Copy; star = keep permanently), screenshot (goes to the clipboard; right-click: one window only, delayed), workspaces (mouse wheel switches, right-click changes the number), zoom for the whole desktop, full screen, clock (click = calendar), minimise all windows. Right-click the background for wallpaper (upload your own picture too), appearance (colour style, icon theme, icon size) and more. Right-click an icon → “Change icon” gives it another picture. Double-clicking pictures, PDFs, videos and music opens them in their own window; formats the browser does not know (MKV, AVI …) are converted by ffmpeg on the server, subtitles (.srt/.vtt with the same name) are shown. The browser is a Chromium on the server showing its picture in the window, without sound; use the arrow icon to open pages with sound in your own browser. What to start with: Config → General. Go back with start menu → “Classic view”. Right-click an icon → “Hide icon”; under “Hidden” in the start menu it can be shown again. If Proxmox is set up, the VMs are listed there too with start, shut down, reboot and backup.'],
  help: ['Diese Übersicht (F1).', 'This overview (F1).'],
  clip: ['TextClipboard: öffnet ein kleines Fenster mit Textfeld zum Tippen oder Einfügen. Beim Schließen (×, Esc, „Übernehmen“ oder Strg+Enter) wird der Text zur Zwischenablage des gewählten Rechners – vorbelegt ist die aktuelle SSH-Verbindung (sichtbares Terminal, sonst aktives Fenster). Läuft dort ein Linux-Desktop (X11 oder Wayland), lässt er sich dort mit Strg+V einfügen; nötig ist xclip oder xsel (X11) bzw. wl-clipboard (Wayland) und derselbe Benutzer wie am Desktop (oder root). „Ins Terminal“ (oder Strg+Umschalt+Enter) fügt den Text direkt in die SSH-Sitzung dieses Rechners ein, wie getippt und ohne Enter – dafür braucht es keinen Desktop; ist kein Terminal offen, wird eins geöffnet. In jedem Fall liegt der Text danach in der Zwischenablage des Browsers und des Terminals (Strg+V, Einfügen-Knopf, Rechtsklick). „Verwerfen“ schließt ohne Übernahme.', 'TextClipboard: opens a small window with a text field for typing or pasting. When it is closed (×, Esc, “Apply” or Ctrl+Enter) the text becomes the clipboard of the selected host – preset is the current SSH connection (visible terminal, otherwise active pane). If a Linux desktop (X11 or Wayland) is running there, paste it with Ctrl+V; this needs xclip or xsel (X11) or wl-clipboard (Wayland) and the same user as on the desktop (or root). “Into terminal” (or Ctrl+Shift+Enter) pastes the text straight into the SSH session of that host, as if typed and without Enter – no desktop needed; if no terminal is open, one is opened. In any case the text is afterwards in the clipboard of the browser and the terminal (Ctrl+V, paste button, right click). “Discard” closes without applying.'],
  calc: ['Taschenrechner: Basis DEC/HEX/BIN/OCT umschalten, das Ergebnis erscheint gleichzeitig in allen Basen, als Zeichen (CHR) und in DEC als Grad° Minuten′ Sekunden″; Klick auf eine Zeile kopiert sie. Ganzzahlen rechnen exakt (beliebig groß), Kommazahlen mit Punkt (nur DEC). Funktionen sin, cos, tan (auch asin/acos/atan getippt), log (Basis 10), ln, √, x², xʸ, π; DEG/RAD schaltet Grad/Bogenmaß um. % rechnet wie ein Tischrechner (200 + 10% = 220, 200 * 10% = 20), MOD ist der Rest der Division. Grad-Eingabe 12°30\'15" ergibt Dezimalgrad. Dazu AND/OR/XOR/NOT und Schieben; 0x…, 0b…, 0o…, 0d… und \'A\' gehen in jeder Basis. ASC wandelt die Zeichen im Feld „Text“ in Zahlencodes, CHR die Zahlen (mit Komma getrennt) in Zeichen.', 'Calculator: switch base DEC/HEX/BIN/OCT, the result is shown in all bases at once, as a character (CHR) and in DEC as degrees° minutes′ seconds″; click a line to copy it. Integers are exact (any size), decimals with a point (DEC only). Functions sin, cos, tan (asin/acos/atan typed), log (base 10), ln, √, x², xʸ, π; DEG/RAD switches degrees/radians. % works like a desk calculator (200 + 10% = 220, 200 * 10% = 20), MOD is the remainder. Degree input 12°30\'15" gives decimal degrees. Also AND/OR/XOR/NOT and shifts; 0x…, 0b…, 0o…, 0d… and \'A\' work in every base. ASC turns the characters in the “Text” field into codes, CHR turns numbers (comma separated) into characters.'],
  tcode: ['TransCode: Original-Text, Passwort und verschlüsselter Text in einem kleinen Fenster. Verfahren im Auswahlfeld: AES-256-GCM, ChaCha20-Poly1305, AES-256-CBC im openssl-Format (entschlüsselbar mit „openssl enc -d -aes-256-cbc -pbkdf2 -a“), OpenPGP/GPG, Fernet, XOR sowie Kodierungen ohne Passwort (Base64, Base32, Hex, URL, ROT13). Gerechnet wird auf dem SSH-File-Copy-Server; Text und Passwort werden nicht gespeichert.', 'TransCode: original text, password and encrypted text in a small window. Methods in the drop-down: AES-256-GCM, ChaCha20-Poly1305, AES-256-CBC in openssl format (decrypt with “openssl enc -d -aes-256-cbc -pbkdf2 -a”), OpenPGP/GPG, Fernet, XOR and encodings without password (Base64, Base32, Hex, URL, ROT13). Computation happens on the SSH File Copy server; text and password are not stored.'],
  quit: ['Roter Knopf ganz rechts: schließt alle Terminals und SSH-Verbindungen, meldet ab und beendet die Oberfläche. Der Dienst auf dem Server läuft weiter, „Neu starten“ lädt die Seite wieder.', 'Red button on the far right: closes all terminals and SSH connections, logs out and ends the interface. The service on the server keeps running; “Restart” reloads the page.'],
};
const HELP_SECTIONS = [
  ['Linke Spalte', 'Left column', [
    ['<b>Kopf</b>: Name (in Config → Allgemein frei wählbar) und Uhr; Klick auf den Namen öffnet SSH File Copy in einem neuen Tab, Maus über der Uhr zeigt das Datum.', '<b>Header</b>: name (freely selectable in Config → General) and clock; a click on the name opens SSH File Copy in a new tab, hovering over the clock shows the date.'],
    ['<b>Ein-/Ausblenden</b>: Die schmalen Streifen rechts neben der linken Spalte und rechts neben der Werkzeugleiste klappen beide einzeln nach links ein und wieder aus; alles andere rückt nach. Der Zustand wird je Browser gemerkt.', '<b>Show/hide</b>: the narrow strips to the right of the left column and of the toolbar fold each of them to the left and back again; everything else moves up. The state is remembered per browser.'],
    ['<b>Minimiert</b>: Editor und Notizen lassen sich minimieren (Knopf ▁ oder <b>Alt+M</b>); sie erscheinen dann ganz oben über den Rechnern. Klick oder nochmals Alt+M holt sie zurück.', '<b>Minimised</b>: editor and notes can be minimised (▁ button or <b>Alt+M</b>); they then appear at the very top above the hosts. A click or Alt+M again brings them back.'],
    ['<b>Rechner</b> (obere zwei Drittel, eigener Bildlauf): alle in Config eingetragenen PCs in der dort festgelegten Reihenfolge (▲▼ in Config). Nach je 7 Rechnern trennt eine Linie die Gruppen.', '<b>Hosts</b> (upper two thirds, own scrolling): all PCs entered in Config in the order set there (▲▼ in Config). A line separates every group of 7 hosts.'],
    ['Klick auf einen Namen öffnet den Rechner im <b>aktiven</b> Fenster (blau umrandet) im eingestellten Startordner. Ein blauer Rahmen links markiert den Rechner des aktiven Fensters, <b>L</b>/<b>R</b> zeigt im Zwei-Fenster-Modus, wo er offen ist.', 'A click on a name opens the host in the <b>active</b> pane (blue frame) in its start folder. A blue bar on the left marks the host of the active pane, <b>L</b>/<b>R</b> shows in two-pane mode where it is open.'],
    ['Der Punkt rechts zeigt den Zustand: <span class="pv-dot run"></span> grün = verbunden bzw. SSH-Port erreichbar – <b>ein Klick auf den grünen Punkt öffnet sofort ein SSH-Terminal</b> (im Ordner des Fensters, falls der Rechner dort offen ist). Rot = Anmeldung/Verbindung fehlgeschlagen. Durchgestrichen + „aus“ = Rechner nicht erreichbar (ausgeschaltet?). Die Erreichbarkeit wird alle 30 s geprüft.', 'The dot on the right shows the state: <span class="pv-dot run"></span> green = connected or SSH port reachable – <b>a click on the green dot immediately opens an SSH terminal</b> (in the pane’s folder if the host is open there). Red = login/connection failed. Struck through + “off” = host not reachable (switched off?). Reachability is checked every 30 s.'],
    ['Maus über einem Rechner zeigt Benutzer, Adresse und Port.', 'Hovering over a host shows user, address and port.'],
    ['Drag &amp; Drop auf einen Rechnernamen: Dateien aus einem Fenster werden dorthin kopiert (Umschalt = verschieben), Dateien vom eigenen PC werden in den offenen bzw. Startordner dieses Rechners hochgeladen.', 'Drag &amp; drop onto a host name: files from a pane are copied there (Shift = move), files from your own PC are uploaded to the open or start folder of that host.'],
    ['<b>Links</b> (unteres Drittel, eigener Bildlauf) – siehe unten.', '<b>Links</b> (lower third, own scrolling) – see below.'],
    ['<b>Config</b> ganz unten: Rechner, Links, Proxmox, Sicherheit, Sprache und Design.', '<b>Config</b> at the very bottom: hosts, links, Proxmox, security, language and design.'],
  ]],
  ['Links', 'Links', [
    ['Eigene Lesezeichen für Weboberflächen im Netz, z. B. Proxmox (https://IP:8006), Router, NAS, Drucker, Home Assistant.', 'Your own bookmarks for web interfaces on the network, e.g. Proxmox (https://IP:8006), router, NAS, printer, Home Assistant.'],
    ['Anlegen unter Config → Links: Name + Adresse, mit ▲▼ sortieren, ✕ entfernt, danach „Speichern“. Fehlt http:// bzw. https://, wird http:// ergänzt.', 'Create them under Config → Links: name + address, sort with ▲▼, ✕ removes, then “Save”. If http:// or https:// is missing, http:// is added.'],
    ['Ein Klick öffnet die Seite in einem neuen Browser-Tab; Maus darüber zeigt die Adresse. Die Links gelten für alle, die diese Oberfläche benutzen.', 'A click opens the page in a new browser tab; hovering shows the address. The links apply to everyone who uses this interface.'],
  ]],
  ['SFTP und Verbindungen', 'SFTP and connections', [
    ['Alle Dateizugriffe laufen über <b>SFTP</b> (Teil von SSH). Auf den Rechnern muss nur ein normaler SSH-Server laufen (openssh-server) – keine zusätzliche Software.', 'All file access uses <b>SFTP</b> (part of SSH). The hosts only need a normal SSH server (openssh-server) – no additional software.'],
    ['Anmeldung je Rechner: <b>Passwort</b>, <b>App-Schlüssel</b> (ein Schlüsselpaar dieser Installation; „Schlüssel übertragen“ trägt es einmalig per Passwort in ~/.ssh/authorized_keys ein) oder <b>eigener privater Schlüssel</b> (OpenSSH-Format ohne Passphrase).', 'Login per host: <b>password</b>, <b>app key</b> (a key pair of this installation; “Install key” adds it once via password to ~/.ssh/authorized_keys) or <b>own private key</b> (OpenSSH format without passphrase).'],
    ['Kopieren <b>zwischen zwei Rechnern</b>: der Server liest per SFTP vom Quell- und schreibt gleichzeitig auf den Zielrechner (Datenstrom, keine Zwischenkopie). Auf <b>demselben Rechner</b> wird direkt dort mit cp -a bzw. Umbenennen gearbeitet – sehr schnell. Rechte und Zeitstempel bleiben erhalten, Symlinks werden als Symlinks kopiert.', 'Copying <b>between two hosts</b>: the server reads via SFTP from the source and writes to the target at the same time (stream, no temporary copy). On <b>the same host</b>, cp -a or rename runs directly there – very fast. Permissions and timestamps are kept, symlinks are copied as symlinks.'],
    ['Verbindungen werden offen gehalten und wiederverwendet; der Host-Schlüssel jedes Rechners wird beim ersten Verbinden gemerkt (Fingerabdruck in „Verbindung testen“).', 'Connections are kept open and reused; each host’s key is remembered on first connect (fingerprint in “Test connection”).'],
    ['Gibt ~/.bashrc auf einem Rechner Text aus, stört das normales SFTP. Die App erkennt das und startet den SFTP-Server dann selbst (Ausweichweg) – „Verbindung testen“ zeigt das an.', 'If ~/.bashrc on a host prints text, this disturbs normal SFTP. The app detects it and then starts the SFTP server itself (fallback) – “Test connection” shows this.'],
    ['Packen, Entpacken, rekursives Suchen, Löschen und Rechte (rekursiv) laufen als Befehle per SSH direkt auf dem Rechner.', 'Packing, extracting, recursive search, deleting and (recursive) permissions run as commands via SSH directly on the host.'],
  ]],
  ['Proxmox-Leiste (oben)', 'Proxmox bar (top)', [
    ['Zeigt die in Config → Proxmox angehakten VMs/LXC: <span class="pv-dot run"></span> läuft, <span class="pv-dot stop"></span> aus, <span class="pv-dot busy"></span> wird gerade geschaltet.', 'Shows the VMs/LXC ticked in Config → Proxmox: <span class="pv-dot run"></span> running, <span class="pv-dot stop"></span> off, <span class="pv-dot busy"></span> currently switching.'],
    ['Klick auf eine Maschine: <b>Starten</b> bzw. <b>Herunterfahren</b> (außerdem Neustart / Hart ausschalten). Maus darüber zeigt Laufzeit, CPU und RAM.', 'Click on a machine: <b>start</b> or <b>shut down</b> (also reboot / force stop). Hovering shows uptime, CPU and RAM.'],
    ['Ist die Maschine aus, gibt es zusätzlich <b>Backup erstellen</b>: Proxmox sichert sie mit vzdump (zstd) auf einen Backup-Speicher; bei mehreren Speichern wird gefragt. Solange das Backup läuft, ist der Punkt <span class="pv-dot backup"></span> blau. Vorhandene Backups werden nicht gelöscht.', 'If the machine is off there is also <b>Create backup</b>: Proxmox backs it up with vzdump (zstd) to a backup storage; if there are several you are asked. While the backup runs the dot is <span class="pv-dot backup"></span> blue. Existing backups are not deleted.'],
    ['Optional neben „PVE“: CPU-Last des Proxmox-Servers (je Node), alle 5 s aktualisiert.', 'Optionally next to “PVE”: CPU load of the Proxmox server (per node), updated every 5 s.'],
  ]],
  ['Favoriten-Leiste', 'Favourites bar', [
    ['Gemerkte Ordner beliebiger Rechner. Anlegen: Rechtsklick auf einen Ordner (oder auf eine freie Stelle im Fenster) → <b>„Als Favorit hinzufügen …“</b> und einen Namen vergeben.', 'Remembered folders of any host. Add one: right-click a folder (or an empty spot in the pane) → <b>“Add as favourite …”</b> and give it a name.'],
    ['Klick öffnet den Ordner im aktiven Fenster (auch auf einem anderen Rechner). Rechtsklick: im anderen Fenster öffnen, Terminal, umbenennen, entfernen. Dateien auf einen Favoriten ziehen = dorthin kopieren (Umschalt = verschieben).', 'A click opens the folder in the active pane (also on another host). Right-click: open in the other pane, terminal, rename, remove. Drag files onto a favourite = copy there (Shift = move).'],
    ['Der <b>Stern</b> in den Listen von ReDesk und SYNC nimmt eine Verbindung oder einen Sync in die Favoriten auf: ReDesk erscheint <b>pink</b> (Klick verbindet), SYNC <b>hellblau</b> (Klick startet den Sync).', 'The <b>star</b> in the ReDesk and SYNC lists adds a connection or a sync to the favourites: ReDesk appears in <b>pink</b> (a click connects), SYNC in <b>light blue</b> (a click starts the sync).'],
    ['Bearbeiten unter Config → Favoriten: umbenennen, Rechner/Ordner ändern, kopieren, löschen, sortieren.', 'Edit them under Config → Favourites: rename, change host/folder, copy, delete, sort.'],
  ]],
  ['Editor', 'Editor', [
    ['Eine Leiste oben: Dateiname und Pfad links, daneben alle Werkzeuge. <b>ABC</b> schaltet die <b>Rechtschreibprüfung</b> ein/aus (rote Wellenlinie; Rechtsklick aufs Wort = Vorschläge, ins Wörterbuch, ignorieren). Sprache in Config → Allgemein. Bei <b>.html</b>-Dateien zeigt das Auge eine <b>Vorschau</b> rechts, die beim Tippen mitläuft (Bilder/CSS neben der Datei werden mitgeladen).', 'One bar at the top: file name and path on the left, all tools next to it. <b>ABC</b> switches the <b>spell check</b> on/off (red wavy line; right-click the word = suggestions, add to dictionary, ignore). Language in Config → General. For <b>.html</b> files the eye shows a <b>preview</b> on the right that follows your typing (images/CSS next to the file are loaded too).'],
    ['<b>Strg+O</b> öffnet eine andere Datei (Dateiauswahl, auch auf einem anderen Rechner), das Uhr-Symbol zeigt die <b>zuletzt geöffneten Dateien</b>. <b>Strg+Umschalt+S</b> = Speichern unter, <b>Strg+P</b> = Drucken (mit Zeilennummern).', '<b>Ctrl+O</b> opens another file (file chooser, also on another host), the clock icon shows the <b>recently opened files</b>. <b>Ctrl+Shift+S</b> = save as, <b>Ctrl+P</b> = print (with line numbers).'],
    ['Python- und Shell-Skripte: <b>F5</b> speichert und startet das Skript auf dem Rechner (im Ordner der Datei, python3 -u bzw. bash). Die Ausgabe erscheint unten im Editor, Eingaben (input()) direkt dort. <b>Umschalt+F5</b> bricht ab (erst Strg+C, dann wird beendet).', 'Python and shell scripts: <b>F5</b> saves and runs the script on the host (in the file’s folder, python3 -u or bash). The output appears at the bottom of the editor, input (input()) goes right there. <b>Shift+F5</b> stops it (Ctrl+C first, then it is killed).'],
    ['Editor und Notizen öffnen sich im Bereich des Datei-Explorers (rechts), das Terminal links bleibt dabei nutzbar. Editor, Notizen und Terminal haben einen <b>Vollbild</b>-Knopf. Unter Config → Allgemein lassen sich Editor und Notizen auf <b>eigene Fenster</b> umstellen (verschiebbar, Größe unten rechts ziehen).', 'Editor and notes open in the file explorer area (right); the terminal on the left stays usable. Editor, notes and terminal have a <b>full screen</b> button. Under Config → General, editor and notes can be switched to <b>separate windows</b> (movable, drag the bottom right corner to resize).'],
  ]],
  ['Alias im Terminal', 'Terminal aliases', [
    ['Config → Alias: Alias (z. B. ll = ls -alF) werden beim Öffnen jedes SSH-Terminals gesetzt – auf allen Rechnern gleich, nur für diese Sitzung; auf den Rechnern wird nichts gespeichert. Voraussetzung: bash als Anmelde-Shell.', 'Config → Alias: aliases (e.g. ll = ls -alF) are set whenever an SSH terminal is opened – the same on all hosts, only for that session; nothing is stored on the hosts. Requires bash as login shell.'],
  ]],
  ['rclone-Leiste (unter der Proxmox-Leiste)', 'rclone bar (below the Proxmox bar)', [
    ['Einrichten unter Config → rclone: den Rechner wählen, auf dem rclone installiert ist, „rclone suchen“ zeigt Version und die gefundenen Konfigurationen; dann den Ordner des Benutzers wählen, dessen <code>~/.config/rclone/rclone.conf</code> benutzt wird (z. B. /root oder /home/user).', 'Set up under Config → rclone: choose the host on which rclone is installed, “Find rclone” shows the version and the configurations found; then choose the home folder of the user whose <code>~/.config/rclone/rclone.conf</code> is used (e.g. /root or /home/user).'],
    ['Jede Verbindung (Remote) erscheint als Knopf mit Typ und – sofern der Speicher es meldet – freiem Platz samt Füllbalken. Klick öffnet sie im aktiven Fenster: Ordner anlegen, umbenennen, löschen, hochladen, herunterladen, Textdateien bearbeiten und Vorschau funktionieren wie bei einem Rechner. Rechte, Archive und Terminal gibt es dort nicht.', 'Each remote appears as a button with its type and – if the storage reports it – free space with a fill bar. A click opens it in the active pane: creating folders, renaming, deleting, uploading, downloading, editing text files and previews work as on a host. Permissions, archives and terminal are not available there.'],
    ['Kopieren/Verschieben: Im Dialog „Kopieren nach …“ stehen die rclone-Speicher als eigene Gruppe in der Zielauswahl; Dateien lassen sich auch direkt auf einen Knopf der Leiste ziehen. Zwischen rclone-Speichern und dem rclone-Rechner arbeitet rclone selbst (mit Fortschritt); von anderen Rechnern laufen die Daten als Strom über den Server.', 'Copy/move: in the “Copy to …” dialog, the rclone storages are a separate group in the target selection; files can also be dragged directly onto a button in the bar. Between rclone storages and the rclone host, rclone itself does the work (with progress); from other hosts the data streams through the server.'],
    ['⟳ rechts liest die rclone-Konfiguration neu ein (z. B. nach „rclone config“ auf dem Rechner). Der freie Speicher wird alle 5 Minuten aktualisiert.', '⟳ on the right reloads the rclone configuration (e.g. after “rclone config” on the host). Free space is refreshed every 5 minutes.'],
  ]],
  ['Drop Save (grünes Feld oben links)', 'Drop Save (green field top left)', [
    ['Dateien/Ordner aus einem Fenster oder vom eigenen PC auf „Drop Save“ ziehen: Sie werden im Hintergrund in EIN festes 7z-Archiv aufgenommen, verschlüsselt mit AES-256 (auch die Dateinamen). Das normale Drag &amp; Drop bleibt unverändert.', 'Drag files/folders from a pane or from your own PC onto “Drop Save”: they are added in the background to ONE fixed 7z archive, encrypted with AES-256 (including file names). Normal drag &amp; drop is unchanged.'],
    ['Rechner, Archivpfad und Passwort stehen in Config → Drop Save (Klick auf das Feld öffnet die Einstellungen). Liegen die Dateien auf einem anderen Rechner, werden sie vorher in einen Zwischenordner neben dem Archiv kopiert und danach wieder gelöscht.', 'Host, archive path and password are set in Config → Drop Save (clicking the field opens the settings). Files on another host are first copied to a temporary folder next to the archive and removed afterwards.'],
    ['Linksklick auf „Drop Save“: nach Eingabe des Passworts erscheint der Inhalt des Archivs. Einträge anhaken und <b>Löschen</b> (Entf) oder einen Eintrag <b>Umbenennen</b> (F2); Doppelklick öffnet Ordner. Über „Einstellungen …“ im Passwortfenster geht es zur Config.', 'Left-click on “Drop Save”: after entering the password the archive contents are shown. Tick entries and <b>delete</b> them (Del) or <b>rename</b> one entry (F2); double-click opens folders. “Settings …” in the password window leads to the config.'],
    ['Im Archivfenster: <b>Neuer Ordner …</b> (F7) legt einen leeren Ordner im Archiv an, <b>Verschieben nach …</b> (F6) verschiebt die angehakten Einträge in einen anderen Archivordner – oder Einträge einfach auf einen Ordner bzw. oben auf den Pfad ziehen.', 'In the archive window: <b>New folder …</b> (F7) creates an empty folder in the archive, <b>Move to …</b> (F6) moves the ticked entries to another archive folder – or simply drag entries onto a folder or onto the path at the top.'],
  ]],
  ['Werkzeugleiste', 'Toolbar', null],
  ['Dateiliste', 'File list', [
    ['Der Knopf rechts neben der Pfadzeile <b>maximiert</b> den Datei-Explorer: alles andere (Seitenleiste, Leisten, Werkzeugleiste, Terminal, Statusleiste) wird ausgeblendet. Nochmals klicken = normale Ansicht.', 'The button to the right of the path field <b>maximises</b> the file explorer: everything else (sidebar, bars, toolbar, terminal, status bar) is hidden. Click again = normal view.'],
    ['Doppelklick / Enter: Ordner öffnen, Textdatei im Editor, Bild/Video/PDF als Vorschau, Archiv öffnen.', 'Double-click / Enter: open folder, text file in the editor, image/video/PDF as preview, open archive.'],
    ['Markieren mit Klick, Strg+Klick (einzeln dazu), Umschalt+Klick (Bereich), Strg+A (alles).', 'Select with click, Ctrl+click (add single), Shift+click (range), Ctrl+A (all).'],
    ['Rechtsklick: Kontextmenü mit allen Aktionen für die Auswahl bzw. den Ordner.', 'Right-click: context menu with all actions for the selection or the folder.'],
    ['Ziehen in das andere Fenster oder auf einen Ordner = Kopieren (mit Umschalt = Verschieben).', 'Drag into the other pane or onto a folder = copy (with Shift = move).'],
    ['Statusleiste ganz unten über die volle Breite: links Rechner und Ordner bzw. kurz die letzte Meldung (mit Uhrzeit), daneben laufende Aufträge (Kopieren, Packen, Hochladen …) mit Fortschritt – Klick zeigt die Auftragsliste –, dann belegter und freier Speicherplatz des Laufwerks (in MB, per df auf dem Rechner, alle 30 s neu; Maus darüber = Einhängepunkt und Gesamtgröße), rechts die Auswahl.', 'Status bar at the very bottom across the full width: host and folder on the left, or briefly the latest message (with time), next to it running jobs (copy, pack, upload …) with progress – click to show the job list –, then used and free space of the drive (in MB, via df on the host, refreshed every 30 s; hover = mount point and total size), selection on the right.'],
    ['Spaltenköpfe anklicken sortiert; die Breite von Größe, Typ und Geändert lässt sich am linken Rand der Überschrift ziehen (Doppelklick = Standard). Die Berechtigungen stehen im Tooltip des Namens und werden über „Rechte“ geändert. Im Pfadfeld kann man einen Pfad eintippen; „..“ = eine Ebene hoch; der Knopf neben dem Haus lädt den Ordner neu.', 'Click column headers to sort; the width of Size, Type and Modified can be dragged at the left edge of the header (double-click = default). Permissions are shown in the name tooltip and changed via “Permissions”. Type a path into the path field; “..” = one level up; the button next to the house reloads the folder.'],
  ]],
  ['Archive', 'Archives', [
    ['zip, tar, tar.gz/xz/bz2/zst, 7z, rar, iso und .gz per Doppelklick öffnen: Ordner durchblättern, filtern, Textdateien und Bilder direkt ansehen.', 'Open zip, tar, tar.gz/xz/bz2/zst, 7z, rar, iso and .gz by double-click: browse folders, filter, view text files and images directly.'],
    ['Entpacken: alles oder nur angehakte Einträge – hier, in einen eigenen Ordner oder in einen beliebigen Ordner; vorhandene Dateien überschreiben oder überspringen.', 'Extract: everything or only ticked entries – here, into its own folder or any folder; overwrite or skip existing files.'],
    ['Packen: mehrere Dateien/Ordner markieren → „Packen“. Läuft direkt auf dem Rechner (tar, zip, 7z müssen dort installiert sein).', 'Pack: select several files/folders → “Pack”. Runs directly on the host (tar, zip, 7z must be installed there).'],
  ]],
  ['Diaschau', 'Slideshow', [
    ['Start über „Diaschau“ in der Werkzeugleiste, Rechtsklick auf einen Ordner oder ein Bild, oder in der Bildvorschau.', 'Start via “Slideshow” in the toolbar, right-click on a folder or an image, or from the image preview.'],
    ['Vollbild, Wechsel alle 5 / 10 / 20 / 30 s (wird gemerkt). ← → blättern, Leertaste Pause, F Vollbild, Esc beenden. Die Steuerleiste erscheint, wenn man die Maus bewegt.', 'Full screen, change every 5 / 10 / 20 / 30 s (remembered). ← → browse, space pause, F full screen, Esc end. The control bar appears when you move the mouse.'],
    ['Reihenfolge: <b>A–Z</b> (nach Name), <b>Neueste zuerst</b> (nach Änderungsdatum) oder <b>Zufällig</b> – umschaltbar in der Steuerleiste oder mit der Taste O, wird gemerkt.', 'Order: <b>A–Z</b> (by name), <b>Newest first</b> (by modification date) or <b>Random</b> – switch in the control bar or with the O key, remembered.'],
  ]],
  ['Editor', 'Editor', [
    ['Textdateien bis 2 MB: Zeilennummern, Syntaxfarben, Suchen & Ersetzen (Strg+F / Strg+H), Gehe zu Zeile (Strg+G), Speichern mit Strg+S.', 'Text files up to 2 MB: line numbers, syntax colours, find & replace (Ctrl+F / Ctrl+H), go to line (Ctrl+G), save with Ctrl+S.'],
  ]],
  ['Terminal', 'Terminal', [
    ['Farben wie xfce4-terminal in der Grundeinstellung: weiß auf schwarz mit der klassischen 16-Farben-Palette; im hellen Design schwarz auf weiß.', 'Colours as in xfce4-terminal by default: white on black with the classic 16-colour palette; black on white in the light design.'],
    ['Echte SSH-Shell im Browser. Markieren + Strg+C kopiert, Strg+V oder Rechtsklick fügt ein. „−“ blendet aus, die Sitzung läuft weiter.', 'Real SSH shell in the browser. Select + Ctrl+C copies, Ctrl+V or right-click pastes. “−” hides it, the session keeps running.'],
    ['Solange ein Terminal ausgeblendet ist, wird der Punkt des Rechners in der linken Spalte <b>blau</b>. Ein Klick auf den blauen Punkt holt genau dieses Terminal wieder hervor (bei mehreren Sitzungen die zuletzt benutzte).', 'While a terminal is hidden, the host’s dot in the left column turns <b>blue</b>. A click on the blue dot brings back exactly that terminal (with several sessions the one used last).'],
  ]],
  ['Aufträge', 'Jobs', [
    ['Kopieren, Verschieben, Löschen, Packen, Entpacken und Hochladen laufen im Hintergrund; das Fenster unten rechts zeigt Fortschritt, Fehler und „Abbrechen“.', 'Copy, move, delete, pack, extract and upload run in the background; the box at the bottom right shows progress, errors and “Cancel”.'],
    ['<b>Im Hintergrund</b>: Haken im Dialog „Kopieren/Verschieben nach …“ oder Knopf im Auftragsfenster – das Fenster bleibt zu, der Fortschritt steht unten in der Statusleiste (Klick öffnet es wieder). Kopieren läuft auf dem Server weiter, auch wenn der Browser geschlossen wird; nur das Hochladen vom eigenen PC braucht die offene Seite.', '<b>In the background</b>: checkbox in the “Copy/Move to …” dialog or button in the jobs box – the box stays closed, progress is shown in the status bar (click reopens it). Copying continues on the server even if the browser is closed; only uploads from your own PC need the open page.'],
  ]],
  ['Config & Sicherheit', 'Config & security', [
    ['Rechner mit Passwort, App-Schlüssel (einmal „Schlüssel übertragen“) oder eigenem privaten Schlüssel. Zugangsdaten werden verschlüsselt gespeichert und nie lesbar an den Browser gegeben.', 'Hosts with password, app key (“Install key” once) or your own private key. Credentials are stored encrypted and never sent to the browser in readable form.'],
    ['Zugang zur Oberfläche mit oder ohne Login (Config → Sicherheit), Sprache Deutsch/Englisch und Design Hell/Dunkel/Automatisch (Config → Allgemein).', 'Access to the interface with or without login (Config → Security), language German/English and design light/dark/automatic (Config → General).'],
    ['<b>Export / Import</b> (Config): die komplette Konfiguration in einer mit Passwort verschlüsselten Datei sichern und auf einem anderen SSH File Copy einlesen. Vor dem Import wird der bisherige Stand im Datenordner gesichert (<code>backup-…</code>).', '<b>Export / Import</b> (Config): save the complete configuration in one password-encrypted file and load it on another SSH File Copy. Before the import, the previous state is saved in the data folder (<code>backup-…</code>).'],
  ]],
];
// Aufbau des Programms – welche Datei macht was (für alle, die den Quelltext ändern wollen)
const HELP_FILES = [
  ['server/sshfilecopy.py', 'Das ganze Backend in einer Datei (Python, Flask + Paramiko): Web-API unter /api/, SSH/SFTP-Verbindungen, Kopier-/Lösch-/Pack-Aufträge im Hintergrund, Terminal per WebSocket, Proxmox-API, Archive, Anmeldung, verschlüsselte Ablage der Zugangsdaten.', 'The whole backend in one file (Python, Flask + Paramiko): web API under /api/, SSH/SFTP connections, background copy/delete/pack jobs, terminal via WebSocket, Proxmox API, archives, login, encrypted credential storage.'],
  ['web/index.html', 'Grundgerüst der Seite: Seitenleiste, Proxmox-Leiste, Werkzeugleiste, Fenster-Bereich; lädt CSS und Skripte und setzt das Design vor dem ersten Zeichnen.', 'Page skeleton: sidebar, Proxmox bar, toolbar, pane area; loads CSS and scripts and sets the design before the first paint.'],
  ['web/app.js', 'Die gesamte Oberfläche (reines JavaScript, kein Build-Schritt): Datei-Fenster, Werkzeugleiste, Dialoge, Editor, Archiv-Ansicht, Diaschau, Hilfe, Terminal, Proxmox-Leiste, Config.', 'The entire user interface (plain JavaScript, no build step): file panes, toolbar, dialogs, editor, archive view, slideshow, help, terminal, Proxmox bar, config.'],
  ['web/deskapps.js', 'Programme des virtuellen Desktops: Browser, Bildbetrachter, PDF-Anzeige, Mediaplayer.', 'Programs of the virtual desktop: browser, image viewer, PDF viewer, media player.'],
  ['web/desktools.js, web/icons/', 'Ausstattung des Desktops: Symbolthemen, Farbstile, Kalender, Verlauf der Zwischenablage, Bildschirmfoto.', 'Desktop equipment: icon themes, colour styles, calendar, clipboard history, screenshot.'],
  ['web/desktop.js, web/desktop.css', 'Virtueller Desktop: Arbeitsfläche, Symbole, Startmenü, Taskleiste, Fensterverwaltung; benutzt Datei-Fenster, Terminal und Programme aus app.js.', 'Virtual desktop: workspace, icons, start menu, taskbar, window management; uses the file panes, terminal and tools from app.js.'],
  ['web/i18n.js', 'Sprachen: t("deutscher Text") liefert bei Englisch die Übersetzung aus I18N_EN. Neue Texte hier ergänzen.', 'Languages: t("German text") returns the translation from I18N_EN when English is selected. Add new texts here.'],
  ['web/style.css', 'Aussehen im dunklen Design (Original-Farben).', 'Appearance in the dark design (original colours).'],
  ['web/theme-light.css', 'Helles Design – automatisch erzeugt aus style.css, nicht von Hand ändern.', 'Light design – generated automatically from style.css, do not edit by hand.'],
  ['web/vendor/', 'xterm.js (Terminal im Browser, MIT-Lizenz) mit Erweiterungen fit, unicode11, web-links.', 'xterm.js (terminal in the browser, MIT licence) with the fit, unicode11 and web-links add-ons.'],
  ['tools/make_light_theme.py', 'Erzeugt theme-light.css (Farben in OKLab-Helligkeit umgekehrt); tools/light-extra.css enthält Handkorrekturen.', 'Generates theme-light.css (colours inverted in OKLab lightness); tools/light-extra.css holds manual tweaks.'],
  ['web/redesk.js, web/vendor/novnc/', 'ReDesk: Liste, Eingabe und Fenster der RDP- und VNC-Verbindungen; das Bild zeigt noVNC (MPL 2.0).', 'ReDesk: list, dialog and windows of the RDP and VNC connections; the picture is shown by noVNC (MPL 2.0).'],
  ['web/docker.js', 'DOCKER: Containerliste, Log, Klonen, Aktualisieren, Images.', 'DOCKER: container list, log, clone, update, images.'],
  ['web/word.js', 'WORD: Textverarbeitung mit A4-Seiten, eigener PDF-Ausgabe und Druck.', 'WORD: word processor with A4 pages, its own PDF output and printing.'],
  ['web/haos.js', 'HAOS: Geräte in Home Assistant schalten.', 'HAOS: switch devices in Home Assistant.'],
  ['web/sync.js', 'SYNC-Fenster: Tabelle, Anlegen, Plan bestätigen, Protokoll.', 'SYNC window: table, create, confirm plan, log.'],
  ['deploy/install.sh', 'Installation/Update auf Debian/Ubuntu: Pakete, Dateien nach /usr/lib und /usr/share, nginx-Site (Port 7788) und systemd-Dienst.', 'Install/update on Debian/Ubuntu: packages, files to /usr/lib and /usr/share, nginx site (port 7788) and systemd service.'],
  ['deploy/sshfilecopy.service', 'systemd-Dienst: läuft als eigener, abgeschotteter Benutzer (DynamicUser), Daten in /var/lib/sshfilecopy.', 'systemd service: runs as its own isolated user (DynamicUser), data in /var/lib/sshfilecopy.'],
  ['deploy/nginx-sshfilecopy.conf', 'nginx liefert die Weboberfläche aus und leitet /api/ (inkl. WebSocket fürs Terminal) an das Backend weiter.', 'nginx serves the web interface and forwards /api/ (incl. WebSocket for the terminal) to the backend.'],
  ['Dockerfile, docker/, deploy/docker-build.sh', 'Betrieb als Docker-Container (ohne nginx, Port 7788, Daten im Volume /data) und Export als Image-Datei.', 'Running as a Docker container (without nginx, port 7788, data in the /data volume) and export as an image file.'],
  ['Daten: config.json · store.key · id_ed25519 · known_hosts · session.key', 'Im Datenordner (/var/lib/sshfilecopy): Einstellungen (Passwörter verschlüsselt), Schlüssel dafür, App-SSH-Schlüssel, bekannte Host-Schlüssel, Schlüssel für Anmelde-Cookies.', 'In the data folder (/var/lib/sshfilecopy): settings (passwords encrypted), the key for them, app SSH key, known host keys, key for login cookies.'],
];
const HELP_KEYS = [
  ['Enter / Doppelklick', 'Enter / double-click', 'Öffnen', 'Open'],
  ['Backspace · Alt+← / →', 'Backspace · Alt+← / →', 'Ordner hoch · Zurück / Vor', 'Folder up · back / forward'],
  ['Tab', 'Tab', 'Fenster wechseln', 'Switch pane'],
  ['F1', 'F1', 'Hilfe', 'Help'],
  ['Alt+E · Alt+N', 'Alt+E · Alt+N', 'Text-Editor · Notizen öffnen/schließen (auch im Terminal)', 'Open/close text editor · notes (also in the terminal)'],
  ['Alt+Bild auf / ab', 'Alt+PgUp / PgDn', 'Editor: Tab wechseln', 'Editor: switch tab'],
  ['Alt+M', 'Alt+M', 'Fenster minimieren bzw. wiederherstellen', 'Minimise/restore window'],
  ['F2 · F5 · F6 · F7 · Entf', 'F2 · F5 · F6 · F7 · Del', 'Umbenennen · Kopieren · Verschieben · Neuer Ordner · Löschen', 'Rename · Copy · Move · New folder · Delete'],
  ['Strg+A / C / X / V', 'Ctrl+A / C / X / V', 'Alles markieren / Kopieren / Ausschneiden / Einfügen', 'Select all / Copy / Cut / Paste'],
  ['Strg+F · Strg+H · Strg+R', 'Ctrl+F · Ctrl+H · Ctrl+R', 'Suchen · Versteckte · Aktualisieren', 'Search · Hidden · Refresh'],
  ['Strg + / Strg −', 'Ctrl + / Ctrl −', 'Schriftgröße', 'Font size'],
  ['Diaschau: ← → · Leertaste · 1–4 · O · F · Esc', 'Slideshow: ← → · Space · 1–4 · O · F · Esc', 'Blättern · Pause · 5/10/20/30 s · Reihenfolge · Vollbild · Ende', 'Browse · pause · 5/10/20/30 s · order · full screen · end'],
];
// HTML der Hilfe aus HELP_SECTIONS, TOOLS/HELP_TOOLS, HELP_FILES und HELP_KEYS.
function helpHtml() {
  const li = (arr) => `<ul>${arr.map(([de, en]) => `<li>${L2(de, en)}</li>`).join('')}</ul>`;
  let h = `<p class="hint help-intro">${L2('SSH File Copy ist ein Dateimanager für mehrere Linux-PCs über SSH/SFTP – mit Terminal, Editor, Archiven, Diaschau und Proxmox-Steuerung.', 'SSH File Copy is a file manager for several Linux PCs via SSH/SFTP – with terminal, editor, archives, slideshow and Proxmox control.')}</p>`;
  for (const [de, en, items] of HELP_SECTIONS) {
    h += `<h3>${L2(de, en)}</h3>`;
    if (items) { h += li(items); continue; }
    h += '<div class="help-tools">';
    for (const tl of TOOLS) {
      if (tl === '|') continue;
      const d = HELP_TOOLS[tl.id];
      if (!d) continue;
      const icon = tl.special === 'font' ? '<b class="hf">± 15</b>' : svg(tl.icon);
      const label = tl.special === 'font' ? t('Schrift') : tl.label;
      h += `<div class="ht"><div class="hi">${icon}</div><div><b>${esc(label)}</b><span>${L2(d[0], d[1])}</span></div></div>`;
    }
    h += `<div class="ht"><div class="hi"><b class="hf" style="color:#e53935">QUIT</b></div><div><b>QUIT</b><span>${L2(HELP_TOOLS.quit[0], HELP_TOOLS.quit[1])}</span></div></div>`;
    h += '</div>';
  }
  h += `<h3>${L2('Programmdateien – was macht welche Datei?', 'Program files – what does each file do?')}</h3><table class="help-files">${HELP_FILES.map(([f, de, en]) => `<tr><td><code>${esc(f)}</code></td><td>${L2(de, en)}</td></tr>`).join('')}</table>`;
  h += `<p class="hint">${L2('SSH File Copy ist freie Software unter der GNU General Public License v3 (oder neuer) – siehe Datei LICENSE. Sie darf genutzt, weitergegeben und verändert werden; veränderte Versionen müssen wieder unter der GPL stehen. Ohne jede Gewährleistung.', 'SSH File Copy is free software under the GNU General Public License v3 (or later) – see the LICENSE file. You may use, share and modify it; modified versions must again be licensed under the GPL. Without any warranty.')}</p>`;
  h += `<h3>${L2('Tastatur', 'Keyboard')}</h3><table class="help-keys">${HELP_KEYS.map(([kd, ke, dd, de]) => `<tr><td><kbd>${L2(kd, ke)}</kbd></td><td>${L2(dd, de)}</td></tr>`).join('')}</table>`;
  return h;
}
// Hilfe-Fenster öffnen (Knopf „Hilfe“ oder F1).
function helpDialog() {
  if (document.querySelector('.modal.help')) return;
  modal({ title: t('Hilfe – alle Funktionen'), cls: 'wide help', body: `<div class="help-body">${helpHtml()}</div>`, buttons: [{ label: t('Schließen'), cls: 'primary', default: true, value: null }] });
}

// ------------------------------------------------------------------ Diaschau
const IMG_RX = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/i;
// Diaschau mit den Bildern des Fensters; startet beim gewählten Bild.
function slideshowPane(p, startFull) {
  if (!p || !p.host) return;
  const imgs = p.visible.filter((x) => !x.dir && IMG_RX.test(x.name));
  if (!imgs.length) { toast(t('Keine Bilder in diesem Ordner'), 'err'); return; }
  let start = startFull ? imgs.findIndex((x) => x.full === startFull) : -1;
  if (start < 0) { const s1 = p.selected().find((x) => IMG_RX.test(x.name)); start = s1 ? imgs.indexOf(s1) : 0; }
  slideshow(p.host, imgs.map((x) => ({ name: x.name, full: x.full, mtime: x.mtime })), Math.max(0, start), !!startFull || p.selected().some((x) => IMG_RX.test(x.name)));
}
// Diaschau eines (nicht geöffneten) Ordners.
async function slideshowDir(host, dir) {
  try {
    const d = await api('ls?' + qs({ host, path: dir }));
    const imgs = d.entries.filter((x) => !x.dir && IMG_RX.test(x.name) && !x.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name, LOC, { numeric: true, sensitivity: 'base' }))
      .map((x) => ({ name: x.name, full: join(d.path, x.name), mtime: x.mtime }));
    if (!imgs.length) { toast(t('Keine Bilder in diesem Ordner'), 'err'); return; }
    slideshow(host, imgs, 0, false);
  } catch (e) { toast(e.message, 'err'); }
}
/**
 * Vollbild-Diaschau.
 * @param {string} host   Rechner-ID
 * @param {Array<{name, full, mtime}>} list  Bilder (in Namensreihenfolge)
 * @param {number} start  Index des ersten Bildes in `list`
 * @param {boolean} fromPick  true = Benutzer hat ein Startbild gewählt → dieses zuerst zeigen
 * Reihenfolge (LS sfc.ssOrder): 'name' (A–Z), 'new' (neueste zuerst), 'random' (zufällig).
 */
function slideshow(host, list, start, fromPick) {
  const INTS = [5, 10, 20, 30];
  const ORDERS = [['name', t('A–Z')], ['new', t('Neueste zuerst')], ['random', t('Zufällig')]];
  let order = ORDERS.some(([k]) => k === LS.get('ssOrder', 'name')) ? LS.get('ssOrder', 'name') : 'name';
  let imgs = list.slice();
  let idx = 0, secs = INTS.includes(LS.get('ssInt', 5)) ? LS.get('ssInt', 5) : 5, playing = true, timer = null, hideT = null, shownAt = 0, cur = 0;
  // Liste neu sortieren; `keep` (Bild-Objekt) bleibt das aktuelle Bild
  const arrange = (keep) => {
    imgs = list.slice();
    if (order === 'new') imgs.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    if (order === 'random') {
      for (let i = imgs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [imgs[i], imgs[j]] = [imgs[j], imgs[i]]; }
      if (keep) { imgs.splice(imgs.indexOf(keep), 1); imgs.unshift(keep); }   // aktuelles Bild bleibt vorne
    }
    return keep ? imgs.indexOf(keep) : 0;
  };
  idx = arrange(fromPick ? list[start] : null);
  const url = (i) => 'api/download?' + qs({ host, path: imgs[i].full, inline: 1 });
  const el = document.createElement('div');
  el.className = 'ss';
  el.innerHTML = `<img class="ss-img on" alt=""><img class="ss-img" alt="">
    <div class="ss-prog"><i></i></div>
    <div class="ss-top"><span class="ss-name"></span><span class="ss-cnt"></span></div>
    <button class="ss-nav prev" title="${t('Zurück (←)')}">${svg('back')}</button><button class="ss-nav next" title="${t('Weiter (→)')}">${svg('fwd')}</button>
    <div class="ss-bar">
      <button data-a="prev" title="${t('Zurück (←)')}">${svg('back')}</button>
      <button data-a="play" title="${t('Pause / Weiter (Leertaste)')}">${svg('pause')}</button>
      <button data-a="next" title="${t('Weiter (→)')}">${svg('fwd')}</button>
      <span class="ss-sep"></span>
      ${INTS.map((n) => `<button class="ss-int" data-s="${n}">${n} s</button>`).join('')}
      <span class="ss-sep"></span>
      ${ORDERS.map(([k, l]) => `<button class="ss-ord" data-o="${k}" title="${t('Reihenfolge (O wechselt)')}">${l}</button>`).join('')}
      <span class="ss-sep"></span>
      <button data-a="fs" title="${t('Vollbild (F)')}">${svg('fullscreen')}</button>
      <button data-a="close" title="${t('Beenden (Esc)')}">${svg('close')}</button>
    </div>`;
  document.body.appendChild(el);
  const ims = el.querySelectorAll('.ss-img');
  const prog = $('.ss-prog i', el);
  const pre = new Image();

  const paintBar = () => {
    el.querySelectorAll('.ss-int').forEach((b) => b.classList.toggle('on', +b.dataset.s === secs));
    el.querySelectorAll('.ss-ord').forEach((b) => b.classList.toggle('on', b.dataset.o === order));
    $('[data-a=play]', el).innerHTML = svg(playing ? 'pause' : 'play');
    el.classList.toggle('paused', !playing);
  };
  const runProg = () => {
    prog.style.transition = 'none'; prog.style.width = '0%';
    if (!playing) return;
    void prog.offsetWidth;
    prog.style.transition = `width ${secs}s linear`; prog.style.width = '100%';
  };
  const schedule = () => { clearTimeout(timer); if (playing) timer = setTimeout(() => show(idx + 1), secs * 1000); runProg(); };
  const show = (i) => {
    idx = (i + imgs.length) % imgs.length;
    const next = ims[1 - cur];
    const myIdx = idx;
    next.onload = () => {
      if (myIdx !== idx) return;
      ims[cur].classList.remove('on'); next.classList.add('on'); cur = 1 - cur;
      shownAt = Date.now();
      schedule();
    };
    next.onerror = () => { if (myIdx !== idx) return; toast(t('Bild kann nicht angezeigt werden: {n}', { n: imgs[idx].name }), 'err'); if (imgs.length > 1) setTimeout(() => show(idx + 1), 300); };
    next.src = url(idx);
    $('.ss-name', el).textContent = imgs[idx].name;
    $('.ss-cnt', el).textContent = `${idx + 1} / ${imgs.length}`;
    if (imgs.length > 1) pre.src = url((idx + 1) % imgs.length);
    clearTimeout(timer);
  };
  const wake = () => { el.classList.add('ui'); clearTimeout(hideT); hideT = setTimeout(() => el.classList.remove('ui'), 2500); };
  const togglePlay = () => { playing = !playing; paintBar(); schedule(); wake(); };
  const setSecs = (n) => { secs = n; LS.set('ssInt', n); paintBar(); schedule(); };
  // Reihenfolge umschalten: das gerade sichtbare Bild bleibt stehen, danach geht es in der neuen Reihenfolge weiter
  const setOrder = (o) => {
    const keep = imgs[idx];
    order = o; LS.set('ssOrder', o);
    idx = arrange(keep);
    $('.ss-cnt', el).textContent = `${idx + 1} / ${imgs.length}`;
    if (imgs.length > 1) pre.src = url((idx + 1) % imgs.length);
    paintBar(); schedule(); wake();
  };
  const fsOn = () => { if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {}); };
  const toggleFs = () => { if (document.fullscreenElement) document.exitFullscreen(); else fsOn(); };
  let wasFs = false;
  const onFs = () => { if (document.fullscreenElement === el) wasFs = true; else if (wasFs) close(); };
  const close = () => {
    clearTimeout(timer); clearTimeout(hideT);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('fullscreenchange', onFs);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    el.remove();
  };
  const onKey = (e) => {
    const k = e.key;
    let h = true;
    if (k === 'Escape') close();
    else if (k === 'ArrowRight' || k === 'PageDown') { show(idx + 1); wake(); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { show(idx - 1); wake(); }
    else if (k === ' ') togglePlay();
    else if (k === 'Home') show(0);
    else if (k === 'End') show(imgs.length - 1);
    else if (k.toLowerCase() === 'f') toggleFs();
    else if (['1', '2', '3', '4'].includes(k)) setSecs(INTS[+k - 1]);
    else if (k.toLowerCase() === 'o') setOrder(ORDERS[(ORDERS.findIndex(([x]) => x === order) + 1) % ORDERS.length][0]);
    else h = false;
    if (h) { e.preventDefault(); e.stopPropagation(); }
  };
  el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    const a = b.dataset.a;
    if (a === 'prev') show(idx - 1);
    if (a === 'next') show(idx + 1);
    if (a === 'play') togglePlay();
    if (a === 'fs') toggleFs();
    if (a === 'close') close();
  }));
  el.querySelectorAll('.ss-int').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); setSecs(+b.dataset.s); }));
  el.querySelectorAll('.ss-ord').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); setOrder(b.dataset.o); }));
  $('.ss-nav.prev', el).onclick = (e) => { e.stopPropagation(); show(idx - 1); wake(); };
  $('.ss-nav.next', el).onclick = (e) => { e.stopPropagation(); show(idx + 1); wake(); };
  el.addEventListener('mousemove', wake);
  el.addEventListener('click', (e) => { if (e.target.classList.contains('ss-img') || e.target === el) togglePlay(); });
  el.addEventListener('wheel', (e) => { show(idx + (e.deltaY > 0 ? 1 : -1)); wake(); }, { passive: true });
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('fullscreenchange', onFs);
  fsOn();
  paintBar();
  wake();
  show(idx);
}

// ------------------------------------------------------------------ Archive
const ARCH_RX = /\.(tar|tar\.(gz|bz2|xz|zst|lz4|lzma|lz|z)|tgz|tbz2?|txz|tzst|tlz|zip|jar|war|apk|xpi|7z|iso|rar|gz|bz2|xz|zst|lz4|lzma)$/i;
const isArchive = (n) => ARCH_RX.test(n);
const archBase = (n) => n.replace(/\.(tar\.(gz|bz2|xz|zst|lz4|lzma|lz|z)|tgz|tbz2?|txz|tzst|tlz|tar|zip|jar|war|apk|xpi|7z|iso|rar|gz|bz2|xz|zst|lz4|lzma)$/i, '') || n;

// Entpack-Auftrag auf dem Server starten.
async function startExtract(p, e, dst, members, conflict) {
  try {
    await api('archive/extract', { json: { host: p.host, path: e.full, dst, members, conflict } });
    pollJobs();
  } catch (err) { toast(err.message, 'err'); }
}
// Ohne Dialog entpacken: where = "here" (gleicher Ordner) oder "sub" (Ordner mit Archivnamen).
async function quickExtract(p, e, where) {
  const dir = dirname(e.full);
  const dst = where === 'sub' ? join(dir, archBase(e.name)) : dir;
  if (where === 'sub' && p.entries.some((x) => x.full === dst)) {
    if (!(await confirm_(t('Entpacken'), `<p>${t('Der Ordner „{d}“ existiert bereits. Gleichnamige Dateien darin überschreiben?', { d: esc(archBase(e.name)) })}</p>`, t('Überschreiben'), true))) return;
  }
  startExtract(p, e, dst, [], 'overwrite');
}
// Dialog „Entpacken nach …“ (Ziel und Verhalten bei vorhandenen Dateien).
async function extractDialog(p, e, members) {
  const dir = dirname(e.full);
  const sub = join(dir, archBase(e.name));
  const res = await modal({
    title: `${t('Entpacken')}: ${e.name}`,
    body: `<p>${members.length ? t('{n} ausgewählte Einträge', { n: members.length }) : t('Ganzes Archiv')}</p>
      <div class="field"><label>${t('Ziel')}</label>
        <div class="radio-row col">
          <label><input type="radio" name="dst" value="sub" checked> ${t('In Ordner „{d}“', { d: esc(archBase(e.name)) })}</label>
          <label><input type="radio" name="dst" value="here"> ${t('Hier: {d}', { d: esc(dir) })}</label>
          <label><input type="radio" name="dst" value="other"> ${t('Anderer Ordner:')}</label>
        </div>
        <input class="txt x-dir" spellcheck="false" value="${esc(sub)}" style="margin-top:6px"></div>
      <div class="field"><label>${t('Vorhandene Dateien')}</label>
        <div class="radio-row">
          <label><input type="radio" name="cf" value="overwrite" checked> ${t('Überschreiben')}</label>
          <label><input type="radio" name="cf" value="skip"> ${t('Überspringen')}</label>
        </div></div>`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Entpacken'), cls: 'primary', default: true, value: (m) => ({ dst: $('.x-dir', m).value.trim(), conflict: $('input[name=cf]:checked', m).value }) }],
    onOpen: (m) => {
      const inp = $('.x-dir', m);
      m.querySelectorAll('input[name=dst]').forEach((r) => (r.onchange = () => {
        if (r.value === 'sub') inp.value = sub;
        if (r.value === 'here') inp.value = dir;
        if (r.value === 'other') { inp.focus(); inp.select(); }
      }));
      inp.addEventListener('input', () => { $('input[name=dst][value=other]', m).checked = true; });
    },
  });
  if (!res || !res.dst) return;
  startExtract(p, e, res.dst, members, res.conflict);
}

// Archivansicht: Inhalt als Baum, Ordner durchblättern, Einträge anhaken, Dateien ansehen, entpacken.
async function openArchive(p, e) {
  if (!e) return;
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal wide arch">
    <h2>${svg('pack').replace('<svg', '<svg class="h-ic"')} ${esc(e.name)}<small>${esc(hostById(p.host)?.name)}: ${esc(dirname(e.full))}</small></h2>
    <div class="ar-bar">
      <button class="nbtn ar-up" title="${t('Übergeordneter Ordner')}">${svg('up')}</button>
      <div class="ar-path"></div>
      <input class="ar-filter" placeholder="${t('Filtern …')}" spellcheck="false">
    </div>
    <div class="ar-cols"><div><input type="checkbox" class="ar-all" title="${t('Alle markieren')}"></div><div>${t('Name')}</div><div class="r">${t('Größe')}</div><div class="r">${t('Geändert')}</div></div>
    <div class="ar-list"><div class="loading">${t('Lade …')}</div></div>
    <div class="mf"><span class="ar-info hint"></span><span style="flex:1"></span>
      <button class="btn" data-a="close">${t('Schließen')}</button>
      <button class="btn" data-a="xsel" disabled>${t('Auswahl entpacken …')}</button>
      <button class="btn" data-a="xhere">${t('Hier entpacken')}</button>
      <button class="btn primary" data-a="xall">${t('Entpacken nach …')}</button></div>
  </div>`;
  $('#modalRoot').appendChild(bg);
  const list = $('.ar-list', bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (ev) => {
    if (document.querySelectorAll('#modalRoot > *').length > 1) return;
    if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
    if (ev.key === 'Backspace' && ev.target.tagName !== 'INPUT') { ev.preventDefault(); goUp(); }
  };
  document.addEventListener('keydown', onKey, true);
  bg.addEventListener('mousedown', (ev) => { if (ev.target === bg) bg._down = true; });
  bg.addEventListener('mouseup', (ev) => { if (ev.target === bg && bg._down) close(); bg._down = false; });
  $('[data-a=close]', bg).onclick = close;

  let data;
  try { data = await api('archive/list?' + qs({ host: p.host, path: e.full })); }
  catch (err) { list.innerHTML = `<div class="err">${esc(err.message)}</div>`; return; }

  // Baum aus den Pfaden aufbauen
  const root = { name: '', path: '', dir: true, kids: new Map() };
  let nFiles = 0, total = 0;
  for (const en of data.entries) {
    const parts = en.name.replace(/\/+$/, '').split('/').filter(Boolean);
    let node = root;
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      let k = node.kids.get(part);
      if (!k) {
        k = { name: part, path: parts.slice(0, i + 1).join('/'), dir: !last || en.dir, kids: new Map(), size: 0, mtime: 0 };
        node.kids.set(part, k);
      }
      if (last) { k.dir = en.dir || k.kids.size > 0; k.size = en.size; k.mtime = en.mtime; k.packed = en.packed; }
      else k.dir = true;
      node = k;
    });
    if (!en.dir) { nFiles++; total += en.size || 0; }
  }
  // Ordner, die nur aus Unterpfaden bestehen, haben Kinder → dir=true
  let cwd = root;
  const sel = new Set();
  const goUp = () => { if (cwd !== root) { const pp = cwd.path.split('/').slice(0, -1).join('/'); cwd = find(pp); draw(); } };
  const find = (path) => { let n = root; for (const part of path.split('/').filter(Boolean)) n = n.kids.get(part) || n; return n; };
  $('.ar-up', bg).onclick = goUp;
  $('.ar-info', bg).textContent = t('{n} Dateien · {s} entpackt', { n: nFiles, s: fmtSize(total) }) + (data.truncated ? t(' (gekürzt)') : '');
  const fb = $('.ar-filter', bg);
  fb.oninput = () => draw();

  const memberOf = (n) => n.path + (n.dir ? '/' : '');
  const updBtns = () => {
    const b = $('[data-a=xsel]', bg);
    b.disabled = !sel.size;
    b.textContent = sel.size ? t('Auswahl entpacken ({n}) …', { n: sel.size }) : t('Auswahl entpacken …');
  };
  const draw = () => {
    const crumbs = ['<span data-p="">/</span>'].concat(cwd.path.split('/').filter(Boolean).map((x, i, a) => `<span data-p="${esc(a.slice(0, i + 1).join('/'))}">${esc(x)}</span>`));
    $('.ar-path', bg).innerHTML = crumbs.join('<i>›</i>');
    $('.ar-path', bg).querySelectorAll('span').forEach((s) => (s.onclick = () => { cwd = find(s.dataset.p); draw(); }));
    const f = fb.value.trim().toLowerCase();
    let items;
    if (f) {
      items = [];
      const walk = (n) => { for (const k of n.kids.values()) { if (k.name.toLowerCase().includes(f)) items.push(k); if (items.length < 3000) walk(k); } };
      walk(cwd);
    } else items = [...cwd.kids.values()];
    items.sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name, LOC, { numeric: true })));
    list.innerHTML = items.map((n) => `<div class="ar-row${n.dir ? ' is-dir' : ''}${sel.has(memberOf(n)) ? ' sel' : ''}" data-p="${esc(n.path)}">
        <div><input type="checkbox" ${sel.has(memberOf(n)) ? 'checked' : ''}></div>
        <div class="nm"><span class="ficon ${n.dir ? 'dir' : 'file ' + extClass(n.name)}">${svg(n.dir ? 'folder' : 'file')}</span><span class="${n.dir ? '' : extClass(n.name)}">${esc(n.name)}</span>${f && n.path !== n.name ? `<small>${esc(dirname('/' + n.path))}</small>` : ''}</div>
        <div class="r">${n.dir ? '' : n.packed ? '' : fmtSize(n.size)}</div><div class="r">${fmtDate(n.mtime)}</div></div>`).join('') ||
      `<div class="empty">${f ? t('Keine Treffer.') : t('Leer')}</div>`;
    $('.ar-all', bg).checked = items.length > 0 && items.every((n) => sel.has(memberOf(n)));
    $('.ar-all', bg).onchange = (ev) => { items.forEach((n) => (ev.target.checked ? sel.add(memberOf(n)) : sel.delete(memberOf(n)))); draw(); };
    list.querySelectorAll('.ar-row').forEach((r) => {
      const n = find(r.dataset.p);
      const cb = $('input', r);
      cb.onchange = () => { cb.checked ? sel.add(memberOf(n)) : sel.delete(memberOf(n)); r.classList.toggle('sel', cb.checked); updBtns(); };
      r.onclick = (ev) => { if (ev.target !== cb) { cb.checked = !cb.checked; cb.onchange(); } };
      r.ondblclick = () => { if (n.dir) { cwd = n; fb.value = ''; draw(); } else viewMember(n); };
    });
    updBtns();
  };
  const viewMember = async (n) => {
    const url = 'api/archive/cat?' + qs({ host: p.host, path: e.full, member: data.kind === 'single' ? n.name : n.path });
    if (/\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i.test(n.name)) {
      modal({ title: n.name, cls: 'wide', body: `<div class="preview"><img src="${url}" alt=""></div>`, buttons: [{ label: t('Schließen'), cls: 'primary', default: true, value: null }] });
      return;
    }
    try {
      const r = await fetch(url);
      if (!r.ok) { let m = t('Fehler {n}', { n: r.status }); try { m = (await r.json()).error || m; } catch { /* */ } throw new Error(m); }
      const ct = r.headers.get('Content-Type') || '';
      if (!ct.startsWith('text/')) { toast(t('Binärdatei – zum Ansehen bitte entpacken'), 'err'); return; }
      const txt = await r.text();
      modal({ title: n.name, cls: 'wide', body: `<pre class="ar-view">${esc(txt)}</pre>`, buttons: [{ label: t('Schließen'), cls: 'primary', default: true, value: null }] });
    } catch (err) { toast(err.message, 'err'); }
  };
  $('[data-a=xall]', bg).onclick = () => { close(); extractDialog(p, e, []); };
  $('[data-a=xhere]', bg).onclick = () => { close(); quickExtract(p, e, 'here'); };
  $('[data-a=xsel]', bg).onclick = () => { const m = [...sel]; close(); extractDialog(p, e, data.kind === 'single' ? [] : m); };
  draw();
}

// Dialog „Packen“: Format (nur vorhandene Programme), Name und Zielordner; fragt vor dem Überschreiben.
async function packDialog() {
  const p = AP();
  const sel = p.selected();
  if (!sel.length) return;
  let tools = null;
  const defName = sel.length === 1 ? sel[0].name : (basename(p.path) === '/' ? 'archiv' : basename(p.path));
  const FMTS = ['tar.gz', 'zip', '7z', 'tar.xz', 'tar.bz2', 'tar.zst', 'tar'];
  let fmt = LS.get('packFmt', 'tar.gz');
  const res = await modal({
    title: t('Packen (Archiv erstellen)'),
    body: `<p>${sel.length === 1 ? `„${esc(sel[0].name)}“` : t('{n} Elemente', { n: sel.length })}</p>
      <div class="field"><label>${t('Format')}</label><div class="radio-row fmts">${FMTS.map((f) => `<label data-f="${f}"><input type="radio" name="fmt" value="${f}" ${f === fmt ? 'checked' : ''}> ${f}</label>`).join('')}</div>
        <div class="hint fmt-hint">${t('Prüfe vorhandene Programme …')}</div></div>
      <div class="frow"><div class="field"><label>${t('Archivname')}</label><input class="txt p-name" spellcheck="false" value="${esc(defName)}.${fmt}"></div></div>
      <div class="field"><label>${t('Speichern in Ordner')}</label><input class="txt p-dir" spellcheck="false" value="${esc(p.path)}"></div>`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Packen'), cls: 'primary', default: true, value: (m) => ({ fmt: $('input[name=fmt]:checked', m).value, name: $('.p-name', m).value.trim(), dir: $('.p-dir', m).value.trim() }) }],
    onOpen: (m) => {
      const nameIn = $('.p-name', m);
      const setExt = (f) => {
        const base = nameIn.value.replace(/\.(tar\.(gz|bz2|xz|zst)|tar|zip|7z)$/i, '');
        nameIn.value = base + '.' + f;
      };
      m.querySelectorAll('input[name=fmt]').forEach((r) => (r.onchange = () => setExt(r.value)));
      api('archive/tools?' + qs({ host: p.host })).then((d) => {
        tools = d.pack;
        const missing = [];
        m.querySelectorAll('.fmts label').forEach((l) => {
          const ok = tools[l.dataset.f];
          $('input', l).disabled = !ok;
          l.classList.toggle('dis', !ok);
          if (!ok) missing.push(l.dataset.f);
        });
        const cur = $('input[name=fmt]:checked', m);
        if (cur && cur.disabled) { const first = m.querySelector('input[name=fmt]:not(:disabled)'); if (first) { first.checked = true; setExt(first.value); } }
        $('.fmt-hint', m).textContent = missing.length ? t('Auf {h} nicht verfügbar: {f} (Programm fehlt)', { h: hostById(p.host)?.name, f: missing.join(', ') }) : '';
      }).catch((err) => { $('.fmt-hint', m).textContent = err.message; });
      setTimeout(() => { const v = nameIn.value; const i = v.indexOf('.' + fmt); nameIn.focus(); nameIn.setSelectionRange(0, i > 0 ? i : v.length); }, 30);
    },
  });
  if (!res || !res.name) return;
  if (res.name.includes('/')) return toast(t('Der Name darf kein „/“ enthalten'), 'err');
  LS.set('packFmt', res.fmt);
  const dir = res.dir || p.path;
  let overwrite = false;
  try {
    const ex = await api('exists', { json: { host: p.host, dir, names: [res.name] } });
    if (ex.existing.length) {
      if (!(await confirm_(t('Bereits vorhanden'), `<p>${t('„{n}“ existiert bereits. Überschreiben?', { n: esc(res.name) })}</p>`, t('Überschreiben'), true))) return;
      overwrite = true;
    }
    await api('archive/pack', { json: { host: p.host, paths: sel.map((x) => x.full), fmt: res.fmt, name: res.name, dst_dir: ex.dir, overwrite } });
    pollJobs();
  } catch (err) { toast(err.message, 'err'); }
}

$('#btnConfig').onclick = () => configDialog();

// Rechnerliste neu laden und alles neu zeichnen.
async function reloadHosts() {
  try { S.hosts = (await api('hosts')).hosts; } catch { S.hosts = []; }
  S.panes.forEach((p) => { if (p.host && !hostById(p.host)) { p.host = null; p.persist(); } p.render(); });
  renderSidebar(); updateUI();
  pingHosts();
}

// ------------------------------------------------------------------ Anmeldung
function showLogin() {
  if ($('.login')) return;
  const d = document.createElement('div');
  d.className = 'login';
  d.innerHTML = `<form><h1>SSH File Copy</h1><div class="field"><label>${t('Passwort')}</label><input type="password" autofocus></div><div class="out"></div><button class="btn primary" style="width:100%;margin-top:8px">${t('Anmelden')}</button></form>`;
  document.body.appendChild(d);
  $('input', d).focus();
  $('form', d).onsubmit = async (e) => {
    e.preventDefault();
    try { await api('auth/login', { json: { password: $('input', d).value } }); d.remove(); init(); }
    catch (err) { $('.out', d).innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  };
}

// ------------------------------------------------------------------ Terminal (SSH-Shell im Browser)
// mode: 'dock' = links neben dem Explorer (Breite ziehbar, LS tmW = Anteil), 'max' = Terminal über die ganze Breite
const TERM = { sessions: [], active: null, size: LS.get('tmSize', 15), mode: LS.get('tmMode2', 'dock'), el: null };
const termFont = () => Math.max(6, Math.round(TERM.size * ZF()));   // eigene Größe × Seiten-Zoom
window.TERM_READY = true;

// Farbschemata für xterm.js – passend zum dunklen bzw. hellen Design
// Farben wie xfce4-terminal in der Grundeinstellung: Weiß auf Schwarz mit der klassischen
// 16-Farben-Palette (#000000;#aa0000;#00aa00;#aa5500;…). Hell = xfce-Schema „Black on White“.
const XFCE_PALETTE = {
  black: '#000000', red: '#aa0000', green: '#00aa00', yellow: '#aa5500', blue: '#0000aa', magenta: '#aa00aa', cyan: '#00aaaa', white: '#aaaaaa',
  brightBlack: '#555555', brightRed: '#ff5555', brightGreen: '#55ff55', brightYellow: '#ffff55', brightBlue: '#5555ff', brightMagenta: '#ff55ff', brightCyan: '#55ffff', brightWhite: '#ffffff',
};
const XTERM_DARK = {
  ...XFCE_PALETTE, background: '#000000', foreground: '#ffffff', cursor: '#ffffff', cursorAccent: '#000000',
  selectionBackground: '#ffffff', selectionForeground: '#000000',
};
const XTERM_LIGHT = {
  ...XFCE_PALETTE, background: '#ffffff', foreground: '#000000', cursor: '#000000', cursorAccent: '#ffffff',
  selectionBackground: '#000000', selectionForeground: '#ffffff',
};
// Eigene Farben (Knopf „Farben“ in der Terminal-Leiste), Schemata wie in WebTerm.
// LS tmColors = {preset, colors}; ohne Eintrag folgen die Farben dem Design (hell/dunkel).
const ANSI_KEYS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'];
const TERM_PRESETS = (() => {
  const VGA = '000000 aa0000 00aa00 aa5500 0000aa aa00aa 00aaaa aaaaaa 555555 ff5555 55ff55 ffff55 5555ff ff55ff 55ffff ffffff';
  const SOL = '073642 dc322f 859900 b58900 268bd2 d33682 2aa198 eee8d5 002b36 cb4b16 586e75 657b83 839496 6c71c4 93a1a1 fdf6e3';
  // Hintergrund, Text, Cursor, Text unter dem Cursor, Markierung, danach die 16 ANSI-Farben
  const mk = (main, ansi) => {
    const [background, foreground, cursor, cursorAccent, selectionBackground] = main.split(' ').map((c) => '#' + c);
    return { background, foreground, cursor, cursorAccent, selectionBackground, ...Object.fromEntries(ansi.split(' ').map((c, i) => [ANSI_KEYS[i], '#' + c])) };
  };
  return {
    'Neon Matrix': mk('0a0a0a 00ff41 ff0080 0a0a0a 00521a', '0a0a0a ff0080 00ff41 ffff00 0080ff ff0080 00ffff c0c0c0 404040 ff4080 40ff80 ffff80 4080ff ff40ff 40ffff ffffff'),
    'Standard (dunkel)': mk('1e1e1e d4d4d4 aeafad 1e1e1e 264f78', '000000 cd3131 0dbc79 e5e510 2472c8 bc3fbc 11a8cd e5e5e5 666666 f14c4c 23d18b f5f543 3b8eea d670d6 29b8db ffffff'),
    'Linux-Konsole': mk('000000 aaaaaa aaaaaa 000000 555555', VGA),
    'Solarized Dunkel': mk('002b36 839496 93a1a1 002b36 0e4a5a', SOL),
    'Solarized Hell': mk('fdf6e3 657b83 586e75 fdf6e3 e3dcc6', SOL),
    Dracula: mk('282a36 f8f8f2 f8f8f2 282a36 44475a', '21222c ff5555 50fa7b f1fa8c bd93f9 ff79c6 8be9fd f8f8f2 6272a4 ff6e6e 69ff94 ffffa5 d6acff ff92df a4ffff ffffff'),
    'Gruvbox Dunkel': mk('282828 ebdbb2 ebdbb2 282828 504945', '282828 cc241d 98971a d79921 458588 b16286 689d6a a89984 928374 fb4934 b8bb26 fabd2f 83a598 d3869b 8ec07c ebdbb2'),
    Nord: mk('2e3440 d8dee9 d8dee9 2e3440 434c5e', '3b4252 bf616a a3be8c ebcb8b 81a1c1 b48ead 88c0d0 e5e9f0 4c566a bf616a a3be8c ebcb8b 81a1c1 b48ead 8fbcbb eceff4'),
    Hell: mk('ffffff 383a42 526eff ffffff c9d0e0', '383a42 e45649 50a14f c18401 0184bc a626a4 0997b3 d0d0d0 4f525e e06c75 3f953a b08000 61afef c678dd 56b6c2 888888'),
    'Retro Grün': mk('050d06 33ff66 33ff66 050d06 1d4d2a', VGA),
    'Retro Bernstein': mk('120c02 ffb000 ffb000 120c02 4d3500', VGA),
  };
})();
const termDesignTheme = () => (themeResolved() === 'light' ? XTERM_LIGHT : XTERM_DARK);
function termTheme() { return LS.get('tmColors', null)?.colors || termDesignTheme(); }
// Farben auf alle offenen Terminals (auch Skript-Ausgaben im Editor) und den Rand darum anwenden.
function termApplyColors() {
  const th = termTheme();
  document.documentElement.style.setProperty('--tm-bgc', th.background);
  TERM.sessions.forEach((x) => { x.term.options.theme = th; });
  window.dispatchEvent(new Event('sfc-termcolors'));
}
termApplyColors();
// Fenster „Terminal-Farben“: Schema wählen oder jede Farbe einzeln ändern, wirkt sofort.
function termColorsWin() {
  const open = $('.fw-tmc');
  if (open) { winRaise(open); return; }
  const MAIN = [['background', t('Hintergrund')], ['foreground', t('Text')], ['cursor', 'Cursor'], ['cursorAccent', t('Text unter Cursor')], ['selectionBackground', t('Markierung')]];
  const NAMES = ['Schwarz', 'Rot', 'Grün', 'Gelb', 'Blau', 'Magenta', 'Cyan', 'Weiß'].map((x) => t(x));
  const inp = (k, title) => `<input type="color" data-k="${k}" title="${title}">`;
  const { el } = floatWin({
    title: t('Terminal-Farben'), icon: 'palette', cls: 'fw-tmc', w: 460,
    body: `<div class="fw-row"><label>${t('Farbschema')}</label><select class="tc-pre"><option value="">${t('Wie das Design (hell/dunkel)')}</option>${Object.keys(TERM_PRESETS).map((n) => `<option value="${n}">${t(n)}</option>`).join('')}<option value="*">${t('Benutzerdefiniert')}</option></select></div>
      <div class="tmc-main">${MAIN.map(([k, l]) => `<label>${inp(k, l)} ${l}</label>`).join('')}</div>
      <div class="tmc-h">${t('ANSI-Farben (normal / hell)')}</div>
      <div class="tmc-ansi">${NAMES.map((n) => `<span>${n}</span>`).join('')}${ANSI_KEYS.map((k, i) => inp(k, (i < 8 ? '' : t('Hell-')) + NAMES[i % 8])).join('')}</div>
      <div class="fw-foot"><span class="fw-msg">${t('Gilt für diesen Browser und wirkt sofort.')}</span><button class="btn tmc-reset">${t('Standard wiederherstellen')}</button></div>`,
  });
  const sel = $('.tc-pre', el);
  const sync = () => {
    const c = termTheme();
    sel.value = LS.get('tmColors', null)?.preset || '';
    el.querySelectorAll('[data-k]').forEach((x) => (x.value = c[x.dataset.k]));
  };
  const set = (v) => { LS.set('tmColors', v); termApplyColors(); sync(); };
  sel.onchange = () => {
    if (!sel.value) set(null);
    else set({ preset: sel.value, colors: { ...(TERM_PRESETS[sel.value] || termTheme()) } });
  };
  el.querySelectorAll('[data-k]').forEach((x) => (x.oninput = () => set({ preset: '*', colors: { ...termTheme(), [x.dataset.k]: x.value } })));
  $('.tmc-reset', el).onclick = () => set(null);
  sync();
}

// Text in die Zwischenablage (Fallback ohne HTTPS über execCommand).
function termCopy(text) {
  if (!text) return;
  DX.clipAdd(text);
  if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).catch(() => {}); return; }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch { /* */ }
  ta.remove();
}

// Terminal-Fenster (einmalig) aufbauen: Reiter, Schriftgröße, Kopieren/Einfügen, Andocken.
function termBuild() {
  if (TERM.el) return TERM.el;
  const bg = document.createElement('div');
  bg.className = 'tm-bg';
  bg.hidden = true;
  bg.innerHTML = `<div class="tm">
    <div class="tm-head">
      <div class="tm-tabs"></div>
      <button class="tm-add" title="${t('Neues Terminal')}">${svg('plus')}</button>
      <span class="tm-sp"></span>
      <div class="fsz tm-fsz" title="${t('Schriftgröße')}"><div class="fb"><button data-d="-1">−</button><b class="tm-szv">${TERM.size}</b><button data-d="1">+</button></div></div>
      <button class="tm-btn" data-a="colors" title="${t('Terminal-Farben')}">${svg('palette')}</button>
      <span class="tm-hsep"></span>
      <button class="tm-btn" data-a="copy" title="${t('Markierung kopieren (Strg+Umschalt+C)')}">${svg('copy')}</button>
      <button class="tm-btn" data-a="paste" title="${t('Einfügen (Strg+Umschalt+V)')}">${svg('paste')}</button>
      <span class="tm-hsep"></span>
      <button class="tm-btn" data-a="mode" title="${t('Datei-Explorer aus-/einblenden (Terminal über die ganze Breite)')}">${svg('dual')}</button>
      <span class="wbs"><button class="wb" data-a="hide" title="${t('Minimieren – Sitzungen laufen weiter (blauer Punkt beim Rechner holt sie zurück)')}">${svg('minimize')}</button><button class="wb" data-a="fs" data-fs>${svg('winmax')}</button></span>
    </div>
    <div class="tm-body" title=""></div>
  </div>`;
  $('#termRoot').appendChild(bg);
  TERM.el = bg;
  $('.tm-body', bg).title = t('Strg+C kopiert, wenn etwas markiert ist · Strg+V / Strg+Umschalt+V fügt ein · Rechtsklick = Einfügen');
  $('.tm-add', bg).onclick = (ev) => {
    const items = S.hosts.map((h) => ['term', h.name, () => termNew(h.id, AP().host === h.id ? AP().path : '')]);
    popMenu(ev, items);
  };
  bg.querySelectorAll('.tm-fsz button').forEach((b) => (b.onclick = () => {
    TERM.size = Math.max(9, Math.min(32, TERM.size + +b.dataset.d));
    LS.set('tmSize', TERM.size);
    $('.tm-szv', bg).textContent = TERM.size;
    TERM.sessions.forEach((s) => { s.term.options.fontSize = termFont(); });
    termFit();
  }));
  window.addEventListener('sfc-zoom', () => { TERM.sessions.forEach((s) => { s.term.options.fontSize = termFont(); }); termFit(); });
  bg.querySelector('[data-a=colors]').onclick = () => termColorsWin();
  bg.querySelector('[data-a=copy]').onclick = () => { const s = TERM.active; if (s) { termCopy(s.term.getSelection()); s.term.focus(); } };
  bg.querySelector('[data-a=paste]').onclick = async () => {
    const s = TERM.active;
    if (!s) return;
    try { s.term.paste(await clipRead()); }
    catch { toast(t('Bitte Strg+V im Terminal drücken (Browser erlaubt den Zugriff nur über die Tastatur)')); }
    s.term.focus();
  };
  bg.querySelector('[data-a=mode]').onclick = () => { TERM.mode = TERM.mode === 'max' ? 'dock' : 'max'; LS.set('tmMode2', TERM.mode); termLayout(); };
  bg.querySelector('[data-a=hide]').onclick = () => termShow(false);
  bg.querySelector('[data-a=fs]').onclick = () => { fsToggle(bg, null); if (TERM.active) TERM.active.term.focus(); };
  fsButtons();
  // Größe folgt dem Platz (Fenster, Trenner, Zoom)
  let fitT = 0;
  new ResizeObserver(() => { cancelAnimationFrame(fitT); fitT = requestAnimationFrame(termFit); }).observe($('.tm-body', bg));
  return bg;
}

// Links neben dem Explorer oder über die ganze Breite.
function termLayout() {
  const bg = TERM.el;
  if (!bg) return;
  document.body.classList.toggle('tm-on', !bg.hidden);
  document.body.classList.toggle('tm-max', TERM.mode === 'max');
  bg.querySelector('[data-a=mode]').classList.toggle('on', TERM.mode === 'max');
  const w = LS.get('tmW', 0.5);
  document.documentElement.style.setProperty('--tm-w', (Math.max(0.1, Math.min(0.9, w)) * 100).toFixed(2) + '%');
  setTimeout(termFit, 30);
}
// Trenner zwischen Terminal und Explorer: Breite ziehen (Anteil je Browser gemerkt), Doppelklick = Hälfte.
(() => {
  const sp = $('#tmSplit');
  sp.title = t('Breite ziehen · Doppelklick = Hälfte');
  sp.ondblclick = () => { LS.set('tmW', 0.5); termLayout(); };
  sp.onpointerdown = (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const row = $('#mainRow').getBoundingClientRect();
    sp.classList.add('drag'); document.body.classList.add('split-drag');
    const move = (e) => {
      const w = Math.max(0.12, Math.min(0.85, (e.clientX - row.left) / row.width));
      document.documentElement.style.setProperty('--tm-w', (w * 100).toFixed(2) + '%');
      LS.set('tmW', w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      sp.classList.remove('drag'); document.body.classList.remove('split-drag');
      termFit();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
})();
// Terminal-Fenster ein-/ausblenden (Sitzungen laufen weiter).
function termShow(on) {
  const bg = termBuild();
  if (S.desk) return;                     // Desktop: jedes Terminal hat sein eigenes Fenster
  if (!on && bg.classList.contains('fs-on')) fsToggle(bg, null, false);
  bg.hidden = !on;
  termLayout();
  if (on && TERM.active) setTimeout(() => TERM.active.term.focus(), 40);
  updateUI();
  renderSidebar();
}
// Ausgeblendetes Terminal eines Rechners (zuletzt benutzte Sitzung) – sonst null.
function termHiddenFor(hostId) {
  if (!TERM.el || !TERM.el.hidden) return null;
  const list = TERM.sessions.filter((s) => s.host === hostId);
  if (!list.length) return null;
  return list.reduce((a, b) => ((b.lastUse || 0) > (a.lastUse || 0) ? b : a));
}
// Terminalgröße an das Fenster anpassen.
function termFit() {
  const s = TERM.active;
  if (S.desk) { DT.fitTerms(); return; }
  if (!s || TERM.el.hidden) return;
  try { s.fit.fit(); } catch { /* */ }
}

// Letzte Zahl einer IPv4-Adresse (Markierung in der Pfadzeile).
function ipOctet(h) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(h || '').trim());
  return m ? m[4] : '';
}

// Reiter der Terminal-Sitzungen zeichnen.
function termRenderTabs() {
  if (S.desk) DT.termTitles();
  const box = $('.tm-tabs', TERM.el);
  box.innerHTML = '';
  for (const s of TERM.sessions) {
    const tab = document.createElement('div');
    tab.className = 'tm-tab' + (s === TERM.active ? ' on' : '') + (s.alive ? '' : ' dead');
    const ip = hostById(s.host)?.host || '';
    tab.innerHTML = `<i></i><span>${esc(s.title)}</span>${ip && ip !== s.title ? `<b class="ip">${esc(ip)}</b>` : ''}<button title="${t('Terminal schließen')}">×</button>`;
    tab.title = `${hostById(s.host)?.user || ''}@${hostById(s.host)?.host || ''} · ${s.term.cols}×${s.term.rows}${s.alive ? '' : t(' · getrennt – Enter verbindet neu')}`;
    tab.onclick = () => termActivate(s);
    $('button', tab).onclick = (ev) => { ev.stopPropagation(); termClose(s); };
    box.appendChild(tab);
  }
}

// Sitzung in den Vordergrund holen.
function termActivate(s) {
  TERM.active = s;
  s.lastUse = Date.now();
  if (S.desk) { termRenderTabs(); winRaise(s.win); return; }
  TERM.sessions.forEach((x) => (x.el.hidden = x !== s));
  termRenderTabs();
  setTimeout(() => { termFit(); s.term.focus(); }, 20);
}

// Sitzung schließen (ohne Rückfrage; laufende Programme werden beendet).
function termClose(s) {
  s.closing = true;
  try { s.ws && s.ws.close(); } catch { /* */ }
  s.term.dispose();
  s.el.remove();
  TERM.sessions = TERM.sessions.filter((x) => x !== s);
  if (S.desk) {
    if (TERM.active === s) TERM.active = TERM.sessions[TERM.sessions.length - 1] || null;
    s.win._close();
    return;
  }
  if (TERM.active === s) TERM.active = TERM.sessions[TERM.sessions.length - 1] || null;
  if (TERM.active) termActivate(TERM.active);
  else { termRenderTabs(); termShow(false); }
  renderSidebar();
}

// WebSocket zur Shell öffnen; Größe und Eingaben laufen als JSON, Ausgaben binär.
function termConnect(s) {
  const base = location.pathname.replace(/[^/]*$/, '');
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${base}api/term?` +
    qs({ host: s.host, path: s.path || '', ...(s.docker ? { docker: s.docker } : {}), cols: s.term.cols, rows: s.term.rows });
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  s.ws = ws;
  ws.onopen = () => {
    s.alive = true; termRenderTabs(); ws.send(JSON.stringify({ t: 'r', c: s.term.cols, r: s.term.rows }));
    // Text aus TextClipboard („Ins Terminal“) einfügen, sobald die Shell bereit ist
    if (s.pendingPaste) { const tx = s.pendingPaste; s.pendingPaste = null; setTimeout(() => { if (s.alive) { s.term.paste(tx); s.term.focus(); } }, 900); }
  };
  ws.onmessage = (ev) => s.term.write(typeof ev.data === 'string' ? ev.data : new Uint8Array(ev.data));
  ws.onclose = () => {
    if (s.closing) return;
    s.alive = false;
    s.term.write('\r\n\x1b[90m[' + t('getrennt – Enter drücken für neue Verbindung') + ']\x1b[0m\r\n');
    termRenderTabs();
  };
}

// Neue Terminal-Sitzung zu einem Rechner (optional in einem Ordner; docker = Kennung eines Containers dort).
function termNew(hostId, path, { docker, title } = {}) {
  const h = hostById(hostId);
  if (!h) { toast(t('Kein Rechner ausgewählt'), 'err'); return; }
  if (h.rc) { toast(t('rclone-Speicher haben kein Terminal'), 'err'); return; }
  termBuild();
  const el = document.createElement('div');
  el.className = 'tm-term';
  const win = S.desk ? DT.termWin() : null;
  (win ? $('.dt-tbody', win) : $('.tm-body', TERM.el)).appendChild(el);
  const term = new Terminal({
    fontSize: termFont(),
    fontFamily: '"DejaVu Sans Mono", "Cascadia Mono", Consolas, "Liberation Mono", monospace',
    cursorBlink: true,
    scrollback: 10000,
    allowProposedApi: true,
    macOptionIsMeta: true,
    rightClickSelectsWord: false,
    theme: termTheme(),
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  try { const u = new Unicode11Addon.Unicode11Addon(); term.loadAddon(u); term.unicode.activeVersion = '11'; } catch { /* */ }
  try { term.loadAddon(new WebLinksAddon.WebLinksAddon()); } catch { /* */ }
  term.open(el);
  const n = docker ? 0 : TERM.sessions.filter((x) => x.host === hostId && !x.docker).length;
  const s = { host: hostId, path, term, fit, el, docker, alive: false, title: title || h.name + (n ? ` (${n + 1})` : '') };
  TERM.sessions.push(s);
  if (win) DT.termLink(s, win);

  term.attachCustomKeyEventHandler((ev) => {
    if (ev.type !== 'keydown') return true;
    const k = ev.key.toLowerCase();
    if (ev.ctrlKey && ev.shiftKey && k === 'c') { termCopy(term.getSelection()); ev.preventDefault(); return false; }
    if (ev.ctrlKey && !ev.shiftKey && k === 'c' && term.hasSelection()) { termCopy(term.getSelection()); term.clearSelection(); ev.preventDefault(); return false; }
    if (ev.ctrlKey && k === 'v') return false;   // Browser löst „paste“ aus → xterm fügt ein
    if (!s.alive && ev.key === 'Enter') { term.write('\r\n'); termConnect(s); return false; }
    return true;
  });
  term.onData((d) => { if (s.alive && s.ws.readyState === 1) s.ws.send(JSON.stringify({ t: 'i', d })); });
  term.onBinary((d) => { if (s.alive && s.ws.readyState === 1) s.ws.send(Uint8Array.from(d, (c) => c.charCodeAt(0))); });
  term.onResize(({ cols, rows }) => { if (s.alive && s.ws.readyState === 1) s.ws.send(JSON.stringify({ t: 'r', c: cols, r: rows })); termRenderTabs(); });
  el.addEventListener('contextmenu', async (ev) => {
    ev.preventDefault();
    if (term.hasSelection()) { termCopy(term.getSelection()); term.clearSelection(); toast(t('Kopiert')); return; }
    try { term.paste(await clipRead()); } catch { toast(t('Einfügen mit Strg+V')); }
  });

  termShow(true);
  termActivate(s);
  try { fit.fit(); } catch { /* */ }
  termConnect(s);
}

// Knopf „Terminal“: ein-/ausblenden oder erste Sitzung öffnen.
function termOpen() {
  const p = AP();
  if (S.desk) { DT.newTerm(); return; }
  if (TERM.el && !TERM.el.hidden && TERM.sessions.length) { termShow(false); return; }
  if (TERM.sessions.length) { termShow(true); return; }
  if (p && p.host && !isRc(p.host)) termNew(p.host, p.path);
  else if (S.hosts.length) termNew(S.hosts[0].id, '');
}

// ------------------------------------------------------------------ Kleine schwebende Fenster
// Text-Zwischenablage, Taschenrechner und TransCode öffnen kleine, verschiebbare Fenster über der
// Oberfläche (nicht modal – man kann daneben weiterarbeiten, mehrere gleichzeitig offen haben).
// #floatRoot liegt mit eigener Stapelebene über Editor/Notizen/Terminal, aber unter Dialogen.
// ------------------------------------------------------------------ Explorer maximieren
// Blendet alles außer dem Datei-Explorer aus (Seitenleiste, Leisten, Werkzeugleiste, Terminal, Statusleiste).
function exMax(on = !document.body.classList.contains('ex-max')) {
  document.body.classList.toggle('ex-max', on);
  document.querySelectorAll('.pane .b-max').forEach((b) => {
    b.innerHTML = svg(on ? 'winrest' : 'winmax');
    b.title = on ? t('Normale Ansicht') : t('Nur den Datei-Explorer zeigen (maximieren)');
  });
  termFit();
}

// ------------------------------------------------------------------ Belegung (wie Baobab)
// Ringdiagramm der Ordnergrößen unter dem aktuellen Ordner (du auf dem Rechner, 3 Ebenen tief).
// Klick auf einen Ring bzw. Listeneintrag geht hinein, Mitte/„↑“ wieder hinauf; Doppelklick öffnet im Explorer.
const DU_DEPTH = 3;
function duWin(p = AP()) {
  if (!p || !p.host) { toast(t('Kein Rechner ausgewählt'), 'err'); return; }
  if (isRc(p.host)) { toast(t('Für rclone-Speicher nicht verfügbar'), 'err'); return; }
  const host = p.host, hname = hostById(host)?.name || host;
  const w = floatWin({
    title: t('Belegung') + ' – ' + hname, icon: 'pie', cls: 'fw-du', w: 980,
    body: `<div class="du-top"><button class="fw-ib" data-a="up" title="${t('Übergeordneter Ordner')}">${svg('up')}</button>
        <div class="du-path"></div><span class="du-sum"></span>
        <button class="fw-ib" data-a="reload" title="${t('Neu ermitteln')}">${svg('refresh')}</button></div>
      <div class="du-fs"></div>
      <div class="du-main"><div class="du-list"></div><div class="du-chart"><svg viewBox="-210 -210 420 420"></svg><div class="du-tip" hidden></div></div></div>
      <div class="fw-msg du-msg"></div>`,
  });
  w.el._du = { host, path: p.path };
  const el = w.el, list = $('.du-list', el), chart = $('.du-chart svg', el), tip = $('.du-tip', el), msg = $('.du-msg', el);
  let tree = null;     // {name, path, size, kids[], depthLeft}
  let view = null;     // angezeigter Knoten
  let req = 0;

  // du-Liste (Größen in KiB, Pfade relativ) → Baum
  const build = (base, items, depth) => {
    const nodes = new Map();
    const node = (rel) => {
      if (nodes.has(rel)) return nodes.get(rel);
      const n = { name: rel === '' ? basename(base) : rel.split('/').pop(), path: rel === '' ? base : join(base, rel), size: 0, kids: [], rel, deep: rel === '' ? 0 : rel.split('/').length };
      nodes.set(rel, n);
      if (rel !== '') { const par = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''; node(par).kids.push(n); }
      return n;
    };
    items.forEach(([kb, rel]) => { node(rel === '.' ? '' : rel).size = kb * 1024; });
    const fin = (n) => {
      n.kids.forEach(fin);
      n.kids.sort((a, b) => b.size - a.size);
      const sub = n.kids.reduce((a, k) => a + k.size, 0);
      n.full = n.deep < depth;          // Kinder vollständig bekannt?
      if (n.full && n.size - sub > 0) n.own = n.size - sub;   // Dateien direkt in diesem Ordner
    };
    const root = node('');
    const link = (n) => n.kids.forEach((k) => { k.parent = n; link(k); });
    link(root); fin(root);
    root.full = true;
    return root;
  };
  const pct = (a, b) => (b ? (a * 100 / b) : 0);
  // Gesamtgröße des Dateisystems (df), wie „Belegung“ in der Systeminfo, dazu der Anteil dieses Ordners
  let disk = null;
  const drawFs = () => {
    if (!disk || !disk.total) { $('.du-fs', el).innerHTML = ''; return; }
    const u = Math.round(pct(disk.used, disk.total));
    $('.du-fs', el).innerHTML = `<span>${t('Dateisystem')} <b>${esc(disk.mount)}</b></span>
      <span>${t('Gesamtgröße')}: <b>${fmtSize(disk.total)}</b></span>
      <span><i class="si-bar"><i class="${u >= 90 ? 'hi' : u >= 75 ? 'mid' : ''}" style="width:${Math.min(100, u)}%"></i></i> ${u} % · ${fmtSize(disk.used)} / ${fmtSize(disk.total)}</span>
      <span>${t('Frei')}: <b>${fmtSize(disk.free)}</b></span>
      ${view ? `<span>${t('Dieser Ordner')}: <b>${fmtSize(view.size)}</b> (${fmtP(pct(view.size, disk.total))})</span>` : ''}`;
  };
  const fmtP = (v) => v.toLocaleString(LOC, { maximumFractionDigits: v >= 10 ? 0 : 1 }) + ' %';
  const hue = (i) => [210, 140, 35, 0, 280, 180, 55, 320, 100, 250][i % 10];
  const arc = (r0, r1, a0, a1) => {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const p = (r, a) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
    const lg = a1 - a0 > Math.PI ? 1 : 0;
    return `M${p(r1, a0)}A${r1} ${r1} 0 ${lg} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 ${lg} 0 ${p(r0, a0)}Z`;
  };
  const draw = () => {
    const v = view;
    $('.du-path', el).textContent = v.path;
    $('.du-sum', el).textContent = fmtSize(v.size);
    $('[data-a=up]', el).disabled = !v.parent && v.path === '/';
    drawFs();
    // Liste: Unterordner mit Balken
    const rows = v.kids.map((k, i) => ({ k, i }));
    if (v.own) rows.push({ k: { name: t('(Dateien in diesem Ordner)'), size: v.own, files: true }, i: -1 });
    rows.sort((a, b) => b.k.size - a.k.size);
    list.innerHTML = rows.map(({ k, i }) => `<div class="du-row${k.files ? ' f' : ''}" data-i="${i}" title="${esc(k.path || '')}">
        <span class="du-sw" style="background:${k.files ? '#777' : `hsl(${hue(i)} 65% 55%)`}"></span>
        <span class="du-nm">${esc(k.name)}</span><span class="du-sz">${fmtSize(k.size)}</span>
        <span class="du-bar"><i style="width:${pct(k.size, v.size).toFixed(1)}%;background:${k.files ? '#777' : `hsl(${hue(i)} 65% 55%)`}"></i></span>
        <span class="du-pc">${fmtP(pct(k.size, v.size))}</span></div>`).join('') || `<div class="hint" style="padding:10px">${t('Keine Unterordner')}</div>`;
    list.querySelectorAll('.du-row').forEach((r) => {
      const k = v.kids[+r.dataset.i];
      if (!k) return;
      r.onclick = () => go(k);
      r.ondblclick = () => p.open(k.path);
    });
    // Ringe: bis zu 3 Ebenen unter dem angezeigten Ordner
    const RING = [62, 112, 158, 200];
    let out = `<circle r="${RING[0] - 4}" class="du-mid" data-mid="1"/><text class="du-c1" y="-4">${esc(fmtSize(v.size))}</text><text class="du-c2" y="16">${esc(v.name.length > 22 ? v.name.slice(0, 21) + '…' : v.name)}</text>`;
    const segs = [];
    const ring = (n, lvl, a0, a1, h) => {
      if (lvl >= 3 || !n.size) return;
      let a = a0;
      n.kids.forEach((k, i) => {
        const da = (a1 - a0) * k.size / n.size;
        if (da < 0.004) { a += da; return; }
        const hh = lvl === 0 ? hue(i) : h;
        segs.push({ k, d: arc(RING[lvl], RING[lvl + 1] - 2, a + 0.002, a + da - 0.002), fill: `hsl(${hh} ${65 - lvl * 8}% ${55 + lvl * 8}%)` });
        ring(k, lvl + 1, a, a + da, hh);
        a += da;
      });
    };
    ring(v, 0, 0, Math.PI * 2, 0);
    out += segs.map((s, i) => `<path d="${s.d}" fill="${s.fill}" data-s="${i}"/>`).join('');
    chart.innerHTML = out;
    chart.querySelectorAll('path').forEach((pth) => {
      const sg = segs[+pth.dataset.s];
      pth.onmousemove = (ev) => {
        const r = $('.du-chart', el).getBoundingClientRect();
        tip.hidden = false;
        tip.innerHTML = `<b>${esc(sg.k.name)}</b><br>${fmtSize(sg.k.size)} · ${fmtP(pct(sg.k.size, v.size))}<br><small>${esc(sg.k.path)}</small>`;
        tip.style.left = Math.min(ev.clientX - r.left + 14, r.width - tip.offsetWidth - 4) + 'px';
        tip.style.top = (ev.clientY - r.top + 14) + 'px';
      };
      pth.onmouseleave = () => { tip.hidden = true; };
      pth.onclick = () => go(sg.k);
      pth.ondblclick = () => p.open(sg.k.path);
    });
    $('.du-mid', chart).onclick = () => up();
  };
  const go = (n) => {
    tip.hidden = true;
    if (!n.full) return load(n.path);    // unterhalb der ermittelten Tiefe → für diesen Ordner neu ermitteln
    view = n; draw();
  };
  const up = () => {
    if (view.parent) { view = view.parent; draw(); return; }
    if (view.path !== '/') load(dirname(view.path));
  };
  const load = async (path) => {
    const my = ++req;
    msg.className = 'fw-msg du-msg';
    msg.innerHTML = `<span class="spin-dot"></span> ${t('Ermittle Ordnergrößen in {p} …', { p: esc(path) })}`;
    el.classList.add('busy');
    api('df?' + qs({ host, path })).then((d) => { if (my === req) { disk = d; drawFs(); } }).catch(() => { if (my === req) { disk = null; drawFs(); } });
    try {
      const d = await api('du?' + qs({ host, path, depth: DU_DEPTH }));
      if (my !== req) return;
      tree = build(d.path, d.items, d.depth);
      tree.depth = d.depth;
      view = tree;
      msg.textContent = t('{n} Ordner ausgewertet', { n: d.items.length.toLocaleString(LOC) });
      draw();
    } catch (err) {
      if (my !== req) return;
      msg.className = 'fw-msg du-msg err'; msg.textContent = err.message;
    } finally { if (my === req) el.classList.remove('busy'); }
  };
  $('[data-a=up]', el).onclick = up;
  $('[data-a=reload]', el).onclick = () => load(view ? view.path : p.path);
  load(p.path || '~');
}

const FW = { n: 0, z: 1 };
function floatRoot() {
  let root = $('#floatRoot');
  if (!root) { root = document.createElement('div'); root.id = 'floatRoot'; document.body.appendChild(root); }
  return root;
}
// Fenster an der Kopfleiste verschieben; skip = Selektor für Bedienelemente darin, ok() = gerade erlaubt?, done() = losgelassen.
function dragWin(el, head, skip, ok, done) {
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest(skip) || (ok && !ok())) return;
    e.preventDefault();
    if (el.tabIndex === -1 && el.hasAttribute('tabindex') && !el.contains(document.activeElement)) el.focus();
    const sx = e.clientX - el.offsetLeft, sy = e.clientY - el.offsetTop;
    document.body.classList.add('win-drag');     // Vorschau-Rahmen (iframe) soll die Maus nicht schlucken
    const mv = (ev) => {
      if (S.desk) DT.dragMove(el, ev);
      el.style.left = Math.max(-el.offsetWidth + 60, Math.min(innerWidth - 60, ev.clientX - sx)) + 'px';
      el.style.top = Math.max(0, Math.min(innerHeight - (S.desk ? DT.panelH() : 0) - 30, ev.clientY - sy)) + 'px';
    };
    const up = (ev) => {
      document.body.classList.remove('win-drag');
      if (S.desk) DT.dragEnd(el, ev);
      ['pointerup', 'pointercancel'].forEach((n) => removeEventListener(n, up));
      removeEventListener('pointermove', mv);
      if (done) done();
    };
    addEventListener('pointermove', mv);
    ['pointerup', 'pointercancel'].forEach((n) => addEventListener(n, up));
  });
}
// head = zusätzliche Bedienelemente in der Kopfleiste; esc: false = Esc schließt nicht.
function floatWin({ title, icon, body, cls = '', w = 420, onClose, head = '', esc: escClose = true }) {
  const root = floatRoot();
  const el = document.createElement('div');
  el.className = 'fw ' + cls;
  el.style.width = `calc(${w} * var(--u))`;
  el._icon = icon;
  el.innerHTML = `<div class="fw-head">${icon ? svg(icon) : ''}<span class="fw-title">${esc(title)}</span>${head}${winBtns()}</div><div class="fw-body">${body}</div>`;
  root.appendChild(el);
  const off = (FW.n++ % 8) * 28;
  const r0 = el.getBoundingClientRect();
  el.style.left = Math.max(4, Math.min(innerWidth - r0.width - 8, innerWidth / 2 - r0.width / 2 + off)) + 'px';
  el.style.top = Math.max(4, Math.min(innerHeight - r0.height - 8, innerHeight / 2 - r0.height / 2 - 60 + off)) + 'px';
  areaFront(el);
  el.tabIndex = -1;         // Klick ins Fenster gibt ihm den Tastaturfokus (Esc, Alt+M)
  el.addEventListener('pointerdown', () => areaFront(el), true);
  dragWin(el, $('.fw-head', el), 'button, select, input', () => !el.classList.contains('fs-on'));
  let closing = false;
  const close = async (how = 'x') => {
    if (closing) return;
    closing = true;
    try { if (onClose && (await onClose(el, how)) === false) { closing = false; return; } } catch (e) { closing = false; toast(e.message, 'err'); return; }
    if (el.classList.contains('fs-on')) fsToggle(el, null, false);
    miniDrop(el);
    el.remove();
  };
  $('.wb[data-a=close]', el).onclick = () => close('x');
  $('.wb[data-a=fs]', el).onclick = () => fsToggle(el, null);
  $('.wb[data-a=min]', el).onclick = () => miniAdd(el, $('.fw-title', el).textContent, icon || 'winmax', '', () => el.focus());
  if (escClose) el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close('x'); } });
  el._close = close;
  return { el, close };
}

// Rechner der „aktuellen SSH-Verbindung“: sichtbares Terminal, sonst das aktive Datei-Fenster.
function currentSshHost() {
  if (S.desk) return DT.host();
  if (TERM.active && TERM.el && !TERM.el.hidden && hostById(TERM.active.host)) return TERM.active.host;
  const p = AP();
  return p && p.host && !isRc(p.host) ? p.host : (S.hosts[0] && S.hosts[0].id) || '';
}

// ---- Text-Zwischenablage: Text tippen/einfügen. Beim Schließen wird er zur Zwischenablage des
// Linux-Desktops auf dem Rechner (X11/Wayland, dort mit Strg+V einfügbar) und des Browsers.
// „Ins Terminal“ fügt ihn direkt in die SSH-Sitzung des Rechners ein – dafür braucht es keinen Desktop.
// TCLIP merkt sich den Text zusätzlich für den Einfügen-Knopf/Rechtsklick im Terminal (über http
// darf der Browser die System-Zwischenablage dort nicht lesen).
const TCLIP = { text: '' };
async function clipRead() {
  try { return await navigator.clipboard.readText(); } catch (e) { if (TCLIP.text) return TCLIP.text; throw e; }
}
// Text in ein Terminal des Rechners einfügen (wie getippt, ohne Enter); gibt es keins, wird eins geöffnet.
function termPasteTo(hid, text) {
  const s = TERM.active && TERM.active.host === hid && TERM.active.alive ? TERM.active : TERM.sessions.find((x) => x.host === hid && x.alive);
  if (s) { termShow(true); termActivate(s); s.term.paste(text); setTimeout(() => s.term.focus(), 30); return; }
  termNew(hid, '');
  const n = TERM.sessions[TERM.sessions.length - 1];
  if (n && n.host === hid) n.pendingPaste = text;
}
function clipWin() {
  const cur = currentSshHost();
  const opts = S.hosts.map((h) => `<option value="${h.id}" ${h.id === cur ? 'selected' : ''}>${esc(h.name)}  (${esc(h.user)}@${esc(h.host)})</option>`).join('');
  const { el, close } = floatWin({
    title: 'TextClipboard', icon: 'clipboard', cls: 'fw-clip', w: 470,
    body: `<div class="fw-row"><label>${t('Rechner')}</label><select class="cb-host">${opts}</select></div>
      <textarea class="cb-text" spellcheck="false" placeholder="${t('Text hier eintippen oder einfügen (Strg+V) …')}"></textarea>
      <div class="fw-msg">${t('Schließen/„Übernehmen“: Zwischenablage des Desktops auf dem Rechner und des Browsers. „Ins Terminal“: Text in die SSH-Sitzung einfügen – auch ohne Desktop.')}</div>
      <div class="fw-foot"><button class="btn cb-drop">${t('Verwerfen')}</button><span class="fw-sp"></span>
        <button class="btn cb-term" title="${t('Text ins SSH-Terminal dieses Rechners einfügen (ohne Enter); ist keins offen, wird eins geöffnet')}">${svg('term')} ${t('Ins Terminal')}</button>
        <button class="btn primary cb-ok">${t('Übernehmen')}</button></div>`,
    onClose: async (w, how) => {
      const text = $('.cb-text', w).value;
      if (how === 'drop' || !text) return true;
      termCopy(text); // Zwischenablage des Browsers (muss vor dem ersten await laufen)
      TCLIP.text = text;
      const hid = $('.cb-host', w).value;
      if (how === 'term') { termPasteTo(hid, text); return true; }
      const msg = $('.fw-msg', w);
      msg.className = 'fw-msg';
      msg.textContent = t('Setze Zwischenablage …');
      try {
        const r = await api('clipboard', { json: { host: hid, text } });
        toast(t('Zwischenablage auf {h} gesetzt ({d})', { h: hostById(hid)?.name || hid, d: r.displays.join(', ') }), 'ok');
      } catch (e) {
        // Kein Desktop o. Ä.: Text steht trotzdem für Terminal (Strg+V / Einfügen) und Browser bereit
        toast(e.message + ' – ' + t('Text liegt für Terminal und Browser bereit (Strg+V).'), [404, 424, 400].includes(e.status) ? '' : 'err');
      }
      return true;
    },
  });
  $('.cb-ok', el).onclick = () => close('ok');
  $('.cb-term', el).onclick = () => close('term');
  $('.cb-drop', el).onclick = () => close('drop');
  $('.cb-text', el).addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); close(e.shiftKey ? 'term' : 'ok'); } });
  $('.cb-text', el).focus();
}

// ---- Taschenrechner: DEC/HEX/BIN/OCT, ASC/CHR, sin/cos/tan, log/ln, √, %, Grad (DEG/RAD, °′″).
// Ganzzahlen rechnen exakt mit BigInt (beliebig groß); Kommazahlen (nur DEC, Punkt als Komma),
// Funktionen und Brüche ergeben Gleitkommazahlen. 0x…, 0b…, 0o…, 0d… und 'A' gehen immer.
// Mehrere Werte mit Komma trennen (z. B. Ergebnis von ASC) – die Anzeige zeigt dann Listen.
// Prozent wie beim Tischrechner: 200 + 10% = 220, 200 * 10% = 20. Grad: 12°30'15" = 12,504…°
const CALC_BASES = { 10: 'DEC', 16: 'HEX', 2: 'BIN', 8: 'OCT' };
const CALC_FN = /^(asin|acos|atan|sin|cos|tan|log|ln|sqrt|√|pi|π)/i;
function calcEval(src, base, deg) {
  const s = src.replace(/\s+/g, ' ');
  let i = 0, pctFlag = false, termPct = false;
  const DIG = { 2: /[01_]/i, 8: /[0-7_]/i, 10: /[0-9_]/, 16: /[0-9a-f_]/i };
  const isB = (v) => typeof v === 'bigint';
  const N = (v) => (isB(v) ? Number(v) : v);
  const B = (v) => { if (isB(v)) return v; if (Number.isInteger(v)) return BigInt(v); throw new Error(t('Nur mit ganzen Zahlen möglich')); };
  const div0 = () => new Error(t('Division durch 0'));
  const ar = (a, b, op) => {
    if (isB(a) && isB(b)) {
      if (op === '+') return a + b;
      if (op === '-') return a - b;
      if (op === '*') return a * b;
      if (op === '/') { if (b === 0n) throw div0(); return base === 10 && a % b !== 0n ? Number(a) / Number(b) : a / b; }
      if (op === 'mod') { if (b === 0n) throw div0(); return a % b; }
      if (op === '**') {
        if (b < 0n) { if (base === 10) return Number(a) ** Number(b); throw new Error(t('Negativer Exponent')); }
        if (b > 100000n) throw new Error(t('Exponent zu groß'));
        return a ** b;
      }
    }
    const x = N(a), y = N(b);
    if (op === '+') return x + y;
    if (op === '-') return x - y;
    if (op === '*') return x * y;
    if (op === '/') { if (y === 0) throw div0(); return x / y; }
    if (op === 'mod') { if (y === 0) throw div0(); return x % y; }
    return x ** y;
  };
  const fn = (name, x) => {
    x = N(x);
    const r = deg ? Math.PI / 180 : 1;
    let v;
    switch (name) {
      case 'sin': v = Math.sin(x * r); break;
      case 'cos': v = Math.cos(x * r); break;
      case 'tan':
        if (Math.abs(Math.cos(x * r)) < 1e-15) throw new Error(t('tan ist hier nicht definiert'));
        v = Math.tan(x * r); break;
      case 'asin': v = Math.asin(x) / r; break;
      case 'acos': v = Math.acos(x) / r; break;
      case 'atan': v = Math.atan(x) / r; break;
      case 'log': v = Math.log10(x); break;
      case 'ln': v = Math.log(x); break;
      default: v = Math.sqrt(x);
    }
    if (!Number.isFinite(v)) throw new Error(t('Ungültiger Wert für {f}', { f: name }));
    return Math.abs(v) < 1e-14 ? 0 : v;
  };
  const sp = () => { while (s[i] === ' ') i++; };
  const peek = (...ops) => { sp(); for (const o of ops) if (s.slice(i, i + o.length).toLowerCase() === o) return o; return null; };
  // Dezimalzahl (mit Punkt) ab Stelle i; null, wenn keine da ist
  const decimal = () => {
    const m = /^(\d[\d_]*)?(\.\d*)?/.exec(s.slice(i));
    if (!m || !m[0] || m[0] === '.') return null;
    i += m[0].length;
    return m[2] && m[2].length > 1 ? Number(m[0].replace(/_/g, '')) : m[2] ? Number(m[1].replace(/_/g, '')) : BigInt(m[1].replace(/_/g, ''));
  };
  const num = () => {
    sp();
    const w = CALC_FN.exec(s.slice(i));
    if (w) {
      const name = w[1].toLowerCase();
      i += w[1].length;
      if (name === 'pi' || name === 'π') return Math.PI;
      return fn(name === '√' ? 'sqrt' : name, postfix());
    }
    if (s[i] === "'") { // Zeichen-Literal
      const cp = s.codePointAt(i + 1);
      if (cp === undefined) throw new Error(t('Zeichen fehlt'));
      i += 1 + String.fromCodePoint(cp).length;
      if (s[i] === "'") i++;
      return BigInt(cp);
    }
    let b = base;
    const pre = s.slice(i, i + 2).toLowerCase();
    if (pre === '0x') { b = 16; i += 2; } else if (pre === '0o') { b = 8; i += 2; } else if (base !== 16 && pre === '0b') { b = 2; i += 2; } else if (base !== 16 && pre === '0d') { b = 10; i += 2; }
    if (b === 10) {
      const v = decimal();
      if (v === null) throw new Error(t('Zahl erwartet bei Stelle {n}', { n: i + 1 }));
      if (s[i] !== '°') return v;
      // Grad°Minuten'Sekunden" → Dezimalgrad
      i++;
      let d = N(v);
      const part = (marks, div) => {
        sp();
        const k = i, m = decimal();
        if (m === null) return;
        sp();
        if (marks.includes(s[i])) { i++; d += N(m) / div; } else i = k;
      };
      part("'′", 60);
      part('"″', 3600);
      return d;
    }
    let j = i;
    while (j < s.length && DIG[b].test(s[j])) j++;
    const d = s.slice(i, j).replace(/_/g, '');
    if (!d) throw new Error(t('Zahl erwartet bei Stelle {n}', { n: i + 1 }));
    if (s[j] === '.') throw new Error(t('Kommazahlen nur im DEC-Modus'));
    i = j;
    return BigInt({ 2: '0b', 8: '0o', 16: '0x' }[b] + d);
  };
  const atom = () => {
    if (peek('(')) { i++; const v = or(); if (!peek(')')) throw new Error(t('„)“ fehlt')); i++; return v; }
    return num();
  };
  const postfix = () => {
    let v = atom();
    pctFlag = false;
    while (peek('%')) { i++; v = ar(v, 100n, '/'); pctFlag = true; }
    return v;
  };
  const power = () => {
    const a = postfix();
    if (peek('**')) { i += 2; return ar(a, unary(), '**'); }
    return a;
  };
  const unary = () => {
    const o = peek('-', '+', '~');
    if (o) { i++; const v = unary(); return o === '-' ? (isB(v) ? -v : -v) : o === '~' ? ~B(v) : v; }
    return power();
  };
  const mul = () => {
    let v = unary(), single = pctFlag, o;
    while ((o = peek('*', '/', 'mod')) && !s.startsWith('**', i)) {
      i += o.length;
      v = ar(v, unary(), o);
      single = false;
    }
    termPct = single;
    return v;
  };
  const add = () => {
    let v = mul(), o;
    while ((o = peek('+', '-'))) {
      i++;
      let r = mul();
      if (termPct) r = ar(v, r, '*'); // 200 + 10% = 200 + 200·10/100
      v = ar(v, r, o);
    }
    return v;
  };
  const shift = () => { let v = add(), o; while ((o = peek('<<', '>>'))) { i += 2; const r = B(add()); v = o === '<<' ? B(v) << r : B(v) >> r; } return v; };
  const and = () => { let v = shift(); while (peek('&')) { i++; v = B(v) & B(shift()); } return v; };
  const xor = () => { let v = and(); while (peek('^')) { i++; v = B(v) ^ B(and()); } return v; };
  const or = () => { let v = xor(); while (peek('|')) { i++; v = B(v) | B(xor()); } return v; };
  // Endergebnis: Rundungsrauschen weg (0.1 + 0.2 = 0.3), ganze Gleitkommazahlen wieder als BigInt
  const fin = (v) => {
    if (isB(v)) return v;
    if (!Number.isFinite(v)) throw new Error(t('Ergebnis ist ungültig oder zu groß'));
    v = Number(v.toPrecision(15));
    return Number.isInteger(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER ? BigInt(v) : v;
  };
  const list = [];
  for (;;) {
    list.push(fin(or()));
    sp();
    if (s[i] === ',') { i++; continue; }
    if (i < s.length) throw new Error(t('Unerwartetes Zeichen „{c}“ bei Stelle {n}', { c: s[i], n: i + 1 }));
    return list;
  }
}
const calcGroup = (d, n, sep) => d.replace(new RegExp(`\\B(?=(.{${n}})+$)`, 'g'), sep);
// Wert für die Anzeige (gruppiert); Gleitkommazahlen nur in DEC
function calcFmt(v, b) {
  if (typeof v !== 'bigint') {
    if (b !== 10) return Number.isInteger(v) ? calcFmt(BigInt(v), b) : '–';
    const [m, e] = String(v).split('e');
    const [ip, fp] = m.split('.');
    return calcGroup(ip.replace('-', ''), 3, ' ').replace(/^/, ip.startsWith('-') ? '-' : '') + (fp ? '.' + fp : '') + (e ? ' × 10^' + e.replace('+', '') : '');
  }
  const neg = v < 0n, a = neg ? -v : v;
  let d = a.toString(b).toUpperCase();
  if (b === 2) d = calcGroup(d.padStart(Math.ceil(d.length / 4) * 4, '0'), 4, ' ');
  if (b === 16 && d.length > 4) d = calcGroup(d.padStart(Math.ceil(d.length / 2) * 2, '0'), 2, ' ');
  if (b === 10) d = calcGroup(d, 3, ' ');
  return (neg ? '-' : '') + d;
}
// Wert zum Weiterrechnen/Kopieren (ohne Gruppierung)
function calcRaw(v, b) {
  if (typeof v !== 'bigint') return b === 10 ? String(v) : Number.isInteger(v) ? calcRaw(BigInt(v), b) : '';
  return (v < 0n ? '-' : '') + (v < 0n ? -v : v).toString(b).toUpperCase();
}
// Dezimalgrad → Grad° Minuten′ Sekunden″
function calcDms(v) {
  const x = Number(v), a = Math.abs(x);
  if (a >= 1e9) return '–';
  let d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60 * 1000) / 1000;
  if (s >= 60) { s -= 60; m++; }
  if (m >= 60) { m -= 60; d++; }
  return `${x < 0 ? '-' : ''}${d}° ${m}′ ${String(s).replace('.', ',')}″`;
}
const CALC_CTRL = ['NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL', 'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI', 'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB', 'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US'];
function calcChr(v) {
  if (typeof v !== 'bigint' || v < 0n || v > 0x10FFFFn) return '–';
  const n = Number(v);
  if (n < 32) return `‹${CALC_CTRL[n]}›`;
  if (n === 127) return '‹DEL›';
  if (n === 32) return '‹SP›';
  return String.fromCodePoint(n);
}
function calcWin() {
  let base = LS.get('calcBase', 10), deg = LS.get('calcDeg', true);
  const K = [
    ['sin', 'cos', 'tan', 'log', 'ln', '√'],
    ['π', '°', 'x²', '%', '.', 'ANG'],
    ['A', 'B', 'C', 'D', 'E', 'F'],
    ['7', '8', '9', '/', 'AND', '<<'],
    ['4', '5', '6', '*', 'OR', '>>'],
    ['1', '2', '3', '-', 'XOR', 'NOT'],
    ['0', '(', ')', '+', 'MOD', 'xʸ'],
    ['AC', '⌫', ',', 'ASC', 'CHR', '='],
  ];
  const TIP = {
    sin: t('Sinus'), cos: t('Kosinus'), tan: t('Tangens'), log: t('Logarithmus zur Basis 10'), ln: t('Natürlicher Logarithmus'), '√': t('Quadratwurzel'),
    'π': 'Pi = 3,14159…', '°': t('Grad-Eingabe: 12°30\'15" = Dezimalgrad'), 'x²': t('Quadrat'), '%': t('Prozent: 200 + 10% = 220, 200 * 10% = 20'), '.': t('Dezimalpunkt (nur DEC)'),
    ANG: t('Winkel in Grad (DEG) oder Bogenmaß (RAD) für sin/cos/tan'),
    AND: 'AND', OR: 'OR', XOR: 'XOR', NOT: 'NOT', MOD: t('Rest der Division'), '<<': t('Schieben links'), '>>': t('Schieben rechts'), 'xʸ': t('Potenz'),
    AC: t('Alles löschen'), '⌫': t('Zeichen löschen'), ',': t('Trennt mehrere Werte'), ASC: t('ASC: Zeichen aus „Text“ → Zahlencodes'), CHR: t('CHR: Zahlencodes → Zeichen in „Text“'), '=': t('Ergebnis übernehmen (Enter)'),
  };
  const INS = { sin: 'sin(', cos: 'cos(', tan: 'tan(', log: 'log(', ln: 'ln(', '√': '√(', 'x²': '**2', AND: ' & ', OR: ' | ', XOR: ' ^ ', NOT: '~', MOD: ' mod ', 'xʸ': ' ** ', '<<': ' << ', '>>': ' >> ', '/': ' / ', '*': ' * ', '-': ' - ', '+': ' + ', ',': ', ' };
  const cls = (k) => (/^[0-9A-F]$/.test(k) ? ' dig' : '') + (k === '=' ? ' eq' : '') + (['ASC', 'CHR'].includes(k) ? ' ac' : '') + (K[0].includes(k) || ['π', '°', 'x²', '%', 'ANG'].includes(k) ? ' sci' : '');
  const keys = K.flat().map((k) => `<button class="cx-k${cls(k)}" data-k="${esc(k)}" title="${esc(TIP[k] || '')}">${esc(k)}</button>`).join('');
  const outs = [16, 10, 8, 2].map((b) => `<div class="cx-o" data-b="${b}" title="${t('Klick = kopieren')}"><span>${CALC_BASES[b]}</span><b></b></div>`).join('') +
    `<div class="cx-o" data-b="chr" title="${t('Klick = kopieren')}"><span>CHR</span><b></b></div>` +
    `<div class="cx-o" data-b="dms" title="${t('Dezimalgrad als Grad° Minuten′ Sekunden″ – Klick = kopieren')}"><span>°′″</span><b></b></div>`;
  const { el } = floatWin({
    title: t('Taschenrechner'), icon: 'calc', cls: 'fw-calc', w: 400,
    body: `<div class="cx-modes">${[10, 16, 2, 8].map((b) => `<button data-b="${b}">${CALC_BASES[b]}</button>`).join('')}</div>
      <input class="cx-in" spellcheck="false" autocomplete="off" placeholder="${t('z. B. 0xFF + 12 * 3  ·  sin(30)')}">
      <div class="cx-err"></div>
      <div class="cx-out">${outs}</div>
      <div class="cx-keys">${keys}</div>
      <div class="fw-row"><label>Text</label><input class="cx-txt" spellcheck="false" placeholder="${t('Zeichen für ASC / Ergebnis von CHR')}"></div>`,
  });
  const inp = $('.cx-in', el), txt = $('.cx-txt', el), err = $('.cx-err', el), angKey = $('.cx-k[data-k="ANG"]', el);
  let vals = null;
  const calc = () => {
    err.textContent = '';
    vals = null;
    if (inp.value.trim()) { try { vals = calcEval(inp.value, base, deg); } catch (e) { err.textContent = e.message; } }
    el.querySelectorAll('.cx-o').forEach((o) => {
      const b = o.dataset.b;
      o.hidden = b === 'dms' && base !== 10;
      let show = '', raw = '';
      if (vals) {
        if (b === 'chr') { show = vals.map(calcChr).join(''); raw = vals.map((v) => (typeof v === 'bigint' && v >= 0n && v <= 0x10FFFFn ? String.fromCodePoint(Number(v)) : '')).join(''); }
        else if (b === 'dms') show = raw = vals.map(calcDms).join(', ');
        else { show = vals.map((v) => calcFmt(v, +b)).join(', '); raw = vals.map((v) => calcRaw(v, +b)).join(', '); }
      }
      $('b', o).textContent = show;
      o.dataset.raw = raw;
    });
  };
  const ints = () => vals && !err.textContent && vals.every((v) => typeof v === 'bigint');
  const setBase = (b) => {
    if (ints()) inp.value = vals.map((v) => calcRaw(v, b)).join(', ');
    base = b; LS.set('calcBase', b);
    el.querySelectorAll('.cx-modes button').forEach((x) => x.classList.toggle('on', +x.dataset.b === b));
    el.querySelectorAll('.cx-k.dig').forEach((x) => { x.disabled = parseInt(x.dataset.k, 16) >= b; });
    el.querySelectorAll('.cx-k[data-k="."], .cx-k[data-k="°"]').forEach((x) => { x.disabled = b !== 10; });
    calc();
  };
  const setDeg = (d) => { deg = d; LS.set('calcDeg', d); angKey.textContent = d ? 'DEG' : 'RAD'; angKey.classList.toggle('on', d); calc(); };
  const ins = (s) => {
    const a = inp.selectionStart ?? inp.value.length, z = inp.selectionEnd ?? a;
    inp.value = inp.value.slice(0, a) + s + inp.value.slice(z);
    inp.setSelectionRange(a + s.length, a + s.length);
  };
  const result = () => {
    if (vals && !err.textContent) {
      const r = vals.map((v) => calcRaw(v, base));
      if (r.every((x) => x !== '')) inp.value = r.join(', ');
    }
  };
  const press = (k) => {
    if (k === 'AC') inp.value = '';
    else if (k === 'ANG') { setDeg(!deg); inp.focus(); return; }
    else if (k === '⌫') {
      const a = inp.selectionStart ?? inp.value.length, z = inp.selectionEnd ?? a;
      if (a !== z) { inp.value = inp.value.slice(0, a) + inp.value.slice(z); inp.setSelectionRange(a, a); } else if (a > 0) { inp.value = inp.value.slice(0, a - 1) + inp.value.slice(a); inp.setSelectionRange(a - 1, a - 1); }
    } else if (k === '=') result();
    else if (k === 'ASC') {
      const cps = [...txt.value].map((c) => c.codePointAt(0));
      if (!cps.length) { err.textContent = t('Erst Zeichen in „Text“ eingeben'); txt.focus(); return; }
      inp.value = cps.map((c) => c.toString(base).toUpperCase()).join(', ');
    } else if (k === 'CHR') {
      calc();
      if (!vals) { err.textContent = err.textContent || t('Erst Zahlencodes eingeben'); return; }
      const bad = vals.find((v) => typeof v !== 'bigint' || v < 0n || v > 0x10FFFFn);
      if (bad !== undefined) { err.textContent = t('Kein gültiger Zeichencode: {v}', { v: String(bad) }); return; }
      txt.value = vals.map((v) => String.fromCodePoint(Number(v))).join('');
    } else ins(INS[k] ?? k);
    calc();
    inp.focus();
  };
  el.querySelectorAll('.cx-k').forEach((b) => (b.onclick = () => press(b.dataset.k)));
  el.querySelectorAll('.cx-modes button').forEach((b) => (b.onclick = () => { setBase(+b.dataset.b); inp.focus(); }));
  el.querySelectorAll('.cx-o').forEach((o) => (o.onclick = () => { const v = o.dataset.raw; if (v) { termCopy(v); toast(t('Kopiert'), 'ok'); } }));
  inp.addEventListener('input', calc);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); result(); calc(); } });
  txt.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); press('ASC'); } });
  setDeg(deg);
  setBase(base);
  inp.focus();
}

// ---- TransCode: Text mit Passwort ver-/entschlüsseln (Server rechnet, siehe /api/transcode).
const TC = { algos: null };
async function transcodeWin() {
  if (!TC.algos) { try { TC.algos = (await api('transcode')).algos; } catch (e) { toast(e.message, 'err'); return; } }
  const sel = LS.get('tcAlgo', 'aes-gcm');
  const opts = TC.algos.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.label)}</option>`).join('');
  const cp = `<button class="fw-ib tc-cp" title="${t('Kopieren')}">${svg('copy')}</button>`;
  const { el } = floatWin({
    title: 'TransCode', icon: 'key', cls: 'fw-tc', w: 500,
    body: `<div class="fw-row"><label>${t('Verfahren')}</label><select class="tc-algo">${opts}</select></div>
      <div class="fw-lab"><span>${t('Original-Text')}</span>${cp}</div><textarea class="tc-plain" spellcheck="false"></textarea>
      <div class="fw-row"><label>${t('Passwort')}</label><input type="password" class="tc-pw" autocomplete="new-password" spellcheck="false"><button class="fw-ib tc-eye" title="${t('Passwort zeigen')}">${svg('eye')}</button></div>
      <div class="tc-btns"><button class="btn primary tc-enc-b">${t('Verschlüsseln')} ↓</button><button class="btn tc-dec-b">↑ ${t('Entschlüsseln')}</button><span class="fw-msg"></span></div>
      <div class="fw-lab"><span>${t('Verschlüsselter Text')}</span>${cp}</div><textarea class="tc-enc" spellcheck="false"></textarea>`,
  });
  const algo = $('.tc-algo', el), pw = $('.tc-pw', el), msg = $('.fw-msg', el), plain = $('.tc-plain', el), encd = $('.tc-enc', el);
  const upd = () => { const a = TC.algos.find((x) => x.id === algo.value); pw.disabled = !(a && a.pw); pw.placeholder = pw.disabled ? t('nicht nötig') : ''; LS.set('tcAlgo', algo.value); };
  algo.onchange = upd;
  upd();
  $('.tc-eye', el).onclick = () => { pw.type = pw.type === 'password' ? 'text' : 'password'; };
  el.querySelectorAll('.tc-cp').forEach((b, i) => (b.onclick = () => { const v = (i ? encd : plain).value; if (v) { termCopy(v); toast(t('Kopiert'), 'ok'); } }));
  const run = async (op) => {
    const src = op === 'enc' ? plain : encd, dst = op === 'enc' ? encd : plain;
    if (!src.value) { msg.className = 'fw-msg err'; msg.textContent = t('Kein Text'); src.focus(); return; }
    msg.className = 'fw-msg'; msg.textContent = '…';
    try {
      dst.value = (await api('transcode', { json: { algo: algo.value, op, text: src.value, password: pw.disabled ? '' : pw.value } })).text;
      msg.className = 'fw-msg ok'; msg.textContent = op === 'enc' ? t('Verschlüsselt') : t('Entschlüsselt');
    } catch (e) { msg.className = 'fw-msg err'; msg.textContent = e.message; }
  };
  $('.tc-enc-b', el).onclick = () => run('enc');
  $('.tc-dec-b', el).onclick = () => run('dec');
  plain.focus();
}

// ---- Info: Systeminfo des Rechners (Server sammelt alles per SSH, siehe /api/sysinfo).
function infoWin() {
  const cur = currentSshHost();
  if (!cur) { toast(t('Kein Rechner ausgewählt'), 'err'); return; }
  const opts = S.hosts.map((h) => `<option value="${h.id}" ${h.id === cur ? 'selected' : ''}>${esc(h.name)}  (${esc(h.user)}@${esc(h.host)})</option>`).join('');
  const { el } = floatWin({
    title: t('Systeminfo'), icon: 'info', cls: 'fw-info', w: 760,
    body: `<div class="fw-row"><label>${t('Rechner')}</label><select class="si-host">${opts}</select><button class="btn si-re">${svg('refresh')} ${t('Aktualisieren')}</button></div><div class="si-body"></div>`,
  });
  const box = $('.si-body', el), sel = $('.si-host', el);
  let seq = 0;
  const load = async () => {
    const my = ++seq;
    box.innerHTML = `<div class="fw-msg">${t('Lese Systeminfo …')}</div>`;
    try {
      const d = await api('sysinfo?' + qs({ host: sel.value }));
      if (my === seq) box.innerHTML = infoHtml(d);
    } catch (e) { if (my === seq) box.innerHTML = `<div class="fw-msg err">${esc(e.message)}</div>`; }
  };
  sel.onchange = load;
  $('.si-re', el).onclick = load;
  load();
}
// Systeminfo als HTML: Abschnitte mit Tabellen; leere Abschnitte entfallen.
function infoHtml(d) {
  const s = d.sys;
  const bar = (p) => `<i class="si-bar"><i class="${p >= 90 ? 'hi' : p >= 75 ? 'mid' : ''}" style="width:${Math.min(100, p)}%"></i></i>`;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const kv = (rows) => `<table class="si-kv">${rows.filter((r) => r[1]).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>`;
  const sec = (title, html, n) => (html ? `<section><h4>${title}${n != null ? ` <em>${n}</em>` : ''}</h4>${html}</section>` : '');
  const tab = (head, rows) => (rows.length ? `<table class="si-tab"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>` : '');
  const usage = (u, tot) => `${bar(pct(u, tot))} ${pct(u, tot)} % · ${fmtSize(u)} / ${fmtSize(tot)}`;
  const details = (title, rows, n) => (rows ? `<section><details><summary>${title} <em>${n}</em></summary>${rows}</details></section>` : '');
  const os = esc(s.os || '') + (s.debian && /debian/i.test(s.os || '') ? ` (${esc(s.debian)})` : '');
  return sec(t('System'), kv([
      [t('Rechnername'), esc(s.host)], ['Linux', os], ['Kernel', esc(`${s.kernel || ''} (${s.arch || ''})`)],
      [t('Gerät'), esc(s.model || s.vendor || '')], [t('Virtualisierung'), s.virt && s.virt !== 'none' ? esc(s.virt) : ''],
      [t('Laufzeit'), fmtUptime(parseFloat(s.uptime) || 0)], [t('Uhrzeit'), esc(s.time)], [t('Angemeldet als'), esc(s.me)]])) +
    sec('CPU', kv([
      [t('Modell'), esc(s.cpu)], [t('Kerne'), esc(s.cores) + (s.mhz ? ` · max. ${Math.round(parseFloat(s.mhz))} MHz` : '')],
      [t('Auslastung'), d.cpu_pct == null ? '' : `${bar(d.cpu_pct)} ${d.cpu_pct} %`], ['Load (1/5/15 min)', esc(s.load)],
      [t('Temperatur'), d.temps.map((x) => `${esc(x.name)}: <b>${x.c} °C</b>`).join(' · ')]])) +
    sec(t('Arbeitsspeicher'), kv([
      ['RAM', usage(d.mem.used, d.mem.total)], ['Swap', d.mem.swap_total ? usage(d.mem.swap_used, d.mem.swap_total) : '']])) +
    sec(t('Festplatten'), tab([t('Gerät'), t('Modell'), t('Typ'), t('Größe')],
      d.disks.map((x) => [esc(x.name), esc(x.model), (x.hdd ? 'HDD' : 'SSD/Flash') + (x.tran ? ` (${esc(x.tran)})` : ''), fmtSize(x.size)]))) +
    sec(t('Belegung'), tab([t('Ordner'), t('Laufwerk'), t('Belegt'), t('Frei')],
      d.fs.map((x) => [esc(x.mount), `${esc(x.dev)}${x.type !== '-' ? ` <small>${esc(x.type)}</small>` : ''}`, usage(x.used, x.total), fmtSize(x.free)]))) +
    sec(t('Netzwerk'), kv([...d.net.map((x) => [esc(x.dev), x.addrs.map(esc).join('<br>')]), ['Gateway', d.gw.map(esc).join('<br>')], ['DNS', d.dns.map(esc).join(', ')]])) +
    sec(t('Benutzer'), kv([[t('Gerade angemeldet'), d.who.map(esc).join('<br>') || '–'],
      [t('Benutzerkonten'), d.users.map((u) => `${esc(u[0])} <small>(uid ${esc(u[1])}, ${esc(u[2])})</small>`).join('<br>')]])) +
    sec(t('Fehlgeschlagene Dienste'), d.failed.length ? `<div class="si-bad">${tab([t('Dienst'), t('Beschreibung')], d.failed.map((x) => x.map(esc)))}</div>` : '', d.failed.length) +
    details(t('Laufende Dienste'), tab([t('Dienst'), t('Beschreibung')], d.services.map((x) => [esc(x[0].replace(/\.service$/, '')), esc(x[1])])), d.services.length) +
    details('Docker', tab(['Container', 'Image', 'Status'], d.docker.map((x) => x.map(esc))), d.docker.length) +
    details(t('Offene Ports'), tab(['Port', t('Programm'), t('Erreichbar')], d.ports.map((x) => [`${esc(x.port)}/${esc(x.proto)}`, esc(x.prog || '–'), x.local ? t('nur lokal') : t('im Netz')])), d.ports.length) +
    details(t('Prozesse mit der höchsten CPU-Last'), tab(['PID', t('Benutzer'), 'CPU %', 'RAM %', t('Programm')], d.top.map((x) => x.map(esc))), d.top.length);
}

// ---- NET: Netzwerkkarten, Gateway und DNS des Rechners sowie alle Geräte in seinem Netz (siehe /api/net).
const NET_WEB = { 80: 'http', 81: 'http', 443: 'https', 631: 'http', 3000: 'http', 5000: 'http', 5001: 'https', 5601: 'http', 7788: 'http', 8000: 'http', 8006: 'https', 8022: 'http', 8080: 'http', 8081: 'http', 8096: 'http', 8123: 'http', 8200: 'http', 8443: 'https', 8888: 'http', 9000: 'http', 9090: 'http', 9443: 'https', 10000: 'https', 32400: 'http' };
function netWin() {
  const cur = currentSshHost();
  if (!cur) { toast(t('Kein Rechner ausgewählt'), 'err'); return; }
  const opts = S.hosts.map((h) => `<option value="${h.id}" ${h.id === cur ? 'selected' : ''}>${esc(h.name)}  (${esc(h.user)}@${esc(h.host)})</option>`).join('');
  const { el } = floatWin({
    title: t('Netzwerk'), icon: 'net', cls: 'fw-info fw-net', w: 1040,
    body: `<div class="fw-row"><label>${t('Aus Sicht von')}</label><select class="si-host">${opts}</select><button class="btn si-re">${svg('refresh')} ${t('Aktualisieren')}</button></div>
      <div class="si-body"><div class="nw-dev"></div><div class="nw-own"></div></div>`,
  });
  const dev = $('.nw-dev', el), own = $('.nw-own', el), sel = $('.si-host', el);
  const tab = (head, rows) => `<table class="si-tab"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr class="${r.cls || ''}">${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  const none = '<small>–</small>';
  const port = (ip, [p, name]) => {
    const txt = `${p}${name ? ` <small>${esc(name)}</small>` : ''}`;
    return NET_WEB[p] ? `<a class="nw-port" href="${NET_WEB[p]}://${esc(ip)}:${p}/" target="_blank" rel="noopener noreferrer" title="${t('Im Browser öffnen')}">${txt}</a>` : `<span class="nw-port">${txt}</span>`;
  };
  let seq = 0;
  const load = async () => {
    const my = ++seq, host = sel.value;
    own.innerHTML = `<div class="fw-msg">${t('Lese Netzwerkdaten …')}</div>`;
    dev.innerHTML = `<section><h4>${t('Geräte im Netzwerk')}</h4><div class="fw-msg"><span class="spin-dot"></span> ${t('Suche Geräte und prüfe Ports … (dauert einige Sekunden)')}</div></section>`;
    api('net?' + qs({ host })).then((d) => {
      if (my !== seq) return;
      own.innerHTML = `<section><h4>${t('Netzwerkkarten')}</h4>${tab([t('Gerät'), t('Status'), t('Adressen'), 'MAC', t('Geschwindigkeit'), t('Empfangen / Gesendet')],
        d.links.map((x) => [`<b>${esc(x.dev)}</b>${x.wifi ? ' <small>WLAN</small>' : ''}`, x.state === 'up' ? `<span class="nw-up">${t('aktiv')}</span>` : esc(x.state), x.addrs.map(esc).join('<br>') || none, esc(x.mac) || none, x.speed ? x.speed + ' Mbit/s' : none, `${fmtSize(x.rx)} / ${fmtSize(x.tx)}`]))}</section>
        <section><h4>Gateway &amp; DNS</h4><table class="si-kv"><tr><th>Gateway</th><td>${d.gw.map(esc).join('<br>') || none}</td></tr><tr><th>${t('DNS-Server')}</th><td>${d.dns.map(esc).join('<br>') || none}</td></tr>${d.search.length ? `<tr><th>${t('Suchdomäne')}</th><td>${d.search.map(esc).join(', ')}</td></tr>` : ''}</table></section>
        ${d.ports.length ? `<section><details><summary>${t('Offene Ports auf {h}', { h: esc(hostById(host)?.name || '') })} <em>${d.ports.length}</em></summary>${tab(['Port', t('Programm'), t('Erreichbar')], d.ports.map((x) => [`${esc(x.port)}/${esc(x.proto)}`, esc(x.prog || '–'), x.local ? t('nur lokal') : t('im Netz')]))}</details></section>` : ''}`;
    }).catch((e) => { if (my === seq) own.innerHTML = `<div class="fw-msg err">${esc(e.message)}</div>`; });
    try {
      const d = await api('net/scan?' + qs({ host }));
      if (my !== seq) return;
      const rows = d.devices.map((x) => {
        const h = S.hosts.find((y) => y.host === x.ip);
        const tags = [x.self && t('dieser Rechner'), x.gw && 'Gateway', x.dns && 'DNS'].filter(Boolean).map((y) => `<em class="nw-tag">${y}</em>`).join('');
        const r = [`<b>${esc(x.ip)}</b>`, `${h ? `<b>${esc(h.name)}</b> ` : ''}${tags}`, x.names.map(esc).join('<br>') || none, x.mac ? `${esc(x.mac)}<br><small>${esc(x.random ? t('zufällige Adresse') : x.vendor)}</small>` : none,
          x.up ? (x.ms != null ? x.ms.toLocaleString(LOC) + ' ms' : t('aktiv')) : `<small>${t('keine Antwort')}</small>`, x.ports.map((p) => port(x.ip, p)).join(' ') || none];
        if (!x.up) r.cls = 'nw-off';
        return r;
      });
      dev.innerHTML = `<section><h4>${t('Geräte im Netzwerk')} <em>${d.devices.length}${d.nets.length ? ' · ' + d.nets.map(esc).join(', ') : ''}</em></h4>
        ${d.nets.length ? tab(['IP', t('Rechner'), t('Name (DNS)'), t('MAC / Hersteller'), t('Antwort'), t('Offene Ports')], rows) : `<div class="fw-msg">${t('Kein privates IPv4-Netz gefunden – es wird nur im eigenen Heimnetz gesucht.')}</div>`}
        ${d.nets.length ? `<div class="fw-msg">${d.checked ? t('Geprüft: {n} übliche TCP-Ports je Gerät.', { n: d.checked }) : t('Ports nicht geprüft: Auf dem Rechner fehlt python3 bzw. bash.')}</div>` : ''}</section>`;
    } catch (e) { if (my === seq) dev.innerHTML = `<section><h4>${t('Geräte im Netzwerk')}</h4><div class="fw-msg err">${esc(e.message)}</div></section>`; }
  };
  sel.onchange = load;
  $('.si-re', el).onclick = load;
  load();
}

// ---- Install: fünf Bash-Skripte, je mit RUN-Knopf. Der Text wird beim Tippen (nach 0,8 s), vor dem
// Start und beim Schließen auf dem Server gespeichert. RUN prüft, ob ein Terminal offen ist: Dann läuft das
// Skript nach Rückfrage in dem Terminal, das den Fokus hat. Sonst läuft es – ebenfalls nach Rückfrage – als
// Hintergrund-Auftrag über die SSH-Verbindung des aktiven Datei-Fensters (/api/scripts/run).
function installTarget() {
  const s = TERM.active;
  if (s && s.alive && (S.desk ? !s.win.hidden : TERM.el && !TERM.el.hidden) && hostById(s.host)) return { term: s, host: hostById(s.host) };
  const p = AP(), h = p && p.host && !isRc(p.host) ? hostById(p.host) : null;
  return h ? { host: h } : null;
}
// Skript in die Shell eines Terminals eingeben. „bash -c '…'“ lässt die Tastatur für Rückfragen (sudo, apt …)
// frei und klappt auch nach su oder ssh in diesem Terminal. Kann die Shell kein „bracketed paste“ (oder enthält
// das Skript Steuerzeichen), geht der Text als base64 hinein. Das Leerzeichen am Anfang hält ihn aus der History.
function termRunScript(s, text) {
  text = text.replace(/\r\n?/g, '\n');
  const plain = s.term.modes.bracketedPasteMode && !/[\x00-\x08\x0b-\x1f\x7f]/.test(text);
  const b64 = () => b64Text(text).replace(/.{76}/g, '$&\n');
  s.term.paste(plain ? ` bash -c '${text.replace(/'/g, "'\\''")}' install` : ` bash -c "$(printf %s '${b64()}' | base64 -d)" install`);
  s.ws.send(JSON.stringify({ t: 'i', d: '\r' }));
  s.term.focus();
}
function b64Text(text) {
  let out = '';
  new TextEncoder().encode(text).forEach((b) => (out += String.fromCharCode(b)));
  return btoa(out);
}
// Ausgabe eines Hintergrund-Skripts; läuft mit, bis der Auftrag fertig ist.
function scriptOutWin(jid, label) {
  const { el } = floatWin({ title: label, icon: 'install', cls: 'fw-out', w: 760, body: '<pre class="so-pre"></pre><div class="fw-msg"></div>' });
  const pre = $('.so-pre', el), msg = $('.fw-msg', el);
  const tick = async () => {
    if (!el.isConnected) return;
    try {
      const d = await api(`jobs/${jid}/output`);
      const end = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 20;
      pre.textContent = d.output || (d.state === 'running' ? '' : t('(keine Ausgabe)'));
      if (end) pre.scrollTop = pre.scrollHeight;
      msg.className = 'fw-msg' + (d.state === 'done' ? ' ok' : d.state === 'running' ? '' : ' err');
      msg.textContent = d.state === 'running' ? t('Läuft im Hintergrund …') : d.state === 'done' ? t('Fertig') : d.state === 'cancelled' ? t('Abgebrochen') : d.error;
      if (d.state === 'running') setTimeout(tick, 800);
    } catch (e) { msg.className = 'fw-msg err'; msg.textContent = e.message; }
  };
  tick();
}
async function installWin() {
  const open = $('.fw-inst');
  if (open) { winRaise(open); return; }
  let saved;
  try { saved = (await api('scripts')).scripts; } catch (e) { toast(e.message, 'err'); return; }
  if ($('.fw-inst')) return;   // Doppelklick: inzwischen schon offen
  let timer = 0;
  const { el } = floatWin({
    title: 'Install', icon: 'install', cls: 'fw-inst', w: 640,
    body: `<div class="fw-row in-target"></div>
      ${saved.map((_, i) => `<div class="in-row"><b>${i + 1}</b><textarea rows="4" wrap="off" spellcheck="false" autocapitalize="off" placeholder="${t('Bash-Skript {n}', { n: i + 1 })}"></textarea><button class="btn in-run" title="${t('Skript {n} ausführen', { n: i + 1 })}">${svg('play')} RUN</button></div>`).join('')}
      <div class="fw-msg">${t('Wird automatisch gespeichert.')}</div>`,
    onClose: async () => { if (!(await save())) return window.confirm(t('Speichern fehlgeschlagen. Trotzdem schließen?')); },
  });
  const tas = [...el.querySelectorAll('textarea')], msg = $('.fw-msg', el);
  tas.forEach((x, i) => (x.value = saved[i]));
  // Speichern läuft nacheinander (Kette), damit ein älterer Stand nie einen neueren überschreibt
  let chain = Promise.resolve(true);
  const save = () => {
    clearTimeout(timer);
    chain = chain.then(async () => {
      const changes = {};
      tas.forEach((x, i) => { if (x.value !== saved[i]) changes[i] = x.value; });
      if (!Object.keys(changes).length) return true;
      try {
        await api('scripts', { json: { changes } });
        for (const [i, v] of Object.entries(changes)) saved[i] = v;
        msg.className = 'fw-msg ok'; msg.textContent = t('Gespeichert');
        return true;
      } catch (e) { msg.className = 'fw-msg err'; msg.textContent = e.message; return false; }
    });
    return chain;
  };
  // Browser/Tab wird geschlossen: noch nicht gespeicherten Text mit keepalive hinterherschicken
  const flush = () => {
    if (!el.isConnected) { window.removeEventListener('pagehide', flush); return; }
    const changes = {};
    tas.forEach((x, i) => { if (x.value !== saved[i]) changes[i] = x.value; });
    if (Object.keys(changes).length) api('scripts', { json: { changes }, keepalive: true }).catch(() => {});
  };
  window.addEventListener('pagehide', flush);
  tas.forEach((x) => x.addEventListener('input', () => {
    msg.className = 'fw-msg'; msg.textContent = t('Wird gespeichert …');
    clearTimeout(timer); timer = setTimeout(save, 800);
  }));
  el.querySelectorAll('.in-run').forEach((b, i) => (b.onclick = async () => {
    if (!tas[i].value.trim()) { toast(t('Skriptfeld {n} ist leer', { n: i + 1 }), 'err'); tas[i].focus(); return; }
    b.disabled = true;
    const ok = await save();
    b.disabled = false;
    if (!ok) return;
    const tg = installTarget();
    if (!tg) { toast(t('Kein Rechner ausgewählt'), 'err'); return; }
    const who = `<b>${esc(tg.host.name)}</b> (${esc(tg.host.user)}@${esc(tg.host.host)})`;
    const text = tas[i].value;
    const preview = `<pre class="in-pre">${esc(text.length > 1500 ? text.slice(0, 1500) + '\n…' : text)}</pre>`;
    if (tg.term) {
      const alt = tg.term.term.buffer.active.type === 'alternate';
      if (!(await confirm_(t('Skript {n} ausführen', { n: i + 1 }), t('Skript {n} im Terminal „{t}“ auf {h} ausführen?', { n: i + 1, t: esc(tg.term.title), h: who }) +
        (alt ? `<div class="msg err">${t('In diesem Terminal läuft gerade ein Programm (z. B. mc oder nano) – es würde den Text als Eingabe bekommen.')}</div>` : '') + preview, 'RUN', alt))) return;
      if (!tg.term.alive) { toast(t('Das Terminal ist nicht mehr verbunden'), 'err'); return; }
      termActivate(tg.term);
      termRunScript(tg.term, text);
      return;
    }
    if (!(await confirm_(t('Skript {n} ausführen', { n: i + 1 }), t('Kein Terminal offen. Skript {n} über die SSH-Verbindung des Datei-Explorers auf {h} ausführen?', { n: i + 1, h: who }) +
      `<div class="msg info">${t('Wird im Hintergrund ausgeführt … Rückfragen (z. B. sudo-Passwort) sind dabei nicht möglich – dafür vorher ein Terminal öffnen.')}</div>` + preview, 'RUN'))) return;
    try {
      const { job } = await api('scripts/run', { json: { host: tg.host.id, n: i } });
      msg.className = 'fw-msg';
      msg.innerHTML = `${esc(t('Skript {n} wird im Hintergrund ausgeführt …', { n: i + 1 }))} <a href="#">${t('Ausgabe anzeigen')}</a>`;
      $('a', msg).onclick = (ev) => { ev.preventDefault(); scriptOutWin(job.id, job.label); };
      pollJobs();
    } catch (e) { toast(e.message, 'err'); }
  }));
  // Ziel laufend anzeigen: Terminal mit Fokus oder Datei-Explorer
  const target = $('.in-target', el);
  const showTarget = () => {
    if (!el.isConnected) { clearInterval(tgTimer); return; }
    const tg = installTarget();
    const h = tg ? `<b>${esc(tg.term ? tg.term.title : tg.host.name)}</b> (${esc(tg.host.host)})` : '';
    const html = !tg ? t('Kein Rechner ausgewählt') : tg.term ? `${svg('term')}<span>${t('Ausführen im Terminal')}: ${h}</span>` : `${svg('folder')}<span>${t('Kein Terminal offen – Ausführen im Hintergrund auf')}: ${h}</span>`;
    if (target._h !== html) { target._h = html; target.innerHTML = html; }
  };
  const tgTimer = setInterval(showTarget, 500);
  showTarget();
  tas[0].focus();
}

// ------------------------------------------------------------------ Start
async function init() {
  new MutationObserver(areaSync).observe($('#areaRoot'), { childList: true });
  const st = await api('auth/state').catch(() => ({ ok: true, setup: true }));
  if (st.lang && st.lang !== LANG) { LS.set('lang', st.lang); location.reload(); return; }
  if (st.theme && st.theme !== THEME.pref && !dsetStart) applyTheme(st.theme);
  applyBrand(st.brand);
  S.appMode = !!st.app;   // als AppImage gestartet
  if (!st.setup) { await setupDialog(); return; }
  if (!st.ok) { showLogin(); return; }
  await reloadHosts();
  reloadLinks();
  const rcReady = rcLoad();
  for (const p of S.panes) {
    if (isRc(p.host)) rcReady.then(() => (hostById(p.host) ? p.open(p.path || '/', { push: true }) : p.render()));
    else if (p.host && hostById(p.host)) p.open(p.path || hostById(p.host).start || '~', { push: true });
    else p.render();
  }
  if (!S.hosts.length) configDialog('new');
  else if (!S.panes[0].host) S.panes[0].setHost(S.hosts[0].id);
  if (startDesk()) {                          // Config → Allgemein, sonst wie zuletzt im virtuellen Desktop gearbeitet
    if ((LS.get('dtWins', null) || []).some((g) => isRc(g.host))) await rcReady;
    DT.enter();
  }
  sessionStorage.setItem('sfc.started', '1');
  if (dsetStart) {
    const set = dsetStart;
    dsetStart = null;
    if (st.theme !== THEME.pref) deskSetTheme();
    (set.wins?.some((w) => isRc(w.host)) ? rcReady : Promise.resolve()).then(() => deskSetOpen(set.wins));
  }
  pollJobs();
  pvePoll();
  dsLoad();
  favLoad();
}

S.panes = [new Pane(0), new Pane(1)];
buildToolbar();
applyCols();
applyBars();
deskSetDraw();
DX.applyStyle();
layoutPanes();
// Erster Start in diesem Tab: DeskSet 1 (Neuladen mit F5 behält das aktuelle Aussehen). Die Fenster öffnet init().
let dsetStart = null;
if (!(performance.getEntriesByType('navigation')[0]?.type === 'reload' && sessionStorage.getItem('sfc.started'))) dsetStart = LS.get(dsetKey(startDesk()), {})[1] || null;
if (dsetStart) { LS.set('exMax', false); deskSetLook(1, dsetStart, startDesk()); }
if (LS.get('exMax', false)) exMax(true);
init();
