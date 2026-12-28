import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const freePort = () => new Promise((res) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

/** Starts the real server on a free port with its own temporary working copy. */
export async function startServer({ workingDir = mkdtempSync(path.join(tmpdir(), 'kandela-qa-')), env = {} } = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['backend/src/server.js'], {
    cwd: ROOT, env: { ...process.env, SESSION_SECRET: '', TRUST_PROXY: '0', RATE_LIMIT_PER_MINUTE: '5000', ...env, PORT: String(port), HOST: '127.0.0.1', WORKING_DIR: workingDir },
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d)); child.stderr.on('data', (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* not up yet */ }
    if (i > 60) { child.kill(); throw new Error(`The server did not start:\n${log}`); }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { base, workingDir, stop: () => new Promise((r) => { child.on('exit', r); child.kill(); }) };
}

/** A small HTTP client that keeps a transcript of every request and reply. */
export function client(base, transcript = []) {
  const call = async (method, url, { cookie, json, csv, raw, type } = {}) => {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    let body;
    if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (csv !== undefined) { headers['Content-Type'] = 'text/csv'; body = csv; }
    if (raw !== undefined) { headers['Content-Type'] = type; body = raw; }
    const res = await fetch(base + url, { method, headers, body });
    const text = await res.text();
    let data = null; try { data = JSON.parse(text); } catch { /* not JSON */ }
    transcript.push({ request: `${method} ${url}`, body: json ?? (csv !== undefined ? `CSV, ${csv.length} characters` : undefined), status: res.status, reply: (data ? JSON.stringify(data) : text).slice(0, 420) });
    return { status: res.status, data, text, headers: res.headers, error: data?.error };
  };
  const signIn = async (role) => {
    const r = await call('POST', '/api/session', { json: { role } });
    return r.headers.get('set-cookie').split(';')[0];
  };
  return { call, signIn, transcript };
}
