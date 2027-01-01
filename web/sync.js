/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/sync.js – SYNC: Ordner zwischen zwei Rechnern abgleichen (Tabelle, Anlegen, Plan bestätigen, Protokoll).
 * Der Abgleich, der Zeitplan und die Einschalt-Erkennung laufen auf dem Server (/api/sync in sshfilecopy.py),
 * auch wenn kein Browser offen ist.
 */
'use strict';
const SYNC_ARROW = { both: '⇄', ab: '→', ba: '←' };
const syncWhen = (x) => (x ? new Date(x * 1000).toLocaleString(LOC, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
const syncHostName = (id) => (isRc(id) ? '☁ ' + id.slice(3) : hostById(id)?.name || t('(entfernt)'));
const syncPath = (x) => `${syncHostName(x.host)}: ${x.path}`;

// Fenster mit allen Syncs.
function syncWin() {
  const open = $('.fw-sync');
  if (open) { if (open.hidden) miniRestore(open); winRaise(open); return; }
  let D = null, timer = 0, ask = [], asking = false, sig = '', seq = 0;
  const { el } = floatWin({
    title: 'SYNC', icon: 'refresh', cls: 'fw-info fw-sync', w: 1120,
    body: `<div class="fw-row sy-top"><button class="btn primary sy-add">＋ ${t('SYNC hinzufügen')}</button><button class="btn primary sy-all" title="${t('Alle Synchronisierungen der Liste nacheinander ausführen')}" disabled>${t('Alles Sync')}</button><button class="btn sy-logall" title="${t('Protokoll aller Syncs ansehen')}">Log</button>
        <span class="sy-bak"></span><button class="btn sy-bakset">${t('BACKUP-Ordner …')}</button></div>
      <div class="si-body sy-list"></div>
      <div class="fw-msg sy-foot">${t('Crontab: Minute Stunde Tag Monat Wochentag – z. B. „0 2 * * *“ = täglich 2:00 Uhr, leer = nur von Hand.')}<br>${t('Es läuft immer nur ein Sync. Der nächste beginnt erst, wenn der vorherige fertig ist – bei „Alles Sync“ und gleicher Uhrzeit von oben nach unten (▲ ▼).')}</div>`,
    onClose: () => { clearTimeout(timer); },
  });
  const list = $('.sy-list', el);
  const dot = (id) => {
    const up = (S.reach || {})[isRc(id) ? RC.host : id];          // Speicher: ist der rclone-Rechner da?
    return `<i class="sy-dot ${up === undefined ? '' : up ? 'on' : 'off'}" title="${up === undefined ? '' : up ? t('erreichbar') : t('nicht erreichbar')}"></i>`;
  };
  const cell = (x) => `<span class="sy-f" title="${esc(syncPath(x))}">${dot(x.host)}<b>${esc(syncHostName(x.host))}</b> ${esc(basename(x.path) || '/')}</span>`;
  const trig = { cron: t('Zeitplan'), start: t('nach Einschalten'), hand: t('von Hand') };
  function state(s) {
    if (s.job) return `<span class="sy-run"><span class="spin-dot"></span> ${s.wait ? t('wartet …') : t('läuft …')}</span>`;
    const l = s.last, k = s.skip;
    let h = '';
    if (s.pending) h = `<button class="btn sy-ask">${t('Plan ansehen und bestätigen')}</button>`;
    else if (l) h = `<span class="${l.ok ? 'nw-up' : 'sy-bad'}">${l.ok ? '✓' : '✗'} ${syncWhen(l.t)}</span> <small title="${esc(trig[l.trigger] || '')}">${esc(l.msg || '')}${l.notes ? ` · ${t('Hinweise')}: ${l.notes}` : ''}</small>`;
    else h = `<small>${t('noch nie')}</small>`;
    if (k) h += `<div class="sy-skip">⏭ ${syncWhen(k.t)} ${t('ausgelassen')}: ${esc(k.msg)}</div>`;
    return h;
  }
  function draw() {
    if (!D || (list.contains(document.activeElement) && document.activeElement.classList.contains('sy-cron'))) return;   // beim Tippen nicht neu zeichnen
    const s1 = JSON.stringify([D.syncs, D.backup, S.reach, S.hosts.map((h) => h.name), FAV.list.filter((f) => f.type)]);
    if (s1 === sig) return;
    sig = s1;
    $('.sy-all', el).disabled = !D.syncs.some((s) => !s.job);
    $('.sy-bak', el).innerHTML = D.backup ? `BACKUP: ${dot(D.backup.host)}<b>${esc(syncHostName(D.backup.host))}</b> ${esc(D.backup.path)}` : `<span class="sy-bad">${t('Noch kein BACKUP-Ordner festgelegt')}</span>`;
    list.innerHTML = D.syncs.length ? `<table class="si-tab"><tr><th></th><th></th><th>${t('Name')}</th><th>${t('Ordner')}</th><th>Crontab</th><th>${t('Nach Einschalten')}</th><th>${t('Letzter Lauf')}</th><th></th></tr>${D.syncs.map((s, i) => `
      <tr data-id="${s.id}"><td class="sy-ord"><button class="sy-up" title="${t('Nach oben – läuft früher')}" ${i ? '' : 'disabled'}>▲</button><b>${i + 1}</b><button class="sy-dn" title="${t('Nach unten – läuft später')}" ${i < D.syncs.length - 1 ? '' : 'disabled'}>▼</button></td><td>${s.job ? `<button class="btn danger sy-stop">${t('Abbrechen')}</button>` : `<button class="btn primary sy-go">Start-Sync</button>`}</td>
        <td><b>${esc(s.name)}</b></td>
        <td>${cell(s.a)}<span class="sy-ar">${SYNC_ARROW[s.dir]}</span>${cell(s.b)}</td>
        <td><input class="sy-cron" value="${esc(s.cron || '')}" placeholder="–" spellcheck="false" title="${t('Minute Stunde Tag Monat Wochentag – Enter speichert')}"><small>${s.next ? t('nächster') + ': ' + syncWhen(s.next) : ''}</small></td>
        <td><label class="sy-on"><input type="checkbox" ${s.onstart ? 'checked' : ''}> ${s.onstart ? t('nach {n} s', { n: s.delay }) : t('aus')}</label></td>
        <td class="sy-st">${state(s)}</td>
        <td class="sy-act">${favBtn('sync', s.id)}<button class="fw-ib sy-log" title="${t('Protokoll')}">${svg('info')}</button><button class="fw-ib sy-edit" title="${t('Bearbeiten')}">${svg('edit')}</button><button class="fw-ib sy-del" title="${t('Entfernen')}">${svg('del')}</button><button class="btn sy-copy" title="${t('SYNC kopieren: neuer Auftrag mit allen Einstellungen')}">COPY</button></td></tr>`).join('')}</table>`
      : `<div class="fw-msg sy-none">${t('Noch kein SYNC angelegt. Mit „SYNC hinzufügen“ zwei Ordner auf beliebigen Rechnern auswählen.')}</div>`;
    list.querySelectorAll('tr[data-id]').forEach((tr) => {
      const s = D.syncs.find((x) => x.id === tr.dataset.id);
      const on = (q, f) => { const b = $(q, tr); if (b) b.onclick = f; };
      on('.sy-up', () => move(s, true));
      on('.sy-dn', () => move(s, false));
      on('.sy-go', () => run(s));
      on('.sy-stop', () => api(`jobs/${s.job}/cancel`, { json: {} }).catch((e) => toast(e.message, 'err')));
      on('.sy-ask', () => plan(s));
      on('.fav-st', async () => { await favToggle('sync', s.id, s.name); draw(); });
      on('.sy-log', () => syncLog(s));
      on('.sy-edit', async () => { if (await syncDialog(s)) load(); });
      on('.sy-copy', async () => { if (await syncDialog(s, copyName(s.name))) load(); });
      on('.sy-del', async () => {
        if (!(await confirm_(t('SYNC entfernen'), `<p>${t('„{n}“ aus der Liste entfernen?', { n: esc(s.name) })}</p><p class="hint">${t('Die Dateien auf beiden Rechnern bleiben erhalten.')}</p>`, t('Entfernen'), true))) return;
        await api('sync/' + s.id, { method: 'DELETE' }).catch((e) => toast(e.message, 'err'));
        if (favHas('sync', s.id)) favLoad();
        load();
      });
      const c = $('.sy-cron', tr);
      c.onkeydown = (e) => { if (e.key === 'Enter') c.blur(); if (e.key === 'Escape') { e.stopPropagation(); c.value = s.cron || ''; c.blur(); } };
      c.onblur = () => { if (c.value.trim() !== (s.cron || '')) save(s, { cron: c.value }); };
      $('.sy-on input', tr).onchange = (e) => save(s, { onstart: e.target.checked });
    });
  }
  // Freier Name für die Kopie eines Syncs (höchstens 80 Zeichen).
  function copyName(n) {
    const used = new Set(D.syncs.map((x) => x.name.toLowerCase())), base = n.replace(/ \((Kopie|Copy)( \d+)?\)$/i, '').slice(0, 66);
    for (let i = 1; ; i++) { const c = `${base} (${t('Kopie')}${i > 1 ? ' ' + i : ''})`; if (!used.has(c.toLowerCase())) return c; }
  }
  async function move(s, up) {
    try { await api('sync/order', { json: { id: s.id, up } }); } catch (e) { toast(e.message, 'err'); }
    load();
  }
  async function save(s, ch) {
    try { await api('sync', { json: { ...s, ...ch } }); } catch (e) { toast(e.message, 'err'); }
    sig = '';
    load();
  }
  async function run(s, confirm) {
    try {
      await api(`sync/${s.id}/run`, { json: { confirm } });
      ask.push(s.id);                             // braucht der Lauf eine Bestätigung, Plan gleich zeigen
      pollJobs();
    } catch (e) { toast(e.message, 'err'); await pingHosts(); }
    load();
  }
  async function plan(s) {
    const tok = await syncPlan(s);
    if (tok) run(s, tok);
  }
  async function load() {
    clearTimeout(timer);
    if (!el.isConnected) return;
    const my = ++seq;
    try {
      const d = await api('sync');
      if (my !== seq) return;                    // eine neuere Abfrage läuft schon
      D = d;
      draw();
      while (ask.length && !asking) {             // Pläne, die eine Bestätigung brauchen, einzeln nacheinander zeigen
        const i = ask.findIndex((id) => !D.syncs.find((x) => x.id === id)?.job);
        if (i < 0) break;
        const [id] = ask.splice(i, 1), a = D.syncs.find((x) => x.id === id);
        if (a && a.pending) { asking = true; plan(a).finally(() => { asking = false; load(); }); }
      }
    } catch (e) { if (!D) list.innerHTML = `<div class="fw-msg err">${esc(e.message)}</div>`; }
    clearTimeout(timer);
    if (el.isConnected) timer = setTimeout(load, D && D.syncs.some((s) => s.job) ? 700 : 5000);
  }
  $('.sy-add', el).onclick = async () => {
    if (!S.hosts.length) { toast(t('Kein Rechner eingerichtet'), 'err'); return; }
    if (D && !D.backup && !(await syncBackupDialog(null, true))) return;
    if (await syncDialog(null)) load();
    else load();
  };
  $('.sy-all', el).onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const r = await api('sync/all', { json: {} });
      ask = [...new Set([...ask, ...r.started])];
      if (r.skipped.length) toast(`${t('ausgelassen')}: ${r.skipped.join(', ')}`, 'err');
      pollJobs();
    } catch (x) { toast(x.message, 'err'); }
    sig = '';
    load();
  };
  $('.sy-logall', el).onclick = syncLogAll;
  $('.sy-bakset', el).onclick = async () => { if (await syncBackupDialog(D && D.backup)) load(); };
  pingHosts();
  load();
}

