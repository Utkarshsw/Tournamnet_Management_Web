// Drives the real website over HTTP. Uses an in-memory database, or the empty
// PostgreSQL database named in TEST_DATABASE_URL.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';

let db, server, base;
before(async () => {
  db = await openDb({ url: process.env.TEST_DATABASE_URL });
  server = createApp(db).listen(0);
  await new Promise((resolve) => { server.once('listening', resolve); });
  base = `http://localhost:${server.address().port}`;
});
after(async () => { server.close(); server.closeAllConnections(); await db.close(); });

// A visitor with their own cookie.
function visitor() {
  let cookie = '';
  const go = async (path, body, headers = {}) => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', body: body && new URLSearchParams(body), redirect: 'manual', headers: { cookie, ...headers } });
    const set = res.headers.getSetCookie()[0];
    if (set) cookie = set.split(';')[0];
    return { status: res.status, to: res.headers.get('location') ?? '', html: await res.text(), headers: res.headers };
  };
  return { get: (path, headers) => go(path, undefined, headers), post: (path, body = {}, headers) => go(path, body, headers) };
}
let n = 0;
async function member(name) {
  const v = visitor();
  const res = await v.post('/signup', { name, email: `user${++n}@example.com`, password: 'long enough pw' });
  assert.equal(res.status, 303, res.html);
  return v;
}
const details = { name: 'Test Cup', sport: 'football', format: 'knockout', starts_at: '2090-05-01T10:00', venue: 'Hall', city: 'Pune', lat: '18.5', lng: '73.8', max_teams: '4', team_size: '2' };
const start = async (organiser, changes = {}) => {
  const res = await organiser.post('/tournaments/new', { ...details, ...changes });
  assert.equal(res.status, 303, res.html);
  return res.to.match(/\d+/)[0];
};
const matchIds = (page) => [...page.html.matchAll(/id="m(\d+)"/g)].map((m) => m[1]);

test('a whole knockout, from sign-up to champion', async () => {
  const organiser = await member('Olive');
  const captain = await member('Cam');
  const friend = await member('Fay');
  const id = await start(organiser);

  const entered = await captain.post(`/tournaments/${id}/teams`, { team: 'Rovers' });
  const teamPath = entered.to.split('?')[0];
  const invite = (await captain.get(teamPath)).html.match(/\/join\/\w+/)[0];
  assert.match((await visitor().get(invite)).html, /Join Rovers/);
  assert.equal((await friend.post(invite)).status, 303);
  assert.match((await (await member('Late')).post(invite)).html, /Rovers is full/);
  for (const team of ['United', 'City']) assert.equal((await organiser.post(`/tournaments/${id}/teams/add`, { team, players: 'One\nTwo' })).status, 303);

  assert.equal((await captain.post(`/tournaments/${id}/draw`, { order: 'signup' })).status, 403);
  assert.equal((await organiser.post(`/tournaments/${id}/draw`, { order: 'signup' })).status, 303);
  const [semi, final] = matchIds(await organiser.get(`/tournaments/${id}/manage`));
  const score = (match, home, away, tiebreak = '') => organiser.post(`/tournaments/${id}/matches/${match}`, { home, away, tiebreak });

  assert.match((await score(final, '1', '0')).html, /still waiting for its teams/);
  assert.match((await score(semi, '1', '1')).html, /choose who won the tie-break/);
  assert.equal((await captain.post(`/tournaments/${id}/matches/${semi}`, { home: '9', away: '0' })).status, 403);
  assert.equal((await score(semi, '1', '1', 'away')).status, 303);
  assert.equal((await score(final, '3', '2')).status, 303);
  assert.match((await visitor().get(`/tournaments/${id}`)).html, /Winner<\/span> Rovers/);
  assert.match((await score(semi, '5', '0')).html, /Clear that score first/);
  assert.equal((await score(final, '', '')).status, 303);
  assert.equal((await score(semi, '5', '0')).status, 303);
  assert.doesNotMatch((await visitor().get(`/tournaments/${id}/live`)).html, /Winner<\/span>/);
});

test('a league fills its table and can end in a shared win', async () => {
  const organiser = await member('Lena');
  const id = await start(organiser, { format: 'league' });
  for (const team of ['A', 'B']) await organiser.post(`/tournaments/${id}/teams/add`, { team });
  await organiser.post(`/tournaments/${id}/draw`, { order: 'random' });
  const [only] = matchIds(await organiser.get(`/tournaments/${id}/manage`));
  await organiser.post(`/tournaments/${id}/matches/${only}`, { home: '1', away: '1' });
  assert.match((await visitor().get(`/tournaments/${id}`)).html, /Joint winners<\/span> A, B/);
});

