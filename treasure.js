// Treasure maps. Worked on the map itself: click the square the clue names, click what it means, and go on to the next clue.
// Saved only in this browser (localStorage), with export and import to a file.
// Known (Wurmpedia): number of steps and dig distance by quality. NOT known: how far away the next step is.
const TIERS = [{name: 'Novice', to: 29, steps: [2, 3], dig: 15}, {name: 'Challenging', to: 59, steps: [3, 5], dig: 10}, {name: 'Difficult', to: 100, steps: [4, 6], dig: 5}];
const tier = ql => TIERS.find(t => ql <= t.to) || TIERS[2];
// A GUESS in squares of the in-game map: from 1.5 at quality 1 up to 5 at quality 100. Replaced by logged steps once there are ENOUGH in a tier.
const guess = ql => 1.5 + 3.5 * ql / 100, ENOUGH = 5;
const VILLAGE = 60;           // tiles from the middle of a deed that count as near a village (our choice, the game's number is not known)
const AMBUSH = 45 * 60e3;
const RARITY = {common: {name: 'Common', colour: '#7d8794'}, rare: {name: 'Rare', colour: '#3b7df0'}, supreme: {name: 'Supreme', colour: '#0fa3b8'}, fantastic: {name: 'Fantastic', colour: '#c935d6'}};
const COLOURS = ['#ff5a4d', '#35b1ff', '#3ccf74', '#ffa526', '#b98bff', '#ff7ac2', '#1fd0c4', '#d9c62b'];
const CLUES = {x: 'X on a map', ruins: 'Old village', target: 'Tower or structure', '': 'Square known'};

const T = {maps: [], active: null, mode: null, body: null};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const num = (v, a, b) => typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : null;
const words = (v, n = 300) => typeof v === 'string' ? v.slice(0, n) : '';
// takes only what we know from a saved or imported map
function clean(m) {
  if (!m || typeof m !== 'object' || !Object.hasOwn(SERVER_NAMES, m.server)) return null;
  const top = SERVER_NAMES[m.server].size, spot = v => Array.isArray(v) && num(v[0], 0, top) !== null && num(v[1], 0, top) !== null ? [Math.round(num(v[0], 0, top)), Math.round(num(v[1], 0, top))] : null;
  if (!spot(m.found)) return null;
  return {id: words(m.id, 40) || uid(), server: m.server, name: words(m.name, 60), ql: num(m.ql, 1, 100) || 1, rarity: Object.hasOwn(RARITY, m.rarity) ? m.rarity : 'common', colour: COLOURS.includes(m.colour) ? m.colour : COLOURS[0], found: spot(m.found), closed: !!m.closed, made: num(m.made, 0, 1e14) || Date.now(), changed: num(m.changed, 0, 1e14) || 0,
    steps: (Array.isArray(m.steps) ? m.steps : []).slice(0, 12).filter(s => s && typeof s === 'object').map(s => ({id: words(s.id, 40) || uid(), clue: s.clue === 'challenge' ? 'target' : Object.hasOwn(CLUES, s.clue) ? s.clue : '', place: spot(s.place), hint: spot(s.hint) && num(s.hint[2], 1, 8192) ? [...spot(s.hint), Math.round(num(s.hint[2], 1, 8192))] : null, square: words(s.square, 4), target: words(s.target, 100), note: words(s.note), done: !!s.done, until: num(s.until, 0, 1e14) || 0, foes: num(s.foes, 0, 99)}))};
}
T.load = () => { const v = store.get('treasure', {}); T.maps = (Array.isArray(v && v.maps) ? v.maps : []).map(clean).filter(Boolean); if (!T.maps.some(m => m.id === T.active)) T.active = null; };
T.save = m => { if (m) m.changed = Date.now(); if (!store.set('treasure', {version: 2, maps: T.maps})) toast('This browser does not let the page save. Export your log before you close it.'); T.show(); R.sync(); redraw(); };
const choose = m => { T.active = m ? m.id : null; store.set('active', T.active); };
const title = m => m.name || `${tier(m.ql).name} map`;
const last = m => m.steps[m.steps.length - 1];

