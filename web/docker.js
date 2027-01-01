/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/docker.js – DOCKER: Container eines Rechners verwalten.
 *   dockerWin()      Liste mit Zustand, IP, Ports, CPU-Last und Knöpfen je Container
 *                    „Nach Update suchen“ vergleicht die Images mit der Registry (/api/docker/check)
 *   dkUpdate()       Container mit neuem Image neu anlegen (Netz, Datei vom PC oder von einem Rechner)
 *   dkClone()        Container klonen · dkImages() Images ansehen und nicht gebrauchte löschen · dkLog() Ausgabe
 * Die Befehle laufen per SSH auf dem gewählten Rechner (/api/docker… in sshfilecopy.py).
 */
'use strict';
const DK_STATE = { running: 'läuft', exited: 'gestoppt', created: 'angelegt', paused: 'pausiert', restarting: 'startet neu', dead: 'defekt', removing: 'wird gelöscht' };
// „docker save“-Dateien heißen .tar, .tar.gz, .tgz …
const DK_FILE = /\.(tar|tgz|gz|xz|bz2|zst)$/i;

function dockerWin(hid) {
  const open = $('.fw-docker');
  if (open) { if (open.hidden) miniRestore(open); winRaise(open); if (hid) open._host(hid); return; }
  if (!S.hosts.length) { toast(t('Kein Rechner eingerichtet'), 'err'); return; }
  const last = LS.get('dkHost', '');
  let host = hid || (hostById(last) && !isRc(last) ? last : currentSshHost()), D = null, ST = {}, sig = '', timer = 0, sTimer = 0, seq = 0;
  let CK = {}, checking = false;             // Ergebnis von „Nach Update suchen“ je Container
  const busy = new Map();                    // Container-ID → was gerade passiert
  // Wie Editor und WORD: klassisch fest im Explorer-Bereich, auf dem Desktop (oder laut Config) als Fenster
  const el = document.createElement('div');
  el.className = 'dk-bg fw-docker';
  el._icon = 'docker';
  el.innerHTML = `<div class="wd"><div class="wd-head">${svg('docker')}<div class="wd-title"><span class="nm">DOCKER</span></div>${winBtns()}</div><div class="fw-body">
      <div class="fw-row dk-top"><label>${t('Rechner')}</label><select class="dk-host">${S.hosts.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}  (${esc(h.host)})</option>`).join('')}</select>
        <label class="chk"><input type="checkbox" class="dk-all" ${LS.get('dkAll', true) ? 'checked' : ''}> ${t('auch gestoppte zeigen')}</label><span class="fw-sp"></span>
        <button class="btn dk-chk" title="${t('Im Netz nachsehen, ob es für die Images der Container neuere gibt – geladen wird dabei nichts')}">${t('Nach Update suchen')}</button>
        <button class="btn primary dk-img" title="${t('Image-Datei (docker save) hochladen oder aus dem Netz holen, danach Container damit aktualisieren')}">${t('Image hochladen …')}</button>
        <button class="btn dk-imgs">${t('Images / Aufräumen …')}</button><button class="fw-ib dk-re" title="${t('Aktualisieren')}">${svg('refresh')}</button></div>
      <div class="si-body dk-list"></div><div class="fw-msg dk-foot"></div></div></div>`;
  el._close = () => {
    clearTimeout(timer); clearTimeout(sTimer);
    if (el.classList.contains('fs-on')) fsToggle(el, null, false);
    miniDrop(el); el.remove(); areaSync();
  };
  $('.wb[data-a=close]', el).onclick = el._close;
  $('.wb[data-a=fs]', el).onclick = () => fsToggle(el, null);
  $('.wb[data-a=min]', el).onclick = () => miniAdd(el, 'DOCKER', 'docker', 't-blue');
  areaMount(el);
  fsButtons();
  const list = $('.dk-list', el), foot = $('.dk-foot', el), sel = $('.dk-host', el);
  sel.value = host;
  const ports = (c) => [...new Set(c.ports.map((p) => (p.h ? `${p.h}→${p.c.replace('/tcp', '')}` : '')))].filter(Boolean).map((p) => {
    const n = p.split('→')[0], h = hostById(host)?.host;
    return c.state === 'running' && h && !p.endsWith('/udp') ? `<a href="http://${esc(h.includes(':') ? `[${h}]` : h)}:${esc(n)}/" target="_blank" rel="noopener" title="${t('Im Browser öffnen')}">${esc(p)}</a>` : esc(p);
  }).join('<br>');
  const since = (c) => { const d = Date.parse(c.state === 'running' ? c.started : c.finished); return d > 0 ? fmtUptime((Date.now() - d) / 1000) : ''; };
  function check(c) {
    const x = CK[c.id];
    if (!x) return '';
    if (x.state === 'new') return `<br><button class="dk-new" data-a="pull" title="${t('Neues Image laden und den Container danach aktualisieren')}">⬆ ${t('Update verfügbar')}</button>`;
    if (x.state === 'ghnew') return `<br><a class="dk-new" href="${esc(x.url)}" target="_blank" rel="noopener" title="${t('sshfilecopy-image.tar.gz dort herunterladen und hier über „Image hochladen …“ einspielen')}">⬆ ${t('Version {v} auf GitHub', { v: esc(x.latest) })}</a>`;
    if (x.state === 'ok') return `<br><small class="dk-ok">✓ ${t('aktuell')}</small>`;
    if (x.state === 'err') return `<br><small class="dk-bad" title="${esc(x.msg)}">⚠ ${t('nicht prüfbar')}</small>`;
    return `<br><small title="${x.state === 'pinned' ? t('Der Container ist auf genau dieses Image festgelegt (Prüfsumme)') : t('Das Image wurde als Datei geladen oder selbst gebaut, dafür gibt es keine Quelle im Netz')}">${x.latest ? t('auf GitHub: Version {v}', { v: esc(x.latest) }) : x.state === 'pinned' ? t('festgelegt') : t('eigenes Image')}</small>`;
  }
  const checkText = () => {
    const l = Object.values(CK), n = (f) => l.filter(f).length, up = n((x) => /new$/.test(x.state)), ok = n((x) => x.state === 'ok'), rest = l.length - up - ok;
    return `${up ? t('Updates verfügbar: {n}', { n: up }) : t('Keine Updates gefunden')} · ${t('{n} aktuell', { n: ok })}${rest ? ` · ${t('{n} nicht prüfbar', { n: rest })}` : ''}`;
  };
  function draw() {
    const all = $('.dk-all', el).checked, items = D.items.filter((c) => all || c.state !== 'exited' && c.state !== 'created');
    const s1 = JSON.stringify([items.map((c) => ({ ...c, u: since(c) })), [...busy], CK]);
    if (s1 !== sig) {
      sig = s1;
      const b = (a, ic, tip, dis) => `<button class="fw-ib" data-a="${a}" title="${tip}" ${dis ? 'disabled' : ''}>${svg(ic)}</button>`;
      list.innerHTML = items.length ? `<table class="si-tab"><tr><th></th><th>${t('Name')}</th><th>Image</th><th>${t('Zustand')}</th><th>${t('IP-Adresse')}</th><th>Ports</th><th>CPU</th><th>RAM</th><th></th></tr>${items.map((c) => {
        const run = c.state === 'running', w = busy.get(c.id);
        return `<tr data-id="${c.id}"><td class="dk-go">${w ? `<span class="spin-dot"></span>` : run || c.state === 'restarting' || c.state === 'paused' ? `<button class="btn" data-a="stop">Stop</button>` : `<button class="btn primary" data-a="start">Start</button>`}</td>
          <td><i class="sy-dot ${run ? 'on' : 'off'}"></i><b>${esc(c.name)}</b>${c.own ? ` <small>(${t('diese Oberfläche')})</small>` : ''}</td>
          <td><small>${esc(c.image)}</small>${c.newer ? `<br><button class="dk-new" data-a="new" title="${t('Unter diesem Namen liegt schon ein neueres Image auf dem Rechner. Klick aktualisiert den Container.')}">${t('neueres Image vorhanden')}</button>` : check(c)}</td>
          <td>${w ? esc(w) : t(DK_STATE[c.state] || c.state)}${c.health && run ? ` <small>(${esc(c.health)})</small>` : ''}<br><small>${c.state === 'exited' && c.code ? `Exit ${c.code} · ` : ''}${since(c)}</small></td>
          <td>${c.ips.map((x) => `<span title="${esc(x.net)}">${esc(x.ip)}</span>`).join('<br>') || (c.net === 'host' ? `<small title="${t('Der Container benutzt das Netz des Rechners')}">host</small>` : '')}</td>
          <td>${ports(c)}</td><td class="dk-cpu"></td><td class="dk-mem"></td>
          <td class="sy-act">${b('restart', 'refresh', 'Restart', !run)}${b('term', 'term', t('Terminal im Container'), !run)}${b('log', 'info', 'Log')}<button class="btn" data-a="update" title="${t('Image aktualisieren oder austauschen, Einstellungen und Daten bleiben')}">Update</button><button class="btn" data-a="clone" title="${t('Kopie des Containers anlegen')}">Clone</button>${b('del', 'del', t('Löschen'))}</td></tr>`;
      }).join('')}</table>` : `<div class="fw-msg">${D.items.length ? t('Kein laufender Container.') : t('Auf diesem Rechner gibt es keine Container.')}</div>`;
      list.querySelectorAll('tr[data-id]').forEach((tr) => {
        const c = D.items.find((x) => x.id === tr.dataset.id);
        tr.querySelectorAll('[data-a]').forEach((x) => { x.disabled = x.disabled || busy.has(c.id) && x.dataset.a !== 'log'; x.onclick = () => act(c, x.dataset.a); });
      });
    }
    stats();
    const n = D.items.filter((c) => c.state === 'running').length;
    foot.textContent = t('{n} von {m} Containern laufen', { n, m: D.items.length }) + ' · ' + t('CPU: 100 % = ein Prozessorkern') + (Object.keys(CK).length ? ' · ' + checkText() : '');
  }
  function stats() {
    list.querySelectorAll('tr[data-id]').forEach((tr) => {
      const s = ST[tr.dataset.id], run = D.items.find((x) => x.id === tr.dataset.id)?.state === 'running', p = parseFloat(s?.cpu);
      $('.dk-cpu', tr).innerHTML = run && s ? `<b class="${p >= 80 ? 'hi' : p >= 30 ? 'mid' : ''}">${esc(s.cpu)}</b>` : '';
      $('.dk-mem', tr).textContent = run && s ? s.mem : '';
    });
  }
  async function act(c, a) {
    if (a === 'term') { termNew(host, '', { docker: c.id, title: `${c.name} @ ${hostById(host).name}` }); return; }
    if (a === 'log') { dkLog(host, c); return; }
    if (a === 'clone') { if (await dkClone(host, c)) load(); return; }
    if (a === 'update' || a === 'new') { await dkUpdate(host, c, a === 'new'); load(); return; }
    if (a === 'pull') {
      busy.set(c.id, t('Update wird geladen …')); draw();
      let ok = false;
      try { await dkJob((await api('docker/image', { json: { host, mode: 'pull', ref: /:[^/]*$/.test(c.image) ? c.image : c.image + ':latest' } })).job); ok = true; } catch (e) { toast(e.message, 'err'); }
      busy.delete(c.id); sig = '';
      if (ok) await dkUpdate(host, c, true);
      load();
      return;
    }
    let force;
    if (a === 'del') {
      const vols = c.volumes.filter((v) => v.type === 'volume');
      if (!(await confirm_(t('Container löschen'), `<p>${t('„{n}“ löschen?', { n: esc(c.name) })}${c.state === 'running' ? ` <b>${t('Er läuft gerade und wird dabei beendet.')}</b>` : ''}</p>
        <p class="hint">${t('Alles, was nur im Container selbst gespeichert ist, geht verloren. Volumes und eingebundene Ordner bleiben erhalten.')}${vols.length ? '<br>Volumes: ' + vols.map((v) => esc(v.src)).join(', ') : ''}</p>
        ${c.own ? `<div class="msg err">⚠ ${t('In diesem Container läuft SSH File Copy selbst – danach ist diese Oberfläche weg.')}</div>` : ''}`, t('Löschen'), true))) return;
      force = c.state === 'running' || c.state === 'restarting' || c.state === 'paused';
    }
    if (c.own && a === 'stop' && !(await confirm_('Stop', `<div class="msg err">⚠ ${t('In diesem Container läuft SSH File Copy selbst. Nach dem Stoppen ist diese Oberfläche nicht mehr erreichbar und lässt sich nur auf dem Rechner wieder starten: {c}', { c: `<code>docker start ${esc(c.name)}</code>` })}</div>`, 'Stop', true))) return;
    busy.set(c.id, { start: t('startet …'), stop: t('stoppt …'), restart: t('startet neu …'), del: t('wird gelöscht …') }[a]);
    draw();
    try { await api('docker/action', { json: { host, id: c.id, action: a === 'del' ? 'delete' : a, force } }); } catch (e) { toast(e.message, 'err'); }
    busy.delete(c.id);
    sig = '';
    load();
  }
  async function load() {
    clearTimeout(timer);
    if (!el.isConnected) return;
    const my = ++seq;
    if (el.hidden || document.hidden) { timer = setTimeout(load, 3000); return; }
    try {
      const d = await api('docker?' + qs({ host }));
      if (my !== seq) return;
      D = d;
      draw();
    } catch (e) {
      if (my !== seq) return;
      if (!D) { list.innerHTML = `<div class="fw-msg err">${esc(e.message)}</div>`; foot.textContent = ''; } else foot.textContent = '⚠ ' + e.message;
    }
    timer = setTimeout(load, D ? 5000 : 15000);
  }
  async function loadStats() {
    clearTimeout(sTimer);
    if (!el.isConnected) return;
    const h = host;
    if (D && !el.hidden && !document.hidden && D.items.some((c) => c.state === 'running')) {
      try { const r = await api('docker/stats?' + qs({ host: h })); if (h === host) { ST = r.stats; stats(); } } catch { /* nächster Versuch */ }
    }
    if (el.isConnected) sTimer = setTimeout(loadStats, D ? 3000 : 800);
  }
  el._host = (h) => { if (h === host) return; host = h; sel.value = h; LS.set('dkHost', h); D = null; ST = {}; CK = {}; sig = ''; busy.clear(); list.innerHTML = `<div class="fw-msg">${t('Lade …')}</div>`; foot.textContent = ''; load(); };
  sel.onchange = () => el._host(sel.value);
  $('.dk-all', el).onchange = (e) => { LS.set('dkAll', e.target.checked); if (D) draw(); };
  $('.dk-re', el).onclick = () => { sig = ''; load(); };
  $('.dk-chk', el).onclick = async (e) => {
    if (checking) return;
    const b = e.currentTarget, h = host;
    checking = true; b.disabled = true; b.textContent = t('Suche läuft …');
    try {
      const r = await api('docker/check', { json: { host: h } });
      if (h === host) { CK = r.items; sig = ''; if (D) draw(); toast(checkText(), 'ok'); }
    } catch (x) { toast(x.message, 'err'); }
    checking = false; b.disabled = false; b.textContent = t('Nach Update suchen');
  };
  $('.dk-imgs', el).onclick = () => dkImages(host);
  $('.dk-img', el).onclick = async () => {
    const im = await dkGetImage(host);
    if (!im) return;
    await load();
    if (!D) return;
    // Container, die dieses Image benutzen, gleich zum Aktualisieren anbieten; die Version hinter dem „:“ darf abweichen
    const repo = (x) => x.replace(/@.*$/, '').replace(/:[^/:]*$/, '');
    const same = D.items.filter((c) => im.some((i) => repo(i) === repo(c.image)) && !c.autoremove);
    const pick = await modal({
      title: t('Image geladen'), body: `<div class="msg ok">✓ ${im.map(esc).join('<br>')}</div><p>${t('Welchen Container damit aktualisieren?')}</p>
        <div class="field"><select class="dk-c"><option value="">${t('– keinen, nur das Image laden –')}</option>${[...same, ...D.items.filter((c) => !same.includes(c) && !c.autoremove)].map((c) => `<option value="${c.id}" ${c === same[0] ? 'selected' : ''}>${esc(c.name)}  (${esc(c.image)})</option>`).join('')}</select></div>`,
      buttons: [{ label: t('Schließen'), value: null }, { label: t('Weiter'), cls: 'primary', default: true, value: (m) => $('.dk-c', m).value }],
    });
    const c = pick && D.items.find((x) => x.id === pick);
    if (c) { await dkUpdate(host, c, false, im); load(); }
  };
  list.innerHTML = `<div class="fw-msg">${t('Lade …')}</div>`;
  load();
  loadStats();
}

// Auf das Ende eines Hintergrund-Auftrags warten; wirft bei Fehlern.
async function dkJob(j, onTick) {
  pollJobs();
  for (;;) {
    await new Promise((ok) => setTimeout(ok, 700));
    const x = (await api('jobs')).jobs.find((k) => k.id === j.id);
    if (!x) throw new Error(t('Auftrag nicht mehr vorhanden'));
    if (onTick) onTick(x);
    if (x.state === 'done') return x;
    if (x.state !== 'running') throw new Error(x.error || t('Abgebrochen'));
  }
}

// Image holen: Datei vom eigenen PC, Datei von einem Rechner oder aus dem Netz. Liefert die Namen der geladenen Images oder null.
function dkGetImage(host, ref = '') {
  let xhr = null, job = null;
  return modal({
    title: t('Image auf {h} laden', { h: hostById(host).name }), cls: 'dk-dlg',
    body: `<div class="radio-row dk-src"><label><input type="radio" name="dksrc" value="pc" checked> ${t('Datei vom eigenen PC')}</label><label><input type="radio" name="dksrc" value="host"> ${t('Datei von einem Rechner')}</label><label><input type="radio" name="dksrc" value="pull"> ${t('Aus dem Netz (docker pull)')}</label></div>
      <div data-s="pc" class="field"><input type="file" class="dk-file" accept=".tar,.gz,.tgz,.xz,.bz2,.zst"><span class="hint">${t('Mit „docker save“ erstellte Datei, z. B. sshfilecopy-image.tar.gz')}</span></div>
      <div data-s="host" class="fw-row" hidden><button class="btn dk-pick" type="button">${t('Datei wählen …')}</button><span class="dk-path hint"></span></div>
      <div data-s="pull" class="field" hidden><input class="dk-ref" spellcheck="false" value="${esc(ref)}" placeholder="nginx:latest"></div>
      <div class="dk-prog" hidden><i></i><span></span></div><div class="msg err dk-e" hidden></div>`,
    buttons: [{ label: t('Abbrechen'), value: null, action: () => { if (xhr) xhr.abort(); if (job) api(`jobs/${job.id}/cancel`, { json: {} }).catch(() => {}); } }, { label: t('Laden'), cls: 'primary', default: true, action: async (m, close) => {
      const src = $('[name=dksrc]:checked', m).value, err = $('.dk-e', m), pr = $('.dk-prog', m), go = m._default;
      const fail = (x) => { err.hidden = false; err.textContent = x; };
      const prog = (p, text) => { pr.hidden = false; $('i', pr).style.width = p == null ? '100%' : p * 100 + '%'; pr.classList.toggle('wait', p == null); $('span', pr).textContent = text; };
      err.hidden = true;
      const file = $('.dk-file', m).files[0];
      if (src === 'pc' && !file || src === 'host' && !m._pick || src === 'pull' && !$('.dk-ref', m).value.trim()) { fail(t('Bitte erst ein Image angeben')); return false; }
      go.disabled = true;
      try {
        let im;
        if (src === 'pc') {
          im = await new Promise((ok, no) => {
            xhr = new XMLHttpRequest();
            xhr.open('PUT', 'api/docker/load?' + qs({ host }));
            xhr.setRequestHeader('X-SFC', '1');
            xhr.upload.onprogress = (e) => prog(e.loaded < e.total ? e.loaded / e.total : null, e.loaded < e.total ? `${fmtSize(e.loaded)} / ${fmtSize(e.total)}` : t('Docker liest das Image ein …'));
            xhr.onload = () => { let d = {}; try { d = JSON.parse(xhr.responseText); } catch { /* kein JSON */ } if (xhr.status === 200) ok(d.images); else no(new Error(d.error || t('Fehler {n}', { n: xhr.status }))); };
            xhr.onerror = () => no(new Error(t('Hochladen fehlgeschlagen')));
            xhr.onabort = () => no(new Error(t('Abgebrochen')));
            xhr.send(file);
          });
        } else {
          prog(null, t('Lade …'));
          job = (await api('docker/image', { json: src === 'pull' ? { host, mode: 'pull', ref: $('.dk-ref', m).value.trim() } : { host, mode: 'host', src_host: m._pick.host, src_path: m._pick.path } })).job;
          im = (await dkJob(job, (x) => prog(x.total && x.done < x.total ? x.done / x.total : null, x.total && x.done < x.total ? `${fmtSize(x.done)} / ${fmtSize(x.total)}` : x.current || t('Docker liest das Image ein …')))).images;
        }
        xhr = job = null;
        close(im);
      } catch (e) { xhr = job = null; go.disabled = false; pr.hidden = true; if (m.isConnected) fail(e.message); }
      return false;
    } }],
    onOpen: (m) => {
      const show = () => { const s = $('[name=dksrc]:checked', m).value; m.querySelectorAll('[data-s]').forEach((x) => (x.hidden = x.dataset.s !== s)); };
      m.querySelectorAll('[name=dksrc]').forEach((r) => (r.onchange = show));
      $('.dk-pick', m).onclick = async () => {
        const r = await filePick({ title: t('Image-Datei wählen'), host: currentSshHost(), dir: LS.get('dkDir', '') });
        if (!r) return;
        if (!DK_FILE.test(r.path)) { toast(t('Bitte eine .tar- oder .tar.gz-Datei wählen'), 'err'); return; }
        LS.set('dkDir', dirname(r.path));
        m._pick = r;
        $('.dk-path', m).textContent = `${hostById(r.host).name}: ${r.path}`;
      };
    },
  });
}

// Container aktualisieren. direct = das neuere Image liegt schon unter demselben Namen; loaded = gerade geladene Images.
async function dkUpdate(host, c, direct, loaded) {
  if (c.autoremove) { toast(t('Dieser Container löscht sich beim Stoppen selbst (--rm) und lässt sich deshalb nicht aktualisieren'), 'err'); return; }
  let imgs = [];
  try { imgs = (await api('docker/images?' + qs({ host }))).items; } catch (e) { toast(e.message, 'err'); return; }
  const refs = imgs.flatMap((i) => i.tags.map((r) => [r, i]));
  let want = loaded ? loaded.find((r) => refs.some((x) => x[0] === r)) || loaded[0] : /:[^/]*$/.test(c.image) ? c.image : c.image + ':latest';
  if (loaded && !refs.some((x) => x[0] === want)) refs.unshift([want, imgs.find((i) => i.id === want) || { id: want, created: 0 }]);
  const opts = () => refs.map(([r, i]) => `<option value="${esc(r)}" ${r === want ? 'selected' : ''}>${esc(r)}${i.id === c.image_id ? `  – ${t('wird schon benutzt')}` : ''}${i.created ? `  (${fmtDate(i.created)})` : ''}</option>`).join('');
  const r = await modal({
    title: t('Container „{n}“ aktualisieren', { n: c.name }), cls: 'dk-dlg',
    body: `<p>${t('Der Container wird mit dem gewählten Image neu angelegt. Name, Ports, Netze, Umgebungsvariablen und Volumes bleiben gleich.')}</p>
      <div class="field"><label>Image</label><select class="dk-i">${opts()}</select></div>
      ${direct || loaded ? '' : `<div class="fw-row"><button class="btn dk-get" type="button">${t('Neues Image laden (Datei oder docker pull) …')}</button></div>`}
      <label class="chk"><input type="checkbox" class="dk-k" checked> ${t('Alten Container behalten (gestoppt, als „{n}-alt“) – so ist der Rückweg möglich', { n: esc(c.name) })}</label>
      <p class="hint">${t('Dateien, die nur im Container selbst liegen (nicht in Volumes oder eingebundenen Ordnern), sind im neuen Container nicht vorhanden. Startet er nicht richtig, kommt der alte von selbst zurück.')}</p>
      ${c.own ? `<div class="msg info">${t('In diesem Container läuft SSH File Copy selbst: Die Oberfläche ist dabei kurz weg, offene Terminals und laufende Aufträge brechen ab.')}</div>` : ''}`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Aktualisieren'), cls: 'primary', default: true, value: (m) => ({ image: $('.dk-i', m).value, keep: $('.dk-k', m).checked }) }],
    onOpen: (m) => {
      const g = $('.dk-get', m);
      if (g) g.onclick = async () => {
        const im = await dkGetImage(host, c.image);
        if (!im) return;
        try { imgs = (await api('docker/images?' + qs({ host }))).items; } catch (e) { toast(e.message, 'err'); return; }
        refs.splice(0, refs.length, ...imgs.flatMap((i) => i.tags.map((x) => [x, i])));
        want = im[0];
        if (!refs.some((x) => x[0] === want)) refs.unshift([want, imgs.find((i) => i.id === want) || { id: want, created: 0 }]);
        $('.dk-i', m).innerHTML = opts();
      };
    },
  });
  if (!r || !r.image) return;
  let u;
  try { u = await api('docker/update', { json: { host, id: c.id, ...r } }); } catch (e) { toast(e.message, 'err'); return; }
  const { el } = floatWin({ title: t('Container „{n}“ aktualisieren', { n: c.name }), icon: 'docker', cls: 'fw-out', w: 640, body: `<div class="fw-msg dk-us"><span class="spin-dot"></span> ${t('läuft …')}</div><pre class="so-pre"></pre>` });
  const say = (cls, html) => { const x = $('.dk-us', el); x.className = 'fw-msg dk-us ' + cls; x.innerHTML = html; };
  for (let bad = 0; el.isConnected;) {
    await new Promise((ok) => setTimeout(ok, 1000));
    try {
      const x = await api('docker/update?' + qs({ host, run: u.run }));
      bad = 0;
      $('.so-pre', el).textContent = x.log;
      if (x.state === 'run') continue;
      if (x.state === 'ok') {
        say('ok', '✓ ' + t('Container „{n}“ ist aktualisiert.', { n: esc(c.name) }) + (u.own ? ` <button class="btn primary">${t('Seite neu laden')}</button>` : ''));
        const b = $('.dk-us button', el);
        if (b) b.onclick = () => location.reload();
      } else say('err', '✗ ' + t('Aktualisieren fehlgeschlagen – der alte Container ist wieder da.'));
      return;
    } catch (e) {                                 // eigener Container: der Server ist während des Tauschs kurz weg
      if (++bad > (u.own ? 120 : 10)) { say('err', '✗ ' + esc(e.message)); return; }
    }
  }
}

// Container klonen; liefert true, wenn der Auftrag fertig ist.
async function dkClone(host, c) {
  const vols = c.volumes.filter((v) => v.type === 'volume'), binds = c.volumes.filter((v) => v.type === 'bind');
  const r = await modal({
    title: t('Container „{n}“ klonen', { n: c.name }), cls: 'dk-dlg',
    body: `<div class="field"><label>${t('Name des Klons')}</label><input class="dk-n" spellcheck="false" value="${esc(c.name)}-2" autofocus></div>
      ${c.ports.length ? `<div class="flabel">${t('Ports am Rechner (leer = nicht erreichbar machen). Jeder Port kann nur einmal benutzt werden.')}</div>${c.ports.map((p, i) => `<div class="fw-row dk-p"><input type="number" min="1" max="65535" data-i="${i}" value="${p.h ? Math.min(65535, +p.h + 1) : ''}"> <span>→ ${esc(p.c)}</span></div>`).join('')}` : ''}
      ${vols.length ? `<div class="field"><label>Volumes (${vols.map((v) => esc(v.dst)).join(', ')})</label><select class="dk-d"><option value="copy">${t('Daten in eigene Volumes kopieren')}</option><option value="empty">${t('eigene, leere Volumes')}</option><option value="share">${t('dieselben Volumes gemeinsam benutzen')}</option></select></div>` : ''}
      ${vols.length && c.state === 'running' ? `<p class="hint">${t('Läuft im Container eine Datenbank, ihn vor dem Klonen am besten stoppen, sonst kann die Kopie unvollständig sein.')}</p>` : ''}
      ${binds.length ? `<div class="msg info">${t('Diese eingebundenen Ordner benutzen beide Container gemeinsam:')} ${binds.map((v) => esc(v.src)).join(', ')}</div>` : ''}
      <label class="chk"><input type="checkbox" class="dk-s" checked> ${t('Klon gleich starten')}</label>
      <p class="hint">${t('Der Klon entsteht aus demselben Image mit denselben Einstellungen. Was nur im Container selbst geändert wurde, ist nicht dabei.')}</p>`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Klonen'), cls: 'primary', default: true, value: (m) => ({
      name: $('.dk-n', m).value.trim(), data: $('.dk-d', m)?.value, start: $('.dk-s', m).checked,
      ports: [...m.querySelectorAll('.dk-p input')].map((x) => ({ c: c.ports[+x.dataset.i].c, ip: c.ports[+x.dataset.i].ip, h: x.value })),
    }) }],
  });
  if (!r) return false;
  try {
    await dkJob((await api('docker/clone', { json: { host, id: c.id, ...r } })).job);
    toast(t('Container „{n}“ ist angelegt', { n: r.name }), 'ok');
  } catch (e) { toast(e.message, 'err'); }
  return true;
}

// Ausgabe eines Containers; das Neueste steht unten, das Fenster aktualisiert sich selbst.
function dkLog(host, c) {
  let timer = 0, old = null;
  const { el } = floatWin({
    title: `Log: ${c.name}`, icon: 'info', cls: 'fw-out fw-dklog', w: 980,
    body: `<div class="fw-row"><label>${t('Zeilen')}</label><select class="dl-n" style="flex:none">${[200, 1000, 5000, 20000].map((n) => `<option ${n === 1000 ? 'selected' : ''}>${n}</option>`).join('')}</select><label class="chk"><input type="checkbox" class="dl-t"> ${t('Uhrzeit')}</label><input class="dl-q" placeholder="${t('Filtern …')}" spellcheck="false"><button class="btn dl-dl">${t('Herunterladen')}</button><span class="fw-msg dl-m"></span></div><pre class="so-pre"></pre>`,
    onClose: () => clearTimeout(timer),
  });
  const pre = $('.so-pre', el), q = $('.dl-q', el);
  const clean = (x) => x.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r\n/g, '\n').replace(/[^\n]*\r(?!\n)/g, '');      // Farben und überschriebene Zeilen
  const draw = (jump) => {
    const end = jump || pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40, f = q.value.trim().toLowerCase();
    pre.textContent = (f ? old.split('\n').filter((l) => l.toLowerCase().includes(f)).join('\n') : old) || t('Noch keine Einträge');
    if (end) pre.scrollTop = pre.scrollHeight;
  };
  const load = async (jump) => {
    clearTimeout(timer);
    if (!el.hidden && !document.hidden) {
      try {
        const x = clean((await api('docker/log?' + qs({ host, id: c.id, tail: $('.dl-n', el).value, time: $('.dl-t', el).checked ? 1 : 0 }))).text);
        $('.dl-m', el).textContent = '';
        if (x !== old && (old === null || jump === true || getSelection().isCollapsed)) { old = x; draw(jump === true || pre.textContent === ''); }
      } catch (e) { $('.dl-m', el).textContent = e.message; }
    }
    clearTimeout(timer);
    if (el.isConnected) timer = setTimeout(load, 3000);
  };
  $('.dl-n', el).onchange = $('.dl-t', el).onchange = () => load(true);
  q.oninput = () => { if (old !== null) draw(); };
  $('.dl-dl', el).onclick = () => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([old || ''], { type: 'text/plain' })); a.href = u; a.download = `${c.name}.log`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
  load(true);
}

// Images des Rechners; die nicht gebrauchten sind zum Löschen vorgemerkt.
async function dkImages(host) {
  let items;
  try { items = (await api('docker/images?' + qs({ host }))).items; } catch (e) { toast(e.message, 'err'); return; }
  const free = items.filter((i) => !i.used.length);
  const ids = await modal({
    title: t('Images auf {h}', { h: hostById(host).name }), cls: 'wide dk-dlg',
    body: `<p>${free.length ? t('{n} Images benutzt kein Container. Zum Löschen sind nur die ohne Namen vorgemerkt (Reste alter Versionen).', { n: free.length }) : t('Alle Images werden von Containern benutzt.')}</p>
      ${free.length ? `<div class="fw-row"><button class="btn" data-p="1">${t('Alle nicht gebrauchten')}</button><button class="btn" data-p="2">${t('Nur ohne Namen')}</button><button class="btn" data-p="0">${t('Keine')}</button></div>` : ''}
      <div class="dk-im"><table class="si-tab"><tr><th></th><th>Image</th><th>${t('Größe')}</th><th>${t('Erstellt')}</th><th>${t('Benutzt von')}</th></tr>${items.map((i) => `<tr><td><input type="checkbox" value="${esc(i.id)}" data-n="${i.tags.length}" ${i.used.length ? 'disabled' : i.tags.length ? '' : 'checked'}></td>
        <td>${i.tags.map(esc).join('<br>') || `<small>${t('ohne Namen')} ${esc(i.id.slice(7, 19))}</small>`}</td><td>${fmtSize(i.size)}</td><td>${fmtDate(i.created)}</td><td>${i.used.map(esc).join(', ') || '–'}</td></tr>`).join('')}</table></div>
      <p class="hint">${t('Gemeinsam benutzte Teile zählen bei jedem Image mit; frei wird deshalb oft weniger als die Summe.')}</p>`,
    buttons: [{ label: t('Schließen'), value: null }, ...(free.length ? [{ label: t('Ausgewählte löschen'), cls: 'primary danger', value: (m) => [...m.querySelectorAll('.dk-im input:checked')].map((x) => x.value) }] : [])],
    onOpen: (m) => m.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => m.querySelectorAll('.dk-im input:not(:disabled)').forEach((x) => (x.checked = b.dataset.p === '1' || b.dataset.p === '2' && x.dataset.n === '0')))),
  });
  if (!ids || !ids.length) return;
  const named = items.filter((i) => ids.includes(i.id) && i.tags.length);
  if (!(await confirm_(t('Images löschen'), `<p>${t('{n} Images endgültig löschen?', { n: ids.length })}</p>${named.length ? `<p>${named.flatMap((i) => i.tags).map(esc).join('<br>')}</p>` : ''}`, t('Löschen'), true))) return;
  try {
    toast(t('Images werden gelöscht …'));
    const r = await api('docker/images/remove', { json: { host, ids } });
    toast(t('{n} Images gelöscht', { n: r.done }), 'ok');
    if (r.errors.length) modal({ title: t('Nicht gelöscht'), body: `<pre class="in-pre sy-pre">${esc(r.errors.join('\n'))}</pre>`, buttons: [{ label: 'OK', cls: 'primary', default: true, value: null }] });
  } catch (e) { toast(e.message, 'err'); }
}
