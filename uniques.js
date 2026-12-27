// The locked part: uniques and rifts. The data is encrypted in the files (tools/seal.js); without the password it cannot be read.
const LOCKED = [['left', 'Easily Missed', ['few', 'many'], ['#1a182c', '#5c308c', '#e15a96', '#ffe2a0']], ['spawn', 'Spawn weight', ['unlikely', 'likely'], ['#183e30', '#24784a', '#50cd64', '#d7ff96']], ['rift', 'Rift weight', ['unlikely', 'likely'], ['#281a1e', '#8c2832', '#f07828', '#ffe68c']]];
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
  if (s !== S) return; lockIcon(); if (s.secret && (I.active || I.queue.length)) I.sync(); if (!U.key && LOCKED.some(l => l[0] === WM.extra)) WM.extra = null; if (open === 'uniques') show('uniques'); redraw();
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
  add(b, h('p', {class: 'kind'}, 'Estimates'), extraButtons(LOCKED.map(l => [l[0], l[1], S.secret.samples[l[0]]]), again), now && seeThrough('locked'), now && legend(now[3], now[2]));
  const tick = (id, name) => h('label', {class: 'tick'}, h('input', {type: 'checkbox', checked: WM.on[id], onchange: e => WM.turn(id, e.target.checked)}), h('span', {}, name));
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
