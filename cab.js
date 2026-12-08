'use strict';
// ===== Widok z kabiny motorniczego / kierowcy (klawisz L, przycisk 🎥, menu startowe „Widok”) =====
// Pierwszoosobowy widok przez przednią szybę, dwa lusterka boczne i pulpit z klikalnymi przyciskami.
// Świat gry jest jednowymiarowy (oś X); położenie w poprzek drogi bierzemy z osi Y widoku z boku
// (y rośnie w stronę patrzącego, czyli w prawo od pojazdu): lat = (y − 178) · 0,14 m.
const CAB = { on: false, btns: [], lev: 0, top: 9, dy: 150, bot: 218, cornerX: 1e9 };
try { CAB.on = localStorage.getItem('mpkwro_cab') === '1'; } catch (e) { }
function cabSet(on) {
  CAB.on = !!on; document.body.classList.toggle('cab', CAB.on);
  try { localStorage.setItem('mpkwro_cab', CAB.on ? '1' : '0'); } catch (e) { }
  const b = document.getElementById('cabbtn'); if (b) { b.classList.toggle('on', CAB.on); b.title = CAB.on ? 'Widok z boku (L)' : 'Widok z kabiny (L)'; }
  const s = document.getElementById('envView'); if (s) s.value = CAB.on ? 'cab' : 'side';
}
function cabToggle() { cabSet(!CAB.on); if (typeof UI !== 'undefined') UI.toast(CAB.on ? '🎥 Widok z kabiny – L wraca do widoku z boku' : '🚋 Widok z boku – L przełącza na kabinę'); }
cabSet(CAB.on);

const cabLat = y => (y - 178) * 0.14;                           // y widoku z boku → metry w prawo
const cabPLat = y => 1.7 + (y - 183) * 0.2;                     // osoby na peronie / chodniku
const CAB_SEASON_G = { summer: '#86ad48', spring: '#7cc04a', autumn: '#a39a4a', winter: '#e8eef4' };

// ===== rzutowanie perspektywiczne =====
// V – „kamera”: back (lusterko, patrzy do tyłu), cx/hy – środek i horyzont, K – ogniskowa w px, cl – położenie kamery w poprzek,
// ch – wysokość oczu, D0 – odległość oczu od czoła pojazdu, dmin/dmax – widoczny zakres odległości d = x_świata − x_czoła
function cP(V, d, lat, h) { const z = V.back ? V.D0 - d : d + V.D0, k = V.K / z; return [V.cx + (lat - V.cl) * k, V.hy + (V.ch - h) * k, k]; }
const cClamp = (V, d) => Math.max(V.dmin, Math.min(V.dmax, d));
function cPoly(pts, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); }
// poziomy prostokąt (nawierzchnia) na wysokości h
function cGround(V, dA, dB, l0, l1, col, h = 0) {
  if (dA > dB) [dA, dB] = [dB, dA];
  if (dB < V.dmin || dA > V.dmax) return; dA = cClamp(V, dA); dB = cClamp(V, dB); if (dB - dA < 0.01) return;
  cPoly([cP(V, dA, l0, h), cP(V, dA, l1, h), cP(V, dB, l1, h), cP(V, dB, l0, h)], col);
}
// pionowa ściana równoległa do kierunku jazdy (fasada, burta)
function cWall(V, dA, dB, lat, h0, h1, col) {
  if (dA > dB) [dA, dB] = [dB, dA];
  if (dB < V.dmin || dA > V.dmax) return; dA = cClamp(V, dA); dB = cClamp(V, dB); if (dB - dA < 0.01) return;
  cPoly([cP(V, dA, lat, h0), cP(V, dB, lat, h0), cP(V, dB, lat, h1), cP(V, dA, lat, h1)], col);
}
// pionowa ściana prostopadła do kierunku jazdy (czoło / tył pojazdu) – zwraca prostokąt ekranu
function cFace(V, d, l0, l1, h0, h1, col) {
  if (d < V.dmin || d > V.dmax) return null;
  const a = cP(V, d, l0, h1), b = cP(V, d, l1, h0);
  const r = [Math.min(a[0], b[0]), a[1], Math.abs(b[0] - a[0]), b[1] - a[1], a[2]];
  if (col) { ctx.fillStyle = col; ctx.fillRect(r[0], r[1], Math.max(1, r[2]), Math.max(1, r[3])); }
  return r;
}
// prostopadłościan: dn – ściana bliższa kamerze, df – dalsza
function cBox(V, dA, dB, l0, l1, h0, h1, col) {
  const dn = V.back ? Math.max(dA, dB) : Math.min(dA, dB), df = V.back ? Math.min(dA, dB) : Math.max(dA, dB);
  if ((V.back ? dn < V.dmin : dn > V.dmax) || (V.back ? df > V.dmax : df < V.dmin)) return null;
  const dnc = cClamp(V, dn);
  if (h1 < V.ch) cGround(V, dnc, df, l0, l1, tint(col, 0.12), h1);
  if (l1 < V.cl) cWall(V, dnc, df, l1, h0, h1, shade(col, 0.22));
  if (l0 > V.cl) cWall(V, dnc, df, l0, h0, h1, shade(col, 0.22));
  return cFace(V, dnc, l0, l1, h0, h1, col);
}
// emisja (światła) przycięta do prostokąta widoku – EMIT rysuje się po nakładce nocnej
function cE(V, fn) { const c = V.clip; E(c ? () => { ctx.save(); ctx.beginPath(); ctx.rect(c[0], c[1], c[2], c[3]); ctx.clip(); fn(); ctx.restore(); } : fn); }

