/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * SSH File Copy – Copyright (C) 2026 kamm3330 and contributors (siehe LICENSE)
 *
 * web/word.js – WORD: kleine Textverarbeitung auf weißen DIN-A4-Blättern.
 *   wordWin()     Fenster: Formatieren, Bilder (Datei, Rechner, Bildschirmfoto, Strg+V), Rechtschreibung, Drucken, PDF
 *   wdClean()     fremdes HTML (Einfügen, Öffnen) auf die wenigen erlaubten Elemente zurückführen
 *   wdSegs() …    Format-Modell: Schrift, Größe, Farbe, Listen und Rückgängig ohne die Befehle des Browsers
 *   wdPdf()       PDF direkt im Browser schreiben – Text bleibt Text, Seiten genau wie am Bildschirm
 * Gespeichert wird eine einzelne HTML-Datei (Bilder darin eingebettet), die auch jeder Browser anzeigt.
 *
 * Seiten: Der Text ist EIN durchlaufendes Element. Ein unsichtbares Float (::before) mit shape-outside sperrt die
 * Bereiche zwischen den Blättern, Zeilen rutschen dadurch von selbst auf die nächste Seite. (Aufzählungszeichen sind
 * deshalb Teil der Zeile: die des Browsers würden dem Float ausweichen und rechts landen. Aus demselben Grund ist jede
 * Tabellenzeile eine eigene Inline-Tabelle; eine ganze Tabelle rutschte sonst unter das Float.)
 */
'use strict';
const WD = { W: 794, H: 1123, M: 76, G: 24 };         // Blatt 210 × 297 mm bei 96 dpi, Rand 20 mm, Abstand der Blätter
const WD_FONTS = { Arial: 'Arial, "Liberation Sans", Helvetica, sans-serif', 'Times New Roman': '"Times New Roman", "Liberation Serif", Times, serif', 'Courier New': '"Courier New", "Liberation Mono", Courier, monospace' };
const WD_COLS = ['#000000', '#444444', '#7f7f7f', '#bfbfbf', '#ffffff', '#c00000', '#ff0000', '#ff8000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#006100', '#00b0f0', '#0070c0', '#0000ff', '#002060', '#7030a0', '#ff00ff', '#8b4513',
  '#ffc7ce', '#ffe0b3', '#fff2a8', '#c6efce', '#bdf5f5', '#cfe2ff', '#e4d3f5', '#f2f2f2'];
const WD_SYMS = [['Häufig', '€ § © ® ™ ° • – — … „ “ ‚ ‘ « » ¶ † ‡ ‰ № ℓ ℮ ½ ¼ ¾ ⅓ ⅔ ¹ ² ³'], ['Zeichen', '✓ ✔ ✗ ✘ ☐ ☑ ☒ ★ ☆ ● ○ ■ □ ▲ ▼ ◆ ◇ ♥ ♦ ♣ ♠ ☎ ✉ ✂ ✎ ⚠ ⚡ ☀ ☁ ☂ ♪ ♫ ♀ ♂ ⌂'], ['Pfeile', '← → ↑ ↓ ↔ ↕ ↖ ↗ ↘ ↙ ⇐ ⇒ ⇑ ⇓ ⇔ ↩ ↪ ➔ ➜'],
  ['Mathematik', '± × ÷ · ≠ ≈ ≡ ≤ ≥ ∞ √ ∑ ∏ ∫ ∂ ∆ ∇ ∈ ∉ ∩ ∪ ⊂ ⊃ ∅ ∀ ∃ ∧ ∨ ¬ ∠ ⊥ ∥ µ Ω ⌀'], ['Griechisch', 'α β γ δ ε ζ η θ ι κ λ μ ν ξ π ρ σ τ υ φ χ ψ ω Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω'], ['Währung', '€ $ £ ¥ ¢ ₣ ₤ ₽ ₹ ₺ ₿'], ['Buchstaben', 'Ä Ö Ü ä ö ü ß ẞ é è ê ë á à â å æ ç í ì î ï ñ ó ò ô ø œ š ž ú ù û ý É È À Å Æ Ç Ñ Ø Œ Š Ž'], ['Smileys', '😀 🙂 😉 😎 😍 😢 😡 👍 👎 👋 🙏 ❤ 🎉 🎂 🎁 🌹 🍀 ☕ 🚗 🏠 📞 📧 📅 📌 🔒 🔑 💡']];
const WD_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 60, 72, 96];
const WD_TEXT = `font: 11pt/1.35 ${WD_FONTS.Arial}; color: #000; overflow-wrap: anywhere; white-space: pre-wrap; tab-size: 8;`;
// Aussehen des Textes – für den Bildschirm, den Druck und die gespeicherte Datei gleich
const WD_CSS = (s) => `${s} p { margin: 0 0 6pt; } ${s} h1 { font-size: 20pt; line-height: 1.2; margin: 0 0 8pt; } ${s} h2 { font-size: 16pt; line-height: 1.2; margin: 0 0 6pt; } ${s} h3 { font-size: 13pt; line-height: 1.25; margin: 0 0 5pt; }
${s} ul, ${s} ol { margin: 0 0 6pt; padding: 0 0 0 28px; } ${s} li { margin: 0 0 2pt; } ${s} img { max-width: 100%; max-height: 960px; vertical-align: bottom; object-fit: contain; } ${s} a { color: #0b57d0; }
${s} table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 0 0 6pt; } ${s} td, ${s} th { border: 1px solid #555; padding: 3px 6px; vertical-align: top; text-align: left; box-sizing: border-box; } ${s} th { background: #e8ebef; font-weight: bold; } ${s} :is(td, th) p { margin: 0; }`;
const WD_PAGE = `.wd-page { position: relative; box-sizing: border-box; width: ${WD.W}px; padding: ${WD.M}px; outline: 0; ${WD_TEXT} text-align: left; cursor: text; user-select: text; -webkit-user-select: text; }
.wd-page::before { content: ""; float: left; width: 100%; height: var(--wd-h); pointer-events: none; shape-outside: var(--wd-s); } .wd-page .wd-pb { overflow: hidden; }
.wd-page li { list-style: none; } .wd-page li::before { content: "•"; display: inline-block; box-sizing: border-box; width: 28px; margin-left: -28px; padding-right: 6px; text-align: right; text-indent: 0; }
.wd-page ol > li::before { content: counter(list-item) "."; }
${WD_CSS('.wd-page')}
.wd-page table, .wd-page tbody { display: block; } .wd-page tbody { font-size: 0; line-height: 0; }
.wd-page tr { display: inline-table; box-sizing: border-box; table-layout: fixed; border-collapse: collapse; width: 100%; margin-bottom: -1px; vertical-align: top; } .wd-page td, .wd-page th { font-size: 11pt; line-height: 1.35; }`;

