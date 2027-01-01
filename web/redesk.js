/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/redesk.js – ReDesk: entfernte Desktops über xfreerdp, rdesktop oder VNC.
 *   redeskWin()      Liste der Verbindungen: hinzufügen, verbinden, bearbeiten, COPY, entfernen
 *   redeskDialog()   Eingabe der Parameter; ein fertiger Befehl (xfreerdp /v:… ) lässt sich einfügen
 *   redeskOpen()     eine Verbindung in einem eigenen Fenster; die Größe des Desktops folgt dem Fenster
 * Die Programme laufen auf dem Server (/api/redesk in sshfilecopy.py), das Bild zeigt noVNC (web/vendor/novnc).
 */
'use strict';
const RD_KINDS = { xfreerdp: 'xfreerdp (RDP)', rdesktop: 'rdesktop (RDP)', vnc: 'VNC' };
const RD_PORTS = { xfreerdp: 3389, rdesktop: 3389, vnc: 5900 };
const RD_KBDS = { de: 'Deutsch', ch: 'Deutsch (Schweiz)', us: 'English (US)', gb: 'English (UK)', fr: 'Français', it: 'Italiano', es: 'Español', pl: 'Polski', dk: 'Dansk', se: 'Svenska', no: 'Norsk' };
const RD_SIZES = ['800x600', '1024x768', '1280x720', '1280x800', '1280x1024', '1366x768', '1440x900', '1600x900', '1680x1050', '1920x1080', '1920x1200', '2560x1440', '3840x2160'];
const RD_NEW = { kind: 'xfreerdp', name: '', host: '', port: '', user: '', domain: '', bpp: 0, clipboard: true, compress: true, sound: 'local', printer: false, cups: '', rfx: '', kbd: 'de', cert: 'tofu', extra: '', max: false, borderless: false, win_w: 0, win_h: 0, fit: true, view: false, shared: true };

