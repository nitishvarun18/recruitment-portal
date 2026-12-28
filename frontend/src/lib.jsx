import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export const FIELDS = ['application_id', 'role', 'status', 'submitted_date', 'reviewer_role'];
export const STATUSES = ['pending', 'open', 'closed'];
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Calls the API. Errors carry the server's own message, code and row details. */
export async function api(path, { method = 'GET', body, csv } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: csv !== undefined ? { 'Content-Type': 'text/csv' } : body ? { 'Content-Type': 'application/json' } : {},
      body: csv !== undefined ? csv : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('The server did not respond. Check that it is running, then try again.'), { status: 0, code: 'OFFLINE' });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error?.message ?? 'The server sent an unexpected reply.'), { status: res.status, ...data?.error });
  return data;
}

/** Loads a GET endpoint and exposes reload. Keeps old data on screen while reloading. */
export function useLoad(path) {
  const [state, set] = useState({ data: null, error: null });
  const reload = useCallback(async () => {
    try { set({ data: await api(path), error: null }); }
    catch (error) { set((s) => ({ ...s, error })); }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

const Route = createContext(null);
export function Router({ children }) {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => setPath(location.pathname);
    addEventListener('popstate', f);
    return () => removeEventListener('popstate', f);
  }, []);
  const go = useCallback((to) => {
    history.pushState(null, '', to);
    setPath(location.pathname);
    scrollTo(0, 0);
  }, []);
  return <Route.Provider value={{ path, go }}>{children}</Route.Provider>;
}
export const useRoute = () => useContext(Route);
export function Link({ to, onClick, ...p }) {
  const { go } = useRoute();
  return <a href={to} {...p} onClick={(e) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); go(to);
  }} />;
}

export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <path d="M5 4v20" className="k-stem" /><path d="M11 14 22 5" className="k-up" /><path d="m11 14 11 9" className="k-down" />
      </svg>
      Kandela
    </span>
  );
}
export const Status = ({ value }) => <span className={`status s-${value}`}><i aria-hidden="true" />{cap(value)}</span>;
export function Notice({ tone = 'bad', children, ...p }) {
  return <div className={`notice ${tone}`} role={tone === 'bad' ? 'alert' : 'status'} {...p}>{children}</div>;
}

/** One stacked bar split by status, with a hover label on each part. */
export function StatusBar({ counts, label, onPick, tall }) {
  const total = STATUSES.reduce((n, s) => n + counts[s], 0);
  return (
    <div className={`sbar${tall ? ' tall' : ''}`} role={onPick ? 'group' : 'img'} aria-label={`${label}: ${STATUSES.map((s) => `${counts[s]} ${s}`).join(', ')}`}>
      {STATUSES.filter((s) => counts[s]).map((s) => {
        const tip = `${cap(s)}: ${counts[s]} of ${total} (${Math.round((counts[s] / total) * 100)}%)`;
        const props = { className: `seg b-${s}`, style: { flexGrow: counts[s] }, 'data-tip': tip };
        return onPick
          ? <button key={s} {...props} aria-label={`${label}, ${tip}. Show these applications.`} onClick={() => onPick(s)} />
          : <span key={s} {...props} />;
      })}
    </div>
  );
}
export const Legend = () => <div className="legend">{STATUSES.map((s) => <Status key={s} value={s} />)}</div>;

const CAPS = [
  ['read', 'View applications'], ['export', 'Export the CSV'], ['update_status', 'Change status'],
  ['read_activity', 'View activity and data checks'], ['import', 'Import records'], ['reset', 'Reset the working copy'],
];
export function Matrix({ permissions, current }) {
  const roles = Object.keys(permissions);
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label="Permission matrix">
      <table className="matrix">
        <thead><tr><th scope="col">Action</th>{roles.map((r) => <th key={r} scope="col" className={r === current ? 'me' : ''}>{cap(r)}</th>)}</tr></thead>
        <tbody>{CAPS.map(([key, label]) => (
          <tr key={key}><th scope="row">{label}</th>{roles.map((r) => {
            const yes = permissions[r].can.includes(key);
            const partial = yes && key === 'read' && permissions[r].scope !== 'all';
            return <td key={r} className={`${yes ? 'yes' : 'no'}${r === current ? ' me' : ''}`}>{partial ? `Role “${r}” only` : yes ? 'Yes' : 'No'}</td>;
          })}</tr>))}</tbody>
      </table>
    </div>
  );
}
