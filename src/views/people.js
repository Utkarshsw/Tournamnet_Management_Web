import { html, raw } from '../html.js';
import { chip } from './courts.js';
import { clock, confirm, count, field, longDate, problem } from './layout.js';

const next = (to) => to && html`<input type="hidden" name="next" value="${to}">`;
const withNext = (path, to) => (to ? `${path}?next=${encodeURIComponent(to)}` : path);

export const signup = ({ values = {}, error, to }) => html`
<div class="narrow"><h1>Create an account</h1>${problem(error)}
<form method="post" action="/signup" class="stack">${next(to)}
  ${field({ label: 'Your name', name: 'name', value: values.name, hint: 'Your team and the organiser will see this.', attrs: raw('autocomplete="name" maxlength="60"') })}
  ${field({ label: 'Email', name: 'email', type: 'email', value: values.email, attrs: raw('autocomplete="email" maxlength="200"') })}
  ${field({ label: 'Password', name: 'password', type: 'password', hint: 'At least 10 characters.', attrs: raw('autocomplete="new-password" minlength="10" maxlength="200"') })}
  <button>Create account</button>
</form><p>Already have one? <a href="${withNext('/login', to)}">Log in</a></p></div>`;

export const login = ({ values = {}, error, to }) => html`
<div class="narrow"><h1>Log in</h1>${problem(error)}
<form method="post" action="/login" class="stack">${next(to)}
  ${field({ label: 'Email', name: 'email', type: 'email', value: values.email, attrs: raw('autocomplete="email"') })}
  ${field({ label: 'Password', name: 'password', type: 'password', attrs: raw('autocomplete="current-password"') })}
  <button>Log in</button>
</form><p>New here? <a href="${withNext('/signup', to)}">Create an account</a></p></div>`;

export const account = ({ user, error }) => html`
<div class="narrow"><h1>Account</h1>${problem(error)}
<p>You are logged in as ${user.email}.</p>
<form method="post" action="/account/password" class="stack"><h2>Change password</h2>
  ${field({ label: 'Current password', name: 'current', type: 'password', attrs: raw('autocomplete="current-password"') })}
  ${field({ label: 'New password', name: 'password', type: 'password', hint: 'At least 10 characters. Your other devices will be logged out.', attrs: raw('autocomplete="new-password" minlength="10" maxlength="200"') })}
  <button>Change password</button>
</form>
<form method="post" action="/logout"><button class="quiet">Log out</button></form></div>`;

const state = { open: 'Taking sign-ups', running: 'In play', finished: 'Finished', cancelled: 'Cancelled' };

export const me = ({ playing, organising }) => html`
<h1>My games</h1>
<section><h2>Playing</h2>
${playing.length ? html`<ul class="plain rows">${playing.map((p) => html`<li>
  <div class="grow"><h3><a href="/tournaments/${p.id}">${p.name}</a></h3>
  <p>${chip(p.sport)} ${longDate(p.starts_at)}, ${clock(p.starts_at)}. ${p.venue}, ${p.city}.</p>
  <p><a href="/teams/${p.team_id}">${p.team}</a>. ${state[p.status]}.</p></div>
  ${['open', 'running'].includes(p.status) && html`<a class="button" href="/t/${p.ticket_code}">Show ticket</a>`}</li>`)}</ul>`
    : html`<p>You haven't entered anything yet. <a href="/tournaments">Find a tournament</a> and enter a team, or open the invite link your captain sent you.</p>`}
</section>
<section><h2>Organising</h2>
${organising.length ? html`<ul class="plain rows">${organising.map((t) => html`<li>
  <div class="grow"><h3><a href="/tournaments/${t.id}">${t.name}</a></h3>
  <p>${chip(t.sport)} ${longDate(t.starts_at)}. ${state[t.status]}, ${t.team_count} of ${t.max_teams} teams.</p></div>
  <a class="button quiet" href="/tournaments/${t.id}/manage">Manage</a></li>`)}</ul>`
    : html`<p>You aren't running any tournaments. <a href="/tournaments/new">Start a tournament</a></p>`}
