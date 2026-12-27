// Wall posters of one deed. Drawn from the line art in art/ at the size of the paper, so the lines stay sharp.
const PAPERS = [['A4', 2480, 3508, '21 × 30 cm'], ['A3', 3508, 4961, '30 × 42 cm'], ['30 × 40', 3543, 4724, 'cm'], ['50 × 70', 3937, 5512, 'cm'], ['Square', 3000, 3000, 'px 3000'], ['Phone', 1290, 2796, 'wallpaper'], ['Desktop', 3840, 2160, 'wallpaper']];
// same colours as LOOKS in BuildSite.py, plus the paper and the letters
const INKS = {
  night: {name: 'Night', paper: '#0c1526', text: '#eef2fa', land: '#1d2b45', forest: '#18243c', rock: '#2a3a58', sand: '#243351', water: '#0c1526', depth: '#16233b', contour: '#53688f', street: '#ffd27a', shore: '#6d86b3'},
  ink: {name: 'Ink', paper: '#ffffff', text: '#1c1c1a', land: '#f6f5f1', forest: '#e9e8e2', rock: '#dddcd6', sand: '#f6f5f1', water: '#c3cbce', depth: '#aab5b9', contour: '#77766f', street: '#1c1c1a', shore: '#4d5254'},
  atlas: {name: 'Atlas', paper: '#f7f3e3', text: '#20302f', land: '#dde3c0', forest: '#b5c99b', rock: '#cdc3b2', sand: '#efe0b0', water: '#79b2ba', depth: '#5f9da8', contour: '#8c8266', street: '#a8382b', shore: '#3b6f7a'},
};
// where the map and the name go on a sheet of W x H; the same for the frame on the map, the preview and the print
function sheet(W, H, shape) {
  const u = Math.min(W, H), m = u * .065, foot = u * .235, w = W - 2 * m, t = H - m - foot, side = Math.min(w, t), round = shape === 'circle', bw = round ? side : w, bh = round ? side : t;
  return {u, m, foot, bw, bh, side, round, X: (W - bw) / 2, Y: m + (t - bh) / 2};
}
const P = {pieces: new Map(), wait: {}, turn: 0};
WM.piece = (id, data) => { const im = new Image(); im.onload = () => { const c = h('canvas', {width: 512, height: 512}), q = c.getContext('2d', {willReadFrequently: true}); q.drawImage(im, 0, 0); const d = q.getImageData(0, 0, 512, 512).data, a = new Uint8Array(512 * 512); for (let i = 0; i < a.length; i++) a[i] = d[i * 4]; P.pieces.set(id, a); P.wait[id].forEach(f => f[0](a)); delete P.wait[id]; }; im.src = 'data:image/webp;base64,' + data; };
const piece = id => new Promise((yes, no) => { if (P.pieces.has(id)) return yes(P.pieces.get(id)); if (P.wait[id]) return void P.wait[id].push([yes, no]); P.wait[id] = [[yes, no]]; const s = h('script', {src: `art/${id}.js`, onerror: () => { P.wait[id].forEach(f => f[1](new Error('load'))); delete P.wait[id]; s.remove(); }}); document.head.append(s); });
// the tiles of an area, sea outside the map
async function ground(server, x0, y0, w, t) {
  const out = new Uint8Array(w * t).fill(8), last = server.size / 512 - 1, jobs = [];
  for (let b = Math.max(0, y0 >> 9); b <= Math.min(last, y0 + t - 1 >> 9); b++) for (let a = Math.max(0, x0 >> 9); a <= Math.min(last, x0 + w - 1 >> 9); a++) jobs.push(piece(`${server.id}/${a}_${b}`).then(d => {
    for (let y = Math.max(y0, b * 512); y < Math.min(y0 + t, b * 512 + 512); y++) for (let x = Math.max(x0, a * 512); x < Math.min(x0 + w, a * 512 + 512); x++) out[(y - y0) * w + x - x0] = d[(y - b * 512) * 512 + x - a * 512]; }));
  await Promise.all(jobs); return out;
}
// Paints W x H pixels around cx, cy with s pixels per tile. Each kind of ground is smoothed (cubic B-spline) and cut at its edge again, row by row.
async function paintArea(q, server, c, cx, cy, W, H, s, X, Y, alive) {
  const x0 = Math.floor(cx - W / 2 / s) - 3, y0 = Math.floor(cy - H / 2 / s) - 3, w = Math.ceil(W / s) + 8, t = Math.ceil(H / s) + 8, src = await ground(server, x0, y0, w, t), rgb = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
  const spline = f => [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6], at = (i, mid, size, first) => { const p = (i + .5 - size / 2) / s + mid - .5 - first, b = Math.floor(p); return [b - 1, spline(p - b)]; };
  const cols = Array.from({length: W}, (_, i) => at(i, cx, W, x0)), base = new Int32Array(cols.map(v => v[0])), wt = new Float32Array(cols.flatMap(v => v[1]));
  const N = 7, value = [v => v & 1, v => (v & 2) >> 1, v => (v & 4) >> 2, v => (v & 24) === 16 ? (v & 32 ? 1 : .45) : 0, v => (v & 8) >> 3, v => (v & 24) === 24 ? 1 : 0, v => v >> 6 & 1], rows = new Map();
  const line = y => { let r = rows.get(y); if (r) return r; r = new Float32Array(N * W); const plain = new Float32Array(w); for (let n = 0; n < N; n++) { let any = false; for (let x = 0; x < w; x++) { plain[x] = value[n](src[y * w + x]); if (plain[x]) any = true; } if (any) for (let i = 0; i < W; i++) { const b = base[i]; r[n * W + i] = plain[b] * wt[i * 4] + plain[b + 1] * wt[i * 4 + 1] + plain[b + 2] * wt[i * 4 + 2] + plain[b + 3] * wt[i * 4 + 3]; } } rows.set(y, r); return r; };
  const C = ['forest', 'sand', 'rock', 'contour', 'water', 'depth', 'street', 'shore'].map(n => rgb(c[n])), land = rgb(c.land), band = 64, edge = Math.max(2.2, s * 1.15), rim = Math.min(Math.max(1.2, s * .28) / edge / 2, .5 - .5 / edge);
  for (let top = 0; top < H; top += band) {
    const n = Math.min(band, H - top), im = q.createImageData(W, n), d = im.data;
    for (let j = 0; j < n; j++) {
      const [b, f] = at(top + j, cy, H, y0), r = [0, 1, 2, 3].map(i => line(b + i)); for (const key of rows.keys()) if (key < b) rows.delete(key);
      const get = i => r[0][i] * f[0] + r[1][i] * f[1] + r[2][i] * f[2] + r[3][i] * f[3];
      for (let i = 0; i < W; i++) {
        let R = land[0], G = land[1], B = land[2]; const over = (k, a) => { if (a <= 0) return; if (a > 1) a = 1; const e = C[k]; R += (e[0] - R) * a; G += (e[1] - G) * a; B += (e[2] - B) * a; }, cut = (v, e) => (v - e) * edge + .5;
        const water = get(4 * W + i); over(0, cut(get(i), .5)); over(1, cut(get(W + i), .5)); over(2, cut(get(2 * W + i), .5));
        const l = get(3 * W + i); if (l > .1) over(3, Math.min(1, l * 1.9) * Math.min(1, Math.max(0, cut(l, l > .47 ? .4 : .19))) * .85);
        over(4, cut(water, .5)); const e = get(5 * W + i); if (e > .1) over(5, Math.min(1, cut(e, .42)) * .7);
        over(7, (rim - Math.abs(water - .5)) * edge + .5); over(6, cut(get(6 * W + i), .47) * .95);
        const o = (j * W + i) * 4; d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = 255;
      }
    }
    q.putImageData(im, X, Y + top); if (top % 512 === 0) { await new Promise(f => setTimeout(f)); if (!alive()) return false; }
  }
  return true;
}
function letters(q, o, c, W, H, {u, m, foot}) {
  q.fillStyle = c.text; q.textBaseline = 'alphabetic'; q.textAlign = 'left';
  const spread = (text, y, size, gap) => { const width = z => { q.font = `400 ${z}px ${FONT}`; return [...text].reduce((a, l) => a + q.measureText(l).width + z * gap, -z * gap); }; let z = size; const full = width(z), room = W - 2 * m; if (full > room) z *= room / full; let x = (W - width(z)) / 2; for (const l of text) { q.fillText(l, x, y); x += q.measureText(l).width + z * gap; } };
  if (o.title) spread(o.title.toUpperCase(), H - foot * .42, u * .092, .3);
  if (o.line) { q.globalAlpha = .75; spread(o.line, H - foot * .2, u * .024, .16); q.globalAlpha = 1; }
}
// the sheet lying over the live map, as big as fits under the bar; the map is moved and zoomed below it
function frameBox() {
  const o = T.mode.o, p = PAPERS[o.paper], top = $('#pick').getBoundingClientRect().bottom + 14, room = small() ? 12 : 90, f = Math.min((W - 2 * room) / p[1], (H - top - 14) / p[2]), w = p[1] * f, t = p[2] * f, l = sheet(w, t, o.shape);
  return {...l, w, t, x: (W - w) / 2, y: top + (H - top - 14 - t) / 2, midX: (W - w) / 2 + l.X + l.bw / 2, midY: top + (H - top - 14 - t) / 2 + l.Y + l.bh / 2};
}
function drawFrame() {
  const o = T.mode.o, b = frameBox(), c = INKS[o.look], hole = () => { if (b.round) { g.moveTo(b.midX + b.side / 2, b.midY); g.arc(b.midX, b.midY, b.side / 2, 0, 7); } else g.rect(b.x + b.X, b.y + b.Y, b.bw, b.bh); };
  g.beginPath(); g.rect(0, 0, W, H); g.rect(b.x, b.y, b.w, b.t); g.fillStyle = '#000'; g.globalAlpha = .55; g.fill('evenodd');
  g.beginPath(); g.rect(b.x, b.y, b.w, b.t); hole(); g.fillStyle = c.paper; g.globalAlpha = .9; g.fill('evenodd'); g.globalAlpha = 1;
  g.strokeStyle = c.text; g.lineWidth = 1; g.globalAlpha = .6; g.strokeRect(b.x, b.y, b.w, b.t); g.beginPath(); hole(); g.stroke(); g.globalAlpha = 1;
  g.save(); g.translate(b.x, b.y); letters(g, o, c, b.w, b.t, b); g.restore();
}
const readFrame = o => { const b = frameBox(); o.area = b.side / 2 / k; o.x = Math.round(wx(b.midX)); o.y = Math.round(wy(b.midY)); };
const putFrame = o => { const b = frameBox(); aim = null; k = b.side / 2 / o.area; cx = o.x - (b.midX - W / 2) / k; cy = o.y - (b.midY - H / 2) / k; moved(); };
function framePoster(o, back) {
  const size = h('select', {'aria-label': 'Size', onchange: () => change('paper', +size.value)}, PAPERS.map((p, i) => h('option', {value: i}, `${p[0]} (${p[3]})`))); size.value = o.paper;
  const change = (key, v) => { readFrame(o); o[key] = v; putFrame(o); };
  setMode({type: 'frame', o}, 'Drag and zoom the map', size, h('div', {class: 'shape'}, choice([['full', 'Rectangle'], ['circle', 'Circle']], o.shape, v => change('shape', v))), button('Use this', () => { readFrame(o); T.stop(); posterBox(o); }, 'main'), button('Cancel', () => { T.stop(); if (back) posterBox(back); })); putFrame(o);
}
async function makePoster(canvas, o, share, alive) {
  const paper = PAPERS[o.paper], W = Math.round(paper[1] * share), H = Math.round(paper[2] * share), c = INKS[o.look], l = sheet(W, H, o.shape), {u, m, foot, side, round} = l, [bw, bh, X, Y] = [l.bw, l.bh, l.X, l.Y].map(Math.round);
  const made = h('canvas', {width: W, height: H}), q = made.getContext('2d');
  if (!await paintArea(q, S, c, o.x, o.y, bw, bh, Math.min(bw, bh) / 2 / o.area, X, Y, alive)) return false;
  if (round) { q.globalCompositeOperation = 'destination-in'; q.beginPath(); q.arc(X + bw / 2, Y + bh / 2, side / 2, 0, 7); q.fill(); }
  q.globalCompositeOperation = 'destination-over'; q.fillStyle = c.paper; q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'source-over';
  if (!round) { q.strokeStyle = c.text; q.globalAlpha = .5; q.lineWidth = Math.max(1, u * .0012); q.strokeRect(X, Y, bw, bh); q.globalAlpha = 1; }
  letters(q, o, c, W, H, l);
  if (!alive()) return false; canvas.width = W; canvas.height = H; canvas.getContext('2d').drawImage(made, 0, 0); return true;
}
// "Lemosa Cathedral" becomes "Lemosa"
const shortName = n => n.replace(/\s+(forward operating base|cathedral|harbou?r|village|castle|keep|town|port|outpost|market|farm|mine|camp|landing|estate|fortress)$/i, '') || n;
function posterFor(d) {
  framePoster({deed: d[0], paper: 0, look: look === 'atlas' ? 'atlas' : document.documentElement.dataset.theme === 'dark' ? 'night' : 'ink', shape: 'full', area: 240, x: d[1], y: d[2], title: shortName(d[0]), line: `${S.name}  ${d[1]}, ${d[2]}`});
}
function posterBox(o) {
  const view = h('canvas', {'aria-label': 'Preview of the poster. Drag to move the map.'}), box = h('dialog', {id: 'poster'}), side = h('div', {class: 'side'}), save = h('button', {type: 'button', class: 'main'}, 'Save picture'); let late;
  const fail = () => toast('The poster could not be drawn. Check your connection and try again.');
  const show = (wait = 0) => { clearTimeout(late); late = setTimeout(() => { const me = ++P.turn, p = PAPERS[o.paper]; makePoster(view, o, 900 / Math.max(p[1], p[2]), () => me === P.turn && box.isConnected).catch(fail); }, wait); };
  const text = (name, key) => { const i = h('input', {type: 'text', maxLength: 60, value: o[key], oninput: () => { o[key] = i.value; show(250); }}); return h('label', {class: 'field'}, h('span', {}, name), i); };
  const pickOne = (list, key) => choice(list, o[key], v => { o[key] = v; show(); }), size = h('select', {onchange: () => { o.paper = +size.value; show(); }}, PAPERS.map((p, i) => h('option', {value: i}, `${p[0]} (${p[3]})`))); size.value = o.paper;
  save.onclick = async () => { save.disabled = true; save.textContent = 'Drawing'; const me = ++P.turn, big = h('canvas'); try { if (await makePoster(big, o, 1, () => me === P.turn && box.isConnected)) { const file = await new Promise(f => big.toBlob(f, 'image/png')); if (!file) throw new Error('size'); const a = h('a', {href: URL.createObjectURL(file), download: `${(o.title || o.deed).replace(/[^\p{L}\p{N} -]/gu, '')} ${PAPERS[o.paper][0].replace(/ × /, 'x')}.png`}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); } } catch (e) { if (e.message === 'size') toast('This size is too big for this device. Try A4.'); else fail(); } save.disabled = false; save.textContent = 'Save picture'; };
  add(side, h('button', {type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => box.close()}, '×'), h('h2', {}, 'Poster'), text('Name', 'title'), text('Small line', 'line'), h('label', {class: 'field'}, h('span', {}, 'Size'), size), pickOne(Object.entries(INKS).map(([id, i]) => [id, i.name]), 'look'), pickOne([['full', 'Rectangle'], ['circle', 'Circle']], 'shape'), h('div', {class: 'row'}, save, button('Frame on the map', () => { box.close(); framePoster(o, {...o}); })));
  let from = null; view.onpointerdown = e => { view.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY, o.x, o.y]; };
  view.onpointermove = e => { if (!from) return; const p = PAPERS[o.paper], f = view.width ? p[1] / view.clientWidth : 1, s = sheet(p[1], p[2], o.shape).side / 2 / o.area; o.x = Math.max(0, Math.min(S.size, from[2] - (e.clientX - from[0]) * f / s)); o.y = Math.max(0, Math.min(S.size, from[3] - (e.clientY - from[1]) * f / s)); show(30); }; view.onwheel = e => { e.preventDefault(); o.area = Math.max(40, Math.min(1200, o.area * Math.exp(Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode ? 30 : 1))) * .0015))); show(60); };
  view.onpointerup = view.onpointercancel = () => { from = null; };
  box.append(h('div', {class: 'sheet'}, view), side); box.onclose = () => { P.turn++; box.remove(); }; document.body.append(box); box.showModal(); show();
}
