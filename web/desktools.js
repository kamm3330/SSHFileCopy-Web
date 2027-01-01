/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/desktools.js – Ausstattung des virtuellen Desktops (Objekt DX):
 *   Symbolthemen (elementary-xfce, GNOME, Yaru, hicolor …) und eigene Symbole, Farbstile („Erscheinungsbild“),
 *   Kalender, Verlauf der Zwischenablage, Bildschirmfoto.
 * Wird vor app.js geladen: Beim Laden darf hier nichts aus app.js benutzt werden, erst in den Funktionen.
 */
const DX = (() => {
  const el = (html) => { const x = document.createElement('div'); x.innerHTML = html.trim(); return x.firstElementChild; };
  const onDesk = () => document.body.classList.contains('desk-on');

  // ---------------------------------------------------------------- Symbolthemen
  // Verzeichnis je Thema: {parent, icons: {Gruppe: [Namen]}, map: Name → Gruppe}; Bilder kommen einzeln vom Server.
  const IDX = new Map();
  let cache = new Map();
  const iconUrl = (th, c, n) => `api/icons/${th}/${c}/${encodeURIComponent(n)}`;
  const theme = () => LS.get('dtIconTheme', '');
  async function loadTheme(id) {
    if (!id || IDX.has(id)) return;
    const d = await api('icons/' + id);
    d.map = new Map();
    for (const [c, ns] of Object.entries(d.icons)) for (const n of ns) if (!d.map.has(n)) d.map.set(n, c);
    IDX.set(id, d);
    if (d.parent) await loadTheme(d.parent);
  }
  // Erstes vorhandenes Symbol aus einer Liste von Namen (auch im Elternthema) oder ''.
  function find(id, names) {
    for (const n of names) for (let k = id; k && IDX.has(k); k = IDX.get(k).parent) { const c = IDX.get(k).map.get(n); if (c) return iconUrl(k, c, n); }
    return '';
  }
  // Symbolnamen der Oberfläche (P in app.js) → Namen nach freedesktop.org
  const NAMES = {
    desktop: ['computer'], folder: ['folder'], files: ['system-file-manager', 'file-manager', 'folder'], globe: ['web-browser', 'applications-internet'], ext: ['applications-internet', 'web-browser'],
    term: ['utilities-terminal'], edit: ['accessories-text-editor'], note: ['xfce4-notes-plugin', 'x-office-document', 'text-x-generic'], calc: ['accessories-calculator'],
    clipboard: ['xfce4-clipman-plugin', 'edit-paste'], key: ['dialog-password', 'preferences-system-privacy', 'system-lock-screen'], info: ['utilities-system-monitor', 'dialog-information'],
    net: ['network-workgroup', 'preferences-system-network'], pie: ['baobab', 'drive-harddisk'], install: ['system-software-install'], lock: ['package-x-generic'], remote: ['folder-remote', 'network-server'],
    server: ['network-server'], screen: ['preferences-desktop-remote-desktop', 'org.remmina.Remmina', 'krdc', 'network-server'], star: ['user-bookmarks', 'folder'], more: ['preferences-system'], help: ['system-help', 'help-browser'], power: ['system-shutdown'], camera: ['applets-screenshooter', 'org.xfce.screenshooter', 'camera-photo'],
    docker: ['docker', 'docker-desktop', 'package-x-generic'], word: ['libreoffice-writer', 'x-office-document', 'accessories-text-editor'], haos: ['home-assistant', 'user-home', 'go-home'],
    palette: ['preferences-desktop-theme', 'preferences-desktop'], slides: ['image-x-generic'], music: ['audio-x-generic'], grid: ['xfdesktop-menu', 'start-here'], play: ['multimedia-video-player', 'video-x-generic'],
  };
  const img = (u) => `<img src="${u}" alt="" draggable="false">`;
  // Symbol als HTML: Bild aus dem gewählten Thema, sonst das eingebaute einfarbige.
  const PLAIN = { files: 'folder', server: 'desktop', remote: 'ext' };        // Namen ohne eigenes einfarbiges Symbol
  function ico(name, fallback = PLAIN[name] || name) {
    const th = theme();
    if (!th || !IDX.has(th)) return svg(fallback);
    const k = th + '|' + name;
    if (!cache.has(k)) cache.set(k, find(th, NAMES[name] || []));
    return cache.get(k) ? img(cache.get(k)) : svg(fallback);
  }
  const DIRS = { folder_documents: /^(dokumente|documents)$/i, folder_download: /^downloads?$/i, folder_music: /^(musik|music)$/i, folder_pictures: /^(bilder|pictures|fotos|photos)$/i, folder_videos: /^(videos?|filme|movies)$/i, folder_templates: /^(vorlagen|templates)$/i, folder_publicshare: /^(öffentlich|public)$/i, user_desktop: /^(schreibtisch|desktop)$/i };
  const FILES = [
    [/\.(png|jpe?g|gif|webp|svg|bmp|ico|tiff?|heic|avif|xcf)$/i, ['image-x-generic']], [/\.(mp4|mkv|avi|webm|ogv|mov|ts|m2ts|mpe?g|wmv|flv|m4v)$/i, ['video-x-generic']],
    [/\.(mp3|ogg|wav|flac|m4a|aac|opus|wma)$/i, ['audio-x-generic']], [/\.pdf$/i, ['application-pdf', 'x-office-document']], [/\.(html?|xhtml)$/i, ['text-html']],
    [/\.(deb|rpm)$/i, ['application-x-deb', 'package-x-generic']], [/\.(zip|tar|gz|tgz|bz2|xz|7z|rar|zst|jar|apk)$/i, ['package-x-generic']], [/\.(iso|img)$/i, ['application-x-cd-image', 'media-optical']],
    [/\.(sh|bash|py|pl|rb|js|php|lua)$/i, ['text-x-script', 'text-x-generic']], [/\.(xlsx?|ods|csv)$/i, ['x-office-spreadsheet']], [/\.(pptx?|odp)$/i, ['x-office-presentation']], [/\.(docx?|odt|rtf)$/i, ['x-office-document']],
    [/\.(ttf|otf|woff2?)$/i, ['font-x-generic']], [/\.(exe|bin|run|appimage|so)$/i, ['application-x-executable']],
  ];
  // Symbol einer Zeile im Dateifenster – nur auf dem Desktop und mit gewähltem Thema, sonst ''.
  function fileIcon(e) {
    const th = theme();
    if (!th || !onDesk() || !IDX.has(th)) return '';
    let names;
    if (e.dir) { const k = Object.keys(DIRS).find((x) => DIRS[x].test(e.name)); names = [...(k ? [k.replace('_', '-')] : []), 'folder']; } else {
      const f = FILES.find(([rx]) => rx.test(e.name));
      names = [...(f ? f[1] : /x/.test(e.perms || '') && !/\./.test(e.name) ? ['application-x-executable'] : []), 'text-x-generic'];
    }
    const k = th + '||' + names.join();
    if (!cache.has(k)) cache.set(k, find(th, names));
    return cache.get(k) ? img(cache.get(k)) : '';
  }
  // Symbol auf der Arbeitsfläche: eigenes (dtIcon) vor dem des Themas. Das Feld i.sym nennt den Eintrag in NAMES.
  function deskIcon(i) {
    const own = LS.get('dtIcon', {})[i.key];
    if (own) return img(own.img || iconUrl(own.t, own.c, own.n));
    return ico(i.sym || i.icon, i.icon);
  }
  async function setTheme(id) {
    if (id) await loadTheme(id);
    LS.set('dtIconTheme', id);
    cache = new Map();
    redraw();
  }
  function redraw() {
    if (!S.desk) return;
    DT.redraw();
    S.panes.forEach((p) => p.render());
  }
  // Beim Einschalten des Desktops: Stil anwenden, Thema laden
  async function enter() {
    applyStyle();
    size();
    try { if (theme()) { await loadTheme(theme()); redraw(); } } catch { /* Thema fehlt: eingebaute Symbole */ }
  }
  function size() { document.body.style.setProperty('--ico', LS.get('dtIcoSize', 44)); }

  // ---- „Symbol ändern …“ für ein Symbol der Arbeitsfläche
  const CTX = () => ({ places: t('Orte'), devices: t('Geräte'), apps: t('Programme'), categories: t('Kategorien'), mimetypes: t('Dateitypen'), actions: t('Aktionen'), status: t('Status'), emblems: t('Embleme'), emotes: t('Smileys') });
  async function iconPick(i) {
    document.querySelector('.fw-icons')?._close();
    let list = [];
    try { list = (await api('icons')).themes; } catch (e) { toast(e.message, 'err'); }
    const names = CTX();
    const { el: w, close } = floatWin({
      title: t('Symbol ändern: {n}', { n: i.name }), icon: 'palette', cls: 'fw-icons', w: 620,
      body: `<div class="fw-row"><select class="ip-th" title="${t('Symbolthema')}">${list.map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join('')}</select>
          <select class="ip-ctx"></select><input type="text" class="ip-q" spellcheck="false" placeholder="${t('Suchen (englische Namen, z. B. computer)')}"></div>
        <div class="ip-grid"></div>
        <div class="fw-foot"><button class="btn ip-up" title="png, jpg, svg …">${t('Eigenes Bild …')}</button><button class="btn ip-host" title="${t('z. B. aus /usr/share/icons/hicolor oder /usr/share/pixmaps')}">${t('Von einem Rechner …')}</button><span class="fw-sp"></span><button class="btn ip-std">${t('Standard')}</button><input type="file" accept="image/*" hidden></div>`,
    });
    const th = $('.ip-th', w), ctx = $('.ip-ctx', w), q = $('.ip-q', w), grid = $('.ip-grid', w);
    const set = (v) => {
      const all = LS.get('dtIcon', {});
      if (v) all[i.key] = v; else delete all[i.key];
      LS.set('dtIcon', all);
      DT.redraw();
      close();
    };
    th.value = LS.get('dtPickTheme', theme() || 'elementary-xfce');
    if (th.selectedIndex < 0) th.selectedIndex = 0;
    let want = 'places';
    const fill = async () => {
      const id = th.value;
      if (!id) { grid.innerHTML = `<div class="ip-none">${t('Keine Symbolthemen gefunden')}</div>`; return; }
      LS.set('dtPickTheme', id);
      try { await loadTheme(id); } catch (e) { toast(e.message, 'err'); return; }
      if (th.value !== id) return;
      // Eigene Symbole des Themas und die des Elternthemas
      const all = {};
      for (let k = id; k; k = IDX.get(k).parent) for (const [c, ns] of Object.entries(IDX.get(k).icons)) for (const n of ns) { const m = (all[c] = all[c] || new Map()); if (!m.has(n)) m.set(n, k); }
      const cs = [...Object.keys(names), ...Object.keys(all)].filter((c, n, a) => all[c] && a.indexOf(c) === n);
      ctx.innerHTML = `<option value="">${t('Alle')}</option>` + cs.map((c) => `<option value="${esc(c)}">${esc(names[c] || c)} (${all[c].size})</option>`).join('');
      ctx.value = want && all[want] ? want : '';
      const s = q.value.trim().toLowerCase();
      const hits = [];
      for (const c of s || !ctx.value ? cs : [ctx.value]) for (const [n, k] of all[c]) if (!s || n.toLowerCase().includes(s)) hits.push([k, c, n]);
      grid.innerHTML = hits.map(([k, c, n]) => `<button title="${esc(n)}" data-k="${k}" data-c="${esc(c)}" data-n="${esc(n)}"><img loading="lazy" decoding="async" alt="" src="${esc(iconUrl(k, c, n))}"><span>${esc(n)}</span></button>`).join('') || `<div class="ip-none">${t('Nichts gefunden')}</div>`;
      grid.scrollTop = 0;
    };
    grid.onclick = (e) => { const b = e.target.closest('button'); if (b) set({ t: b.dataset.k, c: b.dataset.c, n: b.dataset.n }); };
    th.onchange = fill; ctx.onchange = () => { want = ctx.value; q.value = ''; fill(); };
    let qt = 0;
    q.oninput = () => { clearTimeout(qt); qt = setTimeout(fill, 150); };
    // Eigenes Bild: auf 128 Pixel verkleinert in den Einstellungen des Browsers ablegen
    const own = async (url) => { try { set({ img: await shrink(url, 128) }); } catch { toast(t('Bitte ein Bild wählen (png, jpg, webp …)'), 'err'); } };
    const inp = $('input[type=file]', w);
    $('.ip-up', w).onclick = () => inp.click();
    inp.onchange = async () => { const u = URL.createObjectURL(inp.files[0]); await own(u); URL.revokeObjectURL(u); };
    $('.ip-host', w).onclick = async () => { const r = await filePick({ title: t('Bild für das Symbol wählen'), host: DT.host(), dir: '/usr/share/icons' }); if (r) own('api/download?' + qs({ host: r.host, path: r.path, inline: 1 })); };
    $('.ip-std', w).onclick = () => set(null);
    fill();
    q.focus();
  }
  function shrink(url, max) {
    return new Promise((ok, no) => {
      const m = new Image();
      m.onerror = no;
      m.onload = () => {
        const W = m.naturalWidth || max, H = m.naturalHeight || max, k = /svg/i.test(url) ? max / Math.max(W, H) : Math.min(1, max / Math.max(W, H)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
        c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
        try { ok(c.toDataURL('image/png')); } catch (e) { no(e); }
      };
      m.src = url;
    });
  }

  // ---------------------------------------------------------------- Erscheinungsbild
  // Stil: [Name, Grunddesign, Fenster, Kopf aktiv, Kopf inaktiv, Schrift, Kopfschrift, Akzent, Leiste, Leistenschrift, Seitenleiste/Felder, Linie]
  const STYLES = {
    greybird: ['Greybird', 'light', '#f6f6f6', '#d6d6d6', '#e4e4e4', '#3c3c3c', '#2f2f2f', '#398ee7', '#dcdcdc', '#333333', '#ffffff', '#c4c4c4'],
    'greybird-dark': ['Greybird dark', 'dark', '#3b3e3f', '#2b2d2e', '#353738', '#eeeeec', '#ffffff', '#398ee7', '#26282a', '#eeeeec', '#2d2e30', '#4a4d4e'],
    adwaita: ['Adwaita', 'light', '#fafafa', '#ebebeb', '#f4f4f4', '#2e3436', '#2e3436', '#3584e4', '#ebebeb', '#2e3436', '#ffffff', '#d0d0d0'],
    'adwaita-dark': ['Adwaita dark', 'dark', '#353535', '#303030', '#2a2a2a', '#eeeeec', '#ffffff', '#3584e4', '#1e1e1e', '#eeeeec', '#2d2d2d', '#4a4a4a'],
    arc: ['Arc', 'light', '#f5f6f7', '#e7e8eb', '#eff0f1', '#5c616c', '#525d76', '#5294e2', '#2f343f', '#d3dae3', '#ffffff', '#d3d6db'],
    'arc-dark': ['Arc dark', 'dark', '#383c4a', '#2f343f', '#343845', '#d3dae3', '#ffffff', '#5294e2', '#262a33', '#d3dae3', '#404552', '#4b5162'],
    yaru: ['Yaru', 'light', '#fafafa', '#ebebeb', '#f5f5f5', '#3d3d3d', '#3d3d3d', '#e95420', '#2c001e', '#ffffff', '#ffffff', '#d5d5d5'],
    'yaru-dark': ['Yaru dark', 'dark', '#2c2c2c', '#1f1f1f', '#272727', '#f7f7f7', '#ffffff', '#e95420', '#131313', '#f7f7f7', '#383838', '#484848'],
    nord: ['Nord', 'dark', '#2e3440', '#3b4252', '#333947', '#e5e9f0', '#eceff4', '#88c0d0', '#242933', '#d8dee9', '#3b4252', '#4c566a'],
    dracula: ['Dracula', 'dark', '#282a36', '#44475a', '#343746', '#f8f8f2', '#f8f8f2', '#bd93f9', '#1e1f29', '#f8f8f2', '#21222c', '#4d5066'],
    gruvbox: ['Gruvbox', 'dark', '#282828', '#3c3836', '#32302f', '#ebdbb2', '#fbf1c7', '#fe8019', '#1d2021', '#ebdbb2', '#32302f', '#504945'],
    'sol-light': ['Solarized light', 'light', '#fdf6e3', '#eee8d5', '#f5eedb', '#586e75', '#073642', '#268bd2', '#073642', '#93a1a1', '#fffbf0', '#d6cfb8'],
    'sol-dark': ['Solarized dark', 'dark', '#073642', '#002b36', '#053340', '#93a1a1', '#eee8d5', '#2aa198', '#00212b', '#93a1a1', '#0a404e', '#1a4f5c'],
  };
  const VARS = ['win', 'head', 'head2', 'fg', 'hfg', 'acc', 'panel', 'pfg', 'side', 'line'];
  function applyStyle() {
    const s = (onDesk() || LS.get('dtStyleClassic', false)) && STYLES[LS.get('dtStyle', '')], b = document.body;
    b.classList.toggle('dt-sty', !!s);
    VARS.forEach((v, n) => (s ? b.style.setProperty('--s-' + v, s[n + 2]) : b.style.removeProperty('--s-' + v)));
    document.documentElement.dataset.theme = s ? s[1] : themeResolved();
    LS.set('styleBase', s ? s[1] : '');       // index.html setzt das beim nächsten Start vor dem ersten Zeichnen
  }
  // Auswahl der Farbstile mit Haken „auch in der klassischen Ansicht“ (Erscheinungsbild und Config → Allgemein)
  function styleBox(root) {
    root.innerHTML = `<label class="lk-cl"><input type="checkbox"> ${t('Stil auch in der klassischen Ansicht verwenden')}</label><div class="lk-styles"></div>`;
    const ck = $('input', root), box = $('.lk-styles', root);
    ck.checked = LS.get('dtStyleClassic', false);
    ck.onchange = () => { LS.set('dtStyleClassic', ck.checked); applyStyle(); };
    for (const [k, s] of [['', [t('Standard'), '', '#1f2228', '#272b33', '', '#e6e8eb', '#e6e8eb', '#79a7ff', '#15181e', '#e6e8eb', '#17191d', '#3a404b']], ...Object.entries(STYLES)]) {
      const b = el(`<button type="button" style="--a:${s[2]};--b:${s[3]};--c:${s[5]};--d:${s[6]};--e:${s[7]};--f:${s[8]};--g:${s[10]};--h:${s[11]}"><i><u></u><s></s><em></em></i><span>${s[0]}</span></button>`);
      b.classList.toggle('on', k === LS.get('dtStyle', ''));
      b.onclick = () => {
        LS.set('dtStyle', k);
        if (k && !onDesk() && !ck.checked) { ck.checked = true; LS.set('dtStyleClassic', true); }     // dort gewählt = dort gewünscht
        applyStyle();
        box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      };
      box.appendChild(b);
    }
  }
  async function look(tab = 'style') {
    const old = document.querySelector('.fw-look');
    if (old) { winRaise(old); $(`[data-tab=${tab}]`, old).click(); return; }
    const { el: w } = floatWin({
      title: t('Erscheinungsbild'), icon: 'palette', cls: 'fw-look', w: 560,
      body: `<div class="lk-tabs">${[['style', t('Stil')], ['icons', t('Symbole')], ['desk', t('Arbeitsfläche')]].map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join('')}</div>
        <div class="lk-page" data-p="style"></div>
        <div class="lk-page" data-p="icons"><div class="lk-icons"></div></div>
        <div class="lk-page" data-p="desk">
          <div class="fw-row"><label>${t('Symbolgröße')}</label><input type="range" class="lk-size" min="24" max="128" step="4"><span class="lk-sv"></span></div>
          <div class="fw-row"><label>${t('Anzahl der Arbeitsflächen')}</label><input type="number" class="lk-ws" min="1" max="12"><span class="fw-sp"></span></div>
          <div class="fw-row"><button class="btn lk-wall">${t('Hintergrund ändern …')}</button><button class="btn lk-reset">${t('Eigene Symbole zurücksetzen')}</button></div></div>`,
    });
    const show = (k) => { w.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === k)); w.querySelectorAll('.lk-page').forEach((p) => (p.hidden = p.dataset.p !== k)); };
    w.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => show(b.dataset.tab)));
    show(tab);
    styleBox($('[data-p=style]', w));
    const sz = $('.lk-size', w), sv = $('.lk-sv', w), ws = $('.lk-ws', w);
    sz.value = LS.get('dtIcoSize', 44); sv.textContent = sz.value + ' px';
    sz.oninput = () => { LS.set('dtIcoSize', +sz.value); sv.textContent = sz.value + ' px'; size(); DT.redraw(); };
    ws.value = DT.wsCount();
    ws.onchange = () => { DT.wsCount(+ws.value || 1); ws.value = DT.wsCount(); };
    $('.lk-wall', w).onclick = () => DT.wallWin();
    $('.lk-reset', w).onclick = () => { LS.set('dtIcon', {}); DT.redraw(); toast(t('Alle Symbole wieder wie im Symbolthema'), 'ok'); };
    const ib = $('.lk-icons', w);
    let list = [];
    try { list = (await api('icons')).themes; } catch (e) { toast(e.message, 'err'); }
    const PREV = ['desktop', 'folder', 'term', 'globe', 'edit', 'calc'];
    for (const x of [{ id: '', title: t('Standard (einfarbig)') }, ...list]) {
      const b = el(`<button><span class="pv"></span><span class="nm"></span><small></small></button>`);
      $('.nm', b).textContent = x.title;
      $('small', b).textContent = x.id === 'hicolor' ? t('{n} Symbole der auf dem Server installierten Programme', { n: x.count }) : x.count ? t('{n} Symbole', { n: x.count }) : x.parent ? t('wie {n}', { n: x.parent }) : '';
      const pv = $('.pv', b);
      if (!x.id) pv.innerHTML = PREV.map((n) => svg(n)).join('');
      else loadTheme(x.id).then(() => { pv.innerHTML = PREV.map((n) => { const u = find(x.id, NAMES[n]); return u ? img(u) : svg(n); }).join(''); }).catch(() => {});
      b.classList.toggle('on', x.id === theme());
      b.onclick = async () => { try { await setTheme(x.id); ib.querySelectorAll('button').forEach((y) => y.classList.toggle('on', y === b)); } catch (e) { toast(e.message, 'err'); } };
      ib.appendChild(b);
    }
  }

  // ---------------------------------------------------------------- Aufklappfenster über der Taskleiste
  let popEl = null;
  function popClose() { if (popEl) { popEl._by.classList.remove('on'); popEl.remove(); popEl = null; removeEventListener('pointerdown', popOut, true); } }
  const popOut = (e) => { if (popEl && !popEl.contains(e.target) && !popEl._by.contains(e.target) && !e.target.closest('#ctxmenu')) popClose(); };
  function popup(by, cls) {
    const again = popEl && popEl._by === by;
    popClose();
    if (again) return null;
    popEl = el(`<div class="dx-pop ${cls}" tabindex="-1"></div>`);
    popEl._by = by;
    by.classList.add('on');
    document.body.appendChild(popEl);
    popEl.style.right = Math.max(4, innerWidth - by.getBoundingClientRect().right) + 'px';
    popEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); popClose(); } });
    addEventListener('pointerdown', popOut, true);
    return popEl;
  }

  // ---------------------------------------------------------------- Kalender
  function weekNo(d) {
    const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
    return Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  }
  function calendar(by) {
    const p = popup(by, 'dx-cal');
    if (!p) return;
    const now = new Date();
    let y = now.getFullYear(), m = now.getMonth();
    const draw = () => {
      const first = new Date(y, m, 1), start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
      const day = (n) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + n);
      let rows = '';
      for (let r = 0; r < 6; r++) {
        rows += `<b>${weekNo(day(r * 7))}</b>`;
        for (let c = 0; c < 7; c++) { const d = day(r * 7 + c); rows += `<span class="${d.getMonth() === m ? '' : 'out'}${c > 4 ? ' we' : ''}${d.toDateString() === now.toDateString() ? ' today' : ''}" title="${d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}">${d.getDate()}</span>`; }
      }
      p.innerHTML = `<div class="ch"><button data-d="-12" title="${t('Jahr zurück')}">«</button><button data-d="-1" title="${t('Monat zurück')}">‹</button><strong>${first.toLocaleDateString(LOC, { month: 'long', year: 'numeric' })}</strong><button data-d="1" title="${t('Monat vor')}">›</button><button data-d="12" title="${t('Jahr vor')}">»</button></div>
        <div class="cg"><b title="${t('Kalenderwoche')}">${t('KW')}</b>${[0, 1, 2, 3, 4, 5, 6].map((n) => `<em>${day(n).toLocaleDateString(LOC, { weekday: 'short' })}</em>`).join('')}${rows}</div>
        <button class="cn">${t('Heute')}: ${now.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</button>`;
      p.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => go(+b.dataset.d)));
      $('.cn', p).onclick = () => { y = now.getFullYear(); m = now.getMonth(); draw(); };
    };
    const go = (n) => { const d = new Date(y, m + n, 1); y = d.getFullYear(); m = d.getMonth(); draw(); p.focus(); };
    p.addEventListener('wheel', (e) => { e.preventDefault(); go(e.deltaY > 0 ? 1 : -1); }, { passive: false });
    p.addEventListener('keydown', (e) => { const n = { ArrowLeft: -1, ArrowRight: 1, PageUp: -1, PageDown: 1, ArrowUp: -12, ArrowDown: 12 }[e.key]; if (n) { e.preventDefault(); go(n); } });
    draw();
    p.focus();
  }

  // ---------------------------------------------------------------- Verlauf der Zwischenablage (wie Clipman)
  // Erfasst wird, was in SSH File Copy kopiert, ausgeschnitten oder eingefügt wird – mehr erlaubt der Browser nicht.
  // Der Verlauf gilt bis zum Schließen des Browser-Tabs (sessionStorage); nur Angeheftetes bleibt dauerhaft (LS dtClips).
  const CLIP_N = 40, CLIP_LEN = 200000;
  let clips = null;
  function clipLoad() {
    if (clips) return clips;
    let s = [];
    try { s = JSON.parse(sessionStorage.getItem('sfc.clips')) || []; } catch { /* leer */ }
    const pins = LS.get('dtClips', []);
    clips = [...s.filter((x) => !pins.includes(x)).map((x) => ({ text: x })), ...pins.map((x) => ({ text: x, pin: true }))];
    return clips;
  }
  function clipSave() {
    const tx = clips.filter((c) => c.text);
    LS.set('dtClips', tx.filter((c) => c.pin).map((c) => c.text));
    try { sessionStorage.setItem('sfc.clips', JSON.stringify(tx.filter((c) => !c.pin).map((c) => c.text))); } catch { /* voll */ }
    if (popEl?._clips) popEl._clips();
  }
  function clipAdd(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > CLIP_LEN) return;
    clipLoad();
    TCLIP.text = text;
    if (clips[0]?.text === text) return;
    const old = clips.find((c) => c.text === text);
    clips = [{ text, pin: old?.pin }, ...clips.filter((c) => c !== old)];
    clipTrim();
  }
  function clipAddImage(blob) {
    clipLoad();
    clips.unshift({ blob, url: URL.createObjectURL(blob), at: new Date() });
    clips.filter((c) => c.blob).slice(5).forEach((c) => { URL.revokeObjectURL(c.url); clips.splice(clips.indexOf(c), 1); });
    clipTrim();
  }
  function clipTrim() { const loose = clips.filter((c) => !c.pin); if (loose.length > CLIP_N) clips = clips.filter((c) => c.pin || loose.indexOf(c) < CLIP_N); clipSave(); }
  const secret = (x) => x && x.tagName === 'INPUT' && x.type === 'password';
  function clipCatch(e) {
    const a = e.target?.nodeType === 1 ? e.target : document.activeElement;
    if (secret(a) || secret(document.activeElement)) return;
    if (e.type === 'paste') { clipAdd(e.clipboardData?.getData('text/plain')); return; }
    const f = document.activeElement;
    clipAdd(f && /^(TEXTAREA|INPUT)$/.test(f.tagName) && f.selectionStart !== f.selectionEnd ? f.value.slice(f.selectionStart, f.selectionEnd) : String(getSelection()));
  }
  ['copy', 'cut', 'paste'].forEach((n) => document.addEventListener(n, clipCatch, true));
  function clipMenu(by) {
    const back = document.activeElement;            // dorthin zurück, damit Strg+V gleich passt
    const p = popup(by, 'dx-clip');
    if (!p) return;
    p.innerHTML = `<div class="ch"><strong>${t('Zwischenablage')}</strong><button data-a="edit" title="${t('Text eintippen oder an einen Rechner geben')}">TextClipboard</button><button data-a="clear" title="${t('Alles außer Angeheftetem löschen')}">${t('Leeren')}</button></div>
      <input type="text" spellcheck="false" placeholder="${t('Suchen …')}"><div class="cl"></div>`;
    const inp = $('input', p), box = $('.cl', p);
    const use = async (c) => {
      popClose();
      if (c.blob) { try { await copyImage(c.blob); toast(t('Kopiert – mit Strg+V einfügen'), 'ok'); } catch (e) { shotWin(c.blob, e.message); } return; }
      termCopy(c.text);
      if (back && back !== document.body && back.isConnected) back.focus({ preventScroll: true });
      toast(t('Kopiert – mit Strg+V einfügen'), 'ok');
    };
    const fill = p._clips = () => {
      const q = inp.value.toLowerCase();
      const list = clipLoad().filter((c) => !q || (c.text || t('Bildschirmfoto')).toLowerCase().includes(q));
      box.innerHTML = list.length ? '' : `<div class="cx">${q ? t('Nichts gefunden') : t('Noch leer. Hier erscheint jeder Text, der in SSH File Copy kopiert oder eingefügt wird.')}</div>`;
      for (const c of [...list].sort((a, b) => !!b.pin - !!a.pin)) {
        const r = el(`<div class="ce${c.pin ? ' pin' : ''}"><button class="ct"></button>${c.text ? `<button class="cp" title="${t('Anheften (bleibt dauerhaft in diesem Browser gespeichert)')}">${svg('star')}</button>` : ''}<button class="cd" title="${t('Löschen')}">${svg('close')}</button></div>`);
        const b = $('.ct', r);
        if (c.blob) b.innerHTML = `<img src="${c.url}" alt=""> ${t('Bildschirmfoto')} ${c.at.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' })}`;
        else { b.textContent = c.text.trim().replace(/\s+/g, ' ').slice(0, 160); b.title = c.text.slice(0, 1500); }
        b.onclick = () => use(c);
        if (c.text) $('.cp', r).onclick = () => { c.pin = !c.pin; clipSave(); };
        $('.cd', r).onclick = () => { if (c.url) URL.revokeObjectURL(c.url); clips = clips.filter((x) => x !== c); clipSave(); };
        box.appendChild(r);
      }
    };
    inp.oninput = fill;
    inp.onkeydown = (e) => { if (e.key === 'Enter') $('.ct', box)?.click(); };
    $('[data-a=edit]', p).onclick = () => { popClose(); clipWin(); };
    $('[data-a=clear]', p).onclick = () => { clips.filter((c) => c.url).forEach((c) => URL.revokeObjectURL(c.url)); clips = clips.filter((c) => c.pin); clipSave(); };
    fill();
    inp.focus();
  }

  // ---------------------------------------------------------------- Bildschirmfoto
  // Der Browser verrät einer Seite ihr eigenes Bild nicht. Deshalb wird die Seite nachgebaut: Kopie des Dokuments mit
  // allen Stilen und Bildern als SVG (foreignObject), daraus ein PNG. Fremde Rahmen (PDF) bleiben dabei leer.
  const toData = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
  async function shoot() {
    const memo = new Map();
    const data = (u) => {
      if (/^data:/.test(u)) return Promise.resolve(u);
      if (!memo.has(u)) memo.set(u, fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status)))).then(toData).catch(() => ''));
      return memo.get(u);
    };
    const W = innerWidth, H = innerHeight, root = document.documentElement;
    const clone = root.cloneNode(true);
    const a = root.querySelectorAll('*'), b = clone.querySelectorAll('*'), wait = [], drop = [], moves = [];
    a.forEach((x, i) => {
      const y = b[i], tag = x.tagName;
      if (/^(SCRIPT|LINK|STYLE|META|TITLE|NOSCRIPT)$/.test(tag) || x.id === 'toasts') { drop.push(y); return; }
      const bi = x.style?.backgroundImage, m = bi && /^url\("?(?!"?data:)(.+?)"?\)$/.exec(bi);
      if (m) wait.push(data(m[1]).then((d) => { y.style.backgroundImage = d ? `url("${d}")` : 'none'; }));
      if (x.scrollTop || x.scrollLeft) moves.push([x, y]);
      if (tag === 'IMG') { y.removeAttribute('loading'); if (x.complete && x.naturalWidth) wait.push(data(x.src).then((d) => y.setAttribute('src', d))); else y.removeAttribute('src'); return; }
      if (tag === 'CANVAS' || tag === 'VIDEO' || tag === 'IFRAME') {
        const cs = getComputedStyle(x), r = document.createElement(tag === 'IFRAME' ? 'div' : 'img');
        r.className = x.className;
        r.style.cssText = `position:${cs.position};left:${cs.left};top:${cs.top};width:${cs.width};height:${cs.height};flex:${cs.flex};object-fit:${tag === 'VIDEO' ? 'contain' : 'fill'};background:${tag === 'IFRAME' ? '#ffffff' : 'none'}`;
        if (x.hidden) r.hidden = true;
        if (tag === 'CANVAS') { try { r.src = x.toDataURL('image/png'); } catch { /* geschützt */ } }
        if (tag === 'VIDEO' && x.videoWidth) { const c = document.createElement('canvas'); c.width = x.videoWidth; c.height = x.videoHeight; try { c.getContext('2d').drawImage(x, 0, 0); r.src = c.toDataURL('image/jpeg', 0.9); } catch { /* geschützt */ } }
        y.replaceWith(r);
        return;
      }
      if (tag === 'INPUT') { y.setAttribute('value', x.type === 'password' ? '•'.repeat(x.value.length) : x.value); y.toggleAttribute('checked', x.checked); }
      if (tag === 'SELECT') [...y.options].forEach((o, n) => o.toggleAttribute('selected', n === x.selectedIndex));
      if (tag === 'TEXTAREA') {
        // Text als Block in genau derselben Darstellung, damit auch die Rollposition stimmt
        const cs = getComputedStyle(x), r = document.createElement('div'), inner = document.createElement('div');
        for (const k of ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'padding', 'margin', 'border', 'borderRadius', 'background', 'color', 'font', 'letterSpacing', 'tabSize', 'flex', 'opacity', 'boxSizing', 'zIndex']) r.style[k] = cs[k];
        r.style.webkitTextFillColor = cs.webkitTextFillColor;
        r.style.overflow = 'hidden';
        inner.style.cssText = `white-space:${cs.whiteSpace === 'pre' || x.wrap === 'off' ? 'pre' : 'pre-wrap'};overflow-wrap:anywhere;margin:${-x.scrollTop}px 0 0 ${-x.scrollLeft}px`;
        inner.textContent = x.value || '';
        r.appendChild(inner);
        y.replaceWith(r);
      }
    });
    for (const [x, y] of moves) if (x.tagName !== 'TEXTAREA') for (const c of y.children) c.style.transform = `translate(${-x.scrollLeft}px, ${-x.scrollTop}px) ${c.style.transform}`;
    drop.forEach((x) => x.remove());
    let css = '';
    for (const s of document.styleSheets) { try { for (const r of s.cssRules) css += r.cssText + '\n'; } catch { /* fremdes Stylesheet */ } }
    await Promise.all(wait);
    const st = document.createElement('style');
    st.textContent = css + '\n*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }';
    clone.querySelector('head').appendChild(st);
    clone.style.width = W + 'px'; clone.style.height = H + 'px';
    const xml = new XMLSerializer().serializeToString(clone).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ' ');
    // :root meint im SVG das <svg>-Element: Design und Zoom gehören deshalb auch dorthin
    const src = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-theme="${esc(root.dataset.theme || '')}" style="${esc(root.style.cssText)}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xml}</foreignObject></svg>`;
    const im = new Image();
    await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error(t('Bildschirmfoto fehlgeschlagen'))); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src); });
    try { await im.decode(); } catch { /* schon geladen */ }
    await new Promise((ok) => setTimeout(ok, 60));     // eingebettete Bilder brauchen in manchen Browsern einen Moment
    const k = devicePixelRatio || 1, c = document.createElement('canvas');
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const g = c.getContext('2d');
    g.scale(k, k); g.drawImage(im, 0, 0, W, H);
    return c;
  }
  const png = (c) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error(t('Bildschirmfoto fehlgeschlagen')))), 'image/png'));
  // Bild in die Zwischenablage: über https/localhost direkt, sonst per SSH auf den PC, an dem der Browser läuft.
  async function copyImage(blob) {
    if (window.isSecureContext && navigator.clipboard?.write && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return ''; }
    const r = await fetch('api/clipboard/image', { method: 'POST', headers: { 'X-SFC': '1' }, body: blob });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || t('Fehler {n}', { n: r.status }));
    return d.host;
  }
  // Aufnahme als Canvas: ganze Oberfläche oder nur Fenster w; hide = Fenster, das nicht mit aufs Bild soll
  async function grab(w, hide) {
    const r = w?.getBoundingClientRect(), z = w?.style.zIndex;
    let c;
    if (hide) hide.style.opacity = 0;
    if (w && hide) w.style.zIndex = 2147480000;           // verdeckte Teile des Fensters mit aufnehmen
    try { c = await shoot(); } finally { if (hide) { hide.style.opacity = ''; if (w) w.style.zIndex = z; } }
    if (!r) return c;
    const k = c.width / innerWidth, x = Math.max(0, r.left), y = Math.max(0, r.top), d = document.createElement('canvas');
    d.width = Math.round((Math.min(innerWidth, r.right) - x) * k); d.height = Math.round((Math.min(innerHeight, r.bottom) - y) * k);
    d.getContext('2d').drawImage(c, -Math.round(x * k), -Math.round(y * k));
    return d;
  }
  let busy = false;
  async function shot(what = 'all', wait = 0) {
    if (busy) return;
    busy = true;
    popClose(); hideCtx();
    try {
      for (let n = wait; n > 0; n--) { status(t('Bildschirmfoto in {n} s', { n })); toast(t('Bildschirmfoto in {n} s', { n })); await new Promise((ok) => setTimeout(ok, 1000)); }
      const c = await grab(what === 'win' ? DT.activeWin() : null);
      const blob = await png(c);
      document.body.appendChild(el('<div class="dx-flash"></div>'));
      setTimeout(() => document.querySelector('.dx-flash')?.remove(), 350);
      clipAddImage(blob);
      try {
        const h = await copyImage(blob);
        toast(h ? t('Bildschirmfoto liegt in der Zwischenablage von {h}', { h }) : t('Bildschirmfoto liegt in der Zwischenablage'), 'ok');
      } catch (e) { shotWin(blob, e.message); }
    } catch (e) { toast(e.message, 'err'); } finally { busy = false; }
  }
  function shotWin(blob, why) {
    const url = URL.createObjectURL(blob);
    const name = () => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `Bildschirmfoto_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.png`; };
    const { el: w } = floatWin({
      title: t('Bildschirmfoto'), icon: 'camera', cls: 'fw-shot', w: 720, onClose: () => URL.revokeObjectURL(url),
      body: `${why ? `<div class="fw-msg err"></div><div class="fw-msg">${t('Rechtsklick auf das Bild → „Bild kopieren“ legt es in jedem Fall in die Zwischenablage.')}</div>` : ''}<div class="sh"><img src="${url}" alt=""></div>
        <div class="fw-foot"><button class="btn" data-a="host">${t('Auf einem Rechner speichern …')}</button><button class="btn" data-a="save">${t('Herunterladen')}</button><span class="fw-sp"></span><button class="btn primary" data-a="copy">${t('In die Zwischenablage')}</button></div>`,
    });
    if (why) $('.fw-msg.err', w).textContent = t('Automatisch kopieren ging nicht: {e}', { e: why });
    $('[data-a=copy]', w).onclick = async () => { try { const h = await copyImage(blob); toast(h ? t('Bildschirmfoto liegt in der Zwischenablage von {h}', { h }) : t('Bildschirmfoto liegt in der Zwischenablage'), 'ok'); } catch (e) { toast(e.message, 'err'); } };
    $('[data-a=save]', w).onclick = () => { const a = document.createElement('a'); a.href = url; a.download = name(); document.body.appendChild(a); a.click(); a.remove(); };
    $('[data-a=host]', w).onclick = async () => {
      const r = await filePick({ title: t('Bildschirmfoto speichern'), host: DT.host(), dir: '', name: name(), mode: 'save' });
      if (r) uploadFiles(r.host, dirname(r.path), [{ file: new File([blob], basename(r.path), { type: 'image/png' }), rel: basename(r.path) }]);
    };
  }
  const shotMenu = (e) => popMenu(e, [['camera', t('Ganzer Desktop'), () => shot()], ['winmax', t('Nur das aktive Fenster'), () => shot('win')], ['history', t('In 5 Sekunden (z. B. für offene Menüs)'), () => shot('all', 5)]]);

  return { ico, img, fileIcon, deskIcon, iconPick, look, enter, applyStyle, calendar, clipAdd, clipMenu, shot, shotMenu, popClose, grab, styleBox };
})();