</section>`;

export const team = ({ team: m, t, user, link }) => {
  const captain = m.captain_id === user.id;
  const boss = captain || t.organiser_id === user.id;
  const open = t.status === 'open';
  const own = m.players.find((p) => p.user_id === user.id);
  return html`
<p class="back"><a href="/tournaments/${t.id}">${t.name}</a></p>
<h1>${m.name}</h1>
<p>${longDate(t.starts_at)}, ${clock(t.starts_at)}. ${t.venue}, ${t.city}.</p>
${own && html`<p><a class="button" href="/t/${own.ticket_code}">Show my ticket</a></p>`}
<section><h2>${count(m.players.length, 'player')} of ${t.team_size}</h2>
<ul class="plain rows">${m.players.map((p) => html`<li><span class="grow">${p.name}${p.user_id && p.user_id === m.captain_id && html` <span class="soft">Captain</span>`}</span>
  ${open && !(p.user_id && p.user_id === m.captain_id) && (boss || p.user_id === user.id) && html`<form method="post" action="/teams/${m.id}/players/${p.id}/remove"><button class="quiet small">${p.user_id === user.id ? 'Leave team' : html`Remove<span class="sr"> ${p.name}</span>`}</button></form>`}</li>`)}</ul>
</section>
${open && m.players.length < t.team_size && html`<section class="invite"><h2>Invite players</h2>
  <p>Send this link to your players. They join by opening it and logging in.</p>
  <div class="copy"><label class="sr" for="link">Invite link</label><input id="link" readonly value="${link}"><button type="button" data-copy="link">Copy link</button></div></section>`}
${!open && t.status !== 'cancelled' && html`<p>Sign-ups are closed, so this team is final.</p>`}
${open && boss && confirm({ button: 'Withdraw team', warning: `This removes ${m.name} and every player's ticket. It can't be undone.`, yes: 'Withdraw team', action: `/teams/${m.id}/withdraw` })}`;
};

export const join = ({ team: m, t, user }) => html`
<div class="narrow"><h1>Join ${m.name}</h1>
<p>${t.name}, ${longDate(t.starts_at)} at ${t.venue}, ${t.city}.</p>
<p>${m.player_count} of ${t.team_size} places taken.</p>
${t.status !== 'open' ? html`<p class="problem">Sign-ups for this tournament are closed.</p>`
    : m.player_count >= t.team_size ? html`<p class="problem">This team is full. Ask the captain to make room.</p>`
      : user ? html`<form method="post" action="/join/${m.join_code}"><button>Join team</button></form>`
        : html`<p class="actions"><a class="button" href="/signup?next=/join/${m.join_code}">Create an account to join</a> <a class="button quiet" href="/login?next=/join/${m.join_code}">Log in</a></p>`}</div>`;

export const ticket = ({ p, qr, owner }) => html`
<article class="ticket">
  <header><p>${chip(p.sport)} ${p.tournament}</p><h1>${p.name}</h1><p>${p.team}</p></header>
  <div class="qr">${raw(qr)}<p>Code <strong>${p.ticket_code.match(/.{4}/g).join(' ')}</strong></p></div>
  <footer><p>${longDate(p.starts_at)}, ${clock(p.starts_at)}</p><p>${p.venue}, ${p.city}</p>
  ${p.status === 'cancelled' ? html`<p class="problem">This tournament is cancelled.</p>`
    : p.checked_in_at ? html`<p><strong>Checked in</strong></p>` : owner && html`<p>Show this at the desk when you arrive.</p>`}</footer>
</article>
${!owner && p.status !== 'cancelled' && html`<div class="narrow">${p.checked_in_at ? html`<p class="notice">${p.name} is already checked in.</p>`
    : html`<form method="post" action="/tournaments/${p.tournament_id}/checkin"><input type="hidden" name="code" value="${p.ticket_code}"><button>Check in ${p.name}</button></form>`}
  <p><a href="/tournaments/${p.tournament_id}/checkin">Go to the check-in desk</a></p></div>`}`;
