import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Database, Download, FolderOpen, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, X } from 'lucide-react';
import { FIELDS, Legend, Link, Logo, Matrix, Notice, STATUSES, Status, StatusBar, api, cap, useLoad, useRoute } from './lib.jsx';

const ROLE_TEXT = {
  owner: 'Everything, including imports and resetting the working copy',
  recruiter: 'Review all applications and change their status',
  viewer: 'Read all applications. No changes',
  requester: 'Read only applications whose role is requester',
  agent: 'Read only applications whose role is agent',
};

export function SignIn({ setSession }) {
  const { go } = useRoute();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const choose = async (role) => {
    setBusy(role); setError(null);
    try { setSession(await api('/session', { method: 'POST', body: { role } })); go('/app'); }
    catch (e) { setError(e.message); setBusy(null); }
  };
  return (
    <main className="signin">
      <Link to="/" aria-label="Kandela home"><Logo /></Link>
      <h1>Choose a role</h1>
      <p>This demo has no passwords or personal accounts. Pick a role to see what the server lets it do.</p>
      {error && <Notice>{error}</Notice>}
      <ul>{Object.entries(ROLE_TEXT).map(([r, t]) => (
        <li key={r}><button onClick={() => choose(r)} disabled={busy !== null}><b>{cap(r)}</b><span>{t}</span></button></li>))}</ul>
    </main>
  );
}

const Loading = ({ error, reload }) => error
  ? <Notice>{error.message} <button className="text-btn" onClick={reload}>Try again</button></Notice>
  : <p className="muted" role="status">Loading…</p>;

const when = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function LogList({ entries }) {
  if (!entries.length) return <p className="muted">Nothing yet. Status changes, imports and refused requests will appear here.</p>;
  return <ul className="log">{entries.map((a) => (
    <li key={a.id}><span className={`tag ${a.outcome}`}>{cap(a.outcome)}</span>
      <div><p>{a.application_id && !a.message.includes(a.application_id) && <b>{a.application_id} </b>}{a.message}</p><small>{cap(a.actor)}, <time dateTime={a.at}>{when(a.at)}</time></small></div></li>))}</ul>;
}

function Overview({ session }) {
  const { go } = useRoute();
  const apps = useLoad('/applications');
  if (!apps.data) return <Loading {...apps} />;
  const rows = apps.data.records;
  const count = (list) => Object.fromEntries(STATUSES.map((s) => [s, list.filter((r) => r.status === s).length]));
  const all = count(rows);
  const split = (field) => [...new Set(rows.map((r) => r[field]))].sort().map((k) => [k, count(rows.filter((r) => r[field] === k))]);
  const open = (q) => go(`/app/applications?${new URLSearchParams(q)}`);
  const Bars = ({ field, title }) => (
    <section className="panel"><h2>{title}</h2><div className="rows">{split(field).map(([k, c]) => (
      <div className="bar-row" key={k}><span>{k}</span><StatusBar counts={c} label={`${field} ${k}`} onPick={(s) => open({ [field]: k, status: s })} /><b>{c.pending + c.open + c.closed}</b></div>))}</div></section>);
  return (
    <>
      <div className="figures">
        <Link to="/app/applications" className="fig total"><b>{rows.length}</b><span>Total applications</span></Link>
        {STATUSES.map((s) => <Link key={s} to={`/app/applications?status=${s}`} className="fig"><b>{all[s]}</b><Status value={s} /></Link>)}
      </div>
      <section className="panel"><div className="panel-head"><h2>Applications by status</h2><Legend /></div>
        <StatusBar counts={all} label="All applications" tall onPick={(s) => open({ status: s })} />
        <p className="hint">Select a part of any chart to see those applications.</p></section>
      <div className="two">
        <Bars field="role" title="Status by application role" />
        <Bars field="reviewer_role" title="Status by reviewer role" />
      </div>
      <div className="two">
        <section className="panel"><div className="panel-head"><h2>Waiting for review</h2><Link to="/app/applications?status=pending">See all {all.pending}</Link></div>
          <ul className="queue">{rows.filter((r) => r.status === 'pending').slice(0, 5).map((r) => (
            <li key={r.application_id}><Link to={`/app/applications?id=${r.application_id}`}>{r.application_id}</Link><span>{r.role}</span><span>{r.submitted_date}</span></li>))}
            {!all.pending && <li>No pending applications.</li>}</ul></section>
        {session.can.includes('read_activity') ? <Recent /> :
          <section className="panel"><h2>Your access</h2><p>{ROLE_TEXT[session.role]}.</p><Link to="/app/access">Compare roles</Link></section>}
      </div>
    </>
  );
}
function Recent() {
  const log = useLoad('/activity');
  return <section className="panel"><div className="panel-head"><h2>Recent activity</h2><Link to="/app/activity">See all</Link></div>
    {log.data ? <LogList entries={log.data.entries.slice(0, 4)} /> : <Loading {...log} />}</section>;
}