// ===== elementy sceny =====
function cPerson(V, d, lat, p, walk) {
  const [x, y, k] = cP(V, d, lat, 0); if (k < 1.2) { if (k > 0.4) R(x, y - 2, 1, 2, p.col); return; }
  const wheel = p.kind === 'wheel', hh = (wheel ? 1.3 : 1.72) * k, w = Math.max(1, 0.46 * k), sw = walk ? Math.sin(G.clock * 9 + (p.wob || 0)) * 0.08 * k : 0;
  if (wheel) { R(x - w * 0.8, y - 0.6 * k, w * 1.6, 0.6 * k, '#333'); R(x - w * 0.8, y - 0.65 * k, w * 1.6, 0.1 * k, '#777'); }
  else { R(x - w / 2 + sw, y - 0.85 * k, w * 0.45, 0.85 * k, '#2a2d3a'); R(x + w * 0.05 - sw, y - 0.85 * k, w * 0.45, 0.85 * k, '#2a2d3a'); }
  R(x - w / 2, y - hh + 0.25 * k, w, hh * 0.42, p.col || '#c0392b');
  R(x - w * 0.32, y - hh, w * 0.64, 0.26 * k, p.skin || '#e8b48a'); R(x - w * 0.34, y - hh - 0.02 * k, w * 0.68, 0.09 * k, p.hair || '#333');
}
function cTree(V, d, lat, k) {
  const [x, y, s] = cP(V, d, lat, 0); if (s < 0.5) return;
  R(x - 0.18 * s, y - 2.6 * s, 0.36 * s, 2.6 * s, '#5a3a22');
  const c = SEASON === 'winter' ? '#7a6a5a' : SEASON === 'autumn' ? (k % 2 ? '#c8782a' : '#d89a3a') : SEASON === 'spring' ? '#6cb048' : '#3e7a2a', r = (SEASON === 'winter' ? 1.3 : 2) * s;
  ctx.fillStyle = shade(c, 0.15); ctx.beginPath(); ctx.arc(x, y - 4 * s, r, 0, 7); ctx.fill();
  ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x - r * 0.25, y - 4.3 * s, r * 0.7, 0, 7); ctx.fill();
  if (SEASON === 'winter') R(x - r * 0.7, y - 4 * s - r, r * 1.4, r * 0.3, '#f4f8fc');
}
// pojazd: d0 < d1 (tył/przód wzdłuż osi X), heading: +1 jedzie w naszą stronę, −1 – z naprzeciwka
function cVeh(V, o) {
  const tall = o.kind === 'tram' ? 3.4 : o.kind === 'bus' ? 3.1 : o.kind === 'truck' ? 3.2 : o.kind === 'van' ? 2.1 : 1.45;
  const wid = o.kind === 'tram' ? 2.4 : o.kind === 'bus' || o.kind === 'truck' ? 2.5 : 1.8, l0 = o.lat - wid / 2, l1 = o.lat + wid / 2, h0 = 0.3;
  const r = cBox(V, o.d0, o.d1, l0, l1, h0, tall, o.col); if (!r) return;
  const [x, y, w, h, k] = r, front = (o.heading > 0) === V.back;
  if (o.kind === 'tram' || o.kind === 'bus') {
    R(x + w * 0.06, y + h * 0.2, w * 0.88, h * 0.42, front ? '#24384c' : '#33475a');
    R(x + w * 0.12, y + h * 0.04, w * 0.76, h * 0.12, '#141414');
    if (front && w > 26 && o.line) ptext(String(o.line), x + w / 2, y + h * 0.04 - 1, '#ffb000', 6, 'center');
    if (o.stripe) R(x, y + h * 0.66, w, Math.max(1, h * 0.05), o.stripe);
  } else R(x + w * 0.1, y + (o.kind === 'car' ? 0.02 : 0.08) * h, w * 0.8, h * (o.kind === 'car' ? 0.38 : 0.34), front ? '#2a3a4c' : '#36495c');
  R(x + w * 0.06, y + h, w * 0.16, 0.3 * k, '#151515'); R(x + w * 0.78, y + h, w * 0.16, 0.3 * k, '#151515');
  const ly = y + h * (o.kind === 'car' ? 0.62 : 0.8), lw = Math.max(1, w * 0.13), lh = Math.max(1, h * 0.07);
  if (front) { R(x + w * 0.05, ly, lw, lh, '#e8e4c8'); R(x + w * 0.95 - lw, ly, lw, lh, '#e8e4c8'); if (NIGHT > 0.15 || OV > 0.4) cE(V, () => { R(x + w * 0.05, ly, lw, lh, '#fffbe0'); R(x + w * 0.95 - lw, ly, lw, lh, '#fffbe0'); R(x - lw, ly - lh, w + lw * 2, lh * 3, 'rgba(255,240,190,0.18)'); }); }
  else { R(x + w * 0.04, ly, lw, lh, '#8a1a1a'); R(x + w * 0.96 - lw, ly, lw, lh, '#8a1a1a'); if (o.brake || NIGHT > 0.15) cE(V, () => { const c = o.brake ? '#ff2a2a' : '#c02020'; R(x + w * 0.04, ly, lw, lh, c); R(x + w * 0.96 - lw, ly, lw, lh, c); if (o.brake) R(x, ly - lh, w, lh * 3, 'rgba(255,40,40,0.2)'); }); }
  if (o.ind && (G.clock * 3 | 0) % 2) cE(V, () => { const ix = o.ind > 0 ? x : x + w - lw * 0.7; R(ix, ly - lh * 1.5, lw * 0.7, lh, '#ffb000'); });
}
function cLamp(x, y, r, col, on) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x, y, r + 0.6, 0, 7); ctx.fill(); ctx.fillStyle = on ? col : shade(col, 0.72); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }

