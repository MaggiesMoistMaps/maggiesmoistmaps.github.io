// The map itself: tiles, zooming, everything drawn on it, and what is near a spot.
// Positions are game tiles from the top left corner. k = screen pixels per game tile.
const WM = {servers: {}, on: {}, draws: [], hits: []};
// cell = width of a square of the in-game map, in tiles
const SERVER_NAMES = {xanadu: {name: 'Xanadu', size: 8192, cell: 408}, independence: {name: 'Independence', size: 4096, cell: 213.8}, deliverance: {name: 'Deliverance', size: 2048, cell: 102}, exodus: {name: 'Exodus', size: 2048, cell: 102}, celebration: {name: 'Celebration', size: 2048, cell: 102}, pristine: {name: 'Pristine', size: 2048, cell: 102}, release: {name: 'Release', size: 2048, cell: 102}};
const FONT = 'Bahnschrift,"DIN Alternate","Roboto Condensed","Segoe UI",system-ui,sans-serif';
const $ = s => document.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e[k] = v;
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v;
    else if (v !== undefined) e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(c => c !== null && c !== undefined && c !== false));
  return e;
};

const add = (e, ...kids) => e.append(...kids.flat().filter(c => c !== null && c !== undefined && c !== false));

// colours of everything drawn over each background. sea = the area around the map
const STYLES = {
  night: {name: 'Night', sea: '#0c1526', ink: '#e8eefb', halo: '#0c1526', soft: '#8ea2c8', heat: '#ffd27a', mark: '#ff6b5e'},
  ink: {name: 'Ink', sea: '#c3cbce', ink: '#1c1c1a', halo: '#f6f5f1', soft: '#5d6160', heat: '#e2571c', mark: '#c8102e'},
  atlas: {name: 'Atlas', sea: '#79b2ba', ink: '#1d2b2a', halo: '#f7f3e3', soft: '#2f5158', heat: '#7a2d8f', mark: '#14213d'},
  real: {name: 'Real map', sea: '#3f4875', ink: '#ffffff', halo: '#10162b', soft: '#c6cdea', heat: '#ffd24a', mark: '#ff5a4d'},
  lines: {name: 'Real + lines', sea: '#3f4875', ink: '#ffffff', halo: '#10162b', soft: '#c6cdea', heat: '#ffd24a', mark: '#ff5a4d'},
};
const canvas = $('#map'); let g = canvas.getContext('2d');
let W = 0, H = 0, dpr = 1, S = null, look = 'night', cx = 0, cy = 0, k = 1, dirty = false, selected = null;
const sx = x => (x - cx) * k + W / 2, sy = y => (y - cy) * k + H / 2, wx = X => (X - W / 2) / k + cx, wy = Y => (Y - H / 2) / k + cy;
const redraw = same => { if (same !== true && WM.land) WM.land.stale = true; if (!dirty) { dirty = true; requestAnimationFrame(draw); } };
const small = () => innerWidth <= 700;

// ---------- saving in the browser ----------
const store = {
  ok: true,
  get(name, other) { try { const v = localStorage.getItem('wurmmaps.' + name); return v === null ? other : JSON.parse(v); } catch (e) { return other; } },
  set(name, v) { try { localStorage.setItem('wurmmaps.' + name, JSON.stringify(v)); this.ok = true; } catch (e) { this.ok = false; } return this.ok; },
};