// rclone-Speicher für die Rechnerauswahl; ein gewählter bleibt auch wählbar, wenn die Liste gerade fehlt.
function syncRcOpts(val) {
  const l = (S.rcHosts || []).map((h) => [h.id, h.type]);
  if (val && isRc(val.host) && !l.some((x) => x[0] === val.host)) l.push([val.host, '?']);
  return l.length ? `<optgroup label="${t('rclone-Speicher')}">${l.map(([id, type]) => `<option value="${esc(id)}" ${val && id === val.host ? 'selected' : ''}>☁ ${esc(id.slice(3))}  (${esc(type)})</option>`).join('')}</optgroup>` : '';
}
// Felder „Rechner + Ordner“ mit Ordnerliste; k = Kennung der Seite.
function syncPickHtml(k, label, val) {
  return `<div class="sy-pick" data-k="${k}"><div class="flabel"><b>${label}</b></div>
    <div class="field"><select class="sp-host">${S.hosts.map((h) => `<option value="${esc(h.id)}" ${val && h.id === val.host ? 'selected' : ''}>${esc(h.name)}  (${esc(h.user)}@${esc(h.host)})</option>`).join('')}${syncRcOpts(val)}</select></div>
    <div class="field"><input class="sp-dir" spellcheck="false" value="${esc((val && val.path) || '')}" placeholder="${t('Ordner')}"></div>
    <div class="picker sp-list"></div>
    <div class="sy-pf"><button class="btn sp-new" type="button">＋ ${t('Neuer Ordner')}</button><span class="fw-msg sp-msg"></span></div></div>`;
}
// Ordnerliste einer Seite bedienen; liefert {get(), check()}.
function syncPick(m, k, val) {
  const box = $(`.sy-pick[data-k="${k}"]`, m), host = $('.sp-host', box), dir = $('.sp-dir', box), pk = $('.sp-list', box), msg = $('.sp-msg', box);
  let seq = 0;
  const say = (s, c = '') => { msg.className = 'fw-msg sp-msg ' + c; msg.textContent = s; };
  const load = async (path) => {
    const my = ++seq;
    say('');
    pk.innerHTML = `<div>${t('Lade …')}</div>`;
    try {
      const d = await api('ls?' + qs({ host: host.value, path: path || '~' }));
      if (my !== seq) return;
      dir.value = d.path;
      const dirs = d.entries.filter((e) => e.dir && (LS.get('pickHidden', false) || !e.name.startsWith('.'))).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
      pk.innerHTML = (d.path !== '/' ? `<div data-p="${esc(dirname(d.path))}">${svg('up')} ..</div>` : '') + dirs.map((e) => `<div data-p="${esc(join(d.path, e.name))}">${svg('folder')} ${esc(e.name)}</div>`).join('');
      pk.querySelectorAll('div[data-p]').forEach((x) => (x.onclick = () => load(x.dataset.p)));    // ein Klick öffnet; gewählt ist, was oben steht
    } catch (e) { if (my === seq) pk.innerHTML = `<div style="color:var(--danger)">${esc(e.message)}</div>`; }
  };
  host.onchange = () => { dir.value = ''; load(hostById(host.value)?.start || ''); };
  dir.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); load(dir.value.trim()); } });
  dir.addEventListener('change', () => load(dir.value.trim()));
  $('.sp-new', box).onclick = async () => {
    const n = await prompt_(t('Neuer Ordner'), t('Neuer Ordner in {p}', { p: dir.value }));
    if (!n || !n.trim()) return;
    if (n.includes('/')) { toast(t('Der Name darf kein „/“ enthalten'), 'err'); return; }
    try { await api('mkdir', { json: { host: host.value, path: join(dir.value, n.trim()) } }); load(join(dir.value, n.trim())); } catch (e) { toast(e.message, 'err'); }
  };
  load((val && val.path) || hostById(host.value)?.start || '');
  const get = () => ({ host: host.value, path: dir.value.trim() });
  return {
    get, say,
    async check() {
      say(t('Prüfe Lesen und Schreiben …'));
      try {
        const r = await api('sync/check', { json: get() });
        say('✓ ' + t('Lesen und Schreiben in Ordnung'), 'ok');
        return r;
      } catch (e) { say('✗ ' + e.message, 'err'); return null; }
    },
  };
}

