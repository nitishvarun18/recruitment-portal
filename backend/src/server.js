import { config } from './config.js';
import { createApp } from './app.js';
import { createStore } from './store.js';

const store = createStore(config);
const server = createApp(config, store).listen(config.port, config.host, () => {
  console.log(`Kandela is running at http://${config.host}:${config.port}`);
  console.log(`${store.all().length} records loaded from the working copy.`);
  if (!config.sessionSecretFromEnv) console.log('SESSION_SECRET is not set: using a random one, so sessions end on restart.');
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${config.port} is in use. Set PORT to another number.` : e);
  process.exit(1);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.close(() => process.exit(0)));
