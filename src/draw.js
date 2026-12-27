// Pure tournament maths: no database, no web. Tested in test/draw.test.js.

export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Seed positions for a bracket, so that seeds 1 and 2 can only meet in the final.
// seedOrder(8) is [1, 8, 4, 5, 2, 7, 3, 6].
export function seedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, sum - seed]);
  }
  return order;
}

// Every match in the bracket, first round to final. Teams are in seed order.
// When the count isn't a power of two, the top seeds skip round one.
export function knockoutMatches(teamIds) {
  const size = 2 ** Math.ceil(Math.log2(teamIds.length));
  const places = seedOrder(size).map((seed) => teamIds[seed - 1] ?? null);
  const matches = [];
  for (let round = 1, count = size / 2; count >= 1; round++, count /= 2) {
    for (let slot = 0; slot < count; slot++) {
      matches.push({ round, slot, home_id: null, away_id: null, winner_id: null, is_bye: false });
    }
  }
  const find = (round, slot) => matches.find((m) => m.round === round && m.slot === slot);
  for (let slot = 0; slot < size / 2; slot++) {
    const match = find(1, slot);
    match.home_id = places[slot * 2];
    match.away_id = places[slot * 2 + 1];
    if (!match.home_id || !match.away_id) {
      match.is_bye = true;
      match.winner_id = match.home_id ?? match.away_id;
      const { round, slot: nextSlot, side } = nextPlace(match);
      find(round, nextSlot)[side] = match.winner_id;
    }
  }
  return matches;
}

// Where the winner of a knockout match goes.
export const nextPlace = ({ round, slot }) => ({
  round: round + 1,
  slot: Math.floor(slot / 2),
  side: slot % 2 === 0 ? 'home_id' : 'away_id',
});

// Everyone plays everyone once, and nobody plays twice in a round (circle method).
export function leagueMatches(teamIds) {
  const ring = teamIds.length % 2 ? [...teamIds, null] : [...teamIds];
  const matches = [];
  for (let round = 1; round < ring.length; round++) {
    let slot = 0;
    for (let i = 0; i < ring.length / 2; i++) {
      const pair = [ring[i], ring[ring.length - 1 - i]];
      if (pair.includes(null)) continue;
      // Swap sides every other round for the fixed team, so it isn't always "home".
      if (i === 0 && round % 2 === 0) pair.reverse();
      matches.push({ round, slot: slot++, home_id: pair[0], away_id: pair[1], winner_id: null, is_bye: false });
    }
    ring.splice(1, 0, ring.pop());
  }
  return matches;
}

export const POINTS = { win: 3, draw: 1 };

// League table. Order: points, score difference, score for, then name.
// Teams level on all three numbers share a position.
export function standings(teams, matches) {
  const rows = new Map(teams.map((t) => [t.id, { id: t.id, name: t.name, played: 0, won: 0, drawn: 0, lost: 0, scored: 0, conceded: 0, points: 0 }]));
  const add = (row, mine, theirs) => {
    row.played++;
    row.scored += mine;
    row.conceded += theirs;
    if (mine > theirs) { row.won++; row.points += POINTS.win; }
    else if (mine === theirs) { row.drawn++; row.points += POINTS.draw; }
    else row.lost++;
  };
  for (const m of matches) {
    if (m.home_score === null || m.away_score === null) continue;
    add(rows.get(m.home_id), m.home_score, m.away_score);
    add(rows.get(m.away_id), m.away_score, m.home_score);
  }
  const diff = (r) => r.scored - r.conceded;
  const level = (a, b) => a.points === b.points && diff(a) === diff(b) && a.scored === b.scored;
  const table = [...rows.values()].sort((a, b) =>
    b.points - a.points || diff(b) - diff(a) || b.scored - a.scored || a.name.localeCompare(b.name));
  table.forEach((row, i) => { row.position = i && level(row, table[i - 1]) ? table[i - 1].position : i + 1; });
  return table;
}

export function roundName(round, rounds) {
  const left = rounds - round;
  if (left === 0) return 'Final';
  if (left === 1) return 'Semi-finals';
  if (left === 2) return 'Quarter-finals';
  return `Round ${round}`;
}
