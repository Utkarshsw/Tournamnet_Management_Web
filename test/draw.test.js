import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knockoutMatches, leagueMatches, nextPlace, seedOrder, standings } from '../src/draw.js';

const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);

test('seeds are placed so the best meet last', () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
});

test('every bracket size from 2 to 64 plays down to one winner', () => {
  for (let n = 2; n <= 64; n++) {
    const matches = knockoutMatches(ids(n));
    assert.equal(matches.filter((m) => !m.is_bye).length, n - 1, `${n} teams need ${n - 1} matches`);
    const first = matches.filter((m) => m.round === 1).flatMap((m) => [m.home_id, m.away_id]).filter(Boolean);
    assert.deepEqual(first.sort((a, b) => a - b), ids(n));
    // Let the better seed win every match: seed 1 must end up champion.
    for (const m of matches) {
      if (!m.is_bye) {
        assert.ok(m.home_id && m.away_id, `${n} teams: round ${m.round} has both sides`);
        m.winner_id = Math.min(m.home_id, m.away_id);
      }
      const to = nextPlace(m);
      const next = matches.find((x) => x.round === to.round && x.slot === to.slot);
      if (next) next[to.side] = m.winner_id;
    }
    assert.equal(matches.at(-1).winner_id, 1);
  }
});

test('in a league everyone meets once and nobody plays twice in a round', () => {
  for (let n = 2; n <= 20; n++) {
    const matches = leagueMatches(ids(n));
    const pairs = new Set(matches.map((m) => [m.home_id, m.away_id].sort((a, b) => a - b).join('-')));
    assert.equal(matches.length, (n * (n - 1)) / 2);
    assert.equal(pairs.size, matches.length);
    for (const round of new Set(matches.map((m) => m.round))) {
      const busy = matches.filter((m) => m.round === round).flatMap((m) => [m.home_id, m.away_id]);
      assert.equal(new Set(busy).size, busy.length);
    }
  }
});

test('the table counts points, then difference, then score, and shares level positions', () => {
  const teams = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }, { id: 4, name: 'D' }];
  const m = (home_id, away_id, home_score, away_score) => ({ home_id, away_id, home_score, away_score });
  const table = standings(teams, [m(1, 2, 3, 0), m(3, 4, 1, 1), m(1, 3, null, null)]);
  assert.deepEqual(table.map((r) => [r.name, r.points, r.position]), [['A', 3, 1], ['C', 1, 2], ['D', 1, 2], ['B', 0, 4]]);
});
