/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/deskapps.js – Programme des virtuellen Desktops, jedes in einem eigenen Fenster:
 *   Bildbetrachter, PDF-Anzeige, Mediaplayer (Videos/Musik) und Browser.
 * DA.open(pane, entry) entscheidet nach der Dateiendung; DA.browser(url) öffnet den Browser.
 * Der Browser ist ein Chromium auf dem Server (/api/term/browser): hier kommen Bilder an, Maus und Tastatur
 * gehen zurück. Fehlt Chromium, zeigt ein einfacher Rahmen die Seiten, die sich einbetten lassen.
 */
Object.assign(P, {
  globe: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.92 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14C4.1 13.36 4 12.69 4 12s.1-1.36.26-2h3.38c-.08.66-.14 1.32-.14 2s.06 1.34.14 2H4.26zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.987 7.987 0 0 1 5.08 16zm2.95-8H5.08a7.987 7.987 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8.03 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66c-.09-.66-.16-1.32-.16-2s.07-1.35.16-2h4.68c.09.65.16 1.32.16 2s-.07 1.34-.16 2zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14c.08-.66.14-1.32.14-2s-.06-1.34-.14-2h3.38c.16.64.26 1.31.26 2s-.1 1.36-.26 2h-3.38z',
  image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  film: 'M4 6.47L5.76 10H20v8H4V6.47M22 4h-4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4z',
  music: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
  pdf: 'M20 2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8.5 7.5c0 .83-.67 1.5-1.5 1.5H9v2H7.5V7H10c.83 0 1.5.67 1.5 1.5v1zm5 2c0 .83-.67 1.5-1.5 1.5h-2.5V7H15c.83 0 1.5.67 1.5 1.5v3zm4-3H19v1h1.5V11H19v2h-1.5V7h3v1.5zM9 9.5h1v-1H9v1zM4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm10 5.5h1v-3h-1v3z',
  vol: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  mute: 'M3 9v6h4l5 5V4L7 9H3zm16.5 3l2.5-2.5-1.4-1.4-2.5 2.5-2.5-2.5-1.4 1.4 2.5 2.5-2.5 2.5 1.4 1.4 2.5-2.5 2.5 2.5 1.4-1.4z',
  prev: 'M6 6h2v12H6zm3.5 6l8.5 6V6z',
  next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  rotate: 'M15.55 5.55L11 1v3.07C7.06 4.56 4 7.92 4 12s3.05 7.44 7 7.93v-2.02c-2.84-.48-5-2.94-5-5.91s2.16-5.43 5-5.91V10l4.55-4.45zM19.93 11a7.906 7.906 0 0 0-1.62-3.89l-1.42 1.42c.54.75.88 1.6 1.02 2.47h2.02zM13 17.9v2.02c1.39-.17 2.74-.71 3.9-1.61l-1.44-1.44c-.75.54-1.59.89-2.46 1.03zm3.89-2.42l1.42 1.41c.9-1.16 1.45-2.5 1.62-3.89h-2.02c-.14.87-.48 1.72-1.02 2.48z',
  subs: 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zM4 12h4v2H4v-2zm10 6H4v-2h10v2zm6 0h-4v-2h4v2zm0-4H10v-2h10v2z',
});
const DA = (() => {
  const VIDEO = /\.(mp4|m4v|webm|ogv|mkv|avi|mov|wmv|flv|mpe?g|m2ts|mts|ts|vob|3gp|divx)$/i;
  const AUDIO = /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|wma|aiff?|ac3)$/i;
  const fileUrl = (f, inline = 1) => 'api/download?' + qs({ host: f.host, path: f.full, ...(inline ? { inline: 1 } : {}) });
  const save = (href, name = '') => { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  const btn = (a, ic, title) => `<button data-a="${a}" title="${title}">${svg(ic)}</button>`;
  const on = (root, a, fn) => root.querySelectorAll(`[data-a="${a}"]`).forEach((b) => (b.onclick = fn));
  // Gleichartige Dateien des Ordners in der angezeigten Reihenfolge (zum Blättern)
  const folder = (p, rx) => p.visible.filter((x) => !x.dir && rx.test(x.name)).map((x) => ({ host: p.host, name: x.name, full: x.full }));

  function open(p, e) {
    const n = e.name, f = { host: p.host, name: n, full: e.full };
    // .ts ist meist TypeScript: nur große Dateien sind Fernsehaufnahmen
    if (/\.ts$/i.test(n) && !(e.size > 2e6)) return false;
    if (IMG_RX.test(n)) imageWin(folder(p, IMG_RX), f);
    else if (/\.pdf$/i.test(n)) pdfWin(f);
    else if (VIDEO.test(n) || AUDIO.test(n)) playerWin(folder(p, VIDEO.test(n) ? VIDEO : AUDIO), f, folder(p, /\.(srt|vtt)$/i));
    else return false;
    return true;
  }

  // ---------------------------------------------------------------- Bildbetrachter
  function imageWin(list, f) {
    let i = Math.max(0, list.findIndex((x) => x.full === f.full)), z = 0, x = 0, y = 0, rot = 0, W = 0, H = 0;     // z = 0: einpassen
    const { el: w } = floatWin({
      title: f.name, icon: 'image', cls: 'fw-app fw-img', w: 900,
      body: `<div class="iv-stage"><img alt="" draggable="false"><div class="iv-msg"></div><button class="iv-nav l" data-a="prev" title="${t('Vorheriges Bild')}">${svg('back')}</button><button class="iv-nav r" data-a="next" title="${t('Nächstes Bild')}">${svg('fwd')}</button></div>
        <div class="da-bar"><span class="iv-info"></span><span class="fw-sp"></span>${btn('out', 'minus', t('Kleiner'))}<button data-a="fit" class="iv-z" title="${t('Einpassen / Originalgröße')}"></button>${btn('in', 'plus', t('Größer'))}<i></i>
        ${btn('rot', 'rotate', t('Drehen'))}${btn('show', 'slides', t('Diaschau'))}${btn('wall', 'desktop', t('Als Desktop-Hintergrund'))}${btn('dl', 'download', t('Herunterladen'))}</div>`,
    });
    DT.place(w, null, 900, 620);
    const st = $('.iv-stage', w), img = $('img', w), msg = $('.iv-msg', w);
    const fit = () => { const s = rot % 180 ? [H, W] : [W, H]; return Math.min(1, st.clientWidth / s[0], st.clientHeight / s[1]) || 1; };
    const cur = () => z || fit();
    const draw = () => {
      const s = cur(), bw = (rot % 180 ? H : W) * s, bh = (rot % 180 ? W : H) * s;
      const mx = Math.max(0, (bw - st.clientWidth) / 2), my = Math.max(0, (bh - st.clientHeight) / 2);
      x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
      img.style.width = W + 'px'; img.style.height = H + 'px';
      img.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rot}deg) scale(${s})`;
      st.classList.toggle('pan', mx + my > 0);
      $('.iv-z', w).textContent = Math.round(s * 100) + ' %';
    };
    // Zoom um den Punkt (px, py) relativ zur Mitte
    const zoom = (k, px = 0, py = 0) => { const a = cur(), b = Math.max(0.02, Math.min(20, a * k)); z = b; x = px - ((px - x) * b) / a; y = py - ((py - y) * b) / a; draw(); };
    const show = (n) => {
      i = (n + list.length) % list.length;
      z = x = y = rot = 0;
      const g = list[i];
      $('.fw-title', w).textContent = g.name;
      msg.textContent = t('lade …'); img.style.visibility = 'hidden';
      img.onload = () => { W = img.naturalWidth || 600; H = img.naturalHeight || 600; msg.textContent = ''; img.style.visibility = ''; $('.iv-info', w).textContent = `${W} × ${H}  ·  ${i + 1} / ${list.length}`; draw(); };
      img.onerror = () => { msg.textContent = t('Bild lässt sich nicht anzeigen'); };
      img.src = fileUrl(g);
    };
    if (list.length < 2) w.querySelectorAll('.iv-nav').forEach((b) => (b.hidden = true));
    on(w, 'prev', () => show(i - 1)); on(w, 'next', () => show(i + 1));
    on(w, 'in', () => zoom(1.25)); on(w, 'out', () => zoom(0.8));
    const toggle = () => { z = z || fit() === 1 ? 0 : 1; x = y = 0; draw(); };
    on(w, 'fit', toggle);
    on(w, 'rot', () => { rot = (rot + 90) % 360; draw(); });
    on(w, 'dl', () => save(fileUrl(list[i], 0)));
    on(w, 'wall', () => { DT.setWall({ host: list[i].host, path: list[i].full }); toast(t('Als Hintergrund gesetzt'), 'ok'); });
    on(w, 'show', () => { const g = list[i]; slideshowPane({ host: g.host, visible: list }, g.full); });
    st.addEventListener('wheel', (e) => { e.preventDefault(); const r = st.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2); }, { passive: false });
    st.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) toggle(); });
    st.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      const sx = e.clientX - x, sy = e.clientY - y, x0 = e.clientX;
      st.setPointerCapture(e.pointerId);
      st.onpointermove = (ev) => { x = ev.clientX - sx; y = ev.clientY - sy; draw(); };
      st.onpointerup = st.onpointercancel = (ev) => {
        st.onpointermove = st.onpointerup = st.onpointercancel = null;
        const d = ev.clientX - x0;       // Wischen blättert, solange das Bild ganz zu sehen ist
        if (e.pointerType === 'touch' && !st.classList.contains('pan') && Math.abs(d) > 60 && list.length > 1) show(i + (d < 0 ? 1 : -1));
      };
    });
    w.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: () => show(i - 1), ArrowRight: () => show(i + 1), ' ': () => show(i + 1), '+': () => zoom(1.25), '-': () => zoom(0.8), 0: () => { z = 0; draw(); }, 1: () => { z = 1; draw(); }, r: () => { rot = (rot + 90) % 360; draw(); } }[e.key];
      if (k && !e.ctrlKey && !e.altKey) { e.preventDefault(); k(); }
    });
    new ResizeObserver(() => W && draw()).observe(st);
    show(i);
    w.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- PDF
  function pdfWin(f) {
    const { el: w } = floatWin({
      title: f.name, icon: 'pdf', cls: 'fw-app fw-pdf', w: 860,
      head: `<button class="fw-ib" data-a="ext" title="${t('In neuem Browser-Tab öffnen')}">${svg('ext')}</button><button class="fw-ib" data-a="dl" title="${t('Herunterladen')}">${svg('download')}</button>`,
      body: navigator.pdfViewerEnabled === false
        ? `<div class="da-none">${t('Dieser Browser hat keine eingebaute PDF-Anzeige.')}<button class="btn primary" data-a="dl">${t('Herunterladen')}</button></div>`
        : `<iframe src="${esc(fileUrl(f))}" title="PDF"></iframe>`,
    });
    DT.place(w, null, 860, 720);
    on(w, 'ext', () => window.open(fileUrl(f), '_blank', 'noopener'));
    on(w, 'dl', () => save(fileUrl(f, 0)));
  }
  // Klick in einen Rahmen (PDF, einfacher Browser) kommt hier nicht an: über den Fokus erkennen und Fenster vorholen
  addEventListener('blur', () => setTimeout(() => { const a = document.activeElement, w = a?.tagName === 'IFRAME' && a.closest('.fw-app'); if (w) areaFront(w); }, 0));

  // ---------------------------------------------------------------- Mediaplayer
  const clock = (s) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  // SRT/VTT → [{a, b, txt}]
  const parseSubs = (txt) => txt.replace(/\r/g, '').split(/\n\n+/).map((blk) => {
    const m = blk.match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)\s*-->\s*(?:(\d+):)?(\d+):(\d+)[.,](\d+).*\n([\s\S]*)/);
    const s = (k) => (+m[k] || 0) * 3600 + +m[k + 1] * 60 + +m[k + 2] + +m[k + 3].padEnd(3, '0').slice(0, 3) / 1000;
    return m && { a: s(1), b: s(5), txt: m[9].replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim() };
  }).filter(Boolean);

  function playerWin(list, f, subFiles) {
    let i = Math.max(0, list.findIndex((x) => x.full === f.full));
    let info = null, mode = 'direct', base = 0, aud = 0, subs = [], subName = '', seeking = false, run = 0, srcNo = 0, hideT = 0;
    const music = AUDIO.test(f.name);
    const { el: w } = floatWin({
      title: f.name, icon: music ? 'music' : 'film', cls: 'fw-app fw-play' + (music ? ' music' : ''), w: 880, esc: false,
      body: `<div class="mp"><div class="mp-stage"><video playsinline></video><div class="mp-cover">${svg('music')}<span></span></div><div class="mp-sub"></div><div class="mp-msg"></div></div>
        <div class="mp-ctl"><div class="mp-seek"><span class="c">0:00</span><input type="range" min="0" max="1" step="any" value="0"><span class="d">0:00</span></div>
        <div class="da-bar">${btn('play', 'play', t('Wiedergabe / Pause (Leertaste)'))}${btn('prev', 'prev', t('Vorherige Datei'))}${btn('stop', 'stop', t('Stopp'))}${btn('next', 'next', t('Nächste Datei'))}<i></i><button data-a="-10" title="${t('10 Sekunden zurück (←)')}">−10</button><button data-a="+10" title="${t('10 Sekunden vor (→)')}">+10</button>
        <span class="fw-sp"></span><button data-a="rate" title="${t('Geschwindigkeit')}">1×</button>${btn('audio', 'music', t('Tonspur'))}${btn('subs', 'subs', t('Untertitel'))}${btn('mute', 'vol', t('Ton aus/an (M)'))}<input class="mp-vol" type="range" min="0" max="1" step="0.02" title="${t('Lautstärke')}">${btn('full', 'fullscreen', t('Vollbild (F)'))}</div></div></div>`,
      onClose: () => { run++; v.removeAttribute('src'); v.load(); },
    });
    DT.place(w, null, music ? 520 : 880, music ? 300 : 580);
    const v = $('video', w), msg = $('.mp-msg', w), sk = $('.mp-seek input', w), vol = $('.mp-vol', w), box = $('.mp', w);
    v.volume = vol.value = LS.get('mpVol', 1);
    const dur = () => (info && info.dur) || (isFinite(v.duration) ? v.duration : 0);
    const now = () => base + (v.currentTime || 0);
    const src = async (at, play = true) => {
      const g = list[i], my = ++srcNo, r = run;
      msg.textContent = t('lade …');
      let how = mode;
      if (mode === 'copy' && at > 0) {
        // Unverändert geht es nur ab einem Schlüsselbild; liegt es zu weit zurück, wird ab der Stelle umgerechnet
        let k = null;
        try { k = (await api('media/key?' + qs({ host: g.host, path: g.full, t: at, start: info.start }))).t; } catch { /* umrechnen */ }
        if (my !== srcNo || r !== run) return;
        if (k !== null && k <= at + 0.5 && at - k < 2) at = k; else how = 'enc';
      }
      base = mode === 'direct' ? 0 : at;
      v.src = mode === 'direct' ? fileUrl(g) : 'api/media/stream?' + qs({ host: g.host, path: g.full, t: at.toFixed(3), a: aud, v: how });
      if (mode === 'direct' && at) v.currentTime = at;
      v.playbackRate = v.defaultPlaybackRate;
      if (play) v.play().catch(() => {});
    };
    const seek = (s) => { s = Math.max(0, Math.min((dur() || s + 1) - 0.5, s)); if (mode === 'direct') { v.currentTime = s; paint(); } else src(s, !v.paused || v.ended); };
    // Was der Browser selbst abspielt, geht direkt; sonst rechnet ffmpeg um (nur den Ton oder auch das Bild)
    const choose = () => {
      const g = list[i], a = info.a[aud], okA = !a || ['aac', 'mp3', 'opus', 'vorbis', 'flac'].includes(a.codec) || (music && /\.wav$/i.test(g.name));
      const c = info.v && info.v.codec, h264 = c === 'h264' && /^yuvj?420p$/.test(info.v.pix) && !/^(tt|bb|tb|bt)$/.test(info.v.field || '');
      const okV = !info.v || h264 || c === 'vp8' || c === 'vp9' || (c === 'av1' && v.canPlayType('video/mp4; codecs="av01.0.05M.08"'));
      if (!aud && okA && okV && /\.(mp4|m4v|mov|webm|ogv|mp3|ogg|oga|opus|wav|flac|m4a|aac)$/i.test(g.name)) return 'direct';
      return h264 ? 'copy' : 'enc';
    };
    const load = async (n) => {
      const my = ++run;
      i = (n + list.length) % list.length;
      const g = list[i];
      $('.fw-title', w).textContent = $('.mp-cover span', w).textContent = g.name;
      info = null; aud = 0; subs = []; subName = ''; base = 0;
      v.removeAttribute('src'); v.load();
      msg.textContent = t('lade …');
      let r;
      try { r = await api('media/info?' + qs({ host: g.host, path: g.full })); } catch { r = { ok: false }; }
      if (my !== run) return;
      info = r.ok ? r : null;
      mode = info ? choose() : 'direct';
      $('[data-a=audio]', w).hidden = !info || info.a.length < 2;
      const mine = subFor();
      $('[data-a=subs]', w).hidden = !mine.length;
      if (mine[0]) loadSub(mine[0]);
      src(0);
      paint();
    };
    const subFor = () => { const stem = list[i].name.replace(/\.[^.]+$/, '').toLowerCase(); return subFiles.filter((s) => s.name.toLowerCase().startsWith(stem)); };
    const loadSub = async (s) => { const my = run; subs = []; subName = s ? s.name : ''; if (!s) return; try { const d = await api('read?' + qs({ host: s.host, path: s.full })); if (my === run) subs = parseSubs(d.text); } catch (e) { toast(e.message, 'err'); } };
    const paint = () => {
      const n = now(), d = dur();
      if (!seeking) { sk.max = d || 1; sk.value = n; $('.c', w).textContent = clock(n); sk.style.setProperty('--p', (d ? (n / d) * 100 : 0) + '%'); }
      $('.d', w).textContent = clock(d);
      $('.mp-sub', w).textContent = subs.filter((s) => n >= s.a && n <= s.b).map((s) => s.txt).join('\n');
    };
    v.ontimeupdate = paint; v.onloadedmetadata = paint;
    v.onplaying = v.oncanplay = () => { msg.textContent = ''; };
    v.onwaiting = () => { msg.textContent = t('lade …'); };
    v.onplay = v.onpause = () => { const b = $('[data-a=play]', w), ic = v.paused ? 'play' : 'pause'; b.innerHTML = svg(ic); };
    v.onended = () => { if (mode !== 'direct' && dur() - now() > 5) return; if (music && i + 1 < list.length) load(i + 1); };
    v.onerror = () => {
      if (!v.getAttribute('src')) return;
      const at = now();
      if (info && mode !== 'enc') { mode = mode === 'direct' && info.v && info.v.codec === 'h264' ? 'copy' : 'enc'; src(at); return; }
      msg.textContent = info ? t('Datei lässt sich nicht abspielen') : t('Dieses Format braucht ffmpeg auf dem Server (apt install ffmpeg).');
    };
    const play = () => { if (!v.getAttribute('src')) load(i); else if (v.ended && mode !== 'direct') src(0); else if (v.paused) v.play().catch(() => {}); else v.pause(); };
    const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else box.requestFullscreen?.().catch(() => {}); };
    const mute = () => { v.muted = !v.muted; };
    v.onvolumechange = () => { $('[data-a=mute]', w).innerHTML = svg(v.muted || !v.volume ? 'mute' : 'vol'); vol.value = v.muted ? 0 : v.volume; LS.set('mpVol', v.volume); };
    on(w, 'play', play); on(w, 'prev', () => load(i - 1)); on(w, 'next', () => load(i + 1));
    on(w, 'stop', () => { run++; v.removeAttribute('src'); v.load(); base = 0; msg.textContent = ''; paint(); });
    on(w, '-10', () => seek(now() - 10)); on(w, '+10', () => seek(now() + 10));
    on(w, 'mute', mute); on(w, 'full', full);
    on(w, 'rate', (e) => popMenu(e, [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => ['play', r + '×', () => { v.defaultPlaybackRate = v.playbackRate = r; $('[data-a=rate]', w).textContent = r + '×'; }])));
    on(w, 'audio', (e) => popMenu(e, info.a.map((a, n) => [n === aud ? 'play' : 'music', [`${n + 1}`, a.lang, a.title, a.codec, a.ch && a.ch + ' ch'].filter(Boolean).join(' · '), () => { const at = now(); aud = n; mode = choose(); src(at); }])));
    on(w, 'subs', (e) => popMenu(e, [[subName ? 'subs' : 'play', t('Keine Untertitel'), () => loadSub(null)], ...subFor().map((s) => [s.name === subName ? 'play' : 'subs', s.name, () => loadSub(s)])]));
    sk.oninput = () => { seeking = true; $('.c', w).textContent = clock(+sk.value); sk.style.setProperty('--p', (sk.value / sk.max) * 100 + '%'); };
    sk.onchange = () => { seeking = false; seek(+sk.value); };
    vol.oninput = () => { v.muted = false; v.volume = +vol.value; };
    $('.mp-stage', w).addEventListener('click', play);
    $('.mp-stage', w).addEventListener('dblclick', full);
    box.addEventListener('pointermove', () => { box.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(() => box.classList.add('idle'), 2500); });
    w.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const k = { ' ': play, ArrowLeft: () => seek(now() - 10), ArrowRight: () => seek(now() + 10), ArrowUp: () => { v.muted = false; v.volume = Math.min(1, v.volume + 0.05); }, ArrowDown: () => { v.volume = Math.max(0, v.volume - 0.05); }, m: mute, f: full, n: () => load(i + 1), p: () => load(i - 1) }[e.key];
      if (k) { e.preventDefault(); e.stopPropagation(); k(); }
    }, true);
    if (list.length < 2) w.querySelectorAll('[data-a=prev], [data-a=next]').forEach((b) => (b.disabled = true));
    w._focus = () => w.focus({ preventScroll: true });
    load(i);
    w._focus();
  }

  // ---------------------------------------------------------------- Browser
  const SEARCH = 'https://duckduckgo.com/?q=';
  function toUrl(s) {
    s = s.trim();
    if (/^https?:\/\//i.test(s)) return s;
    if (!/\s/.test(s) && (/^(localhost|\[[0-9a-f:]+\]|[^\s/.:?#]+(\.[^\s/.:?#]+)+)(:\d+)?([/?#].*)?$/i.test(s) || /^[\w-]+:\d+([/?#].*)?$/.test(s))) {
      const h = s.split(/[/?#]/)[0];
      return (/^(localhost|\[|\d+\.\d+\.\d+\.\d+)|^[\w-]+:\d+$|\.(local|lan|home|internal|box)(:\d+)?$/i.test(h) ? 'http://' : 'https://') + s;
    }
    return SEARCH + encodeURIComponent(s);
  }
  async function browser(url) {
    let real = false;
    try { real = (await api('browser')).ok; } catch { /* einfacher Rahmen */ }
    const tabs = [];
    let act = null, zoom = LS.get('brZoom', 1);
    const { el: w } = floatWin({
      title: 'Browser', icon: 'globe', cls: 'fw-app fw-br', w: 1080, esc: false,
      body: `<div class="br-tabs"><button data-a="new" title="${t('Neuer Tab')}">${svg('plus')}</button></div>
        <div class="br-bar">${btn('back', 'back', t('Zurück'))}${btn('fwd', 'fwd', t('Vor'))}${btn('reload', 'refresh', t('Neu laden'))}${btn('home', 'home', t('Startseite'))}
        <input type="text" spellcheck="false" autocomplete="off" placeholder="${t('Suchen oder Adresse eingeben')}">
        <button data-a="z" title="${t('Zoom zurücksetzen')}"></button>${btn('ext', 'ext', t('Im eigenen Browser öffnen (neuer Tab)'))}${btn('menu', 'vmore', t('Mehr'))}</div><div class="br-view"></div>`,
      onClose: () => { ro.disconnect(); mo.disconnect(); [...tabs].forEach((x) => x.kill()); },
    });
    DT.place(w, null, 1080, 700);
    w._urls = () => tabs.map((x) => x.url).filter((u) => /^https?:/i.test(u));
    w._newTab = (u) => newTab(u);
    const view = $('.br-view', w), addr = $('.br-bar input', w), strip = $('.br-tabs', w);
    const visible = () => !w.hidden && !w.classList.contains('ws-off') && !document.hidden;
    const scale = () => zoom * ZF();
    const bar = () => {
      if (!act) return;
      $('[data-a=back]', w).disabled = !act.back; $('[data-a=fwd]', w).disabled = !act.fwd;
      $('[data-a=reload]', w).innerHTML = svg(act.load ? 'close' : 'refresh');
      $('[data-a=z]', w).textContent = Math.round(zoom * 100) + ' %';
      $('[data-a=z]', w).hidden = zoom === 1;
      if (document.activeElement !== addr) addr.value = act.url;
      $('.fw-title', w).textContent = act.url ? act.title || act.url : 'Browser';
      for (const x of tabs) { x.tab.classList.toggle('on', x === act); x.tab.classList.toggle('load', !!x.load); $('span', x.tab).textContent = x.tab.title = x.title || x.url || t('Neuer Tab'); }
    };
    const activate = (x) => {
      act = x;
      tabs.forEach((y) => { y.box.hidden = y !== x; y.sync(); });
      bar();
      if (x.url) x.focus(); else addr.focus({ preventScroll: true });
    };
    const setZoom = (z) => { zoom = Math.max(0.5, Math.min(3, Math.round(z * 10) / 10)); LS.set('brZoom', zoom); tabs.forEach((x) => x.sync(true)); bar(); };

    function newTab(start, target) {
      const x = { url: '', title: '', back: false, fwd: false, load: false };
      x.tab = document.createElement('div');
      x.tab.className = 'br-tab';
      x.tab.innerHTML = `<span></span><button title="${t('Tab schließen')}">${svg('close')}</button>`;
      strip.insertBefore(x.tab, $('[data-a=new]', strip));
      x.box = document.createElement('div');
      x.box.className = 'br-page';
      x.box.innerHTML = `<div class="br-ov"></div>`;
      view.appendChild(x.box);
      const ov = $('.br-ov', x.box);
      x.over = (html) => { ov.innerHTML = html || ''; ov.hidden = !html; };
      x.tab.onclick = () => activate(x);
      x.tab.onauxclick = (e) => { if (e.button === 1) close(x); };
      $('button', x.tab).onclick = (e) => { e.stopPropagation(); close(x); };
      const home = () => {
        x.over(`<div class="br-home"><h2>${svg('globe')} Browser</h2><p>${real ? t('Adresse oder Suchbegriff oben eingeben.') : t('Auf dem Server fehlt Chromium: Es lassen sich nur Seiten anzeigen, die das Einbetten erlauben. Für alle Seiten auf dem Server „apt install chromium“ ausführen.')}</p><div class="br-links"></div></div>`);
        for (const l of S.links.filter((k) => /^https?:/i.test(k.url))) { const b = document.createElement('button'); b.innerHTML = svg('ext') + '<span></span>'; $('span', b).textContent = l.name; b.title = l.url; b.onclick = () => x.go(l.url); $('.br-links', ov).appendChild(b); }
      };
      (real ? remoteTab : frameTab)(x, target);
      x.home = () => { home(); x.url = x.title = ''; bar(); addr.focus({ preventScroll: true }); };
      tabs.push(x);
      if (start) x.go(start); else if (!target) home(); else x.over('');
      activate(x);
      return x;
    }
    const close = (x) => {
      x.kill();
      const n = tabs.indexOf(x);
      if (n < 0) return;
      tabs.splice(n, 1); x.tab.remove(); x.box.remove();
      if (!tabs.length) w._close(); else if (act === x) activate(tabs[Math.min(n, tabs.length - 1)]); else bar();
    };

    // Ohne Chromium: normaler, abgeschotteter Rahmen
    function frameTab(x) {
      const fr = document.createElement('iframe');
      fr.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-same-origin');
      fr.referrerPolicy = 'no-referrer';
      x.box.prepend(fr);
      x.go = async (u) => {
        if (new URL(u).origin === location.origin) fr.setAttribute('sandbox', 'allow-forms');
        x.over(''); x.url = x.title = u; x.load = true; fr.src = 'about:blank'; bar();
        // Viele Seiten verbieten das Einbetten; der Browser zeigte dann nur seine eigene Fehlerseite
        const ok = await api('browser/embed?' + qs({ url: u })).then((d) => d.ok, () => true);
        if (x.url !== u) return;
        x.load = false; bar();
        if (ok) { fr.src = u; return; }
        x.over(`<div class="br-err"><h3>${t('Diese Seite erlaubt die Anzeige in einem Fenster nicht')}</h3><p>${esc(u)}</p><p>${t('Das legt die Webseite selbst fest. Mit Chromium auf dem Server („apt install chromium“) zeigt dieses Fenster auch solche Seiten.')}</p><button class="btn primary">${t('Im eigenen Browser öffnen (neuer Tab)')}</button></div>`);
        $('.br-ov button', x.box).onclick = () => window.open(u, '_blank', 'noopener');
      };
      x.nav = (a) => { if (a === 'reload' && x.url) fr.src = x.url; };
      x.focus = () => fr.focus(); x.sync = () => {}; x.kill = () => { fr.src = 'about:blank'; }; x.copy = x.paste = () => {};
    }

    // Mit Chromium auf dem Server: Bild auf einer Zeichenfläche, Eingaben über den WebSocket
    function remoteTab(x, target) {
      const cv = document.createElement('canvas'), ta = document.createElement('textarea'), ctx = cv.getContext('2d');
      ta.className = 'br-keys'; ta.setAttribute('autocapitalize', 'off'); ta.spellcheck = false;
      x.box.prepend(cv, ta);
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${location.pathname.replace(/[^/]*$/, '')}api/term/browser${target ? '?' + qs({ target }) : ''}`);
      ws.binaryType = 'arraybuffer';
      const queue = [];
      const send = (d) => { if (ws.readyState === 1 && x.ready) ws.send(JSON.stringify(d)); else if (ws.readyState < 2) queue.push(d); };
      let size = '', vis = null, chain = Promise.resolve(), ended = false;
      x.sync = (force) => {
        const v = act === x && visible();
        if (v && cv.parentNode.clientWidth) {
          const z = scale(), s = [Math.floor(x.box.clientWidth / z), Math.floor(x.box.clientHeight / z), Math.round(z * (devicePixelRatio || 1) * 100) / 100];
          if (force || s.join() !== size) { size = s.join(); send({ size: s }); }
        }
        if (v !== vis) { vis = v; send({ vis: v }); }
      };
      x.focus = () => ta.focus({ preventScroll: true });
      x.go = (u) => { x.over(''); x.url = u; x.title = ''; x.load = true; send({ go: u }); bar(); if (act === x) x.focus(); };
      x.nav = (a) => { x.over(''); send({ nav: a }); };
      x.kill = () => { ended = true; ws.close(); };
      x.copy = () => send({ copy: 1 });
      x.paste = async () => { try { send({ t: await clipRead() }); } catch { toast(t('Bitte Strg+V drücken (der Browser erlaubt den Zugriff nur über die Tastatur)')); } x.focus(); };
      const draw = async (buf) => {
        const id = new DataView(buf).getUint32(0);
        try {
          const b = await createImageBitmap(new Blob([new Uint8Array(buf, 4)], { type: 'image/jpeg' }));
          if (cv.width !== b.width || cv.height !== b.height) { cv.width = b.width; cv.height = b.height; }
          ctx.drawImage(b, 0, 0); b.close();
        } catch { /* beschädigtes Bild überspringen */ }
        if (id) send({ a: id });
      };
      ws.onclose = () => { if (!ended && tabs.includes(x)) { ended = true; x.load = false; x.over(`<div class="br-err"><h3>${t('Verbindung zum Browser getrennt')}</h3><button class="btn primary">${t('Neu laden')}</button></div>`); $('button', ov()).onclick = () => { const u = x.url; close2(x, u); }; bar(); } };
      const ov = () => $('.br-ov', x.box);
      const close2 = (o, u) => { newTab(u); close(o); };
      ws.onmessage = async (ev) => {
        if (typeof ev.data !== 'string') { chain = chain.then(() => draw(ev.data)); return; }
        const d = JSON.parse(ev.data);
        if (d.ready) { x.ready = true; queue.splice(0).forEach(send); }
        if ('title' in d) x.title = d.title === 'about:blank' ? '' : d.title;
        if ('url' in d && !d.err) { if (d.url !== 'about:blank') x.url = d.url; x.back = d.back; x.fwd = d.fwd; }
        if ('load' in d) x.load = d.load;
        if (d.cur) cv.style.cursor = d.cur;
        if (d.clip !== undefined) { if (d.clip) { TCLIP.text = d.clip; termCopy(d.clip); x.focus(); } }
        if (d.popup) newTab('', d.popup);
        if (d.dl !== undefined) { if (d.dl) save('api/browser/dl/' + d.dl, d.name); else toast(t('Download abgebrochen'), 'err'); }
        if (d.chooser) toast(t('Dateien hochladen geht in diesem Browser nicht – bitte die Seite im eigenen Browser öffnen'), 'err');
        if (d.crash) { x.load = false; x.over(`<div class="br-err"><h3>${t('Die Seite ist abgestürzt')}</h3></div>`); }
        if (d.fatal) { ended = true; x.load = false; x.over(`<div class="br-err"><h3>${t('Browser lässt sich nicht starten')}</h3><p>${esc(d.fatal)}</p></div>`); }
        else if (d.end && !ended) { ended = true; close(x); return; }
        if (d.err) {
          x.load = false;
          x.over(`<div class="br-err"><h3>${d.cert ? t('Zertifikat ist ungültig') : t('Seite lässt sich nicht öffnen')}</h3><p>${esc(d.url)}</p><p>${esc(d.err.replace('net::', ''))}</p>${d.cert ? `<p>${t('Bei eigenen Geräten im Heimnetz (z. B. Proxmox) ist das normal. Bei fremden Seiten besser abbrechen.')}</p><button class="btn">${t('Trotzdem öffnen')}</button>` : ''}</div>`);
          if (d.cert) $('button', ov()).onclick = () => { x.over(''); send({ cert: d.url }); };
        }
        if (d.select) popMenu(last, d.select.o.map(([txt, off], n) => [n === d.select.i ? 'play' : 'line', txt || ' ', () => { if (!off) send({ sel: n }); x.focus(); }]));
        if (d.dlg) dialog(d);
        bar();
      };
      const dialog = async (d) => {
        const h = x.title || x.url, m = `<p style="white-space:pre-wrap">${esc(d.msg || t('Seite verlassen? Eingaben gehen verloren.'))}</p>`;
        let ok = true, text = '';
        if (d.dlg === 'alert') await modal({ title: h, body: m, buttons: [{ label: 'OK', cls: 'primary', default: true, value: true }] });
        else if (d.dlg === 'prompt') { text = await prompt_(x.title || x.url, d.msg, d.def); ok = text !== null && text !== undefined; } else ok = !!(await confirm_(h, m, 'OK'));
        send({ dlg: ok, text });
        x.focus();
      };
      // --- Maus
      let last = { clientX: 0, clientY: 0 }, clicks = 0, down = 0, dpos = [0, 0], mvRaf = 0, touch = null;
      const mods = (e) => (e.getModifierState && e.getModifierState('AltGraph') ? 0 : (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0)) | (e.shiftKey ? 8 : 0);
      const pos = (e) => { const r = cv.getBoundingClientRect(), z = scale(); return [Math.round((e.clientX - r.x) / z), Math.round((e.clientY - r.y) / z)]; };
      const mouse = (type, e, b = 'none') => send({ m: [type, ...pos(e), b, e.buttons || 0, type === 'mouseMoved' ? 0 : clicks, mods(e)] });
      const BTN = ['left', 'middle'];
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        last = e;
        x.focus();
        if (e.button > 1) return;
        cv.setPointerCapture(e.pointerId);
        if (e.pointerType === 'touch') { touch = { x: e.clientX, y: e.clientY, mv: false }; return; }
        clicks = e.timeStamp - down < 450 && Math.hypot(e.clientX - dpos[0], e.clientY - dpos[1]) < 5 ? clicks + 1 : 1;
        down = e.timeStamp; dpos = [e.clientX, e.clientY];
        mouse('mousePressed', e, BTN[e.button]);
      });
      cv.addEventListener('pointermove', (e) => {
        last = e;
        if (touch) {
          const dx = touch.x - e.clientX, dy = touch.y - e.clientY;
          if (!touch.mv && Math.hypot(dx, dy) < 8) return;
          touch = { x: e.clientX, y: e.clientY, mv: true };
          send({ w: [...pos(e), dx / scale(), dy / scale(), 0] });
          return;
        }
        if (!mvRaf) mvRaf = requestAnimationFrame(() => { mvRaf = 0; mouse('mouseMoved', last, last.buttons & 1 ? 'left' : 'none'); });
      });
      cv.addEventListener('pointerup', (e) => {
        if (touch) { const tap = !touch.mv; touch = null; if (tap) { clicks = 1; mouse('mousePressed', { clientX: e.clientX, clientY: e.clientY, buttons: 1 }, 'left'); mouse('mouseReleased', e, 'left'); } return; }
        if (e.button > 1) return;
        if (mvRaf) { cancelAnimationFrame(mvRaf); mvRaf = 0; mouse('mouseMoved', e, 'left'); }
        mouse('mouseReleased', e, BTN[e.button]);
      });
      cv.addEventListener('pointercancel', () => { touch = null; });
      cv.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (e.ctrlKey) { setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1)); return; }
        const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 600 : 1;
        send({ w: [...pos(e), (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k, e.shiftKey ? 0 : e.deltaY * k, mods(e) & ~8] });
      }, { passive: false });
      cv.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        popMenu(e, [['back', t('Zurück'), () => x.nav('back')], ['fwd', t('Vor'), () => x.nav('fwd')], ['refresh', t('Neu laden'), () => x.nav('reload')], '-', ['copy', t('Kopieren'), x.copy], ['paste', t('Einfügen'), x.paste], '-', ['ext', t('Im eigenen Browser öffnen (neuer Tab)'), () => window.open(x.url, '_blank', 'noopener')]]);
      });
      // --- Tastatur (das unsichtbare Textfeld nimmt auch Umlaute, tote Tasten und Handy-Tastaturen an)
      const held = new Set();
      ta.addEventListener('keydown', (e) => {
        const c = (e.ctrlKey || e.metaKey) && !e.altKey, k = e.key.toLowerCase();
        if (e.isComposing || ['Dead', 'Process', 'Unidentified'].includes(e.key) || /^F1[12]$/.test(e.key)) return;
        e.stopPropagation();
        if (c && k === 'v') return;           // → paste
        const own = c && k === 'l' ? () => addr.select() : c && (k === '+' || k === '=') ? () => setZoom(zoom + 0.1) : c && k === '-' ? () => setZoom(zoom - 0.1) : c && k === '0' ? () => setZoom(1)
          : e.key === 'F5' || (c && k === 'r') ? () => x.nav('reload') : e.altKey && e.key === 'ArrowLeft' ? () => x.nav('back') : e.altKey && e.key === 'ArrowRight' ? () => x.nav('fwd') : c && k === 'c' ? x.copy : null;
        e.preventDefault();
        if (own) { own(); return; }
        if (c && k === 'x') x.copy();
        const m = mods(e), text = e.key === 'Enter' ? '\r' : e.key.length === 1 && !(m & 7) ? e.key : '';
        held.add(e.code);
        send({ k: [text ? 'keyDown' : 'rawKeyDown', e.key, e.code, e.keyCode, m, text, e.repeat] });
      });
      ta.addEventListener('keyup', (e) => { if (held.delete(e.code)) { e.stopPropagation(); send({ k: ['keyUp', e.key, e.code, e.keyCode, mods(e), '', false] }); } });
      const flush = () => { if (ta.value) { send({ t: ta.value }); ta.value = ''; } };
      ta.addEventListener('compositionend', flush);
      ta.addEventListener('input', (e) => { if (!e.isComposing) flush(); });
      ta.addEventListener('paste', (e) => { e.preventDefault(); const s = e.clipboardData.getData('text/plain'); if (s) send({ t: s }); });
    }

    on(w, 'new', () => newTab());
    on(w, 'back', () => act.nav('back')); on(w, 'fwd', () => act.nav('fwd')); on(w, 'reload', () => act.nav(act.load ? 'stop' : 'reload'));
    on(w, 'home', () => act.home()); on(w, 'z', () => setZoom(1));
    on(w, 'ext', () => { if (act.url) window.open(act.url, '_blank', 'noopener'); });
    on(w, 'menu', (e) => popMenu(e, [
      ['plus', t('Neuer Tab'), () => newTab()], ['globe', t('Neues Fenster'), () => browser()], '-',
      ['plus', t('Seite größer (Strg +)'), () => setZoom(zoom + 0.1)], ['minus', t('Seite kleiner (Strg −)'), () => setZoom(zoom - 0.1)],
      ...(real ? ['-', ['del', t('Browserdaten löschen …'), async () => {
        if (!(await confirm_(t('Browserdaten löschen'), `<p>${t('Alle Browserfenster werden geschlossen, Cookies, Anmeldungen und Verlauf des Desktop-Browsers gelöscht.')}</p>`, t('Löschen'), true))) return;
        document.querySelectorAll('.fw-br').forEach((b) => b._close());
        try { await api('browser', { method: 'DELETE' }); toast(t('Gelöscht'), 'ok'); } catch (err) { toast(err.message, 'err'); }
      }]] : []),
    ]));
    addr.addEventListener('focus', () => setTimeout(() => addr.select(), 0));
    addr.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && addr.value.trim()) { e.preventDefault(); const u = toUrl(addr.value); addr.blur(); act.go(u); }
      if (e.key === 'Escape') { addr.value = act.url; act.focus(); }
    });
    w._focus = () => { if (!act) return; if (act.url) act.focus(); else addr.focus({ preventScroll: true }); };
    let rt = 0;
    const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => act?.sync(), 80); });
    ro.observe(view);
    const mo = new MutationObserver(() => tabs.forEach((x) => x.sync()));
    mo.observe(w, { attributes: true, attributeFilter: ['hidden', 'class'] });
    document.addEventListener('visibilitychange', () => tabs.forEach((x) => x.sync()));
    newTab(url);
    return w;
  }
  return { open, browser, toUrl };
})();