// ---------------------------------------------------------------- HTML säubern
const wdFont = (f) => (/courier|mono|consol/i.test(f) ? 'Courier New' : /arial|helvet|sans|verdana|calibri|segoe|tahoma/i.test(f) ? 'Arial' : /times|serif|georgia|garamond|cambria/i.test(f) ? 'Times New Roman' : '');
// root (aus einem DOMParser-Dokument, darin läuft kein Skript) → sauberes HTML. own = von WORD selbst, dann bleiben Farben und Größen.
function wdClean(root, own) {
  const DROP = /^(SCRIPT|STYLE|TITLE|META|LINK|HEAD|IFRAME|OBJECT|EMBED|SVG|MATH|TEMPLATE|NOSCRIPT|VIDEO|AUDIO|CANVAS|INPUT|SELECT|TEXTAREA|BUTTON)$/i;
  const BLOCK = 'p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,table,tr,pre,blockquote,section,article,header,footer,main,aside,figure,hr';
  const INLINE = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', CITE: 'i', U: 'u', INS: 'u', S: 's', STRIKE: 's', DEL: 's', SUB: 'sub', SUP: 'sup' };
  const mk = (tag) => document.createElement(tag);
  let lost = 0;
  const style = (n, to, block) => {
    const s = n.style, o = to.style;
    if (!s) return;
    if (block) { if (/^(left|right|center|justify)$/.test(s.textAlign)) o.textAlign = s.textAlign; return; }
    if (/^(bold|bolder|[6-9]00)$/.test(s.fontWeight)) o.fontWeight = 'bold'; else if (own && /^(normal|400)$/.test(s.fontWeight)) o.fontWeight = 'normal';
    if (/italic|oblique/.test(s.fontStyle)) o.fontStyle = 'italic'; else if (own && s.fontStyle === 'normal') o.fontStyle = 'normal';
    const d = `${s.textDecorationLine} ${s.textDecoration}`;
    const l = [/underline/.test(d) && 'underline', /line-through/.test(d) && 'line-through'].filter(Boolean).join(' ');
    if (l) o.textDecorationLine = l;
    if (!own) return;                                        // Farben fremder Seiten (weiß auf dunkel …) passen nicht aufs weiße Blatt
    if (s.color) o.color = s.color;
    if (s.backgroundColor) o.backgroundColor = s.backgroundColor;
    if (wdFont(s.fontFamily)) o.fontFamily = WD_FONTS[wdFont(s.fontFamily)];
    const m = /^([\d.]+)(pt|px)$/.exec(s.fontSize);
    if (m) o.fontSize = Math.max(4, Math.min(200, m[2] === 'px' ? m[1] * 0.75 : +m[1])) + 'pt'; else if (/xxx-large/.test(s.fontSize)) o.fontSize = '36pt';
  };
  const kids = (n, to, pre) => { for (const c of n.childNodes) conv(c, to, pre); };
  function conv(n, to, pre) {
    if (n.nodeType === 3) {
      const x = own || pre ? n.nodeValue : n.nodeValue.replace(/[ \t\r\n\f]+/g, ' ');
      if (x.trim() || (x && to.lastChild && !/^(P|H\d|UL|OL|LI|DIV|TABLE)$/.test(to.lastChild.nodeName))) to.append(x);
      return;
    }
    if (n.nodeType !== 1 || DROP.test(n.tagName)) return;
    const tag = n.tagName.toUpperCase();
    if (tag === 'BR') { to.append(mk('br')); return; }
    if (tag === 'IMG') {
      if (!/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/.test(n.getAttribute('src') || '')) { lost++; return; }
      const i = mk('img');
      i.src = n.getAttribute('src');
      const w = parseFloat(n.style.width || n.getAttribute('width'));
      if (w > 0 && !/%/.test(n.style.width)) i.style.width = Math.min(WD.W - 2 * WD.M, w) + 'px';
      to.append(i);
      return;
    }
    if (own && n.classList.contains('wd-pb')) { to.append(wdBreak()); return; }
    if (INLINE[tag]) { const e = mk(INLINE[tag]); style(n, e); kids(n, e, pre); if (e.childNodes.length) to.append(e); return; }
    if (tag === 'A') {
      const h = n.getAttribute('href') || '';
      if (!/^(https?:|mailto:)/i.test(h)) { kids(n, to, pre); return; }
      const e = mk('a');
      e.href = h; style(n, e); kids(n, e, pre); to.append(e);
      return;
    }
    if (tag === 'TABLE') {
      const rows = [...n.rows].map((r) => [...r.cells].flatMap((c) => [c, ...Array(Math.min(29, Math.max(0, c.colSpan - 1))).fill(null)]).slice(0, 30)).filter((r) => r.length), cols = Math.max(0, ...rows.map((r) => r.length));
      if (cols > 1 && !n.parentElement.closest('table')) {        // Tabelle in Tabelle und einspaltige (Seitenlayout) werden Text
        const tb = mk('table'), body = mk('tbody');
        for (const r of rows) {
          const tr = mk('tr');
          for (let i = 0; i < cols; i++) {
            const c = r[i], td = mk((c || r.slice(0, i).findLast(Boolean))?.tagName === 'TH' ? 'th' : 'td');
            if (c) { const w = own && /^[\d.]+%$/.test(c.style.width) && c.style.width; if (w) td.style.width = w; kids(c, td, pre); wrap(td); }
            if (!td.childNodes.length) { const p = mk('p'); p.append(mk('br')); td.append(p); }
            tr.append(td);
          }
          body.append(tr);
        }
        tb.append(body); to.append(tb);
        return;
      }
      for (const r of rows) for (const c of r) if (c && cols === 1) { const box = mk('div'); kids(c, box, pre); wrap(box); to.append(...box.childNodes); }
      if (cols === 1) return;
    }
    if (tag === 'TR') { const p = mk('p'); [...n.cells].forEach((c, i) => { if (i) p.append('\t'); p.append(c.textContent.replace(/\s+/g, ' ').trim()); }); to.append(p); return; }
    if (/^(H[1-6]|UL|OL|LI)$/.test(tag)) {
      const e = mk(/^H[4-6]$/.test(tag) ? 'h3' : tag);
      if (tag === 'OL' && n.start > 1) e.start = Math.min(9999, n.start);
      style(n, e, true); kids(n, e, pre);
      if (tag === 'LI') for (const p of [...e.querySelectorAll(':scope > p')]) { if (p.previousSibling) p.before(mk('br')); p.replaceWith(...p.childNodes); }
      to.append(e);
      return;
    }
    if (n.matches(BLOCK)) {
      if (tag === 'HR') return;
      if (n.querySelector(BLOCK) && tag !== 'P') { const box = mk('div'); kids(n, box); wrap(box); to.append(...box.childNodes); return; }
      const p = mk('p');
      style(n, p, true); kids(n, p, pre || tag === 'PRE');
      if (!p.childNodes.length) p.append(mk('br'));
      to.append(p);
      return;
    }
    const e = mk('span');
    if (/^(CODE|TT|KBD|SAMP)$/.test(tag)) e.style.fontFamily = WD_FONTS['Courier New'];
    if (tag === 'FONT' && own) { if (/^#?\w+$/.test(n.color)) e.style.color = n.color; if (WD_FONTSIZE[n.size - 1]) e.style.fontSize = WD_FONTSIZE[n.size - 1] + 'pt'; if (wdFont(n.face)) e.style.fontFamily = WD_FONTS[wdFont(n.face)]; }
    style(n, e);
    if (e.getAttribute('style')) { kids(n, e, pre); if (e.childNodes.length) to.append(e); } else kids(n, to, pre);
  }
  // Loser Text zwischen Absätzen bekommt einen eigenen Absatz
  function wrap(box) {
    let p = null;
    for (const c of [...box.childNodes]) {
      if (/^(P|H[1-3]|UL|OL|DIV|TABLE)$/.test(c.nodeName)) { p = null; continue; }
      if (!p) { if (c.nodeType === 3 && !c.nodeValue.trim()) { c.remove(); continue; } p = mk('p'); c.before(p); }
      p.append(c);
    }
  }
  const out = mk('div');
  kids(root, out);
  const inline = !out.querySelector('p,h1,h2,h3,ul,ol,div,table');
  if (!inline) wrap(out);
  return { html: out.innerHTML, inline, lost, text: out.textContent };
}
// ---------------------------------------------------------------- Format-Modell
// Der Browser wird nur zum Tippen benutzt. Alles, was den Text gestaltet, rechnet WORD selbst: Ein Absatz ist eine Reihe von
// Stücken { t: Text | n: Bild/Umbruch, a: Merkmale }, und jedes Stück wird immer gleich geschrieben – als ein <span> mit allen
// Angaben. (Die eingebauten Befehle liefern je Browser anderes HTML: Firefox kennt z. B. nur sieben Schriftgrößen.)
const WD_BL = /^(P|H[1-6]|UL|OL|LI|TABLE|TBODY|THEAD|TFOOT|TR|TD|TH|DIV)$/;
const WD_FONTSIZE = [8, 10, 12, 14, 18, 24, 36];       // <font size="1–7">, steht in Dokumenten, die früher mit Firefox entstanden
const wdPt = (v) => { const m = /^([\d.]+)(pt|px)$/.exec(v || ''); return m ? Math.max(4, Math.min(200, Math.round((m[2] === 'px' ? m[1] * 0.75 : +m[1]) * 2) / 2)) : /xxx-large/.test(v) ? 36 : 0; };
// Merkmale: b i u s (ja/nein), size (Punkt), font, color, bg, v (sub/sup), href
function wdAttr(e, a) {
  const o = { ...a }, s = e.style, tag = e.nodeName;
  if (/^(B|STRONG)$/.test(tag)) o.b = true; else if (/^(I|EM)$/.test(tag)) o.i = true; else if (/^(U|INS)$/.test(tag)) o.u = true; else if (/^(S|STRIKE|DEL)$/.test(tag)) o.s = true;
  else if (/^(SUB|SUP)$/.test(tag)) o.v = tag.toLowerCase(); else if (tag === 'A' && e.getAttribute('href')) o.href = e.getAttribute('href');
  else if (tag === 'FONT') { if (WD_FONTSIZE[e.size - 1]) o.size = WD_FONTSIZE[e.size - 1]; if (e.color) o.color = e.color; if (wdFont(e.face)) o.font = wdFont(e.face); }
  if (/^(bold|bolder|[6-9]00)$/.test(s.fontWeight)) o.b = true; else if (/^(normal|[1-5]00)$/.test(s.fontWeight)) o.b = false;
  if (/italic|oblique/.test(s.fontStyle)) o.i = true; else if (s.fontStyle === 'normal') o.i = false;
  const d = `${s.textDecorationLine} ${s.textDecoration}`;
  if (/underline/.test(d)) o.u = true;
  if (/line-through/.test(d)) o.s = true;
  if (s.color && !/inherit|initial|unset|var/.test(s.color)) o.color = s.color;
  if (s.backgroundColor && !/inherit|initial|unset|var/.test(s.backgroundColor)) { if (/transparent|^rgba\(.*, 0\)/.test(s.backgroundColor)) delete o.bg; else o.bg = s.backgroundColor; }
  if (wdFont(s.fontFamily)) o.font = wdFont(s.fontFamily);
  if (wdPt(s.fontSize)) o.size = wdPt(s.fontSize);
  return o;
}
const wdStyle = (a) => [a.font && `font-family: ${WD_FONTS[a.font].replace(/"/g, "'")}`, a.size && `font-size: ${a.size}pt`, a.b !== undefined && `font-weight: ${a.b ? 'bold' : 'normal'}`, a.i !== undefined && `font-style: ${a.i ? 'italic' : 'normal'}`,
  (a.u || a.s) && `text-decoration-line: ${[a.u && 'underline', a.s && 'line-through'].filter(Boolean).join(' ')}`, a.color && `color: ${a.color}`, a.bg && `background-color: ${a.bg}`].filter(Boolean).join('; ');
const wdSame = (a, b) => wdStyle(a) === wdStyle(b) && a.v === b.v && a.href === b.href;
// Alle Textstrecken unter root in Lesereihenfolge: { el: Absatz, nodes: seine Knoten ohne Unterlisten }
function wdSegs(root) {
  const out = [];
  (function walk(el) {
    const no = /^(UL|OL|TABLE|TBODY|THEAD|TFOOT|TR)$/.test(el.nodeName), loose = el === root || /^(DIV|TD|TH)$/.test(el.nodeName);
    let cur = null;
    for (const n of el.childNodes) {
      if (n.nodeType === 1 && WD_BL.test(n.nodeName)) { cur = null; if (!n.classList.contains('wd-pb')) walk(n); continue; }
      if (no || (n.nodeType !== 1 && n.nodeType !== 3) || (!cur && loose && n.nodeType === 3 && !n.nodeValue.trim())) continue;
      if (!cur) out.push(cur = { el, nodes: [] });
      cur.nodes.push(n);
    }
  })(root);
  return out;
}
const wdLeaf = (n) => n.nodeType === 3 || n.nodeName === 'BR' || n.nodeName === 'IMG';
function wdLeaves(seg) { const out = [], rec = (n) => { if (wdLeaf(n)) out.push(n); else n.childNodes.forEach(rec); }; seg.nodes.forEach(rec); return out; }
// Größe, die am Absatz selbst steht (siehe wdSizes)
const wdBase = (el) => { for (let e = el; e && !e.classList.contains('wd-page'); e = e.parentElement) if (wdPt(e.style.fontSize)) return { size: wdPt(e.style.fontSize) }; return {}; };
function wdRuns(seg, base = wdBase(seg.el)) {
  const out = [], rec = (n, a) => { if (n.nodeType === 3) { if (n.nodeValue) out.push({ t: n.nodeValue, a }); } else if (wdLeaf(n)) out.push({ n, a }); else if (n.nodeType === 1) { const b = wdAttr(n, a); n.childNodes.forEach((c) => rec(c, b)); } };
  seg.nodes.forEach((n) => rec(n, base));
  return out;
}
const wdLen = (runs) => runs.reduce((n, r) => n + (r.n ? 1 : r.t.length), 0);
// Stücke bei from und to teilen; hit = liegt dazwischen
function wdCut(runs, from, to) {
  const out = [];
  let p = 0;
  for (const r of runs) {
    const l = r.n ? 1 : r.t.length;
    if (r.n) out.push({ ...r, hit: p >= from && p < to });
    else { const x = Math.max(0, Math.min(l, from - p)), y = Math.max(x, Math.min(l, to - p)); for (const [i, j, hit] of [[0, x, false], [x, y, true], [y, l, false]]) if (j > i) out.push({ t: r.t.slice(i, j), a: r.a, hit }); }
    p += l;
  }
  return out;
}
function wdRender(seg, runs) {
  const mk = (tag) => document.createElement(tag), mark = document.createComment(''), out = [], list = [];
  if (seg.nodes.length) seg.nodes[0].before(mark); else seg.el.prepend(mark);
  seg.nodes.forEach((n) => n.remove());
  for (const r of runs) { const l = list[list.length - 1]; if (!r.n && !r.t) continue; if (l && !l.n && !r.n && wdSame(l.a, r.a)) l.t += r.t; else list.push({ ...r }); }
  if (!list.length) list.push({ n: mk('br'), a: runs.length ? runs[runs.length - 1].a : {} });
  let link = null;
  for (const r of list) {
    let n = r.n || document.createTextNode(r.t);
    const st = n.nodeName === 'IMG' ? '' : wdStyle(r.a);
    if (r.a.v && !r.n) { const v = mk(r.a.v); v.append(n); n = v; }
    if (st) { const s = mk('span'); s.style.cssText = st; s.append(n); n = s; }
    if (r.a.href) { if (!link || link.getAttribute('href') !== r.a.href) { link = mk('a'); link.setAttribute('href', r.a.href); out.push(link); } link.append(n); } else { link = null; out.push(n); }
  }
  mark.replaceWith(...out);
  seg.nodes = out;
}
// Hat ein ganzer Absatz dieselbe Größe, bekommt sie auch der Absatz selbst: Dann passen Zeilenhöhe, Aufzählungszeichen und
// leere Zeilen dazu. Vorher jedem Stück seine eigene Größe geben, damit sich beim Ändern am Absatz nichts verschiebt.
function wdSizes(segs) {
  let moved = false;
  for (const g of segs) if (wdBase(g.el).size && wdRuns(g, {}).some((r) => !r.a.size && r.n?.nodeName !== 'IMG')) { wdRender(g, wdRuns(g)); moved = true; }
  for (const g of segs) {
    if (!/^(P|H\d|LI)$/.test(g.el.nodeName)) continue;
    const s = new Set(wdRuns(g, {}).filter((r) => r.n?.nodeName !== 'IMG').map((r) => r.a.size || 0)), v = s.size === 1 && [...s][0] ? [...s][0] + 'pt' : '';
    if (g.el.style.fontSize !== v) g.el.style.fontSize = v;
    if (!g.el.getAttribute('style')) g.el.removeAttribute('style');
  }
  return moved;                                        // true = Knoten getauscht, der Cursor muss neu gesetzt werden
}

function wdBreak() { const d = document.createElement('div'); d.className = 'wd-pb'; d.contentEditable = 'false'; d.append(document.createElement('br')); return d; }
const wdParse = (html) => new DOMParser().parseFromString(html, 'text/html');
const wdOwn = (doc) => /SSH File Copy WORD/.test(doc.querySelector('meta[name=generator]')?.content || '');

// Bilddatei für das Dokument vorbereiten: verkleinern (mehr als 1800 Pixel braucht kein A4-Blatt), Fotos als JPEG.
async function wdImage(blob) {
  const u = URL.createObjectURL(blob), im = new Image();
  try {
    await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error(t('Das ist kein Bild, das der Browser anzeigen kann'))); im.src = u; });
    const w = im.naturalWidth || 600, h = im.naturalHeight || 400, k = Math.min(1, 1800 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return { src: /jpe?g|webp/.test(blob.type) ? c.toDataURL('image/jpeg', 0.9) : c.toDataURL('image/png'), w };
  } finally { URL.revokeObjectURL(u); }
}

