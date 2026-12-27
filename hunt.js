// The shared part of the locked tab: searches with zones, spawn timers, slaying history. Saved in the Google Sheet through SiteSync.gs.
const I = {rows: new Map(), queue: [], active: store.get('search', null), name: store.get('name', ''), stats: null, state: '', part: store.get('part', 'maps')};
const MARKS = {searching: ['Being searched', '#ffb02e'], done: ['Searched', '#35c46a'], found: ['Unique found', '#ff4d5e']};
const rowKey = r => r.id + '|' + r.zone;
const fromRow = r => ({changed: Date.parse(r[0]) || 0, server: String(r[1]), id: String(r[2]), name: String(r[3]), zone: String(r[4]), state: String(r[5]), by: String(r[6]), note: String(r[7])});
const put = r => { const o = I.rows.get(rowKey(r)); if (!o || o.changed <= r.changed) I.rows.set(rowKey(r), r); };
const keep = () => { store.set('searches', [...I.rows.values()]); store.set('queue', I.queue); };
for (const r of store.get('searches', []) || []) if (r && r.id) put(r); I.queue = (store.get('queue', []) || []).filter(r => r && r.id);
async function call(body) {
  const url = S.secret && S.secret.sync; if (!url) throw new Error('none');
  I.proof = I.proof || [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('wurm-sync:' + text64(U.key))))].map(b => b.toString(16).padStart(2, '0')).join('');
  const r = await fetch(url, {method: 'POST', body: JSON.stringify({proof: I.proof, ...body}), redirect: 'follow', credentials: 'omit'}); const a = await r.json(); if (a.error) throw new Error(a.error); return a;
}
// sends what is waiting, else only fetches. What others did meanwhile comes back in the same answer.
I.sync = async () => {
  if (I.busy || !S || !S.secret) return; I.busy = true; const sent = I.queue.slice(0, 200), before = I.state;
  try {
    const a = await call(sent.length ? {do: 'save', items: sent} : {do: 'progress'}); if (!U.key) return;
    I.queue = I.queue.filter(r => !sent.includes(r)); I.rows = new Map(a.rows.map(fromRow).map(r => [rowKey(r), r])); I.queue.forEach(put); I.state = 'ok'; keep();
  } catch (e) { I.state = e.message === 'none' ? 'none' : e.message === 'password' ? 'password' : 'off'; } finally { I.busy = false; }
  if (I.state === 'ok' && I.queue.length) return I.sync(); I.refresh(before !== I.state);
};
I.read = async () => { if (I.reading || !S || !S.secret || !U.key) return; I.reading = true; try { const a = await call({do: 'stats'}); I.stats = a.stats; I.statsAt = Date.now(); I.noStats = ''; } catch (e) { I.noStats = e.message === 'none' ? 'none' : 'off'; } I.reading = false; if (open === 'uniques' && I.part === 'spawns') show('uniques'); };
I.change = (r, o) => { const n = {...r, ...o, by: I.name, changed: Date.now()}; I.rows.set(rowKey(n), n); I.queue = [...I.queue.filter(q => rowKey(q) !== rowKey(n)), n]; keep(); I.sync(); I.refresh(true); if (R.on && R.goal && R.goal.list && !R.goal.walk) R.go(false); };
I.refresh = () => { redraw(); I.again(); if (open === 'uniques' && I.part === 'searches' && !($('#panel').contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) { const y = $('#panel').scrollTop; show('uniques'); $('#panel').scrollTop = y; } };
I.lock = () => { I.walk(null); I.rows.clear(); I.queue = []; I.stats = null; I.proof = null; I.active = null; for (const n of ['searches', 'queue', 'search']) store.set(n, null); if (R.goal && R.goal.list) R.stop(); };
setInterval(() => { if (document.hidden || !S || !S.secret) return; if (I.queue.length || I.now() || open === 'uniques' && I.part === 'searches') I.sync(); }, 40000);
addEventListener('online', () => I.sync());

const searches = () => [...I.rows.values()].filter(r => !r.zone && r.state !== 'deleted');
I.now = () => S && S.secret && searches().find(r => r.id === I.active && r.server === S.id);
const markOf = (s, zone) => { const r = I.rows.get(s.id + '|' + zone); return r && MARKS[r.state] ? r : null; };
// climbing zones: only on foot, optional, named with a letter from the end of the alphabet (ClimbZones.py)
const onFoot = id => /[m-z]$/.test(id);
const count = (s, state, foot = false) => [...I.rows.values()].filter(r => r.id === s.id && r.zone && r.state === state && onFoot(r.zone) === foot).length;
const pick = s => { I.active = s ? s.id : null; store.set('search', I.active); if (R.goal && R.goal.list) R.stop(); };
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 1 ? 'now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const named = then => { if (I.name) return true; const i = h('input', {type: 'text', maxLength: 30, 'aria-label': 'Your name'}); I.ask(i, () => { const v = i.value.trim(); if (!v) return i.focus(); I.name = v; store.set('name', v); then(); }); return false; };
I.ask = (i, ok) => { const body = $('#cardBody'), old = !$('#card').hidden, at = old ? WM.cardAt : [cx, cy], go = button('Save', ok, 'main'); i.onkeydown = e => { if (e.key === 'Enter') ok(); }; popup(at, 'Your name', 'So others see who searches what', i, h('div', {class: 'row'}, go)); i.focus(); };

// ---------- zones on the map ----------
const inZone = (z, x, y) => { let c = false; for (const p of z.shape) for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
I.click = (x, y) => { const s = I.now(); if (!s) return false; const at = S.secret.zones.filter(q => inZone(q, x, y)), z = at.find(q => q.foot) || at[0]; if (!z) return false; I.pop(s, z); return true; };
I.pop = (s, z) => {
  const m = markOf(s, z.id), base = I.rows.get(s.id + '|' + z.id) || {server: s.server, id: s.id, name: s.name, zone: z.id, note: ''}, note = h('input', {type: 'text', maxLength: 200, value: m ? m.note : '', placeholder: 'Note', 'aria-label': 'Note'});
  const set = state => { if (!named(() => I.pop(s, z))) return; if ((state === 'done' || state === 'found') && R.on && R.goal && R.goal.list) { const i = R.stops.findIndex(o => o.name === z.id), l = R.goal.walk && R.legs[i], p = l && l.parts.length && l.parts[l.parts.length - 1].pts; R.me[S.id] = p ? p[p.length - 1] : [z.x, z.y]; store.set('me', R.me); } I.change(base, {state, name: s.name, note: state ? note.value : ''}); if (state === 'searching') I.pop(s, z); else closeCard(); };
  I.zone = z.id; popup([z.x, z.y], z.foot ? `${z.id}, climb` : z.id, s.name, m && h('p', {}, h('span', {class: 'gem', style: `background:${MARKS[m.state][1]};color:#101820`}, MARKS[m.state][0]), ` ${m.by}, ${ago(m.changed)}`),
    h('table', {}, h('tbody', {}, h('tr', {}, h('th', {}, 'Easily Missed'), h('td', {}, pct(any(z.left)))), h('tr', {}, h('th', {}, 'Spawn weight'), h('td', {}, pct(any(z.spawn)))), h('tr', {}, h('th', {}, 'Ground'), h('td', {}, z.foot ? 'too steep to ride' : z.hard < 1.2 ? 'easy' : z.hard < 1.6 ? 'mixed' : 'hard')))),
    s.state === 'open' && [note, h('div', {class: 'row'}, m && m.state === 'searching' ? button('Searched', () => set('done'), 'main') : button(m ? 'Search again' : 'I search this', () => set('searching'), 'main'), !(m && m.state !== 'searching') && !(m && m.state === 'searching') && button('Searched', () => set('done')), button('Found one', () => set('found')), m && button('Clear', () => set('')))],
    h('div', {class: 'row'}, button('Route here', () => R.start({at: [z.x, z.y], name: z.id, what: ''}))));
};
function zonesOnMap(st) {
  const s = I.now(); if (!s) return; const line = c => { g.beginPath(); for (const p of c) { p.forEach(([x, y], i) => i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.closePath(); } }; g.lineJoin = 'round';
  for (const z of S.secret.zones) {
    const m = markOf(s, z.id), c = m && MARKS[m.state][1];
    if (z.foot && !m) { if (k > .1) { line(z.shape); g.setLineDash([4, 4]); g.lineWidth = 1.4; g.strokeStyle = st.ink; g.globalAlpha = .6; g.stroke(); g.setLineDash([]); g.globalAlpha = 1; } continue; }
    line(z.shape); if (m) { g.fillStyle = c; g.globalAlpha = m.state === 'done' ? .34 : .42; g.fill('evenodd'); g.globalAlpha = 1; }
    g.lineWidth = 4; g.strokeStyle = st.halo; g.globalAlpha = .7; g.stroke(); g.globalAlpha = 1; g.lineWidth = m && m.state !== 'done' ? 2.6 : 1.6; g.strokeStyle = m ? tone(c) : st.ink; g.stroke();
  }
  for (const z of S.secret.zones) { const w = Math.sqrt(z.tiles) * k; if (w < 26) continue; const m = markOf(s, z.id), X = sx(z.x), Y = sy(z.y); label(z.id, X, Y, Math.max(11, Math.min(18, w * .22)), st.ink, 'center', 600); if (m && w > 90) label(m.state === 'searching' ? m.by : m.state === 'found' ? 'Unique found' : m.by, X, Y + 17, 12, st.ink, 'center'); }
  g.lineJoin = 'miter';
}

// ---------- panel: searches ----------
// the nearest free zones; the route puts them in the best order
const free = s => { const at = R.me[S.id] || [cx, cy]; return S.secret.zones.filter(z => !z.foot && !markOf(s, z.id)).map(z => [Math.hypot(z.x - at[0], z.y - at[1]), z]).sort((a, b) => a[0] - b[0]).slice(0, 5).map(([, z]) => ({at: [z.x, z.y], name: z.id, what: '', colour: ''})); };
// the autorouter: one long walk through all easy zones that hang together. Zones that others took are left out, your own stay in.
const walkable = s => S.secret.zones.filter(z => { if (z.foot) return false; const m = markOf(s, z.id); return !m || m.state === 'searching' && m.by === I.name; });
const freeSign = s => walkable(s).map(z => z.id).join();
I.auto = store.get('auto', null); I.walk = id => { I.auto = id; store.set('auto', id); };
const walkGoal = () => ({walk: true, list: () => { const s = I.now(); if (!s) return []; I.walked = freeSign(s); const f = new Set(I.walked.split(',')); return I.walked ? S.secret.zones.filter(z => !z.foot).map(z => ({id: z.id, x: z.x, y: z.y, tiles: z.tiles, work: z.work, hard: z.hard, shape: z.shape, pockets: z.later.length, free: f.has(z.id)})) : []; }});
I.again = () => { const s = I.now(); if (!s || I.auto !== s.id || s.state !== 'open') return; if (!R.on) { if (R.me[S.id] && !R.next) { R.goal = walkGoal(); R.go(false); } } else if (R.goal && R.goal.walk && freeSign(s) !== I.walked) R.go(false); };
I.go = id => { const s = I.now(), z = S.secret.zones.find(q => q.id === id); if (s && z) { fly(z.x, z.y, Math.max(k, .5)); I.pop(s, z); } };
const link = () => I.state === 'ok' ? '' : h('p', {class: 'warn'}, I.state === 'none' ? 'Not shared yet: the sheet is not connected. Marks stay in this browser.' : I.state === 'password' ? 'The sheet does not accept this password.' : I.state === 'off' ? 'No answer from the sheet. Changes are kept and sent later.' : 'Connecting');
I.searches = b => {
  const name = h('input', {type: 'text', maxLength: 60, placeholder: 'Name of the search', 'aria-label': 'Name of the search'}), ids = Object.keys(SERVER_NAMES).sort((a, c) => (c === S.id) - (a === S.id));
  const start = () => { if (!named(() => { closeCard(); start(); })) return; const s = {server: S.id, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: name.value.trim() || `${S.name} ${new Date().toLocaleDateString()}`, zone: '', state: 'open', note: ''}; pick(s); document.activeElement.blur(); I.change(s, {}); overview(); };
  add(b, link(), h('div', {class: 'row'}, name, button('Start search', start, 'main')));
  for (const id of ids) {
    const list = searches().filter(r => r.server === id).sort((a, c) => (c.state === 'open') - (a.state === 'open') || c.changed - a.changed); if (!list.length) continue;
    add(b, h('h3', {}, SERVER_NAMES[id].name), ...list.map(s => {
      const on = s.id === I.active && id === S.id, all = id === S.id ? S.secret.zones.filter(z => !z.foot).length : 0, climbs = id === S.id ? S.secret.zones.filter(z => z.foot).sort((a, c) => c.left - a.left) : [], open2 = climbs.filter(z => !markOf(s, z.id)), done = count(s, 'done') + count(s, 'found'), busy = [...I.rows.values()].filter(r => r.id === s.id && r.state === 'searching'); let sure = false;
      const del = button('Delete', () => { if (!sure) { sure = true; del.textContent = 'Really delete?'; return; } if (on) pick(null); I.change(s, {state: 'deleted'}); });
      return h('div', {class: 'maprow' + (on ? ' open' : '')}, h('button', {type: 'button', 'aria-expanded': String(on), onclick: () => { const go = () => { pick(s); overview(); show('uniques'); }; if (on) { pick(null); show('uniques'); } else if (id === S.id) go(); else { pick(s); visit(id, () => { home(); }); } }}, h('span', {}, s.name), h('span', {class: 'dim'}, s.state === 'closed' ? 'closed' : all ? `${done} of ${all}` : `${done} done`)),
        on && [h('div', {class: 'bar'}, ['done', 'found', 'searching'].map(m => h('i', {style: `width:${count(s, m) / all * 100}%;background:${MARKS[m][1]}`}))), ...busy.map(r => h('button', {type: 'button', class: 'plain', onclick: () => { const z = S.secret.zones.find(q => q.id === r.zone); if (z) { fly(z.x, z.y, Math.max(k, .5)); I.pop(s, z); } }}, `${r.zone}: ${r.by}, ${ago(r.changed)}`)),
          h('div', {class: 'row'}, s.state === 'open' && button(I.auto === s.id ? 'Autoroute on' : 'Autoroute off', () => { if (I.auto === s.id) { I.walk(null); if (R.goal && R.goal.walk) R.stop(); } else { I.walk(s.id); R.start(walkGoal()); } if (open === 'uniques') show('uniques'); }, I.auto === s.id ? 'on' : ''), s.state === 'open' && free(s).length > 0 && button('Route to free zones', () => R.start({list: () => { const q = I.now(); return q ? free(q) : []; }}), 'main'), button(s.state === 'open' ? 'Close search' : 'Open again', () => named(() => show('uniques')) && (on && R.goal && R.goal.walk && (I.walk(null), R.stop()), true) && I.change(s, {state: s.state === 'open' ? 'closed' : 'open'})), del),
          climbs.length > 0 && h('details', {}, h('summary', {}, `Climbing zones, optional: ${climbs.length - open2.length} of ${climbs.length}`), h('p', {class: 'note'}, 'Too steep to ride and out of sight from the saddle. Most likely hiding places first.'), h('div', {class: 'later'}, open2.map(z => button(z.id, () => I.go(z.id), 'plain'))))]);
    }));
  }
  add(b, h('p', {class: 'note', style: 'margin-top:14px'}, 'Every zone is about the same work and can be searched from a horse. Dashed: climbing zones, only on foot.'), I.name && h('p', {class: 'note'}, `You are ${I.name}. `, button('Change', () => { I.name = ''; named(() => { closeCard(); show('uniques'); }); }, 'plain')));
};
const overview = () => fit(S.size / 4, S.size / 4, S.size * .75, S.size * .75, .9);

// ---------- panel: spawns ----------
const TYPES = ['black dragon hatchling', 'blue dragon hatchling', 'green dragon hatchling', 'red dragon hatchling', 'white dragon hatchling', 'black dragon', 'blue dragon', 'green dragon', 'red dragon', 'white dragon', 'forest giant', 'goblin leader', 'kyklops', 'troll king'];
// the next rolls: every so many hours of uptime since the restart
function rolls(v, rule, n, now = Date.now()) {
  if (!v || !v.up) return []; const {read, real, official} = v.up, rate = rule.counter && official && real ? official / real : 1, up = (rule.counter && official ? official : real) + (now - read) / 36e5 * rate, out = []; let next = Math.floor(up / rule.hours) + 1; for (let i = 0; i < n; i++) out.push(now + ((next + i) * rule.hours - up) / rate * 36e5); return out;
}
const span = ms => { const s = Math.max(0, Math.round(ms / 1000)), p = v => String(v).padStart(2, '0'); return `${s / 3600 | 0}:${p(s / 60 % 60 | 0)}:${p(s % 60)}`; };
const DAY = 864e5, dayOf = s => Date.parse(s + 'T00:00:00Z'), today = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }, dated = s => s ? new Date(dayOf(s)).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'}) : '–', full = s => new Date(dayOf(s)).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
const whole = v => typeof v === 'number' ? Math.round(v * 100) + '%' : String(v).replace(' alive', '');
I.spawns = b => {
  const t = I.stats; if (!t) { add(b, h('p', {class: 'kind'}, I.noStats === 'none' ? 'The sheet is not connected yet.' : I.noStats ? 'No answer from the sheet.' : 'Loading'), I.noStats === 'off' && button('Try again', () => { I.noStats = ''; I.read(); show('uniques'); })); if (!I.noStats) I.read(); return; }
  if (Date.now() - I.statsAt > 6e5) I.read();
  const list = Object.keys(t.servers).filter(s => SERVER_NAMES[s]).sort((a, c) => (rolls(t.servers[a], t.rule, 1)[0] || 1e15) - (rolls(t.servers[c], t.rule, 1)[0] || 1e15));
  add(b, h('table', {class: 'spawns'}, h('thead', {}, h('tr', {}, h('th', {}, 'Server'), h('th', {}, 'Next tick'), h('th', {}, 'One up'), h('th', {}, 'Next spawn'))), h('tbody', {}, list.map(s => { const v = t.servers[s], r = rolls(v, t.rule, 1)[0]; return h('tr', {class: s === S.id ? 'here' : ''}, h('th', {}, h('button', {type: 'button', class: 'plain', onclick: () => visit(s)}, SERVER_NAMES[s].name)), h('td', {'data-roll': s}, r ? span(r - Date.now()) : '–'), h('td', {}, v.next ? whole(v.next.up) : '–'), h('td', {}, v.next ? dated(v.next.middle) : '–')); }))));
  const v = t.servers[S.id], kills = v.kills, next = rolls(v, t.rule, 3), last = kills[kills.length - 1], gaps = kills.slice(1).map((q, i) => (dayOf(q[0]) - dayOf(kills[i][0])) / DAY), line = (a, c) => c && [h('dt', {}, a), h('dd', {}, c)], year = kills.filter(q => dayOf(q[0]) > today() - 365 * DAY).length;
  add(b, h('h3', {}, S.name), h('dl', {}, line('Ticks', next.map(d => new Date(d).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})).join(', ')), line('Chance per tick', v.chance && (v.chance * 100).toFixed(1) + '%'), line('Up since restart', v.up && `${((v.up.real + (Date.now() - v.up.read) / 36e5) / 24).toFixed(1)} days`), line('Next spawn', v.next && `${dated(v.next.early)} to ${dated(v.next.late)}`), line('Last slaying', last && `${full(last[0])}, ${Math.round((today() - dayOf(last[0])) / DAY)} days ago`), line('Slain in a year', String(year)), gaps.length > 4 && line('Days between', `${Math.round(gaps.reduce((a, c) => a + c, 0) / gaps.length)} on average`), S.id === 'xanadu' && t.alive && line('Alive', `about ${Math.round(t.alive.best)} (${Math.round(t.alive.low)} to ${Math.round(t.alive.high)})`)));
  if (v.up && Date.now() - v.up.read > 1.5 * DAY) add(b, h('p', {class: 'warn'}, `Uptime last read ${ago(v.up.read)}. A restart since then is not known.`));
  add(b, h('p', {class: 'note'}, 'Tick times and spawn dates are a player theory.'));
  if (!kills.length) return;
  const now = new Date(), months = [...Array(12)].map((_, i) => new Date(Date.UTC(now.getFullYear(), now.getMonth() - 11 + i, 1))), per = months.map(m => kills.filter(q => q[0].slice(0, 7) === m.toISOString().slice(0, 7)).length), top = Math.max(1, ...per);
  add(b, h('h3', {}, 'Slayings per month'), h('div', {class: 'months'}, per.map((n, i) => h('span', {title: `${months[i].toLocaleDateString('en-GB', {month: 'long', year: 'numeric', timeZone: 'UTC'})}: ${n}`}, h('b', {}, n || ''), h('i', {style: `height:${n / top * 52}px`}), h('small', {}, months[i].toLocaleDateString('en-GB', {month: 'narrow', timeZone: 'UTC'}))))));
  const by = TYPES.map(n => [n, kills.filter(q => TYPES.find(y => q[1].toLowerCase().includes(y)) === n)]).filter(q => q[1].length).sort((a, c) => c[1].length - a[1].length);
  add(b, h('h3', {}, 'By unique'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Slain'), h('th', {}, 'Last'))), h('tbody', {}, by.map(([n, l]) => h('tr', {}, h('th', {}, n[0].toUpperCase() + n.slice(1)), h('td', {}, String(l.length)), h('td', {}, full(l[l.length - 1][0])))))));
  const old = [...kills].reverse(), rows = h('div', {class: 'past'}), more = n => { rows.replaceChildren(...old.slice(0, n).map(q => h('div', {}, h('span', {}, q[1], q[2] && h('small', {}, ' ' + q[2])), h('span', {class: 'dim'}, full(q[0]))))); if (old.length > n) rows.append(button(`All ${old.length}`, () => more(1e9))); }; more(10);
  add(b, h('h3', {}, 'Slaying history'), rows);
};
setInterval(() => { if (!I.stats) return; for (const e of document.querySelectorAll('[data-roll]')) { const r = rolls(I.stats.servers[e.dataset.roll], I.stats.rule, 1)[0]; if (r) e.textContent = span(r - Date.now()); } }, 1000);
