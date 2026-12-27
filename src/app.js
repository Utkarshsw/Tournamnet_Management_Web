import express from 'express';
import QRCode from 'qrcode';
import { fileURLToPath } from 'node:url';
import { checkPassword, endSession, hashPassword, limiter, readSession, sessionUser, startSession } from './auth.js';
import { UserError, notAllowed, notFound } from './errors.js';
import { FORMATS, SPORTS } from './sports.js';
import * as store from './tournaments.js';
import { html } from './html.js';
import { page } from './views/layout.js';
import * as people from './views/people.js';
import * as views from './views/tournaments.js';

const MESSAGES = {
  created: 'Tournament started. Share this page so teams can sign up.',
  saved: 'Changes saved.', entered: 'Your team is in. Now invite your players.', joined: "You're on the team.",
  left: 'You have left the team.', removed: 'Player removed.', withdrawn: 'Team withdrawn.', added: 'Team added.',
  drawn: 'The draw is made. Enter scores here as matches finish.', undone: 'Draw undone. Sign-ups are open again.',
  score: 'Match saved.', cancelled: 'Tournament cancelled.', password: 'Password changed.',
};

const folder = (path) => fileURLToPath(new URL(path, import.meta.url));

// Form values, always as trimmed single-line strings ("lines" keeps line breaks).
const lines = (value) => (typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').trim();
const text = (value) => lines(value).replace(/\s+/g, ' ');

const need = (value, label, max) => {
  if (!value) throw new UserError(`Enter ${label}.`);
  if (value.length > max) throw new UserError(`Shorten ${label} to ${max} characters or fewer.`);
  return value;
};
const whole = (value, label, min, max) => {
  if (!/^\d{1,4}$/.test(value) || Number(value) < min || Number(value) > max) throw new UserError(`${label} must be a whole number from ${min} to ${max}.`);
  return Number(value);
};
const latLng = (lat, lng) => {
  if (text(lat) === '' || text(lng) === '') return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  return Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 ? point : null;
};
const teamName = (value) => need(value, 'a team name', 50);

const formValues = (body) => ({
  ...Object.fromEntries(['name', 'sport', 'format', 'starts_at', 'venue', 'city', 'lat', 'lng', 'max_teams', 'team_size', 'entry_fee'].map((k) => [k, text(body[k])])),
  description: lines(body.description),
});

function checkTournament(v) {
  need(v.name, 'a tournament name', 80);
  if (!Object.hasOwn(SPORTS, v.sport)) throw new UserError('Choose a sport.');
  if (!Object.hasOwn(FORMATS, v.format)) throw new UserError('Choose a format.');
  const starts = /^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(v.starts_at) ? new Date(`${v.starts_at}Z`) : null;
  if (!starts || Number.isNaN(+starts) || starts.toISOString().slice(0, 16) !== v.starts_at) throw new UserError('Enter the date and time it starts.');
  need(v.venue, 'a venue', 120);
  need(v.city, 'a town or city', 80);
  if (v.entry_fee.length > 60) throw new UserError('Shorten the entry fee to 60 characters or fewer.');
  if (v.description.length > 4000) throw new UserError('Shorten the rules and details to 4,000 characters or fewer.');
  return { ...v, lat: null, lng: null, ...latLng(v.lat, v.lng),
    max_teams: whole(v.max_teams, 'Most teams', 2, v.format === 'league' ? 20 : 64),
    team_size: whole(v.team_size, 'Most players per team', 1, 30) };
}

// Only ever send people on to a page of this site.
const localPath = (value) => (typeof value === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(value) ? value : '');

export function createApp(db, { publicUrl, trustProxy = 0 } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  const logins = limiter(10, 15);
  const loginsByAddress = limiter(50, 15);
  const signups = limiter(20, 60);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
      ...(req.secure && { 'Strict-Transport-Security': 'max-age=31536000' }),
    });
    next();
  });
  app.use(express.static(folder('../public'), { maxAge: '1h' }));
  for (const [name, path] of [['leaflet', 'leaflet/dist'], ['archivo', '@fontsource-variable/archivo/files'], ['jsqr', 'jsqr/dist']]) {
    app.use(`/vendor/${name}`, express.static(folder(`../node_modules/${path}`), { maxAge: '7d' }));
  }

  // Refuse forms posted from other websites. The session cookie is also SameSite=Lax.
  app.use((req, res, next) => {
    if (['GET', 'HEAD'].includes(req.method)) return next();
    const { origin } = req.headers;
    const site = req.headers['sec-fetch-site'];
    const home = publicUrl ? new URL(publicUrl).host : req.host;
    const foreign = site ? site !== 'same-origin' : origin && (!URL.canParse(origin) || new URL(origin).host !== home);
    next(foreign ? new UserError('That form came from another website, so it was not accepted.', 403) : undefined);
  });
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));

  app.use(async (req, res, next) => {
    const hash = readSession(req);
    req.user = hash ? await sessionUser(db, hash) : undefined;
    res.set('Cache-Control', 'no-store');
    res.show = (options) => res.send(String(page({ user: req.user, message: MESSAGES[Object.hasOwn(MESSAGES, String(req.query.ok)) ? req.query.ok : ''], ...options })));
    next();
  });
  for (const name of ['id', 'player', 'match']) {
    app.param(name, (req, res, next, value) => next(/^\d{1,9}$/.test(value) ? undefined : notFound()));
  }

  const signedIn = (req, res, next) => {
    if (req.user) return next();
    const back = req.method === 'GET' ? req.originalUrl : localPath(req.path.replace(/\/(teams|withdraw|remove)$/, ''));
    res.redirect(303, `/login?next=${encodeURIComponent(back)}`);
  };
  // Runs a change. If it fails with a message for the person, `again` shows the form with that message.
  const attempt = async (res, change, again) => {
    try {
      return await change();
    } catch (err) {
      if (!(err instanceof UserError) || [403, 404].includes(err.status)) throw err;
      res.status(err.status);
      await again(err.message);
    }
  };
  const origin = (req) => (publicUrl ? publicUrl.replace(/\/+$/, '') : `${req.protocol}://${req.host}`);

  // People

  app.get('/signup', (req, res) => (req.user ? res.redirect('/me') : res.show({ title: 'Create an account', body: people.signup({ to: localPath(req.query.next) }) })));
  app.post('/signup', async (req, res) => {
    const to = localPath(req.body.next);
    const values = { name: text(req.body.name), email: text(req.body.email).toLowerCase() };
    await attempt(res, async () => {
      need(values.name, 'your name', 60);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) || values.email.length > 200) throw new UserError('Enter an email address like name@example.com.');
      const password = newPassword(req.body.password);
      if (signups.blocked(req.ip)) throw new UserError('Too many new accounts from this connection. Try again in an hour.', 429);
      signups.hit(req.ip);
      const row = await db.one('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id',
        [values.name, values.email, await hashPassword(password)]);
      if (!row) throw new UserError('There is already an account with that email. Log in instead.');
      await startSession(db, req, res, row.id);
      res.redirect(303, to || '/me');
    }, (error) => res.show({ title: 'Create an account', body: people.signup({ values, error, to }) }));
  });

  app.get('/login', (req, res) => (req.user ? res.redirect(localPath(req.query.next) || '/me') : res.show({ title: 'Log in', body: people.login({ to: localPath(req.query.next) }) })));
  app.post('/login', async (req, res) => {
    const to = localPath(req.body.next);
    const email = text(req.body.email).toLowerCase();
    const key = `${req.ip} ${email}`;
    await attempt(res, async () => {
      if (logins.blocked(key) || loginsByAddress.blocked(req.ip)) throw new UserError('Too many tries. Wait 15 minutes, then try again.', 429);
      logins.hit(key);
      loginsByAddress.hit(req.ip);
      const user = await db.one('SELECT id, password_hash FROM users WHERE email = $1', [email]);
      if (!await checkPassword(String(req.body.password ?? '').slice(0, 200), user?.password_hash)) throw new UserError("That email and password don't match an account.");
      logins.clear(key);
      await startSession(db, req, res, user.id);
      res.redirect(303, to || '/me');
    }, (error) => res.show({ title: 'Log in', body: people.login({ values: { email }, error, to }) }));
  });
  app.post('/logout', async (req, res) => {
    await endSession(db, req, res);
    res.redirect(303, '/');
  });

  app.get('/account', signedIn, (req, res) => res.show({ title: 'Account', body: people.account({ user: req.user }) }));
  app.post('/account/password', signedIn, (req, res) => attempt(res, async () => {
    const password = newPassword(req.body.password);
    const key = `password ${req.user.id}`;
    if (logins.blocked(key)) throw new UserError('Too many tries. Wait 15 minutes, then try again.', 429);
    logins.hit(key);
    const { password_hash } = await db.one('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!await checkPassword(String(req.body.current ?? '').slice(0, 200), password_hash)) throw new UserError('Your current password is not right.');
    await db.all('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(password), req.user.id]);
    await db.all('DELETE FROM sessions WHERE user_id = $1', [req.user.id]);
    logins.clear(key);
    await startSession(db, req, res, req.user.id);
    res.redirect(303, '/account?ok=password');
  }, (error) => res.show({ title: 'Account', body: people.account({ user: req.user, error }) })));

  app.get('/me', signedIn, async (req, res) => res.show({ title: 'My games', body: people.me(await store.mine(db, req.user.id)) }));

  // Finding and starting tournaments

  app.get('/', async (req, res) => {
    const { rows } = await store.search(db, {});
    res.show({ body: views.home({ upcoming: rows.slice(0, 6) }) });
  });

  app.get('/tournaments', async (req, res) => {
    const [lat, lng] = text(req.query.near).split(',');
    const near = latLng(lat, lng);
    const query = {
      q: text(req.query.q).slice(0, 80), sport: Object.hasOwn(SPORTS, text(req.query.sport)) ? req.query.sport : '',
      when: req.query.when === 'past' ? 'past' : '', near: near ? `${near.lat},${near.lng}` : '',
    };
    const at = Math.min(Math.max(Number.parseInt(req.query.page, 10) || 1, 1), 1000);
    const { rows, more } = await store.search(db, { q: query.q, sport: query.sport, past: query.when === 'past', near, page: at });
    res.show({ title: 'Find a tournament', map: true, wide: true, body: views.search({ list: rows, more, query, page: at }) });
  });

  const blank = { name: '', sport: '', format: '', starts_at: '', venue: '', city: '', lat: '', lng: '', max_teams: 8, team_size: 7, entry_fee: '', description: '' };
  app.get('/tournaments/new', signedIn, (req, res) => res.show({ title: 'Start a tournament', map: true, body: views.form({ values: blank }) }));
  app.post('/tournaments/new', signedIn, async (req, res) => {
    const values = formValues(req.body);
    await attempt(res, async () => {
      const id = await store.create(db, req.user.id, checkTournament(values));
      res.redirect(303, `/tournaments/${id}?ok=created`);
    }, (error) => res.show({ title: 'Start a tournament', map: true, body: views.form({ values, error }) }));
  });

  // One tournament

  const showTournament = async (req, res, id, extra = {}) => {
    const t = await store.get(db, id);
    const [teams, matches] = [await store.teamsOf(db, id), await store.matchesOf(db, id)];
    const own = req.user && (await store.mine(db, req.user.id)).playing.find((p) => p.id === t.id);
    res.show({ title: t.name, map: t.lat !== null, wide: true, body: views.show({ t, teams, matches, user: req.user, own, ...extra }) });
  };
  app.get('/tournaments/:id', (req, res) => showTournament(req, res, req.params.id));
  app.get('/tournaments/:id/live', async (req, res) => {
    const t = await store.get(db, req.params.id);
    const matches = await store.matchesOf(db, t.id);
    res.set('X-Status', t.status);
    res.send(matches.length ? String(views.live({ t, teams: await store.teamsOf(db, t.id), matches })) : '');
  });
  app.post('/tournaments/:id/teams', signedIn, async (req, res) => {
    const name = text(req.body.team);
    await attempt(res, async () => {
      const team = await store.enterTeam(db, req.params.id, req.user, teamName(name));
      res.redirect(303, `/teams/${team}?ok=entered`);
    }, (error) => showTournament(req, res, req.params.id, { error, teamName: name }));
  });

  const organised = async (req) => {
    const t = await store.get(db, req.params.id);
    if (t.organiser_id !== req.user.id) throw notAllowed();
    return t;
  };
  const showManage = async (req, res, extra = {}) => {
    const t = await organised(req);
    res.show({ title: `Manage ${t.name}`, wide: true, body: views.manage({ t, teams: await store.teamsOf(db, t.id), matches: await store.matchesOf(db, t.id), ...extra }) });
  };
  app.get('/tournaments/:id/manage', signedIn, (req, res) => showManage(req, res));

  app.get('/tournaments/:id/edit', signedIn, async (req, res) => {
    const t = await organised(req);
    res.show({ title: `Edit ${t.name}`, map: true, body: views.form({ t, values: t }) });
  });
  app.post('/tournaments/:id/edit', signedIn, async (req, res) => {
    const t = await organised(req);
    // Fields that are fixed after the draw are not sent by the form, so keep what they were.
    const kept = t.status === 'open' ? {} : { sport: t.sport, format: t.format, max_teams: String(t.max_teams), team_size: String(t.team_size) };
    const values = { ...formValues(req.body), ...kept };
    await attempt(res, async () => {
      await store.update(db, t.id, req.user.id, checkTournament(values));
      res.redirect(303, `/tournaments/${t.id}?ok=saved`);
    }, (error) => res.show({ title: `Edit ${t.name}`, map: true, body: views.form({ t, values, error }) }));
  });

  // Changes made from the manage page all go back to it.
  const change = (path, ok, act) => app.post(`/tournaments/:id/${path}`, signedIn, (req, res) => attempt(res, async () => {
    await act(req);
    res.redirect(303, `/tournaments/${req.params.id}/manage?ok=${ok}`);
  }, (error) => showManage(req, res, { error, added: { team: text(req.body.team), players: lines(req.body.players) } })));
  change('teams/add', 'added', (req) => {
    const players = lines(req.body.players).split('\n').map(text).filter(Boolean);
    for (const name of players) need(name, 'each player name', 60);
    return store.addTeamByHand(db, req.params.id, req.user.id, teamName(text(req.body.team)), players);
  });
  change('draw', 'drawn', (req) => store.makeDraw(db, req.params.id, req.user.id, req.body.order));
  change('undo-draw', 'undone', (req) => store.undoDraw(db, req.params.id, req.user.id));
  change('cancel', 'cancelled', (req) => store.cancel(db, req.params.id, req.user.id));

  app.post('/tournaments/:id/matches/:match', signedIn, async (req, res) => {
    const sent = Object.fromEntries(['home', 'away', 'court', 'time', 'tiebreak'].map((k) => [k, text(req.body[k])]));
    const score = (value) => (value === '' ? null : whole(value, 'A score', 0, 9999));
    await attempt(res, async () => {
      if (sent.court.length > 30) throw new UserError('Shorten the court name to 30 characters or fewer.');
      if (sent.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(sent.time)) throw new UserError('Enter the time as hours and minutes, like 14:30.');
      await store.saveMatch(db, req.params.id, req.user.id, req.params.match, { ...sent, home: score(sent.home), away: score(sent.away) });
      res.redirect(303, `/tournaments/${req.params.id}/manage?ok=score#m${req.params.match}`);
    }, (error) => showManage(req, res, { error, badMatch: { id: Number(req.params.match), error, sent } }));
  });

  // Teams

  app.get('/teams/:id', signedIn, async (req, res) => {
    const team = await store.getTeam(db, req.params.id);
    const t = await store.get(db, team.tournament_id);
    if (t.organiser_id !== req.user.id && !team.players.some((p) => p.user_id === req.user.id)) throw notAllowed('Only the team and the organiser can see this page.');
    res.show({ title: team.name, body: people.team({ team, t, user: req.user, link: `${origin(req)}/join/${team.join_code}` }) });
  });
  app.post('/teams/:id/withdraw', signedIn, async (req, res) => {
    const id = await store.removeTeam(db, req.params.id, req.user.id);
    res.redirect(303, `/tournaments/${id}?ok=withdrawn`);
  });
  app.post('/teams/:id/players/:player/remove', signedIn, async (req, res) => {
    const team = await store.getTeam(db, req.params.id);
    const self = team.players.some((p) => p.id === Number(req.params.player) && p.user_id === req.user.id);
    await store.removePlayer(db, req.params.id, req.params.player, req.user.id);
    res.redirect(303, self ? `/tournaments/${team.tournament_id}?ok=left` : `/teams/${team.id}?ok=removed`);
  });

  const code = (value) => text(value).split('/t/').at(-1).toUpperCase().replace(/[^A-Z0-9]/g, '');
  app.get('/join/:code', async (req, res) => {
    const team = await store.teamByCode(db, code(req.params.code));
    if (!team) throw notFound('invite');
    res.show({ title: `Join ${team.name}`, body: people.join({ team, t: await store.get(db, team.tournament_id), user: req.user }) });
  });
  app.post('/join/:code', signedIn, async (req, res) => {
    res.redirect(303, `/teams/${await store.joinTeam(db, code(req.params.code), req.user)}?ok=joined`);
  });

  // Tickets and the check-in desk

  app.get('/t/:code', signedIn, async (req, res) => {
    const p = await store.ticket(db, code(req.params.code));
    if (!p) throw notFound('ticket');
    const owner = p.user_id === req.user.id;
    if (!owner && p.organiser_id !== req.user.id) throw notAllowed('Only the player and the organiser can see this ticket.');
    const qr = await QRCode.toString(`${origin(req)}/t/${p.ticket_code}`, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
    res.show({ title: `Ticket for ${p.name}`, body: people.ticket({ p, qr, owner }) });
  });

  const showDesk = async (req, res, extra = {}) => {
    const t = await organised(req);
    res.show({ title: `Check-in for ${t.name}`, wide: true, scripts: ['/vendor/jsqr/jsQR.js', '/scan.js'], body: views.checkin({ t, players: await store.playersOf(db, t.id), ...extra }) });
  };
  app.get('/tournaments/:id/checkin', signedIn, (req, res) => showDesk(req, res));
  app.post('/tournaments/:id/checkin', signedIn, async (req, res) => {
    const json = req.accepts(['html', 'json']) === 'json';
    const undo = req.body.undo === '1';
    try {
      const player = await store.checkIn(db, req.params.id, req.user.id, code(req.body.code), undo);
      const who = `${player.name}, ${player.team}`;
      const message = undo ? `Check-in undone: ${who}` : player.already ? `Already checked in: ${who}` : `Checked in: ${who}`;
      if (json) res.json({ ...player, message });
      else await showDesk(req, res, { done: message });
    } catch (err) {
      if (!(err instanceof UserError) || err.status === 403) throw err;
      res.status(err.status);
      if (json) res.json({ error: err.message });
      else await showDesk(req, res, { error: err.message });
    }
  });

  app.use((req, res, next) => next(notFound()));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const known = err instanceof UserError;
    const status = known ? err.status : err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    const message = known ? err.message : status === 500 ? "Something broke on our side and your change wasn't saved. Try again in a minute." : "We couldn't read that request.";
    const body = html`<div class="narrow"><h1>${status === 404 ? 'Not found' : status === 403 ? 'Not allowed' : "That didn't work"}</h1><p>${message}</p><p><a href="/">Go to the home page</a></p></div>`;
    res.status(status).send(String(page({ title: 'Problem', user: req.user, body })));
  });
  return app;
}

export function newPassword(value) {
  if (typeof value !== 'string' || value.length < 10) throw new UserError('Choose a password with at least 10 characters.');
  if (value.length > 200) throw new UserError('Choose a password with 200 characters or fewer.');
  return value;
}
