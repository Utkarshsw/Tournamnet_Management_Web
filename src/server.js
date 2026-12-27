import { createApp } from './app.js';
import { openDb } from './db.js';

const port = Number(process.env.PORT) || 3000;
const db = await openDb({ url: process.env.DATABASE_URL, dir: process.env.DATA_DIR || './data' });
const app = createApp(db, { publicUrl: process.env.PUBLIC_URL, trustProxy: Number(process.env.TRUST_PROXY) || 0 });

const server = app.listen(port, (err) => {
  if (err) {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other program, or set PORT to another number.` : err);
    process.exit(1);
  }
  console.log(`Knockabout is running. Open http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => { await db.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