// ===== cała scena dla danej kamery =====
function cabScene(V) {
  const v = G.veh, w = G.world, tram = G.mode === 'tram', VV = VEH[G.mode];
  const veh = { x: v.x, lat: tram ? 0 : -3.1 * v.ly };
  const gr = CAB_SEASON_G[SEASON] || CAB_SEASON_G.summer;
  // nawierzchnia
  const asph = mix('#575a66', '#8e939c', WX.kind === 'snow' ? 0.5 : 0), pave = SEASON === 'winter' ? '#d8dde4' : '#cfc4ad';
  const D = [V.dmin, V.dmax], bands = tram
    ? [[-11.6, -8.6, pave], [-8.6, -4.9, asph], [-4.9, -4.4, gr], [-4.4, -2.0, '#6f685c'], [-2.0, -1.25, gr], [-1.25, 1.25, '#6f685c'], [1.25, 4.6, pave], [4.6, 9.5, gr], [-14, -11.6, gr]]
    : [[-11.6, -8.6, pave], [-8.6, 1.4, asph], [1.4, 4.6, pave], [4.6, 9.5, gr], [-14, -11.6, gr]];
  for (const [a, b, c] of bands) cGround(V, D[0], D[1], a, b, c);
  const dOf = x => x - v.x, near = (a, b) => b > V.dmin - 2 && a < V.dmax + 2;
  // ulice poprzeczne (skrzyżowania, skręty, ronda) – przerwy w zabudowie
  const xs = [];
  for (const j of allJ()) xs.push([j.x - 5, j.x + 5]);
  for (const t of w.turns) xs.push([t.x + 3, t.x + 23]);
  for (const r of w.rounds) xs.push([r.x - 12, r.x + 12]);
  for (const [a, b] of xs) if (near(dOf(a), dOf(b))) {
    cGround(V, dOf(a), dOf(b), -60, 60, asph);
    for (const e of [a - 1.4, b + 0.4]) for (let l = -8.4; l < 1.2; l += 1.1) cGround(V, dOf(e), dOf(e + 1), l, l + 0.55, '#ecebe4');
  }
  // oznakowanie
  const anch = (step, from, to, fn) => { for (let k = Math.floor((v.x + from) / step); k * step < v.x + to; k++) fn(k * step - v.x, k); };
  const fwd = V.back ? [V.dmin, V.dmax] : [V.dmin, Math.min(V.dmax, 160)];
  if (tram) {
    anch(1.6, fwd[0], Math.min(fwd[1], 45), d => { cGround(V, d, d + 0.25, -1.1, 1.1, '#5d574c'); cGround(V, d, d + 0.25, -4.3, -2.1, '#5d574c'); });
    for (const l of [-0.72, 0.72, -3.92, -2.48]) { cGround(V, D[0], D[1], l - 0.07, l + 0.07, '#3a3632'); cGround(V, D[0], D[1], l - 0.035, l + 0.035, '#c4c6cc'); }
    anch(9, fwd[0], fwd[1], d => cGround(V, d, d + 3, -6.85, -6.65, '#f2eee2'));
  } else {
    anch(9, fwd[0], fwd[1], d => cGround(V, d, d + 3, -1.68, -1.5, '#f2eee2'));
    for (const l of [-4.95, -4.7]) cGround(V, D[0], D[1], l - 0.07, l + 0.07, '#f2eee2');
    cGround(V, D[0], D[1], 1.2, 1.32, '#f2eee2');
    anch(9, fwd[0], fwd[1], d => cGround(V, d, d + 3, -6.85, -6.65, '#f2eee2'));
  }
  // przejścia dla pieszych
  for (const c of w.crossings) { const d = dOf(c.x); if (!near(d - 2, d + 2)) continue; for (let l = tram ? -8.4 : -8.4; l < (tram ? 1.2 : 1.3); l += 0.9) cGround(V, d - 1.6, d + 1.6, l, l + 0.5, '#f2efe6'); }
  // liście / szron na torach, roboty
  for (const L of w.leaves) { const a = Math.max(dOf(L.x0), V.dmin), b = Math.min(dOf(L.x1), Math.min(V.dmax, 60)); for (let d = Math.ceil(a); d < b; d++) { const r = h1(Math.floor(d + v.x) * 7 + 3); if (r < 0.7) cGround(V, d, d + 0.5, -1.0 + r * 1.6, -0.6 + r * 1.6, L.ice ? '#d8eefc' : r < 0.35 ? '#c4572a' : '#e0a83a', 0.01); } }
  for (const k of w.works) if (near(dOf(k.x0), dOf(k.x1))) cGround(V, dOf(k.x0), dOf(k.x1), -2.4, -1.35, '#6a5a48', 0.01);
  // perony przystanków
  for (const s of w.stops) { const a = dOf(s.x - VV.len - 6), b = dOf(s.x + 6); if (!near(a, b)) continue; cWall(V, a, b, 1.25, 0, 0.25, '#a89c84'); cGround(V, a, b, 1.25, 4.4, '#e3dac6', 0.25); cGround(V, a, b, 1.25, 1.55, '#f2d21a', 0.25); }

  // obiekty – sortowane od najdalszych
  const O = [], add = (d, fn, a = d, b = d) => { if (b >= V.dmin && a <= V.dmax) O.push([V.back ? -d : d, fn]); };
  // zabudowa i drzewa
  const gap = x => xs.some(([a, b]) => x > a - 7 && x < b + 7);
  const bFar = V.back ? V.dmin : Math.min(V.dmax, 220);
  for (const side of [1, -1]) {
    const L = side > 0 ? 9.5 : -14;
    anch(12, V.back ? bFar : V.dmin - 12, V.back ? V.dmax : bFar, (d, k) => {
      if (gap(d + v.x + 6)) return;
      const r = h1(k * 7 + (side > 0 ? 3 : 11)), hh = 9 + r * 13, col = FACADES[(h1(k * 3 + (side > 0 ? 5 : 9)) * FACADES.length) | 0];
      add(d + (V.back ? 12 : 0), () => {
        if (!V.back) cWall(V, d, d + 12, L, 0, hh, shade(col, 0.1));
        cWall(V, d + 0.05, d + 11.95, L, 0, hh, col);
        cWall(V, d + 0.05, d + 11.95, L, hh - 0.6, hh, shade(col, 0.25));
        const dd = V.back ? -d : d;
        if (dd < 110) for (let f = 1; f * 3.2 + 1.6 < hh - 1; f++) for (let q = 0; q < 3; q++) {
          const a = d + 1.4 + q * 3.8, lit = NIGHT > 0.3 && h1(k * 13 + f * 5 + q) < 0.45, wc = lit ? '#ffd27a' : '#2c3e50';
          cWall(V, a, a + 1.5, L, f * 3.2 - 0.6, f * 3.2 + 1.0, wc);
          if (lit) cE(V, () => cWall(V, a, a + 1.5, L, f * 3.2 - 0.6, f * 3.2 + 1.0, '#ffd27a'));
        }
        if (dd < 90) { cWall(V, d + 0.8, d + 11.2, L, 0, 2.6, shade(col, 0.35)); cWall(V, d + 1.2, d + 5.8, L, 0.3, 2.2, '#3a5468'); cWall(V, d + 0.8, d + 11.2, L, 2.6, 3.0, AWN[((k % AWN.length) + AWN.length) % AWN.length][0]); }
              }, d, d + 12);
      if (side > 0 && h1(k * 5 + 1) < 0.5) add(d + 6, () => cTree(V, d + 6, 6.6, k));
      if (side < 0 && h1(k * 5 + 2) < 0.35) add(d + 4, () => cTree(V, d + 4, -12.6, k));
    });
  }
  // trakcja tramwajowa / latarnie
  anch(30, V.back ? V.dmin : V.dmin, V.dmax, d => {
    d += 5;
    if (tram) add(d, () => {
      const p = cP(V, d, -5.3, 0), t = cP(V, d, -5.3, 6.6), a = cP(V, d, 0.4, 5.9); const k = p[2];
      R(t[0] - 0.12 * k, t[1], Math.max(1, 0.24 * k), p[1] - t[1], '#2f4a3a'); R(t[0], a[1], a[0] - t[0], Math.max(1, 0.08 * k), '#3a4a42');
    });
    else add(d, () => {
      const p = cP(V, d, 1.9, 0), t = cP(V, d, 1.9, 7.5), a = cP(V, d, -0.6, 7.3), k = p[2];
      R(t[0] - 0.08 * k, t[1], Math.max(1, 0.16 * k), p[1] - t[1], '#4a5058'); R(a[0], t[1], t[0] - a[0], Math.max(1, 0.07 * k), '#4a5058'); R(a[0] - 0.3 * k, a[1], 0.6 * k, Math.max(1, 0.12 * k), '#ddd');
      if (NIGHT > 0.2) cE(V, () => { R(a[0] - 0.3 * k, a[1], 0.6 * k, Math.max(1, 0.12 * k), '#fff3c0'); R(a[0] - 0.7 * k, a[1], 1.4 * k, 0.9 * k, 'rgba(255,230,150,0.12)'); });
    });
  });
  // sygnalizatory (tylko przód)
  if (!V.back) for (const sg of w.signals) {
    const d = dOf(sg.x); if (d < V.dmin || d > 200) continue;
    add(d, () => {
      const st = sigState(sg), lat = tram ? 1.7 : 1.9, p = cP(V, d, lat, 0), t = cP(V, d, lat, 3.7), k = p[2], bw = Math.max(2, 0.42 * k), bh = Math.max(5, 1.2 * k);
      R(p[0] - 0.06 * k, t[1], Math.max(1, 0.12 * k), p[1] - t[1], '#3a3f46');
      const bx = t[0] - bw / 2, by = t[1] - bh * 0.3; R(bx - 1, by - 1, bw + 2, bh + 2, '#0d0f12'); R(bx, by, bw, bh, '#1e2228');
      const lr = Math.max(0.6, bw * 0.32), on = { R: 0, Y: 1, G: 2 }[st];
      ['#ff2a2a', '#ffb000', '#2aff6a'].forEach((c, i) => { const ly = by + bh * (0.18 + i * 0.32); cLamp(bx + bw / 2, ly, lr, c, false); if (i === on) cE(V, () => { cLamp(bx + bw / 2, ly, lr, c, true); ctx.fillStyle = c.replace('#', '#') + '40'; ctx.beginPath(); ctx.arc(bx + bw / 2, ly, lr * 2.6, 0, 7); ctx.fill(); }); });
    });
  }
  // przystanki: wiata, znak, pasażerowie
  for (const s of w.stops) {
    const ds = dOf(s.x); if (!near(ds - VV.len - 8, ds + 8)) continue;
    add(ds - 9, () => {
      const a = ds - 13, b = ds - 4.3;
      cWall(V, a, b, 4.3, 0.25, 2.6, 'rgba(170,220,245,0.35)'); cGround(V, a, b, 3.0, 4.4, '#2f4a3a', 2.6);
      for (const e of [a, b]) { if (e < V.dmin || e > V.dmax) continue; const p = cP(V, e, 3.1, 0.25), t = cP(V, e, 3.1, 2.6); R(p[0], t[1], Math.max(1, 0.1 * p[2]), p[1] - t[1], '#2f4a3a'); }
      const m = cP(V, a + 1, 4.25, 2.3); if (m[2] > 3) { R(m[0], m[1], 1.6 * m[2], 0.5 * m[2], '#1d4f91'); }
    }, ds - 13, ds - 4.3);
    add(ds, () => {
      const p = cP(V, ds, 1.75, 0.25), t = cP(V, ds, 1.75, 2.9), k = p[2];
      R(p[0] - 0.05 * k, t[1], Math.max(1, 0.1 * k), p[1] - t[1], '#3a3a3a');
      const sz = Math.max(3, 0.55 * k); R(t[0] - sz / 2 - 1, t[1] - 1, sz + 2, sz + 2, '#2a2a2a'); R(t[0] - sz / 2, t[1], sz, sz, '#f2c318');
      if (sz >= 8) ptext(tram ? 'T' : 'A', t[0], t[1] + sz / 2 - 3, '#1a1a1a', 6, 'center');
      if (!V.back && ds < 70 && ds > 2) { const nw = ptext(s.name, -200, -200, '#fff', 6); R(t[0] - nw / 2 - 2, t[1] - 10, nw + 4, 8, '#1d4f91'); ptext(s.name, t[0], t[1] - 9, '#fff', 6, 'center'); }
    });
    for (const p of s.people) if (p.st !== 'gone') { const d = dOf(p.x); add(d, () => cPerson(V, d, cabPLat(p.y), p, p.st === 'board')); }
  }
  for (const p of w.walkers) { const d = dOf(p.x); add(d, () => cPerson(V, d, Math.max(2.4, cabPLat(p.y) + 1), p, true)); }
  for (const c of w.crossings) { const p = c.ped; if (!p || p.st === 'gone') continue; const d = dOf(p.x); add(d, () => cPerson(V, d, cabLat(p.y) - (tram ? 0 : 0), p, p.st === 'walk')); }
  // zwrotnice: odgałęzienie toru w prawo
  if (tram) for (const s of w.switches) { const d = dOf(s.x); if (!near(d, d + 30)) continue;
    for (let i = 0; i < 12; i++) { const a = d + i * 2, l = (i / 12) * (i / 12) * 4.5; for (const e of [-0.72, 0.72]) cGround(V, a, a + 2, e + l - 0.04, e + l + 0.06, '#c4c6cc', 0.005); }
    add(d, () => { const p = cP(V, d, 1.5, 0), t = cP(V, d, 1.5, 1.2), k = p[2]; R(p[0], t[1], Math.max(1, 0.08 * k), p[1] - t[1], '#333'); R(t[0] - 0.25 * k, t[1] - 0.4 * k, 0.5 * k, 0.4 * k, s.ok ? '#f4f4f4' : '#202020'); });
  }
  // roboty drogowe: bariera i znak
  for (const k of w.works) { const a = dOf(k.x0), b = dOf(k.x1); if (!near(a, b)) continue;
    for (let d = a; d < b; d += 3) { const dd = d; add(dd, () => { const p = cP(V, dd, -1.45, 0), t = cP(V, dd, -1.45, 1.0), s = p[2]; R(p[0] - 0.08 * s, t[1], Math.max(1, 0.16 * s), p[1] - t[1], '#ff7a00'); R(p[0] - 0.08 * s, t[1] + (p[1] - t[1]) * 0.3, Math.max(1, 0.16 * s), Math.max(1, (p[1] - t[1]) * 0.15), '#fff'); }); }
    add(a, () => { cWall(V, a, b, -1.45, 0.75, 1.0, '#d03030'); if (a < V.dmin || a > V.dmax) return; const t = cP(V, a, 1.6, 2.2), s = t[2], z = Math.max(3, 0.8 * s); R(t[0] - z / 2, t[1], z, z, '#f2c318'); if (z > 7) ptext('!', t[0], t[1] + z / 2 - 3, '#000', 6, 'center'); if (NIGHT > 0.2 && (G.clock * 2 | 0) % 2) cE(V, () => R(t[0] - z / 4, t[1] - z / 3, z / 2, z / 4, '#ffb000')); }, a, b);
  }
  // ruch poprzeczny na skrzyżowaniach
  for (const j of allJ()) { const d = dOf(j.x); if (!near(d - 2, d + 2)) continue;
    for (const c of j.cars) { const Lm = c.len / PX, lc = cabLat(c.y), kind = c.type === 'truck' ? 'truck' : c.type === 'van' ? 'van' : 'car';
      add(d - 1, () => {
        const hh = kind === 'truck' ? 3.2 : kind === 'van' ? 2.1 : 1.45, l0 = lc - Lm / 2, l1 = lc + Lm / 2;
        const r = cBox(V, d - 0.95, d + 0.95, l0, l1, 0.3, hh, c.col); if (!r) return; const [x, y, ww, h, k] = r;
        R(x + ww * 0.15, y + h * 0.08, ww * 0.7, h * 0.35, '#2a3a4c'); R(x + ww * 0.12, y + h, 0.6 * k, 0.3 * k, '#151515'); R(x + ww * 0.88 - 0.6 * k, y + h, 0.6 * k, 0.3 * k, '#151515');
        if (NIGHT > 0.15) cE(V, () => { const fx = c.dir > 0 ? x + ww - 2 : x; R(fx, y + h * 0.6, 2, Math.max(1, h * 0.12), '#fffbe0'); });
      });
    }
  }
  // pojazdy na naszych pasach, z naprzeciwka i na jezdni dalszej
  for (const c of w.cars) { const lat = -3.1 * (c.cy !== undefined ? c.cy : c.lane), d0 = dOf(c.x); add(V.back ? d0 + c.len : d0, () => cVeh(V, { d0, d1: d0 + c.len, lat, kind: c.type || 'car', col: c.col, heading: 1, brake: c.brk > 0 || c.v < 0.5 }), d0, d0 + c.len); }
  for (const b of w.blockers) if (b.off < 30) { const d0 = dOf(b.x - 2.2 + b.off * 2 / PX); add(d0, () => cVeh(V, { d0, d1: d0 + 4.4, lat: cabLat(178 - b.off * 1.5), kind: 'car', col: b.col, heading: 1, brake: false }), d0, d0 + 4.4); }
  for (const o of G.oppo) {
    const M = MODELS[o.m], isT = tram, len = isT || o.type === 'bus' ? (M ? M.len : 12) : tfLen(o), d0 = dOf(o.x);
    const lat = isT ? cabLat(155) : cabLat(o.ly || 133);
    add(V.back ? d0 + len : d0, () => cVeh(V, { d0, d1: d0 + len, lat, kind: isT ? 'tram' : o.type === 'bus' ? 'bus' : 'car', col: M && (isT || o.type === 'bus') ? M.body : o.col, stripe: M && M.stripe, heading: o.dir > 0 ? 1 : -1, line: o.line }), d0, d0 + len);
  }
  for (const c of G.far) { const len = tfLen(c), d0 = dOf(c.x); add(V.back ? d0 + len : d0, () => cVeh(V, { d0, d1: d0 + len, lat: cabLat(c.ly || 133), kind: c.type && c.type !== 'car' ? c.type : 'car', col: c.col, heading: c.v < 0 ? -1 : 1, brake: !!c.brk, ind: c.tj ? 1 : 0 }), d0, d0 + len); }
  // zdarzenia: wypadek, korek, drzewo na torach
  for (const o of G.evFx || []) {
    if (o.x === undefined) continue; const d = dOf(o.x);
    if (o.type === 'crash') { add(d, () => { cVeh(V, { d0: d, d1: d + 4.4, lat: -3.1, kind: 'car', col: '#c0392b', heading: 1 }); cVeh(V, { d0: d + 4, d1: d + 8.4, lat: -2.6, kind: 'car', col: '#e8e8e8', heading: -1 }); }, d, d + 8.4); }
    else if (o.type === 'jam') for (let i = 0; i < 6; i++) { const a = d + i * 19 / PX; add(a, () => cVeh(V, { d0: a, d1: a + 4.4, lat: tram ? cabLat(133) : -3.1, kind: 'car', col: ['#2e86c1', '#7d3c98', '#d4ac0d', '#566573', '#c0392b', '#17a589'][i], heading: 1, brake: true }), a, a + 4.4); }
    else if (o.type === 'tree' && !(o.res > 9)) add(d, () => { cBox(V, d, d + 0.8, -1.6, 3.4, 0, 0.7, '#5a3a22'); if (!(o.res > 6)) { const t = cP(V, d + 0.4, -0.6, 1.4), k = t[2]; ctx.fillStyle = SEASON === 'autumn' ? '#c8782a' : SEASON === 'winter' ? '#6a5040' : '#3e7a2a'; ctx.beginPath(); ctx.arc(t[0], t[1], 1.5 * k, 0, 7); ctx.fill(); } });
  }
  O.sort((a, b) => b[0] - a[0]);
  for (const [, fn] of O) fn();
  // sieć trakcyjna nad torami
  if (tram) for (const l of [0, -3.2]) { const a = cP(V, cClamp(V, V.back ? 0 : 0), l, 5.6), b = cP(V, V.back ? V.dmin : Math.min(V.dmax, 250), l, 5.6); ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
}

// ===== lusterko boczne =====
function cabMirror(x, y, mw, mh, side) {
  const v = G.veh, VV = VEH[G.mode], tram = G.mode === 'tram', vl = tram ? 0 : -3.1 * v.ly, hw = tram ? 1.2 : 1.27;
  R(x - 2, y - 2, mw + 4, mh + 4, '#15181c'); R(x - 1, y - 1, mw + 2, mh + 2, '#3a4048');
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, mw, mh); ctx.clip();
  const V = { back: true, cx: x + mw * (side > 0 ? 0.66 : 0.34), hy: y + mh * 0.42, K: mw * 0.55, cl: vl + side * (hw + 0.45), ch: 2.1, D0: 0.1, dmin: -160, dmax: -0.35, clip: [x, y, mw, mh] };
  const g = ctx.createLinearGradient(0, y, 0, V.hy); g.addColorStop(0, mix('#6fb2e6', '#0b1430', NIGHT)); g.addColorStop(1, mix('#d8eef8', '#1b2848', NIGHT)); ctx.fillStyle = g; ctx.fillRect(x, y, mw, V.hy - y + 1);
  R(x, V.hy, mw, y + mh - V.hy, CAB_SEASON_G[SEASON] || '#86ad48');
  cabScene(V);
  // nasza burta z drzwiami (drzwi tylko po prawej stronie)
  const L = vl + side * hw, d1 = -0.4, d0 = -VV.len;
  cWall(V, d0, d1, L, 0.3, 3.1, VV.body || '#f2f2f2');
  cWall(V, d0, d1, L, 1.45, 2.6, '#2c3e50');
  if (VV.stripe) cWall(V, d0, d1, L, 1.2, 1.38, VV.stripe);
  cWall(V, d0, d1, L, 0.3, 0.55, VV.skirt || '#8a8a8a');
  if (side > 0) for (const f of VV.doors) {
    const a = -VV.len + f * VV.len, b = a + 1.3, op = v.doors;
    cWall(V, a, b, L + 0.01, 0.35, 2.75, '#9aa4ae');
    if (op > 0.02) cWall(V, a + 0.05, a + 0.05 + 1.2 * op, L + 0.02, 0.35, 2.7, '#1a1d22');
    else cWall(V, a + 0.63, a + 0.67, L + 0.02, 0.35, 2.75, '#555');
  }
  if (side > 0 && v.ramp > 0) { const a = -VV.len + VV.doors[RAMP_DOOR] * VV.len; cGround(V, a, a + 1.3, L, L + 0.9 * v.ramp, '#8f8f8f', 0.3); }
  if (v.ind === side && (G.clock * 3 | 0) % 2) cE(V, () => cWall(V, -1.2, -0.6, L + 0.02, 0.6, 0.9, '#ffb000'));
  ctx.restore();
  R(x, y, mw, 1, 'rgba(255,255,255,0.25)');
}

