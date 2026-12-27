// Everything that reads or changes tournaments, teams, players and matches.
import { UserError, notAllowed, notFound } from './errors.js';
import { knockoutMatches, leagueMatches, nextPlace, shuffle } from './draw.js';
import { makeCode } from './auth.js';

const PAGE = 20;
const DISTANCE = `6371 * 2 * asin(sqrt(least(1, power(sin(radians(t.lat - $LAT) / 2), 2)
  + cos(radians($LAT)) * cos(radians(t.lat)) * power(sin(radians(t.lng - $LNG) / 2), 2))))`;

export async function search(db, { q, sport, past, near, page = 1 }) {
  const params = [];
  const bind = (value) => `$${params.push(value)}`;
  // Start times are venue-local, so keep a day's slack: nothing drops off early anywhere.
  const cutoff = bind(new Date(Date.now() - 864e5).toISOString().slice(0, 10));
  const where = [past ? `t.starts_at < ${cutoff}` : `t.starts_at >= ${cutoff} AND t.status <> 'cancelled'`];
  if (sport) where.push(`t.sport = ${bind(sport)}`);
  if (q) {
    const like = bind(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(t.name ILIKE ${like} OR t.city ILIKE ${like} OR t.venue ILIKE ${like})`);
  }
  let distance = 'NULL::float8';
  if (near) {
    distance = DISTANCE.replaceAll('$LAT', `${bind(near.lat)}::float8`).replaceAll('$LNG', `${bind(near.lng)}::float8`);
  }
  const order = near ? 'distance ASC NULLS LAST, t.starts_at' : past ? 't.starts_at DESC' : 't.starts_at';
  const rows = await db.all(`
    SELECT t.*, ${distance} AS distance, (SELECT count(*)::int FROM teams WHERE tournament_id = t.id) AS team_count
    FROM tournaments t WHERE ${where.join(' AND ')}
    ORDER BY ${order}, t.id LIMIT ${PAGE + 1} OFFSET ${bind((page - 1) * PAGE)}`, params);
  return { rows: rows.slice(0, PAGE), more: rows.length > PAGE };
}

export async function get(db, id) {
  const t = await db.one(`
    SELECT t.*, u.name AS organiser_name, (SELECT count(*)::int FROM teams WHERE tournament_id = t.id) AS team_count
    FROM tournaments t JOIN users u ON u.id = t.organiser_id WHERE t.id = $1`, [id]);
  if (!t) throw notFound('tournament');
  return t;
}

export const teamsOf = (db, id) => db.all(`
  SELECT m.*, (SELECT count(*)::int FROM players WHERE team_id = m.id) AS player_count
  FROM teams m WHERE m.tournament_id = $1 ORDER BY m.id`, [id]);

export const matchesOf = (db, id) => db.all(`
  SELECT m.*, h.name AS home, a.name AS away FROM matches m
  LEFT JOIN teams h ON h.id = m.home_id LEFT JOIN teams a ON a.id = m.away_id
  WHERE m.tournament_id = $1 ORDER BY m.round, m.slot`, [id]);

export const playersOf = (db, id) => db.all(`
  SELECT p.*, m.name AS team FROM players p JOIN teams m ON m.id = p.team_id
  WHERE p.tournament_id = $1 ORDER BY lower(m.name), m.id, p.id`, [id]);

const FIELDS = ['name', 'sport', 'format', 'starts_at', 'venue', 'city', 'lat', 'lng', 'max_teams', 'team_size', 'entry_fee', 'description'];

export async function create(db, organiserId, values) {
  const row = await db.one(`INSERT INTO tournaments (organiser_id, ${FIELDS.join(', ')})
    VALUES ($1, ${FIELDS.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING id`,
    [organiserId, ...FIELDS.map((f) => values[f])]);
  return row.id;
}

// Runs `work` with the tournament row locked, so two people acting at the same
// moment can't, say, both take the last place.
const locked = (db, id, work) => db.tx(async (tx) => {
  const t = await tx.one('SELECT * FROM tournaments WHERE id = $1 FOR UPDATE', [id]);
  if (!t) throw notFound('tournament');
  return work(tx, t);
});
const asOrganiser = (db, id, userId, work) => locked(db, id, (tx, t) => {
  if (t.organiser_id !== userId) throw notAllowed();
  return work(tx, t);
});
const mustBeOpen = (t) => {
  if (t.status !== 'open') throw new UserError('Sign-ups are closed for this tournament, so teams can no longer change.');
};

export const update = (db, id, userId, values) => asOrganiser(db, id, userId, async (tx, t) => {
  if (t.status === 'cancelled') throw new UserError('This tournament is cancelled, so it can no longer be edited.');
  // Once the draw is made, the matches depend on these.
  const next = t.status === 'open' ? values
    : { ...values, sport: t.sport, format: t.format, max_teams: t.max_teams, team_size: t.team_size };
  const { teams, biggest } = await tx.one(`
    SELECT (SELECT count(*)::int FROM teams WHERE tournament_id = $1) AS teams,
      (SELECT coalesce(max(n), 0)::int FROM (SELECT count(*) AS n FROM players WHERE tournament_id = $1 GROUP BY team_id) x) AS biggest`, [id]);
  if (next.max_teams < teams) throw new UserError(`${teams} teams have already signed up, so the limit can't be lower than that.`);
  if (next.team_size < biggest) throw new UserError(`One team already has ${biggest} players, so the limit can't be lower than that.`);
  await tx.all(`UPDATE tournaments SET ${FIELDS.map((f, i) => `${f} = $${i + 2}`).join(', ')} WHERE id = $1`,
    [id, ...FIELDS.map((f) => next[f])]);
});

export const cancel = (db, id, userId) => asOrganiser(db, id, userId, async (tx, t) => {
  if (t.status === 'finished') throw new UserError("This tournament has finished, so it can't be cancelled.");
  await tx.all("UPDATE tournaments SET status = 'cancelled' WHERE id = $1", [id]);
});

const addPlayer = (tx, t, teamId, userId, name) => tx.all(
  'INSERT INTO players (tournament_id, team_id, user_id, name, ticket_code) VALUES ($1, $2, $3, $4, $5)',
  [t.id, teamId, userId, name, makeCode(12)]);

async function insertTeam(tx, t, captainId, name) {
  mustBeOpen(t);
  const { count } = await tx.one('SELECT count(*)::int AS count FROM teams WHERE tournament_id = $1', [t.id]);
  if (count >= t.max_teams) throw new UserError('Every place in this tournament is taken.');
  if (await tx.one('SELECT 1 FROM teams WHERE tournament_id = $1 AND lower(name) = lower($2)', [t.id, name])) {
    throw new UserError(`There is already a team called ${name}. Choose another name.`);
  }
  const team = await tx.one('INSERT INTO teams (tournament_id, captain_id, name, join_code) VALUES ($1, $2, $3, $4) RETURNING id',
    [t.id, captainId, name, makeCode(8)]);
  return team.id;
}

async function mustBeTeamless(tx, t, userId) {
  const team = await tx.one('SELECT m.name FROM players p JOIN teams m ON m.id = p.team_id WHERE p.tournament_id = $1 AND p.user_id = $2', [t.id, userId]);
  if (team) throw new UserError(`You are already in this tournament with ${team.name}.`);
}

export const enterTeam = (db, id, user, name) => locked(db, id, async (tx, t) => {
  await mustBeTeamless(tx, t, user.id);
  const teamId = await insertTeam(tx, t, user.id, name);
  await addPlayer(tx, t, teamId, user.id, user.name);
  return teamId;
});

export const addTeamByHand = (db, id, userId, name, players) => asOrganiser(db, id, userId, async (tx, t) => {
  if (players.length > t.team_size) throw new UserError(`Teams can have up to ${t.team_size} players. You listed ${players.length}.`);
  const teamId = await insertTeam(tx, t, null, name);
  for (const player of players) await addPlayer(tx, t, teamId, null, player);
  return teamId;
});

export const teamByCode = (db, code) => db.one(`
  SELECT m.*, (SELECT count(*)::int FROM players WHERE team_id = m.id) AS player_count
  FROM teams m WHERE m.join_code = $1`, [code]);

export async function joinTeam(db, code, user) {
  const found = await teamByCode(db, code);
  if (!found) throw notFound('invite');
  return locked(db, found.tournament_id, async (tx, t) => {
    mustBeOpen(t);
    const team = await tx.one('SELECT * FROM teams WHERE join_code = $1', [code]);
    if (!team) throw notFound('invite');
    await mustBeTeamless(tx, t, user.id);
    const { count } = await tx.one('SELECT count(*)::int AS count FROM players WHERE team_id = $1', [team.id]);
    if (count >= t.team_size) throw new UserError(`${team.name} is full.`);
    await addPlayer(tx, t, team.id, user.id, user.name);
    return team.id;
  });
}

export async function getTeam(db, id) {
  const team = await db.one('SELECT * FROM teams WHERE id = $1', [id]);
  if (!team) throw notFound('team');
  return { ...team, players: await db.all('SELECT * FROM players WHERE team_id = $1 ORDER BY id', [id]) };
}

// Captains and organisers can remove players; players can remove themselves.
export async function removePlayer(db, teamId, playerId, userId) {
  const { tournament_id } = await getTeam(db, teamId);
  return locked(db, tournament_id, async (tx, t) => {
    const team = await tx.one('SELECT * FROM teams WHERE id = $1', [teamId]);
    const player = await tx.one('SELECT * FROM players WHERE id = $1 AND team_id = $2', [playerId, teamId]);
    if (!team || !player) throw notFound('player');
    if (![team.captain_id, t.organiser_id, player.user_id].includes(userId)) throw notAllowed('Only the captain or the organiser can remove a player.');
    mustBeOpen(t);
    if (player.user_id && player.user_id === team.captain_id) throw new UserError("The captain can't leave the team. Withdraw the whole team instead.");
    await tx.all('DELETE FROM players WHERE id = $1', [playerId]);
  });
}

export async function removeTeam(db, teamId, userId) {
  const { tournament_id } = await getTeam(db, teamId);
  return locked(db, tournament_id, async (tx, t) => {
    const team = await tx.one('SELECT * FROM teams WHERE id = $1', [teamId]);
    if (!team) throw notFound('team');
    if (![team.captain_id, t.organiser_id].includes(userId)) throw notAllowed('Only the captain or the organiser can withdraw a team.');
    mustBeOpen(t);
    await tx.all('DELETE FROM teams WHERE id = $1', [teamId]);
    return t.id;
  });
}

export const makeDraw = (db, id, userId, order) => asOrganiser(db, id, userId, async (tx, t) => {
  if (t.status !== 'open') throw new UserError('The draw has already been made.');
  const ids = (await tx.all('SELECT id FROM teams WHERE tournament_id = $1 ORDER BY id', [id])).map((r) => r.id);
  if (ids.length < 2) throw new UserError('You need at least two teams before you can make the draw.');
  const seeds = order === 'signup' ? ids : shuffle(ids);
  for (const m of t.format === 'knockout' ? knockoutMatches(seeds) : leagueMatches(seeds)) {
    await tx.all('INSERT INTO matches (tournament_id, round, slot, home_id, away_id, winner_id, is_bye) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, m.round, m.slot, m.home_id, m.away_id, m.winner_id, m.is_bye]);
  }
  await tx.all("UPDATE tournaments SET status = 'running' WHERE id = $1", [id]);
});

export const undoDraw = (db, id, userId) => asOrganiser(db, id, userId, async (tx, t) => {
  if (t.status !== 'running') throw new UserError('There is no draw to undo.');
  if (await tx.one('SELECT 1 FROM matches WHERE tournament_id = $1 AND home_score IS NOT NULL', [id])) {
    throw new UserError('Some matches already have scores. Clear those scores before you undo the draw.');
  }
  await tx.all('DELETE FROM matches WHERE tournament_id = $1', [id]);
  await tx.all("UPDATE tournaments SET status = 'open' WHERE id = $1", [id]);
});

// Saves a match's court, time and score. Leaving both scores empty clears the result.
export const saveMatch = (db, id, userId, matchId, { home, away, tiebreak, court, time }) =>
  asOrganiser(db, id, userId, async (tx, t) => {
    if (!['running', 'finished'].includes(t.status)) throw new UserError('Scores can only be entered while the tournament is running.');
    const match = await tx.one('SELECT * FROM matches WHERE id = $1 AND tournament_id = $2', [matchId, id]);
    if (!match || match.is_bye) throw notFound('match');
    if ((home === null) !== (away === null)) throw new UserError('Enter both scores, or leave both empty.');
    if (home !== null && !(match.home_id && match.away_id)) throw new UserError('This match is still waiting for its teams.');

    let winner = null;
    if (home !== null) {
      if (home !== away) winner = home > away ? match.home_id : match.away_id;
      else if (t.format === 'knockout') {
        winner = { home: match.home_id, away: match.away_id }[tiebreak] ?? null;
        if (!winner) throw new UserError('A knockout match needs a winner. The score is level, so choose who won the tie-break.');
      }
    }

    if (t.format === 'knockout' && winner !== match.winner_id) {
      const { round, slot, side } = nextPlace(match);
      const next = await tx.one('SELECT * FROM matches WHERE tournament_id = $1 AND round = $2 AND slot = $3', [id, round, slot]);
      if (next?.winner_id) throw new UserError('The next match already has a score that depends on this one. Clear that score first.');
      if (next) await tx.all(`UPDATE matches SET ${side} = $1 WHERE id = $2`, [winner, next.id]);
    }
    await tx.all('UPDATE matches SET home_score = $1, away_score = $2, winner_id = $3, court = $4, time = $5 WHERE id = $6',
      [home, away, winner, court, time, matchId]);

    const left = await tx.one('SELECT 1 FROM matches WHERE tournament_id = $1 AND NOT is_bye AND home_score IS NULL LIMIT 1', [id]);
    await tx.all('UPDATE tournaments SET status = $1 WHERE id = $2', [left ? 'running' : 'finished', id]);
  });

export const ticket = (db, code) => db.one(`
  SELECT p.*, m.name AS team, t.name AS tournament, t.sport, t.starts_at, t.venue, t.city, t.status, t.organiser_id
  FROM players p JOIN teams m ON m.id = p.team_id JOIN tournaments t ON t.id = p.tournament_id
  WHERE p.ticket_code = $1`, [code]);

export const checkIn = (db, id, userId, code, undo = false) => asOrganiser(db, id, userId, async (tx, t) => {
  if (t.status === 'cancelled') throw new UserError('This tournament is cancelled.');
  const player = await tx.one(`SELECT p.*, m.name AS team FROM players p JOIN teams m ON m.id = p.team_id
    WHERE p.tournament_id = $1 AND p.ticket_code = $2`, [id, code]);
  if (!player) throw new UserError('That ticket is not for this tournament.', 404);
  if (undo) await tx.all('UPDATE players SET checked_in_at = NULL WHERE id = $1', [player.id]);
  else if (!player.checked_in_at) await tx.all('UPDATE players SET checked_in_at = now() WHERE id = $1', [player.id]);
  return { id: player.id, name: player.name, team: player.team, already: Boolean(player.checked_in_at) };
});

export const mine = async (db, userId) => ({
  playing: await db.all(`
    SELECT p.ticket_code, p.team_id, m.name AS team, m.captain_id, t.id, t.name, t.sport, t.starts_at, t.venue, t.city, t.status
    FROM players p JOIN teams m ON m.id = p.team_id JOIN tournaments t ON t.id = p.tournament_id
    WHERE p.user_id = $1 ORDER BY t.starts_at DESC`, [userId]),
  organising: await db.all(`
    SELECT t.*, (SELECT count(*)::int FROM teams WHERE tournament_id = t.id) AS team_count
    FROM tournaments t WHERE t.organiser_id = $1 ORDER BY t.starts_at DESC`, [userId]),
});
