/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/haos.js – HAOS: Geräte in Home Assistant ein- und ausschalten.
 * Das Zugriffstoken liegt verschlüsselt auf dem Server, die Anfragen an Home Assistant stellt er (/api/haos…).
 */
'use strict';
const HA_KINDS = { light: 'Licht', switch: 'Schalter', input_boolean: 'Helfer', fan: 'Lüfter', cover: 'Rollladen', climate: 'Heizung', humidifier: 'Luftfeuchte', media_player: 'Medien', siren: 'Sirene', automation: 'Automation', scene: 'Szene', script: 'Skript' };

function haosWin() {
  const open = $('.fw-haos');
  if (open) { if (open.hidden) miniRestore(open); winRaise(open); return; }
  let D = null, timer = 0, sig = '', seq = 0;
  const wait = new Map();                    // Gerät → {on, t}: geschaltet, Home Assistant meldet den neuen Zustand gleich
  const { el } = floatWin({
    title: 'HAOS – Home Assistant', icon: 'haos', cls: 'fw-info fw-haos', w: 720,
    body: `<div class="fw-row"><input class="ha-q" placeholder="${t('Gerät oder Raum suchen …')}" spellcheck="false"><select class="ha-k" style="flex:none"></select><button class="fw-ib ha-cfg" title="${t('Adresse und Token')}">${svg('more')}</button></div><div class="si-body ha-list"></div>`,
    onClose: () => clearTimeout(timer),
  });
  const list = $('.ha-list', el), q = $('.ha-q', el), kind = $('.ha-k', el);
  function draw() {
    const f = q.value.trim().toLowerCase(), k = LS.get('haKind', ''), pins = new Set(D.pins), kinds = [...new Set(D.items.map((i) => i.dom))];
    const s1 = JSON.stringify([D, f, k, [...wait.keys()]]);
    if (s1 === sig) return;
    sig = s1;
    kind.innerHTML = `<option value="">${t('Alle Geräte')}</option><option value="*">★ ${t('Angeheftete')}</option>${Object.keys(HA_KINDS).filter((x) => kinds.includes(x)).map((x) => `<option value="${x}">${t(HA_KINDS[x])}</option>`).join('')}`;
    kind.value = k;
    if (kind.selectedIndex < 0) kind.value = '';
    const items = D.items.filter((i) => (!kind.value || (kind.value === '*' ? pins.has(i.id) : i.dom === kind.value)) && (!f || `${i.name} ${i.area} ${i.id}`.toLowerCase().includes(f)));
    const groups = new Map();
    for (const i of items) { const g = pins.has(i.id) ? '★ ' + t('Angeheftete') : i.area || t('Ohne Raum'); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); }
    const rank = (g) => (g[0] === '★' ? 0 : g === t('Ohne Raum') ? 2 : 1);
    const top = list.scrollTop;
    list.innerHTML = [...groups].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], LOC)).map(([g, l]) => `<section><h4>${esc(g)} <em>${l.length}</em></h4><div class="ha-grid">${l.map((i) => {
      const w = wait.get(i.id), on = w ? w.on : i.on, once = i.dom === 'scene' || i.dom === 'script';
      return `<div class="ha-dev ${on && !once ? 'on' : ''} ${i.gone ? 'gone' : ''} ${w ? 'wait' : ''}" data-id="${esc(i.id)}"><button class="ha-pin ${pins.has(i.id) ? 'on' : ''}" title="${t('Oben anheften')}">${svg('star')}</button>
        <div class="ha-n" title="${esc(i.id)}"><b>${esc(i.name)}</b><small>${t(HA_KINDS[i.dom])}${i.gone ? ' · ' + t('nicht erreichbar') : i.info ? ' · ' + esc(i.info) : ''}</small></div>
        ${once ? `<button class="btn ha-run" ${i.gone ? 'disabled' : ''}>${t('Ausführen')}</button>` : i.dom === 'cover' ? `<button class="btn ha-up" ${i.gone ? 'disabled' : ''}>${t('Auf')}</button><button class="btn ha-dn" ${i.gone ? 'disabled' : ''}>${t('Zu')}</button>` : `<button class="ha-sw" role="switch" aria-checked="${on}" aria-label="${esc(i.name)}" title="${on ? t('Ausschalten') : t('Einschalten')}" ${i.gone ? 'disabled' : ''}><i></i></button>`}</div>`;
    }).join('')}</div></section>`).join('') || `<div class="fw-msg">${D.items.length ? t('Nichts gefunden') : t('Home Assistant meldet keine schaltbaren Geräte.')}</div>`;
    list.scrollTop = top;
  }
  async function set(id, on) {
    wait.set(id, { on, t: Date.now() });
    draw();
    try { await api('haos/switch', { json: { id, on } }); } catch (e) { wait.delete(id); toast(e.message, 'err'); }
    load();
  }
  list.onclick = (e) => {
    const d = e.target.closest('.ha-dev'), b = e.target.closest('button');
    if (!d || !b) return;
    const i = D.items.find((x) => x.id === d.dataset.id);
    if (b.matches('.ha-pin')) {
      D.pins = D.pins.includes(i.id) ? D.pins.filter((x) => x !== i.id) : [...D.pins, i.id];
      draw();
      api('haos/config', { json: { pins: D.pins } }).catch((x) => toast(x.message, 'err'));
    } else if (b.matches('.ha-sw')) set(i.id, !(wait.get(i.id) || i).on);
    else if (b.matches('.ha-up')) set(i.id, true);
    else if (b.matches('.ha-dn')) set(i.id, false);
    else if (b.matches('.ha-run')) { set(i.id, true); toast(t('„{n}“ ausgelöst', { n: i.name }), 'ok'); }
  };
  async function load() {
    clearTimeout(timer);
    if (!el.isConnected) return;
    const my = ++seq;
    if (!el.hidden && !document.hidden) {
      try {
        const d = await api('haos');
        if (my !== seq) return;
        for (const [id, w] of wait) if (Date.now() - w.t > 6000 || d.items.find((x) => x.id === id)?.on === w.on) wait.delete(id);
        D = d;
        draw();
      } catch (e) {
        if (my !== seq) return;
        sig = '';
        list.innerHTML = `<div class="fw-msg err">${esc(e.message)}</div>`;
      }
    }
    timer = setTimeout(load, wait.size ? 700 : 3000);
  }
  q.oninput = () => { if (D) draw(); };
  kind.onchange = () => { LS.set('haKind', kind.value); if (D) draw(); };
  $('.ha-cfg', el).onclick = async () => { if (await haosConfig()) { D = null; sig = ''; load(); } };
  (async () => {
    let c = {};
    try { c = await api('haos/config'); } catch (e) { toast(e.message, 'err'); }
    if (!c.has_token) {
      list.innerHTML = `<div class="fw-msg">${t('Zuerst Adresse und Token von Home Assistant eintragen (Knopf rechts oben).')}</div>`;
      if (!(await haosConfig(c))) return;
    }
    load();
  })();
}