// Der eine BACKUP-Ordner für alle Syncs.
async function syncBackupDialog(cur, first) {
  let p;
  return modal({
    title: first ? t('Schritt 1 von 2: BACKUP-Ordner für gelöschte Dateien') : t('BACKUP-Ordner für gelöschte Dateien (alle Syncs)'), cls: 'wide',
    body: `<div class="msg info">${t('Bevor ein Sync eine Datei löscht, kommt sie hierher – je Lauf in einen eigenen Ordner mit Datum und Uhrzeit, darunter der Name des Syncs.')}</div><div class="msg err">⚠ ${t('Hier NICHT den Ordner wählen, der synchronisiert werden soll, sondern einen eigenen, leeren Ordner.')}${first ? ' ' + t('Quelle und Ziel des Syncs kommen im nächsten Schritt.') : ''}</div>${syncPickHtml('z', t('Rechner und Ordner'), cur)}`,
    buttons: [{ label: t('Abbrechen'), value: false }, { label: t('Prüfen und speichern'), cls: 'primary', action: async (m, close) => {
      p.say(t('Prüfe Lesen und Schreiben …'));
      try { await api('sync/backup', { json: p.get() }); toast(t('Gespeichert'), 'ok'); close(true); } catch (e) { p.say('✗ ' + e.message, 'err'); }
      return false;
    } }],
    onOpen: (m) => { p = syncPick(m, 'z', cur); },
  });
}

