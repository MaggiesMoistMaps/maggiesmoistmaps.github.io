// Finds the cheapest way over the map: roads first, round steep ground and water, over bridges and through tunnels.
// The search runs beside the page (a worker made from this very function, so it also works by double-click).
function pathFinder() {
  let N = 0, cost, water, links, C, lines, linked = null; const near = new Map(), walks = new Map();
  // cost per cell: 10 = highway; the higher the slower. 250 = water.
  function setup(m) { lines = m.lines; near.clear(); walks.clear(); linked = null; N = m.n; C = m.cell; cost = m.cost; water = new Uint8Array(N * N); for (let i = 0; i < cost.length; i++) water[i] = cost[i] === 250 ? 1 : 0;
    const end = (p, wet) => { const x = Math.min(N - 1, p[0] / C | 0), y = Math.min(N - 1, p[1] / C | 0); for (let r = 0; r < 6; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const a = x + i, b = y + j; if (Math.max(Math.abs(i), Math.abs(j)) === r && a >= 0 && b >= 0 && a < N && b < N && water[b * N + a] === wet) return b * N + a; } return y * N + x; };
    links = m.lines.map(([kind, ...pts]) => { const boat = kind === 'ship', len = pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0); return {kind, pts, len, boat, a: end(pts[0], +boat), b: end(pts[pts.length - 1], +boat), w: Math.max(50, Math.round(len / C * (boat ? 90 : 100)))}; }).filter(l => l.a !== l.b);
    RING = 1 << 16; for (const l of links) while (RING <= l.w) RING *= 2; }
  let RING;
  function search(from, goals, boat) {
    const total = N * N, dist = new Int32Array(total).fill(2147483647), prev = new Int32Array(total).fill(-1), via = new Map(), head = new Int32Array(RING).fill(-1);
    let cap = 1 << 20, node = new Int32Array(cap), next = new Int32Array(cap), free = -1, used = 0, waiting = 0;
    const price = v => water[v] ? boat ? 9 : 130 : cost[v];
    const push = (v, d) => { let e; if (free >= 0) { e = free; free = next[e]; } else { if (used === cap) { cap *= 2; const a = new Int32Array(cap), b = new Int32Array(cap); a.set(node); b.set(next); node = a; next = b; } e = used++; } node[e] = v; const s = d & RING - 1; next[e] = head[s]; head[s] = e; waiting++; };
    const doors = new Map(); links.forEach((l, i) => { if (l.boat && !boat) return; for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) { if (!doors.has(a)) doors.set(a, []); doors.get(a).push([b, l.w, i]); } });
    const door = new Uint8Array(total); for (const a of doors.keys()) door[a] = 1;
    const left = new Set(goals); dist[from] = 0; push(from, 0);
    for (let d = 0; waiting && left.size; d++) {
      const s = d & RING - 1;
      while (head[s] >= 0) {
        const e = head[s], u = node[e]; head[s] = next[e]; next[e] = free; free = e; waiting--;
        if (dist[u] !== d) continue; if (left.has(u)) { left.delete(u); if (!left.size) break; }
        const x = u % N, y = u / N | 0, c = price(u), wet = water[u];
        for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
          if (!i && !j || x + i < 0 || y + j < 0 || x + i >= N || y + j >= N) continue; const v = u + j * N + i; if (dist[v] <= d) continue;
          let w = (c + price(v)) * (i && j ? 7 : 5); if (boat && water[v] !== wet) w += 4000;      // getting in and out of the boat
          if (d + w < dist[v]) { dist[v] = d + w; prev[v] = u; if (door[v]) via.delete(v); push(v, d + w); }
        }
        if (door[u]) for (const [v, w, i] of doors.get(u)) if (d + w < dist[v]) { dist[v] = d + w; prev[v] = u; via.set(v, i); push(v, d + w); }
      }
    }
    return {dist, prev, via};
  }
  const step = (a, b, boat) => { // price of a straight line, or Infinity where it changes between land and water
    const ax = a % N, ay = a / N | 0, dx = b % N - ax, dy = (b / N | 0) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)), len = Math.hypot(dx, dy) / n * 10; let sum = 0; const price = v => water[v] ? boat ? 9 : 130 : cost[v];
    for (let i = 0; i <= n; i++) { const v = Math.round(ay + dy * i / n) * N + Math.round(ax + dx * i / n); if (water[v] !== water[a]) return Infinity; sum += price(v) * (i && i < n ? 1 : .5); } return sum * len;
  };
  // back from the goal to the start; then the stairs of the grid are pulled straight where that costs nothing
  function trace(r, from, goal, boat) {
    if (r.dist[goal] === 2147483647) return null; const parts = []; let run = [goal], u = goal;
    while (u !== from) { const p = r.prev[u], i = r.via.get(u); if (i !== undefined) { parts.push({cells: run.reverse()}); parts.push({link: i, back: links[i].a !== p}); run = [p]; } else run.push(p); u = p; }
    parts.push({cells: run.reverse()}); parts.reverse(); const out = []; let road = 0, wet = 0, len = 0;
    for (const p of parts) {
      if (p.link !== undefined) { const l = links[p.link]; out.push({kind: l.kind, pts: p.back ? [...l.pts].reverse() : l.pts}); len += l.len; road += l.len; continue; }
      const c = p.cells, keep = [c[0]]; let a = 0;
      for (let i = 1; i < c.length; i++) { const m = (Math.abs(c[i] % N - c[i - 1] % N) + Math.abs((c[i] / N | 0) - (c[i - 1] / N | 0)) > 1 ? 1.414 : 1) * C; len += m; if (water[c[i]]) wet += m; else if (cost[c[i]] < 15) road += m; }
      while (a < c.length - 1) { let best = a + 1, sum = r.dist[c[a]]; for (let j = a + 2; j < Math.min(c.length, a + 60); j++) { const line = step(c[a], c[j], boat); if (line <= (r.dist[c[j]] - sum) * 1.015 + 40) best = j; else if (line === Infinity) break; } keep.push(c[best]); a = best; }
      if (keep.length > 1) out.push({kind: 'way', pts: keep.map(v => [(v % N + .5) * C, ((v / N | 0) + .5) * C])});
    }
    return {parts: out, len, road, wet, cost: r.dist[goal]};
  }
  // nearest cell that is not water, for goals on the shore
  function ashore(v) { if (!water[v]) return v; const x = v % N, y = v / N | 0; for (let r = 1; r < 12; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = x + i, b = y + j; if (a >= 0 && b >= 0 && a < N && b < N && !water[b * N + a]) return b * N + a; } return v; }
  const cell = p => ashore(Math.min(N - 1, Math.max(0, p[1] / C | 0)) * N + Math.min(N - 1, Math.max(0, p[0] / C | 0)));
  // the best order for an open tour from place 0: exact up to 11 stops, by improving a good guess above that
  function order(D) {
    const n = D.length - 1; if (n < 2) return n ? [1] : [];
    if (n <= 11) {
      const full = 1 << n, best = new Float64Array(full * n).fill(Infinity), from = new Int8Array(full * n).fill(-1); for (let i = 0; i < n; i++) best[(1 << i) * n + i] = D[0][i + 1];
      for (let m = 1; m < full; m++) for (let i = 0; i < n; i++) { const v = best[m * n + i]; if (v === Infinity) continue; for (let j = 0; j < n; j++) { if (m >> j & 1) continue; const q = (m | 1 << j) * n + j, w = v + D[i + 1][j + 1]; if (w < best[q]) { best[q] = w; from[q] = i; } } }
      let m = full - 1, i = 0; for (let j = 1; j < n; j++) if (best[m * n + j] < best[m * n + i]) i = j; const o = []; while (i >= 0) { o.unshift(i + 1); const p = from[m * n + i]; m ^= 1 << i; i = p; } return o;
    }
    const length = o => o.reduce((s, v, i) => s + D[i ? o[i - 1] : 0][v], 0), o = [], left = new Set(D.keys()); left.delete(0); let at = 0; while (left.size) { let b = null; for (const v of left) if (b === null || D[at][v] < D[at][b]) b = v; o.push(b); left.delete(b); at = b; }
    let now = o, better = true; while (better) { better = false; for (let i = 0; i < n; i++) for (let j = i; j < n; j++) for (const t of [[...now.slice(0, i), ...now.slice(i, j + 1).reverse(), ...now.slice(j + 1)], (() => { const c = [...now], [v] = c.splice(i, 1); c.splice(j, 0, v); return c; })(), (() => { const c = [...now], [v] = c.splice(j, 1); c.splice(i, 0, v); return c; })()]) if (length(t) < length(now) - 1e-6) { now = t; better = true; } } return now;
  }
  function solve({places, boat}, tell) {
    const c = places.map(cell), n = c.length, D = c.map(() => Array(n).fill(0)), way = c.map(() => Array(n).fill(null));
    for (let i = 0; i < n - 1; i++) { const r = search(c[i], c.slice(i + 1), boat); for (let j = i + 1; j < n; j++) { const t = c[i] === c[j] ? {parts: [], len: 0, road: 0, wet: 0, cost: 0} : trace(r, c[i], c[j], boat); way[i][j] = t; D[i][j] = D[j][i] = t ? t.cost : 1e12; } if (tell) tell((i + 1) / (n - 1)); }
    const o = order(D), legs = []; let at = 0;
    for (const j of o) { let t = way[Math.min(at, j)][Math.max(at, j)]; if (t && at > j) t = {...t, parts: [...t.parts].reverse().map(p => ({kind: p.kind, pts: [...p.pts].reverse()}))}; legs.push(t); at = j; }
    return {order: o, legs};
  }

  // ---------- one long walk through easy zones that border each other ----------
  // a small map around some spots is enough for short ways, and much quicker than the whole server
  function around(p, pad) {
    const X = p.map(q => q[0] / C), Y = p.map(q => q[1] / C), x0 = Math.floor(Math.min(...X) - pad / C), y0 = Math.floor(Math.min(...Y) - pad / C), n = Math.ceil(Math.max(Math.max(...X) - x0, Math.max(...Y) - y0) + pad / C) + 1, part = new Uint8Array(n * n).fill(250);
    for (let y = Math.max(0, -y0); y < Math.min(n, N - y0); y++) { const a = Math.max(0, -x0), b = Math.min(n, N - x0); if (b > a) part.set(cost.subarray((y + y0) * N + x0 + a, (y + y0) * N + x0 + b), y * n + a); }
    const w = n * C, dx = x0 * C, dy = y0 * C, f = pathFinder(); f.setup({n, cell: C, cost: part, lines: lines.map(([kind, ...q]) => [kind, ...q.map(v => [v[0] - dx, v[1] - dy])]).filter(([, ...q]) => q.every(v => v[0] >= 0 && v[1] >= 0 && v[0] < w && v[1] < w))});
    return {from(a, goals) { const at = q => f.cell([q[0] - dx, q[1] - dy]), s = at(a), g = goals.map(at), r = f.search(s, g, false); return g.map(c => { if (c === s) return {parts: [], len: 0, road: 0, wet: 0, cost: 0}; const t = f.trace(r, s, c, false); return t && {...t, parts: t.parts.map(q => ({kind: q.kind, pts: q.pts.map(v => [v[0] + dx, v[1] + dy])}))}; }); }};
  }
  // the main ground of a zone as points, and the fewest spots from which nearly all of it is seen
  function spots(z, see) {
    if (near.has(z.id)) return near.get(z.id); const s = Math.max(8, Math.round(Math.sqrt(z.tiles) / 12)), all = new Map(); let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (const l of z.shape) for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const has = (x, y) => { let c = false; for (const p of z.shape) for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
    for (let b = Math.floor(y0 / s); b * s <= y1; b++) for (let a = Math.floor(x0 / s); a * s <= x1; a++) if (has((a + .5) * s, (b + .5) * s)) all.set(a + ',' + b, [(a + .5) * s, (b + .5) * s]);
    const groups = [], left = new Set(all.keys()); while (left.size) { const [k0] = left, q = [k0]; left.delete(k0); for (const k of q) { const [a, b] = k.split(',').map(Number); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = a + i + ',' + (b + j); if (left.delete(n)) q.push(n); } } groups.push(q.map(k => all.get(k))); }
    groups.sort((a, b) => b.length - a.length); const total = all.size, main = groups.filter((q, i) => !i || q.length > total * .2).flat(), small = groups.filter((q, i) => i && q.length <= total * .2).length;
    const price = p => cost[Math.min(N - 1, p[1] / C | 0) * N + Math.min(N - 1, p[0] / C | 0)], stand = main.filter(p => price(p) < 45), seen = new Uint8Array(main.length), out = []; let n = 0;
    while (stand.length && n < main.length * .9 && out.length < 8) { let best = null, most = 0; for (const p of stand) { let c = 0; for (let i = 0; i < main.length; i++) if (!seen[i] && Math.hypot(main[i][0] - p[0], main[i][1] - p[1]) <= see * .95) c++; if (c > most) { most = c; best = p; } } if (!best || most < main.length * .04) break; out.push(best); for (let i = 0; i < main.length; i++) if (!seen[i] && Math.hypot(main[i][0] - best[0], main[i][1] - best[1]) <= see * .95) { seen[i] = 1; n++; } }
    const v = {main, small, stops: out.length ? out : [[z.x, z.y]]}; near.set(z.id, v); return v;
  }
  function tour(D) { // open tour from 0; D symmetric
    const n = D.length, o = [0], left = new Set([...Array(n).keys()].slice(1)); while (left.size) { const a = o[o.length - 1]; let b = -1; for (const v of left) if (b < 0 || D[a][v] < D[a][b]) b = v; o.push(b); left.delete(b); }
    const d = (a, b) => a === undefined || b === undefined ? 0 : D[a][b]; let better = true, turns = 0;
    while (better && turns++ < 60) { better = false;
      for (let i = 1; i < n - 1; i++) for (let j = i + 1; j < n; j++) if (d(o[i - 1], o[j]) + d(o[i], o[j + 1]) < d(o[i - 1], o[i]) + d(o[j], o[j + 1]) - 1e-6) { for (let a = i, b = j; a < b; a++, b--) [o[a], o[b]] = [o[b], o[a]]; better = true; }
      for (let l = 1; l < 4; l++) for (let i = 1; i + l <= n; i++) { const gain = d(o[i - 1], o[i]) + d(o[i + l - 1], o[i + l]) - (o[i + l] === undefined ? 0 : d(o[i - 1], o[i + l])); let best = 1e-6, to = -1; for (let j = 0; j < n; j++) { if (j >= i - 1 && j < i + l) continue; const g = gain - (d(o[j], o[i]) + d(o[i + l - 1], o[j + 1]) - d(o[j], o[j + 1])); if (g > best) { best = g; to = j; } } if (to >= 0) { const part = o.splice(i, l); o.splice(to >= i ? to - l + 1 : to + 1, 0, ...part); better = true; } }
    } return o;
  }
  // zones: all of the server, free = may be visited. limit = ground up to this hard counts as easy
  function plan({zones, start, see, limit, before}) {
    const n = zones.length, side = Math.sqrt(zones.map(z => z.work).sort((a, b) => a - b)[n >> 1]), stand = zones.map(z => spots(z, see).stops[0]);
    if (!linked) { linked = zones.map(() => new Map()); for (let i = 0; i < n; i++) { const to = []; for (let j = i + 1; j < n; j++) if (Math.hypot(stand[i][0] - stand[j][0], stand[i][1] - stand[j][1]) < side * 2) to.push(j); if (to.length) around([stand[i], ...to.map(j => stand[j])], side * .4).from(stand[i], to.map(j => stand[j])).forEach((t, q) => { if (t && t.wet <= 8 && t.cost < side * 65 * 10 / C) { linked[i].set(to[q], t.cost); linked[to[q]].set(i, t.cost); } }); } }
    const easy = zones.map((z, i) => z.free && z.hard <= limit && i).filter(i => i !== false && i !== null), ok = new Set(easy);
    // shortest ways from zone to zone over the links; walking through a finished zone is fine, through a hard one too if the way itself is easy
    const D = easy.map(a => { const dist = new Float64Array(n).fill(Infinity), open = new Set([a]); dist[a] = 0; while (open.size) { let u = -1; for (const v of open) if (u < 0 || dist[v] < dist[u]) u = v; open.delete(u); for (const [v, w] of linked[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; open.add(v); } } return dist; });
    if (!easy.length) return {stops: [], legs: [], later: zones.filter(z => z.free).map(z => z.id), small: 0, covers: 0};
    // the group of linked zones to walk: nearby first, but not a tiny one when a big one is next door
    const groups = []; const had = new Set(); easy.forEach((a, i) => { if (had.has(a)) return; const g = easy.map((b, j) => D[i][b] < Infinity && j).filter(j => j !== false); g.forEach(j => had.add(easy[j])); const far = Math.min(...g.map(j => Math.hypot(stand[easy[j]][0] - start[0], stand[easy[j]][1] - start[1]))); groups.push({g, far}); });
    groups.sort((a, b) => a.far / Math.sqrt(a.g.length) - b.far / Math.sqrt(b.g.length)); const g = groups[0].g, first = g.map(j => Math.hypot(stand[easy[j]][0] - start[0], stand[easy[j]][1] - start[1]) / C * 260);
    const M = [[0, ...first], ...g.map((i, a) => [first[a], ...g.map(j => D[i][easy[j]])])], long = t => t.reduce((a, v, i) => a + (i ? M[t[i - 1]][v] : 0), 0); let t = tour(M);
    // keep the order already being walked unless a new one is clearly shorter
    if (before) { const at = new Map(g.map((j, a) => [zones[easy[j]].id, a + 1])), old = [0, ...before.map(id => at.get(id)).filter(Boolean)]; if (old.length === M.length && long(old) < long(t) * 1.1) t = old; }
    const o = t.slice(1).map(v => easy[g[v - 1]]);
    // through every zone past the spots from where it is seen
    const legs = [], stops = []; let at = start;
    o.forEach((z, i) => { let p = spots(zones[z], see).stops; const goal = o[i + 1] === undefined ? null : stand[o[i + 1]], d = (a, b) => b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; let best = null, low = Infinity; const go = (done, left, from, len) => { if (len >= low) return; if (!left.length) { const t = len + d(from, goal); if (t < low) { low = t; best = done; } return; } for (const v of left) go([...done, v], left.filter(q => q !== v), v, len + d(from, v)); }; go([], p, at, 0);
      const parts = []; let len = 0, wet = 0, road = 0; for (const v of best) { const key = at + '|' + v; if (!walks.has(key)) { const far = Math.hypot(at[0] - v[0], at[1] - v[1]) > side * 3; walks.set(key, far ? solve({places: [at, v], boat: false}).legs[0] : around([at, v], side * .6).from(at, [v])[0]); } const t = walks.get(key); if (t) { parts.push(...t.parts); len += t.len; wet += t.wet; road += t.road; } at = v; }
      legs.push({parts, len, wet, road}); stops.push({id: zones[z].id, at: best[0]}); });
    // how much of the easy ground lies within sight of the line that was really drawn
    const s = 32, bins = new Map(); let all = 0, seen = 0; for (const i of easy) for (const p of spots(zones[i], see).main) { all += zones[i].tiles / near.get(zones[i].id).main.length; const key = (p[0] / s | 0) + ',' + (p[1] / s | 0); if (!bins.has(key)) bins.set(key, []); bins.get(key).push([p, zones[i].tiles / near.get(zones[i].id).main.length, false]); }
    const look = (x, y) => { const r = Math.ceil(see / s); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) for (const q of bins.get(((x / s | 0) + a) + ',' + ((y / s | 0) + b)) || []) if (!q[2] && Math.hypot(q[0][0] - x, q[0][1] - y) <= see) { q[2] = true; seen += q[1]; } };
    for (const l of legs) for (const p of l.parts) if (p.kind !== 'tunnel') for (let i = 1; i < p.pts.length; i++) { const [a, b] = p.pts[i - 1], [c, d] = p.pts[i], m = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 10)); for (let q = 0; q <= m; q++) look(a + (c - a) * q / m, b + (d - b) * q / m); }
    const done = new Set(o); return {stops, legs, covers: all ? seen / all : 0, later: zones.filter((z, i) => z.free && !done.has(i)).map(z => z.id), small: zones.reduce((a, z) => a + (z.free ? z.pockets + spots(z, see).small : 0), 0)};
  }
  return {setup, solve, search, order, trace, cell, plan, tour};
}

