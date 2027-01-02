// Panels, theme, search, pop-ups and loading of a server.
const LAYERS = [['deeds', 'Deeds'], ['towers', 'Guard towers'], ['places', 'Colossi and mission structures'], ['lines', 'Bridges and tunnels'], ['grid', 'In-game map squares'], ['treasure', 'My treasure maps']];
const EXTRAS = [['height', 'Height', ['sea level', 'highest'], ['#3c8c5a', '#cdc878', '#965f3c', '#f5f0eb']], ['steep', 'Steepness', ['flat', 'steep'], ['#46aa50', '#ebc85a', '#783c28']], ['effort', 'Remoteness', ['easy to reach', 'hard to reach'], ['#1e2234', '#544896', '#bea5fa']], ['activity', 'Busy places', ['quiet', 'busy (estimate)'], ['#1c222c', '#1e6982', '#82e1eb']], ['trees', 'Forest', ['open', 'dense'], ['#282a24', '#3c7832', '#aaeb6e']]];
const SERVICES = {mail: 'mailbox', inn: 'inn', pub: 'pub', market: 'market', lib: 'altar of Libila', fo: 'altar of Fo', mag: 'altar of Magranon', vyn: 'altar of Vynora', church: 'church'};
WM.on = {deeds: true, towers: true, places: true, lines: true, grid: false, treasure: true, squares: true, found: false, valley: false, slope: false, ...store.get('layers', {})};
WM.many = true; WM.skin = store.get('skin', 'game') === 'map' ? 'map' : 'game'; WM.trees = store.get('trees', true); WM.see = {locked: true, extra: false, ...store.get('see', {})}; WM.extra = store.get('extra', null); WM.marked = cleanMarks(store.get('deeds', {}));
let open = null, toasting;
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toasting); toasting = setTimeout(() => { t.hidden = true; }, 5000); }

// ---------- servers ----------
const waiting = {};
WM.receive = d => {
  WM.servers[d.id] = d;
  // names of starter towns first, then villages with something to offer, then those far from others
  const lone = new Map(d.deeds.map(a => [a, Math.min(...d.deeds.map(b => a === b ? 1e9 : Math.hypot(a[1] - b[1], a[2] - b[2])))]));
  d.ranked = [...d.deeds].sort((a, b) => b[4] - a[4] || (b[3].length > 0) - (a[3].length > 0) || lone.get(b) - lone.get(a));
  (waiting[d.id] || []).forEach(f => f()); delete waiting[d.id];
};
function visit(id, then) {
  const go = () => { S = WM.servers[id]; cache.clear(); closeCard(); $('#look').hidden = true; if (WM.land && WM.land.ready) WM.land.leave(true); if (T.mode) setMode(null); if (R.on) R.stop(); R.next = false; $('#server').value = id; document.title = `${S.name}, Wurm wall maps`; store.set('server', id); then ? then() : home(); if (open) show(open); U.arrive(); };
  if (WM.servers[id]) return go();
  if (waiting[id]) return void (waiting[id] = [go]);
  waiting[id] = [go]; const s = h('script', {src: `data/${id}.js`, onerror: () => { delete waiting[id]; s.remove(); toast('That map could not be loaded. Check your connection and try again.'); if (S) $('#server').value = S.id; }}); document.head.append(s);
}