// Sync anlegen (s = null) oder bearbeiten; mit copy (Name der Kopie) wird aus s ein neuer Auftrag, s bleibt unverändert.
async function syncDialog(s, copy) {
  const pn = AP(), o = otherPane();
  const def = (p) => (p && p.host ? { host: p.host, path: p.path } : null);
  const va = s ? s.a : def(pn), vb = s ? s.b : def(o) || (S.hosts[1] ? { host: S.hosts[1].id, path: '' } : null);
  const dir = s ? s.dir : 'both';
  let A, B;
  return modal({
    title: copy ? t('SYNC kopieren') : s ? t('SYNC bearbeiten') : t('SYNC hinzufügen'), cls: 'wide sy-dlg',
    body: `<div class="sy-two">${syncPickHtml('a', t('Ordner 1'), va)}${syncPickHtml('b', t('Ordner 2'), vb)}</div>
      <div class="field"><label>${t('Richtung')}</label><div class="radio-row sy-dir">
        ${[['both', t('Beide Richtungen')], ['ab', ''], ['ba', '']].map(([v, l]) => `<label><input type="radio" name="sydir" value="${v}" ${dir === v ? 'checked' : ''}> <span>${SYNC_ARROW[v]} ${l}</span></label>`).join('')}</div></div>
      <label class="chk"><input type="checkbox" class="sy-d" ${!s || s.del ? 'checked' : ''}> ${t('Gelöschte Dateien auch auf der anderen Seite löschen – sie kommen vorher in den BACKUP-Ordner')}</label>
      <div class="frow">
        <div class="field"><label>${t('Name')}</label><input class="sy-n" spellcheck="false" maxlength="80" value="${esc(copy || (s ? s.name : ''))}" placeholder="${t('z. B. Bilder')}"></div>
        <div class="field"><label>${t('Crontab-Zeile (leer = nur von Hand)')}</label><input class="sy-c" spellcheck="false" value="${esc(s ? s.cron : '')}" placeholder="0 2 * * *" list="syCron"><datalist id="syCron"><option value="0 2 * * *">${t('täglich 2:00 Uhr')}</option><option value="0 * * * *">${t('jede Stunde')}</option><option value="*/15 * * * *">${t('alle 15 Minuten')}</option><option value="0 20 * * 0">${t('sonntags 20:00 Uhr')}</option></datalist></div>
      </div>
      <div class="fw-msg sy-cn"></div>
      <label class="chk"><input type="checkbox" class="sy-o" ${s && s.onstart ? 'checked' : ''}> ${t('Wenn einer der beiden Rechner eingeschaltet wird, starten nach')} <input type="number" class="sy-s" min="0" max="86400" value="${s ? s.delay : 60}"> ${t('Sekunden')}</label>
      <div class="msg err sy-e" hidden></div>`,
    buttons: [{ label: t('Abbrechen'), value: false }, { label: t('Prüfen und speichern'), cls: 'primary', action: async (m, close) => {
      const err = $('.sy-e', m), fail = (x) => { err.hidden = false; err.textContent = x; };
      err.hidden = true;
      if (!$('.sy-n', m).value.trim()) { fail(t('Bitte einen Namen eingeben')); $('.sy-n', m).focus(); return false; }
      const same = (x, y) => s && !copy && x.host === y.host && x.path === y.path;       // unveränderte Ordner nicht prüfen: Rechner darf aus sein
      const a = A.get(), b = B.get();
      const [ra, rb] = await Promise.all([same(a, s && s.a) ? a : A.check(), same(b, s && s.b) ? b : B.check()]);
      if (!ra || !rb) return false;
      if (ra.clock != null && rb.clock != null && Math.abs(ra.clock - rb.clock) > 120) toast(t('Achtung: Die Uhren der beiden Rechner gehen auseinander – „neuer“ kann falsch sein'), 'err');
      try {
        await api('sync', { json: { id: s && !copy ? s.id : undefined, name: $('.sy-n', m).value, a: { host: ra.host, path: ra.path }, b: { host: rb.host, path: rb.path }, dir: $('input[name=sydir]:checked', m).value, del: $('.sy-d', m).checked, cron: $('.sy-c', m).value, onstart: $('.sy-o', m).checked, delay: $('.sy-s', m).value } });
        close(true);
      } catch (e) { fail(e.message); }
      return false;
    } }],
    onOpen: (m) => {
      A = syncPick(m, 'a', va); B = syncPick(m, 'b', vb);
      const lab = () => {
        const n = [A, B].map((x) => syncHostName(x.get().host)), r = m.querySelectorAll('.sy-dir span');
        const [x, y] = n[0] === n[1] ? [t('Ordner 1'), t('Ordner 2')] : n;
        r[1].textContent = `→ ${t('Nur von {a} nach {b}', { a: x, b: y })}`;
        r[2].textContent = `← ${t('Nur von {a} nach {b}', { a: y, b: x })}`;
      };
      m.querySelectorAll('.sp-host').forEach((x) => x.addEventListener('change', lab));
      lab();
      const c = $('.sy-c', m), cn = $('.sy-cn', m);
      let tm = 0;
      const chk = () => { clearTimeout(tm); tm = setTimeout(async () => {
        const v = c.value.trim();
        if (!v) { cn.textContent = ''; return; }
        try { const r = await api('sync/cron?' + qs({ expr: v })); if (c.value.trim() === v) { cn.className = 'fw-msg sy-cn ok'; cn.textContent = `${t('Nächste Läufe')}: ${r.next.map(syncWhen).join('  ·  ')}`; } }
        catch (e) { if (c.value.trim() === v) { cn.className = 'fw-msg sy-cn err'; cn.textContent = e.message; } }
      }, 300); };
      c.oninput = chk;
      chk();
    },
  });
}