// ---------------------------------------------------------------- Fenster
async function wordWin() {
  const open = $('.wd-bg');
  if (open) { winRaise(open); return; }
  if (!$('#wdCss')) { const s = document.createElement('style'); s.id = 'wdCss'; s.textContent = WD_PAGE; document.head.appendChild(s); }
  const file = { host: '', path: '' };
  let dirty = false, range = null, scale = 1, pages = 1, img = null;
  const bg = document.createElement('div');
  bg.className = 'wd-bg';
  const tb = (a, ic, tip, txt) => `<button class="wt" data-a="${a}" title="${tip}">${ic ? svg(ic) : ''}${txt || ''}</button>`;
  bg.innerHTML = `<div class="wd"><div class="wd-head">${svg('word')}<div class="wd-title"><span class="nm"></span><i class="dirty" hidden> ●</i></div>${winBtns()}</div>
    <div class="wd-tools">${tb('new', 'newfile', t('Neues Dokument'))}${tb('open', 'open', t('Öffnen (Strg+O)'))}${tb('recent', 'history', t('Zuletzt geöffnet'))}${tb('save', 'save', t('Speichern (Strg+S)'))}${tb('saveas', 'saveas', t('Speichern unter …'))}${tb('pdf', '', t('Als PDF speichern'), '<b>PDF</b>')}${tb('print', 'print', t('Drucken (Strg+P)'))}<i class="sep"></i>
      ${tb('undo', 'undo', t('Rückgängig (Strg+Z)'))}${tb('redo', 'redo', t('Wiederholen (Strg+Y)'))}<i class="sep"></i>
      <select class="w-block" title="${t('Absatzart')}"><option value="p">${t('Text')}</option><option value="h1">${t('Überschrift')} 1</option><option value="h2">${t('Überschrift')} 2</option><option value="h3">${t('Überschrift')} 3</option></select>
      <select class="w-font" title="${t('Schriftart')}">${Object.keys(WD_FONTS).map((f) => `<option>${f}</option>`).join('')}</select>
      <select class="w-size" title="${t('Schriftgröße')}">${WD_SIZES.map((n) => `<option>${n}</option>`).join('')}</select>
      ${tb('bold', '', t('Fett (Strg+B)'), `<b>${t('F')}</b>`)}${tb('italic', '', t('Kursiv (Strg+I)'), `<i>${t('K')}</i>`)}${tb('underline', '', t('Unterstrichen (Strg+U)'), '<u>U</u>')}${tb('strikeThrough', '', t('Durchgestrichen'), '<s>S</s>')}
      <button class="wt" data-a="fg" title="${t('Schriftfarbe')}"><b class="w-fgv">A</b></button><button class="wt" data-a="hl" title="${t('Markieren (Hintergrundfarbe)')}"><b class="w-bgv">A</b></button><i class="sep"></i>
      ${tb('justifyLeft', 'alignL', t('Linksbündig'))}${tb('justifyCenter', 'alignC', t('Zentriert'))}${tb('justifyRight', 'alignR', t('Rechtsbündig'))}${tb('justifyFull', 'alignJ', t('Blocksatz'))}${tb('insertUnorderedList', 'ul', t('Aufzählung'))}${tb('insertOrderedList', 'ol', t('Nummerierung'))}<i class="sep"></i>
      ${tb('img', 'image', t('Bild einfügen: Datei, Rechner oder Bildschirmfoto (auch Strg+V)'))}${tb('table', 'table', t('Tabelle einfügen – in einer Tabelle: Zeilen und Spalten ändern'))}${tb('symbol', 'omega', t('Symbol einfügen'))}${tb('break', 'pagebreak', t('Seitenumbruch einfügen (Strg+Enter)'))}${tb('removeFormat', 'clearfmt', t('Formatierung entfernen'))}${tb('spell', 'spell', t('Rechtschreibprüfung an/aus'))}</div>
    <div class="wd-pal" hidden></div>
    <div class="wd-sym" hidden></div>
    <div class="wd-scroll"><div class="wd-canvas"><div class="wd-zoom"><div class="wd-sheets"></div><div class="wd-page" contenteditable="true" spellcheck="false"></div><div class="wd-sel" hidden><span></span><b></b></div></div></div></div>
    <div class="wd-foot"><span class="w-info"></span><span class="sp"></span><button data-z="-1" title="${t('Kleiner')}">−</button><b class="w-zv" title="${t('Klick = Seitenbreite')}"></b><button data-z="1" title="${t('Größer')}">+</button></div>
    <input type="file" accept="image/*" multiple hidden></div>`;
  areaMount(bg);
  const page = $('.wd-page', bg), scroll = $('.wd-scroll', bg), canvas = $('.wd-canvas', bg), zoom = $('.wd-zoom', bg), sheets = $('.wd-sheets', bg), selBox = $('.wd-sel', bg), inp = $('input[type=file]', bg);
  const step = WD.H + WD.G;
  const EMPTY = '<p><br></p>';
  page.innerHTML = EMPTY;
  const ex = (c, v = null) => document.execCommand(c, false, v);

  // ---- Seiten
  // Sperrzonen für n Blätter setzen (Koordinaten ab dem oberen Textrand)
  function shape(n) {
    const pt = ['0 0'];
    for (let i = 1; i < n; i++) { const a = i * step - WD.G - 2 * WD.M, b = i * step; pt.push(`0 ${a}px`, `100% ${a}px`, `100% ${b}px`, `0 ${b}px`); }
    pt.push(`0 ${n * step}px`);
    page.style.setProperty('--wd-h', n * step + 'px');
    page.style.setProperty('--wd-s', `polygon(${pt.join(',')})`);
  }
  const yOf = (r) => (r - page.getBoundingClientRect().top) / scale;
  const bottom = () => { const r = document.createRange(); r.selectNodeContents(page); return Math.max(WD.M, yOf(r.getBoundingClientRect().bottom)); };
  function layout() {
    if (bg.hidden || !bg.isConnected) return;
    let n = pages;
    for (let i = 0; i < 12; i++) {
      shape(n + 2);
      for (const b of page.querySelectorAll('.wd-pb')) { b.style.height = '1px'; const y = yOf(b.getBoundingClientRect().top); b.style.height = Math.max(1, (Math.floor(y / step) + 1) * step + WD.M - y) + 'px'; }
      const need = Math.max(1, Math.floor((bottom() - 1) / step) + 1);
      if (need <= n + 1) { n = need; break; }
      n = need;                                    // mehr Text als gesperrte Zonen: noch einmal mit mehr Blättern
    }
    pages = n;
    shape(n + 2);
    page.style.minHeight = n * step - WD.G + 'px';
    if (sheets.children.length !== n) sheets.innerHTML = Array.from({ length: n }, (_, i) => `<div style="top:${i * step}px"></div>`).join('');
    canvas.style.width = WD.W * scale + 'px';
    canvas.style.height = (n * step - WD.G) * scale + 'px';
    const w = (page.innerText.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu) || []).length;
    $('.w-info', bg).textContent = `${(n === 1 ? t('1 Seite') : t('{n} Seiten', { n }))} · ${t('{n} Wörter', { n: w })}`;
    imgBox();
  }
  let raf = 0;
  const relayout = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; layout(); }); };
  page.addEventListener('load', relayout, true);      // Bilder

  // ---- Zoom: gemerkt je Browser, 0 = Seitenbreite
  function setZoom(z) {
    if (z !== undefined) LS.set('wdZoom', z);
    const v = LS.get('wdZoom', 1);
    scale = v ? v * ZF() : Math.max(0.3, (scroll.clientWidth - 40) / WD.W);
    zoom.style.transform = `scale(${scale})`;
    $('.w-zv', bg).textContent = Math.round(scale * 100) + ' %';
    layout();
  }
  bg.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => setZoom(Math.max(0.3, Math.min(3, Math.round((scale / ZF() + 0.1 * b.dataset.z) * 10) / 10)))));
  $('.w-zv', bg).onclick = () => setZoom(0);
  const onZoom = () => setZoom();
  addEventListener('sfc-zoom', onZoom);
  let lastW = 0;
  const ro = new ResizeObserver(() => { if (scroll.clientWidth && scroll.clientWidth !== lastW) { lastW = scroll.clientWidth; if (!LS.get('wdZoom', 1)) setZoom(); else relayout(); } });
  ro.observe(scroll);

  // ---- Zustand, Cursor merken (Auswahlfelder in der Leiste nehmen dem Text den Fokus)
  const setDirty = (v) => { dirty = v; $('.dirty', bg).hidden = !v; };
  const name = () => (file.path ? basename(file.path).replace(/\.html?$/i, '') : t('Dokument'));
  const titles = () => { $('.nm', bg).textContent = 'WORD – ' + (file.path ? basename(file.path) : t('Neues Dokument')); $('.wd-title', bg).title = file.path ? `${hostById(file.host)?.name}: ${file.path}` : ''; };
  // Element, dessen Aussehen am Cursor (bzw. am Anfang der Auswahl) gilt
  function elAt() {
    const s = getSelection(), r = s.rangeCount && page.contains(s.anchorNode) ? s.getRangeAt(0) : range;
    if (!r || !page.contains(r.startContainer)) return page.firstElementChild || page;
    let e = r.startContainer, o = r.startOffset;
    // Auswahl ab Ende eines Stücks beginnt sichtbar erst im nächsten
    if (!r.collapsed && e.nodeType === 3 && o === e.length) { const w = document.createTreeWalker(page, 4); w.currentNode = e; e = w.nextNode() || e; o = 0; }
    for (let k; e.nodeType === 1 && (k = e.childNodes[o] || e.lastChild) && !/^(BR|IMG)$/.test(k.nodeName); o = 0) e = k;
    if (e.nodeType !== 1) e = e.parentElement;
    return e.closest('sub, sup')?.parentElement || e;
  }
  // Merkmale an einem Element, von außen nach innen gesammelt
  function attrsAt(e) {
    const up = [];
    for (; e !== page && !WD_BL.test(e.nodeName); e = e.parentElement) up.unshift(e);
    return up.reduce((a, x) => wdAttr(x, a), wdBase(e));
  }
  const thick = (el) => !!el.closest('h1, h2, h3, th');         // hier ist fett die Vorgabe
  function onSel() {
    const s = getSelection();
    if (!s.rangeCount || !page.contains(s.anchorNode)) return;
    // Firefox stellt den Cursor nach Strg+A und → zwischen die Absätze; Enter ergäbe dort zwei leere Zeilen
    if (s.isCollapsed && s.anchorNode === page && document.activeElement === page) { const L = wdSegs(page); if (L.length) { setSel(L, posOf(L, page, s.anchorOffset)); return; } }
    range = s.getRangeAt(0).cloneRange();
    if (pend && document.activeElement === page && !(s.isCollapsed && (s.anchorNode === pend || s.anchorNode === pend.parentNode))) pendOff();
    bar();
  }
  // Leiste an die Stelle im Text anpassen; Größe und Schrift bleiben leer, wenn die Auswahl verschiedene enthält
  function bar() {
    const e = elAt(), a = attrsAt(e), cs = getComputedStyle(e), sz = $('.w-size', bg), fo = $('.w-font', bg), half = (x) => Math.round(parseFloat(x) * 1.5) / 2;
    const sizes = new Set(), fonts = new Set(), r = range;
    if (r && !r.collapsed) {
      const w = document.createTreeWalker(r.commonAncestorContainer, 4);
      for (let n = w.currentNode.nodeType === 3 ? w.currentNode : w.nextNode(), i = 0; n && i < 3000; n = w.nextNode(), i++) {
        if (!r.intersectsNode(n) || !n.nodeValue.trim() || (n === r.startContainer && r.startOffset === n.length) || (n === r.endContainer && !r.endOffset)) continue;
        const c = getComputedStyle(n.parentElement.closest('sub, sup')?.parentElement || n.parentElement);
        sizes.add(half(c.fontSize)); fonts.add(wdFont(c.fontFamily.split(',')[0]) || 'Arial');
      }
    }
    const size = sizes.size ? [...sizes][0] : half(cs.fontSize);
    if (![...sz.options].some((o) => +o.value === size)) { $('[data-x]', sz)?.remove(); sz.insertAdjacentHTML('beforeend', `<option data-x>${size}</option>`); }
    sz.value = sizes.size > 1 ? '' : size;
    fo.value = fonts.size > 1 ? '' : [...fonts][0] || wdFont(cs.fontFamily.split(',')[0]) || 'Arial';
    $('.w-fgv', bg).style.borderColor = cs.color;
    const b = e.closest('p, h1, h2, h3, li'), inPage = b && page.contains(b), al = inPage ? getComputedStyle(b).textAlign : 'left';
    $('.w-block', bg).value = inPage && /^H/.test(b.tagName) ? b.tagName.toLowerCase() : 'p';
    const li = inPage && b.nodeName === 'LI' ? b.parentElement.nodeName : '';
    const on = { bold: +cs.fontWeight >= 600, italic: cs.fontStyle !== 'normal', underline: !!a.u, strikeThrough: !!a.s, justifyLeft: !/center|right|justify/.test(al), justifyCenter: /center/.test(al), justifyRight: /right/.test(al), justifyFull: al === 'justify', insertUnorderedList: li === 'UL', insertOrderedList: li === 'OL' };
    for (const [c, v] of Object.entries(on)) $(`[data-a=${c}]`, bg).classList.toggle('on', v);
  }
  document.addEventListener('selectionchange', onSel);
  function focus() {
    if (page.contains(getSelection().anchorNode) && document.activeElement === page) return;
    const r = range && page.contains(range.startContainer) ? range.cloneRange() : null;
    page.focus({ preventScroll: true });
    const s = getSelection();
    if (r) { s.removeAllRanges(); s.addRange(r); } else { s.selectAllChildren(page); s.collapseToEnd(); }
    range = s.getRangeAt(0).cloneRange();
  }
  bg._focus = focus;

  // ---- Stellen im Text als { s: Nummer der Textstrecke, o: Zeichen darin } – überstehen jeden Umbau
  function posOf(L, node, off) {
    const r = document.createRange();
    r.setStart(node, off);
    for (let i = 0; i < L.length; i++) {
      const g = L[i], inside = g.el.contains(node);
      if (!inside && !node.contains(g.el) && g.el.compareDocumentPosition(node) & 4) continue;
      let p = 0;
      for (const l of wdLeaves(g)) {
        if (l === node) return { s: i, o: p + off };
        if (r.comparePoint(l.parentNode, [...l.parentNode.childNodes].indexOf(l)) >= 0) return !p && i && !inside && L[i - 1].el.contains(node) ? { s: i - 1, o: wdLen(wdRuns(L[i - 1])) } : { s: i, o: p };
        p += l.nodeType === 3 ? l.length : 1;
      }
      if (inside && !(L[i + 1] && L[i + 1].el !== g.el && L[i + 1].el.contains(node))) return { s: i, o: p };
    }
    return { s: L.length - 1, o: L.length ? wdLen(wdRuns(L[L.length - 1])) : 0 };
  }
  // zurück ins Dokument; next = an einer Nahtstelle lieber das folgende Stück
  function pointOf(L, p, next) {
    const g = L[Math.min(p.s, L.length - 1)], ls = wdLeaves(g);
    let o = p.o;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i], last = i === ls.length - 1, at = () => [...l.parentNode.childNodes].indexOf(l);
      if (l.nodeType === 3) { if (o < l.length || (o === l.length && (!next || last)) || last) return [l, Math.min(o, l.length)]; o -= l.length; continue; }
      if (o <= 0 || (last && l.nodeName === 'BR')) return [l.parentNode, at()];
      o--;
      if (last) return [l.parentNode, at() + 1];
    }
    return [g.el, 0];
  }
  function selPos(L) {
    const s = getSelection(), r = s.rangeCount && page.contains(s.anchorNode) ? s.getRangeAt(0) : range;
    const a = posOf(L, r.startContainer, r.startOffset);
    return [a, r.collapsed ? a : posOf(L, r.endContainer, r.endOffset)];
  }
  function setSel(L, a, b = a) {
    if (!L.length) return;
    const s = getSelection(), one = a.s === b.s && a.o === b.o;
    s.setBaseAndExtent(...pointOf(L, a, !one), ...pointOf(L, b));
    range = s.getRangeAt(0).cloneRange();
  }
  // Textstrecken der Auswahl; blocks = ganze Absätze gemeint (endet die Auswahl am Anfang eines Absatzes, zählt der nicht)
  const chosen = (L, a, b, blocks) => L.slice(a.s, b.s + (blocks && b.s > a.s && !b.o ? 0 : 1));

  // ---- Aufbau in Ordnung halten: Browser legen beim Tippen und Löschen manchmal Absätze IN Absätze oder lassen leere Hüllen übrig
  function tidy() {
    const BL = 'p, h1, h2, h3, ul, ol, table, div', s = getSelection(), m = s.rangeCount && page.contains(s.anchorNode) ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
    let hit = false;
    const swap = (o, tag) => { const n = document.createElement(tag); if (o.style.textAlign) n.style.textAlign = o.style.textAlign; if (o.style.fontSize) n.style.fontSize = o.style.fontSize; n.append(...o.childNodes); o.replaceWith(n); hit = true; return n; };
    for (const d of [...page.querySelectorAll('div:not(.wd-pb)')].reverse()) { if (d.querySelector(BL)) { d.replaceWith(...d.childNodes); hit = true; } else swap(d, 'p'); }
    for (let i = 0, p; i < 200 && (p = [...page.querySelectorAll('p, h1, h2, h3')].find((x) => x.querySelector(BL))); i++) {
      hit = true;
      let box = null;
      const out = [];
      for (const c of [...p.childNodes]) {
        if (c.nodeType === 1 && (c.matches(BL) || c.querySelector(BL))) { out.push(c); box = null; continue; }
        if (c.nodeType === 3 && !c.nodeValue || (c.nodeType === 1 && !c.textContent && !c.querySelector('img, br') && !c.matches('img, br'))) continue;     // leere Reste
        if (!box) { box = p.cloneNode(false); out.push(box); }
        box.append(c);
      }
      p.replaceWith(...out);
    }
    for (const g of wdSegs(page)) if (/^(TD|TH)$/.test(g.el.nodeName) || g.el === page) { const p = document.createElement('p'); g.nodes[0].before(p); p.append(...g.nodes); hit = true; }
    for (const e of page.querySelectorAll('p, h1, h2, h3, li, td, th')) {
      if (e.textContent || e.querySelector('br, img, p, ul, ol, table')) continue;
      const br = document.createElement('br');
      let to = e;
      if (/^T/.test(e.nodeName)) { to = document.createElement('p'); e.append(to); }
      to.replaceChildren(br); hit = true;
    }
    for (const l of page.querySelectorAll('ul, ol')) if (!l.querySelector('li')) { l.remove(); hit = true; }
    lastLine();
    if (hit && m) { try { if (page.contains(m[0]) && page.contains(m[2])) s.setBaseAndExtent(...m); else { s.selectAllChildren(page); s.collapseToEnd(); } } catch { /* Stelle gibt es nicht mehr */ } }
  }

  // ---- Rückgängig: eigene Zwischenstände, unveränderte Absätze teilen sich alle Stände
  const inert = document.implementation.createHTMLDocument('');       // darin werden Bilder nicht geladen
  const hist = [], fut = [];
  let cur = null, histT = 0, histAt = 0;
  const alike = (a, b) => !!a && !!b && (a.isEqualNode(b) || (a.nodeType === 1 && b.nodeType === 1 && a.classList.contains('wd-pb') && b.classList.contains('wd-pb')));
  function commit() {
    clearTimeout(histT); histAt = Date.now();
    if (pend) return;
    const L = wdSegs(page), old = cur ? cur.kids : [], now = [...page.childNodes], s = getSelection(), at = s.rangeCount && page.contains(s.anchorNode) ? selPos(L) : cur?.at;
    const kids = now.map((n, i) => [old[i], old[old.length - now.length + i]].find((o) => alike(o, n)) || inert.importNode(n, true));
    if (cur && kids.length === old.length && kids.every((k, i) => k === old[i])) { cur.at = at; return; }
    if (cur) { hist.push(cur); if (hist.length > 200) hist.shift(); fut.length = 0; }
    cur = { kids, at };
  }
  function travel(from, to) {
    pendOff(); commit();
    if (!from.length) return;
    to.push(cur); cur = from.pop();
    const now = [...page.childNodes], k = cur.kids;
    let a = 0, z = 0;
    while (a < now.length && a < k.length && alike(k[a], now[a])) a++;
    while (z < now.length - a && z < k.length - a && alike(k[k.length - 1 - z], now[now.length - 1 - z])) z++;
    const end = now[now.length - z] || null;
    now.slice(a, now.length - z).forEach((n) => n.remove());
    k.slice(a, k.length - z).forEach((n) => page.insertBefore(document.importNode(n, true), end));
    img = null;
    page.focus({ preventScroll: true });
    if (cur.at) setSel(wdSegs(page), ...cur.at);
    changed(); bar(); showCaret();
  }
  function showCaret() { const s = getSelection(); let e = s.focusNode; if (e && e.nodeType !== 1) e = e.parentElement; if (e && page.contains(e) && e !== page) e.scrollIntoView({ block: 'nearest' }); }
  // Jede Änderung, die nicht getippt ist, läuft hier durch
  function edit(fn) { pendOff(); commit(); fn(); tidy(); wdSizes(wdSegs(page)); changed(); commit(); bar(); }

  // ---- Einstellung ohne Auswahl: gilt für das, was man als Nächstes tippt. Ein unsichtbares Zeichen hält so lange ihren Platz.
  const ZW = '\u200b';
  let pend = null;                                     // Textknoten mit diesem Zeichen
  function pendOff() {
    const n = pend;
    pend = null;
    if (!n) return;
    if (!n.isConnected || !n.data.includes(ZW)) { const w = document.createTreeWalker(page, 4); for (let x = w.nextNode(); x; x = w.nextNode()) for (let i; (i = x.data.indexOf(ZW)) >= 0;) x.deleteData(i, 1); return; }
    n.deleteData(n.data.indexOf(ZW), 1);
    if (n.length) return;
    const s = getSelection(), here = s.isCollapsed && (s.anchorNode === n || s.anchorNode === n.parentNode);
    let e = n;
    while (!WD_BL.test(e.parentNode.nodeName) && e.parentNode !== page && e.parentNode.childNodes.length === 1) e = e.parentNode;
    const box = e.parentNode, i = [...box.childNodes].indexOf(e);
    e.remove();
    if (!box.childNodes.length || (box.nodeName === 'LI' && !wdSegs(page).some((g) => g.el === box))) box.prepend(document.createElement('br'));
    if (here) { s.collapse(box, Math.min(i, box.childNodes.length)); range = s.getRangeAt(0).cloneRange(); }
  }
  function pendAdd(change) {
    const a = change({ ...attrsAt(elAt()) }, elAt());
    pendOff(); commit();
    const L = wdSegs(page), p = selPos(L)[0], g = L[p.s];
    if (!g) return;
    let runs = wdCut(wdRuns(g), p.o, Infinity);
    if (runs.length === 1 && runs[0].n?.nodeName === 'BR') runs = [];
    wdRender(g, [...runs.filter((r) => !r.hit), { t: ZW, a }, ...runs.filter((r) => r.hit)]);
    pend = wdLeaves(g).find((n) => n.nodeType === 3 && n.data.includes(ZW));
    const s = getSelection();
    s.collapse(pend, pend.data.indexOf(ZW) + 1);
    range = s.getRangeAt(0).cloneRange();
  }

  // ---- Zeichen gestalten
  function fmt(change) {
    focus();
    if (getSelection().isCollapsed) { pendAdd(change); bar(); return; }
    edit(() => {
      const L = wdSegs(page), [a, b] = selPos(L);
      for (let i = a.s; i <= b.s; i++) wdRender(L[i], wdCut(wdRuns(L[i]), i === a.s ? a.o : 0, i === b.s ? b.o : Infinity).map((r) => (r.hit ? { ...r, a: change({ ...r.a }, L[i].el) } : r)));
      setSel(L, a, b);
    });
  }
  // Umschalten: Ist schon alles so, wird es ausgeschaltet
  function toggle(k) {
    focus();
    const def = (el) => k === 'b' && thick(el);
    let on;
    if (getSelection().isCollapsed) { const e = elAt(); on = attrsAt(e)[k] ?? def(e); } else {
      const L = wdSegs(page), [a, b] = selPos(L), all = L.slice(a.s, b.s + 1).flatMap((g, i) => wdCut(wdRuns(g), i ? 0 : a.o, a.s + i === b.s ? b.o : Infinity).filter((r) => r.hit && r.t?.trim()).map((r) => r.a[k] ?? def(g.el)));
      on = all.length > 0 && all.every(Boolean);
    }
    fmt((a, el) => { delete a[k]; if (!on !== def(el)) a[k] = !on; return a; });
  }

  // ---- Absätze: Art, Ausrichtung, Listen
  const rename = (el, tag) => { const n = document.createElement(tag); if (el.style.textAlign) n.style.textAlign = el.style.textAlign; n.append(...el.childNodes); el.replaceWith(n); return n; };
  function blocks(fn) {
    focus();
    const next = pend && getSelection().isCollapsed && attrsAt(elAt());       // schon gewählt, aber noch nichts getippt
    edit(() => { const L = wdSegs(page), [a, b] = selPos(L); fn(chosen(L, a, b, true), L); setSel(wdSegs(page), a, b); });
    if (next) { pendAdd(() => next); bar(); }
  }
  const setBlock = (tag) => blocks((gs) => {
    if (gs.some((g) => g.el.nodeName === 'LI')) { listChange(new Set(gs.map((g) => g.el)), 'P'); const L = wdSegs(page); gs = gs.map((g) => L.find((x) => x.nodes[0] === g.nodes[0]) || g); }
    for (const g of gs) {
      if (!/^(P|H\d)$/.test(g.el.nodeName) || g.el.nodeName === tag.toUpperCase()) continue;
      // Die Absatzart bringt ihre eigene Größe mit; eine von Hand gewählte würde sie verdecken
      wdRender(g, wdRuns(g).map((r) => { const { size, b, ...a } = r.a; return { ...r, a: b ? { ...a, b } : a }; }));
      g.el.style.fontSize = '';
      g.el = rename(g.el, tag);
    }
  });
  const align = (v) => blocks((gs) => { for (const g of gs) { g.el.style.textAlign = v === 'left' ? '' : v; if (!g.el.getAttribute('style')) g.el.removeAttribute('style'); } });
  // Liste als flache Folge { el, nodes, tag, depth }; so lassen sich Einträge einzeln einrücken, umwandeln und herauslösen
  function listFlat(list, depth = 0, out = []) {
    for (const c of list.children) {
      if (/^(UL|OL)$/.test(c.nodeName)) { listFlat(c, depth + 1, out); continue; }
      const it = { el: c, nodes: [...c.childNodes].filter((n) => !/^(UL|OL)$/.test(n.nodeName)), tag: list.nodeName, depth };
      out.push(it);
      for (const n of c.children) if (/^(UL|OL)$/.test(n.nodeName)) listFlat(n, depth + 1, out);
    }
    return out;
  }
  function listBuild(items, start) {
    const out = [];
    let st = [];
    for (const it of items) {
      if (it.raw) { st = []; out.push(it.raw); continue; }
      const n = document.createElement(it.tag === 'P' ? 'p' : 'li');
      if (it.el?.style.textAlign) n.style.textAlign = it.el.style.textAlign;
      if (it.el?.style.fontSize) n.style.fontSize = it.el.style.fontSize;
      n.append(...it.nodes);
      if (it.tag === 'P') { st = []; out.push(n); continue; }
      const d = Math.min(it.depth, st.length);
      st.length = Math.min(st.length, d + 1);
      if (!st[d] || st[d].list.nodeName !== it.tag) { const l = document.createElement(it.tag); if (d) st[d - 1].li.append(l); else out.push(l); st[d] = { list: l }; }
      st[d].list.append(n); st[d].li = n;
    }
    if (start > 1 && out[0]?.nodeName === 'OL') out[0].start = start;
    return out;
  }
  const listTop = (li) => { let l = li.closest('ul, ol'); for (let u; (u = l.parentElement.closest('ul, ol')) && page.contains(u);) l = u; return l; };
  function listChange(els, how) {
    for (const top of new Set([...els].filter((e) => e.nodeName === 'LI').map(listTop))) {
      const items = listFlat(top);
      items.forEach((it, i) => {
        if (!els.has(it.el)) return;
        if (how === 'in') { if (i && items[i - 1].tag !== 'P') it.depth = Math.min(it.depth + 1, items[i - 1].depth + 1, 8); } else if (how === 'out') { if (it.depth) it.depth--; else it.tag = 'P'; } else it.tag = how;
      });
      top.replaceWith(...listBuild(items, top.start));
    }
  }
  const listToggle = (tag) => blocks((gs) => {
    const els = new Set(gs.map((g) => g.el)), off = gs.every((g) => g.el.nodeName === 'LI' && g.el.parentElement.nodeName === tag);
    listChange(els, off ? 'P' : tag);
    if (off) return;
    const mine = [];
    for (const g of gs) if (/^(P|H\d)$/.test(g.el.nodeName) && g.el.isConnected) { const l = document.createElement(tag); g.el.replaceWith(l); l.append(rename(l.appendChild(g.el), 'li')); mine.push(l); }
    for (const l of mine) for (let p; (p = l.previousElementSibling) && p.nodeName === tag;) { l.prepend(...p.childNodes); if (p.start > 1) l.start = p.start; p.remove(); }
    const l = mine[mine.length - 1], n = l?.nextElementSibling;
    if (n && n.nodeName === tag) { l.append(...n.childNodes); n.remove(); }
  });
  const listShift = (how) => blocks((gs) => listChange(new Set(gs.map((g) => g.el)), how));

  // ---- Alle Befehle der Leiste
  function cmd(c, v) {
    const T = { bold: 'b', italic: 'i', underline: 'u', strikeThrough: 's' }[c], J = { justifyLeft: 'left', justifyCenter: 'center', justifyRight: 'right', justifyFull: 'justify' }[c];
    if (T) toggle(T);
    else if (J) align(J);
    else if (c === 'fontSize') fmt((a) => ({ ...a, size: v }));
    else if (c === 'fontName') fmt((a) => ({ ...a, font: v }));
    else if (c === 'foreColor') fmt((a) => { if (v === '#000000' && !a.href) delete a.color; else a.color = v; return a; });
    else if (c === 'hiliteColor') fmt((a) => { if (v === 'transparent') delete a.bg; else a.bg = v; return a; });
    else if (c === 'removeFormat') fmt((a) => (a.href ? { href: a.href } : {}));
    else if (c === 'formatBlock') setBlock(v);
    else if (c === 'insertUnorderedList') listToggle('UL');
    else if (c === 'insertOrderedList') listToggle('OL');
    else if (c === 'indent') listShift('in');
    else if (c === 'outdent') listShift('out');
    else if (c === 'undo') travel(hist, fut);
    else if (c === 'redo') travel(fut, hist);
  }

  // ---- Farben: eigenes Feld, damit Cursor und Auswahl im Text bleiben
  const pal = $('.wd-pal', bg);
  let palCmd = '', palRange = null, palPick = false;
  function palette(c, btn) {
    if (!pal.hidden && palCmd === c) { pal.hidden = true; return; }
    focus();
    palCmd = c; palPick = false; palRange = range && range.cloneRange();
    pal.innerHTML = `<button class="p-no" data-c="${c === 'foreColor' ? '#000000' : 'transparent'}">${c === 'foreColor' ? t('Schwarz (Standard)') : t('Keine Markierung')}</button><div>${WD_COLS.map((x) => `<button data-c="${x}" title="${x}" style="background:${x}"></button>`).join('')}</div><label class="p-no">${t('Weitere Farben …')}<input type="color" value="${LS.get('wdCol', '#c55a11')}"></label>`;
    pal.hidden = false;
    const b = btn.getBoundingClientRect(), o = pal.parentElement.getBoundingClientRect();
    pal.style.top = b.bottom - o.top + 2 + 'px';
    pal.style.left = Math.max(4, Math.min(b.left - o.left, o.width - pal.offsetWidth - 6)) + 'px';
    const inp = $('input', pal);
    inp.onclick = () => { palPick = true; };
    inp.onchange = () => { LS.set('wdCol', inp.value); palApply(inp.value); };
  }
  function palApply(v) {
    pal.hidden = true;
    page.focus({ preventScroll: true });
    // Wer die Farbtafel des Browsers mit einem Klick in den Text schließt, verliert sonst die Auswahl
    if (palPick && palRange && page.contains(palRange.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(palRange); range = palRange; }
    if (palCmd === 'hiliteColor' && v !== 'transparent') $('.w-bgv', bg).style.background = v;
    cmd(palCmd, v);
  }
  pal.addEventListener('mousedown', (e) => { if (!e.target.closest('label')) e.preventDefault(); });
  pal.onclick = (e) => { const b = e.target.closest('button'); if (b) palApply(b.dataset.c); };
  bg.addEventListener('pointerdown', (e) => { if (!pal.hidden && !pal.contains(e.target) && !e.target.closest('[data-a=fg], [data-a=hl]')) { if (palPick) setTimeout(() => { pal.hidden = true; }, 400); else pal.hidden = true; } });

  const lastLine = () => { if (page.lastElementChild?.nodeName === 'TABLE') { const p = document.createElement('p'); p.append(document.createElement('br')); page.append(p); } };     // unter einer Tabelle muss man weiterschreiben können
  function changed() {
    lastLine();
    if (!page.firstChild || (page.childNodes.length === 1 && page.firstChild.nodeName === 'BR')) { page.innerHTML = EMPTY; const s = getSelection(); s.collapse(page.firstChild, 0); }
    setDirty(true);
    relayout();
    clearTimeout(SP.timer); SP.timer = setTimeout(spell, 500);
    clearTimeout(histT); histT = setTimeout(commit, Math.max(0, Math.min(600, histAt + 5000 - Date.now())));      // getippter Text: ein Schritt je Pause
  }
  page.addEventListener('input', (e) => {
    const s = getSelection();
    if (s.rangeCount && page.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange();
    if (pend && !e.isComposing && (!pend.isConnected || pend.length > 1 || !pend.length)) pendOff();
    if (!pend && !e.isComposing && s.isCollapsed && range) {      // Absatz am Cursor: Zeilenhöhe und Aufzählungszeichen anpassen
      const L = wdSegs(page), at = L.length && posOf(L, s.anchorNode, s.anchorOffset);
      if (at && L[at.s].el !== page && wdSizes([L[at.s]])) setSel(L, at);
    }
    changed();
  });
  page.addEventListener('compositionend', () => { if (pend && pend.length > 1) pendOff(); });
  page.addEventListener('beforeinput', (e) => {
    const c = { formatBold: 'bold', formatItalic: 'italic', formatUnderline: 'underline', formatStrikeThrough: 'strikeThrough', historyUndo: 'undo', historyRedo: 'redo' }[e.inputType];
    if (c || /^format/.test(e.inputType)) { e.preventDefault(); if (c) cmd(c); }
  });

  // ---- Einfügen: ein Stück Text/Bild an der Cursorstelle oder ganze Absätze dazwischen
  function insert(html) {
    focus();
    edit(() => {
      if (!getSelection().isCollapsed) { ex('delete'); tidy(); }
      const box = document.createElement('div');
      box.innerHTML = html;
      const L = wdSegs(page), p = selPos(L)[0], g = L[p.s], cut = wdCut(wdRuns(g), p.o, Infinity), empty = cut.length === 1 && cut[0].n?.nodeName === 'BR';
      const left = empty ? [] : cut.filter((r) => !r.hit), right = empty ? [] : cut.filter((r) => r.hit), bl = [...box.children];
      const runsOf = (el) => wdSegs(el).flatMap((x) => wdRuns(x)), put = (el, runs) => { const x = wdSegs(page).find((y) => y.el === el); wdRender(x || { el, nodes: [] }, runs); };
      if (!bl.some((e) => WD_BL.test(e.nodeName))) {
        const mid = wdRuns({ el: box, nodes: [...box.childNodes] });
        wdRender(g, [...left, ...mid, ...right]);
        setSel(L, { s: p.s, o: wdLen(left) + wdLen(mid) });
        return;
      }
      const isP = (e) => e.nodeName === 'P', el = g.el, lastB = bl[bl.length - 1];
      let endEl = null, endO = 0;                      // hier steht danach der Cursor
      if (el.nodeName === 'LI') {
        const top = listTop(el), items = listFlat(top), i = items.findIndex((x) => x.el === el), me = items[i], add = [];
        if (left.length && isP(bl[0])) { const r = [...left, ...runsOf(bl.shift())]; wdRender(g, r); endEl = g; endO = wdLen(r); } else wdRender(g, left);
        me.nodes = g.nodes;
        for (const b of bl) if (isP(b)) add.push({ nodes: [...b.childNodes], tag: me.tag, depth: me.depth }); else add.push({ raw: b });
        const mark = add.length ? add[add.length - 1] : null, tail = right.length && { nodes: [], tag: me.tag, depth: me.depth };
        if (mark && !mark.raw) { endEl = { nodes: mark.nodes }; endO = wdLen(wdRuns({ el: box, nodes: mark.nodes })); }
        if (tail) { const d = document.createElement('p'); wdRender({ el: d, nodes: [] }, right); tail.nodes = [...d.childNodes]; if (!mark || mark.raw) { endEl = { nodes: tail.nodes }; endO = mark ? 0 : endO; } }
        items.splice(i + (left.length ? 1 : 0), left.length ? 0 : 1, ...add, ...(tail ? [tail] : []));
        top.replaceWith(...listBuild(items, top.start));
        if (!tail && mark?.raw && !/^(UL|OL)$/.test(mark.raw.nodeName)) { const q = document.createElement('p'); q.append(document.createElement('br')); mark.raw.after(q); endEl = { nodes: [q.firstChild] }; }
        const N = wdSegs(page), at = endEl ? N.findIndex((x) => x.nodes[0] === endEl.nodes[0]) : N.findLastIndex((x) => mark && mark.raw && mark.raw.contains(x.el));
        if (at >= 0) setSel(N, { s: at, o: endEl ? endO : Infinity });
        return;
      }
      if (left.length) {
        if (isP(bl[0])) { const r = [...left, ...runsOf(bl.shift())]; wdRender(g, r); endEl = el; endO = wdLen(r); } else wdRender(g, left);
        el.after(...bl);
      } else el.replaceWith(...bl);
      if (bl.length) { endEl = isP(lastB) ? lastB : null; endO = endEl ? wdLen(runsOf(lastB)) : 0; }
      if (endEl) { if (right.length) put(endEl, [...runsOf2(endEl), ...right]); } else if (right.length || !/^(UL|OL|H\d)$/.test(lastB.nodeName)) { endEl = el.cloneNode(false); endEl.append(document.createElement('br')); lastB.after(endEl); if (right.length) put(endEl, right); }
      const N = wdSegs(page), at = endEl ? N.findIndex((x) => x.el === endEl) : N.findLastIndex((x) => lastB.contains(x.el));
      setSel(N, { s: at, o: endEl ? endO : Infinity });
    });
    showCaret();
  }
  const runsOf2 = (el) => wdRuns(wdSegs(page).find((x) => x.el === el));
  async function addImage(blob) {
    try {
      const i = await wdImage(blob);
      if (img) { focus(); getSelection().collapseToEnd(); img = null; }      // angeklicktes Bild behalten, neues dahinter
      insert(`<img src="${i.src}" style="width: ${Math.round(Math.min(WD.W - 2 * WD.M, i.w))}px">`);
    } catch (e) { toast(e.message, 'err'); }
  }
  async function addHostImage(host, path) {
    try {
      const r = await fetch('api/download?' + qs({ host, path, inline: 1 }));
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) || {}).error || t('Fehler {n}', { n: r.status }));
      const b = await r.blob();
      await addImage(b.type.startsWith('image/') ? b : new Blob([b], { type: /\.jpe?g$/i.test(path) ? 'image/jpeg' : /\.svg$/i.test(path) ? 'image/svg+xml' : 'image/png' }));
    } catch (e) { toast(e.message, 'err'); }
  }
  page.addEventListener('paste', (e) => {
    const d = e.clipboardData, pics = [...d.files].filter((f) => f.type.startsWith('image/')), html = d.getData('text/html'), text = d.getData('text/plain');
    e.preventDefault();
    const doc = html && wdParse(html), c = doc && wdClean(doc.body, wdOwn(doc));
    if (pics.length && !(c && c.text.trim())) { (async () => { for (const p of pics) await addImage(p); })(); return; }
    if (c && c.html && cellAt() && /<table/.test(c.html)) { insertText(text || c.text); return; }        // keine Tabelle in der Tabelle
    if (c && c.html) { insert(c.html); if (c.lost) toast(t('Nicht übernommene Bilder: {n} – Bilder bitte einzeln kopieren', { n: c.lost })); return; }
    if (text) insertText(text);
  });
  const paras = (x) => x.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((l) => `<p>${esc(l) || '<br>'}</p>`).join('');
  function insertText(x) { if (/\n/.test(x.trim())) insert(paras(x)); else { focus(); ex('insertText', x.trim() === '' ? x : x.replace(/[\r\n]+/g, '')); changed(); } }
  // Beim Kopieren aus WORD die eigene Kennung mitgeben, damit Farben und Größen beim Einfügen erhalten bleiben
  const onCopy = (e) => {
    const s = getSelection();
    if (s.isCollapsed) return;
    const box = document.createElement('div');
    box.append(s.getRangeAt(0).cloneContents());
    // liegt die Auswahl ganz in einem Stück, fehlen dessen Formatierungen: mitnehmen
    for (let e = s.getRangeAt(0).commonAncestorContainer; e !== page; e = e.parentNode) if (e.nodeType === 1 && /^(SPAN|B|I|U|S|SUB|SUP|A)$/.test(e.nodeName)) { const w = e.cloneNode(false); w.append(...box.childNodes); box.append(w); }
    e.clipboardData.setData('text/html', `<meta name="generator" content="SSH File Copy WORD">${box.innerHTML.replaceAll(ZW, '')}`);
    e.clipboardData.setData('text/plain', String(s));
    e.preventDefault();
    if (e.type === 'cut') edit(() => ex('delete'));
  };
  page.addEventListener('copy', onCopy);
  page.addEventListener('cut', onCopy);
  // Bilder hineinziehen: vom eigenen PC oder aus einem Dateifenster
  const drag = (e) => [...e.dataTransfer.types].some((x) => x === 'Files' || x === 'application/x-sfc');
  bg.addEventListener('dragenter', (e) => { if (drag(e)) { e.stopPropagation(); dropOverlay(false); } });
  bg.addEventListener('dragover', (e) => { if (drag(e)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } });
  bg.addEventListener('drop', async (e) => {
    if (!drag(e)) return;
    e.preventDefault(); e.stopPropagation(); dropOverlay(false);
    const at = caretAt(e);
    if (at) { range = document.createRange(); range.setStart(at.node, at.off); getSelection().removeAllRanges(); }
    const own = e.dataTransfer.getData('application/x-sfc'), fs = [...e.dataTransfer.files];
    if (own) { const s = JSON.parse(own); for (const p of s.paths.filter((x) => IMG_RX.test(x))) await addHostImage(s.host, p); } else for (const f of fs) if (f.type.startsWith('image/')) await addImage(f);
  });
  const caretAt = (e) => {
    const p = document.caretPositionFromPoint?.(e.clientX, e.clientY), r = !p && document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const x = p ? { node: p.offsetNode, off: p.offset } : r ? { node: r.startContainer, off: r.startOffset } : null;
    return x && page.contains(x.node) ? x : null;
  };
  inp.onchange = async () => { for (const f of [...inp.files]) await addImage(f); inp.value = ''; };
  // Bildschirmfoto der Oberfläche (WORD selbst ausgeblendet) oder eines einzelnen Fensters
  async function shot(win, wait = 0) {
    try {
      for (let n = wait; n > 0; n--) { toast(t('Bildschirmfoto in {n} s', { n })); await new Promise((ok) => setTimeout(ok, 1000)); }
      const c = await DX.grab(win, bg);
      await addImage(await new Promise((ok) => c.toBlob(ok, 'image/png')));
    } catch (e) { toast(e.message, 'err'); }
  }
  function imgMenu(e) {
    const wins = [...floatRoot().children].filter((w) => w !== bg && !w.hidden && w.matches('.fw, .aw') && !w.matches('.ws-off, .ed-off'));
    popMenu(e, [
      ['upload', t('Datei vom eigenen PC …'), () => inp.click()],
      ['desktop', t('Datei von einem Rechner …'), async () => { const r = await filePick({ title: t('Bild wählen'), host: currentSshHost(), dir: LS.get('wdImgDir', '') }); if (r) { LS.set('wdImgDir', dirname(r.path)); addHostImage(r.host, r.path); } }],
      '-', ['camera', t('Bildschirmfoto dieser Oberfläche'), () => shot(null)], ['history', t('Bildschirmfoto in 5 Sekunden'), () => shot(null, 5)],
      ...wins.slice(0, 12).map((w) => ['winmax', t('Fenster: {n}', { n: ($('.fw-title, .ed-title .nm, .nt-head h2', w)?.textContent || '?').slice(0, 50) }), () => shot(w)]),
      '-', ['paste', t('Aus der Zwischenablage'), () => { focus(); toast(t('Bitte Strg+V drücken – so geht auch ein Bildschirmfoto des eigenen PCs')); }, t('Strg+V')],
    ]);
  }

  // ---- Bild anklicken: Größe an der Ecke ziehen
  function imgBox() {
    if (img && !page.contains(img)) img = null;
    selBox.hidden = !img;
    if (!img) return;
    const a = img.getBoundingClientRect(), p = page.getBoundingClientRect();
    Object.assign(selBox.style, { left: (a.left - p.left) / scale + 'px', top: (a.top - p.top) / scale + 'px', width: a.width / scale + 'px', height: a.height / scale + 'px' });
    $('b', selBox).textContent = `${Math.round(a.width / scale / 96 * 25.4)} × ${Math.round(a.height / scale / 96 * 25.4)} mm`;
  }
  page.addEventListener('pointerdown', (e) => { const n = e.target.tagName === 'IMG' ? e.target : null; if (n !== img) { img = n; imgBox(); } });
  page.addEventListener('click', (e) => {
    if (e.target.tagName === 'IMG') { const r = document.createRange(), s = getSelection(); r.selectNode(e.target); s.removeAllRanges(); s.addRange(r); }
    const a = e.target.closest('a');
    if (a && (e.ctrlKey || e.metaKey)) window.open(a.href, '_blank', 'noopener');
  });
  $('span', selBox).addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const w0 = img.getBoundingClientRect().width / scale, x0 = e.clientX, cur = img;
    const mv = (ev) => { cur.style.width = Math.round(Math.max(16, Math.min(WD.W - 2 * WD.M, w0 + (ev.clientX - x0) / scale))) + 'px'; cur.style.height = ''; relayout(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setDirty(true); commit(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });

  // ---- Rechtschreibung: rote Wellenlinien über die Highlight-Schnittstelle, der Text selbst bleibt unverändert
  const SP = { on: LS.get('wdSpell', true), timer: 0, marks: [], can: !!(window.CSS && CSS.highlights && window.Highlight), seq: 0 };
  async function spell() {
    const my = ++SP.seq;
    const lang = await spellInit();
    page.spellcheck = SP.on && (lang === 'browser' || !SP.can);
    page.lang = SP.on && lang !== 'browser' ? lang.replace('_', '-') : LANG;
    if (!SP.can) return;
    let marks = [];
    if (SP.on && lang !== 'browser') {
      // Alle Textstücke hintereinander; ein Wort darf über mehrere gehen (halb fett). Zwischen Absätzen ein Umbruch.
      const parts = [], tw = document.createTreeWalker(page, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      let text = '';
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === 1) { if (/^(P|H\d|LI|BR|DIV|IMG|TD|TH)$/.test(n.nodeName)) text += '\n'; continue; }
        parts.push([text.length, n]); text += n.nodeValue;
      }
      const found = await spellRun(text);
      if (my !== SP.seq || !bg.isConnected) return;
      const at = (p, end) => { let i = parts.findIndex((x) => x[0] > p || (end && x[0] === p && p > 0)); i = (i < 0 ? parts.length : i) - 1; return [parts[i][1], p - parts[i][0]]; };
      for (const m of found) { try { const r = document.createRange(); r.setStart(...at(m.a)); r.setEnd(...at(m.b, true)); if (String(r) === m.w) marks.push({ w: m.w, r }); } catch { /* Text hat sich inzwischen geändert */ } }
    }
    if (my !== SP.seq) return;
    SP.marks = marks;
    CSS.highlights.set('wd-spell', new Highlight(...marks.map((m) => m.r)));
  }
  page.addEventListener('contextmenu', (e) => {
    if (e.target.tagName === 'IMG') {
      e.preventDefault();
      const i = e.target, w = (k) => () => { edit(() => { i.style.width = Math.round((WD.W - 2 * WD.M) * k) + 'px'; }); };
      popMenu(e, [['image', t('Volle Breite'), w(1)], ['image', t('Halbe Breite'), w(0.5)], ['image', t('Viertel der Breite'), w(0.25)], '-', ['del', t('Bild entfernen'), () => { focus(); edit(() => { const L = wdSegs(page), a = posOf(L, i.parentNode, [...i.parentNode.childNodes].indexOf(i)); L[a.s].nodes = L[a.s].nodes.filter((n) => n !== i); i.remove(); if (wdLeaves(L[a.s]).length) setSel(L, a); }); }, '', 'danger']]);
      return;
    }
    const p = caretAt(e), m = p && SP.marks.find((x) => { try { return x.r.isPointInRange(p.node, p.off) && String(x.r) === x.w; } catch { return false; } });
    if (!m && p && !e.shiftKey && (p.node.nodeType === 1 ? p.node : p.node.parentElement).closest('td, th')) { e.preventDefault(); page.focus({ preventScroll: true }); getSelection().collapse(p.node, p.off); tableMenu(e); return; }
    if (!m) return;                                  // sonst das Menü des Browsers (Kopieren, Einfügen …)
    e.preventDefault();
    const sugg = SPELL.cache.get(m.w) || [];
    const put = (x) => { page.focus({ preventScroll: true }); const s = getSelection(); s.removeAllRanges(); s.addRange(m.r); ex('insertText', x); changed(); };
    popMenu(e, [...(sugg.length ? sugg.map((s) => ['spell', s, () => put(s)]) : [['spell', t('Keine Vorschläge'), () => {}]]), '-',
      ['plus', t('„{w}“ ins Wörterbuch', { w: m.w }), async () => { try { await api('spell/add', { json: { word: m.w } }); SPELL.cache.set(m.w, null); spell(); toast(t('Ins Wörterbuch aufgenommen'), 'ok'); } catch (x) { toast(x.message, 'err'); } }],
      ['eye', t('Ignorieren (bis zum Neuladen)'), () => { SPELL.ignore.add(m.w); spell(); }]]);
  });

  // ---- Datei
  const body = () => {
    tidy();
    const c = page.cloneNode(true);
    c.querySelectorAll('.wd-pb').forEach((x) => x.removeAttribute('style'));
    const L = wdSegs(c);
    L.forEach((g) => wdRender(g, wdRuns(g)));           // jedes Stück mit allen seinen Angaben
    wdSizes(L);
    return c.innerHTML.replaceAll(ZW, '');
  };
  const fileHtml = () => `<!doctype html>
<html lang="${LANG}"><head><meta charset="utf-8"><meta name="generator" content="SSH File Copy WORD"><title>${esc(name())}</title>
<style>@page { size: A4; margin: 20mm; } .doc { max-width: ${WD.W - 2 * WD.M}px; margin: 0 auto; ${WD_TEXT} } @media screen { .doc { padding: ${WD.M}px 20px; } } ${WD_CSS('.doc')} .wd-pb { height: 0; overflow: hidden; break-after: page; }</style></head>
<body><div class="doc">${body()}</div></body></html>
`;
  async function upload(r, blob) {
    const x = await fetch('api/upload?' + qs({ host: r.host, dir: dirname(r.path), name: basename(r.path), overwrite: 1 }), { method: 'PUT', headers: { 'X-SFC': '1' }, body: blob });
    if (!x.ok) throw new Error(((await x.json().catch(() => null)) || {}).error || t('Fehler {n}', { n: x.status }));
    refreshDir(r.host, dirname(r.path));
  }
  const pick = (title, ext, mode = 'save') => filePick({ title, host: file.host || currentSshHost(), dir: file.path ? dirname(file.path) : LS.get('wdDir', ''), name: mode === 'save' ? name() + ext : '', mode });
  async function save(as) {
    let r = file;
    if (as || !file.path) {
      r = await pick(t('Dokument speichern'), '.html');
      if (!r) return false;
      if (!/\.html?$/i.test(r.path)) {
        r.path += '.html';
        const q = await api('exists', { json: { host: r.host, dir: dirname(r.path), names: [basename(r.path)] } }).catch(() => null);
        if (q && (q.existing || []).length && !(await confirm_(t('Speichern unter'), t('„{n}“ gibt es dort schon. Überschreiben?', { n: esc(basename(r.path)) }), t('Überschreiben'), true))) return false;
      }
    }
    try {
      await upload(r, new Blob([fileHtml()], { type: 'text/html' }));
      file.host = r.host; file.path = r.path;
      LS.set('wdDir', dirname(r.path));
      remember(r);
      setDirty(false); titles(); toast(t('Gespeichert'), 'ok');
      return true;
    } catch (e) { toast(e.message, 'err'); return false; }
  }
  // Ungespeichertes: speichern, verwerfen oder abbrechen → true = weitermachen
  async function leaveOk() {
    if (!dirty) return true;
    const a = await modal({ title: 'WORD', body: `<p>${t('Das Dokument hat ungespeicherte Änderungen.')}</p>`, buttons: [{ label: t('Verwerfen'), cls: 'danger', left: true, value: 'drop' }, { label: t('Abbrechen'), value: null }, { label: t('Speichern'), cls: 'primary', default: true, value: 'save' }] });
    return a === 'drop' || (a === 'save' && (await save()));
  }
  function show(html) {
    pend = null; img = null; range = null; pages = 1;
    page.innerHTML = html || EMPTY;
    tidy();
    const L = wdSegs(page);
    L.forEach((g) => wdRender(g, wdRuns(g)));
    wdSizes(L);
    clearTimeout(histT); hist.length = fut.length = 0; cur = null;
    setDirty(false); titles(); layout(); spell();
    scroll.scrollTop = 0;
    page.focus({ preventScroll: true });
    if (L.length) setSel(L, { s: 0, o: 0 });
    commit(); bar();
  }
  async function load(from) {
    if (!(await leaveOk())) return;
    const r = from ? { ...from } : await pick(t('Dokument öffnen (WORD-Dokument .html oder Textdatei)'), '', 'open');
    if (!r) return;
    try {
      const x = await fetch('api/download?' + qs({ host: r.host, path: r.path }));
      if (!x.ok) throw new Error(((await x.json().catch(() => null)) || {}).error || t('Fehler {n}', { n: x.status }));
      const text = await x.text(), html = /\.html?$/i.test(r.path);
      if (/\u0000/.test(text.slice(0, 5000))) throw new Error(t('Das ist keine Textdatei. WORD öffnet eigene Dokumente (.html) und Textdateien.'));
      const doc = html && wdParse(text), own = html && wdOwn(doc), c = html ? wdClean(own ? doc.querySelector('.doc') || doc.body : doc.body, own) : null;
      // Nur eigene Dokumente direkt überschreiben; bei fremden Seiten und Textdateien ginge beim Speichern etwas verloren
      file.host = own ? r.host : ''; file.path = own ? r.path : '';
      LS.set('wdDir', dirname(r.path));
      show(c ? (c.inline && c.html ? `<p>${c.html}</p>` : c.html) : paras(text));
      remember(r);
    } catch (e) { toast(e.message, 'err'); }
  }
  const pdfBlob = async () => { layout(); return wdPdf(page, { step, scale, pages, title: name() }); };
  async function pdfTo(how) {
    try {
      if (how === 'dl') { const a = document.createElement('a'), u = URL.createObjectURL(await pdfBlob()); a.href = u; a.download = name() + '.pdf'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); return; }
      const r = await pick(t('Als PDF speichern'), '.pdf');
      if (!r) return;
      if (!/\.pdf$/i.test(r.path)) r.path += '.pdf';
      await upload(r, await pdfBlob());
      toast(t('PDF gespeichert: {p}', { p: r.path }), 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }
  // Drucken: je Blatt ein Ausschnitt desselben Textes, dadurch genau wie am Bildschirm
  async function print() {
    layout();
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
    document.body.appendChild(fr);
    const d = fr.contentDocument;
    d.open();
    d.write(`<!doctype html><html lang="${LANG}"><head><meta charset="utf-8"><title>${esc(name())}</title><style>@page { size: A4; margin: 0; } html, body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .pg { position: relative; width: 210mm; height: 296.8mm; overflow: hidden; break-after: page; break-inside: avoid; } .pg:last-child { break-after: auto; } ${WD_PAGE} .pg .wd-page { position: absolute; left: 0; } .cut { position: absolute; left: 0; right: 0; top: 0; height: ${WD.H - 4}px; overflow: hidden; }</style></head><body></body></html>`);
    d.close();
    for (let i = 0; i < pages; i++) {
      const g = d.createElement('div'), c = d.createElement('div'), x = d.importNode(page, true);
      g.className = 'pg'; c.className = 'cut';
      x.removeAttribute('contenteditable'); x.style.top = -i * step + 'px';
      c.append(x); g.append(c); d.body.append(g);
    }
    await Promise.all([...d.images].map((i) => i.decode().catch(() => {})));
    try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { toast(e.message, 'err'); }
    setTimeout(() => fr.remove(), 60000);
  }

  // ---- Bedienung
  async function close() {
    if (!(await leaveOk())) return;
    if (bg.classList.contains('fs-on')) fsToggle(bg, null, false);
    clearTimeout(SP.timer); clearTimeout(histT); SP.seq++;
    if (SP.can) CSS.highlights.delete('wd-spell');
    ro.disconnect();
    document.removeEventListener('selectionchange', onSel);
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('sfc-zoom', onZoom); removeEventListener('beforeunload', onUnload);
    miniDrop(bg); bg.remove(); areaSync();
  }
  // ---- Zuletzt geöffnet oder gespeichert (je Browser)
  const remember = (r) => LS.set('wdRecent', [{ host: r.host, path: r.path }, ...LS.get('wdRecent', []).filter((x) => x.host !== r.host || x.path !== r.path)].slice(0, 15));
  function recentMenu() {
    const b = $('[data-a=recent]', bg).getBoundingClientRect(), l = LS.get('wdRecent', []).filter((x) => hostById(x.host));
    popMenu({ clientX: b.left, clientY: b.bottom }, l.length
      ? [...l.map((x) => ['word', `${basename(x.path)}  –  ${hostById(x.host).name}: ${dirname(x.path)}`, () => load(x)]), '-', ['del', t('Liste leeren'), () => { LS.set('wdRecent', []); toast(t('Liste geleert'), 'ok'); }, '', 'danger']]
      : [['history', t('Noch keine Dokumente'), () => {}]]);
  }

  // ---- Tabellen
  const cellAt = () => { let n = getSelection().anchorNode; if (n && page.contains(n)) { if (n.nodeType !== 1) n = n.parentElement; } else n = range && page.contains(range.startContainer) ? (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement) : null; const c = n && n.closest('td, th'); return c && page.contains(c) ? c : null; };
  function intoCell(c, all) { page.focus({ preventScroll: true }); const s = getSelection(); s.selectAllChildren(c.lastElementChild || c); if (!all) s.collapseToEnd(); c.scrollIntoView({ block: 'nearest' }); }
  const newCell = (tag = 'td') => { const c = document.createElement(tag), p = document.createElement('p'); p.append(document.createElement('br')); c.append(p); return c; };
  async function tableNew() {
    const r = await modal({
      title: t('Tabelle einfügen'),
      body: `<div class="frow"><div class="field"><label>${t('Anzahl Spalten')}</label><input class="tc" type="number" min="1" max="20" value="3" autofocus></div><div class="field"><label>${t('Anzahl Zeilen')}</label><input class="tr" type="number" min="1" max="200" value="3"></div></div><label class="chk"><input type="checkbox" class="th" checked> ${t('Erste Zeile als Kopfzeile')}</label>`,
      buttons: [{ label: t('Abbrechen'), value: null }, { label: t('Einfügen'), cls: 'primary', default: true, value: (m) => ({ c: Math.max(1, Math.min(20, +$('.tc', m).value || 1)), r: Math.max(1, Math.min(200, +$('.tr', m).value || 1)), h: $('.th', m).checked }) }],
    });
    if (!r) return;
    const row = (x) => `<tr>${`<${x}><p><br></p></${x}>`.repeat(r.c)}</tr>`, old = new Set(page.querySelectorAll('table'));
    insert(`<table><tbody>${(r.h ? row('th') : row('td')) + row('td').repeat(r.r - 1)}</tbody></table>`);
    const n = [...page.querySelectorAll('table')].find((x) => !old.has(x));
    if (n) intoCell(n.rows[0].cells[0]);
  }
  // Tabelle ändern: Kopie bearbeiten und austauschen
  function tableOp(op) {
    const cell = cellAt(), tb = cell?.closest('table');
    if (!tb) return;
    const no = [...page.querySelectorAll('table')].indexOf(tb), cp = tb.cloneNode(true), y = cell.parentElement.rowIndex, x = cell.cellIndex;
    let ty = y, tx = x;
    if (op === 'up' || op === 'down') {
      const r = document.createElement('tr');
      for (const c of cp.rows[y].cells) { const n = newCell(); n.style.width = c.style.width; if (!n.style.width) n.removeAttribute('style'); r.append(n); }
      cp.rows[y][op === 'up' ? 'before' : 'after'](r);
      if (op === 'down') ty++;
    } else if (op === 'left' || op === 'right') {
      for (const r of cp.rows) { const c = r.cells[x]; c[op === 'left' ? 'before' : 'after'](newCell(c.nodeName.toLowerCase())); for (const k of r.cells) k.removeAttribute('style'); }
      if (op === 'right') tx++;
    } else if (op === 'delRow') cp.rows[y].remove();
    else if (op === 'delCol') for (const r of [...cp.rows]) { r.cells[x].remove(); for (const k of r.cells) k.removeAttribute('style'); }
    else if (op === 'head') { const on = cp.rows[0].cells[0].nodeName === 'TH'; for (const c of [...cp.rows[0].cells]) { const n = document.createElement(on ? 'td' : 'th'); n.style.cssText = c.style.cssText; if (!c.style.cssText) n.removeAttribute('style'); n.append(...c.childNodes); c.replaceWith(n); } }
    const gone = op === 'del' || !cp.rows.length || !cp.rows[0].cells.length, s = getSelection();
    page.focus({ preventScroll: true });
    edit(() => {
      const p = document.createElement('p');
      p.append(document.createElement('br'));
      if (op === 'before') tb.before(p); else tb.replaceWith(gone ? p : cp);
      if (op === 'before' || gone) s.collapse(p, 0); else s.collapse(cp.rows[0].cells[0], 0);
    });
    const n = !gone && op !== 'before' && page.querySelectorAll('table')[no];
    if (n) intoCell(n.rows[Math.min(ty, n.rows.length - 1)].cells[Math.min(tx, n.rows[0].cells.length - 1)]);
    onSel();
  }
  const tableMenu = (e) => popMenu(e, [['plus', t('Zeile darüber einfügen'), () => tableOp('up')], ['plus', t('Zeile darunter einfügen'), () => tableOp('down')], ['plus', t('Spalte links einfügen'), () => tableOp('left')], ['plus', t('Spalte rechts einfügen'), () => tableOp('right')], '-',
    ['table', t('Kopfzeile an/aus'), () => tableOp('head')], ['newfile', t('Leere Zeile vor der Tabelle'), () => tableOp('before')], '-', ['minus', t('Zeile löschen'), () => tableOp('delRow')], ['minus', t('Spalte löschen'), () => tableOp('delCol')], ['del', t('Tabelle löschen'), () => tableOp('del'), '', 'danger']]);
  // Tab: nächste/vorige Zelle, am Ende eine neue Zeile
  function tableTab(back) {
    const c = cellAt(), l = [...c.closest('table').querySelectorAll('td, th')], n = l[l.indexOf(c) + (back ? -1 : 1)];
    if (n) intoCell(n, true); else if (!back) { tableOp('down'); const k = cellAt(); if (k) intoCell(k.parentElement.cells[0]); }
  }
  // Spaltenbreite: Rand zwischen zwei Zellen ziehen
  const edgeAt = (e) => { const c = e.target.closest?.('td, th'); if (!c) return null; const b = c.getBoundingClientRect(); return e.clientX > b.right - 5 && c.nextElementSibling ? c : e.clientX < b.left + 5 && c.previousElementSibling ? c.previousElementSibling : null; };
  page.addEventListener('pointermove', (e) => { if (!e.buttons) page.style.cursor = edgeAt(e) ? 'col-resize' : ''; });
  page.addEventListener('pointerdown', (e) => {
    const c = !e.button && edgeAt(e);
    if (!c) return;
    e.preventDefault();
    const tb = c.closest('table'), i = c.cellIndex, W = tb.getBoundingClientRect().width, w = [...c.parentElement.cells].map((k) => k.getBoundingClientRect().width / W * 100), x0 = e.clientX, sum = w[i] + w[i + 1], a = w[i];
    const no = (ev) => ev.preventDefault();
    page.addEventListener('mousedown', no, { once: true });
    const mv = (ev) => { w[i] = Math.max(3, Math.min(sum - 3, a + (ev.clientX - x0) / W * 100)); w[i + 1] = sum - w[i]; for (const r of tb.rows) [...r.cells].forEach((k, n) => { k.style.width = w[n].toFixed(2) + '%'; }); relayout(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); page.removeEventListener('mousedown', no); setDirty(true); commit(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });

  // ---- Symbole: Feld unter der Leiste, bleibt offen; zuletzt benutzte stehen oben
  const symBox = $('.wd-sym', bg);
  function symDraw() {
    const last = LS.get('wdSym', []);
    symBox.innerHTML = [...(last.length ? [[t('Zuletzt benutzt'), last]] : []), ...WD_SYMS.map(([n, s]) => [t(n), s.split(' ')])].map(([n, l]) => `<div><h5>${esc(n)}</h5>${l.map((x) => `<button>${esc(x)}</button>`).join('')}</div>`).join('');
  }
  symBox.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  symBox.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const x = b.textContent;
    focus(); ex('insertText', x); changed();
    if (b.closest('div').querySelector('h5').textContent !== t('Zuletzt benutzt')) { LS.set('wdSym', [x, ...LS.get('wdSym', []).filter((k) => k !== x)].slice(0, 20)); const y = symBox.scrollTop; symDraw(); symBox.scrollTop = y; }
  };
  const symToggle = () => { symBox.hidden = !symBox.hidden; $('[data-a=symbol]', bg).classList.toggle('on', !symBox.hidden); if (!symBox.hidden) symDraw(); focus(); };

  // In einer Tabelle kommt der Umbruch dahinter
  const pageBreak = () => { const c = cellAt(); if (c) { const r = document.createRange(), s = getSelection(); r.setStartAfter(c.closest('table')); s.removeAllRanges(); s.addRange(r); range = r; } insertBreak(); };
  const insertBreak = () => insert('<div class="wd-pb" contenteditable="false"><br></div>');
  const acts = {
    close, min: () => miniAdd(bg, 'WORD', 'word', 't-blue', () => { layout(); focus(); }), fs: () => fsToggle(bg, null),
    new: async () => { if (await leaveOk()) { file.host = file.path = ''; show(''); } }, open: () => load(), recent: recentMenu, table: (e) => (cellAt() ? tableMenu(e) : tableNew()), symbol: symToggle, fg: (e) => palette('foreColor', e.currentTarget), hl: (e) => palette('hiliteColor', e.currentTarget), save: () => save(), saveas: () => save(true), print,
    pdf: (e) => popMenu(e, [['save', t('PDF auf einem Rechner speichern …'), () => pdfTo('host')], ['download', t('PDF herunterladen'), () => pdfTo('dl')]]),
    img: imgMenu, break: pageBreak, spell: () => { SP.on = !SP.on; LS.set('wdSpell', SP.on); $('[data-a=spell]', bg).classList.toggle('on', SP.on); spell(); },
  };
  bg.querySelectorAll('[data-a]').forEach((b) => {
    if (b.closest('.wd-tools')) b.addEventListener('mousedown', (e) => e.preventDefault());      // Cursor und Auswahl bleiben im Text
    b.onclick = (e) => { const f = acts[b.dataset.a]; if (f) f(e); else cmd(b.dataset.a); };
  });
  $('.w-block', bg).onchange = (e) => cmd('formatBlock', e.target.value);
  $('.w-font', bg).onchange = (e) => cmd('fontName', e.target.value);
  $('.w-size', bg).onchange = (e) => cmd('fontSize', +e.target.value);
  const onKey = (e) => {
    if (!areaHasKeys(bg, e) || document.querySelector('.modal-bg') || e.target.closest?.('.tm-bg')) return;
    const c = (e.ctrlKey || e.metaKey) && !e.altKey, k = e.key.toLowerCase(), go = (f) => { e.preventDefault(); e.stopPropagation(); f(); };
    if (c && k === 's') go(() => save(e.shiftKey));
    else if (c && k === 'p') go(print);
    else if (c && k === 'o') go(load);
    else if (c && (k === 'z' || k === 'y')) go(() => cmd(k === 'y' || e.shiftKey ? 'redo' : 'undo'));
    else if (c && !e.shiftKey && 'biu'.includes(k)) go(() => cmd({ b: 'bold', i: 'italic', u: 'underline' }[k]));
    else if (c && e.key === 'Enter') go(pageBreak);
    else if (e.key === 'Tab' && !c && !e.altKey && document.activeElement === page) go(() => { if (cellAt()) { tableTab(e.shiftKey); return; } const li = getSelection().anchorNode?.parentElement?.closest('li') || getSelection().anchorNode?.closest?.('li'); if (li) cmd(e.shiftKey ? 'outdent' : 'indent'); else if (!e.shiftKey) { ex('insertText', '\t'); changed(); } });
    else if (e.key === 'Escape' && !pal.hidden) go(() => { pal.hidden = true; });
    else if (e.key === 'Escape' && img) go(() => { img = null; imgBox(); });
  };
  document.addEventListener('keydown', onKey, true);
  const onUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', onUnload);
  scroll.addEventListener('pointerdown', (e) => { if (e.target === scroll || e.target === canvas) setTimeout(focus, 0); });
  scroll.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); e.stopPropagation(); setZoom(Math.max(0.3, Math.min(3, Math.round((scale / ZF() - Math.sign(e.deltaY) * 0.1) * 10) / 10))); } }, { passive: false });
  fsButtons();
  $('[data-a=spell]', bg).classList.toggle('on', SP.on);
  $('.w-fgv', bg).style.borderColor = '#c00000'; $('.w-bgv', bg).style.background = '#ffff00';
  ex('defaultParagraphSeparator', 'p');
  bg._leaveOk = leaveOk;
  bg._state = () => ({ ...file, dirty });
  bg._close = acts.close;
  bg._open = (from) => (from ? load(from) : acts.new());
  setZoom();
  show('');
}

