// Every business rule lives here: fields, statuses, transitions and permissions.
// The API enforces them; the interface only reads them to decide what to show.

export const FIELDS = ['application_id', 'role', 'status', 'submitted_date', 'reviewer_role'];
export const STATUSES = ['pending', 'open', 'closed'];
export const APPLICATION_ROLES = ['owner', 'agent', 'requester'];
export const REVIEWER_ROLES = ['recruiter', 'viewer'];

// A closed application is final, for every role including owner.
export const TRANSITIONS = {
  pending: ['open', 'closed'],
  open: ['closed'],
  closed: [],
};

// Sign-in roles. "scope" limits which records a role can read:
// 'all', or only records whose `role` field equals the given value.
export const PERMISSIONS = {
  owner: { scope: 'all', can: ['read', 'update_status', 'export', 'read_activity', 'import', 'reset'] },
  recruiter: { scope: 'all', can: ['read', 'update_status', 'export', 'read_activity'] },
  viewer: { scope: 'all', can: ['read', 'export'] },
  requester: { scope: 'requester', can: ['read'] },
  agent: { scope: 'agent', can: ['read'] },
};

export const SIGN_IN_ROLES = Object.keys(PERMISSIONS);
export const can = (role, action) => Boolean(PERMISSIONS[role]?.can.includes(action));
export const inScope = (role, record) => {
  const scope = PERMISSIONS[role]?.scope;
  return scope === 'all' || (scope !== undefined && record.role === scope);
};

const ID = /^APPLICATION-\d{4,}$/;
const PLACEHOLDER_DATE = /^Submitted Date \d+$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

export const isPlaceholderDate = (v) => PLACEHOLDER_DATE.test(v);

function isIsoDate(v) {
  const m = ISO_DATE.exec(v);
  if (!m || Number.isNaN(Date.parse(v))) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** Returns a list of problems with one record. Never changes the record. */
export function recordProblems(r) {
  const out = [];
  const add = (field, message) => out.push({ field, message });
  for (const f of FIELDS) if (r[f].trim() === '') add(f, `${f} is missing. Every record needs a value.`);
  const has = (f) => r[f].trim() !== '';
  const oneOf = (f, list) => {
    if (has(f) && !list.includes(r[f])) add(f, `"${r[f]}" is not a supported ${f}. Use ${list.join(', ')}.`);
  };
  if (has('application_id') && !ID.test(r.application_id))
    add('application_id', `"${r.application_id}" is not a valid ID. Use the form APPLICATION-0001.`);
  oneOf('role', APPLICATION_ROLES);
  oneOf('status', STATUSES);
  oneOf('reviewer_role', REVIEWER_ROLES);
  if (has('submitted_date') && !isPlaceholderDate(r.submitted_date) && !isIsoDate(r.submitted_date))
    add('submitted_date', `"${r.submitted_date}" is not an ISO date or a "Submitted Date N" practice value.`);
  return out;
}
