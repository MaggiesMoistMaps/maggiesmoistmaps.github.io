// How fast a ride is, and how long a tile takes. Only sums, nothing on the screen and nothing saved here.
// Measured in the game on horses; sources and what is still a guess: docs/features/speed.md.
const Speed = (() => {
  const START = {horse: 28, cart: 23, wagon: 18};                          // what an average player rides, when nothing is filled in
  const RARITY = {common: 0, rare: 1, supreme: 2, fantastic: 3};
  const PERKS = {fleeter: 1.5, strong: 1.5, lightning: 3, rare: 8};        // the first three are worth 3, 3 and 6, but on only half of the time
  const num = v => Number.isFinite(+v) && v !== '' && v !== null ? +v : 0;
  const piece = p => p ? num(p.ql) + num(p.enchant) + 60 * (RARITY[p.rarity] || 0) : 0;
  // kg: the rider with everything carried; saddleKg: the saddle with what is in it, counts half. 40 kg is free. 30 kg gave one point extra; lighter was never tested. Left empty: 60 kg.
  const load = r => Math.max(-1, ((num(r.kg) || 60) + num(r.saddleKg) / 2 - 40) / 10);
  function horse(r) {
    const gear = [...(r.shoes || []).slice(0, 4), r.saddle].reduce((s, p) => s + piece(p), 0) * 1.5 / 100;
    const perks = Object.keys(PERKS).reduce((s, k) => s + (r.perks && r.perks[k] ? PERKS[k] : 0), 0);
    return 18 + .72 * (gear + perks + 1 - load(r));                        // + 1: not hungry is 1 or 2, less what the game rounds off
  }
  const filled = r => (r.shoes || []).some(p => piece(p) > 0) || piece(r.saddle) > 0 || Object.values(r.perks || {}).some(Boolean) || num(r.kg) > 0;
  // ride: {type, typed, shoes: [{ql, enchant, rarity} x 4], saddle: {ql, enchant, rarity}, perks: {fleeter, strong, lightning, rare}, kg, saddleKg}; every part may be missing
  function flat(ride) {
    const r = ride || {}, type = START[r.type] ? r.type : 'horse';
    if (num(r.typed) > 0) return {kmh: num(r.typed), from: 'typed'};
    if (type === 'horse' && filled(r)) return {kmh: Math.max(3, horse(r)), from: 'worked out'};
    return {kmh: START[type], from: 'start'};                              // carts and wagons: their sum is not known yet, so typed or this
  }
  // seconds for one tile of 4 m; up: dirt gained in the direction of travel. Level, sideways and down cost nothing extra.
  const tile = (kmh, up) => 14.4 / kmh + (up > 0 ? .00444 * up ** 1.8 : 0);
  return {START, flat, tile};
})();
if (typeof module !== 'undefined') module.exports = Speed;