// ---------- squares ----------
// chance grid: the spawn zone, 25-75% of the map, in 10 x 10 squares A1-J10, each in 3 x 3 small ones X1-Z3
const zone = () => ({lo: S.size / 4, cell: S.size / 20});
const square = (x, y) => { const z = zone(), i = Math.floor((x - z.lo) / z.cell), j = Math.floor((y - z.lo) / z.cell); return i >= 0 && j >= 0 && i < 10 && j < 10 ? {i, j, name: String.fromCharCode(65 + i) + (j + 1)} : null; };
const smallSquare = (x, y) => { const z = zone(), q = square(x, y); if (!q) return null; const a = Math.min(29, Math.floor((x - z.lo) / z.cell * 3)), b = Math.min(29, Math.floor((y - z.lo) / z.cell * 3)); return {a, b, name: q.name + '-' + 'XYZ'[a % 3] + (b % 3 + 1)}; };
// the grid of the in-game map: letters go down, numbers go right
const gameSquare = (x, y) => { const [a, b, c] = S.grid, r = Math.floor((y - b) / c) + 2; return r < 0 || r > 25 ? '' : String.fromCharCode(65 + r) + (Math.floor((x - a) / c) + 8); };
const gameSpot = name => { const m = /^\s*([a-z])\s*-?\s*(\d{1,2})\s*$/i.exec(name); if (!m) return null; const [a, b, c] = S.grid; return {x: a + (m[2] - 8) * c, y: b + (m[1].toUpperCase().charCodeAt(0) - 67) * c, w: c}; };
const chance = (list, q, s) => { if (s) return list[s.b * 30 + s.a]; let v = 0; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) v += list[(q.j * 3 + b) * 30 + q.i * 3 + a]; return v; };
const any = v => 1 - (1 - v) ** S.living;
const pct = v => { v *= 100; return v < .05 ? (v > 0 ? 'under 0.1%' : '0%') : v < 10 ? v.toFixed(1) + '%' : Math.round(v) + '%'; };
const away = (x, y, X, Y) => { const d = Math.hypot(X - x, Y - y); return d < 1 ? 'here' : Math.round(d) + ' tiles ' + ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][(Math.round(Math.atan2(Y - y, X - x) / Math.PI * 4) + 8) % 8]; };
const nearest = (list, x, y, px, py) => { let b = null, d = 1e9; for (const o of list) { const e = Math.hypot(o[px] - x, o[py] - y); if (e < d) { d = e; b = o; } } return b; };
const inside = (shape, x, y) => { let c = false; for (const l of shape) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > y) !== (l[j][1] > y) && x < (l[j][0] - l[i][0]) * (y - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };

// ---------- tiles ----------
const cache = new Map();
function tile(layer, z, x, y, want) {
  const id = `tiles/${S.id}/${layer}/${z}/${x}_${y}.webp`;
  let t = cache.get(id);
  if (t) { cache.delete(id); cache.set(id, t); return t.ready ? t : null; }
  if (!want) return null;
  t = new Image(); t.decoding = 'async';
  t.onload = () => { t.ready = true; redraw(); };
  t.onerror = () => { t.failed = true; };
  t.src = id; cache.set(id, t);
  return null;
}
function drawTiles(layer) {
  const real = layer === 'real' || layer === 'lines', top = real ? S.levels : S.sharp;
  const goal = Math.max(0, Math.min(top, Math.ceil(Math.log2(k * dpr * S.size / 512) - .35)));
  g.setTransform(1, 0, 0, 1, 0, 0);
  const waiting = [];
  const span = z => { const w = S.size / 2 ** z, n = 2 ** z - 1, c = v => Math.max(0, Math.min(n, v)); return [w, c(Math.floor(wx(0) / w)), c(Math.floor(wx(W) / w)), c(Math.floor(wy(0) / w)), c(Math.floor(wy(H) / w))]; };
  let full = true;
  { const [, a, b, c, d] = span(goal); for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) if (!tile(layer, goal, x, y, true)) full = false; }
  tile(layer, 0, 0, 0, true);
  for (let z = full ? goal : 0; z <= goal; z++) {
    const [w, a, b, c, d] = span(z);
    g.imageSmoothingEnabled = !(real && k * dpr * w / 512 > 1.5); g.imageSmoothingQuality = 'high';
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) {
      const t = tile(layer, z, x, y, false); if (!t) continue;
      const X = Math.round(sx(x * w) * dpr), Y = Math.round(sy(y * w) * dpr);
      g.drawImage(t, X, Y, Math.round(sx((x + 1) * w) * dpr) - X, Math.round(sy((y + 1) * w) * dpr) - Y);
    }
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const most = small() ? 140 : 320;
  if (cache.size > most) for (const id of cache.keys()) { if (cache.size <= most) break; cache.delete(id); }
}

