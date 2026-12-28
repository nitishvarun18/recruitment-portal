import { useEffect, useState } from 'react';
import { ArrowRight, ChartNoAxesColumn, FileCheck2, KeyRound, Lock, Menu, Pause, Play, ScrollText, Search, X } from 'lucide-react';
import { Link, Logo, Matrix, STATUSES, Status, StatusBar, api, cap, useLoad, useRoute } from './lib.jsx';

/* The preview replays real rules on four practice records. */
const START = [['APPLICATION-0001', 'owner', 'pending'], ['APPLICATION-0004', 'requester', 'closed'], ['APPLICATION-0011', 'agent', 'open'], ['APPLICATION-0002', 'agent', 'pending']];
const SCENES = [
  { set: {}, row: null, note: null },
  { set: { 0: 'open' }, row: 0, ok: true, note: 'APPLICATION-0001 moved from pending to open' },
  { set: { 0: 'open' }, row: 1, ok: false, note: 'Rejected: closed applications cannot be changed' },
  { set: { 0: 'open', 2: 'closed' }, row: 2, ok: true, note: 'APPLICATION-0011 moved from open to closed' },
  { set: { 0: 'open', 2: 'closed' }, row: 3, ok: false, note: 'Rejected: the viewer role cannot change a status' },
];
function Preview() {
  const [scene, setScene] = useState(1);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setScene((s) => (s + 1) % SCENES.length), 2600);
    return () => clearInterval(t);
  }, [playing]);
  const s = SCENES[scene];
  const rows = START.map(([id, role, st], i) => [id, role, s.set[i] ?? st]);
  const counts = { pending: 10, open: 9, closed: 5 };
  rows.forEach(([, , st], i) => { counts[START[i][2]]--; counts[st]++; });
  return (
    <figure className="preview">
      <div className="pv-window">
        <div className="pv-side" aria-hidden="true"><Logo /><span className="on">Overview</span><span>Applications</span><span>Activity</span><span>Access</span></div>
        <div className="pv-main">
          <div className="pv-figs">{STATUSES.map((k) => <div key={k}><b key={counts[k]}>{counts[k]}</b><Status value={k} /></div>)}</div>
          <StatusBar counts={counts} label="Preview of applications by status" tall />
          <ul>{rows.map(([id, role, st], i) => (
            <li key={id} className={s.row === i ? (s.ok ? 'hit ok' : 'hit no') : ''}><span>{id}</span><span>{role}</span><Status value={st} /></li>))}</ul>
          <p className={`pv-note ${s.note ? (s.ok ? 'ok' : 'no') : 'idle'}`}>{s.note ?? 'Waiting for the next change'}</p>
        </div>
      </div>
      <figcaption>Preview using practice records
        <button className="text-btn" onClick={() => setPlaying(!playing)}>{playing ? <Pause /> : <Play />}{playing ? 'Pause preview' : 'Play preview'}</button>
      </figcaption>
    </figure>
  );
}

function Workflow({ transitions }) {
  const [from, setFrom] = useState('pending');
  const [result, setResult] = useState(null);
  const tryMove = (to) => {
    const ok = transitions[from].includes(to);
    setResult({ ok, text: ok ? `Moved from ${from} to ${to}.` : from === 'closed' ? 'Rejected. Closed applications cannot be changed.' : `Rejected. ${cap(from)} cannot move to ${to}.` });
    if (ok) setFrom(to);
  };
  return (
    <div className="flow">
      <div className="flow-track">
        {STATUSES.map((s, i) => (
          <div className="flow-cell" key={s}>
            {i > 0 && <span className={`flow-line ${STATUSES.indexOf(from) >= i ? 'lit' : ''}`} aria-hidden="true" />}
            <button className={`flow-node b-${s} ${from === s ? 'here' : ''}`} onClick={() => tryMove(s)} disabled={from === s}
              aria-label={from === s ? `${cap(s)}, current status` : `Try moving to ${s}`}>{cap(s)}</button>
            <small>{{ pending: 'Can move to open or closed', open: 'Can move to closed', closed: 'Final. No further changes' }[s]}</small>
          </div>))}
      </div>
      <div className="flow-foot">
        <p role="status" className={result ? (result.ok ? 'ok' : 'no') : ''}>{result?.text ?? 'The application is pending. Select a status to try moving it.'}</p>
        <button className="text-btn" onClick={() => { setFrom('pending'); setResult(null); }}>Start over</button>
      </div>
    </div>
  );
}

const FEATURES = [
  [Lock, 'One set of status rules', 'Pending opens or closes, open closes, and closed is final. The server applies the same rules to every role, including owner.'],
  [KeyRound, 'Permissions on the server', 'Each request is checked against a signed session. Hiding a button is never the only safeguard.'],
  [ScrollText, 'A log that includes refusals', 'Accepted changes, rejected moves and denied requests are all recorded with the role and time.'],
  [FileCheck2, 'Imports that fail safely', 'One bad row stops the whole file, and each problem is listed with its line number and field.'],
  [Search, 'Search and filters', 'Find a record by any field, then narrow by status, application role or reviewer role.'],
  [ChartNoAxesColumn, 'Charts you can open', 'Select any part of a status chart to see the applications behind it.'],
];