// ---------- distances ----------
// every step that was really found, measured both ways, in squares of the in-game map
function legs() {
  const out = [];
  for (const m of T.maps) { const cell = SERVER_NAMES[m.server].cell; let before = m.found; for (const s of m.steps) { if (!s.place) { before = null; continue; } const d = p => p ? Math.hypot(s.place[0] - p[0], s.place[1] - p[1]) / cell : null; if (s.done) out.push({tier: tier(m.ql).name, found: d(m.found), last: d(before)}); before = s.place; } }
  return out;
}
// where the clue AFTER the current one may lead. Only once the current clue has a place, and gone again when the next square is known.
function ahead(m) {
  const s = last(m); if (m.closed || !s || !s.place || m.steps.length >= tier(m.ql).steps[1]) return null;
  const l = legs().filter(q => q.tier === tier(m.ql).name), a = l.map(q => q.found), b = l.map(q => q.last).filter(v => v !== null);
  if (l.length < ENOUGH || b.length < ENOUGH) return {at: s.place, r: guess(m.ql), text: 'next clue, guess: within '};
  // it is not known if the game counts from the find spot or from the last step: take what fits the log more tightly
  return Math.max(...a) < Math.max(...b) ? {at: m.found, r: Math.max(...a), text: 'next clue, by your log: within '} : {at: s.place, r: Math.max(...b), text: 'next clue, by your log: within '};
}

