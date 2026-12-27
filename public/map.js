/* global L */
const pin = L.divIcon({ className: 'pin', html: '<svg viewBox="0 0 24 32"><path d="M12 31C12 31 23 19 23 12A11 11 0 0 0 1 12C1 19 12 31 12 31Z"/><circle cx="12" cy="12" r="4"/></svg>', iconSize: [30, 40], iconAnchor: [15, 39], popupAnchor: [0, -36] });

const makeMap = (element) => {
  const map = L.map(element, { scrollWheelZoom: false });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  return map;
};

for (const element of document.querySelectorAll('[data-map]')) {
  const pins = JSON.parse(element.dataset.pins);
  const map = makeMap(element);
  for (const p of pins) {
    const label = document.createElement(p.url ? 'a' : 'span');
    if (p.url) label.href = p.url;
    label.textContent = p.name;
    L.marker([p.lat, p.lng], { icon: pin, title: p.name, alt: p.name }).addTo(map).bindPopup(label);
  }
  map.fitBounds(pins.map((p) => [p.lat, p.lng]), { maxZoom: 14, padding: [40, 40] });
}

const picker = document.querySelector('[data-picker]');
if (picker) {
  picker.hidden = false;
  const lat = document.querySelector('[name=lat]');
  const lng = document.querySelector('[name=lng]');
  const map = makeMap(picker.querySelector('[data-pick]'));
  let marker;
  const place = (at) => {
    marker?.remove();
    marker = L.marker(at, { icon: pin, alt: 'Venue' }).addTo(map);
    lat.value = at.lat.toFixed(6);
    lng.value = at.lng.toFixed(6);
  };
  if (lat.value && lng.value) {
    const at = L.latLng(lat.value, lng.value);
    map.setView(at, 15);
    place(at);
  } else map.setView([20, 10], 2);
  map.on('click', (e) => place(e.latlng.wrap()));
  picker.querySelector('[data-unpin]').addEventListener('click', () => { marker?.remove(); lat.value = ''; lng.value = ''; });
  const here = picker.querySelector('[data-here]');
  here.addEventListener('click', () => { here.textContent = 'Finding you'; map.locate({ setView: true, maxZoom: 16 }); });
  map.on('locationfound', (e) => { here.textContent = 'Use my location'; place(e.latlng); });
  map.on('locationerror', () => { here.textContent = "Couldn't find you. Click the map instead."; });
}