// ---------------------------------------------------------------- PDF
// Zeichenbreiten von Helvetica und Times (cp1252, 32–255) in 1/1000 der Schriftgröße, je zwei Zeichen zur Basis 40
const WD_AFM = {
  H: '6V6V8S=T=TF9@K4O8=8=9M>H6V8=6V6V=T=T=T=T=T=T=T=T=T=T6V6V>H>H>H=TI?@K@KB2B2@K?;CBB26V<D@K=TDQB2CB@KCBB2@K?;B2@KGH@K@K?;6V6V6V;M=T8==T=T<D=T=T6V=T=T5F5F<D5FDQ=T=T=T=T8=<D6V=T<DB2<D<D<D8>6D8>>H00=T005F=T8=I0=T=T8=I0@K8=I000?;00005F5F8=8=8N=TI08=I0<D8=GH00<D@K6V8==T=T=T=T6D=T8=BA9:=T>H8=BA=P:0=M8=8=8=>@=A8=8=8=95=TDRDRDR?;@K@K@K@K@K@KI0B2@K@K@K@K6V6V6V6VB2B2CBCBCBCBCB>HCBB2B2B2B2@K@K?;=T=T=T=T=T=TF9<D=T=T=T=T6V6V6V6V=T=T=T=T=T=T=T=M?;=T=T=T=T<D=T<D',
  HB: '6V8=;R=T=TF9B25V8=8=9M>H6V8=6V6V=T=T=T=T=T=T=T=T=T=T8=8=>H>H>H?;H?B2B2B2B2@K?;CBB26V=TB2?;DQB2CB@KCBB2@K?;B2@KGH@K@K?;8=6V8=>H=T8==T?;=T?;=T8=?;?;6V6V=T6VF9?;?;?;?;9M=T8=?;=TCB=T=T<D9M709M>H00=T006V=T<DI0=T=T8=I0@K8=I000?;00006V6V<D<D8N=TI08=I0=T8=GH00<D@K6V8==T=T=T=T70=T8=BA9:=T>H8=BA=P:0=M8=8=8=>@=T8=8=8=95=TDRDRDR?;B2B2B2B2B2B2I0B2@K@K@K@K6V6V6V6VB2B2CBCBCBCBCB>HCBB2B2B2B2@K@K?;=T=T=T=T=T=TF9=T=T=T=T=T6V6V6V6V?;?;?;?;?;?;?;=M?;?;?;?;?;=T?;=T',
  T: '6:8=:8<D<DDQCB4D8=8=<D>46:8=6:6V<D<D<D<D<D<D<D<D<D<D6V6V>4>4>4;4G1B2@K@KB2?;=TB2B28=9MB2?;F9B2B2=TB2@K=T?;B2B2GHB2B2?;8=6V8=;M<D8=;4<D;4<D;48=<D<D6V6V<D6VCB<D<D<D<D8=9M6V<D<DB2<D<D;4<050<0=E00<D008=<D;4I0<D<D8=I0=T8=F900?;00008=8=;4;48N<DI08=HD9M8=B200;4B26:8=<D<D<D<D50<D8=C06T<D>48=C0<D:0=M7D7D8=>@;=8=8=7D7N<DBNBNBN;4B2B2B2B2B2B2F9@K?;?;?;?;8=8=8=8=B2B2B2B2B2B2B2>4B2B2B2B2B2B2=T<D;4;4;4;4;4;4@K;4;4;4;4;46V6V6V6V<D<D<D<D<D<D<D=M<D<D<D<D<D<D<D<D',
  TB: '6:8==S<D<DI0DQ6V8=8=<D>:6:8=6:6V<D<D<D<D<D<D<D<D<D<D8=8=>:>:>:<DG:B2@KB2B2@K?;CBCB9M<DCB@KGHB2CB?;CBB2=T@KB2B2I0B2B2@K8=6V8=>E<D8=<D=T;4=T;48=<D=T6V8==T6VDQ=T<D=T=T;49M8==T<DB2<D<D;49R5D9R=000<D008=<D<DI0<D<D8=I0=T8=I000@K00008=8=<D<D8N<DI08=I09M8=B200;4B26:8=<D<D<D<D5D<D8=BK7D<D>:8=BK<D:0=M7D7D8=>@=D8=8=7D8:<DBNBNBN<DB2B2B2B2B2B2I0B2@K@K@K@K9M9M9M9MB2B2CBCBCBCBCB>:CBB2B2B2B2B2?;=T<D<D<D<D<D<DB2;4;4;4;4;46V6V6V6V<D=T<D<D<D<D<D=M<D=T=T=T=T<D=T<D',
  TI: '6:8=:D<D<DDQCB5>8=8=<D@S6:8=6:6V<D<D<D<D<D<D<D<D<D<D8=8=@S@S@S<DG0?;?;@KB2?;?;B2B28=;4@K=TDQ@KB2?;B2?;<D=TB2?;DQ?;=T=T9M6V9M:F<D8=<D<D;4<D;46V<D<D6V6V;46VB2<D<D<D<D9M9M6V<D;4@K;4;49M:06S:0=E00<D008=<D=TF9<D<D8=I0<D8=GH00=T00008=8==T=T8N<DF98=HD9M8=@K009M=T6:9M<D<D<D<D6S<D8=C06T<D@S8=C0<D:0=M7D7D8=>@=36:8=7D7N<DBNBNBN<D?;?;?;?;?;?;F9@K?;?;?;?;8=8=8=8=B2@KB2B2B2B2B2@SB2B2B2B2B2=T?;<D<D<D<D<D<D<D@K;4;4;4;4;46V6V6V6V<D<D<D<D<D<D<D=M<D<D<D<D<D;4<D;4',
  TBI: '6:9M=S<D<DDQCB6V8=8=<D>:6:8=6:6V<D<D<D<D<D<D<D<D<D<D8=8=>:>:>:<DDP@K@K@KB2@K@KB2CB9M<D@K?;F9B2B2?;B2@K=T?;B2@KF9@K?;?;8=6V8=>:<D8=<D<D;4<D;48=<D=T6V6V<D6VCB=T<D<D<D9M9M6V=T;4@K<D;49M8L5D8L>:00<D008=<D<DI0<D<D8=I0=T8=GH00?;00008=8=<D<D8N<DI08=I09M8=B2009M?;6:9M<D<D<D<D5D<D8=BK6J<D?68=BK<D:0=M7D7D8=>@<D6:8=7D7D<DBNBNBN<D@K@K@K@K@K@KGH@K@K@K@K@K9M9M9M9MB2B2B2B2B2B2B2>:B2B2B2B2B2?;?;<D<D<D<D<D<D<DB2;4;4;4;4;46V6V6V6V<D=T<D<D<D<D<D=M<D=T=T=T=T;4<D;4',
};
const WD_CP = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
// Text → cp1252-Bytes oder null, wenn ein Zeichen fehlt (dann wird das Wort als Bild gezeichnet)
function wdBytes(s) {
  const out = [];
  for (const ch of s) {
    const c = ch.codePointAt(0), i = WD_CP.indexOf(ch);
    if (c >= 32 && c < 127 || c >= 160 && c < 256) out.push(c); else if (i >= 0 && !(c >= 128 && c < 160)) out.push(128 + i); else if (c === 0x2011) out.push(45); else if (c === 0xad || c === 0x200b) continue; else return null;
  }
  return out;
}
const wdRgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c), v = m ? m[1].split(/[ ,/]+/).map(Number) : [0, 0, 0]; return { a: v[3] ?? 1, s: v.slice(0, 3).map((x) => (x / 255).toFixed(3)).join(' ') }; };
async function wdDeflate(u8) {
  if (!window.CompressionStream) return null;
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}
// Seitenelement → PDF (Blob). Jedes Wort steht an der gemessenen Stelle, Schriften sind die eingebauten von PDF.
async function wdPdf(root, { step, scale, pages, title }) {
  const K = 0.75, PH = 841.89, pr = root.getBoundingClientRect(), n2 = (x) => String(Math.round(x * 100) / 100);
  const ctx = document.createElement('canvas').getContext('2d'), out = Array.from({ length: pages }, () => ({ back: '', text: '', links: [] })), fonts = new Map(), images = [], glyphs = new Map(), styles = new Map();
  const box = (r) => ({ x: (r.left - pr.left) / scale, y: (r.top - pr.top) / scale, w: r.width / scale, h: r.height / scale });
  const pg = (b) => { const i = Math.max(0, Math.min(pages - 1, Math.floor((b.y + b.h / 2) / step))); return [out[i], b.y - i * step]; };
  const Y = (y) => n2(PH - y * K), X = (x) => n2(x * K);
  // Unterstreichung und Hintergrund gelten auch für Kinder, stehen aber nur am Elternelement
  const styleOf = (e) => {
    if (styles.has(e)) return styles.get(e);
    const cs = getComputedStyle(e), up = e === root ? { deco: '', bg: null } : styleOf(e.parentElement), size = parseFloat(cs.fontSize), b = +cs.fontWeight >= 600, i = cs.fontStyle !== 'normal';
    const fam = { Arial: 'H', 'Times New Roman': 'T', 'Courier New': 'C' }[wdFont(cs.fontFamily.split(',')[0]) || 'Arial'];
    ctx.font = `${i ? 'italic ' : ''}${b ? 'bold ' : ''}${size}px ${cs.fontFamily}`;
    const m = ctx.measureText('Hg'), asc = m.fontBoundingBoxAscent || size * 0.9, desc = m.fontBoundingBoxDescent || size * 0.21, bg = wdRgb(cs.backgroundColor);
    const s = {
      size, asc, desc, css: ctx.font, color: wdRgb(cs.color).s, raw: cs.color, bg: e !== root && bg.a > 0 ? bg.s : up.bg, deco: up.deco + (cs.textDecorationLine === 'none' ? '' : cs.textDecorationLine),
      font: { H: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'], T: ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'], C: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'] }[fam][b + 2 * i],
      afm: fam === 'C' ? null : WD_AFM[fam + (b ? 'B' : '') + (fam === 'T' && i ? 'I' : '')],
    };
    styles.set(e, s);
    return s;
  };
  const fontId = (f) => { if (!fonts.has(f)) fonts.set(f, 'F' + (fonts.size + 1)); return fonts.get(f); };
  const adv = (s, c) => (s.afm ? (s.afm.charCodeAt((c - 32) * 2) - 48) * 40 + s.afm.charCodeAt((c - 32) * 2 + 1) - 48 : 600);
  const place = (p, id, x, y, w, h) => { p.text += `q ${n2(w * K)} 0 0 ${n2(h * K)} ${X(x)} ${Y(y + h)} cm /${id} Do Q\n`; };
  function word(s, text, b) {
    const [p, y] = pg(b), base = y + b.h * s.asc / (s.asc + s.desc), space = /^\s+$/.test(text);
    if (s.bg) p.back += `${s.bg} rg ${X(b.x)} ${Y(y + b.h)} ${n2(b.w * K)} ${n2(b.h * K)} re f\n`;
    if (!space) {
      const by = wdBytes(text);
      if (by && by.length) {
        const w = by.reduce((a, c) => a + adv(s, c), 0) / 1000 * s.size, z = w && b.w ? Math.max(40, Math.min(250, b.w / w * 100)) : 100;
        p.text += `BT ${s.color} rg /${fontId(s.font)} ${n2(s.size * K)} Tf ${n2(z)} Tz ${X(b.x)} ${Y(base)} Td (${by.map((c) => (c === 40 || c === 41 || c === 92 ? '\\' : '') + String.fromCharCode(c)).join('')} ) Tj ET\n`;
      } else if (!by) {
        const key = [s.css, s.raw, text].join('|');
        if (!glyphs.has(key)) {
          const c = document.createElement('canvas'), q = 4, g = c.getContext('2d');
          c.width = Math.ceil((b.w + 4) * q); c.height = Math.ceil((b.h + 4) * q);
          g.scale(q, q); g.font = s.css; g.fillStyle = s.raw; g.fillText(text, 2, 2 + b.h * s.asc / (s.asc + s.desc));
          glyphs.set(key, 'I' + images.push({ c, png: true }));
        }
        place(p, glyphs.get(key), b.x - 2, y - 2, Math.ceil((b.w + 4) * 4) / 4, Math.ceil((b.h + 4) * 4) / 4);
      }
    }
    const line = (yy) => { p.text += `${s.color} rg ${X(b.x)} ${Y(yy + s.size / 16)} ${n2(b.w * K)} ${n2(Math.max(0.5, s.size / 16 * K))} re f\n`; };
    if (b.w > 0.5 && /underline/.test(s.deco)) line(base + s.size * 0.1);
    if (b.w > 0.5 && /line-through/.test(s.deco)) line(base - s.size * 0.28);
  }
  const right = WD.W - WD.M, r = document.createRange();
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeName === 'IMG') {
      if (!n.naturalWidth) continue;
      const b = box(n.getBoundingClientRect()), [p, y] = pg(b), k = Math.min(b.w / n.naturalWidth, b.h / n.naturalHeight), w = n.naturalWidth * k, h = n.naturalHeight * k;
      const c = document.createElement('canvas');
      c.width = n.naturalWidth; c.height = n.naturalHeight;
      c.getContext('2d').drawImage(n, 0, 0);
      place(p, 'I' + images.push({ c, png: !/^data:image\/jpe?g/.test(n.src) }), b.x + (b.w - w) / 2, y + (b.h - h) / 2, w, h);
    } else if (n.nodeName === 'A') {
      for (const q of n.getClientRects()) { const b = box(q), [p, y] = pg(b); p.links.push([X(b.x), Y(y + b.h), X(b.x + b.w), Y(y), n.href]); }
    } else if (n.nodeName === 'LI') marker(n);
    else if (n.nodeName === 'TD' || n.nodeName === 'TH') {
      const b = box(n.getBoundingClientRect()), [p, y] = pg(b), re = `${X(b.x + 0.5)} ${Y(y + b.h - 0.5)} ${n2((b.w - 1) * K)} ${n2((b.h - 1) * K)} re`, bgc = wdRgb(getComputedStyle(n).backgroundColor);
      if (bgc.a > 0) p.back += `${bgc.s} rg ${re} f\n`;
      p.text += `0.333 G 0.75 w ${re} S\n`;
    }
    if (n.nodeType !== 3) continue;
    const s = styleOf(n.parentElement);
    for (const m of n.nodeValue.matchAll(/\s+|\S+/gu)) {
      const parts = [];
      r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      if (r.getClientRects().length === 1) parts.push([m[0], r.getBoundingClientRect()]);
      else {                                         // über Zeilen gebrochenes Wort: Zeichen je Zeile sammeln
        let o = m.index;
        for (const ch of m[0]) {
          r.setStart(n, o); r.setEnd(n, o += ch.length);
          const q = [...r.getClientRects()].pop();
          if (!q || !q.width) continue;
          const l = parts[parts.length - 1];
          if (l && Math.abs(l[1].top - q.top) < 2 && !/\s/.test(ch)) { l[0] += ch; l[1] = { left: l[1].left, top: l[1].top, width: q.right - l[1].left, height: q.height }; } else parts.push([ch, q]);
        }
      }
      for (const [x, q] of parts) { const b = box(q); if (/^\s+$/.test(x)) b.w = Math.min(b.w, right - b.x); if (b.w > 0) word(s, x, b); }
    }
  }
  // Aufzählungszeichen (li::before) kennt das DOM nicht: links neben den Anfang der ersten Zeile setzen, 6 Pixel Abstand
  function marker(li) {
    const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let q = null;
    for (let n = w.nextNode(); n && !q; n = w.nextNode()) {
      if (/^(UL|OL)$/.test(n.nodeName)) break;
      if (n.nodeType === 3 && n.nodeValue.trim()) { const i = n.nodeValue.search(/\S/); r.setStart(n, i); r.setEnd(n, i + 1); q = r.getClientRects()[0]; } else if (n.nodeName === 'BR') q = n.getBoundingClientRect(); else if (n.nodeName === 'IMG') { const b = n.getBoundingClientRect(); q = { left: b.left, top: b.bottom - 18 * scale, width: 1, height: 18 * scale }; }
    }
    if (!q || !q.height) return;
    const s = styleOf(li), f = box(q), of = li.parentElement, tx = of.nodeName === 'OL' ? [...of.children].filter((x) => x.nodeName === 'LI').indexOf(li) + (of.start || 1) + '.' : '•';
    ctx.font = s.css;
    const wd = ctx.measureText(tx).width;
    word({ ...s, bg: null, deco: '' }, tx, { x: f.x - 6 - wd, y: f.y + (f.h - s.asc - s.desc) / 2, w: wd, h: s.asc + s.desc });
  }

  // ---- Datei zusammensetzen
  const chunks = [], offs = [];
  let len = 0, objs = 0;
  const bin = (s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const put = (x) => { const u = typeof x === 'string' ? bin(x) : x; chunks.push(u); len += u.length; };
  const id = () => ++objs;
  const obj = (i, dict, data) => { offs[i] = len; put(`${i} 0 obj\n`); if (data) { put(`<<${dict}/Length ${data.length}>>\nstream\n`); put(data); put('\nendstream\nendobj\n'); } else put(dict + '\nendobj\n'); };
  const utf = (s) => '<FEFF' + [...s].flatMap((c) => c.split('')).map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>';
  put('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n');
  const cat = id(), tree = id(), res = id(), info = id(), fid = new Map(), iid = [];
  for (const f of fonts.keys()) { const i = id(); fid.set(f, i); obj(i, `<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`); }
  for (const im of images) {
    const { width: w, height: h } = im.c, i = id(), head = `/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/BitsPerComponent 8`;
    iid.push(i);
    if (im.png && window.CompressionStream) {
      const d = im.c.getContext('2d').getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3), al = new Uint8Array(w * h);
      let alpha = false;
      for (let a = 0, b = 0, m = 0; a < d.length; a += 4) { rgb[b++] = d[a]; rgb[b++] = d[a + 1]; rgb[b++] = d[a + 2]; al[m++] = d[a + 3]; if (d[a + 3] < 255) alpha = true; }
      const mi = alpha ? id() : 0;
      if (alpha) obj(mi, `${head}/ColorSpace/DeviceGray/Filter/FlateDecode`, await wdDeflate(al));
      obj(i, `${head}/ColorSpace/DeviceRGB/Filter/FlateDecode${alpha ? `/SMask ${mi} 0 R` : ''}`, await wdDeflate(rgb));
    } else {
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = w; c.height = h; g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.drawImage(im.c, 0, 0);
      obj(i, `${head}/ColorSpace/DeviceRGB/Filter/DCTDecode`, bin(atob(c.toDataURL('image/jpeg', 0.92).split(',')[1])));
    }
  }
  const kids = [];
  for (const p of out) {
    const c = id(), i = id(), raw = bin(p.back + p.text), z = await wdDeflate(raw);
    obj(c, z ? '/Filter/FlateDecode' : '', z || raw);
    const an = p.links.map((l) => `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${l.slice(0, 4).join(' ')}]/A<</S/URI/URI(${encodeURI(decodeURI(l[4])).replace(/[\\()]/g, '\\$&')})>>>>`).join('');
    obj(i, `<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 595.28 841.89]/Resources ${res} 0 R/Contents ${c} 0 R${an ? `/Annots[${an}]` : ''}>>`);
    kids.push(`${i} 0 R`);
  }
  obj(res, `<</Font<<${[...fonts].map(([f, k]) => `/${k} ${fid.get(f)} 0 R`).join('')}>>/XObject<<${iid.map((i, k) => `/I${k + 1} ${i} 0 R`).join('')}>>>>`);
  obj(tree, `<</Type/Pages/Count ${kids.length}/Kids[${kids.join(' ')}]>>`);
  obj(cat, `<</Type/Catalog/Pages ${tree} 0 R/Lang(${LANG})>>`);
  const z2 = (n) => String(n).padStart(2, '0'), dt = new Date();
  obj(info, `<</Title${utf(title)}/Producer(SSH File Copy)/CreationDate(D:${dt.getFullYear()}${z2(dt.getMonth() + 1)}${z2(dt.getDate())}${z2(dt.getHours())}${z2(dt.getMinutes())}${z2(dt.getSeconds())})>>`);
  const xref = len;
  put(`xref\n0 ${objs + 1}\n0000000000 65535 f \n${Array.from({ length: objs }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs + 1}/Root ${cat} 0 R/Info ${info} 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}