// ---------- on the map ----------
const ring = (x, y, r, colour, dash, width = 2, fill = 0) => { g.beginPath(); g.arc(sx(x), sy(y), Math.max(r * k, 1), 0, 7); if (fill) { g.fillStyle = colour; g.globalAlpha = fill; g.fill(); } g.setLineDash(dash); g.strokeStyle = STYLES[look].halo; g.lineWidth = width + 2; g.globalAlpha = .5; g.stroke(); g.globalAlpha = 1; g.strokeStyle = colour; g.lineWidth = width; g.stroke(); g.setLineDash([]); };
const cross = (x, y, colour, r) => { const X = sx(x), Y = sy(y); g.lineCap = 'round'; for (const [c, w] of [[STYLES[look].halo, 7], [colour, 3.5]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(X - r, Y - r); g.lineTo(X + r, Y + r); g.moveTo(X + r, Y - r); g.lineTo(X - r, Y + r); g.stroke(); } g.lineCap = 'butt'; };
const clock = s => { const t = s.until - Date.now(); return t > 0 ? `${Math.floor(t / 60e3)}:${String(Math.floor(t / 1e3) % 60).padStart(2, '0')}` : ''; };
function drawMap(m, st) {
  const c = tone(m.colour), active = m.id === T.active, quiet = m.closed && !active, z = active && !quiet && ahead(m);
  if (z) { ring(...z.at, z.r * S.grid[2], c, [10, 7], 1.6, .07); label(z.text + z.r.toFixed(1) + ' squares', sx(z.at[0]), sy(z.at[1] - z.r * S.grid[2]) - 12, 13, c); }
  const path = [m.found, ...m.steps.map(s => s.place).filter(Boolean)];
  g.globalAlpha = quiet ? .5 : 1; g.lineJoin = 'round'; for (const [col, w] of [[st.halo, active ? 6 : 4.5], [c, active ? 3 : 2]]) { g.beginPath(); path.forEach((p, i) => i ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1]))); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
  m.steps.forEach((s, i) => {
    if (!s.done && s.hint) ring(s.hint[0], s.hint[1], s.hint[2], c, [], 1.6, .08);
    if (!s.place) return;
    if (!s.done && !m.closed && s.clue !== 'target') ring(...s.place, tier(m.ql).dig, c, [4, 4], 1.5, .14);
    const X = sx(s.place[0]), Y = sy(s.place[1]);
    if (s.done || m.closed) { g.beginPath(); g.arc(X, Y, active ? 9 : 7, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = st.halo; g.lineWidth = 2; g.stroke(); g.font = `700 ${active ? 12 : 10}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = st.halo; g.fillText(i + 1, X, Y + .5); }
    else { cross(...s.place, c, 8); label(String(i + 1), X + 16, Y - 12, 15, c, 'center', 700); }
    const t = s.until && clock(s); if (t) label(t, X, Y + 21, 13, c, 'center', 700);
    WM.hits.push({x: s.place[0], y: s.place[1], kind: 'step', o: s, map: m});
  });
  const X = sx(m.found[0]), Y = sy(m.found[1]), q = tone(RARITY[m.rarity].colour), e = active ? 7 : 5.5;
  g.fillStyle = m.rarity === 'common' ? st.halo : q; g.strokeStyle = c; g.lineWidth = 2.5; g.beginPath(); g.rect(X - e, Y - e, 2 * e, 2 * e); g.fill(); g.stroke();
  label(title(m), X + e + 7, Y, active ? 15 : 13, c, 'left', 600); g.globalAlpha = 1;
  WM.hits.push({x: m.found[0], y: m.found[1], kind: 'found', o: m, map: m});
}
WM.draws.push(st => {
  const mode = T.mode, mine = T.maps.filter(m => m.server === S.id);
  if (mode && mode.step) lookAt(mode, st);
  if (WM.on.treasure) for (const m of mine.sort((a, b) => (a.id === T.active) - (b.id === T.active))) if (!mode || m === mode.map) drawMap(m, st);
  if (mode && mode.type === 'square' && WM.pointer) { const q = gameSpot(gameSquare(...WM.pointer)); if (q) { g.fillStyle = tone(mode.map.colour); g.globalAlpha = .28; g.fillRect(sx(q.x), sy(q.y), q.w * k, q.w * k); g.globalAlpha = 1; } }
  if (mode && mode.from && WM.pointer) ring(...mode.from, Math.hypot(WM.pointer[0] - mode.from[0], WM.pointer[1] - mode.from[1]), tone(mode.map.colour), [], 2, .12);
});
// the square of the clue in the light, with every tower and structure in it
function lookAt(mode, st) {
  const a = area(mode), c = tone(mode.map.colour); if (!a) return; dimOutside(a.x, a.y, a.w, .55);
  if (mode.step.hint || mode.type === 'circle') { g.fillStyle = st.halo; g.globalAlpha = .45; g.beginPath(); for (const d of S.deeds) if (d[1] > a.x - VILLAGE && d[1] < a.x + a.w + VILLAGE && d[2] > a.y - VILLAGE && d[2] < a.y + a.w + VILLAGE) { g.moveTo(sx(d[1]), sy(d[2])); g.arc(sx(d[1]), sy(d[2]), VILLAGE * k, 0, 7); } g.fill(); g.globalAlpha = 1; }
  g.strokeStyle = c; g.lineWidth = 2.5; g.strokeRect(sx(a.x), sy(a.y), a.w * k, a.w * k);
  if (mode.type === 'circle' || mode.step.hint) return;
  for (const o of candidates(mode)) { const X = sx(o.x), Y = sy(o.y); g.beginPath(); g.arc(X, Y, 11, 0, 7); g.fillStyle = c; g.globalAlpha = o.near ? .18 : .35; g.fill(); g.globalAlpha = o.near ? .85 : 1; g.strokeStyle = c; g.lineWidth = o.near ? 1.8 : 3; g.stroke(); g.globalAlpha = 1; if (k <= 2 && (!o.near || k > 1.2))   /* closer in the map names them itself */ label(o.name, X, Y + 21, 13, o.near ? st.soft : st.ink); }
}
const area = mode => { const q = gameSpot(mode.step.square); return q && (mode.wide ? {x: q.x - q.w, y: q.y - q.w, w: q.w * 3} : q); };
function candidates(mode) {
  const a = area(mode); if (!a) return [];
  return [...S.towers.map(t => ({name: t[0], what: 'Guard tower', x: t[1], y: t[2]})), ...S.places.map(p => ({name: p[0], what: p[1], x: p[2], y: p[3]}))].filter(o => o.x >= a.x && o.y >= a.y && o.x < a.x + a.w && o.y < a.y + a.w)
    .map(o => { const d = nearest(S.deeds, o.x, o.y, 1, 2); return {...o, near: d && Math.hypot(d[1] - o.x, d[2] - o.y) <= VILLAGE ? d[0] : ''}; });
}

// ---------- working on the map ----------
const button = (text, onclick, cls = '') => h('button', {type: 'button', class: cls, onclick}, text);
function setMode(mode, text, ...extra) {
  T.mode = mode; WM.pointer = null; const b = $('#pick'); b.hidden = !mode; document.body.classList.toggle('aiming', !!mode); document.body.classList.toggle('framing', !!mode && mode.type === 'frame'); canvas.classList.toggle('aim', !!mode && mode.type !== 'frame');
  WM.grab = null; if (mode) { closeCard(); b.replaceChildren(h('b', {}, text), ...extra.filter(Boolean)); } redraw();
}
T.stop = () => { const plain = T.mode && T.mode.type === 'frame'; R.next = false; setMode(null); if (!plain) T.show(); };
function newMap(draft = {ql: '', name: '', rarity: 'common', colour: COLOURS.find(c => !T.maps.some(m => m.server === S.id && !m.closed && m.colour === c)) || COLOURS[T.maps.length % 8]}) {
  setMode({type: 'found', draft}, 'Click where you found the map', button('Cancel', T.stop));
}
function mapPop(d) {
  const old = T.maps.find(m => m.id === d.id), ql = h('input', {type: 'number', min: 1, max: 100, step: 'any', inputMode: 'decimal', value: d.ql, oninput: () => { d.ql = ql.value; }}), name = h('input', {type: 'text', maxLength: 60, value: d.name, placeholder: 'Optional', oninput: () => { d.name = name.value; }});
  const one = (list, key, make) => { const e = h('div', {class: 'pickers'}, list.map(v => { const b = make(v); b.setAttribute('aria-pressed', String(d[key] === v)); b.onclick = () => { d[key] = v; [...e.children].forEach(o => o.setAttribute('aria-pressed', String(o === b))); }; return b; })); return e; };
  popup(d.found, old ? 'Edit treasure map' : 'New treasure map', '', h('div', {class: 'pair'}, h('label', {class: 'field'}, h('span', {}, 'Quality'), ql), h('label', {class: 'field'}, h('span', {}, 'Name'), name)),
    one(Object.keys(RARITY), 'rarity', v => h('button', {type: 'button', style: `background:${RARITY[v].colour};color:#fff;border-color:transparent`}, RARITY[v].name)),
    h('div', {style: 'height:12px'}), one(COLOURS, 'colour', v => h('button', {type: 'button', class: 'c', style: `background:${v}`, 'aria-label': 'Colour ' + (COLOURS.indexOf(v) + 1)})),
    h('div', {class: 'row'}, button('Save', () => {
      const q = +d.ql; if (!(q >= 1 && q <= 100)) { toast('Type the quality of the map, 1 to 100.'); return ql.focus(); }
      const m = old ? Object.assign(old, {ql: q, name: d.name, rarity: d.rarity, colour: d.colour, found: d.found}) : clean({...d, ql: q, server: S.id, steps: []}); if (!old) T.maps.push(m); choose(m); WM.turn('treasure', true); closeCard(); T.save(m); if (!old) nextClue(m);
    }, 'main'), old && button('Move find spot', () => newMap(d))));
  if (!small()) ql.focus();
}
// first question of every clue: which square of the in-game map
function nextClue(m) {
  const s = last(m); if (s && !s.place) return look4(m, s); if (s && !s.done) { s.done = true; T.save(m); }
  choose(m); const i = h('input', {type: 'text', maxLength: 4, placeholder: 'N15', 'aria-label': 'Square', onkeydown: e => { if (e.key === 'Enter') { const q = gameSpot(i.value); q && q.x + q.w > 0 && q.y + q.w > 0 && q.x < S.size && q.y < S.size ? takeSquare(m, i.value.toUpperCase().replace(/[\s-]/g, '')) : toast('Squares look like N15.'); } }});
  setMode({type: 'square', map: m}, `Clue ${m.steps.length + 1}: which square?`, i, button('Cancel', T.stop));
  const z = ahead(m), r = z ? z.r * S.grid[2] : 0; if (z) fit(z.at[0] - r, z.at[1] - r, z.at[0] + r, z.at[1] + r, .8); else home();
}
function takeSquare(m, square, step) { if (step) Object.assign(step, {square, place: null, hint: null, clue: '', target: ''}); else { step = clean({...m, steps: [{square}]}).steps[0]; m.steps.push(step); } T.save(m); look4(m, step); }
// second question: what in that square
function look4(m, step, wide = false) {
  choose(m); const a = area({step, wide}); if (!a) { m.steps = m.steps.filter(s => s !== step); return nextClue(m); }
  setMode({type: 'look', map: m, step, wide}, `${step.square}: click the ${step.hint ? 'X' : 'tower, structure or X'}`, button(step.hint ? 'Redraw circle' : 'Draw the hint circle', () => circle(m, step, wide)), button(wide ? 'Only this square' : 'Squares around it', () => look4(m, step, !wide)),
    button('Other square', () => { m.steps = m.steps.filter(s => s !== step); T.save(m); nextClue(m); }), button('Later', T.stop));
  fit(a.x, a.y, a.x + a.w, a.y + a.w, .78); cy -= 28 / k; moved();
}
function circle(m, step, wide) {
  const mode = {type: 'circle', map: m, step, wide, from: null}; setMode(mode, 'Press in the middle of the circle and pull outwards', button('Back', () => look4(m, step, wide)));
  WM.grab = (x, y) => { mode.from = [x, y]; WM.pointer = [x, y]; return true; };
  WM.drop = (x, y) => { const r = Math.round(Math.hypot(x - mode.from[0], y - mode.from[1])); if (r < 3) { mode.from = null; return toast('Hold and pull to make the circle bigger.'); } step.hint = [Math.round(mode.from[0]), Math.round(mode.from[1]), r]; T.save(m); look4(m, step, wide); fit(step.hint[0] - r * 1.6, step.hint[1] - r * 1.6, step.hint[0] + r * 1.6, step.hint[1] + r * 1.6); };
}
// a click while one of these questions is open. Returns true when it was used.
T.click = (x, y, reach) => {
  if (framing()) return true;
  const mode = T.mode; if (!mode) return false; const p = [Math.round(x), Math.round(y)]; if (x < 0 || y < 0 || x >= S.size || y >= S.size) return true;
  if (mode.type === 'start') { setMode(null); R.here(p); }
  if (mode.type === 'found') { const d = {...mode.draft, found: p}; setMode(null); mapPop(d); }
  if (mode.type === 'square') { const q = gameSpot(gameSquare(x, y)); if (q) takeSquare(mode.map, gameSquare(x, y)); }
  if (mode.type === 'look') {
    const {map: m, step} = mode, set = (clue, place, target) => { Object.assign(step, {clue, place, target}); setMode(null); T.save(m); stepPop(m, step); };
    let o = null, d = reach / k; if (!step.hint) for (const c of candidates(mode)) { const e = Math.hypot(c.x - x, c.y - y); if (e < d) { d = e; o = c; } }
    if (o) popup([o.x, o.y], o.name, o.what, o.near && h('p', {class: 'note'}, `Close to ${o.near}, so less likely.`), h('div', {class: 'row'}, button('This is it', () => set('target', [o.x, o.y], `${o.name}, ${o.what.toLowerCase()}`), 'main')));
    else popup(p, 'What is here?', `${p[0]}, ${p[1]}`, h('div', {class: 'row'}, button('The X', () => set('x', p, ''), 'main'), button('Old village', () => set('ruins', p, ''))));
  }
  return true;
};
function stepPop(m, s) {
  choose(m); T.show(); redraw(); const i = m.steps.indexOf(s), t = tier(m.ql), end = i === m.steps.length - 1 && !m.closed, n = i + 1;
  const note = h('textarea', {rows: 2, maxLength: 300, value: s.note, placeholder: 'Note', 'aria-label': 'Note', onchange: () => { s.note = note.value; T.save(m); }});
  popup(s.place, s.target ? s.target.split(',')[0] : CLUES[s.clue], `${title(m)}, clue ${n} of ${t.steps.join('–')}`, end && s.clue !== 'target' && h('p', {}, `Dig within ${t.dig} tiles.`),
    end && h('div', {class: 'row'}, n < t.steps[1] && button('Found, next clue', () => nextClue(m), 'main'), n >= t.steps[0] && button('Treasure!', () => { s.done = true; m.closed = true; closeCard(); T.save(m); toast(`${title(m)} finished in ${n} steps.`); }, n >= t.steps[1] ? 'main' : '')),
    s.until ? h('div', {class: 'row', style: 'align-items:center'}, h('span', {class: 'timer', 'data-step': s.id}, clock(s) || 'Hidden again'), h('label', {class: 'head', style: 'align-items:center'}, 'Creatures left', h('input', {type: 'number', min: 0, max: 99, value: s.foes ?? '', style: 'width:64px', onchange: e => { s.foes = e.target.value === '' ? null : num(+e.target.value, 0, 99); T.save(m); }})), button('Stop', () => { s.until = 0; s.foes = null; T.save(m); stepPop(m, s); }, 'plain')) : end && h('div', {}, button('Ambush: start 45 minutes', () => { s.until = Date.now() + AMBUSH; T.save(m); stepPop(m, s); }, 'plain')),
    note, h('div', {class: 'row', style: 'gap:16px'}, end && button('Wrong spot', () => { Object.assign(s, {place: null, clue: '', target: '', done: false}); T.save(m); look4(m, s); }, 'plain'), button('Delete clue', () => { m.steps = m.steps.filter(o => o !== s); closeCard(); T.save(m); }, 'plain')));
}
T.open = hit => { if (hit.kind === 'step') return stepPop(hit.map, hit.o); choose(hit.map); T.show(); redraw(); mapCard(hit.map); };
function mapCard(m) { popup(m.found, title(m), `${m.rarity === 'common' ? '' : RARITY[m.rarity].name + ' '}${tier(m.ql).name.toLowerCase()} map, QL ${m.ql}`, h('div', {class: 'row'}, actions(m))); }
const actions = m => { let sure = false; const del = button('Delete', () => { if (!sure) { sure = true; del.textContent = 'Really delete?'; return; } T.maps = T.maps.filter(o => o !== m); choose(null); closeCard(); T.save(); }); return [m.closed ? button('Open again', () => { m.closed = false; T.save(m); closeCard(); }) : button(!m.steps.length ? 'First clue' : last(m).place ? 'Next clue' : `Solve ${last(m).square}`, () => nextClue(m), 'main'), button('Edit', () => mapPop({...m})), del]; };
setInterval(() => { let any = false; for (const m of T.maps) for (const s of m.steps) if (s.until && s.until > Date.now() - 2e3) { any = true; const e = document.querySelector(`[data-step="${CSS.escape(s.id)}"]`); if (e) e.textContent = clock(s) || 'Hidden again'; } if (any) redraw(); }, 1000);

// ---------- the panel ----------
T.show = () => {
  if (!T.body || !T.body.isConnected) return; const b = T.body, l = legs(), ids = Object.keys(SERVER_NAMES).sort((a, c) => (c === S.id) - (a === S.id));
  b.replaceChildren(h('h2', {}, 'Treasure maps'), h('div', {class: 'row'}, button('New treasure map', () => newMap(), 'main'), goals().length && button('Route through all', () => R.start(null))));
  for (const id of ids) {
    const list = T.maps.filter(m => m.server === id).sort((a, c) => a.closed - c.closed || c.made - a.made); if (!list.length) continue;
    add(b, h('h3', {}, SERVER_NAMES[id].name), ...list.map(m => { const open = m.id === T.active && id === S.id; return h('div', {class: 'maprow' + (open ? ' open' : '')}, h('button', {type: 'button', 'aria-expanded': String(open), onclick: () => { const go = () => { choose(m); see(m); T.show(); }; if (open) { choose(null); T.show(); redraw(); } else if (id === S.id) go(); else visit(id, go); }}, h('span', {class: 'dot', style: `background:${m.colour}`}), h('span', {}, title(m)), m.rarity !== 'common' && h('span', {class: 'gem', style: `background:${RARITY[m.rarity].colour}`}, RARITY[m.rarity].name), h('span', {class: 'dim'}, m.closed ? 'done' : `${m.steps.length} of ${tier(m.ql).steps.join('–')}`)), open && h('div', {class: 'row', style: 'margin:0'}, actions(m))); }));
  }
  if (!T.maps.length) add(b, h('p', {class: 'dim'}, 'No maps yet. They are saved in this browser.'));
  if (l.length) { const q = a => a.length ? a[a.length >> 1].toFixed(1) + ' / ' + a[a.length - 1].toFixed(1) : '–', sort = a => a.filter(v => v !== null).sort((x, y) => x - y); add(b, h('h3', {}, 'Squares between clues'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Middle / longest'), h('th', {}, 'From find spot'), h('th', {}, 'From last clue'))), h('tbody', {}, TIERS.map(t => { const o = l.filter(v => v.tier === t.name); return o.length ? h('tr', {}, h('th', {}, `${t.name} (${o.length})`), h('td', {}, q(sort(o.map(v => v.found)))), h('td', {}, q(sort(o.map(v => v.last))))) : ''; })))); }
  add(b, h('div', {class: 'row', style: 'margin-top:20px'}, button('Export', exportLog), button('Import', () => { const i = h('input', {type: 'file', accept: '.json,application/json', onchange: () => i.files[0] && i.files[0].text().then(importLog)}); i.click(); })));
};
function see(m) { const p = [m.found, ...m.steps.map(s => s.place).filter(Boolean)], z = ahead(m), r = z ? z.r * S.grid[2] : S.grid[2]; if (z) p.push([z.at[0] - r, z.at[1] - r], [z.at[0] + r, z.at[1] + r]); const X = p.map(q => q[0]), Y = p.map(q => q[1]); fit(Math.min(...X) - S.grid[2] / 3, Math.min(...Y) - S.grid[2] / 3, Math.max(...X) + S.grid[2] / 3, Math.max(...Y) + S.grid[2] / 3, .62); if (small()) { cy += H * .2 / k; moved(); } }

// ---------- file ----------
function exportLog() { const a = h('a', {href: URL.createObjectURL(new Blob([JSON.stringify({kind: 'wurm-map-log', version: 2, maps: T.maps, deeds: WM.marked}, null, 1)], {type: 'application/json'})), download: 'wurm-map-log.json'}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function importLog(text) {
  let v; try { v = JSON.parse(text); } catch (e) { return toast('That file is not a treasure log.'); }
  if (!v || !Array.isArray(v.maps)) return toast('That file is not a treasure log.');
  let added = 0, newer = 0; for (const m of v.maps.map(clean).filter(Boolean)) { const i = T.maps.findIndex(o => o.id === m.id); if (i < 0) { T.maps.push(m); added++; } else if (m.changed > T.maps[i].changed) { T.maps[i] = m; newer++; } }
  const marks = cleanMarks(v.deeds); for (const id in marks) WM.marked[id] = {...marks[id], ...WM.marked[id]}; store.set('deeds', WM.marked);
  T.save(); if (store.ok) toast(`${added} maps added, ${newer} updated.`);
}
T.importLog = importLog;
function cleanMarks(v) { const out = {}; if (v && typeof v === 'object') for (const id of Object.keys(SERVER_NAMES)) if (v[id] && typeof v[id] === 'object') { const e = Object.entries(v[id]).filter(([n, w]) => Object.hasOwn(OWN, w) && n !== '__proto__').slice(0, 2000); if (e.length) out[id] = Object.fromEntries(e); } return out; }
addEventListener('storage', e => { if (e.key === 'wurmmaps.treasure' && !T.mode) { T.load(); T.show(); redraw(); } });