// ---------- theme, looks and layers ----------
// the poster follows the theme: Night in the dark, Ink in the light. The theme follows the system until it is switched by hand.
const dark = matchMedia('(prefers-color-scheme: dark)');
let theme = store.get('theme', 'system'), style = store.get('style', 'poster');
function paint() { const d = theme === 'system' ? dark.matches : theme === 'dark'; document.documentElement.dataset.theme = d ? 'dark' : 'light'; look = style === 'poster' ? (d ? 'night' : 'ink') : style; redraw(); }
function setTheme(v) { theme = v; store.set('theme', v); paint(); if (open === 'layers') show('layers'); }
function setLook(v) { style = v; store.set('style', v); paint(); }
function setExtra(v) { WM.extra = v; store.set('extra', v); redraw(); }
dark.onchange = () => { paint(); if (open === 'layers') show('layers'); };
WM.turn = (id, v) => { WM.on[id] = v; store.set('layers', WM.on); redraw(); };
const choice = (items, value, set) => { const e = h('div', {class: 'seg'}, items.map(([v, n]) => h('button', {type: 'button', 'aria-pressed': String(v === value), onclick: () => { [...e.children].forEach((c, i) => c.setAttribute('aria-pressed', String(items[i][0] === v))); set(v); }}, n))); return e; };
const SWATCH = {night: 'linear-gradient(115deg,#0c1526 38%,#6d86b3 38% 41%,#1d2b45 41% 68%,#ffd27a 68% 73%,#1d2b45 73%)', ink: 'linear-gradient(115deg,#c3cbce 38%,#4d5254 38% 41%,#f6f5f1 41% 68%,#1c1c1a 68% 73%,#f6f5f1 73%)', atlas: 'linear-gradient(115deg,#79b2ba 38%,#3b6f7a 38% 41%,#dde3c0 41% 68%,#a8382b 68% 73%,#b5c99b 73%)', real: 'linear-gradient(115deg,#3f4875 40%,#366503 40% 70%,#726e6b 70%)', lines: 'repeating-linear-gradient(115deg,#0000 0 6px,#000a 6px 7px),linear-gradient(115deg,#3f4875 40%,#366503 40% 70%,#726e6b 70%)'};
const legend = (c, ends) => h('div', {}, h('div', {class: 'ramp', style: `background:linear-gradient(90deg,${c.join()})`}), h('div', {class: 'ends'}, h('span', {}, ends[0]), h('span', {}, ends[1])));
const extraButtons = (list, then) => h('div', {class: 'looks'}, list.map(([id, name, src]) => h('button', {type: 'button', 'aria-pressed': String(WM.extra === id), onclick: () => { setExtra(WM.extra === id ? null : id); then(); }}, h('i', {style: `background:url("${src}")`}), name)));
const seeThrough = part => choice([[true, 'Overlay'], [false, 'Full']], WM.see[part], v => { WM.see[part] = v; store.set('see', WM.see); redraw(); });
function layersPanel(b) {
  const again = () => show('layers'), poster = document.documentElement.dataset.theme === 'dark' ? 'night' : 'ink', now = EXTRAS.find(e => e[0] === WM.extra), marks = Object.entries(WM.marked[S.id] || {});
  add(b, h('h2', {}, 'Map'), h('div', {class: 'looks'}, [['poster', 'Poster', poster], ['atlas', 'Atlas', 'atlas'], ['real', 'Real', 'real'], ['lines', 'Real + lines', 'lines']].map(([id, name, sw]) => h('button', {type: 'button', 'aria-pressed': String(id === style), onclick: () => { setLook(id); again(); }}, h('i', {style: `background:${SWATCH[sw]}`}), name))),
    choice([['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], theme, setTheme),
    LAND[S.id] && h('h3', {}, 'Ground in 3D'), LAND[S.id] && choice([['game', 'Like the game'], ['map', 'This map']], WM.skin, v => { WM.skin = v; store.set('skin', v); again(); redraw(); }), LAND[S.id] && WM.skin === 'game' && h('label', {class: 'tick'}, h('input', {type: 'checkbox', checked: WM.trees, onchange: e => { WM.trees = e.target.checked; store.set('trees', WM.trees); redraw(true); }}), h('span', {}, now || S.secret && (WM.extra || WM.on.valley || WM.on.slope) ? 'Trees (hidden under colour maps)' : 'Trees')),
    h('h3', {}, 'Extra maps'), extraButtons(EXTRAS.map(e => [e[0], e[1], `data/sample-${e[0]}.webp`]), again), now && seeThrough('extra'), now && legend(now[3], now[2]),
    h('h3', {}, 'Show'), ...LAYERS.map(([id, name]) => h('label', {class: 'tick'}, h('input', {type: 'checkbox', checked: WM.on[id], onchange: e => WM.turn(id, e.target.checked)}), h('span', {}, name))),
    marks.length ? h('h3', {}, 'Your deeds') : '', ...marks.map(([n, w]) => { const d = S.deeds.find(o => o[0] === n); return d ? h('div', {class: 'maprow'}, h('button', {type: 'button', onclick: () => { fly(d[1], d[2]); info(d[1], d[2], {kind: 'deed', o: d}); }}, h('span', {class: 'dot', style: `background:${OWN[w].colour}`}), h('span', {}, n), h('span', {class: 'dim'}, OWN[w].name))) : ''; }),
    h('p', {class: 'note', style: 'margin:18px 0 0'}, 'Deeds and towers: ', h('a', {href: 'https://www.wurmnode.com', target: '_blank', rel: 'noopener'}, 'WurmNode'), `. Map: official dump of ${S.dump}. Fan-made, not by Code Club AB.`));
}
function show(id) {
  const body = $('#panelBody'); open = id; body.replaceChildren(); $('#panel').hidden = !id; document.body.classList.toggle('side', !!id); T.body = null; if (id && small()) closeCard();
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.panel === id)));
  if (!id) return redraw();
  $('#panel').scrollTop = 0;
  if (id === 'layers') layersPanel(body); else if (id === 'uniques') U.panel(body); else { T.body = body; T.show(); }
  redraw();
}