test('tickets open only for their owner and the organiser, and check in once', async () => {
  const organiser = await member('Omar');
  const captain = await member('Cleo');
  const stranger = await member('Sam');
  const id = await start(organiser);
  const other = await start(stranger);
  await captain.post(`/tournaments/${id}/teams`, { team: 'Solo' });
  const ticket = (await captain.get('/me')).html.match(/\/t\/\w+/)[0];
  const code = ticket.slice(3);
  assert.match((await captain.get(ticket)).html, /<svg[^>]*xmlns/);
  assert.equal((await stranger.get(ticket)).status, 403);
  assert.equal((await visitor().get(ticket)).status, 303);

  const json = { accept: 'application/json' };
  const desk = `/tournaments/${id}/checkin`;
  assert.equal((await captain.post(desk, { code }, json)).status, 403);
  assert.equal((await stranger.post(`/tournaments/${other}/checkin`, { code }, json)).status, 404);
  assert.equal(JSON.parse((await organiser.post(desk, { code: `${base}/t/${code}` }, json)).html).already, false);
  assert.equal(JSON.parse((await organiser.post(desk, { code: code.toLowerCase().match(/.{4}/g).join(' ') }, json)).html).already, true);
  assert.match((await organiser.post(desk, { code, undo: '1' })).html, /Check-in undone/);
});

test('two teams racing for the last place: only one gets it', async () => {
  const organiser = await member('Rae');
  const id = await start(organiser, { max_teams: '2' });
  const people = await Promise.all(['P', 'Q', 'R', 'S'].map(member));
  const results = await Promise.all(people.map((p, i) => p.post(`/tournaments/${id}/teams`, { team: `Team ${i}` })));
  assert.deepEqual(results.map((r) => r.status).sort(), [303, 303, 400, 400]);
});

test('outsiders cannot see or change what is not theirs', async () => {
  const organiser = await member('Ola');
  const captain = await member('Cy');
  const stranger = await member('Sid');
  const id = await start(organiser);
  const team = (await captain.post(`/tournaments/${id}/teams`, { team: 'Mine' })).to.split('?')[0];
  const player = (await organiser.get(team)).html;
  assert.equal((await stranger.get(team)).status, 403);
  assert.equal((await stranger.post(`${team}/withdraw`)).status, 403);
  for (const path of ['manage', 'edit', 'checkin']) assert.equal((await stranger.get(`/tournaments/${id}/${path}`)).status, 403);
  for (const path of ['edit', 'draw', 'undo-draw', 'cancel', 'teams/add']) assert.equal((await stranger.post(`/tournaments/${id}/${path}`, { ...details, team: 'X' })).status, 403, path);
  assert.match(player, /Mine/);
  assert.doesNotMatch((await visitor().get(`/tournaments/${id}`)).html, /Cy/);
});

test('text from people is shown as text, never run', async () => {
  const organiser = await member('<img src=x>');
  const id = await start(organiser, { name: '<script>alert(1)</script>', description: '"><b>hi' });
  for (const path of [`/tournaments/${id}`, '/tournaments?q="><script>', `/tournaments/${id}/edit`]) {
    assert.doesNotMatch((await organiser.get(path)).html, /<script>|<img src=x|<b>hi/);
  }
});

test('forms from other sites, off-site redirects and password guessing are refused', async () => {
  const v = await member('Vic');
  assert.equal((await v.post('/tournaments/new', details, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await v.post('/tournaments/new', details, { 'sec-fetch-site': 'cross-site' })).status, 403);
  for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
    const res = await visitor().post('/login', { email: `user${n}@example.com`, password: 'long enough pw', next });
    assert.equal(res.to, '/me');
  }
  const guess = visitor();
  let res;
  for (let i = 0; i < 11; i++) res = await guess.post('/login', { email: `user${n}@example.com`, password: 'wrong' });
  assert.equal(res.status, 429);
});

test('editing keeps limits honest, and fixes the format once the draw is made', async () => {
  const organiser = await member('Ed');
  const id = await start(organiser);
  for (const team of ['A', 'B', 'C']) await organiser.post(`/tournaments/${id}/teams/add`, { team, players: 'x\ny' });
  assert.match((await organiser.post(`/tournaments/${id}/edit`, { ...details, max_teams: '2' })).html, /3 teams have already signed up/);
  assert.match((await organiser.post(`/tournaments/${id}/edit`, { ...details, team_size: '1' })).html, /already has 2 players/);
  await organiser.post(`/tournaments/${id}/draw`, { order: 'random' });
  assert.equal((await organiser.post(`/tournaments/${id}/edit`, { ...details, format: 'league', name: 'Renamed' })).status, 303);
  assert.match((await visitor().get(`/tournaments/${id}`)).html, /Renamed[\s\S]*Football, knockout/);
  assert.equal((await organiser.post(`/tournaments/${id}/undo-draw`)).status, 303);
  assert.equal((await organiser.post(`/tournaments/${id}/cancel`)).status, 303);
  assert.doesNotMatch((await visitor().get('/tournaments?q=Renamed')).html, new RegExp(`/tournaments/${id}"`));
});

test('bad dates, numbers and searches get a plain answer', async () => {
  const v = await member('Bea');
  assert.match((await v.post('/tournaments/new', { ...details, starts_at: '2090-02-31T10:00' })).html, /Enter the date and time/);
  assert.match((await v.post('/tournaments/new', { ...details, format: 'league', max_teams: '21' })).html, /from 2 to 20/);
  for (const path of ['/tournaments?near=abc', '/tournaments?near=999,1', '/tournaments?page=-4', '/tournaments?sport=constructor', '/tournaments?q=100%25_&q=b', '/?ok=__proto__']) {
    assert.equal((await visitor().get(path)).status, 200, path);
  }
  assert.match((await visitor().get('/tournaments?near=18.5,73.8')).html, /km away/);
});
