import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Optional .env in the project root. Real environment variables win over it.
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;

export const config = {
  port: Number(env.PORT || 4000),
  host: env.HOST || '127.0.0.1',
  // No secret is shipped. Without one, a random secret is made per process,
  // so sessions simply end when the server restarts.
  sessionSecret: env.SESSION_SECRET || randomBytes(32).toString('hex'),
  sessionSecretFromEnv: Boolean(env.SESSION_SECRET),
  sessionHours: Number(env.SESSION_HOURS || 8),
  trustProxy: env.TRUST_PROXY === '1',
  rateLimit: Number(env.RATE_LIMIT_PER_MINUTE || 300),
  originalDir: path.join(ROOT, 'data/original'),
  workingDir: path.resolve(ROOT, env.WORKING_DIR || 'data/working'),
  webDir: path.join(ROOT, 'frontend/dist'),
};
