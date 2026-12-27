// Tagged template that escapes every value put into it. Values that are already
// markup (made by this same tag) go in as they are.
class Markup {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => entities[c]);

function render(value) {
  if (value === null || value === undefined || value === false || value === true) return '';
  if (Array.isArray(value)) return value.map(render).join('');
  return value instanceof Markup ? value.text : escape(value);
}

export const html = (strings, ...values) =>
  new Markup(strings.reduce((out, part, i) => out + render(values[i - 1]) + part));

export const raw = (text) => new Markup(text);
