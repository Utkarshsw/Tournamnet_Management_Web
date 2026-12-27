import { html } from '../html.js';

export const page = ({ title, user, body, message, scripts = [], map = false, wide = false }) => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title ? `${title} | Knockabout` : 'Knockabout: local tournaments, from sign-up to final'}</title>
<meta name="description" content="Find a local tournament, enter a team, or run your own with draws, live scores and QR check-in.">
<meta name="theme-color" content="#0b4a45">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
${map && html`<link rel="stylesheet" href="/vendor/leaflet/leaflet.css">`}
<link rel="stylesheet" href="/style.css">
<script src="/site.js" defer></script>
${map && html`<script src="/vendor/leaflet/leaflet.js" defer></script><script src="/map.js" defer></script>`}
${scripts.map((src) => html`<script src="${src}" defer></script>`)}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-head">
  <a class="logo" href="/"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="M2 5h10v8h8M2 23h10v-10M20 13h6"/></svg>Knockabout</a>
  <nav aria-label="Main">
    <a href="/tournaments">Find a tournament</a>
    <a href="/tournaments/new">Start a tournament</a>
    ${user ? html`<a href="/me">My games</a><a href="/account">Account</a>` : html`<a href="/login">Log in</a>`}
  </nav>
</header>
<main id="main" class="${wide ? 'wide' : ''}">
${message && html`<p class="notice" role="status">${message}</p>`}
${body}
</main>
<footer class="site-foot"><p>Knockabout helps people run local tournaments.</p></footer>
</body>
</html>`;

export const problem = (error) => error && html`<p class="problem" role="alert">${error}</p>`;

export const field = ({ label, name, value = '', type = 'text', hint, attrs = '', required = true }) => html`
<div class="field">
  <label for="${name}">${label}${!required && html` <span class="soft">(optional)</span>`}</label>
  ${hint && html`<p class="hint" id="${name}-hint">${hint}</p>`}
  <input id="${name}" name="${name}" type="${type}" value="${value}" ${required ? 'required' : ''} ${attrs} ${hint ? html`aria-describedby="${name}-hint"` : ''}>
</div>`;

// A button that opens to show what will happen and asks again.
export const confirm = ({ button, warning, action, yes }) => html`
<details class="confirm"><summary>${button}</summary>
  <form method="post" action="${action}"><p>${warning}</p><button class="danger">${yes}</button></form>
</details>`;

// Dates are stored as the venue's own clock time, so they are formatted without any conversion.
const format = (options) => (stamp) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${stamp}Z`));
export const day = format({ day: 'numeric' });
export const month = format({ month: 'short' });
export const longDate = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const clock = format({ hour: 'numeric', minute: '2-digit', hour12: true });
export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
