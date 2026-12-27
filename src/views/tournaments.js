import { html, raw } from '../html.js';
import { FORMATS, SPORTS } from '../sports.js';
import { POINTS, roundName, standings } from '../draw.js';
import { chip, court, hallFloor } from './courts.js';
import { clock, confirm, count, day, field, longDate, month, problem } from './layout.js';

const sportName = (key) => (SPORTS[key] ?? SPORTS.other).name;

const places = (t) => {
  if (t.status === 'running') return 'In play';
  if (t.status === 'finished') return 'Finished';
  if (t.status === 'cancelled') return 'Cancelled';
  const left = t.max_teams - t.team_count;
  return left ? `${count(left, 'place')} left` : 'Full';
};

const rows = (list) => html`<ul class="plain fixtures">${list.map((t) => html`<li>
  <time datetime="${t.starts_at}"><b>${day(t.starts_at)}</b>${month(t.starts_at)}</time>
  <div class="grow"><h3><a href="/tournaments/${t.id}">${t.name}</a></h3>
    <p>${chip(t.sport)} ${sportName(t.sport)}, ${FORMATS[t.format].name.toLowerCase()}. ${t.venue}, ${t.city}${t.distance !== null && t.distance !== undefined && html` (${t.distance < 1 ? 'under 1' : Math.round(t.distance)} km away)`}</p></div>
  <div class="places"><strong>${places(t)}</strong><meter min="0" max="${t.max_teams}" value="${t.team_count}" aria-label="Teams entered">${t.team_count}</meter><span>${t.team_count} of ${t.max_teams} teams</span></div>
</li>`)}</ul>`;

export const home = ({ upcoming }) => html`
<section class="hero">
  ${hallFloor()}
  <div class="hero-text"><h1>Local tournaments, <span class="whole">from sign-up</span> to final</h1>
  <p>Find one near you and enter a team, or run your own. Knockabout makes the draw, keeps the scores and checks players in at the door.</p>
  <p class="actions"><a class="button" href="/tournaments">Find a tournament</a> <a class="button outline" href="/tournaments/new">Start a tournament</a></p></div>
  <nav class="hero-sports" aria-label="Browse by sport">${Object.entries(SPORTS).filter(([k]) => k !== 'other').map(([key, s]) => html`<a href="/tournaments?sport=${key}" data-highlight="${key}">${chip(key)} ${s.name}</a>`)}</nav>
</section>
<section><h2>On now and coming up</h2>
${upcoming.length ? html`${rows(upcoming)}<p><a href="/tournaments">See every tournament</a></p>`
    : html`<p>Nothing is on the calendar yet. <a href="/tournaments/new">Start a tournament</a> and it will show up here.</p>`}</section>`;

export const search = ({ list, more, query, page }) => {
  const link = (changes) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...query, ...changes })) if (v) params.set(k, v);
    return `/tournaments?${params}`;
  };
  const pins = list.filter((t) => t.lat !== null).map((t) => ({ lat: t.lat, lng: t.lng, name: t.name, url: `/tournaments/${t.id}` }));
  return html`<h1>Find a tournament</h1>
<form class="search" action="/tournaments" role="search">
  <div class="field"><label for="q">Name, place or city</label><input id="q" name="q" type="search" value="${query.q}" maxlength="80"></div>
  <div class="field"><label for="sport">Sport</label><select id="sport" name="sport"><option value="">Any sport</option>${options(query.sport)}</select></div>
  <div class="field"><label for="when">When</label><select id="when" name="when"><option value="">Coming up</option><option value="past" ${query.when === 'past' ? 'selected' : ''}>Already played</option></select></div>
  <button>Search</button><button type="button" class="quiet" data-near hidden>Nearest to me</button>
</form>
<p class="problem" data-near-problem hidden role="alert"></p>
<div class="split">
  <section aria-label="Results">${query.near && html`<p>Sorted by distance. <a href="${link({ near: '' })}">Sort by date</a></p>`}
  ${list.length ? rows(list) : html`<p>No tournaments match. Try a shorter search or <a href="/tournaments">clear the filters</a>, or <a href="/tournaments/new">start one yourself</a>.</p>`}
  <p class="actions">${page > 1 && html`<a class="button quiet" href="${link({ page: page - 1 })}">Previous</a>`} ${more && html`<a class="button quiet" href="${link({ page: page + 1 })}">Next</a>`}</p></section>
  ${pins.length > 0 && html`<div class="map" data-map data-pins="${JSON.stringify(pins)}" role="region" aria-label="Map of these tournaments"></div>`}
</div>`;
};

