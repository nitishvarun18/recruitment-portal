import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import './styles.css';
import Landing from './Landing.jsx';
import Portal, { SignIn } from './Portal.jsx';
import { Router, api, useRoute } from './lib.jsx';

function App() {
  const { path, go } = useRoute();
  const [session, setSession] = useState(undefined);
  useEffect(() => { api('/session').then((s) => setSession(s.role ? s : null), () => setSession(null)); }, []);
  const inPortal = path === '/app' || path.startsWith('/app/');
  useEffect(() => { if (inPortal && session === null) go('/signin'); }, [inPortal, session]);
  useEffect(() => { if (!inPortal) document.title = path === '/signin' ? 'Choose a role | Kandela' : 'Kandela recruitment portal'; }, [path]);
  if (inPortal) return session ? <Portal session={session} setSession={setSession} /> : null;
  if (path === '/signin') return <SignIn setSession={setSession} />;
  return <Landing session={session} setSession={setSession} />;
}
createRoot(document.getElementById('root')).render(<Router><App /></Router>);