// ===== pulpit =====
function cabButtons() {
  const tram = G.mode === 'tram';
  return [
    [['indL', '<KIER', 'Q'], ['doors', 'DRZWI', 'E'], ['ramp', 'RAMPA', 'R'], tram ? ['sw', 'ZWROTN', 'Z'] : ['kneel', 'PRZYKL', 'C'],
     tram ? ['sand', 'PIASEK', 'F'] : ['ln:1', 'PAS L', 'GÓRA'], tram ? ['bell', 'DZWON', 'D'] : ['ln:-1', 'PAS P', 'DÓŁ'], tram ? ['ann', 'OGŁOSZ', 'O'] : ['bell', 'KLAKS', 'D'], ['indR', 'KIER>', 'A']],
    [['conf', 'POTW.', 'V'], ['fk:rtt', 'RTT', 'F1'], ['fk:prtt', 'PRTT', 'F2'], ['fk:kas', 'KASUJ', 'F3'], ['fk:ca', 'ALARM', 'F4'], tram ? ['cab', 'WIDOK', 'L'] : ['ann', 'OGŁOSZ', 'O'], ['play', 'PAUZA', 'ESC'], ['mute', 'DŹWIĘK', 'M']]
  ];
}
function cabBtnOn(a) {
  const v = G.veh, bl = (G.clock * 3 | 0) % 2;
  switch (a) {
    case 'indL': return v.ind === 1 && bl; case 'indR': return v.ind === -1 && bl;
    case 'doors': return v.doors > 0.01; case 'ramp': return v.ramp > 0.01; case 'kneel': return v.kneel > 0.01; case 'sand': return v.sand > 0;
    case 'fk:kas': return typeof ctrlLocked === 'function' && ctrlLocked(); case 'play': return G.paused; case 'mute': return AU.muted;
    case 'conf': return !!(G.evTask && G.evTask.kind === 'ack') && bl; case 'ann': return typeof UI !== 'undefined' && UI.state === 'ann'; case 'cab': return CAB.on;
  }
  return false;
}
function cabDash() {
  const v = G.veh, VV = VEH[G.mode], y0 = CAB.dy, tram = G.mode === 'tram';
  // obudowa pulpitu
  ctx.fillStyle = '#1c2026'; ctx.beginPath(); ctx.moveTo(0, y0 + 2); ctx.quadraticCurveTo(W / 2, y0 - 7, W, y0 + 2); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
  ctx.strokeStyle = '#3c444e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y0 + 2.5); ctx.quadraticCurveTo(W / 2, y0 - 6.5, W, y0 + 2.5); ctx.stroke();
  R(0, y0 + 3, W, H - y0, 'rgba(0,0,0,0.0)');
  // przyciski
  CAB.btns.length = 0;
  const rows = cabButtons(), gx0 = 5, gx1 = Math.round(Math.min(W * 0.58, CAB.cornerX - 150)), bw = Math.max(18, (gx1 - gx0) / 8 - 2), bh = Math.min(19, Math.floor((CAB.bot - y0 - 10) / 2.6));
  rows.forEach((row, ri) => row.forEach(([a, lab, key], i) => {
    const x = gx0 + i * (bw + 2), y = y0 + 4 + ri * (bh + 3), on = cabBtnOn(a), demo = typeof DEMO !== 'undefined' && DEMO.keyT > 0 && ((DEMO.btn && DEMO.btn === a) || (!DEMO.btn && DEMO.key === key));
    R(x, y + 1, bw, bh, '#0b0d10'); R(x, y, bw, bh, demo ? '#6a4a10' : '#2d343d'); R(x, y, bw, 1, demo ? '#ffcf60' : '#4a5560'); R(x, y, 1, bh, '#3c4550');
    if (a === 'fk:ca') R(x + 1, y + 1, bw - 2, 2, '#9a2020'); if (a === 'fk:prtt') R(x + 1, y + 1, bw - 2, 2, '#c05a10');
    R(x + bw - 5, y + 2, 3, 2, on ? (a === 'doors' || a === 'play' ? '#ff4040' : a.startsWith('ind') ? '#3aff6a' : '#ffb000') : '#3a3a3a');
    ptext(lab, x + bw / 2, y + 4, demo ? '#fff' : '#e6edf3', 5, 'center');
    if (bh >= 15) ptext(key, x + bw / 2, y + bh - 7, demo ? '#ffe7a0' : '#7d8894', 5, 'center');
    CAB.btns.push({ x, y, w: bw, h: bh, a });
  }));
  // pasek informacji
  const iy = y0 + 4 + 2 * (bh + 3) + 1;
  if (iy + 7 < CAB.bot) {
    const t = G.trip, inf = (t ? (t.training ? 'TRENING' : 'LINIA ' + t.line + (t.head ? ' > ' + t.head : '')) : 'POSTÓJ') + '   ' + fmtT(G.simTime) + '   PAS. ' + (G.load | 0);
    R(gx0, iy, gx1 - gx0, 8, '#0b0f14'); ptext(inf.toUpperCase().slice(0, Math.max(8, (gx1 - gx0) / 4 | 0)), gx0 + 3, iy + 1, '#8cec60', 5);
  }
  // prędkościomierz
  const rx0 = gx1 + 6, right = Math.min(W - 3, CAB.cornerX - 3), sr = Math.max(12, Math.min(26, (CAB.bot - y0 - 8) / 2, (right - rx0) / 4.2)), scx = rx0 + sr + 2, scy = y0 + 4 + sr;
  const kmh = v.v * 3.6, vmax = 80, ang = k => Math.PI * 0.8 + (k / vmax) * Math.PI * 1.4;
  ctx.fillStyle = '#0b0d10'; ctx.beginPath(); ctx.arc(scx, scy, sr + 1.5, 0, 7); ctx.fill();
  ctx.fillStyle = NIGHT > 0.3 ? '#16202a' : '#e8e6dc'; ctx.beginPath(); ctx.arc(scx, scy, sr, 0, 7); ctx.fill();
  const tc = NIGHT > 0.3 ? '#9fd0ff' : '#1a1a1a';
  ctx.strokeStyle = '#d02020'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(scx, scy, sr - 2, ang(50), ang(vmax)); ctx.stroke();
  for (let k = 0; k <= vmax; k += 10) { const a = ang(k), c = Math.cos(a), s = Math.sin(a); ctx.strokeStyle = tc; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(scx + c * (sr - 1), scy + s * (sr - 1)); ctx.lineTo(scx + c * (sr - (k % 20 ? 3 : 5)), scy + s * (sr - (k % 20 ? 3 : 5))); ctx.stroke(); if (sr >= 20 && k % 20 === 0) ptext(String(k), scx + c * (sr - 9), scy + s * (sr - 9) - 2, tc, 5, 'center'); }
  const na = ang(Math.min(vmax, kmh)); ctx.strokeStyle = '#ff5a1a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(scx, scy); ctx.lineTo(scx + Math.cos(na) * (sr - 3), scy + Math.sin(na) * (sr - 3)); ctx.stroke();
  R(scx - 1.5, scy - 1.5, 3, 3, '#333');
  ptext(String(Math.round(kmh)), scx, scy + sr * 0.35, kmh > 50.5 ? '#d02020' : tc, sr >= 20 ? 8 : 6, 'center');
  ptext('KM/H', scx, scy + sr * 0.35 + (sr >= 20 ? 9 : 6), tc, 5, 'center');
  // kierunkowskazy przy zegarze
  const bl = (G.clock * 3 | 0) % 2;
  for (const s of [1, -1]) { const ax = scx - s * (sr + 1), ay = y0 + 3, on = v.ind === s && bl; ctx.fillStyle = on ? '#3aff6a' : '#24382a'; ctx.beginPath(); ctx.moveTo(ax - s * 4, ay + 3); ctx.lineTo(ax, ay); ctx.lineTo(ax, ay + 6); ctx.fill(); }
  // nastawnik jazdy / hamulca
  const lx = scx + sr + 8, lt = y0 + 5, lh = Math.max(20, Math.min(46, CAB.bot - lt - 4));
  const target = v.emHeld || G.keys.space ? -1.35 : v.thr ? 1 : (G.keys.down || G.mouse < 0 || (v.v > 0.3 && v.acc < -0.5)) ? -1 : 0;
  CAB.lev += (target - CAB.lev) * 0.3;
  R(lx, lt, 6, lh, '#0b0d10'); R(lx + 2, lt + 2, 2, lh - 4, '#3a3f46');
  R(lx + 7, lt + 1, 2, lh * 0.4, '#2a8a3a'); R(lx + 7, lt + lh * 0.55, 2, lh * 0.33, '#b05a10'); R(lx + 7, lt + lh * 0.88, 2, lh * 0.12 - 1, '#c02020');
  const ky = lt + lh * 0.48 - CAB.lev * lh * 0.36; R(lx - 2, ky - 2, 10, 5, '#c8ccd2'); R(lx - 2, ky - 2, 10, 1, '#fff'); R(lx - 1, ky + 2, 8, 1, '#7a7f86');
  ptext('J', lx + 11, lt, '#7d8894', 5); ptext('H', lx + 11, lt + lh - 6, '#7d8894', 5);
  // kontrolki
  const lamps = [['DRZWI', v.doors > 0.01, '#ff4040'], ['RAMPA', v.ramp > 0.01, '#3a8aff'], tram ? ['PIASEK', v.sand > 0, '#ffb000'] : ['PRZYKL', v.kneel > 0.01, '#ffb000'],
    ['HAM.AW', !!(v.emHeld || G.keys.space), '#ff2020'], ['KASOW', typeof ctrlLocked === 'function' && ctrlLocked(), '#ffd000'], ['ŚWIATŁA', NIGHT > 0.15 || OV > 0.4, '#3aff6a']];
  const kx = lx + 20, kw = Math.max(22, Math.min(32, (right - kx) / 2 - 2));
  if (kx + kw <= right) lamps.forEach(([n, on, c], i) => {
    const col = i % 2, row = i >> 1, x = kx + col * (kw + 2), y = y0 + 4 + row * 10; if (x + kw > right) return;
    R(x, y, kw, 8, on ? c : '#22272e'); R(x, y, kw, 1, on ? tint(c, 0.4) : '#333a42');
    ptext(n, x + kw / 2, y + 1, on ? '#111' : '#5d6670', 5, 'center');
  });
}