const options = (chosen) => Object.entries(SPORTS).map(([key, s]) => html`<option value="${key}" data-side="${s.side}" ${key === chosen ? 'selected' : ''}>${s.name}</option>`);

export const form = ({ values: v, error, t }) => {
  const fixed = t && t.status !== 'open';
  const lock = fixed ? 'disabled' : '';
  return html`<div class="medium">
<h1>${t ? `Edit ${t.name}` : 'Start a tournament'}</h1>${problem(error)}
<form method="post" action="${t ? `/tournaments/${t.id}/edit` : '/tournaments/new'}" class="stack">
  ${field({ label: 'Tournament name', name: 'name', value: v.name, attrs: raw('maxlength="80"') })}
  ${fixed && html`<p class="hint">The draw is made, so the sport, format and team limits are fixed.</p>`}
  <div class="field"><label for="sport">Sport</label><select id="sport" name="sport" data-sport-select ${lock}>${options(v.sport)}</select></div>
  <fieldset ${lock}><legend>Format</legend>${Object.entries(FORMATS).map(([key, f]) => html`
    <label class="choice"><input type="radio" name="format" value="${key}" required ${v.format === key ? 'checked' : ''}><span><strong>${f.name}</strong> ${f.hint}</span></label>`)}</fieldset>
  <div class="pair">
    ${field({ label: 'Most teams', name: 'max_teams', type: 'number', value: v.max_teams, hint: 'Up to 64, or 20 for a league.', attrs: raw(`min="2" max="64" ${lock}`) })}
    ${field({ label: 'Most players per team', name: 'team_size', type: 'number', value: v.team_size, hint: 'Count substitutes too.', attrs: raw(`min="1" max="30" ${lock}`) })}
  </div>
  ${field({ label: 'Starts', name: 'starts_at', type: 'datetime-local', value: v.starts_at, hint: 'In local time at the venue.' })}
  <div class="pair">
    ${field({ label: 'Venue', name: 'venue', value: v.venue, attrs: raw('maxlength="120"') })}
    ${field({ label: 'Town or city', name: 'city', value: v.city, attrs: raw('maxlength="80"') })}
  </div>
  <div class="field" data-picker hidden><p class="label" id="pin-label">Pin on the map <span class="soft">(optional)</span></p>
    <p class="hint">Click the map where the venue is. Players can then find it by distance.</p>
    <div class="map" data-pick role="region" aria-labelledby="pin-label"></div>
    <p class="actions"><button type="button" class="quiet small" data-here>Use my location</button> <button type="button" class="quiet small" data-unpin>Remove pin</button></p></div>
  <input type="hidden" name="lat" value="${v.lat}"><input type="hidden" name="lng" value="${v.lng}">
  ${field({ label: 'Entry fee', name: 'entry_fee', value: v.entry_fee, required: false, hint: 'For information only. Knockabout doesn’t take payments.', attrs: raw('maxlength="60"') })}
  <div class="field"><label for="description">Rules and details <span class="soft">(optional)</span></label><textarea id="description" name="description" rows="6" maxlength="4000">${v.description}</textarea></div>
  <button>${t ? 'Save changes' : 'Start tournament'}</button>
</form></div>`;
};

const side = (m, which) => {
  const id = m[`${which}_id`];
  const won = m.winner_id && m.winner_id === id;
  return html`<span class="side ${won ? 'won' : ''}"><span>${m[which] ?? html`<span class="soft">To be decided</span>`}${won && html`<span class="sr"> (winner)</span>`}</span><b>${m[`${which}_score`]}</b></span>`;
};
const placeTime = (m) => [m.time && clock(`2000-01-01T${m.time}`), m.court].filter(Boolean).join(', ');
const tieBreak = (m) => m.home_score !== null && m.home_score === m.away_score && m.winner_id
  && html`<span class="when">${m.winner_id === m.home_id ? m.home : m.away} won the tie-break</span>`;

