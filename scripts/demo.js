// Runs the website with made-up tournaments, in memory, so nothing touches your real data.
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { openDb } from '../src/db.js';
import * as store from '../src/tournaments.js';

const db = await openDb({});
const password = 'demo-password';
const hash = await hashPassword(password);
const addUser = async (name, email) => ({ name, ...await db.one('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id', [name, email, hash]) });
const organiser = await addUser('Demo Organiser', 'organiser@example.com');
const player = await addUser('Demo Player', 'player@example.com');

const on = (days, time) => `${new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)}T${time}`;
const NAMES = ['Asha', 'Ben', 'Chitra', 'Dev', 'Elena', 'Farid', 'Grace', 'Hugo', 'Imani', 'Jonas', 'Kavya', 'Leo'];
const start = async (values, teams) => {
  const id = await store.create(db, organiser.id, { entry_fee: '', description: '', ...values });
  for (const [i, name] of teams.entries()) {
    await store.addTeamByHand(db, id, organiser.id, name, NAMES.slice(0, Math.min(values.team_size, 4)).map((_, j) => NAMES[(i * 5 + j) % NAMES.length]));
  }
  return id;
};
const play = async (id, scores) => {
  await store.makeDraw(db, id, organiser.id, 'signup');
  for (const [round, slot, home, away, tiebreak = '', court = '', time = ''] of scores) {
    const m = await db.one('SELECT id FROM matches WHERE tournament_id = $1 AND round = $2 AND slot = $3', [id, round, slot]);
    await store.saveMatch(db, id, organiser.id, m.id, { home, away, tiebreak, court, time });
  }
};

const cup = await start({ name: 'Riverside Five-a-side Cup', sport: 'football', format: 'knockout', starts_at: on(0, '10:00'), venue: 'Riverside Sports Hall', city: 'Pune', lat: 18.5314, lng: 73.8446, max_teams: 8, team_size: 7, entry_fee: '₹500 per team, paid on the day', description: 'Two halves of ten minutes.\nIf the score is level at the end, it goes to penalties.' },
  ['Canal Street', 'Old Mill', 'Northside', 'Post Office XI', 'Harbour Lads', 'Green Lane', 'Station Road', 'Sunday Best']);
await play(cup, [[1, 0, 4, 1, '', 'Pitch 1', '10:00'], [1, 1, 2, 2, 'away', 'Pitch 2', '10:00'], [1, 2, 3, 0, '', 'Pitch 1', '10:30'], [1, 3, 1, 2, '', 'Pitch 2', '10:30'], [2, 0, 2, 1, '', 'Pitch 1', '11:15'], [2, 1, null, null, '', 'Pitch 1', '11:45']]);

const league = await start({ name: 'Monday Night Volleyball', sport: 'volleyball', format: 'league', starts_at: on(-1, '18:30'), venue: 'Deccan Gymkhana Courts', city: 'Pune', lat: 18.5167, lng: 73.8412, max_teams: 6, team_size: 8 },
  ['Block Party', 'Net Gains', 'Six Appeal', 'Dig Deep', 'Spike Force']);
await play(league, [[1, 0, 2, 1], [1, 1, 2, 0], [2, 0, 0, 2], [2, 1, 2, 1], [3, 0, 2, 0]]);

const badminton = await start({ name: 'New Year Doubles', sport: 'badminton', format: 'knockout', starts_at: on(9, '09:00'), venue: 'Shuttle House', city: 'Mumbai', lat: 19.076, lng: 72.8777, max_teams: 16, team_size: 2, entry_fee: '₹300 per pair', description: 'Best of three games to 21. Bring your own racket. Shuttles are provided.' },
  ['Drop Shots', 'Net Pair', 'Clear Winners']);
await store.enterTeam(db, badminton, player, 'Baseline');
await start({ name: 'Lakeside T10', sport: 'cricket', format: 'knockout', starts_at: on(16, '08:00'), venue: 'Lakeside Ground', city: 'Nashik', lat: 19.9975, lng: 73.7898, max_teams: 8, team_size: 13 }, ['Lower Order', 'Deep Cover', 'Night Watch', 'Silly Point', 'The Follow On']);
await start({ name: 'Three Schools Kabaddi Day', sport: 'kabaddi', format: 'league', starts_at: on(23, '15:00'), venue: 'Community Ground', city: 'Pune', lat: 18.4529, lng: 73.8652, max_teams: 6, team_size: 12 }, ['Red Raiders', 'Safe Hands']);

const port = Number(process.env.PORT) || 3000;
createApp(db).listen(port, () => console.log(`Demo running. Open http://localhost:${port}
  Log in as organiser@example.com or player@example.com, password: ${password}
  Everything resets when you stop it (Ctrl+C).`));
