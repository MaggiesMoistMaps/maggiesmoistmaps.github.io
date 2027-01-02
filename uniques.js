// The locked part: uniques and rifts. The data is encrypted in the files (tools/seal.js); without the password it cannot be read.
const LOCKED = [['left', 'Easily Missed', ['few', 'many'], ['#1a182c', '#5c308c', '#e15a96', '#ffe2a0']], ['spawn', 'Spawn weight', ['unlikely', 'likely'], ['#2a2118', '#8a5210', '#f0a01c', '#ffe89a']], ['rift', 'Rift weight', ['unlikely', 'likely'], ['#281a1e', '#8c2832', '#f07828', '#ffe68c']]];
const KINDS = [['Dragon', 0, 5, '#ff5a4d'], ['Hatchling', 5, 10, '#ffd24a'], ['Giant, goblin, kyklops, troll', 10, 14, '#4fd1ff']];
const YEARS = 730, RIFT = 50;
const U = {sealed: {}, wait: {}, key: null, sim: null, run: 0};
WM.sealed = d => { U.sealed[d.id] = d; (U.wait[d.id] || []).forEach(f => f(d)); delete U.wait[d.id]; };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), text64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const sealed = id => new Promise((yes, no) => { if (U.sealed[id]) return yes(U.sealed[id]); if (U.wait[id]) return void U.wait[id].push(yes); U.wait[id] = [yes]; const s = h('script', {src: `data/${id}-locked.js`, onerror: () => { delete U.wait[id]; s.remove(); no(new Error('load')); }}); document.head.append(s); });
async function openWith(raw, server) {
  const d = await sealed(server.id), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const v = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes(d.iv)}, key, bytes(d.data))));
  server.secret = v; const saved = (store.get('alive', {}) || {})[server.id]; server.living = saved > 0 ? saved : v.alive;
}
async function unlock(password) {
  const s = S, d = await sealed(s.id), base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.trim()), 'PBKDF2', false, ['deriveBits']);
  const raw = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(d.salt.match(/../g), v => parseInt(v, 16)), iterations: d.rounds}, base, 256);
  await openWith(raw, s); U.key = raw; store.set('key', text64(raw));
}
// unlocked once means unlocked on every server, for this person in this browser, until they lock it again
U.arrive = async () => {
  U.sim = null; const s = S, saved = store.get('key', null); U.failed = false; lockIcon();
  if (!s.secret && (U.key || saved)) { try { U.key = U.key || bytes(saved).buffer; await openWith(U.key, s); } catch (e) { if (s !== S) return; if (e.name === 'OperationError') { U.key = null; store.set('key', null); } else U.failed = true; } }  // only a changed password locks it again
  if (s.secret && s.secret.ground) U.load(s, 'ground');
  if (s !== S) return; lockIcon(); if (s.secret && (I.active || I.queue.length)) I.sync(); if (!U.key && LOCKED.some(l => l[0] === WM.extra)) WM.extra = null; if (open === 'uniques') show('uniques'); redraw();
};
// which ground counts for uniques: uneven ground half, or only flat ground as for rifts. Worked out by GroundShape.py
U.flat = store.get('flat', false) === true;
U.kind = kind => U.flat && S.secret && S.secret[kind + 'Flat'] ? kind + 'Flat' : kind;
U.load = (s, name) => { const o = s.secret, key = name + 'Image'; if (!o[key]) { const c = o[key] = new Image(); c.onload = () => { c.ready = true; redraw(); }; c.src = o[name]; } return o[key].ready && o[key]; };
// The maps laid over the background: five sharp bands. WM.linesOver in map.js puts the height lines back on top.
U.BANDS = {left: ['#8f3fd0', '#c43fc4', '#f0479f', '#ff6f86', '#ffa58a'], spawn: ['#b86a10', '#dd8a10', '#f7a81c', '#ffc640', '#ffe27a'], rift: ['#a33a1c', '#cf4620', '#ee5f28', '#ff8440', '#ffb070']};
// shades for valleys and for long slopes: level, gentle, steep
U.SHAPES = {valley: ['#d8f6ff', '#4cc3ff', '#2f74e6'], slope: ['#ffd3cc', '#ff6a5c', '#c01f3a']};
const parts = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
// one value per tile out of the picture, kept until another server is opened
U.grid = () => { const c = U.load(S, 'bands'); if (!c) return null; if (!U.raw || U.raw.of !== c) { const n = c.naturalWidth, e = h('canvas', {width: n, height: n}), q = e.getContext('2d', {willReadFrequently: true}); q.drawImage(c, 0, 0); U.raw = {of: c, n, d: q.getImageData(0, 0, n, n).data, made: {}}; } return U.raw; };
const painted = (r, name, colour) => r.made[name] || (r.made[name] = (() => { const e = h('canvas', {width: r.n, height: r.n}), q = e.getContext('2d'), m = q.createImageData(r.n, r.n), out = new Uint32Array(m.data.buffer); for (let i = 0; i < out.length; i++) out[i] = colour(i * 4); q.putImageData(m, 0, 0); return e; })());
const packed = (h, a) => { const [r, v, b] = parts(h); return (a << 24 | b << 16 | v << 8 | r) >>> 0; };
U.cover = kind => {
  const r = U.grid(); if (!r) return;
  const flat = kind.endsWith('Flat'), base = flat ? kind.slice(0, -4) : kind, at = {left: 0, spawn: 1, rift: 2}[base], of = i => flat ? r.d[i + at] >> 4 : r.d[i + at] & 15, a = S.size / 4, w = S.size / 2;
  const more = 1 + .45 * Math.max(0, Math.min(1, (.8 - k) / .5)); // stronger from far away, where there is no detail to read below it
  // the map shows through: a light tint where little spawns, a stronger one where much does, and the rest a bit darker
  const light = look === 'ink' || look === 'atlas', tint = [0, ...U.BANDS[base].map((c, v) => packed(c, [70, 92, 114, 136, 158][v] + (light ? 30 : 0)))]; tint[0] = packed(light ? '#8a8f92' : '#05080f', light ? 60 : 95);
  g.save(); g.imageSmoothingEnabled = w * k * dpr / r.n < 1.6; g.imageSmoothingQuality = 'high'; const p = painted(r, kind + light, i => tint[of(i)]); g.drawImage(p, sx(a), sy(a), w * k, w * k); if (more > 1) { g.globalAlpha = more - 1; g.drawImage(p, sx(a), sy(a), w * k, w * k); }
  g.restore(); g.strokeStyle = STYLES[look].ink; g.globalAlpha = .35; g.lineWidth = 1; g.strokeRect(sx(a), sy(a), w * k, w * k); g.globalAlpha = 1;
};
// valleys one way, long slopes the other. The lines keep their width on the screen; zoomed in, the shade tells how steep each tile is
U.fine = () => k >= 1;
let hatch = null;
U.stripes = () => {
  const r = U.grid(); if (!r) return;
  const a = S.size / 4, w = S.size / 2, fine = U.fine(), {valley, slope} = U.SHAPES;
  if (!hatch) hatch = h('canvas'); if (hatch.width !== g.canvas.width || hatch.height !== g.canvas.height) { hatch.width = g.canvas.width; hatch.height = g.canvas.height; }
  const q = hatch.getContext('2d');
  for (const [name, colours, from, way] of [['valley', valley, 1, 1], ['slope', slope, 4, -1]]) {
    if (!WM.on[name]) continue;
    const pick = i => { const v = (r.d[i + 2] >> 4) - from; return v < 0 || v > 2 ? 0 : packed(colours[fine ? v : 1], 255); };
    q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, hatch.width, hatch.height); q.setTransform(dpr, 0, 0, dpr, 0, 0);
    q.imageSmoothingEnabled = false; q.drawImage(painted(r, name + fine, pick), sx(a), sy(a), w * k, w * k);
    // the stripes hang on the map, so they don't swim when it is moved
    const gap = k < .5 ? 6 : 8, off = ((sx(0) + way * sy(0)) % gap + gap) % gap; q.globalCompositeOperation = 'destination-in'; q.lineWidth = k < .5 ? 1.6 : 2.2; q.beginPath();
    for (let d = off - (way < 0 ? H : 0) - gap * 2; d < W + (way > 0 ? H : 0) + gap * 2; d += gap) { q.moveTo(d, 0); q.lineTo(d - way * H, H); }
    q.stroke(); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = .9; g.drawImage(hatch, 0, 0); g.restore();
  }
};
U.ground = (x, y) => {
  const c = S.secret && S.secret.ground && U.load(S, 'ground'), i = Math.floor((x / S.size - .25) * 1024), j = Math.floor((y / S.size - .25) * 1024); if (!c || i < 0 || j < 0 || i > 511 || j > 511) return '';
  if (!c.data) { const e = document.createElement('canvas'); e.width = e.height = 512; const q = e.getContext('2d', {willReadFrequently: true}); q.drawImage(c, 0, 0); c.data = q.getImageData(0, 0, 512, 512).data; }
  const [walk, flat, shape] = c.data.subarray((j * 512 + i) * 4), v = flat >= 150 ? 'flat' : flat >= 50 ? 'partly flat' : 'not flat';
  return h('p', {class: 'note'}, `Ground: ${v}${shape === 120 ? ', valley' : shape === 240 ? ', long slope' : ''}. ${Math.round(walk / 2.5)}% of the 50 × 50 around it can be walked.`);
};
const lockIcon = () => { const free = !!(U.key || store.get('key', null)); $('#lock path').setAttribute('d', free ? 'M3 7h10v7H3zM5 7V5a3 3 0 0 1 5.6-1.5' : 'M3 7h10v7H3zM5 7V5a3 3 0 0 1 6 0v2'); };
U.panel = b => {
  if (!S.secret && (U.key || store.get('key', null))) return void add(b, h('p', {class: 'kind'}, U.failed ? 'This map could not be loaded.' : 'Opening'), U.failed && h('button', {type: 'button', onclick: U.arrive}, 'Try again'));
  if (!S.secret) {
    const p = h('input', {type: 'password', autocomplete: 'current-password', 'aria-label': 'Password'}), no = h('p', {class: 'warn', role: 'alert'}), go = h('button', {type: 'submit', class: 'main'}, 'Unlock');
    add(b, h('h2', {}, 'Locked'), h('form', {onsubmit: async e => { e.preventDefault(); if (!p.value) return; no.textContent = ''; go.disabled = true; go.textContent = 'Opening'; try { if (!window.crypto || !crypto.subtle) throw new Error('old'); await unlock(p.value); await U.arrive(); if (!LOCKED.some(l => l[0] === WM.extra)) setExtra('left'); show('uniques'); } catch (x) { no.textContent = x.message === 'load' ? 'Could not load it. Try again.' : x.message === 'old' ? 'This only works over https.' : x.name === 'OperationError' ? 'Wrong password.' : 'Something went wrong. Reload the page.'; go.disabled = false; go.textContent = 'Unlock'; p.select(); } }}, h('label', {class: 'field'}, h('span', {}, 'Password'), p), no, go));
    return;
  }
  const again = () => show('uniques'), alive = h('input', {type: 'number', min: 1, max: 14, value: S.living, style: 'width:70px', onchange: () => { S.living = Math.max(1, Math.min(14, +alive.value || S.secret.alive)); alive.value = S.living; store.set('alive', {...store.get('alive', {}), [S.id]: S.living}); redraw(); }}), now = LOCKED.find(l => l[0] === WM.extra);
  add(b, h('h2', {}, 'Hunting'), choice([['maps', 'Maps'], ['searches', 'Searches'], ['spawns', 'Spawns']], I.part, v => { I.part = v; store.set('part', v); show('uniques'); if (v === 'searches') I.sync(); }));
  const lock = h('div', {style: 'margin-top:18px'}, h('button', {type: 'button', class: 'plain', onclick: e => { if (I.queue.length && !e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = `${I.queue.length} marks not sent yet will be lost. Lock anyway?`; return; } I.lock(); U.stop(); U.key = null; store.set('key', null); for (const s of Object.values(WM.servers)) delete s.secret; covers.clear(); if (LOCKED.some(l => l[0] === WM.extra)) setExtra(null); U.arrive(); closeCard(); }}, 'Lock again'));
  if (I.part !== 'maps') { I[I.part](b); return void add(b, lock); }
  add(b, h('p', {class: 'kind'}, 'Estimates'), extraButtons(LOCKED.map(l => [l[0], l[1], S.secret.samples[l[0]]]), again), now && seeThrough('locked'), now && (WM.see.locked ? h('div', {}, h('div', {class: 'ramp', style: `background:linear-gradient(90deg,${U.BANDS[now[0]].map((c, i) => `${c} ${i * 20}% ${i * 20 + 20}%`).join()})`}), h('div', {class: 'ends'}, h('span', {}, now[2][0]), h('span', {}, now[2][1])), h('p', {class: 'dim', style: 'margin:4px 0 0'}, 'No colour: nothing can spawn there.')) : legend(now[3], now[2])));
  const tick = (id, name) => h('label', {class: 'tick'}, h('input', {type: 'checkbox', checked: WM.on[id], onchange: e => { WM.turn(id, e.target.checked); if (['valley', 'slope', 'climbs'].includes(id)) again(); }}), h('span', {}, name));
  if (now && now[0] !== 'rift') add(b, h('h3', {}, 'Ground for uniques'), choice([[false, 'Uneven counts half'], [true, 'Flat only']], U.flat, v => { U.flat = v; store.set('flat', v); again(); redraw(); }));
  const row = (n, c) => h('div', {class: 'key'}, ['level', 'gentle', 'steep'].map((v, i) => h('span', {}, h('i', {style: `background:${c[i]}`}), v)));
  add(b, h('h3', {}, 'Ground'), tick('valley', 'Valleys'), WM.on.valley && row('Valley', U.SHAPES.valley), tick('slope', 'Long slopes'), WM.on.slope && row('Long slope', U.SHAPES.slope));
  add(b, tick('squares', 'Chance per square'), now && now[0] !== 'rift' && choice([[true, 'Any living unique'], [false, 'One unique']], WM.many, v => { WM.many = v; redraw(); }), now && now[0] !== 'rift' && h('label', {class: 'head', style: 'align-items:center;margin:8px 0'}, h('span', {style: 'flex:1'}, 'Uniques alive'), alive),
    S.secret.found.length > 0 && tick('found', `Old rifts traced on the maps (${S.secret.found.length})`),
    h('h3', {}, 'Simulated two years'), h('div', {class: 'row'}, h('button', {type: 'button', class: 'main', onclick: () => { U.play(); again(); }}, U.sim ? 'Another run' : 'Play'), U.sim && h('button', {type: 'button', onclick: () => { U.stop(); again(); }}, 'Clear')),
    U.sim && h('div', {class: 'timer', id: 'day'}), U.sim && h('div', {class: 'key'}, h('span', {}, h('i', {class: 'sq', style: 'border-color:#ff9a3d'}), 'Rift'), KINDS.map(q => h('span', {}, h('i', {style: `background:${q[3]}`}), q[0]))),
    lock);
};
U.play = () => { U.sim = {past: S.secret.pasts[U.run++ % S.secret.pasts.length], from: performance.now(), day: calm.matches ? YEARS : 0}; const me = U.sim; home(); if (me.day < YEARS) { const go = t => { if (U.sim !== me) return; me.day = Math.min(YEARS, (t - me.from) / 22); redraw(); if (me.day < YEARS) requestAnimationFrame(go); }; requestAnimationFrame(go); } redraw(); };
U.stop = () => { U.sim = null; redraw(); };
function rifts(st) {
  const box = (x, y, colour, a, w = 2) => { const r = Math.max(RIFT * k, 6); g.globalAlpha = a; g.strokeStyle = st.halo; g.lineWidth = w + 1.5; g.strokeRect(sx(x) - r / 2, sy(y) - r / 2, r, r); g.strokeStyle = colour; g.lineWidth = w; g.strokeRect(sx(x) - r / 2, sy(y) - r / 2, r, r); g.globalAlpha = 1; };
  if (WM.on.found) for (const f of S.secret.found) { box(f[0], f[1], tone(f[3] === 'sure' ? '#ffb04a' : '#c9c26a'), f[3] === 'sure' ? 1 : .7, 1.6); WM.hits.push({x: f[0], y: f[1], kind: 'rift', o: f}); }
  if (!U.sim) return; const d = U.sim.day;
  for (const [t, x, y] of U.sim.past.rifts) if (t <= d) { const age = d - t; box(x, y, tone('#ff9a3d'), age < 9 ? 1 : .55); if (age < 14 && d < YEARS) { g.globalAlpha = 1 - age / 14; g.strokeStyle = '#ff9a3d'; g.lineWidth = 2; g.beginPath(); g.arc(sx(x), sy(y), 6 + age * 2.4, 0, 7); g.stroke(); g.globalAlpha = 1; } }
  for (const [t, x, y, n] of U.sim.past.uniques) if (t <= d) { const age = d - t, c = tone(KINDS.find(q => n >= q[1] && n < q[2])[3]), pop = d < YEARS ? Math.max(0, 1 - age / 12) : 0; g.beginPath(); g.arc(sx(x), sy(y), 6 + pop * 10, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = st.halo; g.lineWidth = 2; g.stroke(); }
  const e = $('#day'); if (e) e.textContent = `Day ${Math.round(d)}: ${U.sim.past.rifts.filter(r => r[0] <= d).length} rifts, ${U.sim.past.uniques.filter(r => r[0] <= d).length} uniques`;
}