export default function Landing({ session, setSession }) {
  const { go } = useRoute();
  const { data, error } = useLoad('/public/summary');
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null);
  const openDashboard = async () => {
    if (session) return go('/app');
    setBusy(true); setFailed(null);
    try { setSession(await api('/session', { method: 'POST', body: { role: 'viewer' } })); go('/app'); }
    catch (e) { setFailed(e.message); setBusy(false); }
  };
  const links = [['#features', 'Features'], ['#how', 'How it works'], ['#workflow', 'Workflow'], ['#security', 'Security'], ['#data', 'Data']];
  return (
    <div className="landing">
      <a className="skip" href="#main">Skip to content</a>
      <header className="nav"><div className="wrap">
        <Link to="/" aria-label="Kandela home"><Logo /></Link>
        <nav className={menu ? 'open' : ''} aria-label="Main">{links.map(([h, t]) => <a key={h} href={h} onClick={() => setMenu(false)}>{t}</a>)}</nav>
        <button className="btn small ghost" onClick={openDashboard} disabled={busy}>View Dashboard</button>
        <button className="icon-btn burger" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={menu ? 'Close menu' : 'Open menu'}>{menu ? <X /> : <Menu />}</button>
      </div></header>
      <main id="main">
        <section className="hero"><div className="wrap">
          <div className="hero-copy">
            <h1>Hiring moves in one direction. <span>Kandela keeps it{"\u00a0"}there.</span></h1>
            <p>A recruitment portal where every status change is checked, allowed by role and written to a log.</p>
            <div className="ctas">
              <Link className="btn" to="/signin">Explore Demo <ArrowRight /></Link>
              <button className="btn ghost" onClick={openDashboard} disabled={busy}>View Dashboard</button>
            </div>
            <p className="fine">{failed ?? 'View Dashboard opens a read-only session. Explore Demo lets you choose a role.'}</p>
          </div>
          <Preview />
        </div></section>

        <section id="features"><div className="wrap features">
          <h2>Built around the moments where hiring data goes wrong</h2>
          <ul>{FEATURES.map(([Icon, t, d]) => <li key={t}><Icon aria-hidden="true" /><div><h3>{t}</h3><p>{d}</p></div></li>)}</ul>
        </div></section>

        <section id="how"><div className="wrap how">
          <h2>How it works</h2>
          <ol>
            <li><h3>Load</h3><p>The portal reads the original CSV once, checks every row, and creates a separate working copy.</p></li>
            <li><h3>Review</h3><p>Recruiters find an application, check its details and choose from the moves its status allows.</p></li>
            <li><h3>Trace</h3><p>The change is saved to the working copy and logged. The original file is never written to.</p></li>
          </ol>
        </div></section>

        <section id="workflow"><div className="wrap">
          <h2>Try to break the workflow</h2>
          <p className="lede">These are the rules the portal enforces. Move an application forward, then try to send it back.</p>
          {data && <Workflow transitions={data.transitions} />}
          {error && <p className="fine">{error.message}</p>}
        </div></section>

        <section id="security"><div className="wrap security">
          <div><h2>Every role has a boundary</h2>
            <p className="lede">Sign-in roles decide what you can do. The role and reviewer_role fields on a record are data, and never grant access.</p></div>
          {data && <Matrix permissions={data.permissions} />}
        </div></section>

        <section id="data"><div className="wrap stats">
          <h2>What is in the working copy now</h2>
          {data && <div className="stats-grid">
            <div className="big"><b>{data.total}</b><span>synthetic applications</span></div>
            <div className="stat-bars">
              <StatusBar counts={data.status} label="Applications by status" tall />
              <ul className="figs">{STATUSES.map((s) => <li key={s}><b>{data.status[s]}</b><Status value={s} /></li>)}</ul>
              <dl>
                <div><dt>By application role</dt><dd>{Object.entries(data.role).map(([k, n]) => <span key={k}><b>{n}</b> {k}</span>)}</dd></div>
                <div><dt>By reviewer role</dt><dd>{Object.entries(data.reviewer_role).map(([k, n]) => <span key={k}><b>{n}</b> {k}</span>)}</dd></div>
              </dl>
            </div>
          </div>}
        </div></section>
      </main>
      <footer><div className="wrap">
        <div><Logo /><p>A simulated recruitment portal built for SWYNEX Task 04. All records are synthetic.</p></div>
        <nav aria-label="Footer"><Link to="/signin">Choose a role</Link>{links.slice(0, 4).map(([h, t]) => <a key={h} href={h}>{t}</a>)}</nav>
      </div></footer>
    </div>
  );
}