// Befehlszeile (xfreerdp, rdesktop oder vncviewer) in die Felder des Dialogs übersetzen; null = nicht erkannt.
function redeskParse(line) {
  const a = [];
  for (const m of line.trim().matchAll(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)) a.push(m[0].replace(/"([^"]*)"|'([^']*)'/g, (x, d, s) => d ?? s));
  while (a.length && /^(sudo|exec|nohup|[A-Z_]+=.*)$/.test(a[0])) a.shift();
  const prog = basename(a.shift() || '').toLowerCase();
  const kind = /freerdp/.test(prog) ? 'xfreerdp' : prog === 'rdesktop' ? 'rdesktop' : /vnc/.test(prog) ? 'vnc' : null;
  if (!kind) return null;
  const r = { ...RD_NEW, kind, clipboard: kind === 'vnc', compress: kind === 'xfreerdp', sound: 'off' }, extra = [];
  const quote = (x) => (/[\s"'\\]/.test(x) ? `'${x.replace(/'/g, `'\\''`)}'` : x);
  const addr = (x) => { const m = /^\[(.+)\](?::(\d+))?$/.exec(x) || /^([^:]+)(?::(\d+))?$/.exec(x) || [0, x]; r.host = m[1]; if (m[2]) r.port = +m[2]; };
  const userOf = (u) => { const i = u.indexOf('\\'); if (i > 0) { r.domain = u.slice(0, i); r.user = u.slice(i + 1); } else r.user = u; };
  const size = (x) => { const m = /^(\d+)x(\d+)/.exec(x); if (m) { r.win_w = +m[1]; r.win_h = +m[2]; } };
  if (kind === 'xfreerdp') {
    for (const x of a) {
      const m = /^([/+-])([\w-]+)(?::([\s\S]*))?$/.exec(x), v = m && (m[3] ?? ''), off = m && (m[1] === '-' || v === 'off');
      if (!m) { if (/^[\w.[]/.test(x) && !r.host) addr(x); continue; }
      switch (m[2]) {
        case 'v': addr(v); break;
        case 'port': r.port = +v; break;
        case 'u': userOf(v); break;
        case 'p': r.password = v; break;
        case 'd': r.domain = v; break;
        case 'f': r.max = true; break;                       // -f und /f: Vollbild
        case 'bpp': r.bpp = +v; break;
        case 'compression': case 'z': r.compress = !off; break;
        case 'audio': case 'sound': r.sound = off ? 'off' : 'local'; break;
        case 'audio-mode': r.sound = { 0: 'local', 1: 'remote' }[v] || 'off'; break;
        case 'clipboard': r.clipboard = !off; break;
        case 'printer': r.printer = !off; break;
        case 'rfx-mode': r.rfx = v; break;
        case 'cert-ignore': r.cert = 'ignore'; break;
        case 'cert': r.cert = /ignore/.test(v) ? 'ignore' : 'tofu'; break;
        case 'cert-tofu': case 'dynamic-resolution': case 't': case 'smart-sizing': case 'workarea': break;   // hier überflüssig
        case 'size': size(v); break;
        case 'w': r.win_w = +v || 0; break;
        case 'h': r.win_h = +v || 0; break;
        default: extra.push(quote(x));
      }
    }
  } else if (kind === 'rdesktop') {
    for (let i = 0; i < a.length; i++) {
      const x = a[i], v = () => a[++i] || '';
      if (x === '-u') userOf(v());
      else if (x === '-p') { const p = v(); if (p !== '-') r.password = p; }
      else if (x === '-d') r.domain = v();
      else if (x === '-a') r.bpp = +v();
      else if (x === '-z') r.compress = true;
      else if (x === '-f') r.max = true;
      else if (x === '-k') { const k = v(); r.kbd = { 'en-us': 'us', 'en-gb': 'gb', 'de-ch': 'ch', da: 'dk', sv: 'se' }[k] || (RD_KBDS[k] ? k : 'de'); }
      else if (x === '-g') size(v());
      else if (/^-[TXS]$/.test(x)) v();
      else if (x === '-D' || x === '-K' || x === '-C') continue;
      else if (x === '-r') { const d = v(); if (/^sound/.test(d)) r.sound = /off/.test(d) ? 'off' : /remote/.test(d) ? 'remote' : 'local'; else if (/^clipboard/.test(d)) r.clipboard = !/off/.test(d); else extra.push('-r', quote(d)); }
      else if (/^-[cLnsVxo]$/.test(x)) extra.push(x, quote(v()));
      else if (x[0] === '-') extra.push(x);
      else addr(x);
    }
  } else {
    for (const x of a) {
      if (/^-?-(viewonly|view-only)$/i.test(x)) r.view = true;
      if (x[0] === '-') continue;
      const m = /^(.*?)(::?)(\d+)$/.exec(x);                 // host:1 = Anzeige 1 = Port 5901, host::5901 = Port
      if (m) { r.host = m[1]; r.port = m[2] === '::' || +m[3] >= 100 ? +m[3] : 5900 + +m[3]; } else r.host = x;
    }
  }
  r.extra = extra.join(' ');
  return r.host ? r : null;
}

// Fenster mit allen Verbindungen.
function redeskWin() {
  const open = $('.fw-redesk');
  if (open) { if (open.hidden) miniRestore(open); winRaise(open); return; }
  let D = null, timer = 0, sig = '';
  const { el } = floatWin({
    title: 'ReDesk', icon: 'screen', cls: 'fw-info fw-redesk', w: 980,
    body: `<div class="fw-row"><button class="btn primary rd-add">＋ ${t('Hinzufügen')}</button><span class="fw-msg">${t('Doppelklick auf eine Zeile verbindet. Jede Verbindung öffnet ein eigenes Fenster.')}</span></div><div class="si-body rd-list"></div>`,
    onClose: () => { clearTimeout(timer); },
  });
  const list = $('.rd-list', el);
  const opts = (r) => [r.bpp ? r.bpp + ' Bit' : '', r.sound === 'local' ? t('Ton') : r.sound === 'remote' ? t('Ton am Rechner') : '', r.clipboard ? t('Zwischenablage') : '', r.printer ? t('Drucker') : '', r.rfx ? 'RFX ' + r.rfx : '', r.view ? t('nur ansehen') : '', r.win_w ? `${r.win_w} × ${r.win_h}` : '', r.borderless ? 'Borderless' : '', r.max ? t('Vollbild') : ''].filter(Boolean).join(' · ');
  function draw() {
    const s1 = JSON.stringify([D, FAV.list.filter((f) => f.type)]);
    if (s1 === sig) return;
    sig = s1;
    list.innerHTML = D.items.length ? `<table class="si-tab"><tr><th></th><th>${t('Name')}</th><th>${t('Verbindung')}</th><th>${t('Rechner')}</th><th>${t('Benutzer')}</th><th>${t('Einstellungen')}</th><th></th></tr>${D.items.map((r) => `
      <tr data-id="${r.id}"><td><button class="btn primary rd-go">${t('Verbinden')}</button></td>
        <td><i class="sy-dot ${r.running ? 'on' : ''}" title="${r.running ? t('verbunden') : ''}"></i><b>${esc(r.name)}</b></td><td>${esc(r.kind === 'vnc' ? 'VNC' : r.kind)}</td>
        <td>${esc(r.host)}${r.port !== RD_PORTS[r.kind] ? ':' + r.port : ''}</td><td>${esc((r.domain ? r.domain + '\\' : '') + r.user)}</td><td><small>${esc(opts(r))}</small></td>
        <td class="sy-act">${favBtn('redesk', r.id)}<button class="fw-ib rd-edit" title="${t('Bearbeiten')}">${svg('edit')}</button><button class="fw-ib rd-del" title="${t('Entfernen')}">${svg('del')}</button><button class="btn rd-copy" title="${t('Verbindung kopieren: neuer Eintrag mit allen Einstellungen')}">COPY</button></td></tr>`).join('')}</table>`
      : `<div class="fw-msg">${t('Noch keine Verbindung angelegt. Mit „Hinzufügen“ xfreerdp, rdesktop oder VNC wählen und die Daten eingeben.')}</div>`;
    list.querySelectorAll('tr[data-id]').forEach((tr) => {
      const r = D.items.find((x) => x.id === tr.dataset.id);
      $('.rd-go', tr).onclick = () => redeskOpen(r);
      tr.ondblclick = (e) => { if (!e.target.closest('button')) redeskOpen(r); };
      $('.fav-st', tr).onclick = async () => { await favToggle('redesk', r.id, r.name); draw(); };
      $('.rd-edit', tr).onclick = async () => { if (await redeskDialog(r, D.avail)) load(); };
      $('.rd-copy', tr).onclick = async () => { if (await redeskDialog(r, D.avail, copyName(r.name))) load(); };
      $('.rd-del', tr).onclick = async () => {
        if (!(await confirm_(t('Verbindung entfernen'), `<p>${t('„{n}“ aus der Liste entfernen?', { n: esc(r.name) })}</p>`, t('Entfernen'), true))) return;
        await api('redesk/' + r.id, { method: 'DELETE' }).catch((e) => toast(e.message, 'err'));
        if (favHas('redesk', r.id)) favLoad();
        load();
      };
    });
  }
  function copyName(n) {
    const used = new Set(D.items.map((x) => x.name.toLowerCase())), base = n.replace(/ \((Kopie|Copy)( \d+)?\)$/i, '').slice(0, 66);
    for (let i = 1; ; i++) { const c = `${base} (${t('Kopie')}${i > 1 ? ' ' + i : ''})`; if (!used.has(c.toLowerCase())) return c; }
  }
  async function load() {
    clearTimeout(timer);
    if (!el.isConnected) return;
    try { D = await api('redesk'); draw(); } catch (e) { if (!D) list.innerHTML = `<div class="fw-msg err">${esc(e.message)}</div>`; }
    clearTimeout(timer);
    if (el.isConnected) timer = setTimeout(load, 5000);
  }
  $('.rd-add', el).onclick = async () => { if (await redeskDialog(null, D && D.avail)) load(); };
  el._reload = load;
  load();
}

// Verbindung anlegen (r = null) oder bearbeiten; mit copy (Name) wird aus r ein neuer Eintrag, r bleibt unverändert.
async function redeskDialog(r, avail, copy) {
  const v = { ...RD_NEW, ...(r || {}) };
  if (copy) v.name = copy;
  const sel = (n, o, cur) => `<select name="${n}">${o.map(([k, l]) => `<option value="${k}" ${String(cur) === String(k) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const chk = (n, l, cls = '') => `<label class="chk ${cls}"><input type="checkbox" name="${n}" ${v[n] ? 'checked' : ''}> ${l}</label>`;
  const has = r && r.has_password;
  return modal({
    title: copy ? t('Verbindung kopieren') : r ? t('Verbindung bearbeiten') : t('Verbindung hinzufügen'), cls: 'rd-dlg',
    body: `<div class="field"><label>${t('Verbindung')}</label><div class="radio-row">${Object.entries(RD_KINDS).map(([k, l]) => `<label><input type="radio" name="kind" value="${k}" ${v.kind === k ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
      <div class="msg err rd-miss" hidden></div>
      <div class="field"><label>${t('Fertigen Befehl einfügen (füllt die Felder aus, optional)')}</label><input name="cmd" spellcheck="false" autocomplete="off" placeholder="xfreerdp /v:192.168.0.10 /u:name /bpp:16 /audio /clipboard"></div>
      <div class="frow"><div class="field" style="flex:2"><label>${t('Rechner (Adresse oder Name)')}</label><input name="host" spellcheck="false" value="${esc(v.host)}" autofocus></div>
        <div class="field"><label>Port</label><input name="port" type="number" min="1" max="65535" value="${esc(v.port)}"></div>
        <div class="field" style="flex:2"><label>${t('Name in der Liste')}</label><input name="name" spellcheck="false" maxlength="80" value="${esc(v.name)}"></div></div>
      <div class="frow"><div class="field"><label>${t('Benutzer')}</label><input name="user" spellcheck="false" autocomplete="off" value="${esc(v.user)}"></div>
        <div class="field"><label>${t('Passwort')}</label><input name="password" type="password" autocomplete="new-password" placeholder="${has ? t('gespeichert – leer lassen = behalten') : t('leer = beim Verbinden fragen')}"></div>
        <div class="field rdp"><label>${t('Domäne')}</label><input name="domain" spellcheck="false" value="${esc(v.domain)}"></div></div>
      ${has ? `<label class="chk"><input type="checkbox" name="no_password"> ${t('Gespeichertes Passwort löschen (beim Verbinden fragen)')}</label>` : ''}
      <div class="frow rdp"><div class="field"><label>${t('Farbtiefe')}</label>${sel('bpp', [[0, t('Automatisch')], [32, '32 Bit'], [24, '24 Bit'], [16, '16 Bit'], [15, '15 Bit'], [8, '8 Bit']], v.bpp)}</div>
        <div class="field"><label>${t('Ton')}</label>${sel('sound', [['local', t('hier im Browser')], ['remote', t('am entfernten Rechner')], ['off', t('aus')]], v.sound)}</div>
        <div class="field"><label>${t('Tastatur')}</label>${sel('kbd', Object.entries(RD_KBDS), v.kbd)}</div>
        <div class="field xf"><label>RemoteFX</label>${sel('rfx', [['', t('Automatisch')], ['video', 'video'], ['image', 'image']], v.rfx)}</div></div>
      <div class="rd-chk">${chk('clipboard', t('Zwischenablage'))}${chk('compress', t('Komprimierung'), 'rdp')}${chk('printer', t('Drucker'), 'xf')}${chk('fit', t('Auflösung des Rechners an das Fenster anpassen (sonst nur skalieren)'), 'vnc')}${chk('view', t('Nur ansehen'), 'vnc')}${chk('shared', t('Andere Betrachter zulassen'), 'vnc')}${chk('borderless', t('Borderless (nur ein ganz schmaler Rahmen)'))}${chk('max', t('Start in Fullscreen'))}</div>
      <div class="frow rd-size"><div class="field" style="flex:2"><label>${t('Fenstergröße')}</label><select class="rd-pre"><option value="">${t('Automatisch')}</option>${RD_SIZES.map((x) => `<option value="${x}">${x.replace('x', ' × ')}</option>`).join('')}<option value="own">${t('Eigene Größe')}</option></select></div>
        <div class="field"><label>${t('Breite (Pixel)')}</label><input name="win_w" type="number" min="200" max="8192" value="${v.win_w || ''}"></div><div class="field"><label>${t('Höhe (Pixel)')}</label><input name="win_h" type="number" min="200" max="8192" value="${v.win_h || ''}"></div></div>
      <span class="hint">${t('Größe des Bildes beim Öffnen. Ist die Fläche im Browser kleiner, wird das Fenster passend verkleinert; ziehen lässt es sich weiterhin.')}</span>
      <div class="field xf rd-cups"><label>${t('Druckserver (CUPS) – seine Drucker erscheinen am entfernten Rechner')}</label><input name="cups" spellcheck="false" value="${esc(v.cups)}" placeholder="192.168.0.20"></div>
      <div class="frow xf"><div class="field"><label>${t('Zertifikat des Rechners')}</label>${sel('cert', [['tofu', t('beim ersten Mal merken, bei Änderung warnen')], ['ignore', t('nicht prüfen')]], v.cert)}</div>
        ${r && !copy ? `<div class="field" style="flex:none;justify-content:flex-end"><button class="btn rd-forget" type="button">${t('Zertifikat vergessen')}</button></div>` : ''}</div>
      <div class="field rdp"><label>${t('Zusätzliche Parameter')}</label><input name="extra" spellcheck="false" value="${esc(v.extra)}"><span class="hint rd-hint"></span></div>
      <div class="msg err rd-e" hidden></div>`,
    buttons: [{ label: t('Abbrechen'), value: false }, { label: t('Speichern'), cls: 'primary', action: async (m, close) => {
      const err = $('.rd-e', m), d = { id: r && !copy ? r.id : undefined, copy: copy ? r.id : undefined };
      m.querySelectorAll('[name]').forEach((x) => { if (x.name === 'cmd' || (x.type === 'radio' && !x.checked)) return; d[x.name] = x.type === 'checkbox' ? x.checked : x.value; });
      err.hidden = true;
      try { await api('redesk', { json: d }); close(true); } catch (e) { err.hidden = false; err.textContent = e.message; }
      return false;
    }, default: true }],
    onOpen: (m) => {
      const f = (n) => $(`[name=${n}]`, m), kind = () => $('[name=kind]:checked', m).value;
      const show = () => {
        const k = kind(), miss = avail && !avail[k];
        m.querySelectorAll('.rdp, .xf, .vnc').forEach((x) => (x.hidden = x.classList.contains('vnc') ? k !== 'vnc' : x.classList.contains('xf') ? k !== 'xfreerdp' : k === 'vnc'));
        $('.rd-cups', m).hidden = k !== 'xfreerdp' || !f('printer').checked;
        f('port').placeholder = RD_PORTS[k];
        $('.rd-miss', m).hidden = !miss;
        if (miss) $('.rd-miss', m).textContent = t('Auf dem Server fehlen Programme für diese Verbindung. Nötig (Debian/Ubuntu): ') + 'tigervnc-standalone-server ' + (k === 'rdesktop' ? 'rdesktop' : 'freerdp3-x11');
        $('.rd-hint', m).textContent = k === 'xfreerdp' ? t('z. B. /gfx /network:lan /admin') : t('z. B. -x lan. Sind die Farben vertauscht, 24 oder 32 Bit wählen.');
      };
      m.querySelectorAll('[name=kind]').forEach((x) => (x.onchange = () => { if (Object.values(RD_PORTS).includes(+f('port').value)) f('port').value = ''; show(); }));
      f('printer').onchange = show;
      // Größe: Auswahl füllt die beiden Felder, eigene Werte stellen die Auswahl um
      const pre = $('.rd-pre', m), sync = () => { const x = `${f('win_w').value}x${f('win_h').value}`; pre.value = x === 'x' ? '' : RD_SIZES.includes(x) ? x : 'own'; };
      pre.onchange = () => { if (pre.value === 'own') f('win_w').focus(); else [f('win_w').value, f('win_h').value] = pre.value ? pre.value.split('x') : ['', '']; };
      f('win_w').oninput = f('win_h').oninput = sync;
      sync();
      if (f('port').value && +f('port').value === RD_PORTS[v.kind]) f('port').value = '';
      f('cmd').oninput = () => {
        const p = redeskParse(f('cmd').value);
        if (!p) return;
        for (const [k, x] of Object.entries(p)) {
          if (k === 'kind') { $(`[name=kind][value=${x}]`, m).checked = true; continue; }
          const i = f(k);
          if (!i || (k === 'name' && i.value)) continue;
          if (i.type === 'checkbox') i.checked = x; else if (i.tagName === 'SELECT' && ![...i.options].some((o) => o.value === String(x))) i.selectedIndex = 0; else i.value = x || (typeof x === 'number' ? '' : x);
        }
        show(); sync();
      };
      const fg = $('.rd-forget', m);
      if (fg) fg.onclick = async () => { try { const x = await api(`redesk/${r.id}/forget`, { json: {} }); toast(x.n ? t('Zertifikat vergessen – beim nächsten Verbinden wird es neu gemerkt') : t('Kein Zertifikat gespeichert'), 'ok'); } catch (e) { toast(e.message, 'err'); } };
      show();
    },
  });
}

// Ton einer Verbindung abspielen: PCM-Stücke lückenlos aneinanderhängen, bei Rückstand aufholen.
function redeskAudio(sid) {
  const RATE = 44100, ac = new AudioContext({ latencyHint: 'interactive' }), gain = ac.createGain();
  gain.connect(ac.destination);
  let at = 0, ws = null, end = false;
  const conn = () => {
    ws = new WebSocket(new URL('api/term/redesk/audio?' + qs({ sid }), location.href).href.replace(/^http/, 'ws'));
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (e) => {
      const d = new Int16Array(e.data), n = d.length >> 1;
      if (!n || ac.state !== 'running') { ac.resume(); return; }
      const now = ac.currentTime;
      if (at < now + 0.01) at = now + 0.09;          // neu ansetzen (Anfang oder Lücke)
      if (at > now + 0.45) return;                   // zu weit voraus: auslassen, damit der Ton zum Bild passt
      const b = ac.createBuffer(2, n, RATE), l = b.getChannelData(0), r = b.getChannelData(1);
      for (let i = 0; i < n; i++) { l[i] = d[2 * i] / 32768; r[i] = d[2 * i + 1] / 32768; }
      const s = ac.createBufferSource();
      s.buffer = b; s.connect(gain); s.start(at);
      at += n / RATE;
    };
    ws.onclose = () => { if (!end) setTimeout(() => { if (!end) conn(); }, 2000); };
  };
  conn();
  return { mute(x) { gain.gain.value = x ? 0 : 1; ac.resume(); }, stop() { end = true; ws.close(); ac.close().catch(() => {}); } };
}

// Aus den Favoriten verbinden
async function redeskFav(id) {
  try {
    const r = (await api('redesk')).items.find((x) => x.id === id);
    if (r) redeskOpen(r); else toast(t('Diese Verbindung gibt es nicht mehr'), 'err');
  } catch (e) { toast(e.message, 'err'); }
}

let rdNoVnc = null;             // noVNC wird erst bei der ersten Verbindung geladen
// Verbindung in einem eigenen Fenster öffnen; ist sie schon offen, das Fenster nach vorn holen.
async function redeskOpen(r) {
  const old = [...document.querySelectorAll('.fw-rd')].find((w) => w._rd === r.id);
  if (old) { if (old.hidden) miniRestore(old); winRaise(old); return; }
  const btn = (a, ic, title) => `<button class="fw-ib" data-a="${a}" title="${title}">${svg(ic)}</button>`;
  let rfb = null, sid = '', audio = null, closed = false, mute = false, tries = 0, sent = null, sizeT = 0, run = 0, once = null;
  const { el: w } = floatWin({
    title: r.name, icon: 'screen', cls: 'fw-app fw-rd', w: 1040, esc: false,
    head: `<span class="rd-tools">${btn('snd', 'vol', t('Ton aus/an'))}${btn('clip', 'clipboard', t('Text zum entfernten Rechner senden (Zwischenablage)'))}${btn('cad', 'keyboard', t('Strg+Alt+Entf senden'))}${btn('re', 'refresh', t('Neu verbinden'))}${btn('bl', 'frame', t('Borderless an/aus'))}${btn('full', 'fullscreen', t('Fullscreen an/aus'))}</span>`,
    body: '<div class="rd-screen"></div><div class="rd-over"></div>',
    onClose: () => { closed = true; ro.disconnect(); clearTimeout(sizeT); clearTimeout(fit2); clearTimeout(headT); document.removeEventListener('fullscreenchange', onFs); for (const n of ['pointermove', 'pointerdown']) document.removeEventListener(n, onPt, true); setFull(false); drop(); },
  });
  w._rd = r.id;
  DT.place(w, null, 1040, 720);
  DT.decorate(w);                                    // Größe an allen Kanten ziehbar, auch in der klassischen Ansicht
  const scr = $('.rd-screen', w), over = $('.rd-over', w), tool = (a) => $(`[data-a=${a}]`, w);
  // Borderless und Fullscreen: die Titelleiste liegt verborgen über dem Bild und kommt, wenn die Maus am Griff oben
  // in der Mitte stehen bleibt (oder beim Antippen).
  const grip = document.createElement('div');
  grip.className = 'rd-grip'; grip.title = t('Titelleiste zeigen');
  w.appendChild(grip);
  let headT = 0, headTo = null;
  const head = (on, ms) => {
    if (headTo === on) return;                       // schon unterwegs
    clearTimeout(headT); headTo = on;
    headT = setTimeout(() => { headTo = null; w.classList.toggle('rd-show', on); }, ms);
  };
  const headStop = () => { clearTimeout(headT); headTo = null; };
  grip.onpointerenter = () => head(true, 350);
  grip.onpointerleave = () => { if (!w.classList.contains('rd-show')) headStop(); };
  grip.onclick = () => { headStop(); head(true, 0); };
  // Verlässt die Maus (oder ein Fingertipp) die eingeblendete Titelleiste, verschwindet sie wieder
  const onPt = (e) => {
    if (!w.classList.contains('rd-show') || document.body.classList.contains('win-drag')) return;
    if (w.contains(e.target) && e.target.closest?.('.fw-head, .rd-grip')) headStop(); else head(false, 500);
  };
  for (const n of ['pointermove', 'pointerdown']) document.addEventListener(n, onPt, true);
  const setBl = (on) => { w.classList.toggle('rd-bl', on); $('[data-a=bl]', w).classList.toggle('on', on); };
  // Fullscreen = Browser-Vollbild, auf dem Desktop auch über der Taskleiste
  function setFull(on) {
    if (on === w.classList.contains('rd-full')) return;
    w.classList.toggle('rd-full', on);
    document.body.classList.toggle('rd-full-on', !!document.querySelector('.rd-full'));
    $('[data-a=full]', w).innerHTML = svg(on ? 'fsexit' : 'fullscreen');
    w.classList.remove('rd-show');
    if (on) { fsToggle(w, null, true); if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); } else {
      if (w.classList.contains('fs-on')) fsToggle(w, null, false);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    }
  }
  const onFs = () => { if (!document.fullscreenElement) setFull(false); };          // mit Esc/F11 verlassen
  document.addEventListener('fullscreenchange', onFs);
  w.addEventListener('fschange', () => { if (!w.classList.contains('fs-on')) setFull(false); });
  $('[data-a=bl]', w).onclick = () => { setBl(!w.classList.contains('rd-bl')); w._focus(); };
  $('[data-a=full]', w).onclick = () => { setFull(!w.classList.contains('rd-full')); w._focus(); };
  setBl(!!r.borderless);
  if (r.win_w && r.win_h) {                          // gewünschte Bildgröße + Rahmen und Titelleiste
    const mw = innerWidth, mh = innerHeight - DT.panelH(), W = Math.min(mw, r.win_w + w.offsetWidth - scr.clientWidth), H = Math.min(mh, r.win_h + w.offsetHeight - scr.clientHeight);
    Object.assign(w.style, { width: W + 'px', height: H + 'px', maxWidth: 'none', maxHeight: 'none', left: Math.max(0, Math.min(mw - W, w.offsetLeft)) + 'px', top: Math.max(0, Math.min(mh - H, w.offsetTop)) + 'px' });
  }
  if (r.max) setFull(true);
  w._focus = () => { if (rfb) rfb.focus(); else w.focus(); };
  tool('snd').hidden = true;
  const say = (html) => { over.innerHTML = html; over.hidden = !html; };
  const list = () => $('.fw-redesk')?._reload?.();
  // Laufende Sitzung beenden (auch auf dem Server)
  function drop() {
    run++;
    if (audio) { audio.stop(); audio = null; }
    if (rfb) { const x = rfb; rfb = null; try { x.disconnect(); } catch { /* schon zu */ } }
    if (sid) api('redesk/s/' + sid, { method: 'DELETE' }).catch(() => {}).then(list);
    sid = '';
  }
  function ended(msg) {
    drop();
    if (closed) return;
    say(`<div><p>${esc(msg || t('Die Sitzung wurde beendet.'))}</p><button class="btn primary rd-re">${t('Neu verbinden')}</button> <button class="btn rd-cl">${t('Schließen')}</button></div>`);
    $('.rd-re', over).onclick = start;
    $('.rd-cl', over).onclick = () => w._close();
  }
  async function start() {
    drop();
    upAt = 0;
    const my = run;
    say(`<div><span class="spin-dot"></span> ${t('Verbinde mit {h} …', { h: esc(r.host) })}</div>`);
    try {
      if (!r.has_password && once === null) {
        const p = await askPw();
        if (p === null) { w._close(); return; }
        once = p;
      }
      const mod = rdNoVnc || (rdNoVnc = import(new URL('vendor/novnc/core/rfb.js', location.href).href).catch((e) => { rdNoVnc = null; throw e; }));
      const b = scr.getBoundingClientRect();
      const [{ default: RFB }, s] = await Promise.all([mod, api('redesk/start', { json: { id: r.id, w: Math.round(b.width), h: Math.round(b.height), password: once ?? undefined } })]);
      if (closed || my !== run) { api('redesk/s/' + s.sid, { method: 'DELETE' }).catch(() => {}); return; }
      sid = s.sid;
      tries = 0;
      tool('snd').hidden = !s.audio;
      if (s.audio) { audio = redeskAudio(sid); audio.mute(mute); }
      view(RFB, my);
      wait(my);
      list();
    } catch (e) {
      if (my !== run) return;
      if (!r.has_password) once = null;              // beim nächsten Versuch erneut fragen
      ended(e.message);
    }
  }
  const askPw = () => modal({
    title: r.name, body: `<div class="field"><label>${t('Passwort für {n}', { n: esc((r.user ? r.user + '@' : '') + r.host) })}</label><input type="password" autocomplete="off" autofocus></div>`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Verbinden'), cls: 'primary', value: (m) => $('input', m).value, default: true }],
  }).then((x) => x ?? null);
  // Bis das Programm sein Fenster zeigt, bleibt der Hinweis stehen; danach nur noch auf das Ende achten
  async function wait(my) {
    let s;
    try { s = await api('redesk/s/' + sid); } catch (e) { s = null; }
    if (my !== run) return;
    if (s && s.state === 'end') { if (!r.has_password && s.error) once = null; ended(s.error); return; }
    if (s && s.state === 'up' && !over.hidden && rfb && rfb._up) { say(''); upAt = Date.now(); if (w.contains(document.activeElement) || DT.activeWin?.() === w) rfb.focus(); }
    setTimeout(() => { if (my === run) wait(my); }, s && s.state === 'up' && over.hidden ? 3000 : 300);
  }
  function view(RFB, my) {
    const x = rfb = new RFB(scr, new URL('api/term/redesk?' + qs({ sid }), location.href).href.replace(/^http/, 'ws'), { shared: r.shared !== false });
    x.scaleViewport = true;                          // beim Ziehen sofort skalieren, danach folgt die echte Auflösung
    x.viewOnly = !!r.view;
    x.background = '#101215';
    x.qualityLevel = 8;
    x.compressionLevel = 2;
    x.addEventListener('connect', () => { x._up = true; tries = 0; fit(600); fit(1500, true); });
    x.addEventListener('clipboard', (e) => {
      if (!r.clipboard || !e.detail.text) return;
      sent = e.detail.text;
      const f = scr.contains(document.activeElement);
      termCopy(sent);
      if (f) x.focus();
    });
    x.addEventListener('disconnect', async () => {
      if (my !== run || rfb !== x) return;
      rfb = null;
      let s = null;
      try { s = await api('redesk/s/' + sid); } catch { /* Server gerade weg */ }
      if (my !== run) return;
      if (s && s.state === 'end') { ended(s.error); return; }
      if (++tries > 6) { ended(t('Die Verbindung zum Server ist abgebrochen.')); return; }
      say(`<div><span class="spin-dot"></span> ${t('Verbinde mit {h} …', { h: esc(r.host) })}</div>`);
      setTimeout(() => { if (my === run) view(RFB, my); }, 500 * tries);
    });
  }
  // Auflösung erst ändern, wenn das Fenster kurz stillsteht – nicht bei jedem Pixel des Ziehens
  let fit2 = 0, upAt = 0;
  function fit(ms = 350, second) {
    const go = () => {
      // Gleich nach dem Anmelden verliert RDP eine neue Größe: so lange nur skalieren und sie danach melden
      const w8 = r.kind === 'vnc' ? 0 : upAt ? upAt + 2500 - Date.now() : 500;
      if (w8 > 0 && rfb) { clearTimeout(fit2); fit2 = setTimeout(go, w8); return; }
      if (!rfb || !rfb._up || (r.kind === 'vnc' && !r.fit) || scr.clientWidth < 100 || scr.clientHeight < 60) return;
      rfb.resizeSession = true;                      // fordert die neue Größe an
      rfb.resizeSession = false;
    };
    if (second) { clearTimeout(fit2); fit2 = setTimeout(go, ms); } else { clearTimeout(sizeT); sizeT = setTimeout(go, ms); }
  }
  const ro = new ResizeObserver(() => fit());
  ro.observe(scr);

  // Text in die Zwischenablage des entfernten Rechners
  const push = (text) => { if (rfb && r.clipboard && text && text !== sent) { sent = text; rfb.clipboardPasteFrom(text); return true; } return false; };
  // Strg+V: Über http darf eine Seite die Zwischenablage nur beim echten Einfügen lesen. Deshalb fängt ein unsichtbares
  // Textfeld das Einfügen ab, der Text geht hinüber und erst dann der Tastendruck.
  const ta = document.createElement('textarea');
  ta.className = 'br-keys'; ta.tabIndex = -1;
  w.appendChild(ta);
  let pend = null;
  const held = { ctrl: false, shift: false };
  for (const n of ['keydown', 'keyup']) w.addEventListener(n, (e) => { held.ctrl = e.ctrlKey; held.shift = e.shiftKey; }, true);
  scr.addEventListener('keydown', (e) => {
    const v = e.code === 'KeyV' && (e.ctrlKey || e.metaKey) && !e.altKey, ins = e.key === 'Insert' && e.shiftKey && !e.ctrlKey;
    if (!r.clipboard || r.view || !rfb || e.repeat || !(v || ins)) return;
    e.stopImmediatePropagation();
    ta.value = '';
    ta.focus({ preventScroll: true });
    const x = rfb, done = (text) => {
      if (!pend) return;
      clearTimeout(pend.t); pend = null;
      x.focus();
      setTimeout(() => {
        if (rfb !== x) return;
        // Strg/Umschalt sind vielleicht schon losgelassen: für diesen Tastendruck noch einmal drücken
        const mod = [...(v ? [[0xffe3, 'ControlLeft', 'ctrl']] : []), ...(e.shiftKey ? [[0xffe1, 'ShiftLeft', 'shift']] : [])].filter((m) => !held[m[2]] || e.metaKey);
        mod.forEach((m) => x.sendKey(m[0], m[1], true));
        x.sendKey(v ? (e.shiftKey ? 0x56 : 0x76) : 0xff63, v ? 'KeyV' : 'Insert');
        mod.reverse().forEach((m) => x.sendKey(m[0], m[1], false));
      }, push(text) ? 180 : 0);
    };
    pend = { done, t: setTimeout(() => done(''), 250) };
  }, true);
  ta.addEventListener('paste', (e) => { e.preventDefault(); if (pend) pend.done(e.clipboardData.getData('text/plain').replace(/\r\n/g, '\n')); });
  tool('clip').hidden = !r.clipboard || !!r.view;
  tool('cad').hidden = !!r.view;
  tool('clip').onclick = async () => {
    const text = await modal({
      title: t('Text zum entfernten Rechner senden (Zwischenablage)'), body: `<div class="field"><textarea rows="8" autofocus spellcheck="false">${esc(TCLIP.text)}</textarea><span class="hint">${t('Danach dort mit Strg+V einfügen. Strg+V und Strg+C gehen im Fenster auch direkt.')}</span></div>`,
      buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Senden'), cls: 'primary', value: (m) => $('textarea', m).value }],
    });
    if (text) { sent = null; push(text); }
    w._focus();
  };
  tool('cad').onclick = () => { if (rfb) { rfb.sendCtrlAltDel(); rfb.focus(); } };
  tool('re').onclick = () => start();
  tool('snd').onclick = () => { mute = !mute; if (audio) audio.mute(mute); tool('snd').innerHTML = svg(mute ? 'mute' : 'vol'); w._focus(); };
  start();
}