// ---------- information ----------
const row = (a, b) => [h('dt', {}, a), h('dd', {}, b)];
function popup(at, title, kind, ...rest) { $('#cardBody').replaceChildren(h('h2', {}, title), kind ? h('p', {class: 'kind'}, kind) : '', landHere(at[0], at[1], 20) ? h('div', {class: 'row'}, h('button', {type: 'button', onclick: () => povFrom(at)}, 'View from here')) : '', ...rest.flat().filter(Boolean)); WM.cardAt = at; $('#card').hidden = false; $('#card').scrollTop = 0; if (small() && open) show(null); placeCard(); }
function closeCard() { $('#card').hidden = true; selected = null; redraw(); }
function around(x, y, not) {
  const d = nearest(S.deeds.filter(o => o !== not), x, y, 1, 2), t = nearest(S.towers.filter(o => o !== not), x, y, 1, 2), p = nearest(S.places.filter(o => o !== not), x, y, 2, 3), line = (o, a, b) => o && [h('dt', {}, h('button', {type: 'button', class: 'plain', style: 'text-align:left;padding:0;color:var(--ink)', onclick: () => { fly(o[a], o[b]); info(o[a], o[b], {kind: o === d ? 'deed' : o === t ? 'tower' : 'place', o}); }}, o[0])), h('dd', {}, away(x, y, o[a], o[b]))];
  return [h('h3', {}, 'Closest'), h('dl', {}, line(d, 1, 2), line(t, 1, 2), line(p, 2, 3))].map(e => e);
}
function chances(x, y) {
  const u = S.secret && {left: S.secret[U.kind('left')], spawn: S.secret[U.kind('spawn')], rift: S.secret.rift}, q = u && square(x, y), s = q && smallSquare(x, y); if (!q) return [];
  const line = (n, a, b) => h('tr', {}, h('th', {}, n), h('td', {}, pct(any(chance(u.left, a, b)))), h('td', {}, pct(any(chance(u.spawn, a, b)))), h('td', {}, pct(chance(u.rift, a, b))));
  return [h('h3', {}, 'Chances ', h('span', {class: 'est'}, 'Estimate')), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, `Any of ${S.living}`), h('th', {}, 'Missed'), h('th', {}, 'Spawn'), h('th', {}, 'Rift'))), h('tbody', {}, line(q.name, q), line(s.name, q, s))), U.ground(x, y)];
}
const spotOf = hit => hit.kind === 'place' ? [hit.o[2], hit.o[3]] : hit.kind === 'deed' || hit.kind === 'tower' ? [hit.o[1], hit.o[2]] : hit.kind === 'rift' ? [hit.o[0], hit.o[1]] : [hit.o.x, hit.o.y];
function info(x, y, hit) {
  if (hit && hit.map) { selected = null; return T.open(hit); }
  if (hit) [x, y] = spotOf(hit); x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= S.size || y >= S.size) return closeCard();
  selected = {x, y, o: hit && hit.o}; redraw(); const o = hit && hit.o, at = [x, y], where = `${x}, ${y} in ${gameSquare(x, y)}`;
  const name = !o ? `${x}, ${y}` : hit.kind === 'rift' ? 'Old rift' : o[0], link = h('div', {class: 'row'}, h('button', {type: 'button', onclick: () => R.start({at, name, what: ''})}, 'Route here'), h('button', {type: 'button', onclick: () => { closeCard(); R.here(at); if (landHere(...at)) lookAround(at); }}, 'I am here'), h('button', {type: 'button', onclick: () => { const u = location.href.split('#')[0] + `#${S.id}/${x}/${y}/${Math.max(k, 1.2).toFixed(2)}`; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Link copied.'), () => toast(u)); }}, 'Copy link'), k < 2 && h('button', {type: 'button', onclick: () => fly(x, y, 3)}, 'Zoom in'));
  if (!hit) return popup(at, gameSquare(x, y), `${x}, ${y}`, around(x, y), chances(x, y), link);
  if (hit.kind === 'deed') {
    const has = o[3].map(v => SERVICES[v]).filter(Boolean), mine = h('div', {class: 'pickers', style: 'margin:4px 0 12px'}, Object.entries(OWN).map(([id, w]) => h('button', {type: 'button', 'aria-pressed': String(WM.own(o) === id), style: WM.own(o) === id ? `background:${w.colour};color:#101820;border-color:transparent;font-weight:600` : '', onclick: () => { const all = WM.marked[S.id] || (WM.marked[S.id] = {}); if (all[o[0]] === id) delete all[o[0]]; else all[o[0]] = id; if (!store.set('deeds', WM.marked)) toast('This browser does not let the page save.'); info(x, y, hit); if (open === 'layers') show('layers'); }}, w.name)));
    return popup(at, o[0], (o[4] ? 'Starter town, ' : 'Deed, ') + where, mine, h('div', {class: 'row'}, h('button', {type: 'button', class: 'main', onclick: () => posterFor(o)}, 'Make a poster')), has.length && h('p', {}, 'Has: ' + has.join(', ') + '.'), around(x, y, o), chances(x, y), link);
  }
  if (hit.kind === 'tower') return popup(at, o[0], 'Guard tower, ' + where, around(x, y, o), chances(x, y), link);
  if (hit.kind === 'place') return popup(at, o[0], `${o[1]}, ${where}`, around(x, y, o), chances(x, y), link);
  if (hit.kind === 'rift') return popup(at, 'Old rift', where, h('p', {}, `Traced on the maps, ${o[2]}` + (o[3] === 'sure' ? '.' : ', less certain.')), chances(x, y));
}
WM.click = (x, y, hit, reach) => {
  $('#found').hidden = true;
  if (T.click(x, y, reach)) return;
  if (!hit && I.click(x, y)) return;
  info(x, y, hit);
};

// "I am here" where there is a 3D ground: a small offer to look around from that spot
function povFrom(at) { $('#look').hidden = true; loadLand(); const go = n => WM.land && WM.land.ready ? WM.land.stand(at) : n && setTimeout(go, 200, n - 1); go(150); }
function lookAround(at) { $('#look').hidden = false; $('#look button').onclick = () => povFrom(at); $('#look .close').onclick = () => { $('#look').hidden = true; }; }

WM.draws.push(pins);

// ---------- search ----------
function search() {
  const t = $('#find').value.trim().toLowerCase(), box = $('#found'); box.replaceChildren(); box.hidden = !t; if (!t || !S) return;
  const item = (name, what, go) => h('li', {}, h('button', {type: 'button', onclick: () => { box.hidden = true; $('#find').blur(); go(); }}, h('span', {}, name), h('small', {}, what)));
  const xy = /^(\d{1,4})[\s,]+(\d{1,4})$/.exec(t), list = [];
  if (xy && +xy[1] < S.size && +xy[2] < S.size) list.push(item(`Tile ${xy[1]}, ${xy[2]}`, 'Go there', () => { fly(+xy[1], +xy[2], Math.max(k, 2)); info(+xy[1], +xy[2]); }));
  const sq = gameSpot(t); if (sq && sq.x + sq.w > 0 && sq.y + sq.w > 0 && sq.x < S.size && sq.y < S.size) list.push(item(t.toUpperCase(), 'In-game map square', () => { WM.turn('grid', true); fly(sq.x + sq.w / 2, sq.y + sq.w / 2, Math.min(W, H) * .6 / sq.w); }));
  const cq = S.secret && /^([a-j])(10|[1-9])$/.exec(t); if (cq) { const z = zone(), x = z.lo + (cq[1].charCodeAt(0) - 96.5) * z.cell, y = z.lo + (cq[2] - .5) * z.cell; list.push(item(t.toUpperCase(), 'Chance square', () => { fly(x, y, Math.min(W, H) * .6 / z.cell); info(x, y); })); }
  const all = [...S.deeds.map(o => ['deed', o, o[1], o[2], 'Deed']), ...S.places.map(o => ['place', o, o[2], o[3], o[1]]), ...S.towers.map(o => ['tower', o, o[1], o[2], 'Guard tower'])].filter(a => a[1][0].toLowerCase().includes(t)).sort((a, b) => b[1][0].toLowerCase().startsWith(t) - a[1][0].toLowerCase().startsWith(t));
  for (const [kind, o, x, y, what] of all.slice(0, 12 - list.length)) list.push(item(o[0], what, () => { WM.turn(kind + 's', true); fly(x, y); info(x, y, {kind, o}); }));
  box.append(...list); if (!list.length) box.append(h('li', {}, h('p', {class: 'note'}, 'Nothing with that name here.')));
}

// ---------- start ----------
for (const [id, s] of Object.entries(SERVER_NAMES)) $('#server').append(h('option', {value: id}, s.name));
$('#server').onchange = e => visit(e.target.value);
$('#find').oninput = search; $('#find').onfocus = search;
$('#find').onkeydown = e => { if (e.key === 'Enter') { const b = $('#found button'); if (b) b.click(); } if (e.key === 'Escape') { $('#found').hidden = true; e.target.blur(); } };
document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => show(open === b.dataset.panel ? null : b.dataset.panel); });
$('#panel .close').onclick = () => show(null);
$('#card .close').onclick = closeCard;
$('#theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (in3D() && WM.land.standing()) WM.land.leave(); else if (T.mode) T.stop(); else closeCard(); });
document.querySelector('#rise').onclick = () => { WM.rise = !WM.rise; store.set('rise', WM.rise); shown3D(); redraw(); };
const shown3D = () => $('#rise').setAttribute('aria-pressed', String(WM.rise)); shown3D();
document.querySelectorAll('#zoom button[data-zoom]').forEach(b => { b.onclick = () => ({in: () => zoomTo((aim ? aim.k : k) * 1.8), out: () => zoomTo((aim ? aim.k : k) / 1.8), home})[b.dataset.zoom](); });
function fromLink() { const m = /^#([a-z]+)(?:\/(\d+)\/(\d+)\/([\d.]+))?/.exec(location.hash); if (!m || !SERVER_NAMES[m[1]]) return false; visit(m[1], m[2] ? () => { k = +m[4]; cx = +m[2]; cy = +m[3]; moved(); } : null); return true; }
addEventListener('hashchange', fromLink);
W = innerWidth; H = innerHeight; if (!['poster', 'atlas', 'real', 'lines'].includes(style)) style = 'poster'; paint(); T.active = store.get('active', null); T.load();
if (!fromLink()) { const s = store.get('server', 'xanadu'); visit(SERVER_NAMES[s] ? s : 'xanadu'); }
