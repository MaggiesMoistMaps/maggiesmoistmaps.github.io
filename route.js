// Finds the quickest way for a rider: roads first, round water and ground too steep to ride, over bridges and through tunnels.
// A horse may be left for a climb as a last resort (15 times slower, and getting off costs time); "strict" (cart, wagon, autoroute) never is.
// The search runs beside the page (a worker made from this very function, so it also works by double-click).
function pathFinder() {
  let M, N = 0, C, cost, kind, links, V = 0, veh = '', parent = null, linked = null, home = -1; const near = new Map(), walks = new Map();
  const RING = 1 << 16, FOOT = 150, SWIM = 130, BIG = 20000;      // BIG: tiles of rideable ground in one piece that count as reachable
  // cost per cell: 10 = highway; the higher the slower. 250 = water, 245 = too steep to ride. kind: 0 ride, 1 water, 2 on foot
  function setup(m) { M = m; N = m.n; C = m.cell; veh = ''; use('horse'); }
  function forget() { near.clear(); walks.clear(); linked = null; }
  function ground(c) { cost = c; kind = new Uint8Array(c.length); for (let i = 0; i < c.length; i++) kind[i] = c[i] === 250 ? 1 : c[i] === 245 ? 2 : 0; }
  function use(v) { if (v === veh) return; veh = v; home = -1; forget(); ground(M[v]); pieces(); net(); }
  function small(m) { N = m.n; C = m.cell; ground(m.cost); links = m.links; V = m.V; }      // a part of the map, for short ways
  // pieces of rideable ground that hang together; tunnels and bridges join them
  let label, size; const root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const good = v => !parent || kind[v] === 0 && size[root(label[v])] * C * C >= BIG;
  function pieces() {
    label = new Int32Array(N * N).fill(-1); const q = new Int32Array(N * N); size = []; parent = [];
    for (let s = 0; s < N * N; s++) { if (kind[s] || label[s] >= 0) continue; const id = size.length; let a = 0, b = 0; q[b++] = s; label[s] = id; while (a < b) { const u = q[a++], x = u % N; for (let j = -N; j <= N; j += N) for (let i = -1; i < 2; i++) { const v = u + j + i; if (v < 0 || v >= N * N || x + i < 0 || x + i >= N || kind[v] || label[v] >= 0) continue; label[v] = id; q[b++] = v; } } size.push(b); parent.push(id); }
  }
  // the nearest cell around p for which ok holds
  function nearest(p, far, ok) { const x = Math.max(0, Math.min(N - 1, p[0] / C | 0)), y = Math.max(0, Math.min(N - 1, p[1] / C | 0)); let best = -1, low = Infinity; for (let r = 0; r <= far && r <= low; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += Math.abs(j) === r || !r ? 1 : 2 * r) { const a = x + i, b = y + j; if (a < 0 || b < 0 || a >= N || b >= N || !ok(b * N + a)) continue; const d = Math.hypot(i, j); if (d < low) { low = d; best = b * N + a; } } return best; }
  // Bridges and tunnels as links between cells. Where one ends halfway along another it is cut there, so branches connect.
  // A joint under a mountain or over water is a place of its own: nobody can step out of the tunnel there.
  function net() {
    const L = M.lines.map(([k, ...pts]) => ({k, pts, cuts: []})), off = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), ship = l => l.k === 'ship';
    for (const l of L) for (const e of [l.pts[0], l.pts[l.pts.length - 1]]) for (const o of L) { if (o === l || ship(o) || ship(l)) continue; if (off(e, o.pts[0]) <= 4 || off(e, o.pts[o.pts.length - 1]) <= 4) continue; for (let i = 1; i < o.pts.length; i++) { const [a, b] = [o.pts[i - 1], o.pts[i]], dx = b[0] - a[0], dy = b[1] - a[1], f = Math.max(0, Math.min(1, ((e[0] - a[0]) * dx + (e[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), p = [a[0] + f * dx, a[1] + f * dy]; if (off(e, p) <= 3) { o.cuts.push([i + f, e]); break; } } }
    const parts = L.flatMap(l => { const c = l.cuts.sort((a, b) => a[0] - b[0]), out = []; let run = [l.pts[0]], n = 0; for (let i = 1; i < l.pts.length; i++) { while (n < c.length && c[n][0] <= i + 1) { const e = c[n++][1]; if (off(e, run[0]) <= 4) continue; run.push(e); out.push({k: l.k, pts: run}); run = [e]; } run.push(l.pts[i]); } out.push({k: l.k, pts: run}); return out; });
    const joints = [], at = p => { let j = joints.find(q => off(q.p, p) <= 4); if (!j) joints.push(j = {p, n: 0, tunnel: true}); return j; };
    for (const l of parts) if (!ship(l)) { l.a = at(l.pts[0]); l.b = at(l.pts[l.pts.length - 1]); for (const j of [l.a, l.b]) { j.n++; if (l.k !== 'tunnel') j.tunnel = false; } }
    V = 0; for (const j of joints) { const c = Math.min(N - 1, j.p[1] / C | 0) * N + Math.min(N - 1, j.p[0] / C | 0), road = nearest(j.p, 2, v => cost[v] <= 10) >= 0; if (j.n > 1 && (kind[c] === 1 && !road || j.tunnel && !road)) j.at = N * N + V++; else { j.at = nearest(j.p, 6, good); if (j.at < 0) j.at = nearest(j.p, 6, v => kind[v] !== 1); if (j.at < 0) j.at = c; } }
    links = parts.map(({k, pts, a, b}) => { const boat = k === 'ship', len = pts.reduce((s, p, i) => i ? s + off(p, pts[i - 1]) : 0, 0), wet = p => { const v = nearest(p, 5, q => kind[q] === 1); return v < 0 ? nearest(p, 0, () => true) : v; }; return {kind: k, pts, len, boat, a: boat ? wet(pts[0]) : a.at, b: boat ? wet(pts[pts.length - 1]) : b.at, w: Math.max(50, Math.round(len / C * (boat ? 90 : 100)))}; }).filter(l => l.a !== l.b);
    // ground joined by links counts as one piece
    const under = new Map(), of = v => v < N * N ? kind[v] ? -1 : label[v] : under.has(v) ? under.get(v) : (parent.push(parent.length), size.push(0), under.set(v, parent.length - 1), parent.length - 1);
    for (const l of links) { if (l.boat) continue; const a = of(l.a), b = of(l.b); if (a < 0 || b < 0) continue; const x = root(a), y = root(b); if (x !== y) { parent[x] = y; size[y] += size[x]; } }
  }
  const group = (v, boat) => kind[v] === 0 ? 0 : kind[v] === 1 && boat ? 1 : 2;
  const price = (v, boat, strict) => kind[v] === 0 ? cost[v] : kind[v] === 1 && boat ? 9 : strict ? Infinity : kind[v] === 1 ? SWIM : FOOT;
  function search(from, goals, boat, strict) {
    const cells = N * N, total = cells + V, dist = new Int32Array(total).fill(2147483647), prev = new Int32Array(total).fill(-1), via = new Map(), head = new Int32Array(RING).fill(-1), off = 20000 / C;
    let cap = 1 << 20, node = new Int32Array(cap), next = new Int32Array(cap), free = -1, used = 0, waiting = 0;
    const push = (v, d) => { let e; if (free >= 0) { e = free; free = next[e]; } else { if (used === cap) { cap *= 2; const a = new Int32Array(cap), b = new Int32Array(cap); a.set(node); b.set(next); node = a; next = b; } e = used++; } node[e] = v; const s = d & RING - 1; next[e] = head[s]; head[s] = e; waiting++; };
    const doors = new Map(); links.forEach((l, i) => { if (l.boat && !boat) return; for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) { if (!doors.has(a)) doors.set(a, []); doors.get(a).push([b, l.w, i]); } });
    const door = new Uint8Array(total); for (const a of doors.keys()) door[a] = 1;
    // very long tunnels do not fit the ring in one go: they wait here
    const late = []; const far = (v, d) => { late.push([d, v]); late.sort((a, b) => b[0] - a[0]); };
    const left = new Set(goals); dist[from] = 0; push(from, 0);
    for (let d = 0; (waiting || late.length) && left.size; d++) {
      if (!waiting) d = Math.max(d, late[late.length - 1][0]); while (late.length && late[late.length - 1][0] <= d) { const [q, v] = late.pop(); if (dist[v] === q) push(v, q); }
      const s = d & RING - 1;
      while (head[s] >= 0) {
        const e = head[s], u = node[e]; head[s] = next[e]; next[e] = free; free = e; waiting--;
        if (dist[u] !== d) continue; if (left.has(u)) { left.delete(u); if (!left.size) break; }
        if (u < cells) { const x = u % N, y = u / N | 0, c = price(u, boat, false), here = group(u, boat);
          for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
            if (!i && !j || x + i < 0 || y + j < 0 || x + i >= N || y + j >= N) continue; const v = u + j * N + i; if (dist[v] <= d) continue;
            const there = group(v, boat); if (strict && there === 2) continue;
            let w = (c + price(v, boat, false)) * (i && j ? 7 : 5); if (i && j && !here && !there && (kind[u + i] === 2 || kind[u + j * N] === 2)) w *= 3; if (here !== there) w += here === 1 || there === 1 ? 4000 : off;      // in or out of the boat, on or off the horse
            if (d + w < dist[v]) { dist[v] = d + w; prev[v] = u; if (door[v]) via.delete(v); push(v, d + w); }
          } }
        if (door[u]) for (const [v, w, i] of doors.get(u)) if (d + w < dist[v] && !(strict && v < cells && group(v, boat) === 2)) { dist[v] = d + w; prev[v] = u; via.set(v, i); if (w < RING) push(v, d + w); else far(v, d + w); }
      }
    }
    return {dist, prev, via};
  }
  const step = (a, b, boat) => { // price of a straight line, or Infinity where the kind of ground changes
    const ax = a % N, ay = a / N | 0, dx = b % N - ax, dy = (b / N | 0) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)), len = Math.hypot(dx, dy) / n * 10; let sum = 0;
    for (let i = 0; i <= n; i++) { const v = Math.round(ay + dy * i / n) * N + Math.round(ax + dx * i / n); if (kind[v] !== kind[a]) return Infinity; sum += price(v, boat, false) * (i && i < n ? 1 : .5); } return sum * len;
  };
  // back from the goal to the start; then the stairs of the grid are pulled straight where that costs nothing
  function trace(r, from, goal, boat) {
    if (r.dist[goal] === 2147483647) return null; const parts = []; let run = [goal], u = goal;
    while (u !== from) { const p = r.prev[u], i = r.via.get(u); if (i !== undefined) { parts.push({cells: run.reverse()}); parts.push({link: i, back: links[i].a !== p}); run = [p]; } else run.push(p); u = p; }
    parts.push({cells: run.reverse()}); parts.reverse(); const out = []; let road = 0, wet = 0, len = 0, foot = 0;
    for (const p of parts) {
      if (p.link !== undefined) { const l = links[p.link]; out.push({kind: l.kind, pts: p.back ? [...l.pts].reverse() : l.pts}); len += l.len; road += l.len; continue; }
      const c = p.cells, keep = [c[0]]; let a = 0;
      for (let i = 1; i < c.length; i++) { const m = (Math.abs(c[i] % N - c[i - 1] % N) + Math.abs((c[i] / N | 0) - (c[i - 1] / N | 0)) > 1 ? 1.414 : 1) * C; len += m; if (kind[c[i]] === 1) wet += m; else if (kind[c[i]] === 2) foot += m; else if (cost[c[i]] <= 10) road += m; }
      while (a < c.length - 1) { let best = a + 1, sum = r.dist[c[a]]; for (let j = a + 2; j < Math.min(c.length, a + 60); j++) { const line = step(c[a], c[j], boat); if (line <= (r.dist[c[j]] - sum) * 1.015 + 40) best = j; else if (line === Infinity) break; } keep.push(c[best]); a = best; }
      for (let i = 1, last = null; i < keep.length; i++) { const f = kind[keep[i]] === 2 || kind[keep[i - 1]] === 2 ? 'foot' : 'way', xy = v => [(v % N + .5) * C, ((v / N | 0) + .5) * C]; if (!last || last.kind !== f) out.push(last = {kind: f, pts: [xy(keep[i - 1])]}); last.pts.push(xy(keep[i])); }
    }
    return {parts: out, len, road, wet, foot, cost: r.dist[goal]};
  }
  // Where a place is reached. Not strict: the place itself, on foot if need be. Strict: the nearest ground this mount or cart can get to
  const cell = p => { const v = nearest(p, 12, q => kind[q] !== 1); return v < 0 ? nearest(p, 0, () => true) : v; };
  // a start on a small plateau or ledge counts as standing on the big ground beside it
  const stop = (p, base) => { const v = nearest(p, 1200 / C, v => good(v) && (base < 0 || root(label[v]) === base)); if (base >= 0 || v < 0) return v; const big = size[root(label[v])] * 5, w = nearest(p, 240 / C, q => good(q) && size[root(label[q])] >= big); return w < 0 ? v : w; };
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
  function solve({places, boat, strict}) {
    const from = strict ? stop(places[0], -1) : cell(places[0]), base = strict && !boat && from >= 0 ? root(label[from]) : -1, c = places.map((p, i) => !i ? from : strict ? stop(p, base) : cell(p)), n = c.length, D = c.map(() => Array(n).fill(0)), way = c.map(() => Array(n).fill(null));
    // tiles left to walk where a cart cannot go
    const rest = places.map((p, i) => c[i] < 0 ? 0 : Math.hypot((c[i] % N + .5) * C - p[0], ((c[i] / N | 0) + .5) * C - p[1])).map(v => v > 3 * C ? v : 0);
    for (let i = 0; i < n - 1; i++) { const r = c[i] < 0 ? null : search(c[i], c.slice(i + 1).filter(v => v >= 0), boat, strict); for (let j = i + 1; j < n; j++) { const t = !r || c[j] < 0 ? null : c[i] === c[j] ? {parts: [], len: 0, road: 0, wet: 0, foot: 0, cost: 0} : trace(r, c[i], c[j], boat); way[i][j] = t; D[i][j] = D[j][i] = t ? t.cost : 1e12; } }
    const o = order(D), legs = []; let at = 0;
    for (const j of o) { let t = way[Math.min(at, j)][Math.max(at, j)]; if (t && at > j) t = {...t, parts: [...t.parts].reverse().map(p => ({kind: p.kind, pts: [...p.pts].reverse()}))}; legs.push(t && {...t, rest: rest[j]}); at = j; }
    return {order: o, legs};
  }

  // ---------- on foot to a place no horse can reach ----------
  // E: the ground around the place (ClimbGround.py), dots of 2 tiles: slope, high (10 dirt, modulo 256), flag. x0, y0, w, h in dots.
  // Weights tested on 18 places drawn by a strong climber (ClimbRace.js): about 3 km/h while climbing, slower the steeper, sideways twice as slow. Seconds.
  // Stamina: full = 15, one strong climber's bar. Sideways and down cost half as much again.
  // Grades: 1 beginner, 3 climbing tiles in a row; 2 medium, a third of a bar; 3 hard, a full bar; all three rest on level ground only. 4 expert: also rests on trees and uses refills.
  const FLAT = 25, BAR = 15, LIMIT = [0, 3, 5, 15, 46], REST = 120, RISK = .6, REFILL = 600, OFF = 60, UNIT = 50;     // UNIT: price of the ride search per second on a horse, for cells of 4 tiles
  const hold = (E, v, grade) => E.slope[v] <= FLAT || grade === 4 && (E.flag[v] & 2) && E.slope[v] <= 60;
  // seeds [[dot, seconds]]; ends: dot -> extra seconds, the cheapest sum wins. back = seeds are the top and the way leads down
  function foot(E, seeds, ends, grade) {
    const {w, h, slope, high, flag} = E, n = w * h, B3 = 3, cost = new Float32Array(n * B3).fill(Infinity), tired = new Float32Array(n * B3), fear = new Float32Array(n * B3), came = new Int32Array(n * B3).fill(-1), most = LIMIT[grade];
    let keys = new Float32Array(1 << 16), vals = new Int32Array(1 << 16), size = 0;
    const push = (k, v) => { if (size === keys.length) { const a = new Float32Array(size * 2), b = new Int32Array(size * 2); a.set(keys); b.set(vals); keys = a; vals = b; } let i = size++; while (i) { const p = i - 1 >> 1; if (keys[p] <= k) break; keys[i] = keys[p]; vals[i] = vals[p]; i = p; } keys[i] = k; vals[i] = v; };
    const pop = () => { const top = vals[0], k = keys[--size], v = vals[size]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= size) break; if (c + 1 < size && keys[c + 1] < keys[c]) c++; if (keys[c] >= k) break; keys[i] = keys[c]; vals[i] = vals[c]; i = c; } keys[i] = k; vals[i] = v; return top; };
    for (const [v, t] of seeds) if (t < cost[v * B3]) { cost[v * B3] = t; push(Math.fround(t), v * B3); }
    let best = Infinity, end = -1;
    while (size) {
      const k = keys[0], s = pop(), v = s / B3 | 0, t = cost[s]; if (k > t) continue; if (t >= best) break; if (ends.has(v) && t + ends.get(v) < best) { best = t + ends.get(v); end = s; }
      const x = v % w, y = v / w | 0;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        if (!i && !j || x + i < 0 || y + j < 0 || x + i >= w || y + j >= h) continue; const u = v + j * w + i, a = slope[u]; if (flag[u] & 1) continue;
        const d = i && j ? 2.828 : 2; let f = tired[s], q = t, z = fear[s];
        if (a <= FLAT) { q += 1.2 * d; q += REST * Math.min(1, f / (grade === 1 ? 3 : BAR)); f = 0; }
        else {
          let r = high[u] - high[v]; if (r > 127) r -= 256; else if (r < -128) r += 256; const up = Math.max(-1, Math.min(1, r * 10 / d / a)), side = 2 - Math.abs(up);
          if (up < -.3 && a <= 40 && (grade > 2 || !(flag[u] & 4))) q += 1.2 * d * side;     // gentle enough to slide or walk down; rock only for those who know how
          else {
            if (grade === 1 && a > 60) continue; const e = .05 + (Math.max(a, 26) - 23) / 77, more = (1.5 - .5 * Math.max(0, up)) * d; f += grade === 1 ? (a > 40 ? 1.5 : 1) * d : e * more; if (f > most) continue;
            q += (4.8 + 8 * e) * side * d; if (grade > 1) { const more = RISK * (f * f - tired[s] * tired[s]); q += more; z += more; }      // one long push is worse than two short ones: running out means falling
            if (f > BAR) q += REFILL * (Math.ceil(f / BAR) - Math.max(1, Math.ceil(tired[s] / BAR)));
            if (grade === 4 && hold(E, u, 4)) { q += REST * Math.min(1, f / BAR); f = 0; }
          }
        }
        q = Math.fround(q); const b = Math.min(B3 - 1, f / most * B3 | 0); let worse = false; for (let c = 0; c <= b; c++) if (cost[u * B3 + c] <= q && (c < b || tired[u * B3 + c] <= f || cost[u * B3 + c] < q)) { worse = true; break; } if (worse) continue;
        const o = u * B3 + b; cost[o] = q; tired[o] = f; fear[o] = z; came[o] = s; push(q, o);
      }
    }
    if (end < 0) return null; const dots = []; let hard = 0; for (let s = end; s >= 0; s = came[s]) { dots.push(s / B3 | 0); hard = Math.max(hard, tired[s]); if (came[s] === s) break; } dots.reverse();
    return {dots, secs: cost[end] - fear[end], total: best, hard, grade};     // secs without the fear of falling
  }
  // the way as parts to draw: walking, climbing (up or along) and sliding down, and the places to rest
  function strokes(E, r) {
    const {w, slope, high} = E, at = v => [(E.x0 + v % w + .5) * 2, (E.y0 + (v / w | 0) + .5) * 2], parts = [], rests = []; let climbed = 0, walked = 0, last = null, hang = false;
    for (let i = 1; i < r.dots.length; i++) { const a = r.dots[i - 1], b = r.dots[i], d = a % w !== b % w && (a / w | 0) !== (b / w | 0) ? 2.828 : 2; let s = high[b] - high[a]; if (s > 127) s -= 256; else if (s < -128) s += 256;
      const steep = slope[b] > FLAT, down = steep && s * 10 / d / slope[b] < -.3 && slope[b] <= 40 && (r.grade > 2 || !(E.flag[b] & 4)), kind = !steep ? 'foot' : down ? 'slide' : 'climb'; if (kind === 'climb') climbed += d; else walked += d;
      if (!last || last.kind !== kind) { parts.push(last = {kind, pts: [at(a)], grade: r.grade}); } last.pts.push(at(b));
      if (kind === 'climb') hang = true; if (hang && (kind === 'foot' || r.grade === 4 && kind === 'climb' && hold(E, b, 4) && !(i % 4))) { rests.push([...at(b), kind === 'climb' ? 1 : 0]); if (kind === 'foot') hang = false; } }
    for (const p of parts) p.pts = thin(p.pts); return {parts, rests, climbed, walked};
  }
  const thin = p => { if (p.length < 3) return p; const [a, b] = [p[0], p[p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let far = 1.1, n = 0; for (let i = 1; i < p.length - 1; i++) { const d = l ? Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / l : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > far) { far = d; n = i; } } return n ? [...thin(p.slice(0, n + 1)).slice(0, -1), ...thin(p.slice(n))] : [a, b]; };
  const dot = (E, p) => { const x = Math.floor(p[0] / 2) - E.x0, y = Math.floor(p[1] / 2) - E.y0; return x < 0 || y < 0 || x >= E.w || y >= E.h ? -1 : y * E.w + x; };
  // where a horse can stand and be left, with the price of riding there
  const stands = (E, r) => { const out = []; for (let v = 0; v < E.slope.length; v++) { if (E.slope[v] > FLAT || E.flag[v] & 1) continue; const c = Math.min(N - 1, (E.y0 + (v / E.w | 0)) * 2 / C | 0) * N + Math.min(N - 1, (E.x0 + v % E.w) * 2 / C | 0); if (kind[c] === 0 && r.dist[c] < 2147483647) out.push([v, r.dist[c] / UNIT * C / 4 + OFF, c]); } return out; };
  // the easiest grade that gets there; a harder one only if it saves a third of the time and five minutes. dare: the hardest allowed
  function pick(E, seeds, ends, dare) {
    let got = null; for (let q = 1; q <= dare; q++) { const r = foot(E, seeds, ends, q); if (r && (!got || r.total < got.total * .67 && r.total < got.total - 300)) got = r; } if (got) return got;
    for (let q = dare + 1; q < 5; q++) { const r = foot(E, seeds, ends, q); if (r) return r; } return null;
  }
  // one leg that ends, starts, or both, where no horse can come. Gives the ride, the way on foot, and the way back to the horse
  function climb({from, to, boat, dare, top, low}) {
    const rideable = p => { const v = stop(p, -1); return v >= 0 && Math.hypot((v % N + .5) * C - p[0], ((v / N | 0) + .5) * C - p[1]) <= 3 * C ? v : -1; };
    let start = rideable(from), first = null, blocked = 0, stuck = false;
    if (start < 0 && low) { const base = stop(to, -1); if (base < 0) return null; const r = search(base, [-1], boat, true), s = stands(low, r), g = dot(low, from); const way = g >= 0 && s.length ? pick(low, [[g, 0]], new Map(s.map(q => [q[0], q[1]])), dare) : null;
      if (!way) { stuck = true; start = stop(from, -1); } else { const e = way.dots[way.dots.length - 1]; start = s.find(q => q[0] === e)[2]; first = {...strokes(low, way), secs: way.secs, hard: way.hard, grade: way.grade}; blocked = way.grade; } }
    if (start < 0) return null; const goal = rideable(to);
    if (goal >= 0) { const r = search(start, [goal], boat, true), ride = trace(r, start, goal, boat); return ride && {ride, first, stuck, grade: blocked}; }
    const r = search(start, [-1], boat, true), s = stands(top, r), g = dot(top, to); if (g < 0) return null; if (!s.length) return {grade: 0};
    const way = pick(top, s, new Map([[g, 0]]), dare); if (!way) return {grade: 0};
    const v = way.dots[0], c = s.find(q => q[0] === v)[2], secs = way.secs - s.find(q => q[0] === v)[1], back = pick(top, [[g, 0]], new Map([[v, 0]]), Math.max(dare, way.grade)), ride = c === start ? {parts: [], len: 0, road: 0, wet: 0, foot: 0, cost: 0} : trace(r, start, c, boat);
    return {ride, first, stuck, up: {...strokes(top, way), secs, hard: way.hard, grade: way.grade}, back: back && {...strokes(top, back), secs: back.secs, hard: back.hard, grade: back.grade}, horse: [(top.x0 + v % top.w + .5) * 2, (top.y0 + (v / top.w | 0) + .5) * 2], grade: Math.max(way.grade, blocked)};
  }

  // ---------- one long walk through easy zones that border each other ----------
  // a small map around some spots is enough for short ways, and much quicker than the whole server
  function around(p, pad) {
    const X = p.map(q => q[0] / C), Y = p.map(q => q[1] / C), x0 = Math.floor(Math.min(...X) - pad / C), y0 = Math.floor(Math.min(...Y) - pad / C), n = Math.ceil(Math.max(Math.max(...X) - x0, Math.max(...Y) - y0) + pad / C) + 1, part = new Uint8Array(n * n).fill(250);
    for (let y = Math.max(0, -y0); y < Math.min(n, N - y0); y++) { const a = Math.max(0, -x0), b = Math.min(n, N - x0); if (b > a) part.set(cost.subarray((y + y0) * N + x0 + a, (y + y0) * N + x0 + b), y * n + a); }
    const dx = x0 * C, dy = y0 * C, cells = N * N, ids = new Map(), inside = v => v >= cells || v % N >= x0 && v % N < x0 + n && (v / N | 0) >= y0 && (v / N | 0) < y0 + n, own = v => v < cells ? ((v / N | 0) - y0) * n + v % N - x0 : (ids.has(v) || ids.set(v, n * n + ids.size), ids.get(v));
    const some = links.filter(l => !l.boat && inside(l.a) && inside(l.b)).map(l => ({...l, a: own(l.a), b: own(l.b)})), f = pathFinder(); f.small({n, cell: C, cost: part, links: some, V: ids.size});
    return {from(a, goals) { const at = q => f.cell([q[0] - dx, q[1] - dy]), s = at(a), g = goals.map(at), r = f.search(s, g, false, true); return g.map(c => { if (c === s) return {parts: [], len: 0, road: 0, wet: 0, foot: 0, cost: 0}; const t = f.trace(r, s, c, false); return t && {...t, parts: t.parts.map(q => ({kind: q.kind, pts: q.kind === 'way' ? q.pts.map(v => [v[0] + dx, v[1] + dy]) : q.pts}))}; }); }};
  }
  // the main ground of a zone as points, and the fewest spots from which nearly all of it is seen
  function spots(z, see) {
    if (near.has(z.id)) return near.get(z.id); const s = Math.max(8, Math.round(Math.sqrt(z.tiles) / 12)), all = new Map(); let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (const l of z.shape) for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const has = (x, y) => { let c = false; for (const p of z.shape) for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
    for (let b = Math.floor(y0 / s); b * s <= y1; b++) for (let a = Math.floor(x0 / s); a * s <= x1; a++) if (has((a + .5) * s, (b + .5) * s)) all.set(a + ',' + b, [(a + .5) * s, (b + .5) * s]);
    const groups = [], left = new Set(all.keys()); while (left.size) { const [k0] = left, q = [k0]; left.delete(k0); for (const k of q) { const [a, b] = k.split(',').map(Number); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = a + i + ',' + (b + j); if (left.delete(n)) q.push(n); } } groups.push(q.map(k => all.get(k))); }
    groups.sort((a, b) => b.length - a.length); const total = all.size, whole = groups.filter((q, i) => !i || q.length > total * .2).flat(), small = groups.filter((q, i) => i && q.length <= total * .2).length;
    // only what this mount can reach, and the ground in sight of that
    const stand = whole.filter(p => { const v = Math.min(N - 1, p[1] / C | 0) * N + Math.min(N - 1, p[0] / C | 0); return good(v) && root(label[v]) === home; }), main = whole.filter(p => stand.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) <= see)), seen = new Uint8Array(main.length), out = []; let n = 0;
    while (stand.length && n < main.length * .9 && out.length < 8) { let best = null, most = 0; for (const p of stand) { let c = 0; for (let i = 0; i < main.length; i++) if (!seen[i] && Math.hypot(main[i][0] - p[0], main[i][1] - p[1]) <= see * .95) c++; if (c > most) { most = c; best = p; } } if (!best || most < main.length * .04) break; out.push(best); for (let i = 0; i < main.length; i++) if (!seen[i] && Math.hypot(main[i][0] - best[0], main[i][1] - best[1]) <= see * .95) { seen[i] = 1; n++; } }
    const v = {main, small, share: whole.length ? main.length / whole.length : 0, stops: out.length ? out : stand.length ? [stand[0]] : [[z.x, z.y]]}; near.set(z.id, v); return v;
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
  function plan({zones, start, see, before}) {
    const s0 = stop(start, -1); if (s0 < 0) return {stops: [], legs: [], later: zones.filter(z => z.free).map(z => z.id), small: 0, covers: 0}; if (home !== root(label[s0])) { home = root(label[s0]); forget(); }
    const n = zones.length, side = Math.sqrt(zones.map(z => z.work).sort((a, b) => a - b)[n >> 1]), stand = zones.map(z => spots(z, see).stops[0]);
    if (!linked) { linked = zones.map(() => new Map()); for (let i = 0; i < n; i++) { const to = []; for (let j = i + 1; j < n; j++) if (Math.hypot(stand[i][0] - stand[j][0], stand[i][1] - stand[j][1]) < side * 2) to.push(j); if (to.length) around([stand[i], ...to.map(j => stand[j])], side * 1.2).from(stand[i], to.map(j => stand[j])).forEach((t, q) => { if (t && t.cost < side * 100 * 10 / C) { linked[i].set(to[q], t.cost); linked[to[q]].set(i, t.cost); } }); } }
    const easy = zones.map((z, i) => z.free && spots(z, see).share >= .25 && i).filter(i => i !== false && i !== null), ok = new Set(easy);
    // groups of zones without a short way between them are joined by the best longer one, through a tunnel or round the mountain
    if (!linked.joined) { linked.joined = true; const can = zones.map((z, i) => spots(z, see).share >= .25 && i).filter(i => i !== false), at = stand.map(p => stop(p, home));
      for (let round = 0; round < 24; round++) {
        const set = new Map(); let sets = []; for (const a of can) { if (set.has(a)) continue; const q = [a]; set.set(a, sets.length); for (const u of q) for (const v of linked[u].keys()) if (!set.has(v)) { set.set(v, sets.length); q.push(v); } sets.push(q); }
        const small = sets.filter(q => !q.some(i => linked[i].lost)).sort((a, b) => a.length - b.length)[0]; if (sets.length < 2 || !small) break;
        const mine = new Set(small), away = can.filter(i => !mine.has(i)), gap = (i, j) => Math.hypot(stand[i][0] - stand[j][0], stand[i][1] - stand[j][1]); let from = small[0], low = Infinity; for (const i of small) for (const j of away) if (gap(i, j) < low) { low = gap(i, j); from = i; }
        const to = away.sort((a, b) => gap(from, a) - gap(from, b)).slice(0, 8).filter(j => at[j] >= 0 && at[j] !== at[from]), r = search(at[from], to.map(j => at[j]), false, true); let best = -1; for (const j of to) if (r.dist[at[j]] < 2147483647 && (best < 0 || r.dist[at[j]] < r.dist[at[best]])) best = j;
        if (best < 0 || r.dist[at[best]] > 4000 / C * 100) { linked[from].lost = true; continue; } linked[from].set(best, r.dist[at[best]]); linked[best].set(from, r.dist[at[best]]); } }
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
      const parts = []; let len = 0, wet = 0, road = 0; for (const v of best) { const key = at + '|' + v; if (!walks.has(key)) { const far = Math.hypot(at[0] - v[0], at[1] - v[1]) > side * 3; const t = !far && around([at, v], side * 1.2).from(at, [v])[0]; walks.set(key, t || solve({places: [at, v], boat: false, strict: true}).legs[0]); } const t = walks.get(key); if (t) { parts.push(...t.parts); len += t.len; wet += t.wet; road += t.road; } at = v; }
      legs.push({parts, len, wet, road}); stops.push({id: zones[z].id, at: best[0]}); });
    // how much of the easy ground lies within sight of the line that was really drawn
    const s = 32, bins = new Map(); let all = 0, seen = 0; for (const i of easy) for (const p of spots(zones[i], see).main) { all += zones[i].tiles / near.get(zones[i].id).main.length; const key = (p[0] / s | 0) + ',' + (p[1] / s | 0); if (!bins.has(key)) bins.set(key, []); bins.get(key).push([p, zones[i].tiles / near.get(zones[i].id).main.length, false]); }
    const look = (x, y) => { const r = Math.ceil(see / s); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) for (const q of bins.get(((x / s | 0) + a) + ',' + ((y / s | 0) + b)) || []) if (!q[2] && Math.hypot(q[0][0] - x, q[0][1] - y) <= see) { q[2] = true; seen += q[1]; } };
    for (const l of legs) for (const p of l.parts) if (p.kind !== 'tunnel') for (let i = 1; i < p.pts.length; i++) { const [a, b] = p.pts[i - 1], [c, d] = p.pts[i], m = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 10)); for (let q = 0; q <= m; q++) look(a + (c - a) * q / m, b + (d - b) * q / m); }
    const done = new Set(o); return {stops, legs, covers: all ? seen / all : 0, later: zones.filter((z, i) => z.free && !done.has(i)).map(z => z.id), small: zones.reduce((a, z) => a + (z.free ? z.pockets + spots(z, see).small : 0), 0)};
  }
  return {setup, use, small, solve, climb, search, order, trace, cell, plan, tour, info: () => ({N, C, kind, links, V, root, label, size, good})};
}