const bracket = (matches) => {
  const rounds = Math.max(...matches.map((m) => m.round));
  return html`<div class="bracket-scroll" tabindex="0" role="region" aria-label="Bracket"><div class="bracket">${Array.from({ length: rounds }, (_, i) => html`
  <section class="round"><h3>${roundName(i + 1, rounds)}</h3><div class="round-matches">${matches.filter((m) => m.round === i + 1).map((m) => (m.is_bye
    ? html`<div class="cell bye"></div>`
    : html`<div class="cell"><div class="match">${side(m, 'home')}${side(m, 'away')}${placeTime(m) && html`<span class="when">${placeTime(m)}</span>`}${tieBreak(m)}</div></div>`))}</div></section>`)}</div></div>`;
};

const table = (teams, matches) => html`<div class="table-scroll"><table class="league"><caption>${POINTS.win} points for a win, ${POINTS.draw} for a draw. Teams level on points are split by score difference, then by score for.</caption>
<thead><tr><th scope="col"><span class="sr">Position</span></th><th scope="col">Team</th><th scope="col"><abbr title="Played">P</abbr></th><th scope="col"><abbr title="Won">W</abbr></th><th scope="col"><abbr title="Drawn">D</abbr></th><th scope="col"><abbr title="Lost">L</abbr></th><th scope="col">For</th><th scope="col">Against</th><th scope="col">Points</th></tr></thead>
<tbody>${standings(teams, matches).map((r) => html`<tr><td>${r.position}</td><th scope="row">${r.name}</th><td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${r.scored}</td><td>${r.conceded}</td><td><strong>${r.points}</strong></td></tr>`)}</tbody></table></div>`;

const byRound = (matches) => {
  const rounds = new Map();
  for (const m of matches) rounds.set(m.round, [...(rounds.get(m.round) ?? []), m]);
  return [...rounds];
};

// The part of the page that refreshes itself while matches are being played.
export const live = ({ t, teams, matches }) => {
  let winners = [];
  if (t.status === 'finished') {
    winners = t.format === 'league' ? standings(teams, matches).filter((r) => r.position === 1).map((r) => r.name)
      : [teams.find((m) => m.id === matches.at(-1).winner_id).name];
  }
  return html`${winners.length > 0 && html`<p class="champion"><span>${winners.length > 1 ? 'Joint winners' : 'Winner'}</span> ${winners.join(', ')}</p>`}
${t.format === 'knockout' ? bracket(matches) : html`${table(teams, matches)}
<h3>Matches</h3><div class="league-rounds">${byRound(matches).map(([round, list]) => html`<section><h4>Round ${round}</h4>${list.map((m) => html`<div class="match">${side(m, 'home')}${side(m, 'away')}${placeTime(m) && html`<span class="when">${placeTime(m)}</span>`}</div>`)}</section>`)}</div>`}`;
};

export const show = ({ t, teams, matches, user, own, error, teamName }) => {
  const organiser = user?.id === t.organiser_id;
  const full = t.team_count >= t.max_teams;
  const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.lat !== null ? `${t.lat},${t.lng}` : `${t.venue}, ${t.city}`)}`;
  return html`
<header class="banner">${court(t.sport)}<div><h1>${t.name}</h1>
  <p>${sportName(t.sport)}, ${FORMATS[t.format].name.toLowerCase()}. ${longDate(t.starts_at)}, ${clock(t.starts_at)}.</p>
  ${organiser && html`<p class="actions"><a class="button" href="/tournaments/${t.id}/manage">Manage</a> <a class="button outline" href="/tournaments/${t.id}/checkin">Check-in desk</a></p>`}</div></header>
${t.status === 'cancelled' && html`<p class="problem">The organiser has cancelled this tournament.</p>`}
${problem(error)}
${matches.length > 0 && html`<section><h2>${t.status === 'finished' ? 'Results' : 'Scores'}</h2>
  ${t.status === 'running' && html`<p class="soft">Scores appear here as the organiser enters them.</p>`}
  <div ${t.status === 'running' ? html`data-live="/tournaments/${t.id}/live"` : ''}>${live({ t, teams, matches })}</div></section>`}