// Aus den Favoriten starten: läuft im Hintergrund, meldet das Ergebnis und zeigt nötige Pläne zur Bestätigung.
async function syncFav(id) {
  const get = async () => (await api('sync')).syncs.find((x) => x.id === id);
  try {
    let s = await get(), confirm;
    if (!s) { toast(t('Diesen Sync gibt es nicht mehr'), 'err'); return; }
    if (s.job) { toast(t('„{n}“ läuft schon', { n: s.name })); return; }
    for (;;) {
      if (s.pending) { confirm = await syncPlan(s); if (!confirm) return; }
      await api(`sync/${id}/run`, { json: { confirm } });
      confirm = undefined;
      toast(t('SYNC „{n}“ gestartet', { n: s.name }));
      pollJobs();
      do { await new Promise((ok) => setTimeout(ok, 1200)); s = await get(); } while (s && s.job);
      if (!s) return;
      if (!s.pending) break;
    }
    if (s.last) toast(`SYNC „${s.name}“: ${s.last.ok ? '✓' : '✗'} ${s.last.msg || ''}`, s.last.ok ? 'ok' : 'err');
  } catch (e) { toast(e.message, 'err'); }
}

// Plan zeigen (erster Lauf oder ungewöhnlich viele Löschungen); liefert die Prüfsumme zum Bestätigen oder null.
async function syncPlan(s) {
  let p;
  try { p = (await api(`sync/${s.id}/last`)).pending; } catch (e) { toast(e.message, 'err'); return null; }
  if (!p) return null;
  const row = (k) => `<tr><td>${t(k === 'a' ? 'Ordner 1' : 'Ordner 2')} → ${esc(p.names[k])}</td><td>${t('{n} Dateien', { n: p.copy[k] })} (${fmtSize(p.size[k])})</td><td class="${p.del[k] ? 'sy-bad' : ''}">${t('{n} löschen', { n: p.del[k] })}</td></tr>`;
  return modal({
    title: `${t('Das wird gemacht')}: ${s.name}`, cls: 'wide',
    body: `${p.danger ? `<div class="msg err">⚠ ${esc(p.danger)}</div>` : ''}
      ${p.first ? `<div class="msg info">${t('Erster Lauf: Bitte den Plan prüfen. Nach einem fehlerfreien Lauf arbeitet dieser Sync ohne Rückfrage, auch über Crontab und nach dem Einschalten.')}</div>` : ''}
      <table class="si-tab">${row('a')}${row('b')}<tr><td>${t('Unverändert')}</td><td>${p.same}</td><td></td></tr></table>
      ${p.notes.length ? `<pre class="in-pre sy-pre sy-warn">${esc(p.notes.map((x) => '⚠ ' + x).join('\n'))}</pre>` : ''}
      ${p.acts.length ? `<pre class="in-pre sy-pre">${esc(p.acts.join('\n'))}${p.more ? '\n' + esc(t('… und {n} weitere', { n: p.more })) : ''}</pre>` : ''}`,
    buttons: [{ label: t('Abbrechen'), value: null }, { label: p.danger ? t('JA, ausführen') : t('In Ordnung – ausführen'), cls: p.danger ? 'primary danger' : 'primary', value: p.token }],
  });
}

