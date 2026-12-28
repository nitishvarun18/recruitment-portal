import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readApplications, toCsv } from './csv.js';
import { isPlaceholderDate } from './rules.js';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const MAX_ACTIVITY = 500;

/** Reads the original once, then only ever writes to the working directory. */
export function createStore({ originalDir, workingDir }) {
  const originalPath = path.join(originalDir, 'practice-data.csv');
  const workingPath = path.join(workingDir, 'working-copy.csv');
  const activityPath = path.join(workingDir, 'activity.json');
  mkdirSync(workingDir, { recursive: true });

  const load = (file) => {
    const { records, errors } = readApplications(readFileSync(file, 'utf8'));
    if (errors.length)
      throw new Error(`${file} did not pass validation:\n` + errors.map((e) => `  line ${e.line ?? '-'}: ${e.message}`).join('\n'));
    return records;
  };
  // Write to a temporary file, then rename, so a crash cannot leave half a file.
  const write = (file, text) => { writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file); };

  const originalHash = sha256(readFileSync(originalPath));
  const original = load(originalPath);
  if (!existsSync(workingPath)) write(workingPath, toCsv(original));
  let records = load(workingPath);
  let activity = existsSync(activityPath) ? JSON.parse(readFileSync(activityPath, 'utf8')) : [];

  const saveRecords = (next) => { write(workingPath, toCsv(next)); records = next; };

  return {
    all: () => records,
    find: (id) => records.find((r) => r.application_id === id),
    ids: () => new Set(records.map((r) => r.application_id)),
    csv: () => toCsv(records),
    setStatus(id, status) {
      saveRecords(records.map((r) => (r.application_id === id ? { ...r, status } : r)));
      return this.find(id);
    },
    append(more) { saveRecords([...records, ...more]); },
    reset() { saveRecords(original.map((r) => ({ ...r }))); },
    log(entry) {
      const item = { id: (activity[0]?.id ?? 0) + 1, at: new Date().toISOString(), ...entry };
      activity = [item, ...activity].slice(0, MAX_ACTIVITY);
      write(activityPath, JSON.stringify(activity, null, 1));
    },
    activity: () => activity,
    integrity() {
      const now = sha256(readFileSync(originalPath));
      const before = new Map(original.map((r) => [r.application_id, r]));
      const changed = records.filter((r) => before.has(r.application_id) && before.get(r.application_id).status !== r.status);
      return {
        original_sha256: now,
        original_unchanged: now === originalHash,
        original_records: original.length,
        working_records: records.length,
        unique_ids: new Set(records.map((r) => r.application_id)).size,
        status_changed: changed.length,
        imported: records.filter((r) => !before.has(r.application_id)).length,
        placeholder_dates: records.filter((r) => isPlaceholderDate(r.submitted_date)).length,
      };
    },
  };
}