// ---------- the coloured maps laid over it (height, remoteness; for uniques and rifts after unlocking) ----------
const covers = new Map();
// overlay = see-through, so the roads and hills below stay visible
function cover(kind) {
  kind = U.kind(kind);
  if (S.secret && S.secret.pictures[kind] && WM.see.locked) return U.cover(kind);
  const locked = !!(S.secret && S.secret.pictures[kind]), see = !locked && WM.see.extra, secret = locked && S.secret.pictures[kind], id = S.id + kind; let c = covers.get(id);
  if (!c) { c = new Image(); c.onload = () => { c.ready = true; redraw(); }; c.src = secret || `data/${S.id}-${kind}.webp`; if (covers.size > 8) covers.delete(covers.keys().next().value); covers.set(id, c); }
  if (!c.ready) return;
  const a = locked ? S.size / 4 : 0, w = locked ? S.size / 2 : S.size;
  if (locked) dimOutside(a, a, w, .5);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.globalAlpha = see ? .5 : .93; g.drawImage(c, sx(a), sy(a), w * k, w * k); g.globalAlpha = 1;
}
// Height lines stay readable on top of an overlay: the bare map is kept aside, everything but its dark lines is made white, and that is laid over.
// Far out the lines run together and would only darken everything, so there it fades away.
// On Night the lines are lighter than the ground, so there the map itself is added faintly.
let bare = null;
function keepBare() { if (!bare) bare = h('canvas'); if (bare.width !== canvas.width || bare.height !== canvas.height) { bare.width = canvas.width; bare.height = canvas.height; } const q = bare.getContext('2d'); q.globalCompositeOperation = 'copy'; q.drawImage(canvas, 0, 0); }
function linesOver() {
  const q = bare.getContext('2d'), fill = (how, c) => { q.globalCompositeOperation = how; q.fillStyle = c; q.fillRect(0, 0, bare.width, bare.height); };
  if (look !== 'night') { fill('saturation', '#808080'); fill('color-dodge', look === 'ink' || look === 'atlas' ? '#404040' : '#d0d0d0'); }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = look === 'night' ? 'screen' : 'multiply'; g.globalAlpha = (look === 'night' ? .35 : .9) * Math.max(0, Math.min(1, (k - .15) / .6)); g.drawImage(bare, 0, 0); g.restore();
}
function dimOutside(x, y, w, strength) { g.beginPath(); g.rect(0, 0, W, H); g.rect(sx(x), sy(y), w * k, w * k); g.fillStyle = STYLES[look].halo; g.globalAlpha = strength; g.fill('evenodd'); g.globalAlpha = 1; }

// deeds the player has marked
const OWN = {village: {name: 'Village', colour: '#2fc46b'}, alliance: {name: 'Alliance', colour: '#3ea0ff'}, friend: {name: 'Friend', colour: '#ff7ad9'}};
WM.own = d => (WM.marked[S.id] || {})[d[0]];
// colours that must stay readable on the light looks get darker there
const tone = c => look === 'ink' || look === 'atlas' ? '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * .66).toString(16).padStart(2, '0')).join('') : c;