// Protokolldatei aller Syncs; das Neueste steht unten, das Fenster aktualisiert sich selbst.
function syncLogAll() {
  const open = $('.fw-synclog');
  if (open) { if (open.hidden) miniRestore(open); winRaise(open); return; }
  let timer = 0, old = null;
  const { el } = floatWin({
    title: t('SYNC-Log'), icon: 'info', cls: 'fw-out fw-synclog', w: 980,
    body: `<div class="fw-row"><button class="btn sl-dl">${t('Herunterladen')}</button><label class="chk"><input type="checkbox" class="sl-err"> ${t('nur Fehler und Hinweise')}</label><span class="fw-msg sl-msg"></span></div><pre class="so-pre"></pre>`,
    onClose: () => clearTimeout(timer),
  });
  const pre = $('.so-pre', el), err = $('.sl-err', el), msg = $('.sl-msg', el);
  const draw = () => {
    const end = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
    const x = err.checked ? old.split('\n').filter((l) => /\] (✗|⚠|⏭)/.test(l)).join('\n') : old;
    pre.textContent = x || t('Noch keine Einträge');
    if (end) pre.scrollTop = pre.scrollHeight;
  };
  const load = async () => {
    clearTimeout(timer);
    try {
      const d = await api('sync/log');
      msg.textContent = d.cut ? t('Gekürzt – alles über „Herunterladen“') : '';
      if (d.text !== old && (old === null || getSelection().isCollapsed)) { old = d.text; draw(); }
    } catch (e) { msg.textContent = e.message; }
    if (el.isConnected) timer = setTimeout(load, 3000);
  };
  $('.sl-dl', el).onclick = () => { const a = document.createElement('a'); a.href = 'api/sync/log?dl=1'; a.download = 'sync.log'; a.click(); };
  err.onchange = () => { if (old !== null) { draw(); pre.scrollTop = pre.scrollHeight; } };
  load();
}

// Protokoll des letzten Laufs.
async function syncLog(s) {
  try {
    const d = await api(`sync/${s.id}/last`);
    floatWin({ title: `SYNC: ${s.name} – ${d.t ? syncWhen(d.t) : ''}`, icon: 'refresh', cls: 'fw-out', w: 760, body: `<pre class="so-pre">${esc(d.log.join('\n') || t('noch nie'))}</pre>` });
  } catch (e) { toast(e.message, 'err'); }
}
