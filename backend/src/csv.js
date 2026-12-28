import { FIELDS, recordProblems } from './rules.js';

/** Small RFC 4180 parser. Values stay as text exactly as written. */
export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false, started = false;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = []; cell = ''; started = false;
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') { quoted = true; started = true; }
    else if (c === ',') { row.push(cell); cell = ''; started = true; }
    else if (c === '\n') endRow();
    else if (c === '\r' && src[i + 1] === '\n') continue;
    else { cell += c; started = true; }
  }
  if (quoted) throw new Error('A quoted value is never closed.');
  if (started) endRow();
  return rows;
}

const quote = (v) => (/[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

export const toCsv = (records, fields = FIELDS) =>
  [fields.join(','), ...records.map((r) => fields.map((f) => quote(String(r[f] ?? ''))).join(','))].join('\n') + '\n';

/**
 * Reads and checks a CSV. One bad row rejects the whole file, so a
 * half-imported file can never happen.
 */
export function readApplications(text, existingIds = new Set()) {
  const fail = (message, line = null, field = null) => ({ records: [], errors: [{ line, field, message }] });
  if (text.trim() === '') return fail('The file is empty. Add a header row and at least one record.');
  let rows;
  try { rows = parseCsv(text); } catch (e) { return fail(e.message); }
  const [header, ...body] = rows;
  const missing = FIELDS.filter((f) => !header.includes(f));
  if (missing.length) return fail(`The header is missing: ${missing.join(', ')}.`, 1);
  if (header.length !== FIELDS.length) return fail(`The header must contain exactly: ${FIELDS.join(', ')}.`, 1);
  if (!body.length) return fail('The file has a header but no records.');

  const errors = [], records = [], seen = new Map();
  body.forEach((cells, i) => {
    const line = i + 2;
    if (cells.length !== FIELDS.length) {
      errors.push({ line, field: null, message: `Expected ${FIELDS.length} values, found ${cells.length}.` });
      return;
    }
    const r = Object.fromEntries(FIELDS.map((f) => [f, cells[header.indexOf(f)]]));
    for (const p of recordProblems(r)) errors.push({ line, ...p });
    const id = r.application_id;
    if (id.trim()) {
      if (seen.has(id)) errors.push({ line, field: 'application_id', message: `${id} is a duplicate of line ${seen.get(id)}.` });
      else if (existingIds.has(id)) errors.push({ line, field: 'application_id', message: `${id} already exists in the portal.` });
      else seen.set(id, line);
    }
    records.push(r);
  });
  return { records: errors.length ? [] : records, errors };
}