// Adresse und Token eingeben; geprüft wird beim Speichern. Liefert true, wenn sich etwas geändert hat.
async function haosConfig(c) {
  if (!c || c.url === undefined) { try { c = await api('haos/config'); } catch (e) { toast(e.message, 'err'); return false; } }
  return modal({
    title: 'Home Assistant', cls: 'dk-dlg',
    body: `<div class="field"><label>${t('Adresse')}</label><input class="ha-u" spellcheck="false" value="${esc(c.url)}" placeholder="http://192.168.0.20:8123" autofocus></div>
      <div class="field"><label>${t('Langlebiges Zugriffstoken')}</label><input class="ha-t" type="password" autocomplete="new-password" placeholder="${c.has_token ? t('gespeichert – leer lassen = behalten') : ''}">
        <span class="hint">${t('In Home Assistant: links unten auf den eigenen Namen → Sicherheit → „Langlebige Zugriffstoken“ → Token erstellen und hier einfügen. Es wird verschlüsselt auf dem Server gespeichert.')}</span></div>
      <label class="chk"><input type="checkbox" class="ha-v" ${c.verify ? 'checked' : ''}> ${t('Bei https das Zertifikat prüfen')}</label><div class="msg err ha-e" hidden></div>`,
    buttons: [...(c.has_token ? [{ label: t('Zugang löschen'), cls: 'danger', left: true, action: async (m, close) => { try { await api('haos/config', { json: { clear: true } }); close(true); } catch (e) { toast(e.message, 'err'); } return false; } }] : []),
      { label: t('Abbrechen'), value: false }, { label: t('Prüfen und speichern'), cls: 'primary', default: true, action: async (m, close) => {
        const err = $('.ha-e', m);
        err.hidden = true;
        try { await api('haos/config', { json: { url: $('.ha-u', m).value, token: $('.ha-t', m).value, verify: $('.ha-v', m).checked } }); close(true); } catch (e) { err.hidden = false; err.textContent = e.message; }
        return false;
      } }],
  });
}