// ---------- the route on the page ----------
// goal null = through all open treasure maps, otherwise one spot
const R = {dare: Math.min(4, Math.max(1, store.get('dare', 2))), home: false, on: false, goal: null, stops: [], legs: [], run: 0, ready: {}, wait: {}, boat: store.get('boat', false), veh: store.get('ride', 'horse'), me: store.get('me', {})};
WM.travel = (id, cell, data) => { const im = new Image(), w = R.wait[id]; delete R.wait[id]; im.onload = () => { const n = im.width, c = h('canvas', {width: n, height: n}), q = c.getContext('2d', {willReadFrequently: true}); q.drawImage(im, 0, 0); const d = q.getImageData(0, 0, n, n).data, horse = new Uint8Array(n * n), cart = new Uint8Array(n * n); for (let i = 0; i < horse.length; i++) { horse[i] = d[i * 4 + 1]; cart[i] = d[i * 4 + 2]; } w[0]({n, cell, horse, cart, lines: WM.servers[id].lines}); }; im.onerror = w[1]; im.src = 'data:image/webp;base64,' + data; };
const ground4 = id => R.ready[id] || (R.ready[id] = new Promise((yes, no) => { const s = h('script', {src: `data/${id}-travel.js`}); R.wait[id] = [yes, no]; s.onerror = no; document.head.append(s); }).catch(e => { delete R.ready[id]; delete R.wait[id]; throw e; }));
// slope and height around a place, in pieces that load when needed (ClimbGround.py)
const STEEP = {}, steepWait = {}; WM.steep = (key, data) => { const im = new Image(), w = steepWait[key]; im.onload = () => { const c = h('canvas', {width: 256, height: 256}), q = c.getContext('2d', {willReadFrequently: true}); q.drawImage(im, 0, 0); w[0](q.getImageData(0, 0, 256, 256).data); }; im.onerror = w[1]; im.src = 'data:image/webp;base64,' + data; };
const steep = key => STEEP[key] || (STEEP[key] = new Promise((yes, no) => { steepWait[key] = [yes, no]; const s = h('script', {src: `climb/${key}.js`}); s.onerror = no; document.head.append(s); }).catch(e => { delete STEEP[key]; throw e; }));
async function groundNear(id, size, p, r = 170) {
  const M = size / 2, x0 = Math.max(0, (p[0] >> 1) - r), y0 = Math.max(0, (p[1] >> 1) - r), w = Math.min(M, (p[0] >> 1) + r) - x0, hh = Math.min(M, (p[1] >> 1) + r) - y0, E = {x0, y0, w, h: hh, slope: new Uint8Array(w * hh), high: new Uint8Array(w * hh), flag: new Uint8Array(w * hh)}, jobs = [];
  for (let b = y0 >> 8; b <= (y0 + hh - 1) >> 8; b++) for (let a = x0 >> 8; a <= (x0 + w - 1) >> 8; a++) jobs.push(steep(`${id}/${a}_${b}`).then(d => { for (let y = Math.max(y0, b * 256); y < Math.min(y0 + hh, b * 256 + 256); y++) for (let x = Math.max(x0, a * 256); x < Math.min(x0 + w, a * 256 + 256); x++) { const s = ((y - b * 256) * 256 + x - a * 256) * 4, v = (y - y0) * w + x - x0; E.slope[v] = d[s]; E.high[v] = d[s + 1]; E.flag[v] = d[s + 2]; } }));
  await Promise.all(jobs); return E;
}
const GRADES = [['', ''], ['Beginner', '#35d07a'], ['Medium', '#4aa8ff'], ['Hard', '#ff4b4b'], ['Expert', '#16161a']];
// legs that cross ground too steep to ride get a proper climb: ride, leave the horse, go up, and come back to it
async function withClimbs(server, from, list, legs, boat) {
  return legs;      // climbing ways are not online yet
  let horse = from; const out = [];
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i], to = list[i].at; if (l && !(l.foot > 0) && !(l.rest > 0) && horse === (i ? list[i - 1].at : from)) { out.push(l); horse = to; continue; }
    const [top, low] = await Promise.all([groundNear(server.id, server.size, to), groundNear(server.id, server.size, horse)]), a = await findWay(server.id, null, boat, null, {from: horse, to, boat, dare: R.dare, top, low});
    if (!a || !a.ride) { out.push(l && {...l, none: !!a && !(l.wet > 0)}); horse = to; continue; }      // over water, or no way at all: the old answer stays
    const on = [a.first, a.up].filter(Boolean), name = ps => ps.map(p => p.kind === 'foot' ? {...p, kind: 'walk'} : p), sum = key => on.reduce((s, q) => s + q[key], 0), r = a.ride;
    out.push({parts: [...(a.first ? name(a.first.parts) : []), ...r.parts, ...(a.up ? name(a.up.parts) : [])], back: a.back && name(a.back.parts), len: r.len + sum('climbed') + sum('walked'), road: r.road, wet: r.wet, foot: 0, rest: 0, stuck: a.stuck, climb: on.length ? {grade: a.grade, secs: sum('secs'), climbed: sum('climbed'), hard: Math.max(...on.map(q => q.hard)), up: !!a.up, back: a.back && {secs: a.back.secs, grade: a.back.grade}, rests: on.flatMap(q => q.rests), backRests: a.back ? a.back.rests : [], horse: a.horse} : null});
    horse = a.horse || to;
  }
  return out;
}
async function findWay(id, places, boat, plan, climb) {
  const ride = R.veh, strict = ride === 'cart';
  const m = await ground4(id);
  if (R.worker === undefined) try { R.worker = new Worker(URL.createObjectURL(new Blob([`const F = (${pathFinder})(); onmessage = e => { const m = e.data; try { if (m.map) F.setup(m.map); F.use(m.ride); postMessage({run: m.run, answer: m.climb ? F.climb(m.climb) : m.plan ? F.plan(m.plan) : F.solve(m)}); } catch (x) { postMessage({run: m.run, error: String(x)}); } };`], {type: 'text/javascript'}))); R.jobs = new Map(); R.worker.onmessage = e => { const j = R.jobs.get(e.data.run); R.jobs.delete(e.data.run); if (e.data.error) j[1](new Error(e.data.error)); else j[0](e.data.answer); }; R.worker.onerror = () => { R.worker = null; R.has = null; for (const j of R.jobs.values()) j[1](new Error('worker')); R.jobs.clear(); }; } catch (e) { R.worker = null; }
  if (!R.worker) { if (R.has !== id) { R.finder = pathFinder(); R.finder.setup(m); R.has = id; } await new Promise(f => setTimeout(f, 30)); R.finder.use(ride); return climb ? R.finder.climb(climb) : plan ? R.finder.plan(plan) : R.finder.solve({places, boat, strict}); }
  const run = ++R.count || (R.count = 1), map = R.has === id ? null : m; R.has = id; return new Promise((yes, no) => { R.jobs.set(run, [yes, no]); R.worker.postMessage({run, places, boat, strict, ride, map, plan, climb}); }).catch(e => { if (e.message === 'worker') return findWay(id, places, boat, plan, climb); throw e; });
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
    const a = await findWay(server.id, null, false, {zones: list, start: from, see: SEE, before: R.stops.map(o => o.name)}); if (run !== R.run || server !== S) return;
    R.stops = a.stops.map(o => ({at: o.at, name: o.id, what: ''})); R.legs = a.legs; R.from = from; R.walked = a; R.panel(a.stops.length ? '' : 'Nothing left that can be ridden to from here.'); redraw(); if (see) R.fit(R.legs.slice(0, NEXT)); return;
  } catch (e) { if (run === R.run) { R.stop(); toast('The route could not be loaded. Check your connection and try again.'); } return; }
  try { const a = await findWay(server.id, [from, ...list.map(o => o.at)], R.boat); if (run !== R.run || server !== S) return; const stops = a.order.map(i => list[i - 1]), legs = await withClimbs(server, from, stops, a.legs, R.boat); if (run !== R.run || server !== S) return; R.stops = stops; R.legs = legs; R.from = from; R.home = false; R.panel(); redraw(); if (see) R.fit(R.legs); }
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
  const b = $('#route'), sum = key => R.legs.reduce((a, l) => a + (l ? l[key] : 0), 0), n = v => Math.round(v).toLocaleString('en'), wet = sum('wet'), foot = sum('foot'); b.hidden = false;
  const walk = R.goal && R.goal.walk && text !== 'Finding the way' && R.walked;
  b.replaceChildren(...[h('button', {type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => { if (R.goal && R.goal.walk) I.walk(null); R.stop(); if (open === 'uniques') show('uniques'); }}, '×'), h('h2', {}, text ? 'Route' : `${n(sum('len'))} tiles`), h('p', {class: 'kind'}, text || `${(sum('len') * .004).toFixed(1)} km, ${Math.round(sum('road') / Math.max(1, sum('len')) * 100)}% road` + (wet > 8 ? `, ${n(wet)} tiles of water` : '')), !text && foot > 0 && h('p', {class: 'warn'}, `${n(foot)} tiles too steep to ride, dotted red: get off there.`), ...(text ? [] : R.climbs()),
    choice([['horse', 'Horse'], ['cart', 'Cart or wagon']], R.veh, v => { R.veh = v; store.set('ride', v); if (R.goal || R.stops.length) R.go(false); }),
    walk ? !text && h('p', {class: 'note'}, `Passes within ${SEE} tiles of ${Math.floor(walk.covers * 100)}% of the rideable ground still free.`) : R.goal && R.goal.walk ? '' : choice([[false, 'By land'], [true, 'With boat']], R.boat, v => { R.boat = v; store.set('boat', v); if (R.goal || R.stops.length) R.go(false); }),
    text ? '' : h('ol', {}, (walk && !R.all ? R.stops.slice(0, NEXT) : R.stops).map((o, i) => h('li', {}, h('button', {type: 'button', onclick: () => R.fit([R.legs[i]])}, h('b', {style: `background:${o.colour || BLUE};color:#fff`}, String(i + 1)), h('span', {}, o.name, ' ', h('small', {}, o.what || '')), h('span', {class: 'dim'}, R.legs[i] ? n(R.legs[i].len) + (R.legs[i].rest ? ` + ${n(R.legs[i].rest)} on foot` : '') : 'no way'))))),
    walk && R.stops.length > NEXT && button(R.all ? 'Show fewer' : `All ${R.stops.length} zones`, () => { R.all = !R.all; R.panel(text); }, 'plain'),
    walk && walk.later.length > 0 && h('details', {}, h('summary', {}, `Not on this ride: ${walk.later.length} zone${walk.later.length === 1 ? "" : "s"}`), h('div', {class: 'later'}, walk.later.map(id => button(id, () => I.go(id), 'plain')))),
    h('div', {class: 'row'}, h('button', {type: 'button', onclick: R.ask}, 'Move start'))].filter(Boolean));
};
// what the climbs on this route ask of you
R.climbs = () => {
  const all = R.legs.map((l, i) => [l && l.climb, i]).filter(q => q[0]), none = R.legs.some(l => l && l.none), stuck = R.legs.some(l => l && l.stuck), one = R.legs.length === 1; if (!all.length && !none && !stuck) return []; const mins = s => Math.max(1, Math.round(s / 60));
  const text = {1: 'Short steep bits only, always level ground to rest on.', 2: 'Longer climbs, always level ground to rest on.', 3: 'Up to a full stamina bar in one go, then level ground.', 4: 'Rests only by balancing on trees, and may need Refresh or a mass stamina cast.'};
  return [h('div', {class: 'climb'}, h('p', {class: 'kind'}, 'Hardest climb you dare'), h('div', {class: 'grades'}, GRADES.slice(1).map(([name, c], i) => h('button', {type: 'button', 'aria-pressed': String(R.dare === i + 1), onclick: () => { R.dare = i + 1; store.set('dare', R.dare); R.go(false); }}, h('i', {style: `background:${c}`}), name))),
    ...all.map(([c, i]) => h('div', {}, h('p', {class: c.grade > R.dare ? 'warn' : ''}, `${one ? '' : `Stop ${i + 1}: `}${c.grade > R.dare ? `No ${GRADES[R.dare][0].toLowerCase()} way. The easiest is ${GRADES[c.grade][0].toLowerCase()}` : `${GRADES[c.grade][0]} climb`}, about ${mins(c.secs)} min on foot` + (c.back ? `, ${mins(c.back.secs)} min back${c.back.grade > c.grade ? ` (${GRADES[c.back.grade][0].toLowerCase()})` : ''}.` : c.up ? '. No way back found on foot.' : '.')), h('p', {class: 'dim'}, text[c.grade]))),
    stuck && h('p', {class: 'warn'}, 'No way down was found from where you are. The route starts at the nearest ground a horse can reach.'),
    none && h('p', {class: 'warn'}, 'For a stop no way up was found, not even for experts. The dotted red line is only the direction.'),
    all.some(q => q[0].back) && choice([[false, 'Way there'], [true, 'Way back']], R.home, v => { R.home = v; R.panel(); redraw(); }),
    h('p', {class: 'dim'}, 'Yellow square: leave your horse. Dots: rests, green ones are trees. Worked out from the map, so small cliffs are missing.'))];
};
const BLUE = '#1f7ae0', SEE = 60, NEXT = 5;      // SEE: how far a creature is taken to be noticed, my guess
function pin(p, text, colour, st) { if (WM.draping) return WM.land.pins.push([p, text, colour]); const X = sx(p[0]), Y = sy(p[1]); g.beginPath(); g.arc(X, Y, 11, 0, 7); g.fillStyle = colour; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.font = `600 13px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, X, Y + .5); g.textAlign = 'left'; }
WM.draws.push(st => {
  const me = R.me[S.id]; g.lineJoin = g.lineCap = 'round';
  const near = R.goal && R.goal.walk ? R.legs.slice(0, NEXT) : R.legs;
  if (R.on && near !== R.legs) { g.strokeStyle = BLUE; g.lineWidth = 1.6; g.globalAlpha = .6; for (const l of R.legs.slice(NEXT, 20)) if (l) for (const p of l.parts) { g.beginPath(); p.pts.forEach(([x, y], i) => i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.stroke(); } g.globalAlpha = 1; }
  if (R.on) for (const [w, c] of [[9, '#fff'], [5.5, BLUE]]) for (const l of near) if (l) for (const p of R.home && l.back ? l.back : l.parts) {
    if (p.kind === 'climb' || p.kind === 'slide') continue; g.beginPath(); p.pts.forEach(([x, y], i) => i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.strokeStyle = c === BLUE && p.kind === 'foot' ? '#e5484d' : c; g.lineWidth = w; g.setLineDash(c === BLUE && p.kind !== 'way' && p.kind !== 'bridge' ? [2, 9] : []); g.stroke(); }
  g.setLineDash([]); if (R.on) for (const l of near) if (l && l.climb) R.slopes(l, st);
  g.setLineDash([]); g.lineCap = 'butt'; g.lineJoin = 'miter';
  if (me && !WM.draping) { const X = sx(me[0]), Y = sy(me[1]); g.beginPath(); g.arc(X, Y, 8, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(X, Y, 5.5, 0, 7); g.fillStyle = BLUE; g.fill(); if (!R.on) label('You', X + 13, Y, 13, st.ink, 'left', 600); }
});
// climbs in the colour of their grade with arrows the way you go, slides in violet, rests and the place to leave the horse
R.slopes = (l, st) => {
  const home = R.home && l.back, dark = '#0b0f18', c = l.climb, grade = home ? c.back.grade : c.grade, head = (X, Y, a, colour, halo) => { g.save(); g.translate(X, Y); g.rotate(a); g.beginPath(); g.moveTo(7, 0); g.lineTo(-4, -5.5); g.lineTo(-4, 5.5); g.closePath(); g.lineWidth = 2.5; g.strokeStyle = halo; g.stroke(); g.fillStyle = colour; g.fill(); g.restore(); };
  for (const p of home ? l.back : l.parts) { if (p.kind !== 'climb' && p.kind !== 'slide') continue; const colour = p.kind === 'slide' ? '#d9a2ff' : GRADES[p.grade][1], halo = p.kind === 'climb' && p.grade === 4 ? '#fff' : dark, v = p.pts.map(q => [sx(q[0]), sy(q[1])]);
    for (const [s, w] of [[halo, 7], [colour, 4]]) { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); v.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.stroke(); }
    let left = 14, far = v.reduce((s, q, i) => i ? s + Math.hypot(q[0] - v[i - 1][0], q[1] - v[i - 1][1]) : 0, 0); if (far < 18) continue; if (far < 60) left = far / 2; for (let i = 1; i < v.length; i++) { const [x, y] = v[i - 1], dx = v[i][0] - x, dy = v[i][1] - y, n = Math.hypot(dx, dy); let at = left; while (at < n) { head(x + dx * at / n, y + dy * at / n, Math.atan2(dy, dx), colour, halo); at += 60; } left = at - n; } }
  if (k > .8) for (const [x, y, tree] of home ? c.backRests : c.rests) { g.beginPath(); g.arc(sx(x), sy(y), 4, 0, 7); g.fillStyle = tree ? '#8be04e' : '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = dark; g.stroke(); }
  if (c.horse) { const X = sx(c.horse[0]), Y = sy(c.horse[1]); g.fillStyle = '#ffd24a'; g.strokeStyle = dark; g.lineWidth = 2.5; g.beginPath(); g.rect(X - 7, Y - 7, 14, 14); g.fill(); g.stroke(); }
};
// called last, so the numbers lie on top of the treasure marks
const pins = st => { if (R.on) (R.goal && R.goal.walk ? R.stops.slice(0, NEXT) : R.stops).forEach((o, i) => pin(o.at, String(i + 1), o.colour || BLUE, st)); };
if (typeof module !== 'undefined') module.exports = pathFinder;
