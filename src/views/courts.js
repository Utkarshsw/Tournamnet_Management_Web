// Court markings drawn from above, to scale, one unit per centimetre-ish (30 units to a metre).
import { html, raw } from '../html.js';
import { SPORTS } from '../sports.js';

const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;
const line = (x1, y1, x2, y2) => `M${x1} ${y1}L${x2} ${y2}`;
const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

// Badminton, 13.4 m by 6.1 m, standing upright at x, y.
const badminton = (x, y) => [box(x, y, 183, 402), line(x + 14, y, x + 14, y + 402), line(x + 169, y, x + 169, y + 402),
  line(x, y + 23, x + 183, y + 23), line(x, y + 379, x + 183, y + 379), line(x, y + 142, x + 183, y + 142),
  line(x, y + 260, x + 183, y + 260), line(x + 91, y, x + 91, y + 142), line(x + 91, y + 260, x + 91, y + 402)];

const LINES = {
  football: [box(30, 30, 1200, 600), line(630, 30, 630, 630), circle(630, 330, 90),
    'M30 105a180 180 0 0 1 180 180v90a180 180 0 0 1 -180 180', 'M1230 105a180 180 0 0 0 -180 180v90a180 180 0 0 0 180 180'],
  basketball: [box(210, 105, 840, 450), line(630, 105, 630, 555), circle(630, 330, 54), box(210, 257, 174, 147), box(876, 257, 174, 147),
    'M384 276a54 54 0 0 1 0 108', 'M876 276a54 54 0 0 0 0 108', 'M210 132h90a202 202 0 0 1 0 396h-90', 'M1050 132h-90a202 202 0 0 0 0 396h90'],
  volleyball: [box(360, 195, 540, 270), line(630, 195, 630, 465), line(540, 195, 540, 465), line(720, 195, 720, 465)],
  badminton: [...badminton(75, 129), ...badminton(1002, 129)],
  tennis: [box(274, 166, 713, 329), line(274, 207, 987, 207), line(274, 454, 987, 454), line(438, 207, 438, 454), line(822, 207, 822, 454), line(438, 330, 822, 330), line(630, 166, 630, 495)],
  kabaddi: [box(435, 180, 390, 300), line(435, 210, 825, 210), line(435, 450, 825, 450), line(630, 180, 630, 480), line(518, 210, 518, 450), line(742, 210, 742, 450)],
  cricket: [box(328, 585, 604, 91), line(364, 565, 364, 696), line(896, 565, 896, 696), line(328, 590, 364, 590), line(328, 671, 364, 671), line(932, 590, 896, 590), line(932, 671, 896, 671)],
  other: [box(30, 30, 1200, 600), line(630, 30, 630, 630)],
};

const group = (sport) => html`<g class="lines" data-sport="${sport}">${LINES[sport].map((d) => html`<path pathLength="1" d="${d}"/>`)}</g>`;

export const hallFloor = () => html`<svg class="hall" viewBox="0 0 1260 710" aria-hidden="true">
  <rect class="hall-court" width="1260" height="710"/>${Object.keys(LINES).filter((s) => s !== 'other').map(group)}</svg>`;

// One sport's court on its own, cropped by the page header it sits in.
export const court = (sport) => html`<svg class="hall hall-single" viewBox="0 0 1260 710" aria-hidden="true">${group(SPORTS[sport] ? sport : 'other')}</svg>`;

// A small patch of floor with the sport's line across it. Used wherever a sport is named.
export const chip = (sport) => raw(`<svg class="chip" viewBox="0 0 20 20" aria-hidden="true"><rect width="20" height="20"/><path class="lines" data-sport="${SPORTS[sport] ? sport : 'other'}" d="M0 14H20M7 0V14"/></svg>`);