// ===== główna funkcja rysująca =====
function drawCab() {
  const v = G.veh, tram = G.mode === 'tram';
  // układ: nad szybą listwa LED, pod pulpitem dolny pasek LED; prawy dolny róg zajmują przyciski CSS
  const sc = H / innerHeight, lt = document.getElementById('ledtop'), lb = document.getElementById('ledbot');
  CAB.top = Math.ceil((lt ? lt.offsetHeight : 34) * sc); CAB.bot = H - Math.ceil((lb ? lb.offsetHeight : 30) * sc);
  CAB.cornerX = 1e9;
  for (const id of ['fsbtn', 'mutebtn', 'panelbtn', 'cabbtn']) { const e = document.getElementById(id); if (e && e.offsetParent) CAB.cornerX = Math.min(CAB.cornerX, e.getBoundingClientRect().left * W / innerWidth); }
  if (CAB.cornerX > W) CAB.cornerX = W;
  const DH = Math.round(Math.max(52, Math.min(66, H * 0.28)));
  CAB.dy = CAB.bot - DH;
  const DY = CAB.dy, hy = Math.round(CAB.top + (DY - CAB.top) * 0.4), ch = tram ? 2.35 : 2.05, D0 = 1.6;
  const V = { back: false, cx: W / 2, hy, K: (DY - hy) * (6 + D0) / ch, cl: tram ? 0 : -3.1 * v.ly - 0.55, ch, D0, dmin: 0.3 - D0, dmax: 320, clip: [0, 0, W, DY] };
  // niebo (bez paralaksy – patrzymy wzdłuż ulicy)
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, DY); ctx.clip();
  R(0, 0, W, hy, mix(mix('#4f9ee0', '#08122b', NIGHT), '#8e99a6', OV * 0.85));
  const cx0 = camX, n0 = EMIT.length; camX = 0; ctx.save(); ctx.translate(0, hy - 100); drawSky(); ctx.restore(); camX = cx0;
  for (let i = n0; i < EMIT.length; i++) { const f = EMIT[i]; EMIT[i] = () => { ctx.save(); ctx.translate(0, hy - 100); f(); ctx.restore(); }; }
  R(0, hy, W, DY - hy, CAB_SEASON_G[SEASON] || '#86ad48');
  cabScene(V);
  // mgła
  if (WX.kind === 'fog') { const g = ctx.createLinearGradient(0, hy - 40, 0, DY); g.addColorStop(0, `rgba(205,210,215,${0.75 * WX.k})`); g.addColorStop(0.5, `rgba(205,210,215,${0.6 * WX.k})`); g.addColorStop(1, `rgba(205,210,215,${0.25 * WX.k})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, DY); }
  ctx.restore();
  // lusterka
  const mw = Math.round(Math.max(46, Math.min(78, W * 0.15))), mh = Math.round(mw * 0.62), my = DY - mh - 8;
  cabMirror(4, my, mw, mh, -1); cabMirror(W - mw - 4, my, mw, mh, 1);
  // noc i światła
  if (OV > 0) { ctx.fillStyle = `rgba(40,50,64,${0.22 * OV * (1 - NIGHT * 0.5)})`; ctx.fillRect(0, 0, W, DY); }
  if (NIGHT > 0) { ctx.fillStyle = `rgba(8,14,40,${0.55 * NIGHT})`; ctx.fillRect(0, 0, W, DY); }
  if (NIGHT > 0.15 || OV > 0.4) E(() => { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, DY); ctx.clip(); const a = cP(V, 1, V.cl - 1.3 + 0.55 * !tram, 0), b = cP(V, 1, V.cl + 1.3 + 0.55 * !tram, 0), c = cP(V, 45, V.cl + 5, 0), d = cP(V, 45, V.cl - 5, 0); cPoly([a, b, c, d], `rgba(255,240,200,${0.16 * Math.max(NIGHT, OV * 0.5)})`); ctx.restore(); });
  for (const f of EMIT) f();
  EMIT.length = 0;
  // deszcz / śnieg na szybie i wycieraczka
  const wet = WX.kind === 'rain' || WX.kind === 'storm', snow = WX.kind === 'snow';
  if (wet || snow) {
    const n = Math.round((wet ? 70 : 45) * WX.k), tq = Math.floor(G.clock * (wet ? 6 : 3));
    for (let i = 0; i < n; i++) { const x = h1(i * 13 + tq * 7) * W, y = CAB.top + h1(i * 29 + tq * 3) * (DY - CAB.top); if (wet) R(x, y, 1, 2 + h1(i) * 3, 'rgba(210,228,245,0.55)'); else R(x, y, 2, 2, 'rgba(255,255,255,0.8)'); }
    if (WX.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(0.6, WX.flash)})`; ctx.fillRect(0, 0, W, DY); }
    const a = Math.PI * (0.08 + 0.84 * (0.5 - 0.5 * Math.cos(G.clock * 2.4))), px = W * 0.32, py = DY + 2, len = Math.min(DY - CAB.top - 6, W * 0.3);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - Math.cos(a) * len, py - Math.sin(a) * len); ctx.stroke();
  }
  // rama szyby: słupki A i podsufitka
  R(0, 0, W, CAB.top + 3, '#16191d');
  cPoly([[0, CAB.top + 3], [16, CAB.top + 3], [7, DY], [0, DY]], '#16191d'); cPoly([[W, CAB.top + 3], [W - 16, CAB.top + 3], [W - 7, DY], [W, DY]], '#16191d');
  // osłona przeciwsłoneczna
  R(W * 0.18, CAB.top + 3, W * 0.2, 5, '#262b31'); R(W * 0.18, CAB.top + 7, W * 0.2, 1, '#0d0f12');
  // pływające napisy (punkty)
  G.floats.forEach((f, i) => ptext(f.txt, W / 2, hy - 18 - i * 10 - (2.6 - f.t) * 6, f.col, 7, 'center'));
  cabDash();
}
// kliknięcie / dotknięcie pulpitu; zwraca true, jeśli zdarzenie należało do pulpitu
function cabHit(e) {
  if (!CAB.on || !G.veh || !G.world || (G.td && G.td.a >= 1)) return false;
  const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
  if (y < CAB.dy - 4) return false;
  const b = CAB.btns.find(b => x >= b.x && x <= b.x + b.w && y >= b.y - 1 && y <= b.y + b.h + 1);
  if (b) {
    if (G.demo && G.running && !G.ended && !['cab', 'mute', 'play'].includes(b.a)) return true;
    if (b.a === 'conf') evConfirm(); else if (b.a === 'cab') cabToggle(); else UI.act(b.a);
    if (typeof AU !== 'undefined' && AU.click) AU.click();
  }
  return true;
}
