/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/desktop.js – virtueller Desktop: die Oberfläche als Arbeitsfläche mit Symbolen, Startmenü, Taskleiste
 * und Fenstern. Alles läuft im Browser über die vorhandene SSH-Verbindung, auf den Rechnern wird nichts installiert.
 * Fenster liegen wie bisher in #floatRoot (floatWin, Editor und Notizen als .aw). Neu sind hier:
 *   Dateifenster (.fw-files) – je eine eigene Pane, eingereiht in S.panes ab Index 2 (0/1 = klassische Ansicht)
 *   Terminalfenster (.fw-term) – je Sitzung eines statt Reitern
 * app.js ruft DT.* nur auf, solange S.desk gesetzt ist.
 */
const DT = (() => {
  const wave = (a, b, c, d) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='1600' height='900' fill='url(#g)'/><path d='M0 620C300 470 520 760 860 610S1360 380 1600 470V900H0z' fill='${c}' fill-opacity='.35'/><path d='M0 730C360 600 640 850 980 700S1420 560 1600 620V900H0z' fill='${c}' fill-opacity='.45'/><path d='M0 820C320 740 700 900 1050 800S1460 720 1600 750V900H0z' fill='${d}' fill-opacity='.6'/></svg>`)}")`;
  const WALLS = {
    blau: wave('#0d2b4e', '#1d6f9c', '#0f4f7d', '#0a2743'), abend: wave('#3b1d4f', '#d8674a', '#7a2f58', '#2a1338'), wald: wave('#0f3a33', '#4f9a6b', '#1c5b48', '#0a2a24'),
    nacht: wave('#0b0e1a', '#28324f', '#1a2140', '#070913'), sand: wave('#7a6248', '#d9b98a', '#9b7a55', '#5a4632'), grau: wave('#2a2e35', '#59616d', '#3a404a', '#1d2025'),
  };
  const WS_MAX = 12;
  const wsN = () => Math.max(1, Math.min(WS_MAX, LS.get('dtWsN', 4)));      // Anzahl der Arbeitsflächen
  const D = { ws: 1, blur: false, iconSig: '', taskSig: '', leaving: false, shown: null, menu: null };
  const el = (html) => { const x = document.createElement('div'); x.innerHTML = html.trim(); return x.firstElementChild; };
  const panelH = () => $('#dtPanel')?.offsetHeight || 0;
  const allWins = () => [...floatRoot().children].filter((w) => w.matches('.fw, .aw'));
  const wins = () => allWins().filter((w) => !w.classList.contains('ed-off'));      // ohne die verdeckten Editor-Tabs
  const byZ = () => wins().sort((a, b) => b.style.zIndex - a.style.zIndex);
  const here = (w) => +(w.dataset.ws || D.ws) === D.ws;
  const activeWin = () => (D.blur ? null : byZ().find((w) => !w.hidden && here(w)) || null);
  const title = (w) => (w.classList.contains('ed-bg') ? $('.ed-title .nm', w).textContent : w.matches('.wd-bg, .dk-bg') ? $('.wd-title .nm', w).textContent : w.classList.contains('nt-bg') ? t('Notizen') : $('.fw-title', w).textContent);
  const icon = (w) => DX.ico(w.classList.contains('ed-bg') ? 'edit' : w.classList.contains('wd-bg') ? 'word' : w.classList.contains('nt-bg') ? 'note' : w._icon || 'winmax');

  // ---------------------------------------------------------------- Programme
  const APPS = () => [
    ['files', t('Dateien'), () => filesWin()],
    ['globe', 'Browser', () => DA.browser()],
    ['term', t('Terminal'), () => newTerm()],
    ['edit', t('Texteditor'), () => editorNew()],
    ['word', 'WORD', () => wordWin()],
    ['note', t('Notizen'), () => notesDialog()],
    ['calc', t('Taschenrechner'), () => calcWin()],
    ['clipboard', 'TextClipboard', () => clipWin()],
    ['key', 'TransCode', () => transcodeWin()],
    ['info', t('Systeminfo'), () => infoWin()],
    ['net', t('Netzwerk'), () => netWin()],
    ['pie', t('Belegung'), () => duWin()],
    ['refresh', 'SYNC', () => syncWin()],
    ['screen', 'ReDesk', () => redeskWin()],
    ['docker', 'DOCKER', () => dockerWin()],
    ['haos', 'HAOS', () => haosWin()],
    ['install', t('Install-Skripte'), () => installWin()],
    ['lock', 'Drop Save', () => $('#dropSave').click()],
    ['camera', t('Bildschirmfoto'), () => DX.shot()],
    ['palette', t('Erscheinungsbild'), () => DX.look()],
    ...(PVE.enabled ? [['server', 'Proxmox', () => pveWin()]] : []),
  ];
  // Links öffnet der Desktop-Browser; andere Adressen (ftp: …) und „neuer Tab“ gehen an den eigenen Browser
  const linkTab = (l) => window.open(l.url, '_blank', 'noopener');
  const openLink = (l) => (/^https?:/i.test(l.url) ? DA.browser(l.url) : linkTab(l));
  function newTerm(hid) {
    const p = AP(), h = hid || host();
    if (!h) { toast(t('Kein Rechner ausgewählt'), 'err'); return; }
    termNew(h, p && p.host === h && fileWins().some((w) => w._pane === p) ? p.path : '');
  }
  const termMenu = (ev) => popMenu(ev, S.hosts.map((h) => ['term', h.name, () => newTerm(h.id)]));
  // Rechner des vordersten Datei- oder Terminalfensters (für Info, NET, neue Terminals …)
  function host() {
    for (const w of byZ()) {
      const h = w._pane ? w._pane.host : w._term ? w._term.host : null;
      if (!w.hidden && h && !isRc(h) && hostById(h)) return h;
    }
    const p = S.panes[0];
    return (p.host && !isRc(p.host) && hostById(p.host) ? p.host : S.hosts[0]?.id) || '';
  }

  // ---------------------------------------------------------------- Dateifenster
  const FTOOLS = ['copy', 'move', 'paste', 'del', 'rename', 'chmod', '|', 'mkdir', 'touch', 'upload', 'download', 'pack', 'unpack', '|', 'search', 'du', 'view', 'hidden', 'slides', 'term'];
  const fileWins = () => wins().filter((w) => w._pane);
  const otherPane = () => { const w = byZ().find((x) => x._pane && x._pane !== AP() && !x.hidden && here(x)); return w ? w._pane : null; };
  function place(w, g, dw, dh) {
    const mw = innerWidth, mh = innerHeight - panelH();
    const ww = Math.min(g?.w || dw * ZF(), mw - 8), hh = Math.min(g?.h || dh * ZF(), mh - 8), off = g ? 0 : (FW.n % 8) * 28;
    Object.assign(w.style, { width: ww + 'px', height: hh + 'px', left: Math.max(0, Math.min(mw - ww, g?.x ?? (mw - ww) / 2 - 60 + off)) + 'px', top: Math.max(0, Math.min(mh - hh, g?.y ?? (mh - hh) / 2 - 60 + off)) + 'px' });
  }
  function filesWin(hid, path, geo) {
    const cur = fileWins().length ? AP() : null;
    hid = hid || cur?.host || host();
    if (path === undefined && cur && cur.host === hid) path = cur.path;
    const p = new Pane(S.panes.length);
    const pref = LS.get('dtPane', {});
    p.view = pref.view || 'list'; p.hidden = !!pref.hidden; p.sort = pref.sort || { key: 'name', dir: 1 };
    p.host = null; p.path = '';
    p.persist = () => { LS.set('dtPane', { view: p.view, hidden: p.hidden, sort: p.sort }); save(); };
    S.panes.push(p);
    const { el: w } = floatWin({
      title: t('Dateien'), icon: 'folder', cls: 'fw-files', w: 900, esc: false,
      body: '<div class="df-tools"></div><div class="df-main"><nav class="df-side"></nav><div class="df-pane"></div></div><div class="df-foot"><span class="a"></span><span class="b"></span></div>',
      onClose: () => {
        const act = AP();
        S.panes.splice(S.panes.indexOf(p), 1);
        S.panes.forEach((x, i) => (x.idx = i));
        w._pane = null;
        const next = act !== p ? act : byZ().find((x) => x._pane && !x.hidden)?._pane;
        S.active = Math.max(0, S.panes.indexOf(next));
        setTimeout(() => { save(); updateUI(); }, 0);
      },
    });
    w._pane = p;
    w._focus = () => p.list.focus({ preventScroll: true });
    if (geo?.ws) w.dataset.ws = geo.ws;
    place(w, geo, 900, 560);
    if (geo?.max) fsToggle(w, null, true);
    $('.df-pane', w).appendChild(p.el);
    const tools = $('.df-tools', w);
    for (const id of FTOOLS) {
      if (id === '|') { tools.appendChild(document.createElement('i')); continue; }
      const tl = TOOLS.find((x) => x.id === id);
      const b = document.createElement('button');
      b.dataset.t = id; b.title = tl.title; b.innerHTML = svg(tl.icon);
      b.onclick = (e) => { setActive(p.idx); if (id === 'term') newTerm(p.host); else tl.run(e); };
      tools.appendChild(b);
    }
    // Mittelklick auf einen Ordner: neues Fenster
    p.list.addEventListener('auxclick', (e) => { const r = e.button === 1 && e.target.closest('.row'), x = r && p.entryByKey(r.dataset.key); if (x && x.dir) filesWin(p.host, x.full); });
    setActive(p.idx);
    if (hid) p.setHost(hid, path); else p.render();
    paneSync();
    w._focus();
    return w;
  }
  // Rechner- und Favoritenliste links im Dateifenster
  function side(w) {
    const p = w._pane, nav = $('.df-side', w), look = LS.get('dtIconTheme', '');
    const rows = [['desktop', t('Rechner')], ...S.hosts.map((h) => ({ h })), ...(RC.remotes || []).map((r) => ({ h: hostById('rc:' + (r.name || r)) })).filter((x) => x.h),
      ...(FAV.list.length ? [['star', t('Favoriten')], ...FAV.list.map((f) => ({ f }))] : [])];
    const sig = JSON.stringify([look, D.icons, p.host, p.path, S.reach, rows.map((r) => (r.h ? [r.h.id, r.h.name] : r.f ? r.f : r))]);
    if (nav._sig === sig) return;
    nav._sig = sig;
    nav.innerHTML = '';
    for (const r of rows) {
      if (Array.isArray(r)) { nav.appendChild(el(`<h5>${r[1]}</h5>`)); continue; }
      if (r.f && r.f.type) {
        const b = el(`<button class="fav${favCls(r.f)}">${svg(favIcon(r.f))}<span></span></button>`);
        $('span', b).textContent = r.f.name; b.title = favTip(r.f);
        b.onclick = () => favOpen(r.f);
        b.oncontextmenu = (e) => { e.preventDefault(); popMenu(e, favItems(r.f)); };
        nav.appendChild(b);
        continue;
      }
      const on = r.h ? p.host === r.h.id : p.host === r.f.host && p.path === r.f.path;
      const b = el(`<button class="${r.f ? 'fav' : ''}${on ? ' on' : ''}${r.h && S.reach[r.h.id] === false ? ' off' : ''}">${r.f ? DX.ico('star') : r.h.rc ? DX.ico('remote') : DX.ico('desktop')}<span></span></button>`);
      $('span', b).textContent = r.h ? r.h.name : r.f.name;
      b.title = r.h ? r.h.name : `${hostById(r.f.host)?.name || r.f.host}: ${r.f.path}`;
      b.onclick = () => { setActive(p.idx); if (r.h) p.setHost(r.h.id); else favOpen(r.f, p); w._focus(); };
      dropTarget(b, r.h ? r.h.id : r.f.host, r.h ? '' : r.f.path);
      nav.appendChild(b);
    }
  }
  // Werkzeuge, Titel und Fußzeile aller Dateifenster nachführen (aus updateUI)
  function paneSync() {
    for (const w of fileWins()) {
      const p = w._pane, h = hostById(p.host);
      const ttl = h ? `${p.path && p.path !== '/' ? basename(p.path) : '/'} – ${h.name}` : t('Dateien');
      if ($('.fw-title', w).textContent !== ttl) $('.fw-title', w).textContent = ttl;
      w.querySelectorAll('.df-tools button').forEach((b) => {
        const tl = TOOLS.find((x) => x.id === b.dataset.t);
        b.disabled = !toolOk(tl, p) || (b.dataset.t === 'term' && isRc(p.host));
        if (b.dataset.t === 'hidden') b.classList.toggle('on', p.hidden);
        if (b.dataset.t === 'view' && b._v !== p.view) { b._v = p.view; b.innerHTML = svg(p.view === 'grid' ? 'list' : 'grid'); }
      });
      const vis = p.visible, sel = p.selected(), bytes = (a) => a.reduce((n, x) => n + (x.dir ? 0 : x.size || 0), 0);
      $('.df-foot .a', w).textContent = t('{n} Einträge', { n: vis.length }) + ' · ' + fmtSize(bytes(vis));
      $('.df-foot .b', w).textContent = sel.length ? t('{n} markiert', { n: sel.length }) + (bytes(sel) ? ' · ' + fmtSize(bytes(sel)) : '') : '';
      side(w);
    }
  }
  // Offene Dateifenster merken (werden beim nächsten Start wieder geöffnet)
  let saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (!S.desk || D.leaving) return;
      LS.set('dtWins', fileWins().sort((a, b) => a.style.zIndex - b.style.zIndex).filter((w) => w._pane.host).map((w) => {
        const max = w.classList.contains('fs-on');
        return { host: w._pane.host, path: w._pane.path, x: parseFloat(w.style.left), y: parseFloat(w.style.top), w: parseFloat(w.style.width), h: parseFloat(w.style.height), ws: +w.dataset.ws || 1, max };
      }));
    }, 300);
  }

  // ---------------------------------------------------------------- Terminalfenster
  function termWin() {
    const { el: w } = floatWin({
      title: t('Terminal'), icon: 'term', cls: 'fw-term', w: 820, esc: false,
      head: `<button class="fw-ib" data-t="-1" title="${t('Schriftgröße kleiner')}">${svg('minus')}</button><button class="fw-ib" data-t="1" title="${t('Schriftgröße größer')}">${svg('plus')}</button>
        <button class="fw-ib" data-t="col" title="${t('Terminal-Farben')}">${svg('palette')}</button>
        <button class="fw-ib" data-t="copy" title="${t('Markierung kopieren (Strg+Umschalt+C)')}">${svg('copy')}</button><button class="fw-ib" data-t="paste" title="${t('Einfügen (Strg+Umschalt+V)')}">${svg('paste')}</button>`,
      body: '<div class="dt-tbody"></div>',
      onClose: () => { if (!D.leaving && w._term && TERM.sessions.includes(w._term)) termClose(w._term); },
    });
    place(w, null, 820, 460);
    return w;
  }
  function termLink(s, w) {
    s.win = w; w._term = s;
    s.el.hidden = false;
    w._focus = () => s.term.focus();
    let raf = 0;
    new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (s.win === w && !w.hidden) { try { s.fit.fit(); } catch { /* */ } } }); }).observe($('.dt-tbody', w));
    w.querySelectorAll('.fw-head [data-t]').forEach((b) => (b.onclick = async () => {
      const a = b.dataset.t;
      if (a === 'col') { termColorsWin(); return; }
      if (a === 'copy') termCopy(s.term.getSelection());
      else if (a === 'paste') { try { s.term.paste(await clipRead()); } catch { toast(t('Bitte Strg+V im Terminal drücken (Browser erlaubt den Zugriff nur über die Tastatur)')); } }
      else {
        TERM.size = Math.max(9, Math.min(32, TERM.size + +a));
        LS.set('tmSize', TERM.size);
        $('.tm-szv', TERM.el).textContent = TERM.size;
        TERM.sessions.forEach((x) => { x.term.options.fontSize = termFont(); });
        fitTerms();
      }
      s.term.focus();
    }));
    termTitles();
  }
  const termTitles = () => TERM.sessions.forEach((s) => {
    if (!s.win) return;
    const ip = hostById(s.host)?.host || '';
    $('.fw-title', s.win).textContent = s.title + (ip && ip !== s.title ? ` (${ip})` : '') + (s.alive ? '' : t(' · getrennt – Enter verbindet neu'));
  });
  const fitTerms = () => TERM.sessions.forEach((s) => { if (s.win && !s.win.hidden) { try { s.fit.fit(); } catch { /* */ } } });

  // ---------------------------------------------------------------- Proxmox-Fenster (zeigt die Leiste #pveInner)
  function pveWin() {
    const old = $('.fw-pve');
    if (old) { winRaise(old); return; }
    const { el: w } = floatWin({ title: 'Proxmox', icon: 'desktop', cls: 'fw-pve', w: 620, body: '', onClose: () => { $('#pvebar').appendChild($('#pveInner')); } });
    $('.fw-body', w).appendChild($('#pveInner'));
  }

  // ---------------------------------------------------------------- DeskSet (Speichern und Laden steuert app.js)
  // Fensterarten, die ein DeskSet wieder öffnet: [Selektor, öffnen, Feld mit dem Rechner]. Dazu ff = Dateifenster, tm = Terminal,
  // du = Belegung, br = Browser, rd = ReDesk-Verbindung; Editor, Notizen, WORD und DOCKER beschreibt app.js.
  const KINDS = {
    net: ['.fw-net', () => netWin(), '.si-host'], ha: ['.fw-haos', () => haosWin()], rl: ['.fw-redesk', () => redeskWin()], sy: ['.fw-sync', () => syncWin()], info: ['.fw-info', () => infoWin(), '.si-host'],
    calc: ['.fw-calc', () => calcWin()], clip: ['.fw-clip', () => clipWin(), '.cb-host'], tc: ['.fw-tc', () => transcodeWin()], pve: ['.fw-pve', () => pveWin()],
  };
  const KEEP = ['tm', 'br', 'rd', 'clip', 'tc'];       // laufen oder enthalten Eingaben: nur minimieren, nie von selbst schließen
  function winInfo(w) {
    if (w._pane) return w._pane.host ? { k: 'ff', host: w._pane.host, path: w._pane.path, view: w._pane.view, hidden: w._pane.hidden, sort: { ...w._pane.sort } } : null;
    if (w._term) return w._term.docker ? null : { k: 'tm', host: w._term.host, path: w._term.path || '' };
    if (w._rd) return { k: 'rd', id: w._rd };
    if (w._urls) return { k: 'br', urls: w._urls() };
    if (w._du) return { k: 'du', ...w._du };
    const k = Object.keys(KINDS).find((x) => w.matches(KINDS[x][0]));
    return k ? { k, ...(KINDS[k][2] ? { host: $(KINDS[k][2], w).value } : {}) } : null;
  }
  const winGeo = (w) => ({ left: w.style.left, top: w.style.top, width: w.style.width, height: w.style.height, ws: +w.dataset.ws || D.ws, max: w.classList.contains('fs-on') });
  const fwWins = () => allWins().filter((w) => w.classList.contains('fw'));
  const winList = () => fwWins().map((w) => [w, winInfo(w)]).filter((x) => x[1]).map(([w, d]) => [w, { ...d, min: w.hidden, geo: winGeo(w) }]);
  const winId = (d) => JSON.stringify([d.k, ['tm', 'du'].includes(d.k) && d.host, d.k === 'du' && d.path, d.id]);
  // Vor dem Laden: passende Fenster behalten (Map: Eintrag → Fenster), die übrigen schließen oder minimieren
  function winPrep(list) {
    const have = new Map();
    for (const w of fwWins()) {
      const i = winInfo(w), d = i && i.k !== 'ff' && list.find((x) => !have.has(x) && winId(x) === winId(i));
      if (d) have.set(d, w);
      else if (w._pane || (i && !KEEP.includes(i.k)) || w.matches('.fw-wall, .fw-look, .fw-icons, .fw-tmc')) w._close();
      else if (!w.hidden) $('.wb[data-a=min]', w).click();
    }
    return have;
  }
  async function winOpen(d, w) {
    const sel = KINDS[d.k]?.[2];
    if (!w) {
      if (['ff', 'tm', 'du'].includes(d.k) && !hostById(d.host)) return null;
      if (d.k === 'ff') {
        w = filesWin(d.host, d.path);
        Object.assign(w._pane, { view: d.view, hidden: d.hidden, sort: { ...d.sort } });
        w._pane.render();
        return w;
      }
      const old = new Set(floatRoot().children);
      if (d.k === 'tm') termNew(d.host, d.path);
      else if (d.k === 'du') duWin(d);
      else if (d.k === 'rd') await redeskFav(d.id);
      else if (d.k === 'br') await DA.browser(d.urls[0]);
      else if (KINDS[d.k]) await KINDS[d.k][1]();
      w = [...floatRoot().children].find((x) => !old.has(x) && x.classList.contains('fw')) || null;
    }
    if (w && d.k === 'br') { const on = w._urls(); d.urls.slice(on.length || !d.urls.length ? 0 : 1).filter((u) => !on.includes(u)).forEach((u) => w._newTab(u)); }
    if (w && sel && hostById(d.host) && $(sel, w).value !== d.host) { $(sel, w).value = d.host; $(sel, w).dispatchEvent(new Event('change')); }
    return w;
  }
  // Lage, Größe und Arbeitsfläche wie gespeichert
  function winPut(w, g) {
    if (!g) return;
    if (w.classList.contains('fs-on')) fsToggle(w, null, false);
    for (const k of ['left', 'top', 'width', 'height']) w.style[k] = g[k];
    w._snap = null;
    w.dataset.ws = Math.min(wsN(), g.ws);
    if (g.max) fsToggle(w, null, true);
  }
  function goTo(n) { D.ws = Math.max(1, Math.min(wsN(), n)); D.shown = null; D.blur = false; LS.set('dtWs', D.ws); tasks(); keepIn(); save(); fitTerms(); const w = activeWin(); if (w?._focus) w._focus(); }
  // Einstellungen aus dem localStorage neu anwenden (Hintergrund, Symbole, Arbeitsflächen)
  function setLook() {
    D.ws = Math.max(1, Math.min(wsN(), LS.get('dtWs', 1)));
    allWins().forEach((w) => { if (+w.dataset.ws > wsN()) w.dataset.ws = wsN(); });
    wsBuild(); wall(); zoomLabel(); DX.enter(); redraw();
  }

  // ---------------------------------------------------------------- Symbole
  // Ablegen von Dateien (aus einem Fenster oder vom eigenen PC) auf einen Rechner/Favoriten
  function dropTarget(b, hid, dir) {
    b.addEventListener('dragover', (e) => { if (dsAccepts(e)) { e.preventDefault(); e.stopPropagation(); b.classList.add('over'); } });
    b.addEventListener('dragleave', () => b.classList.remove('over'));
    b.addEventListener('drop', async (e) => {
      e.preventDefault(); e.stopPropagation();
      b.classList.remove('over');
      dropOverlay(false);
      if (!hostById(hid)) return;
      const d = e.dataTransfer.getData('application/x-sfc');
      if (d) { const src = JSON.parse(d); transferDialog(e.shiftKey ? 'move' : 'copy', { host: src.host, paths: src.paths }, { host: hid, dir }); return; }
      const f = await collectDropped(e);
      if (f.files.length || f.dirs.length) uploadFiles(hid, dir || hostById(hid).start || '~', f.files, f.dirs);
    });
  }
  function iconList() {
    return [
      ...S.hosts.map((h) => ({ key: 'h' + h.id, icon: 'desktop', name: h.name, dot: S.reach[h.id] === false ? 'off' : S.reach[h.id] || S.hostState[h.id] === 'on' ? 'on' : '-', host: h.id, dir: '', tip: `${h.user}@${h.host}`, open: () => filesWin(h.id, null),
        menu: [['open', t('Öffnen'), () => filesWin(h.id, null)], ['term', t('Terminal'), () => newTerm(h.id)]] })),
      ...(RC.remotes || []).map((r) => hostById('rc:' + (r.name || r))).filter(Boolean).map((h) => ({ key: h.id, icon: 'folder', sym: 'remote', cls: 'rc', name: h.name, host: h.id, dir: '', open: () => filesWin(h.id, null), menu: [['open', t('Öffnen'), () => filesWin(h.id, null)]] })),
      ...FAV.list.filter((f) => f.type).map((f) => ({ key: 'f' + f.type + f.ref, icon: favIcon(f), cls: 'fav' + favCls(f), name: f.name, tip: favTip(f), open: () => favOpen(f), menu: [...favItems(f), '-', ['more', t('Favoriten bearbeiten …'), () => configDialog(null, 'fav')]] })),
      ...FAV.list.filter((f) => !f.type).map((f) => ({ key: 'f' + f.host + f.path, icon: 'folder', cls: 'fav', name: f.name, host: f.host, dir: f.path, tip: `${hostById(f.host)?.name || f.host}: ${f.path}`, open: () => (hostById(f.host) ? filesWin(f.host, f.path) : favOpen(f)),
        menu: [['open', t('Öffnen'), () => filesWin(f.host, f.path)], ...(isRc(f.host) || !hostById(f.host) ? [] : [['term', t('Terminal in diesem Ordner'), () => termNew(f.host, f.path)]]), '-', ['more', t('Favoriten bearbeiten …'), () => configDialog(null, 'fav')]] })),
      ...(DS.cfg?.enabled ? [{ key: 'ds', icon: 'lock', cls: 'drop', name: 'Drop Save', tip: $('#dropSave').title, open: () => $('#dropSave').click(), drop: true, menu: [['open', t('Öffnen'), () => $('#dropSave').click()]] }] : []),
      ...S.links.map((l) => ({ key: 'l' + l.url, icon: 'ext', cls: 'link', name: l.name, tip: l.url, open: () => openLink(l), menu: [['globe', t('Öffnen'), () => openLink(l)], ['ext', t('Im eigenen Browser öffnen (neuer Tab)'), () => linkTab(l)], ['more', t('Einstellungen'), () => configDialog(null, 'links')]] })),
    ];
  }
  // Ausgeblendete Symbole (Schlüssel, je Browser gemerkt); das Startmenü führt sie unter „Ausgeblendete“ auf
  const hiddenSet = () => new Set(LS.get('dtHidden', []));
  function hide(key, on) { const h = hiddenSet(); if (on) h.add(key); else if (key) h.delete(key); else h.clear(); LS.set('dtHidden', [...h]); icons(true); }
  const cell = () => { const k = LS.get('dtIcoSize', 44); return { w: (Math.max(96, k + 36) + 8) * ZF(), h: (k + 50) * ZF(), m: 10 * ZF() }; };
  function icons(force) {
    const hid = hiddenSet(), list = iconList().filter((i) => !hid.has(i.key)), box = $('.dt-icons');
    const sig = JSON.stringify([list.map((i) => [i.key, i.name, i.dot]), innerWidth, innerHeight, ZF()]);
    if (!force && sig === D.iconSig) return;
    D.iconSig = sig;
    const c = cell(), rows = Math.max(1, Math.floor((innerHeight - panelH() - c.m) / c.h)), cols = Math.max(1, Math.floor((innerWidth - c.m) / c.w));
    const saved = LS.get('dtIcons', {}), used = new Set(), pos = new Map();
    for (const i of list) { const s = saved[i.key]; if (s && s[0] < cols && s[1] < rows && !used.has(s.join())) { used.add(s.join()); pos.set(i.key, s); } }
    let n = 0;
    for (const i of list) if (!pos.has(i.key)) { let s; do { s = [Math.floor(n / rows), n % rows]; n++; } while (used.has(s.join())); used.add(s.join()); pos.set(i.key, s); }
    box.innerHTML = '';
    for (const i of list) {
      const [x, y] = pos.get(i.key);
      const b = el(`<button class="dt-icon ${i.cls || ''}"><div class="ic">${DX.deskIcon(i)}${i.dot ? `<i class="${i.dot}"></i>` : ''}</div><span></span></button>`);
      $('span', b).textContent = i.name;
      b.title = i.tip || i.name;
      b.style.left = c.m + x * c.w + 'px'; b.style.top = c.m + y * c.h + 'px';
      let touch = false, moved = false;
      b.addEventListener('pointerdown', (e) => {
        touch = e.pointerType === 'touch'; moved = false;
        select(b);
        if (e.button) return;
        const sx = e.clientX, sy = e.clientY, ox = b.offsetLeft, oy = b.offsetTop;
        const mv = (ev) => {
          if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
          moved = true; b.classList.add('drag');
          b.style.left = ox + ev.clientX - sx + 'px'; b.style.top = oy + ev.clientY - sy + 'px';
        };
        const up = () => {
          removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
          if (!moved) return;
          const to = [Math.max(0, Math.min(cols - 1, Math.round((b.offsetLeft - c.m) / c.w))), Math.max(0, Math.min(rows - 1, Math.round((b.offsetTop - c.m) / c.h)))];
          const all = Object.fromEntries(pos), other = list.find((k) => k.key !== i.key && all[k.key].join() === to.join());
          if (other) all[other.key] = all[i.key];     // belegter Platz: tauschen
          all[i.key] = to;
          LS.set('dtIcons', { ...saved, ...all });     // Plätze ausgeblendeter Symbole bleiben
          icons(true);
        };
        addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      });
      b.addEventListener('dblclick', () => i.open());
      b.addEventListener('click', () => { if (touch && !moved) i.open(); });
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.open(); } });
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); popMenu(e, [...i.menu, '-', ['palette', t('Symbol ändern …'), () => DX.iconPick(i)], ['eye', t('Symbol ausblenden'), () => { hide(i.key, true); toast(t('„{n}“ ausgeblendet – im Startmenü unter „Ausgeblendete“ wieder einblenden', { n: i.name })); }]]); });
      if (i.host) dropTarget(b, i.host, i.dir);
      if (i.drop) {
        b.addEventListener('dragover', (e) => { if (dsAccepts(e)) { e.preventDefault(); b.classList.add('over'); } });
        b.addEventListener('dragleave', () => b.classList.remove('over'));
        b.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.remove('over'); const d = e.dataTransfer.getData('application/x-sfc'); if (d) { const s = JSON.parse(d); dsSend({ src_host: s.host, items: s.paths }); } else dsUpload(collectDropped(e)); });
      }
      box.appendChild(b);
    }
  }
  const select = (b) => document.querySelectorAll('.dt-icon').forEach((x) => x.classList.toggle('sel', x === b));

  // ---------------------------------------------------------------- Hintergrund
  function wall() {
    const w = LS.get('dtWall', { id: 'blau' }), d = $('#desk');
    d.style.backgroundImage = w.file ? `url("api/wallpapers/${w.file}")` : w.host ? `url("api/download?${qs({ host: w.host, path: w.path, inline: 1 })}")` : w.color ? 'none' : WALLS[w.id] || WALLS.blau;
    d.style.backgroundColor = w.color || '';
  }
  const setWall = (v) => { LS.set('dtWall', v); wall(); };
  function wallWin() {
    const old = $('.fw-wall');
    if (old) { winRaise(old); return; }
    const { el: w } = floatWin({
      title: t('Hintergrund'), icon: 'slides', cls: 'fw-wall', w: 460,
      body: `<div class="dw-grid dw-own"></div><div class="dw-grid">${Object.keys(WALLS).map((k) => `<button data-w="${k}"></button>`).join('')}</div>
        <div class="fw-row"><label>${t('Eigene Farbe')}</label><input type="color" value="${LS.get('dtWall', {}).color || '#2b4a66'}" style="flex:none;width:60px;height:32px;padding:2px"><span class="fw-sp"></span></div>
        <div class="fw-row"><button class="btn primary dw-up">${t('Eigenes Bild hochladen …')}</button><button class="btn dw-host">${t('Bild von einem Rechner …')}</button><input type="file" accept="image/*" hidden></div>`,
    });
    const mark = () => { const c = LS.get('dtWall', { id: 'blau' }); w.querySelectorAll('.dw-grid button').forEach((b) => b.classList.toggle('on', b.dataset.w ? b.dataset.w === c.id : b.dataset.f === c.file)); };
    const set = (v) => { setWall(v); mark(); };
    w.querySelectorAll('[data-w]').forEach((b) => { b.style.backgroundImage = WALLS[b.dataset.w]; b.onclick = () => set({ id: b.dataset.w }); });
    $('input[type=color]', w).oninput = (e) => set({ color: e.target.value });
    $('.dw-host', w).onclick = async () => {
      const r = await filePick({ title: t('Bild für den Hintergrund wählen'), host: host(), dir: '' });
      if (!r) return;
      const path = r.path || r.full;
      if (!IMG_RX.test(path)) { toast(t('Bitte ein Bild wählen (png, jpg, webp …)'), 'err'); return; }
      set({ host: r.host, path });
    };
    // Hochgeladene Bilder (liegen auf dem Server, alle Browser sehen sie)
    const own = async () => {
      let fs = [];
      try { fs = (await api('wallpapers')).files; } catch (e) { toast(e.message, 'err'); }
      const g = $('.dw-own', w);
      g.innerHTML = '';
      for (const f of fs) {
        const b = el(`<button data-f="${f}"><b title="${t('Löschen')}">${svg('close')}</b></button>`);
        b.style.backgroundImage = `url("api/wallpapers/${f}")`;
        b.onclick = () => set({ file: f });
        $('b', b).onclick = async (e) => {
          e.stopPropagation();
          try { await api('wallpapers/' + f, { method: 'DELETE' }); } catch (err) { toast(err.message, 'err'); return; }
          if (LS.get('dtWall', {}).file === f) set({ id: 'blau' });
          own();
        };
        g.appendChild(b);
      }
      mark();
    };
    const upload = async (f) => {
      if (!f) return;
      try {
        // Verkleinern: mehr als 3840 Pixel Breite bringt am Bildschirm nichts
        const bmp = await createImageBitmap(f).catch(() => { throw new Error(t('Bitte ein Bild wählen (png, jpg, webp …)')); });
        const k = Math.min(1, 3840 / bmp.width);
        let data = f;
        if (k < 1 || !/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 8e6) {
          const c = document.createElement('canvas');
          c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
          c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
          data = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
        }
        const r = await fetch('api/wallpapers', { method: 'PUT', headers: { 'X-SFC': '1' }, body: data });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        set({ file: d.file });
        own();
      } catch (e) { toast(e.message, 'err'); }
    };
    const inp = $('input[type=file]', w);
    $('.dw-up', w).onclick = () => inp.click();
    inp.onchange = () => { upload(inp.files[0]); inp.value = ''; };
    w.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); w.classList.add('over'); } });
    w.addEventListener('dragleave', (e) => { if (!w.contains(e.relatedTarget)) w.classList.remove('over'); });
    w.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); w.classList.remove('over'); upload(e.dataTransfer.files[0]); });
    own();
  }

  // ---------------------------------------------------------------- Startmenü
  // Proxmox-Maschinen: Klick = Dialog mit allen Möglichkeiten, dazu Knöpfe für das Übliche
  function pveRow(g) {
    const run = g.status === 'running', bk = pveBackupOn(g), busy = !!PVE.busy[g.vmid], nm = g.name || String(g.vmid);
    const r = el(`<div class="dm-row dm-vm"><button><i class="pv-dot ${bk ? 'backup' : busy ? 'busy' : run ? 'run' : 'stop'}"></i><span></span><small></small></button></div>`);
    const ask = (act, text) => async () => { if (await confirm_(nm, text, { reboot: t('Neu starten'), shutdown: t('Herunterfahren') }[act], true)) pveDo(g, act); };
    const opts = run ? [['refresh', t('Neu starten'), ask('reboot', t('„{n}“ neu starten?', { n: esc(nm) }))], ['power', t('Herunterfahren'), ask('shutdown', t('„{n}“ herunterfahren?', { n: esc(nm) }))]]
      : [['play', t('Starten'), () => pveDo(g, 'start')], ['save', t('Backup erstellen'), () => pveDo(g, 'backup')]];
    $('span', r).textContent = nm;
    $('small', r).textContent = bk ? t('Backup läuft') : run ? `${Math.round(g.cpu * 100)} % · ${fmtUptime(g.uptime)}` : t('aus');
    $('button', r).title = `${g.type === 'lxc' ? 'LXC' : 'VM'} ${g.vmid} · Node ${g.node}`;
    $('button', r).onclick = () => { menuClose(); pveAction(g); };
    r.oncontextmenu = (e) => { e.preventDefault(); popMenu(e, [...opts, ...(run ? [['stop', t('Hart ausschalten'), () => pveDo(g, 'stop'), '', 'danger']] : [])]); };
    if (!bk && !busy) for (const [ic, tip, fn] of opts) { const x = el(`<button title="${tip}">${svg(ic)}</button>`); x.onclick = () => { if (ic !== 'play') menuClose(); fn(); }; r.appendChild(x); }
    return r;
  }
  function pveFill() {
    const box = $('#dtMenu .dm-pve');
    if (!box) return;
    const q = $('#dtMenu input').value.trim().toLowerCase(), gs = PVE.enabled ? PVE.guests.filter((g) => !q || `${g.name} ${g.vmid} proxmox`.toLowerCase().includes(q)) : [];
    box.innerHTML = '';
    if (gs.length) box.append(el('<h5>Proxmox VM / LXC</h5>'), ...gs.map(pveRow));
  }
  const pveSync = () => { if (!$('#dtMenu').hidden && !$('#dtMenu .dm-pve .on')) pveFill(); };
  function menuClose() { $('#dtMenu').hidden = true; $('.dt-start').classList.remove('on'); }
  function menuOpen() {
    const m = $('#dtMenu');
    if (!m.hidden) { menuClose(); return; }
    m.innerHTML = `<input type="text" spellcheck="false" autocomplete="off" placeholder="${t('Programm, Rechner oder Favorit suchen …')}"><div class="dm-dset"></div><div class="dm-cols"><div></div><div></div></div><div class="dm-foot"></div>`;
    const [left, right] = m.querySelectorAll('.dm-cols > div'), inp = $('input', m), foot = $('.dm-foot', m);
    const row = (ic, label, fn, extra, cls) => {
      const r = el('<div class="dm-row"></div>');
      const b = el(`<button>${DX.ico(ic)}<span></span></button>`);
      $('span', b).textContent = label;
      b.onclick = () => { menuClose(); fn(); };
      r.appendChild(b);
      if (extra) { const x = el(`<button title="${t('Terminal')}">${svg('term')}</button>`); x.onclick = () => { menuClose(); extra(); }; r.appendChild(x); }
      if (cls) r.className += cls;
      return r;
    };
    const fill = () => {
      const q = inp.value.trim().toLowerCase(), hit = (n) => !q || n.toLowerCase().includes(q);
      const sec = (box, name, items) => { const f = items.filter((i) => hit(i[1])); if (f.length) box.append(el(`<h5>${name}</h5>`), ...f.map((i) => row(...i))); };
      left.innerHTML = right.innerHTML = '';
      sec(left, t('Programme'), APPS());
      sec(right, t('Rechner'), S.hosts.map((h) => ['desktop', h.name, () => filesWin(h.id, null), () => newTerm(h.id)]));
      right.appendChild(el('<div class="dm-pve"></div>'));
      pveFill();
      sec(right, t('Favoriten'), FAV.list.map((f) => [favIcon(f), f.name, () => (f.type ? favOpen(f) : filesWin(f.host, f.path)), null, favCls(f)]));
      sec(right, t('Links'), S.links.map((l) => ['ext', l.name, () => openLink(l)]));
      const hid = hiddenSet(), gone = iconList().filter((i) => hid.has(i.key) && hit(i.name));
      if (gone.length) {
        const h = el(`<h5 class="dm-hid">${t('Ausgeblendete')} <button>${t('Alle einblenden')}</button></h5>`);
        $('button', h).onclick = () => { hide('', false); fill(); };
        right.append(h, ...gone.map((i) => {
          const r = row(i.sym || i.icon, i.name, i.open), x = el(`<button title="${t('Wieder auf dem Desktop zeigen')}">${svg('eye')}<span>${t('Einblenden')}</span></button>`);
          x.onclick = () => { hide(i.key, false); fill(); };
          r.appendChild(x);
          return r;
        }));
      }
      if (!m.querySelector('.dm-row')) left.innerHTML = `<div class="dm-none">${t('Nichts gefunden')}</div>`;
      if (q) m.querySelector('.dm-row button')?.classList.add('on');
    };
    for (const [ic, label, fn, cls] of [['more', t('Einstellungen'), () => configDialog()], ['help', t('Hilfe'), () => helpDialog()], ['dual', t('Klassische Ansicht'), () => leave()], ['power', 'QUIT', () => quitApp(), 'quit']]) {
      const b = el(`<button class="${cls || ''}">${DX.ico(ic)}<span>${label}</span></button>`);
      b.onclick = () => { menuClose(); fn(); };
      foot.appendChild(b);
    }
    deskSetDraw($('.dm-dset', m), true, menuClose);
    inp.oninput = fill;
    m.onkeydown = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); menuClose(); return; }
      const all = [...m.querySelectorAll('.dm-row > button:first-child')], i = all.findIndex((b) => b.classList.contains('on'));
      if (e.key === 'Enter' && i >= 0 && e.target === inp) { e.preventDefault(); all[i].click(); }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && all.length) {
        e.preventDefault();
        all[i]?.classList.remove('on');
        const n = all[(i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + all.length) % all.length];
        n.classList.add('on'); n.scrollIntoView({ block: 'nearest' });
      }
    };
    fill();
    m.hidden = false;
    $('.dt-start').classList.add('on');
    inp.focus();
  }

  // ---------------------------------------------------------------- Taskleiste, Arbeitsflächen
  function tasks() {
    if (!S.desk) return;
    const act = activeWin(), all = wins();
    all.forEach((w) => { w.classList.toggle('dt-act', w === act); w.classList.toggle('ws-off', !here(w)); });
    const list = all.filter(here).sort((a, b) => a._no - b._no);
    const sig = JSON.stringify([D.icons, D.ws, all.map((w) => [w._no, w.dataset.ws]), list.map((w) => [w._no, title(w), w.hidden, w === act])]);
    if (sig === D.taskSig) return;
    D.taskSig = sig;
    const box = $('.dt-tasks');
    box.innerHTML = '';
    for (const w of list) {
      const b = el(`<button class="${w === act ? 'on' : ''}${w.hidden ? ' min' : ''}">${icon(w)}<span></span></button>`);
      $('span', b).textContent = b.title = title(w);
      b.onclick = () => { if (!w.hidden && w === activeWin()) $('.wb[data-a=min]', w).click(); else winRaise(w); tasks(); };
      b.oncontextmenu = (e) => {
        e.preventDefault();
        popMenu(e, [
          w.hidden ? ['winrest', t('Wiederherstellen'), () => winRaise(w)] : ['minimize', t('Minimieren'), () => $('.wb[data-a=min]', w).click()],
          ['winmax', w.classList.contains('fs-on') ? t('Wiederherstellen') : t('Maximieren (Vollbild)'), () => { winRaise(w); $('.wb[data-a=fs]', w).click(); }],
          ...(wsN() > 1 ? ['-'] : []), ...Array.from({ length: wsN() }, (_, n) => n + 1).filter((n) => n !== D.ws).map((n) => ['desktop', t('Auf Arbeitsfläche {n} verschieben', { n }), () => { w.dataset.ws = n; save(); tasks(); }]),
          '-', ['close', t('Schließen'), () => { winRaise(w); $('.wb[data-a=close]', w).click(); }],
        ]);
      };
      b.onauxclick = (e) => { if (e.button === 1) $('.wb[data-a=close]', w).click(); };
      box.appendChild(b);
    }
    document.querySelectorAll('.dt-ws button').forEach((b, i) => { b.classList.toggle('on', i + 1 === D.ws); b.classList.toggle('used', all.some((w) => +w.dataset.ws === i + 1)); });
  }
  // Umschalter in der Taskleiste zeichnen; Rechtsklick ändert die Anzahl, Mausrad wechselt
  function wsBuild() {
    const box = $('.dt-ws');
    box.innerHTML = Array.from({ length: wsN() }, (_, i) => `<button title="${t('Arbeitsfläche {n}', { n: i + 1 })} · ${t('Rechtsklick: Anzahl ändern')}">${i + 1}</button>`).join('');
    box.hidden = wsN() < 2;
    box.querySelectorAll('button').forEach((b, i) => (b.onclick = () => goWs(i + 1)));
    D.taskSig = '';
  }
  // Anzahl lesen oder setzen; Fenster von wegfallenden Flächen kommen auf die letzte verbleibende
  function wsCount(n) {
    if (n === undefined) return wsN();
    LS.set('dtWsN', Math.max(1, Math.min(WS_MAX, Math.round(n))));
    allWins().forEach((w) => { if (+w.dataset.ws > wsN()) w.dataset.ws = wsN(); });
    if (D.ws > wsN()) { D.ws = wsN(); LS.set('dtWs', D.ws); }
    wsBuild(); tasks(); save();
    return wsN();
  }
  function goWs(n) {
    if (n === D.ws || n < 1 || n > wsN()) return;
    D.ws = n; D.shown = null; LS.set('dtWs', n);
    D.blur = false;
    tasks();
    const w = activeWin();
    if (w) winRaise(w); else document.activeElement?.blur();
  }
  // Alle Fenster minimieren – nochmals: genau diese zurückholen
  function showDesk() {
    const open = wins().filter((w) => !w.hidden && here(w)).sort((a, b) => a.style.zIndex - b.style.zIndex);
    if (open.length) { D.shown = open; open.forEach((w) => $('.wb[data-a=min]', w).click()); } else if (D.shown) { D.shown.filter((w) => w.isConnected && w.hidden).forEach(winRaise); D.shown = null; }
    tasks();
  }
  function clock() {
    const c = $('.dt-clock');
    if (!S.desk || !c) return;
    const d = new Date(), h = `${d.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })}<small>${d.toLocaleDateString(LOC, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</small>`;
    if (c._h !== h) { c._h = h; c.innerHTML = h; c.title = d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + t('Klick: Kalender'); }
  }

  // ---------------------------------------------------------------- Fenster: Vordergrund, Größe, Andocken, Zoom
  // Aus areaFront(): Fenster kommt nach vorn
  function front(w) {
    if (!w.dataset.ws) w.dataset.ws = D.ws;
    D.blur = false;
    if (w.dataset.ws != D.ws) { D.ws = +w.dataset.ws; LS.set('dtWs', D.ws); }
    if (w._pane && S.panes.includes(w._pane) && AP() !== w._pane) { setActive(w._pane.idx); updateUI(); }
    if (w._term) TERM.active = w._term;
    soon();
  }
  let noCnt = 0, raf = 0;
  const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; tasks(); }); };
  function decorate(w) {
    if (w._deco) return;
    w._deco = true;
    w._no = w._no || ++noCnt;
    if (!w.dataset.ws) w.dataset.ws = D.ws;
    for (const d of ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']) {
      const h = el(`<div class="rz rz-${d}"></div>`);
      h.addEventListener('pointerdown', (e) => resize(e, w, d));
      w.appendChild(h);
    }
    $('.fw-head, .ed-head, .nt-head, .wd-head', w).addEventListener('dblclick', (e) => { if (S.desk && !e.target.closest('button, input, select')) $('.wb[data-a=fs]', w).click(); });
    w.addEventListener('fschange', () => { save(); soon(); });
  }
  function resize(e, w, d) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    areaFront(w);
    const sx = e.clientX, sy = e.clientY, x = w.offsetLeft, y = w.offsetTop, W = w.offsetWidth, H = w.offsetHeight;
    const cs = getComputedStyle(w), minW = parseFloat(cs.minWidth) || 240, minH = parseFloat(cs.minHeight) || 140;
    w._snap = null;
    document.body.classList.add('win-drag');
    const mv = (ev) => {
      const dx = ev.clientX - sx, dy = Math.max(-1e4, Math.min(innerHeight - panelH() - sy, ev.clientY - sy));
      if (d.includes('e')) w.style.width = Math.max(minW, W + dx) + 'px';
      if (d.includes('s')) w.style.height = Math.max(minH, H + dy) + 'px';
      if (d.includes('w')) { const n = Math.max(minW, W - dx); w.style.width = n + 'px'; w.style.left = x + W - n + 'px'; }
      if (d.includes('n')) { const n = Math.max(minH, Math.min(H + y, H - dy)); w.style.height = n + 'px'; w.style.top = y + H - n + 'px'; }
    };
    const up = () => { document.body.classList.remove('win-drag'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); save(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  // Ziehen an den Rand: links/rechts = halbe Fläche, oben = maximiert
  const zone = (ev) => (ev.clientY <= 2 ? 'max' : ev.clientX <= 3 ? 'l' : ev.clientX >= innerWidth - 4 ? 'r' : '');
  function dragMove(w, ev) {
    if (w._snap) { w.style.width = w._snap.w; w.style.height = w._snap.h; w._snap = null; }     // angedocktes Fenster löst sich
    const z = zone(ev);
    let s = $('#dtSnap');
    if (!z) { if (s) s.remove(); return; }
    if (!s) { s = el('<div id="dtSnap"></div>'); document.body.appendChild(s); }
    Object.assign(s.style, { top: 0, height: innerHeight - panelH() + 'px', left: z === 'r' ? '50%' : 0, width: z === 'max' ? '100%' : '50%' });
  }
  function dragEnd(w, ev) {
    const had = $('#dtSnap');
    if (had) {
      had.remove();
      const z = zone(ev);
      if (z === 'max') { w.style.top = '20px'; fsToggle(w, null, true); } else if (z) {
        w._snap = { w: w.style.width, h: w.style.height };
        Object.assign(w.style, { left: z === 'r' ? Math.floor(innerWidth / 2) + 'px' : 0, top: 0, width: Math.floor(innerWidth / 2) + 'px', height: innerHeight - panelH() + 'px' });
      }
    }
    save();
  }
  // Zoom geändert: alle Fenster mitskalieren, damit der ganze Desktop gleichmäßig größer/kleiner wird
  function scaled(f) {
    zoomLabel();
    if (Math.abs(f - 1) > 1e-6) for (const w of wins()) {
      if (!w.style.left) continue;
      const x = parseFloat(w.style.left) * f, y = parseFloat(w.style.top) * f;
      if (w.style.width.endsWith('px')) w.style.width = parseFloat(w.style.width) * f + 'px';
      if (w.style.height) w.style.height = parseFloat(w.style.height) * f + 'px';
      w.style.left = x + 'px'; w.style.top = y + 'px';
    }
    keepIn();
    icons();
    TERM.sessions.forEach((s) => { s.term.options.fontSize = termFont(); });
    requestAnimationFrame(fitTerms);
    save();
  }
  const zoomLabel = () => { const z = $('.dt-zoom .v'); if (z) z.textContent = Math.round(ZF() * 100) + ' %'; };
  // Fenster in die sichtbare Fläche zurückholen (Zoom, kleineres Browserfenster)
  function keepIn() {
    const mw = innerWidth, mh = innerHeight - panelH();
    for (const w of wins()) {
      if (w.hidden || w.classList.contains('fs-on')) continue;
      if (w.offsetWidth > mw) w.style.width = mw + 'px';
      if (w.offsetHeight > mh) w.style.height = mh + 'px';
      if (w.offsetLeft + w.offsetWidth > mw) w.style.left = Math.max(0, mw - w.offsetWidth) + 'px';
      if (w.offsetTop + w.offsetHeight > mh) w.style.top = Math.max(0, mh - w.offsetHeight) + 'px';
    }
  }

  // ---------------------------------------------------------------- Ein-/Ausschalten
  function build() {
    if ($('.dt-icons')) return;
    let d = $('#desk');
    if (!d) { d = el('<div id="desk"></div>'); document.body.appendChild(d); }
    d.appendChild(el('<div class="dt-icons"></div>'));
    d.addEventListener('pointerdown', (e) => { menuClose(); if (e.target.closest('.dt-icon')) return; select(null); D.blur = true; document.activeElement?.blur(); tasks(); });
    d.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      popMenu(e, [
        ['folder', t('Neues Dateifenster'), () => filesWin()], ['globe', 'Browser', () => DA.browser()], ['term', t('Terminal auf …'), () => termMenu(e)], ['edit', t('Texteditor'), () => editorNew()], ['word', 'WORD', () => wordWin()], ['note', t('Notizen'), () => notesDialog()], '-',
        ['slides', t('Hintergrund ändern …'), wallWin], ['palette', t('Erscheinungsbild (Stil, Symbole, Größe) …'), () => DX.look()], ['camera', t('Bildschirmfoto'), () => DX.shot()], ['grid', t('Symbole neu anordnen'), () => { LS.set('dtIcons', {}); icons(true); }], ['more', t('Einstellungen'), () => configDialog()], '-',
        ['dual', t('Klassische Ansicht'), leave],
      ]);
    });
    const p = el(`<div id="dtPanel"><button class="dt-start" title="${t('Startmenü')}"><b class="ti">${svg('grid')}</b><span></span></button><div class="sep"></div>
      <button data-q="files" title="${t('Neues Dateifenster')}"></button><button data-q="web" title="Browser"></button><button data-q="term" title="${t('Terminal')}"></button><button data-q="edit" title="${t('Texteditor')} (Alt+E)"></button><button data-q="word" title="WORD"></button><button data-q="note" title="${t('Notizen')} (Alt+N)"></button><button data-q="haos" title="HAOS – Home Assistant"></button><div class="sep"></div>
      <div class="dt-tasks"></div><div class="dt-tray" style="display:contents"></div>
      <button data-q="clip" title="${t('Zwischenablage: Verlauf')}"></button><button data-q="shot" title="${t('Bildschirmfoto in die Zwischenablage (Rechtsklick: mehr)')}"></button>
      <div class="dt-ws"></div>
      <div class="dt-zoom"><button title="${t('Desktop kleiner')}">−</button><button class="v" title="${t('Klick = 100 %')}"></button><button title="${t('Desktop größer')}">+</button></div>
      <button class="dt-fs" title="${t('Vollbild')}">${svg('fullscreen')}</button><button class="dt-clock" aria-label="${t('Kalender')}"></button><button class="dt-show" title="${t('Alle Fenster minimieren / wieder zeigen')}"></button></div>`);
    document.body.append(p, el('<div id="dtMenu" hidden></div>'));
    $('.dt-start', p).onclick = menuOpen;
    $('[data-q=files]', p).onclick = () => filesWin();
    $('[data-q=web]', p).onclick = () => DA.browser();
    $('[data-q=term]', p).onclick = () => newTerm();
    $('[data-q=term]', p).oncontextmenu = (e) => { e.preventDefault(); termMenu(e); };
    $('[data-q=edit]', p).onclick = () => editorNew();
    $('[data-q=note]', p).onclick = () => notesDialog();
    $('[data-q=word]', p).onclick = () => wordWin();
    $('[data-q=haos]', p).onclick = () => haosWin();
    $('[data-q=clip]', p).onclick = (e) => DX.clipMenu(e.currentTarget);
    $('[data-q=shot]', p).onclick = () => DX.shot();
    $('[data-q=shot]', p).oncontextmenu = (e) => { e.preventDefault(); DX.shotMenu(e); };
    $('.dt-clock', p).onclick = (e) => DX.calendar(e.currentTarget);
    const wsBox = $('.dt-ws', p);
    wsBox.addEventListener('wheel', (e) => { e.preventDefault(); goWs(D.ws + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
    wsBox.oncontextmenu = (e) => { e.preventDefault(); popMenu(e, [['plus', t('Arbeitsfläche hinzufügen'), () => wsCount(wsN() + 1)], ['minus', t('Letzte Arbeitsfläche entfernen'), () => wsCount(wsN() - 1)], '-', ['more', t('Einstellungen'), () => DX.look('desk')]]); };
    wsBuild(); panelIcons();
    const [zm, zv, zp] = p.querySelectorAll('.dt-zoom button');
    zm.onclick = () => { S.fontSize--; applyFont(); };
    zp.onclick = () => { S.fontSize++; applyFont(); };
    zv.onclick = () => { S.fontSize = 15; applyFont(); };
    $('.dt-fs', p).onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
    $('.dt-show', p).onclick = showDesk;
    p.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerdown', (e) => { if (S.desk && !e.target.closest('#dtMenu, .dt-start, #ctxmenu')) menuClose(); }, true);
    document.addEventListener('fullscreenchange', () => { $('.dt-fs').innerHTML = svg(document.fullscreenElement ? 'fsexit' : 'fullscreen'); });
    document.addEventListener('keydown', (e) => { if (S.desk && e.key === 'F1' && !e.target.closest('.fw-files, .fw-term') && !$('#modalRoot').children.length) { e.preventDefault(); helpDialog(); } });
    new MutationObserver((ms) => {
      if (!S.desk) return;
      if (ms.some((m) => m.type === 'childList')) allWins().forEach(decorate);
      soon();
    }).observe(floatRoot(), { childList: true, subtree: false, attributes: false });
    new MutationObserver(() => { if (S.desk) soon(); }).observe(floatRoot(), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    setInterval(() => { if (S.desk) { clock(); tasks(); } }, 1000);
    let rt = 0;
    addEventListener('resize', () => { if (!S.desk) return; clearTimeout(rt); rt = setTimeout(() => { keepIn(); icons(); }, 120); });
  }
  function enter() {
    if (S.desk) return;
    build();
    exMax(false);
    document.querySelectorAll('.fs-on').forEach((w) => fsToggle(w, null, false));
    S.dual = false; S.active = 0;
    S.desk = true;
    LS.set('desk', true);
    document.body.classList.add('desk-on');
    D.ws = Math.max(1, Math.min(wsN(), LS.get('dtWs', 1))); D.taskSig = D.iconSig = ''; D.blur = false;
    $('.dt-start span').textContent = $('#brandName').textContent;
    $('.dt-tray').appendChild($('#jobinfo'));
    DX.enter();
    wall(); clock(); zoomLabel(); icons();
    allWins().forEach(decorate);
    areaRemount();
    TERM.sessions.forEach((s) => { const w = termWin(); $('.dt-tbody', w).appendChild(s.el); termLink(s, w); });
    const saved = LS.get('dtWins', null);
    if (saved) { const ws = D.ws; saved.forEach((g) => { if (hostById(g.host)) filesWin(g.host, g.path, g); }); D.ws = ws; LS.set('dtWs', ws); } else if (S.hosts.length) filesWin(S.panes[0].host || S.hosts[0].id, S.panes[0].path || null);
    tasks();
  }
  function leave() {
    if (!S.desk) return;
    menuClose(); DX.popClose();
    clearTimeout(saveT);
    D.leaving = true;
    document.querySelectorAll('#floatRoot .fs-on').forEach((w) => fsToggle(w, null, false));
    fileWins().concat([...document.querySelectorAll('.fw-pve, .fw-wall, .fw-look, .fw-icons')]).forEach((w) => w._close());
    TERM.sessions.forEach((s) => { const w = s.win; $('.tm-body', TERM.el).appendChild(s.el); s.win = null; w._term = null; w._close(); });
    S.desk = false;
    D.leaving = false;
    LS.set('desk', false);
    document.body.classList.remove('desk-on');
    DX.applyStyle();
    allWins().forEach((w) => w.classList.remove('ws-off', 'dt-act'));
    $('#status').after($('#jobinfo'));
    S.active = 0;
    areaRemount();
    miniRender();
    layoutPanes();
    if (TERM.sessions.length) { termShow(true); termActivate(TERM.active || TERM.sessions[0]); }
  }
  const refresh = () => { icons(); paneSync(); const b = $('.dt-start span'); if (b.textContent !== $('#brandName').textContent) b.textContent = $('#brandName').textContent; };

  // Symbole der Taskleiste (Schnellstarter, Start, Zwischenablage, Bildschirmfoto)
  function panelIcons() {
    const p = $('#dtPanel');
    if (!p) return;
    $('.dt-start .ti', p).innerHTML = DX.ico('grid');
    for (const [q, n] of [['files', 'files'], ['web', 'globe'], ['term', 'term'], ['edit', 'edit'], ['word', 'word'], ['note', 'note'], ['haos', 'haos'], ['clip', 'clipboard'], ['shot', 'camera']]) $(`[data-q=${q}]`, p).innerHTML = DX.ico(n);
  }
  // Nach Wechsel von Symbolthema, eigenem Symbol oder Symbolgröße
  function redraw() { D.icons = (D.icons || 0) + 1; icons(true); panelIcons(); paneSync(); tasks(); }

  // Beim Laden sofort den Hintergrund zeigen, damit die klassische Ansicht nicht kurz aufblitzt
  if (startDesk()) { document.body.appendChild(el('<div id="desk"></div>')); document.body.classList.add('desk-on'); DX.applyStyle(); wall(); }

  return { enter, leave, refresh, paneSync, otherPane, host, front, scaled, panelH, dragMove, dragEnd, termWin, termLink, termTitles, fitTerms, newTerm, filesWin, place, setWall, wallWin, redraw, wsCount, activeWin, decorate, pveSync, winGeo, winList, winPrep, winOpen, winPut, goTo, setLook };
})();