// ---------- drawing ----------
const label = (t, x, y, size, colour, align = 'center', weight = 400, halo = STYLES[look].halo) => {
  if (WM.draping) return void WM.land.words.push([t, wx(x), wy(y), size, colour, align, weight, halo]);        // names stand upright in 3D, land.js writes them
  g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = halo; g.lineWidth = 3.5; g.globalAlpha = .85; g.strokeText(t, x, y); g.globalAlpha = 1; g.fillStyle = colour; g.fillText(t, x, y);
};
const spaced = (t, x, y, size, gap) => { // letters set apart, like on a poster
  g.font = `400 ${size}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const w = [...t].map(c => g.measureText(c).width + gap); let X = x - (w.reduce((a, b) => a + b, 0) - gap) / 2;
  [...t].forEach((c, i) => { g.fillText(c, X, y); X += w[i]; });
};
const SHEET = {side: .035, bottom: .17};
function poster() {
  const s = S.size, st = STYLES[look], m = s * SHEET.side;
  g.strokeStyle = st.ink; g.globalAlpha = .55; g.lineWidth = Math.max(1, s * k * .0012);
  g.strokeRect(sx(-m), sy(-m), (s + 2 * m) * k, (s + m + s * SHEET.bottom) * k);
  g.globalAlpha = 1; g.fillStyle = st.ink;
  const u = s * k;
  if (u > 200) {
    const n = S.name.toUpperCase(), size = Math.min(u * .075, u * .85 / n.length / .95);
    spaced(n, sx(s / 2), sy(s * 1.085), size, size * .34);
    g.globalAlpha = .75; spaced(`${s.toLocaleString('en')} × ${s.toLocaleString('en')} tiles`, sx(s / 2), sy(s * 1.127), Math.max(u * .0165, 7), u * .003);
    g.globalAlpha = 1;
  }
}
function squares() {
  const z = zone(), st = STYLES[look], list = S.secret[U.kind(WM.extra)], many = WM.many && WM.extra !== 'rift';
  const w = z.cell * k, split = w / 3 > 62;
  g.strokeStyle = st.ink; g.lineWidth = 1;
  const lines = (n, a) => { g.globalAlpha = a; g.beginPath(); for (let i = 0; i <= n; i++) { const p = z.lo + i * z.cell * 10 / n; g.moveTo(sx(p), sy(z.lo)); g.lineTo(sx(p), sy(z.lo * 3)); g.moveTo(sx(z.lo), sy(p)); g.lineTo(sx(z.lo * 3), sy(p)); } g.stroke(); g.globalAlpha = 1; };
  if (split) lines(30, .14);
  lines(10, split ? .4 : .22);
  if (w < 34) return;
  const n = split ? 30 : 10, c = split ? w / 3 : w, all = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const X = z.lo + (i + .5) * z.cell * 10 / n, Y = z.lo + (j + .5) * z.cell * 10 / n;
    all.push({X, Y, v: chance(list, square(X, Y), split ? smallSquare(X, Y) : null), name: split ? smallSquare(X, Y).name : square(X, Y).name});
  }
  const top = [...all].sort((a, b) => b.v - a.v)[9].v;
  for (const q of all) {
    const X = sx(q.X), Y = sy(q.Y); if (X < -c || Y < -c || X > W + c || Y > H + c) continue;
    const best = q.v >= top, t = pct(many ? any(q.v) : q.v).replace('under ', '<');
    if (c > 52) { label(q.name, X, Y - 9, 12, st.ink); label(t, X, Y + 7, best ? 16 : 13, best ? st.heat : st.ink, 'center', best ? 700 : 400); }
    else if (best) label(q.name, X, Y, 12, st.heat, 'center', 700);
  }
}
function gameGrid(strong) {
  const [a, b, c] = S.grid, st = STYLES[look]; g.strokeStyle = st.ink; g.globalAlpha = WM.draping ? .6 : strong ? .45 : .2; g.lineWidth = WM.draping ? 2.5 : 1; g.beginPath();
  const xs = [], ys = []; for (let x = a - c; x < S.size + c; x += c) if (x >= 0 && x <= S.size) xs.push(x); for (let y = b - c; y < S.size + c; y += c) if (y >= 0 && y <= S.size) ys.push(y);
  for (const x of xs) { g.moveTo(sx(x), sy(0)); g.lineTo(sx(x), sy(S.size)); } for (const y of ys) { g.moveTo(sx(0), sy(y)); g.lineTo(sx(S.size), sy(y)); } g.stroke(); g.globalAlpha = 1;
  const w = c * k; if (w < (strong ? 15 : 44)) return;
  for (const x of [a - c, ...xs]) for (const y of [b - c, ...ys]) { const X = sx(x), Y = sy(y); if (X < -w || Y < -w || X > W || Y > H || x + c > S.size + c / 2 || y + c > S.size + c / 2) continue; if (strong) label(gameSquare(x + 1, y + 1), X + w / 2, Y + w / 2, Math.max(8, Math.min(24, w * .32)), st.ink); else label(gameSquare(x + 1, y + 1), X + 6, Y + 12, WM.draping ? 13 : 12, WM.draping ? st.ink : st.soft, 'left'); }
}
// bridges and tunnels, which the dump does not show
function crossings(st) {
  if (k < .12) return; const paint = {night: '#ffd27a', ink: '#1c1c1a', atlas: '#a8382b'}[look] || '#e6d3a3'; g.lineJoin = 'round';
  for (const [kind, ...p] of S.lines) {
    if (kind !== 'bridge' && k < .3) continue; const X = p.map(q => sx(q[0])), Y = p.map(q => sy(q[1])); if (Math.max(...X) < 0 || Math.max(...Y) < 0 || Math.min(...X) > W || Math.min(...Y) > H) continue;
    g.beginPath(); X.forEach((x, i) => i ? g.lineTo(x, Y[i]) : g.moveTo(x, Y[i]));
    if (kind === 'bridge') { const w = Math.max(1.6, k * 1.3); if (k > .5) { g.lineWidth = w + 4; g.strokeStyle = st.ink; g.stroke(); g.lineWidth = w + 2; g.strokeStyle = st.halo; g.stroke(); } g.lineWidth = w; g.strokeStyle = paint; g.stroke(); }
    else { g.setLineDash([5, 4]); const w = Math.max(1.3, Math.min(4, k)); if (WM.draping || WM.extra) { g.lineWidth = w + 2.5; g.strokeStyle = st.halo; g.globalAlpha = .6; g.stroke(); } g.lineWidth = w; g.strokeStyle = kind === 'ship' ? st.soft : paint; g.globalAlpha = WM.draping || WM.extra ? 1 : .75; g.stroke(); g.globalAlpha = 1; g.setLineDash([]); }
  }
  g.lineJoin = 'miter';
}
function marks() {
  const st = STYLES[look], seen = (x, y) => x > -20 && y > -20 && x < W + 20 && y < H + 20;
  if (WM.on.places && k > .45) for (const p of S.places) {
    const X = sx(p[2]), Y = sy(p[3]); if (!seen(X, Y)) continue; const big = p[1].startsWith('Colossus'), r = big ? 6 : 4;
    g.beginPath(); g.moveTo(X, Y - r); g.lineTo(X + r, Y); g.lineTo(X, Y + r); g.lineTo(X - r, Y); g.closePath(); g.lineWidth = 3; g.strokeStyle = st.halo; g.stroke(); g.fillStyle = st.ink; g.fill();
    WM.hits.push({x: p[2], y: p[3], kind: 'place', o: p}); if (k > (big ? .8 : 2)) label(p[0], X + r + 5, Y, 12, st.ink, 'left');
  }
  if (WM.on.towers && k > .45) for (const t of S.towers) {
    const X = sx(t[1]), Y = sy(t[2]); if (!seen(X, Y)) continue; const r = k > 1 ? 5 : 3.5;
    g.beginPath(); g.moveTo(X, Y - r); g.lineTo(X + r * .9, Y + r * .8); g.lineTo(X - r * .9, Y + r * .8); g.closePath(); g.lineWidth = 2.5; g.strokeStyle = st.halo; g.stroke(); g.fillStyle = st.soft; g.fill();
    WM.hits.push({x: t[1], y: t[2], kind: 'tower', o: t}); if (k > 2.6) label(t[0], X + r + 4, Y, 12, st.soft, 'left');
  }
  if (WM.on.deeds) {
    const taken = [], free = b => taken.every(t => b[0] > t[2] || b[2] < t[0] || b[1] > t[3] || b[3] < t[1]), dots = k > .22;
    for (const d of [...S.ranked].sort((a, b) => !!WM.own(b) - !!WM.own(a))) {
      const X = sx(d[1]), Y = sy(d[2]); if (!seen(X, Y)) continue; const start = d[4], mine = OWN[WM.own(d)];
      if (!dots && !start && !mine) continue;
      const r = mine ? 6 : start ? 4 : k > .6 ? 3.5 : 2.5;
      g.beginPath(); g.arc(X, Y, r, 0, 7); g.lineWidth = 2.5; g.strokeStyle = st.halo; g.stroke(); g.fillStyle = mine ? tone(mine.colour) : st.ink; g.fill();
      WM.hits.push({x: d[1], y: d[2], kind: 'deed', o: d});
      if (S.size * k < 500 && !mine) continue;
      const size = start || mine ? 14 : 13; g.font = `${start || mine ? 600 : 400} ${size}px ${FONT}`; const w = g.measureText(d[0]).width, pad = mine ? 2 : k < .5 ? 16 : 4, b = [X - pad, Y - 9 - pad / 2, X + w + 10 + pad, Y + 9 + pad / 2];
      if (free(b)) { taken.push(b); label(d[0], X + (mine ? 11 : 8), Y, size, mine ? tone(mine.colour) : st.ink, 'left', start || mine ? 600 : 400); }
    }
  }
}
function scaleBar() {
  const want = 110 / k, p = 10 ** Math.floor(Math.log10(want)), n = ([5, 2, 1].find(v => v * p <= want) || 1) * p;
  $('#scale i').style.width = n * k + 'px'; $('#scale b').textContent = n.toLocaleString('en') + (n === 1 ? ' tile' : ' tiles');
}
function draw() {
  dirty = false; if (!S) return;
  if (rising() && WM.land.draw()) return;       // the 3D ground covers the flat map
  const st = STYLES[look]; WM.hits = [];
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = st.sea; g.fillRect(0, 0, W, H);
  if (framing()) { drawTiles(T.mode.o.look); drawFrame(); return; }   // only what will be on the poster
  drawTiles(look); poster();
  const hidden = WM.extra && LOCKED.some(l => l[0] === WM.extra), colour = WM.extra && (S.secret || !hidden), stripes = S.secret && (WM.on.valley || WM.on.slope) && k > .2, over = stripes || colour;
  if (over) keepBare();
  if (colour) cover(WM.extra);
  if (stripes) U.stripes();
  if (over) linesOver();
  if (S.secret && WM.on.squares && S.secret[WM.extra]) squares();
  if (WM.on.grid || T.mode && T.mode.type === 'square') gameGrid(T.mode && T.mode.type === 'square');
  if (S.secret) zonesOnMap(st);
  if (WM.on.lines) crossings(st);
  if (S.secret) rifts(st);
  marks();
  for (const f of WM.draws) f(st);
  if (selected) { const X = sx(selected.x), Y = sy(selected.y); for (const [c, w] of [[st.halo, 5], [st.mark, 2.5]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(X, Y, 11, 0, 7); g.stroke(); } }
  placeCard();
  scaleBar();
}

// ---------- the ground in 3D (land.js, LandPieces.py) ----------
// Loaded when somebody zooms in where there is a 3D ground; whoever stays on the flat map never fetches any of it. WM.land is the 3D map once it is there.
const LAND = {xanadu: [0, 0, 8192, 8192]}, NEAR = .55; let fetched = false;       // the box with full detail, for each server that has one
WM.rise = store.get('rise', true);
const landHere = (x, y, edge = 60) => { const b = S && LAND[S.id]; return !!b && x > b[0] + edge && y > b[1] + edge && x < b[2] - edge && y < b[3] - edge; };
function rising() {
  if (WM.land && WM.land.ready) return true;
  if (!fetched && WM.rise && k > NEAR && landHere(cx, cy)) loadLand(); return false;
}
function loadLand() { if (fetched) return; fetched = true; const s = h('script', {src: 'land.js'}); s.onerror = () => { s.remove(); setTimeout(() => { fetched = false; }, 20000); }; document.head.append(s); }
const in3D = () => WM.land && WM.land.ready && WM.land.on();
// from the screen to the map and back, flat or not
const spot = (X, Y) => in3D() ? WM.land.spot(X, Y) : [wx(X), wy(Y)];

// ---------- the pop-up, next to the spot it is about ----------
function placeCard() {
  const c = $('#card'); if (c.hidden || !WM.cardAt || small()) { c.style.left = c.style.top = ''; return; }
  const [X, Y] = in3D() ? WM.land.onScreen(...WM.cardAt) : [sx(WM.cardAt[0]), sy(WM.cardAt[1])], w = c.offsetWidth, t = c.offsetHeight, right = W - (document.body.classList.contains('side') ? 372 : 12);
  const left = X + 24 + w < right ? X + 24 : X - 24 - w;
  c.style.left = Math.max(12, Math.min(right - w, left)) + 'px'; c.style.top = Math.max(12, Math.min(H - t - 12, Y + 20 + t < H - 12 ? Y + 20 : Y - 20 - t)) + 'px'; // below or above, so the name stays readable
}

// ---------- moving about ----------
const limits = () => { const s = S.size, w = s * (1 + 2 * SHEET.side), t = s * (1 + SHEET.side + SHEET.bottom), top = small() ? 62 : 14, low = small() ? 92 : 36; return {fit: Math.min((W - (small() ? 12 : 28)) / w, (H - top - low) / t), top, low}; };
const framing = () => T.mode && T.mode.type === 'frame';
const minK = () => framing() ? frameBox().side / 2 / 1200 : limits().fit * .8, maxK = () => framing() ? frameBox().side / 2 / 40 : in3D() || WM.land && WM.land.ready && WM.land.standing() ? 60 : 14;
function clamp() { k = Math.max(minK(), Math.min(maxK(), k)); cx = Math.max(0, Math.min(S.size, cx)); cy = Math.max(0, Math.min(S.size * 1.1, cy)); }
function home() { const l = limits(); k = l.fit; cx = S.size / 2; cy = S.size * (1 + SHEET.bottom - SHEET.side) / 2 + (l.low - l.top) / 2 / k; moved(); }
let aim = null; const calm = matchMedia('(prefers-reduced-motion: reduce)');
function zoomTo(goal, X = W / 2, Y = H / 2) {
  if (in3D() && WM.land.zoom(goal, X, Y)) return; goal = Math.max(minK(), Math.min(maxK(), goal)); const go = !aim; aim = {k: goal, X, Y};
  const step = () => { if (!aim) return; const [x, y] = spot(aim.X, aim.Y), r = aim.k / k, solid = in3D(), was = k; const end = Math.abs(r - 1) < .004 || calm.matches; k = end ? aim.k : k * r ** (solid ? .16 : .28); if (solid && x < 0) { /* the sky */ } else if (solid) { cx += (x - cx) * (1 - was / k); cy += (y - cy) * (1 - was / k); } else { cx = x - (aim.X - W / 2) / k; cy = y - (aim.Y - H / 2) / k; } if (end) aim = null; moved(); if (!end) requestAnimationFrame(step); };
  if (go) requestAnimationFrame(step);
}
function fly(x, y, to) { aim = null; k = Math.max(minK(), Math.min(maxK(), to || Math.max(k, 1.2))); cx = x; cy = y + (small() ? H * .2 / k : 0); moved(); }
// brings an area into view
function fit(x0, y0, x1, y1, share = .7) { aim = null; k = Math.max(minK(), Math.min(maxK(), Math.min(W * (small() ? .92 : share) / Math.max(1, x1 - x0), H * share / Math.max(1, y1 - y0)))); cx = (x0 + x1) / 2; cy = (y0 + y1) / 2; moved(); }
let late; function moved() { clamp(); redraw(true); clearTimeout(late); late = setTimeout(() => { try { history.replaceState(null, '', `#${S.id}/${Math.round(cx)}/${Math.round(cy)}/${k.toFixed(2)}`); } catch (e) { /* not allowed for local files in some browsers */ } }, 300); }

const fingers = new Map(); let start = null, speed = [0, 0], pinch = null;
const hitAt = (X, Y, reach) => { let b = null, d = reach; for (const o of WM.hits) { const e = Math.hypot((o.X === undefined ? sx(o.x) : o.X) - X, (o.Y === undefined ? sy(o.y) : o.Y) - Y); if (e < d) { d = e; b = o; } } return b; };
canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });       // the middle button turns the view, no scroll sign
canvas.addEventListener('contextmenu', e => { if (in3D()) e.preventDefault(); });
canvas.addEventListener('pointerdown', e => { if (!S) return; canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); aim = null; speed = [0, 0]; if (fingers.size === 1 && WM.grab && WM.grab(...spot(e.clientX, e.clientY))) { start = null; WM.pulling = true; return; } if (fingers.size === 1) start = {x: e.clientX, y: e.clientY, t: e.timeStamp, far: false, turn: e.button > 0 || e.ctrlKey || e.shiftKey, button: e.button}; else { start && (start.far = true); pinch = null; } });
canvas.addEventListener('pointermove', e => {
  if (!S) return;
  const X = e.clientX, Y = e.clientY, old = fingers.get(e.pointerId);
  if (!old) { const p = spot(X, Y); $('#where').textContent = place(...p); }
  if (T.mode) { WM.pointer = spot(X, Y); redraw(); }
  if (!old) { canvas.classList.toggle('hot', !!hitAt(X, Y, 11)); return; }
  if (WM.pulling) { fingers.set(e.pointerId, [X, Y]); return; }
  fingers.set(e.pointerId, [X, Y]);
  if (fingers.size === 1 && start) {
    if (!start.far && Math.hypot(X - start.x, Y - start.y) < (e.pointerType === 'mouse' ? 4 : 9)) return;
    start.far = true; canvas.classList.add('drag'); if (in3D()) { WM.land.drag(old, [X, Y], start.turn); start.last = 0; return; } cx -= (X - old[0]) / k; cy -= (Y - old[1]) / k; speed = [(X - old[0]) * .5 + speed[0] * .5, (Y - old[1]) * .5 + speed[1] * .5]; start.last = e.timeStamp; moved();
  } else if (fingers.size === 2) {
    const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]); if (pinch && in3D()) { WM.land.pinch(pinch, {d, mx, my, turn}); pinch = {d, mx, my, turn}; return; }
    if (pinch) { const x = wx(pinch.mx), y = wy(pinch.my); k = Math.max(minK(), Math.min(maxK(), k * d / pinch.d)); cx = x - (mx - W / 2) / k; cy = y - (my - H / 2) / k; moved(); }
    pinch = {d, mx, my, turn};
  }
});
const lift = e => {
  if (!fingers.delete(e.pointerId)) return; pinch = null; if (WM.pulling) { WM.pulling = false; WM.drop(...spot(e.clientX, e.clientY)); return; } canvas.classList.remove('drag');
  if (fingers.size) return;
  if (e.type === 'pointerup' && start && !start.far && start.button === 1) return;
  if (e.type === 'pointerup' && start && !start.far) { WM.click(...spot(e.clientX, e.clientY), hitAt(e.clientX, e.clientY, e.pointerType === 'mouse' ? 13 : 24), e.pointerType === 'mouse' ? 16 : 28); return; }
  if (start && start.far && !calm.matches && e.timeStamp - start.last < 60) { const slide = () => { if (fingers.size || Math.hypot(...speed) < .4) return; cx -= speed[0] / k; cy -= speed[1] / k; speed = speed.map(v => v * .92); moved(); requestAnimationFrame(slide); }; slide(); }
};
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', e => { e.preventDefault(); if (!S) return; const d = e.deltaY * (e.deltaMode ? 30 : 1); zoomTo((aim ? aim.k : k) * Math.exp(-Math.max(-300, Math.min(300, d)) * (e.ctrlKey ? .008 : .0022)), e.clientX, e.clientY); }, {passive: false});
canvas.addEventListener('dblclick', e => { if (!T.mode) zoomTo(k * 2.2, e.clientX, e.clientY); });
canvas.addEventListener('keydown', e => { if (in3D() && WM.land.key(e)) { e.preventDefault(); return; } const m = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key]; if (m) { cx += m[0] * 90 / k; cy += m[1] * 90 / k; moved(); } else if (e.key === '+' || e.key === '=') zoomTo(k * 1.6); else if (e.key === '-') zoomTo(k / 1.6); else if (e.key === '0') home(); else if (e.key === 'Enter') WM.click(cx, cy, null, 16); else return; e.preventDefault(); });
new ResizeObserver(() => { const wasHome = S && W && Math.abs(k / limits().fit - 1) < .02; W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, small() ? 2.5 : 3); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); if (S) { if (wasHome) home(); else moved(); } }).observe(document.documentElement);

const place = (x, y) => { if (x < 0 || y < 0 || x > S.size || y > S.size) return ''; const s = S.secret && smallSquare(x, y); return `${Math.floor(x)}, ${Math.floor(y)}   ${gameSquare(x, y)}` + (s ? `   chance square ${s.name}` : ''); };