<div class="split details">
  <div>
  ${t.description && html`<section><h2>Rules and details</h2><p class="prose">${t.description}</p></section>`}
  <section><h2>Teams</h2>${teams.length ? html`<ul class="plain rows">${teams.map((m) => html`<li><span class="grow">${m.name}</span><span class="soft">${count(m.player_count, 'player')}</span></li>`)}</ul>` : html`<p>No teams yet.${t.status === 'open' && ' Yours could be the first.'}</p>`}</section>
  </div>
  <aside>
    ${own ? html`<section class="enter"><h2>You're in</h2><p>You are playing for ${own.team}.</p><p class="actions"><a class="button" href="/t/${own.ticket_code}">Show ticket</a> <a class="button quiet" href="/teams/${own.team_id}">See team</a></p></section>`
    : t.status === 'open' && html`<section class="enter"><h2>Enter a team</h2>${full ? html`<p>Every place is taken.</p>`
      : !user ? html`<p>${places(t)}. Log in to enter a team, then invite your players.</p><p><a class="button" href="/login?next=/tournaments/${t.id}">Log in to enter</a></p>`
        : html`<p>${places(t)}. You'll be the captain, and you can invite your players next.</p><form method="post" action="/tournaments/${t.id}/teams" class="stack">${field({ label: 'Team name', name: 'team', value: teamName, attrs: raw('maxlength="50"') })}<button>Enter team</button></form>`}
      <p class="soft">Joining a team that's already in? Ask its captain for the invite link.</p></section>`}
    <section><h2>Where and when</h2><dl><dt>Date</dt><dd>${longDate(t.starts_at)}</dd><dt>Start</dt><dd>${clock(t.starts_at)}</dd>
      <dt>Venue</dt><dd>${t.venue}, ${t.city}<br><a href="${mapLink}" rel="noopener" target="_blank">Get directions</a></dd>
      <dt>Team size</dt><dd>Up to ${count(t.team_size, 'player')}</dd>${t.entry_fee && html`<dt>Entry fee</dt><dd>${t.entry_fee}</dd>`}<dt>Organiser</dt><dd>${t.organiser_name}</dd></dl>
      ${t.lat !== null && html`<div class="map small" data-map data-pins="${JSON.stringify([{ lat: t.lat, lng: t.lng, name: t.venue }])}" role="region" aria-label="Map of the venue"></div>`}</section>
  </aside>
</div>`;
};

const matchForm = (t, m, error, sent) => {
  const v = sent ?? { home: m.home_score, away: m.away_score, court: m.court, time: m.time, tiebreak: m.home_score !== null && m.home_score === m.away_score ? (m.winner_id === m.home_id ? 'home' : 'away') : '' };
  const ready = m.home_id && m.away_id;
  const id = `m${m.id}`;
  const home = m.home ?? 'To be decided';
  const away = m.away ?? 'To be decided';
  return html`<form class="score" method="post" action="/tournaments/${t.id}/matches/${m.id}" id="${id}">${problem(error)}
  <div class="score-sides">
    <label for="${id}h">${home}</label><input id="${id}h" name="home" inputmode="numeric" pattern="[0-9]{1,4}" maxlength="4" value="${v.home}" ${ready ? '' : 'disabled'}>
    <label for="${id}a">${away}</label><input id="${id}a" name="away" inputmode="numeric" pattern="[0-9]{1,4}" maxlength="4" value="${v.away}" ${ready ? '' : 'disabled'}>
  </div>
  <div class="score-more">
    <label>Time <input type="time" name="time" value="${v.time}"></label>
    <label>Court or pitch <input name="court" maxlength="30" value="${v.court}"></label>
    ${t.format === 'knockout' && ready && html`<label data-tiebreak>If level, who won? <select name="tiebreak"><option value="">Choose</option><option value="home" ${v.tiebreak === 'home' ? 'selected' : ''}>${home}</option><option value="away" ${v.tiebreak === 'away' ? 'selected' : ''}>${away}</option></select></label>`}
    <button class="small">Save<span class="sr"> ${home} against ${away}</span></button>
  </div></form>`;
};

export const manage = ({ t, teams, matches, error, added = {}, badMatch }) => {
  const rounds = matches.length ? Math.max(...matches.map((m) => m.round)) : 0;
  const base = `/tournaments/${t.id}`;
  const active = ['open', 'running'].includes(t.status);
  return html`
<p class="back"><a href="${base}">${t.name}</a></p><h1>Manage</h1>${problem(error)}
<p class="actions"><a class="button quiet" href="${base}/checkin">Check-in desk</a> ${t.status !== 'cancelled' && html`<a class="button quiet" href="${base}/edit">Edit details</a>`}</p>
${t.status === 'open' && html`<div class="split"><section><h2>Teams: ${t.team_count} of ${t.max_teams}</h2>
  ${teams.length ? html`<ul class="plain rows">${teams.map((m) => html`<li><span class="grow"><a href="/teams/${m.id}">${m.name}</a></span><span class="soft">${count(m.player_count, 'player')}</span></li>`)}</ul>` : html`<p>No teams have signed up yet. Share the tournament page, or add teams yourself.</p>`}
  <details ${added.team ? 'open' : ''}><summary>Add a team yourself</summary><form method="post" action="${base}/teams/add" class="stack">
    ${field({ label: 'Team name', name: 'team', value: added.team, attrs: raw('maxlength="50"') })}
    <div class="field"><label for="players">Players <span class="soft">(optional)</span></label><p class="hint" id="players-hint">One name per line. Each gets a ticket you can check in from the desk.</p><textarea id="players" name="players" rows="5" aria-describedby="players-hint">${added.players}</textarea></div>
    <button>Add team</button></form></details></section>
  <section class="enter"><h2>Make the draw</h2>
  ${t.team_count < 2 ? html`<p>You can make the draw once two teams are in.</p>` : html`<p>This closes sign-ups and sets the matches for ${t.team_count} teams. You can undo it until the first score goes in.</p>
    <form method="post" action="${base}/draw" class="stack"><fieldset><legend>Order</legend>
      <label class="choice"><input type="radio" name="order" value="random" checked><span><strong>Random</strong> Teams are drawn by chance.</span></label>
      <label class="choice"><input type="radio" name="order" value="signup"><span><strong>Sign-up order</strong> The first team in is the top seed.</span></label></fieldset>
      <button>Make the draw</button></form>`}</section></div>`}
${matches.length > 0 && t.status !== 'cancelled' && html`<section><h2>Scores</h2><p>Count ${(SPORTS[t.sport] ?? SPORTS.other).score}. To clear a result, empty both boxes and save.</p>
  ${byRound(matches.filter((m) => !m.is_bye)).map(([round, list]) => html`<section><h3>${t.format === 'knockout' ? roundName(round, rounds) : `Round ${round}`}</h3><div class="scores">${list.map((m) => matchForm(t, m, badMatch?.id === m.id && badMatch.error, badMatch?.id === m.id ? badMatch.sent : null))}</div></section>`)}</section>`}
${active && html`<section><h2>Change of plan</h2>
  ${t.status === 'running' && !matches.some((m) => m.home_score !== null) && confirm({ button: 'Undo the draw', warning: 'This deletes the matches, with any times and courts you set, and opens sign-ups again.', yes: 'Undo the draw', action: `${base}/undo-draw` })}
  ${confirm({ button: 'Cancel tournament', warning: "Players will see that it's cancelled. Knockabout doesn't send emails, so tell them yourself too. This can't be undone.", yes: 'Cancel tournament', action: `${base}/cancel` })}</section>`}`;
};

export const checkin = ({ t, players, error, done }) => {
  const teams = new Map();
  for (const p of players) teams.set(p.team, [...(teams.get(p.team) ?? []), p]);
  const here = players.filter((p) => p.checked_in_at).length;
  return html`<p class="back"><a href="/tournaments/${t.id}">${t.name}</a></p><h1>Check-in desk</h1>
<p class="tally"><b data-here-count>${here}</b> of ${players.length} players here</p>
<p data-scan-result aria-live="assertive" class="${error ? 'problem' : done ? 'notice' : ''}">${error ?? done}</p>
<div class="split"><section><h2>Scan a ticket</h2>
  <div data-scanner="/tournaments/${t.id}/checkin" hidden><video muted playsinline hidden></video><button type="button">Turn on camera</button></div>
  <form method="post" action="/tournaments/${t.id}/checkin" class="inline"><div class="field"><label for="code">Or type the ticket code</label><input id="code" name="code" required autocomplete="off" autocapitalize="characters" maxlength="200"></div><button>Check in</button></form></section>
<section><h2>Players</h2>${players.length ? [...teams].map(([team, list]) => html`<h3>${team}</h3><ul class="plain rows">${list.map((p) => html`<li data-player="${p.id}" class="${p.checked_in_at ? 'here' : ''}"><span class="grow">${p.name}</span>
  <form method="post" action="/tournaments/${t.id}/checkin"><input type="hidden" name="code" value="${p.ticket_code}">${p.checked_in_at ? html`<input type="hidden" name="undo" value="1"><button class="quiet small">Here. Undo<span class="sr"> ${p.name}</span></button>` : html`<button class="small">Check in<span class="sr"> ${p.name}</span></button>`}</form></li>`)}</ul>`) : html`<p>No players yet. They appear here as teams sign up.</p>`}</section></div>`;
};