// ---------- the route on the page ----------
// goal null = through all open treasure maps, otherwise one spot
const R = {on: false, goal: null, stops: [], legs: [], run: 0, ready: {}, wait: {}, boat: store.get('boat', false), me: store.get('me', {})};
WM.travel = (id, cell, data) => { const im = new Image(), w = R.wait[id]; delete R.wait[id]; im.onload = () => { const n = im.width, c = h('canvas', {width: n, height: n}), q = c.getContext('2d', {willReadFrequently: true}); q.drawImage(im, 0, 0); const d = q.getImageData(0, 0, n, n).data, cost = new Uint8Array(n * n); for (let i = 0; i < cost.length; i++) cost[i] = d[i * 4]; w[0]({n, cell, cost, lines: WM.servers[id].lines}); }; im.onerror = w[1]; im.src = 'data:image/webp;base64,' + data; };
const ground4 = id => R.ready[id] || (R.ready[id] = new Promise((yes, no) => { const s = h('script', {src: `data/${id}-travel.js`}); R.wait[id] = [yes, no]; s.onerror = no; document.head.append(s); }).catch(e => { delete R.ready[id]; delete R.wait[id]; throw e; }));
async function findWay(id, places, boat, plan) {
  const m = await ground4(id);
  if (R.worker === undefined) try { R.worker = new Worker(URL.createObjectURL(new Blob([`const F = (${pathFinder})(); onmessage = e => { const m = e.data; try { if (m.map) F.setup(m.map); postMessage({run: m.run, answer: m.plan ? F.plan(m.plan) : F.solve(m)}); } catch (x) { postMessage({run: m.run, error: String(x)}); } };`], {type: 'text/javascript'}))); R.jobs = new Map(); R.worker.onmessage = e => { const j = R.jobs.get(e.data.run); R.jobs.delete(e.data.run); if (e.data.error) j[1](new Error(e.data.error)); else j[0](e.data.answer); }; R.worker.onerror = () => { R.worker = null; R.has = null; for (const j of R.jobs.values()) j[1](new Error('worker')); R.jobs.clear(); }; } catch (e) { R.worker = null; }
  if (!R.worker) { if (R.has !== id) { R.finder = pathFinder(); R.finder.setup(m); R.has = id; } await new Promise(f => setTimeout(f, 30)); return plan ? R.finder.plan(plan) : R.finder.solve({places, boat}); }
  const run = ++R.count || (R.count = 1), map = R.has === id ? null : m; R.has = id; return new Promise((yes, no) => { R.jobs.set(run, [yes, no]); R.worker.postMessage({run, places, boat, map, plan}); }).catch(e => { if (e.message === 'worker') return findWay(id, places, boat, plan); throw e; });
}
// where each open treasure map wants you next: the place of the clue, else the middle of its hint or square
function goals() {
  const out = []; for (const m of T.maps) {
    const s = last(m); if (m.server !== S.id || m.closed || !s || s.done) continue; const q = gameSpot(s.square || ''), at = s.place || (s.hint ? [s.hint[0], s.hint[1]] : q && [q.x + q.w / 2, q.y + q.w / 2]); if (!at) continue;
    out.push({id: m.id, step: s.id, at: at.map(v => Math.max(0, Math.min(S.size - 1, Math.round(v)))), name: title(m), what: s.place ? `clue ${m.steps.length}` : `somewhere in ${s.square}`, colour: m.colour});
  } return out;
}
const sign = l => l.map(o => o.step + o.at).sort().join('|');
R.stop = () => { R.run++; R.on = false; R.stops = []; R.legs = []; $('#route').hidden = true; document.body.classList.remove('routing'); redraw(); };
R.ask = () => { if (small()) show(null); setMode({type: 'start'}, 'Click where you are', button('Cancel', T.stop)); };
R.here = p => { R.me[S.id] = p; store.set('me', R.me); if (R.on || R.next) { R.next = false; R.go(true); } else redraw(); };
R.start = goal => { if (!goal || !goal.walk) I.walk(null); R.goal = goal; closeCard(); if (R.me[S.id]) R.go(true); else { R.next = true; R.ask(); } };
R.go = async see => {
  const run = ++R.run, server = S, list = R.goal ? R.goal.list ? R.goal.list() : [R.goal] : goals(), from = R.me[S.id]; if (!list.length) { R.stop(); return toast(R.goal ? 'No free zone left.' : 'No open treasure map has a square or place yet.'); }
  R.on = true; R.sign = R.goal ? '' : sign(list); document.body.classList.add('routing'); const walk = R.goal && R.goal.walk; if (!walk || !R.stops.length) R.panel('Finding the way'); if (small() && (see || !walk)) show(null);
  if (walk) try {
    const a = await findWay(server.id, null, false, {zones: list, start: from, see: SEE, limit: 1.6, before: R.stops.map(o => o.name)}); if (run !== R.run || server !== S) return;
    R.stops = a.stops.map(o => ({at: o.at, name: o.id, what: ''})); R.legs = a.legs; R.from = from; R.walked = a; R.panel(a.stops.length ? '' : 'The easy ground is done.'); redraw(); if (see) R.fit(R.legs.slice(0, NEXT)); return;
  } catch (e) { if (run === R.run) { R.stop(); toast('The route could not be loaded. Check your connection and try again.'); } return; }
  try { const a = await findWay(server.id, [from, ...list.map(o => o.at)], R.boat); if (run !== R.run || server !== S) return; R.stops = a.order.map(i => list[i - 1]); R.legs = a.legs; R.from = from; R.panel(); redraw(); if (see) R.fit(R.legs); }
  catch (e) { if (run === R.run) { R.stop(); toast('The route could not be loaded. Check your connection and try again.'); } }
};
R.fit = list => { const p = list.flatMap(l => l ? l.parts.flatMap(q => q.pts) : []).concat(list === R.legs ? [R.from] : []); if (!p.length) return; let a = 1e9, b = 1e9, c = 0, d = 0; for (const [x, y] of p) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } const left = small() ? 20 : 340, right = small() ? 20 : document.body.classList.contains('side') ? 380 : 80, top = small() ? 80 : 40, low = small() ? H * .4 : 50; aim = null; k = Math.max(minK(), Math.min(3, (W - left - right) / (c - a + 30), (H - top - low) / (d - b + 30))); cx = (a + c) / 2 - (left - right) / 2 / k; cy = (b + d) / 2 - (top - low) / 2 / k; moved(); };
// a treasure map changed: carry on from the clue that was just found
R.sync = () => {
  if (!R.on || R.goal) return; const now = goals(); if (sign(now) === R.sign) return;
  for (const o of R.stops) { const m = T.maps.find(v => v.id === o.id), s = m && m.steps.find(v => v.id === o.step); if (s && s.done && s.place) { R.me[S.id] = s.place; store.set('me', R.me); } }
  if (now.length) R.go(false); else { R.run++; R.sign = ''; R.stops = []; R.legs = []; R.panel('No stop left. Pick the square of the next clue.'); redraw(); }
};
R.panel = text => {
  const b = $('#route'), sum = key => R.legs.reduce((a, l) => a + (l ? l[key] : 0), 0), n = v => Math.round(v).toLocaleString('en'), wet = sum('wet'); b.hidden = false;
  const walk = R.goal && R.goal.walk && text !== 'Finding the way' && R.walked;
  b.replaceChildren(h('button', {type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => { if (R.goal && R.goal.walk) I.walk(null); R.stop(); if (open === 'uniques') show('uniques'); }}, '×'), h('h2', {}, text ? 'Route' : `${n(sum('len'))} tiles`), h('p', {class: 'kind'}, text || `${(sum('len') * .004).toFixed(1)} km, ${Math.round(sum('road') / Math.max(1, sum('len')) * 100)}% road` + (wet > 8 ? `, ${n(wet)} tiles of water` : '')),
    walk ? !text && h('p', {class: 'note'}, `Passes within ${SEE} tiles of ${Math.floor(walk.covers * 100)}% of the easy ground still free.`) : R.goal && R.goal.walk ? '' : choice([[false, 'By land'], [true, 'With boat']], R.boat, v => { R.boat = v; store.set('boat', v); if (R.goal || R.stops.length) R.go(false); }),
    text ? '' : h('ol', {}, (walk && !R.all ? R.stops.slice(0, NEXT) : R.stops).map((o, i) => h('li', {}, h('button', {type: 'button', onclick: () => R.fit([R.legs[i]])}, h('b', {style: `background:${o.colour || BLUE};color:#fff`}, String(i + 1)), h('span', {}, o.name, ' ', h('small', {}, o.what || '')), h('span', {class: 'dim'}, R.legs[i] ? n(R.legs[i].len) : 'no way'))))),
    walk && R.stops.length > NEXT && button(R.all ? 'Show fewer' : `All ${R.stops.length} zones`, () => { R.all = !R.all; R.panel(text); }, 'plain'),
    walk && (walk.later.length || walk.small) && h('details', {}, h('summary', {}, `For later: ${walk.later.length} zone${walk.later.length === 1 ? "" : "s"}, ${walk.small} small spots`), h('div', {class: 'later'}, walk.later.map(id => button(id, () => I.go(id), 'plain')))),
    h('div', {class: 'row'}, h('button', {type: 'button', onclick: R.ask}, 'Move start')));
};
const BLUE = '#1f7ae0', SEE = 60, NEXT = 5;      // SEE: how far a creature is taken to be noticed, my guess
function pin(p, text, colour, st) { const X = sx(p[0]), Y = sy(p[1]); g.beginPath(); g.arc(X, Y, 11, 0, 7); g.fillStyle = colour; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.font = `600 13px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, X, Y + .5); g.textAlign = 'left'; }
WM.draws.push(st => {
  const me = R.me[S.id]; g.lineJoin = g.lineCap = 'round';
  const near = R.goal && R.goal.walk ? R.legs.slice(0, NEXT) : R.legs;
  if (R.on && near !== R.legs) { g.strokeStyle = BLUE; g.lineWidth = 1.6; g.globalAlpha = .6; for (const l of R.legs.slice(NEXT, 20)) if (l) for (const p of l.parts) { g.beginPath(); p.pts.forEach(([x, y], i) => i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.stroke(); } g.globalAlpha = 1; }
  if (R.on) for (const [w, c] of [[9, '#fff'], [5.5, BLUE]]) for (const l of near) if (l) for (const p of l.parts) {
    g.beginPath(); p.pts.forEach(([x, y], i) => i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.strokeStyle = c; g.lineWidth = w; g.setLineDash(c === BLUE && (p.kind === 'tunnel' || p.kind === 'ship') ? [2, 9] : []); g.stroke(); }
  g.setLineDash([]); g.lineCap = 'butt'; g.lineJoin = 'miter';
  if (me) { const X = sx(me[0]), Y = sy(me[1]); g.beginPath(); g.arc(X, Y, 8, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(X, Y, 5.5, 0, 7); g.fillStyle = BLUE; g.fill(); if (!R.on) label('You', X + 13, Y, 13, st.ink, 'left', 600); }
});
// called last, so the numbers lie on top of the treasure marks
const pins = st => { if (R.on) (R.goal && R.goal.walk ? R.stops.slice(0, NEXT) : R.stops).forEach((o, i) => pin(o.at, String(i + 1), o.colour || BLUE, st)); };
if (typeof module !== 'undefined') module.exports = pathFinder;