function Drawer({ id, session, onClose, onSaved }) {
  const { data, error, reload } = useLoad(`/applications/${encodeURIComponent(id)}`);
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  const canEdit = session.can.includes('update_status');
  const next = data ? session.transitions[data.record.status] : [];
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const { record } = await api(`/applications/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status: to } });
      setMsg({ tone: 'good', text: `Status changed to ${record.status}.` }); setTo('');
      await Promise.all([reload(), onSaved()]);
    } catch (err) { setMsg({ tone: 'bad', text: err.message }); }
    setBusy(false);
  };
  return (
    <dialog ref={ref} className="drawer" aria-labelledby="dt" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="drawer-in">
        <div className="panel-head"><h2 id="dt">{id}</h2><button className="icon-btn" onClick={onClose} aria-label="Close details"><X /></button></div>
        {error ? <Notice>{error.message}</Notice> : !data ? <p className="muted">Loading…</p> : <>
          <dl className="fields">{FIELDS.map((f) => <div key={f}><dt>{f}</dt><dd>{f === 'status' ? <Status value={data.record[f]} /> : data.record[f]}</dd></div>)}</dl>
          <section><h3>Change status</h3>
            {!canEdit ? <p className="muted">The {session.role} role is read-only.</p>
              : !next.length ? <p className="muted">This application is closed, so its status is final.</p>
              : <form onSubmit={save} className="move">
                  <fieldset disabled={busy}><legend className="sr">New status</legend>{next.map((s) => (
                    <label key={s} className={to === s ? 'on' : ''}><input type="radio" name="to" value={s} checked={to === s} onChange={() => setTo(s)} /><Status value={s} /></label>))}</fieldset>
                  {to === 'closed' && <p className="hint">Closing is final. This application cannot be reopened.</p>}
                  <button className="btn" disabled={busy || !to}>{busy ? 'Saving…' : 'Save status'}</button>
                </form>}
            {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          </section>
          <section><h3>Status history</h3>{data.history.length ? <ul className="hist">{data.history.map((h) => <li key={h.id}>{cap(h.from)} to {h.to}<small>{cap(h.actor)}, {when(h.at)}</small></li>)}</ul> : <p className="muted">No changes since the file was loaded.</p>}</section>
        </>}
      </div>
    </dialog>
  );
}

function Applications({ session }) {
  const { go } = useRoute();
  const start = useMemo(() => Object.fromEntries(new URLSearchParams(location.search)), [location.search]);
  const [f, setF] = useState({ q: '', status: '', role: '', reviewer_role: '', ...start });
  const [id, setId] = useState(start.id ?? null);
  const { data, error, reload } = useLoad('/applications');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  if (!data) return <Loading error={error} reload={reload} />;
  const q = f.q.trim().toLowerCase();
  const rows = data.records.filter((r) => ['status', 'role', 'reviewer_role'].every((k) => !f[k] || r[k] === f[k]) && (!q || FIELDS.some((k) => r[k].toLowerCase().includes(q))));
  const active = f.q || f.status || f.role || f.reviewer_role;
  const Pick = ({ k }) => <label><span>{k}</span><select value={f[k]} onChange={set(k)}><option value="">Any</option>{[...new Set(data.records.map((r) => r[k]))].sort().map((v) => <option key={v}>{v}</option>)}</select></label>;
  return (
    <section className="panel flush">
      <div className="filters">
        <label className="search"><span>Search</span><div><Search aria-hidden="true" /><input type="search" value={f.q} onChange={set('q')} placeholder="ID, role, status or date" /></div></label>
        {Pick({ k: 'status' })}{Pick({ k: 'role' })}{Pick({ k: 'reviewer_role' })}
        {session.can.includes('export') && <a className="btn small ghost" href="/api/applications.csv" download><Download />Export CSV</a>}
      </div>
      <p className="count" role="status">Showing {rows.length} of {data.total} {active && <button className="text-btn" onClick={() => { setF({ q: '', status: '', role: '', reviewer_role: '' }); go('/app/applications'); }}>Clear filters</button>}</p>
      {rows.length ? <table className="apps">
        <thead><tr>{FIELDS.map((k) => <th key={k} scope="col">{k}</th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.application_id} onClick={() => setId(r.application_id)}>
            {FIELDS.map((k) => <td key={k} data-label={k}>{k === 'application_id' ? <button className="row-btn" onClick={(e) => { e.stopPropagation(); setId(r[k]); }}>{r[k]}</button> : k === 'status' ? <Status value={r[k]} /> : r[k]}</td>)}
          </tr>))}</tbody>
      </table> : <p className="empty">No applications match. Change the search or clear the filters.</p>}
      {id && <Drawer key={id} id={id} session={session} onSaved={reload} onClose={() => setId(null)} />}
    </section>
  );
}

function ActivityPage() {
  const log = useLoad('/activity');
  const [only, setOnly] = useState('');
  if (!log.data) return <Loading {...log} />;
  return <section className="panel">
    <div className="chips" role="group" aria-label="Filter by outcome">{['', 'done', 'rejected', 'denied'].map((o) => <button key={o} aria-pressed={only === o} onClick={() => setOnly(o)}>{o ? cap(o) : 'All'}</button>)}</div>
    <LogList entries={log.data.entries.filter((e) => !only || e.outcome === only)} />
  </section>;
}

/* Each check sends a real request that can never change a record. */
const CHECKS = [
  ['Reopen a closed application', 'PATCH', '/applications/APPLICATION-0004/status', { status: 'open' }],
  ['Use an unsupported status', 'PATCH', '/applications/APPLICATION-0004/status', { status: 'archived' }],
  ['Update an ID that does not exist', 'PATCH', '/applications/APPLICATION-9999/status', { status: 'open' }],
  ['Import an empty CSV', 'POST', '/imports', null],
];
function Access({ session }) {
  const sum = useLoad('/public/summary');
  const [res, setRes] = useState({});
  const run = async (i) => {
    const [, method, path, body] = CHECKS[i];
    let out;
    try { await api(path, body ? { method, body } : { method, csv: '' }); out = { status: 200, message: 'Accepted' }; }
    catch (e) { out = { status: e.status, message: e.message }; }
    setRes((r) => ({ ...r, [i]: out }));
  };
  return <>
    <section className="panel"><h2>Permission matrix</h2>
      <p>You are signed in as <b>{session.role}</b>. No role can reopen a closed application.</p>
      {sum.data ? <Matrix permissions={sum.data.permissions} current={session.role} /> : <Loading {...sum} />}</section>
    <section className="panel"><h2>Test the server’s rules</h2>
      <p>Each button sends a real request as the {session.role} role. The server should refuse all of them.</p>
      <ul className="checks">{CHECKS.map(([t, m, p], i) => (
        <li key={t}><div><b>{t}</b><small>{m} /api{p}</small></div><button className="btn small ghost" onClick={() => run(i)}>Send request</button>
          {res[i] && <Notice tone="bad"><b>{res[i].status}</b> {res[i].message}</Notice>}</li>))}</ul></section>
  </>;
}

function Data() {
  const info = useLoad('/integrity');
  const [csv, setCsv] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const run = async (fn) => { setBusy(true); setMsg(null); try { setMsg({ tone: 'good', text: await fn() }); await info.reload(); } catch (e) { setMsg({ tone: 'bad', text: e.message, details: e.details }); } setBusy(false); };
  const d = info.data;
  return <>
    <section className="panel"><h2>Import records</h2>
      <p>The header must be <code>{FIELDS.join(',')}</code>. If any row has a problem, nothing is imported.</p>
      <label className="file">Choose a CSV file<input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files[0]; if (file) setCsv(await file.text()); e.target.value = ''; }} /></label>
      <label className="area"><span>CSV text</span><textarea rows="6" spellCheck="false" value={csv} onChange={(e) => setCsv(e.target.value)} /></label>
      <button className="btn" disabled={busy} onClick={() => run(async () => { const r = await api('/imports', { method: 'POST', csv }); setCsv(''); return `Imported ${r.imported} records.`; })}>Import records</button>
      {msg && <Notice tone={msg.tone}>{msg.text}{msg.details && <ul>{msg.details.slice(0, 20).map((e, i) => <li key={i}>{e.line ? `Line ${e.line}: ` : ''}{e.message}</li>)}</ul>}</Notice>}
    </section>
    <section className="panel"><h2>Data checks</h2>
      {d ? <dl className="fields wide">
        <div><dt>Original file</dt><dd>{d.original_unchanged ? 'Unchanged since the server started' : 'Changed since the server started'}</dd></div>
        <div><dt>Records in original</dt><dd>{d.original_records}</dd></div>
        <div><dt>Records in working copy</dt><dd>{d.working_records}, {d.unique_ids} unique IDs</dd></div>
        <div><dt>Status changed</dt><dd>{d.status_changed}</dd></div>
        <div><dt>Imported</dt><dd>{d.imported}</dd></div>
        <div><dt>Placeholder dates</dt><dd>{d.placeholder_dates}. Values such as “Submitted Date 1” are kept as supplied</dd></div>
        <div><dt>Original SHA-256</dt><dd className="break">{d.original_sha256}</dd></div>
      </dl> : <Loading {...info} />}
    </section>
    <section className="panel"><h2>Reset the working copy</h2>
      <p>This removes imported records and undoes every status change. The activity log is kept.</p>
      {confirm ? <div className="ctas"><button className="btn danger" disabled={busy} onClick={() => run(async () => { await api('/reset', { method: 'POST' }); setConfirm(false); return 'Working copy reset from the original file.'; })}>Reset working copy</button><button className="btn ghost" onClick={() => setConfirm(false)}>Keep my changes</button></div>
        : <button className="btn ghost" onClick={() => setConfirm(true)}>Reset working copy…</button>}
    </section>
  </>;
}

const PAGES = [
  ['/app', 'Overview', LayoutDashboard, 'read', Overview],
  ['/app/applications', 'Applications', FolderOpen, 'read', Applications],
  ['/app/activity', 'Activity', Activity, 'read_activity', ActivityPage],
  ['/app/access', 'Access', ShieldCheck, 'read', Access],
  ['/app/data', 'Data', Database, 'import', Data],
];
export default function Portal({ session, setSession }) {
  const { path, go } = useRoute();
  const [menu, setMenu] = useState(false);
  const pages = PAGES.filter((p) => session.can.includes(p[3]));
  const page = PAGES.find((p) => p[0] === path);
  const allowed = page && session.can.includes(page[3]);
  const Page = page?.[4];
  useEffect(() => { document.title = `${page?.[1] ?? 'Not found'} | Kandela`; setMenu(false); }, [path]);
  const leave = async () => { try { await api('/session', { method: 'DELETE' }); setSession(null); go('/signin'); } catch { /* still signed in */ } };
  return (
    <div className="portal">
      <aside className={menu ? 'open' : ''}>
        <div className="side-top"><Link to="/" aria-label="Kandela home"><Logo /></Link>
          <button className="icon-btn burger" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={menu ? 'Close menu' : 'Open menu'}>{menu ? <X /> : <Menu />}</button></div>
        <nav aria-label="Portal">{pages.map(([to, t, Icon]) => <Link key={to} to={to} aria-current={path === to ? 'page' : undefined} onClick={() => setMenu(false)}><Icon aria-hidden="true" />{t}</Link>)}</nav>
        <div className="who"><p>Signed in as <b>{cap(session.role)}</b></p><button className="text-btn" onClick={leave}><LogOut />Switch role</button></div>
      </aside>
      <main><h1>{page?.[1] ?? 'Page not found'}</h1>
        {!page ? <p>Nothing lives at this address. <Link to="/app">Go to the overview</Link></p>
          : !allowed ? <Notice>The {session.role} role cannot open this page.</Notice>
          : <Page key={path + location.search} session={session} />}
      </main>
    </div>
  );
}
