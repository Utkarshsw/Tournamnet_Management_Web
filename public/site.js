// Small helpers. Every page works without them, apart from copying and live scores.
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const input = document.getElementById(button.dataset.copy);
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      button.textContent = 'Link copied';
    } catch {
      button.textContent = 'Press Ctrl+C to copy';
    }
  });
}

// Suggest a team size that fits the sport, until the person sets their own.
const sport = document.querySelector('[data-sport-select]');
const size = document.getElementById('team_size');
if (sport && size && location.pathname.endsWith('/new')) {
  let touched = false;
  size.addEventListener('input', () => { touched = true; });
  sport.addEventListener('change', () => {
    const side = Number(sport.selectedOptions[0].dataset.side);
    if (!touched) size.value = side > 2 ? side + 2 : side;
  });
}

// The tie-break question only matters when the score is level.
for (const label of document.querySelectorAll('[data-tiebreak]')) {
  const { home, away } = label.closest('form').elements;
  const update = () => { label.hidden = home.value.trim() === '' || Number(home.value) !== Number(away.value) || away.value.trim() === ''; };
  home.addEventListener('input', update);
  away.addEventListener('input', update);
  update();
}

// Point at a sport on the home page and its lines stand out on the floor.
const hall = document.querySelector('.hero .hall');
if (hall) {
  for (const link of document.querySelectorAll('[data-highlight]')) {
    const show = () => {
      hall.classList.add('picking');
      for (const g of hall.querySelectorAll('g')) g.classList.toggle('picked', g.dataset.sport === link.dataset.highlight);
    };
    const reset = () => hall.classList.remove('picking');
    link.addEventListener('pointerenter', show);
    link.addEventListener('focus', show);
    link.addEventListener('pointerleave', reset);
    link.addEventListener('blur', reset);
  }
}

// Live scores: ask for the scores again every 8 seconds while the page is in view.
const live = document.querySelector('[data-live]');
if (live) {
  let last;
  const timer = setInterval(async () => {
    if (document.hidden) return;
    try {
      const res = await fetch(live.dataset.live);
      if (!res.ok) return;
      const next = await res.text();
      if (last !== undefined && next !== last) {
        const left = live.querySelector('.bracket-scroll')?.scrollLeft;
        live.innerHTML = next;
        if (left) live.querySelector('.bracket-scroll').scrollLeft = left;
      }
      last = next;
      if (res.headers.get('X-Status') !== 'running') clearInterval(timer);
    } catch { /* Offline. The next try may work. */ }
  }, 8000);
}

const near = document.querySelector('[data-near]');
if (near && navigator.geolocation) {
  const problem = document.querySelector('[data-near-problem]');
  near.hidden = false;
  near.addEventListener('click', () => navigator.geolocation.getCurrentPosition(({ coords }) => {
    const url = new URL(location.href);
    // Two decimals is about a kilometre: enough to sort by, without giving an exact address.
    url.searchParams.set('near', `${coords.latitude.toFixed(2)},${coords.longitude.toFixed(2)}`);
    url.searchParams.delete('page');
    location.href = url;
  }, () => {
    problem.textContent = "Your browser didn't share your location. Allow it in the browser's site settings, or search by city.";
    problem.hidden = false;
  }));
}
